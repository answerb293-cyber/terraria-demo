import {
  ACCESSORY_SLOTS,
  AMMO_SLOTS,
  HOTBAR_SIZE,
  INVENTORY_SIZE,
  ITEMS,
  PLAYER_MAX_HP_CAP,
  STORAGE_CHEST_SIZE,
  TILE_SIZE,
} from '../constants';
import { TileType } from '../types';
import type {
  GameState,
  InventorySlot,
  ItemCategory,
  ItemId,
  ItemPrefixId,
  PlayerState,
  RecipeDef,
  StorageChestData,
  WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import {
  getNearbyStations,
  hasRequiredStation,
  shouldAlchemyTableSaveIngredient,
} from './CraftingStationSystem';
import {
  getAccessoryPrefixDefenseBonus,
  isReforgeableItem,
  maybeRollCraftedPrefix,
} from './ReforgeSystem';
import { isVanityEquippableItem } from './FurnitureAndVanitySystem';
import { getBastDefenseBonus } from './BuildingDepthSystem';
import { getFoodDefenseBonus } from './ClassWeaponsAndPotionsSystem';

type Inventory = PlayerState['inventory'];

export function cloneInventory(inventory: Inventory): Inventory {
  return inventory.map((slot) =>
    slot
      ? {
          itemId: slot.itemId,
          count: slot.count,
          ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
          ...(slot.favorited !== undefined ? { favorited: slot.favorited } : {}),
        }
      : null,
  );
}

export function addToInventory(
  inventory: Inventory,
  itemId: ItemId,
  count: number,
  prefix?: ItemPrefixId,
): number {
  if (!Number.isFinite(count) || count <= 0) {
    return 0;
  }

  const maxStack = Math.max(1, ITEMS[itemId].maxStack);
  let remaining = Math.floor(count);

  // Non-stackable prefixed gear is written one slot at a time. It must never
  // merge with an un-prefixed copy, otherwise the modifier would be lost.
  if (maxStack === 1 && prefix !== undefined) {
    for (let index = 0; index < inventory.length && remaining > 0; index += 1) {
      if (inventory[index]) {
        continue;
      }
      inventory[index] = { itemId, count: 1, prefix };
      remaining -= 1;
    }
    return remaining;
  }

  // Top up existing stacks first so the hotbar stays as compact as possible.
  // Only plain stackable slots may merge; prefixed slots are protected.
  if (maxStack > 1) {
    for (let index = 0; index < inventory.length && remaining > 0; index += 1) {
      const slot = inventory[index];
      if (
        !slot ||
        slot.prefix !== undefined ||
        slot.itemId !== itemId ||
        slot.count >= maxStack
      ) {
        continue;
      }
      const room = maxStack - slot.count;
      const added = Math.min(room, remaining);
      slot.count += added;
      remaining -= added;
    }
  }

  // Then consume empty slots from the start of the inventory.
  for (let index = 0; index < inventory.length && remaining > 0; index += 1) {
    if (inventory[index]) {
      continue;
    }
    const added = Math.min(maxStack, remaining);
    inventory[index] = { itemId, count: added };
    remaining -= added;
  }

  return remaining;
}

function countInInventory(inventory: Inventory, itemId: ItemId): number {
  let total = 0;
  for (const slot of inventory) {
    if (slot && slot.itemId === itemId) {
      total += slot.count;
    }
  }
  return total;
}

function removeFromInventory(inventory: Inventory, itemId: ItemId, count: number): boolean {
  if (!Number.isFinite(count) || count <= 0) {
    return true;
  }
  const amount = Math.floor(count);
  if (countInInventory(inventory, itemId) < amount) {
    return false;
  }

  let remaining = amount;
  for (let index = 0; index < inventory.length && remaining > 0; index += 1) {
    const slot = inventory[index];
    if (!slot || slot.itemId !== itemId) {
      continue;
    }
    const taken = Math.min(slot.count, remaining);
    slot.count -= taken;
    remaining -= taken;
    if (slot.count <= 0) {
      inventory[index] = null;
    }
  }
  return true;
}

/**
 * Adds items to the player's inventory, stacking into existing slots before
 * filling empty ones. Returns the amount that could not be stored. Passing a
 * `prefix` keeps non-stackable gear as a distinct, unmergeable slot.
 */
export function addItem(
  player: PlayerState,
  itemId: ItemId,
  count: number,
  prefix?: ItemPrefixId,
): number {
  return addToInventory(player.inventory, itemId, count, prefix);
}

/**
 * Removes up to `count` items. The operation is all-or-nothing: when the player
 * does not own enough items nothing is removed and the function returns false.
 */
export function removeItem(player: PlayerState, itemId: ItemId, count: number): boolean {
  return removeFromInventory(player.inventory, itemId, count);
}

export function countItem(player: PlayerState, itemId: ItemId): number {
  return countInInventory(player.inventory, itemId);
}

/**
 * Display order for the backpack sorter. The hotbar is never reordered, so
 * this only needs to describe the categories the player expects to find in
 * the main inventory. Categories outside the list (e.g. throwables) sort last.
 */
const CATEGORY_PRIORITY: Record<ItemCategory, number> = {
  weapon: 0,
  bow: 1,
  magic: 2,
  pickaxe: 3,
  tool: 4,
  armor: 5,
  vanity: 6,
  accessory: 6,
  summon: 7,
  consumable: 8,
  ammo: 9,
  material: 10,
  block: 11,
  wall: 12,
  throwable: 13,
};

function compareBackpackSlots(a: InventorySlot, b: InventorySlot): number {
  const categoryDiff =
    CATEGORY_PRIORITY[ITEMS[a.itemId].category] -
    CATEGORY_PRIORITY[ITEMS[b.itemId].category];
  if (categoryDiff !== 0) {
    return categoryDiff;
  }
  if (a.itemId !== b.itemId) {
    return a.itemId < b.itemId ? -1 : 1;
  }
  return b.count - a.count;
}

function slotSignature(slot: InventorySlot | null): string {
  if (!slot || slot.count <= 0) {
    return '-';
  }
  return `${slot.itemId}:${slot.count}:${slot.prefix ?? ''}:${slot.favorited === true ? '1' : '0'}`;
}

/**
 * Tidies the backpack (slots 9..35) by merging duplicate un-prefixed stacks and
 * sorting by category, item id and stack size. Favourited slots keep their
 * exact position and contents, and every equipment prefix is preserved.
 * Slots 0..8 (the hotbar) are untouched. Returns whether anything changed.
 */
export function sortPlayerInventory(player: PlayerState): boolean {
  const inventory = player.inventory;
  const end = Math.min(INVENTORY_SIZE, inventory.length);
  if (end <= HOTBAR_SIZE) {
    return false;
  }

  const before: string[] = [];
  const merged: InventorySlot[] = [];
  const totals = new Map<ItemId, number>();
  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    const slot = inventory[index];
    before.push(slotSignature(slot));
    if (!slot || slot.count <= 0 || slot.favorited === true) {
      continue;
    }

    const maxStack = Math.max(1, ITEMS[slot.itemId].maxStack);
    if (slot.prefix === undefined && maxStack > 1) {
      totals.set(slot.itemId, (totals.get(slot.itemId) ?? 0) + slot.count);
      continue;
    }

    // Preserve prefixed gear (and non-stackable equipment) as its own slot.
    merged.push({
      itemId: slot.itemId,
      count: slot.count,
      ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
    });
  }

  for (const [itemId, total] of totals) {
    const maxStack = Math.max(1, ITEMS[itemId].maxStack);
    let remaining = Math.floor(total);
    while (remaining > 0) {
      const count = Math.min(maxStack, remaining);
      merged.push({ itemId, count });
      remaining -= count;
    }
  }
  merged.sort(compareBackpackSlots);

  let cursor = 0;
  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    if (inventory[index]?.favorited === true) {
      continue;
    }
    inventory[index] = merged[cursor] ?? null;
    cursor += 1;
  }

  const after: string[] = [];
  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    after.push(slotSignature(inventory[index]));
  }
  return before.join('|') !== after.join('|');
}

