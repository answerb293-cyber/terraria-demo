import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, PLAYER_BASE_MAX_MANA, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  GameState,
  MinionKind,
  PlayerState,
  WorldData,
} from '../src/types';
import {
  MINION_STATS,
  createMinionEntity,
  dismissAllMinions,
  drawMinions,
  getMinionCap,
  getMinionLabel,
  summonMinion,
  updateMinions,
} from '../src/systems/MinionSystem';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 30;
const GROUND_ROW = 20;
const GROUND_TOP = GROUND_ROW * TILE_SIZE;

function makeWorld(): WorldData {
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let y = GROUND_ROW; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      tiles[y * WORLD_WIDTH + x] = 1;
    }
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(GROUND_ROW),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 40 * TILE_SIZE,
    y: GROUND_TOP - 28,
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
    spawnX: 40 * TILE_SIZE,
    spawnY: GROUND_TOP - 28,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.2,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<GameState> = {}): GameState {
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
      maxHp: 420,
      damage: 18,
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
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: 900,
      height: 600,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    minions: [],
    ...overrides,
  };
}

function makeEnemy(
  x: number,
  y: number,
  overrides: Partial<EnemyEntity> = {},
): EnemyEntity {
  return {
    id: 900,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp: 100,
    maxHp: 100,
    damage: 8,
    facing: 1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function createMockCanvasContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('v1.2.0 MinionSystem (召唤师随从系统)', () => {
  it('defines the three minion stat blocks and labels', () => {
    expect(MINION_STATS.baby_slime).toMatchObject({
      label: '史莱姆宝宝',
      damage: 12,
      manaCost: 10,
      width: 14,
      height: 12,
    });
    expect(MINION_STATS.mini_twins).toMatchObject({
      label: '双子小魔眼',
      damage: 28,
      manaCost: 14,
    });
    expect(MINION_STATS.stardust_dragon).toMatchObject({
      label: '星尘之龙',
      damage: 48,
      manaCost: 18,
    });
    expect(getMinionLabel('stardust_dragon')).toBe('星尘之龙');
  });

  it('returns a base minion cap of 2 and 3 with the Pygmy Necklace equipped', () => {
    const player = makePlayer();
    expect(getMinionCap(player)).toBe(2);

    player.accessories = ['pygmy_necklace', null, null];
    expect(getMinionCap(player)).toBe(3);
  });

  it('creates a clean minion entity and seeds the dragon trail with 10 segments', () => {
    const slime = createMinionEntity(7, 'baby_slime', 100, 200);
    expect(slime).toMatchObject({
      id: 7,
      kind: 'baby_slime',
      x: 100,
      y: 200,
      vx: 0,
      vy: 0,
      width: 14,
      height: 12,
      damage: 12,
      facing: 1,
      attackCooldown: 0,
      animTimer: 0,
    });
    expect(slime.trail).toBeUndefined();

    const dragon = createMinionEntity(8, 'stardust_dragon', 100, 200);
    expect(dragon.trail).toHaveLength(10);
    expect(dragon.trail?.[0]).toEqual({ x: 100, y: 200 });
    expect(dragon.trail?.[9]).toEqual({ x: 10, y: 200 });
  });

  const summonCases: Array<[MinionKind, number]> = [
    ['baby_slime', 10],
    ['mini_twins', 14],
    ['stardust_dragon', 18],
  ];
  for (const [kind, cost] of summonCases) {
    it(`summoning ${kind} deducts ${cost} mana`, () => {
      const state = makeState();
      const onStatusMessage = vi.fn();
      expect(summonMinion(state, kind, { onStatusMessage })).toBe(true);
      expect(state.player.mana).toBe(100 - cost);
      expect(state.minions).toHaveLength(1);
      expect(state.minions?.[0].kind).toBe(kind);
      expect(state.nextEntityId).toBe(2);
      expect(onStatusMessage).toHaveBeenCalledWith(
        expect.stringContaining(MINION_STATS[kind].label),
      );
    });
  }

  it('falls back to PLAYER_BASE_MAX_MANA when mana is undefined', () => {
    const state = makeState({ player: makePlayer({ mana: undefined }) });
    expect(summonMinion(state, 'baby_slime')).toBe(true);
    expect(state.player.mana).toBe(PLAYER_BASE_MAX_MANA - 10);
  });

  it('refuses to summon when mana is insufficient and keeps mana untouched', () => {
    const state = makeState({ player: makePlayer({ mana: 5 }) });
    const onStatusMessage = vi.fn();
    expect(summonMinion(state, 'stardust_dragon', { onStatusMessage })).toBe(
      false,
    );
    expect(state.player.mana).toBe(5);
    expect(state.minions).toHaveLength(0);
    expect(onStatusMessage).toHaveBeenCalledWith('魔力不足，无法召唤随从');
  });

  it('replaces the oldest minion when summoning beyond the cap', () => {
    const state = makeState({ player: makePlayer({ mana: 100 }) });
    expect(summonMinion(state, 'baby_slime')).toBe(true);
    expect(summonMinion(state, 'mini_twins')).toBe(true);
    expect(state.minions?.map((minion) => minion.kind)).toEqual([
      'baby_slime',
      'mini_twins',
    ]);

    expect(summonMinion(state, 'stardust_dragon')).toBe(true);
    expect(state.minions?.map((minion) => minion.kind)).toEqual([
      'mini_twins',
      'stardust_dragon',
    ]);
  });

  it('dismisses every minion and reports the dismissed count', () => {
    const state = makeState();
    const onStatusMessage = vi.fn();
    const onSpawnParticle = vi.fn();
    summonMinion(state, 'baby_slime', { onStatusMessage });
    summonMinion(state, 'mini_twins', { onStatusMessage });

    const dismissed = dismissAllMinions(state, {
      onStatusMessage,
      onSpawnParticle,
    });
    expect(dismissed).toBe(2);
    expect(state.minions).toEqual([]);
    expect(onStatusMessage).toHaveBeenCalledWith('已解散全部随从');
    expect(onSpawnParticle).toHaveBeenCalled();

    expect(dismissAllMinions(state, { onStatusMessage })).toBe(0);
  });

  it('makes the baby slime chase and deal 12 contact damage to a nearby enemy', () => {
    const state = makeState();
    summonMinion(state, 'baby_slime', undefined, { free: true });
    const slime = state.minions?.[0];
    expect(slime).toBeDefined();
    if (!slime) {
      return;
    }

    const enemy = makeEnemy(
      slime.x + slime.width + 2,
      slime.y,
      { hp: 100, maxHp: 100 },
    );
    state.enemies.push(enemy);
    const onHit = vi.fn();

    updateMinions(state, 1 / 60, { onHit });

    expect(enemy.hp).toBe(100 - 12);
    expect(onHit).toHaveBeenCalled();
    expect(slime.attackCooldown).toBeCloseTo(0.45, 5);
  });

  it('makes the mini twins hover and fire a 28-damage minion laser at an enemy', () => {
    const state = makeState();
    summonMinion(state, 'mini_twins', undefined, { free: true });
    const twins = state.minions?.[0];
    expect(twins).toBeDefined();
    if (!twins) {
      return;
    }

    state.enemies.push(
      makeEnemy(twins.x + twins.width / 2 + 200, twins.y),
    );

    updateMinions(state, 1 / 60);

    expect(state.projectiles).toHaveLength(1);
    const laser = state.projectiles[0];
    expect(laser.fromPlayer).toBe(true);
    expect(laser.kind).toBe('minion_laser');
    expect(laser.damage).toBe(28);
    expect(laser.life).toBeCloseTo(1.1, 5);
    expect(Math.hypot(laser.vx, laser.vy)).toBeCloseTo(560, 3);
    expect(laser.vx).toBeGreaterThan(0);
    expect(state.projectiles).toHaveLength(1);

    // Second frame is gated by the 0.72s attack cooldown.
    updateMinions(state, 1 / 60);
    expect(state.projectiles).toHaveLength(1);
  });

  it('keeps exactly 10 dragon trail segments while hunting', () => {
    const state = makeState();
    summonMinion(state, 'stardust_dragon', undefined, { free: true });
    const dragon = state.minions?.[0];
    expect(dragon).toBeDefined();
    if (!dragon) {
      return;
    }

    for (let frame = 0; frame < 12; frame += 1) {
      updateMinions(state, 1 / 60);
    }

    expect(dragon.trail).toHaveLength(10);
    const head = {
      x: dragon.x + dragon.width / 2,
      y: dragon.y + dragon.height / 2,
    };
    expect(dragon.trail?.[0].x).toBeCloseTo(head.x, 5);
    expect(dragon.trail?.[0].y).toBeCloseTo(head.y, 5);
  });

  it('makes the stardust dragon weave toward an enemy and deal 48 contact damage', () => {
    const state = makeState();
    summonMinion(state, 'stardust_dragon', undefined, { free: true });
    const dragon = state.minions?.[0];
    expect(dragon).toBeDefined();
    if (!dragon) {
      return;
    }

    const enemy = makeEnemy(
      dragon.x + dragon.width / 2 + 12,
      dragon.y,
      { hp: 100, maxHp: 100 },
    );
    state.enemies.push(enemy);

    updateMinions(state, 1 / 60);

    expect(enemy.hp).toBe(100 - 48);
    expect(dragon.attackCooldown).toBeCloseTo(0.28, 5);
    expect(dragon.trail).toHaveLength(10);
  });

  it('teleports a distant minion back beside the player', () => {
    const state = makeState();
    summonMinion(state, 'baby_slime', undefined, { free: true });
    const slime = state.minions?.[0];
    expect(slime).toBeDefined();
    if (!slime) {
      return;
    }

    slime.x = state.player.x + 900;
    slime.y = state.player.y;
    updateMinions(state, 1 / 60);

    const playerCenterX = state.player.x + state.player.width / 2;
    const playerCenterY = state.player.y + state.player.height / 2;
    expect(slime.x + slime.width / 2).toBeCloseTo(playerCenterX - 18, 5);
    expect(slime.y + slime.height / 2).toBeCloseTo(playerCenterY - 24, 5);
  });

  it('trims excess minions when the Pygmy Necklace is unequipped', () => {
    const state = makeState({
      player: makePlayer({
        mana: 100,
        accessories: ['pygmy_necklace', null, null],
      }),
    });
    expect(summonMinion(state, 'baby_slime')).toBe(true);
    expect(summonMinion(state, 'mini_twins')).toBe(true);
    expect(summonMinion(state, 'stardust_dragon')).toBe(true);
    expect(state.minions).toHaveLength(3);

    state.player.accessories = [null, null, null];
    updateMinions(state, 1 / 60);

    expect(state.minions).toHaveLength(2);
    expect(state.minions?.map((minion) => minion.kind)).toEqual([
      'baby_slime',
      'mini_twins',
    ]);
  });

  it('deals minion damage to an active boss through its damage function', () => {
    const state = makeState();
    summonMinion(state, 'stardust_dragon', undefined, { free: true });
    const dragon = state.minions?.[0];
    expect(dragon).toBeDefined();
    if (!dragon) {
      return;
    }

    state.boss = {
      ...state.boss,
      active: true,
      x: dragon.x + dragon.width / 2 + 10,
      y: dragon.y + dragon.height / 2,
      hp: 200,
      maxHp: 200,
      invulnTimer: 0,
    };

    updateMinions(state, 1 / 60);

    expect(state.boss.hp).toBe(200 - 48);
  });

  it('renders all three minion kinds without throwing', () => {
    const state = makeState({
      player: makePlayer({
        accessories: ['pygmy_necklace', null, null],
      }),
    });
    summonMinion(state, 'baby_slime', undefined, { free: true });
    summonMinion(state, 'mini_twins', undefined, { free: true });
    summonMinion(state, 'stardust_dragon', undefined, { free: true });
    expect(state.minions).toHaveLength(3);

    const ctx = createMockCanvasContext();
    expect(() => drawMinions(ctx, state, 1000)).not.toThrow();
    expect(drawMinions(ctx, makeState(), 1000)).toBeUndefined();
  });
});
