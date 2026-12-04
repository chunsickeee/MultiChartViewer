import fs from 'fs';
import path from 'path';

const BINANCE_REST = 'https://api.binance.com/api/v3';
const REQUEST_TIMEOUT_MS = 10_000;
const SYMBOL_PATTERN = /^[A-Z0-9]{2,30}$/;
const INTERVAL_PATTERN = /^(1|3|5|15|30)m$|^(1|2|4|6|8|12)h$|^(1|3)d$|^1w$|^1M$/;

export interface BinanceKlineBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BinanceTickerQuote {
  symbol: string;
  last: number;
  change: number;
  changePercent: number;
  volume: number;
  isLive: boolean;
}

type BinanceRawKline = [number, string, string, string, string, string, ...unknown[]];

interface Binance24hrTicker {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  volume: string;
}

function assertSymbol(symbol: string): string {
  const upper = String(symbol ?? '').toUpperCase();
  if (!SYMBOL_PATTERN.test(upper)) throw new Error(`Invalid Binance symbol: ${symbol}`);
  return upper;
}

async function fetchJson<T>(url: string): Promise<{ ok: boolean; status: number; data: T | null }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) return { ok: false, status: res.status, data: null };
  return { ok: true, status: res.status, data: (await res.json()) as T };
}

function toQuote(item: Binance24hrTicker): BinanceTickerQuote {
  return {
    symbol: item.symbol,
    last: parseFloat(item.lastPrice),
    change: parseFloat(item.priceChange),
    changePercent: parseFloat(item.priceChangePercent),
    volume: parseFloat(item.volume),
    isLive: true,
  };
}

/**
 * Public (unauthenticated) Binance market-data REST client running in the main process,
 * so every data source shares one network boundary (timeouts, validation, logging).
 * Real-time WebSocket streams stay in the renderer.
 */
export class BinanceClient {
  constructor(userDataDir: string) {
    // Earlier versions stored an unused API key + secret in plaintext. Remove it.
    const legacyConfig = path.join(userDataDir, 'binance-config.json');
    try {
      fs.rmSync(legacyConfig, { force: true });
    } catch {
      // ignore
    }
  }

  async fetchKlines(
    symbol: string,
    interval: string,
    limit = 1000,
    range?: { startTime?: number; endTime?: number }
  ): Promise<BinanceKlineBar[]> {
    if (!INTERVAL_PATTERN.test(interval)) throw new Error(`Invalid Binance interval: ${interval}`);
    const params = new URLSearchParams({
      symbol: assertSymbol(symbol),
      interval,
      limit: String(Math.max(1, Math.min(1000, Math.floor(limit)))),
    });
    if (range?.startTime !== undefined && Number.isFinite(range.startTime)) {
      params.set('startTime', String(Math.floor(range.startTime)));
    }
    if (range?.endTime !== undefined && Number.isFinite(range.endTime)) {
      params.set('endTime', String(Math.floor(range.endTime)));
    }
    const res = await fetchJson<BinanceRawKline[]>(`${BINANCE_REST}/klines?${params}`);
    if (!res.ok || !res.data) throw new Error(`Binance klines HTTP ${res.status}`);
    return res.data.map((k) => ({
      time: Math.floor(k[0] / 1000),
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
    }));
  }

  async fetchTickers(symbols: string[]): Promise<Record<string, BinanceTickerQuote>> {
    const unique = Array.from(
      new Set((Array.isArray(symbols) ? symbols : []).map((s) => String(s).toUpperCase()))
    ).filter((s) => SYMBOL_PATTERN.test(s));
    const out: Record<string, BinanceTickerQuote> = {};
    const CHUNK_SIZE = 40;

    for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
      const batch = unique.slice(i, i + CHUNK_SIZE);
      const url = `${BINANCE_REST}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(batch))}`;
      try {
        const res = await fetchJson<Binance24hrTicker[]>(url);
        if (res.ok && res.data) {
          for (const item of res.data) out[item.symbol] = toQuote(item);
          continue;
        }
      } catch {
        // fall through to per-symbol fallback
      }

      // One delisted/invalid symbol rejects the whole batch → retry individually.
      await Promise.all(
        batch.map(async (sym) => {
          try {
            const single = await fetchJson<Binance24hrTicker>(
              `${BINANCE_REST}/ticker/24hr?symbol=${encodeURIComponent(sym)}`
            );
            if (single.ok && single.data) out[single.data.symbol] = toQuote(single.data);
          } catch {
            // ignore invalid single ticker
          }
        })
      );
    }
    return out;
  }
}
