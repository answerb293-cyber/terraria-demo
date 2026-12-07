import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, PLAYER_BASE_MAX_MANA, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type GameState,
  type WormBossState,
  type WorldData,
} from '../src/types';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  castMagicWeapon,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import {
  createInitialWormBoss,
  damageWormSegment,
  summonWormBoss,
  updateWormBoss,
} from '../src/systems/WormBossSystem';

function makeWorld(width = 60, height = 24): WorldData {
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

function makeState(): GameState {
  const world = makeWorld();
  const groundTop = (world.height - 2) * TILE_SIZE;
  return {
    world,
    player: {
      x: 5 * TILE_SIZE,
      y: groundTop - 28,
      vx: 0,
      vy: 0,
      width: 12,
      height: 28,
      facing: 1,
      onGround: true,
      dropThroughTimer: 0,
      hp: 100,
      maxHp: 100,
      mana: PLAYER_BASE_MAX_MANA,
      maxMana: PLAYER_BASE_MAX_MANA,
      invulnTimer: 0,
      respawnTimer: 0,
      dead: false,
      spawnX: 5 * TILE_SIZE,
      spawnY: groundTop - 28,
      equippedArmor: null,
      inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
      selectedSlot: 0,
      swingTimer: 0,
      swingDuration: 0.28,
      swingAngle: 0,
      useCooldown: 0,
      miningTarget: null,
      animTimer: 0,
    },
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

function requireWorm(state: GameState): WormBossState {
  if (!state.wormBoss) {
    throw new Error('wormBoss was not initialized');
  }
  return state.wormBoss;
}

function selectItem(state: GameState, itemId: 'spark_wand' | 'star_staff' | 'demonite_sword'): void {
  addItem(state.player, itemId, 1);
  state.player.selectedSlot = 0;
}

describe('castMagicWeapon', () => {
  it('casts a spark_wand fireball for 12 mana', () => {
    const state = makeState();
    selectItem(state, 'spark_wand');
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;

    expect(castMagicWeapon(state, centerX + 30, centerY)).toBe(true);
    expect(state.player.mana).toBe(PLAYER_BASE_MAX_MANA - 12);
    expect(state.projectiles).toHaveLength(1);

    const projectile = state.projectiles[0];
    expect(projectile.kind).toBe('fireball');
    expect(projectile.homing).toBe(false);
    expect(projectile.color).toBe('#fb923c');
    expect(projectile.life).toBeCloseTo(2.2);
    expect(Math.hypot(projectile.vx, projectile.vy)).toBeCloseTo(380);
  });

  it('casts a homing star for 18 mana', () => {
    const state = makeState();
    selectItem(state, 'star_staff');
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;

    expect(castMagicWeapon(state, centerX + 10, centerY - 40)).toBe(true);
    expect(state.player.mana).toBe(PLAYER_BASE_MAX_MANA - 18);
    expect(state.projectiles).toHaveLength(1);

    const projectile = state.projectiles[0];
    expect(projectile.kind).toBe('star');
    expect(projectile.homing).toBe(true);
    expect(projectile.color).toBe('#e879f9');
    expect(projectile.life).toBeCloseTo(3.0);
    expect(Math.hypot(projectile.vx, projectile.vy)).toBeCloseTo(340);
  });

  it('rejects the cast when mana is insufficient', () => {
    const state = makeState();
    selectItem(state, 'spark_wand');
    state.player.mana = 5;
    let message = '';

    expect(
      castMagicWeapon(state, state.player.x + 40, state.player.y, {
        onStatusMessage: (value) => {
          message = value;
        },
      }),
    ).toBe(false);
    expect(message).toBe('魔力不足！');
    expect(state.player.mana).toBe(5);
    expect(state.projectiles).toHaveLength(0);
  });
});

describe('summonWormBoss', () => {
  it('creates an inactive initial worm state', () => {
    const worm = createInitialWormBoss();
    expect(worm.active).toBe(false);
    expect(worm.segments).toHaveLength(0);
    expect(worm.defeated).toBe(false);
    expect(worm.defeatedCount).toBe(0);
  });

  it('fails when the player has no worm bait', () => {
    const state = makeState();
    let message = '';

    expect(
      summonWormBoss(state, {
        onStatusMessage: (value) => {
          message = value;
        },
      }),
    ).toBe(false);
    expect(message).toBe('蠕虫诱饵不足，无法召唤噬地巨虫');
    expect(requireWorm(state).active).toBe(false);
  });

  it('consumes one worm bait and spawns a 12-segment worm', () => {
    const state = makeState();
    addItem(state.player, 'worm_bait', 2);

    expect(summonWormBoss(state)).toBe(true);
    expect(countItem(state.player, 'worm_bait')).toBe(1);

    const worm = requireWorm(state);
    expect(worm.active).toBe(true);
    expect(worm.name).toBe('噬地巨虫');
    expect(worm.damage).toBe(20);
    expect(worm.segments).toHaveLength(12);
    expect(worm.segments[0].radius).toBe(22);
    for (const segment of worm.segments.slice(1)) {
      expect(segment.radius).toBe(18);
    }
    for (const segment of worm.segments) {
      expect(segment.hp).toBe(75);
      expect(segment.maxHp).toBe(75);
      expect(segment.invulnTimer).toBe(0);
      expect(segment.rotation).toBeCloseTo(-Math.PI / 2);
    }

    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    expect(worm.segments[0].x).toBeCloseTo(centerX);
    expect(worm.segments[0].y).toBeCloseTo(centerY + 260);
    expect(worm.segments[1].y - worm.segments[0].y).toBeCloseTo(22);
  });

  it('does not summon a second worm while one is active', () => {
    const state = makeState();
    addItem(state.player, 'worm_bait', 2);

    expect(summonWormBoss(state, undefined, false)).toBe(true);
    let message = '';
    expect(
      summonWormBoss(state, {
        onStatusMessage: (value) => {
          message = value;
        },
      }),
    ).toBe(false);
    expect(message).toBe('噬地巨虫已经在地下翻涌了！');
    expect(countItem(state.player, 'worm_bait')).toBe(2);
  });
});

describe('updateWormBoss', () => {
  it('advances the head and keeps body segments about 22px apart', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    const worm = requireWorm(state);
    const startX = worm.segments[0].x;
    const startY = worm.segments[0].y;

    updateWormBoss(state, 0.1);

    const head = worm.segments[0];
    expect(Math.hypot(head.x - startX, head.y - startY)).toBeGreaterThan(0);
    for (let index = 1; index < worm.segments.length; index += 1) {
      const previous = worm.segments[index - 1];
      const segment = worm.segments[index];
      expect(
        Math.hypot(previous.x - segment.x, previous.y - segment.y),
      ).toBeCloseTo(22, 5);
    }
  });

  it('damages the player when a segment touches the player AABB', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    const worm = requireWorm(state);
    const head = worm.segments[0];
    head.x = state.player.x + state.player.width / 2;
    head.y = state.player.y + state.player.height / 2;

    updateWormBoss(state, 0.016);

    expect(state.player.hp).toBeLessThan(100);
    expect(state.player.invulnTimer).toBeGreaterThan(0);
  });

  it('makes the head flee downward when the player is dead', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    const worm = requireWorm(state);
    state.player.dead = true;
    const startX = worm.segments[0].x;
    const startY = worm.segments[0].y;

    updateWormBoss(state, 0.1);

    expect(worm.segments[0].x).toBeCloseTo(startX);
    expect(worm.segments[0].vy).toBe(260);
    expect(worm.segments[0].y).toBeGreaterThan(startY);
  });
});

