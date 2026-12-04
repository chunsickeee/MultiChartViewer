import { TickerQuote } from '../../types/chart';
import {
  fetchOlderYahooCandles,
  fetchYahooCandlesIncremental,
  fetchYahooQuotes,
  subscribeYahooRealtimeBars,
} from '../yahooApi';
import { MarketDataAdapter, quoteKey } from './types';

export const yahooAdapter: MarketDataAdapter = {
  sources: ['YAHOO_US', 'YAHOO_KR'],
  supportsReplay: () => true,

  async fetchLatest(symbol, tf, cachedBars) {
    const { bars } = await fetchYahooCandlesIncremental(symbol, tf, cachedBars);
    return { bars, mode: 'live' };
  },

  fetchOlder(symbol, tf, oldestTime) {
    return fetchOlderYahooCandles(symbol, tf, oldestTime);
  },

  subscribeBars(symbol, tf, lastBar, _mode, onBar) {
    return subscribeYahooRealtimeBars(symbol, tf, lastBar, onBar);
  },

  async fetchQuotes(symbols) {
    const raw = await fetchYahooQuotes(symbols);
    const bySymbol = new Map(symbols.map((s) => [s.symbol.toUpperCase(), s]));
    const out: Record<string, TickerQuote> = {};
    for (const [sym, q] of Object.entries(raw)) {
      const info = bySymbol.get(sym.toUpperCase());
      if (info) out[quoteKey(info)] = q;
    }
    return out;
  },
};
