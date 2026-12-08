import { GRAVITY, MAX_FALL_SPEED, TILE_DEFS, TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  GameState,
  ItemId,
  KingSlimeState,
  SlimeRainState,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import type { BossCallbacks } from './BossSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';

const KING_SLIME_NAME = '史莱姆王';
const KING_SLIME_BASE_RADIUS = 46;
const KING_SLIME_HP = 360;
const KING_SLIME_DAMAGE = 20;
const HOP_SPEED_MIN = 150;
const HOP_SPEED_MAX = 220;
const HOP_JUMP_SPEED = 360;
const BIG_JUMP_SPEED_MIN = 200;
const BIG_JUMP_SPEED_MAX = 260;
const BIG_JUMP_JUMP_SPEED = 540;
const TELEPORT_OUT_TIME = 0.5;
const TELEPORT_IN_TIME = 0.45;
const TELEPORT_ALPHA_THRESHOLD = 0.7;
const SPLIT_THRESHOLD_STEP = 0.12;
const MAX_RAIN_SLIMES = 18;
const MAX_KING_SLIME_SPLITS = 12;
const RAIN_DURATION = 180;
const RAIN_SPAWN_INTERVAL = 1.6;
const RAIN_TARGET_KILLS = 15;
const RAIN_COOLDOWN = 360;
const NATURAL_RAIN_COOLDOWN = 180;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function isSolidTile(world: WorldData, tx: number, ty: number): boolean {
  return TILE_DEFS[getTile(world, tx, ty)].solid;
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

/** True when the slime's approximate body overlaps any solid tile. */
function overlapsSolidTerrain(
  world: WorldData,
  centerX: number,
  centerY: number,
  halfWidth: number,
  halfHeight: number,
): boolean {
  const minTx = Math.floor((centerX - halfWidth) / TILE_SIZE);
  const maxTx = Math.floor((centerX + halfWidth) / TILE_SIZE);
  const minTy = Math.floor((centerY - halfHeight) / TILE_SIZE);
  const maxTy = Math.floor((centerY + halfHeight) / TILE_SIZE);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (isSolidTile(world, tx, ty)) {
        return true;
      }
    }
  }
  return false;
}

/** Pushes a spawn point up until the slime body no longer overlaps terrain. */
function findFreeSpawnY(
  world: WorldData,
  centerX: number,
  centerY: number,
  halfWidth: number,
  halfHeight: number,
): number {
  let y = centerY;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    if (!overlapsSolidTerrain(world, centerX, y, halfWidth, halfHeight)) {
      return y;
    }
    y -= TILE_SIZE;
  }
  return Math.max(halfHeight, y);
}

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function countSlimes(state: GameState): number {
  let count = 0;
  for (const enemy of state.enemies) {
    if (enemy.kind === 'slime') {
      count += 1;
    }
  }
  return count;
}

