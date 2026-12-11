import { TILE_DEFS } from '../constants';
import { TileType } from '../types';
import type { WorldData } from '../types';
import { getTile, inBounds, setTile } from './WorldGen';

/** v2.19.0 abandoned-mine rails use their own PRNG, never the WorldGen stream. */
const TRACK_SEED_SALT = 0x7a2b9c3d;
const LARGE_WORLD_TRACKS = 4;
const SMALL_WORLD_TRACKS = 1;
const MIN_TRACK_LENGTH = 45;
const MAX_TRACK_LENGTH = 88;
const CLEARANCE_ABOVE = 3;
const SUPPORT_INTERVAL = 8;
const TORCH_INTERVAL = 12;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.LifeCrystal,
  TileType.LihzahrdAltar,
  TileType.TempleDoorLocked,
  TileType.TempleDoorOpen,
  TileType.ShimmerLiquid,
  TileType.CavePot,
  TileType.Bed,
  TileType.Torch,
  TileType.Workbench,
  TileType.Campfire,
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
]);

interface ProtectedRect {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

function isInRect(rect: ProtectedRect, tx: number, ty: number): boolean {
  return (
    tx >= rect.minTx &&
    tx <= rect.maxTx &&
    ty >= rect.minTy &&
    ty <= rect.maxTy
  );
}

function protectedRects(world: WorldData): ProtectedRect[] {
  const rects: ProtectedRect[] = [];
  const oceanPad = 8;
  if (world.westOceanEndX !== undefined) {
    rects.push({
      minTx: 0,
      maxTx: world.westOceanEndX + oceanPad,
      minTy: 0,
      maxTy: world.height - 1,
    });
  }
  if (world.eastOceanStartX !== undefined) {
    rects.push({
      minTx: world.eastOceanStartX - oceanPad,
      maxTx: world.width - 1,
      minTy: 0,
      maxTy: world.height - 1,
    });
  }
  if (world.dungeonEntranceX !== undefined) {
    rects.push({
      minTx: world.dungeonEntranceX - 34,
      maxTx: world.dungeonEntranceX + 34,
      minTy: 0,
      maxTy: world.height - 1,
    });
  }
  if (world.templeData) {
    rects.push({
      minTx: world.templeData.minTx - 8,
      maxTx: world.templeData.maxTx + 8,
      minTy: world.templeData.minTy - 8,
      maxTy: world.templeData.maxTy + 8,
    });
  }
  if (world.shimmerData) {
    rects.push({
      minTx: world.shimmerData.minTx - 8,
      maxTx: world.shimmerData.maxTx + 8,
      minTy: world.shimmerData.minTy - 8,
      maxTy: world.shimmerData.maxTy + 8,
    });
  }
  if (world.mushroomZones) {
    for (const zone of world.mushroomZones) {
      rects.push({
        minTx: zone.minTx - 4,
        maxTx: zone.maxTx + 4,
        minTy: zone.minTy - 4,
        maxTy: zone.maxTy + 4,
      });
    }
  }
  if (world.caveCabins) {
    for (const cabin of world.caveCabins) {
      rects.push({
        minTx: cabin.minTx - 4,
        maxTx: cabin.maxTx + 4,
        minTy: cabin.minTy - 4,
        maxTy: cabin.maxTy + 4,
      });
    }
  }
  return rects;
}

function cellIsProtected(
  rects: readonly ProtectedRect[],
  tx: number,
  ty: number,
): boolean {
  for (const rect of rects) {
    if (isInRect(rect, tx, ty)) {
      return true;
    }
  }
  return false;
}

/**
 * A track cell and the 3-tile headroom above it must not disturb quest-critical
 * landmarks, chests, life crystals, altars or existing rails. One row below is
 * included so support pillars never cut through a treasure.
 */
function canBuildAt(
  world: WorldData,
  rects: readonly ProtectedRect[],
  tx: number,
  ty: number,
): boolean {
  for (let dy = -CLEARANCE_ABOVE; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!inBounds(world, nx, ny)) {
        return false;
      }
      if (cellIsProtected(rects, nx, ny)) {
        return false;
      }
      const tile = getTile(world, nx, ny);
      if (PROTECTED_TILES.has(tile)) {
        return false;
      }
      if (tile === TileType.LavaTile) {
        return false;
      }
    }
  }
  return true;
}

function hasExistingTrackNear(
  world: WorldData,
  tx: number,
  ty: number,
  radius: number,
): boolean {
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (
        inBounds(world, tx + dx, ty + dy) &&
        getTile(world, tx + dx, ty + dy) === TileType.MinecartTrack
      ) {
        return true;
      }
    }
  }
  return false;
}

function carveHeadroom(world: WorldData, tx: number, ty: number): void {
  for (let dy = 1; dy <= CLEARANCE_ABOVE; dy += 1) {
    if (inBounds(world, tx, ty - dy)) {
      setTile(world, tx, ty - dy, TileType.Air);
    }
  }
}

function buildSupport(world: WorldData, tx: number, ty: number): void {
  for (let offset = 1; offset <= 6; offset += 1) {
    const supportTy = ty + offset;
    if (!inBounds(world, tx, supportTy)) {
      return;
    }
    const tile = getTile(world, tx, supportTy);
    if (TILE_DEFS[tile].solid) {
      return;
    }
    if (
      tile === TileType.WaterTile ||
      tile === TileType.LavaTile ||
      tile === TileType.ShimmerLiquid ||
      PROTECTED_TILES.has(tile)
    ) {
      return;
    }
    setTile(world, tx, supportTy, TileType.Wood);
  }
}

