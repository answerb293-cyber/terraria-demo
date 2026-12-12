/**
 * v2.24.0 — High-frequency 16-bit mob sprite library.
 *
 * Every mob is hand-authored as an integer ASCII pixel matrix and compiled by
 * the same outline/LRU engine as the player and town NPCs. There are no canvas
 * circles, gradients, shadows or smoothing filters in this module: silhouettes
 * are built from hard 1px steps, three-to-four colour ramps and a closed
 * `#141016` outer outline. Unsupported/rare enemies simply return `false` so
 * the existing renderer can keep its original bespoke art.
 */

import type { EnemyEntity } from '../types';
import {
  drawPixelSprite,
  drawRasterizedPixelBuffer,
  getCachedPixelSprite,
  rasterizePixelGrid,
  type PixelPalette,
  type PixelSpriteGrid,
} from './PixelArtSpriteEngine';

type Matrix = string[][];

interface MobColors {
  readonly base: string;
  readonly highlight: string;
  readonly shadow: string;
  readonly core: string;
  readonly accent: string;
  readonly accentLight: string;
  readonly eye: string;
  readonly eyeGlow: string;
  readonly white: string;
  readonly mouth: string;
}

export interface MobPixelSprite {
  readonly id: string;
  readonly label: string;
  readonly frames: readonly PixelSpriteGrid[];
  readonly frameDurationMs: number;
  readonly palette: PixelPalette;
}

function blank(width: number, height: number): Matrix {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => '.'),
  );
}

function set(m: Matrix, x: number, y: number, char: string): void {
  if (y < 0 || y >= m.length) {
    return;
  }
  const row = m[y];
  if (!row || x < 0 || x >= row.length) {
    return;
  }
  row[x] = char;
}

function rect(
  m: Matrix,
  x: number,
  y: number,
  width: number,
  height: number,
  char: string,
): void {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      set(m, px, py, char);
    }
  }
}

function toGrid(m: Matrix): PixelSpriteGrid {
  return {
    width: m[0]?.length ?? 0,
    height: m.length,
    rows: m.map((row) => row.join('')),
  };
}

function mobPalette(colors: MobColors): PixelPalette {
  return {
    B: colors.base,
    L: colors.highlight,
    D: colors.shadow,
    C: colors.core,
    A: colors.accent,
    Y: colors.accentLight,
    K: colors.eye,
    G: colors.eyeGlow,
    W: colors.white,
    X: colors.mouth,
    // Humanoid / sclera aliases used by several hand-painted mob matrices.
    S: colors.base,
    H: colors.highlight,
    R: colors.shadow,
    Q: colors.highlight,
    T: colors.shadow,
    N: colors.shadow,
    P: colors.base,
    U: colors.highlight,
    V: colors.shadow,
    O: colors.shadow,
    I: colors.highlight,
    J: colors.shadow,
    Z: colors.white,
  };
}

function makeMob(
  id: string,
  label: string,
  frames: readonly PixelSpriteGrid[],
  colors: MobColors,
  frameDurationMs: number,
): MobPixelSprite {
  return {
    id,
    label,
    frames,
    frameDurationMs,
    palette: mobPalette(colors),
  };
}

/* -------------------------------------------------------------------------- */
/* Slimes                                                                     */
/* -------------------------------------------------------------------------- */

function drawSlimeBody(m: Matrix, squashed: boolean, colors: MobColors): void {
  const center = 8;
  if (squashed) {
    const radii = [4, 6, 7, 7, 7, 6];
    for (let i = 0; i < radii.length; i += 1) {
      const radius = radii[i] ?? 0;
      const y = 5 + i;
      for (let x = center - radius; x < center + radius; x += 1) {
        set(m, x, y, 'B');
      }
      const highlightX = center - radius + 1;
      if (y < 9) {
        set(m, highlightX, y, 'L');
        set(m, highlightX + 1, y, 'L');
      }
    }
    rect(m, 6, 6, 4, 3, 'C');
    set(m, 5, 5, 'W');
    set(m, 5, 6, 'W');
    set(m, 6, 5, 'L');
    set(m, 10, 5, 'W');
    rect(m, 6, 9, 1, 1, 'K');
    rect(m, 10, 9, 1, 1, 'K');
    rect(m, 5, 10, 7, 1, 'D');
  } else {
    const radii = [2, 4, 5, 6, 7, 7, 7, 7, 6, 5];
    for (let i = 0; i < radii.length; i += 1) {
      const radius = radii[i] ?? 0;
      const y = 1 + i;
      for (let x = center - radius; x < center + radius; x += 1) {
        set(m, x, y, 'B');
      }
      const highlightX = center - radius + 1;
      if (y < 6) {
        set(m, highlightX, y, 'L');
        set(m, highlightX + 1, y, 'L');
      }
      if (y >= 7) {
        set(m, center - radius, y, 'D');
        set(m, center + radius - 1, y, 'D');
      }
    }
    rect(m, 6, 5, 4, 4, 'C');
    rect(m, 5, 4, 1, 2, 'W');
    set(m, 4, 3, 'L');
    set(m, 5, 3, 'W');
    set(m, 6, 3, 'L');
    set(m, 11, 4, 'W');
    set(m, 5, 7, 'K');
    set(m, 10, 7, 'K');
    rect(m, 5, 10, 6, 1, 'D');
  }
  // Jelly glints and a darker jelly base keep the silhouette readable at 1x.
  set(m, center - 4, 8, 'L');
  set(m, center + 3, 8, 'D');
  void colors;
}

function makeSlimeSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  const frame0 = blank(16, 12);
  const frame1 = blank(16, 12);
  drawSlimeBody(frame0, false, colors);
  drawSlimeBody(frame1, true, colors);
  return makeMob(id, label, [toGrid(frame0), toGrid(frame1)], colors, 420);
}

/* -------------------------------------------------------------------------- */
/* Zombies                                                                    */
/* -------------------------------------------------------------------------- */

function buildZombieFrame(stride: number, colors: MobColors): PixelSpriteGrid {
  const m = blank(18, 26);
  // Staggered hair / scalp.
  rect(m, 4, 1, 10, 2, 'R');
  rect(m, 4, 3, 3, 2, 'R');
  rect(m, 11, 3, 3, 2, 'R');
  set(m, 5, 2, 'Q');
  set(m, 9, 1, 'Q');
  // Sickly green face.
  rect(m, 4, 4, 10, 7, 'S');
  rect(m, 4, 4, 10, 1, 'H');
  rect(m, 4, 9, 10, 2, 'D');
  rect(m, 10, 5, 2, 2, 'W');
  rect(m, 11, 5, 1, 2, 'K');
  rect(m, 8, 9, 4, 1, 'K');
  set(m, 9, 9, 'W');
  set(m, 10, 9, 'W');
  // Ragged shirt, rib tears and a hanging hem.
  rect(m, 4, 11, 10, 8, 'B');
  rect(m, 4, 11, 10, 1, 'L');
  rect(m, 4, 15, 10, 1, 'N');
  set(m, 6, 13, 'K');
  set(m, 8, 14, 'K');
  set(m, 12, 16, 'K');
  set(m, 5, 18, 'B');
  set(m, 8, 18, 'B');
  set(m, 12, 18, 'B');
  // Outstretched arms reaching forward (right side) and trailing back.
  rect(m, 12, 12, 5, 3, 'B');
  rect(m, 16, 12, 1, 3, 'S');
  set(m, 16, 12, 'H');
  rect(m, 1, 12, 4, 3, 'N');
  rect(m, 1, 12, 2, 3, 'D');
  // Uneven, shambling legs.
  const frontX = 10 + stride;
  const backX = 5 - stride;
  rect(m, backX, 19, 3, 5, 'V');
  rect(m, backX - 1, 23, 4, 2, 'O');
  set(m, backX - 1, 23, 'I');
  rect(m, frontX, 19, 3, 5, 'P');
  rect(m, frontX - 1, 23, 4, 2, 'O');
  set(m, frontX, 23, 'I');
  // A couple of exposed ribs.
  set(m, 5, 12, 'S');
  set(m, 12, 17, 'S');
  void colors;
  return toGrid(m);
}

function makeZombieSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  const strides = [0, 1, 0, -1];
  return makeMob(
    id,
    label,
    strides.map((stride) => buildZombieFrame(stride, colors)),
    colors,
    160,
  );
}

/* -------------------------------------------------------------------------- */
/* Demon eyes                                                                 */
/* -------------------------------------------------------------------------- */

function buildDemonEyeFrame(phase: number): MobileEyeBuilderResult {
  const m = blank(20, 16);
  const widths = [3, 5, 7, 8, 9, 9, 9, 9, 8, 7, 5];
  for (let i = 0; i < widths.length; i += 1) {
    const half = widths[i] ?? 0;
    const y = 1 + i;
    for (let x = 10 - half; x < 10 + half; x += 1) {
      set(m, x, y, 'Z');
    }
  }
  // Fleshy veins on the sclera.
  set(m, 4, 4, 'X');
  set(m, 3, 5, 'X');
  set(m, 15, 4, 'X');
  set(m, 16, 6, 'X');
  set(m, 5, 8, 'X');
  set(m, 14, 9, 'X');
  // Three-tone iris and a horizontal slit pupil.
  for (let y = 4; y <= 9; y += 1) {
    for (let x = 7; x <= 12; x += 1) {
      set(m, x, y, 'A');
    }
  }
  rect(m, 8, 5, 4, 4, 'Y');
  rect(m, 9, 5, 2, 4, 'K');
  rect(m, 10, 5, 1, 1, 'W');
  // A second tiny eye-point keeps the classic multi-eyed horror read.
  set(m, 5, 6, 'K');
  set(m, 14, 7, 'G');
  // Two-frame fleshy tendrils.
  const tendrilShift = phase === 0 ? 0 : 1;
  rect(m, 4, 11, 2, 3, 'D');
  set(m, 4, 13 + tendrilShift, 'D');
  rect(m, 6, 12, 1, 2 + tendrilShift, 'A');
  rect(m, 14, 11, 2, 3, 'D');
  set(m, 15, 13 + tendrilShift, 'A');
  rect(m, 12, 12, 1, 2 + tendrilShift, 'D');
  return { grid: toGrid(m) };
}