describe('damageWormSegment', () => {
  it('removes a segment once its HP reaches zero', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    const worm = requireWorm(state);

    expect(damageWormSegment(state, 0, 75)).toBe(true);
    expect(worm.segments).toHaveLength(11);
    expect(worm.active).toBe(true);
  });

  it('marks the worm defeated after every segment dies', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    const worm = requireWorm(state);

    let guard = 0;
    while (worm.segments.length > 0 && guard < 20) {
      expect(damageWormSegment(state, 0, 999)).toBe(true);
      guard += 1;
    }

    expect(guard).toBe(12);
    expect(worm.segments).toHaveLength(0);
    expect(worm.active).toBe(false);
    expect(worm.defeated).toBe(true);
    expect(worm.defeatedCount).toBe(1);
    expect(state.wormVictoryShown).toBe(true);
    expect(
      state.drops.some(
        (drop) => drop.itemId === 'demonite_ore' && drop.count === 12,
      ),
    ).toBe(true);
    expect(
      state.drops.some(
        (drop) => drop.itemId === 'healing_potion' && drop.count === 3,
      ),
    ).toBe(true);
  });
});

describe('CombatSystem worm boss integration', () => {
  it('lets a melee swing damage a worm segment', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    selectItem(state, 'demonite_sword');
    const worm = requireWorm(state);
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    worm.segments[0].x = centerX + 20;
    worm.segments[0].y = centerY;

    expect(performMeleeAttack(state, centerX + 20, centerY)).toBe(true);
    expect(worm.segments[0].hp).toBe(75 - 38);
  });

  it('lets a star projectile damage a worm segment and disappear', () => {
    const state = makeState();
    expect(summonWormBoss(state, undefined, false)).toBe(true);
    selectItem(state, 'star_staff');
    const worm = requireWorm(state);
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    worm.segments[0].x = centerX + 20;
    worm.segments[0].y = centerY;

    expect(castMagicWeapon(state, centerX + 20, centerY)).toBe(true);
    updateProjectiles(state, 0.02);

    expect(worm.segments[0].hp).toBe(75 - 30);
    expect(state.projectiles).toHaveLength(0);
  });
});
