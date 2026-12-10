/**
 * Authentic 16-bit Terraria character pixel shader (v2.5.0, Wave 1B).
 *
 * "Hard pixels + soft lighting": every character raster is forced through a
 * nearest-neighbour downsample, a solid-alpha 16-bit colour-band quantizer and
 * a hand-authored 1px cool-dark outer outline, while the surrounding world
 * lighting is applied as a *soft* source-atop wash that never blurs a pixel
 * edge. All raster work is cached per (sprite, size, pose, bands, outline), so
 * the steady-state render path performs zero pixel loops and zero canvas
 * creation.
 *
 * This module is DOM-optional: the pure pixel functions are usable in Node /
 * Vitest, and every canvas path is guarded by `typeof document`.
 */

import { TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState, PylonBiome } from '../types';
import { computeRainOvercastFactor } from '../systems/WeatherSystem';
import { getGraphicsSettings } from './GraphicsSettings';
import type { LightEmitterTile } from './DynamicLighting';
import { computeParallaxWeights, getBiomeAtTile } from './parallax';

/* -------------------------------------------------------------------------- */
/* Public settings / result contracts                                          */
/* -------------------------------------------------------------------------- */

/**
 * Narrow optional view over the Wave 1A graphics settings store. Every field is
 * optional so tests (and future settings providers) can pass a partial object
 * without importing the full `GraphicsSettings` shape.
 */
export interface CharacterPixelShaderSettingsView {
  readonly pixelCharacterShaderEnabled?: boolean;
  readonly characterColorBands?: number;
  readonly characterOutlineEnabled?: boolean;
  readonly characterAmbientTintStrength?: number;
  readonly sunWarmth?: number;
  readonly shadowCoolness?: number;
}

export interface RgbByte {
  readonly r: number; // 0..255 integer
  readonly g: number; // 0..255 integer
  readonly b: number; // 0..255 integer
}

export interface CharacterAmbientTint {
  readonly r: number; // 0..255 integer
  readonly g: number; // 0..255 integer
  readonly b: number; // 0..255 integer
  readonly alpha: number; // 0..0.48 subtle wash strength
}

/* -------------------------------------------------------------------------- */
/* Small numeric helpers                                                       */
/* -------------------------------------------------------------------------- */

