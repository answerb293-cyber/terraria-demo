import {
  CAVERN_START_Y,
  SPACE_LAYER_MAX_Y,
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  TILE_DEFS,
  UNDERWORLD_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../constants';
import {
  TileType,
  WallType,
  type ChestData,
  type ItemId,
  type SkyIslandData,
  type WorldData,
  type WorldEvilType,
} from '../types';
import { generateUndergroundFeatures } from './UndergroundGen';
import { generateUndergroundBiomes } from './UndergroundBiomesGen';
import { generateUndergroundTraps } from './TrapGen';
import { generateWorldLandmarks } from './LandmarksGen';
import { generateAbandonedMinecartTracks } from './MinecartTrackGen';
import { generateEcologyLandmarks } from './EcologyLandmarksGen';
import {
  EAST_OCEAN_START_X,
  OCEAN_WIDTH,
  WEST_OCEAN_END_X,
  generateOceanBiomes,
} from './OceanGen';

export {
  EAST_OCEAN_START_X,
  OCEAN_WIDTH,
  WEST_OCEAN_END_X,
  generateOceanBiomes,
  generateUndergroundTraps,
  generateWorldLandmarks,
  generateAbandonedMinecartTracks,
  generateEcologyLandmarks,
};

export const SPAWN_CENTER = Math.floor(WORLD_WIDTH * 0.35);
export const DUNGEON_X = Math.floor(WORLD_WIDTH * 0.12);
// v1.0.0 biome bands. They sit between the dungeon / spawn forest and the
// corruption, so no two major surface features ever overlap.
export const SNOW_START_X = Math.floor(WORLD_WIDTH * 0.17);
export const SNOW_END_X = Math.floor(WORLD_WIDTH * 0.29);
export const DESERT_START_X = Math.floor(WORLD_WIDTH * 0.42);
export const DESERT_END_X = Math.floor(WORLD_WIDTH * 0.53);
export const JUNGLE_START_X = Math.floor(WORLD_WIDTH * 0.54);
export const JUNGLE_END_X = Math.floor(WORLD_WIDTH * 0.65);
const SPAWN_FLAT_RADIUS = 5;
const SPAWN_FLAT_CORE = 6;
const SPAWN_BLEND_RADIUS = 18;
const DUNGEON_TEMPLE_HALF_WIDTH = 14;
const DUNGEON_ROOM_WIDTH = 9;
const DUNGEON_ROOM_HEIGHT = 5;
const MIN_SURFACE = SURFACE_MIN_Y;
const MAX_SURFACE = SURFACE_MAX_Y;
const CORRUPTION_START_X = Math.floor(WORLD_WIDTH * 0.66);
/** Ordinary underground features never generate at or below this row. */
const UNDERWORLD_CUTOFF = UNDERWORLD_START_Y - 4;
const UNDERWORLD_CEILING_END = UNDERWORLD_START_Y + 24;
const UNDERWORLD_CAVERN_TOP = UNDERWORLD_START_Y + 25;
const UNDERWORLD_CAVERN_BOTTOM = WORLD_HEIGHT - 40;
const UNDERWORLD_FLOOR_TOP = WORLD_HEIGHT - 39;
const UNDERWORLD_HELLSTONE_BOTTOM = WORLD_HEIGHT - 4;
const RUIN_COUNT = 24;
const RUIN_SPACING = 155;
const HELLSTONE_TARGET = 1200;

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

/**
 * Removes tree trunks that are not anchored to solid ground and every leaf
 * cluster that has no trunk inside the same local neighbourhood used by the
 * canopy renderer (`dx ∈ [-2, 2], dy ∈ [0, 3]`).
 *
 * The sweep is a pure, RNG-free post-pass, so running it after the final world
 * generation feature cannot change any pre-existing layout or seed result.
 */
export function sweepOrphanTreeLeaves(world: WorldData): number {
  const { width, height, tiles } = world;
  let cleared = 0;

  // Bottom-up per column: any remaining trunk below has already been proven
  // grounded, so a trunk is anchored when the tile underneath is either such a
  // trunk or a solid terrain block. Otherwise the whole floating stack (and its
  // canopy in the second pass) is removed.
  for (let tx = 0; tx < width; tx += 1) {
    for (let ty = height - 1; ty >= 0; ty -= 1) {
      const index = ty * width + tx;
      if (tiles[index] !== TileType.TreeTrunk) {
        continue;
      }
      const below =
        ty + 1 < height
          ? (tiles[(ty + 1) * width + tx] as TileType)
          : TileType.Stone;
      const groundedTrunkBelow = below === TileType.TreeTrunk;
      const solidBelow = TILE_DEFS[below].solid === true;
      if (!groundedTrunkBelow && !solidBelow) {
        tiles[index] = TileType.Air;
        cleared += 1;
      }
    }
  }

  // Any leaf that has no trunk within the canopy support neighbourhood is a
  // leftover from a removed / carved tree and must not render as floating dots.
  for (let ty = 0; ty < height; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      const index = ty * width + tx;
      if (tiles[index] !== TileType.TreeLeaves) {
        continue;
      }
      let supported = false;
      for (let dy = 0; dy <= 3 && !supported; dy += 1) {
        const sy = ty + dy;
        if (sy >= height) {
          break;
        }
        for (let dx = -2; dx <= 2; dx += 1) {
          const sx = tx + dx;
          if (sx < 0 || sx >= width) {
            continue;
          }
          if (tiles[sy * width + sx] === TileType.TreeTrunk) {
            supported = true;
            break;
          }
        }
      }
      if (!supported) {
        tiles[index] = TileType.Air;
        cleared += 1;
      }
    }
  }

  return cleared;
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

interface SkyIslandSpec {
  cx: number;
  cy: number;
  width: number;
  loot: ItemId[];
}

/**
 * Builds the four iconic floating sky islands in the high sky layer. The helper
 * only ever writes rows 96..118, so it can run after every surface, dungeon and
 * fishing-pool pass without touching ground terrain, trees or chests.
 */
export function generateSkyIslands(
  tiles: Uint8Array,
  width: number,
  height: number,
): SkyIslandData[] {
  const specs: SkyIslandSpec[] = [
    {
      cx: Math.round(width * 0.19),
      cy: 108,
      width: 28,
      loot: ['starfury', 'lucky_horseshoe', 'cloud_block'],
    },
    {
      cx: Math.round(width * 0.38),
      cy: 102,
      width: 28,
      loot: ['lucky_horseshoe', 'starfury', 'sunplate_block'],
    },
    {
      cx: Math.round(width * 0.58),
      cy: 112,
      width: 28,
      loot: ['starfury', 'lucky_horseshoe', 'cloud_block'],
    },
    {
      cx: Math.round(width * 0.78),
      cy: 104,
      width: 28,
      loot: ['lucky_horseshoe', 'starfury', 'sunplate_block'],
    },
  ];

  const set = (tx: number, ty: number, tile: TileType): void => {
    if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
      tiles[ty * width + tx] = tile;
    }
  };

  return specs.map((spec) => {
    const halfW = Math.floor(spec.width / 2);
    const { cx } = spec;
    // Keep every island safely inside the Space/Sky layer.
    const cy = Math.min(spec.cy, SPACE_LAYER_MAX_Y - 20);

    // Fluffy rounded cloud underside: five rows that taper towards a soft point.
    for (let dy = 1; dy <= 5; dy += 1) {
      const taper = Math.max(1, halfW - 1 - dy * 2);
      for (let dx = -taper; dx <= taper; dx += 1) {
        set(cx + dx, cy + dy, TileType.CloudBlock);
      }
    }

    // Top crust: grass in the middle, cloud puffs on the outer two tiles per side.
    for (let dx = -halfW; dx <= halfW; dx += 1) {
      const edge = Math.abs(dx) > halfW - 2;
      set(cx + dx, cy, edge ? TileType.CloudBlock : TileType.Grass);
    }

    // Sunplate pavilion floor trim.
    for (let dx = -4; dx <= 4; dx += 1) {
      set(cx + dx, cy, TileType.SunplateBlock);
    }

    // Hollow, walk-in interior.
    for (let dy = 1; dy <= 4; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        set(cx + dx, cy - dy, TileType.Air);
      }
      set(cx - 4, cy - dy, TileType.SunplateBlock);
      set(cx + 4, cy - dy, TileType.SunplateBlock);
    }

    // Roof arch and stepped peak.
    for (let dx = -5; dx <= 5; dx += 1) {
      set(cx + dx, cy - 5, TileType.SunplateBlock);
    }
    for (let dx = -3; dx <= 3; dx += 1) {
      set(cx + dx, cy - 6, TileType.SunplateBlock);
    }

    return {
      cx,
      cy,
      width: spec.width,
      shrineTx: cx,
      shrineTy: cy - 1,
      shrineOpened: false,
      loot: [...spec.loot],
    };
  });
}

