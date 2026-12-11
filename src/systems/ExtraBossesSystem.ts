import { GRAVITY, TILE_SIZE } from '../constants';
import { getBiomeAtTile } from '../render/parallax';
import type {
  DukeFishronState,
  EmpressOfLightState,
  ExtraBossKind,
  GameState,
  GolemFistState,
  GolemState,
  ItemId,
  ProjectileKind,
  QueenSlimeState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

// ---------------------------------------------------------------------------
// Summoning contract
// ---------------------------------------------------------------------------

export const EXTRA_BOSS_SUMMON_ITEMS: Record<ExtraBossKind, ItemId> = {
  queen_slime: 'gelatin_crystal',
  golem: 'lihzahrd_power_cell',
  duke_fishron: 'truffle_worm',
  empress_of_light: 'prismatic_lacewing',
};

const QUEEN_SLIME_NAME = '史莱姆皇后';
const QUEEN_SLIME_MAX_HP = 1800;
const QUEEN_SLIME_RADIUS = 34;
const QUEEN_SLIME_DAMAGE = 34;
const QUEEN_SLIME_PHASE2_DAMAGE = 42;

const GOLEM_NAME = '石巨人';
const GOLEM_MAX_HP = 3400;
const GOLEM_RADIUS = 40;
const GOLEM_DAMAGE = 44;
const GOLEM_PHASE2_DAMAGE = 56;
const GOLEM_FIST_RADIUS = 16;
const GOLEM_HEAD_RADIUS = 22;

const DUKE_FISHRON_NAME = '猪龙鱼公爵';
const DUKE_FISHRON_MAX_HP = 4200;
const DUKE_FISHRON_RADIUS = 36;
const DUKE_FISHRON_DAMAGE = 50;
const DUKE_FISHRON_PHASE2_DAMAGE = 60;
const DUKE_FISHRON_PHASE3_DAMAGE = 70;

const EMPRESS_NAME = '光之女皇';
const EMPRESS_MAX_HP = 4800;
const EMPRESS_RADIUS = 34;
const EMPRESS_DAMAGE = 54;
const EMPRESS_PHASE2_DAMAGE = 68;

const INVULN_DURATION = 0.14;

// ---------------------------------------------------------------------------
// Callback compatibility
// ---------------------------------------------------------------------------

/**
 * The shared BossCallbacks contract exposes onBossRoar/onScreenShake/onVictory.
 * These optional aliases let newer hosts wire the more descriptive names used by
 * the extra-boss integration without requiring a breaking change to BossCallbacks.
 */
interface ExtraBossCallbackAliases {
  onRoar?: () => void;
  onBossDefeated?: (bossName: string) => void;
  onCameraShake?: (duration: number, intensity: number) => void;
}

type CombinedExtraBossCallbacks = BossCallbacks & ExtraBossCallbackAliases;

function combinedCallbacks(callbacks: BossCallbacks): CombinedExtraBossCallbacks {
  return callbacks as CombinedExtraBossCallbacks;
}

function playRoar(callbacks: BossCallbacks): void {
  const combined = combinedCallbacks(callbacks);
  if (combined.onRoar) {
    combined.onRoar();
    return;
  }
  callbacks.onBossRoar?.();
}

function shakeScreen(
  callbacks: BossCallbacks,
  duration: number,
  intensity: number,
): void {
  const combined = combinedCallbacks(callbacks);
  if (combined.onCameraShake) {
    combined.onCameraShake(duration, intensity);
    return;
  }
  callbacks.onScreenShake?.(duration, intensity);
}

function notifyDefeated(callbacks: BossCallbacks, bossName: string): void {
  callbacks.onVictory?.();
  combinedCallbacks(callbacks).onBossDefeated?.(bossName);
}

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

/** True while the player stands in the surface or underground Hallow. */
function isHallowHome(state: GameState): boolean {
  const tx = Math.floor(playerCenterX(state) / TILE_SIZE);
  const ty = Math.floor(playerCenterY(state) / TILE_SIZE);
  const biome = getBiomeAtTile(state.world, tx, ty);
  return biome === 'hallow' || biome === 'underground_hallow';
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

function circleIntersectsCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const reach = ar + br;
  return dx * dx + dy * dy <= reach * reach;
}

function wrapAngleDelta(delta: number): number {
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

function worldPixelWidth(state: GameState): number {
  return state.world.width * TILE_SIZE;
}

function worldPixelHeight(state: GameState): number {
  return state.world.height * TILE_SIZE;
}

interface MobileBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function steerBody(
  body: MobileBody,
  targetX: number,
  targetY: number,
  maxSpeed: number,
  responsiveness: number,
  dt: number,
): void {
  const dx = targetX - body.x;
  const dy = targetY - body.y;
  const dist = Math.hypot(dx, dy);
  const desiredSpeed = dist > 1e-6 ? Math.min(maxSpeed, dist * 4.2) : 0;
  const desiredVx = dist > 1e-6 ? (dx / dist) * desiredSpeed : 0;
  const desiredVy = dist > 1e-6 ? (dy / dist) * desiredSpeed : 0;
  const smoothing = 1 - Math.exp(-dt * responsiveness);

  body.vx += (desiredVx - body.vx) * smoothing;
  body.vy += (desiredVy - body.vy) * smoothing;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
}

function clampBodyToWorld(state: GameState, body: MobileBody, radius: number): void {
  const minX = radius + 8;
  const minY = radius + 8;
  const maxX = Math.max(minX, worldPixelWidth(state) - radius - 8);
  const maxY = Math.max(minY, worldPixelHeight(state) - radius - 8);
  body.x = clampValue(body.x, minX, maxX);
  body.y = clampValue(body.y, minY, maxY);
}

function bodyHitsPlayer(state: GameState, x: number, y: number, radius: number): boolean {
  return circleIntersectsRect(
    x,
    y,
    radius,
    state.player.x,
    state.player.y,
    state.player.width,
    state.player.height,
  );
}

function spawnReward(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks: BossCallbacks,
): void {
  if (callbacks.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: (Math.random() - 0.5) * 90,
    vy: -95 - Math.random() * 55,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function spawnProjectile(
  state: GameState,
  x: number,
  y: number,
  angle: number,
  speed: number,
  damage: number,
  life: number,
  kind: ProjectileKind,
  color: string,
  homing = false,
  vyOffset = 0,
): void {
  state.projectiles.push({
    id: state.nextEntityId,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed + vyOffset,
    damage,
    fromPlayer: false,
    life,
    kind,
    homing,
    color,
  });
  state.nextEntityId += 1;
}

function applyProjectileArc(
  state: GameState,
  kind: ProjectileKind,
  gravityScale: number,
  dt: number,
): void {
  for (const projectile of state.projectiles) {
    if (!projectile.fromPlayer && projectile.kind === kind) {
      projectile.vy += GRAVITY * gravityScale * dt;
    }
  }
}

function rainbowColor(hue: number): string {
  const wrapped = ((hue % 360) + 360) % 360;
  return `hsl(${Math.round(wrapped)}, 92%, 68%)`;
}

type ExtraBossEntity =
  | QueenSlimeState
  | GolemState
  | DukeFishronState
  | EmpressOfLightState;

function getExtraBossEntity(
  state: GameState,
  kind: ExtraBossKind,
): ExtraBossEntity | undefined {
  switch (kind) {
    case 'queen_slime':
      return state.queenSlime;
    case 'golem':
      return state.golem;
    case 'duke_fishron':
      return state.dukeFishron;
    case 'empress_of_light':
      return state.empressOfLight;
  }
}

function bossDisplayName(kind: ExtraBossKind): string {
  switch (kind) {
    case 'queen_slime':
      return QUEEN_SLIME_NAME;
    case 'golem':
      return GOLEM_NAME;
    case 'duke_fishron':
      return DUKE_FISHRON_NAME;
    case 'empress_of_light':
      return EMPRESS_NAME;
  }
}

function bossHitColor(kind: ExtraBossKind): string {
  switch (kind) {
    case 'queen_slime':
      return '#f9a8d4';
    case 'golem':
      return '#fbbf24';
    case 'duke_fishron':
      return '#38bdf8';
    case 'empress_of_light':
      return '#e879f9';
  }
}

function isDaytime(state: GameState): boolean {
  return state.time.dayTime < 0.6;
}

// ---------------------------------------------------------------------------
// Initial state factories
// ---------------------------------------------------------------------------

export function createInitialQueenSlime(): QueenSlimeState {
  return {
    active: false,
    name: QUEEN_SLIME_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: QUEEN_SLIME_RADIUS,
    hp: QUEEN_SLIME_MAX_HP,
    maxHp: QUEEN_SLIME_MAX_HP,
    damage: QUEEN_SLIME_DAMAGE,
    phase: 1,
    aiState: 'bounce',
    aiTimer: 0,
    attackTimer: 1.6,
    wingPhase: 0,
    squashX: 1,
    squashY: 1,
    invulnTimer: 0,
    defeated: false,
    defeatedCount: 0,
  };
}

function createGolemFist(
  side: -1 | 1,
  x: number,
  y: number,
  punchTimer: number,
): GolemFistState {
  return {
    side,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: GOLEM_FIST_RADIUS,
    punching: false,
    punchTimer,
  };
}

export function createInitialGolem(): GolemState {
  return {
    active: false,
    name: GOLEM_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: GOLEM_RADIUS,
    hp: GOLEM_MAX_HP,
    maxHp: GOLEM_MAX_HP,
    damage: GOLEM_DAMAGE,
    phase: 1,
    headDetached: false,
    headX: 0,
    headY: 0,
    headVx: 0,
    headVy: 0,
    fists: [
      createGolemFist(-1, -46, 18, 0.9),
      createGolemFist(1, 46, 18, 1.7),
    ],
    aiTimer: 0,
    laserTimer: 1.6,
    jumpTimer: 1.2,
    invulnTimer: 0,
    defeated: false,
    defeatedCount: 0,
  };
}

export function createInitialDukeFishron(): DukeFishronState {
  return {
    active: false,
    name: DUKE_FISHRON_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: DUKE_FISHRON_RADIUS,
    hp: DUKE_FISHRON_MAX_HP,
    maxHp: DUKE_FISHRON_MAX_HP,
    damage: DUKE_FISHRON_DAMAGE,
    phase: 1,
    aiState: 'dash',
    aiTimer: 0,
    dashCount: 0,
    facing: 1,
    wingPhase: 0,
    invulnTimer: 0,
    trail: [],
    sharknadoes: [],
    defeated: false,
    defeatedCount: 0,
  };
}

export function createInitialEmpressOfLight(): EmpressOfLightState {
  return {
    active: false,
    name: EMPRESS_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: EMPRESS_RADIUS,
    hp: EMPRESS_MAX_HP,
    maxHp: EMPRESS_MAX_HP,
    damage: EMPRESS_DAMAGE,
    phase: 1,
    daytimeEnraged: false,
    aiState: 'bolts',
    aiTimer: 0,
    attackStep: 0,
    wingPhase: 0,
    huePhase: 0,
    invulnTimer: 0,
    trail: [],
    defeated: false,
    defeatedCount: 0,
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function isAnyExtraBossActive(state: GameState): boolean {
  return (
    state.queenSlime?.active === true ||
    state.golem?.active === true ||
    state.dukeFishron?.active === true ||
    state.empressOfLight?.active === true
  );
}

export function isAnyExtraBossDefeated(state: GameState): boolean {
  return (
    state.queenSlime?.defeated === true ||
    state.golem?.defeated === true ||
    state.dukeFishron?.defeated === true ||
    state.empressOfLight?.defeated === true
  );
}

export function findNearestActiveExtraBoss(
  state: GameState,
  x: number,
  y: number,
  maxDist: number,
): { x: number; y: number; dist: number } | null {
  let best: { x: number; y: number; dist: number } | null = null;

  const consider = (bossX: number, bossY: number): void => {
    const dist = Math.hypot(bossX - x, bossY - y);
    if (dist > maxDist) {
      return;
    }
    if (!best || dist < best.dist) {
      best = { x: bossX, y: bossY, dist };
    }
  };

  if (state.queenSlime?.active) {
    consider(state.queenSlime.x, state.queenSlime.y);
  }
  if (state.golem?.active) {
    consider(state.golem.x, state.golem.y);
    if (state.golem.headDetached) {
      consider(state.golem.headX, state.golem.headY);
    }
  }
  if (state.dukeFishron?.active) {
    consider(state.dukeFishron.x, state.dukeFishron.y);
  }
  if (state.empressOfLight?.active) {
    consider(state.empressOfLight.x, state.empressOfLight.y);
  }

  return best;
}

// ---------------------------------------------------------------------------
// Summoning
// ---------------------------------------------------------------------------

function summonSpawnPoint(
  state: GameState,
  kind: ExtraBossKind,
  radius: number,
): { x: number; y: number } {
  const sideByKind: Record<ExtraBossKind, 1 | -1> = {
    queen_slime: 1,
    golem: -1,
    duke_fishron: 1,
    empress_of_light: -1,
  };
  const side = sideByKind[kind];
  const rawX = playerCenterX(state) + side * 220;
  const rawY = state.player.y - 160;
  const minX = radius + 12;
  const minY = 48;
  const maxX = Math.max(minX, worldPixelWidth(state) - radius - 12);
  const maxY = Math.max(minY, worldPixelHeight(state) - radius - 12);

  return {
    x: clampValue(rawX, minX, maxX),
    y: clampValue(rawY, minY, maxY),
  };
}

export function summonExtraBoss(
  state: GameState,
  kind: ExtraBossKind,
  callbacks: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  const existing = getExtraBossEntity(state, kind);
  const displayName = bossDisplayName(kind);

  if (state.player.dead) {
    callbacks.onStatusMessage?.('你已阵亡，无法召唤首领');
    return false;
  }

  if (existing?.active) {
    callbacks.onStatusMessage?.(`${displayName}已经降临！`);
    return false;
  }

  if (options?.consumeItem !== false) {
    if (!removeItem(state.player, EXTRA_BOSS_SUMMON_ITEMS[kind], 1)) {
      callbacks.onStatusMessage?.(`召唤物不足，无法召唤${displayName}`);
      return false;
    }
  }

  const hallowHome = isHallowHome(state);

  switch (kind) {
    case 'queen_slime': {
      const queen = state.queenSlime ?? createInitialQueenSlime();
      const spawn = summonSpawnPoint(state, kind, QUEEN_SLIME_RADIUS);
      queen.active = true;
      queen.name = QUEEN_SLIME_NAME;
      queen.x = spawn.x;
      queen.y = spawn.y;
      queen.vx = 0;
      queen.vy = 0;
      queen.radius = QUEEN_SLIME_RADIUS;
      queen.hp = QUEEN_SLIME_MAX_HP;
      queen.maxHp = QUEEN_SLIME_MAX_HP;
      queen.damage = QUEEN_SLIME_DAMAGE;
      queen.phase = 1;
      queen.aiState = 'bounce';
      queen.aiTimer = 0;
      queen.attackTimer = 1.4;
      queen.wingPhase = 0;
      queen.squashX = 1;
      queen.squashY = 1;
      queen.invulnTimer = 0;
      state.queenSlime = queen;

      playRoar(callbacks);
      shakeScreen(callbacks, 0.8, 9);
      callbacks.onSpawnParticle?.(queen.x, queen.y, '#f9a8d4', 34);
      callbacks.onSpawnParticle?.(queen.x, queen.y, '#fef08a', 20);
      callbacks.onStatusMessage?.(
        hallowHome
          ? '史莱姆皇后降临！凝胶与圣光交织成灾！「神圣主场共鸣！」'
          : '史莱姆皇后降临！凝胶与圣光交织成灾！',
      );
      break;
    }
    case 'golem': {
      const golem = state.golem ?? createInitialGolem();
      const spawn = summonSpawnPoint(state, kind, GOLEM_RADIUS);
      golem.active = true;
      golem.name = GOLEM_NAME;
      golem.x = spawn.x;
      golem.y = spawn.y;
      golem.vx = 0;
      golem.vy = 0;
      golem.radius = GOLEM_RADIUS;
      golem.hp = GOLEM_MAX_HP;
      golem.maxHp = GOLEM_MAX_HP;
      golem.damage = GOLEM_DAMAGE;
      golem.phase = 1;
      golem.headDetached = false;
      golem.headX = spawn.x;
      golem.headY = spawn.y - 72;
      golem.headVx = 0;
      golem.headVy = 0;
      golem.fists = [
        createGolemFist(-1, spawn.x - 52, spawn.y + 18, 0.9),
        createGolemFist(1, spawn.x + 52, spawn.y + 18, 1.7),
      ];
      golem.aiTimer = 0;
      golem.laserTimer = 1.5;
      golem.jumpTimer = 1.0;
      golem.invulnTimer = 0;
      state.golem = golem;

      playRoar(callbacks);
      shakeScreen(callbacks, 1.0, 12);
      callbacks.onSpawnParticle?.(golem.x, golem.y, '#fbbf24', 36);
      callbacks.onSpawnParticle?.(golem.x, golem.y, '#92400e', 24);
      callbacks.onStatusMessage?.('石巨人从神庙中苏醒！大地震颤，双拳蓄势待发！');
      break;
    }
    case 'duke_fishron': {
      const duke = state.dukeFishron ?? createInitialDukeFishron();
      const spawn = summonSpawnPoint(state, kind, DUKE_FISHRON_RADIUS);
      duke.active = true;
      duke.name = DUKE_FISHRON_NAME;
      duke.x = spawn.x;
      duke.y = spawn.y;
      duke.vx = 0;
      duke.vy = 0;
      duke.radius = DUKE_FISHRON_RADIUS;
      duke.hp = DUKE_FISHRON_MAX_HP;
      duke.maxHp = DUKE_FISHRON_MAX_HP;
      duke.damage = DUKE_FISHRON_DAMAGE;
      duke.phase = 1;
      duke.aiState = 'dash';
      duke.aiTimer = 0.4;
      duke.dashCount = 1;
      duke.facing = playerCenterX(state) < duke.x ? -1 : 1;
      duke.wingPhase = 0;
      duke.invulnTimer = 0;
      duke.trail = [];
      duke.sharknadoes = [];
      beginDukeDash(duke, playerCenterX(state), playerCenterY(state), 1, 1, callbacks);
      state.dukeFishron = duke;

      playRoar(callbacks);
      shakeScreen(callbacks, 1.0, 12);
      callbacks.onSpawnParticle?.(duke.x, duke.y, '#38bdf8', 34);
      callbacks.onSpawnParticle?.(duke.x, duke.y, '#0ea5e9', 26);
      callbacks.onStatusMessage?.('猪龙鱼公爵掀起惊涛骇浪！海啸与鲨鱼席卷战场！');
      break;
    }
    case 'empress_of_light': {
      const empress = state.empressOfLight ?? createInitialEmpressOfLight();
      const spawn = summonSpawnPoint(state, kind, EMPRESS_RADIUS);
      const daytime = isDaytime(state);
      empress.active = true;
      empress.name = EMPRESS_NAME;
      empress.x = spawn.x;
      empress.y = spawn.y;
      empress.vx = 0;
      empress.vy = 0;
      empress.radius = EMPRESS_RADIUS;
      empress.hp = EMPRESS_MAX_HP;
      empress.maxHp = EMPRESS_MAX_HP;
      empress.damage = daytime ? 9999 : EMPRESS_DAMAGE;
      empress.phase = 1;
      empress.daytimeEnraged = daytime;
      empress.aiState = 'bolts';
      empress.aiTimer = 1.1;
      empress.attackStep = 0;
      empress.wingPhase = 0;
      empress.huePhase = 0;
      empress.invulnTimer = 0;
      empress.trail = [];
      state.empressOfLight = empress;

      playRoar(callbacks);
      shakeScreen(callbacks, 0.9, 10);
      callbacks.onSpawnParticle?.(empress.x, empress.y, '#e879f9', 32);
      callbacks.onSpawnParticle?.(empress.x, empress.y, '#fef08a', 24);
      enterEmpressAttack(
        state,
        empress,
        playerCenterX(state),
        playerCenterY(state),
        callbacks,
      );

      if (daytime) {
        callbacks.onStatusMessage?.(
          hallowHome
            ? '光之女皇在烈日下苏醒！进入黄金狂暴形态（击败必掉泰拉棱镜）！「神圣主场共鸣！」'
            : '光之女皇在烈日下苏醒！进入黄金狂暴形态（击败必掉泰拉棱镜）！',
        );
      } else {
        callbacks.onStatusMessage?.(
          hallowHome
            ? '七彩流光笼罩苍穹，光之女皇已苏醒！「神圣主场共鸣！」'
            : '七彩流光笼罩苍穹，光之女皇已苏醒！',
        );
      }
      break;
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Queen Slime
// ---------------------------------------------------------------------------

const QUEEN_GEL_DAMAGE = 20;
const QUEEN_GEL_PHASE2_DAMAGE = 26;
const QUEEN_GEL_SPEED = 225;
const QUEEN_GEL_LIFE = 3.6;
const QUEEN_GEL_COLOR = '#f9a8d4';

function fireQueenGel(
  state: GameState,
  queen: QueenSlimeState,
  angle: number,
  speed: number,
  damage: number,
  callbacks: BossCallbacks,
): void {
  const muzzle = queen.radius * 0.8;
  const sx = queen.x + Math.cos(angle) * muzzle;
  const sy = queen.y + Math.sin(angle) * muzzle;
  spawnProjectile(
    state,
    sx,
    sy,
    angle,
    speed,
    damage,
    QUEEN_GEL_LIFE,
    'queen_gel',
    QUEEN_GEL_COLOR,
  );
  callbacks.onSpawnParticle?.(sx, sy, QUEEN_GEL_COLOR, 2);
}

function relaxQueenSquash(queen: QueenSlimeState, dt: number): void {
  const relax = Math.min(1, dt * 5);
  queen.squashX += (1 - queen.squashX) * relax;
  queen.squashY += (1 - queen.squashY) * relax;
}

function updateQueenSlime(
  state: GameState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  const queen = state.queenSlime;
  if (!queen?.active) {
    return;
  }

  queen.invulnTimer = Math.max(0, queen.invulnTimer - dt);
  queen.wingPhase += dt * (queen.phase === 2 ? 13 : 8);
  queen.aiTimer += dt;
  queen.attackTimer -= dt;
  relaxQueenSquash(queen, dt);
  applyProjectileArc(state, 'queen_gel', 0.18, dt);

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  if (queen.phase === 1) {
    if (queen.aiState === 'slam') {
      queen.vy = Math.min(820, queen.vy + GRAVITY * 1.15 * dt);
      queen.x += queen.vx * dt;
      queen.y += queen.vy * dt;

      if (queen.aiTimer >= 0.62 || queen.y >= targetY + 12) {
        queen.y = Math.min(queen.y, targetY + 12);
        callbacks.onScreenShake?.(0.24, 5);
        callbacks.onSpawnParticle?.(queen.x, queen.y + queen.radius * 0.4, '#f9a8d4', 16);
        callbacks.onSpawnParticle?.(queen.x, queen.y + queen.radius * 0.4, '#fef08a', 10);
        queen.aiState = 'bounce';
        queen.aiTimer = 0;
        queen.vx *= -0.35;
        queen.vy = -420;
        queen.squashX = 1.28;
        queen.squashY = 0.72;
      }
    } else {
      const bounceX = targetX + Math.sin(queen.aiTimer * 1.9) * 70;
      const bounceY = targetY - 150 + Math.sin(queen.aiTimer * 4.4) * 30;
      steerBody(queen, bounceX, bounceY, 215, 4.6, dt);
      queen.aiState = 'bounce';

      if (queen.aiTimer >= 2.6) {
        const dx = targetX - queen.x;
        const dy = targetY - queen.y;
        const dist = Math.hypot(dx, dy) || 1;
        queen.vx = (dx / dist) * 360;
        queen.vy = (dy / dist) * 420 + 120;
        queen.aiState = 'slam';
        queen.aiTimer = 0;
        queen.squashX = 0.82;
        queen.squashY = 1.2;
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#f472b6', 12);
      }
    }

    if (queen.attackTimer <= 0) {
      const aim = Math.atan2(targetY - queen.y, targetX - queen.x);
      for (let i = 0; i < 6; i += 1) {
        const angle = aim + (i * Math.PI * 2) / 6 + queen.aiTimer * 0.18;
        fireQueenGel(
          state,
          queen,
          angle,
          QUEEN_GEL_SPEED,
          QUEEN_GEL_DAMAGE,
          callbacks,
        );
      }
      queen.attackTimer = 1.65;
      callbacks.onScreenShake?.(0.14, 2);
    }
  } else {
    if (queen.aiState === 'dive') {
      queen.vy = Math.min(940, queen.vy + GRAVITY * 0.9 * dt);
      queen.x += queen.vx * dt;
      queen.y += queen.vy * dt;

      const toPlayer = Math.hypot(targetX - queen.x, targetY - queen.y);
      if (queen.aiTimer >= 0.72 || toPlayer < 42) {
        queen.y = Math.min(queen.y, targetY + 18);
        callbacks.onScreenShake?.(0.35, 8);
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#f9a8d4', 22);
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#ffffff', 14);
        queen.aiState = 'hover';
        queen.aiTimer = 0;
        queen.vx *= 0.2;
        queen.vy = -260;
        queen.squashX = 1.32;
        queen.squashY = 0.68;
      }
    } else {
      queen.aiState = 'hover';
      const hoverX = targetX + Math.sin(queen.aiTimer * 2.2) * 105;
      const hoverY = targetY - 155 + Math.sin(queen.aiTimer * 3.4) * 30;
      steerBody(queen, hoverX, hoverY, 320, 6, dt);

      if (queen.aiTimer >= 3.0) {
        const dx = targetX - queen.x;
        const dy = targetY - queen.y;
        const dist = Math.hypot(dx, dy) || 1;
        queen.aiState = 'dive';
        queen.aiTimer = 0;
        queen.vx = (dx / dist) * 720;
        queen.vy = (dy / dist) * 720;
        queen.squashX = 0.8;
        queen.squashY = 1.24;
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#fef08a', 16);
      }
    }

    if (queen.attackTimer <= 0 && queen.aiState === 'hover') {
      const aim = Math.atan2(targetY - queen.y, targetX - queen.x);
      for (let i = -2; i <= 2; i += 1) {
        fireQueenGel(
          state,
          queen,
          aim + i * 0.18,
          QUEEN_GEL_SPEED + 40,
          QUEEN_GEL_PHASE2_DAMAGE,
          callbacks,
        );
      }
      queen.attackTimer = 0.95;
      callbacks.onScreenShake?.(0.16, 3);
    }
  }

  clampBodyToWorld(state, queen, queen.radius);

  if (bodyHitsPlayer(state, queen.x, queen.y, queen.radius)) {
    damagePlayer(
      state,
      queen.damage,
      playerCenterX(state) < queen.x ? -260 : 260,
      callbacks,
    );
  }
}

// ---------------------------------------------------------------------------
// Golem
// ---------------------------------------------------------------------------

const GOLEM_FIST_DAMAGE = 30;
const GOLEM_LASER_DAMAGE = 30;
const GOLEM_LASER_PHASE2_DAMAGE = 40;
const GOLEM_LASER_COLOR = '#fbbf24';

function fireGolemLaser(
  state: GameState,
  x: number,
  y: number,
  angle: number,
  damage: number,
  speed: number,
  callbacks: BossCallbacks,
): void {
  spawnProjectile(
    state,
    x,
    y,
    angle,
    speed,
    damage,
    2.4,
    'golem_laser',
    GOLEM_LASER_COLOR,
  );
  callbacks.onSpawnParticle?.(x, y, GOLEM_LASER_COLOR, 4);
}

function updateGolemFists(
  state: GameState,
  golem: GolemState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);
  const phase2 = golem.phase === 2;

  for (const fist of golem.fists) {
    fist.punchTimer -= dt;

    if (fist.punching) {
      fist.x += fist.vx * dt;
      fist.y += fist.vy * dt;

      if (fist.punchTimer <= 0) {
        fist.punching = false;
        fist.punchTimer = phase2 ? 1.1 : 1.8;
        fist.vx = 0;
        fist.vy = 0;
      }
    } else {
      const anchorX = golem.x + fist.side * (golem.radius + 18);
      const anchorY = golem.y + 14 + Math.sin(golem.aiTimer * 3.2 + fist.side) * 5;
      const lerp = 1 - Math.exp(-dt * 8);
      fist.x += (anchorX - fist.x) * lerp;
      fist.y += (anchorY - fist.y) * lerp;

      if (fist.punchTimer <= 0) {
        const dx = targetX - fist.x;
        const dy = targetY - fist.y;
        const dist = Math.hypot(dx, dy) || 1;
        const speed = phase2 ? 760 : 620;
        fist.vx = (dx / dist) * speed;
        fist.vy = (dy / dist) * speed;
        fist.punching = true;
        fist.punchTimer = 0.5;
        callbacks.onSpawnParticle?.(fist.x, fist.y, '#fde68a', 8);
      }
    }

    if (bodyHitsPlayer(state, fist.x, fist.y, fist.radius)) {
      damagePlayer(
        state,
        GOLEM_FIST_DAMAGE,
        playerCenterX(state) < fist.x ? -320 : 320,
        callbacks,
      );
    }
  }
}

function updateGolem(
  state: GameState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  const golem = state.golem;
  if (!golem?.active) {
    return;
  }

  golem.invulnTimer = Math.max(0, golem.invulnTimer - dt);
  golem.aiTimer += dt;
  golem.jumpTimer -= dt;
  golem.laserTimer -= dt;

  const phase2 = golem.phase === 2;
  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);
  const chaseSpeed = phase2 ? 310 : 225;
  const desiredVx = clampValue((targetX - golem.x) * 2.4, -chaseSpeed, chaseSpeed);
  const smoothing = 1 - Math.exp(-dt * (phase2 ? 5.5 : 4));
  golem.vx += (desiredVx - golem.vx) * smoothing;
  golem.vy = Math.min(840, golem.vy + GRAVITY * dt);
  golem.x += golem.vx * dt;
  golem.y += golem.vy * dt;

  const groundY = clampValue(
    targetY + 72,
    golem.radius + 40,
    Math.max(golem.radius + 40, worldPixelHeight(state) - golem.radius - 10),
  );

  if (golem.y >= groundY) {
    const impactSpeed = golem.vy;
    golem.y = groundY;
    golem.vy = 0;

    if (impactSpeed > 280) {
      callbacks.onScreenShake?.(0.32, 7);
      callbacks.onSpawnParticle?.(golem.x, golem.y + golem.radius * 0.6, '#fbbf24', 18);
      callbacks.onSpawnParticle?.(golem.x, golem.y + golem.radius * 0.6, '#92400e', 16);
      if (Math.hypot(targetX - golem.x, targetY - golem.y) < 170) {
        damagePlayer(
          state,
          Math.round(golem.damage * 0.55),
          targetX < golem.x ? -280 : 280,
          callbacks,
        );
      }
    }

    if (golem.jumpTimer <= 0) {
      golem.vy = phase2 ? -630 : -510;
      golem.jumpTimer = phase2 ? 1.45 : 2.15;
      golem.vx += (targetX > golem.x ? 1 : -1) * (phase2 ? 160 : 105);
      callbacks.onSpawnParticle?.(golem.x, golem.y + golem.radius * 0.5, '#fde68a', 14);
    }
  }

  if (golem.headDetached) {
    const headTargetX = targetX + Math.sin(golem.aiTimer * 2.6) * 80;
    const headTargetY = targetY - 190 + Math.sin(golem.aiTimer * 3.7) * 26;
    const headLerp = 1 - Math.exp(-dt * 6.5);
    golem.headX += (headTargetX - golem.headX) * headLerp;
    golem.headY += (headTargetY - golem.headY) * headLerp;
    golem.headVx = (headTargetX - golem.headX) * 4;
    golem.headVy = (headTargetY - golem.headY) * 4;

    if (bodyHitsPlayer(state, golem.headX, golem.headY, GOLEM_HEAD_RADIUS)) {
      damagePlayer(
        state,
        Math.round(golem.damage * 0.7),
        targetX < golem.headX ? -300 : 300,
        callbacks,
      );
    }
  }

  updateGolemFists(state, golem, dt, callbacks);

  if (golem.laserTimer <= 0) {
    const originX = golem.headDetached ? golem.headX : golem.x;
    const originY = golem.headDetached ? golem.headY : golem.y - 16;
    const baseAngle = Math.atan2(targetY - originY, targetX - originX);
    const spread = golem.headDetached ? 0.09 : 0.05;
    const laserDamage = golem.headDetached
      ? GOLEM_LASER_PHASE2_DAMAGE
      : GOLEM_LASER_DAMAGE;
    const laserSpeed = golem.headDetached ? 680 : 560;

    fireGolemLaser(
      state,
      originX - 11,
      originY,
      baseAngle - spread,
      laserDamage,
      laserSpeed,
      callbacks,
    );
    fireGolemLaser(
      state,
      originX + 11,
      originY,
      baseAngle + spread,
      laserDamage,
      laserSpeed,
      callbacks,
    );

    if (golem.headDetached) {
      golem.laserTimer = phase2 ? 0.52 : 1.0;
    } else {
      golem.laserTimer = phase2 ? 0.9 : 1.9;
    }
  }

  clampBodyToWorld(state, golem, golem.radius);

  if (bodyHitsPlayer(state, golem.x, golem.y, golem.radius)) {
    damagePlayer(
      state,
      golem.damage,
      targetX < golem.x ? -300 : 300,
      callbacks,
    );
  }
}

// ---------------------------------------------------------------------------
// Duke Fishron
// ---------------------------------------------------------------------------

const DUKE_TRAIL_LIMIT = 16;
const DUKE_TRAIL_DECAY = 2.3;
const DUKE_BUBBLE_DAMAGE = 24;
const DUKE_BUBBLE_COLOR = '#67e8f9';
const DUKE_SHARKRON_DAMAGE = 28;
const DUKE_SHARKRON_COLOR = '#38bdf8';
const DUKE_TORNADO_LIFE = 6;

function dukeDashSpeed(phase: 1 | 2 | 3): number {
  switch (phase) {
    case 1:
      return 520;
    case 2:
      return 660;
    case 3:
      return 820;
  }
}

function dukeDashDuration(phase: 1 | 2 | 3): number {
  switch (phase) {
    case 1:
      return 0.4;
    case 2:
      return 0.31;
    case 3:
      return 0.25;
  }
}

function dukeDashTarget(phase: 1 | 2 | 3): number {
  switch (phase) {
    case 1:
      return 5;
    case 2:
      return 8;
    case 3:
      return 6;
  }
}

function beginDukeDash(
  duke: DukeFishronState,
  targetX: number,
  targetY: number,
  phase: 1 | 2 | 3,
  dashIndex: number,
  callbacks: BossCallbacks,
): void {
  const baseAngle = Math.atan2(targetY - duke.y, targetX - duke.x);
  let angle = baseAngle;

  if (phase === 1) {
    angle += dashIndex % 2 === 0 ? 0.2 : -0.2;
  } else if (phase === 2) {
    angle += Math.sin((dashIndex * Math.PI) / 2) * 0.55;
  }

  const speed = dukeDashSpeed(phase);
  duke.vx = Math.cos(angle) * speed;
  duke.vy = Math.sin(angle) * speed;
  duke.facing = duke.vx >= 0 ? 1 : -1;

  callbacks.onSpawnParticle?.(duke.x, duke.y, DUKE_SHARKRON_COLOR, 7);
  callbacks.onSpawnParticle?.(duke.x, duke.y, '#a5f3fc', 4);
}

function spawnDukeBubbles(
  state: GameState,
  duke: DukeFishronState,
  targetX: number,
  targetY: number,
  callbacks: BossCallbacks,
): void {
  const count = duke.phase === 1 ? 5 : duke.phase === 2 ? 8 : 6;
  const aim = Math.atan2(targetY - duke.y, targetX - duke.x);
  const speed = duke.phase === 1 ? 185 : 225;

  for (let i = 0; i < count; i += 1) {
    const offset = (i - (count - 1) / 2) * 0.16;
    const angle = aim + offset;
    const muzzle = duke.radius * 0.8;
    const sx = duke.x + Math.cos(angle) * muzzle;
    const sy = duke.y + Math.sin(angle) * muzzle;
    spawnProjectile(
      state,
      sx,
      sy,
      angle,
      speed,
      DUKE_BUBBLE_DAMAGE,
      4.2,
      'fishron_bubble',
      DUKE_BUBBLE_COLOR,
    );
    callbacks.onSpawnParticle?.(sx, sy, DUKE_BUBBLE_COLOR, 3);
  }
}

function spawnDukeSharkron(
  state: GameState,
  tornadoX: number,
  tornadoY: number,
  targetX: number,
  targetY: number,
  callbacks: BossCallbacks,
): void {
  const angle = Math.atan2(targetY - tornadoY, targetX - tornadoX);
  spawnProjectile(
    state,
    tornadoX,
    tornadoY - 18,
    angle,
    370,
    DUKE_SHARKRON_DAMAGE,
    3.6,
    'sharkron',
    DUKE_SHARKRON_COLOR,
    false,
    -90,
  );
  callbacks.onSpawnParticle?.(tornadoX, tornadoY - 18, DUKE_SHARKRON_COLOR, 8);
}

function spawnDukeTornadoes(
  state: GameState,
  duke: DukeFishronState,
  callbacks: BossCallbacks,
): void {
  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);
  const minX = 24;
  const maxX = Math.max(minX, worldPixelWidth(state) - 24);
  const tornadoY = targetY + 70;

  duke.sharknadoes = [
    {
      x: clampValue(targetX - 140, minX, maxX),
      y: tornadoY,
      life: DUKE_TORNADO_LIFE,
      spawnTimer: 0.55,
    },
    {
      x: clampValue(targetX + 140, minX, maxX),
      y: tornadoY,
      life: DUKE_TORNADO_LIFE,
      spawnTimer: 0.85,
    },
  ];

  for (const tornado of duke.sharknadoes) {
    callbacks.onSpawnParticle?.(tornado.x, tornado.y, '#0ea5e9', 22);
    callbacks.onSpawnParticle?.(tornado.x, tornado.y, '#e0f2fe', 12);
  }
  callbacks.onScreenShake?.(0.45, 8);
}

function updateDukeSharknadoes(
  state: GameState,
  duke: DukeFishronState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  if (duke.sharknadoes.length === 0) {
    return;
  }

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);
  const spawnInterval =
    duke.phase === 1 ? 0.95 : duke.phase === 2 ? 0.7 : 0.5;

  for (const tornado of duke.sharknadoes) {
    tornado.life -= dt;
    tornado.spawnTimer -= dt;

    if (tornado.life > 0 && tornado.spawnTimer <= 0) {
      spawnDukeSharkron(
        state,
        tornado.x,
        tornado.y,
        targetX,
        targetY,
        callbacks,
      );
      tornado.spawnTimer = spawnInterval;
    }
  }

  duke.sharknadoes = duke.sharknadoes.filter((tornado) => tornado.life > 0);
}

function enterDukeTeleport(duke: DukeFishronState, callbacks: BossCallbacks): void {
  duke.aiState = 'teleport';
  duke.aiTimer = 0.52;
  duke.vx = 0;
  duke.vy = 0;
  callbacks.onSpawnParticle?.(duke.x, duke.y, '#0ea5e9', 24);
  callbacks.onSpawnParticle?.(duke.x, duke.y, '#e0f2fe', 14);
}

function updateDukeFishron(
  state: GameState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  const duke = state.dukeFishron;
  if (!duke?.active) {
    return;
  }

  duke.invulnTimer = Math.max(0, duke.invulnTimer - dt);
  duke.wingPhase += dt * (duke.phase === 3 ? 18 : 13);
  applyProjectileArc(state, 'sharkron', 0.3, dt);

  duke.trail.push({ x: duke.x, y: duke.y, alpha: 0.68 });
  if (duke.trail.length > DUKE_TRAIL_LIMIT) {
    duke.trail.splice(0, duke.trail.length - DUKE_TRAIL_LIMIT);
  }
  for (const ghost of duke.trail) {
    ghost.alpha -= dt * DUKE_TRAIL_DECAY;
  }
  duke.trail = duke.trail.filter((ghost) => ghost.alpha > 0.05);

  updateDukeSharknadoes(state, duke, dt, callbacks);

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  switch (duke.aiState) {
    case 'dash': {
      duke.x += duke.vx * dt;
      duke.y += duke.vy * dt;
      duke.facing = duke.vx >= 0 ? 1 : -1;
      duke.aiTimer -= dt;

      if (duke.aiTimer <= 0) {
        const targetDashes = dukeDashTarget(duke.phase);
        if (duke.dashCount < targetDashes) {
          duke.dashCount += 1;
          beginDukeDash(
            duke,
            targetX,
            targetY,
            duke.phase,
            duke.dashCount,
            callbacks,
          );
          duke.aiTimer = dukeDashDuration(duke.phase);
        } else if (duke.phase === 3 && Math.random() < 0.5) {
          enterDukeTeleport(duke, callbacks);
        } else {
          duke.aiState = 'bubbles';
          duke.aiTimer = duke.phase === 1 ? 0.95 : 0.78;
          duke.dashCount = 0;
          duke.vx *= 0.2;
          duke.vy *= 0.2;
          spawnDukeBubbles(state, duke, targetX, targetY, callbacks);
        }
      }
      break;
    }
    case 'bubbles': {
      duke.vx *= Math.exp(-dt * 5);
      duke.vy *= Math.exp(-dt * 5);
      steerBody(duke, targetX, targetY - 150, 190, 3.2, dt);
      duke.aiTimer -= dt;

      if (duke.aiTimer <= 0) {
        spawnDukeTornadoes(state, duke, callbacks);
        duke.aiState = 'tornado';
        duke.aiTimer = 1.35;
      }
      break;
    }
    case 'tornado': {
      steerBody(duke, targetX, targetY - 170, 240, 4, dt);
      duke.aiTimer -= dt;

      if (duke.aiTimer <= 0) {
        duke.aiState = 'dash';
        duke.dashCount = 1;
        beginDukeDash(duke, targetX, targetY, duke.phase, 1, callbacks);
        duke.aiTimer = dukeDashDuration(duke.phase);
      }
      break;
    }
    case 'teleport': {
      duke.vx *= Math.exp(-dt * 8);
      duke.vy *= Math.exp(-dt * 8);
      duke.aiTimer -= dt;
      if (Math.random() < dt * 8) {
        callbacks.onSpawnParticle?.(duke.x, duke.y, '#e0f2fe', 2);
      }

      if (duke.aiTimer <= 0) {
        const side = Math.random() < 0.5 ? -1 : 1;
        duke.x = clampValue(
          targetX + side * 170,
          duke.radius + 12,
          Math.max(duke.radius + 12, worldPixelWidth(state) - duke.radius - 12),
        );
        duke.y = clampValue(
          targetY - 150,
          duke.radius + 12,
          Math.max(duke.radius + 12, worldPixelHeight(state) - duke.radius - 12),
        );
        duke.vx = 0;
        duke.vy = 0;
        callbacks.onSpawnParticle?.(duke.x, duke.y, '#38bdf8', 26);
        callbacks.onSpawnParticle?.(duke.x, duke.y, '#f0f9ff', 16);
        callbacks.onScreenShake?.(0.2, 4);

        duke.aiState = 'dash';
        duke.dashCount = dukeDashTarget(duke.phase);
        beginDukeDash(duke, targetX, targetY, duke.phase, 1, callbacks);
        duke.aiTimer = dukeDashDuration(duke.phase);
      }
      break;
    }
  }

  clampBodyToWorld(state, duke, duke.radius);

  if (bodyHitsPlayer(state, duke.x, duke.y, duke.radius)) {
    damagePlayer(
      state,
      duke.damage,
      targetX < duke.x ? -330 : 330,
      callbacks,
    );
  }
}

// ---------------------------------------------------------------------------
// Empress of Light
// ---------------------------------------------------------------------------

const EMPRESS_TRAIL_LIMIT = 20;
const EMPRESS_TRAIL_DECAY = 2.4;
const EMPRESS_BOLT_DAMAGE = 22;
const EMPRESS_BOLT_SPEED = 285;
const EMPRESS_RAINBOW_DAMAGE = 20;
const EMPRESS_RAINBOW_SPEED = 235;
const EMPRESS_LANCE_DAMAGE = 36;
const EMPRESS_LANCE_SPEED = 720;

function empressIsFast(empress: EmpressOfLightState): boolean {
  return empress.phase === 2 || empress.daytimeEnraged;
}

function empressProjectileDamage(
  empress: EmpressOfLightState,
  baseDamage: number,
): number {
  // Daytime Empress is a genuine one-hit kill in Terraria.
  if (empress.daytimeEnraged) {
    return 9999;
  }
  let multiplier = 1;
  if (empress.phase === 2) {
    multiplier *= 1.25;
  }
  return Math.max(1, Math.round(baseDamage * multiplier));
}

function nextEmpressState(
  current: EmpressOfLightState['aiState'],
): EmpressOfLightState['aiState'] {
  switch (current) {
    case 'bolts':
      return 'dash';
    case 'dash':
      return 'rainbow';
    case 'rainbow':
      return 'lance';
    case 'lance':
      return 'bolts';
  }
}

function empressStateDuration(
  empress: EmpressOfLightState,
  fast: boolean,
): number {
  switch (empress.aiState) {
    case 'bolts':
      return fast ? 0.88 : 1.35;
    case 'dash':
      return fast ? 0.55 : 0.72;
    case 'rainbow':
      return fast ? 1.0 : 1.4;
    case 'lance':
      return fast ? 0.82 : 1.18;
  }
}

function enterEmpressAttack(
  state: GameState,
  empress: EmpressOfLightState,
  targetX: number,
  targetY: number,
  callbacks: BossCallbacks,
): void {
  const fast = empressIsFast(empress);

  switch (empress.aiState) {
    case 'bolts': {
      const count = fast ? 8 : 6;
      const aim = Math.atan2(targetY - empress.y, targetX - empress.x);
      const spread = 0.9;

      for (let i = 0; i < count; i += 1) {
        const offset = count > 1 ? (i / (count - 1) - 0.5) * spread : 0;
        const angle = aim + offset;
        const muzzle = empress.radius * 0.85;
        const sx = empress.x + Math.cos(angle) * muzzle;
        const sy = empress.y + Math.sin(angle) * muzzle;
        spawnProjectile(
          state,
          sx,
          sy,
          angle,
          EMPRESS_BOLT_SPEED,
          empressProjectileDamage(empress, EMPRESS_BOLT_DAMAGE),
          4.2,
          'prismatic_bolt',
          rainbowColor(empress.huePhase * 120 + i * 36),
          true,
        );
        callbacks.onSpawnParticle?.(
          sx,
          sy,
          rainbowColor(empress.huePhase * 120 + i * 36),
          3,
        );
      }
      break;
    }
    case 'dash': {
      const angle = Math.atan2(targetY - empress.y, targetX - empress.x);
      const speed = fast ? 700 : 570;
      empress.vx = Math.cos(angle) * speed;
      empress.vy = Math.sin(angle) * speed;
      callbacks.onSpawnParticle?.(empress.x, empress.y, '#e879f9', 16);
      callbacks.onScreenShake?.(0.16, 3);
      break;
    }
    case 'rainbow': {
      const count = 8;
      const baseAngle = empress.huePhase * 1.4;
      const speed = fast ? EMPRESS_RAINBOW_SPEED + 65 : EMPRESS_RAINBOW_SPEED;
      const damage = empressProjectileDamage(empress, EMPRESS_RAINBOW_DAMAGE);

      for (let i = 0; i < count; i += 1) {
        const angle = baseAngle + (i * Math.PI * 2) / count;
        spawnProjectile(
          state,
          empress.x,
          empress.y,
          angle,
          speed,
          damage,
          3.4,
          'prismatic_bolt',
          rainbowColor(empress.huePhase * 120 + i * 45),
          false,
        );
      }
      callbacks.onSpawnParticle?.(empress.x, empress.y, '#f0abfc', 22);
      break;
    }
    case 'lance': {
      const count = fast ? 6 : 4;
      const aim = Math.atan2(targetY - empress.y, targetX - empress.x);
      const damage = empressProjectileDamage(empress, EMPRESS_LANCE_DAMAGE);
      const speed = fast ? EMPRESS_LANCE_SPEED + 90 : EMPRESS_LANCE_SPEED;

      for (let i = 0; i < count; i += 1) {
        const offset = (i - (count - 1) / 2) * 0.11;
        const angle = aim + offset;
        const muzzle = empress.radius * 0.9;
        const sx = empress.x + Math.cos(angle) * muzzle;
        const sy = empress.y + Math.sin(angle) * muzzle;
        spawnProjectile(
          state,
          sx,
          sy,
          angle,
          speed,
          damage,
          2.8,
          'ethereal_lance',
          rainbowColor(empress.huePhase * 120 + 180 + i * 20),
          false,
        );
        callbacks.onSpawnParticle?.(sx, sy, '#fef08a', 5);
      }
      callbacks.onScreenShake?.(0.2, 4);
      break;
    }
  }

  if (empress.aiState !== 'dash') {
    empress.vx *= 0.25;
    empress.vy *= 0.25;
  }
}

function applyEmpressBoltHoming(state: GameState, dt: number): void {
  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  for (const projectile of state.projectiles) {
    if (projectile.fromPlayer || projectile.kind !== 'prismatic_bolt') {
      continue;
    }

    const currentAngle = Math.atan2(projectile.vy, projectile.vx);
    const desiredAngle = Math.atan2(targetY - projectile.y, targetX - projectile.x);
    const delta = wrapAngleDelta(desiredAngle - currentAngle);
    const maxTurn = 1.9 * dt;
    const turn = clampValue(delta, -maxTurn, maxTurn);
    const speed = Math.hypot(projectile.vx, projectile.vy);
    const angle = currentAngle + turn;

    projectile.vx = Math.cos(angle) * speed;
    projectile.vy = Math.sin(angle) * speed;
  }
}

function updateEmpressOfLight(
  state: GameState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  const empress = state.empressOfLight;
  if (!empress?.active) {
    return;
  }

  empress.invulnTimer = Math.max(0, empress.invulnTimer - dt);
  empress.wingPhase += dt * (empressIsFast(empress) ? 16 : 11);
  empress.huePhase += dt * (empressIsFast(empress) ? 1.7 : 1.15);

  if (isDaytime(state) && !empress.daytimeEnraged) {
    empress.daytimeEnraged = true;
    playRoar(callbacks);
    shakeScreen(callbacks, 0.8, 10);
    callbacks.onSpawnParticle?.(empress.x, empress.y, '#fef08a', 34);
    callbacks.onSpawnParticle?.(empress.x, empress.y, '#f0abfc', 24);
    callbacks.onStatusMessage?.('日光倾泻而下，光之女皇进入黄金狂暴形态！');
  }

  const baseContactDamage =
    empress.phase === 2 ? EMPRESS_PHASE2_DAMAGE : EMPRESS_DAMAGE;
  empress.damage = empress.daytimeEnraged ? 9999 : baseContactDamage;

  empress.trail.push({
    x: empress.x,
    y: empress.y,
    alpha: 0.72,
    hue: (empress.huePhase * 120) % 360,
  });
  if (empress.trail.length > EMPRESS_TRAIL_LIMIT) {
    empress.trail.splice(0, empress.trail.length - EMPRESS_TRAIL_LIMIT);
  }
  for (const ghost of empress.trail) {
    ghost.alpha -= dt * EMPRESS_TRAIL_DECAY;
  }
  empress.trail = empress.trail.filter((ghost) => ghost.alpha > 0.05);

  applyEmpressBoltHoming(state, dt);

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);
  const fast = empressIsFast(empress);

  if (empress.aiState === 'dash') {
    empress.x += empress.vx * dt;
    empress.y += empress.vy * dt;
  } else {
    const hoverX = targetX + Math.sin(empress.huePhase * 1.7) * 120;
    const hoverY = targetY - 170 + Math.sin(empress.huePhase * 2.3) * 36;
    steerBody(empress, hoverX, hoverY, fast ? 330 : 260, fast ? 6.5 : 5, dt);
  }

  empress.aiTimer -= dt;
  if (empress.aiTimer <= 0) {
    empress.aiState = nextEmpressState(empress.aiState);
    empress.attackStep += 1;
    empress.aiTimer = empressStateDuration(empress, fast);
    enterEmpressAttack(state, empress, targetX, targetY, callbacks);
  }

  clampBodyToWorld(state, empress, empress.radius);

  if (bodyHitsPlayer(state, empress.x, empress.y, empress.radius)) {
    damagePlayer(
      state,
      empress.damage,
      targetX < empress.x ? -340 : 340,
      callbacks,
    );
  }
}

// ---------------------------------------------------------------------------
// Damage and defeat resolution
// ---------------------------------------------------------------------------

function handleExtraBossDefeat(
  state: GameState,
  kind: ExtraBossKind,
  callbacks: BossCallbacks,
): void {
  const boss = getExtraBossEntity(state, kind);
  if (!boss) {
    return;
  }

  boss.hp = 0;
  boss.active = false;
  boss.defeated = true;
  boss.defeatedCount += 1;
  boss.invulnTimer = 0;

  const hallowHome = isHallowHome(state);
  const hallowBonusText = hallowHome
    ? '（神圣主场馈赠：光明之魂×5、水晶碎片×6！）'
    : '';

  let statusMessage = '';
  let dropX = boss.x;
  let dropY = boss.y;

  switch (kind) {
    case 'queen_slime': {
      state.player.coins = (state.player.coins ?? 0) + 420;
      spawnReward(state, dropX - 24, dropY - 8, 'blade_staff', 1, callbacks);
      spawnReward(state, dropX + 20, dropY - 4, 'gelatinous_pillion', 1, callbacks);
      spawnReward(state, dropX, dropY + 18, 'healing_potion', 5, callbacks);
      if (hallowHome) {
        spawnReward(state, dropX - 18, dropY + 26, 'soul_of_light', 5, callbacks);
        spawnReward(state, dropX + 18, dropY + 26, 'crystal_shard', 6, callbacks);
      }

      callbacks.onSpawnParticle?.(dropX, dropY, '#f9a8d4', 46);
      callbacks.onSpawnParticle?.(dropX, dropY, '#fef08a', 34);
      callbacks.onSpawnParticle?.(dropX, dropY, '#ffffff', 20);
      statusMessage = `击败史莱姆皇后！获得刃杖、凝胶鞍与治愈药水！${hallowBonusText}`;
      break;
    }
    case 'golem': {
      const golem = state.golem;
      if (golem) {
        golem.headDetached = false;
        golem.fists = [
          createGolemFist(-1, golem.x - 52, golem.y + 18, 0.9),
          createGolemFist(1, golem.x + 52, golem.y + 18, 1.7),
        ];
      }
      state.player.coins = (state.player.coins ?? 0) + 550;
      spawnReward(state, dropX - 26, dropY - 8, 'sun_stone', 1, callbacks);
      spawnReward(state, dropX + 22, dropY - 4, 'picksaw', 1, callbacks);
      spawnReward(state, dropX, dropY + 18, 'healing_potion', 6, callbacks);

      callbacks.onSpawnParticle?.(dropX, dropY, '#fbbf24', 48);
      callbacks.onSpawnParticle?.(dropX, dropY, '#92400e', 32);
      callbacks.onSpawnParticle?.(dropX, dropY, '#fde68a', 24);
      statusMessage = '击败石巨人！获得日耀石、锯刃镐与治愈药水！';
      break;
    }
    case 'duke_fishron': {
      const duke = state.dukeFishron;
      if (duke) {
        duke.trail = [];
        duke.sharknadoes = [];
      }
      state.player.coins = (state.player.coins ?? 0) + 650;
      spawnReward(state, dropX - 26, dropY - 8, 'razorblade_typhoon', 1, callbacks);
      spawnReward(state, dropX + 24, dropY - 4, 'fishron_wings', 1, callbacks);
      spawnReward(state, dropX, dropY + 18, 'healing_potion', 6, callbacks);

      callbacks.onSpawnParticle?.(dropX, dropY, '#38bdf8', 48);
      callbacks.onSpawnParticle?.(dropX, dropY, '#0ea5e9', 36);
      callbacks.onSpawnParticle?.(dropX, dropY, '#e0f2fe', 24);
      statusMessage = '击败猪龙鱼公爵！获得利刃台风、猪龙鱼之翼与治愈药水！';
      break;
    }
    case 'empress_of_light': {
      const empress = state.empressOfLight;
      const daytimeEnraged = empress?.daytimeEnraged === true;
      if (empress) {
        empress.trail = [];
      }

      state.player.coins = (state.player.coins ?? 0) + 750;
      spawnReward(state, dropX - 26, dropY - 8, 'nightglow', 1, callbacks);
      spawnReward(state, dropX, dropY + 18, 'healing_potion', 6, callbacks);

      let terraprismaDropped = false;
      if (daytimeEnraged || Math.random() < 0.5) {
        spawnReward(state, dropX + 24, dropY - 4, 'terraprisma', 1, callbacks);
        terraprismaDropped = true;
      }
      if (state.expertMode === true) {
        // v2.23.0 expert-exclusive wing mobility accessory.
        spawnReward(state, dropX - 10, dropY + 30, 'soaring_insignia', 1, callbacks);
      }
      if (hallowHome) {
        spawnReward(state, dropX - 20, dropY + 26, 'soul_of_light', 5, callbacks);
        spawnReward(state, dropX + 20, dropY + 26, 'crystal_shard', 6, callbacks);
      }

      callbacks.onSpawnParticle?.(dropX, dropY, '#e879f9', 46);
      callbacks.onSpawnParticle?.(dropX, dropY, '#fef08a', 36);
      callbacks.onSpawnParticle?.(dropX, dropY, '#67e8f9', 28);
      statusMessage = terraprismaDropped
        ? `击败光之女皇！获得夜光、泰拉棱镜与治愈药水！${hallowBonusText}`
        : `击败光之女皇！获得夜光与治愈药水！${hallowBonusText}`;
      break;
    }
  }

  notifyDefeated(callbacks, boss.name);
  shakeScreen(callbacks, 1.0, 14);
  callbacks.onStatusMessage?.(statusMessage);
}

export function damageExtraBoss(
  state: GameState,
  kind: ExtraBossKind,
  amount: number,
  callbacks: BossCallbacks,
): boolean {
  const boss = getExtraBossEntity(state, kind);
  if (!boss?.active || boss.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(amount));
  boss.hp = Math.max(0, boss.hp - applied);
  boss.invulnTimer = INVULN_DURATION;

  callbacks.onHit?.();
  callbacks.onSpawnParticle?.(boss.x, boss.y, bossHitColor(kind), 9);
  callbacks.onFloatingText?.(
    boss.x,
    boss.y - boss.radius - 8,
    `-${applied}`,
    bossHitColor(kind),
  );

  switch (kind) {
    case 'queen_slime': {
      const queen = state.queenSlime;
      if (queen && queen.phase === 1 && queen.hp > 0 && queen.hp <= queen.maxHp * 0.5) {
        queen.phase = 2;
        queen.damage = QUEEN_SLIME_PHASE2_DAMAGE;
        queen.aiState = 'hover';
        queen.aiTimer = 0;
        queen.attackTimer = 0.6;
        playRoar(callbacks);
        shakeScreen(callbacks, 0.7, 8);
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#f9a8d4', 36);
        callbacks.onSpawnParticle?.(queen.x, queen.y, '#ffffff', 24);
        callbacks.onStatusMessage?.('史莱姆皇后展开圣洁光翼，进入二阶段！');
      }
      break;
    }
    case 'golem': {
      const golem = state.golem;
      if (golem && golem.phase === 1 && golem.hp > 0 && golem.hp <= golem.maxHp * 0.45) {
        golem.phase = 2;
        golem.damage = GOLEM_PHASE2_DAMAGE;
        golem.headDetached = true;
        golem.headX = golem.x;
        golem.headY = golem.y - 78;
        golem.headVx = 0;
        golem.headVy = 0;
        golem.laserTimer = 0.6;
        golem.jumpTimer = 0;
        playRoar(callbacks);
        shakeScreen(callbacks, 0.95, 12);
        callbacks.onSpawnParticle?.(golem.x, golem.y - 70, '#fbbf24', 38);
        callbacks.onSpawnParticle?.(golem.x, golem.y - 70, '#fef08a', 24);
        callbacks.onStatusMessage?.('石巨人的头颅脱离躯干！金色热射线全面爆发！');
      }
      break;
    }
    case 'duke_fishron': {
      const duke = state.dukeFishron;
      if (duke && duke.hp > 0) {
        let nextPhase: 1 | 2 | 3 = duke.phase;
        if (duke.hp <= duke.maxHp * 0.18) {
          nextPhase = 3;
        } else if (duke.phase === 1 && duke.hp <= duke.maxHp * 0.5) {
          nextPhase = 2;
        }

        if (nextPhase !== duke.phase) {
          duke.phase = nextPhase;
          duke.damage =
            nextPhase === 3
              ? DUKE_FISHRON_PHASE3_DAMAGE
              : DUKE_FISHRON_PHASE2_DAMAGE;
          playRoar(callbacks);
          shakeScreen(callbacks, nextPhase === 3 ? 1.1 : 0.8, nextPhase === 3 ? 14 : 9);
          callbacks.onSpawnParticle?.(duke.x, duke.y, '#38bdf8', 34);
          callbacks.onSpawnParticle?.(duke.x, duke.y, '#e0f2fe', 22);
          if (nextPhase === 3) {
            enterDukeTeleport(duke, callbacks);
            callbacks.onStatusMessage?.('猪龙鱼公爵隐入海雾，开始闪现突袭！');
          } else {
            duke.aiTimer = Math.min(duke.aiTimer, 0.5);
            callbacks.onStatusMessage?.('猪龙鱼公爵狂暴！八连冲刺与高频水泡来袭！');
          }
        }
      }
      break;
    }
    case 'empress_of_light': {
      const empress = state.empressOfLight;
      if (
        empress &&
        empress.phase === 1 &&
        empress.hp > 0 &&
        empress.hp <= empress.maxHp * 0.5
      ) {
        empress.phase = 2;
        empress.damage = EMPRESS_PHASE2_DAMAGE;
        empress.aiTimer = Math.min(empress.aiTimer, 0.5);
        playRoar(callbacks);
        shakeScreen(callbacks, 0.85, 10);
        callbacks.onSpawnParticle?.(empress.x, empress.y, '#e879f9', 38);
        callbacks.onSpawnParticle?.(empress.x, empress.y, '#fef08a', 26);
        callbacks.onStatusMessage?.('光之女皇绽放七彩光辉，进入二阶段！');
      }
      break;
    }
  }

  if (boss.hp <= 0) {
    handleExtraBossDefeat(state, kind, callbacks);
  }

  return true;
}

export function damageExtraBossesAtCircle(
  state: GameState,
  cx: number,
  cy: number,
  radius: number,
  damage: number,
  callbacks: BossCallbacks,
): boolean {
  let hit = false;

  if (
    state.queenSlime?.active &&
    circleIntersectsCircle(cx, cy, radius, state.queenSlime.x, state.queenSlime.y, state.queenSlime.radius)
  ) {
    hit = damageExtraBoss(state, 'queen_slime', damage, callbacks) || hit;
  }

  if (
    state.golem?.active &&
    circleIntersectsCircle(cx, cy, radius, state.golem.x, state.golem.y, state.golem.radius)
  ) {
    hit = damageExtraBoss(state, 'golem', damage, callbacks) || hit;
  }

  if (
    state.golem?.active &&
    state.golem.headDetached &&
    circleIntersectsCircle(
      cx,
      cy,
      radius,
      state.golem.headX,
      state.golem.headY,
      GOLEM_HEAD_RADIUS,
    )
  ) {
    hit = damageExtraBoss(state, 'golem', damage, callbacks) || hit;
  }

  if (
    state.dukeFishron?.active &&
    circleIntersectsCircle(
      cx,
      cy,
      radius,
      state.dukeFishron.x,
      state.dukeFishron.y,
      state.dukeFishron.radius,
    )
  ) {
    hit = damageExtraBoss(state, 'duke_fishron', damage, callbacks) || hit;
  }

  if (
    state.empressOfLight?.active &&
    circleIntersectsCircle(
      cx,
      cy,
      radius,
      state.empressOfLight.x,
      state.empressOfLight.y,
      state.empressOfLight.radius,
    )
  ) {
    hit = damageExtraBoss(state, 'empress_of_light', damage, callbacks) || hit;
  }

  return hit;
}

// ---------------------------------------------------------------------------
// Main updater
// ---------------------------------------------------------------------------

function retreatBoss(
  boss: ExtraBossEntity,
  dt: number,
  direction: 1 | -1,
): void {
  boss.vx = direction * 170;
  boss.vy = -230;
  boss.x += boss.vx * dt;
  boss.y += boss.vy * dt;
  boss.active = false;
  boss.invulnTimer = 0;
}

export function updateExtraBosses(
  state: GameState,
  dt: number,
  callbacks: BossCallbacks,
): void {
  if (dt <= 0) {
    return;
  }

  if (state.player.dead) {
    let retreated = false;
    if (state.queenSlime?.active) {
      retreatBoss(state.queenSlime, dt, -1);
      retreated = true;
    }
    if (state.golem?.active) {
      retreatBoss(state.golem, dt, 1);
      state.golem.headDetached = false;
      retreated = true;
    }
    if (state.dukeFishron?.active) {
      retreatBoss(state.dukeFishron, dt, 1);
      state.dukeFishron.trail = [];
      state.dukeFishron.sharknadoes = [];
      retreated = true;
    }
    if (state.empressOfLight?.active) {
      retreatBoss(state.empressOfLight, dt, -1);
      state.empressOfLight.trail = [];
      retreated = true;
    }

    if (retreated) {
      callbacks.onStatusMessage?.('首领们退回远方，战场暂时归于沉寂…');
    }
    return;
  }

  updateQueenSlime(state, dt, callbacks);
  updateGolem(state, dt, callbacks);
  updateDukeFishron(state, dt, callbacks);
  updateEmpressOfLight(state, dt, callbacks);
}