const DEFAULT_COLOR_BANDS = 4;
const STATIC_POSE = 99;
const AIRBORNE_RISE_POSE = -1;
const AIRBORNE_FALL_POSE = -2;
const MAX_CACHED_CHARACTER_FRAMES = 96;
const EMITTER_REACH = 9 * TILE_SIZE;
const TINT_MAX_ALPHA = 0.44;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function clampByte(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Every quantizer entry point normalises bands identically. */
function normalizeCharacterColorBands(colorBands: number): number {
  if (!Number.isFinite(colorBands)) {
    return DEFAULT_COLOR_BANDS;
  }
  return clamp(Math.round(colorBands), 2, 8);
}

function smoothFalloff(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/* -------------------------------------------------------------------------- */
/* 1. Pure 16-bit quantisation + hue-shifted shading                          */
/* -------------------------------------------------------------------------- */

/**
 * Snaps a 24-bit texel onto `colorBands` hand-crafted 16-bit shading bands.
 * Shadow bands tilt cooler and gain a touch of saturation; highlight bands tilt
 * gently sunward. Always returns clamped integer bytes.
 */
export function quantizePixelColor16Bit(
  r: number,
  g: number,
  b: number,
  colorBands: number,
): RgbByte {
  const bands = normalizeCharacterColorBands(colorBands);
  const cr = clamp(finiteOr(r, 0), 0, 255);
  const cg = clamp(finiteOr(g, 0), 0, 255);
  const cb = clamp(finiteOr(b, 0), 0, 255);

  const luma = clamp01((0.299 * cr + 0.587 * cg + 0.114 * cb) / 255);
  if (luma <= 0.002) {
    // Preserve the near-black floor exactly (and avoid any 0/0 division).
    return { r: 0, g: 0, b: 0 };
  }
  const denom = bands - 1;
  const qLuma = Math.round(luma * denom) / denom;

  let nr: number;
  let ng: number;
  let nb: number;
  const scale = qLuma / luma;
  nr = cr * scale;
  ng = cg * scale;
  nb = cb * scale;

  if (qLuma < 0.38) {
    // Cool, saturated 16-bit shadows instead of muddy grey.
    const grey = qLuma * 255;
    const saturation = 1.06;
    nr = grey + (nr - grey) * saturation - 3;
    ng = grey + (ng - grey) * saturation;
    nb = grey + (nb - grey) * saturation + 7;
  } else if (qLuma > 0.68) {
    // Sun-kissed highlights.
    nr += 5;
    ng += 3;
  }

  return { r: clampByte(nr), g: clampByte(ng), b: clampByte(nb) };
}

/* -------------------------------------------------------------------------- */
/* 2. Pure 1px cool-tinted dark outer outline                                 */
/* -------------------------------------------------------------------------- */

/**
 * Derives a deep indigo / twilight-purple outline colour from an adjacent
 * opaque silhouette pixel. Guarantees a strict cool bias (blue clearly above
 * red and green) and never returns pure black.
 */
export function computeCoolOutlineColor(
  edgeR: number,
  edgeG: number,
  edgeB: number,
): RgbByte {
  const er = clamp(finiteOr(edgeR, 0), 0, 255);
  const eg = clamp(finiteOr(edgeG, 0), 0, 255);
  const eb = clamp(finiteOr(edgeB, 0), 0, 255);

  const r = clamp(Math.round(er * 0.27 + 14), 14, 62);
  const g = clamp(Math.round(eg * 0.24 + 12), 12, 56);
  let b = clamp(Math.round(eb * 0.34 + 34), 34, 96);

  if (b <= r + 8) {
    b = Math.min(96, r + 14);
  }
  b = Math.min(96, Math.max(b, g + 12));

  return { r, g, b };
}

/* -------------------------------------------------------------------------- */
/* 3. Pure ImageData pixel-shader pass                                        */
/* -------------------------------------------------------------------------- */

/**
 * Runs the full hard-alpha / band-quantise / 1px-outline pass into caller
 * supplied buffers. Returns false when the buffers are too small or the source
 * dimensions are invalid; successful calls fully overwrite `out`.
 */
function processCharacterPixelBufferInto(
  srcPixels: Uint8ClampedArray,
  width: number,
  height: number,
  colorBands: number,
  outlineEnabled: boolean,
  out: Uint8ClampedArray,
  mask: Uint8Array,
): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  const paddedW = w + 2;
  const paddedH = h + 2;
  const pixelCount = paddedW * paddedH;
  if (out.length < pixelCount * 4 || mask.length < pixelCount) {
    return false;
  }

  const bands = normalizeCharacterColorBands(colorBands);
  mask.fill(0, 0, pixelCount);

  // Pass A: hard alpha cutoff + 16-bit band quantisation.
  for (let y = 0; y < h; y += 1) {
    const srcRow = y * w * 4;
    const dstRow = (y + 1) * paddedW;
    for (let x = 0; x < w; x += 1) {
      const si = srcRow + x * 4;
      const di = (dstRow + x + 1) * 4;
      const alpha = si + 3 < srcPixels.length ? (srcPixels[si + 3] ?? 0) : 0;
      if (alpha < 128) {
        out[di] = 0;
        out[di + 1] = 0;
        out[di + 2] = 0;
        out[di + 3] = 0;
        continue;
      }
      const colour = quantizePixelColor16Bit(
        srcPixels[si] ?? 0,
        srcPixels[si + 1] ?? 0,
        srcPixels[si + 2] ?? 0,
        bands,
      );
      out[di] = colour.r;
      out[di + 1] = colour.g;
      out[di + 2] = colour.b;
      out[di + 3] = 255;
      mask[dstRow + x + 1] = 1;
    }
  }

  // The 1px padded border is always transparent before pass B.
  for (let x = 0; x < paddedW; x += 1) {
    const top = x * 4;
    out[top] = 0;
    out[top + 1] = 0;
    out[top + 2] = 0;
    out[top + 3] = 0;
    const bottom = ((paddedH - 1) * paddedW + x) * 4;
    out[bottom] = 0;
    out[bottom + 1] = 0;
    out[bottom + 2] = 0;
    out[bottom + 3] = 0;
  }
  for (let y = 1; y < paddedH - 1; y += 1) {
    const left = y * paddedW * 4;
    out[left] = 0;
    out[left + 1] = 0;
    out[left + 2] = 0;
    out[left + 3] = 0;
    const right = (y * paddedW + paddedW - 1) * 4;
    out[right] = 0;
    out[right + 1] = 0;
    out[right + 2] = 0;
    out[right + 3] = 0;
  }

  // Pass B: 4-connected 1px cool-dark outer outline. The `mask` snapshot keeps
  // the pass from chaining new outline pixels off older outline pixels.
  if (outlineEnabled) {
    for (let oy = 0; oy < paddedH; oy += 1) {
      for (let ox = 0; ox < paddedW; ox += 1) {
        const index = oy * paddedW + ox;
        if (mask[index] === 1) {
          continue;
        }

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;

        if (oy > 0 && mask[index - paddedW] === 1) {
          const ni = (index - paddedW) * 4;
          sumR += out[ni] ?? 0;
          sumG += out[ni + 1] ?? 0;
          sumB += out[ni + 2] ?? 0;
          count += 1;
        }
        if (oy + 1 < paddedH && mask[index + paddedW] === 1) {
          const ni = (index + paddedW) * 4;
          sumR += out[ni] ?? 0;
          sumG += out[ni + 1] ?? 0;
          sumB += out[ni + 2] ?? 0;
          count += 1;
        }
        if (ox > 0 && mask[index - 1] === 1) {
          const ni = (index - 1) * 4;
          sumR += out[ni] ?? 0;
          sumG += out[ni + 1] ?? 0;
          sumB += out[ni + 2] ?? 0;
          count += 1;
        }
        if (ox + 1 < paddedW && mask[index + 1] === 1) {
          const ni = (index + 1) * 4;
          sumR += out[ni] ?? 0;
          sumG += out[ni + 1] ?? 0;
          sumB += out[ni + 2] ?? 0;
          count += 1;
        }

        if (count > 0) {
          const outline = computeCoolOutlineColor(
            Math.round(sumR / count),
            Math.round(sumG / count),
            Math.round(sumB / count),
          );
          const di = index * 4;
          out[di] = outline.r;
          out[di + 1] = outline.g;
          out[di + 2] = outline.b;
          out[di + 3] = 255;
        }
      }
    }
  }

  return true;
}

/**
 * DOM-free / Canvas-free character shader pass. Input is `width * height` RGBA;
 * output is `(width + 2) * (height + 2)` RGBA, giving a clean 1px border on all
 * four sides so the outer outline can never be clipped at the sprite edge.
 */
export function processCharacterPixelBuffer(
  srcPixels: Uint8ClampedArray,
  width: number,
  height: number,
  colorBands: number,
  outlineEnabled: boolean,
): Uint8ClampedArray {
  const w = Math.max(0, Math.floor(finiteOr(width, 0)));
  const h = Math.max(0, Math.floor(finiteOr(height, 0)));
  const paddedW = w + 2;
  const paddedH = h + 2;
  const out = new Uint8ClampedArray(paddedW * paddedH * 4);
  const mask = new Uint8Array(paddedW * paddedH);
  processCharacterPixelBufferInto(
    srcPixels,
    w,
    h,
    colorBands,
    outlineEnabled,
    out,
    mask,
  );
  return out;
}

/* -------------------------------------------------------------------------- */
/* 4. Smooth environmental character tinting                                  */
/* -------------------------------------------------------------------------- */

const EMITTER_COLOR_NONE = -1;

/** Packed 0xRRGGBB emitter colour (integer, allocation-free). */
function emitterColorPacked(tile: TileType): number {
  switch (tile) {
    case TileType.Torch:
    case TileType.Campfire:
      return 0xffc06c;
    case TileType.LavaTile:
      return 0xff8040;
    case TileType.GlowingMushroomGrass:
    case TileType.GemOre:
      return 0x70dcff;
    case TileType.LifeCrystal:
      return 0xff8cba;
    default:
      return EMITTER_COLOR_NONE;
  }
}

function pylonColorPacked(biome: PylonBiome): number {
  switch (biome) {
    case 'forest':
      return 0x6eeca8;
    case 'snow':
      return 0x98d0ff;
    case 'desert':
      return 0xffc46e;
    case 'jungle':
      return 0xaae660;
    default:
      return EMITTER_COLOR_NONE;
  }
}

/**
 * Atmospheric wash for the character's immediate lighting environment.
 *
 * Sky/time/biome/weather establish a base colour, then the single nearest tile
 * emitter or pylon within 9 tiles is blended in with a smooth proximity
 * falloff. The final alpha is clamped to 0.44 so the original 16-bit sprite
 * palette always remains vivid and readable.
 */
export function computeCharacterAmbientTint(
  state: GameState,
  centerX: number,
  centerY: number,
  emitters?: readonly LightEmitterTile[],
  settings: CharacterPixelShaderSettingsView = getGraphicsSettings(),
): CharacterAmbientTint {
  const strength = clamp(
    finiteOr(settings.characterAmbientTintStrength ?? 0.78, 0.78),
    0,
    1.5,
  );
  if (!(strength > 0.01)) {
    return { r: 255, g: 255, b: 255, alpha: 0 };
  }

  const px = finiteOr(centerX, 0);
  const py = finiteOr(centerY, 0);
  const sunWarmth = clamp01(finiteOr(settings.sunWarmth ?? 0.72, 0.72));
  const shadowCoolness = clamp01(finiteOr(settings.shadowCoolness ?? 0.78, 0.78));

  const world = state.world;
  const worldWidth = Math.max(1, world.width);
  const tx = clamp(Math.floor(px / TILE_SIZE), 0, worldWidth - 1);
  const ty = clamp(
    Math.floor(py / TILE_SIZE),
    0,
    Math.max(0, Math.max(1, world.height) - 1),
  );
  const biome = getBiomeAtTile(world, tx, ty);
  const surfaceY = world.surfaceHeights[tx] ?? world.height;
  const underground = py > (surfaceY + 3) * TILE_SIZE;

  const weights = computeParallaxWeights(state);
  const surface = clamp01(finiteOr(weights.surfaceVisibility, 0));
  const night = clamp01(finiteOr(weights.nightFactor, 0));
  const dusk = clamp01(finiteOr(weights.duskFactor, 0));
  const underworld = clamp01(finiteOr(weights.underworldWeight, 0));

  // Base: warm golden sun on the surface (sunWarmth modulates the gold).
  let r = 255;
  let g = 236 - (sunWarmth - 0.72) * 10;
  let b = 196 - (sunWarmth - 0.72) * 22;
  let alpha = 0.14 * surface;

  // Rosy amber dusk / dawn kiss.
  if (dusk > 0 && surface > 0) {
    const t = dusk * surface;
    r += (255 - r) * t;
    g += (194 - g) * t;
    b += (152 - b) * t;
    alpha += (0.2 - alpha) * t;
  }

  // Night sky and underground caverns both lean moonlit slate-indigo.
  const cool = Math.max(night, 1 - surface);
  if (cool > 0) {
    const cr = 118 - (shadowCoolness - 0.78) * 16;
    const cg = 156 - (shadowCoolness - 0.78) * 10;
    const cb = 224 + (shadowCoolness - 0.78) * 16;
    r += (cr - r) * cool;
    g += (cg - g) * cool;
    b += (cb - b) * cool;
    alpha += (0.24 - alpha) * cool;
  }

  // Rain / blizzard overcast: cool rainy steel-blue.
  const overcast = computeRainOvercastFactor(state.weather, biome, underground);
  if (overcast > 0) {
    const t = overcast * 0.55;
    r += (138 - r) * t;
    g += (168 - g) * t;
    b += (206 - b) * t;
    alpha += (0.24 - alpha) * overcast * 0.4;
  }

  // Underworld: warm volcanic ember wash.
  if (underworld > 0) {
    const t = underworld * 0.9;
    r += (248 - r) * t;
    g += (134 - g) * t;
    b += (88 - b) * t;
    alpha += (0.22 - alpha) * t;
  }

  // v2.9.0 deep-cave biome variants: subtle matching ambient colour wash.
  if (underground) {
    let tr = 0;
    let tg = 0;
    let tb = 0;
    let ta = 0;
    let mix = 0;
    switch (biome) {
      case 'underground_desert':
        tr = 251;
        tg = 191;
        tb = 36;
        ta = 0.17;
        mix = 0.45;
        break;
      case 'underground_snow':
        tr = 125;
        tg = 211;
        tb = 252;
        ta = 0.2;
        mix = 0.5;
        break;
      case 'underground_jungle':
        tr = 74;
        tg = 222;
        tb = 128;
        ta = 0.17;
        mix = 0.42;
        break;
      case 'underground_corruption':
        tr = 192;
        tg = 132;
        tb = 252;
        ta = 0.19;
        mix = 0.45;
        break;
      default:
        break;
    }
    if (mix > 0) {
      r += (tr - r) * mix;
      g += (tg - g) * mix;
      b += (tb - b) * mix;
      alpha += (ta - alpha) * mix;
    }
  }

  // Nearest point light (tile emitter or pylon) within 9 tiles.
  let bestDistSq = EMITTER_REACH * EMITTER_REACH;
  let lightPacked = EMITTER_COLOR_NONE;
  let lightFound = false;

  if (emitters) {
    for (let i = 0; i < emitters.length; i += 1) {
      const emitter = emitters[i];
      if (!emitter) {
        continue;
      }
      const packed = emitterColorPacked(emitter.tile);
      if (packed === EMITTER_COLOR_NONE) {
        continue;
      }
      const dx = px - (emitter.tx * TILE_SIZE + TILE_SIZE * 0.5);
      const dy = py - (emitter.ty * TILE_SIZE + TILE_SIZE * 0.5);
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        lightPacked = packed;
        lightFound = true;
      }
    }
  }

  const pylons = state.pylons;
  if (pylons) {
    for (let i = 0; i < pylons.length; i += 1) {
      const pylon = pylons[i];
      if (!pylon) {
        continue;
      }
      const packed = pylonColorPacked(pylon.biome);
      if (packed === EMITTER_COLOR_NONE) {
        continue;
      }
      const dx = px - (pylon.tx * TILE_SIZE + TILE_SIZE * 0.5);
      const dy = py - (pylon.ty * TILE_SIZE + TILE_SIZE * 0.5);
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        lightPacked = packed;
        lightFound = true;
      }
    }
  }

  if (lightFound) {
    const distance = Math.sqrt(bestDistSq);
    const proximity = smoothFalloff(1 - distance / EMITTER_REACH);
    const blend = proximity * 0.78;
    const lr = (lightPacked >> 16) & 0xff;
    const lg = (lightPacked >> 8) & 0xff;
    const lb = lightPacked & 0xff;
    r += (lr - r) * blend;
    g += (lg - g) * blend;
    b += (lb - b) * blend;
    alpha += (0.2 - alpha) * blend;
  }

  const finalAlpha = clamp(alpha * strength, 0, TINT_MAX_ALPHA);
  return {
    r: clampByte(r),
    g: clampByte(g),
    b: clampByte(b),
    alpha: Number.isFinite(finalAlpha) ? finalAlpha : 0,
  };
}

