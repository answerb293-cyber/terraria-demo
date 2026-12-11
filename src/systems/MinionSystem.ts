import {
  GRAVITY,
  MAX_FALL_SPEED,
  PLAYER_BASE_MAX_MANA,
} from '../constants';
import { moveWithCollision } from '../physics/Collision';
import type {
  GameState,
  MinionEntity,
  MinionKind,
  PlayerState,
} from '../types';
import { hurtEnemy, type CombatCallbacks } from './CombatSystem';
import { damageBoss } from './BossSystem';
import { damageKingSlime } from './KingSlimeSystem';
import { damageQueenBee } from './QueenBeeSystem';
import { damagePlantera } from './PlanteraSystem';
import {
  damageExtraBossesAtCircle,
  findNearestActiveExtraBoss,
} from './ExtraBossesSystem';
import { damageMoonLordPart } from './MoonLordSystem';
import { damageSkeletronPart } from './SkeletronSystem';
import { damageTwinEye } from './TwinsBossSystem';
import { damageDestroyer } from './DestroyerSystem';
import { damageSkeletronPrimePart } from './SkeletronPrimeSystem';
import { damageWallBoss } from './WallBossSystem';
import { damageWormSegment } from './WormBossSystem';
import { hasAccessory } from './InventorySystem';
import { computePlayerClassStats } from './LoadoutAndClassSystem';

export interface MinionStats {
  label: string;
  damage: number;
  manaCost: number;
  width: number;
  height: number;
  color: string;
  accent: string;
}

export const MINION_STATS: Record<MinionKind, MinionStats> = {
  baby_slime: {
    label: '史莱姆宝宝',
    damage: 12,
    manaCost: 10,
    width: 14,
    height: 12,
    color: '#38bdf8',
    accent: '#bae6fd',
  },
  mini_twins: {
    label: '双子小魔眼',
    damage: 28,
    manaCost: 14,
    width: 16,
    height: 16,
    color: '#ef4444',
    accent: '#4ade80',
  },
  stardust_dragon: {
    label: '星尘之龙',
    damage: 48,
    manaCost: 18,
    width: 20,
    height: 16,
    color: '#38bdf8',
    accent: '#fde047',
  },
};

const TELEPORT_DISTANCE = 680;
const DRAGON_TRAIL_LENGTH = 10;

interface MinionTarget {
  x: number;
  y: number;
  hit: (damage: number, knockbackX: number) => void;
}

function centerOf(entity: {
  x: number;
  y: number;
  width: number;
  height: number;
}): { x: number; y: number } {
  return {
    x: entity.x + entity.width / 2,
    y: entity.y + entity.height / 2,
  };
}

/**
 * Base cap of two minions, plus the Pygmy Necklace and any class-set / emblem
 * bonus (Spider armor +2, Summoner Emblem +1).
 */
export function getMaxMinions(player: PlayerState): number {
  return (
    2 +
    (hasAccessory(player, 'pygmy_necklace') ? 1 : 0) +
    computePlayerClassStats(player).bonusMinionSlots
  );
}

/** Backwards-compatible alias used by the HUD and older tests. */
export function getMinionCap(player: PlayerState): number {
  return getMaxMinions(player);
}

export function getMinionLabel(kind: MinionKind): string {
  return MINION_STATS[kind].label;
}

export function createMinionEntity(
  id: number,
  kind: MinionKind,
  x: number,
  y: number,
): MinionEntity {
  const stats = MINION_STATS[kind];
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    damage: stats.damage,
    facing: 1,
    onGround: false,
    attackCooldown: 0,
    animTimer: 0,
    trail:
      kind === 'stardust_dragon'
        ? Array.from({ length: DRAGON_TRAIL_LENGTH }, (_, i) => ({
            x: x - i * 10,
            y,
          }))
        : undefined,
  };
}

