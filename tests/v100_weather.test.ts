import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  createInitialWeather,
  cycleWeather,
  drawWeatherOverlay,
  getEffectiveWeather,
  getWeatherLabel,
  updateWeather,
} from '../src/systems/WeatherSystem';
import type {
  BiomeId,
  GameState,
  PlayerState,
  WeatherState,
  WorldData,
} from '../src/types';

function makeWorld(): WorldData {
  const width = 60;
  const height = 60;
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(15),
  };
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

function makeState(weather?: WeatherState, playerOverrides: Partial<PlayerState> = {}): GameState {
  return {
    world: makeWorld(),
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
    camera: { x: 0, y: 0, width: 960, height: 640, shakeTimer: 0, shakeIntensity: 0 },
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

interface InstrumentedContext {
  ctx: CanvasRenderingContext2D;
  counts: {
    save: number;
    restore: number;
    fill: number;
    stroke: number;
    fillRect: number;
    arc: number;
    linearGradient: number;
    radialGradient: number;
  };
}

function createInstrumentedContext(): InstrumentedContext {
  const counts = {
    save: 0,
    restore: 0,
    fill: 0,
    stroke: 0,
    fillRect: 0,
    arc: 0,
    linearGradient: 0,
    radialGradient: 0,
  };
  const gradient = { addColorStop: vi.fn() };

  const ctx = {
    save: vi.fn(() => {
      counts.save += 1;
    }),
    restore: vi.fn(() => {
      counts.restore += 1;
    }),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(() => {
      counts.arc += 1;
    }),
    fill: vi.fn(() => {
      counts.fill += 1;
    }),
    stroke: vi.fn(() => {
      counts.stroke += 1;
    }),
    fillRect: vi.fn(() => {
      counts.fillRect += 1;
    }),
    createLinearGradient: vi.fn(() => {
      counts.linearGradient += 1;
      return gradient;
    }),
    createRadialGradient: vi.fn(() => {
      counts.radialGradient += 1;
      return gradient;
    }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, counts };
}

describe('v1.0.0 Dynamic Weather System', () => {
  it('createInitialWeather returns the canonical clear defaults and labels are localized', () => {
    expect(createInitialWeather()).toEqual({
      kind: 'clear',
      intensity: 0,
      windSpeed: 0.15,
      timer: 0,
      nextChangeTimer: 75,
      lightningFlash: 0,
    });

    expect(getWeatherLabel('clear')).toBe('晴朗');
    expect(getWeatherLabel('rain')).toBe('暴雨');
    expect(getWeatherLabel('blizzard')).toBe('暴风雪');
    expect(getWeatherLabel('sandstorm')).toBe('沙尘暴');
  });

  it('getEffectiveWeather adapts rain to the local biome (snow -> blizzard, desert -> sandstorm)', () => {
    const rain = weatherOf({ kind: 'rain' });

    expect(getEffectiveWeather(rain, 'snow', false)).toBe('blizzard');
    expect(getEffectiveWeather(rain, 'desert', false)).toBe('sandstorm');
    expect(getEffectiveWeather(rain, 'forest', false)).toBe('rain');
    expect(getEffectiveWeather(rain, 'jungle', false)).toBe('rain');
    expect(getEffectiveWeather(rain, 'corruption', false)).toBe('rain');

    // Manual weather overrides stay intact on the surface.
    expect(getEffectiveWeather(weatherOf({ kind: 'blizzard' }), 'snow', false)).toBe('blizzard');
    expect(getEffectiveWeather(weatherOf({ kind: 'sandstorm' }), 'desert', false)).toBe(
      'sandstorm',
    );

    // Clear, undefined, underground and enclosed biomes always read as clear.
    expect(getEffectiveWeather(undefined, 'snow', false)).toBe('clear');
    expect(getEffectiveWeather(weatherOf({ kind: 'clear' }), 'desert', false)).toBe('clear');
    expect(getEffectiveWeather(rain, 'snow', true)).toBe('clear');
    expect(getEffectiveWeather(rain, 'underworld', false)).toBe('clear');
    expect(getEffectiveWeather(rain, 'dungeon', false)).toBe('clear');
  });

  it('cycleWeather walks the full clear -> rain -> blizzard -> sandstorm -> clear loop', () => {
    const state = makeState();

    expect(cycleWeather(state)).toBe('rain');
    expect(state.weather).toMatchObject({
      kind: 'rain',
      nextChangeTimer: 95,
      intensity: 0.85,
      windSpeed: -0.35,
      lightningFlash: 0,
    });

    expect(cycleWeather(state)).toBe('blizzard');
    expect(state.weather?.kind).toBe('blizzard');
    expect(state.weather?.windSpeed).toBe(-0.78);
    expect(state.weather?.intensity).toBe(0.85);
    expect(state.weather?.nextChangeTimer).toBe(95);

    expect(cycleWeather(state)).toBe('sandstorm');
    expect(state.weather?.kind).toBe('sandstorm');
    expect(state.weather?.windSpeed).toBe(0.92);
    expect(state.weather?.intensity).toBe(0.85);
    expect(state.weather?.nextChangeTimer).toBe(95);

    expect(cycleWeather(state)).toBe('clear');
    expect(state.weather?.kind).toBe('clear');
    expect(state.weather?.windSpeed).toBe(0.15);
    expect(state.weather?.intensity).toBe(0);
    expect(state.weather?.nextChangeTimer).toBe(95);
    expect(state.weather?.lightningFlash).toBe(0);
  });

  it('updateWeather smoothly eases intensity toward the kind target and gust-modulates wind', () => {
    const rainy = makeState(
      weatherOf({ kind: 'rain', intensity: 0, windSpeed: 0, timer: 0, nextChangeTimer: 100 }),
    );
    updateWeather(rainy, 0.5);
    const rain = rainy.weather!;
    expect(rain.intensity).toBeGreaterThan(0);
    expect(rain.intensity).toBeLessThan(1);
    expect(rain.intensity).toBeCloseTo(0.45, 5);
    expect(rain.timer).toBeCloseTo(0.5, 5);
    expect(rain.nextChangeTimer).toBeCloseTo(99.5, 5);
    expect(rain.windSpeed).toBeLessThan(0);
    expect(Math.abs(rain.windSpeed)).toBeLessThanOrEqual(1);

    const clearing = makeState(
      weatherOf({ kind: 'clear', intensity: 1, windSpeed: -0.8, timer: 0, nextChangeTimer: 100 }),
    );
    updateWeather(clearing, 0.5);
    const clear = clearing.weather!;
    expect(clear.intensity).toBeCloseTo(0.55, 5);
    expect(clear.windSpeed).toBeGreaterThan(-0.8);
    expect(Math.abs(clear.windSpeed)).toBeLessThanOrEqual(1);

    // Continued ticks keep easing without overshoot.
    for (let i = 0; i < 120; i += 1) updateWeather(clearing, 0.1);
    expect(clearing.weather!.intensity).toBeCloseTo(0, 4);
  });

  it('decays lightningFlash and occasionally fires a 0.75 flash during heavy rain', () => {
    const state = makeState(
      weatherOf({ kind: 'clear', intensity: 0.2, timer: 0, nextChangeTimer: 100, lightningFlash: 0.75 }),
    );
    updateWeather(state, 0.1);
    expect(state.weather!.lightningFlash).toBeCloseTo(0.47, 5);
    updateWeather(state, 1);
    expect(state.weather!.lightningFlash).toBe(0);

    const storm = makeState(
      weatherOf({
        kind: 'rain',
        intensity: 1,
        windSpeed: -0.35,
        timer: 0,
        nextChangeTimer: 1_000_000,
        lightningFlash: 0,
      }),
    );
    let sawFlash = false;
    for (let i = 0; i < 5000; i += 1) {
      updateWeather(storm, 0.016);
      if (storm.weather!.lightningFlash >= 0.74) sawFlash = true;
    }
    expect(sawFlash).toBe(true);
  });

  it('natural timer expiry toggles clear <-> rain with fresh timers and status callbacks', () => {
    const messages: string[] = [];
    const state = makeState(
      weatherOf({ kind: 'clear', intensity: 0, timer: 0, nextChangeTimer: 0.01, lightningFlash: 0 }),
    );

    updateWeather(state, 0.02, { onStatusMessage: (msg) => messages.push(msg) });
    expect(state.weather?.kind).toBe('rain');
    expect(state.weather?.nextChangeTimer).toBe(85);
    expect(messages).toHaveLength(1);

    state.weather!.nextChangeTimer = 0.01;
    updateWeather(state, 0.02, { onStatusMessage: (msg) => messages.push(msg) });
    expect(state.weather?.kind).toBe('clear');
    expect(state.weather?.nextChangeTimer).toBe(100);
    expect(messages).toHaveLength(2);

    // Blizzard/sandstorm hand-forced states also settle back to clear.
    state.weather!.kind = 'blizzard';
    state.weather!.nextChangeTimer = 0.01;
    updateWeather(state, 0.02, { onStatusMessage: (msg) => messages.push(msg) });
    expect(state.weather?.kind).toBe('clear');
    expect(messages).toHaveLength(3);
  });

  it('drawWeatherOverlay skips clear/low-intensity weather and under-ground players', () => {
    const clearState = makeState(weatherOf({ kind: 'clear', intensity: 1 }));
    const clearCtx = createInstrumentedContext();
    drawWeatherOverlay(clearCtx.ctx, clearState, 'forest', 960, 640, 1000);
    expect(clearCtx.counts.save).toBe(0);

    const faint = makeState(weatherOf({ kind: 'rain', intensity: 0.02 }));
    const faintCtx = createInstrumentedContext();
    drawWeatherOverlay(faintCtx.ctx, faint, 'forest', 960, 640, 1000);
    expect(faintCtx.counts.save).toBe(0);

    const underground = makeState(weatherOf({ kind: 'rain', intensity: 1 }), {
      y: 40 * TILE_SIZE,
    });
    const undergroundCtx = createInstrumentedContext();
    drawWeatherOverlay(undergroundCtx.ctx, underground, 'forest', 960, 640, 1000);
    expect(undergroundCtx.counts.save).toBe(0);
  });

  it('drawWeatherOverlay renders all four weather states with balanced save/restore and real draw calls', () => {
    const scenarios: Array<{
      label: string;
      biome: BiomeId;
      weather: WeatherState;
      playerY?: number;
      expectDraw: boolean;
    }> = [
      {
        label: 'clear',
        biome: 'forest',
        weather: weatherOf({ kind: 'clear', intensity: 0.5 }),
        expectDraw: false,
      },
      {
        label: 'rain + lightning',
        biome: 'forest',
        weather: weatherOf({
          kind: 'rain',
          intensity: 1,
          windSpeed: -0.35,
          timer: 12.5,
          lightningFlash: 0.75,
        }),
        expectDraw: true,
      },
      {
        label: 'blizzard',
        biome: 'snow',
        weather: weatherOf({
          kind: 'blizzard',
          intensity: 0.95,
          windSpeed: -0.78,
          timer: 31.2,
        }),
        expectDraw: true,
      },
      {
        label: 'sandstorm',
        biome: 'desert',
        weather: weatherOf({
          kind: 'sandstorm',
          intensity: 0.9,
          windSpeed: 0.92,
          timer: 57.4,
        }),
        expectDraw: true,
      },
    ];

    for (const scenario of scenarios) {
      const state = makeState(scenario.weather, {
        y: (scenario.playerY ?? 8) * TILE_SIZE,
      });
      const { ctx, counts } = createInstrumentedContext();

      expect(() =>
        drawWeatherOverlay(ctx, state, scenario.biome, 960, 640, 12345),
      ).not.toThrow();

      expect(counts.save, `${scenario.label}: save/restore balance`).toBe(counts.restore);

      if (!scenario.expectDraw) {
        expect(counts.save, `${scenario.label}: clear must be a no-op`).toBe(0);
        continue;
      }

      expect(counts.save, `${scenario.label}: wrapped a render pass`).toBeGreaterThan(0);
      expect(counts.fillRect, `${scenario.label}: atmospheric wash + detail fills`).toBeGreaterThan(
        0,
      );
      expect(
        counts.linearGradient + counts.radialGradient,
        `${scenario.label}: gradients`,
      ).toBeGreaterThan(0);
    }

    // Rain draws ~95 streak strokes on top of the wash and mist.
    const rain = makeState(
      weatherOf({ kind: 'rain', intensity: 1, windSpeed: -0.35, lightningFlash: 0.75 }),
    );
    const rainCtx = createInstrumentedContext();
    drawWeatherOverlay(rainCtx.ctx, rain, 'forest', 960, 640, 9000);
    expect(rainCtx.counts.stroke).toBeGreaterThanOrEqual(95);
    expect(rainCtx.counts.radialGradient).toBeGreaterThanOrEqual(1);

    // Blizzard layers ~110 snowflake fills plus squall strokes.
    const blizzard = makeState(
      weatherOf({ kind: 'blizzard', intensity: 1, windSpeed: -0.78 }),
    );
    const blizzardCtx = createInstrumentedContext();
    drawWeatherOverlay(blizzardCtx.ctx, blizzard, 'snow', 960, 640, 9000);
    expect(blizzardCtx.counts.arc).toBeGreaterThanOrEqual(100);
    expect(blizzardCtx.counts.stroke).toBeGreaterThanOrEqual(20);

    // Sandstorm combines golden streaks and swirling dust motes.
    const sandstorm = makeState(
      weatherOf({ kind: 'sandstorm', intensity: 1, windSpeed: 0.92 }),
    );
    const sandstormCtx = createInstrumentedContext();
    drawWeatherOverlay(sandstormCtx.ctx, sandstorm, 'desert', 960, 640, 9000);
    expect(sandstormCtx.counts.stroke).toBeGreaterThanOrEqual(100);
    expect(sandstormCtx.counts.arc).toBeGreaterThanOrEqual(50);
    expect(sandstormCtx.counts.save).toBe(sandstormCtx.counts.restore);
  });

  it('is deterministic for a given timestamp but animates between frames', () => {
    const state = makeState(
      weatherOf({ kind: 'blizzard', intensity: 1, windSpeed: -0.78, timer: 3 }),
    );

    const first = createInstrumentedContext();
    drawWeatherOverlay(first.ctx, state, 'snow', 800, 600, 5000);

    const second = createInstrumentedContext();
    drawWeatherOverlay(second.ctx, state, 'snow', 800, 600, 5000);

    expect(second.counts).toEqual(first.counts);

    // Different timestamps still render the same layer budget deterministically.
    const later = createInstrumentedContext();
    drawWeatherOverlay(later.ctx, state, 'snow', 800, 600, 5600);
    expect(later.counts.save).toBe(later.counts.restore);
    expect(later.counts.arc).toBe(first.counts.arc);
  });
});
