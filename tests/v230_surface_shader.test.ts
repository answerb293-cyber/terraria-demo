import { afterEach, describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../src/constants';
import {
  clampGraphicsSettings,
  DEFAULT_GRAPHICS_SETTINGS,
  GRAPHICS_PRESETS,
  resetGraphicsSettings,
  subscribeGraphicsSettings,
  updateGraphicsSettings,
  type GraphicsPresetId,
  type GraphicsSettings,
} from '../src/render/GraphicsSettings';
import type { LightEmitterTile } from '../src/render/DynamicLighting';
import {
  computeAmbientShadowRgb,
  computeSolidBurialOcclusion,
  type RgbLightSample,
} from '../src/render/DynamicLighting';
import type { ParallaxWeights } from '../src/render/parallax';
import {
  computeRimLightProfile,
  fbmNoise2D,
  getBaseTileRoughness,
  hash2D,
  sampleSurfaceRoughness,
  valueNoise2D,
  type RimLightProfile,
} from '../src/render/SurfaceShader';
import { TileType } from '../src/types';
import type { WorldData } from '../src/types';

afterEach(() => {
  resetGraphicsSettings();
});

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

const PRESET_IDS: readonly GraphicsPresetId[] = [
  'terraria_classic',
  'cinematic_contrast',
  'soft_retro',
  'vivid_bloom',
];

const ROUGHNESS_GRID_SIZE = 16;
const NOISE_GRID_SIZE = 12;
const BASE_STONE_ROUGHNESS = 0.74;

function spread(values: readonly number[]): number {
  return Math.max(...values) - Math.min(...values);
}

function standardDeviation(values: readonly number[]): number {
  const mean =
    values.reduce((sum: number, value: number): number => sum + value, 0) /
    values.length;
  const variance =
    values.reduce(
      (sum: number, value: number): number => sum + (value - mean) ** 2,
      0,
    ) / values.length;
  return Math.sqrt(variance);
}

const BURIAL_TEST_SURFACE_ROW = 2;

/** Builds an all-stone underground world with an air sky above the surface. */
function makeStoneWorld(
  width = 12,
  height = 12,
  surfaceRow = BURIAL_TEST_SURFACE_ROW,
): WorldData {
  const world: WorldData = {
    width,
    height,
    seed: 2300,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(surfaceRow),
  };
  for (let ty = surfaceRow; ty < height; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      world.tiles[ty * width + tx] = TileType.Stone;
    }
  }
  return world;
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  world.tiles[ty * world.width + tx] = tile;
}

function makeCavernWeights(): ParallaxWeights {
  return {
    surfaceVisibility: 0,
    corruptionWeight: 0,
    dungeonWeight: 0,
    underworldWeight: 0,
    snowWeight: 0,
    desertWeight: 0,
    jungleWeight: 0,
    oceanWeight: 0,
    duskFactor: 0,
    nightFactor: 0,
  };
}

function sampleRoughnessGrid(variation: number): readonly number[] {
  const values: number[] = [];
  for (let ty = 0; ty < ROUGHNESS_GRID_SIZE; ty += 1) {
    for (let tx = 0; tx < ROUGHNESS_GRID_SIZE; tx += 1) {
      values.push(
        sampleSurfaceRoughness(
          tx + 0.5,
          ty + 0.5,
          BASE_STONE_ROUGHNESS,
          variation,
        ),
      );
    }
  }
  return values;
}

function sampleFbmGrid(): readonly number[] {
  const values: number[] = [];
  for (let ty = 0; ty < NOISE_GRID_SIZE; ty += 1) {
    for (let tx = 0; tx < NOISE_GRID_SIZE; tx += 1) {
      values.push(fbmNoise2D(tx, ty, 3, 0));
    }
  }
  return values;
}

