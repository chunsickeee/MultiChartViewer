import fs from 'fs';
import path from 'path';

export interface CachedCandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleCacheKey {
  source: string;
  symbol: string;
  timeframe: string;
}

export interface CandleCacheEntry {
  version: number;
  source: string;
  symbol: string;
  timeframe: string;
  isLive: boolean;
  updatedAt: number;
  bars: CachedCandleBar[];
}

const CACHE_VERSION = 1;
const MAX_CACHED_BARS = 100000;

function sanitizeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '_');
}

function isValidBar(b: CachedCandleBar): boolean {
  return (
    typeof b === 'object' &&
    b !== null &&
    Number.isFinite(b.time) &&
    Number.isFinite(b.open) &&
    Number.isFinite(b.high) &&
    Number.isFinite(b.low) &&
    Number.isFinite(b.close) &&
    Number.isFinite(b.volume)
  );
}

export function mergeCandleBars(
  existing: CachedCandleBar[],
  incoming: CachedCandleBar[],
  maxBars = MAX_CACHED_BARS
): CachedCandleBar[] {
  const map = new Map<number, CachedCandleBar>();
  for (const bar of existing) {
    if (isValidBar(bar)) {
      map.set(bar.time, bar);
    }
  }
  for (const bar of incoming) {
    if (isValidBar(bar)) {
      map.set(bar.time, bar);
    }
  }
  const merged = Array.from(map.values()).sort((a, b) => a.time - b.time);
  if (merged.length > maxBars) {
    return merged.slice(merged.length - maxBars);
  }
  return merged;
}

/**
 * Persists candlestick series incrementally as per-series JSON files under Electron `userData/candle-cache`.
 */
export class CandleCacheStore {
  private readonly cacheDir: string;
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(userDataDir: string) {
    this.cacheDir = path.join(userDataDir, 'candle-cache');
  }

  private getKeyId(key: CandleCacheKey): string {
    // Normalize '1M' (month) vs '1m' (minute) because Windows NTFS is case-insensitive
    const safeTf = key.timeframe === '1M' ? '1mo' : key.timeframe;
    return `${sanitizeSegment(key.source)}__${sanitizeSegment(key.symbol.toUpperCase())}__${sanitizeSegment(safeTf)}`;
  }

  private getFilePath(key: CandleCacheKey): string {
    const fileName = `${this.getKeyId(key)}.json`;
    const resolved = path.resolve(this.cacheDir, fileName);
    if (!resolved.startsWith(path.resolve(this.cacheDir) + path.sep)) {
      throw new Error('Invalid candle cache key path');
    }
    return resolved;
  }

  private enqueue<T>(keyId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(keyId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(task);
    const tracked = next.finally(() => {
      if (this.queues.get(keyId) === tracked) {
        this.queues.delete(keyId);
      }
    });
    this.queues.set(keyId, tracked);
    return next;
  }

  private async readEntryFromDisk(filePath: string): Promise<CandleCacheEntry | null> {
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<CandleCacheEntry>;
      if (
        parsed &&
        parsed.version === CACHE_VERSION &&
        Array.isArray(parsed.bars)
      ) {
        const cleanBars = mergeCandleBars([], parsed.bars);
        return {
          version: CACHE_VERSION,
          source: String(parsed.source ?? ''),
          symbol: String(parsed.symbol ?? ''),
          timeframe: String(parsed.timeframe ?? ''),
          isLive: Boolean(parsed.isLive),
          updatedAt: Number(parsed.updatedAt ?? 0),
          bars: cleanBars,
        };
      }
    } catch {
      // Cache miss or corrupted file falls through cleanly
    }
    return null;
  }

  async get(key: CandleCacheKey): Promise<CandleCacheEntry | null> {
    const keyId = this.getKeyId(key);
    return this.enqueue(keyId, () => this.readEntryFromDisk(this.getFilePath(key)));
  }

  async upsert(
    key: CandleCacheKey,
    incomingBars: CachedCandleBar[],
    isLive: boolean
  ): Promise<CachedCandleBar[]> {
    const cleanIncoming = mergeCandleBars([], incomingBars);
    if (!isLive || cleanIncoming.length === 0) {
      return cleanIncoming;
    }

    const keyId = this.getKeyId(key);
    return this.enqueue(keyId, async () => {
      await fs.promises.mkdir(this.cacheDir, { recursive: true });
      const filePath = this.getFilePath(key);
      const existing = await this.readEntryFromDisk(filePath);
      const merged = mergeCandleBars(existing?.bars ?? [], cleanIncoming);

      const entry: CandleCacheEntry = {
        version: CACHE_VERSION,
        source: key.source,
        symbol: key.symbol.toUpperCase(),
        timeframe: key.timeframe,
        isLive: true,
        updatedAt: Date.now(),
        bars: merged,
      };

      const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      try {
        await fs.promises.writeFile(tmpPath, JSON.stringify(entry), 'utf-8');
        await fs.promises.rename(tmpPath, filePath);
      } catch (err) {
        await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
        throw err;
      }
      return merged;
    });
  }

  async clear(key?: CandleCacheKey): Promise<void> {
    if (!key) {
      await fs.promises.rm(this.cacheDir, { recursive: true, force: true });
      return;
    }
    const keyId = this.getKeyId(key);
    return this.enqueue(keyId, async () => {
      await fs.promises.rm(this.getFilePath(key), { force: true });
    });
  }
}
