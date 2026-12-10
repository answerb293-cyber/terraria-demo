import { ITEMS } from '../constants';
import type {
  GameState,
  ItemDef,
  ItemId,
  ItemPrefixId,
  PlayerState,
} from '../types';

/**
 * Goblin Tinkerer reforge system.
 *
 * Pure data/logic module: no DOM, no canvas, no randomness beyond the
 * injectable `rng` callbacks, so every rule can be unit tested directly.
 */

export type PrefixPoolKind = 'melee' | 'ranged' | 'magic' | 'accessory';

export interface PrefixDef {
  readonly id: ItemPrefixId;
  readonly name: string;
  readonly color: string;
  readonly tier: -1 | 1 | 2 | 3;
  readonly pools: readonly PrefixPoolKind[];
  readonly damageMult?: number;
  readonly critBonus?: number;
  readonly speedBonus?: number;
  readonly manaCostMult?: number;
  readonly defenseBonus?: number;
  readonly moveSpeedBonus?: number;
  readonly maxManaBonus?: number;
  readonly costMult: number;
}

/** Stable declaration order used for deterministic pools and weighted rolls. */
const PREFIX_IDS: readonly ItemPrefixId[] = [
  'legendary',
  'godly',
  'demonic',
  'sharp',
  'agile',
  'broken',
  'unreal',
  'deadly',
  'rapid',
  'mythical',
  'celestial',
  'mystic',
  'warding',
  'menacing',
  'lucky',
  'quick',
  'arcane',
  'armored',
  'jagged',
];

export const PREFIX_DEFS: Record<ItemPrefixId, PrefixDef> = {
  legendary: {
    id: 'legendary',
    name: '传奇',
    color: '#f59e0b',
    tier: 3,
    pools: ['melee'],
    damageMult: 0.15,
    critBonus: 0.05,
    speedBonus: 0.1,
    costMult: 1.4,
  },
  godly: {
    id: 'godly',
    name: '神级',
    color: '#c084fc',
    tier: 3,
    pools: ['melee', 'ranged', 'magic'],
    damageMult: 0.15,
    critBonus: 0.05,
    costMult: 1.35,
  },
  demonic: {
    id: 'demonic',
    name: '恶魔',
    color: '#f87171',
    tier: 2,
    pools: ['melee', 'ranged', 'magic'],
    damageMult: 0.15,
    critBonus: 0.05,
    costMult: 1.25,
  },
  sharp: {
    id: 'sharp',
    name: '锋利',
    color: '#fde047',
    tier: 1,
    pools: ['melee'],
    damageMult: 0.1,
    costMult: 1.05,
  },
  agile: {
    id: 'agile',
    name: '敏捷',
    color: '#86efac',
    tier: 1,
    pools: ['melee'],
    speedBonus: 0.1,
    critBonus: 0.03,
    costMult: 1.05,
  },
  broken: {
    id: 'broken',
    name: '破损',
    color: '#94a3b8',
    tier: -1,
    pools: ['melee', 'ranged', 'magic'],
    damageMult: -0.2,
    costMult: 0.7,
  },
  unreal: {
    id: 'unreal',
    name: '虚幻',
    color: '#38bdf8',
    tier: 3,
    pools: ['ranged'],
    damageMult: 0.15,
    critBonus: 0.05,
    speedBonus: 0.1,
    costMult: 1.4,
  },
  deadly: {
    id: 'deadly',
    name: '致命',
    color: '#fb923c',
    tier: 2,
    pools: ['ranged'],
    damageMult: 0.1,
    speedBonus: 0.1,
    critBonus: 0.03,
    costMult: 1.2,
  },
  rapid: {
    id: 'rapid',
    name: '迅捷',
    color: '#67e8f9',
    tier: 1,
    pools: ['ranged'],
    speedBonus: 0.15,
    costMult: 1.05,
  },
  mythical: {
    id: 'mythical',
    name: '神话',
    color: '#f472b6',
    tier: 3,
    pools: ['magic'],
    damageMult: 0.15,
    critBonus: 0.05,
    speedBonus: 0.1,
    manaCostMult: -0.1,
    costMult: 1.4,
  },
  celestial: {
    id: 'celestial',
    name: '天界',
    color: '#818cf8',
    tier: 2,
    pools: ['magic'],
    damageMult: 0.1,
    manaCostMult: -0.1,
    costMult: 1.2,
  },
  mystic: {
    id: 'mystic',
    name: '神秘',
    color: '#a78bfa',
    tier: 1,
    pools: ['magic'],
    damageMult: 0.1,
    manaCostMult: -0.15,
    costMult: 1.1,
  },
  warding: {
    id: 'warding',
    name: '护佑',
    color: '#60a5fa',
    tier: 3,
    pools: ['accessory'],
    defenseBonus: 4,
    costMult: 1.35,
  },
  menacing: {
    id: 'menacing',
    name: '险恶',
    color: '#f87171',
    tier: 3,
    pools: ['accessory'],
    damageMult: 0.04,
    costMult: 1.35,
  },
  lucky: {
    id: 'lucky',
    name: '幸运',
    color: '#4ade80',
    tier: 3,
    pools: ['accessory'],
    critBonus: 0.04,
    costMult: 1.35,
  },
  quick: {
    id: 'quick',
    name: '疾风',
    color: '#facc15',
    tier: 2,
    pools: ['accessory'],
    moveSpeedBonus: 0.04,
    costMult: 1.2,
  },
  arcane: {
    id: 'arcane',
    name: '奥术',
    color: '#c084fc',
    tier: 2,
    pools: ['accessory'],
    maxManaBonus: 20,
    costMult: 1.2,
  },
  armored: {
    id: 'armored',
    name: '装甲',
    color: '#93c5fd',
    tier: 2,
    pools: ['accessory'],
    defenseBonus: 3,
    costMult: 1.15,
  },
  jagged: {
    id: 'jagged',
    name: '锯齿',
    color: '#fca5a5',
    tier: 1,
    pools: ['accessory'],
    damageMult: 0.02,
    costMult: 1,
  },
};

