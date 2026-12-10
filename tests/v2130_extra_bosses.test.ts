import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, ITEMS, RECIPES, TILE_SIZE } from '../src/constants';
import type {
  ExtraBossKind,
  GameState,
  ItemId,
  PlayerState,
  WorldData,
} from '../src/types';
import type { BossCallbacks } from '../src/systems/BossSystem';
import {
  EXTRA_BOSS_SUMMON_ITEMS,
  createInitialDukeFishron,
  createInitialEmpressOfLight,
  createInitialGolem,
  createInitialQueenSlime,
  damageExtraBoss,
  damageExtraBossesAtCircle,
  findNearestActiveExtraBoss,
  isAnyExtraBossActive,
  isAnyExtraBossDefeated,
  summonExtraBoss,
  updateExtraBosses,
} from '../src/systems/ExtraBossesSystem';
import { castMagicWeapon, performMeleeAttack } from '../src/systems/CombatSystem';
import { getMaxWingFlightTime } from '../src/render/ZenithVfx';
import { selectBgmTrack } from '../src/audio/SoundEngine';
import { computeBossProgress } from '../src/ui/BossChecklist';
import {
  drawExtraBossBars,
  drawExtraBosses,
} from '../src/render/ExtraBossesVisuals';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';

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

const EXTRA_BOSS_KINDS = [
  'queen_slime',
  'golem',
  'duke_fishron',
  'empress_of_light',
] as const satisfies readonly ExtraBossKind[];

const NEW_EXTRA_BOSS_ITEMS = [
  'gelatin_crystal',
  'lihzahrd_power_cell',
  'truffle_worm',
  'prismatic_lacewing',
  'blade_staff',
  'gelatinous_pillion',
  'sun_stone',
  'picksaw',
  'razorblade_typhoon',
  'fishron_wings',
  'nightglow',
  'terraprisma',
] as const satisfies readonly ItemId[];

const WORLD_WIDTH = 120;
const WORLD_HEIGHT = 40;
const GROUND_ROW = 20;

function makeWorld(): WorldData {
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let y = GROUND_ROW; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      tiles[y * WORLD_WIDTH + x] = 1;
    }
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2130,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(GROUND_ROW),
  };
}

