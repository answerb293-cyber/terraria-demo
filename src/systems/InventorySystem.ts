import {
  ACCESSORY_SLOTS,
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
  PlayerState,
  RecipeDef,
  StorageChestData,
  WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';

type Inventory = PlayerState['inventory'];

function cloneInventory(inventory: Inventory): Inventory {
  return inventory.map((slot) =>
    slot ? { itemId: slot.itemId, count: slot.count } : null,
  );
}

function addToInventory(inventory: Inventory, itemId: ItemId, count: number): number {
  if (!Number.isFinite(count) || count <= 0) {
    return 0;
  }

  const maxStack = ITEMS[itemId].maxStack;
  let remaining = Math.floor(count);

  // Top up existing stacks first so the hotbar stays as compact as possible.
  for (let index = 0; index < inventory.length && remaining > 0; index += 1) {
    const slot = inventory[index];
    if (!slot || slot.itemId !== itemId || slot.count >= maxStack) {
      continue;
    }
    const room = maxStack - slot.count;
    const added = Math.min(room, remaining);
    slot.count += added;
    remaining -= added;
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
 * filling empty ones. Returns the amount that could not be stored.
 */
export function addItem(player: PlayerState, itemId: ItemId, count: number): number {
  return addToInventory(player.inventory, itemId, count);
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

/**
 * Tidies the backpack (slots 9..35) by merging duplicate stacks and sorting
 * by category, item id and stack size. Slots 0..8 (the hotbar) are untouched.
 * Returns whether anything actually changed.
 */
export function sortPlayerInventory(player: PlayerState): boolean {
  const inventory = player.inventory;
  const end = Math.min(INVENTORY_SIZE, inventory.length);
  if (end <= HOTBAR_SIZE) {
    return false;
  }

  const before: string[] = [];
  const totals = new Map<ItemId, number>();
  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    const slot = inventory[index];
    before.push(slot ? `${slot.itemId}:${slot.count}` : '-');
    if (!slot || slot.count <= 0) {
      continue;
    }
    totals.set(slot.itemId, (totals.get(slot.itemId) ?? 0) + slot.count);
  }

  const merged: InventorySlot[] = [];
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

  for (let offset = 0; offset < end - HOTBAR_SIZE; offset += 1) {
    inventory[HOTBAR_SIZE + offset] = merged[offset] ?? null;
  }

  const after: string[] = [];
  for (let index = HOTBAR_SIZE; index < end; index += 1) {
    const slot = inventory[index];
    after.push(slot ? `${slot.itemId}:${slot.count}` : '-');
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
 * Checks ingredients, workbench proximity and whether the crafted result fits.
 * The inventory is simulated on a copy so this function never mutates state.
 */
export function canCraft(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
): boolean {
  if (recipe.requiresWorkbench && !isNearWorkbench(world, player)) {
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

export function craftRecipe(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
): boolean {
  if (!canCraft(world, player, recipe)) {
    return false;
  }

  for (const ingredient of recipe.ingredients) {
    removeItem(player, ingredient.itemId, ingredient.count);
  }
  const leftover = addItem(player, recipe.result.itemId, recipe.result.count);
  return leftover === 0;
}

export function getPlayerDefense(player: PlayerState): number {
  const armorDef = player.equippedArmor ? (ITEMS[player.equippedArmor].defense ?? 0) : 0;
  const blessingDef = (player.dryadBlessingTimer ?? 0) > 0 ? 8 : 0;
  const ironskinDef = (player.buffs?.ironskinTimer ?? 0) > 0 ? 8 : 0;
  let accessoryDef = 0;
  for (const accessory of player.accessories ?? []) {
    if (accessory === 'mining_helmet') {
      accessoryDef += 2;
    } else if (accessory === 'silk_cloak') {
      accessoryDef += 3;
    }
  }
  return armorDef + blessingDef + ironskinDef + accessoryDef;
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
 * Ensures `player.accessories` is a three-entry array. Existing entries are
 * preserved, missing entries are filled with `null` and extras are dropped.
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

export function hasAccessory(player: PlayerState, itemId: ItemId): boolean {
  return ensureAccessories(player).includes(itemId);
}

/** Simulates removing the selected item and returning `returned` in its place. */
function canReturnAccessory(
  player: PlayerState,
  slotIndex: number,
  returned: ItemId,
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
  return addToInventory(simulated, returned, 1) === 0;
}

/**
 * Equips the accessory in `slotIndex`. Empty accessory slots are filled first;
 * when all three slots are occupied the first slot is swapped back into the
 * inventory. Equipping a duplicate accessory is rejected.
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

  const emptyIndex = accessories.indexOf(null);
  if (emptyIndex === -1) {
    const previous = accessories[0];
    if (previous === null) {
      return false;
    }
    if (!canReturnAccessory(player, slotIndex, previous)) {
      return false;
    }

    if (slot.count > 1) {
      slot.count -= 1;
    } else {
      player.inventory[slotIndex] = null;
    }
    accessories[0] = itemId;

    const leftover = addItem(player, previous, 1);
    if (leftover > 0) {
      // Defensive rollback; canReturnAccessory makes this unreachable.
      accessories[0] = previous;
      if (player.inventory[slotIndex] === null) {
        player.inventory[slotIndex] = { itemId, count: 1 };
      } else {
        addItem(player, itemId, 1);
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
  return true;
}

/** Moves an equipped accessory back into the inventory when there is room. */
export function unequipAccessory(player: PlayerState, accIndex: number): boolean {
  if (!Number.isInteger(accIndex) || accIndex < 0 || accIndex >= ACCESSORY_SLOTS) {
    return false;
  }

  const accessories = ensureAccessories(player);
  const itemId = accessories[accIndex];
  if (itemId === null) {
    return false;
  }

  if (addItem(player, itemId, 1) !== 0) {
    return false;
  }
  accessories[accIndex] = null;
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
  if (!world.chests) {
    return null;
  }

  const chest = world.chests.find(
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
 * Moves the whole stack in `slotIndex` into the player's trash slot, replacing
 * whatever was there before. Returns false when the slot is invalid or empty.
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
  if (!slot || slot.count <= 0) {
    return false;
  }

  player.trashSlot = { itemId: slot.itemId, count: slot.count };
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

  const remaining = addItem(player, trashSlot.itemId, trashSlot.count);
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

/**
 * Quickly stacks backpack items (slots 9..35) into nearby storage chests that
 * already contain the same item id. Matching chest slots are topped up first;
 * any remainder may continue into empty chest slots. The hotbar is untouched.
 */
export function quickStackToNearbyChests(
  state: GameState,
  maxDistanceTiles = 10,
): { movedItems: number; affectedChests: number } {
  const chests = state.world.storageChests;
  if (!chests || chests.length === 0) {
    return { movedItems: 0, affectedChests: 0 };
  }

  const player = state.player;
  const inventory = player.inventory;
  const end = Math.min(INVENTORY_SIZE, inventory.length);
  if (end <= HOTBAR_SIZE) {
    return { movedItems: 0, affectedChests: 0 };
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
    return { movedItems: 0, affectedChests: 0 };
  }

  let movedItems = 0;
  const affected = new Set<StorageChestData>();

  for (let invIndex = HOTBAR_SIZE; invIndex < end; invIndex += 1) {
    const slot = inventory[invIndex];
    if (!slot || slot.count <= 0) {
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
      }
    }

    if (remaining <= 0) {
      inventory[invIndex] = null;
    } else {
      slot.count = remaining;
    }
  }

  return { movedItems, affectedChests: affected.size };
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

  const remaining = addToInventory(chest.slots, slot.itemId, slot.count);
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

  const remaining = addToInventory(player.inventory, slot.itemId, slot.count);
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
