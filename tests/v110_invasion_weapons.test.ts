import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  InvasionKind,
  ItemId,
  PlayerState,
  ProjectileEntity,
  WorldData,
} from '../src/types';
import {
  performMeleeAttack,
  stompEnemy,
  updateEnemies,
  updateProjectiles,
  type CombatCallbacks,
} from '../src/systems/CombatSystem';
import { createInitialInvasion } from '../src/systems/InvasionSystem';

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

function makePlayer(): PlayerState {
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
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    mountedSlime: false,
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

function makeEnemy(kind: EnemyKind, overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return {
    id: 900,
    kind,
    x: 700,
    y: 300,
    vx: 0,
    vy: 0,
    width: 14,
    height: 26,
    hp: 100,
    maxHp: 100,
    damage: 10,
    facing: 1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function makeProjectile(overrides: Partial<ProjectileEntity> = {}): ProjectileEntity {
  return {
    id: 1,
    x: 680,
    y: 310,
    vx: 0,
    vy: 0,
    damage: 10,
    fromPlayer: true,
    life: 1,
    ...overrides,
  };
}

function giveItem(state: GameState, itemId: ItemId, count = 1): void {
  state.player.inventory[0] = { itemId, count };
}

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function activateInvasion(state: GameState, kind: InvasionKind, kills = 0): void {
  state.invasion = createInitialInvasion();
  state.invasion.active = true;
  state.invasion.kind = kind;
  state.invasion.kills = kills;
  state.invasion.targetKills = 20;
}

interface DropRecord {
  itemId: string;
  count: number;
}

function captureDrops(): { drops: DropRecord[]; callbacks: CombatCallbacks } {
  const drops: DropRecord[] = [];
  return {
    drops,
    callbacks: {
      onDropItem: (_x, _y, itemId, count) => drops.push({ itemId, count }),
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v1.1.0 vampire knives', () => {
  it('fires four fanned vampire_knife projectiles with the documented stats', () => {
    const state = makeState();
    giveItem(state, 'vampire_knives');
    const center = playerCenter(state);

    expect(
      performMeleeAttack(state, center.x + 200, center.y),
    ).toBe(true);

    const knives = state.projectiles.filter((p) => p.kind === 'vampire_knife');
    expect(knives).toHaveLength(4);
    for (const knife of knives) {
      expect(knife.fromPlayer).toBe(true);
      expect(knife.damage).toBe(26);
      expect(knife.life).toBeCloseTo(0.9, 6);
      expect(knife.color).toBe('#ef4444');
      expect(Math.hypot(knife.vx, knife.vy)).toBeCloseTo(520, 4);
    }

    const vys = knives.map((knife) => knife.vy);
    for (let i = 1; i < vys.length; i += 1) {
      expect(vys[i]).toBeGreaterThan(vys[i - 1]);
    }
    expect(Math.max(...vys) - Math.min(...vys)).toBeGreaterThan(150);
  });

  it('heals 3 HP per knife hit and never exceeds maxHp', () => {
    const floatingTexts: { text: string; color: string }[] = [];
    const callbacks: CombatCallbacks = {
      onFloatingText: (_x, _y, text, color) => floatingTexts.push({ text, color }),
    };

    const hurtState = makeState();
    hurtState.player.hp = 50;
    const hurtEnemyEntity = makeEnemy('zombie', { hp: 500, maxHp: 500 });
    hurtState.enemies.push(hurtEnemyEntity);
    hurtState.projectiles.push(
      makeProjectile({
        x: 698,
        y: 310,
        vx: 520,
        damage: 26,
        kind: 'vampire_knife',
        color: '#ef4444',
      }),
    );

    updateProjectiles(hurtState, 0.02, callbacks);

    expect(hurtState.player.hp).toBe(53);
    expect(hurtEnemyEntity.hp).toBe(474);
    expect(floatingTexts).toContainEqual({ text: '+3', color: '#4ade80' });

    const cappedState = makeState();
    cappedState.player.hp = 99;
    cappedState.enemies.push(makeEnemy('zombie', { hp: 500, maxHp: 500 }));
    cappedState.projectiles.push(
      makeProjectile({
        x: 698,
        y: 310,
        vx: 520,
        damage: 26,
        kind: 'vampire_knife',
        color: '#ef4444',
      }),
    );

    updateProjectiles(cappedState, 0.02);

    expect(cappedState.player.hp).toBe(100);

    const fullState = makeState();
    fullState.player.hp = 100;
    fullState.enemies.push(makeEnemy('zombie', { hp: 500, maxHp: 500 }));
    fullState.projectiles.push(
      makeProjectile({
        x: 698,
        y: 310,
        vx: 520,
        damage: 26,
        kind: 'vampire_knife',
        color: '#ef4444',
      }),
    );

    updateProjectiles(fullState, 0.02);

    expect(fullState.player.hp).toBe(100);
  });
});

describe('v1.1.0 shadowflame knife', () => {
  it('throws a fast piercing shadowflame_dagger with the documented stats', () => {
    const state = makeState();
    giveItem(state, 'shadowflame_knife');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 200, center.y)).toBe(true);

    expect(state.projectiles).toHaveLength(1);
    const dagger = state.projectiles[0];
    expect(dagger.kind).toBe('shadowflame_dagger');
    expect(dagger.fromPlayer).toBe(true);
    expect(dagger.damage).toBe(38);
    expect(dagger.life).toBeCloseTo(1.3, 6);
    expect(dagger.color).toBe('#a855f7');
    expect(Math.hypot(dagger.vx, dagger.vy)).toBeCloseTo(560, 4);
  });

  it('pierces two enemies in a line without being destroyed', () => {
    const state = makeState();
    const first = makeEnemy('zombie', { x: 700, y: 300, hp: 100, maxHp: 100 });
    const second = makeEnemy('zombie', { x: 740, y: 300, hp: 100, maxHp: 100, id: 901 });
    state.enemies.push(first, second);
    state.projectiles.push(
      makeProjectile({
        x: 680,
        y: 310,
        vx: 560,
        damage: 38,
        life: 1.3,
        kind: 'shadowflame_dagger',
        color: '#a855f7',
      }),
    );

    updateProjectiles(state, 0.14);

    expect(first.hp).toBe(62);
    expect(second.hp).toBe(62);
    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0].kind).toBe('shadowflame_dagger');
  });
});

