import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState, WorldData } from '../types';
import { getGraphicsSettings } from './GraphicsSettings';
import {
  computeTileEdgeMask,
  isFramableTerrainTile,
  tileHash,
} from './TerrariaVisuals';
import { sampleCombinedTileLight } from './WaterVisuals';

/**
 * v2.2.0 Wave 1B — Material micro-details, animated specular glints, polished
 * water surfaces and a living surface world (wind-swayed foliage, butterflies,
 * dragonflies, sunbeam dust and distant songbirds).
 *
 * Everything here is deterministic pixel-art Canvas2D. No `Math.random()` is
 * used; positions and phases derive from stable hashes of tile coordinates and
 * time. Inner loops reuse the graphics context and module-level palettes, so
 * running these passes does not allocate arrays or appearance records.
 */

/**
 * Narrow structural view of the tunable graphics settings.
 *
 * Wave 1A adds these four fields to `GraphicsSettings`; keeping this interface
 * optional-and-readonly means both the old and the new settings object satisfy
 * it without casts and without `any`.
 */
export interface MaterialDetailSettingsView {
  readonly materialDetailEnabled?: boolean;
  readonly specularGlintStrength?: number;
  readonly foliageSwayStrength?: number;
  readonly ambientLifeDensity?: number;
}

export type MaterialCategory =
  | 'turf'
  | 'earth'
  | 'rock'
  | 'ore'
  | 'crystal'
  | 'timber'
  | 'brick'
  | 'snow'
  | 'sand'
  | 'other';

const TAU = Math.PI * 2;

/* -------------------------------------------------------------------------- */
/* Stable constants (never rebuilt per frame)                                 */
/* -------------------------------------------------------------------------- */

const RIM_TOP_STRONG = 'rgba(255, 248, 224, 0.18)';
const RIM_TOP_SOFT = 'rgba(255, 250, 230, 0.14)';
const RIM_TOP_EARTH = 'rgba(255, 252, 232, 0.12)';
const RIM_LEFT = 'rgba(255, 248, 224, 0.08)';
const RIM_BOTTOM = 'rgba(6, 10, 22, 0.28)';
const RIM_RIGHT = 'rgba(6, 10, 22, 0.20)';
const CORNER_NOTCH = 'rgba(10, 14, 24, 0.24)';
const CORNER_DOT = 'rgba(255, 250, 230, 0.28)';
const SOCKET_SHADOW = 'rgba(8, 10, 18, 0.42)';
const MORTAR_SHADOW = 'rgba(5, 8, 15, 0.34)';
const MORTAR_LIGHT = 'rgba(255, 244, 214, 0.10)';
const TIMBER_SHADOW = 'rgba(40, 22, 8, 0.30)';
const TIMBER_SEAM = 'rgba(30, 16, 6, 0.24)';
const TIMBER_GRAIN = 'rgba(255, 204, 130, 0.14)';
const ROOT_DARK = '#3a2310';
const ROOT_WARM = '#4a2f18';
const GRAVEL_A = '#6b4a2f';
const GRAVEL_B = '#5a3d26';
const GRAVEL_C = '#7a5535';
const EARTH_PEBBLES: readonly string[] = [GRAVEL_A, GRAVEL_B, GRAVEL_C];
const SPARK_WHITE = '#ffffff';
const WATER_SHIM_WARM = '#fef3c7';
const WATER_SHIM_COOL = '#e0f2fe';
const WATER_FOAM = '#f8fafc';
const WATER_RIPPLE = '#e0f2fe';
const SUNBEAM_MOTE = '#fef3c7';
const BIRD_SILHOUETTE = 'rgba(28, 42, 68, 0.55)';
const DRAGONFLY_BODY = '#2dd4bf';
const DRAGONFLY_WING = '#99f6e4';
const DRAGONFLY_HEAD = '#0f766e';
const BUTTERFLY_BODY = '#334155';
const BUTTERFLY_WINGS: readonly string[] = [
  '#fde047',
  '#38bdf8',
  '#fb7185',
  '#f8fafc',
];
const WILDFLOWER_PETALS: readonly string[] = [
  '#fb7185',
  '#fde047',
  '#38bdf8',
  '#f8fafc',
];
const WILDFLOWER_CENTERS: readonly string[] = [
  '#fef08a',
  '#f59e0b',
  '#e0f2fe',
  '#fbbf24',
];

interface GlintPalette {
  readonly bright: string;
  readonly spark: string;
  readonly dark: string;
}

const GLINT_GOLD: GlintPalette = {
  bright: '#fef08a',
  spark: '#fef08a',
  dark: '#7c5a10',
};
const GLINT_COPPER: GlintPalette = {
  bright: '#fdba74',
  spark: '#fde68a',
  dark: '#7c3f1d',
};
const GLINT_IRON: GlintPalette = {
  bright: '#e2e8f0',
  spark: '#f8fafc',
  dark: '#4b5563',
};
const GLINT_DEMONITE: GlintPalette = {
  bright: '#c084fc',
  spark: '#e9d5ff',
  dark: '#3b1d63',
};
const GLINT_MYTHRIL: GlintPalette = {
  bright: '#5eead4',
  spark: '#5eead4',
  dark: '#115e59',
};
const GLINT_ADAMANTITE: GlintPalette = {
  bright: '#fda4af',
  spark: '#fda4af',
  dark: '#7f1d1d',
};
const GLINT_GEM: GlintPalette = {
  bright: '#f0abfc',
  spark: '#67e8f9',
  dark: '#155e75',
};
const GLINT_LIFE: GlintPalette = {
  bright: '#f9a8d4',
  spark: '#f0abfc',
  dark: '#831843',
};
const GLINT_ICE: GlintPalette = {
  bright: '#e0f2fe',
  spark: '#e0f2fe',
  dark: '#2563eb',
};
const GLINT_SUNPLATE: GlintPalette = {
  bright: '#fde047',
  spark: '#fde047',
  dark: '#1e40af',
};
const GLINT_HELLSTONE: GlintPalette = {
  bright: '#fdba74',
  spark: '#fdba74',
  dark: '#7c2d12',
};
const GLINT_FALLBACK: GlintPalette = {
  bright: '#fef08a',
  spark: '#fef08a',
  dark: '#6b5a20',
};

interface FoliagePalette {
  readonly deep: string;
  readonly mid: string;
  readonly tip: string;
  readonly stem: string;
}

