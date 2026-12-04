import { PRESET_SYMBOLS } from '../data/symbols';
import { SymbolInfo } from '../types/chart';

export interface LoadedSymbolCatalog {
  symbols: SymbolInfo[];
  binanceCount: number;
  updatedAt: number | null;
  fromCache: boolean;
}

let memoryCatalog: LoadedSymbolCatalog | null = null;
let inflightLoad: Promise<LoadedSymbolCatalog> | null = null;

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
      const res = await window.electronAPI.symbolCatalog.getBinance(forceRefresh);
      const result: LoadedSymbolCatalog = {
        symbols: mergeWithPresets(res.symbols),
        binanceCount: res.symbols.length,
        updatedAt: res.updatedAt,
        fromCache: res.fromCache,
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
