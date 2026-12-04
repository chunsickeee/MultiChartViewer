import { CandleBar, TickerQuote, Timeframe } from '../types/chart';
import { TIMEFRAME_SECONDS, mergeCandleBars } from './candleCache';

const BINANCE_REST_PROD = 'https://api.binance.com/api/v3';
const BINANCE_WS_PROD = 'wss://stream.binance.com:9443/ws';

export interface BinanceStatusResponse {
  configured: boolean;
  useTestnet: boolean;
  apiKeyPreview?: string;
}

export async function getBinanceStatus(
  _forceRefresh = false
): Promise<BinanceStatusResponse> {
  return { configured: false, useTestnet: false };
}

export async function saveBinanceConfig(config: {
  apiKey: string;
  apiSecret: string;
  useTestnet?: boolean;
}): Promise<BinanceStatusResponse> {
  if (!window.electronAPI?.binance) {
    return { configured: false, useTestnet: false };
  }
  return window.electronAPI.binance.saveConfig(config);
}

function getRestBase(): string {
  return BINANCE_REST_PROD;
}

function getWsBase(): string {
  return BINANCE_WS_PROD;
}

function getWsStreamOrigin(): string {
  return 'wss://stream.binance.com:9443/stream';
}

type BinanceRawKline = [
  number, // Open time (ms)
  string, // Open
  string, // High
  string, // Low
  string, // Close
  string, // Volume
  number, // Close time
  string, // Quote asset volume
  number, // Number of trades
  string, // Taker buy base asset volume
  string, // Taker buy quote asset volume
  string  // Ignore
];