describe('v2.3.0 graphics settings shader extension', () => {
  it('exposes the four v2.3.0 shader defaults', () => {
    expect(DEFAULT_GRAPHICS_SETTINGS.surfaceNoiseStrength).toBe(0.9);
    expect(DEFAULT_GRAPHICS_SETTINGS.roughnessVariation).toBe(0.95);
    expect(DEFAULT_GRAPHICS_SETTINGS.rimLightEnabled).toBe(true);
    expect(DEFAULT_GRAPHICS_SETTINGS.rimLightStrength).toBe(0.88);
    expect(Object.isFrozen(DEFAULT_GRAPHICS_SETTINGS)).toBe(true);
  });

  it('clamps the three shader strengths to [0, 1.5]', () => {
    const high = clampGraphicsSettings({
      surfaceNoiseStrength: 99,
      roughnessVariation: 4,
      rimLightStrength: 2.5,
    });
    const low = clampGraphicsSettings({
      surfaceNoiseStrength: -8,
      roughnessVariation: -0.5,
      rimLightStrength: -1,
    });

    expect(high.surfaceNoiseStrength).toBe(1.5);
    expect(high.roughnessVariation).toBe(1.5);
    expect(high.rimLightStrength).toBe(1.5);
    expect(low.surfaceNoiseStrength).toBe(0);
    expect(low.roughnessVariation).toBe(0);
    expect(low.rimLightStrength).toBe(0);
  });

  it('falls back on NaN and infinite shader strengths', () => {
    const clamped = clampGraphicsSettings({
      surfaceNoiseStrength: Number.NaN,
      roughnessVariation: Number.POSITIVE_INFINITY,
      rimLightStrength: Number.NEGATIVE_INFINITY,
    });

    expect(clamped.surfaceNoiseStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.surfaceNoiseStrength,
    );
    expect(clamped.roughnessVariation).toBe(
      DEFAULT_GRAPHICS_SETTINGS.roughnessVariation,
    );
    expect(clamped.rimLightStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.rimLightStrength,
    );
  });

  it('preserves the boolean rimLightEnabled toggle', () => {
    const disabled = clampGraphicsSettings({
      rimLightEnabled: false,
      rimLightStrength: Number.NaN,
    });
    const enabled = clampGraphicsSettings({ rimLightEnabled: true });

    expect(disabled.rimLightEnabled).toBe(false);
    expect(enabled.rimLightEnabled).toBe(true);
    expect(disabled.rimLightStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.rimLightStrength,
    );
  });

  it('gives all four presets a valid v2.3.0 shader profile', () => {
    const strengthKeys = [
      'surfaceNoiseStrength',
      'roughnessVariation',
      'rimLightStrength',
    ] as const;

    for (const presetId of PRESET_IDS) {
      const values: Readonly<GraphicsSettings> =
        GRAPHICS_PRESETS[presetId].values;
      expect(typeof values.rimLightEnabled).toBe('boolean');
      for (const key of strengthKeys) {
        const value: number = values[key];
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('makes cinematic_contrast rougher and rim-littier than soft_retro', () => {
    expect(
      GRAPHICS_PRESETS.cinematic_contrast.values.roughnessVariation,
    ).toBeGreaterThan(GRAPHICS_PRESETS.soft_retro.values.roughnessVariation);
    expect(
      GRAPHICS_PRESETS.cinematic_contrast.values.rimLightStrength,
    ).toBeGreaterThan(GRAPHICS_PRESETS.soft_retro.values.rimLightStrength);
  });

  it('reports aoChanged=true for noise strength or roughness variation edits', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ surfaceNoiseStrength: 1.2 });
    updateGraphicsSettings({ roughnessVariation: 0.4 });
    unsubscribe();

    expect(seen).toEqual([true, true]);
  });

  it('reports aoChanged=false for rim light edits only', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ rimLightEnabled: false });
    updateGraphicsSettings({ rimLightStrength: 0.35 });
    unsubscribe();

    expect(seen).toEqual([false, false]);
  });
});