export function generateWorld(
  seed: number = Date.now() >>> 0,
  options?: { evilType?: WorldEvilType },
): WorldData {
  const actualSeed = seed >>> 0;
  const evilType: WorldEvilType = options?.evilType ?? 'corruption';
  const rng = mulberry32(actualSeed);
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  const chests: ChestData[] = [];
  const world: WorldData = {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: actualSeed,
    evilType,
    tiles,
    walls: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights: new Int16Array(WORLD_WIDTH),
    corruptionStartX: CORRUPTION_START_X,
    underworldStartY: UNDERWORLD_START_Y,
    snowStartX: SNOW_START_X,
    snowEndX: SNOW_END_X,
    desertStartX: DESERT_START_X,
    desertEndX: DESERT_END_X,
    jungleStartX: JUNGLE_START_X,
    jungleEndX: JUNGLE_END_X,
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
  const spawnHeight = Math.max(
    MIN_SURFACE + 6,
    Math.min(MAX_SURFACE - 12, rawSpawnHeight),
  );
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
  // transitions into a deep ebonstone mass instead of ordinary stone. v1.0.0 adds
  // fully deterministic snow, desert and jungle columns while every other column
  // keeps the original forest / corruption layering.
  for (let x = 0; x < WORLD_WIDTH; x++) {
    const surface = heights[x];
    // Always draw the depth randomness so the biome branches stay RNG-neutral
    // and every pre-existing cave, ore and chest layout remains identical.
    const dirtDepth = 14 + Math.floor(rng() * 10); // 14..23
    const dirtEnd = Math.min(WORLD_HEIGHT - 1, surface + dirtDepth);
    const snow = x >= SNOW_START_X && x <= SNOW_END_X;
    const desert = x >= DESERT_START_X && x <= DESERT_END_X;
    const jungle = x >= JUNGLE_START_X && x <= JUNGLE_END_X;
    const corrupt = x >= CORRUPTION_START_X;

    if (snow) {
      tiles[surface * WORLD_WIDTH + x] = TileType.SnowBlock;
      for (let y = surface + 1; y <= dirtEnd; y++) {
        tiles[y * WORLD_WIDTH + x] = TileType.SnowBlock;
      }
      for (let y = dirtEnd + 1; y < WORLD_HEIGHT; y++) {
        tiles[y * WORLD_WIDTH + x] = TileType.IceBlock;
      }
    } else if (desert) {
      tiles[surface * WORLD_WIDTH + x] = TileType.SandBlock;
      for (let y = surface + 1; y <= dirtEnd; y++) {
        tiles[y * WORLD_WIDTH + x] = TileType.SandBlock;
      }
      for (let y = dirtEnd + 1; y < WORLD_HEIGHT; y++) {
        tiles[y * WORLD_WIDTH + x] = TileType.SandstoneBlock;
      }
    } else if (jungle) {
      tiles[surface * WORLD_WIDTH + x] = TileType.JungleGrass;
      for (let y = surface + 1; y < WORLD_HEIGHT; y++) {
        tiles[y * WORLD_WIDTH + x] = TileType.MudBlock;
      }
    } else {
      tiles[surface * WORLD_WIDTH + x] = corrupt
        ? TileType.CorruptGrass
        : TileType.Grass;
      for (let y = surface + 1; y <= dirtEnd; y++) {
        const transition = corrupt && y > surface + 3;
        tiles[y * WORLD_WIDTH + x] = transition
          ? TileType.Ebonstone
          : TileType.Dirt;
      }
      for (let y = dirtEnd + 1; y < WORLD_HEIGHT; y++) {
        tiles[y * WORLD_WIDTH + x] = corrupt
          ? TileType.Ebonstone
          : TileType.Stone;
      }
    }
  }

  // Caves: two layers of raw 2D value noise. The grids are built once as flat
  // Float32Arrays and sampled inline in a single row-major pass, which avoids
  // millions of per-pixel closure calls while carving the 4200x1200 world.
  // Keep a solid roof below the surface so the spawn plateau is never opened
  // up from underneath.
  const buildNoise2DGrid = (
    cellSize: number,
  ): { values: Float32Array; cols: number } => {
    const cols = Math.ceil(WORLD_WIDTH / cellSize) + 2;
    const rows = Math.ceil(WORLD_HEIGHT / cellSize) + 2;
    const values = new Float32Array(cols * rows);
    for (let i = 0; i < values.length; i += 1) {
      values[i] = rng();
    }
    return { values, cols };
  };

  const largeCellSize = 26;
  const mediumCellSize = 11;
  const largeGrid = buildNoise2DGrid(largeCellSize);
  const mediumGrid = buildNoise2DGrid(mediumCellSize);
  const largeValues = largeGrid.values;
  const largeCols = largeGrid.cols;
  const mediumValues = mediumGrid.values;
  const mediumCols = mediumGrid.cols;
  const minCaveY = MIN_SURFACE + 8;

  for (let y = minCaveY; y < UNDERWORLD_CUTOFF; y += 1) {
    const largeGy = y / largeCellSize;
    const largeIy = Math.floor(largeGy);
    const largeFy = smoothstep(largeGy - largeIy);
    const largeRow0 = largeIy * largeCols;
    const largeRow1 = largeRow0 + largeCols;

    const mediumGy = y / mediumCellSize;
    const mediumIy = Math.floor(mediumGy);
    const mediumFy = smoothstep(mediumGy - mediumIy);
    const mediumRow0 = mediumIy * mediumCols;
    const mediumRow1 = mediumRow0 + mediumCols;

    // Underground stays tight and classic, while the deep Cavern layer slowly
    // opens up into expansive, interconnected Terraria-style caverns.
    const depthProgress = smoothstep(
      (y - CAVERN_START_Y) / (UNDERWORLD_CUTOFF - CAVERN_START_Y),
    );
    const threshold =
      y < CAVERN_START_Y ? 0.625 : 0.625 - depthProgress * 0.04;
    const rowOffset = y * WORLD_WIDTH;

    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      if (y < heights[x] + 8) {
        continue;
      }

      const largeGx = x / largeCellSize;
      const largeIx = Math.floor(largeGx);
      const largeFx = smoothstep(largeGx - largeIx);
      const largeAt0 = largeRow0 + largeIx;
      const largeAt1 = largeRow1 + largeIx;
      const largeTop =
        largeValues[largeAt0] +
        (largeValues[largeAt0 + 1] - largeValues[largeAt0]) * largeFx;
      const largeBottom =
        largeValues[largeAt1] +
        (largeValues[largeAt1 + 1] - largeValues[largeAt1]) * largeFx;
      const largeValue = largeTop + (largeBottom - largeTop) * largeFy;

      const mediumGx = x / mediumCellSize;
      const mediumIx = Math.floor(mediumGx);
      const mediumFx = smoothstep(mediumGx - mediumIx);
      const mediumAt0 = mediumRow0 + mediumIx;
      const mediumAt1 = mediumRow1 + mediumIx;
      const mediumTop =
        mediumValues[mediumAt0] +
        (mediumValues[mediumAt0 + 1] - mediumValues[mediumAt0]) * mediumFx;
      const mediumBottom =
        mediumValues[mediumAt1] +
        (mediumValues[mediumAt1 + 1] - mediumValues[mediumAt1]) * mediumFx;
      const mediumValue = mediumTop + (mediumBottom - mediumTop) * mediumFy;

      if (largeValue * 0.64 + mediumValue * 0.36 > threshold) {
        tiles[rowOffset + x] = TileType.Air;
      }
    }
  }

  // Corruption fissures: 10..12 vertical cracks with a horizontal passage at
  // the bottom, all carved inside the corrupt region.
  const fissureCount = 10 + Math.floor(rng() * 3);
  for (let i = 0; i < fissureCount; i++) {
    const maxBaseX = WORLD_WIDTH - 14;
    const baseX =
      CORRUPTION_START_X +
      8 +
      Math.floor(rng() * Math.max(1, maxBaseX - CORRUPTION_START_X - 8));
    const crackWidth = 2 + Math.floor(rng() * 2);
    const depth = 44 + Math.floor(rng() * 34);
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

  // --- Dungeon -------------------------------------------------------------
  // A blue-brick temple on the left side of the world leads into a short
  // deterministic underground maze with two treasure vaults.
  const dungeonWalls =
    world.walls ?? new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  world.walls = dungeonWalls;
  const setDungeonWall = (tx: number, ty: number): void => {
    if (tx >= 0 && tx < WORLD_WIDTH && ty >= 0 && ty < WORLD_HEIGHT) {
      dungeonWalls[ty * WORLD_WIDTH + tx] = WallType.DungeonWall;
    }
  };

  const dungeonSurfaceY = Math.max(
    MIN_SURFACE + 6,
    Math.min(MAX_SURFACE - 10, heights[DUNGEON_X]),
  );
  const dungeonLeft = DUNGEON_X - DUNGEON_TEMPLE_HALF_WIDTH;
  const dungeonRight = DUNGEON_X + DUNGEON_TEMPLE_HALF_WIDTH;
  // A tall stepped roof leaves a bright, open surface hall underneath.
  const dungeonRoofY = dungeonSurfaceY - 9;
  // The descent sits on the right-hand side of the hall so the left/centre
  // floor stays a continuous, safe surface platform for the old man.
  const shaftLeft = DUNGEON_X + 6;
  const shaftRight = DUNGEON_X + 9;

  const flattenDungeonColumn = (x: number): void => {
    heights[x] = dungeonSurfaceY;
    world.surfaceHeights[x] = dungeonSurfaceY;
    for (let y = 0; y < dungeonSurfaceY; y++) {
      setTile(world, x, y, TileType.Air);
    }
    for (let y = dungeonSurfaceY; y <= dungeonSurfaceY + 3; y++) {
      setTile(world, x, y, TileType.DungeonBrick);
    }
  };

  // Flatten the hall and rebuild its surface out of dungeon brick.
  for (let x = dungeonLeft; x <= dungeonRight; x++) {
    flattenDungeonColumn(x);
    for (let y = dungeonRoofY; y < dungeonSurfaceY; y++) {
      setDungeonWall(x, y);
    }
  }

  // Clear the dirt/tree apron on both outside flanks so the doorways always
  // connect smoothly to the natural surface instead of being walled off.
  for (let x = dungeonLeft - 4; x <= dungeonLeft - 1; x++) {
    if (x >= 0) {
      flattenDungeonColumn(x);
    }
  }
  for (let x = dungeonRight + 1; x <= dungeonRight + 4; x++) {
    if (x < WORLD_WIDTH) {
      flattenDungeonColumn(x);
    }
  }

  // Twin pillar arches and a stepped roof. Only the upper half of the outer
  // columns is built: the bottom four rows stay open as grand walk-in doors.
  for (let x = dungeonLeft; x <= dungeonRight; x++) {
    setTile(world, x, dungeonRoofY, TileType.DungeonBrick);
    if (x >= dungeonLeft + 2 && x <= dungeonRight - 2) {
      setTile(world, x, dungeonRoofY - 1, TileType.DungeonBrick);
    }
  }
  const outerPillars = [
    dungeonLeft,
    dungeonLeft + 1,
    dungeonRight - 1,
    dungeonRight,
  ];
  for (let y = dungeonSurfaceY - 8; y <= dungeonSurfaceY - 5; y++) {
    for (const pillarX of outerPillars) {
      setTile(world, pillarX, y, TileType.DungeonBrick);
    }
  }
  // Guarantee a four-tile-high opening on both sides of the hall.
  for (let y = dungeonSurfaceY - 4; y <= dungeonSurfaceY - 1; y++) {
    for (const pillarX of outerPillars) {
      setTile(world, pillarX, y, TileType.Air);
    }
  }

  setTile(world, dungeonLeft + 3, dungeonSurfaceY - 1, TileType.Torch);
  setTile(world, dungeonRight - 3, dungeonSurfaceY - 1, TileType.Torch);
  setTile(world, shaftLeft - 2, dungeonSurfaceY - 1, TileType.Torch);

  const buildDungeonRoom = (
    x0: number,
    y0: number,
    items: ChestSupply[],
  ): void => {
    for (let y = y0 - 1; y <= y0 + DUNGEON_ROOM_HEIGHT; y++) {
      for (let x = x0 - 1; x <= x0 + DUNGEON_ROOM_WIDTH; x++) {
        const interior =
          x >= x0 &&
          x < x0 + DUNGEON_ROOM_WIDTH &&
          y >= y0 &&
          y < y0 + DUNGEON_ROOM_HEIGHT;
        if (interior) {
          setTile(world, x, y, TileType.Air);
          setDungeonWall(x, y);
        } else {
          setTile(world, x, y, TileType.DungeonBrick);
        }
      }
    }

    setTile(world, x0 + 2, y0 + 2, TileType.Torch);
    setTile(world, x0 + 6, y0 + 2, TileType.Torch);
    const chestX = x0 + 4;
    const chestY = y0 + DUNGEON_ROOM_HEIGHT - 1;
    setTile(world, chestX, chestY, TileType.ChestTile);
    chests.push({ tx: chestX, ty: chestY, opened: false, items });
  };

  const roomAX = DUNGEON_X - 18;
  const roomAY = dungeonSurfaceY + 12;
  // Shift the east vault right by two tiles so the wider entry shaft does not
  // clip into its interior.
  const roomBX = DUNGEON_X + 12;
  const roomBY = dungeonSurfaceY + 26;

  buildDungeonRoom(roomAX, roomAY, [
    { itemId: 'muramasa', count: 1 },
    { itemId: 'bone', count: 8 },
    { itemId: 'healing_potion', count: 2 },
  ]);
  buildDungeonRoom(roomBX, roomBY, [
    { itemId: 'cobalt_shield', count: 1 },
    { itemId: 'bone', count: 10 },
    { itemId: 'torch', count: 12 },
  ]);

  const corridorAY = roomAY + 2;
  const corridorBY = roomBY + 2;

  const carveDungeonTile = (tx: number, ty: number): void => {
    setTile(world, tx, ty, TileType.Air);
    setDungeonWall(tx, ty);
  };

  // Upper corridor: west vault -> grand entrance shaft.
  for (let x = roomAX + DUNGEON_ROOM_WIDTH; x <= shaftRight; x++) {
    for (let y = corridorAY; y <= corridorAY + 2; y++) {
      carveDungeonTile(x, y);
    }
    setTile(world, x, corridorAY - 1, TileType.DungeonBrick);
    setTile(world, x, corridorAY + 3, TileType.DungeonBrick);
  }

  // Stair shaft dropping down towards the east vault.
  const lowerShaftLeft = DUNGEON_X - 7;
  const lowerShaftRight = DUNGEON_X - 5;
  for (let y = corridorAY; y <= corridorBY + 2; y++) {
    for (let x = lowerShaftLeft; x <= lowerShaftRight; x++) {
      carveDungeonTile(x, y);
    }
  }
  for (let y = corridorAY + 4; y <= corridorBY; y++) {
    setTile(world, lowerShaftLeft - 1, y, TileType.DungeonBrick);
    setTile(world, lowerShaftRight + 1, y, TileType.DungeonBrick);
  }

  // Lower corridor: stair shaft -> east vault.
  for (let x = lowerShaftLeft; x <= roomBX - 1; x++) {
    for (let y = corridorBY; y <= corridorBY + 2; y++) {
      carveDungeonTile(x, y);
    }
    setTile(world, x, corridorBY - 1, TileType.DungeonBrick);
    setTile(world, x, corridorBY + 3, TileType.DungeonBrick);
  }

  // Grand four-tile entrance shaft. It is carved last so it punches straight
  // through both corridor levels, then its side walls are laid down.
  for (let y = dungeonSurfaceY; y <= corridorBY + 2; y++) {
    for (let x = shaftLeft; x <= shaftRight; x++) {
      carveDungeonTile(x, y);
    }
    setTile(world, shaftLeft - 1, y, TileType.DungeonBrick);
    setTile(world, shaftRight + 1, y, TileType.DungeonBrick);
  }

  // Re-open the junctions that the shaft side walls just covered.
  for (let y = corridorAY; y <= corridorAY + 2; y++) {
    carveDungeonTile(shaftLeft - 1, y);
  }
  for (let y = corridorBY; y <= corridorBY + 2; y++) {
    carveDungeonTile(shaftLeft - 1, y);
    for (let x = shaftRight + 1; x <= roomBX - 1; x++) {
      carveDungeonTile(x, y);
    }
  }

  // One-way platforms every four tiles: stand and walk at the surface mouth,
  // then tap S to descend naturally layer by layer through the whole shaft.
  for (let y = dungeonSurfaceY; y <= corridorBY; y += 4) {
    for (let x = shaftLeft; x <= shaftRight; x++) {
      setTile(world, x, y, TileType.Platform);
    }
  }

  // Shaft lighting so the descent never becomes an invisible pit.
  setTile(world, shaftLeft, dungeonSurfaceY + 3, TileType.Torch);
  setTile(world, shaftRight, dungeonSurfaceY + 9, TileType.Torch);
  setTile(world, lowerShaftLeft, corridorBY, TileType.Torch);

  world.dungeonEntranceX = DUNGEON_X;
  world.dungeonEntranceY = dungeonSurfaceY;

  // Underground treasure rooms: 3 scattered forest chambers with a solid floor
  // and a chest resting in the middle of the bottom row. Together with the two
  // dungeon vaults and the 3 guaranteed biome vaults placed below, this keeps
  // the classic 8-chest world total while every guaranteed unique loot item is
  // still represented exactly once. Their floors are protected from ore.
  const protectedChestTiles = new Set<number>();
  const chestRoomCount = 3;
  const roomSpacing = Math.floor((WORLD_WIDTH - 80) / chestRoomCount);

  interface BiomeVaultSpec {
    tx: number;
    ty: number;
    floorTile: TileType;
    items: ChestSupply[];
  }

  const snowVaultTx = Math.floor((SNOW_START_X + SNOW_END_X) / 2);
  const desertVaultTx = Math.floor((DESERT_START_X + DESERT_END_X) / 2);
  const jungleVaultTx = Math.floor((JUNGLE_START_X + JUNGLE_END_X) / 2);

  const biomeVaults: BiomeVaultSpec[] = [
    {
      tx: snowVaultTx,
      ty: heights[snowVaultTx] + 36,
      floorTile: TileType.IceBlock,
      items: [
        { itemId: 'ice_blade', count: 1 },
        { itemId: 'frost_core', count: 2 },
        { itemId: 'healing_potion', count: 2 },
      ],
    },
    {
      tx: desertVaultTx,
      ty: heights[desertVaultTx] + 34,
      floorTile: TileType.SandstoneBlock,
      items: [
        { itemId: 'mandible_blade', count: 1 },
        { itemId: 'sandstone_block', count: 25 },
        { itemId: 'healing_potion', count: 2 },
      ],
    },
    {
      tx: jungleVaultTx,
      ty: heights[jungleVaultTx] + 36,
      floorTile: TileType.MudBlock,
      items: [
        { itemId: 'blade_of_grass', count: 1 },
        { itemId: 'abeemination', count: 1 },
        { itemId: 'healing_potion', count: 3 },
      ],
    },
  ];

  const BIOME_VAULT_HALF_WIDTH = 2;
  const BIOME_VAULT_INTERIOR_HEIGHT = 3;
  const overlapsBiomeVault = (
    x0: number,
    y0: number,
    width: number,
    height: number,
  ): boolean =>
    biomeVaults.some((vault) => {
      const vaultLeft = vault.tx - BIOME_VAULT_HALF_WIDTH;
      const vaultRight = vault.tx + BIOME_VAULT_HALF_WIDTH;
      const vaultTop = vault.ty - BIOME_VAULT_INTERIOR_HEIGHT;
      return (
        x0 <= vaultRight &&
        x0 + width - 1 >= vaultLeft &&
        y0 <= vault.ty &&
        y0 + height - 1 >= vaultTop
      );
    });

  const overlapsDungeon = (
    x0: number,
    y0: number,
    width: number,
    height: number,
  ): boolean => {
    for (let y = y0; y < y0 + height; y++) {
      for (let x = x0; x < x0 + width; x++) {
        const index = y * WORLD_WIDTH + x;
        if (
          getTile(world, x, y) === TileType.DungeonBrick ||
          dungeonWalls[index] === WallType.DungeonWall
        ) {
          return true;
        }
      }
    }
    return false;
  };
  const randomRoomChests: ChestData[] = [];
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
    let roomY = Math.max(
      12,
      Math.min(
        UNDERWORLD_CUTOFF - 4,
        centerSurface + 42 + Math.floor(rng() * 190),
      ),
    );
    let relocationAttempts = 0;
    while (
      overlapsDungeon(roomX, roomY, 5, 4) &&
      relocationAttempts < 24
    ) {
      relocationAttempts += 1;
      roomY = Math.min(UNDERWORLD_CUTOFF - 4, roomY + 6);
    }
    if (overlapsDungeon(roomX, roomY, 5, 4)) {
      continue;
    }
    if (overlapsBiomeVault(roomX, roomY, 5, 4)) {
      continue;
    }

    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 5; dx++) {
        setTile(world, roomX + dx, roomY + dy, TileType.Air);
      }
    }

    const floorTile =
      roomX >= CORRUPTION_START_X
        ? TileType.Ebonstone
        : roomX >= SNOW_START_X && roomX <= SNOW_END_X
          ? TileType.IceBlock
          : roomX >= DESERT_START_X && roomX <= DESERT_END_X
            ? TileType.SandstoneBlock
            : roomX >= JUNGLE_START_X && roomX <= JUNGLE_END_X
              ? TileType.MudBlock
              : TileType.Stone;
    for (let dx = 0; dx < 5; dx++) {
      setTile(world, roomX + dx, roomY + 3, floorTile);
      protectedChestTiles.add((roomY + 3) * WORLD_WIDTH + roomX + dx);
    }

    const chestX = roomX + 2;
    const chestY = roomY + 2;
    setTile(world, chestX, chestY, TileType.ChestTile);
    protectedChestTiles.add(chestY * WORLD_WIDTH + chestX);

    const items: ChestSupply[] = [];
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

    const roomChest: ChestData = {
      tx: chestX,
      ty: chestY,
      opened: false,
      items,
    };
    chests.push(roomChest);
    randomRoomChests.push(roomChest);
  }

  // Distribute the classic guaranteed uniques across whichever forest rooms
  // survived relocation, so skipping a room can never remove unique loot.
  if (randomRoomChests.length > 0) {
    for (let i = 0; i < GUARANTEED_CHEST_ITEMS.length; i++) {
      randomRoomChests[i % randomRoomChests.length].items.push({
        itemId: GUARANTEED_CHEST_ITEMS[i],
        count: 1,
      });
    }
  }

  // Biome treasure vaults: a compact 5x4 carved cavern with a solid biome floor
  // and a guaranteed chest. They are dug after the random rooms so they always
  // keep their exact deterministic positions.
  const placeBiomeVault = (vault: BiomeVaultSpec): void => {
    for (let dy = 1; dy <= BIOME_VAULT_INTERIOR_HEIGHT; dy++) {
      for (let dx = -BIOME_VAULT_HALF_WIDTH; dx <= BIOME_VAULT_HALF_WIDTH; dx++) {
        setTile(world, vault.tx + dx, vault.ty - dy, TileType.Air);
      }
    }
    for (let dx = -BIOME_VAULT_HALF_WIDTH; dx <= BIOME_VAULT_HALF_WIDTH; dx++) {
      setTile(world, vault.tx + dx, vault.ty, vault.floorTile);
      protectedChestTiles.add(vault.ty * WORLD_WIDTH + vault.tx + dx);
    }
    const chestY = vault.ty - 1;
    setTile(world, vault.tx, chestY, TileType.ChestTile);
    protectedChestTiles.add(chestY * WORLD_WIDTH + vault.tx);
    chests.push({
      tx: vault.tx,
      ty: chestY,
      opened: false,
      items: vault.items.map((item) => ({ ...item })),
    });
  };

  for (const vault of biomeVaults) {
    placeBiomeVault(vault);
  }

  // Copper and iron may carve their veins through the new biome stone
  // equivalents as well. Demonite keeps its strict ebonstone-only rule.
  const isOreReplaceable = (tile: number, requiredTile: TileType): boolean => {
    if (tile === requiredTile) {
      return true;
    }
    return (
      requiredTile === TileType.Stone &&
      (tile === TileType.IceBlock ||
        tile === TileType.SandstoneBlock ||
        tile === TileType.MudBlock)
    );
  };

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
          y < UNDERWORLD_CUTOFF &&
          depth >= minDepth &&
          depth <= maxDepth &&
          isOreReplaceable(tiles[index], requiredTile) &&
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
  for (let i = 0; i < 420; i++) {
    const x = randomSurfaceColumn();
    const depth = 8 + Math.floor(rng() * 153);
    const y = heights[x] + depth;
    if (y >= WORLD_HEIGHT - 2) {
      continue;
    }
    copperCount += placeOreVein(
      TileType.CopperOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      6,
      180,
    );
  }
  let copperGuard = 0;
  while (copperCount < 900 && copperGuard < 900) {
    copperGuard++;
    const x = randomSurfaceColumn();
    const depth = 8 + Math.floor(rng() * 153);
    const y = heights[x] + depth;
    if (y >= WORLD_HEIGHT - 2) {
      continue;
    }
    copperCount += placeOreVein(
      TileType.CopperOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      6,
      180,
    );
  }

  // Iron: mid-to-deep underground.
  let ironCount = 0;
  for (let i = 0; i < 380; i++) {
    const x = randomSurfaceColumn();
    const depth = 38 + Math.floor(rng() * 323);
    const y = Math.min(UNDERWORLD_CUTOFF - 2, heights[x] + depth);
    ironCount += placeOreVein(
      TileType.IronOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      30,
      420,
    );
  }
  let ironGuard = 0;
  while (ironCount < 800 && ironGuard < 800) {
    ironGuard++;
    const x = randomSurfaceColumn();
    const depth = 38 + Math.floor(rng() * 323);
    const y = Math.min(UNDERWORLD_CUTOFF - 2, heights[x] + depth);
    ironCount += placeOreVein(
      TileType.IronOre,
      x,
      y,
      3 + Math.floor(rng() * 7),
      30,
      420,
    );
  }

  // Demonite: rich veins embedded in the corrupt ebonstone.
  let demoniteCount = 0;
  for (let i = 0; i < 260; i++) {
    const x = randomCorruptColumn();
    const depth = 16 + Math.floor(rng() * 365);
    const y = Math.min(UNDERWORLD_CUTOFF - 2, heights[x] + depth);
    demoniteCount += placeOreVein(
      TileType.DemoniteOre,
      x,
      y,
      4 + Math.floor(rng() * 9),
      12,
      440,
      TileType.Ebonstone,
    );
  }
  let demoniteGuard = 0;
  while (demoniteCount < 800 && demoniteGuard < 800) {
    demoniteGuard++;
    const x = randomCorruptColumn();
    const depth = 16 + Math.floor(rng() * 365);
    const y = Math.min(UNDERWORLD_CUTOFF - 2, heights[x] + depth);
    demoniteCount += placeOreVein(
      TileType.DemoniteOre,
      x,
      y,
      4 + Math.floor(rng() * 9),
      12,
      440,
      TileType.Ebonstone,
    );
  }

  // Trees: spaced across the surface. Forest trees only sprout on grass, while
  // snow pines grow on SnowBlock and tall lush trees grow on JungleGrass.
  // Sandy desert surfaces intentionally skip ordinary trees.
  for (let x = 4; x < WORLD_WIDTH - 4; ) {
    x += 6 + Math.floor(rng() * 15);
    if (x >= WORLD_WIDTH - 4) {
      break;
    }
    if (Math.abs(x - SPAWN_CENTER) <= 10 || x >= CORRUPTION_START_X) {
      continue;
    }
    if (Math.abs(x - DUNGEON_X) <= DUNGEON_TEMPLE_HALF_WIDTH + 6) {
      continue;
    }
    const groundY = heights[x];
    const groundTile = tiles[groundY * WORLD_WIDTH + x] as TileType;
    const snowTree = groundTile === TileType.SnowBlock;
    const jungleTree = groundTile === TileType.JungleGrass;
    if (groundTile !== TileType.Grass && !snowTree && !jungleTree) {
      continue;
    }

    const rngRoll = rng();
    const trunkHeight = jungleTree
      ? 7 + Math.floor(rngRoll * 5) // tall lush 7..11
      : snowTree
        ? 5 + Math.floor(rngRoll * 4) // pine 5..8
        : 4 + Math.floor(rngRoll * 5); // ordinary 4..8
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

  // Life crystals: 55..70 gems resting on solid cave floors across the 4200x1200
  // world.
  const targetCrystals = 55 + Math.floor(rng() * 16);
  let crystalCount = 0;
  let crystalAttempts = 0;
  while (crystalCount < targetCrystals && crystalAttempts < 18000) {
    crystalAttempts += 1;
    const tx = 8 + Math.floor(rng() * (WORLD_WIDTH - 16));
    const surface = heights[tx];
    const minTy = surface + 24;
    const maxTy = UNDERWORLD_CUTOFF - 8;
    if (maxTy <= minTy) {
      continue;
    }
    const ty = minTy + Math.floor(rng() * (maxTy - minTy + 1));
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

  // --- Underworld -----------------------------------------------------------
  // A gently undulating ash ceiling seals the hell layer, except for a handful
  // of four-tile-wide shafts that connect it to the ordinary caves above.
  const ceilingNoise = createNoise1D(rng, 17);
  const shaftCount = 7 + (rng() < 0.5 ? 1 : 0);
  const shaftColumns = new Set<number>();
  for (let shaft = 0; shaft < shaftCount; shaft += 1) {
    const center = Math.floor((WORLD_WIDTH * (shaft + 0.5)) / shaftCount);
    for (let dx = -2; dx <= 1; dx += 1) {
      const tx = center + dx;
      if (tx >= 0 && tx < WORLD_WIDTH) {
        shaftColumns.add(tx);
      }
    }
  }

  for (let x = 0; x < WORLD_WIDTH; x += 1) {
    const n = ceilingNoise(x);
    const ceilingRow =
      UNDERWORLD_START_Y + 4 + Math.round((n - 0.5) * 10);
    if (shaftColumns.has(x)) {
      continue;
    }
    for (let y = ceilingRow; y <= UNDERWORLD_CEILING_END; y += 1) {
      setTile(world, x, y, TileType.Ash);
    }
  }

  for (const shaftX of shaftColumns) {
    const shaftTop = Math.max(heights[shaftX] + 16, UNDERWORLD_CUTOFF - 42);
    for (let y = shaftTop; y <= UNDERWORLD_CEILING_END; y += 1) {
      setTile(world, shaftX, y, TileType.Air);
    }
  }

  // The grand hell cavern: everything between the ash ceiling and the ash
  // floor is carved open for the Wall of Flesh arena.
  for (let y = UNDERWORLD_CAVERN_TOP; y <= UNDERWORLD_CAVERN_BOTTOM; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      setTile(world, x, y, TileType.Air);
    }
  }

  // Twenty-four obsidian ruin pavilions: twin pillars holding up a flat roof
  // platform that spans the grand hell cavern.
  const ruinStartX = Math.floor(
    (WORLD_WIDTH - (RUIN_COUNT - 1) * RUIN_SPACING) / 2,
  );
  const ruinRoofY = UNDERWORLD_CAVERN_TOP + 22;
  for (let ruin = 0; ruin < RUIN_COUNT; ruin += 1) {
    const centerX = ruinStartX + ruin * RUIN_SPACING;
    for (let dx = -5; dx <= 5; dx += 1) {
      setTile(world, centerX + dx, ruinRoofY, TileType.ObsidianBrick);
    }
    for (const pillarDx of [-5, -4, 4, 5]) {
      for (let y = ruinRoofY + 1; y <= UNDERWORLD_CAVERN_BOTTOM; y += 1) {
        setTile(world, centerX + pillarDx, y, TileType.ObsidianBrick);
      }
    }
  }

  // The molten floor is solid ash; lava pools are carved into shallow basins.
  for (let y = UNDERWORLD_FLOOR_TOP; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      setTile(world, x, y, TileType.Ash);
    }
  }

  const poolCount = 16 + Math.floor(rng() * 5);
  const poolMargin = 8;
  const poolSlot = Math.floor((WORLD_WIDTH - poolMargin * 2) / poolCount);
  for (let pool = 0; pool < poolCount; pool += 1) {
    const poolWidth = 18 + Math.floor(rng() * 17); // 18..34
    const poolDepth = 4 + Math.floor(rng() * 5); // 4..8
    const slotStart = poolMargin + pool * poolSlot;
    const jitterRange = Math.max(1, poolSlot - poolWidth - 1);
    const poolX = Math.max(
      2,
      Math.min(
        WORLD_WIDTH - poolWidth - 2,
        slotStart + Math.floor(rng() * jitterRange),
      ),
    );
    for (let dx = 0; dx < poolWidth; dx += 1) {
      for (let dy = 0; dy < poolDepth; dy += 1) {
        setTile(
          world,
          poolX + dx,
          UNDERWORLD_FLOOR_TOP + dy,
          TileType.LavaTile,
        );
      }
    }
  }

  // Rich hellstone veins threaded through the ash, never displacing lava.
  const placeHellstoneVein = (
    startX: number,
    startY: number,
    size: number,
  ): number => {
    let x = startX;
    let y = startY;
    const positions = new Set<number>();
    const attempts = size * 12;
    for (let i = 0; i < attempts && positions.size < size; i += 1) {
      if (x > 1 && x < WORLD_WIDTH - 2) {
        const index = y * WORLD_WIDTH + x;
        if (
          y >= UNDERWORLD_FLOOR_TOP &&
          y <= UNDERWORLD_HELLSTONE_BOTTOM &&
          tiles[index] === TileType.Ash
        ) {
          positions.add(index);
        }
      }
      x = Math.max(1, Math.min(WORLD_WIDTH - 2, x + Math.floor(rng() * 3) - 1));
      y = Math.max(
        UNDERWORLD_FLOOR_TOP,
        Math.min(
          UNDERWORLD_HELLSTONE_BOTTOM,
          y + Math.floor(rng() * 3) - 1,
        ),
      );
    }

    for (const index of positions) {
      tiles[index] = TileType.Hellstone;
    }
    return positions.size;
  };

  let hellstoneCount = 0;
  let hellstoneAttempts = 0;
  while (
    hellstoneCount < HELLSTONE_TARGET &&
    hellstoneAttempts < 4800
  ) {
    hellstoneAttempts += 1;
    const startX = 2 + Math.floor(rng() * (WORLD_WIDTH - 4));
    const startY =
      UNDERWORLD_FLOOR_TOP +
      Math.floor(rng() * (UNDERWORLD_HELLSTONE_BOTTOM - UNDERWORLD_FLOOR_TOP + 1));
    hellstoneCount += placeHellstoneVein(
      startX,
      startY,
      4 + Math.floor(rng() * 6),
    );
  }

  // --- Natural forest fishing pools -----------------------------------------
  // Two calm, crystal-clear basins flank the spawn plateau. They are carved last
  // with their own deterministic random stream, so every pre-existing feature
  // (ores, caves, chests, dungeon, underworld) keeps its exact original layout.
  const poolRng = mulberry32(actualSeed ^ 0x9e3779b9);
  const carveFishingPool = (
    centerX: number,
    width: number,
    depth: number,
  ): void => {
    const startX = centerX - Math.floor(width / 2);
    const endX = startX + width - 1;
    let poolSurface = 0;
    for (let x = startX - 1; x <= endX + 1; x += 1) {
      if (x < 0 || x >= WORLD_WIDTH) {
        continue;
      }
      poolSurface = Math.max(poolSurface, heights[x]);
    }
    if (poolSurface <= 0) {
      return;
    }

    for (let x = startX - 1; x <= endX + 1; x += 1) {
      if (x < 0 || x >= WORLD_WIDTH) {
        continue;
      }
      const isRim = x < startX || x > endX;
      heights[x] = poolSurface;
      world.surfaceHeights[x] = poolSurface;
      // Clear trunks, leaves and mushrooms so the pool sits under open sky.
      for (let y = 0; y < poolSurface; y += 1) {
        setTile(world, x, y, TileType.Air);
      }
      for (let dy = 0; dy < depth; dy += 1) {
        setTile(
          world,
          x,
          poolSurface + dy,
          isRim ? TileType.Dirt : TileType.WaterTile,
        );
      }
      // A solid dirt floor keeps the water from draining into the caves.
      setTile(world, x, poolSurface + depth, TileType.Dirt);
    }

    // The rim clearing deletes trunks at startX - 1 / endX + 1, which can leave
    // a disembodied strip of leaves hovering at the next column out. Only sweep
    // those margin columns when no trunk remains in or beside them, so intact
    // trees just outside the pool keep their full canopy.
    const marginCols = [startX - 2, endX + 2];
    for (const mx of marginCols) {
      if (mx < 0 || mx >= WORLD_WIDTH) {
        continue;
      }
      const height = heights[mx];
      if (height <= 0) {
        continue;
      }
      const hasTrunkInColumn = (col: number): boolean => {
        if (col < 0 || col >= WORLD_WIDTH) {
          return false;
        }
        const limit = Math.min(height, heights[col]);
        for (let y = 0; y < limit; y += 1) {
          if (getTile(world, col, y) === TileType.TreeTrunk) {
            return true;
          }
        }
        return false;
      };
      if (
        hasTrunkInColumn(mx) ||
        hasTrunkInColumn(mx - 1) ||
        hasTrunkInColumn(mx + 1)
      ) {
        continue;
      }
      for (let y = 0; y < height; y += 1) {
        if (getTile(world, mx, y) === TileType.TreeLeaves) {
          setTile(world, mx, y, TileType.Air);
        }
      }
    }
  };

  // Both pools are kept inside the forest apron between the snow band, the
  // spawn plateau, the desert band and the corruption. This preserves the
  // exact snow / desert surface tiles required by the biome contract.
  const leftPoolWidth = 10 + Math.floor(poolRng() * 3);
  const rightPoolWidth = 10 + Math.floor(poolRng() * 3);
  const leftPoolDepth = 3 + Math.floor(poolRng() * 2);
  const rightPoolDepth = 3 + Math.floor(poolRng() * 2);
  const leftPoolHalf = Math.ceil(leftPoolWidth / 2);
  const rightPoolHalf = Math.ceil(rightPoolWidth / 2);
  const leftPoolMin = SNOW_END_X + 3 + leftPoolHalf;
  const leftPoolMax = SPAWN_CENTER - 11 - leftPoolHalf;
  const rightPoolMin = SPAWN_CENTER + 11 + rightPoolHalf;
  const rightPoolMax = DESERT_START_X - 2 - rightPoolHalf;
  const leftPoolCenter =
    leftPoolMin +
    Math.floor(poolRng() * Math.max(1, leftPoolMax - leftPoolMin + 1));
  const rightPoolCenter =
    rightPoolMin +
    Math.floor(poolRng() * Math.max(1, rightPoolMax - rightPoolMin + 1));
  const dungeonClearance = DUNGEON_X + DUNGEON_TEMPLE_HALF_WIDTH + 6;
  if (
    leftPoolCenter - leftPoolHalf > dungeonClearance &&
    leftPoolCenter + leftPoolHalf < SPAWN_CENTER - 10
  ) {
    carveFishingPool(leftPoolCenter, leftPoolWidth, leftPoolDepth);
  }
  if (
    rightPoolCenter - rightPoolHalf > SPAWN_CENTER + 10 &&
    rightPoolCenter + rightPoolHalf < CORRUPTION_START_X
  ) {
    carveFishingPool(rightPoolCenter, rightPoolWidth, rightPoolDepth);
  }

  // v1.8.0 Underground Caverns: entrances, glowing mushroom biomes, mine
  // cabins, gold / gem veins and cave clutter. This uses an independent PRNG
  // and only mutates underground tiles, so pools, chests and the surface stay
  // byte-for-byte deterministic.
  generateUndergroundFeatures(world, actualSeed, {
    spawnCenterX: SPAWN_CENTER,
    dungeonCenterX: DUNGEON_X,
    protectedRanges: [
      [SPAWN_CENTER - 24, SPAWN_CENTER + 24] as const,
      [
        DUNGEON_X - DUNGEON_TEMPLE_HALF_WIDTH - 14,
        DUNGEON_X + DUNGEON_TEMPLE_HALF_WIDTH + 14,
      ] as const,
      [leftPoolCenter - leftPoolHalf - 12, leftPoolCenter + leftPoolHalf + 12] as const,
      [rightPoolCenter - rightPoolHalf - 12, rightPoolCenter + rightPoolHalf + 12] as const,
      // Protect the full biome bands (plus a small margin) so cave mouths can
      // never punch an Air column through a snow / desert / jungle surface.
      [SNOW_START_X - 4, SNOW_END_X + 4] as const,
      [DESERT_START_X - 4, DESERT_END_X + 4] as const,
      [JUNGLE_START_X - 4, JUNGLE_END_X + 4] as const,
      [CORRUPTION_START_X - 4, WORLD_WIDTH - 1] as const,
      // v2.12.0 Ocean Biomes: keep cave mouths out of the beaches and seabeds.
      [0, WEST_OCEAN_END_X + 6] as const,
      [EAST_OCEAN_START_X - 6, WORLD_WIDTH - 1] as const,
    ],
  });

  // v2.9.0 Underground Biomes: the desert anthills, glacial caverns and jungle
  // hives run with their own deterministic PRNG so the surface, chest, ore,
  // pool and existing underground streams keep their exact layouts.
  generateUndergroundBiomes(world, actualSeed);

  // v2.12.0 Ocean Biomes: both coasts are carved with an independent PRNG after
  // all inland passes, so every pre-existing ore, chest, cave and pool is kept.
  generateOceanBiomes(world, actualSeed);

  // v2.15.0 Underground trap pairs are carved after every terrain, ocean and
  // chest pass. They use their own exclusive PRNG, so all existing layouts stay
  // byte-for-byte deterministic.
  generateUndergroundTraps(world, actualSeed);

  // v2.17.0 Underground landmarks: the Lihzahrd Temple and the Aether shimmer
  // lake use their own deterministic PRNG and protect every pre-existing ocean,
  // water, chest, hive and dungeon tile.
  generateWorldLandmarks(world, actualSeed);

  // v2.19.0 Abandoned minecart rails. This pass uses its own PRNG stream and
  // protects landmarks/chests/crystals, so every earlier generated feature is
  // kept byte-for-byte deterministic.
  generateAbandonedMinecartTracks(world, actualSeed);

  // v2.21.0 living ecology & exploration landmarks: giant living tree, desert
  // pyramid, spider caves, honey pools and two bound underground NPCs. The
  // pass owns an independent PRNG and protects every pre-existing chest,
  // dungeon/temple/shimmer tile, ocean and fishing pool.
  generateEcologyLandmarks(world, actualSeed);

  // Floating sky islands are written last, far above the surface, so they never
  // disturb the established ground, tree, pool, dungeon or chest layout.
  world.skyIslands = generateSkyIslands(tiles, WORLD_WIDTH, WORLD_HEIGHT);

  // Final RNG-free cleanup: caves, beaches, pools and ocean carves can leave
  // disembodied canopies or a floating trunk stack behind. Sweep them before the
  // world is handed to the simulation so no seed renders orphan tree pixels.
  sweepOrphanTreeLeaves(world);

  // v2.22.0 Crimson variant: run a final, RNG-free tile remap *after* every
  // existing generation pass. The default corruption world never enters this
  // branch, so old seeds stay byte-for-byte identical.
  if (evilType === 'crimson') {
    for (let index = 0; index < tiles.length; index += 1) {
      const tile = tiles[index];
      if (tile === TileType.CorruptGrass) {
        tiles[index] = TileType.CrimsonGrass;
      } else if (tile === TileType.Ebonstone) {
        tiles[index] = TileType.Crimstone;
      } else if (tile === TileType.DemoniteOre) {
        tiles[index] = TileType.CrimtaneOre;
      }
    }
  }

  return world;
}

