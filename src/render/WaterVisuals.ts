import { TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  BiomeId,
  GameState,
  ItemId,
  PlayerState,
  ProjectileEntity,
} from '../types';
import { getBiomeAtTile } from './parallax';

/**
 * v1.7.0 — Authentic Terraria light-reactive biome water.
 *
 * The module is intentionally self-contained and allocation-light: the two
 * draw passes reuse module scratch objects for their per-tile colour maths so
 * the inner tile loops do not create intermediate arrays or appearance
 * records. The public `computeWaterTileAppearance` still returns a fresh
 * record, keeping it safe for tests and for callers that retain the result.
 */

export interface WaterColorAppearance {
  bodyFill: string;
  topBandFill: string;
  deepBandFill: string;
  causticAlpha: number;
  surfaceFoamFill: string;
  lightFactor: number;
}

export interface EntitySubmersionInfo {
  inWater: boolean;
  submersionRatio: number;
  waterSurfaceY: number | null;
  depthTiles: number;
  lightLevel: number;
  biome: BiomeId;
}

type RgbTriple = readonly [number, number, number];

interface BiomeWaterPalette {
  shallow: RgbTriple;
  deep: RgbTriple;
  foam: RgbTriple;
}

/** Authentic Terraria biome water RGB palettes (shallow / deep / foam). */
const WATER_PALETTES: Record<BiomeId, BiomeWaterPalette> = {
  forest: {
    shallow: [28, 148, 224],
    deep: [12, 68, 128],
    foam: [224, 244, 255],
  },
  snow: {
    shallow: [56, 189, 248],
    deep: [14, 82, 118],
    foam: [240, 249, 255],
  },
  desert: {
    shallow: [20, 184, 166],
    deep: [13, 92, 96],
    foam: [204, 251, 241],
  },
  jungle: {
    shallow: [16, 168, 128],
    deep: [6, 78, 59],
    foam: [209, 250, 229],
  },
  corruption: {
    shallow: [124, 58, 237],
    deep: [46, 16, 101],
    foam: [233, 213, 255],
  },
  crimson: {
    shallow: [220, 38, 38],
    deep: [76, 5, 25],
    foam: [254, 202, 202],
  },
  dungeon: {
    shallow: [51, 92, 138],
    deep: [15, 29, 54],
    foam: [203, 213, 225],
  },
  underworld: {
    shallow: [92, 54, 72],
    deep: [30, 14, 24],
    foam: [253, 186, 116],
  },
  underground_desert: {
    shallow: [186, 134, 62],
    deep: [92, 58, 22],
    foam: [253, 230, 138],
  },
  underground_snow: {
    shallow: [96, 205, 252],
    deep: [16, 74, 122],
    foam: [240, 249, 255],
  },
  underground_jungle: {
    shallow: [22, 163, 114],
    deep: [6, 68, 48],
    foam: [167, 243, 208],
  },
  underground_corruption: {
    shallow: [139, 92, 246],
    deep: [44, 14, 92],
    foam: [190, 242, 100],
  },
  ocean: {
    shallow: [14, 198, 218],
    deep: [6, 58, 128],
    foam: [236, 254, 255],
  },
  hallow: {
    shallow: [236, 72, 153],
    deep: [112, 26, 117],
    foam: [253, 242, 248],
  },
  underground_hallow: {
    shallow: [217, 70, 239],
    deep: [88, 28, 135],
    foam: [250, 232, 255],
  },
  jungle_temple: {
    shallow: [180, 118, 42],
    deep: [78, 42, 14],
    foam: [254, 240, 138],
  },
  aether: {
    shallow: [217, 70, 239],
    deep: [67, 20, 120],
    foam: [240, 249, 255],
  },
};

const PLAYER_LIGHT_RADIUS = 7.5;
const PROJECTILE_LIGHT_RADIUS = 5;

/** Quantized cache buckets for allocation-free per-tile draw appearances. */
const LIGHT_BUCKETS = 32;
const DEPTH_BUCKETS = 9;
const BIOME_INDEX: Record<BiomeId, number> = {
  forest: 0,
  snow: 1,
  desert: 2,
  jungle: 3,
  corruption: 4,
  dungeon: 5,
  underworld: 6,
  underground_desert: 7,
  underground_snow: 8,
  underground_jungle: 9,
  underground_corruption: 10,
  ocean: 11,
  hallow: 12,
  underground_hallow: 13,
  jungle_temple: 14,
  aether: 15,
  crimson: 16,
};