/** True when a workbench tile sits within four tiles of the player's centre. */
export function isNearWorkbench(world: WorldData, player: PlayerState): boolean {
  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const radius = 4;

  for (let ty = centerTy - radius; ty <= centerTy + radius; ty += 1) {
    for (let tx = centerTx - radius; tx <= centerTx + radius; tx += 1) {
      if (getTile(world, tx, ty) === TileType.Workbench) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks ingredients, station proximity and whether the crafted result fits.
 * The inventory is simulated on a copy so this function never mutates state.
 */
export function canCraft(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
): boolean {
  if (!hasRequiredStation(world, player, recipe)) {
    return false;
  }

  const simulated = cloneInventory(player.inventory);
  for (const ingredient of recipe.ingredients) {
    if (!removeFromInventory(simulated, ingredient.itemId, ingredient.count)) {
      return false;
    }
  }

  return addToInventory(simulated, recipe.result.itemId, recipe.result.count) === 0;
}

export interface CraftRecipeOptions {
  rng?: () => number;
  skipRandomPrefix?: boolean;
}

export interface CraftRecipeDetailedResult {
  ok: boolean;
  alchemySaved: boolean;
  craftedPrefix?: ItemPrefixId;
}

interface IngredientDeduction {
  itemId: ItemId;
  count: number;
}

/**
 * Applies the alchemy-table saving rule to the recipe's ingredient costs.
 * When a saving roll succeeds, the first ingredient with more than one unit
 * costs only half as much (rounded up on the saved side, at least one saved).
 * Recipes whose ingredients are all single units skip the first one entirely.
 */
function computeIngredientDeductions(
  recipe: RecipeDef,
  alchemySaved: boolean,
): IngredientDeduction[] {
  const deductions: IngredientDeduction[] = recipe.ingredients.map((ingredient) => ({
    itemId: ingredient.itemId,
    count: Math.max(0, Math.floor(ingredient.count)),
  }));

  if (!alchemySaved) {
    return deductions;
  }

  const stackableIndex = deductions.findIndex((ingredient) => ingredient.count > 1);
  if (stackableIndex !== -1) {
    const original = deductions[stackableIndex].count;
    const saved = Math.max(1, Math.ceil(original / 2));
    deductions[stackableIndex].count = Math.max(1, original - saved);
  } else if (deductions.length > 0) {
    deductions[0].count = 0;
  }

  return deductions;
}

/**
 * Crafts a recipe and returns detailed information about the alchemy saving and
 * any random prefix rolled for the freshly crafted equipment.
 */
export function craftRecipeDetailed(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
  options?: CraftRecipeOptions,
): CraftRecipeDetailedResult {
  const rng = options?.rng ?? Math.random;
  const stations = getNearbyStations(world, player);
  if (!hasRequiredStation(world, player, recipe, stations)) {
    return { ok: false, alchemySaved: false };
  }

  // Keep Terraria's crafting contract: the full recipe must be affordable.
  // The alchemy table then refunds part of the cost during deduction.
  const affordable = cloneInventory(player.inventory);
  for (const ingredient of recipe.ingredients) {
    if (!removeFromInventory(affordable, ingredient.itemId, ingredient.count)) {
      return { ok: false, alchemySaved: false };
    }
  }

  const alchemySaved = shouldAlchemyTableSaveIngredient(recipe, stations, rng);
  const deductions = computeIngredientDeductions(recipe, alchemySaved);
  const simulated = cloneInventory(player.inventory);

  for (const deduction of deductions) {
    if (
      deduction.count > 0 &&
      !removeFromInventory(simulated, deduction.itemId, deduction.count)
    ) {
      return { ok: false, alchemySaved: false };
    }
  }

  const resultItem = ITEMS[recipe.result.itemId];
  let craftedPrefix: ItemPrefixId | undefined;
  if (
    resultItem.maxStack === 1 &&
    isReforgeableItem(recipe.result.itemId) &&
    options?.skipRandomPrefix !== true
  ) {
    craftedPrefix = maybeRollCraftedPrefix(recipe.result.itemId, rng);
  }

  const leftover = addToInventory(
    simulated,
    recipe.result.itemId,
    recipe.result.count,
    craftedPrefix,
  );
  if (leftover !== 0) {
    return { ok: false, alchemySaved: false };
  }

  // Commit the fully validated simulation atomically to the real inventory.
  for (let index = 0; index < player.inventory.length; index += 1) {
    player.inventory[index] = simulated[index] ?? null;
  }

  return {
    ok: true,
    alchemySaved,
    ...(craftedPrefix !== undefined ? { craftedPrefix } : {}),
  };
}

export function craftRecipe(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
  options?: CraftRecipeOptions,
): boolean {
  return craftRecipeDetailed(world, player, recipe, options).ok;
}

export function getPlayerDefense(player: PlayerState): number {
  const armorDef = player.equippedArmor ? (ITEMS[player.equippedArmor].defense ?? 0) : 0;
  const blessingDef = (player.dryadBlessingTimer ?? 0) > 0 ? 8 : 0;
  const ironskinDef = (player.buffs?.ironskinTimer ?? 0) > 0 ? 8 : 0;
  let accessoryDef = 0;
  for (const accessory of player.accessories ?? []) {
    if (!accessory) {
      continue;
    }
    // v2.20.0: every accessory contributes its declared defenseBonus. Legacy
    // accessories that only used `defense` (mining helmet, silk cloak, cobalt
    // shield, sun stone...) keep working through the fallback.
    accessoryDef +=
      ITEMS[accessory].defenseBonus ?? ITEMS[accessory].defense ?? 0;
  }
  return (
    armorDef +
    blessingDef +
    ironskinDef +
    accessoryDef +
    getAccessoryPrefixDefenseBonus(player) +
    getBastDefenseBonus(player) +
    getFoodDefenseBonus(player)
  );
}

/**
 * Equips the armour in `slotIndex`. Any previously worn armour is swapped back
 * into that same slot (or added to the inventory if the slot cannot hold it).
 */
export function equipArmor(player: PlayerState, slotIndex: number): boolean {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const item = ITEMS[slot.itemId];
  if (item.category !== 'armor') {
    return false;
  }

  const previous = player.equippedArmor;
  player.equippedArmor = slot.itemId;

  if (slot.count > 1) {
    slot.count -= 1;
    if (previous) {
      addItem(player, previous, 1);
    }
  } else {
    player.inventory[slotIndex] = previous
      ? { itemId: previous, count: 1 }
      : null;
  }

  return true;
}

/**
 * Equips a cosmetic vanity look from `slotIndex`. Both dedicated `vanity`
 * outfits and regular `armor` pieces are accepted so the player can transmog
 * any appearance, but this never touches `equippedArmor`: real defense is
 * preserved. Any previously worn vanity piece goes back into the same slot, or
 * into the backpack when the source slot still held a spare copy.
 */
export function equipVanityArmor(player: PlayerState, slotIndex: number): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const itemId = slot.itemId;
  if (!isVanityEquippableItem(itemId)) {
    return false;
  }

  const previous = player.equippedVanityArmor ?? null;
  if (previous !== null) {
    if (slot.count > 1) {
      // The worn piece has nowhere to go in-place, so it must fit the backpack
      // before we consume the stack. addItem only merges plain stackable slots,
      // which an armor/vanity item never is.
      if (addItem(player, previous, 1) !== 0) {
        return false;
      }
      slot.count -= 1;
    } else {
      player.inventory[slotIndex] = { itemId: previous, count: 1 };
    }
  } else if (slot.count > 1) {
    slot.count -= 1;
  } else {
    player.inventory[slotIndex] = null;
  }

  player.equippedVanityArmor = itemId;
  return true;
}

/**
 * Removes the equipped vanity appearance and returns it to the backpack. When
 * the backpack is full the vanity piece stays equipped and `false` is returned.
 */
export function unequipVanityArmor(player: PlayerState): boolean {
  const vanity = player.equippedVanityArmor;
  if (vanity === null || vanity === undefined) {
    return false;
  }

  if (addItem(player, vanity, 1) !== 0) {
    return false;
  }
  player.equippedVanityArmor = null;
  return true;
}

/**
 * Consumes one healing item and returns the actual amount healed. A player at
 * full health is not healed and the item is not consumed.
 */
export function consumeHealingItem(player: PlayerState, slotIndex: number): number {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
    return 0;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return 0;
  }

  const healAmount = ITEMS[slot.itemId].healAmount ?? 0;
  if (healAmount <= 0 || player.hp >= player.maxHp) {
    return 0;
  }

  const healed = Math.min(healAmount, player.maxHp - player.hp);
  player.hp += healed;
  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }
  return healed;
}

