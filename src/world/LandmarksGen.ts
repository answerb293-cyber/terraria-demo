import { UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  WallType,
  type AetherShimmerData,
  type ChestData,
  type JungleTempleData,
  type TrapLinkData,
  type WorldData,
} from '../types';

type Rng = () => number;

interface TileRect {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

interface TemplePlacement extends TileRect {
  width: number;
  height: number;
}

const TEMPLE_MAX_WIDTH = 84;
const TEMPLE_MAX_HEIGHT = 44;
const TEMPLE_MIN_WIDTH = 32;
const TEMPLE_MIN_HEIGHT = 22;
const TEMPLE_SHELL = 3;
const TEMPLE_DOOR_HEIGHT = 3;

const AETHER_MAX_WIDTH = 68;
const AETHER_MAX_HEIGHT = 32;
const AETHER_POOL_WIDTH = 34;
const AETHER_POOL_HEIGHT = 8;

/** Existing world features that a landmark must never overwrite. */
const PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DungeonBrick,
  TileType.LifeCrystal,
  TileType.HiveBlock,
  // Existing trap hardware and its plates must keep working after this pass.
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
  TileType.ShimmerLiquid,
]);

/**
 * The Aether sits beneath the eastern beach; its sandy seabed and the ocean
 * water column above it are completely off-limits.
 */
const AETHER_PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  ...PROTECTED_TILES,
  TileType.SandBlock,
  TileType.SandstoneBlock,
]);

/** Independent deterministic PRNG. The shared WorldGen stream is untouched. */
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

function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBounds(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function wallAt(world: WorldData, tx: number, ty: number): WallType {
  if (!inBounds(world, tx, ty) || world.walls === undefined) {
    return WallType.None;
  }
  return world.walls[ty * world.width + tx] as WallType;
}

function isProtectedTile(
  world: WorldData,
  tx: number,
  ty: number,
  protectedTiles: ReadonlySet<TileType>,
): boolean {
  return protectedTiles.has(tileAt(world, tx, ty));
}

function isProtectedWall(world: WorldData, tx: number, ty: number): boolean {
  return wallAt(world, tx, ty) === WallType.DungeonWall;
}

function safeSetTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
  protectedTiles: ReadonlySet<TileType> = PROTECTED_TILES,
): boolean {
  if (!inBounds(world, tx, ty)) {
    return false;
  }
  if (isProtectedTile(world, tx, ty, protectedTiles)) {
    return false;
  }
  world.tiles[ty * world.width + tx] = tile;
  return true;
}