describe('v2.3.0 continuous 2D procedural noise', () => {
  it('makes hash2D deterministic and bounded within [0, 1]', () => {
    for (let iy = -12; iy <= 12; iy += 1) {
      for (let ix = -12; ix <= 12; ix += 1) {
        const first = hash2D(ix, iy, 1337);
        const second = hash2D(ix, iy, 1337);
        expect(first).toBe(second);
        expect(Number.isFinite(first)).toBe(true);
        expect(first).toBeGreaterThanOrEqual(0);
        expect(first).toBeLessThan(1);
      }
    }
    expect(hash2D(4, 9, 1337)).not.toBe(hash2D(4, 9, 1338));
  });

  it('makes valueNoise2D deterministic and strictly bounded within [0, 1]', () => {
    const seeds: readonly number[] = [0, 42, 90210];

    for (const seed of seeds) {
      for (let ty = 0; ty < 8; ty += 1) {
        for (let tx = 0; tx < 8; tx += 1) {
          const wx = tx * 1.37 + 0.13;
          const wy = ty * 0.83 + 0.41;
          const first = valueNoise2D(wx, wy, seed);
          const second = valueNoise2D(wx, wy, seed);
          expect(first).toBe(second);
          expect(Number.isFinite(first)).toBe(true);
          expect(first).toBeGreaterThan(0);
          expect(first).toBeLessThan(1);
        }
      }
    }
  });

  it('keeps valueNoise2D continuous across integer chunk boundaries', () => {
    const left = valueNoise2D(15.999, 6.37, 0);
    const right = valueNoise2D(16.001, 6.37, 0);

    expect(Number.isFinite(left)).toBe(true);
    expect(Number.isFinite(right)).toBe(true);
    expect(Math.abs(left - right)).toBeLessThan(0.05);
  });

  it('keeps fbmNoise2D strictly bounded within [0, 1]', () => {
    const seeds: readonly number[] = [0, 17, 90210];
    const octaves: readonly number[] = [1, 2, 3, 4];

    for (const seed of seeds) {
      for (const octaveCount of octaves) {
        for (let ty = 0; ty < 8; ty += 1) {
          for (let tx = 0; tx < 8; tx += 1) {
            const value = fbmNoise2D(
              tx * 1.19 + 0.27,
              ty * 0.91 + 0.55,
              octaveCount,
              seed,
            );
            expect(Number.isFinite(value)).toBe(true);
            expect(value).toBeGreaterThan(0);
            expect(value).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('breaks flat uniformity with meaningful fBm variation on a 12x12 grid', () => {
    const range = spread(sampleFbmGrid());

    expect(Number.isFinite(range)).toBe(true);
    expect(range).toBeGreaterThan(0.25);
  });

  it('clamps invalid fBm octave counts without producing NaN', () => {
    const wx = 4.37;
    const wy = 8.25;
    const oneOctave = fbmNoise2D(wx, wy, 1, 0);
    const fourOctaves = fbmNoise2D(wx, wy, 4, 0);
    const zeroOctaves = fbmNoise2D(wx, wy, 0, 0);
    const manyOctaves = fbmNoise2D(wx, wy, 99, 0);

    expect(Number.isFinite(zeroOctaves)).toBe(true);
    expect(Number.isFinite(manyOctaves)).toBe(true);
    expect(zeroOctaves).toBe(oneOctave);
    expect(manyOctaves).toBe(fourOctaves);
  });
});

describe('v2.3.0 material roughness and spatial variation', () => {
  it('orders physical roughness from glassy ice to matte dirt', () => {
    const roughTiles: readonly TileType[] = [
      TileType.IceBlock,
      TileType.GemOre,
      TileType.GoldOre,
      TileType.DungeonBrick,
      TileType.Wood,
      TileType.Stone,
      TileType.Dirt,
    ];

    for (let i = 1; i < roughTiles.length; i += 1) {
      expect(getBaseTileRoughness(roughTiles[i])).toBeGreaterThan(
        getBaseTileRoughness(roughTiles[i - 1]),
      );
    }
  });

  it('returns the clamped base roughness when variation is negligible', () => {
    expect(sampleSurfaceRoughness(3.25, 9.5, 0.42, 0.01)).toBe(0.42);
    expect(sampleSurfaceRoughness(3.25, 9.5, 0.42, 0)).toBe(0.42);
    expect(sampleSurfaceRoughness(3.25, 9.5, 1.5, 0.01)).toBe(0.98);
    expect(sampleSurfaceRoughness(3.25, 9.5, 0.01, -2)).toBe(0.08);
  });

  it('produces a non-uniform roughness spread on a 16x16 grid', () => {
    const values = sampleRoughnessGrid(1.0);
    const range = spread(values);

    expect(range).toBeGreaterThan(0.15);
    for (const value of values) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0.08);
      expect(value).toBeLessThanOrEqual(0.98);
    }
  });

  it('widens the roughness standard deviation as variation rises', () => {
    const lowSamples = sampleRoughnessGrid(0.25);
    const highSamples = sampleRoughnessGrid(1.2);

    expect(standardDeviation(highSamples)).toBeGreaterThan(
      standardDeviation(lowSamples) * 2,
    );
    expect(spread(highSamples)).toBeGreaterThan(spread(lowSamples));
  });

  it('stays bounded and deterministic for extreme variation values', () => {
    const extreme = sampleSurfaceRoughness(7.75, 3.25, 0.74, 99);
    const negative = sampleSurfaceRoughness(7.75, 3.25, 0.74, -5);
    const repeated = sampleSurfaceRoughness(7.75, 3.25, 0.74, 99);

    expect(extreme).toBe(repeated);
    expect(Number.isFinite(extreme)).toBe(true);
    expect(extreme).toBeGreaterThanOrEqual(0.08);
    expect(extreme).toBeLessThanOrEqual(0.98);
    expect(negative).toBe(0.74);
  });
});

describe('v2.3.0 light-reactive character rim light', () => {
  it('returns zero intensity when rimLightStrength is negligible', () => {
    const emitters: readonly LightEmitterTile[] = [
      { tx: 12, ty: 10, tile: TileType.Torch },
    ];

    for (const strength of [0, 0.01, -1]) {
      const profile: RimLightProfile = computeRimLightProfile(
        (10 + 0.5) * TILE_SIZE,
        (10 + 0.5) * TILE_SIZE,
        0.08,
        0.72,
        0.78,
        strength,
        emitters,
      );
      expect(profile.intensity).toBe(0);
    }
  });

  it('produces a warm sunlit upper rim in daytime', () => {
    const daytime: RimLightProfile = computeRimLightProfile(
      160,
      160,
      1.0,
      0.72,
      0.78,
      0.88,
      [],
    );

    expect(daytime.dirY).toBeLessThan(0);
    expect(daytime.dirX).toBeGreaterThan(0);
    expect(daytime.intensity).toBeGreaterThan(0);
    expect(daytime.intensity).toBeLessThanOrEqual(1);
    expect(daytime.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('switches to a distinct cool cavern rim in darkness', () => {
    const daytime: RimLightProfile = computeRimLightProfile(
      160,
      160,
      1.0,
      0.72,
      0.78,
      0.88,
      [],
    );
    const cavern: RimLightProfile = computeRimLightProfile(
      160,
      160,
      0.08,
      0.72,
      0.78,
      0.88,
      [],
    );

    expect(cavern.intensity).toBeGreaterThan(0);
    expect(cavern.intensity).toBeLessThanOrEqual(1);
    expect(cavern.dirY).toBeLessThan(0);
    expect(cavern.color).not.toBe(daytime.color);
  });

  it('pulls the rim toward a nearby emitter and boosts intensity', () => {
    const worldX = (10 + 0.5) * TILE_SIZE;
    const worldY = (10 + 0.5) * TILE_SIZE;
    const emitters: readonly LightEmitterTile[] = [
      { tx: 12, ty: 10, tile: TileType.Torch },
    ];
    const baseline: RimLightProfile = computeRimLightProfile(
      worldX,
      worldY,
      0.08,
      0.72,
      0.78,
      0.88,
      [],
    );
    const lit: RimLightProfile = computeRimLightProfile(
      worldX,
      worldY,
      0.08,
      0.72,
      0.78,
      0.88,
      emitters,
    );

    expect(lit.dirX).toBeGreaterThan(0);
    expect(lit.intensity).toBeGreaterThan(baseline.intensity);
    expect(lit.intensity).toBeLessThanOrEqual(1);
  });

  it('respects an explicit overrideColor in ambient and emitter branches', () => {
    const worldX = (10 + 0.5) * TILE_SIZE;
    const worldY = (10 + 0.5) * TILE_SIZE;
    const emitters: readonly LightEmitterTile[] = [
      { tx: 12, ty: 10, tile: TileType.Torch },
    ];
    const ambientProfile: RimLightProfile = computeRimLightProfile(
      worldX,
      worldY,
      1.0,
      0.72,
      0.78,
      0.88,
      [],
      '#123456',
    );
    const emitterProfile: RimLightProfile = computeRimLightProfile(
      worldX,
      worldY,
      0.08,
      0.72,
      0.78,
      0.88,
      emitters,
      '#123456',
    );

    expect(ambientProfile.color).toBe('#123456');
    expect(emitterProfile.color).toBe('#123456');
    expect(ambientProfile.intensity).toBeGreaterThan(0);
    expect(emitterProfile.intensity).toBeGreaterThan(0);
  });
});

describe('v2.3.0 Art Director Fix #1 — smooth subsurface occlusion', () => {
  it('descends burial occlusion from exposed cave edge to deep solid interior', () => {
    const world = makeStoneWorld();
    // Expose the tile above (10, 5) to open air.
    setTile(world, 10, 4, TileType.Air);
    // Bury (6, 5) one tile behind a diagonal cave pocket.
    setTile(world, 7, 6, TileType.Air);

    const exposed: number = computeSolidBurialOcclusion(world, 10, 5);
    const shallowBuried: number = computeSolidBurialOcclusion(world, 6, 5);
    const deepBuried: number = computeSolidBurialOcclusion(world, 3, 5);

    expect(exposed).toBe(1.0);
    expect(shallowBuried).toBeCloseTo(0.62, 5);
    expect(deepBuried).toBeCloseTo(0.26, 5);
    expect(exposed).toBeGreaterThan(shallowBuried);
    expect(shallowBuried).toBeGreaterThan(deepBuried);
    expect(deepBuried).toBeLessThan(0.35);
  });

  it('keeps the default ambient shadow a restrained slate-blue, never neon', () => {
    const shadow: RgbLightSample = computeAmbientShadowRgb(
      makeCavernWeights(),
      0,
      0,
      false,
      DEFAULT_GRAPHICS_SETTINGS,
    );
    const ratio: number = shadow.b / shadow.r;

    expect(Number.isFinite(ratio)).toBe(true);
    expect(ratio).toBeGreaterThanOrEqual(1.15);
    expect(ratio).toBeLessThanOrEqual(2.1);
    expect(ratio).toBeLessThan(2.4);
  });

  it('returns full exposure for surface and non-opaque underground tiles', () => {
    const world = makeStoneWorld();
    setTile(world, 5, 7, TileType.Air);

    // Surface row stone is never occluded.
    expect(computeSolidBurialOcclusion(world, 4, BURIAL_TEST_SURFACE_ROW)).toBe(
      1.0,
    );
    // Underground air is fully readable.
    expect(computeSolidBurialOcclusion(world, 5, 7)).toBe(1.0);
    // Out-of-bounds coordinates are fully exposed.
    expect(computeSolidBurialOcclusion(world, -1, 5)).toBe(1.0);
  });
});

describe('v2.3.0 package version', () => {
  it('reports a version at or above 2.3.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[3-9]|\d{2,})\.\d+$/);
  });
});
