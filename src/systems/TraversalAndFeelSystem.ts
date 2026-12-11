import {
  ITEMS,
  PLAYER_JUMP_SPEED,
  PLAYER_REACH_TILES,
  TILE_DEFS,
  TILE_SIZE,
} from '../constants';
import { TileType } from '../types';
import type {
  EnemyEntity,
  GameState,
  ItemId,
  PlayerState,
  WorldData,
} from '../types';
import { getTile, inBounds, setTile } from '../world/WorldGen';
import { hasAccessory } from './InventorySystem';
import {
  BUFF_DURATION_SECONDS,
  ensurePlayerBuffs,
  hasFallDamageImmunity,
} from './BuffAndExpertSystem';
import type { CombatCallbacks } from './CombatSystem';

// Convenience re-export so traversal callers can share the exact same fall
// immunity rule (horseshoe / wings / UFO) without importing two systems.
export { hasFallDamageImmunity };

/* -------------------------------------------------------------------------- */
/* Rope traversal                                                             */
/* -------------------------------------------------------------------------- */

function playerCenter(player: PlayerState): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function isRope(world: WorldData, tx: number, ty: number): boolean {
  return inBounds(world, tx, ty) && getTile(world, tx, ty) === TileType.Rope;
}

/**
 * True when any rope tile overlaps the player's AABB. Rope is intentionally
 * non-solid, so a small 1px expansion catches the moment the player grabs it.
 */