/**
 * Blesses an existing world with Hardmode Mythril and Adamantite ore veins
 * after defeating the Wall of Flesh. Deterministic per world seed and only
 * replaces plain underground Stone tiles.
 */
export function blessWorldWithHardmodeOres(world: WorldData): {
  mythrilPlaced: number;
  adamantitePlaced: number;
} {
  const rng = mulberry32(((world.seed || 2026) ^ 0x517cc1b7) >>> 0);
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const maxX = Math.max(4, world.width - 4);

  const placeHardmodeOre = (
    tileType: TileType.MythrilOre | TileType.AdamantiteOre,
    minDepthBelowSurface: number,
    maxY: number,
    targetTiles: number,
    minVein: number,
    maxVein: number,
  ): number => {
    let placed = 0;
    let attempts = 0;
    const maxAttempts = targetTiles * 12;

    while (placed < targetTiles && attempts < maxAttempts) {
      attempts += 1;
      const startX = 3 + Math.floor(rng() * (maxX - 3));
      const surfaceY = world.surfaceHeights[startX] ?? 232;
      const minY = Math.min(maxY - 2, surfaceY + minDepthBelowSurface);
      if (minY >= maxY) continue;
      const startY = minY + Math.floor(rng() * (maxY - minY));

      if (getTile(world, startX, startY) !== TileType.Stone) {
        continue;
      }

      const veinSize = minVein + Math.floor(rng() * (maxVein - minVein + 1));
      let vx = startX;
      let vy = startY;
      for (let step = 0; step < veinSize * 3 && placed < targetTiles; step += 1) {
        if (
          vx >= 2 &&
          vx < world.width - 2 &&
          vy >= minY &&
          vy < maxY &&
          getTile(world, vx, vy) === TileType.Stone
        ) {
          setTile(world, vx, vy, tileType);
          placed += 1;
        }
        vx += Math.floor(rng() * 3) - 1;
        vy += Math.floor(rng() * 3) - 1;
      }
    }

    return placed;
  };

  const mythrilPlaced = placeHardmodeOre(
    TileType.MythrilOre,
    45,
    Math.max(60, underworldStart - 30),
    420,
    4,
    8,
  );
  const adamantitePlaced = placeHardmodeOre(
    TileType.AdamantiteOre,
    140,
    Math.max(80, underworldStart - 12),
    320,
    4,
    7,
  );

  return { mythrilPlaced, adamantitePlaced };
}