export function summonMinion(
  state: GameState,
  kind: MinionKind,
  callbacks?: CombatCallbacks,
  options?: { free?: boolean },
): boolean {
  if (!state.minions) {
    state.minions = [];
  }
  const minions = state.minions;

  const stats = MINION_STATS[kind];
  if (!options?.free) {
    const mana = state.player.mana ?? PLAYER_BASE_MAX_MANA;
    if (mana < stats.manaCost) {
      callbacks?.onStatusMessage?.('魔力不足，无法召唤随从');
      return false;
    }
    state.player.mana = mana - stats.manaCost;
  }

  const cap = getMinionCap(state.player);
  while (minions.length >= cap) {
    minions.shift();
  }

  const player = state.player;
  const spawnX = player.x + player.width / 2 - stats.width / 2;
  const spawnY = player.y - 16;
  const minion = createMinionEntity(state.nextEntityId, kind, spawnX, spawnY);
  const summonMultiplier = computePlayerClassStats(player).summonDamageMult;
  minion.damage = Math.max(1, Math.round(minion.damage * summonMultiplier));
  state.nextEntityId += 1;
  minions.push(minion);

  callbacks?.onSpawnParticle?.(
    spawnX + stats.width / 2,
    spawnY + stats.height / 2,
    stats.accent,
    18,
  );
  callbacks?.onFloatingText?.(
    spawnX + stats.width / 2,
    spawnY - 10,
    `召唤 ${stats.label}!`,
    stats.accent,
  );
  callbacks?.onStatusMessage?.(
    `已召唤 ${stats.label}（随从 ${minions.length}/${cap}，按 X 解散）`,
  );
  return true;
}

export function dismissAllMinions(
  state: GameState,
  callbacks?: CombatCallbacks,
): number {
  const minions = state.minions ?? [];
  const count = minions.length;
  for (const minion of minions) {
    const center = centerOf(minion);
    callbacks?.onSpawnParticle?.(center.x, center.y, '#38bdf8', 10);
    callbacks?.onSpawnParticle?.(center.x, center.y, '#fde047', 6);
  }
  state.minions = [];
  if (count > 0) {
    callbacks?.onStatusMessage?.('已解散全部随从');
  }
  return count;
}

function nearestTarget(
  candidates: MinionTarget[],
  x: number,
  y: number,
  range: number,
): MinionTarget | null {
  let best: MinionTarget | null = null;
  let bestDistance = range * range;
  for (const candidate of candidates) {
    const dx = candidate.x - x;
    const dy = candidate.y - y;
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared <= bestDistance) {
      best = candidate;
      bestDistance = distanceSquared;
    }
  }
  return best;
}

