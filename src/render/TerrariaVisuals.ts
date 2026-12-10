import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState, WorldData } from '../types';
import { getBiomeAtTile } from './parallax';
import {
  getTileMaterialRamp,
  getTileOutlineHex,
  TERRARIA_PALETTE,
} from './TerrariaPalette';
import { sampleCombinedTileLight } from './WaterVisuals';

export type TreeBiomeStyle = 'forest' | 'snow' | 'jungle' | 'corruption';

export interface TileEdgeMask {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface TileInnerCornerMask {
  topLeft: boolean;
  topRight: boolean;
  bottomLeft: boolean;
  bottomRight: boolean;
}

export interface TreeCanopyCluster {
  anchorTx: number;
  anchorTy: number;
  style: TreeBiomeStyle;
  heightTiles: number;
  seed: number;
}

/** Solid terrain blocks that receive Terraria-style edge framing. */
const FRAMABLE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Grass,
  TileType.Dirt,
  TileType.Stone,
  TileType.Wood,
  TileType.CopperOre,
  TileType.IronOre,
  TileType.CorruptGrass,
  TileType.Ebonstone,
  TileType.DemoniteOre,
  TileType.Ash,
  TileType.Hellstone,
  TileType.ObsidianBrick,
  TileType.DungeonBrick,
  TileType.MythrilOre,
  TileType.AdamantiteOre,
  TileType.SnowBlock,
  TileType.IceBlock,
  TileType.SandBlock,
  TileType.SandstoneBlock,
  TileType.JungleGrass,
  TileType.MudBlock,
  TileType.CloudBlock,
  TileType.SunplateBlock,
  TileType.GoldOre,
  TileType.GemOre,
  TileType.GlowingMushroomGrass,
  TileType.HardenedSandstone,
  TileType.FrozenIceBrick,
  TileType.HiveBlock,
  TileType.CursedEbonstone,
  // v2.16.0 Hallow surface terrain receives the same organic edge framing.
  TileType.Pearlgrass,
  TileType.Pearlstone,
  TileType.Pearlsand,
  // v2.17.0 Jungle Temple masonry receives the same 1px outer framing.
  TileType.LihzahrdBrick,
  // v2.15.0 DartTrap / BoulderBlock / Explosives are deliberately absent: their
  // baked 16x16 sprites carry their own temple-slot, round-rock and barrel rims.
]);

/**
 * v2.12.0 ocean decorations are non-solid sprites baked by SpriteAtlas. They
 * must never receive the 1px brick framing/bevel pass used by solid terrain;
 * they only get a light layer of biome-accurate glints here.
 */
const OCEAN_DECOR_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Coral,
  TileType.Seashell,
  TileType.PalmTrunk,
  TileType.PalmLeaves,
]);

export function isOceanDecorationTile(tile: TileType): boolean {
  return OCEAN_DECOR_TILES.has(tile);
}

/**
 * v2.15.0 non-solid trap decorations (pressure plates) are baked as complete
 * 16x16 sprites. They must never receive the solid-brick framing/bevel pass,
 * which would turn their flat floor silhouette into a fake full tile.
 */
const NON_SOLID_TRAP_DECOR_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.PressurePlate,
]);

export function isNonSolidTrapDecorationTile(tile: TileType): boolean {
  return NON_SOLID_TRAP_DECOR_TILES.has(tile);
}

/* -------------------------------------------------------------------------- */
/* Deterministic pixel helpers                                                */
/* -------------------------------------------------------------------------- */

/**
 * Stable integer hash returning 0..1. No `Math.random()` is ever used, so a
 * rebuilt chunk is pixel-identical to the one that was evicted.
 */
