import fs from 'fs';
import path from 'path';

export interface KisConfig {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}

interface KisTokenCache {
  token: string;
  expiresAt: number;
  configHash: string;
}

export class KisClient {
  private configPath: string;
  private envPath: string;
  private tokenCache: KisTokenCache | null = null;

  constructor(userDataDir: string, appRootDir: string) {
    this.configPath = path.join(userDataDir, 'kis-config.json');
    this.envPath = path.join(appRootDir, '.env');
  }

  private readEnvFallback(): Partial<KisConfig> {
    if (!fs.existsSync(this.envPath)) return {};
    try {
      const content = fs.readFileSync(this.envPath, 'utf-8');
      const map: Record<string, string> = {};
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        map[key] = val;
      }
      return {
        appKey: map.KIS_APP_KEY ?? '',
        appSecret: map.KIS_APP_SECRET ?? '',
        isPaper: map.KIS_IS_PAPER === 'true',
      };
    } catch {
      return {};
    }
  }

  public getConfig(): KisConfig {
    if (fs.existsSync(this.configPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf-8')) as Partial<KisConfig>;
        if (parsed.appKey && parsed.appSecret) {
          return {
            appKey: parsed.appKey,
            appSecret: parsed.appSecret,
            isPaper: Boolean(parsed.isPaper),
          };
        }
      } catch {
        // Fallback to .env
      }
    }

    const envCfg = this.readEnvFallback();
    return {
      appKey: envCfg.appKey ?? '',
      appSecret: envCfg.appSecret ?? '',
      isPaper: Boolean(envCfg.isPaper),
    };
  }

  public saveConfig(next: KisConfig): { configured: boolean; isPaper: boolean } {
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
    fs.writeFileSync(
      this.configPath,
      JSON.stringify(
        {
          appKey: next.appKey.trim(),
          appSecret: next.appSecret.trim(),
          isPaper: Boolean(next.isPaper),
        },
        null,
        2
      ),
      'utf-8'
    );
    this.tokenCache = null;
    return this.getStatus();
  }

  public getStatus(): { configured: boolean; isPaper: boolean } {
    const cfg = this.getConfig();
    return {
      configured: Boolean(cfg.appKey && cfg.appSecret),
      isPaper: cfg.isPaper,
    };
  }

  private getBaseUrl(isPaper: boolean): string {
    return isPaper
      ? 'https://openapivts.koreainvestment.com:29443'
      : 'https://openapi.koreainvestment.com:9443';
  }

  private async getAccessToken(cfg: KisConfig): Promise<string> {
    if (!cfg.appKey || !cfg.appSecret) {
      throw new Error('KIS_CREDENTIALS_MISSING');
    }

    const configHash = `${cfg.appKey}:${cfg.isPaper}`;
    if (
      this.tokenCache &&
      this.tokenCache.configHash === configHash &&
      Date.now() < this.tokenCache.expiresAt - 60_000
    ) {
      return this.tokenCache.token;
    }

    const baseUrl = this.getBaseUrl(cfg.isPaper);
    const res = await fetch(`${baseUrl}/oauth2/tokenP`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        appkey: cfg.appKey,
        appsecret: cfg.appSecret,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`KIS_TOKEN_ERROR: ${res.status} ${text}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number };
    this.tokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 86400) * 1000,
      configHash,
    };
    return this.tokenCache.token;
  }

  private async requestKis(
    endpoint: string,
    trId: string,
    params: Record<string, string>
  ): Promise<unknown> {
    const cfg = this.getConfig();
    const token = await this.getAccessToken(cfg);
    const qs = new URLSearchParams(params);
    const url = `${this.getBaseUrl(cfg.isPaper)}${endpoint}?${qs}`;

    const res = await fetch(url, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        authorization: `Bearer ${token}`,
        appkey: cfg.appKey,
        appsecret: cfg.appSecret,
        tr_id: trId,
      },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`KIS_API_ERROR ${res.status}: ${body}`);
    }
    return res.json();
  }

  public async getDailyChart(
    symbol: string,
    period: 'D' | 'W' | 'M' | 'Y' = 'D',
    startDate?: string,
    endDate?: string
  ) {
    const resolvedEnd = endDate || formatYmd(new Date());
    const resolvedStart = startDate || formatYmd(daysAgo(240));
    return this.requestKis(
      '/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice',
      'FHKST03010100',
      {
        FID_COND_MRKT_DIV_CODE: 'J',
        FID_INPUT_ISCD: symbol,
        FID_INPUT_DATE_1: resolvedStart,
        FID_INPUT_DATE_2: resolvedEnd,
        FID_PERIOD_DIV_CODE: period,
        FID_ORG_ADJ_PRC: '0',
      }
    );
  }

  public async getMinuteChart(symbol: string, hour = '153000') {
    return this.requestKis(
      '/uapi/domestic-stock/v1/quotations/inquire-time-itemchartprice',
      'FHKST03010200',
      {
        FID_ETC_CLS_CODE: '',
        FID_COND_MRKT_DIV_CODE: 'J',
        FID_INPUT_ISCD: symbol,
        FID_INPUT_HOUR_1: hour,
        FID_PW_DATA_INCU_YN: 'Y',
      }
    );
  }

  // 국내주식 일별분봉조회 (FHKST03010230: 실전계좌 전용, 최대 1년 이내 과거 일자 1분봉 최대 120건)
  public async getDailyMinuteChart(symbol: string, dateYmd: string, hour = '153000') {
    return this.requestKis(
      '/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice',
      'FHKST03010230',
      {
        FID_COND_MRKT_DIV_CODE: 'J',
        FID_INPUT_ISCD: symbol,
        FID_INPUT_DATE_1: dateYmd,
        FID_INPUT_HOUR_1: hour,
        FID_PW_DATA_INCU_YN: 'Y',
      }
    );
  }

  public async getQuote(symbol: string) {
    return this.requestKis(
      '/uapi/domestic-stock/v1/quotations/inquire-price',
      'FHKST01010100',
      {
        FID_COND_MRKT_DIV_CODE: 'J',
        FID_INPUT_ISCD: symbol,
      }
    );
  }

  // 해외(미국)주식 기간별시세 조회 (HHDFS76240000: 0=일봉, 1=주봉, 2=월봉)
  public async getUsDailyChart(
    symbol: string,
    excd: 'NAS' | 'NYS' | 'AMS' = 'NAS',
    gubn: '0' | '1' | '2' = '0',
    bymd = ''
  ) {
    return this.requestKis(
      '/uapi/overseas-price/v1/quotations/dailyprice',
      'HHDFS76240000',
      {
        AUTH: '',
        EXCD: excd,
        SYMB: symbol,
        GUBN: gubn,
        BYMD: bymd,
        MODP: '1',
      }
    );
  }

  // 해외(미국)주식 분봉조회 (HHDFS76950200: 1회 최대 120건, KEYB로 연속조회)
  public async getUsMinuteChart(
    symbol: string,
    excd: 'NAS' | 'NYS' | 'AMS' = 'NAS',
    nmin = '5',
    keyb = ''
  ) {
    return this.requestKis(
      '/uapi/overseas-price/v1/quotations/inquire-time-itemchartprice',
      'HHDFS76950200',
      {
        AUTH: '',
        EXCD: excd,
        SYMB: symbol,
        NMIN: nmin,
        PINC: '1',
        NEXT: keyb ? '1' : '',
        NREC: '120',
        FILL: '',
        KEYB: keyb,
      }
    );
  }

  // 해외(미국)주식 현재체결가 조회 (HHDFS00000300)
  public async getUsQuote(symbol: string, excd: 'NAS' | 'NYS' | 'AMS' = 'NAS') {
    return this.requestKis(
      '/uapi/overseas-price/v1/quotations/price',
      'HHDFS00000300',
      {
        AUTH: '',
        EXCD: excd,
        SYMB: symbol,
      }
    );
  }
}

function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}
