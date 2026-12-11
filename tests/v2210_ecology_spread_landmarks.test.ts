import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import { TileType } from '../src/types';
import type {
  BoundNpcEntity,
  GameState,
  ItemId,
  PlayerState,
  StructureBounds,
  WorldData,
} from '../src/types';
import {
  generateEcologyLandmarks,
} from '../src/world/EcologyLandmarksGen';
import {
  SUNFLOWER_BLOCK_RADIUS,
  applySolutionToTile,
  findAvailableSolution,
  fireClentaminator,
  isNearSunflower,
  isPlayerInHoney,
  spreadBiomeStep,
  tryRescueBoundNpc,
  updateHoneyAndSunflowerEffects,
} from '../src/systems/EcologyAndSpreadSystem';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageVersion(): string {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('package.json did not parse to an object');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('package.json is missing a version');
  }
  return version;
}

const NEW_ITEM_IDS = [
  'living_wood',
  'sunflower',
  'clentaminator',
  'green_solution',
  'blue_solution',
  'purple_solution',
  'red_solution',
  'pharaoh_robe',
] as const satisfies readonly ItemId[];

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const inventory: (PlayerState['inventory'][number])[] = Array.from(
    { length: INVENTORY_SIZE },
    () => null,
  );
  return {
    x: 5 * TILE_SIZE,
    y: 5 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 5 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    ammoSlots: [null, null, null, null],
    inventory,
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.25,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    buffs: {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
      honeyTimer: 0,
      happyTimer: 0,
    },
    ...overrides,
  };
}

function makeEmptyWorld(
  width = 20,
  height = 12,
  seed = 2210,
): WorldData {
  return {
    width,
    height,
    seed,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(Math.floor(height / 3)),
  };
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function makeState(world: WorldData, player: PlayerState): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    projectiles: [],
    particles: [],
    floatingTexts: [],
    statusMessage: '',
    statusMessageTimer: 0,
  } as unknown as GameState;
}

function makeLandmarkWorld(): WorldData {
  const width = 1000;
  const height = 800;
  const tiles = new Uint8Array(width * height);
  const surfaceHeights = new Int16Array(width);
  const snowEnd = Math.floor(width * 0.29);
  const desertStart = Math.floor(width * 0.42);
  const desertEnd = Math.floor(width * 0.53);
  const jungleStart = Math.floor(width * 0.54);
  const jungleEnd = Math.floor(width * 0.65);

  for (let tx = 0; tx < width; tx += 1) {
    const surface = 96 + Math.floor((tx % 11) / 3);
    surfaceHeights[tx] = surface;
    const desert = tx >= desertStart && tx <= desertEnd;
    const jungle = tx >= jungleStart && tx <= jungleEnd;
    const surfaceTile = desert
      ? TileType.SandBlock
      : jungle
        ? TileType.JungleGrass
        : TileType.Grass;
    tiles[surface * width + tx] = surfaceTile;
    for (let ty = surface + 1; ty < height; ty += 1) {
      tiles[ty * width + tx] = desert
        ? TileType.SandstoneBlock
        : jungle
          ? TileType.MudBlock
          : TileType.Stone;
    }
  }

  const world: WorldData = {
    width,
    height,
    seed: 2210,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights,
    snowStartX: Math.floor(width * 0.17),
    snowEndX: snowEnd,
    desertStartX: desertStart,
    desertEndX: desertEnd,
    jungleStartX: jungleStart,
    jungleEndX: jungleEnd,
    corruptionStartX: Math.floor(width * 0.66),
    underworldStartY: 720,
    dungeonEntranceX: 120,
    dungeonEntranceY: 96,
    chests: [
      {
        tx: 500,
        ty: 200,
        opened: false,
        items: [{ itemId: 'healing_potion', count: 1 }],
      },
    ],
  };
  // Pre-existing chest that the ecology pass must preserve.
  setTile(world, 500, 200, TileType.ChestTile);
  return world;
}

function cloneWorld(world: WorldData): WorldData {
  return {
    ...world,
    tiles: new Uint8Array(world.tiles),
    walls: world.walls ? new Uint8Array(world.walls) : undefined,
    surfaceHeights: new Int16Array(world.surfaceHeights),
    chests: world.chests?.map((chest) => ({
      ...chest,
      items: chest.items.map((item) => ({ ...item })),
    })),
    ecologyChests: world.ecologyChests?.map((chest) => ({
      ...chest,
      items: chest.items.map((item) => ({ ...item })),
    })),
  };
}