export function tileHash(tx: number, ty: number, salt: number): number {
  let h =
    Math.imul(tx | 0, 0x1f123bb5) ^
    Math.imul(ty | 0, 0x5f356495) ^
    Math.imul(salt | 0, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function paint(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function isSolidTileType(tile: TileType): boolean {
  return TILE_DEFS[tile].solid;
}

/* -------------------------------------------------------------------------- */
/* Edge framing                                                               */
/* -------------------------------------------------------------------------- */

export function isFramableTerrainTile(tile: TileType): boolean {
  return FRAMABLE_TILES.has(tile);
}

export function computeTileEdgeMask(
  world: WorldData,
  tx: number,
  ty: number,
): TileEdgeMask {
  const exposed = (nx: number, ny: number): boolean => {
    if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) {
      return true;
    }
    return !isSolidTileType(tileAt(world, nx, ny));
  };

  return {
    top: exposed(tx, ty - 1),
    bottom: exposed(tx, ty + 1),
    left: exposed(tx - 1, ty),
    right: exposed(tx + 1, ty),
  };
}

export function computeTileInnerCornerMask(
  world: WorldData,
  tx: number,
  ty: number,
): TileInnerCornerMask {
  const solid = (nx: number, ny: number): boolean =>
    isSolidTileType(tileAt(world, nx, ny));

  return {
    topLeft:
      solid(tx, ty - 1) && solid(tx - 1, ty) && !solid(tx - 1, ty - 1),
    topRight:
      solid(tx, ty - 1) && solid(tx + 1, ty) && !solid(tx + 1, ty - 1),
    bottomLeft:
      solid(tx, ty + 1) && solid(tx - 1, ty) && !solid(tx - 1, ty + 1),
    bottomRight:
      solid(tx, ty + 1) && solid(tx + 1, ty) && !solid(tx + 1, ty + 1),
  };
}

interface TurfPalette {
  deep: string;
  mid: string;
  bright: string;
  spark: string;
}

function turfPalette(tile: TileType): TurfPalette {
  if (tile === TileType.JungleGrass) {
    return {
      deep: '#047857',
      mid: '#10b981',
      bright: '#34d399',
      spark: '#6ee7b7',
    };
  }
  if (tile === TileType.CorruptGrass) {
    return {
      deep: '#581c87',
      mid: '#7e22ce',
      bright: '#a855f7',
      spark: '#d8b4fe',
    };
  }
  if (tile === TileType.Pearlgrass) {
    // Hallow turf: neon cyan blades over a cool pink loam.
    return {
      deep: '#0e7490',
      mid: '#22d3ee',
      bright: '#38bdf8',
      spark: '#f472b6',
    };
  }
  return {
    deep: TERRARIA_PALETTE.forest.grass.shadow,
    mid: TERRARIA_PALETTE.forest.grass.base,
    bright: TERRARIA_PALETTE.forest.grass.highlight,
    spark: TERRARIA_PALETTE.forest.grass.highlight,
  };
}

/** Jagged 3-5px turf teeth so the flat sprite top becomes a lush fringe. */
function drawTurfFringe(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const palette = turfPalette(tile);
  for (let x = 0; x < TILE_SIZE; x += 1) {
    const depth = 2 + Math.floor(tileHash(tx * TILE_SIZE + x, ty, 211) * 3);
    paint(ctx, palette.mid, screenX + x, screenY + 1, 1, depth);
    if (tileHash(tx * TILE_SIZE + x, ty, 212) > 0.34) {
      paint(ctx, palette.bright, screenX + x, screenY + 1, 1, 2);
    }
    if (tileHash(tx * TILE_SIZE + x, ty, 213) > 0.72) {
      paint(ctx, palette.spark, screenX + x, screenY + 1, 1, 1);
    }
    if (x % 3 === 0) {
      paint(ctx, palette.deep, screenX + x, screenY + 1 + depth, 1, 1);
    }
  }
}

/** Crisp snow drift cap with a cool blue underside. */
function drawSnowCap(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  for (let x = 0; x < TILE_SIZE; x += 1) {
    const depth = 2 + Math.floor(tileHash(tx * TILE_SIZE + x, ty, 221) * 2);
    paint(ctx, '#f8fafc', screenX + x, screenY, 1, depth);
    paint(ctx, '#bae6fd', screenX + x, screenY + depth, 1, 1);
    if (tileHash(tx * TILE_SIZE + x, ty, 222) > 0.68) {
      paint(ctx, '#e0f2fe', screenX + x, screenY + depth + 1, 1, 1);
    }
  }
}

/**
 * Subtle biome-accurate glints for the four v2.12.0 ocean decorations. The
 * detailed 16x16 sprite is already blitted by the Renderer; these few pixels
 * only add coral glow, shell pearl light, trunk ring light and leaf dapples.
 */
function drawOceanDecorationAccents(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const x = Math.round(screenX);
  const y = Math.round(screenY);

  if (tile === TileType.Coral) {
    for (let i = 0; i < 3; i += 1) {
      const gx = x + 2 + Math.floor(tileHash(tx, ty, 1201 + i) * 12);
      const gy = y + 2 + Math.floor(tileHash(tx, ty, 1211 + i) * 10);
      paint(ctx, 'rgba(253, 164, 175, 0.55)', gx, gy, 1, 1);
    }
    paint(ctx, 'rgba(255, 228, 230, 0.85)', x + 7, y + 2, 1, 1);
    return;
  }

  if (tile === TileType.Seashell) {
    // Warm contact shadow where the flat shell meets the sand.
    paint(ctx, 'rgba(120, 53, 15, 0.24)', x + 3, y + 14, 10, 1);
    const pearlX = x + 4 + Math.floor(tileHash(tx, ty, 1231) * 7);
    const pearlY = y + 5 + Math.floor(tileHash(tx, ty, 1232) * 4);
    paint(ctx, 'rgba(255, 251, 235, 0.9)', pearlX, pearlY, 1, 1);
    paint(ctx, 'rgba(249, 168, 212, 0.7)', pearlX + 1, pearlY, 1, 1);
    return;
  }

  if (tile === TileType.PalmTrunk) {
    // One deterministic sunlit ring catches the tropical light.
    const ringY = 3 + Math.floor(tileHash(tx, ty, 1241) * 10);
    paint(ctx, 'rgba(226, 184, 125, 0.55)', x + 4, y + ringY, 8, 1);
    paint(ctx, 'rgba(107, 68, 35, 0.55)', x + 11, y + 1, 1, 14);
    return;
  }

  // Palm leaves: bright tropical-green dapples on the crown.
  for (let i = 0; i < 3; i += 1) {
    const lx = x + 2 + Math.floor(tileHash(tx, ty, 1251 + i) * 11);
    const ly = y + 2 + Math.floor(tileHash(tx, ty, 1261 + i) * 9);
    paint(
      ctx,
      i === 0 ? 'rgba(134, 239, 172, 0.8)' : 'rgba(74, 222, 128, 0.65)',
      lx,
      ly,
      1,
      1,
    );
  }
}

function drawSurfaceTufts(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  // Surface clutter is only valid when the tile directly above is open air.
  if (tileAt(world, tx, ty - 1) !== TileType.Air) {
    return;
  }

  const baseY = screenY + 1;

  if (tile === TileType.Grass) {
    if (tileHash(tx, ty, 301) < 0.45) {
      const blades = 2 + Math.floor(tileHash(tx, ty, 302) * 2);
      for (let i = 0; i < blades; i += 1) {
        const bx =
          screenX + 1 + Math.floor(tileHash(tx, ty, 310 + i) * 13);
        const height = 2 + Math.floor(tileHash(tx, ty, 320 + i) * 4);
        for (let step = 0; step < height; step += 1) {
          const lean = step >= height - 1 ? 1 : 0;
          const color =
            step === height - 1
              ? TERRARIA_PALETTE.forest.grass.highlight
              : step > height / 2
                ? TERRARIA_PALETTE.forest.grass.base
                : TERRARIA_PALETTE.forest.grass.shadow;
          paint(ctx, color, bx + lean, baseY - step, 1, 1);
        }
      }
    }
    if (tileHash(tx, ty, 331) < 0.16) {
      const fx = screenX + 3 + Math.floor(tileHash(tx, ty, 332) * 10);
      const stemHeight = 4 + Math.floor(tileHash(tx, ty, 333) * 2);
      for (let step = 1; step <= stemHeight; step += 1) {
        paint(
          ctx,
          TERRARIA_PALETTE.forest.grass.shadow,
          fx,
          baseY - step,
          1,
          1,
        );
      }
      const petals = ['#f43f5e', '#facc15', '#60a5fa', '#f8fafc'];
      const petal = petals[Math.floor(tileHash(tx, ty, 334) * petals.length)];
      const topY = baseY - stemHeight;
      paint(ctx, petal, fx - 1, topY, 1, 1);
      paint(ctx, petal, fx + 1, topY, 1, 1);
      paint(ctx, petal, fx, topY - 1, 1, 1);
      paint(ctx, '#facc15', fx, topY, 1, 1);
    }
  } else if (tile === TileType.JungleGrass) {
    if (tileHash(tx, ty, 341) < 0.55) {
      for (let i = 0; i < 3; i += 1) {
        const bx =
          screenX + 2 + i * 4 + Math.floor(tileHash(tx, ty, 350 + i) * 3);
        const length = 3 + Math.floor(tileHash(tx, ty, 360 + i) * 3);
        const direction = i === 0 ? -1 : i === 2 ? 1 : 0;
        for (let step = 0; step < length; step += 1) {
          const xx = bx + direction * Math.floor(step / 2);
          paint(
            ctx,
            step === length - 1 ? '#34d399' : '#10b981',
            xx,
            baseY - step,
            1,
            1,
          );
          if (step % 2 === 0) {
            paint(ctx, '#059669', xx - 1, baseY - step, 1, 1);
          }
        }
      }
    }
  } else if (tile === TileType.CorruptGrass) {
    if (tileHash(tx, ty, 371) < 0.35) {
      for (let i = 0; i < 3; i += 1) {
        const bx =
          screenX + 2 + Math.floor(tileHash(tx, ty, 380 + i) * 12);
        const height = 2 + Math.floor(tileHash(tx, ty, 390 + i) * 4);
        for (let step = 0; step < height; step += 1) {
          const xx = bx + (step % 2 === 0 ? 0 : 1);
          paint(
            ctx,
            step === height - 1 ? '#a855f7' : '#7e22ce',
            xx,
            baseY - step,
            1,
            1,
          );
        }
        paint(ctx, '#d8b4fe', bx + 1, baseY - height - 1, 1, 1);
      }
    }
  } else if (tile === TileType.SandBlock) {
    if (tileHash(tx, ty, 401) < 0.14) {
      const px = screenX + 1 + Math.floor(tileHash(tx, ty, 402) * 9);
      paint(ctx, '#d97706', px, baseY - 1, 2, 1);
      paint(ctx, '#fef08a', px, baseY - 2, 1, 1);
      paint(ctx, '#b45309', px + 4, baseY - 1, 1, 2);
      paint(ctx, '#fde68a', px + 5, baseY - 2, 1, 1);
    }
  }
}

function drawCeilingDecorations(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const lipY = screenY + TILE_SIZE;

  if (tile === TileType.Stone || tile === TileType.Ebonstone || tile === TileType.Dirt) {
    if (tileHash(tx, ty, 501) < 0.2) {
      const bx = screenX + 3 + Math.floor(tileHash(tx, ty, 502) * 10);
      const length = 3 + Math.floor(tileHash(tx, ty, 503) * 3);
      paint(ctx, '#1c1917', bx - 1, lipY - 1, 4, 1);
      paint(ctx, '#57534e', bx, lipY, 2, 1);
      for (let step = 1; step < length; step += 1) {
        const width = step < 2 ? 2 : 1;
        paint(
          ctx,
          step === length - 1 ? '#a8a29e' : '#57534e',
          bx + Math.floor((2 - width) / 2),
          lipY + step,
          width,
          1,
        );
      }
    }
  } else if (tile === TileType.SnowBlock || tile === TileType.IceBlock) {
    if (tileHash(tx, ty, 511) < 0.28) {
      const bx = screenX + 3 + Math.floor(tileHash(tx, ty, 512) * 10);
      const length = 3 + Math.floor(tileHash(tx, ty, 513) * 3);
      paint(ctx, '#bae6fd', bx, lipY, 2, length);
      paint(ctx, '#e0f2fe', bx, lipY, 1, Math.max(1, length - 1));
      paint(ctx, '#7dd3fc', bx + 1, lipY + length - 1, 1, 1);
    }
  } else if (tile === TileType.JungleGrass || tile === TileType.MudBlock) {
    if (tileHash(tx, ty, 521) < 0.26) {
      const bx = screenX + 3 + Math.floor(tileHash(tx, ty, 522) * 10);
      const length = 4 + Math.floor(tileHash(tx, ty, 523) * 5);
      for (let step = 0; step < length; step += 1) {
        const xx = bx + Math.round(Math.sin(step * 0.7 + tx) * 1.2);
        paint(
          ctx,
          step % 3 === 0
            ? TERRARIA_PALETTE.forest.grass.base
            : TERRARIA_PALETTE.forest.grass.shadow,
          xx,
          lipY + step,
          1,
          1,
        );
        if (step > 1 && step % 3 === 1) {
          paint(
            ctx,
            TERRARIA_PALETTE.forest.grass.highlight,
            xx + 1,
            lipY + step,
            1,
            1,
          );
        }
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Material micro-variation & cross-material seams                            */
/* -------------------------------------------------------------------------- */

/** Large repetitive blocks that receive one of four deterministic variants. */
const MICRO_VARIATION_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Dirt,
  TileType.Stone,
  TileType.Grass,
  TileType.SnowBlock,
  TileType.IceBlock,
  TileType.SandBlock,
  TileType.SandstoneBlock,
  TileType.MudBlock,
  TileType.Ebonstone,
  TileType.Ash,
  TileType.Wood,
  TileType.DungeonBrick,
  TileType.ObsidianBrick,
  TileType.GlowingMushroomGrass,
  TileType.HardenedSandstone,
  TileType.FrozenIceBrick,
  TileType.HiveBlock,
  TileType.CursedEbonstone,
  TileType.Pearlgrass,
  TileType.Pearlstone,
  TileType.Pearlsand,
  // v2.17.0 Lihzahrd masonry: tonal variants plus carved stone grain.
  TileType.LihzahrdBrick,
]);

function materialWash(variant: number): string | null {
  if (variant === 0) {
    return 'rgba(0, 0, 0, 0.06)';
  }
  if (variant === 1) {
    return 'rgba(255, 255, 255, 0.04)';
  }
  if (variant === 2) {
    return 'rgba(0, 0, 0, 0.03)';
  }
  return null;
}

function isMineralDetailTile(tile: TileType): boolean {
  return (
    tile === TileType.Stone ||
    tile === TileType.Ebonstone ||
    tile === TileType.DungeonBrick ||
    tile === TileType.SandstoneBlock ||
    tile === TileType.Pearlstone
  );
}

function isLoamDetailTile(tile: TileType): boolean {
  return (
    tile === TileType.Dirt ||
    tile === TileType.MudBlock ||
    tile === TileType.Ash
  );
}

function isFrostDetailTile(tile: TileType): boolean {
  return tile === TileType.SnowBlock || tile === TileType.IceBlock;
}

/** Subtle tint used to blend a seam toward the neighbouring material. */
function seamTint(tile: TileType): string {
  if (
    tile === TileType.Grass ||
    tile === TileType.JungleGrass ||
    tile === TileType.GlowingMushroomGrass
  ) {
    return 'rgba(74, 160, 90, 0.20)';
  }
  if (tile === TileType.CorruptGrass) {
    return 'rgba(126, 68, 170, 0.20)';
  }
  if (tile === TileType.Pearlgrass) {
    return 'rgba(56, 189, 248, 0.20)';
  }
  if (tile === TileType.Pearlstone) {
    return 'rgba(192, 132, 252, 0.22)';
  }
  if (tile === TileType.Pearlsand) {
    return 'rgba(244, 114, 182, 0.22)';
  }
  if (tile === TileType.LihzahrdBrick) {
    return 'rgba(200, 129, 60, 0.22)';
  }
  if (tile === TileType.Dirt) {
    return 'rgba(120, 78, 46, 0.22)';
  }
  if (tile === TileType.MudBlock) {
    return 'rgba(62, 44, 28, 0.24)';
  }
  if (tile === TileType.SandBlock) {
    return 'rgba(214, 172, 92, 0.22)';
  }
  if (tile === TileType.SandstoneBlock) {
    return 'rgba(190, 142, 70, 0.22)';
  }
  if (tile === TileType.SnowBlock) {
    return 'rgba(226, 240, 252, 0.22)';
  }
  if (tile === TileType.IceBlock) {
    return 'rgba(150, 214, 245, 0.22)';
  }
  if (tile === TileType.Ash || tile === TileType.Hellstone) {
    return 'rgba(170, 86, 54, 0.20)';
  }
  if (tile === TileType.Wood) {
    return 'rgba(146, 100, 58, 0.20)';
  }
  if (
    tile === TileType.Stone ||
    tile === TileType.Ebonstone ||
    tile === TileType.DungeonBrick ||
    tile === TileType.ObsidianBrick
  ) {
    return 'rgba(126, 138, 158, 0.20)';
  }
  return 'rgba(255, 255, 255, 0.10)';
}

/** Stepped dark mineral cracks plus a couple of sunlit pebble highlights. */
function drawMineralDetail(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const cracks = 2 + Math.floor(tileHash(tx, ty, 302) * 2);
  for (let i = 0; i < cracks; i += 1) {
    let px = 2 + Math.floor(tileHash(tx, ty, 310 + i) * 11);
    let py = 2 + Math.floor(tileHash(tx, ty, 320 + i) * 10);
    const steps = 3 + Math.floor(tileHash(tx, ty, 330 + i) * 3);
    for (let step = 0; step < steps; step += 1) {
      paint(ctx, 'rgba(10, 14, 22, 0.28)', x + px, y + py, 1, 1);
      if (tileHash(tx, ty, 340 + i * 7 + step) > 0.5) {
        px = clamp(px + 1, 1, 14);
      } else {
        py = clamp(py + 1, 1, 14);
      }
    }
  }
  const pebbles = 1 + (tileHash(tx, ty, 350) > 0.45 ? 1 : 0);
  for (let i = 0; i < pebbles; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 360 + i) * 13);
    const py = 1 + Math.floor(tileHash(tx, ty, 370 + i) * 13);
    paint(ctx, 'rgba(255, 255, 255, 0.12)', x + px, y + py, 1, 1);
  }
}

/** Scattered dark loam clumps and warm pebble specks. */
function drawLoamDetail(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const clumps = 2 + Math.floor(tileHash(tx, ty, 302) * 2);
  for (let i = 0; i < clumps; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 380 + i) * 12);
    const py = 1 + Math.floor(tileHash(tx, ty, 390 + i) * 13);
    paint(ctx, 'rgba(20, 10, 5, 0.24)', x + px, y + py, 2, 1);
    if (tileHash(tx, ty, 400 + i) > 0.55) {
      paint(ctx, 'rgba(20, 10, 5, 0.20)', x + px, y + py + 1, 1, 1);
    }
  }
  const specks = 1 + (tileHash(tx, ty, 410) > 0.5 ? 1 : 0);
  for (let i = 0; i < specks; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 420 + i) * 13);
    const py = 1 + Math.floor(tileHash(tx, ty, 430 + i) * 13);
    paint(ctx, 'rgba(214, 180, 140, 0.16)', x + px, y + py, 1, 1);
  }
}

