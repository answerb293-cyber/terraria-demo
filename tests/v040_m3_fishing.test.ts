import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import type { GameState, InventorySlot, PlayerState, WorldData } from '../src/types';
import { TileType } from '../src/types';
import {
  castOrReelFishingRod,
  openWoodenCrate,
  redeemGoldenCarp,
  updateFishingBobber,
} from '../src/systems/FishingSystem';
import { consumeHealingItem } from '../src/systems/InventorySystem';
import { generateWorld, getTile, SPAWN_CENTER } from '../src/world/WorldGen';

const WIDTH = 80;
const HEIGHT = 40;
const SURFACE_Y = 10;

function makeWorld(): WorldData {
  const tiles = new Uint8Array(WIDTH * HEIGHT);
  const surfaceHeights = new Int16Array(WIDTH);
  surfaceHeights.fill(SURFACE_Y);
  for (let x = 0; x < WIDTH; x += 1) {
    tiles[SURFACE_Y * WIDTH + x] = TileType.Grass;
    for (let y = SURFACE_Y + 1; y < HEIGHT; y += 1) {
      tiles[y * WIDTH + x] = TileType.Dirt;
    }
  }
  return {
    width: WIDTH,
    height: HEIGHT,
    seed: 2026,
    tiles,
    walls: new Uint8Array(WIDTH * HEIGHT),
    light: new Float32Array(WIDTH * HEIGHT),
    surfaceHeights,
    corruptionStartX: 70,
    underworldStartY: 166,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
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
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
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
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    fishingBobber: null,
  };
}

function fillWater(
  world: WorldData,
  startX: number,
  endX: number,
  topY: number,
  bottomY: number,
): void {
  for (let y = 0; y < topY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      world.tiles[y * world.width + x] = TileType.Air;
    }
  }
  for (let y = topY; y <= bottomY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      world.tiles[y * world.width + x] = TileType.WaterTile;
    }
  }
}

function inventoryCount(player: PlayerState, predicate: (slot: InventorySlot) => boolean): number {
  return player.inventory.reduce(
    (total, slot) => (slot && predicate(slot) ? total + slot.count : total),
    0,
  );
}

function totalOf(player: PlayerState, itemId: InventorySlot['itemId']): number {
  return inventoryCount(player, (slot) => slot.itemId === itemId);
}

