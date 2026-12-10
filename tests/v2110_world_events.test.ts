import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, ITEMS, RECIPES, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  InvasionKind,
  InvasionState,
  ItemId,
  PlayerState,
  WorldData,
} from '../src/types';
import { selectBgmTrack } from '../src/audio/SoundEngine';
import { ENEMY_STATS } from '../src/systems/CombatSystem';
import {
  createInitialInvasion,
  drawInvasionEnemy,
  drawInvasionSkyEffect,
  getInvasionLabel,
  isHardmodeEvent,
  onInvasionEnemyKilled,
  rollNaturalWorldEvent,
  startInvasion,
  triggerNaturalWorldEvent,
} from '../src/systems/InvasionSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import {
  isAimedWeaponItem,
  resolveWeaponSlashElement,
} from '../src/render/WeaponCombatVfx';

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

type HardmodeEventKind =
  | 'solar_eclipse'
  | 'pirate_invasion'
  | 'pumpkin_moon'
  | 'frost_moon';

const HARDMODE_EVENTS = [
  'solar_eclipse',
  'pirate_invasion',
  'pumpkin_moon',
  'frost_moon',
] as const satisfies readonly InvasionKind[];

const LEGACY_EVENTS = [
  'blood_moon',
  'goblin_army',
  'martian_madness',
] as const satisfies readonly InvasionKind[];

const ALL_INVASION_KINDS = [
  ...LEGACY_EVENTS,
  ...HARDMODE_EVENTS,
] as const satisfies readonly InvasionKind[];

const EVENT_LABELS: Readonly<Record<InvasionKind, string>> = {
  blood_moon: '血月降临',
  goblin_army: '哥布林军团',
  martian_madness: '火星暴乱',
  solar_eclipse: '日食降临',
  pirate_invasion: '海盗入侵',
  pumpkin_moon: '南瓜月',
  frost_moon: '霜月',
};

const NEW_EVENT_ITEMS = [
  'solar_tablet',
  'pirate_map',
  'pumpkin_medallion',
  'naughty_present',
  'broken_hero_sword',
  'death_sickle',
  'cutlass',
  'horseman_blade',
  'blizzard_staff',
] as const satisfies readonly ItemId[];

const SUMMON_ITEMS: Readonly<Record<HardmodeEventKind, ItemId>> = {
  solar_eclipse: 'solar_tablet',
  pirate_invasion: 'pirate_map',
  pumpkin_moon: 'pumpkin_medallion',
  frost_moon: 'naughty_present',
};

const EVENT_ENEMIES: Readonly<Record<HardmodeEventKind, readonly EnemyKind[]>> = {
  solar_eclipse: ['vampire', 'reaper', 'mothron'],
  pirate_invasion: ['pirate_corsair', 'pirate_captain'],
  pumpkin_moon: ['scarecrow', 'pumpking'],
  frost_moon: ['gingerbread_man', 'ice_queen'],
};

const NEW_EVENT_ENEMIES = [
  'vampire',
  'reaper',
  'mothron',
  'pirate_corsair',
  'pirate_captain',
  'scarecrow',
  'pumpking',
  'gingerbread_man',
  'ice_queen',
] as const satisfies readonly EnemyKind[];

const GROUND_ROW = 20;
const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 30;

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
    seed: 2110,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(GROUND_ROW),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const base: PlayerState = {
    x: 40 * TILE_SIZE,
    y: GROUND_ROW * TILE_SIZE - 28,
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
    spawnX: 40 * TILE_SIZE,
    spawnY: GROUND_ROW * TILE_SIZE - 28,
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
  return { ...base, ...overrides };
}

