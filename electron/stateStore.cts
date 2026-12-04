import fs from 'fs';
import path from 'path';
import { writeFileAtomic } from './jsonStore.cjs';

const KEY_PATTERN = /^[a-z0-9_]{1,64}$/;
const MAX_VALUE_BYTES = 64 * 1024 * 1024;

/**
 * File-backed key/value store for renderer workspace state (drawings, watchlist, alerts, ...).
 * Replaces Chromium `localStorage`, which has a small quota and failed silently when full.
 * Each key is stored as `<userData>/state/<key>.json` containing the raw JSON string.
 */
export class StateStore {
  private readonly dir: string;
  private readonly queues = new Map<string, Promise<void>>();

  constructor(userDataDir: string) {
    this.dir = path.join(userDataDir, 'state');
  }

  private filePath(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new Error(`Invalid state key: ${key}`);
    }
    return path.join(this.dir, `${key}.json`);
  }

  getAll(): Record<string, string> {
    const out: Record<string, string> = {};
    let names: string[] = [];
    try {
      names = fs.readdirSync(this.dir);
    } catch {
      return out;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const key = name.slice(0, -'.json'.length);
      if (!KEY_PATTERN.test(key)) continue;
      try {
        const raw = fs.readFileSync(path.join(this.dir, name), 'utf-8');
        JSON.parse(raw); // validate; skip corrupted files
        out[key] = raw;
      } catch (err) {
        console.warn(`[stateStore] Skipping unreadable state file ${name}:`, err);
      }
    }
    return out;
  }

  set(key: string, rawJson: string): Promise<void> {
    const filePath = this.filePath(key);
    if (typeof rawJson !== 'string') {
      return Promise.reject(new Error('State value must be a JSON string'));
    }
    if (Buffer.byteLength(rawJson, 'utf-8') > MAX_VALUE_BYTES) {
      return Promise.reject(new Error(`State value for "${key}" exceeds 64MB`));
    }
    JSON.parse(rawJson); // throws on invalid JSON

    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => writeFileAtomic(filePath, rawJson));
    const tracked = next.finally(() => {
      if (this.queues.get(key) === tracked) this.queues.delete(key);
    });
    this.queues.set(key, tracked);
    return next;
  }

  async flush(): Promise<void> {
    await Promise.allSettled(Array.from(this.queues.values()));
  }
}