export async function fetchBinanceKlines(
  symbol: string,
  interval: Timeframe,
  limit = 1000,
  range?: { startTime?: number; endTime?: number }
): Promise<CandleBar[]> {
  const params = new URLSearchParams({
    symbol,
    interval,
    limit: String(limit),
  });
  if (range?.startTime !== undefined) {
    params.set('startTime', String(Math.floor(range.startTime)));
  }
  if (range?.endTime !== undefined) {
    params.set('endTime', String(Math.floor(range.endTime)));
  }
  await getBinanceStatus();
  const url = `${getRestBase()}/klines?${params.toString()}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Binance klines HTTP ${res.status}`);
  }
  const raw = (await res.json()) as BinanceRawKline[];
  return raw.map((k) => ({
    time: Math.floor(k[0] / 1000),
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

/**
 * Fetches only missing candles since the cached tail (overlapping the last 1-2 bars
 * to refresh any previously open bar). Falls back cleanly to a fresh 1000-bar tail
 * if the cache gap is too large to bridge within 5 pages.
 */
export async function fetchBinanceKlinesIncremental(
  symbol: string,
  interval: Timeframe,
  cachedBars: CandleBar[]
): Promise<{ deltaBars: CandleBar[]; resetCache: boolean }> {
  if (cachedBars.length === 0) {
    const fresh = await fetchBinanceKlines(symbol, interval, 1000);
    return { deltaBars: fresh, resetCache: false };
  }

  const overlapIdx = Math.max(0, cachedBars.length - 2);
  let cursorMs = cachedBars[overlapIdx].time * 1000;
  const collected: CandleBar[] = [];
  const MAX_FORWARD_PAGES = 5;

  for (let page = 0; page < MAX_FORWARD_PAGES; page++) {
    const chunk = await fetchBinanceKlines(symbol, interval, 1000, {
      startTime: cursorMs,
    });
    if (chunk.length === 0) break;
    collected.push(...chunk);
    if (chunk.length < 1000) {
      return { deltaBars: mergeCandleBars([], collected), resetCache: false };
    }
    const nextCursorMs = chunk[chunk.length - 1].time * 1000 + 1;
    if (nextCursorMs <= cursorMs) break;
    cursorMs = nextCursorMs;
  }

  const mergedDelta = mergeCandleBars([], collected);
  const lastFetchedTime = mergedDelta[mergedDelta.length - 1]?.time ?? 0;
  const tfSec = TIMEFRAME_SECONDS[interval];
  const nowSec = Math.floor(Date.now() / 1000);

  // If the cache was stale by > 5,000 bars and still couldn't catch up to present,
  // reset with a contiguous latest 1,000-bar window instead of leaving a gap.
  if (nowSec - lastFetchedTime > tfSec * 100) {
    const fresh = await fetchBinanceKlines(symbol, interval, 1000);
    return { deltaBars: fresh, resetCache: true };
  }

  return { deltaBars: mergedDelta, resetCache: false };
}

interface BinanceKlineEvent {
  e: string;
  k: {
    t: number; // Kline start time (ms)
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
  };
}

export function subscribeBinanceKline(
  symbol: string,
  interval: Timeframe,
  onBar: (bar: CandleBar) => void
): () => void {
  const stream = `${symbol.toLowerCase()}@kline_${interval}`;
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closedByCaller) return;
    ws = new WebSocket(`${getWsBase()}/${stream}`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as BinanceKlineEvent;
        if (!msg.k) return;
        onBar({
          time: Math.floor(msg.k.t / 1000),
          open: parseFloat(msg.k.o),
          high: parseFloat(msg.k.h),
          low: parseFloat(msg.k.l),
          close: parseFloat(msg.k.c),
          volume: parseFloat(msg.k.v),
        });
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (!closedByCaller) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    ws?.close();
  };
}

interface BinanceCombinedTickerMsg {
  stream?: string;
  data?: {
    s?: string; // symbol
    c?: string; // lastPrice
    p?: string; // priceChange
    P?: string; // priceChangePercent
    v?: string; // base volume
  };
}

/**
 * Subscribes up to 1,024 Binance watchlist tickers over a single combined WebSocket stream (`@ticker`)
 * so every Watchlist row receives live sub-second price/percent/volume updates.
 */
export function subscribeBinanceWatchlistTickers(
  symbols: string[],
  onTicker: (quote: TickerQuote) => void
): () => void {
  const unique = Array.from(new Set(symbols.map((s) => s.toUpperCase()))).slice(0, 1024);
  if (unique.length === 0) return () => {};

  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = async () => {
    await getBinanceStatus().catch(() => undefined);
    if (closedByCaller) return;

    const streams = unique.map((s) => `${s.toLowerCase()}@ticker`).join('/');
    ws = new WebSocket(`${getWsStreamOrigin()}?streams=${streams}`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as BinanceCombinedTickerMsg;
        const d = msg.data;
        if (!d?.s || !d.c) return;
        const last = parseFloat(d.c);
        const change = parseFloat(d.p ?? '0');
        const changePercent = parseFloat(d.P ?? '0');
        const volume = parseFloat(d.v ?? '0');
        if (!Number.isFinite(last)) return;

        onTicker({
          symbol: d.s,
          last,
          change: Number.isFinite(change) ? change : 0,
          changePercent: Number.isFinite(changePercent) ? changePercent : 0,
          volume: Number.isFinite(volume) ? volume : 0,
          isLive: true,
        });
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (!closedByCaller) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  void connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    ws?.close();
  };
}

interface Binance24hrTicker {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  volume: string;
}

export async function fetchBinanceTickers(symbols: string[]): Promise<Record<string, TickerQuote>> {
  if (symbols.length === 0) return {};
  await getBinanceStatus();
  const restBase = getRestBase();
  const out: Record<string, TickerQuote> = {};
  const unique = Array.from(new Set(symbols));
  const CHUNK_SIZE = 40;

  const parseBatch = (data: Binance24hrTicker[]) => {
    for (const item of data) {
      out[item.symbol] = {
        symbol: item.symbol,
        last: parseFloat(item.lastPrice),
        change: parseFloat(item.priceChange),
        changePercent: parseFloat(item.priceChangePercent),
        volume: parseFloat(item.volume),
        isLive: true,
      };
    }
  };

  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const batch = unique.slice(i, i + CHUNK_SIZE);
    const query = JSON.stringify(batch);
    const url = `${restBase}/ticker/24hr?symbols=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (res.ok) {
      parseBatch((await res.json()) as Binance24hrTicker[]);
      continue;
    }

    // Fallback per-symbol if one custom ticker in the batch was delisted or rejected
    await Promise.all(
      batch.map(async (sym) => {
        try {
          const singleRes = await fetch(
            `${restBase}/ticker/24hr?symbol=${encodeURIComponent(sym)}`
          );
          if (!singleRes.ok) return;
          const item = (await singleRes.json()) as Binance24hrTicker;
          parseBatch([item]);
        } catch {
          // Ignore invalid single ticker
        }
      })
    );
  }

  return out;
}
