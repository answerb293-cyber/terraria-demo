/**
 * v2.25.0 — 16-bit Terraria boss pixel-art library.
 *
 * Every boss is authored as an integer ASCII matrix and compiled through the
 * shared `PixelArtSpriteEngine` (crisp 1px `#141016` outline + LRU canvas cache).
 * The module stays DOM-free: when no document exists the draw helper paints one
 * integer rectangle per source pixel, so Vitest can exercise every boss, phase
 * and detached part headlessly.
 */

import {
  drawPixelSprite,
  drawRasterizedPixelBuffer,
  getCachedPixelSprite,
  rasterizePixelGrid,
  type PixelPalette,
  type PixelSpriteGrid,
} from './PixelArtSpriteEngine';

type Matrix = string[][];

export const BOSS_PIXEL_IDS = [
  'eye_of_cthulhu',
  'king_slime',
  'eater_of_worlds',
  'brain_of_cthulhu',
  'skeletron',
  'queen_bee',
  'wall_of_flesh',
  'twins',
  'destroyer',
  'skeletron_prime',
  'plantera',
  'golem',
  'queen_slime',
  'duke_fishron',
  'empress_of_light',
  'moon_lord',
] as const;

export type BossPixelId = (typeof BOSS_PIXEL_IDS)[number];

export interface BossPixelProfile {
  readonly id: BossPixelId;
  readonly label: string;
  readonly palette: PixelPalette;
  /** Every named phase / body part variant keyed by a stable id. */
  readonly variants: Readonly<Record<string, PixelSpriteGrid>>;
  readonly defaultVariant: string;
  readonly frameDurationMs: number;
}

export interface BossPixelDrawOptions {
  readonly rotation?: number;
  readonly flipX?: boolean;
  readonly hitFlash?: boolean;
  readonly alpha?: number;
}

/* -------------------------------------------------------------------------- */
/* Matrix helpers                                                             */
/* -------------------------------------------------------------------------- */

function blank(width: number, height: number): Matrix {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => '.'));
}

function set(m: Matrix, x: number, y: number, char: string): void {
  const row = m[y];
  if (!row || x < 0 || x >= row.length) {
    return;
  }
  row[x] = char;
}

function rect(m: Matrix, x: number, y: number, w: number, h: number, char: string): void {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      set(m, px, py, char);
    }
  }
}

function hline(m: Matrix, x: number, y: number, length: number, char: string): void {
  for (let i = 0; i < length; i += 1) {
    set(m, x + i, y, char);
  }
}

function vline(m: Matrix, x: number, y: number, length: number, char: string): void {
  for (let i = 0; i < length; i += 1) {
    set(m, x, y + i, char);
  }
}

function ellipseFill(
  m: Matrix,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  char: string,
): void {
  const safeRx = Math.max(0.5, rx);
  const safeRy = Math.max(0.5, ry);
  for (let y = Math.floor(cy - safeRy); y <= Math.ceil(cy + safeRy); y += 1) {
    for (let x = Math.floor(cx - safeRx); x <= Math.ceil(cx + safeRx); x += 1) {
      const nx = (x - cx) / safeRx;
      const ny = (y - cy) / safeRy;
      if (nx * nx + ny * ny <= 1) {
        set(m, x, y, char);
      }
    }
  }
}

function ellipseRing(
  m: Matrix,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  char: string,
  inner = 0.72,
  outer = 1,
): void {
  const safeRx = Math.max(0.5, rx);
  const safeRy = Math.max(0.5, ry);
  for (let y = Math.floor(cy - safeRy); y <= Math.ceil(cy + safeRy); y += 1) {
    for (let x = Math.floor(cx - safeRx); x <= Math.ceil(cx + safeRx); x += 1) {
      const nx = (x - cx) / safeRx;
      const ny = (y - cy) / safeRy;
      const d = nx * nx + ny * ny;
      if (d >= inner * inner && d <= outer * outer) {
        set(m, x, y, char);
      }
    }
  }
}

/** Fills base, then a consistent lower-right shadow rim and upper-left shine. */
function shadedEllipse(
  m: Matrix,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  base: string,
  highlight: string,
  shadow: string,
): void {
  ellipseFill(m, cx, cy, rx, ry, base);
  ellipseRing(m, cx, cy, rx, ry, shadow, 0.82, 1.02);
  ellipseFill(m, cx - rx * 0.34, cy - ry * 0.38, Math.max(1, rx * 0.26), Math.max(1, ry * 0.2), highlight);
}

function triangle(
  m: Matrix,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  char: string,
): void {
  const minX = Math.floor(Math.min(ax, bx, cx));
  const maxX = Math.ceil(Math.max(ax, bx, cx));
  const minY = Math.floor(Math.min(ay, by, cy));
  const maxY = Math.ceil(Math.max(ay, by, cy));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 0.0001) {
    return;
  }
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const w0 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      const w1 = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area;
      const w2 = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
      if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
        set(m, x, y, char);
      }
    }
  }
}

function line(
  m: Matrix,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  char: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    set(m, Math.round(x0 + dx * t), Math.round(y0 + dy * t), char);
  }
}

function wavyLine(
  m: Matrix,
  startX: number,
  startY: number,
  endY: number,
  amplitude: number,
  phase: number,
  char: string,
  tipChar?: string,
): void {
  let previousX = Math.round(startX);
  for (let y = startY; y <= endY; y += 1) {
    const t = (y - startY) / Math.max(1, endY - startY);
    const x = Math.round(startX + Math.sin(t * Math.PI * 2.4 + phase) * amplitude * (0.4 + t));
    // Connect horizontal steps so thin tendrils never become dotted.
    const from = Math.min(previousX, x);
    const to = Math.max(previousX, x);
    for (let px = from; px <= to; px += 1) {
      set(m, px, y, char);
    }
    previousX = x;
  }
  if (tipChar) {
    const tipX = Math.round(startX + Math.sin(Math.PI * 2.4 + phase) * amplitude * 1.4);
    set(m, tipX, endY, tipChar);
  }
}

function toGrid(m: Matrix): PixelSpriteGrid {
  return {
    width: m[0]?.length ?? 0,
    height: m.length,
    rows: m.map((row) => row.join('')),
  };
}

/* -------------------------------------------------------------------------- */
/* Palettes                                                                   */
/* -------------------------------------------------------------------------- */

const DEFAULT_PALETTE: PixelPalette = {
  B: '#7e22ce',
  L: '#e9d5ff',
  D: '#3b0764',
  X: '#1e1b4b',
  C: '#f472b6',
  Y: '#fef08a',
  A: '#a855f7',
  G: '#f3e8ff',
  E: '#f8fafc',
  K: '#111827',
  W: '#ffffff',
  M: '#94a3b8',
  N: '#e2e8f0',
  O: '#475569',
  F: '#b91c1c',
  P: '#fecaca',
  S: '#e7e5e4',
  T: '#a8a29e',
  H: '#facc15',
  I: '#fef9c3',
  R: '#ef4444',
  V: '#f472b6',
  U: '#fbcfe8',
  Z: '#0f172a',
  Q: '#2dd4bf',
  q: '#99f6e4',
  J: '#22c55e',
  j: '#bbf7d0',
  // Shared stone / teal ramps used by Golem, Duke Fishron and Moon Lord.
  '1': '#b45309',
  '2': '#92400e',
  '3': '#78350f',
  '4': '#d97706',
  '5': '#fb923c',
  '6': '#0f766e',
  '7': '#134e4a',
};

function bossPalette(overrides: Readonly<Record<string, string>>): PixelPalette {
  return { ...DEFAULT_PALETTE, ...overrides };
}

/* -------------------------------------------------------------------------- */
/* 1. Eye of Cthulhu                                                          */
/* -------------------------------------------------------------------------- */

