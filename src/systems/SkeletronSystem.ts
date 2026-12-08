import { TILE_SIZE } from '../constants';
import type {
  GameState,
  ItemId,
  SkeletronHandState,
  SkeletronState,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

const SKELETRON_NAME = '骷髅王';
const SKELETRON_HP = 620;
const SKELETRON_RADIUS = 30;
const SKELETRON_DAMAGE = 24;
const SKELETRON_DEFENSE = 12;
const HAND_HP = 180;
const HAND_RADIUS = 20;
const HAND_DAMAGE = 18;
const HAND_OFFSET_X = 70;
const HAND_OFFSET_Y = 35;
const HOVER_TIME = 4.2;
const SPIN_TIME = 2.8;
const HOVER_HEIGHT = 160;
const HOVER_SWAY = 130;
const SPIN_SPEED = 225;
const ENRAGE_SPEED = 300;
const HOVER_SPEED = 210;
const SLAP_INTERVAL = 1.8;
const SLAP_WINDOW = 0.4;
const SLAP_SPEED = 560;
const HAND_RETURN_SPEED = 260;
const PART_INVULN_TIME = 0.12;
const CURSE_DAMAGE = 45;
const CURSE_COOLDOWN = 2.5;
const CURSE_RANGE_TILES = 24;
const CURSE_DEPTH_OFFSET = 14;

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function createHand(
  side: -1 | 1,
  x = 0,
  y = 0,
): SkeletronHandState {
  return {
    alive: true,
    side,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: HAND_RADIUS,
    hp: HAND_HP,
    maxHp: HAND_HP,
    damage: HAND_DAMAGE,
    attackTimer: 0,
    slapping: false,
    invulnTimer: 0,
  };
}

function countAliveHands(skeletron: SkeletronState): number {
  let alive = 0;
  for (const hand of skeletron.hands) {
    if (hand.alive) {
      alive += 1;
    }
  }
  return alive;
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
    vy: -80 - Math.random() * 55,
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
  skeletron: SkeletronState,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
): void {
  const dx = targetX - skeletron.x;
  const dy = targetY - skeletron.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1e-6) {
    skeletron.vx = 0;
    skeletron.vy = 0;
    return;
  }
  const desiredSpeed = Math.min(speed, distance * 4);
  const desiredVx = (dx / distance) * desiredSpeed;
  const desiredVy = (dy / distance) * desiredSpeed;
  const smoothing = 1 - Math.exp(-dt * 5);
  skeletron.vx += (desiredVx - skeletron.vx) * smoothing;
  skeletron.vy += (desiredVy - skeletron.vy) * smoothing;
  skeletron.x += skeletron.vx * dt;
  skeletron.y += skeletron.vy * dt;
}

export function createInitialSkeletron(): SkeletronState {
  return {
    active: false,
    name: SKELETRON_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: SKELETRON_RADIUS,
    hp: SKELETRON_HP,
    maxHp: SKELETRON_HP,
    damage: SKELETRON_DAMAGE,
    defense: SKELETRON_DEFENSE,
    aiState: 'hover',
    aiTimer: 0,
    rotation: 0,
    invulnTimer: 0,
    hands: [createHand(-1), createHand(1)],
    defeated: false,
    defeatedCount: 0,
  };
}

export function summonSkeletron(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean; bypassNightCheck?: boolean },
): boolean {
  const skeletron = state.skeletron ?? createInitialSkeletron();
  if (skeletron.active) {
    callbacks?.onStatusMessage?.('骷髅王已经降临！');
    return false;
  }

  if (!options?.bypassNightCheck && state.time.dayTime < 0.6) {
    callbacks?.onStatusMessage?.('必须在夜晚才能召唤骷髅王！');
    return false;
  }

  if (
    options?.consumeItem === true &&
    !removeItem(state.player, 'skeletron_skull', 1)
  ) {
    callbacks?.onStatusMessage?.('诅咒骷髅头不足，无法召唤骷髅王');
    return false;
  }

  const headX = state.player.x;
  const headY = Math.max(64, state.player.y - 180);

  skeletron.active = true;
  skeletron.x = headX;
  skeletron.y = headY;
  skeletron.vx = 0;
  skeletron.vy = 0;
  skeletron.radius = SKELETRON_RADIUS;
  skeletron.hp = SKELETRON_HP;
  skeletron.maxHp = SKELETRON_HP;
  skeletron.damage = SKELETRON_DAMAGE;
  skeletron.defense = SKELETRON_DEFENSE;
  skeletron.aiState = 'hover';
  skeletron.aiTimer = HOVER_TIME;
  skeletron.rotation = 0;
  skeletron.invulnTimer = 0;

  const leftHand = createHand(-1, headX - HAND_OFFSET_X, headY + HAND_OFFSET_Y);
  const rightHand = createHand(1, headX + HAND_OFFSET_X, headY + HAND_OFFSET_Y);
  leftHand.attackTimer = SLAP_INTERVAL / 2;
  rightHand.attackTimer = SLAP_INTERVAL;
  skeletron.hands = [leftHand, rightHand];

  state.skeletron = skeletron;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.7, 9);
  callbacks?.onStatusMessage?.(
    '骷髅王苏醒了！先打断它的双手可削弱头颅防御！',
  );
  callbacks?.onSpawnParticle?.(skeletron.x, skeletron.y, '#e2e8f0', 30);
  return true;
}