/* -------------------------------------------------------------------------- */
/* 5. Cached nearest-neighbour rasteriser + crisp pixel-snapped drawer         */
/* -------------------------------------------------------------------------- */

interface CharacterFrameCacheEntry {
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly targetW: number;
  readonly targetH: number;
  readonly colorBands: number;
  readonly outlineEnabled: boolean;
  readonly pose: number;
  readonly canvas: HTMLCanvasElement;
}

let spriteFrameCache = new WeakMap<object, CharacterFrameCacheEntry[]>();
let spriteFrameCacheCount = 0;

// Two tiny reusable scratch canvases: zero canvas creation in the render loop.
let scratchSpriteCanvas: HTMLCanvasElement | null = null;
let scratchTintCanvas: HTMLCanvasElement | null = null;

// Dedicated reusable padded canvas for procedural town NPCs, so their varying
// sizes never thrash the player's scratch canvases.
let proceduralOutputCanvas: HTMLCanvasElement | null = null;

// Reusable pass-B mask, grown on demand (allocation only on bake-size growth).
let scratchMask: Uint8Array = new Uint8Array(0);

// Reusable procedural-NPC padded ImageData, recreated only when size changes.
let proceduralImageData: ImageData | null = null;
let proceduralImageDataW = 0;
let proceduralImageDataH = 0;