interface MobileEyeBuilderResult {
  readonly grid: PixelSpriteGrid;
}

function makeDemonEyeSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  const frames = [buildDemonEyeFrame(0).grid, buildDemonEyeFrame(1).grid];
  return makeMob(id, label, frames, colors, 180);
}

/* -------------------------------------------------------------------------- */
/* Skeletons                                                                  */
/* -------------------------------------------------------------------------- */

function buildSkeletonFrame(stride: number, eye: string): PixelSpriteGrid {
  const m = blank(18, 26);
  void eye;
  // Skull, jaw and dark sockets.
  rect(m, 4, 2, 10, 8, 'B');
  rect(m, 4, 2, 10, 1, 'L');
  rect(m, 4, 8, 10, 2, 'D');
  rect(m, 6, 5, 2, 2, 'K');
  rect(m, 10, 5, 2, 2, 'K');
  set(m, 6, 5, 'W');
  set(m, 10, 5, 'W');
  rect(m, 8, 7, 2, 2, 'K');
  rect(m, 5, 9, 8, 1, 'D');
  set(m, 6, 9, 'W');
  set(m, 8, 9, 'W');
  set(m, 10, 9, 'W');
  set(m, 12, 9, 'W');
  // Neck & segmented rib cage around a dark chest cavity.
  rect(m, 8, 10, 2, 2, 'B');
  for (let y = 12; y <= 19; y += 2) {
    rect(m, 5, y, 8, 1, 'B');
    set(m, 5, y + 1, 'D');
    set(m, 12, y + 1, 'D');
  }
  rect(m, 6, 12, 6, 7, 'K');
  for (let y = 13; y <= 18; y += 2) {
    rect(m, 6, y, 6, 1, 'B');
  }
  // Bone arms.
  rect(m, 2, 12, 3, 5, 'B');
  rect(m, 2, 16, 2, 3, 'D');
  rect(m, 13, 12, 3, 5, 'B');
  rect(m, 14, 16, 2, 3, 'D');
  // Pelvis and striding bone legs.
  rect(m, 5, 20, 8, 2, 'B');
  const frontX = 10 + stride;
  const backX = 5 - stride;
  rect(m, backX, 21, 2, 3, 'D');
  rect(m, backX, 24, 3, 1, 'B');
  rect(m, frontX, 21, 2, 3, 'B');
  rect(m, frontX - 1, 24, 3, 1, 'B');
  return toGrid(m);
}

function makeSkeletonSprite(
  id: string,
  label: string,
  colors: MobColors,
  eye: string,
): MobPixelSprite {
  const strides = [0, 1, 0, -1];
  return makeMob(
    id,
    label,
    strides.map((stride) => buildSkeletonFrame(stride, eye)),
    colors,
    170,
  );
}

/* -------------------------------------------------------------------------- */
/* Eater of Souls / Crimera                                                   */
/* -------------------------------------------------------------------------- */

function buildEaterFrame(open: boolean): PixelSpriteGrid {
  const m = blank(22, 16);
  // Curving body segments.
  const segments: ReadonlyArray<readonly [number, number, number]> = [
    [1, 8, 3],
    [3, 6, 5],
    [6, 5, 7],
    [9, 5, 8],
    [12, 5, 8],
    [15, 6, 6],
  ];
  for (const [x, y, width] of segments) {
    rect(m, x, y, width, 6, 'B');
    rect(m, x, y, width, 1, 'L');
    rect(m, x, y + 5, width, 1, 'D');
  }
  // Wing-like side frills.
  for (let i = 0; i < 4; i += 1) {
    set(m, 3 + i * 3, 3 - (i % 2), 'A');
    set(m, 3 + i * 3, 4 - (i % 2), 'D');
  }
  // Multi-eye cluster.
  set(m, 9, 6, 'G');
  set(m, 12, 7, 'K');
  set(m, 7, 8, 'K');
  set(m, 14, 5, 'K');
  // Maw at the front. Open frame has jagged teeth around a crimson throat.
  if (open) {
    rect(m, 15, 7, 6, 5, 'X');
    set(m, 16, 7, 'W');
    set(m, 18, 7, 'W');
    set(m, 20, 8, 'W');
    set(m, 15, 10, 'W');
    set(m, 18, 11, 'W');
    set(m, 20, 11, 'W');
    set(m, 17, 9, 'K');
  } else {
    rect(m, 15, 8, 6, 2, 'D');
    set(m, 16, 8, 'W');
    set(m, 18, 8, 'W');
    set(m, 20, 9, 'W');
    set(m, 17, 9, 'X');
  }
  // Tail barb.
  rect(m, 1, 6, 2, 2, 'A');
  set(m, 1, 5, 'Y');
  return toGrid(m);
}

function makeEaterSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  return makeMob(id, label, [buildEaterFrame(true), buildEaterFrame(false)], colors, 180);
}

/* -------------------------------------------------------------------------- */
/* Bats                                                                       */
/* -------------------------------------------------------------------------- */

function buildBatFrame(wingsUp: boolean): PixelSpriteGrid {
  const m = blank(16, 12);
  // Furry body, pointed ears and bright eyes.
  rect(m, 7, 4, 3, 6, 'B');
  rect(m, 8, 3, 2, 1, 'B');
  set(m, 6, 2, 'A');
  set(m, 9, 2, 'A');
  set(m, 6, 3, 'B');
  set(m, 9, 3, 'B');
  set(m, 7, 4, 'K');
  set(m, 8, 4, 'K');
  set(m, 7, 6, 'L');
  set(m, 9, 7, 'D');
  set(m, 8, 8, 'W');
  set(m, 8, 9, 'W');
  if (wingsUp) {
    for (let i = 0; i < 5; i += 1) {
      rect(m, 5 - i, 2 + i, 3, 1, i < 2 ? 'L' : 'B');
      rect(m, 8 + i, 2 + i, 3, 1, i < 2 ? 'L' : 'B');
    }
    set(m, 1, 1, 'D');
    set(m, 14, 1, 'D');
    rect(m, 3, 5, 3, 2, 'B');
    rect(m, 10, 5, 3, 2, 'B');
  } else {
    for (let i = 0; i < 5; i += 1) {
      rect(m, 1 + i, 5 + i, 2, 1, i < 2 ? 'L' : 'B');
      rect(m, 13 - i, 5 + i, 2, 1, i < 2 ? 'L' : 'B');
    }
    set(m, 1, 9, 'D');
    set(m, 14, 9, 'D');
    rect(m, 4, 5, 3, 2, 'D');
    rect(m, 9, 5, 3, 2, 'D');
  }
  return toGrid(m);
}

function makeBatSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  return makeMob(id, label, [buildBatFrame(true), buildBatFrame(false)], colors, 90);
}

/* -------------------------------------------------------------------------- */
/* Fire imp                                                                   */
/* -------------------------------------------------------------------------- */

function buildFireImpFrame(phase: number): PixelSpriteGrid {
  const m = blank(18, 24);
  // Pointed horns and hood.
  rect(m, 6, 2, 1, 2, 'A');
  rect(m, 11, 2, 1, 2, 'A');
  set(m, 6, 1, 'Y');
  set(m, 11, 1, 'Y');
  rect(m, 4, 3, 10, 3, 'A');
  rect(m, 4, 5, 2, 5, 'A');
  rect(m, 12, 5, 2, 5, 'A');
  rect(m, 5, 5, 8, 5, 'K');
  // Glowing eyes and a toothy grin.
  rect(m, 6, 6, 2, 2, 'Y');
  rect(m, 10, 6, 2, 2, 'Y');
  set(m, 7, 6, 'G');
  set(m, 11, 6, 'G');
  rect(m, 7, 9, 4, 1, 'X');
  set(m, 8, 9, 'W');
  set(m, 9, 9, 'W');
  // Crimson robe body.
  rect(m, 4, 10, 10, 8, 'B');
  rect(m, 5, 10, 8, 1, 'L');
  rect(m, 3, 11, 2, 5, 'B');
  rect(m, 13, 11, 2, 5, 'B');
  set(m, 2, 15, 'S');
  set(m, 15, 15, 'S');
  rect(m, 4, 18, 10, 2, 'D');
  // Little clawed feet and a lashing flame tail.
  rect(m, 4, 20, 3, 2, 'A');
  rect(m, 11, 20, 3, 2, 'A');
  set(m, 3, 22, 'Y');
  set(m, 13, 22, 'Y');
  const tailX = phase === 0 ? 2 : 1;
  rect(m, tailX, 14, 2, 4, 'A');
  set(m, tailX, 13, 'Y');
  set(m, tailX + 1, 18, 'X');
  set(m, tailX, 19 + (phase === 0 ? 0 : 1), 'Y');
  return toGrid(m);
}

function makeFireImpSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  return makeMob(
    id,
    label,
    [buildFireImpFrame(0), buildFireImpFrame(1)],
    colors,
    160,
  );
}

/* -------------------------------------------------------------------------- */
/* Demons                                                                     */
/* -------------------------------------------------------------------------- */

