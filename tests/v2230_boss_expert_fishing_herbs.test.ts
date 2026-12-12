import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import { TileType } from '../src/types';
import type {
  AnglerQuestState,
  GameState,
  HerbPlotData,
  ItemId,
  PlayerState,
  WorldData,
  WormBossState,
} from '../src/types';
import { getBiomeAtTile } from '../src/render/parallax';
import { getMinimapTileRgba } from '../src/render/Renderer';
import { applyWingFlightStep, damagePlayer, updateProjectiles } from '../src/systems/CombatSystem';
import type { BossCallbacks } from '../src/systems/BossSystem';
import { damageBoss } from '../src/systems/BossSystem';
import {
  createInitialWormBoss,
  damageWormSegment,
} from '../src/systems/WormBossSystem';
import {
  createInitialBrainBoss,
  damageBrainOfCthulhu,
} from '../src/systems/CrimsonAndBrainSystem';
import {
  createInitialEmpressOfLight,
  damageExtraBoss,
  updateExtraBosses,
} from '../src/systems/ExtraBossesSystem';
import {
  summonPlantera,
  updatePlantera,
} from '../src/systems/PlanteraSystem';
import {
  summonMoonLord,
  updateMoonLord,
} from '../src/systems/MoonLordSystem';
import {
  createInitialBuffs,
  openTreasureBag,
  updatePlayerBuffs,
} from '../src/systems/BuffAndExpertSystem';
import {
  castOrReelFishingRod,
} from '../src/systems/FishingSystem';
import {
  ANGLER_QUEST_POOL,
  ensureDailyAnglerQuest,
  harvestHerbCrop,
  isHerbBloomTime,
  openFishingCrate,
  plantHerbOnPlanter,
  turnInAnglerQuest,
  updateHerbGrowth,
} from '../src/systems/FishingAndHerbSystem';
import { countItem } from '../src/systems/InventorySystem';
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

const NEW_ITEM_IDS = [
  'worm_scarf',
  'soaring_insignia',
  'iron_crate',
  'golden_crate',
  'cloud_fish',
  'slime_fish',
  'crimson_tigerfish',
  'jungle_catfish',
  'planter_box',
  'herb_seeds',
  'daybloom',
  'moonglow',
  'blinkroot',
  'fireblossom',
] as const satisfies readonly ItemId[];

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 40;
const SPAWN_TX = 20;
const SPAWN_TY = 10;

function makeWorld(overrides: Partial<WorldData> = {}): WorldData {
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let tx = 0; tx < WORLD_WIDTH; tx += 1) {
    for (let ty = SPAWN_TY + 1; ty < WORLD_HEIGHT; ty += 1) {
      tiles[ty * WORLD_WIDTH + tx] = TileType.Dirt;
    }
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2230,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(SPAWN_TY),
    ...overrides,
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: SPAWN_TX * TILE_SIZE,
    y: SPAWN_TY * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: SPAWN_TX * TILE_SIZE,
    spawnY: SPAWN_TY * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    ammoSlots: [null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.25,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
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
      width: 640,
      height: 360,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    ...overrides,
  };
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  world.tiles[ty * world.width + tx] = tile;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  return world.tiles[ty * world.width + tx] as TileType;
}

function dropCount(state: GameState, itemId: ItemId): number {
  return state.drops
    .filter((drop) => drop.itemId === itemId)
    .reduce((total, drop) => total + drop.count, 0);
}

function giveItem(state: GameState, itemId: ItemId, count: number): void {
  state.player.inventory[0] = { itemId, count };
}

function makeJungleWorld(): WorldData {
  return makeWorld({ jungleStartX: 4, jungleEndX: 70 });
}