function collectBossTargets(
  state: GameState,
  x: number,
  y: number,
  range: number,
  callbacks?: CombatCallbacks,
): MinionTarget[] {
  const targets: MinionTarget[] = [];

  const boss = state.boss;
  if (boss.active) {
    targets.push({
      x: boss.x,
      y: boss.y,
      hit: (damage, _knockback) => {
        damageBoss(state, damage, callbacks);
      },
    });
  }

  const king = state.kingSlime;
  if (king?.active) {
    targets.push({
      x: king.x,
      y: king.y,
      hit: (damage, _knockback) => {
        damageKingSlime(state, damage, callbacks);
      },
    });
  }

  const queenBee = state.queenBee;
  if (queenBee?.active) {
    targets.push({
      x: queenBee.x,
      y: queenBee.y,
      hit: (damage, _knockback) => {
        damageQueenBee(state, damage, callbacks);
      },
    });
  }

  const plantera = state.plantera;
  if (plantera?.active) {
    targets.push({
      x: plantera.x,
      y: plantera.y,
      hit: (damage, _knockback) => {
        damagePlantera(state, damage, callbacks);
      },
    });
  }

  // v2.13.0 extra bosses: minions chase the closest active one and their
  // contact/projectile strikes share the circle damage helper.
  const extraBoss = findNearestActiveExtraBoss(state, x, y, range);
  if (extraBoss) {
    targets.push({
      x: extraBoss.x,
      y: extraBoss.y,
      hit: (damage, _knockback) => {
        damageExtraBossesAtCircle(
          state,
          extraBoss.x,
          extraBoss.y,
          28,
          damage,
          callbacks ?? {},
        );
      },
    });
  }

  const moonLord = state.moonLord;
  if (moonLord?.active) {
    for (const part of [
      moonLord.leftHand,
      moonLord.rightHand,
      moonLord.forehead,
      moonLord.core,
    ]) {
      if (!part.alive || !part.open) {
        continue;
      }
      targets.push({
        x: part.x,
        y: part.y,
        hit: (damage, _knockback) => {
          damageMoonLordPart(state, part.id, damage, callbacks);
        },
      });
    }
  }

  const skeletron = state.skeletron;
  if (skeletron?.active) {
    targets.push({
      x: skeletron.x,
      y: skeletron.y,
      hit: (damage, _knockback) => {
        damageSkeletronPart(state, 'head', damage, callbacks);
      },
    });
    for (const hand of skeletron.hands) {
      if (!hand.alive) {
        continue;
      }
      targets.push({
        x: hand.x,
        y: hand.y,
        hit: (damage, _knockback) => {
          damageSkeletronPart(
            state,
            hand.side === -1 ? 'left' : 'right',
            damage,
            callbacks,
          );
        },
      });
    }
  }

  const twins = state.twinsBoss;
  if (twins?.active) {
    for (const eye of [twins.retinazer, twins.spazmatism]) {
      if (!eye.alive) {
        continue;
      }
      targets.push({
        x: eye.x,
        y: eye.y,
        hit: (damage, _knockback) => {
          damageTwinEye(state, eye.id, damage, callbacks);
        },
      });
    }
  }

  const destroyer = state.destroyerBoss;
  if (destroyer?.active) {
    for (let index = 0; index < destroyer.segments.length; index += 1) {
      const segment = destroyer.segments[index];
      targets.push({
        x: segment.x,
        y: segment.y,
        hit: (damage, _knockback) => {
          damageDestroyer(state, index, damage, callbacks);
        },
      });
    }
  }

  const prime = state.skeletronPrime;
  if (prime?.active) {
    targets.push({
      x: prime.x,
      y: prime.y,
      hit: (damage, _knockback) => {
        damageSkeletronPrimePart(state, 'head', damage, callbacks);
      },
    });
    for (const limb of prime.limbs) {
      if (!limb.alive) {
        continue;
      }
      targets.push({
        x: limb.x,
        y: limb.y,
        hit: (damage, _knockback) => {
          damageSkeletronPrimePart(state, limb.kind, damage, callbacks);
        },
      });
    }
  }

  const wall = state.wallBoss;
  if (wall?.active) {
    const player = state.player;
    const playerCenterY = player.y + player.height / 2;
    targets.push({
      x: wall.x,
      y: Math.min(Math.max(playerCenterY, wall.topY), wall.bottomY),
      hit: (damage, _knockback) => {
        damageWallBoss(state, damage, callbacks);
      },
    });
  }

  const worm = state.wormBoss;
  if (worm?.active) {
    for (let index = 0; index < worm.segments.length; index += 1) {
      const segment = worm.segments[index];
      targets.push({
        x: segment.x,
        y: segment.y,
        hit: (damage, _knockback) => {
          damageWormSegment(state, index, damage, callbacks);
        },
      });
    }
  }

  return targets;
}

function findNearestTarget(
  state: GameState,
  x: number,
  y: number,
  range: number,
  callbacks?: CombatCallbacks,
): MinionTarget | null {
  const enemyTargets: MinionTarget[] = [];
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    enemyTargets.push({
      x: enemy.x + enemy.width / 2,
      y: enemy.y + enemy.height / 2,
      hit: (damage, knockbackX) => {
        hurtEnemy(state, enemy, damage, knockbackX, callbacks);
      },
    });
  }

  // Ordinary enemies take priority; bosses are only considered when no enemy
  // is inside the minion's aggro radius.
  const enemyTarget = nearestTarget(enemyTargets, x, y, range);
  if (enemyTarget) {
    return enemyTarget;
  }

  return nearestTarget(collectBossTargets(state, x, y, range, callbacks), x, y, range);
}

function moveTowardPoint(
  minion: MinionEntity,
  targetCenterX: number,
  targetCenterY: number,
  speed: number,
  dt: number,
): void {
  const center = centerOf(minion);
  const dx = targetCenterX - center.x;
  const dy = targetCenterY - center.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1e-6) {
    minion.vx = 0;
    minion.vy = 0;
    return;
  }
  const step = Math.min(distance, speed * dt);
  const dirX = dx / distance;
  const dirY = dy / distance;
  minion.vx = dirX * speed;
  minion.vy = dirY * speed;
  minion.x += dirX * step;
  minion.y += dirY * step;
}

