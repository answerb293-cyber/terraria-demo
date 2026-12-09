import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type BiomeId,
  type EnemyEntity,
  type EnemyKind,
  type GameState,
  type ItemId,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { updateLighting } from '../src/world/Lighting';
import {
  BIOME_MOB_STATS,
  dropBiomeMobLoot,
  isBiomeMobKind,
  pickBiomeMobForLocation,
  updateBiomeMobAI,
} from '../src/systems/BiomeMobsSystem';
import { ENEMY_STATS } from '../src/systems/CombatSystem';

type BiomeMobKind =
  | 'ice_bat'
  | 'snow_flinx'
  | 'vulture'
  | 'jungle_slime'
  | 'man_eater'
  | 'devourer'
  | 'spore_zombie'
  | 'hellbat'
  | 'fire_imp'
  | 'angry_bones';

type BiomeLocation = BiomeId;

const BIOME_MOB_KINDS: BiomeMobKind[] = [
  'ice_bat',
  'snow_flinx',
  'vulture',
  'jungle_slime',
  'man_eater',
  'devourer',
  'spore_zombie',
  'hellbat',
  'fire_imp',
  'angry_bones',
];

const FLYING_KINDS: BiomeMobKind[] = ['ice_bat', 'hellbat', 'man_eater'];

const GROUND_KINDS: BiomeMobKind[] = [
  'snow_flinx',
  'jungle_slime',
  'devourer',
  'spore_zombie',
  'angry_bones',
];

const DROP_EXPECTATIONS: Array<{ kind: BiomeMobKind; itemId: ItemId }> = [
  { kind: 'spore_zombie', itemId: 'glowing_mushroom' },
  { kind: 'angry_bones', itemId: 'bone' },
  { kind: 'fire_imp', itemId: 'hellstone' },
  { kind: 'ice_bat', itemId: 'ice_block' },
  { kind: 'snow_flinx', itemId: 'snow_block' },
  { kind: 'vulture', itemId: 'sand_block' },
  { kind: 'devourer', itemId: 'ebonstone' },
];

function makeWorld(
  width: number = 96,
  height: number = 64,
  surfaceY: number = 8,
): WorldData {
  return {
    width,
    height,
    seed: 1900,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(surfaceY),
    chests: [],
    mushroomZones: [],
    caveCabins: [],
    skyIslands: [],
  };
}

function makeMushroomWorld(): WorldData {
  const world = makeWorld();
  world.mushroomZones = [{ minTx: 10, maxTx: 20, minTy: 10, maxTy: 20 }];
  return world;
}

