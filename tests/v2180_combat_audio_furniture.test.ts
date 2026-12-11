import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  STORAGE_CHEST_SIZE,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  type CraftingStationKind,
  type EnemyEntity,
  type GameState,
  type ItemId,
  type ItemPrefixId,
  type PlayerState,
  type SignatureWeaponKind,
  type StorageChestData,
  type WorldData,
} from '../src/types';
import {
  deployOrHoldYoyo,
  getSignatureWeaponKind,
  isSignatureWeapon,
  launchFlail,
  releaseYoyo,
  startOrSpinFlail,
  throwBoomerang,
  updateActiveBoomerangs,
  updateActiveFlail,
  updateActiveYoyo,
  updateSignatureWeapons,
} from '../src/systems/SignatureWeaponsSystem';
import {
  BED_SLEEP_REGEN_PER_SEC,
  BED_SLEEP_TIME_SCALE,
  getSleepTimeScale,
  getVisualArmorItem,
  interactWithBed,
  isPlayerSleeping,
  isVanityEquippableItem,
  updateBedSleepStep,
  wakePlayerFromBed,
} from '../src/systems/FurnitureAndVanitySystem';
import {
  SURFACE_FILTER_CUTOFF_HZ,
  SoundEngine,
  UNDERWATER_FILTER_CUTOFF_HZ,
} from '../src/audio/SoundEngine';
import { updateDoors } from '../src/systems/TownSystem';
import {
  depositAllToChest,
  equipVanityArmor,
  getPlayerDefense,
  lootAllFromChest,
  quickStackToNearbyChests,
  sortStorageChest,
  unequipVanityArmor,
} from '../src/systems/InventorySystem';
import {
  getItemPrefixPool,
  getReforgeCost,
} from '../src/systems/ReforgeSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import {
  getItemRarityColor,
  renderItemTooltipHtml,
} from '../src/ui/ItemTooltip';
import { getRecipeRequiredStation } from '../src/systems/CraftingStationSystem';

// Vite exposes `?raw` imports through `import.meta.glob`. Declared locally so
// this test does not depend on the project's ambient Vite client typings.
declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

interface PackageManifest {
  readonly version: string;
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageManifest(): PackageManifest {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json through import.meta.glob');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('package.json did not parse to an object');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('package.json is missing a string version field');
  }
  return { version };
}

const YOYO_IDS = [
  'wood_yoyo',
  'amazon_yoyo',
  'terrarian_yoyo',
] as const satisfies readonly ItemId[];

const BOOMERANG_IDS = [
  'enchanted_boomerang',
  'flamarang',
  'paladins_hammer',
] as const satisfies readonly ItemId[];

const FLAIL_IDS = [
  'iron_flail',
  'sunfury',
  'dao_of_pow',
] as const satisfies readonly ItemId[];

const SIGNATURE_WEAPON_IDS = [
  ...YOYO_IDS,
  ...BOOMERANG_IDS,
  ...FLAIL_IDS,
] as const satisfies readonly ItemId[];

const VANITY_IDS = [
  'familiar_wig',
  'hero_outfit',
  'archaeologist_suit',
  'princess_dress',
] as const satisfies readonly ItemId[];

const ALL_NEW_ITEM_IDS = [
  ...SIGNATURE_WEAPON_IDS,
  'bed',
  ...VANITY_IDS,
] as const satisfies readonly ItemId[];

const NEW_ITEM_ID_SET: ReadonlySet<ItemId> = new Set<ItemId>(ALL_NEW_ITEM_IDS);

