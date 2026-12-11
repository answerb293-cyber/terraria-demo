import { GRAVITY, ITEMS, TILE_DEFS, TILE_SIZE } from '../constants';
import type { DropEntity, GameState, ItemId } from '../types';
import { TileType } from '../types';
import { addItem, countItem } from './InventorySystem';
import { getTile } from '../world/WorldGen';
import { getBiomeAtTile } from '../render/parallax';

export interface FishingCallbacks {
  onSplash?: () => void;
  onCatch?: (itemId: ItemId, count: number) => void;
  onFloatingText?: (x: number, y: number, text: string, color: string) => void;
  onStatusMessage?: (message: string) => void;
  onDropItem?: (x: number, y: number, itemId: ItemId, count: number) => void;
}

const MAX_LINE_DISTANCE = 340;
const CAST_SPEED_MIN = 220;
const CAST_SPEED_MAX = 260;
const BITE_WINDOW = 2.2;

function playerCenter(state: GameState): { x: number; y: number } {
  const player = state.player;
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function dropAtPlayerFeet(
  state: GameState,
  itemId: ItemId,
  count: number,
  callbacks?: FishingCallbacks,
): void {
  const player = state.player;
  const x = player.x + player.width / 2;
  const y = player.y + player.height;
  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }
  const drop: DropEntity = {
    id: state.nextEntityId,
    x,
    y,
    vx: (Math.random() * 2 - 1) * 42,
    vy: -64 - Math.random() * 36,
    itemId,
    count,
    pickupDelay: 0.45,
    life: 120,
  };
  state.nextEntityId += 1;
  state.drops.push(drop);
}

/** Adds loot to the backpack, spilling any overflow onto the ground. */
function grantItem(
  state: GameState,
  itemId: ItemId,
  count: number,
  callbacks?: FishingCallbacks,
): void {
  const remaining = addItem(state.player, itemId, count);
  if (remaining > 0) {
    dropAtPlayerFeet(state, itemId, remaining, callbacks);
  }
}

function spawnSplashParticles(
  state: GameState,
  x: number,
  y: number,
  amount = 9,
): void {
  for (let index = 0; index < amount; index += 1) {
    const life = 0.35 + Math.random() * 0.45;
    state.particles.push({
      x: x + (Math.random() * 10 - 5),
      y: y + (Math.random() * 6 - 3),
      vx: (Math.random() * 2 - 1) * 80,
      vy: -35 - Math.random() * 90,
      color: Math.random() > 0.4 ? '#bae6fd' : '#e0f2fe',
      size: Math.random() > 0.55 ? 2 : 1,
      life,
      maxLife: life,
      gravity: 420,
    });
  }
  if (state.particles.length > 520) {
    state.particles.splice(0, state.particles.length - 520);
  }
}

function splash(
  state: GameState,
  x: number,
  y: number,
  callbacks?: FishingCallbacks,
): void {
  callbacks?.onSplash?.();
  spawnSplashParticles(state, x, y);
}

function clearBobber(
  state: GameState,
  message: string,
  callbacks?: FishingCallbacks,
): void {
  state.fishingBobber = null;
  if (message.length > 0) {
    callbacks?.onStatusMessage?.(message);
  }
}

/**
 * Casts a bobber towards the target, or reels the existing line back in.
 * Returns `'caught'` only when the player reels during an active bite window.
 */
