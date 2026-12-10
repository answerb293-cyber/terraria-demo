import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  InvasionKind,
  ItemId,
  PlayerState,
  WorldData,
} from '../src/types';
import {
  createInitialInvasion,
  drawInvasionEnemy,
  drawInvasionSkyEffect,
  drawUfoMount,
  getInvasionLabel,
  onInvasionEnemyKilled,
  startInvasion,
  updateInvasion,
} from '../src/systems/InvasionSystem';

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
    x: 400,
    y: 200,
    vx: 0,
    vy: 0,
    width: 14,
    height: 26,
    hp: 50,
    maxHp: 50,
    damage: 10,
    facing: 1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function giveItem(state: GameState, itemId: ItemId, count = 1): void {
  state.player.inventory[0] = { itemId, count };
}

function dropCount(state: GameState, itemId: string): number {
  return state.drops
    .filter((drop) => drop.itemId === itemId)
    .reduce((total, drop) => total + drop.count, 0);
}

function activateInvasion(
  state: GameState,
  kind: InvasionKind,
  kills = 0,
  targetKills = kind === 'goblin_army' ? 25 : 20,
): void {
  state.invasion = createInitialInvasion();
  state.invasion.active = true;
  state.invasion.kind = kind;
  state.invasion.kills = kills;
  state.invasion.targetKills = targetKills;
}

interface InstrumentedContext {
  ctx: CanvasRenderingContext2D;
  counts: {
    save: number;
    restore: number;
    arc: number;
    ellipse: number;
    fill: number;
    stroke: number;
    gradient: number;
  };
}

function createCanvasContext(): InstrumentedContext {
  const counts = {
    save: 0,
    restore: 0,
    arc: 0,
    ellipse: 0,
    fill: 0,
    stroke: 0,
    gradient: 0,
  };
  const gradient = { addColorStop: vi.fn() };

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
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(() => {
      counts.arc += 1;
    }),
    ellipse: vi.fn(() => {
      counts.ellipse += 1;
    }),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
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
      counts.gradient += 1;
      return gradient;
    }),
    createRadialGradient: vi.fn(() => {
      counts.gradient += 1;
      return gradient;
    }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    shadowBlur: 0,
    shadowColor: '',
    font: '',
    textAlign: 'left',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, counts };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v1.1.0 invasion state and labels', () => {
  it('creates the documented initial invasion state with independent cleared counters', () => {
    const a = createInitialInvasion();
    expect(a).toMatchObject({
      active: false,
      kind: null,
      kills: 0,
      targetKills: 20,
      spawnTimer: 0,
      clearedCounts: {
        blood_moon: 0,
        goblin_army: 0,
        martian_madness: 0,
      },
    });

    a.clearedCounts.blood_moon += 3;
    expect(createInitialInvasion().clearedCounts.blood_moon).toBe(0);
  });

  it('maps every invasion kind to its Chinese label', () => {
    expect(getInvasionLabel('blood_moon')).toBe('血月降临');
    expect(getInvasionLabel('goblin_army')).toBe('哥布林军团');
    expect(getInvasionLabel('martian_madness')).toBe('火星暴乱');
  });
});