/** Frost crystal glints over cool shadow drift strips. */
function drawFrostDetail(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const glints = 2 + Math.floor(tileHash(tx, ty, 302) * 2);
  for (let i = 0; i < glints; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 440 + i) * 13);
    const py = 1 + Math.floor(tileHash(tx, ty, 450 + i) * 13);
    paint(ctx, 'rgba(240, 249, 255, 0.24)', x + px, y + py, 1, 1);
    if (tileHash(tx, ty, 460 + i) > 0.5) {
      paint(ctx, 'rgba(240, 249, 255, 0.14)', x + px + 1, y + py, 1, 1);
    }
  }
  const drifts = 2;
  for (let i = 0; i < drifts; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 470 + i) * 10);
    const py = 2 + Math.floor(tileHash(tx, ty, 480 + i) * 11);
    const width = 3 + Math.floor(tileHash(tx, ty, 490 + i) * 3);
    paint(ctx, 'rgba(56, 130, 190, 0.14)', x + px, y + py, width, 1);
  }
}

/** Fine diagonal wind-ripple streaks alternating dark and bright grains. */
function drawSandRipples(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const streaks = 2 + Math.floor(tileHash(tx, ty, 302) * 2);
  for (let i = 0; i < streaks; i += 1) {
    let px = 1 + Math.floor(tileHash(tx, ty, 500 + i) * 12);
    let py = 2 + Math.floor(tileHash(tx, ty, 510 + i) * 12);
    const length = 4 + Math.floor(tileHash(tx, ty, 520 + i) * 3);
    for (let step = 0; step < length; step += 1) {
      paint(
        ctx,
        step % 2 === 0
          ? 'rgba(180, 115, 30, 0.18)'
          : 'rgba(254, 249, 195, 0.18)',
        x + px,
        y + py,
        1,
        1,
      );
      px = clamp(px + 1, 0, 15);
      py = clamp(py - 1, 0, 15);
    }
  }
}

/**
 * v2.16.0 pearlsand glitter: soft diagonal pale-lavender ripples sprinkled with
 * white and magenta crystal grains so the dune reads at a glance.
 */
function drawPearlSandDetail(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const ripples = 2 + Math.floor(tileHash(tx, ty, 530) * 2);
  for (let i = 0; i < ripples; i += 1) {
    let px = 1 + Math.floor(tileHash(tx, ty, 540 + i) * 12);
    let py = 3 + Math.floor(tileHash(tx, ty, 550 + i) * 10);
    const length = 4 + Math.floor(tileHash(tx, ty, 560 + i) * 3);
    for (let step = 0; step < length; step += 1) {
      paint(
        ctx,
        step % 2 === 0
          ? 'rgba(216, 166, 207, 0.22)'
          : 'rgba(255, 245, 251, 0.26)',
        x + px,
        y + py,
        1,
        1,
      );
      px = clamp(px + 1, 0, 15);
      py = clamp(py - 1, 0, 15);
    }
  }
  const grains = 2 + Math.floor(tileHash(tx, ty, 570) * 2);
  for (let i = 0; i < grains; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 580 + i) * 13);
    const py = 1 + Math.floor(tileHash(tx, ty, 590 + i) * 13);
    paint(
      ctx,
      i === 0 ? 'rgba(255, 255, 255, 0.30)' : 'rgba(240, 171, 252, 0.24)',
      x + px,
      y + py,
      1,
      1,
    );
  }
}

/**
 * v2.17.0 Lihzahrd masonry grain: short dark chisel grooves and warm amber
 * mineral flecks that break up the red-brown brick without hiding the glyphs.
 */
function drawLihzahrdDetail(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const grooves = 2 + Math.floor(tileHash(tx, ty, 620) * 2);
  for (let i = 0; i < grooves; i += 1) {
    const px = 2 + Math.floor(tileHash(tx, ty, 630 + i) * 11);
    const py = 2 + Math.floor(tileHash(tx, ty, 640 + i) * 11);
    const length = 2 + Math.floor(tileHash(tx, ty, 650 + i) * 3);
    paint(ctx, 'rgba(58, 26, 14, 0.34)', x + px, y + py, length, 1);
    if (tileHash(tx, ty, 660 + i) > 0.5) {
      paint(ctx, 'rgba(200, 129, 60, 0.22)', x + px, y + py + 1, length, 1);
    }
  }
  const flecks = 1 + (tileHash(tx, ty, 670) > 0.5 ? 1 : 0);
  for (let i = 0; i < flecks; i += 1) {
    const px = 1 + Math.floor(tileHash(tx, ty, 680 + i) * 13);
    const py = 1 + Math.floor(tileHash(tx, ty, 690 + i) * 13);
    paint(
      ctx,
      i === 0 ? 'rgba(240, 201, 106, 0.30)' : 'rgba(217, 164, 65, 0.22)',
      x + px,
      y + py,
      1,
      1,
    );
  }
}

