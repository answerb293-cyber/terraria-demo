import { describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import {
  TileType,
  type EnemyKind,
  type GameState,
  type ItemId,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  getDepthLayerLabel,
  isPointInMushroomBiome,
} from '../src/world/UndergroundGen';
import {
  breakCavePot,
  consumeSpelunkerPotion,
  createCavernEnemy,
  dropCavernEnemyLoot,
  fireGemStaff,
  isCavernEnemyKind,
  isPlayerInCobweb,
  trySpawnCavernEnemy,
  updateCavernEnemyAI,
  updateSpelunkerBuff,
} from '../src/systems/UndergroundSystem';
import { getPlayerDefense } from '../src/systems/InventorySystem';
import { isFramableTerrainTile } from '../src/render/TerrariaVisuals';
import { getMinimapTileRgba } from '../src/render/Renderer';
import {
  SPAWN_CENTER,
  generateWorld,
  getTile,
  setTile,
} from '../src/world/WorldGen';

type CavernKind = 'cave_bat' | 'skeleton' | 'undead_miner';

interface CavernStats {
  hp: number;
  damage: number;
  width: number;
  height: number;
}

const EXPECTED_CAVERN_STATS: Record<CavernKind, CavernStats> = {
  cave_bat: { hp: 28, damage: 11, width: 16, height: 12 },
  skeleton: { hp: 62, damage: 16, width: 14, height: 28 },
  undead_miner: { hp: 78, damage: 19, width: 14, height: 28 },
};

const CAVERN_KINDS: CavernKind[] = ['cave_bat', 'skeleton', 'undead_miner'];

const NEW_ITEM_IDS: ItemId[] = [
  'gold_ore',
  'gem_crystal',
  'glowing_mushroom',
  'cobweb',
  'spelunker_potion',
  'gold_pickaxe',
  'gold_sword',
  'gold_armor',
  'gem_staff',
  'mining_helmet',
  'silk_cloak',
];

const NEW_RECIPE_IDS: string[] = [
  'craft_gold_pickaxe',
  'craft_gold_sword',
  'craft_gold_armor',
  'craft_gem_staff',
  'craft_spelunker_potion',
  'craft_silk_cloak',
  'craft_mining_helmet',
  'craft_healing_from_glowing',
];

const generatedWorld: WorldData = generateWorld(2026);

function makeWorld(
  width: number = 64,
  height: number = 64,
  surfaceY: number = 20,
): WorldData {
  return {
    width,
    height,
    seed: 1800,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(surfaceY),
    chests: [],
    mushroomZones: [],
    caveCabins: [],
    skyIslands: [],
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const base: PlayerState = {
    x: 200,
    y: 200,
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
    spawnX: 200,
    spawnY: 200,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    spelunkerTimer: 0,
  };
  return { ...base, ...overrides };
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayer(),
): GameState {
  return {
    world,
    player,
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
      width: 960,
      height: 540,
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

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let index = 0; index < world.tiles.length; index += 1) {
    if (world.tiles[index] === tile) {
      count += 1;
    }
  }
  return count;
}

function countTileInBounds(
  world: WorldData,
  tile: TileType,
  minTx: number,
  minTy: number,
  maxTx: number,
  maxTy: number,
): number {
  let count = 0;
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) === tile) {
        count += 1;
      }
    }
  }
  return count;
}

