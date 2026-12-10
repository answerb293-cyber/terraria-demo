import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  computeRainOvercastFactor,
  computeRainSurfaceClipY,
  createInitialWeather,
  drawWeatherOverlay,
} from '../src/systems/WeatherSystem';
import type {
  BiomeId,
  GameState,
  PlayerState,
  WeatherState,
  WorldData,
} from '../src/types';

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

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 640;
const SURFACE_ROW = 15;
const WORLD_COLUMNS = 60;

function makeWorld(surfaceRows: readonly number[], height = 60): WorldData {
  const width = surfaceRows.length;
  const surfaceHeights = new Int16Array(width);
  surfaceRows.forEach((row: number, index: number): void => {
    surfaceHeights[index] = row;
  });
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights,
  };
}

function uniformWorld(
  width = WORLD_COLUMNS,
  surfaceRow = SURFACE_ROW,
): WorldData {
  return makeWorld(new Array<number>(width).fill(surfaceRow));
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 8 * TILE_SIZE,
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
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
    spawnY: 8 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.2,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(
  weather: WeatherState | undefined,
  world: WorldData = uniformWorld(),
  playerOverrides: Partial<PlayerState> = {},
): GameState {
  return {
    world,
    player: makePlayer(playerOverrides),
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
      maxHp: 420,
      damage: 18,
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
    time: { dayTime: 0.35, dayCount: 3, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    weather,
  };
}

function weatherOf(overrides: Partial<WeatherState>): WeatherState {
  return { ...createInitialWeather(), ...overrides };
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface ArcCall extends Point {
  readonly radius: number;
}

interface RecordingContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly moves: Point[];
  readonly lines: Point[];
  readonly arcs: ArcCall[];
}

function createRecordingContext(): RecordingContext {
  const moves: Point[] = [];
  const lines: Point[] = [];
  const arcs: ArcCall[] = [];
  const gradient = { addColorStop: vi.fn() };

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number): void => {
      moves.push({ x, y });
    }),
    lineTo: vi.fn((x: number, y: number): void => {
      lines.push({ x, y });
    }),
    arc: vi.fn((x: number, y: number, radius: number): void => {
      arcs.push({ x, y, radius });
    }),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, moves, lines, arcs };
}

describe('v2.4.0 rain overcast factor', () => {
  it('returns 0 for undefined weather across every biome', () => {
    const biomes: readonly BiomeId[] = [
      'forest',
      'snow',
      'desert',
      'jungle',
      'corruption',
    ];

    for (const biome of biomes) {
      expect(computeRainOvercastFactor(undefined, biome, false)).toBe(0);
    }
  });

  it('returns 0 for clear weather regardless of intensity or biome', () => {
    const clear = weatherOf({ kind: 'clear', intensity: 1 });

    expect(computeRainOvercastFactor(clear, 'forest', false)).toBe(0);
    expect(computeRainOvercastFactor(clear, 'snow', false)).toBe(0);
    expect(computeRainOvercastFactor(clear, 'desert', false)).toBe(0);
  });

  it('returns 0 for sandstorm weather, including rain-driven desert sandstorms', () => {
    const sandstorm = weatherOf({ kind: 'sandstorm', intensity: 1 });
    const desertRain = weatherOf({ kind: 'rain', intensity: 1 });

    expect(computeRainOvercastFactor(sandstorm, 'forest', false)).toBe(0);
    expect(computeRainOvercastFactor(sandstorm, 'desert', false)).toBe(0);
    expect(computeRainOvercastFactor(desertRain, 'desert', false)).toBe(0);
  });

  it('returns 0 while the player is underground, even in a full storm', () => {
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 1 }), 'forest', true),
    ).toBe(0);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 1 }), 'snow', true),
    ).toBe(0);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'blizzard', intensity: 1 }), 'snow', true),
    ).toBe(0);
  });

  it('returns the clamped rain intensity on the Forest and Jungle surface', () => {
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 1 }), 'forest', false),
    ).toBe(1);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 0.35 }), 'forest', false),
    ).toBe(0.35);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 0.8 }), 'jungle', false),
    ).toBe(0.8);
  });

  it('treats rain in Snow as the effective blizzard and preserves its intensity', () => {
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 0.7 }), 'snow', false),
    ).toBe(0.7);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'blizzard', intensity: 0.45 }), 'snow', false),
    ).toBe(0.45);
  });

  it('clamps out-of-range intensities into [0, 1]', () => {
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 3.5 }), 'forest', false),
    ).toBe(1);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: 1.0001 }), 'jungle', false),
    ).toBe(1);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'rain', intensity: -2 }), 'forest', false),
    ).toBe(0);
    expect(
      computeRainOvercastFactor(weatherOf({ kind: 'blizzard', intensity: -0.25 }), 'snow', false),
    ).toBe(0);
  });
});

