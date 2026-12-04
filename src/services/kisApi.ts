import { CandleBar, TickerQuote, Timeframe } from '../types/chart';
import { TIMEFRAME_SECONDS } from './candleCache';

interface KisStatusResponse {
  configured: boolean;
  isPaper: boolean;
}

interface KisDailyRow {
  stck_bsop_date: string; // YYYYMMDD
  stck_oprc: string;
  stck_hgpr: string;
  stck_lwpr: string;
  stck_clpr: string;
  acml_vol: string;
}

interface KisMinuteRow {
  stck_bsop_date: string; // YYYYMMDD
  stck_cntg_hour: string; // HHMMSS
  stck_oprc: string;
  stck_hgpr: string;
  stck_lwpr: string;
  stck_prpr: string;
  cntg_vol: string;
}

interface KisQuoteOutput {
  stck_prpr: string; // 현재가
  prdy_vrss: string; // 전일 대비
  prdy_ctrt: string; // 전일 대비율
  acml_vol: string;  // 누적 거래량
}

let cachedKisStatus: KisStatusResponse | null = null;

export async function getKisStatus(forceRefresh = false): Promise<KisStatusResponse> {
  if (cachedKisStatus && !forceRefresh) return cachedKisStatus;

  if (window.electronAPI?.kis) {
    try {
      cachedKisStatus = await window.electronAPI.kis.getStatus();
      return cachedKisStatus;
    } catch {
      return { configured: false, isPaper: false };
    }
  }

  try {
    const res = await fetch('/api/kis/status');
    if (res.ok) {
      cachedKisStatus = (await res.json()) as KisStatusResponse;
      return cachedKisStatus;
    }
  } catch {
    // Fallback to mock mode
  }
  return { configured: false, isPaper: false };
}

export async function saveKisConfig(config: {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}): Promise<KisStatusResponse> {
  if (!window.electronAPI?.kis) {
    throw new Error('Electron 환경에서만 앱 내 키 저장이 지원됩니다.');
  }
  const status = await window.electronAPI.kis.saveConfig(config);
  cachedKisStatus = status;
  return status;
}

function parseKstDateTimeToUtcSeconds(ymd: string, hms = '090000'): number {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const hh = Number(hms.slice(0, 2));
  const mm = Number(hms.slice(2, 4));
  const ss = Number(hms.slice(4, 6));
  // KST = UTC+9
  return Math.floor(Date.UTC(y, m, d, hh - 9, mm, ss) / 1000);
}

function formatUtcOffsetYmd(epochSec: number, offsetHours: number): string {
  const d = new Date((epochSec + offsetHours * 3600) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function formatUtcOffsetYmdHms(epochSec: number, offsetHours: number): { ymd: string; hms: string } {
  const d = new Date((epochSec + offsetHours * 3600) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return { ymd: `${y}${m}${day}`, hms: `${hh}${mm}${ss}` };
}

function prevWeekdayKstCloseEpoch(epochSec: number): number {
  // Move back to previous calendar day 15:30:00 KST, skipping Sat/Sun
  let kstMs = (epochSec + 9 * 3600) * 1000;
  const d = new Date(kstMs);
  d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() - 1);
  }
  d.setUTCHours(15, 30, 0, 0);
  kstMs = d.getTime();
  return Math.floor(kstMs / 1000) - 9 * 3600;
}

function formatNewYorkYmdHms(epochSec: number): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(epochSec * 1000));
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hh = map.hour === '24' ? '00' : map.hour;
  return `${map.year}${map.month}${map.day}${hh}${map.minute}${map.second}`;
}

/**
 * 한국투자증권(KIS) 프록시를 통해 국내 주식 봉 데이터를 조회합니다.
 * KIS API Key가 미설정된 경우 자동으로 시뮬레이션(데모) 데이터를 반환합니다.
 */