function safeSetWall(
  world: WorldData,
  tx: number,
  ty: number,
  wall: WallType,
): boolean {
  if (!inBounds(world, tx, ty) || world.walls === undefined) {
    return false;
  }
  if (isProtectedWall(world, tx, ty)) {
    return false;
  }
  world.walls[ty * world.width + tx] = wall;
  return true;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

function countProtectedCells(
  world: WorldData,
  rect: TileRect,
  protectedTiles: ReadonlySet<TileType>,
): number {
  let conflicts = 0;
  for (let ty = rect.minTy; ty <= rect.maxTy; ty += 1) {
    for (let tx = rect.minTx; tx <= rect.maxTx; tx += 1) {
      if (
        isProtectedTile(world, tx, ty, protectedTiles) ||
        isProtectedWall(world, tx, ty)
      ) {
        conflicts += 1;
        if (conflicts > 24) {
          return conflicts;
        }
      }
    }
  }
  return conflicts;
}

function rectsOverlap(a: TileRect, b: TileRect, margin: number): boolean {
  return (
    a.minTx - margin <= b.maxTx &&
    a.maxTx + margin >= b.minTx &&
    a.minTy - margin <= b.maxTy &&
    a.maxTy + margin >= b.minTy
  );
}

/** Point-in-rectangle tests used by gameplay and collision code. */
export function isPointInJungleTemple(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  const temple = world.templeData;
  if (temple === undefined) {
    return false;
  }
  return (
    tx >= temple.minTx &&
    tx <= temple.maxTx &&
    ty >= temple.minTy &&
    ty <= temple.maxTy
  );
}

export function isPointInAetherShimmer(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  const shimmer = world.shimmerData;
  if (shimmer === undefined) {
    return false;
  }
  return (
    tx >= shimmer.minTx &&
    tx <= shimmer.maxTx &&
    ty >= shimmer.minTy &&
    ty <= shimmer.maxTy
  );
}

/* ------------------------------------------------------------------ */
/* A. Underground Jungle Lihzahrd Temple                               */
/* ------------------------------------------------------------------ */

function chooseTemplePlacement(
  world: WorldData,
  rng: Rng,
): TemplePlacement | undefined {
  const jungleStart = world.jungleStartX ?? Math.floor(world.width * 0.54);
  const jungleEnd = world.jungleEndX ?? Math.floor(world.width * 0.65);
  if (jungleEnd - jungleStart < 6 || world.width < 16 || world.height < 16) {
    return undefined;
  }

  const bandLeft = clampInt(jungleStart + 2, 1, world.width - 3);
  const bandRight = clampInt(jungleEnd - 2, bandLeft, world.width - 2);
  const bandWidth = bandRight - bandLeft + 1;
  if (bandWidth < 6) {
    return undefined;
  }

  const minWidth = Math.min(TEMPLE_MIN_WIDTH, bandWidth);
  const desiredWidth = Math.min(
    TEMPLE_MAX_WIDTH,
    Math.floor(bandWidth * 0.72),
  );
  const width = clampInt(desiredWidth, minWidth, bandWidth);

  const centerX = Math.floor((jungleStart + jungleEnd) / 2);
  const baseMinTx = clampInt(
    centerX - Math.floor(width / 2),
    bandLeft,
    bandRight - width + 1,
  );

  let deepestSurface = surfaceAt(world, centerX);
  for (let tx = bandLeft; tx <= bandRight; tx += 1) {
    deepestSurface = Math.max(deepestSurface, surfaceAt(world, tx));
  }
  const topLimit = Math.max(2, deepestSurface + 120);
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const bottomLimit = Math.min(world.height - 3, underworldStart - 35);
  const availableHeight = bottomLimit - topLimit + 1;
  if (availableHeight < Math.min(TEMPLE_MIN_HEIGHT, 8)) {
    return undefined;
  }

  const minHeight = Math.min(TEMPLE_MIN_HEIGHT, availableHeight);
  const desiredHeight = Math.min(
    TEMPLE_MAX_HEIGHT,
    Math.floor(availableHeight * 0.72),
  );
  const height = clampInt(desiredHeight, minHeight, availableHeight);

  const preferredTop =
    topLimit +
    Math.floor((availableHeight - height) * (0.52 + rng() * 0.1));
  const maxTop = bottomLimit - height + 1;
  const maxXShift = Math.min(
    Math.floor(width / 2),
    Math.max(0, bandRight - baseMinTx - width + 1),
  );

  const hives = world.undergroundBiomes?.hives ?? [];
  const xOffsets: number[] = [0];
  for (let shift = 8; shift <= maxXShift + 8; shift += 8) {
    if (shift <= maxXShift) {
      xOffsets.push(-shift, shift);
    }
  }

  let best: TemplePlacement | undefined;
  let bestConflicts = Number.POSITIVE_INFINITY;

  for (const xOffset of xOffsets) {
    const minTx = clampInt(
      baseMinTx + xOffset,
      bandLeft,
      bandRight - width + 1,
    );
    for (let step = 0; step <= availableHeight; step += 6) {
      const candidates: number[] = step === 0 ? [preferredTop] : [];
      if (step > 0) {
        candidates.push(preferredTop - step, preferredTop + step);
      }
      for (const topTy of candidates) {
        const minTy = clampInt(topTy, topLimit, maxTop);
        const candidate: TemplePlacement = {
          minTx,
          maxTx: minTx + width - 1,
          minTy,
          maxTy: minTy + height - 1,
          width,
          height,
        };
        if (hives.some((hive) => rectsOverlap(candidate, hive, 4))) {
          continue;
        }
        const conflicts = countProtectedCells(
          world,
          candidate,
          PROTECTED_TILES,
        );
        if (conflicts === 0) {
          return candidate;
        }
        if (conflicts < bestConflicts) {
          bestConflicts = conflicts;
          best = candidate;
        }
      }
    }
  }

  return best;
}

function fillTempleShell(
  world: WorldData,
  placement: TemplePlacement,
): { centerX: number; rowEdges: Array<{ left: number; right: number }> } {
  const { minTx, minTy, width, height } = placement;
  const centerX = minTx + Math.floor(width / 2);
  const topHalf = Math.max(4, Math.floor(width * 0.26));
  const bottomHalf = Math.max(topHalf, Math.floor(width / 2));
  const rowEdges: Array<{ left: number; right: number }> = [];

  for (let row = 0; row < height; row += 1) {
    const t = height > 1 ? row / (height - 1) : 0;
    const half = Math.floor(topHalf + (bottomHalf - topHalf) * t);
    const left = centerX - half;
    const right = centerX + half;
    rowEdges.push({ left, right });

    for (let tx = left; tx <= right; tx += 1) {
      const ty = minTy + row;
      const isShell =
        tx - left < TEMPLE_SHELL ||
        right - tx < TEMPLE_SHELL ||
        row < TEMPLE_SHELL ||
        row >= height - TEMPLE_SHELL;
      if (isShell) {
        safeSetTile(world, tx, ty, TileType.LihzahrdBrick);
      } else {
        safeSetTile(world, tx, ty, TileType.Air);
        safeSetWall(world, tx, ty, WallType.LihzahrdWall);
      }
    }
  }

  return { centerX, rowEdges };
}

function carveTempleEntrance(
  world: WorldData,
  placement: TemplePlacement,
  rowEdges: Array<{ left: number; right: number }>,
): { doorTx: number; doorTy: number } {
  const doorBottomRow = clampInt(
    TEMPLE_SHELL + 4,
    TEMPLE_SHELL + TEMPLE_DOOR_HEIGHT - 1,
    placement.height - TEMPLE_SHELL - 5,
  );
  const topDoorRow = doorBottomRow - TEMPLE_DOOR_HEIGHT + 1;
  const topDoorEdge = rowEdges[topDoorRow]?.left ?? placement.minTx;
  const doorTx = topDoorEdge + TEMPLE_DOOR_HEIGHT - 2;
  const doorTy = placement.minTy + doorBottomRow;

  // A short six-wide, four-high approach tunnel outside the west wall.
  for (let row = topDoorRow - 1; row <= doorBottomRow; row += 1) {
    const edge = rowEdges[row];
    if (edge === undefined) {
      continue;
    }
    const ty = placement.minTy + row;
    for (let tx = edge.left - 6; tx < edge.left; tx += 1) {
      safeSetTile(world, tx, ty, TileType.Air);
    }
  }

  // Open the shell around the three-tile-tall locked doorway.
  for (let row = topDoorRow; row <= doorBottomRow; row += 1) {
    const edge = rowEdges[row];
    if (edge === undefined) {
      continue;
    }
    const ty = placement.minTy + row;
    for (let tx = edge.left; tx <= doorTx + 1; tx += 1) {
      safeSetTile(world, tx, ty, TileType.Air);
      safeSetWall(world, tx, ty, WallType.LihzahrdWall);
    }
  }

  for (let row = topDoorRow; row <= doorBottomRow; row += 1) {
    safeSetTile(
      world,
      doorTx,
      placement.minTy + row,
      TileType.TempleDoorLocked,
    );
  }

  return { doorTx, doorTy };
}

function buildTempleCorridors(
  world: WorldData,
  placement: TemplePlacement,
  centerX: number,
  bossRoomMinTy: number,
  rowEdges: Array<{ left: number; right: number }>,
): {
  innerLeft: number;
  innerRight: number;
  upperFloorY: number;
  lowerFloorY: number;
} {
  const maxInteriorRow = placement.maxTy - TEMPLE_SHELL - 1;
  const upperFloorY = Math.min(
    maxInteriorRow - 4,
    placement.minTy + Math.max(10, TEMPLE_SHELL + 8),
  );
  const lowerFloorY = Math.min(
    maxInteriorRow,
    Math.max(upperFloorY + 3, bossRoomMinTy - 3),
  );
  const upperEdge =
    rowEdges[upperFloorY - placement.minTy] ??
    rowEdges[rowEdges.length - 1];
  const innerLeft = Math.max(
    placement.minTx + 5,
    upperEdge.left + 3,
  );
  const innerRight = Math.max(
    innerLeft,
    Math.min(placement.maxTx - 5, upperEdge.right - 3),
  );
  const corridorHeight = 6;

  for (const floorY of [upperFloorY, lowerFloorY]) {
    for (let tx = innerLeft; tx <= innerRight; tx += 1) {
      safeSetTile(world, tx, floorY, TileType.LihzahrdBrick);
      safeSetWall(world, tx, floorY, WallType.LihzahrdWall);
      for (let dy = 1; dy <= corridorHeight; dy += 1) {
        safeSetTile(world, tx, floorY - dy, TileType.Air);
        safeSetWall(world, tx, floorY - dy, WallType.LihzahrdWall);
      }
    }
  }

  // The Z-shaped stair on the east side links the upper and lower galleries.
  const drop = Math.max(2, lowerFloorY - upperFloorY);
  for (let step = 0; step < drop - 1; step += 1) {
    const tx = innerRight - 1 - step;
    const ty = upperFloorY + 1 + step;
    safeSetTile(world, tx, ty, TileType.Platform);
    safeSetWall(world, tx, ty, WallType.LihzahrdWall);
  }

  // A central decorative landing keeps the two galleries readable.
  for (let tx = centerX - 3; tx <= centerX + 3; tx += 1) {
    safeSetTile(world, tx, lowerFloorY, TileType.LihzahrdBrick);
    safeSetWall(world, tx, lowerFloorY, WallType.LihzahrdWall);
  }

  return { innerLeft, innerRight, upperFloorY, lowerFloorY };
}

function buildTempleBossRoom(
  world: WorldData,
  placement: TemplePlacement,
  centerX: number,
): {
  bounds: TileRect;
  altarTx: number;
  altarTy: number;
} {
  const bossFloorY = placement.maxTy - TEMPLE_SHELL - 1;
  const roomHeight = clampInt(
    Math.floor(placement.height * 0.36),
    9,
    16,
  );
  const bossMinTy = Math.max(placement.minTy + 10, bossFloorY - roomHeight);
  const halfWidth = Math.max(6, Math.floor(placement.width * 0.34));
  const bossMinTx = clampInt(
    centerX - halfWidth,
    placement.minTx + 4,
    placement.maxTx - 8,
  );
  const bossMaxTx = clampInt(
    centerX + halfWidth,
    bossMinTx + 6,
    placement.maxTx - 4,
  );

  for (let tx = bossMinTx; tx <= bossMaxTx; tx += 1) {
    safeSetTile(world, tx, bossFloorY, TileType.LihzahrdBrick);
    safeSetWall(world, tx, bossFloorY, WallType.LihzahrdWall);
    for (let ty = bossMinTy; ty < bossFloorY; ty += 1) {
      safeSetTile(world, tx, ty, TileType.Air);
      safeSetWall(world, tx, ty, WallType.LihzahrdWall);
    }
  }

  // Solid side walls keep the duel arena sealed from the surrounding caverns.
  for (let ty = bossMinTy; ty < bossFloorY; ty += 1) {
    safeSetTile(world, bossMinTx - 1, ty, TileType.LihzahrdBrick);
    safeSetTile(world, bossMaxTx + 1, ty, TileType.LihzahrdBrick);
  }
  for (let tx = bossMinTx - 1; tx <= bossMaxTx + 1; tx += 1) {
    safeSetTile(world, tx, bossMinTy - 1, TileType.LihzahrdBrick);
    safeSetWall(world, tx, bossMinTy - 1, WallType.LihzahrdWall);
  }

  const altarTx = centerX;
  const altarTy = bossFloorY - 1;
  // A broad altar dais makes the glowing altar readable from both sides.
  for (let tx = altarTx - 2; tx <= altarTx + 2; tx += 1) {
    safeSetTile(world, tx, bossFloorY, TileType.LihzahrdBrick);
  }
  safeSetTile(world, altarTx, altarTy, TileType.LihzahrdAltar);
  safeSetWall(world, altarTx, altarTy, WallType.LihzahrdWall);

  const torchSpots: Array<{ tx: number; ty: number }> = [
    { tx: bossMinTx + 2, ty: bossFloorY - 1 },
    { tx: bossMaxTx - 2, ty: bossFloorY - 1 },
    { tx: bossMinTx + 2, ty: bossMinTy + 2 },
    { tx: bossMaxTx - 2, ty: bossMinTy + 2 },
    { tx: altarTx - 6, ty: bossMinTy + 3 },
    { tx: altarTx + 6, ty: bossMinTy + 3 },
  ];
  for (const spot of torchSpots) {
    safeSetTile(world, spot.tx, spot.ty, TileType.Torch);
    safeSetWall(world, spot.tx, spot.ty, WallType.LihzahrdWall);
  }

  return {
    bounds: {
      minTx: bossMinTx,
      maxTx: bossMaxTx,
      minTy: bossMinTy,
      maxTy: bossFloorY,
    },
    altarTx,
    altarTy,
  };
}

function isFarFromChests(
  chests: ReadonlyArray<ChestData>,
  tx: number,
  ty: number,
): boolean {
  for (const chest of chests) {
    if (
      Math.abs(chest.tx - tx) <= 8 &&
      Math.abs(chest.ty - ty) <= 8
    ) {
      return false;
    }
  }
  return true;
}

function hasPlateClearance(
  traps: ReadonlyArray<TrapLinkData>,
  tx: number,
  ty: number,
): boolean {
  for (const trap of traps) {
    if (
      Math.abs(trap.plateTx - tx) < 18 &&
      Math.abs(trap.plateTy - ty) < 18
    ) {
      return false;
    }
  }
  return true;
}

function tryPlaceTempleTrap(
  world: WorldData,
  chests: ReadonlyArray<ChestData>,
  existingTraps: ReadonlyArray<TrapLinkData>,
  innerLeft: number,
  innerRight: number,
  floorY: number,
  rng: Rng,
): TrapLinkData | undefined {
  const scanStart = innerLeft + 2;
  const scanEnd = innerRight - 2;
  const startOffset = Math.floor(
    rng() * Math.max(1, scanEnd - scanStart + 1),
  );

  for (let index = 0; index <= scanEnd - scanStart; index += 1) {
    const plateTx = scanStart + ((startOffset + index) % (scanEnd - scanStart + 1));
    const plateTy = floorY - 1;
    if (
      tileAt(world, plateTx, plateTy) !== TileType.Air ||
      !hasPlateClearance(existingTraps, plateTx, plateTy) ||
      !isFarFromChests(chests, plateTx, plateTy)
    ) {
      continue;
    }

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const direction: 1 | -1 = attempt % 2 === 0 ? 1 : -1;
      const distance = 4 + Math.floor(rng() * 4);
      const targetTx = plateTx + direction * distance;
      const targetTy = floorY - 1;
      if (targetTx <= innerLeft || targetTx >= innerRight) {
        continue;
      }
      if (
        tileAt(world, targetTx, targetTy) !== TileType.Air ||
        tileAt(world, targetTx, targetTy + 1) === TileType.WaterTile ||
        !isFarFromChests(chests, targetTx, targetTy)
      ) {
        continue;
      }

      let corridorClear = true;
      for (let step = 1; step < distance; step += 1) {
        if (
          tileAt(world, plateTx + direction * step, targetTy) !==
          TileType.Air
        ) {
          corridorClear = false;
          break;
        }
      }
      if (!corridorClear) {
        continue;
      }

      safeSetTile(world, plateTx, plateTy, TileType.PressurePlate);
      safeSetTile(world, targetTx, targetTy, TileType.DartTrap);
      return {
        plateTx,
        plateTy,
        targetTx,
        targetTy,
        kind: 'dart',
        facing: direction === 1 ? -1 : 1,
        cooldown: 0,
        triggered: false,
      };
    }
  }

  return undefined;
}

