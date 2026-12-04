/**
 * Workspace persistence backed by files in `<userData>/state/` (via the main process).
 *
 * Replaces `localStorage`, whose ~5-10MB quota made large drawing sets fail silently.
 * Reads are synchronous from a snapshot loaded once at startup; writes are debounced per key,
 * flushed on quit/reload (main process asks via `app.onFlushRequest`), and failures are
 * reported to subscribers instead of being swallowed.
 */

const WRITE_DEBOUNCE_MS = 400;

let snapshot: Record<string, string> = {};
/** Last value confirmed written to disk per key (used to skip no-op writes). */
const persisted = new Map<string, string>();
const pendingWrites = new Map<string, string>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;
const errorListeners = new Set<(message: string) => void>();
let initialized = false;

export async function initPersistentState(): Promise<void> {
  if (initialized) return;
  initialized = true;
  try {
    snapshot = await window.electronAPI.state.getAll();
    for (const [k, v] of Object.entries(snapshot)) persisted.set(k, v);
  } catch (err) {
    console.error('[persistentState] Failed to load workspace state:', err);
    snapshot = {};
    reportError('저장된 작업 공간을 불러오지 못했습니다.');
  }
  window.electronAPI.app.onFlushRequest(flushPersistentState);
}

/**
 * Returns the stored JSON string for `key`. Falls back to (legacy) localStorage keys once,
 * so data from older versions is migrated on first save.
 */
export function readState(key: string, ...legacyLocalStorageKeys: string[]): string | null {
  if (key in snapshot) return snapshot[key];
  for (const legacy of [key, ...legacyLocalStorageKeys]) {
    try {
      const raw = localStorage.getItem(legacy);
      if (raw !== null) return raw;
    } catch {
      // localStorage unavailable
    }
  }
  return null;
}

export function writeState(key: string, value: unknown): void {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch (err) {
    console.error(`[persistentState] Cannot serialize "${key}":`, err);
    return;
  }
  snapshot[key] = raw;
  if (persisted.get(key) === raw) {
    pendingWrites.delete(key);
    return;
  }
  pendingWrites.set(key, raw);
  if (!writeTimer) {
    writeTimer = setTimeout(() => void flushPersistentState(), WRITE_DEBOUNCE_MS);
  }
}

export async function flushPersistentState(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  const batch = Array.from(pendingWrites.entries());
  pendingWrites.clear();
  await Promise.all(
    batch.map(async ([key, raw]) => {
      try {
        await window.electronAPI.state.set(key, raw);
        persisted.set(key, raw);
      } catch (err) {
        console.error(`[persistentState] Failed to save "${key}":`, err);
        reportError(`설정 저장에 실패했습니다 (${key}). 데이터 폴더의 쓰기 권한/디스크 공간을 확인해 주세요.`);
      }
    })
  );
}

function reportError(message: string): void {
  for (const l of errorListeners) l(message);
}

export function onPersistError(listener: (message: string) => void): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}
