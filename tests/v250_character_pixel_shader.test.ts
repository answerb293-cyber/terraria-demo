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
  computeCharacterAmbientTint,
  computeCoolOutlineColor,
  processCharacterPixelBuffer,
  quantizePixelColor16Bit,
  type CharacterAmbientTint,
  type CharacterPixelShaderSettingsView,
  type RgbByte,
} from '../src/render/CharacterPixelShader';
import { TileType } from '../src/types';
import type { GameState, PlayerState, WorldData } from '../src/types';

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

const WORLD_COLUMNS = 48;
const WORLD_ROWS = 48;
const SURFACE_ROW = 10;

interface RgbaPixel {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function readPixel(
  buffer: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
): RgbaPixel {
  const index = (y * width + x) * 4;
  return {
    r: buffer[index] ?? 0,
    g: buffer[index + 1] ?? 0,
    b: buffer[index + 2] ?? 0,
    a: buffer[index + 3] ?? 0,
  };
}

function makeSource(
  width: number,
  height: number,
  pixels: readonly RgbaPixel[],
): Uint8ClampedArray {
  const buffer = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 1) {
    const pixel = pixels[i];
    if (!pixel) {
      continue;
    }
    buffer[i * 4] = pixel.r;
    buffer[i * 4 + 1] = pixel.g;
    buffer[i * 4 + 2] = pixel.b;
    buffer[i * 4 + 3] = pixel.a;
  }
  return buffer;
}

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_COLUMNS).fill(SURFACE_ROW);
  return {
    width: WORLD_COLUMNS,
    height: WORLD_ROWS,
    seed: 2500,
    tiles: new Uint8Array(WORLD_COLUMNS * WORLD_ROWS),
    light: new Float32Array(WORLD_COLUMNS * WORLD_ROWS).fill(1),
    surfaceHeights,
  };
}

