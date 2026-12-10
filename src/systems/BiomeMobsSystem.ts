import { GRAVITY, ITEMS, MAX_FALL_SPEED, TILE_DEFS, TILE_SIZE } from '../constants';
import { moveWithCollision } from '../physics/Collision';
import { TileType, WallType } from '../types';
import type {
  BiomeId,
  EnemyEntity,
  EnemyKind,
  GameState,
  ItemId,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import { isPointInMushroomBiome } from '../world/UndergroundGen';
import type { CombatCallbacks } from './CombatSystem';

export type BiomeMobKind =
  | 'ice_bat'
  | 'snow_flinx'
  | 'vulture'
  | 'jungle_slime'
  | 'man_eater'
  | 'devourer'
  | 'spore_zombie'
  | 'hellbat'
  | 'fire_imp'
  | 'angry_bones'
  | 'antlion_charger'
  | 'dune_splicer'
  | 'ice_elemental'
  | 'jungle_bat'
  | 'spiked_jungle_slime'
  | 'corruptor'
  | 'clinger'
  | 'antlion_swarmer'
  | 'tomb_crawler'
  | 'desert_spirit'
  | 'spiked_ice_slime'
  | 'undead_viking'
  | 'ice_tortoise'
  | 'snatcher'
  | 'moss_hornet'
  | 'giant_tortoise'
  | 'world_feeder'
  | 'cursed_hammer'
  | 'dark_caster'
  | 'crab'
  | 'pink_jellyfish'
  | 'shark'
  | 'sea_snail'
  | 'pixie'
  | 'unicorn'
  | 'gastropod'
  | 'chaos_elemental'
  | 'lihzahrd'
  | 'flying_snake';

export interface BiomeMobStatDef {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly hp: number;
  readonly damage: number;
  readonly coins: readonly [number, number];
  readonly flying: boolean;
}

export const BIOME_MOB_STATS: Record<BiomeMobKind, BiomeMobStatDef> = {
  ice_bat: {
    name: '冰雪蝙蝠',
    width: 16,
    height: 12,
    hp: 34,
    damage: 13,
    coins: [4, 9],
    flying: true,
  },
  snow_flinx: {
    name: '雪地小雪怪',
    width: 16,
    height: 16,
    hp: 48,
    damage: 14,
    coins: [5, 11],
    flying: false,
  },
  vulture: {
    name: '沙漠秃鹫',
    width: 20,
    height: 16,
    hp: 44,
    damage: 15,
    coins: [6, 12],
    flying: true,
  },
  jungle_slime: {
    name: '丛林史莱姆',
    width: 18,
    height: 14,
    hp: 56,
    damage: 16,
    coins: [6, 12],
    flying: false,
  },
  man_eater: {
    name: '食人花',
    width: 20,
    height: 18,
    hp: 82,
    damage: 22,
    coins: [10, 18],
    flying: true,
  },
  devourer: {
    name: '腐化吞噬者',
    width: 24,
    height: 14,
    hp: 74,
    damage: 20,
    coins: [10, 18],
    flying: false,
  },
  spore_zombie: {
    name: '荧光孢子僵尸',
    width: 14,
    height: 28,
    hp: 72,
    damage: 18,
    coins: [8, 16],
    flying: false,
  },
  hellbat: {
    name: '地狱蝙蝠',
    width: 18,
    height: 13,
    hp: 64,
    damage: 24,
    coins: [12, 22],
    flying: true,
  },
  fire_imp: {
    name: '火焰小鬼',
    width: 14,
    height: 24,
    hp: 76,
    damage: 22,
    coins: [14, 24],
    flying: true,
  },
  angry_bones: {
    name: '愤怒骷髅',
    width: 14,
    height: 28,
    hp: 88,
    damage: 24,
    coins: [12, 22],
    flying: false,
  },
  antlion_charger: {
    name: '蚁狮冲锋者',
    width: 22,
    height: 16,
    hp: 88,
    damage: 22,
    coins: [10, 18],
    flying: false,
  },
  dune_splicer: {
    name: '沙丘蠕虫',
    width: 26,
    height: 14,
    hp: 105,
    damage: 25,
    coins: [12, 22],
    flying: false,
  },
  ice_elemental: {
    name: '寒冰精',
    width: 18,
    height: 24,
    hp: 96,
    damage: 24,
    coins: [12, 20],
    flying: true,
  },
  jungle_bat: {
    name: '丛林蝙蝠',
    width: 18,
    height: 12,
    hp: 58,
    damage: 18,
    coins: [7, 14],
    flying: true,
  },
  spiked_jungle_slime: {
    name: '尖刺丛林史莱姆',
    width: 20,
    height: 16,
    hp: 78,
    damage: 21,
    coins: [9, 16],
    flying: false,
  },
  corruptor: {
    name: '腐化者',
    width: 24,
    height: 20,
    hp: 165,
    damage: 36,
    coins: [20, 35],
    flying: true,
  },
  clinger: {
    name: '爬藤怪',
    width: 22,
    height: 22,
    hp: 190,
    damage: 40,
    coins: [22, 38],
    flying: true,
  },
  antlion_swarmer: {
    name: '蚁狮蜂',
    width: 20,
    height: 14,
    hp: 64,
    damage: 20,
    coins: [8, 15],
    flying: true,
  },
  tomb_crawler: {
    name: '墓穴爬虫',
    width: 24,
    height: 14,
    hp: 78,
    damage: 22,
    coins: [9, 17],
    flying: false,
  },
  desert_spirit: {
    name: '沙漠幽魂',
    width: 18,
    height: 24,
    hp: 185,
    damage: 42,
    coins: [24, 40],
    flying: true,
  },
  spiked_ice_slime: {
    name: '尖刺冰雪史莱姆',
    width: 18,
    height: 14,
    hp: 66,
    damage: 18,
    coins: [7, 14],
    flying: false,
  },
  undead_viking: {
    name: '亡灵维京海盗',
    width: 16,
    height: 28,
    hp: 92,
    damage: 24,
    coins: [11, 20],
    flying: false,
  },
  ice_tortoise: {
    name: '冰雪陆龟',
    width: 26,
    height: 18,
    hp: 220,
    damage: 46,
    coins: [26, 44],
    flying: false,
  },
  snatcher: {
    name: '抓人草',
    width: 18,
    height: 18,
    hp: 72,
    damage: 20,
    coins: [8, 15],
    flying: true,
  },
  moss_hornet: {
    name: '苔藓黄蜂',
    width: 20,
    height: 16,
    hp: 175,
    damage: 40,
    coins: [20, 36],
    flying: true,
  },
  giant_tortoise: {
    name: '巨型陆龟',
    width: 28,
    height: 20,
    hp: 260,
    damage: 52,
    coins: [28, 48],
    flying: false,
  },
  world_feeder: {
    name: '吞世怪',
    width: 28,
    height: 14,
    hp: 210,
    damage: 44,
    coins: [24, 42],
    flying: false,
  },
  cursed_hammer: {
    name: '诅咒锤',
    width: 20,
    height: 24,
    hp: 170,
    damage: 46,
    coins: [22, 38],
    flying: true,
  },
  dark_caster: {
    name: '暗黑法师',
    width: 16,
    height: 28,
    hp: 80,
    damage: 22,
    coins: [12, 22],
    flying: false,
  },
  // v2.12.0 Ocean biome roster
  crab: {
    name: '螃蟹',
    width: 16,
    height: 12,
    hp: 42,
    damage: 14,
    coins: [5, 10],
    flying: false,
  },
  pink_jellyfish: {
    name: '粉水母',
    width: 14,
    height: 16,
    hp: 46,
    damage: 18,
    coins: [6, 12],
    flying: true,
  },
  shark: {
    name: '鲨鱼',
    width: 32,
    height: 16,
    hp: 165,
    damage: 30,
    coins: [18, 30],
    flying: true,
  },
  sea_snail: {
    name: '海蜗牛',
    width: 16,
    height: 12,
    hp: 58,
    damage: 16,
    coins: [8, 14],
    flying: false,
  },
  // v2.16.0 Hallow biome roster (post-Wall of Flesh stat curve).
  pixie: {
    name: '神圣精灵',
    width: 16,
    height: 16,
    hp: 145,
    damage: 34,
    coins: [18, 30],
    flying: true,
  },
  unicorn: {
    name: '独角兽',
    width: 28,
    height: 22,
    hp: 260,
    damage: 46,
    coins: [28, 46],
    flying: false,
  },
  gastropod: {
    name: '腹足怪',
    width: 20,
    height: 18,
    hp: 190,
    damage: 38,
    coins: [22, 36],
    flying: true,
  },
  chaos_elemental: {
    name: '混沌精',
    width: 16,
    height: 26,
    hp: 220,
    damage: 44,
    coins: [30, 50],
    flying: false,
  },
  // v2.17.0 Jungle Temple guards (post-Wall of Flesh high-threat curve).
  lihzahrd: {
    name: '丛林蜥蜴',
    width: 18,
    height: 26,
    hp: 320,
    damage: 52,
    coins: [35, 55],
    flying: false,
  },
  flying_snake: {
    name: '神庙飞蛇',
    width: 22,
    height: 14,
    hp: 230,
    damage: 46,
    coins: [28, 44],
    flying: true,
  },
};

const ICE_BAT_SPEED = 108;
const HELLBAT_SPEED = 118;
const VULTURE_AGGRO_RANGE = 220;
const VULTURE_SPEED = 122;
const SNOW_FLINX_HOP_SPEED = 118;
const SNOW_FLINX_HOP_VY = -320;
const JUNGLE_SLIME_HOP_SPEED = 105;
const JUNGLE_SLIME_HOP_VY = -300;
const DEVOURER_SPEED = 108;
const SPORE_ZOMBIE_SPEED = 62;
const ANGRY_BONES_SPEED = 76;
const FIRE_IMP_FIRE_INTERVAL = 2.6;
const FIRE_IMP_FIREBALL_SPEED = 220;
const FIRE_IMP_FIREBALL_DAMAGE = 22;
const FIRE_IMP_HOVER_SPEED = 92;
const ANTLION_CHARGER_SPEED = 108;
const ICE_ELEMENTAL_SPEED = 74;
const ICE_ELEMENTAL_FIRE_INTERVAL = 2.9;
const ICE_ELEMENTAL_BOLT_SPEED = 240;
const ICE_ELEMENTAL_BOLT_DAMAGE = 20;
const JUNGLE_BAT_SPEED = 96;
const SPIKED_JUNGLE_SLIME_HOP_SPEED = 112;
const SPIKED_JUNGLE_SLIME_HOP_VY = -300;
const CORRUPTOR_SPEED = 84;

// v2.10.0 expanded biome roster
const ANTLION_SWARMER_SPEED = 134;
const ANTLION_SWARMER_DIVE_SPEED = 196;
const TOMB_CRAWLER_SPEED = 122;
const WORLD_FEEDER_SPEED = 152;
const DESERT_SPIRIT_SPEED = 68;
const DESERT_SPIRIT_FIRE_INTERVAL = 2.5;
const DESERT_SPIRIT_FIRE_RANGE = 340;
const DESERT_SPIRIT_BOLT_SPEED = 205;
const DESERT_SPIRIT_BOLT_DAMAGE = 34;
const SPIKED_ICE_SLIME_FIRE_INTERVAL = 2.6;
const SPIKED_ICE_SLIME_FIRE_RANGE = 280;
const SPIKED_ICE_SLIME_SPIKE_SPEED = 230;
const SPIKED_ICE_SLIME_SPIKE_DAMAGE = 18;
const UNDEAD_VIKING_SPEED = 88;
const TORTOISE_PATROL_SPEED = 42;
const TORTOISE_LEAP_INTERVAL = 2.4;
const TORTOISE_LEAP_VY = -340;
const TORTOISE_SLAM_SPEED = 420;
const MOSS_HORNET_SPEED = 104;
const MOSS_HORNET_FIRE_INTERVAL = 1.9;
const MOSS_HORNET_FIRE_RANGE = 340;
const MOSS_HORNET_STINGER_SPEED = 280;
const MOSS_HORNET_STINGER_DAMAGE = 30;
const CURSED_HAMMER_HOVER_SPEED = 86;
const CURSED_HAMMER_HOVER_INTERVAL = 2.0;
const CURSED_HAMMER_DASH_DURATION = 0.42;
const CURSED_HAMMER_DASH_SPEED = 245;
const DARK_CASTER_PACE_SPEED = 30;
const DARK_CASTER_FIRE_INTERVAL = 2.4;
const DARK_CASTER_FIRE_RANGE = 360;
const DARK_CASTER_BOLT_SPEED = 215;
const DARK_CASTER_BOLT_DAMAGE = 22;

// v2.12.0 Ocean biome movement tuning.
const CRAB_SPEED = 136;
const CRAB_WATER_SPEED = 116;
const CRAB_HOP_VY = -235;
const PINK_JELLYFISH_DRIFT_SPEED = 52;
const PINK_JELLYFISH_PULSE_SPEED = 78;
const SHARK_PATROL_SPEED = 148;
const SHARK_DASH_SPEED = 308;
const SEA_SNAIL_SPEED = 26;
const SEA_SNAIL_WATER_SPEED = 34;
const SEA_SNAIL_HOP_VY = -145;

// v2.16.0 Hallow movement and attack tuning.
const PIXIE_SPEED = 138;
const PIXIE_DUST_INTERVAL = 0.2;
const UNICORN_RUN_SPEED = 148;
const UNICORN_CHARGE_SPEED = 300;
const UNICORN_ACCELERATION = 980;
const UNICORN_HOOF_DUST_INTERVAL = 0.11;
const GASTROPOD_FLOAT_SPEED = 72;
const GASTROPOD_HOVER_DISTANCE = 142;
const GASTROPOD_FIRE_INTERVAL = 2.2;
const GASTROPOD_BOLT_SPEED = 235;
const GASTROPOD_BOLT_DAMAGE = 34;
const CHAOS_ELEMENTAL_SPEED = 108;
const CHAOS_ELEMENTAL_TELEPORT_INTERVAL = 3.5;
const RAINBOW_HOOF_COLORS = ['#f472b6', '#facc15', '#22d3ee', '#a855f7'] as const;

// v2.17.0 Jungle Temple guard movement tuning.
const LIHZAHRD_SPEED = 78;
const LIHZAHRD_ENRAGED_SPEED = 156;
const LIHZAHRD_JUMP_VY = -305;
const LIHZAHRD_ENRAGED_JUMP_VY = -335;
const LIHZAHRD_ENRAGED_HOP_INTERVAL = 0.55;
const LIHZAHRD_SPARK_INTERVAL = 0.1;
const FLYING_SNAKE_SPEED = 136;
const FLYING_SNAKE_WAVE_FREQUENCY = 4.8;
const FLYING_SNAKE_WAVE_AMPLITUDE = 32;
const FLYING_SNAKE_VERTICAL_SPEED = 190;
const FLYING_SNAKE_DIVE_INTERVAL = 2.9;
const FLYING_SNAKE_DIVE_DURATION = 0.55;
const FLYING_SNAKE_DIVE_SPEED = 268;

/** Per-enemy timers that cannot live on the shared EnemyEntity contract. */
const mobFireCooldowns = new WeakMap<EnemyEntity, number>();

/** Dust-burst / teleport countdown shared by the newer biome rosters. */
const mobUtilityCooldowns = new WeakMap<EnemyEntity, number>();

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function playerCenter(player: GameState['player']): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function enemyCenter(enemy: EnemyEntity): { x: number; y: number } {
  return {
    x: enemy.x + enemy.width / 2,
    y: enemy.y + enemy.height / 2,
  };
}

function isSolidPixel(world: WorldData, x: number, y: number): boolean {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return true;
  }
  return TILE_DEFS[getTile(world, tx, ty)].solid;
}

