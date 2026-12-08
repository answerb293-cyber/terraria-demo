import type { GameState, ItemId, TwinEyeState, TwinsBossState } from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

const TWINS_NAME = '双子魔眼';
const RETINAZER_HP = 750;
const SPAZMATISM_HP = 820;
const EYE_RADIUS = 30;
const RETINAZER_DAMAGE = 26;
const SPAZMATISM_DAMAGE = 30;
const PHASE_2_THRESHOLD = 0.5;
const LASER_SPEED = 410;
const LASER_DAMAGE = 22;
const FLAME_SPEED = 310;
const FLAME_DAMAGE = 25;

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function createTwinEye(
  id: 'retinazer' | 'spazmatism',
  x = 0,
  y = 0,
): TwinEyeState {
  const isRetinazer = id === 'retinazer';
  const maxHp = isRetinazer ? RETINAZER_HP : SPAZMATISM_HP;
  return {
    id,
    name: isRetinazer ? '激光眼' : '魔焰眼',
    alive: false,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: EYE_RADIUS,
    hp: maxHp,
    maxHp,
    damage: isRetinazer ? RETINAZER_DAMAGE : SPAZMATISM_DAMAGE,
    phase: 1,
    aiState: 'hover',
    aiTimer: isRetinazer ? 3.2 : 2.6,
    shootTimer: isRetinazer ? 1.4 : 1.7,
    dashCount: 0,
    dashTargetX: x,
    dashTargetY: y,
    rotation: Math.PI / 2,
    invulnTimer: 0,
  };
}

export function createInitialTwinsBoss(): TwinsBossState {
  return {
    active: false,
    name: TWINS_NAME,
    retinazer: createTwinEye('retinazer'),
    spazmatism: createTwinEye('spazmatism'),
    defeated: false,
    defeatedCount: 0,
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
    vx: (Math.random() - 0.5) * 90,
    vy: -110,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

export function summonTwinsBoss(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean; bypassNightCheck?: boolean },
): boolean {
  if (!state.twinsBoss) {
    state.twinsBoss = createInitialTwinsBoss();
  }
  const twins = state.twinsBoss;
  if (twins.active) {
    callbacks?.onStatusMessage?.('双子魔眼正在注视着你！');
    return false;
  }

  if (!options?.bypassNightCheck && state.time.dayTime < 0.6) {
    callbacks?.onStatusMessage?.('必须在夜晚才能召唤双子魔眼！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'mechanical_eye', 1)) {
    callbacks?.onStatusMessage?.('机械魔眼不足，无法召唤双子魔眼');
    return false;
  }

  const center = playerCenter(state);
  const spawnY = Math.max(64, center.y - 210);

  const retinazer = createTwinEye('retinazer', center.x - 150, spawnY);
  const spazmatism = createTwinEye('spazmatism', center.x + 150, spawnY);
  retinazer.alive = true;
  spazmatism.alive = true;

  twins.active = true;
  twins.name = TWINS_NAME;
  twins.retinazer = retinazer;
  twins.spazmatism = spazmatism;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.75, 10);
  callbacks?.onStatusMessage?.('这将是一个可怕的夜晚…双子魔眼苏醒了！');
  callbacks?.onSpawnParticle?.(retinazer.x, retinazer.y, '#ef4444', 28);
  callbacks?.onSpawnParticle?.(spazmatism.x, spazmatism.y, '#22c55e', 28);
  return true;
}

export function damageTwinEye(
  state: GameState,
  eyeId: 'retinazer' | 'spazmatism',
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const twins = state.twinsBoss;
  if (!twins?.active) return false;
  const eye = eyeId === 'retinazer' ? twins.retinazer : twins.spazmatism;
  if (!eye.alive || eye.invulnTimer > 0) return false;

  const applied = Math.max(1, Math.round(damage));
  eye.hp = Math.max(0, eye.hp - applied);
  eye.invulnTimer = 0.12;

  const color = eyeId === 'retinazer' ? '#f87171' : '#4ade80';
  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(eye.x, eye.y, color, 8);
  callbacks?.onFloatingText?.(eye.x, eye.y - eye.radius - 6, `-${applied}`, '#fde047');

  if (eye.phase === 1 && eye.hp > 0 && eye.hp <= eye.maxHp * PHASE_2_THRESHOLD) {
    eye.phase = 2;
    eye.damage = eyeId === 'retinazer' ? 32 : 38;
    eye.aiState = eyeId === 'retinazer' ? 'hover' : 'flame_breath';
    eye.aiTimer = 2.0;
    eye.shootTimer = 0.35;
    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.55, 8);
    callbacks?.onSpawnParticle?.(eye.x, eye.y, color, 32);
    callbacks?.onStatusMessage?.(
      eyeId === 'retinazer'
        ? '激光眼展开机械炮口，进入高速连射二阶段！'
        : '魔焰眼撕裂血盆大口，进入咒火狂暴二阶段！',
    );
  }

  if (eye.hp <= 0) {
    eye.hp = 0;
    eye.alive = false;
    callbacks?.onSpawnParticle?.(eye.x, eye.y, color, 42);
    callbacks?.onScreenShake?.(0.5, 7);

    const other = eyeId === 'retinazer' ? twins.spazmatism : twins.retinazer;
    if (other.alive) {
      callbacks?.onStatusMessage?.(`${eye.name}已被击毁！集中火力击败${other.name}！`);
    } else {
      twins.active = false;
      twins.defeated = true;
      twins.defeatedCount += 1;
      state.twinsVictoryShown = true;
      state.player.coins = (state.player.coins ?? 0) + 350;

      spawnLoot(state, eye.x - 16, eye.y, 'hallowed_bar', 16, callbacks);
      spawnLoot(state, eye.x + 14, eye.y - 6, 'soul_of_flight', 8, callbacks);
      spawnLoot(state, eye.x, eye.y + 8, 'healing_potion', 4, callbacks);

      callbacks?.onSpawnParticle?.(eye.x, eye.y, '#facc15', 56);
      callbacks?.onVictory?.();
      callbacks?.onScreenShake?.(0.9, 12);
      callbacks?.onStatusMessage?.(
        '机械传奇达成！双子魔眼已化为废铁，获得了大量神圣锭与飞翔之魂！',
      );
    }
  }

  return true;
}