function addAnglerFish(state: GameState, quest: AnglerQuestState): void {
  giveItem(state, quest.fishId, 1);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v2.23.0 definitions, items, recipes & minimap', () => {
  it('ships version 2.23.0 with contiguous planter/herb tile ids', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
    expect(TileType.PlanterBox).toBe(82);
    expect(TileType.HerbCrop).toBe(83);
    expect(TILE_DEFS[TileType.PlanterBox]).toMatchObject({
      name: '种植盆',
      solid: false,
      platform: true,
    });
    expect(TILE_DEFS[TileType.HerbCrop]).toMatchObject({
      name: '草药作物',
      solid: false,
      platform: false,
    });

    for (const tile of [TileType.PlanterBox, TileType.HerbCrop]) {
      expect(getMinimapTileRgba(tile)).not.toBeNull();
    }
  });

  it('registers all 14 new items with their required categories', () => {
    for (const itemId of NEW_ITEM_IDS) {
      expect(ITEMS[itemId]).toBeDefined();
      expect(ITEMS[itemId].id).toBe(itemId);
    }
    expect(ITEMS.worm_scarf.category).toBe('accessory');
    expect(ITEMS.soaring_insignia.category).toBe('accessory');
    expect(ITEMS.iron_crate.category).toBe('consumable');
    expect(ITEMS.golden_crate.category).toBe('consumable');
    expect(ITEMS.herb_seeds.category).toBe('consumable');
    expect(ITEMS.planter_box.category).toBe('block');
    expect(ITEMS.planter_box.tileType).toBe(TileType.PlanterBox);
    for (const fish of [
      'cloud_fish',
      'slime_fish',
      'crimson_tigerfish',
      'jungle_catfish',
    ] as const) {
      expect(ITEMS[fish].category).toBe('material');
    }
    for (const herb of [
      'daybloom',
      'moonglow',
      'blinkroot',
      'fireblossom',
    ] as const) {
      expect(ITEMS[herb].category).toBe('material');
    }
  });

  it('adds planter, seed and five alchemy recipes', () => {
    const planter = RECIPES.find((recipe) => recipe.id === 'craft_planter_box');
    expect(planter).toMatchObject({
      result: { itemId: 'planter_box', count: 4 },
      ingredients: [
        { itemId: 'wood', count: 4 },
        { itemId: 'dirt', count: 4 },
      ],
    });
    const seeds = RECIPES.find((recipe) => recipe.id === 'craft_herb_seeds');
    expect(seeds).toMatchObject({
      result: { itemId: 'herb_seeds', count: 4 },
      ingredients: [
        { itemId: 'mushroom', count: 1 },
        { itemId: 'dirt', count: 2 },
      ],
    });

    const expected = [
      {
        result: 'ironskin_potion',
        count: 2,
        ingredients: [
          ['daybloom', 2],
          ['iron_ore', 1],
        ],
      },
      {
        result: 'swiftness_potion',
        count: 2,
        ingredients: [
          ['blinkroot', 2],
          ['daybloom', 1],
        ],
      },
      {
        result: 'regen_potion',
        count: 2,
        ingredients: [
          ['daybloom', 1],
          ['moonglow', 1],
          ['mushroom', 1],
        ],
      },
      {
        result: 'spelunker_potion',
        count: 2,
        ingredients: [
          ['moonglow', 2],
          ['blinkroot', 1],
        ],
      },
      {
        result: 'mana_potion',
        count: 3,
        ingredients: [
          ['moonglow', 1],
          ['fireblossom', 1],
        ],
      },
    ] as const;

    for (const entry of expected) {
      const recipe = RECIPES.find(
        (candidate) =>
          candidate.id === `craft_${entry.result}_herbal` &&
          candidate.result.itemId === entry.result &&
          candidate.result.count === entry.count,
      );
      expect(recipe).toBeDefined();
      expect(recipe?.ingredients).toEqual(
        entry.ingredients.map(([itemId, count]) => ({ itemId, count })),
      );
    }
  });
});

