import { CAVERN_START_Y, TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  WallType,
  type ChestData,
  type StructureBounds,
  type WorldData,
} from '../types';

/**
 * v2.21.0 living-ecology landmark generator.
 *
 * Every feature in this file uses its own deterministic PRNG stream. The
 * WorldGen `rng` is never touched, so adding these landmarks cannot shift any
 * pre-existing cave, ore, chest, pool, ocean or landmark layout.
 */
const ECOLOGY_SEED_SALT = 0x51a7e3c9;

const LIVING_TREE_HEIGHT = 22;
const LIVING_TREE_HALF_WIDTH = 2;
const LIVING_TREE_CHAMBER_WIDTH = 10;
const LIVING_TREE_CHAMBER_HEIGHT = 6;
const PYRAMID_BASE_HALF_WIDTH = 13;
const PYRAMID_HEIGHT = 13;
const SPIDER_CAVE_HALF_WIDTH = 8;
const SPIDER_CAVE_HALF_HEIGHT = 5;
const BOUND_NPC_WIDTH = 12;
const BOUND_NPC_HEIGHT = 28;

/** Tiles a generated landmark must never overwrite. */
const PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.LifeCrystal,
  TileType.DungeonBrick,
  TileType.LihzahrdBrick,
  TileType.TempleDoorLocked,
  TileType.TempleDoorOpen,
  TileType.LihzahrdAltar,
  TileType.ShimmerLiquid,
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.HiveBlock,
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
  TileType.CavePot,
  TileType.Torch,
  TileType.Campfire,
  TileType.Bed,
  TileType.Workbench,
]);

interface TileRect {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

type Rng = () => number;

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
    return TileType.Stone;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  if (inBounds(world, tx, ty)) {
    world.tiles[ty * world.width + tx] = tile;
  }
}

function isProtected(world: WorldData, tx: number, ty: number): boolean {
  return PROTECTED_TILES.has(tileAt(world, tx, ty));
}

function setProtectedTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): boolean {
  if (!inBounds(world, tx, ty) || isProtected(world, tx, ty)) {
    return false;
  }
  setTile(world, tx, ty, tile);
  return true;
}

function setWall(world: WorldData, tx: number, ty: number, wall: WallType): void {
  if (!inBounds(world, tx, ty) || !world.walls) {
    return;
  }
  const current = world.walls[ty * world.width + tx] as WallType;
  if (
    current === WallType.DungeonWall ||
    current === WallType.LihzahrdWall ||
    current === WallType.AetherWall
  ) {
    return;
  }
  world.walls[ty * world.width + tx] = wall;
}

