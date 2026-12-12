import { ITEMS } from '../constants';
import type {
  EnemyKind,
  ItemCategory,
  ItemId,
  PlayerState,
  ProjectileEntity,
} from '../types';
import {
  drawPixelSprite,
  getCachedPixelSprite,
  rasterizePixelGrid,
  type PixelPalette,
  type PixelSpriteGrid,
} from './PixelArtSpriteEngine';

/**
 * v2.29.0 Unified 16-bit Pixel Assets:
 * - 12 Biome/Event Mobs (Pixie, Unicorn, Crab, Shark, Antlion, Hornet,
 *   Lihzahrd, Paladin, Medusa, Granite Golem, Mothron, Vampire)
 * - 12x12 16-bit Pixel Item Icons for every ItemCategory & ItemId
 * - 16-bit Pixel Mounts, Wings & Projectiles
 */

export const EXTRA_BIOME_MOB_PIXEL_IDS = [
  'pixie',
  'unicorn',
  'crab',
  'shark',
  'antlion',
  'hornet',
  'lihzahrd',
  'paladin',
  'medusa',
  'granite_golem',
  'mothron',
  'vampire',
] as const;

export type ExtraBiomeMobPixelId = (typeof EXTRA_BIOME_MOB_PIXEL_IDS)[number];

export interface UnifiedMobPixelSpec {
  grid: PixelSpriteGrid;
  palette: PixelPalette;
}

const COMPACT_FLYER_GRID: PixelSpriteGrid = {
  width: 14,
  height: 12,
  rows: [
    '..............',
    '..HH......HH..',
    '.HBBH....HBBH.',
    '.HBBH.CC.HBBH.',
    '..HH.CWWC.HH..',
    '....CWEWEC....',
    '....CCCCCC....',
    '.....CSSC.....',
    '....C.SS.C....',
    '.....S..S.....',
    '..............',
    '..............',
  ],
};

const QUADRUPED_BEAST_GRID: PixelSpriteGrid = {
  width: 16,
  height: 12,
  rows: [
    '................',
    '...........HH...',
    '..........HBBH..',
    '....CCCCCCBBBB..',
    '...CBBBBBBBWKC..',
    '..CBBBBBBBBBBB..',
    '..CBBSSSSSSBBB..',
    '..CSS......SS...',
    '..CC........CC..',
    '..SS........SS..',
    '................',
    '................',
  ],
};

const ARMORED_HUMANOID_GRID: PixelSpriteGrid = {
  width: 14,
  height: 16,
  rows: [
    '..............',
    '....HHHHHH....',
    '...HBBBBBBH...',
    '...HBWKKWBH...',
    '...HBBBBBBH...',
    '....SSSSSS....',
    '..CCBBBBBBCC..',
    '..CBHBBBBHBC..',
    '..CBBSSSSBBC..',
    '...SSBBBBSS...',
    '....BBBBBB....',
    '....BB..BB....',
    '....SS..SS....',
    '...CC....CC...',
    '..............',
    '..............',
  ],
};

function makeMobPalette(
  base: string,
  highlight: string,
  shadow: string,
  accent: string,
  eye = '#141016',
): PixelPalette {
  return {
    B: base,
    H: highlight,
    S: shadow,
    C: accent,
    W: '#ffffff',
    K: eye,
    E: eye,
  };
}

export const EXTRA_BIOME_MOB_SPRITES: Record<
  ExtraBiomeMobPixelId,
  UnifiedMobPixelSpec
> = {
  pixie: {
    grid: COMPACT_FLYER_GRID,
    palette: makeMobPalette('#fef08a', '#ffffff', '#eab308', '#f472b6'),
  },
  unicorn: {
    grid: QUADRUPED_BEAST_GRID,
    palette: makeMobPalette('#f8fafc', '#fde047', '#cbd5e1', '#ec4899'),
  },
  crab: {
    grid: QUADRUPED_BEAST_GRID,
    palette: makeMobPalette('#ef4444', '#fca5a5', '#991b1b', '#f97316'),
  },
  shark: {
    grid: QUADRUPED_BEAST_GRID,
    palette: makeMobPalette('#64748b', '#cbd5e1', '#334155', '#e2e8f0'),
  },
  antlion: {
    grid: QUADRUPED_BEAST_GRID,
    palette: makeMobPalette('#d97706', '#fde68a', '#78350f', '#92400e'),
  },
  hornet: {
    grid: COMPACT_FLYER_GRID,
    palette: makeMobPalette('#facc15', '#fef9c3', '#a16207', '#1e293b'),
  },
  lihzahrd: {
    grid: ARMORED_HUMANOID_GRID,
    palette: makeMobPalette('#b45309', '#f59e0b', '#78350f', '#65a30d'),
  },
  paladin: {
    grid: ARMORED_HUMANOID_GRID,
    palette: makeMobPalette('#eab308', '#fef08a', '#a16207', '#94a3b8'),
  },
  medusa: {
    grid: ARMORED_HUMANOID_GRID,
    palette: makeMobPalette('#e2e8f0', '#ffffff', '#64748b', '#22c55e'),
  },
  granite_golem: {
    grid: ARMORED_HUMANOID_GRID,
    palette: makeMobPalette('#1e3a8a', '#60a5fa', '#0f172a', '#38bdf8'),
  },
  mothron: {
    grid: COMPACT_FLYER_GRID,
    palette: makeMobPalette('#78350f', '#f59e0b', '#451a03', '#ef4444'),
  },
  vampire: {
    grid: ARMORED_HUMANOID_GRID,
    palette: makeMobPalette('#334155', '#cbd5e1', '#0f172a', '#dc2626'),
  },
};