function buildEyeOfCthulhu(phase: 1 | 2): PixelSpriteGrid {
  const m = blank(42, 38);
  const cx = 21;
  const cy = 15;

  // Fleshy nerve tendrils stream out below the eyeball (behind the body).
  for (let i = 0; i < 5; i += 1) {
    const startX = cx - 10 + i * 5;
    wavyLine(m, startX, 26, 35, 3.4, i * 0.9, i % 2 === 0 ? 'D' : 'F', 'A');
  }

  shadedEllipse(m, cx, cy, 15, 13, 'E', 'W', 'T');
  ellipseRing(m, cx, cy, 15, 13, 'D', 0.9, 1.06);

  // Bloodshot veins crawling across the sclera.
  for (let i = 0; i < 7; i += 1) {
    const angle = -2.3 + i * 0.68;
    const sx = Math.round(cx + Math.cos(angle) * 13);
    const sy = Math.round(cy + Math.sin(angle) * 11);
    const mx = Math.round(cx + Math.cos(angle) * 8);
    const my = Math.round(cy + Math.sin(angle) * 6);
    line(m, sx, sy, mx, my, 'A');
    set(m, mx, my, 'F');
  }

  // Three-tone iris rings and vertical slit pupil.
  ellipseFill(m, cx + 1, cy, 9, 9, 'A');
  ellipseRing(m, cx + 1, cy, 9, 9, 'D', 0.8, 1.04);
  ellipseFill(m, cx + 1, cy, 6.5, 6.5, 'Y');
  ellipseFill(m, cx + 1, cy, 4.2, 4.2, 'C');
  ellipseFill(m, cx + 1, cy, 2, 6, 'K');
  ellipseFill(m, cx, cy - 1, 1.5, 3, 'Z');
  rect(m, cx - 2, cy - 5, 2, 2, 'W');
  set(m, cx + 4, cy + 3, 'A');

  if (phase === 2) {
    // The shell tears open into a crooked fanged maw on the lower-right.
    ellipseFill(m, cx + 4, cy + 6, 11, 6, 'Z');
    ellipseRing(m, cx + 4, cy + 6, 11, 6, 'F', 0.8, 1.06);
    ellipseFill(m, cx + 4, cy + 7, 8, 3.5, 'A');
    for (let i = 0; i < 7; i += 1) {
      const tx = cx - 5 + i * 3;
      triangle(m, tx, cy + 2, tx + 3, cy + 2, tx + 1, cy + 6 + (i % 2), 'W');
      triangle(m, tx, cy + 11, tx + 3, cy + 11, tx + 1, cy + 8 - (i % 2), 'W');
    }
    // Cracks around the tear.
    line(m, cx - 12, cy + 2, cx - 7, cy + 5, 'D');
    line(m, cx + 14, cy + 1, cx + 10, cy + 4, 'D');
    set(m, cx - 1, cy + 3, 'Y');
  }

  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 2. King Slime                                                              */
/* -------------------------------------------------------------------------- */

function buildKingSlime(): PixelSpriteGrid {
  const m = blank(44, 42);
  const cx = 22;

  // Jelly dome.
  ellipseFill(m, cx, 27, 18, 15, 'B');
  ellipseRing(m, cx, 27, 18, 15, 'D', 0.82, 1.04);
  ellipseFill(m, 15, 19, 6, 3.5, 'L');
  rect(m, 13, 18, 3, 2, 'W');
  ellipseFill(m, 13, 17, 2, 1.5, 'W');
  // Internal suspended bubbles.
  for (const [bx, by, br] of [
    [12, 28, 1.6],
    [18, 33, 1.2],
    [28, 30, 1.8],
    [32, 24, 1.1],
  ] as const) {
    ellipseRing(m, bx, by, br, br, 'G', 0.62, 1.1);
  }

  // Ninja silhouette inside the gel.
  ellipseFill(m, cx, 29, 5.4, 7, 'Z');
  ellipseFill(m, cx, 23, 4.4, 4.2, 'Z');
  rect(m, cx - 4, 23, 9, 2, 'A');
  set(m, cx - 3, 23, 'W');
  set(m, cx + 3, 23, 'W');
  rect(m, cx - 7, 28, 3, 2, 'Z');
  rect(m, cx + 5, 28, 3, 2, 'Z');
  // Headband ribbons.
  wavyLine(m, cx - 5, 23, 27, 3.2, 0.4, 'R', 'A');
  wavyLine(m, cx - 7, 22, 25, 2.4, 2.2, 'F', 'A');

  // Crown band and three sharp peaks.
  rect(m, 12, 11, 20, 5, 'H');
  hline(m, 12, 11, 20, 'I');
  hline(m, 12, 15, 20, '4');
  triangle(m, 12, 12, 16, 2, 20, 12, 'H');
  triangle(m, 18, 12, 22, 0, 26, 12, 'H');
  triangle(m, 24, 12, 28, 3, 31, 12, 'H');
  vline(m, 16, 4, 8, 'I');
  vline(m, 22, 2, 10, 'I');
  vline(m, 28, 5, 7, 'I');
  // Ruby and gems.
  ellipseFill(m, 22, 14, 2.2, 2.4, 'R');
  set(m, 21, 13, 'U');
  ellipseFill(m, 16, 13, 1.2, 1.2, 'C');
  ellipseFill(m, 28, 13, 1.2, 1.2, 'Q');

  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 3. Eater of Worlds                                                         */
/* -------------------------------------------------------------------------- */

function buildEaterHead(): PixelSpriteGrid {
  const m = blank(42, 32);
  const cx = 20;
  const cy = 16;

  // Corrupt dorsal spines.
  for (let i = 0; i < 5; i += 1) {
    triangle(m, 7 + i * 5, 9, 10 + i * 5, 1 + (i % 2), 13 + i * 5, 9, 'A');
  }

  shadedEllipse(m, cx, cy, 16, 11, 'B', 'L', 'D');
  ellipseRing(m, cx, cy, 16, 11, 'D', 0.82, 1.03);

  // Armored segment ridges.
  for (let i = 0; i < 4; i += 1) {
    const x = 8 + i * 7;
    vline(m, x, 8 + (i % 2), 17 - i, 'A');
    vline(m, x + 1, 9 + (i % 2), 15 - i, 'L');
  }

  // Twin poison mandibles at the front.
  triangle(m, 31, 8, 41, 3, 35, 15, 'N');
  triangle(m, 31, 24, 41, 29, 35, 17, 'N');
  triangle(m, 34, 9, 40, 6, 36, 14, 'W');
  triangle(m, 34, 23, 40, 26, 36, 18, 'W');

  // Cluster of acidic green eyes.
  ellipseFill(m, 27, 11, 2.4, 2.4, 'J');
  ellipseFill(m, 27, 21, 2.4, 2.4, 'J');
  ellipseFill(m, 21, 8, 1.8, 1.8, 'J');
  ellipseFill(m, 17, 23, 1.8, 1.8, 'J');
  for (const [ex, ey] of [
    [27, 11],
    [27, 21],
    [21, 8],
  ] as const) {
    set(m, ex, ey, 'Z');
    set(m, ex - 1, ey - 1, 'j');
  }

  // Maw and teeth.
  ellipseFill(m, 31, 16, 5, 4, 'Z');
  set(m, 30, 15, 'W');
  set(m, 33, 15, 'W');
  set(m, 32, 18, 'W');
  set(m, 35, 16, 'R');

  return toGrid(m);
}

function buildEaterBody(): PixelSpriteGrid {
  const m = blank(40, 30);
  shadedEllipse(m, 20, 15, 17, 10, 'B', 'L', 'D');
  ellipseRing(m, 20, 15, 17, 10, 'D', 0.84, 1.04);
  for (let i = 0; i < 5; i += 1) {
    const x = 6 + i * 7;
    vline(m, x, 7, 16, 'A');
    vline(m, x + 1, 8, 14, 'L');
  }
  // Side eyes peering from under the plates.
  ellipseFill(m, 8, 10, 1.8, 1.8, 'J');
  ellipseFill(m, 31, 19, 1.8, 1.8, 'J');
  set(m, 8, 10, 'Z');
  set(m, 31, 19, 'Z');
  // Ventral soft flesh.
  hline(m, 8, 22, 24, 'D');
  hline(m, 10, 21, 20, 'F');
  return toGrid(m);
}

function buildEaterTail(): PixelSpriteGrid {
  const m = blank(40, 28);
  ellipseFill(m, 16, 14, 14, 8, 'B');
  ellipseRing(m, 16, 14, 14, 8, 'D', 0.8, 1.04);
  ellipseFill(m, 12, 11, 5, 2.4, 'L');
  for (let i = 0; i < 3; i += 1) {
    vline(m, 6 + i * 6, 8, 12, 'A');
  }
  // Tail barb.
  triangle(m, 4, 7, 0, 14, 4, 21, 'A');
  triangle(m, 2, 10, 0, 14, 2, 18, 'Y');
  ellipseFill(m, 33, 14, 2.6, 2.6, 'J');
  set(m, 33, 14, 'Z');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 4. Brain of Cthulhu                                                        */
/* -------------------------------------------------------------------------- */

function buildBrain(phase: 1 | 2): PixelSpriteGrid {
  const m = blank(42, 38);
  const cx = 21;
  const cy = 19;

  if (phase === 1) {
    // Two pulsating hemispheres with deep gyri folds.
    shadedEllipse(m, 13, 19, 10, 12, 'A', 'V', 'F');
    shadedEllipse(m, 29, 19, 10, 12, 'A', 'V', 'F');
    ellipseRing(m, cx, cy, 18, 13, 'D', 0.9, 1.06);
    for (let i = 0; i < 4; i += 1) {
      wavyLine(m, 7, 11 + i * 4, 27, 2.6, i * 1.1, 'B');
      wavyLine(m, 24, 12 + i * 4, 28, 2.6, i * 1.1 + 1.4, 'B');
    }
    vline(m, cx, 8, 23, 'F');
    vline(m, cx + 1, 9, 21, 'V');
    // Brain stem.
    rect(m, cx - 2, 29, 4, 5, 'F');
    rect(m, cx - 1, 32, 2, 3, 'D');
    // Blood vessels.
    line(m, 9, 15, 14, 20, 'F');
    line(m, 32, 16, 27, 21, 'F');
    return toGrid(m);
  }

  // Phase 2: the cranium splits open around a giant exposed blood eye.
  shadedEllipse(m, 12, 20, 9, 10, 'A', 'V', 'F');
  shadedEllipse(m, 30, 20, 9, 10, 'A', 'V', 'F');
  ellipseFill(m, cx, cy, 8, 9, 'Z');
  ellipseRing(m, cx, cy, 8.5, 9.5, 'F', 0.8, 1.05);
  ellipseFill(m, cx, cy, 6.5, 7.5, 'E');
  ellipseFill(m, cx, cy, 4.6, 5.4, 'R');
  ellipseFill(m, cx, cy, 2.2, 4.8, 'K');
  set(m, cx - 2, cy - 3, 'W');
  set(m, cx + 3, cy + 2, 'U');
  // Jagged bone shards framing the rupture.
  for (let i = 0; i < 6; i += 1) {
    triangle(m, cx - 9, 11 + i * 2, cx - 5, 9 + i * 2, cx - 6, 15 + i * 2, 'S');
    triangle(m, cx + 9, 12 + i * 2, cx + 5, 10 + i * 2, cx + 6, 16 + i * 2, 'S');
  }
  // Dangling nerve tendrils.
  for (let i = 0; i < 4; i += 1) {
    wavyLine(m, 8 + i * 8, 29, 36, 2.6, i * 1.3, 'F', 'A');
  }
  return toGrid(m);
}

function buildCreeper(): PixelSpriteGrid {
  const m = blank(26, 26);
  const cx = 13;
  const cy = 12;
  for (let i = 0; i < 4; i += 1) {
    line(m, cx, cy, 3 + i * 6, 24, 'F');
  }
  shadedEllipse(m, cx, cy, 9, 8, 'R', 'U', 'F');
  ellipseRing(m, cx, cy, 9.5, 8.5, 'D', 0.85, 1.06);
  // Angry sclera and slit pupil.
  ellipseFill(m, cx, cy, 6, 5.4, 'P');
  ellipseFill(m, cx, cy, 3.4, 4.6, 'D');
  ellipseFill(m, cx, cy, 1.4, 3.4, 'Z');
  set(m, cx - 2, cy - 2, 'W');
  line(m, cx - 8, cy - 3, cx - 4, cy, 'F');
  line(m, cx + 8, cy + 3, cx + 4, cy, 'F');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 5. Skeletron                                                               */
/* -------------------------------------------------------------------------- */

function buildSkeletronSkull(): PixelSpriteGrid {
  const m = blank(42, 42);
  const cx = 21;
  const cy = 17;

  shadedEllipse(m, cx, cy, 16, 14, 'S', 'W', 'T');
  ellipseRing(m, cx, cy, 16, 14, 'D', 0.94, 1.06);

  // Brow ridge and cheek planes.
  hline(m, 8, 11, 26, 'T');
  hline(m, 9, 10, 24, 'W');
  ellipseFill(m, 13, 24, 4, 3, 'T');
  ellipseFill(m, 29, 24, 4, 3, 'T');

  // Deep black sockets with burning crimson pinpoints.
  ellipseFill(m, 14, 16, 5, 6, 'Z');
  ellipseFill(m, 28, 16, 5, 6, 'Z');
  ellipseFill(m, 14, 16, 1.8, 2.4, 'R');
  ellipseFill(m, 28, 16, 1.8, 2.4, 'R');
  set(m, 13, 15, 'P');
  set(m, 27, 15, 'P');
  set(m, 14, 16, 'C');
  set(m, 28, 16, 'C');

  // Nasal cavity.
  triangle(m, cx, 21, cx - 3, 28, cx + 3, 28, 'Z');

  // Cracks across the old bone.
  line(m, 8, 8, 13, 12, 'T');
  line(m, 30, 5, 26, 10, 'T');
  line(m, 34, 16, 30, 17, 'T');

  // Serrated jaw and tooth rows.
  rect(m, 9, 29, 24, 7, 'S');
  hline(m, 9, 29, 24, 'W');
  hline(m, 9, 35, 24, 'T');
  for (let i = 0; i < 7; i += 1) {
    const tx = 11 + i * 3;
    vline(m, tx, 30, 5, 'W');
    vline(m, tx + 1, 30, 4, 'T');
  }
  for (let i = 0; i < 6; i += 1) {
    triangle(m, 11 + i * 4, 36, 14 + i * 4, 36, 12 + i * 4, 39, 'W');
  }
  return toGrid(m);
}

function buildSkeletronHand(): PixelSpriteGrid {
  const m = blank(34, 32);
  shadedEllipse(m, 13, 17, 9, 9, 'S', 'W', 'T');
  ellipseRing(m, 13, 17, 9.5, 9.5, 'D', 0.86, 1.06);
  // Four splayed finger bones.
  for (let i = 0; i < 4; i += 1) {
    const y = 10 + i * 4;
    const len = 13 + (i === 1 || i === 2 ? 4 : 0);
    line(m, 20, y, 20 + len, y - 2 + i, 'S');
    line(m, 20, y + 1, 20 + len, y - 1 + i, 'W');
    ellipseFill(m, 20 + len, y - 2 + i, 1.8, 1.8, 'S');
    set(m, 20 + len, y - 2 + i, 'T');
  }
  // Thumb curling down.
  line(m, 19, 23, 27, 28, 'S');
  line(m, 20, 24, 28, 29, 'T');
  // Wrist joint.
  ellipseFill(m, 6, 17, 3, 3, 'T');
  ellipseFill(m, 5, 16, 2, 2, 'W');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 6. Queen Bee                                                               */
/* -------------------------------------------------------------------------- */

function buildQueenBee(wingFrame: 0 | 1): PixelSpriteGrid {
  const m = blank(46, 38);
  const flap = wingFrame === 0 ? -3 : 3;
  const wingSpread = wingFrame === 0 ? 1 : 0.86;

  // Two-frame translucent pixel wings behind the abdomen.
  for (const side of [-1, 1] as const) {
    const wx = 23 + side * 9;
    ellipseFill(m, wx, 11 + flap, 8 * wingSpread, 5 * wingSpread, 'U');
    ellipseRing(m, wx, 11 + flap, 8 * wingSpread, 5 * wingSpread, 'G', 0.7, 1.06);
    line(m, 23, 13, wx + side * 7, 9 + flap, 'q');
    line(m, 23, 14, wx + side * 6, 13 + flap, 'Q');
    ellipseFill(m, wx + side * 3, 9 + flap, 2, 1.2, 'W');
  }

  // Abdomen, black/gold bands.
  shadedEllipse(m, 16, 24, 12, 8, 'H', 'I', '1');
  ellipseRing(m, 16, 24, 12, 8, 'D', 0.86, 1.05);
  for (const sx of [8, 13, 18, 23]) {
    ellipseFill(m, sx, 24, 1.6, 7, 'Z');
    vline(m, sx + 1, 19, 11, 'I');
  }
  // Stinger.
  triangle(m, 5, 22, 0, 25, 5, 27, 'Z');
  set(m, 1, 25, 'I');
  // Legs.
  for (let i = 0; i < 3; i += 1) {
    line(m, 16 + i * 4, 30, 13 + i * 5, 36, 'Z');
    set(m, 13 + i * 5, 36, 'I');
  }
  // Thorax and head.
  shadedEllipse(m, 30, 22, 7, 7, 'H', 'I', '1');
  ellipseFill(m, 29, 20, 2.2, 1.6, 'I');
  shadedEllipse(m, 38, 20, 5, 5, 'H', 'I', '1');
  ellipseRing(m, 38, 20, 5.4, 5.4, 'Z', 0.9, 1.06);
  // Compound eye and mandible.
  ellipseFill(m, 39, 19, 2.2, 2.6, 'R');
  set(m, 38, 18, 'W');
  triangle(m, 40, 23, 45, 25, 41, 27, 'Z');
  // Antennae.
  line(m, 38, 15, 42, 7, 'Z');
  line(m, 39, 15, 44, 9, 'Z');
  set(m, 44, 9, 'I');
  set(m, 42, 7, 'I');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 7. Wall of Flesh                                                           */
/* -------------------------------------------------------------------------- */

function buildWallBody(): PixelSpriteGrid {
  const m = blank(42, 64);
  const cx = 21;
  // Irregular fleshy column made from overlapping lumps.
  for (let y = 3; y < 62; y += 5) {
    const wobble = Math.round(Math.sin(y * 0.42) * 3);
    ellipseFill(m, cx + wobble, y, 11, 6, 'F');
  }
  for (let y = 4; y < 61; y += 1) {
    const left = cx - 11 + Math.round(Math.sin(y * 0.3) * 3);
    const right = cx + 11 + Math.round(Math.sin(y * 0.27 + 1.6) * 3);
    line(m, left, y, right, y, 'F');
  }
  // Lit center and dark rims.
  rect(m, 6, 2, 4, 60, 'D');
  rect(m, 32, 2, 4, 60, 'D');
  rect(m, 12, 3, 6, 58, 'P');
  rect(m, 24, 3, 4, 58, 'D');
  // Veins, sinew bands and pulsing lumps.
  for (let i = 0; i < 8; i += 1) {
    wavyLine(m, 8 + i * 3, 4, 60, 2.2, i * 1.2, i % 2 === 0 ? 'A' : 'D');
  }
  for (let y = 8; y < 60; y += 9) {
    hline(m, 10, y, 22, 'D');
    hline(m, 10, y + 1, 20, 'P');
  }
  for (let y = 11; y < 58; y += 13) {
    ellipseFill(m, 12, y, 2.4, 1.6, 'P');
    ellipseFill(m, 30, y + 4, 2.4, 1.6, 'A');
  }
  return toGrid(m);
}

function buildWallEye(): PixelSpriteGrid {
  const m = blank(34, 28);
  const cx = 17;
  const cy = 14;
  ellipseFill(m, cx, cy, 14, 11, 'A');
  shadedEllipse(m, cx, cy, 13, 10, 'E', 'W', 'T');
  ellipseRing(m, cx, cy, 13.5, 10.5, 'D', 0.88, 1.06);
  for (let i = 0; i < 6; i += 1) {
    const a = i * 1.05;
    line(m, cx, cy, Math.round(cx + Math.cos(a) * 11), Math.round(cy + Math.sin(a) * 8), 'F');
  }
  ellipseFill(m, cx, cy, 6.5, 6.5, 'A');
  ellipseFill(m, cx, cy, 4.4, 4.4, 'C');
  ellipseFill(m, cx, cy, 2, 4.6, 'Z');
  set(m, cx - 2, cy - 3, 'W');
  return toGrid(m);
}

function buildWallMouth(): PixelSpriteGrid {
  const m = blank(42, 30);
  const cx = 21;
  const cy = 15;
  ellipseFill(m, cx, cy, 18, 12, 'D');
  ellipseFill(m, cx, cy + 1, 15, 9, 'Z');
  ellipseFill(m, cx, cy + 4, 10, 4, 'A');
  ellipseRing(m, cx, cy, 18, 12, 'F', 0.86, 1.06);
  // Two rows of uneven fangs.
  for (let i = 0; i < 8; i += 1) {
    const tx = 6 + i * 4;
    triangle(m, tx, cy - 10, tx + 4, cy - 10, tx + 2, cy - 3 - (i % 2), 'W');
    triangle(m, tx, cy + 9, tx + 4, cy + 9, tx + 2, cy + 3 + (i % 2), 'W');
    set(m, tx + 2, cy - 2, 'P');
  }
  // Tongue / inner pulse.
  ellipseFill(m, cx, cy + 2, 5, 2, 'R');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 8. The Twins                                                               */
/* -------------------------------------------------------------------------- */

function buildTwinEye(retinazer: boolean, phase: 1 | 2): PixelSpriteGrid {
  const m = blank(38, 36);
  const cx = 17;
  const cy = 17;
  const accent = retinazer ? 'R' : 'J';

  // Mechanical trailing cables.
  for (const dy of [-8, 0, 8]) {
    line(m, 7, cy + dy, 1, cy + dy + (dy === 0 ? 4 : 0), 'O');
    set(m, 1, cy + dy + (dy === 0 ? 4 : 0), 'M');
  }

  shadedEllipse(m, cx, cy, 13, 13, 'M', 'N', 'O');
  ellipseRing(m, cx, cy, 13.4, 13.4, 'Z', 0.9, 1.06);
  ellipseRing(m, cx, cy, 9.5, 9.5, 'O', 0.86, 1.02);
  // Rivets.
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ellipseFill(m, cx + Math.cos(a) * 11, cy + Math.sin(a) * 11, 1, 1, 'N');
  }

  if (phase === 1) {
    ellipseFill(m, cx + 3, cy, 6, 6, accent);
    ellipseRing(m, cx + 3, cy, 6, 6, 'D', 0.78, 1.02);
    ellipseFill(m, cx + 3, cy, 2.6, 2.6, 'Z');
    set(m, cx + 2, cy - 2, 'W');
  } else if (retinazer) {
    // Laser cannon muzzle replaces the iris.
    rect(m, cx + 5, cy - 5, 12, 10, 'O');
    rect(m, cx + 7, cy - 3, 10, 6, 'M');
    rect(m, cx + 15, cy - 3, 4, 6, 'Z');
    ellipseFill(m, cx + 18, cy, 2.6, 3, 'R');
    ellipseFill(m, cx + 18, cy, 1.4, 1.8, 'C');
    set(m, cx + 16, cy - 3, 'P');
  } else {
    // Cursed green fanged maw.
    triangle(m, cx, cy, cx + 17, cy - 9, cx + 17, cy + 9, 'Z');
    ellipseFill(m, cx + 7, cy, 4, 4, 'J');
    for (let i = 0; i < 5; i += 1) {
      triangle(m, cx + 10, cy - 8 + i * 4, cx + 14, cy - 8 + i * 4, cx + 15, cy - 4 + i * 4, 'W');
    }
    set(m, cx + 6, cy, 'C');
  }

  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 9. The Destroyer                                                           */
/* -------------------------------------------------------------------------- */

function buildDestroyerHead(): PixelSpriteGrid {
  const m = blank(38, 38);
  const cx = 19;
  const cy = 19;
  shadedEllipse(m, cx, cy, 15, 14, 'M', 'N', 'O');
  ellipseRing(m, cx, cy, 15.4, 14.4, 'Z', 0.9, 1.06);
  ellipseRing(m, cx, cy, 10, 9, 'O', 0.82, 1.02);
  // Armored brow and rivets.
  rect(m, 8, 7, 22, 4, 'O');
  hline(m, 9, 7, 20, 'N');
  for (let i = 0; i < 4; i += 1) {
    ellipseFill(m, 10 + i * 6, 26, 1.2, 1.2, 'N');
  }
  // Serrated mandibles.
  triangle(m, 26, 5, 37, 0, 32, 13, 'N');
  triangle(m, 26, 33, 37, 38, 32, 25, 'N');
  triangle(m, 29, 6, 35, 3, 30, 11, 'W');
  // Crimson optics.
  ellipseFill(m, 15, 15, 3.4, 3.4, 'Z');
  ellipseFill(m, 15, 15, 2.2, 2.2, 'C');
  ellipseFill(m, 26, 15, 3.4, 3.4, 'Z');
  ellipseFill(m, 26, 15, 2.2, 2.2, 'C');
  set(m, 14, 14, 'W');
  set(m, 25, 14, 'W');
  // Jaw / core glow.
  ellipseFill(m, 20, 26, 6, 3, 'Z');
  ellipseFill(m, 20, 26, 3.4, 1.8, 'R');
  set(m, 20, 26, 'C');
  return toGrid(m);
}

function buildDestroyerBody(): PixelSpriteGrid {
  const m = blank(36, 36);
  const cx = 18;
  const cy = 18;
  shadedEllipse(m, cx, cy, 14, 13, 'M', 'N', 'O');
  ellipseRing(m, cx, cy, 14.4, 13.4, 'Z', 0.9, 1.06);
  ellipseRing(m, cx, cy, 9, 8, 'O', 0.8, 1.02);
  ellipseFill(m, cx, cy, 5, 4.4, 'Z');
  ellipseFill(m, cx, cy, 3, 2.6, 'R');
  ellipseFill(m, cx, cy, 1.4, 1.4, 'C');
  // Side armor fins.
  triangle(m, 5, 5, 0, 0, 8, 0, 'O');
  triangle(m, 31, 31, 36, 36, 28, 36, 'O');
  for (let i = 0; i < 4; i += 1) {
    ellipseFill(m, 8 + i * 6, 28, 1, 1, 'N');
  }
  return toGrid(m);
}

function buildDestroyerTail(): PixelSpriteGrid {
  const m = blank(38, 34);
  ellipseFill(m, 20, 17, 14, 10, 'M');
  ellipseRing(m, 20, 17, 14, 10, 'O', 0.82, 1.04);
  ellipseFill(m, 17, 13, 5, 2.4, 'N');
  ellipseFill(m, 20, 17, 4, 3, 'Z');
  ellipseFill(m, 20, 17, 2, 1.6, 'C');
  triangle(m, 8, 8, 0, 17, 8, 26, 'O');
  triangle(m, 4, 12, 0, 17, 4, 22, 'C');
  return toGrid(m);
}

function buildDestroyerProbe(): PixelSpriteGrid {
  const m = blank(28, 28);
  const cx = 14;
  const cy = 14;
  for (const side of [-1, 1] as const) {
    triangle(m, cx - 4, cy + side * 3, cx - 12, cy + side * 10, cx - 8, cy + side * 2, 'O');
  }
  shadedEllipse(m, cx, cy, 9, 9, 'M', 'N', 'O');
  ellipseRing(m, cx, cy, 9.4, 9.4, 'Z', 0.9, 1.06);
  ellipseFill(m, cx + 2, cy, 4.4, 4.4, 'Z');
  ellipseFill(m, cx + 2, cy, 3, 3, 'C');
  ellipseFill(m, cx + 2, cy, 1.4, 1.4, 'W');
  set(m, cx + 1, cy - 1, 'P');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 10. Skeletron Prime                                                        */
/* -------------------------------------------------------------------------- */

function buildPrimeHead(): PixelSpriteGrid {
  const m = blank(42, 42);
  const cx = 21;
  const cy = 17;
  shadedEllipse(m, cx, cy, 16, 14, 'M', 'N', 'O');
  ellipseRing(m, cx, cy, 16.4, 14.4, 'Z', 0.92, 1.06);
  // Forehead plate seams and rivets.
  vline(m, cx, 4, 14, 'O');
  hline(m, 8, 10, 26, 'O');
  for (const [rx, ry] of [
    [10, 8],
    [32, 8],
    [8, 20],
    [34, 20],
  ] as const) {
    ellipseFill(m, rx, ry, 1.2, 1.2, 'N');
  }
  // Twin crimson cybernetic sensors.
  for (const ex of [14, 28]) {
    ellipseFill(m, ex, 16, 5, 4.4, 'Z');
    ellipseRing(m, ex, 16, 5.2, 4.6, 'O', 0.86, 1.04);
    ellipseFill(m, ex, 16, 2.8, 2.8, 'R');
    ellipseFill(m, ex, 16, 1.4, 1.4, 'C');
    set(m, ex - 1, 15, 'P');
  }
  // Vent and articulated metal jaw.
  triangle(m, cx, 21, cx - 2.6, 26, cx + 2.6, 26, 'Z');
  rect(m, 9, 28, 24, 8, 'M');
  hline(m, 9, 28, 24, 'N');
  hline(m, 9, 35, 24, 'O');
  for (let i = 0; i < 7; i += 1) {
    vline(m, 11 + i * 3, 29, 6, i % 2 === 0 ? 'W' : 'O');
  }
  for (let i = 0; i < 5; i += 1) {
    triangle(m, 12 + i * 4, 36, 15 + i * 4, 36, 13 + i * 4, 39, 'W');
  }
  return toGrid(m);
}

function buildPrimeLimb(kind: 'saw' | 'vice' | 'laser' | 'cannon'): PixelSpriteGrid {
  const m = blank(34, 34);
  const cx = 17;
  const cy = 17;

  if (kind === 'saw') {
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      triangle(
        m,
        Math.round(cx + Math.cos(a) * 9),
        Math.round(cy + Math.sin(a) * 9),
        Math.round(cx + Math.cos(a + 0.2) * 16),
        Math.round(cy + Math.sin(a + 0.2) * 16),
        Math.round(cx + Math.cos(a + 0.44) * 9),
        Math.round(cy + Math.sin(a + 0.44) * 9),
        'N',
      );
    }
    ellipseFill(m, cx, cy, 10, 10, 'M');
    ellipseRing(m, cx, cy, 10.4, 10.4, 'Z', 0.9, 1.06);
    ellipseFill(m, cx, cy, 4.4, 4.4, 'O');
    ellipseFill(m, cx, cy, 2, 2, 'R');
    set(m, cx - 4, cy - 5, 'W');
  } else if (kind === 'vice') {
    for (const dir of [-1, 1] as const) {
      triangle(m, cx - 12, cy + dir * 2, cx + 15, cy + dir * 12, cx + 11, cy + dir * 3, 'N');
      triangle(m, cx - 10, cy + dir * 3, cx + 8, cy + dir * 8, cx + 5, cy + dir * 3, 'O');
    }
    ellipseFill(m, cx - 8, cy, 5, 6, 'M');
    ellipseRing(m, cx - 8, cy, 5.4, 6.4, 'Z', 0.9, 1.06);
    ellipseFill(m, cx - 8, cy, 2, 2, 'R');
  } else if (kind === 'laser') {
    rect(m, 3, cy - 6, 24, 12, 'M');
    rect(m, 3, cy - 6, 24, 2, 'N');
    rect(m, 3, cy + 4, 24, 2, 'O');
    rect(m, 26, cy - 4, 7, 8, 'O');
    ellipseFill(m, 32, cy, 2.6, 3.4, 'R');
    ellipseFill(m, 32, cy, 1.2, 1.8, 'C');
    for (let i = 0; i < 3; i += 1) {
      rect(m, 8 + i * 5, cy - 2, 2, 4, 'R');
    }
  } else {
    rect(m, 2, cy - 8, 20, 16, 'O');
    rect(m, 4, cy - 6, 16, 12, 'M');
    hline(m, 4, cy - 6, 16, 'N');
    rect(m, 21, cy - 5, 10, 10, 'M');
    rect(m, 28, cy - 4, 4, 8, 'Z');
    ellipseFill(m, 31, cy, 2, 3.4, 'C');
    rect(m, 8, cy - 8, 2, 16, 'N');
  }

  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 11. Plantera                                                               */
/* -------------------------------------------------------------------------- */

function buildPlantera(variant: 'phase1' | 'phase2' | 'enraged'): PixelSpriteGrid {
  const m = blank(44, 44);
  const cx = 22;
  const cy = 22;
  const petal = variant === 'enraged' ? 'R' : 'V';
  const petalLight = variant === 'enraged' ? 'P' : 'U';

  // Emerald sepals splayed behind the bloom.
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    triangle(
      m,
      Math.round(cx + Math.cos(a) * 6),
      Math.round(cy + Math.sin(a) * 6),
      Math.round(cx + Math.cos(a) * 20),
      Math.round(cy + Math.sin(a) * 20),
      Math.round(cx + Math.cos(a + 0.42) * 15),
      Math.round(cy + Math.sin(a + 0.42) * 15),
      'J',
    );
  }

  if (variant === 'phase1') {
    // Closed layered bud.
    ellipseFill(m, cx, cy, 16, 16, petal);
    ellipseRing(m, cx, cy, 16, 16, 'D', 0.84, 1.04);
    ellipseFill(m, cx - 2, cy - 2, 12, 12, petalLight);
    ellipseFill(m, cx + 1, cy + 1, 8.4, 8.4, petal);
    // Petal seams.
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      line(m, cx, cy, Math.round(cx + Math.cos(a) * 15), Math.round(cy + Math.sin(a) * 15), 'D');
    }
    ellipseFill(m, cx + 2, cy - 1, 4.4, 4.4, 'C');
    ellipseFill(m, cx + 2, cy - 1, 2.2, 2.2, 'Y');
    set(m, cx, cy - 2, 'I');
  } else {
    // Open fanged flower maw.
    ellipseFill(m, cx, cy, 17, 16, petal);
    ellipseRing(m, cx, cy, 17, 16, 'D', 0.9, 1.06);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ellipseFill(
        m,
        cx + Math.cos(a) * 11,
        cy + Math.sin(a) * 11,
        6,
        5,
        i % 2 === 0 ? petalLight : petal,
      );
    }
    ellipseFill(m, cx, cy, 12, 11, 'Z');
    ellipseRing(m, cx, cy, 12, 11, 'F', 0.82, 1.04);
    ellipseFill(m, cx, cy + 2, 7, 4, 'A');
    ellipseFill(m, cx, cy + 3, 3.4, 2, 'R');
    // Ring of fangs.
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      const bx = cx + Math.cos(a) * 10;
      const by = cy + Math.sin(a) * 10;
      const tx = cx + Math.cos(a) * 5;
      const ty = cy + Math.sin(a) * 5;
      triangle(m, bx - 1.5, by, bx + 1.5, by, tx, ty, 'W');
    }
    // Predator eyes.
    ellipseFill(m, cx - 6, cy - 5, 2.2, 2.2, 'J');
    ellipseFill(m, cx + 6, cy - 5, 2.2, 2.2, 'J');
    set(m, cx - 6, cy - 5, 'Z');
    set(m, cx + 6, cy - 5, 'Z');
    if (variant === 'enraged') {
      ellipseRing(m, cx, cy, 20, 19, 'Y', 0.96, 1.04);
    }
  }

  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 12. Golem                                                                  */
/* -------------------------------------------------------------------------- */

function buildGolemHead(): PixelSpriteGrid {
  const m = blank(38, 36);
  const cx = 19;
  const cy = 17;
  // Blocky stone skull.
  ellipseFill(m, cx, cy, 16, 13, '1');
  rect(m, 5, 13, 28, 12, '1');
  ellipseRing(m, cx, cy, 16.4, 13.4, 'Z', 0.9, 1.06);
  // Stone plates and cracks.
  hline(m, 8, 9, 22, 'H');
  hline(m, 8, 25, 22, 'D');
  line(m, 8, 12, 13, 18, 'D');
  line(m, 30, 10, 26, 16, 'D');
  line(m, 14, 24, 20, 20, 'D');
  // Glowing rune eyes.
  ellipseFill(m, 13, 16, 4.4, 4, 'Z');
  ellipseFill(m, 25, 16, 4.4, 4, 'Z');
  ellipseFill(m, 13, 16, 2.6, 2.4, '5');
  ellipseFill(m, 25, 16, 2.6, 2.4, '5');
  ellipseFill(m, 13, 16, 1.1, 1.1, 'I');
  ellipseFill(m, 25, 16, 1.1, 1.1, 'I');
  // Mouth grille.
  rect(m, 12, 24, 14, 5, 'Z');
  for (let i = 0; i < 5; i += 1) {
    vline(m, 13 + i * 3, 25, 3, 'H');
  }
  // Sun-stone crest.
  triangle(m, cx - 5, 5, cx, 0, cx + 5, 5, 'H');
  set(m, cx, 2, 'I');
  return toGrid(m);
}

function buildGolemBody(): PixelSpriteGrid {
  const m = blank(42, 46);
  const cx = 21;
  // Massive stone torso.
  ellipseFill(m, cx, 22, 17, 19, '2');
  rect(m, 5, 10, 32, 26, '2');
  ellipseRing(m, cx, 22, 18, 19.5, 'Z', 0.92, 1.05);
  // Chest plates and carved ribs.
  rect(m, 9, 8, 24, 5, 'H');
  for (let i = 0; i < 4; i += 1) {
    hline(m, 10, 15 + i * 5, 22, 'D');
    hline(m, 11, 16 + i * 5, 20, '1');
  }
  // Glowing sun core.
  ellipseFill(m, cx, 24, 7, 8, 'Z');
  ellipseRing(m, cx, 24, 7.4, 8.4, 'H', 0.84, 1.06);
  ellipseFill(m, cx, 24, 4.2, 5, '5');
  ellipseFill(m, cx, 24, 2, 2.6, 'I');
  set(m, cx - 1, 22, 'W');
  // Shoulder / arm sockets.
  ellipseFill(m, 6, 16, 5, 6, '3');
  ellipseFill(m, 36, 16, 5, 6, '3');
  return toGrid(m);
}

function buildGolemFist(): PixelSpriteGrid {
  const m = blank(30, 30);
  const cx = 14;
  const cy = 15;
  rect(m, 3, 8, 22, 16, '1');
  ellipseFill(m, cx, cy, 12, 10, '1');
  ellipseRing(m, cx, cy, 12.4, 10.4, 'Z', 0.9, 1.06);
  // Blocky knuckles.
  for (let i = 0; i < 4; i += 1) {
    ellipseFill(m, 8 + i * 5, 9, 2.4, 2.4, '2');
    ellipseFill(m, 8 + i * 5, 9, 1.2, 1.2, 'H');
  }
  hline(m, 5, 17, 18, 'D');
  hline(m, 6, 18, 16, '4');
  ellipseFill(m, cx, cy + 3, 4, 3, 'Z');
  ellipseFill(m, cx, cy + 3, 2, 1.4, '5');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 13. Queen Slime                                                            */
/* -------------------------------------------------------------------------- */

function buildQueenSlime(wingFrame: 0 | 1): PixelSpriteGrid {
  const m = blank(46, 42);
  const cx = 23;
  const flap = wingFrame === 0 ? -2 : 4;
  // Iridescent crystal wings.
  for (const side of [-1, 1] as const) {
    const wx = cx + side * 12;
    ellipseFill(m, wx, 10 + flap, 8, 5, 'U');
    ellipseRing(m, wx, 10 + flap, 8, 5, 'G', 0.72, 1.06);
    line(m, cx, 13, wx + side * 7, 7 + flap, 'Q');
    line(m, cx, 14, wx + side * 6, 12 + flap, 'q');
    ellipseFill(m, wx + side * 2, 9 + flap, 2.2, 1.4, 'W');
  }
  // Crystal jelly body.
  ellipseFill(m, cx, 27, 18, 14, 'B');
  ellipseRing(m, cx, 27, 18, 14, 'D', 0.84, 1.04);
  ellipseFill(m, cx - 6, 20, 6, 3.4, 'U');
  ellipseFill(m, cx + 8, 22, 3, 2, 'G');
  // Suspended diamond crystal core.
  triangle(m, cx, 19, cx - 5, 27, cx, 35, 'Q');
  triangle(m, cx, 19, cx + 5, 27, cx, 35, 'q');
  triangle(m, cx, 23, cx - 3, 27, cx, 31, 'W');
  set(m, cx, 27, 'W');
  // Silver-pink crown.
  rect(m, cx - 9, 12, 18, 4, 'M');
  hline(m, cx - 9, 12, 18, 'N');
  triangle(m, cx - 9, 13, cx - 5, 4, cx - 1, 13, 'M');
  triangle(m, cx - 2, 13, cx + 2, 2, cx + 6, 13, 'M');
  triangle(m, cx + 5, 13, cx + 9, 5, cx + 12, 13, 'M');
  ellipseFill(m, cx + 2, 12, 1.8, 2, 'V');
  set(m, cx + 2, 11, 'W');
  set(m, cx - 5, 6, 'N');
  set(m, cx + 9, 7, 'N');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 14. Duke Fishron                                                           */
/* -------------------------------------------------------------------------- */

function buildDukeFishron(wingFrame: 0 | 1): PixelSpriteGrid {
  const m = blank(46, 40);
  const flap = wingFrame === 0 ? -3 : 4;
  // Two-frame dragon wings.
  for (const side of [-1, 1] as const) {
    const wx = 23 + side * 11;
    triangle(m, 23, 14, wx + side * 9, 3 + flap, wx - side * 2, 18 + flap, 'Q');
    triangle(m, 23, 15, wx + side * 8, 7 + flap, wx, 19 + flap, 'q');
    line(m, 23, 15, wx + side * 7, 5 + flap, 'B');
    line(m, 23, 18, wx + side * 6, 14 + flap, 'B');
    ellipseFill(m, wx + side * 4, 7 + flap, 2.2, 1.4, 'j');
  }
  // Body and dorsal fin.
  shadedEllipse(m, 23, 26, 15, 10, '6', 'Q', '7');
  triangle(m, 16, 17, 21, 6, 27, 17, 'Q');
  triangle(m, 18, 16, 21, 9, 25, 16, '6');
  for (let i = 0; i < 4; i += 1) {
    line(m, 19 + i * 2, 9 + (i % 2), 19 + i * 2, 15, '7');
  }
  // Head, pig snout and tusks.
  shadedEllipse(m, 34, 23, 8, 8, '6', 'Q', '7');
  ellipseFill(m, 40, 25, 4.4, 3.4, 'U');
  set(m, 40, 24, 'P');
  set(m, 43, 25, 'P');
  triangle(m, 35, 29, 40, 34, 31, 33, 'W');
  triangle(m, 30, 31, 25, 35, 28, 28, 'W');
  // Yellow eye.
  ellipseFill(m, 36, 20, 2.8, 2.8, 'Y');
  ellipseFill(m, 36, 20, 1.2, 2.2, 'Z');
  set(m, 35, 19, 'W');
  // Gill slits and scales.
  for (let i = 0; i < 3; i += 1) {
    line(m, 30 + i * 2, 26, 29 + i * 2, 30, '7');
  }
  ellipseFill(m, 16, 27, 2, 1.4, 'Q');
  // Tail fin.
  triangle(m, 8, 22, 0, 19, 5, 27, 'Q');
  triangle(m, 8, 28, 0, 33, 5, 26, 'q');
  return toGrid(m);
}

/* --------------------------------------------------------------------------- */
/* 15. Empress of Light                                                        */
/* --------------------------------------------------------------------------- */

function buildEmpressOfLight(wingFrame: 0 | 1): PixelSpriteGrid {
  const m = blank(42, 46);
  const cx = 21;
  const flap = wingFrame === 0 ? -2 : 3;
  // Giant prismatic butterfly wings.
  for (const side of [-1, 1] as const) {
    const wx = cx + side * 13;
    ellipseFill(m, wx, 16 + flap, 10, 12, 'U');
    ellipseRing(m, wx, 16 + flap, 10, 12, 'C', 0.86, 1.04);
    ellipseFill(m, wx + side * 2, 24 + flap, 7, 7, 'V');
    ellipseFill(m, wx + side * 3, 13 + flap, 5.4, 7, 'Q');
    ellipseFill(m, wx + side * 4, 15 + flap, 2.6, 4, 'W');
    line(m, cx, 19, wx + side * 6, 8 + flap, 'G');
    line(m, cx, 22, wx + side * 6, 26 + flap, 'G');
    set(m, wx + side * 7, 12 + flap, 'Y');
    set(m, wx - side * 3, 25 + flap, 'q');
  }
  // Radiant humanoid silhouette / gown.
  ellipseFill(m, cx, 31, 8, 11, 'E');
  ellipseRing(m, cx, 31, 8.4, 11.4, 'Q', 0.88, 1.04);
  ellipseFill(m, cx, 22, 7, 7, 'U');
  ellipseFill(m, cx, 20, 4.4, 4.4, 'P');
  // Face and hair.
  set(m, cx - 2, 20, 'Q');
  set(m, cx + 2, 20, 'Q');
  ellipseFill(m, cx, 18, 4.8, 3.4, 'Y');
  // Golden crown.
  rect(m, cx - 6, 12, 12, 3, 'H');
  hline(m, cx - 6, 12, 12, 'I');
  triangle(m, cx - 6, 13, cx - 3, 7, cx - 1, 13, 'H');
  triangle(m, cx - 1, 13, cx + 2, 4, cx + 5, 13, 'H');
  triangle(m, cx + 4, 13, cx + 6, 8, cx + 7, 13, 'H');
  ellipseFill(m, cx + 2, 11, 1.4, 1.6, 'V');
  // Arms and glowing hands.
  line(m, cx - 5, 24, cx - 10, 30, 'U');
  line(m, cx + 5, 24, cx + 10, 30, 'U');
  ellipseFill(m, cx - 11, 31, 2, 2, 'Y');
  ellipseFill(m, cx + 11, 31, 2, 2, 'Y');
  // Skirt highlights.
  for (let i = 0; i < 4; i += 1) {
    line(m, cx - 4 + i * 3, 33, cx - 5 + i * 3, 41, i % 2 === 0 ? 'Q' : 'q');
  }
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* 16. Moon Lord                                                              */
/* -------------------------------------------------------------------------- */

function buildMoonLordHead(): PixelSpriteGrid {
  const m = blank(48, 48);
  const cx = 24;
  const cy = 20;
  // Coronal crests.
  for (const side of [-1, 1] as const) {
    triangle(m, cx + side * 8, 14, cx + side * 20, 2, cx + side * 16, 20, 'Q');
    triangle(m, cx + side * 9, 16, cx + side * 17, 7, cx + side * 14, 18, 'q');
  }
  // Cranium.
  shadedEllipse(m, cx, cy, 16, 14, '6', 'Q', '7');
  rect(m, 12, 16, 24, 15, '6');
  ellipseRing(m, cx, cy, 17, 15.4, 'Z', 0.92, 1.05);
  // Brow ridges.
  line(m, 10, 13, 20, 10, 'q');
  line(m, 38, 13, 28, 10, 'q');
  // Forehead True Eye.
  ellipseFill(m, cx, 19, 7.4, 7.4, 'Z');
  ellipseFill(m, cx, 19, 6, 6, 'q');
  ellipseFill(m, cx, 19, 4.4, 4.4, 'Q');
  ellipseFill(m, cx, 19, 1.8, 4.4, 'Z');
  set(m, cx - 2, 17, 'W');
  // Four temple mini-eyes.
  for (const [ex, ey] of [
    [13, 24],
    [35, 24],
    [16, 30],
    [32, 30],
  ] as const) {
    ellipseFill(m, ex, ey, 2.2, 2.2, 'Q');
    set(m, ex, ey, 'Z');
    set(m, ex - 1, ey - 1, 'W');
  }
  // Tentacled lower jaw.
  rect(m, 15, 29, 18, 6, '7');
  hline(m, 15, 29, 18, 'q');
  for (let i = 0; i < 6; i += 1) {
    const tx = 14 + i * 4;
    wavyLine(m, tx, 33, 44, 2.2, i * 0.9, i % 2 === 0 ? 'Q' : '6', 'q');
    set(m, tx + 1, 36, 'W');
  }
  // Teeth.
  for (let i = 0; i < 6; i += 1) {
    triangle(m, 16 + i * 3, 29, 19 + i * 3, 29, 17 + i * 3, 33, 'W');
  }
  return toGrid(m);
}

function buildMoonLordTorso(): PixelSpriteGrid {
  const m = blank(46, 48);
  const cx = 23;
  // Astral ribcage.
  ellipseFill(m, cx, 24, 18, 20, '7');
  ellipseRing(m, cx, 24, 18.4, 20.4, 'Z', 0.9, 1.04);
  // Ribs.
  for (let i = 0; i < 5; i += 1) {
    ellipseRing(m, cx, 17 + i * 5, 16 - i * 1.4, 7, i % 2 === 0 ? 'Q' : '6', 0.74, 0.9);
  }
  // Spine.
  vline(m, cx, 5, 38, 'q');
  for (let i = 0; i < 8; i += 1) {
    ellipseFill(m, cx, 9 + i * 4, 1.6, 1.6, 'Z');
  }
  // Exposed heart core.
  ellipseFill(m, cx, 27, 8, 8, 'Z');
  ellipseRing(m, cx, 27, 8.2, 8.2, 'Q', 0.86, 1.04);
  ellipseFill(m, cx - 2, 27, 4, 5, 'C');
  ellipseFill(m, cx + 2, 27, 4, 5, 'C');
  ellipseFill(m, cx, 28, 3, 4, 'V');
  set(m, cx - 1, 25, 'W');
  // Astral motes.
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ellipseFill(m, cx + Math.cos(a) * 14, 24 + Math.sin(a) * 17, 1, 1, 'q');
  }
  return toGrid(m);
}

function buildMoonLordHand(): PixelSpriteGrid {
  const m = blank(38, 38);
  const cx = 15;
  const cy = 19;
  // Giant palm.
  shadedEllipse(m, cx, cy, 11, 12, '6', 'Q', '7');
  ellipseRing(m, cx, cy, 11.4, 12.4, 'Z', 0.9, 1.04);
  // Claw fingers.
  for (let i = 0; i < 4; i += 1) {
    const y = 9 + i * 5;
    triangle(m, 23, y - 2, 37, y - 5, 25, y + 4, 'Q');
    triangle(m, 25, y - 1, 34, y - 3, 26, y + 2, '6');
  }
  triangle(m, 19, 28, 28, 37, 15, 34, 'q');
  // Palm True Eye.
  ellipseFill(m, cx, cy, 6, 6, 'Z');
  ellipseFill(m, cx, cy, 4.6, 4.6, 'q');
  ellipseFill(m, cx, cy, 3, 3, 'Q');
  ellipseFill(m, cx, cy, 1.4, 3.2, 'Z');
  set(m, cx - 2, cy - 2, 'W');
  // Wrist rings.
  ellipseRing(m, cx - 9, cy, 3.4, 7, 'Q', 0.7, 1.04);
  return toGrid(m);
}

function buildMoonLordTrueEye(): PixelSpriteGrid {
  const m = blank(32, 32);
  const cx = 16;
  const cy = 16;
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    wavyLine(m, cx + Math.cos(a) * 10, cy + Math.sin(a) * 10, 29, 2.2, a, 'Q', 'q');
  }
  ellipseFill(m, cx, cy, 11, 11, 'Z');
  ellipseFill(m, cx, cy, 10, 10, 'q');
  ellipseRing(m, cx, cy, 10.4, 10.4, 'Q', 0.88, 1.04);
  ellipseFill(m, cx, cy, 6.4, 6.4, 'Q');
  ellipseFill(m, cx, cy, 4.4, 4.4, '6');
  ellipseFill(m, cx, cy, 1.8, 4.4, 'Z');
  set(m, cx - 2, cy - 3, 'W');
  set(m, cx + 3, cy + 2, 'q');
  return toGrid(m);
}

/* -------------------------------------------------------------------------- */
/* Registry                                                                   */
/* -------------------------------------------------------------------------- */

function makeProfile(
  id: BossPixelId,
  label: string,
  variants: Readonly<Record<string, PixelSpriteGrid>>,
  palette: PixelPalette,
  frameDurationMs = 180,
): BossPixelProfile {
  const keys = Object.keys(variants);
  const defaultVariant = keys[0] ?? '';
  return { id, label, variants, defaultVariant, palette, frameDurationMs };
}

export const BOSS_PIXEL_PROFILES: Readonly<Record<BossPixelId, BossPixelProfile>> = {
  eye_of_cthulhu: makeProfile(
    'eye_of_cthulhu',
    '克苏鲁之眼',
    { phase1: buildEyeOfCthulhu(1), phase2: buildEyeOfCthulhu(2) },
    bossPalette({
      E: '#f8fafc',
      W: '#ffffff',
      T: '#cbd5e1',
      D: '#3f0a0a',
      A: '#b91c1c',
      F: '#7f1d1d',
      Y: '#fbbf24',
      C: '#ef4444',
      K: '#050303',
      Z: '#020101',
    }),
  ),
  king_slime: makeProfile(
    'king_slime',
    '史莱姆王',
    { default: buildKingSlime() },
    bossPalette({
      B: '#38bdf8',
      L: '#e0f2fe',
      D: '#075985',
      A: '#dc2626',
      R: '#ef4444',
      H: '#facc15',
      I: '#fef9c3',
      C: '#f472b6',
      Q: '#67e8f9',
      Z: '#0b1220',
      W: '#ffffff',
      G: '#bae6fd',
    }),
  ),
  eater_of_worlds: makeProfile(
    'eater_of_worlds',
    '世界吞噬怪',
    { head: buildEaterHead(), body: buildEaterBody(), tail: buildEaterTail() },
    bossPalette({
      B: '#7e22ce',
      L: '#e9d5ff',
      D: '#3b0764',
      A: '#a855f7',
      J: '#4ade80',
      j: '#dcfce7',
      N: '#e2e8f0',
      W: '#f8fafc',
      Z: '#1e1b4b',
      R: '#f472b6',
      F: '#581c87',
    }),
  ),
  brain_of_cthulhu: makeProfile(
    'brain_of_cthulhu',
    '克苏鲁之脑',
    {
      phase1: buildBrain(1),
      phase2: buildBrain(2),
      creeper: buildCreeper(),
    },
    bossPalette({
      A: '#be123c',
      V: '#fb7185',
      F: '#7f1d1d',
      D: '#450a0a',
      B: '#f43f5e',
      E: '#fecaca',
      R: '#dc2626',
      P: '#fda4af',
      U: '#ffe4e6',
      S: '#f1f5f9',
      C: '#f87171',
      Z: '#1a0508',
      W: '#ffffff',
    }),
  ),
  skeletron: makeProfile(
    'skeletron',
    '骷髅王',
    { skull: buildSkeletronSkull(), hand: buildSkeletronHand() },
    bossPalette({
      S: '#e7e5e4',
      W: '#fafaf9',
      T: '#a8a29e',
      D: '#57534e',
      Z: '#1c1917',
      R: '#dc2626',
      C: '#ef4444',
      P: '#fecaca',
    }),
    170,
  ),
  queen_bee: makeProfile(
    'queen_bee',
    '蜂后',
    { wing_a: buildQueenBee(0), wing_b: buildQueenBee(1) },
    bossPalette({
      H: '#f59e0b',
      I: '#fef08a',
      D: '#451a03',
      Z: '#1c1917',
      R: '#dc2626',
      U: '#e0f2fe',
      G: '#fef3c7',
      Q: '#fbbf24',
      q: '#fde68a',
      W: '#ffffff',
    }),
    120,
  ),
  wall_of_flesh: makeProfile(
    'wall_of_flesh',
    '血肉墙',
    { body: buildWallBody(), eye: buildWallEye(), mouth: buildWallMouth() },
    bossPalette({
      F: '#9f1424',
      P: '#f87171',
      D: '#450a0a',
      A: '#7f1d1d',
      E: '#fff7f5',
      W: '#ffffff',
      T: '#a94a44',
      C: '#f97316',
      R: '#dc2626',
      Z: '#0a0103',
    }),
  ),
  twins: makeProfile(
    'twins',
    '双子魔眼',
    {
      retinazer_p1: buildTwinEye(true, 1),
      retinazer_p2: buildTwinEye(true, 2),
      spazmatism_p1: buildTwinEye(false, 1),
      spazmatism_p2: buildTwinEye(false, 2),
    },
    bossPalette({
      M: '#cbd5e1',
      N: '#f8fafc',
      O: '#475569',
      Z: '#0f172a',
      R: '#ef4444',
      P: '#fecaca',
      C: '#fca5a5',
      J: '#22c55e',
      j: '#bbf7d0',
      W: '#ffffff',
    }),
  ),
  destroyer: makeProfile(
    'destroyer',
    '毁灭者',
    {
      head: buildDestroyerHead(),
      body: buildDestroyerBody(),
      tail: buildDestroyerTail(),
      probe: buildDestroyerProbe(),
    },
    bossPalette({
      M: '#64748b',
      N: '#e2e8f0',
      O: '#1e293b',
      Z: '#090d16',
      R: '#e11d48',
      C: '#fb7185',
      P: '#ffe4e6',
      W: '#ffffff',
    }),
  ),
  skeletron_prime: makeProfile(
    'skeletron_prime',
    '机械骷髅王',
    {
      head: buildPrimeHead(),
      saw: buildPrimeLimb('saw'),
      vice: buildPrimeLimb('vice'),
      laser: buildPrimeLimb('laser'),
      cannon: buildPrimeLimb('cannon'),
    },
    bossPalette({
      M: '#94a3b8',
      N: '#f1f5f9',
      O: '#334155',
      Z: '#020617',
      R: '#ef4444',
      C: '#f87171',
      P: '#fecaca',
      W: '#ffffff',
      H: '#f97316',
    }),
  ),
  plantera: makeProfile(
    'plantera',
    '世纪之花',
    {
      phase1: buildPlantera('phase1'),
      phase2: buildPlantera('phase2'),
      enraged: buildPlantera('enraged'),
    },
    bossPalette({
      V: '#db2777',
      U: '#fbcfe8',
      D: '#500724',
      J: '#15803d',
      j: '#4ade80',
      C: '#facc15',
      Y: '#fef9c3',
      I: '#fff7ed',
      F: '#7f1d1d',
      A: '#be123c',
      R: '#dc2626',
      P: '#fca5a5',
      W: '#fefce8',
      Z: '#2a0610',
    }),
  ),
  golem: makeProfile(
    'golem',
    '石巨人',
    { head: buildGolemHead(), body: buildGolemBody(), fist: buildGolemFist() },
    bossPalette({
      H: '#d97706',
      D: '#78350f',
      Z: '#1c1917',
      I: '#fef3c7',
      W: '#ffffff',
    }),
  ),
  queen_slime: makeProfile(
    'queen_slime',
    '史莱姆皇后',
    { wing_a: buildQueenSlime(0), wing_b: buildQueenSlime(1) },
    bossPalette({
      B: '#f472b6',
      U: '#fce7f3',
      D: '#831843',
      G: '#e9d5ff',
      Q: '#c084fc',
      q: '#e9d5ff',
      M: '#e2e8f0',
      N: '#ffffff',
      V: '#ec4899',
      W: '#ffffff',
    }),
    160,
  ),
  duke_fishron: makeProfile(
    'duke_fishron',
    '猪龙鱼公爵',
    { wing_a: buildDukeFishron(0), wing_b: buildDukeFishron(1) },
    bossPalette({
      Q: '#2dd4bf',
      q: '#99f6e4',
      B: '#0f766e',
      U: '#5eead4',
      P: '#fda4af',
      Y: '#facc15',
      Z: '#0f172a',
      W: '#f8fafc',
      j: '#ccfbf1',
    }),
    150,
  ),
  empress_of_light: makeProfile(
    'empress_of_light',
    '光之女皇',
    { wing_a: buildEmpressOfLight(0), wing_b: buildEmpressOfLight(1) },
    bossPalette({
      U: '#fbcfe8',
      V: '#f472b6',
      C: '#f9a8d4',
      Q: '#67e8f9',
      q: '#cffafe',
      G: '#fef3c7',
      H: '#facc15',
      I: '#fef9c3',
      Y: '#fef08a',
      P: '#fecdd3',
      E: '#f8fafc',
      W: '#ffffff',
    }),
    130,
  ),
  moon_lord: makeProfile(
    'moon_lord',
    '月亮领主',
    {
      head: buildMoonLordHead(),
      torso: buildMoonLordTorso(),
      hand: buildMoonLordHand(),
      true_eye: buildMoonLordTrueEye(),
    },
    bossPalette({
      Q: '#2dd4bf',
      q: '#99f6e4',
      C: '#fb7185',
      V: '#f472b6',
      Z: '#020b0f',
      W: '#ffffff',
    }),
    200,
  ),
};

export function getBossPixelSpriteGrid(
  bossId: BossPixelId,
  variant?: string,
): PixelSpriteGrid | null {
  const profile = BOSS_PIXEL_PROFILES[bossId];
  if (!profile) {
    return null;
  }
  const key =
    typeof variant === 'string' && variant.length > 0
      ? variant
      : profile.defaultVariant;
  return profile.variants[key] ?? profile.variants[profile.defaultVariant] ?? null;
}

/**
 * Draws an integer-scaled nearest-neighbour boss sprite centred on `cx, cy`.
 * Rotation and horizontal flipping are applied around the sprite centre. The
 * drawing path is guarded for headless Canvas2D mocks: if transform helpers are
 * absent, the exact same raster fallback is blitted without transforms.
 */
export function drawBossPixelSprite(
  ctx: CanvasRenderingContext2D,
  bossId: BossPixelId,
  variant: string | undefined,
  cx: number,
  cy: number,
  targetW: number,
  targetH: number,
  options: BossPixelDrawOptions = {},
): void {
  const profile = BOSS_PIXEL_PROFILES[bossId];
  if (!profile) {
    return;
  }
  const key =
    typeof variant === 'string' && variant.length > 0
      ? variant
      : profile.defaultVariant;
  const grid = profile.variants[key] ?? profile.variants[profile.defaultVariant];
  if (!grid) {
    return;
  }

  const safeW = Number.isFinite(targetW) ? Math.max(1, targetW) : grid.width;
  const safeH = Number.isFinite(targetH) ? Math.max(1, targetH) : grid.height;
  const scale = Math.max(
    1,
    Math.floor(Math.min(safeW / Math.max(1, grid.width), safeH / Math.max(1, grid.height))),
  );
  const drawW = grid.width * scale;
  const drawH = grid.height * scale;
  const rotation = Number.isFinite(options.rotation ?? 0) ? (options.rotation ?? 0) : 0;
  const flipX = options.flipX === true;
  const hitFlash = options.hitFlash === true;
  const alpha = Number.isFinite(options.alpha ?? 1)
    ? Math.max(0, Math.min(1, options.alpha ?? 1))
    : 1;

  const safeCx = Math.round(Number.isFinite(cx) ? cx : 0);
  const safeCy = Math.round(Number.isFinite(cy) ? cy : 0);

  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;

  const canTransform =
    typeof ctx.translate === 'function' && typeof ctx.rotate === 'function';
  if (canTransform) {
    ctx.translate(safeCx, safeCy);
    if (rotation !== 0) {
      ctx.rotate(rotation);
    }
    if (flipX && typeof ctx.scale === 'function') {
      ctx.scale(-1, 1);
    }
  }

  const originX = canTransform ? -drawW / 2 : safeCx - drawW / 2;
  const originY = canTransform ? -drawH / 2 : safeCy - drawH / 2;
  const canvas = getCachedPixelSprite(
    `boss:${profile.id}:${key}`,
    grid,
    profile.palette,
  );
  if (canvas) {
    // drawPixelSprite applies nearest-neighbour, integer snapping and flash.
    drawPixelSprite(
      ctx,
      canvas,
      originX,
      originY,
      scale,
      false,
      hitFlash,
    );
  } else {
    const buffer = rasterizePixelGrid(grid, profile.palette);
    drawRasterizedPixelBuffer(
      ctx,
      buffer,
      originX,
      originY,
      scale,
      false,
      hitFlash,
    );
  }

  ctx.restore();
  ctx.imageSmoothingEnabled = false;
}