/** Returns true once the shared utility countdown elapses, then re-arms it. */
function consumeMobCooldown(
  enemy: EnemyEntity,
  dt: number,
  interval: number,
): boolean {
  const remaining = (mobUtilityCooldowns.get(enemy) ?? interval) - dt;
  if (remaining > 0) {
    mobUtilityCooldowns.set(enemy, remaining);
    return false;
  }
  mobUtilityCooldowns.set(enemy, interval);
  return true;
}

/** Corner + center sampling for teleports into open air. */
function isBodyAreaFree(
  world: WorldData,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  const midX = x + width / 2;
  const midY = y + height / 2;
  return (
    !isSolidPixel(world, x, y) &&
    !isSolidPixel(world, x + width, y) &&
    !isSolidPixel(world, x, y + height) &&
    !isSolidPixel(world, x + width, y + height) &&
    !isSolidPixel(world, midX, midY)
  );
}

/** Water-aware probe used by the v2.12.0 ocean swimmers. */
function isWaterPixel(world: WorldData, x: number, y: number): boolean {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return false;
  }
  return getTile(world, tx, ty) === TileType.WaterTile;
}

/**
 * Free-flight movement for bats, vultures, man-eaters and imps. Solid tiles
 * reflect the matching velocity component with a little energy loss so the mob
 * visibly bounces rather than clipping through cave walls.
 */