function ensureScratchMask(size: number): Uint8Array {
  if (scratchMask.length < size) {
    scratchMask = new Uint8Array(size);
  }
  return scratchMask;
}

function ensureCanvas(
  current: HTMLCanvasElement | null,
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  let canvas = current;
  if (canvas === null) {
    canvas = document.createElement('canvas');
  }
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

function ensureScratchSpriteCanvas(width: number, height: number): HTMLCanvasElement | null {
  scratchSpriteCanvas = ensureCanvas(scratchSpriteCanvas, width, height);
  return scratchSpriteCanvas;
}

function ensureScratchTintCanvas(width: number, height: number): HTMLCanvasElement | null {
  scratchTintCanvas = ensureCanvas(scratchTintCanvas, width, height);
  return scratchTintCanvas;
}

function ensureProceduralOutputCanvas(
  width: number,
  height: number,
): HTMLCanvasElement | null {
  proceduralOutputCanvas = ensureCanvas(proceduralOutputCanvas, width, height);
  return proceduralOutputCanvas;
}

const WALK_FRONT_LEG: readonly number[] = [2, 1, -1, -2, -1, 1];
const WALK_LIFT: readonly number[] = [0, 1, 2, 1, 0, 0];
const WALK_BOB: readonly number[] = [0, -1, 0, 0, -1, 0];
const WALK_FRONT_ARM: readonly number[] = [-2, -1, 1, 2, 1, -1];

/**
 * Two-tone stepped arm used by the articulated gait. Integer rectangles only,
 * so the swing reads as crisp 1px pixel-art motion instead of a blurred limb.
 */
function drawSteppedArm(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  back: boolean,
  swing: number,
): void {
  const armY = y + (swing > 0 ? 1 : 0);
  const sleeveHeight = Math.max(1, Math.round(height * 0.6));
  const handHeight = Math.max(1, height - sleeveHeight);
  ctx.fillStyle = back ? '#1e3a5f' : '#2d5a8a';
  ctx.fillRect(x, armY, width, sleeveHeight);
  ctx.fillStyle = back ? '#c9966b' : '#f0c49a';
  ctx.fillRect(x, armY + sleeveHeight, width, handHeight);
}

/**
 * Rasterises one articulated humanoid pose directly into the small target
 * scratch canvas using integer-only limb shifts (no fractional rotation, no
 * blurry smearing). `pose` is 0..5 for the six walk frames, -1 for rising and
 * -2 for falling.
 */
function rasterizeArticulatedFrame(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  targetW: number,
  targetH: number,
  pose: number,
): void {
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = false;

  const legSrcY = naturalHeight * 0.68;
  const legSrcHeight = naturalHeight - legSrcY;
  const upperSrcHeight = naturalHeight * 0.78;
  const legHeight = Math.max(3, Math.round(targetH * 0.32));
  const hipY = targetH - legHeight;
  const singleLegWidth = Math.max(2, Math.round(targetW * 0.62));
  const legX = Math.max(0, Math.floor((targetW - singleLegWidth) / 2));
  const legSrcX = naturalWidth * 0.18;
  const legSrcWidth = naturalWidth * 0.64;
  const armWidth = Math.max(2, Math.round(targetW * 0.2));
  const armHeight = Math.max(3, Math.round(targetH * 0.34));
  const torsoHeight = Math.min(targetH, hipY + 2 + Math.round(targetH * 0.06));

  let frontLeg = 0;
  let backLeg = 0;
  let frontLift = 0;
  let backLift = 0;
  let bob = 0;
  let frontArm = 0;
  let backArm = 0;

  if (pose === AIRBORNE_RISE_POSE) {
    frontLeg = -1;
    backLeg = 1;
    frontLift = 2;
    backLift = 2;
    bob = -1;
    frontArm = -2;
    backArm = 2;
  } else if (pose === AIRBORNE_FALL_POSE) {
    frontLeg = 2;
    backLeg = -2;
    frontLift = 0;
    backLift = 1;
    bob = 0;
    frontArm = 1;
    backArm = -1;
  } else {
    const frame = ((pose % 6) + 6) % 6;
    frontLeg = WALK_FRONT_LEG[frame] ?? 0;
    backLeg = -frontLeg;
    frontLift = WALK_LIFT[frame] ?? 0;
    backLift = WALK_LIFT[(frame + 3) % 6] ?? 0;
    bob = WALK_BOB[frame] ?? 0;
    frontArm = WALK_FRONT_ARM[frame] ?? 0;
    backArm = -frontArm;
  }

  const armY = Math.round(targetH * 0.24) + bob;
  const backArmX = clamp(1 + backArm, 0, Math.max(0, targetW - armWidth));
  const frontArmX = clamp(
    targetW - armWidth - 1 + frontArm,
    0,
    Math.max(0, targetW - armWidth),
  );

  // Layer order: back arm -> back leg -> front leg -> torso -> front arm.
  // Arms are tiny integer-stepped two-tone limbs (sleeve + hand) so the swing
  // never smears: exactly one crisp row/column of motion per frame.
  drawSteppedArm(ctx, backArmX, armY, armWidth, armHeight, true, backArm);
  ctx.drawImage(
    sprite,
    legSrcX,
    legSrcY,
    legSrcWidth,
    legSrcHeight,
    clamp(legX + backLeg, 0, Math.max(0, targetW - singleLegWidth)),
    hipY + bob - backLift,
    singleLegWidth,
    legHeight,
  );
  ctx.drawImage(
    sprite,
    legSrcX,
    legSrcY,
    legSrcWidth,
    legSrcHeight,
    clamp(legX + frontLeg, 0, Math.max(0, targetW - singleLegWidth)),
    hipY + bob - frontLift,
    singleLegWidth,
    legHeight,
  );
  ctx.drawImage(
    sprite,
    0,
    0,
    naturalWidth,
    upperSrcHeight,
    0,
    bob,
    targetW,
    torsoHeight,
  );
  drawSteppedArm(ctx, frontArmX, armY, armWidth, armHeight, false, frontArm);
}

function findCachedCharacterFrame(
  sprite: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  targetW: number,
  targetH: number,
  colorBands: number,
  outlineEnabled: boolean,
  pose: number,
): HTMLCanvasElement | null {
  const entries = spriteFrameCache.get(sprite as object);
  if (!entries) {
    return null;
  }
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (
      entry &&
      entry.naturalWidth === naturalWidth &&
      entry.naturalHeight === naturalHeight &&
      entry.targetW === targetW &&
      entry.targetH === targetH &&
      entry.colorBands === colorBands &&
      entry.outlineEnabled === outlineEnabled &&
      entry.pose === pose
    ) {
      return entry.canvas;
    }
  }
  return null;
}

