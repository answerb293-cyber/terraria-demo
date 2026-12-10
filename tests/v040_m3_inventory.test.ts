import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  STORAGE_CHEST_SIZE,
  TILE_SIZE,
} from '../src/constants';
import type {
  GameState,
  InventorySlot,
  ItemId,
  PlayerState,
  StorageChestData,
  WorldData,
} from '../src/types';
import {
  quickStackToNearbyChests,
  sortPlayerInventory,
} from '../src/systems/InventorySystem';
import { createInitialSkeletron } from '../src/systems/SkeletronSystem';
import { createInitialKingSlime } from '../src/systems/KingSlimeSystem';
import { createInitialWallBoss } from '../src/systems/WallBossSystem';
import { createInitialWormBoss } from '../src/systems/WormBossSystem';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 210;
const SURFACE_TY = 60;

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(SURFACE_TY);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 403,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: SURFACE_TY * TILE_SIZE,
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
    spawnX: 20 * TILE_SIZE,
    spawnY: SURFACE_TY * TILE_SIZE,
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
    mountedSlime: false,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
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
    kingSlime: createInitialKingSlime(),
    wormBoss: createInitialWormBoss(),
    wallBoss: createInitialWallBoss(),
    skeletron: createInitialSkeletron(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: {
      dayTime: 0.25,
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
    inventoryOpen: true,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function makeChest(tx: number, ty: number): StorageChestData {
  return {
    tx,
    ty,
    slots: Array.from({ length: STORAGE_CHEST_SIZE }, () => null),
  };
}

function item(itemId: ItemId, count: number): InventorySlot {
  return { itemId, count };
}

describe('sortPlayerInventory', () => {
  it('merges scattered stackable duplicates while respecting maxStack', () => {
    const state = makeState();
    const player = state.player;
    const hotbarBefore = player.inventory.slice(0, 9);
    player.inventory[9] = item('healing_potion', 20);
    player.inventory[12] = item('healing_potion', 20);
    player.inventory[20] = item('healing_potion', 5);

    expect(ITEMS.healing_potion.maxStack).toBe(30);
    expect(sortPlayerInventory(player)).toBe(true);

    expect(player.inventory[9]).toEqual(item('healing_potion', 30));
    expect(player.inventory[10]).toEqual(item('healing_potion', 15));
    expect(player.inventory.slice(11, 36).every((slot) => slot === null)).toBe(true);
    expect(player.inventory.slice(0, 9)).toEqual(hotbarBefore);
  });

  it('sorts backpack categories and keeps the hotbar byte-for-byte intact', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[0] = item('wood', 777);
    player.inventory[8] = item('stone', 123);
    const hotbarBefore = player.inventory
      .slice(0, 9)
      .map((slot) => (slot ? { ...slot } : null));

    player.inventory[15] = item('wood', 50);
    player.inventory[20] = item('wood_sword', 1);
    player.inventory[25] = item('wood_wall', 40);
    player.inventory[30] = item('wood_bow', 1);
    player.inventory[34] = item('iron_sword', 1);

    expect(sortPlayerInventory(player)).toBe(true);

    const backpack = player.inventory.slice(9);
    expect(backpack.slice(0, 5)).toEqual([
      item('iron_sword', 1),
      item('wood_sword', 1),
      item('wood_bow', 1),
      item('wood', 50),
      item('wood_wall', 40),
    ]);
    expect(backpack.slice(5).every((slot) => slot === null)).toBe(true);
    expect(player.inventory.slice(0, 9)).toEqual(hotbarBefore);
  });

  it('is idempotent and reports no change for an already tidy backpack', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[9] = item('iron_sword', 1);
    player.inventory[10] = item('wood', 50);

    expect(sortPlayerInventory(player)).toBe(false);
    expect(player.inventory[9]).toEqual(item('iron_sword', 1));
    expect(player.inventory[10]).toEqual(item('wood', 50));
  });
});

describe('quickStackToNearbyChests', () => {
  it('only moves matching backpack items and never touches the hotbar', () => {
    const state = makeState();
    const player = state.player;
    const chest = makeChest(22, SURFACE_TY);
    chest.slots[0] = item('wood', 10);
    state.world.storageChests = [chest];

    player.inventory[0] = item('wood', 50);
    player.inventory[9] = item('wood', 30);
    player.inventory[10] = item('stone', 4);

    const result = quickStackToNearbyChests(state);

    expect(result).toMatchObject({ movedItems: 30, affectedChests: 1 });
    expect(chest.slots[0]).toEqual(item('wood', 40));
    expect(chest.slots[1]).toBeNull();
    expect(player.inventory[0]).toEqual(item('wood', 50));
    expect(player.inventory[9]).toBeNull();
    expect(player.inventory[10]).toEqual(item('stone', 4));
  });

  it('ignores chests farther than ten tiles from the player centre', () => {
    const state = makeState();
    const chest = makeChest(31, SURFACE_TY);
    chest.slots[0] = item('wood', 10);
    state.world.storageChests = [chest];
    state.player.inventory[9] = item('wood', 30);

    const result = quickStackToNearbyChests(state);

    expect(result).toMatchObject({ movedItems: 0, affectedChests: 0 });
    expect(chest.slots[0]).toEqual(item('wood', 10));
    expect(state.player.inventory[9]).toEqual(item('wood', 30));
  });

  it('moves nothing when nearby chests do not already hold the same item', () => {
    const state = makeState();
    const chest = makeChest(22, SURFACE_TY);
    chest.slots[0] = item('stone', 10);
    state.world.storageChests = [chest];
    state.player.inventory[9] = item('wood', 20);

    const result = quickStackToNearbyChests(state);

    expect(result).toMatchObject({ movedItems: 0, affectedChests: 0 });
    expect(chest.slots[0]).toEqual(item('stone', 10));
    expect(chest.slots[1]).toBeNull();
    expect(state.player.inventory[9]).toEqual(item('wood', 20));
  });

  it('continues overflow into empty chest slots after topping up matching stacks', () => {
    const state = makeState();
    const chest = makeChest(22, SURFACE_TY);
    chest.slots[0] = item('wood', 995);
    state.world.storageChests = [chest];
    state.player.inventory[9] = item('wood', 20);

    const result = quickStackToNearbyChests(state);

    expect(ITEMS.wood.maxStack).toBe(999);
    expect(result).toMatchObject({ movedItems: 20, affectedChests: 1 });
    expect(chest.slots[0]).toEqual(item('wood', 999));
    expect(chest.slots[1]).toEqual(item('wood', 16));
    expect(state.player.inventory[9]).toBeNull();
  });

  it('fills the nearest qualifying chest first and counts every affected chest', () => {
    const state = makeState();
    const nearChest = makeChest(19, SURFACE_TY);
    const farChest = makeChest(25, SURFACE_TY);
    for (let index = 0; index < STORAGE_CHEST_SIZE; index += 1) {
      nearChest.slots[index] = item('wood', 990);
      farChest.slots[index] = item('wood', 990);
    }
    state.world.storageChests = [farChest, nearChest];
    state.player.inventory[9] = item('wood', 250);

    const result = quickStackToNearbyChests(state);

    expect(result).toMatchObject({ movedItems: 250, affectedChests: 2 });
    expect(nearChest.slots.every((slot) => slot?.count === 999)).toBe(true);
    expect(farChest.slots[0]).toEqual(item('wood', 999));
    expect(farChest.slots[7]).toEqual(item('wood', 997));
    expect(state.player.inventory[9]).toBeNull();
  });
});