export function isPlayerTouchingRope(
  world: WorldData,
  player: PlayerState,
): boolean {
  const minTx = Math.floor((player.x - 1) / TILE_SIZE);
  const maxTx = Math.floor((player.x + player.width + 1) / TILE_SIZE);
  const minTy = Math.floor((player.y - 1) / TILE_SIZE);
  const maxTy = Math.floor((player.y + player.height + 1) / TILE_SIZE);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (isRope(world, tx, ty)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Extends a rope column. Clicking an existing rope finds the first air cell
 * below it (up to `maxDropTiles`) and places a rope there; clicking air places
 * a rope only when the cell touches solid ground, a platform, another rope, or
 * a background wall.
 */
export function tryPlaceRopeExtendDown(
  world: WorldData,
  tx: number,
  ty: number,
  maxDropTiles = 32,
): { tx: number; ty: number } | null {
  if (!inBounds(world, tx, ty)) {
    return null;
  }
  const existing = getTile(world, tx, ty);
  if (existing === TileType.Rope) {
    const limit = Math.max(1, Math.floor(maxDropTiles));
    for (let offset = 1; offset <= limit; offset += 1) {
      const targetTy = ty + offset;
      if (!inBounds(world, tx, targetTy)) {
        return null;
      }
      const target = getTile(world, tx, targetTy);
      if (target === TileType.Rope) {
        continue;
      }
      if (target === TileType.Air) {
        setTile(world, tx, targetTy, TileType.Rope);
        return { tx, ty: targetTy };
      }
      return null;
    }
    return null;
  }

  if (existing !== TileType.Air) {
    return null;
  }

  const wallHere =
    world.walls !== undefined && world.walls[ty * world.width + tx] !== 0;
  const supportOffsets: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  let supported = wallHere;
  for (const [dx, dy] of supportOffsets) {
    if (supported) {
      break;
    }
    const nx = tx + dx;
    const ny = ty + dy;
    if (!inBounds(world, nx, ny)) {
      continue;
    }
    const tile = getTile(world, nx, ny);
    const def = TILE_DEFS[tile];
    const hasWall =
      world.walls !== undefined && world.walls[ny * world.width + nx] !== 0;
    supported =
      tile === TileType.Rope ||
      def.solid ||
      def.platform ||
      hasWall;
  }
  if (!supported) {
    return null;
  }
  setTile(world, tx, ty, TileType.Rope);
  return { tx, ty };
}

/**
 * Claims the player's vertical movement while a rope overlaps them. W/S climb
 * at 180 px/s, X snaps to the nearest rope column, and Space detaches with a
 * clean jump. Returns whether rope climbing handled this frame.
 */
export function updateRopeClimbing(
  state: GameState,
  dt: number,
  input: {
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    jumpPressed: boolean;
  },
): boolean {
  const player = state.player;
  // Jumping off while still flagged as on the rope must win over the touch
  // check: climbing past the topmost rope tile leaves the AABB just clear of
  // every rope, and Space pressed on that exact frame should still give a
  // clean kick-off instead of being swallowed by the detach branch below.
  if (
    player.onRope === true &&
    input.jumpPressed &&
    !player.dead &&
    player.inMinecart !== true
  ) {
    player.onRope = false;
    player.onGround = false;
    player.vy = -PLAYER_JUMP_SPEED;
    player.doubleJumpAvailable = true;
    player.fallStartY = player.y;
    return false;
  }

  if (
    player.dead ||
    player.inMinecart === true ||
    !isPlayerTouchingRope(state.world, player)
  ) {
    player.onRope = false;
    return false;
  }

  if (input.jumpPressed) {
    player.onRope = false;
    player.onGround = false;
    player.vy = -PLAYER_JUMP_SPEED;
    player.doubleJumpAvailable = true;
    player.fallStartY = player.y;
    return false;
  }

  const center = playerCenter(player);
  const centerTx = Math.floor(center.x / TILE_SIZE);
  const minTy = Math.floor(player.y / TILE_SIZE);
  const maxTy = Math.floor((player.y + player.height) / TILE_SIZE);
  let anchorX: number | null = null;
  let anchorDistance = Number.POSITIVE_INFINITY;
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (const tx of [centerTx - 1, centerTx, centerTx + 1]) {
      if (!isRope(state.world, tx, ty)) {
        continue;
      }
      const ropeCenterX = tx * TILE_SIZE + TILE_SIZE / 2;
      const distance = Math.abs(ropeCenterX - center.x);
      if (distance < anchorDistance) {
        anchorDistance = distance;
        anchorX = ropeCenterX;
      }
    }
  }
  if (anchorX !== null) {
    player.x = anchorX - player.width / 2;
  }

  player.onRope = true;
  player.onGround = false;
  player.doubleJumpAvailable = true;
  let vertical = 0;
  if (input.up && !input.down) {
    vertical = -180;
  } else if (input.down && !input.up) {
    vertical = 180;
  }
  player.vy = vertical;
  player.vx = 0;
  player.y += vertical * dt;
  player.fallStartY = player.y;
  player.animTimer += dt * (vertical === 0 ? 0.25 : 1);
  if (input.left) {
    player.facing = -1;
  } else if (input.right) {
    player.facing = 1;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* Minecarts & abandoned rails                                                */
/* -------------------------------------------------------------------------- */

export const MINECART_MAX_SPEED = 640;
const MINECART_ACCELERATION = 760;
const MINECART_DRAG = 26;
const MINECART_DAMAGE = 35;
const MINECART_HIT_INTERVAL = 0.25;
const minecartHitTimers = new WeakMap<PlayerState, number>();

export interface TrackNeighborInfo {
  leftSame: boolean;
  leftUp: boolean;
  leftDown: boolean;
  rightSame: boolean;
  rightUp: boolean;
  rightDown: boolean;
  isEndLeft: boolean;
  isEndRight: boolean;
}

function isTrack(world: WorldData, tx: number, ty: number): boolean {
  return inBounds(world, tx, ty) && getTile(world, tx, ty) === TileType.MinecartTrack;
}

export function getTrackNeighborInfo(
  world: WorldData,
  tx: number,
  ty: number,
): TrackNeighborInfo {
  const leftSame = isTrack(world, tx - 1, ty);
  const leftUp = isTrack(world, tx - 1, ty - 1);
  const leftDown = isTrack(world, tx - 1, ty + 1);
  const rightSame = isTrack(world, tx + 1, ty);
  const rightUp = isTrack(world, tx + 1, ty - 1);
  const rightDown = isTrack(world, tx + 1, ty + 1);
  return {
    leftSame,
    leftUp,
    leftDown,
    rightSame,
    rightUp,
    rightDown,
    isEndLeft: !leftSame && !leftUp && !leftDown,
    isEndRight: !rightSame && !rightUp && !rightDown,
  };
}

export function findNearbyTrackTile(
  world: WorldData,
  player: PlayerState,
): { tx: number; ty: number } | null {
  // Measure from the feet, not the body centre. A body-centred scan makes the
  // diagonal rail above (12, 19) look closer than the rail (11, 20) the player
  // is actually standing on, because the chest sits above the feet.
  const anchorX = player.x + player.width * 0.5;
  const anchorY = player.y + player.height - 4;
  const anchorTx = Math.floor(anchorX / TILE_SIZE);
  const anchorTy = Math.floor(anchorY / TILE_SIZE);
  let best: { tx: number; ty: number } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const tx = anchorTx + dx;
      const ty = anchorTy + dy;
      if (!isTrack(world, tx, ty)) {
        continue;
      }
      const trackX = tx * TILE_SIZE + TILE_SIZE / 2;
      const trackY = ty * TILE_SIZE + TILE_SIZE / 2;
      const distance = Math.hypot(trackX - anchorX, trackY - anchorY);
      // Prefer the rail in the player's own column and the row at/under the
      // feet, so a diagonal neighbour can never shadow the rail underfoot.
      const onFootColumn = tx === anchorTx;
      const onFootRow = ty === anchorTy || ty === anchorTy + 1;
      const priority =
        onFootColumn && onFootRow ? 0 : onFootColumn || onFootRow ? 1 : 2;
      const score = priority * 1000 + distance;
      if (score < bestScore) {
        bestScore = score;
        best = { tx, ty };
      }
    }
  }
  return best;
}

/**
 * R while near a rail mounts the cart; R again dismounts. Mounting always
 * clears slime/UFO mounts and releases the rope so the cart owns movement.
 */
export function tryMountMinecart(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.inMinecart === true) {
    player.inMinecart = false;
    player.minecartSpeed = 0;
    player.onRope = false;
    player.vy = 0;
    player.vx = 0;
    callbacks?.onStatusMessage?.('已离开矿车');
    return true;
  }

  const track = findNearbyTrackTile(state.world, player);
  if (!track) {
    return false;
  }
  player.inMinecart = true;
  player.mountedSlime = false;
  player.mountedUfo = false;
  player.onRope = false;
  player.minecartSpeed = 0;
  player.y = track.ty * TILE_SIZE - player.height;
  player.vy = 0;
  player.vx = 0;
  player.onGround = true;
  player.fallStartY = player.y;
  const centerX = track.tx * TILE_SIZE + TILE_SIZE / 2;
  const centerY = track.ty * TILE_SIZE;
  callbacks?.onSpawnParticle?.(centerX, centerY, '#cbd5e1', 10);
  callbacks?.onFloatingText?.(centerX, centerY - 10, '矿车出发！', '#fbbf24');
  callbacks?.onStatusMessage?.('已乘上矿车：A/D 加速，Space 飞跃跳车');
  return true;
}