/**
 * Bakes one crisp 16-bit + outlined frame and caches it. Returns null in SSR /
 * Vitest, on invalid source dimensions, or when the canvas cannot be read
 * (e.g. a tainted cross-origin image) so callers fall back cleanly.
 */
function getOrBakeCharacterFrame(
  sprite: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  targetW: number,
  targetH: number,
  colorBands: number,
  outlineEnabled: boolean,
  pose: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return null;
  }

  const nw = Math.max(1, Math.round(naturalWidth));
  const nh = Math.max(1, Math.round(naturalHeight));
  const tw = Math.max(1, Math.round(finiteOr(targetW, 1)));
  const th = Math.max(1, Math.round(finiteOr(targetH, 1)));
  const bands = normalizeCharacterColorBands(colorBands);

  const cached = findCachedCharacterFrame(sprite, nw, nh, tw, th, bands, outlineEnabled, pose);
  if (cached) {
    return cached;
  }

  try {
    const scratch = ensureScratchSpriteCanvas(tw, th);
    if (!scratch) {
      return null;
    }
    const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });
    if (!scratchCtx) {
      return null;
    }

    if (pose === STATIC_POSE) {
      scratchCtx.clearRect(0, 0, tw, th);
      scratchCtx.imageSmoothingEnabled = false;
      scratchCtx.drawImage(sprite, 0, 0, nw, nh, 0, 0, tw, th);
    } else {
      rasterizeArticulatedFrame(scratchCtx, sprite, nw, nh, tw, th, pose);
    }

    const source = scratchCtx.getImageData(0, 0, tw, th);
    const paddedW = tw + 2;
    const paddedH = th + 2;
    const canvas = document.createElement('canvas');
    canvas.width = paddedW;
    canvas.height = paddedH;
    const outCtx = canvas.getContext('2d');
    if (!outCtx) {
      return null;
    }

    const image = outCtx.createImageData(paddedW, paddedH);
    const mask = ensureScratchMask(paddedW * paddedH);
    // Same hard-alpha/quantise/outline pass as `processCharacterPixelBuffer`,
    // writing straight into the cached canvas' ImageData (zero frame churn).
    const ok = processCharacterPixelBufferInto(
      source.data,
      tw,
      th,
      bands,
      outlineEnabled,
      image.data,
      mask,
    );
    if (!ok) {
      return null;
    }
    outCtx.putImageData(image, 0, 0);

    // Bounded cache: a full reset is rare and keeps memory predictable.
    if (spriteFrameCacheCount >= MAX_CACHED_CHARACTER_FRAMES) {
      spriteFrameCache = new WeakMap<object, CharacterFrameCacheEntry[]>();
      spriteFrameCacheCount = 0;
    }
    let entries = spriteFrameCache.get(sprite as object);
    if (!entries) {
      entries = [];
      spriteFrameCache.set(sprite as object, entries);
    }
    entries.push({
      naturalWidth: nw,
      naturalHeight: nh,
      targetW: tw,
      targetH: th,
      colorBands: bands,
      outlineEnabled,
      pose,
      canvas,
    });
    spriteFrameCacheCount += 1;

    return canvas;
  } catch {
    // Tainted canvas / detached image / exotic CanvasImageSource: let the
    // renderer use its original drawing path.
    return null;
  }
}

