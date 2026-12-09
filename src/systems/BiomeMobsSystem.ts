import { GRAVITY, ITEMS, MAX_FALL_SPEED, TILE_DEFS, TILE_SIZE } from '../constants';
import { moveWithCollision } from '../physics/Collision';
import { WallType } from '../types';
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
  | 'angry_bones';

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
function updateDevourerAI(state: GameState, enemy: EnemyEntity, dt: number): void {
  const playerPos = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = playerPos.x < position.x ? -1 : 1;
  enemy.aiTimer += dt;

  enemy.vx = dirX * DEVOURER_SPEED;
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
    return 'angry_bones';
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
 * v1.9.0 biome roster so CombatSystem can fall through to legacy behaviour.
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
): void {
  const kind = enemy.kind;
  if (!isBiomeMobKind(kind)) {
    return;
  }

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
  }
}