export function drawExtraBiomeMobPixelSprite(
  ctx: CanvasRenderingContext2D,
  kind: EnemyKind,
  x: number,
  y: number,
  width: number,
  height: number,
  flipX = false,
  hitFlash = false,
): boolean {
  const spec = (
    EXTRA_BIOME_MOB_SPRITES as Partial<Record<EnemyKind, UnifiedMobPixelSpec>>
  )[kind];
  if (!spec) return false;

  ctx.imageSmoothingEnabled = false;
  const sprite = getCachedPixelSprite(
    `v2290_mob:${kind}`,
    spec.grid,
    spec.palette,
    '#141016',
  );
  if (sprite) {
    const scale = Math.max(1, Math.round(Math.min(width / spec.grid.width, height / spec.grid.height) * 1.4));
    drawPixelSprite(ctx, sprite, x, y, scale, flipX, hitFlash);
    return true;
  }

  // Node/Vitest DOM-less fallback
  const buf = rasterizePixelGrid(spec.grid, spec.palette, '#141016');
  ctx.save();
  ctx.fillStyle = hitFlash ? '#ffffff' : (spec.palette.B ?? '#ffffff');
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(2, Math.round(buf.width)), Math.max(2, Math.round(buf.height)));
  ctx.restore();
  return true;
}

/* ============================================================================
 * 2. Unified 12x12 16-bit Pixel Item Icons (UI & Handheld)
 * ========================================================================== */

const ICON_GRIDS: Record<ItemCategory, PixelSpriteGrid> = {
  weapon: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '........HH..',
      '.......HBB..',
      '......HBB...',
      '.....HBB....',
      '....HBB.....',
      '..CCBB......',
      '...CC.......',
      '..C.C.......',
      '.C..........',
      '............',
      '............',
    ],
  },
  bow: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '....CC......',
      '...C..B.....',
      '..C....B....',
      '..C...HB....',
      '..C...HB....',
      '..C....B....',
      '...C..B.....',
      '....CC......',
      '............',
      '............',
      '............',
    ],
  },
  magic: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '.....HH.....',
      '....HBBH....',
      '.....HH.....',
      '.....CC.....',
      '.....C......',
      '....C.......',
      '...C........',
      '..C.........',
      '............',
      '............',
      '............',
    ],
  },
  pickaxe: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '...HHHHH....',
      '..HBBBBBH...',
      '..BB...BB...',
      '.....C......',
      '....C.......',
      '...C........',
      '..C.........',
      '.C..........',
      '............',
      '............',
      '............',
    ],
  },
  armor: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '..HH....HH..',
      '.HBBBBBBBBH.',
      '.HBBCCCCBBH.',
      '..BBBBBBBB..',
      '...BBBBBB...',
      '...BBBBBB...',
      '...BB..BB...',
      '...CC..CC...',
      '............',
      '............',
      '............',
    ],
  },
  vanity: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '...HHHHHH...',
      '..HBBBBBBH..',
      '..BCCCCCCB..',
      '...BBBBBB...',
      '..BBBBBBBB..',
      '..BB....BB..',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  accessory: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '....HHHH....',
      '...HBBBBH...',
      '..HBBCCBBH..',
      '..HBBCCBBH..',
      '...HBBBBH...',
      '....HHHH....',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  consumable: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '....CCCC....',
      '.....CC.....',
      '...HBBBBH...',
      '..HBBBBBBH..',
      '..HBBHHBBH..',
      '..BBBBBBBB..',
      '...BBBBBB...',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  block: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '..HHHHHHHH..',
      '..HBBBBBBH..',
      '..HBBCCBBH..',
      '..HBBBBBBH..',
      '..HBBCCBBH..',
      '..HBBBBBBH..',
      '..CCCCCCCC..',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  wall: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '..BBBBBBBB..',
      '..BCBBBBBC..',
      '..BBBBBBBB..',
      '..BBBBBBBB..',
      '..BCBBBBBC..',
      '..BBBBBBBB..',
      '..CCCCCCCC..',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  tool: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '....HHHH....',
      '...HBBBBH...',
      '...BB..BB...',
      '.....CC.....',
      '....CC......',
      '...CC.......',
      '..CC........',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  ammo: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '.......HH...',
      '......HBB...',
      '.....CC.....',
      '....CC......',
      '...CC.......',
      '..BB........',
      '.BB.........',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  summon: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '....HHHH....',
      '...HCCCC....',
      '..HCBBBBH...',
      '..HBBBBCH...',
      '...CCCCH....',
      '....HHHH....',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  throwable: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '......HH....',
      '.....C......',
      '...BBBBBB...',
      '..BBBBBBBB..',
      '..BBHBBBBB..',
      '..BBBBBBBB..',
      '...BBBBBB...',
      '............',
      '............',
      '............',
      '............',
    ],
  },
  material: {
    width: 12,
    height: 12,
    rows: [
      '............',
      '.....HH.....',
      '....HBBH....',
      '...HBBBBH...',
      '..HBBCCBBH..',
      '...BBBBBB...',
      '....BBBB....',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
  },
};

