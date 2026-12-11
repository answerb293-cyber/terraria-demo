import type { GameState, ItemId } from '../types';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

export interface BossCallbacks {
  onHit?: () => void;
  onHurt?: () => void;
  onBossRoar?: () => void;
  onVictory?: () => void;
  onScreenShake?: (duration: number, intensity: number) => void;
  onSpawnParticle?: (x: number, y: number, color: string, count: number) => void;
  onFloatingText?: (x: number, y: number, text: string, color: string) => void;
  onStatusMessage?: (msg: string) => void;
  onDropItem?: (x: number, y: number, itemId: ItemId, count: number) => void;
}

const BOSS_NAME = '暗夜之眼';
const BOSS_HP = 420;
const BOSS_RADIUS = 30;
const BOSS_DAMAGE = 18;
const ENRAGE_DAMAGE = 24;
const ENRAGE_THRESHOLD = 0.5;
const HOVER_HEIGHT = 150;
const HOVER_SWAY = 56;
const HOVER_SWAY_SPEED = 2.1;
const DASH_SPEED_PHASE_1 = 310;
const DASH_SPEED_PHASE_2 = 440;
const DASH_TIME_PHASE_1 = 0.65;
const DASH_TIME_PHASE_2 = 0.52;
const DASH_PREPARE_PHASE_1 = 0.55;
const DASH_PREPARE_PHASE_2 = 0.3;
const HOVER_TIME_PHASE_1 = 2.4;
const HOVER_TIME_PHASE_2 = 1.4;
const MINION_COOLDOWN_PHASE_1 = 5.0;
const MINION_COOLDOWN_PHASE_2 = 7.0;
const MINION_LIMIT = 3;
const MINION_HP = 18;
const MINION_DAMAGE = 10;
const MINION_SIZE = 14;
const MAX_TRAIL = 28;
const TRAIL_ALPHA_DECAY = 2.4;

/** Tracks the hover sway phase without adding bookkeeping fields to GameState. */
const hoverClocks = new WeakMap<GameState, number>();

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function faceTowards(boss: GameState['boss'], x: number, y: number): void {
  boss.rotation = Math.atan2(y - boss.y, x - boss.x);
}

function spawnReward(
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
}

function spawnEyeMinion(state: GameState): void {
  const boss = state.boss;
  const facing: 1 | -1 = playerCenterX(state) < boss.x ? -1 : 1;
  state.enemies.push({
    id: state.nextEntityId,
    kind: 'eye_minion',
    x: boss.x - MINION_SIZE / 2,
    y: boss.y - MINION_SIZE / 2,
    vx: 0,
    vy: 0,
    width: MINION_SIZE,
    height: MINION_SIZE,
    hp: MINION_HP,
    maxHp: MINION_HP,
    damage: MINION_DAMAGE,
    facing,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  });
  state.nextEntityId += 1;
}

function countEyeMinions(state: GameState): number {
  let count = 0;
  for (const enemy of state.enemies) {
    if (enemy.kind === 'eye_minion') {
      count += 1;
    }
  }
  return count;
}

export function summonBoss(
  state: GameState,
  callbacks?: BossCallbacks,
  consumeItem = true,
): boolean {
  const boss = state.boss;
  if (boss.active) {
    callbacks?.onStatusMessage?.('暗夜之眼已经降临！');
    return false;
  }

  if (consumeItem !== false && !removeItem(state.player, 'suspicious_eye', 1)) {
    callbacks?.onStatusMessage?.('可疑眼球不足，无法召唤暗夜之眼');
    return false;
  }

  const centerX = playerCenterX(state);
  boss.active = true;
  boss.name = BOSS_NAME;
  boss.x = centerX;
  boss.y = Math.max(48, state.player.y - 220);
  boss.vx = 0;
  boss.vy = 0;
  boss.radius = BOSS_RADIUS;
  boss.hp = BOSS_HP;
  boss.maxHp = BOSS_HP;
  boss.damage = BOSS_DAMAGE;
  boss.phase = 1;
  boss.aiState = 'hover';
  boss.aiTimer = 2.2;
  boss.dashTargetX = centerX;
  boss.dashTargetY = boss.y;
  boss.dashCount = 0;
  boss.minionCooldown = 4.5;
  boss.invulnTimer = 0;
  boss.rotation = Math.PI / 2;
  boss.trail = [];
  hoverClocks.delete(state);

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.5, 6);
  callbacks?.onStatusMessage?.('暗夜之眼苏醒了！准备迎战！');
  callbacks?.onSpawnParticle?.(boss.x, boss.y, '#dc2626', 32);
  return true;
}