function minecartHitEnemies(
  state: GameState,
  dt: number,
  speed: number,
  callbacks?: CombatCallbacks,
): void {
  if (Math.abs(speed) < 220) {
    return;
  }
  const player = state.player;
  let cooldown = minecartHitTimers.get(player) ?? 0;
  cooldown = Math.max(0, cooldown - dt);
  const direction: 1 | -1 = speed >= 0 ? 1 : -1;
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    if (
      player.x >= enemy.x + enemy.width ||
      player.x + player.width <= enemy.x ||
      player.y >= enemy.y + enemy.height ||
      player.y + player.height <= enemy.y
    ) {
      continue;
    }
    if (cooldown > 0) {
      break;
    }
    const applied = MINECART_DAMAGE;
    enemy.hp = Math.max(0, enemy.hp - applied);
    enemy.invulnTimer = Math.max(enemy.invulnTimer, MINECART_HIT_INTERVAL);
    enemy.hitFlashTimer = 0.12;
    enemy.vx = direction * 280;
    enemy.vy = -130;
    cooldown = MINECART_HIT_INTERVAL;
    const centerX = enemy.x + enemy.width / 2;
    const centerY = enemy.y + enemy.height / 2;
    callbacks?.onHit?.();
    callbacks?.onSpawnParticle?.(centerX, centerY, '#fbbf24', 12);
    callbacks?.onSpawnParticle?.(centerX, centerY, '#f97316', 6);
    callbacks?.onFloatingText?.(centerX, centerY - 10, `-${applied}`, '#f87171');
    callbacks?.onScreenShake?.(0.14, 2.5);
    break;
  }
  minecartHitTimers.set(player, cooldown);
}

