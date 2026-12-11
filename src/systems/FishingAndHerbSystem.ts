import { ITEMS, TILE_DEFS } from '../constants';
import type {
  AnglerQuestState,
  GameState,
  HerbKind,
  HerbPlotData,
  ItemId,
} from '../types';
import { TileType } from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';
import { addItem, countItem, removeItem } from './InventorySystem';

export interface AnglerQuestEntry {
  fishId: ItemId;
  fishName: string;
  biomeHint: string;
}

/** v2.23.0 deterministic four-fish daily quest rotation. */
export const ANGLER_QUEST_POOL: readonly AnglerQuestEntry[] = [
  {
    fishId: 'cloud_fish',
    fishName: ITEMS.cloud_fish.name,
    biomeHint: '天空或森林水面',
  },
  {
    fishId: 'slime_fish',
    fishName: ITEMS.slime_fish.name,
    biomeHint: '史莱姆出没的水域',
  },
  {
    fishId: 'crimson_tigerfish',
    fishName: ITEMS.crimson_tigerfish.name,
    biomeHint: '猩红之地水域',
  },
  {
    fishId: 'jungle_catfish',
    fishName: ITEMS.jungle_catfish.name,
    biomeHint: '丛林水域',
  },
];

const CRATE_IDS: readonly ItemId[] = [
  'wooden_crate',
  'iron_crate',
  'golden_crate',
  'ocean_crate',
];

const RARE_CRATE_ACCESSORIES: readonly ItemId[] = [
  'hermes_boots',
  'aglet',
  'shiny_red_balloon',
  'ice_skates',
  'lucky_horseshoe',
];

const VALID_HERB_KINDS: readonly HerbKind[] = [
  'daybloom',
  'moonglow',
  'blinkroot',
  'fireblossom',
];

const HERB_GROWTH_PER_SECOND = 0.1;

function isCrateId(itemId: ItemId): boolean {
  return CRATE_IDS.includes(itemId);
}

function isHerbKind(value: unknown): value is HerbKind {
  return (
    typeof value === 'string' &&
    (VALID_HERB_KINDS as readonly string[]).includes(value)
  );
}

function herbPlotKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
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

function consumeSlotItem(state: GameState, slotIndex: number): boolean {
  const player = state.player;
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
  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }
  return true;
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Opens any of the four fishing crates. Higher-tier crates roll better ore,
 * more coins and a much larger rare-accessory chance.
 */
export function openFishingCrate(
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
  if (!slot || slot.count <= 0 || !isCrateId(slot.itemId)) {
    return false;
  }

  const crateId = slot.itemId;
  if (!consumeSlotItem(state, slotIndex)) {
    return false;
  }

  const hardmode =
    state.hardmodeUnlocked === true || state.hardmodeOresBlessed === true;
  let coins = 35 + Math.floor(Math.random() * 31);
  let oreId: ItemId = 'iron_ore';
  let oreCount = randomInt(3, 7);
  let rareChance = 0.08;
  let potionCount = 1;

  if (crateId === 'iron_crate') {
    coins = randomInt(80, 125);
    oreId = hardmode && Math.random() < 0.45 ? 'mythril_ore' : 'iron_ore';
    oreCount = randomInt(5, 10);
    rareChance = 0.38;
    potionCount = 2;
  } else if (crateId === 'golden_crate') {
    coins = randomInt(150, 230);
    if (hardmode && Math.random() < 0.55) {
      oreId = 'adamantite_ore';
    } else {
      oreId = Math.random() < 0.65 ? 'gold_ore' : 'iron_ore';
    }
    oreCount = randomInt(6, 12);
    rareChance = 0.72;
    potionCount = 3;
  } else if (crateId === 'ocean_crate') {
    coins = randomInt(55, 95);
    oreId = 'gold_ore';
    oreCount = randomInt(3, 6);
    rareChance = 0.2;
    potionCount = 1;
  }

  player.coins = (player.coins ?? 0) + coins;
  addItem(player, oreId, oreCount);

  const potionId: ItemId =
    crateId === 'golden_crate'
      ? 'regen_potion'
      : Math.random() < 0.5
        ? 'healing_potion'
        : 'ironskin_potion';
  addItem(player, potionId, potionCount);

  if (crateId === 'ocean_crate') {
    addItem(player, 'coral', randomInt(2, 5));
    addItem(player, 'seashell', randomInt(1, 3));
  }

  let rarePrize: ItemId | null = null;
  if (Math.random() < rareChance) {
    rarePrize =
      RARE_CRATE_ACCESSORIES[
        Math.floor(Math.random() * RARE_CRATE_ACCESSORIES.length)
      ];
    addItem(player, rarePrize, 1);
  }

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  callbacks?.onSpawnParticle?.(centerX, centerY, '#fbbf24', 16);
  callbacks?.onFloatingText?.(centerX, player.y - 10, `+${coins} 金币`, '#fde047');

  const rareText = rarePrize
    ? `，并开出稀有饰品【${ITEMS[rarePrize].name}】`
    : '';
  announce(
    state,
    `打开${ITEMS[crateId].name}：获得 ${coins} 金币、${ITEMS[oreId].name} ×${oreCount}、${ITEMS[potionId].name} ×${potionCount}${rareText}！`,
    callbacks,
  );
  return true;
}

