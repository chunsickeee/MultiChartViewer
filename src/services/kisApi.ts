import { CandleBar, TickerQuote, Timeframe } from '../types/chart';
import { ElectronKisStatus } from '../types/electron';
import { TIMEFRAME_SECONDS } from './candleCache';
import {
  barPeriodKey,
  isCalendarTimeframe,
  marketPeriodKey,
} from './marketPeriods';

type KisExchange = 'NAS' | 'NYS' | 'AMS';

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
  acml_vol: string; // 누적 거래량
}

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

const kis = () => window.electronAPI.kis;

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

let cachedKisStatus: ElectronKisStatus | null = null;

export async function getKisStatus(forceRefresh = false): Promise<ElectronKisStatus> {
  if (cachedKisStatus && !forceRefresh) return cachedKisStatus;
  try {
    cachedKisStatus = await kis().getStatus();
    return cachedKisStatus;
  } catch {
    return { configured: false, isPaper: false };
  }
}

export async function saveKisConfig(config: {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}): Promise<ElectronKisStatus> {
  const status = await kis().saveConfig(config);
  cachedKisStatus = status;
  return status;
}

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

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

function parseDailyRows(rows: KisDailyRow[]): CandleBar[] {
  return rows
    .filter((r) => r.stck_bsop_date)
    .map((r) => ({
      time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, '153000'),
      open: Number(r.stck_oprc),
      high: Number(r.stck_hgpr),
      low: Number(r.stck_lwpr),
      close: Number(r.stck_clpr),
      volume: Number(r.acml_vol),
    }))
    .filter((b) => b.close > 0)
    .sort((a, b) => a.time - b.time);
}

function parseMinuteRows(rows: KisMinuteRow[]): CandleBar[] {
  return rows
    .filter((r) => r.stck_bsop_date && r.stck_cntg_hour)
    .map((r) => ({
      time: parseKstDateTimeToUtcSeconds(r.stck_bsop_date, r.stck_cntg_hour),
      open: Number(r.stck_oprc),
      high: Number(r.stck_hgpr),
      low: Number(r.stck_lwpr),
      close: Number(r.stck_prpr),
      volume: Number(r.cntg_vol),
    }))
    .filter((b) => b.close > 0)
    .sort((a, b) => a.time - b.time);
}

function usDailyRowToBar(r: KisUsDailyRow): CandleBar {
  return {
    time: parseKstDateTimeToUtcSeconds(r.xymd, '060000'),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.clos),
    volume: Number(r.tvol),
  };
}

function usMinuteRowToBar(r: KisUsMinuteRow): CandleBar {
  const ymd = r.kymd && r.kymd.length === 8 ? r.kymd : r.tymd;
  const hms = r.khms && r.khms.length === 6 ? r.khms : r.xhms;
  return {
    time: parseKstDateTimeToUtcSeconds(ymd, hms),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.last),
    volume: Number(r.evol),
  };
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

function calendarPeriodCode(tf: Timeframe): 'D' | 'W' | 'M' {
  return tf === '1M' ? 'M' : tf === '1w' ? 'W' : 'D';
}

// ---------------------------------------------------------------------------
// Latest candles (throw on provider errors — callers decide on cache fallback)
// ---------------------------------------------------------------------------

/** 국내 주식 최신 봉 조회. API 오류는 예외로 전달됩니다(가짜 데이터로 대체하지 않음). */
export async function fetchKisCandles(symbol: string, timeframe: Timeframe): Promise<CandleBar[]> {
  if (isCalendarTimeframe(timeframe)) {
    const json = (await kis().getDailyChart(symbol, calendarPeriodCode(timeframe))) as {
      output2?: KisDailyRow[];
    };
    return parseDailyRows(json.output2 ?? []);
  }
  const json = (await kis().getMinuteChart(symbol, '153000')) as { output2?: KisMinuteRow[] };
  return aggregateMinuteBars(parseMinuteRows(json.output2 ?? []), timeframe);
}

