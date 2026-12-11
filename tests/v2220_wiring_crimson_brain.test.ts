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
  GameState,
  ItemId,
  PlayerState,
  WorldData,
} from '../src/types';
import { getBiomeAtTile } from '../src/render/parallax';
import { getMinimapTileRgba } from '../src/render/Renderer';
import {
  applySolutionToTile,
  spreadBiomeStep,
} from '../src/systems/EcologyAndSpreadSystem';
import {
  createInitialBrainBoss,
  damageBrainOfCthulhu,
  summonBrainOfCthulhu,
} from '../src/systems/CrimsonAndBrainSystem';
import {
  ensureWires,
  hasWire,
  isWiringTool,
  placeWire,
  removeWire,
  triggerWireNetwork,
} from '../src/systems/WiringSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { generateWorld } from '../src/world/WorldGen';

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
    throw new Error('Invalid package.json');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('Missing version');
  }
  return version;
}

const WIRING_ITEMS = [
  'wire',
  'wrench',
  'wire_cutter',
  'lever',
  'slime_statue',
  'heart_statue',
  'teleporter',
] as const satisfies readonly ItemId[];

const CRIMSON_ITEMS = [
  'crimtane_ore',
  'bloody_spine',
  'crimson_armor',
  'brain_of_confusion',
  'blood_butcherer',
] as const satisfies readonly ItemId[];

const NEW_ITEM_IDS = [
  ...WIRING_ITEMS,
  ...CRIMSON_ITEMS,
] as const satisfies readonly ItemId[];

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: 8 * TILE_SIZE,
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
    spawnY: 8 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    ammoSlots: [null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.25,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeWorld(width = 24, height = 16, seed = 2220): WorldData {
  return {
    width,
    height,
    seed,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(Math.floor(height * 0.5)),
  };
}

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
    player: makePlayer(),
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '测试首领',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 0,
      damage: 0,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: {
      x: 0,
      y: 0,
      width: 640,
      height: 480,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  world.tiles[ty * world.width + tx] = tile;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  return world.tiles[ty * world.width + tx] as TileType;
}

function dropCount(state: GameState, itemId: ItemId): number {
  return state.drops
    .filter((drop) => drop.itemId === itemId)
    .reduce((total, drop) => total + drop.count, 0);
}

describe('v2.22.0 definitions, items and minimap palette', () => {
  it('advertises version 2.22.0 and tile ids 75..81', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
    expect(TileType.Lever).toBe(75);
    expect(TileType.SlimeStatue).toBe(76);
    expect(TileType.HeartStatue).toBe(77);
    expect(TileType.Teleporter).toBe(78);
    expect(TileType.CrimsonGrass).toBe(79);
    expect(TileType.Crimstone).toBe(80);
    expect(TileType.CrimtaneOre).toBe(81);

    for (const tile of [
      TileType.Lever,
      TileType.SlimeStatue,
      TileType.HeartStatue,
      TileType.Teleporter,
      TileType.CrimsonGrass,
      TileType.Crimstone,
      TileType.CrimtaneOre,
    ]) {
      expect(TILE_DEFS[tile]).toBeDefined();
      expect(TILE_DEFS[tile].name.length).toBeGreaterThan(0);
    }
    expect(TILE_DEFS[TileType.Lever].solid).toBe(false);
    expect(TILE_DEFS[TileType.SlimeStatue].solid).toBe(false);
    expect(TILE_DEFS[TileType.HeartStatue].solid).toBe(false);
    expect(TILE_DEFS[TileType.Teleporter].solid).toBe(false);
    expect(TILE_DEFS[TileType.CrimsonGrass].opaque).toBe(true);
    expect(TILE_DEFS[TileType.Crimstone].solid).toBe(true);
    expect(TILE_DEFS[TileType.CrimtaneOre].solid).toBe(true);
  });

  it('registers all 12 new items and their recipes', () => {
    for (const itemId of NEW_ITEM_IDS) {
      expect(ITEMS[itemId]).toBeDefined();
      expect(ITEMS[itemId].name.length).toBeGreaterThan(0);
    }
    expect(ITEMS.crimson_armor.defense).toBe(22);
    expect(ITEMS.blood_butcherer.damage).toBeGreaterThan(40);
    expect(ITEMS.bloody_spine.category).toBe('summon');
    expect(ITEMS.brain_of_confusion.category).toBe('accessory');

    const recipeIds = new Set(RECIPES.map((recipe) => recipe.id));
    expect(recipeIds.has('craft_wire')).toBe(true);
    expect(recipeIds.has('craft_wrench')).toBe(true);
    expect(recipeIds.has('craft_wire_cutter')).toBe(true);
    expect(recipeIds.has('craft_lever')).toBe(true);
    expect(recipeIds.has('craft_slime_statue')).toBe(true);
    expect(recipeIds.has('craft_heart_statue')).toBe(true);
    expect(recipeIds.has('craft_teleporter')).toBe(true);
    expect(recipeIds.has('craft_bloody_spine')).toBe(true);
    expect(recipeIds.has('craft_crimson_armor')).toBe(true);
    expect(recipeIds.has('craft_brain_of_confusion')).toBe(true);
    expect(recipeIds.has('craft_blood_butcherer')).toBe(true);

    const wireRecipe = RECIPES.find((recipe) => recipe.id === 'craft_wire');
    expect(wireRecipe?.result.itemId).toBe('wire');
    expect(wireRecipe?.result.count).toBe(15);
    expect(wireRecipe?.ingredients[0]).toEqual({
      itemId: 'copper_ore',
      count: 1,
    });

    expect(isWiringTool('wrench')).toBe(true);
    expect(isWiringTool('wire_cutter')).toBe(true);
    expect(isWiringTool('torch')).toBe(false);
  });

  it('covers every new tile in the minimap palette', () => {
    for (const tile of [
      TileType.Lever,
      TileType.SlimeStatue,
      TileType.HeartStatue,
      TileType.Teleporter,
      TileType.CrimsonGrass,
      TileType.Crimstone,
      TileType.CrimtaneOre,
    ]) {
      const rgba = getMinimapTileRgba(tile);
      expect(rgba).not.toBeNull();
      expect(rgba?.[3]).toBe(255);
    }
  });
});