/** Returns the stable quest for the current in-game day. */
export function ensureDailyAnglerQuest(state: GameState): AnglerQuestState {
  const dayNumber = Math.max(1, Math.floor(state.time.dayCount));
  if (state.anglerQuest?.dayNumber === dayNumber) {
    return state.anglerQuest;
  }

  const entry =
    ANGLER_QUEST_POOL[(dayNumber - 1) % ANGLER_QUEST_POOL.length] ??
    ANGLER_QUEST_POOL[0];
  const quest: AnglerQuestState = {
    dayNumber,
    fishId: entry.fishId,
    fishName: entry.fishName,
    biomeHint: entry.biomeHint,
    completed: false,
  };
  state.anglerQuest = quest;
  return quest;
}

/**
 * Turns in today's quest fish if the player carries one. Every third completed
 * quest is guaranteed to award a golden crate instead of an iron crate.
 */
export function turnInAnglerQuest(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  // GameEngine refreshes the daily quest every frame; tolerate callers that
  // pre-seed an explicit quest object without touching time.dayCount.
  const quest = state.anglerQuest ?? ensureDailyAnglerQuest(state);
  if (quest.completed) {
    return false;
  }
  if (countItem(state.player, quest.fishId) <= 0) {
    return false;
  }
  if (!removeItem(state.player, quest.fishId, 1)) {
    return false;
  }

  quest.completed = true;
  state.anglerQuestsCompleted = (state.anglerQuestsCompleted ?? 0) + 1;
  const completed = state.anglerQuestsCompleted;
  const player = state.player;
  const coins = 120 + completed * 10;
  player.coins = (player.coins ?? 0) + coins;

  const crateId: ItemId =
    completed % 3 === 0 ? 'golden_crate' : 'iron_crate';
  addItem(player, crateId, 1);
  addItem(
    player,
    completed % 3 === 0 ? 'regen_potion' : 'healing_potion',
    2,
  );

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  callbacks?.onSpawnParticle?.(centerX, centerY, '#22d3ee', 18);
  callbacks?.onSpawnParticle?.(centerX, centerY, '#fde047', 12);
  callbacks?.onFloatingText?.(
    centerX,
    player.y - 12,
    '渔夫任务完成！',
    '#67e8f9',
  );
  announce(
    state,
    `渔夫任务完成！上交【${quest.fishName}】获得 ${coins} 金币、${ITEMS[crateId].name}与药水！累计完成 ${completed} 次。`,
    callbacks,
  );
  return true;
}

/**
 * Plants one herb seed above a planter box. The target tile must be air and the
 * tile directly below must be `TileType.PlanterBox`.
 */
export function plantHerbOnPlanter(
  state: GameState,
  tx: number,
  ty: number,
  preferredKind?: HerbKind,
): HerbPlotData | null {
  const world = state.world;
  if (
    !Number.isInteger(tx) ||
    !Number.isInteger(ty) ||
    tx < 0 ||
    ty < 1 ||
    tx >= world.width ||
    ty >= world.height
  ) {
    return null;
  }
  if (getTile(world, tx, ty) !== TileType.Air) {
    return null;
  }
  if (getTile(world, tx, ty + 1) !== TileType.PlanterBox) {
    return null;
  }
  const key = herbPlotKey(tx, ty);
  if (world.herbPlots?.[key]) {
    return null;
  }
  if (countItem(state.player, 'herb_seeds') <= 0) {
    return null;
  }
  if (!removeItem(state.player, 'herb_seeds', 1)) {
    return null;
  }

  const kind: HerbKind =
    preferredKind !== undefined && isHerbKind(preferredKind)
      ? preferredKind
      : 'daybloom';
  const plot: HerbPlotData = {
    tx,
    ty,
    kind,
    growth: 0,
    bloomed: false,
  };
  if (!world.herbPlots) {
    world.herbPlots = {};
  }
  world.herbPlots[key] = plot;
  setTile(world, tx, ty, TileType.HerbCrop);
  return plot;
}