/**
 * Downsamples `sprite` onto `targetW x targetH` with forced nearest-neighbour,
 * runs the 16-bit quantiser + outline pass and caches the finished, padded
 * `(targetW + 2) x (targetH + 2)` canvas. Zero pixel work on cache hits.
 */
export function getOrBakePixelCharacterSprite(
  sprite: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  targetW: number,
  targetH: number,
  colorBands: number,
  outlineEnabled: boolean,
): HTMLCanvasElement | null {
  return getOrBakeCharacterFrame(
    sprite,
    naturalWidth,
    naturalHeight,
    targetW,
    targetH,
    colorBands,
    outlineEnabled,
    STATIC_POSE,
  );
}

/** Applies the soft source-atop wash, then blits at integer coordinates. */
function blitCharacterCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  destX: number,
  destY: number,
  facing: 1 | -1,
  tint: CharacterAmbientTint,
): void {
  let source: CanvasImageSource = canvas;

  if (tint.alpha > 0.015) {
    const tintCanvas = ensureScratchTintCanvas(canvas.width, canvas.height);
    if (tintCanvas) {
      const tintCtx = tintCanvas.getContext('2d');
      if (tintCtx) {
        tintCtx.globalCompositeOperation = 'source-over';
        tintCtx.imageSmoothingEnabled = false;
        tintCtx.clearRect(0, 0, canvas.width, canvas.height);
        tintCtx.drawImage(canvas, 0, 0);
        tintCtx.globalCompositeOperation = 'source-atop';
        tintCtx.fillStyle = `rgba(${tint.r}, ${tint.g}, ${tint.b}, ${tint.alpha.toFixed(3)})`;
        tintCtx.fillRect(0, 0, canvas.width, canvas.height);
        tintCtx.globalCompositeOperation = 'source-over';
        source = tintCanvas;
      }
    }
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (facing === -1) {
    ctx.translate(destX + canvas.width, destY);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0);
  } else {
    ctx.drawImage(source, destX, destY);
  }
  ctx.restore();
}