function makeState(player: PlayerState = makePlayer()): GameState {
  return {
    world: makeWorld(),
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

function makeEnemy(kind: EnemyKind): EnemyEntity {
  const stats = ENEMY_STATS[kind];
  return {
    id: 900,
    kind,
    x: 200,
    y: 180,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: 1,
    onGround: !(kind === 'vampire' || kind === 'reaper' || kind === 'mothron'),
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function activateInvasion(
  state: GameState,
  kind: InvasionKind,
  kills = 0,
): InvasionState {
  const invasion = createInitialInvasion();
  invasion.active = true;
  invasion.kind = kind;
  invasion.kills = kills;
  state.invasion = invasion;
  return invasion;
}

function beginCompletedEvent(
  state: GameState,
  kind: HardmodeEventKind,
): void {
  state.hardmodeUnlocked = true;
  expect(startInvasion(state, kind, undefined, { consumeItem: false })).toBe(
    true,
  );
  const invasion = state.invasion;
  if (!invasion) {
    throw new Error('expected an active invasion after startInvasion');
  }
  invasion.kills = invasion.targetKills - 1;
}

function createMockContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: (): void => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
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

describe('v2.11.0 world event manifest, items and labels', () => {
  it('advertises a 2.x semver version in package.json', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers the nine new items and all four summon recipes', () => {
    for (const itemId of NEW_EVENT_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      expect(ITEMS[itemId].id).toBe(itemId);
    }

    for (const kind of HARDMODE_EVENTS) {
      const summonItem = SUMMON_ITEMS[kind];
      const recipes = RECIPES.filter(
        (recipe) => recipe.result.itemId === summonItem,
      );
      expect(
        recipes.length,
        `expected a crafting recipe for ${summonItem}`,
      ).toBeGreaterThan(0);
    }
  });

  it('localizes all seven events', () => {
    for (const kind of ALL_INVASION_KINDS) {
      expect(getInvasionLabel(kind)).toBe(EVENT_LABELS[kind]);
    }
  });

  it('classifies exactly the four new events as Hardmode events', () => {
    for (const kind of HARDMODE_EVENTS) {
      expect(isHardmodeEvent(kind)).toBe(true);
    }
    for (const kind of LEGACY_EVENTS) {
      expect(isHardmodeEvent(kind)).toBe(false);
    }
  });
});

describe('v2.11.0 Hardmode event gating', () => {
  it('rejects every Hardmode event before the Wall of Flesh without consuming its summon', () => {
    for (const kind of HARDMODE_EVENTS) {
      const state = makeState();
      state.hardmodeUnlocked = false;
      giveItem(state, SUMMON_ITEMS[kind], 2);

      expect(startInvasion(state, kind)).toBe(false);
      expect(inventoryCount(state, SUMMON_ITEMS[kind])).toBe(2);
      expect(state.invasion?.active ?? false).toBe(false);
      expect(state.enemies).toHaveLength(0);
    }
  });

  it('starts, charges, spawns and shifts time for every Hardmode event after unlocking', () => {
    for (const kind of HARDMODE_EVENTS) {
      const state = makeState();
      state.hardmodeUnlocked = true;
      state.time.dayTime = kind === 'solar_eclipse' ? 0.72 : 0.25;
      giveItem(state, SUMMON_ITEMS[kind], 1);

      expect(startInvasion(state, kind)).toBe(true);
      expect(inventoryCount(state, SUMMON_ITEMS[kind])).toBe(0);
      expect(state.invasion?.active).toBe(true);
      expect(state.invasion?.kind).toBe(kind);
      expect(state.enemies.length).toBeGreaterThan(0);

      for (const enemy of state.enemies) {
        expect(EVENT_ENEMIES[kind]).toContain(enemy.kind);
        expect(enemy.hp).toBeGreaterThan(0);
        expect(enemy.damage).toBeGreaterThan(0);
      }

      if (kind === 'solar_eclipse') {
        expect(state.time.dayTime).toBeLessThan(0.6);
      }
      if (kind === 'pumpkin_moon' || kind === 'frost_moon') {
        expect(state.time.dayTime).toBeGreaterThanOrEqual(0.65);
      }
    }
  });
});

describe('v2.11.0 natural day-night world events', () => {
  it('never schedules an event for a brand-new Day 1 dusk starter', () => {
    const state = makeState(makePlayer({ maxHp: 100 }));
    state.time.dayCount = 1;
    state.hardmodeUnlocked = false;

    expect(rollNaturalWorldEvent(state, 'dusk', 0.01)).toBeNull();
    expect(rollNaturalWorldEvent(state, 'dusk', 0.5)).toBeNull();
  });

  it('rolls only a blood moon on a pre-Hardmode Day 2 dusk', () => {
    const state = makeState();
    state.time.dayCount = 2;
    state.hardmodeUnlocked = false;

    expect(rollNaturalWorldEvent(state, 'dusk', 0.05)).toBe('blood_moon');
    expect(rollNaturalWorldEvent(state, 'dusk', 0.5)).toBeNull();

    for (const roll of [0, 0.05, 0.1, 0.15, 0.25, 0.5, 0.99]) {
      const event = rollNaturalWorldEvent(state, 'dusk', roll);
      expect(HARDMODE_EVENTS).not.toContain(event);
    }
  });

  it('rolls a goblin army on a pre-Hardmode Day 3 dawn and never a solar eclipse', () => {
    const state = makeState();
    state.time.dayCount = 3;
    state.hardmodeUnlocked = false;

    expect(rollNaturalWorldEvent(state, 'dawn', 0.05)).toBe('goblin_army');
    expect(rollNaturalWorldEvent(state, 'dawn', 0.5)).toBeNull();

    for (const roll of [0, 0.05, 0.1, 0.2, 0.5, 0.99]) {
      const event = rollNaturalWorldEvent(state, 'dawn', roll);
      expect(event).not.toBe('solar_eclipse');
      if (event !== null) {
        expect(event).toBe('goblin_army');
      }
    }
  });

  it('rolls a solar eclipse and a pirate invasion on a Hardmode dawn', () => {
    const state = makeState();
    state.hardmodeUnlocked = true;

    expect(rollNaturalWorldEvent(state, 'dawn', 0.05)).toBe('solar_eclipse');
    expect(rollNaturalWorldEvent(state, 'dawn', 0.22)).toBe('pirate_invasion');
  });

  it('rolls a blood moon, pumpkin moon and frost moon on a Hardmode dusk', () => {
    const state = makeState();
    state.hardmodeUnlocked = true;

    expect(rollNaturalWorldEvent(state, 'dusk', 0.05)).toBe('blood_moon');
    expect(rollNaturalWorldEvent(state, 'dusk', 0.18)).toBe('pumpkin_moon');
    expect(rollNaturalWorldEvent(state, 'dusk', 0.28)).toBe('frost_moon');
  });

  it('triggers the chosen event without a summon item but suppresses it during a boss or invasion', () => {
    const natural = makeState();
    natural.hardmodeUnlocked = true;
    expect(triggerNaturalWorldEvent(natural, 'dawn', undefined, 0.05)).toBe(
      'solar_eclipse',
    );
    expect(natural.invasion?.active).toBe(true);
    expect(natural.invasion?.kind).toBe('solar_eclipse');
    expect(natural.enemies.length).toBeGreaterThan(0);
    expect(inventoryCount(natural, 'solar_tablet')).toBe(0);

    const bossState = makeState();
    bossState.hardmodeUnlocked = true;
    bossState.boss.active = true;
    expect(
      triggerNaturalWorldEvent(bossState, 'dawn', undefined, 0.05),
    ).toBeNull();
    expect(bossState.invasion?.active ?? false).toBe(false);
    expect(bossState.enemies).toHaveLength(0);

    const invaded = makeState();
    invaded.hardmodeUnlocked = true;
    activateInvasion(invaded, 'blood_moon', 3);
    expect(
      triggerNaturalWorldEvent(invaded, 'dusk', undefined, 0.05),
    ).toBeNull();
    expect(invaded.invasion?.kind).toBe('blood_moon');
    expect(invaded.invasion?.kills).toBe(3);
  });
});

describe('v2.11.0 event completion and legendary rewards', () => {
  it('completes a solar eclipse with the broken hero sword and death sickle', () => {
    const state = makeState();
    beginCompletedEvent(state, 'solar_eclipse');

    expect(onInvasionEnemyKilled(state, 'vampire')).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.solar_eclipse).toBe(1);
    expect(dropCount(state, 'broken_hero_sword')).toBe(1);
    expect(dropCount(state, 'death_sickle')).toBe(1);
  });

  it('completes a pirate invasion with the cutlass', () => {
    const state = makeState();
    beginCompletedEvent(state, 'pirate_invasion');

    expect(onInvasionEnemyKilled(state, 'pirate_corsair')).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.pirate_invasion).toBe(1);
    expect(dropCount(state, 'cutlass')).toBe(1);
  });

  it('completes a pumpkin moon with the horseman blade', () => {
    const state = makeState();
    beginCompletedEvent(state, 'pumpkin_moon');

    expect(onInvasionEnemyKilled(state, 'scarecrow')).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.pumpkin_moon).toBe(1);
    expect(dropCount(state, 'horseman_blade')).toBe(1);
  });

  it('completes a frost moon with the blizzard staff', () => {
    const state = makeState();
    beginCompletedEvent(state, 'frost_moon');

    expect(onInvasionEnemyKilled(state, 'gingerbread_man')).toBe(true);

    expect(state.invasion?.active).toBe(false);
    expect(state.invasion?.clearedCounts.frost_moon).toBe(1);
    expect(dropCount(state, 'blizzard_staff')).toBe(1);
  });
});