/** Terraria-like bloom windows for the four alchemy herbs. */
export function isHerbBloomTime(kind: HerbKind, dayTime: number): boolean {
  switch (kind) {
    case 'daybloom':
      return dayTime < 0.55;
    case 'moonglow':
      return dayTime >= 0.6;
    case 'blinkroot':
      return true;
    case 'fireblossom':
      return (dayTime >= 0.48 && dayTime <= 0.66) || dayTime >= 0.92;
  }
}

/**
 * Advances every planted herb and returns the number currently mature and
 * blooming. Blooming is re-evaluated each tick so a crop closes outside its
 * preferred time window.
 */
export function updateHerbGrowth(state: GameState, dt: number): number {
  const plots = state.world.herbPlots;
  if (!plots || dt <= 0) {
    return 0;
  }

  let blooming = 0;
  for (const plot of Object.values(plots)) {
    if (getTile(state.world, plot.tx, plot.ty) !== TileType.HerbCrop) {
      continue;
    }
    plot.growth = Math.min(1, Math.max(0, plot.growth + dt * HERB_GROWTH_PER_SECOND));
    plot.bloomed =
      plot.growth >= 1 && isHerbBloomTime(plot.kind, state.time.dayTime);
    if (plot.bloomed) {
      blooming += 1;
    }
  }
  return blooming;
}

/**
 * Harvests a herb crop tile, clearing both tile and plot data. Mature crops
 * yield 2 herbs + 2 seeds (a self-sustaining loop); immature crops return one
 * seed so planting is never a total loss.
 */
export function harvestHerbCrop(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: CombatCallbacks,
): { herbId: ItemId; seedsReturned: number } | null {
  const world = state.world;
  if (
    !Number.isInteger(tx) ||
    !Number.isInteger(ty) ||
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height
  ) {
    return null;
  }
  if (getTile(world, tx, ty) !== TileType.HerbCrop) {
    return null;
  }

  const key = herbPlotKey(tx, ty);
  const plot = world.herbPlots?.[key];
  const kind: HerbKind = plot?.kind ?? 'daybloom';
  const mature = (plot?.growth ?? 0) >= 1 || plot?.bloomed === true;
  const herbId: ItemId = kind;
  const herbCount = mature ? 2 : 0;
  const seedsReturned = mature ? 2 : 1;

  if (herbCount > 0) {
    addItem(state.player, herbId, herbCount);
  }
  addItem(state.player, 'herb_seeds', seedsReturned);

  if (world.herbPlots) {
    delete world.herbPlots[key];
  }
  setTile(world, tx, ty, TileType.Air);

  const centerX = tx * 16 + 8;
  const centerY = ty * 16 + 8;
  callbacks?.onSpawnParticle?.(centerX, centerY, ITEMS[herbId].color, 12);
  callbacks?.onFloatingText?.(
    centerX,
    centerY - 8,
    mature
      ? `收获 ${ITEMS[herbId].name} ×2 + 种子 ×2`
      : '收获草药种子 ×1',
    mature ? '#bef264' : '#a3e635',
  );
  announce(
    state,
    mature
      ? `收获成熟的${ITEMS[herbId].name}：获得草药 ×2 与草药种子 ×2！`
      : '草药尚未成熟，只回收了 1 颗草药种子。',
    callbacks,
  );

  return { herbId, seedsReturned };
}

/** Exposed for save validation / tests without duplicating TILE_DEFS checks. */
export function isPlanterSurface(world: GameState['world'], tx: number, ty: number): boolean {
  const below = getTile(world, tx, ty + 1);
  return below === TileType.PlanterBox && TILE_DEFS[below].platform;
}