function anyBossActive(state: GameState): boolean {
  return (
    state.boss.active ||
    (state.wormBoss?.active ?? false) ||
    (state.wallBoss?.active ?? false) ||
    (state.kingSlime?.active ?? false)
  );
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
    vx: randomRange(-60, 60),
    vy: randomRange(-120, -80),
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function spawnRainSlime(state: GameState, x: number, y: number): void {
  const slime: EnemyEntity = {
    id: state.nextEntityId,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 40,
    width: 16,
    height: 12,
    hp: 28,
    maxHp: 28,
    damage: 8,
    facing: playerCenterX(state) < x ? -1 : 1,
    onGround: false,
    aiTimer: randomRange(0.8, 1.6),
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(slime);
}

function spawnKingSlimeSplit(state: GameState): void {
  const king = state.kingSlime;
  if (!king) {
    return;
  }
  const angle = randomRange(0, Math.PI * 2);
  const distance = king.radius + 18;
  const x = king.x + Math.cos(angle) * distance - 8;
  const y = king.y + Math.sin(angle) * distance - 6;
  const slime: EnemyEntity = {
    id: state.nextEntityId,
    kind: 'slime',
    x,
    y,
    vx: Math.cos(angle) * 110,
    vy: -220,
    width: 16,
    height: 12,
    hp: 20,
    maxHp: 20,
    damage: 6,
    facing: playerCenterX(state) < x ? -1 : 1,
    onGround: false,
    aiTimer: randomRange(1.2, 2),
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(slime);
}

function idleDuration(king: KingSlimeState): number {
  const healthRatio = Math.max(0, king.hp / king.maxHp);
  return clamp(0.45 + 0.55 * healthRatio, 0.45, 1);
}

/** Integrates the King Slime's movement with a simple tile-aware AABB. */
function moveKingSlime(state: GameState, king: KingSlimeState, dt: number): void {
  const world = state.world;
  const halfWidth = Math.max(8, king.radius * 0.82);
  const halfHeight = Math.max(8, king.radius * 0.82);
  const worldWidth = world.width * TILE_SIZE;
  const worldHeight = world.height * TILE_SIZE;

  const previousX = king.x;
  king.x = clamp(king.x + king.vx * dt, halfWidth, worldWidth - halfWidth);
  if (overlapsSolidTerrain(world, king.x, king.y, halfWidth, halfHeight)) {
    king.x = previousX;
    king.vx = 0;
  }

  const previousY = king.y;
  king.y = clamp(king.y + king.vy * dt, halfHeight, worldHeight - halfHeight);
  king.onGround = false;

  if (!overlapsSolidTerrain(world, king.x, king.y, halfWidth, halfHeight)) {
    return;
  }

  if (king.vy > 0) {
    // Falling: place the jelly body on top of the topmost solid tile it hit.
    let landingTop = Number.POSITIVE_INFINITY;
    const minTx = Math.floor((king.x - halfWidth) / TILE_SIZE);
    const maxTx = Math.floor((king.x + halfWidth) / TILE_SIZE);
    const minTy = Math.floor((previousY + halfHeight) / TILE_SIZE);
    const maxTy = Math.floor((king.y + halfHeight) / TILE_SIZE);
    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (!isSolidTile(world, tx, ty)) {
          continue;
        }
        landingTop = Math.min(landingTop, ty * TILE_SIZE);
      }
    }
    if (Number.isFinite(landingTop)) {
      king.y = landingTop - halfHeight;
      king.onGround = true;
    }
  } else if (king.vy < 0) {
    // Rising: bump the underside and cancel the upward velocity.
    let ceilingBottom = Number.NEGATIVE_INFINITY;
    const minTx = Math.floor((king.x - halfWidth) / TILE_SIZE);
    const maxTx = Math.floor((king.x + halfWidth) / TILE_SIZE);
    const minTy = Math.floor((king.y - halfHeight) / TILE_SIZE);
    const maxTy = Math.floor((previousY - halfHeight) / TILE_SIZE);
    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (!isSolidTile(world, tx, ty)) {
          continue;
        }
        ceilingBottom = Math.max(ceilingBottom, (ty + 1) * TILE_SIZE);
      }
    }
    if (Number.isFinite(ceilingBottom)) {
      king.y = ceilingBottom + halfHeight;
    }
  }
  king.vy = 0;
  king.vx = 0;
}

export function createInitialKingSlime(): KingSlimeState {
  return {
    active: false,
    name: KING_SLIME_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    baseRadius: KING_SLIME_BASE_RADIUS,
    radius: KING_SLIME_BASE_RADIUS,
    hp: KING_SLIME_HP,
    maxHp: KING_SLIME_HP,
    damage: KING_SLIME_DAMAGE,
    onGround: false,
    aiState: 'idle',
    aiTimer: 0,
    hopCount: 0,
    teleportTargetX: 0,
    teleportTargetY: 0,
    teleportAlpha: 1,
    squashX: 1,
    squashY: 1,
    invulnTimer: 0,
    lastSpawnThreshold: 1.0,
    defeated: false,
    defeatedCount: 0,
  };
}

export function createInitialSlimeRain(): SlimeRainState {
  return {
    active: false,
    timer: 0,
    spawnTimer: 0,
    kills: 0,
    targetKills: RAIN_TARGET_KILLS,
    bossSummoned: false,
    cooldown: NATURAL_RAIN_COOLDOWN,
  };
}