describe('v1.1.0 startInvasion', () => {
  it('starts a blood moon: consumes a tear, forces night, announces and spawns two zombies', () => {
    const state = makeState();
    giveItem(state, 'blood_tear');
    const onBossRoar = vi.fn();
    const onScreenShake = vi.fn();
    const messages: string[] = [];

    expect(
      startInvasion(state, 'blood_moon', {
        onBossRoar,
        onScreenShake,
        onStatusMessage: (msg) => messages.push(msg),
      }),
    ).toBe(true);

    expect(state.player.inventory[0]).toBeNull();
    expect(state.invasion?.active).toBe(true);
    expect(state.invasion?.kind).toBe('blood_moon');
    expect(state.invasion?.kills).toBe(0);
    expect(state.invasion?.targetKills).toBe(20);
    expect(state.invasion?.spawnTimer).toBe(0.5);
    expect(state.time.dayTime).toBe(0.72);
    expect(state.time.ambientLight).toBe(0.22);
    expect(onBossRoar).toHaveBeenCalledTimes(1);
    expect(onScreenShake).toHaveBeenCalledWith(0.7, 9);
    expect(messages[0]).toBe(
      '血月正在升起……猩红的夜幕笼罩大地！击杀 20 只血月怪物平息血夜！',
    );

    expect(state.enemies).toHaveLength(2);
    for (const enemy of state.enemies) {
      expect(enemy.kind).toBe('blood_zombie');
      expect(enemy.hp).toBe(72);
      expect(enemy.damage).toBe(18);
      expect(enemy.width).toBe(14);
      expect(enemy.height).toBe(26);
      expect(enemy.y + enemy.height).toBe(GROUND_TOP);
    }
  });

  it('starts the goblin army with a 25-kill target and immediate mixed wave', () => {
    const state = makeState();
    giveItem(state, 'goblin_standard');
    const messages: string[] = [];

    expect(
      startInvasion(state, 'goblin_army', {
        onStatusMessage: (msg) => messages.push(msg),
        onScreenShake: vi.fn(),
      }),
    ).toBe(true);

    expect(state.player.inventory[0]).toBeNull();
    expect(state.invasion?.kind).toBe('goblin_army');
    expect(state.invasion?.targetKills).toBe(25);
    expect(state.invasion?.spawnTimer).toBe(0.5);
    expect(messages[0]).toBe(
      '哥布林军团正在从远方逼近！保卫营地并击退 25 名哥布林！',
    );
    expect(state.enemies).toHaveLength(2);
    for (const enemy of state.enemies) {
      expect(['goblin_warrior', 'goblin_sorcerer']).toContain(enemy.kind);
      expect(enemy.y + enemy.height).toBe(GROUND_TOP);
    }
  });

  it('starts Martian Madness and spawns two flying saucers above the player', () => {
    const state = makeState();
    giveItem(state, 'martian_beacon');
    const messages: string[] = [];

    expect(
      startInvasion(state, 'martian_madness', {
        onStatusMessage: (msg) => messages.push(msg),
        onScreenShake: vi.fn(),
      }),
    ).toBe(true);

    expect(state.player.inventory[0]).toBeNull();
    expect(state.invasion?.kind).toBe('martian_madness');
    expect(state.invasion?.targetKills).toBe(20);
    expect(messages[0]).toBe(
      '火星暴乱爆发！外星飞碟舰队封锁了天空！击毁 20 单位火星部队！',
    );
    expect(state.enemies).toHaveLength(2);
    for (const enemy of state.enemies) {
      expect(enemy.kind).toBe('martian_saucer');
      expect(enemy.onGround).toBe(false);
      expect(enemy.hp).toBe(180);
      expect(enemy.damage).toBe(28);
      expect(enemy.width).toBe(34);
      expect(enemy.height).toBe(20);
      const heightAbove = state.player.y - enemy.y;
      expect(heightAbove).toBeGreaterThanOrEqual(140);
      expect(heightAbove).toBeLessThanOrEqual(200);
    }
  });

  it('rejects a second invasion while one is active without consuming another item', () => {
    const state = makeState();
    giveItem(state, 'blood_tear', 2);
    const startMessages: string[] = [];

    expect(
      startInvasion(state, 'blood_moon', {
        onStatusMessage: (msg) => startMessages.push(msg),
      }),
    ).toBe(true);
    const enemyCount = state.enemies.length;

    expect(
      startInvasion(state, 'goblin_army', {
        onStatusMessage: (msg) => startMessages.push(msg),
      }),
    ).toBe(false);

    expect(startMessages[startMessages.length - 1]).toBe(
      '当前已有入侵事件正在进行中！',
    );
    expect(state.invasion?.kind).toBe('blood_moon');
    expect(state.player.inventory[0]).toEqual({ itemId: 'blood_tear', count: 1 });
    expect(state.enemies).toHaveLength(enemyCount);
  });

  it('fails cleanly when the summon item is missing', () => {
    const state = makeState();
    const messages: string[] = [];

    expect(
      startInvasion(state, 'martian_madness', {
        onStatusMessage: (msg) => messages.push(msg),
      }),
    ).toBe(false);
    expect(messages).toHaveLength(1);
    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.kind).toBeNull();
    expect(state.enemies).toHaveLength(0);
  });

  it('can skip item consumption for debug/scripted starts', () => {
    const state = makeState();
    expect(
      startInvasion(state, 'goblin_army', undefined, { consumeItem: false }),
    ).toBe(true);
    expect(state.invasion?.active).toBe(true);
    expect(state.enemies).toHaveLength(2);
  });
});