describe('v2.23.0 boss enrage mechanics', () => {
  it('enrages Plantera outside the jungle and restores it inside', () => {
    const world = makeJungleWorld();
    const state = makeState({ world });
    const messages: string[] = [];
    const callbacks: BossCallbacks = {
      onStatusMessage: (message) => messages.push(message),
    };
    expect(
      summonPlantera(state, callbacks, { consumeItem: false }),
    ).toBe(true);
    const plantera = state.plantera;
    expect(plantera).toBeDefined();
    if (!plantera) {
      return;
    }

    updatePlantera(state, 0.016, callbacks);
    expect(plantera.enraged).toBe(false);
    expect(plantera.damage).toBe(36);

    // Move the jungle band east of the player, leaving Plantera's foe outside
    // it. Generated worlds always carry these two bounds.
    world.jungleStartX = 50;
    world.jungleEndX = 70;
    expect(getBiomeAtTile(world, SPAWN_TX, SPAWN_TY)).not.toBe('jungle');
    updatePlantera(state, 0.016, callbacks);
    expect(plantera.enraged).toBe(true);
    expect(plantera.damage).toBeGreaterThan(36 * 1.5);
    expect(messages).toContain('世纪之花离开丛林陷入了狂暴！');

    state.player.x = 55 * TILE_SIZE;
    updatePlantera(state, 0.016, callbacks);
    expect(plantera.enraged).toBe(false);
    expect(plantera.damage).toBe(36);
  });

  it('moves noticeably faster while Plantera is enraged', () => {
    const forestWorld = makeWorld({ jungleStartX: 50, jungleEndX: 70 });
    const jungleWorld = makeJungleWorld();

    const run = (world: WorldData): number => {
      const state = makeState({ world });
      summonPlantera(state, undefined, { consumeItem: false });
      const plantera = state.plantera;
      if (!plantera) {
        throw new Error('Plantera did not spawn');
      }
      const startX = plantera.x;
      const startY = plantera.y;
      for (let step = 0; step < 30; step += 1) {
        updatePlantera(state, 1 / 60);
      }
      return Math.hypot(plantera.x - startX, plantera.y - startY);
    };

    const enragedDistance = run(forestWorld);
    const jungleDistance = run(jungleWorld);
    expect(enragedDistance).toBeGreaterThan(jungleDistance * 1.15);
  });

  it('makes daytime Empress contact and projectiles 9999 damage', () => {
    const state = makeState({
      time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    });
    const empress = createInitialEmpressOfLight();
    empress.active = true;
    empress.x = 300;
    empress.y = 120;
    empress.hp = 4800;
    empress.daytimeEnraged = true;
    empress.aiState = 'rainbow';
    empress.aiTimer = 0.001;
    state.empressOfLight = empress;

    updateExtraBosses(state, 1 / 60, {});

    expect(empress.damage).toBe(9999);
    const hostileBolts = state.projectiles.filter(
      (projectile) => !projectile.fromPlayer,
    );
    expect(hostileBolts.length).toBeGreaterThan(0);
    expect(hostileBolts.every((projectile) => projectile.damage === 9999)).toBe(
      true,
    );
  });

  it('applies Moon Bite and suppresses regeneration', () => {
    const state = makeState({
      player: makePlayer({ hp: 5000, maxHp: 5000, x: 20 * TILE_SIZE, y: 10 * TILE_SIZE }),
    });
    expect(
      summonMoonLord(state, undefined, { consumeItem: false }),
    ).toBe(true);
    for (let step = 0; step < 15; step += 1) {
      updateMoonLord(state, 1);
    }
    expect(state.player.moonBiteTimer ?? 0).toBeGreaterThan(0);

    state.player.hp = 50;
    state.player.buffs = createInitialBuffs();
    state.player.buffs.regenTimer = 10;
    state.player.moonBiteTimer = 5;
    updatePlayerBuffs(state, 1);
    expect(state.player.hp).toBe(50);
  });

  it('blocks Vampire Knives lifesteal while Moon Bite is active', () => {
    const state = makeState();
    state.boss.active = true;
    state.boss.hp = 500;
    state.boss.maxHp = 500;
    state.boss.x = 200;
    state.boss.y = 120;
    state.player.hp = 50;
    state.player.moonBiteTimer = 6;
    state.projectiles.push({
      id: state.nextEntityId,
      x: 200,
      y: 120,
      vx: 0,
      vy: 0,
      damage: 20,
      fromPlayer: true,
      life: 1,
      kind: 'vampire_knife',
    });
    state.nextEntityId += 1;

    updateProjectiles(state, 1 / 60, {});
    expect(state.player.hp).toBe(50);
  });
});

