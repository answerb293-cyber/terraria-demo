import type {
  DestroyerBossState,
  DestroyerProbe,
  DestroyerSegment,
  GameState,
  ItemId,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

const DESTROYER_NAME = '毁灭者';
const DESTROYER_MAX_HP = 2200;
const DESTROYER_DAMAGE = 28;
const SEGMENT_COUNT = 22;
const HEAD_RADIUS = 24;
const BODY_RADIUS = 20;
const SEGMENT_SPACING = 26;
const SPAWN_DEPTH = 340;
const DESTROYER_SPEED = 275;
const TURN_RATE = 3.1;
const FLEE_SPEED = 320;
const FLEE_DISTANCE = 520;
const BOSS_INVULN = 0.08;

const MAX_PROBES = 6;
const PROBE_HP = 65;
const PROBE_RADIUS = 13;
const PROBE_DAMAGE = 18;
const PROBE_SPEED = 210;
const PROBE_ORBIT_RADIUS = 155;
const PROBE_RELEASE_CHANCE = 0.22;
const PROBE_HP_LOSS_STEP = 120;
const PROBE_INVULN = 0.1;

const LASER_SPEED = 390;
const LASER_DAMAGE = 20;
const PROBE_LASER_SPEED = 360;
const PROBE_LASER_DAMAGE = 20;
const MAX_LASER_RANGE = 760;

/** Tracks the boss HP at the time of the most recent probe release. */
const lastProbeHpMap = new WeakMap<DestroyerBossState, number>();

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function normalizeAngle(angle: number): number {
  let normalized = angle;
  while (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }
  while (normalized < -Math.PI) {
    normalized += Math.PI * 2;
  }
  return normalized;
}

function createSegment(
  x: number,
  y: number,
  radius: number,
  index: number,
): DestroyerSegment {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    radius,
    rotation: -Math.PI / 2,
    laserCooldown: index === 0 ? 999 : 1.1 + (index % 5) * 0.42,
    probeReleased: false,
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
    vy: -105,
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

function fireCrimsonLaser(
  state: GameState,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  speed: number,
  damage: number,
  muzzleOffset = 10,
): void {
  if (state.projectiles.length >= 180) {
    return;
  }
  const angle = Math.atan2(targetY - originY, targetX - originX);
  state.projectiles.push({
    id: state.nextEntityId,
    x: originX + Math.cos(angle) * muzzleOffset,
    y: originY + Math.sin(angle) * muzzleOffset,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage,
    fromPlayer: false,
    life: 2.5,
    kind: 'twin_laser',
    color: '#f43f5e',
  });
  state.nextEntityId += 1;
}

function followBody(segments: DestroyerSegment[]): void {
  for (let i = 1; i < segments.length; i += 1) {
    const prev = segments[i - 1];
    const seg = segments[i];
    const dx = prev.x - seg.x;
    const dy = prev.y - seg.y;
    const dist = Math.hypot(dx, dy);
    if (dist > SEGMENT_SPACING) {
      const nextX = prev.x - (dx / dist) * SEGMENT_SPACING;
      const nextY = prev.y - (dy / dist) * SEGMENT_SPACING;
      seg.vx = nextX - seg.x;
      seg.vy = nextY - seg.y;
      seg.x = nextX;
      seg.y = nextY;
    }
    seg.rotation = Math.atan2(prev.y - seg.y, prev.x - seg.x);
  }
}

function circleIntersectsPlayer(
  state: GameState,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const player = state.player;
  const closestX = Math.max(player.x, Math.min(cx, player.x + player.width));
  const closestY = Math.max(player.y, Math.min(cy, player.y + player.height));
  const ox = cx - closestX;
  const oy = cy - closestY;
  return ox * ox + oy * oy <= radius * radius;
}

function spawnProbeAtSegment(
  state: GameState,
  destroyer: DestroyerBossState,
  segment: DestroyerSegment,
  callbacks?: BossCallbacks,
): void {
  const probe: DestroyerProbe = {
    id: state.nextEntityId,
    x: segment.x,
    y: segment.y,
    vx: (Math.random() - 0.5) * 140,
    vy: -95 - Math.random() * 55,
    hp: PROBE_HP,
    maxHp: PROBE_HP,
    radius: PROBE_RADIUS,
    shootTimer: 1.05 + Math.random() * 0.45,
    invulnTimer: PROBE_INVULN,
  };
  state.nextEntityId += 1;
  destroyer.probes.push(probe);
  segment.probeReleased = true;
  lastProbeHpMap.set(destroyer, destroyer.hp);

  callbacks?.onSpawnParticle?.(segment.x, segment.y, '#f43f5e', 14);
  callbacks?.onSpawnParticle?.(segment.x, segment.y, '#94a3b8', 8);
}

export function createInitialDestroyer(): DestroyerBossState {
  return {
    active: false,
    name: DESTROYER_NAME,
    hp: DESTROYER_MAX_HP,
    maxHp: DESTROYER_MAX_HP,
    damage: DESTROYER_DAMAGE,
    invulnTimer: 0,
    aiTimer: 0,
    segments: [],
    probes: [],
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonDestroyer(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean; bypassNightCheck?: boolean },
): boolean {
  if (!state.destroyerBoss) {
    state.destroyerBoss = createInitialDestroyer();
  }
  const destroyer = state.destroyerBoss;

  if (destroyer.active) {
    callbacks?.onStatusMessage?.('毁灭者已经在地下肆虐了！');
    return false;
  }

  if (!options?.bypassNightCheck && state.time.dayTime < 0.6) {
    callbacks?.onStatusMessage?.('必须在夜晚才能召唤毁灭者！');
    return false;
  }

  const shouldConsume = options?.consumeItem !== false;
  if (shouldConsume && !removeItem(state.player, 'mechanical_worm', 1)) {
    callbacks?.onStatusMessage?.('机械蠕虫不足，无法召唤毁灭者');
    return false;
  }

  const center = playerCenter(state);
  const startX = center.x;
  const startY = center.y + SPAWN_DEPTH;
  const segments: DestroyerSegment[] = [];
  for (let i = 0; i < SEGMENT_COUNT; i += 1) {
    segments.push(
      createSegment(
        startX,
        startY + i * SEGMENT_SPACING,
        i === 0 ? HEAD_RADIUS : BODY_RADIUS,
        i,
      ),
    );
  }

  destroyer.active = true;
  destroyer.name = DESTROYER_NAME;
  destroyer.hp = DESTROYER_MAX_HP;
  destroyer.maxHp = DESTROYER_MAX_HP;
  destroyer.damage = DESTROYER_DAMAGE;
  destroyer.invulnTimer = 0;
  destroyer.aiTimer = 0;
  destroyer.segments = segments;
  destroyer.probes = [];
  lastProbeHpMap.set(destroyer, DESTROYER_MAX_HP);

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.8, 10);
  callbacks?.onStatusMessage?.('你感到了来自地底深处的震动…毁灭者苏醒了！');
  callbacks?.onSpawnParticle?.(startX, startY, '#ef4444', 36);
  callbacks?.onSpawnParticle?.(startX, startY, '#94a3b8', 28);
  return true;
}

export function damageDestroyer(
  state: GameState,
  segmentIndex: number,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const destroyer = state.destroyerBoss;
  if (!destroyer || !destroyer.active || destroyer.invulnTimer > 0) {
    return false;
  }
  if (
    !Number.isInteger(segmentIndex) ||
    segmentIndex < 0 ||
    segmentIndex >= destroyer.segments.length
  ) {
    return false;
  }

  const segment = destroyer.segments[segmentIndex];
  const prevHp = destroyer.hp;
  const applied = Math.max(1, Math.round(damage));
  destroyer.hp = Math.max(0, destroyer.hp - applied);
  destroyer.invulnTimer = BOSS_INVULN;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(segment.x, segment.y, '#ef4444', 7);
  callbacks?.onSpawnParticle?.(segment.x, segment.y, '#cbd5e1', 5);
  callbacks?.onFloatingText?.(
    segment.x,
    segment.y - segment.radius - 6,
    `-${applied}`,
    '#fde047',
  );

  // Release a mechanical probe from this segment if unreleased and boss took damage
  if (
    destroyer.hp > 0 &&
    destroyer.hp < prevHp &&
    !segment.probeReleased &&
    destroyer.probes.length < MAX_PROBES
  ) {
    const lastHp = lastProbeHpMap.get(destroyer) ?? destroyer.maxHp;
    const lostSinceLast = lastHp - destroyer.hp;
    if (
      lostSinceLast >= PROBE_HP_LOSS_STEP ||
      Math.random() < PROBE_RELEASE_CHANCE
    ) {
      spawnProbeAtSegment(state, destroyer, segment, callbacks);
    }
  }

  if (destroyer.hp <= 0) {
    destroyer.hp = 0;
    destroyer.active = false;
    destroyer.defeated = true;
    destroyer.defeatedCount += 1;
    destroyer.probes = [];
    state.destroyerVictoryShown = true;
    state.player.coins = (state.player.coins ?? 0) + 400;
    lastProbeHpMap.delete(destroyer);

    spawnLoot(state, segment.x - 16, segment.y, 'hallowed_bar', 18, callbacks);
    spawnLoot(state, segment.x + 14, segment.y - 6, 'soul_of_might', 10, callbacks);
    spawnLoot(state, segment.x, segment.y + 8, 'healing_potion', 4, callbacks);

    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#facc15', 56);
    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#ef4444', 44);
    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#94a3b8', 32);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(1.0, 12);
    callbacks?.onStatusMessage?.(
      '机械巨兽轰然瓦解！你击败了毁灭者，获得了大量神圣锭与力量之魂！',
    );
  }

  return true;
}

export function damageDestroyerProbe(
  state: GameState,
  probeIndex: number,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const destroyer = state.destroyerBoss;
  if (!destroyer || !destroyer.active) {
    return false;
  }
  if (
    !Number.isInteger(probeIndex) ||
    probeIndex < 0 ||
    probeIndex >= destroyer.probes.length
  ) {
    return false;
  }

  const probe = destroyer.probes[probeIndex];
  if (probe.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  probe.hp = Math.max(0, probe.hp - applied);
  probe.invulnTimer = PROBE_INVULN;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(probe.x, probe.y, '#f43f5e', 6);
  callbacks?.onFloatingText?.(
    probe.x,
    probe.y - probe.radius - 4,
    `-${applied}`,
    '#fde047',
  );

  if (probe.hp <= 0) {
    destroyer.probes.splice(probeIndex, 1);
    callbacks?.onSpawnParticle?.(probe.x, probe.y, '#ef4444', 22);
    callbacks?.onSpawnParticle?.(probe.x, probe.y, '#94a3b8', 14);

    if (Math.random() < 0.45) {
      spawnLoot(state, probe.x, probe.y, 'healing_potion', 1, callbacks);
    } else {
      state.player.coins = (state.player.coins ?? 0) + 20;
      callbacks?.onFloatingText?.(probe.x, probe.y - 14, '+20 金币', '#fbbf24');
    }
  }

  return true;
}

export function updateDestroyer(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const destroyer = state.destroyerBoss;
  if (!destroyer || !destroyer.active || destroyer.segments.length === 0) {
    return;
  }

  destroyer.invulnTimer = Math.max(0, destroyer.invulnTimer - dt);
  destroyer.aiTimer += dt;
  for (const probe of destroyer.probes) {
    probe.invulnTimer = Math.max(0, probe.invulnTimer - dt);
  }

  const player = state.player;
  const center = playerCenter(state);
  const head = destroyer.segments[0];
  const isDawn = state.time.dayTime < 0.6;

  // Retreat underground when player dies or daytime arrives
  if (player.dead || isDawn) {
    head.vx = 0;
    head.vy = FLEE_SPEED;
    head.x += head.vx * dt;
    head.y += head.vy * dt;
    head.rotation = Math.PI / 2;
    followBody(destroyer.segments);

    for (const probe of destroyer.probes) {
      probe.vy = FLEE_SPEED * 0.9;
      probe.y += probe.vy * dt;
    }

    if (Math.hypot(head.x - center.x, head.y - center.y) > FLEE_DISTANCE) {
      destroyer.active = false;
      destroyer.probes = [];
      callbacks?.onStatusMessage?.(
        isDawn
          ? '黎明降临，毁灭者潜入了地底深处…'
          : '毁灭者潜回了地底深处…',
      );
    }
    return;
  }

  // Head wave-pattern phasing chase toward player
  const dx = center.x - head.x;
  const dy = center.y - head.y;
  const waveOffset = Math.sin(destroyer.aiTimer * 3.6) * 0.28;
  const desiredAngle = Math.atan2(dy, dx) + waveOffset;
  const hasVelocity = Math.hypot(head.vx, head.vy) > 1e-6;
  const currentAngle = hasVelocity
    ? Math.atan2(head.vy, head.vx)
    : head.rotation;
  const maxTurn = TURN_RATE * dt;
  const turn = Math.max(
    -maxTurn,
    Math.min(maxTurn, normalizeAngle(desiredAngle - currentAngle)),
  );
  const angle = currentAngle + turn;

  head.vx = Math.cos(angle) * DESTROYER_SPEED;
  head.vy = Math.sin(angle) * DESTROYER_SPEED;
  head.x += head.vx * dt;
  head.y += head.vy * dt;
  head.rotation = Math.atan2(head.vy, head.vx);

  followBody(destroyer.segments);

  // Body segments intermittently fire crimson lasers
  for (let i = 1; i < destroyer.segments.length; i += 1) {
    const seg = destroyer.segments[i];
    if (seg.probeReleased) {
      continue;
    }
    seg.laserCooldown -= dt;
    if (seg.laserCooldown <= 0) {
      const distToPlayer = Math.hypot(center.x - seg.x, center.y - seg.y);
      if (distToPlayer <= MAX_LASER_RANGE) {
        fireCrimsonLaser(
          state,
          seg.x,
          seg.y,
          center.x,
          center.y,
          LASER_SPEED,
          LASER_DAMAGE,
          seg.radius * 0.65,
        );
        callbacks?.onSpawnParticle?.(seg.x, seg.y, '#f43f5e', 3);
      }
      seg.laserCooldown = 3.1 + (i % 5) * 0.45;
    }
  }

  // Update mechanical probes: orbit around player and fire crimson lasers
  for (let i = 0; i < destroyer.probes.length; i += 1) {
    const probe = destroyer.probes[i];
    const orbitAngle =
      destroyer.aiTimer * 1.55 + (probe.id % 6) * ((Math.PI * 2) / 6);
    const targetX = center.x + Math.cos(orbitAngle) * PROBE_ORBIT_RADIUS;
    const targetY = center.y + Math.sin(orbitAngle) * (PROBE_ORBIT_RADIUS * 0.72) - 32;
    const pdx = targetX - probe.x;
    const pdy = targetY - probe.y;
    const pdist = Math.hypot(pdx, pdy);
    const desiredSpeed = Math.min(PROBE_SPEED, pdist * 3.2);
    const smooth = 1 - Math.exp(-dt * 4.5);
    const desiredVx = pdist > 1e-5 ? (pdx / pdist) * desiredSpeed : 0;
    const desiredVy = pdist > 1e-5 ? (pdy / pdist) * desiredSpeed : 0;

    probe.vx += (desiredVx - probe.vx) * smooth;
    probe.vy += (desiredVy - probe.vy) * smooth;
    probe.x += probe.vx * dt;
    probe.y += probe.vy * dt;

    probe.shootTimer -= dt;
    if (probe.shootTimer <= 0) {
      fireCrimsonLaser(
        state,
        probe.x,
        probe.y,
        center.x,
        center.y,
        PROBE_LASER_SPEED,
        PROBE_LASER_DAMAGE,
        probe.radius + 4,
      );
      callbacks?.onSpawnParticle?.(probe.x, probe.y, '#ef4444', 3);
      probe.shootTimer = 1.65 + (probe.id % 3) * 0.25;
    }
  }

  // Contact damage: head, body segments, and probes
  for (let i = 0; i < destroyer.segments.length; i += 1) {
    const seg = destroyer.segments[i];
    if (circleIntersectsPlayer(state, seg.x, seg.y, seg.radius - 2)) {
      const knockX = center.x < seg.x ? -260 : 260;
      const contactDmg = i === 0 ? destroyer.damage : Math.round(destroyer.damage * 0.8);
      damagePlayer(state, contactDmg, knockX, callbacks);
    }
  }

  for (const probe of destroyer.probes) {
    if (circleIntersectsPlayer(state, probe.x, probe.y, probe.radius - 1)) {
      const knockX = center.x < probe.x ? -210 : 210;
      damagePlayer(state, PROBE_DAMAGE, knockX, callbacks);
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawDestroyerBoss(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const destroyer = state.destroyerBoss;
  if (!destroyer || !destroyer.active) {
    return;
  }

  const camera = state.camera;
  const margin = 96;
  const isVisible = (x: number, y: number, r: number): boolean =>
    x + r >= camera.x - margin &&
    x - r <= camera.x + camera.width + margin &&
    y + r >= camera.y - margin &&
    y - r <= camera.y + camera.height + margin;

  const flash = destroyer.invulnTimer > 0;
  const pulse = 0.65 + 0.35 * Math.sin(now * 0.008);
  const segments = destroyer.segments;

  // 1. Draw articulated steel connector axles between segments (tail to head)
  for (let i = segments.length - 1; i >= 1; i -= 1) {
    const seg = segments[i];
    const prev = segments[i - 1];
    if (!isVisible(seg.x, seg.y, seg.radius) && !isVisible(prev.x, prev.y, prev.radius)) {
      continue;
    }

    const angle = Math.atan2(prev.y - seg.y, prev.x - seg.x);
    const dist = Math.hypot(prev.x - seg.x, prev.y - seg.y);
    ctx.save();
    ctx.translate(seg.x, seg.y);
    ctx.rotate(angle);

    // Outer dark hydraulic housing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, -8, dist, 16);
    // Inner brushed steel shaft
    ctx.fillStyle = '#64748b';
    ctx.fillRect(2, -4.5, Math.max(0, dist - 4), 9);
    // Specular steel highlight
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(2, -3, Math.max(0, dist - 4), 2);
    // Crimson power conduit wire along the joint
    ctx.strokeStyle = seg.probeReleased ? '#3f3f46' : 'rgba(244, 63, 94, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(Math.max(4, dist - 4), 0);
    ctx.stroke();

    ctx.restore();
  }

  // 2. Draw 22 armored steel segments from tail to head
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    if (!isVisible(seg.x, seg.y, seg.radius + 16)) {
      continue;
    }
    const isHead = i === 0;
    const isTail = i === segments.length - 1;
    const r = seg.radius;

    ctx.save();
    ctx.translate(seg.x, seg.y);
    ctx.rotate(seg.rotation);

    // Ambient crimson glow around active cores / head
    if (isHead || !seg.probeReleased) {
      const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9);
      aura.addColorStop(0, `rgba(244, 63, 94, ${isHead ? 0.24 : 0.16 * pulse})`);
      aura.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tail armored thruster spike
    if (isTail && !isHead) {
      ctx.fillStyle = flash ? '#e2e8f0' : '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.65);
      ctx.lineTo(-r * 1.85, 0);
      ctx.lineTo(-r * 0.6, r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Dorsal & ventral angled steel armor fins
    ctx.fillStyle = flash ? '#f1f5f9' : '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, side * (r * 0.72));
      ctx.lineTo(r * 0.35, side * (r * 1.12));
      ctx.lineTo(r * 0.65, side * (r * 0.68));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Main dark-steel armored hull
    const hullGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r * 1.08);
    if (flash) {
      hullGrad.addColorStop(0, '#ffffff');
      hullGrad.addColorStop(0.55, '#e2e8f0');
      hullGrad.addColorStop(1, '#94a3b8');
    } else {
      hullGrad.addColorStop(0, '#94a3b8');
      hullGrad.addColorStop(0.45, '#475569');
      hullGrad.addColorStop(0.82, '#1e293b');
      hullGrad.addColorStop(1, '#090d16');
    }
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Inner steel seam ring & rivets
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    for (let k = 0; k < 4; k += 1) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isHead) {
      // Serrated steel mandibles / jaws
      const jawOpen = 0.14 + 0.1 * Math.sin(now * 0.01);
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.rotate(side * jawOpen);
        ctx.fillStyle = flash ? '#f8fafc' : '#cbd5e1';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(r * 0.55, side * (r * 0.34));
        ctx.lineTo(r * 1.62, side * (r * 0.58));
        ctx.lineTo(r * 1.4, side * (r * 0.22));
        // Serrated inner teeth
        ctx.lineTo(r * 1.18, side * (r * 0.34));
        ctx.lineTo(r * 1.0, side * (r * 0.14));
        ctx.lineTo(r * 0.82, side * (r * 0.28));
        ctx.lineTo(r * 0.62, side * (r * 0.12));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Armored brow plate
      ctx.fillStyle = flash ? '#e2e8f0' : '#334155';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.55);
      ctx.lineTo(r * 0.78, -r * 0.36);
      ctx.lineTo(r * 0.92, 0);
      ctx.lineTo(r * 0.78, r * 0.36);
      ctx.lineTo(-r * 0.3, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dual crimson scanner eyes
      for (const side of [-1, 1] as const) {
        const ex = r * 0.42;
        const ey = side * r * 0.36;
        // Short scanner beam glint
        const beamGrad = ctx.createLinearGradient(ex, ey, ex + 26, ey);
        beamGrad.addColorStop(0, `rgba(244, 63, 94, ${0.42 * pulse})`);
        beamGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(ex, ey - 2);
        ctx.lineTo(ex + 26, ey - 7);
        ctx.lineTo(ex + 26, ey + 7);
        ctx.lineTo(ex, ey + 2);
        ctx.closePath();
        ctx.fill();

        // Eye housing & glowing crimson optic
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
        ctx.fill();

        const eyeGrad = ctx.createRadialGradient(ex + 1, ey, 0.5, ex, ey, 4.4);
        eyeGrad.addColorStop(0, '#ffe4e6');
        eyeGrad.addColorStop(0.45, '#ff1e4d');
        eyeGrad.addColorStop(1, '#881337');
        ctx.fillStyle = eyeGrad;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Body segment red core socket: glows brightly before probe release, extinguished/dark after
      const coreR = r * 0.36;
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(0, 0, coreR + 2.2, 0, Math.PI * 2);
      ctx.fill();

      if (!seg.probeReleased) {
        const coreGrad = ctx.createRadialGradient(-1, -1, 1, 0, 0, coreR);
        coreGrad.addColorStop(0, '#fff1f2');
        coreGrad.addColorStop(0.38, '#fb7185');
        coreGrad.addColorStop(0.75, '#e11d48');
        coreGrad.addColorStop(1, '#881337');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(0, 0, coreR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Extinguished darkened probe bay
        const deadGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, coreR);
        deadGrad.addColorStop(0, '#27272a');
        deadGrad.addColorStop(0.7, '#18181b');
        deadGrad.addColorStop(1, '#09090b');
        ctx.fillStyle = deadGrad;
        ctx.beginPath();
        ctx.arc(0, 0, coreR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(113, 113, 122, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // v2.25.0 — armored pixel head / body / tail segments.
    drawBossPixelSprite(
      ctx,
      'destroyer',
      isHead ? 'head' : isTail ? 'tail' : 'body',
      0,
      0,
      r * 2.75,
      r * 2.75,
      { hitFlash: flash },
    );

    ctx.restore();
  }

  // 3. Draw mechanical probes with crimson scanner beams
  const pCenter = playerCenter(state);
  for (const probe of destroyer.probes) {
    if (!isVisible(probe.x, probe.y, probe.radius + 48)) {
      continue;
    }
    const pr = probe.radius;
    const lookAngle = Math.atan2(pCenter.y - probe.y, pCenter.x - probe.x);
    const probeFlash = probe.invulnTimer > 0;

    ctx.save();
    ctx.translate(probe.x, probe.y);
    ctx.rotate(lookAngle);

    // Red scanning beam cone
    const scanGrad = ctx.createLinearGradient(pr * 0.5, 0, pr + 46, 0);
    scanGrad.addColorStop(0, `rgba(244, 63, 94, ${0.32 * pulse})`);
    scanGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = scanGrad;
    ctx.beginPath();
    ctx.moveTo(pr * 0.5, -3);
    ctx.lineTo(pr + 46, -15);
    ctx.lineTo(pr + 46, 15);
    ctx.lineTo(pr * 0.5, 3);
    ctx.closePath();
    ctx.fill();

    // Rear twin stabilizer fins
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(-pr * 0.35, side * pr * 0.55);
      ctx.lineTo(-pr * 1.25, side * pr * 0.95);
      ctx.lineTo(-pr * 0.85, side * pr * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Metallic drone hull
    const bodyGrad = ctx.createRadialGradient(-pr * 0.3, -pr * 0.3, 1, 0, 0, pr);
    if (probeFlash) {
      bodyGrad.addColorStop(0, '#ffffff');
      bodyGrad.addColorStop(1, '#cbd5e1');
    } else {
      bodyGrad.addColorStop(0, '#e2e8f0');
      bodyGrad.addColorStop(0.55, '#64748b');
      bodyGrad.addColorStop(1, '#1e293b');
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Crimson cyclops scanner lens
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.arc(pr * 0.35, 0, pr * 0.44, 0, Math.PI * 2);
    ctx.fill();

    const lensGrad = ctx.createRadialGradient(
      pr * 0.45,
      -1,
      0.5,
      pr * 0.35,
      0,
      pr * 0.38,
    );
    lensGrad.addColorStop(0, '#ffe4e6');
    lensGrad.addColorStop(0.45, '#f43f5e');
    lensGrad.addColorStop(1, '#9f1239');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.arc(pr * 0.35, 0, pr * 0.36, 0, Math.PI * 2);
    ctx.fill();

    // v2.25.0 — pixel Probe drone.
    drawBossPixelSprite(
      ctx,
      'destroyer',
      'probe',
      0,
      0,
      pr * 2.5,
      pr * 2.5,
      { hitFlash: probeFlash },
    );

    ctx.restore();

    // Mini HP bar when damaged
    if (probe.hp < probe.maxHp) {
      const bw = 24;
      const bx = probe.x - bw / 2;
      const by = probe.y - pr - 8;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(bx, by, Math.round(bw * clamp01(probe.hp / probe.maxHp)), 3);
    }
  }
}

export function drawDestroyerBossBar(
  ctx: CanvasRenderingContext2D,
  destroyer: DestroyerBossState,
  viewWidth: number,
  barWidth: number,
  y: number,
): void {
  const barHeight = 13;
  const x = Math.round((viewWidth - barWidth) / 2);
  const ratio = clamp01(destroyer.hp / Math.max(1, destroyer.maxHp));

  ctx.save();

  // Outer armored steel frame
  ctx.fillStyle = 'rgba(10, 14, 22, 0.9)';
  drawRoundedRect(ctx, x - 10, y - 25, barWidth + 20, 48, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Crimson corner rivets
  ctx.fillStyle = '#f43f5e';
  for (const cx of [x - 7, x + barWidth + 7]) {
    ctx.fillRect(cx - 1, y - 22, 2, 2);
    ctx.fillRect(cx - 1, y + 18, 2, 2);
  }

  // Title: 毁灭者 · 探测器 X
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`${destroyer.name} · 探测器 ${destroyer.probes.length}`, x, y - 9);

  // HP readout: hp / maxHp
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fda4af';
  ctx.fillText(`${Math.ceil(destroyer.hp)} / ${destroyer.maxHp}`, x + barWidth, y - 9);

  // Bar track
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  drawRoundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Silver-steel to crimson gradient fill
  if (ratio > 0) {
    const fillWidth = Math.max(2, (barWidth - 2) * ratio);
    const grad = ctx.createLinearGradient(x, y, x + barWidth, y);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.28, '#cbd5e1');
    grad.addColorStop(0.58, '#dc2626');
    grad.addColorStop(1, '#f43f5e');
    ctx.fillStyle = grad;
    drawRoundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    // Metallic top sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 2, y + 2, Math.max(1, fillWidth - 2), 3);
  }

  // Subtle metallic armor plate tick dividers
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1;
  const ticks = 10;
  for (let i = 1; i < ticks; i += 1) {
    const tx = Math.round(x + (barWidth * i) / ticks);
    ctx.beginPath();
    ctx.moveTo(tx, y + 1);
    ctx.lineTo(tx, y + barHeight - 1);
    ctx.stroke();
  }

  ctx.restore();
}