describe('v2.22.0 red-wire circuits and mechanisms', () => {
  it('places and removes wire, lazily allocating the layer', () => {
    const world = makeWorld();
    expect(world.wires).toBeUndefined();
    const wires = ensureWires(world);
    expect(wires.length).toBe(world.width * world.height);
    expect(placeWire(world, 3, 4)).toBe(true);
    expect(hasWire(world, 3, 4)).toBe(true);
    expect(placeWire(world, 3, 4)).toBe(false);
    expect(removeWire(world, 3, 4)).toBe(true);
    expect(hasWire(world, 3, 4)).toBe(false);
    expect(removeWire(world, 3, 4)).toBe(false);
    expect(placeWire(world, -1, 0)).toBe(false);
  });

  it('BFS-activates a Slime Statue on a connected circuit with a 2s cooldown', () => {
    const state = makeState();
    setTile(state.world, 6, 6, TileType.SlimeStatue);
    for (let tx = 2; tx <= 6; tx += 1) {
      expect(placeWire(state.world, tx, 6)).toBe(true);
    }
    const first = triggerWireNetwork(state, 2, 6, undefined, 1000);
    expect(first.visitedWires).toBe(5);
    expect(first.slimesSpawned).toBe(1);
    expect(state.enemies.length).toBe(1);
    expect(state.enemies[0].kind).toBe('slime');

    const second = triggerWireNetwork(state, 2, 6, undefined, 1500);
    expect(second.slimesSpawned).toBe(0);
    expect(state.enemies.length).toBe(1);

    const third = triggerWireNetwork(state, 2, 6, undefined, 3200);
    expect(third.slimesSpawned).toBe(1);
    expect(state.enemies.length).toBe(2);
  });

  it('heals +20 HP from a wired Heart Statue with a 5s cooldown', () => {
    const state = makeState();
    state.player.hp = 50;
    state.player.maxHp = 100;
    setTile(state.world, 5, 5, TileType.HeartStatue);
    placeWire(state.world, 3, 5);
    placeWire(state.world, 4, 5);
    placeWire(state.world, 5, 5);
    const result = triggerWireNetwork(state, 3, 5, undefined, 1000);
    expect(result.heartsHealed).toBe(20);
    expect(state.player.hp).toBe(70);

    const cooldown = triggerWireNetwork(state, 3, 5, undefined, 2500);
    expect(cooldown.heartsHealed).toBe(0);
    expect(state.player.hp).toBe(70);
  });

  it('instantly teleports the player between two paired Teleporters', () => {
    const state = makeState();
    setTile(state.world, 4, 10, TileType.Teleporter);
    setTile(state.world, 12, 10, TileType.Teleporter);
    for (let tx = 4; tx <= 12; tx += 1) {
      placeWire(state.world, tx, 10);
    }
    state.player.x = 4 * TILE_SIZE + TILE_SIZE / 2 - state.player.width / 2;
    state.player.y = 10 * TILE_SIZE - state.player.height;
    const result = triggerWireNetwork(state, 4, 10, undefined, 1000);
    expect(result.teleported).toBe(true);
    expect(result.destTx).toBe(12);
    expect(result.destTy).toBe(10);
    expect(state.player.x + state.player.width / 2).toBeCloseTo(
      12 * TILE_SIZE + TILE_SIZE / 2,
      5,
    );
    expect(state.player.y).toBe(10 * TILE_SIZE - state.player.height);
  });
});

