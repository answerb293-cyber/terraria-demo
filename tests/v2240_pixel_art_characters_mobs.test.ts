import { describe, expect, it, vi } from 'vitest';
import type {
  EnemyEntity,
  ItemId,
  NpcEntity,
  NpcKind,
  PlayerState,
} from '../src/types';
import {
  applyAutoOutlineToBuffer,
  parsePixelHexColor,
  rasterizePixelGrid,
  type PixelCanvasBuffer,
  type PixelSpriteGrid,
} from '../src/render/PixelArtSpriteEngine';
import {
  ALL_NPC_PIXEL_KINDS,
  HUMANOID_SPRITE_HEIGHT,
  HUMANOID_SPRITE_WIDTH,
  HUMANOID_WALK_FRAME_COUNT,
  NPC_PIXEL_PROFILES,
  PLAYER_PIXEL_PROFILES,
  drawTerrariaPixelNpc,
  drawTerrariaPixelPlayer,
  resolvePlayerPixelProfile,
} from '../src/render/TerrariaHumanoidSprites';
import {
  MOB_PIXEL_SPRITES,
  drawTerrariaPixelMob,
} from '../src/render/TerrariaMobPixelSprites';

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
  const raw = packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid package.json');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('Missing package version');
  }
  return version;
}

function readPixel(
  buffer: PixelCanvasBuffer,
  x: number,
  y: number,
): { r: number; g: number; b: number; a: number } {
  const index = (y * buffer.width + x) * 4;
  return {
    r: buffer.pixels[index] ?? 0,
    g: buffer.pixels[index + 1] ?? 0,
    b: buffer.pixels[index + 2] ?? 0,
    a: buffer.pixels[index + 3] ?? 0,
  };
}

const ALL_16_NPC_KINDS: readonly NpcKind[] = [
  'guide',
  'merchant',
  'old_man',
  'nurse',
  'demolitionist',
  'dryad',
  'arms_dealer',
  'goblin_tinkerer',
  'wizard',
  'mechanic',
  'angler',
  'witch_doctor',
  'steampunker',
  'dye_trader',
  'clothier',
  'tavernkeep',
];