function rectHasProtected(world: WorldData, rect: TileRect): boolean {
  for (let ty = rect.minTy; ty <= rect.maxTy; ty += 1) {
    for (let tx = rect.minTx; tx <= rect.maxTx; tx += 1) {
      if (isProtected(world, tx, ty)) {
        return true;
      }
    }
  }
  return false;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

function pushEcologyChest(
  world: WorldData,
  chestCandidates: ReadonlyArray<{ tx: number; ty: number }>,
  items: ChestData['items'],
): { tx: number; ty: number } | undefined {
  if (!world.ecologyChests) {
    world.ecologyChests = [];
  }
  for (const candidate of chestCandidates) {
    if (!inBounds(world, candidate.tx, candidate.ty)) {
      continue;
    }
    if (!setProtectedTile(world, candidate.tx, candidate.ty, TileType.ChestTile)) {
      continue;
    }
    world.ecologyChests.push({
      tx: candidate.tx,
      ty: candidate.ty,
      opened: false,
      items: items.map((item) => ({ ...item })),
    });
    return { tx: candidate.tx, ty: candidate.ty };
  }
  return undefined;
}

function findSafeForestColumn(
  world: WorldData,
  rng: Rng,
): number | undefined {
  const spawnTx = Math.floor(world.width * 0.35);
  const snowEnd = world.snowEndX ?? Math.floor(world.width * 0.29);
  const desertStart = world.desertStartX ?? Math.floor(world.width * 0.42);
  const ranges: Array<readonly [number, number]> = [
    [Math.max(10, snowEnd + 8), spawnTx - 34],
    [spawnTx + 34, Math.min(world.width - 12, desertStart - 10)],
  ];

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const range = ranges[Math.floor(rng() * ranges.length)];
    if (range[1] <= range[0]) {
      continue;
    }
    const centerTx =
      range[0] + Math.floor(rng() * (range[1] - range[0] + 1));
    if (Math.abs(centerTx - spawnTx) < 32) {
      continue;
    }
    const baseY = surfaceAt(world, centerTx);
    const trunkTop = baseY - LIVING_TREE_HEIGHT;
    const chamberMinTy = baseY + 15;
    const chamberMaxTy = chamberMinTy + LIVING_TREE_CHAMBER_HEIGHT - 1;
    if (trunkTop < 4 || chamberMaxTy >= world.height - 4) {
      continue;
    }
    const footprint: TileRect = {
      minTx: centerTx - 7,
      maxTx: centerTx + 7,
      minTy: trunkTop - 12,
      maxTy: chamberMaxTy + 1,
    };
    if (rectHasProtected(world, footprint)) {
      continue;
    }
    // Keep the giant tree out of fishing pools and ocean/beach water.
    if (rectHasTile(world, footprint, TileType.WaterTile)) {
      continue;
    }
    return centerTx;
  }
  return undefined;
}

function rectHasTile(world: WorldData, rect: TileRect, tile: TileType): boolean {
  for (let ty = rect.minTy; ty <= rect.maxTy; ty += 1) {
    for (let tx = rect.minTx; tx <= rect.maxTx; tx += 1) {
      if (tileAt(world, tx, ty) === tile) {
        return true;
      }
    }
  }
  return false;
}

