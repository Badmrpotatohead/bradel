import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Generates a crisp 512x512 PNG (for macOS icns / Linux) and 256x256 PNG-in-ICO (for Windows).
// Emblem: rounded studio-blue tile with a clean flat-opening Bradel book spread in white.

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 256;

  function setPixel(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    const alpha = a / 255;
    const inv = 1 - alpha;
    rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
    rgba[idx + 3] = Math.min(255, Math.round(a + rgba[idx + 3] * inv));
  }

  function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
    const dx = Math.abs(x - cx) - hw + r;
    const dy = Math.abs(y - cy) - hh + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / scale;
      const y = (py + 0.5) / scale;
      const aa = 1 / scale;

      const dTile = roundedRectSDF(x, y, 128, 128, 114, 114, 48);
      if (dTile < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dTile / aa));
        const t = y / 256;
        const r = Math.round(37 - t * 9);
        const g = Math.round(92 - t * 20);
        const b = Math.round(224 - t * 26);
        setPixel(px, py, r, g, b, Math.round(cov * 255));
      }

      const dLeft = roundedRectSDF(x, y, 86, 128, 36, 56, 10);
      if (dLeft < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dLeft / aa));
        setPixel(px, py, 255, 255, 255, Math.round(cov * 246));
      }

      const dRight = roundedRectSDF(x, y, 170, 128, 36, 56, 10);
      if (dRight < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dRight / aa));
        setPixel(px, py, 240, 245, 255, Math.round(cov * 242));
      }

      const dSpine = roundedRectSDF(x, y, 128, 132, 8, 52, 4);
      if (dSpine < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dSpine / aa));
        setPixel(px, py, 214, 226, 255, Math.round(cov * 255));
      }

      for (const ly of [96, 114, 132, 150]) {
        const hw = ly === 150 ? 15 : 22;
        const dLine = roundedRectSDF(x, y, 86 - (22 - hw), ly, hw, 3.5, 3);
        if (dLine < aa) {
          const cov = Math.max(0, Math.min(1, 0.5 - dLine / aa));
          setPixel(px, py, 37, 88, 217, Math.round(cov * 170));
        }
      }

      const dPic = roundedRectSDF(x, y, 170, 114, 21, 18, 5);
      if (dPic < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dPic / aa));
        setPixel(px, py, 37, 88, 217, Math.round(cov * 210));
      }
      const dCap = roundedRectSDF(x, y, 170, 148, 20, 3.5, 3);
      if (dCap < aa) {
        const cov = Math.max(0, Math.min(1, 0.5 - dCap / aa));
        setPixel(px, py, 37, 88, 217, Math.round(cov * 140));
      }
    }
  }

  return rgba;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}

function encodePng(width, height, pixels) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngInIco(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);

  const entry = Buffer.alloc(16);
  entry[0] = 0;
  entry[1] = 0;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);

  return Buffer.concat([header, entry, png]);
}

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
const png512 = encodePng(512, 512, renderIcon(512));
const png256 = encodePng(256, 256, renderIcon(256));
fs.writeFileSync(path.join(outDir, 'icon.png'), png512);
fs.writeFileSync(path.join(outDir, 'icon.ico'), wrapPngInIco(png256));
console.log('Generated build/icon.png (512x512) and build/icon.ico (256x256)');
