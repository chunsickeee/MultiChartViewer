import fs from 'fs';
import path from 'path';

/**
 * Shared JSON persistence helpers for the main process.
 * Every settings/state file under `userData` goes through these so writes are atomic
 * (tmp file + rename) and failures are reported instead of silently swallowed.
 */

export function readJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch (err) {
    console.warn(`[jsonStore] Failed to read ${filePath}:`, err);
    return null;
  }
}

export function writeFileAtomicSync(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

export async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    await fs.promises.writeFile(tmpPath, content, 'utf-8');
    await fs.promises.rename(tmpPath, filePath);
  } catch (err) {
    await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

/** Writes JSON atomically; returns false (and logs) instead of throwing. */
export function writeJsonFileSafe(filePath: string, value: unknown): boolean {
  try {
    writeFileAtomicSync(filePath, JSON.stringify(value, null, 2));
    return true;
  } catch (err) {
    console.warn(`[jsonStore] Failed to write ${filePath}:`, err);
    return false;
  }
}
