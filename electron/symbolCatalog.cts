import fs from 'fs';
import path from 'path';

export interface CatalogSymbolItem {
  symbol: string;
  displaySymbol: string;
  name: string;
  source: 'BINANCE' | 'KIS' | 'KIS_US';
  exchange: string;
  exchangeCode?: 'NAS' | 'NYS' | 'AMS';
  currency: string;
  precision: number;
}

export interface SymbolCatalogCacheFile {
  version: number;
  source: 'BINANCE' | 'KIS' | 'KIS_US';
  updatedAt: number;
  symbols: CatalogSymbolItem[];
}

interface BinanceExchangeSymbolRaw {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  filters?: Array<{
    filterType: string;
    tickSize?: string;
  }>;
}

interface BinanceExchangeInfoRaw {
  symbols?: BinanceExchangeSymbolRaw[];
}

const CATALOG_VERSION = 1;
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;

function calcPrecisionFromTickSize(tickSize?: string, fallback = 2): number {
  if (!tickSize) return fallback;
  const trimmed = tickSize.replace(/0+$/, '');
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return 0;
  return Math.min(8, Math.max(0, trimmed.length - dotIdx - 1));
}

/**
 * Caches exchange-wide symbol directories per data source inside `<userData>/symbol-catalog/`
 * so symbol search and watchlist autocomplete open instantaneously without re-downloading megabytes of metadata.
 */
export class SymbolCatalogStore {
  private readonly catalogDir: string;
  private inflightBinance: Promise<SymbolCatalogCacheFile> | null = null;

  constructor(userDataDir: string) {
    this.catalogDir = path.join(userDataDir, 'symbol-catalog');
  }

  private getFilePath(source: 'BINANCE' | 'KIS' | 'KIS_US'): string {
    return path.join(this.catalogDir, `${source}.json`);
  }

  private async readDisk(
    source: 'BINANCE' | 'KIS' | 'KIS_US'
  ): Promise<SymbolCatalogCacheFile | null> {
    try {
      const raw = await fs.promises.readFile(this.getFilePath(source), 'utf-8');
      const parsed = JSON.parse(raw) as Partial<SymbolCatalogCacheFile>;
      if (
        parsed &&
        parsed.version === CATALOG_VERSION &&
        Array.isArray(parsed.symbols)
      ) {
        return {
          version: CATALOG_VERSION,
          source,
          updatedAt: Number(parsed.updatedAt ?? 0),
          symbols: parsed.symbols,
        };
      }
    } catch {
      // Cache miss or corrupt cache
    }
    return null;
  }

  private async writeDisk(entry: SymbolCatalogCacheFile): Promise<void> {
    await fs.promises.mkdir(this.catalogDir, { recursive: true });
    const filePath = this.getFilePath(entry.source);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await fs.promises.writeFile(tmpPath, JSON.stringify(entry), 'utf-8');
      await fs.promises.rename(tmpPath, filePath);
    } catch (err) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }
  }

  public async getBinanceCatalog(
    forceRefresh = false,
    apiKey?: string,
    useTestnet = false
  ): Promise<{ symbols: CatalogSymbolItem[]; updatedAt: number; fromCache: boolean }> {
    const cached = await this.readDisk('BINANCE');
    const isFresh =
      cached &&
      cached.symbols.length > 0 &&
      Date.now() - cached.updatedAt < CATALOG_TTL_MS;

    if (!forceRefresh && isFresh && cached) {
      return {
        symbols: cached.symbols,
        updatedAt: cached.updatedAt,
        fromCache: true,
      };
    }

    try {
      const refreshed = await this.fetchAndCacheBinance(apiKey, useTestnet);
      return {
        symbols: refreshed.symbols,
        updatedAt: refreshed.updatedAt,
        fromCache: false,
      };
    } catch (err) {
      if (cached && cached.symbols.length > 0) {
        return {
          symbols: cached.symbols,
          updatedAt: cached.updatedAt,
          fromCache: true,
        };
      }
      throw err;
    }
  }

  private async fetchAndCacheBinance(
    apiKey?: string,
    useTestnet = false
  ): Promise<SymbolCatalogCacheFile> {
    if (this.inflightBinance) return this.inflightBinance;

    this.inflightBinance = (async () => {
      const restBase = useTestnet
        ? 'https://testnet.binance.vision/api/v3'
        : 'https://api.binance.com/api/v3';
      const headers: Record<string, string> = {};
      if (apiKey?.trim()) {
        headers['X-MBX-APIKEY'] = apiKey.trim();
      }

      const res = await fetch(`${restBase}/exchangeInfo`, { headers });
      if (!res.ok) {
        throw new Error(`Binance exchangeInfo HTTP ${res.status}`);
      }
      const data = (await res.json()) as BinanceExchangeInfoRaw;
      const trading = (data.symbols ?? []).filter((s) => s.status === 'TRADING');

      const quotePriority: Record<string, number> = {
        USDT: 0,
        USDC: 1,
        FDUSD: 2,
        BTC: 3,
        ETH: 4,
        BNB: 5,
      };

      const symbols: CatalogSymbolItem[] = trading
        .map((s) => {
          const priceFilter = s.filters?.find((f) => f.filterType === 'PRICE_FILTER');
          const precision = calcPrecisionFromTickSize(priceFilter?.tickSize, 2);
          return {
            symbol: s.symbol,
            displaySymbol: s.symbol,
            name: `${s.baseAsset} / ${s.quoteAsset}`,
            source: 'BINANCE' as const,
            exchange: 'Binance',
            currency: s.quoteAsset,
            precision,
          };
        })
        .sort((a, b) => {
          const pa = quotePriority[a.currency] ?? 99;
          const pb = quotePriority[b.currency] ?? 99;
          if (pa !== pb) return pa - pb;
          return a.symbol.localeCompare(b.symbol);
        });

      const entry: SymbolCatalogCacheFile = {
        version: CATALOG_VERSION,
        source: 'BINANCE',
        updatedAt: Date.now(),
        symbols,
      };

      await this.writeDisk(entry);
      return entry;
    })().finally(() => {
      this.inflightBinance = null;
    });

    return this.inflightBinance;
  }

  /**
   * Placeholder hook for future KIS / KIS_US cached symbol master files.
   */
  public async getCachedSourceCatalog(
    source: 'KIS' | 'KIS_US'
  ): Promise<SymbolCatalogCacheFile | null> {
    return this.readDisk(source);
  }
}