function makeEmptyWorld(
  width = 40,
  height = 40,
  seed = 2180,
): WorldData {
  return {
    width,
    height,
    seed,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(0),
  };
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function makePlayerAt(x: number, y: number): PlayerState {
  return {
    x,
    y,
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
    spawnX: x,
    spawnY: y,
    equippedArmor: null,
    accessories: [null, null, null],
    accessoryPrefixes: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    breath: 200,
    maxBreath: 200,
    drownTimer: 0,
  };
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayerAt(100, 100),
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '测试首领',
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
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: {
      x: 0,
      y: 0,
      width: 960,
      height: 540,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function makeEnemy(
  kind: EnemyEntity['kind'],
  x = 100,
  y = 100,
  hp = 100,
): EnemyEntity {
  return {
    id: 100,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 16,
    hp,
    maxHp: hp,
    damage: 10,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function makeChest(tx = 10, ty = 10): StorageChestData {
  return {
    tx,
    ty,
    slots: Array.from(
      { length: STORAGE_CHEST_SIZE },
      (): null => null,
    ),
  };
}

function selectItem(
  player: PlayerState,
  slotIndex: number,
  itemId: ItemId,
  prefix?: ItemPrefixId,
): void {
  player.inventory[slotIndex] = {
    itemId,
    count: 1,
    ...(prefix !== undefined ? { prefix } : {}),
  };
  player.selectedSlot = slotIndex;
}

function playerHandX(player: PlayerState): number {
  return player.x + player.width / 2 + player.facing * 7;
}

function playerHandY(player: PlayerState): number {
  return player.y + player.height * 0.42;
}

function playerCenterX(player: PlayerState): number {
  return player.x + player.width / 2;
}

function playerCenterY(player: PlayerState): number {
  return player.y + player.height / 2;
}

function distanceBetween(
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  return Math.hypot(ax - bx, ay - by);
}

function requireYoyo(state: GameState): NonNullable<GameState['activeYoyo']> {
  const yoyo = state.activeYoyo;
  if (!yoyo) {
    throw new Error('expected an active yo-yo');
  }
  return yoyo;
}

function requireFlail(
  state: GameState,
): NonNullable<GameState['activeFlail']> {
  const flail = state.activeFlail;
  if (!flail) {
    throw new Error('expected an active flail');
  }
  return flail;
}

function requireBoomerang(
  state: GameState,
): NonNullable<GameState['activeBoomerangs']>[number] {
  const boomerang = state.activeBoomerangs?.[0];
  if (!boomerang) {
    throw new Error('expected an active boomerang');
  }
  return boomerang;
}

const WEAPON_STATION_EXPECTATIONS: ReadonlyArray<
  readonly [ItemId, CraftingStationKind]
> = [
  ['wood_yoyo', 'workbench'],
  ['amazon_yoyo', 'iron_anvil'],
  ['terrarian_yoyo', 'mythril_anvil'],
  ['enchanted_boomerang', 'iron_anvil'],
  ['flamarang', 'iron_anvil'],
  ['paladins_hammer', 'mythril_anvil'],
  ['iron_flail', 'iron_anvil'],
  ['sunfury', 'iron_anvil'],
  ['dao_of_pow', 'mythril_anvil'],
];

const FURNITURE_STATION_EXPECTATIONS: ReadonlyArray<
  readonly [ItemId, CraftingStationKind]
> = [
  ['bed', 'workbench'],
  ['familiar_wig', 'workbench'],
  ['hero_outfit', 'workbench'],
  ['archaeologist_suit', 'workbench'],
  ['princess_dress', 'workbench'],
];

const recipeByResult = new Map<ItemId, (typeof RECIPES)[number]>(
  RECIPES.map((recipe) => [recipe.result.itemId, recipe] as const),
);

describe('v2.18.0 manifest, furniture and signature catalogue', () => {
  it('advertises the current package version', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers a non-solid, mineable bed tile that drops the bed item', () => {
    const bed = TILE_DEFS[TileType.Bed];
    expect(bed).toBeDefined();
    expect(bed).toMatchObject({
      type: TileType.Bed,
      solid: false,
      platform: false,
      dropItem: 'bed',
    });
    expect(bed.hardness).toBeGreaterThan(0);
    expect(bed.hardness).toBeLessThan(1);
    expect(bed.minPickaxePower).toBe(1);
  });

  it('registers all nine signature weapons as distinct melee weapons', () => {
    expect(SIGNATURE_WEAPON_IDS).toHaveLength(9);
    for (const itemId of SIGNATURE_WEAPON_IDS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      const item = ITEMS[itemId];
      expect(item.id).toBe(itemId);
      expect(item.category).toBe('weapon');
      expect(item.maxStack).toBe(1);
      expect(item.damage).toBeGreaterThan(0);
      expect(item.name).toMatch(/[\u3400-\u9fff]/);
      expect(item.description.length).toBeGreaterThan(0);
    }
  });

  it('registers the bed and four complete vanity outfits', () => {
    expect(Object.hasOwn(ITEMS, 'bed')).toBe(true);
    expect(ITEMS.bed).toMatchObject({
      category: 'block',
      tileType: TileType.Bed,
      maxStack: 99,
    });

    expect(VANITY_IDS).toHaveLength(4);
    for (const itemId of VANITY_IDS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      expect(ITEMS[itemId]).toMatchObject({
        id: itemId,
        category: 'vanity',
        maxStack: 1,
      });
      expect(ITEMS[itemId].name).toMatch(/[\u3400-\u9fff]/);
      expect(ITEMS[itemId].description).toContain('时装');
    }
  });

  it('ships exactly fourteen new item recipes', () => {
    const newRecipes = RECIPES.filter((recipe) =>
      NEW_ITEM_ID_SET.has(recipe.result.itemId),
    );
    expect(newRecipes).toHaveLength(14);
    for (const recipe of newRecipes) {
      expect(recipe.result.count).toBe(1);
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      expect(recipe.requiresWorkbench).toBe(true);
    }
  });

  it('marks every signature weapon recipe with the correct station', () => {
    for (const [itemId, station] of WEAPON_STATION_EXPECTATIONS) {
      const recipe = recipeByResult.get(itemId);
      expect(recipe).toBeDefined();
      if (!recipe) {
        continue;
      }
      expect(getRecipeRequiredStation(recipe)).toBe(station);
      expect(recipe.station).toBe(station);
    }
  });

  it('crafts the bed and four outfits at a workbench', () => {
    for (const [itemId, station] of FURNITURE_STATION_EXPECTATIONS) {
      const recipe = recipeByResult.get(itemId);
      expect(recipe).toBeDefined();
      if (!recipe) {
        continue;
      }
      expect(getRecipeRequiredStation(recipe)).toBe(station);
      expect(recipe.station).toBe('workbench');
    }
  });

  it('puts all nine signature weapons into the melee reforge pool', () => {
    for (const itemId of SIGNATURE_WEAPON_IDS) {
      expect(getItemPrefixPool(itemId)).toBe('melee');
    }
  });

  it('tiers all nine reforge prices at 15 / 35 / 65 / 110 coins', () => {
    const expectedCosts: ReadonlyArray<readonly [ItemId, number]> = [
      ['wood_yoyo', 15],
      ['enchanted_boomerang', 15],
      ['iron_flail', 15],
      ['amazon_yoyo', 35],
      ['flamarang', 35],
      ['sunfury', 35],
      ['paladins_hammer', 65],
      ['dao_of_pow', 65],
      ['terrarian_yoyo', 110],
    ];

    for (const [itemId, cost] of expectedCosts) {
      expect(getReforgeCost(itemId)).toBe(cost);
    }
  });
});

describe('v2.18.0 signature weapon classification', () => {
  it('classifies all nine weapons as yoyo, boomerang or flail', () => {
    const expected: ReadonlyArray<readonly [ItemId, SignatureWeaponKind]> = [
      ['wood_yoyo', 'yoyo'],
      ['amazon_yoyo', 'yoyo'],
      ['terrarian_yoyo', 'yoyo'],
      ['enchanted_boomerang', 'boomerang'],
      ['flamarang', 'boomerang'],
      ['paladins_hammer', 'boomerang'],
      ['iron_flail', 'flail'],
      ['sunfury', 'flail'],
      ['dao_of_pow', 'flail'],
    ];

    for (const [itemId, kind] of expected) {
      expect(getSignatureWeaponKind(itemId)).toBe(kind);
      expect(isSignatureWeapon(itemId)).toBe(true);
    }
  });

  it('rejects ordinary swords, pickaxes, null and undefined', () => {
    for (const itemId of ['iron_sword', 'iron_pickaxe'] as const) {
      expect(getSignatureWeaponKind(itemId)).toBeNull();
      expect(isSignatureWeapon(itemId)).toBe(false);
    }
    expect(getSignatureWeaponKind(null)).toBeNull();
    expect(getSignatureWeaponKind(undefined)).toBeNull();
    expect(isSignatureWeapon(null)).toBe(false);
    expect(isSignatureWeapon(undefined)).toBe(false);
  });
});

describe('v2.18.0 yo-yo physics and combat', () => {
  it('deploys a yo-yo once and refuses a duplicate while it is airborne', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'wood_yoyo');

    expect(deployOrHoldYoyo(state, 300, 112)).toBe(true);
    const yoyo = requireYoyo(state);
    expect(yoyo).toMatchObject({
      itemId: 'wood_yoyo',
      returning: false,
      maxReach: 168,
    });
    expect(yoyo.id).toBe(1);
    expect(state.nextEntityId).toBe(2);

    expect(deployOrHoldYoyo(state, 320, 112)).toBe(false);
    expect(state.activeYoyo).toBe(yoyo);

    selectItem(state.player, 1, 'stone');
    expect(deployOrHoldYoyo(state, 320, 112)).toBe(false);
  });

  it('smoothly homes toward the cursor while the button is held', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'wood_yoyo');
    expect(deployOrHoldYoyo(state, 400, 112)).toBe(true);

    const yoyo = requireYoyo(state);
    const initialX = yoyo.x;
    const initialDistance = distanceBetween(yoyo.x, yoyo.y, 200, 112);

    updateActiveYoyo(state, 0.016, 200, 112, true);

    expect(yoyo.x).toBeGreaterThan(initialX);
    expect(distanceBetween(yoyo.x, yoyo.y, 200, 112)).toBeLessThan(
      initialDistance,
    );
    expect(Math.hypot(yoyo.vx, yoyo.vy)).toBeGreaterThan(0);
  });

  it('clamps the yo-yo string to its maxReach rope length', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'wood_yoyo');
    expect(deployOrHoldYoyo(state, 10000, 112)).toBe(true);

    const yoyo = requireYoyo(state);
    for (let step = 0; step < 160; step += 1) {
      updateActiveYoyo(state, 0.016, 10000, 112, true);
    }

    const handDistance = distanceBetween(
      yoyo.x,
      yoyo.y,
      playerHandX(state.player),
      playerHandY(state.player),
    );
    expect(handDistance).toBeLessThanOrEqual(yoyo.maxReach + 2);
    expect(yoyo.life).toBeGreaterThan(0);
  });

  it('damages an enemy caught inside the spinning yo-yo', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'wood_yoyo');
    state.enemies.push(makeEnemy('slime', 105, 100, 100));

    expect(deployOrHoldYoyo(state, 300, 112)).toBe(true);
    updateActiveYoyo(state, 0.016, 300, 112, true);

    expect(state.enemies[0].hp).toBe(88);
    expect(state.enemies[0].invulnTimer).toBeGreaterThan(0);
  });

  it('periodically fires a homing terra beam from the Terrarian Yo-yo', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'terrarian_yoyo');
    expect(deployOrHoldYoyo(state, 400, 112)).toBe(true);
    expect(state.projectiles).toHaveLength(0);

    for (let step = 0; step < 8; step += 1) {
      updateActiveYoyo(state, 0.05, 400, 112, true);
    }

    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0]).toMatchObject({
      kind: 'terra_beam',
      fromPlayer: true,
      homing: true,
    });
    expect(state.projectiles[0].damage).toBeGreaterThan(0);
  });

  it('returns and clears the yo-yo when released', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'wood_yoyo');
    expect(deployOrHoldYoyo(state, 400, 112)).toBe(true);
    updateActiveYoyo(state, 0.016, 400, 112, true);

    const yoyo = requireYoyo(state);
    releaseYoyo(state);
    expect(yoyo.returning).toBe(true);

    for (let step = 0; step < 400 && state.activeYoyo; step += 1) {
      updateActiveYoyo(state, 0.016, 400, 112, false);
    }

    expect(state.activeYoyo).toBeNull();
    expect(() => releaseYoyo(state)).not.toThrow();
  });
});

