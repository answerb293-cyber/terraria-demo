import { describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import type {
  EnemyEntity,
  GameState,
  PlayerState,
  WorldData,
} from '../src/types';
import { countItem } from '../src/systems/InventorySystem';
import {
  PILLAR_CORE_HP,
  PILLAR_META,
  PILLAR_SHIELD_TARGET,
  createInitialLunarEvent,
  damagePillar,
  drawCelestialEnemy,
  drawLunarPillars,
  drawLunarSkyEffect,
  getNearestActivePillar,
  onCelestialEnemyKilled,
  startLunarEvent,
  updateLunarEvent,
} from '../src/systems/LunarPillarsSystem';

const SPAWN_TX = 588;
const SURFACE_TY = 60;

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(SURFACE_TY);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
  };
}

function makePlayer(): PlayerState {
  return {
    x: SPAWN_TX * TILE_SIZE,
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
    spawnX: SPAWN_TX * TILE_SIZE,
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

function giveMedallion(state: GameState, count = 1): void {
  state.player.inventory[0] = { itemId: 'cultist_medallion', count };
}

function placePlayerAtPillar(state: GameState, kind: string): void {
  const pillar = state.lunarEvent?.pillars.find((entry) => entry.kind === kind);
  if (!pillar) {
    throw new Error(`missing pillar ${kind}`);
  }
  state.player.x = pillar.x + 22 - state.player.width / 2;
  state.player.y = pillar.y + 48 - state.player.height / 2;
}

function breakShield(state: GameState, kind: string): void {
  const pillar = state.lunarEvent?.pillars.find((entry) => entry.kind === kind);
  if (!pillar) {
    throw new Error(`missing pillar ${kind}`);
  }
  pillar.shieldBroken = true;
  pillar.shieldKills = pillar.shieldTarget;
}

function makeCelestialEnemy(
  id: number,
  kind: EnemyEntity['kind'],
  x: number,
  y: number,
): EnemyEntity {
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 20,
    height: 18,
    hp: 100,
    maxHp: 100,
    damage: 20,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function createMockContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
      if (property === 'measureText') {
        return () => ({ width: 96 });
      }
      if (
        property === 'createLinearGradient' ||
        property === 'createRadialGradient'
      ) {
        return () => gradient;
      }
      const existing = Reflect.get(object, property);
      if (existing !== undefined) {
        return existing;
      }
      return () => undefined;
    },
    set(object, property, value) {
      return Reflect.set(object, property, value);
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('v1.4.0 lunar event bootstrap', () => {
  it('creates an inactive empty lunar event by default', () => {
    expect(createInitialLunarEvent()).toEqual({
      active: false,
      pillars: [],
      clearedCount: 0,
    });
  });

  it('spawns four alive shielded pillars at the expected 3x-world coordinates', () => {
    const state = makeState();
    expect(startLunarEvent(state)).toBe(true);

    const event = state.lunarEvent;
    expect(event?.active).toBe(true);
    expect(event?.clearedCount).toBe(0);
    expect(event?.pillars.map((pillar) => pillar.kind)).toEqual([
      'solar',
      'stardust',
      'vortex',
      'nebula',
    ]);

    const expectedTx = {
      solar: SPAWN_TX + 34,
      stardust: SPAWN_TX - 44,
      vortex: Math.floor(WORLD_WIDTH * 0.6),
      nebula: Math.floor(WORLD_WIDTH * 0.78),
    };
    for (const pillar of event?.pillars ?? []) {
      expect(pillar.alive).toBe(true);
      expect(pillar.shieldBroken).toBe(false);
      expect(pillar.shieldKills).toBe(0);
      expect(pillar.shieldTarget).toBe(PILLAR_SHIELD_TARGET);
      expect(pillar.hp).toBe(PILLAR_CORE_HP);
      expect(pillar.maxHp).toBe(PILLAR_CORE_HP);
      expect(pillar.x).toBe(expectedTx[pillar.kind] * TILE_SIZE);
      expect(pillar.y).toBe(SURFACE_TY * TILE_SIZE - 108);
      expect(pillar.name).toBe(PILLAR_META[pillar.kind].name);
    }
  });

  it('refuses a double start and keeps the existing pillars untouched', () => {
    const state = makeState();
    const callbacks = { onStatusMessage: vi.fn() };
    expect(startLunarEvent(state, callbacks)).toBe(true);
    const firstPillars = state.lunarEvent?.pillars;

    expect(startLunarEvent(state, callbacks)).toBe(false);
    expect(state.lunarEvent?.pillars).toBe(firstPillars);
    expect(callbacks.onStatusMessage).toHaveBeenLastCalledWith(
      '天界四柱月亮事件正在进行中！',
    );
  });

  it('consumes one cultist medallion when consumeItem is requested', () => {
    const state = makeState();
    giveMedallion(state, 2);
    expect(startLunarEvent(state, undefined, { consumeItem: true })).toBe(true);
    expect(countItem(state.player, 'cultist_medallion')).toBe(1);
  });

  it('fails to start without a cultist medallion and leaves the event inactive', () => {
    const state = makeState();
    const callbacks = { onStatusMessage: vi.fn() };
    expect(
      startLunarEvent(state, callbacks, { consumeItem: true }),
    ).toBe(false);
    expect(state.lunarEvent).toBeUndefined();
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '缺少天界信物，无法召唤四座天界柱！',
    );
  });

  it('does not consume a medallion when consumeItem is omitted', () => {
    const state = makeState();
    giveMedallion(state, 1);
    expect(startLunarEvent(state)).toBe(true);
    expect(countItem(state.player, 'cultist_medallion')).toBe(1);
  });
});

describe('v1.4.0 pillar shields and celestial kills', () => {
  it('bounces damage off an intact shield without changing core HP', () => {
    const state = makeState();
    startLunarEvent(state);
    const pillar = state.lunarEvent?.pillars[0];
    if (!pillar) {
      throw new Error('missing solar pillar');
    }
    const callbacks = {
      onFloatingText: vi.fn(),
      onSpawnParticle: vi.fn(),
      onHit: vi.fn(),
    };

    expect(damagePillar(state, pillar, 400, callbacks)).toBe(false);
    expect(pillar.hp).toBe(PILLAR_CORE_HP);
    expect(pillar.invulnTimer).toBeCloseTo(0.25);
    expect(pillar.shieldBroken).toBe(false);
    expect(callbacks.onHit).not.toHaveBeenCalled();
    expect(callbacks.onFloatingText).toHaveBeenCalledWith(
      pillar.x,
      pillar.y - 30,
      '护盾免疫（先击杀守卫）',
      '#bae6fd',
    );
    expect(callbacks.onSpawnParticle).toHaveBeenCalledWith(
      pillar.x,
      pillar.y,
      '#bae6fd',
      10,
    );
  });

  it('increments only the matching pillar shield on celestial kills', () => {
    const state = makeState();
    startLunarEvent(state);

    expect(onCelestialEnemyKilled(state, 'solar_corite')).toBe(true);
    const solar = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'solar',
    );
    const vortex = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'vortex',
    );
    expect(solar?.shieldKills).toBe(1);
    expect(vortex?.shieldKills).toBe(0);

    expect(onCelestialEnemyKilled(state, 'solar_corite')).toBe(true);
    expect(solar?.shieldKills).toBe(2);

    // Non-celestial enemies and unrelated celestial guards do not count.
    expect(onCelestialEnemyKilled(state, 'slime')).toBe(false);
    expect(onCelestialEnemyKilled(state, 'vortex_hornet')).toBe(true);
    expect(solar?.shieldKills).toBe(2);
    expect(vortex?.shieldKills).toBe(1);
  });

  it('breaks the shield exactly on the twelfth matching kill', () => {
    const state = makeState();
    startLunarEvent(state);
    const pillar = state.lunarEvent?.pillars[0];
    if (!pillar) {
      throw new Error('missing solar pillar');
    }
    const callbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onFloatingText: vi.fn(),
      onStatusMessage: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    for (let kill = 1; kill < PILLAR_SHIELD_TARGET; kill += 1) {
      expect(onCelestialEnemyKilled(state, 'solar_corite', callbacks)).toBe(
        true,
      );
      expect(pillar.shieldBroken).toBe(false);
    }
    expect(pillar.shieldKills).toBe(11);

    expect(onCelestialEnemyKilled(state, 'solar_corite', callbacks)).toBe(true);
    expect(pillar.shieldKills).toBe(PILLAR_SHIELD_TARGET);
    expect(pillar.shieldBroken).toBe(true);
    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.35, 5);
    expect(callbacks.onFloatingText).toHaveBeenCalledWith(
      pillar.x,
      pillar.y - 46,
      '护盾已破碎！',
      '#fde047',
    );
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      `💥 ${pillar.name} 的天界护盾已破碎！现在可以摧毁核心！`,
    );
  });

  it('returns false while the lunar event is inactive', () => {
    const state = makeState();
    expect(onCelestialEnemyKilled(state, 'solar_corite')).toBe(false);
  });
});

