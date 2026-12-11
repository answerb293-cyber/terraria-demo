import { ITEMS } from '../constants';
import type {
  ItemCategory,
  ItemDef,
  ItemId,
  ItemPrefixId,
  RecipeDef,
} from '../types';
import {
  PREFIX_DEFS,
  describePrefixBonuses,
  formatPrefixedItemName,
  isValidPrefixForItem,
} from '../systems/ReforgeSystem';
import {
  STATION_META,
  getRecipeRequiredStation,
} from '../systems/CraftingStationSystem';

export type CraftFilterTab =
  | 'all'
  | 'craftable'
  | 'weapon'
  | 'gear'
  | 'consumable'
  | 'build';

export const CRAFT_FILTER_TABS: ReadonlyArray<{
  id: CraftFilterTab;
  label: string;
}> = [
  { id: 'all', label: '全部' },
  { id: 'craftable', label: '可合成' },
  { id: 'weapon', label: '武器' },
  { id: 'gear', label: '装备工具' },
  { id: 'consumable', label: '药水召唤' },
  { id: 'build', label: '建筑材料' },
];

const CATEGORY_LABELS: Record<ItemCategory, string> = {
  block: '方块',
  wall: '背景墙',
  pickaxe: '镐子',
  weapon: '近战武器',
  bow: '远程弓箭',
  magic: '魔法武器',
  ammo: '弹药',
  armor: '护甲',
  accessory: '饰品',
  tool: '工具',
  throwable: '投掷物',
  consumable: '消耗品',
  summon: '召唤物',
  material: '材料',
  vanity: '时装外观',
};

const CELESTIAL_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'zenith',
  'solar_eruption',
  'vortex_beater',
  'nebula_arcanum',
  'phantasm',
  'stardust_dragon_staff',
  'cosmic_car_key',
  'solar_wings',
  'celestial_sigil',
  'cultist_medallion',
  'luminite_bar',
  'solar_fragment',
  'vortex_fragment',
  'nebula_fragment',
  'stardust_fragment',
  'rod_of_harmony',
  'terrarian_yoyo',
]);

const HARDMODE_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'terra_blade',
  'influx_waver',
  'vampire_knives',
  'shadowflame_knife',
  'seedler',
  'excalibur',
  'hallowed_armor',
  'hallowed_bar',
  'optic_staff',
  'starfury',
  'treasure_bag',
  'angel_wings',
  'blood_tear',
  'goblin_standard',
  'martian_beacon',
  'pygmy_necklace',
  'lucky_horseshoe',
  'crystal_storm',
  'rainbow_rod',
  'soul_of_light',
  'mythril_anvil',
  'temple_key',
  'vital_crystal',
  'arcane_crystal',
  'ambrosia',
  'paladins_hammer',
  'dao_of_pow',
  'princess_dress',
]);

const MID_TIER_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'muramasa',
  'molten_sword',
  'molten_bow',
  'molten_armor',
  'bee_gun',
  'ice_blade',
  'mandible_blade',
  'blade_of_grass',
  'slime_staff',
  'forest_pylon',
  'snow_pylon',
  'desert_pylon',
  'jungle_pylon',
  'demonite_sword',
  'star_staff',
  'amazon_yoyo',
  'flamarang',
  'sunfury',
  'hero_outfit',
  'archaeologist_suit',
]);

/** Returns the concise Chinese label for an item category. */
export function getItemCategoryLabel(category: ItemCategory): string {
  return CATEGORY_LABELS[category];
}

/** Returns the rarity accent colour used by tooltips and inventory cards. */
export function getItemRarityColor(item: ItemDef): string {
  if (CELESTIAL_ITEMS.has(item.id)) {
    return '#38bdf8';
  }
  if (HARDMODE_ITEMS.has(item.id)) {
    return '#fde047';
  }
  if (MID_TIER_ITEMS.has(item.id)) {
    return '#c084fc';
  }
  if (item.category === 'vanity') {
    return '#f9a8d4';
  }
  if (
    item.category === 'consumable' ||
    item.category === 'accessory' ||
    item.category === 'summon' ||
    item.category === 'throwable'
  ) {
    return '#86efac';
  }
  return '#f1f5f9';
}

const SUMMON_STAFF_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'slime_staff',
  'optic_staff',
  'stardust_dragon_staff',
]);

/**
 * Whether a recipe matches the free-text search box: result name/id, any
 * ingredient name/id, or the required station's Chinese name.
 */
function recipeMatchesSearch(recipe: RecipeDef, query: string): boolean {
  const result = ITEMS[recipe.result.itemId];
  const station = STATION_META[getRecipeRequiredStation(recipe)];
  const haystack: string[] = [result.name, recipe.result.itemId, station.name];
  for (const ingredient of recipe.ingredients) {
    haystack.push(ITEMS[ingredient.itemId].name, ingredient.itemId);
  }
  return haystack.some((value) => value.toLowerCase().includes(query));
}