export async function fetchKisCandles(
  symbol: string,
  timeframe: Timeframe
): Promise<{ bars: CandleBar[]; isLive: boolean }> {
  const status = await getKisStatus();
  if (!status.configured) {
    return { bars: generateMockKisBars(symbol, timeframe), isLive: false };
  }

  try {
    if (timeframe === '1d' || timeframe === '1w' || timeframe === '1M') {
      const period = timeframe === '1M' ? 'M' : timeframe === '1w' ? 'W' : 'D';
      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getDailyChart(symbol, period)) as {
            output2?: KisDailyRow[];
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/daily-chart?symbol=${encodeURIComponent(symbol)}&period=${period}`
            );
            if (!res.ok) throw new Error(`KIS daily HTTP ${res.status}`);
            return (await res.json()) as { output2?: KisDailyRow[] };
          })();
      const rows = (json.output2 ?? []).filter((r) => r.stck_bsop_date);
      const bars: CandleBar[] = rows
        .map((r) => ({
          time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, '153000'),
          open: Number(r.stck_oprc),
          high: Number(r.stck_hgpr),
          low: Number(r.stck_lwpr),
          close: Number(r.stck_clpr),
          volume: Number(r.acml_vol),
        }))
        .sort((a, b) => a.time - b.time);

      if (bars.length > 0) return { bars, isLive: true };
    } else {
      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getMinuteChart(symbol, '153000')) as {
            output2?: KisMinuteRow[];
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/minute-chart?symbol=${encodeURIComponent(symbol)}&hour=153000`
            );
            if (!res.ok) throw new Error(`KIS minute HTTP ${res.status}`);
            return (await res.json()) as { output2?: KisMinuteRow[] };
          })();
      const rows = (json.output2 ?? []).filter((r) => r.stck_bsop_date && r.stck_cntg_hour);
      const rawBars: CandleBar[] = rows
        .map((r) => ({
          time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, r.stck_cntg_hour),
          open: Number(r.stck_oprc),
          high: Number(r.stck_hgpr),
          low: Number(r.stck_lwpr),
          close: Number(r.stck_prpr),
          volume: Number(r.cntg_vol),
        }))
        .sort((a, b) => a.time - b.time);

      if (rawBars.length > 0) {
        return { bars: aggregateMinuteBars(rawBars, timeframe), isLive: true };
      }
    }
  } catch (err) {
    console.warn(`[KIS API fallback to demo] ${symbol}:`, err);
  }

  return { bars: generateMockKisBars(symbol, timeframe), isLive: false };
}