/**
 * Organic 2-3px tooth fringe along a horizontal transition plus broken
 * mortar/soil seams where different solid materials touch sideways.
 */
function drawCrossMaterialSeams(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tile: TileType,
  tx: number,
  ty: number,
  x: number,
  y: number,
): void {
  const above = tileAt(world, tx, ty - 1);
  if (
    above !== tile &&
    isSolidTileType(above) &&
    isFramableTerrainTile(above)
  ) {
    paint(ctx, 'rgba(0, 0, 0, 0.18)', x, y, TILE_SIZE, 1);
    const tint = seamTint(above);
    for (let px = 0; px < TILE_SIZE; px += 1) {
      const bite = tileHash(tx * TILE_SIZE + px, ty, 701);
      if (bite < 0.34) {
        continue;
      }
      const depth = 1 + Math.floor(tileHash(tx * TILE_SIZE + px, ty, 702) * 2);
      paint(ctx, tint, x + px, y, 1, depth);
      if (bite > 0.78) {
        paint(ctx, 'rgba(0, 0, 0, 0.20)', x + px, y + depth, 1, 1);
      }
    }
  }

  const left = tileAt(world, tx - 1, ty);
  if (
    left !== tile &&
    isSolidTileType(left) &&
    isFramableTerrainTile(left)
  ) {
    const gap = Math.floor(tileHash(tx, ty, 703) * 4);
    for (let py = 0; py < TILE_SIZE; py += 1) {
      if ((py + gap) % 4 === 0) {
        continue;
      }
      paint(ctx, 'rgba(8, 12, 18, 0.22)', x, y + py, 1, 1);
    }
  }

  const right = tileAt(world, tx + 1, ty);
  if (
    right !== tile &&
    isSolidTileType(right) &&
    isFramableTerrainTile(right)
  ) {
    const gap = Math.floor(tileHash(tx, ty, 704) * 4);
    for (let py = 0; py < TILE_SIZE; py += 1) {
      if ((py + gap) % 4 === 0) {
        continue;
      }
      paint(ctx, 'rgba(8, 12, 18, 0.22)', x + TILE_SIZE - 1, y + py, 1, 1);
    }
  }
}

/** Crisp 2-3px turf overhang hanging down an exposed side ledge. */
function drawSideTurfDrape(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  outlineHex: string,
  side: 'left' | 'right',
): void {
  const palette = turfPalette(tile);
  const length = 5 + Math.floor(
    tileHash(tx, ty, side === 'left' ? 801 : 811) * 3,
  );
  const edgeX = side === 'left' ? screenX : screenX + TILE_SIZE - 1;
  const inward = side === 'left' ? 1 : -1;

  for (let step = 0; step < length; step += 1) {
    const y = screenY + 1 + step;
    const width = 2 + (tileHash(tx, ty, 821 + step) > 0.5 ? 1 : 0);

    paint(ctx, outlineHex, edgeX, y, 1, 1);
    if (side === 'left') {
      paint(ctx, palette.mid, edgeX + 1, y, width, 1);
      paint(ctx, palette.bright, edgeX + 1, y, 1, 1);
      paint(ctx, palette.deep, edgeX + width, y, 1, 1);
    } else {
      paint(ctx, palette.mid, edgeX - width, y, width, 1);
      paint(ctx, palette.bright, edgeX - 1, y, 1, 1);
      paint(ctx, palette.deep, edgeX - width, y, 1, 1);
    }
  }

  const tipY = screenY + 1 + length;
  const tipX = edgeX + inward;
  paint(ctx, palette.deep, tipX, tipY, 1, 1);
  paint(ctx, palette.bright, tipX + inward, tipY, 1, 1);
}

/**
 * Organic green lip that creeps across an exposed dirt top when the dirt
 * touches neighbouring grass, so hill silhouettes blend automatically.
 */
function drawDirtGrassLip(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  fromLeft: boolean,
): void {
  const grass = TERRARIA_PALETTE.forest.grass;
  const width = 6 + Math.floor(
    tileHash(tx, ty, fromLeft ? 831 : 841) * 4,
  );

  for (let i = 0; i < width; i += 1) {
    if (i === width - 1 && tileHash(tx * TILE_SIZE + i, ty, 861) < 0.45) {
      continue;
    }

    const px = fromLeft ? screenX + i : screenX + TILE_SIZE - 1 - i;
    const depth = 2 + Math.floor(
      tileHash(tx * TILE_SIZE + i, ty, 851) * 2,
    );

    paint(ctx, grass.outline, px, screenY, 1, 1);
    paint(ctx, grass.base, px, screenY + 1, 1, depth - 1);
    if (tileHash(tx * TILE_SIZE + i, ty, 871) > 0.5) {
      paint(ctx, grass.highlight, px, screenY + 1, 1, 1);
    }
    paint(ctx, grass.shadow, px, screenY + depth, 1, 1);
  }
}

/**
 * Bakes deterministic material depth into a terrain tile: one of four tonal
 * variants, material-specific organic micro-details and soft seams where
 * different solid materials meet. Never touches `Math.random()`, so chunk
 * re-bakes remain pixel-identical.
 */
export function drawTerrariaTileMaterialDetail(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const tile = tileAt(world, tx, ty);
  if (!isFramableTerrainTile(tile)) {
    return;
  }

  const x = Math.round(screenX);
  const y = Math.round(screenY);

  if (MICRO_VARIATION_TILES.has(tile)) {
    const variant = Math.floor(tileHash(tx, ty, 301) * 4);
    const wash = materialWash(variant);
    if (wash !== null) {
      paint(ctx, wash, x, y, TILE_SIZE, TILE_SIZE);
    }

    if (isMineralDetailTile(tile)) {
      drawMineralDetail(ctx, tx, ty, x, y);
    } else if (isLoamDetailTile(tile)) {
      drawLoamDetail(ctx, tx, ty, x, y);
    } else if (isFrostDetailTile(tile)) {
      drawFrostDetail(ctx, tx, ty, x, y);
    } else if (tile === TileType.SandBlock) {
      drawSandRipples(ctx, tx, ty, x, y);
    } else if (tile === TileType.Pearlsand) {
      drawPearlSandDetail(ctx, tx, ty, x, y);
    } else if (tile === TileType.LihzahrdBrick) {
      drawLihzahrdDetail(ctx, tx, ty, x, y);
    }
  }

  drawCrossMaterialSeams(ctx, world, tile, tx, ty, x, y);
}