function moveFlyingBody(state: GameState, enemy: EnemyEntity, dt: number): void {
  const world = state.world;

  const nextX = enemy.x + enemy.vx * dt;
  const edgeX = enemy.vx > 0 ? nextX + enemy.width : nextX;
  if (isSolidPixel(world, edgeX, enemy.y + enemy.height / 2)) {
    enemy.vx = -enemy.vx * 0.85;
  } else {
    enemy.x = nextX;
  }

  const nextY = enemy.y + enemy.vy * dt;
  const edgeY = enemy.vy > 0 ? nextY + enemy.height : nextY;
  if (isSolidPixel(world, enemy.x + enemy.width / 2, edgeY)) {
    enemy.vy = -enemy.vy * 0.85;
  } else {
    enemy.y = nextY;
  }

  enemy.onGround = false;
}

/** Agile sinusoidal bat flight that swoops at the player and bounces off walls. */
function updateBatAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  speed: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  const targetY =
    playerPos.y - 28 + Math.sin(enemy.aiTimer * 3.4) * 30;
  const dx = playerPos.x - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    const towardX = dx / distance;
    const towardY = dy / distance;
    const wave = Math.sin(enemy.aiTimer * 6.2) * 0.7;
    let targetX = towardX - towardY * wave;
    let targetYAxis = towardY + towardX * wave;
    const targetLength = Math.hypot(targetX, targetYAxis);
    if (targetLength > 1e-6) {
      targetX /= targetLength;
      targetYAxis /= targetLength;
    }
    enemy.vx = targetX * speed;
    enemy.vy = targetYAxis * speed;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }

  moveFlyingBody(state, enemy, dt);
}

/**
 * Desert vultures perch motionless until the player comes within 220px, then
 * launch into a fast swooping aerial chase.
 */
function updateVultureAI(state: GameState, enemy: EnemyEntity, dt: number): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  const distance = Math.hypot(playerPos.x - position.x, playerPos.y - position.y);
  if (distance > VULTURE_AGGRO_RANGE) {
    enemy.vx = 0;
    enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
    moveWithCollision(state.world, enemy, dt);
    return;
  }

  const targetY = playerPos.y - 34 + Math.sin(enemy.aiTimer * 5) * 22;
  const dx = playerPos.x - position.x;
  const dy = targetY - position.y;
  const targetDistance = Math.hypot(dx, dy);
  if (targetDistance > 1e-6) {
    enemy.vx = (dx / targetDistance) * VULTURE_SPEED;
    enemy.vy = (dy / targetDistance) * VULTURE_SPEED;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }
  moveFlyingBody(state, enemy, dt);
}

/** Rhythmic ground hops for snow flinxes and jungle slimes. */
function updateHopperAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  hopSpeed: number,
  hopVy: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;
  enemy.aiTimer -= dt;

  if (enemy.onGround) {
    if (enemy.aiTimer <= 0) {
      enemy.vx = dirX * hopSpeed;
      enemy.vy = hopVy;
      enemy.aiTimer = randomRange(1.0, 1.7);
      enemy.onGround = false;
    } else {
      enemy.vx = 0;
    }
  }

  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  moveWithCollision(state.world, enemy, dt);
}

/** Jungle plant that snaps at the player in sinusoidal lunge bursts. */
function updateManEaterAI(state: GameState, enemy: EnemyEntity, dt: number): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  const pulse = Math.max(0, Math.sin(enemy.aiTimer * 2.4));
  const speed = 46 + pulse * 120;
  const targetY = playerPos.y - 20 + Math.sin(enemy.aiTimer * 6) * 18;
  const dx = playerPos.x - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    enemy.vx = (dx / distance) * speed;
    enemy.vy = (dy / distance) * speed;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }
  moveFlyingBody(state, enemy, dt);
}

/** Swift undulating corruption charger that hops low steps toward the player. */
function updateDevourerAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  speed = DEVOURER_SPEED,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;
  enemy.aiTimer += dt;

  enemy.vx = dirX * speed;
  enemy.facing = dirX;
  if (enemy.onGround && Math.sin(enemy.aiTimer * 8) > 0.75) {
    enemy.vy = -210;
    enemy.onGround = false;
  }

  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    enemy.vy = -250;
    enemy.onGround = false;
  }
}

/** Relentless ground chaser with obstacle jumping (spore zombie / angry bones). */
function updateGroundChaserAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  speed: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;

  enemy.vx = dirX * speed;
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    enemy.vy = -300;
    enemy.onGround = false;
  }
}

/**
 * Fire imp: hovers at range, blinking between shoulders, and lobs a burning
 * fireball at the player every 2.6 seconds.
 */
function updateFireImpAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  const hoverSide = Math.sin(enemy.aiTimer * 0.9) >= 0 ? 1 : -1;
  const targetX = playerPos.x + hoverSide * 110;
  const targetY = playerPos.y - 96 + Math.sin(enemy.aiTimer * 1.6) * 22;
  const dx = targetX - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    enemy.vx = (dx / distance) * FIRE_IMP_HOVER_SPEED;
    enemy.vy = (dy / distance) * FIRE_IMP_HOVER_SPEED;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }
  moveFlyingBody(state, enemy, dt);

  if (enemy.aiTimer >= FIRE_IMP_FIRE_INTERVAL) {
    enemy.aiTimer -= FIRE_IMP_FIRE_INTERVAL;
    const origin = enemyCenter(enemy);
    const aimX = playerPos.x - origin.x;
    const aimY = playerPos.y - origin.y;
    const aimDistance = Math.hypot(aimX, aimY);
    if (aimDistance > 1e-6) {
      state.projectiles.push({
        id: state.nextEntityId,
        x: origin.x,
        y: origin.y,
        vx: (aimX / aimDistance) * FIRE_IMP_FIREBALL_SPEED,
        vy: (aimY / aimDistance) * FIRE_IMP_FIREBALL_SPEED,
        damage: FIRE_IMP_FIREBALL_DAMAGE,
        fromPlayer: false,
        life: 3.0,
        kind: 'fireball',
        color: '#f97316',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(origin.x, origin.y, '#f97316', 7);
  }
}

/** Hovering frost spirit: smooth bat-like chase with a periodic frost bolt. */
function updateIceElementalAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const previousVolley = Math.floor(enemy.aiTimer / ICE_ELEMENTAL_FIRE_INTERVAL);
  const playerPos = playerCenter(state.player);

  updateBatAI(state, enemy, dt, ICE_ELEMENTAL_SPEED);

  const volley = Math.floor(enemy.aiTimer / ICE_ELEMENTAL_FIRE_INTERVAL);
  if (volley > previousVolley) {
    const origin = enemyCenter(enemy);
    const aimX = playerPos.x - origin.x;
    const aimY = playerPos.y - origin.y;
    const aimDistance = Math.hypot(aimX, aimY);
    if (aimDistance > 1e-6) {
      state.projectiles.push({
        id: state.nextEntityId,
        x: origin.x,
        y: origin.y,
        vx: (aimX / aimDistance) * ICE_ELEMENTAL_BOLT_SPEED,
        vy: (aimY / aimDistance) * ICE_ELEMENTAL_BOLT_SPEED,
        damage: ICE_ELEMENTAL_BOLT_DAMAGE,
        fromPlayer: false,
        life: 3.0,
        kind: 'ice_bolt',
        color: '#7dd3fc',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(origin.x, origin.y, '#bae6fd', 6);
  }
}

/**
 * Antlion swarmer: erratic bat-like harassment layered with straight dive
 * bursts so the swarm feels noticeably faster than a plain desert flyer.
 */
function updateAntlionSwarmerAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  updateBatAI(state, enemy, dt, ANTLION_SWARMER_SPEED);

  if (Math.sin(enemy.aiTimer * 4.6) > 0.82) {
    const playerPos = playerCenter(state.player);
    const position = enemyCenter(enemy);
    const dx = playerPos.x - position.x;
    const dy = playerPos.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      enemy.vx = (dx / distance) * ANTLION_SWARMER_DIVE_SPEED;
      enemy.vy = (dy / distance) * ANTLION_SWARMER_DIVE_SPEED;
      enemy.facing = enemy.vx < 0 ? -1 : 1;
      moveFlyingBody(state, enemy, dt);
    }
  }
}

/** Hovering occult phantom that lobs glowing purple shadow bolts at range. */
function updateDesertSpiritAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);

  updateBatAI(state, enemy, dt, DESERT_SPIRIT_SPEED);

  const origin = enemyCenter(enemy);
  const distance = Math.hypot(
    playerPos.x - origin.x,
    playerPos.y - origin.y,
  );
  if (enemy.aiTimer >= DESERT_SPIRIT_FIRE_INTERVAL) {
    enemy.aiTimer -= DESERT_SPIRIT_FIRE_INTERVAL;
    if (distance <= DESERT_SPIRIT_FIRE_RANGE) {
      const aimX = playerPos.x - origin.x;
      const aimY = playerPos.y - origin.y;
      const aimDistance = Math.hypot(aimX, aimY);
      if (aimDistance > 1e-6) {
        state.projectiles.push({
          id: state.nextEntityId,
          x: origin.x,
          y: origin.y,
          vx: (aimX / aimDistance) * DESERT_SPIRIT_BOLT_SPEED,
          vy: (aimY / aimDistance) * DESERT_SPIRIT_BOLT_SPEED,
          damage: DESERT_SPIRIT_BOLT_DAMAGE,
          fromPlayer: false,
          life: 3.2,
          kind: 'fireball',
          color: '#a855f7',
        });
        state.nextEntityId += 1;
      }
      callbacks?.onSpawnParticle?.(origin.x, origin.y, '#a855f7', 7);
    }
  }
}

