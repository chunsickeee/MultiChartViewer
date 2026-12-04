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

export function mergeCandleBars(
  existing: CandleBar[],
  incoming: CandleBar[]
): CandleBar[] {
  const map = new Map<number, CandleBar>();
  for (const b of existing) {
    if (Number.isFinite(b.time) && Number.isFinite(b.close)) {
      map.set(b.time, b);
    }
  }
  for (const b of incoming) {
    if (Number.isFinite(b.time) && Number.isFinite(b.close)) {
      map.set(b.time, b);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

export async function readCachedCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe
): Promise<CandleBar[]> {
  if (!window.electronAPI?.candleCache) return [];
  try {
    const entry = await window.electronAPI.candleCache.get({
      source: symbolInfo.source,
      symbol: symbolInfo.symbol,
      timeframe,
    });
    return entry?.bars ?? [];
  } catch {
    return [];
  }
}

export async function upsertCachedCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  bars: CandleBar[],
  isLive: boolean
): Promise<CandleBar[]> {
  const clean = mergeCandleBars([], bars);
  if (!isLive || clean.length === 0 || !window.electronAPI?.candleCache) {
    return clean;
  }
  try {
    return await window.electronAPI.candleCache.upsert(
      {
        source: symbolInfo.source,
        symbol: symbolInfo.symbol,
        timeframe,
      },
      clean,
      true
    );
  } catch {
    return clean;
  }
}

export async function clearCachedCandles(
  symbolInfo?: SymbolInfo,
  timeframe?: Timeframe
): Promise<void> {
  if (!window.electronAPI?.candleCache) return;
  try {
    await window.electronAPI.candleCache.clear(
      symbolInfo && timeframe
        ? {
            source: symbolInfo.source,
            symbol: symbolInfo.symbol,
            timeframe,
          }
        : undefined
    );
  } catch {
    // Ignore cache cleanup errors
  }
}