function fireTwinProjectile(
  state: GameState,
  eye: TwinEyeState,
  targetX: number,
  targetY: number,
  kind: 'twin_laser' | 'cursed_flame',
  speed: number,
  damage: number,
  spreadRad = 0,
): void {
  const angle = Math.atan2(targetY - eye.y, targetX - eye.x) + spreadRad;
  const muzzle = eye.radius + 6;
  state.projectiles.push({
    id: state.nextEntityId,
    x: eye.x + Math.cos(angle) * muzzle,
    y: eye.y + Math.sin(angle) * muzzle,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage,
    fromPlayer: false,
    life: kind === 'twin_laser' ? 2.6 : 2.2,
    kind,
    color: kind === 'twin_laser' ? '#f43f5e' : '#22c55e',
  });
  state.nextEntityId += 1;
}

function updateRetinazer(
  state: GameState,
  eye: TwinEyeState,
  dt: number,
  enraged: boolean,
  callbacks?: BossCallbacks,
): void {
  const center = playerCenter(state);
  const desiredX = center.x - 170;
  const desiredY = center.y - (eye.phase === 2 ? 120 : 165);
  const dx = desiredX - eye.x;
  const dy = desiredY - eye.y;
  const dist = Math.hypot(dx, dy);
  const maxSpeed = enraged ? 340 : eye.phase === 2 ? 250 : 195;
  const desiredSpeed = Math.min(maxSpeed, dist * 3.2);
  const smooth = 1 - Math.exp(-dt * 4.5);

  eye.vx += ((dist > 1e-5 ? (dx / dist) * desiredSpeed : 0) - eye.vx) * smooth;
  eye.vy += ((dist > 1e-5 ? (dy / dist) * desiredSpeed : 0) - eye.vy) * smooth;
  eye.x += eye.vx * dt;
  eye.y += eye.vy * dt;
  eye.rotation = Math.atan2(center.y - eye.y, center.x - eye.x);

  eye.shootTimer -= dt;
  if (eye.shootTimer <= 0) {
    if (eye.phase === 2 || enraged) {
      fireTwinProjectile(state, eye, center.x, center.y, 'twin_laser', LASER_SPEED * 1.15, LASER_DAMAGE + 4, 0);
      eye.shootTimer = enraged ? 0.3 : 0.48;
    } else {
      fireTwinProjectile(state, eye, center.x, center.y, 'twin_laser', LASER_SPEED, LASER_DAMAGE, 0);
      eye.shootTimer = 1.25;
    }
    callbacks?.onSpawnParticle?.(eye.x, eye.y, '#ef4444', 3);
  }
}

