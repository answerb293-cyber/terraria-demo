import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialSkeletronPrime,
  damageSkeletronPrimePart,
  summonSkeletronPrime,
  updateSkeletronPrime,
} from '../src/systems/SkeletronPrimeSystem';
import type { BossCallbacks } from '../src/systems/BossSystem';
import type { GameState, PlayerState, WorldData } from '../src/types';

function makeMinimalWorld(): WorldData {
  const width = 40;
  const height = 30;
  return {
    width,
    height,
    seed: 6060,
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

function makeState(dayTime = 0.75): GameState {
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
    skeletronPrime: createInitialSkeletronPrime(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime, dayCount: 5, ambientLight: 0.2 },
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

describe('v0.6.0 Mechanical Boss: Skeletron Prime', () => {
  it('refuses daytime summon and consumes mechanical_skull at night to initialize head + 4 limbs', () => {
    const dayState = makeState(0.35);
    addItem(dayState.player, 'mechanical_skull', 1);
    const dayMsg = vi.fn();
    expect(summonSkeletronPrime(dayState, { onStatusMessage: dayMsg })).toBe(false);
    expect(dayMsg).toHaveBeenCalledWith('必须在夜晚才能召唤机械骷髅王！');
    expect(countItem(dayState.player, 'mechanical_skull')).toBe(1);
    expect(dayState.skeletronPrime?.active).toBe(false);

    // Night without item fails
    const noItemState = makeState(0.75);
    expect(summonSkeletronPrime(noItemState)).toBe(false);

    // Night with mechanical_skull succeeds
    const state = makeState(0.75);
    addItem(state.player, 'mechanical_skull', 2);
    const callbacks: BossCallbacks = {
      onBossRoar: vi.fn(),
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
      onSpawnParticle: vi.fn(),
    };
    expect(summonSkeletronPrime(state, callbacks)).toBe(true);
    expect(countItem(state.player, 'mechanical_skull')).toBe(1);

    const prime = state.skeletronPrime!;
    expect(prime.active).toBe(true);
    expect(prime.name).toBe('机械骷髅王');
    expect(prime.hp).toBe(1500);
    expect(prime.maxHp).toBe(1500);
    expect(prime.radius).toBe(32);
    expect(prime.damage).toBe(32);
    expect(prime.defense).toBe(18);
    expect(prime.y).toBeLessThan(state.player.y);
    expect(prime.limbs).toHaveLength(4);

    const byKind = new Map(prime.limbs.map((l) => [l.kind, l]));
    expect(byKind.get('saw')?.maxHp).toBe(320);
    expect(byKind.get('vice')?.maxHp).toBe(320);
    expect(byKind.get('laser')?.maxHp).toBe(280);
    expect(byKind.get('cannon')?.maxHp).toBe(280);
    expect(prime.limbs.every((l) => l.alive)).toBe(true);

    expect(callbacks.onBossRoar).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(0.85, 11);
    expect(callbacks.onStatusMessage).toHaveBeenCalledWith(
      '你周围的空气越来越冷…机械骷髅王降临了！',
    );
  });

  it('breaking mechanical limbs lowers head base defense by 3 each and affects head damage mitigation', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;
    const particles = vi.fn();
    const status = vi.fn();
    const callbacks: BossCallbacks = {
      onSpawnParticle: particles,
      onStatusMessage: status,
    };

    expect(prime.defense).toBe(18);

    // Hit head with 40 damage while defense is 18 => takes 22
    expect(damageSkeletronPrimePart(state, 'head', 40, callbacks)).toBe(true);
    expect(prime.hp).toBe(1500 - 22);
    prime.invulnTimer = 0;

    // Destroy saw limb (320 HP)
    expect(damageSkeletronPrimePart(state, 'saw', 320, callbacks)).toBe(true);
    expect(prime.limbs.find((l) => l.kind === 'saw')?.alive).toBe(false);
    expect(prime.defense).toBe(15);
    expect(particles).toHaveBeenCalled();
    expect(status).toHaveBeenCalled();

    // Destroy laser limb (280 HP)
    expect(damageSkeletronPrimePart(state, 'laser', 280, callbacks)).toBe(true);
    expect(prime.defense).toBe(12);

    // Hit head with 40 damage while defense is 12 => takes 28
    const hpBefore = prime.hp;
    expect(damageSkeletronPrimePart(state, 'head', 40, callbacks)).toBe(true);
    expect(hpBefore - prime.hp).toBe(28);
  });

  it('cycles between hover (4.0s) and spin (2.6s) and doubles defense during spin', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;

    expect(prime.aiState).toBe('hover');
    expect(prime.defense).toBe(18);

    // Step through hover duration (4.0s)
    for (let i = 0; i < 42; i += 1) {
      updateSkeletronPrime(state, 0.1);
    }
    expect(prime.aiState).toBe('spin');
    expect(prime.defense).toBe(36); // doubled while spikes deployed
    expect(prime.rotation).toBeGreaterThan(0);

    // Step through spin duration (2.6s) back to hover
    for (let i = 0; i < 28; i += 1) {
      updateSkeletronPrime(state, 0.1);
    }
    expect(prime.aiState).toBe('hover');
    expect(prime.defense).toBe(18);
  });

  it('fires twin_laser from laser arm and gravity-affected prime_bomb from cannon arm', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);

    // Advance 2.5 seconds in small ticks so both laser & cannon fire
    for (let i = 0; i < 25; i += 1) {
      updateSkeletronPrime(state, 0.1);
    }

    const lasers = state.projectiles.filter((p) => p.kind === 'twin_laser');
    const bombs = state.projectiles.filter((p) => p.kind === 'prime_bomb');

    expect(lasers.length).toBeGreaterThanOrEqual(1);
    expect(lasers[0].damage).toBe(22);
    expect(lasers[0].fromPlayer).toBe(false);

    expect(bombs.length).toBeGreaterThanOrEqual(1);
    expect(bombs[0].damage).toBe(28);
    expect(bombs[0].fromPlayer).toBe(false);

    // Verify gravity increases prime_bomb vy over subsequent ticks
    const vyBefore = bombs[0].vy;
    updateSkeletronPrime(state, 0.1);
    expect(bombs[0].vy).toBeGreaterThan(vyBefore);
  });

  it('enters enrage mode with >= 999 damage when daytime arrives', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;

    // Dawn breaks
    state.time.dayTime = 0.2;
    const status = vi.fn();
    updateSkeletronPrime(state, 0.1, { onStatusMessage: status });

    expect(prime.aiState).toBe('enrage');
    expect(prime.damage).toBeGreaterThanOrEqual(999);
    expect(prime.defense).toBe(36);
    expect(Math.hypot(prime.vx, prime.vy)).toBeGreaterThan(300);
  });

  it('awards coins, drops hallowed_bar/soul_of_fright/healing_potion, and marks victory on defeat', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;
    const callbacks: BossCallbacks = {
      onVictory: vi.fn(),
      onScreenShake: vi.fn(),
      onStatusMessage: vi.fn(),
      onSpawnParticle: vi.fn(),
    };

    prime.hp = 50;
    expect(damageSkeletronPrimePart(state, 'head', 200, callbacks)).toBe(true);

    expect(prime.active).toBe(false);
    expect(prime.defeated).toBe(true);
    expect(prime.defeatedCount).toBe(1);
    expect(state.primeVictoryShown).toBe(true);
    expect(prime.limbs.every((l) => !l.alive)).toBe(true);
    expect(state.player.coins).toBe(450);

    const hallowed = state.drops.find((d) => d.itemId === 'hallowed_bar');
    const fright = state.drops.find((d) => d.itemId === 'soul_of_fright');
    const potions = state.drops.find((d) => d.itemId === 'healing_potion');
    expect(hallowed?.count).toBe(20);
    expect(fright?.count).toBe(10);
    expect(potions?.count).toBe(4);

    expect(callbacks.onVictory).toHaveBeenCalledTimes(1);
    expect(callbacks.onScreenShake).toHaveBeenCalledWith(1.0, 12);
  });

  it('ascends and retreats when the player dies', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;
    const yBefore = prime.y;

    state.player.dead = true;
    const status = vi.fn();
    updateSkeletronPrime(state, 0.2, { onStatusMessage: status });

    expect(prime.active).toBe(false);
    expect(prime.y).toBeLessThan(yBefore);
    expect(status).toHaveBeenCalled();
  });

  it('deals contact damage when head or alive melee limbs collide with the player', () => {
    const state = makeState(0.75);
    expect(summonSkeletronPrime(state, undefined, { consumeItem: false })).toBe(true);
    const prime = state.skeletronPrime!;

    // Position saw limb directly on player
    const saw = prime.limbs.find((l) => l.kind === 'saw')!;
    saw.x = state.player.x + state.player.width / 2;
    saw.y = state.player.y + state.player.height / 2;
    const hpBefore = state.player.hp;

    updateSkeletronPrime(state, 0.016);
    expect(state.player.hp).toBeLessThan(hpBefore);
  });
});