/** Hopping spiked slime that launches cyan ice spikes at close range. */
function updateSpikedIceSlimeAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  updateHopperAI(
    state,
    enemy,
    dt,
    SPIKED_JUNGLE_SLIME_HOP_SPEED,
    SPIKED_JUNGLE_SLIME_HOP_VY,
  );

  const playerPos = playerCenter(state.player);
  const origin = enemyCenter(enemy);
  const distance = Math.hypot(playerPos.x - origin.x, playerPos.y - origin.y);
  let cooldown =
    mobFireCooldowns.get(enemy) ?? SPIKED_ICE_SLIME_FIRE_INTERVAL;
  cooldown -= dt;

  if (cooldown <= 0 && distance <= SPIKED_ICE_SLIME_FIRE_RANGE) {
    cooldown = SPIKED_ICE_SLIME_FIRE_INTERVAL;
    const aimX = playerPos.x - origin.x;
    const aimY = playerPos.y - origin.y;
    const aimDistance = Math.hypot(aimX, aimY);
    if (aimDistance > 1e-6) {
      state.projectiles.push({
        id: state.nextEntityId,
        x: origin.x,
        y: origin.y,
        vx: (aimX / aimDistance) * SPIKED_ICE_SLIME_SPIKE_SPEED,
        vy: (aimY / aimDistance) * SPIKED_ICE_SLIME_SPIKE_SPEED,
        damage: SPIKED_ICE_SLIME_SPIKE_DAMAGE,
        fromPlayer: false,
        life: 2.6,
        kind: 'ice_bolt',
        color: '#7dd3fc',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(origin.x, origin.y, '#bae6fd', 5);
  }
  mobFireCooldowns.set(enemy, cooldown);
}

/**
 * Iconic tortoise shell slam: patrols the ground, then periodically curls up
 * and launches high at the player before accelerating into a heavy slam.
 */
function updateTortoiseAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  leapSpeed: number,
  slamSpeed: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;

  if (enemy.onGround) {
    enemy.aiTimer += dt;
    if (enemy.aiTimer >= TORTOISE_LEAP_INTERVAL) {
      enemy.aiTimer = 0;
      enemy.vx = dirX * leapSpeed;
      enemy.vy = TORTOISE_LEAP_VY;
      enemy.onGround = false;
    } else {
      enemy.vx = dirX * TORTOISE_PATROL_SPEED;
      enemy.facing = dirX;
    }
  } else {
    enemy.facing = dirX;
    enemy.vx = dirX * leapSpeed;
    enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
    if (enemy.vy > 0) {
      enemy.vy = Math.max(enemy.vy, slamSpeed);
    }
  }

  moveWithCollision(state.world, enemy, dt);
}

/** Agile Hardmode hornet whose emerald stingers track at mid range. */
function updateMossHornetAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);

  updateBatAI(state, enemy, dt, MOSS_HORNET_SPEED);

  const origin = enemyCenter(enemy);
  const distance = Math.hypot(playerPos.x - origin.x, playerPos.y - origin.y);
  if (enemy.aiTimer >= MOSS_HORNET_FIRE_INTERVAL) {
    enemy.aiTimer -= MOSS_HORNET_FIRE_INTERVAL;
    if (distance <= MOSS_HORNET_FIRE_RANGE) {
      const aimX = playerPos.x - origin.x;
      const aimY = playerPos.y - origin.y;
      const aimDistance = Math.hypot(aimX, aimY);
      if (aimDistance > 1e-6) {
        state.projectiles.push({
          id: state.nextEntityId,
          x: origin.x,
          y: origin.y,
          vx: (aimX / aimDistance) * MOSS_HORNET_STINGER_SPEED,
          vy: (aimY / aimDistance) * MOSS_HORNET_STINGER_SPEED,
          damage: MOSS_HORNET_STINGER_DAMAGE,
          fromPlayer: false,
          life: 2.4,
          kind: 'bee_stinger',
          color: '#34d399',
        });
        state.nextEntityId += 1;
      }
      callbacks?.onSpawnParticle?.(origin.x, origin.y, '#a7f3d0', 6);
    }
  }
}

/**
 * Cursed hammer: a spectral weapon that circles the player before snapping
 * into a high-speed straight-line dash trailing violet and green sparks.
 */
function updateCursedHammerAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const cycle = CURSED_HAMMER_HOVER_INTERVAL + CURSED_HAMMER_DASH_DURATION;
  const previousPhase = enemy.aiTimer % cycle;
  enemy.aiTimer += dt;
  const phase = enemy.aiTimer % cycle;

  if (phase < CURSED_HAMMER_HOVER_INTERVAL) {
    const hoverSide = Math.sin(enemy.aiTimer * 1.4);
    const targetX = playerPos.x + hoverSide * 96;
    const targetY = playerPos.y - 74 + Math.cos(enemy.aiTimer * 2.1) * 24;
    const dx = targetX - position.x;
    const dy = targetY - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      enemy.vx = (dx / distance) * CURSED_HAMMER_HOVER_SPEED;
      enemy.vy = (dy / distance) * CURSED_HAMMER_HOVER_SPEED;
    } else {
      enemy.vx = 0;
      enemy.vy = 0;
    }
  } else {
    const dx = playerPos.x - position.x;
    const dy = playerPos.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      enemy.vx = (dx / distance) * CURSED_HAMMER_DASH_SPEED;
      enemy.vy = (dy / distance) * CURSED_HAMMER_DASH_SPEED;
    }
    if (previousPhase < CURSED_HAMMER_HOVER_INTERVAL) {
      callbacks?.onSpawnParticle?.(position.x, position.y, '#a855f7', 8);
      callbacks?.onSpawnParticle?.(position.x, position.y, '#4ade80', 5);
    }
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }

  moveFlyingBody(state, enemy, dt);
}

/** Dungeon skeleton mage: paces slowly and casts blue water bolts. */
function updateDarkCasterAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;
  const distance = Math.hypot(
    playerPos.x - position.x,
    playerPos.y - position.y,
  );
  enemy.aiTimer += dt;

  enemy.vx = distance > 220 ? dirX * DARK_CASTER_PACE_SPEED : 0;
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  moveWithCollision(state.world, enemy, dt);

  if (enemy.aiTimer >= DARK_CASTER_FIRE_INTERVAL) {
    enemy.aiTimer -= DARK_CASTER_FIRE_INTERVAL;
    if (distance <= DARK_CASTER_FIRE_RANGE) {
      const origin = enemyCenter(enemy);
      const aimX = playerPos.x - origin.x;
      const aimY = playerPos.y - origin.y;
      const aimDistance = Math.hypot(aimX, aimY);
      if (aimDistance > 1e-6) {
        state.projectiles.push({
          id: state.nextEntityId,
          x: origin.x,
          y: origin.y,
          vx: (aimX / aimDistance) * DARK_CASTER_BOLT_SPEED,
          vy: (aimY / aimDistance) * DARK_CASTER_BOLT_SPEED,
          damage: DARK_CASTER_BOLT_DAMAGE,
          fromPlayer: false,
          life: 3.0,
          kind: 'ice_bolt',
          color: '#38bdf8',
        });
        state.nextEntityId += 1;
      }
      callbacks?.onSpawnParticle?.(origin.x, origin.y, '#38bdf8', 6);
    }
  }
}

/**
 * v2.12.0 ocean roster AI.
 *
 * Crab: fast sideways scuttle across beach/sand with periodic hops and a
 * collision jump. Pink jellyfish: bell-pulse propulsion that drifts toward the
 * player and sinks back under the sea after breaching the surface. Shark:
 * horizontal deep-water patrol punctuated by high-speed bite lunges. Sea
 * snail: slow, steady bottom crawler that reverses and hops when blocked.
 */
function updateCrabAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const inWater = isWaterPixel(state.world, position.x, position.y);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;

  enemy.aiTimer += dt;
  enemy.vx = dirX * (inWater ? CRAB_WATER_SPEED : CRAB_SPEED);
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);

  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  const blocked = Math.abs(enemy.x - beforeX) < 0.01;
  if (
    enemy.onGround &&
    (blocked || Math.sin(enemy.aiTimer * 7.3) > 0.9)
  ) {
    enemy.vy = CRAB_HOP_VY;
    enemy.onGround = false;
  }
}

function updatePinkJellyfishAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const inWater = isWaterPixel(state.world, position.x, position.y);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;

  enemy.aiTimer += dt;
  enemy.facing = dirX;

  if (inWater) {
    const pulse = Math.max(0, Math.sin(enemy.aiTimer * 2.7));
    const targetY = playerPos.y - 26;
    const verticalDrift = Math.max(
      -48,
      Math.min(48, (targetY - position.y) * 0.5),
    );
    enemy.vx =
      dirX * PINK_JELLYFISH_DRIFT_SPEED * (0.65 + pulse * 0.55);
    enemy.vy =
      verticalDrift + 18 - pulse * PINK_JELLYFISH_PULSE_SPEED;
    enemy.vy = Math.max(-112, Math.min(112, enemy.vy));
  } else {
    // Breached the sea surface: glide down gently instead of falling like a rock.
    enemy.vx = dirX * 26;
    enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * 0.55 * dt);
  }

  moveWithCollision(state.world, enemy, dt);
}

function updateSharkAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const inWater = isWaterPixel(state.world, position.x, position.y);
  enemy.aiTimer += dt;

  if (!inWater) {
    // Keep the shark from beaching itself; bleed momentum and drop back in.
    enemy.vx *= 0.86;
    enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * 0.5 * dt);
    moveFlyingBody(state, enemy, dt);
    return;
  }

  const dx = playerPos.x - position.x;
  const dy = playerPos.y - position.y;

  if (Math.sin(enemy.aiTimer * 1.65) > 0.42) {
    // Underwater bite lunge: snap straight at the player at burst speed.
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      enemy.vx = (dx / distance) * SHARK_DASH_SPEED;
      enemy.vy = (dy / distance) * SHARK_DASH_SPEED;
    }
  } else {
    // Fast horizontal patrol just beneath the waves.
    enemy.vx = (dx < 0 ? -1 : 1) * SHARK_PATROL_SPEED;
    enemy.vy = Math.max(-72, Math.min(72, dy * 0.9));
  }

  // Hug the sea surface: if the tile above the shark is air, steer downward.
  if (!isWaterPixel(state.world, position.x, enemy.y - 2)) {
    enemy.vy = Math.max(enemy.vy, 58);
    enemy.vx *= 0.8;
  }
  enemy.facing = enemy.vx < 0 ? -1 : 1;
  moveFlyingBody(state, enemy, dt);
}

function updateSeaSnailAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const inWater = isWaterPixel(state.world, position.x, position.y);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;
  const speed = inWater ? SEA_SNAIL_WATER_SPEED : SEA_SNAIL_SPEED;

  enemy.aiTimer += dt;
  enemy.vx = dirX * speed;
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);

  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    // Reverse away from the obstruction and give a small hop to get over it.
    enemy.vx = -dirX * speed * 1.4;
    enemy.facing = dirX === 1 ? -1 : 1;
    enemy.vy = SEA_SNAIL_HOP_VY;
    enemy.onGround = false;
    moveWithCollision(state.world, enemy, dt);
  }
}

/**
 * v2.16.0 Hallow roster AI.
 *
 * Pixie: glowing spiral dancer that orbits in toward the player on a wavy
 * approach, shedding golden dust. Unicorn: pure-white charger that accelerates
 * into a full gallop, bursts to high horizontal speed in close range and leaps
 * over obstacles while kicking up rainbow hoof dust. Gastropod: floating
 * crystal snail that keeps its distance and fires pink prismatic bolts.
 * Chaos elemental: ground hunter that blinks to a safe spot beside the player
 * roughly every 3.5 seconds in a burst of pink-violet teleport particles.
 */
function updatePixieAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  // Spiral inward: the orbit radius breathes while the angle winds forward.
  const angle = enemy.aiTimer * 2.15 + enemy.id * 0.7;
  const radius = 58 + Math.sin(enemy.aiTimer * 1.9) * 20;
  const targetX = playerPos.x + Math.cos(angle) * radius;
  const targetY = playerPos.y - 24 + Math.sin(angle * 1.35) * 28;
  const dx = targetX - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    const wave = Math.sin(enemy.aiTimer * 8.4) * 0.36;
    let moveX = dx / distance - (dy / distance) * wave;
    let moveY = dy / distance + (dx / distance) * wave;
    const moveLength = Math.hypot(moveX, moveY);
    if (moveLength > 1e-6) {
      moveX /= moveLength;
      moveY /= moveLength;
    }
    enemy.vx = moveX * PIXIE_SPEED;
    enemy.vy = moveY * PIXIE_SPEED;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }

  moveFlyingBody(state, enemy, dt);

  if (consumeMobCooldown(enemy, dt, PIXIE_DUST_INTERVAL)) {
    callbacks?.onSpawnParticle?.(position.x, position.y + 4, '#fde047', 2);
    callbacks?.onSpawnParticle?.(position.x, position.y + 4, '#f0abfc', 1);
  }
}

function updateUnicornAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;
  const distance = Math.hypot(playerPos.x - position.x, playerPos.y - position.y);
  const targetSpeed =
    distance < 220 ? UNICORN_CHARGE_SPEED : UNICORN_RUN_SPEED;

  enemy.aiTimer += dt;
  const targetVx = dirX * targetSpeed;
  if (enemy.vx < targetVx) {
    enemy.vx = Math.min(targetVx, enemy.vx + UNICORN_ACCELERATION * dt);
  } else if (enemy.vx > targetVx) {
    enemy.vx = Math.max(targetVx, enemy.vx - UNICORN_ACCELERATION * dt);
  }
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);

  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    // Vault over blocks instead of grinding against them at full gallop.
    enemy.vy = -335;
    enemy.onGround = false;
  }

  if (consumeMobCooldown(enemy, dt, UNICORN_HOOF_DUST_INTERVAL)) {
    const color =
      RAINBOW_HOOF_COLORS[
        Math.abs(Math.floor(enemy.aiTimer * 12 + enemy.id)) %
          RAINBOW_HOOF_COLORS.length
      ];
    callbacks?.onSpawnParticle?.(
      position.x - dirX * 7,
      enemy.y + enemy.height - 2,
      color,
      2,
    );
    callbacks?.onSpawnParticle?.(
      position.x + dirX * 5,
      enemy.y + enemy.height - 2,
      '#fdf4ff',
      1,
    );
  }
}

function updateGastropodAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  // Hold a mid-range station, drifting gently up and down.
  const side = position.x < playerPos.x ? -1 : 1;
  const targetX =
    playerPos.x + side * GASTROPOD_HOVER_DISTANCE + Math.sin(enemy.aiTimer * 0.8) * 24;
  const targetY =
    playerPos.y - 66 + Math.sin(enemy.aiTimer * 1.7) * 26;
  const dx = targetX - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    enemy.vx = (dx / distance) * GASTROPOD_FLOAT_SPEED;
    enemy.vy = (dy / distance) * GASTROPOD_FLOAT_SPEED;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }
  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }

  moveFlyingBody(state, enemy, dt);

  if (consumeMobCooldown(enemy, dt, GASTROPOD_FIRE_INTERVAL)) {
    const origin = enemyCenter(enemy);
    const aimX = playerPos.x - origin.x;
    const aimY = playerPos.y - origin.y;
    const aimDistance = Math.hypot(aimX, aimY);
    if (aimDistance > 1e-6) {
      state.projectiles.push({
        id: state.nextEntityId,
        x: origin.x,
        y: origin.y,
        vx: (aimX / aimDistance) * GASTROPOD_BOLT_SPEED,
        vy: (aimY / aimDistance) * GASTROPOD_BOLT_SPEED,
        damage: GASTROPOD_BOLT_DAMAGE,
        fromPlayer: false,
        life: 3.0,
        kind: 'prismatic_bolt',
        color: '#f472b6',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(origin.x, origin.y, '#f472b6', 6);
    callbacks?.onSpawnParticle?.(origin.x, origin.y, '#e9d5ff', 3);
  }
}

function updateChaosElementalAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;

  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  enemy.vx = dirX * CHAOS_ELEMENTAL_SPEED;
  enemy.facing = dirX;
  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    enemy.vy = -290;
    enemy.onGround = false;
  }

  if (!consumeMobCooldown(enemy, dt, CHAOS_ELEMENTAL_TELEPORT_INTERVAL)) {
    return;
  }

  // Blink to the first open-air candidate near the player.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const offsetX = randomRange(-112, 112);
    const offsetY = randomRange(-30, 26);
    const targetX = playerPos.x + offsetX - enemy.width / 2;
    const targetY = playerPos.y + offsetY - enemy.height;
    if (
      !isBodyAreaFree(
        state.world,
        targetX,
        targetY,
        enemy.width,
        enemy.height,
      )
    ) {
      continue;
    }

    callbacks?.onSpawnParticle?.(position.x, position.y, '#e879f9', 9);
    callbacks?.onSpawnParticle?.(position.x, position.y, '#7c3aed', 5);
    enemy.x = targetX;
    enemy.y = targetY;
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.onGround = false;
    callbacks?.onSpawnParticle?.(targetX + enemy.width / 2, targetY + enemy.height / 2, '#f0abfc', 9);
    callbacks?.onSpawnParticle?.(targetX + enemy.width / 2, targetY + enemy.height / 2, '#c084fc', 5);
    break;
  }
}