export function damageSkeletronPart(
  state: GameState,
  part: 'head' | 'left' | 'right',
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const skeletron = state.skeletron;
  if (!skeletron?.active) {
    return false;
  }

  if (part === 'left' || part === 'right') {
    const hand = part === 'left' ? skeletron.hands[0] : skeletron.hands[1];
    if (!hand.alive || hand.invulnTimer > 0) {
      return false;
    }

    const applied = Math.max(1, Math.round(damage));
    hand.hp = Math.max(0, hand.hp - applied);
    hand.invulnTimer = PART_INVULN_TIME;

    callbacks?.onHit?.();
    callbacks?.onSpawnParticle?.(hand.x, hand.y, '#e2e8f0', 8);
    callbacks?.onFloatingText?.(
      hand.x,
      hand.y - hand.radius - 6,
      `-${applied}`,
      '#cbd5e1',
    );

    if (hand.hp <= 0) {
      hand.alive = false;
      skeletron.defense = 2 + countAliveHands(skeletron) * 5;
      callbacks?.onSpawnParticle?.(hand.x, hand.y, '#e2e8f0', 26);
      callbacks?.onSpawnParticle?.(hand.x, hand.y, '#94a3b8', 14);
      callbacks?.onScreenShake?.(0.35, 5);
      callbacks?.onStatusMessage?.(
        '骷髅王的手臂被打断了！头颅防御大幅下降！',
      );
    }
    return true;
  }

  if (skeletron.invulnTimer > 0) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage - skeletron.defense));
  skeletron.hp = Math.max(0, skeletron.hp - applied);
  skeletron.invulnTimer = PART_INVULN_TIME;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(skeletron.x, skeletron.y, '#ef4444', 10);
  callbacks?.onFloatingText?.(
    skeletron.x,
    skeletron.y - skeletron.radius - 6,
    `-${applied}`,
    '#e0f2fe',
  );

  if (skeletron.hp <= 0) {
    const firstDefeat = !skeletron.defeated;
    skeletron.hp = 0;
    skeletron.active = false;
    skeletron.defeated = true;
    skeletron.defeatedCount += 1;
    skeletron.hands[0].alive = false;
    skeletron.hands[1].alive = false;
    state.skeletronVictoryShown = true;
    state.player.coins = (state.player.coins ?? 0) + 180;

    spawnReward(state, skeletron.x - 18, skeletron.y, 'bone', 20, callbacks);
    spawnReward(
      state,
      skeletron.x + 18,
      skeletron.y,
      'healing_potion',
      3,
      callbacks,
    );
    if (firstDefeat) {
      spawnReward(state, skeletron.x, skeletron.y + 16, 'muramasa', 1, callbacks);
    }

    callbacks?.onSpawnParticle?.(skeletron.x, skeletron.y, '#e2e8f0', 44);
    callbacks?.onSpawnParticle?.(skeletron.x, skeletron.y, '#38bdf8', 26);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.8, 10);
    callbacks?.onStatusMessage?.(
      '诅咒已解除！骷髅王倒下了，现在可以安全探索地牢！',
    );
  }

  return true;
}

