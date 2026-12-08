import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import {
  createInitialMoonLord,
  damageMoonLordPart,
  drawMoonLord,
  drawMoonLordBossBar,
  getMoonLordAnimState,
  summonMoonLord,
  updateMoonLord,
} from '../src/systems/MoonLordSystem';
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
    x: 420,
    y: 440,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 500,
    maxHp: 500,
    mana: 200,
    maxMana: 200,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 420,
    spawnY: 440,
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

function makeState(): GameState {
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
    time: { dayTime: 0.35, dayCount: 12, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: 960,
      height: 640,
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

interface InstrumentedContext {
  ctx: CanvasRenderingContext2D;
  counts: {
    save: number;
    restore: number;
    bezierCurveTo: number;
    quadraticCurveTo: number;
    arc: number;
    createLinearGradient: number;
    createRadialGradient: number;
    stroke: number;
    fill: number;
  };
}

function createInstrumentedCanvasContext(): InstrumentedContext {
  const counts = {
    save: 0,
    restore: 0,
    bezierCurveTo: 0,
    quadraticCurveTo: 0,
    arc: 0,
    createLinearGradient: 0,
    createRadialGradient: 0,
    stroke: 0,
    fill: 0,
  };
  const gradient = {
    addColorStop: vi.fn(),
  };

  const ctx = {
    save: vi.fn(() => {
      counts.save += 1;
    }),
    restore: vi.fn(() => {
      counts.restore += 1;
    }),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(() => {
      counts.quadraticCurveTo += 1;
    }),
    bezierCurveTo: vi.fn(() => {
      counts.bezierCurveTo += 1;
    }),
    arc: vi.fn(() => {
      counts.arc += 1;
    }),
    arcTo: vi.fn(),
    fill: vi.fn(() => {
      counts.fill += 1;
    }),
    stroke: vi.fn(() => {
      counts.stroke += 1;
    }),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn(() => {
      counts.createLinearGradient += 1;
      return gradient;
    }),
    createRadialGradient: vi.fn(() => {
      counts.createRadialGradient += 1;
      return gradient;
    }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    globalCompositeOperation: 'source-over',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, counts };
}

describe('v0.8.0 Moon Lord Visual Overhaul & Living Animations', () => {
  it('smoothly eases eyelid openness (0..1 over ~0.25s) and coreShutter instead of snapping abruptly', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Initially all three True Eyes are fully open, core shutter sealed
    let anim = getMoonLordAnimState(state);
    expect(anim.leftEyelid).toBe(1);
    expect(anim.rightEyelid).toBe(1);
    expect(anim.foreheadEyelid).toBe(1);
    expect(anim.coreShutter).toBe(0);

    // Close leftHand and advance 0.1s (< 0.25s): must be partway closed, not snapped to 0
    ml.leftHand.open = false;
    ml.leftHand.openTimer = 2.0;
    updateMoonLord(state, 0.1);
    anim = getMoonLordAnimState(state);
    expect(anim.leftEyelid).toBeGreaterThan(0.1);
    expect(anim.leftEyelid).toBeLessThan(0.9);

    // Advance another 0.2s (total 0.3s > 0.25s): reaches fully closed 0
    updateMoonLord(state, 0.2);
    anim = getMoonLordAnimState(state);
    expect(anim.leftEyelid).toBe(0);

    // Reopen leftHand and verify smooth opening transition
    ml.leftHand.open = true;
    ml.leftHand.openTimer = 5.0;
    updateMoonLord(state, 0.12);
    anim = getMoonLordAnimState(state);
    expect(anim.leftEyelid).toBeGreaterThan(0.1);
    expect(anim.leftEyelid).toBeLessThan(0.9);

    updateMoonLord(state, 0.2);
    expect(getMoonLordAnimState(state).leftEyelid).toBe(1);

    // Expose core and verify coreShutter eases open smoothly
    damageMoonLordPart(state, 'left_hand', 900);
    damageMoonLordPart(state, 'right_hand', 900);
    damageMoonLordPart(state, 'forehead', 1100);
    expect(ml.coreExposed).toBe(true);

    updateMoonLord(state, 0.15);
    anim = getMoonLordAnimState(state);
    expect(anim.coreShutter).toBeGreaterThan(0.1);
    expect(anim.coreShutter).toBeLessThan(0.9);

    updateMoonLord(state, 0.3);
    expect(getMoonLordAnimState(state).coreShutter).toBe(1);
  });

  it('animates pre-shot hand charge sigil ramp-up and post-shot cast recoil kickback/decay', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Left hand shootTimer starts at 1.2s; advance to 0.2s before shot -> charge ramps > 0
    ml.leftHand.shootTimer = 0.22;
    updateMoonLord(state, 0.05);
    let anim = getMoonLordAnimState(state);
    expect(anim.leftCharge).toBeGreaterThan(0.5);
    expect(anim.leftRecoil).toBe(0);

    // Advance past shot release -> projectile spawns, leftRecoil spikes to 1.0, leftCharge resets to 0
    const projBefore = state.projectiles.length;
    updateMoonLord(state, 0.2);
    anim = getMoonLordAnimState(state);
    expect(state.projectiles.length).toBeGreaterThan(projBefore);
    expect(anim.leftRecoil).toBe(1);
    expect(anim.leftCharge).toBe(0);

    // Subsequent ticks smoothly decay recoil back toward 0
    updateMoonLord(state, 0.15);
    const midRecoil = getMoonLordAnimState(state).leftRecoil;
    expect(midRecoil).toBeGreaterThan(0.1);
    expect(midRecoil).toBeLessThan(0.95);

    updateMoonLord(state, 0.4);
    expect(getMoonLordAnimState(state).leftRecoil).toBe(0);
  });

  it('animates headTilt, torso breathPhase, and Deathray jaw-tentacle flare across ray states', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Idle breathing advances breathPhase and keeps jawFlare at 0
    updateMoonLord(state, 0.5);
    let anim = getMoonLordAnimState(state);
    expect(anim.breathPhase).toBeCloseTo(1.0, 4);
    expect(anim.jawFlare).toBe(0);

    // Enter telegraph -> jawFlare rises
    ml.rayState = 'telegraph';
    ml.rayTimer = 0.55;
    ml.rayAngle = Math.PI * 0.35;
    for (let i = 0; i < 6; i += 1) {
      updateMoonLord(state, 0.05);
    }
    anim = getMoonLordAnimState(state);
    expect(anim.jawFlare).toBeGreaterThan(0.3);

    // Enter firing -> jawFlare approaches 1 and head tilts significantly
    ml.rayState = 'firing';
    ml.rayTimer = 1.5;
    ml.rayAngle = 0.3;
    for (let i = 0; i < 12; i += 1) {
      updateMoonLord(state, 0.05);
    }
    anim = getMoonLordAnimState(state);
    expect(anim.jawFlare).toBeGreaterThan(0.8);
    expect(Math.abs(anim.headTilt)).toBeGreaterThan(0.1);
  });

  it('spawns and orbits Detached True Eye of Cthulhu phantom wisps with comet trails as eyes break', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);

    expect(getMoonLordAnimState(state).detachedEyes).toHaveLength(0);

    // Break left hand -> 1 phantom eye spawned
    expect(damageMoonLordPart(state, 'left_hand', 900)).toBe(true);
    let wisps = getMoonLordAnimState(state).detachedEyes;
    expect(wisps).toHaveLength(1);
    expect(wisps[0].source).toBe('left_hand');

    const startX = wisps[0].x;
    const startY = wisps[0].y;

    // Advance simulation -> phantom orbits and populates ethereal comet trail
    for (let i = 0; i < 12; i += 1) {
      updateMoonLord(state, 0.08);
    }
    wisps = getMoonLordAnimState(state).detachedEyes;
    expect(Math.hypot(wisps[0].x - startX, wisps[0].y - startY)).toBeGreaterThan(15);
    expect(wisps[0].trail.length).toBeGreaterThanOrEqual(6);

    // Break remaining two true eyes -> 3 phantom wisps total
    expect(damageMoonLordPart(state, 'right_hand', 900)).toBe(true);
    expect(damageMoonLordPart(state, 'forehead', 1100)).toBe(true);
    expect(getMoonLordAnimState(state).detachedEyes).toHaveLength(3);
  });

  it('keeps ctx.save()/ctx.restore() strictly balanced with zero exceptions across all visual states', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    const scenarios: Array<{ label: string; setup: () => void; now: number }> = [
      {
        label: 'normal 3-eyes-open',
        setup: () => {
          ml.leftHand.open = true;
          ml.rightHand.open = true;
          ml.forehead.open = true;
          ml.rayState = 'idle';
          updateMoonLord(state, 0.05);
        },
        now: 1000,
      },
      {
        label: 'mid-blink & fully closed eyes',
        setup: () => {
          ml.leftHand.open = false;
          ml.rightHand.open = false;
          ml.forehead.open = false;
          ml.leftHand.openTimer = 2.0;
          ml.rightHand.openTimer = 2.0;
          ml.forehead.openTimer = 2.0;
          updateMoonLord(state, 0.12); // mid-blink
        },
        now: 1400,
      },
      {
        label: 'deathray telegraph with hand charge',
        setup: () => {
          ml.forehead.open = true;
          ml.rayState = 'telegraph';
          ml.rayTimer = 0.5;
          ml.leftHand.shootTimer = 0.15;
          updateMoonLord(state, 0.05);
        },
        now: 2100,
      },
      {
        label: 'deathray firing with hand recoil',
        setup: () => {
          ml.rayState = 'firing';
          ml.rayTimer = 1.2;
          ml.rightHand.shootTimer = 0.01;
          updateMoonLord(state, 0.05);
        },
        now: 2800,
      },
      {
        label: '1-2 eyes broken with orbiting phantom wisps',
        setup: () => {
          ml.leftHand.open = true;
          ml.rightHand.open = true;
          ml.leftHand.invulnTimer = 0;
          ml.rightHand.invulnTimer = 0;
          damageMoonLordPart(state, 'left_hand', 900);
          damageMoonLordPart(state, 'right_hand', 900);
          for (let i = 0; i < 6; i += 1) {
            updateMoonLord(state, 0.08);
          }
        },
        now: 3600,
      },
      {
        label: 'all 3 eyes broken + core exposed + core deathray firing',
        setup: () => {
          ml.forehead.open = true;
          ml.forehead.invulnTimer = 0;
          damageMoonLordPart(state, 'forehead', 1100);
          ml.rayState = 'firing';
          ml.rayTimer = 1.1;
          for (let i = 0; i < 8; i += 1) {
            updateMoonLord(state, 0.06);
          }
        },
        now: 4400,
      },
    ];

    for (const scenario of scenarios) {
      scenario.setup();
      const { ctx, counts } = createInstrumentedCanvasContext();
      expect(() => drawMoonLord(ctx, state, scenario.now), scenario.label).not.toThrow();
      expect(() => drawMoonLordBossBar(ctx, ml, 960, 380, 44), scenario.label).not.toThrow();
      expect(counts.save, `${scenario.label}: save/restore balance`).toBe(counts.restore);
      expect(counts.save, `${scenario.label}: actually drew layers`).toBeGreaterThan(6);
    }
  });

  it('produces rich Canvas2D geometry (Bezier curves, quadratic curves, arcs, and gradients)', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;

    // Advance slightly so all systems are live
    ml.leftHand.shootTimer = 0.15;
    ml.rayState = 'firing';
    ml.rayTimer = 1.0;
    updateMoonLord(state, 0.05);

    const { ctx, counts } = createInstrumentedCanvasContext();
    drawMoonLord(ctx, state, 5000);

    expect(counts.save).toBe(counts.restore);
    // Tentacles, rotated ellipses (slit pupils, heart chambers, thoracic cavity), cranium, palms
    expect(counts.bezierCurveTo).toBeGreaterThanOrEqual(25);
    // Ribs, IK arm segments, curved claws, eyelids, helical deathray ribbons
    expect(counts.quadraticCurveTo).toBeGreaterThanOrEqual(60);
    // Celestial rings, stardust motes, eyes, joints, spots, bursts
    expect(counts.arc).toBeGreaterThanOrEqual(60);
    // Nebula, torso, limbs, head, eyes, heart, deathray gradients
    expect(counts.createRadialGradient + counts.createLinearGradient).toBeGreaterThanOrEqual(15);
  });

  it('increases draw complexity noticeably during Deathray firing and with detached True Eye phantoms', () => {
    const state = makeState();
    expect(summonMoonLord(state, undefined, { consumeItem: false })).toBe(true);
    const ml = state.moonLord!;
    updateMoonLord(state, 0.05);

    // Baseline idle render
    const idleCtx = createInstrumentedCanvasContext();
    drawMoonLord(idleCtx.ctx, state, 1000);

    // Deathray firing render adds helical ribbons + muzzle flare + sparks
    ml.rayState = 'firing';
    ml.rayTimer = 1.0;
    const rayCtx = createInstrumentedCanvasContext();
    drawMoonLord(rayCtx.ctx, state, 1200);
    expect(rayCtx.counts.quadraticCurveTo).toBeGreaterThan(idleCtx.counts.quadraticCurveTo + 20);
    expect(rayCtx.counts.stroke).toBeGreaterThan(idleCtx.counts.stroke + 10);

    // Destroy eyes & advance so 3 detached phantom wisps with comet trails render
    ml.rayState = 'idle';
    damageMoonLordPart(state, 'left_hand', 900);
    damageMoonLordPart(state, 'right_hand', 900);
    damageMoonLordPart(state, 'forehead', 1100);
    for (let i = 0; i < 10; i += 1) {
      updateMoonLord(state, 0.08);
    }

    const exposedCtx = createInstrumentedCanvasContext();
    drawMoonLord(exposedCtx.ctx, state, 2400);
    expect(exposedCtx.counts.save).toBe(exposedCtx.counts.restore);
    expect(exposedCtx.counts.arc).toBeGreaterThan(idleCtx.counts.arc);
  });
});