const SUMMON_STAFF_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'slime_staff',
  'optic_staff',
  'stardust_dragon_staff',
  'blade_staff',
]);

const HAMMER_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
]);

/** Reforge base price tiers, expressed in coins before prefix multipliers. */
const CELESTIAL_ENDGAME_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'zenith',
  'terraprisma',
  'solar_eruption',
  'vortex_beater',
  'nebula_arcanum',
  'phantasm',
  'stardust_dragon_staff',
  'solar_wings',
  'nightglow',
  'razorblade_typhoon',
  'fishron_wings',
  'sun_stone',
  'picksaw',
  'blade_staff',
  'influx_waver',
  'death_sickle',
  'horseman_blade',
  // v2.18.0 signature yo-yo: endgame reforge pricing.
  'terrarian_yoyo',
]);

const HARDMODE_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'terra_blade',
  'excalibur',
  'seedler',
  'mythril_pickaxe',
  'mythril_sword',
  'cursed_flames_tome',
  'blizzard_staff',
  'vampire_knives',
  'shadowflame_knife',
  'cutlass',
  'angel_wings',
  'honey_comb',
  'spore_sac',
  'pygmy_necklace',
  'optic_staff',
  'crystal_storm',
  'rainbow_rod',
  'gelatinous_pillion',
  'pwnhammer',
  // v2.18.0 signature weapons: post-Wall-of-Flesh reforge pricing.
  'paladins_hammer',
  'dao_of_pow',
]);

const MID_TIER_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'demonite_sword',
  'demonite_bow',
  'demonite_pickaxe',
  'molten_sword',
  'molten_bow',
  'muramasa',
  'ice_blade',
  'mandible_blade',
  'blade_of_grass',
  'bee_gun',
  'star_staff',
  'slime_staff',
  'reaver_shark',
  'gold_sword',
  'gem_staff',
  'starfury',
  'cobalt_shield',
  // v2.18.0 signature weapons: mid-tier reforge pricing.
  'amazon_yoyo',
  'flamarang',
  'sunfury',
]);

/**
 * Early-game signature weapons pinned to the cheapest reforge tier. They are
 * listed explicitly because their damage would otherwise push them into the
 * damage-based 35G/65G fallback buckets.
 */
const NORMAL_TIER_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_yoyo',
  'enchanted_boomerang',
  'iron_flail',
]);

