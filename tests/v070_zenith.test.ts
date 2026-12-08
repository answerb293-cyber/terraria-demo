import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import {
  SOLAR_WING_FLIGHT_TIME,
  ZENITH_BLADE_COLORS,
  drawCelestialProjectile,
  drawSolarWings,
  drawZenithHeldAura,
  drawZenithSwingArc,
  getMaxWingFlightTime,
  hasAnyWings,
  spawnZenithVolley,
} from '../src/render/ZenithVfx';
import type { GameState, PlayerState, ProjectileEntity } from '../src/types';

function makePlayer(accessories: PlayerState['accessories'] = [null, null, null]): PlayerState {
  return {
    x: 200,
    y: 300,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 200,
    spawnY: 300,
    equippedArmor: null,
    accessories,
    wingFlightTime: SOLAR_WING_FLIGHT_TIME,
    isGliding: false,
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.16,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeMinimalState(player = makePlayer()): GameState {
  return {
    world: {
      width: 16,
      height: 16,
      seed: 1,
      tiles: new Uint8Array(16 * 16),
      light: new Float32Array(16 * 16),
      surfaceHeights: new Int16Array(16),
    },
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
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 10,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

interface MockCanvasMetrics {
  saves: number;
  restores: number;
  fills: number;
  strokes: number;
  fillRects: number;
}

function createMockCtx(): { ctx: CanvasRenderingContext2D; metrics: MockCanvasMetrics } {
  const metrics: MockCanvasMetrics = {
    saves: 0,
    restores: 0,
    fills: 0,
    strokes: 0,
    fillRects: 0,
  };
  const noopGrad = {
    addColorStop: () => {},
  } as unknown as CanvasGradient;

  const mock = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: () => {
      metrics.saves += 1;
    },
    restore: () => {
      metrics.restores += 1;
    },
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => {
      metrics.fills += 1;
    },
    stroke: () => {
      metrics.strokes += 1;
    },
    fillRect: () => {
      metrics.fillRects += 1;
    },
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
  };

  return { ctx: mock as unknown as CanvasRenderingContext2D, metrics };
}

describe('v0.7.0 Zenith VFX, Solar Wings & Celestial Projectiles', () => {
  it('getMaxWingFlightTime distinguishes no wings (0), angel_wings (1.8), and solar_wings (3.2 priority)', () => {
    expect(SOLAR_WING_FLIGHT_TIME).toBe(3.2);
    expect(getMaxWingFlightTime(makePlayer([null, null, null]))).toBe(0);
    expect(getMaxWingFlightTime(makePlayer(['angel_wings', null, null]))).toBe(1.8);
    expect(getMaxWingFlightTime(makePlayer([null, 'solar_wings', null]))).toBe(3.2);
    // Solar wings take priority over Angel wings when both are equipped
    expect(getMaxWingFlightTime(makePlayer(['angel_wings', 'solar_wings', null]))).toBe(3.2);
  });

  it('hasAnyWings accurately detects angel_wings and solar_wings', () => {
    expect(hasAnyWings(makePlayer([null, null, null]))).toBe(false);
    expect(hasAnyWings(makePlayer(['hermes_boots', 'cobalt_shield', null]))).toBe(false);
    expect(hasAnyWings(makePlayer(['angel_wings', null, null]))).toBe(true);
    expect(hasAnyWings(makePlayer([null, null, 'solar_wings']))).toBe(true);
    expect(hasAnyWings(makePlayer(['angel_wings', 'solar_wings', null]))).toBe(true);
  });

  it('spawnZenithVolley spawns 3 fast piercing zenith_blade projectiles aimed toward the target with spread', () => {
    const state = makeMinimalState();
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    const targetX = centerX + 300;
    const targetY = centerY - 60;
    const expectedAngle = Math.atan2(targetY - centerY, targetX - centerX);

    const spawned = spawnZenithVolley(state, targetX, targetY);
    expect(spawned).toBe(3);
    expect(state.projectiles).toHaveLength(3);

    const ids = new Set<number>();
    const angles: number[] = [];
    for (const proj of state.projectiles) {
      expect(proj.kind).toBe('zenith_blade');
      expect(proj.fromPlayer).toBe(true);
      expect(proj.damage).toBe(72);
      expect(proj.life).toBeCloseTo(0.65, 5);
      expect(Math.hypot(proj.vx, proj.vy)).toBeCloseTo(680, 3);
      ids.add(proj.id);

      const angle = Math.atan2(proj.vy, proj.vx);
      angles.push(angle);
      // Every blade flies generally toward the target direction
      expect(Math.cos(angle - expectedAngle)).toBeGreaterThan(0.95);
    }

    expect(ids.size).toBe(3);
    // 3 distinct arc spread angles
    expect(new Set(angles.map((a) => a.toFixed(3))).size).toBe(3);
  });

  it('spawnZenithVolley attaches diverse iconic sword theme colors across volleys', () => {
    const state = makeMinimalState();
    spawnZenithVolley(state, 500, 300);
    const firstBatchColors = state.projectiles.map((p) => p.color);
    expect(new Set(firstBatchColors).size).toBe(3);
    for (const c of firstBatchColors) {
      expect(ZENITH_BLADE_COLORS).toContain(c);
    }

    spawnZenithVolley(state, 500, 300);
    const allColors = new Set(state.projectiles.map((p) => p.color));
    expect(allColors.size).toBe(6);
  });

  it('spawnZenithVolley falls back to player facing when cursor overlaps player center', () => {
    const player = makePlayer();
    player.facing = -1;
    const state = makeMinimalState(player);
    const cx = player.x + player.width / 2;
    const cy = player.y + player.height / 2;

    expect(spawnZenithVolley(state, cx, cy)).toBe(3);
    for (const proj of state.projectiles) {
      expect(proj.vx).toBeLessThan(0);
      expect(Math.hypot(proj.vx, proj.vy)).toBeCloseTo(680, 3);
    }
  });

  it('drawCelestialProjectile returns true for zenith_blade, phantasmal_sphere, and phantasmal_bolt and false for others', () => {
    const { ctx, metrics } = createMockCtx();
    const base: Omit<ProjectileEntity, 'kind'> = {
      id: 42,
      x: 120,
      y: 80,
      vx: 300,
      vy: -120,
      damage: 72,
      fromPlayer: true,
      life: 0.6,
      color: '#10b981',
    };

    expect(drawCelestialProjectile(ctx, { ...base, kind: 'zenith_blade' }, 1500)).toBe(true);
    expect(drawCelestialProjectile(ctx, { ...base, kind: 'phantasmal_sphere', fromPlayer: false }, 1600)).toBe(true);
    expect(drawCelestialProjectile(ctx, { ...base, kind: 'phantasmal_bolt', fromPlayer: false }, 1700)).toBe(true);

    expect(metrics.fills).toBeGreaterThan(0);
    expect(metrics.saves).toBe(metrics.restores);

    const fillsBeforeUnmatched = metrics.fills;
    expect(drawCelestialProjectile(ctx, { ...base, kind: 'arrow' }, 1800)).toBe(false);
    expect(drawCelestialProjectile(ctx, { ...base, kind: 'terra_beam' }, 1800)).toBe(false);
    expect(drawCelestialProjectile(ctx, { ...base, kind: undefined }, 1800)).toBe(false);
    expect(metrics.fills).toBe(fillsBeforeUnmatched);
  });

  it('drawSolarWings, drawZenithHeldAura, and drawZenithSwingArc render cleanly with balanced canvas state', () => {
    const { ctx, metrics } = createMockCtx();
    const flyingPlayer = makePlayer(['solar_wings', null, null]);
    flyingPlayer.onGround = false;
    flyingPlayer.isGliding = true;
    flyingPlayer.wingFlightTime = 1.6;

    expect(() => drawSolarWings(ctx, 100, 140, flyingPlayer, 2000)).not.toThrow();
    expect(metrics.fillRects).toBeGreaterThanOrEqual(2); // flight meter frame + orange-gold fill

    expect(() => drawZenithHeldAura(ctx, 30, 2100)).not.toThrow();
    expect(() => drawZenithSwingArc(ctx, 30, 0.45, 2200)).not.toThrow();
    expect(() => drawZenithSwingArc(ctx, 30, 0, 2200)).not.toThrow();

    expect(metrics.fills).toBeGreaterThan(10);
    expect(metrics.strokes).toBeGreaterThan(0);
    expect(metrics.saves).toBe(metrics.restores);
  });
});