describe('v2.4.0 per-column rain surface clip line', () => {
  it('converts every surfaceHeights entry into world pixel Y', () => {
    const world = makeWorld([10, 12, 9, 15, 7]);

    for (let tx = 0; tx < world.width; tx += 1) {
      const expected = world.surfaceHeights[tx] * TILE_SIZE;
      expect(computeRainSurfaceClipY(world, tx * TILE_SIZE)).toBe(expected);
      expect(computeRainSurfaceClipY(world, tx * TILE_SIZE + TILE_SIZE - 1)).toBe(expected);
    }
  });

  it('floors fractional world X within a tile column and rolls over at the boundary', () => {
    const world = makeWorld([10, 12, 9, 15, 7]);

    expect(computeRainSurfaceClipY(world, 2 * TILE_SIZE + 0.25)).toBe(
      world.surfaceHeights[2] * TILE_SIZE,
    );
    expect(computeRainSurfaceClipY(world, 2 * TILE_SIZE + TILE_SIZE - 0.001)).toBe(
      world.surfaceHeights[2] * TILE_SIZE,
    );
    expect(computeRainSurfaceClipY(world, 2 * TILE_SIZE + TILE_SIZE)).toBe(
      world.surfaceHeights[3] * TILE_SIZE,
    );
  });

  it('clamps negative world X to the first column without NaN or undefined', () => {
    const world = makeWorld([10, 12, 9, 15, 7]);
    const expected = world.surfaceHeights[0] * TILE_SIZE;
    const negativeXs: readonly number[] = [-0.001, -1, -TILE_SIZE, -TILE_SIZE * 1000];

    for (const worldX of negativeXs) {
      const clipY = computeRainSurfaceClipY(world, worldX);
      expect(Number.isFinite(clipY)).toBe(true);
      expect(clipY).toBe(expected);
    }
  });

  it('clamps world X past the world width to the final column cleanly', () => {
    const world = makeWorld([10, 12, 9, 15, 7]);
    const expected = world.surfaceHeights[world.width - 1] * TILE_SIZE;
    const farXs: readonly number[] = [
      world.width * TILE_SIZE,
      world.width * TILE_SIZE + 500,
      Number.MAX_SAFE_INTEGER,
      Number.POSITIVE_INFINITY,
    ];

    for (const worldX of farXs) {
      const clipY = computeRainSurfaceClipY(world, worldX);
      expect(Number.isFinite(clipY)).toBe(true);
      expect(clipY).toBe(expected);
    }
  });
});

