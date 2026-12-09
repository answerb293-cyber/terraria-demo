import {
  GRAVITY,
  ITEMS,
  MAX_FALL_SPEED,
  PLAYER_BASE_MAX_MANA,
  TILE_SIZE,
} from '../constants';
import { moveWithCollision } from '../physics/Collision';
import { TileType } from '../types';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  ItemId,
  Particle,
  PlayerState,
  ProjectileEntity,
  WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import { hasAccessory } from './InventorySystem';
import type { CombatCallbacks } from './CombatSystem';

type CavernEnemyKind = 'cave_bat' | 'skeleton' | 'undead_miner';

interface CavernEnemyStats {
  hp: number;
  damage: number;
  width: number;
  height: number;
}

const CAVERN_ENEMY_STATS: Record<CavernEnemyKind, CavernEnemyStats> = {
  cave_bat: { hp: 28, damage: 11, width: 16, height: 12 },
  skeleton: { hp: 62, damage: 16, width: 14, height: 28 },
  undead_miner: { hp: 78, damage: 19, width: 14, height: 28 },
};

const CAVE_BAT_SPEED = 138;
const SKELETON_SPEED = 74;
const UNDEAD_MINER_SPEED = 104;
const GEM_STAFF_MANA_COST = 9;

interface GemBoltProjectile extends ProjectileEntity {
  pierce: number;
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function enemyCenter(enemy: EnemyEntity): { x: number; y: number } {
  return {
    x: enemy.x + enemy.width / 2,
    y: enemy.y + enemy.height / 2,
  };
}

function playerCenter(player: PlayerState): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onSpawnParticle) {
    callbacks.onSpawnParticle(x, y, color, count);
    return;
  }

  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = randomRange(28, 120);
    const life = randomRange(0.35, 0.85);
    const particle: Particle = {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      color,
      size: randomRange(1, 3),
      life,
      maxLife: life,
      gravity: 220,
    };
    state.particles.push(particle);
  }
  if (state.particles.length > 700) {
    state.particles.splice(0, state.particles.length - 700);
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

function spawnCavernDrop(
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
): number {
  const coins = randomInt(min, max);
  state.player.coins = (state.player.coins ?? 0) + coins;
  spawnFloatingText(state, x, y - 18, `+${coins}金`, '#facc15', callbacks);
  return coins;
}

function rollCavePotSupply(): { itemId: ItemId; count: number } {
  const roll = Math.random();
  if (roll < 0.12) {
    return { itemId: 'spelunker_potion', count: 1 };
  }
  if (roll < 0.37) {
    return { itemId: 'torch', count: randomInt(3, 6) };
  }
  if (roll < 0.62) {
    return { itemId: 'arrow', count: randomInt(6, 10) };
  }
  if (roll < 0.87) {
    return { itemId: 'healing_potion', count: 1 };
  }
  return { itemId: 'bomb', count: randomInt(1, 2) };
}

/**
 * Smashes the cave pot at (tx, ty), releasing coins and 1-2 surprise cavern
 * supplies. Non-pot tiles are ignored so this is safe to call from swing code.
 */
export function breakCavePot(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: CombatCallbacks,
): void {
  if (getTile(state.world, tx, ty) !== TileType.CavePot) {
    return;
  }

  setTile(state.world, tx, ty, TileType.Air);
  const x = tx * TILE_SIZE + TILE_SIZE / 2;
  const y = ty * TILE_SIZE + TILE_SIZE / 2;
  spawnParticles(state, x, y, '#b45309', 7, callbacks);
  spawnParticles(state, x, y, '#d97706', 5, callbacks);
  grantCoins(state, 8, 18, x, y, callbacks);

  const dropCount = Math.random() < 0.5 ? 1 : 2;
  for (let index = 0; index < dropCount; index += 1) {
    const supply = rollCavePotSupply();
    spawnCavernDrop(state, x, y, supply.itemId, supply.count, callbacks);
  }
}

/** Drinks a Spelunker Potion, lighting up nearby ore and cavern treasure. */
export function consumeSpelunkerPotion(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  state.player.spelunkerTimer = 45;
  const center = playerCenter(state.player);
  spawnParticles(state, center.x, center.y, '#fde047', 14, callbacks);
  spawnFloatingText(state, center.x, state.player.y - 8, '洞穴探险！45s', '#fde047', callbacks);
  return true;
}

/** Ticks the Spelunker buff down smoothly, clamped at zero. */
export function updateSpelunkerBuff(player: PlayerState, dt: number): void {
  const remaining = player.spelunkerTimer ?? 0;
  if (remaining > 0) {
    player.spelunkerTimer = Math.max(0, remaining - dt);
  }
}

/** Cobwebs slow the player unless the Silk Cloak accessory is equipped. */
export function isPlayerInCobweb(world: WorldData, player: PlayerState): boolean {
  if (hasAccessory(player, 'silk_cloak')) {
    return false;
  }

  const minTx = Math.floor(player.x / TILE_SIZE);
  const maxTx = Math.floor((player.x + player.width) / TILE_SIZE);
  const minTy = Math.floor(player.y / TILE_SIZE);
  const maxTy = Math.floor((player.y + player.height) / TILE_SIZE);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) === TileType.Cobweb) {
        return true;
      }
    }
  }
  return false;
}

