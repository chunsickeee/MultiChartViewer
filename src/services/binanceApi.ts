import { CandleBar, TickerQuote, Timeframe } from '../types/chart';
import { TIMEFRAME_SECONDS, mergeCandleBars } from './candleCache';

// REST calls go through the main process (electron/binanceClient.cts);
// real-time WebSocket streams stay in the renderer.
const BINANCE_WS = 'wss://stream.binance.com:9443/ws';
const BINANCE_WS_COMBINED = 'wss://stream.binance.com:9443/stream';
const RECONNECT_MS = 3000;

export async function fetchBinanceKlines(
  symbol: string,
  interval: Timeframe,
  limit = 1000,
  range?: { startTime?: number; endTime?: number }
): Promise<CandleBar[]> {
  return window.electronAPI.binance.getKlines(symbol, interval, limit, range);
}

export async function fetchBinanceTickers(symbols: string[]): Promise<Record<string, TickerQuote>> {
  if (symbols.length === 0) return {};
  return window.electronAPI.binance.getTickers(symbols);
}

/**
 * Fetches only missing candles since the cached tail (overlapping the last 1-2 bars
 * to refresh any previously open bar). Falls back to a fresh 1000-bar tail (and asks the
 * caller to reset the cache) if the gap is too large to bridge within 5 pages.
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
    const chunk = await fetchBinanceKlines(symbol, interval, 1000, { startTime: cursorMs });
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

  // Cache too stale to catch up → reset with a contiguous latest window instead of leaving a gap.
  if (nowSec - lastFetchedTime > tfSec * 100) {
    const fresh = await fetchBinanceKlines(symbol, interval, 1000);
    return { deltaBars: fresh, resetCache: true };
  }

  return { deltaBars: mergedDelta, resetCache: false };
}

/** Fetches up to 3 pages of bars strictly older than `oldestBarTime`. */
export async function fetchOlderBinanceKlines(
  symbol: string,
  interval: Timeframe,
  oldestBarTime: number
): Promise<{ bars: CandleBar[]; hasMore: boolean }> {
  const collected: CandleBar[] = [];
  let cursorEndMs = oldestBarTime * 1000 - 1;
  let hasMore = true;
  const MAX_BACKWARD_PAGES = 3;

  for (let page = 0; page < MAX_BACKWARD_PAGES; page++) {
    const chunk = await fetchBinanceKlines(symbol, interval, 1000, { endTime: cursorEndMs });
    const olderChunk = chunk.filter((b) => b.time < oldestBarTime);
    if (olderChunk.length === 0) {
      hasMore = false;
      break;
    }
    collected.push(...olderChunk);
    if (chunk.length < 1000) {
      hasMore = false;
      break;
    }
    const nextEndMs = olderChunk[0].time * 1000 - 1;
    if (nextEndMs >= cursorEndMs) {
      hasMore = false;
      break;
    }
    cursorEndMs = nextEndMs;
  }

  return {
    bars: mergeCandleBars([], collected).filter((b) => b.time < oldestBarTime),
    hasMore,
  };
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

function connectWithReconnect(
  url: string,
  onMessage: (data: string) => void
): () => void {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closedByCaller) return;
    ws = new WebSocket(url);
    ws.onmessage = (event) => onMessage(event.data as string);
    ws.onclose = () => {
      if (!closedByCaller) {
        reconnectTimer = setTimeout(connect, RECONNECT_MS);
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

export function subscribeBinanceKline(
  symbol: string,
  interval: Timeframe,
  onBar: (bar: CandleBar) => void
): () => void {
  const stream = `${symbol.toLowerCase()}@kline_${interval}`;
  return connectWithReconnect(`${BINANCE_WS}/${stream}`, (data) => {
    try {
      const msg = JSON.parse(data) as BinanceKlineEvent;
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
  });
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
 * Subscribes up to 1,024 Binance tickers over a single combined WebSocket stream (`@ticker`).
 */
export function subscribeBinanceWatchlistTickers(
  symbols: string[],
  onTicker: (quote: TickerQuote) => void
): () => void {
  const unique = Array.from(new Set(symbols.map((s) => s.toUpperCase()))).slice(0, 1024);
  if (unique.length === 0) return () => {};

  const streams = unique.map((s) => `${s.toLowerCase()}@ticker`).join('/');
  return connectWithReconnect(`${BINANCE_WS_COMBINED}?streams=${streams}`, (data) => {
    try {
      const msg = JSON.parse(data) as BinanceCombinedTickerMsg;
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
  });
}
