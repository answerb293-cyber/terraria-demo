import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialQueenBee,
  damageQueenBee,
  drawQueenBee,
  drawQueenBeeBossBar,
  summonQueenBee,
  updateQueenBee,
} from '../src/systems/QueenBeeSystem';
import type { BossCallbacks } from '../src/systems/BossSystem';
import type { GameState, PlayerState, WorldData } from '../src/types';

function makeMinimalWorld(): WorldData {
  const width = 40;
  const height = 30;
  return {
    width,
    height,
    seed: 8080,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(15),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 320,
    y: 420,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 300,
    maxHp: 300,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 320,
    spawnY: 420,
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

function makeState(dayTime = 0.25): GameState {
  return {
    world: makeMinimalWorld(),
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
    queenBee: createInitialQueenBee(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime, dayCount: 3, ambientLight: 0.9 },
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
  };
}

function createMockCanvasContext(): CanvasRenderingContext2D {
  const gradient = {
    addColorStop: vi.fn(),
  };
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
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

describe('v0.8.0 Classic Boss: Queen Bee (蜂后)', () => {
  it('initializes Queen Bee state and summons any time of day by consuming abeemination', () => {
    const initial = createInitialQueenBee();
    expect(initial.active).toBe(false);
    expect(initial.name).toBe('蜂后');
    expect(initial.radius).toBe(30);
    expect(initial.hp).toBe(760);
    expect(initial.maxHp).toBe(760);
    expect(initial.damage).toBe(24);
    expect(initial.aiState).toBe('hover_bees');
    expect(initial.defeated).toBe(false);
    expect(initial.defeatedCount).toBe(0);

    // Missing abeemination fails and reports status
    const noItemState = makeState(0.2);
    const missingMsg = vi.fn();
    expect(summonQueenBee(noItemState, { onStatusMessage: missingMsg })).toBe(false);
    expect(missingMsg).toHaveBeenCalled();
    expect(noItemState.queenBee?.active).toBe(false);

    // Daytime summon with abeemination succeeds
    const state = makeState(0.25);
    addItem(state.player, 'abeemination', 2);
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onStatusMessage: vi.fn(),
    };
    expect(summonQueenBee(state, callbacks)).toBe(true);
    expect(countItem(state.player, 'abeemination')).toBe(1);

    const qb = state.queenBee!;
    expect(qb.active).toBe(true);
    expect(qb.hp).toBe(760);
    expect(qb.maxHp).toBe(760);
    expect(qb.aiState).toBe('hover_bees');
    expect(qb.aiTimer).toBe(2.6);
    expect(qb.shootTimer).toBe(0.7);
    expect(qb.enraged).toBe(false);
    expect(qb.y).toBe(state.player.y - 160);
    expect(qb.x).toBeGreaterThan(state.player.x);

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.6, 8);
    expect(callbacks.onSpawnParticle).toHaveBeenCalled();
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '蜂后苏醒了！小心高速横冲与毒针齐射！',
    );

    // Duplicate summon while active returns false without consuming extra item
    expect(summonQueenBee(state)).toBe(false);
    expect(countItem(state.player, 'abeemination')).toBe(1);
  });

  it('hovers above player, advances wingPhase, and fires aimed bee_stinger projectiles', () => {
    const state = makeState(0.8);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;

    // Advance 1.8s (within 2.6s hover duration) so at least 2 stingers are fired
    for (let i = 0; i < 18; i += 1) {
      updateQueenBee(state, 0.1);
    }

    expect(qb.aiState).toBe('hover_bees');
    expect(qb.wingPhase).toBeGreaterThan(40);
    expect(qb.y).toBeLessThan(state.player.y);

    const stingers = state.projectiles.filter((p) => p.kind === 'bee_stinger');
    expect(stingers.length).toBeGreaterThanOrEqual(2);
    expect(stingers[0].damage).toBe(18);
    expect(stingers[0].fromPlayer).toBe(false);
    expect(stingers[0].color).toBe('#facc15');
    expect(Math.hypot(stingers[0].vx, stingers[0].vy)).toBeCloseTo(330, 0);
  });

  it('fires 2-shot bee_stinger fan at faster cadence and flaps faster when enraged', () => {
    const state = makeState(0.4);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    qb.enraged = true;
    qb.shootTimer = 0.05;

    updateQueenBee(state, 0.1);

    const stingers = state.projectiles.filter((p) => p.kind === 'bee_stinger');
    expect(stingers).toHaveLength(2);
    expect(qb.shootTimer).toBeCloseTo(0.62, 2);
    expect(qb.wingPhase).toBeCloseTo(3.8, 2);
  });

  it('cycles hover_bees -> charge_prepare -> charging with golden afterimage trail and returns to hover_bees', () => {
    const state = makeState(0.35);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    // Advance past 2.6s hover -> enters charge_prepare with 3 charges
    for (let i = 0; i < 27; i += 1) {
      updateQueenBee(state, 0.1, callbacks);
    }
    expect(qb.aiState).toBe('charge_prepare');
    expect(qb.chargeCount).toBe(3);

    const firstChargeDir = qb.chargeDir;
    // Advance past 0.55s prepare -> enters charging
    for (let i = 0; i < 6; i += 1) {
      updateQueenBee(state, 0.1, callbacks);
    }
    expect(qb.aiState).toBe('charging');
    expect(Math.abs(qb.vx)).toBe(440);
    expect(qb.vy).toBe(0);
    expect(callbacks.onBossRoar).toHaveBeenCalled();

    // Advance during charge -> accumulates trail
    updateQueenBee(state, 0.1, callbacks);
    updateQueenBee(state, 0.1, callbacks);
    expect(qb.trail.length).toBeGreaterThanOrEqual(2);

    // Complete first charge -> flips direction and enters next charge_prepare
    for (let i = 0; i < 7; i += 1) {
      updateQueenBee(state, 0.1, callbacks);
    }
    expect(qb.aiState).toBe('charge_prepare');
    expect(qb.chargeCount).toBe(2);
    expect(qb.chargeDir).toBe(-firstChargeDir);

    // Finish remaining 2 charges -> returns to hover_bees
    for (let i = 0; i < 30; i += 1) {
      updateQueenBee(state, 0.1, callbacks);
    }
    expect(qb.aiState).toBe('hover_bees');
    expect(qb.chargeCount).toBe(0);
  });

  it('deals contact damage to player when overlapping', () => {
    const state = makeState(0.3);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    qb.x = state.player.x + state.player.width / 2;
    qb.y = state.player.y + state.player.height / 2;

    const hpBefore = state.player.hp;
    const onHurt = vi.fn();
    updateQueenBee(state, 0.05, { onHurt });

    expect(state.player.hp).toBeLessThan(hpBefore);
    expect(hpBefore - state.player.hp).toBe(24);
    expect(onHurt).toHaveBeenCalledTimes(1);
  });

  it('triggers enrage at <= 45% HP and respects invulnTimer', () => {
    const state = makeState(0.3);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    const callbacks: BossCallbacks = {
      onHit: vi.fn(),
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onFloatingText: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    // Deal 400 damage -> 360 HP (> 45% = 342) -> not enraged yet
    expect(damageQueenBee(state, 400, callbacks)).toBe(true);
    expect(qb.hp).toBe(360);
    expect(qb.enraged).toBe(false);
    expect(callbacks.onHit).toHaveBeenCalledTimes(1);
    expect(callbacks.onFloatingText).toHaveBeenCalledWith(
      qb.x,
      qb.y - qb.radius - 6,
      '-400',
      '#fde047',
    );

    // Blocked during invulnTimer
    expect(damageQueenBee(state, 50, callbacks)).toBe(false);
    expect(qb.hp).toBe(360);

    // Clear invuln and push to 340 HP (<= 342) -> enrages
    qb.invulnTimer = 0;
    expect(damageQueenBee(state, 20, callbacks)).toBe(true);
    expect(qb.hp).toBe(340);
    expect(qb.enraged).toBe(true);
    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.45, 7);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '蜂后陷入狂暴！冲锋与毒针更加迅猛！',
    );

    // Subsequent hits do not re-trigger enrage roar
    qb.invulnTimer = 0;
    expect(damageQueenBee(state, 30, callbacks)).toBe(true);
    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
  });

  it('awards coins, loot drops, and victory state on defeat', () => {
    const state = makeState(0.3);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    const callbacks: BossCallbacks = {
      onVictory: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    expect(damageQueenBee(state, 999, callbacks)).toBe(true);

    expect(qb.active).toBe(false);
    expect(qb.hp).toBe(0);
    expect(qb.defeated).toBe(true);
    expect(qb.defeatedCount).toBe(1);
    expect(state.queenBeeVictoryShown).toBe(true);
    expect(state.player.coins).toBe(180);

    const beeGun = state.drops.find((d) => d.itemId === 'bee_gun');
    const honeyComb = state.drops.find((d) => d.itemId === 'honey_comb');
    const potions = state.drops.find((d) => d.itemId === 'healing_potion');
    expect(beeGun?.count).toBe(1);
    expect(honeyComb?.count).toBe(1);
    expect(potions?.count).toBe(3);

    expect(callbacks.onVictory).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.8, 10);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '击败蜂后！获得蜂枪与蜂巢饰品！',
    );
  });

  it('retreats, deactivates, and clears trail when the player dies', () => {
    const state = makeState(0.3);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    qb.trail.push({ x: qb.x, y: qb.y, alpha: 0.5 });

    state.player.dead = true;
    const onStatusMessage = vi.fn();
    updateQueenBee(state, 0.1, { onStatusMessage });

    expect(qb.active).toBe(false);
    expect(qb.trail).toHaveLength(0);
    expect(onStatusMessage).toHaveBeenCalled();
  });

  it('renders Queen Bee and its honey-gold boss bar across all states without throwing', () => {
    const state = makeState(0.3);
    expect(summonQueenBee(state, undefined, { consumeItem: false })).toBe(true);
    const qb = state.queenBee!;
    const ctx = createMockCanvasContext();

    // Normal hover state
    expect(() => drawQueenBee(ctx, state, 1000)).not.toThrow();
    expect(() => drawQueenBeeBossBar(ctx, qb, 900, 340, 48)).not.toThrow();
    expect(ctx.fillText).toHaveBeenCalledWith('蜂后', expect.any(Number), expect.any(Number));

    // Charge prepare state
    qb.aiState = 'charge_prepare';
    qb.facing = -1;
    expect(() => drawQueenBee(ctx, state, 1400)).not.toThrow();

    // Enraged charging state with trail + hit flash
    qb.aiState = 'charging';
    qb.enraged = true;
    qb.invulnTimer = 0.1;
    qb.hp = 280;
    qb.trail = [
      { x: qb.x - 20, y: qb.y, alpha: 0.5 },
      { x: qb.x - 40, y: qb.y, alpha: 0.25 },
    ];
    expect(() => drawQueenBee(ctx, state, 1800)).not.toThrow();
    expect(() => drawQueenBeeBossBar(ctx, qb, 900, 340, 48)).not.toThrow();
    expect(ctx.fillText).toHaveBeenCalledWith(
      '蜂后 · 狂暴',
      expect.any(Number),
      expect.any(Number),
    );
  });
});
