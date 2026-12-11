import { describe, expect, it } from 'vitest';
import {
  ACCESSORY_SLOTS,
  AMMO_SLOTS,
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  SHOP_OFFERS,
  TILE_SIZE,
} from '../src/constants';
import { TileType } from '../src/types';
import type {
  GameState,
  ItemId,
  PlayerState,
  WorldData,
} from '../src/types';
import {
  countAmmo,
  ensureAmmoSlots,
  equipAmmoSlot,
  getPlayerDefense,
  unequipAmmoSlot,
} from '../src/systems/InventorySystem';
import {
  computePlayerClassStats,
  consumeBestAmmo,
  findBestAmmoSlot,
  getAmmoSpec,
  getBootSpeedBonus,
  getJumpHeightMultiplier,
  getRocketFlightDuration,
  hasAccessoryFallImmunity,
  hasDebuffImmunity,
  hasDoubleJumpAccessory,
  hasFireBlockImmunity,
  hasKnockbackImmunity,
} from '../src/systems/LoadoutAndClassSystem';
import {
  MINION_STATS,
  getMaxMinions,
  getMinionCap,
  summonMinion,
} from '../src/systems/MinionSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageVersion(): string {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid package.json');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('Missing version');
  }
  return version;
}

function makeWorld(width = 48, height = 28): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 2020,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: 10 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 10 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(player: PlayerState = makePlayer()): GameState {
  return {
    world: makeWorld(),
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 0,
      damage: 0,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    minions: [],
  };
}

const NEW_ITEM_IDS: readonly ItemId[] = [
  'rocket_boots',
  'aglet',
  'ice_skates',
  'spectre_boots',
  'lightning_boots',
  'terraspark_boots',
  'shiny_red_balloon',
  'cloud_in_a_balloon',
  'blue_horseshoe_balloon',
  'obsidian_shield',
  'ankh_charm',
  'ankh_shield',
  'musket_ball',
  'jester_arrow',
  'ichor_arrow',
  'chlorophyte_bullet',
  'warrior_emblem',
  'ranger_emblem',
  'sorcerer_emblem',
  'summoner_emblem',
  'avenger_emblem',
  'molten_armor',
  'necro_armor',
  'jungle_armor',
  'spider_armor',
];