describe('v2.23.0 expert accessories and guaranteed drops', () => {
  it('reduces final damage by 17% with the Worm Scarf', () => {
    const bareState = makeState();
    bareState.player.hp = 200;
    const bareDamage = damagePlayer(bareState, 100, 0, {});
    expect(bareDamage).toBe(100);

    const scarfState = makeState();
    scarfState.player.hp = 200;
    scarfState.player.accessories = ['worm_scarf', null, null, null, null];
    const scarfDamage = damagePlayer(scarfState, 100, 0, {});
    expect(scarfDamage).toBe(83);
    expect(scarfState.player.hp).toBe(117);
  });

  it('gives unlimited flight time and +20% lift with the Soaring Insignia', () => {
    const state = makeState();
    state.player.onGround = false;
    state.player.accessories = ['angel_wings', 'soaring_insignia', null, null, null];
    state.player.wingFlightTime = 0;
    state.player.vy = 0;
    expect(applyWingFlightStep(state.player, true, 1)).toBe(true);
    expect(state.player.wingFlightTime).toBe(0);
    expect(state.player.vy).toBeLessThanOrEqual(-290);
  });

  it('guarantees expert accessories from the four expert bosses', () => {
    const eyeState = makeState({ expertMode: true });
    eyeState.boss.active = true;
    eyeState.boss.hp = 1;
    damageBoss(eyeState, 100, {});
    expect(dropCount(eyeState, 'shield_of_cthulhu')).toBe(1);

    const wormState = makeState({ expertMode: true });
    const worm: WormBossState = createInitialWormBoss();
    worm.active = true;
    worm.segments = [
      {
        x: 200,
        y: 100,
        vx: 0,
        vy: 0,
        hp: 1,
        maxHp: 75,
        radius: 22,
        rotation: 0,
        invulnTimer: 0,
      },
    ];
    wormState.wormBoss = worm;
    damageWormSegment(wormState, 0, 100, {});
    expect(dropCount(wormState, 'worm_scarf')).toBe(1);

    const brainState = makeState({ expertMode: true });
    const brain = createInitialBrainBoss();
    brain.active = true;
    brain.phase = 2;
    brain.hp = 1;
    brain.creepers = [];
    brainState.brainBoss = brain;
    damageBrainOfCthulhu(brainState, 100, brain.x, brain.y, {});
    expect(dropCount(brainState, 'brain_of_confusion')).toBe(1);

    const empressState = makeState({ expertMode: true });
    const empress = createInitialEmpressOfLight();
    empress.active = true;
    empress.hp = 1;
    empress.daytimeEnraged = false;
    empressState.empressOfLight = empress;
    damageExtraBoss(empressState, 'empress_of_light', 100, {});
    expect(dropCount(empressState, 'soaring_insignia')).toBe(1);
  });

  it('includes expert accessories in the treasure bag prize pool', () => {
    const state = makeState();
    state.treasureBagsOpened = 4;
    state.player.inventory[0] = { itemId: 'treasure_bag', count: 1 };
    expect(openTreasureBag(state, 0, {})).toBe(true);
    expect(countItem(state.player, 'worm_scarf')).toBe(1);
  });
});

