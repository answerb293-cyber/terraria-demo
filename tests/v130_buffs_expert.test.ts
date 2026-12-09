import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import { TileType } from '../src/types';
import type { GameState, PlayerState, WorldData } from '../src/types';
import { countItem, getPlayerDefense } from '../src/systems/InventorySystem';
import { setTile } from '../src/world/WorldGen';
import {
  BUFF_DURATION_SECONDS,
  CAMPFIRE_RADIUS_TILES,
  consumeBuffPotion,
  createInitialBuffs,
  dropExpertTreasureBagIfEnabled,
  ensurePlayerBuffs,
  getExpertStatMultiplier,
  getSpeedMultiplier,
  hasFallDamageImmunity,
  isBuffPotion,
  isNearCampfire,
  openTreasureBag,
  toggleExpertMode,
  updatePlayerBuffs,
} from '../src/systems/BuffAndExpertSystem';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 40;
const SPAWN_TX = 40;
const SPAWN_TY = 20;

function makeWorld(): WorldData {
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(SPAWN_TY + 1),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: SPAWN_TX * TILE_SIZE,
    y: SPAWN_TY * TILE_SIZE,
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
    spawnX: SPAWN_TX * TILE_SIZE,
    spawnY: SPAWN_TY * TILE_SIZE,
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
    mountedUfo: false,
    ...overrides,
  };
}