function buildLivingTree(
  world: WorldData,
  centerTx: number,
  rng: Rng,
): StructureBounds | undefined {
  const baseY = surfaceAt(world, centerTx);
  const trunkTop = baseY - LIVING_TREE_HEIGHT;
  const chamberMinTy = baseY + 15;
  const chamberMaxTy = chamberMinTy + LIVING_TREE_CHAMBER_HEIGHT - 1;
  const chamberMinTx = centerTx - Math.floor(LIVING_TREE_CHAMBER_WIDTH / 2) + 1;
  const chamberMaxTx = chamberMinTx + LIVING_TREE_CHAMBER_WIDTH - 1;

  // Five-tile-wide living trunk, 22 tiles tall, rooted on the surface.
  for (let ty = trunkTop; ty <= baseY - 1; ty += 1) {
    for (let dx = -LIVING_TREE_HALF_WIDTH; dx <= LIVING_TREE_HALF_WIDTH; dx += 1) {
      setProtectedTile(world, centerTx + dx, ty, TileType.LivingWood);
    }
  }

  // One-tile-wide platform shaft from the canopy down into the vault.
  for (let ty = trunkTop + 2; ty <= chamberMinTy; ty += 1) {
    setProtectedTile(world, centerTx, ty, TileType.Platform);
  }
  for (let dx = -2; dx <= 2; dx += 1) {
    setProtectedTile(world, centerTx + dx, baseY, TileType.LivingWood);
  }

  // Wood-walled 10x6 treasure chamber below the surface.
  for (let ty = chamberMinTy - 1; ty <= chamberMaxTy + 1; ty += 1) {
    for (let tx = chamberMinTx - 1; tx <= chamberMaxTx + 1; tx += 1) {
      setWall(world, tx, ty, WallType.WoodWall);
    }
  }
  for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
    for (let tx = chamberMinTx; tx <= chamberMaxTx; tx += 1) {
      if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.Air);
      }
    }
  }
  // Solid chamber floor and walls.
  for (let tx = chamberMinTx - 1; tx <= chamberMaxTx + 1; tx += 1) {
    setProtectedTile(world, tx, chamberMinTy - 1, TileType.LivingWood);
    setProtectedTile(world, tx, chamberMaxTy + 1, TileType.LivingWood);
  }
  for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
    setProtectedTile(world, chamberMinTx - 1, ty, TileType.LivingWood);
    setProtectedTile(world, chamberMaxTx + 1, ty, TileType.LivingWood);
  }
  // Re-open the shaft / chamber connection and the vault interior.
  for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
    for (let tx = chamberMinTx; tx <= chamberMaxTx; tx += 1) {
      if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.Air);
      }
    }
  }
  for (let ty = trunkTop + 2; ty <= chamberMinTy; ty += 1) {
    if (!isProtected(world, centerTx, ty)) {
      setTile(world, centerTx, ty, TileType.Platform);
    }
  }
  setProtectedTile(world, centerTx + 2, chamberMinTy, TileType.Torch);

  const chest =
    pushEcologyChest(
      world,
      [
        { tx: centerTx, ty: chamberMaxTy - 1 },
        { tx: centerTx + 2, ty: chamberMaxTy - 1 },
        { tx: centerTx - 2, ty: chamberMaxTy - 1 },
      ],
      [
        { itemId: 'living_wood', count: 30 },
        { itemId: 'sunflower', count: 5 },
        { itemId: 'healing_potion', count: 2 },
      ],
    ) ?? { tx: centerTx, ty: chamberMaxTy - 1 };

  // Dense canopy anchored to real trunk columns so the orphan-leaf sweep
  // keeps every pixel. A tall central bough and two side boughs branch out.
  const canopyTop = trunkTop - 12;
  for (let ty = canopyTop; ty <= trunkTop - 1; ty += 1) {
    setProtectedTile(world, centerTx, ty, TileType.TreeTrunk);
  }
  const branchOffsets: Array<{ dx: number; top: number }> = [
    { dx: -5, top: trunkTop - 4 },
    { dx: 5, top: trunkTop - 4 },
  ];
  for (const branch of branchOffsets) {
    for (let ty = branch.top; ty <= trunkTop - 1; ty += 1) {
      setProtectedTile(world, centerTx + branch.dx, ty, TileType.TreeTrunk);
    }
  }
  const leafBlobs: Array<{ cx: number; cy: number; rx: number; ry: number }> = [
    { cx: centerTx, cy: canopyTop + 1, rx: 5, ry: 4 },
    { cx: centerTx - 5, cy: trunkTop - 4, rx: 3, ry: 3 },
    { cx: centerTx + 5, cy: trunkTop - 4, rx: 3, ry: 3 },
  ];
  for (const blob of leafBlobs) {
    for (let dy = -blob.ry; dy <= blob.ry; dy += 1) {
      for (let dx = -blob.rx; dx <= blob.rx; dx += 1) {
        if ((dx * dx) / (blob.rx * blob.rx) + (dy * dy) / (blob.ry * blob.ry) > 1) {
          continue;
        }
        if (rng() < 0.08) {
          continue;
        }
        const tx = blob.cx + dx;
        const ty = blob.cy + dy;
        const current = tileAt(world, tx, ty);
        if (current === TileType.Air || current === TileType.TreeLeaves) {
          setProtectedTile(world, tx, ty, TileType.TreeLeaves);
        }
      }
    }
  }

  return {
    minTx: centerTx - 9,
    maxTx: centerTx + 9,
    minTy: canopyTop,
    maxTy: chamberMaxTy,
    chestTx: chest.tx,
    chestTy: chest.ty,
  };
}

