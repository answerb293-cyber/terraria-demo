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
import {
  classifyTileMaterial,
  computeFoliageBendOffset,
  computeMaterialGlintIntensity,
  isSpecularGlintTile,
  type MaterialCategory,
} from '../src/render/MaterialDetails';
import { TileType } from '../src/types';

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

const GLINT_GRID_WIDTH = 20;
const GLINT_GRID_HEIGHT = 10;
const GLINT_ACTIVE_THRESHOLD = 0.12;

function countActiveGlints(nowMs: number, strength: number): number {
  let active = 0;
  for (let ty = 0; ty < GLINT_GRID_HEIGHT; ty += 1) {
    for (let tx = 0; tx < GLINT_GRID_WIDTH; tx += 1) {
      if (
        computeMaterialGlintIntensity(tx, ty, nowMs, strength) >
        GLINT_ACTIVE_THRESHOLD
      ) {
        active += 1;
      }
    }
  }
  return active;
}

function averageBend(
  nowMs: number,
  windSpeed: number,
  swayStrength: number,
  entityWorldX?: number,
  entityWorldY?: number,
): number {
  let total = 0;
  let samples = 0;
  for (let tx = 0; tx < 16; tx += 1) {
    total += computeFoliageBendOffset(
      tx,
      8,
      nowMs,
      windSpeed,
      swayStrength,
      entityWorldX,
      entityWorldY,
    );
    samples += 1;
  }
  return total / samples;
}

describe('v2.2.0 graphics settings material and life extension', () => {
  it('exposes the four material/life defaults', () => {
    expect(DEFAULT_GRAPHICS_SETTINGS.materialDetailEnabled).toBe(true);
    expect(DEFAULT_GRAPHICS_SETTINGS.specularGlintStrength).toBe(0.85);
    expect(DEFAULT_GRAPHICS_SETTINGS.foliageSwayStrength).toBe(1.0);
    expect(DEFAULT_GRAPHICS_SETTINGS.ambientLifeDensity).toBe(1.0);
    expect(Object.isFrozen(DEFAULT_GRAPHICS_SETTINGS)).toBe(true);
  });

  it('clamps the material/life strengths to [0, 1.5]', () => {
    const high = clampGraphicsSettings({
      specularGlintStrength: 99,
      foliageSwayStrength: 4,
      ambientLifeDensity: 2.5,
    });
    const low = clampGraphicsSettings({
      specularGlintStrength: -8,
      foliageSwayStrength: -0.5,
      ambientLifeDensity: -1,
    });

    expect(high.specularGlintStrength).toBe(1.5);
    expect(high.foliageSwayStrength).toBe(1.5);
    expect(high.ambientLifeDensity).toBe(1.5);
    expect(low.specularGlintStrength).toBe(0);
    expect(low.foliageSwayStrength).toBe(0);
    expect(low.ambientLifeDensity).toBe(0);
  });

  it('falls back on NaN and infinite material/life values', () => {
    const clamped = clampGraphicsSettings({
      specularGlintStrength: Number.NaN,
      foliageSwayStrength: Number.POSITIVE_INFINITY,
      ambientLifeDensity: Number.NEGATIVE_INFINITY,
    });

    expect(clamped.specularGlintStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.specularGlintStrength,
    );
    expect(clamped.foliageSwayStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.foliageSwayStrength,
    );
    expect(clamped.ambientLifeDensity).toBe(
      DEFAULT_GRAPHICS_SETTINGS.ambientLifeDensity,
    );
  });

  it('preserves the boolean materialDetailEnabled toggle', () => {
    const disabled = clampGraphicsSettings({
      materialDetailEnabled: false,
      specularGlintStrength: Number.NaN,
    });
    const enabled = clampGraphicsSettings({ materialDetailEnabled: true });

    expect(disabled.materialDetailEnabled).toBe(false);
    expect(enabled.materialDetailEnabled).toBe(true);
    expect(disabled.specularGlintStrength).toBe(
      DEFAULT_GRAPHICS_SETTINGS.specularGlintStrength,
    );
  });

  it('gives all four presets a valid v2.2.0 material/life profile', () => {
    const strengthKeys = [
      'specularGlintStrength',
      'foliageSwayStrength',
      'ambientLifeDensity',
    ] as const;

    for (const presetId of PRESET_IDS) {
      const values: Readonly<GraphicsSettings> =
        GRAPHICS_PRESETS[presetId].values;
      expect(typeof values.materialDetailEnabled).toBe('boolean');
      for (const key of strengthKeys) {
        const value: number = values[key];
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('makes vivid_bloom glintier than soft_retro', () => {
    expect(
      GRAPHICS_PRESETS.vivid_bloom.values.specularGlintStrength,
    ).toBeGreaterThan(GRAPHICS_PRESETS.soft_retro.values.specularGlintStrength);
    expect(
      GRAPHICS_PRESETS.vivid_bloom.values.ambientLifeDensity,
    ).toBeGreaterThan(GRAPHICS_PRESETS.soft_retro.values.ambientLifeDensity);
  });

  it('reports aoChanged=true when materialDetailEnabled toggles', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ materialDetailEnabled: false });
    updateGraphicsSettings({ materialDetailEnabled: true });
    unsubscribe();

    expect(seen).toEqual([true, true]);
  });

  it('reports aoChanged=false for foliage and ambient life edits', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ foliageSwayStrength: 0.35 });
    updateGraphicsSettings({ ambientLifeDensity: 1.4 });
    unsubscribe();

    expect(seen).toEqual([false, false]);
  });
});

