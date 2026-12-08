import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import type { BossCallbacks } from '../src/systems/BossSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialPlantera,
  damagePlantera,
  damagePlanteraTentacle,
  drawPlantera,
  drawPlanteraBossBar,
  summonPlantera,
  updatePlantera,
} from '../src/systems/PlanteraSystem';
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
    mana: 100,
    maxMana: 100,
    coins: 100,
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
    plantera: createInitialPlantera(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime, dayCount: 10, ambientLight: 1.0 },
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

function makeMockCanvasContext(): {
  ctx: CanvasRenderingContext2D;
  fillTextCalls: string[];
} {
  const fillTextCalls: string[] = [];
  const gradientMock = { addColorStop: vi.fn() };
  const ctx = {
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
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn((text: string) => {
      fillTextCalls.push(text);
    }),
    createLinearGradient: vi.fn(() => gradientMock),
    createRadialGradient: vi.fn(() => gradientMock),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillTextCalls };
}

describe('v0.8.0 Hardmode Boss: Plantera (世纪之花)', () => {
  it('initializes defaults, requires and consumes plantera_bulb at any time of day, and sets up 3 staggered vine hooks', () => {
    const initial = createInitialPlantera();
    expect(initial.active).toBe(false);
    expect(initial.name).toBe('世纪之花');
    expect(initial.radius).toBe(38);
    expect(initial.hp).toBe(2600);
    expect(initial.maxHp).toBe(2600);
    expect(initial.damage).toBe(36);
    expect(initial.phase).toBe(1);
    expect(initial.hooks).toEqual([]);
    expect(initial.tentacles).toEqual([]);
    expect(initial.defeated).toBe(false);
    expect(initial.defeatedCount).toBe(0);

    // Fails when player has no plantera_bulb
    const emptyState = makeState(0.25);
    const missingMsg = vi.fn();
    expect(summonPlantera(emptyState, { onStatusMessage: missingMsg })).toBe(false);
    expect(missingMsg).toHaveBeenCalledTimes(1);
    expect(emptyState.plantera?.active).toBe(false);

    // Succeeds during daytime and consumes 1 plantera_bulb
    const state = makeState(0.25);
    addItem(state.player, 'plantera_bulb', 2);
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onStatusMessage: vi.fn(),
    };
    expect(summonPlantera(state, callbacks)).toBe(true);
    expect(countItem(state.player, 'plantera_bulb')).toBe(1);

    const p = state.plantera!;
    expect(p.active).toBe(true);
    expect(p.x).toBe(state.player.x + 200);
    expect(p.y).toBe(state.player.y - 140);
    expect(p.hp).toBe(2600);
    expect(p.maxHp).toBe(2600);
    expect(p.phase).toBe(1);
    expect(p.jawOpen).toBe(0);
    expect(p.tentacles).toHaveLength(0);
    expect(p.hooks).toHaveLength(3);
    expect(p.hooks.map((h) => h.reanchorTimer)).toEqual([0.4, 0.9, 1.4]);

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.85, 10);
    expect(callbacks.onSpawnParticle).toHaveBeenCalled();
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '世纪之花苏醒了！丛林的怒火正在蔓延！',
    );

    // Cannot summon a second Plantera while already active
    expect(summonPlantera(state, callbacks)).toBe(false);
    expect(countItem(state.player, 'plantera_bulb')).toBe(1);
  });

  it('crawls 3 vine hooks around the player (radius 130..210) and pulls Plantera closer', () => {
    const state = makeState(0.4);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    const p = state.plantera!;
    const playerCx = state.player.x + state.player.width / 2;
    const playerCy = state.player.y + state.player.height / 2;
    const initialDist = Math.hypot(p.x - playerCx, p.y - playerCy);
    const initialHookPositions = p.hooks.map((h) => ({ x: h.x, y: h.y }));

    // Advance 1.6s so all 3 staggered hooks re-anchor (0.4, 0.9, 1.4) and smoothly crawl
    for (let i = 0; i < 32; i += 1) {
      updatePlantera(state, 0.05);
    }

    for (let i = 0; i < 3; i += 1) {
      const hook = p.hooks[i];
      const targetDist = Math.hypot(hook.targetX - playerCx, hook.targetY - playerCy);
      expect(targetDist).toBeGreaterThanOrEqual(129.9);
      expect(targetDist).toBeLessThanOrEqual(210.1);
      const moved = Math.hypot(
        hook.x - initialHookPositions[i].x,
        hook.y - initialHookPositions[i].y,
      );
      expect(moved).toBeGreaterThan(5);
    }

    const newDist = Math.hypot(p.x - playerCx, p.y - playerCy);
    expect(newDist).toBeLessThan(initialDist);
  });

  it('fires plantera_seed every 0.95s and lobs gravity-affected thorn_ball every 2.8s in Phase 1', () => {
    const state = makeState(0.5);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    // Keep player far enough so no contact damage interferes
    state.player.x = 120;
    state.player.y = 420;
    state.plantera!.x = 540;
    state.plantera!.y = 280;

    // Step 3.0s in 0.05s increments
    for (let i = 0; i < 60; i += 1) {
      updatePlantera(state, 0.05);
    }

    const seeds = state.projectiles.filter((proj) => proj.kind === 'plantera_seed');
    const thorns = state.projectiles.filter((proj) => proj.kind === 'thorn_ball');

    expect(seeds.length).toBeGreaterThanOrEqual(3);
    expect(seeds[0].damage).toBe(26);
    expect(seeds[0].color).toBe('#4ade80');
    expect(seeds[0].fromPlayer).toBe(false);
    expect(Math.hypot(seeds[0].vx, seeds[0].vy)).toBeCloseTo(340, 0);

    expect(thorns.length).toBeGreaterThanOrEqual(1);
    expect(thorns[0].damage).toBe(32);
    expect(thorns[0].color).toBe('#ec4899');
    expect(thorns[0].fromPlayer).toBe(false);

    // Verify thorn_ball accelerates downward via gravity on subsequent update
    const vyBefore = thorns[0].vy;
    updatePlantera(state, 0.1);
    expect(thorns[0].vy).toBeGreaterThan(vyBefore);
  });

  it('respects invulnTimer and transitions to Phase 2 at <=50% HP spawning 4 tentacles', () => {
    const state = makeState(0.3);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    const p = state.plantera!;
    const callbacks: BossCallbacks = {
      onHit: vi.fn(),
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onFloatingText: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    // First hit deals 600 -> 2000 HP, sets invulnTimer
    expect(damagePlantera(state, 600, callbacks)).toBe(true);
    expect(p.hp).toBe(2000);
    expect(p.phase).toBe(1);
    expect(p.invulnTimer).toBeCloseTo(0.12, 5);

    // Immediate second hit blocked by invulnTimer
    expect(damagePlantera(state, 500, callbacks)).toBe(false);
    expect(p.hp).toBe(2000);

    // Clear invulnTimer and drop HP to 1300 (50% threshold)
    p.invulnTimer = 0;
    expect(damagePlantera(state, 700, callbacks)).toBe(true);
    expect(p.hp).toBe(1300);
    expect(p.phase).toBe(2);
    expect(p.damage).toBe(46);
    expect(p.tentacles).toHaveLength(4);
    for (const tentacle of p.tentacles) {
      expect(tentacle.alive).toBe(true);
      expect(tentacle.hp).toBe(160);
      expect(tentacle.maxHp).toBe(160);
      expect(tentacle.radius).toBe(16);
    }

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.9, 12);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '世纪之花绽放狂暴巨口！触须藤蔓四处横扫！',
    );
  });

  it('chomps aggressively in Phase 2, fires 3-seed fan, and deals 28 tentacle contact damage', () => {
    const state = makeState(0.7);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    const p = state.plantera!;

    // Enter Phase 2
    expect(damagePlantera(state, 1300)).toBe(true);
    expect(p.phase).toBe(2);

    // Force immediate shoot check in Phase 2
    p.shootTimer = 0.05;
    state.projectiles = [];
    updatePlantera(state, 0.1);

    const fanSeeds = state.projectiles.filter((proj) => proj.kind === 'plantera_seed');
    expect(fanSeeds).toHaveLength(3);
    expect(p.jawOpen).toBeGreaterThanOrEqual(0.45);
    expect(p.jawOpen).toBeLessThanOrEqual(1.0);

    // Place player overlapping tentacle[0] (away from body) and verify 28 contact damage
    p.x = 700;
    p.y = 200;
    const t0 = p.tentacles[0];
    t0.x = 300;
    t0.y = 420;
    state.player.x = 294;
    state.player.y = 406;
    state.player.invulnTimer = 0;
    const hpBefore = state.player.hp;

    // Small dt so tentacle stays overlapping player during check
    updatePlantera(state, 0.001);
    expect(state.player.hp).toBe(hpBefore - 28);
  });

  it('damages and kills individual Phase 2 tentacles with green vine burst particles', () => {
    const state = makeState(0.2);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    expect(damagePlantera(state, 1300)).toBe(true);
    const p = state.plantera!;
    const callbacks: BossCallbacks = {
      onHit: vi.fn(),
      onSpawnParticle: vi.fn(),
      onFloatingText: vi.fn(),
    };

    // Invalid index returns false
    expect(damagePlanteraTentacle(state, -1, 50, callbacks)).toBe(false);
    expect(damagePlanteraTentacle(state, 99, 50, callbacks)).toBe(false);

    // Hit tentacle 0 for 60 damage
    expect(damagePlanteraTentacle(state, 0, 60, callbacks)).toBe(true);
    expect(p.tentacles[0].hp).toBe(100);
    expect(p.tentacles[0].alive).toBe(true);
    expect(p.tentacles[0].invulnTimer).toBeCloseTo(0.12, 5);

    // Blocked by invulnTimer
    expect(damagePlanteraTentacle(state, 0, 100, callbacks)).toBe(false);

    // Kill tentacle 0
    p.tentacles[0].invulnTimer = 0;
    expect(damagePlanteraTentacle(state, 0, 120, callbacks)).toBe(true);
    expect(p.tentacles[0].hp).toBe(0);
    expect(p.tentacles[0].alive).toBe(false);
    expect(callbacks.onSpawnParticle).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      '#22c55e',
      expect.any(Number),
    );

    // Dead tentacle cannot be hit again
    p.tentacles[0].invulnTimer = 0;
    expect(damagePlanteraTentacle(state, 0, 50, callbacks)).toBe(false);
  });

  it('awards 450 coins, drops seedler, spore_sac, healing_potion x5, and sets planteraVictoryShown on defeat', () => {
    const state = makeState(0.6);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    const p = state.plantera!;
    const coinsBefore = state.player.coins ?? 0;

    // Bring to Phase 2 first, then defeat
    expect(damagePlantera(state, 1400)).toBe(true);
    p.invulnTimer = 0;

    const callbacks: BossCallbacks = {
      onVictory: vi.fn(),
      onScreenShake: vi.fn(),
      onSpawnParticle: vi.fn(),
      onStatusMessage: vi.fn(),
    };

    expect(damagePlantera(state, 1300, callbacks)).toBe(true);
    expect(p.active).toBe(false);
    expect(p.hp).toBe(0);
    expect(p.defeated).toBe(true);
    expect(p.defeatedCount).toBe(1);
    expect(state.planteraVictoryShown).toBe(true);
    expect(state.player.coins).toBe(coinsBefore + 450);

    // Verify fallback drops pushed into state.drops
    const dropMap = new Map(state.drops.map((d) => [d.itemId, d.count]));
    expect(dropMap.get('seedler')).toBe(1);
    expect(dropMap.get('spore_sac')).toBe(1);
    expect(dropMap.get('healing_potion')).toBe(5);

    expect(callbacks.onVictory).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(1.0, 12);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '击败世纪之花！获得种子弯刀与孢子囊！',
    );
  });

  it('despawns and announces retreat when the player dies', () => {
    const state = makeState(0.4);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    state.player.dead = true;
    const onStatusMessage = vi.fn();

    updatePlantera(state, 0.1, { onStatusMessage });
    expect(state.plantera?.active).toBe(false);
    expect(onStatusMessage).toHaveBeenCalledTimes(1);
  });

  it('renders both Phase 1 bulb and Phase 2 blooming maw with Boss bar without throwing', () => {
    const state = makeState(0.35);
    expect(summonPlantera(state, undefined, { consumeItem: false })).toBe(true);
    const p = state.plantera!;

    // Phase 1 render smoke test
    const mock1 = makeMockCanvasContext();
    expect(() => drawPlantera(mock1.ctx, state, 1200)).not.toThrow();
    expect(() => drawPlanteraBossBar(mock1.ctx, p, 960, 320, 42)).not.toThrow();
    expect(mock1.fillTextCalls).toContain('世纪之花 · 花苞形态');

    // Phase 2 render smoke test
    expect(damagePlantera(state, 1500)).toBe(true);
    updatePlantera(state, 0.1);
    const mock2 = makeMockCanvasContext();
    expect(() => drawPlantera(mock2.ctx, state, 2400)).not.toThrow();
    expect(() => drawPlanteraBossBar(mock2.ctx, p, 960, 320, 42)).not.toThrow();
    expect(mock2.fillTextCalls).toContain('世纪之花 · 狂暴巨口');
  });
});