describe('v2.18.0 boomerang throw, return and piercing', () => {
  it('throws a boomerang toward the cursor at its configured speed', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'enchanted_boomerang');

    expect(throwBoomerang(state, 400, playerHandY(state.player))).toBe(true);
    const boomerang = requireBoomerang(state);
    expect(boomerang.itemId).toBe('enchanted_boomerang');
    expect(boomerang.returning).toBe(false);
    expect(Math.hypot(boomerang.vx, boomerang.vy)).toBeCloseTo(370, 6);
    expect(boomerang.vy).toBeCloseTo(0, 6);
    expect(boomerang.x).toBeCloseTo(playerHandX(state.player), 6);
  });

  it('allows only one copy per boomerang type and caps live throws at two', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'enchanted_boomerang');
    expect(throwBoomerang(state, 400, 112)).toBe(true);
    expect(throwBoomerang(state, 400, 112)).toBe(false);
    expect(state.activeBoomerangs).toHaveLength(1);

    selectItem(state.player, 1, 'flamarang');
    expect(throwBoomerang(state, 400, 112)).toBe(true);
    expect(state.activeBoomerangs).toHaveLength(2);

    selectItem(state.player, 2, 'paladins_hammer');
    expect(throwBoomerang(state, 400, 112)).toBe(false);
    expect(state.activeBoomerangs).toHaveLength(2);
  });

  it('folds back after hitting a solid wall and eventually returns home', () => {
    const world = makeEmptyWorld();
    for (let ty = 6; ty <= 8; ty += 1) {
      setTile(world, 10, ty, TileType.Stone);
    }
    const state = makeState(world);
    selectItem(state.player, 0, 'enchanted_boomerang');
    expect(throwBoomerang(state, 400, playerHandY(state.player))).toBe(true);

    let sawReturning = false;
    for (let step = 0; step < 300; step += 1) {
      updateActiveBoomerangs(state, 0.016);
      const boomerang = state.activeBoomerangs?.[0];
      if (!boomerang) {
        break;
      }
      if (boomerang.returning) {
        sawReturning = true;
      }
    }

    expect(sawReturning).toBe(true);
    expect(state.activeBoomerangs).toHaveLength(0);
  });

  it('automatically turns around once it exceeds its max range', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'enchanted_boomerang');
    expect(throwBoomerang(state, 400, playerHandY(state.player))).toBe(true);

    const boomerang = requireBoomerang(state);
    boomerang.maxRange = 10;
    updateActiveBoomerangs(state, 0.05);

    expect(boomerang.returning).toBe(true);
    expect(state.activeBoomerangs).toHaveLength(1);
  });

  it('makes a non-piercing boomerang return after its first enemy hit', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'enchanted_boomerang');
    state.enemies.push(makeEnemy('slime', 150, 100, 100));

    expect(throwBoomerang(state, 400, playerHandY(state.player))).toBe(true);
    const boomerang = requireBoomerang(state);

    for (let step = 0; step < 60; step += 1) {
      updateActiveBoomerangs(state, 0.02);
      if (boomerang.returning) {
        break;
      }
    }

    expect(state.enemies[0].hp).toBeLessThan(100);
    expect(boomerang.returning).toBe(true);
  });

  it('lets the Paladin Hammer pierce enemies and keep flying forward', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'paladins_hammer');
    state.enemies.push(makeEnemy('slime', 150, 100, 100));

    expect(throwBoomerang(state, 400, playerHandY(state.player))).toBe(true);
    const boomerang = requireBoomerang(state);

    for (let step = 0; step < 60; step += 1) {
      updateActiveBoomerangs(state, 0.02);
      if (state.enemies[0].hp < 100) {
        break;
      }
    }

    expect(state.enemies[0].hp).toBe(4);
    expect(boomerang.returning).toBe(false);
    expect(boomerang.piercing).toBe(true);

    const hitX = boomerang.x;
    updateActiveBoomerangs(state, 0.02);
    expect(boomerang.returning).toBe(false);
    expect(boomerang.x).toBeGreaterThan(hitX);
    expect(state.activeBoomerangs).toHaveLength(1);
  });
});

