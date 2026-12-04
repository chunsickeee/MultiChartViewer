import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BARS_PER_CHUNK,
  CachedCandleBar,
  CandleCacheStore,
  MAX_CACHED_BARS,
} from '../../electron/candleCache.cts';

const KEY = { source: 'BINANCE', symbol: 'btcusdt', timeframe: '1m' };
const SPAN = 60 * BARS_PER_CHUNK;
const T0 = SPAN * 10_000; // chunk-aligned start

const bars = (start: number, n: number, close = 1): CachedCandleBar[] =>
  Array.from({ length: n }, (_, i) => ({
    time: start + i * 60,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));

let dir: string;
let store: CandleCacheStore;
const seriesDir = () => path.join(dir, 'candle-cache', 'BINANCE__BTCUSDT__1m');
const chunkFiles = () => fs.readdirSync(seriesDir()).filter((f) => /^c-?\d+\.json$/.test(f));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcv-cache-'));
  store = new CandleCacheStore(dir);
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('CandleCacheStore (chunked)', () => {
  it('round-trips bars across chunks', async () => {
    expect(await store.upsert(KEY, bars(T0, 5000))).toBe(5000);
    const entry = await store.get(KEY);
    expect(entry?.bars).toHaveLength(5000);
    expect(chunkFiles()).toHaveLength(3);
  });

  it('only rewrites the chunk touched by a real-time update', async () => {
    await store.upsert(KEY, bars(T0, 5000));
    const first = path.join(seriesDir(), chunkFiles()[0]);
    const before = fs.statSync(first).mtimeMs;
    const lastTime = T0 + 4999 * 60;
    await store.upsert(KEY, bars(lastTime, 1, 42));
    expect(fs.statSync(first).mtimeMs).toBe(before);
    const entry = await store.get(KEY);
    expect(entry?.bars.at(-1)?.close).toBe(42);
    expect(entry?.bars).toHaveLength(5000);
  });

  it('caps the series by dropping the oldest chunks', async () => {
    await store.upsert(KEY, bars(T0, MAX_CACHED_BARS + 2 * BARS_PER_CHUNK));
    const entry = await store.get(KEY);
    expect(entry?.bars.length).toBeLessThanOrEqual(MAX_CACHED_BARS);
    expect(entry?.bars.at(-1)?.time).toBe(T0 + (MAX_CACHED_BARS + 2 * BARS_PER_CHUNK - 1) * 60);
  }, 30_000);

  it('replace() discards existing history', async () => {
    await store.upsert(KEY, bars(T0, 3000));
    await store.replace(KEY, bars(T0, 10, 7));
    const entry = await store.get(KEY);
    expect(entry?.bars).toHaveLength(10);
    expect(entry?.bars[0].close).toBe(7);
  });

  it('migrates a legacy v1 single-file cache', async () => {
    const legacy = path.join(dir, 'candle-cache', 'BINANCE__BTCUSDT__1m.json');
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    fs.writeFileSync(
      legacy,
      JSON.stringify({ version: 1, source: 'BINANCE', symbol: 'BTCUSDT', timeframe: '1m', bars: bars(T0, 100) })
    );
    const entry = await store.get(KEY);
    expect(entry?.bars).toHaveLength(100);
    expect(fs.existsSync(legacy)).toBe(false);
  });

  it('keeps 1M (month) and 1m (minute) apart on case-insensitive file systems', async () => {
    await store.upsert({ ...KEY, timeframe: '1M' }, bars(T0, 3));
    await store.upsert(KEY, bars(T0, 5));
    expect((await store.get({ ...KEY, timeframe: '1M' }))?.bars).toHaveLength(3);
    expect((await store.get(KEY))?.bars).toHaveLength(5);
  });
});
