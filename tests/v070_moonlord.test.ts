import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialMoonLord,
  damageMoonLordPart,
  drawMoonLord,
  drawMoonLordBossBar,
  summonMoonLord,
  updateMoonLord,
} from '../src/systems/MoonLordSystem';
import type { BossCallbacks } from '../src/systems/BossSystem';
import type { GameState, PlayerState, WorldData } from '../src/types';

function makeMinimalWorld(): WorldData {
  const width = 40;
  const height = 30;
  return {
    width,
    height,
    seed: 7070,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(15),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 400,
    y: 420,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 400,
    maxHp: 400,
    mana: 200,
    maxMana: 200,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 400,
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
    moonLord: createInitialMoonLord(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime, dayCount: 10, ambientLight: 0.9 },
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
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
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
    font: '',
    textAlign: 'left',
    globalCompositeOperation: 'source-over',
  } as unknown as CanvasRenderingContext2D;
}

describe('v0.7.0 Finale Boss: Moon Lord', () => {
  it('summons at any time of day, consumes celestial_sigil, and initializes all 4 parts', () => {
    // Missing sigil fails
    const emptyState = makeState(0.25);
    expect(summonMoonLord(emptyState)).toBe(false);
    expect(emptyState.moonLord?.active).toBe(false);

    // Daytime summon succeeds with celestial_sigil
    const dayState = makeState(0.25);
    addItem(dayState.player, 'celestial_sigil', 2);
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    expect(summonMoonLord(dayState, callbacks)).toBe(true);
    expect(countItem(dayState.player, 'celestial_sigil')).toBe(1);

    const ml = dayState.moonLord!;
    expect(ml.active).toBe(true);
    expect(ml.name).toBe('月亮领主');
    expect(ml.coreExposed).toBe(false);

    // Part stats and relative layout
    expect(ml.leftHand.name).toBe('左掌真眼');
    expect(ml.leftHand.hp).toBe(900);
    expect(ml.leftHand.radius).toBe(26);
    expect(ml.leftHand.open).toBe(true);
    expect(ml.leftHand.x).toBe(ml.x - 165);
    expect(ml.leftHand.y).toBe(ml.y + 36);

    expect(ml.rightHand.name).toBe('右掌真眼');
    expect(ml.rightHand.hp).toBe(900);
    expect(ml.rightHand.radius).toBe(26);
    expect(ml.rightHand.open).toBe(true);
    expect(ml.rightHand.x).toBe(ml.x + 165);
    expect(ml.rightHand.y).toBe(ml.y + 36);

    expect(ml.forehead.name).toBe('额头真眼');
    expect(ml.forehead.hp).toBe(1100);
    expect(ml.forehead.radius).toBe(28);
    expect(ml.forehead.open).toBe(true);
    expect(ml.forehead.x).toBe(ml.x);
    expect(ml.forehead.y).toBe(ml.y - 78);

    expect(ml.core.name).toBe('月亮核心');
    expect(ml.core.hp).toBe(1600);
    expect(ml.core.radius).toBe(34);
    expect(ml.core.open).toBe(false);
    expect(ml.core.x).toBe(ml.x);
    expect(ml.core.y).toBe(ml.y + 48);

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(1.0, 12);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '灭顶之灾即将降临…终极 Boss「月亮领主」苏醒了！',
    );
    expect(callbacks.onSpawnParticle).toHaveBeenCalledWith(
      ml.x,
      ml.y,
      '#2dd4bf',
      48,
    );

    // Refuses duplicate summon while already active
    expect(summonMoonLord(dayState, callbacks)).toBe(false);
    expect(countItem(dayState.player, 'celestial_sigil')).toBe(1);

    // Nighttime summon also works
    const nightState = makeState(0.85);
    expect(summonMoonLord(nightState, undefined, { consumeItem: false })).toBe(
      true,
    );
  });

  it('rejects damage on closed eyes, sealed core, or parts in invulnerability window', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Sealed core is immune
    expect(damageMoonLordPart(state, 'core', 500)).toBe(false);
    expect(ml.core.hp).toBe(1600);

    // Closed eye is immune
    ml.leftHand.open = false;
    expect(damageMoonLordPart(state, 'left_hand', 250)).toBe(false);
    expect(ml.leftHand.hp).toBe(900);

    // Open eye takes damage and enters 0.1s invulnerability window
    ml.leftHand.open = true;
    expect(damageMoonLordPart(state, 'left_hand', 120)).toBe(true);
    expect(ml.leftHand.hp).toBe(780);
    expect(ml.leftHand.invulnTimer).toBeCloseTo(0.1, 5);

    // Immediate follow-up hit blocked by invulnTimer
    expect(damageMoonLordPart(state, 'left_hand', 120)).toBe(false);
    expect(ml.leftHand.hp).toBe(780);
  });

  it('exposes the Moon Core automatically once all three True Eyes are destroyed', () => {
    const state = makeState(0.4);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
      onHit: vi.fn(),
      onSpawnParticle: vi.fn(),
      onFloatingText: vi.fn(),
    };

    expect(damageMoonLordPart(state, 'left_hand', 900, callbacks)).toBe(true);
    expect(ml.leftHand.alive).toBe(false);
    expect(ml.coreExposed).toBe(false);
    expect(ml.core.open).toBe(false);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '月亮领主的真眼被击碎了！',
    );

    expect(damageMoonLordPart(state, 'right_hand', 900, callbacks)).toBe(true);
    expect(ml.rightHand.alive).toBe(false);
    expect(ml.coreExposed).toBe(false);

    expect(damageMoonLordPart(state, 'forehead', 1100, callbacks)).toBe(true);
    expect(ml.forehead.alive).toBe(false);
    expect(ml.coreExposed).toBe(true);
    expect(ml.core.open).toBe(true);

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.9, 11);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '三只真眼已全部摧毁！月亮领主的胸腔核心彻底暴露！',
    );
  });

  it('completes ultimate victory with coins, luminite_bar, solar_wings, and potions on core defeat', () => {
    const state = makeState(0.5);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Destroy all three true eyes to expose core
    damageMoonLordPart(state, 'left_hand', 900);
    damageMoonLordPart(state, 'right_hand', 900);
    damageMoonLordPart(state, 'forehead', 1100);
    expect(ml.coreExposed).toBe(true);

    const callbacks: BossCallbacks = {
      onVictory: vi.fn(),
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    expect(damageMoonLordPart(state, 'core', 1600, callbacks)).toBe(true);

    expect(ml.active).toBe(false);
    expect(ml.defeated).toBe(true);
    expect(ml.defeatedCount).toBe(1);
    expect(state.moonLordVictoryShown).toBe(true);
    expect(state.player.coins).toBe(800);

    const luminite = state.drops.find((d) => d.itemId === 'luminite_bar');
    const wings = state.drops.find((d) => d.itemId === 'solar_wings');
    const potions = state.drops.find((d) => d.itemId === 'healing_potion');
    expect(luminite?.count).toBe(25);
    expect(wings?.count).toBe(1);
    expect(potions?.count).toBe(6);

    expect(callbacks.onVictory).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(1.2, 14);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '宇宙传奇诞生！你击败了终极 Boss「月亮领主」，获得了夜明锭与日耀之翼！',
    );
  });

  it('cycles true eyes between open (5.0s) and closed (2.2s) while smoothly tracking the player', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Move player horizontally to test tracking
    state.player.x += 220;
    const startX = ml.x;

    // Advance 5.2s: leftHand starts at openTimer = 5.0 -> closes
    for (let i = 0; i < 52; i += 1) {
      updateMoonLord(state, 0.1);
    }
    expect(ml.x).toBeGreaterThan(startX + 100);
    expect(ml.leftHand.open).toBe(false);

    // Advance another 2.3s: leftHand reopens
    for (let i = 0; i < 23; i += 1) {
      updateMoonLord(state, 0.1);
    }
    expect(ml.leftHand.open).toBe(true);
  });

  it('fires phantasmal_sphere (34 dmg, non-homing) and phantasmal_bolt (26 dmg) from alive hands', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);

    // Advance 2.2s so both hands fire
    for (let i = 0; i < 22; i += 1) {
      updateMoonLord(state, 0.1);
    }

    const spheres = state.projectiles.filter(
      (p) => p.kind === 'phantasmal_sphere',
    );
    const bolts = state.projectiles.filter(
      (p) => p.kind === 'phantasmal_bolt',
    );

    expect(spheres.length).toBeGreaterThanOrEqual(1);
    expect(spheres[0].damage).toBe(34);
    expect(spheres[0].homing).toBe(false);
    expect(spheres[0].fromPlayer).toBe(false);

    expect(bolts.length).toBeGreaterThanOrEqual(1);
    expect(bolts[0].damage).toBe(26);
    expect(bolts[0].fromPlayer).toBe(false);
  });

  it('advances Phantasmal Deathray idle -> telegraph -> firing -> idle and damages player on sweep hit', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onHurt: vi.fn(),
    };

    expect(ml.rayState).toBe('idle');

    // Advance 4.6s -> enters telegraph
    for (let i = 0; i < 46; i += 1) {
      updateMoonLord(state, 0.1, callbacks);
    }
    expect(ml.rayState).toBe('telegraph');

    // Advance 1.2s -> enters firing
    for (let i = 0; i < 12; i += 1) {
      updateMoonLord(state, 0.1, callbacks);
    }
    expect(ml.rayState).toBe('firing');
    expect(callbacks.onBossRoar).toHaveBeenCalled();

    // Sweep across stationary player over 2.1s -> player takes 48 deathray damage and state returns to idle
    const hpBeforeSweep = state.player.hp;
    const angleStart = ml.rayAngle;
    for (let i = 0; i < 21; i += 1) {
      updateMoonLord(state, 0.1, callbacks);
    }
    expect(ml.rayAngle).not.toBe(angleStart);
    expect(state.player.hp).toBeLessThan(hpBeforeSweep);
    expect(hpBeforeSweep - state.player.hp).toBe(48);
    expect(ml.rayState).toBe('idle');
  });

  it('retreats and deactivates when the player dies', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;
    const yBefore = ml.y;

    state.player.dead = true;
    const onStatusMessage = vi.fn();
    updateMoonLord(state, 0.2, { onStatusMessage });

    expect(ml.active).toBe(false);
    expect(ml.y).toBeLessThan(yBefore);
    expect(onStatusMessage).toHaveBeenCalled();
  });

  it('renders Moon Lord and its boss bar across all phases and ray states without throwing', () => {
    const state = makeState(0.3);
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;
    const ctx = createMockCanvasContext();

    // Phase 1: open/closed/destroyed eyes, sealed core, idle ray
    ml.leftHand.open = true;
    ml.rightHand.open = false;
    ml.forehead.open = true;
    ml.rayState = 'idle';
    expect(() => drawMoonLord(ctx, state, 1000)).not.toThrow();
    expect(() => drawMoonLordBossBar(ctx, ml, 900, 360, 48)).not.toThrow();

    // Telegraph ray
    ml.rayState = 'telegraph';
    ml.rayTimer = 0.5;
    expect(() => drawMoonLord(ctx, state, 1500)).not.toThrow();

    // Phase 2: all true eyes destroyed, core exposed, firing deathray
    ml.leftHand.alive = false;
    ml.rightHand.alive = false;
    ml.forehead.alive = false;
    ml.coreExposed = true;
    ml.core.open = true;
    ml.rayState = 'firing';
    ml.rayTimer = 1.0;
    expect(() => drawMoonLord(ctx, state, 2000)).not.toThrow();
    expect(() => drawMoonLordBossBar(ctx, ml, 900, 360, 48)).not.toThrow();
  });
});