/**
 * v2.17.0 Jungle Temple guards.
 *
 * Lihzahrd: upright bipedal pursuit that vaults low obstacles. Below half HP it
 * drops onto all fours and charges at double speed, hopping far more often and
 * kicking up amber sparks beneath its body.
 * Flying snake: wave-gliding serpent that weaves toward the player at head
 * height before folding into a violent straight-line dive.
 */
function updateLihzahrdAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;
  const enraged = enemy.maxHp > 0 && enemy.hp / enemy.maxHp < 0.5;
  const speed = enraged ? LIHZAHRD_ENRAGED_SPEED : LIHZAHRD_SPEED;

  enemy.aiTimer += dt;
  enemy.vx = dirX * speed;
  enemy.facing = dirX;
  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);

  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround) {
    // Both stances vault low walls; the enraged quadruped jumps constantly.
    const blocked = Math.abs(enemy.x - beforeX) < 0.01;
    if (
      blocked ||
      (enraged && enemy.aiTimer >= LIHZAHRD_ENRAGED_HOP_INTERVAL)
    ) {
      enemy.vy = enraged ? LIHZAHRD_ENRAGED_JUMP_VY : LIHZAHRD_JUMP_VY;
      enemy.onGround = false;
      enemy.aiTimer = 0;
    }
  }

  if (enraged && consumeMobCooldown(enemy, dt, LIHZAHRD_SPARK_INTERVAL)) {
    // Amber sparks kicked up from beneath the charging body.
    callbacks?.onSpawnParticle?.(
      position.x + randomRange(-9, 9),
      enemy.y + enemy.height - 1,
      '#f59e0b',
      2,
    );
    callbacks?.onSpawnParticle?.(
      position.x + randomRange(-6, 6),
      enemy.y + enemy.height - 2,
      '#fde047',
      1,
    );
  }
}

function updateFlyingSnakeAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  const cycle = FLYING_SNAKE_DIVE_INTERVAL + FLYING_SNAKE_DIVE_DURATION;
  const phase = enemy.aiTimer % cycle;
  if (phase >= FLYING_SNAKE_DIVE_INTERVAL) {
    // Violent dive: snap straight at the player at burst speed.
    const dx = playerPos.x - position.x;
    const dy = playerPos.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      enemy.vx = (dx / distance) * FLYING_SNAKE_DIVE_SPEED;
      enemy.vy = (dy / distance) * FLYING_SNAKE_DIVE_SPEED;
    }
  } else {
    // Serpentine wave glide at head height.
    const dirX: 1 | -1 = playerPos.x < position.x ? -1 : 1;
    const wave = Math.sin(enemy.aiTimer * FLYING_SNAKE_WAVE_FREQUENCY);
    const targetY =
      playerPos.y - 46 + wave * FLYING_SNAKE_WAVE_AMPLITUDE;
    const vertical = Math.max(
      -FLYING_SNAKE_VERTICAL_SPEED,
      Math.min(FLYING_SNAKE_VERTICAL_SPEED, (targetY - position.y) * 2.4),
    );
    enemy.vx = dirX * FLYING_SNAKE_SPEED;
    enemy.vy = vertical;
  }

  if (Math.abs(enemy.vx) > 0.01) {
    enemy.facing = enemy.vx < 0 ? -1 : 1;
  }
  moveFlyingBody(state, enemy, dt);
}

export function isBiomeMobKind(kind: EnemyKind): kind is BiomeMobKind {
  switch (kind) {
    case 'ice_bat':
    case 'snow_flinx':
    case 'vulture':
    case 'jungle_slime':
    case 'man_eater':
    case 'devourer':
    case 'spore_zombie':
    case 'hellbat':
    case 'fire_imp':
    case 'angry_bones':
    case 'antlion_charger':
    case 'dune_splicer':
    case 'ice_elemental':
    case 'jungle_bat':
    case 'spiked_jungle_slime':
    case 'corruptor':
    case 'clinger':
    case 'antlion_swarmer':
    case 'tomb_crawler':
    case 'desert_spirit':
    case 'spiked_ice_slime':
    case 'undead_viking':
    case 'ice_tortoise':
    case 'snatcher':
    case 'moss_hornet':
    case 'giant_tortoise':
    case 'world_feeder':
    case 'cursed_hammer':
    case 'dark_caster':
    case 'crab':
    case 'pink_jellyfish':
    case 'shark':
    case 'sea_snail':
    case 'pixie':
    case 'unicorn':
    case 'gastropod':
    case 'chaos_elemental':
    case 'lihzahrd':
    case 'flying_snake':
      return true;
    default:
      return false;
  }
}

/**
 * Biome-native spawn table. The deterministic roll keeps unit tests stable and
 * preserves the classic forest surface/cavern tables by returning null.
 */
export function pickBiomeMobForLocation(
  state: GameState,
  tx: number,
  ty: number,
  biome: BiomeId,
  underground: boolean,
  roll = Math.random(),
): EnemyKind | null {
  if (isPointInMushroomBiome(state.world, tx, ty)) {
    return roll < 0.72 ? 'spore_zombie' : 'cave_bat';
  }

  if (biome === 'underworld') {
    return roll < 0.58 ? 'hellbat' : 'fire_imp';
  }

  const dungeonWall =
    state.world.walls?.[ty * state.world.width + tx] === WallType.DungeonWall;
  if (biome === 'dungeon' || dungeonWall) {
    return roll < 0.65 ? 'angry_bones' : 'dark_caster';
  }

  if (biome === 'ocean') {
    const inWater =
      getTile(state.world, tx, ty) === TileType.WaterTile ||
      getTile(state.world, tx, ty + 1) === TileType.WaterTile;
    return inWater
      ? roll < 0.34
        ? 'pink_jellyfish'
        : roll < 0.64
          ? 'shark'
          : roll < 0.84
            ? 'sea_snail'
            : 'crab'
      : roll < 0.65
        ? 'crab'
        : roll < 0.85
          ? 'sea_snail'
          : 'pink_jellyfish';
  }

  if (biome === 'jungle_temple') {
    // Temple guards: bulky lihzahrd bruisers backed by aerial flying snakes.
    return roll < 0.6 ? 'lihzahrd' : 'flying_snake';
  }

  if (biome === 'underground_hallow') {
    // Crystal caverns: chaotic blinkers dominate, with floating gastropods and
    // stray pixies drifting down from the surface Hallow.
    return roll < 0.55
      ? 'chaos_elemental'
      : roll < 0.8
        ? 'gastropod'
        : 'pixie';
  }

  if (biome === 'hallow') {
    const isDaytime = state.time.dayTime < 0.6;
    if (isDaytime) {
      return roll < 0.45 ? 'pixie' : roll < 0.85 ? 'unicorn' : 'gastropod';
    }
    // Night shifts the spawn table toward the floating gastropod.
    return roll < 0.45 ? 'pixie' : roll < 0.65 ? 'unicorn' : 'gastropod';
  }

  if (biome === 'underground_desert') {
    if (state.hardmodeUnlocked === true) {
      return roll < 0.24
        ? 'antlion_charger'
        : roll < 0.42
          ? 'antlion_swarmer'
          : roll < 0.6
            ? 'dune_splicer'
            : roll < 0.78
              ? 'tomb_crawler'
              : 'desert_spirit';
    }
    return roll < 0.28
      ? 'antlion_charger'
      : roll < 0.48
        ? 'antlion_swarmer'
        : roll < 0.68
          ? 'dune_splicer'
          : roll < 0.86
            ? 'tomb_crawler'
            : 'antlion';
  }

  if (biome === 'underground_snow') {
    if (state.hardmodeUnlocked === true) {
      return roll < 0.22
        ? 'ice_elemental'
        : roll < 0.42
          ? 'spiked_ice_slime'
          : roll < 0.62
            ? 'undead_viking'
            : roll < 0.82
              ? 'ice_tortoise'
              : 'ice_bat';
    }
    return roll < 0.24
      ? 'ice_elemental'
      : roll < 0.46
        ? 'spiked_ice_slime'
        : roll < 0.68
          ? 'undead_viking'
          : roll < 0.85
            ? 'ice_bat'
            : 'snow_flinx';
  }

  if (biome === 'underground_jungle') {
    if (state.hardmodeUnlocked === true) {
      return roll < 0.2
        ? 'jungle_bat'
        : roll < 0.4
          ? 'moss_hornet'
          : roll < 0.58
            ? 'spiked_jungle_slime'
            : roll < 0.78
              ? 'giant_tortoise'
              : 'man_eater';
    }
    return roll < 0.25
      ? 'jungle_bat'
      : roll < 0.46
        ? 'snatcher'
        : roll < 0.66
          ? 'spiked_jungle_slime'
          : roll < 0.84
            ? 'man_eater'
            : 'hornet';
  }

  if (biome === 'underground_corruption') {
    // Pre-Hardmode safety fallback: the classic eater/devourer roster.
    if (
      state.hardmodeUnlocked !== true &&
      state.world.hardmodeCorruptionUnlocked !== true
    ) {
      return roll < 0.56 ? 'eater' : 'devourer';
    }
    return roll < 0.28
      ? 'corruptor'
      : roll < 0.54
        ? 'world_feeder'
        : roll < 0.78
          ? 'cursed_hammer'
          : 'clinger';
  }

  if (biome === 'snow') {
    if (underground) {
      return roll < 0.6 ? 'ice_bat' : 'snow_flinx';
    }
    return roll < 0.32 ? 'snow_flinx' : roll < 0.68 ? 'ice_slime' : 'ice_bat';
  }

  if (biome === 'desert') {
    if (underground) {
      return roll < 0.55 ? 'antlion' : 'cave_bat';
    }
    return roll < 0.48 ? 'vulture' : 'antlion';
  }

  if (biome === 'jungle') {
    if (underground) {
      return roll < 0.46 ? 'man_eater' : roll < 0.78 ? 'hornet' : 'jungle_slime';
    }
    return roll < 0.42 ? 'jungle_slime' : roll < 0.76 ? 'hornet' : 'man_eater';
  }

  if (biome === 'corruption') {
    return roll < 0.56 ? 'eater' : 'devourer';
  }

  return null;
}