function buildPyramid(world: WorldData, rng: Rng): StructureBounds | undefined {
  if (world.width < PYRAMID_BASE_HALF_WIDTH * 2 + 6) {
    return undefined;
  }
  const configuredStart = world.desertStartX ?? Math.floor(world.width * 0.42);
  const configuredEnd = world.desertEndX ?? Math.floor(world.width * 0.53);
  const wideEnough =
    configuredEnd - configuredStart >= PYRAMID_BASE_HALF_WIDTH * 2 + 4;
  const desertStart = wideEnough ? configuredStart : 6;
  const desertEnd = wideEnough
    ? configuredEnd
    : world.width - 7;
  const spread = Math.max(0, Math.floor((desertEnd - desertStart) / 4));
  const centerBase = Math.floor((desertStart + desertEnd) / 2);

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const centerTx = clampInt(
      centerBase + Math.floor(rng() * (spread * 2 + 1)) - spread,
      desertStart + PYRAMID_BASE_HALF_WIDTH + 2,
      desertEnd - PYRAMID_BASE_HALF_WIDTH - 2,
    );
    const baseY = surfaceAt(world, centerTx);
    const pyramidTop = baseY - PYRAMID_HEIGHT + 1;
    const chamberMinTy = baseY + 5;
    const chamberMaxTy = chamberMinTy + 4;
    if (pyramidTop < 4 || chamberMaxTy >= world.height - 4) {
      continue;
    }
    const footprint: TileRect = {
      minTx: centerTx - PYRAMID_BASE_HALF_WIDTH - 1,
      maxTx: centerTx + PYRAMID_BASE_HALF_WIDTH + 1,
      minTy: pyramidTop - 1,
      maxTy: chamberMaxTy + 1,
    };
    if (rectHasProtected(world, footprint)) {
      continue;
    }
    if (rectHasTile(world, footprint, TileType.WaterTile)) {
      continue;
    }

    // Stepped sandstone pyramid, widest at the desert floor.
    for (let row = 0; row < PYRAMID_HEIGHT; row += 1) {
      const y = pyramidTop + row;
      const half = clampInt(
        1 + Math.floor((row / (PYRAMID_HEIGHT - 1)) * (PYRAMID_BASE_HALF_WIDTH - 1)),
        1,
        PYRAMID_BASE_HALF_WIDTH,
      );
      for (let dx = -half; dx <= half; dx += 1) {
        setProtectedTile(world, centerTx + dx, y, TileType.SandstoneBlock);
      }
    }
    // Three-wide diagonal corridor from the base entrance down to the vault.
    const corridorTop = baseY - 2;
    const chamberMinTx = centerTx - 4;
    const chamberMaxTx = centerTx + 4;
    for (let y = corridorTop; y <= chamberMinTy; y += 1) {
      const drift = Math.floor((y - corridorTop) / 2);
      const cx = clampInt(centerTx + drift, chamberMinTx + 1, chamberMaxTx - 1);
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!isProtected(world, cx + dx, y)) {
          setTile(world, cx + dx, y, TileType.Air);
        }
      }
      if (y > corridorTop) {
        setProtectedTile(world, cx - 2, y, TileType.SandstoneBlock);
        setProtectedTile(world, cx + 2, y, TileType.SandstoneBlock);
      }
    }

    // Underground treasure room.
    for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
      for (let tx = chamberMinTx; tx <= chamberMaxTx; tx += 1) {
        if (!isProtected(world, tx, ty)) {
          setTile(world, tx, ty, TileType.Air);
        }
      }
    }
    for (let tx = chamberMinTx - 1; tx <= chamberMaxTx + 1; tx += 1) {
      setProtectedTile(world, tx, chamberMaxTy + 1, TileType.SandstoneBlock);
    }
    for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
      setProtectedTile(world, chamberMinTx - 1, ty, TileType.SandstoneBlock);
      setProtectedTile(world, chamberMaxTx + 1, ty, TileType.SandstoneBlock);
    }
    // Re-carve after laying the shell so the corridor always opens into it.
    for (let ty = chamberMinTy; ty <= chamberMaxTy; ty += 1) {
      for (let tx = chamberMinTx; tx <= chamberMaxTx; tx += 1) {
        if (!isProtected(world, tx, ty)) {
          setTile(world, tx, ty, TileType.Air);
        }
      }
    }
    // The desert contract keeps every biome surface column sandy. Sloped
    // columns can cross the stepped footprint, so restore the exact surface
    // row of every covered column instead of building on it.
    for (let dx = -PYRAMID_BASE_HALF_WIDTH; dx <= PYRAMID_BASE_HALF_WIDTH; dx += 1) {
      const tx = centerTx + dx;
      setTile(world, tx, surfaceAt(world, tx), TileType.SandBlock);
    }
    const chest =
      pushEcologyChest(
        world,
        [
          { tx: centerTx, ty: chamberMaxTy - 1 },
          { tx: centerTx + 2, ty: chamberMaxTy - 1 },
          { tx: centerTx - 2, ty: chamberMaxTy - 1 },
        ],
        [
          { itemId: 'pharaoh_robe', count: 1 },
          { itemId: 'gold_ore', count: 12 },
          { itemId: 'healing_potion', count: 2 },
        ],
      ) ?? { tx: centerTx, ty: chamberMaxTy - 1 };

    return {
      minTx: centerTx - PYRAMID_BASE_HALF_WIDTH,
      maxTx: centerTx + PYRAMID_BASE_HALF_WIDTH,
      minTy: pyramidTop,
      maxTy: chamberMaxTy,
      chestTx: chest.tx,
      chestTy: chest.ty,
    };
  }
  return undefined;
}