/** Relative draw weight per prefix tier: high tiers are intentionally rarer. */
const PREFIX_TIER_WEIGHTS: Record<PrefixDef['tier'], number> = {
  [-1]: 14,
  1: 34,
  2: 22,
  3: 8,
};

const CRAFT_PREFIX_CHANCE = 0.65;

function isPrefixId(value: string): value is ItemPrefixId {
  return Object.prototype.hasOwnProperty.call(PREFIX_DEFS, value);
}

function getItemDef(itemId: ItemId): ItemDef | undefined {
  return ITEMS[itemId];
}

function sampleUnit(rng: () => number): number {
  const value = rng();
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1 - Number.EPSILON, Math.max(0, value));
}

export function getItemPrefixPool(itemId: ItemId): PrefixPoolKind | null {
  const item = getItemDef(itemId);
  if (!item) {
    return null;
  }
  if (item.category === 'accessory') {
    return 'accessory';
  }
  if (item.category === 'bow') {
    return 'ranged';
  }
  if (item.category === 'magic' || SUMMON_STAFF_IDS.has(itemId)) {
    return 'magic';
  }
  if (
    item.category === 'weapon' ||
    item.category === 'pickaxe' ||
    HAMMER_IDS.has(itemId)
  ) {
    return 'melee';
  }
  return null;
}

export function isReforgeableItem(itemId: ItemId): boolean {
  return getItemPrefixPool(itemId) !== null;
}

export function getValidPrefixesForItem(
  itemId: ItemId,
): readonly ItemPrefixId[] {
  const pool = getItemPrefixPool(itemId);
  if (pool === null) {
    return [];
  }
  return PREFIX_IDS.filter((id) => PREFIX_DEFS[id].pools.includes(pool));
}

export function isValidPrefixForItem(
  itemId: ItemId,
  prefix: unknown,
): prefix is ItemPrefixId {
  if (typeof prefix !== 'string' || !isPrefixId(prefix)) {
    return false;
  }
  return getValidPrefixesForItem(itemId).includes(prefix);
}

function getBaseReforgeCost(itemId: ItemId): number {
  if (CELESTIAL_ENDGAME_ITEMS.has(itemId)) {
    return 110;
  }
  if (HARDMODE_ITEMS.has(itemId)) {
    return 65;
  }
  if (MID_TIER_ITEMS.has(itemId)) {
    return 35;
  }
  if (NORMAL_TIER_ITEMS.has(itemId)) {
    return 15;
  }
  const damage = getItemDef(itemId)?.damage ?? 0;
  if (damage >= 60) {
    return 65;
  }
  if (damage >= 20) {
    return 35;
  }
  return 15;
}

export function getReforgeCost(
  itemId: ItemId,
  currentPrefix?: ItemPrefixId,
): number {
  const currentDef =
    currentPrefix !== undefined && isPrefixId(currentPrefix)
      ? PREFIX_DEFS[currentPrefix]
      : undefined;
  const costMult = currentDef?.costMult ?? 1;
  return Math.max(10, Math.round(getBaseReforgeCost(itemId) * costMult));
}

export function rollRandomPrefix(
  itemId: ItemId,
  excludeCurrent?: ItemPrefixId,
  rng: () => number = Math.random,
): ItemPrefixId | undefined {
  const valid = getValidPrefixesForItem(itemId);
  if (valid.length === 0) {
    return undefined;
  }

  let pool: readonly ItemPrefixId[] = valid;
  if (excludeCurrent !== undefined && valid.length > 1) {
    const filtered = valid.filter((id) => id !== excludeCurrent);
    if (filtered.length > 0) {
      pool = filtered;
    }
  }

  let totalWeight = 0;
  for (const id of pool) {
    totalWeight += PREFIX_TIER_WEIGHTS[PREFIX_DEFS[id].tier];
  }
  if (totalWeight <= 0) {
    return pool[0];
  }

  let target = sampleUnit(rng) * totalWeight;
  for (const id of pool) {
    target -= PREFIX_TIER_WEIGHTS[PREFIX_DEFS[id].tier];
    if (target < 0) {
      return id;
    }
  }
  return pool[pool.length - 1];
}

export function maybeRollCraftedPrefix(
  itemId: ItemId,
  rng: () => number = Math.random,
): ItemPrefixId | undefined {
  if (!isReforgeableItem(itemId)) {
    return undefined;
  }
  if (sampleUnit(rng) >= CRAFT_PREFIX_CHANCE) {
    return undefined;
  }
  return rollRandomPrefix(itemId, undefined, rng);
}