describe('v2.2.0 tile material classification', () => {
  it('classifies turf and earth tiles', () => {
    const cases: readonly { readonly tile: TileType; readonly expected: MaterialCategory }[] =
      [
        { tile: TileType.Grass, expected: 'turf' },
        { tile: TileType.JungleGrass, expected: 'turf' },
        { tile: TileType.Dirt, expected: 'earth' },
        { tile: TileType.MudBlock, expected: 'earth' },
      ];

    for (const entry of cases) {
      expect(classifyTileMaterial(entry.tile)).toBe(entry.expected);
    }
  });

  it('classifies rock and ore tiles', () => {
    const cases: readonly { readonly tile: TileType; readonly expected: MaterialCategory }[] =
      [
        { tile: TileType.Stone, expected: 'rock' },
        { tile: TileType.Ebonstone, expected: 'rock' },
        { tile: TileType.GoldOre, expected: 'ore' },
        { tile: TileType.Hellstone, expected: 'ore' },
      ];

    for (const entry of cases) {
      expect(classifyTileMaterial(entry.tile)).toBe(entry.expected);
    }
  });

  it('classifies crystalline tiles', () => {
    const crystalTiles: readonly TileType[] = [
      TileType.GemOre,
      TileType.LifeCrystal,
      TileType.IceBlock,
      TileType.SunplateBlock,
    ];

    for (const tile of crystalTiles) {
      expect(classifyTileMaterial(tile)).toBe('crystal');
    }
  });

  it('classifies timber, brick, snow, sand and air tiles', () => {
    expect(classifyTileMaterial(TileType.Wood)).toBe('timber');
    expect(classifyTileMaterial(TileType.DungeonBrick)).toBe('brick');
    expect(classifyTileMaterial(TileType.SnowBlock)).toBe('snow');
    expect(classifyTileMaterial(TileType.SandBlock)).toBe('sand');
    expect(classifyTileMaterial(TileType.Air)).toBe('other');
  });

  it('detects specular glint tiles and rejects matte terrain', () => {
    const glinting: readonly TileType[] = [
      TileType.GoldOre,
      TileType.GemOre,
      TileType.LifeCrystal,
      TileType.IceBlock,
      TileType.SunplateBlock,
      TileType.Hellstone,
    ];
    const matte: readonly TileType[] = [
      TileType.Dirt,
      TileType.Stone,
      TileType.Grass,
      TileType.Wood,
      TileType.Air,
    ];

    for (const tile of glinting) {
      expect(isSpecularGlintTile(tile)).toBe(true);
    }
    for (const tile of matte) {
      expect(isSpecularGlintTile(tile)).toBe(false);
    }
  });
});

