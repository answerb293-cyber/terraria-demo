import { UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  WallType,
  type UndergroundHallowZone,
  type WorldData,
} from '../types';

type Rng = () => number;

/** Tiles the Hallow conversion pass must always preserve. */
const HALLOW_KEEP_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DungeonBrick,
  TileType.LifeCrystal,
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.MythrilOre,
  TileType.AdamantiteOre,
  TileType.GlowingMushroomGrass,
  TileType.GlowingMushroom,
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
]);

const GRASS_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Grass,
  TileType.JungleGrass,
  TileType.CorruptGrass,
]);

const PEARLSTONE_SOURCE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Stone,
  TileType.Dirt,
  TileType.IceBlock,
  TileType.SandstoneBlock,
  TileType.HardenedSandstone,
  TileType.MudBlock,
]);

/** Independent deterministic 32-bit PRNG so the shared world RNG is untouched. */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function inBoundsWorld(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBoundsWorld(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

function hasAirNeighbor(world: WorldData, tx: number, ty: number): boolean {
  return (
    tileAt(world, tx - 1, ty) === TileType.Air ||
    tileAt(world, tx + 1, ty) === TileType.Air ||
    tileAt(world, tx, ty - 1) === TileType.Air ||
    tileAt(world, tx, ty + 1) === TileType.Air
  );
}

function hasPearlstoneNeighbor(world: WorldData, tx: number, ty: number): boolean {
  return (
    tileAt(world, tx - 1, ty) === TileType.Pearlstone ||
    tileAt(world, tx + 1, ty) === TileType.Pearlstone ||
    tileAt(world, tx, ty - 1) === TileType.Pearlstone ||
    tileAt(world, tx, ty + 1) === TileType.Pearlstone
  );
}

interface ProtectionContext {
  chestShield: ReadonlySet<number>;
  cabinShield: ReadonlySet<number>;
}

/** Precomputes chest / cabin shields once so the conversion loops stay O(1). */
function buildProtectionContext(world: WorldData): ProtectionContext {
  const chestShield = new Set<number>();
  const shieldChestAt = (tx: number, ty: number): void => {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const x = tx + dx;
        const y = ty + dy;
        if (inBoundsWorld(world, x, y)) {
          chestShield.add(y * world.width + x);
        }
      }
    }
  };

  const chests = world.chests;
  if (chests !== undefined) {
    for (const chest of chests) {
      shieldChestAt(chest.tx, chest.ty);
    }
  }
  const storageChests = world.storageChests;
  if (storageChests !== undefined) {
    for (const chest of storageChests) {
      shieldChestAt(chest.tx, chest.ty);
    }
  }

  const cabinShield = new Set<number>();
  const cabins = world.caveCabins;
  if (cabins !== undefined) {
    for (const cabin of cabins) {
      for (let y = cabin.minTy; y <= cabin.maxTy; y += 1) {
        for (let x = cabin.minTx; x <= cabin.maxTx; x += 1) {
          if (inBoundsWorld(world, x, y)) {
            cabinShield.add(y * world.width + x);
          }
        }
      }
    }
  }

  return { chestShield, cabinShield };
}

function isProtectedCell(
  world: WorldData,
  tx: number,
  ty: number,
  ctx: ProtectionContext,
): boolean {
  if (!inBoundsWorld(world, tx, ty)) {
    return true;
  }
  const index = ty * world.width + tx;
  const tile = world.tiles[index] as TileType;
  if (HALLOW_KEEP_TILES.has(tile)) {
    return true;
  }
  if (world.walls?.[index] === WallType.DungeonWall) {
    return true;
  }
  return ctx.chestShield.has(index) || ctx.cabinShield.has(index);
}

function writeTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
  ctx: ProtectionContext,
): boolean {
  if (!inBoundsWorld(world, tx, ty)) {
    return false;
  }
  if (isProtectedCell(world, tx, ty, ctx)) {
    return false;
  }
  world.tiles[ty * world.width + tx] = tile;
  return true;
}

/**
 * Picks the surface Hallow range around the V-stripe top while keeping it clear
 * of the western ocean, the dungeon entrance and the spawn point.
 */