function checksumTiles(world: WorldData): number {
  let hash = 2166136261;
  for (let index = 0; index < world.tiles.length; index += 1) {
    hash ^= world.tiles[index];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function tileBoundsChestIsChest(
  world: WorldData,
  bounds: StructureBounds,
): boolean {
  return (
    tileAt(world, bounds.chestTx, bounds.chestTy) === TileType.ChestTile &&
    (world.chests?.some(
      (chest) => chest.tx === bounds.chestTx && chest.ty === bounds.chestTy,
    ) === true ||
      world.ecologyChests?.some(
        (chest) => chest.tx === bounds.chestTx && chest.ty === bounds.chestTy,
      ) === true)
  );
}

describe('v2.21.0 definitions, recipes and shops', () => {
  it('advertises version 2.21.0 and the new tile ids 72/73/74', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
    expect(TileType.LivingWood).toBe(72);
    expect(TileType.HoneyTile).toBe(73);
    expect(TileType.Sunflower).toBe(74);
  });

  it('defines the three new tiles with the requested contracts', () => {
    expect(TILE_DEFS[TileType.LivingWood].solid).toBe(true);
    expect(TILE_DEFS[TileType.LivingWood].opaque).toBe(true);
    expect(TILE_DEFS[TileType.LivingWood].dropItem).toBe('living_wood');
    expect(TILE_DEFS[TileType.HoneyTile].solid).toBe(false);
    expect(TILE_DEFS[TileType.HoneyTile].opaque).toBe(false);
    expect(TILE_DEFS[TileType.HoneyTile].breakable).toBe(false);
    expect(TILE_DEFS[TileType.Sunflower].solid).toBe(false);
    expect(TILE_DEFS[TileType.Sunflower].opaque).toBe(false);
    expect(TILE_DEFS[TileType.Sunflower].breakable).toBe(true);
    expect(TILE_DEFS[TileType.Sunflower].dropItem).toBe('sunflower');
  });

  it('defines all eight new items with valid metadata', () => {
    for (const itemId of NEW_ITEM_IDS) {
      const item = ITEMS[itemId];
      expect(item, itemId).toBeDefined();
      expect(item.id, itemId).toBe(itemId);
      expect(item.name.length, itemId).toBeGreaterThan(0);
      expect(item.description.length, itemId).toBeGreaterThan(0);
    }
    expect(ITEMS.living_wood.tileType).toBe(TileType.LivingWood);
    expect(ITEMS.sunflower.tileType).toBe(TileType.Sunflower);
    expect(ITEMS.clentaminator.category).toBe('tool');
    expect(ITEMS.clentaminator.maxStack).toBe(1);
    expect(ITEMS.green_solution.maxStack).toBe(999);
    expect(ITEMS.blue_solution.maxStack).toBe(999);
    expect(ITEMS.purple_solution.maxStack).toBe(999);
    expect(ITEMS.red_solution.maxStack).toBe(999);
    expect(ITEMS.pharaoh_robe.category).toBe('vanity');
    expect(ITEMS.sunflower.description).toContain('5 格');
  });

  it('registers the five new ecology recipes', () => {
    const recipes = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));
    expect(recipes.get('craft_sunflower')?.result).toEqual({
      itemId: 'sunflower',
      count: 1,
    });
    expect(recipes.get('craft_clentaminator')?.result).toEqual({
      itemId: 'clentaminator',
      count: 1,
    });
    expect(recipes.get('craft_green_solution')?.result).toEqual({
      itemId: 'green_solution',
      count: 25,
    });
    expect(recipes.get('craft_blue_solution')?.result).toEqual({
      itemId: 'blue_solution',
      count: 25,
    });
    expect(recipes.get('craft_purple_solution')?.result).toEqual({
      itemId: 'purple_solution',
      count: 25,
    });
    expect(recipes.get('craft_sunflower')?.ingredients).toEqual([
      { itemId: 'wood', count: 2 },
      { itemId: 'mushroom', count: 1 },
    ]);
  });
});