function makeState(
  player: PlayerState = makePlayer(),
  world: WorldData = makeWorld(),
): GameState {
  return {
    world,
    player,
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
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 640, height: 360, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 100,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('buff potions', () => {
  it('creates fresh buff state and reuses an existing buff object', () => {
    expect(createInitialBuffs()).toEqual({
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
    });

    const player = makePlayer();
    const buffs = ensurePlayerBuffs(player);
    expect(player.buffs).toBe(buffs);
    expect(ensurePlayerBuffs(player)).toBe(buffs);
  });

  it('recognises exactly the three buff potions', () => {
    expect(isBuffPotion('ironskin_potion')).toBe(true);
    expect(isBuffPotion('swiftness_potion')).toBe(true);
    expect(isBuffPotion('regen_potion')).toBe(true);
    expect(isBuffPotion('healing_potion')).toBe(false);
    expect(isBuffPotion('treasure_bag')).toBe(false);
  });

  it('drinks an ironskin potion: decrements the stack and sets a 180s timer', () => {
    const player = makePlayer();
    player.inventory[0] = { itemId: 'ironskin_potion', count: 3 };
    const onSpawnParticle = vi.fn();
    const onFloatingText = vi.fn();
    const onStatusMessage = vi.fn();

    expect(
      consumeBuffPotion(player, 0, {
        onSpawnParticle,
        onFloatingText,
        onStatusMessage,
      }),
    ).toBe(true);

    expect(player.inventory[0]).toEqual({ itemId: 'ironskin_potion', count: 2 });
    expect(player.buffs?.ironskinTimer).toBe(BUFF_DURATION_SECONDS);
    expect(player.buffs?.swiftnessTimer).toBe(0);
    expect(player.buffs?.regenTimer).toBe(0);
    expect(onSpawnParticle).toHaveBeenCalledWith(
      player.x + player.width / 2,
      player.y + player.height / 2,
      '#eab308',
      14,
    );
    expect(onFloatingText).toHaveBeenCalledWith(
      player.x + player.width / 2,
      player.y - 10,
      '铁皮 +8防御!',
      '#eab308',
    );
    expect(onStatusMessage).toHaveBeenCalledWith(
      '已饮用铁皮药水：180 秒内防御力 +8',
    );
  });

  it('consumes the last swiftness potion and clears the slot', () => {
    const player = makePlayer();
    player.inventory[2] = { itemId: 'swiftness_potion', count: 1 };

    expect(consumeBuffPotion(player, 2)).toBe(true);
    expect(player.inventory[2]).toBeNull();
    expect(player.buffs?.swiftnessTimer).toBe(180);
    expect(getSpeedMultiplier(player)).toBe(1.25);
  });

  it('drinks a regen potion and refreshes the timer on a second use', () => {
    const player = makePlayer();
    player.inventory[4] = { itemId: 'regen_potion', count: 2 };

    expect(consumeBuffPotion(player, 4)).toBe(true);
    player.buffs!.regenTimer = 12;
    expect(consumeBuffPotion(player, 4)).toBe(true);

    expect(player.inventory[4]).toBeNull();
    expect(player.buffs?.regenTimer).toBe(BUFF_DURATION_SECONDS);
  });

  it('rejects non-potion slots, empty slots and invalid indices without consuming', () => {
    const player = makePlayer();
    player.inventory[0] = { itemId: 'healing_potion', count: 2 };

    expect(consumeBuffPotion(player, 0)).toBe(false);
    expect(player.inventory[0]).toEqual({ itemId: 'healing_potion', count: 2 });
    expect(consumeBuffPotion(player, 1)).toBe(false);
    expect(consumeBuffPotion(player, -1)).toBe(false);
    expect(consumeBuffPotion(player, player.inventory.length)).toBe(false);
    expect(player.buffs?.ironskinTimer ?? 0).toBe(0);
  });
});

describe('buff derived stats', () => {
  it('adds +8 defense while ironskin is active and reverts when it expires', () => {
    const player = makePlayer({ equippedArmor: 'iron_armor' });
    const baseDefense = getPlayerDefense(player);
    expect(baseDefense).toBe(8);

    player.buffs = {
      ironskinTimer: 180,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
    };
    expect(getPlayerDefense(player)).toBe(baseDefense + 8);

    player.buffs.ironskinTimer = 0;
    expect(getPlayerDefense(player)).toBe(baseDefense);
  });

  it('applies the Swiftness speed multiplier only while the timer is running', () => {
    const player = makePlayer();
    expect(getSpeedMultiplier(player)).toBe(1);

    player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0.01,
      regenTimer: 0,
      campfireActive: false,
    };
    expect(getSpeedMultiplier(player)).toBe(1.25);

    player.buffs.swiftnessTimer = 0;
    expect(getSpeedMultiplier(player)).toBe(1);
  });
});

describe('campfire proximity and regeneration', () => {
  it('detects a campfire within the 12-tile radius but not beyond it', () => {
    const world = makeWorld();
    const player = makePlayer();

    expect(isNearCampfire(world, player)).toBe(false);

    setTile(world, SPAWN_TX - CAMPFIRE_RADIUS_TILES, SPAWN_TY, TileType.Campfire);
    expect(isNearCampfire(world, player)).toBe(true);

    setTile(world, SPAWN_TX - CAMPFIRE_RADIUS_TILES, SPAWN_TY, TileType.Air);
    setTile(world, SPAWN_TX + CAMPFIRE_RADIUS_TILES + 1, SPAWN_TY, TileType.Campfire);
    expect(isNearCampfire(world, player)).toBe(false);
  });

  it('honours a custom smaller campfire radius', () => {
    const world = makeWorld();
    const player = makePlayer();
    setTile(world, SPAWN_TX + 6, SPAWN_TY, TileType.Campfire);

    expect(isNearCampfire(world, player, 5)).toBe(false);
    expect(isNearCampfire(world, player, 6)).toBe(true);
  });

  it('heals +3 HP/s from the regen buff and decrements buff timers', () => {
    const state = makeState();
    state.player.hp = 50;
    state.player.buffs = {
      ironskinTimer: 10,
      swiftnessTimer: 10,
      regenTimer: 10,
      campfireActive: false,
    };

    updatePlayerBuffs(state, 1);

    expect(state.player.hp).toBe(53);
    expect(state.player.buffs).toMatchObject({
      ironskinTimer: 9,
      swiftnessTimer: 9,
      regenTimer: 9,
      campfireActive: false,
    });
  });

  it('heals +2 HP/s from a nearby campfire and marks campfireActive', () => {
    const state = makeState();
    state.player.hp = 50;
    setTile(state.world, SPAWN_TX, SPAWN_TY, TileType.Campfire);

    updatePlayerBuffs(state, 1);

    expect(state.player.hp).toBe(52);
    expect(state.player.buffs?.campfireActive).toBe(true);
  });

  it('stacks regen and campfire for +5 HP/s and clamps at max HP', () => {
    const state = makeState();
    state.player.hp = 96;
    state.player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 5,
      campfireActive: false,
    };
    setTile(state.world, SPAWN_TX, SPAWN_TY, TileType.Campfire);

    updatePlayerBuffs(state, 2);

    expect(state.player.hp).toBe(100);
    expect(state.player.buffs?.regenTimer).toBe(3);
  });

  it('accumulates fractional healing into clean whole HP', () => {
    const state = makeState();
    state.player.hp = 50;
    state.player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 180,
      campfireActive: false,
    };

    updatePlayerBuffs(state, 0.1);
    updatePlayerBuffs(state, 0.1);
    updatePlayerBuffs(state, 0.1);
    expect(state.player.hp).toBe(50);
    expect(state.player.regenAccumulator).toBeCloseTo(0.9, 5);

    updatePlayerBuffs(state, 0.1);
    expect(state.player.hp).toBe(51);
    expect(state.player.regenAccumulator).toBeCloseTo(0.2, 5);
  });

  it('expires buffs at zero and never heals a dead player', () => {
    const state = makeState();
    state.player.hp = 40;
    state.player.buffs = {
      ironskinTimer: 1,
      swiftnessTimer: 1,
      regenTimer: 1,
      campfireActive: true,
    };

    updatePlayerBuffs(state, 5);
    expect(state.player.buffs).toMatchObject({
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
    });
    expect(state.player.hp).toBe(40);

    state.player.dead = true;
    state.player.hp = 10;
    state.player.buffs!.regenTimer = 100;
    setTile(state.world, SPAWN_TX, SPAWN_TY, TileType.Campfire);
    updatePlayerBuffs(state, 1);

    expect(state.player.hp).toBe(10);
    expect(state.player.buffs?.campfireActive).toBe(false);
  });
});