export function damageBoss(
  state: GameState,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const boss = state.boss;
  if (!boss.active || boss.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  boss.hp -= applied;
  boss.invulnTimer = 0.14;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(boss.x, boss.y, '#ef4444', 8);
  callbacks?.onFloatingText?.(boss.x, boss.y - boss.radius - 6, `-${applied}`, '#fde047');

  if (boss.phase === 1 && boss.hp > 0 && boss.hp <= boss.maxHp * ENRAGE_THRESHOLD) {
    boss.phase = 2;
    boss.damage = ENRAGE_DAMAGE;
    boss.aiState = 'enrage_transition';
    boss.aiTimer = 0.9;
    boss.vx = 0;
    boss.vy = 0;

    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.6, 8);
    callbacks?.onStatusMessage?.('暗夜之眼撕裂外壳，进入狂暴二阶段！');
    callbacks?.onSpawnParticle?.(boss.x, boss.y, '#b91c1c', 40);
  }

  if (boss.hp <= 0) {
    boss.hp = 0;
    boss.active = false;
    boss.defeated = true;
    boss.defeatedCount += 1;
    boss.trail = [];
    state.victoryShown = true;

    for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
      if (state.enemies[index].kind === 'eye_minion') {
        state.enemies.splice(index, 1);
      }
    }

    spawnReward(state, boss.x, boss.y, 'healing_potion', 2, callbacks);
    spawnReward(state, boss.x + 14, boss.y + 4, 'iron_ore', 8, callbacks);
    // v2.19.0 guaranteed traversal reward: the Shield of Cthulhu dash.
    spawnReward(state, boss.x - 14, boss.y + 4, 'shield_of_cthulhu', 1, callbacks);

    callbacks?.onSpawnParticle?.(boss.x, boss.y, '#fbbf24', 48);
    callbacks?.onSpawnParticle?.(boss.x, boss.y, '#ef4444', 36);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.7, 10);
    callbacks?.onStatusMessage?.('恭喜！你击败了暗夜之眼，通关微缩泰拉瑞亚！');
  }

  return true;
}

