import {
  ACCESSORY_SLOTS,
  COIN_SLOTS,
  DYE_SLOTS,
  INVENTORY_SIZE,
  ITEMS,
  LOADOUT_COUNT,
  RECIPES,
} from '../constants';
import type {
  InventorySlot,
  ItemId,
  ItemPrefixId,
  PlayerEquipmentSlots,
  PlayerLoadoutSnapshot,
  PlayerState,
  RecipeDef,
} from '../types';

/**
 * v2.26.0 Extended Inventory, Coin Pouch, 5 Utility Equipment Slots,
 * 5 Dye Slots, 3 Swappable Loadouts, Stack Splitting & Guide Material Lookup.
 *
 * Pure game logic (no DOM / Canvas / Audio).
 */

export type UtilityEquipmentSlotKey = keyof PlayerEquipmentSlots;

const MOUNT_ITEMS: ReadonlySet<ItemId> = new Set([
  'slime_saddle',
  'cosmic_car_key',
  'gelatinous_pillion',
]);

const MINECART_ITEMS: ReadonlySet<ItemId> = new Set([
  'iron_minecart',
  'mechanical_cart',
]);

const HOOK_ITEMS: ReadonlySet<ItemId> = new Set(['grappling_hook']);

const PET_ITEMS: ReadonlySet<ItemId> = new Set(['bunny_carrot']);

const LIGHT_PET_ITEMS: ReadonlySet<ItemId> = new Set([
  'shadow_orb',
  'wisp_in_a_bottle',
]);

const DYE_ITEMS: ReadonlySet<ItemId> = new Set([
  'red_dye',
  'blue_dye',
  'gold_dye',
  'shadow_dye',
  'rainbow_dye',
]);

export const DYE_TINT_MAP: Partial<Record<ItemId, string>> = {
  red_dye: 'rgba(239, 68, 68, 0.28)',
  blue_dye: 'rgba(59, 130, 246, 0.28)',
  gold_dye: 'rgba(245, 158, 11, 0.30)',
  shadow_dye: 'rgba(30, 27, 75, 0.42)',
  rainbow_dye: 'rgba(236, 72, 153, 0.26)',
};

export function createEmptyEquipmentSlots(): PlayerEquipmentSlots {
  return {
    mount: null,
    minecart: null,
    hook: null,
    pet: null,
    lightPet: null,
  };
}

export function createEmptyLoadoutSnapshot(): PlayerLoadoutSnapshot {
  return {
    equippedArmor: null,
    equippedVanityArmor: null,
    accessories: Array.from({ length: ACCESSORY_SLOTS }, () => null),
    accessoryPrefixes: Array.from({ length: ACCESSORY_SLOTS }, () => null),
    dyeSlots: Array.from({ length: DYE_SLOTS }, () => null),
  };
}

/** Ensures a player's inventory array has the full 40 slots without losing existing items. */
export function ensureInventoryCapacity(player: PlayerState): void {
  while (player.inventory.length < INVENTORY_SIZE) {
    player.inventory.push(null);
  }
}

export function ensureEquipmentSlots(player: PlayerState): PlayerEquipmentSlots {
  if (!player.equipmentSlots) {
    player.equipmentSlots = createEmptyEquipmentSlots();
  }
  return player.equipmentSlots;
}

export function ensureDyeSlots(player: PlayerState): (ItemId | null)[] {
  if (!player.dyeSlots) {
    player.dyeSlots = Array.from({ length: DYE_SLOTS }, () => null);
  }
  while (player.dyeSlots.length < DYE_SLOTS) {
    player.dyeSlots.push(null);
  }
  return player.dyeSlots;
}

export function ensureCoinSlots(player: PlayerState): (InventorySlot | null)[] {
  if (!player.coinSlots) {
    player.coinSlots = Array.from({ length: COIN_SLOTS }, () => null);
  }
  while (player.coinSlots.length < COIN_SLOTS) {
    player.coinSlots.push(null);
  }
  return player.coinSlots;
}

/**
 * Synchronizes `player.coins` (total copper-equivalent integer value) into the
 * 4 dedicated coin slots: [0] platinum, [1] gold, [2] silver, [3] copper.
 * Note: For backward compatibility with existing shops where 1 coin = 1 unit,
 * we treat `player.coins` as gold/copper units:
 * 100 copper -> 1 silver, 100 silver -> 1 gold, 100 gold -> 1 platinum.
 */