function updateSpazmatism(
  state: GameState,
  eye: TwinEyeState,
  dt: number,
  enraged: boolean,
  callbacks?: BossCallbacks,
): void {
  const center = playerCenter(state);
  eye.aiTimer -= dt;

  if (eye.aiState === 'dashing') {
    eye.x += eye.vx * dt;
    eye.y += eye.vy * dt;
    if (eye.phase === 2) {
      eye.shootTimer -= dt;
      if (eye.shootTimer <= 0) {
        fireTwinProjectile(state, eye, center.x, center.y, 'cursed_flame', FLAME_SPEED * 1.05, FLAME_DAMAGE + 3, 0);
        eye.shootTimer = 0.28;
      }
    }
    if (eye.aiTimer <= 0) {
      eye.dashCount += 1;
      const maxDashes = eye.phase === 2 || enraged ? 4 : 2;
      if (eye.dashCount < maxDashes) {
        eye.aiState = 'dash_prepare';
        eye.aiTimer = eye.phase === 2 ? 0.25 : 0.42;
      } else {
        eye.dashCount = 0;
        eye.aiState = eye.phase === 2 ? 'flame_breath' : 'hover';
        eye.aiTimer = eye.phase === 2 ? 2.4 : 2.6;
      }
    }
    return;
  }

  if (eye.aiState === 'dash_prepare') {
    eye.vx *= Math.max(0, 1 - dt * 8);
    eye.vy *= Math.max(0, 1 - dt * 8);
    eye.x += eye.vx * dt;
    eye.y += eye.vy * dt;
    eye.rotation = Math.atan2(center.y - eye.y, center.x - eye.x);
    if (eye.aiTimer <= 0) {
      const dx = center.x - eye.x;
      const dy = center.y - eye.y;
      const d = Math.hypot(dx, dy) || 1;
      const dashSpeed = enraged ? 490 : eye.phase === 2 ? 430 : 340;
      eye.vx = (dx / d) * dashSpeed;
      eye.vy = (dy / d) * dashSpeed;
      eye.aiState = 'dashing';
      eye.aiTimer = eye.phase === 2 ? 0.52 : 0.62;
      callbacks?.onBossRoar?.();
    }
    return;
  }

  // Hover or flame_breath: align beside player and fire cursed flames
  const offsetX = eye.x < center.x ? -160 : 160;
  const desiredX = center.x + offsetX;
  const desiredY = center.y - 36;
  const dx = desiredX - eye.x;
  const dy = desiredY - eye.y;
  const dist = Math.hypot(dx, dy);
  const maxSpeed = enraged ? 330 : eye.phase === 2 ? 245 : 195;
  const desiredSpeed = Math.min(maxSpeed, dist * 3.4);
  const smooth = 1 - Math.exp(-dt * 5);

  eye.vx += ((dist > 1e-5 ? (dx / dist) * desiredSpeed : 0) - eye.vx) * smooth;
  eye.vy += ((dist > 1e-5 ? (dy / dist) * desiredSpeed : 0) - eye.vy) * smooth;
  eye.x += eye.vx * dt;
  eye.y += eye.vy * dt;
  eye.rotation = Math.atan2(center.y - eye.y, center.x - eye.x);

  eye.shootTimer -= dt;
  if (eye.shootTimer <= 0) {
    if (eye.phase === 2 || eye.aiState === 'flame_breath') {
      fireTwinProjectile(state, eye, center.x, center.y, 'cursed_flame', FLAME_SPEED * 1.15, FLAME_DAMAGE + 4, -0.08);
      fireTwinProjectile(state, eye, center.x, center.y, 'cursed_flame', FLAME_SPEED * 1.15, FLAME_DAMAGE + 4, 0.08);
      eye.shootTimer = 0.42;
    } else {
      fireTwinProjectile(state, eye, center.x, center.y, 'cursed_flame', FLAME_SPEED, FLAME_DAMAGE, 0);
      eye.shootTimer = 1.15;
    }
    callbacks?.onSpawnParticle?.(eye.x, eye.y, '#22c55e', 4);
  }

  if (eye.aiTimer <= 0) {
    eye.aiState = 'dash_prepare';
    eye.aiTimer = eye.phase === 2 ? 0.28 : 0.45;
  }
}

export function updateTwinsBoss(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const twins = state.twinsBoss;
  if (!twins?.active) return;

  const eyes: TwinEyeState[] = [twins.retinazer, twins.spazmatism];
  for (const eye of eyes) {
    eye.invulnTimer = Math.max(0, eye.invulnTimer - dt);
  }

  const player = state.player;
  const center = playerCenter(state);
  if (player.dead) {
    for (const eye of eyes) {
      if (!eye.alive) continue;
      eye.y -= 240 * dt;
    }
    const anyClose = eyes.some(
      (e) => e.alive && Math.hypot(e.x - center.x, e.y - center.y) <= 440,
    );
    if (!anyClose) {
      twins.active = false;
      twins.retinazer.alive = false;
      twins.spazmatism.alive = false;
      callbacks?.onStatusMessage?.('双子魔眼消失在夜空中…');
    }
    return;
  }

  const enraged = state.time.dayTime < 0.6;
  if (twins.retinazer.alive) {
    updateRetinazer(state, twins.retinazer, dt, enraged, callbacks);
  }
  if (twins.spazmatism.alive) {
    updateSpazmatism(state, twins.spazmatism, dt, enraged, callbacks);
  }

  // Contact damage
  const px = player.x;
  const py = player.y;
  const pw = player.width;
  const ph = player.height;
  for (const eye of eyes) {
    if (!eye.alive) continue;
    const closestX = Math.max(px, Math.min(eye.x, px + pw));
    const closestY = Math.max(py, Math.min(eye.y, py + ph));
    if (Math.hypot(eye.x - closestX, eye.y - closestY) <= eye.radius) {
      const knockX = center.x < eye.x ? -240 : 240;
      const dmg = enraged ? 999 : eye.damage;
      damagePlayer(state, dmg, knockX, callbacks);
    }
  }
}
