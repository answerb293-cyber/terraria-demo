import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  SPACE_LAYER_MAX_Y,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import {
  BGM_TRACK_LABELS,
  BGM_TRACK_META,
  SoundEngine,
  getBgmTrackPattern,
  selectBgmTrack,
  type BgmTrackId,
} from '../src/audio/SoundEngine';
import { getBiomeAtTile } from '../src/render/parallax';
import {
  TileType,
  type BiomeId,
  type GameState,
  type InvasionKind,
  type InvasionState,
  type MushroomBiomeZone,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { SPAWN_CENTER, generateWorld } from '../src/world/WorldGen';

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

const ALL_TRACKS = [
  'forest_day',
  'forest_night',
  'snow',
  'desert',
  'jungle',
  'ocean',
  'space',
  'underground',
  'underground_snow',
  'underground_desert',
  'underground_jungle',
  'underground_corruption',
  'mushroom',
  'corruption',
  'hallow',
  'underground_hallow',
  'dungeon',
  'underworld',
  'blood_moon',
  'boss_epic',
  'jungle_temple',
  'aether',
] as const satisfies readonly BgmTrackId[];

const NEW_BIOME_TRACKS = [
  'snow',
  'desert',
  'jungle',
  'space',
  'mushroom',
  'underground_snow',
  'underground_desert',
  'underground_jungle',
  'underground_corruption',
  'blood_moon',
] as const satisfies readonly BgmTrackId[];

const OSCILLATOR_KINDS: readonly string[] = [
  'sine',
  'square',
  'sawtooth',
  'triangle',
];

const REQUIRED_ROUTE_LABELS: Readonly<Record<BgmTrackId, string>> = {
  forest_day: '森林·白昼',
  forest_night: '森林·星夜',
  snow: '雪原·霜铃',
  desert: '炽热沙漠',
  jungle: '远古丛林',
  ocean: '碧海潮声',
  space: '星海苍穹',
  underground: '幽暗洞穴',
  underground_snow: '冰晶地窟',
  underground_desert: '幽沙地宫',
  underground_jungle: '幽暗密林',
  underground_corruption: '深渊腐化',
  mushroom: '荧光蘑菇地',
  corruption: '腐化之地',
  hallow: '神圣·仙境',
  underground_hallow: '水晶地窟',
  dungeon: '古老地牢',
  underworld: '烈焰地狱',
  blood_moon: '血月狂想',
  boss_epic: 'Boss 决战',
  jungle_temple: '神庙·古祭',
  aether: '以太·微光',
};

const EMPTY_CLEARED_COUNTS: Record<InvasionKind, number> = {
  blood_moon: 0,
  goblin_army: 0,
  martian_madness: 0,
  solar_eclipse: 0,
  pirate_invasion: 0,
  pumpkin_moon: 0,
  frost_moon: 0,
};

function makeInvasion(kind: InvasionKind): InvasionState {
  return {
    active: true,
    kind,
    kills: 0,
    targetKills: 10,
    spawnTimer: 0,
    clearedCounts: { ...EMPTY_CLEARED_COUNTS },
  };
}

function makePlayerAtTile(tx: number, ty: number): PlayerState {
  const x = tx * TILE_SIZE + 2;
  const y = ty * TILE_SIZE + 2;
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

function makeState(
  world: WorldData,
  player: PlayerState = makePlayerAtTile(SPAWN_CENTER, 20),
  dayTime = 0.25,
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
    time: { dayTime, dayCount: 1, ambientLight: 1 },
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

function makeLegacyWorld(): WorldData {
  const width = 120;
  const height = 80;
  const groundRow = 20;
  const tiles = new Uint8Array(width * height);
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
    for (let y = groundRow + 1; y < height; y += 1) {
      tiles[y * width + x] = TileType.Dirt;
    }
  }
  return {
    width,
    height,
    seed: 2140,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(groundRow),
    corruptionStartX: 100,
    underworldStartY: UNDERWORLD_START_Y,
  };
}

function surfaceAt(world: WorldData, tx: number): number {
  const surface = world.surfaceHeights[tx] ?? 0;
  if (surface <= 0) {
    throw new Error(`surfaceHeights is missing column ${tx}`);
  }
  return surface;
}

function bandMidpoint(
  world: WorldData,
  band: 'snow' | 'desert' | 'jungle',
): number {
  let start: number | undefined;
  let end: number | undefined;
  switch (band) {
    case 'snow':
      start = world.snowStartX;
      end = world.snowEndX;
      break;
    case 'desert':
      start = world.desertStartX;
      end = world.desertEndX;
      break;
    case 'jungle':
      start = world.jungleStartX;
      end = world.jungleEndX;
      break;
  }
  if (start === undefined || end === undefined) {
    throw new Error(`generated world is missing the ${band} band`);
  }
  return Math.floor((start + end) / 2);
}

function requireMushroomZone(world: WorldData): MushroomBiomeZone {
  const zone = world.mushroomZones?.[0];
  if (!zone) {
    throw new Error('generated world is missing its first mushroom zone');
  }
  return zone;
}

function expectValidSteps(
  steps: readonly (number | null)[],
  track: BgmTrackId,
  voice: string,
): void {
  expect(steps, `${track} ${voice} step count`).toHaveLength(16);
  steps.forEach((step, index) => {
    if (step === null) {
      return;
    }
    expect(Number.isFinite(step), `${track} ${voice}[${index}] finite`).toBe(
      true,
    );
    expect(step, `${track} ${voice}[${index}] positive`).toBeGreaterThan(0);
  });
  expect(
    steps.filter((step) => step !== null).length,
    `${track} ${voice} has at least one note`,
  ).toBeGreaterThan(0);
}

function expectRoute(
  world: WorldData,
  tx: number,
  ty: number,
  track: BgmTrackId,
  dayTime = 0.25,
): void {
  const state = makeState(world, makePlayerAtTile(tx, ty), dayTime);
  expect(selectBgmTrack(state), `tile ${tx},${ty}`).toBe(track);
}

function expectBiome(
  world: WorldData,
  tx: number,
  ty: number,
  biome: BiomeId,
): void {
  expect(getBiomeAtTile(world, tx, ty), `biome at ${tx},${ty}`).toBe(biome);
}

/**
 * Seed 2026 is the shared reference world for the v2.14.0 soundtrack. Every
 * coordinate below is derived from the generated metadata rather than from a
 * hard-coded number, so the routing assertions stay meaningful.
 */
const world = generateWorld(2026);
const hardmodeWorld: WorldData = {
  ...world,
  hardmodeCorruptionUnlocked: true,
};

const spawnTx = SPAWN_CENTER;
const spawnSurface = surfaceAt(world, spawnTx);
const snowTx = bandMidpoint(world, 'snow');
const desertTx = bandMidpoint(world, 'desert');
const jungleTx = bandMidpoint(world, 'jungle');
const corruptionTx = (world.corruptionStartX ?? 0) + 10;
const corruptionSurface = surfaceAt(world, corruptionTx);

const oceanData = world.oceanData;
if (!oceanData) {
  throw new Error('generated world is missing oceanData');
}
const westOceanTx = Math.floor(oceanData.westOceanEndX / 2);
const eastOceanTx = oceanData.eastOceanStartX + 100;

const skyIsland = world.skyIslands?.[0];
if (!skyIsland) {
  throw new Error('generated world is missing its first sky island');
}
const spaceTx = skyIsland.cx;
const spaceTy = Math.min(skyIsland.cy - 8, SPACE_LAYER_MAX_Y - 5);

const mushroomZone = requireMushroomZone(world);
const mushroomTx = Math.floor((mushroomZone.minTx + mushroomZone.maxTx) / 2);
const mushroomTy = Math.floor((mushroomZone.minTy + mushroomZone.maxTy) / 2);

const dungeonTx = world.dungeonEntranceX;
if (dungeonTx === undefined) {
  throw new Error('generated world is missing dungeonEntranceX');
}
const dungeonSurfaceY = world.dungeonEntranceY ?? 52;

const undergroundCorruptionTx = (hardmodeWorld.corruptionStartX ?? 0) + 30;

describe('v2.14.0 biome BGM manifest', () => {
  it('advertises a 2.x package version with a semver shape', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('localizes all 22 tracks with the themed route labels', () => {
    expect(Object.keys(BGM_TRACK_LABELS).sort()).toEqual([...ALL_TRACKS].sort());
    for (const track of ALL_TRACKS) {
      expect(BGM_TRACK_LABELS[track]).toBe(REQUIRED_ROUTE_LABELS[track]);
      expect(BGM_TRACK_LABELS[track]).toMatch(/[\u3400-\u9fff]/);
    }
  });

  it('exposes labels, accents and moods for all 22 tracks in BGM_TRACK_META', () => {
    expect(Object.keys(BGM_TRACK_META).sort()).toEqual([...ALL_TRACKS].sort());
    for (const track of ALL_TRACKS) {
      const meta = BGM_TRACK_META[track];
      expect(meta.label).toBe(BGM_TRACK_LABELS[track]);
      expect(meta.accent).toMatch(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i);
      expect(meta.mood.length).toBeGreaterThan(4);
      expect(meta.mood).toMatch(/[\u3400-\u9fff]/);
      expect(meta.mood).not.toBe(meta.label);
    }
  });

  it('gives every biome a distinct accent colour', () => {
    const accents = ALL_TRACKS.map((track) => BGM_TRACK_META[track].accent);
    expect(new Set(accents).size).toBe(ALL_TRACKS.length);
  });
});

describe('v2.14.0 BGM patterns', () => {
  it('returns a well-formed 16-step lead and bass line for all 22 tracks', () => {
    for (const track of ALL_TRACKS) {
      const pattern = getBgmTrackPattern(track);
      expect(Number.isInteger(pattern.bpm), `${track} integer bpm`).toBe(true);
      expect(pattern.bpm, `${track} bpm`).toBeGreaterThanOrEqual(60);
      expect(pattern.bpm, `${track} bpm`).toBeLessThanOrEqual(180);
      expect(OSCILLATOR_KINDS).toContain(pattern.wave);
      expectValidSteps(pattern.lead, track, 'lead');
      expectValidSteps(pattern.bass, track, 'bass');
    }
  });

  it('keeps every harmony voice at 16 steps with a legal wave and gain', () => {
    let harmonyTracks = 0;
    for (const track of ALL_TRACKS) {
      const pattern = getBgmTrackPattern(track);
      if (pattern.harmony === undefined) {
        continue;
      }
      harmonyTracks += 1;
      expectValidSteps(pattern.harmony, track, 'harmony');
      expect(OSCILLATOR_KINDS).toContain(pattern.harmonyWave ?? pattern.wave);
      if (pattern.harmonyGain !== undefined) {
        expect(pattern.harmonyGain).toBeGreaterThan(0);
        expect(pattern.harmonyGain).toBeLessThanOrEqual(0.5);
      }
    }
    expect(harmonyTracks).toBeGreaterThanOrEqual(NEW_BIOME_TRACKS.length);
  });

  it('writes pairwise distinct lead motifs for every new biome track', () => {
    const motifs = NEW_BIOME_TRACKS.map((track) =>
      getBgmTrackPattern(track).lead.join('|'),
    );
    expect(new Set(motifs).size).toBe(NEW_BIOME_TRACKS.length);
  });

  it('gives the ten new biome tracks their own tempo and waveform identity', () => {
    const signatures = NEW_BIOME_TRACKS.map((track) => {
      const pattern = getBgmTrackPattern(track);
      return `${pattern.bpm}:${pattern.wave}:${pattern.lead.join('|')}`;
    });
    expect(new Set(signatures).size).toBe(NEW_BIOME_TRACKS.length);
  });
});

describe('v2.14.0 surface biome routing on seed 2026', () => {
  it('plays forest_day at the spawn plateau during the day', () => {
    expectBiome(world, spawnTx, spawnSurface - 2, 'forest');
    expectRoute(world, spawnTx, spawnSurface - 2, 'forest_day');
  });

  it('plays forest_night at the spawn plateau after dusk', () => {
    expectBiome(world, spawnTx, spawnSurface - 2, 'forest');
    expectRoute(world, spawnTx, spawnSurface - 2, 'forest_night', 0.75);
  });

  it('plays snow on the snowfield surface', () => {
    const ty = surfaceAt(world, snowTx) - 2;
    expectBiome(world, snowTx, ty, 'snow');
    expectRoute(world, snowTx, ty, 'snow');
  });

  it('plays desert on the desert surface', () => {
    const ty = surfaceAt(world, desertTx) - 2;
    expectBiome(world, desertTx, ty, 'desert');
    expectRoute(world, desertTx, ty, 'desert');
  });

  it('plays jungle on the jungle surface', () => {
    const ty = surfaceAt(world, jungleTx) - 2;
    expectBiome(world, jungleTx, ty, 'jungle');
    expectRoute(world, jungleTx, ty, 'jungle');
  });

  it('plays corruption on the corrupt surface', () => {
    const ty = corruptionSurface - 2;
    expectBiome(world, corruptionTx, ty, 'corruption');
    expectRoute(world, corruptionTx, ty, 'corruption');
  });

  it('plays ocean on the west coast', () => {
    const ty = surfaceAt(world, westOceanTx) + 2;
    expectBiome(world, westOceanTx, ty, 'ocean');
    expectRoute(world, westOceanTx, ty, 'ocean');
  });

  it('plays ocean on the east coast', () => {
    const ty = surfaceAt(world, eastOceanTx) + 2;
    expectBiome(world, eastOceanTx, ty, 'ocean');
    expectRoute(world, eastOceanTx, ty, 'ocean');
  });

  it('plays space in the high sky island layer', () => {
    expect(spaceTy).toBeLessThanOrEqual(SPACE_LAYER_MAX_Y);
    expectRoute(world, spaceTx, spaceTy, 'space');
  });
});

describe('v2.14.0 underground and special biome routing on seed 2026', () => {
  it('plays underground in a plain forest cave', () => {
    const ty = spawnSurface + 40;
    expectBiome(world, spawnTx, ty, 'forest');
    expectRoute(world, spawnTx, ty, 'underground');
  });

  it('plays underground_snow below the snowfield', () => {
    const ty = surfaceAt(world, snowTx) + 40;
    expectBiome(world, snowTx, ty, 'underground_snow');
    expectRoute(world, snowTx, ty, 'underground_snow');
  });

  it('plays underground_desert below the desert', () => {
    const ty = surfaceAt(world, desertTx) + 40;
    expectBiome(world, desertTx, ty, 'underground_desert');
    expectRoute(world, desertTx, ty, 'underground_desert');
  });

  it('plays underground_jungle below the jungle', () => {
    const ty = surfaceAt(world, jungleTx) + 40;
    expectBiome(world, jungleTx, ty, 'underground_jungle');
    expectRoute(world, jungleTx, ty, 'underground_jungle');
  });

  it('plays underground_corruption in the Hardmode deep corruption band', () => {
    const ty = surfaceAt(hardmodeWorld, undergroundCorruptionTx) + 40;
    expectBiome(
      hardmodeWorld,
      undergroundCorruptionTx,
      ty,
      'underground_corruption',
    );
    expectRoute(
      hardmodeWorld,
      undergroundCorruptionTx,
      ty,
      'underground_corruption',
    );
  });

  it('plays mushroom at the centre of the first glowing mushroom grove', () => {
    expect(mushroomTy).toBeGreaterThan(0);
    const state = makeState(world, makePlayerAtTile(mushroomTx, mushroomTy));
    expect(selectBgmTrack(state)).toBe('mushroom');
  });

  it('plays dungeon at the dungeon entrance and in its deep corridors', () => {
    expectRoute(world, dungeonTx, dungeonSurfaceY - 2, 'dungeon');
    expectRoute(world, dungeonTx, dungeonSurfaceY + 12, 'dungeon');
  });

  it('plays underworld in the lava layer', () => {
    const underworldTy =
      (world.underworldStartY ?? UNDERWORLD_START_Y) - 4;
    expectBiome(world, spawnTx, underworldTy, 'underworld');
    expectRoute(world, spawnTx, underworldTy, 'underworld');
  });
});

describe('v2.14.0 BGM priority and event overrides', () => {
  it('overrides ordinary biomes with blood_moon while the blood moon is active', () => {
    const forest = makeState(world, makePlayerAtTile(spawnTx, spawnSurface - 2));
    forest.invasion = makeInvasion('blood_moon');
    expect(selectBgmTrack(forest)).toBe('blood_moon');

    const snow = makeState(
      world,
      makePlayerAtTile(snowTx, surfaceAt(world, snowTx) - 2),
    );
    snow.invasion = makeInvasion('blood_moon');
    expect(selectBgmTrack(snow)).toBe('blood_moon');
  });

  it('lets any active boss override the blood moon and the biome', () => {
    const state = makeState(world, makePlayerAtTile(mushroomTx, mushroomTy));
    state.invasion = makeInvasion('blood_moon');
    state.boss.active = true;
    expect(selectBgmTrack(state)).toBe('boss_epic');
  });

  it('lets major invasions outrank the blood moon and every biome', () => {
    const majorInvasions = [
      'goblin_army',
      'martian_madness',
      'solar_eclipse',
      'pirate_invasion',
      'pumpkin_moon',
      'frost_moon',
    ] as const satisfies readonly InvasionKind[];

    for (const kind of majorInvasions) {
      const state = makeState(
        world,
        makePlayerAtTile(mushroomTx, mushroomTy),
      );
      state.invasion = makeInvasion(kind);
      expect(selectBgmTrack(state), kind).toBe('boss_epic');
    }
  });

  it('keeps the underworld above every underground biome', () => {
    const underworldTy =
      (hardmodeWorld.underworldStartY ?? UNDERWORLD_START_Y) - 4;
    expectBiome(
      hardmodeWorld,
      undergroundCorruptionTx,
      underworldTy,
      'underworld',
    );
    expectRoute(
      hardmodeWorld,
      undergroundCorruptionTx,
      underworldTy,
      'underworld',
    );
  });

  it('keeps the dungeon above the surrounding underground biome', () => {
    const ty = dungeonSurfaceY + 12;
    expectBiome(world, dungeonTx, ty, 'dungeon');
    expectRoute(world, dungeonTx, ty, 'dungeon');
  });

  it('keeps the glowing mushroom grove above the generic cave theme', () => {
    const state = makeState(
      world,
      makePlayerAtTile(mushroomTx, mushroomTy),
    );
    expect(selectBgmTrack(state)).toBe('mushroom');
    expect(selectBgmTrack(state)).not.toBe('underground');
  });
});

describe('v2.14.0 SoundEngine headless BGM switching', () => {
  it('switches through all 22 tracks without a live AudioContext', () => {
    const engine = new SoundEngine();
    for (const track of ALL_TRACKS) {
      expect(() => engine.updateBgm(track, 0.1)).not.toThrow();
      expect(engine.currentTrack).toBe(track);
    }
  });

  it('updates currentTrack immediately on rapid biome transitions', () => {
    const engine = new SoundEngine();
    const transitions: readonly BgmTrackId[] = [
      'forest_day',
      'snow',
      'underground_snow',
      'mushroom',
      'underground_corruption',
      'underworld',
      'blood_moon',
      'boss_epic',
      'ocean',
      'space',
      'forest_night',
    ];

    for (const track of transitions) {
      engine.updateBgm(track, 0.016);
      expect(engine.currentTrack).toBe(track);
    }
  });

  it('remains silent and error-free while muted', () => {
    const engine = new SoundEngine();
    engine.setBgmMuted(true);
    for (const track of ALL_TRACKS) {
      expect(() => engine.updateBgm(track, 0.1)).not.toThrow();
      expect(engine.currentTrack).toBe(track);
    }
    engine.setBgmMuted(false);
    expect(engine.bgmMuted).toBe(false);
  });
});

describe('v2.14.0 legacy world compatibility', () => {
  const legacy = makeLegacyWorld();
  const legacySurface = surfaceAt(legacy, 60);

  it('falls back to forest_day on a legacy forest surface', () => {
    expectRoute(legacy, 60, legacySurface - 2, 'forest_day');
  });

  it('falls back to forest_night on a legacy forest surface at night', () => {
    expectRoute(legacy, 60, legacySurface - 2, 'forest_night', 0.75);
  });

  it('falls back to underground in a legacy forest cave', () => {
    expectRoute(legacy, 60, legacySurface + 20, 'underground');
  });

  it('falls back to corruption in the legacy corruption band', () => {
    expectRoute(legacy, 110, legacySurface - 2, 'corruption');
  });
});
