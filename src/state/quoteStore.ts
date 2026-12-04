import { useSyncExternalStore } from 'react';
import { TickerQuote } from '../types/chart';

/**
 * Global quote store, kept outside React state so that high-frequency price ticks
 * (WebSocket tickers + every chart's real-time bar) don't re-render the whole App tree.
 * Updates are coalesced and published at most every FLUSH_MS.
 * Keys are `quoteKey(symbolInfo)` = `SOURCE:SYMBOL`.
 */

const FLUSH_MS = 100;

type Listener = () => void;
type BatchListener = (batch: Record<string, TickerQuote>) => void;

let quotes: Record<string, TickerQuote> = {};
let pending: Record<string, TickerQuote> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();
const batchListeners = new Set<BatchListener>();

function flush(): void {
  flushTimer = null;
  if (!pending) return;
  const batch = pending;
  pending = null;
  quotes = { ...quotes, ...batch };
  for (const l of batchListeners) l(batch);
  for (const l of listeners) l();
}

export function publishQuotes(next: Record<string, TickerQuote>): void {
  if (Object.keys(next).length === 0) return;
  pending = pending ? { ...pending, ...next } : { ...next };
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
}

export function publishQuote(key: string, quote: TickerQuote): void {
  publishQuotes({ [key]: quote });
}

/**
 * Merges a chart-derived price into an existing quote, keeping the provider's 24h change/volume
 * when present. `isLive` reflects whether the chart is showing fresh provider data.
 */
export function publishChartPrice(
  key: string,
  symbol: string,
  close: number,
  volume: number,
  prevClose: number,
  isLive: boolean
): void {
  const existing = pending?.[key] ?? quotes[key];
  const change = existing ? existing.change : close - prevClose;
  const changePercent = existing
    ? existing.changePercent
    : prevClose
    ? ((close - prevClose) / prevClose) * 100
    : 0;
  publishQuote(key, {
    symbol,
    last: close,
    change,
    changePercent,
    volume: existing?.volume ?? volume,
    isLive,
  });
}

export function getQuotes(): Record<string, TickerQuote> {
  return quotes;
}

export function getQuote(key: string): TickerQuote | undefined {
  return quotes[key];
}

export function subscribeQuotes(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Receives each published batch (used by the alert engine). */
export function subscribeQuoteBatches(listener: BatchListener): () => void {
  batchListeners.add(listener);
  return () => batchListeners.delete(listener);
}

export function useQuotes(): Record<string, TickerQuote> {
  return useSyncExternalStore(subscribeQuotes, getQuotes);
}

/** Test helper. */
export function __resetQuoteStore(): void {
  quotes = {};
  pending = null;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  listeners.clear();
  batchListeners.clear();
}