export async function fetchKisQuote(symbol: string): Promise<TickerQuote> {
  const status = await getKisStatus();
  if (status.configured) {
    try {
      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getQuote(symbol)) as { output?: KisQuoteOutput })
        : await (async () => {
            const res = await fetch(`/api/kis/quote?symbol=${encodeURIComponent(symbol)}`);
            if (!res.ok) throw new Error(`KIS quote HTTP ${res.status}`);
            return (await res.json()) as { output?: KisQuoteOutput };
          })();
      if (json.output?.stck_prpr) {
        return {
          symbol,
          last: Number(json.output.stck_prpr),
          change: Number(json.output.prdy_vrss),
          changePercent: Number(json.output.prdy_ctrt),
          volume: Number(json.output.acml_vol),
          isLive: true,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const base = KIS_BASE_PRICES[symbol] ?? 50000;
  const bars = generateMockKisBars(symbol, '1d', 2);
  const last = bars[bars.length - 1]?.close ?? base;
  const prev = bars[bars.length - 2]?.close ?? base;
  const change = last - prev;
  return {
    symbol,
    last,
    change,
    changePercent: Number(((change / prev) * 100).toFixed(2)),
    volume: bars[bars.length - 1]?.volume ?? 1_250_000,
    isLive: false,
  };
}

function aggregateMinuteBars(bars: CandleBar[], timeframe: Timeframe): CandleBar[] {
  const stepSec = TIMEFRAME_SECONDS[timeframe] ?? 60;
  if (stepSec <= 60) return bars;

  const grouped = new Map<number, CandleBar>();
  for (const b of bars) {
    const bucket = Math.floor(b.time / stepSec) * stepSec;
    const existing = grouped.get(bucket);
    if (!existing) {
      grouped.set(bucket, { ...b, time: bucket });
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.volume += b.volume;
    }
  }
  return Array.from(grouped.values()).sort((a, b) => a.time - b.time);
}

const KIS_US_BASE_PRICES: Record<string, number> = {
  AAPL: 237.5,
  TSLA: 352.4,
  NVDA: 138.6,
  MSFT: 423.8,
  AMZN: 210.3,
  QQQ: 509.2,
  SPY: 602.1,
};

interface KisUsDailyRow {
  xymd: string; // YYYYMMDD
  open: string;
  high: string;
  low: string;
  clos: string;
  tvol: string;
}

interface KisUsMinuteRow {
  kymd?: string;
  khms?: string;
  tymd: string;
  xhms: string;
  open: string;
  high: string;
  low: string;
  last: string;
  evol: string;
}

interface KisUsQuoteOutput {
  last?: string;
  diff?: string;
  rate?: string;
  tvol?: string;
}

function getUsTimeframeParams(tf: Timeframe): { nmin: string; aggTarget: Timeframe | null } {
  if (tf === '1m') return { nmin: '1', aggTarget: null };
  if (tf === '3m') return { nmin: '3', aggTarget: null };
  if (tf === '5m') return { nmin: '5', aggTarget: null };
  if (tf === '15m') return { nmin: '15', aggTarget: null };
  if (tf === '30m') return { nmin: '30', aggTarget: null };
  if (tf === '1h') return { nmin: '60', aggTarget: null };
  return { nmin: '60', aggTarget: tf };
}

export async function fetchKisUsCandles(
  symbol: string,
  excd: 'NAS' | 'NYS' | 'AMS' = 'NAS',
  timeframe: Timeframe
): Promise<{ bars: CandleBar[]; isLive: boolean }> {
  const status = await getKisStatus();
  if (!status.configured) {
    return { bars: generateMockKisUsBars(symbol, timeframe, 300), isLive: false };
  }

  try {
    if (timeframe === '1d' || timeframe === '1w' || timeframe === '1M') {
      const gubn = timeframe === '1M' ? '2' : timeframe === '1w' ? '1' : '0';
      const allRows: KisUsDailyRow[] = [];
      let bymd = '';

      for (let page = 0; page < 2; page++) {
        const json = window.electronAPI?.kis
          ? ((await window.electronAPI.kis.getUsDailyChart(symbol, excd, gubn, bymd)) as {
              output2?: KisUsDailyRow[];
            })
          : await (async () => {
              const res = await fetch(
                `/api/kis/us-daily-chart?symbol=${encodeURIComponent(
                  symbol
                )}&excd=${excd}&gubn=${gubn}&bymd=${bymd}`
              );
              if (!res.ok) throw new Error(`KIS US daily HTTP ${res.status}`);
              return (await res.json()) as { output2?: KisUsDailyRow[] };
            })();

        const rows = (json.output2 ?? []).filter((r) => r.xymd && Number(r.clos) > 0);
        if (rows.length === 0) break;
        allRows.push(...rows);
        const oldest = rows[rows.length - 1]?.xymd;
        if (!oldest || oldest === bymd) break;
        bymd = oldest;
      }

      const dedup = new Map<number, CandleBar>();
      for (const r of allRows) {
        const time = parseKstDateTimeToUtcSeconds(r.xymd, '060000');
        dedup.set(time, {
          time,
          open: Number(r.open),
          high: Number(r.high),
          low: Number(r.low),
          close: Number(r.clos),
          volume: Number(r.tvol),
        });
      }
      const bars = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
      if (bars.length > 0) return { bars, isLive: true };
    } else {
      const { nmin, aggTarget } = getUsTimeframeParams(timeframe);
      const allRows: KisUsMinuteRow[] = [];
      let keyb = '';

      for (let page = 0; page < 3; page++) {
        const json = window.electronAPI?.kis
          ? ((await window.electronAPI.kis.getUsMinuteChart(symbol, excd, nmin, keyb)) as {
              output1?: { keyb?: string };
              output2?: KisUsMinuteRow[];
            })
          : await (async () => {
              const res = await fetch(
                `/api/kis/us-minute-chart?symbol=${encodeURIComponent(
                  symbol
                )}&excd=${excd}&nmin=${nmin}&keyb=${encodeURIComponent(keyb)}`
              );
              if (!res.ok) throw new Error(`KIS US minute HTTP ${res.status}`);
              return (await res.json()) as {
                output1?: { keyb?: string };
                output2?: KisUsMinuteRow[];
              };
            })();

        const rows = (json.output2 ?? []).filter((r) => r.tymd && r.xhms && Number(r.last) > 0);
        if (rows.length === 0) break;
        allRows.push(...rows);

        const nextKeyb =
          json.output1?.keyb ||
          `${rows[rows.length - 1].tymd}${rows[rows.length - 1].xhms}`;
        if (!nextKeyb || nextKeyb === keyb || rows.length < 100) break;
        keyb = nextKeyb;
      }

      const dedup = new Map<number, CandleBar>();
      for (const r of allRows) {
        const ymd = r.kymd && r.kymd.length === 8 ? r.kymd : r.tymd;
        const hms = r.khms && r.khms.length === 6 ? r.khms : r.xhms;
        const time = parseKstDateTimeToUtcSeconds(ymd, hms);
        dedup.set(time, {
          time,
          open: Number(r.open),
          high: Number(r.high),
          low: Number(r.low),
          close: Number(r.last),
          volume: Number(r.evol),
        });
      }
      const rawBars = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
      if (rawBars.length > 0) {
        return {
          bars: aggTarget ? aggregateMinuteBars(rawBars, aggTarget) : rawBars,
          isLive: true,
        };
      }
    }
  } catch (err) {
    console.warn(`[KIS US API fallback to demo] ${symbol}:`, err);
  }

  return { bars: generateMockKisUsBars(symbol, timeframe, 300), isLive: false };
}

/**
 * 국내주식 과거 봉 추가 조회 (좌측 스크롤용).
 * 일/주봉은 기간 범위 페이징, 분봉은 실전 계좌에서 일별분봉(FHKST03010230)을 이용해 최대 1년 이내 과거 분봉 조회.
 */
export async function fetchOlderKisCandles(
  symbol: string,
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<CandleBar[]> {
  const status = await getKisStatus();
  if (!status.configured) return [];

  try {
    if (timeframe === '1d' || timeframe === '1w' || timeframe === '1M') {
      const period = timeframe === '1M' ? 'M' : timeframe === '1w' ? 'W' : 'D';
      const endEpoch = oldestBarTime - 86400;
      const lookbackDays = timeframe === '1M' ? 1800 : timeframe === '1w' ? 730 : 200;
      const endDate = formatUtcOffsetYmd(endEpoch, 9);
      const startDate = formatUtcOffsetYmd(endEpoch - lookbackDays * 86400, 9);

      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getDailyChart(symbol, period, startDate, endDate)) as {
            output2?: KisDailyRow[];
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/daily-chart?symbol=${encodeURIComponent(symbol)}&period=${period}&startDate=${startDate}&endDate=${endDate}`
            );
            if (!res.ok) throw new Error(`KIS daily HTTP ${res.status}`);
            return (await res.json()) as { output2?: KisDailyRow[] };
          })();

      const rows = (json.output2 ?? []).filter((r) => r.stck_bsop_date);
      return rows
        .map((r) => ({
          time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, '153000'),
          open: Number(r.stck_oprc),
          high: Number(r.stck_hgpr),
          low: Number(r.stck_lwpr),
          close: Number(r.stck_clpr),
          volume: Number(r.acml_vol),
        }))
        .filter((b) => b.time < oldestBarTime && b.close > 0)
        .sort((a, b) => a.time - b.time);
    }

    // 분봉: FHKST03010230(주식일별분봉조회)은 실전투자 계좌에서만 지원
    if (status.isPaper) return [];

    const collected: CandleBar[] = [];
    let cursorEpoch = oldestBarTime - 60;
    let emptyHops = 0;

    for (let attempt = 0; attempt < 5; attempt++) {
      const { ymd, hms } = formatUtcOffsetYmdHms(cursorEpoch, 9);
      if (hms < '090000') {
        cursorEpoch = prevWeekdayKstCloseEpoch(cursorEpoch);
        continue;
      }

      const json = window.electronAPI?.kis?.getDailyMinuteChart
        ? ((await window.electronAPI.kis.getDailyMinuteChart(symbol, ymd, hms)) as {
            output2?: KisMinuteRow[];
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/daily-minute-chart?symbol=${encodeURIComponent(symbol)}&date=${ymd}&hour=${hms}`
            );
            if (!res.ok) throw new Error(`KIS daily-minute HTTP ${res.status}`);
            return (await res.json()) as { output2?: KisMinuteRow[] };
          })();

      const rows = (json.output2 ?? []).filter((r) => r.stck_bsop_date && r.stck_cntg_hour);
      const parsed = rows
        .map((r) => ({
          time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, r.stck_cntg_hour),
          open: Number(r.stck_oprc),
          high: Number(r.stck_hgpr),
          low: Number(r.stck_lwpr),
          close: Number(r.stck_prpr),
          volume: Number(r.cntg_vol),
        }))
        .filter((b) => b.time < oldestBarTime && b.close > 0)
        .sort((a, b) => a.time - b.time);

      if (parsed.length === 0) {
        emptyHops += 1;
        if (emptyHops >= 3) break;
        cursorEpoch = prevWeekdayKstCloseEpoch(cursorEpoch);
        continue;
      }

      emptyHops = 0;
      collected.push(...parsed);
      if (collected.length >= 240) break;

      const earliest = parsed[0].time;
      const earliestHms = formatUtcOffsetYmdHms(earliest, 9).hms;
      cursorEpoch =
        earliestHms <= '090500' ? prevWeekdayKstCloseEpoch(earliest) : earliest - 60;
    }

    if (collected.length === 0) return [];
    const dedup = new Map<number, CandleBar>();
    for (const b of collected) dedup.set(b.time, b);
    const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
    return aggregateMinuteBars(sorted, timeframe).filter((b) => b.time < oldestBarTime);
  } catch {
    return [];
  }
}