describe('v2.2.0 deterministic specular glint pulse', () => {
  it('returns exactly zero when strength is at or below 0.01', () => {
    expect(computeMaterialGlintIntensity(4, 5, 1234, 0)).toBe(0);
    expect(computeMaterialGlintIntensity(4, 5, 1234, 0.01)).toBe(0);
    expect(computeMaterialGlintIntensity(4, 5, 1234, -1)).toBe(0);
  });

  it('is strictly deterministic for identical inputs', () => {
    const tx = 7;
    const ty = 3;
    const nowMs = 98765;
    const strength = 1.1;

    const first = computeMaterialGlintIntensity(tx, ty, nowMs, strength);
    const second = computeMaterialGlintIntensity(tx, ty, nowMs, strength);

    expect(first).toBe(second);
    expect(Number.isFinite(first)).toBe(true);
  });

  it('always stays bounded within [0, 1]', () => {
    const strengths: readonly number[] = [0.02, 0.85, 1.5, 4];
    const times: readonly number[] = [0, 1375, 48000, 123456];

    for (const strength of strengths) {
      for (const nowMs of times) {
        for (let ty = 0; ty < 4; ty += 1) {
          for (let tx = 0; tx < 4; tx += 1) {
            const glint = computeMaterialGlintIntensity(
              tx,
              ty,
              nowMs,
              strength,
            );
            expect(Number.isFinite(glint)).toBe(true);
            expect(glint).toBeGreaterThanOrEqual(0);
            expect(glint).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('twinkles only a sparse 2%-25% subset of a 20x10 ore grid', () => {
    const sampleTimes: readonly number[] = [1000, 4200, 9000, 15000, 23000];
    const counts: readonly number[] = sampleTimes.map((nowMs: number) =>
      countActiveGlints(nowMs, 1.0),
    );
    const totalActive = counts.reduce(
      (sum: number, count: number): number => sum + count,
      0,
    );
    const activeTimestamps = counts.filter(
      (count: number): boolean => count > 0,
    ).length;
    const peakActive = Math.max(...counts);
    const totalTiles = GLINT_GRID_WIDTH * GLINT_GRID_HEIGHT;

    expect(totalActive).toBeGreaterThan(0);
    expect(activeTimestamps).toBeGreaterThanOrEqual(2);
    expect(peakActive).toBeGreaterThanOrEqual(Math.ceil(totalTiles * 0.02));
    expect(peakActive).toBeLessThan(totalTiles);
    for (const count of counts) {
      expect(count).toBeLessThanOrEqual(Math.floor(totalTiles * 0.25));
    }
  });

  it('never lowers glint intensity as strength rises', () => {
    const lowStrength = 0.35;
    const highStrength = 1.4;
    let lowPeak = 0;
    let highPeak = 0;

    for (const nowMs of [2000, 8000, 17000, 29000]) {
      for (let ty = 0; ty < 10; ty += 1) {
        for (let tx = 0; tx < 20; tx += 1) {
          const low = computeMaterialGlintIntensity(
            tx,
            ty,
            nowMs,
            lowStrength,
          );
          const high = computeMaterialGlintIntensity(
            tx,
            ty,
            nowMs,
            highStrength,
          );
          expect(high).toBeGreaterThanOrEqual(low);
          lowPeak = Math.max(lowPeak, low);
          highPeak = Math.max(highPeak, high);
        }
      }
    }

    expect(highPeak).toBeGreaterThan(lowPeak);
  });
});

describe('v2.2.0 wind-swaying and entity-brushing foliage', () => {
  it('returns exactly zero when sway strength is at or below 0.01', () => {
    expect(computeFoliageBendOffset(3, 5, 1234, 2, 0)).toBe(0);
    expect(computeFoliageBendOffset(3, 5, 1234, 2, 0.01)).toBe(0);
    expect(computeFoliageBendOffset(3, 5, 1234, 2, -1)).toBe(0);
  });

  it('always clamps the bend offset within [-4, 4]', () => {
    const winds: readonly number[] = [-12, -3, 0, 3, 12];
    const strengths: readonly number[] = [0.05, 1.0, 1.5, 9];

    for (const wind of winds) {
      for (const strength of strengths) {
        for (const nowMs of [0, 7777, 250000]) {
          for (let ty = 0; ty < 5; ty += 1) {
            for (let tx = 0; tx < 5; tx += 1) {
              const bend = computeFoliageBendOffset(
                tx,
                ty,
                nowMs,
                wind,
                strength,
              );
              expect(Number.isFinite(bend)).toBe(true);
              expect(bend).toBeGreaterThanOrEqual(-4);
              expect(bend).toBeLessThanOrEqual(4);
            }
          }
        }
      }
    }
  });

  it('shifts average bend in the wind direction', () => {
    let positiveTotal = 0;
    let negativeTotal = 0;

    for (const nowMs of [1000, 3500, 7200, 11000, 18500, 26000]) {
      positiveTotal += averageBend(nowMs, 3, 1);
      negativeTotal += averageBend(nowMs, -3, 1);
    }

    expect(positiveTotal).toBeGreaterThan(negativeTotal);
  });

  it('bends away from an entity brushing either side of a grass tile', () => {
    const tx = 10;
    const ty = 10;
    const nowMs = 4200;
    const tileCenterX = tx * TILE_SIZE + TILE_SIZE * 0.5;
    const tileTopY = ty * TILE_SIZE;
    const unbrushed = computeFoliageBendOffset(tx, ty, nowMs, 0, 0.5);
    const brushedLeft = computeFoliageBendOffset(
      tx,
      ty,
      nowMs,
      0,
      0.5,
      tileCenterX - 4,
      tileTopY + 5,
    );
    const brushedRight = computeFoliageBendOffset(
      tx,
      ty,
      nowMs,
      0,
      0.5,
      tileCenterX + 4,
      tileTopY + 5,
    );

    expect(brushedLeft).toBeGreaterThan(unbrushed);
    expect(brushedRight).toBeLessThan(unbrushed);
  });

  it('ignores entities farther than 40px away', () => {
    const tx = 10;
    const ty = 10;
    const nowMs = 4200;
    const tileCenterX = tx * TILE_SIZE + TILE_SIZE * 0.5;
    const tileTopY = ty * TILE_SIZE;
    const unbrushed = computeFoliageBendOffset(tx, ty, nowMs, 0, 0.5);
    const farHorizontal = computeFoliageBendOffset(
      tx,
      ty,
      nowMs,
      0,
      0.5,
      tileCenterX + 48,
      tileTopY + 5,
    );
    const farVertical = computeFoliageBendOffset(
      tx,
      ty,
      nowMs,
      0,
      0.5,
      tileCenterX + 4,
      tileTopY + 48,
    );

    expect(farHorizontal).toBe(unbrushed);
    expect(farVertical).toBe(unbrushed);
  });
});

describe('v2.2.0 package version', () => {
  it('reports a version at or above 2.2.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[2-9]|\d{2,})\.\d+$/);
  });
});