describe('v1.1.0 updateInvasion spawning', () => {
  it('spawns blood zombies and resets the spawn timer on schedule', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState();
    expect(startInvasion(state, 'blood_moon', undefined, { consumeItem: false })).toBe(true);
    state.enemies.length = 0;
    state.invasion!.spawnTimer = 0;

    updateInvasion(state, 0.01);

    expect(state.invasion?.spawnTimer).toBe(1.9);
    expect(state.enemies).toHaveLength(1);
    const zombie = state.enemies[0];
    expect(zombie.kind).toBe('blood_zombie');
    expect(zombie.y + zombie.height).toBe(GROUND_TOP);
    expect(zombie.hp).toBe(72);
  });

  it('spawns goblin warriors and sorcerers using the 65/35 roll', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.2);
    const warriorState = makeState();
    expect(
      startInvasion(warriorState, 'goblin_army', undefined, { consumeItem: false }),
    ).toBe(true);
    warriorState.enemies.length = 0;
    warriorState.invasion!.spawnTimer = 0;
    updateInvasion(warriorState, 0.01);
    expect(warriorState.invasion?.spawnTimer).toBe(1.7);
    expect(warriorState.enemies[0].kind).toBe('goblin_warrior');
    expect(warriorState.enemies[0].hp).toBe(85);

    random.mockReturnValue(0.9);
    const sorcererState = makeState();
    expect(
      startInvasion(sorcererState, 'goblin_army', undefined, { consumeItem: false }),
    ).toBe(true);
    sorcererState.enemies.length = 0;
    sorcererState.invasion!.spawnTimer = 0;
    updateInvasion(sorcererState, 0.01);
    expect(sorcererState.enemies[0].kind).toBe('goblin_sorcerer');
    expect(sorcererState.enemies[0].hp).toBe(68);
    expect(sorcererState.enemies[0].y + sorcererState.enemies[0].height).toBe(GROUND_TOP);
  });

  it('spawns martian saucers 140..200px above the player with a 2.1s timer', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState();
    expect(
      startInvasion(state, 'martian_madness', undefined, { consumeItem: false }),
    ).toBe(true);
    state.enemies.length = 0;
    state.invasion!.spawnTimer = 0;

    updateInvasion(state, 0.01);

    expect(state.invasion?.spawnTimer).toBe(2.1);
    expect(state.enemies).toHaveLength(1);
    const saucer = state.enemies[0];
    expect(saucer.kind).toBe('martian_saucer');
    expect(saucer.onGround).toBe(false);
    expect(state.player.y - saucer.y).toBeGreaterThanOrEqual(140);
    expect(state.player.y - saucer.y).toBeLessThanOrEqual(200);
  });

  it('caps the invasion at seven active enemies and ignores dead players', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState();
    expect(startInvasion(state, 'blood_moon', undefined, { consumeItem: false })).toBe(true);
    state.enemies = Array.from({ length: 7 }, () => makeEnemy('zombie'));
    state.invasion!.spawnTimer = 0;

    updateInvasion(state, 0.01);
    expect(state.enemies).toHaveLength(7);

    state.enemies.length = 0;
    state.invasion!.spawnTimer = 0;
    state.player.dead = true;
    updateInvasion(state, 0.01);
    expect(state.enemies).toHaveLength(0);
  });
});

describe('v1.1.0 onInvasionEnemyKilled', () => {
  it('tracks matching kills and ignores unrelated enemy kinds', () => {
    const state = makeState();
    activateInvasion(state, 'blood_moon');

    expect(onInvasionEnemyKilled(state, 'goblin_warrior')).toBe(false);
    expect(state.invasion?.kills).toBe(0);

    expect(onInvasionEnemyKilled(state, 'blood_zombie')).toBe(true);
    expect(onInvasionEnemyKilled(state, 'zombie')).toBe(true);
    expect(state.invasion?.kills).toBe(2);

    state.invasion!.active = false;
    expect(onInvasionEnemyKilled(state, 'blood_zombie')).toBe(false);
  });

  it('completes the blood moon and grants the exact 220-coin vampire knife reward', () => {
    const state = makeState();
    state.player.coins = 10;
    activateInvasion(state, 'blood_moon', 19, 20);
    const onVictory = vi.fn();
    const onScreenShake = vi.fn();
    const messages: string[] = [];

    expect(
      onInvasionEnemyKilled(state, 'blood_zombie', {
        onVictory,
        onScreenShake,
        onStatusMessage: (msg) => messages.push(msg),
      }),
    ).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.kind).toBeNull();
    expect(state.invasion?.kills).toBe(20);
    expect(state.invasion?.clearedCounts.blood_moon).toBe(1);
    expect(state.player.coins).toBe(230);
    expect(dropCount(state, 'vampire_knives')).toBe(1);
    expect(dropCount(state, 'healing_potion')).toBe(4);
    expect(onVictory).toHaveBeenCalledTimes(1);
    expect(onScreenShake).toHaveBeenCalledWith(0.9, 10);
    expect(messages[messages.length - 1]).toBe(
      '血月已消散！你获得了传奇吸血神器「吸血鬼刀」！',
    );
  });

  it('completes the goblin army and grants the shadowflame knife reward', () => {
    const state = makeState();
    activateInvasion(state, 'goblin_army', 24, 25);

    expect(onInvasionEnemyKilled(state, 'goblin_sorcerer')).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.goblin_army).toBe(1);
    expect(state.player.coins).toBe(260);
    expect(dropCount(state, 'shadowflame_knife')).toBe(1);
    expect(dropCount(state, 'healing_potion')).toBe(4);
  });

  it('completes Martian Madness and grants the influx waver + cosmic car key', () => {
    const state = makeState();
    activateInvasion(state, 'martian_madness', 19, 20);
    const messages: string[] = [];

    expect(
      onInvasionEnemyKilled(state, 'martian_saucer', {
        onStatusMessage: (msg) => messages.push(msg),
      }),
    ).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.martian_madness).toBe(1);
    expect(state.player.coins).toBe(600);
    expect(dropCount(state, 'influx_waver')).toBe(1);
    expect(dropCount(state, 'cosmic_car_key')).toBe(1);
    expect(dropCount(state, 'healing_potion')).toBe(6);
    expect(messages[messages.length - 1]).toBe(
      '火星暴乱已被平息！获得终极「波涌之刃」与 UFO「宇宙车钥匙」（按 U 飞行）！',
    );
  });

  it('routes completion loot through onDropItem when provided', () => {
    const state = makeState();
    activateInvasion(state, 'martian_madness', 19, 20);
    const drops: { itemId: string; count: number }[] = [];

    expect(
      onInvasionEnemyKilled(state, 'martian_saucer', {
        onDropItem: (_x, _y, itemId, count) => drops.push({ itemId, count }),
      }),
    ).toBe(true);

    expect(state.drops).toHaveLength(0);
    expect(drops).toEqual([
      { itemId: 'influx_waver', count: 1 },
      { itemId: 'cosmic_car_key', count: 1 },
      { itemId: 'healing_potion', count: 6 },
    ]);
  });
});