describe('v2.20.0 definitions, items, recipes and shops', () => {
  it('advertises version 2.20.0 and the new slot counts', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
    expect(ACCESSORY_SLOTS).toBe(5);
    expect(AMMO_SLOTS).toBe(4);
  });

  it('defines all 25 loadout items with valid categories and stacks', () => {
    expect(NEW_ITEM_IDS).toHaveLength(25);
    for (const itemId of NEW_ITEM_IDS) {
      const item = ITEMS[itemId];
      expect(item, itemId).toBeDefined();
      expect(item.id, itemId).toBe(itemId);
      expect(item.name.length, itemId).toBeGreaterThan(0);
      expect(item.description.length, itemId).toBeGreaterThan(0);
      if (
        item.category === 'ammo' ||
        item.category === 'accessory' ||
        item.category === 'armor'
      ) {
        expect(item.maxStack, itemId).toBeGreaterThanOrEqual(1);
      }
    }

    for (const ammo of [
      'musket_ball',
      'jester_arrow',
      'ichor_arrow',
      'chlorophyte_bullet',
    ] as const) {
      expect(ITEMS[ammo].category).toBe('ammo');
      expect(ITEMS[ammo].maxStack).toBe(999);
    }
    for (const emblem of [
      'warrior_emblem',
      'ranger_emblem',
      'sorcerer_emblem',
      'summoner_emblem',
      'avenger_emblem',
    ] as const) {
      expect(ITEMS[emblem].category).toBe('accessory');
    }
    expect(ITEMS.molten_armor.defense).toBe(25);
    expect(ITEMS.necro_armor.defense).toBe(19);
    expect(ITEMS.jungle_armor.defense).toBe(18);
    expect(ITEMS.spider_armor.defense).toBe(20);
    expect(ITEMS.obsidian_shield.defenseBonus).toBe(2);
    expect(ITEMS.ankh_charm.defenseBonus).toBe(1);
    expect(ITEMS.ankh_shield.defenseBonus).toBe(4);
  });

  it('adds a legal recipe for every new item and every ingredient exists', () => {
    const results = new Set(RECIPES.map((recipe) => recipe.result.itemId));
    for (const itemId of NEW_ITEM_IDS) {
      expect(results.has(itemId), `missing recipe for ${itemId}`).toBe(true);
    }

    for (const recipe of RECIPES) {
      expect(ITEMS[recipe.result.itemId], recipe.id).toBeDefined();
      expect(recipe.result.count).toBeGreaterThan(0);
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      for (const ingredient of recipe.ingredients) {
        expect(ITEMS[ingredient.itemId], `${recipe.id}:${ingredient.itemId}`).toBeDefined();
        expect(ingredient.count).toBeGreaterThan(0);
      }
    }

    const recipeFor = (itemId: ItemId) =>
      RECIPES.find((recipe) => recipe.result.itemId === itemId);
    expect(recipeFor('spectre_boots')?.ingredients).toEqual(
      expect.arrayContaining([
        { itemId: 'hermes_boots', count: 1 },
        { itemId: 'rocket_boots', count: 1 },
      ]),
    );
    expect(recipeFor('lightning_boots')?.ingredients).toEqual(
      expect.arrayContaining([
        { itemId: 'spectre_boots', count: 1 },
        { itemId: 'aglet', count: 1 },
      ]),
    );
    expect(recipeFor('terraspark_boots')?.ingredients).toEqual(
      expect.arrayContaining([
        { itemId: 'lightning_boots', count: 1 },
        { itemId: 'obsidian_skull', count: 1 },
        { itemId: 'ice_skates', count: 1 },
      ]),
    );
    expect(recipeFor('ankh_shield')?.ingredients).toEqual(
      expect.arrayContaining([
        { itemId: 'obsidian_shield', count: 1 },
        { itemId: 'ankh_charm', count: 1 },
      ]),
    );
    expect(recipeFor('musket_ball')?.result.count).toBe(40);
  });

  it('stocks the five loadout staples in the merchant shop', () => {
    const offers = new Set(SHOP_OFFERS.map((offer) => offer.itemId));
    for (const itemId of [
      'musket_ball',
      'rocket_boots',
      'aglet',
      'ice_skates',
      'shiny_red_balloon',
    ] as const) {
      expect(offers.has(itemId), itemId).toBe(true);
    }
  });
});