function buildDemonFrame(foldWings: boolean): PixelSpriteGrid {
  const m = blank(22, 24);
  // Great curved horns and a heavy brow.
  rect(m, 7, 1, 2, 3, 'A');
  rect(m, 13, 1, 2, 3, 'A');
  set(m, 6, 1, 'Y');
  set(m, 15, 1, 'Y');
  rect(m, 6, 3, 10, 2, 'D');
  rect(m, 7, 5, 8, 6, 'B');
  rect(m, 8, 5, 6, 1, 'L');
  rect(m, 8, 6, 2, 2, 'G');
  rect(m, 12, 6, 2, 2, 'G');
  set(m, 9, 6, 'K');
  set(m, 13, 6, 'K');
  rect(m, 9, 9, 4, 1, 'W');
  set(m, 10, 9, 'K');
  // Torso and claws.
  rect(m, 7, 11, 8, 8, 'D');
  rect(m, 8, 11, 6, 2, 'B');
  rect(m, 8, 15, 6, 1, 'A');
  rect(m, 4, 12, 3, 6, 'B');
  rect(m, 15, 12, 3, 6, 'B');
  set(m, 3, 18, 'Y');
  set(m, 18, 18, 'Y');
  rect(m, 7, 19, 3, 4, 'B');
  rect(m, 12, 19, 3, 4, 'B');
  set(m, 6, 22, 'A');
  set(m, 14, 22, 'A');
  // Bat wings, spread or folded.
  if (foldWings) {
    for (let i = 0; i < 6; i += 1) {
      rect(m, 2 + i, 8 + i, 3, 1, i % 2 === 0 ? 'A' : 'D');
      rect(m, 17 - i, 8 + i, 3, 1, i % 2 === 0 ? 'A' : 'D');
    }
    set(m, 2, 7, 'Y');
    set(m, 19, 7, 'Y');
  } else {
    for (let i = 0; i < 7; i += 1) {
      rect(m, 1 + i, 5 + Math.floor(i / 2), 4, 2, i % 2 === 0 ? 'A' : 'D');
      rect(m, 17 - i, 5 + Math.floor(i / 2), 4, 2, i % 2 === 0 ? 'A' : 'D');
    }
    rect(m, 1, 4, 5, 2, 'D');
    rect(m, 16, 4, 5, 2, 'D');
    set(m, 1, 3, 'Y');
    set(m, 20, 3, 'Y');
  }
  return toGrid(m);
}

function makeDemonSprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  return makeMob(id, label, [buildDemonFrame(false), buildDemonFrame(true)], colors, 190);
}

/* -------------------------------------------------------------------------- */
/* Harpies                                                                    */
/* -------------------------------------------------------------------------- */

function buildHarpyFrame(wingUp: boolean): PixelSpriteGrid {
  const m = blank(20, 24);
  // Feather crest, face and golden eyes.
  set(m, 8, 1, 'L');
  set(m, 10, 1, 'L');
  set(m, 11, 2, 'L');
  rect(m, 7, 2, 6, 3, 'B');
  rect(m, 7, 4, 6, 4, 'S');
  rect(m, 8, 5, 1, 1, 'Y');
  rect(m, 11, 5, 1, 1, 'Y');
  set(m, 9, 7, 'X');
  // Humanoid torso with feather mantle.
  rect(m, 6, 8, 8, 7, 'B');
  rect(m, 7, 8, 6, 1, 'L');
  rect(m, 6, 12, 8, 1, 'A');
  rect(m, 5, 9, 2, 5, 'S');
  rect(m, 13, 9, 2, 5, 'S');
  // Wing pairs; each frame shifts the primary feather rows by one pixel.
  if (wingUp) {
    for (let i = 0; i < 7; i += 1) {
      rect(m, 1 + i, 3 + Math.floor(i / 2), 3, 2, i % 2 === 0 ? 'L' : 'B');
      rect(m, 16 - i, 3 + Math.floor(i / 2), 3, 2, i % 2 === 0 ? 'L' : 'B');
    }
    rect(m, 1, 2, 4, 2, 'D');
    rect(m, 15, 2, 4, 2, 'D');
  } else {
    for (let i = 0; i < 7; i += 1) {
      rect(m, 1 + i, 9 + Math.floor(i / 2), 3, 2, i % 2 === 0 ? 'B' : 'D');
      rect(m, 16 - i, 9 + Math.floor(i / 2), 3, 2, i % 2 === 0 ? 'B' : 'D');
    }
    set(m, 1, 15, 'D');
    set(m, 18, 15, 'D');
  }
  // Legs and sharp talons.
  rect(m, 7, 15, 2, 4, 'S');
  rect(m, 11, 15, 2, 4, 'S');
  rect(m, 6, 19, 4, 1, 'A');
  rect(m, 10, 19, 4, 1, 'A');
  set(m, 5, 20, 'Y');
  set(m, 13, 20, 'Y');
  set(m, 6, 21, 'Y');
  set(m, 12, 21, 'Y');
  return toGrid(m);
}

function makeHarpySprite(
  id: string,
  label: string,
  colors: MobColors,
): MobPixelSprite {
  return makeMob(
    id,
    label,
    [buildHarpyFrame(true), buildHarpyFrame(false)],
    colors,
    150,
  );
}