/**
 * Runs biome-native AI. Returns false for every mob that is not part of the
 * biome roster (v1.9.0 core + v2.9.0 underground + v2.10.0 expansion) so
 * CombatSystem can fall through to legacy behaviour.
 */
export function updateBiomeMobAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
  callbacks?: CombatCallbacks,
): boolean {
  const kind = enemy.kind;
  if (!isBiomeMobKind(kind)) {
    return false;
  }

  switch (kind) {
    case 'ice_bat':
      updateBatAI(state, enemy, dt, ICE_BAT_SPEED);
      return true;
    case 'hellbat':
      updateBatAI(state, enemy, dt, HELLBAT_SPEED);
      return true;
    case 'vulture':
      updateVultureAI(state, enemy, dt);
      return true;
    case 'snow_flinx':
      updateHopperAI(
        state,
        enemy,
        dt,
        SNOW_FLINX_HOP_SPEED,
        SNOW_FLINX_HOP_VY,
      );
      return true;
    case 'jungle_slime':
      updateHopperAI(
        state,
        enemy,
        dt,
        JUNGLE_SLIME_HOP_SPEED,
        JUNGLE_SLIME_HOP_VY,
      );
      return true;
    case 'man_eater':
      updateManEaterAI(state, enemy, dt);
      return true;
    case 'devourer':
      updateDevourerAI(state, enemy, dt);
      return true;
    case 'spore_zombie':
      updateGroundChaserAI(state, enemy, dt, SPORE_ZOMBIE_SPEED);
      return true;
    case 'angry_bones':
      updateGroundChaserAI(state, enemy, dt, ANGRY_BONES_SPEED);
      return true;
    case 'fire_imp':
      updateFireImpAI(state, enemy, dt, callbacks);
      return true;
    case 'antlion_charger':
      updateGroundChaserAI(state, enemy, dt, ANTLION_CHARGER_SPEED);
      return true;
    case 'dune_splicer':
      updateDevourerAI(state, enemy, dt);
      return true;
    case 'ice_elemental':
      updateIceElementalAI(state, enemy, dt, callbacks);
      return true;
    case 'jungle_bat':
      updateBatAI(state, enemy, dt, JUNGLE_BAT_SPEED);
      return true;
    case 'spiked_jungle_slime':
      updateHopperAI(
        state,
        enemy,
        dt,
        SPIKED_JUNGLE_SLIME_HOP_SPEED,
        SPIKED_JUNGLE_SLIME_HOP_VY,
      );
      return true;
    case 'corruptor':
      updateBatAI(state, enemy, dt, CORRUPTOR_SPEED);
      return true;
    case 'clinger':
      updateManEaterAI(state, enemy, dt);
      return true;
    case 'antlion_swarmer':
      updateAntlionSwarmerAI(state, enemy, dt);
      return true;
    case 'tomb_crawler':
      updateDevourerAI(state, enemy, dt, TOMB_CRAWLER_SPEED);
      return true;
    case 'desert_spirit':
      updateDesertSpiritAI(state, enemy, dt, callbacks);
      return true;
    case 'spiked_ice_slime':
      updateSpikedIceSlimeAI(state, enemy, dt, callbacks);
      return true;
    case 'undead_viking':
      updateGroundChaserAI(state, enemy, dt, UNDEAD_VIKING_SPEED);
      return true;
    case 'ice_tortoise':
      updateTortoiseAI(state, enemy, dt, 150, TORTOISE_SLAM_SPEED);
      return true;
    case 'snatcher':
      updateManEaterAI(state, enemy, dt);
      return true;
    case 'moss_hornet':
      updateMossHornetAI(state, enemy, dt, callbacks);
      return true;
    case 'giant_tortoise':
      updateTortoiseAI(state, enemy, dt, 185, TORTOISE_SLAM_SPEED + 40);
      return true;
    case 'world_feeder':
      updateDevourerAI(state, enemy, dt, WORLD_FEEDER_SPEED);
      return true;
    case 'cursed_hammer':
      updateCursedHammerAI(state, enemy, dt, callbacks);
      return true;
    case 'dark_caster':
      updateDarkCasterAI(state, enemy, dt, callbacks);
      return true;
    case 'crab':
      updateCrabAI(state, enemy, dt);
      return true;
    case 'pink_jellyfish':
      updatePinkJellyfishAI(state, enemy, dt);
      return true;
    case 'shark':
      updateSharkAI(state, enemy, dt);
      return true;
    case 'sea_snail':
      updateSeaSnailAI(state, enemy, dt);
      return true;
    case 'pixie':
      updatePixieAI(state, enemy, dt, callbacks);
      return true;
    case 'unicorn':
      updateUnicornAI(state, enemy, dt, callbacks);
      return true;
    case 'gastropod':
      updateGastropodAI(state, enemy, dt, callbacks);
      return true;
    case 'chaos_elemental':
      updateChaosElementalAI(state, enemy, dt, callbacks);
      return true;
    case 'lihzahrd':
      updateLihzahrdAI(state, enemy, dt, callbacks);
      return true;
    case 'flying_snake':
      updateFlyingSnakeAI(state, enemy, dt);
      return true;
  }
}

function spawnFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onFloatingText) {
    callbacks.onFloatingText(x, y, text, color);
    return;
  }
  state.floatingTexts.push({
    x,
    y,
    vy: -28,
    text,
    color,
    life: 1.2,
    maxLife: 1.2,
  });
}

function spawnBiomeDrop(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  spawnFloatingText(
    state,
    x,
    y - 10,
    `+${ITEMS[itemId].name} ×${count}`,
    ITEMS[itemId].color,
    callbacks,
  );

  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: randomRange(-50, 50),
    vy: randomRange(-130, -70),
    itemId,
    count,
    pickupDelay: 0.35,
    life: 120,
  });
  state.nextEntityId += 1;
  if (state.drops.length > 220) {
    state.drops.splice(0, state.drops.length - 220);
  }
}

function grantCoins(
  state: GameState,
  min: number,
  max: number,
  x: number,
  y: number,
  callbacks?: CombatCallbacks,
): void {
  const coins = randomInt(min, max);
  state.player.coins = (state.player.coins ?? 0) + coins;
  spawnFloatingText(state, x, y - 18, `+${coins}金`, '#facc15', callbacks);
}