describe('v1.1.0 influx waver', () => {
  it('fires a high-energy influx_beam with the documented stats', () => {
    const state = makeState();
    giveItem(state, 'influx_waver');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 200, center.y)).toBe(true);

    expect(state.projectiles).toHaveLength(1);
    const beam = state.projectiles[0];
    expect(beam.kind).toBe('influx_beam');
    expect(beam.fromPlayer).toBe(true);
    expect(beam.damage).toBe(68);
    expect(beam.life).toBeCloseTo(1.5, 6);
    expect(beam.color).toBe('#06b6d4');
    expect(Math.hypot(beam.vx, beam.vy)).toBeCloseTo(620, 4);
  });

  it('damages the primary target and chains 34 bonus damage to a nearby enemy', () => {
    const particles: string[] = [];
    const callbacks: CombatCallbacks = {
      onSpawnParticle: (_x, _y, color) => particles.push(color),
    };
    const state = makeState();
    const primary = makeEnemy('zombie', { x: 700, y: 300, hp: 200, maxHp: 200 });
    const secondary = makeEnemy('zombie', {
      x: 780,
      y: 300,
      hp: 200,
      maxHp: 200,
      id: 901,
    });
    state.enemies.push(primary, secondary);
    state.projectiles.push(
      makeProjectile({
        x: 680,
        y: 310,
        vx: 620,
        damage: 68,
        kind: 'influx_beam',
        color: '#06b6d4',
      }),
    );

    updateProjectiles(state, 0.1, callbacks);

    expect(primary.hp).toBe(132);
    expect(secondary.hp).toBe(166);
    expect(state.projectiles).toHaveLength(0);
    expect(particles).toContain('#06b6d4');
    expect(particles).toContain('#fde047');
  });

  it('does not chain to enemies farther than 140px away', () => {
    const state = makeState();
    const primary = makeEnemy('zombie', { x: 700, y: 300, hp: 200, maxHp: 200 });
    const far = makeEnemy('zombie', { x: 900, y: 300, hp: 200, maxHp: 200, id: 901 });
    state.enemies.push(primary, far);
    state.projectiles.push(
      makeProjectile({
        x: 680,
        y: 310,
        vx: 620,
        damage: 68,
        kind: 'influx_beam',
        color: '#06b6d4',
      }),
    );

    updateProjectiles(state, 0.1);

    expect(primary.hp).toBe(132);
    expect(far.hp).toBe(200);
  });
});

