import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  GameState,
  PlayerState,
  WorldData,
} from '../src/types';
import { TileType } from '../src/types';
import {
  ENEMY_STATS,
  hurtEnemy,
  performMeleeAttack,
  updateEnemies,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import { getTile, setTile } from '../src/world/WorldGen';

const WORLD_WIDTH = 100;
const WORLD_HEIGHT = 70;
const PLAYER_X = 31 * TILE_SIZE;
const PLAYER_Y = 20 * TILE_SIZE;

function makeWorld(): WorldData {
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(55),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: PLAYER_X,
    y: PLAYER_Y,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 20,
    maxMana: 20,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: PLAYER_X,
    spawnY: PLAYER_Y,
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
    ...overrides,
  };
}

function makeState(overrides: Partial<GameState> = {}): GameState {
  const base: GameState = {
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
      width: 640,
      height: 540,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 100,
    statusMessage: '',
    statusMessageTimer: 0,
  };
  return { ...base, ...overrides };
}

function makeEnemy(
  x: number,
  y: number,
  overrides: Partial<EnemyEntity> = {},
): EnemyEntity {
  return {
    id: 900,
    kind: 'harpy',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 22,
    height: 20,
    hp: 65,
    maxHp: 65,
    damage: 22,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function playerCenter(player: PlayerState): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

describe('v1.3.0 Starfury falling star', () => {
  it('defines the harpy combat stat block', () => {
    expect(ENEMY_STATS.harpy).toEqual({
      hp: 65,
      damage: 22,
      width: 22,
      height: 20,
    });
  });

  it('spawns a high falling star aimed at the target with 52 damage', () => {
    const player = makePlayer();
    player.inventory[0] = { itemId: 'starfury', count: 1 };
    const state = makeState({ player });
    const onSpawnParticle = vi.fn();
    const center = playerCenter(player);
    const targetX = center.x + 180;
    const targetY = player.y + 220;

    expect(
      performMeleeAttack(state, targetX, targetY, { onSpawnParticle }),
    ).toBe(true);

    const star = state.projectiles.find(
      (projectile) => projectile.kind === 'starfury_star',
    );
    expect(star).toBeDefined();
    if (!star) {
      throw new Error('expected Starfury to spawn a star projectile');
    }

    expect(star).toMatchObject({
      x: targetX - 90,
      y: targetY - 260,
      damage: 52,
      fromPlayer: true,
      life: 1.4,
      kind: 'starfury_star',
      color: '#f472b6',
    });
    expect(star.y).toBeLessThan(targetY - 200);
    expect(star.vy).toBeGreaterThan(0);
    expect(star.vx).toBeGreaterThan(0);
    expect(Math.hypot(star.vx, star.vy)).toBeCloseTo(640, 6);

    const particleColors = onSpawnParticle.mock.calls.map(
      (call: readonly unknown[]) => call[2] as string,
    );
    expect(particleColors).toContain('#f472b6');
    expect(particleColors).toContain('#fde047');
  });

  it('passes through a high overhead tile and still strikes the enemy below', () => {
    const player = makePlayer({ x: PLAYER_X, y: 40 * TILE_SIZE });
    player.inventory[0] = { itemId: 'starfury', count: 1 };
    const world = makeWorld();
    const state = makeState({ world, player });
    const center = playerCenter(player);
    const targetX = center.x + 4;
    const targetY = player.y + 60;
    const enemy = makeEnemy(targetX - 11, targetY - 10, {
      hp: 100,
      maxHp: 100,
    });
    state.enemies.push(enemy);

    // This cloud/roof block sits above the projectile's path and above the
    // player's 60px "high sky" cutoff, so the falling star must ignore it.
    setTile(world, 28, 34, TileType.Stone);
    expect(getTile(world, 28, 34)).toBe(TileType.Stone);
    expect(34 * TILE_SIZE).toBeLessThan(player.y - 60);

    expect(performMeleeAttack(state, targetX, targetY)).toBe(true);
    const star = state.projectiles.find(
      (projectile) => projectile.kind === 'starfury_star',
    );
    expect(star).toBeDefined();
    if (!star) {
      throw new Error('expected Starfury to spawn a star projectile');
    }
    expect(star.y).toBeLessThan(player.y - 60);

    for (let tick = 0; tick < 30; tick += 1) {
      if (!state.projectiles.some((projectile) => projectile.kind === 'starfury_star')) {
        break;
      }
      updateProjectiles(state, 0.05);
    }

    expect(enemy.hp).toBe(48);
    expect(
      state.projectiles.some((projectile) => projectile.kind === 'starfury_star'),
    ).toBe(false);
  });
});

describe('v1.3.0 Harpy sky enemy', () => {
  it('hovers toward the offset beside and above the player at speed 140', () => {
    const player = makePlayer();
    const state = makeState({ player });
    const center = playerCenter(player);
    const enemy = makeEnemy(center.x + 200, center.y - 200);
    state.enemies.push(enemy);
    const startX = enemy.x;
    const startY = enemy.y;
    const startCenterX = enemy.x + enemy.width / 2;
    const startCenterY = enemy.y + enemy.height / 2;
    const hoverX =
      center.x + (startCenterX < center.x ? -120 : 120);
    const hoverY = center.y - 68;
    const hoverDistance = Math.hypot(
      hoverX - startCenterX,
      hoverY - startCenterY,
    );

    updateEnemies(state, 0.5);

    expect(enemy.x).toBeLessThan(startX);
    expect(enemy.y).toBeGreaterThan(startY);
    expect(Math.hypot(enemy.vx, enemy.vy)).toBeCloseTo(140, 6);
    expect(enemy.vx).toBeCloseTo(
      ((hoverX - startCenterX) / hoverDistance) * 140,
      6,
    );
    expect(enemy.vy).toBeCloseTo(
      ((hoverY - startCenterY) / hoverDistance) * 140,
      6,
    );
    expect(Math.hypot(enemy.x - startX, enemy.y - startY)).toBeCloseTo(70, 6);
  });

  it('fires three fanned harpy feathers once aiTimer reaches 2.1 seconds', () => {
    const player = makePlayer();
    const state = makeState({ player });
    const center = playerCenter(player);
    const enemy = makeEnemy(center.x + 150, center.y - 100, { aiTimer: 2.09 });
    state.enemies.push(enemy);

    updateEnemies(state, 0.02);

    const feathers = state.projectiles.filter(
      (projectile) => projectile.kind === 'harpy_feather',
    );
    expect(feathers).toHaveLength(3);
    expect(enemy.aiTimer).toBeCloseTo(0.01, 6);

    for (const feather of feathers) {
      expect(feather).toMatchObject({
        damage: 18,
        fromPlayer: false,
        life: 2.2,
        kind: 'harpy_feather',
        color: '#38bdf8',
      });
      expect(Math.hypot(feather.vx, feather.vy)).toBeCloseTo(280, 6);
    }

    const angles = feathers
      .map((feather) => Math.atan2(feather.vy, feather.vx))
      .sort((a, b) => a - b);
    expect(angles[1] - angles[0]).toBeCloseTo(0.2, 6);
    expect(angles[2] - angles[1]).toBeCloseTo(0.2, 6);
  });

  it('spawns a harpy instead of ground enemies while the player is in the sky layer', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const player = makePlayer({ y: 20 * TILE_SIZE });
      const state = makeState({ player });

      for (
        let tick = 0;
        tick < 10 && state.enemies.length === 0;
        tick += 1
      ) {
        updateEnemies(state, 1);
      }

      expect(state.enemies).toHaveLength(1);
      expect(state.enemies[0]).toMatchObject({
        kind: 'harpy',
        width: 22,
        height: 20,
        hp: 65,
        maxHp: 65,
        damage: 22,
        onGround: false,
      });
    } finally {
      random.mockRestore();
    }
  });

  it('awards 26 coins and a swiftness potion on the 50% loot roll', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.4);
    try {
      const state = makeState();
      const enemy = makeEnemy(300, 200);
      state.enemies.push(enemy);

      hurtEnemy(state, enemy, 65, 0);

      expect(state.enemies).toHaveLength(0);
      expect(state.player.coins).toBe(26);
      expect(state.drops).toHaveLength(1);
      expect(state.drops[0]).toMatchObject({
        itemId: 'swiftness_potion',
        count: 1,
      });
    } finally {
      random.mockRestore();
    }
  });

  it('awards 26 coins and six cloud blocks on the other loot roll', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.6);
    try {
      const state = makeState();
      const enemy = makeEnemy(300, 200);
      state.enemies.push(enemy);

      hurtEnemy(state, enemy, 65, 0);

      expect(state.player.coins).toBe(26);
      expect(state.drops).toHaveLength(1);
      expect(state.drops[0]).toMatchObject({
        itemId: 'cloud_block',
        count: 6,
      });
    } finally {
      random.mockRestore();
    }
  });
});