function walkFrameFor(animTimer: number): number {
  const phase = finiteOr(animTimer, 0) * 9.5;
  if (!Number.isFinite(phase)) {
    return 0;
  }
  const wrapped = ((phase % 6) + 6) % 6;
  return Math.min(5, Math.floor(wrapped));
}

/**
 * Pixel-snapped articulated character drawer for the player sprite.
 *
 * Returns `false` when the shader is disabled (or no canvas is available) so
 * `Renderer.ts` can cleanly fall back to its original drawing path. Returns
 * `true` once a crisp frame has been blitted.
 */
export function drawPixelArticulatedHumanoid(
  ctx: CanvasRenderingContext2D,
  sprite: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  cx: number,
  bottomY: number,
  drawWidth: number,
  drawHeight: number,
  facing: 1 | -1,
  moving: boolean,
  onGround: boolean,
  vy: number,
  animTimer: number,
  state: GameState,
  emitters?: readonly LightEmitterTile[],
  settings: CharacterPixelShaderSettingsView = getGraphicsSettings(),
): boolean {
  if (settings.pixelCharacterShaderEnabled === false) {
    return false;
  }
  if (typeof document === 'undefined') {
    return false;
  }

  const targetW = Math.max(12, Math.round(finiteOr(drawWidth, 12)));
  const targetH = Math.max(20, Math.round(finiteOr(drawHeight, 20)));
  const snapX = Math.round(finiteOr(cx, 0));
  const snapBottomY = Math.round(finiteOr(bottomY, 0));
  const bands = normalizeCharacterColorBands(
    settings.characterColorBands ?? DEFAULT_COLOR_BANDS,
  );
  const outlineEnabled = settings.characterOutlineEnabled ?? true;

  let frame: HTMLCanvasElement | null;
  let breath = 0;
  if (!moving && onGround) {
    frame = getOrBakeCharacterFrame(
      sprite,
      naturalWidth,
      naturalHeight,
      targetW,
      targetH,
      bands,
      outlineEnabled,
      STATIC_POSE,
    );
    breath = Math.sin(finiteOr(animTimer, 0) * 2.2) > 0.65 ? -1 : 0;
  } else {
    const pose = !onGround
      ? vy < 0
        ? AIRBORNE_RISE_POSE
        : AIRBORNE_FALL_POSE
      : walkFrameFor(animTimer);
    frame = getOrBakeCharacterFrame(
      sprite,
      naturalWidth,
      naturalHeight,
      targetW,
      targetH,
      bands,
      outlineEnabled,
      pose,
    );
  }

  if (!frame) {
    return false;
  }

  const destX = snapX - Math.floor(targetW / 2) - 1;
  const destY = snapBottomY - targetH - 1 + breath;
  const tint = computeCharacterAmbientTint(
    state,
    snapX,
    snapBottomY - targetH * 0.5,
    emitters,
    settings,
  );
  blitCharacterCanvas(ctx, frame, destX, destY, facing, tint);
  return true;
}