describe('v2.18.0 flail spin, launch, bounce and retract', () => {
  it('starts a flail orbit in the spinning phase exactly once', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'iron_flail');

    expect(startOrSpinFlail(state, 300, 114)).toBe(true);
    const flail = requireFlail(state);
    expect(flail.phase).toBe('spinning');
    expect(flail.itemId).toBe('iron_flail');
    expect(
      distanceBetween(
        flail.x,
        flail.y,
        playerCenterX(state.player),
        playerCenterY(state.player),
      ),
    ).toBeCloseTo(34, 6);

    expect(startOrSpinFlail(state, 300, 114)).toBe(false);
    expect(state.activeFlail).toBe(flail);
  });

  it('damages a nearby enemy while the flail is spinning', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'iron_flail');
    state.enemies.push(makeEnemy('slime', 132, 106, 100));

    expect(startOrSpinFlail(state, 300, 114)).toBe(true);
    updateActiveFlail(state, 0.016, 300, 114, true);

    expect(state.enemies[0].hp).toBe(84);
    expect(state.activeFlail?.phase).toBe('spinning');
  });

  it('launches on release or through the explicit launchFlail action', () => {
    const releaseState = makeState(makeEmptyWorld());
    selectItem(releaseState.player, 0, 'iron_flail');
    expect(startOrSpinFlail(releaseState, 300, 114)).toBe(true);
    updateActiveFlail(releaseState, 0.016, 400, 114, false);
    const released = requireFlail(releaseState);
    expect(released.phase).toBe('launched');
    expect(released.vx).toBeGreaterThan(0);

    const directState = makeState(makeEmptyWorld());
    selectItem(directState.player, 0, 'iron_flail');
    expect(startOrSpinFlail(directState, 300, 114)).toBe(true);
    expect(launchFlail(directState, 400, 114)).toBe(true);
    const launched = requireFlail(directState);
    expect(launched.phase).toBe('launched');
    expect(Math.hypot(launched.vx, launched.vy)).toBeCloseTo(460, 6);
    expect(launchFlail(directState, 400, 114)).toBe(false);
  });

  it('bounces off a wall into retracting and reports flailImpact', () => {
    const world = makeEmptyWorld();
    for (let ty = 6; ty <= 8; ty += 1) {
      setTile(world, 10, ty, TileType.Stone);
    }
    const state = makeState(world);
    selectItem(state.player, 0, 'iron_flail');
    expect(startOrSpinFlail(state, 300, 114)).toBe(true);
    expect(launchFlail(state, 400, 114)).toBe(true);

    let sawImpact = false;
    for (let step = 0; step < 40; step += 1) {
      const result = updateSignatureWeapons(state, 0.016, 400, 114, false);
      if (result.flailImpact) {
        sawImpact = true;
        break;
      }
    }

    expect(sawImpact).toBe(true);
    expect(requireFlail(state).phase).toBe('retracting');
  });

  it('starts retracting once the chain reaches its maximum length', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'iron_flail');
    expect(startOrSpinFlail(state, 300, 114)).toBe(true);
    expect(launchFlail(state, 400, 114)).toBe(true);

    const flail = requireFlail(state);
    flail.maxRange = 5;
    updateActiveFlail(state, 0.016, 400, 114, false);

    expect(flail.phase).toBe('retracting');
  });

  it('retracts back to the player and clears itself', () => {
    const state = makeState(makeEmptyWorld());
    selectItem(state.player, 0, 'iron_flail');
    expect(startOrSpinFlail(state, 300, 114)).toBe(true);
    expect(launchFlail(state, 400, 114)).toBe(true);

    const flail = requireFlail(state);
    flail.phase = 'retracting';

    for (let step = 0; step < 400 && state.activeFlail; step += 1) {
      updateActiveFlail(state, 0.016, 400, 114, false);
    }

    expect(state.activeFlail).toBeNull();
  });
});