/**
 * Updates the minecart along neighbouring flat rails or ±1-tile slopes. Space
 * launches the player out at 85% cart speed, while a broken rail end bounces or
 * parks the cart. High-speed carts smash normal enemies for 35 damage.
 */
export function updateMinecartPhysics(
  state: GameState,
  dt: number,
  input: { left: boolean; right: boolean; jumpPressed: boolean },
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.inMinecart !== true) {
    return false;
  }

  let speed = player.minecartSpeed ?? 0;
  if (input.jumpPressed) {
    player.inMinecart = false;
    player.vx = speed * 0.85;
    player.vy = -PLAYER_JUMP_SPEED;
    player.onGround = false;
    player.minecartSpeed = 0;
    player.fallStartY = player.y;
    callbacks?.onSpawnParticle?.(
      player.x + player.width / 2,
      player.y + player.height,
      '#fbbf24',
      10,
    );
    callbacks?.onStatusMessage?.('矿车飞跃跳车！');
    return false;
  }

  if (input.left && !input.right) {
    speed = Math.max(-MINECART_MAX_SPEED, speed - MINECART_ACCELERATION * dt);
  } else if (input.right && !input.left) {
    speed = Math.min(MINECART_MAX_SPEED, speed + MINECART_ACCELERATION * dt);
  } else if (speed !== 0) {
    const drag = MINECART_DRAG * dt;
    speed = Math.abs(speed) <= drag ? 0 : speed - Math.sign(speed) * drag;
  }

  const centerX = player.x + player.width / 2;
  const centerTx = Math.floor(centerX / TILE_SIZE);
  const footTy = Math.floor((player.y + player.height + 1) / TILE_SIZE);
  let current: { tx: number; ty: number } | null = null;
  for (let tx = centerTx - 1; tx <= centerTx + 1 && !current; tx += 1) {
    for (const ty of [footTy, footTy - 1, footTy + 1]) {
      if (isTrack(state.world, tx, ty)) {
        current = { tx, ty };
        break;
      }
    }
  }

  if (!current) {
    player.minecartSpeed = 0;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    return true;
  }

  const distance = speed * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(distance) / (TILE_SIZE * 0.45)));
  const stepDistance = distance / steps;
  let moved = 0;
  let activeTrack = current;
  for (let step = 0; step < steps; step += 1) {
    const proposedCenterX = player.x + player.width / 2 + stepDistance;
    const proposedTx = Math.floor(proposedCenterX / TILE_SIZE);
    let nextTy: number | null = null;
    for (const candidateTy of [
      activeTrack.ty,
      activeTrack.ty - 1,
      activeTrack.ty + 1,
    ]) {
      if (isTrack(state.world, proposedTx, candidateTy)) {
        nextTy = candidateTy;
        break;
      }
    }
    if (nextTy === null) {
      const info = getTrackNeighborInfo(
        state.world,
        activeTrack.tx,
        activeTrack.ty,
      );
      const atEnd = speed >= 0 ? info.isEndRight : info.isEndLeft;
      if (!atEnd) {
        // Keep the cart pressed against the last valid rail instead of
        // tunnelling through a corner.
        speed *= 0.5;
      }
      if (Math.abs(speed) < 90) {
        speed = 0;
      } else {
        speed = -speed * 0.35;
      }
      break;
    }
    player.x += stepDistance;
    activeTrack = { tx: proposedTx, ty: nextTy };
    moved += stepDistance;
    if (speed === 0) {
      break;
    }
  }

  player.y = activeTrack.ty * TILE_SIZE - player.height;
  player.vy = 0;
  player.vx = speed;
  player.minecartSpeed = speed;
  player.onGround = true;
  player.fallStartY = player.y;
  if (moved === 0 && speed !== 0) {
    player.vx = 0;
    player.minecartSpeed = 0;
  }
  minecartHitEnemies(state, dt, player.minecartSpeed ?? 0, callbacks);
  return true;
}