export function startSlimeRain(
  state: GameState,
  callbacks?: BossCallbacks,
): boolean {
  if (!state.slimeRain) {
    state.slimeRain = createInitialSlimeRain();
  }
  const rain = state.slimeRain;
  if (rain.active) {
    return false;
  }

  rain.active = true;
  rain.timer = RAIN_DURATION;
  rain.spawnTimer = 1.2;
  rain.kills = 0;
  rain.targetKills = RAIN_TARGET_KILLS;
  rain.bossSummoned = false;
  callbacks?.onStatusMessage?.(
    '史莱姆正在从天而降！击败 15 只史莱姆将引出史莱姆王！',
  );
  return true;
}

export function summonKingSlime(
  state: GameState,
  callbacks?: BossCallbacks,
  consumeItem = true,
): boolean {
  const previous = state.kingSlime ?? createInitialKingSlime();
  if (previous.active) {
    callbacks?.onStatusMessage?.('史莱姆王已经在战场上了！');
    return false;
  }

  if (consumeItem !== false && !removeItem(state.player, 'slime_crown', 1)) {
    callbacks?.onStatusMessage?.('凝胶皇冠不足，无法召唤史莱姆王');
    return false;
  }

  const world = state.world;
  const player = state.player;
  const king = createInitialKingSlime();
  king.defeated = previous.defeated;
  king.defeatedCount = previous.defeatedCount;
  king.active = true;
  king.aiState = 'idle';
  king.aiTimer = 0.6;
  king.onGround = false;
  king.teleportAlpha = 1;

  const halfWidth = king.radius * 0.82;
  const halfHeight = king.radius * 0.82;
  const spawnX = clamp(
    player.x + player.facing * 120,
    halfWidth,
    world.width * TILE_SIZE - halfWidth,
  );
  const desiredY = player.y - 220;
  king.x = spawnX;
  king.y = findFreeSpawnY(world, spawnX, desiredY, halfWidth, halfHeight);
  king.teleportTargetX = king.x;
  king.teleportTargetY = king.y;

  state.kingSlime = king;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.6, 8);
  callbacks?.onStatusMessage?.('史莱姆王苏醒了！');
  callbacks?.onSpawnParticle?.(king.x, king.y, '#38bdf8', 36);
  return true;
}

export function damageKingSlime(
  state: GameState,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  const king = state.kingSlime;
  if (
    !king ||
    !king.active ||
    king.invulnTimer > 0 ||
    king.aiState === 'teleport_out'
  ) {
    return false;
  }

  const applied = Math.max(1, Math.round(damage));
  king.hp -= applied;
  king.invulnTimer = 0.14;

  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(king.x, king.y, '#38bdf8', 10);
  callbacks?.onFloatingText?.(
    king.x,
    king.y - king.radius - 6,
    `-${applied}`,
    '#bae6fd',
  );

  king.radius = Math.round(
    26 + (king.baseRadius - 26) * Math.max(0, king.hp / king.maxHp),
  );

  while (
    king.hp > 0 &&
    king.hp / king.maxHp <= king.lastSpawnThreshold - SPLIT_THRESHOLD_STEP
  ) {
    king.lastSpawnThreshold -= SPLIT_THRESHOLD_STEP;
    if (countSlimes(state) < MAX_KING_SLIME_SPLITS) {
      spawnKingSlimeSplit(state);
      callbacks?.onSpawnParticle?.(king.x, king.y, '#7dd3fc', 12);
    }
  }

  if (king.hp <= 0) {
    king.hp = 0;
    king.active = false;
    king.defeated = true;
    king.defeatedCount += 1;
    state.kingSlimeVictoryShown = true;

    const rain = state.slimeRain;
    if (rain?.active) {
      rain.active = false;
      rain.cooldown = RAIN_COOLDOWN;
    }

    spawnReward(state, king.x, king.y, 'slime_saddle', 1, callbacks);
    spawnReward(state, king.x + 24, king.y + 6, 'royal_gel', 1, callbacks);
    spawnReward(state, king.x - 24, king.y + 6, 'gel', 15, callbacks);
    spawnReward(state, king.x + 12, king.y + 18, 'healing_potion', 2, callbacks);
    state.player.coins = (state.player.coins ?? 0) + 120;

    callbacks?.onSpawnParticle?.(king.x, king.y, '#bae6fd', 40);
    callbacks?.onSpawnParticle?.(king.x, king.y, '#38bdf8', 30);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.7, 9);
    callbacks?.onStatusMessage?.(
      '恭喜！你击败了史莱姆王，获得了史莱姆鞍与皇家凝胶！',
    );
  }

  return true;
}