const FOLIAGE_FOREST: FoliagePalette = {
  deep: '#166534',
  mid: '#22c55e',
  tip: '#86efac',
  stem: '#15803d',
};
const FOLIAGE_JUNGLE: FoliagePalette = {
  deep: '#047857',
  mid: '#10b981',
  tip: '#6ee7b7',
  stem: '#059669',
};
const FOLIAGE_CORRUPT: FoliagePalette = {
  deep: '#581c87',
  mid: '#7e22ce',
  tip: '#d8b4fe',
  stem: '#6b21a8',
};
const FOLIAGE_MUSHROOM: FoliagePalette = {
  deep: '#0e7490',
  mid: '#22d3ee',
  tip: '#a5f3fc',
  stem: '#0891b2',
};

/* -------------------------------------------------------------------------- */
/* Small deterministic / settings helpers                                     */
/* -------------------------------------------------------------------------- */

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function scalarHash(value: number): number {
  const raw = Math.sin(value * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

function settingNumber(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function settingFlag(value: boolean | undefined, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function isSolidTerrain(tile: TileType): boolean {
  return TILE_DEFS[tile].solid;
}

function isTurfTile(tile: TileType): boolean {
  return (
    tile === TileType.Grass ||
    tile === TileType.JungleGrass ||
    tile === TileType.CorruptGrass ||
    tile === TileType.GlowingMushroomGrass
  );
}

function isHeavyWeather(state: GameState): boolean {
  const weather = state.weather;
  if (weather === undefined || weather.intensity < 0.6) {
    return false;
  }
  return (
    weather.kind === 'rain' ||
    weather.kind === 'blizzard' ||
    weather.kind === 'sandstorm'
  );
}

function turfMossColor(tile: TileType): string {
  if (tile === TileType.JungleGrass) {
    return '#34d399';
  }
  if (tile === TileType.CorruptGrass) {
    return '#a855f7';
  }
  if (tile === TileType.GlowingMushroomGrass) {
    return '#67e8f9';
  }
  return '#4ade80';
}

function foliagePalette(tile: TileType): FoliagePalette {
  if (tile === TileType.JungleGrass) {
    return FOLIAGE_JUNGLE;
  }
  if (tile === TileType.CorruptGrass) {
    return FOLIAGE_CORRUPT;
  }
  if (tile === TileType.GlowingMushroomGrass) {
    return FOLIAGE_MUSHROOM;
  }
  return FOLIAGE_FOREST;
}

function glintPalette(tile: TileType): GlintPalette {
  switch (tile) {
    case TileType.GoldOre:
      return GLINT_GOLD;
    case TileType.CopperOre:
      return GLINT_COPPER;
    case TileType.IronOre:
      return GLINT_IRON;
    case TileType.DemoniteOre:
      return GLINT_DEMONITE;
    case TileType.MythrilOre:
      return GLINT_MYTHRIL;
    case TileType.AdamantiteOre:
      return GLINT_ADAMANTITE;
    case TileType.GemOre:
      return GLINT_GEM;
    case TileType.LifeCrystal:
      return GLINT_LIFE;
    case TileType.IceBlock:
      return GLINT_ICE;
    case TileType.SunplateBlock:
      return GLINT_SUNPLATE;
    case TileType.Hellstone:
      return GLINT_HELLSTONE;
    default:
      return GLINT_FALLBACK;
  }
}

function isSelfLuminousGlintTile(tile: TileType): boolean {
  return (
    tile === TileType.LifeCrystal ||
    tile === TileType.Hellstone ||
    tile === TileType.GemOre
  );
}

/* -------------------------------------------------------------------------- */
/* Exported pure helpers                                                      */
/* -------------------------------------------------------------------------- */

export function classifyTileMaterial(tile: TileType): MaterialCategory {
  switch (tile) {
    case TileType.Grass:
    case TileType.JungleGrass:
    case TileType.CorruptGrass:
    case TileType.GlowingMushroomGrass:
      return 'turf';
    case TileType.Dirt:
    case TileType.MudBlock:
    case TileType.Ash:
      return 'earth';
    case TileType.Stone:
    case TileType.Ebonstone:
    case TileType.SandstoneBlock:
    case TileType.CloudBlock:
      return 'rock';
    case TileType.CopperOre:
    case TileType.IronOre:
    case TileType.GoldOre:
    case TileType.DemoniteOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
    case TileType.Hellstone:
      return 'ore';
    case TileType.GemOre:
    case TileType.LifeCrystal:
    case TileType.IceBlock:
    case TileType.SunplateBlock:
      return 'crystal';
    case TileType.Wood:
    case TileType.Platform:
      return 'timber';
    case TileType.DungeonBrick:
    case TileType.ObsidianBrick:
      return 'brick';
    case TileType.SnowBlock:
      return 'snow';
    case TileType.SandBlock:
      return 'sand';
    default:
      return 'other';
  }
}

export function isSpecularGlintTile(tile: TileType): boolean {
  switch (tile) {
    case TileType.GoldOre:
    case TileType.GemOre:
    case TileType.CopperOre:
    case TileType.IronOre:
    case TileType.DemoniteOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
    case TileType.LifeCrystal:
    case TileType.IceBlock:
    case TileType.SunplateBlock:
    case TileType.Hellstone:
      return true;
    default:
      return false;
  }
}

/**
 * Sharp, deterministic ore/gem twinkle in `0..1`.
 *
 * A stable per-tile phase and period (2600–5400ms) drive a `sin^14` pulse, so
 * each tile is bright for only a brief slice of its cycle. Across a vein only
 * roughly 6–10% of tiles glint at any instant, which reads as authentic
 * Terraria shimmer rather than a noisy strobe.
 */
export function computeMaterialGlintIntensity(
  tx: number,
  ty: number,
  nowMs: number,
  strength: number,
): number {
  if (!(strength > 0.01)) {
    return 0;
  }
  const clampedStrength = clamp(strength, 0, 1.5);
  if (clampedStrength <= 0.01) {
    return 0;
  }

  const phase = tileHash(tx, ty, 701);
  const period = 2600 + tileHash(tx, ty, 702) * 2800;
  let shifted = (nowMs + phase * period) % period;
  if (shifted < 0) {
    shifted += period;
  }

  const angle = (shifted / period) * TAU;
  const wave = Math.sin(angle);
  if (wave <= 0) {
    return 0;
  }

  // sin^14 alone stays above the visible-glint threshold for ~16% of the
  // cycle. A narrow triangular gate around the peak trims that to roughly
  // 6–10%, matching Terraria's sparse ore shimmer.
  const core = Math.pow(wave, 14);
  const gate = Math.max(0, 1 - Math.abs(Math.cos(angle)) * 4);
  return clamp(core * gate * clampedStrength, 0, 1);
}

/**
 * Horizontal tip bend (px, clamped to `-4..4`) for a swaying grass/foliage
 * tile. Combines a continuous wind wave, steady wind push, and an interactive
 * "brush" that bends the tip away from a passing entity's feet.
 */
export function computeFoliageBendOffset(
  tx: number,
  ty: number,
  nowMs: number,
  windSpeed: number,
  swayStrength: number,
  entityWorldX?: number,
  entityWorldY?: number,
): number {
  if (!(swayStrength > 0.01)) {
    return 0;
  }
  const clampedStrength = clamp(swayStrength, 0, 1.5);
  if (clampedStrength <= 0.01) {
    return 0;
  }

  const wind = Number.isFinite(windSpeed) ? windSpeed : 0;
  let bend =
    Math.sin(nowMs * 0.0024 + tx * 0.65 + ty * 0.25) *
      (0.9 + Math.min(2.2, Math.abs(wind)) * 0.65) +
    wind * 0.45;

  if (entityWorldX !== undefined && entityWorldY !== undefined) {
    const tipX = tx * TILE_SIZE + TILE_SIZE * 0.5;
    const tipY = ty * TILE_SIZE;
    const dx = entityWorldX - tipX;
    const dy = entityWorldY - tipY;
    if (Math.abs(dx) <= 22 && Math.abs(dy) <= 18 && dx !== 0) {
      const influence =
        smoothstep(1 - Math.abs(dx) / 22) *
        smoothstep(1 - Math.abs(dy) / 18);
      // Bend the tip away from the brush: entity on the left pushes right.
      bend += (dx < 0 ? 1 : -1) * 2.8 * influence;
    }
  }

  return clamp(bend * clampedStrength, -4, 4);
}

/* -------------------------------------------------------------------------- */
/* Baked static-chunk material pass                                           */
/* -------------------------------------------------------------------------- */

function topRimColor(category: MaterialCategory): string {
  if (category === 'earth' || category === 'sand') {
    return RIM_TOP_EARTH;
  }
  if (category === 'turf' || category === 'snow') {
    return RIM_TOP_SOFT;
  }
  return RIM_TOP_STRONG;
}

function drawEarthBelowTurf(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const above = tileAt(world, tx, ty - 1);
  const moss = turfMossColor(above);

  for (let i = 0; i < 4; i += 1) {
    const seed = tileHash(tx, ty, 410 + i);
    const rootX = 1 + Math.floor(tileHash(tx, ty, 420 + i) * 14);
    const rootLength = 2 + (seed > 0.55 ? 1 : 0);
    ctx.fillStyle = i === 0 ? ROOT_DARK : ROOT_WARM;
    ctx.fillRect(x + rootX, y, 1, rootLength);

    if (seed > 0.52) {
      ctx.fillStyle = moss;
      ctx.fillRect(x + rootX + 1, y, 1, 1);
      if (seed > 0.78) {
        ctx.fillRect(x + rootX - 1, y + 1, 1, 1);
      }
    }
    if (rootLength > 2) {
      ctx.fillStyle = ROOT_DARK;
      ctx.fillRect(x + rootX, y + 2, 1, 1);
    }
  }
}

function drawRockEarthSeam(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  aboveCategory: MaterialCategory,
  leftCategory: MaterialCategory,
  rightCategory: MaterialCategory,
  x: number,
  y: number,
): void {
  const aboveEarth = aboveCategory === 'earth';
  const leftEarth = leftCategory === 'earth';
  const rightEarth = rightCategory === 'earth';
  if (!aboveEarth && !leftEarth && !rightEarth) {
    return;
  }

  for (let i = 0; i < 3; i += 1) {
    const seed = tileHash(tx, ty, 440 + i);
    let fleckX: number;
    let fleckY: number;
    if (aboveEarth) {
      fleckX = x + 1 + Math.floor(seed * 13);
      fleckY = y + (i === 2 ? 1 : 0);
    } else if (leftEarth) {
      fleckX = x + (i === 2 ? 1 : 0);
      fleckY = y + 1 + Math.floor(seed * 13);
    } else {
      fleckX = x + TILE_SIZE - 2 + (i === 2 ? -1 : 0);
      fleckY = y + 1 + Math.floor(seed * 13);
    }

    ctx.fillStyle = EARTH_PEBBLES[i];
    ctx.fillRect(fleckX, fleckY, 2, 1);
  }
}

function drawMineralRoughness(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  category: MaterialCategory,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  if (category !== 'ore' && category !== 'crystal') {
    return;
  }

  const palette = glintPalette(tile);
  for (let i = 0; i < 2; i += 1) {
    const seedX = tileHash(tx, ty, 510 + i * 2);
    const seedY = tileHash(tx, ty, 511 + i * 2);
    const nuggetX = x + 3 + Math.floor(seedX * 10);
    const nuggetY = y + 3 + Math.floor(seedY * 9);

    // Crisp dark socket beneath the metallic vein.
    ctx.fillStyle = SOCKET_SHADOW;
    ctx.fillRect(nuggetX, nuggetY + 1, 2, 1);

    // Top-left specular ridge so metal separates from the matte stone.
    ctx.fillStyle = palette.bright;
    ctx.fillRect(nuggetX, nuggetY, 1, 1);
    ctx.fillStyle = palette.dark;
    ctx.fillRect(nuggetX - 1, nuggetY + 1, 1, 1);
  }
}

function drawMortarRecess(
  ctx: CanvasRenderingContext2D,
  category: MaterialCategory,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  if (category === 'brick') {
    const offset = Math.floor(tileHash(tx, ty, 610) * 4);
    ctx.fillStyle = MORTAR_SHADOW;
    ctx.fillRect(x, y + 7, TILE_SIZE, 1);
    ctx.fillRect(x + 4 + offset, y, 1, 7);
    ctx.fillRect(x + 10 - offset, y + 8, 1, 8);

    ctx.fillStyle = MORTAR_LIGHT;
    ctx.fillRect(x + 1, y + 6, TILE_SIZE - 2, 1);
    ctx.fillRect(x + 5 + offset, y + 1, 1, 1);
    return;
  }

  if (category === 'timber') {
    ctx.fillStyle = TIMBER_SHADOW;
    ctx.fillRect(x, y + 5, TILE_SIZE, 1);
    ctx.fillRect(x, y + 11, TILE_SIZE, 1);
    ctx.fillStyle = TIMBER_SEAM;
    ctx.fillRect(x + 11, y, 1, TILE_SIZE);

    ctx.fillStyle = TIMBER_GRAIN;
    ctx.fillRect(x + 2, y + 4, TILE_SIZE - 5, 1);
    const grainX = x + 2 + Math.floor(tileHash(tx, ty, 620) * 10);
    ctx.fillRect(grainX, y + 9, 2, 1);
  }
}

/**
 * Baked, static material pass for one terrain tile. Call this while stamping a
 * chunk's offscreen canvas: the result never animates, so it is pixel-stable
 * across rebuilds and chunk eviction.
 */
export function drawTileMaterialDetail(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  settings: MaterialDetailSettingsView = getGraphicsSettings(),
): void {
  if (!settingFlag(settings.materialDetailEnabled, true)) {
    return;
  }
  if (!isFramableTerrainTile(tile)) {
    return;
  }

  const edges = computeTileEdgeMask(world, tx, ty);
  const category = classifyTileMaterial(tile);
  const x = Math.round(screenX);
  const y = Math.round(screenY);

  ctx.save();
  ctx.globalAlpha = 1;

  // Exposed 2.5D micro-bevel with 1px rounded corner insets.
  if (edges.top) {
    const leftInset = edges.left ? 1 : 0;
    const rightInset = edges.right ? 1 : 0;
    ctx.fillStyle = topRimColor(category);
    ctx.fillRect(
      x + leftInset,
      y,
      TILE_SIZE - leftInset - rightInset,
      1,
    );
  }
  if (edges.left && !edges.top) {
    const bottomInset = edges.bottom ? 1 : 0;
    ctx.fillStyle = RIM_LEFT;
    ctx.fillRect(x, y + 1, 1, TILE_SIZE - 2 - bottomInset);
  }
  if (edges.bottom) {
    const leftInset = edges.left ? 1 : 0;
    const rightInset = edges.right ? 1 : 0;
    ctx.fillStyle = RIM_BOTTOM;
    ctx.fillRect(
      x + leftInset,
      y + TILE_SIZE - 1,
      TILE_SIZE - leftInset - rightInset,
      1,
    );
  }
  if (edges.right) {
    const topInset = edges.top ? 1 : 0;
    const bottomInset = edges.bottom ? 1 : 0;
    ctx.fillStyle = RIM_RIGHT;
    ctx.fillRect(
      x + TILE_SIZE - 1,
      y + topInset,
      1,
      TILE_SIZE - topInset - bottomInset,
    );
  }

  // Softened outer top corners: dark notch + inner specular dot.
  if (edges.top && edges.left) {
    ctx.fillStyle = CORNER_NOTCH;
    ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = CORNER_DOT;
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }
  if (edges.top && edges.right) {
    ctx.fillStyle = CORNER_NOTCH;
    ctx.fillRect(x + TILE_SIZE - 1, y, 1, 1);
    ctx.fillStyle = CORNER_DOT;
    ctx.fillRect(x + TILE_SIZE - 2, y + 1, 1, 1);
  }

  // Organic inter-tile seam blending.
  const above = tileAt(world, tx, ty - 1);
  const aboveCategory = classifyTileMaterial(above);
  if (category === 'earth' && aboveCategory === 'turf') {
    drawEarthBelowTurf(ctx, world, tx, ty, x, y);
  }

  if (category === 'rock') {
    drawRockEarthSeam(
      ctx,
      tx,
      ty,
      aboveCategory,
      classifyTileMaterial(tileAt(world, tx - 1, ty)),
      classifyTileMaterial(tileAt(world, tx + 1, ty)),
      x,
      y,
    );
  }

  drawMineralRoughness(ctx, tile, category, tx, ty, x, y);
  drawMortarRecess(ctx, category, tx, ty, x, y);

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Animated specular glints & water surface polish                            */
/* -------------------------------------------------------------------------- */

function drawPixelSparkle(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  tx: number,
  ty: number,
  glint: number,
  light: number,
): void {
  const palette = glintPalette(tile);
  const sparkleX = tx * TILE_SIZE + 4 + Math.floor(tileHash(tx, ty, 703) * 9);
  const sparkleY = ty * TILE_SIZE + 4 + Math.floor(tileHash(tx, ty, 704) * 9);
  const alpha = Math.min(0.92, glint * (0.45 + 0.55 * light));

  ctx.globalAlpha = alpha;
  ctx.fillStyle = SPARK_WHITE;
  ctx.fillRect(sparkleX, sparkleY, 1, 1);

  ctx.fillStyle = palette.spark;
  ctx.fillRect(sparkleX - 1, sparkleY, 1, 1);
  ctx.fillRect(sparkleX + 1, sparkleY, 1, 1);
  ctx.fillRect(sparkleX, sparkleY - 1, 1, 1);
  ctx.fillRect(sparkleX, sparkleY + 1, 1, 1);
}

function drawWaterSurfacePolish(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  nowMs: number,
  light: number,
  daylight: boolean,
  strength: number,
): void {
  const x = tx * TILE_SIZE;
  const y = ty * TILE_SIZE;
  const wave = Math.sin(nowMs * 0.0032 + tx * 1.15);
  const pulse = wave * 0.5 + 0.5;
  const barWidth = 3 + Math.floor(tileHash(tx, ty, 802) * 3);
  const barX = x + 1 + Math.round(pulse * (TILE_SIZE - 2 - barWidth));

  ctx.globalAlpha = Math.min(
    0.78,
    (0.1 + 0.24 * pulse) * strength * (0.4 + 0.6 * light),
  );
  ctx.fillStyle = daylight ? WATER_SHIM_WARM : WATER_SHIM_COOL;
  ctx.fillRect(barX, y + 3, barWidth, 1);

  if (pulse > 0.62) {
    ctx.globalAlpha *= 0.65;
    ctx.fillRect(barX + 1, y + 4, 1, 1);
  }

  // Shoreline micro-foam laps at whichever bank touches the water tile.
  const lap = Math.sin(nowMs * 0.0034 + ty * 0.9) * 0.5 + 0.5;
  const foamAlpha = (0.2 + 0.3 * lap) * strength;
  ctx.fillStyle = WATER_FOAM;

  if (isSolidTerrain(tileAt(world, tx - 1, ty))) {
    const foamY = y + 4 + Math.round(lap * 2);
    ctx.globalAlpha = foamAlpha;
    ctx.fillRect(x, foamY, 2, 1);
    ctx.fillRect(x + 2, foamY - 1, 1, 1);
    if (lap > 0.55) {
      ctx.fillRect(x + 1, foamY + 1, 1, 1);
    }
  }

  if (isSolidTerrain(tileAt(world, tx + 1, ty))) {
    const foamY = y + 5 - Math.round(lap * 2);
    ctx.globalAlpha = foamAlpha;
    ctx.fillRect(x + TILE_SIZE - 2, foamY, 2, 1);
    ctx.fillRect(x + TILE_SIZE - 3, foamY - 1, 1, 1);
    if (lap > 0.55) {
      ctx.fillRect(x + TILE_SIZE - 2, foamY + 1, 1, 1);
    }
  }
}

function drawEntityWaterRipples(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  entityX: number,
  entityY: number,
  width: number,
  height: number,
  nowMs: number,
  strength: number,
): void {
  const footX = entityX + width * 0.5;
  const footY = entityY + height;
  const tx = Math.floor(footX / TILE_SIZE);
  const footTy = Math.floor(footY / TILE_SIZE);

  if (tileAt(state.world, tx, footTy) !== TileType.WaterTile) {
    return;
  }

  let surfaceTy = footTy;
  for (let step = 1; step <= 4; step += 1) {
    if (tileAt(state.world, tx, footTy - step) === TileType.WaterTile) {
      surfaceTy = footTy - step;
    } else {
      break;
    }
  }
  if (tileAt(state.world, tx, surfaceTy - 1) !== TileType.Air) {
    return;
  }

  const surfaceY = surfaceTy * TILE_SIZE;
  const phaseBase = footX * 0.031;
  for (let ring = 0; ring < 2; ring += 1) {
    let phase = (nowMs * 0.00055 + phaseBase + ring * 0.5) % 1;
    if (phase < 0) {
      phase += 1;
    }
    const spread = 4 + phase * 13;
    const alpha = (1 - phase) * 0.5 * strength;
    if (alpha < 0.02) {
      continue;
    }
    const segment = Math.max(2, 5 - Math.round(phase * 2));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = WATER_RIPPLE;
    ctx.fillRect(
      Math.round(footX - spread),
      Math.round(surfaceY + 2),
      segment,
      1,
    );
    ctx.fillRect(
      Math.round(footX + spread - segment),
      Math.round(surfaceY + 2),
      segment,
      1,
    );
  }
}

/**
 * World-space animated glints over ore/gem/ice tiles plus water meniscus
 * shimmer, bank foam and entity ripple rings. Everything is deterministic from
 * tile coordinates and `nowMs`, so replays and chunk rebuilds stay identical.
 */
export function drawMaterialSpecularGlints(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
  settings: MaterialDetailSettingsView = getGraphicsSettings(),
): void {
  const strength = clampSpecularStrength(
    settingNumber(settings.specularGlintStrength, 0.85),
  );
  if (strength <= 0.01) {
    return;
  }

  const world = state.world;
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(world.width - 1, endTx);
  const minTy = Math.max(0, startTy);
  const maxTy = Math.min(world.height - 1, endTy);
  if (minTx > maxTx || minTy > maxTy) {
    return;
  }

  const daylight = state.time.ambientLight >= 0.45;

  ctx.save();
  ctx.globalAlpha = 1;

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const tile = tileAt(world, tx, ty);

      if (isSpecularGlintTile(tile)) {
        const glint = computeMaterialGlintIntensity(tx, ty, nowMs, strength);
        if (glint > 0.12) {
          const light = isSelfLuminousGlintTile(tile)
            ? 1
            : sampleCombinedTileLight(state, tx, ty);
          if (light > 0.16) {
            drawPixelSparkle(ctx, tile, tx, ty, glint, light);
          }
        }
        continue;
      }

      if (tile === TileType.WaterTile) {
        if (tileAt(world, tx, ty - 1) !== TileType.Air) {
          continue;
        }
        const light = sampleCombinedTileLight(state, tx, ty);
        if (light > 0.15) {
          drawWaterSurfacePolish(
            ctx,
            world,
            tx,
            ty,
            nowMs,
            light,
            daylight,
            strength,
          );
        }
      }
    }
  }

  // Player and on-screen town NPC ripple rings.
  if (!state.player.dead) {
    drawEntityWaterRipples(
      ctx,
      state,
      state.player.x,
      state.player.y,
      state.player.width,
      state.player.height,
      nowMs,
      strength,
    );
  }

  const npcs = state.npcs;
  if (npcs !== undefined) {
    const viewLeft = minTx * TILE_SIZE;
    const viewRight = (maxTx + 1) * TILE_SIZE;
    const viewTop = minTy * TILE_SIZE;
    const viewBottom = (maxTy + 1) * TILE_SIZE;
    for (let i = 0; i < npcs.length; i += 1) {
      const npc = npcs[i];
      if (
        npc.x + npc.width < viewLeft ||
        npc.x > viewRight ||
        npc.y + npc.height < viewTop ||
        npc.y > viewBottom
      ) {
        continue;
      }
      drawEntityWaterRipples(
        ctx,
        state,
        npc.x,
        npc.y,
        npc.width,
        npc.height,
        nowMs,
        strength,
      );
    }
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Interactive wind-swaying foliage                                           */
/* -------------------------------------------------------------------------- */

function drawGrassBlade(
  ctx: CanvasRenderingContext2D,
  palette: FoliagePalette,
  tx: number,
  ty: number,
  baseBend: number,
  nowMs: number,
  seed: number,
  index: number,
): void {
  const height = 4 + Math.floor(seed * 4);
  const baseX =
    tx * TILE_SIZE + 2 + Math.floor(tileHash(tx, ty, 321 + index) * 12);
  const flutter = Math.sin(nowMs * 0.0019 + seed * TAU + index * 1.3) * 0.55;
  const lean = clamp(baseBend * (0.72 + seed * 0.45) + flutter, -4, 4);

  for (let row = 0; row < height; row += 1) {
    const t = (row + 1) / height;
    const sway = Math.round(lean * t * t);
    ctx.fillStyle = t > 0.68 ? palette.tip : t > 0.3 ? palette.mid : palette.deep;
    ctx.fillRect(baseX + sway, ty * TILE_SIZE - row - 1, 1, 1);
  }
}

function drawWildflower(
  ctx: CanvasRenderingContext2D,
  palette: FoliagePalette,
  tx: number,
  ty: number,
  baseBend: number,
  nowMs: number,
  seed: number,
): void {
  const stemHeight = 5 + Math.floor(tileHash(tx, ty, 341) * 4);
  const baseX =
    tx * TILE_SIZE + 3 + Math.floor(tileHash(tx, ty, 342) * 10);
  const flutter = Math.sin(nowMs * 0.0017 + seed * TAU) * 0.4;
  const lean = clamp(baseBend * 0.8 + flutter, -4, 4);

  for (let row = 0; row < stemHeight; row += 1) {
    const t = (row + 1) / stemHeight;
    const sway = Math.round(lean * t * t);
    ctx.fillStyle = t > 0.62 ? '#22c55e' : palette.stem;
    ctx.fillRect(baseX + sway, ty * TILE_SIZE - row - 1, 1, 1);
  }

  const blossomX = baseX + Math.round(lean);
  const blossomY = ty * TILE_SIZE - stemHeight;
  const colorIndex =
    Math.floor(tileHash(tx, ty, 343) * WILDFLOWER_PETALS.length) %
    WILDFLOWER_PETALS.length;

  ctx.fillStyle = WILDFLOWER_PETALS[colorIndex];
  ctx.fillRect(blossomX - 1, blossomY - 1, 3, 3);
  ctx.fillStyle = WILDFLOWER_CENTERS[colorIndex];
  ctx.fillRect(blossomX, blossomY, 1, 1);

  // A tiny leaf breaks up the otherwise straight stem.
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(
    baseX + Math.round(lean * 0.3) + 1,
    ty * TILE_SIZE - Math.floor(stemHeight * 0.5),
    1,
    1,
  );
}

function drawMushroomStalks(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  baseBend: number,
  nowMs: number,
  seed: number,
): void {
  const count = seed > 0.45 ? 2 : 1;
  for (let i = 0; i < count; i += 1) {
    const localSeed = (seed + i * 0.37) % 1;
    const height = 2 + Math.floor(localSeed * 3);
    const baseX =
      tx * TILE_SIZE + 3 + Math.floor(tileHash(tx, ty, 381 + i) * 10);
    const lean = clamp(
      baseBend * (0.6 + localSeed * 0.4) +
        Math.sin(nowMs * 0.0022 + localSeed * TAU + i) * 0.5,
      -4,
      4,
    );

    for (let row = 0; row < height; row += 1) {
      const t = (row + 1) / height;
      ctx.fillStyle = t > 0.55 ? '#a5f3fc' : '#22d3ee';
      ctx.fillRect(
        baseX + Math.round(lean * t * t),
        ty * TILE_SIZE - row - 1,
        1,
        1,
      );
    }

    const capX = baseX + Math.round(lean);
    const capY = ty * TILE_SIZE - height;
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(capX - 1, capY, 3, 1);
    ctx.fillStyle = '#cffafe';
    ctx.fillRect(capX, capY - 1, 1, 1);
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(capX, capY + 1, 2, 1);
  }
}

function drawHangingCeilingBlades(
  ctx: CanvasRenderingContext2D,
  palette: FoliagePalette,
  tx: number,
  ty: number,
  baseBend: number,
  nowMs: number,
  seed: number,
): void {
  for (let i = 0; i < 2; i += 1) {
    const localSeed = (seed + i * 0.41) % 1;
    const length = 3 + Math.floor(localSeed * 4);
    const baseX =
      tx * TILE_SIZE + 2 + Math.floor(tileHash(tx, ty, 401 + i) * 12);
    const lean = clamp(
      baseBend * (0.7 + localSeed * 0.4) +
        Math.sin(nowMs * 0.0018 + localSeed * TAU + i) * 0.5,
      -4,
      4,
    );

    for (let row = 0; row < length; row += 1) {
      const t = (row + 1) / length;
      ctx.fillStyle =
        t > 0.7 ? palette.tip : t > 0.3 ? palette.mid : palette.deep;
      ctx.fillRect(
        baseX + Math.round(lean * t * t),
        ty * TILE_SIZE + TILE_SIZE + row,
        1,
        1,
      );
    }
  }
}

function drawSurfaceFoliage(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
  swayStrength: number,
): void {
  const world = state.world;
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(world.width - 1, endTx);
  const minTy = Math.max(0, startTy);
  const maxTy = Math.min(world.height - 1, endTy);
  if (minTx > maxTx || minTy > maxTy) {
    return;
  }

  const wind = state.weather?.windSpeed ?? 0;
  const playerFootX = state.player.x + state.player.width * 0.5;
  const playerFootY = state.player.y + state.player.height;

  for (let tx = minTx; tx <= maxTx; tx += 1) {
    const surfaceY = world.surfaceHeights[tx];
    if (!Number.isFinite(surfaceY)) {
      continue;
    }
    if (surfaceY < minTy || surfaceY > maxTy) {
      continue;
    }

    const tile = tileAt(world, tx, surfaceY);
    if (!isTurfTile(tile)) {
      continue;
    }
    if (tileAt(world, tx, surfaceY - 1) !== TileType.Air) {
      continue;
    }

    const seed = tileHash(tx, surfaceY, 201);
    const palette = foliagePalette(tile);
    const bend = computeFoliageBendOffset(
      tx,
      surfaceY,
      nowMs,
      wind,
      swayStrength,
      playerFootX,
      playerFootY,
    );

    if (seed < 0.55) {
      const bladeCount = tileHash(tx, surfaceY, 202) > 0.52 ? 3 : 2;
      for (let blade = 0; blade < bladeCount; blade += 1) {
        drawGrassBlade(
          ctx,
          palette,
          tx,
          surfaceY,
          bend,
          nowMs,
          (seed + blade * 0.271) % 1,
          blade,
        );
      }
    }

    if (
      (tile === TileType.Grass || tile === TileType.JungleGrass) &&
      tileHash(tx, surfaceY, 203) < 0.18
    ) {
      drawWildflower(ctx, palette, tx, surfaceY, bend, nowMs, seed);
    }

    if (
      tile === TileType.GlowingMushroomGrass &&
      tileHash(tx, surfaceY, 204) < 0.62
    ) {
      drawMushroomStalks(ctx, tx, surfaceY, bend, nowMs, seed);
    }
  }

  // Light cavern-ceiling scan: hanging turf / mushroom strands on the
  // underside of visible underground ledges. Sampled coarsely to stay cheap.
  for (let tx = minTx; tx <= maxTx; tx += 2) {
    const surfaceY = world.surfaceHeights[tx] ?? world.height;
    const scanStart = Math.max(minTy, surfaceY + 8);
    for (let ty = scanStart; ty <= maxTy; ty += 3) {
      const tile = tileAt(world, tx, ty);
      if (!isTurfTile(tile)) {
        continue;
      }
      if (tileAt(world, tx, ty + 1) !== TileType.Air) {
        continue;
      }

      const seed = tileHash(tx, ty, 240);
      if (seed > 0.5) {
        continue;
      }
      const bend = computeFoliageBendOffset(
        tx,
        ty,
        nowMs,
        wind,
        swayStrength,
        playerFootX,
        playerFootY,
      );
      drawHangingCeilingBlades(
        ctx,
        foliagePalette(tile),
        tx,
        ty,
        bend,
        nowMs,
        seed,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Ambient living-world critters & sunbeam dust                               */
/* -------------------------------------------------------------------------- */

function drawButterfly(
  ctx: CanvasRenderingContext2D,
  worldX: number,
  worldY: number,
  wingsOpen: boolean,
  color: string,
): void {
  const x = Math.round(worldX);
  const y = Math.round(worldY);

  ctx.globalAlpha = 0.92;
  ctx.fillStyle = color;
  if (wingsOpen) {
    ctx.fillRect(x - 2, y, 2, 1);
    ctx.fillRect(x + 1, y, 2, 1);
    ctx.fillRect(x - 1, y + 1, 1, 1);
    ctx.fillRect(x + 1, y + 1, 1, 1);
  } else {
    ctx.fillRect(x - 1, y, 1, 1);
    ctx.fillRect(x + 1, y, 1, 1);
    ctx.fillRect(x - 1, y + 1, 1, 1);
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }
  ctx.fillStyle = BUTTERFLY_BODY;
  ctx.fillRect(x, y, 1, 2);
}

function drawDragonfly(
  ctx: CanvasRenderingContext2D,
  worldX: number,
  worldY: number,
  facingRight: boolean,
): void {
  const x = Math.round(worldX);
  const y = Math.round(worldY);

  ctx.globalAlpha = 0.86;
  ctx.fillStyle = DRAGONFLY_BODY;
  if (facingRight) {
    ctx.fillRect(x, y, 4, 1);
  } else {
    ctx.fillRect(x - 3, y, 4, 1);
  }

  ctx.fillStyle = DRAGONFLY_WING;
  ctx.fillRect(x, y - 1, 2, 1);
  ctx.fillRect(x + 1, y + 1, 1, 1);

  ctx.fillStyle = DRAGONFLY_HEAD;
  ctx.fillRect(facingRight ? x + 3 : x - 3, y, 1, 1);
}

function drawAmbientLife(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
  density: number,
): void {
  if (state.time.ambientLight < 0.45) {
    return;
  }

  const world = state.world;
  const width = world.width;
  const surfaceHeights = world.surfaceHeights;
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(width - 1, endTx);
  const minTy = Math.max(0, startTy);
  const maxTy = Math.min(world.height - 1, endTy);
  if (minTx > maxTx || minTy > maxTy) {
    return;
  }
  const viewSpanTx = maxTx - minTx + 1;
  const viewTop = minTy * TILE_SIZE;
  const viewBottom = (maxTy + 1) * TILE_SIZE;

  // Fluttering pixel butterflies above visible surface turf.
  const butterflyCount = Math.min(9, Math.round(5 * density));
  let butterfliesDrawn = 0;
  const butterflyCandidates = butterflyCount * 4;
  for (
    let i = 0;
    i < butterflyCandidates && butterfliesDrawn < butterflyCount;
    i += 1
  ) {
    const tx =
      minTx + Math.floor(scalarHash(i * 11.13 + 0.57) * viewSpanTx);
    const surfaceY = surfaceHeights[tx];
    if (!Number.isFinite(surfaceY) || surfaceY < minTy || surfaceY > maxTy) {
      continue;
    }
    const tile = tileAt(world, tx, surfaceY);
    if (tile !== TileType.Grass && tile !== TileType.JungleGrass) {
      continue;
    }
    if (tileAt(world, tx, surfaceY - 1) !== TileType.Air) {
      continue;
    }

    const seed = scalarHash(i * 3.71 + 1.9);
    const seed2 = scalarHash(i * 8.37 + 4.2);
    const t = nowMs * 0.0016 + seed * TAU;
    const x =
      tx * TILE_SIZE + TILE_SIZE * 0.5 + Math.sin(t) * 11 +
      Math.sin(t * 1.7 + 1.2) * 4;
    const y =
      surfaceY * TILE_SIZE -
      (10 + seed2 * 32) +
      Math.sin(t * 2) * 4.5;
    if (y < viewTop - 8 || y > viewBottom) {
      continue;
    }

    const wingColor =
      BUTTERFLY_WINGS[
        Math.floor(seed2 * BUTTERFLY_WINGS.length) % BUTTERFLY_WINGS.length
      ];
    drawButterfly(
      ctx,
      x,
      y,
      Math.sin(nowMs * 0.016 + seed * TAU) > 0,
      wingColor,
    );
    butterfliesDrawn += 1;
  }

  // Turquoise dragonflies skimming visible surface water.
  const dragonflyCount = Math.min(3, Math.round(3 * density));
  let dragonfliesDrawn = 0;
  for (
    let i = 0;
    i < dragonflyCount * 3 && dragonfliesDrawn < dragonflyCount;
    i += 1
  ) {
    const tx =
      minTx + Math.floor(scalarHash(i * 17.31 + 2.77) * viewSpanTx);
    let waterTy = -1;
    for (let ty = minTy; ty <= maxTy; ty += 1) {
      if (tileAt(world, tx, ty) !== TileType.WaterTile) {
        continue;
      }
      if (tileAt(world, tx, ty - 1) === TileType.Air) {
        waterTy = ty;
        break;
      }
    }
    if (waterTy < 0) {
      continue;
    }

    const seed = scalarHash(i * 6.41 + 5.7);
    const t = nowMs * 0.0026 + seed * TAU;
    const x =
      tx * TILE_SIZE + TILE_SIZE * 0.5 + Math.sin(t * 3.3) * 9 +
      Math.sin(t * 0.63) * 4;
    const y =
      waterTy * TILE_SIZE - (4 + seed * 8) + Math.sin(t * 2.1) * 2;
    if (y < viewTop || y > viewBottom) {
      continue;
    }

    drawDragonfly(ctx, x, y, Math.sin(t * 3.3) >= 0);
    dragonfliesDrawn += 1;
  }

  // Golden sunbeam dust drifting through the sunlit surface air.
  if (!isHeavyWeather(state)) {
    const moteCount = Math.min(24, Math.round(14 * density));
    const horizontalSpan = viewSpanTx * TILE_SIZE;
    const drift = nowMs * 0.006;
    for (let i = 0; i < moteCount; i += 1) {
      const tx =
        minTx +
        Math.floor(scalarHash(i * 4.37 + 0.91) * viewSpanTx);
      const surfaceY = surfaceHeights[tx];
      if (!Number.isFinite(surfaceY) || surfaceY < minTy || surfaceY > maxTy) {
        continue;
      }

      const seed = scalarHash(i * 5.17 + 7.3);
      const seed2 = scalarHash(i * 2.63 + 3.1);
      let driftX =
        (seed * horizontalSpan + drift + seed2 * 31) % horizontalSpan;
      if (driftX < 0) {
        driftX += horizontalSpan;
      }
      const x =
        minTx * TILE_SIZE +
        driftX +
        Math.sin(nowMs * 0.0009 + seed * TAU) * 9;
      const y =
        surfaceY * TILE_SIZE -
        4 -
        seed2 * 62 +
        Math.cos(nowMs * 0.0011 + seed * TAU) * 3;
      if (y < viewTop + 2 || y > surfaceY * TILE_SIZE - 2) {
        continue;
      }

      ctx.globalAlpha =
        0.18 + 0.26 * (0.5 + 0.5 * Math.sin(nowMs * 0.0022 + seed * TAU));
      ctx.fillStyle = SUNBEAM_MOTE;
      ctx.fillRect(Math.round(x), Math.round(y), seed > 0.6 ? 2 : 1, 1);
    }
  }
}

/**
 * Draws interactive wind-swaying foliage (surface turf, wildflowers, glowing
 * mushroom stalks, hanging cave growth) and the daytime living-world layer
 * (butterflies, dragonflies, sunbeam dust).
 */
export function drawSwayingFoliageAndLife(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
  settings: MaterialDetailSettingsView = getGraphicsSettings(),
): void {
  const swayStrength = settingNumber(settings.foliageSwayStrength, 1.0);
  const density = settingNumber(settings.ambientLifeDensity, 1.0);
  if (swayStrength <= 0.01 && density <= 0.01) {
    return;
  }
  if (endTx < startTx || endTy < startTy) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = 1;

  if (swayStrength > 0.01) {
    drawSurfaceFoliage(
      ctx,
      state,
      startTx,
      endTx,
      startTy,
      endTy,
      nowMs,
      clamp(swayStrength, 0, 1.5),
    );
  }

  if (density > 0.01) {
    drawAmbientLife(
      ctx,
      state,
      startTx,
      endTx,
      startTy,
      endTy,
      nowMs,
      clamp(density, 0, 1.5),
    );
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Distant sky songbird flocks                                                */
/* -------------------------------------------------------------------------- */

function drawSkyBird(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  nowMs: number,
  flockIndex: number,
  birdIndex: number,
): void {
  const flap = Math.sin(
    nowMs * 0.006 + flockIndex * 1.7 + birdIndex * 0.9,
  );
  const tipOffset = flap > 0.25 ? -1 : flap < -0.25 ? 1 : 0;

  ctx.fillStyle = BIRD_SILHOUETTE;
  ctx.fillRect(x - 2, y + tipOffset, 1, 1);
  ctx.fillRect(x - 1, y, 1, 1);
  ctx.fillRect(x, y, 1, 1);
  ctx.fillRect(x + 1, y, 1, 1);
  ctx.fillRect(x + 2, y + tipOffset, 1, 1);
}

/**
 * Screen-space distant flocks gliding across the upper-mid sky. Call after the
 * parallax mountains/height fog but before foreground terrain so the birds read
 * as genuinely far away.
 */
export function drawSkyBirdsOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewWidth: number,
  viewHeight: number,
  nowMs: number,
  settings: MaterialDetailSettingsView = getGraphicsSettings(),
): void {
  if (viewWidth <= 0 || viewHeight <= 0) {
    return;
  }
  if (state.time.ambientLight < 0.35) {
    return;
  }

  const density = clamp(settingNumber(settings.ambientLifeDensity, 1.0), 0, 1.5);
  if (density <= 0.01) {
    return;
  }
  if (isHeavyWeather(state)) {
    return;
  }

  const world = state.world;
  const camera = state.camera;
  const camTx = Math.floor(
    (camera.x + camera.width * 0.5) / TILE_SIZE,
  );
  const camTy = Math.floor(
    (camera.y + camera.height * 0.5) / TILE_SIZE,
  );
  const surfaceY = world.surfaceHeights[camTx] ?? world.height;
  if (camTy > surfaceY + 4) {
    return;
  }

  const flockCount = density >= 1.2 ? 2 : 1;
  const birdsPerFlock = density >= 1.0 ? 4 : 3;
  const span = viewWidth + 140;

  ctx.save();
  ctx.globalAlpha = 1;

  for (let flock = 0; flock < flockCount; flock += 1) {
    const direction = flock === 0 ? 1 : -1;
    let travel =
      (nowMs * 0.0045 + tileHash(flock, 7, 902) * span) % span;
    if (travel < 0) {
      travel += span;
    }
    const baseX =
      direction > 0 ? travel - 70 : viewWidth + 70 - travel;
    const baseY =
      viewHeight * (0.14 + flock * 0.1) +
      Math.sin(nowMs * 0.0008 + flock * 2.1) * 4;

    for (let bird = 0; bird < birdsPerFlock; bird += 1) {
      const centre = (birdsPerFlock - 1) * 0.5;
      const along = (bird - centre) * 8 * direction;
      const lateral = Math.abs(bird - centre) * 3;
      const birdX = Math.round(
        baseX + along + Math.sin(nowMs * 0.0012 + bird * 1.3) * 1.5,
      );
      const birdY = Math.round(
        baseY + lateral + Math.sin(nowMs * 0.0016 + bird * 0.7) * 1.5,
      );
      if (birdX < -8 || birdX > viewWidth + 8) {
        continue;
      }
      drawSkyBird(ctx, birdX, birdY, nowMs, flock, bird);
    }
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Local numeric guard (kept tiny & allocation-free)                          */
/* -------------------------------------------------------------------------- */

function clampSpecularStrength(value: number): number {
  return clamp(value, 0, 1.5);
}
