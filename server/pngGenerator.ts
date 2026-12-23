import zlib from 'node:zlib';
import type { BoundingBox } from '../src/types/clinical.ts';

// Minimal 5x7 uppercase/lowercase/symbol bitmap font for legible scanned-note PNG rendering
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00100', '00100'],
  ',': ['00000', '00000', '00000', '00000', '00000', '00100', '01000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const combined = Buffer.concat([typeBuf, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crc]);
}

export interface ScannedLineSpec {
  text: string;
  ocrConfidence: number;
  inkFaded?: boolean;
  isHeader?: boolean;
}

export interface ScannedPngResult {
  buffer: Buffer;
  lineBoxes: Array<{
    text: string;
    ocrConfidence: number;
    bbox: BoundingBox;
  }>;
}

export function generateScannedNotePng(lines: ScannedLineSpec[]): ScannedPngResult {
  const width = 900;
  const height = 1040;
  // RGB buffer (3 bytes per pixel)
  const raw = Buffer.alloc(height * (1 + width * 3));

  // Deterministic pseudo-random paper texture & scan noise
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed & 0xff) / 255;
  };

  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      const noise = Math.floor((nextRand() - 0.5) * 10);
      // Warm off-white scanned paper background with subtle ruled lines
      let r = 247 + noise;
      let g = 245 + noise;
      let b = 239 + noise;

      // Subtle ruled notebook lines every 64px starting at y=160
      if (y >= 150 && (y - 150) % 64 === 0 && x > 48 && x < width - 48) {
        r = 212;
        g = 222;
        b = 232;
      }
      // Left margin line
      if (x === 68 && y > 40 && y < height - 40) {
        r = 230;
        g = 198;
        b = 198;
      }
      // Outer scanner border shadow
      if (x < 12 || x > width - 12 || y < 12 || y > height - 12) {
        r = 226;
        g = 228;
        b = 232;
      }

      raw[idx] = Math.max(0, Math.min(255, r));
      raw[idx + 1] = Math.max(0, Math.min(255, g));
      raw[idx + 2] = Math.max(0, Math.min(255, b));
    }
  }

  const drawPixel = (px: number, py: number, r: number, g: number, b: number, alpha = 1) => {
    if (px < 0 || px >= width || py < 0 || py >= height) return;
    const idx = py * (1 + width * 3) + 1 + px * 3;
    raw[idx] = Math.round(raw[idx] * (1 - alpha) + r * alpha);
    raw[idx + 1] = Math.round(raw[idx + 1] * (1 - alpha) + g * alpha);
    raw[idx + 2] = Math.round(raw[idx + 2] * (1 - alpha) + b * alpha);
  };

  const lineBoxes: ScannedPngResult['lineBoxes'] = [];
  let cursorY = 64;

  for (const line of lines) {
    const scale = line.isHeader ? 3 : 2.5;
    const charW = Math.round(6 * scale);
    const charH = Math.round(7 * scale);
    const startX = 86;
    const upper = line.text.toUpperCase();
    // Blue-black pen ink, faded if low-confidence OCR line
    const inkAlpha = line.inkFaded ? 0.38 : 0.88;
    const inkR = line.isHeader ? 20 : 28;
    const inkG = line.isHeader ? 45 : 52;
    const inkB = line.isHeader ? 82 : 108;

    let maxX = startX + 20;
    for (let ci = 0; ci < upper.length; ci++) {
      const ch = upper[ci];
      const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
      const gx0 = startX + ci * charW;
      // Slight natural scan jitter
      const yJitter = line.inkFaded ? ((ci % 3) - 1) : 0;
      for (let gy = 0; gy < 7; gy++) {
        const rowBits = glyph[gy];
        for (let gx = 0; gx < 5; gx++) {
          if (rowBits[gx] === '1') {
            const pxStart = Math.round(gx0 + gx * scale);
            const pyStart = Math.round(cursorY + gy * scale + yJitter);
            const pxEnd = Math.round(pxStart + scale);
            const pyEnd = Math.round(pyStart + scale);
            for (let py = pyStart; py < pyEnd; py++) {
              for (let px = pxStart; px < pxEnd; px++) {
                // Simulate slight scan dropout on faded ink
                if (line.inkFaded && (px + py) % 5 === 0) continue;
                drawPixel(px, py, inkR, inkG, inkB, inkAlpha);
              }
            }
          }
        }
      }
      maxX = gx0 + charW;
    }

    lineBoxes.push({
      text: line.text,
      ocrConfidence: line.ocrConfidence,
      bbox: {
        x: Number(((startX - 8) / width).toFixed(4)),
        y: Number(((cursorY - 6) / height).toFixed(4)),
        width: Number((Math.min(width - startX - 24, maxX - startX + 16) / width).toFixed(4)),
        height: Number(((charH + 12) / height).toFixed(4)),
      },
    });

    cursorY += line.isHeader ? 48 : 64;
  }

  // Stamp box top right
  for (let x = 670; x < 846; x++) {
    drawPixel(x, 42, 15, 118, 110, 0.45);
    drawPixel(x, 86, 15, 118, 110, 0.45);
  }
  for (let y = 42; y <= 86; y++) {
    drawPixel(670, y, 15, 118, 110, 0.45);
    drawPixel(846, y, 15, 118, 110, 0.45);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const pngBuffer = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return { buffer: pngBuffer, lineBoxes };
}