function makePlayer(tileX: number, tileY: number): PlayerState {
  return {
    x: tileX * TILE_SIZE,
    y: tileY * TILE_SIZE,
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
    spawnX: tileX * TILE_SIZE,
    spawnY: tileY * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: [],
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.2,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

/**
 * Camera-less state so `computeParallaxWeights` falls back to the player
 * centre. A zero-sized camera is supported by the parallax module.
 */
function makeState(dayTime: number, tileX: number, tileY: number): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(tileX, tileY),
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
    time: { dayTime, dayCount: 2, ambientLight: 0.9 },
    camera: { x: 0, y: 0, width: 0, height: 0, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.5.0 character pixel shader graphics settings', () => {
  it('exposes the four v2.5.0 character shader defaults', () => {
    expect(DEFAULT_GRAPHICS_SETTINGS.pixelCharacterShaderEnabled).toBe(true);
    expect(DEFAULT_GRAPHICS_SETTINGS.characterColorBands).toBe(4);
    expect(DEFAULT_GRAPHICS_SETTINGS.characterOutlineEnabled).toBe(true);
    expect(DEFAULT_GRAPHICS_SETTINGS.characterAmbientTintStrength).toBe(0.78);
    expect(Object.isFrozen(DEFAULT_GRAPHICS_SETTINGS)).toBe(true);
  });

  it('clamps and rounds characterColorBands to the integer range [2, 8]', () => {
    expect(clampGraphicsSettings({ characterColorBands: 1 }).characterColorBands).toBe(2);
    expect(clampGraphicsSettings({ characterColorBands: 12 }).characterColorBands).toBe(8);
    expect(clampGraphicsSettings({ characterColorBands: 4.6 }).characterColorBands).toBe(5);
    expect(clampGraphicsSettings({ characterColorBands: 2 }).characterColorBands).toBe(2);
    expect(clampGraphicsSettings({ characterColorBands: 8 }).characterColorBands).toBe(8);
  });

  it('clamps characterAmbientTintStrength to [0, 1.5] and falls back on non-finite input', () => {
    expect(
      clampGraphicsSettings({ characterAmbientTintStrength: 99 }).characterAmbientTintStrength,
    ).toBe(1.5);
    expect(
      clampGraphicsSettings({ characterAmbientTintStrength: -3 }).characterAmbientTintStrength,
    ).toBe(0);
    expect(
      clampGraphicsSettings({ characterAmbientTintStrength: Number.NaN })
        .characterAmbientTintStrength,
    ).toBe(DEFAULT_GRAPHICS_SETTINGS.characterAmbientTintStrength);
    expect(
      clampGraphicsSettings({ characterAmbientTintStrength: Number.POSITIVE_INFINITY })
        .characterAmbientTintStrength,
    ).toBe(DEFAULT_GRAPHICS_SETTINGS.characterAmbientTintStrength);
    expect(
      clampGraphicsSettings({ characterColorBands: Number.NaN }).characterColorBands,
    ).toBe(DEFAULT_GRAPHICS_SETTINGS.characterColorBands);
    expect(
      clampGraphicsSettings({ characterColorBands: Number.NEGATIVE_INFINITY })
        .characterColorBands,
    ).toBe(DEFAULT_GRAPHICS_SETTINGS.characterColorBands);
  });

  it('preserves both character shader boolean toggles', () => {
    const disabled = clampGraphicsSettings({
      pixelCharacterShaderEnabled: false,
      characterOutlineEnabled: false,
      characterColorBands: Number.NaN,
    });
    const enabled = clampGraphicsSettings({
      pixelCharacterShaderEnabled: true,
      characterOutlineEnabled: true,
    });

    expect(disabled.pixelCharacterShaderEnabled).toBe(false);
    expect(disabled.characterOutlineEnabled).toBe(false);
    expect(enabled.pixelCharacterShaderEnabled).toBe(true);
    expect(enabled.characterOutlineEnabled).toBe(true);
    expect(disabled.characterColorBands).toBe(DEFAULT_GRAPHICS_SETTINGS.characterColorBands);
  });

  it('gives all four presets a valid v2.5.0 character shader profile', () => {
    for (const presetId of PRESET_IDS) {
      const values: Readonly<GraphicsSettings> = GRAPHICS_PRESETS[presetId].values;
      expect(typeof values.pixelCharacterShaderEnabled).toBe('boolean');
      expect(typeof values.characterOutlineEnabled).toBe('boolean');
      expect(Number.isInteger(values.characterColorBands)).toBe(true);
      expect(values.characterColorBands).toBeGreaterThanOrEqual(2);
      expect(values.characterColorBands).toBeLessThanOrEqual(8);
      expect(Number.isFinite(values.characterAmbientTintStrength)).toBe(true);
      expect(values.characterAmbientTintStrength).toBeGreaterThanOrEqual(0);
      expect(values.characterAmbientTintStrength).toBeLessThanOrEqual(1.5);
    }
  });

  it('makes soft_retro softer than cinematic_contrast on bands and tint strength', () => {
    expect(GRAPHICS_PRESETS.soft_retro.values.characterColorBands).toBe(5);
    expect(GRAPHICS_PRESETS.soft_retro.values.characterAmbientTintStrength).toBeLessThan(
      GRAPHICS_PRESETS.cinematic_contrast.values.characterAmbientTintStrength,
    );
  });

  it('does not request a static terrain re-bake for character shader edits', () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeGraphicsSettings(
      (_settings: Readonly<GraphicsSettings>, aoChanged: boolean): void => {
        seen.push(aoChanged);
      },
    );

    updateGraphicsSettings({ characterColorBands: 6 });
    updateGraphicsSettings({ characterAmbientTintStrength: 1.1 });
    updateGraphicsSettings({ pixelCharacterShaderEnabled: false });
    updateGraphicsSettings({ characterOutlineEnabled: false });
    unsubscribe();

    expect(seen).toEqual([false, false, false, false]);
  });
});