function pushDragonTrail(minion: MinionEntity): void {
  const center = centerOf(minion);
  if (!minion.trail) {
    minion.trail = [];
  }
  minion.trail.unshift({ x: center.x, y: center.y });
  while (minion.trail.length > DRAGON_TRAIL_LENGTH) {
    minion.trail.pop();
  }
  while (minion.trail.length < DRAGON_TRAIL_LENGTH) {
    const last = minion.trail[minion.trail.length - 1] ?? center;
    minion.trail.push({ x: last.x, y: last.y });
  }
}

function updateBabySlime(
  state: GameState,
  minion: MinionEntity,
  index: number,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  const playerCenterX = player.x + player.width / 2;
  const center = centerOf(minion);
  const target = findNearestTarget(state, center.x, center.y, 340, callbacks);

  if (target) {
    const dirX = target.x < center.x ? -1 : 1;
    minion.facing = dirX;
    minion.vx = dirX * 165;
    if (minion.onGround) {
      minion.vy = -270;
      minion.onGround = false;
    }
  } else {
    const followX = playerCenterX + (-28 - index * 20) * player.facing;
    const dx = followX - center.x;
    minion.facing = dx < 0 ? -1 : 1;
    minion.vx = Math.abs(dx) > 8 ? minion.facing * 90 : 0;
    if (minion.onGround && Math.abs(dx) > 45) {
      minion.vy = -240;
      minion.onGround = false;
    }
  }

  minion.vy = Math.min(MAX_FALL_SPEED, minion.vy + GRAVITY * 0.78 * dt);
  const beforeX = minion.x;
  moveWithCollision(state.world, minion, dt, false);

  if (!target && minion.onGround && Math.abs(minion.vx) > 0) {
    if (Math.abs(minion.x - beforeX) < 0.01) {
      minion.vy = -240;
      minion.onGround = false;
    }
  }

  if (!target) {
    return;
  }

  const after = centerOf(minion);
  const distance = Math.hypot(target.x - after.x, target.y - after.y);
  if (distance > 24 || minion.attackCooldown > 0) {
    return;
  }

  minion.attackCooldown = 0.45;
  target.hit(minion.damage, target.x >= after.x ? 140 : -140);
  callbacks?.onSpawnParticle?.(after.x, after.y, '#38bdf8', 8);
  callbacks?.onSpawnParticle?.(after.x, after.y, '#bae6fd', 4);
}

