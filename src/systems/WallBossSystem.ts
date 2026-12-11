import { TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import { TileType, type GameState, type ItemId, type WallOfFleshState } from '../types';
import { blessWorldWithHardmodeOres, getTile } from '../world/WorldGen';
import { unlockHardmodeUndergroundCorruption } from '../world/UndergroundBiomesGen';
import { unlockHardmodeHallow } from '../world/HallowGen';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer, type CombatCallbacks } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { hasFireBlockImmunity } from './LoadoutAndClassSystem';

const WALL_NAME = '血肉之墙';
const WALL_HP = 1400;
const WALL_DAMAGE = 26;
const WALL_BASE_SPEED = 82;
const WALL_ENRAGE_SPEED_BONUS = 44;
const WALL_HITBOX_HALF_WIDTH = 36;
const WALL_LASER_DAMAGE = 20;
const WALL_LASER_SPEED = 320;
const WALL_LASER_LIFE = 3.5;
const WALL_LASER_OFFSET = 24;
const WALL_LASER_SIDE_OFFSET = 46;
const LAVA_DAMAGE = 16;

/** v2.20.0: each Wall of Flesh kill rotates through the four class emblems. */
const WALL_EMBLEM_DROPS: readonly ItemId[] = [
  'warrior_emblem',
  'ranger_emblem',
  'sorcerer_emblem',
  'summoner_emblem',
];

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function spawnLoot(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks?: BossCallbacks,
): void {
  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: itemId === 'healing_potion' ? -45 : 45,
    vy: -95,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
  if (state.drops.length > 220) {
    state.drops.splice(0, state.drops.length - 220);
  }
}