/**
 * Ensures `player.accessories` is a five-entry array. Existing entries are
 * preserved, missing entries are filled with `null` and extras are dropped.
 * Legacy three-slot saves therefore expand in place without losing gear.
 */
export function ensureAccessories(player: PlayerState): (ItemId | null)[] {
  if (player.accessories && player.accessories.length === ACCESSORY_SLOTS) {
    return player.accessories;
  }

  const accessories: (ItemId | null)[] = [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    accessories.push(player.accessories?.[index] ?? null);
  }
  player.accessories = accessories;
  return accessories;
}

/**
 * Ensures `player.ammoSlots` is a four-entry array, migrating legacy saves
 * (which never had an independent ammo bar) to empty slots.
 */
export function ensureAmmoSlots(
  player: PlayerState,
): (InventorySlot | null)[] {
  if (player.ammoSlots && player.ammoSlots.length === AMMO_SLOTS) {
    return player.ammoSlots;
  }

  const slots: (InventorySlot | null)[] = [];
  for (let index = 0; index < AMMO_SLOTS; index += 1) {
    slots.push(player.ammoSlots?.[index] ?? null);
  }
  player.ammoSlots = slots;
  return slots;
}

/**
 * Moves a whole ammo stack from the backpack into the first empty independent
 * ammo slot. Returns false for non-ammo items or when the bar is full.
 */