/* -------------------------------------------------------------------------- */
/* Palettes and registry                                                      */
/* -------------------------------------------------------------------------- */

const SLIME_GREEN: MobColors = {
  base: '#4ade80',
  highlight: '#bbf7d0',
  shadow: '#15803d',
  core: '#86efacb8',
  accent: '#22c55e',
  accentLight: '#dcfce7',
  eye: '#14532d',
  eyeGlow: '#f0fdf4',
  white: '#f8fafc',
  mouth: '#166534',
};

const SLIME_ICE: MobColors = {
  ...SLIME_GREEN,
  base: '#7dd3fc',
  highlight: '#e0f2fe',
  shadow: '#0369a1',
  core: '#bae6fdb8',
  accent: '#38bdf8',
  accentLight: '#f0f9ff',
  eye: '#0c4a6e',
};

const SLIME_JUNGLE: MobColors = {
  ...SLIME_GREEN,
  base: '#84cc16',
  highlight: '#ecfccb',
  shadow: '#3f6212',
  core: '#bef264b8',
  accent: '#65a30d',
  accentLight: '#f7fee7',
  eye: '#365314',
};

const SLIME_SAND: MobColors = {
  ...SLIME_GREEN,
  base: '#fbbf24',
  highlight: '#fef3c7',
  shadow: '#b45309',
  core: '#fde68ab8',
  accent: '#f59e0b',
  accentLight: '#fffbeb',
  eye: '#78350f',
};

const SLIME_LAVA: MobColors = {
  ...SLIME_GREEN,
  base: '#f97316',
  highlight: '#fed7aa',
  shadow: '#7c2d12',
  core: '#fdba74b8',
  accent: '#ef4444',
  accentLight: '#fff7ed',
  eye: '#431407',
};

const SLIME_CORRUPT: MobColors = {
  ...SLIME_GREEN,
  base: '#a855f7',
  highlight: '#e9d5ff',
  shadow: '#581c87',
  core: '#d8b4feb8',
  accent: '#7e22ce',
  accentLight: '#faf5ff',
  eye: '#3b0764',
};

const ZOMBIE_GREEN: MobColors = {
  base: '#6b8f5e',
  highlight: '#9fbd86',
  shadow: '#3f5d38',
  core: '#26395f',
  accent: '#35528a',
  accentLight: '#7c9a63',
  eye: '#dc2626',
  eyeGlow: '#fecaca',
  white: '#f8fafc',
  mouth: '#1f2937',
};

const ZOMBIE_BLOOD: MobColors = {
  ...ZOMBIE_GREEN,
  base: '#b14545',
  highlight: '#e07b7b',
  shadow: '#6b1f1f',
  accent: '#7f1d1d',
  eye: '#fef08a',
};

const ZOMBIE_RAINCOAT: MobColors = {
  ...ZOMBIE_GREEN,
  base: '#eab308',
  highlight: '#fef08a',
  shadow: '#a16207',
  accent: '#ca8a04',
  eye: '#1f2937',
};

const ZOMBIE_SPORE: MobColors = {
  ...ZOMBIE_GREEN,
  base: '#3f6212',
  highlight: '#84cc16',
  shadow: '#1a2e05',
  accent: '#65a30d',
  eye: '#f0abfc',
};

const EYE_BLOOD: MobColors = {
  base: '#f8fafc',
  highlight: '#ffffff',
  shadow: '#cbd5e1',
  core: '#e0f2fe',
  accent: '#b91c1c',
  accentLight: '#fca5a5',
  eye: '#111827',
  eyeGlow: '#fef08a',
  white: '#ffffff',
  mouth: '#7f1d1d',
};

const SKELETON_BONE: MobColors = {
  base: '#e7e5e4',
  highlight: '#fafaf9',
  shadow: '#a8a29e',
  core: '#57534e',
  accent: '#d6d3d1',
  accentLight: '#f5f5f4',
  eye: '#1c1917',
  eyeGlow: '#fef08a',
  white: '#ffffff',
  mouth: '#292524',
};

const ANGRY_BONE: MobColors = {
  ...SKELETON_BONE,
  base: '#d6d3d1',
  highlight: '#f5f5f4',
  shadow: '#78716c',
  accent: '#dc2626',
  eye: '#ef4444',
};

const EATER_PURPLE: MobColors = {
  base: '#7e22ce',
  highlight: '#e9d5ff',
  shadow: '#3b0764',
  core: '#a855f7',
  accent: '#c084fc',
  accentLight: '#f3e8ff',
  eye: '#facc15',
  eyeGlow: '#fef9c3',
  white: '#f8fafc',
  mouth: '#581c87',
};

const CRIMERA_RED: MobColors = {
  ...EATER_PURPLE,
  base: '#b91c1c',
  highlight: '#fecaca',
  shadow: '#450a0a',
  core: '#ef4444',
  accent: '#f87171',
  accentLight: '#fee2e2',
  eye: '#facc15',
  mouth: '#7f1d1d',
};