export function isCavernEnemyKind(kind: EnemyKind): boolean {
  return kind === 'cave_bat' || kind === 'skeleton' || kind === 'undead_miner';
}

export function createCavernEnemy(
  id: number,
  kind: CavernEnemyKind,
  x: number,
  y: number,
): EnemyEntity {
  const stats = CAVERN_ENEMY_STATS[kind];
  return {
    id,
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
    aiTimer: randomRange(0.5, 1.3),
    invulnTimer: 0,
  };
}

/**
 * Picks a cavern enemy for the given depth. Deep caverns trade some of the
 * bat population for the far more dangerous undead miners.
 */
export function trySpawnCavernEnemy(
  state: GameState,
  spawnX: number,
  spawnY: number,
  isDeepCavern: boolean,
): EnemyEntity | null {
  const roll = Math.random();
  const batChance = isDeepCavern ? 0.4 : 0.48;
  const skeletonChance = 0.36;
  const kind: CavernEnemyKind =
    roll < batChance
      ? 'cave_bat'
      : roll < batChance + skeletonChance
        ? 'skeleton'
        : 'undead_miner';
  return createCavernEnemy(state.nextEntityId, kind, spawnX, spawnY);
}

function updateCaveBatAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const center = playerCenter(state.player);
  const position = enemyCenter(enemy);
  enemy.aiTimer += dt;

  // Bats swoop toward the player with a lazy sine-wave bob.
  const targetY = center.y - 42 + Math.sin(enemy.aiTimer * 4.2) * 28;
  const dx = center.x - position.x;
  const dy = targetY - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6) {
    enemy.vx = (dx / distance) * CAVE_BAT_SPEED;
    enemy.vy = (dy / distance) * CAVE_BAT_SPEED;
  } else {
    enemy.vx = 0;
    enemy.vy = 0;
  }

  enemy.x += enemy.vx * dt;
  enemy.y += enemy.vy * dt;
  enemy.onGround = false;
  if (Math.random() < dt * 4) {
    spawnParticles(state, position.x, position.y, '#94a3b8', 1);
  }
}

function updateSkeletonAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const center = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = center.x < position.x ? -1 : 1;
  enemy.aiTimer -= dt;

  enemy.vx = dirX * SKELETON_SPEED;
  if (enemy.onGround && enemy.aiTimer <= 0) {
    enemy.vy = -300;
    enemy.aiTimer = randomRange(1.1, 2.0);
    enemy.onGround = false;
  }

  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (
    enemy.onGround &&
    Math.abs(enemy.x - beforeX) < 0.01 &&
    enemy.aiTimer > 0.1
  ) {
    // Patrolling skeletons hop over any wall that blocks their beat.
    enemy.vy = -300;
    enemy.onGround = false;
  }
}

function updateUndeadMinerAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): void {
  const center = playerCenter(state.player);
  const position = enemyCenter(enemy);
  const dirX = center.x < position.x ? -1 : 1;
  enemy.aiTimer -= dt;

  enemy.vx = dirX * UNDEAD_MINER_SPEED;
  if (enemy.onGround && enemy.aiTimer <= 0) {
    // The miner throws itself at the player with relentless, lamp-lit leaps.
    enemy.vx = dirX * 152;
    enemy.vy = -360;
    enemy.aiTimer = randomRange(0.7, 1.2);
    enemy.onGround = false;
  }

  enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
  const beforeX = enemy.x;
  moveWithCollision(state.world, enemy, dt);
  if (enemy.onGround && Math.abs(enemy.x - beforeX) < 0.01) {
    enemy.vy = -360;
    enemy.onGround = false;
  }
  if (Math.random() < dt * 2.4) {
    spawnParticles(state, position.x, position.y - enemy.height / 2, '#fbbf24', 1);
  }
}