function computeSurfaceHallowRange(
  world: WorldData,
  topTx: number,
  halfWidth: number,
): { startX: number; endX: number } {
  let start = topTx - halfWidth;
  let end = topTx + halfWidth;
  const span = end - start;

  const blocked: { min: number; max: number }[] = [];
  if (world.westOceanEndX !== undefined) {
    // Leave at least four tiles of dry land to the right of the ocean edge.
    blocked.push({ min: 0, max: world.westOceanEndX + 3 });
  }
  if (world.dungeonEntranceX !== undefined) {
    blocked.push({
      min: world.dungeonEntranceX - 24,
      max: world.dungeonEntranceX + 24,
    });
  }
  const spawnX = Math.floor(world.width / 2);
  blocked.push({ min: spawnX - 20, max: spawnX + 20 });

  for (const range of blocked) {
    if (end < range.min || start > range.max) {
      continue;
    }
    if (range.max + 1 + span <= world.width - 3) {
      start = range.max + 1;
      end = start + span;
    } else if (range.min - 1 - span >= 2) {
      end = range.min - 1;
      start = end - span;
    }
  }

  return {
    startX: clampInt(start, 2, world.width - 3),
    endX: clampInt(end, 2, world.width - 3),
  };
}

/** True while the tile lies inside the awakened Hallow V-stripe. */
export function isPointInHallowZone(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (world.hardmodeHallowUnlocked !== true) {
    return false;
  }

  const zone = world.hallowZone;
  if (zone !== undefined && ty >= zone.minTy && ty <= zone.maxTy) {
    const denominator = Math.max(1, zone.maxTy - zone.minTy);
    const centerX =
      zone.topTx +
      (zone.originTx - zone.topTx) * ((ty - zone.minTy) / denominator);
    if (Math.abs(tx - centerX) <= zone.halfWidth) {
      return true;
    }
  }

  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  if (
    world.hallowStartX !== undefined &&
    world.hallowEndX !== undefined &&
    tx >= world.hallowStartX &&
    tx <= world.hallowEndX &&
    ty < underworldStartY - 4
  ) {
    return true;
  }

  return false;
}

/** True while the tile lies in the deep underground portion of the Hallow. */
export function isPointInUndergroundHallowZone(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (!isPointInHallowZone(world, tx, ty)) {
    return false;
  }

  const x = clampInt(tx, 0, world.width - 1);
  const surface = world.surfaceHeights[x] ?? 232;
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  return ty >= surface + 18 && ty < underworldStartY - 4;
}

/**
 * Awakens the Hallow after the Wall of Flesh falls. A diagonal V-stripe mirrors
 * the Underground Corruption, sweeping pearlstone through the deep rock while
 * sparing chests, dungeon masonry, cabins and other protected structures.
 */