/**
 * Draws a procedural town NPC through the exact same 16-bit quantiser, 1px
 * cool-dark outline and soft source-atop environmental wash. `drawFn` receives
 * a reusable padded scratch context plus the local origin to draw at.
 *
 * Returns `false` when the shader is disabled so callers can fall back.
 */
export function drawPixelShadedProceduralCharacter(
  ctx: CanvasRenderingContext2D,
  drawFn: (offCtx: CanvasRenderingContext2D, localX: number, localY: number) => void,
  worldX: number,
  worldY: number,
  width: number,
  height: number,
  state: GameState,
  emitters?: readonly LightEmitterTile[],
  settings: CharacterPixelShaderSettingsView = getGraphicsSettings(),
): boolean {
  if (settings.pixelCharacterShaderEnabled === false) {
    return false;
  }
  if (typeof document === 'undefined') {
    return false;
  }

  const pad = 6;
  const w = Math.max(1, Math.round(finiteOr(width, 1)));
  const h = Math.max(1, Math.round(finiteOr(height, 1)));
  const paddedW = w + pad * 2;
  const paddedH = h + pad * 2;
  const bands = normalizeCharacterColorBands(
    settings.characterColorBands ?? DEFAULT_COLOR_BANDS,
  );
  const outlineEnabled = settings.characterOutlineEnabled ?? true;

  const scratch = ensureScratchSpriteCanvas(paddedW, paddedH);
  if (!scratch) {
    return false;
  }
  const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });
  if (!scratchCtx) {
    return false;
  }
  scratchCtx.clearRect(0, 0, paddedW, paddedH);
  scratchCtx.imageSmoothingEnabled = false;
  drawFn(scratchCtx, pad, pad);

  const source = scratchCtx.getImageData(0, 0, paddedW, paddedH);

  const output = ensureProceduralOutputCanvas(paddedW + 2, paddedH + 2);
  if (!output) {
    return false;
  }
  const outCtx = output.getContext('2d');
  if (!outCtx) {
    return false;
  }

  const outW = paddedW + 2;
  const outH = paddedH + 2;
  if (!proceduralImageData || proceduralImageDataW !== outW || proceduralImageDataH !== outH) {
    proceduralImageData = outCtx.createImageData(outW, outH);
    proceduralImageDataW = outW;
    proceduralImageDataH = outH;
  }
  const imageData = proceduralImageData;
  if (!imageData) {
    return false;
  }
  const mask = ensureScratchMask(outW * outH);
  const ok = processCharacterPixelBufferInto(
    source.data,
    paddedW,
    paddedH,
    bands,
    outlineEnabled,
    imageData.data,
    mask,
  );
  if (!ok) {
    return false;
  }
  outCtx.putImageData(imageData, 0, 0);

  const snapX = Math.round(finiteOr(worldX, 0));
  const snapY = Math.round(finiteOr(worldY, 0));
  const tint = computeCharacterAmbientTint(
    state,
    snapX + w * 0.5,
    snapY + h * 0.5,
    emitters,
    settings,
  );
  if (tint.alpha > 0.015) {
    outCtx.save();
    outCtx.globalCompositeOperation = 'source-atop';
    outCtx.fillStyle = `rgba(${tint.r}, ${tint.g}, ${tint.b}, ${tint.alpha.toFixed(3)})`;
    outCtx.fillRect(0, 0, outW, outH);
    outCtx.restore();
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(output, snapX - pad - 1, snapY - pad - 1);
  ctx.restore();
  return true;
}
