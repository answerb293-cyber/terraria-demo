import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, STORAGE_CHEST_SIZE, TILE_SIZE } from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  addItem,
  countItem,
  depositToChest,
  findStorageChest,
  getOrCreateStorageChest,
  isStorageChestEmpty,
  removeStorageChest,
  restoreTrashSlot,
  trashInventorySlot,
  withdrawFromChest,
} from '../src/systems/InventorySystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';

function makeWorld(width = 60, height = 40): WorldData {
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(20);
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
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
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 10 * TILE_SIZE,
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

describe('v0.2.1 trash slot', () => {
  it('moves a discarded stack into the trash slot and clears the inventory slot', () => {
    const player = makePlayer();
    player.inventory[0] = { itemId: 'dirt', count: 42 };

    expect(trashInventorySlot(player, 0)).toBe(true);

    expect(player.inventory[0]).toBeNull();
    expect(player.trashSlot).toEqual({ itemId: 'dirt', count: 42 });
    expect(trashInventorySlot(player, 0)).toBe(false);
    expect(trashInventorySlot(player, INVENTORY_SIZE)).toBe(false);
    expect(trashInventorySlot(player, -1)).toBe(false);
  });

  it('replaces the previous trash contents when a second stack is discarded, then restores it', () => {
    const player = makePlayer();
    player.inventory[0] = { itemId: 'wood', count: 25 };
    player.inventory[1] = { itemId: 'stone', count: 10 };

    expect(trashInventorySlot(player, 0)).toBe(true);
    expect(player.trashSlot).toEqual({ itemId: 'wood', count: 25 });

    expect(trashInventorySlot(player, 1)).toBe(true);
    expect(player.trashSlot).toEqual({ itemId: 'stone', count: 10 });
    expect(player.inventory[0]).toBeNull();
    expect(player.inventory[1]).toBeNull();

    expect(restoreTrashSlot(player)).toBe(true);
    expect(player.trashSlot).toBeNull();
    expect(countItem(player, 'stone')).toBe(10);
    expect(restoreTrashSlot(player)).toBe(false);
  });

  it('keeps the leftover count when the inventory can only take part of the trash', () => {
    const player = makePlayer();
    for (let index = 0; index < INVENTORY_SIZE; index += 1) {
      player.inventory[index] = { itemId: 'dirt', count: 999 };
    }
    player.inventory[INVENTORY_SIZE - 1] = { itemId: 'stone', count: 997 };
    player.trashSlot = { itemId: 'stone', count: 5 };

    expect(restoreTrashSlot(player)).toBe(true);
    expect(player.inventory[INVENTORY_SIZE - 1]).toEqual({
      itemId: 'stone',
      count: 999,
    });
    expect(player.trashSlot).toEqual({ itemId: 'stone', count: 3 });
  });

  it('refuses to restore when the inventory is completely full', () => {
    const player = makePlayer();
    for (let index = 0; index < INVENTORY_SIZE; index += 1) {
      player.inventory[index] = { itemId: 'dirt', count: 999 };
    }
    player.trashSlot = { itemId: 'stone', count: 5 };

    expect(restoreTrashSlot(player)).toBe(false);
    expect(player.trashSlot).toEqual({ itemId: 'stone', count: 5 });
    expect(countItem(player, 'stone')).toBe(0);
  });
});

describe('v0.2.1 storage chests', () => {
  it('creates a 20-slot chest, finds it, reports emptiness and removes it', () => {
    const world = makeWorld();

    expect(findStorageChest(world, 4, 5)).toBeNull();

    const chest = getOrCreateStorageChest(world, 4, 5);
    expect(chest.slots).toHaveLength(STORAGE_CHEST_SIZE);
    expect(chest.slots.every((slot) => slot === null)).toBe(true);
    expect(chest.tx).toBe(4);
    expect(chest.ty).toBe(5);
    expect(getOrCreateStorageChest(world, 4, 5)).toBe(chest);
    expect(world.storageChests).toHaveLength(1);
    expect(findStorageChest(world, 4, 5)).toBe(chest);
    expect(findStorageChest(world, 5, 4)).toBeNull();

    expect(isStorageChestEmpty(chest)).toBe(true);
    chest.slots[0] = { itemId: 'torch', count: 5 };
    expect(isStorageChestEmpty(chest)).toBe(false);

    removeStorageChest(world, 4, 5);
    expect(findStorageChest(world, 4, 5)).toBeNull();
    expect(world.storageChests).toHaveLength(0);
    removeStorageChest(world, 4, 5);
  });

  it('deposits into matching stacks before empty slots and rejects a full chest', () => {
    const player = makePlayer();
    const chest = getOrCreateStorageChest(makeWorld(), 10, 12);

    addItem(player, 'dirt', 700);
    expect(depositToChest(player, chest, 0)).toBe(true);
    expect(player.inventory[0]).toBeNull();
    expect(chest.slots[0]).toEqual({ itemId: 'dirt', count: 700 });

    addItem(player, 'dirt', 500);
    expect(depositToChest(player, chest, 0)).toBe(true);
    expect(chest.slots[0]).toEqual({ itemId: 'dirt', count: 999 });
    expect(chest.slots[1]).toEqual({ itemId: 'dirt', count: 201 });

    for (let index = 0; index < chest.slots.length; index += 1) {
      chest.slots[index] = { itemId: 'iron_ore', count: 999 };
    }
    player.inventory[0] = { itemId: 'stone', count: 1 };

    expect(depositToChest(player, chest, 0)).toBe(false);
    expect(player.inventory[0]).toEqual({ itemId: 'stone', count: 1 });
  });

  it('withdraws into matching stacks before empty slots and rejects a full inventory', () => {
    const state = makeState();
    const player = state.player;
    const chest = getOrCreateStorageChest(state.world, 8, 9);
    addItem(player, 'wood', 800);
    chest.slots[0] = { itemId: 'wood', count: 300 };
    chest.slots[1] = { itemId: 'wood', count: 500 };
    chest.slots[2] = { itemId: 'stone', count: 10 };

    expect(withdrawFromChest(player, chest, 1)).toBe(true);
    expect(countItem(player, 'wood')).toBe(1300);
    expect(chest.slots[1]).toBeNull();
    expect(chest.slots[0]).toEqual({ itemId: 'wood', count: 300 });

    expect(withdrawFromChest(player, chest, 2)).toBe(true);
    expect(countItem(player, 'stone')).toBe(10);
    expect(chest.slots[2]).toBeNull();
    expect(withdrawFromChest(player, chest, 2)).toBe(false);

    while (!isStorageChestEmpty(chest)) {
      for (let index = 0; index < chest.slots.length; index += 1) {
        if (chest.slots[index]) {
          withdrawFromChest(player, chest, index);
        }
      }
    }
    for (let index = 0; index < player.inventory.length; index += 1) {
      player.inventory[index] = { itemId: 'dirt', count: 999 };
    }
    chest.slots[0] = { itemId: 'torch', count: 4 };

    expect(withdrawFromChest(player, chest, 0)).toBe(false);
    expect(chest.slots[0]).toEqual({ itemId: 'torch', count: 4 });
  });
});

describe('v0.2.1 SaveSystem round trip', () => {
  it('restores storage chests and the trash slot', () => {
    const state = makeState();
    addItem(state.player, 'dirt', 120);
    const chest = getOrCreateStorageChest(state.world, 7, 11);
    chest.slots[0] = { itemId: 'dirt', count: 70 };
    chest.slots[1] = { itemId: 'torch', count: 5 };
    chest.slots[STORAGE_CHEST_SIZE - 1] = {
      itemId: 'iron_ore',
      count: 3,
    };
    state.player.trashSlot = { itemId: 'stone', count: 9 };

    const json = serializeGameState(state);
    const restored = makeState();

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.storageChests).toEqual(state.world.storageChests);
    expect(restored.world.storageChests?.[0]?.slots).toHaveLength(
      STORAGE_CHEST_SIZE,
    );
    expect(restored.player.trashSlot).toEqual({
      itemId: 'stone',
      count: 9,
    });
  });
});
