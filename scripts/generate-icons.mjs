import { deflateSync } from 'zlib';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
  }
  return (c ^ -1) >>> 0;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(size * (1 + size * 4));
  const rCorner = Math.max(2, Math.floor(size * 0.22));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Rounded square mask
      const dx = x < rCorner ? rCorner - x : x >= size - rCorner ? x - (size - rCorner - 1) : 0;
      const dy = y < rCorner ? rCorner - y : y >= size - rCorner ? y - (size - rCorner - 1) : 0;
      const inside = dx * dx + dy * dy <= rCorner * rCorner;

      if (!inside) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      } else {
        // Indigo gradient (#6366f1 -> #4338ca) with white inner glyph
        const inGlyph =
          x >= Math.floor(size * 0.28) &&
          x <= Math.floor(size * 0.72) &&
          y >= Math.floor(size * 0.28) &&
          y <= Math.floor(size * 0.72) &&
          (Math.abs(x - y) <= Math.max(1, Math.floor(size * 0.1)) ||
            x <= Math.floor(size * 0.36) ||
            x >= Math.floor(size * 0.64));
        if (inGlyph) {
          raw[px] = 255;
          raw[px + 1] = 255;
          raw[px + 2] = 255;
          raw[px + 3] = 255;
        } else {
          const t = (x + y) / (2 * size);
          raw[px] = Math.round(99 - t * 32);
          raw[px + 1] = Math.round(102 - t * 46);
          raw[px + 2] = Math.round(241 - t * 39);
          raw[px + 3] = 255;
        }
      }
    }
  }

  const idat = deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const iconsDir = resolve(import.meta.dirname, '..', 'icons');
mkdirSync(iconsDir, { recursive: true });
for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon-${size}.png`), createPng(size));
}
console.log('Generated extension icons (16, 48, 128).');
