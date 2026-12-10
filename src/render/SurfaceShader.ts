/**
 * SurfaceShader — Wave 1B of terraria-demo v2.3.0.
 *
 * Procedural surface noise, spatial roughness variation and soft light-reactive
 * rim lighting for characters / core world objects.
 *
 * Everything here is deterministic (integer hashing + value-noise only), so a
 * re-baked chunk is always pixel-identical to the chunk it replaces. The inner
 * loops never allocate arrays or records; alpha ramps are precomputed into
 * string tables and painted through integer-snapped rectangles.
 */

import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType, WallType } from '../types';
import type { GameState, PylonBiome, WorldData } from '../types';
import type { LightEmitterTile } from './DynamicLighting';
import { getGraphicsSettings } from './GraphicsSettings';
import { isFramableTerrainTile } from './TerrariaVisuals';
import { sampleCombinedTileLight } from './WaterVisuals';
import { getBiomeAtTile } from './parallax';
import { computeRainOvercastFactor } from '../systems/WeatherSystem';

/** Narrow structural view of the Wave 1A settings, all fields optional. */
export interface SurfaceShaderSettingsView {
  readonly surfaceNoiseStrength?: number;
  readonly roughnessVariation?: number;
  readonly rimLightEnabled?: boolean;
  readonly rimLightStrength?: number;
  readonly sunWarmth?: number;
  readonly shadowCoolness?: number;
}

const DEFAULT_NOISE_STRENGTH = 0.72;
const DEFAULT_ROUGHNESS_VARIATION = 0.95;
const DEFAULT_RIM_LIGHT_STRENGTH = 0.88;
const DEFAULT_SUN_WARMTH = 0.72;
const DEFAULT_SHADOW_COOLNESS = 0.78;

/* -------------------------------------------------------------------------- */
/* Small numeric helpers                                                      */
/* -------------------------------------------------------------------------- */

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

/** Reads a finite optional tuning value, falling back safely on garbage. */
function settingNumber(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
}

/** Quintic fade used by value noise: t^3 * (t * (t * 6 - 15) + 10). */
function quinticFade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/* -------------------------------------------------------------------------- */
/* 1. Continuous 2D procedural noise & multi-octave fBm                       */
/* -------------------------------------------------------------------------- */

/**
 * Fast deterministic integer lattice hash returning a stable value in [0, 1].
 * No `Math.random()`, so world re-bakes are pixel-identical.
 */
