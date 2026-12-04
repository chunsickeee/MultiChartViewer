import fs from 'fs';
import path from 'path';
import { writeFileAtomic } from './jsonStore.cjs';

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
  updatedAt: number;
  bars: CachedCandleBar[];
}

/** Compact on-disk row: [time, open, high, low, close, volume] */
type BarRow = [number, number, number, number, number, number];

interface SeriesMeta {
  version: 2;
  source: string;
  symbol: string;
  timeframe: string;
  updatedAt: number;
  chunkSpanSec: number;
  /** chunkId → bar count */
  chunks: Record<string, number>;
}

const LEGACY_CACHE_VERSION = 1;
const CACHE_VERSION = 2;
export const MAX_CACHED_BARS = 100_000;
export const BARS_PER_CHUNK = 2_000;

function sanitizeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '_');
}

export function timeframeToSeconds(tf: string): number {
  if (tf === '1M') return 30 * 86400;
  const m = /^(\d+)([mhdw])$/.exec(tf);
  if (!m) return 60;
  const n = Number(m[1]);
  const unit = m[2] === 'm' ? 60 : m[2] === 'h' ? 3600 : m[2] === 'd' ? 86400 : 604800;
  return Math.max(60, n * unit);
}

export function isValidBar(b: CachedCandleBar): boolean {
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
  incoming: CachedCandleBar[]
): CachedCandleBar[] {
  const map = new Map<number, CachedCandleBar>();
  for (const bar of existing) {
    if (isValidBar(bar)) map.set(bar.time, bar);
  }
  for (const bar of incoming) {
    if (isValidBar(bar)) map.set(bar.time, bar);
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

function toRow(b: CachedCandleBar): BarRow {
  return [b.time, b.open, b.high, b.low, b.close, b.volume];
}

function fromRow(r: unknown): CachedCandleBar | null {
  if (!Array.isArray(r) || r.length < 6) return null;
  const bar = {
    time: Number(r[0]),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[5]),
  };
  return isValidBar(bar) ? bar : null;
}

export function chunkIdFor(time: number, chunkSpanSec: number): number {
  return Math.floor(time / chunkSpanSec);
}

/**
 * Persists candle series under `<userData>/candle-cache/<series>/` as fixed time-span chunks.
 * Real-time flushes and backward pagination only rewrite the chunks they touch instead of the
 * whole (up to 100k-bar) series, and nothing but a bar count is sent back over IPC.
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
    return `${sanitizeSegment(String(key.source))}__${sanitizeSegment(
      String(key.symbol).toUpperCase()
    )}__${sanitizeSegment(safeTf)}`;
  }

  private resolveInside(name: string): string {
    const resolved = path.resolve(this.cacheDir, name);
    if (!resolved.startsWith(path.resolve(this.cacheDir) + path.sep)) {
      throw new Error('Invalid candle cache key path');
    }
    return resolved;
  }

  private seriesDir(key: CandleCacheKey): string {
    return this.resolveInside(this.getKeyId(key));
  }

  private legacyFile(key: CandleCacheKey): string {
    return this.resolveInside(`${this.getKeyId(key)}.json`);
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

  private async readMeta(dir: string): Promise<SeriesMeta | null> {
    try {
      const raw = JSON.parse(await fs.promises.readFile(path.join(dir, 'meta.json'), 'utf-8'));
      if (raw && raw.version === CACHE_VERSION && raw.chunks && raw.chunkSpanSec > 0) {
        return raw as SeriesMeta;
      }
    } catch {
      // missing or corrupt meta
    }
    return null;
  }

  private async readChunk(dir: string, chunkId: string): Promise<CachedCandleBar[]> {
    try {
      const raw = JSON.parse(await fs.promises.readFile(path.join(dir, `c${chunkId}.json`), 'utf-8'));
      if (!Array.isArray(raw)) return [];
      const out: CachedCandleBar[] = [];
      for (const r of raw) {
        const bar = fromRow(r);
        if (bar) out.push(bar);
      }
      return out;
    } catch {
      return [];
    }
  }

  private async listChunkIds(dir: string): Promise<string[]> {
    try {
      const names = await fs.promises.readdir(dir);
      return names
        .map((n) => /^c(-?\d+)\.json$/.exec(n)?.[1])
        .filter((id): id is string => id !== undefined)
        .sort((a, b) => Number(a) - Number(b));
    } catch {
      return [];
    }
  }

  private async writeChunks(
    key: CandleCacheKey,
    meta: SeriesMeta,
    bars: CachedCandleBar[]
  ): Promise<void> {
    const dir = this.seriesDir(key);
    const groups = new Map<string, CachedCandleBar[]>();
    for (const bar of bars) {
      const id = String(chunkIdFor(bar.time, meta.chunkSpanSec));
      const list = groups.get(id);
      if (list) list.push(bar);
      else groups.set(id, [bar]);
    }

    for (const [id, incoming] of groups) {
      const existing = meta.chunks[id] ? await this.readChunk(dir, id) : [];
      const merged = mergeCandleBars(existing, incoming);
      await writeFileAtomic(path.join(dir, `c${id}.json`), JSON.stringify(merged.map(toRow)));
      meta.chunks[id] = merged.length;
    }

    // Enforce the max series length by dropping whole oldest chunks.
    const ids = Object.keys(meta.chunks).sort((a, b) => Number(a) - Number(b));
    let total = ids.reduce((acc, id) => acc + meta.chunks[id], 0);
    for (const id of ids) {
      if (total - meta.chunks[id] < MAX_CACHED_BARS) break;
      total -= meta.chunks[id];
      delete meta.chunks[id];
      await fs.promises.rm(path.join(dir, `c${id}.json`), { force: true });
    }

    meta.updatedAt = Date.now();
    await writeFileAtomic(path.join(dir, 'meta.json'), JSON.stringify(meta));
  }

  private newMeta(key: CandleCacheKey): SeriesMeta {
    return {
      version: CACHE_VERSION,
      source: String(key.source),
      symbol: String(key.symbol).toUpperCase(),
      timeframe: String(key.timeframe),
      updatedAt: Date.now(),
      chunkSpanSec: timeframeToSeconds(String(key.timeframe)) * BARS_PER_CHUNK,
      chunks: {},
    };
  }

  /** Loads meta, rebuilding it from chunk files if missing, and migrates legacy single-file caches. */
  private async loadOrMigrateMeta(key: CandleCacheKey): Promise<SeriesMeta | null> {
    const dir = this.seriesDir(key);
    let meta = await this.readMeta(dir);

    if (!meta) {
      const ids = await this.listChunkIds(dir);
      if (ids.length > 0) {
        meta = this.newMeta(key);
        for (const id of ids) {
          meta.chunks[id] = (await this.readChunk(dir, id)).length;
        }
        await writeFileAtomic(path.join(dir, 'meta.json'), JSON.stringify(meta));
      }
    }

    const legacyPath = this.legacyFile(key);
    if (fs.existsSync(legacyPath)) {
      try {
        const parsed = JSON.parse(await fs.promises.readFile(legacyPath, 'utf-8'));
        if (parsed && parsed.version === LEGACY_CACHE_VERSION && Array.isArray(parsed.bars)) {
          meta = meta ?? this.newMeta(key);
          await this.writeChunks(key, meta, mergeCandleBars([], parsed.bars));
        }
      } catch (err) {
        console.warn('[candleCache] Legacy cache migration failed:', err);
      }
      await fs.promises.rm(legacyPath, { force: true }).catch(() => undefined);
    }

    return meta;
  }

  async get(key: CandleCacheKey): Promise<CandleCacheEntry | null> {
    return this.enqueue(this.getKeyId(key), async () => {
      const meta = await this.loadOrMigrateMeta(key);
      if (!meta) return null;
      const dir = this.seriesDir(key);
      const ids = Object.keys(meta.chunks).sort((a, b) => Number(a) - Number(b));
      const bars: CachedCandleBar[] = [];
      for (const id of ids) {
        bars.push(...(await this.readChunk(dir, id)));
      }
      return {
        version: CACHE_VERSION,
        source: meta.source,
        symbol: meta.symbol,
        timeframe: meta.timeframe,
        updatedAt: meta.updatedAt,
        bars: mergeCandleBars([], bars),
      };
    });
  }

  /** Merges bars into the cache. Returns the number of valid bars written. */
  async upsert(key: CandleCacheKey, incomingBars: CachedCandleBar[]): Promise<number> {
    const clean = mergeCandleBars([], Array.isArray(incomingBars) ? incomingBars : []);
    if (clean.length === 0) return 0;
    return this.enqueue(this.getKeyId(key), async () => {
      const meta = (await this.loadOrMigrateMeta(key)) ?? this.newMeta(key);
      await this.writeChunks(key, meta, clean);
      return clean.length;
    });
  }

  /** Replaces the whole series (used to repair corrupted/duplicated history). */
  async replace(key: CandleCacheKey, bars: CachedCandleBar[]): Promise<number> {
    const clean = mergeCandleBars([], Array.isArray(bars) ? bars : []);
    return this.enqueue(this.getKeyId(key), async () => {
      await fs.promises.rm(this.seriesDir(key), { recursive: true, force: true });
      await fs.promises.rm(this.legacyFile(key), { force: true });
      if (clean.length === 0) return 0;
      await this.writeChunks(key, this.newMeta(key), clean);
      return clean.length;
    });
  }

  async clear(key?: CandleCacheKey): Promise<void> {
    if (!key) {
      await this.flush();
      await fs.promises.rm(this.cacheDir, { recursive: true, force: true });
      return;
    }
    return this.enqueue(this.getKeyId(key), async () => {
      await fs.promises.rm(this.seriesDir(key), { recursive: true, force: true });
      await fs.promises.rm(this.legacyFile(key), { force: true });
    });
  }

  /** Waits for all pending writes (called before quit). */
  async flush(): Promise<void> {
    await Promise.allSettled(Array.from(this.queues.values()));
  }
}