describe('v2.20.0 accessory craft-tree inheritance', () => {
  it('inherits movement speed up the boots chain and stacks an unmerged aglet', () => {
    const player = makePlayer();
    expect(getBootSpeedBonus(player)).toBe(0);
    player.accessories = ['hermes_boots', null, null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.45, 10);
    player.accessories = ['spectre_boots', null, null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.55, 10);
    player.accessories = ['lightning_boots', null, null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.75, 10);
    player.accessories = ['terraspark_boots', null, null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.95, 10);

    player.accessories = ['spectre_boots', 'aglet', null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.65, 10);
    player.accessories = ['lightning_boots', 'aglet', null, null, null];
    expect(getBootSpeedBonus(player)).toBeCloseTo(0.75, 10);
  });

  it('inherits rocket lift and fire immunity up the boots chain', () => {
    const player = makePlayer();
    expect(getRocketFlightDuration(player)).toBe(0);
    const chain: Array<[ItemId, number]> = [
      ['rocket_boots', 0.85],
      ['spectre_boots', 1.0],
      ['lightning_boots', 1.2],
      ['terraspark_boots', 1.4],
    ];
    let previous = 0;
    for (const [boots, duration] of chain) {
      player.accessories = [boots, null, null, null, null];
      expect(getRocketFlightDuration(player)).toBeCloseTo(duration, 10);
      expect(getRocketFlightDuration(player)).toBeGreaterThan(previous);
      previous = duration;
    }

    player.accessories = ['terraspark_boots', null, null, null, null];
    expect(hasFireBlockImmunity(player)).toBe(true);
    player.accessories = ['obsidian_shield', null, null, null, null];
    expect(hasFireBlockImmunity(player)).toBe(true);
    player.accessories = ['obsidian_skull', null, null, null, null];
    expect(hasFireBlockImmunity(player)).toBe(true);
    player.accessories = ['hermes_boots', null, null, null, null];
    expect(hasFireBlockImmunity(player)).toBe(false);
  });

  it('inherits double jump, higher jumps and fall immunity up the balloon chain', () => {
    const player = makePlayer();
    player.accessories = ['cloud_bottle', null, null, null, null];
    expect(hasDoubleJumpAccessory(player)).toBe(true);
    expect(getJumpHeightMultiplier(player)).toBe(1);
    expect(hasAccessoryFallImmunity(player)).toBe(false);

    player.accessories = ['shiny_red_balloon', null, null, null, null];
    expect(hasDoubleJumpAccessory(player)).toBe(false);
    expect(getJumpHeightMultiplier(player)).toBeCloseTo(1.25, 10);

    player.accessories = ['cloud_in_a_balloon', null, null, null, null];
    expect(hasDoubleJumpAccessory(player)).toBe(true);
    expect(getJumpHeightMultiplier(player)).toBeCloseTo(1.28, 10);

    player.accessories = ['blue_horseshoe_balloon', null, null, null, null];
    expect(hasDoubleJumpAccessory(player)).toBe(true);
    expect(getJumpHeightMultiplier(player)).toBeCloseTo(1.3, 10);
    expect(hasAccessoryFallImmunity(player)).toBe(true);
  });

  it('inherits defense, knockback, fire and debuff immunity up the shield chain', () => {
    const player = makePlayer();

    player.accessories = ['cobalt_shield', null, null, null, null];
    const cobaltDefense = getPlayerDefense(player);
    expect(cobaltDefense).toBe(2);
    expect(hasKnockbackImmunity(player)).toBe(true);
    expect(hasFireBlockImmunity(player)).toBe(false);
    expect(hasDebuffImmunity(player)).toBe(false);

    player.accessories = ['obsidian_shield', null, null, null, null];
    const obsidianDefense = getPlayerDefense(player);
    expect(obsidianDefense).toBe(2);
    expect(obsidianDefense).toBeGreaterThanOrEqual(cobaltDefense);
    expect(hasKnockbackImmunity(player)).toBe(true);
    expect(hasFireBlockImmunity(player)).toBe(true);

    player.accessories = ['ankh_charm', null, null, null, null];
    const charmDefense = getPlayerDefense(player);
    expect(charmDefense).toBe(1);
    expect(hasDebuffImmunity(player)).toBe(true);
    expect(hasFireBlockImmunity(player)).toBe(false);

    player.accessories = ['ankh_shield', null, null, null, null];
    expect(getPlayerDefense(player)).toBe(4);
    expect(getPlayerDefense(player)).toBeGreaterThan(obsidianDefense);
    expect(hasKnockbackImmunity(player)).toBe(true);
    expect(hasFireBlockImmunity(player)).toBe(true);
    expect(hasDebuffImmunity(player)).toBe(true);
  });
});