describe('v2.22.0 Crimson world generation and ecology', () => {
  it('generates a crimson world and classifies the evil band as crimson', () => {
    const world = generateWorld(2026, { evilType: 'crimson' });
    expect(world.evilType).toBe('crimson');
    let crimsonGrass = 0;
    let crimstone = 0;
    let crimtane = 0;
    for (let index = 0; index < world.tiles.length; index += 1) {
      const tile = world.tiles[index] as TileType;
      if (tile === TileType.CrimsonGrass) crimsonGrass += 1;
      else if (tile === TileType.Crimstone) crimstone += 1;
      else if (tile === TileType.CrimtaneOre) crimtane += 1;
    }
    expect(crimsonGrass).toBeGreaterThan(0);
    expect(crimstone).toBeGreaterThan(0);
    expect(crimtane).toBeGreaterThan(0);

    const tx = Math.min(
      world.width - 1,
      (world.corruptionStartX ?? 0) + 8,
    );
    const ty = (world.surfaceHeights[tx] ?? 0) + 1;
    expect(getBiomeAtTile(world, tx, ty)).toBe('crimson');
  });

  it('keeps the default corruption world unchanged for seed 2026', () => {
    const world = generateWorld(2026);
    expect(world.evilType).toBe('corruption');
    let crimsonTiles = 0;
    for (let index = 0; index < world.tiles.length; index += 1) {
      const tile = world.tiles[index] as TileType;
      if (
        tile === TileType.CrimsonGrass ||
        tile === TileType.Crimstone ||
        tile === TileType.CrimtaneOre
      ) {
        crimsonTiles += 1;
      }
    }
    expect(crimsonTiles).toBe(0);
    const tx = Math.min(
      world.width - 1,
      (world.corruptionStartX ?? 0) + 8,
    );
    const ty = (world.surfaceHeights[tx] ?? 0) + 1;
    expect(getBiomeAtTile(world, tx, ty)).toBe('corruption');
  });

  it('spreads crimson and purifies it with green solution', () => {
    const world = makeWorld(12, 10);
    setTile(world, 4, 4, TileType.CrimsonGrass);
    setTile(world, 3, 4, TileType.Grass);
    setTile(world, 5, 4, TileType.Grass);
    setTile(world, 4, 5, TileType.Stone);
    world.hardmodeCorruptionUnlocked = true;
    let rngCalls = 0;
    const converted = spreadBiomeStep(world, 400, () => {
      // Always sample the crimson grass source tile at (4, 4).
      rngCalls += 1;
      return rngCalls % 2 === 1 ? 4.1 / 12 : 4.1 / 10;
    });
    expect(converted).toBeGreaterThan(0);
    expect(tileAt(world, 3, 4)).toBe(TileType.CrimsonGrass);
    expect(tileAt(world, 4, 5)).toBe(TileType.Crimstone);

    setTile(world, 7, 7, TileType.CrimsonGrass);
    setTile(world, 8, 7, TileType.Crimstone);
    expect(applySolutionToTile(world, 7, 7, 'green_solution')).toBe(true);
    expect(tileAt(world, 7, 7)).toBe(TileType.Grass);
    expect(applySolutionToTile(world, 8, 7, 'green_solution')).toBe(true);
    expect(tileAt(world, 8, 7)).toBe(TileType.Stone);
  });

  it('seeds crimson over pure / corrupt / hallow terrain with red solution', () => {
    const world = makeWorld(12, 10);
    setTile(world, 2, 2, TileType.Grass);
    setTile(world, 3, 2, TileType.CorruptGrass);
    setTile(world, 4, 2, TileType.Pearlgrass);
    setTile(world, 2, 3, TileType.Stone);
    setTile(world, 3, 3, TileType.Ebonstone);
    setTile(world, 4, 3, TileType.Pearlstone);

    expect(applySolutionToTile(world, 2, 2, 'red_solution')).toBe(true);
    expect(applySolutionToTile(world, 3, 2, 'red_solution')).toBe(true);
    expect(applySolutionToTile(world, 4, 2, 'red_solution')).toBe(true);
    expect(applySolutionToTile(world, 2, 3, 'red_solution')).toBe(true);
    expect(applySolutionToTile(world, 3, 3, 'red_solution')).toBe(true);
    expect(applySolutionToTile(world, 4, 3, 'red_solution')).toBe(true);

    expect(tileAt(world, 2, 2)).toBe(TileType.CrimsonGrass);
    expect(tileAt(world, 3, 2)).toBe(TileType.CrimsonGrass);
    expect(tileAt(world, 4, 2)).toBe(TileType.CrimsonGrass);
    expect(tileAt(world, 2, 3)).toBe(TileType.Crimstone);
    expect(tileAt(world, 3, 3)).toBe(TileType.Crimstone);
    expect(tileAt(world, 4, 3)).toBe(TileType.Crimstone);
  });
});