export function syncCoinSlotsFromTotal(player: PlayerState): (InventorySlot | null)[] {
  const slots = ensureCoinSlots(player);
  let remaining = Math.max(0, Math.floor(player.coins ?? 0));

  const copper = remaining % 100;
  remaining = Math.floor(remaining / 100);
  const silver = remaining % 100;
  remaining = Math.floor(remaining / 100);
  const gold = remaining % 100;
  const platinum = Math.floor(remaining / 100);

  slots[0] = platinum > 0 ? { itemId: 'platinum_coin', count: platinum } : null;
  slots[1] = gold > 0 ? { itemId: 'gold_coin', count: gold } : null;
  slots[2] = silver > 0 ? { itemId: 'silver_coin', count: silver } : null;
  slots[3] = copper > 0 ? { itemId: 'copper_coin', count: copper } : null;

  return slots;
}

/**
 * Recomputes `player.coins` from the 4 coin slots and normalizes overflow
 * (e.g. 125 copper -> 1 silver 25 copper).
 */
export function normalizeCoinSlots(player: PlayerState): number {
  const slots = ensureCoinSlots(player);
  let total = 0;
  for (const slot of slots) {
    if (!slot || slot.count <= 0) continue;
    if (slot.itemId === 'copper_coin') total += slot.count;
    else if (slot.itemId === 'silver_coin') total += slot.count * 100;
    else if (slot.itemId === 'gold_coin') total += slot.count * 10_000;
    else if (slot.itemId === 'platinum_coin') total += slot.count * 1_000_000;
  }
  player.coins = total;
  syncCoinSlotsFromTotal(player);
  return total;
}

/** Adds coins (in base copper units) and updates both `player.coins` and `coinSlots`. */
export function addCoinsToPouch(player: PlayerState, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    syncCoinSlotsFromTotal(player);
    return player.coins ?? 0;
  }
  player.coins = Math.max(0, Math.floor((player.coins ?? 0) + amount));
  syncCoinSlotsFromTotal(player);
  return player.coins;
}

export function isItemAllowedInUtilitySlot(
  slotKey: UtilityEquipmentSlotKey,
  itemId: ItemId,
): boolean {
  switch (slotKey) {
    case 'mount':
      return MOUNT_ITEMS.has(itemId);
    case 'minecart':
      return MINECART_ITEMS.has(itemId);
    case 'hook':
      return HOOK_ITEMS.has(itemId);
    case 'pet':
      return PET_ITEMS.has(itemId);
    case 'lightPet':
      return LIGHT_PET_ITEMS.has(itemId);
  }
}

export function isDyeItem(itemId: ItemId): boolean {
  return DYE_ITEMS.has(itemId);
}

/**
 * Equips an item from `inventoryIndex` into one of the 5 utility slots
 * (mount / minecart / hook / pet / lightPet), swapping any previous item back.
 */
export function equipUtilitySlotFromInventory(
  player: PlayerState,
  inventoryIndex: number,
  slotKey: UtilityEquipmentSlotKey,
): boolean {
  const slot = player.inventory[inventoryIndex];
  if (!slot || !isItemAllowedInUtilitySlot(slotKey, slot.itemId)) {
    return false;
  }
  const equip = ensureEquipmentSlots(player);
  const previous = equip[slotKey];
  equip[slotKey] = slot.itemId;
  if (slot.count > 1) {
    slot.count -= 1;
    if (previous) {
      const emptyIdx = player.inventory.findIndex((s) => s === null);
      if (emptyIdx >= 0) {
        player.inventory[emptyIdx] = { itemId: previous, count: 1 };
      }
    }
  } else {
    player.inventory[inventoryIndex] = previous
      ? { itemId: previous, count: 1 }
      : null;
  }
  return true;
}

/**
 * Equips a dye from `inventoryIndex` into `dyeIndex` (0..4), swapping any previous dye back.
 */