function findSpiderCaveSpot(
  world: WorldData,
  rng: Rng,
  usedCenters: ReadonlyArray<{ tx: number; ty: number }>,
): { tx: number; ty: number } | undefined {
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const minY = Math.max(
    CAVERN_START_Y,
    Math.floor(world.height * 0.34),
    12,
  );
  const maxY = Math.min(world.height - 14, underworldStart - 12);
  if (maxY <= minY) {
    return undefined;
  }
  for (let attempt = 0; attempt < 260; attempt += 1) {
    const tx = 12 + Math.floor(rng() * Math.max(1, world.width - 24));
    const ty = minY + Math.floor(rng() * Math.max(1, maxY - minY + 1));
    if (
      usedCenters.some(
        (center) =>
          Math.abs(center.tx - tx) < 24 && Math.abs(center.ty - ty) < 18,
      )
    ) {
      continue;
    }
    const rect: TileRect = {
      minTx: tx - SPIDER_CAVE_HALF_WIDTH - 1,
      maxTx: tx + SPIDER_CAVE_HALF_WIDTH + 1,
      minTy: ty - SPIDER_CAVE_HALF_HEIGHT - 1,
      maxTy: ty + SPIDER_CAVE_HALF_HEIGHT + 2,
    };
    if (rectHasProtected(world, rect)) {
      continue;
    }
    return { tx, ty };
  }
  return undefined;
}