const BAT_PURPLE: MobColors = {
  base: '#6d28d9',
  highlight: '#c4b5fd',
  shadow: '#2e1065',
  core: '#4c1d95',
  accent: '#8b5cf6',
  accentLight: '#ddd6fe',
  eye: '#facc15',
  eyeGlow: '#fef08a',
  white: '#f8fafc',
  mouth: '#1e1b4b',
};

const HELLBAT_RED: MobColors = {
  ...BAT_PURPLE,
  base: '#b91c1c',
  highlight: '#fca5a5',
  shadow: '#450a0a',
  core: '#7f1d1d',
  accent: '#f97316',
  eye: '#fde047',
};

const ICE_BAT_BLUE: MobColors = {
  ...BAT_PURPLE,
  base: '#38bdf8',
  highlight: '#e0f2fe',
  shadow: '#075985',
  core: '#0284c7',
  accent: '#7dd3fc',
  eye: '#f0f9ff',
};

const JUNGLE_BAT_GREEN: MobColors = {
  ...BAT_PURPLE,
  base: '#65a30d',
  highlight: '#d9f99d',
  shadow: '#365314',
  core: '#4d7c0f',
  accent: '#84cc16',
  eye: '#fef08a',
};

const IMP_RED: MobColors = {
  base: '#b91c1c',
  highlight: '#f87171',
  shadow: '#7f1d1d',
  core: '#7c2d12',
  accent: '#ea580c',
  accentLight: '#fde047',
  eye: '#fde047',
  eyeGlow: '#fff7ed',
  white: '#f8fafc',
  mouth: '#450a0a',
};

const DEMON_RED: MobColors = {
  ...IMP_RED,
  base: '#7f1d1d',
  highlight: '#ef4444',
  shadow: '#450a0a',
  accent: '#dc2626',
  accentLight: '#facc15',
};

const HARPY_BLUE: MobColors = {
  base: '#38bdf8',
  highlight: '#e0f2fe',
  shadow: '#0369a1',
  core: '#7dd3fc',
  accent: '#fbbf24',
  accentLight: '#fef3c7',
  eye: '#facc15',
  eyeGlow: '#fef9c3',
  white: '#f8fafc',
  mouth: '#7c2d12',
};

const baseSprites: Record<string, MobPixelSprite> = {
  slime: makeSlimeSprite('slime', '史莱姆', SLIME_GREEN),
  ice_slime: makeSlimeSprite('ice_slime', '冰雪史莱姆', SLIME_ICE),
  jungle_slime: makeSlimeSprite('jungle_slime', '丛林史莱姆', SLIME_JUNGLE),
  sand_slime: makeSlimeSprite('sand_slime', '沙史莱姆', SLIME_SAND),
  lava_slime: makeSlimeSprite('lava_slime', '熔岩史莱姆', SLIME_LAVA),
  corrupt_slime: makeSlimeSprite('corrupt_slime', '腐化石莱姆', SLIME_CORRUPT),
  zombie: makeZombieSprite('zombie', '僵尸', ZOMBIE_GREEN),
  blood_zombie: makeZombieSprite('blood_zombie', '血腥僵尸', ZOMBIE_BLOOD),
  raincoat_zombie: makeZombieSprite('raincoat_zombie', '雨衣僵尸', ZOMBIE_RAINCOAT),
  spore_zombie: makeZombieSprite('spore_zombie', '孢子僵尸', ZOMBIE_SPORE),
  demon_eye: makeDemonEyeSprite('demon_eye', '恶魔眼', EYE_BLOOD),
  wandering_eye: makeDemonEyeSprite('wandering_eye', '游荡眼球怪', EYE_BLOOD),
  skeleton: makeSkeletonSprite('skeleton', '骷髅', SKELETON_BONE, '#1c1917'),
  angry_bones: makeSkeletonSprite('angry_bones', '愤怒骷髅', ANGRY_BONE, '#ef4444'),
  eater_of_souls: makeEaterSprite('eater_of_souls', '噬魂怪', EATER_PURPLE),
  crimera: makeEaterSprite('crimera', '猩红噬魂怪', CRIMERA_RED),
  bat: makeBatSprite('bat', '洞穴蝙蝠', BAT_PURPLE),
  cave_bat: makeBatSprite('cave_bat', '洞穴蝙蝠', BAT_PURPLE),
  ice_bat: makeBatSprite('ice_bat', '冰雪蝙蝠', ICE_BAT_BLUE),
  jungle_bat: makeBatSprite('jungle_bat', '丛林蝙蝠', JUNGLE_BAT_GREEN),
  hellbat: makeBatSprite('hellbat', '地狱蝙蝠', HELLBAT_RED),
  fire_imp: makeFireImpSprite('fire_imp', '火焰小鬼', IMP_RED),
  demon: makeDemonSprite('demon', '地狱恶魔', DEMON_RED),
  harpy: makeHarpySprite('harpy', '鸟妖', HARPY_BLUE),
};