/* -------------------------------------------------------------------------- */
/* Fall damage                                                                */
/* -------------------------------------------------------------------------- */

export const FALL_DAMAGE_SAFE_TILES = 25;
export const FALL_DAMAGE_PER_TILE = 10;

export function computeFallDamage(tilesFallen: number): number {
  if (!Number.isFinite(tilesFallen) || tilesFallen <= FALL_DAMAGE_SAFE_TILES) {
    return 0;
  }
  return Math.floor((tilesFallen - FALL_DAMAGE_SAFE_TILES) * FALL_DAMAGE_PER_TILE);
}

export function resetFallStart(player: PlayerState): void {
  player.fallStartY = player.y;
}

function fallDamageImmunityLabel(player: PlayerState): string {
  if (hasAccessory(player, 'lucky_horseshoe')) {
    return '马掌护体';
  }
  if (hasAccessory(player, 'solar_wings')) {
    return '日耀翼缓降';
  }
  if (hasAccessory(player, 'angel_wings')) {
    return '天使翼缓降';
  }
  if (hasAccessory(player, 'fishron_wings')) {
    return '鱼龙翼缓降';
  }
  if (player.mountedUfo === true) {
    return '飞碟缓冲';
  }
  return '安全落地';
}

/**
 * Tracks the fall apex and resolves landing damage. Water, cobwebs, ropes,
 * minecarts, grapples, gliding and wings/horseshoe/UFO all prevent damage;
 * upward movement refreshes the apex so jumps never count as falls.
 */
export function updatePlayerFallDamage(
  state: GameState,
  wasOnGround: boolean,
  inWater: boolean,
  inCobweb: boolean,
  callbacks?: CombatCallbacks,
  inHoney = false,
): number {
  const player = state.player;
  if (player.dead) {
    return 0;
  }
  if (player.inMinecart === true || player.onRope === true) {
    player.fallStartY = player.y;
    return 0;
  }

  if (!wasOnGround && player.onGround) {
    const fallStart = player.fallStartY ?? player.y;
    const tilesFallen = Math.max(0, (player.y - fallStart) / TILE_SIZE);
    resetFallStart(player);
    if (tilesFallen <= FALL_DAMAGE_SAFE_TILES) {
      return 0;
    }

    const immune =
      inWater ||
      inCobweb ||
      inHoney ||
      hasFallDamageImmunity(player) ||
      player.isGliding === true;
    if (immune) {
      const centerX = player.x + player.width / 2;
      const label = inHoney
        ? '蜂蜜缓冲'
        : inWater
          ? '安全入水'
          : inCobweb
            ? '蛛网缓冲'
            : fallDamageImmunityLabel(player);
      callbacks?.onFloatingText?.(centerX, player.y - 8, label, '#7dd3fc');
      callbacks?.onSpawnParticle?.(centerX, player.y + player.height - 2, '#bae6fd', 8);
      return 0;
    }

    const damage = computeFallDamage(tilesFallen);
    if (damage <= 0) {
      return 0;
    }
    player.hp = Math.max(0, player.hp - damage);
    const centerX = player.x + player.width / 2;
    const feetY = player.y + player.height - 1;
    callbacks?.onHurt?.();
    callbacks?.onSpawnParticle?.(centerX, feetY, '#a16207', 14);
    callbacks?.onSpawnParticle?.(centerX, feetY, '#d6d3d1', 8);
    callbacks?.onFloatingText?.(centerX, player.y - 8, `-${damage} 摔落`, '#f87171');
    callbacks?.onScreenShake?.(0.22, Math.min(6, 2 + damage / 30));
    if (player.hp <= 0) {
      player.hp = 0;
      player.dead = true;
      player.respawnTimer = 3;
      player.mountedSlime = false;
      player.mountedUfo = false;
      callbacks?.onStatusMessage?.('你因坠落伤害倒下了……3 秒后复活');
    }
    return damage;
  }

  if (!player.onGround) {
    const safeInAir =
      inWater ||
      inCobweb ||
      inHoney ||
      state.grapple?.active === true ||
      player.isGliding === true ||
      player.vy < 0;
    if (safeInAir || player.fallStartY === undefined) {
      player.fallStartY = player.y;
    }
    return 0;
  }

  resetFallStart(player);
  return 0;
}

