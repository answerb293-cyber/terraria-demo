import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  GRAPPLE_MAX_LENGTH,
  GRAPPLE_PULL_SPEED,
  GRAPPLE_SHOOT_SPEED,
  drawGrappleHook,
  fireGrappleHook,
  releaseGrappleHook,
  updateGrappleHook,
} from '../src/systems/GrappleSystem';
import { TileType, type GameState, type PlayerState, type WorldData } from '../src/types';
import { setTile } from '../src/world/WorldGen';

function makeEmptyWorld(width = 80, height = 60): WorldData {
  return {
    width,
    height,
    seed: 1,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(height - 2),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 20 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
    spawnY: 20 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null],
    doubleJumpAvailable: false,
    wingFlightTime: 0,
    isGliding: false,
    regenAccumulator: 0,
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

function makeState(
  world: WorldData = makeEmptyWorld(),
  playerOverrides: Partial<PlayerState> = {},
): GameState {
  return {
    world,
    player: makePlayer(playerOverrides),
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
    grapple: null,
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v0.6.0 Grapple System', () => {
  it('fireGrappleHook creates an active grapple hook flying toward target and invokes callbacks', () => {
    const state = makeState();
    const cx = state.player.x + state.player.width / 2;
    const cy = state.player.y + state.player.height / 2;
    const onShoot = vi.fn();
    const onSpawnParticle = vi.fn();

    const fired = fireGrappleHook(state, cx + 120, cy - 90, {
      onShoot,
      onSpawnParticle,
    });

    expect(fired).toBe(true);
    expect(state.grapple).not.toBeNull();
    expect(state.grapple?.active).toBe(true);
    expect(state.grapple?.latched).toBe(false);
    expect(state.grapple?.x).toBeCloseTo(cx, 5);
    expect(state.grapple?.y).toBeCloseTo(cy, 5);
    expect(state.grapple?.maxLength).toBe(GRAPPLE_MAX_LENGTH);

    // Direction is (120, -90) => normalized (0.8, -0.6)
    expect(state.grapple?.vx).toBeCloseTo(0.8 * GRAPPLE_SHOOT_SPEED, 3);
    expect(state.grapple?.vy).toBeCloseTo(-0.6 * GRAPPLE_SHOOT_SPEED, 3);
    expect(onShoot).toHaveBeenCalledTimes(1);
    expect(onSpawnParticle).toHaveBeenCalled();

    // Advance one frame in open air
    const tookControl = updateGrappleHook(state, 0.05);
    expect(tookControl).toBe(false);
    expect(state.grapple?.x).toBeGreaterThan(cx);
    expect(state.grapple?.y).toBeLessThan(cy);
  });

  it('automatically retracts when hook flies past maxLength', () => {
    const state = makeState();
    const cx = state.player.x + state.player.width / 2;
    const cy = state.player.y + state.player.height / 2;

    fireGrappleHook(state, cx + 400, cy);
    expect(state.grapple?.active).toBe(true);

    // Distance after 0.5s at 640 px/s is 320px > 260px maxLength
    let tookControl = false;
    for (let i = 0; i < 30; i++) {
      tookControl = updateGrappleHook(state, 0.02);
      if (!state.grapple) break;
    }

    expect(tookControl).toBe(false);
    expect(state.grapple).toBeNull();
  });

  it('latches onto solid stone, refreshes jump/wings energy, and pulls the player toward the hook', () => {
    const world = makeEmptyWorld();
    // Place a solid stone pillar 6 tiles to the right of the player
    const stoneTx = 26;
    for (let ty = 18; ty <= 24; ty++) {
      setTile(world, stoneTx, ty, TileType.Stone);
    }

    const state = makeState(world, {
      doubleJumpAvailable: false,
      wingFlightTime: 0.1,
    });
    const startX = state.player.x;
    const cy = state.player.y + state.player.height / 2;
    const onLatch = vi.fn();
    const onSpawnParticle = vi.fn();

    fireGrappleHook(state, stoneTx * TILE_SIZE + 8, cy);

    // Step until latch occurs
    let latchedThisLoop = false;
    for (let i = 0; i < 20; i++) {
      const controlled = updateGrappleHook(state, 0.016, { onLatch, onSpawnParticle });
      if (state.grapple?.latched) {
        latchedThisLoop = true;
        expect(controlled).toBe(true);
        break;
      }
    }

    expect(latchedThisLoop).toBe(true);
    expect(state.grapple?.vx).toBe(0);
    expect(state.grapple?.vy).toBe(0);
    expect(state.player.doubleJumpAvailable).toBe(true);
    expect(state.player.wingFlightTime).toBeCloseTo(1.8, 5);
    expect(onLatch).toHaveBeenCalledTimes(1);
    expect(onSpawnParticle).toHaveBeenCalled();

    // Pull player for several frames and verify rapid movement toward the stone
    const controlled = updateGrappleHook(state, 0.05);
    expect(controlled).toBe(true);
    expect(state.player.x).toBeGreaterThan(startX + 10);
    expect(Math.hypot(state.player.vx, state.player.vy)).toBeLessThanOrEqual(
      GRAPPLE_PULL_SPEED + 1e-3,
    );
  });

  it('hovers in place with zero velocity once the player arrives within 18px of the latched hook', () => {
    const world = makeEmptyWorld();
    const stoneTx = 25;
    setTile(world, stoneTx, 20, TileType.Stone);
    setTile(world, stoneTx, 21, TileType.Stone);

    const state = makeState(world);
    const cy = state.player.y + state.player.height / 2;
    fireGrappleHook(state, stoneTx * TILE_SIZE + 4, cy);

    // Run enough frames to latch and reel completely to the anchor point
    let lastControlled = false;
    for (let i = 0; i < 60; i++) {
      lastControlled = updateGrappleHook(state, 0.02);
    }

    expect(state.grapple?.active).toBe(true);
    expect(state.grapple?.latched).toBe(true);
    expect(lastControlled).toBe(true);
    expect(state.player.vx).toBe(0);
    expect(state.player.vy).toBe(0);

    const cx = state.player.x + state.player.width / 2;
    const curCy = state.player.y + state.player.height / 2;
    const dist = Math.hypot((state.grapple?.x ?? 0) - cx, (state.grapple?.y ?? 0) - curCy);
    expect(dist).toBeLessThanOrEqual(18);
  });

  it('releaseGrappleHook(state, true) clears the grapple and grants upward jump boost plus refreshed flight', () => {
    const state = makeState(makeEmptyWorld(), {
      vy: 120,
      onGround: true,
      doubleJumpAvailable: false,
      wingFlightTime: 0.2,
    });

    // Releasing when inactive returns false
    expect(releaseGrappleHook(state, true)).toBe(false);

    fireGrappleHook(state, state.player.x + 100, state.player.y - 50);
    expect(state.grapple?.active).toBe(true);

    const released = releaseGrappleHook(state, true);
    expect(released).toBe(true);
    expect(state.grapple).toBeNull();
    expect(state.player.vy).toBe(-370);
    expect(state.player.onGround).toBe(false);
    expect(state.player.doubleJumpAvailable).toBe(true);
    expect(state.player.wingFlightTime).toBeCloseTo(1.8, 5);
  });

  it('automatically releases grapple and blocks firing when the player is dead', () => {
    const state = makeState();
    fireGrappleHook(state, state.player.x + 100, state.player.y);
    expect(state.grapple?.active).toBe(true);

    // Player dies while grapple is active
    state.player.dead = true;
    const controlled = updateGrappleHook(state, 0.016);
    expect(controlled).toBe(false);
    expect(state.grapple).toBeNull();

    // Dead player cannot fire a new grapple
    expect(fireGrappleHook(state, state.player.x + 100, state.player.y)).toBe(false);
    expect(state.grapple).toBeNull();
  });

  it('drawGrappleHook renders chain links and hook head cleanly without throwing', () => {
    const state = makeState();
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      ellipse: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
    } as unknown as CanvasRenderingContext2D;

    // Inactive grapple should be a no-op
    drawGrappleHook(ctx, state);
    expect(ctx.save).not.toHaveBeenCalled();

    // Active latched grapple should draw links and glow ring
    state.grapple = {
      active: true,
      latched: true,
      x: state.player.x + 80,
      y: state.player.y - 40,
      vx: 0,
      vy: 0,
      maxLength: GRAPPLE_MAX_LENGTH,
    };
    drawGrappleHook(ctx, state);
    expect(ctx.save).toHaveBeenCalled();
    expect(ctx.restore).toHaveBeenCalled();
    expect(ctx.ellipse).toHaveBeenCalled();
    expect(ctx.arc).toHaveBeenCalled();
  });
});