export function updateSkeletron(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const skeletron = state.skeletron;
  if (!skeletron?.active) {
    return;
  }

  skeletron.invulnTimer = Math.max(0, skeletron.invulnTimer - dt);
  for (const hand of skeletron.hands) {
    hand.invulnTimer = Math.max(0, hand.invulnTimer - dt);
  }

  const player = state.player;
  if (player.dead) {
    skeletron.vx = 0;
    skeletron.vy = -160;
    skeletron.y += skeletron.vy * dt;
    skeletron.active = false;
    callbacks?.onStatusMessage?.('骷髅王消失在夜空中…');
    return;
  }

  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);
  const isDay = state.time.dayTime < 0.6;

  if (isDay) {
    if (skeletron.aiState !== 'enrage') {
      skeletron.aiState = 'enrage';
      skeletron.aiTimer = 0;
    }
    skeletron.damage = 999;
  } else if (skeletron.aiState === 'enrage') {
    skeletron.aiState = 'hover';
    skeletron.aiTimer = HOVER_TIME;
    skeletron.damage = SKELETRON_DAMAGE;
  }

  if (!isDay) {
    skeletron.aiTimer -= dt;
    if (skeletron.aiTimer <= 0) {
      if (skeletron.aiState === 'spin') {
        skeletron.aiState = 'hover';
        skeletron.aiTimer = HOVER_TIME;
      } else {
        skeletron.aiState = 'spin';
        skeletron.aiTimer = SPIN_TIME;
      }
    }
  }

  if (skeletron.aiState === 'hover') {
    const elapsed = HOVER_TIME - Math.max(0, skeletron.aiTimer);
    const targetX = centerX + Math.sin(elapsed * 2.4) * HOVER_SWAY;
    const targetY = player.y - HOVER_HEIGHT;
    moveHeadToward(skeletron, targetX, targetY, HOVER_SPEED, dt);
    skeletron.rotation = Math.atan2(centerY - skeletron.y, centerX - skeletron.x);
  } else {
    const speed =
      skeletron.aiState === 'enrage' ? ENRAGE_SPEED : SPIN_SPEED;
    skeletron.rotation += dt * (skeletron.aiState === 'enrage' ? 22 : 14);
    const dx = centerX - skeletron.x;
    const dy = centerY - skeletron.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      skeletron.vx = (dx / distance) * speed;
      skeletron.vy = (dy / distance) * speed;
    } else {
      skeletron.vx = 0;
      skeletron.vy = 0;
    }
    skeletron.x += skeletron.vx * dt;
    skeletron.y += skeletron.vy * dt;
  }

  const spinning = skeletron.aiState !== 'hover';
  for (const hand of skeletron.hands) {
    const idleX =
      skeletron.x + hand.side * (spinning ? 92 : HAND_OFFSET_X);
    const idleY = skeletron.y + (spinning ? 12 : HAND_OFFSET_Y);

    if (!hand.alive) {
      hand.slapping = false;
      continue;
    }

    if (spinning) {
      hand.slapping = false;
      hand.attackTimer = Math.max(hand.attackTimer, SLAP_WINDOW);
      movePartToward(hand, idleX, idleY, 420, dt);
    } else {
      hand.attackTimer -= dt;
      if (hand.attackTimer <= 0) {
        if (hand.slapping) {
          hand.slapping = false;
          hand.attackTimer = SLAP_INTERVAL;
        } else {
          hand.slapping = true;
          hand.attackTimer = SLAP_WINDOW;
        }
      }

      if (hand.slapping) {
        movePartToward(hand, centerX, centerY, SLAP_SPEED, dt);
      } else {
        movePartToward(hand, idleX, idleY, HAND_RETURN_SPEED, dt);
      }
    }
  }

  if (
    circleIntersectsRect(
      skeletron.x,
      skeletron.y,
      skeletron.radius,
      player.x,
      player.y,
      player.width,
      player.height,
    )
  ) {
    const knockbackX = centerX < skeletron.x ? -260 : 260;
    damagePlayer(state, skeletron.damage, knockbackX, callbacks);
  }

  for (const hand of skeletron.hands) {
    if (!hand.alive) {
      continue;
    }
    if (
      circleIntersectsRect(
        hand.x,
        hand.y,
        hand.radius,
        player.x,
        player.y,
        player.width,
        player.height,
      )
    ) {
      const knockbackX = centerX < hand.x ? -240 : 240;
      damagePlayer(state, hand.damage, knockbackX, callbacks);
    }
  }
}

export function updateDungeonCurse(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  if (
    state.skeletron?.defeated ||
    state.skeletron?.active ||
    state.player.dead
  ) {
    return;
  }

  const entranceX = state.world.dungeonEntranceX;
  const entranceY = state.world.dungeonEntranceY;
  if (entranceX === undefined || entranceY === undefined) {
    return;
  }

  const cooldown = (state.dungeonGuardianCooldown ?? 0) - dt;
  state.dungeonGuardianCooldown = cooldown;

  if (cooldown > 0) {
    return;
  }

  const player = state.player;
  const playerTx = Math.floor(
    (player.x + player.width / 2) / TILE_SIZE,
  );
  const playerTy = Math.floor(
    (player.y + player.height / 2) / TILE_SIZE,
  );
  const deepEnough = playerTy >= entranceY + CURSE_DEPTH_OFFSET;
  const insideDungeon =
    Math.abs(playerTx - entranceX) <= CURSE_RANGE_TILES;

  if (!insideDungeon || !deepEnough) {
    return;
  }

  state.dungeonGuardianCooldown = CURSE_COOLDOWN;
  damagePlayer(state, CURSE_DAMAGE, 0, callbacks);
  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.5, 8);
  callbacks?.onStatusMessage?.(
    '古老的诅咒阻止你深入地牢！请先在夜晚找地牢入口的老人击败骷髅王！',
  );
}