/** Grants biome coins and themed block/ore drops for a slain biome mob. */
export function dropBiomeMobLoot(
  state: GameState,
  enemy: EnemyEntity,
  callbacks?: CombatCallbacks,
): boolean {
  const kind = enemy.kind;
  if (!isBiomeMobKind(kind)) {
    return false;
  }

  let soulOfNightDropped = false;
  const center = enemyCenter(enemy);
  const stats = BIOME_MOB_STATS[kind];
  grantCoins(state, stats.coins[0], stats.coins[1], center.x, center.y, callbacks);

  switch (kind) {
    case 'ice_bat':
      spawnBiomeDrop(state, center.x, center.y, 'ice_block', randomInt(2, 4), callbacks);
      break;
    case 'snow_flinx':
      spawnBiomeDrop(state, center.x, center.y, 'snow_block', randomInt(2, 4), callbacks);
      break;
    case 'vulture':
      spawnBiomeDrop(state, center.x, center.y, 'sand_block', randomInt(2, 4), callbacks);
      break;
    case 'jungle_slime':
      spawnBiomeDrop(state, center.x, center.y, 'gel', randomInt(2, 3), callbacks);
      if (Math.random() < 0.45) {
        spawnBiomeDrop(state, center.x, center.y, 'mud_block', 2, callbacks);
      }
      break;
    case 'man_eater':
      spawnBiomeDrop(state, center.x, center.y, 'mud_block', randomInt(2, 3), callbacks);
      if (Math.random() < 0.35) {
        spawnBiomeDrop(state, center.x, center.y, 'gel', 2, callbacks);
      }
      break;
    case 'devourer':
      spawnBiomeDrop(state, center.x, center.y, 'ebonstone', randomInt(2, 3), callbacks);
      if (Math.random() < 0.35) {
        spawnBiomeDrop(state, center.x, center.y, 'demonite_ore', 2, callbacks);
      }
      break;
    case 'spore_zombie':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'glowing_mushroom',
        randomInt(2, 4),
        callbacks,
      );
      break;
    case 'hellbat':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'obsidian_brick',
        randomInt(1, 2),
        callbacks,
      );
      if (Math.random() < 0.35) {
        spawnBiomeDrop(state, center.x, center.y, 'hellstone', 2, callbacks);
      }
      break;
    case 'fire_imp':
      spawnBiomeDrop(state, center.x, center.y, 'hellstone', randomInt(2, 3), callbacks);
      if (Math.random() < 0.3) {
        spawnBiomeDrop(state, center.x, center.y, 'healing_potion', 1, callbacks);
      }
      break;
    case 'angry_bones':
      spawnBiomeDrop(state, center.x, center.y, 'bone', randomInt(2, 4), callbacks);
      break;
    case 'antlion_charger':
    case 'dune_splicer':
      if (Math.random() < 0.6) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'hardened_sandstone',
          randomInt(2, 4),
          callbacks,
        );
      } else {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'sandstone_block',
          randomInt(2, 4),
          callbacks,
        );
      }
      break;
    case 'ice_elemental':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'frozen_ice_brick',
        randomInt(2, 3),
        callbacks,
      );
      if (Math.random() < 0.3) {
        spawnBiomeDrop(state, center.x, center.y, 'frost_core', 1, callbacks);
      }
      break;
    case 'jungle_bat':
    case 'spiked_jungle_slime':
      if (Math.random() < 0.6) {
        spawnBiomeDrop(state, center.x, center.y, 'hive_block', randomInt(1, 2), callbacks);
      } else {
        spawnBiomeDrop(state, center.x, center.y, 'mud_block', randomInt(1, 3), callbacks);
      }
      break;
    case 'corruptor':
    case 'clinger': {
      spawnBiomeDrop(state, center.x, center.y, 'cursed_flame', randomInt(1, 2), callbacks);
      const soulRoll = Math.random();
      if (soulRoll < 0.65 || Math.random() < 0.55) {
        spawnBiomeDrop(state, center.x, center.y, 'soul_of_night', 1, callbacks);
        soulOfNightDropped = true;
      }
      break;
    }
    case 'antlion_swarmer':
    case 'tomb_crawler':
      if (Math.random() < 0.6) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'hardened_sandstone',
          randomInt(1, 3),
          callbacks,
        );
      } else {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'sandstone_block',
          randomInt(1, 3),
          callbacks,
        );
      }
      break;
    case 'desert_spirit':
      if (Math.random() < 0.65) {
        spawnBiomeDrop(state, center.x, center.y, 'soul_of_night', 1, callbacks);
        soulOfNightDropped = true;
      }
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'hardened_sandstone',
        randomInt(2, 3),
        callbacks,
      );
      break;
    case 'spiked_ice_slime':
    case 'undead_viking':
      if (Math.random() < 0.6) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'frozen_ice_brick',
          randomInt(1, 3),
          callbacks,
        );
      } else {
        spawnBiomeDrop(state, center.x, center.y, 'ice_block', randomInt(1, 3), callbacks);
      }
      break;
    case 'ice_tortoise':
      if (Math.random() < 0.55) {
        spawnBiomeDrop(state, center.x, center.y, 'frost_core', 1, callbacks);
      }
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'frozen_ice_brick',
        randomInt(2, 4),
        callbacks,
      );
      break;
    case 'snatcher':
    case 'moss_hornet':
    case 'giant_tortoise':
      if (Math.random() < 0.6) {
        spawnBiomeDrop(state, center.x, center.y, 'hive_block', randomInt(1, 3), callbacks);
      } else {
        spawnBiomeDrop(state, center.x, center.y, 'mud_block', randomInt(1, 3), callbacks);
      }
      if (kind === 'giant_tortoise' && Math.random() < 0.3) {
        spawnBiomeDrop(state, center.x, center.y, 'healing_potion', 1, callbacks);
      }
      break;
    case 'world_feeder':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'cursed_flame',
        randomInt(1, 3),
        callbacks,
      );
      if (Math.random() < 0.65) {
        spawnBiomeDrop(state, center.x, center.y, 'soul_of_night', 1, callbacks);
        soulOfNightDropped = true;
      }
      break;
    case 'cursed_hammer':
      if (Math.random() < 0.7) {
        spawnBiomeDrop(state, center.x, center.y, 'soul_of_night', 1, callbacks);
        soulOfNightDropped = true;
      }
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'cursed_ebonstone',
        randomInt(1, 2),
        callbacks,
      );
      break;
    case 'dark_caster':
      spawnBiomeDrop(state, center.x, center.y, 'bone', randomInt(2, 4), callbacks);
      break;
    case 'shark':
      if (Math.random() < 0.7) {
        spawnBiomeDrop(state, center.x, center.y, 'shark_fin', 1, callbacks);
      }
      break;
    case 'crab':
      if (Math.random() < 0.35) {
        spawnBiomeDrop(state, center.x, center.y, 'seashell', 1, callbacks);
      }
      break;
    case 'sea_snail':
      if (Math.random() < 0.4) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          Math.random() < 0.5 ? 'seashell' : 'coral',
          1,
          callbacks,
        );
      }
      break;
    case 'pink_jellyfish':
      if (Math.random() < 0.3) {
        spawnBiomeDrop(state, center.x, center.y, 'coral', 1, callbacks);
      }
      break;
    case 'pixie':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'pixie_dust',
        randomInt(1, 3),
        callbacks,
      );
      if (Math.random() < 0.25) {
        spawnBiomeDrop(state, center.x, center.y, 'crystal_shard', 1, callbacks);
      }
      break;
    case 'unicorn':
      spawnBiomeDrop(state, center.x, center.y, 'unicorn_horn', 1, callbacks);
      if (Math.random() < 0.4) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'pixie_dust',
          randomInt(1, 2),
          callbacks,
        );
      }
      break;
    case 'gastropod':
      spawnBiomeDrop(state, center.x, center.y, 'gel', randomInt(2, 4), callbacks);
      if (Math.random() < 0.5) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'pixie_dust',
          randomInt(1, 2),
          callbacks,
        );
      }
      break;
    case 'chaos_elemental':
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'soul_of_light',
        randomInt(1, 2),
        callbacks,
      );
      if (Math.random() < 0.5) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'crystal_shard',
          randomInt(1, 2),
          callbacks,
        );
      }
      break;
    case 'lihzahrd':
      if (Math.random() < 0.45) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'lihzahrd_power_cell',
          1,
          callbacks,
        );
      }
      spawnBiomeDrop(
        state,
        center.x,
        center.y,
        'lihzahrd_brick',
        randomInt(2, 4),
        callbacks,
      );
      break;
    case 'flying_snake':
      if (Math.random() < 0.35) {
        spawnBiomeDrop(
          state,
          center.x,
          center.y,
          'lihzahrd_power_cell',
          1,
          callbacks,
        );
      }
      if (Math.random() < 0.5) {
        spawnBiomeDrop(state, center.x, center.y, 'healing_potion', 1, callbacks);
      }
      break;
  }

  return soulOfNightDropped;
}