export function onSlimeKilledDuringRain(
  state: GameState,
  callbacks?: BossCallbacks,
): void {
  const rain = state.slimeRain;
  if (
    !rain?.active ||
    rain.bossSummoned ||
    (state.kingSlime?.active ?? false)
  ) {
    return;
  }

  rain.kills += 1;
  if (rain.kills >= rain.targetKills) {
    rain.bossSummoned = true;
    summonKingSlime(state, callbacks, false);
  }
}

export function updateSlimeRain(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  if (!state.slimeRain) {
    state.slimeRain = createInitialSlimeRain();
  }
  const rain = state.slimeRain;

  if (!rain.active) {
    if (state.time.dayTime < 0.55 && !anyBossActive(state)) {
      rain.cooldown -= dt;
      if (rain.cooldown <= 0) {
        if (Math.random() < 0.25) {
          startSlimeRain(state, callbacks);
        } else {
          rain.cooldown = NATURAL_RAIN_COOLDOWN;
        }
      }
    }
    return;
  }

  rain.timer -= dt;
  if (rain.timer <= 0 && !(state.kingSlime?.active ?? false)) {
    rain.active = false;
    rain.cooldown = RAIN_COOLDOWN;
    callbacks?.onStatusMessage?.('史莱姆不再从天而降了。');
    return;
  }

  if (!rain.bossSummoned && !(state.kingSlime?.active ?? false)) {
    rain.spawnTimer -= dt;
    while (
      rain.spawnTimer <= 0 &&
      state.enemies.length < MAX_RAIN_SLIMES
    ) {
      rain.spawnTimer += RAIN_SPAWN_INTERVAL;
      const player = state.player;
      const world = state.world;
      const spawnX = clamp(
        player.x + player.width / 2 + randomRange(-260, 260),
        16,
        world.width * TILE_SIZE - 16,
      );
      const spawnY = Math.max(16, player.y - 240);
      spawnRainSlime(state, spawnX, spawnY);
    }
    if (state.enemies.length >= MAX_RAIN_SLIMES && rain.spawnTimer <= 0) {
      rain.spawnTimer = RAIN_SPAWN_INTERVAL;
    }
  }
}