export function updateBoss(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const boss = state.boss;
  if (!boss.active) {
    return;
  }

  boss.invulnTimer = Math.max(0, boss.invulnTimer - dt);
  for (const ghost of boss.trail) {
    ghost.alpha -= dt * TRAIL_ALPHA_DECAY;
  }
  boss.trail = boss.trail.filter((ghost) => ghost.alpha > 0);

  const player = state.player;
  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);

  if (player.dead) {
    boss.vx = 0;
    boss.vy = -160;
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;
    if (Math.hypot(centerX - boss.x, centerY - boss.y) > 420) {
      boss.active = false;
      callbacks?.onStatusMessage?.('暗夜之眼消失在夜色中…');
    }
    return;
  }

  switch (boss.aiState) {
    case 'hover': {
      const clock = (hoverClocks.get(state) ?? 0) + dt;
      hoverClocks.set(state, clock);

      const targetX = centerX + Math.sin(clock * HOVER_SWAY_SPEED) * HOVER_SWAY;
      const targetY = centerY - HOVER_HEIGHT;
      const dx = targetX - boss.x;
      const dy = targetY - boss.y;
      const distance = Math.hypot(dx, dy);
      const maxSpeed = boss.phase === 1 ? 180 : 250;
      const desiredSpeed = Math.min(maxSpeed, distance * 3.5);
      const desiredVx = distance > 1e-6 ? (dx / distance) * desiredSpeed : 0;
      const desiredVy = distance > 1e-6 ? (dy / distance) * desiredSpeed : 0;
      const smoothing = 1 - Math.exp(-dt * 4.5);

      boss.vx += (desiredVx - boss.vx) * smoothing;
      boss.vy += (desiredVy - boss.vy) * smoothing;
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
      faceTowards(boss, centerX, centerY);

      boss.minionCooldown -= dt;
      if (boss.minionCooldown <= 0 && countEyeMinions(state) < MINION_LIMIT) {
        spawnEyeMinion(state);
        boss.minionCooldown =
          boss.phase === 1 ? MINION_COOLDOWN_PHASE_1 : MINION_COOLDOWN_PHASE_2;
      }

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        boss.aiState = 'dash_prepare';
        boss.aiTimer =
          boss.phase === 1 ? DASH_PREPARE_PHASE_1 : DASH_PREPARE_PHASE_2;
        boss.dashCount = 0;
      }
      break;
    }
    case 'dash_prepare': {
      const damping = Math.max(0, 1 - dt * 7);
      boss.vx *= damping;
      boss.vy *= damping;
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;

      boss.dashTargetX = centerX;
      boss.dashTargetY = centerY;
      faceTowards(boss, boss.dashTargetX, boss.dashTargetY);

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        const dx = boss.dashTargetX - boss.x;
        const dy = boss.dashTargetY - boss.y;
        const distance = Math.hypot(dx, dy);
        const speed = boss.phase === 1 ? DASH_SPEED_PHASE_1 : DASH_SPEED_PHASE_2;
        if (distance > 1e-6) {
          boss.vx = (dx / distance) * speed;
          boss.vy = (dy / distance) * speed;
        } else {
          boss.vx = player.facing * speed;
          boss.vy = 0;
        }

        boss.aiState = 'dashing';
        boss.aiTimer =
          boss.phase === 1 ? DASH_TIME_PHASE_1 : DASH_TIME_PHASE_2;
        boss.dashCount += 1;
        if (boss.phase === 2 || boss.dashCount === 1) {
          callbacks?.onBossRoar?.();
        }
      }
      break;
    }
    case 'dashing': {
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
      boss.trail.push({ x: boss.x, y: boss.y, alpha: 0.55 });
      if (boss.trail.length > MAX_TRAIL) {
        boss.trail.shift();
      }

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        const maxDashes = boss.phase === 1 ? 2 : 4;
        if (boss.dashCount < maxDashes) {
          boss.aiState = 'dash_prepare';
          boss.aiTimer =
            boss.phase === 1 ? DASH_PREPARE_PHASE_1 : DASH_PREPARE_PHASE_2;
        } else {
          boss.aiState = 'hover';
          boss.aiTimer =
            boss.phase === 1 ? HOVER_TIME_PHASE_1 : HOVER_TIME_PHASE_2;
          boss.vx = 0;
          boss.vy = 0;
        }
      }
      break;
    }
    case 'enrage_transition': {
      boss.vx = 0;
      boss.vy = 0;
      boss.rotation += dt * 16;
      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        boss.aiState = 'dash_prepare';
        boss.aiTimer = 0.25;
      }
      break;
    }
  }

  const closestX = Math.max(player.x, Math.min(boss.x, player.x + player.width));
  const closestY = Math.max(player.y, Math.min(boss.y, player.y + player.height));
  const offsetX = boss.x - closestX;
  const offsetY = boss.y - closestY;
  if (offsetX * offsetX + offsetY * offsetY <= boss.radius * boss.radius) {
    const knockbackX = centerX < boss.x ? -260 : 260;
    damagePlayer(state, boss.damage, knockbackX, callbacks);
  }
}