describe('v2.11.0 event enemies and Canvas2D visuals', () => {
  it('exposes all nine event enemies with positive HP and damage', () => {
    for (const kind of NEW_EVENT_ENEMIES) {
      expect(Object.hasOwn(ENEMY_STATS, kind)).toBe(true);
      const stats = ENEMY_STATS[kind];
      expect(stats.hp).toBeGreaterThan(0);
      expect(stats.damage).toBeGreaterThan(0);
      expect(stats.width).toBeGreaterThan(0);
      expect(stats.height).toBeGreaterThan(0);
    }
  });

  it('renders all nine event enemies without throwing', () => {
    const ctx = createMockContext();

    NEW_EVENT_ENEMIES.forEach((kind, index) => {
      const enemy = makeEnemy(kind);
      expect(() => drawInvasionEnemy(ctx, enemy, 4 + index * 0.25)).not.toThrow();
      expect(drawInvasionEnemy(ctx, enemy, 4 + index * 0.25)).toBe(true);
    });
  });

  it('renders all four new sky effects without throwing', () => {
    const ctx = createMockContext();
    const state = makeState();

    HARDMODE_EVENTS.forEach((kind, index) => {
      activateInvasion(state, kind);
      expect(() =>
        drawInvasionSkyEffect(ctx, state, 960, 640, 2 + index * 0.5),
      ).not.toThrow();
    });
  });
});