describe('v1.8.0 underground tiles, items and recipes', () => {
  it('defines GoldOre and GemOre with the expected solid, light and drop values', () => {
    const gold = TILE_DEFS[TileType.GoldOre];
    expect(gold.solid).toBe(true);
    expect(gold.platform).toBe(false);
    expect(gold.lightEmit).toBe(0.14);
    expect(gold.dropItem).toBe('gold_ore');

    const gem = TILE_DEFS[TileType.GemOre];
    expect(gem.solid).toBe(true);
    expect(gem.platform).toBe(false);
    expect(gem.lightEmit).toBe(0.48);
    expect(gem.dropItem).toBe('gem_crystal');
  });

  it('defines the glowing mushroom grass and mushroom tiles with bioluminescence', () => {
    const grass = TILE_DEFS[TileType.GlowingMushroomGrass];
    expect(grass.solid).toBe(true);
    expect(grass.lightEmit).toBe(0.56);
    expect(grass.dropItem).toBe('mud_block');

    const mushroom = TILE_DEFS[TileType.GlowingMushroom];
    expect(mushroom.solid).toBe(false);
    expect(mushroom.lightEmit).toBe(0.72);
    expect(mushroom.dropItem).toBe('glowing_mushroom');
  });

  it('defines cobwebs and cave pots as non-solid, non-emitting breakables', () => {
    const cobweb = TILE_DEFS[TileType.Cobweb];
    expect(cobweb.solid).toBe(false);
    expect(cobweb.lightEmit).toBe(0);
    expect(cobweb.dropItem).toBe('cobweb');

    const pot = TILE_DEFS[TileType.CavePot];
    expect(pot.solid).toBe(false);
    expect(pot.lightEmit).toBe(0);
    expect(pot.dropItem).toBeNull();
  });

  it('registers all eleven new v1.8.0 items', () => {
    expect(NEW_ITEM_IDS).toHaveLength(11);
    for (const itemId of NEW_ITEM_IDS) {
      const item = ITEMS[itemId];
      expect(item).toBeDefined();
      expect(item.id).toBe(itemId);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.maxStack).toBeGreaterThanOrEqual(1);
    }
    expect(ITEMS.gold_armor.defense).toBe(14);
    expect(ITEMS.mining_helmet.defense).toBe(2);
    expect(ITEMS.silk_cloak.defense).toBe(3);
    expect(ITEMS.gem_staff.manaCost).toBe(9);
    expect(ITEMS.gem_staff.damage).toBe(23);
  });

  it('registers all eight new v1.8.0 crafting recipes', () => {
    expect(NEW_RECIPE_IDS).toHaveLength(8);
    for (const recipeId of NEW_RECIPE_IDS) {
      const recipe = RECIPES.find((entry) => entry.id === recipeId);
      expect(recipe).toBeDefined();
      if (!recipe) {
        throw new Error(`Missing recipe: ${recipeId}`);
      }
      expect(recipe.result.count).toBeGreaterThanOrEqual(1);
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      for (const ingredient of recipe.ingredients) {
        expect(ingredient.count).toBeGreaterThan(0);
        expect(ITEMS[ingredient.itemId]).toBeDefined();
      }
    }
  });

  it('frames only solid ore and mushroom-grass terrain tiles', () => {
    expect(isFramableTerrainTile(TileType.GoldOre)).toBe(true);
    expect(isFramableTerrainTile(TileType.GemOre)).toBe(true);
    expect(isFramableTerrainTile(TileType.GlowingMushroomGrass)).toBe(true);

    expect(isFramableTerrainTile(TileType.GlowingMushroom)).toBe(false);
    expect(isFramableTerrainTile(TileType.Cobweb)).toBe(false);
    expect(isFramableTerrainTile(TileType.CavePot)).toBe(false);
  });

  it('returns valid four-channel minimap RGBA tuples for every new tile', () => {
    const newTiles: TileType[] = [
      TileType.GoldOre,
      TileType.GemOre,
      TileType.GlowingMushroomGrass,
      TileType.GlowingMushroom,
      TileType.Cobweb,
      TileType.CavePot,
    ];
    for (const tile of newTiles) {
      const rgba = getMinimapTileRgba(tile);
      expect(rgba).not.toBeNull();
      if (rgba === null) {
        throw new Error(`Missing minimap color for tile ${tile}`);
      }
      expect(rgba).toHaveLength(4);
      for (const channel of rgba) {
        expect(Number.isInteger(channel)).toBe(true);
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(255);
      }
      expect(rgba[3]).toBe(255);
    }
  });
});

