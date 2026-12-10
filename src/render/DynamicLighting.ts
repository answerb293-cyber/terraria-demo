import { TILE_DEFS, TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import { TileType, WallType } from '../types';
import type {
  GameState,
  ItemId,
  MinionKind,
  PillarKind,
  PlayerState,
  ProjectileKind,
  PylonBiome,
  SlashElement,
  WorldData,
} from '../types';
import { hasAccessory } from '../systems/InventorySystem';
import { computeRainOvercastFactor } from '../systems/WeatherSystem';
import { getGraphicsSettings, type GraphicsSettings } from './GraphicsSettings';
import {
  computeParallaxWeights,
  getBiomeAtTile,
  type ParallaxWeights,
} from './parallax';
import {
  hexToRgba,
  hexToUnitRgb,
  TERRARIA_PALETTE,
  type UnitRgb,
} from './TerrariaPalette';
import { SLASH_PALETTES } from './WeaponCombatVfx';

/** Shared Terraria palette anchors (resolved once, never per pixel). */
const TORCH_CORE_HEX = TERRARIA_PALETTE.cavern.lighting.torch_core;
const TORCH_FALLOFF_HEX = TERRARIA_PALETTE.cavern.lighting.torch_falloff;
const GLOW_CRYSTAL_HEX = TERRARIA_PALETTE.cavern.lighting.glow_crystal;
const FOREST_DAY_KEY_RGB = hexToUnitRgb(TERRARIA_PALETTE.forest.lighting.day);
const FOREST_DUSK_KEY_RGB = hexToUnitRgb(TERRARIA_PALETTE.forest.lighting.dusk);
const FOREST_NIGHT_KEY_RGB = hexToUnitRgb(TERRARIA_PALETTE.forest.lighting.night);
const CAVERN_AMBIENT_DARK_RGB = hexToUnitRgb(
  TERRARIA_PALETTE.cavern.lighting.ambient_dark,
);

/**
 * Slash element body colors resolved once at module load, so swinging a blade
 * never triggers hex parsing inside the per-frame light collection loop.
 */
const SLASH_LIGHT_RGB: Readonly<Record<SlashElement, UnitRgb>> = Object.freeze({
  fire: hexToUnitRgb(SLASH_PALETTES.fire.main),
  shadow: hexToUnitRgb(SLASH_PALETTES.shadow.main),
  terra: hexToUnitRgb(SLASH_PALETTES.terra.main),
  hallowed: hexToUnitRgb(SLASH_PALETTES.hallowed.main),
});

/**
 * v2.18.0 signature-weapon light colors, parsed once at module load so a swung
 * yo-yo, boomerang or flail never allocates a hex parser in the frame loop.
 */
const TERRARIAN_YOYO_LIGHT_RGB = hexToUnitRgb('#34d399');
const FLAME_WEAPON_LIGHT_RGB = hexToUnitRgb('#fb923c');
const PALADIN_HAMMER_LIGHT_RGB = hexToUnitRgb('#fde047');
const DAO_OF_POW_LIGHT_RGB = hexToUnitRgb('#c084fc');
const ENCHANTED_BOOMERANG_LIGHT_RGB = hexToUnitRgb('#60a5fa');

/** Particle colors are a small fixed set; cache each hex parse exactly once. */
const particleLightRgbCache = new Map<string, UnitRgb>();

function resolveParticleLightRgb(color: string): UnitRgb {
  const cached = particleLightRgbCache.get(color);
  if (cached !== undefined) {
    return cached;
  }
  const resolved = hexToUnitRgb(color);
  particleLightRgbCache.set(color, resolved);
  return resolved;
}

/** Lift the deep night palette into a readable moonlit key tint. */
const NIGHT_MOONLIGHT_LIFT = 3.1;

export interface LightEmitterTile {
  tx: number;
  ty: number;
  tile: TileType;
}

const MAX_DYNAMIC_LIGHTS = 48;
const GLOW_SPRITE_SIZE = 128;

// Pre-allocated flat SoA buffers for real-time dynamic lights (zero per-frame GC).
const dynLightTx = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightTy = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightRadiusSq = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightInvRadius = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightStrength = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightR = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightG = new Float32Array(MAX_DYNAMIC_LIGHTS);
const dynLightB = new Float32Array(MAX_DYNAMIC_LIGHTS);

// Per-row active light shortlist to skip irrelevant lights in the inner pixel loop.
const rowLightIndex = new Int32Array(MAX_DYNAMIC_LIGHTS);
const rowLightDySq = new Float32Array(MAX_DYNAMIC_LIGHTS);

// Reusable ImageData buffer sized to the visible tile grid.
let cachedLightmapData: ImageData | null = null;
let cachedLightmapW = 0;
let cachedLightmapH = 0;

interface GlowPaletteStop {
  offset: number;
  color: string;
}

type GlowSpriteKey =
  | 'torch_outer'
  | 'torch_core'
  | 'lava'
  | 'life_crystal'
  | 'demonite'
  | 'hellstone'
  | 'mythril'
  | 'adamantite'
  | 'excalibur'
  | 'terra'
  | 'star'
  | 'muramasa'
  | 'laser_red'
  | 'cursed_flame'
  | 'poison_dart'
  | 'angel_wings'
  | 'solar_wings'
  | 'zenith'
  | 'phantasmal'
  | 'stardust'
  | 'twins_minion'
  | 'pylon_forest'
  | 'pylon_snow'
  | 'pylon_desert'
  | 'pylon_jungle'
  | 'treasure'
  | 'starfury'
  | 'campfire'
  | 'sky_shrine'
  | 'solar'
  | 'vortex'
  | 'nebula'
  | 'celestial'
  | 'cultist'
  | 'glowing_mushroom'
  | 'gem_crystal'
  | 'lihzahrd_altar'
  | 'shimmer'
  | 'headlamp';

const GLOW_PALETTES: Record<GlowSpriteKey, readonly GlowPaletteStop[]> = {
  torch_outer: [
    { offset: 0, color: hexToRgba(TORCH_FALLOFF_HEX, 0.56) },
    { offset: 0.36, color: hexToRgba(TORCH_FALLOFF_HEX, 0.28) },
    { offset: 0.72, color: hexToRgba(TORCH_FALLOFF_HEX, 0.08) },
    { offset: 1, color: hexToRgba(TORCH_FALLOFF_HEX, 0) },
  ],
  torch_core: [
    { offset: 0, color: hexToRgba(TORCH_CORE_HEX, 0.78) },
    { offset: 0.42, color: hexToRgba(TORCH_CORE_HEX, 0.36) },
    { offset: 1, color: hexToRgba(TORCH_FALLOFF_HEX, 0) },
  ],
  lava: [
    { offset: 0, color: 'rgba(255, 212, 112, 0.55)' },
    { offset: 0.34, color: 'rgba(251, 146, 60, 0.34)' },
    { offset: 0.68, color: 'rgba(220, 38, 38, 0.14)' },
    { offset: 1, color: 'rgba(220, 38, 38, 0)' },
  ],
  life_crystal: [
    { offset: 0, color: 'rgba(252, 207, 232, 0.72)' },
    { offset: 0.38, color: 'rgba(244, 114, 182, 0.36)' },
    { offset: 0.74, color: 'rgba(236, 72, 153, 0.11)' },
    { offset: 1, color: 'rgba(236, 72, 153, 0)' },
  ],
  demonite: [
    { offset: 0, color: 'rgba(216, 180, 254, 0.64)' },
    { offset: 0.4, color: 'rgba(168, 85, 247, 0.32)' },
    { offset: 0.75, color: 'rgba(126, 34, 206, 0.10)' },
    { offset: 1, color: 'rgba(126, 34, 206, 0)' },
  ],
  hellstone: [
    { offset: 0, color: 'rgba(254, 240, 138, 0.65)' },
    { offset: 0.38, color: 'rgba(249, 115, 22, 0.36)' },
    { offset: 0.74, color: 'rgba(220, 38, 38, 0.11)' },
    { offset: 1, color: 'rgba(220, 38, 38, 0)' },
  ],
  mythril: [
    { offset: 0, color: 'rgba(153, 246, 228, 0.66)' },
    { offset: 0.4, color: 'rgba(20, 184, 166, 0.34)' },
    { offset: 0.76, color: 'rgba(13, 148, 136, 0.10)' },
    { offset: 1, color: 'rgba(13, 148, 136, 0)' },
  ],
  adamantite: [
    { offset: 0, color: 'rgba(253, 164, 175, 0.66)' },
    { offset: 0.4, color: 'rgba(225, 29, 72, 0.34)' },
    { offset: 0.76, color: 'rgba(190, 18, 60, 0.10)' },
    { offset: 1, color: 'rgba(190, 18, 60, 0)' },
  ],
  excalibur: [
    { offset: 0, color: 'rgba(254, 252, 232, 0.85)' },
    { offset: 0.36, color: 'rgba(250, 204, 21, 0.44)' },
    { offset: 0.72, color: 'rgba(245, 158, 11, 0.14)' },
    { offset: 1, color: 'rgba(245, 158, 11, 0)' },
  ],
  terra: [
    { offset: 0, color: 'rgba(236, 253, 245, 0.90)' },
    { offset: 0.34, color: 'rgba(52, 211, 153, 0.52)' },
    { offset: 0.72, color: 'rgba(16, 185, 129, 0.16)' },
    { offset: 1, color: 'rgba(5, 150, 105, 0)' },
  ],
  star: [
    { offset: 0, color: 'rgba(254, 249, 195, 0.80)' },
    { offset: 0.38, color: 'rgba(192, 132, 252, 0.40)' },
    { offset: 0.74, color: 'rgba(147, 51, 234, 0.12)' },
    { offset: 1, color: 'rgba(147, 51, 234, 0)' },
  ],
  muramasa: [
    { offset: 0, color: 'rgba(224, 242, 254, 0.74)' },
    { offset: 0.4, color: 'rgba(56, 189, 248, 0.36)' },
    { offset: 0.76, color: 'rgba(14, 116, 144, 0.10)' },
    { offset: 1, color: 'rgba(14, 116, 144, 0)' },
  ],
  laser_red: [
    { offset: 0, color: 'rgba(254, 205, 211, 0.80)' },
    { offset: 0.36, color: 'rgba(244, 63, 94, 0.42)' },
    { offset: 0.72, color: 'rgba(220, 38, 38, 0.12)' },
    { offset: 1, color: 'rgba(220, 38, 38, 0)' },
  ],
  cursed_flame: [
    { offset: 0, color: 'rgba(217, 249, 157, 0.78)' },
    { offset: 0.38, color: 'rgba(34, 197, 94, 0.42)' },
    { offset: 0.74, color: 'rgba(21, 128, 61, 0.12)' },
    { offset: 1, color: 'rgba(21, 128, 61, 0)' },
  ],
  poison_dart: [
    { offset: 0, color: 'rgba(220, 252, 231, 0.74)' },
    { offset: 0.36, color: 'rgba(34, 197, 94, 0.4)' },
    { offset: 0.72, color: 'rgba(21, 128, 61, 0.12)' },
    { offset: 1, color: 'rgba(20, 83, 45, 0)' },
  ],
  angel_wings: [
    { offset: 0, color: 'rgba(255, 253, 240, 0.70)' },
    { offset: 0.38, color: 'rgba(186, 230, 253, 0.32)' },
    { offset: 0.74, color: 'rgba(253, 224, 71, 0.10)' },
    { offset: 1, color: 'rgba(253, 224, 71, 0)' },
  ],
  solar_wings: [
    { offset: 0, color: 'rgba(255, 247, 210, 0.88)' },
    { offset: 0.34, color: 'rgba(251, 146, 60, 0.48)' },
    { offset: 0.7, color: 'rgba(220, 38, 38, 0.16)' },
    { offset: 1, color: 'rgba(220, 38, 38, 0)' },
  ],
  zenith: [
    { offset: 0, color: 'rgba(248, 250, 252, 0.94)' },
    { offset: 0.3, color: 'rgba(56, 189, 248, 0.56)' },
    { offset: 0.62, color: 'rgba(192, 132, 252, 0.24)' },
    { offset: 1, color: 'rgba(16, 185, 129, 0)' },
  ],
  phantasmal: [
    { offset: 0, color: 'rgba(236, 254, 255, 0.88)' },
    { offset: 0.35, color: 'rgba(45, 212, 191, 0.52)' },
    { offset: 0.72, color: 'rgba(13, 148, 136, 0.16)' },
    { offset: 1, color: 'rgba(15, 118, 110, 0)' },
  ],
  stardust: [
    { offset: 0, color: 'rgba(254, 252, 232, 0.90)' },
    { offset: 0.3, color: 'rgba(56, 189, 248, 0.58)' },
    { offset: 0.66, color: 'rgba(253, 224, 71, 0.22)' },
    { offset: 1, color: 'rgba(14, 116, 144, 0)' },
  ],
  twins_minion: [
    { offset: 0, color: 'rgba(255, 228, 230, 0.86)' },
    { offset: 0.34, color: 'rgba(239, 68, 68, 0.48)' },
    { offset: 0.68, color: 'rgba(74, 222, 128, 0.18)' },
    { offset: 1, color: 'rgba(20, 83, 45, 0)' },
  ],
  pylon_forest: [
    { offset: 0, color: 'rgba(220, 252, 231, 0.50)' },
    { offset: 0.35, color: 'rgba(34, 197, 94, 0.22)' },
    { offset: 0.68, color: 'rgba(21, 128, 61, 0.06)' },
    { offset: 1, color: 'rgba(21, 128, 61, 0)' },
  ],
  pylon_snow: [
    { offset: 0, color: 'rgba(224, 242, 254, 0.50)' },
    { offset: 0.35, color: 'rgba(56, 189, 248, 0.22)' },
    { offset: 0.68, color: 'rgba(2, 132, 199, 0.06)' },
    { offset: 1, color: 'rgba(2, 132, 199, 0)' },
  ],
  pylon_desert: [
    { offset: 0, color: 'rgba(254, 243, 199, 0.50)' },
    { offset: 0.35, color: 'rgba(245, 158, 11, 0.22)' },
    { offset: 0.68, color: 'rgba(180, 83, 9, 0.06)' },
    { offset: 1, color: 'rgba(180, 83, 9, 0)' },
  ],
  pylon_jungle: [
    { offset: 0, color: 'rgba(236, 252, 203, 0.50)' },
    { offset: 0.35, color: 'rgba(132, 204, 22, 0.22)' },
    { offset: 0.68, color: 'rgba(77, 124, 15, 0.06)' },
    { offset: 1, color: 'rgba(77, 124, 15, 0)' },
  ],
  treasure: [
    { offset: 0, color: 'rgba(254, 240, 138, 0.52)' },
    { offset: 0.45, color: 'rgba(245, 158, 11, 0.22)' },
    { offset: 1, color: 'rgba(245, 158, 11, 0)' },
  ],
  starfury: [
    { offset: 0, color: 'rgba(255, 247, 237, 0.88)' },
    { offset: 0.34, color: 'rgba(244, 114, 182, 0.52)' },
    { offset: 0.7, color: 'rgba(253, 224, 71, 0.18)' },
    { offset: 1, color: 'rgba(190, 24, 93, 0)' },
  ],
  campfire: [
    { offset: 0, color: 'rgba(255, 247, 237, 0.82)' },
    { offset: 0.34, color: 'rgba(251, 146, 60, 0.5)' },
    { offset: 0.7, color: 'rgba(234, 88, 12, 0.16)' },
    { offset: 1, color: 'rgba(154, 52, 18, 0)' },
  ],
  sky_shrine: [
    { offset: 0, color: 'rgba(254, 249, 195, 0.72)' },
    { offset: 0.34, color: 'rgba(244, 114, 182, 0.38)' },
    { offset: 0.7, color: 'rgba(250, 204, 21, 0.14)' },
    { offset: 1, color: 'rgba(168, 85, 247, 0)' },
  ],
  solar: [
    { offset: 0, color: 'rgba(254, 249, 195, 0.92)' },
    { offset: 0.32, color: 'rgba(253, 224, 71, 0.52)' },
    { offset: 0.68, color: 'rgba(249, 115, 22, 0.2)' },
    { offset: 1, color: 'rgba(194, 65, 12, 0)' },
  ],
  vortex: [
    { offset: 0, color: 'rgba(204, 251, 241, 0.88)' },
    { offset: 0.34, color: 'rgba(94, 234, 212, 0.5)' },
    { offset: 0.7, color: 'rgba(20, 184, 166, 0.18)' },
    { offset: 1, color: 'rgba(15, 118, 110, 0)' },
  ],
  nebula: [
    { offset: 0, color: 'rgba(245, 208, 254, 0.9)' },
    { offset: 0.32, color: 'rgba(232, 121, 249, 0.52)' },
    { offset: 0.68, color: 'rgba(192, 132, 252, 0.2)' },
    { offset: 1, color: 'rgba(126, 34, 206, 0)' },
  ],
  celestial: [
    { offset: 0, color: 'rgba(224, 242, 254, 0.9)' },
    { offset: 0.32, color: 'rgba(34, 211, 238, 0.52)' },
    { offset: 0.68, color: 'rgba(129, 140, 248, 0.2)' },
    { offset: 1, color: 'rgba(76, 29, 149, 0)' },
  ],
  cultist: [
    { offset: 0, color: 'rgba(224, 242, 254, 0.8)' },
    { offset: 0.32, color: 'rgba(56, 189, 248, 0.46)' },
    { offset: 0.68, color: 'rgba(250, 204, 21, 0.18)' },
    { offset: 1, color: 'rgba(30, 64, 175, 0)' },
  ],
  glowing_mushroom: [
    { offset: 0, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.72) },
    { offset: 0.34, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.38) },
    { offset: 0.7, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.14) },
    { offset: 1, color: hexToRgba(GLOW_CRYSTAL_HEX, 0) },
  ],
  gem_crystal: [
    { offset: 0, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.68) },
    { offset: 0.34, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.34) },
    { offset: 0.7, color: hexToRgba(GLOW_CRYSTAL_HEX, 0.12) },
    { offset: 1, color: hexToRgba(GLOW_CRYSTAL_HEX, 0) },
  ],
  lihzahrd_altar: [
    { offset: 0, color: hexToRgba('#fbbf24', 0.82) },
    { offset: 0.32, color: hexToRgba('#fbbf24', 0.46) },
    { offset: 0.66, color: hexToRgba('#d97706', 0.18) },
    { offset: 1, color: hexToRgba('#b45309', 0) },
  ],
  shimmer: [
    { offset: 0, color: hexToRgba('#f5d0fe', 0.74) },
    { offset: 0.28, color: hexToRgba('#e879f9', 0.5) },
    { offset: 0.58, color: hexToRgba('#c084fc', 0.26) },
    { offset: 0.82, color: hexToRgba('#67e8f9', 0.1) },
    { offset: 1, color: 'rgba(103, 232, 249, 0)' },
  ],
  headlamp: [
    { offset: 0, color: 'rgba(254, 249, 195, 0.85)' },
    { offset: 0.34, color: 'rgba(250, 204, 21, 0.42)' },
    { offset: 0.7, color: 'rgba(217, 119, 6, 0.12)' },
    { offset: 1, color: 'rgba(217, 119, 6, 0)' },
  ],
};

