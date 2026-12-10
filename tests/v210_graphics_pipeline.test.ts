import { afterEach, describe, expect, it } from 'vitest';
import {
  applyGraphicsPreset,
  clampGraphicsSettings,
  DEFAULT_GRAPHICS_SETTINGS,
  getGraphicsSettings,
  GRAPHICS_PRESETS,
  resetGraphicsSettings,
  subscribeGraphicsSettings,
  updateGraphicsSettings,
  type GraphicsPresetId,
  type GraphicsSettings,
} from '../src/render/GraphicsSettings';
import {
  acesFilmicChannel,
  applyAcesColorGradeRgb,
} from '../src/render/PostProcess';
import {
  computeAmbientShadowRgb,
  type RgbLightSample,
} from '../src/render/DynamicLighting';
import type { ParallaxWeights } from '../src/render/parallax';

afterEach(() => {
  resetGraphicsSettings();
});

// Vite exposes `?raw` imports through `import.meta.glob`. Declared locally so
// the test does not depend on the project's ambient Vite client typings.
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

function makeWeights(overrides: Partial<ParallaxWeights> = {}): ParallaxWeights {
  const base: ParallaxWeights = {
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
  return { ...base, ...overrides };
}

function makeSettings(
  overrides: Partial<GraphicsSettings> = {},
): GraphicsSettings {
  return { ...DEFAULT_GRAPHICS_SETTINGS, ...overrides };
}

function expectChannelsInUnitRange(channels: readonly number[]): void {
  for (const channel of channels) {
    expect(Number.isFinite(channel)).toBe(true);
    expect(channel).toBeGreaterThanOrEqual(0);
    expect(channel).toBeLessThanOrEqual(1);
  }
}

function shadowLuminance(sample: RgbLightSample): number {
  return sample.r + sample.g + sample.b;
}

const PRESET_IDS: readonly GraphicsPresetId[] = [
  'terraria_classic',
  'cinematic_contrast',
  'soft_retro',
  'vivid_bloom',
];

describe('v2.1.0 graphics settings defaults and presets', () => {
  it('exposes the frozen v2.1.0 default parameter set', () => {
    const expected: GraphicsSettings = {
      ...DEFAULT_GRAPHICS_SETTINGS,
      sunWarmth: 0.72,
      shadowCoolness: 0.78,
      keyLightIntensity: 1.08,
      ambientShadowFloor: 0.15,
      aoEnabled: true,
      aoStrength: 1.05,
      bloomEnabled: true,
      bloomIntensity: 0.78,
      bloomThreshold: 0.62,
      acesEnabled: true,
      acesExposure: 1.05,
      acesContrast: 1.08,
      acesSaturation: 1.08,
      fogEnabled: true,
      fogDensity: 0.72,
      fogHeight: 0.42,
    };

    expect(DEFAULT_GRAPHICS_SETTINGS).toEqual(expected);
    expect(Object.isFrozen(DEFAULT_GRAPHICS_SETTINGS)).toBe(true);
  });

  it('registers all four presets with Chinese labels', () => {
    expect(Object.keys(GRAPHICS_PRESETS).sort()).toEqual(
      [...PRESET_IDS].sort(),
    );

    expect(PRESET_IDS.map((presetId) => GRAPHICS_PRESETS[presetId].label)).toEqual(
      ['泰拉暖阳', '电影冷暖', '柔和复古', '绚丽泛光'],
    );

    for (const presetId of PRESET_IDS) {
      expect(GRAPHICS_PRESETS[presetId].label).toMatch(/[\u4e00-\u9fff]/u);
      expect(Object.isFrozen(GRAPHICS_PRESETS[presetId].values)).toBe(true);
    }
  });

  it('gives every preset a distinct parameter profile', () => {
    const signatures = new Set<string>(
      PRESET_IDS.map((presetId) =>
        JSON.stringify(GRAPHICS_PRESETS[presetId].values),
      ),
    );

    expect(signatures.size).toBe(PRESET_IDS.length);
    expect(GRAPHICS_PRESETS.terraria_classic.values).toBe(
      DEFAULT_GRAPHICS_SETTINGS,
    );
  });
});

describe('v2.1.0 graphics settings clamping', () => {
  it('clamps the requested out-of-range key fields', () => {
    const clamped = clampGraphicsSettings({
      sunWarmth: 5,
      aoStrength: -2,
      fogHeight: 9,
      keyLightIntensity: 0,
    });

    expect(clamped.sunWarmth).toBe(1);
    expect(clamped.aoStrength).toBe(0);
    expect(clamped.fogHeight).toBe(0.75);
    expect(clamped.keyLightIntensity).toBe(0.6);
    expect(clamped.shadowCoolness).toBe(DEFAULT_GRAPHICS_SETTINGS.shadowCoolness);
  });

  it('clamps every other numeric boundary to its documented range', () => {
    const clamped = clampGraphicsSettings({
      shadowCoolness: -4,
      ambientShadowFloor: -1,
      bloomIntensity: 9,
      bloomThreshold: 0,
      acesExposure: 9,
      acesContrast: 0,
      acesSaturation: 9,
      fogDensity: 99,
    });

    expect(clamped.shadowCoolness).toBe(0);
    expect(clamped.ambientShadowFloor).toBe(0.06);
    expect(clamped.bloomIntensity).toBe(1.6);
    expect(clamped.bloomThreshold).toBe(0.3);
    expect(clamped.acesExposure).toBe(1.4);
    expect(clamped.acesContrast).toBe(0.8);
    expect(clamped.acesSaturation).toBe(1.35);
    expect(clamped.fogDensity).toBe(1.5);
  });

  it('falls back to defaults for NaN and infinite numeric values', () => {
    const clamped = clampGraphicsSettings({
      sunWarmth: Number.NaN,
      shadowCoolness: Number.POSITIVE_INFINITY,
      keyLightIntensity: Number.NEGATIVE_INFINITY,
      aoStrength: Number.NaN,
      fogHeight: Number.POSITIVE_INFINITY,
    });

    expect(clamped.sunWarmth).toBe(DEFAULT_GRAPHICS_SETTINGS.sunWarmth);
    expect(clamped.shadowCoolness).toBe(
      DEFAULT_GRAPHICS_SETTINGS.shadowCoolness,
    );
    expect(clamped.keyLightIntensity).toBe(
      DEFAULT_GRAPHICS_SETTINGS.keyLightIntensity,
    );
    expect(clamped.aoStrength).toBe(DEFAULT_GRAPHICS_SETTINGS.aoStrength);
    expect(clamped.fogHeight).toBe(DEFAULT_GRAPHICS_SETTINGS.fogHeight);
  });

  it('preserves boolean toggles while defaulting invalid numeric fields', () => {
    const clamped = clampGraphicsSettings({
      aoEnabled: false,
      bloomEnabled: false,
      acesEnabled: false,
      fogEnabled: false,
      sunWarmth: Number.NaN,
    });

    expect(clamped.aoEnabled).toBe(false);
    expect(clamped.bloomEnabled).toBe(false);
    expect(clamped.acesEnabled).toBe(false);
    expect(clamped.fogEnabled).toBe(false);
    expect(clamped.sunWarmth).toBe(DEFAULT_GRAPHICS_SETTINGS.sunWarmth);
  });
});

describe('v2.1.0 graphics settings store updates', () => {
  it('merges partial patches without disturbing untouched fields', () => {
    const before = getGraphicsSettings();
    const merged = updateGraphicsSettings({
      sunWarmth: 0.4,
      aoStrength: 0.85,
      acesExposure: 1.2,
    });

    expect(merged).not.toBe(before);
    expect(merged.sunWarmth).toBe(0.4);
    expect(merged.aoStrength).toBe(0.85);
    expect(merged.acesExposure).toBe(1.2);
    expect(merged.shadowCoolness).toBe(
      DEFAULT_GRAPHICS_SETTINGS.shadowCoolness,
    );
    expect(getGraphicsSettings()).toBe(merged);
  });

  it('reports aoChanged for both aoEnabled and aoStrength edits', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ aoEnabled: false });
    updateGraphicsSettings({ aoStrength: 1.3 });
    unsubscribe();

    expect(seen).toEqual([true, true]);
  });

  it('reports aoChanged=false for fogDensity and bloomIntensity edits', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ fogDensity: 0.5 });
    updateGraphicsSettings({ bloomIntensity: 0.95 });
    unsubscribe();

    expect(seen).toEqual([false, false]);
  });

  it('stops notifying a listener after it unsubscribes', () => {
    let calls = 0;
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, _aoChanged: boolean): void => {
        calls += 1;
      },
    );

    unsubscribe();
    updateGraphicsSettings({ fogDensity: 0.4 });

    expect(calls).toBe(0);
  });
});