export function unlockHardmodeHallow(world: WorldData): {
  convertedTiles: number;
  crystalShardsPlaced: number;
  pearlgrassPlaced: number;
  zone: UndergroundHallowZone;
} {
  const rng = mulberry32(((world.seed || 2026) ^ 0x7a110a5e) >>> 0);
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  const originTx = Math.floor(world.width * 0.44);
  const topTx = Math.floor(world.width * 0.28);
  const halfWidth =
    world.width >= 2000 ? 58 : Math.max(12, Math.floor(world.width * 0.04));
  const topSurface =
    world.surfaceHeights[clampInt(topTx, 0, world.width - 1)] ?? 232;
  const minTy = Math.max(8, topSurface - 6);
  const maxTy = Math.max(minTy + 12, underworldStartY - 8);

  const zone: UndergroundHallowZone = {
    originTx,
    topTx,
    minTy,
    maxTy,
    halfWidth,
  };

  const { startX: hallowStartX, endX: hallowEndX } = computeSurfaceHallowRange(
    world,
    topTx,
    halfWidth,
  );

  const ctx = buildProtectionContext(world);
  let convertedTiles = 0;
  let pearlgrassPlaced = 0;
  let crystalShardsPlaced = 0;

  const convertTile = (tx: number, ty: number): void => {
    if (!inBoundsWorld(world, tx, ty)) {
      return;
    }
    if (isProtectedCell(world, tx, ty, ctx)) {
      return;
    }

    const index = ty * world.width + tx;
    const tile = world.tiles[index] as TileType;
    const nearSurface = ty <= surfaceAt(world, tx) + 6;
    let nextTile: TileType | undefined;

    if (GRASS_TILES.has(tile)) {
      // Grass only turns into pearlgrass when it is exposed or near the surface.
      if (nearSurface || hasAirNeighbor(world, tx, ty)) {
        nextTile = TileType.Pearlgrass;
      }
    } else if (tile === TileType.SnowBlock) {
      nextTile = nearSurface ? TileType.Pearlgrass : TileType.Pearlstone;
    } else if (tile === TileType.SandBlock) {
      nextTile = TileType.Pearlsand;
    } else if (PEARLSTONE_SOURCE_TILES.has(tile)) {
      nextTile = TileType.Pearlstone;
    }

    if (nextTile === undefined) {
      return;
    }

    world.tiles[index] = nextTile;
    convertedTiles += 1;
    if (nextTile === TileType.Pearlgrass) {
      pearlgrassPlaced += 1;
    }
  };

  // Main diagonal V-stripe, walked row-major with a ragged organic edge.
  for (let y = minTy; y <= maxTy; y += 1) {
    if (y < 0 || y >= world.height) {
      continue;
    }
    const t = maxTy > minTy ? (y - minTy) / (maxTy - minTy) : 0;
    const centerX = topTx + (originTx - topTx) * t;
    const jitter = Math.floor(rng() * 9) - 4;
    const rowHalf = Math.max(4, halfWidth + jitter);
    const left = clampInt(Math.floor(centerX - rowHalf), 0, world.width - 1);
    const right = clampInt(Math.floor(centerX + rowHalf), 0, world.width - 1);
    for (let x = left; x <= right; x += 1) {
      convertTile(x, y);
    }
  }

  // Crystal shards sprout from air pockets bordering the fresh pearlstone.
  const crystalCandidates: number[] = [];
  for (let y = minTy; y <= maxTy; y += 1) {
    if (y < 0 || y >= world.height) {
      continue;
    }
    const t = maxTy > minTy ? (y - minTy) / (maxTy - minTy) : 0;
    const centerX = topTx + (originTx - topTx) * t;
    const left = clampInt(Math.floor(centerX - halfWidth), 0, world.width - 1);
    const right = clampInt(Math.floor(centerX + halfWidth), 0, world.width - 1);
    for (let x = left; x <= right; x += 1) {
      if (y < surfaceAt(world, x) + 18) {
        continue;
      }
      if (tileAt(world, x, y) !== TileType.Air) {
        continue;
      }
      if (!hasPearlstoneNeighbor(world, x, y)) {
        continue;
      }
      if (isProtectedCell(world, x, y, ctx)) {
        continue;
      }
      crystalCandidates.push(y * world.width + x);
    }
  }

  // Roughly one in twenty eligible air cells becomes a shard, then top up so
  // every Hallow always offers a harvestable crystal cluster.
  const minimumCrystals = 24;
  const remainingCandidates: number[] = [];
  for (const index of crystalCandidates) {
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    if (tileAt(world, x, y) !== TileType.Air) {
      continue;
    }
    if (rng() < 0.045) {
      if (writeTile(world, x, y, TileType.CrystalShardBlock, ctx)) {
        crystalShardsPlaced += 1;
      }
    } else {
      remainingCandidates.push(index);
    }
  }
  for (const index of remainingCandidates) {
    if (crystalShardsPlaced >= minimumCrystals) {
      break;
    }
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    if (tileAt(world, x, y) !== TileType.Air) {
      continue;
    }
    if (writeTile(world, x, y, TileType.CrystalShardBlock, ctx)) {
      crystalShardsPlaced += 1;
    }
  }

  world.hardmodeHallowUnlocked = true;
  world.hallowZone = zone;
  world.hallowStartX = hallowStartX;
  world.hallowEndX = hallowEndX;

  return {
    convertedTiles,
    crystalShardsPlaced,
    pearlgrassPlaced,
    zone,
  };
}