describe('v2.11.0 audio, save data and weapon VFX integration', () => {
  it('routes every Hardmode event to the boss_epic BGM track', () => {
    const state = makeState();
    for (const kind of HARDMODE_EVENTS) {
      activateInvasion(state, kind);
      expect(selectBgmTrack(state)).toBe('boss_epic');
    }
  });

  it('round-trips all seven cleared counters and defaults missing legacy keys to zero', () => {
    const state = makeState();
    const invasion = activateInvasion(state, 'blood_moon');
    ALL_INVASION_KINDS.forEach((kind, index) => {
      invasion.clearedCounts[kind] = index + 1;
    });

    const json = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.invasion?.clearedCounts).toEqual(state.invasion?.clearedCounts);

    const legacy = JSON.parse(json) as Record<string, unknown>;
    legacy.invasionCleared = {
      blood_moon: 4,
      goblin_army: 2,
      martian_madness: 1,
    };
    const legacyRestored = makeState();
    expect(deserializeGameState(JSON.stringify(legacy), legacyRestored)).toBe(
      true,
    );
    expect(legacyRestored.invasion?.clearedCounts).toEqual({
      blood_moon: 4,
      goblin_army: 2,
      martian_madness: 1,
      solar_eclipse: 0,
      pirate_invasion: 0,
      pumpkin_moon: 0,
      frost_moon: 0,
    });
  });

  it('assigns slash elements and aimed handling to the new legendary weapons', () => {
    expect(resolveWeaponSlashElement('death_sickle')).toBe('shadow');
    expect(resolveWeaponSlashElement('horseman_blade')).toBe('fire');
    expect(resolveWeaponSlashElement('cutlass')).toBe('hallowed');
    expect(isAimedWeaponItem('blizzard_staff')).toBe(true);
  });
});