describe('v1.4.0 pillar core damage and rewards', () => {
  it('damages the core once unshielded and respects the hit cooldown', () => {
    const state = makeState();
    startLunarEvent(state);
    const pillar = state.lunarEvent?.pillars[0];
    if (!pillar) {
      throw new Error('missing solar pillar');
    }
    breakShield(state, 'solar');
    const callbacks = {
      onHit: vi.fn(),
      onFloatingText: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    expect(damagePillar(state, pillar, 200, callbacks)).toBe(true);
    expect(pillar.hp).toBe(PILLAR_CORE_HP - 200);
    expect(pillar.invulnTimer).toBeCloseTo(0.14);
    expect(callbacks.onHit).toHaveBeenCalledTimes(1);
    expect(callbacks.onFloatingText).toHaveBeenCalledWith(
      pillar.x,
      pillar.y - 30,
      '-200',
      PILLAR_META.solar.accent,
    );

    // A second hit during the cooldown is rejected.
    expect(damagePillar(state, pillar, 200, callbacks)).toBe(false);
    expect(pillar.hp).toBe(PILLAR_CORE_HP - 200);

    pillar.invulnTimer = 0;
    expect(damagePillar(state, pillar, 100, callbacks)).toBe(true);
    expect(pillar.hp).toBe(PILLAR_CORE_HP - 300);
  });

  it('destroys a pillar at zero HP and grants fragments, weapon and 200 coins', () => {
    const state = makeState();
    startLunarEvent(state);
    const pillar = state.lunarEvent?.pillars.find(
      (entry) => entry.kind === 'vortex',
    );
    if (!pillar) {
      throw new Error('missing vortex pillar');
    }
    breakShield(state, 'vortex');
    const callbacks = {
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    expect(damagePillar(state, pillar, PILLAR_CORE_HP, callbacks)).toBe(true);
    expect(pillar.alive).toBe(false);
    expect(pillar.hp).toBe(0);
    expect(countItem(state.player, 'vortex_fragment')).toBe(12);
    expect(countItem(state.player, 'vortex_beater')).toBe(1);
    expect(state.player.coins).toBe(200);
    expect(state.lunarEvent?.active).toBe(true);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.45, 7);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '🌟 星旋柱 已摧毁！获得 星旋机枪、碎片 ×12 与 200 金币！',
    );
  });

  it('ends the event and grants the grand reward after all four pillars die', () => {
    const state = makeState();
    startLunarEvent(state);
    const callbacks = {
      onVictory: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    for (const pillar of state.lunarEvent?.pillars ?? []) {
      breakShield(state, pillar.kind);
      expect(damagePillar(state, pillar, PILLAR_CORE_HP, callbacks)).toBe(true);
    }

    expect(state.lunarEvent?.active).toBe(false);
    expect(state.lunarEvent?.clearedCount).toBe(1);
    expect(countItem(state.player, 'celestial_sigil')).toBe(2);
    expect(countItem(state.player, 'luminite_bar')).toBe(15);
    // Four pillars x 200 coins plus the 800-coin event completion bonus.
    expect(state.player.coins).toBe(1600);
    expect(callbacks.onVictory).toHaveBeenCalledTimes(1);
    expect(callbacks.onStatusMessage).toHaveBeenLastCalledWith(
      '🌌 天界四柱已全部摧毁！月亮事件胜利：获得天界符 ×2、夜明锭 ×15 与 800 金币！',
    );

    // A cleared event stays inactive and blocks further shield progress.
    expect(onCelestialEnemyKilled(state, 'solar_corite')).toBe(false);
  });
});

describe('v1.4.0 celestial pillar updates and targeting', () => {
  it('spawns matching celestial enemies near a pillar the player is fighting', () => {
    const state = makeState();
    startLunarEvent(state);
    placePlayerAtPillar(state, 'solar');
    const solar = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'solar',
    );
    if (!solar) {
      throw new Error('missing solar pillar');
    }

    updateLunarEvent(state, 1.2);

    expect(state.enemies).toHaveLength(1);
    const enemy = state.enemies[0];
    expect(enemy.kind).toBe('solar_corite');
    expect(enemy.hp).toBe(130);
    expect(enemy.maxHp).toBe(130);
    expect(enemy.damage).toBe(34);
    expect(Math.abs(enemy.x - solar.x)).toBeLessThanOrEqual(160);
    expect(Math.abs(enemy.y - solar.y)).toBeLessThanOrEqual(60);
    expect(solar.spawnTimer).toBeCloseTo(2.6);
    expect(state.nextEntityId).toBe(2);
  });

  it('caps nearby celestial spawns at five and ignores distant pillars', () => {
    const state = makeState();
    startLunarEvent(state);
    placePlayerAtPillar(state, 'nebula');
    const nebula = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'nebula',
    );
    if (!nebula) {
      throw new Error('missing nebula pillar');
    }

    for (let i = 0; i < 5; i += 1) {
      state.enemies.push(
        makeCelestialEnemy(i + 1, 'nebula_floater', nebula.x + i * 4, nebula.y),
      );
    }
    nebula.spawnTimer = 0.1;

    updateLunarEvent(state, 0.2);
    expect(state.enemies).toHaveLength(5);
    expect(nebula.spawnTimer).toBeCloseTo(2.6);

    // Only the nebula pillar is close enough to tick its timer.
    const solar = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'solar',
    );
    expect(solar?.spawnTimer).toBeCloseTo(1.2);
  });

  it('returns the nearest living pillar inside range and null otherwise', () => {
    const state = makeState();
    startLunarEvent(state);
    const solar = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'solar',
    );
    if (!solar) {
      throw new Error('missing solar pillar');
    }

    placePlayerAtPillar(state, 'solar');
    expect(getNearestActivePillar(state)).toBe(solar);
    expect(getNearestActivePillar(state, 10)).toBe(solar);

    state.player.x = 0;
    state.player.y = 0;
    expect(getNearestActivePillar(state)).toBeNull();

    solar.alive = false;
    placePlayerAtPillar(state, 'stardust');
    expect(getNearestActivePillar(state)).not.toBe(solar);
  });
});