describe('v1.8.0 underground world generation', () => {
  it('is deterministic for identical seeds', () => {
    const first = generateWorld(2026);
    const second = generateWorld(2026);

    expect(first.seed).toBe(2026);
    expect(first.tiles).toEqual(second.tiles);
    expect(first.walls).toEqual(second.walls);
    expect(first.surfaceHeights).toEqual(second.surfaceHeights);
    expect(first.mushroomZones).toEqual(second.mushroomZones);
    expect(first.caveCabins).toEqual(second.caveCabins);
    expect(first.chests).toEqual(second.chests);
  });

  it('carves four to five glowing mushroom zones full of grass and mushrooms', () => {
    const zones = generatedWorld.mushroomZones ?? [];
    expect(zones.length).toBeGreaterThanOrEqual(4);
    expect(zones.length).toBeLessThanOrEqual(5);

    for (const zone of zones) {
      const grass = countTileInBounds(
        generatedWorld,
        TileType.GlowingMushroomGrass,
        zone.minTx,
        zone.minTy,
        zone.maxTx,
        zone.maxTy,
      );
      const mushrooms = countTileInBounds(
        generatedWorld,
        TileType.GlowingMushroom,
        zone.minTx,
        zone.minTy,
        zone.maxTx,
        zone.maxTy,
      );
      expect(grass).toBeGreaterThan(0);
      expect(mushrooms).toBeGreaterThan(0);
    }
  });

  it('builds twelve to sixteen abandoned cave cabins with wood, torches and pots', () => {
    const cabins = generatedWorld.caveCabins ?? [];
    expect(cabins.length).toBeGreaterThanOrEqual(12);
    expect(cabins.length).toBeLessThanOrEqual(16);

    for (const cabin of cabins) {
      const wood = countTileInBounds(
        generatedWorld,
        TileType.Wood,
        cabin.minTx,
        cabin.minTy,
        cabin.maxTx,
        cabin.maxTy,
      );
      const torches = countTileInBounds(
        generatedWorld,
        TileType.Torch,
        cabin.minTx,
        cabin.minTy,
        cabin.maxTx,
        cabin.maxTy,
      );
      const pots = countTileInBounds(
        generatedWorld,
        TileType.CavePot,
        cabin.minTx,
        cabin.minTy,
        cabin.maxTx,
        cabin.maxTy,
      );
      expect(wood).toBeGreaterThan(0);
      expect(torches).toBeGreaterThan(0);
      expect(pots).toBeGreaterThan(0);
    }
  });

  it('scatters gold ore, gem ore, cave pots and cobwebs through the underground', () => {
    expect(countTile(generatedWorld, TileType.GoldOre)).toBeGreaterThan(20);
    expect(countTile(generatedWorld, TileType.GemOre)).toBeGreaterThan(20);
    expect(countTile(generatedWorld, TileType.CavePot)).toBeGreaterThan(40);
    expect(countTile(generatedWorld, TileType.Cobweb)).toBeGreaterThan(20);
  });

  it('preserves the six to eight world chests', () => {
    const chests = generatedWorld.chests ?? [];
    expect(chests.length).toBeGreaterThanOrEqual(6);
    expect(chests.length).toBeLessThanOrEqual(8);
  });

  it('preserves grass across the flat spawn plateau', () => {
    for (let tx = SPAWN_CENTER - 4; tx <= SPAWN_CENTER + 4; tx += 1) {
      const surface = generatedWorld.surfaceHeights[tx];
      expect(getTile(generatedWorld, tx, surface)).toBe(TileType.Grass);
    }
  });
});

describe('v1.8.0 depth layers and mushroom biome detection', () => {
  it('detects points inside and outside mushroom biomes', () => {
    const zones = generatedWorld.mushroomZones ?? [];
    expect(zones.length).toBeGreaterThan(0);
    const zone = zones[0];
    const centerX = Math.floor((zone.minTx + zone.maxTx) / 2);
    const centerY = Math.floor((zone.minTy + zone.maxTy) / 2);

    expect(isPointInMushroomBiome(generatedWorld, centerX, centerY)).toBe(true);
    expect(isPointInMushroomBiome(generatedWorld, 1, 1)).toBe(false);
  });

  it('labels surface, shallow, deep, mushroom and underworld layers', () => {
    const tx = 2;
    const surface = generatedWorld.surfaceHeights[tx];
    const underworldY =
      generatedWorld.underworldStartY ?? UNDERWORLD_START_Y;

    expect(getDepthLayerLabel(generatedWorld, tx, surface)).toBe('');
    expect(getDepthLayerLabel(generatedWorld, tx, surface + 9)).toBe(
      '地下矿洞',
    );
    expect(getDepthLayerLabel(generatedWorld, tx, surface + 45)).toBe(
      '深层洞穴',
    );
    expect(getDepthLayerLabel(generatedWorld, tx, underworldY)).toBe('地狱');

    const zones = generatedWorld.mushroomZones ?? [];
    const zone = zones[0];
    const mushroomX = Math.floor((zone.minTx + zone.maxTx) / 2);
    const mushroomY = Math.floor((zone.minTy + zone.maxTy) / 2);
    expect(getDepthLayerLabel(generatedWorld, mushroomX, mushroomY)).toBe(
      '发光蘑菇群落',
    );
  });
});