/** 미국 주식 최신 봉 조회 (KIS 해외시세). */
export async function fetchKisUsCandles(
  symbol: string,
  excd: KisExchange,
  timeframe: Timeframe
): Promise<CandleBar[]> {
  if (isCalendarTimeframe(timeframe)) {
    const gubn = timeframe === '1M' ? '2' : timeframe === '1w' ? '1' : '0';
    const dedup = new Map<number, CandleBar>();
    let bymd = '';
    for (let page = 0; page < 2; page++) {
      const json = (await kis().getUsDailyChart(symbol, excd, gubn, bymd)) as {
        output2?: KisUsDailyRow[];
      };
      const rows = (json.output2 ?? []).filter((r) => r.xymd && Number(r.clos) > 0);
      if (rows.length === 0) break;
      for (const r of rows) {
        const bar = usDailyRowToBar(r);
        dedup.set(bar.time, bar);
      }
      const oldest = rows[rows.length - 1]?.xymd;
      if (!oldest || oldest === bymd) break;
      bymd = oldest;
    }
    return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  }

  const { nmin, aggTarget } = getUsTimeframeParams(timeframe);
  const dedup = new Map<number, CandleBar>();
  let keyb = '';
  for (let page = 0; page < 3; page++) {
    const json = (await kis().getUsMinuteChart(symbol, excd, nmin, keyb)) as {
      output1?: { keyb?: string };
      output2?: KisUsMinuteRow[];
    };
    const rows = (json.output2 ?? []).filter((r) => r.tymd && r.xhms && Number(r.last) > 0);
    if (rows.length === 0) break;
    for (const r of rows) {
      const bar = usMinuteRowToBar(r);
      dedup.set(bar.time, bar);
    }
    const nextKeyb =
      json.output1?.keyb || `${rows[rows.length - 1].tymd}${rows[rows.length - 1].xhms}`;
    if (!nextKeyb || nextKeyb === keyb || rows.length < 100) break;
    keyb = nextKeyb;
  }
  const rawBars = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  return aggTarget ? aggregateMinuteBars(rawBars, aggTarget) : rawBars;
}

// ---------------------------------------------------------------------------
// Older candles (left-scroll pagination). Errors propagate so the chart can retry later.
// ---------------------------------------------------------------------------

/**
 * 국내주식 과거 봉 추가 조회.
 * 일/주/월봉은 기간 범위 페이징, 분봉은 실전 계좌에서 일별분봉(FHKST03010230)으로 최대 1년 이내 조회.
 */
export async function fetchOlderKisCandles(
  symbol: string,
  timeframe: Timeframe,
  oldestBarTime: number,
  isPaper: boolean
): Promise<CandleBar[]> {
  if (isCalendarTimeframe(timeframe)) {
    const endEpoch = oldestBarTime - 86400;
    const lookbackDays = timeframe === '1M' ? 1800 : timeframe === '1w' ? 730 : 200;
    const endDate = formatUtcOffsetYmd(endEpoch, 9);
    const startDate = formatUtcOffsetYmd(endEpoch - lookbackDays * 86400, 9);
    const json = (await kis().getDailyChart(
      symbol,
      calendarPeriodCode(timeframe),
      startDate,
      endDate
    )) as { output2?: KisDailyRow[] };
    return parseDailyRows(json.output2 ?? []).filter((b) => b.time < oldestBarTime);
  }

  // 분봉: FHKST03010230(주식일별분봉조회)은 실전투자 계좌에서만 지원
  if (isPaper) return [];

  const collected: CandleBar[] = [];
  let cursorEpoch = oldestBarTime - 60;
  let emptyHops = 0;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { ymd, hms } = formatUtcOffsetYmdHms(cursorEpoch, 9);
    if (hms < '090000') {
      cursorEpoch = prevWeekdayKstCloseEpoch(cursorEpoch);
      continue;
    }

    const json = (await kis().getDailyMinuteChart(symbol, ymd, hms)) as {
      output2?: KisMinuteRow[];
    };
    const parsed = parseMinuteRows(json.output2 ?? []).filter((b) => b.time < oldestBarTime);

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
    cursorEpoch = earliestHms <= '090500' ? prevWeekdayKstCloseEpoch(earliest) : earliest - 60;
  }

  if (collected.length === 0) return [];
  const dedup = new Map<number, CandleBar>();
  for (const b of collected) dedup.set(b.time, b);
  const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  return aggregateMinuteBars(sorted, timeframe).filter((b) => b.time < oldestBarTime);
}