describe('v1.1.0 invasion enemy AI', () => {
  it('goblin sorcerer walks slowly and fires a chaos_ball toward the player', () => {
    const state = makeState();
    const center = playerCenter(state);
    const sorcerer = makeEnemy('goblin_sorcerer', {
      x: center.x + 110,
      y: GROUND_TOP - 26,
      hp: 68,
      maxHp: 68,
      aiTimer: 0.05,
    });
    state.enemies.push(sorcerer);

    updateEnemies(state, 0.1);

    const chaosBalls = state.projectiles.filter((p) => p.kind === 'chaos_ball');
    expect(chaosBalls).toHaveLength(1);
    const ball = chaosBalls[0];
    expect(ball.fromPlayer).toBe(false);
    expect(ball.damage).toBe(22);
    expect(ball.color).toBe('#c084fc');
    expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(250, 4);
    expect(ball.vx).toBeLessThan(0);
    expect(sorcerer.aiTimer).toBeCloseTo(2.2, 6);
    expect(sorcerer.vx).toBe(-48);
  });

  it('martian saucer hovers above the player and fires twin martian_laser beams', () => {
    const state = makeState();
    const center = playerCenter(state);
    const saucer = makeEnemy('martian_saucer', {
      x: center.x - 40,
      y: center.y - 40,
      width: 34,
      height: 20,
      hp: 180,
      maxHp: 180,
      onGround: false,
      aiTimer: 1.7,
    });
    state.enemies.push(saucer);

    updateEnemies(state, 0.1);

    const lasers = state.projectiles.filter((p) => p.kind === 'martian_laser');
    expect(lasers).toHaveLength(2);
    for (const laser of lasers) {
      expect(laser.fromPlayer).toBe(false);
      expect(laser.damage).toBe(26);
      expect(laser.color).toBe('#06b6d4');
      expect(Math.hypot(laser.vx, laser.vy)).toBeCloseTo(420, 4);
    }
    const angles = lasers.map((laser) => Math.atan2(laser.vy, laser.vx));
    expect(angles[1] - angles[0]).toBeCloseTo(0.16, 5);

    expect(saucer.y).toBeLessThan(center.y - 40);
    expect(saucer.vy).toBeLessThan(0);
    expect(saucer.aiTimer).toBeCloseTo(0.05, 5);
  });
});

describe('v1.1.0 invasion kill tracking and loot', () => {
  it('increments invasion kills for blood zombie, goblin warrior and martian saucer kills', () => {
    const cases: { kind: EnemyKind; invasion: InvasionKind; coins: number }[] = [
      { kind: 'blood_zombie', invasion: 'blood_moon', coins: 24 },
      { kind: 'goblin_warrior', invasion: 'goblin_army', coins: 22 },
      { kind: 'martian_saucer', invasion: 'martian_madness', coins: 55 },
    ];

    for (const entry of cases) {
      const state = makeState();
      activateInvasion(state, entry.invasion);
      const enemy = makeEnemy(entry.kind, { hp: 10, maxHp: 10 });
      state.enemies.push(enemy);

      stompEnemy(state, enemy, 999);

      expect(state.enemies, entry.kind).toHaveLength(0);
      expect(state.invasion?.kills, entry.kind).toBe(1);
      expect(state.player.coins, entry.kind).toBe(entry.coins);
    }
  });

  it('drops the documented invader loot when the drop roll succeeds', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const cases: {
      kind: EnemyKind;
      invasion: InvasionKind;
      expected: DropRecord;
    }[] = [
      {
        kind: 'blood_zombie',
        invasion: 'blood_moon',
        expected: { itemId: 'healing_potion', count: 1 },
      },
      {
        kind: 'goblin_warrior',
        invasion: 'goblin_army',
        expected: { itemId: 'iron_ore', count: 3 },
      },
      {
        kind: 'martian_saucer',
        invasion: 'martian_madness',
        expected: { itemId: 'hallowed_bar', count: 2 },
      },
    ];

    for (const entry of cases) {
      const state = makeState();
      activateInvasion(state, entry.invasion);
      const enemy = makeEnemy(entry.kind, { hp: 10, maxHp: 10 });
      state.enemies.push(enemy);
      const capture = captureDrops();

      stompEnemy(state, enemy, 999, capture.callbacks);

      expect(capture.drops, entry.kind).toContainEqual(entry.expected);
    }
  });
});
