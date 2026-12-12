import type {
  GameState,
  ItemId,
  MoonLordEyePart,
  MoonLordPartId,
  MoonLordState,
  PlayerState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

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

// v2.23.0 Moon Bite cycle: a purple anti-heal debuff every 14 seconds.
const MOON_BITE_INTERVAL = 14;
const MOON_BITE_DURATION = 14;
const MOON_BITE_SIGHT_RANGE = 1800;

// Living animation constants
const EYELID_TRANSITION_TIME = 0.25;
const CORE_SHUTTER_TRANSITION_TIME = 0.35;
const HAND_CHARGE_WINDOW = 0.45;
const HAND_RECOIL_DECAY = 2.8;
const DETACHED_TRAIL_MAX = 10;
const BEZIER_CIRCLE_KAPPA = 0.5522847498;

export type DetachedEyeSource = 'left_hand' | 'right_hand' | 'forehead';

export interface DetachedTrueEyeWisp {
  source: DetachedEyeSource;
  x: number;
  y: number;
  orbitAngle: number;
  orbitRadiusX: number;
  orbitRadiusY: number;
  orbitSpeed: number;
  bobPhase: number;
  trail: Array<{ x: number; y: number }>;
}

export interface MoonLordRuntime {
  clock: number;
  leftShotIndex: number;
  rightShotIndex: number;
  coreShotIndex: number;
  // Smooth eyelid openness 0..1 (~0.25s ease)
  leftEyelid: number;
  rightEyelid: number;
  foreheadEyelid: number;
  coreShutter: number;
  // Hand cast recoil & pre-shot charge (0..1)
  leftRecoil: number;
  rightRecoil: number;
  leftCharge: number;
  rightCharge: number;
  // Head tilt (rad), breathing phase & deathray tentacle flare (0..1)
  headTilt: number;
  breathPhase: number;
  jawFlare: number;
  // Spectral True Eye of Cthulhu phantoms for destroyed sockets
  detachedEyes: DetachedTrueEyeWisp[];
  // v2.23.0 seconds until the next Moon Bite application.
  moonBiteCooldown: number;
}

const runtimeMap = new WeakMap<GameState, MoonLordRuntime>();

function createInitialRuntime(ml?: MoonLordState): MoonLordRuntime {
  return {
    clock: 0,
    leftShotIndex: 0,
    rightShotIndex: 1, // start alternating so sphere & bolt both appear quickly
    coreShotIndex: 0,
    leftEyelid: ml ? (ml.leftHand.alive && ml.leftHand.open ? 1 : 0) : 1,
    rightEyelid: ml ? (ml.rightHand.alive && ml.rightHand.open ? 1 : 0) : 1,
    foreheadEyelid: ml ? (ml.forehead.alive && ml.forehead.open ? 1 : 0) : 1,
    coreShutter: ml ? (ml.coreExposed && ml.core.alive ? 1 : 0) : 0,
    leftRecoil: 0,
    rightRecoil: 0,
    leftCharge: 0,
    rightCharge: 0,
    headTilt: 0,
    breathPhase: 0,
    jawFlare: 0,
    detachedEyes: [],
    moonBiteCooldown: MOON_BITE_INTERVAL,
  };
}

function getRuntime(state: GameState): MoonLordRuntime {
  let rt = runtimeMap.get(state);
  if (!rt) {
    rt = createInitialRuntime(state.moonLord);
    runtimeMap.set(state, rt);
  }
  return rt;
}

export function getMoonLordAnimState(state: GameState): Readonly<MoonLordRuntime> {
  return getRuntime(state);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }
  return current + Math.sign(target - current) * maxDelta;
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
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

function createDetachedEyeWisp(
  source: DetachedEyeSource,
  originX: number,
  originY: number,
): DetachedTrueEyeWisp {
  const config =
    source === 'left_hand'
      ? { angle: Math.PI * 1.15, rx: 195, ry: 112, speed: 1.15, bob: 0.4 }
      : source === 'right_hand'
        ? { angle: -Math.PI * 0.15, rx: 205, ry: 118, speed: -1.05, bob: 2.3 }
        : { angle: -Math.PI * 0.5, rx: 165, ry: 132, speed: 1.32, bob: 4.1 };

  return {
    source,
    x: originX,
    y: originY,
    orbitAngle: config.angle,
    orbitRadiusX: config.rx,
    orbitRadiusY: config.ry,
    orbitSpeed: config.speed,
    bobPhase: config.bob,
    trail: [{ x: originX, y: originY }],
  };
}

function syncDetachedEyes(ml: MoonLordState, rt: MoonLordRuntime): void {
  const sources: Array<{ source: DetachedEyeSource; part: MoonLordEyePart }> = [
    { source: 'left_hand', part: ml.leftHand },
    { source: 'right_hand', part: ml.rightHand },
    { source: 'forehead', part: ml.forehead },
  ];

  for (const { source, part } of sources) {
    const idx = rt.detachedEyes.findIndex((w) => w.source === source);
    if (!part.alive && idx === -1) {
      rt.detachedEyes.push(createDetachedEyeWisp(source, part.x, part.y));
    } else if (part.alive && idx !== -1) {
      rt.detachedEyes.splice(idx, 1);
    }
  }
}

function updateDetachedEyes(
  ml: MoonLordState,
  rt: MoonLordRuntime,
  dt: number,
): void {
  syncDetachedEyes(ml, rt);
  const anchorX = ml.x;
  const anchorY = ml.y - 14;
  const steer = 1 - Math.exp(-dt * 4.2);

  for (const wisp of rt.detachedEyes) {
    wisp.orbitAngle += wisp.orbitSpeed * dt;
    wisp.bobPhase += dt * 3.1;
    const targetX = anchorX + Math.cos(wisp.orbitAngle) * wisp.orbitRadiusX;
    const targetY =
      anchorY +
      Math.sin(wisp.orbitAngle) * wisp.orbitRadiusY +
      Math.sin(wisp.bobPhase) * 14;

    wisp.x += (targetX - wisp.x) * steer;
    wisp.y += (targetY - wisp.y) * steer;

    wisp.trail.unshift({ x: wisp.x, y: wisp.y });
    if (wisp.trail.length > DETACHED_TRAIL_MAX) {
      wisp.trail.length = DETACHED_TRAIL_MAX;
    }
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

/**
 * v2.23.0 player-update tick for Moon Bite. Returns the remaining seconds.
 * GameEngine calls this once per frame; keeping it pure makes the debuff easy
 * to unit-test without spinning up the renderer.
 */
export function tickMoonBite(player: PlayerState, dt: number): number {
  const remaining = Math.max(0, (player.moonBiteTimer ?? 0) - dt);
  player.moonBiteTimer = remaining;
  return remaining;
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
  runtimeMap.set(state, createInitialRuntime(ml));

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

    const rt = getRuntime(state);
    syncDetachedEyes(ml, rt);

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
  rt.breathPhase += dt * 2.0;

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

  // Decay hand recoil smoothly
  rt.leftRecoil = Math.max(0, rt.leftRecoil - dt * HAND_RECOIL_DECAY);
  rt.rightRecoil = Math.max(0, rt.rightRecoil - dt * HAND_RECOIL_DECAY);

  // Sync part world positions with organic breathing, hand-wave sway, charge pull-in & recoil kickback
  const breath = Math.sin(rt.breathPhase) * 6;
  const shoulderSwayX = Math.sin(rt.clock * 1.15) * 6;
  const handBobL =
    Math.sin(rt.clock * 2.4 + 0.5) * 11 + Math.cos(rt.clock * 1.3) * 3;
  const handBobR =
    Math.sin(rt.clock * 2.4 + Math.PI + 0.5) * 11 +
    Math.cos(rt.clock * 1.3 + 1.4) * 3;
  const handSwayX = Math.cos(rt.clock * 1.4) * 8;

  const leftKickX = rt.leftRecoil * -13 + rt.leftCharge * 6;
  const leftKickY = rt.leftRecoil * -11 - rt.leftCharge * 4;
  const rightKickX = rt.rightRecoil * 13 - rt.rightCharge * 6;
  const rightKickY = rt.rightRecoil * -11 - rt.rightCharge * 4;

  ml.leftHand.x = ml.x + LEFT_HAND_OFFSET_X - handSwayX + shoulderSwayX + leftKickX;
  ml.leftHand.y = ml.y + LEFT_HAND_OFFSET_Y + handBobL + leftKickY;

  ml.rightHand.x = ml.x + RIGHT_HAND_OFFSET_X + handSwayX + shoulderSwayX + rightKickX;
  ml.rightHand.y = ml.y + RIGHT_HAND_OFFSET_Y + handBobR + rightKickY;

  ml.forehead.x = ml.x + FOREHEAD_OFFSET_X + Math.sin(rt.headTilt) * 12;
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
      rt.leftRecoil = 1.0;
      rt.leftCharge = 0;
      ml.leftHand.shootTimer = HAND_SHOOT_INTERVAL;
    } else {
      rt.leftCharge =
        ml.leftHand.shootTimer <= HAND_CHARGE_WINDOW
          ? clamp01(1 - ml.leftHand.shootTimer / HAND_CHARGE_WINDOW)
          : 0;
    }
  } else {
    rt.leftCharge = 0;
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
      rt.rightRecoil = 1.0;
      rt.rightCharge = 0;
      ml.rightHand.shootTimer = HAND_SHOOT_INTERVAL;
    } else {
      rt.rightCharge =
        ml.rightHand.shootTimer <= HAND_CHARGE_WINDOW
          ? clamp01(1 - ml.rightHand.shootTimer / HAND_CHARGE_WINDOW)
          : 0;
    }
  } else {
    rt.rightCharge = 0;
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

  // v2.23.0 Moon Bite cycle: every 14s the player in sight is cut off from
  // lifesteal and natural regeneration for another 14s.
  rt.moonBiteCooldown -= dt;
  if (
    rt.moonBiteCooldown <= 0 &&
    Math.hypot(pX - ml.x, pY - ml.y) <= MOON_BITE_SIGHT_RANGE
  ) {
    player.moonBiteTimer = MOON_BITE_DURATION;
    rt.moonBiteCooldown = MOON_BITE_INTERVAL;
    callbacks?.onFloatingText?.(
      pX,
      player.y - 16,
      '月噬！吸血与再生受阻',
      '#c084fc',
    );
    callbacks?.onStatusMessage?.(
      '月亮领主降下月噬诅咒！14 秒内吸血与自然再生被阻断！',
    );
    callbacks?.onSpawnParticle?.(pX, pY, '#a855f7', 20);
    callbacks?.onScreenShake?.(0.25, 3);
  }

  // Phantasmal Deathray state machine (active while forehead alive or core exposed)
  const canFireRay = ml.forehead.alive || (ml.coreExposed && ml.core.alive);
  if (!canFireRay) {
    ml.rayState = 'idle';
    ml.rayTimer = RAY_IDLE_DURATION;
  } else {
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

  // Smooth eyelid openness & core shutter transitions (~0.25s for eyelids, ~0.35s for core shutter)
  const lidStep = dt / EYELID_TRANSITION_TIME;
  const shutterStep = dt / CORE_SHUTTER_TRANSITION_TIME;
  rt.leftEyelid = moveToward(
    rt.leftEyelid,
    ml.leftHand.alive && ml.leftHand.open ? 1 : 0,
    lidStep,
  );
  rt.rightEyelid = moveToward(
    rt.rightEyelid,
    ml.rightHand.alive && ml.rightHand.open ? 1 : 0,
    lidStep,
  );
  rt.foreheadEyelid = moveToward(
    rt.foreheadEyelid,
    ml.forehead.alive && ml.forehead.open ? 1 : 0,
    lidStep,
  );
  rt.coreShutter = moveToward(
    rt.coreShutter,
    ml.coreExposed && ml.core.alive ? 1 : 0,
    shutterStep,
  );

  // Dramatic head tilt & jaw-tentacle flare
  let targetTilt =
    clamp((pX - ml.x) * 0.00055, -0.14, 0.14) + Math.sin(rt.clock * 1.25) * 0.035;
  let targetJawFlare = 0;

  if (ml.rayState === 'telegraph') {
    const chargeP = clamp01(1 - ml.rayTimer / RAY_TELEGRAPH_DURATION);
    targetTilt =
      clamp(-Math.cos(ml.rayAngle) * 0.22, -0.22, 0.22) +
      Math.sin(rt.clock * 28) * 0.012 * chargeP;
    targetJawFlare = 0.35 + chargeP * 0.5;
  } else if (ml.rayState === 'firing') {
    targetTilt =
      clamp(-Math.cos(ml.rayAngle) * 0.28, -0.28, 0.28) +
      Math.sin(rt.clock * 40) * 0.018;
    targetJawFlare = 1.0;
  }

  const tiltEase = 1 - Math.exp(-dt * 6.5);
  rt.headTilt += (targetTilt - rt.headTilt) * tiltEase;
  rt.jawFlare += (targetJawFlare - rt.jawFlare) * (1 - Math.exp(-dt * 7.5));

  // Orbiting spectral True Eye phantoms for any broken sockets
  updateDetachedEyes(ml, rt, dt);
}

// ---------------------------------------------------------------------------
// Rendering — Iconic Eldritch Moon Lord (Pure Canvas2D Geometry Helpers)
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

function transformPt(
  ox: number,
  oy: number,
  lx: number,
  ly: number,
  cosA: number,
  sinA: number,
): [number, number] {
  return [ox + lx * cosA - ly * sinA, oy + lx * sinA + ly * cosA];
}

function traceRotatedEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle = 0,
): void {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const kx = rx * BEZIER_CIRCLE_KAPPA;
  const ky = ry * BEZIER_CIRCLE_KAPPA;

  const p0 = transformPt(cx, cy, rx, 0, cosA, sinA);
  const p1 = transformPt(cx, cy, 0, ry, cosA, sinA);
  const p2 = transformPt(cx, cy, -rx, 0, cosA, sinA);
  const p3 = transformPt(cx, cy, 0, -ry, cosA, sinA);

  const c0a = transformPt(cx, cy, rx, ky, cosA, sinA);
  const c0b = transformPt(cx, cy, kx, ry, cosA, sinA);
  const c1a = transformPt(cx, cy, -kx, ry, cosA, sinA);
  const c1b = transformPt(cx, cy, -rx, ky, cosA, sinA);
  const c2a = transformPt(cx, cy, -rx, -ky, cosA, sinA);
  const c2b = transformPt(cx, cy, -kx, -ry, cosA, sinA);
  const c3a = transformPt(cx, cy, kx, -ry, cosA, sinA);
  const c3b = transformPt(cx, cy, rx, -ky, cosA, sinA);

  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.bezierCurveTo(c0a[0], c0a[1], c0b[0], c0b[1], p1[0], p1[1]);
  ctx.bezierCurveTo(c1a[0], c1a[1], c1b[0], c1b[1], p2[0], p2[1]);
  ctx.bezierCurveTo(c2a[0], c2a[1], c2b[0], c2b[1], p3[0], p3[1]);
  ctx.bezierCurveTo(c3a[0], c3a[1], c3b[0], c3b[1], p0[0], p0[1]);
  ctx.closePath();
}

function solveTwoBoneIK(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  l1: number,
  l2: number,
  side: -1 | 1,
): { ex: number; ey: number } {
  const dx = tx - sx;
  const dy = ty - sy;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(l1 - l2) + 4;
  const maxDist = l1 + l2 - 2;
  const d = clamp(rawDist, minDist, maxDist);

  const ux = rawDist > 1e-5 ? dx / rawDist : side;
  const uy = rawDist > 1e-5 ? dy / rawDist : 0;

  const a = (l1 * l1 + d * d - l2 * l2) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));

  // Perpendicular oriented so the elbow bends downward/outward symmetrically
  const nx = side === 1 ? -uy : uy;
  const ny = side === 1 ? ux : -ux;

  return {
    ex: sx + ux * a + nx * h,
    ey: sy + uy * a + ny * h,
  };
}

function drawTaperedLimbSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  midBulge: number,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const midR = (r1 + r2) * 0.5 + midBulge;

  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.quadraticCurveTo(mx + nx * midR, my + ny * midR, x2 + nx * r2, y2 + ny * r2);
  ctx.quadraticCurveTo(
    x2 + (dx / len) * (r2 * 0.4),
    y2 + (dy / len) * (r2 * 0.4),
    x2 - nx * r2,
    y2 - ny * r2,
  );
  ctx.quadraticCurveTo(mx - nx * midR, my - ny * midR, x1 - nx * r1, y1 - ny * r1);
  ctx.quadraticCurveTo(
    x1 - (dx / len) * (r1 * 0.4),
    y1 - (dy / len) * (r1 * 0.4),
    x1 + nx * r1,
    y1 + ny * r1,
  );
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

function drawCosmicHalo(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  rt: MoonLordRuntime,
  now: number,
): void {
  const pulse = 1 + Math.sin(now * 0.0024 + rt.breathPhase * 0.25) * 0.055;
  const outerR = (ml.coreExposed ? 265 : 235) * pulse;
  const centerY = ml.y + 4;

  ctx.save();

  // Deep teal-indigo cosmic nebula cloud backdrop (normal blend for rich contrast)
  const deepNebula = ctx.createRadialGradient(
    ml.x,
    centerY,
    24,
    ml.x,
    centerY,
    outerR * 1.08,
  );
  deepNebula.addColorStop(0, 'rgba(19, 78, 74, 0.36)');
  deepNebula.addColorStop(0.45, 'rgba(30, 27, 75, 0.28)');
  deepNebula.addColorStop(0.78, 'rgba(15, 23, 42, 0.14)');
  deepNebula.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = deepNebula;
  ctx.beginPath();
  ctx.arc(ml.x, centerY, outerR * 1.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'lighter';

  // Drifting multi-lobe nebula wisps
  for (let i = 0; i < 3; i += 1) {
    const a = now * 0.00035 * (i % 2 === 0 ? 1 : -1) + (i * Math.PI * 2) / 3;
    const lx = ml.x + Math.cos(a) * 58;
    const ly = centerY + Math.sin(a) * 34;
    const lobeR = (128 + i * 18) * pulse;
    const lobe = ctx.createRadialGradient(lx, ly, 12, lx, ly, lobeR);
    lobe.addColorStop(
      0,
      i === 1
        ? 'rgba(79, 70, 229, 0.16)'
        : ml.coreExposed
          ? 'rgba(94, 234, 212, 0.22)'
          : 'rgba(45, 212, 191, 0.16)',
    );
    lobe.addColorStop(0.55, 'rgba(13, 148, 136, 0.10)');
    lobe.addColorStop(1, 'rgba(4, 47, 46, 0)');
    ctx.fillStyle = lobe;
    ctx.beginPath();
    ctx.arc(lx, ly, lobeR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dual counter-rotating arcane constellation rings
  const rotA = now * 0.00042;
  const rotB = -now * 0.00064;
  const innerRingR = 154 * pulse;
  const outerRingR = (ml.coreExposed ? 202 : 188) * pulse;
  const ringCy = ml.y - 8;

  // Inner arcane ring segments
  ctx.strokeStyle = ml.coreExposed
    ? 'rgba(153, 246, 228, 0.36)'
    : 'rgba(45, 212, 191, 0.26)';
  ctx.lineWidth = 2.1;
  for (let i = 0; i < 6; i += 1) {
    const start = rotA + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(ml.x, ringCy, innerRingR, start, start + 0.68);
    ctx.stroke();
  }

  // Outer celestial ring segments + lunar phase glyphs
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.20)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i += 1) {
    const start = rotB + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.arc(ml.x, ringCy, outerRingR, start + 0.12, start + 0.62);
    ctx.stroke();

    // Lunar phase glyph positioned at each 45-degree node
    const gx = ml.x + Math.cos(start) * outerRingR;
    const gy = ringCy + Math.sin(start) * outerRingR;
    const glyphR = i % 2 === 0 ? 6.5 : 4.8;

    if (i % 4 === 0) {
      // Full moon glyph with halo
      ctx.fillStyle = 'rgba(204, 251, 241, 0.42)';
      ctx.beginPath();
      ctx.arc(gx, gy, glyphR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(gx, gy, glyphR + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (i % 2 === 0) {
      // Crescent moon glyph (outer arc + inner crescent stroke)
      ctx.strokeStyle = 'rgba(153, 246, 228, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(gx, gy, glyphR, start - 1.1, start + 1.1);
      ctx.stroke();
    } else {
      // 4-point celestial star glyph
      ctx.fillStyle = 'rgba(165, 243, 252, 0.45)';
      drawFourPointStar(ctx, gx, gy, glyphR * 1.45, glyphR * 0.45);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(204, 251, 241, 0.20)';
    ctx.lineWidth = 1.4;
  }

  // Faint constellation spokes linking inner & outer rings
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.13)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i += 1) {
    const a1 = rotA + (i * Math.PI) / 3;
    const a2 = rotB + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(ml.x + Math.cos(a1) * innerRingR, ringCy + Math.sin(a1) * innerRingR);
    ctx.lineTo(ml.x + Math.cos(a2) * outerRingR, ringCy + Math.sin(a2) * outerRingR);
    ctx.stroke();
  }

  // Orbiting stardust motes
  for (let i = 0; i < 16; i += 1) {
    const speed = 0.0005 + (i % 5) * 0.00018;
    const dir = i % 2 === 0 ? 1 : -1;
    const angle = now * speed * dir + i * 1.37;
    const rad = (118 + (i * 19) % 108) * pulse;
    const mx = ml.x + Math.cos(angle) * rad;
    const my = ringCy + Math.sin(angle) * rad * 0.84;
    const twinkle = 0.3 + 0.65 * Math.abs(Math.sin(now * 0.003 + i * 1.9));
    const moteR = i % 3 === 0 ? 2.6 : 1.7;

    ctx.fillStyle =
      i % 4 === 0
        ? `rgba(240, 253, 250, ${(twinkle * 0.72).toFixed(3)})`
        : `rgba(94, 234, 212, ${(twinkle * 0.62).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(mx, my, moteR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawTorsoAndRibcage(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  rt: MoonLordRuntime,
  now: number,
  shutterOpen: number,
): void {
  const cx = ml.x;
  const breathY = Math.sin(rt.breathPhase) * 3.5;
  const cy = ml.y + breathY;
  const cavityX = ml.core.x;
  const cavityY = ml.core.y;

  ctx.save();

  // Broad muscular cosmic torso carapace silhouette
  const bodyGrad = ctx.createLinearGradient(cx, cy - 60, cx, cy + 136);
  bodyGrad.addColorStop(0, '#205d62');
  bodyGrad.addColorStop(0.32, '#14444a');
  bodyGrad.addColorStop(0.7, '#0a2b31');
  bodyGrad.addColorStop(1, 'rgba(4, 20, 26, 0.12)');

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 110, cy - 34);
  ctx.bezierCurveTo(cx - 126, cy + 8, cx - 102, cy + 72, cx - 74, cy + 104);
  ctx.quadraticCurveTo(cx - 40, cy + 136, cx, cy + 122);
  ctx.quadraticCurveTo(cx + 40, cy + 136, cx + 74, cy + 104);
  ctx.bezierCurveTo(cx + 102, cy + 72, cx + 126, cy + 8, cx + 110, cy - 34);
  ctx.bezierCurveTo(cx + 70, cy - 62, cx + 32, cy - 58, cx, cy - 54);
  ctx.bezierCurveTo(cx - 32, cy - 58, cx - 70, cy - 62, cx - 110, cy - 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted pectoral muscle shading & clavicle ridges
  for (const side of [-1, 1] as const) {
    const pecGrad = ctx.createLinearGradient(
      cx + side * 20,
      cy - 48,
      cx + side * 116,
      cy + 10,
    );
    pecGrad.addColorStop(0, '#2c7a7b');
    pecGrad.addColorStop(0.55, '#114448');
    pecGrad.addColorStop(1, '#072227');

    ctx.fillStyle = pecGrad;
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(cx + side * 28, cy - 46);
    ctx.bezierCurveTo(
      cx + side * 86,
      cy - 58,
      cx + side * 128,
      cy - 44,
      cx + side * 118,
      cy - 2,
    );
    ctx.quadraticCurveTo(cx + side * 90, cy + 14, cx + side * 62, cy - 6);
    ctx.quadraticCurveTo(cx + side * 42, cy - 18, cx + side * 28, cy - 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Armored shoulder bone crest
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + side * 52, cy - 46);
    ctx.quadraticCurveTo(cx + side * 96, cy - 52, cx + side * 114, cy - 26);
    ctx.stroke();

    // Glowing turquoise deltoid energy veins
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + side * 40, cy - 36);
    ctx.quadraticCurveTo(cx + side * 74, cy - 30, cx + side * 96, cy - 14);
    ctx.stroke();
  }

  // Deep open thoracic cavity
  const cavGrad = ctx.createRadialGradient(
    cavityX,
    cavityY,
    8,
    cavityX,
    cavityY,
    62,
  );
  cavGrad.addColorStop(0, '#041a22');
  cavGrad.addColorStop(0.7, '#020c12');
  cavGrad.addColorStop(1, '#010609');
  ctx.fillStyle = cavGrad;
  traceRotatedEllipse(ctx, cavityX, cavityY + 2, 54, 58, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.42)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Glowing cyan spinal column visible inside the thoracic cavity
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cavityX, cavityY - 52);
  ctx.lineTo(cavityX, cavityY + 56);
  ctx.stroke();

  for (let v = 0; v < 6; v += 1) {
    const vy = cavityY - 42 + v * 17;
    const vw = 18 - Math.abs(v - 2.5) * 2;
    ctx.fillStyle = '#0e3c42';
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 1.3;
    roundedRect(ctx, cavityX - vw * 0.5, vy - 5, vw, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Bioluminescent spinal node
    ctx.fillStyle = 'rgba(153, 246, 228, 0.85)';
    ctx.beginPath();
    ctx.arc(cavityX, vy, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Beating Lunar Heart Core (biomechanical dual-chamber heart + radiating veins)
  const beatRate = ml.coreExposed ? 0.0082 : 0.0046;
  const beatPhase = now * beatRate;
  const lub = Math.pow(Math.max(0, Math.sin(beatPhase)), 4);
  const dub = Math.pow(Math.max(0, Math.sin(beatPhase - 0.58)), 4) * 0.55;
  const heartPulse = 1 + (lub + dub) * (ml.coreExposed ? 0.14 : 0.06);
  const coreR = ml.core.radius * heartPulse;
  const exposureIntensity = 0.35 + shutterOpen * 0.65;

  // Heart aura bloom
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const coreHalo = ctx.createRadialGradient(
    cavityX,
    cavityY,
    4,
    cavityX,
    cavityY,
    coreR * (1.55 + shutterOpen * 0.65),
  );
  coreHalo.addColorStop(
    0,
    `rgba(240, 253, 250, ${(0.35 + shutterOpen * 0.6).toFixed(3)})`,
  );
  coreHalo.addColorStop(
    0.38,
    `rgba(45, 212, 191, ${(0.28 + shutterOpen * 0.42).toFixed(3)})`,
  );
  coreHalo.addColorStop(0.76, 'rgba(13, 148, 136, 0.14)');
  coreHalo.addColorStop(1, 'rgba(13, 148, 136, 0)');
  ctx.fillStyle = coreHalo;
  ctx.beginPath();
  ctx.arc(cavityX, cavityY, coreR * (1.55 + shutterOpen * 0.65), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Radiating vascular energy veins anchoring the Lunar Heart into the cavity
  ctx.strokeStyle = `rgba(94, 234, 212, ${(0.32 + shutterOpen * 0.5).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  const veinAngles = [-2.4, -1.9, -1.25, -0.75, 0.65, 1.3, 1.95, 2.5];
  for (let i = 0; i < veinAngles.length; i += 1) {
    const a = veinAngles[i];
    const wobble = Math.sin(now * 0.005 + i * 1.4) * 5;
    const x1 = cavityX + Math.cos(a) * (coreR * 0.72);
    const y1 = cavityY + Math.sin(a) * (coreR * 0.72);
    const xm = cavityX + Math.cos(a + 0.12) * (coreR * 1.15) + wobble * 0.4;
    const ym = cavityY + Math.sin(a + 0.12) * (coreR * 1.15);
    const x2 = cavityX + Math.cos(a) * 52;
    const y2 = cavityY + Math.sin(a) * 54;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(xm, ym, x2, y2);
    ctx.stroke();
  }

  // Dual glowing biomechanical heart chambers
  const heartGrad = ctx.createRadialGradient(
    cavityX - 5,
    cavityY - 6,
    3,
    cavityX,
    cavityY,
    coreR * 1.05,
  );
  heartGrad.addColorStop(0, ml.coreExposed ? '#ffffff' : '#ccfbf1');
  heartGrad.addColorStop(
    0.34,
    ml.core.invulnTimer > 0 ? '#fef08a' : ml.coreExposed ? '#99f6e4' : '#5eead4',
  );
  heartGrad.addColorStop(0.72, '#14b8a6');
  heartGrad.addColorStop(1, '#083344');

  ctx.fillStyle = heartGrad;
  ctx.strokeStyle = ml.coreExposed ? '#f0fdfa' : '#5eead4';
  ctx.lineWidth = 2;

  // Left & right heart chambers
  traceRotatedEllipse(
    ctx,
    cavityX - coreR * 0.24,
    cavityY - coreR * 0.06,
    coreR * 0.62,
    coreR * 0.86,
    -0.22,
  );
  ctx.fill();
  ctx.stroke();

  traceRotatedEllipse(
    ctx,
    cavityX + coreR * 0.24,
    cavityY - coreR * 0.06,
    coreR * 0.62,
    coreR * 0.86,
    0.22,
  );
  ctx.fill();
  ctx.stroke();

  // Central ventricular glow core & rune ring
  ctx.fillStyle = `rgba(240, 253, 250, ${(0.5 + exposureIntensity * 0.45).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(cavityX, cavityY + 2, coreR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.4 + shutterOpen * 0.5).toFixed(3)})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cavityX, cavityY + 2, coreR * 0.66, 0, Math.PI * 2);
  ctx.stroke();

  // Crackling cyan-white plasma arcs when core is exposed
  if (shutterOpen > 0.15 && ml.core.alive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const arcCount = 5;
    for (let i = 0; i < arcCount; i += 1) {
      const baseA = now * 0.0045 + (i * Math.PI * 2) / arcCount;
      const rStart = coreR * 0.72;
      const rEnd = coreR * (1.35 + shutterOpen * 0.38);
      const sx = cavityX + Math.cos(baseA) * rStart;
      const sy = cavityY + Math.sin(baseA) * rStart;
      const midA = baseA + Math.sin(now * 0.025 + i * 3.1) * 0.34;
      const mx = cavityX + Math.cos(midA) * ((rStart + rEnd) * 0.5);
      const my = cavityY + Math.sin(midA) * ((rStart + rEnd) * 0.5);
      const ex = cavityX + Math.cos(baseA + 0.18) * rEnd;
      const ey = cavityY + Math.sin(baseA + 0.18) * rEnd;

      ctx.strokeStyle = `rgba(153, 246, 228, ${(shutterOpen * 0.82).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${(shutterOpen * 0.95).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5 pairs of curved ivory-jade ribs wrapping the thoracic cavity (smoothly splay open with shutterOpen)
  const splay = smoothstep01(shutterOpen);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i += 1) {
    const t = i / 4; // 0 top .. 1 bottom
    const ry = cavityY - 40 + i * 20;
    const outerReach = 84 - t * 18;
    const innerClosed = 14 + t * 8;
    const innerOpen = 46 + t * 5;
    const tipXOff = innerClosed + (innerOpen - innerClosed) * splay;
    const tipYDrop = 10 - splay * 6;
    const ribWidth = 7.2 - t * 1.4;

    for (const side of [-1, 1] as const) {
      const x0 = cx + side * outerReach;
      const y0 = ry - 6;
      const cx1 = cx + side * (outerReach * 0.72);
      const cy1 = ry + 13 - splay * 5;
      const x1 = cx + side * tipXOff;
      const y1 = ry + tipYDrop;

      // Dark depth shadow underside
      ctx.strokeStyle = '#041a1f';
      ctx.lineWidth = ribWidth + 4.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + 2);
      ctx.quadraticCurveTo(cx1, cy1 + 2.5, x1, y1 + 2);
      ctx.stroke();

      // Ivory-jade bone body
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = ribWidth;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx1, cy1, x1, y1);
      ctx.stroke();

      // Luminous ivory top rim highlight
      ctx.strokeStyle = '#e6fffa';
      ctx.lineWidth = Math.max(1.4, ribWidth * 0.34);
      ctx.beginPath();
      ctx.moveTo(x0, y0 - 1.2);
      ctx.quadraticCurveTo(cx1, cy1 - 1.4, x1, y1 - 1.2);
      ctx.stroke();
    }
  }

  // Arcane seal chains & rotating turquoise runic shield rings when sealed (shutterOpen < 1)
  const sealAlpha = clamp01(1 - splay);
  if (sealAlpha > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Diagonal arcane binding chains across the chest
    const chainSpan = 56 + splay * 18;
    ctx.strokeStyle = `rgba(94, 234, 212, ${(sealAlpha * 0.62).toFixed(3)})`;
    ctx.lineWidth = 3;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([7, 5]);
    }
    ctx.beginPath();
    ctx.moveTo(cavityX - chainSpan, cavityY - 40);
    ctx.lineTo(cavityX + chainSpan, cavityY + 40);
    ctx.moveTo(cavityX + chainSpan, cavityY - 40);
    ctx.lineTo(cavityX - chainSpan, cavityY + 40);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }

    // Rotating translucent runic shield rings
    const rSeal1 = 42 + splay * 14;
    const rSeal2 = 54 + splay * 18;
    const a1 = now * 0.0016;
    const a2 = -now * 0.0022;

    ctx.strokeStyle = `rgba(153, 246, 228, ${(sealAlpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i += 1) {
      const start = a1 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(cavityX, cavityY, rSeal1, start, start + 0.95);
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(45, 212, 191, ${(sealAlpha * 0.55).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i += 1) {
      const start = a2 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(cavityX, cavityY, rSeal2, start, start + 0.55);
      ctx.stroke();
    }

    // Central lock diamond emblem
    ctx.fillStyle = `rgba(204, 251, 241, ${(sealAlpha * 0.65).toFixed(3)})`;
    drawFourPointStar(ctx, cavityX, cavityY, 13 * sealAlpha, 5 * sealAlpha);
    ctx.fill();

    ctx.restore();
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
  openness: number,
  charge: number,
  recoil: number,
): void {
  const shoulderX = ml.x + side * 94;
  const shoulderY = ml.y - 22;
  const wristX = hand.x - side * (hand.radius * 0.45);
  const wristY = hand.y + 8;

  // 2-Bone IK elbow solve
  const { ex: elbowX, ey: elbowY } = solveTwoBoneIK(
    shoulderX,
    shoulderY,
    wristX,
    wristY,
    76,
    66,
    side,
  );

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // --- Sculpted Upper Arm ---
  const upperGrad = ctx.createLinearGradient(shoulderX, shoulderY, elbowX, elbowY);
  upperGrad.addColorStop(0, '#1e5c61');
  upperGrad.addColorStop(0.55, '#114348');
  upperGrad.addColorStop(1, '#08272d');

  drawTaperedLimbSegment(ctx, shoulderX, shoulderY, 20, elbowX, elbowY, 15, 4);
  ctx.fillStyle = upperGrad;
  ctx.strokeStyle = '#04161b';
  ctx.lineWidth = 3;
  ctx.fill();
  ctx.stroke();

  // Upper arm pale-jade bone ridge highlight
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(shoulderX + side * 6, shoulderY - 4);
  ctx.quadraticCurveTo(
    (shoulderX + elbowX) * 0.5 + side * 12,
    (shoulderY + elbowY) * 0.5,
    elbowX + side * 5,
    elbowY - 3,
  );
  ctx.stroke();

  // Glowing turquoise vein conduit (upper arm)
  ctx.strokeStyle = `rgba(45, 212, 191, ${(0.55 + charge * 0.4).toFixed(3)})`;
  ctx.lineWidth = 2.6 + charge * 1.4;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.quadraticCurveTo(
    (shoulderX + elbowX) * 0.5 - side * 4,
    (shoulderY + elbowY) * 0.5 + 3,
    elbowX,
    elbowY,
  );
  ctx.stroke();

  // --- Muscular Forearm ---
  const foreGrad = ctx.createLinearGradient(elbowX, elbowY, wristX, wristY);
  foreGrad.addColorStop(0, '#164e54');
  foreGrad.addColorStop(0.5, '#1f6468');
  foreGrad.addColorStop(1, '#0c3238');

  drawTaperedLimbSegment(ctx, elbowX, elbowY, 15, wristX, wristY, 13, 3.5);
  ctx.fillStyle = foreGrad;
  ctx.strokeStyle = '#04161b';
  ctx.lineWidth = 2.8;
  ctx.fill();
  ctx.stroke();

  // Glowing turquoise vein conduit (forearm -> palm)
  ctx.strokeStyle = `rgba(94, 234, 212, ${(0.6 + charge * 0.35).toFixed(3)})`;
  ctx.lineWidth = 2.4 + charge * 1.6;
  ctx.beginPath();
  ctx.moveTo(elbowX, elbowY);
  ctx.quadraticCurveTo(
    (elbowX + wristX) * 0.5,
    (elbowY + wristY) * 0.5 - 5,
    hand.x,
    hand.y,
  );
  ctx.stroke();

  // --- Armored Elbow Joint & Spiked Bone Ridge ---
  const spurAngle = Math.atan2(elbowY - shoulderY, elbowX - shoulderX) + side * 0.4;
  const spurTipX = elbowX + Math.cos(spurAngle) * 20;
  const spurTipY = elbowY + Math.sin(spurAngle) * 20;

  ctx.fillStyle = '#1b5e63';
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(elbowX - Math.sin(spurAngle) * 9, elbowY + Math.cos(spurAngle) * 9);
  ctx.quadraticCurveTo(
    (elbowX + spurTipX) * 0.5,
    (elbowY + spurTipY) * 0.5,
    spurTipX,
    spurTipY,
  );
  ctx.quadraticCurveTo(
    (elbowX + spurTipX) * 0.5,
    (elbowY + spurTipY) * 0.5,
    elbowX + Math.sin(spurAngle) * 9,
    elbowY - Math.cos(spurAngle) * 9,
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0d3b3e';
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(elbowX, elbowY, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing joint core
  ctx.fillStyle = 'rgba(153, 246, 228, 0.85)';
  ctx.beginPath();
  ctx.arc(elbowX, elbowY, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // --- Expressive Giant Clawed Hand: 5 Articulated Jointed Fingers + Curved Claws ---
  const r = hand.radius;
  // Dynamic curl/splay: open & recoil splay wide, closed & charge curl inward
  const splayFactor = clamp(
    openness * 0.75 + recoil * 0.55 - charge * 0.38,
    -0.25,
    1.25,
  );
  const fingerDefs = [
    { base: -2.02, len1: r * 0.84, len2: r * 0.68, thick: 9.5, isThumb: false },
    { base: -1.62, len1: r * 0.96, len2: r * 0.78, thick: 10.2, isThumb: false },
    { base: -1.2, len1: r * 0.92, len2: r * 0.74, thick: 9.6, isThumb: false },
    { base: -0.72, len1: r * 0.78, len2: r * 0.62, thick: 8.8, isThumb: false },
    { base: 0.34, len1: r * 0.7, len2: r * 0.56, thick: 10.0, isThumb: true },
  ];

  for (let i = 0; i < fingerDefs.length; i += 1) {
    const fd = fingerDefs[i];
    // Fan spread widens when splayFactor is high
    const spreadShift = (i - 2) * (splayFactor - 0.5) * 0.14;
    const rawAngle = fd.base + spreadShift;
    const baseAngle = side === -1 ? Math.PI - rawAngle : rawAngle;
    const wave = Math.sin(now * 0.0042 + i * 1.05 + side * 0.7) * 0.07;

    // Knuckle anchor around the palm rim
    const kx = hand.x + Math.cos(baseAngle) * (r * 1.02);
    const ky = hand.y + Math.sin(baseAngle) * (r * 1.02);

    // Joint 1 (proximal phalanx)
    const ang1 = baseAngle + wave;
    const jx = kx + Math.cos(ang1) * fd.len1;
    const jy = ky + Math.sin(ang1) * fd.len1;

    // Joint 2 (distal phalanx curls inward when closed/charging, extends straight on splay/recoil)
    const curlSign = fd.isThumb ? -side : side;
    const curlBend = (1 - splayFactor) * 0.62 * curlSign;
    const ang2 = ang1 + curlBend + wave * 0.6;
    const tx = jx + Math.cos(ang2) * fd.len2;
    const ty = jy + Math.sin(ang2) * fd.len2;

    // Curved dark-teal razor claw tip
    const clawAng = ang2 + curlSign * (0.42 + (1 - splayFactor) * 0.28);
    const clawLen = r * 0.52;
    const clawCtrlX = tx + Math.cos(ang2) * (clawLen * 0.58);
    const clawCtrlY = ty + Math.sin(ang2) * (clawLen * 0.58);
    const clawTipX = tx + Math.cos(clawAng) * clawLen;
    const clawTipY = ty + Math.sin(clawAng) * clawLen;

    // Proximal phalanx
    ctx.strokeStyle = '#051d22';
    ctx.lineWidth = fd.thick + 3.4;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(jx, jy);
    ctx.stroke();

    ctx.strokeStyle = '#1b6468';
    ctx.lineWidth = fd.thick - 1.5;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(jx, jy);
    ctx.stroke();

    // Distal phalanx
    ctx.strokeStyle = '#051d22';
    ctx.lineWidth = fd.thick + 1.2;
    ctx.beginPath();
    ctx.moveTo(jx, jy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#248283';
    ctx.lineWidth = fd.thick - 3.2;
    ctx.beginPath();
    ctx.moveTo(jx, jy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // Knuckle highlight node
    ctx.fillStyle = '#99f6e4';
    ctx.beginPath();
    ctx.arc(jx, jy, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Curved dark-teal claw with pale cyan razor edge
    ctx.strokeStyle = '#031318';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(clawCtrlX, clawCtrlY, clawTipX, clawTipY);
    ctx.stroke();

    ctx.strokeStyle = '#0f4c52';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(clawCtrlX, clawCtrlY, clawTipX, clawTipY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(153, 246, 228, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(clawCtrlX, clawCtrlY, clawTipX, clawTipY);
    ctx.stroke();
  }

  // --- Anatomically Shaped Palm Backing & Tendon Ridges ---
  const palmGrad = ctx.createRadialGradient(
    hand.x - side * 4,
    hand.y - 6,
    5,
    hand.x,
    hand.y,
    r * 1.48,
  );
  palmGrad.addColorStop(0, '#226b6e');
  palmGrad.addColorStop(0.58, '#104046');
  palmGrad.addColorStop(1, '#041a1f');
  ctx.fillStyle = palmGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.2;

  ctx.beginPath();
  ctx.moveTo(hand.x - r * 1.26, hand.y - r * 0.42);
  ctx.bezierCurveTo(
    hand.x - r * 0.9,
    hand.y - r * 1.46,
    hand.x + r * 0.9,
    hand.y - r * 1.46,
    hand.x + r * 1.26,
    hand.y - r * 0.42,
  );
  ctx.bezierCurveTo(
    hand.x + r * 1.42,
    hand.y + r * 0.45,
    hand.x + r * 0.85,
    hand.y + r * 1.38,
    hand.x,
    hand.y + r * 1.36,
  );
  ctx.bezierCurveTo(
    hand.x - r * 0.85,
    hand.y + r * 1.38,
    hand.x - r * 1.42,
    hand.y + r * 0.45,
    hand.x - r * 1.26,
    hand.y - r * 0.42,
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Radial tendon ridges framing the palm eye socket
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.34)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + 0.25;
    ctx.beginPath();
    ctx.moveTo(hand.x + Math.cos(a) * (r * 0.98), hand.y + Math.sin(a) * (r * 0.98));
    ctx.lineTo(hand.x + Math.cos(a) * (r * 1.28), hand.y + Math.sin(a) * (r * 1.28));
    ctx.stroke();
  }

  // Raised palm eye socket rim
  ctx.strokeStyle = '#062026';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(hand.x, hand.y, r * 1.04, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();

  // Draw the living palm True Eye
  drawTrueEye(ctx, hand, targetX, targetY, now, openness, false);

  // Pre-shot glowing teal-cyan charge sigil ring & release shockwave
  if (hand.alive && (charge > 0.02 || recoil > 0.04)) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (charge > 0.02) {
      const sigilR = r * (1.78 - charge * 0.62);
      const rot = now * 0.006 * side;
      ctx.strokeStyle = `rgba(94, 234, 212, ${(charge * 0.88).toFixed(3)})`;
      ctx.lineWidth = 1.8 + charge * 2.2;
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, sigilR, 0, Math.PI * 2);
      ctx.stroke();

      // 4 rotating charge sigil ticks
      ctx.strokeStyle = `rgba(240, 253, 250, ${(charge * 0.92).toFixed(3)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        const a = rot + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(
          hand.x + Math.cos(a) * (sigilR - 6),
          hand.y + Math.sin(a) * (sigilR - 6),
        );
        ctx.lineTo(
          hand.x + Math.cos(a) * (sigilR + 8),
          hand.y + Math.sin(a) * (sigilR + 8),
        );
        ctx.stroke();
      }
    }

    if (recoil > 0.04) {
      const waveR = r * (1.2 + (1 - recoil) * 1.35);
      ctx.strokeStyle = `rgba(153, 246, 228, ${(recoil * 0.72).toFixed(3)})`;
      ctx.lineWidth = 3 * recoil + 0.8;
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, waveR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawEldritchHead(
  ctx: CanvasRenderingContext2D,
  ml: MoonLordState,
  rt: MoonLordRuntime,
  targetX: number,
  targetY: number,
  now: number,
  foreheadOpenness: number,
): void {
  const hx = ml.forehead.x;
  const hy = ml.forehead.y + 10;
  const cosT = Math.cos(rt.headTilt);
  const sinT = Math.sin(rt.headTilt);
  const pt = (lx: number, ly: number): [number, number] =>
    transformPt(hx, hy, lx, ly, cosT, sinT);

  const flare = rt.jawFlare;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // --- 6 Independently Animated Multi-Segment Bezier Cthulhu Beard Tentacles ---
  const tentacleAnchors = [-38, -23, -8, 8, 23, 38];
  for (let i = 0; i < tentacleAnchors.length; i += 1) {
    const lx0 = tentacleAnchors[i];
    const sideNorm = (i - 2.5) / 2.5; // -1 .. +1
    const baseLen = 58 + (1 - Math.abs(sideNorm)) * 22;
    const phase = i * 1.15;
    const wave1 = Math.sin(now * 0.0048 + phase) * (11 + flare * 8);
    const wave2 = Math.cos(now * 0.0062 + phase * 1.3) * (14 + flare * 12);
    const flareOut = sideNorm * flare * 34;

    const p0 = pt(lx0, 32);
    const c1 = pt(lx0 + sideNorm * 6 + wave1 * 0.55 + flareOut * 0.35, 32 + baseLen * 0.36);
    const c2 = pt(
      lx0 + sideNorm * 14 + wave2 * 0.72 + flareOut * 0.82,
      32 + baseLen * 0.74,
    );
    const p3 = pt(
      lx0 + sideNorm * 16 + wave1 * 0.9 + flareOut,
      32 + baseLen - flare * 8,
    );

    const widthBase = 11.5 - Math.abs(sideNorm) * 2.5;

    // Deep abyssal shadow outline
    ctx.strokeStyle = '#04171c';
    ctx.lineWidth = widthBase + 3.8;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p3[0], p3[1]);
    ctx.stroke();

    // Slate-teal organic tentacle flesh
    ctx.strokeStyle = '#13555a';
    ctx.lineWidth = widthBase - 1.2;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p3[0], p3[1]);
    ctx.stroke();

    // Inner jade ridge highlight
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p3[0], p3[1]);
    ctx.stroke();

    // Bioluminescent cyan suction spots along each Bezier tentacle
    for (let s = 1; s <= 3; s += 1) {
      const t = s * 0.26;
      const omt = 1 - t;
      const sx =
        omt * omt * omt * p0[0] +
        3 * omt * omt * t * c1[0] +
        3 * omt * t * t * c2[0] +
        t * t * t * p3[0];
      const sy =
        omt * omt * omt * p0[1] +
        3 * omt * omt * t * c1[1] +
        3 * omt * t * t * c2[1] +
        t * t * t * p3[1];

      const spotPulse = 0.65 + 0.35 * Math.sin(now * 0.007 + i + s * 1.2);
      ctx.fillStyle = `rgba(153, 246, 228, ${(spotPulse * (0.72 + flare * 0.25)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4 - s * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Coronal Horn-Crests Flanking the Upper Cranium ---
  for (const side of [-1, 1] as const) {
    const h0 = pt(side * 42, -46);
    const h1 = pt(side * 86, -74);
    const h2 = pt(side * 96, -34);
    const h3 = pt(side * 60, -14);

    ctx.fillStyle = '#0f3d42';
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(h0[0], h0[1]);
    ctx.quadraticCurveTo(h1[0], h1[1], h2[0], h2[1]);
    ctx.quadraticCurveTo(pt(side * 76, -24)[0], pt(side * 76, -24)[1], h3[0], h3[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // --- Towering Alien Cranium Dome ---
  const headGrad = ctx.createRadialGradient(
    pt(0, -28)[0],
    pt(0, -28)[1],
    10,
    hx,
    hy,
    84,
  );
  headGrad.addColorStop(0, '#2a7b7e');
  headGrad.addColorStop(0.42, '#144c52');
  headGrad.addColorStop(0.82, '#08272e');
  headGrad.addColorStop(1, '#031217');

  const topCrown = pt(0, -78);
  const rTopC1 = pt(56, -74);
  const rTopC2 = pt(82, -16);
  const rJaw = pt(58, 34);
  const rChinC = pt(28, 52);
  const chin = pt(0, 44);
  const lChinC = pt(-28, 52);
  const lJaw = pt(-58, 34);
  const lTopC2 = pt(-82, -16);
  const lTopC1 = pt(-56, -74);

  ctx.fillStyle = headGrad;
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(topCrown[0], topCrown[1]);
  ctx.bezierCurveTo(rTopC1[0], rTopC1[1], rTopC2[0], rTopC2[1], rJaw[0], rJaw[1]);
  ctx.quadraticCurveTo(rChinC[0], rChinC[1], chin[0], chin[1]);
  ctx.quadraticCurveTo(lChinC[0], lChinC[1], lJaw[0], lJaw[1]);
  ctx.bezierCurveTo(lTopC2[0], lTopC2[1], lTopC1[0], lTopC1[1], topCrown[0], topCrown[1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted armored brow plates & lunar highlight crest
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.55)';
  ctx.lineWidth = 2.2;
  for (const side of [-1, 1] as const) {
    const b0 = pt(side * 12, -52);
    const b1 = pt(side * 46, -42);
    const b2 = pt(side * 58, -10);
    ctx.beginPath();
    ctx.moveTo(b0[0], b0[1]);
    ctx.quadraticCurveTo(b1[0], b1[1], b2[0], b2[1]);
    ctx.stroke();

    // Cheek armor groove
    const c0 = pt(side * 52, 10);
    const c1 = pt(side * 34, 34);
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(c0[0], c0[1]);
    ctx.lineTo(c1[0], c1[1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(204, 251, 241, 0.55)';
    ctx.lineWidth = 2.2;
  }

  // Metallic lunar crown sheen highlight
  const crownTop = pt(0, -68);
  const crownMid = pt(0, -48);
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(crownTop[0], crownTop[1]);
  ctx.lineTo(crownMid[0], crownMid[1]);
  ctx.stroke();

  // --- 4 Glowing Teal Cheek/Temple Mini-Eyes (2 pairs flanking forehead True Eye) ---
  const sideEyes: Array<[number, number, number]> = [
    [-38, 4, 7.0],
    [38, 4, 7.0],
    [-28, 22, 5.2],
    [28, 22, 5.2],
  ];
  for (const [ox, oy, er] of sideEyes) {
    const [ex, ey] = pt(ox, oy);
    const lookA = Math.atan2(targetY - ey, targetX - ex);

    // Outer teal glow
    ctx.fillStyle =
      flare > 0.2 ? 'rgba(204, 251, 241, 0.92)' : 'rgba(94, 234, 212, 0.35)';
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Mini-eye sclera
    ctx.fillStyle = '#ccfbf1';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tracking dark pupil
    const px = ex + Math.cos(lookA) * (er * 0.28);
    const py = ey + Math.sin(lookA) * (er * 0.28);
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(px, py, er * 0.44, 0, Math.PI * 2);
    ctx.fill();

    // Tiny catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px - er * 0.16, py - er * 0.16, er * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Central giant Forehead True Eye
  drawTrueEye(
    ctx,
    ml.forehead,
    targetX,
    targetY,
    now,
    foreheadOpenness,
    ml.rayState !== 'idle',
  );
}

function drawTrueEye(
  ctx: CanvasRenderingContext2D,
  eye: MoonLordEyePart,
  targetX: number,
  targetY: number,
  now: number,
  openness: number,
  rayActive: boolean,
): void {
  const r = eye.radius;
  const ex = eye.x;
  const ey = eye.y;

  ctx.save();

  if (!eye.alive) {
    // Cracked smoking hollow void socket
    const voidGrad = ctx.createRadialGradient(ex, ey, 3, ex, ey, r * 0.96);
    voidGrad.addColorStop(0, '#010608');
    voidGrad.addColorStop(0.72, '#031319');
    voidGrad.addColorStop(1, '#0c353b');
    ctx.fillStyle = voidGrad;
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.5)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.94, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Jagged fracture cracks radiating from socket rim
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i += 1) {
      const a = i * 1.28 + 0.4;
      const x1 = ex + Math.cos(a) * (r * 0.72);
      const y1 = ey + Math.sin(a) * (r * 0.72);
      const xm = ex + Math.cos(a + 0.14) * (r * 1.02);
      const ym = ey + Math.sin(a + 0.14) * (r * 1.02);
      const x2 = ex + Math.cos(a - 0.08) * (r * 1.24);
      const y2 = ey + Math.sin(a - 0.08) * (r * 1.24);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(xm, ym);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Rising spectral cyan smoke wisps
    for (let i = 0; i < 4; i += 1) {
      const phase = (now * 0.0014 + i * 0.25) % 1;
      const sx = ex + Math.sin(now * 0.0032 + i * 2.1) * 9;
      const sy = ey - phase * 32;
      const alpha = (1 - phase) * 0.45;
      ctx.fillStyle = `rgba(94, 234, 212, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5 + phase * 9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    return;
  }

  const easedOpen = smoothstep01(openness);

  // Deep recessed socket shadow
  ctx.fillStyle = '#020b0f';
  ctx.beginPath();
  ctx.arc(ex, ey, r * 1.06, 0, Math.PI * 2);
  ctx.fill();

  // Outer additive glow (scales with eyelid openness and Deathray charge)
  if (easedOpen > 0.04) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glowR = r * (1.45 + (rayActive ? 0.35 : 0));
    const glow = ctx.createRadialGradient(ex, ey, r * 0.35, ex, ey, glowR);
    glow.addColorStop(
      0,
      `rgba(153, 246, 228, ${(easedOpen * (rayActive ? 0.68 : 0.46)).toFixed(3)})`,
    );
    glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- Layered Glowing Sclera ---
  const scleraGrad = ctx.createRadialGradient(
    ex - r * 0.16,
    ey - r * 0.16,
    2,
    ex,
    ey,
    r,
  );
  scleraGrad.addColorStop(0, '#ffffff');
  scleraGrad.addColorStop(0.55, eye.invulnTimer > 0 ? '#fef08a' : '#e6fffa');
  scleraGrad.addColorStop(0.86, '#5eead4');
  scleraGrad.addColorStop(1, '#0f766e');

  ctx.fillStyle = scleraGrad;
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  // Delicate sclera rim filaments
  if (easedOpen > 0.15) {
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.36)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i += 1) {
      const a = i * (Math.PI / 3) + 0.3;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a) * (r * 0.68), ey + Math.sin(a) * (r * 0.68));
      ctx.lineTo(ex + Math.cos(a) * (r * 0.94), ey + Math.sin(a) * (r * 0.94));
      ctx.stroke();
    }
  }

  // --- Iridescent Cyan-Emerald Iris Rings + Tracking Slit-Pupil ---
  const lookAngle = Math.atan2(targetY - ey, targetX - ex);
  const lookDist = r * 0.26 * easedOpen;
  const px = ex + Math.cos(lookAngle) * lookDist;
  const py = ey + Math.sin(lookAngle) * lookDist;
  const irisR = r * 0.56;

  const irisGrad = ctx.createRadialGradient(px, py, 2, px, py, irisR);
  irisGrad.addColorStop(0, rayActive ? '#f0fdfa' : '#a7f3d0');
  irisGrad.addColorStop(0.45, '#2dd4bf');
  irisGrad.addColorStop(0.82, '#0d9488');
  irisGrad.addColorStop(1, '#064e3b');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(px, py, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Iridescent inner iris ring
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(px, py, irisR * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  // Vertical eldritch slit-pupil (slightly angled toward player)
  const slitTilt = clamp(Math.cos(lookAngle) * 0.18, -0.18, 0.18);
  const slitRx = r * (rayActive ? 0.16 : 0.21);
  const slitRy = r * 0.46;
  ctx.fillStyle = '#020617';
  traceRotatedEllipse(ctx, px, py, slitRx, slitRy, slitTilt);
  ctx.fill();

  // Dual specular catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px - r * 0.16, py - r * 0.18, r * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(204, 251, 241, 0.85)';
  ctx.beginPath();
  ctx.arc(px + r * 0.14, py + r * 0.14, r * 0.06, 0, Math.PI * 2);
  ctx.fill();

  // --- Smoothly Closing/Opening Fleshy Dual Eyelids (driven by easedOpen 0..1) ---
  const lidR = r * 1.03;
  const upperMidY = lidR * (0.14 - 1.0 * easedOpen);
  const lowerMidY = lidR * (0.14 + 0.74 * easedOpen);
  const upperCtrlY = upperMidY * 2;
  const lowerCtrlY = lowerMidY * 2;

  const lidGrad = ctx.createRadialGradient(ex, ey - lidR * 0.35, 3, ex, ey, lidR);
  lidGrad.addColorStop(0, '#1d6064');
  lidGrad.addColorStop(0.65, '#0e3a40');
  lidGrad.addColorStop(1, '#04181e');

  // Upper fleshy eyelid hood
  ctx.fillStyle = lidGrad;
  ctx.beginPath();
  ctx.arc(ex, ey, lidR, 0, Math.PI, true); // right -> top -> left
  ctx.quadraticCurveTo(ex, ey + upperCtrlY, ex + lidR, ey);
  ctx.closePath();
  ctx.fill();

  // Lower fleshy eyelid hood
  ctx.fillStyle = lidGrad;
  ctx.beginPath();
  ctx.arc(ex, ey, lidR, 0, Math.PI, false); // right -> bottom -> left
  ctx.quadraticCurveTo(ex, ey + lowerCtrlY, ex + lidR, ey);
  ctx.closePath();
  ctx.fill();

  // Dark lid rim lash shadows & jade crease highlights
  ctx.strokeStyle = '#020c10';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(ex - lidR * 0.96, ey);
  ctx.quadraticCurveTo(ex, ey + upperCtrlY, ex + lidR * 0.96, ey);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(ex - lidR * 0.96, ey);
  ctx.quadraticCurveTo(ex, ey + lowerCtrlY, ex + lidR * 0.96, ey);
  ctx.stroke();

  // Sealed glowing suture gleam when nearly/fully closed
  if (easedOpen < 0.16) {
    const seamAlpha = (1 - easedOpen / 0.16) * 0.65;
    ctx.strokeStyle = `rgba(94, 234, 212, ${seamAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.8, ey);
    ctx.quadraticCurveTo(ex, ey + lidR * 0.28, ex + r * 0.8, ey);
    ctx.stroke();
  }

  // Outer eye socket metallic rim
  ctx.strokeStyle = easedOpen > 0.35 ? '#99f6e4' : '#2dd4bf';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ex, ey, lidR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawDetachedTrueEyes(
  ctx: CanvasRenderingContext2D,
  rt: MoonLordRuntime,
  targetX: number,
  targetY: number,
  now: number,
): void {
  if (rt.detachedEyes.length === 0) {
    return;
  }

  ctx.save();

  for (const wisp of rt.detachedEyes) {
    const wx = wisp.x;
    const wy = wisp.y;
    const r = 16;

    // Ethereal comet tail along recorded trail
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = wisp.trail.length - 1; i >= 1; i -= 1) {
      const pt = wisp.trail[i];
      const fade = 1 - i / wisp.trail.length;
      ctx.fillStyle = `rgba(45, 212, 191, ${(fade * 0.34).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r * (0.28 + fade * 0.56), 0, Math.PI * 2);
      ctx.fill();
    }

    // Spectral outer aura
    const aura = ctx.createRadialGradient(wx, wy, 3, wx, wy, r * 2.1);
    aura.addColorStop(0, 'rgba(204, 251, 241, 0.72)');
    aura.addColorStop(0.45, 'rgba(45, 212, 191, 0.38)');
    aura.addColorStop(1, 'rgba(13, 148, 136, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(wx, wy, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Trailing spectral optic tendrils behind movement direction
    const prev = wisp.trail[Math.min(2, wisp.trail.length - 1)] ?? { x: wx, y: wy + 1 };
    const tailAngle = Math.atan2(prev.y - wy, prev.x - wx);
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let t = -1; t <= 1; t += 1) {
      const a = tailAngle + t * 0.35;
      const sway = Math.sin(now * 0.008 + t * 1.6 + wisp.bobPhase) * 6;
      const sx = wx + Math.cos(a) * (r * 0.75);
      const sy = wy + Math.sin(a) * (r * 0.75);
      const ex = wx + Math.cos(a) * (r * 2.2) - Math.sin(a) * sway;
      const ey = wy + Math.sin(a) * (r * 2.2) + Math.cos(a) * sway;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) * 0.5, (sy + ey) * 0.5 + sway * 0.4, ex, ey);
      ctx.stroke();
    }

    // Spectral True Eye body
    const bodyGrad = ctx.createRadialGradient(wx - 3, wy - 3, 2, wx, wy, r);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    bodyGrad.addColorStop(0.55, 'rgba(153, 246, 228, 0.82)');
    bodyGrad.addColorStop(1, 'rgba(20, 184, 166, 0.65)');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = 'rgba(240, 253, 250, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(wx, wy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Player-tracking spectral iris & slit pupil
    const lookA = Math.atan2(targetY - wy, targetX - wx);
    const px = wx + Math.cos(lookA) * (r * 0.28);
    const py = wy + Math.sin(lookA) * (r * 0.28);

    ctx.fillStyle = 'rgba(13, 148, 136, 0.9)';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#020617';
    traceRotatedEllipse(ctx, px, py, r * 0.16, r * 0.38, 0);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px - 2.5, py - 2.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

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
  const cosA = Math.cos(ml.rayAngle);
  const sinA = Math.sin(ml.rayAngle);
  const perpX = -sinA;
  const perpY = cosA;
  const endX = origin.x + cosA * RAY_LENGTH;
  const endY = origin.y + sinA * RAY_LENGTH;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (ml.rayState === 'telegraph') {
    const flicker = 0.5 + 0.5 * Math.abs(Math.sin(now * 0.036));
    const chargeProgress = clamp01(1 - ml.rayTimer / RAY_TELEGRAPH_DURATION);

    // Pulsing triple-line targeting beam (narrowing outer focus rails + central dashed aim line)
    const railSpread = 26 * (1 - chargeProgress * 0.78);
    ctx.strokeStyle = `rgba(94, 234, 212, ${(0.25 + chargeProgress * 0.45).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(origin.x + perpX * side * (railSpread * 0.4), origin.y + perpY * side * (railSpread * 0.4));
      ctx.lineTo(endX + perpX * side * railSpread, endY + perpY * side * railSpread);
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(204, 251, 241, ${(flicker * 0.92).toFixed(3)})`;
    ctx.lineWidth = 2.4 + chargeProgress * 3.4;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([16, 9]);
    }
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }

    // Converging cyan-white charging rings around origin socket
    for (let ring = 0; ring < 3; ring += 1) {
      const ringPhase = (chargeProgress + ring * 0.33) % 1;
      const chargeR = Math.max(8, 66 * (1 - ringPhase * 0.82));
      const alpha = (0.35 + ringPhase * 0.62) * (0.65 + chargeProgress * 0.35);
      ctx.strokeStyle = `rgba(240, 253, 250, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.8 + ringPhase * 1.8;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, chargeR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sparkling focus motes spiralling inward into the charging eye
    for (let m = 0; m < 8; m += 1) {
      const a = now * 0.009 + (m * Math.PI) / 4;
      const dist = 54 * (1 - ((chargeProgress * 1.4 + m * 0.125) % 1));
      const mx = origin.x + Math.cos(a) * dist;
      const my = origin.y + Math.sin(a) * dist;
      ctx.fillStyle = 'rgba(240, 253, 250, 0.88)';
      ctx.beginPath();
      ctx.arc(mx, my, 2.2 + chargeProgress * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bright charging focal orb
    const focalGrad = ctx.createRadialGradient(
      origin.x,
      origin.y,
      2,
      origin.x,
      origin.y,
      14 + chargeProgress * 22,
    );
    focalGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    focalGrad.addColorStop(0.5, 'rgba(94, 234, 212, 0.65)');
    focalGrad.addColorStop(1, 'rgba(20, 184, 166, 0)');
    ctx.fillStyle = focalGrad;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 14 + chargeProgress * 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  // --- Firing: Gigantic Roaring Multi-Layer Plasma Phantasmal Deathray ---
  const pulse = 1 + Math.sin(now * 0.048) * 0.11;
  ctx.lineCap = 'round';

  // 1. Wide outer turquoise atmospheric glow sheath
  ctx.strokeStyle = 'rgba(13, 148, 136, 0.28)';
  ctx.lineWidth = (RAY_WIDTH + 34) * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // 2. Vibrant phantasmal cyan plasma pillar
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.82)';
  ctx.lineWidth = (RAY_WIDTH + 6) * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // 3. Undulating dual helical energy ribbons twisting down the beam
  const helixSteps = 16;
  const stepLen = RAY_LENGTH / helixSteps;
  for (const strand of [-1, 1] as const) {
    ctx.strokeStyle =
      strand === 1 ? 'rgba(204, 251, 241, 0.85)' : 'rgba(94, 234, 212, 0.78)';
    ctx.lineWidth = 4.2 * pulse;
    ctx.beginPath();
    for (let i = 0; i <= helixSteps; i += 1) {
      const dist = i * stepLen;
      const phase = dist * 0.028 - now * 0.024;
      const amp = (15 + Math.sin(dist * 0.01) * 4) * strand * Math.sin(phase);
      const px = origin.x + cosA * dist + perpX * amp;
      const py = origin.y + sinA * dist + perpY * amp;
      if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        const prevDist = (i - 0.5) * stepLen;
        const prevPhase = prevDist * 0.028 - now * 0.024;
        const prevAmp = 18 * strand * Math.sin(prevPhase);
        const cx = origin.x + cosA * prevDist + perpX * prevAmp;
        const cy = origin.y + sinA * prevDist + perpY * prevAmp;
        ctx.quadraticCurveTo(cx, cy, px, py);
      }
    }
    ctx.stroke();
  }

  // 4. Blinding white-cyan plasma core
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.98)';
  ctx.lineWidth = 15 * pulse;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // 5. Crackling sparks racing along the beam edges
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 1.8;
  for (let s = 0; s < 10; s += 1) {
    const travel = ((now * 0.65 + s * 97) % (RAY_LENGTH - 60)) + 30;
    const side = s % 2 === 0 ? 1 : -1;
    const offset = side * (16 + Math.sin(now * 0.03 + s * 2.1) * 9);
    const sx = origin.x + cosA * travel + perpX * offset;
    const sy = origin.y + sinA * travel + perpY * offset;
    const ex = sx + cosA * 22 + perpX * side * 8;
    const ey = sy + sinA * 22 + perpY * side * 8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  // 6. Radial starburst muzzle flare at origin eye
  const burstR = 54 * pulse;
  const burstGrad = ctx.createRadialGradient(
    origin.x,
    origin.y,
    4,
    origin.x,
    origin.y,
    burstR,
  );
  burstGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  burstGrad.addColorStop(0.4, 'rgba(153, 246, 228, 0.9)');
  burstGrad.addColorStop(0.75, 'rgba(20, 184, 166, 0.35)');
  burstGrad.addColorStop(1, 'rgba(20, 184, 166, 0)');
  ctx.fillStyle = burstGrad;
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, burstR, 0, Math.PI * 2);
  ctx.fill();

  // Rotating starburst spikes
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.88)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 10; i += 1) {
    const a = now * 0.0085 + (i * Math.PI) / 5;
    const spikeLen = burstR * (i % 2 === 0 ? 1.28 : 0.88);
    ctx.beginPath();
    ctx.moveTo(origin.x + Math.cos(a) * 12, origin.y + Math.sin(a) * 12);
    ctx.lineTo(origin.x + Math.cos(a) * spikeLen, origin.y + Math.sin(a) * spikeLen);
    ctx.stroke();
  }

  // Muzzle shock ring
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, 26 + ((now * 0.08) % 24), 0, Math.PI * 2);
  ctx.stroke();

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

  const rt = getRuntime(state);
  syncDetachedEyes(ml, rt);

  // If no simulation ticks have run yet (e.g. static snapshot render), reflect part flags directly
  const useDirectFlags = rt.clock === 0;
  const leftOpenness = useDirectFlags
    ? ml.leftHand.alive && ml.leftHand.open
      ? 1
      : 0
    : rt.leftEyelid;
  const rightOpenness = useDirectFlags
    ? ml.rightHand.alive && ml.rightHand.open
      ? 1
      : 0
    : rt.rightEyelid;
  const foreheadOpenness = useDirectFlags
    ? ml.forehead.alive && ml.forehead.open
      ? 1
      : 0
    : rt.foreheadEyelid;
  const shutterOpen = useDirectFlags
    ? ml.coreExposed && ml.core.alive
      ? 1
      : 0
    : rt.coreShutter;

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  drawCosmicHalo(ctx, ml, rt, now);
  drawTorsoAndRibcage(ctx, ml, rt, now, shutterOpen);
  drawArmAndHand(
    ctx,
    ml,
    ml.leftHand,
    -1,
    targetX,
    targetY,
    now,
    leftOpenness,
    rt.leftCharge,
    rt.leftRecoil,
  );
  drawArmAndHand(
    ctx,
    ml,
    ml.rightHand,
    1,
    targetX,
    targetY,
    now,
    rightOpenness,
    rt.rightCharge,
    rt.rightRecoil,
  );
  drawEldritchHead(ctx, ml, rt, targetX, targetY, now, foreheadOpenness);

  // v2.25.0 — pixel astral ribcage, clawed palms, eldritch head and True Eye.
  drawBossPixelSprite(ctx, 'moon_lord', 'torso', ml.x, ml.y, 230, 250, {
    hitFlash: ml.leftHand.invulnTimer > 0 || ml.rightHand.invulnTimer > 0,
  });
  if (ml.leftHand.alive) {
    drawBossPixelSprite(
      ctx,
      'moon_lord',
      'hand',
      ml.leftHand.x,
      ml.leftHand.y,
      160,
      160,
      { hitFlash: ml.leftHand.invulnTimer > 0 },
    );
  }
  if (ml.rightHand.alive) {
    drawBossPixelSprite(
      ctx,
      'moon_lord',
      'hand',
      ml.rightHand.x,
      ml.rightHand.y,
      160,
      160,
      { hitFlash: ml.rightHand.invulnTimer > 0 },
    );
  }
  drawBossPixelSprite(
    ctx,
    'moon_lord',
    'head',
    ml.forehead.x,
    ml.forehead.y + 10,
    215,
    215,
    { rotation: rt.headTilt, hitFlash: ml.forehead.invulnTimer > 0 },
  );
  drawBossPixelSprite(
    ctx,
    'moon_lord',
    'true_eye',
    ml.forehead.x,
    ml.forehead.y,
    82,
    82,
    { hitFlash: ml.forehead.invulnTimer > 0, alpha: ml.forehead.alive ? 1 : 0.45 },
  );

  drawDetachedTrueEyes(ctx, rt, targetX, targetY, now);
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