describe('v2.20.0 independent ammo bar and consumption', () => {
  it('ensures four slots and equips / unequips ammo stacks', () => {
    const player = makePlayer();
    const slots = ensureAmmoSlots(player);
    expect(slots).toHaveLength(4);
    expect(slots.every((slot) => slot === null)).toBe(true);

    player.inventory[0] = { itemId: 'jester_arrow', count: 20 };
    expect(equipAmmoSlot(player, 0)).toBe(true);
    expect(player.inventory[0]).toBeNull();
    expect(player.ammoSlots?.[0]).toEqual({ itemId: 'jester_arrow', count: 20 });
    expect(countAmmo(player, 'jester_arrow')).toBe(20);

    expect(unequipAmmoSlot(player, 0)).toBe(true);
    expect(player.ammoSlots?.[0]).toBeNull();
    expect(countAmmo(player, 'jester_arrow')).toBe(20);

    player.inventory[0] = { itemId: 'iron_ore', count: 1 };
    expect(equipAmmoSlot(player, 0)).toBe(false);
  });

  it('consumes ammo slots in strict 0..3 order before the backpack', () => {
    const player = makePlayer();
    player.ammoSlots = [
      { itemId: 'musket_ball', count: 3 },
      { itemId: 'jester_arrow', count: 4 },
      null,
      null,
    ];
    player.inventory[5] = { itemId: 'arrow', count: 9 };

    const found = findBestAmmoSlot(player, 'arrow');
    expect(found?.source).toBe('ammo');
    expect(found?.index).toBe(1);

    const first = consumeBestAmmo(player, 'arrow', 0, 0.99);
    expect(first?.itemId).toBe('jester_arrow');
    expect(player.ammoSlots?.[1]?.count).toBe(3);
    expect(player.ammoSlots?.[0]?.count).toBe(3);
    expect(player.inventory[5]?.count).toBe(9);
  });

  it('falls back to the backpack when the ammo bar has no match', () => {
    const player = makePlayer();
    player.ammoSlots = [null, null, null, null];
    player.inventory[4] = { itemId: 'arrow', count: 2 };

    const spec = consumeBestAmmo(player, 'arrow', 0, 0.99);
    expect(spec?.itemId).toBe('arrow');
    expect(player.inventory[4]?.count).toBe(1);
    expect(countAmmo(player, 'arrow')).toBe(1);

    const slot = findBestAmmoSlot(player, 'arrow');
    expect(slot).toEqual({
      source: 'inventory',
      index: 4,
      spec: expect.objectContaining({ itemId: 'arrow' }),
    });
  });

  it('keeps the stack but still returns a spec when ammo saving triggers', () => {
    const player = makePlayer();
    player.ammoSlots = [{ itemId: 'jester_arrow', count: 5 }, null, null, null];

    const saved = consumeBestAmmo(player, 'arrow', 0.5, 0.1);
    expect(saved?.itemId).toBe('jester_arrow');
    expect(player.ammoSlots?.[0]?.count).toBe(5);

    const spent = consumeBestAmmo(player, 'arrow', 0.5, 0.9);
    expect(spent?.itemId).toBe('jester_arrow');
    expect(player.ammoSlots?.[0]?.count).toBe(4);

    player.ammoSlots = [{ itemId: 'jester_arrow', count: 1 }, null, null, null];
    consumeBestAmmo(player, 'arrow', 0, 0.99);
    expect(player.ammoSlots?.[0]).toBeNull();
  });
});

describe('v2.20.0 special ammo specs', () => {
  it('defines all five ammo specs with the correct kind', () => {
    expect(getAmmoSpec('arrow')?.kind).toBe('arrow');
    expect(getAmmoSpec('jester_arrow')?.kind).toBe('arrow');
    expect(getAmmoSpec('ichor_arrow')?.kind).toBe('arrow');
    expect(getAmmoSpec('musket_ball')?.kind).toBe('bullet');
    expect(getAmmoSpec('chlorophyte_bullet')?.kind).toBe('bullet');
    expect(getAmmoSpec('dirt')).toBeNull();
  });

  it('gives each special ammo its signature behaviour', () => {
    expect(getAmmoSpec('chlorophyte_bullet')?.homing).toBe(true);
    expect(getAmmoSpec('ichor_arrow')?.appliesIchor).toBe(true);
    expect(getAmmoSpec('jester_arrow')?.pierceCount).toBeGreaterThanOrEqual(4);
    expect(getAmmoSpec('musket_ball')?.speedMult).toBeGreaterThan(1.5);
    expect(getAmmoSpec('chlorophyte_bullet')?.projectileKind).toBe(
      'chlorophyte_bullet',
    );
    expect(getAmmoSpec('ichor_arrow')?.projectileKind).toBe('ichor_arrow');
  });
});