describe('v2.1.0 preset application and reset', () => {
  it('applies each preset with exact values', () => {
    for (const presetId of PRESET_IDS) {
      const applied = applyGraphicsPreset(presetId);

      expect(applied).toEqual(GRAPHICS_PRESETS[presetId].values);
      expect(getGraphicsSettings()).toEqual(GRAPHICS_PRESETS[presetId].values);
    }
  });

  it('resets fully modified settings back to the defaults', () => {
    updateGraphicsSettings({
      sunWarmth: 0,
      aoEnabled: false,
      fogDensity: 1.4,
      acesSaturation: 0.8,
    });

    const reset = resetGraphicsSettings();

    expect(reset).toEqual(DEFAULT_GRAPHICS_SETTINGS);
    expect(getGraphicsSettings()).toEqual(DEFAULT_GRAPHICS_SETTINGS);
  });
});

describe('v2.1.0 ACES filmic channel', () => {
  it('maps non-positive radiance to exactly zero', () => {
    const nonPositive: readonly number[] = [-2, -0.001, 0];

    for (const value of nonPositive) {
      expect(acesFilmicChannel(value)).toBe(0);
    }
  });

  it('is strictly monotonic across the usable range', () => {
    const inputs: readonly number[] = [0, 0.2, 0.5, 1.0, 2.0];

    for (let index = 1; index < inputs.length; index += 1) {
      expect(acesFilmicChannel(inputs[index])).toBeGreaterThan(
        acesFilmicChannel(inputs[index - 1]),
      );
    }
  });

  it('maps linear white 1.0 to the Narkowicz white point', () => {
    expect(acesFilmicChannel(1.0)).toBeCloseTo(0.8038, 4);
    expect(acesFilmicChannel(1.0)).toBeLessThan(1);
  });

  it('compresses HDR radiance below 1 while still rising', () => {
    const hdr = acesFilmicChannel(5.0);

    expect(hdr).toBeLessThan(1);
    expect(hdr).toBeGreaterThan(0.9);
    expect(hdr).toBeGreaterThan(acesFilmicChannel(2.0));
  });
});