export function equipDyeFromInventory(
  player: PlayerState,
  inventoryIndex: number,
  dyeIndex: number,
): boolean {
  if (dyeIndex < 0 || dyeIndex >= DYE_SLOTS) return false;
  const slot = player.inventory[inventoryIndex];
  if (!slot || !isDyeItem(slot.itemId)) return false;

  const dyes = ensureDyeSlots(player);
  const previous = dyes[dyeIndex];
  dyes[dyeIndex] = slot.itemId;

  if (slot.count > 1) {
    slot.count -= 1;
    if (previous) {
      const emptyIdx = player.inventory.findIndex((s) => s === null);
      if (emptyIdx >= 0) {
        player.inventory[emptyIdx] = { itemId: previous, count: 1 };
      }
    }
  } else {
    player.inventory[inventoryIndex] = previous
      ? { itemId: previous, count: 1 }
      : null;
  }
  return true;
}

/** Returns the active dye overlay tint for the player (armor dye slot 0 takes priority). */
export function getPlayerDyeTint(player: PlayerState): string | null {
  const dyes = player.dyeSlots;
  if (!dyes) return null;
  for (const dyeId of dyes) {
    if (dyeId && DYE_TINT_MAP[dyeId]) {
      return DYE_TINT_MAP[dyeId] ?? null;
    }
  }
  return null;
}

/** Returns light radius/strength contributed by the player's equipped light pet (0 if none). */
export function getLightPetEmission(player: PlayerState): {
  active: boolean;
  strength: number;
  color: string;
} {
  const lightPet = player.equipmentSlots?.lightPet ?? null;
  if (lightPet === 'wisp_in_a_bottle') {
    return { active: true, strength: 0.92, color: '#38bdf8' };
  }
  if (lightPet === 'shadow_orb') {
    return { active: true, strength: 0.65, color: '#a855f7' };
  }
  return { active: false, strength: 0, color: '#ffffff' };
}

function captureCurrentLoadout(player: PlayerState): PlayerLoadoutSnapshot {
  const acc: (ItemId | null)[] = Array.from(
    { length: ACCESSORY_SLOTS },
    (_, i) => player.accessories?.[i] ?? null,
  );
  const prefixes: (ItemPrefixId | null)[] = Array.from(
    { length: ACCESSORY_SLOTS },
    (_, i) => player.accessoryPrefixes?.[i] ?? null,
  );
  const dyes: (ItemId | null)[] = Array.from(
    { length: DYE_SLOTS },
    (_, i) => player.dyeSlots?.[i] ?? null,
  );
  return {
    equippedArmor: player.equippedArmor ?? null,
    equippedVanityArmor: player.equippedVanityArmor ?? null,
    accessories: acc,
    accessoryPrefixes: prefixes,
    dyeSlots: dyes,
  };
}

function applyLoadoutSnapshot(
  player: PlayerState,
  snapshot: PlayerLoadoutSnapshot,
): void {
  player.equippedArmor = snapshot.equippedArmor ?? null;
  player.equippedVanityArmor = snapshot.equippedVanityArmor ?? null;
  player.accessories = Array.from(
    { length: ACCESSORY_SLOTS },
    (_, i) => snapshot.accessories[i] ?? null,
  );
  player.accessoryPrefixes = Array.from(
    { length: ACCESSORY_SLOTS },
    (_, i) => snapshot.accessoryPrefixes[i] ?? null,
  );
  player.dyeSlots = Array.from(
    { length: DYE_SLOTS },
    (_, i) => snapshot.dyeSlots[i] ?? null,
  );
}

export function ensurePlayerLoadouts(player: PlayerState): PlayerLoadoutSnapshot[] {
  if (!player.loadouts) {
    player.loadouts = [
      captureCurrentLoadout(player),
      createEmptyLoadoutSnapshot(),
      createEmptyLoadoutSnapshot(),
    ];
  }
  while (player.loadouts.length < LOADOUT_COUNT) {
    player.loadouts.push(createEmptyLoadoutSnapshot());
  }
  if (
    player.activeLoadoutIndex !== 0 &&
    player.activeLoadoutIndex !== 1 &&
    player.activeLoadoutIndex !== 2
  ) {
    player.activeLoadoutIndex = 0;
  }
  return player.loadouts;
}