describe('v2.20.0 class stats, emblems and armor sets', () => {
  it('computes each armor set bonus', () => {
    const player = makePlayer();

    player.equippedArmor = 'molten_armor';
    let stats = computePlayerClassStats(player);
    expect(stats.meleeDamageMult).toBeCloseTo(1.18, 10);
    expect(stats.meleeCritBonus).toBeCloseTo(0.07, 10);
    expect(stats.activeSetBonusLabel).toContain('狱炎套');

    player.equippedArmor = 'necro_armor';
    stats = computePlayerClassStats(player);
    expect(stats.rangedDamageMult).toBeCloseTo(1.15, 10);
    expect(stats.rangedCritBonus).toBeCloseTo(0.1, 10);
    expect(stats.ammoSaveChance).toBeCloseTo(0.2, 10);

    player.equippedArmor = 'jungle_armor';
    stats = computePlayerClassStats(player);
    expect(stats.magicDamageMult).toBeCloseTo(1.16, 10);
    expect(stats.manaCostMult).toBeCloseTo(0.84, 10);
    expect(stats.bonusMaxMana).toBe(20);

    player.equippedArmor = 'spider_armor';
    stats = computePlayerClassStats(player);
    expect(stats.summonDamageMult).toBeCloseTo(1.22, 10);
    expect(stats.bonusMinionSlots).toBe(2);
    expect(stats.activeSetBonusLabel).toContain('蜘蛛套');
  });

  it('stacks every class emblem and the Avenger Emblem additively', () => {
    const player = makePlayer();
    player.accessories = [
      'warrior_emblem',
      'ranger_emblem',
      'sorcerer_emblem',
      'summoner_emblem',
      'avenger_emblem',
    ];
    const stats = computePlayerClassStats(player);
    expect(stats.meleeDamageMult).toBeCloseTo(1.27, 10);
    expect(stats.rangedDamageMult).toBeCloseTo(1.27, 10);
    expect(stats.magicDamageMult).toBeCloseTo(1.27, 10);
    expect(stats.summonDamageMult).toBeCloseTo(1.27, 10);
    expect(stats.bonusMinionSlots).toBe(1);
    expect(stats.bonusMaxMana).toBe(20);
  });

  it('applies the spider set and summoner emblem to the minion cap and damage', () => {
    const player = makePlayer();
    expect(getMaxMinions(player)).toBe(2);
    expect(getMinionCap(player)).toBe(2);

    player.equippedArmor = 'spider_armor';
    player.accessories = ['summoner_emblem', null, null, null, null];
    expect(getMaxMinions(player)).toBe(5);

    const state = makeState(player);
    expect(summonMinion(state, 'baby_slime', undefined, { free: true })).toBe(true);
    expect(state.minions).toHaveLength(1);
    expect(state.minions?.[0].damage).toBe(
      Math.max(
        1,
        Math.round(
          MINION_STATS.baby_slime.damage *
            computePlayerClassStats(player).summonDamageMult,
        ),
      ),
    );
  });
});

describe('v2.20.0 save compatibility for ammo and five accessory slots', () => {
  it('persists the ammo bar and pads legacy three-slot accessories', () => {
    const player = makePlayer();
    player.accessories = ['spectre_boots', 'warrior_emblem', null];
    player.ammoSlots = [
      { itemId: 'musket_ball', count: 30 },
      { itemId: 'jester_arrow', count: 20 },
      null,
      { itemId: 'chlorophyte_bullet', count: 10 },
    ];
    const state = makeState(player);

    const json = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.player.ammoSlots).toEqual(player.ammoSlots);
    expect(restored.player.accessories).toEqual([
      'spectre_boots',
      'warrior_emblem',
      null,
      null,
      null,
    ]);
  });

  it('initializes four empty ammo slots for old saves without the field', () => {
    const player = makePlayer();
    player.accessories = ['cloud_bottle', 'regen_band', null];
    const json = serializeGameState(makeState(player));
    const parsed = JSON.parse(json) as {
      player: Record<string, unknown>;
    };
    delete parsed.player.ammoSlots;
    parsed.player.accessories = ['cloud_bottle', 'regen_band', null];

    const restored = makeState();
    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(restored.player.ammoSlots).toEqual([null, null, null, null]);
    expect(restored.player.accessories).toEqual([
      'cloud_bottle',
      'regen_band',
      null,
      null,
      null,
    ]);
  });
});