function buildSpiderCave(
  world: WorldData,
  center: { tx: number; ty: number },
  index: number,
  rng: Rng,
): StructureBounds {
  const { tx: centerTx, ty: centerTy } = center;
  for (let dy = -SPIDER_CAVE_HALF_HEIGHT; dy <= SPIDER_CAVE_HALF_HEIGHT; dy += 1) {
    const ratio = dy / SPIDER_CAVE_HALF_HEIGHT;
    const half = Math.floor(
      SPIDER_CAVE_HALF_WIDTH * Math.sqrt(Math.max(0, 1 - ratio * ratio)),
    );
    for (let dx = -half; dx <= half; dx += 1) {
      const tx = centerTx + dx;
      const ty = centerTy + dy;
      const current = tileAt(world, tx, ty);
      if (current === TileType.Air || current === TileType.Cobweb) {
        setProtectedTile(world, tx, ty, TileType.Cobweb);
      } else if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.Cobweb);
      }
    }
  }
  // A darker, web-free nesting hollow at the centre.
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > 4) {
        continue;
      }
      if (!isProtected(world, centerTx + dx, centerTy + dy)) {
        setTile(world, centerTx + dx, centerTy + dy, TileType.Air);
      }
    }
  }
  for (let dx = -SPIDER_CAVE_HALF_WIDTH; dx <= SPIDER_CAVE_HALF_WIDTH; dx += 1) {
    if (rng() < 0.45) {
      setProtectedTile(world, centerTx + dx, centerTy + 4, TileType.Cobweb);
    }
  }
  const chest =
    pushEcologyChest(
      world,
      [
        { tx: centerTx, ty: centerTy + 3 },
        { tx: centerTx + 3, ty: centerTy + 2 },
        { tx: centerTx - 3, ty: centerTy + 2 },
      ],
      [
        { itemId: 'cobweb', count: 25 },
        { itemId: index % 2 === 0 ? 'silk_cloak' : 'spider_armor', count: 1 },
        { itemId: 'healing_potion', count: 2 },
      ],
    ) ?? { tx: centerTx, ty: centerTy + 3 };
  return {
    minTx: centerTx - SPIDER_CAVE_HALF_WIDTH,
    maxTx: centerTx + SPIDER_CAVE_HALF_WIDTH,
    minTy: centerTy - SPIDER_CAVE_HALF_HEIGHT,
    maxTy: centerTy + SPIDER_CAVE_HALF_HEIGHT,
    chestTx: chest.tx,
    chestTy: chest.ty,
  };
}

function placeHoneyInCavity(
  world: WorldData,
  centerTx: number,
  surfaceTy: number,
): { tx: number; ty: number } | undefined {
  const halfWidth = 2;
  for (let dy = 0; dy < 4; dy += 1) {
    for (let dx = -halfWidth; dx <= halfWidth; dx += 1) {
      if (isProtected(world, centerTx + dx, surfaceTy + dy)) {
        return undefined;
      }
    }
  }
  // Three-deep honey pool with a clear air pocket above it.
  for (let dy = 0; dy < 3; dy += 1) {
    for (let dx = -halfWidth; dx <= halfWidth; dx += 1) {
      setTile(world, centerTx + dx, surfaceTy + 2 - dy, TileType.HoneyTile);
    }
  }
  for (let dy = 1; dy <= 3; dy += 1) {
    for (let dx = -halfWidth; dx <= halfWidth; dx += 1) {
      const ty = surfaceTy - dy;
      if (!isProtected(world, centerTx + dx, ty)) {
        setTile(world, centerTx + dx, ty, TileType.Air);
      }
    }
  }
  return { tx: centerTx, ty: surfaceTy + 1 };
}

function findHiveHoneyPool(
  world: WorldData,
  rng: Rng,
): { tx: number; ty: number } | undefined {
  const jungleStart = world.jungleStartX ?? Math.floor(world.width * 0.54);
  const jungleEnd = world.jungleEndX ?? Math.floor(world.width * 0.65);
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const minY = Math.max(CAVERN_START_Y, Math.floor(world.height * 0.34));
  const maxY = Math.min(world.height - 10, underworldStart - 10);
  if (maxY <= minY) {
    return undefined;
  }
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const tx = jungleStart + Math.floor(rng() * Math.max(1, jungleEnd - jungleStart + 1));
    const ty = minY + Math.floor(rng() * Math.max(1, maxY - minY + 1));
    if (tileAt(world, tx, ty) !== TileType.Air) {
      continue;
    }
    let nearHive = false;
    for (let dy = -3; dy <= 3 && !nearHive; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if (tileAt(world, tx + dx, ty + dy) === TileType.HiveBlock) {
          nearHive = true;
          break;
        }
      }
    }
    if (!nearHive) {
      continue;
    }
    // The cavity must have a solid floor directly beneath the pool.
    let floorFound = false;
    for (let dy = 1; dy <= 5; dy += 1) {
      const below = tileAt(world, tx, ty + dy);
      if (
        below === TileType.Stone ||
        below === TileType.MudBlock ||
        below === TileType.HiveBlock
      ) {
        floorFound = true;
        break;
      }
    }
    if (!floorFound) {
      continue;
    }
    const pool = placeHoneyInCavity(world, tx, ty);
    if (pool) {
      return pool;
    }
  }
  return undefined;
}