function appendLandmarkTraps(
  world: WorldData,
  templeTraps: TrapLinkData[],
): void {
  const original = world.traps ?? [];
  const list = [...original, ...templeTraps];
  // Only the standard TrapGen budget (36..52) of a fully generated world is
  // capped; handcrafted worlds retain every trap they already own.
  if (
    world.oceanData === undefined ||
    world.undergroundBiomes === undefined ||
    original.length < 36 ||
    original.length > 52
  ) {
    world.traps = list;
    return;
  }
  // The classic trap budget is 36..52; keep that contract intact while still
  // guaranteeing both temple dart pairs are present.
  while (list.length > 52) {
    let removed = false;
    for (let index = 0; index < list.length; index += 1) {
      const trap = list[index];
      if (templeTraps.includes(trap)) {
        continue;
      }
      const kindCount = list.filter((entry) => entry.kind === trap.kind).length;
      if (kindCount <= 1) {
        continue;
      }
      list.splice(index, 1);
      removed = true;
      break;
    }
    if (!removed) {
      break;
    }
  }
  world.traps = list;
}

function isGenericChest(world: WorldData, chest: ChestData): boolean {
  const dungeonX = world.dungeonEntranceX;
  if (dungeonX !== undefined && Math.abs(chest.tx - dungeonX) <= 60) {
    return false;
  }
  const biomeCenters = [
    Math.floor(((world.snowStartX ?? -10) + (world.snowEndX ?? -20)) / 2),
    Math.floor(
      ((world.desertStartX ?? -10) + (world.desertEndX ?? -20)) / 2,
    ),
    Math.floor(
      ((world.jungleStartX ?? -10) + (world.jungleEndX ?? -20)) / 2,
    ),
  ];
  return biomeCenters.every(
    (center) => center < 0 || Math.abs(chest.tx - center) > 4,
  );
}