export function createInitialWallBoss(): WallOfFleshState {
  return {
    active: false,
    name: WALL_NAME,
    x: 0,
    direction: 1,
    speed: WALL_BASE_SPEED,
    topY: 0,
    bottomY: 0,
    hp: WALL_HP,
    maxHp: WALL_HP,
    damage: WALL_DAMAGE,
    laserTimer: 0,
    invulnTimer: 0,
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonWallBoss(
  state: GameState,
  callbacks?: BossCallbacks,
  consumeItem = true,
): boolean {
  if (!state.wallBoss) {
    state.wallBoss = createInitialWallBoss();
  }
  const wall = state.wallBoss;

  if (wall.active) {
    callbacks?.onStatusMessage?.('血肉之墙正在逼近！');
    return false;
  }

  const underworldStartY = state.world.underworldStartY ?? UNDERWORLD_START_Y;
  const playerTy = Math.floor(
    (state.player.y + state.player.height / 2) / TILE_SIZE,
  );
  if (playerTy < underworldStartY - 6) {
    callbacks?.onStatusMessage?.('必须在最底层的地狱才能召唤血肉之墙！');
    return false;
  }

  if (consumeItem !== false && !removeItem(state.player, 'voodoo_doll', 1)) {
    callbacks?.onStatusMessage?.('向导巫毒娃娃不足，无法召唤血肉之墙');
    return false;
  }

  const worldPixelWidth = state.world.width * TILE_SIZE;
  const direction: 1 | -1 =
    state.player.x < worldPixelWidth / 2 ? 1 : -1;
  const startX =
    direction === 1
      ? Math.max(48, state.player.x - 300)
      : Math.min(worldPixelWidth - 48, state.player.x + 300);

  wall.active = true;
  wall.name = WALL_NAME;
  wall.x = startX;
  wall.direction = direction;
  wall.hp = WALL_HP;
  wall.maxHp = WALL_HP;
  wall.damage = WALL_DAMAGE;
  wall.speed = WALL_BASE_SPEED;
  wall.topY = underworldStartY * TILE_SIZE;
  wall.bottomY = state.world.height * TILE_SIZE;
  wall.laserTimer = 1.6;
  wall.invulnTimer = 0;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.8, 10);
  callbacks?.onStatusMessage?.('血肉之墙苏醒了！快沿着地狱边退边打！');
  return true;
}

export function damageWallBoss(
  state: GameState,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const wall = state.wallBoss;
  if (!wall?.active || wall.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  wall.hp -= applied;
  wall.invulnTimer = 0.1;
  wall.speed =
    WALL_BASE_SPEED +
    (1 - Math.max(0, wall.hp) / wall.maxHp) * WALL_ENRAGE_SPEED_BONUS;

  const midY = (wall.topY + wall.bottomY) / 2;
  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(wall.x, midY, '#ef4444', 10);
  callbacks?.onFloatingText?.(wall.x, midY - 24, `-${applied}`, '#fde047');

  if (wall.hp <= 0) {
    wall.hp = 0;
    wall.active = false;
    wall.defeated = true;
    wall.defeatedCount += 1;

    state.hardmodeUnlocked = true;
    state.wallVictoryShown = true;
    state.player.coins = (state.player.coins ?? 0) + 250;

    if (!state.hardmodeOresBlessed) {
      blessWorldWithHardmodeOres(state.world);
      state.hardmodeOresBlessed = true;
    }
    if (!state.world.hardmodeCorruptionUnlocked) {
      unlockHardmodeUndergroundCorruption(state.world);
    }
    if (!state.world.hardmodeHallowUnlocked) {
      unlockHardmodeHallow(state.world);
    }

    spawnLoot(state, wall.x, midY, 'hellstone', 16, callbacks);
    spawnLoot(state, wall.x + 18, midY, 'healing_potion', 4, callbacks);
    spawnLoot(state, wall.x - 16, midY - 6, 'soul_of_flight', 6, callbacks);
    const emblem =
      WALL_EMBLEM_DROPS[(wall.defeatedCount - 1) % WALL_EMBLEM_DROPS.length];
    spawnLoot(state, wall.x, midY + 10, emblem, 1, callbacks);

    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(1.0, 12);
    callbacks?.onStatusMessage?.(
      '史诗通关！血肉之墙已倒下，古老的光明与黑暗之魂已释放！神圣之地与地下腐化呈 V 字席卷世界！秘银/精金已赐福！',
    );
  }

  return true;
}

export function updateWallBoss(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const wall = state.wallBoss;
  if (!wall?.active) {
    return;
  }

  wall.invulnTimer = Math.max(0, wall.invulnTimer - dt);

  const worldPixelWidth = state.world.width * TILE_SIZE;
  if (
    state.player.dead ||
    wall.x < 16 ||
    wall.x > worldPixelWidth - 16
  ) {
    wall.active = false;
    callbacks?.onStatusMessage?.('血肉之墙吞没了地狱…');
    return;
  }

  wall.x += wall.direction * wall.speed * dt;

  wall.laserTimer -= dt;
  if (wall.laserTimer <= 0) {
    const center = playerCenter(state);
    const originX = wall.x + wall.direction * WALL_LASER_OFFSET;
    const sideOffsets = [-WALL_LASER_SIDE_OFFSET, WALL_LASER_SIDE_OFFSET];
    for (const sideOffset of sideOffsets) {
      const originY = center.y + sideOffset;
      const dx = center.x - originX;
      const dy = center.y - originY;
      const distance = Math.hypot(dx, dy);
      const vx =
        distance > 1e-6
          ? (dx / distance) * WALL_LASER_SPEED
          : wall.direction * WALL_LASER_SPEED;
      const vy = distance > 1e-6 ? (dy / distance) * WALL_LASER_SPEED : 0;

      state.projectiles.push({
        id: state.nextEntityId,
        x: originX,
        y: originY,
        vx,
        vy,
        damage: WALL_LASER_DAMAGE,
        fromPlayer: false,
        life: WALL_LASER_LIFE,
        kind: 'flesh_laser',
        color: '#ef4444',
      });
      state.nextEntityId += 1;
    }

    wall.laserTimer = 0.9 + (wall.hp / wall.maxHp) * 0.8;
  }

  const center = playerCenter(state);
  if (
    Math.abs(center.x - wall.x) <= WALL_HITBOX_HALF_WIDTH &&
    center.y >= wall.topY &&
    center.y <= wall.bottomY
  ) {
    damagePlayer(state, wall.damage, wall.direction * 260, callbacks);
  }
}

export function updateLavaHazard(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  void dt;
  const player = state.player;
  if (player.dead) {
    return;
  }

  const minTx = Math.floor(player.x / TILE_SIZE);
  const maxTx = Math.floor((player.x + player.width - 1) / TILE_SIZE);
  const minTy = Math.floor(player.y / TILE_SIZE);
  const maxTy = Math.floor((player.y + player.height - 1) / TILE_SIZE);

  let touchingLava = false;
  for (let ty = minTy; ty <= maxTy && !touchingLava; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(state.world, tx, ty) === TileType.LavaTile) {
        touchingLava = true;
        break;
      }
    }
  }
  if (!touchingLava) {
    return;
  }

  if (hasFireBlockImmunity(player)) {
    return;
  }

  const amount = damagePlayer(state, LAVA_DAMAGE, 0, callbacks);
  if (amount <= 0) {
    return;
  }

  const center = playerCenter(state);
  callbacks?.onSpawnParticle?.(center.x, center.y, '#f97316', 10);
  callbacks?.onStatusMessage?.(
    '岩浆灼伤！装备商人售卖的黑曜石护符可免疫',
  );
}
