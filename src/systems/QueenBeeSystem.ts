import type { GameState, ItemId, QueenBeeState } from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

const QUEEN_BEE_NAME = '蜂后';
const QUEEN_BEE_HP = 760;
const QUEEN_BEE_RADIUS = 30;
const QUEEN_BEE_DAMAGE = 24;
const ENRAGE_HP_RATIO = 0.45;
const INVULN_DURATION = 0.14;

const HOVER_HEIGHT = 140;
const HOVER_SWAY_X = 115;
const HOVER_SWAY_Y = 22;
const HOVER_INITIAL_TIME = 2.6;
const HOVER_RETURN_TIME = 3.0;
const HOVER_SPEED = 215;
const HOVER_SPEED_ENRAGED = 280;

const STINGER_DAMAGE = 18;
const STINGER_SPEED = 330;
const STINGER_LIFE = 2.8;
const STINGER_INTERVAL = 0.95;
const STINGER_INTERVAL_ENRAGED = 0.62;
const STINGER_FAN_HALF_ANGLE = 0.14;

const CHARGE_PREPARE_INITIAL_TIME = 0.55;
const CHARGE_PREPARE_CHAIN_TIME = 0.42;
const CHARGE_PULLBACK_X = 240;
const CHARGE_PREPARE_SPEED = 350;
const CHARGE_PREPARE_SPEED_ENRAGED = 440;

const CHARGE_DURATION = 0.72;
const CHARGE_SPEED = 440;
const CHARGE_SPEED_ENRAGED = 540;
const CHARGE_COUNT_NORMAL = 3;
const CHARGE_COUNT_ENRAGED = 4;

const MAX_TRAIL = 24;
const TRAIL_ALPHA_DECAY = 3.0;