export function equipAmmoSlot(
  player: PlayerState,
  inventorySlotIndex: number,
): boolean {
  if (
    !Number.isInteger(inventorySlotIndex) ||
    inventorySlotIndex < 0 ||
    inventorySlotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[inventorySlotIndex];
  if (!slot || slot.count <= 0 || ITEMS[slot.itemId].category !== 'ammo') {
    return false;
  }

  const ammoSlots = ensureAmmoSlots(player);
  const emptyIndex = ammoSlots.indexOf(null);
  if (emptyIndex === -1) {
    return false;
  }

  ammoSlots[emptyIndex] = {
    itemId: slot.itemId,
    count: slot.count,
    ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
  };
  player.inventory[inventorySlotIndex] = null;
  return true;
}

/**
 * Moves an independent ammo stack back into the backpack. When only part of
 * the stack fits, the remainder stays in the ammo bar.
 */
export function unequipAmmoSlot(
  player: PlayerState,
  ammoSlotIndex: number,
): boolean {
  if (
    !Number.isInteger(ammoSlotIndex) ||
    ammoSlotIndex < 0 ||
    ammoSlotIndex >= AMMO_SLOTS
  ) {
    return false;
  }

  const ammoSlots = ensureAmmoSlots(player);
  const slot = ammoSlots[ammoSlotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const remaining = addItem(
    player,
    slot.itemId,
    slot.count,
    slot.prefix,
  );
  if (remaining >= slot.count) {
    return false;
  }
  if (remaining > 0) {
    slot.count = remaining;
  } else {
    ammoSlots[ammoSlotIndex] = null;
  }
  return true;
}

/** Counts an ammo item across both the independent bar and the backpack. */
export function countAmmo(player: PlayerState, itemId: ItemId): number {
  let total = countInInventory(player.inventory, itemId);
  for (const slot of player.ammoSlots ?? []) {
    if (slot && slot.itemId === itemId) {
      total += slot.count;
    }
  }
  return total;
}

export function hasAccessory(player: PlayerState, itemId: ItemId): boolean {
  return ensureAccessories(player).includes(itemId);
}

/**
 * Ensures `player.accessoryPrefixes` has exactly one entry per accessory slot.
 * Existing prefixes are preserved and missing entries become `null`.
 */
export function ensureAccessoryPrefixes(
  player: PlayerState,
): (ItemPrefixId | null)[] {
  if (
    player.accessoryPrefixes &&
    player.accessoryPrefixes.length === ACCESSORY_SLOTS
  ) {
    return player.accessoryPrefixes;
  }

  const prefixes: (ItemPrefixId | null)[] = [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    prefixes.push(player.accessoryPrefixes?.[index] ?? null);
  }
  player.accessoryPrefixes = prefixes;
  return prefixes;
}

/** Simulates removing the selected item and returning `returned` in its place. */
function canReturnAccessory(
  player: PlayerState,
  slotIndex: number,
  returned: ItemId,
  returnedPrefix?: ItemPrefixId,
): boolean {
  const simulated = cloneInventory(player.inventory);
  const slot = simulated[slotIndex];
  if (!slot) {
    return false;
  }
  if (slot.count > 1) {
    slot.count -= 1;
  } else {
    simulated[slotIndex] = null;
  }
  return addToInventory(simulated, returned, 1, returnedPrefix) === 0;
}

/**
 * Equips the accessory in `slotIndex`. Empty accessory slots are filled first;
 * when all three slots are occupied the first slot is swapped back into the
 * inventory. Equipping a duplicate accessory is rejected. The accessory's
 * prefix travels with it in both directions.
 */
export function equipAccessory(player: PlayerState, slotIndex: number): boolean {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const itemId = slot.itemId;
  if (ITEMS[itemId].category !== 'accessory') {
    return false;
  }

  const accessories = ensureAccessories(player);
  if (accessories.includes(itemId)) {
    return false;
  }

  const prefixes = ensureAccessoryPrefixes(player);
  const incomingPrefix = slot.prefix ?? null;

  const emptyIndex = accessories.indexOf(null);
  if (emptyIndex === -1) {
    const previous = accessories[0];
    if (previous === null) {
      return false;
    }
    const previousPrefix = prefixes[0] ?? null;
    if (
      !canReturnAccessory(
        player,
        slotIndex,
        previous,
        previousPrefix ?? undefined,
      )
    ) {
      return false;
    }

    if (slot.count > 1) {
      slot.count -= 1;
    } else {
      player.inventory[slotIndex] = null;
    }
    accessories[0] = itemId;
    prefixes[0] = incomingPrefix;

    const leftover = addItem(
      player,
      previous,
      1,
      previousPrefix ?? undefined,
    );
    if (leftover > 0) {
      // Defensive rollback; canReturnAccessory makes this unreachable.
      accessories[0] = previous;
      prefixes[0] = previousPrefix;
      if (player.inventory[slotIndex] === null) {
        player.inventory[slotIndex] = {
          itemId,
          count: 1,
          ...(incomingPrefix !== null ? { prefix: incomingPrefix } : {}),
        };
      } else {
        addItem(player, itemId, 1, incomingPrefix ?? undefined);
      }
      return false;
    }
    return true;
  }

  if (slot.count > 1) {
    slot.count -= 1;
  } else {
    player.inventory[slotIndex] = null;
  }
  accessories[emptyIndex] = itemId;
  prefixes[emptyIndex] = incomingPrefix;
  return true;
}

/** Moves an equipped accessory and its prefix back into the inventory. */
export function unequipAccessory(player: PlayerState, accIndex: number): boolean {
  if (!Number.isInteger(accIndex) || accIndex < 0 || accIndex >= ACCESSORY_SLOTS) {
    return false;
  }

  const accessories = ensureAccessories(player);
  const itemId = accessories[accIndex];
  if (itemId === null) {
    return false;
  }

  const prefixes = ensureAccessoryPrefixes(player);
  const prefix = prefixes[accIndex] ?? null;
  if (addItem(player, itemId, 1, prefix ?? undefined) !== 0) {
    return false;
  }
  accessories[accIndex] = null;
  prefixes[accIndex] = null;
  return true;
}

/**
 * Consumes one life crystal, permanently raising max HP by 20 (capped at 200)
 * and healing 20 HP. At the cap the crystal is left untouched.
 */
export function consumeLifeCrystal(player: PlayerState, slotIndex: number): boolean {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0 || slot.itemId !== 'life_crystal') {
    return false;
  }
  if (player.maxHp >= PLAYER_MAX_HP_CAP) {
    return false;
  }

  player.maxHp = Math.min(PLAYER_MAX_HP_CAP, player.maxHp + 20);
  player.hp = Math.min(player.maxHp, player.hp + 20);
  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }
  return true;
}

