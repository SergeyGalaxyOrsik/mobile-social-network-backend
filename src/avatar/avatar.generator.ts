import { createHash } from 'crypto';
import sharp from 'sharp';

const GRID_SIZE = 12;
const OUTPUT_SIZE = 256;

/** Key colors (RGB): #FA4300, #00D9FA, #00FA73 — same as Flutter client. */
const KEY_COLORS: readonly [number, number, number][] = [
  [250, 67, 0],
  [0, 217, 250],
  [0, 250, 115],
];

const BACKGROUND: readonly [number, number, number] = [240, 240, 240];

/**
 * Deterministic avatar: SHA-256(nickname) → one of 3 colors + mirrored 6×12 bit grid → 256×256 PNG.
 */
export async function generateAvatarPng(nickname: string): Promise<Buffer> {
  const hashBytes = createHash('sha256').update(nickname, 'utf8').digest();
  const colorIdx = hashBytes.length > 0 ? hashBytes[0] % KEY_COLORS.length : 0;
  const [r, g, b] = KEY_COLORS[colorIdx];
  const cellSize = Math.floor(OUTPUT_SIZE / GRID_SIZE);
  const halfCols = GRID_SIZE / 2;
  const rowStride = OUTPUT_SIZE * 3;
  const raw = Buffer.alloc(OUTPUT_SIZE * rowStride);

  for (let y = 0; y < OUTPUT_SIZE; y++) {
    const rowOff = y * rowStride;
    for (let x = 0; x < OUTPUT_SIZE; x++) {
      const i = rowOff + x * 3;
      raw[i] = BACKGROUND[0]!;
      raw[i + 1] = BACKGROUND[1]!;
      raw[i + 2] = BACKGROUND[2]!;
    }
  }

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < halfCols; col++) {
      const bitIndex = row * halfCols + col;
      const byteIndex = Math.floor(bitIndex / 8);
      const bitMask = 1 << (7 - (bitIndex % 8));
      const on =
        byteIndex < hashBytes.length && (hashBytes[byteIndex] & bitMask) !== 0;
      if (on) {
        fillCell(raw, row, col, r, g, b, cellSize);
        fillCell(raw, row, GRID_SIZE - 1 - col, r, g, b, cellSize);
      }
    }
  }

  return sharp(raw, {
    raw: { width: OUTPUT_SIZE, height: OUTPUT_SIZE, channels: 3 },
  })
    .png()
    .toBuffer();
}

function fillCell(
  raw: Buffer,
  gridRow: number,
  gridCol: number,
  r: number,
  g: number,
  b: number,
  cellSize: number,
): void {
  const rowStride = OUTPUT_SIZE * 3;
  const x0 = gridCol * cellSize;
  const y0 = gridRow * cellSize;
  const x1 = Math.min(x0 + cellSize, OUTPUT_SIZE);
  const y1 = Math.min(y0 + cellSize, OUTPUT_SIZE);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * rowStride + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
}
