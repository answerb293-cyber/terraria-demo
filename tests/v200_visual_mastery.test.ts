import { describe, expect, it } from 'vitest';
import { TileType, type WorldData } from '../src/types';
import {
  computeAmbientShadowRgb,
  type RgbLightSample,
} from '../src/render/DynamicLighting';
import { computeContactAOMask } from '../src/render/UndergroundVisuals';
import {
  getFootstepDustSpec,
  type FootstepDustSpec,
} from '../src/render/AmbientEffects';
import type { ParallaxWeights } from '../src/render/parallax';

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

type ContactAOMask = ReturnType<typeof computeContactAOMask>;

function makeWorld(width: number, height: number): WorldData {
  return {
    width,
    height,
    seed: 2000,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width),
  };
}

function setSolid(world: WorldData, tx: number, ty: number): void {
  world.tiles[ty * world.width + tx] = TileType.Stone;
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  world.tiles[ty * world.width + tx] = tile;
}

function expectAllFlagsFalse(mask: ContactAOMask): void {
  expect(mask).toEqual({
    top: false,
    bottom: false,
    left: false,
    right: false,
    topLeft: false,
    topRight: false,
    bottomLeft: false,
    bottomRight: false,
  });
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

function expectUnitRange(sample: RgbLightSample): void {
  const channels: readonly number[] = [sample.r, sample.g, sample.b];
  for (const channel of channels) {
    expect(channel).toBeGreaterThanOrEqual(0);
    expect(channel).toBeLessThanOrEqual(1);
  }
}

function expectDust(tile: TileType, expected: FootstepDustSpec): void {
  expect(getFootstepDustSpec(tile)).toEqual(expected);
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

describe('v2.0.0 2.5D contact ambient occlusion', () => {
  it('keeps every flag false for an open air cavity surrounded by Air', () => {
    const world = makeWorld(16, 16);
    expectAllFlagsFalse(computeContactAOMask(world, 8, 8));
  });

  it('detects only the ceiling contact for a tile directly below a solid block', () => {
    const world = makeWorld(16, 16);
    setSolid(world, 8, 7);

    expect(computeContactAOMask(world, 8, 8)).toEqual({
      top: true,
      bottom: false,
      left: false,
      right: false,
      topLeft: false,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
  });

  it('flags a tile tucked into a top-left enclosed corner', () => {
    const world = makeWorld(16, 16);
    setSolid(world, 8, 7);
    setSolid(world, 7, 8);
    setSolid(world, 7, 7);

    expect(computeContactAOMask(world, 8, 8)).toEqual({
      top: true,
      bottom: false,
      left: true,
      right: false,
      topLeft: true,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
  });

  it('detects a diagonal-only corner without lighting up its cardinals', () => {
    const world = makeWorld(16, 16);
    setSolid(world, 7, 7);

    expect(computeContactAOMask(world, 8, 8)).toEqual({
      top: false,
      bottom: false,
      left: false,
      right: false,
      topLeft: true,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
  });

  it('ignores non-solid neighbours such as WaterTile, Torch and Cobweb', () => {
    const world = makeWorld(16, 16);
    setTile(world, 8, 7, TileType.WaterTile);
    setTile(world, 8, 9, TileType.Torch);
    setTile(world, 7, 8, TileType.Cobweb);
    setTile(world, 9, 8, TileType.WaterTile);
    setTile(world, 7, 7, TileType.Torch);
    setTile(world, 9, 7, TileType.Cobweb);
    setTile(world, 7, 9, TileType.Cobweb);
    setTile(world, 9, 9, TileType.Torch);

    expectAllFlagsFalse(computeContactAOMask(world, 8, 8));
  });
});

describe('v2.0.0 RGB colored ambient shadow solver', () => {
  it('gives a standard day cavern a cool slate-indigo tint', () => {
    const sample = computeAmbientShadowRgb(makeWeights(), 0, 0, false);

    expectUnitRange(sample);
    expect(sample.b).toBeGreaterThan(sample.g);
    expect(sample.g).toBeGreaterThan(sample.r);
    for (const channel of [sample.r, sample.g, sample.b]) {
      expect(channel).toBeGreaterThanOrEqual(0.08);
      expect(channel).toBeLessThanOrEqual(0.28);
    }
    expect(sample.r).toBeCloseTo(0.11, 10);
    expect(sample.g).toBeCloseTo(0.14, 10);
    expect(sample.b).toBeCloseTo(0.22, 10);
  });

  it('shifts slightly deeper at night than during the day', () => {
    const day = computeAmbientShadowRgb(makeWeights(), 0, 0, false);
    const night = computeAmbientShadowRgb(
      makeWeights({ nightFactor: 1 }),
      0,
      0,
      false,
    );

    expect(night.r).toBeLessThan(day.r);
    expect(night.g).toBeLessThan(day.g);
    expect(night.b).toBeLessThan(day.b);
    expect(night.r).toBeCloseTo(0.09, 10);
    expect(night.g).toBeCloseTo(0.12, 10);
    expect(night.b).toBeCloseTo(0.21, 10);
  });

  it('shifts strongly warm crimson in the underworld', () => {
    const sample = computeAmbientShadowRgb(makeWeights(), 1, 0, false);

    expectUnitRange(sample);
    expect(sample.r).toBeGreaterThan(sample.g);
    expect(sample.r).toBeGreaterThan(sample.b);
    expect(sample.r).toBeCloseTo(0.24, 10);
    expect(sample.g).toBeCloseTo(0.09, 10);
    expect(sample.b).toBeCloseTo(0.09, 10);
  });

  it('shifts purple in the corruption with red and blue over green', () => {
    const sample = computeAmbientShadowRgb(
      makeWeights({ corruptionWeight: 1 }),
      0,
      0,
      false,
    );

    expectUnitRange(sample);
    expect(sample.r).toBeGreaterThan(sample.g);
    expect(sample.b).toBeGreaterThan(sample.g);
    expect(sample.b).toBeGreaterThan(sample.r);
    expect(sample.r).toBeCloseTo(0.16, 10);
    expect(sample.g).toBeCloseTo(0.1, 10);
    expect(sample.b).toBeCloseTo(0.24, 10);
  });

  it('shifts deep electric navy in the glowing mushroom zone', () => {
    const sample = computeAmbientShadowRgb(makeWeights(), 0, 0, true);

    expectUnitRange(sample);
    expect(sample.b).toBeGreaterThan(sample.g);
    expect(sample.b).toBeGreaterThan(sample.r);
    expect(sample.b - sample.g).toBeGreaterThan(0.1);
    expect(sample.b - sample.r).toBeGreaterThan(0.15);
    expect(sample.r).toBeCloseTo(0.09, 10);
    expect(sample.g).toBeCloseTo(0.16, 10);
    expect(sample.b).toBeCloseTo(0.3, 10);
  });

  it('washes the shadows crimson during a blood moon', () => {
    const sample = computeAmbientShadowRgb(makeWeights(), 0, 1, false);

    expectUnitRange(sample);
    expect(sample.r).toBeGreaterThan(sample.g);
    expect(sample.r).toBeGreaterThan(sample.b);
    expect(sample.r).toBeCloseTo(0.24, 10);
    expect(sample.g).toBeCloseTo(0.08, 10);
    expect(sample.b).toBeCloseTo(0.11, 10);
  });
});

describe('v2.0.0 material-aware footstep dust', () => {
  it('returns the Grass palette', () => {
    expectDust(TileType.Grass, {
      primary: '#4ade80',
      secondary: '#8b5a2b',
    });
  });

  it('returns the Dirt and Stone palettes', () => {
    expectDust(TileType.Dirt, {
      primary: '#8b5a2b',
      secondary: '#5c3a1e',
    });
    expectDust(TileType.Stone, {
      primary: '#94a3b8',
      secondary: '#64748b',
    });
  });

  it('returns the SnowBlock palette', () => {
    expectDust(TileType.SnowBlock, {
      primary: '#f0f9ff',
      secondary: '#7dd3fc',
    });
  });

  it('returns the SandBlock palette', () => {
    expectDust(TileType.SandBlock, {
      primary: '#fde68a',
      secondary: '#d97706',
    });
  });

  it('returns the JungleGrass palette', () => {
    expectDust(TileType.JungleGrass, {
      primary: '#22c55e',
      secondary: '#78350f',
    });
  });

  it('returns the CorruptGrass palette', () => {
    expectDust(TileType.CorruptGrass, {
      primary: '#a855f7',
      secondary: '#4c1d95',
    });
  });

  it('returns the GlowingMushroomGrass palette', () => {
    expectDust(TileType.GlowingMushroomGrass, {
      primary: '#38bdf8',
      secondary: '#1d4ed8',
    });
  });

  it('returns the Ash palette', () => {
    expectDust(TileType.Ash, {
      primary: '#fb923c',
      secondary: '#44403c',
    });
  });

  it('returns the Wood palette', () => {
    expectDust(TileType.Wood, {
      primary: '#b47840',
      secondary: '#784820',
    });
  });

  it('returns the DungeonBrick and CloudBlock palettes', () => {
    expectDust(TileType.DungeonBrick, {
      primary: '#60a5fa',
      secondary: '#1e3a5f',
    });
    expectDust(TileType.CloudBlock, {
      primary: '#f8fafc',
      secondary: '#fde047',
    });
  });

  it('returns null for non-solid ground such as air, liquids and props', () => {
    const dustlessTiles: readonly TileType[] = [
      TileType.Air,
      TileType.WaterTile,
      TileType.LavaTile,
      TileType.Torch,
      TileType.Cobweb,
    ];

    for (const tile of dustlessTiles) {
      expect(getFootstepDustSpec(tile)).toBeNull();
    }
  });

  it('produces distinct primary palettes across grass, snow, sand, mushroom and corruption', () => {
    const tiles: readonly TileType[] = [
      TileType.Grass,
      TileType.SnowBlock,
      TileType.SandBlock,
      TileType.GlowingMushroomGrass,
      TileType.CorruptGrass,
    ];
    const primaries: string[] = [];

    for (const tile of tiles) {
      const spec = getFootstepDustSpec(tile);
      expect(spec).not.toBeNull();
      if (spec === null) {
        throw new Error(`Expected a footstep dust spec for tile ${tile}`);
      }
      primaries.push(spec.primary);
    }

    expect(new Set(primaries).size).toBe(tiles.length);
  });
});

describe('v2.0.0 package version', () => {
  it('reports a version at or above 2.0.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });
});
