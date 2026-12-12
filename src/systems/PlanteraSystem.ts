import { GRAVITY, TILE_SIZE } from '../constants';
import type {
  GameState,
  ItemId,
  PlanteraHookState,
  PlanteraState,
  PlanteraTentacleState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { getBiomeAtTile } from '../render/parallax';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

const PLANTERA_NAME = '世纪之花';
const PLANTERA_MAX_HP = 2600;
const PLANTERA_RADIUS = 38;
const PLANTERA_PHASE1_DAMAGE = 36;
const PLANTERA_PHASE2_DAMAGE = 46;
const PLANTERA_PHASE1_SPEED = 120;
const PLANTERA_PHASE2_SPEED = 210;

const HOOK_COUNT = 3;
const HOOK_INITIAL_RADIUS = 155;
const HOOK_REANCHOR_MIN_RADIUS = 130;
const HOOK_REANCHOR_MAX_RADIUS = 210;
const HOOK_STAGGER_TIMERS = [0.4, 0.9, 1.4] as const;

const TENTACLE_COUNT = 4;
const TENTACLE_MAX_HP = 160;
const TENTACLE_RADIUS = 16;
const TENTACLE_CONTACT_DAMAGE = 28;

const SEED_DAMAGE = 26;
const SEED_SPEED = 340;
const SEED_COLOR = '#4ade80';
const PHASE1_SEED_INTERVAL = 0.95;
const PHASE2_SEED_INTERVAL = 1.35;

const THORN_BALL_DAMAGE = 32;
const THORN_BALL_SPEED = 250;
const THORN_BALL_UPWARD_ARC = 115;
const THORN_BALL_COLOR = '#ec4899';
const THORN_BALL_INTERVAL = 2.8;

const INVULN_DURATION = 0.12;

// v2.23.0 jungle enrage tuning.
const ENRAGE_SPEED_MULTIPLIER = 1.75;
const ENRAGE_COOLDOWN_MULTIPLIER = 0.62;
const ENRAGE_DAMAGE_MULTIPLIER = 1.8;

function planteraBaseDamage(phase: 1 | 2): number {
  return phase === 2 ? PLANTERA_PHASE2_DAMAGE : PLANTERA_PHASE1_DAMAGE;
}

function planteraDamageScale(p: PlanteraState): number {
  return p.enraged === true ? ENRAGE_DAMAGE_MULTIPLIER : 1;
}

function isPlanteraJungleBiome(state: GameState): boolean {
  const world = state.world;
  // Legacy/custom worlds predate the surface jungle band metadata. Treat that
  // absence as "still the jungle" so older saves and unit-test worlds don't
  // suddenly enrage; generated worlds always carry both bounds.
  if (world.jungleStartX === undefined && world.jungleEndX === undefined) {
    return true;
  }
  const tx = Math.floor(playerCenterX(state) / TILE_SIZE);
  const ty = Math.floor(playerCenterY(state) / TILE_SIZE);
  const biome = getBiomeAtTile(world, tx, ty);
  return (
    biome === 'jungle' ||
    biome === 'underground_jungle' ||
    biome === 'jungle_temple'
  );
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

function wrapAngleDelta(delta: number): number {
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

function createInitialHooks(centerX: number, centerY: number): PlanteraHookState[] {
  const hooks: PlanteraHookState[] = [];
  for (let i = 0; i < HOOK_COUNT; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / HOOK_COUNT;
    const hx = centerX + Math.cos(angle) * HOOK_INITIAL_RADIUS;
    const hy = centerY + Math.sin(angle) * HOOK_INITIAL_RADIUS;
    hooks.push({
      x: hx,
      y: hy,
      targetX: hx,
      targetY: hy,
      reanchorTimer: HOOK_STAGGER_TIMERS[i] ?? 0.4 + i * 0.5,
    });
  }
  return hooks;
}

function createPhase2Tentacles(centerX: number, centerY: number): PlanteraTentacleState[] {
  const tentacles: PlanteraTentacleState[] = [];
  for (let i = 0; i < TENTACLE_COUNT; i += 1) {
    const angle = (i * Math.PI * 2) / TENTACLE_COUNT + Math.PI / 4;
    const reach = 74;
    tentacles.push({
      x: centerX + Math.cos(angle) * reach,
      y: centerY + Math.sin(angle) * reach,
      angle,
      alive: true,
      hp: TENTACLE_MAX_HP,
      maxHp: TENTACLE_MAX_HP,
      radius: TENTACLE_RADIUS,
      invulnTimer: 0,
    });
  }
  return tentacles;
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
    vy: -95 - Math.random() * 55,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function firePlanteraSeed(
  state: GameState,
  originX: number,
  originY: number,
  angle: number,
  callbacks?: BossCallbacks,
  damageScale = 1,
): void {
  const muzzle = PLANTERA_RADIUS * 0.72;
  const sx = originX + Math.cos(angle) * muzzle;
  const sy = originY + Math.sin(angle) * muzzle;

  state.projectiles.push({
    id: state.nextEntityId,
    x: sx,
    y: sy,
    vx: Math.cos(angle) * SEED_SPEED,
    vy: Math.sin(angle) * SEED_SPEED,
    damage: SEED_DAMAGE * damageScale,
    fromPlayer: false,
    life: 3.0,
    kind: 'plantera_seed',
    color: SEED_COLOR,
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(sx, sy, SEED_COLOR, 4);
}

function lobThornBall(
  state: GameState,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  callbacks?: BossCallbacks,
  damageScale = 1,
): void {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dist = Math.hypot(dx, dy) || 1;
  const vx = (dx / dist) * THORN_BALL_SPEED;
  const vy = (dy / dist) * THORN_BALL_SPEED - THORN_BALL_UPWARD_ARC;
  const launchAngle = Math.atan2(vy, vx);
  const muzzle = PLANTERA_RADIUS * 0.7;
  const sx = originX + Math.cos(launchAngle) * muzzle;
  const sy = originY + Math.sin(launchAngle) * muzzle;

  state.projectiles.push({
    id: state.nextEntityId,
    x: sx,
    y: sy,
    vx,
    vy,
    damage: THORN_BALL_DAMAGE * damageScale,
    fromPlayer: false,
    life: 4.5,
    kind: 'thorn_ball',
    color: THORN_BALL_COLOR,
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(sx, sy, THORN_BALL_COLOR, 7);
  callbacks?.onSpawnParticle?.(sx, sy, '#4ade80', 4);
}

export function createInitialPlantera(): PlanteraState {
  return {
    active: false,
    name: PLANTERA_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: PLANTERA_RADIUS,
    hp: PLANTERA_MAX_HP,
    maxHp: PLANTERA_MAX_HP,
    damage: PLANTERA_PHASE1_DAMAGE,
    phase: 1,
    aiTimer: 0,
    shootTimer: 0,
    thornTimer: 0,
    rotation: 0,
    jawOpen: 0,
    invulnTimer: 0,
    hooks: [],
    tentacles: [],
    enraged: false,
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonPlantera(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  const p = state.plantera ?? createInitialPlantera();
  if (p.active) {
    callbacks?.onStatusMessage?.('世纪之花已经苏醒！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'plantera_bulb', 1)) {
    callbacks?.onStatusMessage?.('世纪之花球茎不足，无法召唤世纪之花');
    return false;
  }

  const spawnX = state.player.x + 200;
  const spawnY = state.player.y - 140;
  const targetAngle = Math.atan2(
    playerCenterY(state) - spawnY,
    playerCenterX(state) - spawnX,
  );

  p.active = true;
  p.name = PLANTERA_NAME;
  p.x = spawnX;
  p.y = spawnY;
  p.vx = 0;
  p.vy = 0;
  p.radius = PLANTERA_RADIUS;
  p.hp = PLANTERA_MAX_HP;
  p.maxHp = PLANTERA_MAX_HP;
  p.damage = PLANTERA_PHASE1_DAMAGE;
  p.phase = 1;
  p.aiTimer = 0;
  p.shootTimer = PHASE1_SEED_INTERVAL;
  p.thornTimer = THORN_BALL_INTERVAL;
  p.rotation = targetAngle;
  p.jawOpen = 0;
  p.invulnTimer = 0;
  p.hooks = createInitialHooks(spawnX, spawnY);
  p.tentacles = [];
  p.enraged = false;

  state.plantera = p;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.85, 10);
  callbacks?.onSpawnParticle?.(p.x, p.y, '#ec4899', 30);
  callbacks?.onSpawnParticle?.(p.x, p.y, '#22c55e', 24);
  callbacks?.onSpawnParticle?.(p.x, p.y, '#f472b6', 18);
  callbacks?.onStatusMessage?.('世纪之花苏醒了！丛林的怒火正在蔓延！');

  return true;
}

export function damagePlantera(
  state: GameState,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const p = state.plantera;
  if (!p?.active || p.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  p.hp = Math.max(0, p.hp - applied);
  p.invulnTimer = INVULN_DURATION;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(p.x, p.y, '#ec4899', 9);
  callbacks?.onSpawnParticle?.(p.x, p.y, '#4ade80', 6);
  callbacks?.onFloatingText?.(
    p.x,
    p.y - p.radius - 8,
    `-${applied}`,
    p.phase === 2 ? '#fda4af' : '#f472b6',
  );

  // Phase 2 transition at <= 50% HP
  if (p.hp > 0 && p.phase === 1 && p.hp <= p.maxHp * 0.5) {
    p.phase = 2;
    p.damage = PLANTERA_PHASE2_DAMAGE * planteraDamageScale(p);
    p.jawOpen = 0.65;
    p.shootTimer = Math.min(p.shootTimer, 0.8);
    p.tentacles = createPhase2Tentacles(p.x, p.y);

    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.9, 12);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#f472b6', 38);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#db2777', 26);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#4ade80', 24);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#fde047', 16);
    callbacks?.onStatusMessage?.('世纪之花绽放狂暴巨口！触须藤蔓四处横扫！');
  }

  // Defeat
  if (p.hp <= 0) {
    p.hp = 0;
    p.active = false;
    p.defeated = true;
    p.defeatedCount += 1;
    state.planteraVictoryShown = true;
    for (const tentacle of p.tentacles) {
      tentacle.alive = false;
    }

    state.player.coins = (state.player.coins ?? 0) + 450;
    spawnReward(state, p.x - 24, p.y, 'seedler', 1, callbacks);
    spawnReward(state, p.x + 22, p.y - 6, 'spore_sac', 1, callbacks);
    spawnReward(state, p.x, p.y + 16, 'healing_potion', 5, callbacks);
    // 100% guaranteed key drop: gates the jungle temple door and the Golem altar.
    spawnReward(state, p.x + 40, p.y + 10, 'temple_key', 1, callbacks);

    callbacks?.onSpawnParticle?.(p.x, p.y, '#ec4899', 48);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#4ade80', 40);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#fde047', 28);
    callbacks?.onFloatingText?.(p.x, p.y - p.radius - 18, '🔑 获得神庙钥匙！', '#fbbf24');
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(1.0, 12);
    callbacks?.onStatusMessage?.('击败世纪之花！获得种子弯刀与孢子囊！');
    callbacks?.onStatusMessage?.(
      '🔑 世纪之花掉落了【神庙钥匙】！可以开启丛林神庙大门挑战石巨人了！',
    );
  }

  return true;
}

export function damagePlanteraTentacle(
  state: GameState,
  index: number,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const p = state.plantera;
  if (!p?.active) {
    return false;
  }
  if (index < 0 || index >= p.tentacles.length) {
    return false;
  }

  const tentacle = p.tentacles[index];
  if (!tentacle || !tentacle.alive || tentacle.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  tentacle.hp = Math.max(0, tentacle.hp - applied);
  tentacle.invulnTimer = INVULN_DURATION;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(tentacle.x, tentacle.y, '#4ade80', 7);
  callbacks?.onSpawnParticle?.(tentacle.x, tentacle.y, '#ec4899', 4);
  callbacks?.onFloatingText?.(
    tentacle.x,
    tentacle.y - tentacle.radius - 6,
    `-${applied}`,
    '#86efac',
  );

  if (tentacle.hp <= 0) {
    tentacle.hp = 0;
    tentacle.alive = false;
    callbacks?.onSpawnParticle?.(tentacle.x, tentacle.y, '#22c55e', 24);
    callbacks?.onSpawnParticle?.(tentacle.x, tentacle.y, '#4ade80', 18);
    callbacks?.onSpawnParticle?.(tentacle.x, tentacle.y, '#ec4899', 10);
  }

  return true;
}

export function updatePlantera(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const p = state.plantera;
  if (!p?.active) {
    return;
  }

  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  for (const tentacle of p.tentacles) {
    tentacle.invulnTimer = Math.max(0, tentacle.invulnTimer - dt);
  }

  // Apply gentle gravity arc to active Plantera thorn balls
  for (const proj of state.projectiles) {
    if (!proj.fromPlayer && proj.kind === 'thorn_ball') {
      proj.vy += GRAVITY * 0.42 * dt;
    }
  }

  const player = state.player;
  if (player.dead) {
    p.vx = 0;
    p.vy = 120;
    p.y += p.vy * dt;
    p.active = false;
    callbacks?.onStatusMessage?.('世纪之花退回丛林深处撤离了…');
    return;
  }

  p.aiTimer += dt;

  const inJungle = isPlanteraJungleBiome(state);
  const wasEnraged = p.enraged === true;
  p.enraged = !inJungle;
  if (p.enraged && !wasEnraged) {
    callbacks?.onStatusMessage?.('世纪之花离开丛林陷入了狂暴！');
    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.6, 8);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#be123c', 28);
    callbacks?.onSpawnParticle?.(p.x, p.y, '#fda4af', 18);
  } else if (!p.enraged && wasEnraged) {
    callbacks?.onStatusMessage?.('世纪之花重新扎根丛林，狂暴逐渐平息…');
  }

  const damageScale = planteraDamageScale(p);
  p.damage = planteraBaseDamage(p.phase) * damageScale;

  const speedScale = p.enraged ? ENRAGE_SPEED_MULTIPLIER : 1;
  const cooldownScale = p.enraged ? ENRAGE_COOLDOWN_MULTIPLIER : 1;

  const targetX = playerCenterX(state);
  const targetY = playerCenterY(state);

  // Ensure 3 vine hooks always exist
  if (p.hooks.length !== HOOK_COUNT) {
    p.hooks = createInitialHooks(p.x, p.y);
  }

  // Update 3 crawling vine hooks
  const angleToPlayer = Math.atan2(targetY - p.y, targetX - p.x);
  const hookLerp = 1 - Math.exp(-dt * (p.phase === 2 ? 7.2 : 5.0));

  let avgHookX = 0;
  let avgHookY = 0;

  for (let i = 0; i < p.hooks.length; i += 1) {
    const hook = p.hooks[i];
    hook.reanchorTimer -= dt;
    if (hook.reanchorTimer <= 0) {
      // Anchor ahead of Plantera in a wide triangle around the player (radius 130..210)
      const spreadOffset = (i - 1) * ((Math.PI * 2) / 3) + Math.sin(p.aiTimer * 1.4 + i) * 0.25;
      const anchorAngle = angleToPlayer + spreadOffset;
      const radiusFactor = 0.5 + 0.5 * Math.sin(p.aiTimer * 2.1 + i * 2.09);
      const anchorRadius =
        HOOK_REANCHOR_MIN_RADIUS +
        radiusFactor * (HOOK_REANCHOR_MAX_RADIUS - HOOK_REANCHOR_MIN_RADIUS);

      hook.targetX = targetX + Math.cos(anchorAngle) * anchorRadius;
      hook.targetY = targetY + Math.sin(anchorAngle) * anchorRadius;
      hook.reanchorTimer =
        (p.phase === 2 ? 0.95 + i * 0.14 : 1.45 + i * 0.2) * cooldownScale;
    }

    hook.x += (hook.targetX - hook.x) * hookLerp;
    hook.y += (hook.targetY - hook.y) * hookLerp;
    avgHookX += hook.x;
    avgHookY += hook.y;
  }

  avgHookX /= p.hooks.length;
  avgHookY /= p.hooks.length;

  // Movement: pulled by average of 3 hooks + direct chase bias toward player
  const chaseBias = p.phase === 2 ? 0.74 : 0.56;
  const hookBias = 1 - chaseBias;
  const moveGoalX = avgHookX * hookBias + targetX * chaseBias;
  const moveGoalY = avgHookY * hookBias + targetY * chaseBias;
  const maxSpeed =
    (p.phase === 2 ? PLANTERA_PHASE2_SPEED : PLANTERA_PHASE1_SPEED) *
    speedScale;

  const dxGoal = moveGoalX - p.x;
  const dyGoal = moveGoalY - p.y;
  const distGoal = Math.hypot(dxGoal, dyGoal);
  if (distGoal > 1e-6) {
    const desiredSpeed = Math.min(maxSpeed, Math.max(maxSpeed * 0.45, distGoal * 2.4));
    const desiredVx = (dxGoal / distGoal) * desiredSpeed;
    const desiredVy = (dyGoal / distGoal) * desiredSpeed;
    const steer = 1 - Math.exp(-dt * (p.phase === 2 ? 5.6 : 3.8));
    p.vx += (desiredVx - p.vx) * steer;
    p.vy += (desiredVy - p.vy) * steer;
  } else {
    p.vx *= Math.exp(-dt * 4);
    p.vy *= Math.exp(-dt * 4);
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Smoothly rotate flower toward player
  const desiredRotation = Math.atan2(targetY - p.y, targetX - p.x);
  const rotDiff = wrapAngleDelta(desiredRotation - p.rotation);
  p.rotation += rotDiff * Math.min(1, dt * (p.phase === 2 ? 8.5 : 5.5));

  // Animate jawOpen: closes toward 0 in Phase 1, chomps between 0.45 and 1.0 in Phase 2
  if (p.phase === 1) {
    p.jawOpen += (0 - p.jawOpen) * Math.min(1, dt * 8);
    if (p.jawOpen < 0.001) {
      p.jawOpen = 0;
    }
  } else {
    const chompTarget = 0.725 + 0.275 * Math.sin(p.aiTimer * 10.5);
    p.jawOpen += (chompTarget - p.jawOpen) * Math.min(1, dt * 16);
    p.jawOpen = Math.max(0.45, Math.min(1.0, p.jawOpen));
  }

  // Phase-specific attacks
  if (p.phase === 1) {
    p.shootTimer -= dt;
    if (p.shootTimer <= 0) {
      const aim = Math.atan2(targetY - p.y, targetX - p.x);
      firePlanteraSeed(state, p.x, p.y, aim, callbacks, damageScale);
      p.shootTimer = PHASE1_SEED_INTERVAL * cooldownScale;
    }

    p.thornTimer -= dt;
    if (p.thornTimer <= 0) {
      lobThornBall(state, p.x, p.y, targetX, targetY, callbacks, damageScale);
      p.thornTimer = THORN_BALL_INTERVAL * cooldownScale;
    }
  } else {
    p.shootTimer -= dt;
    if (p.shootTimer <= 0) {
      const aim = Math.atan2(targetY - p.y, targetX - p.x);
      const fanOffsets = [-0.22, 0, 0.22];
      for (const offset of fanOffsets) {
        firePlanteraSeed(state, p.x, p.y, aim + offset, callbacks, damageScale);
      }
      p.shootTimer = PHASE2_SEED_INTERVAL * cooldownScale;
    }

    // Update 4 whipping tentacles around body
    const toPlayerDist = Math.hypot(targetX - p.x, targetY - p.y) || 1;
    const leanX = ((targetX - p.x) / toPlayerDist) * 26;
    const leanY = ((targetY - p.y) / toPlayerDist) * 26;

    for (let i = 0; i < p.tentacles.length; i += 1) {
      const tentacle = p.tentacles[i];
      if (!tentacle.alive) {
        continue;
      }

      const orbitDir = i % 2 === 0 ? 1 : -1;
      tentacle.angle += dt * (2.1 + (i % 2) * 0.55) * orbitDir;
      const reach = 72 + Math.sin(p.aiTimer * 4.8 + i * 1.65) * 26;
      const desiredTx = p.x + Math.cos(tentacle.angle) * reach + leanX;
      const desiredTy = p.y + Math.sin(tentacle.angle) * reach + leanY;
      const whipLerp = 1 - Math.exp(-dt * 9.5);
      tentacle.x += (desiredTx - tentacle.x) * whipLerp;
      tentacle.y += (desiredTy - tentacle.y) * whipLerp;

      if (
        circleIntersectsRect(
          tentacle.x,
          tentacle.y,
          tentacle.radius,
          player.x,
          player.y,
          player.width,
          player.height,
        )
      ) {
        const knockbackX = targetX < tentacle.x ? -240 : 240;
        damagePlayer(
          state,
          TENTACLE_CONTACT_DAMAGE * damageScale,
          knockbackX,
          callbacks,
        );
      }
    }
  }

  // Body contact damage
  if (
    circleIntersectsRect(
      p.x,
      p.y,
      p.radius,
      player.x,
      player.y,
      player.width,
      player.height,
    )
  ) {
    const knockbackX = targetX < p.x ? -285 : 285;
    damagePlayer(state, p.damage, knockbackX, callbacks);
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

function drawThornyVine(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  index: number,
  now: number,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const length = Math.hypot(dx, dy);
  if (length < 1) {
    return;
  }

  const nx = -dy / length;
  const ny = dx / length;
  const sway = Math.sin(now * 0.0032 + index * 2.1) * Math.min(28, length * 0.16);
  const ctrlX = (startX + endX) * 0.5 + nx * sway;
  const ctrlY = (startY + endY) * 0.5 + ny * sway;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark forest outline
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
  ctx.stroke();

  // Deep emerald vine body
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
  ctx.stroke();

  // Bright lime vine ridge highlight
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(ctrlX - nx * 1.4, ctrlY - ny * 1.4, endX, endY);
  ctx.stroke();

  // Serrated leaves and thorns along the vine curve
  const leafCount = Math.max(3, Math.min(8, Math.floor(length / 32)));
  for (let i = 1; i <= leafCount; i += 1) {
    const t = i / (leafCount + 1);
    const inv = 1 - t;
    const px = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
    const py = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;
    const tx = 2 * inv * (ctrlX - startX) + 2 * t * (endX - ctrlX);
    const ty = 2 * inv * (ctrlY - startY) + 2 * t * (endY - ctrlY);
    const tangentAngle = Math.atan2(ty, tx);
    const side = i % 2 === 0 ? 1 : -1;

    // Serrated leaf
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tangentAngle + side * 0.78);
    ctx.fillStyle = i % 3 === 0 ? '#22c55e' : '#16a34a';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(7, -5 * side, 15, 0);
    ctx.quadraticCurveTo(7, 5 * side, 0, 0);
    ctx.fill();
    ctx.stroke();

    // Small magenta-tinted thorn on opposite side
    ctx.rotate(-side * 1.65);
    ctx.fillStyle = '#db2777';
    ctx.beginPath();
    ctx.moveTo(0, -1.5);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Gripping 3-prong jungle claw at the hook tip
  const tipAngle = Math.atan2(endY - ctrlY, endX - ctrlX);
  ctx.save();
  ctx.translate(endX, endY);
  ctx.rotate(tipAngle);

  // Claw collar
  ctx.fillStyle = '#14532d';
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Three hooked prongs
  for (const spread of [-0.62, 0, 0.62]) {
    ctx.save();
    ctx.rotate(spread);
    ctx.fillStyle = spread === 0 ? '#4ade80' : '#16a34a';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(2, -3);
    ctx.quadraticCurveTo(12, -4, 17, 0);
    ctx.quadraticCurveTo(11, 4, 2, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Magenta talon tip
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(14.5, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

function drawPlanteraTentacle(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  tentacle: PlanteraTentacleState,
  index: number,
  now: number,
): void {
  const dx = tentacle.x - p.x;
  const dy = tentacle.y - p.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const wave = Math.sin(now * 0.008 + index * 1.9) * Math.min(22, length * 0.28);
  const ctrlX = (p.x + tentacle.x) * 0.5 + nx * wave;
  const ctrlY = (p.y + tentacle.y) * 0.5 + ny * wave;

  ctx.save();
  ctx.lineCap = 'round';

  // Undulating vine stalk
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(ctrlX, ctrlY, tentacle.x, tentacle.y);
  ctx.stroke();

  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(ctrlX, ctrlY, tentacle.x, tentacle.y);
  ctx.stroke();

  ctx.strokeStyle = '#86efac';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(ctrlX - nx, ctrlY - ny, tentacle.x, tentacle.y);
  ctx.stroke();

  // Snapping magenta-fanged tentacle bud
  const headAngle = Math.atan2(tentacle.y - ctrlY, tentacle.x - ctrlX);
  const snap = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(now * 0.014 + index * 1.7));
  const r = tentacle.radius;

  ctx.translate(tentacle.x, tentacle.y);
  ctx.rotate(headAngle);

  // Calyx base
  ctx.fillStyle = '#15803d';
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-r * 0.3, 0, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Deep crimson inner mouth
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.arc(r * 0.1, 0, r * 0.68, -snap - 0.35, snap + 0.35);
  ctx.lineTo(-r * 0.15, 0);
  ctx.closePath();
  ctx.fill();

  // Upper & lower magenta snapping petal jaws
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.rotate(dir * snap);
    ctx.fillStyle = tentacle.invulnTimer > 0 ? '#ffffff' : '#db2777';
    ctx.strokeStyle = '#500724';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, 0);
    ctx.quadraticCurveTo(r * 0.35, dir * r * 0.95, r * 1.05, dir * r * 0.22);
    ctx.lineTo(r * 0.25, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Razor ivory teeth
    ctx.fillStyle = '#fefce8';
    for (let t = 0; t < 2; t += 1) {
      const tx = r * (0.28 + t * 0.34);
      ctx.beginPath();
      ctx.moveTo(tx - 2.2, dir * 1.5);
      ctx.lineTo(tx + 2.2, dir * 1.5);
      ctx.lineTo(tx, -dir * 4.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Mini HP bar when damaged
  if (tentacle.hp < tentacle.maxHp) {
    ctx.rotate(-headAngle);
    const barW = 28;
    const barH = 4;
    const ratio = clamp01(tentacle.hp / Math.max(1, tentacle.maxHp));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(-barW / 2, -r - 11, barW, barH);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-barW / 2 + 1, -r - 10, (barW - 2) * ratio, barH - 2);
  }

  ctx.restore();
}

/** v2.23.0 crimson petals that flare around an out-of-jungle Plantera. */
function drawPlanteraEnrageAura(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  now: number,
): void {
  const pulse = 1 + Math.sin(now * 0.011) * 0.12;
  const r = p.radius;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const aura = ctx.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, r * 2.3 * pulse);
  aura.addColorStop(0, 'rgba(220, 38, 38, 0.38)');
  aura.addColorStop(0.55, 'rgba(190, 18, 60, 0.22)');
  aura.addColorStop(1, 'rgba(127, 29, 29, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.3 * pulse, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 8; i += 1) {
    const angle = now * 0.0022 + (i * Math.PI * 2) / 8;
    const petalX = p.x + Math.cos(angle) * r * 1.55;
    const petalY = p.y + Math.sin(angle) * r * 1.55;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(248, 113, 113, 0.55)' : 'rgba(190, 18, 60, 0.48)';
    ctx.beginPath();
    ctx.ellipse(petalX, petalY, 7, 3.2, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPhase2Aura(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  now: number,
): void {
  const pulse = 1 + Math.sin(now * 0.008) * 0.09;
  const r = p.radius;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const aura = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r * 2.15 * pulse);
  aura.addColorStop(0, 'rgba(236, 72, 153, 0.28)');
  aura.addColorStop(0.5, 'rgba(74, 222, 128, 0.16)');
  aura.addColorStop(1, 'rgba(21, 128, 61, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.15 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Feral spinning spore arcs
  for (let i = 0; i < 3; i += 1) {
    const start = now * 0.004 + (i * Math.PI * 2) / 3;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(244, 114, 182, 0.32)' : 'rgba(163, 230, 53, 0.28)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (1.32 + i * 0.12), start, start + Math.PI * 0.7);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPhase1Bulb(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  now: number,
): void {
  const r = p.radius;
  const breathe = 1 + Math.sin(now * 0.0045) * 0.04;
  const flash = p.invulnTimer > 0;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  ctx.scale(breathe, breathe);

  // Dark-emerald outer sepals cradling the bulb
  const sepalAngles = [-2.45, -1.75, 1.75, 2.45, Math.PI];
  for (const ang of sepalAngles) {
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#15803d';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.28);
    ctx.quadraticCurveTo(r * 0.72, -r * 0.48, r * 1.16, 0);
    ctx.quadraticCurveTo(r * 0.72, r * 0.48, -r * 0.1, r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright emerald leaf vein
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(r * 0.85, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Outer magenta lotus petals
  const outerAngles = [-1.05, -0.52, 0.52, 1.05, 0];
  for (const ang of outerAngles) {
    ctx.save();
    ctx.rotate(ang);
    const petalGrad = ctx.createLinearGradient(-r * 0.4, 0, r * 1.15, 0);
    petalGrad.addColorStop(0, flash ? '#fdf2f8' : '#9d174d');
    petalGrad.addColorStop(0.55, flash ? '#ffffff' : '#db2777');
    petalGrad.addColorStop(1, flash ? '#ffffff' : '#f472b6');

    ctx.fillStyle = petalGrad;
    ctx.strokeStyle = '#500724';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, 0);
    ctx.bezierCurveTo(
      -r * 0.12,
      -r * 0.62,
      r * 0.62,
      -r * 0.52,
      r * 1.12,
      0,
    );
    ctx.bezierCurveTo(
      r * 0.62,
      r * 0.52,
      -r * 0.12,
      r * 0.62,
      -r * 0.52,
      0,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Inner pale-pink layered lotus petals
  for (const ang of [-0.42, 0.42, 0]) {
    ctx.save();
    ctx.rotate(ang);
    const innerGrad = ctx.createLinearGradient(-r * 0.2, 0, r * 0.96, 0);
    innerGrad.addColorStop(0, '#db2777');
    innerGrad.addColorStop(0.58, '#f472b6');
    innerGrad.addColorStop(1, '#fbcfe8');
    ctx.fillStyle = innerGrad;
    ctx.strokeStyle = '#831843';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.28, 0);
    ctx.quadraticCurveTo(r * 0.35, -r * 0.34, r * 0.94, 0);
    ctx.quadraticCurveTo(r * 0.35, r * 0.34, -r * 0.28, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Pulsing golden pollen core peeking at the bud tip
  const pollenPulse = 0.88 + 0.22 * Math.sin(now * 0.008);
  const coreGrad = ctx.createRadialGradient(
    r * 0.26,
    0,
    2,
    r * 0.26,
    0,
    r * 0.36 * pollenPulse,
  );
  coreGrad.addColorStop(0, '#fef9c3');
  coreGrad.addColorStop(0.5, '#facc15');
  coreGrad.addColorStop(1, 'rgba(234, 179, 8, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(r * 0.26, 0, r * 0.36 * pollenPulse, 0, Math.PI * 2);
  ctx.fill();

  // Emerald stem cap at rear
  ctx.fillStyle = '#166534';
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-r * 0.56, 0, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawPhase2BloomingMaw(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  now: number,
): void {
  const r = p.radius;
  const open = clamp01(p.jawOpen);
  const jawAngle = 0.28 + open * 0.56;
  const flash = p.invulnTimer > 0;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);

  // Flaring serrated emerald sepals splayed back
  for (const ang of [-2.35, -1.75, 1.75, 2.35, Math.PI]) {
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#15803d';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.24);
    ctx.lineTo(r * 0.85, -r * 0.36);
    ctx.lineTo(r * 1.24, 0);
    ctx.lineTo(r * 0.85, r * 0.36);
    ctx.lineTo(0, r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Wide-opened jagged magenta petals flaring behind the maw
  const flareSpread = 0.92 + open * 0.42;
  const petalAngles = [
    -flareSpread * 1.25,
    -flareSpread * 0.78,
    flareSpread * 0.78,
    flareSpread * 1.25,
  ];
  for (const ang of petalAngles) {
    ctx.save();
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(-r * 0.2, 0, r * 1.28, 0);
    grad.addColorStop(0, flash ? '#ffffff' : '#831843');
    grad.addColorStop(0.55, flash ? '#ffffff' : '#db2777');
    grad.addColorStop(1, '#fbcfe8');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#4c0519';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, 0);
    ctx.lineTo(r * 0.45, -r * 0.42);
    ctx.lineTo(r * 0.78, -r * 0.22);
    ctx.lineTo(r * 1.26, 0);
    ctx.lineTo(r * 0.78, r * 0.22);
    ctx.lineTo(r * 0.45, r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Deep crimson throat cavity
  const throatGrad = ctx.createRadialGradient(r * 0.08, 0, 4, r * 0.12, 0, r * 0.95);
  throatGrad.addColorStop(0, '#2a0610');
  throatGrad.addColorStop(0.5, '#7f1d1d');
  throatGrad.addColorStop(1, '#be123c');
  ctx.fillStyle = throatGrad;
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-r * 0.04, 0, r * 0.88, r * (0.62 + open * 0.24), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing toxic lime inner pistil / gullet core
  const pistilPulse = 0.85 + 0.25 * Math.sin(now * 0.012);
  const pistilGrad = ctx.createRadialGradient(
    -r * 0.08,
    0,
    2,
    -r * 0.08,
    0,
    r * 0.42 * pistilPulse,
  );
  pistilGrad.addColorStop(0, '#ecfccb');
  pistilGrad.addColorStop(0.45, '#a3e635');
  pistilGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
  ctx.fillStyle = pistilGrad;
  ctx.beginPath();
  ctx.arc(-r * 0.08, 0, r * 0.42 * pistilPulse, 0, Math.PI * 2);
  ctx.fill();

  // Upper & lower chomping jaws with razor-sharp ivory fangs
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.rotate(dir * jawAngle);

    // Jaw petal lip
    const jawGrad = ctx.createLinearGradient(-r * 0.3, 0, r * 1.15, 0);
    jawGrad.addColorStop(0, flash ? '#ffffff' : '#9d174d');
    jawGrad.addColorStop(0.6, flash ? '#ffffff' : '#ec4899');
    jawGrad.addColorStop(1, '#f472b6');
    ctx.fillStyle = jawGrad;
    ctx.strokeStyle = '#500724';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, dir * r * 0.08);
    ctx.quadraticCurveTo(r * 0.35, dir * r * 0.72, r * 1.12, dir * r * 0.14);
    ctx.quadraticCurveTo(r * 0.45, dir * r * 0.24, -r * 0.3, dir * r * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Row of 4 razor-sharp ivory fangs biting inward
    ctx.fillStyle = '#fefce8';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1;
    for (let f = 0; f < 4; f += 1) {
      const fx = r * (0.1 + f * 0.26);
      const fangLen = f === 3 ? 13 : 10 + (f % 2) * 2.5;
      ctx.beginPath();
      ctx.moveTo(fx - 3.6, dir * r * 0.16);
      ctx.lineTo(fx + 3.6, dir * r * 0.16);
      ctx.lineTo(fx + 1.2, dir * r * 0.16 - dir * fangLen);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Glowing toxic lime predator eyes on jaw brow
    ctx.fillStyle = '#bef264';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(r * 0.12, dir * r * 0.42, 6, 4, dir * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#052e16';
    ctx.beginPath();
    ctx.arc(r * 0.16, dir * r * 0.42, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

export function drawPlantera(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const p = state.plantera;
  if (!p?.active) {
    return;
  }

  // 1. Draw 3 thorny emerald vines from Plantera base to each crawling hook
  for (let i = 0; i < p.hooks.length; i += 1) {
    const hook = p.hooks[i];
    drawThornyVine(ctx, p.x, p.y, hook.x, hook.y, i, now);
  }

  // 2. Enrage / phase 2 auras behind body
  if (p.enraged) {
    drawPlanteraEnrageAura(ctx, p, now);
  }
  if (p.phase === 2) {
    drawPhase2Aura(ctx, p, now);
  }

  // 3. Phase 2 undulating vine tentacles
  if (p.phase === 2) {
    for (let i = 0; i < p.tentacles.length; i += 1) {
      const tentacle = p.tentacles[i];
      if (tentacle.alive) {
        drawPlanteraTentacle(ctx, p, tentacle, i, now);
      }
    }
  }

  // 4. Plantera central flower bulb (Phase 1) or blooming fanged maw (Phase 2)
  if (p.phase === 2) {
    drawPhase2BloomingMaw(ctx, p, now);
  } else {
    drawPhase1Bulb(ctx, p, now);
  }

  // v2.25.0 — pixel flower bud / blooming fanged maw overlay.
  drawBossPixelSprite(
    ctx,
    'plantera',
    p.phase === 2 ? (p.enraged ? 'enraged' : 'phase2') : 'phase1',
    p.x,
    p.y,
    p.radius * 2.45,
    p.radius * 2.45,
    { rotation: p.rotation, hitFlash: p.invulnTimer > 0 },
  );
}

export function drawPlanteraBossBar(
  ctx: CanvasRenderingContext2D,
  p: PlanteraState,
  viewWidth: number,
  barWidth: number,
  y: number,
): void {
  const barHeight = 14;
  const x = Math.round((viewWidth - barWidth) / 2);
  const ratio = clamp01(p.hp / Math.max(1, p.maxHp));
  const isPhase2 = p.phase === 2;
  const title = isPhase2 ? '世纪之花 · 狂暴巨口' : '世纪之花 · 花苞形态';
  const frameColor = isPhase2
    ? 'rgba(244, 114, 182, 0.95)'
    : 'rgba(74, 222, 128, 0.9)';

  ctx.save();

  // Jungle backdrop panel
  ctx.fillStyle = 'rgba(10, 20, 14, 0.92)';
  roundedRect(ctx, x - 10, y - 24, barWidth + 20, isPhase2 ? 52 : 44, 6);
  ctx.fill();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Corner botanical pips
  ctx.fillStyle = isPhase2 ? '#f472b6' : '#4ade80';
  for (const cx of [x - 7, x + barWidth + 7]) {
    ctx.beginPath();
    ctx.arc(cx, y - 20, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Title
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = isPhase2 ? '#fbcfe8' : '#bbf7d0';
  ctx.fillText(title, x, y - 8);

  // HP readout
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${Math.ceil(p.hp)} / ${p.maxHp}`, x + barWidth, y - 8);

  // Health bar track
  ctx.fillStyle = 'rgba(5, 46, 22, 0.85)';
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Magenta-to-emerald gradient fill
  if (ratio > 0) {
    const fillWidth = Math.max(1, (barWidth - 2) * ratio);
    const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
    gradient.addColorStop(0, '#be185d');
    gradient.addColorStop(0.35, '#ec4899');
    gradient.addColorStop(0.7, '#4ade80');
    gradient.addColorStop(1, '#15803d');
    ctx.fillStyle = gradient;
    roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    // Specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
  }

  // Segment ticks & border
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

  // Phase 2 alive tentacles indicator pips
  if (isPhase2 && p.tentacles.length > 0) {
    let aliveCount = 0;
    for (const t of p.tentacles) {
      if (t.alive) {
        aliveCount += 1;
      }
    }
    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#86efac';
    ctx.fillText(`触须藤蔓 ${aliveCount}/${p.tentacles.length}`, x, y + 24);
  }

  ctx.restore();
}
