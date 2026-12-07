import { TILE_DEFS, WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { TileType, type ChestData, type ItemId, type WorldData } from '../types';

export const SPAWN_CENTER = Math.floor(WORLD_WIDTH * 0.35);
const SPAWN_FLAT_RADIUS = 5;
const SPAWN_FLAT_CORE = 6;
const SPAWN_BLEND_RADIUS = 18;
const MIN_SURFACE = 48;
const MAX_SURFACE = 66;
const CORRUPTION_START_X = Math.floor(WORLD_WIDTH * 0.66);

/** Deterministic 32-bit PRNG. */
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

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Smooth value noise along the X axis. */
function createNoise1D(rng: () => number, cellSize: number): (x: number) => number {
  const count = Math.ceil(WORLD_WIDTH / cellSize) + 2;
  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    values[i] = rng();
  }

  return (x: number): number => {
    const gx = x / cellSize;
    const i = Math.floor(gx);
    const f = smoothstep(gx - i);
    const a = values[i];
    const b = values[i + 1];
    return a + (b - a) * f;
  };
}

/** Smooth 2D value noise used for cave carving. */
function createNoise2D(
  rng: () => number,
  width: number,
  height: number,
  cellSize: number,
): (x: number, y: number) => number {
  const cols = Math.ceil(width / cellSize) + 2;
  const rows = Math.ceil(height / cellSize) + 2;
  const values = new Float32Array(cols * rows);
  for (let i = 0; i < values.length; i++) {
    values[i] = rng();
  }

  return (x: number, y: number): number => {
    const gx = x / cellSize;
    const gy = y / cellSize;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = smoothstep(gx - ix);
    const fy = smoothstep(gy - iy);

    const i00 = iy * cols + ix;
    const i10 = i00 + 1;
    const i01 = i00 + cols;
    const i11 = i01 + 1;

    const top = values[i00] + (values[i10] - values[i00]) * fx;
    const bottom = values[i01] + (values[i11] - values[i01]) * fx;
    return top + (bottom - top) * fy;
  };
}

export function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