function buildFallbackHoneyPool(
  world: WorldData,
  rng: Rng,
): { tx: number; ty: number } {
  const jungleStart = world.jungleStartX ?? Math.floor(world.width * 0.54);
  const jungleEnd = world.jungleEndX ?? Math.floor(world.width * 0.65);
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const preferredY = clampInt(
    Math.max(CAVERN_START_Y + 40, Math.floor(world.height * 0.55)),
    8,
    Math.max(8, underworldStart - 20),
  );
  let centerTx = Math.floor((jungleStart + jungleEnd) / 2);
  let centerTy = preferredY;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    centerTx = jungleStart + Math.floor(rng() * Math.max(1, jungleEnd - jungleStart + 1));
    centerTy = clampInt(
      preferredY + Math.floor(rng() * 30) - 15,
      8,
      Math.max(8, underworldStart - 12),
    );
    const rect: TileRect = {
      minTx: centerTx - 5,
      maxTx: centerTx + 5,
      minTy: centerTy - 4,
      maxTy: centerTy + 4,
    };
    if (!rectHasProtected(world, rect)) {
      break;
    }
  }
  // Hive-block shell with a honey pool inset into the floor.
  for (let ty = centerTy - 4; ty <= centerTy + 4; ty += 1) {
    for (let tx = centerTx - 5; tx <= centerTx + 5; tx += 1) {
      const edge =
        tx === centerTx - 5 ||
        tx === centerTx + 5 ||
        ty === centerTy - 4 ||
        ty === centerTy + 4;
      if (edge) {
        setProtectedTile(world, tx, ty, TileType.HiveBlock);
      } else if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.Air);
      }
    }
  }
  for (let ty = centerTy + 1; ty <= centerTy + 3; ty += 1) {
    for (let tx = centerTx - 3; tx <= centerTx + 3; tx += 1) {
      if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.HoneyTile);
      }
    }
  }
  return { tx: centerTx, ty: centerTy + 2 };
}

function findBoundNpcSpot(
  world: WorldData,
  rng: Rng,
  usedCenters: ReadonlyArray<{ tx: number; ty: number }>,
): { tx: number; ty: number } | undefined {
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const minY = Math.max(CAVERN_START_Y, Math.floor(world.height * 0.32), 12);
  const maxY = Math.min(world.height - 10, underworldStart - 10);
  if (maxY <= minY) {
    return undefined;
  }
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const tx = 10 + Math.floor(rng() * Math.max(1, world.width - 20));
    const ty = minY + Math.floor(rng() * Math.max(1, maxY - minY + 1));
    if (
      usedCenters.some(
        (center) =>
          Math.abs(center.tx - tx) < 20 && Math.abs(center.ty - ty) < 14,
      )
    ) {
      continue;
    }
    const rect: TileRect = {
      minTx: tx - 3,
      maxTx: tx + 3,
      minTy: ty - 5,
      maxTy: ty + 1,
    };
    if (rectHasProtected(world, rect)) {
      continue;
    }
    return { tx, ty };
  }
  return undefined;
}