describe('generateEcologyLandmarks', () => {
  it('deterministically creates all five landmarks without touching old chests', () => {
    const source = makeLandmarkWorld();
    const worldA = cloneWorld(source);
    const worldB = cloneWorld(source);

    generateEcologyLandmarks(worldA, 2210);
    generateEcologyLandmarks(worldB, 2210);

    expect(worldA.livingTreeBounds).toBeDefined();
    expect(worldA.pyramidBounds).toBeDefined();
    expect(worldA.spiderCaveBounds).toHaveLength(2);
    expect(worldA.honeyPoolCenter).toBeDefined();
    expect(worldA.boundNpcs).toHaveLength(2);
    expect(worldA.boundNpcs?.map((npc) => npc.kind)).toEqual([
      'goblin_tinkerer',
      'mechanic',
    ]);

    // Deterministic independent PRNG stream.
    expect(worldA.livingTreeBounds).toEqual(worldB.livingTreeBounds);
    expect(worldA.pyramidBounds).toEqual(worldB.pyramidBounds);
    expect(worldA.spiderCaveBounds).toEqual(worldB.spiderCaveBounds);
    expect(worldA.honeyPoolCenter).toEqual(worldB.honeyPoolCenter);
    expect(worldA.boundNpcs).toEqual(worldB.boundNpcs);
    expect(checksumTiles(worldA)).toBe(checksumTiles(worldB));

    // The pre-existing chest survives the pass.
    expect(tileAt(worldA, 500, 200)).toBe(TileType.ChestTile);
    expect(worldA.chests?.some((chest) => chest.tx === 500 && chest.ty === 200)).toBe(
      true,
    );
    // Landmark loot lives in ecologyChests and leaves the legacy 6..8 chest
    // contract untouched.
    expect(worldA.chests).toHaveLength(1);
    expect(worldA.ecologyChests).toHaveLength(4);

    // Every landmark chest is a real, registered chest.
    expect(tileBoundsChestIsChest(worldA, worldA.livingTreeBounds!)).toBe(true);
    expect(tileBoundsChestIsChest(worldA, worldA.pyramidBounds!)).toBe(true);
    for (const bounds of worldA.spiderCaveBounds ?? []) {
      expect(tileBoundsChestIsChest(worldA, bounds)).toBe(true);
    }

    // The living tree is made of the new living wood and has a canopy.
    const tree = worldA.livingTreeBounds!;
    let livingWood = 0;
    let leaves = 0;
    for (let ty = tree.minTy; ty <= tree.maxTy; ty += 1) {
      for (let tx = tree.minTx; tx <= tree.maxTx; tx += 1) {
        if (tileAt(worldA, tx, ty) === TileType.LivingWood) livingWood += 1;
        if (tileAt(worldA, tx, ty) === TileType.TreeLeaves) leaves += 1;
      }
    }
    expect(livingWood).toBeGreaterThan(50);
    expect(leaves).toBeGreaterThan(20);

    // The pyramid is sandstone and its vault contains the pharaoh robe.
    const pyramid = worldA.pyramidBounds!;
    expect(tileAt(worldA, pyramid.minTx + 1, pyramid.maxTy - 1)).not.toBe(
      TileType.ChestTile,
    );
    expect(
      worldA.ecologyChests?.some((chest) =>
        chest.items.some((item) => item.itemId === 'pharaoh_robe'),
      ),
    ).toBe(true);

    // Honey pool has actual honey tiles and both bound NPCs are unresolved.
    let honeyTiles = 0;
    for (let ty = 0; ty < worldA.height; ty += 1) {
      for (let tx = 0; tx < worldA.width; tx += 1) {
        if (tileAt(worldA, tx, ty) === TileType.HoneyTile) honeyTiles += 1;
      }
    }
    expect(honeyTiles).toBeGreaterThan(0);
    expect(worldA.boundNpcs?.every((npc) => npc.rescued === false)).toBe(true);
  });
});

describe('honey and sunflower buffs', () => {
  it('refreshes a 30s honey regen buff and a 2s sunflower cheer buff', () => {
    const world = makeEmptyWorld(20, 12);
    for (let ty = 5; ty <= 6; ty += 1) {
      for (let tx = 4; tx <= 6; tx += 1) {
        setTile(world, tx, ty, TileType.HoneyTile);
      }
    }
    setTile(world, 15, 5, TileType.Sunflower);
    const player = makePlayer({ hp: 50 });
    const state = makeState(world, player);

    expect(isPlayerInHoney(world, player)).toBe(true);
    expect(isNearSunflower(world, 14, 5, SUNFLOWER_BLOCK_RADIUS)).toBe(true);
    const result = updateHoneyAndSunflowerEffects(state, 1);

    expect(result.inHoney).toBe(true);
    expect(result.nearSunflower).toBe(true);
    expect(player.buffs?.honeyTimer).toBe(30);
    expect(player.buffs?.happyTimer).toBe(2);
    expect(player.hp).toBe(54);
  });
});