describe('v0.4-M3-B fishing items and world pools', () => {
  it('registers the water tile, four fishing items and the wooden rod recipe', () => {
    expect(TileType.WaterTile).toBe(26);
    expect(TILE_DEFS[TileType.WaterTile]).toMatchObject({
      name: '清水',
      solid: false,
      platform: false,
      opaque: false,
      lightEmit: 0,
      hardness: 99,
      minPickaxePower: 999,
      dropItem: null,
    });

    expect(ITEMS.fishing_rod).toMatchObject({
      name: '木钓竿',
      category: 'tool',
      maxStack: 1,
      color: '#b45309',
      accentColor: '#fde68a',
    });
    expect(ITEMS.bass).toMatchObject({
      name: '鲈鱼',
      category: 'consumable',
      maxStack: 30,
      healAmount: 35,
    });
    expect(ITEMS.golden_carp).toMatchObject({
      name: '金鲤鱼',
      category: 'consumable',
      maxStack: 30,
    });
    expect(ITEMS.wooden_crate).toMatchObject({
      name: '木匣',
      category: 'consumable',
      maxStack: 30,
    });

    const recipe = RECIPES.find((entry) => entry.id === 'craft_fishing_rod');
    expect(recipe).toEqual({
      id: 'craft_fishing_rod',
      result: { itemId: 'fishing_rod', count: 1 },
      ingredients: [{ itemId: 'wood', count: 8 }],
      requiresWorkbench: true,
    });
  });

  it('generates two natural water pools without flooding the spawn plateau', () => {
    const world = generateWorld(2026);
    let waterCount = 0;
    const waterColumns = new Set<number>();

    for (let y = 0; y < world.height; y += 1) {
      for (let x = 0; x < world.width; x += 1) {
        if (getTile(world, x, y) === TileType.WaterTile) {
          waterCount += 1;
          // v2.12.0 adds west/east ocean basins at the world edges. Only group
          // the inland columns so this assertion still proves that exactly the
          // two natural forest fishing pools exist around the spawn plateau.
          const inland =
            x > (world.westOceanEndX ?? -1) &&
            x < (world.eastOceanStartX ?? world.width);
          if (inland && y <= world.surfaceHeights[x] + 10) {
            waterColumns.add(x);
          }
          const above = getTile(world, x, y - 1);
          expect(
            above === TileType.Air || above === TileType.WaterTile,
          ).toBe(true);
        }
      }
    }

    expect(waterCount).toBeGreaterThanOrEqual(60);
    const sortedColumns = [...waterColumns].sort((a, b) => a - b);
    let groups = 0;
    for (let index = 0; index < sortedColumns.length; index += 1) {
      if (index === 0 || sortedColumns[index] !== sortedColumns[index - 1] + 1) {
        groups += 1;
      }
    }
    expect(groups).toBe(2);

    for (let x = SPAWN_CENTER - 10; x <= SPAWN_CENTER + 10; x += 1) {
      for (let y = 0; y < world.height; y += 1) {
        expect(getTile(world, x, y)).not.toBe(TileType.WaterTile);
      }
    }
    expect(getTile(world, SPAWN_CENTER, world.surfaceHeights[SPAWN_CENTER])).toBe(
      TileType.Grass,
    );
  });
});

describe('FishingSystem bobber lifecycle', () => {
  it('casts a bobber and marks it inWater after it falls into a water tile', () => {
    const state = makeState();
    fillWater(state.world, 8, 40, 14, 18);

    const result = castOrReelFishingRod(
      state,
      30 * TILE_SIZE,
      15 * TILE_SIZE,
    );
    expect(result).toBe('cast');
    expect(state.fishingBobber?.active).toBe(true);
    expect(state.fishingBobber?.inWater).toBe(false);
    expect(state.fishingBobber?.biting).toBe(false);
    expect(state.fishingBobber?.biteTimer).toBeGreaterThanOrEqual(2.2);
    expect(state.fishingBobber?.biteTimer).toBeLessThanOrEqual(4.2);

    for (let step = 0; step < 240 && !state.fishingBobber?.inWater; step += 1) {
      updateFishingBobber(state, 1 / 60);
    }

    expect(state.fishingBobber?.inWater).toBe(true);
    expect(state.fishingBobber?.vx).toBe(0);
    expect(state.fishingBobber?.vy).toBe(0);
    expect(state.particles.length).toBeGreaterThan(0);
  });

  it('enters the biting state after the timer and catches loot inside the window', () => {
    const state = makeState();
    fillWater(state.world, 8, 40, 14, 18);
    state.fishingBobber = {
      active: true,
      x: 25 * TILE_SIZE + 8,
      y: 15 * TILE_SIZE + 8,
      vx: 0,
      vy: 0,
      inWater: true,
      biteTimer: 0.05,
      biting: false,
      biteWindow: 0,
      bobPhase: 0,
    };

    let splashes = 0;
    let caughtId = '';
    let caughtCount = 0;
    let status = '';
    updateFishingBobber(state, 0.1, {
      onSplash: () => {
        splashes += 1;
      },
    });

    expect(state.fishingBobber?.biting).toBe(true);
    expect(state.fishingBobber?.biteWindow).toBeCloseTo(2.2, 5);
    expect(splashes).toBeGreaterThan(0);

    const result = castOrReelFishingRod(
      state,
      25 * TILE_SIZE,
      15 * TILE_SIZE,
      {
        onCatch: (itemId, count) => {
          caughtId = itemId;
          caughtCount = count;
        },
        onStatusMessage: (message) => {
          status = message;
        },
      },
    );

    expect(result).toBe('caught');
    expect(state.fishingBobber).toBeNull();
    expect(['bass', 'wooden_crate', 'golden_carp']).toContain(caughtId);
    expect(caughtCount).toBe(1);
    expect(totalOf(state.player, 'bass') + totalOf(state.player, 'wooden_crate') + totalOf(state.player, 'golden_carp')).toBe(1);
    expect(status).toBe(`钓到了 ${ITEMS[caughtId as 'bass' | 'wooden_crate' | 'golden_carp'].name}！`);
  });

  it('reels an empty line when the bobber has not started biting', () => {
    const state = makeState();
    expect(castOrReelFishingRod(state, 30 * TILE_SIZE, 15 * TILE_SIZE)).toBe(
      'cast',
    );
    expect(state.fishingBobber).not.toBeNull();

    expect(castOrReelFishingRod(state, 30 * TILE_SIZE, 15 * TILE_SIZE)).toBe(
      'reeled_empty',
    );
    expect(state.fishingBobber).toBeNull();
  });

  it('resets the bite window back to waiting when the player is too slow', () => {
    const state = makeState();
    fillWater(state.world, 8, 40, 14, 18);
    state.fishingBobber = {
      active: true,
      x: 25 * TILE_SIZE + 8,
      y: 15 * TILE_SIZE + 8,
      vx: 0,
      vy: 0,
      inWater: true,
      biteTimer: 0,
      biting: true,
      biteWindow: 0.05,
      bobPhase: 0,
    };

    updateFishingBobber(state, 0.1);

    expect(state.fishingBobber?.biting).toBe(false);
    expect(state.fishingBobber?.biteWindow).toBe(0);
    expect(state.fishingBobber?.biteTimer).toBeGreaterThanOrEqual(2.4);
    expect(state.fishingBobber?.biteTimer).toBeLessThanOrEqual(4.2);
  });
});