/** 해외(미국)주식 과거 봉 추가 조회. */
export async function fetchOlderKisUsCandles(
  symbol: string,
  excd: KisExchange,
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<CandleBar[]> {
  if (isCalendarTimeframe(timeframe)) {
    const gubn = timeframe === '1M' ? '2' : timeframe === '1w' ? '1' : '0';
    const dedup = new Map<number, CandleBar>();
    let bymd = formatUtcOffsetYmd(oldestBarTime - 86400, 9);

    for (let page = 0; page < 3; page++) {
      const json = (await kis().getUsDailyChart(symbol, excd, gubn, bymd)) as {
        output2?: KisUsDailyRow[];
      };
      const rows = (json.output2 ?? []).filter((r) => r.xymd && Number(r.clos) > 0);
      if (rows.length === 0) break;

      let added = 0;
      for (const r of rows) {
        const bar = usDailyRowToBar(r);
        if (bar.time < oldestBarTime && !dedup.has(bar.time)) {
          dedup.set(bar.time, bar);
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
    const json = (await kis().getUsMinuteChart(symbol, excd, nmin, keyb)) as {
      output1?: { keyb?: string };
      output2?: KisUsMinuteRow[];
    };
    const rows = (json.output2 ?? []).filter((r) => r.tymd && r.xhms && Number(r.last) > 0);
    if (rows.length === 0) break;

    for (const r of rows) {
      const bar = usMinuteRowToBar(r);
      if (bar.time < oldestBarTime) dedup.set(bar.time, bar);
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
}

// ---------------------------------------------------------------------------
// Quotes (real quotes throw on error; demo quotes are explicit and never `isLive`)
// ---------------------------------------------------------------------------

export async function fetchKisQuote(symbol: string): Promise<TickerQuote> {
  const json = (await kis().getQuote(symbol)) as { output?: KisQuoteOutput };
  const last = Number(json.output?.stck_prpr);
  if (!Number.isFinite(last) || last <= 0) {
    throw new Error(`KIS quote unavailable for ${symbol}`);
  }
  return {
    symbol,
    last,
    change: Number(json.output?.prdy_vrss ?? 0),
    changePercent: Number(json.output?.prdy_ctrt ?? 0),
    volume: Number(json.output?.acml_vol ?? 0),
    isLive: true,
  };
}

export async function fetchKisUsQuote(symbol: string, excd: KisExchange): Promise<TickerQuote> {
  const json = (await kis().getUsQuote(symbol, excd)) as { output?: KisUsQuoteOutput };
  const last = Number(json.output?.last);
  if (!Number.isFinite(last) || last <= 0) {
    throw new Error(`KIS US quote unavailable for ${symbol}`);
  }
  return {
    symbol,
    last,
    change: Number(json.output?.diff ?? 0),
    changePercent: Number(json.output?.rate ?? 0),
    volume: Number(json.output?.tvol ?? 0),
    isLive: true,
  };
}

export function demoKisQuote(symbol: string, isUs: boolean): TickerQuote {
  const bars = isUs ? generateMockKisUsBars(symbol, '1d', 2) : generateMockKisBars(symbol, '1d', 2);
  const last = bars[bars.length - 1].close;
  const prev = bars[bars.length - 2].close;
  const change = Number((last - prev).toFixed(2));
  return {
    symbol,
    last,
    change,
    changePercent: Number(((change / prev) * 100).toFixed(2)),
    volume: bars[bars.length - 1].volume,
    isLive: false,
  };
}

// ---------------------------------------------------------------------------
// Demo (simulated) data — only used when KIS keys are not configured
// ---------------------------------------------------------------------------

const KIS_US_BASE_PRICES: Record<string, number> = {
  AAPL: 237.5,
  TSLA: 352.4,
  NVDA: 138.6,
  MSFT: 423.8,
  AMZN: 210.3,
  QQQ: 509.2,
  SPY: 602.1,
};

const KIS_BASE_PRICES: Record<string, number> = {
  '005930': 58300, // 삼성전자
  '000660': 176500, // SK하이닉스
  '005380': 218500, // 현대차
  '035420': 194200, // NAVER
  '035720': 41250, // 카카오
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

export function generateMockKisBars(symbol: string, timeframe: Timeframe, count = 200): CandleBar[] {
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

/** Simulated ticks for demo charts (no KIS keys). Never feeds alerts or the cache. */
export function subscribeKisDemoTicks(
  timeframe: Timeframe,
  initialLastBar: CandleBar,
  isUs: boolean,
  onBar: (bar: CandleBar) => void
): () => void {
  let currentBar = { ...initialLastBar };
  const step = TIMEFRAME_SECONDS[timeframe];
  const tickUnit = isUs
    ? 0.01
    : currentBar.close >= 100000
    ? 500
    : currentBar.close >= 50000
    ? 100
    : 50;

  const timer = window.setInterval(() => {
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
  }, 1500);

  return () => window.clearInterval(timer);
}

// ---------------------------------------------------------------------------
// Live polling (real KIS keys)
// ---------------------------------------------------------------------------

const LIVE_POLL_MS = 3000;
const CALENDAR_REFETCH_MS = 60_000;

/**
 * Polls the KIS current price and folds it into the latest bar.
 *
 * - Daily/weekly/monthly: the current bar is only updated while "now" (in the exchange's time
 *   zone) is in the same calendar period as the bar. When a new period starts, the latest bars
 *   are re-fetched from the chart API so the new bar gets the provider's own timestamp — no more
 *   epoch-aligned phantom bars (00:00 UTC days, Thursday weeks, 30-day "months").
 * - Intraday: a new bucket bar is only opened when trading actually happened (cumulative volume
 *   grew or the price moved), so no flat bars are produced outside market hours. Bar volume is
 *   derived from the growth of the day's cumulative volume.
 */
export function subscribeKisLivePolling(
  symbol: string,
  timeframe: Timeframe,
  initialLastBar: CandleBar,
  market: { isUs: boolean; excd: KisExchange },
  onBar: (bar: CandleBar) => void
): () => void {
  let currentBar = { ...initialLastBar };
  let stopped = false;
  let inFlight = false;
  let lastCumVolume: number | null = null;
  let lastPrice: number | null = null;
  let lastRefetchAt = 0;
  const step = TIMEFRAME_SECONDS[timeframe];
  const timeZone = market.isUs ? 'America/New_York' : 'Asia/Seoul';

  const fetchQuote = () =>
    market.isUs ? fetchKisUsQuote(symbol, market.excd) : fetchKisQuote(symbol);

  const pollCalendar = async (tf: '1d' | '1w' | '1M') => {
    const nowKey = marketPeriodKey(Date.now(), tf, timeZone);
    if (nowKey !== barPeriodKey(currentBar.time, tf)) {
      // New (or not-yet-started) period: let the chart API provide the authoritative bar.
      if (Date.now() - lastRefetchAt < CALENDAR_REFETCH_MS) return;
      lastRefetchAt = Date.now();
      const bars = market.isUs
        ? await fetchKisUsCandles(symbol, market.excd, tf)
        : await fetchKisCandles(symbol, tf);
      const latest = bars[bars.length - 1];
      if (stopped || !latest || latest.time < currentBar.time) return;
      currentBar = { ...latest };
      onBar(currentBar);
      return;
    }

    const quote = await fetchQuote();
    if (stopped) return;
    currentBar = {
      ...currentBar,
      high: Math.max(currentBar.high, quote.last),
      low: Math.min(currentBar.low, quote.last),
      close: quote.last,
      // The quote's volume is the session's cumulative volume == the daily bar volume.
      volume: tf === '1d' && quote.volume > 0 ? quote.volume : currentBar.volume,
    };
    onBar(currentBar);
  };

  const pollIntraday = async () => {
    const quote = await fetchQuote();
    if (stopped) return;
    const volumeDelta =
      lastCumVolume !== null && quote.volume >= lastCumVolume ? quote.volume - lastCumVolume : 0;
    const traded = volumeDelta > 0 || (lastPrice !== null && quote.last !== lastPrice);
    lastCumVolume = quote.volume;
    lastPrice = quote.last;

    const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
    if (nowBucket > currentBar.time) {
      if (!traded) return; // market closed / no trades → don't fabricate a flat bar
      currentBar = {
        time: nowBucket,
        open: quote.last,
        high: quote.last,
        low: quote.last,
        close: quote.last,
        volume: volumeDelta,
      };
    } else {
      currentBar = {
        ...currentBar,
        high: Math.max(currentBar.high, quote.last),
        low: Math.min(currentBar.low, quote.last),
        close: quote.last,
        volume: currentBar.volume + volumeDelta,
      };
    }
    onBar(currentBar);
  };

  const tick = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      if (isCalendarTimeframe(timeframe)) {
        await pollCalendar(timeframe);
      } else {
        await pollIntraday();
      }
    } catch {
      // Transient poll error — keep the last good bar and retry on the next tick.
    } finally {
      inFlight = false;
    }
  };

  const timer = window.setInterval(() => void tick(), LIVE_POLL_MS);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