/**
 * Opens the unopened chest at `(tx, ty)`, transferring every entry into the
 * player's inventory and turning the tile into air. Returns the loot that was
 * on offer, or `null` when there is no unopened chest there.
 */
export function openChestAt(
  world: WorldData,
  player: PlayerState,
  tx: number,
  ty: number,
): { itemId: ItemId; count: number }[] | null {
  const chest =
    world.chests?.find(
      (entry) => entry.tx === tx && entry.ty === ty && !entry.opened,
    ) ??
    world.ecologyChests?.find(
      (entry) => entry.tx === tx && entry.ty === ty && !entry.opened,
    );
  if (!chest) {
    return null;
  }

  const loot = chest.items.map((entry) => ({
    itemId: entry.itemId,
    count: entry.count,
  }));
  for (const entry of chest.items) {
    addItem(player, entry.itemId, entry.count);
  }
  chest.opened = true;
  setTile(world, tx, ty, TileType.Air);
  return loot;
}

/**
 * Flips the favourite lock on an occupied inventory slot and returns the new
 * state. Empty or invalid slots return false.
 */
export function toggleSlotFavorite(player: PlayerState, slotIndex: number): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  slot.favorited = slot.favorited !== true;
  return slot.favorited;
}

export function isSlotFavorited(player: PlayerState, slotIndex: number): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }
  return player.inventory[slotIndex]?.favorited === true;
}