describe('v2.4.0 weather overlay surface clipping', () => {
  it('keeps every heavy-rain stroke point at or above the surface line', () => {
    const world = uniformWorld();
    const state = makeState(
      weatherOf({
        kind: 'rain',
        intensity: 1,
        windSpeed: -0.35,
        timer: 12.5,
        lightningFlash: 0,
      }),
      world,
    );
    const recording = createRecordingContext();

    drawWeatherOverlay(
      recording.ctx,
      state,
      'forest',
      VIEW_WIDTH,
      VIEW_HEIGHT,
      12345,
    );

    const surfaceScreenY =
      computeRainSurfaceClipY(world, state.player.x) - state.camera.y;

    expect(surfaceScreenY).toBe(SURFACE_ROW * TILE_SIZE);
    expect(recording.lines.length).toBeGreaterThanOrEqual(95);

    const endpoints: readonly Point[] = [...recording.moves, ...recording.lines];
    expect(endpoints.length).toBeGreaterThan(0);

    for (const point of endpoints) {
      expect(
        point.y,
        `rain endpoint at x=${point.x.toFixed(1)} must not enter the ground`,
      ).toBeLessThanOrEqual(surfaceScreenY + 0.5);
    }

    const maxY = Math.max(
      ...endpoints.map((point: Point): number => point.y),
    );
    expect(maxY).toBeGreaterThan(surfaceScreenY - 80);
    expect(maxY).toBeLessThanOrEqual(surfaceScreenY + 0.5);
  });

  it('still clips rain with a positively-sheared wind and an offset camera', () => {
    const world = uniformWorld();
    const state = makeState(
      weatherOf({
        kind: 'rain',
        intensity: 0.93,
        windSpeed: 0.5,
        timer: 7.25,
        lightningFlash: 0.4,
      }),
      world,
    );
    state.camera.y = 40;
    const recording = createRecordingContext();

    drawWeatherOverlay(
      recording.ctx,
      state,
      'jungle',
      VIEW_WIDTH,
      VIEW_HEIGHT,
      7777,
    );

    const surfaceScreenY =
      computeRainSurfaceClipY(world, state.player.x) - state.camera.y;
    expect(surfaceScreenY).toBe(SURFACE_ROW * TILE_SIZE - 40);
    expect(recording.lines.length).toBeGreaterThanOrEqual(95);

    const endpoints: readonly Point[] = [...recording.moves, ...recording.lines];
    for (const point of endpoints) {
      expect(point.y).toBeLessThanOrEqual(surfaceScreenY + 0.5);
    }
  });

  it('keeps every blizzard snowflake center at or above the snow surface line', () => {
    const world = uniformWorld();
    const state = makeState(
      weatherOf({
        kind: 'blizzard',
        intensity: 1,
        windSpeed: -0.78,
        timer: 31.2,
      }),
      world,
    );
    const recording = createRecordingContext();

    drawWeatherOverlay(
      recording.ctx,
      state,
      'snow',
      VIEW_WIDTH,
      VIEW_HEIGHT,
      12345,
    );

    const surfaceScreenY =
      computeRainSurfaceClipY(world, state.player.x) - state.camera.y;

    expect(recording.arcs.length).toBeGreaterThanOrEqual(100);
    for (const arc of recording.arcs) {
      expect(
        arc.y,
        `snowflake at x=${arc.x.toFixed(1)} must not enter the snow`,
      ).toBeLessThanOrEqual(surfaceScreenY + 0.5);
      expect(Number.isFinite(arc.radius)).toBe(true);
      expect(arc.radius).toBeGreaterThan(0);
    }
  });

  it('still clips blizzard flakes with an offset camera and opposite wind', () => {
    const world = uniformWorld();
    const state = makeState(
      weatherOf({
        kind: 'blizzard',
        intensity: 0.7,
        windSpeed: 0.4,
        timer: 3.5,
      }),
      world,
    );
    state.camera.y = 40;
    const recording = createRecordingContext();

    drawWeatherOverlay(
      recording.ctx,
      state,
      'snow',
      VIEW_WIDTH,
      VIEW_HEIGHT,
      7777,
    );

    const surfaceScreenY =
      computeRainSurfaceClipY(world, state.player.x) - state.camera.y;
    expect(surfaceScreenY).toBe(SURFACE_ROW * TILE_SIZE - 40);
    expect(recording.arcs.length).toBeGreaterThanOrEqual(100);

    for (const arc of recording.arcs) {
      expect(arc.y).toBeLessThanOrEqual(surfaceScreenY + 0.5);
    }
  });
});

describe('v2.4.0 package version', () => {
  it('reports a version at or above 2.4.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[4-9]|\d{2,})\.\d+$/);
  });
});