describe('fall damage immunity', () => {
  it('is granted by the Lucky Horseshoe and absent without it', () => {
    const player = makePlayer();
    expect(hasFallDamageImmunity(player)).toBe(false);

    player.accessories = ['lucky_horseshoe', null, null];
    expect(hasFallDamageImmunity(player)).toBe(true);
  });

  it('is also granted by wings and the UFO mount', () => {
    const wingPlayer = makePlayer({ accessories: ['angel_wings', null, null] });
    expect(hasFallDamageImmunity(wingPlayer)).toBe(true);

    const ufoPlayer = makePlayer({ mountedUfo: true });
    expect(hasFallDamageImmunity(ufoPlayer)).toBe(true);
  });
});

describe('expert mode', () => {
  it('toggles expert mode, announces it and updates the stat multiplier', () => {
    const state = makeState();
    const onStatusMessage = vi.fn();
    expect(getExpertStatMultiplier(state)).toBe(1);

    expect(toggleExpertMode(state, { onStatusMessage })).toBe(true);
    expect(state.expertMode).toBe(true);
    expect(getExpertStatMultiplier(state)).toBe(1.35);
    expect(onStatusMessage).toHaveBeenCalledWith(
      '👑 专家模式已开启：Boss 战利品升级，击杀 Boss 额外掉落专家宝藏袋！',
    );

    expect(toggleExpertMode(state, { onStatusMessage })).toBe(false);
    expect(state.expertMode).toBe(false);
    expect(getExpertStatMultiplier(state)).toBe(1);
    expect(onStatusMessage).toHaveBeenLastCalledWith('已切换回经典模式');
  });

  it('falls back to state.statusMessage when no callback is supplied', () => {
    const state = makeState();
    toggleExpertMode(state);

    expect(state.expertMode).toBe(true);
    expect(state.statusMessage).toContain('专家模式已开启');
    expect(state.statusMessageTimer).toBeGreaterThan(0);
  });

  it('drops no treasure bag in classic mode', () => {
    const state = makeState();
    const onDropItem = vi.fn();
    const onSpawnParticle = vi.fn();

    expect(
      dropExpertTreasureBagIfEnabled(state, 320, 480, '暗夜之眼', {
        onDropItem,
        onSpawnParticle,
      }),
    ).toBe(false);

    expect(onDropItem).not.toHaveBeenCalled();
    expect(onSpawnParticle).not.toHaveBeenCalled();
    expect(state.drops).toHaveLength(0);
  });

  it('routes the treasure bag through onDropItem in expert mode', () => {
    const state = makeState();
    state.expertMode = true;
    const onDropItem = vi.fn();
    const onFloatingText = vi.fn();
    const onStatusMessage = vi.fn();

    expect(
      dropExpertTreasureBagIfEnabled(state, 320, 480, '暗夜之眼', {
        onDropItem,
        onFloatingText,
        onStatusMessage,
      }),
    ).toBe(true);

    expect(onDropItem).toHaveBeenCalledWith(320, 480, 'treasure_bag', 1);
    expect(onFloatingText).toHaveBeenCalledWith(320, 466, '专家宝藏袋！', '#facc15');
    expect(onStatusMessage).toHaveBeenCalledWith(
      '专家模式奖励：暗夜之眼 掉落了专家宝藏袋！',
    );
    expect(state.drops).toHaveLength(0);
  });

  it('pushes a DropEntity directly when no drop callback exists', () => {
    const state = makeState();
    state.expertMode = true;

    expect(dropExpertTreasureBagIfEnabled(state, 320, 480, '史莱姆王')).toBe(true);

    expect(state.drops).toHaveLength(1);
    expect(state.drops[0]).toMatchObject({
      id: 100,
      x: 320,
      y: 480,
      itemId: 'treasure_bag',
      count: 1,
    });
    expect(state.nextEntityId).toBe(101);
  });
});

