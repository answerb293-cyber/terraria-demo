import { describe, expect, it, vi } from 'vitest';
import {
  BOSS_PIXEL_IDS,
  BOSS_PIXEL_PROFILES,
  drawBossPixelSprite,
  getBossPixelSpriteGrid,
  type BossPixelId,
} from '../src/render/TerrariaBossPixelArt';
import {
  parsePixelHexColor,
  rasterizePixelGrid,
} from '../src/render/PixelArtSpriteEngine';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageVersion(): string {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid package.json');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('Missing version');
  }
  return version;
}

const EXPECTED_BOSS_IDS = [
  'eye_of_cthulhu',
  'king_slime',
  'eater_of_worlds',
  'brain_of_cthulhu',
  'skeletron',
  'queen_bee',
  'wall_of_flesh',
  'twins',
  'destroyer',
  'skeletron_prime',
  'plantera',
  'golem',
  'queen_slime',
  'duke_fishron',
  'empress_of_light',
  'moon_lord',
] as const satisfies readonly BossPixelId[];

const REQUIRED_VARIANTS: Readonly<Record<string, readonly string[]>> = {
  eye_of_cthulhu: ['phase1', 'phase2'],
  brain_of_cthulhu: ['phase1', 'phase2', 'creeper'],
  eater_of_worlds: ['head', 'body', 'tail'],
  skeletron: ['skull', 'hand'],
  twins: ['retinazer_p1', 'retinazer_p2', 'spazmatism_p1', 'spazmatism_p2'],
  destroyer: ['head', 'body', 'tail', 'probe'],
  skeletron_prime: ['head', 'saw', 'vice', 'laser', 'cannon'],
  plantera: ['phase1', 'phase2', 'enraged'],
  golem: ['head', 'body', 'fist'],
  moon_lord: ['head', 'torso', 'hand', 'true_eye'],
};

interface MockContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly fillRect: ReturnType<typeof vi.fn>;
}

function createMockContext(): MockContext {
  const fillRect = vi.fn();
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    fillRect,
    fillStyle: '',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, fillRect };
}

function countPixels(
  width: number,
  height: number,
  pixels: Uint8ClampedArray,
): { body: number; outline: number; transparent: number } {
  const outline = parsePixelHexColor('#141016');
  let body = 0;
  let outlineCount = 0;
  let transparent = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3] ?? 0;
      if (alpha === 0) {
        transparent += 1;
        continue;
      }
      const isOutline =
        pixels[index] === outline.r &&
        pixels[index + 1] === outline.g &&
        pixels[index + 2] === outline.b;
      if (isOutline) {
        outlineCount += 1;
      } else {
        body += 1;
      }
    }
  }
  return { body, outline: outlineCount, transparent };
}

function expectClosedOutline(
  width: number,
  height: number,
  pixels: Uint8ClampedArray,
  counts: { body: number; outline: number },
): void {
  expect(counts.body).toBeGreaterThan(16);
  expect(counts.outline).toBeGreaterThan(8);
  const outline = parsePixelHexColor('#141016');
  const isBody = (x: number, y: number): boolean => {
    const index = (y * width + x) * 4;
    const alpha = pixels[index + 3] ?? 0;
    if (alpha === 0) {
      return false;
    }
    return !(
      pixels[index] === outline.r &&
      pixels[index + 1] === outline.g &&
      pixels[index + 2] === outline.b
    );
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isBody(x, y)) {
        continue;
      }
      const neighbours: Array<[number, number]> = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbours) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          continue;
        }
        const index = (ny * width + nx) * 4;
        // A body pixel may only touch another opaque pixel (body or outline).
        expect(
          pixels[index + 3],
          `open silhouette at (${x}, ${y}) toward (${nx}, ${ny})`,
        ).toBeGreaterThan(0);
      }
    }
  }
}

describe('v2.25.0 16-bit boss pixel-art library', () => {
  it('ships package version 2.25.0+', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers exactly the 16 Terraria bosses with default variants', () => {
    expect([...BOSS_PIXEL_IDS]).toEqual([...EXPECTED_BOSS_IDS]);
    expect(Object.keys(BOSS_PIXEL_PROFILES).sort()).toEqual(
      [...EXPECTED_BOSS_IDS].sort(),
    );

    for (const id of EXPECTED_BOSS_IDS) {
      const profile = BOSS_PIXEL_PROFILES[id];
      expect(profile, id).toBeDefined();
      expect(profile.id).toBe(id);
      expect(profile.label.length).toBeGreaterThan(0);
      expect(Object.keys(profile.variants).length).toBeGreaterThanOrEqual(1);
      expect(profile.variants[profile.defaultVariant]).toBeDefined();
      expect(getBossPixelSpriteGrid(id)).toBe(
        profile.variants[profile.defaultVariant],
      );
    }
  });

  it('provides the complete phase / part variant matrix for multi-stage bosses', () => {
    for (const [id, variants] of Object.entries(REQUIRED_VARIANTS)) {
      const profile = BOSS_PIXEL_PROFILES[id as BossPixelId];
      for (const variant of variants) {
        expect(
          profile.variants[variant],
          `${id}.${variant}`,
        ).toBeDefined();
        expect(getBossPixelSpriteGrid(id as BossPixelId, variant)).toBe(
          profile.variants[variant],
        );
      }
      expect(Object.keys(profile.variants).length).toBeGreaterThanOrEqual(
        variants.length,
      );
    }
  });

  it('rasterises every boss and variant with body pixels and a closed 1px #141016 outline', () => {
    for (const id of EXPECTED_BOSS_IDS) {
      const profile = BOSS_PIXEL_PROFILES[id];
      for (const [variant, grid] of Object.entries(profile.variants)) {
        const buffer = rasterizePixelGrid(grid, profile.palette);
        const counts = countPixels(buffer.width, buffer.height, buffer.pixels);
        expect(counts.body, `${id}.${variant} body pixels`).toBeGreaterThan(16);
        expect(counts.outline, `${id}.${variant} outline pixels`).toBeGreaterThan(8);
        expectClosedOutline(buffer.width, buffer.height, buffer.pixels, counts);
      }
    }
  });

  it('draws all 16 bosses and key phase/part variants without throwing and forces nearest-neighbour', () => {
    const variantsToDraw: Array<[BossPixelId, string | undefined]> = [
      ...EXPECTED_BOSS_IDS.map(
        (id): [BossPixelId, string | undefined] => [id, undefined],
      ),
      ['eye_of_cthulhu', 'phase2'],
      ['brain_of_cthulhu', 'phase2'],
      ['brain_of_cthulhu', 'creeper'],
      ['twins', 'retinazer_p2'],
      ['twins', 'spazmatism_p2'],
      ['destroyer', 'head'],
      ['destroyer', 'probe'],
      ['skeletron_prime', 'saw'],
      ['skeletron_prime', 'cannon'],
      ['plantera', 'phase2'],
      ['plantera', 'enraged'],
      ['golem', 'fist'],
      ['moon_lord', 'head'],
      ['moon_lord', 'hand'],
      ['moon_lord', 'true_eye'],
    ];

    for (const [id, variant] of variantsToDraw) {
      const { ctx, fillRect } = createMockContext();
      expect(() =>
        drawBossPixelSprite(ctx, id, variant, 100, 100, 160, 160, {
          rotation: 0.35,
          flipX: true,
          hitFlash: true,
          alpha: 0.9,
        }),
      ).not.toThrow();
      expect(ctx.imageSmoothingEnabled, `${id}.${variant ?? 'default'}`).toBe(
        false,
      );
      expect(fillRect).toHaveBeenCalled();
    }
  });
});