describe('v1.1.0 invasion Canvas2D visuals', () => {
  it('draws each sky treatment with balanced save/restore and ignores inactive events', () => {
    const { ctx, counts } = createCanvasContext();
    const state = makeState();

    drawInvasionSkyEffect(ctx, state, 960, 640, 2.5);
    expect(counts.save).toBe(0);
    expect(counts.restore).toBe(0);

    const expectations: { kind: InvasionKind; minArc: number; minEllipse: number }[] = [
      { kind: 'blood_moon', minArc: 1, minEllipse: 1 },
      { kind: 'martian_madness', minArc: 4, minEllipse: 4 },
      { kind: 'goblin_army', minArc: 0, minEllipse: 0 },
    ];

    for (const entry of expectations) {
      activateInvasion(state, entry.kind);
      counts.save = 0;
      counts.restore = 0;
      counts.arc = 0;
      counts.ellipse = 0;
      counts.fill = 0;

      drawInvasionSkyEffect(ctx, state, 960, 640, 2.5);

      expect(counts.save, `${entry.kind} needs ctx.save()`).toBeGreaterThan(0);
      expect(counts.save, `${entry.kind} save/restore`).toBe(counts.restore);
      expect(counts.arc, `${entry.kind} arcs`).toBeGreaterThanOrEqual(entry.minArc);
      expect(counts.ellipse, `${entry.kind} ellipses`).toBeGreaterThanOrEqual(
        entry.minEllipse,
      );
      expect(counts.fill, `${entry.kind} fills`).toBeGreaterThan(0);
    }
  });

  it('draws all four invader kinds and returns false for unsupported enemies', () => {
    const { ctx, counts } = createCanvasContext();
    const kinds: { kind: EnemyKind; width: number; height: number }[] = [
      { kind: 'blood_zombie', width: 14, height: 26 },
      { kind: 'goblin_warrior', width: 14, height: 26 },
      { kind: 'goblin_sorcerer', width: 14, height: 26 },
      { kind: 'martian_saucer', width: 34, height: 20 },
    ];

    for (const entry of kinds) {
      counts.save = 0;
      counts.restore = 0;
      const enemy = makeEnemy(entry.kind, {
        x: 200,
        y: 180,
        width: entry.width,
        height: entry.height,
      });

      expect(drawInvasionEnemy(ctx, enemy, 3.75)).toBe(true);
      expect(counts.save, `${entry.kind} save`).toBeGreaterThan(0);
      expect(counts.save, `${entry.kind} balance`).toBe(counts.restore);
    }

    counts.save = 0;
    counts.restore = 0;
    expect(drawInvasionEnemy(ctx, makeEnemy('slime'), 3.75)).toBe(false);
    expect(counts.save).toBe(0);
    expect(counts.restore).toBe(0);
  });

  it('draws the UFO mount under the player with balanced save/restore', () => {
    const { ctx, counts } = createCanvasContext();
    const state = makeState();
    state.player.mountedUfo = true;

    drawUfoMount(ctx, state.player.x + 6, state.player.y + 28, state.player, 1.25);

    expect(counts.save).toBeGreaterThan(0);
    expect(counts.save).toBe(counts.restore);
    expect(counts.ellipse).toBeGreaterThanOrEqual(2);
    expect(counts.gradient).toBeGreaterThanOrEqual(2);
    expect(counts.fill).toBeGreaterThan(0);
  });
});