export function hash2D(ix: number, iy: number, seed: number): number {
  let h =
    Math.imul(ix | 0, 0x27d4eb2d) ^
    Math.imul(iy | 0, 0x165667b1) ^
    Math.imul(seed | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Smoothly interpolated 2D value noise in [0, 1].
 *
 * Lattice coordinates are the integer world positions, so the field is
 * continuous across tile, chunk and camera boundaries — neighbouring chunks
 * sample the exact same lattice and fade curve.
 */
export function valueNoise2D(wx: number, wy: number, seed = 0): number {
  const x0 = Math.floor(wx);
  const y0 = Math.floor(wy);
  const fx = quinticFade(wx - x0);
  const fy = quinticFade(wy - y0);

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x0 + 1, y0, seed);
  const n01 = hash2D(x0, y0 + 1, seed);
  const n11 = hash2D(x0 + 1, y0 + 1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/**
 * Multi-octave fractal Brownian motion in [0, 1].
 *
 * `octaves` is clamped to 1..4 (default 3), lacunarity is 2.03 and gain 0.5.
 * Each octave is offset in world space so the layers decorrelate instead of
 * repeating the same lattice pattern.
 */
export function fbmNoise2D(wx: number, wy: number, octaves = 3, seed = 0): number {
  const octaveCount = clamp(Math.round(octaves), 1, 4);
  let amplitude = 1;
  let total = 0;
  let normalization = 0;
  let x = wx;
  let y = wy;

  for (let i = 0; i < octaveCount; i += 1) {
    total += valueNoise2D(x, y, seed + i * 1013) * amplitude;
    normalization += amplitude;
    amplitude *= 0.5;
    x = x * 2.03 + 19.19;
    y = y * 2.03 + 7.73;
  }

  return normalization > 0 ? clamp01(total / normalization) : 0.5;
}

/* -------------------------------------------------------------------------- */
/* 2. Spatial roughness field                                                 */
/* -------------------------------------------------------------------------- */

export type WallSurfaceKind = 'wood' | 'dungeon' | 'cavern';

/**
 * Material-authentic physical base roughness in [0.15, 0.96].
 *
 * Smoother values are reflective (ice, gems, polished ores) and rougher values
 * absorb light (dirt, sand, ash) — this is what keeps every tile from reading
 * as plastic.
 */
export function getBaseTileRoughness(tile: TileType): number {
  switch (tile) {
    case TileType.FrozenIceBrick:
      // High specular crystalline smoothness: colder and glassier than ice.
      return 0.14;
    case TileType.IceBlock:
      return 0.18;
    case TileType.CursedEbonstone:
      // Cursed mineral sheen: polished obsidian-like facets.
      return 0.3;
    case TileType.GemOre:
    case TileType.LifeCrystal:
    case TileType.SunplateBlock:
      return 0.26;
    case TileType.GoldOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
    case TileType.DemoniteOre:
    case TileType.Hellstone:
      return 0.34;
    case TileType.CopperOre:
    case TileType.IronOre:
      return 0.42;
    case TileType.DungeonBrick:
    case TileType.ObsidianBrick:
      return 0.58;
    case TileType.Wood:
    case TileType.Platform:
    case TileType.Workbench:
    case TileType.ChestTile:
    case TileType.StorageChest:
      return 0.64;
    case TileType.HiveBlock:
      // Waxy honeycomb: matte with a soft waxy sheen.
      return 0.62;
    case TileType.HardenedSandstone:
      // Compacted desert stone: slightly smoother than loose sandstone.
      return 0.7;
    case TileType.Stone:
    case TileType.Ebonstone:
    case TileType.SandstoneBlock:
      return 0.74;
    case TileType.Grass:
    case TileType.JungleGrass:
    case TileType.CorruptGrass:
    case TileType.GlowingMushroomGrass:
      return 0.78;
    case TileType.SnowBlock:
    case TileType.CloudBlock:
      return 0.8;
    case TileType.SandBlock:
      return 0.84;
    case TileType.Dirt:
    case TileType.MudBlock:
    case TileType.Ash:
      return 0.88;
    default:
      return 0.78;
  }
}

/**
 * Continuous 2-octave roughness perturbation.
 *
 * Macro moisture / wear patches (`wx * 0.14`) and micro-facet grain
 * (`wx * 0.58`) are both centred around zero, scaled by the live variation
 * setting and then clamped into the physically plausible [0.08, 0.98] band.
 */
export function sampleSurfaceRoughness(
  wx: number,
  wy: number,
  baseRoughness: number,
  roughnessVariation: number,
): number {
  const base = clamp(baseRoughness, 0.08, 0.98);
  const variation = clamp(roughnessVariation, 0, 1.5);
  if (variation <= 0.01) {
    return base;
  }

  const moisture = fbmNoise2D(wx * 0.14, wy * 0.14, 2, 701) - 0.5;
  const grain = fbmNoise2D(wx * 0.58, wy * 0.58, 2, 907) - 0.5;
  const perturbation = (moisture * 0.68 + grain * 0.32) * variation * 0.34;
  return clamp(base + perturbation, 0.08, 0.98);
}

/* -------------------------------------------------------------------------- */
/* Precomputed alpha ramps (zero per-pixel string allocation)                  */
/* -------------------------------------------------------------------------- */

const ALPHA_STEPS = 32;

function makeAlphaTable(r: number, g: number, b: number): readonly string[] {
  const table: string[] = [];
  for (let i = 0; i <= ALPHA_STEPS; i += 1) {
    table.push(`rgba(${r}, ${g}, ${b}, ${(i / ALPHA_STEPS).toFixed(3)})`);
  }
  return table;
}

function alphaStyle(table: readonly string[], alpha: number): string {
  if (alpha <= 0) {
    return table[0];
  }
  return table[Math.round(clamp01(alpha) * ALPHA_STEPS)];
}

const COOL_MINERAL = makeAlphaTable(10, 14, 28);
const WARM_MINERAL = makeAlphaTable(255, 244, 214);
const SPECULAR_CATCH = makeAlphaTable(255, 250, 232);
const MATTE_RECESS = makeAlphaTable(8, 12, 24);

const WALL_WOOD_DAMP = makeAlphaTable(22, 34, 26);
const WALL_WOOD_SATIN = makeAlphaTable(236, 204, 152);
const WALL_DUNGEON_DAMP = makeAlphaTable(8, 14, 28);
const WALL_DUNGEON_PALE = makeAlphaTable(150, 175, 200);
const WALL_CAVERN_DARK = makeAlphaTable(8, 12, 22);
const WALL_CAVERN_MINERAL = makeAlphaTable(118, 158, 168);

const SUN_SHEEN = makeAlphaTable(255, 243, 207);
const EMITTER_WARM = makeAlphaTable(255, 214, 150);
const EMITTER_LAVA = makeAlphaTable(253, 186, 116);
const EMITTER_CYAN = makeAlphaTable(150, 220, 255);
const EMITTER_EMERALD = makeAlphaTable(134, 239, 172);
const EMITTER_PINK = makeAlphaTable(251, 207, 232);

const WALL_TABLES: Record<
  WallSurfaceKind,
  { readonly damp: readonly string[]; readonly pale: readonly string[] }
> = {
  wood: { damp: WALL_WOOD_DAMP, pale: WALL_WOOD_SATIN },
  dungeon: { damp: WALL_DUNGEON_DAMP, pale: WALL_DUNGEON_PALE },
  cavern: { damp: WALL_CAVERN_DARK, pale: WALL_CAVERN_MINERAL },
};

function paintRect(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

/* -------------------------------------------------------------------------- */
/* 3. Baked ground tile procedural noise & roughness facets                   */
/* -------------------------------------------------------------------------- */

/**
 * Bakes multi-tile fBm albedo weathering plus a 4×4 grid of micro-facets onto a
 * single 16×16 terrain tile. Neighbouring dirt/stone/brick tiles sample a
 * continuous world-space field, so no two tiles read as exact copies.
 */
export function applyTileProceduralNoiseAndRoughness(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  settings: SurfaceShaderSettingsView = getGraphicsSettings(),
): void {
  if (!isFramableTerrainTile(tile)) {
    return;
  }
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }

  const noiseStrength = settingNumber(
    settings.surfaceNoiseStrength,
    DEFAULT_NOISE_STRENGTH,
    0,
    1.5,
  );
  const roughnessVar = settingNumber(
    settings.roughnessVariation,
    DEFAULT_ROUGHNESS_VARIATION,
    0,
    1.5,
  );
  if (noiseStrength <= 0.01 && roughnessVar <= 0.01) {
    return;
  }

  const x = Math.round(screenX);
  const y = Math.round(screenY);
  const baseRough = getBaseTileRoughness(tile);

  // Art Director Fix #1: completely enclosed interior tiles keep their macro
  // mottling but mute the bright micro-specular catch-lights so buried stone
  // never reads as noisy white/blue TV static. Every exposed edge keeps full
  // crisp micro-facet sheen.
  const enclosedInterior =
    tileIsSolidAt(world, tx, ty - 1) &&
    tileIsSolidAt(world, tx, ty + 1) &&
    tileIsSolidAt(world, tx - 1, ty) &&
    tileIsSolidAt(world, tx + 1, ty);
  const microSpecularScale = enclosedInterior ? 0.3 : 1;

  // Macro fBm albedo variation: organic patches spanning roughly 3–5 tiles.
  if (noiseStrength > 0.01) {
    const macro = fbmNoise2D(tx * 0.28, ty * 0.28, 3, 101);
    const mid = valueNoise2D(tx * 0.85, ty * 0.85, 207);
    const delta = ((macro - 0.5) * 0.72 + (mid - 0.5) * 0.28) * noiseStrength;

    if (delta < -0.04) {
      const alpha = Math.min(0.16, Math.abs(delta) * 0.7 + 0.008);
      paintRect(ctx, alphaStyle(COOL_MINERAL, alpha), x, y, TILE_SIZE, TILE_SIZE);
    } else if (delta > 0.04) {
      const alpha = Math.min(0.16, delta * 0.7 + 0.008);
      paintRect(ctx, alphaStyle(WARM_MINERAL, alpha), x, y, TILE_SIZE, TILE_SIZE);
    }
  }

  // 4×4 sub-tile grid of 4px cells: grain speckle + roughness facets.
  for (let cy = 0; cy < 4; cy += 1) {
    for (let cx = 0; cx < 4; cx += 1) {
      const wx = tx + (cx + 0.5) * 0.25;
      const wy = ty + (cy + 0.5) * 0.25;
      const grain = valueNoise2D(wx * 2.1, wy * 2.1, 313);
      const rough = sampleSurfaceRoughness(wx, wy, baseRough, roughnessVar);

      const cellX = x + cx * 4;
      const cellY = y + cy * 4;

      // Subtle tonal speck so neighbouring tiles never look cloned.
      if (noiseStrength > 0.01) {
        const deviation = Math.abs(grain - 0.5);
        if (deviation > 0.14) {
          const alpha = Math.min(0.11, 0.04 + (deviation - 0.14) * 0.2);
          const table = grain < 0.5 ? COOL_MINERAL : WARM_MINERAL;
          if (deviation > 0.28) {
            paintRect(ctx, alphaStyle(table, alpha), cellX + 1, cellY + 1, 2, 2);
          } else {
            paintRect(ctx, alphaStyle(table, alpha), cellX, cellY, 4, 4);
          }
        }
      }

      // Roughness micro-facet: smooth patches glint selectively.
      if (rough < baseRough - 0.07 || rough < 0.44) {
        const glossy = baseRough < 0.66;
        const cap = glossy ? 0.18 : 0.09;
        const smoothness = clamp01(1 - rough);
        const alpha =
          Math.min(cap, 0.05 + smoothness * 0.24) * microSpecularScale;
        const width = grain > 0.5 ? 3 : 2;
        paintRect(
          ctx,
          alphaStyle(SPECULAR_CATCH, alpha),
          cellX + 1,
          cellY + 1,
          width,
          1,
        );
      }

      // Roughness micro-facet: matte pockets absorb light.
      if (rough > baseRough + 0.09) {
        const alpha = Math.min(0.13, 0.05 + (rough - baseRough) * 0.32);
        paintRect(ctx, alphaStyle(MATTE_RECESS, alpha), cellX + 1, cellY + 2, 3, 2);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 4. Baked background wall procedural noise & roughness                      */
/* -------------------------------------------------------------------------- */

function wallBaseRoughness(kind: WallSurfaceKind): number {
  switch (kind) {
    case 'wood':
      return 0.64;
    case 'dungeon':
      return 0.58;
    case 'cavern':
    default:
      return 0.72;
  }
}

/**
 * Breaks up large repeating expanses of WoodWall, DungeonWall and stratified
 * cavern backdrops with dampness/aging washes and wall-specific facets.
 */
export function applyWallProceduralNoiseAndRoughness(
  ctx: CanvasRenderingContext2D,
  wallKind: WallSurfaceKind,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  settings: SurfaceShaderSettingsView = getGraphicsSettings(),
): void {
  const noiseStrength = settingNumber(
    settings.surfaceNoiseStrength,
    DEFAULT_NOISE_STRENGTH,
    0,
    1.5,
  );
  const roughnessVar = settingNumber(
    settings.roughnessVariation,
    DEFAULT_ROUGHNESS_VARIATION,
    0,
    1.5,
  );
  if (noiseStrength <= 0.01 && roughnessVar <= 0.01) {
    return;
  }

  const x = Math.round(screenX);
  const y = Math.round(screenY);
  const baseRough = wallBaseRoughness(wallKind);
  const tables = WALL_TABLES[wallKind];

  // Macro multi-tile dampness / aging wash spanning 4–6 wall tiles.
  if (noiseStrength > 0.01) {
    const macro = fbmNoise2D(tx * 0.22, ty * 0.22, 3, 419);
    const delta = (macro - 0.5) * noiseStrength;
    if (delta < -0.015) {
      const alpha = Math.min(0.13, Math.abs(delta) * 0.55 + 0.006);
      paintRect(ctx, alphaStyle(tables.damp, alpha), x, y, TILE_SIZE, TILE_SIZE);
    } else if (delta > 0.015) {
      const alpha = Math.min(0.12, delta * 0.55 + 0.006);
      paintRect(ctx, alphaStyle(tables.pale, alpha), x, y, TILE_SIZE, TILE_SIZE);
    }
  }

  if (wallKind === 'wood') {
    // Horizontal plank grain: satin varnish vs dry matte fibers.
    for (let row = 0; row < 4; row += 1) {
      const wy = ty + (row + 0.5) * 0.25;
      const grain = valueNoise2D(tx * 1.9 + row * 0.37, wy * 1.9, 523);
      const rough = sampleSurfaceRoughness(tx + 0.5, wy, baseRough, roughnessVar);
      const start = 1 + Math.floor(grain * 7);
      const length = grain > 0.5 ? 6 : 4;
      const rowY = y + row * 4 + 1;
      const satin = rough < baseRough - 0.04 || grain > 0.72;
      if (satin) {
        const alpha = Math.min(0.11, 0.03 + (baseRough - rough) * 0.22);
        paintRect(ctx, alphaStyle(WALL_WOOD_SATIN, alpha), x + start, rowY, length, 1);
      } else {
        const alpha = Math.min(0.08, 0.02 + (rough - baseRough) * 0.18);
        paintRect(ctx, alphaStyle(WALL_WOOD_DAMP, alpha), x + start, rowY, length, 1);
      }
    }
  } else if (wallKind === 'dungeon') {
    // Weathered cold slate bricks with damp sheen dots and micro-pitting.
    for (let by = 0; by < 2; by += 1) {
      for (let bx = 0; bx < 2; bx += 1) {
        const wx = tx + (bx + 0.5) * 0.5;
        const wy = ty + (by + 0.5) * 0.5;
        const tone = valueNoise2D(wx * 1.35, wy * 1.35, 631);
        const rough = sampleSurfaceRoughness(wx, wy, baseRough, roughnessVar);
        const cellX = x + bx * 8;
        const cellY = y + by * 8;

        if (tone < 0.4) {
          const alpha = Math.min(0.09, (0.4 - tone) * 0.22);
          paintRect(ctx, alphaStyle(WALL_DUNGEON_DAMP, alpha), cellX, cellY, 8, 8);
        } else if (tone > 0.62) {
          const alpha = Math.min(0.07, (tone - 0.62) * 0.2);
          paintRect(ctx, alphaStyle(WALL_DUNGEON_PALE, alpha), cellX, cellY, 8, 8);
        }

        if (rough < 0.5) {
          const dot = valueNoise2D(wx * 3.2, wy * 3.2, 641);
          const alpha = Math.min(0.10, 0.03 + (0.5 - rough) * 0.18);
          paintRect(
            ctx,
            alphaStyle(WALL_DUNGEON_PALE, alpha),
            cellX + 2 + Math.floor(dot * 4),
            cellY + 2 + Math.floor(dot * 3),
            2,
            1,
          );
        }

        if (rough > baseRough + 0.07) {
          const pit = valueNoise2D(wx * 4.1, wy * 4.1, 733);
          const alpha = Math.min(0.12, 0.04 + (rough - baseRough) * 0.24);
          paintRect(
            ctx,
            alphaStyle(WALL_DUNGEON_DAMP, alpha),
            cellX + 2 + Math.floor(pit * 5),
            cellY + 2 + Math.floor(pit * 4),
            1,
            1,
          );
          paintRect(
            ctx,
            alphaStyle(WALL_DUNGEON_DAMP, alpha * 0.7),
            cellX + 4 + Math.floor(pit * 3),
            cellY + 4 + Math.floor(pit * 2),
            1,
            1,
          );
        }
      }
    }
  } else {
    // Cavern: geological mineral strata mottling plus damp specular flecks.
    for (let by = 0; by < 2; by += 1) {
      for (let bx = 0; bx < 2; bx += 1) {
        const wx = tx + (bx + 0.5) * 0.5;
        const wy = ty + (by + 0.5) * 0.5;
        const strata = fbmNoise2D(wx * 0.7, wy * 0.7, 2, 811);
        const rough = sampleSurfaceRoughness(wx, wy, baseRough, roughnessVar);
        const cellX = x + bx * 8;
        const cellY = y + by * 8;
        const delta = (strata - 0.5) * noiseStrength;

        if (delta < -0.01) {
          const alpha = Math.min(0.11, Math.abs(delta) * 0.42);
          paintRect(ctx, alphaStyle(WALL_CAVERN_DARK, alpha), cellX, cellY, 8, 8);
        } else if (delta > 0.01) {
          const alpha = Math.min(0.09, delta * 0.4);
          paintRect(ctx, alphaStyle(WALL_CAVERN_MINERAL, alpha), cellX, cellY, 8, 8);
        }

        // Thin stratified seam across the cell.
        const seam = valueNoise2D(wx * 2.3, wy * 2.3, 821);
        const seamY = cellY + 1 + Math.floor(seam * 5);
        paintRect(
          ctx,
          alphaStyle(WALL_CAVERN_MINERAL, 0.04 + seam * 0.03),
          cellX + 1,
          seamY,
          6,
          1,
        );

        if (rough < baseRough - 0.08 || rough < 0.44) {
          const fleck = valueNoise2D(wx * 3.7, wy * 3.7, 839);
          const alpha = Math.min(0.12, 0.04 + clamp01(1 - rough) * 0.16);
          paintRect(
            ctx,
            alphaStyle(WALL_CAVERN_MINERAL, alpha),
            cellX + 2 + Math.floor(fleck * 4),
            cellY + 2 + Math.floor(fleck * 4),
            2,
            1,
          );
        }
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 5. Dynamic roughness-modulated directional sheen pass                      */
/* -------------------------------------------------------------------------- */

interface EmitterProbe {
  found: boolean;
  dx: number;
  dy: number;
  distSq: number;
  tile: TileType;
}

/** Reused probe scratch so the per-tile scan stays allocation free. */
const emitterProbe: EmitterProbe = {
  found: false,
  dx: 0,
  dy: 0,
  distSq: 0,
  tile: TileType.Air,
};

function probeNearestEmitter(
  emitters: readonly LightEmitterTile[],
  tx: number,
  ty: number,
  maxTiles: number,
): void {
  emitterProbe.found = false;
  emitterProbe.distSq = maxTiles * maxTiles;
  const maxSq = maxTiles * maxTiles;

  for (let i = 0; i < emitters.length; i += 1) {
    const emitter = emitters[i];
    const dx = emitter.tx - tx;
    const dy = emitter.ty - ty;
    const distSq = dx * dx + dy * dy;
    if (distSq <= maxSq && (!emitterProbe.found || distSq < emitterProbe.distSq)) {
      emitterProbe.found = true;
      emitterProbe.dx = dx;
      emitterProbe.dy = dy;
      emitterProbe.distSq = distSq;
      emitterProbe.tile = emitter.tile;
    }
  }
}

function emitterSheenTable(tile: TileType): readonly string[] {
  switch (tile) {
    case TileType.LavaTile:
    case TileType.Hellstone:
      return EMITTER_LAVA;
    case TileType.GlowingMushroom:
    case TileType.GlowingMushroomGrass:
      return EMITTER_EMERALD;
    case TileType.LifeCrystal:
      return EMITTER_PINK;
    case TileType.GemOre:
      return EMITTER_CYAN;
    case TileType.Torch:
    case TileType.Campfire:
    default:
      return EMITTER_WARM;
  }
}

function wallRoughnessFor(wall: WallType): number {
  switch (wall) {
    case WallType.WoodWall:
      return 0.62;
    case WallType.DungeonWall:
      return 0.56;
    default:
      return 0.7;
  }
}

function tileIsSolidAt(world: WorldData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return false;
  }
  const tile = world.tiles[ty * world.width + tx] as TileType;
  return TILE_DEFS[tile].solid;
}

/**
 * Directional roughness-modulated sheen.
 *
 * Only genuinely smooth patches (`smoothness > 0.26`) react — damp, metallic
 * and semi-glossy facets pick up sun grazing or a crisp micro-streak aimed at a
 * nearby torch/campfire/lava emitter. Alpha stays at or below 0.34 so surfaces
 * feel tactile rather than glowing plastic.
 */
export function drawRoughnessSpecularPass(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  emitters: readonly LightEmitterTile[],
  nowMs: number,
  settings: SurfaceShaderSettingsView = getGraphicsSettings(),
): void {
  const roughnessVar = settingNumber(
    settings.roughnessVariation,
    DEFAULT_ROUGHNESS_VARIATION,
    0,
    1.5,
  );
  if (roughnessVar <= 0.01) {
    return;
  }

  const world = state.world;
  const tiles = world.tiles;
  const walls = world.walls;
  const scanStartTx = Math.max(0, startTx);
  const scanEndTx = Math.min(world.width - 1, endTx);
  const scanStartTy = Math.max(0, startTy);
  const scanEndTy = Math.min(world.height - 1, endTy);
  if (scanStartTx > scanEndTx || scanStartTy > scanEndTy) {
    return;
  }

  const dayTime = clamp01(state.time.dayTime);
  const sunPhase = dayTime < 0.6 ? Math.sin((dayTime / 0.6) * Math.PI) : 0;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let ty = scanStartTy; ty <= scanEndTy; ty += 1) {
    const rowOffset = ty * world.width;
    for (let tx = scanStartTx; tx <= scanEndTx; tx += 1) {
      const tile = tiles[rowOffset + tx] as TileType;
      const solid = TILE_DEFS[tile].solid;
      const isWallCandidate = !solid;
      let baseRough: number;

      if (solid) {
        const exposed =
          !tileIsSolidAt(world, tx - 1, ty) ||
          !tileIsSolidAt(world, tx + 1, ty) ||
          !tileIsSolidAt(world, tx, ty - 1) ||
          !tileIsSolidAt(world, tx, ty + 1);
        if (!exposed) {
          continue;
        }
        baseRough = getBaseTileRoughness(tile);
      } else {
        if (tile !== TileType.Air || walls === undefined) {
          continue;
        }
        const wall = walls[rowOffset + tx] as WallType;
        if (wall === WallType.None) {
          continue;
        }
        baseRough = wallRoughnessFor(wall);
      }

      const rough = sampleSurfaceRoughness(tx + 0.5, ty + 0.5, baseRough, roughnessVar);
      const smoothness = Math.max(0, 1 - rough);
      if (smoothness <= 0.26) {
        continue;
      }

      probeNearestEmitter(emitters, tx, ty, 7);
      if (isWallCandidate && !emitterProbe.found) {
        continue;
      }

      const spec = smoothness * smoothness * 0.42 * roughnessVar;
      const light = clamp01(sampleCombinedTileLight(state, tx, ty));
      const screenX = Math.round(tx * TILE_SIZE);
      const screenY = Math.round(ty * TILE_SIZE);

      if (solid && sunPhase > 0) {
        const topExposed = !tileIsSolidAt(world, tx, ty - 1);
        if (topExposed) {
          const lightGain = clamp01((light - 0.15) / 0.85);
          const alpha = Math.min(0.34, spec * lightGain * sunPhase * 1.15);
          if (alpha > 0.008) {
            paintRect(ctx, alphaStyle(SUN_SHEEN, alpha), screenX + 3, screenY, 10, 1);
            paintRect(
              ctx,
              alphaStyle(SUN_SHEEN, alpha * 0.45),
              screenX + 5,
              screenY + 1,
              6,
              1,
            );
          }
        }
      }

      if (emitterProbe.found) {
        const dist = Math.sqrt(emitterProbe.distSq);
        const proximity = clamp01(1 - dist / 7);
        const shimmer = 0.94 + 0.06 * Math.sin(nowMs * 0.004 + tx * 0.9 + ty * 0.7);
        const table = emitterSheenTable(emitterProbe.tile);
        const lightGain = 0.4 + 0.6 * light;
        const alpha = Math.min(0.34, spec * proximity * 1.25 * shimmer * lightGain);
        if (alpha > 0.008) {
          const dx = emitterProbe.dx;
          const dy = emitterProbe.dy;
          if (Math.abs(dx) >= Math.abs(dy)) {
            const edgeX = dx < 0 ? screenX : screenX + TILE_SIZE - 2;
            paintRect(ctx, alphaStyle(table, alpha), edgeX, screenY + 4, 2, 8);
            paintRect(
              ctx,
              alphaStyle(table, alpha * 0.55),
              edgeX + (dx < 0 ? 2 : -2),
              screenY + 5,
              1,
              6,
            );
          } else {
            const edgeY = dy < 0 ? screenY : screenY + TILE_SIZE - 1;
            paintRect(ctx, alphaStyle(table, alpha), screenX + 4, edgeY, 8, 1);
            paintRect(
              ctx,
              alphaStyle(table, alpha * 0.55),
              screenX + 5,
              edgeY + (dy < 0 ? 1 : -1),
              6,
              1,
            );
          }
        }
      }
    }
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* 6. Soft light-reactive silhouette rim light                                */
/* -------------------------------------------------------------------------- */

export interface RimLightProfile {
  readonly dirX: number; // -1..1 (side of rim highlight)
  readonly dirY: number; // -1..1 (usually -0.75..0 upper rim)
  readonly color: string; // rgba-ready hex e.g. '#fef3c7'
  readonly intensity: number; // 0..1
}

function emitterRimColor(tile: TileType): string {
  switch (tile) {
    case TileType.Torch:
      return '#fef3c7';
    case TileType.Campfire:
    case TileType.LavaTile:
      return '#fed7aa';
    case TileType.LifeCrystal:
      return '#fbcfe8';
    case TileType.GlowingMushroom:
    case TileType.GlowingMushroomGrass:
      return '#6ee7b7';
    case TileType.GemOre:
      return '#bae6fd';
    default:
      return '#fef3c7';
  }
}

/**
 * Resolves the directional lore of an entity rim: nearby emitter first, then
 * warm daytime sun, then a cool moonlit/cavern silver-cyan so characters never
 * vanish into dark caverns. Pure and allocation-light for easy unit testing.
 */
export function computeRimLightProfile(
  worldX: number,
  worldY: number,
  ambientLight: number,
  sunWarmth: number,
  shadowCoolness: number,
  rimLightStrength: number,
  emitters?: readonly LightEmitterTile[],
  overrideColor?: string,
): RimLightProfile {
  const strength = clamp01(rimLightStrength);
  if (strength <= 0.01) {
    return { dirX: 0, dirY: -1, color: '#fef3c7', intensity: 0 };
  }

  const ambient = clamp01(ambientLight);
  const maxDist = 11 * TILE_SIZE;
  const maxDistSq = maxDist * maxDist;
  let nearestDistSq = maxDistSq;
  let nearestDx = 0;
  let nearestDy = 0;
  let nearestTile = TileType.Air;
  let found = false;

  if (emitters) {
    for (let i = 0; i < emitters.length; i += 1) {
      const emitter = emitters[i];
      const ex = (emitter.tx + 0.5) * TILE_SIZE;
      const ey = (emitter.ty + 0.5) * TILE_SIZE;
      const dx = ex - worldX;
      const dy = ey - worldY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= maxDistSq && (!found || distSq < nearestDistSq)) {
        found = true;
        nearestDistSq = distSq;
        nearestDx = dx;
        nearestDy = dy;
        nearestTile = emitter.tile;
      }
    }
  }

  if (found) {
    const dist = Math.sqrt(nearestDistSq);
    const proximity = clamp01(1 - dist / maxDist);
    const emitterStrength = proximity * 1.05;
    if (emitterStrength > ambient * 0.92 && emitterStrength > 0.08) {
      const length = dist > 0.0001 ? dist : 1;
      const dirX = clamp(nearestDx / length, -1, 1);
      const dirY = clamp(nearestDy / length, -1, 1);
      const color = overrideColor !== undefined && overrideColor.length > 0
        ? overrideColor
        : emitterRimColor(nearestTile);
      const intensity = clamp01(
        strength * (0.55 + 0.45 * emitterStrength) * (0.8 + 0.2 * (1 - ambient)),
      );
      return { dirX, dirY, color, intensity };
    }
  }

  const color =
    overrideColor !== undefined && overrideColor.length > 0
      ? overrideColor
      : ambient >= 0.45
        ? clamp01(sunWarmth) > 0.75
          ? '#fde68a'
          : clamp01(sunWarmth) > 0.4
            ? '#fef3c7'
            : '#fffbeb'
        : clamp01(shadowCoolness) > 0.55
          ? '#bae6fd'
          : '#dbeafe';

  if (ambient >= 0.45) {
    const warmth = clamp01(sunWarmth);
    return {
      dirX: 0.55,
      dirY: -0.84,
      color,
      intensity: clamp01(
        strength * (0.62 + 0.38 * warmth) * (0.55 + 0.45 * ambient),
      ),
    };
  }

  return {
    dirX: 0,
    dirY: -1,
    color,
    intensity: clamp01(
      strength *
        (0.62 + 0.38 * clamp01(shadowCoolness)) *
        (0.7 + 0.3 * (1 - ambient)),
    ),
  };
}

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) {
    return code - 48;
  }
  if (code >= 97 && code <= 102) {
    return code - 87;
  }
  if (code >= 65 && code <= 70) {
    return code - 55;
  }
  return 0;
}

/** Parses `#rrggbb` into a packed 0xRRGGBB integer. */
function parseHexColor(hex: string): number {
  if (hex.length !== 7 || hex.charCodeAt(0) !== 35) {
    return 0xffffff;
  }
  const r = hexNibble(hex.charCodeAt(1)) * 16 + hexNibble(hex.charCodeAt(2));
  const g = hexNibble(hex.charCodeAt(3)) * 16 + hexNibble(hex.charCodeAt(4));
  const b = hexNibble(hex.charCodeAt(5)) * 16 + hexNibble(hex.charCodeAt(6));
  return (r << 16) | (g << 8) | b;
}

function rgbaFromPacked(packed: number, alpha: number): string {
  const r = (packed >> 16) & 255;
  const g = (packed >> 8) & 255;
  const b = packed & 255;
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha).toFixed(3)})`;
}

/**
 * Soft, layered directional rim light around an entity silhouette.
 *
 * Two Fresnel-like crescent passes hug the sun/light-facing edge plus a thin
 * side-profile stroke; both stay crisp and readable instead of washing the
 * sprite into a circular blob.
 */
export function drawEntityRimLight(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  halfWidth: number,
  halfHeight: number,
  facing: number,
  state: GameState,
  emitters?: readonly LightEmitterTile[],
  settings: SurfaceShaderSettingsView = getGraphicsSettings(),
  tintOverride?: string,
  scaleMultiplier = 1,
): void {
  if (settings.rimLightEnabled === false) {
    return;
  }
  const rimStrength = settingNumber(
    settings.rimLightStrength,
    DEFAULT_RIM_LIGHT_STRENGTH,
    0,
    1,
  );
  if (rimStrength <= 0.01 || halfWidth <= 0 || halfHeight <= 0) {
    return;
  }

  const profile = computeRimLightProfile(
    centerX,
    centerY,
    state.time.ambientLight,
    settingNumber(settings.sunWarmth, DEFAULT_SUN_WARMTH, 0, 1),
    settingNumber(settings.shadowCoolness, DEFAULT_SHADOW_COOLNESS, 0, 1),
    rimStrength,
    emitters,
    tintOverride,
  );
  if (profile.intensity <= 0.01) {
    return;
  }

  const scale = clamp(scaleMultiplier, 0.4, 1.6);
  const sx = Math.max(2, halfWidth * scale);
  const sy = Math.max(2, halfHeight * scale);
  const dirX = clamp(profile.dirX + facing * 0.1, -1, 1);
  const dirY = clamp(profile.dirY, -1, 1);
  const angle = Math.atan2(dirY, dirX);
  const spread = Math.PI * 0.62;
  const packed = parseHexColor(profile.color);
  const intensity = clamp01(profile.intensity);

  // Rain / blizzard overcast: damp the additive rim so characters and slimes do
  // not wear a bright white halo against the darkened storm sky.
  const world = state.world;
  const rimTx = Math.floor(centerX / TILE_SIZE);
  const rimTy = Math.floor(centerY / TILE_SIZE);
  const clampedRimTx = Math.max(0, Math.min(world.width - 1, rimTx));
  const rimSurfaceY = world.surfaceHeights[clampedRimTx] ?? world.height;
  const overcast = computeRainOvercastFactor(
    state.weather,
    getBiomeAtTile(world, clampedRimTx, rimTy),
    rimTy > rimSurfaceY + 8,
  );
  const overcastRimScale = 1 - overcast * 0.68;

  const outerAlpha = (0.16 + 0.06 * intensity) * overcastRimScale;
  const innerAlpha = Math.min(0.38, 0.22 + 0.16 * intensity) * overcastRimScale;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Gentle outer 2px bloom bleed.
  ctx.strokeStyle = rgbaFromPacked(packed, outerAlpha);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY - sy * 0.1,
    sx + 1.8,
    sy + 1.8,
    0,
    angle - spread,
    angle + spread,
  );
  ctx.stroke();

  // Crisp-soft Fresnel crescent hugging head / shoulders.
  ctx.strokeStyle = rgbaFromPacked(packed, innerAlpha);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY - sy * 0.06,
    Math.max(1.5, sx - 0.6),
    Math.max(1.5, sy - 0.6),
    0,
    angle - spread * 0.85,
    angle + spread * 0.85,
  );
  ctx.stroke();

  // Side-profile catch light on the light-facing edge.
  if (Math.abs(dirX) > 0.25) {
    const edgeX = centerX + dirX * sx;
    ctx.strokeStyle = rgbaFromPacked(packed, innerAlpha * 0.78);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(edgeX, centerY - sy * 0.55 + dirY * sy * 0.2);
    ctx.lineTo(edgeX, centerY + sy * 0.45);
    ctx.stroke();
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* 6b. Core world-object rim light                                            */
/* -------------------------------------------------------------------------- */

function coreObjectRimColor(tile: TileType): string | null {
  switch (tile) {
    case TileType.ChestTile:
    case TileType.StorageChest:
      return '#fcd34d';
    case TileType.LifeCrystal:
      return '#fda4af';
    case TileType.Workbench:
      return '#fde68a';
    case TileType.CavePot:
      return '#fdba74';
    case TileType.HardenedSandstone:
      return '#B67B42';
    case TileType.FrozenIceBrick:
      return '#7DD3FC';
    case TileType.HiveBlock:
      return '#D97706';
    case TileType.CursedEbonstone:
      return '#84CC16';
    default:
      return null;
  }
}

function pylonRimColor(biome: PylonBiome): string {
  switch (biome) {
    case 'snow':
      return '#bae6fd';
    case 'desert':
      return '#fcd34d';
    case 'jungle':
      return '#86efac';
    case 'forest':
    default:
      return '#6ee7b7';
  }
}

function drawObjectSilhouetteRim(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  packed: number,
  alpha: number,
  side: number,
): void {
  paintRect(ctx, rgbaFromPacked(packed, alpha), x + 2, y, width - 4, 1);
  paintRect(ctx, rgbaFromPacked(packed, alpha * 0.45), x + 3, y + 1, width - 6, 1);
  if (side !== 0 && height > 4) {
    const edgeX = side > 0 ? x + width - 1 : x;
    paintRect(
      ctx,
      rgbaFromPacked(packed, alpha * 0.85),
      edgeX,
      y + 3,
      1,
      Math.min(height - 4, 12),
    );
  }
}

/**
 * Soft upper-edge / light-facing silhouette rims for core interactive objects
 * (chests, life crystals, workbenches, cave pots and placed pylons) plus the
 * luminous v2.9.0 mineral strata, so the player's eye finds them instantly
 * against busy terrain.
 */
export function drawCoreObjectRimLight(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  emitters: readonly LightEmitterTile[],
  nowMs: number,
  settings: SurfaceShaderSettingsView = getGraphicsSettings(),
): void {
  if (settings.rimLightEnabled === false) {
    return;
  }
  const rimStrength = settingNumber(
    settings.rimLightStrength,
    DEFAULT_RIM_LIGHT_STRENGTH,
    0,
    1,
  );
  if (rimStrength <= 0.01) {
    return;
  }

  const world = state.world;
  const tiles = world.tiles;
  const scanStartTx = Math.max(0, startTx);
  const scanEndTx = Math.min(world.width - 1, endTx);
  const scanStartTy = Math.max(0, startTy);
  const scanEndTy = Math.min(world.height - 1, endTy);
  if (scanStartTx > scanEndTx || scanStartTy > scanEndTy) {
    return;
  }

  const daytime = state.time.dayTime < 0.6;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let ty = scanStartTy; ty <= scanEndTy; ty += 1) {
    const rowOffset = ty * world.width;
    for (let tx = scanStartTx; tx <= scanEndTx; tx += 1) {
      const tile = tiles[rowOffset + tx] as TileType;
      const color = coreObjectRimColor(tile);
      if (color === null) {
        continue;
      }

      const light = clamp01(sampleCombinedTileLight(state, tx, ty));
      const pulse = 0.92 + 0.08 * Math.sin(nowMs * 0.002 + tx * 0.61 + ty * 1.27);
      const alpha = Math.min(0.46, (0.14 + 0.24 * (0.35 + 0.65 * light)) * rimStrength * pulse);
      if (alpha <= 0.008) {
        continue;
      }

      probeNearestEmitter(emitters, tx, ty, 9);
      const side = emitterProbe.found
        ? emitterProbe.dx >= 0
          ? 1
          : -1
        : daytime
          ? 1
          : 0;

      const packed = parseHexColor(color);
      const screenX = Math.round(tx * TILE_SIZE);
      const screenY = Math.round(ty * TILE_SIZE);
      drawObjectSilhouetteRim(ctx, screenX, screenY, TILE_SIZE, TILE_SIZE, packed, alpha, side);
    }
  }

  const pylons = state.pylons;
  if (pylons) {
    for (let i = 0; i < pylons.length; i += 1) {
      const pylon = pylons[i];
      if (
        pylon.tx < scanStartTx ||
        pylon.tx > scanEndTx ||
        pylon.ty < scanStartTy ||
        pylon.ty > scanEndTy
      ) {
        continue;
      }
      const light = clamp01(sampleCombinedTileLight(state, pylon.tx, pylon.ty));
      const pulse = 0.92 + 0.08 * Math.sin(nowMs * 0.0016 + pylon.tx * 0.7 + pylon.ty * 1.1);
      const alpha = Math.min(0.5, (0.16 + 0.26 * (0.35 + 0.65 * light)) * rimStrength * pulse);
      const packed = parseHexColor(pylonRimColor(pylon.biome));
      const screenX = Math.round(pylon.tx * TILE_SIZE);
      const screenY = Math.round(pylon.ty * TILE_SIZE);
      drawObjectSilhouetteRim(ctx, screenX, screenY, TILE_SIZE, 28, packed, alpha, daytime ? 1 : 0);
    }
  }

  ctx.restore();
}
