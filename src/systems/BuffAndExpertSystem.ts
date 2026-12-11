import { ITEMS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  DropEntity,
  GameState,
  ItemId,
  PlayerBuffs,
  PlayerState,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import { hasAnyWings } from '../render/ZenithVfx';
import type { CombatCallbacks } from './CombatSystem';
import { addItem } from './InventorySystem';
import { hasAccessoryFallImmunity } from './LoadoutAndClassSystem';

/** Duration of every buff potion, in seconds. */
export const BUFF_DURATION_SECONDS = 180;

/** Campfire regeneration reaches this many tiles in each direction. */
export const CAMPFIRE_RADIUS_TILES = 12;

type BuffTimerKey = 'ironskinTimer' | 'swiftnessTimer' | 'regenTimer';

interface BuffPotionDef {
  timerKey: BuffTimerKey;
  color: string;
  text: string;
  status: string;
}

const BUFF_POTIONS: Partial<Record<ItemId, BuffPotionDef>> = {
  ironskin_potion: {
    timerKey: 'ironskinTimer',
    color: '#eab308',
    text: '铁皮 +8防御!',
    status: '已饮用铁皮药水：180 秒内防御力 +8',
  },
  swiftness_potion: {
    timerKey: 'swiftnessTimer',
    color: '#4ade80',
    text: '敏捷 +25%移速!',
    status: '已饮用敏捷药水：180 秒内移动速度 +25%',
  },
  regen_potion: {
    timerKey: 'regenTimer',
    color: '#f43f5e',
    text: '强效生命再生!',
    status: '已饮用再生药水：180 秒内持续快速回血',
  },
};

interface RarePrize {
  itemId: ItemId;
  count: number;
}

/** Deterministic reward rotation for consecutive expert treasure bags. */
const RARE_PRIZES: readonly RarePrize[] = [
  { itemId: 'starfury', count: 1 },
  { itemId: 'lucky_horseshoe', count: 1 },
  { itemId: 'hallowed_bar', count: 5 },
  { itemId: 'luminite_bar', count: 5 },
  // v2.23.0 expert-exclusive accessories join the deterministic prize pool.
  { itemId: 'worm_scarf', count: 1 },
  { itemId: 'soaring_insignia', count: 1 },
  { itemId: 'shield_of_cthulhu', count: 1 },
  { itemId: 'brain_of_confusion', count: 1 },
];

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

export function createInitialBuffs(): PlayerBuffs {
  return {
    ironskinTimer: 0,
    swiftnessTimer: 0,
    regenTimer: 0,
    campfireActive: false,
  };
}

export function ensurePlayerBuffs(player: PlayerState): PlayerBuffs {
  if (!player.buffs) {
    player.buffs = createInitialBuffs();
  }
  return player.buffs;
}

export function isBuffPotion(itemId: ItemId): boolean {
  return BUFF_POTIONS[itemId] !== undefined;
}

/**
 * Drinks the buff potion in `slotIndex`: one item is consumed, the matching
 * buff timer is refreshed to 180 seconds and feedback is emitted.
 */
export function consumeBuffPotion(
  player: PlayerState,
  slotIndex: number,
  callbacks?: CombatCallbacks,
): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0 || !isBuffPotion(slot.itemId)) {
    return false;
  }

  const potion = BUFF_POTIONS[slot.itemId];
  if (!potion) {
    return false;
  }

  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }

  const buffs = ensurePlayerBuffs(player);
  buffs[potion.timerKey] = BUFF_DURATION_SECONDS;

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  callbacks?.onSpawnParticle?.(centerX, centerY, potion.color, 14);
  callbacks?.onFloatingText?.(
    centerX,
    player.y - 10,
    potion.text,
    potion.color,
  );
  callbacks?.onStatusMessage?.(potion.status);
  return true;
}

/**
 * Scans the square of tiles around the player's centre (clamped to the world)
 * for a campfire.
 */
export function isNearCampfire(
  world: WorldData,
  player: PlayerState,
  radiusTiles = CAMPFIRE_RADIUS_TILES,
): boolean {
  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const radius = Math.max(0, Math.floor(radiusTiles));

  const minTx = Math.max(0, centerTx - radius);
  const maxTx = Math.min(world.width - 1, centerTx + radius);
  const minTy = Math.max(0, centerTy - radius);
  const maxTy = Math.min(world.height - 1, centerTy + radius);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) === TileType.Campfire) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Ticks buff timers, refreshes campfire proximity and heals the player from
 * Regeneration (+3 HP/s) and Campfire (+2 HP/s), accumulating fractions so
 * only whole HP are applied.
 */