describe('v2.5.0 16-bit color band quantization', () => {
  it('collapses a smooth gray ramp into at most four discrete luminance levels', () => {
    const levels = new Set<number>();
    for (let value = 1; value <= 255; value += 1) {
      const quantized = quantizePixelColor16Bit(value, value, value, 4);
      levels.add((quantized.r << 16) | (quantized.g << 8) | quantized.b);
    }

    // The preserved pure-black floor at 0 is covered separately below.
    expect(levels.size).toBeLessThanOrEqual(4);
    expect(levels.size).toBeGreaterThan(1);
    expect(quantizePixelColor16Bit(0, 0, 0, 4)).toEqual({ r: 0, g: 0, b: 0 });
    expect(quantizePixelColor16Bit(255, 255, 255, 4)).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('cools shadow bands and warms highlight bands while keeping byte channels', () => {
    const shadow: RgbByte = quantizePixelColor16Bit(64, 64, 64, 4);
    const highlight: RgbByte = quantizePixelColor16Bit(224, 224, 224, 4);

    expect(shadow.b).toBeGreaterThanOrEqual(shadow.r);
    expect(highlight.r).toBeGreaterThanOrEqual(highlight.b);

    for (const color of [shadow, highlight]) {
      for (const channel of [color.r, color.g, color.b]) {
        expect(Number.isInteger(channel)).toBe(true);
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(255);
      }
    }
  });

  it('clamps invalid band counts safely without producing NaN', () => {
    const twoBands = quantizePixelColor16Bit(120, 120, 120, 1);
    const eightBands = quantizePixelColor16Bit(120, 120, 120, 99);

    expect(twoBands).toEqual(quantizePixelColor16Bit(120, 120, 120, 2));
    expect(eightBands).toEqual(quantizePixelColor16Bit(120, 120, 120, 8));

    for (const color of [twoBands, eightBands]) {
      expect(Number.isFinite(color.r)).toBe(true);
      expect(Number.isFinite(color.g)).toBe(true);
      expect(Number.isFinite(color.b)).toBe(true);
      expect(Number.isInteger(color.r)).toBe(true);
      expect(Number.isInteger(color.g)).toBe(true);
      expect(Number.isInteger(color.b)).toBe(true);
    }
  });
});

describe('v2.5.0 cool-tinted dark outer outline', () => {
  it('never returns pure black for any edge input, including (0, 0, 0)', () => {
    const edges: readonly RgbByte[] = [
      { r: 0, g: 0, b: 0 },
      { r: 255, g: 255, b: 255 },
      { r: 240, g: 200, b: 150 },
      { r: 255, g: 40, b: 40 },
      { r: 20, g: 40, b: 255 },
    ];

    for (const edge of edges) {
      const outline = computeCoolOutlineColor(edge.r, edge.g, edge.b);
      expect(outline.r).toBeGreaterThan(0);
      expect(outline.g).toBeGreaterThan(0);
      expect(outline.b).toBeGreaterThan(0);
      expect(outline.b).toBeGreaterThan(outline.r);
      expect(outline.b).toBeGreaterThan(outline.g);
    }
  });

  it('stays significantly darker than a bright warm edge pixel', () => {
    const outline = computeCoolOutlineColor(240, 200, 150);

    expect(outline.b).toBeGreaterThan(outline.r);
    expect(outline.b).toBeGreaterThan(outline.g);
    expect(outline.r).toBeLessThan(240);
    expect(outline.g).toBeLessThan(200);
    expect(outline.b).toBeLessThan(150);
    expect(outline.r + outline.g + outline.b).toBeLessThan((240 + 200 + 150) * 0.5);
  });

  it('preserves relative edge-color influence between warm red and pure blue', () => {
    const warmRed = computeCoolOutlineColor(255, 40, 40);
    const pureBlue = computeCoolOutlineColor(20, 40, 255);

    expect(warmRed.r).toBeGreaterThan(pureBlue.r);
    expect(warmRed.b).toBeGreaterThan(warmRed.r);
    expect(pureBlue.b).toBeGreaterThan(pureBlue.r);
  });
});

describe('v2.5.0 pure character pixel buffer pass', () => {
  it('outputs exact padded dimensions for square and non-square sources', () => {
    const square = processCharacterPixelBuffer(
      makeSource(3, 3, []),
      3,
      3,
      4,
      true,
    );
    const rectangle = processCharacterPixelBuffer(
      makeSource(2, 4, []),
      2,
      4,
      4,
      true,
    );

    expect(square.length).toBe((3 + 2) * (3 + 2) * 4);
    expect(rectangle.length).toBe((2 + 2) * (4 + 2) * 4);
  });

  it('applies a hard alpha cutoff and solidifies surviving pixels', () => {
    const source = makeSource(2, 1, [
      { r: 25, g: 80, b: 140, a: 127 },
      { r: 25, g: 80, b: 140, a: 128 },
    ]);
    const output = processCharacterPixelBuffer(source, 2, 1, 4, false);

    const belowCutoff = readPixel(output, 4, 1, 1);
    const atCutoff = readPixel(output, 4, 2, 1);

    expect(belowCutoff).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(atCutoff.a).toBe(255);
  });

  it('draws a 4-connected 1px cool-dark outline without chaining diagonals', () => {
    const source = makeSource(3, 3, [
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 220, g: 180, b: 140, a: 255 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
    ]);
    const output = processCharacterPixelBuffer(source, 3, 3, 4, true);

    expect(readPixel(output, 5, 2, 2).a).toBe(255);
    const cardinalNeighbours: readonly RgbaPixel[] = [
      readPixel(output, 5, 2, 1),
      readPixel(output, 5, 1, 2),
      readPixel(output, 5, 3, 2),
      readPixel(output, 5, 2, 3),
    ];
    for (const neighbour of cardinalNeighbours) {
      expect(neighbour.a).toBe(255);
      expect(neighbour.b).toBeGreaterThan(neighbour.r);
      expect(neighbour.b).toBeGreaterThan(neighbour.g);
      expect(neighbour.r > 0 && neighbour.g > 0 && neighbour.b > 0).toBe(true);
    }

    const diagonalCorners: readonly RgbaPixel[] = [
      readPixel(output, 5, 1, 1),
      readPixel(output, 5, 3, 1),
      readPixel(output, 5, 1, 3),
      readPixel(output, 5, 3, 3),
    ];
    for (const corner of diagonalCorners) {
      expect(corner.a).toBe(0);
    }
  });

  it('generates no outline pixels when outlineEnabled is false', () => {
    const source = makeSource(3, 3, [
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 220, g: 180, b: 140, a: 255 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 0, g: 0, b: 0, a: 0 },
    ]);
    const output = processCharacterPixelBuffer(source, 3, 3, 4, false);

    expect(readPixel(output, 5, 2, 2).a).toBe(255);
    for (const [x, y] of [
      [2, 1],
      [1, 2],
      [3, 2],
      [2, 3],
    ] as const) {
      expect(readPixel(output, 5, x, y).a).toBe(0);
    }
  });
});

describe('v2.5.0 soft environmental character tint', () => {
  it('returns alpha 0 when the tint strength is negligible', () => {
    const state = makeState(0.35, 10, SURFACE_ROW);
    const weak: CharacterPixelShaderSettingsView = {
      characterAmbientTintStrength: 0.01,
    };
    const zero: CharacterPixelShaderSettingsView = {
      characterAmbientTintStrength: 0,
    };

    expect(computeCharacterAmbientTint(state, 168, 174, [], weak).alpha).toBe(0);
    expect(computeCharacterAmbientTint(state, 168, 174, [], zero).alpha).toBe(0);
  });

  it('gives daytime surfaces a warm golden tint and night caverns a cool indigo tint', () => {
    const dayState = makeState(0.35, 10, SURFACE_ROW);
    const nightState = makeState(0.7, 10, 34);
    const settings: CharacterPixelShaderSettingsView = {
      characterAmbientTintStrength: 0.78,
    };

    const day: CharacterAmbientTint = computeCharacterAmbientTint(
      dayState,
      168,
      SURFACE_ROW * TILE_SIZE + 14,
      [],
      settings,
    );
    const night: CharacterAmbientTint = computeCharacterAmbientTint(
      nightState,
      168,
      34 * TILE_SIZE + 14,
      [],
      settings,
    );

    expect(day.alpha).toBeGreaterThan(0);
    expect(day.r).toBeGreaterThan(day.b);
    expect(night.alpha).toBeGreaterThan(0);
    expect(night.b).toBeGreaterThan(night.r);
  });

  it('pulls a night character warm beside a Torch and stays within the alpha cap', () => {
    const state = makeState(0.7, 10, SURFACE_ROW);
    const emitters: readonly LightEmitterTile[] = [
      { tx: 11, ty: SURFACE_ROW, tile: TileType.Torch },
    ];
    const settings: CharacterPixelShaderSettingsView = {
      characterAmbientTintStrength: 0.78,
    };
    const centerX = 10 * TILE_SIZE + 6;
    const centerY = SURFACE_ROW * TILE_SIZE + 14;

    const nearTorch = computeCharacterAmbientTint(
      state,
      centerX,
      centerY,
      emitters,
      settings,
    );
    const farInDark = computeCharacterAmbientTint(
      state,
      centerX,
      centerY,
      [],
      settings,
    );

    expect(nearTorch.r).toBeGreaterThan(nearTorch.b);
    expect(farInDark.b).toBeGreaterThan(farInDark.r);
    for (const tint of [nearTorch, farInDark]) {
      expect(tint.alpha).toBeGreaterThanOrEqual(0);
      expect(tint.alpha).toBeLessThanOrEqual(0.44);
    }
  });
});

describe('v2.5.0 package version', () => {
  it('reports a version at or above 2.5.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[5-9]|\d{2,})\.\d+$/);
  });
});