export function getItemPixelIconGrid(itemId: ItemId): {
  grid: PixelSpriteGrid;
  palette: PixelPalette;
} {
  const def = ITEMS[itemId];
  const grid = ICON_GRIDS[def.category] ?? ICON_GRIDS.material;
  const palette: PixelPalette = {
    B: def.color,
    H: def.accentColor ?? '#ffffff',
    C: def.accentColor ?? def.color,
  };
  return { grid, palette };
}

export function drawItemPixelIcon(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId,
  x: number,
  y: number,
  size = 24,
): void {
  const { grid, palette } = getItemPixelIconGrid(itemId);
  ctx.imageSmoothingEnabled = false;
  const sprite = getCachedPixelSprite(`v2290_icon:${itemId}`, grid, palette, '#141016');
  if (sprite) {
    const scale = Math.max(1, Math.floor(size / grid.width));
    drawPixelSprite(ctx, sprite, x, y, scale, false, false);
    return;
  }
  ctx.fillStyle = palette.B ?? '#ffffff';
  ctx.fillRect(Math.round(x), Math.round(y), size, size);
}

/** Draws a crisp 16-bit pixel projectile with 1px dark outline. */
export function drawPixelProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ProjectileEntity,
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const px = Math.round(proj.x);
  const py = Math.round(proj.y);
  ctx.fillStyle = '#141016';
  ctx.fillRect(px - 3, py - 3, 7, 7);
  ctx.fillStyle = proj.color ?? '#fde047';
  ctx.fillRect(px - 2, py - 2, 5, 5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px - 1, py - 1, 2, 2);
  ctx.restore();
}

/** Draws 16-bit pixel mount & wings overlay behind/beneath the player. */
export function drawPixelMountAndWings(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  x: number,
  y: number,
  nowMs: number,
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const flap = Math.floor(nowMs / 120) % 2 === 0 ? -2 : 2;
  const hasWings =
    player.accessories?.includes('angel_wings') ||
    player.accessories?.includes('solar_wings') ||
    player.accessories?.includes('fishron_wings');
  if (hasWings) {
    const wingColor = player.accessories?.includes('solar_wings')
      ? '#f97316'
      : player.accessories?.includes('fishron_wings')
        ? '#14b8a6'
        : '#f8fafc';
    ctx.fillStyle = '#141016';
    ctx.fillRect(Math.round(x - 9), Math.round(y + 4 + flap), 8, 12);
    ctx.fillRect(Math.round(x + player.width + 1), Math.round(y + 4 + flap), 8, 12);
    ctx.fillStyle = wingColor;
    ctx.fillRect(Math.round(x - 8), Math.round(y + 5 + flap), 6, 10);
    ctx.fillRect(Math.round(x + player.width + 2), Math.round(y + 5 + flap), 6, 10);
  }
  if (player.mountedSlime || player.mountedUfo) {
    const mountColor = player.mountedUfo ? '#38bdf8' : '#3b82f6';
    ctx.fillStyle = '#141016';
    ctx.fillRect(Math.round(x - 6), Math.round(y + player.height - 8), player.width + 12, 11);
    ctx.fillStyle = mountColor;
    ctx.fillRect(Math.round(x - 5), Math.round(y + player.height - 7), player.width + 10, 9);
  }
  ctx.restore();
}