export function drawTerrariaTileFraming(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const tile = tileAt(world, tx, ty);
  if (isNonSolidTrapDecorationTile(tile)) {
    // Flat trap decorations keep their transparent upper half and hand-pixelled
    // plate edges; the solid framing pass must not outline them as bricks.
    return;
  }
  if (isOceanDecorationTile(tile)) {
    // Non-solid ocean decorations keep their transparent sprite silhouette:
    // never outline them like a solid brick, only add biome highlights.
    drawOceanDecorationAccents(ctx, tile, tx, ty, screenX, screenY);
    return;
  }
  if (!isFramableTerrainTile(tile)) {
    return;
  }

  // Material depth first, so exposed edge outlines read on top of it.
  drawTerrariaTileMaterialDetail(ctx, world, tx, ty, screenX, screenY);

  const mask = computeTileEdgeMask(world, tx, ty);
  const inner = computeTileInnerCornerMask(world, tx, ty);
  const right = screenX + TILE_SIZE - 1;
  const bottom = screenY + TILE_SIZE - 1;
  const outlineHex = getTileOutlineHex(tile);
  const ramp = getTileMaterialRamp(tile);
  const isForestGrass = tile === TileType.Grass;
  const topOutline = isForestGrass
    ? TERRARIA_PALETTE.forest.grass.outline
    : outlineHex;
  const lowerOutline = isForestGrass
    ? TERRARIA_PALETTE.forest.dirt.outline
    : outlineHex;

  // Material-specific 1px outer outlines only where the tile faces air.
  // Touching solid blocks never receive an artificial seam outline.
  if (mask.top) {
    paint(ctx, topOutline, screenX, screenY, TILE_SIZE, 1);
  }
  if (mask.bottom) {
    paint(ctx, lowerOutline, screenX, bottom, TILE_SIZE, 1);
  }
  if (mask.left) {
    if (isForestGrass && mask.top) {
      paint(ctx, topOutline, screenX, screenY, 1, 6);
      paint(ctx, lowerOutline, screenX, screenY + 6, 1, TILE_SIZE - 6);
    } else {
      paint(ctx, lowerOutline, screenX, screenY, 1, TILE_SIZE);
    }
  }
  if (mask.right) {
    if (isForestGrass && mask.top) {
      paint(ctx, topOutline, right, screenY, 1, 6);
      paint(ctx, lowerOutline, right, screenY + 6, 1, TILE_SIZE - 6);
    } else {
      paint(ctx, lowerOutline, right, screenY, 1, TILE_SIZE);
    }
  }

  // Exposed inner 1px bevels use the exact material ramp for Grass/Dirt/Stone.
  if (mask.top) {
    paint(
      ctx,
      ramp !== null ? ramp.highlight : 'rgba(255, 255, 255, 0.17)',
      screenX,
      screenY + 1,
      TILE_SIZE,
      1,
    );
  }
  if (mask.bottom) {
    paint(
      ctx,
      ramp !== null ? ramp.shadow : 'rgba(0, 0, 0, 0.22)',
      screenX,
      bottom - 1,
      TILE_SIZE,
      1,
    );
  }
  if (mask.left) {
    paint(
      ctx,
      ramp !== null ? ramp.highlight : 'rgba(255, 255, 255, 0.08)',
      screenX + 1,
      screenY,
      1,
      TILE_SIZE,
    );
  }
  if (mask.right) {
    paint(
      ctx,
      ramp !== null ? ramp.shadow : 'rgba(0, 0, 0, 0.14)',
      right - 1,
      screenY,
      1,
      TILE_SIZE,
    );
  }

  // Rounded outer corners: material outline pixel plus a 1px inner bevel.
  // We never clearRect here, so background walls stay intact.
  const cornerBevel = ramp !== null ? ramp.shadow : 'rgba(9, 13, 22, 0.30)';
  if (mask.top && mask.left) {
    paint(ctx, topOutline, screenX, screenY, 1, 1);
    paint(ctx, cornerBevel, screenX + 1, screenY + 1, 1, 1);
  }
  if (mask.top && mask.right) {
    paint(ctx, topOutline, right, screenY, 1, 1);
    paint(ctx, cornerBevel, right - 1, screenY + 1, 1, 1);
  }
  if (mask.bottom && mask.left) {
    paint(ctx, lowerOutline, screenX, bottom, 1, 1);
    paint(ctx, cornerBevel, screenX + 1, bottom - 1, 1, 1);
  }
  if (mask.bottom && mask.right) {
    paint(ctx, lowerOutline, right, bottom, 1, 1);
    paint(ctx, cornerBevel, right - 1, bottom - 1, 1, 1);
  }

  // Concave inner corners: a 1px recess pixel wraps stepped terrain and
  // cave openings so the outline reads continuously around the diagonal.
  if (inner.topLeft) {
    paint(ctx, outlineHex, screenX, screenY, 1, 1);
  }
  if (inner.topRight) {
    paint(ctx, outlineHex, right, screenY, 1, 1);
  }
  if (inner.bottomLeft) {
    paint(ctx, outlineHex, screenX, bottom, 1, 1);
  }
  if (inner.bottomRight) {
    paint(ctx, outlineHex, right, bottom, 1, 1);
  }

  // Hanging turf drapes down exposed side ledges of every grass material.
  if (
    tile === TileType.Grass ||
    tile === TileType.JungleGrass ||
    tile === TileType.CorruptGrass ||
    tile === TileType.Pearlgrass
  ) {
    const drapeOutline = isForestGrass
      ? TERRARIA_PALETTE.forest.grass.outline
      : outlineHex;
    if (mask.left) {
      drawSideTurfDrape(
        ctx,
        tile,
        tx,
        ty,
        screenX,
        screenY,
        drapeOutline,
        'left',
      );
    }
    if (mask.right) {
      drawSideTurfDrape(
        ctx,
        tile,
        tx,
        ty,
        screenX,
        screenY,
        drapeOutline,
        'right',
      );
    }
  }

  // Dirt exposed to air automatically grows a partial lip toward grass.
  if (
    tile === TileType.Dirt &&
    mask.top &&
    tileAt(world, tx, ty - 1) === TileType.Air
  ) {
    if (tileAt(world, tx - 1, ty) === TileType.Grass) {
      drawDirtGrassLip(ctx, tx, ty, screenX, screenY, true);
    }
    if (tileAt(world, tx + 1, ty) === TileType.Grass) {
      drawDirtGrassLip(ctx, tx, ty, screenX, screenY, false);
    }
  }

  if (mask.top) {
    if (
      tile === TileType.Grass ||
      tile === TileType.JungleGrass ||
      tile === TileType.CorruptGrass ||
      tile === TileType.Pearlgrass
    ) {
      drawTurfFringe(ctx, tile, tx, ty, screenX, screenY);
    } else if (tile === TileType.SnowBlock) {
      drawSnowCap(ctx, tx, ty, screenX, screenY);
    }
  }

  const aboveIsAir = tileAt(world, tx, ty - 1) === TileType.Air;
  if (mask.top && aboveIsAir && screenY >= 6) {
    drawSurfaceTufts(ctx, world, tile, tx, ty, screenX, screenY);
  }

  const belowIsAir = tileAt(world, tx, ty + 1) === TileType.Air;
  if (
    mask.bottom &&
    belowIsAir &&
    screenY + TILE_SIZE + 5 <= ctx.canvas.height
  ) {
    drawCeilingDecorations(ctx, tile, tx, ty, screenX, screenY);
  }
}

/* -------------------------------------------------------------------------- */
/* Tree biome selection                                                       */
/* -------------------------------------------------------------------------- */

function groundTileBelow(world: WorldData, tx: number, ty: number): TileType {
  const limit = Math.min(world.height - 1, ty + 16);
  for (let y = ty + 1; y <= limit; y += 1) {
    const tile = tileAt(world, tx, y);
    if (tile !== TileType.TreeTrunk && tile !== TileType.TreeLeaves) {
      return tile;
    }
  }
  return TileType.Air;
}

export function getTreeBiomeStyle(
  world: WorldData,
  tx: number,
  ty: number,
): TreeBiomeStyle {
  const ground = groundTileBelow(world, tx, ty);
  if (ground === TileType.SnowBlock || ground === TileType.IceBlock) {
    return 'snow';
  }
  if (ground === TileType.JungleGrass || ground === TileType.MudBlock) {
    return 'jungle';
  }
  if (ground === TileType.CorruptGrass || ground === TileType.Ebonstone) {
    return 'corruption';
  }

  const biome = getBiomeAtTile(world, tx, ty);
  switch (biome) {
    case 'snow':
    case 'underground_snow':
      return 'snow';
    case 'jungle':
    case 'underground_jungle':
      return 'jungle';
    case 'corruption':
    case 'underground_corruption':
      return 'corruption';
    case 'desert':
    case 'underground_desert':
    case 'forest':
    default:
      return 'forest';
  }
}

/* -------------------------------------------------------------------------- */
/* Trunk rendering                                                            */
/* -------------------------------------------------------------------------- */

interface BarkPalette {
  outline: string;
  dark: string;
  base: string;
  mid: string;
  light: string;
  highlight: string;
  accent: string;
}

function barkPalette(style: TreeBiomeStyle): BarkPalette {
  switch (style) {
    case 'snow':
      return {
        outline: '#12222b',
        dark: '#3d3227',
        base: '#544635',
        mid: '#6b5842',
        light: '#8d7a63',
        highlight: '#cbd5e1',
        accent: '#e0f2fe',
      };
    case 'jungle':
      return {
        outline: '#13200f',
        dark: '#2f1e12',
        base: '#4b3320',
        mid: '#6b4a2a',
        light: '#8f6a3d',
        highlight: '#b98a55',
        accent: '#34d399',
      };
    case 'corruption':
      return {
        outline: '#150a22',
        dark: '#241035',
        base: '#38204f',
        mid: '#4b2b68',
        light: '#6b3f8f',
        highlight: '#8b5cf6',
        accent: '#c084fc',
      };
    case 'forest':
    default:
      return {
        outline: '#1c110a',
        dark: '#3d2414',
        base: '#5d3a1e',
        mid: '#7a4f29',
        light: '#96643a',
        highlight: '#b9855a',
        accent: '#4ade80',
      };
  }
}

function drawRootFlares(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  palette: BarkPalette,
): void {
  const baseY = screenY + TILE_SIZE;

  // Wide dark silhouette, stepping out from 10px trunk to the full 16px base.
  paint(ctx, palette.outline, screenX + 4, baseY - 6, 8, 1);
  paint(ctx, palette.outline, screenX + 2, baseY - 5, 12, 1);
  paint(ctx, palette.outline, screenX + 1, baseY - 4, 14, 1);
  paint(ctx, palette.outline, screenX, baseY - 3, TILE_SIZE, 2);
  paint(ctx, palette.outline, screenX, baseY - 1, TILE_SIZE, 1);

  // Bark body inside the roots.
  paint(ctx, palette.base, screenX + 4, baseY - 5, 8, 2);
  paint(ctx, palette.mid, screenX + 3, baseY - 3, 10, 1);
  paint(ctx, palette.light, screenX + 2, baseY - 2, 12, 1);
  paint(ctx, palette.dark, screenX + 1, baseY - 1, 14, 1);

  // Splayed leg tips keep a soft organic silhouette.
  paint(ctx, palette.base, screenX + 1, baseY - 4, 2, 1);
  paint(ctx, palette.base, screenX + 13, baseY - 4, 2, 1);
  paint(ctx, palette.dark, screenX + 1, baseY - 3, 2, 1);
  paint(ctx, palette.dark, screenX + 13, baseY - 3, 2, 1);

  // Moss / snow / jungle specks anchoring the tree into the ground.
  for (let i = 0; i < 4; i += 1) {
    const mx = screenX + 1 + Math.floor(tileHash(tx, ty, 610 + i) * 14);
    const my = baseY - 5 + Math.floor(tileHash(tx, ty, 620 + i) * 4);
    paint(ctx, palette.accent, mx, my, 1, 1);
  }
}