/** Alias table so every legacy/alternate enemy id maps to authored pixel art. */
const KIND_TO_SPRITE: Readonly<Record<string, string>> = {
  slime: 'slime',
  blue_slime: 'slime',
  green_slime: 'slime',
  ice_slime: 'ice_slime',
  spiked_ice_slime: 'ice_slime',
  jungle_slime: 'jungle_slime',
  spiked_jungle_slime: 'jungle_slime',
  sand_slime: 'sand_slime',
  lava_slime: 'lava_slime',
  corrupt_slime: 'corrupt_slime',
  corruption_slime: 'corrupt_slime',
  zombie: 'zombie',
  blood_zombie: 'blood_zombie',
  raincoat_zombie: 'raincoat_zombie',
  spore_zombie: 'spore_zombie',
  eye_minion: 'demon_eye',
  demon_eye: 'demon_eye',
  wandering_eye: 'wandering_eye',
  skeleton: 'skeleton',
  angry_bones: 'angry_bones',
  eater: 'eater_of_souls',
  eater_of_souls: 'eater_of_souls',
  devourer: 'eater_of_souls',
  crimera: 'crimera',
  bat: 'bat',
  cave_bat: 'cave_bat',
  ice_bat: 'ice_bat',
  jungle_bat: 'jungle_bat',
  hellbat: 'hellbat',
  fire_imp: 'fire_imp',
  demon: 'demon',
  harpy: 'harpy',
};

/** Full authored registry, including alternate ids sharing a sprite. */
export const MOB_PIXEL_SPRITES: Readonly<Record<string, MobPixelSprite>> = {
  ...baseSprites,
  blue_slime: baseSprites.slime!,
  green_slime: baseSprites.slime!,
  corruption_slime: baseSprites.corrupt_slime!,
  spiked_ice_slime: baseSprites.ice_slime!,
  spiked_jungle_slime: baseSprites.jungle_slime!,
  eye_minion: baseSprites.demon_eye!,
  eater: baseSprites.eater_of_souls!,
  devourer: baseSprites.eater_of_souls!,
};

/** Alias kept for callers/tests that prefer the "profile" terminology. */
export const MOB_PIXEL_PROFILES = MOB_PIXEL_SPRITES;

export function getMobPixelSprite(kind: string): MobPixelSprite | null {
  const mapped = KIND_TO_SPRITE[kind] ?? kind;
  return MOB_PIXEL_SPRITES[mapped] ?? null;
}

function isGroundedMob(kind: string): boolean {
  return (
    kind.includes('slime') ||
    kind.includes('zombie') ||
    kind.includes('skeleton') ||
    kind === 'skeleton' ||
    kind === 'angry_bones'
  );
}

/**
 * Draws a supported enemy with a crisp 16-bit animation frame. Returns true
 * when the enemy kind was handled, false so the renderer can fall through to
 * its existing biome/boss/event art for the long tail of rare enemies.
 */
export function drawTerrariaPixelMob(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  nowMs: number,
): boolean {
  const kind = String(enemy.kind);
  const sprite = getMobPixelSprite(kind);
  if (!sprite || sprite.frames.length === 0) {
    return false;
  }

  const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
  const duration = Math.max(40, sprite.frameDurationMs);
  const rawFrame = Math.floor((safeNow + enemy.id * 53) / duration);
  const frameIndex =
    ((rawFrame % sprite.frames.length) + sprite.frames.length) % sprite.frames.length;
  const grid = sprite.frames[frameIndex] ?? sprite.frames[0];
  if (!grid) {
    return false;
  }

  const width = Math.max(1, Math.round(enemy.width));
  const height = Math.max(1, Math.round(enemy.height));
  const scale = Math.max(
    1,
    Math.floor(Math.min(width / Math.max(1, grid.width), height / Math.max(1, grid.height))),
  );
  const drawWidth = grid.width * scale;
  const drawHeight = grid.height * scale;
  const grounded = isGroundedMob(kind) || enemy.onGround;
  const destX = Math.round(enemy.x + enemy.width / 2 - drawWidth / 2);
  const destY = grounded
    ? Math.round(enemy.y + enemy.height - drawHeight)
    : Math.round(enemy.y + enemy.height / 2 - drawHeight / 2);

  const hitFlash = (enemy.hitFlashTimer ?? 0) > 0;
  ctx.imageSmoothingEnabled = false;
  const canvas = getCachedPixelSprite(
    `mob:${sprite.id}:${frameIndex}`,
    grid,
    sprite.palette,
  );
  if (canvas) {
    drawPixelSprite(
      ctx,
      canvas,
      destX,
      destY,
      scale,
      enemy.facing === -1,
      hitFlash,
    );
    return true;
  }

  const buffer = rasterizePixelGrid(grid, sprite.palette);
  drawRasterizedPixelBuffer(
    ctx,
    buffer,
    destX,
    destY,
    scale,
    enemy.facing === -1,
    hitFlash,
  );
  return true;
}