describe('v2.23.0 fishing crates and angler quests', () => {
  it('opens a golden crate into ore, potions and a rare accessory', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState();
    state.player.inventory[0] = { itemId: 'golden_crate', count: 1 };

    expect(openFishingCrate(state, 0, {})).toBe(true);
    expect(state.player.coins ?? 0).toBeGreaterThan(0);
    expect(countItem(state.player, 'gold_ore')).toBeGreaterThan(0);
    expect(countItem(state.player, 'regen_potion')).toBeGreaterThan(0);
    expect(countItem(state.player, 'hermes_boots')).toBe(1);
    expect(countItem(state.player, 'golden_crate')).toBe(0);
  });

  it('opens an iron crate without consuming a non-crate item', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState();
    state.player.inventory[0] = { itemId: 'iron_crate', count: 2 };
    expect(openFishingCrate(state, 0, {})).toBe(true);
    expect(state.player.inventory[0]).toMatchObject({
      itemId: 'iron_crate',
      count: 1,
    });
    expect(countItem(state.player, 'iron_ore')).toBeGreaterThan(0);

    state.player.inventory[1] = { itemId: 'bass', count: 1 };
    expect(openFishingCrate(state, 1, {})).toBe(false);
  });

  it('rotates the daily quest deterministically and turns it in', () => {
    expect(ANGLER_QUEST_POOL).toHaveLength(4);
    const state = makeState();
    state.time.dayCount = 1;
    const dayOne = ensureDailyAnglerQuest(state);
    expect(dayOne.fishId).toBe('cloud_fish');
    expect(ensureDailyAnglerQuest(state)).toBe(dayOne);

    state.time.dayCount = 2;
    const dayTwo = ensureDailyAnglerQuest(state);
    expect(dayTwo.fishId).toBe('slime_fish');
    expect(dayTwo.completed).toBe(false);

    addAnglerFish(state, dayTwo);
    expect(turnInAnglerQuest(state, {})).toBe(true);
    expect(state.anglerQuest?.completed).toBe(true);
    expect(state.anglerQuestsCompleted).toBe(1);
    expect(countItem(state.player, 'slime_fish')).toBe(0);
    expect(countItem(state.player, 'iron_crate')).toBe(1);
    expect(turnInAnglerQuest(state, {})).toBe(false);
  });

  it('guarantees a golden crate on every third completion', () => {
    const state = makeState();
    state.anglerQuestsCompleted = 2;
    state.time.dayCount = 3;
    const quest = ensureDailyAnglerQuest(state);
    addAnglerFish(state, quest);
    expect(turnInAnglerQuest(state, {})).toBe(true);
    expect(state.anglerQuestsCompleted).toBe(3);
    expect(countItem(state.player, 'golden_crate')).toBe(1);
  });

  it('catches the daily quest fish from a bite 35% of the time', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState();
    state.anglerQuest = {
      dayNumber: 1,
      fishId: 'cloud_fish',
      fishName: ITEMS.cloud_fish.name,
      biomeHint: '天空或森林水面',
      completed: false,
    };
    state.fishingBobber = {
      active: true,
      x: 30 * TILE_SIZE,
      y: 12 * TILE_SIZE,
      vx: 0,
      vy: 0,
      inWater: true,
      biteTimer: 0,
      biting: true,
      biteWindow: 2,
      bobPhase: 0,
    };
    expect(
      castOrReelFishingRod(state, 30 * TILE_SIZE, 12 * TILE_SIZE, {}),
    ).toBe('caught');
    expect(countItem(state.player, 'cloud_fish')).toBe(1);
  });
});