/** Whether a recipe belongs to the selected crafting filter tab. */
export function matchesCraftFilter(
  recipe: RecipeDef,
  tab: CraftFilterTab,
  craftable: boolean,
  searchQuery?: string,
): boolean {
  const query = searchQuery?.trim().toLowerCase() ?? '';
  if (query.length > 0 && !recipeMatchesSearch(recipe, query)) {
    return false;
  }

  if (tab === 'all') {
    return true;
  }
  if (tab === 'craftable') {
    return craftable;
  }

  const item = ITEMS[recipe.result.itemId];
  const cat = item.category;
  if (tab === 'weapon') {
    return (
      cat === 'weapon' ||
      cat === 'bow' ||
      cat === 'magic' ||
      cat === 'ammo' ||
      SUMMON_STAFF_IDS.has(item.id)
    );
  }
  if (tab === 'gear') {
    return (
      (cat === 'pickaxe' ||
        cat === 'armor' ||
        cat === 'accessory' ||
        cat === 'vanity' ||
        cat === 'tool') &&
      !SUMMON_STAFF_IDS.has(item.id)
    );
  }
  if (tab === 'consumable') {
    return cat === 'consumable' || cat === 'summon' || cat === 'throwable';
  }
  return cat === 'block' || cat === 'wall' || cat === 'material';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ItemTooltipOptions {
  prefix?: ItemPrefixId;
  favorited?: boolean;
}

/** Renders the compact dark-fantasy item tooltip card. */
export function renderItemTooltipHtml(
  itemId: ItemId,
  count?: number,
  extraHint?: string,
  options?: ItemTooltipOptions,
): string {
  const item = ITEMS[itemId];
  const rarityColor = getItemRarityColor(item);
  let prefix: ItemPrefixId | undefined;
  const candidatePrefix = options?.prefix;
  if (
    candidatePrefix !== undefined &&
    isValidPrefixForItem(itemId, candidatePrefix)
  ) {
    prefix = candidatePrefix;
  }
  const prefixDef = prefix !== undefined ? PREFIX_DEFS[prefix] : undefined;
  const nameColor = prefixDef?.color ?? rarityColor;
  const categoryLabel = escapeHtml(getItemCategoryLabel(item.category));
  const name = escapeHtml(
    prefix !== undefined ? formatPrefixedItemName(itemId, prefix) : item.name,
  );
  const countHtml =
    count !== undefined
      ? `<span class="tr-tt-count">×${escapeHtml(String(count))}</span>`
      : '';
  const prefixHtml =
    prefixDef !== undefined
      ? `<span class="tr-tt-prefix" style="color:${prefixDef.color};border-color:${prefixDef.color}">${escapeHtml(prefixDef.name)}词缀</span>`
      : '';
  const favoriteHtml =
    options?.favorited === true
      ? '<span class="tr-tt-fav">★ 已收藏锁定（防丢弃/防堆叠）</span>'
      : '';

  const chips: string[] = [];
  if (item.damage !== undefined) {
    chips.push(`<span class="tr-tt-stat">⚔️ 伤害 ${item.damage}</span>`);
  }
  if (item.defense !== undefined) {
    chips.push(`<span class="tr-tt-stat">🛡️ 防御 +${item.defense}</span>`);
  }
  if (item.defenseBonus !== undefined) {
    chips.push(
      `<span class="tr-tt-stat">🛡️ 饰品防御 +${item.defenseBonus}</span>`,
    );
  }
  if (item.miningPower !== undefined) {
    chips.push(`<span class="tr-tt-stat">⛏️ 镐力 ${item.miningPower}</span>`);
  }
  if (item.manaCost !== undefined) {
    chips.push(`<span class="tr-tt-stat">💧 魔力 ${item.manaCost}</span>`);
  }
  if (item.healAmount !== undefined) {
    chips.push(`<span class="tr-tt-stat">❤️ 回复 +${item.healAmount}</span>`);
  }
  if (item.manaAmount !== undefined) {
    chips.push(`<span class="tr-tt-stat">💧 魔力 +${item.manaAmount}</span>`);
  }
  if (item.maxHpBonus !== undefined) {
    chips.push(`<span class="tr-tt-stat">💗 上限 +${item.maxHpBonus}</span>`);
  }
  if (prefix !== undefined) {
    for (const bonus of describePrefixBonuses(prefix)) {
      const negative = bonus.trim().startsWith('-');
      const tone = negative ? 'is-negative' : 'is-positive';
      chips.push(
        `<span class="tr-tt-prefix-bonus ${tone}">${escapeHtml(bonus)}</span>`,
      );
    }
  }

  const statsHtml =
    chips.length > 0
      ? `<div class="tr-tt-stats">${chips.join('')}</div>`
      : '';
  const hintHtml =
    extraHint !== undefined && extraHint.length > 0
      ? `<div class="tr-tt-hint">${escapeHtml(extraHint)}</div>`
      : '';

  return `<div class="tr-tt-card">
  <div class="tr-tt-head">
    <span class="tr-tt-name" style="color:${nameColor}">${name}</span>${countHtml}${prefixHtml}${favoriteHtml}
    <span class="tr-tt-cat">${categoryLabel}</span>
  </div>${statsHtml}
  <div class="tr-tt-desc">${escapeHtml(item.description)}</div>${hintHtml}
</div>`;
}