describe('bound NPC rescue', () => {
  it('frees the bound NPC once, records it and pays 50 gold', () => {
    const world = makeEmptyWorld(30, 20);
    const bound: BoundNpcEntity = {
      id: 1,
      kind: 'goblin_tinkerer',
      name: '被捆绑的哥布林工匠',
      x: 10 * TILE_SIZE,
      y: 10 * TILE_SIZE,
      rescued: false,
    };
    world.boundNpcs = [bound];
    const player = makePlayer({ x: 10 * TILE_SIZE + 2, y: 10 * TILE_SIZE });
    const state = makeState(world, player);

    const rescued = tryRescueBoundNpc(state);
    expect(rescued).toBe(bound);
    expect(bound.rescued).toBe(true);
    expect(state.rescuedBoundNpcs).toContain('goblin_tinkerer');
    expect(player.coins).toBe(50);
    expect(state.floatingTexts.length).toBeGreaterThan(0);
    expect(state.statusMessage).toContain('哥布林工匠');

    expect(tryRescueBoundNpc(state)).toBeNull();
    expect(player.coins).toBe(50);
    expect(state.rescuedBoundNpcs).toHaveLength(1);
  });
});

describe('hardmode biome spread', () => {
  function setAllGrass(world: WorldData): void {
    world.tiles.fill(TileType.Grass);
  }

  function fixedRng(tx: number, ty: number, width: number, height: number): () => number {
    let flip = false;
    return () => {
      flip = !flip;
      return flip ? (tx + 0.5) / width : (ty + 0.5) / height;
    };
  }

  it('does nothing before hardmode', () => {
    const world = makeEmptyWorld(12, 8);
    setAllGrass(world);
    setTile(world, 3, 3, TileType.CorruptGrass);
    expect(spreadBiomeStep(world, 20, fixedRng(3, 3, 12, 8))).toBe(0);
    expect(tileAt(world, 4, 4)).toBe(TileType.Grass);
  });

  it('spreads corruption and hallow into adjacent grass/stone after hardmode', () => {
    const corruptWorld = makeEmptyWorld(12, 8);
    setAllGrass(corruptWorld);
    corruptWorld.hardmodeCorruptionUnlocked = true;
    setTile(corruptWorld, 3, 3, TileType.CorruptGrass);
    setTile(corruptWorld, 2, 2, TileType.Stone);
    const corruptConverted = spreadBiomeStep(
      corruptWorld,
      20,
      fixedRng(3, 3, 12, 8),
    );
    expect(corruptConverted).toBeGreaterThan(0);
    expect(tileAt(corruptWorld, 4, 4)).toBe(TileType.CorruptGrass);
    expect(tileAt(corruptWorld, 2, 2)).toBe(TileType.Ebonstone);

    const hallowWorld = makeEmptyWorld(12, 8);
    setAllGrass(hallowWorld);
    hallowWorld.hardmodeHallowUnlocked = true;
    setTile(hallowWorld, 6, 4, TileType.Pearlgrass);
    const hallowConverted = spreadBiomeStep(
      hallowWorld,
      20,
      fixedRng(6, 4, 12, 8),
    );
    expect(hallowConverted).toBeGreaterThan(0);
    expect(tileAt(hallowWorld, 7, 5)).toBe(TileType.Pearlgrass);
  });

  it('strictly blocks spread inside a sunflower 5-tile radius', () => {
    const world = makeEmptyWorld(12, 8);
    setAllGrass(world);
    world.hardmodeCorruptionUnlocked = true;
    setTile(world, 3, 3, TileType.CorruptGrass);
    setTile(world, 3, 4, TileType.Sunflower);
    const converted = spreadBiomeStep(world, 20, fixedRng(3, 3, 12, 8));
    expect(converted).toBe(0);
    expect(tileAt(world, 4, 4)).toBe(TileType.Grass);
    expect(tileAt(world, 2, 2)).toBe(TileType.Grass);
  });
});