function makePlayer(): PlayerState {
  return {
    x: 30 * TILE_SIZE,
    y: GROUND_ROW * TILE_SIZE - 32,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 400,
    maxHp: 400,
    mana: 200,
    maxMana: 200,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 30 * TILE_SIZE,
    spawnY: GROUND_ROW * TILE_SIZE - 32,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeState(): GameState {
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
    queenSlime: createInitialQueenSlime(),
    golem: createInitialGolem(),
    dukeFishron: createInitialDukeFishron(),
    empressOfLight: createInitialEmpressOfLight(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: {
      x: 0,
      y: 0,
      width: 960,
      height: 640,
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

const callbacks: BossCallbacks = {};

function giveItem(state: GameState, itemId: ItemId, count = 1): void {
  state.player.inventory[0] = { itemId, count };
}

function inventoryCount(state: GameState, itemId: ItemId): number {
  return state.player.inventory.reduce(
    (total, stack) =>
      stack && stack.itemId === itemId ? total + stack.count : total,
    0,
  );
}

function dropCount(state: GameState, itemId: ItemId): number {
  return state.drops
    .filter((drop) => drop.itemId === itemId)
    .reduce((total, drop) => total + drop.count, 0);
}

function summonWithItem(state: GameState, kind: ExtraBossKind): boolean {
  giveItem(state, EXTRA_BOSS_SUMMON_ITEMS[kind], 1);
  return summonExtraBoss(state, kind, callbacks);
}

function activateExtraBoss(state: GameState, kind: ExtraBossKind): void {
  switch (kind) {
    case 'queen_slime':
      if (state.queenSlime) {
        state.queenSlime.active = true;
      }
      break;
    case 'golem':
      if (state.golem) {
        state.golem.active = true;
      }
      break;
    case 'duke_fishron':
      if (state.dukeFishron) {
        state.dukeFishron.active = true;
      }
      break;
    case 'empress_of_light':
      if (state.empressOfLight) {
        state.empressOfLight.active = true;
      }
      break;
  }
}

function projectileKinds(state: GameState): string[] {
  return state.projectiles
    .map((projectile) => projectile.kind)
    .filter((kind): kind is NonNullable<typeof kind> => typeof kind === 'string');
}

function createMockContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: (): void => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
      // Deliberately emulate an older headless canvas without roundRect.
      if (property === 'roundRect') {
        return undefined;
      }
      if (property === 'measureText') {
        return () => ({ width: 132 });
      }
      if (
        property === 'createLinearGradient' ||
        property === 'createRadialGradient'
      ) {
        return () => gradient;
      }
      const existing = Reflect.get(object, property);
      if (existing !== undefined) {
        return existing;
      }
      return () => undefined;
    },
    set(object, property, value) {
      return Reflect.set(object, property, value);
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('v2.13.0 extra boss manifest, items and recipes', () => {
  it('advertises the 2.13.0 package version with a 2.x semver shape', () => {
    const version = readPackageManifest().version;
    expect(version).toBe('2.13.0');
    expect(version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers all twelve new extra-boss items with complete definitions', () => {
    for (const itemId of NEW_EXTRA_BOSS_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      const item = ITEMS[itemId];
      expect(item.id).toBe(itemId);
      expect(item.name).toMatch(/[\u3400-\u9fff]/);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.maxStack).toBeGreaterThan(0);
    }

    expect(ITEMS.blade_staff).toMatchObject({ category: 'magic', damage: 42 });
    expect(ITEMS.razorblade_typhoon).toMatchObject({
      category: 'magic',
      damage: 74,
    });
    expect(ITEMS.nightglow).toMatchObject({ category: 'magic', damage: 68 });
    expect(ITEMS.terraprisma).toMatchObject({
      category: 'weapon',
      damage: 118,
    });
    expect(ITEMS.picksaw).toMatchObject({
      category: 'pickaxe',
      miningPower: 5,
    });
    expect(ITEMS.fishron_wings).toMatchObject({ category: 'accessory' });
  });

  it('registers all four extra-boss summon recipes', () => {
    for (const kind of EXTRA_BOSS_KINDS) {
      const summonItem = EXTRA_BOSS_SUMMON_ITEMS[kind];
      const recipe = RECIPES.find(
        (entry) => entry.result.itemId === summonItem,
      );
      expect(
        recipe,
        `expected a crafting recipe for ${summonItem}`,
      ).toBeDefined();
      if (!recipe) {
        continue;
      }
      expect(recipe.result).toEqual({ itemId: summonItem, count: 1 });
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      expect(recipe.requiresWorkbench).toBe(true);
      for (const ingredient of recipe.ingredients) {
        expect(Object.hasOwn(ITEMS, ingredient.itemId)).toBe(true);
        expect(ingredient.count).toBeGreaterThan(0);
      }
    }
  });

  it('creates four dormant extra-boss states at full health', () => {
    const factories = {
      queen_slime: createInitialQueenSlime,
      golem: createInitialGolem,
      duke_fishron: createInitialDukeFishron,
      empress_of_light: createInitialEmpressOfLight,
    } as const;

    for (const kind of EXTRA_BOSS_KINDS) {
      const boss = factories[kind]();
      expect(boss.active).toBe(false);
      expect(boss.defeated).toBe(false);
      expect(boss.defeatedCount).toBe(0);
      expect(boss.maxHp).toBeGreaterThan(0);
      expect(boss.hp).toBe(boss.maxHp);
      expect(boss.damage).toBeGreaterThan(0);
      expect(boss.radius).toBeGreaterThan(0);
    }

    expect(createInitialQueenSlime()).toMatchObject({
      name: '史莱姆皇后',
      phase: 1,
    });
    expect(createInitialGolem()).toMatchObject({
      name: '石巨人',
      phase: 1,
      headDetached: false,
    });
    expect(createInitialDukeFishron()).toMatchObject({
      name: '猪龙鱼公爵',
      phase: 1,
      trail: [],
      sharknadoes: [],
    });
    expect(createInitialEmpressOfLight()).toMatchObject({
      name: '光之女皇',
      phase: 1,
      daytimeEnraged: false,
    });
  });

  it('maps every extra boss to its summon item contract', () => {
    expect(EXTRA_BOSS_SUMMON_ITEMS).toEqual({
      queen_slime: 'gelatin_crystal',
      golem: 'lihzahrd_power_cell',
      duke_fishron: 'truffle_worm',
      empress_of_light: 'prismatic_lacewing',
    });
    const summonItems = new Set(Object.values(EXTRA_BOSS_SUMMON_ITEMS));
    expect(summonItems.size).toBe(EXTRA_BOSS_KINDS.length);
  });
});

describe('v2.13.0 Queen Slime', () => {
  it('consumes a gelatin crystal to summon Queen Slime', () => {
    const state = makeState();
    giveItem(state, 'gelatin_crystal', 1);

    expect(summonExtraBoss(state, 'queen_slime', callbacks)).toBe(true);
    expect(inventoryCount(state, 'gelatin_crystal')).toBe(0);
    expect(state.queenSlime?.active).toBe(true);
    expect(state.queenSlime?.name).toBe('史莱姆皇后');
    expect(state.queenSlime?.hp).toBe(state.queenSlime?.maxHp);
  });

  it('rejects a duplicate summon without consuming another gelatin crystal', () => {
    const state = makeState();
    giveItem(state, 'gelatin_crystal', 2);

    expect(summonExtraBoss(state, 'queen_slime', callbacks)).toBe(true);
    expect(inventoryCount(state, 'gelatin_crystal')).toBe(1);

    expect(summonExtraBoss(state, 'queen_slime', callbacks)).toBe(false);
    expect(inventoryCount(state, 'gelatin_crystal')).toBe(1);
    expect(state.queenSlime?.active).toBe(true);
  });

  it('enters phase 2 and spreads holy wings at or below 50% health', () => {
    const state = makeState();
    expect(summonWithItem(state, 'queen_slime')).toBe(true);
    const queen = state.queenSlime;
    if (!queen) {
      throw new Error('expected an active Queen Slime');
    }

    expect(damageExtraBoss(state, 'queen_slime', 900, callbacks)).toBe(true);
    expect(queen.hp).toBeLessThanOrEqual(queen.maxHp * 0.5);
    expect(queen.phase).toBe(2);
    expect(queen.damage).toBe(42);
  });

  it('fires queen_gel projectiles while updating', () => {
    const state = makeState();
    const queen = createInitialQueenSlime();
    queen.active = true;
    queen.phase = 2;
    queen.x = 600;
    queen.y = 300;
    queen.aiState = 'hover';
    queen.aiTimer = 0;
    queen.attackTimer = 0;
    state.queenSlime = queen;

    updateExtraBosses(state, 1 / 60, callbacks);

    const gel = projectileKinds(state).filter((kind) => kind === 'queen_gel');
    expect(gel.length).toBeGreaterThan(0);
    expect(
      state.projectiles.every(
        (projectile) =>
          projectile.kind !== 'queen_gel' || !projectile.fromPlayer,
      ),
    ).toBe(true);
  });

  it('drops the blade staff, gelatinous pillion and coins on defeat', () => {
    const state = makeState();
    expect(summonWithItem(state, 'queen_slime')).toBe(true);
    state.player.coins = 0;

    expect(damageExtraBoss(state, 'queen_slime', 5000, callbacks)).toBe(true);

    expect(dropCount(state, 'blade_staff')).toBe(1);
    expect(dropCount(state, 'gelatinous_pillion')).toBe(1);
    expect(state.player.coins).toBeGreaterThan(0);
    expect(state.queenSlime?.defeated).toBe(true);
    expect(state.queenSlime?.defeatedCount).toBe(1);
    expect(state.queenSlime?.active).toBe(false);
  });
});

describe('v2.13.0 Golem', () => {
  it('consumes a lihzahrd power cell to summon Golem', () => {
    const state = makeState();
    giveItem(state, 'lihzahrd_power_cell', 1);

    expect(summonExtraBoss(state, 'golem', callbacks)).toBe(true);
    expect(inventoryCount(state, 'lihzahrd_power_cell')).toBe(0);
    expect(state.golem?.active).toBe(true);
    expect(state.golem?.name).toBe('石巨人');
  });

  it('punches with both fists and fires twin golem_laser beams', () => {
    const state = makeState();
    const golem = createInitialGolem();
    golem.active = true;
    golem.x = 600;
    golem.y = 300;
    golem.fists[0].punchTimer = 0;
    golem.fists[1].punchTimer = 0;
    golem.laserTimer = 0;
    golem.jumpTimer = 999;
    state.golem = golem;

    updateExtraBosses(state, 1 / 60, callbacks);

    expect(golem.fists.every((fist) => fist.punching)).toBe(true);
    const lasers = projectileKinds(state).filter(
      (kind) => kind === 'golem_laser',
    );
    expect(lasers.length).toBeGreaterThanOrEqual(2);
  });

  it('detaches its head and enters phase 2 at or below 45% health', () => {
    const state = makeState();
    expect(summonWithItem(state, 'golem')).toBe(true);
    const golem = state.golem;
    if (!golem) {
      throw new Error('expected an active Golem');
    }

    expect(damageExtraBoss(state, 'golem', 1870, callbacks)).toBe(true);
    expect(golem.hp).toBeLessThanOrEqual(golem.maxHp * 0.45);
    expect(golem.phase).toBe(2);
    expect(golem.headDetached).toBe(true);
    expect(golem.headX).toBe(golem.x);
    expect(golem.headY).toBeLessThan(golem.y);
  });

  it('drops the sun stone, a mining-power-5 picksaw and coins on defeat', () => {
    const state = makeState();
    expect(summonWithItem(state, 'golem')).toBe(true);
    state.player.coins = 0;

    expect(damageExtraBoss(state, 'golem', 5000, callbacks)).toBe(true);

    expect(dropCount(state, 'sun_stone')).toBe(1);
    expect(dropCount(state, 'picksaw')).toBe(1);
    expect(ITEMS.picksaw.miningPower).toBe(5);
    expect(state.player.coins).toBeGreaterThan(0);
    expect(state.golem?.defeated).toBe(true);
    expect(state.golem?.defeatedCount).toBe(1);
    expect(state.golem?.headDetached).toBe(false);
  });
});

describe('v2.13.0 Duke Fishron', () => {
  it('consumes a truffle worm to summon Duke Fishron', () => {
    const state = makeState();
    giveItem(state, 'truffle_worm', 1);

    expect(summonExtraBoss(state, 'duke_fishron', callbacks)).toBe(true);
    expect(inventoryCount(state, 'truffle_worm')).toBe(0);
    expect(state.dukeFishron?.active).toBe(true);
    expect(state.dukeFishron?.name).toBe('猪龙鱼公爵');
  });

  it('enters phase 2 at 50% health and phase 3 at 18% health', () => {
    const state = makeState();
    expect(summonWithItem(state, 'duke_fishron')).toBe(true);
    const duke = state.dukeFishron;
    if (!duke) {
      throw new Error('expected an active Duke Fishron');
    }

    expect(damageExtraBoss(state, 'duke_fishron', 2100, callbacks)).toBe(true);
    expect(duke.hp).toBeLessThanOrEqual(duke.maxHp * 0.5);
    expect(duke.phase).toBe(2);
    expect(duke.damage).toBe(60);

    duke.invulnTimer = 0;
    duke.hp = 756;
    expect(damageExtraBoss(state, 'duke_fishron', 1, callbacks)).toBe(true);
    expect(duke.hp).toBeLessThanOrEqual(duke.maxHp * 0.18);
    expect(duke.phase).toBe(3);
    expect(duke.damage).toBe(70);
  });

  it('builds a trail, spits fishron_bubble volleys and summons sharknadoes', () => {
    const state = makeState();
    const duke = createInitialDukeFishron();
    duke.active = true;
    duke.x = 600;
    duke.y = 300;
    duke.phase = 1;
    duke.aiState = 'dash';
    duke.aiTimer = 0.01;
    duke.dashCount = 5;
    state.dukeFishron = duke;

    updateExtraBosses(state, 0.02, callbacks);
    expect(duke.trail.length).toBeGreaterThan(0);
    expect(duke.aiState).toBe('bubbles');
    expect(
      projectileKinds(state).filter((kind) => kind === 'fishron_bubble').length,
    ).toBeGreaterThan(0);

    duke.aiTimer = 0.01;
    updateExtraBosses(state, 0.02, callbacks);
    expect(duke.sharknadoes).toHaveLength(2);
    expect(duke.aiState).toBe('tornado');
  });

  it('drops the razorblade typhoon, fishron wings and coins on defeat', () => {
    const state = makeState();
    expect(summonWithItem(state, 'duke_fishron')).toBe(true);
    state.player.coins = 0;

    expect(damageExtraBoss(state, 'duke_fishron', 5000, callbacks)).toBe(true);

    expect(dropCount(state, 'razorblade_typhoon')).toBe(1);
    expect(dropCount(state, 'fishron_wings')).toBe(1);
    expect(state.player.coins).toBeGreaterThan(0);
    expect(state.dukeFishron?.defeated).toBe(true);
    expect(state.dukeFishron?.defeatedCount).toBe(1);
  });
});

describe('v2.13.0 Empress of Light', () => {
  it('does not enrage when summoned at night', () => {
    const state = makeState();
    state.time.dayTime = 0.8;

    expect(summonWithItem(state, 'empress_of_light')).toBe(true);
    expect(state.empressOfLight?.active).toBe(true);
    expect(state.empressOfLight?.daytimeEnraged).toBe(false);
  });

  it('enrages during daytime when dayTime is below 0.6', () => {
    const state = makeState();
    state.time.dayTime = 0.25;

    expect(summonWithItem(state, 'empress_of_light')).toBe(true);
    expect(state.empressOfLight?.daytimeEnraged).toBe(true);
  });

  it('always drops terraprisma and nightglow when a daytime-enraged Empress dies', () => {
    const state = makeState();
    state.time.dayTime = 0.3;
    expect(summonWithItem(state, 'empress_of_light')).toBe(true);
    expect(state.empressOfLight?.daytimeEnraged).toBe(true);
    state.player.coins = 0;

    expect(damageExtraBoss(state, 'empress_of_light', 6000, callbacks)).toBe(
      true,
    );

    expect(dropCount(state, 'terraprisma')).toBe(1);
    expect(dropCount(state, 'nightglow')).toBe(1);
    expect(state.player.coins).toBeGreaterThan(0);
    expect(state.empressOfLight?.defeated).toBe(true);
    expect(state.empressOfLight?.defeatedCount).toBe(1);
  });

  it('fires prismatic_bolt volleys and ethereal_lance sweeps while updating', () => {
    const state = makeState();
    state.time.dayTime = 0.8;
    expect(summonWithItem(state, 'empress_of_light')).toBe(true);
    expect(projectileKinds(state)).toContain('prismatic_bolt');

    const empress = state.empressOfLight;
    if (!empress) {
      throw new Error('expected an active Empress of Light');
    }
    empress.aiState = 'rainbow';
    empress.aiTimer = 0;
    updateExtraBosses(state, 1 / 60, callbacks);

    expect(projectileKinds(state)).toContain('ethereal_lance');
  });
});

describe('v2.13.0 extra-boss combat integration', () => {
  it('damageExtraBossesAtCircle precisely hits the Golem detached head only', () => {
    const state = makeState();
    const queen = state.queenSlime;
    const golem = state.golem;
    if (!queen || !golem) {
      throw new Error('expected initial extra-boss states');
    }

    queen.active = true;
    queen.x = 100;
    queen.y = 100;
    golem.active = true;
    golem.x = 500;
    golem.y = 500;
    golem.headDetached = true;
    golem.headX = 800;
    golem.headY = 500;
    const queenHp = queen.hp;
    const golemHp = golem.hp;

    const hit = damageExtraBossesAtCircle(
      state,
      800,
      500,
      24,
      30,
      callbacks,
    );

    expect(hit).toBe(true);
    expect(golem.hp).toBe(golemHp - 30);
    expect(queen.hp).toBe(queenHp);
  });

  it('findNearestActiveExtraBoss locks onto the nearest active boss including a detached head', () => {
    const state = makeState();
    const queen = state.queenSlime;
    const golem = state.golem;
    if (!queen || !golem) {
      throw new Error('expected initial extra-boss states');
    }

    queen.active = true;
    queen.x = 100;
    queen.y = 100;
    golem.active = true;
    golem.x = 900;
    golem.y = 500;
    golem.headDetached = true;
    golem.headX = 700;
    golem.headY = 300;

    const locked = findNearestActiveExtraBoss(state, 710, 310, 50);
    expect(locked).not.toBeNull();
    expect(locked?.x).toBe(700);
    expect(locked?.y).toBe(300);
    expect(locked?.dist).toBeCloseTo(Math.hypot(10, 10), 5);
    expect(findNearestActiveExtraBoss(state, 710, 310, 5)).toBeNull();
  });

  it('castMagicWeapon fires three enchanted daggers from the blade staff', () => {
    const state = makeState();
    giveItem(state, 'blade_staff', 1);
    state.player.useCooldown = 0;
    state.player.mana = 100;

    expect(castMagicWeapon(state, 800, 300, callbacks)).toBe(true);

    const daggers = state.projectiles.filter(
      (projectile) =>
        projectile.kind === 'enchanted_dagger' && projectile.fromPlayer,
    );
    expect(daggers).toHaveLength(3);
    expect(state.player.mana).toBe(90);
  });

  it('castMagicWeapon fires two typhoon blades from the razorblade typhoon', () => {
    const state = makeState();
    giveItem(state, 'razorblade_typhoon', 1);
    state.player.useCooldown = 0;
    state.player.mana = 100;

    expect(castMagicWeapon(state, 800, 300, callbacks)).toBe(true);

    const blades = state.projectiles.filter(
      (projectile) =>
        projectile.kind === 'typhoon_blade' && projectile.fromPlayer,
    );
    expect(blades).toHaveLength(2);
    expect(blades.every((blade) => blade.homing === true)).toBe(true);
  });

  it('castMagicWeapon fires four nightglow bolts from the nightglow', () => {
    const state = makeState();
    giveItem(state, 'nightglow', 1);
    state.player.useCooldown = 0;
    state.player.mana = 100;

    expect(castMagicWeapon(state, 800, 300, callbacks)).toBe(true);

    const bolts = state.projectiles.filter(
      (projectile) =>
        projectile.kind === 'nightglow_bolt' && projectile.fromPlayer,
    );
    expect(bolts).toHaveLength(4);
    expect(bolts.every((bolt) => bolt.homing === true)).toBe(true);
  });

  it('performMeleeAttack releases two player-side ethereal lances from the terraprisma', () => {
    const state = makeState();
    giveItem(state, 'terraprisma', 1);
    state.player.useCooldown = 0;

    expect(performMeleeAttack(state, 800, 300, callbacks)).toBe(true);

    const lances = state.projectiles.filter(
      (projectile) =>
        projectile.kind === 'ethereal_lance' && projectile.fromPlayer,
    );
    expect(lances).toHaveLength(2);
  });

  it('getMaxWingFlightTime grants 3.2s with fishron wings, beating angel wings', () => {
    const state = makeState();
    state.player.accessories = ['fishron_wings', null, null];
    const fishronFlight = getMaxWingFlightTime(state.player);
    expect(fishronFlight).toBe(3.2);

    state.player.accessories = ['angel_wings', null, null];
    const angelFlight = getMaxWingFlightTime(state.player);
    expect(angelFlight).toBeLessThan(fishronFlight);
  });
});

describe('v2.13.0 extra-boss audio, checklist, visuals and saves', () => {
  it('routes every active extra boss to boss_epic and tracks defeat flags', () => {
    expect(isAnyExtraBossActive(makeState())).toBe(false);

    for (const kind of EXTRA_BOSS_KINDS) {
      const state = makeState();
      activateExtraBoss(state, kind);
      expect(isAnyExtraBossActive(state), `${kind} active`).toBe(true);
      expect(selectBgmTrack(state), `${kind} BGM`).toBe('boss_epic');
    }

    const defeatedState = makeState();
    if (
      !defeatedState.queenSlime ||
      !defeatedState.golem ||
      !defeatedState.dukeFishron ||
      !defeatedState.empressOfLight
    ) {
      throw new Error('expected initial extra-boss states');
    }
    defeatedState.queenSlime.defeated = true;
    defeatedState.golem.defeated = true;
    defeatedState.dukeFishron.defeated = true;
    defeatedState.empressOfLight.defeated = true;
    expect(isAnyExtraBossDefeated(defeatedState)).toBe(true);
  });

  it('computeBossProgress reports 15 bosses with the four extra bosses in order', () => {
    const summary = computeBossProgress(makeState());

    expect(summary.total).toBe(15);
    expect(summary.entries.map((entry) => entry.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ]);
    expect(summary.entries[6].name).toBe('史莱姆皇后');
    expect(summary.entries[6].stage).toBe('机械三王');
    expect(summary.entries[11].name).toBe('石巨人');
    expect(summary.entries[12].name).toBe('猪龙鱼公爵');
    expect(summary.entries[13].name).toBe('光之女皇');
    expect(summary.entries[11].stage).toBe('终局');
    expect(summary.entries[12].stage).toBe('终局');
    expect(summary.entries[13].stage).toBe('终局');
    expect(summary.entries[14].name).toBe('月亮领主');
  });

  it('renders all four active extra bosses without roundRect', () => {
    const state = makeState();
    for (const kind of EXTRA_BOSS_KINDS) {
      activateExtraBoss(state, kind);
    }
    if (
      !state.queenSlime ||
      !state.golem ||
      !state.dukeFishron ||
      !state.empressOfLight
    ) {
      throw new Error('expected initial extra-boss states');
    }
    state.queenSlime.x = 500;
    state.queenSlime.y = 300;
    state.golem.x = 620;
    state.golem.y = 320;
    state.dukeFishron.x = 740;
    state.dukeFishron.y = 280;
    state.empressOfLight.x = 860;
    state.empressOfLight.y = 300;

    const ctx = createMockContext();
    expect(() => drawExtraBosses(ctx, state, 4321)).not.toThrow();
  });

  it('drawExtraBossBars stacks and returns an increasing stack index', () => {
    const state = makeState();
    for (const kind of EXTRA_BOSS_KINDS) {
      activateExtraBoss(state, kind);
    }

    const ctx = createMockContext();
    expect(drawExtraBossBars(ctx, state, 960, 320, 560, 0)).toBe(4);
    expect(drawExtraBossBars(ctx, state, 960, 320, 560, 4)).toBe(8);
  });

  it('round-trips all four extra-boss defeat counters through SaveSystem', () => {
    const state = makeState();
    if (
      !state.queenSlime ||
      !state.golem ||
      !state.dukeFishron ||
      !state.empressOfLight
    ) {
      throw new Error('expected initial extra-boss states');
    }
    state.queenSlime.defeated = true;
    state.queenSlime.defeatedCount = 2;
    state.golem.defeated = true;
    state.golem.defeatedCount = 3;
    state.dukeFishron.defeated = true;
    state.dukeFishron.defeatedCount = 4;
    state.empressOfLight.defeated = true;
    state.empressOfLight.defeatedCount = 5;

    const restored = makeState();
    expect(deserializeGameState(serializeGameState(state), restored)).toBe(
      true,
    );
    expect(restored.queenSlime?.defeated).toBe(true);
    expect(restored.queenSlime?.defeatedCount).toBe(2);
    expect(restored.golem?.defeated).toBe(true);
    expect(restored.golem?.defeatedCount).toBe(3);
    expect(restored.dukeFishron?.defeated).toBe(true);
    expect(restored.dukeFishron?.defeatedCount).toBe(4);
    expect(restored.empressOfLight?.defeated).toBe(true);
    expect(restored.empressOfLight?.defeatedCount).toBe(5);
  });

  it('loads legacy saves that predate the four extra-boss fields', () => {
    const state = makeState();
    const legacy = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    delete legacy.queenSlime;
    delete legacy.golem;
    delete legacy.dukeFishron;
    delete legacy.empressOfLight;

    const restored = makeState();
    expect(deserializeGameState(JSON.stringify(legacy), restored)).toBe(true);
    expect(restored.queenSlime?.defeated).toBe(false);
    expect(restored.queenSlime?.defeatedCount).toBe(0);
    expect(restored.golem?.defeated).toBe(false);
    expect(restored.golem?.defeatedCount).toBe(0);
    expect(restored.dukeFishron?.defeated).toBe(false);
    expect(restored.dukeFishron?.defeatedCount).toBe(0);
    expect(restored.empressOfLight?.defeated).toBe(false);
    expect(restored.empressOfLight?.defeatedCount).toBe(0);
  });
});
