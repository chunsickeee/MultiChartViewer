import crypto from 'crypto';
import fs from 'fs';

export interface StreamToFileResult {
  /** Total bytes written to disk. */
  bytes: number;
  /** SHA-256 (hex) of every chunk passed to the file writer. */
  sha256: string;
}

/**
 * Reads a Web `ReadableStream` chunk by chunk in strict sequence, hashing a
 * fresh copy of each chunk and waiting for stream backpressure (`drain`) before
 * pulling the next chunk.
 *
 * Avoids `Readable.fromWeb(...)` + `on('data')` + `.pipe(...)`, which mixes
 * flowing-mode events with pause/resume backpressure.
 */
export async function writeWebStreamToFileWithSha256(
  body: ReadableStream<Uint8Array>,
  filePath: string,
  onProgress?: (bytes: number) => void
): Promise<StreamToFileResult> {
  const hash = crypto.createHash('sha256');
  const outStream = fs.createWriteStream(filePath);
  const reader = body.getReader();
  let bytes = 0;

  let writeError: Error | null = null;
  const onOutError = (err: Error) => {
    writeError = err;
  };
  outStream.on('error', onOutError);

  const waitForDrain = (): Promise<void> =>
    new Promise((resolve, reject) => {
      if (writeError) {
        reject(writeError);
        return;
      }
      const onDrain = () => {
        outStream.off('error', onErr);
        resolve();
      };
      const onErr = (err: Error) => {
        outStream.off('drain', onDrain);
        reject(err);
      };
      outStream.once('drain', onDrain);
      outStream.once('error', onErr);
    });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (writeError) throw writeError;

      const copy = Buffer.from(value);
      hash.update(copy);
      bytes += copy.length;
      onProgress?.(bytes);

      if (!outStream.write(copy)) {
        await waitForDrain();
      }
    }

    await new Promise<void>((resolve, reject) => {
      if (writeError) {
        reject(writeError);
        return;
      }
      const onFinish = () => {
        outStream.off('error', onEndError);
        resolve();
      };
      const onEndError = (err: Error) => {
        outStream.off('finish', onFinish);
        reject(err);
      };
      outStream.once('finish', onFinish);
      outStream.once('error', onEndError);
      outStream.end();
    });

    outStream.off('error', onOutError);
    return { bytes, sha256: hash.digest('hex') };
  } catch (err) {
    outStream.destroy();
    await reader.cancel().catch(() => {});
    throw err;
  }
}

export async function sha256OfFile(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}