/* -------------------------------------------------------------------------- */
/* Shield of Cthulhu dash                                                     */
/* -------------------------------------------------------------------------- */

export const DASH_DOUBLE_TAP_WINDOW = 0.26;
export const DASH_SPEED = 560;
export const DASH_DURATION = 0.18;
export const DASH_COOLDOWN = 0.65;
const DASH_DAMAGE = 30;

function circlesOverlapRects(
  player: PlayerState,
  enemy: EnemyEntity,
): boolean {
  return !(
    player.x >= enemy.x + enemy.width ||
    player.x + player.width <= enemy.x ||
    player.y >= enemy.y + enemy.height ||
    player.y + player.height <= enemy.y
  );
}

/**
 * Handles double-tap A/D while Shield of Cthulhu is equipped. During the dash
 * the player moves at 560 px/s; a hit deals 30 damage, knocks the target away,
 * bounces the player back at 220 px/s and ends the dash with brief i-frames.
 */
export function updatePlayerDash(
  state: GameState,
  dt: number,
  input: { leftPressed: boolean; rightPressed: boolean },
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  player.dashTimer = Math.max(0, (player.dashTimer ?? 0) - dt);
  player.dashCooldown = Math.max(0, (player.dashCooldown ?? 0) - dt);
  player.lastTapTimer = Math.max(0, (player.lastTapTimer ?? 0) - dt);

  const pressedDir: 1 | -1 | null = input.leftPressed
    ? -1
    : input.rightPressed
      ? 1
      : null;
  if (
    pressedDir !== null &&
    player.dashCooldown <= 0 &&
    player.dashTimer <= 0 &&
    hasAccessory(player, 'shield_of_cthulhu')
  ) {
    const isDoubleTap =
      player.lastTapDir === pressedDir && (player.lastTapTimer ?? 0) > 0;
    if (isDoubleTap) {
      player.dashTimer = DASH_DURATION;
      player.dashCooldown = DASH_COOLDOWN;
      player.dashDir = pressedDir;
      player.lastTapTimer = 0;
      player.facing = pressedDir;
      player.vx = pressedDir * DASH_SPEED;
      const center = playerCenter(player);
      callbacks?.onSpawnParticle?.(center.x, center.y, '#22d3ee', 16);
      callbacks?.onSpawnParticle?.(center.x, center.y, '#a5f3fc', 8);
      callbacks?.onStatusMessage?.('克苏鲁护盾冲刺！');
    } else {
      player.lastTapDir = pressedDir;
      player.lastTapTimer = DASH_DOUBLE_TAP_WINDOW;
    }
  }

  if (player.dashTimer <= 0) {
    return false;
  }

  const direction: 1 | -1 = player.dashDir ?? player.facing;
  player.vx = direction * DASH_SPEED;
  player.facing = direction;
  const center = playerCenter(player);
  if (Math.random() < 0.55) {
    callbacks?.onSpawnParticle?.(center.x, center.y, '#67e8f9', 2);
  }

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || !circlesOverlapRects(player, enemy)) {
      continue;
    }
    enemy.hp = Math.max(0, enemy.hp - DASH_DAMAGE);
    enemy.invulnTimer = Math.max(enemy.invulnTimer, 0.3);
    enemy.hitFlashTimer = 0.12;
    enemy.vx = direction * 360;
    enemy.vy = -150;
    player.vx = -direction * 220;
    player.dashTimer = 0;
    player.invulnTimer = Math.max(player.invulnTimer, 0.3);
    const enemyX = enemy.x + enemy.width / 2;
    const enemyY = enemy.y + enemy.height / 2;
    callbacks?.onHit?.();
    callbacks?.onSpawnParticle?.(enemyX, enemyY, '#22d3ee', 14);
    callbacks?.onSpawnParticle?.(enemyX, enemyY, '#f8fafc', 6);
    callbacks?.onFloatingText?.(enemyX, enemyY - 10, `-${DASH_DAMAGE}`, '#67e8f9');
    callbacks?.onScreenShake?.(0.16, 3);
    break;
  }
  return player.dashTimer > 0;
}