describe('expert treasure bags', () => {
  it('opens a bag: consumes it, grants coins, buff potions and the first rare prize', () => {
    const state = makeState();
    state.player.coins = 100;
    state.player.inventory[5] = { itemId: 'treasure_bag', count: 2 };
    const onSpawnParticle = vi.fn();
    const onFloatingText = vi.fn();
    const onStatusMessage = vi.fn();

    expect(
      openTreasureBag(state, 5, {
        onSpawnParticle,
        onFloatingText,
        onStatusMessage,
      }),
    ).toBe(true);

    expect(state.player.inventory[5]).toEqual({ itemId: 'treasure_bag', count: 1 });
    expect(state.treasureBagsOpened).toBe(1);
    expect(state.player.coins).toBe(320);
    expect(countItem(state.player, 'ironskin_potion')).toBe(2);
    expect(countItem(state.player, 'swiftness_potion')).toBe(2);
    expect(countItem(state.player, 'regen_potion')).toBe(2);
    expect(countItem(state.player, 'starfury')).toBe(1);
    expect(onFloatingText).toHaveBeenCalledWith(
      state.player.x + state.player.width / 2,
      state.player.y - 12,
      '开启专家宝藏袋！',
      '#facc15',
    );
    expect(onStatusMessage).toHaveBeenCalledWith(
      expect.stringContaining('星怒 ×1'),
    );
    expect(onSpawnParticle).toHaveBeenCalledTimes(2);
  });

  it('rotates rare prizes across four bags and clears the last bag slot', () => {
    const state = makeState();
    state.player.inventory[20] = { itemId: 'treasure_bag', count: 4 };

    for (let index = 0; index < 4; index += 1) {
      expect(openTreasureBag(state, 20)).toBe(true);
    }

    expect(state.player.inventory[20]).toBeNull();
    expect(state.treasureBagsOpened).toBe(4);
    expect(state.player.coins).toBe(880);
    expect(countItem(state.player, 'ironskin_potion')).toBe(8);
    expect(countItem(state.player, 'swiftness_potion')).toBe(8);
    expect(countItem(state.player, 'regen_potion')).toBe(8);
    expect(countItem(state.player, 'starfury')).toBe(1);
    expect(countItem(state.player, 'lucky_horseshoe')).toBe(1);
    expect(countItem(state.player, 'hallowed_bar')).toBe(5);
    expect(countItem(state.player, 'luminite_bar')).toBe(5);
  });

  it('rejects non-bag, empty and invalid slots without incrementing the counter', () => {
    const state = makeState();
    state.player.inventory[0] = { itemId: 'healing_potion', count: 2 };

    expect(openTreasureBag(state, 0)).toBe(false);
    expect(openTreasureBag(state, 1)).toBe(false);
    expect(openTreasureBag(state, -1)).toBe(false);
    expect(openTreasureBag(state, state.player.inventory.length)).toBe(false);
    expect(state.treasureBagsOpened ?? 0).toBe(0);
    expect(state.player.coins).toBe(0);
    expect(state.player.inventory[0]).toEqual({
      itemId: 'healing_potion',
      count: 2,
    });
  });
});