describe('FishingSystem rewards', () => {
  it('opens a wooden crate for coins, ore and a healing potion or torch', () => {
    const state = makeState();
    state.player.inventory[0] = { itemId: 'wooden_crate', count: 2 };
    let behaved = false;

    const opened = openWoodenCrate(state, 0, {
      onStatusMessage: () => {
        behaved = true;
      },
    });

    expect(opened).toBe(true);
    expect(behaved).toBe(true);
    expect(state.player.inventory[0]).toMatchObject({ itemId: 'wooden_crate', count: 1 });
    expect(state.player.coins).toBeGreaterThanOrEqual(35);
    expect(state.player.coins).toBeLessThanOrEqual(65);
    const ore =
      totalOf(state.player, 'iron_ore') + totalOf(state.player, 'demonite_ore');
    const supply =
      totalOf(state.player, 'healing_potion') + totalOf(state.player, 'torch');
    expect(ore).toBeGreaterThanOrEqual(3);
    expect(supply).toBeGreaterThanOrEqual(1);
  });

  it('redeems a golden carp for exactly 80 coins', () => {
    const state = makeState();
    state.player.inventory[0] = { itemId: 'golden_carp', count: 1 };
    let status = '';

    expect(
      redeemGoldenCarp(state, 0, {
        onStatusMessage: (message) => {
          status = message;
        },
      }),
    ).toBe(true);
    expect(state.player.inventory[0]).toBeNull();
    expect(state.player.coins).toBe(80);
    expect(status).toBe('出售金鲤鱼获得 80 金币！');
  });

  it('heals 35 HP when the bass is consumed as a healing item', () => {
    const state = makeState();
    state.player.hp = 50;
    state.player.inventory[0] = { itemId: 'bass', count: 2 };

    const healed = consumeHealingItem(state.player, 0);

    expect(healed).toBe(35);
    expect(state.player.hp).toBe(85);
    expect(state.player.inventory[0]).toMatchObject({ itemId: 'bass', count: 1 });
  });
});
