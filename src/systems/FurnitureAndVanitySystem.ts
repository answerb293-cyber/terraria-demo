import { ITEMS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState, ItemId, PlayerState } from '../types';
import { getTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';

/**
 * v2.18.0 interactive furniture & vanity transmog.
 *
 * Pure game logic: no DOM, no canvas, no audio. Random values only drive
 * cosmetic particle/floating-text variation, so every state change (spawn
 * point, sleeping flags, regeneration, time scale) stays deterministic.
 */

/** Day/night time flows five times faster while the player is asleep. */
export const BED_SLEEP_TIME_SCALE = 5;

/** Health restored per second while sleeping in a bed. */
export const BED_SLEEP_REGEN_PER_SEC = 5;

/** Cadence of the floating "Zzz" / stardust puff above the pillow. */
const BED_ZZZ_INTERVAL = 1.1;

/** A spawn point closer than this to the bed counts as already set there. */
const BED_SPAWN_MATCH_DISTANCE = 12;

const MAX_PARTICLES = 640;

const BED_DUST_COLORS = [
  '#c084fc',
  '#e9d5ff',
  '#fde047',
  '#fef3c7',
  '#f5d0fe',
] as const;

/**
 * Per-state sleep timer for the periodic "Zzz" effect. Kept out of GameState
 * so the public save contract never grows bookkeeping fields.
 */
const zzzTimers = new WeakMap<GameState, number>();

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickBedDustColor(): string {
  return BED_DUST_COLORS[Math.floor(Math.random() * BED_DUST_COLORS.length)];
}

function emitParticles(
  state: GameState,
  x: number,
  y: number,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  for (let index = 0; index < count; index += 1) {
    const color = pickBedDustColor();
    const px = x + randomRange(-10, 10);
    const py = y + randomRange(-6, 6);
    if (callbacks?.onSpawnParticle) {
      callbacks.onSpawnParticle(px, py, color, 1);
      continue;
    }
    const life = randomRange(0.5, 1.15);
    state.particles.push({
      x: px,
      y: py,
      vx: randomRange(-28, 28),
      vy: -randomRange(18, 70),
      color,
      size: Math.random() > 0.55 ? 3 : 2,
      life,
      maxLife: life,
      gravity: -16,
      drag: 0.96,
      emitsLight: true,
    });
  }

  if (state.particles.length > MAX_PARTICLES) {
    state.particles.splice(0, state.particles.length - MAX_PARTICLES);
  }
}

function emitFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onFloatingText) {
    callbacks.onFloatingText(x, y, text, color);
    return;
  }
  state.floatingTexts.push({
    x,
    y,
    vy: -26,
    text,
    color,
    life: 1.7,
    maxLife: 1.7,
    scale: 1.05,
  });
}

function announce(
  state: GameState,
  message: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onStatusMessage) {
    callbacks.onStatusMessage(message);
    return;
  }
  state.statusMessage = message;
  state.statusMessageTimer = 2.8;
}