/**
 * Switches between the 3 equipment loadouts (0, 1, 2).
 * Saves the current armor/vanity/accessories/prefixes/dyes into the active slot
 * and restores the target loadout cleanly.
 */
export function switchPlayerLoadout(
  player: PlayerState,
  targetIndex: 0 | 1 | 2,
): boolean {
  if (targetIndex < 0 || targetIndex >= LOADOUT_COUNT) {
    return false;
  }
  const loadouts = ensurePlayerLoadouts(player);
  const currentIndex = player.activeLoadoutIndex ?? 0;
  if (currentIndex === targetIndex) {
    loadouts[currentIndex] = captureCurrentLoadout(player);
    return false;
  }

  loadouts[currentIndex] = captureCurrentLoadout(player);
  applyLoadoutSnapshot(player, loadouts[targetIndex]);
  player.activeLoadoutIndex = targetIndex;
  return true;
}

/**
 * Splits a stackable inventory slot into an empty slot (defaults to half, rounded down).
 * Returns the destination slot index, or -1 if splitting wasn't possible.
 */
export function splitInventoryStack(
  player: PlayerState,
  sourceIndex: number,
  splitAmount?: number,
): number {
  ensureInventoryCapacity(player);
  if (sourceIndex < 0 || sourceIndex >= player.inventory.length) return -1;
  const source = player.inventory[sourceIndex];
  if (!source || source.count <= 1 || source.prefix !== undefined) return -1;

  const emptyIndex = player.inventory.findIndex((s) => s === null);
  if (emptyIndex < 0) return -1;

  const requested =
    splitAmount !== undefined
      ? Math.floor(splitAmount)
      : Math.floor(source.count / 2);
  const take = Math.max(1, Math.min(source.count - 1, requested));

  source.count -= take;
  player.inventory[emptyIndex] = {
    itemId: source.itemId,
    count: take,
  };
  return emptyIndex;
}

export interface GuideRecipeLookupEntry {
  recipe: RecipeDef;
  resultName: string;
  stationLabel: string;
  ingredientsText: string;
}

const STATION_LABELS: Record<string, string> = {
  none: '徒手制作',
  workbench: '工作台',
  furnace: '熔炉',
  iron_anvil: '铁砧',
  mythril_anvil: '秘银砧',
  alchemy_table: '炼药台',
};

/**
 * Classic Terraria Guide "Crafting" lookup: given any material `ItemId`,
 * returns every recipe that consumes that item as an ingredient.
 */
export function queryGuideRecipesByMaterial(
  materialId: ItemId,
): GuideRecipeLookupEntry[] {
  const matches: GuideRecipeLookupEntry[] = [];
  for (const recipe of RECIPES) {
    const usesMaterial = recipe.ingredients.some(
      (ing) => ing.itemId === materialId,
    );
    if (!usesMaterial) continue;

    const stationKey =
      recipe.station ?? (recipe.requiresWorkbench ? 'workbench' : 'none');
    const resultName = ITEMS[recipe.result.itemId]?.name ?? recipe.result.itemId;
    const ingredientsText = recipe.ingredients
      .map((ing) => `${ITEMS[ing.itemId]?.name ?? ing.itemId}×${ing.count}`)
      .join(' + ');

    matches.push({
      recipe,
      resultName,
      stationLabel: STATION_LABELS[stationKey] ?? stationKey,
      ingredientsText,
    });
  }
  return matches;
}

/**
 * Formats a concise Chinese summary for the Guide dialogue / HUD panel.
 */
export function formatGuideMaterialLookupText(materialId: ItemId): string {
  const itemName = ITEMS[materialId]?.name ?? materialId;
  const entries = queryGuideRecipesByMaterial(materialId);
  if (entries.length === 0) {
    return `【${itemName}】目前不是任何配方的合成材料。`;
  }
  const preview = entries
    .slice(0, 6)
    .map(
      (e) =>
        `• ${e.resultName}×${e.recipe.result.count}（${e.stationLabel}：${e.ingredientsText}）`,
    )
    .join('\n');
  const extra =
    entries.length > 6 ? `\n…共可合成 ${entries.length} 种物品` : '';
  return `【向导配方查询 · ${itemName}】\n${preview}${extra}`;
}
