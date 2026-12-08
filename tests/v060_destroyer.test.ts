import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import {
  createInitialDestroyer,
  damageDestroyer,
  damageDestroyerProbe,
  drawDestroyerBoss,
  drawDestroyerBossBar,
  summonDestroyer,
  updateDestroyer,
} from '../src/systems/DestroyerSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import type { GameState, PlayerState } from '../src/types';
import { generateWorld } from '../src/world/WorldGen';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 420,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 300,
    maxHp: 300,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 420,
    spawnY: 400,
    equippedArmor: null,
    accessories: [null, null, null],
    doubleJumpAvailable: false,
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

function makeState(): GameState {
  return {
    world: generateWorld(2026),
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
    destroyerBoss: createInitialDestroyer(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.75, dayCount: 5, ambientLight: 0.2 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    destroyerVictoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function createMockCtx(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
  } as unknown as CanvasRenderingContext2D;
}

describe('v0.6.0 Mechanical Boss: The Destroyer', () => {
  it('initializes Destroyer with 2200 shared HP and proper defaults', () => {
    const d = createInitialDestroyer();
    expect(d.active).toBe(false);
    expect(d.name).toBe('毁灭者');
    expect(d.hp).toBe(2200);
    expect(d.maxHp).toBe(2200);
    expect(d.damage).toBe(28);
    expect(d.segments).toEqual([]);
    expect(d.probes).toEqual([]);
    expect(d.defeated).toBe(false);
    expect(d.defeatedCount).toBe(0);
  });

  it('rejects daytime summon and spawns 22 segments at night while consuming mechanical_worm', () => {
    const state = makeState();
    addItem(state.player, 'mechanical_worm', 2);

    const messages: string[] = [];
    const onBossRoar = vi.fn();
    const onScreenShake = vi.fn();
    const callbacks = {
      onBossRoar,
      onScreenShake,
      onStatusMessage: (msg: string) => messages.push(msg),
    };

    // Daytime rejected
    state.time.dayTime = 0.3;
    expect(summonDestroyer(state, callbacks)).toBe(false);
    expect(messages[0]).toBe('必须在夜晚才能召唤毁灭者！');
    expect(countItem(state.player, 'mechanical_worm')).toBe(2);
    expect(state.destroyerBoss?.active).toBe(false);

    // Nighttime succeeds
    state.time.dayTime = 0.72;
    expect(summonDestroyer(state, callbacks)).toBe(true);
    expect(countItem(state.player, 'mechanical_worm')).toBe(1);
    expect(onBossRoar).toHaveBeenCalledTimes(1);
    expect(onScreenShake).toHaveBeenCalledWith(0.8, 10);
    expect(messages[messages.length - 1]).toBe(
      '你感到了来自地底深处的震动…毁灭者苏醒了！',
    );

    const destroyer = state.destroyerBoss!;
    expect(destroyer.active).toBe(true);
    expect(destroyer.segments).toHaveLength(22);
    expect(destroyer.segments[0].radius).toBe(24);
    for (let i = 1; i < 22; i += 1) {
      expect(destroyer.segments[i].radius).toBe(20);
      expect(destroyer.segments[i].probeReleased).toBe(false);
    }
    expect(destroyer.segments[0].y).toBeGreaterThan(state.player.y + 100);
  });

  it('damageDestroyer deducts shared HP pool and releases DestroyerProbes up to cap of 6', () => {
    const state = makeState();
    expect(
      summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true }),
    ).toBe(true);
    const destroyer = state.destroyerBoss!;

    // Single hit >= 120 HP guarantees a probe release from that segment
    expect(damageDestroyer(state, 3, 130)).toBe(true);
    expect(destroyer.hp).toBe(2070);
    expect(destroyer.invulnTimer).toBeCloseTo(0.08);
    expect(destroyer.segments[3].probeReleased).toBe(true);
    expect(destroyer.probes).toHaveLength(1);
    expect(destroyer.probes[0].hp).toBe(65);

    // Invuln blocks immediate follow-up hit
    expect(damageDestroyer(state, 4, 130)).toBe(false);

    // Repeated 130-damage hits across distinct segments cap active probes at 6
    for (let segIdx = 4; segIdx <= 14; segIdx += 1) {
      destroyer.invulnTimer = 0;
      damageDestroyer(state, segIdx, 130);
    }
    expect(destroyer.probes.length).toBeLessThanOrEqual(6);
    expect(destroyer.probes.length).toBe(6);
  });

  it('damageDestroyerProbe damages and destroys a probe, yielding a potion drop or 20 coins', () => {
    const state = makeState();
    summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true });
    damageDestroyer(state, 2, 140);
    const destroyer = state.destroyerBoss!;
    expect(destroyer.probes).toHaveLength(1);

    // Clear initial spawn invuln
    destroyer.probes[0].invulnTimer = 0;
    expect(damageDestroyerProbe(state, 0, 30)).toBe(true);
    expect(destroyer.probes[0].hp).toBe(35);

    // Second lethal hit destroys probe
    destroyer.probes[0].invulnTimer = 0;
    const dropsBefore = state.drops.length;
    const coinsBefore = state.player.coins ?? 0;
    expect(damageDestroyerProbe(state, 0, 50)).toBe(true);
    expect(destroyer.probes).toHaveLength(0);

    const gotPotion = state.drops.length > dropsBefore && state.drops.some((d) => d.itemId === 'healing_potion');
    const gotCoins = (state.player.coins ?? 0) === coinsBefore + 20;
    expect(gotPotion || gotCoins).toBe(true);
  });

  it('updateDestroyer moves head toward player, keeps body following, and fires crimson lasers', () => {
    const state = makeState();
    summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true });
    const destroyer = state.destroyerBoss!;
    const headStartY = destroyer.segments[0].y;
    const tailStartY = destroyer.segments[21].y;

    // Release one probe and make cooldowns ready quickly
    damageDestroyer(state, 5, 130);
    destroyer.segments[2].laserCooldown = 0.05;
    destroyer.probes[0].shootTimer = 0.05;

    for (let step = 0; step < 12; step += 1) {
      updateDestroyer(state, 0.05);
    }

    // Head and tail moved upward toward the player
    expect(destroyer.segments[0].y).toBeLessThan(headStartY);
    expect(destroyer.segments[21].y).toBeLessThan(tailStartY);

    // Segments maintain rigid spacing
    for (let i = 1; i < destroyer.segments.length; i += 1) {
      const dist = Math.hypot(
        destroyer.segments[i - 1].x - destroyer.segments[i].x,
        destroyer.segments[i - 1].y - destroyer.segments[i].y,
      );
      expect(dist).toBeLessThanOrEqual(26.5);
    }

    // Crimson lasers fired by body segments and/or probes
    const lasers = state.projectiles.filter(
      (p) => p.kind === 'twin_laser' && !p.fromPlayer && p.damage === 20,
    );
    expect(lasers.length).toBeGreaterThanOrEqual(2);
  });

  it('defeating the Destroyer updates flags, clears probes, grants +400 coins and loot drops', () => {
    const state = makeState();
    summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true });
    const destroyer = state.destroyerBoss!;

    // Spawn a probe first to verify probes are cleared on defeat
    damageDestroyer(state, 1, 150);
    expect(destroyer.probes.length).toBeGreaterThan(0);

    const onVictory = vi.fn();
    const onScreenShake = vi.fn();
    const onStatusMessage = vi.fn();

    destroyer.invulnTimer = 0;
    destroyer.hp = 80;
    expect(
      damageDestroyer(state, 0, 120, { onVictory, onScreenShake, onStatusMessage }),
    ).toBe(true);

    expect(destroyer.active).toBe(false);
    expect(destroyer.hp).toBe(0);
    expect(destroyer.defeated).toBe(true);
    expect(destroyer.defeatedCount).toBe(1);
    expect(destroyer.probes).toHaveLength(0);
    expect(state.destroyerVictoryShown).toBe(true);
    expect(state.player.coins).toBe(400);

    const hallowedDrop = state.drops.find((d) => d.itemId === 'hallowed_bar');
    const soulDrop = state.drops.find((d) => d.itemId === 'soul_of_might');
    const potionDrop = state.drops.find((d) => d.itemId === 'healing_potion');
    expect(hallowedDrop?.count).toBe(18);
    expect(soulDrop?.count).toBe(10);
    expect(potionDrop?.count).toBe(4);
    expect(onVictory).toHaveBeenCalledTimes(1);
    expect(onScreenShake).toHaveBeenCalledWith(1.0, 12);
    expect(onStatusMessage).toHaveBeenCalled();
  });

  it('retreats underground and deactivates when the player dies', () => {
    const state = makeState();
    summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true });
    const destroyer = state.destroyerBoss!;
    damageDestroyer(state, 4, 150);
    expect(destroyer.probes.length).toBeGreaterThan(0);

    state.player.dead = true;
    const headYBefore = destroyer.segments[0].y;
    const messages: string[] = [];

    for (let i = 0; i < 30 && destroyer.active; i += 1) {
      updateDestroyer(state, 0.1, {
        onStatusMessage: (m) => messages.push(m),
      });
    }

    expect(destroyer.segments[0].y).toBeGreaterThan(headYBefore);
    expect(destroyer.active).toBe(false);
    expect(destroyer.probes).toHaveLength(0);
    expect(messages.length).toBeGreaterThan(0);
  });

  it('retreats at dawn and renders segments, probes, and boss bar cleanly', () => {
    const state = makeState();
    summonDestroyer(state, undefined, { consumeItem: false, bypassNightCheck: true });
    const destroyer = state.destroyerBoss!;
    // Bring segments into camera viewport and spawn a probe
    for (let i = 0; i < destroyer.segments.length; i += 1) {
      destroyer.segments[i].x = 300;
      destroyer.segments[i].y = 200 + i * 24;
    }
    damageDestroyer(state, 2, 140);

    const ctx = createMockCtx();
    expect(() => drawDestroyerBoss(ctx, state, 1234)).not.toThrow();
    expect(() => drawDestroyerBossBar(ctx, destroyer, 800, 360, 500)).not.toThrow();
    expect((ctx.fillText as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      expect.stringContaining('毁灭者 · 探测器 1'),
      expect.any(Number),
      expect.any(Number),
    );

    // Dawn arrives -> retreats underground
    state.time.dayTime = 0.2;
    for (let i = 0; i < 40 && destroyer.active; i += 1) {
      updateDestroyer(state, 0.1);
    }
    expect(destroyer.active).toBe(false);
  });
});
