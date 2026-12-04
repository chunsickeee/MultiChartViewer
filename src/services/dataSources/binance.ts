import { TickerQuote } from '../../types/chart';
import {
  fetchBinanceKlinesIncremental,
  fetchBinanceTickers,
  fetchOlderBinanceKlines,
  subscribeBinanceKline,
  subscribeBinanceWatchlistTickers,
} from '../binanceApi';
import { MarketDataAdapter, quoteKey } from './types';

export const binanceAdapter: MarketDataAdapter = {
  sources: ['BINANCE'],
  supportsReplay: () => true,

  async fetchLatest(symbol, tf, cachedBars) {
    const { deltaBars, resetCache } = await fetchBinanceKlinesIncremental(
      symbol.symbol,
      tf,
      cachedBars
    );
    return { bars: deltaBars, mode: 'live', replaceCache: resetCache };
  },

  fetchOlder(symbol, tf, oldestTime) {
    return fetchOlderBinanceKlines(symbol.symbol, tf, oldestTime);
  },

  subscribeBars(symbol, tf, _lastBar, _mode, onBar) {
    return subscribeBinanceKline(symbol.symbol, tf, onBar);
  },

  async fetchQuotes(symbols) {
    const raw = await fetchBinanceTickers(symbols.map((s) => s.symbol));
    const out: Record<string, TickerQuote> = {};
    for (const [sym, q] of Object.entries(raw)) {
      out[quoteKey({ source: 'BINANCE', symbol: sym })] = q;
    }
    return out;
  },

  subscribeQuotes(symbols, onQuote) {
    return subscribeBinanceWatchlistTickers(
      symbols.map((s) => s.symbol),
      (q) => onQuote(quoteKey({ source: 'BINANCE', symbol: q.symbol }), q)
    );
  },
};