const glowSpriteCache: Partial<Record<GlowSpriteKey, HTMLCanvasElement | null>> = {};

/**
 * Live bloom multiplier applied inside `drawGlowStamp`. Kept module-local so the
 * additive stamping loop stays allocation free while `renderColoredLightBlooms`
 * temporarily overrides it.
 */
let activeBloomScale = 1;

/** Narkowicz ACES maps linear white 1.0 to 0.8038; normalize it back to white. */
const ACES_FILMIC_WHITE_INV = 1 / 0.803797;

/** Zero-GC Narkowicz ACES filmic curve for one linear RGB channel. */
function acesFilmicChannel(value: number): number {
  const v = value > 0 ? value : 0;
  return (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
}

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/** A single linear RGB sample in the 0..1 range. */
export interface RgbLightSample {
  r: number;
  g: number;
  b: number;
}

/**
 * Computes the rich colored shadow floor used by the true-RGB lightmap.
 *
 * The result is deliberately chromatic (never muddy grey): a cool slate-indigo
 * base is pushed toward dusk violet, corruption purple, mushroom navy, or the
 * warm crimson of the underworld / a blood moon.
 */
export function computeAmbientShadowRgb(
  weights: ParallaxWeights,
  hellMix: number,
  bloodMoonMix: number,
  inMushroom: boolean,
  settings?: Readonly<GraphicsSettings>,
): RgbLightSample {
  // Standard day/night cavern: cool deep Terraria slate-indigo.
  let r = lerp(0.11, 0.09, weights.nightFactor);
  let g = lerp(0.14, 0.12, weights.nightFactor);
  let b = lerp(0.22, 0.21, weights.nightFactor);

  // Dusk: subtle dusky violet.
  const duskMix = clamp01(weights.duskFactor);
  r = lerp(r, 0.15, duskMix);
  g = lerp(g, 0.12, duskMix);
  b = lerp(b, 0.22, duskMix);

  // Corruption: deep eerie purple.
  const corruptMix = clamp01(weights.corruptionWeight);
  r = lerp(r, 0.16, corruptMix);
  g = lerp(g, 0.1, corruptMix);
  b = lerp(b, 0.24, corruptMix);

  // Mushroom zone: deep bioluminescent navy.
  if (inMushroom) {
    r = 0.09;
    g = 0.16;
    b = 0.3;
  }

  // Underworld: warm volcanic crimson.
  const hell = clamp01(hellMix);
  r = lerp(r, 0.24, hell);
  g = lerp(g, 0.09, hell);
  b = lerp(b, 0.09, hell);

  // Blood Moon: crimson wash.
  const blood = clamp01(bloodMoonMix);
  r = lerp(r, 0.24, blood);
  g = lerp(g, 0.08, blood);
  b = lerp(b, 0.11, blood);

  // Legacy 4-argument calls keep the frozen v2.0.0 baseline exactly.
  if (settings === undefined) {
    return { r: clamp01(r), g: clamp01(g), b: clamp01(b) };
  }

  // Warm underworld / blood-moon shadows keep their crimson identity untouched.
  const warmDominance = Math.max(hell, blood);
  const coolWeight = 1 - warmDominance;

  // Art Director Fix #1: tame the neon royal-blue base into an authentic
  // Terraria desaturated cool slate *before* the live-tunable lift. Balancing
  // red up toward the blue channel and pulling blue down keeps caverns moody
  // without the electric-blue denim static that ACES used to amplify.
  if (coolWeight > 0) {
    const slateWeight =
      0.52 * coolWeight * (1 - corruptMix) * (inMushroom ? 0 : 1);
    const blueTameWeight =
      0.55 * coolWeight * (1 - corruptMix) * (inMushroom ? 0 : 1);
    r = lerp(r, Math.max(r, b * 0.64), slateWeight);
    b = lerp(b, b * 0.86, blueTameWeight);
  }

  // Live-tunable lift: the 0.15 baseline floor is a neutral 1.0x multiplier.
  const lift = settings.ambientShadowFloor / 0.15;
  r *= lift;
  g *= lift;
  b *= lift;

  // Push ordinary shadows cooler by lowering red and lifting blue. The shift is
  // gentler than the legacy ramp so default coolness stays slate, not electric.
  if (coolWeight > 0) {
    const coolShift = (settings.shadowCoolness - 0.5) * 0.16 * coolWeight;
    r -= coolShift * 0.26;
    b += coolShift * 0.34;
  }

  return {
    r: Math.min(0.42, Math.max(0.05, r)),
    g: Math.min(0.42, Math.max(0.05, g)),
    b: Math.min(0.42, Math.max(0.05, b)),
  };
}

/**
 * Art Director Fix #1: burial occlusion factor for an opaque underground tile.
 *
 * Deeply buried solid rock interior receives a calm fog-of-war shadow floor,
 * while anything exposed to a cave/air pocket keeps full cavern readability.
 * Returns 1.0 (no occlusion) for out-of-bounds / surface / non-opaque tiles.
 * Allocation-free and pure, so the lightmap loop can call it per tile.
 */
export function computeSolidBurialOcclusion(
  world: WorldData,
  tx: number,
  ty: number,
): number {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return 1.0;
  }

  const surface = world.surfaceHeights[tx] ?? world.height;
  if (ty <= surface) {
    return 1.0;
  }

  const tiles = world.tiles;
  const tile = tiles[ty * world.width + tx] as TileType;
  if (!TILE_DEFS[tile].opaque) {
    return 1.0;
  }

  // Full exposed cavern readability when any cardinal side opens to air/water.
  if (
    !isOpaqueTileAt(world, tx, ty - 1) ||
    !isOpaqueTileAt(world, tx, ty + 1) ||
    !isOpaqueTileAt(world, tx - 1, ty) ||
    !isOpaqueTileAt(world, tx + 1, ty)
  ) {
    return 1.0;
  }

  // One tile behind a surface or cave wall: a smooth, velvety earth-to-rock
  // transition that removes the harsh black trench above stone.
  if (
    !isOpaqueTileAt(world, tx - 1, ty - 1) ||
    !isOpaqueTileAt(world, tx + 1, ty - 1) ||
    !isOpaqueTileAt(world, tx - 1, ty + 1) ||
    !isOpaqueTileAt(world, tx + 1, ty + 1) ||
    !isOpaqueTileAt(world, tx, ty - 2) ||
    !isOpaqueTileAt(world, tx, ty + 2) ||
    !isOpaqueTileAt(world, tx - 2, ty) ||
    !isOpaqueTileAt(world, tx + 2, ty)
  ) {
    return 0.62;
  }

  // Deeply buried solid opaque interior: calm deep Terraria fog-of-war.
  return 0.26;
}

/** True when the tile coordinate is in bounds and an opaque foreground tile. */
function isOpaqueTileAt(world: WorldData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return false;
  }
  const tile = world.tiles[ty * world.width + tx] as TileType;
  return TILE_DEFS[tile].opaque;
}

