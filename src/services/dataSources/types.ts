import {
  CandleBar,
  DataSource,
  MarketDataMode,
  SymbolInfo,
  TickerQuote,
  Timeframe,
} from '../../types/chart';

/** Stable quote/alert key. Symbols alone collide across providers (e.g. AAPL on Yahoo and KIS). */
export function quoteKey(symbolInfo: Pick<SymbolInfo, 'source' | 'symbol'>): string {
  return `${symbolInfo.source}:${symbolInfo.symbol.toUpperCase()}`;
}

export interface LatestBarsResult {
  /** Bars to merge on top of the cached series (may be a delta or a full window). */
  bars: CandleBar[];
  mode: Extract<MarketDataMode, 'live' | 'demo'>;
  /** The cached series is stale/inconsistent and must be replaced by `bars`. */
  replaceCache?: boolean;
}

export interface OlderBarsResult {
  /** Bars strictly older than the requested time. */
  bars: CandleBar[];
  hasMore: boolean;
}

/**
 * One implementation per market-data provider. `marketData.ts` owns caching and mode handling;
 * adapters only talk to their provider. Provider errors must be thrown, never replaced by
 * simulated data — the only simulated data is an explicit `mode: 'demo'` result.
 */
export interface MarketDataAdapter {
  readonly sources: readonly DataSource[];
  /** Whether bar replay is meaningful for this provider. */
  supportsReplay(symbol: SymbolInfo): boolean;

  fetchLatest(symbol: SymbolInfo, tf: Timeframe, cachedBars: CandleBar[]): Promise<LatestBarsResult>;

  fetchOlder(symbol: SymbolInfo, tf: Timeframe, oldestTime: number): Promise<OlderBarsResult>;

  /** Repairs cached history before it is displayed (returns the same array if untouched). */
  normalizeCached?(symbol: SymbolInfo, tf: Timeframe, bars: CandleBar[]): CandleBar[];

  /** Streams updates for the latest bar. Called only for `live` / `demo` modes. */
  subscribeBars(
    symbol: SymbolInfo,
    tf: Timeframe,
    lastBar: CandleBar,
    mode: Extract<MarketDataMode, 'live' | 'demo'>,
    onBar: (bar: CandleBar) => void
  ): () => void;

  /** Snapshot quotes, keyed by `quoteKey`. Unavailable symbols are omitted. */
  fetchQuotes(symbols: SymbolInfo[]): Promise<Record<string, TickerQuote>>;

  /** Optional push stream of quotes, keyed by `quoteKey`. */
  subscribeQuotes?(symbols: SymbolInfo[], onQuote: (key: string, quote: TickerQuote) => void): () => void;
}
