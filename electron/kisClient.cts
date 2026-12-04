import { safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { readJsonFile, writeJsonFileSafe } from './jsonStore.cjs';

export interface KisConfig {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}

export interface KisStatus {
  configured: boolean;
  isPaper: boolean;
  /** Stored keys exist but could not be decrypted (e.g. portable folder moved to another PC/user). */
  needsReentry?: boolean;
  /** Keys are kept in plaintext because OS encryption is unavailable. */
  insecureStorage?: boolean;
}

interface KisTokenCache {
  token: string;
  expiresAt: number;
  configHash: string;
}

interface StoredKisConfigV2 {
  version: 2;
  encrypted: boolean;
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}

interface LegacyKisConfig {
  appKey?: string;
  appSecret?: string;
  isPaper?: boolean;
}

const REQUEST_TIMEOUT_MS = 10_000;

function encryptValue(value: string): { encrypted: boolean; value: string } {
  if (value && safeStorage.isEncryptionAvailable()) {
    return { encrypted: true, value: safeStorage.encryptString(value).toString('base64') };
  }
  return { encrypted: false, value };
}

function decryptValue(value: string, encrypted: boolean): string {
  if (!encrypted || !value) return value;
  return safeStorage.decryptString(Buffer.from(value, 'base64'));
}

export class KisClient {
  private readonly configPath: string;
  private readonly envCandidates: string[];
  private tokenCache: KisTokenCache | null = null;
  private cachedConfig: { config: KisConfig; status: KisStatus } | null = null;

  constructor(userDataDir: string, envSearchDirs: string[]) {
    this.configPath = path.join(userDataDir, 'kis-config.json');
    this.envCandidates = envSearchDirs.map((dir) => path.join(dir, '.env'));
  }

  private readEnvFallback(): Partial<KisConfig> {
    const envPath = this.envCandidates.find((p) => fs.existsSync(p));
    if (!envPath) return {};
    try {
      const content = fs.readFileSync(envPath, 'utf-8');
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

  private writeStored(config: KisConfig): boolean {
    const key = encryptValue(config.appKey);
    const secret = encryptValue(config.appSecret);
    const stored: StoredKisConfigV2 = {
      version: 2,
      encrypted: key.encrypted && secret.encrypted,
      appKey: key.encrypted && secret.encrypted ? key.value : config.appKey,
      appSecret: key.encrypted && secret.encrypted ? secret.value : config.appSecret,
      isPaper: config.isPaper,
    };
    return writeJsonFileSafe(this.configPath, stored);
  }

  private loadConfig(): { config: KisConfig; status: KisStatus } {
    if (this.cachedConfig) return this.cachedConfig;

    const raw = readJsonFile<Partial<StoredKisConfigV2> & LegacyKisConfig>(this.configPath);
    let result: { config: KisConfig; status: KisStatus } | null = null;

    if (raw && raw.version === 2) {
      const isPaper = Boolean(raw.isPaper);
      try {
        const appKey = decryptValue(String(raw.appKey ?? ''), Boolean(raw.encrypted));
        const appSecret = decryptValue(String(raw.appSecret ?? ''), Boolean(raw.encrypted));
        if (appKey && appSecret) {
          result = {
            config: { appKey, appSecret, isPaper },
            status: {
              configured: true,
              isPaper,
              insecureStorage: !raw.encrypted,
            },
          };
        }
      } catch (err) {
        console.warn('[kis] Stored credentials could not be decrypted:', err);
        result = {
          config: { appKey: '', appSecret: '', isPaper },
          status: { configured: false, isPaper, needsReentry: true },
        };
      }
    } else if (raw && raw.appKey && raw.appSecret) {
      // Legacy plaintext file → migrate to encrypted v2 format.
      const config: KisConfig = {
        appKey: String(raw.appKey),
        appSecret: String(raw.appSecret),
        isPaper: Boolean(raw.isPaper),
      };
      this.writeStored(config);
      result = {
        config,
        status: {
          configured: true,
          isPaper: config.isPaper,
          insecureStorage: !safeStorage.isEncryptionAvailable(),
        },
      };
    }

    if (!result || !result.status.configured) {
      // No usable stored keys (none saved, or undecryptable on this machine) → .env fallback.
      const envCfg = this.readEnvFallback();
      const config: KisConfig = {
        appKey: envCfg.appKey ?? '',
        appSecret: envCfg.appSecret ?? '',
        isPaper: Boolean(envCfg.isPaper),
      };
      if (config.appKey && config.appSecret) {
        result = { config, status: { configured: true, isPaper: config.isPaper } };
      } else if (!result) {
        result = { config, status: { configured: false, isPaper: config.isPaper } };
      }
    }

    this.cachedConfig = result;
    return result;
  }

  public saveConfig(next: KisConfig): KisStatus {
    const config: KisConfig = {
      appKey: String(next.appKey ?? '').trim(),
      appSecret: String(next.appSecret ?? '').trim(),
      isPaper: Boolean(next.isPaper),
    };
    if (!this.writeStored(config)) {
      throw new Error('KIS 설정 파일을 저장하지 못했습니다. 데이터 폴더 쓰기 권한을 확인해 주세요.');
    }
    this.tokenCache = null;
    this.cachedConfig = null;
    return this.getStatus();
  }

  public getStatus(): KisStatus {
    return { ...this.loadConfig().status };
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
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
    const { config: cfg } = this.loadConfig();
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
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