describe('v1.8.0 cave pots, spelunker sense and cobwebs', () => {
  it('breaks a cave pot into air, coins and one or two supply drops', () => {
    const world = makeWorld(32, 32, 8);
    setTile(world, 5, 5, TileType.CavePot);
    const state = makeState(world);

    breakCavePot(state, 5, 5);

    expect(getTile(world, 5, 5)).toBe(TileType.Air);
    expect(state.player.coins ?? 0).toBeGreaterThanOrEqual(8);
    expect(state.player.coins ?? 0).toBeLessThanOrEqual(18);
    expect(state.drops.length).toBeGreaterThanOrEqual(1);
    expect(state.drops.length).toBeLessThanOrEqual(2);

    const allowedDrops: ItemId[] = [
      'spelunker_potion',
      'torch',
      'arrow',
      'healing_potion',
      'bomb',
    ];
    for (const drop of state.drops) {
      expect(allowedDrops).toContain(drop.itemId);
      expect(drop.count).toBeGreaterThanOrEqual(1);
    }
  });

  it('ignores cave pot smashes on non-pot tiles', () => {
    const world = makeWorld(32, 32, 8);
    setTile(world, 7, 5, TileType.Stone);
    const state = makeState(world);

    breakCavePot(state, 7, 5);

    expect(getTile(world, 7, 5)).toBe(TileType.Stone);
    expect(state.player.coins ?? 0).toBe(0);
    expect(state.drops).toHaveLength(0);
  });

  it('sets the spelunker buff to 45 seconds and ticks it cleanly to zero', () => {
    const state = makeState(makeWorld());

    expect(consumeSpelunkerPotion(state)).toBe(true);
    expect(state.player.spelunkerTimer).toBe(45);

    for (let step = 0; step < 90; step += 1) {
      updateSpelunkerBuff(state.player, 1);
    }
    expect(state.player.spelunkerTimer).toBe(0);

    updateSpelunkerBuff(state.player, 5);
    expect(state.player.spelunkerTimer).toBe(0);
  });

  it('detects a player overlapping a cobweb tile', () => {
    const world = makeWorld(32, 32, 8);
    setTile(world, 2, 2, TileType.Cobweb);
    const player = makePlayer({
      x: 2 * TILE_SIZE,
      y: 2 * TILE_SIZE,
    });

    expect(isPlayerInCobweb(world, player)).toBe(true);
  });

  it('grants cobweb immunity while the silk cloak is equipped', () => {
    const world = makeWorld(32, 32, 8);
    setTile(world, 2, 2, TileType.Cobweb);
    const player = makePlayer({
      x: 2 * TILE_SIZE,
      y: 2 * TILE_SIZE,
      accessories: ['silk_cloak', null, null],
    });

    expect(isPlayerInCobweb(world, player)).toBe(false);
  });
});