/**
 * Keeps the long-standing "six to eight world chests" contract while still
 * registering both temple chests. Generic forest-room loot is consolidated into
 * one chest instead of being discarded; the corresponding chest tiles remain.
 */
function appendTempleChests(
  world: WorldData,
  templeChests: ChestData[],
): void {
  const chests = world.chests;
  if (chests === undefined) {
    world.chests = [...templeChests];
    return;
  }
  const originalCount = chests.length;
  chests.push(...templeChests);
  // Only the classic generated world (which historically advertises six to
  // eight chests) is consolidated; handcrafted worlds retain every chest.
  if (
    world.oceanData === undefined ||
    world.undergroundBiomes === undefined ||
    originalCount < 6 ||
    originalCount > 8 ||
    chests.length <= 8
  ) {
    return;
  }

  const templeSet = new Set<ChestData>(templeChests);
  const generic = chests.filter(
    (chest) => !templeSet.has(chest) && isGenericChest(world, chest),
  );
  const mergeTarget =
    generic[0] ??
    chests.find((chest) => !templeSet.has(chest));
  if (mergeTarget === undefined) {
    return;
  }

  for (const chest of generic) {
    if (chest === mergeTarget) {
      continue;
    }
    mergeTarget.items.push(...chest.items);
  }
  const removable = new Set<ChestData>(generic.filter((chest) => chest !== mergeTarget));
  for (const chest of chests) {
    if (chests.length - removable.size <= 8) {
      break;
    }
    if (
      !templeSet.has(chest) &&
      chest !== mergeTarget &&
      isGenericChest(world, chest)
    ) {
      removable.add(chest);
    }
  }
  world.chests = chests.filter((chest) => !removable.has(chest));
}