/**
 * Moves the whole stack in `slotIndex` into the player's trash slot, replacing
 * whatever was there before. Favourited stacks are protected from accidental
 * deletion. Returns false when the slot is invalid, empty or locked.
 */
export function trashInventorySlot(
  player: PlayerState,
  slotIndex: number,
): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0 || slot.favorited === true) {
    return false;
  }

  player.trashSlot = {
    itemId: slot.itemId,
    count: slot.count,
    ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
  };
  player.inventory[slotIndex] = null;
  return true;
}

/**
 * Attempts to undo a trash action by returning the trashed stack to the
 * inventory. A partial restore keeps the leftover items in the trash slot.
 */
export function restoreTrashSlot(player: PlayerState): boolean {
  const trashSlot = player.trashSlot;
  if (!trashSlot) {
    return false;
  }

  const remaining = addItem(
    player,
    trashSlot.itemId,
    trashSlot.count,
    trashSlot.prefix,
  );
  if (remaining === 0) {
    player.trashSlot = null;
    return true;
  }
  if (remaining >= trashSlot.count) {
    return false;
  }

  trashSlot.count = remaining;
  return true;
}

/** One successful quick-stack transfer, used for the flying-loot VFX trail. */
export interface QuickStackTransfer {
  itemId: ItemId;
  chestTx: number;
  chestTy: number;
  count: number;
}

/**
 * Quickly stacks backpack items (slots 9..35) into nearby storage chests that
 * already contain the same item id. Matching chest slots are topped up first;
 * any remainder may continue into empty chest slots. The hotbar is untouched.
 * `transfers` records each successful batch together with its destination chest
 * coordinates so the renderer can draw a loot trail.
 */
