import { CandleBar, SymbolInfo, Timeframe } from '../types/chart';
import {
  fetchBinanceKlines,
  fetchBinanceKlinesIncremental,
  subscribeBinanceKline,
} from './binanceApi';
import {
  clearCachedCandles,
  mergeCandleBars,
  readCachedCandles,
  upsertCachedCandles,
} from './candleCache';
import {
  fetchKisCandles,
  fetchKisUsCandles,
  fetchOlderKisCandles,
  fetchOlderKisUsCandles,
  getKisStatus,
  subscribeKisPolling,
} from './kisApi';
import {
  fetchOlderYahooCandles,
  fetchYahooCandlesIncremental,
  subscribeYahooRealtimeBars,
} from './yahooApi';

export interface LoadedMarketData {
  bars: CandleBar[];
  isLive: boolean;
}

export interface LoadCandlesOptions {
  /** Called immediately if cached bars exist on disk before network delta sync completes */
  onCachedBars?: (bars: CandleBar[]) => void;
}

export async function loadCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  options?: LoadCandlesOptions
): Promise<LoadedMarketData> {
  const cachedBars = await readCachedCandles(symbolInfo, timeframe);
  if (cachedBars.length > 0) {
    options?.onCachedBars?.(cachedBars);
  }

  if (symbolInfo.source === 'BINANCE') {
    try {
      const { deltaBars, resetCache } = await fetchBinanceKlinesIncremental(
        symbolInfo.symbol,
        timeframe,
        cachedBars
      );
      if (resetCache) {
        await clearCachedCandles(symbolInfo, timeframe);
        const stored = await upsertCachedCandles(symbolInfo, timeframe, deltaBars, true);
        return { bars: stored.length > 0 ? stored : deltaBars, isLive: true };
      }
      const merged = await upsertCachedCandles(symbolInfo, timeframe, deltaBars, true);
      const resultBars = merged.length > 0 ? merged : mergeCandleBars(cachedBars, deltaBars);
      return { bars: resultBars, isLive: true };
    } catch (err) {
      if (cachedBars.length > 0) {
        return { bars: cachedBars, isLive: false };
      }
      throw err;
    }
  }

  if (symbolInfo.source === 'YAHOO_US' || symbolInfo.source === 'YAHOO_KR') {
    try {
      const { bars: deltaBars } = await fetchYahooCandlesIncremental(
        symbolInfo,
        timeframe,
        cachedBars
      );
      const merged = await upsertCachedCandles(symbolInfo, timeframe, deltaBars, true);
      const resultBars = merged.length > 0 ? merged : mergeCandleBars(cachedBars, deltaBars);
      return { bars: resultBars, isLive: resultBars.length > 0 };
    } catch (err) {
      if (cachedBars.length > 0) {
        return { bars: cachedBars, isLive: false };
      }
      throw err;
    }
  }

  const kisResult =
    symbolInfo.source === 'KIS_US'
      ? await fetchKisUsCandles(symbolInfo.symbol, symbolInfo.exchangeCode ?? 'NAS', timeframe)
      : await fetchKisCandles(symbolInfo.symbol, timeframe);

  if (kisResult.isLive && kisResult.bars.length > 0) {
    const persisted = await upsertCachedCandles(symbolInfo, timeframe, kisResult.bars, true);
    const merged =
      persisted.length > 0 ? persisted : mergeCandleBars(cachedBars, kisResult.bars);
    return { bars: merged, isLive: true };
  }

  // If KIS keys are configured but a transient API error fell back to demo bars,
  // prefer real cached history from userData over simulated bars.
  if (cachedBars.length > 0) {
    const status = await getKisStatus();
    if (status.configured) {
      return { bars: cachedBars, isLive: false };
    }
  }

  return kisResult;
}

export interface LoadOlderCandlesResult {
  bars: CandleBar[];
  hasMore: boolean;
}

/**
 * Fetches a multi-page batch of older historical candles prior to `oldestBarTime`
 * and persists them incrementally into `userData`.
 */
export async function loadOlderCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<LoadOlderCandlesResult | null> {
  if (!Number.isFinite(oldestBarTime)) {
    return null;
  }

  if (symbolInfo.source === 'BINANCE') {
    const collected: CandleBar[] = [];
    let cursorEndMs = oldestBarTime * 1000 - 1;
    let hasMore = true;
    const MAX_BACKWARD_PAGES = 3;

    for (let page = 0; page < MAX_BACKWARD_PAGES; page++) {
      const chunk = await fetchBinanceKlines(symbolInfo.symbol, timeframe, 1000, {
        endTime: cursorEndMs,
      });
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

    const dedupOlder = mergeCandleBars([], collected).filter((b) => b.time < oldestBarTime);
    if (dedupOlder.length === 0) {
      return { bars: [], hasMore: false };
    }
    const persisted = await upsertCachedCandles(symbolInfo, timeframe, dedupOlder, true);
    return {
      bars: persisted.length > 0 ? persisted : dedupOlder,
      hasMore,
    };
  }

  if (symbolInfo.source === 'YAHOO_US' || symbolInfo.source === 'YAHOO_KR') {
    const yahooOlder = await fetchOlderYahooCandles(symbolInfo, timeframe, oldestBarTime);
    if (yahooOlder.bars.length === 0) {
      return { bars: [], hasMore: false };
    }
    const persisted = await upsertCachedCandles(symbolInfo, timeframe, yahooOlder.bars, true);
    return {
      bars: persisted.length > 0 ? persisted : yahooOlder.bars,
      hasMore: yahooOlder.hasMore,
    };
  }

  const olderKis =
    symbolInfo.source === 'KIS_US'
      ? await fetchOlderKisUsCandles(
          symbolInfo.symbol,
          symbolInfo.exchangeCode ?? 'NAS',
          timeframe,
          oldestBarTime
        )
      : await fetchOlderKisCandles(symbolInfo.symbol, timeframe, oldestBarTime);

  if (olderKis.length === 0) {
    return { bars: [], hasMore: false };
  }

  const persisted = await upsertCachedCandles(symbolInfo, timeframe, olderKis, true);
  return {
    bars: persisted.length > 0 ? persisted : olderKis,
    hasMore: true,
  };
}

export function subscribeRealtimeBars(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  lastBar: CandleBar | undefined,
  isLive: boolean,
  onBar: (bar: CandleBar) => void
): () => void {
  if (symbolInfo.source === 'BINANCE') {
    return subscribeBinanceKline(symbolInfo.symbol, timeframe, onBar);
  }
  if (symbolInfo.source === 'YAHOO_US' || symbolInfo.source === 'YAHOO_KR') {
    return subscribeYahooRealtimeBars(symbolInfo, timeframe, lastBar, onBar);
  }
  if (!lastBar) return () => {};
  return subscribeKisPolling(symbolInfo.symbol, timeframe, lastBar, isLive, onBar, {
    isUs: symbolInfo.source === 'KIS_US',
    excd: symbolInfo.exchangeCode ?? 'NAS',
  });
}