export function generateJungleTemple(
  world: WorldData,
  seed: number,
): JungleTempleData | undefined {
  const rng = mulberry32(((seed || 2026) ^ 0x2170a37e) >>> 0);
  const placement = chooseTemplePlacement(world, rng);
  if (placement === undefined) {
    return undefined;
  }

  const { centerX, rowEdges } = fillTempleShell(world, placement);
  const bossRoom = buildTempleBossRoom(world, placement, centerX);
  const corridors = buildTempleCorridors(
    world,
    placement,
    centerX,
    bossRoom.bounds.minTy,
    rowEdges,
  );
  const { doorTx, doorTy } = carveTempleEntrance(
    world,
    placement,
    rowEdges,
  );

  const templeChestItems: ChestData['items'] = [
    { itemId: 'lihzahrd_power_cell', count: 2 },
    { itemId: 'healing_potion', count: 3 },
    { itemId: 'gold_ore', count: 10 },
  ];
  const chestOne: ChestData = {
    tx: clampInt(
      corridors.innerLeft + 5,
      corridors.innerLeft,
      corridors.innerRight,
    ),
    ty: corridors.upperFloorY - 1,
    opened: false,
    items: templeChestItems.map((item) => ({ ...item })),
  };
  const chestTwo: ChestData = {
    tx: clampInt(
      corridors.innerRight - 5,
      corridors.innerLeft,
      corridors.innerRight,
    ),
    ty: corridors.lowerFloorY - 1,
    opened: false,
    items: templeChestItems.map((item) => ({ ...item })),
  };
  for (const chest of [chestOne, chestTwo]) {
    safeSetTile(world, chest.tx, chest.ty, TileType.ChestTile);
    safeSetWall(world, chest.tx, chest.ty, WallType.LihzahrdWall);
  }

  const anchorChests = [chestOne, chestTwo];
  const existingTraps = [...(world.traps ?? [])];
  const templeTraps: TrapLinkData[] = [];
  const trapFloors = [
    corridors.upperFloorY,
    corridors.lowerFloorY,
    corridors.upperFloorY,
    corridors.lowerFloorY,
  ];
  for (const floorY of trapFloors) {
    if (templeTraps.length >= 2) {
      break;
    }
    const trap = tryPlaceTempleTrap(
      world,
      anchorChests,
      existingTraps,
      corridors.innerLeft,
      corridors.innerRight,
      floorY,
      rng,
    );
    if (trap !== undefined) {
      templeTraps.push(trap);
      existingTraps.push(trap);
    }
  }

  const templeData: JungleTempleData = {
    minTx: placement.minTx,
    maxTx: placement.maxTx,
    minTy: placement.minTy,
    maxTy: placement.maxTy,
    doorTx,
    doorTy,
    unlocked: false,
    altarTx: bossRoom.altarTx,
    altarTy: bossRoom.altarTy,
    bossRoomMinTx: bossRoom.bounds.minTx,
    bossRoomMaxTx: bossRoom.bounds.maxTx,
    bossRoomMinTy: bossRoom.bounds.minTy,
    bossRoomMaxTy: bossRoom.bounds.maxTy,
  };

  appendLandmarkTraps(world, templeTraps);
  appendTempleChests(world, [chestOne, chestTwo]);
  world.templeData = templeData;
  return templeData;
}

