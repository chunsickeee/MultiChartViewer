import { CandleBar, SymbolInfo, Timeframe } from '../types/chart';

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '6h': 21600,
  '12h': 43200,
  '1d': 86400,
  '1w': 604800,
  '1M': 2592000,
};

function isValidBar(b: CandleBar): boolean {
  return (
    Number.isFinite(b.time) &&
    Number.isFinite(b.open) &&
    Number.isFinite(b.high) &&
    Number.isFinite(b.low) &&
    Number.isFinite(b.close) &&
    Number.isFinite(b.volume)
  );
}

/** Merges two bar lists by `time` (incoming wins), sorted ascending, dropping invalid bars. */
export function mergeCandleBars(existing: CandleBar[], incoming: CandleBar[]): CandleBar[] {
  const map = new Map<number, CandleBar>();
  for (const b of existing) {
    if (isValidBar(b)) map.set(b.time, b);
  }
  for (const b of incoming) {
    if (isValidBar(b)) map.set(b.time, b);
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

function cacheKey(symbolInfo: SymbolInfo, timeframe: Timeframe) {
  return { source: symbolInfo.source, symbol: symbolInfo.symbol, timeframe };
}

export async function readCachedCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe
): Promise<CandleBar[]> {
  try {
    const entry = await window.electronAPI.candleCache.get(cacheKey(symbolInfo, timeframe));
    return entry?.bars ?? [];
  } catch (err) {
    console.warn('[candleCache] read failed:', err);
    return [];
  }
}

/**
 * Persists real (non-demo) bars. Only the touched cache chunks are rewritten on disk,
 * and no data is sent back — callers merge locally with `mergeCandleBars`.
 */
export async function persistCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  bars: CandleBar[]
): Promise<void> {
  const clean = mergeCandleBars([], bars);
  if (clean.length === 0) return;
  try {
    await window.electronAPI.candleCache.upsert(cacheKey(symbolInfo, timeframe), clean);
  } catch (err) {
    console.warn('[candleCache] write failed:', err);
  }
}

/** Replaces the whole cached series (used when the cache must be reset or repaired). */
export async function replaceCachedCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  bars: CandleBar[]
): Promise<void> {
  try {
    await window.electronAPI.candleCache.replace(cacheKey(symbolInfo, timeframe), bars);
  } catch (err) {
    console.warn('[candleCache] replace failed:', err);
  }
}

export async function clearCachedCandles(
  symbolInfo?: SymbolInfo,
  timeframe?: Timeframe
): Promise<void> {
  try {
    await window.electronAPI.candleCache.clear(
      symbolInfo && timeframe ? cacheKey(symbolInfo, timeframe) : undefined
    );
  } catch (err) {
    console.warn('[candleCache] clear failed:', err);
  }
}
