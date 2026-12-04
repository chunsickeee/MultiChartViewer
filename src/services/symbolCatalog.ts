import { PRESET_SYMBOLS } from '../data/symbols';
import { SymbolInfo } from '../types/chart';
import { getBinanceStatus } from './binanceApi';

export interface LoadedSymbolCatalog {
  symbols: SymbolInfo[];
  binanceCount: number;
  updatedAt: number | null;
  fromCache: boolean;
}

interface RawExchangeInfoResponse {
  symbols?: Array<{
    symbol: string;
    status: string;
    baseAsset: string;
    quoteAsset: string;
    filters?: Array<{ filterType: string; tickSize?: string }>;
  }>;
}

let memoryCatalog: LoadedSymbolCatalog | null = null;
let inflightLoad: Promise<LoadedSymbolCatalog> | null = null;

function calcPrecision(tickSize?: string): number {
  if (!tickSize) return 2;
  const trimmed = tickSize.replace(/0+$/, '');
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return 0;
  return Math.min(8, Math.max(0, trimmed.length - dotIdx - 1));
}

function mergeWithPresets(binanceSymbols: SymbolInfo[]): SymbolInfo[] {
  const seen = new Set<string>();
  const merged: SymbolInfo[] = [];

  for (const preset of PRESET_SYMBOLS) {
    const key = `${preset.source}:${preset.symbol.toUpperCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(preset);
    }
  }

  for (const sym of binanceSymbols) {
    const key = `${sym.source}:${sym.symbol.toUpperCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(sym);
    }
  }

  return merged;
}

/**
 * Loads the full Binance symbol catalog (plus KIS / KIS_US presets and future master hooks)
 * using Electron `userData/symbol-catalog` disk cache for instant opening.
 */
export async function loadSymbolCatalog(forceRefresh = false): Promise<LoadedSymbolCatalog> {
  if (!forceRefresh && memoryCatalog) {
    return memoryCatalog;
  }
  if (!forceRefresh && inflightLoad) {
    return inflightLoad;
  }

  inflightLoad = (async () => {
    try {
      if (window.electronAPI?.symbolCatalog) {
        const res = await window.electronAPI.symbolCatalog.getBinance(forceRefresh);
        const result: LoadedSymbolCatalog = {
          symbols: mergeWithPresets(res.symbols),
          binanceCount: res.symbols.length,
          updatedAt: res.updatedAt,
          fromCache: res.fromCache,
        };
        memoryCatalog = result;
        return result;
      }

      // Browser fallback (non-Electron Vite mode)
      const status = await getBinanceStatus();
      const restBase = status.useTestnet
        ? 'https://testnet.binance.vision/api/v3'
        : 'https://api.binance.com/api/v3';
      const resp = await fetch(`${restBase}/exchangeInfo`);
      if (!resp.ok) throw new Error(`Binance exchangeInfo HTTP ${resp.status}`);
      const raw = (await resp.json()) as RawExchangeInfoResponse;
      const binanceList: SymbolInfo[] = (raw.symbols ?? [])
        .filter((s) => s.status === 'TRADING')
        .map((s) => {
          const pf = s.filters?.find((f) => f.filterType === 'PRICE_FILTER');
          return {
            symbol: s.symbol,
            displaySymbol: s.symbol,
            name: `${s.baseAsset} / ${s.quoteAsset}`,
            source: 'BINANCE' as const,
            exchange: 'Binance',
            currency: s.quoteAsset,
            precision: calcPrecision(pf?.tickSize),
          };
        });
      const result: LoadedSymbolCatalog = {
        symbols: mergeWithPresets(binanceList),
        binanceCount: binanceList.length,
        updatedAt: Date.now(),
        fromCache: false,
      };
      memoryCatalog = result;
      return result;
    } catch (err) {
      if (memoryCatalog) return memoryCatalog;
      console.warn('[SymbolCatalog] Failed to load full Binance catalog:', err);
      return {
        symbols: [...PRESET_SYMBOLS],
        binanceCount: PRESET_SYMBOLS.filter((s) => s.source === 'BINANCE').length,
        updatedAt: null,
        fromCache: false,
      };
    }
  })().finally(() => {
    inflightLoad = null;
  });

  return inflightLoad;
}