function lightAt(world: WorldData, tx: number, ty: number): number {
  return world.light[ty * world.width + tx];
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const base: PlayerState = {
    x: 200,
    y: 200,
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
    spawnX: 200,
    spawnY: 200,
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
    spelunkerTimer: 0,
  };
  return { ...base, ...overrides };
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayer(),
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '测试首领',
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

function makeEnemy(kind: BiomeMobKind, x: number, y: number): EnemyEntity {
  const stats = BIOME_MOB_STATS[kind];
  return {
    id: 1,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function makeBattleWorld(): WorldData {
  const world = makeWorld();
  for (let ty = 40; ty < world.height; ty += 1) {
    for (let tx = 0; tx < world.width; tx += 1) {
      world.tiles[ty * world.width + tx] = TileType.Stone;
    }
  }
  return world;
}

function makeBattleState(
  playerX: number,
  playerY: number,
): GameState {
  const world = makeBattleWorld();
  return makeState(
    world,
    makePlayer({
      x: playerX,
      y: playerY,
      onGround: false,
    }),
  );
}

function entityCenterX(entity: EnemyEntity): number {
  return entity.x + entity.width / 2;
}

function entityCenterY(entity: EnemyEntity): number {
  return entity.y + entity.height / 2;
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function distanceToPlayer(state: GameState, enemy: EnemyEntity): number {
  return Math.hypot(
    playerCenterX(state) - entityCenterX(enemy),
    playerCenterY(state) - entityCenterY(enemy),
  );
}

function pickAt(
  world: WorldData,
  biome: BiomeLocation,
  underground: boolean,
  roll: number,
): EnemyKind | null {
  return pickBiomeMobForLocation(
    makeState(world),
    15,
    15,
    biome,
    underground,
    roll,
  );
}

function collectKinds(
  biome: BiomeLocation,
  underground: boolean,
  world: WorldData = makeWorld(),
): Set<EnemyKind> {
  const state = makeState(world);
  const kinds = new Set<EnemyKind>();
  for (let step = 1; step <= 20; step += 1) {
    const kind = pickBiomeMobForLocation(
      state,
      15,
      15,
      biome,
      underground,
      step / 21,
    );
    if (kind !== null) {
      kinds.add(kind);
    }
  }
  return kinds;
}

function unionSets(first: Set<EnemyKind>, second: Set<EnemyKind>): Set<EnemyKind> {
  const merged = new Set<EnemyKind>(first);
  for (const kind of second) {
    merged.add(kind);
  }
  return merged;
}

function expectFiniteEnemy(enemy: EnemyEntity): void {
  expect(Number.isFinite(enemy.x)).toBe(true);
  expect(Number.isFinite(enemy.y)).toBe(true);
  expect(Number.isFinite(enemy.vx)).toBe(true);
  expect(Number.isFinite(enemy.vy)).toBe(true);
}

function runAiSteps(
  state: GameState,
  enemy: EnemyEntity,
  steps: number,
): void {
  for (let step = 0; step < steps; step += 1) {
    expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
  }
}

describe('v1.9.0 improved cave lighting attenuation', () => {
  it('lets a cavern torch smoothly light open cave air ten tiles away', () => {
    const world = makeWorld(40, 40, -1);
    world.tiles[20 * world.width + 20] = TileType.Torch;

    updateLighting(world, 0);

    expect(lightAt(world, 20, 20)).toBeCloseTo(1, 5);
    expect(lightAt(world, 25, 20)).toBeGreaterThan(0.6);
    expect(lightAt(world, 30, 20)).toBeGreaterThan(0.25);
    expect(lightAt(world, 30, 20)).toBeCloseTo(0.4, 5);
    expect(lightAt(world, 25, 20)).toBeGreaterThan(lightAt(world, 30, 20));
  });

  it('penetrates four tiles into surrounding solid stone above 0.15 light', () => {
    const world = makeWorld(32, 32, -1);
    world.tiles.fill(TileType.Stone);
    world.tiles[15 * world.width + 15] = TileType.Torch;

    updateLighting(world, 0);

    expect(lightAt(world, 19, 15)).toBeGreaterThan(0.15);
    expect(lightAt(world, 19, 15)).toBeCloseTo(0.24, 5);
    expect(lightAt(world, 15, 19)).toBeGreaterThan(0.15);
    expect(lightAt(world, 20, 15)).toBeLessThan(0.15);
  });

  it('attenuates vertical sunlight smoothly through stacked water cells', () => {
    const world = makeWorld(20, 30, 20);
    for (let ty = 3; ty <= 7; ty += 1) {
      for (let tx = 0; tx < world.width; tx += 1) {
        world.tiles[ty * world.width + tx] = TileType.WaterTile;
      }
    }

    updateLighting(world, 1);

    expect(lightAt(world, 5, 2)).toBeCloseTo(1, 5);
    expect(lightAt(world, 5, 3)).toBeCloseTo(0.87, 5);
    expect(lightAt(world, 5, 4)).toBeCloseTo(0.74, 5);
    expect(lightAt(world, 5, 7)).toBeCloseTo(0.35, 5);
    expect(lightAt(world, 5, 5)).toBeLessThan(lightAt(world, 5, 4));
    expect(lightAt(world, 5, 8)).toBeCloseTo(lightAt(world, 5, 7), 5);
  });

  it('keeps the water column descending monotonically toward the surface', () => {
    const world = makeWorld(20, 30, 20);
    for (let ty = 4; ty <= 12; ty += 1) {
      for (let tx = 0; tx < world.width; tx += 1) {
        world.tiles[ty * world.width + tx] = TileType.WaterTile;
      }
    }

    updateLighting(world, 1);

    let previous = lightAt(world, 8, 3);
    for (let ty = 4; ty <= 13; ty += 1) {
      const current = lightAt(world, 8, ty);
      expect(current).toBeLessThanOrEqual(previous + 1e-6);
      previous = current;
    }
    expect(lightAt(world, 8, 13)).toBeGreaterThan(0);
  });
});

describe('v1.9.0 ten biome mob definitions', () => {
  it('recognises all ten biome mob kinds and rejects the classic slime', () => {
    for (const kind of BIOME_MOB_KINDS) {
      expect(isBiomeMobKind(kind)).toBe(true);
    }
    expect(isBiomeMobKind('slime')).toBe(false);
    expect(isBiomeMobKind('zombie')).toBe(false);
    expect(isBiomeMobKind('cave_bat')).toBe(false);
  });

  it('gives every biome mob positive HP, damage and hitbox stats', () => {
    for (const kind of BIOME_MOB_KINDS) {
      const stats = BIOME_MOB_STATS[kind];
      expect(stats).toBeDefined();
      expect(stats.hp).toBeGreaterThan(0);
      expect(stats.damage).toBeGreaterThan(0);
      expect(stats.width).toBeGreaterThan(0);
      expect(stats.height).toBeGreaterThan(0);
    }
  });

  it('registers every biome mob in the shared combat enemy table', () => {
    for (const kind of BIOME_MOB_KINDS) {
      const stats = ENEMY_STATS[kind];
      expect(stats).toBeDefined();
      expect(stats.hp).toBeGreaterThan(0);
      expect(stats.damage).toBeGreaterThan(0);
      expect(stats.width).toBeGreaterThan(0);
      expect(stats.height).toBeGreaterThan(0);
    }
  });
});

describe('v1.9.0 environment-accurate biome mob spawning', () => {
  it('spawns spore zombies and cave bats in glowing mushroom zones', () => {
    const world = makeMushroomWorld();
    expect(pickAt(world, 'forest', true, 0.2)).toBe('spore_zombie');
    expect(pickAt(world, 'forest', true, 0.9)).toBe('cave_bat');
  });

  it('spawns hellbats and fire imps in the underworld', () => {
    const world = makeWorld();
    expect(pickAt(world, 'underworld', true, 0.2)).toBe('hellbat');
    expect(pickAt(world, 'underworld', true, 0.8)).toBe('fire_imp');
  });

  it('spawns angry bones inside the dungeon', () => {
    expect(pickAt(makeWorld(), 'dungeon', true, 0.5)).toBe('angry_bones');
  });

  it('covers ice slimes, snow flinxes and ice bats across snow depths', () => {
    const surface = collectKinds('snow', false);
    const underground = collectKinds('snow', true);
    const all = unionSets(surface, underground);

    expect(all.has('ice_slime')).toBe(true);
    expect(all.has('snow_flinx')).toBe(true);
    expect(all.has('ice_bat')).toBe(true);
    expect(underground.has('ice_bat')).toBe(true);
    expect(underground.has('ice_slime') || underground.has('snow_flinx')).toBe(
      true,
    );

    const world = makeWorld();
    expect(pickAt(world, 'snow', false, 0.1)).toBe('snow_flinx');
    expect(pickAt(world, 'snow', false, 0.5)).toBe('ice_slime');
    expect(pickAt(world, 'snow', false, 0.85)).toBe('ice_bat');
  });

  it('spawns vultures and antlions on the desert surface at the given rolls', () => {
    const world = makeWorld();
    expect(pickAt(world, 'desert', false, 0.2)).toBe('vulture');
    expect(pickAt(world, 'desert', false, 0.5)).toBe('antlion');
    expect(pickAt(world, 'desert', false, 0.8)).toBe('antlion');
  });

  it('covers jungle slimes, hornets and man eaters across jungle depths', () => {
    const surface = collectKinds('jungle', false);
    const underground = collectKinds('jungle', true);
    const all = unionSets(surface, underground);

    expect(all.has('jungle_slime')).toBe(true);
    expect(all.has('hornet')).toBe(true);
    expect(all.has('man_eater')).toBe(true);
    expect(underground.has('man_eater')).toBe(true);
  });

  it('covers eaters and devourers in the corruption', () => {
    const surface = collectKinds('corruption', false);
    const underground = collectKinds('corruption', true);
    const all = unionSets(surface, underground);

    expect(all.has('eater')).toBe(true);
    expect(all.has('devourer')).toBe(true);
  });

  it('returns null in plain forest so classic spawns are preserved', () => {
    const world = makeWorld();
    for (let step = 1; step <= 20; step += 1) {
      const roll = step / 21;
      expect(pickAt(world, 'forest', false, roll)).toBeNull();
      expect(pickAt(world, 'forest', true, roll)).toBeNull();
    }
  });
});

describe('v1.9.0 distinct biome mob AI', () => {
  it('flies ice bats, hellbats and man eaters smoothly toward the player', () => {
    for (const kind of FLYING_KINDS) {
      const state = makeBattleState(60 * TILE_SIZE, 30 * TILE_SIZE);
      const enemy = makeEnemy(kind, 10 * TILE_SIZE, 20 * TILE_SIZE);
      const startDistance = distanceToPlayer(state, enemy);

      runAiSteps(state, enemy, 60);

      expectFiniteEnemy(enemy);
      expect(distanceToPlayer(state, enemy)).toBeLessThan(startDistance);
    }
  });

  it('keeps a vulture perched while the player is far away', () => {
    const state = makeBattleState(70 * TILE_SIZE, 20 * TILE_SIZE);
    const enemy = makeEnemy(
      'vulture',
      20 * TILE_SIZE,
      40 * TILE_SIZE - BIOME_MOB_STATS.vulture.height,
    );
    const startX = enemy.x;
    const startY = enemy.y;

    runAiSteps(state, enemy, 120);

    expectFiniteEnemy(enemy);
    expect(distanceToPlayer(state, enemy)).toBeGreaterThan(220);
    expect(Math.abs(enemy.x - startX)).toBeLessThan(80);
    expect(Math.abs(enemy.y - startY)).toBeLessThan(120);
  });

  it('swoops a vulture toward a nearby player', () => {
    const state = makeBattleState(28 * TILE_SIZE, 22 * TILE_SIZE);
    const enemy = makeEnemy('vulture', 20 * TILE_SIZE, 20 * TILE_SIZE);
    const startDistance = distanceToPlayer(state, enemy);
    let closest = startDistance;

    for (let step = 0; step < 180; step += 1) {
      expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
      closest = Math.min(closest, distanceToPlayer(state, enemy));
    }

    expectFiniteEnemy(enemy);
    expect(startDistance).toBeLessThanOrEqual(220);
    expect(closest).toBeLessThan(startDistance - 20);
  });

  it('advances ground hoppers and chasers toward the player cleanly', () => {
    for (const kind of GROUND_KINDS) {
      const state = makeBattleState(70 * TILE_SIZE, 30 * TILE_SIZE);
      const enemy = makeEnemy(kind, 20 * TILE_SIZE, 34 * TILE_SIZE);
      const startX = enemy.x;

      runAiSteps(state, enemy, 180);

      expectFiniteEnemy(enemy);
      expect(enemy.x).toBeGreaterThan(startX);
      expect(enemy.y).toBeLessThan(41 * TILE_SIZE);
    }
  });

  it('fires a hostile fireball from a fire imp when its timer triggers', () => {
    const state = makeBattleState(40 * TILE_SIZE, 22 * TILE_SIZE);
    const enemy = makeEnemy('fire_imp', 20 * TILE_SIZE, 22 * TILE_SIZE);

    for (let step = 0; step < 300 && state.projectiles.length === 0; step += 1) {
      expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
    }

    expectFiniteEnemy(enemy);
    expect(state.projectiles.length).toBeGreaterThan(0);
    const projectile = state.projectiles[0];
    expect(projectile.kind).toBe('fireball');
    expect(projectile.fromPlayer).toBe(false);
    expect(Number.isFinite(projectile.vx)).toBe(true);
    expect(Number.isFinite(projectile.vy)).toBe(true);
  });
});

describe('v1.9.0 themed biome mob loot', () => {
  it('drops glowing mushrooms and coins from spore zombies', () => {
    const state = makeState(makeWorld());
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      dropBiomeMobLoot(state, makeEnemy('spore_zombie', 100, 100));
      expect(state.player.coins ?? 0).toBeGreaterThan(0);
      expect(state.drops.map((drop) => drop.itemId)).toContain(
        'glowing_mushroom',
      );
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('drops bones and coins from angry bones', () => {
    const state = makeState(makeWorld());
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      dropBiomeMobLoot(state, makeEnemy('angry_bones', 100, 100));
      expect(state.player.coins ?? 0).toBeGreaterThan(0);
      expect(state.drops.map((drop) => drop.itemId)).toContain('bone');
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('drops hellstone and coins from fire imps', () => {
    const state = makeState(makeWorld());
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      dropBiomeMobLoot(state, makeEnemy('fire_imp', 100, 100));
      expect(state.player.coins ?? 0).toBeGreaterThan(0);
      expect(state.drops.map((drop) => drop.itemId)).toContain('hellstone');
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('drops the biome block associated with each biome mob', () => {
    for (const expectation of DROP_EXPECTATIONS) {
      const state = makeState(makeWorld());
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
      try {
        dropBiomeMobLoot(state, makeEnemy(expectation.kind, 100, 100));
        expect(state.player.coins ?? 0).toBeGreaterThan(0);
        expect(state.drops.map((drop) => drop.itemId)).toContain(
          expectation.itemId,
        );
      } finally {
        randomSpy.mockRestore();
      }
    }
  });
});
