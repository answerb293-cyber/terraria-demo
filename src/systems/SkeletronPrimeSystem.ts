import { GRAVITY } from '../constants';
import type {
  GameState,
  ItemId,
  PrimeLimbKind,
  PrimeLimbState,
  SkeletronPrimeState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

const PRIME_NAME = '机械骷髅王';
const PRIME_HP = 1500;
const PRIME_RADIUS = 32;
const PRIME_DAMAGE = 32;
const PRIME_BASE_DEFENSE_MIN = 6; // +3 per alive limb => 18 with all 4 limbs alive
const LIMB_DEFENSE_BONUS = 3;

const HOVER_TIME = 4.0;
const SPIN_TIME = 2.6;
const HOVER_HEIGHT = 175;
const HOVER_SWAY = 145;
const HOVER_SPEED = 235;
const SPIN_SPEED = 250;
const ENRAGE_SPEED = 370;

const MELEE_LUNGE_WINDOW = 0.55;
const MELEE_IDLE_INTERVAL = 1.65;
const MELEE_SPIN_INTERVAL = 1.25;
const SAW_LUNGE_SPEED = 540;
const VICE_LUNGE_SPEED = 590;
const LIMB_RETURN_SPEED = 310;

const LASER_SPEED = 450;
const LASER_DAMAGE = 22;
const LASER_INTERVAL = 1.45;
const LASER_SPIN_INTERVAL = 0.95;

const CANNON_SPEED = 310;
const CANNON_UPWARD_ARC = 135;
const CANNON_DAMAGE = 28;
const CANNON_INTERVAL = 1.85;
const CANNON_SPIN_INTERVAL = 1.3;

const PART_INVULN_TIME = 0.12;

interface LimbBlueprint {
  kind: PrimeLimbKind;
  name: string;
  shortLabel: string;
  side: -1 | 1;
  tier: 0 | 1;
  hp: number;
  damage: number;
  radius: number;
  initialActionTimer: number;
}

const LIMB_BLUEPRINTS: readonly LimbBlueprint[] = [
  {
    kind: 'saw',
    name: '机械锯',
    shortLabel: '锯',
    side: -1,
    tier: 1,
    hp: 320,
    damage: 30,
    radius: 20,
    initialActionTimer: 1.1,
  },
  {
    kind: 'vice',
    name: '机械钳',
    shortLabel: '钳',
    side: 1,
    tier: 1,
    hp: 320,
    damage: 28,
    radius: 20,
    initialActionTimer: 1.8,
  },
  {
    kind: 'laser',
    name: '机械激光炮',
    shortLabel: '激',
    side: 1,
    tier: 0,
    hp: 280,
    damage: 22,
    radius: 18,
    initialActionTimer: 0.9,
  },
  {
    kind: 'cannon',
    name: '机械重炮',
    shortLabel: '炮',
    side: -1,
    tier: 0,
    hp: 280,
    damage: 28,
    radius: 18,
    initialActionTimer: 1.25,
  },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function limbAnchorOffset(
  limb: Pick<PrimeLimbState, 'side' | 'tier'>,
  spinning: boolean,
): { ox: number; oy: number } {
  if (limb.tier === 0) {
    return {
      ox: limb.side * (spinning ? 114 : 96),
      oy: spinning ? -18 : -30,
    };
  }
  return {
    ox: limb.side * (spinning ? 106 : 86),
    oy: spinning ? 48 : 66,
  };
}

function createLimbFromBlueprint(
  bp: LimbBlueprint,
  headX = 0,
  headY = 0,
  alive = true,
): PrimeLimbState {
  const { ox, oy } = limbAnchorOffset(bp, false);
  return {
    kind: bp.kind,
    name: bp.name,
    alive,
    side: bp.side,
    tier: bp.tier,
    x: headX + ox,
    y: headY + oy,
    vx: 0,
    vy: 0,
    radius: bp.radius,
    hp: bp.hp,
    maxHp: bp.hp,
    damage: bp.damage,
    actionTimer: bp.initialActionTimer,
    invulnTimer: 0,
  };
}

function countAliveLimbs(prime: SkeletronPrimeState): number {
  let count = 0;
  for (const limb of prime.limbs) {
    if (limb.alive) {
      count += 1;
    }
  }
  return count;
}

function computeBaseDefense(prime: SkeletronPrimeState): number {
  return PRIME_BASE_DEFENSE_MIN + countAliveLimbs(prime) * LIMB_DEFENSE_BONUS;
}

function computeEffectiveDefense(prime: SkeletronPrimeState): number {
  const base = computeBaseDefense(prime);
  return prime.aiState === 'spin' || prime.aiState === 'enrage' ? base * 2 : base;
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
    vx: (Math.random() - 0.5) * 95,
    vy: -95 - Math.random() * 55,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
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

function movePartToward(
  part: { x: number; y: number; vx: number; vy: number },
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
): void {
  const dx = targetX - part.x;
  const dy = targetY - part.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1e-6) {
    part.vx = 0;
    part.vy = 0;
    return;
  }
  const desiredSpeed = Math.min(speed, distance * 6);
  part.vx = (dx / distance) * desiredSpeed;
  part.vy = (dy / distance) * desiredSpeed;
  part.x += part.vx * dt;
  part.y += part.vy * dt;
}

function moveHeadToward(
  prime: SkeletronPrimeState,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
): void {
  const dx = targetX - prime.x;
  const dy = targetY - prime.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1e-6) {
    prime.vx = 0;
    prime.vy = 0;
    return;
  }
  const desiredSpeed = Math.min(speed, distance * 4);
  const desiredVx = (dx / distance) * desiredSpeed;
  const desiredVy = (dy / distance) * desiredSpeed;
  const smoothing = 1 - Math.exp(-dt * 5.2);
  prime.vx += (desiredVx - prime.vx) * smoothing;
  prime.vy += (desiredVy - prime.vy) * smoothing;
  prime.x += prime.vx * dt;
  prime.y += prime.vy * dt;
}

function firePrimeLaser(
  state: GameState,
  limb: PrimeLimbState,
  targetX: number,
  targetY: number,
  callbacks?: BossCallbacks,
): void {
  const angle = Math.atan2(targetY - limb.y, targetX - limb.x);
  const muzzle = limb.radius + 8;
  const mx = limb.x + Math.cos(angle) * muzzle;
  const my = limb.y + Math.sin(angle) * muzzle;

  state.projectiles.push({
    id: state.nextEntityId,
    x: mx,
    y: my,
    vx: Math.cos(angle) * LASER_SPEED,
    vy: Math.sin(angle) * LASER_SPEED,
    damage: LASER_DAMAGE,
    fromPlayer: false,
    life: 2.6,
    kind: 'twin_laser',
    color: '#f43f5e',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(mx, my, '#f43f5e', 5);
}

function firePrimeBomb(
  state: GameState,
  limb: PrimeLimbState,
  targetX: number,
  targetY: number,
  callbacks?: BossCallbacks,
): void {
  const dx = targetX - limb.x;
  const dy = targetY - limb.y;
  const dist = Math.hypot(dx, dy) || 1;
  const vx = (dx / dist) * CANNON_SPEED;
  const vy = (dy / dist) * CANNON_SPEED - CANNON_UPWARD_ARC;
  const launchAngle = Math.atan2(vy, vx);
  const muzzle = limb.radius + 8;
  const mx = limb.x + Math.cos(launchAngle) * muzzle;
  const my = limb.y + Math.sin(launchAngle) * muzzle;

  state.projectiles.push({
    id: state.nextEntityId,
    x: mx,
    y: my,
    vx,
    vy,
    damage: CANNON_DAMAGE,
    fromPlayer: false,
    life: 3.2,
    kind: 'prime_bomb',
    color: '#f97316',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(mx, my, '#f97316', 7);
  callbacks?.onSpawnParticle?.(mx, my, '#fde047', 4);
}

export function createInitialSkeletronPrime(): SkeletronPrimeState {
  const limbs = LIMB_BLUEPRINTS.map((bp) => createLimbFromBlueprint(bp, 0, 0, true));
  return {
    active: false,
    name: PRIME_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: PRIME_RADIUS,
    hp: PRIME_HP,
    maxHp: PRIME_HP,
    damage: PRIME_DAMAGE,
    defense: PRIME_BASE_DEFENSE_MIN + limbs.length * LIMB_DEFENSE_BONUS, // 18
    aiState: 'hover',
    aiTimer: HOVER_TIME,
    rotation: 0,
    invulnTimer: 0,
    limbs,
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonSkeletronPrime(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean; bypassNightCheck?: boolean },
): boolean {
  const prime = state.skeletronPrime ?? createInitialSkeletronPrime();
  if (prime.active) {
    callbacks?.onStatusMessage?.('机械骷髅王已经降临！');
    return false;
  }

  if (!options?.bypassNightCheck && state.time.dayTime < 0.6) {
    callbacks?.onStatusMessage?.('必须在夜晚才能召唤机械骷髅王！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'mechanical_skull', 1)) {
    callbacks?.onStatusMessage?.('机械骷髅头不足，无法召唤机械骷髅王');
    return false;
  }

  const headX = playerCenterX(state);
  const headY = Math.max(72, state.player.y - 200);

  prime.active = true;
  prime.name = PRIME_NAME;
  prime.x = headX;
  prime.y = headY;
  prime.vx = 0;
  prime.vy = 0;
  prime.radius = PRIME_RADIUS;
  prime.hp = PRIME_HP;
  prime.maxHp = PRIME_HP;
  prime.damage = PRIME_DAMAGE;
  prime.aiState = 'hover';
  prime.aiTimer = HOVER_TIME;
  prime.rotation = 0;
  prime.invulnTimer = 0;
  prime.limbs = LIMB_BLUEPRINTS.map((bp) =>
    createLimbFromBlueprint(bp, headX, headY, true),
  );
  prime.defense = computeEffectiveDefense(prime);

  state.skeletronPrime = prime;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.85, 11);
  callbacks?.onStatusMessage?.('你周围的空气越来越冷…机械骷髅王降临了！');
  callbacks?.onSpawnParticle?.(prime.x, prime.y, '#cbd5e1', 34);
  callbacks?.onSpawnParticle?.(prime.x, prime.y, '#ef4444', 18);
  return true;
}

export function damageSkeletronPrimePart(
  state: GameState,
  part: 'head' | PrimeLimbKind,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const prime = state.skeletronPrime;
  if (!prime?.active) {
    return false;
  }

  if (part !== 'head') {
    const limb = prime.limbs.find((item) => item.kind === part);
    if (!limb || !limb.alive || limb.invulnTimer > 0) {
      return false;
    }

    const applied = Math.max(1, Math.round(damage));
    limb.hp = Math.max(0, limb.hp - applied);
    limb.invulnTimer = PART_INVULN_TIME;

    callbacks?.onHit?.();
    callbacks?.onSpawnParticle?.(limb.x, limb.y, '#cbd5e1', 8);
    callbacks?.onSpawnParticle?.(limb.x, limb.y, '#f97316', 4);
    callbacks?.onFloatingText?.(
      limb.x,
      limb.y - limb.radius - 6,
      `-${applied}`,
      '#fde047',
    );

    if (limb.hp <= 0) {
      limb.hp = 0;
      limb.alive = false;
      prime.defense = computeEffectiveDefense(prime);

      callbacks?.onSpawnParticle?.(limb.x, limb.y, '#f97316', 28);
      callbacks?.onSpawnParticle?.(limb.x, limb.y, '#cbd5e1', 20);
      callbacks?.onSpawnParticle?.(limb.x, limb.y, '#ef4444', 14);
      callbacks?.onScreenShake?.(0.42, 6);
      callbacks?.onStatusMessage?.(
        `机械骷髅王的${limb.name}被打断爆炸！头颅基础防御下降（当前防御 ${prime.defense}）！`,
      );
    }

    return true;
  }

  if (prime.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage - prime.defense));
  prime.hp = Math.max(0, prime.hp - applied);
  prime.invulnTimer = PART_INVULN_TIME;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(prime.x, prime.y, '#ef4444', 10);
  callbacks?.onSpawnParticle?.(prime.x, prime.y, '#e2e8f0', 6);
  callbacks?.onFloatingText?.(
    prime.x,
    prime.y - prime.radius - 6,
    `-${applied}`,
    '#f8fafc',
  );

  if (prime.hp <= 0) {
    prime.hp = 0;
    prime.active = false;
    prime.defeated = true;
    prime.defeatedCount += 1;
    state.primeVictoryShown = true;
    for (const limb of prime.limbs) {
      limb.alive = false;
    }

    state.player.coins = (state.player.coins ?? 0) + 450;
    spawnReward(state, prime.x - 24, prime.y, 'hallowed_bar', 20, callbacks);
    spawnReward(state, prime.x + 20, prime.y - 8, 'soul_of_fright', 10, callbacks);
    spawnReward(state, prime.x, prime.y + 14, 'healing_potion', 4, callbacks);

    callbacks?.onSpawnParticle?.(prime.x, prime.y, '#e2e8f0', 52);
    callbacks?.onSpawnParticle?.(prime.x, prime.y, '#f97316', 36);
    callbacks?.onSpawnParticle?.(prime.x, prime.y, '#facc15', 24);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(1.0, 12);
    callbacks?.onStatusMessage?.(
      '钢铁梦魇终结！机械骷髅王已被摧毁，获得了大量神圣锭与恐惧之魂！',
    );
  }

  return true;
}

export function updateSkeletronPrime(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const prime = state.skeletronPrime;
  if (!prime?.active) {
    return;
  }

  prime.invulnTimer = Math.max(0, prime.invulnTimer - dt);
  for (const limb of prime.limbs) {
    limb.invulnTimer = Math.max(0, limb.invulnTimer - dt);
  }

  // Apply ballistic gravity to active Prime Cannon bombs
  for (const proj of state.projectiles) {
    if (!proj.fromPlayer && proj.kind === 'prime_bomb') {
      proj.vy += GRAVITY * 0.38 * dt;
    }
  }

  const player = state.player;
  if (player.dead) {
    prime.vx = 0;
    prime.vy = -220;
    prime.y += prime.vy * dt;
    for (const limb of prime.limbs) {
      if (limb.alive) {
        limb.y += prime.vy * dt;
      }
    }
    prime.active = false;
    callbacks?.onStatusMessage?.('机械骷髅王升入夜空撤离了…');
    return;
  }

  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);
  const isDay = state.time.dayTime < 0.6;

  if (isDay) {
    if (prime.aiState !== 'enrage') {
      prime.aiState = 'enrage';
      prime.aiTimer = 0;
      callbacks?.onBossRoar?.();
      callbacks?.onStatusMessage?.('黎明已至！机械骷髅王进入致命狂暴旋转！');
    }
    prime.damage = 999;
  } else {
    if (prime.aiState === 'enrage') {
      prime.aiState = 'hover';
      prime.aiTimer = HOVER_TIME;
    }
    prime.damage = PRIME_DAMAGE;

    prime.aiTimer -= dt;
    if (prime.aiTimer <= 0) {
      if (prime.aiState === 'spin') {
        prime.aiState = 'hover';
        prime.aiTimer = HOVER_TIME;
      } else {
        prime.aiState = 'spin';
        prime.aiTimer = SPIN_TIME;
        callbacks?.onBossRoar?.();
      }
    }
  }

  prime.defense = computeEffectiveDefense(prime);

  const spinning = prime.aiState === 'spin' || prime.aiState === 'enrage';
  const enraged = prime.aiState === 'enrage';

  if (prime.aiState === 'hover') {
    const elapsed = HOVER_TIME - Math.max(0, prime.aiTimer);
    const targetX = centerX + Math.sin(elapsed * 2.1) * HOVER_SWAY;
    const targetY = player.y - HOVER_HEIGHT;
    moveHeadToward(prime, targetX, targetY, HOVER_SPEED, dt);
    prime.rotation = Math.sin(elapsed * 2.1) * 0.14;
  } else {
    const chaseSpeed = enraged ? ENRAGE_SPEED : SPIN_SPEED;
    prime.rotation += dt * (enraged ? 26 : 16);
    const dx = centerX - prime.x;
    const dy = centerY - prime.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-6) {
      prime.vx = (dx / dist) * chaseSpeed;
      prime.vy = (dy / dist) * chaseSpeed;
    } else {
      prime.vx = 0;
      prime.vy = 0;
    }
    prime.x += prime.vx * dt;
    prime.y += prime.vy * dt;
  }

  // Update each alive mechanical limb
  for (const limb of prime.limbs) {
    if (!limb.alive) {
      continue;
    }
    const { ox, oy } = limbAnchorOffset(limb, spinning);
    const anchorX = prime.x + ox;
    const anchorY = prime.y + oy;

    if (limb.kind === 'saw' || limb.kind === 'vice') {
      limb.actionTimer -= dt;
      if (limb.actionTimer <= -MELEE_LUNGE_WINDOW) {
        limb.actionTimer = spinning ? MELEE_SPIN_INTERVAL : MELEE_IDLE_INTERVAL;
      }
      const lunging = limb.actionTimer < 0;
      if (lunging) {
        const lungeSpeed =
          limb.kind === 'saw' ? SAW_LUNGE_SPEED : VICE_LUNGE_SPEED;
        movePartToward(limb, centerX, centerY, enraged ? lungeSpeed * 1.25 : lungeSpeed, dt);
      } else {
        // Subtle menacing bob around anchor
        const bobY = Math.sin(limb.actionTimer * 4 + limb.side) * 10;
        movePartToward(limb, anchorX, anchorY + bobY, LIMB_RETURN_SPEED, dt);
      }
    } else if (limb.kind === 'laser') {
      movePartToward(limb, anchorX, anchorY, LIMB_RETURN_SPEED + 40, dt);
      limb.actionTimer -= dt;
      if (limb.actionTimer <= 0) {
        firePrimeLaser(state, limb, centerX, centerY, callbacks);
        limb.actionTimer = enraged
          ? 0.55
          : spinning
            ? LASER_SPIN_INTERVAL
            : LASER_INTERVAL;
      }
    } else if (limb.kind === 'cannon') {
      movePartToward(limb, anchorX, anchorY, LIMB_RETURN_SPEED + 20, dt);
      limb.actionTimer -= dt;
      if (limb.actionTimer <= 0) {
        firePrimeBomb(state, limb, centerX, centerY, callbacks);
        limb.actionTimer = enraged
          ? 0.8
          : spinning
            ? CANNON_SPIN_INTERVAL
            : CANNON_INTERVAL;
      }
    }
  }

  // Contact damage: head
  if (
    circleIntersectsRect(
      prime.x,
      prime.y,
      prime.radius,
      player.x,
      player.y,
      player.width,
      player.height,
    )
  ) {
    const knockbackX = centerX < prime.x ? -290 : 290;
    damagePlayer(state, prime.damage, knockbackX, callbacks);
  }

  // Contact damage: alive limbs
  for (const limb of prime.limbs) {
    if (!limb.alive) {
      continue;
    }
    if (
      circleIntersectsRect(
        limb.x,
        limb.y,
        limb.radius,
        player.x,
        player.y,
        player.width,
        player.height,
      )
    ) {
      const knockbackX = centerX < limb.x ? -250 : 250;
      const dmg = enraged ? 999 : limb.damage;
      damagePlayer(state, dmg, knockbackX, callbacks);
    }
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

function drawSpinAura(
  ctx: CanvasRenderingContext2D,
  prime: SkeletronPrimeState,
  enraged: boolean,
  now: number,
): void {
  const radius = Math.max(24, prime.radius);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Metallic afterimage rings
  for (let ring = 0; ring < 3; ring += 1) {
    const alpha = (enraged ? 0.34 : 0.25) - ring * 0.06;
    ctx.strokeStyle = enraged
      ? `rgba(248, 113, 113, ${Math.max(0.06, alpha)})`
      : ring === 0
        ? `rgba(249, 115, 22, ${Math.max(0.08, alpha)})`
        : `rgba(226, 232, 240, ${Math.max(0.06, alpha)})`;
    ctx.lineWidth = Math.max(1.5, 4.5 - ring * 1.1);
    const start = prime.rotation + ring * 1.45 + now * 0.0012;
    ctx.beginPath();
    ctx.arc(
      prime.x,
      prime.y,
      radius * (1.28 + ring * 0.14),
      start,
      start + Math.PI * 1.35,
    );
    ctx.stroke();
  }

  const aura = ctx.createRadialGradient(
    prime.x,
    prime.y,
    radius * 0.45,
    prime.x,
    prime.y,
    radius * 1.9,
  );
  aura.addColorStop(
    0,
    enraged ? 'rgba(239, 68, 68, 0.22)' : 'rgba(249, 115, 22, 0.16)',
  );
  aura.addColorStop(0.6, 'rgba(148, 163, 184, 0.08)');
  aura.addColorStop(1, 'rgba(148, 163, 184, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(prime.x, prime.y, radius * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHydraulicArm(
  ctx: CanvasRenderingContext2D,
  prime: SkeletronPrimeState,
  limb: PrimeLimbState,
): void {
  const radius = Math.max(24, prime.radius);
  const shoulderX = prime.x + limb.side * radius * (limb.tier === 0 ? 0.56 : 0.44);
  const shoulderY = prime.y + radius * (limb.tier === 0 ? -0.14 : 0.34);

  const dx = limb.x - shoulderX;
  const dy = limb.y - shoulderY;
  const length = Math.hypot(dx, dy);
  if (length < 1) {
    return;
  }

  const nx = -dy / length;
  const ny = dx / length;
  const bendDir = limb.tier === 0 ? -limb.side : limb.side;
  const bend = Math.min(42, length * 0.28) * bendDir;
  const elbowX = (shoulderX + limb.x) / 2 + nx * bend;
  const elbowY = (shoulderY + limb.y) / 2 + ny * bend;

  const segments: Array<[number, number, number, number]> = [
    [shoulderX, shoulderY, elbowX, elbowY],
    [elbowX, elbowY, limb.x, limb.y],
  ];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark steel armor silhouette
  for (const [x1, y1, x2, y2] of segments) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Gunmetal casing
  for (const [x1, y1, x2, y2] of segments) {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Brushed silver hydraulic piston rod + specular line
  for (const [x1, y1, x2, y2] of segments) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1 - 1, y1 - 1);
    ctx.lineTo(x2 - 1, y2 - 1);
    ctx.stroke();
  }

  // Hydraulic actuator cylinders & crimson warning rings at shoulder, elbow, wrist
  const joints: Array<[number, number, number, boolean]> = [
    [shoulderX, shoulderY, 6, false],
    [elbowX, elbowY, 7.2, true],
    [limb.x, limb.y, 5.2, false],
  ];
  for (const [jx, jy, jr, accent] of joints) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(jx, jy, jr + 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(jx, jy, jr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = accent ? '#ef4444' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(jx, jy, jr * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawLimbWeapon(
  ctx: CanvasRenderingContext2D,
  limb: PrimeLimbState,
  targetX: number,
  targetY: number,
  now: number,
): void {
  const r = Math.max(15, limb.radius);
  const aimAngle = Math.atan2(targetY - limb.y, targetX - limb.x);
  const flash = limb.invulnTimer > 0;

  ctx.save();
  ctx.translate(limb.x, limb.y);

  if (limb.kind === 'saw') {
    const lunging = limb.actionTimer < 0;
    const spinRate = lunging ? 0.036 : 0.02;
    const bladeAngle = now * spinRate;

    if (lunging) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.9);
      glow.addColorStop(0, 'rgba(249, 115, 22, 0.38)');
      glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // High-speed serrated silver circular saw blade
    ctx.save();
    ctx.rotate(bladeAngle);
    const teeth = 12;
    const outerR = r * 1.18;
    const innerR = r * 0.84;
    ctx.beginPath();
    for (let i = 0; i < teeth; i += 1) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.38) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.72) / teeth) * Math.PI * 2;
      if (i === 0) {
        ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      } else {
        ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      }
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      ctx.lineTo(Math.cos(a2) * innerR, Math.sin(a2) * innerR);
    }
    ctx.closePath();

    const bladeGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, outerR);
    bladeGrad.addColorStop(0, '#f8fafc');
    bladeGrad.addColorStop(0.55, '#cbd5e1');
    bladeGrad.addColorStop(1, lunging ? '#fb923c' : '#64748b');
    ctx.fillStyle = flash ? '#fef2f2' : bladeGrad;
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Steel blade guard housing + red axle bolt
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.19, 0, Math.PI * 2);
    ctx.fill();
  } else if (limb.kind === 'vice') {
    const lunging = limb.actionTimer < 0;
    const jawOpen = lunging
      ? 0.52
      : 0.24 + 0.18 * Math.abs(Math.sin(now * 0.007));

    ctx.rotate(aimAngle);

    // Upper & lower articulated steel pincer jaws
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * jawOpen);
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, dir * 3);
      ctx.lineTo(r * 0.62, dir * r * 0.62);
      ctx.lineTo(r * 1.25, dir * r * 0.18);
      ctx.lineTo(r * 0.72, dir * r * 0.14);
      ctx.lineTo(r * 0.45, dir * r * 0.3);
      ctx.lineTo(r * 0.12, dir * r * 0.14);
      ctx.closePath();

      ctx.fillStyle = flash ? '#fef2f2' : '#cbd5e1';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner serrated blade highlight
      ctx.strokeStyle = lunging ? '#f97316' : '#f8fafc';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(r * 0.25, dir * r * 0.18);
      ctx.lineTo(r * 1.12, dir * r * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    // Hydraulic wrist hub
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(-r * 0.1, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = lunging ? '#ef4444' : '#f97316';
    ctx.beginPath();
    ctx.arc(-r * 0.1, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (limb.kind === 'laser') {
    ctx.rotate(aimAngle);
    const pulse = 0.65 + 0.35 * Math.sin(now * 0.015);

    // Barrel body
    ctx.fillStyle = flash ? '#fef2f2' : '#475569';
    roundedRect(ctx, -r * 0.65, -r * 0.42, r * 1.55, r * 0.84, 4);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Brushed metallic upper casing
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-r * 0.5, -r * 0.28, r * 1.2, r * 0.24);

    // Glowing crimson laser coils
    for (const cx of [-r * 0.2, r * 0.15, r * 0.5]) {
      ctx.fillStyle = `rgba(244, 63, 94, ${0.7 + 0.3 * pulse})`;
      ctx.fillRect(cx, -r * 0.34, 4, r * 0.68);
    }

    // Focusing muzzle emitter & red lens glow
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(r * 0.86, -r * 0.32, r * 0.38, r * 0.64);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(r * 0.86, -r * 0.32, r * 0.38, r * 0.64);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const emitter = ctx.createRadialGradient(
      r * 1.24,
      0,
      1,
      r * 1.24,
      0,
      r * 0.72,
    );
    emitter.addColorStop(0, `rgba(255, 228, 230, ${0.95 * pulse})`);
    emitter.addColorStop(0.4, `rgba(244, 63, 94, ${0.75 * pulse})`);
    emitter.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = emitter;
    ctx.beginPath();
    ctx.arc(r * 1.24, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Heavy black-steel mortar cannon
    ctx.rotate(aimAngle);
    const heat = 0.65 + 0.35 * Math.sin(now * 0.011);

    // Breech block
    ctx.fillStyle = flash ? '#fef2f2' : '#1e293b';
    roundedRect(ctx, -r * 0.78, -r * 0.6, r * 1.35, r * 1.2, 5);
    ctx.fill();
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Wide-bore heavy mortar barrel
    ctx.fillStyle = '#334155';
    ctx.fillRect(r * 0.32, -r * 0.5, r * 0.82, r * 1.0);
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 2;
    ctx.strokeRect(r * 0.32, -r * 0.5, r * 0.82, r * 1.0);

    // Steel reinforcing collar bands
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-r * 0.25, -r * 0.62, 5, r * 1.24);
    ctx.fillRect(r * 0.94, -r * 0.56, 6, r * 1.12);

    // Molten orange core inside barrel mouth
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.ellipse(r * 1.14, 0, 4.5, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(249, 115, 22, ${0.75 + 0.25 * heat})`;
    ctx.beginPath();
    ctx.ellipse(r * 1.13, 0, 2.8, r * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // v2.25.0 — pixel weapon heads: saw / vice / laser / cannon.
  drawBossPixelSprite(
    ctx,
    'skeletron_prime',
    limb.kind,
    0,
    0,
    r * 2.3,
    r * 2.3,
    { hitFlash: flash },
  );

  ctx.restore();
}

function drawPrimeSkullHead(
  ctx: CanvasRenderingContext2D,
  prime: SkeletronPrimeState,
  spinning: boolean,
  enraged: boolean,
  now: number,
): void {
  const r = Math.max(24, prime.radius);
  const flash = prime.invulnTimer > 0;
  const eyePulse = 0.75 + 0.25 * Math.sin(now * 0.018);

  ctx.save();
  ctx.translate(prime.x, prime.y);
  ctx.rotate(prime.rotation);

  // Deployed razor-sharp steel spikes during spin / enrage
  if (spinning) {
    const spikeCount = 8;
    const spikeLen = enraged ? r * 0.72 : r * 0.56;
    for (let i = 0; i < spikeCount; i += 1) {
      const angle = (i / spikeCount) * Math.PI * 2;
      ctx.save();
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(r * 0.76, -6.5);
      ctx.lineTo(r + spikeLen, 0);
      ctx.lineTo(r * 0.76, 6.5);
      ctx.closePath();

      const spikeGrad = ctx.createLinearGradient(r * 0.75, 0, r + spikeLen, 0);
      spikeGrad.addColorStop(0, '#64748b');
      spikeGrad.addColorStop(0.55, '#e2e8f0');
      spikeGrad.addColorStop(1, enraged ? '#ef4444' : '#f97316');
      ctx.fillStyle = spikeGrad;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Lower articulated steel jaw
  ctx.fillStyle = flash ? '#fef2f2' : '#94a3b8';
  roundedRect(ctx, -r * 0.54, r * 0.34, r * 1.08, r * 0.58, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Main cold-silver armored cranium
  const steelGrad = ctx.createRadialGradient(
    -r * 0.28,
    -r * 0.35,
    r * 0.1,
    0,
    0,
    r * 1.15,
  );
  if (flash) {
    steelGrad.addColorStop(0, '#ffffff');
    steelGrad.addColorStop(1, '#fecaca');
  } else {
    steelGrad.addColorStop(0, '#f8fafc');
    steelGrad.addColorStop(0.45, '#cbd5e1');
    steelGrad.addColorStop(0.82, '#64748b');
    steelGrad.addColorStop(1, '#334155');
  }
  ctx.fillStyle = steelGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.08, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Armored forehead plate seam lines & steel rivets
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92);
  ctx.lineTo(0, -r * 0.32);
  ctx.moveTo(-r * 0.64, -r * 0.44);
  ctx.lineTo(r * 0.64, -r * 0.44);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  for (const [rx, ry] of [
    [-r * 0.42, -r * 0.62],
    [r * 0.42, -r * 0.62],
    [-r * 0.72, -r * 0.1],
    [r * 0.72, -r * 0.1],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Metallic teeth grill
  ctx.fillStyle = '#020617';
  ctx.fillRect(-r * 0.42, r * 0.44, r * 0.84, r * 0.32);
  ctx.fillStyle = '#e2e8f0';
  const teethCount = 5;
  const toothGap = (r * 0.8) / teethCount;
  for (let t = 0; t < teethCount; t += 1) {
    const tx = -r * 0.38 + t * toothGap;
    ctx.fillRect(tx, r * 0.46, toothGap * 0.68, r * 0.28);
  }

  // Hollow pitch-black eye sockets + glowing crimson cybernetic pupils
  for (const side of [-1, 1]) {
    const ex = side * r * 0.36;
    const ey = -r * 0.06;

    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.25, r * 0.21, side * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Glowing crimson pupil
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const eyeGlow = ctx.createRadialGradient(ex, ey, 1, ex, ey, r * 0.26);
    eyeGlow.addColorStop(0, `rgba(254, 242, 242, ${eyePulse})`);
    eyeGlow.addColorStop(0.45, `rgba(239, 68, 68, ${0.95 * eyePulse})`);
    eyeGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.095, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mechanical triangular nose vent
  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.moveTo(0, r * 0.08);
  ctx.lineTo(-r * 0.11, r * 0.28);
  ctx.lineTo(r * 0.11, r * 0.28);
  ctx.closePath();
  ctx.fill();

  // v2.25.0 — metallic pixel skull with twin red sensors.
  drawBossPixelSprite(
    ctx,
    'skeletron_prime',
    'head',
    0,
    0,
    r * 2.35,
    r * 2.35,
    { hitFlash: flash },
  );

  ctx.restore();
}

export function drawSkeletronPrime(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const prime = state.skeletronPrime;
  if (!prime?.active) {
    return;
  }

  const camera = state.camera;
  const headVisible =
    prime.x + prime.radius + 180 > camera.x &&
    prime.x - prime.radius - 180 < camera.x + camera.width &&
    prime.y + prime.radius + 180 > camera.y &&
    prime.y - prime.radius - 180 < camera.y + camera.height;
  const limbVisible = prime.limbs.some(
    (limb) =>
      limb.alive &&
      limb.x + limb.radius + 90 > camera.x &&
      limb.x - limb.radius - 90 < camera.x + camera.width &&
      limb.y + limb.radius + 90 > camera.y &&
      limb.y - limb.radius - 90 < camera.y + camera.height,
  );
  if (!headVisible && !limbVisible) {
    return;
  }

  const spinning = prime.aiState === 'spin' || prime.aiState === 'enrage';
  const enraged = prime.aiState === 'enrage';
  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  if (spinning) {
    drawSpinAura(ctx, prime, enraged, now);
  }

  // Draw arms behind weapon heads and skull
  for (const limb of prime.limbs) {
    if (limb.alive) {
      drawHydraulicArm(ctx, prime, limb);
    }
  }

  for (const limb of prime.limbs) {
    if (limb.alive) {
      drawLimbWeapon(ctx, limb, targetX, targetY, now);
    }
  }

  drawPrimeSkullHead(ctx, prime, spinning, enraged, now);
}

export function drawSkeletronPrimeBossBar(
  ctx: CanvasRenderingContext2D,
  prime: SkeletronPrimeState,
  viewWidth: number,
  barWidth: number,
  y: number,
): void {
  const barHeight = 13;
  const x = Math.round((viewWidth - barWidth) / 2);
  const ratio = clamp01(prime.hp / Math.max(1, prime.maxHp));
  const spinning = prime.aiState === 'spin' || prime.aiState === 'enrage';
  const enraged = prime.aiState === 'enrage';
  const frameColor = enraged
    ? 'rgba(239, 68, 68, 0.95)'
    : spinning
      ? 'rgba(249, 115, 22, 0.9)'
      : 'rgba(203, 213, 225, 0.85)';

  ctx.save();

  // Armored dark chassis backdrop
  ctx.fillStyle = 'rgba(10, 12, 18, 0.92)';
  roundedRect(ctx, x - 10, y - 25, barWidth + 20, 68, 6);
  ctx.fill();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Corner steel rivets
  ctx.fillStyle = enraged ? '#f87171' : spinning ? '#fb923c' : '#cbd5e1';
  for (const cx of [x - 7, x + barWidth + 7]) {
    ctx.fillRect(cx - 1, y - 22, 2, 2);
    ctx.fillRect(cx - 1, y + 38, 2, 2);
  }

  // Title & defense readout
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = enraged ? '#fecaca' : spinning ? '#fed7aa' : '#e2e8f0';
  ctx.fillText(`机械骷髅王 · 防御 ${prime.defense}`, x, y - 9);

  // HP numbers
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${Math.ceil(prime.hp)} / ${prime.maxHp}`, x + barWidth, y - 9);

  // Main bar track
  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Cold-silver / orange-red gradient main health fill
  if (ratio > 0) {
    const fillWidth = Math.max(1, (barWidth - 2) * ratio);
    const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
    gradient.addColorStop(0, '#7f1d1d');
    gradient.addColorStop(0.28, '#dc2626');
    gradient.addColorStop(0.55, '#f97316');
    gradient.addColorStop(0.8, '#cbd5e1');
    gradient.addColorStop(1, '#f8fafc');
    ctx.fillStyle = gradient;
    roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
  }

  // Segment ticks & outer border
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 10; i += 1) {
    const tickX = x + (barWidth * i) / 10;
    ctx.beginPath();
    ctx.moveTo(tickX, y + 2);
    ctx.lineTo(tickX, y + barHeight - 2);
    ctx.stroke();
  }
  ctx.strokeStyle = frameColor;
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.stroke();

  // 4 compact mini mechanical limb status strips (锯 / 钳 / 激 / 炮) in 2x2 grid
  const orderedMeta: Array<{
    kind: PrimeLimbKind;
    shortLabel: string;
    colorA: string;
    colorB: string;
  }> = [
    { kind: 'saw', shortLabel: '锯', colorA: '#94a3b8', colorB: '#f8fafc' },
    { kind: 'vice', shortLabel: '钳', colorA: '#64748b', colorB: '#e2e8f0' },
    { kind: 'laser', shortLabel: '激', colorA: '#be123c', colorB: '#fb7185' },
    { kind: 'cannon', shortLabel: '炮', colorA: '#c2410c', colorB: '#fb923c' },
  ];

  const colGap = 10;
  const colWidth = Math.floor((barWidth - colGap) / 2);
  const labelWidth = 16;
  const miniBarWidth = Math.max(24, colWidth - labelWidth - 2);

  ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';

  for (let idx = 0; idx < orderedMeta.length; idx += 1) {
    const meta = orderedMeta[idx];
    const limb = prime.limbs.find((item) => item.kind === meta.kind);
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cellX = x + col * (colWidth + colGap);
    const miniY = y + 18 + row * 11;
    const miniX = cellX + labelWidth;
    const alive = limb?.alive ?? false;

    ctx.textAlign = 'left';
    ctx.fillStyle = alive ? '#e2e8f0' : '#64748b';
    ctx.fillText(meta.shortLabel, cellX, miniY + 6);

    ctx.fillStyle = alive
      ? 'rgba(30, 41, 59, 0.92)'
      : 'rgba(15, 23, 42, 0.65)';
    roundedRect(ctx, miniX, miniY, miniBarWidth, 7, 2);
    ctx.fill();

    if (alive && limb) {
      const limbRatio = clamp01(limb.hp / Math.max(1, limb.maxHp));
      if (limbRatio > 0) {
        const fill = Math.max(1, (miniBarWidth - 2) * limbRatio);
        const grad = ctx.createLinearGradient(
          miniX,
          0,
          miniX + miniBarWidth,
          0,
        );
        grad.addColorStop(0, meta.colorA);
        grad.addColorStop(1, meta.colorB);
        ctx.fillStyle = grad;
        roundedRect(ctx, miniX + 1, miniY + 1, fill, 5, 1.5);
        ctx.fill();
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(
        `${Math.ceil(limb.hp)}`,
        miniX + miniBarWidth - 2,
        miniY + 6,
      );
    } else {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748b';
      ctx.fillText('已断', miniX + miniBarWidth - 2, miniY + 6);
    }
  }

  ctx.restore();
}