/** Tracks figure-8 hover phase per GameState without polluting state shape. */
const hoverClocks = new WeakMap<GameState, number>();

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function steerToward(
  qb: QueenBeeState,
  targetX: number,
  targetY: number,
  maxSpeed: number,
  responsiveness: number,
  dt: number,
): void {
  const dx = targetX - qb.x;
  const dy = targetY - qb.y;
  const dist = Math.hypot(dx, dy);
  const desiredSpeed = dist > 1e-6 ? Math.min(maxSpeed, dist * 4.2) : 0;
  const desiredVx = dist > 1e-6 ? (dx / dist) * desiredSpeed : 0;
  const desiredVy = dist > 1e-6 ? (dy / dist) * desiredSpeed : 0;
  const smoothing = 1 - Math.exp(-dt * responsiveness);

  qb.vx += (desiredVx - qb.vx) * smoothing;
  qb.vy += (desiredVy - qb.vy) * smoothing;
  qb.x += qb.vx * dt;
  qb.y += qb.vy * dt;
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
    vx: (Math.random() - 0.5) * 90,
    vy: -95 - Math.random() * 50,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function fireStingerVolley(
  state: GameState,
  qb: QueenBeeState,
  targetX: number,
  targetY: number,
  callbacks?: BossCallbacks,
): void {
  const baseAngle = Math.atan2(targetY - qb.y, targetX - qb.x);
  const angles = qb.enraged
    ? [baseAngle - STINGER_FAN_HALF_ANGLE, baseAngle + STINGER_FAN_HALF_ANGLE]
    : [baseAngle];

  const muzzleOffset = qb.radius * 0.85;
  for (const angle of angles) {
    const mx = qb.x + Math.cos(angle) * muzzleOffset;
    const my = qb.y + Math.sin(angle) * muzzleOffset;
    state.projectiles.push({
      id: state.nextEntityId,
      x: mx,
      y: my,
      vx: Math.cos(angle) * STINGER_SPEED,
      vy: Math.sin(angle) * STINGER_SPEED,
      damage: STINGER_DAMAGE,
      fromPlayer: false,
      life: STINGER_LIFE,
      kind: 'bee_stinger',
      color: '#facc15',
    });
    state.nextEntityId += 1;
    callbacks?.onSpawnParticle?.(mx, my, '#fde047', 4);
  }
}

export function createInitialQueenBee(): QueenBeeState {
  return {
    active: false,
    name: QUEEN_BEE_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: QUEEN_BEE_RADIUS,
    hp: QUEEN_BEE_HP,
    maxHp: QUEEN_BEE_HP,
    damage: QUEEN_BEE_DAMAGE,
    facing: 1,
    enraged: false,
    aiState: 'hover_bees',
    aiTimer: 0,
    chargeCount: 0,
    chargeDir: 1,
    shootTimer: 0,
    wingPhase: 0,
    invulnTimer: 0,
    trail: [],
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonQueenBee(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  const qb = state.queenBee ?? createInitialQueenBee();
  if (qb.active) {
    callbacks?.onStatusMessage?.('蜂后已经降临！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'abeemination', 1)) {
    callbacks?.onStatusMessage?.('憎恶之蜂不足，无法召唤蜂后');
    return false;
  }

  const centerX = playerCenterX(state);
  const spawnX = centerX + state.player.facing * 120;
  const spawnY = Math.max(48, state.player.y - 160);
  const faceDir: 1 | -1 = spawnX > centerX ? -1 : 1;

  qb.active = true;
  qb.name = QUEEN_BEE_NAME;
  qb.x = spawnX;
  qb.y = spawnY;
  qb.vx = 0;
  qb.vy = 0;
  qb.radius = QUEEN_BEE_RADIUS;
  qb.hp = QUEEN_BEE_HP;
  qb.maxHp = QUEEN_BEE_HP;
  qb.damage = QUEEN_BEE_DAMAGE;
  qb.facing = faceDir;
  qb.enraged = false;
  qb.aiState = 'hover_bees';
  qb.aiTimer = HOVER_INITIAL_TIME;
  qb.chargeCount = 0;
  qb.chargeDir = faceDir;
  qb.shootTimer = 0.7;
  qb.wingPhase = 0;
  qb.invulnTimer = 0;
  qb.trail = [];

  state.queenBee = qb;
  hoverClocks.delete(state);

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.6, 8);
  callbacks?.onSpawnParticle?.(qb.x, qb.y, '#f59e0b', 30);
  callbacks?.onSpawnParticle?.(qb.x, qb.y, '#fde047', 20);
  callbacks?.onStatusMessage?.('蜂后苏醒了！小心高速横冲与毒针齐射！');
  return true;
}

export function damageQueenBee(
  state: GameState,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const qb = state.queenBee;
  if (!qb?.active || qb.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  qb.hp = Math.max(0, qb.hp - applied);
  qb.invulnTimer = INVULN_DURATION;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(qb.x, qb.y, '#f59e0b', 9);
  callbacks?.onSpawnParticle?.(qb.x, qb.y, '#fde047', 5);
  callbacks?.onFloatingText?.(
    qb.x,
    qb.y - qb.radius - 6,
    `-${applied}`,
    '#fde047',
  );

  if (qb.hp > 0 && qb.hp <= qb.maxHp * ENRAGE_HP_RATIO && !qb.enraged) {
    qb.enraged = true;
    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.45, 7);
    callbacks?.onSpawnParticle?.(qb.x, qb.y, '#f97316', 28);
    callbacks?.onSpawnParticle?.(qb.x, qb.y, '#fde047', 18);
    callbacks?.onStatusMessage?.('蜂后陷入狂暴！冲锋与毒针更加迅猛！');
  }

  if (qb.hp <= 0) {
    qb.hp = 0;
    qb.active = false;
    qb.defeated = true;
    qb.defeatedCount += 1;
    qb.trail = [];
    state.queenBeeVictoryShown = true;

    state.player.coins = (state.player.coins ?? 0) + 180;
    spawnReward(state, qb.x - 18, qb.y, 'bee_gun', 1, callbacks);
    spawnReward(state, qb.x + 18, qb.y - 4, 'honey_comb', 1, callbacks);
    spawnReward(state, qb.x, qb.y + 10, 'healing_potion', 3, callbacks);

    callbacks?.onSpawnParticle?.(qb.x, qb.y, '#fbbf24', 44);
    callbacks?.onSpawnParticle?.(qb.x, qb.y, '#f97316', 32);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.8, 10);
    callbacks?.onStatusMessage?.('击败蜂后！获得蜂枪与蜂巢饰品！');
  }

  return true;
}

export function updateQueenBee(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const qb = state.queenBee;
  if (!qb?.active) {
    return;
  }

  const player = state.player;
  if (player.dead) {
    qb.vx = 0;
    qb.vy = -180;
    qb.y += qb.vy * dt;
    qb.active = false;
    qb.trail = [];
    callbacks?.onStatusMessage?.('蜂后振翅飞回了丛林蜂巢…');
    return;
  }

  qb.invulnTimer = Math.max(0, qb.invulnTimer - dt);
  qb.wingPhase += dt * (qb.enraged ? 38 : 26);

  for (const ghost of qb.trail) {
    ghost.alpha -= dt * TRAIL_ALPHA_DECAY;
  }
  qb.trail = qb.trail.filter((ghost) => ghost.alpha > 0);

  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);

  switch (qb.aiState) {
    case 'hover_bees': {
      const clock = (hoverClocks.get(state) ?? 0) + dt;
      hoverClocks.set(state, clock);

      const targetX = centerX + Math.sin(clock * 2.0) * HOVER_SWAY_X;
      const targetY =
        centerY - HOVER_HEIGHT + Math.sin(clock * 4.0) * HOVER_SWAY_Y;
      const speed = qb.enraged ? HOVER_SPEED_ENRAGED : HOVER_SPEED;
      steerToward(qb, targetX, targetY, speed, 5.2, dt);
      qb.facing = centerX >= qb.x ? 1 : -1;

      qb.shootTimer -= dt;
      if (qb.shootTimer <= 0) {
        fireStingerVolley(state, qb, centerX, centerY, callbacks);
        qb.shootTimer = qb.enraged
          ? STINGER_INTERVAL_ENRAGED
          : STINGER_INTERVAL;
      }

      qb.aiTimer -= dt;
      if (qb.aiTimer <= 0) {
        qb.aiState = 'charge_prepare';
        qb.chargeCount = qb.enraged
          ? CHARGE_COUNT_ENRAGED
          : CHARGE_COUNT_NORMAL;
        qb.chargeDir = qb.x < centerX ? 1 : -1;
        qb.facing = qb.chargeDir;
        qb.aiTimer = CHARGE_PREPARE_INITIAL_TIME;
      }
      break;
    }

    case 'charge_prepare': {
      const targetX = centerX - qb.chargeDir * CHARGE_PULLBACK_X;
      const targetY = centerY;
      const speed = qb.enraged
        ? CHARGE_PREPARE_SPEED_ENRAGED
        : CHARGE_PREPARE_SPEED;
      steerToward(qb, targetX, targetY, speed, 8.5, dt);
      qb.facing = qb.chargeDir;

      qb.aiTimer -= dt;
      if (qb.aiTimer <= 0) {
        qb.aiState = 'charging';
        qb.aiTimer = CHARGE_DURATION;
        qb.vx =
          qb.chargeDir * (qb.enraged ? CHARGE_SPEED_ENRAGED : CHARGE_SPEED);
        qb.vy = 0;
        qb.facing = qb.chargeDir;
        callbacks?.onBossRoar?.();
        callbacks?.onScreenShake?.(0.22, 4);
        callbacks?.onSpawnParticle?.(qb.x, qb.y, '#fbbf24', 10);
      }
      break;
    }

    case 'charging': {
      qb.x += qb.vx * dt;
      qb.y += qb.vy * dt;
      qb.facing = qb.chargeDir;

      qb.trail.push({ x: qb.x, y: qb.y, alpha: 0.65 });
      if (qb.trail.length > MAX_TRAIL) {
        qb.trail.shift();
      }

      qb.aiTimer -= dt;
      if (qb.aiTimer <= 0) {
        qb.chargeCount -= 1;
        if (qb.chargeCount > 0) {
          qb.chargeDir = qb.chargeDir === 1 ? -1 : 1;
          qb.facing = qb.chargeDir;
          qb.aiState = 'charge_prepare';
          qb.aiTimer = CHARGE_PREPARE_CHAIN_TIME;
        } else {
          qb.aiState = 'hover_bees';
          qb.aiTimer = HOVER_RETURN_TIME;
          qb.shootTimer = qb.enraged ? 0.5 : 0.7;
          qb.vx *= 0.35;
          qb.vy = 0;
        }
      }
      break;
    }
  }

  // Contact damage check across all AI states
  if (
    circleIntersectsRect(
      qb.x,
      qb.y,
      qb.radius,
      player.x,
      player.y,
      player.width,
      player.height,
    )
  ) {
    const knockbackX = centerX < qb.x ? -280 : 280;
    damagePlayer(state, qb.damage, knockbackX, callbacks);
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawIridescentWing(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  flapAngle: number,
  scale: number,
  isFront: boolean,
  enraged: boolean,
): void {
  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(flapAngle);
  ctx.scale(scale, scale);

  // Upper primary wing blade
  const grad = ctx.createLinearGradient(-4, -36, 18, 6);
  if (enraged) {
    grad.addColorStop(0, isFront ? 'rgba(254, 249, 195, 0.78)' : 'rgba(253, 224, 71, 0.52)');
    grad.addColorStop(0.55, isFront ? 'rgba(251, 146, 60, 0.42)' : 'rgba(245, 158, 11, 0.28)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
  } else {
    grad.addColorStop(0, isFront ? 'rgba(224, 242, 254, 0.76)' : 'rgba(186, 230, 253, 0.52)');
    grad.addColorStop(0.5, isFront ? 'rgba(254, 240, 138, 0.44)' : 'rgba(253, 224, 71, 0.26)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.14)');
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-18, -14, -26, -34, -8, -42);
  ctx.bezierCurveTo(6, -46, 18, -26, 8, -4);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = isFront
    ? 'rgba(255, 251, 235, 0.85)'
    : 'rgba(224, 242, 254, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Wing veins
  ctx.strokeStyle = isFront
    ? 'rgba(254, 240, 138, 0.52)'
    : 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.quadraticCurveTo(-8, -18, -10, -34);
  ctx.moveTo(-2, -6);
  ctx.quadraticCurveTo(4, -20, 4, -32);
  ctx.moveTo(-6, -15);
  ctx.lineTo(-16, -24);
  ctx.stroke();

  // Secondary smaller lower wing lobe
  ctx.fillStyle = isFront
    ? 'rgba(254, 249, 195, 0.46)'
    : 'rgba(224, 242, 254, 0.3)';
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.bezierCurveTo(-16, -4, -24, -14, -14, -20);
  ctx.bezierCurveTo(-6, -22, 0, -10, -2, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export function drawQueenBee(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const qb = state.queenBee;
  if (!qb?.active) {
    return;
  }

  const camera = state.camera;
  const pad = qb.radius + 120;
  if (
    qb.x + pad < camera.x ||
    qb.x - pad > camera.x + camera.width ||
    qb.y + pad < camera.y ||
    qb.y - pad > camera.y + camera.height
  ) {
    return;
  }

  const r = Math.max(22, qb.radius);
  const pulse = 0.86 + Math.sin(now * 0.008) * 0.14;
  const charging = qb.aiState === 'charging';
  const preparing = qb.aiState === 'charge_prepare';

  // 1. Charge afterimage trail
  for (const ghost of qb.trail) {
    const a = clamp01(ghost.alpha) * 0.52;
    if (a <= 0.01) {
      continue;
    }
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.scale(qb.facing, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = qb.enraged ? '#f97316' : '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(-r * 0.12, 0, r * 1.12, r * 0.72, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(r * 0.65, -r * 0.12, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Golden-amber ambient aura
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraRadius = r * (charging ? 2.15 : qb.enraged ? 1.95 : 1.7);
  const aura = ctx.createRadialGradient(
    qb.x,
    qb.y,
    r * 0.25,
    qb.x,
    qb.y,
    auraRadius,
  );
  if (qb.enraged) {
    aura.addColorStop(0, `rgba(251, 146, 60, ${0.34 * pulse})`);
    aura.addColorStop(0.55, `rgba(245, 158, 11, ${0.18 * pulse})`);
    aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
  } else {
    aura.addColorStop(0, `rgba(254, 240, 138, ${0.28 * pulse})`);
    aura.addColorStop(0.55, `rgba(245, 158, 11, ${0.14 * pulse})`);
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
  }
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(qb.x, qb.y, auraRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Main articulated Queen Bee body (faces +X locally)
  ctx.save();
  ctx.translate(qb.x, qb.y);
  const bodyTilt = charging
    ? 0.08 * qb.facing
    : Math.sin(now * 0.005) * 0.05;
  ctx.rotate(bodyTilt);
  ctx.scale(qb.facing, 1);

  const wingFlapA = Math.sin(qb.wingPhase) * 0.52;
  const wingFlapB = Math.sin(qb.wingPhase + 0.55) * 0.46;

  // Rear iridescent wing
  drawIridescentWing(
    ctx,
    -r * 0.06,
    -r * 0.34,
    -0.36 + wingFlapB,
    0.94,
    false,
    qb.enraged,
  );

  // Articulated sharp venomous stinger at rear of abdomen
  ctx.save();
  ctx.translate(-r * 1.18, r * 0.26);
  ctx.rotate(0.28);
  const stingerGrad = ctx.createLinearGradient(0, -4, -r * 0.55, 2);
  stingerGrad.addColorStop(0, '#451a03');
  stingerGrad.addColorStop(0.55, '#1c1917');
  stingerGrad.addColorStop(1, qb.enraged ? '#ef4444' : '#facc15');
  ctx.fillStyle = stingerGrad;
  ctx.beginPath();
  ctx.moveTo(4, -5);
  ctx.lineTo(-r * 0.58, 0);
  ctx.lineTo(4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  // Striped honey-gold & obsidian-black abdomen
  ctx.save();
  ctx.translate(-r * 0.42, r * 0.14);
  ctx.rotate(-0.18);

  const abdomenPath = (): void => {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.88, r * 0.58, 0, 0, Math.PI * 2);
  };

  const abGrad = ctx.createRadialGradient(
    -r * 0.15,
    -r * 0.25,
    r * 0.08,
    0,
    0,
    r * 0.95,
  );
  abGrad.addColorStop(0, '#fef08a');
  abGrad.addColorStop(0.42, '#f59e0b');
  abGrad.addColorStop(0.82, '#b45309');
  abGrad.addColorStop(1, '#451a03');

  abdomenPath();
  ctx.fillStyle = abGrad;
  ctx.fill();

  // Clip stripes inside abdomen silhouette
  ctx.save();
  abdomenPath();
  ctx.clip();

  ctx.fillStyle = '#0f172a';
  const stripePositions = [-r * 0.52, -r * 0.14, r * 0.24];
  for (const sx of stripePositions) {
    ctx.beginPath();
    ctx.ellipse(sx, 0, r * 0.12, r * 0.68, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Subtle amber rim next to each obsidian band
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx + r * 0.11, -r * 0.52);
    ctx.quadraticCurveTo(sx + r * 0.18, 0, sx + r * 0.08, r * 0.52);
    ctx.stroke();
  }

  // Dorsal glossy specular highlight
  ctx.fillStyle = 'rgba(255, 251, 235, 0.34)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.05, -r * 0.3, r * 0.56, r * 0.14, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Abdomen outer chitin contour
  abdomenPath();
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Segmented insect legs tucked beneath thorax
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i += 1) {
    const lx = -r * 0.08 + i * r * 0.24;
    const ly = r * 0.34;
    const sway = Math.sin(qb.wingPhase * 0.25 + i) * 2.5;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx - 4, ly + 11);
    ctx.lineTo(lx - 11 + sway, ly + 18);
    ctx.stroke();
  }

  // Armored golden thorax
  const thoraxGrad = ctx.createRadialGradient(
    r * 0.2,
    -r * 0.24,
    r * 0.08,
    r * 0.22,
    0,
    r * 0.62,
  );
  thoraxGrad.addColorStop(0, '#fef9c3');
  thoraxGrad.addColorStop(0.45, '#f59e0b');
  thoraxGrad.addColorStop(0.85, '#92400e');
  thoraxGrad.addColorStop(1, '#1c1917');
  ctx.fillStyle = thoraxGrad;
  ctx.beginPath();
  ctx.ellipse(r * 0.22, -r * 0.02, r * 0.48, r * 0.44, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Dark obsidian collar band across thorax
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(r * 0.2, -r * 0.02, r * 0.38, -Math.PI * 0.55, Math.PI * 0.45);
  ctx.stroke();

  // Front iridescent wing (drawn over thorax shoulder for 3D overlap)
  drawIridescentWing(
    ctx,
    r * 0.14,
    -r * 0.34,
    -0.12 + wingFlapA,
    1.04,
    true,
    qb.enraged,
  );

  // Head
  const headX = r * 0.68;
  const headY = -r * 0.1;
  const headGrad = ctx.createRadialGradient(
    headX - 3,
    headY - 6,
    2,
    headX,
    headY,
    r * 0.44,
  );
  headGrad.addColorStop(0, '#fef08a');
  headGrad.addColorStop(0.55, '#d97706');
  headGrad.addColorStop(1, '#451a03');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(headX, headY, r * 0.38, r * 0.36, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Mandibles
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.moveTo(headX + r * 0.24, headY + r * 0.2);
  ctx.lineTo(headX + r * 0.44, headY + r * 0.34);
  ctx.lineTo(headX + r * 0.14, headY + r * 0.34);
  ctx.closePath();
  ctx.fill();

  // Curved antennae
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(headX + r * 0.1, headY - r * 0.26);
  ctx.quadraticCurveTo(headX + r * 0.36, headY - r * 0.62, headX + r * 0.56, headY - r * 0.48);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(headX + r * 0.56, headY - r * 0.48, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Ornate golden crown crest on head
  ctx.save();
  ctx.translate(headX - r * 0.04, headY - r * 0.32);
  ctx.rotate(-0.18);
  const crownGrad = ctx.createLinearGradient(0, -14, 0, 2);
  crownGrad.addColorStop(0, '#fef9c3');
  crownGrad.addColorStop(0.5, '#facc15');
  crownGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.moveTo(-10, 2);
  ctx.lineTo(-12, -11);
  ctx.lineTo(-4, -5);
  ctx.lineTo(0, -15);
  ctx.lineTo(4, -5);
  ctx.lineTo(11, -10);
  ctx.lineTo(9, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Crown centerpiece ruby gem
  ctx.fillStyle = qb.enraged ? '#ef4444' : '#f43f5e';
  ctx.beginPath();
  ctx.arc(0, -3.5, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe4e6';
  ctx.beginPath();
  ctx.arc(-0.7, -4.3, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Glowing crimson/amber compound eye
  const eyeX = headX + r * 0.16;
  const eyeY = headY - r * 0.02;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const eyeGlow = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, r * 0.34);
  if (qb.enraged || charging || preparing) {
    eyeGlow.addColorStop(0, 'rgba(254, 242, 242, 0.95)');
    eyeGlow.addColorStop(0.45, 'rgba(239, 68, 68, 0.85)');
    eyeGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
  } else {
    eyeGlow.addColorStop(0, 'rgba(254, 249, 195, 0.9)');
    eyeGlow.addColorStop(0.5, 'rgba(249, 115, 22, 0.72)');
    eyeGlow.addColorStop(1, 'rgba(220, 38, 38, 0)');
  }
  ctx.fillStyle = eyeGlow;
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const eyeGrad = ctx.createRadialGradient(
    eyeX - 2,
    eyeY - 2,
    1,
    eyeX,
    eyeY,
    r * 0.2,
  );
  eyeGrad.addColorStop(0, '#fef2f2');
  eyeGrad.addColorStop(0.42, qb.enraged ? '#ef4444' : '#f97316');
  eyeGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = eyeGrad;
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, r * 0.16, r * 0.21, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Compound eye specular facet glint
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(eyeX - 2, eyeY - 3, 2, 0, Math.PI * 2);
  ctx.fill();

  // Charge prepare telegraph glint
  if (preparing) {
    ctx.save();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(eyeX - 10, eyeY);
    ctx.lineTo(eyeX + 12, eyeY);
    ctx.moveTo(eyeX, eyeY - 10);
    ctx.lineTo(eyeX, eyeY + 10);
    ctx.stroke();
    ctx.restore();
  }

  // v2.25.0 — 16-bit striped bee body with two-frame pixel wings.
  drawBossPixelSprite(
    ctx,
    'queen_bee',
    Math.sin(qb.wingPhase) >= 0 ? 'wing_a' : 'wing_b',
    0,
    0,
    r * 2.75,
    r * 2.3,
    { hitFlash: qb.invulnTimer > 0 },
  );

  // White hit-flash overlay when invulnerable
  if (qb.invulnTimer > 0) {
    ctx.save();
    ctx.globalAlpha = clamp01(qb.invulnTimer / INVULN_DURATION) * 0.65;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-r * 0.1, 0, r * 1.15, r * 0.68, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(headX, headY, r * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export function drawQueenBeeBossBar(
  ctx: CanvasRenderingContext2D,
  qb: QueenBeeState,
  viewWidth: number,
  barWidth: number,
  y: number,
): void {
  const barHeight = 14;
  const x = Math.round((viewWidth - barWidth) / 2);
  const ratio = clamp01(qb.hp / Math.max(1, qb.maxHp));
  const frameColor = qb.enraged
    ? 'rgba(249, 115, 22, 0.96)'
    : 'rgba(250, 204, 21, 0.9)';

  ctx.save();

  // Obsidian-amber chassis backdrop
  ctx.fillStyle = 'rgba(18, 12, 6, 0.92)';
  roundedRect(ctx, x - 10, y - 24, barWidth + 20, 46, 6);
  ctx.fill();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Honeycomb golden corner accents
  ctx.fillStyle = qb.enraged ? '#fb923c' : '#fde047';
  for (const cx of [x - 6, x + barWidth + 6]) {
    ctx.fillRect(cx - 1.5, y - 20, 3, 3);
    ctx.fillRect(cx - 1.5, y + 16, 3, 3);
  }

  // Title
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = qb.enraged ? '#fed7aa' : '#fef08a';
  ctx.fillText(qb.enraged ? `${qb.name} · 狂暴` : qb.name, x, y - 8);

  // HP readout
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fffbeb';
  ctx.fillText(`${Math.ceil(qb.hp)} / ${qb.maxHp}`, x + barWidth, y - 8);

  // Bar track
  ctx.fillStyle = 'rgba(28, 18, 8, 0.9)';
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Honey-gold gradient fill (shifts warmer crimson-amber when enraged)
  if (ratio > 0) {
    const fillWidth = Math.max(1, (barWidth - 2) * ratio);
    const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
    if (qb.enraged) {
      gradient.addColorStop(0, '#991b1b');
      gradient.addColorStop(0.35, '#ea580c');
      gradient.addColorStop(0.7, '#f59e0b');
      gradient.addColorStop(1, '#fef08a');
    } else {
      gradient.addColorStop(0, '#92400e');
      gradient.addColorStop(0.35, '#d97706');
      gradient.addColorStop(0.75, '#facc15');
      gradient.addColorStop(1, '#fef9c3');
    }
    ctx.fillStyle = gradient;
    roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    // Top honey gloss highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
  }

  // Segment ticks & outer border
  ctx.strokeStyle = 'rgba(28, 18, 8, 0.42)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i += 1) {
    const tickX = x + (barWidth * i) / 8;
    ctx.beginPath();
    ctx.moveTo(tickX, y + 2);
    ctx.lineTo(tickX, y + barHeight - 2);
    ctx.stroke();
  }

  ctx.strokeStyle = frameColor;
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.stroke();

  ctx.restore();
}
