import { DataSource, SymbolInfo } from '../../types/chart';
import { binanceAdapter } from './binance';
import { kisAdapter } from './kis';
import { MarketDataAdapter } from './types';
import { yahooAdapter } from './yahoo';

export * from './types';

const ADAPTERS: MarketDataAdapter[] = [binanceAdapter, yahooAdapter, kisAdapter];

const BY_SOURCE = new Map<DataSource, MarketDataAdapter>();
for (const adapter of ADAPTERS) {
  for (const source of adapter.sources) BY_SOURCE.set(source, adapter);
}

export function getAdapter(source: DataSource): MarketDataAdapter {
  const adapter = BY_SOURCE.get(source);
  if (!adapter) throw new Error(`Unsupported data source: ${source}`);
  return adapter;
}

/** Groups symbols by the adapter that serves them (deduplicated by source+symbol). */
export function groupByAdapter(symbols: SymbolInfo[]): Map<MarketDataAdapter, SymbolInfo[]> {
  const groups = new Map<MarketDataAdapter, SymbolInfo[]>();
  const seen = new Set<string>();
  for (const s of symbols) {
    const id = `${s.source}:${s.symbol.toUpperCase()}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const adapter = BY_SOURCE.get(s.source);
    if (!adapter) continue;
    const list = groups.get(adapter);
    if (list) list.push(s);
    else groups.set(adapter, [s]);
  }
  return groups;
}