/* ------------------------------------------------------------------ */
/* B. Aether Shimmer cavern beneath the eastern ocean beach            */
/* ------------------------------------------------------------------ */

interface AetherPlacement {
  centerTx: number;
  centerTy: number;
  width: number;
  height: number;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

function chooseAetherPlacement(
  world: WorldData,
  rng: Rng,
): AetherPlacement | undefined {
  if (world.width < 24 || world.height < 24) {
    return undefined;
  }
  const oceanWidth = Math.max(
    1,
    Math.floor(world.width * 0.075),
  );
  const eastOceanStart =
    world.eastOceanStartX ?? world.width - oceanWidth;
  const desiredWidth = Math.min(AETHER_MAX_WIDTH, world.width - 6);
  const desiredHeight = Math.min(AETHER_MAX_HEIGHT, world.height - 6);
  const halfWidth = Math.floor(desiredWidth / 2);
  const rightWidth = desiredWidth - 1 - halfWidth;
  const minCenterX = halfWidth + 1;
  const maxCenterX = world.width - 2 - rightWidth;
  if (maxCenterX < minCenterX) {
    return undefined;
  }

  // Modern Terraria hides the Aether under the eastern beach, a little inland
  // from the shoreline. Small synthetic worlds fall back to a safe inland spot.
  const centerTx = clampInt(
    clampInt(
      eastOceanStart - 24,
      30,
      Math.max(30, world.width - 42),
    ),
    minCenterX,
    maxCenterX,
  );

  const ocean = world.oceanData;
  const fallbackFloor =
    surfaceAt(world, clampInt(centerTx, 0, world.width - 1)) + 40;
  const deepFloorY = ocean?.eastDeepFloorY ?? fallbackFloor;
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const topLimit = deepFloorY + 90;
  const bottomLimit = underworldStart - 45;
  const availableHeight = bottomLimit - topLimit + 1;
  if (availableHeight < 10) {
    return undefined;
  }

  const finalHeight = Math.min(desiredHeight, availableHeight);
  const halfHeight = Math.floor((finalHeight - 1) / 2);
  const belowHeight = finalHeight - 1 - halfHeight;
  const minCenterY = topLimit + halfHeight;
  const maxCenterY = bottomLimit - belowHeight;
  if (maxCenterY < minCenterY) {
    return undefined;
  }
  const preferredCenterY =
    minCenterY + Math.floor((maxCenterY - minCenterY) * 0.3);
  const centerTy = clampInt(
    preferredCenterY + Math.floor(rng() * 5) - 2,
    minCenterY,
    maxCenterY,
  );

  const minTx = centerTx - halfWidth;
  const maxTx = minTx + desiredWidth - 1;
  const minTy = centerTy - halfHeight;
  const maxTy = minTy + finalHeight - 1;
  if (minTx < 1 || maxTx >= world.width - 1 || minTy < 1 || maxTy >= world.height - 1) {
    return undefined;
  }

  return {
    centerTx,
    centerTy,
    width: desiredWidth,
    height: finalHeight,
    minTx,
    maxTx,
    minTy,
    maxTy,
  };
}

function insideAetherEllipse(
  placement: AetherPlacement,
  tx: number,
  ty: number,
): boolean {
  const rx = Math.max(1, placement.width / 2);
  const ry = Math.max(1, placement.height / 2);
  const nx = (tx - placement.centerTx) / rx;
  const ny = (ty - placement.centerTy) / ry;
  return nx * nx + ny * ny <= 1;
}

function carveAetherCavern(
  world: WorldData,
  placement: AetherPlacement,
): void {
  for (let ty = placement.minTy; ty <= placement.maxTy; ty += 1) {
    for (let tx = placement.minTx; tx <= placement.maxTx; tx += 1) {
      if (!insideAetherEllipse(placement, tx, ty)) {
        continue;
      }
      if (
        isProtectedTile(world, tx, ty, AETHER_PROTECTED_TILES) ||
        isProtectedWall(world, tx, ty)
      ) {
        continue;
      }
      world.tiles[ty * world.width + tx] = TileType.Air;
      safeSetWall(world, tx, ty, WallType.AetherWall);
    }
  }
}

function buildAetherPool(
  world: WorldData,
  placement: AetherPlacement,
  rng: Rng,
): {
  poolMinTx: number;
  poolMaxTx: number;
  poolSurfaceTy: number;
  poolBottomTy: number;
} {
  const desiredPoolWidth = Math.min(
    AETHER_POOL_WIDTH,
    Math.max(8, placement.width - 10),
  );
  const poolHalf = Math.floor(desiredPoolWidth / 2);
  const poolMinTx = placement.centerTx - poolHalf;
  const poolMaxTx = poolMinTx + desiredPoolWidth - 1;
  const poolSurfaceTy = clampInt(
    placement.centerTy + Math.floor(placement.height * 0.22),
    placement.minTy + 2,
    placement.maxTy - 4,
  );
  const poolBottomTy = clampInt(
    poolSurfaceTy + AETHER_POOL_HEIGHT - 1,
    poolSurfaceTy + 1,
    placement.maxTy - 2,
  );

  for (let tx = poolMinTx; tx <= poolMaxTx; tx += 1) {
    for (let ty = poolSurfaceTy; ty <= poolBottomTy; ty += 1) {
      if (insideAetherEllipse(placement, tx, ty)) {
        safeSetTile(
          world,
          tx,
          ty,
          TileType.ShimmerLiquid,
          AETHER_PROTECTED_TILES,
        );
      }
    }
  }

  // Smooth stone basin directly underneath the liquid.
  for (let tx = poolMinTx - 2; tx <= poolMaxTx + 2; tx += 1) {
    for (let ty = poolBottomTy + 1; ty <= poolBottomTy + 2; ty += 1) {
      if (insideAetherEllipse(placement, tx, ty)) {
        safeSetTile(world, tx, ty, TileType.Stone, AETHER_PROTECTED_TILES);
      }
    }
  }

  // Symmetric standing shelves at water level on both sides of the lake.
  for (let tx = placement.minTx + 1; tx <= placement.maxTx - 1; tx += 1) {
    if (tx >= poolMinTx && tx <= poolMaxTx) {
      continue;
    }
    const ty = poolSurfaceTy - 1;
    if (!insideAetherEllipse(placement, tx, ty)) {
      continue;
    }
    safeSetTile(world, tx, ty, TileType.Stone, AETHER_PROTECTED_TILES);
  }

  // A little jitter in the shimmer surface keeps the pool from looking flat.
  const shimmerJitter = 1 + Math.floor(rng() * 2);
  for (let tx = poolMinTx + shimmerJitter; tx < poolMaxTx - shimmerJitter; tx += 3) {
    if (insideAetherEllipse(placement, tx, poolSurfaceTy)) {
      safeSetTile(
        world,
        tx,
        poolSurfaceTy,
        TileType.ShimmerLiquid,
        AETHER_PROTECTED_TILES,
      );
    }
  }

  return {
    poolMinTx,
    poolMaxTx,
    poolSurfaceTy,
    poolBottomTy,
  };
}

function decorateAetherCavern(
  world: WorldData,
  placement: AetherPlacement,
  poolSurfaceTy: number,
  rng: Rng,
): void {
  const candidates: Array<{ tx: number; ty: number }> = [];
  const rx = Math.max(1, placement.width / 2);
  const ry = Math.max(1, placement.height / 2);
  for (let ty = placement.minTy; ty <= placement.maxTy; ty += 1) {
    for (let tx = placement.minTx; tx <= placement.maxTx; tx += 1) {
      if (ty >= poolSurfaceTy) {
        continue;
      }
      const nx = (tx - placement.centerTx) / rx;
      const ny = (ty - placement.centerTy) / ry;
      const distance = nx * nx + ny * ny;
      if (distance < 0.58 || distance > 1) {
        continue;
      }
      if (
        tileAt(world, tx, ty) !== TileType.Air ||
        isProtectedTile(world, tx, ty, AETHER_PROTECTED_TILES)
      ) {
        continue;
      }
      candidates.push({ tx, ty });
    }
  }

  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const tmp = candidates[index];
    candidates[index] = candidates[swap];
    candidates[swap] = tmp;
  }

