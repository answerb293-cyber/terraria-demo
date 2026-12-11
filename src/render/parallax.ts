import { TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import { TileType } from '../types';
import type { BiomeId, GameState, WorldData } from '../types';
import {
  isPointInAetherShimmer,
  isPointInJungleTemple,
} from '../world/LandmarksGen';
import {
  isPointInHallowZone,
  isPointInUndergroundHallowZone,
} from '../world/HallowGen';

/**
 * Blend weights for the day/night and biome parallax backdrop.
 *
 * The module is intentionally DOM-free: the renderer only consumes these
 * numbers, while unit tests can exercise the whole transition logic directly.
 */
export interface ParallaxWeights {
  /** 0..1, 1 at the surface / shallow caves, fading out with depth. */
  surfaceVisibility: number;
  /** 0..1, smoothly rising as the camera approaches the corruption. */
  corruptionWeight: number;
  /** 0..1, 1 near the dungeon entrance, fading over 32 tiles. */
  dungeonWeight: number;
  /** 0..1, smoothly rising just above the underworld ceiling. */
  underworldWeight: number;
  /** 0..1, full inside the snow band, smoothly fading over 12 tiles. */
  snowWeight: number;
  /** 0..1, full inside the desert band, smoothly fading over 12 tiles. */
  desertWeight: number;
  /** 0..1, full inside the jungle band, smoothly fading over 12 tiles. */
  jungleWeight: number;
  /** 0..1, rises smoothly as the camera enters either ocean biome. */
  oceanWeight: number;
  /** 0..1, full inside the hardmode Hallow band, ocean-suppressed. */
  hallowWeight?: number;
  /** 0..1, warm dusk/dawn tint. */
  duskFactor: number;
  /** 0..1, full night factor. */
  nightFactor: number;
}

const SURFACE_FADE_START = 4;
const SURFACE_FADE_END = 22;
const CORRUPTION_HALF_BAND = 18;
const DUNGEON_FULL_RADIUS = 16;
const DUNGEON_FADE_RADIUS = 32;
const UNDERWORLD_FADE_START = 14;
const UNDERWORLD_FADE_END = 2;
const NIGHT_START = 0.6;
const NIGHT_FULL = 0.7;
const DAWN_START = 0.95;
const DUSK_HALF_WIDTH = 0.12;
const DAWN_WARM_START = 0.94;
/** Width in tiles of the smooth cosmetic blend either side of a biome band. */
const BIOME_BLEND_TILES = 12;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function wrap01(value: number): number {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

/**
 * Full weight inside `[start, end]`, easing smoothly to zero across a
 * 12-tile band outside each edge. Legacy worlds without bounds yield 0.
 */
function biomeBandWeight(
  tx: number,
  start: number | undefined,
  end: number | undefined,
): number {
  if (start === undefined || end === undefined) {
    return 0;
  }
  const fadeIn = smoothstep(
    (tx - (start - BIOME_BLEND_TILES)) / BIOME_BLEND_TILES,
  );
  const fadeOut = 1 - smoothstep((tx - end) / BIOME_BLEND_TILES);
  return clamp01(fadeIn * fadeOut);
}

/**
 * Pure, allocation-free computation of every parallax blend weight.
 * Camera-centre tile coordinates are used so the backdrop follows the view,
 * with a player-position fallback for camera-less test harnesses.
 */
export function computeParallaxWeights(state: GameState): ParallaxWeights {
  const camera = state.camera;
  const camTx =
    camera.width > 0
      ? Math.floor((camera.x + camera.width * 0.5) / TILE_SIZE)
      : Math.floor((state.player.x + state.player.width * 0.5) / TILE_SIZE);
  const camTy =
    camera.height > 0
      ? Math.floor((camera.y + camera.height * 0.5) / TILE_SIZE)
      : Math.floor((state.player.y + state.player.height * 0.5) / TILE_SIZE);

  const surfaceHeights = state.world.surfaceHeights;
  let surfaceY = state.world.height;
  if (surfaceHeights.length > 0) {
    const index = Math.max(0, Math.min(surfaceHeights.length - 1, camTx));
    surfaceY = surfaceHeights[index] ?? state.world.height;
  }

  // Surface visibility: full above the fade start, linear fade to zero.
  const surfaceVisibility = clamp01(
    1 -
      (camTy - (surfaceY + SURFACE_FADE_START)) /
        (SURFACE_FADE_END - SURFACE_FADE_START),
  );

  // Corruption: a symmetric 36-tile transition band around its start column.
  const corruptionStartX = state.world.corruptionStartX;
  const corruptionWeight =
    corruptionStartX === undefined
      ? 0
      : smoothstep(
          (camTx - (corruptionStartX - CORRUPTION_HALF_BAND)) /
            (CORRUPTION_HALF_BAND * 2),
        );

  // Dungeon: 1 within 16 tiles of the entrance, smooth fade to zero at 32.
  const dungeonEntranceX = state.world.dungeonEntranceX;
  let dungeonWeight = 0;
  if (dungeonEntranceX !== undefined) {
    const distance = Math.abs(camTx - dungeonEntranceX);
    dungeonWeight = smoothstep(
      (DUNGEON_FADE_RADIUS - distance) /
        (DUNGEON_FADE_RADIUS - DUNGEON_FULL_RADIUS),
    );
  }

  // Underworld: rises across the last 12 rows above the hell ceiling.
  const underworldStartY =
    state.world.underworldStartY ?? UNDERWORLD_START_Y;
  const underworldWeight = smoothstep(
    (camTy - (underworldStartY - UNDERWORLD_FADE_START)) /
      (UNDERWORLD_FADE_START - UNDERWORLD_FADE_END),
  );

  // v1.0.0 surface biomes: purely horizontal cosmetic blends.
  const snowWeight = biomeBandWeight(
    camTx,
    state.world.snowStartX,
    state.world.snowEndX,
  );
  const desertWeight = biomeBandWeight(
    camTx,
    state.world.desertStartX,
    state.world.desertEndX,
  );
  const jungleWeight = biomeBandWeight(
    camTx,
    state.world.jungleStartX,
    state.world.jungleEndX,
  );

  // v2.12.0 oceans: the west sea ends at `westOceanEndX`, while the east sea
  // begins at `eastOceanStartX`; both ease over the same 12-tile cosmetic band.
  const westOceanWeight =
    state.world.westOceanEndX !== undefined
      ? clamp01(
          1 -
            smoothstep(
              (camTx - state.world.westOceanEndX) / BIOME_BLEND_TILES,
            ),
        )
      : 0;
  const eastOceanWeight =
    state.world.eastOceanStartX !== undefined
      ? smoothstep(
          (camTx -
            (state.world.eastOceanStartX - BIOME_BLEND_TILES)) /
            BIOME_BLEND_TILES,
        )
      : 0;
  const oceanWeight = clamp01(Math.max(westOceanWeight, eastOceanWeight));

  // v3.0.0 Hallow: the pearlstone band on the western side of the world. It is
  // computed independently of the other cosmetic bands and suppressed inside
  // the oceans so the liquid sky stays magenta-free over the sea.
  const hallowWeight =
    state.world.hardmodeHallowUnlocked === true
      ? clamp01(
          biomeBandWeight(
            camTx,
            state.world.hallowStartX,
            state.world.hallowEndX,
          ) *
            (1 - oceanWeight),
        )
      : 0;

  // The east ocean sits beyond `corruptionStartX`; suppress the corruption
  // tint there so the sea sky stays clean instead of turning purple.
  const finalCorruptionWeight = clamp01(corruptionWeight * (1 - oceanWeight));

  const t = wrap01(state.time.dayTime);

  // Night is full between 0.70 and 0.95, easing in at dusk and out at dawn.
  const nightIn = smoothstep((t - NIGHT_START) / (NIGHT_FULL - NIGHT_START));
  const nightOut = smoothstep((t - DAWN_START) / (1 - DAWN_START));
  const nightFactor = clamp01(nightIn * (1 - nightOut));

  // Warm light peaks at dusk (0.6) and again just before the day wraps.
  const duskDistance = Math.abs(t - NIGHT_START);
  const duskPeak = smoothstep(1 - duskDistance / DUSK_HALF_WIDTH);
  const dawnPeak = smoothstep((t - DAWN_WARM_START) / (1 - DAWN_WARM_START));
  const duskFactor = clamp01(Math.max(duskPeak, dawnPeak));

  return {
    surfaceVisibility: clamp01(surfaceVisibility),
    corruptionWeight: finalCorruptionWeight,
    dungeonWeight: clamp01(dungeonWeight),
    underworldWeight: clamp01(underworldWeight),
    snowWeight,
    desertWeight,
    jungleWeight,
    oceanWeight,
    hallowWeight,
    duskFactor,
    nightFactor,
  };
}

/** True for the v2.9.0 deep-cave biome variants. */
export function isUndergroundBiome(biome: BiomeId): boolean {
  return (
    biome === 'underground_desert' ||
    biome === 'underground_snow' ||
    biome === 'underground_jungle' ||
    biome === 'underground_corruption' ||
    biome === 'underground_hallow' ||
    biome === 'jungle_temple' ||
    biome === 'aether'
  );
}

/**
 * Classifies a tile with the same precedence the renderer uses for weather,
 * ambience and biome labels. Bounds are optional so legacy worlds still work.
 */
export function getBiomeAtTile(
  world: WorldData,
  tx: number,
  ty: number,
): BiomeId {
  if (ty >= (world.underworldStartY ?? UNDERWORLD_START_Y) - 4) {
    return 'underworld';
  }
  if (
    world.dungeonEntranceX !== undefined &&
    Math.abs(tx - world.dungeonEntranceX) <= 20 &&
    ty >= (world.dungeonEntranceY ?? 52) - 10
  ) {
    return 'dungeon';
  }

  // v2.17.0 deep landmarks: the Lihzahrd temple sits inside the underground
  // jungle while the Aether shimmer lake hides beneath the eastern beach, so
  // both are classified before the generic ocean / band fallbacks.
  if (isPointInJungleTemple(world, tx, ty)) {
    return 'jungle_temple';
  }
  if (isPointInAetherShimmer(world, tx, ty)) {
    return 'aether';
  }

  const clampedTx = Math.max(
    0,
    Math.min(world.surfaceHeights.length - 1, Math.floor(tx)),
  );
  const surfaceY =
    world.surfaceHeights.length > 0
      ? (world.surfaceHeights[clampedTx] ?? world.height)
      : world.height;
  const isUnderground = ty >= surfaceY + 18;

  // Oceans: the west and east world edges, shallower than the deep-cave bands.
  // Checked before corruption because the east ocean lies beyond its start.
  if (
    ((world.westOceanEndX !== undefined && tx <= world.westOceanEndX) ||
      (world.eastOceanStartX !== undefined &&
        tx >= world.eastOceanStartX)) &&
    ty < surfaceY + 55
  ) {
    return 'ocean';
  }

  // v2.22.0 Crimson worlds use the same eastern evil band and underground
  // stripe as corruption, but classify it as the blood-red `crimson` biome.
  if (world.evilType === 'crimson') {
    const tile = world.tiles[ty * world.width + tx] as TileType;
    const below =
      ty + 1 < world.height
        ? (world.tiles[(ty + 1) * world.width + tx] as TileType)
        : TileType.Air;
    const onCrimsonTile =
      tile === TileType.CrimsonGrass ||
      tile === TileType.Crimstone ||
      tile === TileType.CrimtaneOre ||
      below === TileType.CrimsonGrass ||
      below === TileType.Crimstone ||
      below === TileType.CrimtaneOre;
    if (
      onCrimsonTile ||
      (world.corruptionStartX !== undefined && tx >= world.corruptionStartX)
    ) {
      return 'crimson';
    }
  }

  // Hardmode-only Underground Corruption: a diagonal V-stripe (or, as a
  // fallback, everything past the surface corruption start column).
  if (world.hardmodeCorruptionUnlocked === true && isUnderground) {
    const zone = world.undergroundCorruptionZone;
    if (zone && ty >= zone.minTy && ty <= zone.maxTy) {
      const centerX =
        zone.topTx +
        (zone.originTx - zone.topTx) *
          ((ty - zone.minTy) / Math.max(1, zone.maxTy - zone.minTy));
      if (Math.abs(tx - centerX) <= zone.halfWidth) {
        return 'underground_corruption';
      }
    }
    if (world.corruptionStartX !== undefined && tx >= world.corruptionStartX) {
      return 'underground_corruption';
    }
  }

  // Surface Corruption: also the pre-Hardmode underground classification.
  if (world.corruptionStartX !== undefined && tx >= world.corruptionStartX) {
    return 'corruption';
  }

  // Hardmode Hallow: the pearlstone V-stripe lives on the western half, so it
  // never overlaps the eastern Corruption bands checked just above.
  if (world.hardmodeHallowUnlocked === true) {
    if (isPointInUndergroundHallowZone(world, tx, ty)) {
      return 'underground_hallow';
    }
    if (isPointInHallowZone(world, tx, ty)) {
      return 'hallow';
    }
  }
  if (
    world.snowStartX !== undefined &&
    world.snowEndX !== undefined &&
    tx >= world.snowStartX &&
    tx <= world.snowEndX
  ) {
    return isUnderground ? 'underground_snow' : 'snow';
  }
  if (
    world.desertStartX !== undefined &&
    world.desertEndX !== undefined &&
    tx >= world.desertStartX &&
    tx <= world.desertEndX
  ) {
    return isUnderground ? 'underground_desert' : 'desert';
  }
  if (
    world.jungleStartX !== undefined &&
    world.jungleEndX !== undefined &&
    tx >= world.jungleStartX &&
    tx <= world.jungleEndX
  ) {
    return isUnderground ? 'underground_jungle' : 'jungle';
  }
  return 'forest';
}

const BIOME_LABELS: Record<BiomeId, string> = {
  forest: '森林',
  snow: '雪原',
  desert: '沙漠',
  jungle: '丛林',
  corruption: '腐化',
  dungeon: '地牢',
  underworld: '地狱',
  underground_desert: '地下沙漠',
  underground_snow: '地下雪原',
  underground_jungle: '地下丛林',
  underground_corruption: '地下腐化',
  ocean: '海洋',
  hallow: '神圣之地',
  underground_hallow: '地下神圣',
  jungle_temple: '丛林蜥蜴神庙',
  aether: '以太微光',
  crimson: '猩红之地',
};

/** Localised display name for HUD / weather banners. */
export function getBiomeLabel(biome: BiomeId): string {
  return BIOME_LABELS[biome];
}

/**
 * Wraps a parallax scroll distance into `[0, period)`.
 * The double modulo keeps negative camera coordinates positive so tiled
 * layers seam perfectly no matter how large the world coordinate becomes.
 */
export function computeLayerOffset(
  cameraX: number,
  factor: number,
  period: number,
): number {
  if (
    !Number.isFinite(cameraX) ||
    !Number.isFinite(factor) ||
    !Number.isFinite(period) ||
    period <= 0
  ) {
    return 0;
  }
  const raw = cameraX * factor;
  return ((raw % period) + period) % period;
}