function updateMiniTwins(
  state: GameState,
  minion: MinionEntity,
  index: number,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  const playerCenterX = player.x + player.width / 2;
  const playerCenterY = player.y + player.height / 2;
  const center = centerOf(minion);
  const target = findNearestTarget(state, center.x, center.y, 440, callbacks);

  if (target) {
    const dirX = target.x < center.x ? -1 : 1;
    minion.facing = dirX;
    moveTowardPoint(minion, target.x - dirX * 110, target.y - 45, 240, dt);
  } else {
    const angle = minion.animTimer * 2.2 + index * 2.1;
    const orbitX = playerCenterX + Math.cos(angle) * 38;
    const orbitY =
      playerCenterY - 34 + Math.sin(minion.animTimer * 3.1 + index) * 10;
    moveTowardPoint(minion, orbitX, orbitY, 240, dt);
  }

  if (!target || minion.attackCooldown > 0) {
    return;
  }

  minion.attackCooldown = 0.72;
  const muzzle = centerOf(minion);
  let dx = target.x - muzzle.x;
  let dy = target.y - muzzle.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1e-6) {
    dx = minion.facing;
    dy = 0;
  } else {
    dx /= distance;
    dy /= distance;
  }
  minion.facing = dx < 0 ? -1 : 1;

  state.projectiles.push({
    id: state.nextEntityId,
    x: muzzle.x,
    y: muzzle.y,
    vx: dx * 560,
    vy: dy * 560,
    damage: minion.damage,
    fromPlayer: true,
    life: 1.1,
    kind: 'minion_laser',
    color: '#ef4444',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(muzzle.x, muzzle.y, '#ef4444', 6);
  callbacks?.onSpawnParticle?.(muzzle.x, muzzle.y, '#4ade80', 3);
}

function updateStardustDragon(
  state: GameState,
  minion: MinionEntity,
  index: number,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  const playerCenterX = player.x + player.width / 2;
  const playerCenterY = player.y + player.height / 2;
  const center = centerOf(minion);
  const target = findNearestTarget(state, center.x, center.y, 480, callbacks);

  if (target) {
    const dx = target.x - center.x;
    const dy = target.y - center.y;
    const distance = Math.hypot(dx, dy);
    minion.facing = dx < 0 ? -1 : 1;
    if (distance > 1e-6) {
      const towardX = dx / distance;
      const towardY = dy / distance;
      const wave = Math.sin(minion.animTimer * 6.4 + index) * 0.85;
      const speed = 320;
      minion.vx = (towardX - towardY * wave) * speed;
      minion.vy = (towardY + towardX * wave) * speed;
      minion.x += minion.vx * dt;
      minion.y += minion.vy * dt;
    }

    const after = centerOf(minion);
    const contactDistance = Math.hypot(target.x - after.x, target.y - after.y);
    if (contactDistance <= 26 && minion.attackCooldown <= 0) {
      minion.attackCooldown = 0.28;
      target.hit(minion.damage, target.x >= after.x ? 180 : -180);
      callbacks?.onSpawnParticle?.(after.x, after.y, '#38bdf8', 9);
      callbacks?.onSpawnParticle?.(after.x, after.y, '#fde047', 7);
    }
  } else {
    const angle = minion.animTimer * 2.4 + index;
    const haloX = playerCenterX + Math.sin(angle) * 74;
    const haloY = playerCenterY - 56 + Math.sin(angle * 2 + index * 0.7) * 26;
    moveTowardPoint(minion, haloX, haloY, 230, dt);
  }

  pushDragonTrail(minion);
}

export function updateMinions(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const minions = state.minions;
  if (!minions || minions.length === 0) {
    return;
  }

  const cap = getMinionCap(state.player);
  while (minions.length > cap) {
    minions.pop();
  }
  if (minions.length === 0) {
    return;
  }

  const player = state.player;
  const playerCenterX = player.x + player.width / 2;
  const playerCenterY = player.y + player.height / 2;
  const total = minions.length;

  for (let i = 0; i < total; i += 1) {
    const minion = minions[i];
    minion.attackCooldown = Math.max(0, minion.attackCooldown - dt);
    minion.animTimer += dt;

    const center = centerOf(minion);
    if (
      Math.hypot(center.x - playerCenterX, center.y - playerCenterY) >
      TELEPORT_DISTANCE
    ) {
      minion.x = playerCenterX - 18 + i * 18 - minion.width / 2;
      minion.y = playerCenterY - 24 - minion.height / 2;
      minion.vx = 0;
      minion.vy = 0;
      minion.onGround = false;
      if (minion.kind === 'stardust_dragon') {
        pushDragonTrail(minion);
      }
      continue;
    }

    if (minion.kind === 'baby_slime') {
      updateBabySlime(state, minion, i, dt, callbacks);
    } else if (minion.kind === 'mini_twins') {
      updateMiniTwins(state, minion, i, dt, callbacks);
    } else {
      updateStardustDragon(state, minion, i, dt, callbacks);
    }
  }
}

function drawBabySlime(
  ctx: CanvasRenderingContext2D,
  minion: MinionEntity,
  now: number,
): void {
  const center = centerOf(minion);
  const bounce = Math.sin(now * 0.008 + minion.id) * 0.06;
  const squashX = 1 + bounce + (minion.onGround ? 0.06 : -0.05);
  const squashY = 1 - bounce + (minion.onGround ? -0.06 : 0.05);

  ctx.save();
  ctx.translate(center.x, minion.y + minion.height);
  ctx.scale(squashX, squashY);

  const body = ctx.createRadialGradient(0, -minion.height * 0.62, 1, 0, -6, 14);
  body.addColorStop(0, 'rgba(186, 230, 253, 0.95)');
  body.addColorStop(0.55, 'rgba(56, 189, 248, 0.85)');
  body.addColorStop(1, 'rgba(14, 116, 144, 0.9)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -minion.height * 0.5, minion.width * 0.58, minion.height * 0.64, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-3, -minion.height * 0.72, 2.4, 1.6, -0.5, 0, Math.PI * 2);
  ctx.fill();

  const eyeY = -minion.height * 0.52;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-3.2 * minion.facing, eyeY, 1.5, 0, Math.PI * 2);
  ctx.arc(2.8 * minion.facing, eyeY, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(-3.6 * minion.facing, eyeY - 0.6, 0.5, 0, Math.PI * 2);
  ctx.arc(2.4 * minion.facing, eyeY - 0.6, 0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTwinEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  iris: string,
  bob: number,
): void {
  ctx.save();
  ctx.translate(x, y + bob);

  const shell = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
  shell.addColorStop(0, '#f1f5f9');
  shell.addColorStop(0.55, '#94a3b8');
  shell.addColorStop(1, '#334155');
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const irisGradient = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 4);
  irisGradient.addColorStop(0, '#fef2f2');
  irisGradient.addColorStop(0.35, iris);
  irisGradient.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
  ctx.fillStyle = irisGradient;
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(-1.2, -1.2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMiniTwins(
  ctx: CanvasRenderingContext2D,
  minion: MinionEntity,
  now: number,
): void {
  const center = centerOf(minion);
  const bob = Math.sin(now * 0.006 + minion.id) * 2;
  const separation = 6;

  ctx.save();
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(center.x - separation, center.y + bob);
  ctx.lineTo(center.x + separation, center.y - bob);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
  ctx.beginPath();
  ctx.arc(center.x - separation, center.y + bob, 9, 0, Math.PI * 2);
  ctx.stroke();

  drawTwinEye(ctx, center.x - separation, center.y, '#ef4444', bob);
  drawTwinEye(ctx, center.x + separation, center.y, '#22c55e', -bob);
  ctx.restore();
}

function drawStardustDragon(
  ctx: CanvasRenderingContext2D,
  minion: MinionEntity,
  now: number,
): void {
  const center = centerOf(minion);
  const trail = minion.trail ?? [];
  const points: Array<{ x: number; y: number }> = [
    { x: center.x, y: center.y },
    ...trail,
  ];
  const pulse = 0.55 + Math.sin(now * 0.005 + minion.id) * 0.2;

  ctx.save();

  const aura = ctx.createRadialGradient(
    center.x,
    center.y,
    1,
    center.x,
    center.y,
    26,
  );
  aura.addColorStop(0, `rgba(56, 189, 248, ${0.32 * pulse + 0.1})`);
  aura.addColorStop(0.6, 'rgba(45, 212, 191, 0.12)');
  aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(center.x, center.y, 26, 0, Math.PI * 2);
  ctx.fill();

  for (let i = points.length - 1; i > 0; i -= 1) {
    const point = points[i];
    const t = i / points.length;
    const radius = Math.max(1.4, 7.2 * (1 - t) + 1.2);
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(56, 189, 248, ${0.85 - t * 0.45})`
        : `rgba(45, 212, 191, ${0.8 - t * 0.42})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();

    if (i % 3 === 0) {
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.7 - t * 0.35})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(point.x - radius, point.y);
      ctx.lineTo(point.x - radius - 4, point.y - 4);
      ctx.lineTo(point.x - radius + 1, point.y - 5);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(center.x, center.y, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(center.x - 4, center.y - 5);
  ctx.lineTo(center.x - 5, center.y - 12);
  ctx.lineTo(center.x - 1, center.y - 7);
  ctx.moveTo(center.x + 4, center.y - 5);
  ctx.lineTo(center.x + 5, center.y - 12);
  ctx.lineTo(center.x + 1, center.y - 7);
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(center.x - 3.2 * minion.facing, center.y - 1.5, 1.6, 0, Math.PI * 2);
  ctx.arc(center.x + 2.8 * minion.facing, center.y - 1.5, 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawMinions(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const minions = state.minions;
  if (!minions || minions.length === 0) {
    return;
  }

  for (const minion of minions) {
    if (minion.kind === 'baby_slime') {
      drawBabySlime(ctx, minion, now);
    } else if (minion.kind === 'mini_twins') {
      drawMiniTwins(ctx, minion, now);
    } else {
      drawStardustDragon(ctx, minion, now);
    }
  }
}