export function updatePlayerBuffs(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  const buffs = ensurePlayerBuffs(player);

  buffs.ironskinTimer = Math.max(0, buffs.ironskinTimer - dt);
  buffs.swiftnessTimer = Math.max(0, buffs.swiftnessTimer - dt);
  buffs.regenTimer = Math.max(0, buffs.regenTimer - dt);

  buffs.campfireActive =
    !player.dead && isNearCampfire(state.world, player);

  if (player.dead || player.hp >= player.maxHp) {
    return;
  }

  // v2.23.0 Moon Bite suppresses all natural / buff-driven regeneration.
  if ((player.moonBiteTimer ?? 0) > 0) {
    return;
  }

  const extraRate =
    (buffs.regenTimer > 0 ? 3 : 0) +
    (buffs.campfireActive ? 2 : 0) +
    (player.equippedArmor === 'crimson_armor' ? 2 : 0);
  if (extraRate <= 0) {
    return;
  }

  const accumulator = (player.regenAccumulator ?? 0) + dt * extraRate;
  const wholeHp = Math.floor(accumulator);
  if (wholeHp <= 0) {
    player.regenAccumulator = accumulator;
    return;
  }

  const healed = Math.min(wholeHp, player.maxHp - player.hp);
  player.hp += healed;
  player.regenAccumulator = accumulator - wholeHp;

  if (healed > 0) {
    callbacks?.onFloatingText?.(
      player.x + player.width / 2,
      player.y - 6,
      `+${healed}`,
      '#4ade80',
    );
  }
}

export function getSpeedMultiplier(player: PlayerState): number {
  const swiftness =
    (player.buffs?.swiftnessTimer ?? 0) > 0 ? 1.25 : 1;
  const sunflowerCheer =
    (player.buffs?.happyTimer ?? 0) > 0 ? 1.1 : 1;
  return swiftness * sunflowerCheer;
}

export function hasFallDamageImmunity(player: PlayerState): boolean {
  return (
    hasAccessoryFallImmunity(player) ||
    hasAnyWings(player) ||
    player.mountedUfo === true
  );
}

export function getExpertStatMultiplier(state: GameState): number {
  return state.expertMode === true ? 1.35 : 1;
}

export function toggleExpertMode(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  const enabled = !(state.expertMode === true);
  state.expertMode = enabled;
  announce(
    state,
    enabled
      ? '👑 专家模式已开启：Boss 战利品升级，击杀 Boss 额外掉落专家宝藏袋！'
      : '已切换回经典模式',
    callbacks,
  );
  return enabled;
}

/**
 * Drops an expert treasure bag at `(x, y)` when expert mode is enabled.
 * Returns false (and drops nothing) in classic mode.
 */
export function dropExpertTreasureBagIfEnabled(
  state: GameState,
  x: number,
  y: number,
  bossName: string,
  callbacks?: CombatCallbacks,
): boolean {
  if (state.expertMode !== true) {
    return false;
  }

  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, 'treasure_bag', 1);
  } else {
    const drop: DropEntity = {
      id: state.nextEntityId,
      x,
      y,
      vx: 0,
      vy: -140,
      itemId: 'treasure_bag',
      count: 1,
      pickupDelay: 0.35,
      life: 180,
    };
    state.drops.push(drop);
    state.nextEntityId += 1;
  }

  callbacks?.onSpawnParticle?.(x, y, '#a855f7', 16);
  callbacks?.onSpawnParticle?.(x, y, '#facc15', 12);
  callbacks?.onFloatingText?.(x, y - 14, '专家宝藏袋！', '#facc15');
  announce(
    state,
    `专家模式奖励：${bossName} 掉落了专家宝藏袋！`,
    callbacks,
  );
  return true;
}

/**
 * Opens the expert treasure bag in `slotIndex`, granting coins, three stacks
 * of buff potions and one rare prize that rotates deterministically.
 */
export function openTreasureBag(
  state: GameState,
  slotIndex: number,
  callbacks?: CombatCallbacks,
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
  if (!slot || slot.count <= 0 || slot.itemId !== 'treasure_bag') {
    return false;
  }

  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }

  const opened = (state.treasureBagsOpened ?? 0) + 1;
  state.treasureBagsOpened = opened;

  player.coins = (player.coins ?? 0) + 220;
  addItem(player, 'ironskin_potion', 2);
  addItem(player, 'swiftness_potion', 2);
  addItem(player, 'regen_potion', 2);

  const prize = RARE_PRIZES[(opened - 1) % RARE_PRIZES.length];
  addItem(player, prize.itemId, prize.count);
  const prizeName = ITEMS[prize.itemId].name;

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  callbacks?.onSpawnParticle?.(centerX, centerY, '#facc15', 20);
  callbacks?.onSpawnParticle?.(centerX, centerY, '#a855f7', 20);
  callbacks?.onFloatingText?.(
    centerX,
    player.y - 12,
    '开启专家宝藏袋！',
    '#facc15',
  );
  announce(
    state,
    `开启专家宝藏袋：+220 金币、铁皮/敏捷/再生药水各 ×2、${prizeName} ×${prize.count}！`,
    callbacks,
  );
  return true;
}