/** Bed centre in world pixels, used for the cosmetic effects. */
function bedCenter(tx: number, ty: number): { x: number; y: number } {
  return {
    x: tx * TILE_SIZE + TILE_SIZE / 2,
    y: ty * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** True while the player is lying in a bed. */
export function isPlayerSleeping(player: PlayerState): boolean {
  return player.sleeping === true;
}

/**
 * Returns the day/night flow multiplier: 5× while asleep, otherwise 1×.
 * A dead player can never speed up time, even if the flag lingers.
 */
export function getSleepTimeScale(state: GameState): number {
  if (state.player.sleeping === true && !state.player.dead) {
    return BED_SLEEP_TIME_SCALE;
  }
  return 1;
}

/**
 * Wakes the player up and clears the bed link. Returns true only when the
 * player was actually asleep, so callers can react to the transition.
 */
export function wakePlayerFromBed(
  state: GameState,
  silent = false,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.sleeping !== true) {
    return false;
  }

  player.sleeping = false;
  player.bedTileX = undefined;
  player.bedTileY = undefined;
  zzzTimers.delete(state);

  if (!silent) {
    announce(state, '☀ 已起身，时间流速恢复正常', callbacks);
  }
  return true;
}

/**
 * Bed interaction. The first click sets the respawn point (when it differs
 * from the current one) and lies down; clicking the bed again stands up.
 */
export function interactWithBed(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: CombatCallbacks,
): { handled: boolean; spawnSet: boolean; sleeping: boolean } {
  if (getTile(state.world, tx, ty) !== TileType.Bed) {
    return { handled: false, spawnSet: false, sleeping: false };
  }

  const player = state.player;
  const targetSpawnX =
    tx * TILE_SIZE + (TILE_SIZE - player.width) / 2;
  const targetSpawnY = (ty + 1) * TILE_SIZE - player.height;

  if (player.sleeping === true) {
    wakePlayerFromBed(state, false, callbacks);
    return { handled: true, spawnSet: false, sleeping: false };
  }

  // Only re-anchor the respawn point when the bed is genuinely new. This keeps
  // every click on the same bed from re-triggering the "spawn set" feedback.
  const spawnDistance = Math.hypot(
    player.spawnX - targetSpawnX,
    player.spawnY - targetSpawnY,
  );
  const spawnSet = spawnDistance > BED_SPAWN_MATCH_DISTANCE;
  if (spawnSet) {
    player.spawnX = targetSpawnX;
    player.spawnY = targetSpawnY;
  }

  player.sleeping = true;
  player.bedTileX = tx;
  player.bedTileY = ty;
  player.x = targetSpawnX;
  player.y = targetSpawnY;
  player.vx = 0;
  player.vy = 0;
  zzzTimers.set(state, 0);

  const center = bedCenter(tx, ty);
  emitParticles(state, center.x, center.y - 4, 18, callbacks);
  emitFloatingText(
    state,
    player.x + player.width / 2,
    player.y - 10,
    spawnSet ? '🛏 已设置重生点 · 5× 加速休眠' : '💤 躺床休眠（时间 5× 加速）',
    spawnSet ? '#fde047' : '#e9d5ff',
    callbacks,
  );
  announce(
    state,
    spawnSet
      ? '🛏 重生点已设置，躺床休眠中（时间 5× 加速）'
      : '💤 你躺上了床，时间 5× 加速流逝',
    callbacks,
  );

  return { handled: true, spawnSet, sleeping: true };
}

/**
 * Per-frame bed sleep step: validates the bed, locks movement, progressively
 * heals the player and periodically emits a "Zzz" puff above the pillow.
 * Returns true while the player keeps sleeping.
 */
export function updateBedSleepStep(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.sleeping !== true) {
    return false;
  }

  const bedTileX = player.bedTileX;
  const bedTileY = player.bedTileY;
  if (
    player.dead ||
    bedTileX === undefined ||
    bedTileY === undefined ||
    getTile(state.world, bedTileX, bedTileY) !== TileType.Bed
  ) {
    wakePlayerFromBed(state, false, callbacks);
    return false;
  }

  player.vx = 0;
  player.vy = 0;

  if (Number.isFinite(dt) && dt > 0) {
    if ((player.moonBiteTimer ?? 0) <= 0) {
      const acc =
        (player.regenAccumulator ?? 0) + BED_SLEEP_REGEN_PER_SEC * dt;
      const wholeHp = player.hp < player.maxHp ? Math.floor(acc) : 0;
      if (wholeHp > 0) {
        const healed = Math.min(wholeHp, player.maxHp - player.hp);
        player.hp += healed;
        player.regenAccumulator = acc - wholeHp;
      } else {
        player.regenAccumulator = acc;
      }
    }

    const zzzElapsed = (zzzTimers.get(state) ?? 0) + dt;
    if (zzzElapsed >= BED_ZZZ_INTERVAL) {
      zzzTimers.set(state, zzzElapsed - BED_ZZZ_INTERVAL);
      const center = bedCenter(bedTileX, bedTileY);
      emitParticles(state, center.x, center.y - 8, 3, callbacks);
      emitFloatingText(
        state,
        center.x + randomRange(-5, 5),
        bedTileY * TILE_SIZE - 4,
        'Zzz',
        '#e9d5ff',
        callbacks,
      );
    } else {
      zzzTimers.set(state, zzzElapsed);
    }
  }

  return true;
}

/**
 * Vanity transmog accepts every dedicated vanity outfit *and* every real armor
 * piece, so the player can wear any look without losing their actual defense.
 */
export function isVanityEquippableItem(
  itemId: ItemId | null | undefined,
): boolean {
  if (itemId == null) {
    return false;
  }
  const item = ITEMS[itemId];
  if (!item) {
    return false;
  }
  return item.category === 'vanity' || item.category === 'armor';
}

/**
 * Render-facing armor appearance. The vanity slot wins when populated; the
 * real equipped armor is only a fallback. Defense still reads equippedArmor.
 */
export function getVisualArmorItem(player: PlayerState): ItemId | null {
  return player.equippedVanityArmor ?? player.equippedArmor ?? null;
}