describe('v2.18.0 independent SFX and underwater low-pass muffle', () => {
  it('defaults to the bright surface cutoff and no muffle', () => {
    const engine = new SoundEngine();
    expect(SURFACE_FILTER_CUTOFF_HZ).toBe(18000);
    expect(UNDERWATER_FILTER_CUTOFF_HZ).toBe(620);
    expect(engine.isUnderwaterMuffled()).toBe(false);
    expect(engine.getUnderwaterFilterCutoffHz()).toBe(
      SURFACE_FILTER_CUTOFF_HZ,
    );
  });

  it('toggles the 620 Hz underwater cutoff and restores 18000 Hz', () => {
    const engine = new SoundEngine();

    engine.setUnderwaterMuffle(true);
    expect(engine.isUnderwaterMuffled()).toBe(true);
    expect(engine.getUnderwaterFilterCutoffHz()).toBe(
      UNDERWATER_FILTER_CUTOFF_HZ,
    );

    engine.setUnderwaterMuffle(false);
    expect(engine.isUnderwaterMuffled()).toBe(false);
    expect(engine.getUnderwaterFilterCutoffHz()).toBe(
      SURFACE_FILTER_CUTOFF_HZ,
    );
  });

  it('plays all ten new SFX safely without an AudioContext', () => {
    const engine = new SoundEngine();

    expect(() => {
      engine.playYoyoThrow();
      engine.playBoomerangWhoosh();
      engine.playFlailSpin();
      engine.playFlailImpact();
      engine.playDoorOpen();
      engine.playDoorClose();
      engine.playBedSleep();
      engine.playChestOpen();
      engine.playChestClose();
      engine.playReforgeAnvil();
    }).not.toThrow();
  });

  it('opens nearby wooden doors and closes them when the player leaves', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.DoorClosed);
    const state = makeState(world, makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE));

    let opened = 0;
    let closed = 0;
    updateDoors(state, {
      onDoorOpen: () => {
        opened += 1;
      },
      onDoorClose: () => {
        closed += 1;
      },
    });

    expect(opened).toBe(1);
    expect(closed).toBe(0);
    expect(world.tiles[10 * world.width + 10]).toBe(TileType.DoorOpen);

    state.player.x = 14 * TILE_SIZE;
    state.player.y = 10 * TILE_SIZE;
    updateDoors(state, {
      onDoorOpen: () => {
        opened += 1;
      },
      onDoorClose: () => {
        closed += 1;
      },
    });

    expect(opened).toBe(1);
    expect(closed).toBe(1);
    expect(world.tiles[10 * world.width + 10]).toBe(TileType.DoorClosed);
  });
});