export function updateKingSlime(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const king = state.kingSlime;
  if (!king?.active) {
    return;
  }

  king.invulnTimer = Math.max(0, king.invulnTimer - dt);
  king.squashX += (1 - king.squashX) * Math.min(1, dt * 10);
  king.squashY += (1 - king.squashY) * Math.min(1, dt * 10);

  const player = state.player;
  if (player.dead) {
    king.active = false;
    king.teleportAlpha = 0;
    callbacks?.onStatusMessage?.('史莱姆王弹跳着离开了…');
    return;
  }

  switch (king.aiState) {
    case 'idle': {
      king.aiTimer -= dt;
      if (king.aiTimer > 0) {
        break;
      }

      const dx = playerCenterX(state) - king.x;
      const dy = playerCenterY(state) - king.y;
      if (Math.abs(dx) > 360 || Math.abs(dy) > 240) {
        king.aiState = 'teleport_out';
        king.aiTimer = TELEPORT_OUT_TIME;
        king.teleportAlpha = 1;
        king.vx = 0;
        king.vy = 0;
        break;
      }

      const direction: 1 | -1 = dx < 0 ? -1 : 1;
      if (king.hopCount >= 3) {
        king.aiState = 'big_jump';
        king.hopCount = 0;
        king.vx = direction * randomRange(BIG_JUMP_SPEED_MIN, BIG_JUMP_SPEED_MAX);
        king.vy = -BIG_JUMP_JUMP_SPEED;
      } else {
        king.aiState = 'hop';
        king.hopCount += 1;
        king.vx = direction * randomRange(HOP_SPEED_MIN, HOP_SPEED_MAX);
        king.vy = -HOP_JUMP_SPEED;
      }
      king.onGround = false;
      break;
    }
    case 'hop':
    case 'big_jump': {
      if (king.onGround && king.vy >= 0) {
        const direction: 1 | -1 = playerCenterX(state) < king.x ? -1 : 1;
        if (king.aiState === 'big_jump') {
          king.vx =
            direction * randomRange(BIG_JUMP_SPEED_MIN, BIG_JUMP_SPEED_MAX);
          king.vy = -BIG_JUMP_JUMP_SPEED;
        } else {
          king.vx = direction * randomRange(HOP_SPEED_MIN, HOP_SPEED_MAX);
          king.vy = -HOP_JUMP_SPEED;
        }
        king.onGround = false;
      }

      king.vy = Math.min(
        MAX_FALL_SPEED * 1.6,
        king.vy + GRAVITY * dt,
      );
      const wasBigJump = king.aiState === 'big_jump';
      moveKingSlime(state, king, dt);
      if (king.onGround) {
        king.squashX = 1.25;
        king.squashY = 0.78;
        if (wasBigJump) {
          callbacks?.onScreenShake?.(0.25, 4);
          callbacks?.onSpawnParticle?.(king.x, king.y + king.radius, '#7dd3fc', 16);
          callbacks?.onSpawnParticle?.(king.x, king.y + king.radius, '#e0f2fe', 8);
        }
        king.aiState = 'idle';
        king.aiTimer = idleDuration(king);
        king.vx = 0;
      }
      break;
    }
    case 'teleport_out': {
      king.aiTimer -= dt;
      king.teleportAlpha = clamp(king.aiTimer / TELEPORT_OUT_TIME, 0, 1);
      if (king.aiTimer <= 0) {
        const direction = player.facing;
        const world = state.world;
        const halfWidth = king.radius * 0.82;
        const halfHeight = king.radius * 0.82;
        const targetX = clamp(
          player.x + direction * 80,
          halfWidth,
          world.width * TILE_SIZE - halfWidth,
        );
        const targetY = player.y - 120;
        king.teleportTargetX = targetX;
        king.teleportTargetY = findFreeSpawnY(
          world,
          targetX,
          targetY,
          halfWidth,
          halfHeight,
        );
        king.x = king.teleportTargetX;
        king.y = king.teleportTargetY;
        king.vx = 0;
        king.vy = 0;
        king.onGround = false;
        king.aiState = 'teleport_in';
        king.aiTimer = TELEPORT_IN_TIME;
        king.teleportAlpha = 0;
      }
      break;
    }
    case 'teleport_in': {
      king.aiTimer -= dt;
      king.teleportAlpha = clamp(1 - king.aiTimer / TELEPORT_IN_TIME, 0, 1);
      if (king.aiTimer <= 0) {
        king.teleportAlpha = 1;
        king.aiState = 'idle';
        king.aiTimer = idleDuration(king);
        king.hopCount = 0;
      }
      break;
    }
  }

  if (king.teleportAlpha > TELEPORT_ALPHA_THRESHOLD && !player.dead) {
    const stomping =
      player.mountedSlime === true &&
      player.vy > 40 &&
      player.y + player.height <= king.y + 4;
    if (
      !stomping &&
      circleIntersectsRect(
        king.x,
        king.y,
        king.radius,
        player.x,
        player.y,
        player.width,
        player.height,
      )
    ) {
      const knockbackX = playerCenterX(state) < king.x ? -260 : 260;
      damagePlayer(state, king.damage, knockbackX, callbacks);
    }
  }
}