export function getTile(world: WorldData, tx: number, ty: number): TileType {
  if (!inBounds(world, tx, ty)) {
    // Above the world is open sky; every other out-of-bounds direction is bedrock.
    return ty < 0 ? TileType.Air : TileType.Stone;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

export function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  if (!inBounds(world, tx, ty)) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

interface ChestSupply {
  itemId: ItemId;
  count: number;
}

const GUARANTEED_CHEST_ITEMS: ItemId[] = [
  'cloud_bottle',
  'hermes_boots',
  'regen_band',
  'magic_mirror',
];

const CHEST_SUPPLIES: ChestSupply[] = [
  { itemId: 'healing_potion', count: 2 },
  { itemId: 'arrow', count: 25 },
  { itemId: 'iron_ore', count: 8 },
  { itemId: 'demonite_ore', count: 6 },
];

export function generateWorld(seed: number = Date.now() >>> 0): WorldData {
  const actualSeed = seed >>> 0;
  const rng = mulberry32(actualSeed);
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  const chests: ChestData[] = [];
  const world: WorldData = {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: actualSeed,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights: new Int16Array(WORLD_WIDTH),
    corruptionStartX: CORRUPTION_START_X,
    chests,
  };

  const heights = new Int16Array(WORLD_WIDTH);
  const largeNoise = createNoise1D(rng, 64);
  const mediumNoise = createNoise1D(rng, 27);
  const smallNoise = createNoise1D(rng, 11);

  for (let x = 0; x < WORLD_WIDTH; x++) {
    const n = largeNoise(x) * 0.55 + mediumNoise(x) * 0.3 + smallNoise(x) * 0.15;
    heights[x] = Math.round(MIN_SURFACE + n * (MAX_SURFACE - MIN_SURFACE));
  }

  // Flatten the spawn plateau so the player always has a safe patch of ground.
  const rawSpawnHeight = heights[SPAWN_CENTER];
  const spawnHeight = Math.max(52, Math.min(60, rawSpawnHeight));
  for (let x = 0; x < WORLD_WIDTH; x++) {
    const distance = Math.abs(x - SPAWN_CENTER);
    if (distance <= SPAWN_FLAT_CORE) {
      heights[x] = spawnHeight;
    } else if (distance < SPAWN_BLEND_RADIUS) {
      const t = smoothstep((distance - SPAWN_FLAT_CORE) / (SPAWN_BLEND_RADIUS - SPAWN_FLAT_CORE));
      heights[x] = Math.round(spawnHeight + (heights[x] - spawnHeight) * t);
    }
    heights[x] = Math.max(MIN_SURFACE, Math.min(MAX_SURFACE, heights[x]));
    world.surfaceHeights[x] = heights[x];
  }

  // Grass / dirt / stone strata. The right-hand corruption uses corrupt grass and
  // transitions into a deep ebonstone mass instead of ordinary stone.
  for (let x = 0; x < WORLD_WIDTH; x++) {
    const surface = heights[x];
    const dirtDepth = 6 + Math.floor(rng() * 5); // 6..10
    const corrupt = x >= CORRUPTION_START_X;
    tiles[surface * WORLD_WIDTH + x] = corrupt ? TileType.CorruptGrass : TileType.Grass;

    const dirtEnd = Math.min(WORLD_HEIGHT - 1, surface + dirtDepth);
    for (let y = surface + 1; y <= dirtEnd; y++) {
      const transition = corrupt && y > surface + 3;
      tiles[y * WORLD_WIDTH + x] = transition ? TileType.Ebonstone : TileType.Dirt;
    }
    for (let y = dirtEnd + 1; y < WORLD_HEIGHT; y++) {
      tiles[y * WORLD_WIDTH + x] = corrupt ? TileType.Ebonstone : TileType.Stone;
    }
  }

  // Caves: two layers of 2D value noise. Keep a solid roof below the surface so
  // the spawn plateau is never opened up from underneath.
  const caveLarge = createNoise2D(rng, WORLD_WIDTH, WORLD_HEIGHT, 18);
  const caveSmall = createNoise2D(rng, WORLD_WIDTH, WORLD_HEIGHT, 8);
  for (let x = 0; x < WORLD_WIDTH; x++) {
    const caveStart = heights[x] + 6;
    for (let y = caveStart; y < WORLD_HEIGHT - 1; y++) {
      const n = caveLarge(x, y) * 0.64 + caveSmall(x, y) * 0.36;
      if (n > 0.615) {
        tiles[y * WORLD_WIDTH + x] = TileType.Air;
      }
    }
  }

  // Corruption fissures: 3..4 vertical cracks with a horizontal passage at the
  // bottom, all carved inside the corrupt region.
  const fissureCount = 3 + (rng() < 0.5 ? 1 : 0);
  for (let i = 0; i < fissureCount; i++) {
    const maxBaseX = WORLD_WIDTH - 14;
    const baseX =
      CORRUPTION_START_X +
      8 +
      Math.floor(rng() * Math.max(1, maxBaseX - CORRUPTION_START_X - 8));
    const crackWidth = 2 + Math.floor(rng() * 2);
    const depth = 24 + Math.floor(rng() * 19);
    const surface = heights[Math.min(WORLD_WIDTH - 1, Math.max(0, baseX))];
    const bottom = Math.min(WORLD_HEIGHT - 3, surface + depth);

    for (let x = baseX; x < baseX + crackWidth && x < WORLD_WIDTH; x++) {
      for (let y = surface; y <= bottom; y++) {
        setTile(world, x, y, TileType.Air);
      }
    }

    const channelWidth = 10 + Math.floor(rng() * 7);
    const channelStart = Math.max(
      CORRUPTION_START_X,
      Math.min(
        WORLD_WIDTH - channelWidth - 1,
        baseX + Math.floor(crackWidth / 2) - Math.floor(channelWidth / 2),
      ),
    );
    for (let x = channelStart; x < channelStart + channelWidth; x++) {
      setTile(world, x, bottom - 1, TileType.Air);
      setTile(world, x, bottom, TileType.Air);
    }
  }

  // Underground treasure rooms: 6..8 scattered chambers with a solid floor and
  // a chest resting in the middle of the bottom row. Their floors are protected
  // from later ore replacement.
  const protectedChestTiles = new Set<number>();
  const chestRoomCount = 6 + Math.floor(rng() * 3);
  const roomSpacing = Math.floor((WORLD_WIDTH - 80) / chestRoomCount);
  for (let i = 0; i < chestRoomCount; i++) {
    const jitter = Math.floor(rng() * 9) - 4;
    const roomX = Math.max(
      8,
      Math.min(
        WORLD_WIDTH - 10,
        36 + i * roomSpacing + Math.floor(roomSpacing / 2) + jitter,
      ),
    );
    const centerSurface = heights[roomX];
    const roomY = Math.max(
      12,
      Math.min(WORLD_HEIGHT - 7, centerSurface + 26 + Math.floor(rng() * 55)),
    );

    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 5; dx++) {
        setTile(world, roomX + dx, roomY + dy, TileType.Air);
      }
    }

    const floorTile =
      roomX >= CORRUPTION_START_X ? TileType.Ebonstone : TileType.Stone;
    for (let dx = 0; dx < 5; dx++) {
      setTile(world, roomX + dx, roomY + 3, floorTile);
      protectedChestTiles.add((roomY + 3) * WORLD_WIDTH + roomX + dx);
    }

    const chestX = roomX + 2;
    const chestY = roomY + 2;
    setTile(world, chestX, chestY, TileType.ChestTile);
    protectedChestTiles.add(chestY * WORLD_WIDTH + chestX);

    const items: ChestSupply[] = [];
    if (i < GUARANTEED_CHEST_ITEMS.length) {
      items.push({ itemId: GUARANTEED_CHEST_ITEMS[i], count: 1 });
    }
    const extraCount = 1 + Math.floor(rng() * 2);
    const usedSupply = new Set<ItemId>();
    let guard = 0;
    while (usedSupply.size < extraCount && guard < 12) {
      guard += 1;
      const supply = CHEST_SUPPLIES[Math.floor(rng() * CHEST_SUPPLIES.length)];
      if (usedSupply.has(supply.itemId)) {
        continue;
      }
      usedSupply.add(supply.itemId);
      items.push({ itemId: supply.itemId, count: supply.count });
    }

    chests.push({
      tx: chestX,
      ty: chestY,
      opened: false,
      items,
    });
  }

  const placeOreVein = (
    tile: TileType,
    startX: number,
    startY: number,
    size: number,
    minDepth: number,
    maxDepth: number,
    requiredTile: TileType = TileType.Stone,
  ): number => {
    let x = startX;
    let y = startY;
    const positions = new Set<number>();
    const attempts = size * 8;

    for (let i = 0; i < attempts && positions.size < size; i++) {
      if (x > 0 && x < WORLD_WIDTH - 1 && y > 0 && y < WORLD_HEIGHT - 1) {
        const depth = y - heights[x];
        const index = y * WORLD_WIDTH + x;
        if (
          depth >= minDepth &&
          depth <= maxDepth &&
          tiles[index] === requiredTile &&
          !protectedChestTiles.has(index)
        ) {
          positions.add(index);
        }
      }
      x += Math.floor(rng() * 3) - 1;
      y += Math.floor(rng() * 3) - 1;
      x = Math.max(1, Math.min(WORLD_WIDTH - 2, x));
      y = Math.max(1, Math.min(WORLD_HEIGHT - 2, y));
    }

    if (positions.size < 3) {
      return 0;
    }
    for (const index of positions) {
      tiles[index] = tile;
    }
    return positions.size;
  };

  const randomSurfaceColumn = (): number => 2 + Math.floor(rng() * (WORLD_WIDTH - 4));
  const randomCorruptColumn = (): number =>
    CORRUPTION_START_X + 2 + Math.floor(rng() * (WORLD_WIDTH - CORRUPTION_START_X - 4));

  // Copper: shallow-to-mid underground.
  let copperCount = 0;
  for (let i = 0; i < 70; i++) {
    const x = randomSurfaceColumn();
    const depth = 6 + Math.floor(rng() * 40);
    const y = heights[x] + depth;
    if (y >= WORLD_HEIGHT - 2) {
      continue;
    }
    copperCount += placeOreVein(
      TileType.CopperOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      4,
      55,
    );
  }
  let copperGuard = 0;
  while (copperCount < 120 && copperGuard < 240) {
    copperGuard++;
    const x = randomSurfaceColumn();
    const depth = 6 + Math.floor(rng() * 36);
    const y = heights[x] + depth;
    if (y >= WORLD_HEIGHT - 2) {
      continue;
    }
    copperCount += placeOreVein(
      TileType.CopperOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      4,
      55,
    );
  }

  // Iron: mid-to-deep underground.
  let ironCount = 0;
  for (let i = 0; i < 60; i++) {
    const x = randomSurfaceColumn();
    const depth = 28 + Math.floor(rng() * 80);
    const y = Math.min(WORLD_HEIGHT - 2, heights[x] + depth);
    ironCount += placeOreVein(
      TileType.IronOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      22,
      125,
    );
  }
  let ironGuard = 0;
  while (ironCount < 100 && ironGuard < 240) {
    ironGuard++;
    const x = randomSurfaceColumn();
    const depth = 28 + Math.floor(rng() * 80);
    const y = Math.min(WORLD_HEIGHT - 2, heights[x] + depth);
    ironCount += placeOreVein(
      TileType.IronOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      22,
      125,
    );
  }

  // Demonite: rich veins embedded in the corrupt ebonstone.
  let demoniteCount = 0;
  for (let i = 0; i < 40; i++) {
    const x = randomCorruptColumn();
    const depth = 12 + Math.floor(rng() * 110);
    const y = Math.min(WORLD_HEIGHT - 2, heights[x] + depth);
    demoniteCount += placeOreVein(
      TileType.DemoniteOre,
      x,
      y,
      4 + Math.floor(rng() * 9),
      10,
      150,
      TileType.Ebonstone,
    );
  }
  let demoniteGuard = 0;
  while (demoniteCount < 125 && demoniteGuard < 320) {
    demoniteGuard++;
    const x = randomCorruptColumn();
    const depth = 12 + Math.floor(rng() * 110);
    const y = Math.min(WORLD_HEIGHT - 2, heights[x] + depth);
    demoniteCount += placeOreVein(
      TileType.DemoniteOre,
      x,
      y,
      4 + Math.floor(rng() * 9),
      10,
      150,
      TileType.Ebonstone,
    );
  }

  // Trees: spaced across the surface, never in the corruption or near spawn.
  for (let x = 4; x < WORLD_WIDTH - 4; ) {
    x += 6 + Math.floor(rng() * 15);
    if (x >= WORLD_WIDTH - 4) {
      break;
    }
    if (Math.abs(x - SPAWN_CENTER) <= 10 || x >= CORRUPTION_START_X) {
      continue;
    }
    const groundY = heights[x];
    if (tiles[groundY * WORLD_WIDTH + x] !== TileType.Grass) {
      continue;
    }

    const trunkHeight = 4 + Math.floor(rng() * 5); // 4..8
    let clear = true;
    for (let i = 1; i <= trunkHeight; i++) {
      if (getTile(world, x, groundY - i) !== TileType.Air) {
        clear = false;
        break;
      }
    }
    if (!clear) {
      continue;
    }

    for (let i = 1; i <= trunkHeight; i++) {
      setTile(world, x, groundY - i, TileType.TreeTrunk);
    }
    const topY = groundY - trunkHeight;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        setTile(world, x + dx, topY + dy, TileType.TreeLeaves);
      }
    }
  }

  // A few wild mushrooms sitting on the grass, outside the corruption.
  for (let x = 2; x < WORLD_WIDTH - 2; x++) {
    if (Math.abs(x - SPAWN_CENTER) <= 7 || x >= CORRUPTION_START_X) {
      continue;
    }
    if (rng() > 0.045) {
      continue;
    }
    const groundY = heights[x];
    if (
      tiles[groundY * WORLD_WIDTH + x] === TileType.Grass &&
      getTile(world, x, groundY - 1) === TileType.Air
    ) {
      setTile(world, x, groundY - 1, TileType.MushroomTile);
    }
  }

  // Life crystals: 10..14 gems resting on solid cave floors.
  const targetCrystals = 10 + Math.floor(rng() * 5);
  let crystalCount = 0;
  let crystalAttempts = 0;
  while (crystalCount < targetCrystals && crystalAttempts < 2400) {
    crystalAttempts += 1;
    const tx = 8 + Math.floor(rng() * (WORLD_WIDTH - 16));
    const surface = heights[tx];
    const maxDepth = WORLD_HEIGHT - surface - 8;
    if (maxDepth <= 12) {
      continue;
    }
    const ty = surface + 12 + Math.floor(rng() * (maxDepth - 12));
    if (getTile(world, tx, ty) !== TileType.Air) {
      continue;
    }
    const below = TILE_DEFS[getTile(world, tx, ty + 1)];
    if (!below.solid || below.platform) {
      continue;
    }
    setTile(world, tx, ty, TileType.LifeCrystal);
    crystalCount += 1;
  }

  // Keep the immediate spawn surface clear of decoration.
  for (let x = SPAWN_CENTER - SPAWN_FLAT_RADIUS; x <= SPAWN_CENTER + SPAWN_FLAT_RADIUS; x++) {
    const groundY = heights[x];
    for (let y = 0; y < groundY; y++) {
      if (tiles[y * WORLD_WIDTH + x] !== TileType.Air) {
        tiles[y * WORLD_WIDTH + x] = TileType.Air;
      }
    }
  }

  return world;
}