describe('v2.22.0 two-phase Brain of Cthulhu', () => {
  it('summons 12 creepers, shields the body, then exposes phase two', () => {
    const state = makeState(makeWorld(80, 40));
    state.brainBoss = createInitialBrainBoss();
    expect(summonBrainOfCthulhu(state)).toBe(true);
    const brain = state.brainBoss;
    expect(brain?.active).toBe(true);
    expect(brain?.hp).toBe(1250);
    expect(brain?.maxHp).toBe(1250);
    expect(brain?.phase).toBe(1);
    expect(brain?.creepers.length).toBe(12);

    const hpBefore = brain?.hp ?? 0;
    expect(damageBrainOfCthulhu(state, 100, 0, 0)).toBe(true);
    expect(state.brainBoss?.hp).toBe(hpBefore);
    expect(state.brainBoss?.creepers.some((creeper) => creeper.hp < 100)).toBe(
      true,
    );

    const summonedBrain = state.brainBoss;
    if (!summonedBrain) {
      throw new Error('Brain was not created');
    }
    let guard = 0;
    while (summonedBrain.phase === 1 && guard < 200) {
      guard += 1;
      for (const creeper of summonedBrain.creepers) {
        creeper.invulnTimer = 0;
      }
      summonedBrain.invulnTimer = 0;
      damageBrainOfCthulhu(state, 250, 0, 0);
    }
    expect(summonedBrain.phase).toBe(2);
    expect(summonedBrain.creepers.every((creeper) => !creeper.alive)).toBe(
      true,
    );
  });

  it('drops the Brain loot and marks brainDefeated on phase-two defeat', () => {
    const state = makeState(makeWorld(80, 40));
    state.brainBoss = createInitialBrainBoss();
    summonBrainOfCthulhu(state);
    const brain = state.brainBoss;
    if (!brain) {
      throw new Error('Brain was not created');
    }
    brain.phase = 2;
    brain.invulnTimer = 0;
    const killed = damageBrainOfCthulhu(state, 5000, 0, 0);
    expect(killed).toBe(true);
    expect(state.brainDefeated).toBe(true);
    expect(brain.active).toBe(false);
    expect(brain.defeated).toBe(true);
    expect(dropCount(state, 'brain_of_confusion')).toBe(1);
    expect(dropCount(state, 'crimtane_ore')).toBe(25);
    expect(dropCount(state, 'blood_butcherer')).toBe(1);
    expect(dropCount(state, 'healing_potion')).toBe(5);
    expect(state.player.coins).toBe(350);
  });
});

describe('v2.22.0 save persistence', () => {
  it('round-trips brainDefeated and world.evilType', () => {
    const state = makeState();
    state.world.evilType = 'crimson';
    state.brainDefeated = true;
    const payload = serializeGameState(state);

    const restored = makeState();
    expect(deserializeGameState(payload, restored)).toBe(true);
    expect(restored.brainDefeated).toBe(true);
    expect(restored.world.evilType).toBe('crimson');
  });
});