export function castOrReelFishingRod(
  state: GameState,
  targetX: number,
  targetY: number,
  callbacks?: FishingCallbacks,
): 'cast' | 'caught' | 'reeled_empty' {
  const player = state.player;
  const bobber = state.fishingBobber;

  if (!bobber || !bobber.active) {
    const originX = player.x + player.width / 2;
    const originY = player.y + player.height * 0.38;
    const dx = targetX - originX;
    const dy = targetY - originY;
    const speed =
      CAST_SPEED_MIN + Math.random() * (CAST_SPEED_MAX - CAST_SPEED_MIN);
    const distance = Math.hypot(dx, dy);
    const baseAngle =
      distance > 1 ? Math.atan2(dy / distance - 1.2, dx / distance) : player.facing > 0 ? -0.9 : Math.PI + 0.9;
    const angle = baseAngle;

    state.fishingBobber = {
      active: true,
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      inWater: false,
      biteTimer: 2.2 + Math.random() * 2.0,
      biting: false,
      biteWindow: 0,
      bobPhase: 0,
    };
    callbacks?.onStatusMessage?.('抛竿！等待浮漂剧烈抖动时收杆');
    return 'cast';
  }

  if (bobber.biting) {
    const catchX = bobber.x;
    const catchY = bobber.y;
    const roll = Math.random();
    const biome = getBiomeAtTile(
      state.world,
      Math.floor(catchX / TILE_SIZE),
      Math.floor(catchY / TILE_SIZE),
    );

    // v2.23.0 angler quest fish: when a daily quest is active and the player
    // does not already carry that fish, it has a 35% chance to be caught.
    const quest = state.anglerQuest;
    let questCatch: ItemId | null = null;
    if (
      quest &&
      !quest.completed &&
      countItem(state.player, quest.fishId) <= 0 &&
      Math.random() < 0.35
    ) {
      questCatch = quest.fishId;
    }

    let itemId: ItemId;
    if (questCatch) {
      itemId = questCatch;
    } else if (biome === 'ocean') {
      // Preserve the established ocean table, including its exact rolls.
      itemId =
        roll < 0.38
          ? 'bass'
          : roll < 0.66
            ? 'ocean_crate'
            : roll < 0.8
              ? 'coral'
              : roll < 0.92
                ? 'golden_carp'
                : 'reaver_shark';
    } else {
      // Iron/golden crates join the standard table once fishing progression is
      // active (a daily quest exists) or hardmode has begun. The original
      // forest rolls remain byte-for-byte compatible for legacy saves.
      const expandedCrates =
        state.anglerQuest !== undefined || state.hardmodeUnlocked === true;
      if (expandedCrates) {
        itemId =
          roll < 0.55
            ? 'bass'
            : roll < 0.8
              ? 'wooden_crate'
              : roll < 0.88
                ? 'iron_crate'
                : roll < 0.95
                  ? 'golden_crate'
                  : 'golden_carp';
      } else {
        itemId =
          roll < 0.6
            ? 'bass'
            : roll < 0.88
              ? 'wooden_crate'
              : 'golden_carp';
      }
    }
    state.fishingBobber = null;
    grantItem(state, itemId, 1, callbacks);
    splash(state, catchX, catchY, callbacks);
    callbacks?.onCatch?.(itemId, 1);
    const message = `钓到了 ${ITEMS[itemId].name}！`;
    callbacks?.onFloatingText?.(catchX, catchY - 14, message, '#fde68a');
    callbacks?.onStatusMessage?.(message);
    return 'caught';
  }

  clearBobber(state, '收回了鱼线', callbacks);
  return 'reeled_empty';
}

