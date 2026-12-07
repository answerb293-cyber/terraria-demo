import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type BossAIState,
  type EnemyEntity,
  type GameState,
  type WorldData,
} from '../src/types';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  damageBoss,
  summonBoss,
  updateBoss,
} from '../src/systems/BossSystem';
import {
  fireBow,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';

function makeWorld(width = 60, height = 24): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 12345,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makeInventory(): GameState['player']['inventory'] {
  return Array.from({ length: INVENTORY_SIZE }, () => null);
}

function makeState(): GameState {
  const world = makeWorld();
  const groundTop = (world.height - 2) * TILE_SIZE;
  const player = {
    x: 5 * TILE_SIZE,
    y: groundTop - 28,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1 as const,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: groundTop - 28,
    equippedArmor: null,
    inventory: makeInventory(),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };

  return {
    world,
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
    time: {
      dayTime: 0.3,
      dayCount: 1,
      ambientLight: 0.9,
    },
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

function makeEyeMinion(): EnemyEntity {
  return {
    id: 50,
    kind: 'eye_minion',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    width: 14,
    height: 14,
    hp: 18,
    maxHp: 18,
    damage: 10,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function summonForTest(state: GameState): void {
  addItem(state.player, 'suspicious_eye', 1);
  expect(summonBoss(state)).toBe(true);
}

describe('BossSystem.summonBoss', () => {
  it('refuses to summon without a suspicious eye', () => {
    const state = makeState();
    let message = '';

    const result = summonBoss(state, {
      onStatusMessage: (value) => {
        message = value;
      },
    });

    expect(result).toBe(false);
    expect(message).toContain('可疑眼球');
    expect(state.boss.active).toBe(false);
  });

  it('consumes one suspicious eye and wakes the boss at full health', () => {
    const state = makeState();
    addItem(state.player, 'suspicious_eye', 2);
    let roared = false;
    let shake = 0;

    const result = summonBoss(state, {
      onBossRoar: () => {
        roared = true;
      },
      onScreenShake: (duration) => {
        shake = duration;
      },
    });

    expect(result).toBe(true);
    expect(countItem(state.player, 'suspicious_eye')).toBe(1);
    expect(state.boss.active).toBe(true);
    expect(state.boss.name).toBe('暗夜之眼');
    expect(state.boss.hp).toBe(420);
    expect(state.boss.maxHp).toBe(420);
    expect(state.boss.phase).toBe(1);
    expect(state.boss.radius).toBe(30);
    expect(state.boss.aiState).toBe('hover');
    expect(state.boss.aiTimer).toBeCloseTo(2.2);
    expect(roared).toBe(true);
    expect(shake).toBeCloseTo(0.5);
  });

  it('cannot summon a second boss while one is already active', () => {
    const state = makeState();
    summonForTest(state);
    addItem(state.player, 'suspicious_eye', 1);
    let message = '';

    const result = summonBoss(state, {
      onStatusMessage: (value) => {
        message = value;
      },
    });

    expect(result).toBe(false);
    expect(message).toBe('暗夜之眼已经降临！');
    expect(countItem(state.player, 'suspicious_eye')).toBe(1);
    expect(state.boss.hp).toBe(420);
  });
});

describe('BossSystem.updateBoss', () => {
  it('cycles hover -> dash_prepare -> dashing and moves the boss', () => {
    const state = makeState();
    summonForTest(state);
    state.player.hp = 1000;

    const boss = state.boss;
    const startX = boss.x;
    const startY = boss.y;
    const states = new Set<BossAIState>();
    let moved = false;

    for (let frame = 0; frame < 210; frame += 1) {
      updateBoss(state, 1 / 60);
      states.add(boss.aiState);
      if (Math.hypot(boss.x - startX, boss.y - startY) > 30) {
        moved = true;
      }
    }

    expect(states.has('dash_prepare')).toBe(true);
    expect(states.has('dashing')).toBe(true);
    expect(moved).toBe(true);
  });

  it('deals contact damage when the boss overlaps the player', () => {
    const state = makeState();
    summonForTest(state);

    const boss = state.boss;
    boss.x = state.player.x + state.player.width / 2;
    boss.y = state.player.y + state.player.height / 2;
    boss.invulnTimer = 0;

    updateBoss(state, 1 / 60);

    expect(state.player.hp).toBeLessThan(100);
    expect(state.player.invulnTimer).toBeGreaterThan(0);
  });
});

describe('BossSystem.damageBoss', () => {
  it('enters the enraged second phase at half health', () => {
    const state = makeState();
    summonForTest(state);

    state.boss.hp = 215;
    state.boss.invulnTimer = 0;
    let message = '';

    expect(
      damageBoss(state, 10, {
        onStatusMessage: (value) => {
          message = value;
        },
      }),
    ).toBe(true);

    expect(state.boss.hp).toBe(205);
    expect(state.boss.phase).toBe(2);
    expect(state.boss.damage).toBe(24);
    expect(state.boss.aiState).toBe('enrage_transition');
    expect(state.boss.aiTimer).toBeCloseTo(0.9);
    expect(state.boss.vx).toBe(0);
    expect(state.boss.vy).toBe(0);
    expect(message).toContain('狂暴二阶段');
  });

  it('defeats the boss, clears minions and grants loot', () => {
    const state = makeState();
    summonForTest(state);
    state.enemies.push(makeEyeMinion());

    state.boss.hp = 10;
    state.boss.invulnTimer = 0;
    const rewards: string[] = [];
    let victory = false;

    expect(
      damageBoss(state, 50, {
        onVictory: () => {
          victory = true;
        },
        onDropItem: (_x, _y, itemId, count) => {
          rewards.push(`${itemId}x${count}`);
        },
      }),
    ).toBe(true);

    expect(state.boss.hp).toBe(0);
    expect(state.boss.active).toBe(false);
    expect(state.boss.defeated).toBe(true);
    expect(state.boss.defeatedCount).toBe(1);
    expect(state.victoryShown).toBe(true);
    expect(state.enemies).toHaveLength(0);
    expect(victory).toBe(true);
    expect(rewards).toContain('healing_potionx2');
    expect(rewards).toContain('iron_orex8');
  });
});

describe('Boss combat integration', () => {
  it('melee attacks damage the active boss', () => {
    const state = makeState();
    summonForTest(state);
    state.player.inventory[0] = { itemId: 'copper_sword', count: 1 };
    state.boss.x = state.player.x + state.player.width + 24;
    state.boss.y = state.player.y + state.player.height / 2;
    state.boss.invulnTimer = 0;
    let hits = 0;

    const result = performMeleeAttack(state, state.boss.x, state.boss.y, {
      onHit: () => {
        hits += 1;
      },
    });

    expect(result).toBe(true);
    expect(hits).toBe(1);
    expect(state.boss.hp).toBe(420 - 17);
    expect(state.boss.invulnTimer).toBeCloseTo(0.14);
  });

  it('arrows damage the active boss and are consumed', () => {
    const state = makeState();
    summonForTest(state);
    state.player.inventory[0] = { itemId: 'wood_bow', count: 1 };
    state.player.inventory[1] = { itemId: 'arrow', count: 5 };
    state.boss.x = state.player.x + state.player.width / 2 + 120;
    state.boss.y = state.player.y + 4;
    state.boss.invulnTimer = 0;

    expect(fireBow(state, state.boss.x, state.boss.y)).toBe(true);
    expect(state.projectiles).toHaveLength(1);

    let guard = 0;
    while (state.projectiles.length > 0 && guard < 90) {
      updateProjectiles(state, 1 / 60);
      guard += 1;
    }

    expect(guard).toBeLessThan(90);
    expect(state.projectiles).toHaveLength(0);
    expect(state.boss.hp).toBe(420 - 20);
  });
});