/* -------------------------------------------------------------------------- */
/* Quick potions                                                              */
/* -------------------------------------------------------------------------- */

const HEAL_PRIORITIES: ReadonlyArray<readonly [ItemId, number]> = [
  ['healing_potion', 55],
  ['glowing_mushroom', 35],
  ['mushroom', 20],
];

function consumeOneAt(player: PlayerState, slotIndex: number): void {
  const slot = player.inventory[slotIndex];
  if (!slot) {
    return;
  }
  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }
}

function findFirstItemSlot(player: PlayerState, itemId: ItemId): number {
  for (let index = 0; index < player.inventory.length; index += 1) {
    const slot = player.inventory[index];
    if (slot && slot.count > 0 && slot.itemId === itemId) {
      return index;
    }
  }
  return -1;
}

/** H: drinks the strongest owned healing consumable in one keypress. */
export function quickHeal(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || player.hp >= player.maxHp) {
    return false;
  }
  for (const [itemId] of HEAL_PRIORITIES) {
    const slotIndex = findFirstItemSlot(player, itemId);
    if (slotIndex < 0) {
      continue;
    }
    const healAmount = ITEMS[itemId].healAmount ?? 0;
    const healed = Math.min(healAmount, player.maxHp - player.hp);
    if (healed <= 0) {
      return false;
    }
    player.hp += healed;
    consumeOneAt(player, slotIndex);
    const centerX = player.x + player.width / 2;
    callbacks?.onSpawnParticle?.(centerX, player.y + player.height / 2, '#4ade80', 14);
    callbacks?.onFloatingText?.(centerX, player.y - 8, `+${healed} HP`, '#4ade80');
    callbacks?.onStatusMessage?.(`快速饮用 ${ITEMS[itemId].name}：恢复 ${healed} 生命`);
    return true;
  }
  return false;
}

/** J: drinks a mana potion for 100 MP (default cap 200). */
export function quickMana(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead) {
    return false;
  }
  const maxMana = player.maxMana ?? 200;
  const mana = player.mana ?? maxMana;
  if (mana >= maxMana) {
    return false;
  }
  const slotIndex = findFirstItemSlot(player, 'mana_potion');
  if (slotIndex < 0) {
    return false;
  }
  const restored = Math.min(ITEMS.mana_potion.manaAmount ?? 100, maxMana - mana);
  if (restored <= 0) {
    return false;
  }
  player.mana = mana + restored;
  consumeOneAt(player, slotIndex);
  const centerX = player.x + player.width / 2;
  callbacks?.onSpawnParticle?.(centerX, player.y + player.height / 2, '#38bdf8', 14);
  callbacks?.onFloatingText?.(centerX, player.y - 8, `+${restored} MP`, '#60a5fa');
  callbacks?.onStatusMessage?.(`快速饮用魔力药水：恢复 ${restored} 魔力`);
  return true;
}

interface QuickBuffPotionDef {
  itemId: ItemId;
  timer: () => number;
  apply: () => void;
  color: string;
}