/**
 * 해외(미국)주식 과거 봉 추가 조회 (좌측 스크롤용).
 */
export async function fetchOlderKisUsCandles(
  symbol: string,
  excd: 'NAS' | 'NYS' | 'AMS' = 'NAS',
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<CandleBar[]> {
  const status = await getKisStatus();
  if (!status.configured) return [];

  try {
    if (timeframe === '1d' || timeframe === '1w' || timeframe === '1M') {
      const gubn = timeframe === '1M' ? '2' : timeframe === '1w' ? '1' : '0';
      const dedup = new Map<number, CandleBar>();
      let bymd = formatUtcOffsetYmd(oldestBarTime - 86400, 9);

      for (let page = 0; page < 3; page++) {
        const json = window.electronAPI?.kis
          ? ((await window.electronAPI.kis.getUsDailyChart(symbol, excd, gubn, bymd)) as {
              output2?: KisUsDailyRow[];
            })
          : await (async () => {
              const res = await fetch(
                `/api/kis/us-daily-chart?symbol=${encodeURIComponent(
                  symbol
                )}&excd=${excd}&gubn=${gubn}&bymd=${bymd}`
              );
              if (!res.ok) throw new Error(`KIS US daily HTTP ${res.status}`);
              return (await res.json()) as { output2?: KisUsDailyRow[] };
            })();

        const rows = (json.output2 ?? []).filter((r) => r.xymd && Number(r.clos) > 0);
        if (rows.length === 0) break;

        let added = 0;
        for (const r of rows) {
          const time = parseKstDateTimeToUtcSeconds(r.xymd, '060000');
          if (time < oldestBarTime && !dedup.has(time)) {
            dedup.set(time, {
              time,
              open: Number(r.open),
              high: Number(r.high),
              low: Number(r.low),
              close: Number(r.clos),
              volume: Number(r.tvol),
            });
            added += 1;
          }
        }

        const oldestYmd = rows[rows.length - 1]?.xymd;
        if (!oldestYmd || added === 0) break;
        const oldestEpoch = parseKstDateTimeToUtcSeconds(oldestYmd, '060000');
        const nextBymd = formatUtcOffsetYmd(oldestEpoch - 86400, 9);
        if (nextBymd >= bymd) break;
        bymd = nextBymd;
      }

      return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
    }

    const { nmin, aggTarget } = getUsTimeframeParams(timeframe);
    const dedup = new Map<number, CandleBar>();
    let keyb = formatNewYorkYmdHms(oldestBarTime - 60);

    for (let page = 0; page < 4; page++) {
      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getUsMinuteChart(symbol, excd, nmin, keyb)) as {
            output1?: { keyb?: string };
            output2?: KisUsMinuteRow[];
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/us-minute-chart?symbol=${encodeURIComponent(
                symbol
              )}&excd=${excd}&nmin=${nmin}&keyb=${encodeURIComponent(keyb)}`
            );
            if (!res.ok) throw new Error(`KIS US minute HTTP ${res.status}`);
            return (await res.json()) as {
              output1?: { keyb?: string };
              output2?: KisUsMinuteRow[];
            };
          })();

      const rows = (json.output2 ?? []).filter((r) => r.tymd && r.xhms && Number(r.last) > 0);
      if (rows.length === 0) break;

      for (const r of rows) {
        const ymd = r.kymd && r.kymd.length === 8 ? r.kymd : r.tymd;
        const hms = r.khms && r.khms.length === 6 ? r.khms : r.xhms;
        const time = parseKstDateTimeToUtcSeconds(ymd, hms);
        if (time < oldestBarTime) {
          dedup.set(time, {
            time,
            open: Number(r.open),
            high: Number(r.high),
            low: Number(r.low),
            close: Number(r.last),
            volume: Number(r.evol),
          });
        }
      }

      const nextKeyb =
        json.output1?.keyb || `${rows[rows.length - 1].tymd}${rows[rows.length - 1].xhms}`;
      if (!nextKeyb || nextKeyb === keyb || rows.length < 100) break;
      keyb = nextKeyb;
    }

    const rawBars = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
    if (rawBars.length === 0) return [];
    const aggregated = aggTarget ? aggregateMinuteBars(rawBars, aggTarget) : rawBars;
    return aggregated.filter((b) => b.time < oldestBarTime);
  } catch {
    return [];
  }
}

export async function fetchKisUsQuote(
  symbol: string,
  excd: 'NAS' | 'NYS' | 'AMS' = 'NAS'
): Promise<TickerQuote> {
  const status = await getKisStatus();
  if (status.configured) {
    try {
      const json = window.electronAPI?.kis
        ? ((await window.electronAPI.kis.getUsQuote(symbol, excd)) as {
            output?: KisUsQuoteOutput;
          })
        : await (async () => {
            const res = await fetch(
              `/api/kis/us-quote?symbol=${encodeURIComponent(symbol)}&excd=${excd}`
            );
            if (!res.ok) throw new Error(`KIS US quote HTTP ${res.status}`);
            return (await res.json()) as { output?: KisUsQuoteOutput };
          })();

      if (json.output?.last && Number(json.output.last) > 0) {
        return {
          symbol,
          last: Number(json.output.last),
          change: Number(json.output.diff ?? 0),
          changePercent: Number(json.output.rate ?? 0),
          volume: Number(json.output.tvol ?? 0),
          isLive: true,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const base = KIS_US_BASE_PRICES[symbol] ?? 150;
  const bars = generateMockKisUsBars(symbol, '1d', 2);
  const last = bars[bars.length - 1]?.close ?? base;
  const prev = bars[bars.length - 2]?.close ?? base;
  const change = Number((last - prev).toFixed(2));
  return {
    symbol,
    last,
    change,
    changePercent: Number(((change / prev) * 100).toFixed(2)),
    volume: bars[bars.length - 1]?.volume ?? 25_000_000,
    isLive: false,
  };
}

export function generateMockKisUsBars(
  symbol: string,
  timeframe: Timeframe,
  count = 300
): CandleBar[] {
  const basePrice = KIS_US_BASE_PRICES[symbol] ?? 150;
  const seedNum = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 41, 0);
  const rand = seededRandom(seedNum + timeframe.length * 23);
  const step = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const endAligned = Math.floor(nowSec / step) * step;

  let price = basePrice * 0.91;
  const bars: CandleBar[] = [];
  const snap = (v: number) => Math.max(0.01, Number(v.toFixed(2)));

  for (let i = count - 1; i >= 0; i--) {
    const time = endAligned - i * step;
    const drift = (rand() - 0.482) * basePrice * 0.015;
    const open = snap(price);
    const close = snap(price + drift);
    const high = snap(Math.max(open, close) + rand() * basePrice * 0.009);
    const low = snap(Math.min(open, close) - rand() * basePrice * 0.009);
    const volume = Math.floor(150_000 + rand() * 1_800_000);
    bars.push({ time, open, high, low, close, volume });
    price = close;
  }
  return bars;
}

const KIS_BASE_PRICES: Record<string, number> = {
  '005930': 58300,  // 삼성전자
  '000660': 176500, // SK하이닉스
  '005380': 218500, // 현대차
  '035420': 194200, // NAVER
  '035720': 41250,  // 카카오
  '373220': 389500, // LG에너지솔루션
};

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function generateMockKisBars(
  symbol: string,
  timeframe: Timeframe,
  count = 200
): CandleBar[] {
  const basePrice = KIS_BASE_PRICES[symbol] ?? 50000;
  const seedNum = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 0);
  const rand = seededRandom(seedNum + timeframe.length * 17);
  const step = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const endAligned = Math.floor(nowSec / step) * step;

  let price = basePrice * 0.94;
  const bars: CandleBar[] = [];
  const tickUnit = basePrice >= 100000 ? 500 : basePrice >= 50000 ? 100 : 50;

  const snap = (v: number) => Math.max(tickUnit, Math.round(v / tickUnit) * tickUnit);

  for (let i = count - 1; i >= 0; i--) {
    const time = endAligned - i * step;
    const drift = (rand() - 0.485) * basePrice * 0.014;
    const open = snap(price);
    const close = snap(price + drift);
    const high = snap(Math.max(open, close) + rand() * basePrice * 0.008);
    const low = snap(Math.min(open, close) - rand() * basePrice * 0.008);
    const volume = Math.floor(50000 + rand() * 450000);
    bars.push({ time, open, high, low, close, volume });
    price = close;
  }
  return bars;
}

/**
 * KIS 실시간 폴링(실제 키 연결 시 3초마다 현재가 갱신, 미연결 시 1.5초 데모 틱)
 */
export function subscribeKisPolling(
  symbol: string,
  timeframe: Timeframe,
  initialLastBar: CandleBar,
  isLive: boolean,
  onBar: (bar: CandleBar) => void,
  options?: { isUs?: boolean; excd?: 'NAS' | 'NYS' | 'AMS' }
): () => void {
  let currentBar = { ...initialLastBar };
  const step = TIMEFRAME_SECONDS[timeframe];
  const intervalMs = isLive ? 3000 : 1500;
  const isUs = Boolean(options?.isUs);
  const excd = options?.excd ?? 'NAS';
  const tickUnit = isUs
    ? 0.01
    : currentBar.close >= 100000
    ? 500
    : currentBar.close >= 50000
    ? 100
    : 50;

  const timer = setInterval(async () => {
    if (isLive) {
      try {
        const quote = isUs ? await fetchKisUsQuote(symbol, excd) : await fetchKisQuote(symbol);
        const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
        if (nowBucket > currentBar.time) {
          currentBar = {
            time: nowBucket,
            open: quote.last,
            high: quote.last,
            low: quote.last,
            close: quote.last,
            volume: 0,
          };
        } else {
          currentBar = {
            ...currentBar,
            high: Math.max(currentBar.high, quote.last),
            low: Math.min(currentBar.low, quote.last),
            close: quote.last,
          };
        }
        onBar(currentBar);
      } catch {
        // Ignore transient poll errors
      }
      return;
    }

    // Demo tick simulation
    const delta = isUs
      ? Number(((Math.random() - 0.49) * currentBar.close * 0.002).toFixed(2))
      : Math.round((Math.random() - 0.49) * 3) * tickUnit;
    const nextClose = isUs
      ? Math.max(0.01, Number((currentBar.close + delta).toFixed(2)))
      : Math.max(tickUnit, currentBar.close + delta);
    const nowBucket = Math.floor(Date.now() / 1000 / step) * step;

    if (nowBucket > currentBar.time) {
      currentBar = {
        time: nowBucket,
        open: currentBar.close,
        high: Math.max(currentBar.close, nextClose),
        low: Math.min(currentBar.close, nextClose),
        close: nextClose,
        volume: Math.floor(Math.random() * 5000),
      };
    } else {
      currentBar = {
        ...currentBar,
        high: Math.max(currentBar.high, nextClose),
        low: Math.min(currentBar.low, nextClose),
        close: nextClose,
        volume: currentBar.volume + Math.floor(Math.random() * 2500),
      };
    }
    onBar(currentBar);
  }, intervalMs);

  return () => clearInterval(timer);
}