describe('v2.18.0 bed respawn and 5x accelerated sleep', () => {
  it('sets the respawn point and lies down on the first bed click', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Bed);
    const state = makeState(world);

    const result = interactWithBed(state, 10, 10);

    expect(result).toEqual({
      handled: true,
      spawnSet: true,
      sleeping: true,
    });
    expect(isPlayerSleeping(state.player)).toBe(true);
    expect(state.player.sleeping).toBe(true);
    expect(state.player.spawnX).toBe(162);
    expect(state.player.spawnY).toBe(148);
    expect(state.player.x).toBe(162);
    expect(state.player.y).toBe(148);
    expect(state.player.bedTileX).toBe(10);
    expect(state.player.bedTileY).toBe(10);
    expect(state.player.vx).toBe(0);
    expect(state.player.vy).toBe(0);
  });

  it('applies a 5x time scale while asleep and 1x awake or dead', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Bed);
    const state = makeState(world);

    expect(BED_SLEEP_TIME_SCALE).toBe(5);
    expect(getSleepTimeScale(state)).toBe(1);

    interactWithBed(state, 10, 10);
    expect(getSleepTimeScale(state)).toBe(5);

    state.player.dead = true;
    expect(getSleepTimeScale(state)).toBe(1);

    state.player.dead = false;
    state.player.sleeping = false;
    expect(getSleepTimeScale(state)).toBe(1);
  });

  it('regenerates exactly 5 HP per second while sleeping', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Bed);
    const state = makeState(world);
    interactWithBed(state, 10, 10);
    state.player.hp = 50;
    state.player.regenAccumulator = 0;

    expect(BED_SLEEP_REGEN_PER_SEC).toBe(5);
    expect(updateBedSleepStep(state, 1)).toBe(true);
    expect(state.player.hp).toBe(55);
    expect(state.player.vx).toBe(0);
    expect(state.player.vy).toBe(0);

    expect(updateBedSleepStep(state, 1)).toBe(true);
    expect(state.player.hp).toBe(60);
  });

  it('wakes automatically when the bed is removed', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Bed);
    const state = makeState(world);
    interactWithBed(state, 10, 10);
    expect(state.player.sleeping).toBe(true);

    setTile(world, 10, 10, TileType.Air);

    expect(updateBedSleepStep(state, 0.5)).toBe(false);
    expect(state.player.sleeping).toBe(false);
    expect(state.player.bedTileX).toBeUndefined();
    expect(state.player.bedTileY).toBeUndefined();
  });

  it('wakes on a second click or through wakePlayerFromBed', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Bed);
    const state = makeState(world);
    interactWithBed(state, 10, 10);

    const again = interactWithBed(state, 10, 10);
    expect(again).toEqual({
      handled: true,
      spawnSet: false,
      sleeping: false,
    });
    expect(state.player.sleeping).toBe(false);
    expect(wakePlayerFromBed(state)).toBe(false);

    interactWithBed(state, 10, 10);
    expect(wakePlayerFromBed(state)).toBe(true);
    expect(state.player.sleeping).toBe(false);
    expect(wakePlayerFromBed(state)).toBe(false);
  });
});