function getGlowSprite(key: GlowSpriteKey): HTMLCanvasElement | null {
  const existing = glowSpriteCache[key];
  if (existing !== undefined) {
    return existing;
  }
  if (typeof document === 'undefined') {
    glowSpriteCache[key] = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = GLOW_SPRITE_SIZE;
  canvas.height = GLOW_SPRITE_SIZE;
  const gCtx = canvas.getContext('2d');
  if (!gCtx) {
    glowSpriteCache[key] = null;
    return null;
  }
  const half = GLOW_SPRITE_SIZE * 0.5;
  const grad = gCtx.createRadialGradient(half, half, 0, half, half, half);
  const stops = GLOW_PALETTES[key];
  for (let i = 0; i < stops.length; i += 1) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  gCtx.fillStyle = grad;
  gCtx.fillRect(0, 0, GLOW_SPRITE_SIZE, GLOW_SPRITE_SIZE);
  glowSpriteCache[key] = canvas;
  return canvas;
}

function drawGlowStamp(
  ctx: CanvasRenderingContext2D,
  key: GlowSpriteKey,
  cx: number,
  cy: number,
  radius: number,
  alpha: number,
): void {
  if (radius <= 0.5 || alpha <= 0.004) {
    return;
  }
  const sprite = getGlowSprite(key);
  if (sprite) {
    ctx.globalAlpha = clamp01(alpha * activeBloomScale);
    ctx.drawImage(sprite, cx - radius, cy - radius, radius * 2, radius * 2);
    return;
  }
  // Headless / non-DOM fallback
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  const stops = GLOW_PALETTES[key];
  for (let i = 0; i < stops.length; i += 1) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  ctx.globalAlpha = clamp01(alpha * activeBloomScale);
  ctx.fillStyle = grad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

function getHeldItemId(player: PlayerState): ItemId | null {
  const slot = player.inventory[player.selectedSlot];
  return slot ? slot.itemId : null;
}

function getPylonGlowKey(biome: PylonBiome): GlowSpriteKey {
  switch (biome) {
    case 'snow':
      return 'pylon_snow';
    case 'desert':
      return 'pylon_desert';
    case 'jungle':
      return 'pylon_jungle';
    case 'forest':
    default:
      return 'pylon_forest';
  }
}

function getPylonItemBiome(itemId: ItemId | null): PylonBiome | null {
  switch (itemId) {
    case 'forest_pylon':
      return 'forest';
    case 'snow_pylon':
      return 'snow';
    case 'desert_pylon':
      return 'desert';
    case 'jungle_pylon':
      return 'jungle';
    default:
      return null;
  }
}

function getMinionGlowKey(kind: MinionKind): GlowSpriteKey {
  switch (kind) {
    case 'stardust_dragon':
      return 'stardust';
    case 'mini_twins':
      return 'twins_minion';
    case 'baby_slime':
    default:
      return 'muramasa';
  }
}

function hasSolarWingsEquipped(player: PlayerState): boolean {
  const acc = player.accessories;
  if (!acc) {
    return false;
  }
  for (let i = 0; i < acc.length; i += 1) {
    if (acc[i] === 'solar_wings') {
      return true;
    }
  }
  return false;
}

function hasAngelWingsEquipped(player: PlayerState): boolean {
  const acc = player.accessories;
  if (!acc) {
    return false;
  }
  for (let i = 0; i < acc.length; i += 1) {
    if (acc[i] === 'angel_wings') {
      return true;
    }
  }
  return false;
}

function isWingsFlying(player: PlayerState): boolean {
  if ((!hasAngelWingsEquipped(player) && !hasSolarWingsEquipped(player)) || player.onGround) {
    return false;
  }
  return (player.wingFlightTime ?? 0) > 0 || player.isGliding === true;
}

type RgbTriplet = readonly [number, number, number];

const RGB_TORCH: RgbTriplet = [1.0, 0.78, 0.44];
const RGB_PYLON_FOREST: RgbTriplet = [0.55, 1.0, 0.65];
const RGB_PYLON_SNOW: RgbTriplet = [0.72, 0.9, 1.0];
const RGB_PYLON_DESERT: RgbTriplet = [1.0, 0.82, 0.45];
const RGB_PYLON_JUNGLE: RgbTriplet = [0.52, 1.0, 0.62];

function getPylonBiomeRgb(biome: PylonBiome): RgbTriplet {
  switch (biome) {
    case 'snow':
      return RGB_PYLON_SNOW;
    case 'desert':
      return RGB_PYLON_DESERT;
    case 'jungle':
      return RGB_PYLON_JUNGLE;
    case 'forest':
    default:
      return RGB_PYLON_FOREST;
  }
}

/** Natural RGB tint for the light carried by the held item. */
function getHeldItemLightRgb(itemId: ItemId | null): RgbTriplet {
  switch (itemId) {
    case 'torch':
      return RGB_TORCH;
    case 'campfire':
      return [1.0, 0.72, 0.38];
    case 'zenith':
      return [0.72, 0.95, 1.0];
    case 'seedler':
      return [0.42, 1.0, 0.62];
    case 'bee_gun':
      return [1.0, 0.88, 0.35];
    case 'terra_blade':
      return [0.42, 1.0, 0.66];
    case 'excalibur':
      return [1.0, 0.92, 0.64];
    case 'starfury':
      return [1.0, 0.9, 0.62];
    case 'gem_staff':
      return [0.4, 0.8, 1.0];
    case 'gold_sword':
      return [1.0, 0.85, 0.42];
    case 'molten_sword':
      return [1.0, 0.48, 0.2];
    case 'star_staff':
      return [1.0, 0.94, 0.7];
    case 'spark_wand':
      return RGB_TORCH;
    case 'mythril_sword':
      return [0.62, 0.9, 1.0];
    case 'muramasa':
      return [0.68, 0.52, 1.0];
    case 'demonite_sword':
      return [0.7, 0.4, 1.0];
    case 'ice_blade':
      return [0.58, 0.88, 1.0];
    case 'blade_of_grass':
      return [0.42, 1.0, 0.5];
    case 'vampire_knives':
      return [1.0, 0.3, 0.38];
    case 'shadowflame_knife':
      return [0.68, 0.4, 1.0];
    case 'influx_waver':
      return [0.45, 1.0, 0.88];
    case 'stardust_dragon_staff':
      return [0.62, 0.85, 1.0];
    case 'optic_staff':
      return [1.0, 0.3, 0.35];
    case 'slime_staff':
      return [0.55, 0.9, 1.0];
    case 'solar_eruption':
      return [1.0, 0.62, 0.24];
    case 'vortex_beater':
      return [0.3, 0.92, 0.88];
    case 'nebula_arcanum':
      return [0.93, 0.42, 1.0];
    case 'phantasm':
      return [0.68, 0.88, 1.0];
    case 'cultist_medallion':
      return [0.62, 0.48, 1.0];
    case 'forest_pylon':
      return RGB_PYLON_FOREST;
    case 'snow_pylon':
      return RGB_PYLON_SNOW;
    case 'desert_pylon':
      return RGB_PYLON_DESERT;
    case 'jungle_pylon':
      return RGB_PYLON_JUNGLE;
    default:
      return [1.0, 0.94, 0.76];
  }
}

/** Natural RGB tint for glowing projectiles, keyed by projectile kind. */
function getProjectileLightRgb(kind: ProjectileKind | undefined): RgbTriplet {
  switch (kind) {
    case 'cursed_flame':
      return [0.45, 1.0, 0.4];
    case 'poison_dart':
      // Vivid emerald poison (#22c55e).
      return [0.133, 0.773, 0.369];
    case 'cursed_fireball':
      // Vivid cursed-green (132, 204, 22).
      return [0.518, 0.8, 0.086];
    case 'excalibur_beam':
      return [1.0, 0.92, 0.65];
    case 'terra_beam':
      return [0.42, 1.0, 0.6];
    case 'zenith_blade':
      return [0.72, 0.95, 1.0];
    case 'phantasmal_sphere':
    case 'phantasmal_bolt':
    case 'martian_laser':
      return [0.45, 0.75, 1.0];
    case 'influx_beam':
      return [0.5, 1.0, 0.9];
    case 'minion_laser':
      return [1.0, 0.3, 0.2];
    case 'starfury_star':
      return [1.0, 0.9, 0.6];
    case 'harpy_feather':
      return [1.0, 0.85, 0.6];
    case 'solar_flare':
      return [1.0, 0.6, 0.2];
    case 'vortex_bullet':
    case 'vortex_rocket':
      return [0.3, 0.9, 0.9];
    case 'nebula_orb':
      return [0.9, 0.4, 1.0];
    case 'celestial_bolt':
      return [0.7, 0.85, 1.0];
    case 'gem_bolt':
      return [0.4, 0.8, 1.0];
    case 'ice_bolt':
      return [0.6, 0.9, 1.0];
    case 'chaos_ball':
    case 'shadowflame_dagger':
      return [0.72, 0.5, 1.0];
    case 'vampire_knife':
    case 'flesh_laser':
    case 'twin_laser':
      return [1.0, 0.25, 0.35];
    case 'thorn_ball':
      return [1.0, 0.6, 0.8];
    case 'plantera_seed':
    case 'seedler_nut':
    case 'seedler_shard':
    case 'spore_orb':
      return [0.5, 1.0, 0.45];
    case 'homing_bee':
    case 'bee_stinger':
      return [1.0, 0.9, 0.35];
    case 'queen_gel':
      // Vivid Queen Slime pink-violet (#f472b6).
      return [0.957, 0.447, 0.714];
    case 'golem_laser':
      // Blazing Solar gold-orange (#fbbf24).
      return [0.984, 0.749, 0.141];
    case 'fishron_bubble':
      // Clear sea-cyan (#38bdf8).
      return [0.22, 0.741, 0.973];
    case 'sharkron':
      // Deep ocean cyan (#06b6d4).
      return [0.024, 0.714, 0.831];
    case 'prismatic_bolt':
      // Empress prismatic pink (#f472b6); the VFX cycles its HSL phase.
      return [0.957, 0.447, 0.714];
    case 'ethereal_lance':
      // Holy rainbow white-gold (#fef08a).
      return [0.996, 0.941, 0.541];
    case 'typhoon_blade':
      // Electric azure (#22d3ee).
      return [0.133, 0.827, 0.933];
    case 'nightglow_bolt':
      // Starlit violet-gold (#c084fc).
      return [0.753, 0.518, 0.988];
    case 'enchanted_dagger':
      // Bright silver-pink (#f9a8d4).
      return [0.976, 0.659, 0.831];
    case 'crystal_shard_bolt':
      // Vivid hallow magenta (#f472b6) with an ice-blue VFX body.
      return [0.957, 0.447, 0.714];
    case 'rainbow_bolt':
      // Radiant rainbow gold highlight (#fde047); a second pink light is
      // queued next to it so the bolt reads as a true prismatic source.
      return [0.992, 0.878, 0.278];
    case 'star':
      return [1.0, 0.94, 0.7];
    case 'fireball':
    case 'prime_bomb':
    case 'hell_arrow':
    default:
      return [1.0, 0.5, 0.2];
  }
}

/** RGB tint for each celestial pillar kind. */
function getPillarLightRgb(kind: PillarKind): RgbTriplet {
  switch (kind) {
    case 'solar':
      return [1.0, 0.6, 0.22];
    case 'vortex':
      return [0.3, 0.92, 0.9];
    case 'nebula':
      return [0.93, 0.45, 1.0];
    case 'stardust':
    default:
      return [0.6, 0.85, 1.0];
  }
}

function getHeldItemLightSpec(
  itemId: ItemId | null,
  swinging: boolean,
  tSec: number,
): { radius: number; strength: number; sprite: GlowSpriteKey; bloomRadius: number; bloomAlpha: number } | null {
  switch (itemId) {
    case 'torch': {
      const flicker = 0.94 + 0.06 * Math.sin(tSec * 9.2);
      return {
        radius: 8.6 * flicker,
        strength: 0.96,
        sprite: 'torch_outer',
        bloomRadius: 68 * flicker,
        bloomAlpha: 0.72 * flicker,
      };
    }
    case 'zenith':
      return {
        radius: swinging ? 10.8 : 8.6,
        strength: swinging ? 1.0 : 0.94,
        sprite: 'zenith',
        bloomRadius: swinging ? 92 : 64,
        bloomAlpha: swinging ? 0.88 : 0.58,
      };
    case 'seedler':
      return {
        radius: swinging ? 9.2 : 7.2,
        strength: swinging ? 0.96 : 0.84,
        sprite: 'terra',
        bloomRadius: swinging ? 78 : 54,
        bloomAlpha: swinging ? 0.74 : 0.46,
      };
    case 'bee_gun':
      return {
        radius: swinging ? 6.2 : 4.8,
        strength: swinging ? 0.82 : 0.64,
        sprite: 'excalibur',
        bloomRadius: swinging ? 52 : 36,
        bloomAlpha: swinging ? 0.54 : 0.32,
      };
    case 'terra_blade':
      return {
        radius: swinging ? 9.6 : 7.8,
        strength: swinging ? 1.0 : 0.9,
        sprite: 'terra',
        bloomRadius: swinging ? 82 : 58,
        bloomAlpha: swinging ? 0.78 : 0.5,
      };
    case 'excalibur':
      return {
        radius: swinging ? 8.6 : 7.0,
        strength: swinging ? 0.96 : 0.84,
        sprite: 'excalibur',
        bloomRadius: swinging ? 72 : 52,
        bloomAlpha: swinging ? 0.72 : 0.46,
      };
    case 'starfury':
      return {
        radius: swinging ? 9.4 : 7.6,
        strength: swinging ? 0.98 : 0.86,
        sprite: 'starfury',
        bloomRadius: swinging ? 92 : 70,
        bloomAlpha: swinging ? 0.82 : 0.56,
      };
    case 'gem_staff':
      return {
        radius: 7.2,
        strength: 0.9,
        sprite: 'gem_crystal',
        bloomRadius: swinging ? 68 : 56,
        bloomAlpha: swinging ? 0.72 : 0.52,
      };
    case 'gold_sword':
      return {
        radius: 4.5,
        strength: 0.62,
        sprite: 'headlamp',
        bloomRadius: swinging ? 48 : 38,
        bloomAlpha: swinging ? 0.62 : 0.44,
      };
    case 'campfire': {
      const flicker = 0.94 + 0.06 * Math.sin(tSec * 11.3);
      return {
        radius: 7.4 * flicker,
        strength: 0.9,
        sprite: 'campfire',
        bloomRadius: 85 * flicker,
        bloomAlpha: 0.78 * flicker,
      };
    }
    case 'molten_sword':
      return {
        radius: swinging ? 7.8 : 6.4,
        strength: swinging ? 0.92 : 0.80,
        sprite: 'hellstone',
        bloomRadius: swinging ? 64 : 48,
        bloomAlpha: swinging ? 0.66 : 0.44,
      };
    case 'star_staff':
      return {
        radius: swinging ? 7.4 : 6.2,
        strength: swinging ? 0.90 : 0.80,
        sprite: 'star',
        bloomRadius: swinging ? 60 : 48,
        bloomAlpha: swinging ? 0.62 : 0.46,
      };
    case 'spark_wand':
      return {
        radius: swinging ? 6.8 : 5.8,
        strength: swinging ? 0.86 : 0.76,
        sprite: 'torch_outer',
        bloomRadius: swinging ? 56 : 44,
        bloomAlpha: swinging ? 0.58 : 0.42,
      };
    case 'mythril_sword':
      return {
        radius: swinging ? 6.8 : 5.5,
        strength: swinging ? 0.84 : 0.70,
        sprite: 'mythril',
        bloomRadius: swinging ? 54 : 40,
        bloomAlpha: swinging ? 0.56 : 0.36,
      };
    case 'muramasa':
      return {
        radius: swinging ? 6.6 : 5.4,
        strength: swinging ? 0.82 : 0.68,
        sprite: 'muramasa',
        bloomRadius: swinging ? 52 : 40,
        bloomAlpha: swinging ? 0.56 : 0.38,
      };
    case 'demonite_sword':
      return {
        radius: swinging ? 6.4 : 5.2,
        strength: swinging ? 0.78 : 0.66,
        sprite: 'demonite',
        bloomRadius: swinging ? 50 : 38,
        bloomAlpha: swinging ? 0.54 : 0.36,
      };
    case 'ice_blade':
      return {
        radius: swinging ? 6.8 : 5.6,
        strength: swinging ? 0.90 : 0.74,
        sprite: 'muramasa',
        bloomRadius: swinging ? 58 : 42,
        bloomAlpha: swinging ? 0.62 : 0.42,
      };
    case 'blade_of_grass':
      return {
        radius: swinging ? 8.0 : 6.4,
        strength: swinging ? 0.94 : 0.80,
        sprite: 'terra',
        bloomRadius: swinging ? 68 : 48,
        bloomAlpha: swinging ? 0.68 : 0.46,
      };
    case 'vampire_knives':
      return {
        radius: swinging ? 6.2 : 4.9,
        strength: swinging ? 0.82 : 0.68,
        sprite: 'laser_red',
        bloomRadius: swinging ? 48 : 34,
        bloomAlpha: swinging ? 0.60 : 0.40,
      };
    case 'shadowflame_knife':
      return {
        radius: swinging ? 6.6 : 5.3,
        strength: swinging ? 0.86 : 0.72,
        sprite: 'demonite',
        bloomRadius: swinging ? 54 : 40,
        bloomAlpha: swinging ? 0.62 : 0.42,
      };
    case 'influx_waver':
      return {
        radius: swinging ? 8.8 : 7.2,
        strength: swinging ? 0.98 : 0.88,
        sprite: 'phantasmal',
        bloomRadius: swinging ? 74 : 56,
        bloomAlpha: swinging ? 0.78 : 0.54,
      };
    case 'stardust_dragon_staff':
      return {
        radius: swinging ? 9.4 : 8.0,
        strength: swinging ? 0.98 : 0.90,
        sprite: 'stardust',
        bloomRadius: swinging ? 100 : 82,
        bloomAlpha: swinging ? 0.86 : 0.62,
      };
    case 'optic_staff':
      return {
        radius: swinging ? 7.4 : 6.2,
        strength: swinging ? 0.94 : 0.82,
        sprite: 'laser_red',
        bloomRadius: swinging ? 78 : 60,
        bloomAlpha: swinging ? 0.74 : 0.52,
      };
    case 'slime_staff':
      return {
        radius: swinging ? 6.4 : 5.4,
        strength: swinging ? 0.86 : 0.74,
        sprite: 'muramasa',
        bloomRadius: swinging ? 65 : 50,
        bloomAlpha: swinging ? 0.62 : 0.44,
      };
    case 'solar_eruption':
      return {
        radius: swinging ? 9.6 : 7.9,
        strength: swinging ? 1.0 : 0.9,
        sprite: 'solar',
        bloomRadius: swinging ? 105 : 84,
        bloomAlpha: swinging ? 0.80 : 0.58,
      };
    case 'vortex_beater':
      return {
        radius: swinging ? 8.2 : 6.8,
        strength: swinging ? 0.94 : 0.84,
        sprite: 'vortex',
        bloomRadius: swinging ? 85 : 66,
        bloomAlpha: swinging ? 0.74 : 0.52,
      };
    case 'nebula_arcanum':
      return {
        radius: swinging ? 9.3 : 7.8,
        strength: swinging ? 0.98 : 0.9,
        sprite: 'nebula',
        bloomRadius: swinging ? 98 : 78,
        bloomAlpha: swinging ? 0.78 : 0.56,
      };
    case 'phantasm':
      return {
        radius: swinging ? 8.5 : 7.1,
        strength: swinging ? 0.94 : 0.86,
        sprite: 'celestial',
        bloomRadius: swinging ? 88 : 68,
        bloomAlpha: swinging ? 0.74 : 0.52,
      };
    case 'cultist_medallion':
      return {
        radius: swinging ? 6.7 : 5.7,
        strength: swinging ? 0.86 : 0.76,
        sprite: 'cultist',
        bloomRadius: swinging ? 72 : 60,
        bloomAlpha: swinging ? 0.64 : 0.46,
      };
    case 'forest_pylon':
    case 'snow_pylon':
    case 'desert_pylon':
    case 'jungle_pylon': {
      const biome = getPylonItemBiome(itemId);
      return {
        radius: swinging ? 7.2 : 6.0,
        strength: swinging ? 0.92 : 0.80,
        sprite: biome ? getPylonGlowKey(biome) : 'pylon_forest',
        bloomRadius: swinging ? 104 : 86,
        bloomAlpha: swinging ? 0.70 : 0.50,
      };
    }
    default:
      return null;
  }
}

interface DynamicLightBloomSpec {
  readonly radius: number;
  readonly strength: number;
  readonly sprite: GlowSpriteKey;
  readonly bloomRadius: number;
  readonly bloomAlpha: number;
}

const PROJ_SPEC_FIREBALL: DynamicLightBloomSpec = {
  radius: 5.8,
  strength: 0.88,
  sprite: 'hellstone',
  bloomRadius: 42,
  bloomAlpha: 0.68,
};
const PROJ_SPEC_STAR: DynamicLightBloomSpec = {
  radius: 6.4,
  strength: 0.92,
  sprite: 'star',
  bloomRadius: 46,
  bloomAlpha: 0.72,
};
const PROJ_SPEC_HELL_ARROW: DynamicLightBloomSpec = {
  radius: 4.8,
  strength: 0.78,
  sprite: 'torch_outer',
  bloomRadius: 34,
  bloomAlpha: 0.58,
};
const PROJ_SPEC_FLESH_LASER: DynamicLightBloomSpec = {
  radius: 5.4,
  strength: 0.86,
  sprite: 'laser_red',
  bloomRadius: 38,
  bloomAlpha: 0.66,
};
const PROJ_SPEC_TWIN_LASER: DynamicLightBloomSpec = {
  radius: 5.4,
  strength: 0.86,
  sprite: 'laser_red',
  bloomRadius: 38,
  bloomAlpha: 0.68,
};
const PROJ_SPEC_CURSED_FLAME: DynamicLightBloomSpec = {
  radius: 6.0,
  strength: 0.90,
  sprite: 'cursed_flame',
  bloomRadius: 46,
  bloomAlpha: 0.70,
};
const PROJ_SPEC_CURSED_FIREBALL: DynamicLightBloomSpec = {
  radius: 7.4,
  strength: 0.96,
  sprite: 'cursed_flame',
  bloomRadius: 64,
  bloomAlpha: 0.84,
};
const PROJ_SPEC_EXCALIBUR_BEAM: DynamicLightBloomSpec = {
  radius: 7.2,
  strength: 0.96,
  sprite: 'excalibur',
  bloomRadius: 58,
  bloomAlpha: 0.80,
};
const PROJ_SPEC_TERRA_BEAM: DynamicLightBloomSpec = {
  radius: 8.4,
  strength: 1.0,
  sprite: 'terra',
  bloomRadius: 68,
  bloomAlpha: 0.86,
};
const PROJ_SPEC_PRIME_BOMB: DynamicLightBloomSpec = {
  radius: 4.5,
  strength: 0.65,
  sprite: 'hellstone',
  bloomRadius: 34,
  bloomAlpha: 0.55,
};
const PROJ_SPEC_ZENITH_BLADE: DynamicLightBloomSpec = {
  radius: 7.4,
  strength: 0.96,
  sprite: 'zenith',
  bloomRadius: 60,
  bloomAlpha: 0.84,
};
const PROJ_SPEC_PHANTASMAL_SPHERE: DynamicLightBloomSpec = {
  radius: 7.0,
  strength: 0.94,
  sprite: 'phantasmal',
  bloomRadius: 56,
  bloomAlpha: 0.82,
};
const PROJ_SPEC_PHANTASMAL_BOLT: DynamicLightBloomSpec = {
  radius: 5.2,
  strength: 0.84,
  sprite: 'phantasmal',
  bloomRadius: 38,
  bloomAlpha: 0.70,
};
const PROJ_SPEC_BEE: DynamicLightBloomSpec = {
  radius: 3.6,
  strength: 0.64,
  sprite: 'excalibur',
  bloomRadius: 24,
  bloomAlpha: 0.48,
};
const PROJ_SPEC_PLANTERA_PROJ: DynamicLightBloomSpec = {
  radius: 5.2,
  strength: 0.82,
  sprite: 'terra',
  bloomRadius: 40,
  bloomAlpha: 0.66,
};
const PROJ_SPEC_THORN_BALL: DynamicLightBloomSpec = {
  radius: 5.6,
  strength: 0.84,
  sprite: 'life_crystal',
  bloomRadius: 44,
  bloomAlpha: 0.68,
};
const PROJ_SPEC_ICE_BOLT: DynamicLightBloomSpec = {
  radius: 5.8,
  strength: 0.86,
  sprite: 'muramasa',
  bloomRadius: 44,
  bloomAlpha: 0.72,
};
const PROJ_SPEC_CHAOS_BALL: DynamicLightBloomSpec = {
  radius: 6.6,
  strength: 0.90,
  sprite: 'demonite',
  bloomRadius: 52,
  bloomAlpha: 0.78,
};
const PROJ_SPEC_MARTIAN_LASER: DynamicLightBloomSpec = {
  radius: 6.2,
  strength: 0.90,
  sprite: 'phantasmal',
  bloomRadius: 50,
  bloomAlpha: 0.78,
};
const PROJ_SPEC_VAMPIRE_KNIFE: DynamicLightBloomSpec = {
  radius: 4.8,
  strength: 0.78,
  sprite: 'laser_red',
  bloomRadius: 34,
  bloomAlpha: 0.60,
};
const PROJ_SPEC_SHADOWFLAME_DAGGER: DynamicLightBloomSpec = {
  radius: 5.6,
  strength: 0.86,
  sprite: 'demonite',
  bloomRadius: 42,
  bloomAlpha: 0.70,
};
const PROJ_SPEC_INFLUX_BEAM: DynamicLightBloomSpec = {
  radius: 8.8,
  strength: 1.0,
  sprite: 'phantasmal',
  bloomRadius: 72,
  bloomAlpha: 0.90,
};
const PROJ_SPEC_MINION_LASER: DynamicLightBloomSpec = {
  radius: 4.8,
  strength: 0.88,
  sprite: 'laser_red',
  bloomRadius: 48,
  bloomAlpha: 0.72,
};
const PROJ_SPEC_STARFURY_STAR: DynamicLightBloomSpec = {
  radius: 7.8,
  strength: 0.96,
  sprite: 'starfury',
  bloomRadius: 72,
  bloomAlpha: 0.86,
};
const PROJ_SPEC_HARPY_FEATHER: DynamicLightBloomSpec = {
  radius: 4.6,
  strength: 0.74,
  sprite: 'muramasa',
  bloomRadius: 36,
  bloomAlpha: 0.62,
};
const PROJ_SPEC_SOLAR_FLARE: DynamicLightBloomSpec = {
  radius: 8.6,
  strength: 0.98,
  sprite: 'solar',
  bloomRadius: 76,
  bloomAlpha: 0.84,
};
const PROJ_SPEC_VORTEX_BULLET: DynamicLightBloomSpec = {
  radius: 4.6,
  strength: 0.8,
  sprite: 'vortex',
  bloomRadius: 46,
  bloomAlpha: 0.66,
};
const PROJ_SPEC_VORTEX_ROCKET: DynamicLightBloomSpec = {
  radius: 6.8,
  strength: 0.94,
  sprite: 'vortex',
  bloomRadius: 68,
  bloomAlpha: 0.8,
};
const PROJ_SPEC_NEBULA_ORB: DynamicLightBloomSpec = {
  radius: 9.6,
  strength: 1.0,
  sprite: 'nebula',
  bloomRadius: 92,
  bloomAlpha: 0.9,
};
const PROJ_SPEC_CELESTIAL_BOLT: DynamicLightBloomSpec = {
  radius: 5.6,
  strength: 0.86,
  sprite: 'celestial',
  bloomRadius: 52,
  bloomAlpha: 0.72,
};
const PROJ_SPEC_GEM_BOLT: DynamicLightBloomSpec = {
  radius: 5.8,
  strength: 0.88,
  sprite: 'gem_crystal',
  bloomRadius: 52,
  bloomAlpha: 0.76,
};
// v2.13.0 classic-boss projectile glows. Each reuses the closest existing
// signed-distance glow palette and tunes radius/bloom for its silhouette.
const PROJ_SPEC_QUEEN_GEL: DynamicLightBloomSpec = {
  radius: 6.6,
  strength: 0.9,
  sprite: 'life_crystal',
  bloomRadius: 54,
  bloomAlpha: 0.78,
};
const PROJ_SPEC_GOLEM_LASER: DynamicLightBloomSpec = {
  radius: 7.0,
  strength: 0.96,
  sprite: 'excalibur',
  bloomRadius: 58,
  bloomAlpha: 0.82,
};
const PROJ_SPEC_FISHRON_BUBBLE: DynamicLightBloomSpec = {
  radius: 5.2,
  strength: 0.8,
  sprite: 'muramasa',
  bloomRadius: 44,
  bloomAlpha: 0.62,
};
const PROJ_SPEC_SHARKRON: DynamicLightBloomSpec = {
  radius: 5.8,
  strength: 0.86,
  sprite: 'muramasa',
  bloomRadius: 48,
  bloomAlpha: 0.68,
};
const PROJ_SPEC_PRISMATIC_BOLT: DynamicLightBloomSpec = {
  radius: 7.4,
  strength: 0.94,
  sprite: 'star',
  bloomRadius: 62,
  bloomAlpha: 0.82,
};
const PROJ_SPEC_ETHEREAL_LANCE: DynamicLightBloomSpec = {
  radius: 8.0,
  strength: 1.0,
  sprite: 'excalibur',
  bloomRadius: 70,
  bloomAlpha: 0.86,
};
const PROJ_SPEC_TYPHOON_BLADE: DynamicLightBloomSpec = {
  radius: 7.2,
  strength: 0.94,
  sprite: 'muramasa',
  bloomRadius: 60,
  bloomAlpha: 0.78,
};
const PROJ_SPEC_NIGHTGLOW_BOLT: DynamicLightBloomSpec = {
  radius: 7.0,
  strength: 0.92,
  sprite: 'star',
  bloomRadius: 58,
  bloomAlpha: 0.8,
};
const PROJ_SPEC_ENCHANTED_DAGGER: DynamicLightBloomSpec = {
  radius: 5.4,
  strength: 0.82,
  sprite: 'life_crystal',
  bloomRadius: 46,
  bloomAlpha: 0.68,
};
const PROJ_SPEC_POISON_DART: DynamicLightBloomSpec = {
  radius: 5.2,
  strength: 0.8,
  sprite: 'poison_dart',
  bloomRadius: 42,
  bloomAlpha: 0.62,
};
// v2.16.0 Hallow magic projectiles. The shard reuses the faceted gem glow and
// the rainbow bolt rides the prismatic star palette, tuned a touch brighter.
const PROJ_SPEC_CRYSTAL_SHARD_BOLT: DynamicLightBloomSpec = {
  radius: 6.4,
  strength: 0.92,
  sprite: 'gem_crystal',
  bloomRadius: 56,
  bloomAlpha: 0.78,
};
const PROJ_SPEC_RAINBOW_BOLT: DynamicLightBloomSpec = {
  radius: 8.2,
  strength: 0.98,
  sprite: 'star',
  bloomRadius: 74,
  bloomAlpha: 0.86,
};

/** Lunar pillar glow tint keyed by celestial pillar kind. */
const PILLAR_GLOW_KEYS: Record<PillarKind, GlowSpriteKey> = {
  solar: 'solar',
  vortex: 'vortex',
  nebula: 'nebula',
  stardust: 'celestial',
};

/** RGB triplets for the tall celestial pillar beam gradients. */
const PILLAR_BEAM_RGB: Record<PillarKind, string> = {
  solar: '253, 186, 116',
  vortex: '94, 234, 212',
  nebula: '232, 121, 249',
  stardust: '125, 211, 252',
};

function getProjectileLightSpec(
  kind: ProjectileKind | undefined,
): DynamicLightBloomSpec | null {
  switch (kind) {
    case 'fireball':
      return PROJ_SPEC_FIREBALL;
    case 'star':
      return PROJ_SPEC_STAR;
    case 'hell_arrow':
      return PROJ_SPEC_HELL_ARROW;
    case 'flesh_laser':
      return PROJ_SPEC_FLESH_LASER;
    case 'twin_laser':
      return PROJ_SPEC_TWIN_LASER;
    case 'cursed_flame':
      return PROJ_SPEC_CURSED_FLAME;
    case 'cursed_fireball':
      return PROJ_SPEC_CURSED_FIREBALL;
    case 'excalibur_beam':
      return PROJ_SPEC_EXCALIBUR_BEAM;
    case 'terra_beam':
      return PROJ_SPEC_TERRA_BEAM;
    case 'prime_bomb':
      return PROJ_SPEC_PRIME_BOMB;
    case 'zenith_blade':
      return PROJ_SPEC_ZENITH_BLADE;
    case 'phantasmal_sphere':
      return PROJ_SPEC_PHANTASMAL_SPHERE;
    case 'phantasmal_bolt':
      return PROJ_SPEC_PHANTASMAL_BOLT;
    case 'homing_bee':
    case 'bee_stinger':
      return PROJ_SPEC_BEE;
    case 'plantera_seed':
    case 'seedler_nut':
    case 'seedler_shard':
    case 'spore_orb':
      return PROJ_SPEC_PLANTERA_PROJ;
    case 'thorn_ball':
      return PROJ_SPEC_THORN_BALL;
    case 'ice_bolt':
      return PROJ_SPEC_ICE_BOLT;
    case 'chaos_ball':
      return PROJ_SPEC_CHAOS_BALL;
    case 'martian_laser':
      return PROJ_SPEC_MARTIAN_LASER;
    case 'vampire_knife':
      return PROJ_SPEC_VAMPIRE_KNIFE;
    case 'shadowflame_dagger':
      return PROJ_SPEC_SHADOWFLAME_DAGGER;
    case 'influx_beam':
      return PROJ_SPEC_INFLUX_BEAM;
    case 'minion_laser':
      return PROJ_SPEC_MINION_LASER;
    case 'starfury_star':
      return PROJ_SPEC_STARFURY_STAR;
    case 'harpy_feather':
      return PROJ_SPEC_HARPY_FEATHER;
    case 'solar_flare':
      return PROJ_SPEC_SOLAR_FLARE;
    case 'vortex_bullet':
      return PROJ_SPEC_VORTEX_BULLET;
    case 'vortex_rocket':
      return PROJ_SPEC_VORTEX_ROCKET;
    case 'nebula_orb':
      return PROJ_SPEC_NEBULA_ORB;
    case 'celestial_bolt':
      return PROJ_SPEC_CELESTIAL_BOLT;
    case 'gem_bolt':
      return PROJ_SPEC_GEM_BOLT;
    case 'queen_gel':
      return PROJ_SPEC_QUEEN_GEL;
    case 'golem_laser':
      return PROJ_SPEC_GOLEM_LASER;
    case 'fishron_bubble':
      return PROJ_SPEC_FISHRON_BUBBLE;
    case 'sharkron':
      return PROJ_SPEC_SHARKRON;
    case 'prismatic_bolt':
      return PROJ_SPEC_PRISMATIC_BOLT;
    case 'ethereal_lance':
      return PROJ_SPEC_ETHEREAL_LANCE;
    case 'typhoon_blade':
      return PROJ_SPEC_TYPHOON_BLADE;
    case 'nightglow_bolt':
      return PROJ_SPEC_NIGHTGLOW_BOLT;
    case 'enchanted_dagger':
      return PROJ_SPEC_ENCHANTED_DAGGER;
    case 'poison_dart':
      return PROJ_SPEC_POISON_DART;
    case 'crystal_shard_bolt':
      return PROJ_SPEC_CRYSTAL_SHARD_BOLT;
    case 'rainbow_bolt':
      return PROJ_SPEC_RAINBOW_BOLT;
    default:
      return null;
  }
}

interface SignatureWeaponLightSpec {
  readonly radius: number;
  readonly strength: number;
  readonly rgb: UnitRgb;
}

/**
 * v2.18.0 glowing signature weapons. Only the unmistakably magical variants
 * emit light, each with its own signature hue so cave throws read instantly.
 */
function getSignatureWeaponLightSpec(
  itemId: ItemId,
): SignatureWeaponLightSpec | null {
  switch (itemId) {
    case 'terrarian_yoyo':
      return {
        radius: 8.6,
        strength: 0.98,
        rgb: TERRARIAN_YOYO_LIGHT_RGB,
      };
    case 'flamarang':
    case 'sunfury':
      return {
        radius: 8.2,
        strength: 0.96,
        rgb: FLAME_WEAPON_LIGHT_RGB,
      };
    case 'paladins_hammer':
      return {
        radius: 8.8,
        strength: 1.0,
        rgb: PALADIN_HAMMER_LIGHT_RGB,
      };
    case 'dao_of_pow':
      return {
        radius: 8.2,
        strength: 0.96,
        rgb: DAO_OF_POW_LIGHT_RGB,
      };
    case 'enchanted_boomerang':
      return {
        radius: 7.4,
        strength: 0.9,
        rgb: ENCHANTED_BOOMERANG_LIGHT_RGB,
      };
    default:
      return null;
  }
}

function pushDynamicLight(
  count: number,
  tx: number,
  ty: number,
  radius: number,
  strength: number,
  r: number,
  g: number,
  b: number,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
): number {
  if (count >= MAX_DYNAMIC_LIGHTS || radius <= 0.1 || strength <= 0.01) {
    return count;
  }
  if (
    tx + radius < startTx ||
    tx - radius > endTx + 1 ||
    ty + radius < startTy ||
    ty - radius > endTy + 1
  ) {
    return count;
  }
  dynLightTx[count] = tx;
  dynLightTy[count] = ty;
  dynLightRadiusSq[count] = radius * radius;
  dynLightInvRadius[count] = 1 / radius;
  dynLightStrength[count] = clamp01(strength);
  dynLightR[count] = clamp01(r);
  dynLightG[count] = clamp01(g);
  dynLightB[count] = clamp01(b);
  return count + 1;
}

function collectDynamicLights(
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  tSec: number,
): number {
  let count = 0;
  const player = state.player;

  if (!player.dead) {
    const ptx = (player.x + player.width * 0.5) / TILE_SIZE;
    const pty = (player.y + player.height * 0.5) / TILE_SIZE;

    // Baseline subtle cave-sight: cool blue-white so dark caverns stay readable.
    count = pushDynamicLight(
      count,
      ptx,
      pty,
      5.0,
      0.46,
      0.88,
      0.92,
      1.0,
      startTx,
      endTx,
      startTy,
      endTy,
    );

    const swinging = player.swingTimer > 0;
    const heldId = getHeldItemId(player);
    const heldSpec = getHeldItemLightSpec(heldId, swinging, tSec);

    if (heldSpec) {
      let lightTx = ptx;
      let lightTy = pty;
      if (heldId === 'torch') {
        lightTx = ptx + player.facing * 0.45;
        lightTy = pty - 0.15;
      } else if (swinging) {
        lightTx = ptx + Math.cos(player.swingAngle) * 1.1;
        lightTy = pty + Math.sin(player.swingAngle) * 1.1;
      }
      const [hr, hg, hb] = getHeldItemLightRgb(heldId);
      count = pushDynamicLight(
        count,
        lightTx,
        lightTy,
        heldSpec.radius,
        heldSpec.strength,
        hr,
        hg,
        hb,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }

    // Glowing high-tier armor aura
    let auraRadius = 0;
    let auraStrength = 0;
    let auraRgb: RgbTriplet = [0.86, 0.62, 1.0];
    if (player.equippedArmor === 'hallowed_armor') {
      auraRadius = 5.4;
      auraStrength = 0.62;
      auraRgb = [0.8, 0.95, 1.0];
    } else if (player.equippedArmor === 'molten_armor') {
      auraRadius = 5.2;
      auraStrength = 0.64;
      auraRgb = [1.0, 0.52, 0.24];
    } else if (player.equippedArmor === 'adamantite_armor') {
      auraRadius = 4.2;
      auraStrength = 0.46;
      auraRgb = [0.86, 0.62, 1.0];
    } else if (player.equippedArmor === 'demonite_armor') {
      auraRadius = 3.8;
      auraStrength = 0.4;
      auraRgb = [0.65, 0.45, 1.0];
    }
    if (auraRadius > 0) {
      const [ar, ag, ab] = auraRgb;
      count = pushDynamicLight(
        count,
        ptx,
        pty,
        auraRadius,
        auraStrength,
        ar,
        ag,
        ab,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }

    // Wings radiance during active flight / gliding
    if (isWingsFlying(player)) {
      const hasSolar = hasSolarWingsEquipped(player);
      const wingPulse = 0.94 + 0.06 * Math.sin(tSec * (hasSolar ? 11.0 : 8.5));
      const wingR = hasSolar ? 1.0 : 0.82;
      const wingG = hasSolar ? 0.72 : 0.92;
      const wingB = hasSolar ? 0.32 : 1.0;
      count = pushDynamicLight(
        count,
        ptx,
        pty,
        (hasSolar ? 8.2 : 6.8) * wingPulse,
        hasSolar ? 0.92 : 0.8,
        wingR,
        wingG,
        wingB,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }

    // Mining helmet headlamp: a bright continuous warm beam emitter at the head.
    if (hasAccessory(player, 'mining_helmet')) {
      count = pushDynamicLight(
        count,
        ptx + player.facing * 0.25,
        pty - 0.55,
        9.2,
        0.96,
        1.0,
        0.94,
        0.76,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }

    // Bright cyan-teal UFO hover glow beneath the mounted player.
    if (player.mountedUfo === true) {
      const ufoPulse = 0.92 + 0.08 * Math.sin(tSec * 8.2);
      count = pushDynamicLight(
        count,
        ptx,
        pty + 0.95,
        6.6,
        0.9 * ufoPulse,
        0.35,
        0.92,
        1.0,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Active weapon slash arcs briefly flood nearby stone with elemental light.
  const slashArcs = state.slashArcs;
  if (slashArcs) {
    for (let i = 0; i < slashArcs.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const arc = slashArcs[i];
      if (arc.age >= arc.maxAge) {
        continue;
      }
      const arcTx = arc.x / TILE_SIZE + arc.facing * 1.1;
      const arcTy = arc.y / TILE_SIZE;
      if (
        arcTx < startTx - 8 ||
        arcTx > endTx + 8 ||
        arcTy < startTy - 8 ||
        arcTy > endTy + 8
      ) {
        continue;
      }
      const life = clamp01(1 - arc.age / Math.max(0.001, arc.maxAge));
      const strength = 0.82 * Math.sqrt(life);
      const arcRgb = SLASH_LIGHT_RGB[arc.element] ?? SLASH_LIGHT_RGB.hallowed;
      count = pushDynamicLight(
        count,
        arcTx,
        arcTy,
        Math.max(5.5, (arc.radius / TILE_SIZE) * 2.4),
        strength,
        arcRgb.r,
        arcRgb.g,
        arcRgb.b,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // The newest glowing dust motes each shed a small mote of colored light.
  const particles = state.particles;
  let dustLights = 0;
  for (
    let i = particles.length - 1;
    i >= 0 && dustLights < 10 && count < MAX_DYNAMIC_LIGHTS;
    i -= 1
  ) {
    const particle = particles[i];
    if (!(particle.life > 0 && particle.emitsLight === true)) {
      continue;
    }
    const dustTx = particle.x / TILE_SIZE;
    const dustTy = particle.y / TILE_SIZE;
    if (
      dustTx < startTx - 4 ||
      dustTx > endTx + 4 ||
      dustTy < startTy - 4 ||
      dustTy > endTy + 4
    ) {
      continue;
    }
    const dustRgb = resolveParticleLightRgb(particle.color);
    count = pushDynamicLight(
      count,
      dustTx,
      dustTy,
      3.4,
      0.42 * clamp01(particle.life / Math.max(0.001, particle.maxLife)),
      dustRgb.r,
      dustRgb.g,
      dustRgb.b,
      startTx,
      endTx,
      startTy,
      endTy,
    );
    dustLights += 1;
  }

  // v2.18.0 signature weapons light the cavern as they fly, swing and orbit.
  // The light rides the live entity position, so a Flamarang or Sunfury thrown
  // through pitch-black stone drags a warm corridor of light behind it.
  const activeYoyo = state.activeYoyo;
  if (activeYoyo) {
    const spec = getSignatureWeaponLightSpec(activeYoyo.itemId);
    if (spec) {
      count = pushDynamicLight(
        count,
        activeYoyo.x / TILE_SIZE,
        activeYoyo.y / TILE_SIZE,
        spec.radius,
        spec.strength,
        spec.rgb.r,
        spec.rgb.g,
        spec.rgb.b,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  const activeBoomerangs = state.activeBoomerangs;
  if (activeBoomerangs) {
    for (
      let i = 0;
      i < activeBoomerangs.length && count < MAX_DYNAMIC_LIGHTS;
      i += 1
    ) {
      const boomerang = activeBoomerangs[i];
      const spec = getSignatureWeaponLightSpec(boomerang.itemId);
      if (!spec) {
        continue;
      }
      count = pushDynamicLight(
        count,
        boomerang.x / TILE_SIZE,
        boomerang.y / TILE_SIZE,
        spec.radius,
        spec.strength,
        spec.rgb.r,
        spec.rgb.g,
        spec.rgb.b,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  const activeFlail = state.activeFlail;
  if (activeFlail) {
    const spec = getSignatureWeaponLightSpec(activeFlail.itemId);
    if (spec) {
      count = pushDynamicLight(
        count,
        activeFlail.x / TILE_SIZE,
        activeFlail.y / TILE_SIZE,
        spec.radius,
        spec.strength,
        spec.rgb.r,
        spec.rgb.g,
        spec.rgb.b,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Visible colored tile emitters: scan only the visible viewport (+6 tile apron)
  // so lanterns, lava, crystals and glowing mushrooms paint genuine RGB light.
  const world = state.world;
  const tiles = world.tiles;
  const scanStartTx = Math.max(0, startTx - 6);
  const scanEndTx = Math.min(world.width - 1, endTx + 6);
  const scanStartTy = Math.max(0, startTy - 6);
  const scanEndTy = Math.min(world.height - 1, endTy + 6);
  for (let ty = scanStartTy; ty <= scanEndTy && count < MAX_DYNAMIC_LIGHTS; ty += 1) {
    const rowOffset = ty * world.width;
    for (
      let tx = scanStartTx;
      tx <= scanEndTx && count < MAX_DYNAMIC_LIGHTS;
      tx += 1
    ) {
      const tile = tiles[rowOffset + tx] as TileType;
      if (tile === TileType.Air) {
        continue;
      }
      let radius = 0;
      let strength = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      switch (tile) {
        case TileType.Torch:
          radius = 6.5;
          strength = 0.85;
          r = 1.0;
          g = 0.78;
          b = 0.44;
          break;
        case TileType.Campfire:
          radius = 7.2;
          strength = 0.9;
          r = 1.0;
          g = 0.72;
          b = 0.38;
          break;
        case TileType.LavaTile:
          // Stride lava pools so huge seas do not exhaust the light budget.
          if (((tx + ty) & 1) !== 0) {
            continue;
          }
          radius = 5.5;
          strength = 0.78;
          r = 1.0;
          g = 0.46;
          b = 0.18;
          break;
        case TileType.GlowingMushroom:
          radius = 5.8;
          strength = 0.82;
          r = 0.34;
          g = 0.8;
          b = 1.0;
          break;
        case TileType.GlowingMushroomGrass:
          // Stride grass so dense fungal fields stay cheap.
          if (((tx + ty) & 1) !== 0) {
            continue;
          }
          radius = 5.8;
          strength = 0.82;
          r = 0.34;
          g = 0.8;
          b = 1.0;
          break;
        case TileType.GemOre:
          radius = 4.4;
          strength = 0.68;
          r = 0.58;
          g = 0.76;
          b = 1.0;
          break;
        case TileType.LifeCrystal:
          radius = 5.2;
          strength = 0.76;
          r = 1.0;
          g = 0.56;
          b = 0.8;
          break;
        case TileType.CursedEbonstone:
          // Glowing neon chartreuse cursed-flame cracks (132, 204, 22).
          if (((tx + ty) & 1) !== 0) {
            continue;
          }
          radius = 5.4;
          strength = 0.68;
          r = 0.518;
          g = 0.8;
          b = 0.086;
          break;
        case TileType.FrozenIceBrick:
          // Cool glacial-cyan micro-glow (56, 189, 248).
          if (((tx + ty) & 1) !== 0) {
            continue;
          }
          radius = 4.2;
          strength = 0.44;
          r = 0.22;
          g = 0.741;
          b = 0.973;
          break;
        case TileType.HiveBlock:
          // Warm honey amber glow (245, 158, 11).
          if (((tx + ty) & 1) !== 0) {
            continue;
          }
          radius = 4.0;
          strength = 0.4;
          r = 0.961;
          g = 0.62;
          b = 0.043;
          break;
        case TileType.CrystalShardBlock:
          // v2.16.0 soft pink-violet crystal cluster light (#f472b6 / #a855f7).
          radius = 5.6;
          strength = 0.7;
          r = 0.82;
          g = 0.48;
          b = 0.93;
          break;
        case TileType.Furnace:
          // v2.16.0 warm orange-red forge firelight.
          radius = 6.4;
          strength = 0.86;
          r = 1.0;
          g = 0.55;
          b = 0.22;
          break;
        case TileType.MythrilAnvil:
          // Faint emerald-teal mythril sheen.
          radius = 3.8;
          strength = 0.44;
          r = 0.133;
          g = 0.827;
          b = 0.733;
          break;
        case TileType.AlchemyTable:
          // Weak emerald-violet potion glow from the bubbling flasks.
          radius = 4.2;
          strength = 0.46;
          r = 0.45;
          g = 0.86;
          b = 0.7;
          break;
        case TileType.LihzahrdAltar:
          // v2.17.0 warm blazing-gold altar core (#fbbf24).
          radius = 7.0;
          strength = 0.92;
          r = 0.984;
          g = 0.749;
          b = 0.141;
          break;
        case TileType.ShimmerLiquid: {
          // v2.17.0 dreamy iridescent aether (#e879f9). Every exposed surface
          // tile glows; submerged tiles emit on a sparse stride so a large
          // cavern pool reads as a galaxy without exhausting the light budget.
          const above =
            ty > 0
              ? (tiles[(ty - 1) * world.width + tx] as TileType)
              : TileType.Air;
          const surface = above !== TileType.ShimmerLiquid;
          if (!surface && (tx + ty) % 3 !== 0) {
            continue;
          }
          radius = surface ? 6.8 : 5.2;
          strength = surface ? 0.8 : 0.5;
          r = 0.91;
          g = 0.475;
          b = 0.976;
          break;
        }
        default:
          continue;
      }
      count = pushDynamicLight(
        count,
        tx + 0.5,
        ty + 0.5,
        radius,
        strength,
        r,
        g,
        b,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Active glowing projectiles
  const projectiles = state.projectiles;
  for (let i = 0; i < projectiles.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
    const proj = projectiles[i];
    const spec = getProjectileLightSpec(proj.kind);
    if (!spec) {
      continue;
    }
    const [pr, pg, pb] = getProjectileLightRgb(proj.kind);
    count = pushDynamicLight(
      count,
      proj.x / TILE_SIZE,
      proj.y / TILE_SIZE,
      spec.radius,
      spec.strength,
      pr,
      pg,
      pb,
      startTx,
      endTx,
      startTy,
      endTy,
    );
    if (proj.kind === 'rainbow_bolt') {
      // Twin rainbow highlight: a softer magenta corona around the gold core.
      count = pushDynamicLight(
        count,
        proj.x / TILE_SIZE,
        proj.y / TILE_SIZE,
        spec.radius * 0.72,
        spec.strength * 0.78,
        0.957,
        0.447,
        0.714,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Glowing cavern / biome mobs carry soft biome-tinted auras through the dark.
  const enemies = state.enemies;
  for (let i = 0; i < enemies.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
    const enemy = enemies[i];
    const ex = (enemy.x + enemy.width * 0.5) / TILE_SIZE;
    const ey = (enemy.y + enemy.height * 0.5) / TILE_SIZE;
    let enemyRadius = 0;
    let enemyStrength = 0;
    let enemyR = 1.0;
    let enemyG = 0.8;
    let enemyB = 0.4;
    if (enemy.kind === 'undead_miner') {
      enemyRadius = 5.5;
      enemyStrength = 0.72;
      enemyR = 1.0;
      enemyG = 0.78;
      enemyB = 0.4;
    } else if (enemy.kind === 'hellbat') {
      enemyRadius = 3.8;
      enemyStrength = 0.52;
      enemyR = 1.0;
      enemyG = 0.45;
      enemyB = 0.18;
    } else if (enemy.kind === 'fire_imp') {
      enemyRadius = 4.8;
      enemyStrength = 0.68;
      enemyR = 1.0;
      enemyG = 0.55;
      enemyB = 0.2;
    } else if (enemy.kind === 'spore_zombie') {
      enemyRadius = 4.2;
      enemyStrength = 0.58;
      enemyR = 0.35;
      enemyG = 0.8;
      enemyB = 1.0;
    }
    if (enemyRadius <= 0) {
      continue;
    }
    count = pushDynamicLight(
      count,
      ex,
      ey,
      enemyRadius,
      enemyStrength,
      enemyR,
      enemyG,
      enemyB,
      startTx,
      endTx,
      startTy,
      endTy,
    );
  }

  // Active summoned minions each carry a soft biome-tinted aura.
  const minions = state.minions;
  if (minions) {
    for (let i = 0; i < minions.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const minion = minions[i];
      const auraRadius =
        minion.kind === 'stardust_dragon'
          ? 96 / TILE_SIZE
          : minion.kind === 'mini_twins'
            ? 68 / TILE_SIZE
            : 48 / TILE_SIZE;
      let minionR = 0.6;
      let minionG = 0.85;
      let minionB = 1.0;
      if (minion.kind === 'mini_twins') {
        minionR = 1.0;
        minionG = 0.3;
        minionB = 0.4;
      } else if (minion.kind === 'baby_slime') {
        minionR = 0.55;
        minionG = 0.9;
        minionB = 1.0;
      }
      count = pushDynamicLight(
        count,
        (minion.x + minion.width * 0.5) / TILE_SIZE,
        (minion.y + minion.height * 0.5) / TILE_SIZE,
        auraRadius,
        minion.kind === 'stardust_dragon' ? 0.92 : 0.78,
        minionR,
        minionG,
        minionB,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Placed biome pylon crystals glow warmly within the visible region.
  const pylons = state.pylons;
  if (pylons) {
    for (let i = 0; i < pylons.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const pylon = pylons[i];
      const [yr, yg, yb] = getPylonBiomeRgb(pylon.biome);
      count = pushDynamicLight(
        count,
        pylon.tx + 0.5,
        pylon.ty,
        125 / TILE_SIZE,
        0.86,
        yr,
        yg,
        yb,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Living celestial pillars flood the battlefield with giant colored light.
  const lunarPillars = state.lunarEvent?.pillars;
  if (lunarPillars) {
    for (let i = 0; i < lunarPillars.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const pillar = lunarPillars[i];
      if (!pillar.alive) {
        continue;
      }
      const pulse = 0.94 + 0.06 * Math.sin(tSec * 3.4 + pillar.pulseTimer);
      const [lr, lg, lb] = getPillarLightRgb(pillar.kind);
      count = pushDynamicLight(
        count,
        pillar.x / TILE_SIZE,
        pillar.y / TILE_SIZE,
        (165 / TILE_SIZE) * pulse,
        0.96,
        lr,
        lg,
        lb,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Unopened sky-island shrines radiate a golden-pink starlight beacon.
  const skyIslands = state.world.skyIslands;
  if (skyIslands) {
    for (let i = 0; i < skyIslands.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const island = skyIslands[i];
      if (island.shrineOpened) {
        continue;
      }
      count = pushDynamicLight(
        count,
        island.shrineTx + 0.5,
        island.shrineTy + 0.5,
        110 / TILE_SIZE,
        0.84,
        1.0,
        0.85,
        0.55,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  // Active lit bombs (fuse spark light) if budget remains
  const bombs = state.bombs;
  if (bombs) {
    for (let i = 0; i < bombs.length && count < MAX_DYNAMIC_LIGHTS; i += 1) {
      const bomb = bombs[i];
      const spark = 0.85 + 0.15 * Math.sin(tSec * 24 + bomb.id * 1.7);
      count = pushDynamicLight(
        count,
        bomb.x / TILE_SIZE,
        bomb.y / TILE_SIZE,
        3.2 * spark,
        0.58,
        1.0,
        0.7,
        0.35,
        startTx,
        endTx,
        startTy,
        endTy,
      );
    }
  }

  return count;
}

/**
 * Renders a single-texture bilinearly smoothed lightmap over the visible tile grid,
 * tinted by time-of-day and biome shadows and penetrated by up to 48 colored real-time dynamic lights.
 */
export function renderSmoothDynamicLightmap(
  ctx: CanvasRenderingContext2D,
  lightCanvas: HTMLCanvasElement,
  lightCtx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  now: number,
): void {
  const tilesW = endTx - startTx + 1;
  const tilesH = endTy - startTy + 1;
  if (tilesW <= 0 || tilesH <= 0) {
    return;
  }

  if (lightCanvas.width !== tilesW || lightCanvas.height !== tilesH) {
    lightCanvas.width = tilesW;
    lightCanvas.height = tilesH;
  }

  if (
    cachedLightmapData === null ||
    cachedLightmapW !== tilesW ||
    cachedLightmapH !== tilesH
  ) {
    cachedLightmapData = lightCtx.createImageData(tilesW, tilesH);
    cachedLightmapW = tilesW;
    cachedLightmapH = tilesH;
  }

  const imgData = cachedLightmapData;
  const data = imgData.data;
  const world = state.world;
  const worldWidth = world.width;
  const worldHeight = world.height;
  const tiles = world.tiles;
  const walls = world.walls;
  const light = world.light;
  const surfaceHeights = world.surfaceHeights;
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  const tSec = now * 0.001;

  const weights = computeParallaxWeights(state);
  const invasionKind =
    state.invasion?.active === true ? state.invasion.kind : null;
  const bloodMoonMix =
    state.invasion?.active === true && state.invasion?.kind === 'blood_moon' ? 0.55 : 0;

  // Mushroom-zone detection for the deep bioluminescent navy shadow floor.
  let inMushroom = false;
  const mushroomZones = world.mushroomZones;
  if (mushroomZones && mushroomZones.length > 0) {
    const mtx = Math.floor((state.player.x + state.player.width * 0.5) / TILE_SIZE);
    const mty = Math.floor((state.player.y + state.player.height * 0.5) / TILE_SIZE);
    for (let i = 0; i < mushroomZones.length; i += 1) {
      const zone = mushroomZones[i];
      if (mtx >= zone.minTx && mtx <= zone.maxTx && mty >= zone.minTy && mty <= zone.maxTy) {
        inMushroom = true;
        break;
      }
    }
  }

  // Daylight / dusk / moon sun tint (linear RGB). The warm golden key light is
  // live-tunable while the cool moonlit shadows keep their cobalt identity.
  const gfx = getGraphicsSettings();
  const keyLightIntensity = gfx.keyLightIntensity;
  const acesEnabled = gfx.acesEnabled;
  const acesExposure = gfx.acesExposure;
  const acesContrast = gfx.acesContrast;
  const acesSaturation = gfx.acesSaturation;

  const nightMix = clamp01(weights.nightFactor);
  const duskSunMix = clamp01(weights.duskFactor);
  // Day key anchored to the palette's warm paper-white; sunWarmth still pushes
  // toward a golden afternoon tint.
  const dayR = FOREST_DAY_KEY_RGB.r;
  const dayG = lerp(FOREST_DAY_KEY_RGB.g, 0.96, gfx.sunWarmth);
  const dayB = lerp(FOREST_DAY_KEY_RGB.b, 0.86, gfx.sunWarmth);
  // Moonlight is the palette night navy lifted to a readable cool-blue key.
  const moonR = Math.min(1, FOREST_NIGHT_KEY_RGB.r * NIGHT_MOONLIGHT_LIFT);
  const moonG = Math.min(1, FOREST_NIGHT_KEY_RGB.g * NIGHT_MOONLIGHT_LIFT);
  const moonB = Math.min(1, FOREST_NIGHT_KEY_RGB.b * NIGHT_MOONLIGHT_LIFT);
  let sunR = lerp(dayR, moonR, nightMix);
  let sunG = lerp(dayG, moonG, nightMix);
  let sunB = lerp(dayB, moonB, nightMix);
  // Dusk sun settles onto the palette's burnt-orange horizon tint.
  sunR = lerp(sunR, FOREST_DUSK_KEY_RGB.r, duskSunMix);
  sunG = lerp(sunG, FOREST_DUSK_KEY_RGB.g, duskSunMix);
  sunB = lerp(sunB, FOREST_DUSK_KEY_RGB.b, duskSunMix);

  // Event atmosphere: recurring invasions recolor the key light so the whole
  // surface reads instantly. The Solar Eclipse devours daylight into burnt
  // amber/charcoal, the Pumpkin Moon smears amber-violet dusk, and the Frost
  // Moon washes everything in glacial aurora cyan.
  if (invasionKind === 'solar_eclipse') {
    sunR = lerp(sunR, 0.4, 0.66);
    sunG = lerp(sunG, 0.2, 0.66);
    sunB = lerp(sunB, 0.05, 0.66);
  } else if (invasionKind === 'pumpkin_moon') {
    sunR = lerp(sunR, 0.52, 0.5);
    sunG = lerp(sunG, 0.22, 0.5);
    sunB = lerp(sunB, 0.4, 0.5);
  } else if (invasionKind === 'frost_moon') {
    sunR = lerp(sunR, 0.2, 0.5);
    sunG = lerp(sunG, 0.5, 0.5);
    sunB = lerp(sunB, 0.72, 0.5);
  }

  const baseHellMix = weights.underworldWeight * 0.92;
  const dynCount = collectDynamicLights(state, startTx, endTx, startTy, endTy, tSec);

  let ptr = 0;
  for (let ty = startTy; ty <= endTy; ty += 1) {
    const tyCenter = ty + 0.5;

    // Smoothly warm shadow tint into scorched crimson when approaching underworld rows.
    const rowHellFactor = smoothstep((ty - (underworldStartY - 12)) / 12);
    const hellMix = rowHellFactor > baseHellMix ? rowHellFactor * 0.92 : baseHellMix;
    const shadow = computeAmbientShadowRgb(
      weights,
      hellMix,
      bloodMoonMix,
      inMushroom,
      gfx,
    );
    const shadowR = shadow.r;
    const shadowG = shadow.g;
    const shadowB = shadow.b;

    // Filter dynamic lights that vertically overlap this row.
    let activeRowLights = 0;
    for (let i = 0; i < dynCount; i += 1) {
      const dy = tyCenter - dynLightTy[i];
      const dySq = dy * dy;
      if (dySq < dynLightRadiusSq[i]) {
        rowLightIndex[activeRowLights] = i;
        rowLightDySq[activeRowLights] = dySq;
        activeRowLights += 1;
      }
    }

    const rowOutOfBounds = ty < 0 || ty >= worldHeight;
    const rowOffset = ty * worldWidth;

    for (let tx = startTx; tx <= endTx; tx += 1) {
      if (rowOutOfBounds || tx < 0 || tx >= worldWidth) {
        data[ptr + 3] = 0;
        ptr += 4;
        continue;
      }

      const index = rowOffset + tx;
      const tile = tiles[index] as TileType;
      const surface = surfaceHeights[tx] ?? worldHeight;
      const underground = ty > surface;
      const hasWall = walls !== undefined && walls[index] !== WallType.None;

      // Art Director Fix #1: buried opaque rock recedes into calm fog-of-war
      // instead of sharing the bright exposed-cavern shadow floor.
      let effShadowR = shadowR;
      let effShadowG = shadowG;
      let effShadowB = shadowB;
      if (underground && TILE_DEFS[tile].opaque) {
        const burial = computeSolidBurialOcclusion(world, tx, ty);
        if (burial < 1) {
          effShadowR = shadowR * burial;
          effShadowG = shadowG * burial;
          effShadowB = shadowB * burial;
          if (burial < 0.4) {
            // Deep interior: settle gently onto the exact Terraria cavern
            // ambient dark so buried rock reads as cohesive depth, not haze.
            const deepBlend = smoothstep((0.4 - burial) / 0.4);
            effShadowR = lerp(effShadowR, CAVERN_AMBIENT_DARK_RGB.r, deepBlend);
            effShadowG = lerp(effShadowG, CAVERN_AMBIENT_DARK_RGB.g, deepBlend);
            effShadowB = lerp(effShadowB, CAVERN_AMBIENT_DARK_RGB.b, deepBlend);
          }
        }
      }

      if (
        !underground &&
        (tile === TileType.Air || tile === TileType.TreeLeaves) &&
        !hasWall
      ) {
        // Open sky: alpha 0 = identity, so sky & parallax stay 100% untouched.
        data[ptr + 3] = 0;
        ptr += 4;
        continue;
      }

      const rawLight = light[index];
      const lightVal = Number.isFinite(rawLight) ? clamp01(rawLight) : 0;

      // Blend the colored shadow floor into the tinted sunlight.
      let r = effShadowR + (sunR - effShadowR) * lightVal;
      let g = effShadowG + (sunG - effShadowG) * lightVal;
      let b = effShadowB + (sunB - effShadowB) * lightVal;

      if (activeRowLights > 0) {
        const txCenter = tx + 0.5;
        for (let k = 0; k < activeRowLights; k += 1) {
          const li = rowLightIndex[k];
          const dx = txCenter - dynLightTx[li];
          const distSq = dx * dx + rowLightDySq[k];
          if (distSq < dynLightRadiusSq[li]) {
            const t = 1 - Math.sqrt(distSq) * dynLightInvRadius[li];
            const contrib =
              dynLightStrength[li] * t * t * (3 - 2 * t) * keyLightIntensity;
            if (contrib > 0.0015) {
              r = Math.min(1, r + contrib * dynLightR[li] * (1 - r * 0.65));
              g = Math.min(1, g + contrib * dynLightG[li] * (1 - g * 0.65));
              b = Math.min(1, b + contrib * dynLightB[li] * (1 - b * 0.65));
            }
          }
        }
      }

      // Inlined, allocation-free Narkowicz ACES filmic grade. Dividing by the
      // curve's response to linear white keeps sunlit 1.0 vivid instead of
      // dimming bright daylight terrain by ~20% under 'multiply' compositing.
      if (acesEnabled) {
        let mr =
          acesFilmicChannel(r * acesExposure) * ACES_FILMIC_WHITE_INV;
        let mg =
          acesFilmicChannel(g * acesExposure) * ACES_FILMIC_WHITE_INV;
        let mb =
          acesFilmicChannel(b * acesExposure) * ACES_FILMIC_WHITE_INV;

        // Shadow-safe grading: deep shadow pixels skip the contrast crush and
        // over-saturation entirely, while midtones and sunlit daylight keep the
        // full ACES punch.
        const rawLuma = 0.2126 * mr + 0.7152 * mg + 0.0722 * mb;
        const gradeWeight = smoothstep((rawLuma - 0.06) / 0.28);
        const effContrast = 1 + (acesContrast - 1) * gradeWeight;
        const effSaturation = 1 + (acesSaturation - 1) * gradeWeight;

        mr = (mr - 0.5) * effContrast + 0.5;
        mg = (mg - 0.5) * effContrast + 0.5;
        mb = (mb - 0.5) * effContrast + 0.5;

        // Rec.709 luminance-preserving saturation.
        const luma = clamp01(0.2126 * mr + 0.7152 * mg + 0.0722 * mb);
        r = clamp01(luma + (mr - luma) * effSaturation);
        g = clamp01(luma + (mg - luma) * effSaturation);
        b = clamp01(luma + (mb - luma) * effSaturation);
      }

      data[ptr] = Math.round(r * 255);
      data[ptr + 1] = Math.round(g * 255);
      data[ptr + 2] = Math.round(b * 255);
      data[ptr + 3] = 255;
      ptr += 4;
    }
  }

  lightCtx.putImageData(imgData, 0, 0);
  ctx.save();
  // True RGB multiply: bright sunlit pixels stay vivid, while colored torchlight
  // and fungal blues genuinely tint the cool cavern shadows.
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    lightCanvas,
    startTx * TILE_SIZE,
    startTy * TILE_SIZE,
    tilesW * TILE_SIZE,
    tilesH * TILE_SIZE,
  );
  ctx.restore();
}

/**
 * Renders additive colored light blooms for torches, lava, luminous ores/crystals,
 * player gear/wings, and glowing projectiles in a single 'lighter' pass.
 */
export function renderColoredLightBlooms(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  emitters: LightEmitterTile[],
  now: number,
): void {
  const gfx = getGraphicsSettings();
  if (!gfx.bloomEnabled || gfx.bloomIntensity <= 0.01) {
    return;
  }
  const bloomScale = Math.min(2, Math.max(0, gfx.bloomIntensity / 0.78));
  activeBloomScale = bloomScale;
  try {
    paintColoredLightBlooms(ctx, state, emitters, now);
  } finally {
    activeBloomScale = 1;
  }
}

function paintColoredLightBlooms(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  emitters: LightEmitterTile[],
  now: number,
): void {
  const tSec = now * 0.001;
  const world = state.world;
  const worldWidth = world.width;
  const tiles = world.tiles;
  const cam = state.camera;
  const hasCamBounds = cam.width > 0 && cam.height > 0;
  const cullMargin = 110;
  const minX = cam.x - cullMargin;
  const maxX = cam.x + cam.width + cullMargin;
  const minY = cam.y - cullMargin;
  const maxY = cam.y + cam.height + cullMargin;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;

  // 1. Tile emitters (torches, lava, crystals, glowing ores)
  for (let i = 0; i < emitters.length; i += 1) {
    const emitter = emitters[i];
    const tx = emitter.tx;
    const ty = emitter.ty;
    const cx = tx * TILE_SIZE + TILE_SIZE * 0.5;
    const cy = ty * TILE_SIZE + TILE_SIZE * 0.5;

    if (hasCamBounds && (cx < minX || cx > maxX || cy < minY || cy > maxY)) {
      continue;
    }

    switch (emitter.tile) {
      case TileType.Torch: {
        const phase = tx * 2.71 + ty * 1.37;
        const flicker =
          0.88 +
          0.08 * Math.sin(tSec * 7.6 + phase) +
          0.04 * Math.sin(tSec * 17.3 + phase * 1.9);
        const coreFlicker = 0.9 + 0.1 * Math.sin(tSec * 12.4 + phase * 0.7);
        // Outer soft warm gold-orange halo
        drawGlowStamp(ctx, 'torch_outer', cx, cy - 2, 44 * flicker, 0.30 * flicker);
        // Inner warm core, kept below the white-blowout threshold
        drawGlowStamp(ctx, 'torch_core', cx, cy - 3, 13 * coreFlicker, 0.28);
        // Subtle dancing micro-flame highlight at torch tip
        const flameSwayX = Math.sin(tSec * 14.5 + phase) * 0.9;
        const flameBobY = Math.cos(tSec * 19.2 + phase) * 0.7;
        ctx.globalAlpha = clamp01(0.50 * coreFlicker);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(cx - 1 + flameSwayX, cy - 6 + flameBobY, 2, 2);
        ctx.globalAlpha = clamp01(0.45 * flicker);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 2 + flameSwayX * 0.6, cy - 5 + flameBobY * 0.5, 4, 2);
        break;
      }
      case TileType.Campfire: {
        const phase = tx * 2.3 + ty * 1.7;
        const flicker =
          0.88 +
          0.08 * Math.sin(tSec * 8.7 + phase) +
          0.04 * Math.sin(tSec * 19.1 + phase * 1.8);
        drawGlowStamp(ctx, 'campfire', cx, cy - 2, 42 * flicker, 0.30 * flicker);
        drawGlowStamp(ctx, 'torch_core', cx, cy - 4, 12 * flicker, 0.24);
        ctx.globalAlpha = clamp01(0.6 * flicker);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(cx - 1, cy - 6 + Math.sin(tSec * 16 + phase) * 0.8, 2, 2);
        break;
      }
      case TileType.LavaTile: {
        const phase = tx * 1.91 + ty * 0.73;
        const pulse = 0.78 + 0.22 * Math.sin(tSec * 5.2 + phase);
        const isSurface =
          ty <= 0 || (tiles[(ty - 1) * worldWidth + tx] as TileType) !== TileType.LavaTile;
        const radius = (isSurface ? 38 : 30) + pulse * 10;
        // Keep submerged lava softer so large pools don't over-saturate to pure white
        const alpha = isSurface ? 0.30 + pulse * 0.10 : 0.14 + pulse * 0.06;
        drawGlowStamp(ctx, 'lava', cx, cy, radius, alpha);
        if (isSurface) {
          const shimmerX = Math.sin(tSec * 4.4 + tx * 1.4) * 1.5;
          ctx.globalAlpha = clamp01(0.18 + pulse * 0.14);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(cx - 6 + shimmerX, cy - 6, 12, 2);
          ctx.globalAlpha = clamp01(0.12 + pulse * 0.1);
          ctx.fillStyle = '#fed7aa';
          ctx.fillRect(cx - 4 - shimmerX * 0.6, cy - 8, 8, 1);
        }
        break;
      }
      case TileType.LifeCrystal: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.4 + tx * 1.3 + ty * 0.9);
        drawGlowStamp(ctx, 'life_crystal', cx, cy, 26 + pulse * 5, 0.30 + pulse * 0.10);
        ctx.globalAlpha = clamp01(0.45 + pulse * 0.35);
        ctx.fillStyle = '#fdf2f8';
        ctx.fillRect(cx - 1, cy - 3, 2, 2);
        break;
      }
      case TileType.DemoniteOre: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.8 + tx * 2.1 + ty * 1.7);
        drawGlowStamp(ctx, 'demonite', cx, cy, 24 + pulse * 5, 0.22 + pulse * 0.10);
        break;
      }
      case TileType.Hellstone: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 4.1 + tx * 1.6 + ty * 2.3);
        drawGlowStamp(ctx, 'hellstone', cx, cy, 27 + pulse * 6, 0.26 + pulse * 0.12);
        break;
      }
      case TileType.MythrilOre: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.1 + tx * 1.8 + ty * 1.1);
        drawGlowStamp(ctx, 'mythril', cx, cy, 25 + pulse * 5, 0.24 + pulse * 0.10);
        break;
      }
      case TileType.AdamantiteOre: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.5 + tx * 2.4 + ty * 0.8);
        drawGlowStamp(ctx, 'adamantite', cx, cy, 26 + pulse * 5, 0.25 + pulse * 0.11);
        break;
      }
      case TileType.IceBlock: {
        // Barely-there cold shimmer so huge ice caverns stay readable.
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.0 + tx * 1.3 + ty * 0.9);
        drawGlowStamp(ctx, 'muramasa', cx, cy, 18 + pulse * 4, 0.10 + pulse * 0.05);
        break;
      }
      case TileType.ChestTile: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.6 + tx * 1.5);
        drawGlowStamp(ctx, 'treasure', cx, cy, 24 + pulse * 4, 0.34 + pulse * 0.14);
        break;
      }
      case TileType.MushroomTile: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.2 + tx * 1.9);
        drawGlowStamp(ctx, 'muramasa', cx, cy, 18 + pulse * 3, 0.22 + pulse * 0.10);
        break;
      }
      case TileType.GemOre: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.7 + tx * 1.7 + ty * 2.1);
        drawGlowStamp(ctx, 'gem_crystal', cx, cy, 22 + pulse * 4, 0.26 + pulse * 0.10);
        ctx.globalAlpha = clamp01(0.36 + pulse * 0.34);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(cx - 1, cy - 2, 2, 2);
        break;
      }
      case TileType.CursedEbonstone: {
        // Neon-green cursed-flame fissures breathing inside the ebonstone.
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.2 + tx * 1.7 + ty * 1.1);
        drawGlowStamp(
          ctx,
          'cursed_flame',
          cx,
          cy,
          24 + pulse * 6,
          0.20 + pulse * 0.12,
        );
        ctx.globalAlpha = clamp01(0.24 + pulse * 0.3);
        ctx.fillStyle = '#bef264';
        ctx.fillRect(cx - 1, cy - 2, 2, 3);
        break;
      }
      case TileType.FrozenIceBrick: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.1 + tx * 1.2 + ty * 0.8);
        drawGlowStamp(
          ctx,
          'muramasa',
          cx,
          cy,
          17 + pulse * 4,
          0.09 + pulse * 0.06,
        );
        ctx.globalAlpha = clamp01(0.18 + pulse * 0.22);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(cx - 1, cy, 2, 1);
        break;
      }
      case TileType.HiveBlock: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.6 + tx * 1.5 + ty * 1.9);
        drawGlowStamp(
          ctx,
          'excalibur',
          cx,
          cy,
          19 + pulse * 5,
          0.11 + pulse * 0.07,
        );
        ctx.globalAlpha = clamp01(0.22 + pulse * 0.24);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
        break;
      }
      case TileType.GlowingMushroomGrass:
      case TileType.GlowingMushroom: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.3 + tx * 1.4 + ty * 1.8);
        drawGlowStamp(
          ctx,
          'glowing_mushroom',
          cx,
          cy,
          24 + pulse * 5,
          0.26 + pulse * 0.10,
        );
        ctx.globalAlpha = clamp01(0.28 + pulse * 0.3);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
        break;
      }
      case TileType.CrystalShardBlock: {
        // v2.16.0 breathing pink-violet shard cluster.
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.6 + tx * 1.4 + ty * 1.1);
        drawGlowStamp(ctx, 'life_crystal', cx, cy, 27 + pulse * 7, 0.28 + pulse * 0.14);
        drawGlowStamp(ctx, 'gem_crystal', cx, cy - 2, 18 + pulse * 4, 0.14 + pulse * 0.08);
        ctx.globalAlpha = clamp01(0.4 + pulse * 0.34);
        ctx.fillStyle = '#fdf2f8';
        ctx.fillRect(cx - 1, cy - 4, 2, 2);
        break;
      }
      case TileType.Furnace: {
        // v2.16.0 roaring forge: warm campfire bloom plus a white-gold core.
        const phase = tx * 1.9 + ty * 1.3;
        const flicker =
          0.9 +
          0.07 * Math.sin(tSec * 9.4 + phase) +
          0.03 * Math.sin(tSec * 21.7 + phase * 1.6);
        drawGlowStamp(ctx, 'campfire', cx, cy + 1, 38 * flicker, 0.28 * flicker);
        drawGlowStamp(ctx, 'torch_core', cx, cy + 2, 12 * flicker, 0.22);
        ctx.globalAlpha = clamp01(0.44 * flicker);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 2, cy, 4, 2);
        break;
      }
      case TileType.MythrilAnvil: {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.9 + tx * 1.6 + ty * 1.2);
        drawGlowStamp(ctx, 'mythril', cx, cy, 20 + pulse * 5, 0.14 + pulse * 0.08);
        ctx.globalAlpha = clamp01(0.22 + pulse * 0.24);
        ctx.fillStyle = '#ccfbf1';
        ctx.fillRect(cx - 1, cy - 3, 2, 1);
        break;
      }
      case TileType.AlchemyTable: {
        // v2.16.0 faint emerald-violet potion shimmer.
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.4 + tx * 1.8 + ty * 1.3);
        drawGlowStamp(ctx, 'mythril', cx, cy - 2, 20 + pulse * 4, 0.12 + pulse * 0.07);
        ctx.globalAlpha = clamp01(0.26 + pulse * 0.26);
        ctx.fillStyle = '#a7f3d0';
        ctx.fillRect(cx - 2, cy - 5, 1, 2);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(cx + 2, cy - 4, 1, 2);
        break;
      }
      case TileType.LihzahrdAltar: {
        // v2.17.0 breathing solar altar: a warm gold halo wrapped around the
        // white-hot sun orb, with a tighter core that pulses like a heartbeat.
        const phase = tx * 2.4 + ty * 1.8;
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.6 + phase);
        drawGlowStamp(
          ctx,
          'lihzahrd_altar',
          cx,
          cy - 3,
          32 + pulse * 8,
          0.30 + pulse * 0.14,
        );
        drawGlowStamp(
          ctx,
          'excalibur',
          cx,
          cy - 4,
          14 + pulse * 4,
          0.20 + pulse * 0.10,
        );
        ctx.globalAlpha = clamp01(0.44 + pulse * 0.34);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 1, cy - 6, 2, 2);
        ctx.globalAlpha = clamp01(0.24 + pulse * 0.2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 4, cy - 3, 1, 2);
        ctx.fillRect(cx + 4, cy - 3, 1, 2);
        break;
      }
      case TileType.ShimmerLiquid: {
        // v2.17.0 aether shimmer: a layered magenta-lavender aura with a cyan
        // undertone. Surface tiles get a brighter crest and drifting starlight.
        const above =
          ty > 0
            ? (tiles[(ty - 1) * worldWidth + tx] as TileType)
            : TileType.Air;
        const surface = above !== TileType.ShimmerLiquid;
        const phase = tx * 1.7 + ty * 1.3;
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.2 + phase);
        drawGlowStamp(
          ctx,
          'shimmer',
          cx,
          cy,
          (surface ? 30 : 24) + pulse * 7,
          (surface ? 0.22 : 0.16) + pulse * 0.1,
        );
        drawGlowStamp(
          ctx,
          'celestial',
          cx + 2,
          cy - 1,
          14 + pulse * 4,
          0.07 + pulse * 0.05,
        );
        if (surface) {
          const drift = Math.sin(tSec * 1.8 + tx * 1.1) * 2.2;
          ctx.globalAlpha = clamp01(0.34 + pulse * 0.3);
          ctx.fillStyle = '#fdf4ff';
          ctx.fillRect(cx - 3 + drift, cy - 6, 2, 1);
          ctx.fillStyle = '#67e8f9';
          ctx.fillRect(cx + 2 - drift, cy - 5, 1, 1);
        } else if ((tx + ty) % 5 === 0) {
          ctx.globalAlpha = clamp01(0.2 + pulse * 0.26);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx - 1, cy - 1, 1, 1);
        }
        break;
      }
      default:
        break;
    }
  }

  // 2. Player dynamic colored halos (held weapon/torch, helmet visor, mount, wings)
  const player = state.player;
  if (!player.dead) {
    const px = player.x + player.width * 0.5;
    const py = player.y + player.height * 0.5;
    const swinging = player.swingTimer > 0;
    const heldId = getHeldItemId(player);
    const heldSpec = getHeldItemLightSpec(heldId, swinging, tSec);

    if (heldSpec) {
      // Offset the additive bloom to the blade tip so it never washes over the
      // player's face or torso.
      let hx = px + player.facing * 14;
      let hy = py - 2;
      if (swinging) {
        hx = px + Math.cos(player.swingAngle) * 22;
        hy = py + Math.sin(player.swingAngle) * 22;
      }
      drawGlowStamp(
        ctx,
        heldSpec.sprite,
        hx,
        hy,
        heldSpec.bloomRadius * 0.56,
        Math.min(0.26, heldSpec.bloomAlpha * 0.26),
      );
      if (heldId === 'torch') {
        const corePulse = 0.9 + 0.1 * Math.sin(tSec * 14.2);
        drawGlowStamp(ctx, 'torch_core', hx, hy - 3, 13 * corePulse, 0.28);
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(hx - 1, hy - 5 + Math.sin(tSec * 18) * 0.6, 2, 2);
      }
    }

    // Mining helmet: a crisp visor glint only; the lightmap already provides the
    // real 9.2-tile illumination around the player.
    if (hasAccessory(player, 'mining_helmet')) {
      const headX = px + player.facing * 5;
      const headY = player.y + Math.max(4, player.height * 0.14);
      const lampFlicker =
        0.92 +
        0.05 * Math.sin(tSec * 9.4) +
        0.03 * Math.sin(tSec * 21.7);
      drawGlowStamp(
        ctx,
        'headlamp',
        headX,
        headY,
        22 * lampFlicker,
        0.18 * lampFlicker,
      );
      ctx.globalAlpha = clamp01(0.55 * lampFlicker);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(headX - 1, headY - 1, 2, 2);
    }

    // Subtle cyan-teal underside thruster glow for the UFO mount.
    if (player.mountedUfo === true) {
      const ufoPulse = 0.5 + 0.5 * Math.sin(tSec * 8.2);
      drawGlowStamp(
        ctx,
        'phantasmal',
        px,
        py + 17,
        30 + ufoPulse * 5,
        0.20 + ufoPulse * 0.06,
      );
      ctx.globalAlpha = 0.35 + ufoPulse * 0.12;
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(px - 3, py + 16, 6, 1.4);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(px - 5, py + 18, 10, 1);
    }

    // High-tier armors no longer stamp additive glow over the player sprite;
    // they still softly illuminate surrounding terrain via collectDynamicLights.

    // Solar Wings / Angel Wings deployed & flight radiance
    if (hasSolarWingsEquipped(player)) {
      const flying = isWingsFlying(player);
      const wingPulse = 0.5 + 0.5 * Math.sin(tSec * (flying ? 11.5 : 4.2));
      const wx = px - player.facing * 4;
      const wy = py - 2;
      if (flying) {
        drawGlowStamp(ctx, 'solar_wings', wx, wy, 38 + wingPulse * 6, 0.22 + wingPulse * 0.06);
      } else {
        drawGlowStamp(ctx, 'solar_wings', wx, wy, 24, 0.10);
      }
    } else if (hasAngelWingsEquipped(player)) {
      const flying = isWingsFlying(player);
      const wingPulse = 0.5 + 0.5 * Math.sin(tSec * (flying ? 9.0 : 3.2));
      const wx = px - player.facing * 4;
      const wy = py - 2;
      if (flying) {
        drawGlowStamp(ctx, 'angel_wings', wx, wy, 34 + wingPulse * 5, 0.18 + wingPulse * 0.05);
      } else {
        drawGlowStamp(ctx, 'angel_wings', wx, wy, 20, 0.08);
      }
    }
  }

  // 2b. Glowing cavern / biome mobs cast restrained colored halos through the dark.
  const cavernEnemies = state.enemies;
  for (let i = 0; i < cavernEnemies.length; i += 1) {
    const enemy = cavernEnemies[i];
    const ex = enemy.x + enemy.width * 0.5;
    const ey = enemy.y + enemy.height * 0.5;
    if (hasCamBounds && (ex < minX || ex > maxX || ey < minY || ey > maxY)) {
      continue;
    }
    if (enemy.kind === 'undead_miner') {
      const headY = enemy.y + 6;
      const lampPulse =
        0.9 +
        0.06 * Math.sin(tSec * 10.3 + enemy.id * 1.7) +
        0.04 * Math.sin(tSec * 23.1 + enemy.id * 0.6);
      drawGlowStamp(ctx, 'headlamp', ex, headY, 26 * lampPulse, 0.22 * lampPulse);
    } else if (enemy.kind === 'hellbat') {
      drawGlowStamp(ctx, 'lava', ex, ey, 18, 0.20);
    } else if (enemy.kind === 'fire_imp') {
      drawGlowStamp(ctx, 'hellstone', ex, ey, 24, 0.24);
    } else if (enemy.kind === 'spore_zombie') {
      drawGlowStamp(ctx, 'glowing_mushroom', ex, ey, 22, 0.24);
    }
  }

  // 3. Glowing projectiles colored blooms
  const projectiles = state.projectiles;
  for (let i = 0; i < projectiles.length; i += 1) {
    const proj = projectiles[i];
    if (hasCamBounds && (proj.x < minX || proj.x > maxX || proj.y < minY || proj.y > maxY)) {
      continue;
    }
    const spec = getProjectileLightSpec(proj.kind);
    if (!spec) {
      continue;
    }
    const pulse = 0.92 + 0.08 * Math.sin(tSec * 14 + proj.id * 1.9);
    drawGlowStamp(
      ctx,
      spec.sprite,
      proj.x,
      proj.y,
      spec.bloomRadius * pulse,
      spec.bloomAlpha,
    );
    if (
      proj.kind === 'excalibur_beam' ||
      proj.kind === 'star' ||
      proj.kind === 'ethereal_lance' ||
      proj.kind === 'prismatic_bolt' ||
      proj.kind === 'golem_laser' ||
      proj.kind === 'nightglow_bolt' ||
      proj.kind === 'crystal_shard_bolt' ||
      proj.kind === 'rainbow_bolt'
    ) {
      drawGlowStamp(ctx, 'torch_core', proj.x, proj.y, spec.bloomRadius * 0.36, 0.55);
    }
  }

  // 4. Summoned minion auras (stardust, twin eyes, baby slime)
  const minions = state.minions;
  if (minions) {
    for (let i = 0; i < minions.length; i += 1) {
      const minion = minions[i];
      const mx = minion.x + minion.width * 0.5;
      const my = minion.y + minion.height * 0.5;
      if (hasCamBounds && (mx < minX || mx > maxX || my < minY || my > maxY)) {
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(tSec * 4.2 + minion.id * 1.6);
      const glowKey = getMinionGlowKey(minion.kind);
      if (minion.kind === 'stardust_dragon') {
        drawGlowStamp(ctx, glowKey, mx, my, 96 + pulse * 12, 0.66 + pulse * 0.14);
      } else if (minion.kind === 'mini_twins') {
        drawGlowStamp(ctx, glowKey, mx, my, 68 + pulse * 9, 0.56 + pulse * 0.12);
      } else {
        drawGlowStamp(ctx, glowKey, mx, my, 48 + pulse * 7, 0.44 + pulse * 0.10);
      }
    }
  }

  // 5. Placed biome pylon crystals
  const pylons = state.pylons;
  if (pylons) {
    for (let i = 0; i < pylons.length; i += 1) {
      const pylon = pylons[i];
      const px = pylon.tx * TILE_SIZE + 8;
      const py = pylon.ty * TILE_SIZE;
      if (hasCamBounds && (px < minX || px > maxX || py < minY || py > maxY)) {
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.1 + pylon.tx * 0.7 + pylon.ty * 0.9);
      const pylonDayFactor = state.time.ambientLight > 0.65 ? 0.72 : 1.0;
      drawGlowStamp(
        ctx,
        getPylonGlowKey(pylon.biome),
        px,
        py,
        80 + pulse * 9,
        (0.30 + pulse * 0.10) * pylonDayFactor,
      );
    }
  }

  // 6. Unopened sky-island shrines cast a golden-pink starlight beacon.
  const skyIslands = world.skyIslands;
  if (skyIslands) {
    for (let i = 0; i < skyIslands.length; i += 1) {
      const island = skyIslands[i];
      if (island.shrineOpened) {
        continue;
      }
      const sx = island.shrineTx * TILE_SIZE + TILE_SIZE * 0.5;
      const sy = island.shrineTy * TILE_SIZE + TILE_SIZE * 0.5;
      if (hasCamBounds && (sx < minX || sx > maxX || sy < minY || sy > maxY)) {
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.4 + island.shrineTx * 0.8);
      drawGlowStamp(ctx, 'sky_shrine', sx, sy, 110 + pulse * 12, 0.58 + pulse * 0.18);
      drawGlowStamp(ctx, 'starfury', sx, sy, 34 + pulse * 5, 0.48 + pulse * 0.16);
      ctx.globalAlpha = clamp01(0.45 + pulse * 0.3);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(sx - 1, sy - 2, 2, 2);
    }
  }

  // 6b. Living celestial pillars: giant colored blooms plus a radiant sky beam.
  const lunarPillars = state.lunarEvent?.pillars;
  if (lunarPillars) {
    for (let i = 0; i < lunarPillars.length; i += 1) {
      const pillar = lunarPillars[i];
      if (!pillar.alive) {
        continue;
      }
      const px = pillar.x;
      const py = pillar.y;
      const bloomR = 165;
      if (
        hasCamBounds &&
        (px + bloomR < minX || px - bloomR > maxX || py + bloomR < minY || py - bloomR > maxY)
      ) {
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(tSec * 3.2 + pillar.pulseTimer + i * 1.4);
      const glowKey = PILLAR_GLOW_KEYS[pillar.kind];
      const beamRgb = PILLAR_BEAM_RGB[pillar.kind];

      // Giant ambient bloom + bright inner core. Kept deliberately restrained so
      // the monolith spire, crystal core, rune shards and forcefield dome drawn
      // on top of this additive pass stay razor-sharp instead of blowing out.
      drawGlowStamp(ctx, glowKey, px, py, bloomR + pulse * 20, 0.24 + pulse * 0.08);
      drawGlowStamp(ctx, 'star', px, py, 48 + pulse * 12, 0.16 + pulse * 0.06);

      // Tall radiant pillar shaft fading up into the sky.
      ctx.globalAlpha = 1;
      const beam = ctx.createLinearGradient(px, py - 280, px, py + 24);
      beam.addColorStop(0, `rgba(${beamRgb}, 0)`);
      beam.addColorStop(0.42, `rgba(${beamRgb}, ${(0.05 + pulse * 0.03).toFixed(3)})`);
      beam.addColorStop(0.86, `rgba(255, 255, 255, ${(0.16 + pulse * 0.06).toFixed(3)})`);
      beam.addColorStop(1, `rgba(${beamRgb}, 0)`);
      const beamHalfWidth = 13 + pulse * 4;
      ctx.fillStyle = beam;
      ctx.fillRect(px - beamHalfWidth, py - 280, beamHalfWidth * 2, 304);

      // Rippling vertical highlight band makes the shaft feel alive.
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.06 + pulse * 0.04).toFixed(3)})`;
      ctx.fillRect(px - 2, py - 230, 4, 244);
      const sparkPulse = 2.6 + pulse * 1.4;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - sparkPulse, py - 40, sparkPulse * 2, 1.4);
      ctx.fillRect(px - 0.7, py - 40 - sparkPulse, 1.4, sparkPulse * 2);
    }
  }

  // 7. Lit bomb fuse sparks
  const bombs = state.bombs;
  if (bombs) {
    for (let i = 0; i < bombs.length; i += 1) {
      const bomb = bombs[i];
      if (hasCamBounds && (bomb.x < minX || bomb.x > maxX || bomb.y < minY || bomb.y > maxY)) {
        continue;
      }
      const spark = 0.8 + 0.2 * Math.sin(tSec * 28 + bomb.id * 2.3);
      drawGlowStamp(ctx, 'torch_core', bomb.x, bomb.y - 5, 18 * spark, 0.52);
    }
  }

  ctx.restore();
}

/**
 * Renders restrained, cinematic screen-space atmospheric post-lighting:
 * slanted surface daytime/dusk volumetric sunbeams (god rays) and adaptive vignette.
 */
export function renderAtmosphericPostLighting(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  now: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }

  const tSec = now * 0.001;
  const weights = computeParallaxWeights(state);
  const invasionKind =
    state.invasion?.active === true ? state.invasion.kind : null;
  const daylight = clamp01((state.time.ambientLight - 0.24) / 0.76);
  const rayStrength =
    weights.surfaceVisibility *
    daylight *
    (1 - weights.corruptionWeight * 0.65) *
    (1 - weights.underworldWeight);

  ctx.save();

  // Rain / blizzard overcast suppression: golden slanted god-rays must never
  // slash across a heavy storm, so gate their alpha on clear-sky exposure at
  // the player's current biome.
  const playerTx = Math.floor(
    (state.player.x + state.player.width / 2) / TILE_SIZE,
  );
  const playerTy = Math.floor(
    (state.player.y + state.player.height / 2) / TILE_SIZE,
  );
  const clampedTx = Math.max(
    0,
    Math.min(state.world.width - 1, playerTx),
  );
  const surfaceY =
    state.world.surfaceHeights[clampedTx] ?? state.world.height;
  const underground = playerTy > surfaceY + 8;
  const biome = getBiomeAtTile(state.world, clampedTx, playerTy);
  const overcast = computeRainOvercastFactor(state.weather, biome, underground);
  const sunbeamClear = clamp01(1 - overcast * 1.45);

  // 1. Daytime / Dusk slanted volumetric sunbeams (God Rays)
  if (rayStrength > 0.03 && sunbeamClear > 0.02) {
    const dayPhase = clamp01(state.time.dayTime / 0.6);
    const slantDx = (0.48 - dayPhase) * width * 0.44 + width * 0.08;
    const dusk = weights.duskFactor;
    const r = Math.round(lerp(255, 255, dusk));
    const g = Math.round(lerp(245, 192, dusk));
    const b = Math.round(lerp(208, 120, dusk));
    const wrapSpan = width * 1.24;
    const camShift = state.camera.x * 0.045;

    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < 4; i += 1) {
      const anchorFrac = 0.14 + i * 0.24;
      const rawX = anchorFrac * wrapSpan - camShift;
      const wrappedX = ((rawX % wrapSpan) + wrapSpan) % wrapSpan - width * 0.12;
      const sway = Math.sin(tSec * (0.26 + i * 0.06) + i * 1.85) * 22;
      const topX = wrappedX + sway;
      const topHalfW = width * (0.026 + (i % 2) * 0.011);
      const botHalfW = topHalfW * 2.35;
      const rayHeight = height * (0.86 + (i % 2) * 0.08);
      const botX = topX + slantDx;

      const breath = 0.72 + 0.28 * Math.sin(tSec * (0.42 + i * 0.11) + i * 2.4);
      const peakAlpha =
        (0.034 + (i % 2) * 0.01 + dusk * 0.018) *
        rayStrength *
        breath *
        sunbeamClear;

      const grad = ctx.createLinearGradient(topX, -16, botX, rayHeight);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(peakAlpha * 0.45).toFixed(4)})`);
      grad.addColorStop(0.24, `rgba(${r}, ${g}, ${b}, ${peakAlpha.toFixed(4)})`);
      grad.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, ${(peakAlpha * 0.36).toFixed(4)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topX - topHalfW, -16);
      ctx.lineTo(topX + topHalfW, -16);
      ctx.lineTo(botX + botHalfW, rayHeight);
      ctx.lineTo(botX - botHalfW, rayHeight);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 2. Subtle Underworld bottom radiant heat haze
  if (weights.underworldWeight > 0.08) {
    ctx.globalCompositeOperation = 'lighter';
    const heatPulse = 0.85 + 0.15 * Math.sin(tSec * 2.4);
    const heatAlpha = 0.075 * weights.underworldWeight * heatPulse;
    const hazeHeight = height * 0.24;
    const hazeGrad = ctx.createLinearGradient(0, height - hazeHeight, 0, height);
    hazeGrad.addColorStop(0, 'rgba(234, 88, 12, 0)');
    hazeGrad.addColorStop(0.65, `rgba(234, 88, 12, ${(heatAlpha * 0.45).toFixed(4)})`);
    hazeGrad.addColorStop(1, `rgba(251, 146, 60, ${heatAlpha.toFixed(4)})`);
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, height - hazeHeight, width, hazeHeight);
  }

  // 3. Restrained cinematic biome / time-of-day color grade (soft-light wash).
  // One lightweight screen-space gradient keeps pixel-art colors rich and cohesive.
  const caveFactor = 1 - weights.surfaceVisibility;

  // Event eclipses physically dim the scene first, then the grade tints it.
  if (invasionKind === 'solar_eclipse') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(22, 16, 10, 0.16)';
    ctx.fillRect(0, 0, width, height);
  }

  const gradeGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (invasionKind === 'solar_eclipse') {
    // Burnt-amber eclipse: scorched orange sky bleeding into charcoal earth.
    gradeGrad.addColorStop(0, 'rgba(180, 72, 12, 0.24)');
    gradeGrad.addColorStop(0.55, 'rgba(92, 44, 16, 0.18)');
    gradeGrad.addColorStop(1, 'rgba(26, 20, 16, 0.2)');
  } else if (invasionKind === 'pumpkin_moon') {
    // Spooky Halloween amber-violet night.
    gradeGrad.addColorStop(0, 'rgba(249, 115, 22, 0.17)');
    gradeGrad.addColorStop(0.55, 'rgba(146, 64, 14, 0.14)');
    gradeGrad.addColorStop(1, 'rgba(88, 28, 135, 0.15)');
  } else if (invasionKind === 'frost_moon') {
    // Crisp arctic glacial-cyan aurora.
    gradeGrad.addColorStop(0, 'rgba(125, 211, 252, 0.17)');
    gradeGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.13)');
    gradeGrad.addColorStop(1, 'rgba(12, 74, 110, 0.15)');
  } else if (weights.underworldWeight > 0.3) {
    gradeGrad.addColorStop(0, 'rgba(234, 88, 12, 0.11)');
    gradeGrad.addColorStop(1, 'rgba(140, 30, 10, 0.07)');
  } else if (underground && biome === 'underground_desert') {
    gradeGrad.addColorStop(0, 'rgba(186, 134, 62, 0.12)');
    gradeGrad.addColorStop(1, 'rgba(92, 58, 22, 0.08)');
  } else if (underground && biome === 'underground_snow') {
    gradeGrad.addColorStop(0, 'rgba(96, 205, 252, 0.12)');
    gradeGrad.addColorStop(1, 'rgba(16, 74, 122, 0.08)');
  } else if (underground && biome === 'underground_jungle') {
    gradeGrad.addColorStop(0, 'rgba(22, 163, 114, 0.12)');
    gradeGrad.addColorStop(1, 'rgba(6, 68, 48, 0.08)');
  } else if (underground && biome === 'underground_corruption') {
    gradeGrad.addColorStop(0, 'rgba(109, 40, 217, 0.14)');
    gradeGrad.addColorStop(1, 'rgba(132, 204, 22, 0.05)');
  } else if (caveFactor > 0.3) {
    gradeGrad.addColorStop(0, 'rgba(30, 58, 110, 0.10)');
    gradeGrad.addColorStop(1, 'rgba(10, 22, 48, 0.06)');
  } else if (weights.duskFactor > 0.2) {
    gradeGrad.addColorStop(0, 'rgba(255, 168, 92, 0.11)');
    gradeGrad.addColorStop(1, 'rgba(120, 68, 138, 0.08)');
  } else if (weights.nightFactor > 0.3) {
    gradeGrad.addColorStop(0, 'rgba(56, 98, 184, 0.10)');
    gradeGrad.addColorStop(1, 'rgba(18, 34, 78, 0.06)');
  } else {
    gradeGrad.addColorStop(0, 'rgba(255, 248, 224, 0.07)');
    gradeGrad.addColorStop(1, 'rgba(148, 197, 255, 0.05)');
  }
  // Fallback-safe: if 'soft-light' is unsupported the previous op stays source-over.
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = gradeGrad;
  ctx.fillRect(0, 0, width, height);

  // 4. Cinematic adaptive screen-edge vignette (very light in daytime, deeper in caves/night/hell)
  ctx.globalCompositeOperation = 'source-over';
  const vignetteStrength = clamp01(
    0.13 +
      weights.duskFactor * 0.07 +
      weights.nightFactor * 0.2 +
      caveFactor * 0.22 +
      weights.underworldWeight * 0.12 +
      weights.corruptionWeight * 0.08,
  );
  const clampedVignette = Math.min(0.46, vignetteStrength);

  let vigR = lerp(8, 5, weights.nightFactor);
  let vigG = lerp(14, 9, weights.nightFactor);
  let vigB = lerp(26, 22, weights.nightFactor);

  vigR = lerp(vigR, 18, weights.corruptionWeight * 0.8);
  vigG = lerp(vigG, 7, weights.corruptionWeight * 0.8);
  vigB = lerp(vigB, 30, weights.corruptionWeight * 0.8);

  vigR = lerp(vigR, 28, weights.underworldWeight * 0.9);
  vigG = lerp(vigG, 6, weights.underworldWeight * 0.9);
  vigB = lerp(vigB, 9, weights.underworldWeight * 0.9);

  const vr = Math.round(vigR);
  const vg = Math.round(vigG);
  const vb = Math.round(vigB);

  const cx = width * 0.5;
  const cy = height * 0.48;
  const innerRadius = Math.min(width, height) * 0.42;
  const outerRadius = Math.hypot(width * 0.5, height * 0.5) * 1.08;
  const vigGrad = ctx.createRadialGradient(cx, cy, innerRadius, cx, cy, outerRadius);
  vigGrad.addColorStop(0, `rgba(${vr}, ${vg}, ${vb}, 0)`);
  vigGrad.addColorStop(0.56, `rgba(${vr}, ${vg}, ${vb}, ${(clampedVignette * 0.16).toFixed(3)})`);
  vigGrad.addColorStop(0.84, `rgba(${vr}, ${vg}, ${vb}, ${(clampedVignette * 0.62).toFixed(3)})`);
  vigGrad.addColorStop(1, `rgba(${vr}, ${vg}, ${vb}, ${clampedVignette.toFixed(3)})`);

  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}