function buildBoundNpcRoom(
  world: WorldData,
  center: { tx: number; ty: number },
): { tx: number; ty: number } {
  const { tx: centerTx, ty: floorTy } = center;
  const minTx = centerTx - 2;
  const maxTx = centerTx + 2;
  const minTy = floorTy - 3;
  for (let ty = minTy - 1; ty <= floorTy + 1; ty += 1) {
    for (let tx = minTx - 1; tx <= maxTx + 1; tx += 1) {
      setWall(world, tx, ty, WallType.WoodWall);
    }
  }
  for (let ty = minTy; ty < floorTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!isProtected(world, tx, ty)) {
        setTile(world, tx, ty, TileType.Air);
      }
    }
  }
  // Solid floor and side walls keep the captive safe from cave mobs.
  for (let tx = minTx - 1; tx <= maxTx + 1; tx += 1) {
    setProtectedTile(world, tx, floorTy, TileType.Wood);
  }
  for (let ty = minTy; ty < floorTy; ty += 1) {
    setProtectedTile(world, minTx - 1, ty, TileType.Wood);
    setProtectedTile(world, maxTx + 1, ty, TileType.Wood);
  }
  setProtectedTile(world, centerTx, minTy, TileType.Torch);
  return {
    tx: centerTx * TILE_SIZE + (TILE_SIZE - BOUND_NPC_WIDTH) / 2,
    ty: floorTy * TILE_SIZE - BOUND_NPC_HEIGHT,
  };
}

/**
 * Adds the five v2.21.0 ecology landmarks. This function is safe to call after
 * every other world pass: it only writes into free terrain and never consumes
 * the shared WorldGen random stream.
 */
export function generateEcologyLandmarks(world: WorldData, seed: number): void {
  const rng = mulberry32(((seed ^ ECOLOGY_SEED_SALT) >>> 0) >>> 0);

  const livingTreeColumn = findSafeForestColumn(world, rng);
  if (livingTreeColumn !== undefined) {
    const bounds = buildLivingTree(world, livingTreeColumn, rng);
    if (bounds) {
      world.livingTreeBounds = bounds;
    }
  }

  const pyramid = buildPyramid(world, rng);
  if (pyramid) {
    world.pyramidBounds = pyramid;
  }

  const spiderCenters: Array<{ tx: number; ty: number }> = [];
  const spiderBounds: StructureBounds[] = [];
  for (let index = 0; index < 2; index += 1) {
    const spot = findSpiderCaveSpot(world, rng, spiderCenters);
    if (!spot) {
      break;
    }
    spiderCenters.push(spot);
    spiderBounds.push(buildSpiderCave(world, spot, index, rng));
  }
  if (spiderBounds.length > 0) {
    world.spiderCaveBounds = spiderBounds;
  }

  const hivePool = findHiveHoneyPool(world, rng);
  const honeyPool = hivePool ?? buildFallbackHoneyPool(world, rng);
  world.honeyPoolCenter = { ...honeyPool };

  const boundNpcs: NonNullable<WorldData['boundNpcs']> = [];
  const boundCenters: Array<{ tx: number; ty: number }> = [];
  const specs: ReadonlyArray<{
    kind: 'goblin_tinkerer' | 'mechanic';
    name: string;
  }> = [
    { kind: 'goblin_tinkerer', name: '被捆绑的哥布林工匠' },
    { kind: 'mechanic', name: '被捆绑的机械师' },
  ];
  for (let index = 0; index < specs.length; index += 1) {
    const spot = findBoundNpcSpot(world, rng, boundCenters);
    if (!spot) {
      continue;
    }
    boundCenters.push(spot);
    const position = buildBoundNpcRoom(world, spot);
    boundNpcs.push({
      id: index + 1,
      kind: specs[index].kind,
      name: specs[index].name,
      x: position.tx,
      y: position.ty,
      rescued: false,
    });
  }
  if (boundNpcs.length > 0) {
    world.boundNpcs = boundNpcs;
  }

  // The honey fallback deliberately runs after the spire and vaults; keep its
  // metadata coherent even if a previous world pass placed a chest nearby.
  if (!world.honeyPoolCenter) {
    world.honeyPoolCenter = { tx: Math.floor(world.width / 2), ty: CAVERN_START_Y };
  }
}
