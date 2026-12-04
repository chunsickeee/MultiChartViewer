import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

interface KisTokenCache {
  token: string;
  expiresAt: number;
}

/**
 * Vite Dev Server용 한국투자증권(KIS) API 프록시 플러그인.
 * 브라우저 CORS 우회 및 AppKey/AppSecret 서버측 보호 + OAuth2 토큰 자동 캐싱을 담당합니다.
 */
function kisApiProxyPlugin(env: Record<string, string>): Plugin {
  let tokenCache: KisTokenCache | null = null;

  const isPaper = env.KIS_IS_PAPER === 'true';
  const baseUrl = isPaper
    ? 'https://openapivts.koreainvestment.com:29443'
    : 'https://openapi.koreainvestment.com:9443';

  async function getAccessToken(): Promise<string> {
    const appKey = env.KIS_APP_KEY;
    const appSecret = env.KIS_APP_SECRET;
    if (!appKey || !appSecret) {
      throw new Error('KIS_CREDENTIALS_MISSING');
    }

    if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
      return tokenCache.token;
    }

    const res = await fetch(`${baseUrl}/oauth2/tokenP`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        appkey: appKey,
        appsecret: appSecret,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`KIS_TOKEN_ERROR: ${res.status} ${text}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number };
    tokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 86400) * 1000,
    };
    return tokenCache.token;
  }

  return {
    name: 'kis-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/kis', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname === '/status') {
          const configured = Boolean(env.KIS_APP_KEY && env.KIS_APP_SECRET);
          res.end(JSON.stringify({ configured, isPaper }));
          return;
        }

        try {
          const token = await getAccessToken();
          const appKey = env.KIS_APP_KEY;
          const appSecret = env.KIS_APP_SECRET;

          // 1) 국내주식 일/주/월/년봉 조회 (FHKST03010100)
          if (url.pathname === '/daily-chart') {
            const symbol = url.searchParams.get('symbol') ?? '005930';
            const period = url.searchParams.get('period') ?? 'D'; // D, W, M, Y
            const endDate = url.searchParams.get('endDate') ?? formatYmd(new Date());
            const startDate = url.searchParams.get('startDate') ?? formatYmd(daysAgo(200));

            const qs = new URLSearchParams({
              FID_COND_MRKT_DIV_CODE: 'J',
              FID_INPUT_ISCD: symbol,
              FID_INPUT_DATE_1: startDate,
              FID_INPUT_DATE_2: endDate,
              FID_PERIOD_DIV_CODE: period,
              FID_ORG_ADJ_PRC: '0',
            });

            const kisRes = await fetch(
              `${baseUrl}/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'FHKST03010100',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 1-2) 국내주식 일별분봉조회 (FHKST03010230)
          if (url.pathname === '/daily-minute-chart') {
            const symbol = url.searchParams.get('symbol') ?? '005930';
            const dateYmd = url.searchParams.get('date') ?? formatYmd(new Date());
            const hour = url.searchParams.get('hour') ?? '153000';

            const qs = new URLSearchParams({
              FID_COND_MRKT_DIV_CODE: 'J',
              FID_INPUT_ISCD: symbol,
              FID_INPUT_DATE_1: dateYmd,
              FID_INPUT_HOUR_1: hour,
              FID_PW_DATA_INCU_YN: 'Y',
            });

            const kisRes = await fetch(
              `${baseUrl}/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'FHKST03010230',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 2) 국내주식 당일 분봉 조회 (FHKST03010200)
          if (url.pathname === '/minute-chart') {
            const symbol = url.searchParams.get('symbol') ?? '005930';
            const hour = url.searchParams.get('hour') ?? '153000';

            const qs = new URLSearchParams({
              FID_ETC_CLS_CODE: '',
              FID_COND_MRKT_DIV_CODE: 'J',
              FID_INPUT_ISCD: symbol,
              FID_INPUT_HOUR_1: hour,
              FID_PW_DATA_INCU_YN: 'Y',
            });

            const kisRes = await fetch(
              `${baseUrl}/uapi/domestic-stock/v1/quotations/inquire-time-itemchartprice?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'FHKST03010200',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 3) 국내주식 현재가 시세 조회 (FHKST01010100)
          if (url.pathname === '/quote') {
            const symbol = url.searchParams.get('symbol') ?? '005930';
            const qs = new URLSearchParams({
              FID_COND_MRKT_DIV_CODE: 'J',
              FID_INPUT_ISCD: symbol,
            });

            const kisRes = await fetch(
              `${baseUrl}/uapi/domestic-stock/v1/quotations/inquire-price?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'FHKST01010100',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 4) 미국주식 기간별시세 (HHDFS76240000)
          if (url.pathname === '/us-daily-chart') {
            const symbol = url.searchParams.get('symbol') ?? 'AAPL';
            const excd = url.searchParams.get('excd') ?? 'NAS';
            const gubn = url.searchParams.get('gubn') ?? '0';
            const bymd = url.searchParams.get('bymd') ?? '';
            const qs = new URLSearchParams({
              AUTH: '',
              EXCD: excd,
              SYMB: symbol,
              GUBN: gubn,
              BYMD: bymd,
              MODP: '1',
            });
            const kisRes = await fetch(
              `${baseUrl}/uapi/overseas-price/v1/quotations/dailyprice?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'HHDFS76240000',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 5) 미국주식 분봉조회 (HHDFS76950200)
          if (url.pathname === '/us-minute-chart') {
            const symbol = url.searchParams.get('symbol') ?? 'AAPL';
            const excd = url.searchParams.get('excd') ?? 'NAS';
            const nmin = url.searchParams.get('nmin') ?? '5';
            const keyb = url.searchParams.get('keyb') ?? '';
            const qs = new URLSearchParams({
              AUTH: '',
              EXCD: excd,
              SYMB: symbol,
              NMIN: nmin,
              PINC: '1',
              NEXT: keyb ? '1' : '',
              NREC: '120',
              FILL: '',
              KEYB: keyb,
            });
            const kisRes = await fetch(
              `${baseUrl}/uapi/overseas-price/v1/quotations/inquire-time-itemchartprice?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'HHDFS76950200',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          // 6) 미국주식 현재체결가 (HHDFS00000300)
          if (url.pathname === '/us-quote') {
            const symbol = url.searchParams.get('symbol') ?? 'AAPL';
            const excd = url.searchParams.get('excd') ?? 'NAS';
            const qs = new URLSearchParams({
              AUTH: '',
              EXCD: excd,
              SYMB: symbol,
            });
            const kisRes = await fetch(
              `${baseUrl}/uapi/overseas-price/v1/quotations/price?${qs}`,
              {
                headers: {
                  'content-type': 'application/json; charset=utf-8',
                  authorization: `Bearer ${token}`,
                  appkey: appKey,
                  appsecret: appSecret,
                  tr_id: 'HHDFS00000300',
                },
              }
            );
            const body = await kisRes.text();
            res.statusCode = kisRes.status;
            res.end(body);
            return;
          }

          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'Unknown KIS proxy endpoint' }));
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          res.statusCode = message === 'KIS_CREDENTIALS_MISSING' ? 401 : 500;
          res.end(JSON.stringify({ error: message }));
        }
      });
    },
  };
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: './',
    plugins: [react(), kisApiProxyPlugin(env)],
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