describe('v2.18.0 storage chest bulk actions and sorting', () => {
  it('deposits the backpack while preserving hotbar, favourites and prefixes', () => {
    const state = makeState(makeEmptyWorld());
    const chest = makeChest();
    state.player.inventory[0] = { itemId: 'stone', count: 5 };
    state.player.inventory[9] = { itemId: 'stone', count: 10 };
    state.player.inventory[10] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    };
    state.player.inventory[11] = {
      itemId: 'dirt',
      count: 4,
      favorited: true,
    };
    state.player.inventory[12] = {
      itemId: 'stone',
      count: 3,
      favorited: true,
    };

    expect(depositAllToChest(state, chest)).toBe(11);

    expect(state.player.inventory[0]).toMatchObject({
      itemId: 'stone',
      count: 5,
    });
    expect(state.player.inventory[9]).toBeNull();
    expect(state.player.inventory[10]).toBeNull();
    expect(state.player.inventory[11]).toMatchObject({
      itemId: 'dirt',
      count: 4,
      favorited: true,
    });
    expect(state.player.inventory[12]).toMatchObject({
      itemId: 'stone',
      count: 3,
      favorited: true,
    });

    const storedSword = chest.slots.find(
      (slot) => slot?.itemId === 'iron_sword',
    );
    expect(storedSword).toMatchObject({
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    });
    expect(
      chest.slots.find((slot) => slot?.itemId === 'stone')?.count,
    ).toBe(10);
  });

  it('loots every chest slot back and keeps the item prefix', () => {
    const state = makeState(makeEmptyWorld());
    const chest = makeChest();
    chest.slots[0] = { itemId: 'stone', count: 10 };
    chest.slots[1] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    };
    chest.slots[2] = { itemId: 'dirt', count: 4 };

    expect(lootAllFromChest(state, chest)).toBe(15);
    expect(state.player.inventory.some((slot) => slot?.itemId === 'stone')).toBe(
      true,
    );
    const retrievedSword = state.player.inventory.find(
      (slot) => slot?.itemId === 'iron_sword',
    );
    expect(retrievedSword).toMatchObject({
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    });
    expect(state.player.inventory.some((slot) => slot?.itemId === 'dirt')).toBe(
      true,
    );
    expect(chest.slots.every((slot) => slot === null)).toBe(true);
  });

  it('sorts and merges plain stacks while preserving prefixed gear', () => {
    const chest = makeChest();
    chest.slots[0] = { itemId: 'stone', count: 3 };
    chest.slots[1] = { itemId: 'stone', count: 5 };
    chest.slots[2] = { itemId: 'dirt', count: 2 };
    chest.slots[5] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    };
    chest.slots[7] = { itemId: 'stone', count: 4 };

    expect(sortStorageChest(chest)).toBe(true);

    expect(chest.slots[0]).toMatchObject({
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    });
    expect(chest.slots[1]).toEqual({ itemId: 'dirt', count: 2 });
    expect(chest.slots[2]).toEqual({ itemId: 'stone', count: 12 });
    expect(chest.slots.filter((slot) => slot !== null)).toHaveLength(3);
  });

  it('quick-stacks into nearby matching chests with an exact transfer list', () => {
    const world = makeEmptyWorld();
    const chest = makeChest(10, 10);
    chest.slots[0] = { itemId: 'stone', count: 10 };
    world.storageChests = [chest];

    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = { itemId: 'stone', count: 5 };
    player.inventory[9] = { itemId: 'stone', count: 7 };
    player.inventory[10] = {
      itemId: 'stone',
      count: 2,
      favorited: true,
    };
    player.inventory[11] = { itemId: 'dirt', count: 3 };
    const state = makeState(world, player);

    const result = quickStackToNearbyChests(state);

    expect(result).toEqual({
      movedItems: 7,
      affectedChests: 1,
      transfers: [
        { itemId: 'stone', chestTx: 10, chestTy: 10, count: 7 },
      ],
    });
    expect(chest.slots[0]).toEqual({ itemId: 'stone', count: 17 });
    expect(player.inventory[0]).toMatchObject({
      itemId: 'stone',
      count: 5,
    });
    expect(player.inventory[9]).toBeNull();
    expect(player.inventory[10]).toMatchObject({
      itemId: 'stone',
      count: 2,
      favorited: true,
    });
    expect(player.inventory[11]).toMatchObject({
      itemId: 'dirt',
      count: 3,
    });
  });
});