/**
 * Carves 4 abandoned-mine rail lines (1 in small test worlds) through the
 * cavern layer. The generator is fully deterministic per seed, uses a private
 * PRNG and protects every pre-existing landmark, chest, crystal and altar.
 * Returns the total number of rail tiles placed.
 */
export function generateAbandonedMinecartTracks(
  world: WorldData,
  seed: number,
): number {
  const rng = mulberry32(((seed ^ TRACK_SEED_SALT) >>> 0) >>> 0);
  const rects = protectedRects(world);
  const underworldStartY = world.underworldStartY ?? world.height - 200;
  const safeMinX = Math.max(8, Math.floor(world.width * 0.01));
  const safeMaxX = Math.min(world.width - 9, Math.floor(world.width * 0.99));
  const trackCount = world.width >= 2000 ? LARGE_WORLD_TRACKS : SMALL_WORLD_TRACKS;
  const maxAvailable = Math.max(8, safeMaxX - safeMinX + 1);
  let placedTiles = 0;

  for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
    const desiredLength =
      MIN_TRACK_LENGTH +
      Math.floor(rng() * (MAX_TRACK_LENGTH - MIN_TRACK_LENGTH + 1));
    const length = Math.min(desiredLength, maxAvailable);
    let built = false;

    for (let attempt = 0; attempt < 220 && !built; attempt += 1) {
      const direction: 1 | -1 = rng() < 0.5 ? -1 : 1;
      const usableSpan = Math.max(1, maxAvailable - length);
      const startX =
        direction === 1
          ? safeMinX + Math.floor(rng() * (usableSpan + 1))
          : safeMinX + length - 1 + Math.floor(rng() * (usableSpan + 1));
      const surfaceY =
        world.surfaceHeights[Math.min(world.width - 1, startX)] ?? 220;
      const hardMaxY = world.height - 5;
      let trackMinY = Math.max(8, surfaceY + 45);
      let trackMaxY = Math.min(
        hardMaxY,
        Math.max(trackMinY + 4, underworldStartY - 35),
      );
      if (trackMinY >= trackMaxY || trackMinY >= hardMaxY) {
        // Tiny unit-test worlds may be shorter than surface + 45. Keep the
        // rail in the deepest available cave band instead of generating none.
        trackMinY = Math.min(
          hardMaxY,
          Math.max(8, Math.min(surfaceY + 8, world.height - 10)),
        );
        trackMaxY = Math.min(
          hardMaxY,
          Math.max(trackMinY + 1, underworldStartY - 5),
        );
        if (trackMaxY <= trackMinY) {
          trackMaxY = hardMaxY;
        }
      }
      if (trackMinY >= trackMaxY) {
        continue;
      }
      // Space the four large-world rails into separate depth bands so they
      // cannot shadow each other; small worlds use the whole available range.
      let bandMinY = trackMinY;
      let bandMaxY = trackMaxY;
      if (
        trackCount > 1 &&
        trackMaxY - trackMinY + 1 >= trackCount * 8
      ) {
        const bandHeight = Math.floor(
          (trackMaxY - trackMinY + 1) / trackCount,
        );
        bandMinY = trackMinY + bandHeight * trackIndex;
        bandMaxY =
          trackIndex === trackCount - 1
            ? trackMaxY
            : bandMinY + bandHeight - 1;
      }
      let ty =
        bandMinY + Math.floor(rng() * (bandMaxY - bandMinY + 1));
      ty = Math.min(bandMaxY, Math.max(bandMinY, ty));
      let tx = startX;
      let slopeDirection: 1 | -1 = rng() < 0.5 ? -1 : 1;
      let nextSlopeAt = 6 + Math.floor(rng() * 8);
      const path: Array<{ tx: number; ty: number }> = [];
      let valid = true;

      for (let step = 0; step < length; step += 1) {
        if (
          tx < safeMinX ||
          tx > safeMaxX ||
          ty < trackMinY ||
          ty > trackMaxY ||
          !canBuildAt(world, rects, tx, ty) ||
          hasExistingTrackNear(world, tx, ty, 1)
        ) {
          valid = false;
          break;
        }
        path.push({ tx, ty });
        tx += direction;
        if (step >= nextSlopeAt) {
          nextSlopeAt = step + 6 + Math.floor(rng() * 8);
          if (rng() < 0.55) {
            slopeDirection = rng() < 0.5 ? -1 : 1;
          }
          const nextTy = ty + slopeDirection;
          if (nextTy >= bandMinY && nextTy <= bandMaxY) {
            ty = nextTy;
          } else {
            slopeDirection = (slopeDirection * -1) as 1 | -1;
          }
        }
      }

      if (!valid || path.length < Math.min(24, length)) {
        continue;
      }

      for (let index = 0; index < path.length; index += 1) {
        const cell = path[index];
        carveHeadroom(world, cell.tx, cell.ty);
        setTile(world, cell.tx, cell.ty, TileType.MinecartTrack);
        placedTiles += 1;

        if ((index + 1) % SUPPORT_INTERVAL === 0) {
          const belowTy = cell.ty + 1;
          if (
            inBounds(world, cell.tx, belowTy) &&
            !TILE_DEFS[getTile(world, cell.tx, belowTy)].solid
          ) {
            buildSupport(world, cell.tx, cell.ty);
          }
        }

        if ((index + 1) % TORCH_INTERVAL === 0) {
          const torchTy = cell.ty - 2;
          if (
            inBounds(world, cell.tx, torchTy) &&
            getTile(world, cell.tx, torchTy) === TileType.Air
          ) {
            setTile(world, cell.tx, torchTy, TileType.Torch);
          }
        }
      }
      built = true;
    }
  }

  return placedTiles;
}