describe('v1.8.0 cavern enemies, gem staff and defense', () => {
  it('recognises the three cavern enemy kinds and rejects surface slimes', () => {
    expect(isCavernEnemyKind('cave_bat')).toBe(true);
    expect(isCavernEnemyKind('skeleton')).toBe(true);
    expect(isCavernEnemyKind('undead_miner')).toBe(true);
    expect(isCavernEnemyKind('slime')).toBe(false);
    expect(isCavernEnemyKind('zombie')).toBe(false);
  });

  it('creates cavern enemies with their expected HP, damage and hitboxes', () => {
    for (const kind of CAVERN_KINDS) {
      const enemy = createCavernEnemy(7, kind, 100, 200);
      const expected = EXPECTED_CAVERN_STATS[kind];
      expect(enemy.id).toBe(7);
      expect(enemy.kind).toBe(kind);
      expect(enemy.x).toBe(100);
      expect(enemy.y).toBe(200);
      expect(enemy.hp).toBe(expected.hp);
      expect(enemy.maxHp).toBe(expected.hp);
      expect(enemy.damage).toBe(expected.damage);
      expect(enemy.width).toBe(expected.width);
      expect(enemy.height).toBe(expected.height);
    }
  });

  it('spawns a valid cavern enemy from the depth-aware spawn table', () => {
    const state = makeState(makeWorld());
    const kinds: EnemyKind[] = [];
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const enemy = trySpawnCavernEnemy(state, 120, 300, attempt % 2 === 0);
      expect(enemy).not.toBeNull();
      if (!enemy) {
        continue;
      }
      expect(isCavernEnemyKind(enemy.kind)).toBe(true);
      expect(enemy.hp).toBeGreaterThan(0);
      expect(enemy.damage).toBeGreaterThan(0);
      expect(enemy.maxHp).toBe(enemy.hp);
      kinds.push(enemy.kind);
    }
    expect(kinds.length).toBe(40);
  });

  it('moves bats, skeletons and undead miners toward the player without NaN', () => {
    const world = makeWorld(96, 64, 8);
    const player = makePlayer({ x: 80 * TILE_SIZE, y: 20 * TILE_SIZE });
    const state = makeState(world, player);

    for (const kind of CAVERN_KINDS) {
      const enemy = createCavernEnemy(1, kind, 100, 20 * TILE_SIZE);
      const startX = enemy.x;

      for (let step = 0; step < 30; step += 1) {
        expect(updateCavernEnemyAI(state, enemy, 1 / 60)).toBe(true);
      }

      expect(Number.isFinite(enemy.x)).toBe(true);
      expect(Number.isFinite(enemy.y)).toBe(true);
      expect(Number.isFinite(enemy.vx)).toBe(true);
      expect(Number.isFinite(enemy.vy)).toBe(true);
      expect(enemy.x).toBeGreaterThan(startX);
    }
  });

  it('drops cavern coins and expected skeleton and miner loot', () => {
    const state = makeState(makeWorld(64, 64, 8));
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const skeleton = createCavernEnemy(1, 'skeleton', 100, 100);
      dropCavernEnemyLoot(state, skeleton);
      expect(state.player.coins).toBe(9);
      expect(state.drops).toHaveLength(1);
      expect(state.drops[0].itemId).toBe('bone');
      expect(state.drops[0].count).toBe(2);

      const miner = createCavernEnemy(2, 'undead_miner', 200, 100);
      dropCavernEnemyLoot(state, miner);
      expect(state.player.coins).toBe(26);
      expect(state.drops).toHaveLength(3);
      const minerDrops = state.drops.slice(1).map((drop) => drop.itemId);
      expect(minerDrops).toContain('bomb');
      expect(minerDrops).toContain('gold_ore');
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('fires a gem bolt for 9 mana with 23 damage', () => {
    const world = makeWorld(64, 64, 8);
    const player = makePlayer({ x: 200, y: 200, mana: 100, facing: 1 });
    const state = makeState(world, player);

    expect(fireGemStaff(state, 400, 200)).toBe(true);
    expect(state.player.mana).toBe(91);
    expect(state.projectiles).toHaveLength(1);

    const projectile = state.projectiles[0];
    expect(projectile.kind).toBe('gem_bolt');
    expect(projectile.damage).toBe(23);
    expect(projectile.fromPlayer).toBe(true);
    expect(projectile.vx).toBeGreaterThan(0);
  });

  it('refuses to fire the gem staff below 9 mana', () => {
    const world = makeWorld(64, 64, 8);
    const player = makePlayer({ x: 200, y: 200, mana: 8, facing: 1 });
    const state = makeState(world, player);

    expect(fireGemStaff(state, 400, 200)).toBe(false);
    expect(state.player.mana).toBe(8);
    expect(state.projectiles).toHaveLength(0);
  });

  it('computes defense from gold armor, mining helmet and silk cloak', () => {
    const player = makePlayer({ equippedArmor: 'gold_armor' });
    expect(getPlayerDefense(player)).toBe(14);

    player.accessories = ['mining_helmet', null, null];
    expect(getPlayerDefense(player)).toBe(16);

    player.accessories = ['silk_cloak', null, null];
    expect(getPlayerDefense(player)).toBe(17);

    player.accessories = ['mining_helmet', 'silk_cloak', null];
    expect(getPlayerDefense(player)).toBe(19);
  });
});