export function quickStackToNearbyChests(
  state: GameState,
  maxDistanceTiles = 10,
): {
  movedItems: number;
  affectedChests: number;
  transfers: QuickStackTransfer[];
} {
  const chests = state.world.storageChests;
  if (!chests || chests.length === 0) {
    return { movedItems: 0, affectedChests: 0, transfers: [] };
  }

  const player = state.player;
  const inventory = player.inventory;
  const end = Math.min(INVENTORY_SIZE, inventory.length);
  if (end <= HOTBAR_SIZE) {
    return { movedItems: 0, affectedChests: 0, transfers: [] };
  }

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  const maxDistance = Math.max(0, maxDistanceTiles) * TILE_SIZE;
  const maxDistanceSq = maxDistance * maxDistance;

  const nearby = chests
    .map((chest, index) => {
      const chestX = chest.tx * TILE_SIZE + TILE_SIZE / 2;
      const chestY = chest.ty * TILE_SIZE + TILE_SIZE / 2;
      const dx = chestX - centerX;
      const dy = chestY - centerY;
      return { chest, index, distanceSq: dx * dx + dy * dy };
    })
    .filter((entry) => entry.distanceSq <= maxDistanceSq)
    .sort((a, b) => a.distanceSq - b.distanceSq || a.index - b.index);

  if (nearby.length === 0) {
    return { movedItems: 0, affectedChests: 0, transfers: [] };
  }

  let movedItems = 0;
  const affected = new Set<StorageChestData>();
  const transfers: QuickStackTransfer[] = [];

  for (let invIndex = HOTBAR_SIZE; invIndex < end; invIndex += 1) {
    const slot = inventory[invIndex];
    if (!slot || slot.count <= 0) {
      continue;
    }

    // Favourited stacks are locked in place. Prefixed gear is skipped as well
    // so quick-stacking can never fold a modifier into a plain chest stack.
    if (slot.favorited === true || slot.prefix !== undefined) {
      continue;
    }

    const itemId = slot.itemId;
    const maxStack = Math.max(1, ITEMS[itemId].maxStack);
    let remaining = slot.count;

    for (const { chest } of nearby) {
      if (remaining <= 0) {
        break;
      }

      // Only chests that already stock this exact item are eligible; empty
      // slots are merely overflow space for an item the chest already holds.
      const hasMatching = chest.slots.some(
        (chestSlot) =>
          chestSlot !== null && chestSlot.count > 0 && chestSlot.itemId === itemId,
      );
      if (!hasMatching) {
        continue;
      }

      const before = remaining;
      for (const chestSlot of chest.slots) {
        if (remaining <= 0) {
          break;
        }
        if (!chestSlot || chestSlot.itemId !== itemId) {
          continue;
        }
        const room = maxStack - chestSlot.count;
        if (room <= 0) {
          continue;
        }
        const added = Math.min(room, remaining);
        chestSlot.count += added;
        remaining -= added;
      }

      for (let chestIndex = 0; chestIndex < chest.slots.length && remaining > 0; chestIndex += 1) {
        if (chest.slots[chestIndex]) {
          continue;
        }
        const added = Math.min(maxStack, remaining);
        chest.slots[chestIndex] = { itemId, count: added };
        remaining -= added;
      }

      const moved = before - remaining;
      if (moved > 0) {
        movedItems += moved;
        affected.add(chest);
        transfers.push({
          itemId,
          chestTx: chest.tx,
          chestTy: chest.ty,
          count: moved,
        });
      }
    }

    if (remaining <= 0) {
      inventory[invIndex] = null;
    } else {
      slot.count = remaining;
    }
  }

  return { movedItems, affectedChests: affected.size, transfers };
}

/**
 * Returns the storage chest at `(tx, ty)`, creating an empty 20-slot chest when
 * none exists. `world.storageChests` is initialised on demand.
 */
export function getOrCreateStorageChest(
  world: WorldData,
  tx: number,
  ty: number,
): StorageChestData {
  if (!world.storageChests) {
    world.storageChests = [];
  }

  const existing = world.storageChests.find(
    (chest) => chest.tx === tx && chest.ty === ty,
  );
  if (existing) {
    return existing;
  }

  const chest: StorageChestData = {
    tx,
    ty,
    slots: Array.from(
      { length: STORAGE_CHEST_SIZE },
      (): InventorySlot | null => null,
    ),
  };
  world.storageChests.push(chest);
  return chest;
}

export function findStorageChest(
  world: WorldData,
  tx: number,
  ty: number,
): StorageChestData | null {
  return (
    world.storageChests?.find(
      (chest) => chest.tx === tx && chest.ty === ty,
    ) ?? null
  );
}

export function isStorageChestEmpty(chest: StorageChestData): boolean {
  return chest.slots.every((slot) => !slot || slot.count <= 0);
}

export function removeStorageChest(
  world: WorldData,
  tx: number,
  ty: number,
): void {
  if (!world.storageChests) {
    return;
  }

  const index = world.storageChests.findIndex(
    (chest) => chest.tx === tx && chest.ty === ty,
  );
  if (index >= 0) {
    world.storageChests.splice(index, 1);
  }
}

/**
 * Moves as much as possible from an inventory slot into the chest, stacking
 * into matching chest slots before using empty ones. Returns true when at least
 * one item was deposited.
 */