function makeNpc(kind: NpcKind, facing: 1 | -1 = 1): NpcEntity {
  return {
    id: 42,
    kind,
    name: kind,
    x: 120,
    y: 220,
    vx: 30,
    vy: 0,
    width: 12,
    height: 28,
    facing,
    onGround: true,
    homeX: 120,
    homeY: 220,
    aiTimer: 1.5,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

function makePlayer(
  armor: ItemId | null,
  vanity: ItemId | null = null,
): PlayerState {
  return {
    x: 100,
    y: 200,
    vx: 40,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 100,
    spawnY: 200,
    equippedArmor: armor,
    equippedVanityArmor: vanity,
    inventory: Array.from({ length: 36 }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 1.25,
    onRope: false,
    inMinecart: false,
  };
}

function makeEnemy(kind: string): EnemyEntity {
  return {
    id: 7,
    kind: kind as EnemyEntity['kind'],
    x: 200,
    y: 300,
    vx: 10,
    vy: 0,
    width: 24,
    height: 24,
    hp: 30,
    maxHp: 30,
    damage: 5,
    facing: 1,
    onGround: false,
    aiTimer: 1,
    invulnTimer: 0,
    hitFlashTimer: 0,
  };
}

interface MockCanvas {
  readonly ctx: CanvasRenderingContext2D;
  readonly fillRect: ReturnType<typeof vi.fn>;
}

function makeMockCanvas(): MockCanvas {
  const fillRect = vi.fn();
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillRect,
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    fillRect,
  };
}

function allOpaquePixelsHaveOpaqueNeighbours(sprite: {
  readonly frames: readonly PixelSpriteGrid[];
  readonly palette: Readonly<Record<string, string>>;
}): boolean {
  for (const frame of sprite.frames) {
    const buffer = rasterizePixelGrid(frame, sprite.palette);
    for (let y = 0; y < frame.height; y += 1) {
      const row = frame.rows[y] ?? '';
      for (let x = 0; x < frame.width; x += 1) {
        const char = row[x] ?? '.';
        if (char === '.' || char === ' ') {
          continue;
        }
        const neighbours: ReadonlyArray<readonly [number, number]> = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ];
        for (const [nx, ny] of neighbours) {
          if (nx < 0 || ny < 0 || nx >= frame.width || ny >= frame.height) {
            continue;
          }
          if (readPixel(buffer, nx, ny).a <= 0) {
            return false;
          }
        }
      }
    }
  }
  return true;
}

describe('v2.24.0 pixel art package and raster engine', () => {
  it('ships a 2.x semver version', () => {
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('parses Terraria outline colours as opaque RGBA bytes', () => {
    expect(parsePixelHexColor('#141016')).toEqual({ r: 20, g: 16, b: 22, a: 255 });
    expect(parsePixelHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 255 });
  });

  it('rasterizes opaque pixels and adds a non-chaining 1px outline', () => {
    const grid: PixelSpriteGrid = {
      width: 5,
      height: 5,
      rows: ['.....', '.....', '..#..', '.....', '.....'],
    };
    const buffer = rasterizePixelGrid(grid, { '#': '#dc2626' }, '#141016');

    expect(buffer.width).toBe(5);
    expect(buffer.height).toBe(5);

    const original = readPixel(buffer, 2, 2);
    expect(original).toEqual({ r: 220, g: 38, b: 38, a: 255 });

    for (const [x, y] of [
      [1, 2],
      [3, 2],
      [2, 1],
      [2, 3],
    ] as const) {
      expect(readPixel(buffer, x, y)).toEqual({ r: 20, g: 16, b: 22, a: 255 });
    }

    // Diagonal corners stay transparent: the outline is 4-connected only.
    expect(readPixel(buffer, 0, 0).a).toBe(0);
    expect(readPixel(buffer, 1, 0).a).toBe(0);
    expect(readPixel(buffer, 4, 4).a).toBe(0);
  });

  it('adds outlines to a standalone buffer without mutating the source', () => {
    const pixels = new Uint8ClampedArray(25 * 4);
    pixels[(2 * 5 + 2) * 4 + 3] = 255;
    pixels[(2 * 5 + 2) * 4] = 10;
    const source: PixelCanvasBuffer = { width: 5, height: 5, pixels };
    const outlined = applyAutoOutlineToBuffer(source, '#141016');
    expect(source.pixels[(1 * 5 + 2) * 4 + 3]).toBe(0);
    expect(outlined.pixels[(1 * 5 + 2) * 4 + 3]).toBe(255);
    expect(outlined.pixels[(2 * 5 + 2) * 4 + 3]).toBe(255);
  });
});

describe('v2.24.0 sixteen classic Terraria town NPC profiles', () => {
  it('covers all 16 NpcKind values with independent hair, clothes and headwear', () => {
    expect(ALL_NPC_PIXEL_KINDS).toHaveLength(16);
    expect(new Set(ALL_NPC_PIXEL_KINDS).size).toBe(16);
    for (const kind of ALL_16_NPC_KINDS) {
      expect(ALL_NPC_PIXEL_KINDS).toContain(kind);
      const profile = NPC_PIXEL_PROFILES[kind];
      expect(profile).toBeDefined();
      expect(profile.id).toBe(kind);
      expect(profile.headwear.length).toBeGreaterThan(0);
      expect(profile.palette.W).toBe(profile.eyeWhite);
      expect(profile.palette.K).toBe(profile.eyePupil);
    }

    const signatures = ALL_16_NPC_KINDS.map((kind) => {
      const profile = NPC_PIXEL_PROFILES[kind];
      return [
        profile.hair,
        profile.shirt,
        profile.accent,
        profile.headwear,
        profile.accessory,
      ].join('|');
    });
    expect(new Set(signatures).size).toBe(16);
  });

  it('gives every NPC four walk matrices and one jump matrix at 18x26', () => {
    for (const kind of ALL_16_NPC_KINDS) {
      const profile = NPC_PIXEL_PROFILES[kind];
      expect(profile.walkFrames).toHaveLength(HUMANOID_WALK_FRAME_COUNT);
      const frames = [...profile.walkFrames, profile.jumpFrame];
      for (const frame of frames) {
        expect(frame.width).toBe(HUMANOID_SPRITE_WIDTH);
        expect(frame.height).toBe(HUMANOID_SPRITE_HEIGHT);
        expect(frame.rows).toHaveLength(HUMANOID_SPRITE_HEIGHT);
        for (const row of frame.rows) {
          expect(row).toHaveLength(HUMANOID_SPRITE_WIDTH);
        }
        // Transparent outline padding on all four sides.
        expect(frame.rows[0]).toBe('.'.repeat(HUMANOID_SPRITE_WIDTH));
        expect(frame.rows[HUMANOID_SPRITE_HEIGHT - 1]).toBe(
          '.'.repeat(HUMANOID_SPRITE_WIDTH),
        );
        for (const row of frame.rows) {
          expect(row[0]).toBe('.');
          expect(row[HUMANOID_SPRITE_WIDTH - 1]).toBe('.');
        }
      }
    }
  });

  it('keeps the iconic 2x2 eye (white column + dark pupil) in every frame', () => {
    for (const kind of ALL_16_NPC_KINDS) {
      const profile = NPC_PIXEL_PROFILES[kind];
      for (const frame of [...profile.walkFrames, profile.jumpFrame]) {
        expect(frame.rows[6]?.[9]).toBe('W');
        expect(frame.rows[6]?.[10]).toBe('K');
        expect(frame.rows[7]?.[9]).toBe('W');
        expect(frame.rows[7]?.[10]).toBe('K');
      }
    }
  });

  it('draws all sixteen NPCs on a mock context with crisp smoothing disabled', () => {
    for (const kind of ALL_16_NPC_KINDS) {
      const mock = makeMockCanvas();
      const npc = makeNpc(kind);
      expect(
        drawTerrariaPixelNpc(mock.ctx, npc, 120, 220, 12, 28, 3200),
      ).toBe(true);
      expect(mock.ctx.imageSmoothingEnabled).toBe(false);
      expect(mock.fillRect.mock.calls.length).toBeGreaterThan(20);
    }
  });
});

describe('v2.24.0 player armour and vanity pixel profiles', () => {
  it('prioritizes equippedVanityArmor over equippedArmor', () => {
    const player = makePlayer('hallowed_armor', 'pharaoh_robe');
    expect(resolvePlayerPixelProfile(player).id).toBe('pharaoh_robe');
    expect(PLAYER_PIXEL_PROFILES.pharaoh_robe).toBeDefined();
    expect(PLAYER_PIXEL_PROFILES.hallowed_armor).toBeDefined();
  });

  it('draws default, hallowed and pharaoh looks without smoothing', () => {
    const cases: ReadonlyArray<readonly [ItemId | null, ItemId | null]> = [
      [null, null],
      ['hallowed_armor', null],
      ['hallowed_armor', 'pharaoh_robe'],
    ];
    for (const [armor, vanity] of cases) {
      const mock = makeMockCanvas();
      expect(
        drawTerrariaPixelPlayer(
          mock.ctx,
          makePlayer(armor, vanity),
          100,
          200,
          12,
          28,
          2200,
        ),
      ).toBe(true);
      expect(mock.ctx.imageSmoothingEnabled).toBe(false);
      expect(mock.fillRect.mock.calls.length).toBeGreaterThan(20);
    }
  });
});

describe('v2.24.0 classic 16-bit mob library', () => {
  const CORE_MOBS = [
    'slime',
    'zombie',
    'demon_eye',
    'skeleton',
    'eater_of_souls',
    'harpy',
    'demon',
    'fire_imp',
    'cave_bat',
  ] as const;

  it('authors valid non-empty animation frames for every core mob', () => {
    for (const id of CORE_MOBS) {
      const sprite = MOB_PIXEL_SPRITES[id];
      expect(sprite).toBeDefined();
      if (!sprite) {
        continue;
      }
      expect(sprite.frames.length).toBeGreaterThanOrEqual(2);
      for (const frame of sprite.frames) {
        expect(frame.width).toBeGreaterThan(0);
        expect(frame.height).toBeGreaterThan(0);
        expect(frame.rows).toHaveLength(frame.height);
        for (const row of frame.rows) {
          expect(row).toHaveLength(frame.width);
        }
      }
    }
  });

  it('closes a full 1px outline around every opaque mob silhouette pixel', () => {
    for (const id of [
      'slime',
      'zombie',
      'demon_eye',
      'skeleton',
      'eater_of_souls',
      'cave_bat',
      'fire_imp',
      'demon',
      'harpy',
    ]) {
      const sprite = MOB_PIXEL_SPRITES[id];
      expect(sprite).toBeDefined();
      if (!sprite) {
        continue;
      }
      expect(allOpaquePixelsHaveOpaqueNeighbours(sprite)).toBe(true);
    }
  });

  it('draws the core mob roster on a mock context and disables smoothing', () => {
    for (const id of CORE_MOBS) {
      const mock = makeMockCanvas();
      expect(drawTerrariaPixelMob(mock.ctx, makeEnemy(id), 1800)).toBe(true);
      expect(mock.ctx.imageSmoothingEnabled).toBe(false);
      expect(mock.fillRect.mock.calls.length).toBeGreaterThan(0);
    }
  });

  it('returns false for an unsupported rare mob so the old renderer can run', () => {
    const mock = makeMockCanvas();
    expect(
      drawTerrariaPixelMob(mock.ctx, makeEnemy('martian_saucer'), 1000),
    ).toBe(false);
  });
});