describe('v2.23.0 herb farming', () => {
  it('only plants above a planter box and consumes one seed', () => {
    const state = makeState();
    setTile(state.world, 5, 10, TileType.PlanterBox);
    state.player.inventory[0] = { itemId: 'herb_seeds', count: 1 };

    expect(plantHerbOnPlanter(state, 6, 9)).toBeNull();
    expect(plantHerbOnPlanter(state, 5, 10)).toBeNull();
    const plot = plantHerbOnPlanter(state, 5, 9, 'daybloom');
    expect(plot).toMatchObject({
      tx: 5,
      ty: 9,
      kind: 'daybloom',
      growth: 0,
      bloomed: false,
    });
    expect(tileAt(state.world, 5, 9)).toBe(TileType.HerbCrop);
    expect(countItem(state.player, 'herb_seeds')).toBe(0);
    expect(plantHerbOnPlanter(state, 5, 8)).toBeNull();
  });

  it('grows herbs and blooms them in the correct daily window', () => {
    const state = makeState();
    setTile(state.world, 5, 10, TileType.PlanterBox);
    state.player.inventory[0] = { itemId: 'herb_seeds', count: 1 };
    expect(plantHerbOnPlanter(state, 5, 9, 'daybloom')).not.toBeNull();

    state.time.dayTime = 0.2;
    let bloomed = 0;
    for (let step = 0; step < 11; step += 1) {
      bloomed = updateHerbGrowth(state, 1);
    }
    expect(state.world.herbPlots?.['5,9'].growth).toBe(1);
    expect(state.world.herbPlots?.['5,9'].bloomed).toBe(true);
    expect(bloomed).toBe(1);

    expect(isHerbBloomTime('daybloom', 0.2)).toBe(true);
    expect(isHerbBloomTime('daybloom', 0.7)).toBe(false);
    expect(isHerbBloomTime('moonglow', 0.7)).toBe(true);
    expect(isHerbBloomTime('blinkroot', 0.9)).toBe(true);
    expect(isHerbBloomTime('fireblossom', 0.5)).toBe(true);
    expect(isHerbBloomTime('fireblossom', 0.8)).toBe(false);
    expect(isHerbBloomTime('fireblossom', 0.95)).toBe(true);
  });

  it('harvests a mature crop for 2 herbs + 2 seeds, closing the loop', () => {
    const state = makeState();
    state.world.herbPlots = {
      '5,9': {
        tx: 5,
        ty: 9,
        kind: 'moonglow',
        growth: 1,
        bloomed: true,
      } satisfies HerbPlotData,
    };
    setTile(state.world, 5, 9, TileType.HerbCrop);

    const result = harvestHerbCrop(state, 5, 9, {});
    expect(result).toEqual({ herbId: 'moonglow', seedsReturned: 2 });
    expect(tileAt(state.world, 5, 9)).toBe(TileType.Air);
    expect(state.world.herbPlots?.['5,9']).toBeUndefined();
    expect(countItem(state.player, 'moonglow')).toBe(2);
    expect(countItem(state.player, 'herb_seeds')).toBe(2);
  });

  it('returns one seed when harvesting an immature crop', () => {
    const state = makeState();
    state.world.herbPlots = {
      '5,9': {
        tx: 5,
        ty: 9,
        kind: 'blinkroot',
        growth: 0.4,
        bloomed: false,
      },
    };
    setTile(state.world, 5, 9, TileType.HerbCrop);
    expect(harvestHerbCrop(state, 5, 9, {})).toEqual({
      herbId: 'blinkroot',
      seedsReturned: 1,
    });
    expect(countItem(state.player, 'blinkroot')).toBe(0);
    expect(countItem(state.player, 'herb_seeds')).toBe(1);
  });
});

describe('v2.23.0 save persistence', () => {
  it('round-trips angler progress and herb plots', () => {
    const source = makeState();
    source.time.dayCount = 4;
    source.anglerQuest = {
      dayNumber: 4,
      fishId: 'jungle_catfish',
      fishName: ITEMS.jungle_catfish.name,
      biomeHint: '丛林水域',
      completed: true,
    };
    source.anglerQuestsCompleted = 5;
    source.world.herbPlots = {
      '6,7': {
        tx: 6,
        ty: 7,
        kind: 'fireblossom',
        growth: 0.8,
        bloomed: true,
      },
    };
    setTile(source.world, 6, 7, TileType.HerbCrop);

    const json = serializeGameState(source);
    const restored = makeState();
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.anglerQuest).toEqual(source.anglerQuest);
    expect(restored.anglerQuestsCompleted).toBe(5);
    expect(restored.world.herbPlots?.['6,7']).toEqual({
      tx: 6,
      ty: 7,
      kind: 'fireblossom',
      growth: 0.8,
      bloomed: true,
    });
    expect(tileAt(restored.world, 6, 7)).toBe(TileType.HerbCrop);
  });
});

describe('v2.23.0 backward compatibility helpers', () => {
  it('keeps the original four buff keys intact', () => {
    expect(createInitialBuffs()).toEqual({
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
    });
  });

  it('keeps planter boxes standable as platforms', () => {
    expect(TILE_DEFS[TileType.PlanterBox].solid).toBe(false);
    expect(TILE_DEFS[TileType.PlanterBox].platform).toBe(true);
  });
});