/**
 * Runs cavern enemy AI. Returns true when the enemy is a cavern dweller so the
 * CombatSystem can skip its surface enemy branches.
 */
export function updateCavernEnemyAI(
  state: GameState,
  enemy: EnemyEntity,
  dt: number,
): boolean {
  switch (enemy.kind) {
    case 'cave_bat':
      updateCaveBatAI(state, enemy, dt);
      return true;
    case 'skeleton':
      updateSkeletonAI(state, enemy, dt);
      return true;
    case 'undead_miner':
      updateUndeadMinerAI(state, enemy, dt);
      return true;
    default:
      return false;
  }
}

/** Drops cavern-specific loot, including the rare Mining Helmet. */
export function dropCavernEnemyLoot(
  state: GameState,
  enemy: EnemyEntity,
  callbacks?: CombatCallbacks,
): void {
  if (!isCavernEnemyKind(enemy.kind)) {
    return;
  }

  const center = enemyCenter(enemy);
  if (enemy.kind === 'cave_bat') {
    grantCoins(state, 2, 5, center.x, center.y, callbacks);
    if (Math.random() < 0.25) {
      const itemId: ItemId =
        Math.random() < 0.5 ? 'glowing_mushroom' : 'cobweb';
      spawnCavernDrop(state, center.x, center.y, itemId, 1, callbacks);
    }
    return;
  }

  if (enemy.kind === 'skeleton') {
    grantCoins(state, 6, 12, center.x, center.y, callbacks);
    spawnCavernDrop(state, center.x, center.y, 'bone', randomInt(1, 2), callbacks);
    if (Math.random() < 0.18) {
      spawnCavernDrop(state, center.x, center.y, 'gold_ore', 2, callbacks);
    }
    if (Math.random() < 0.08) {
      spawnCavernDrop(state, center.x, center.y, 'mining_helmet', 1, callbacks);
    }
    return;
  }

  grantCoins(state, 12, 22, center.x, center.y, callbacks);
  spawnCavernDrop(state, center.x, center.y, 'bomb', randomInt(1, 2), callbacks);
  spawnCavernDrop(state, center.x, center.y, 'gold_ore', randomInt(2, 4), callbacks);
  if (Math.random() < 0.28) {
    spawnCavernDrop(state, center.x, center.y, 'mining_helmet', 1, callbacks);
  }
}

/** Casts the Gem Staff's luminous, piercing crystal bolt. */
export function fireGemStaff(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead) {
    return false;
  }

  const mana = player.mana ?? PLAYER_BASE_MAX_MANA;
  if (mana < GEM_STAFF_MANA_COST) {
    callbacks?.onStatusMessage?.('魔力不足！');
    return false;
  }

  const center = playerCenter(player);
  let dx = targetWorldX - center.x;
  let dy = targetWorldY - center.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy);
  if (distance > 1e-6 && Math.abs(dx) > 0.01) {
    player.facing = dx < 0 ? -1 : 1;
  }

  player.mana = mana - GEM_STAFF_MANA_COST;
  player.swingDuration = 0.34;
  player.swingTimer = 0.34;
  player.useCooldown = 0.34;
  player.swingAngle = Math.atan2(dy, dx);

  const projectile: GemBoltProjectile = {
    id: state.nextEntityId,
    x: center.x + player.facing * 14,
    y: center.y - 2,
    vx: (dx / distance) * 440,
    vy: (dy / distance) * 440,
    damage: 23,
    fromPlayer: true,
    life: 1.5,
    kind: 'gem_bolt',
    color: '#38bdf8',
    pierce: 2,
  };
  state.nextEntityId += 1;
  state.projectiles.push(projectile);

  spawnParticles(state, projectile.x, projectile.y, '#38bdf8', 10, callbacks);
  spawnParticles(state, projectile.x, projectile.y, '#e0f2fe', 6, callbacks);
  callbacks?.onBow?.();
  return true;
}
