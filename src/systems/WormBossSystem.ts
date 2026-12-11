import type { GameState, ItemId, WormBossState, WormSegment } from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

const WORM_NAME = '噬地巨虫';
const SEGMENT_COUNT = 12;
const HEAD_RADIUS = 22;
const BODY_RADIUS = 18;
const SEGMENT_HP = 75;
const SEGMENT_SPACING = 22;
const SPAWN_DEPTH = 260;
const WORM_DAMAGE = 20;
const WORM_SPEED = 230;
const TURN_RATE = 3.2;
const FLEE_SPEED = 260;
const FLEE_DISTANCE = 460;
const SEGMENT_INVULN = 0.12;
const DEMONITE_SEGMENT_DROP_CHANCE = 0.35;

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function createSegment(x: number, y: number, radius: number): WormSegment {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    hp: SEGMENT_HP,
    maxHp: SEGMENT_HP,
    radius,
    rotation: -Math.PI / 2,
    invulnTimer: 0,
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
    vx: itemId === 'healing_potion' ? -45 : 45,
    vy: -95,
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

function followBody(worm: WormBossState): void {
  for (let index = 1; index < worm.segments.length; index += 1) {
    const previous = worm.segments[index - 1];
    const segment = worm.segments[index];
    const dx = previous.x - segment.x;
    const dy = previous.y - segment.y;
    const distance = Math.hypot(dx, dy);
    if (distance > SEGMENT_SPACING) {
      segment.x = previous.x - (dx / distance) * SEGMENT_SPACING;
      segment.y = previous.y - (dy / distance) * SEGMENT_SPACING;
    }
    segment.rotation = Math.atan2(previous.y - segment.y, previous.x - segment.x);
  }
}

export function createInitialWormBoss(): WormBossState {
  return {
    active: false,
    name: WORM_NAME,
    segments: [],
    damage: WORM_DAMAGE,
    aiTimer: 0,
    targetX: 0,
    targetY: 0,
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonWormBoss(
  state: GameState,
  callbacks?: BossCallbacks,
  consumeItem = true,
): boolean {
  if (!state.wormBoss) {
    state.wormBoss = createInitialWormBoss();
  }
  const worm = state.wormBoss;

  if (worm.active) {
    callbacks?.onStatusMessage?.('噬地巨虫已经在地下翻涌了！');
    return false;
  }

  if (consumeItem !== false && !removeItem(state.player, 'worm_bait', 1)) {
    callbacks?.onStatusMessage?.('蠕虫诱饵不足，无法召唤噬地巨虫');
    return false;
  }

  const center = playerCenter(state);
  const startX = center.x;
  const startY = center.y + SPAWN_DEPTH;
  const segments: WormSegment[] = [];
  for (let index = 0; index < SEGMENT_COUNT; index += 1) {
    segments.push(
      createSegment(
        startX,
        startY + index * SEGMENT_SPACING,
        index === 0 ? HEAD_RADIUS : BODY_RADIUS,
      ),
    );
  }

  worm.segments = segments;
  worm.active = true;
  worm.name = WORM_NAME;
  worm.damage = WORM_DAMAGE;
  worm.aiTimer = 0;
  worm.targetX = center.x;
  worm.targetY = center.y;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.6, 8);
  callbacks?.onStatusMessage?.('大地剧烈震动！噬地巨虫从深渊钻出了！');
  callbacks?.onSpawnParticle?.(startX, startY, '#a855f7', 40);
  return true;
}

export function damageWormSegment(
  state: GameState,
  segIndex: number,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const worm = state.wormBoss;
  if (!worm || !worm.active) {
    return false;
  }
  if (
    !Number.isInteger(segIndex) ||
    segIndex < 0 ||
    segIndex >= worm.segments.length
  ) {
    return false;
  }

  const segment = worm.segments[segIndex];
  if (segment.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  segment.hp -= applied;
  segment.invulnTimer = SEGMENT_INVULN;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(segment.x, segment.y, '#a855f7', 8);
  callbacks?.onFloatingText?.(
    segment.x,
    segment.y - segment.radius - 4,
    `-${applied}`,
    '#fde047',
  );

  if (segment.hp <= 0) {
    segment.hp = 0;
    worm.segments.splice(segIndex, 1);
    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#7c3aed', 18);
    if (Math.random() < DEMONITE_SEGMENT_DROP_CHANCE) {
      spawnLoot(state, segment.x, segment.y, 'demonite_ore', 1, callbacks);
    }
  }

  if (worm.segments.length === 0) {
    worm.active = false;
    worm.defeated = true;
    worm.defeatedCount += 1;
    state.wormVictoryShown = true;

    spawnLoot(state, segment.x, segment.y, 'demonite_ore', 12, callbacks);
    spawnLoot(state, segment.x + 14, segment.y + 4, 'healing_potion', 3, callbacks);
    if (state.expertMode === true) {
      // v2.23.0 expert-exclusive damage reduction accessory.
      spawnLoot(state, segment.x - 18, segment.y + 4, 'worm_scarf', 1, callbacks);
    }

    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#a855f7', 52);
    callbacks?.onSpawnParticle?.(segment.x, segment.y, '#fbbf24', 36);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.8, 10);
    callbacks?.onStatusMessage?.('传奇达成！你全歼了噬地巨虫，征服了腐化之地！');
  }

  return true;
}

export function updateWormBoss(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const worm = state.wormBoss;
  if (!worm || !worm.active || worm.segments.length === 0) {
    return;
  }

  for (const segment of worm.segments) {
    segment.invulnTimer = Math.max(0, segment.invulnTimer - dt);
  }
  worm.aiTimer += dt;

  const player = state.player;
  const center = playerCenter(state);
  worm.targetX = center.x;
  worm.targetY = center.y;

  const head = worm.segments[0];

  if (player.dead) {
    head.vx = 0;
    head.vy = FLEE_SPEED;
    head.x += head.vx * dt;
    head.y += head.vy * dt;
    head.rotation = Math.PI / 2;
    followBody(worm);

    if (Math.hypot(head.x - center.x, head.y - center.y) > FLEE_DISTANCE) {
      worm.active = false;
      callbacks?.onStatusMessage?.('噬地巨虫潜回了深渊…');
    }
    return;
  }

  const dx = center.x - head.x;
  const dy = center.y - head.y;
  const desiredAngle =
    Math.atan2(dy, dx) + Math.sin(worm.aiTimer * 4) * 0.25;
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

  head.vx = Math.cos(angle) * WORM_SPEED;
  head.vy = Math.sin(angle) * WORM_SPEED;
  head.x += head.vx * dt;
  head.y += head.vy * dt;
  head.rotation = Math.atan2(head.vy, head.vx);

  followBody(worm);

  for (const segment of worm.segments) {
    const closestX = Math.max(
      player.x,
      Math.min(segment.x, player.x + player.width),
    );
    const closestY = Math.max(
      player.y,
      Math.min(segment.y, player.y + player.height),
    );
    const offsetX = segment.x - closestX;
    const offsetY = segment.y - closestY;
    const hitRadius = segment.radius - 2;
    if (offsetX * offsetX + offsetY * offsetY <= hitRadius * hitRadius) {
      const knockbackX = center.x < segment.x ? -240 : 240;
      damagePlayer(state, worm.damage, knockbackX, callbacks);
    }
  }
}
