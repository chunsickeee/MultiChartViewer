import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { sha256OfFile, writeWebStreamToFileWithSha256 } from '../../electron/download.cts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcv-download-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('writeWebStreamToFileWithSha256', () => {
  it('preserves exact chunk order and SHA-256 across backpressure', async () => {
    const dir = makeTempDir();
    const outPath = path.join(dir, 'ordered.bin');

    const chunkCount = 40;
    const chunkSize = 16 * 1024;
    const expectedFull = Buffer.alloc(chunkCount * chunkSize);
    for (let i = 0; i < chunkCount; i++) {
      const slice = expectedFull.subarray(i * chunkSize, (i + 1) * chunkSize);
      slice.fill((i * 31 + 7) & 0xff);
      slice.writeUInt32BE(i, 0);
    }
    const expectedHash = crypto.createHash('sha256').update(expectedFull).digest('hex');

    let idx = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (idx >= chunkCount) {
          controller.close();
          return;
        }
        // Enqueue a subarray view into expectedFull (distinct slice per pull) to test ordering under backpressure.
        const view = expectedFull.subarray(idx * chunkSize, (idx + 1) * chunkSize);
        idx++;
        controller.enqueue(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
      },
    });

    const progressValues: number[] = [];
    const result = await writeWebStreamToFileWithSha256(stream, outPath, (b) =>
      progressValues.push(b)
    );

    expect(result.bytes).toBe(expectedFull.length);
    expect(result.sha256).toBe(expectedHash);
    expect(progressValues.at(-1)).toBe(expectedFull.length);
    expect(await sha256OfFile(outPath)).toBe(expectedHash);
    expect(fs.readFileSync(outPath).equals(expectedFull)).toBe(true);
  });

  it('rejects cleanly when the source stream errors mid-transfer', async () => {
    const dir = makeTempDir();
    const outPath = path.join(dir, 'broken.bin');

    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++;
        if (pulls === 1) {
          controller.enqueue(new Uint8Array([1, 2, 3, 4]));
          return;
        }
        controller.error(new Error('network reset'));
      },
    });

    await expect(writeWebStreamToFileWithSha256(stream, outPath)).rejects.toThrow('network reset');
  });
});