interface CachedWaterAppearance extends WaterColorAppearance {
  causticFill: string;
  foregroundFill: string;
}

const APPEARANCE_CACHE_SIZE =
  Object.keys(BIOME_INDEX).length * DEPTH_BUCKETS * 2 * LIGHT_BUCKETS;
const APPEARANCE_CACHE: Array<CachedWaterAppearance | null> =
  new Array<CachedWaterAppearance | null>(APPEARANCE_CACHE_SIZE).fill(null);

/** Item-id fragments that mark a held item as a luminous weapon/tool. */
const LUMINOUS_ITEM_FRAGMENTS: readonly string[] = [
  'solar',
  'vortex',
  'nebula',
  'phantasm',
  'zenith',
  'terra',
  'excalibur',
  'starfury',
  'molten',
  'demonite',
  'wand',
  'staff',
  'muramasa',
  'pylon',
  'crystal',
  'rainbow',
];

const WORK_APPEARANCE: WaterColorAppearance = {
  bodyFill: '',
  topBandFill: '',
  deepBandFill: '',
  causticAlpha: 0,
  surfaceFoamFill: '',
  lightFactor: 0,
};

const WORK_BODY_RGB = { r: 0, g: 0, b: 0 };

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${clamp01(a).toFixed(3)})`;
}

function mixChannel(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Reads a tile with bounds guarding. Water depth walks and entity checks use
 * this instead of trusting caller-provided coordinates.
 */
function tileAt(state: GameState, tx: number, ty: number): TileType | null {
  const { world } = state;
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return null;
  }
  const index = ty * world.width + tx;
  if (index < 0 || index >= world.tiles.length) {
    return null;
  }
  return world.tiles[index] as TileType;
}

function isHeldLuminousItem(itemId: ItemId | null): boolean {
  if (itemId === null) {
    return false;
  }
  if (itemId === 'torch') {
    return true;
  }
  for (let i = 0; i < LUMINOUS_ITEM_FRAGMENTS.length; i += 1) {
    if (itemId.includes(LUMINOUS_ITEM_FRAGMENTS[i])) {
      return true;
    }
  }
  return false;
}

function hasEquippedAccessory(
  player: PlayerState,
  accessory: ItemId,
): boolean {
  const accessories = player.accessories;
  if (!accessories) {
    return false;
  }
  for (let i = 0; i < accessories.length; i += 1) {
    if (accessories[i] === accessory) {
      return true;
    }
  }
  return false;
}

function heldItemId(player: PlayerState): ItemId | null {
  const slot = player.inventory[player.selectedSlot];
  return slot ? slot.itemId : null;
}

/** Player-held torch / luminous weapon / glowing armour proximity light. */
function playerLightStrength(player: PlayerState): number {
  let strength = 0;
  const itemId = heldItemId(player);
  if (itemId === 'torch') {
    strength = 1;
  } else if (isHeldLuminousItem(itemId)) {
    strength = 0.92;
  }
  if (
    player.equippedArmor === 'molten_armor' ||
    player.equippedArmor === 'hallowed_armor'
  ) {
    strength = Math.max(strength, 0.62);
  }
  if (hasEquippedAccessory(player, 'solar_wings')) {
    strength = Math.max(strength, 0.8);
  }
  if (
    hasEquippedAccessory(player, 'mining_helmet') ||
    itemId === 'gem_staff' ||
    itemId === 'gold_sword'
  ) {
    strength = Math.max(strength, 0.9);
  }
  return strength;
}

function lightContribution(
  sourceTx: number,
  sourceTy: number,
  tx: number,
  ty: number,
  radius: number,
  strength: number,
): number {
  const dx = tx - sourceTx;
  const dy = ty - sourceTy;
  const distanceSq = dx * dx + dy * dy;
  const radiusSq = radius * radius;
  if (distanceSq >= radiusSq) {
    return 0;
  }
  return strength * smoothstep(1 - Math.sqrt(distanceSq) / radius);
}

/**
 * World light blended with real-time proximity light from the player's held
 * torch / luminous blade / glowing armour, plus glowing projectiles.
 *
 * The screen blend `light + contrib * (1 - light)` means a torch can visibly
 * illuminate dark water without ever washing out a bright daylight pool.
 */
export function sampleCombinedTileLight(
  state: GameState,
  tx: number,
  ty: number,
): number {
  const { world } = state;
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return 0;
  }
  const index = ty * world.width + tx;
  const rawLight = world.light[index];
  const baseLight =
    typeof rawLight === 'number' && Number.isFinite(rawLight)
      ? clamp01(rawLight)
      : 0;

  let contribution = 0;
  const player = state.player;
  if (!player.dead) {
    const strength = playerLightStrength(player);
    if (strength > 0) {
      const playerTx = (player.x + player.width * 0.5) / TILE_SIZE;
      const playerTy = (player.y + player.height * 0.5) / TILE_SIZE;
      contribution = lightContribution(
        playerTx,
        playerTy,
        tx,
        ty,
        PLAYER_LIGHT_RADIUS,
        strength,
      );
    }
  }

  const projectiles: ProjectileEntity[] = state.projectiles;
  for (let i = 0; i < projectiles.length; i += 1) {
    const projectile = projectiles[i];
    if (projectile === undefined || projectile.life <= 0) {
      continue;
    }
    const projectileContribution = lightContribution(
      projectile.x / TILE_SIZE,
      projectile.y / TILE_SIZE,
      tx,
      ty,
      PROJECTILE_LIGHT_RADIUS,
      0.8,
    );
    if (projectileContribution > contribution) {
      contribution = projectileContribution;
    }
  }

  return clamp01(baseLight + contribution * (1 - baseLight));
}

/** Writes the depth/light-blended body RGB into the reusable scratch record. */
function blendBodyRgb(
  palette: BiomeWaterPalette,
  depthMix: number,
  lightFactor: number,
): void {
  WORK_BODY_RGB.r =
    mixChannel(palette.shallow[0], palette.deep[0], depthMix) * lightFactor;
  WORK_BODY_RGB.g =
    mixChannel(palette.shallow[1], palette.deep[1], depthMix) * lightFactor;
  WORK_BODY_RGB.b =
    mixChannel(palette.shallow[2], palette.deep[2], depthMix) * lightFactor;
}

/** Fills `target` without allocating a new appearance record. */
function fillWaterAppearance(
  target: WaterColorAppearance,
  biome: BiomeId,
  lightLevel: number,
  depthTiles: number,
  isSurface: boolean,
): void {
  const palette = WATER_PALETTES[biome] ?? WATER_PALETTES.forest;
  const clampedLight = clamp01(lightLevel);
  const depth = depthTiles > 0 ? depthTiles : 0;
  const depthMix = clamp01(depth / 7);
  const lightFactor = 0.14 + 0.86 * Math.pow(clampedLight, 0.85);

  blendBodyRgb(palette, depthMix, lightFactor);

  // Body: vivid biome water, smoothly deepening with depth and dimming with
  // ambient light. Alpha grows slightly with depth for a heavier deep layer.
  target.bodyFill = rgba(
    WORK_BODY_RGB.r,
    WORK_BODY_RGB.g,
    WORK_BODY_RGB.b,
    0.58 + depthMix * 0.16,
  );

  // Top band: a brighter shallow highlight mixed toward the foam colour.
  const topR =
    (palette.shallow[0] * 0.7 + palette.foam[0] * 0.3) *
    lightFactor *
    1.08;
  const topG =
    (palette.shallow[1] * 0.7 + palette.foam[1] * 0.3) *
    lightFactor *
    1.08;
  const topB =
    (palette.shallow[2] * 0.7 + palette.foam[2] * 0.3) *
    lightFactor *
    1.08;
  target.topBandFill = rgba(topR, topG, topB, 0.34 + depthMix * 0.1);

  // Deep band: the darker palette colour, shaded a little further down.
  target.deepBandFill = rgba(
    palette.deep[0] * lightFactor * 0.82,
    palette.deep[1] * lightFactor * 0.82,
    palette.deep[2] * lightFactor * 0.82,
    0.42 + depthMix * 0.12,
  );

  // Foam brightness and alpha both follow ambient/torch light so the surface
  // sparkles at noon and becomes a subtle dim silver at night.
  const foamBrightness = 0.36 + 0.64 * Math.pow(clampedLight, 0.72);
  const foamAlpha = 0.18 + 0.74 * Math.pow(clampedLight, 0.8);
  target.surfaceFoamFill = rgba(
    palette.foam[0] * foamBrightness,
    palette.foam[1] * foamBrightness,
    palette.foam[2] * foamBrightness,
    foamAlpha,
  );

  target.causticAlpha =
    isSurface || depth <= 4
      ? clamp01(
          (clampedLight - 0.18) *
            0.32 *
            (1 - depth * 0.18),
        )
      : 0;
  target.lightFactor = lightFactor;
}

/**
 * Authentic biome water appearance: shallow-to-deep RGB blend, light-scaled
 * body/top/deep bands, bright daylight foam, and shallow sunlit caustics.
 */
export function computeWaterTileAppearance(
  biome: BiomeId,
  lightLevel: number,
  depthTiles: number,
  isSurface: boolean,
): WaterColorAppearance {
  const appearance: WaterColorAppearance = {
    bodyFill: '',
    topBandFill: '',
    deepBandFill: '',
    causticAlpha: 0,
    surfaceFoamFill: '',
    lightFactor: 0,
  };
  fillWaterAppearance(
    appearance,
    biome,
    lightLevel,
    depthTiles,
    isSurface,
  );
  return appearance;
}

/**
 * Quantized lookup for the render passes. After the first encounter of a
 * biome/depth/light/surface combination every subsequent tile reuses the
 * strings and numbers without allocating during the frame loop.
 */
function cachedWaterAppearance(
  biome: BiomeId,
  lightLevel: number,
  depthTiles: number,
  isSurface: boolean,
): CachedWaterAppearance {
  const biomeIndex = BIOME_INDEX[biome] ?? 0;
  const depthIndex =
    depthTiles < 0 ? 0 : depthTiles > 8 ? 8 : Math.floor(depthTiles);
  const lightIndex = Math.round(
    clamp01(lightLevel) * (LIGHT_BUCKETS - 1),
  );
  const key =
    ((biomeIndex * DEPTH_BUCKETS + depthIndex) * 2 +
      (isSurface ? 1 : 0)) *
      LIGHT_BUCKETS +
    lightIndex;

  const cached = APPEARANCE_CACHE[key];
  if (cached !== null) {
    return cached;
  }

  fillWaterAppearance(
    WORK_APPEARANCE,
    biome,
    lightIndex / (LIGHT_BUCKETS - 1),
    depthIndex,
    isSurface,
  );

  const depthMix = clamp01(depthIndex / 7);
  const entry: CachedWaterAppearance = {
    bodyFill: WORK_APPEARANCE.bodyFill,
    topBandFill: WORK_APPEARANCE.topBandFill,
    deepBandFill: WORK_APPEARANCE.deepBandFill,
    causticAlpha: WORK_APPEARANCE.causticAlpha,
    surfaceFoamFill: WORK_APPEARANCE.surfaceFoamFill,
    lightFactor: WORK_APPEARANCE.lightFactor,
    causticFill: `rgba(214, 246, 255, ${WORK_APPEARANCE.causticAlpha.toFixed(3)})`,
    foregroundFill: rgba(
      WORK_BODY_RGB.r,
      WORK_BODY_RGB.g,
      WORK_BODY_RGB.b,
      0.26 + depthMix * 0.14,
    ),
  };
  APPEARANCE_CACHE[key] = entry;
  return entry;
}

/**
 * Exact entity immersion info. The water surface is the top edge of the
 * highest water tile overlapping the entity's footprint, so partially
 * submerged players, NPCs, enemies and drops all report a precise ratio.
 */
export function computeEntitySubmersion(
  state: GameState,
  x: number,
  y: number,
  width: number,
  height: number,
): EntitySubmersionInfo {
  const minTx = Math.floor(x / TILE_SIZE);
  const maxTx = Math.floor((x + width) / TILE_SIZE);
  const minTy = Math.floor(y / TILE_SIZE);
  const maxTy = Math.floor((y + height) / TILE_SIZE);

  let waterSurfaceY: number | null = null;
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tileAt(state, tx, ty) === TileType.WaterTile) {
        const surfaceY = ty * TILE_SIZE;
        if (waterSurfaceY === null || surfaceY < waterSurfaceY) {
          waterSurfaceY = surfaceY;
        }
      }
    }
  }

  const submergedPx =
    waterSurfaceY === null
      ? 0
      : Math.max(0, Math.min(height, y + height - waterSurfaceY));
  const submersionRatio = height > 0 ? submergedPx / height : 0;

  const centerTx = Math.floor((x + width * 0.5) / TILE_SIZE);
  const centerTy = Math.floor((y + height * 0.5) / TILE_SIZE);

  let depthTiles = 0;
  if (tileAt(state, centerTx, centerTy) === TileType.WaterTile) {
    depthTiles = 1;
    for (let step = 1; step < 16; step += 1) {
      if (tileAt(state, centerTx, centerTy - step) === TileType.WaterTile) {
        depthTiles += 1;
      } else {
        break;
      }
    }
  }

  const inWater = submersionRatio > 0.08;
  return {
    inWater,
    submersionRatio,
    waterSurfaceY,
    depthTiles,
    lightLevel: sampleCombinedTileLight(state, centerTx, centerTy),
    biome: getBiomeAtTile(state.world, centerTx, centerTy),
  };
}

/**
 * Backdrop pass: painted before entities. Every visible water tile gets its
 * biome/light body, surface and deep bands, plus animated caustic shimmer.
 */
export function drawLitWaterBackdrop(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const { world } = state;
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(world.width - 1, endTx);
  const minTy = Math.max(0, startTy);
  const maxTy = Math.min(world.height - 1, endTy);
  if (minTx > maxTx || minTy > maxTy) {
    return;
  }

  const tiles = world.tiles;
  const worldWidth = world.width;
  const waveTime = nowMs * 0.001;

  for (let tx = minTx; tx <= maxTx; tx += 1) {
    let depth = 0;
    // Seed the running depth from up to eight tiles above the viewport so a
    // camera that starts inside deep water does not misclassify the first row.
    for (let probe = 1; probe <= 8; probe += 1) {
      const probeTy = minTy - probe;
      if (probeTy < 0) {
        break;
      }
      if (tiles[probeTy * worldWidth + tx] === TileType.WaterTile) {
        depth += 1;
      } else {
        break;
      }
    }

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      const index = ty * worldWidth + tx;
      if (tiles[index] !== TileType.WaterTile) {
        depth = 0;
        continue;
      }

      depth += 1;
      const above =
        ty > 0 ? (tiles[(ty - 1) * worldWidth + tx] as TileType) : null;
      const isSurface = above === TileType.Air;

      const light = sampleCombinedTileLight(state, tx, ty);
      const biome = getBiomeAtTile(world, tx, ty);
      const appearance = cachedWaterAppearance(
        biome,
        light,
        depth,
        isSurface,
      );

      const screenX = tx * TILE_SIZE;
      const screenY = ty * TILE_SIZE;

      ctx.fillStyle = appearance.bodyFill;
      ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

      if (isSurface) {
        ctx.fillStyle = appearance.topBandFill;
        ctx.fillRect(screenX, screenY, TILE_SIZE, 4);
      }

      ctx.fillStyle = appearance.deepBandFill;
      ctx.fillRect(screenX, screenY + TILE_SIZE - 4, TILE_SIZE, 4);

      const causticAlpha = appearance.causticAlpha;
      if (causticAlpha > 0.02) {
        const phase = Math.sin(
          waveTime * 2.1 + tx * 0.9 + ty * 1.4,
        );
        const barY =
          screenY + 5 + Math.round((phase * 0.5 + 0.5) * 5);
        ctx.fillStyle = appearance.causticFill;
        ctx.fillRect(screenX + 2, barY, TILE_SIZE - 4, 1);

        const phase2 = Math.sin(
          waveTime * 2.1 + tx * 0.9 + ty * 1.4 + 2.3,
        );
        const barX =
          screenX + 3 + Math.round((phase2 * 0.5 + 0.5) * 6);
        ctx.fillRect(barX, screenY + 3, 2, 1);
      }
    }
  }
}

/**
 * Foreground pass: painted after entities. A translucent biome/light veil
 * covers submerged characters so they read as genuinely inside the water,
 * while surface tiles receive the animated meniscus crest and speculars.
 */
export function drawLitWaterForeground(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const { world } = state;
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(world.width - 1, endTx);
  const minTy = Math.max(0, startTy);
  const maxTy = Math.min(world.height - 1, endTy);
  if (minTx > maxTx || minTy > maxTy) {
    return;
  }

  const tiles = world.tiles;
  const worldWidth = world.width;
  const waveTime = nowMs * 0.001;
  const specularPhase = (nowMs * 0.03) % 1;

  for (let tx = minTx; tx <= maxTx; tx += 1) {
    let depth = 0;
    for (let probe = 1; probe <= 8; probe += 1) {
      const probeTy = minTy - probe;
      if (probeTy < 0) {
        break;
      }
      if (tiles[probeTy * worldWidth + tx] === TileType.WaterTile) {
        depth += 1;
      } else {
        break;
      }
    }

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      const index = ty * worldWidth + tx;
      if (tiles[index] !== TileType.WaterTile) {
        depth = 0;
        continue;
      }

      depth += 1;
      const above =
        ty > 0 ? (tiles[(ty - 1) * worldWidth + tx] as TileType) : null;
      const isSurface = above === TileType.Air;

      const light = sampleCombinedTileLight(state, tx, ty);
      const biome = getBiomeAtTile(world, tx, ty);
      const appearance = cachedWaterAppearance(
        biome,
        light,
        depth,
        isSurface,
      );

      const screenX = tx * TILE_SIZE;
      const screenY = ty * TILE_SIZE;

      ctx.fillStyle = appearance.foregroundFill;
      ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

      if (!isSurface) {
        continue;
      }

      // Crisp undulating Terraria meniscus crest.
      ctx.strokeStyle = appearance.surfaceFoamFill;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let px = 0; px <= TILE_SIZE; px += 2) {
        const phase = waveTime * 2.4 + (tx * TILE_SIZE + px) * 0.22;
        const waveY = screenY + 2.4 + Math.sin(phase) * 1.3;
        if (px === 0) {
          ctx.moveTo(screenX + px, waveY);
        } else {
          ctx.lineTo(screenX + px, waveY);
        }
      }
      ctx.stroke();

      // Drifting pixel speculars across the surface.
      const specularX =
        screenX + 1 + Math.floor(specularPhase * (TILE_SIZE - 4));
      ctx.fillStyle = appearance.surfaceFoamFill;
      ctx.fillRect(specularX, screenY + 1, 2, 1);

      const secondPhase = (specularPhase + 0.47 + tx * 0.11) % 1;
      const secondX =
        screenX + 1 + Math.floor(secondPhase * (TILE_SIZE - 4));
      ctx.fillRect(secondX, screenY + 4, 1, 1);
    }
  }
}

/**
 * Tight underwater tint over the entity's submerged portion, with a bright
 * water-line shimmer where it breaks the surface and drifting head bubbles
 * when the entity is mostly (>= 65%) submerged.
 */
export function drawEntityUnderwaterTint(
  ctx: CanvasRenderingContext2D,
  info: EntitySubmersionInfo,
  x: number,
  y: number,
  width: number,
  height: number,
  nowMs: number,
): void {
  if (!info.inWater || width <= 0 || height <= 0) {
    return;
  }

  const subTop =
    info.waterSurfaceY !== null
      ? Math.max(y, info.waterSurfaceY)
      : y;
  const submergedHeight = y + height - subTop;
  if (submergedHeight <= 0) {
    return;
  }

  const depthDarkness = clamp01(info.depthTiles / 8);
  const lightFactor = 0.14 + 0.86 * Math.pow(clamp01(info.lightLevel), 0.85);
  const darknessScale = 0.45 + 0.55 * (1 - clamp01(info.lightLevel));
  const veilAlpha = (0.22 + depthDarkness * 0.26) * darknessScale;

  ctx.fillStyle = `rgba(6, 28, 52, ${veilAlpha.toFixed(3)})`;
  ctx.fillRect(x, subTop, width, submergedHeight);

  // Only draw the break-line when the entity is genuinely crossing it.
  if (
    info.waterSurfaceY !== null &&
    subTop > y &&
    subTop < y + height
  ) {
    const waterLineAlpha = 0.55 * lightFactor;
    ctx.fillStyle = `rgba(224, 242, 254, ${waterLineAlpha.toFixed(3)})`;
    ctx.fillRect(x, subTop, width, 1);

    const shimmerPhase = (nowMs * 0.02 + x * 0.37) % 1;
    const shimmerX = x + Math.floor(shimmerPhase * Math.max(1, width - 3));
    ctx.fillRect(shimmerX, subTop, 2, 1);
  }

  if (info.submersionRatio >= 0.65) {
    const time = nowMs * 0.001;
    for (let i = 0; i < 2; i += 1) {
      const phase = (time * 0.4 + i * 0.53) % 1;
      const bubbleX =
        x +
        width * 0.5 +
        Math.sin(time * 2.4 + i * 2.1) * width * 0.28;
      const bubbleY = subTop + 4 + (1 - phase) * 9;
      const bubbleAlpha =
        (0.28 + 0.34 * Math.sin(phase * Math.PI)) * lightFactor;
      ctx.fillStyle = `rgba(224, 242, 254, ${bubbleAlpha.toFixed(3)})`;
      const bubbleSize = i === 0 ? 2 : 1;
      ctx.fillRect(
        bubbleX - bubbleSize * 0.5,
        bubbleY,
        bubbleSize,
        bubbleSize,
      );
    }
  }
}