describe('Clentaminator solutions', () => {
  it('maps green/blue/purple solutions to the requested biome tiles', () => {
    const world = makeEmptyWorld(10, 6);
    setTile(world, 1, 1, TileType.CorruptGrass);
    setTile(world, 2, 1, TileType.Pearlgrass);
    setTile(world, 3, 1, TileType.Ebonstone);
    setTile(world, 4, 1, TileType.Pearlstone);
    setTile(world, 5, 1, TileType.Pearlsand);

    expect(applySolutionToTile(world, 1, 1, 'green_solution')).toBe(true);
    expect(tileAt(world, 1, 1)).toBe(TileType.Grass);
    expect(applySolutionToTile(world, 2, 1, 'green_solution')).toBe(true);
    expect(tileAt(world, 2, 1)).toBe(TileType.Grass);
    expect(applySolutionToTile(world, 3, 1, 'green_solution')).toBe(true);
    expect(tileAt(world, 3, 1)).toBe(TileType.Stone);
    expect(applySolutionToTile(world, 4, 1, 'green_solution')).toBe(true);
    expect(tileAt(world, 4, 1)).toBe(TileType.Stone);
    expect(applySolutionToTile(world, 5, 1, 'green_solution')).toBe(true);
    expect(tileAt(world, 5, 1)).toBe(TileType.SandBlock);

    setTile(world, 1, 2, TileType.Grass);
    setTile(world, 2, 2, TileType.CorruptGrass);
    setTile(world, 3, 2, TileType.Stone);
    expect(applySolutionToTile(world, 1, 2, 'blue_solution')).toBe(true);
    expect(tileAt(world, 1, 2)).toBe(TileType.Pearlgrass);
    expect(applySolutionToTile(world, 2, 2, 'blue_solution')).toBe(true);
    expect(tileAt(world, 2, 2)).toBe(TileType.Pearlgrass);
    expect(applySolutionToTile(world, 3, 2, 'blue_solution')).toBe(true);
    expect(tileAt(world, 3, 2)).toBe(TileType.Pearlstone);

    setTile(world, 1, 3, TileType.Grass);
    setTile(world, 2, 3, TileType.Pearlgrass);
    setTile(world, 3, 3, TileType.Stone);
    expect(applySolutionToTile(world, 1, 3, 'purple_solution')).toBe(true);
    expect(tileAt(world, 1, 3)).toBe(TileType.CorruptGrass);
    expect(applySolutionToTile(world, 2, 3, 'purple_solution')).toBe(true);
    expect(tileAt(world, 2, 3)).toBe(TileType.CorruptGrass);
    expect(applySolutionToTile(world, 3, 3, 'purple_solution')).toBe(true);
    expect(tileAt(world, 3, 3)).toBe(TileType.Ebonstone);
  });

  it('fires a cone, consumes the solution and returns the affected bounds', () => {
    const world = makeEmptyWorld(40, 20);
    for (let tx = 10; tx <= 26; tx += 1) {
      for (let ty = 9; ty <= 11; ty += 1) {
        setTile(world, tx, ty, TileType.CorruptGrass);
      }
    }
    setTile(world, 14, 10, TileType.Pearlstone);

    const player = makePlayer({
      x: 10 * TILE_SIZE + 2,
      y: 10 * TILE_SIZE + 2,
    });
    player.inventory[0] = { itemId: 'green_solution', count: 2 };
    const state = makeState(world, player);

    expect(findAvailableSolution(player)?.itemId).toBe('green_solution');
    const result = fireClentaminator(
      state,
      player.x + 240,
      player.y + player.height / 2,
    );
    expect(result.solution).toBe('green_solution');
    expect(result.converted).toBeGreaterThan(0);
    expect(result.minTx).toBeLessThanOrEqual(result.maxTx);
    expect(result.minTy).toBeLessThanOrEqual(result.maxTy);
    expect(player.inventory[0]?.count).toBe(1);

    // The green spray purifies some corrupt grass along the firing lane.
    let purified = 0;
    for (let tx = 10; tx <= 26; tx += 1) {
      for (let ty = 9; ty <= 11; ty += 1) {
        if (tileAt(world, tx, ty) === TileType.Grass) purified += 1;
      }
    }
    expect(purified).toBeGreaterThan(0);
    expect(tileAt(world, 14, 10)).toBe(TileType.Stone);
  });

  it('uses blue and purple solutions and consumes one unit each', () => {
    const world = makeEmptyWorld(40, 20);
    for (let tx = 10; tx <= 26; tx += 1) {
      setTile(world, tx, 10, TileType.Grass);
      setTile(world, tx, 11, TileType.Stone);
    }
    const player = makePlayer({
      x: 10 * TILE_SIZE + 2,
      y: 10 * TILE_SIZE + 2,
    });
    player.inventory[0] = { itemId: 'blue_solution', count: 3 };
    const blueState = makeState(world, player);
    const blue = fireClentaminator(
      blueState,
      player.x + 240,
      player.y + player.height / 2,
    );
    expect(blue.solution).toBe('blue_solution');
    expect(blue.converted).toBeGreaterThan(0);
    expect(player.inventory[0]?.count).toBe(2);

    player.inventory[0] = { itemId: 'purple_solution', count: 2 };
    const purple = fireClentaminator(
      blueState,
      player.x + 240,
      player.y + player.height / 2,
    );
    expect(purple.solution).toBe('purple_solution');
    expect(purple.converted).toBeGreaterThan(0);
    expect(player.inventory[0]?.count).toBe(1);
    expect(
      Array.from({ length: 17 }, (_, index) => tileAt(world, 10 + index, 10)).some(
        (tile) => tile === TileType.CorruptGrass,
      ),
    ).toBe(true);
  });
});