function drawSideStub(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
  goLeft: boolean,
  palette: BarkPalette,
): void {
  const anchorX = goLeft ? screenX + 3 : screenX + 12;
  const baseY = screenY + 5 + Math.floor(tileHash(tx, ty, 641) * 6);
  const length = 3 + Math.floor(tileHash(tx, ty, 642) * 2);

  for (let step = 0; step < length; step += 1) {
    const xx = anchorX + (goLeft ? -step : step);
    const yy = baseY - Math.floor(step / 2);
    paint(ctx, palette.outline, xx, yy - 1, 1, 3);
    paint(ctx, palette.base, xx, yy, 1, 1);
    if (step === length - 1) {
      const leafX = goLeft
        ? Math.max(screenX, xx - 1)
        : Math.min(screenX + TILE_SIZE - 1, xx);
      paint(ctx, palette.accent, leafX, yy - 2, 1, 1);
      paint(ctx, palette.accent, leafX + (goLeft ? 1 : -1), yy - 1, 1, 1);
    }
  }
}

export function drawTerrariaTreeTrunkTile(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const style = getTreeBiomeStyle(world, tx, ty);
  const palette = barkPalette(style);
  const x0 = screenX + 3;
  const width = 10;

  // 10px wide trunk with crisp 1px dark outer borders.
  paint(ctx, palette.outline, x0, screenY, 1, TILE_SIZE);
  paint(ctx, palette.outline, x0 + width - 1, screenY, 1, TILE_SIZE);
  paint(ctx, palette.base, x0 + 1, screenY, width - 2, TILE_SIZE);

  // Sunlit left bark and shaded right bark.
  paint(ctx, palette.highlight, x0 + 1, screenY, 1, TILE_SIZE);
  paint(ctx, palette.light, x0 + 2, screenY, 1, TILE_SIZE);
  paint(ctx, palette.dark, x0 + width - 2, screenY, 1, TILE_SIZE);

  // Broken vertical grain striations, deterministically varied per tile.
  for (let column = 3; column <= 7; column += 1) {
    let y = Math.floor(tileHash(tx, ty, 650 + column) * 2);
    while (y < TILE_SIZE) {
      const segment = 2 + Math.floor(tileHash(tx, ty, 660 + column + y) * 4);
      const color =
        tileHash(tx, ty, 670 + column + y) > 0.55
          ? palette.mid
          : palette.dark;
      paint(ctx, color, x0 + column, screenY + y, 1, Math.min(segment, TILE_SIZE - y));
      y += segment + 1 + Math.floor(tileHash(tx, ty, 680 + y) * 3);
    }
  }

  // Occasional bark knot.
  if (tileHash(tx, ty, 691) > 0.68) {
    const kx = x0 + 3 + Math.floor(tileHash(tx, ty, 692) * 4);
    const ky = screenY + 3 + Math.floor(tileHash(tx, ty, 693) * 9);
    paint(ctx, palette.outline, kx, ky, 2, 2);
    paint(ctx, palette.light, kx + 1, ky, 1, 1);
  }

  const below = tileAt(world, tx, ty + 1);
  if (below !== TileType.TreeTrunk && isSolidTileType(below)) {
    drawRootFlares(ctx, tx, ty, screenX, screenY, palette);
  }

  const leftAir = tileAt(world, tx - 1, ty) === TileType.Air;
  const rightAir = tileAt(world, tx + 1, ty) === TileType.Air;
  if ((leftAir || rightAir) && tileHash(tx, ty, 631) < 0.35) {
    const goLeft = leftAir && (!rightAir || tileHash(tx, ty, 632) > 0.5);
    drawSideStub(ctx, tx, ty, screenX, screenY, goLeft, palette);
  }
}

/* -------------------------------------------------------------------------- */
/* Canopy detection                                                           */
/* -------------------------------------------------------------------------- */

function hasTrunkNear(world: WorldData, tx: number, ty: number): boolean {
  for (let dy = 0; dy <= 3; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (tileAt(world, tx + dx, ty + dy) === TileType.TreeTrunk) {
        return true;
      }
    }
  }
  return false;
}

function isCanonicalOrphanLeaf(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  return (
    tileAt(world, tx - 1, ty) !== TileType.TreeLeaves &&
    tileAt(world, tx, ty - 1) !== TileType.TreeLeaves
  );
}

function measureTrunkHeight(
  world: WorldData,
  tx: number,
  topTy: number,
): number {
  let height = 0;
  for (let y = topTy; y < world.height && height < 64; y += 1) {
    if (tileAt(world, tx, y) !== TileType.TreeTrunk) {
      break;
    }
    height += 1;
  }
  return Math.max(1, height);
}

export function detectTreeCanopies(
  world: WorldData,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
): TreeCanopyCluster[] {
  const clusters: TreeCanopyCluster[] = [];
  const seen = new Set<string>();

  const minTx = clamp(startTx - 3, 0, world.width - 1);
  const maxTx = clamp(endTx + 3, 0, world.width - 1);
  const minTy = clamp(startTy - 3, 0, world.height - 1);
  const maxTy = clamp(endTy + 3, 0, world.height - 1);

  // Primary crowns: a trunk whose tile above is the crown-center leaves tile.
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tileAt(world, tx, ty) !== TileType.TreeTrunk) {
        continue;
      }
      if (tileAt(world, tx, ty - 1) !== TileType.TreeLeaves) {
        continue;
      }
      const key = `${tx},${ty - 1}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      clusters.push({
        anchorTx: tx,
        anchorTy: ty - 1,
        style: getTreeBiomeStyle(world, tx, ty),
        heightTiles: measureTrunkHeight(world, tx, ty),
        seed:
          Math.floor(tileHash(tx, ty, 901) * 100000) + tx * 131 + ty * 17,
      });
    }
  }

  // Fallback orphan leaves: hand-placed / chopped trees still get a tuft.
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tileAt(world, tx, ty) !== TileType.TreeLeaves) {
        continue;
      }
      if (hasTrunkNear(world, tx, ty)) {
        continue;
      }
      if (!isCanonicalOrphanLeaf(world, tx, ty)) {
        continue;
      }
      const key = `${tx},${ty}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      clusters.push({
        anchorTx: tx,
        anchorTy: ty,
        style: getTreeBiomeStyle(world, tx, ty),
        heightTiles: 1,
        seed: Math.floor(tileHash(tx, ty, 902) * 100000) + tx * 131 + ty * 17,
      });
    }
  }

  return clusters;
}

/* -------------------------------------------------------------------------- */
/* Canopy rendering                                                           */
/* -------------------------------------------------------------------------- */

interface CanopyPalette {
  outline: string;
  deep: string;
  mid: string;
  midAlt: string;
  bright: string;
  spark: string;
}

function canopyPalette(style: TreeBiomeStyle): CanopyPalette {
  switch (style) {
    case 'snow':
      return {
        outline: '#07211b',
        deep: '#0f3b32',
        mid: '#155e4c',
        midAlt: '#1e7a5f',
        bright: '#3fae8e',
        spark: '#f1f5f9',
      };
    case 'jungle':
      return {
        outline: '#03291f',
        deep: '#064e3b',
        mid: '#047857',
        midAlt: '#10b981',
        bright: '#34d399',
        spark: '#a7f3d0',
      };
    case 'corruption':
      return {
        outline: '#140a20',
        deep: '#1e1038',
        mid: '#3b1d6a',
        midAlt: '#6b21a8',
        bright: '#a855f7',
        spark: '#e9d5ff',
      };
    case 'forest':
    default:
      return {
        outline: '#0d2818',
        deep: '#14532d',
        mid: '#15803d',
        midAlt: '#1e9c49',
        bright: '#4ade80',
        spark: '#86efac',
      };
  }
}

/**
 * Multiplies a `#rrggbb` color by `lightFactor` while shifting it gently
 * toward cool moon-blue once the light drops below torch-lit range, so night
 * foliage keeps its hue instead of flattening into grey.
 */