/** B: drinks one of every inactive/nearly-expired buff potion in the bag. */
export function quickBuff(
  state: GameState,
  callbacks?: CombatCallbacks,
): number {
  const player = state.player;
  if (player.dead) {
    return 0;
  }
  const buffs = ensurePlayerBuffs(player);
  const defs: QuickBuffPotionDef[] = [
    {
      itemId: 'ironskin_potion',
      timer: () => buffs.ironskinTimer,
      apply: () => {
        buffs.ironskinTimer = BUFF_DURATION_SECONDS;
      },
      color: '#eab308',
    },
    {
      itemId: 'swiftness_potion',
      timer: () => buffs.swiftnessTimer,
      apply: () => {
        buffs.swiftnessTimer = BUFF_DURATION_SECONDS;
      },
      color: '#4ade80',
    },
    {
      itemId: 'regen_potion',
      timer: () => buffs.regenTimer,
      apply: () => {
        buffs.regenTimer = BUFF_DURATION_SECONDS;
      },
      color: '#f43f5e',
    },
    {
      itemId: 'spelunker_potion',
      timer: () => player.spelunkerTimer ?? 0,
      apply: () => {
        player.spelunkerTimer = 45;
      },
      color: '#fde047',
    },
  ];

  let consumedKinds = 0;
  const centerX = player.x + player.width / 2;
  for (const def of defs) {
    if (def.timer() >= 15) {
      continue;
    }
    const slotIndex = findFirstItemSlot(player, def.itemId);
    if (slotIndex < 0) {
      continue;
    }
    consumeOneAt(player, slotIndex);
    def.apply();
    consumedKinds += 1;
    callbacks?.onSpawnParticle?.(centerX, player.y + player.height / 2, def.color, 10);
    callbacks?.onFloatingText?.(
      centerX,
      player.y - 10 - consumedKinds * 8,
      `+${ITEMS[def.itemId].name}`,
      def.color,
    );
  }
  if (consumedKinds > 0) {
    callbacks?.onStatusMessage?.(`一键饮用 ${consumedKinds} 种增益药水！`);
  }
  return consumedKinds;
}

/* -------------------------------------------------------------------------- */
/* Shift smart tool                                                           */
/* -------------------------------------------------------------------------- */

export interface ShiftAutoToolResult {
  slotIndex: number;
  kind: 'pickaxe' | 'axe' | 'torch';
}

function distanceToTileCenter(
  player: PlayerState,
  tx: number,
  ty: number,
): number {
  const center = playerCenter(player);
  return Math.hypot(
    tx * TILE_SIZE + TILE_SIZE / 2 - center.x,
    ty * TILE_SIZE + TILE_SIZE / 2 - center.y,
  );
}

function bestPickaxeSlot(player: PlayerState): number {
  let bestSlot = -1;
  let bestPower = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < player.inventory.length; index += 1) {
    const slot = player.inventory[index];
    if (!slot || slot.count <= 0) {
      continue;
    }
    const item = ITEMS[slot.itemId];
    // Gold Pickaxe is classified as a generic tool in the legacy item table,
    // so accept it explicitly alongside every pickaxe-category mining tool.
    if (item.category !== 'pickaxe' && slot.itemId !== 'gold_pickaxe') {
      continue;
    }
    const power = item.miningPower ?? 0;
    if (power > bestPower) {
      bestPower = power;
      bestSlot = index;
    }
  }
  return bestSlot;
}

/**
 * Scans the entire 36-slot inventory (not just the hotbar) and picks the tool
 * the held Shift key should temporarily use at the cursor.
 */
export function resolveShiftAutoTool(
  state: GameState,
  mouseWorldX: number,
  mouseWorldY: number,
): ShiftAutoToolResult | null {
  const player = state.player;
  const tx = Math.floor(mouseWorldX / TILE_SIZE);
  const ty = Math.floor(mouseWorldY / TILE_SIZE);
  if (!inBounds(state.world, tx, ty)) {
    return null;
  }
  if (
    distanceToTileCenter(player, tx, ty) >
    PLAYER_REACH_TILES * TILE_SIZE
  ) {
    return null;
  }

  const tile = getTile(state.world, tx, ty);
  if (tile === TileType.TreeTrunk || tile === TileType.PalmTrunk) {
    const slotIndex = bestPickaxeSlot(player);
    return slotIndex >= 0 ? { slotIndex, kind: 'axe' } : null;
  }

  if (TILE_DEFS[tile].solid) {
    const slotIndex = bestPickaxeSlot(player);
    return slotIndex >= 0 ? { slotIndex, kind: 'pickaxe' } : null;
  }

  const torchSlot = findFirstItemSlot(player, 'torch');
  return torchSlot >= 0 ? { slotIndex: torchSlot, kind: 'torch' } : null;
}