/** Advances the bobber's flight, water entry and bite cycle. */
export function updateFishingBobber(
  state: GameState,
  dt: number,
  callbacks?: FishingCallbacks,
): void {
  const bobber = state.fishingBobber;
  if (!bobber || !bobber.active || dt <= 0) {
    return;
  }

  const player = state.player;
  const center = playerCenter(state);

  if (player.dead) {
    clearBobber(state, '鱼线已收回', callbacks);
    return;
  }

  const dx = bobber.x - center.x;
  const dy = bobber.y - center.y;
  if (dx * dx + dy * dy > MAX_LINE_DISTANCE * MAX_LINE_DISTANCE) {
    clearBobber(state, '鱼线太远了，已自动收回', callbacks);
    return;
  }

  const tx = Math.floor(bobber.x / TILE_SIZE);
  const ty = Math.floor(bobber.y / TILE_SIZE);

  if (!bobber.inWater) {
    bobber.vy += GRAVITY * dt;
    const previousX = bobber.x;
    const previousY = bobber.y;
    bobber.x += bobber.vx * dt;
    bobber.y += bobber.vy * dt;

    const nextTx = Math.floor(bobber.x / TILE_SIZE);
    const nextTy = Math.floor(bobber.y / TILE_SIZE);
    const nextTile = getTile(state.world, nextTx, nextTy);

    if (nextTile === TileType.WaterTile) {
      bobber.inWater = true;
      bobber.vx = 0;
      bobber.vy = 0;
      bobber.bobPhase = 0;
      splash(state, bobber.x, bobber.y, callbacks);
      return;
    }

    if (TILE_DEFS[nextTile].solid) {
      // Land on solid ground without entering water; wait for the player to
      // manually reel the line back in.
      bobber.x = previousX;
      bobber.y = previousY;
      bobber.vx = 0;
      bobber.vy = 0;
    }
    return;
  }

  bobber.bobPhase += dt * 4;

  if (bobber.biting) {
    bobber.biteWindow -= dt;
    if (bobber.biteWindow <= 0) {
      bobber.biting = false;
      bobber.biteWindow = 0;
      bobber.biteTimer = 2.4 + Math.random() * 1.8;
    }
    return;
  }

  bobber.biteTimer -= dt;
  if (bobber.biteTimer <= 0) {
    bobber.biting = true;
    bobber.biteWindow = BITE_WINDOW;
    splash(state, bobber.x, bobber.y, callbacks);
  } else if (tx >= 0 && ty >= 0) {
    // Keep the bobber anchored on the water surface while waiting.
    const surfaceY = ty * TILE_SIZE + TILE_SIZE * 0.35;
    if (bobber.y > surfaceY) {
      bobber.y = surfaceY;
    }
  }
}

/** Opens one wooden crate and grants coins, ore and a consumable. */
export function openWoodenCrate(
  state: GameState,
  slotIndex: number,
  callbacks?: FishingCallbacks,
): boolean {
  const player = state.player;
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }
  const slot = player.inventory[slotIndex];
  if (!slot || slot.itemId !== 'wooden_crate' || slot.count <= 0) {
    return false;
  }

  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }

  const coins = 35 + Math.floor(Math.random() * 31); // 35..65
  player.coins = (player.coins ?? 0) + coins;

  const oreId: ItemId = Math.random() < 0.5 ? 'iron_ore' : 'demonite_ore';
  const oreCount = 3 + Math.floor(Math.random() * 5);
  grantItem(state, oreId, oreCount, callbacks);

  const extraId: ItemId =
    Math.random() < 0.5 ? 'healing_potion' : 'torch';
  const extraCount =
    extraId === 'healing_potion'
      ? 1 + Math.floor(Math.random() * 2)
      : 5 + Math.floor(Math.random() * 6);
  grantItem(state, extraId, extraCount, callbacks);

  const centerX = player.x + player.width / 2;
  callbacks?.onFloatingText?.(
    centerX,
    player.y - 8,
    `+${coins} 金币`,
    '#fbbf24',
  );
  callbacks?.onStatusMessage?.(
    `打开木匣：获得 ${coins} 金币、${ITEMS[oreId].name} ×${oreCount} 与 ${ITEMS[extraId].name} ×${extraCount}`,
  );
  return true;
}

/** Sells one golden carp for 80 coins. */
export function redeemGoldenCarp(
  state: GameState,
  slotIndex: number,
  callbacks?: FishingCallbacks,
): boolean {
  const player = state.player;
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }
  const slot = player.inventory[slotIndex];
  if (!slot || slot.itemId !== 'golden_carp' || slot.count <= 0) {
    return false;
  }

  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }
  player.coins = (player.coins ?? 0) + 80;

  callbacks?.onFloatingText?.(
    player.x + player.width / 2,
    player.y - 8,
    '+80 金币',
    '#facc15',
  );
  callbacks?.onStatusMessage?.('出售金鲤鱼获得 80 金币！');
  return true;
}