export function depositToChest(
  player: PlayerState,
  chest: StorageChestData,
  invSlotIndex: number,
): boolean {
  if (
    !Number.isInteger(invSlotIndex) ||
    invSlotIndex < 0 ||
    invSlotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[invSlotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const remaining = addToInventory(
    chest.slots,
    slot.itemId,
    slot.count,
    slot.prefix,
  );
  if (remaining >= slot.count) {
    return false;
  }

  if (remaining > 0) {
    slot.count = remaining;
  } else {
    player.inventory[invSlotIndex] = null;
  }
  return true;
}

/**
 * Moves as much as possible from a chest slot into the player's inventory.
 * Returns true when at least one item was withdrawn.
 */
export function withdrawFromChest(
  player: PlayerState,
  chest: StorageChestData,
  chestSlotIndex: number,
): boolean {
  if (
    !Number.isInteger(chestSlotIndex) ||
    chestSlotIndex < 0 ||
    chestSlotIndex >= chest.slots.length
  ) {
    return false;
  }

  const slot = chest.slots[chestSlotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const remaining = addToInventory(
    player.inventory,
    slot.itemId,
    slot.count,
    slot.prefix,
  );
  if (remaining >= slot.count) {
    return false;
  }

  if (remaining > 0) {
    slot.count = remaining;
  } else {
    chest.slots[chestSlotIndex] = null;
  }
  return true;
}

/**
 * One-click "deposit all": moves every unlocked backpack stack (slots 9..35)
 * into the chest. The hotbar and favourited slots are never touched. Matching
 * plain stacks are topped up first, then empty chest slots are filled; gear
 * with a prefix always occupies its own slot so the modifier is preserved.
 * Returns the total number of transferred items.
 */
export function depositAllToChest(
  state: GameState,
  chest: StorageChestData,
): number {
  const inventory = state.player.inventory;
  const end = Math.min(INVENTORY_SIZE, inventory.length);
  let transferred = 0;

  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    const slot = inventory[index];
    if (!slot || slot.count <= 0 || slot.favorited === true) {
      continue;
    }

    const original = slot.count;
    const remaining = addToInventory(
      chest.slots,
      slot.itemId,
      original,
      slot.prefix,
    );
    const moved = original - remaining;
    if (moved <= 0) {
      continue;
    }

    transferred += moved;
    if (remaining > 0) {
      slot.count = remaining;
    } else {
      inventory[index] = null;
    }
  }

  return transferred;
}

/**
 * One-click "loot all": withdraws every chest slot into the backpack, keeping
 * item prefixes intact. Returns the total number of retrieved items.
 */
export function lootAllFromChest(
  state: GameState,
  chest: StorageChestData,
): number {
  const inventory = state.player.inventory;
  let transferred = 0;

  for (let index = 0; index < chest.slots.length; index += 1) {
    const slot = chest.slots[index];
    if (!slot || slot.count <= 0) {
      continue;
    }

    const original = slot.count;
    const remaining = addToInventory(
      inventory,
      slot.itemId,
      original,
      slot.prefix,
    );
    const moved = original - remaining;
    if (moved <= 0) {
      continue;
    }

    transferred += moved;
    if (remaining > 0) {
      slot.count = remaining;
    } else {
      chest.slots[index] = null;
    }
  }

  return transferred;
}

/**
 * Tidies a storage chest by merging duplicate un-prefixed stacks and sorting
 * the slots by category, item id and stack count. Prefixed equipment keeps its
 * own slot and is never folded into a plain stack. Returns whether the chest
 * layout changed.
 */
export function sortStorageChest(chest: StorageChestData): boolean {
  const before = chest.slots.map((slot) => slotSignature(slot));
  const merged: InventorySlot[] = [];
  const totals = new Map<ItemId, number>();

  for (const slot of chest.slots) {
    if (!slot || slot.count <= 0) {
      continue;
    }
    const maxStack = Math.max(1, ITEMS[slot.itemId].maxStack);
    if (slot.prefix === undefined && maxStack > 1) {
      totals.set(slot.itemId, (totals.get(slot.itemId) ?? 0) + slot.count);
      continue;
    }
    merged.push({
      itemId: slot.itemId,
      count: slot.count,
      ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
    });
  }

  for (const [itemId, total] of totals) {
    const maxStack = Math.max(1, ITEMS[itemId].maxStack);
    let remaining = Math.floor(total);
    while (remaining > 0) {
      const count = Math.min(maxStack, remaining);
      merged.push({ itemId, count });
      remaining -= count;
    }
  }
  merged.sort(compareBackpackSlots);

  for (let index = 0; index < chest.slots.length; index += 1) {
    chest.slots[index] = merged[index] ?? null;
  }

  const after = chest.slots.map((slot) => slotSignature(slot));
  return before.join('|') !== after.join('|');
}

/** Compatibility alias for the quick-stack action used by older call sites. */
export const quickStackToStorageChest = quickStackToNearbyChests;