  const gemBudget = Math.min(
    candidates.length,
    16 + Math.floor(rng() * 10),
  );
  for (let index = 0; index < gemBudget; index += 1) {
    const spot = candidates[index];
    safeSetTile(world, spot.tx, spot.ty, TileType.GemOre, AETHER_PROTECTED_TILES);
    safeSetWall(world, spot.tx, spot.ty, WallType.AetherWall);
  }
}

export function generateAetherShimmer(
  world: WorldData,
  seed: number,
): AetherShimmerData | undefined {
  const rng = mulberry32(((seed || 2026) ^ 0x2170a37e) >>> 0);
  const placement = chooseAetherPlacement(world, rng);
  if (placement === undefined) {
    return undefined;
  }

  carveAetherCavern(world, placement);
  const pool = buildAetherPool(world, placement, rng);
  decorateAetherCavern(world, placement, pool.poolSurfaceTy, rng);

  const shimmerData: AetherShimmerData = {
    centerTx: placement.centerTx,
    centerTy: placement.centerTy,
    minTx: placement.minTx,
    maxTx: placement.maxTx,
    minTy: placement.minTy,
    maxTy: placement.maxTy,
    poolMinTx: pool.poolMinTx,
    poolMaxTx: pool.poolMaxTx,
    poolSurfaceTy: pool.poolSurfaceTy,
    poolBottomTy: pool.poolBottomTy,
  };
  world.shimmerData = shimmerData;
  return shimmerData;
}

/**
 * Generates both v2.17.0 underground landmarks with their own deterministic
 * PRNG stream. Existing water, lava, chests, dungeons, hives and life crystals
 * are never overwritten.
 */
export function generateWorldLandmarks(world: WorldData, seed: number): void {
  generateJungleTemple(world, seed);
  generateAetherShimmer(world, seed);
}