export interface ReforgeResult {
  ok: boolean;
  message: string;
  cost: number;
  oldPrefix?: ItemPrefixId;
  newPrefix?: ItemPrefixId;
  itemId?: ItemId;
}

export function reforgeInventorySlot(
  state: GameState,
  slotIndex: number,
  rng: () => number = Math.random,
): ReforgeResult {
  const inventory = state.player.inventory;
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= inventory.length
  ) {
    return { ok: false, message: '槽位无效，无法重铸。', cost: 0 };
  }

  const slot = inventory[slotIndex];
  if (!slot) {
    return { ok: false, message: '该槽位没有物品。', cost: 0 };
  }

  const itemId = slot.itemId;
  const itemName = getItemDef(itemId)?.name ?? itemId;
  if (!isReforgeableItem(itemId)) {
    return {
      ok: false,
      message: `${itemName} 无法重铸。`,
      cost: 0,
      itemId,
    };
  }

  const cost = getReforgeCost(itemId, slot.prefix);
  const coins = state.player.coins ?? 0;
  if (coins < cost) {
    return {
      ok: false,
      message: `金币不足：重铸 ${itemName} 需要 ${cost} 金币（当前 ${coins}）。`,
      cost,
      itemId,
    };
  }

  const oldPrefix = slot.prefix;
  const newPrefix = rollRandomPrefix(itemId, oldPrefix, rng);
  if (newPrefix === undefined) {
    return {
      ok: false,
      message: `${itemName} 没有可用的重铸词缀。`,
      cost,
      itemId,
    };
  }

  state.player.coins = coins - cost;
  slot.prefix = newPrefix;

  return {
    ok: true,
    message: `重铸成功：${formatPrefixedItemName(itemId, newPrefix)}（花费 ${cost} 金币）`,
    cost,
    ...(oldPrefix !== undefined ? { oldPrefix } : {}),
    newPrefix,
    itemId,
  };
}

export function formatPrefixedItemName(
  itemId: ItemId,
  prefix?: ItemPrefixId,
): string {
  const itemName = getItemDef(itemId)?.name ?? itemId;
  if (prefix === undefined || !isPrefixId(prefix)) {
    return itemName;
  }
  return `${PREFIX_DEFS[prefix].name} ${itemName}`;
}

