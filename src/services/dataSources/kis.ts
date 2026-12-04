import { CandleBar, SymbolInfo, TickerQuote, Timeframe } from '../../types/chart';
import {
  demoKisQuote,
  fetchKisCandles,
  fetchKisQuote,
  fetchKisUsCandles,
  fetchKisUsQuote,
  fetchOlderKisCandles,
  fetchOlderKisUsCandles,
  generateMockKisBars,
  generateMockKisUsBars,
  getKisStatus,
  subscribeKisDemoTicks,
  subscribeKisLivePolling,
} from '../kisApi';
import {
  KIS_KR_BAR_SECOND_OF_DAY,
  KIS_US_BAR_SECOND_OF_DAY,
  dedupeCalendarBars,
  isCalendarTimeframe,
} from '../marketPeriods';
import { MarketDataAdapter, quoteKey } from './types';

const isUs = (s: SymbolInfo) => s.source === 'KIS_US';
const excdOf = (s: SymbolInfo) => s.exchangeCode ?? 'NAS';

function mockBars(symbol: SymbolInfo, tf: Timeframe): CandleBar[] {
  return isUs(symbol)
    ? generateMockKisUsBars(symbol.symbol, tf, 300)
    : generateMockKisBars(symbol.symbol, tf);
}

export const kisAdapter: MarketDataAdapter = {
  sources: ['KIS', 'KIS_US'],
  // Domestic minute history is sparse (≤ 1 year, real accounts only), so replay is US-only.
  supportsReplay: (symbol) => isUs(symbol),

  async fetchLatest(symbol, tf) {
    const status = await getKisStatus();
    if (!status.configured) {
      return { bars: mockBars(symbol, tf), mode: 'demo' };
    }
    const bars = isUs(symbol)
      ? await fetchKisUsCandles(symbol.symbol, excdOf(symbol), tf)
      : await fetchKisCandles(symbol.symbol, tf);
    return { bars, mode: 'live' };
  },

  async fetchOlder(symbol, tf, oldestTime) {
    const status = await getKisStatus();
    if (!status.configured) return { bars: [], hasMore: false };
    const bars = isUs(symbol)
      ? await fetchOlderKisUsCandles(symbol.symbol, excdOf(symbol), tf, oldestTime)
      : await fetchOlderKisCandles(symbol.symbol, tf, oldestTime, status.isPaper);
    return { bars, hasMore: bars.length > 0 };
  },

  normalizeCached(symbol, tf, bars) {
    if (!isCalendarTimeframe(tf)) return bars;
    return dedupeCalendarBars(
      bars,
      tf,
      isUs(symbol) ? KIS_US_BAR_SECOND_OF_DAY : KIS_KR_BAR_SECOND_OF_DAY
    );
  },

  subscribeBars(symbol, tf, lastBar, mode, onBar) {
    if (mode === 'demo') {
      return subscribeKisDemoTicks(tf, lastBar, isUs(symbol), onBar);
    }
    return subscribeKisLivePolling(
      symbol.symbol,
      tf,
      lastBar,
      { isUs: isUs(symbol), excd: excdOf(symbol) },
      onBar
    );
  },

  async fetchQuotes(symbols) {
    const status = await getKisStatus();
    const out: Record<string, TickerQuote> = {};
    const results = await Promise.allSettled(
      symbols.map(async (s) => {
        if (!status.configured) return [s, demoKisQuote(s.symbol, isUs(s))] as const;
        const q = isUs(s)
          ? await fetchKisUsQuote(s.symbol, excdOf(s))
          : await fetchKisQuote(s.symbol);
        return [s, q] as const;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled') out[quoteKey(r.value[0])] = r.value[1];
    }
    return out;
  },
};