describe('v2.1.0 ACES RGB color grade', () => {
  it('brightens midtones when exposure increases', () => {
    const dim = applyAcesColorGradeRgb(0.32, 0.28, 0.22, 0.7, 1, 1);
    const bright = applyAcesColorGradeRgb(0.32, 0.28, 0.22, 1.25, 1, 1);

    expect(bright.r).toBeGreaterThan(dim.r);
    expect(bright.g).toBeGreaterThan(dim.g);
    expect(bright.b).toBeGreaterThan(dim.b);
  });

  it('produces exact monochrome at saturation=0', () => {
    const graded = applyAcesColorGradeRgb(0.8, 0.4, 0.2, 1.05, 1.08, 0);

    expect(graded.r).toBe(graded.g);
    expect(graded.g).toBe(graded.b);
  });

  it('amplifies warm chroma spread as saturation increases', () => {
    const subdued = applyAcesColorGradeRgb(0.75, 0.45, 0.25, 1, 1.05, 0.7);
    const vivid = applyAcesColorGradeRgb(0.75, 0.45, 0.25, 1, 1.05, 1.4);

    expect(subdued.r - subdued.b).toBeGreaterThan(0);
    expect(vivid.r - vivid.b).toBeGreaterThan(subdued.r - subdued.b);
  });

  it('keeps every channel finite and inside [0, 1] for extreme input', () => {
    const dark = applyAcesColorGradeRgb(-2, -0.5, 0, 0.7, 1.35, 1.35);
    const hot = applyAcesColorGradeRgb(3, 2, 1.5, 1.4, 1.35, 1.35);

    expectChannelsInUnitRange([dark.r, dark.g, dark.b]);
    expectChannelsInUnitRange([hot.r, hot.g, hot.b]);
  });
});

describe('v2.1.0 tunable cavern ambient shadows', () => {
  it('raises shadow luminance as ambientShadowFloor increases', () => {
    const cavern = makeWeights();
    const low = computeAmbientShadowRgb(
      cavern,
      0,
      0,
      false,
      makeSettings({ ambientShadowFloor: 0.06 }),
    );
    const high = computeAmbientShadowRgb(
      cavern,
      0,
      0,
      false,
      makeSettings({ ambientShadowFloor: 0.34 }),
    );

    expect(shadowLuminance(high)).toBeGreaterThan(shadowLuminance(low));
    expectChannelsInUnitRange([high.r, high.g, high.b]);
  });

  it('raises the blue-to-red ratio as shadowCoolness increases', () => {
    const cavern = makeWeights();
    const warm = computeAmbientShadowRgb(
      cavern,
      0,
      0,
      false,
      makeSettings({ shadowCoolness: 0.1 }),
    );
    const cool = computeAmbientShadowRgb(
      cavern,
      0,
      0,
      false,
      makeSettings({ shadowCoolness: 0.95 }),
    );

    expect(warm.b / warm.r).toBeGreaterThan(0);
    expect(cool.b / cool.r).toBeGreaterThan(warm.b / warm.r);
  });
});

describe('v2.1.0 package version', () => {
  it('reports a version at or above 2.1.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.[1-9]\d*\.\d+$/);
  });
});