function formatPercent(multiplier: number): string {
  const percent = Math.round(multiplier * 100);
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

export function describePrefixBonuses(prefix: ItemPrefixId): string[] {
  const def = isPrefixId(prefix) ? PREFIX_DEFS[prefix] : undefined;
  if (!def) {
    return [];
  }

  const lines: string[] = [];
  if (def.damageMult !== undefined && def.damageMult !== 0) {
    lines.push(`${formatPercent(def.damageMult)} 伤害`);
  }
  if (def.critBonus !== undefined && def.critBonus !== 0) {
    lines.push(`${formatPercent(def.critBonus)} 暴击率`);
  }
  if (def.speedBonus !== undefined && def.speedBonus !== 0) {
    lines.push(`${formatPercent(def.speedBonus)} 攻速`);
  }
  if (def.manaCostMult !== undefined && def.manaCostMult !== 0) {
    lines.push(`${formatPercent(def.manaCostMult)} 魔力消耗`);
  }
  if (def.defenseBonus !== undefined && def.defenseBonus !== 0) {
    lines.push(`+${def.defenseBonus} 防御`);
  }
  if (def.moveSpeedBonus !== undefined && def.moveSpeedBonus !== 0) {
    lines.push(`${formatPercent(def.moveSpeedBonus)} 移动速度`);
  }
  if (def.maxManaBonus !== undefined && def.maxManaBonus !== 0) {
    lines.push(`+${def.maxManaBonus} 最大魔力`);
  }
  return lines;
}

interface AccessoryPrefixTotals {
  defense: number;
  damage: number;
  crit: number;
  moveSpeed: number;
  mana: number;
}

/**
 * Sums the bonuses of prefixes on equipped, non-empty accessory slots.
 * `accessoryPrefixes` is aligned index-by-index with `accessories`.
 */
function accumulateAccessoryPrefixes(
  player: PlayerState,
): AccessoryPrefixTotals {
  const totals: AccessoryPrefixTotals = {
    defense: 0,
    damage: 0,
    crit: 0,
    moveSpeed: 0,
    mana: 0,
  };

  const accessories = player.accessories;
  const prefixes = player.accessoryPrefixes;
  if (!accessories || !prefixes) {
    return totals;
  }

  const count = Math.min(accessories.length, prefixes.length);
  for (let index = 0; index < count; index += 1) {
    const accessory = accessories[index];
    const prefix = prefixes[index];
    if (!accessory || !prefix) {
      continue;
    }
    const def = isPrefixId(prefix) ? PREFIX_DEFS[prefix] : undefined;
    if (!def) {
      continue;
    }
    totals.defense += def.defenseBonus ?? 0;
    totals.damage += def.damageMult ?? 0;
    totals.crit += def.critBonus ?? 0;
    totals.moveSpeed += def.moveSpeedBonus ?? 0;
    totals.mana += def.maxManaBonus ?? 0;
  }

  return totals;
}

export function getAccessoryPrefixDefenseBonus(player: PlayerState): number {
  return accumulateAccessoryPrefixes(player).defense;
}

export function getAccessoryPrefixDamageBonus(player: PlayerState): number {
  return accumulateAccessoryPrefixes(player).damage;
}

export function getAccessoryPrefixCritBonus(player: PlayerState): number {
  return accumulateAccessoryPrefixes(player).crit;
}

export function getAccessoryPrefixMoveSpeedMultiplier(
  player: PlayerState,
): number {
  return 1 + accumulateAccessoryPrefixes(player).moveSpeed;
}

export function getAccessoryPrefixManaBonus(player: PlayerState): number {
  return accumulateAccessoryPrefixes(player).mana;
}

export interface EffectiveWeaponStats {
  damage: number;
  damageMultiplier: number;
  critChance: number;
  swingDuration: number;
  manaCost: number;
  prefix?: ItemPrefixId;
}

export function getEffectiveWeaponStats(
  player: PlayerState,
  slotIndex: number = player.selectedSlot,
): EffectiveWeaponStats {
  const inventory = player.inventory;
  const targetIndex = Number.isInteger(slotIndex) ? slotIndex : -1;
  const slot =
    targetIndex >= 0 && targetIndex < inventory.length
      ? inventory[targetIndex]
      : null;
  const item = slot ? getItemDef(slot.itemId) : undefined;
  const prefix = slot?.prefix;
  const prefixDef =
    prefix !== undefined && isPrefixId(prefix) ? PREFIX_DEFS[prefix] : undefined;

  const accessoryDamage = getAccessoryPrefixDamageBonus(player);
  const damageMultiplier =
    1 + (prefixDef?.damageMult ?? 0) + accessoryDamage;

  const baseDamage = item?.damage ?? 0;
  const damage = Math.max(1, Math.round(baseDamage * damageMultiplier));

  const critChance =
    0.06 + (prefixDef?.critBonus ?? 0) + getAccessoryPrefixCritBonus(player);

  const baseDuration = item?.swingDuration ?? 0.28;
  const speedBonus = prefixDef?.speedBonus ?? 0;
  const swingDuration = Math.max(0.08, baseDuration / (1 + speedBonus));

  const baseMana = item?.manaCost ?? 0;
  const manaCost =
    baseMana === 0
      ? 0
      : Math.max(
          1,
          Math.round(baseMana * (1 + (prefixDef?.manaCostMult ?? 0))),
        );

  return {
    damage,
    damageMultiplier,
    critChance,
    swingDuration,
    manaCost,
    prefix,
  };
}

export interface ReforgeableSlot {
  slotIndex: number;
  itemId: ItemId;
  prefix?: ItemPrefixId;
  cost: number;
}

export function listReforgeableSlots(player: PlayerState): ReforgeableSlot[] {
  const result: ReforgeableSlot[] = [];
  player.inventory.forEach((slot, slotIndex) => {
    if (!slot || !isReforgeableItem(slot.itemId)) {
      return;
    }
    result.push({
      slotIndex,
      itemId: slot.itemId,
      ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
      cost: getReforgeCost(slot.itemId, slot.prefix),
    });
  });
  return result;
}
