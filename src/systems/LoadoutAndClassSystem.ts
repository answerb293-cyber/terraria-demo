import { ACCESSORY_SLOTS, AMMO_SLOTS } from '../constants';
import type {
  InventorySlot,
  ItemId,
  PlayerState,
  ProjectileKind,
} from '../types';

/**
 * v2.20.0 loadout & class logic. This module is intentionally pure: it never
 * touches the DOM, renderer or audio engine so every rule can be unit tested.
 */

function hasAccessory(player: PlayerState, itemId: ItemId): boolean {
  return player.accessories?.includes(itemId) === true;
}

function hasAnyAccessory(player: PlayerState, itemIds: readonly ItemId[]): boolean {
  for (const itemId of itemIds) {
    if (hasAccessory(player, itemId)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the strongest boot speed bonus currently equipped. Higher boots in
 * the chain supersede their predecessors; an unmerged Aglet stacks +10%.
 */
export function getBootSpeedBonus(player: PlayerState): number {
  let bonus = 0;
  if (hasAccessory(player, 'terraspark_boots')) {
    bonus = 0.95;
  } else if (hasAccessory(player, 'lightning_boots')) {
    bonus = 0.75;
  } else if (hasAccessory(player, 'spectre_boots')) {
    bonus = 0.55;
  } else if (hasAccessory(player, 'hermes_boots')) {
    bonus = 0.45;
  }

  // Once the Aglet has been merged into Lightning/Terraspark boots it no longer
  // contributes a separate bonus, even if a spare copy is somehow equipped.
  if (
    hasAccessory(player, 'aglet') &&
    !hasAccessory(player, 'lightning_boots') &&
    !hasAccessory(player, 'terraspark_boots')
  ) {
    bonus += 0.1;
  }
  return bonus;
}

/** Cloud Bottle and both balloon upgrades all grant a second mid-air jump. */
export function hasDoubleJumpAccessory(player: PlayerState): boolean {
  return hasAnyAccessory(player, [
    'cloud_bottle',
    'cloud_in_a_balloon',
    'blue_horseshoe_balloon',
  ]);
}

/** Balloon chain jump-height multiplier: Blue Horseshoe > Cloud > Red Balloon. */
export function getJumpHeightMultiplier(player: PlayerState): number {
  if (hasAccessory(player, 'blue_horseshoe_balloon')) {
    return 1.3;
  }
  if (hasAccessory(player, 'cloud_in_a_balloon')) {
    return 1.28;
  }
  if (hasAccessory(player, 'shiny_red_balloon')) {
    return 1.25;
  }
  return 1;
}

/** Rocket lift duration in seconds; the strongest equipped boots win. */
export function getRocketFlightDuration(player: PlayerState): number {
  if (hasAccessory(player, 'terraspark_boots')) {
    return 1.4;
  }
  if (hasAccessory(player, 'lightning_boots')) {
    return 1.2;
  }
  if (hasAccessory(player, 'spectre_boots')) {
    return 1.0;
  }
  if (hasAccessory(player, 'rocket_boots')) {
    return 0.85;
  }
  return 0;
}

/** Cobalt/Obsidian/Ankh shields all provide complete knockback immunity. */
export function hasKnockbackImmunity(player: PlayerState): boolean {
  return hasAnyAccessory(player, [
    'cobalt_shield',
    'obsidian_shield',
    'ankh_shield',
  ]);
}

/** Obsidian-tier protection covers both hellstone burns and lava. */
export function hasFireBlockImmunity(player: PlayerState): boolean {
  return hasAnyAccessory(player, [
    'obsidian_skull',
    'obsidian_shield',
    'ankh_shield',
    'terraspark_boots',
  ]);
}

/** Ankh-tier protection grants blanket debuff immunity. */
export function hasDebuffImmunity(player: PlayerState): boolean {
  return hasAnyAccessory(player, ['ankh_charm', 'ankh_shield']);
}

/** Lucky Horseshoe and the Blue Horseshoe Balloon negate fall damage. */
export function hasAccessoryFallImmunity(player: PlayerState): boolean {
  return hasAnyAccessory(player, ['lucky_horseshoe', 'blue_horseshoe_balloon']);
}

export type AmmoKind = 'arrow' | 'bullet';

export interface AmmoSpec {
  itemId: ItemId;
  kind: AmmoKind;
  projectileKind: ProjectileKind;
  damageBonus: number;
  speedMult: number;
  pierceCount: number;
  homing: boolean;
  appliesIchor: boolean;
  color: string;
  label: string;
}

const AMMO_SPECS: Partial<Record<ItemId, AmmoSpec>> = {
  arrow: {
    itemId: 'arrow',
    kind: 'arrow',
    projectileKind: 'arrow',
    damageBonus: 4,
    speedMult: 1,
    pierceCount: 0,
    homing: false,
    appliesIchor: false,
    color: '#c8b28e',
    label: '木箭',
  },
  jester_arrow: {
    itemId: 'jester_arrow',
    kind: 'arrow',
    projectileKind: 'jester_arrow',
    damageBonus: 6,
    speedMult: 1.05,
    pierceCount: 5,
    homing: false,
    appliesIchor: false,
    color: '#c084fc',
    label: '小丑之箭',
  },
  ichor_arrow: {
    itemId: 'ichor_arrow',
    kind: 'arrow',
    projectileKind: 'ichor_arrow',
    damageBonus: 8,
    speedMult: 1.08,
    pierceCount: 0,
    homing: false,
    appliesIchor: true,
    color: '#facc15',
    label: '灵液箭',
  },
  musket_ball: {
    itemId: 'musket_ball',
    kind: 'bullet',
    projectileKind: 'musket_ball',
    damageBonus: 7,
    speedMult: 1.6,
    pierceCount: 0,
    homing: false,
    appliesIchor: false,
    color: '#b45309',
    label: '火枪子弹',
  },
  chlorophyte_bullet: {
    itemId: 'chlorophyte_bullet',
    kind: 'bullet',
    projectileKind: 'chlorophyte_bullet',
    damageBonus: 12,
    speedMult: 1.35,
    pierceCount: 0,
    homing: true,
    appliesIchor: false,
    color: '#22c55e',
    label: '叶绿弹',
  },
};

export function getAmmoSpec(itemId: ItemId): AmmoSpec | null {
  return AMMO_SPECS[itemId] ?? null;
}

function ensureAmmoSlots(player: PlayerState): (InventorySlot | null)[] {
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
 * Finds the first matching ammo stack. Independent ammo slots always win and
 * are scanned in index order 0..AMMO_SLOTS-1; only when none match does the
 * search fall back to the regular backpack.
 */
export function findBestAmmoSlot(
  player: PlayerState,
  kind: AmmoKind,
): { source: 'ammo' | 'inventory'; index: number; spec: AmmoSpec } | null {
  const ammoSlots = ensureAmmoSlots(player);
  for (let index = 0; index < AMMO_SLOTS; index += 1) {
    const slot = ammoSlots[index];
    if (!slot || slot.count <= 0) {
      continue;
    }
    const spec = getAmmoSpec(slot.itemId);
    if (spec && spec.kind === kind) {
      return { source: 'ammo', index, spec };
    }
  }

  for (let index = 0; index < player.inventory.length; index += 1) {
    const slot = player.inventory[index];
    if (!slot || slot.count <= 0) {
      continue;
    }
    const spec = getAmmoSpec(slot.itemId);
    if (spec && spec.kind === kind) {
      return { source: 'inventory', index, spec };
    }
  }
  return null;
}

/**
 * Equips one round of the best available ammo through the shared ammo save
 * roll. `rngRoll < saveChance` triggers ammo conservation: the stack is left
 * untouched but the spec is still returned so the shot can be fired.
 */
export function consumeBestAmmo(
  player: PlayerState,
  kind: AmmoKind,
  saveChance = 0,
  rngRoll = Math.random(),
): AmmoSpec | null {
  const found = findBestAmmoSlot(player, kind);
  if (!found) {
    return null;
  }

  const chance = Math.max(0, Math.min(1, saveChance));
  if (rngRoll < chance) {
    return found.spec;
  }

  const slots =
    found.source === 'ammo' ? ensureAmmoSlots(player) : player.inventory;
  const slot = slots[found.index];
  if (!slot) {
    return null;
  }
  slot.count -= 1;
  if (slot.count <= 0) {
    slots[found.index] = null;
  }
  return found.spec;
}

export interface PlayerClassStats {
  meleeDamageMult: number;
  rangedDamageMult: number;
  magicDamageMult: number;
  summonDamageMult: number;
  meleeCritBonus: number;
  rangedCritBonus: number;
  magicCritBonus: number;
  manaCostMult: number;
  ammoSaveChance: number;
  bonusMinionSlots: number;
  bonusMaxMana: number;
  activeSetBonusLabel: string | null;
}

interface MutableClassStats {
  melee: number;
  ranged: number;
  magic: number;
  summon: number;
  meleeCrit: number;
  rangedCrit: number;
  magicCrit: number;
  manaCostMult: number;
  ammoSaveChance: number;
  bonusMinionSlots: number;
  bonusMaxMana: number;
  activeSetBonusLabel: string | null;
}

function applyArmorSet(
  armor: ItemId | null,
  stats: MutableClassStats,
): void {
  switch (armor) {
    case 'molten_armor':
      stats.melee += 0.18;
      stats.meleeCrit += 0.07;
      stats.activeSetBonusLabel = '狱炎套：近战+18% / 暴击+7%';
      break;
    case 'necro_armor':
      stats.ranged += 0.15;
      stats.rangedCrit += 0.1;
      stats.ammoSaveChance += 0.2;
      stats.activeSetBonusLabel = '死灵套：远程+15% / 暴击+10% / 省弹20%';
      break;
    case 'jungle_armor':
      stats.magic += 0.16;
      stats.manaCostMult *= 0.84;
      stats.bonusMaxMana += 20;
      stats.activeSetBonusLabel = '丛林套：魔法+16% / 耗蓝-16% / 魔力+20';
      break;
    case 'spider_armor':
      stats.summon += 0.22;
      stats.bonusMinionSlots += 2;
      stats.activeSetBonusLabel = '蜘蛛套：召唤+22% / 槽位+2';
      break;
    case 'hallowed_armor':
      stats.melee += 0.1;
      stats.ranged += 0.1;
      stats.magic += 0.1;
      stats.summon += 0.1;
      stats.meleeCrit += 0.05;
      stats.rangedCrit += 0.05;
      stats.magicCrit += 0.05;
      stats.activeSetBonusLabel = '神圣套：全伤害+10% / 暴击+5%';
      break;
    default:
      break;
  }
}

function applyEmblems(player: PlayerState, stats: MutableClassStats): void {
  const accessories = player.accessories ?? [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    switch (accessories[index]) {
      case 'warrior_emblem':
        stats.melee += 0.15;
        break;
      case 'ranger_emblem':
        stats.ranged += 0.15;
        break;
      case 'sorcerer_emblem':
        stats.magic += 0.15;
        stats.bonusMaxMana += 20;
        break;
      case 'summoner_emblem':
        stats.summon += 0.15;
        stats.bonusMinionSlots += 1;
        break;
      case 'avenger_emblem':
        stats.melee += 0.12;
        stats.ranged += 0.12;
        stats.magic += 0.12;
        stats.summon += 0.12;
        break;
      default:
        break;
    }
  }
}

function roundMult(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Combines the equipped armor set bonus with every class emblem in the five
 * accessory slots. Bonuses are additive so stacking choices stay readable.
 */
export function computePlayerClassStats(player: PlayerState): PlayerClassStats {
  const stats: MutableClassStats = {
    melee: 1,
    ranged: 1,
    magic: 1,
    summon: 1,
    meleeCrit: 0,
    rangedCrit: 0,
    magicCrit: 0,
    manaCostMult: 1,
    ammoSaveChance: 0,
    bonusMinionSlots: 0,
    bonusMaxMana: 0,
    activeSetBonusLabel: null,
  };

  applyArmorSet(player.equippedArmor, stats);
  applyEmblems(player, stats);

  return {
    meleeDamageMult: roundMult(stats.melee),
    rangedDamageMult: roundMult(stats.ranged),
    magicDamageMult: roundMult(stats.magic),
    summonDamageMult: roundMult(stats.summon),
    meleeCritBonus: roundMult(stats.meleeCrit),
    rangedCritBonus: roundMult(stats.rangedCrit),
    magicCritBonus: roundMult(stats.magicCrit),
    manaCostMult: roundMult(stats.manaCostMult),
    ammoSaveChance: Math.max(0, Math.min(1, roundMult(stats.ammoSaveChance))),
    bonusMinionSlots: stats.bonusMinionSlots,
    bonusMaxMana: stats.bonusMaxMana,
    activeSetBonusLabel: stats.activeSetBonusLabel,
  };
}