function shadeHex(hex: string, lightFactor: number): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex;
  if (raw.length !== 6) {
    return hex;
  }
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return hex;
  }
  const factor = clamp(lightFactor, 0, 1);
  // `lightFactor = 0.20 + 0.80 * light`, so 0.56 maps back to light 0.45.
  const nightMix = factor < 0.56 ? clamp((0.56 - factor) / 0.56, 0, 1) : 0;
  const shadedR = Math.round(r * factor * (1 - nightMix * 0.22));
  const shadedG = Math.round(g * factor * (1 - nightMix * 0.1));
  const shadedB = Math.round(
    clamp(b * factor * (1 + nightMix * 0.3) + 10 * nightMix, 0, 255),
  );
  const channel = (value: number): string =>
    clamp(Math.round(value), 0, 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(shadedR)}${channel(shadedG)}${channel(shadedB)}`;
}

function shadeCanopyPalette(
  palette: CanopyPalette,
  lightFactor: number,
): CanopyPalette {
  return {
    outline: shadeHex(palette.outline, lightFactor),
    deep: shadeHex(palette.deep, lightFactor),
    mid: shadeHex(palette.mid, lightFactor),
    midAlt: shadeHex(palette.midAlt, lightFactor),
    bright: shadeHex(palette.bright, lightFactor),
    spark: shadeHex(palette.spark, lightFactor),
  };
}

const PUFF_SHAPE: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0.42, 0.3, 0.3],
  [-0.19, 0.5, 0.23, 0.26],
  [0.19, 0.48, 0.24, 0.27],
  [-0.06, 0.26, 0.21, 0.2],
  [0.1, 0.3, 0.18, 0.19],
  [-0.27, 0.38, 0.13, 0.16],
  [0.28, 0.36, 0.12, 0.15],
  [0, 0.68, 0.19, 0.22],
];

type CanopyKind = 'oak' | 'jungle' | 'corrupt';

/**
 * Renders a crown as a union of stepped pixel puffs. Every row is painted with
 * integer `fillRect` spans: no gradients, no `arc()`, no anti-aliasing.
 */
function drawPuffCanopy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  width: number,
  height: number,
  seed: number,
  palette: CanopyPalette,
  kind: CanopyKind,
  lightFactor: number,
): void {
  const lefts = new Array<number>(height).fill(Number.POSITIVE_INFINITY);
  const rights = new Array<number>(height).fill(Number.NEGATIVE_INFINITY);
  const jitterScale = kind === 'corrupt' ? 0.17 : kind === 'jungle' ? 0.11 : 0.08;
  const sunlitGold = shadeHex('#fde68a', lightFactor);
  const sunlitCore = shadeHex('#fef9c3', lightFactor);

  for (let i = 0; i < PUFF_SHAPE.length; i += 1) {
    const shape = PUFF_SHAPE[i];
    const [xRatio, yRatio, rxRatio, ryRatio] = shape;
    const pcx =
      cx +
      (xRatio + (tileHash(seed, i * 7 + 1, 61) - 0.5) * jitterScale) * width;
    // Local canopy-space Y: `topY` is applied only when the row is painted.
    const pcy =
      (yRatio + (tileHash(seed, i * 7 + 2, 62) - 0.5) * jitterScale * 0.7) *
      height;
    const prx = Math.max(
      3,
      rxRatio * width * (1 + (tileHash(seed, i * 7 + 3, 63) - 0.5) * 0.2),
    );
    const pry = Math.max(
      3,
      ryRatio * height * (1 + (tileHash(seed, i * 7 + 4, 64) - 0.5) * 0.2),
    );

    const startRow = Math.max(0, Math.floor(pcy - pry));
    const endRow = Math.min(height - 1, Math.ceil(pcy + pry));
    for (let row = startRow; row <= endRow; row += 1) {
      const normalized = (row - pcy) / pry;
      if (normalized <= -1 || normalized >= 1) {
        continue;
      }
      const half = prx * Math.sqrt(1 - normalized * normalized);
      lefts[row] = Math.min(lefts[row], pcx - half);
      rights[row] = Math.max(rights[row], pcx + half);
    }
  }

  // Oak crowns gain two extra shoulder lobes for the rounder, fuller profile
  // of a mature Terraria forest tree.
  if (kind === 'oak') {
    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? -1 : 1;
      const lobeCx =
        cx + side * width * (0.26 + tileHash(seed, i, 141) * 0.06);
      const lobeCy = height * (0.34 + tileHash(seed, i, 142) * 0.18);
      const lobeRx = width * (0.16 + tileHash(seed, i, 143) * 0.04);
      const lobeRy = height * (0.17 + tileHash(seed, i, 144) * 0.05);
      const lobeStart = Math.max(0, Math.floor(lobeCy - lobeRy));
      const lobeEnd = Math.min(height - 1, Math.ceil(lobeCy + lobeRy));
      for (let row = lobeStart; row <= lobeEnd; row += 1) {
        const normalized = (row - lobeCy) / lobeRy;
        if (normalized <= -1 || normalized >= 1) {
          continue;
        }
        const half = lobeRx * Math.sqrt(1 - normalized * normalized);
        lefts[row] = Math.min(lefts[row], lobeCx - half);
        rights[row] = Math.max(rights[row], lobeCx + half);
      }
    }
  }

  for (let row = 0; row < height; row += 1) {
    const rawLeft = lefts[row];
    const rawRight = rights[row];
    if (!Number.isFinite(rawLeft) || !Number.isFinite(rawRight)) {
      continue;
    }
    const left = Math.floor(rawLeft);
    const right = Math.ceil(rawRight);
    const y = topY + row;
    const span = right - left + 1;

    // 1px dark silhouette.
    paint(ctx, palette.outline, left - 1, y, span + 2, 1);
    if (span <= 2) {
      continue;
    }

    // Deep shaded canopy base.
    paint(ctx, palette.deep, left, y, span, 1);
    if (span <= 4) {
      continue;
    }

    // Rich mid foliage body with a terraced top.
    paint(ctx, palette.mid, left + 2, y, span - 3, 1);
    if (row < height * 0.22) {
      paint(
        ctx,
        palette.midAlt,
        left + 2,
        y,
        Math.max(1, Math.floor((span - 3) * 0.72)),
        1,
      );
    }

    // Oak crowns layer mid-green clusters over the body so they never read as
    // a flat blob, with a narrow sunlit crest on the upper-left of each clump.
    if (kind === 'oak' && row > height * 0.2 && row < height * 0.64) {
      const clusterX = left + 3 + Math.floor(tileHash(seed, row, 68) * 3);
      const clusterWidth = Math.max(3, Math.floor((span - 4) * 0.36));
      paint(ctx, palette.midAlt, clusterX, y, clusterWidth, 1);
      if (clusterWidth > 5 && tileHash(seed, row, 69) > 0.45) {
        paint(ctx, palette.bright, clusterX + 1, y, clusterWidth - 2, 1);
      }
    }

    // Shaded underside layer.
    if (row > height * 0.64) {
      paint(ctx, palette.deep, left + 2, y, span - 3, 1);
      if (row > height * 0.78) {
        paint(ctx, palette.outline, left + 3, y, span - 5, 1);
      }
    }

    // Dappled pixel leaf texture.
    for (let x = left + 3; x < right - 2; x += 3) {
      const texture = tileHash(seed, row * 257 + x, 67);
      if (texture > 0.74) {
        paint(ctx, palette.spark, x, y, 1, 1);
      } else if (texture > 0.6) {
        paint(ctx, palette.bright, x, y, 1, 1);
      } else if (texture < 0.12) {
        paint(ctx, palette.deep, x, y, 1, 1);
      }
    }
  }

  // Sunlit upper-left crown clusters.
  for (let i = 0; i < 5; i += 1) {
    const row = Math.round(height * (0.13 + i * 0.055));
    if (row < 1 || row >= height) {
      continue;
    }
    const rawLeft = lefts[row];
    const rawRight = rights[row];
    if (!Number.isFinite(rawLeft) || !Number.isFinite(rawRight)) {
      continue;
    }
    const left = Math.ceil(rawLeft) + 2;
    const right = Math.floor(rawRight) - 2;
    if (right - left < 5) {
      continue;
    }
    const wanted =
      cx - width * 0.2 + tileHash(seed, i, 71) * width * 0.2;
    const hx = clamp(Math.round(wanted), left, right - 3);
    if (kind === 'oak') {
      // Warm gold dapples catch the sun on the upper-left of the oak crown.
      paint(ctx, sunlitGold, hx, topY + row, 4, 1);
      paint(ctx, sunlitCore, hx + 1, topY + row, 2, 1);
    } else {
      paint(ctx, palette.bright, hx, topY + row, 3, 1);
      paint(ctx, palette.spark, hx + 1, topY + row, 1, 1);
    }
  }

  // Tiered ledges give the jungle crown its broad rainforest silhouette.
  if (kind === 'jungle') {
    for (let band = 0; band < 3; band += 1) {
      const row = Math.floor(height * (0.44 + band * 0.16));
      const rawLeft = lefts[row];
      const rawRight = rights[row];
      if (!Number.isFinite(rawLeft) || !Number.isFinite(rawRight)) {
        continue;
      }
      const left = Math.floor(rawLeft) + 2;
      const right = Math.ceil(rawRight) - 2;
      if (right - left > 8) {
        paint(ctx, palette.deep, left, topY + row, right - left + 1, 1);
        paint(ctx, palette.bright, left + 2, topY + row, 5, 1);
      }
    }
  }

  // Soft scalloped leaf clusters tucked flush against the lower canopy edge,
  // so the underside reads as lush Terraria foliage rather than thin drips.
  // `PUFF_SHAPE` bottoms out around 0.86..0.90 * height, so anchoring the
  // scallops to the canvas bottom would leave them floating in mid-air. Find
  // the lowest solid canopy row that actually covers each scallop instead.
  const spread = width * 0.74;
  const scallopCount = 6;
  for (let i = 0; i < scallopCount; i += 1) {
    const progress = (i + 0.5) / scallopCount;
    const bumpWidth = 3 + Math.floor(tileHash(seed, i, 92) * 3);
    const bumpHeight = 2 + Math.floor(tileHash(seed, i, 93) * 2);
    const px =
      cx -
      Math.round(spread / 2) +
      Math.round(progress * spread) +
      Math.round((tileHash(seed, i, 91) - 0.5) * 2);
    const centerPx = px + bumpWidth * 0.5;
    let anchorRow = -1;
    for (let row = height - 1; row >= 0; row -= 1) {
      const left = lefts[row];
      const right = rights[row];
      if (
        Number.isFinite(left) &&
        Number.isFinite(right) &&
        left <= centerPx &&
        centerPx <= right
      ) {
        anchorRow = row;
        break;
      }
    }
    if (anchorRow < 0) {
      for (let row = height - 1; row >= 0; row -= 1) {
        if (Number.isFinite(lefts[row]) && Number.isFinite(rights[row])) {
          anchorRow = row;
          break;
        }
      }
    }
    if (anchorRow < 0) {
      anchorRow = Math.round(height * 0.84);
    }
    const py = topY + Math.max(0, anchorRow - 1);

    // Clean dark silhouette, then the shaded interior leaf body.
    paint(ctx, palette.outline, px, py, bumpWidth, bumpHeight);
    paint(
      ctx,
      palette.deep,
      px + 1,
      py,
      Math.max(1, bumpWidth - 2),
      Math.max(1, bumpHeight - 1),
    );
    paint(
      ctx,
      palette.mid,
      px + 1,
      py,
      Math.max(1, bumpWidth - 3),
      1,
    );
    if (bumpWidth > 3 && tileHash(seed, i, 95) > 0.5) {
      paint(ctx, palette.bright, px + 1, py + 1, 1, 1);
    }
  }
}

interface PineTierColors {
  edge: string;
  deep: string;
  mid: string;
}

function drawPineTier(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  halfWidth: number,
  tierHeight: number,
  seed: number,
  tierIndex: number,
  colors: PineTierColors,
  lightFactor: number,
): void {
  const top = baseY - tierHeight;
  const snowBright = shadeHex('#f8fafc', lightFactor);
  const snowCool = shadeHex('#bae6fd', lightFactor);
  const snowSoft = shadeHex('#f1f5f9', lightFactor);
  const snowShadow = shadeHex('#cbd5e1', lightFactor);
  const snowDim = shadeHex('#e2e8f0', lightFactor);
  for (let row = 0; row < tierHeight; row += 1) {
    const progress = tierHeight <= 1 ? 1 : row / (tierHeight - 1);
    let half = Math.round(2 + (halfWidth - 2) * progress);
    if (tileHash(seed, tierIndex * 101 + row, 7) > 0.6) {
      half += 1;
    }
    const y = top + row;
    const left = cx - half;
    const right = cx + half;

    paint(ctx, colors.edge, left - 1, y, half * 2 + 3, 1);
    paint(ctx, colors.deep, left, y, half * 2 + 1, 1);
    if (half > 2) {
      paint(ctx, colors.mid, left + 1, y, half * 2 - 1, 1);
    }

    // Snowdrifts hug the upper boughs and the sunlit left slope.
    if (row < 3) {
      const capHalf = Math.max(1, Math.round(half * 0.62) - row);
      paint(ctx, snowBright, cx - capHalf, y, capHalf * 2 + 1, 1);
      paint(ctx, snowCool, cx - capHalf, y + 1, capHalf * 2 + 1, 1);
    } else {
      paint(ctx, snowSoft, left + 1, y, 2 + (row % 2), 1);
      paint(ctx, snowShadow, left + 3, y, 2, 1);
      if (half > 6) {
        paint(ctx, snowDim, right - 3, y, 2, 1);
      }
    }

    // Cool shaded right edge.
    paint(ctx, colors.edge, right, y, 1, 1);

    // Cute dripping branch tips.
    if (row > 3 && row % 5 === 0) {
      paint(ctx, colors.deep, left + 1, y + 2, 1, 2);
      paint(ctx, colors.deep, right - 1, y + 2, 1, 2);
    }
  }
}

function drawJungleVines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  width: number,
  height: number,
  seed: number,
  nowMs: number,
  lightFactor: number,
): void {
  const vineDeep = shadeHex('#15803d', lightFactor);
  const vineMid = shadeHex('#22c55e', lightFactor);
  const vineBright = shadeHex('#4ade80', lightFactor);
  const vineSpark = shadeHex('#86efac', lightFactor);
  for (let i = 0; i < 6; i += 1) {
    const vx =
      cx +
      Math.round((tileHash(seed, i, 71) * 2 - 1) * width * 0.42);
    const length = 8 + Math.floor(tileHash(seed, i, 72) * 15);
    const startY =
      topY + Math.round(height * (0.68 + tileHash(seed, i, 73) * 0.2));

    for (let step = 0; step < length; step += 1) {
      const xx =
        vx +
        Math.round(
          Math.sin(nowMs * 0.0012 + seed * 0.37 + i + step * 0.22) * 1.2,
        );
      paint(
        ctx,
        step % 4 === 0 ? vineMid : vineDeep,
        xx,
        startY + step,
        1,
        1,
      );
      if (step > 2 && step % 4 === 2) {
        paint(ctx, vineBright, xx + 1, startY + step, 1, 1);
      }
      if (step > 4 && step % 7 === 3) {
        paint(ctx, vineSpark, xx - 1, startY + step, 1, 1);
      }
    }
  }
}

function drawCorruptionBranches(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  width: number,
  height: number,
  seed: number,
  palette: CanopyPalette,
): void {
  for (let i = 0; i < 6; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    let x =
      cx + Math.round((tileHash(seed, i, 81) - 0.5) * width * 0.7);
    let y =
      topY + Math.round(height * (0.14 + tileHash(seed, i, 82) * 0.44));
    const length = 6 + Math.floor(tileHash(seed, i, 83) * 8);

    for (let step = 0; step < length; step += 1) {
      x += side;
      if (step % 3 === 0) {
        y -= 1;
      }
      paint(ctx, palette.outline, x, y, 1, 2);
      paint(ctx, palette.mid, x, y + 1, 1, 1);
      if (step === length - 1 || step === length - 2) {
        paint(ctx, palette.midAlt, x, y, 1, 1);
      }
    }
    paint(ctx, palette.bright, x, y - 1, 2, 1);
    paint(ctx, palette.spark, x + side, y - 2, 1, 1);
  }

  // Thorny silhouette bumps.
  for (let i = 0; i < 10; i += 1) {
    const tx = cx + Math.round((tileHash(seed, i, 84) * 2 - 1) * width * 0.4);
    const ty = topY + Math.round(tileHash(seed, i, 85) * height * 0.8);
    paint(ctx, palette.outline, tx, ty, 1, 2);
    if (tileHash(seed, i, 86) > 0.6) {
      paint(ctx, palette.bright, tx, ty - 1, 1, 1);
    }
  }
}

export function drawTerrariaTreeCanopies(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const clusters = detectTreeCanopies(
    state.world,
    startTx,
    endTx,
    startTy,
    endTy,
  );

  for (const cluster of clusters) {
    const sway = Math.round(
      Math.sin(nowMs * 0.0014 + cluster.seed * 6.28) * 1.3,
    );
    const cx = cluster.anchorTx * TILE_SIZE + TILE_SIZE / 2 + sway;
    const bottomY = cluster.anchorTy * TILE_SIZE + TILE_SIZE + 8;
    const boost = clamp((cluster.heightTiles - 10) * 0.6, 0, 8);
    const light = sampleCombinedTileLight(
      state,
      cluster.anchorTx,
      Math.max(0, cluster.anchorTy - 1),
    );
    const lightFactor = 0.20 + 0.80 * clamp(light, 0, 1);
    const palette = shadeCanopyPalette(
      canopyPalette(cluster.style),
      lightFactor,
    );

    if (cluster.style === 'snow') {
      const width = Math.round(44 + boost * 0.9);
      const height = Math.round(54 + boost);
      const topY = bottomY - height;
      const tiers: [PineTierColors, PineTierColors, PineTierColors] = [
        { edge: palette.outline, deep: palette.deep, mid: palette.mid },
        { edge: palette.deep, deep: palette.mid, mid: palette.midAlt },
        { edge: palette.mid, deep: palette.midAlt, mid: palette.bright },
      ];

      drawPineTier(
        ctx,
        cx,
        bottomY,
        Math.round(width * 0.5),
        Math.round(height * 0.44),
        cluster.seed,
        0,
        tiers[0],
        lightFactor,
      );
      drawPineTier(
        ctx,
        cx,
        bottomY - Math.round(height * 0.3),
        Math.round(width * 0.36),
        Math.round(height * 0.4),
        cluster.seed,
        1,
        tiers[1],
        lightFactor,
      );
      drawPineTier(
        ctx,
        cx,
        bottomY - Math.round(height * 0.58),
        Math.round(width * 0.24),
        Math.round(height * 0.43),
        cluster.seed,
        2,
        tiers[2],
        lightFactor,
      );

      // Crisp snow-capped apex.
      paint(ctx, shadeHex('#f8fafc', lightFactor), cx - 2, topY + 1, 5, 1);
      paint(ctx, shadeHex('#bae6fd', lightFactor), cx - 1, topY + 2, 3, 1);
    } else if (cluster.style === 'jungle') {
      const width = Math.round(64 + boost * 1.1);
      const height = Math.round(47 + boost * 0.6);
      const topY = bottomY - height;
      drawPuffCanopy(
        ctx,
        cx,
        topY,
        width,
        height,
        cluster.seed,
        palette,
        'jungle',
        lightFactor,
      );
      drawJungleVines(
        ctx,
        cx,
        topY,
        width,
        height,
        cluster.seed,
        nowMs,
        lightFactor,
      );
    } else if (cluster.style === 'corruption') {
      const width = Math.round(48 + boost * 0.8);
      const height = Math.round(42 + boost * 0.6);
      const topY = bottomY - height;
      drawPuffCanopy(
        ctx,
        cx,
        topY,
        width,
        height,
        cluster.seed,
        palette,
        'corrupt',
        lightFactor,
      );
      drawCorruptionBranches(
        ctx,
        cx,
        topY,
        width,
        height,
        cluster.seed,
        palette,
      );
    } else {
      const width = Math.round(58 + boost);
      const height = Math.round(46 + boost * 0.6);
      const topY = bottomY - height;
      drawPuffCanopy(
        ctx,
        cx,
        topY,
        width,
        height,
        cluster.seed,
        palette,
        'oak',
        lightFactor,
      );
    }
  }
}
