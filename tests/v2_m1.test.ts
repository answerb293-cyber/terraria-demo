import { describe, expect, it } from 'vitest';
import {
  ACCESSORY_SLOTS,
  INVENTORY_SIZE,
  PLAYER_MAX_HP_CAP,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import {
  TileType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { generateWorld, getTile, setTile } from '../src/world/WorldGen';
import {
  addItem,
  consumeLifeCrystal,
  countItem,
  ensureAccessories,
  equipAccessory,
  hasAccessory,
  openChestAt,
  unequipAccessory,
} from '../src/systems/InventorySystem';
import {
  deserializeGameState,
  SAVE_STORAGE_KEY,
  serializeGameState,
} from '../src/systems/SaveSystem';

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let index = 0; index < world.tiles.length; index += 1) {
    if (world.tiles[index] === tile) {
      count += 1;
    }
  }
  return count;
}

function makeWorld(width = 48, height = 28): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 2026,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: 10 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 10 * TILE_SIZE,
    equippedArmor: null,
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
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
      name: '暗夜之眼',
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
    time: {
      dayTime: 0.3,
      dayCount: 1,
      ambientLight: 0.9,
    },
    camera: {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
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

describe('V2 world generation', () => {
  const world = generateWorld(2026);

  it('creates a 560x200 world with corruption terrain and demonite', () => {
    expect(world.width).toBe(WORLD_WIDTH);
    expect(world.height).toBe(WORLD_HEIGHT);
    expect(world.tiles.length).toBe(WORLD_WIDTH * WORLD_HEIGHT);
    expect(world.corruptionStartX).toBe(Math.floor(WORLD_WIDTH * 0.66));
    expect(countTile(world, TileType.CorruptGrass)).toBeGreaterThan(0);
    expect(countTile(world, TileType.Ebonstone)).toBeGreaterThan(0);
    expect(countTile(world, TileType.DemoniteOre)).toBeGreaterThan(50);
  });

  it('places 6-8 treasure chests that include every guaranteed unique', () => {
    const chests = world.chests ?? [];
    expect(chests.length).toBeGreaterThanOrEqual(6);
    expect(chests.length).toBeLessThanOrEqual(8);

    const loot = chests.flatMap((chest) => chest.items.map((item) => item.itemId));
    expect(loot).toContain('cloud_bottle');
    expect(loot).toContain('hermes_boots');
    expect(loot).toContain('regen_band');
    expect(loot).toContain('magic_mirror');

    for (const chest of chests) {
      expect(getTile(world, chest.tx, chest.ty)).toBe(TileType.ChestTile);
      expect(chest.opened).toBe(false);
      expect(chest.items.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('scatters at least eight life crystals underground', () => {
    expect(countTile(world, TileType.LifeCrystal)).toBeGreaterThanOrEqual(8);
  });
});

describe('InventorySystem accessories', () => {
  it('ensures three accessory slots and equips into empty slots', () => {
    const player = makePlayer();

    const accessories = ensureAccessories(player);
    expect(accessories).toHaveLength(ACCESSORY_SLOTS);
    expect(accessories.every((slot) => slot === null)).toBe(true);

    addItem(player, 'hermes_boots', 1);
    addItem(player, 'regen_band', 1);
    addItem(player, 'cloud_bottle', 1);

    expect(equipAccessory(player, 0)).toBe(true);
    expect(equipAccessory(player, 1)).toBe(true);
    expect(equipAccessory(player, 2)).toBe(true);
    expect(ensureAccessories(player)).toEqual([
      'hermes_boots',
      'regen_band',
      'cloud_bottle',
      null,
      null,
    ]);
    expect(hasAccessory(player, 'cloud_bottle')).toBe(true);
  });

  it('rejects duplicate accessories', () => {
    const player = makePlayer();
    addItem(player, 'cloud_bottle', 2);

    expect(equipAccessory(player, 0)).toBe(true);
    expect(hasAccessory(player, 'cloud_bottle')).toBe(true);
    expect(equipAccessory(player, 1)).toBe(false);
    expect(countItem(player, 'cloud_bottle')).toBe(1);
  });

  it('swaps the first slot back into the inventory when all slots are full', () => {
    const player = makePlayer();
    addItem(player, 'cloud_bottle', 1);
    player.accessories = [
      'hermes_boots',
      'regen_band',
      'hermes_boots',
      'obsidian_skull',
      'regen_band',
    ];

    expect(equipAccessory(player, 0)).toBe(true);
    expect(player.accessories).toEqual([
      'cloud_bottle',
      'regen_band',
      'hermes_boots',
      'obsidian_skull',
      'regen_band',
    ]);
    expect(countItem(player, 'hermes_boots')).toBe(1);
  });

  it('unequips an accessory back into the inventory', () => {
    const player = makePlayer();
    addItem(player, 'regen_band', 1);
    expect(equipAccessory(player, 0)).toBe(true);

    expect(unequipAccessory(player, 0)).toBe(true);
    expect(player.accessories?.[0]).toBeNull();
    expect(countItem(player, 'regen_band')).toBe(1);
    expect(unequipAccessory(player, 0)).toBe(false);
  });
});

describe('InventorySystem life crystals and chests', () => {
  it('consumes life crystals for +20 max HP up to the cap', () => {
    const player = makePlayer();
    player.maxHp = 100;
    player.hp = 50;
    addItem(player, 'life_crystal', 2);

    expect(consumeLifeCrystal(player, 0)).toBe(true);
    expect(player.maxHp).toBe(120);
    expect(player.hp).toBe(70);
    expect(countItem(player, 'life_crystal')).toBe(1);

    player.maxHp = 190;
    player.hp = 190;
    expect(consumeLifeCrystal(player, 0)).toBe(true);
    expect(player.maxHp).toBe(PLAYER_MAX_HP_CAP);
    expect(player.hp).toBe(PLAYER_MAX_HP_CAP);
    expect(countItem(player, 'life_crystal')).toBe(0);

    addItem(player, 'life_crystal', 1);
    expect(consumeLifeCrystal(player, 0)).toBe(false);
    expect(countItem(player, 'life_crystal')).toBe(1);
  });

  it('opens a chest once, adds loot to the inventory and clears the tile', () => {
    const world = makeWorld();
    const player = makePlayer();
    setTile(world, 10, 10, TileType.ChestTile);
    const chest = {
      tx: 10,
      ty: 10,
      opened: false,
      items: [
        { itemId: 'cloud_bottle' as const, count: 1 },
        { itemId: 'healing_potion' as const, count: 2 },
      ],
    };
    world.chests = [chest];

    const loot = openChestAt(world, player, 10, 10);
    expect(loot).toEqual([
      { itemId: 'cloud_bottle', count: 1 },
      { itemId: 'healing_potion', count: 2 },
    ]);
    expect(chest.opened).toBe(true);
    expect(getTile(world, 10, 10)).toBe(TileType.Air);
    expect(countItem(player, 'cloud_bottle')).toBe(1);
    expect(countItem(player, 'healing_potion')).toBe(2);
    expect(openChestAt(world, player, 10, 10)).toBeNull();
  });
});

describe('SaveSystem V2', () => {
  it('uses the V3 storage key and round-trips chests and accessories', () => {
    expect(SAVE_STORAGE_KEY).toBe('terraria_demo_save_v3');

    const state = makeState();
    state.world.corruptionStartX = 31;
    state.world.chests = [
      {
        tx: 12,
        ty: 9,
        opened: true,
        items: [{ itemId: 'magic_mirror', count: 1 }],
      },
    ];
    state.player.mana = 42;
    state.player.maxMana = 100;
    state.player.accessories = ['cloud_bottle', 'regen_band', null];

    const json = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(json, restored)).toBe(true);

    expect(restored.world.corruptionStartX).toBe(31);
    expect(restored.world.chests).toEqual(state.world.chests);
    expect(restored.player.mana).toBe(42);
    expect(restored.player.maxMana).toBe(100);
    expect(restored.player.accessories).toEqual([
      'cloud_bottle',
      'regen_band',
      null,
      null,
      null,
    ]);
  });
});