describe('v2.18.0 vanity transmog and real defense isolation', () => {
  it('equips and unequips all four dedicated vanity outfits', () => {
    for (const itemId of VANITY_IDS) {
      const player = makePlayerAt(100, 100);
      player.inventory[0] = { itemId, count: 1 };

      expect(isVanityEquippableItem(itemId)).toBe(true);
      expect(equipVanityArmor(player, 0)).toBe(true);
      expect(player.equippedVanityArmor).toBe(itemId);
      expect(player.inventory[0]).toBeNull();
      expect(getVisualArmorItem(player)).toBe(itemId);

      expect(unequipVanityArmor(player)).toBe(true);
      expect(player.equippedVanityArmor).toBeNull();
      expect(player.inventory[0]).toMatchObject({ itemId, count: 1 });
    }
  });

  it('accepts regular armor as a skin without changing defense math', () => {
    const player = makePlayerAt(100, 100);
    player.equippedArmor = 'copper_armor';
    player.accessories = ['mining_helmet', null, null];
    player.accessoryPrefixes = ['warding', null, null];
    player.inventory[0] = { itemId: 'iron_armor', count: 1 };

    expect(isVanityEquippableItem('iron_armor')).toBe(true);
    expect(getPlayerDefense(player)).toBe(10);
    expect(equipVanityArmor(player, 0)).toBe(true);

    expect(player.equippedArmor).toBe('copper_armor');
    expect(player.equippedVanityArmor).toBe('iron_armor');
    expect(getVisualArmorItem(player)).toBe('iron_armor');
    // Real armor (4) + mining helmet (2) + warding prefix (4); the iron skin's
    // 8 defense must never be counted, and the copper armor must not be lost.
    expect(getPlayerDefense(player)).toBe(10);
    expect(ITEMS.iron_armor.defense).toBe(8);
  });

  it('prefers the vanity slot visually and falls back to real armor', () => {
    const player = makePlayerAt(100, 100);
    player.equippedArmor = 'iron_armor';
    expect(getVisualArmorItem(player)).toBe('iron_armor');

    player.inventory[0] = { itemId: 'hero_outfit', count: 1 };
    expect(equipVanityArmor(player, 0)).toBe(true);
    expect(getVisualArmorItem(player)).toBe('hero_outfit');

    expect(unequipVanityArmor(player)).toBe(true);
    expect(getVisualArmorItem(player)).toBe('iron_armor');
    expect(player.inventory[0]).toMatchObject({
      itemId: 'hero_outfit',
      count: 1,
    });
  });
});

describe('v2.18.0 save compatibility for vanity and bed respawn', () => {
  it('round-trips vanity and bed spawn, resetting sleep on load', () => {
    const world = makeEmptyWorld(60, 40);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.equippedVanityArmor = 'hero_outfit';
    player.spawnX = 321;
    player.spawnY = 654;
    player.sleeping = true;
    player.bedTileX = 4;
    player.bedTileY = 5;
    const state = makeState(world, player);

    const json = serializeGameState(state);
    const restored = makeState(makeEmptyWorld(60, 40));

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.player.equippedVanityArmor).toBe('hero_outfit');
    expect(restored.player.spawnX).toBe(321);
    expect(restored.player.spawnY).toBe(654);
    expect(restored.player.sleeping).toBe(false);
    expect(restored.player.bedTileX).toBeUndefined();
    expect(restored.player.bedTileY).toBeUndefined();
  });

  it('loads legacy saves without the vanity field without errors', () => {
    const world = makeEmptyWorld(60, 40);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.equippedVanityArmor = 'princess_dress';
    const state = makeState(world, player);

    const parsed = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    const playerRaw = parsed.player as Record<string, unknown>;
    delete playerRaw.equippedVanityArmor;

    const restored = makeState(makeEmptyWorld(60, 40));

    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(restored.player.equippedVanityArmor).toBeNull();
    expect(restored.player.sleeping).not.toBe(true);
  });
});

describe('v2.18.0 item tooltip presentation', () => {
  it('renders signature weapon stats, category and a valid prefix', () => {
    const html = renderItemTooltipHtml(
      'terrarian_yoyo',
      1,
      '按住左键发射追踪光球',
      { prefix: 'legendary' },
    );

    expect(html).toContain('⚔️ 伤害 118');
    expect(html).toContain('近战武器');
    expect(html).toContain('传奇 泰拉悠悠球');
    expect(html).toContain('传奇词缀');
    expect(html).toContain('按住左键发射追踪光球');
  });

  it('labels vanity outfits and assigns their pink rarity accent', () => {
    const html = renderItemTooltipHtml('familiar_wig');

    expect(html).toContain('时装外观');
    expect(html).toContain(ITEMS.familiar_wig.description);
    expect(getItemRarityColor(ITEMS.familiar_wig)).toBe('#f9a8d4');
    expect(getItemRarityColor(ITEMS.terrarian_yoyo)).toBe('#38bdf8');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
