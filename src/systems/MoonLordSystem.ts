import type {
  GameState,
  ItemId,
  MoonLordEyePart,
  MoonLordPartId,
  MoonLordState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

const MOON_LORD_NAME = '月亮领主';

const LEFT_HAND_OFFSET_X = -165;
const LEFT_HAND_OFFSET_Y = 36;
const RIGHT_HAND_OFFSET_X = 165;
const RIGHT_HAND_OFFSET_Y = 36;
const FOREHEAD_OFFSET_X = 0;
const FOREHEAD_OFFSET_Y = -78;
const CORE_OFFSET_X = 0;
const CORE_OFFSET_Y = 48;

const HAND_HP = 900;
const HAND_RADIUS = 26;
const FOREHEAD_HP = 1100;
const FOREHEAD_RADIUS = 28;
const CORE_HP = 1600;
const CORE_RADIUS = 34;

const PART_INVULN_TIME = 0.1;

const EYE_OPEN_DURATION = 5.0;
const EYE_CLOSED_DURATION = 2.2;

const RAY_IDLE_DURATION = 4.5;
const RAY_TELEGRAPH_DURATION = 1.1;
const RAY_FIRING_DURATION = 2.0;
const RAY_LENGTH = 900;
const RAY_WIDTH = 30;
const RAY_HALF_WIDTH = RAY_WIDTH / 2;
const RAY_DAMAGE = 48;
const RAY_SWEEP_SPEED = 0.62; // rad/s across ~71 deg over 2.0s
const RAY_TELEGRAPH_OFFSET = 0.52;

const SPHERE_DAMAGE = 34;
const SPHERE_SPEED = 215;
const BOLT_DAMAGE = 26;
const BOLT_SPEED = 415;

const HAND_SHOOT_INTERVAL = 1.85;
const CORE_SHOOT_INTERVAL = 2.1;

const HOVER_OFFSET_Y = 95;
const FOLLOW_MAX_SPEED = 290;

interface MoonLordRuntime {
  clock: number;
  leftShotIndex: number;
  rightShotIndex: number;
  coreShotIndex: number;
}

const runtimeMap = new WeakMap<GameState, MoonLordRuntime>();

function getRuntime(state: GameState): MoonLordRuntime {
  let rt = runtimeMap.get(state);
  if (!rt) {
    rt = {
      clock: 0,
      leftShotIndex: 0,
      rightShotIndex: 1, // start alternating so sphere & bolt both appear quickly
      coreShotIndex: 0,
    };
    runtimeMap.set(state, rt);
  }
  return rt;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function createEyePart(
  id: MoonLordPartId,
  name: string,
  hp: number,
  radius: number,
  open: boolean,
  openTimer: number,
  x: number,
  y: number,
  shootTimer: number,
): MoonLordEyePart {
  return {
    id,
    name,
    alive: true,
    open,
    openTimer,
    x,
    y,
    radius,
    hp,
    maxHp: hp,
    shootTimer,
    invulnTimer: 0,
  };
}

function getPartById(
  ml: MoonLordState,
  partId: MoonLordPartId,
): MoonLordEyePart {
  switch (partId) {
    case 'left_hand':
      return ml.leftHand;
    case 'right_hand':
      return ml.rightHand;
    case 'forehead':
      return ml.forehead;
    case 'core':
      return ml.core;
  }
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
    vx: (Math.random() - 0.5) * 110,
    vy: -110 - Math.random() * 60,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function spawnPhantasmalSphere(
  state: GameState,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  callbacks?: BossCallbacks,
): void {
  const angle = Math.atan2(targetY - originY, targetX - originX);
  state.projectiles.push({
    id: state.nextEntityId,
    x: originX,
    y: originY,
    vx: Math.cos(angle) * SPHERE_SPEED,
    vy: Math.sin(angle) * SPHERE_SPEED,
    damage: SPHERE_DAMAGE,
    fromPlayer: false,
    life: 4.2,
    kind: 'phantasmal_sphere',
    homing: false,
    color: '#2dd4bf',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(originX, originY, '#2dd4bf', 8);
}

function spawnPhantasmalBolt(
  state: GameState,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  spreadOffset = 0,
  callbacks?: BossCallbacks,
): void {
  const angle = Math.atan2(targetY - originY, targetX - originX) + spreadOffset;
  state.projectiles.push({
    id: state.nextEntityId,
    x: originX,
    y: originY,
    vx: Math.cos(angle) * BOLT_SPEED,
    vy: Math.sin(angle) * BOLT_SPEED,
    damage: BOLT_DAMAGE,
    fromPlayer: false,
    life: 2.9,
    kind: 'phantasmal_bolt',
    homing: false,
    color: '#99f6e4',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(originX, originY, '#99f6e4', 5);
}

function distPointToRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): number {
  const cx = Math.max(rx, Math.min(px, rx + rw));
  const cy = Math.max(ry, Math.min(py, ry + rh));
  return Math.hypot(px - cx, py - cy);
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = clamp01(((px - x1) * dx + (py - y1) * dy) / lenSq);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const edges: Array<[number, number]> = [
    [-dx, x1 - rx],
    [dx, rx + rw - x1],
    [-dy, y1 - ry],
    [dy, ry + rh - y1],
  ];

  for (const [p, q] of edges) {
    if (Math.abs(p) <= 1e-8) {
      if (q < 0) {
        return false;
      }
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function distanceSegmentToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): number {
  if (segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh)) {
    return 0;
  }

  return Math.min(
    distPointToRect(x1, y1, rx, ry, rw, rh),
    distPointToRect(x2, y2, rx, ry, rw, rh),
    distPointToSegment(rx, ry, x1, y1, x2, y2),
    distPointToSegment(rx + rw, ry, x1, y1, x2, y2),
    distPointToSegment(rx, ry + rh, x1, y1, x2, y2),
    distPointToSegment(rx + rw, ry + rh, x1, y1, x2, y2),
  );
}

function getRayOrigin(ml: MoonLordState): MoonLordEyePart {
  return ml.forehead.alive ? ml.forehead : ml.core;
}

export function createInitialMoonLord(): MoonLordState {
  return {
    active: false,
    name: MOON_LORD_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    coreExposed: false,
    rayState: 'idle',
    rayTimer: RAY_IDLE_DURATION,
    rayAngle: Math.PI / 2,
    raySweepDir: 1,
    leftHand: createEyePart(
      'left_hand',
      '左掌真眼',
      HAND_HP,
      HAND_RADIUS,
      true,
      EYE_OPEN_DURATION,
      LEFT_HAND_OFFSET_X,
      LEFT_HAND_OFFSET_Y,
      1.2,
    ),
    rightHand: createEyePart(
      'right_hand',
      '右掌真眼',
      HAND_HP,
      HAND_RADIUS,
      true,
      EYE_OPEN_DURATION - 1.0,
      RIGHT_HAND_OFFSET_X,
      RIGHT_HAND_OFFSET_Y,
      1.6,
    ),
    forehead: createEyePart(
      'forehead',
      '额头真眼',
      FOREHEAD_HP,
      FOREHEAD_RADIUS,
      true,
      EYE_OPEN_DURATION,
      FOREHEAD_OFFSET_X,
      FOREHEAD_OFFSET_Y,
      2.6,
    ),
    core: createEyePart(
      'core',
      '月亮核心',
      CORE_HP,
      CORE_RADIUS,
      false,
      0,
      CORE_OFFSET_X,
      CORE_OFFSET_Y,
      2.0,
    ),
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonMoonLord(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  const ml = state.moonLord ?? createInitialMoonLord();
  if (ml.active) {
    callbacks?.onStatusMessage?.('月亮领主已经降临！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'celestial_sigil', 1)) {
    callbacks?.onStatusMessage?.('天界符不足，无法召唤月亮领主');
    return false;
  }

  const bodyX = playerCenterX(state);
  const bodyY = playerCenterY(state) - HOVER_OFFSET_Y;

  ml.active = true;
  ml.name = MOON_LORD_NAME;
  ml.x = bodyX;
  ml.y = bodyY;
  ml.vx = 0;
  ml.vy = 0;
  ml.coreExposed = false;
  ml.rayState = 'idle';
  ml.rayTimer = RAY_IDLE_DURATION;
  ml.rayAngle = Math.PI / 2;
  ml.raySweepDir = 1;

  ml.leftHand = createEyePart(
    'left_hand',
    '左掌真眼',
    HAND_HP,
    HAND_RADIUS,
    true,
    EYE_OPEN_DURATION,
    bodyX + LEFT_HAND_OFFSET_X,
    bodyY + LEFT_HAND_OFFSET_Y,
    1.2,
  );
  ml.rightHand = createEyePart(
    'right_hand',
    '右掌真眼',
    HAND_HP,
    HAND_RADIUS,
    true,
    EYE_OPEN_DURATION - 1.0,
    bodyX + RIGHT_HAND_OFFSET_X,
    bodyY + RIGHT_HAND_OFFSET_Y,
    1.6,
  );
  ml.forehead = createEyePart(
    'forehead',
    '额头真眼',
    FOREHEAD_HP,
    FOREHEAD_RADIUS,
    true,
    EYE_OPEN_DURATION,
    bodyX + FOREHEAD_OFFSET_X,
    bodyY + FOREHEAD_OFFSET_Y,
    2.6,
  );
  ml.core = createEyePart(
    'core',
    '月亮核心',
    CORE_HP,
    CORE_RADIUS,
    false,
    0,
    bodyX + CORE_OFFSET_X,
    bodyY + CORE_OFFSET_Y,
    2.0,
  );

  state.moonLord = ml;
  runtimeMap.set(state, {
    clock: 0,
    leftShotIndex: 0,
    rightShotIndex: 1,
    coreShotIndex: 0,
  });

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(1.0, 12);
  callbacks?.onStatusMessage?.(
    '灭顶之灾即将降临…终极 Boss「月亮领主」苏醒了！',
  );
  callbacks?.onSpawnParticle?.(ml.x, ml.y, '#2dd4bf', 48);
  return true;
}

export function damageMoonLordPart(
  state: GameState,
  partId: MoonLordPartId,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const ml = state.moonLord;
  if (!ml?.active) {
    return false;
  }

  const part = getPartById(ml, partId);
  if (!part.alive || !part.open || part.invulnTimer > 0) {
    return false;
  }
  if (partId === 'core' && !ml.coreExposed) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  part.hp = Math.max(0, part.hp - applied);
  part.invulnTimer = PART_INVULN_TIME;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(part.x, part.y, '#99f6e4', 10);
  callbacks?.onSpawnParticle?.(part.x, part.y, '#2dd4bf', 6);
  callbacks?.onFloatingText?.(
    part.x,
    part.y - part.radius - 6,
    `-${applied}`,
    '#ccfbf1',
  );

  if (partId !== 'core' && part.hp <= 0) {
    part.hp = 0;
    part.alive = false;
    part.open = false;

    callbacks?.onSpawnParticle?.(part.x, part.y, '#2dd4bf', 32);
    callbacks?.onSpawnParticle?.(part.x, part.y, '#f0fdfa', 18);
    callbacks?.onScreenShake?.(0.55, 8);
    callbacks?.onStatusMessage?.('月亮领主的真眼被击碎了！');

    const allTrueEyesBroken =
      !ml.leftHand.alive && !ml.rightHand.alive && !ml.forehead.alive;
    if (allTrueEyesBroken && !ml.coreExposed) {
      ml.coreExposed = true;
      ml.core.open = true;
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.9, 11);
      callbacks?.onStatusMessage?.(
        '三只真眼已全部摧毁！月亮领主的胸腔核心彻底暴露！',
      );
      callbacks?.onSpawnParticle?.(ml.core.x, ml.core.y, '#5eead4', 40);
    }
  } else if (partId === 'core' && part.hp <= 0) {
    part.hp = 0;
    part.alive = false;
    part.open = false;
    ml.active = false;
    ml.defeated = true;
    ml.defeatedCount += 1;
    ml.rayState = 'idle';
    state.moonLordVictoryShown = true;

    state.player.coins = (state.player.coins ?? 0) + 800;
    spawnReward(state, ml.core.x - 28, ml.core.y, 'luminite_bar', 25, callbacks);
    spawnReward(state, ml.core.x + 28, ml.core.y - 8, 'solar_wings', 1, callbacks);
    spawnReward(state, ml.core.x, ml.core.y + 16, 'healing_potion', 6, callbacks);

    callbacks?.onSpawnParticle?.(ml.core.x, ml.core.y, '#2dd4bf', 64);
    callbacks?.onSpawnParticle?.(ml.core.x, ml.core.y, '#f0fdfa', 42);
    callbacks?.onSpawnParticle?.(ml.core.x, ml.core.y, '#fbbf24', 24);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(1.2, 14);
    callbacks?.onStatusMessage?.(
      '宇宙传奇诞生！你击败了终极 Boss「月亮领主」，获得了夜明锭与日耀之翼！',
    );
  }

  return true;
}

export function updateMoonLord(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const ml = state.moonLord;
  if (!ml?.active) {
    return;
  }

  const rt = getRuntime(state);
  rt.clock += dt;

  const allParts: MoonLordEyePart[] = [
    ml.leftHand,
    ml.rightHand,
    ml.forehead,
    ml.core,
  ];
  for (const part of allParts) {
    part.invulnTimer = Math.max(0, part.invulnTimer - dt);
  }

  const player = state.player;
  if (player.dead) {
    ml.vx = 0;
    ml.vy = -140;
    ml.y += ml.vy * dt;
    ml.leftHand.y += ml.vy * dt;
    ml.rightHand.y += ml.vy * dt;
    ml.forehead.y += ml.vy * dt;
    ml.core.y += ml.vy * dt;
    ml.rayState = 'idle';
    ml.active = false;
    callbacks?.onStatusMessage?.('月亮领主隐没于星海深处…');
    return;
  }

  const pX = playerCenterX(state);
  const pY = playerCenterY(state);
  const desiredX = pX;
  const desiredY = pY - HOVER_OFFSET_Y;

  // Smooth cosmic floating tracking above player
  const dx = desiredX - ml.x;
  const dy = desiredY - ml.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1e-6) {
    const desiredSpeed = Math.min(FOLLOW_MAX_SPEED, dist * 3.2);
    const targetVx = (dx / dist) * desiredSpeed;
    const targetVy = (dy / dist) * desiredSpeed;
    const smoothing = 1 - Math.exp(-dt * 4.5);
    ml.vx += (targetVx - ml.vx) * smoothing;
    ml.vy += (targetVy - ml.vy) * smoothing;
  } else {
    const damp = Math.exp(-dt * 6);
    ml.vx *= damp;
    ml.vy *= damp;
  }
  ml.x += ml.vx * dt;
  ml.y += ml.vy * dt;

  // Sync part world positions with organic breathing sway
  const breath = Math.sin(rt.clock * 2.0) * 6;
  const handBobL = Math.sin(rt.clock * 2.4 + 0.5) * 10;
  const handBobR = Math.sin(rt.clock * 2.4 + Math.PI + 0.5) * 10;
  const handSwayX = Math.cos(rt.clock * 1.4) * 8;

  ml.leftHand.x = ml.x + LEFT_HAND_OFFSET_X - handSwayX;
  ml.leftHand.y = ml.y + LEFT_HAND_OFFSET_Y + handBobL;

  ml.rightHand.x = ml.x + RIGHT_HAND_OFFSET_X + handSwayX;
  ml.rightHand.y = ml.y + RIGHT_HAND_OFFSET_Y + handBobR;

  ml.forehead.x = ml.x + FOREHEAD_OFFSET_X;
  ml.forehead.y = ml.y + FOREHEAD_OFFSET_Y + breath * 0.6;

  ml.core.x = ml.x + CORE_OFFSET_X;
  ml.core.y = ml.y + CORE_OFFSET_Y + breath;

  // Cycle open/close state for the three True Eyes (5.0s open / 2.2s closed)
  const trueEyes: MoonLordEyePart[] = [ml.leftHand, ml.rightHand, ml.forehead];
  for (const eye of trueEyes) {
    if (!eye.alive) {
      eye.open = false;
      continue;
    }
    eye.openTimer -= dt;
    if (eye.openTimer <= 0) {
      if (eye.id === 'forehead' && ml.rayState !== 'idle') {
        eye.open = true;
        eye.openTimer = 0.5;
      } else {
        eye.open = !eye.open;
        eye.openTimer = eye.open ? EYE_OPEN_DURATION : EYE_CLOSED_DURATION;
      }
    }
  }

  if (ml.coreExposed && ml.core.alive) {
    ml.core.open = true;
  }

  // Hand projectile attacks: Phantasmal Sphere (34 dmg) & Phantasmal Bolt (26 dmg)
  if (ml.leftHand.alive) {
    ml.leftHand.shootTimer -= dt;
    if (ml.leftHand.shootTimer <= 0) {
      if (rt.leftShotIndex % 2 === 0) {
        spawnPhantasmalSphere(
          state,
          ml.leftHand.x,
          ml.leftHand.y,
          pX,
          pY,
          callbacks,
        );
      } else {
        spawnPhantasmalBolt(
          state,
          ml.leftHand.x,
          ml.leftHand.y,
          pX,
          pY,
          -0.06,
          callbacks,
        );
        spawnPhantasmalBolt(
          state,
          ml.leftHand.x,
          ml.leftHand.y,
          pX,
          pY,
          0.06,
          callbacks,
        );
      }
      rt.leftShotIndex += 1;
      ml.leftHand.shootTimer = HAND_SHOOT_INTERVAL;
    }
  }

  if (ml.rightHand.alive) {
    ml.rightHand.shootTimer -= dt;
    if (ml.rightHand.shootTimer <= 0) {
      if (rt.rightShotIndex % 2 === 0) {
        spawnPhantasmalSphere(
          state,
          ml.rightHand.x,
          ml.rightHand.y,
          pX,
          pY,
          callbacks,
        );
      } else {
        spawnPhantasmalBolt(
          state,
          ml.rightHand.x,
          ml.rightHand.y,
          pX,
          pY,
          -0.06,
          callbacks,
        );
        spawnPhantasmalBolt(
          state,
          ml.rightHand.x,
          ml.rightHand.y,
          pX,
          pY,
          0.06,
          callbacks,
        );
      }
      rt.rightShotIndex += 1;
      ml.rightHand.shootTimer = HAND_SHOOT_INTERVAL;
    }
  }

  // Core barrage once exposed
  if (ml.coreExposed && ml.core.alive) {
    ml.core.shootTimer -= dt;
    if (ml.core.shootTimer <= 0) {
      if (rt.coreShotIndex % 2 === 0) {
        spawnPhantasmalSphere(state, ml.core.x, ml.core.y, pX, pY, callbacks);
      } else {
        spawnPhantasmalBolt(state, ml.core.x, ml.core.y, pX, pY, -0.14, callbacks);
        spawnPhantasmalBolt(state, ml.core.x, ml.core.y, pX, pY, 0, callbacks);
        spawnPhantasmalBolt(state, ml.core.x, ml.core.y, pX, pY, 0.14, callbacks);
      }
      rt.coreShotIndex += 1;
      ml.core.shootTimer = CORE_SHOOT_INTERVAL;
    }
  }

  // Phantasmal Deathray state machine (active while forehead alive or core exposed)
  const canFireRay = ml.forehead.alive || (ml.coreExposed && ml.core.alive);
  if (!canFireRay) {
    ml.rayState = 'idle';
    ml.rayTimer = RAY_IDLE_DURATION;
    return;
  }

  const rayOrigin = getRayOrigin(ml);
  ml.rayTimer -= dt;

  if (ml.rayState === 'idle') {
    if (ml.rayTimer <= 0) {
      ml.rayState = 'telegraph';
      ml.rayTimer = RAY_TELEGRAPH_DURATION;
      const toPlayer = Math.atan2(pY - rayOrigin.y, pX - rayOrigin.x);
      ml.raySweepDir = pX >= rayOrigin.x ? 1 : -1;
      ml.rayAngle = toPlayer - ml.raySweepDir * RAY_TELEGRAPH_OFFSET;
      if (ml.forehead.alive) {
        ml.forehead.open = true;
        ml.forehead.openTimer = Math.max(
          ml.forehead.openTimer,
          RAY_TELEGRAPH_DURATION + RAY_FIRING_DURATION,
        );
      }
      callbacks?.onSpawnParticle?.(rayOrigin.x, rayOrigin.y, '#5eead4', 18);
    }
  } else if (ml.rayState === 'telegraph') {
    if (ml.rayTimer <= 0) {
      ml.rayState = 'firing';
      ml.rayTimer = RAY_FIRING_DURATION;
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.65, 9);
      callbacks?.onSpawnParticle?.(rayOrigin.x, rayOrigin.y, '#f0fdfa', 26);
    }
  } else if (ml.rayState === 'firing') {
    ml.rayAngle += ml.raySweepDir * RAY_SWEEP_SPEED * dt;

    const endX = rayOrigin.x + Math.cos(ml.rayAngle) * RAY_LENGTH;
    const endY = rayOrigin.y + Math.sin(ml.rayAngle) * RAY_LENGTH;
    const distToPlayer = distanceSegmentToRect(
      rayOrigin.x,
      rayOrigin.y,
      endX,
      endY,
      player.x,
      player.y,
      player.width,
      player.height,
    );
    if (distToPlayer <= RAY_HALF_WIDTH) {
      const knockbackX = pX < rayOrigin.x ? -320 : 320;
      damagePlayer(state, RAY_DAMAGE, knockbackX, callbacks);
    }

    if (ml.rayTimer <= 0) {
      ml.rayState = 'idle';
      ml.rayTimer = RAY_IDLE_DURATION;
    }
  }
}

// ---------------------------------------------------------------------------
// Rendering — Cosmic Eldritch God "Moon Lord"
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

function drawCosmicHalo(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  now: number,
): void {
  const pulse = 1 + Math.sin(now * 0.0024) * 0.06;
  const outerR = (ml.coreExposed ? 235 : 210) * pulse;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const nebula = ctx.createRadialGradient(
    ml.x,
    ml.y + 8,
    24,
    ml.x,
    ml.y + 8,
    outerR,
  );
  nebula.addColorStop(
    0,
    ml.coreExposed ? 'rgba(94, 234, 212, 0.34)' : 'rgba(45, 212, 191, 0.24)',
  );
  nebula.addColorStop(0.42, 'rgba(13, 148, 136, 0.18)');
  nebula.addColorStop(0.76, 'rgba(15, 118, 110, 0.08)');
  nebula.addColorStop(1, 'rgba(4, 47, 46, 0)');
  ctx.fillStyle = nebula;
  ctx.beginPath();
  ctx.arc(ml.x, ml.y + 8, outerR, 0, Math.PI * 2);
  ctx.fill();

  // Rotating celestial rune rings
  const rotA = now * 0.00045;
  const rotB = -now * 0.0007;
  ctx.strokeStyle = ml.coreExposed
    ? 'rgba(153, 246, 228, 0.32)'
    : 'rgba(45, 212, 191, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i += 1) {
    const start = rotA + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(ml.x, ml.y - 6, 152 * pulse, start, start + 0.58);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(204, 251, 241, 0.18)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i += 1) {
    const start = rotB + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(ml.x, ml.y - 6, 184 * pulse, start, start + 0.72);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTorsoAndRibcage(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  now: number,
): void {
  const cx = ml.x;
  const cy = ml.y;

  ctx.save();

  // Spectral torso carapace silhouette
  const bodyGrad = ctx.createLinearGradient(cx, cy - 55, cx, cy + 128);
  bodyGrad.addColorStop(0, '#0f2f38');
  bodyGrad.addColorStop(0.45, '#134e4a');
  bodyGrad.addColorStop(0.82, '#0a292d');
  bodyGrad.addColorStop(1, 'rgba(6, 26, 30, 0.15)');

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 104, cy - 32);
  ctx.quadraticCurveTo(cx - 118, cy + 18, cx - 78, cy + 88);
  ctx.quadraticCurveTo(cx - 42, cy + 128, cx, cy + 118);
  ctx.quadraticCurveTo(cx + 42, cy + 128, cx + 78, cy + 88);
  ctx.quadraticCurveTo(cx + 118, cy + 18, cx + 104, cy - 32);
  ctx.quadraticCurveTo(cx + 56, cy - 58, cx, cy - 52);
  ctx.quadraticCurveTo(cx - 56, cy - 58, cx - 104, cy - 32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Armored shoulder pauldrons
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = '#0d3b3e';
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + side * 62, cy - 42);
    ctx.quadraticCurveTo(cx + side * 124, cy - 48, cx + side * 116, cy - 4);
    ctx.quadraticCurveTo(cx + side * 88, cy + 10, cx + side * 66, cy - 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Dark inner chest cavity
  const cavityY = ml.core.y;
  ctx.fillStyle = '#031217';
  ctx.beginPath();
  ctx.arc(ml.core.x, cavityY, 48, 0, Math.PI * 2);
  ctx.fill();

  // Exposed pulsing core vs sealed ribcage
  if (ml.coreExposed && ml.core.alive) {
    const heartPulse = 1 + Math.sin(now * 0.009) * 0.1;
    const coreR = ml.core.radius * heartPulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const coreHalo = ctx.createRadialGradient(
      ml.core.x,
      ml.core.y,
      4,
      ml.core.x,
      ml.core.y,
      coreR * 1.9,
    );
    coreHalo.addColorStop(0, 'rgba(240, 253, 250, 0.95)');
    coreHalo.addColorStop(0.35, 'rgba(45, 212, 191, 0.65)');
    coreHalo.addColorStop(0.75, 'rgba(13, 148, 136, 0.22)');
    coreHalo.addColorStop(1, 'rgba(13, 148, 136, 0)');
    ctx.fillStyle = coreHalo;
    ctx.beginPath();
    ctx.arc(ml.core.x, ml.core.y, coreR * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const heartGrad = ctx.createRadialGradient(
      ml.core.x - 6,
      ml.core.y - 6,
      4,
      ml.core.x,
      ml.core.y,
      coreR,
    );
    heartGrad.addColorStop(0, '#ffffff');
    heartGrad.addColorStop(0.32, '#ccfbf1');
    heartGrad.addColorStop(0.68, ml.core.invulnTimer > 0 ? '#fef08a' : '#2dd4bf');
    heartGrad.addColorStop(1, '#0f766e');
    ctx.fillStyle = heartGrad;
    ctx.beginPath();
    ctx.arc(ml.core.x, ml.core.y, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing cosmic rings around exposed heart
    ctx.strokeStyle = 'rgba(240, 253, 250, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ml.core.x, ml.core.y, coreR * 0.65, 0, Math.PI * 2);
    ctx.stroke();

    // Splayed open ribs flanking the exposed core
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const ry = cavityY - 30 + i * 20;
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 74, ry - 4);
        ctx.quadraticCurveTo(cx + side * 56, ry + 5, cx + side * 44, ry + 2);
        ctx.stroke();
      }
    }
  } else {
    // Faint dormant glow behind sealed ribs
    const dormant = ctx.createRadialGradient(
      ml.core.x,
      ml.core.y,
      4,
      ml.core.x,
      ml.core.y,
      36,
    );
    dormant.addColorStop(0, 'rgba(45, 212, 191, 0.35)');
    dormant.addColorStop(1, 'rgba(4, 47, 46, 0)');
    ctx.fillStyle = dormant;
    ctx.beginPath();
    ctx.arc(ml.core.x, ml.core.y, 36, 0, Math.PI * 2);
    ctx.fill();

    // Locked ribcage bars sealing the chest core
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const ry = cavityY - 28 + i * 19;
      ctx.beginPath();
      ctx.moveTo(cx - 70, ry - 5);
      ctx.quadraticCurveTo(cx, ry + 11, cx + 70, ry - 5);
      ctx.stroke();

      ctx.strokeStyle = '#0f3d3e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 64, ry - 3);
      ctx.quadraticCurveTo(cx, ry + 9, cx + 64, ry - 3);
      ctx.stroke();

      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 5.5;
    }

    // Central sternum lock spine
    ctx.fillStyle = '#134e4a';
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 1.8;
    roundedRect(ctx, cx - 8, cavityY - 34, 16, 68, 6);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawArmAndHand(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  hand: MoonLordEyePart,
  side: -1 | 1,
  targetX: number,
  targetY: number,
  now: number,
): void {
  const shoulderX = ml.x + side * 98;
  const shoulderY = ml.y - 18;
  const elbowX = (shoulderX + hand.x) * 0.5 + side * 24;
  const elbowY = (shoulderY + hand.y) * 0.5 + 32;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Cosmic armored arm
  ctx.strokeStyle = '#062026';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.quadraticCurveTo(elbowX, elbowY, hand.x, hand.y);
  ctx.stroke();

  ctx.strokeStyle = '#115e59';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.quadraticCurveTo(elbowX, elbowY, hand.x, hand.y);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY - 4);
  ctx.quadraticCurveTo(elbowX, elbowY - 4, hand.x, hand.y - 4);
  ctx.stroke();

  // Giant Eldritch Palm & Clawed Fingers
  const r = hand.radius;
  const fingerAngles = [-1.95, -1.5, -1.05, -0.55, 0.25];
  for (let i = 0; i < fingerAngles.length; i += 1) {
    const baseAngle = side === -1 ? Math.PI - fingerAngles[i] : fingerAngles[i];
    const wiggle = Math.sin(now * 0.004 + i * 1.1 + side) * 0.08;
    const ang = baseAngle + wiggle;
    const fLen = i === 4 ? r * 1.35 : r * 1.65;
    const bx = hand.x + Math.cos(ang) * (r * 0.85);
    const by = hand.y + Math.sin(ang) * (r * 0.85);
    const tx = hand.x + Math.cos(ang) * (r + fLen * 0.68);
    const ty = hand.y + Math.sin(ang) * (r + fLen * 0.68);

    ctx.strokeStyle = '#0a2e33';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  // Palm disc
  const palmGrad = ctx.createRadialGradient(
    hand.x,
    hand.y,
    6,
    hand.x,
    hand.y,
    r * 1.38,
  );
  palmGrad.addColorStop(0, '#134e4a');
  palmGrad.addColorStop(0.7, '#0b3036');
  palmGrad.addColorStop(1, '#041a1f');
  ctx.fillStyle = palmGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(hand.x, hand.y, r * 1.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  drawTrueEye(ctx, hand, targetX, targetY, now);
}

function drawEldritchHead(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  targetX: number,
  targetY: number,
  now: number,
): void {
  const hx = ml.forehead.x;
  const hy = ml.forehead.y + 8;

  ctx.save();

  // Writhing cephalopod tentacles beneath the jaw
  for (let i = -3; i <= 3; i += 1) {
    const startX = hx + i * 13;
    const startY = hy + 34;
    const sway = Math.sin(now * 0.005 + i * 0.9) * 12;
    const tipX = startX + i * 5 + sway;
    const tipY = startY + 46 + (3 - Math.abs(i)) * 7;

    ctx.strokeStyle = '#08252b';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(startX + sway * 0.5, startY + 24, tipX, tipY);
    ctx.stroke();

    ctx.strokeStyle = '#115e59';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(startX + sway * 0.5, startY + 24, tipX, tipY);
    ctx.stroke();
  }

  // Grand cosmic hood / cranium dome
  const headGrad = ctx.createRadialGradient(hx, hy - 18, 10, hx, hy, 78);
  headGrad.addColorStop(0, '#1e5f63');
  headGrad.addColorStop(0.55, '#0f3a40');
  headGrad.addColorStop(1, '#041a1f');
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.4;

  ctx.beginPath();
  ctx.moveTo(hx, hy - 66);
  ctx.bezierCurveTo(hx + 56, hy - 62, hx + 78, hy - 12, hx + 58, hy + 34);
  ctx.quadraticCurveTo(hx + 28, hy + 52, hx, hy + 44);
  ctx.quadraticCurveTo(hx - 28, hy + 52, hx - 58, hy + 34);
  ctx.bezierCurveTo(hx - 78, hy - 12, hx - 56, hy - 62, hx, hy - 66);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Four ambient secondary glowing lunar eyes on cheeks
  ctx.fillStyle = '#99f6e4';
  const sideEyes: Array<[number, number, number]> = [
    [-34, 6, 6],
    [34, 6, 6],
    [-26, 22, 4.5],
    [26, 22, 4.5],
  ];
  for (const [ox, oy, er] of sideEyes) {
    ctx.beginPath();
    ctx.arc(hx + ox, hy + oy, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(hx + ox, hy + oy, er * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#99f6e4';
  }

  ctx.restore();

  // Central giant Forehead True Eye
  drawTrueEye(ctx, ml.forehead, targetX, targetY, now);
}

function drawTrueEye(
  ctx: CanvasRenderingContext2D,
  eye: MoonLordEyePart,
  targetX: number,
  targetY: number,
  now: number,
): void {
  const r = eye.radius;
  ctx.save();

  if (!eye.alive) {
    // Destroyed hollow socket with drifting spectral cyan smoke
    ctx.fillStyle = '#020c10';
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 3; i += 1) {
      const phase = ((now * 0.0014 + i * 0.33) % 1);
      const sx = eye.x + Math.sin(now * 0.003 + i * 2.1) * 8;
      const sy = eye.y - phase * 26;
      const alpha = (1 - phase) * 0.42;
      ctx.fillStyle = `rgba(94, 234, 212, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 5 + phase * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (!eye.open) {
    // Heavy dark-teal armored closed eyelids
    const lidGrad = ctx.createRadialGradient(eye.x, eye.y - 4, 3, eye.x, eye.y, r);
    lidGrad.addColorStop(0, '#134e4a');
    lidGrad.addColorStop(1, '#051e24');
    ctx.fillStyle = lidGrad;
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sealed eyelid seam
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(eye.x - r * 0.84, eye.y);
    ctx.quadraticCurveTo(eye.x, eye.y + r * 0.2, eye.x + r * 0.84, eye.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(eye.x - r * 0.78, eye.y);
    ctx.quadraticCurveTo(eye.x, eye.y + r * 0.2, eye.x + r * 0.78, eye.y);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Open True Eye: glowing cyan-white iris & player-tracking void pupil
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(eye.x, eye.y, r * 0.4, eye.x, eye.y, r * 1.5);
  glow.addColorStop(0, 'rgba(153, 246, 228, 0.48)');
  glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(eye.x, eye.y, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const irisGrad = ctx.createRadialGradient(eye.x, eye.y, 2, eye.x, eye.y, r);
  irisGrad.addColorStop(0, '#ffffff');
  irisGrad.addColorStop(0.45, eye.invulnTimer > 0 ? '#fef08a' : '#ccfbf1');
  irisGrad.addColorStop(0.8, '#2dd4bf');
  irisGrad.addColorStop(1, '#0f766e');

  ctx.fillStyle = irisGrad;
  ctx.strokeStyle = '#f0fdfa';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(eye.x, eye.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Player-tracking deep void pupil
  const lookAngle = Math.atan2(targetY - eye.y, targetX - eye.x);
  const lookDist = r * 0.28;
  const px = eye.x + Math.cos(lookAngle) * lookDist;
  const py = eye.y + Math.sin(lookAngle) * lookDist;

  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.arc(px, py, r * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Specular cosmic glint
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px - r * 0.14, py - r * 0.14, r * 0.14, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPhantasmalDeathray(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  now: number,
): void {
  if (ml.rayState === 'idle') {
    return;
  }

  const origin = getRayOrigin(ml);
  const endX = origin.x + Math.cos(ml.rayAngle) * RAY_LENGTH;
  const endY = origin.y + Math.sin(ml.rayAngle) * RAY_LENGTH;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (ml.rayState === 'telegraph') {
    const flicker = 0.45 + 0.5 * Math.abs(Math.sin(now * 0.035));
    const chargeProgress = clamp01(1 - ml.rayTimer / RAY_TELEGRAPH_DURATION);

    // High-frequency flickering warning aim line
    ctx.strokeStyle = `rgba(153, 246, 228, ${(flicker * 0.85).toFixed(3)})`;
    ctx.lineWidth = 2.5 + chargeProgress * 3;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([14, 10]);
    }
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }

    // Converging charge halo at origin eye
    const chargeR = Math.max(10, 56 * (1 - chargeProgress * 0.65));
    ctx.strokeStyle = `rgba(240, 253, 250, ${(0.5 + chargeProgress * 0.5).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, chargeR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Firing: Colossal 900px long, 30px wide multi-layer cyan-white Phantasmal Deathray
  const pulse = 1 + Math.sin(now * 0.045) * 0.1;
  ctx.lineCap = 'round';

  // Outer cosmic teal corona
  ctx.strokeStyle = 'rgba(20, 184, 166, 0.36)';
  ctx.lineWidth = (RAY_WIDTH + 18) * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Main 30px phantasmal cyan pillar
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.82)';
  ctx.lineWidth = RAY_WIDTH * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Blinding pure-white energy core
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.96)';
  ctx.lineWidth = 14 * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Origin detonation burst halo
  const burstR = 46 * pulse;
  const burstGrad = ctx.createRadialGradient(
    origin.x,
    origin.y,
    4,
    origin.x,
    origin.y,
    burstR,
  );
  burstGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  burstGrad.addColorStop(0.45, 'rgba(153, 246, 228, 0.85)');
  burstGrad.addColorStop(1, 'rgba(20, 184, 166, 0)');
  ctx.fillStyle = burstGrad;
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, burstR, 0, Math.PI * 2);
  ctx.fill();

  // Radiating burst spikes
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.8)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i += 1) {
    const a = now * 0.008 + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(origin.x + Math.cos(a) * 14, origin.y + Math.sin(a) * 14);
    ctx.lineTo(origin.x + Math.cos(a) * burstR * 1.15, origin.y + Math.sin(a) * burstR * 1.15);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawMoonLord(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const ml = state.moonLord;
  if (!ml?.active) {
    return;
  }

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  drawCosmicHalo(ctx, ml, now);
  drawTorsoAndRibcage(ctx, ml, now);
  drawArmAndHand(ctx, ml, ml.leftHand, -1, targetX, targetY, now);
  drawArmAndHand(ctx, ml, ml.rightHand, 1, targetX, targetY, now);
  drawEldritchHead(ctx, ml, targetX, targetY, now);
  drawPhantasmalDeathray(ctx, ml, now);
}

export function drawMoonLordBossBar(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  viewWidth: number,
  barWidth: number,
  y: number,
): void {
  const barHeight = 14;
  const x = Math.round((viewWidth - barWidth) / 2);

  const totalHp =
    ml.leftHand.hp + ml.rightHand.hp + ml.forehead.hp + ml.core.hp;
  const totalMaxHp =
    ml.leftHand.maxHp +
    ml.rightHand.maxHp +
    ml.forehead.maxHp +
    ml.core.maxHp;

  const displayHp = ml.coreExposed ? ml.core.hp : totalHp;
  const displayMaxHp = ml.coreExposed ? ml.core.maxHp : totalMaxHp;
  const ratio = clamp01(displayHp / Math.max(1, displayMaxHp));

  const frameColor = ml.coreExposed
    ? 'rgba(153, 246, 228, 0.95)'
    : 'rgba(45, 212, 191, 0.85)';

  ctx.save();

  // Cosmic obsidian chassis backdrop
  ctx.fillStyle = 'rgba(3, 14, 19, 0.92)';
  roundedRect(ctx, x - 12, y - 26, barWidth + 24, 62, 7);
  ctx.fill();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Luminite corner stars
  ctx.fillStyle = ml.coreExposed ? '#f0fdfa' : '#5eead4';
  for (const cx of [x - 7, x + barWidth + 7]) {
    ctx.fillRect(cx - 1.5, y - 21, 3, 3);
    ctx.fillRect(cx - 1.5, y + 29, 3, 3);
  }

  // Title & phase tag
  const statusTag = ml.coreExposed ? '核心暴露' : '三眼封印';
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = ml.coreExposed ? '#f0fdfa' : '#99f6e4';
  ctx.fillText(`月亮领主 · ${statusTag}`, x, y - 10);

  // HP numbers
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f0fdfa';
  ctx.fillText(`${Math.ceil(displayHp)} / ${displayMaxHp}`, x + barWidth, y - 10);

  // Main health bar track
  ctx.fillStyle = 'rgba(2, 10, 14, 0.88)';
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Cosmic teal / luminite white gradient fill
  if (ratio > 0) {
    const fillWidth = Math.max(1, (barWidth - 2) * ratio);
    const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
    gradient.addColorStop(0, '#0f766e');
    gradient.addColorStop(0.35, '#14b8a6');
    gradient.addColorStop(0.72, '#5eead4');
    gradient.addColorStop(1, '#f0fdfa');
    ctx.fillStyle = gradient;
    roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    // Specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2.5);
  }

  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1;
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.stroke();

  // 4 compact part status bars: 左掌 / 额眼 / 右掌 / 核心
  const partEntries: Array<{
    label: string;
    part: MoonLordEyePart;
    isCore?: boolean;
  }> = [
    { label: '左掌', part: ml.leftHand },
    { label: '额眼', part: ml.forehead },
    { label: '右掌', part: ml.rightHand },
    { label: '核心', part: ml.core, isCore: true },
  ];

  const gap = 8;
  const cellW = Math.floor((barWidth - gap * 3) / 4);
  const stripY = y + 20;

  ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';

  for (let i = 0; i < partEntries.length; i += 1) {
    const { label, part, isCore } = partEntries[i];
    const cellX = x + i * (cellW + gap);
    const locked = Boolean(isCore && !ml.coreExposed);
    const partRatio = clamp01(part.hp / Math.max(1, part.maxHp));

    ctx.textAlign = 'left';
    ctx.fillStyle = !part.alive
      ? '#64748b'
      : locked
        ? '#5eead4'
        : '#ccfbf1';
    ctx.fillText(label, cellX, stripY + 7);

    const stateText = !part.alive
      ? '破'
      : locked
        ? '封'
        : part.open
          ? '开'
          : '闭';
    ctx.textAlign = 'right';
    ctx.fillStyle = !part.alive
      ? '#64748b'
      : locked
        ? '#94a3b8'
        : part.open
          ? '#f0fdfa'
          : '#2dd4bf';
    ctx.fillText(stateText, cellX + cellW, stripY + 7);

    // Mini bar track
    const miniY = stripY + 10;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    roundedRect(ctx, cellX, miniY, cellW, 5, 2);
    ctx.fill();

    if (part.alive && partRatio > 0) {
      const fill = Math.max(1, (cellW - 2) * partRatio);
      ctx.fillStyle = locked
        ? '#334155'
        : isCore
          ? '#f0fdfa'
          : part.open
            ? '#2dd4bf'
            : '#0f766e';
      roundedRect(ctx, cellX + 1, miniY + 1, fill, 3, 1.5);
      ctx.fill();
    }
  }

  ctx.restore();
}
