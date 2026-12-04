import { nativeImage, NativeImage } from 'electron';
import zlib from 'zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Buffer): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a crisp 32x32 blue candlestick PNG icon in memory
 * so the Windows system tray icon works identically in dev and portable builds.
 */
export function createAppTrayIcon(): NativeImage {
  const size = 32;
  const rgba = Buffer.alloc(size * size * 4);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  const radius = 6.5;
  const minC = 1;
  const maxC = size - 2;

  // Rounded square background (#2962FF)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = x < minC + radius ? minC + radius : x > maxC - radius ? maxC - radius : x;
      const cy = y < minC + radius ? minC + radius : y > maxC - radius ? maxC - radius : y;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius + 0.6) {
        const alpha = dist <= radius - 0.4 ? 255 : Math.round(Math.max(0, Math.min(1, radius + 0.6 - dist)) * 255);
        setPixel(x, y, 41, 98, 255, alpha);
      }
    }
  }

  const drawRect = (x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        setPixel(x, y, r, g, b, 255);
      }
    }
  };

  // Three stylized white candlestick bars
  drawRect(8, 13, 9, 24, 255, 255, 255); // wick 1
  drawRect(7, 16, 10, 22, 255, 255, 255); // body 1

  drawRect(15, 9, 16, 22, 255, 255, 255); // wick 2
  drawRect(14, 12, 17, 19, 255, 255, 255); // body 2

  drawRect(22, 7, 23, 20, 255, 255, 255); // wick 3
  drawRect(21, 9, 24, 16, 255, 255, 255); // body 3

  const pngBuf = encodeRgbaPng(size, size, rgba);
  return nativeImage.createFromBuffer(pngBuf);
}