describe('v1.4.0 lunar renderer smoke tests', () => {
  it('draws the cosmic sky and all pillars without throwing', () => {
    const state = makeState();
    startLunarEvent(state);
    const ctx = createMockContext();
    placePlayerAtPillar(state, 'solar');
    const solar = state.lunarEvent?.pillars.find(
      (pillar) => pillar.kind === 'solar',
    );
    if (!solar) {
      throw new Error('missing solar pillar');
    }
    state.camera.x = solar.x - 400;
    state.camera.y = solar.y - 200;

    expect(() => drawLunarSkyEffect(ctx, state, 960, 540, 1000)).not.toThrow();
    expect(() => drawLunarPillars(ctx, state, 1000)).not.toThrow();

    solar.shieldBroken = true;
    expect(() => drawLunarPillars(ctx, state, 1400)).not.toThrow();
  });

  it('renders exactly the four celestial enemy kinds', () => {
    const ctx = createMockContext();
    const kinds: EnemyEntity['kind'][] = [
      'solar_corite',
      'vortex_hornet',
      'nebula_floater',
      'stardust_cell',
    ];
    kinds.forEach((kind, index) => {
      const enemy = makeCelestialEnemy(index + 1, kind, 100, 80);
      expect(drawCelestialEnemy(ctx, enemy, 1000)).toBe(true);
    });
    expect(
      drawCelestialEnemy(ctx, makeCelestialEnemy(9, 'slime', 100, 80), 1000),
    ).toBe(false);
  });
});
