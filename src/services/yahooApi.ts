import { CandleBar, SymbolInfo, TickerQuote, Timeframe } from '../types/chart';
import { TIMEFRAME_SECONDS } from './candleCache';

interface YahooIntervalSpec {
  interval: string;
  initialRange: string;
  deltaRange: string;
  pollRange: string;
  aggregateSeconds?: number;
  chunkSec: number;
  maxLookbackSec: number;
}

const YAHOO_SPEC: Record<Timeframe, YahooIntervalSpec> = {
  '1m': {
    interval: '1m',
    initialRange: '7d',
    deltaRange: '2d',
    pollRange: '1d',
    chunkSec: 6 * 86400,
    maxLookbackSec: 29 * 86400,
  },
  '3m': {
    interval: '1m',
    initialRange: '7d',
    deltaRange: '2d',
    pollRange: '1d',
    aggregateSeconds: 180,
    chunkSec: 6 * 86400,
    maxLookbackSec: 29 * 86400,
  },
  '5m': {
    interval: '5m',
    initialRange: '60d',
    deltaRange: '5d',
    pollRange: '1d',
    chunkSec: 28 * 86400,
    maxLookbackSec: 59 * 86400,
  },
  '15m': {
    interval: '15m',
    initialRange: '60d',
    deltaRange: '5d',
    pollRange: '1d',
    chunkSec: 28 * 86400,
    maxLookbackSec: 59 * 86400,
  },
  '30m': {
    interval: '30m',
    initialRange: '60d',
    deltaRange: '5d',
    pollRange: '1d',
    chunkSec: 28 * 86400,
    maxLookbackSec: 59 * 86400,
  },
  '1h': {
    interval: '60m',
    initialRange: '730d',
    deltaRange: '5d',
    pollRange: '5d',
    chunkSec: 180 * 86400,
    maxLookbackSec: 729 * 86400,
  },
  '2h': {
    interval: '60m',
    initialRange: '730d',
    deltaRange: '5d',
    pollRange: '5d',
    aggregateSeconds: 7200,
    chunkSec: 180 * 86400,
    maxLookbackSec: 729 * 86400,
  },
  '4h': {
    interval: '60m',
    initialRange: '730d',
    deltaRange: '5d',
    pollRange: '5d',
    aggregateSeconds: 14400,
    chunkSec: 180 * 86400,
    maxLookbackSec: 729 * 86400,
  },
  '6h': {
    interval: '60m',
    initialRange: '730d',
    deltaRange: '5d',
    pollRange: '5d',
    aggregateSeconds: 21600,
    chunkSec: 180 * 86400,
    maxLookbackSec: 729 * 86400,
  },
  '12h': {
    interval: '60m',
    initialRange: '730d',
    deltaRange: '5d',
    pollRange: '5d',
    aggregateSeconds: 43200,
    chunkSec: 180 * 86400,
    maxLookbackSec: 729 * 86400,
  },
  '1d': {
    interval: '1d',
    initialRange: '10y',
    deltaRange: '1mo',
    pollRange: '5d',
    chunkSec: 10 * 365 * 86400,
    maxLookbackSec: 45 * 365 * 86400,
  },
  '1w': {
    interval: '1wk',
    initialRange: 'max',
    deltaRange: '3mo',
    pollRange: '1mo',
    chunkSec: 20 * 365 * 86400,
    maxLookbackSec: 50 * 365 * 86400,
  },
  '1M': {
    interval: '1mo',
    initialRange: 'max',
    deltaRange: '1y',
    pollRange: '3mo',
    chunkSec: 30 * 365 * 86400,
    maxLookbackSec: 60 * 365 * 86400,
  },
};

function aggregateYahooBars(bars: CandleBar[], bucketSeconds: number): CandleBar[] {
  if (bars.length === 0) return [];
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const buckets = new Map<number, CandleBar>();
  for (const b of sorted) {
    const key = Math.floor(b.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        time: key,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      });
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.volume += b.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

function normalizeYahooBars(bars: CandleBar[], spec: YahooIntervalSpec): CandleBar[] {
  if (spec.aggregateSeconds) {
    return aggregateYahooBars(bars, spec.aggregateSeconds);
  }
  return [...bars].sort((a, b) => a.time - b.time);
}

export async function searchYahooSymbols(
  query: string,
  market: 'ALL' | 'YAHOO_US' | 'YAHOO_KR' = 'ALL'
): Promise<SymbolInfo[]> {
  if (!query.trim()) return [];
  if (!window.electronAPI?.yahoo) return [];
  return window.electronAPI.yahoo.searchSymbols(query, market);
}

export async function fetchYahooCandlesIncremental(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  cachedBars: CandleBar[]
): Promise<{ bars: CandleBar[]; isLive: boolean }> {
  if (!window.electronAPI?.yahoo) {
    throw new Error('Yahoo Finance는 Electron 데스크톱 앱에서 지원됩니다.');
  }
  const spec = YAHOO_SPEC[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const lastCached = cachedBars[cachedBars.length - 1];
  const canUseDelta =
    Boolean(lastCached) && nowSec - lastCached.time < TIMEFRAME_SECONDS[timeframe] * 400;

  const res = await window.electronAPI.yahoo.getChart(symbolInfo.symbol, spec.interval, {
    range: canUseDelta ? spec.deltaRange : spec.initialRange,
  });
  return {
    bars: normalizeYahooBars(res.bars, spec),
    isLive: true,
  };
}

export async function fetchOlderYahooCandles(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  oldestBarTime: number
): Promise<{ bars: CandleBar[]; hasMore: boolean }> {
  if (!window.electronAPI?.yahoo) {
    return { bars: [], hasMore: false };
  }
  const spec = YAHOO_SPEC[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const minAllowed = nowSec - spec.maxLookbackSec;
  if (oldestBarTime <= minAllowed + 60) {
    return { bars: [], hasMore: false };
  }

  const period2 = oldestBarTime - 1;
  const period1 = Math.max(minAllowed, period2 - spec.chunkSec);
  const res = await window.electronAPI.yahoo.getChart(symbolInfo.symbol, spec.interval, {
    period1,
    period2,
  });
  const older = normalizeYahooBars(res.bars, spec).filter((b) => b.time < oldestBarTime);
  return {
    bars: older,
    hasMore: period1 > minAllowed && older.length > 0,
  };
}

export async function fetchYahooQuotes(
  symbols: SymbolInfo[]
): Promise<Record<string, TickerQuote>> {
  if (!window.electronAPI?.yahoo || symbols.length === 0) return {};
  return window.electronAPI.yahoo.getQuotes(symbols.map((s) => s.symbol));
}

export function subscribeYahooRealtimeBars(
  symbolInfo: SymbolInfo,
  timeframe: Timeframe,
  lastBar: CandleBar | undefined,
  onBar: (bar: CandleBar) => void
): () => void {
  if (!window.electronAPI?.yahoo) return () => {};
  let stopped = false;
  let lastEmittedTime = lastBar?.time ?? 0;
  const spec = YAHOO_SPEC[timeframe];

  const poll = async () => {
    if (stopped || !window.electronAPI?.yahoo) return;
    try {
      const res = await window.electronAPI.yahoo.getChart(symbolInfo.symbol, spec.interval, {
        range: spec.pollRange,
      });
      if (stopped) return;
      const bars = normalizeYahooBars(res.bars, spec);
      for (const b of bars) {
        if (b.time >= lastEmittedTime) {
          lastEmittedTime = b.time;
          onBar(b);
        }
      }
    } catch {
      // Ignore transient Yahoo poll errors
    }
  };

  const timer = window.setInterval(poll, 5000);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
