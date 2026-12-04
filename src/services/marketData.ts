import { CandleBar, MarketDataMode, SymbolInfo, Timeframe } from '../types/chart';
import {
  mergeCandleBars,
  persistCandles,
  readCachedCandles,
  replaceCachedCandles,
} from './candleCache';
import { getAdapter } from './dataSources';

export interface LoadedMarketData {
  bars: CandleBar[];
  mode: MarketDataMode;
  /** Provider error message when falling back to cached data. */
  error?: string;
}

export interface LoadCandlesOptions {
  /** Called as soon as cached bars are read from disk, before the network sync completes. */
  onCachedBars?: (bars: CandleBar[]) => void;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Loads a series: disk cache first (rendered immediately), then an incremental provider sync.
 * - provider OK            → `live`, delta persisted to cache
 * - provider error + cache → `cached` (real but possibly stale data, no simulated fill-in)
 * - provider error, no cache → throws (the chart shows the error)
 * - KIS without keys       → `demo` (simulated, never persisted)
 */
export async function loadCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  options?: LoadCandlesOptions
): Promise<LoadedMarketData> {
  const adapter = getAdapter(symbolInfo.source);

  let cachedBars = await readCachedCandles(symbolInfo, timeframe);
  if (adapter.normalizeCached && cachedBars.length > 0) {
    const normalized = adapter.normalizeCached(symbolInfo, timeframe, cachedBars);
    if (normalized !== cachedBars) {
      cachedBars = normalized;
      void replaceCachedCandles(symbolInfo, timeframe, normalized);
    }
  }
  if (cachedBars.length > 0) {
    options?.onCachedBars?.(cachedBars);
  }

  let result;
  try {
    result = await adapter.fetchLatest(symbolInfo, timeframe, cachedBars);
  } catch (err) {
    console.warn(`[marketData] ${symbolInfo.source}:${symbolInfo.symbol} sync failed:`, err);
    if (cachedBars.length > 0) {
      return { bars: cachedBars, mode: 'cached', error: errorMessage(err) };
    }
    throw err;
  }

  if (result.mode === 'demo') {
    return { bars: mergeCandleBars([], result.bars), mode: 'demo' };
  }

  if (result.replaceCache) {
    await replaceCachedCandles(symbolInfo, timeframe, result.bars);
    return { bars: mergeCandleBars([], result.bars), mode: 'live' };
  }

  if (result.bars.length === 0 && cachedBars.length === 0) {
    throw new Error('표시할 시세 데이터가 없습니다.');
  }

  void persistCandles(symbolInfo, timeframe, result.bars);
  let merged = mergeCandleBars(cachedBars, result.bars);
  if (adapter.normalizeCached) {
    merged = adapter.normalizeCached(symbolInfo, timeframe, merged);
  }
  return { bars: merged, mode: 'live' };
}

export interface LoadOlderCandlesResult {
  /** Only the newly loaded bars (strictly older than the requested time). */
  bars: CandleBar[];
  hasMore: boolean;
}

/** Fetches older history before `oldestBarTime` and persists it. Only call for `live` series. */
export async function loadOlderCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<LoadOlderCandlesResult> {
  if (!Number.isFinite(oldestBarTime)) {
    return { bars: [], hasMore: false };
  }
  const res = await getAdapter(symbolInfo.source).fetchOlder(symbolInfo, timeframe, oldestBarTime);
  const older = mergeCandleBars([], res.bars).filter((b) => b.time < oldestBarTime);
  if (older.length > 0) {
    void persistCandles(symbolInfo, timeframe, older);
  }
  return { bars: older, hasMore: res.hasMore && older.length > 0 };
}

/**
 * Attaches real-time updates for `live` and `demo` series.
 * `cached` series get no stream (the chart retries the full load instead).
 */
export function subscribeRealtimeBars(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  lastBar: CandleBar | undefined,
  mode: MarketDataMode,
  onBar: (bar: CandleBar) => void
): () => void {
  if (!lastBar || mode === 'cached') return () => {};
  return getAdapter(symbolInfo.source).subscribeBars(symbolInfo, timeframe, lastBar, mode, onBar);
}

export function supportsReplay(symbolInfo: SymbolInfo): boolean {
  return getAdapter(symbolInfo.source).supportsReplay(symbolInfo);
}
