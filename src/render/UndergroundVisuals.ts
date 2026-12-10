import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { EnemyEntity, GameState, WorldData } from '../types';
import { getGraphicsSettings } from './GraphicsSettings';
import { getBiomeAtTile } from './parallax';
import { hexToRgba, TERRARIA_PALETTE } from './TerrariaPalette';

/** Ore / treasure tiles revealed by the Spelunker buff. */
const SPELUNKER_TREASURE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.GoldOre,
  TileType.GemOre,
  TileType.CopperOre,
  TileType.IronOre,
  TileType.DemoniteOre,
  TileType.MythrilOre,
  TileType.AdamantiteOre,
  TileType.LifeCrystal,
  TileType.ChestTile,
  TileType.CavePot,
  TileType.Hellstone,
]);

/** Deep-cavern transition depth below the local surface height. */
const DEEP_CAVERN_DEPTH = 28;

/** Stable deterministic hash in 0..1 for a tile, salt and speck index. */
function cavernHash(tx: number, ty: number, salt: number): number {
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

function fill(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function isInsideMushroomZone(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  const zones = world.mushroomZones;
  if (zones === undefined) {
    return false;
  }
  for (const zone of zones) {
    if (
      tx >= zone.minTx &&
      tx <= zone.maxTx &&
      ty >= zone.minTy &&
      ty <= zone.maxTy
    ) {
      return true;
    }
  }
  return false;
}

function localSurface(world: WorldData, tx: number): number {
  const height = world.surfaceHeights[tx];
  if (height !== undefined && Number.isFinite(height)) {
    return height;
  }
  return Math.floor(world.height * 0.38);
}

/* -------------------------------------------------------------------------- */
/* 2.5D cavern contact ambient occlusion                                      */
/* -------------------------------------------------------------------------- */

/** True when the foreground tile at `(tx, ty)` is a solid block. */
function isSolidForegroundBlock(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return false;
  }
  const tile = world.tiles[ty * world.width + tx] as TileType;
  return TILE_DEFS[tile].solid;
}

/**
 * Pure contact mask for one wall tile: each flag is true when the matching
 * cardinal or diagonal neighbour is a solid foreground block.
 */
export function computeContactAOMask(
  world: WorldData,
  tx: number,
  ty: number,
): {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
  topLeft: boolean;
  topRight: boolean;
  bottomLeft: boolean;
  bottomRight: boolean;
} {
  return {
    top: isSolidForegroundBlock(world, tx, ty - 1),
    bottom: isSolidForegroundBlock(world, tx, ty + 1),
    left: isSolidForegroundBlock(world, tx - 1, ty),
    right: isSolidForegroundBlock(world, tx + 1, ty),
    topLeft: isSolidForegroundBlock(world, tx - 1, ty - 1),
    topRight: isSolidForegroundBlock(world, tx + 1, ty - 1),
    bottomLeft: isSolidForegroundBlock(world, tx - 1, ty + 1),
    bottomRight: isSolidForegroundBlock(world, tx + 1, ty + 1),
  };
}

/**
 * Clamped contact-shadow fill color: `alpha` is already scaled by the live
 * `aoStrength` setting, and opacity never exceeds 0.86 so AO stays subtle.
 */
function aoRgba(alpha: number): string {
  const clamped = Math.min(0.86, Math.max(0, alpha));
  return hexToRgba(TERRARIA_PALETTE.cavern.lighting.ambient_dark, clamped);
}

/**
 * Projects crisp multi-step 2.5D contact shadows from adjacent solid
 * foreground blocks onto the background wall at `(tx, ty)`. Baked once into
 * the static chunk, so it costs nothing per frame.
 */
export function drawCavernContactAO(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  const gfx = getGraphicsSettings();
  if (!gfx.aoEnabled || gfx.aoStrength <= 0.01) {
    return;
  }
  const foreground = world.tiles[ty * world.width + tx] as TileType;
  if (TILE_DEFS[foreground].opaque) {
    return;
  }

  const x = Math.round(screenX);
  const y = Math.round(screenY);
  const size = TILE_SIZE;
  const mask = computeContactAOMask(world, tx, ty);

  // Foreground ceiling overhang: a stepped five-pixel drop shadow.
  if (mask.top) {
    fill(ctx, aoRgba(0.50 * gfx.aoStrength), x, y, size, 2);
    fill(ctx, aoRgba(0.28 * gfx.aoStrength), x, y + 2, size, 2);
    fill(ctx, aoRgba(0.12 * gfx.aoStrength), x, y + 4, size, 1);
  }

  // Side walls cast a three-step shadow toward the open cavern.
  if (mask.left) {
    fill(ctx, aoRgba(0.36 * gfx.aoStrength), x, y, 1, size);
    fill(ctx, aoRgba(0.18 * gfx.aoStrength), x + 1, y, 1, size);
    fill(ctx, aoRgba(0.08 * gfx.aoStrength), x + 2, y, 1, size);
  }
  if (mask.right) {
    fill(ctx, aoRgba(0.36 * gfx.aoStrength), x + size - 1, y, 1, size);
    fill(ctx, aoRgba(0.18 * gfx.aoStrength), x + size - 2, y, 1, size);
    fill(ctx, aoRgba(0.08 * gfx.aoStrength), x + size - 3, y, 1, size);
  }

  // Floor contact: a short grounding shadow rising from the bottom edge.
  if (mask.bottom) {
    fill(ctx, aoRgba(0.24 * gfx.aoStrength), x, y + size - 1, size, 1);
    fill(ctx, aoRgba(0.10 * gfx.aoStrength), x, y + size - 2, size, 1);
  }

  // Diagonal-only contacts become soft 3x3 inner-corner AO pockets.
  if (!mask.top && !mask.left && mask.topLeft) {
    fill(ctx, aoRgba(0.24 * gfx.aoStrength), x, y, 3, 3);
  }
  if (!mask.top && !mask.right && mask.topRight) {
    fill(ctx, aoRgba(0.24 * gfx.aoStrength), x + size - 3, y, 3, 3);
  }
  if (!mask.bottom && !mask.left && mask.bottomLeft) {
    fill(ctx, aoRgba(0.24 * gfx.aoStrength), x, y + size - 3, 3, 3);
  }
  if (!mask.bottom && !mask.right && mask.bottomRight) {
    fill(ctx, aoRgba(0.24 * gfx.aoStrength), x + size - 3, y + size - 3, 3, 3);
  }
}

/**
 * Paints one 16x16 stratified underground wall tile.
 *
 * Biome and depth select a palette: glowing fungal blue inside mushroom
 * zones, glacial slate in the snow band, layered sandstone in the desert,
 * mossy mud in the jungle, purple slate in the corruption, warm dirt-rock in
 * the shallow forest layer and cold fissured slate in the deep cavern layer.
 * Every speck is derived from the tile coordinates, so chunk re-bakes are
 * pixel-identical.
 */
export function drawStratifiedCavernBackdrop(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  paintStratifiedCavernBackdrop(ctx, world, tx, ty, screenX, screenY);
  // 2.5D overhang and corner depth is baked on top of the wall strata.
  drawCavernContactAO(ctx, world, tx, ty, screenX, screenY);
}

function paintStratifiedCavernBackdrop(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const x = Math.round(screenX);
  const y = Math.round(screenY);
  const size = TILE_SIZE;

  if (isInsideMushroomZone(world, tx, ty)) {
    const base =
      cavernHash(tx, ty, 1) > 0.5 ? '#0c1a3a' : '#10234d';
    fill(ctx, base, x, y, size, size);

    // Soft overlapping fungal bloom shelves.
    for (let i = 0; i < 3; i += 1) {
      const bandY = Math.floor(cavernHash(tx, ty, 20 + i) * (size - 3));
      const bandW = 5 + Math.floor(cavernHash(tx, ty, 30 + i) * 10);
      const bandX = Math.floor(cavernHash(tx, ty, 40 + i) * (size - bandW));
      fill(
        ctx,
        i % 2 === 0 ? 'rgba(30, 58, 138, 0.34)' : 'rgba(16, 35, 77, 0.58)',
        x + bandX,
        y + bandY,
        bandW,
        2,
      );
    }

    // Deep crevice lines between the fungal shelves.
    for (let i = 0; i < 2; i += 1) {
      const crackX = 2 + Math.floor(cavernHash(tx, ty, 50 + i) * (size - 4));
      const crackY = Math.floor(cavernHash(tx, ty, 60 + i) * (size - 6));
      fill(ctx, 'rgba(5, 11, 28, 0.7)', x + crackX, y + crackY, 1, 4);
      fill(ctx, 'rgba(30, 64, 175, 0.22)', x + crackX + 1, y + crackY, 1, 3);
    }

    // Soft cyan spore specks.
    for (let i = 0; i < 6; i += 1) {
      const speckX = Math.floor(cavernHash(tx, ty, 70 + i) * size);
      const speckY = Math.floor(cavernHash(tx, ty, 80 + i) * size);
      fill(
        ctx,
        'rgba(56, 189, 248, 0.14)',
        x + speckX,
        y + speckY,
        i % 3 === 0 ? 2 : 1,
        1,
      );
    }
    for (let i = 0; i < 2; i += 1) {
      const glowX = Math.floor(cavernHash(tx, ty, 90 + i) * (size - 1));
      const glowY = Math.floor(cavernHash(tx, ty, 100 + i) * (size - 1));
      fill(ctx, 'rgba(103, 232, 249, 0.22)', x + glowX, y + glowY, 1, 1);
    }
    return;
  }

  const biome = getBiomeAtTile(world, tx, ty);

  if (biome === 'snow' || biome === 'underground_snow') {
    const deepFrost = biome === 'underground_snow';
    fill(
      ctx,
      deepFrost
        ? cavernHash(tx, ty, 2) > 0.48
          ? '#12233a'
          : '#18304b'
        : cavernHash(tx, ty, 2) > 0.48
          ? '#182738'
          : '#1e3147',
      x,
      y,
      size,
      size,
    );
    // Icy horizontal strata and frost cracks.
    const strataCount = deepFrost ? 5 : 3;
    for (let i = 0; i < strataCount; i += 1) {
      const bandY = Math.floor(cavernHash(tx, ty, 110 + i) * size);
      const bandW = 6 + Math.floor(cavernHash(tx, ty, 120 + i) * 9);
      fill(
        ctx,
        i % 2 === 0
          ? deepFrost
            ? 'rgba(125, 211, 252, 0.16)'
            : 'rgba(125, 211, 252, 0.10)'
          : deepFrost
            ? 'rgba(224, 242, 254, 0.11)'
            : 'rgba(224, 242, 254, 0.07)',
        x + Math.floor(cavernHash(tx, ty, 130 + i) * (size - bandW)),
        y + bandY,
        bandW,
        1,
      );
    }
    const fleckCount = deepFrost ? 9 : 5;
    for (let i = 0; i < fleckCount; i += 1) {
      const fleckX = Math.floor(cavernHash(tx, ty, 140 + i) * size);
      const fleckY = Math.floor(cavernHash(tx, ty, 150 + i) * size);
      fill(
        ctx,
        i % 2 === 0
          ? deepFrost
            ? 'rgba(224, 242, 254, 0.46)'
            : 'rgba(186, 230, 253, 0.28)'
          : 'rgba(125, 211, 252, 0.20)',
        x + fleckX,
        y + fleckY,
        i === 0 || (deepFrost && i === 3) ? 2 : 1,
        1,
      );
    }
    if (deepFrost) {
      // Richer embedded crystal glints and a frozen facet seam.
      for (let i = 0; i < 4; i += 1) {
        const glintX = 2 + Math.floor(cavernHash(tx, ty, 155 + i) * (size - 4));
        const glintY = 2 + Math.floor(cavernHash(tx, ty, 158 + i) * (size - 4));
        fill(ctx, 'rgba(240, 249, 255, 0.62)', x + glintX, y + glintY, 1, 1);
        fill(ctx, 'rgba(186, 230, 253, 0.28)', x + glintX + 1, y + glintY + 1, 1, 1);
      }
      fill(ctx, 'rgba(224, 242, 254, 0.20)', x + 3, y + 2, 1, 3);
      fill(ctx, 'rgba(56, 189, 248, 0.14)', x + 11, y + 7, 1, 4);
    }
    fill(ctx, 'rgba(224, 242, 254, 0.16)', x + 3, y + 4, 1, 2);
    fill(ctx, 'rgba(8, 15, 26, 0.45)', x + 11, y + 10, 1, 4);
    return;
  }

  if (biome === 'desert' || biome === 'underground_desert') {
    const deepSand = biome === 'underground_desert';
    fill(
      ctx,
      deepSand
        ? cavernHash(tx, ty, 3) > 0.5
          ? '#33200f'
          : '#3d2914'
        : cavernHash(tx, ty, 3) > 0.5
          ? '#382818'
          : '#42301d',
      x,
      y,
      size,
      size,
    );
    // Warm sedimentary bands.
    const bandCount = deepSand ? 5 : 4;
    for (let i = 0; i < bandCount; i += 1) {
      const bandY = 1 + Math.floor(cavernHash(tx, ty, 160 + i) * (size - 2));
      const bandW = 5 + Math.floor(cavernHash(tx, ty, 170 + i) * 11);
      fill(
        ctx,
        i % 2 === 0
          ? deepSand
            ? 'rgba(143, 89, 42, 0.52)'
            : 'rgba(120, 84, 44, 0.42)'
          : deepSand
            ? 'rgba(45, 27, 12, 0.72)'
            : 'rgba(52, 36, 20, 0.62)',
        x + Math.floor(cavernHash(tx, ty, 180 + i) * (size - bandW)),
        y + bandY,
        bandW,
        1,
      );
    }
    // Loose sand grains.
    const grainCount = deepSand ? 10 : 7;
    for (let i = 0; i < grainCount; i += 1) {
      const grainX = Math.floor(cavernHash(tx, ty, 190 + i) * size);
      const grainY = Math.floor(cavernHash(tx, ty, 200 + i) * size);
      fill(
        ctx,
        i % 3 === 0
          ? deepSand
            ? 'rgba(228, 195, 148, 0.34)'
            : 'rgba(180, 132, 74, 0.32)'
          : 'rgba(30, 20, 11, 0.45)',
        x + grainX,
        y + grainY,
        1,
        1,
      );
    }
    if (deepSand) {
      // Fossil-ochre bone/shell flecks and a winding anthill tunnel.
      fill(ctx, 'rgba(182, 123, 66, 0.34)', x + 10, y + 2, 4, 1);
      fill(ctx, 'rgba(228, 195, 148, 0.30)', x + 2, y + 6, 2, 1);
      fill(ctx, 'rgba(228, 195, 148, 0.24)', x + 7, y + 11, 1, 2);
      fill(ctx, 'rgba(94, 54, 25, 0.65)', x + 4, y + 8, 1, 5);
      fill(ctx, 'rgba(94, 54, 25, 0.55)', x + 5, y + 12, 3, 1);
      fill(ctx, 'rgba(94, 54, 25, 0.50)', x + 13, y + 5, 1, 4);
      fill(ctx, 'rgba(182, 123, 66, 0.22)', x + 5, y + 9, 1, 3);
    }
    fill(ctx, 'rgba(198, 148, 86, 0.2)', x + 12, y + 3, 2, 1);
    return;
  }

  if (biome === 'jungle' || biome === 'underground_jungle') {
    const deepJungle = biome === 'underground_jungle';
    fill(
      ctx,
      deepJungle
        ? cavernHash(tx, ty, 4) > 0.5
          ? '#10281c'
          : '#153324'
        : cavernHash(tx, ty, 4) > 0.5
          ? '#242419'
          : '#2c2a1d',
      x,
      y,
      size,
      size,
    );
    // Damp mud clods.
    const clodCount = deepJungle ? 5 : 4;
    for (let i = 0; i < clodCount; i += 1) {
      const clodX = Math.floor(cavernHash(tx, ty, 210 + i) * (size - 4));
      const clodY = Math.floor(cavernHash(tx, ty, 220 + i) * (size - 3));
      fill(
        ctx,
        i % 2 === 0
          ? 'rgba(9, 24, 16, 0.55)'
          : deepJungle
            ? 'rgba(34, 90, 57, 0.38)'
            : 'rgba(63, 74, 36, 0.35)',
        x + clodX,
        y + clodY,
        3,
        2,
      );
    }
    // Subtle moss specks and tiny hanging roots.
    const mossCount = deepJungle ? 7 : 5;
    for (let i = 0; i < mossCount; i += 1) {
      const mossX = Math.floor(cavernHash(tx, ty, 230 + i) * size);
      const mossY = Math.floor(cavernHash(tx, ty, 240 + i) * size);
      fill(
        ctx,
        i % 2 === 0
          ? deepJungle
            ? 'rgba(74, 222, 128, 0.20)'
            : 'rgba(74, 222, 128, 0.12)'
          : 'rgba(132, 204, 22, 0.10)',
        x + mossX,
        y + mossY,
        1,
        1,
      );
    }
    if (deepJungle) {
      // Faint glowing jungle spore specks drifting over the vine wall.
      for (let i = 0; i < 4; i += 1) {
        const sporeX = 2 + Math.floor(cavernHash(tx, ty, 245 + i) * (size - 4));
        const sporeY = 2 + Math.floor(cavernHash(tx, ty, 248 + i) * (size - 4));
        fill(ctx, 'rgba(167, 243, 208, 0.34)', x + sporeX, y + sporeY, 1, 1);
        fill(ctx, 'rgba(190, 242, 100, 0.20)', x + sporeX + 1, y + sporeY, 1, 1);
      }
      fill(ctx, 'rgba(22, 101, 52, 0.42)', x + 2, y + 2, 1, 6);
      fill(ctx, 'rgba(34, 197, 94, 0.20)', x + 3, y + 3, 1, 4);
      fill(ctx, 'rgba(6, 78, 59, 0.48)', x + 12, y + 7, 1, 6);
    }
    for (let i = 0; i < 2; i += 1) {
      const rootX = 2 + Math.floor(cavernHash(tx, ty, 250 + i) * (size - 4));
      const rootY = 2 + Math.floor(cavernHash(tx, ty, 260 + i) * (size - 6));
      fill(ctx, 'rgba(74, 60, 26, 0.5)', x + rootX, y + rootY, 1, 3);
      fill(ctx, 'rgba(101, 163, 13, 0.16)', x + rootX + 1, y + rootY, 1, 2);
    }
    return;
  }

  if (biome === 'corruption' || biome === 'underground_corruption') {
    const deepCorruption = biome === 'underground_corruption';
    fill(
      ctx,
      deepCorruption
        ? cavernHash(tx, ty, 5) > 0.5
          ? '#1b1129'
          : '#241736'
        : cavernHash(tx, ty, 5) > 0.5
          ? '#221930'
          : '#2b1f3d',
      x,
      y,
      size,
      size,
    );
    // Eerie violet veins and dead-matter blotches.
    const veinCount = deepCorruption ? 4 : 3;
    for (let i = 0; i < veinCount; i += 1) {
      const veinX = 1 + Math.floor(cavernHash(tx, ty, 270 + i) * (size - 3));
      const veinY = Math.floor(cavernHash(tx, ty, 280 + i) * (size - 5));
      fill(
        ctx,
        deepCorruption ? 'rgba(59, 42, 84, 0.72)' : 'rgba(59, 42, 82, 0.62)',
        x + veinX,
        y + veinY,
        2,
        2,
      );
      fill(ctx, 'rgba(15, 9, 24, 0.55)', x + veinX, y + veinY + 2, 1, 3);
    }
    const speckCount = deepCorruption ? 6 : 4;
    for (let i = 0; i < speckCount; i += 1) {
      const speckX = Math.floor(cavernHash(tx, ty, 290 + i) * size);
      const speckY = Math.floor(cavernHash(tx, ty, 300 + i) * size);
      fill(
        ctx,
        i % 2 === 0 ? 'rgba(124, 58, 237, 0.14)' : 'rgba(168, 85, 247, 0.10)',
        x + speckX,
        y + speckY,
        1,
        1,
      );
    }
    if (deepCorruption) {
      // Subtle glowing neon-green cursed-flame fissures.
      for (let i = 0; i < 3; i += 1) {
        const fx = 2 + Math.floor(cavernHash(tx, ty, 305 + i) * (size - 4));
        const fy = 1 + Math.floor(cavernHash(tx, ty, 310 + i) * (size - 6));
        fill(ctx, 'rgba(132, 204, 22, 0.46)', x + fx, y + fy, 1, 3);
        fill(ctx, 'rgba(190, 242, 100, 0.30)', x + fx + 1, y + fy + 1, 1, 2);
        fill(ctx, 'rgba(77, 124, 15, 0.38)', x + fx - 1, y + fy + 3, 1, 1);
      }
      fill(ctx, 'rgba(132, 204, 22, 0.18)', x + 4, y + 4, 2, 1);
      fill(ctx, 'rgba(190, 242, 100, 0.22)', x + 11, y + 9, 1, 1);
    }
    fill(ctx, 'rgba(192, 132, 252, 0.08)', x + 3, y + 2, 2, 1);
    return;
  }

  const surface = localSurface(world, tx);
  if (ty > surface + DEEP_CAVERN_DEPTH) {
    // Terraria deep stone wall: a desaturated slate base substantially darker
    // than the foreground stone, layered with lighter rock slabs and crevices.
    const stoneDetail = hexToRgba(
      TERRARIA_PALETTE.cavern.bg_wall.stone_detail,
      0.82,
    );
    const creviceShade = hexToRgba(
      TERRARIA_PALETTE.cavern.lighting.ambient_dark,
      0.55,
    );
    const stoneFleck = hexToRgba(
      TERRARIA_PALETTE.cavern.bg_wall.stone_detail,
      0.55,
    );
    const subtleFleck = hexToRgba(
      TERRARIA_PALETTE.cavern.bg_wall.stone_detail,
      0.3,
    );
    fill(ctx, TERRARIA_PALETTE.cavern.bg_wall.stone_base, x, y, size, size);

    // Layered rock slabs with a lit top edge over a deep recess.
    for (let i = 0; i < 3; i += 1) {
      const slabY = 1 + Math.floor(cavernHash(tx, ty, 310 + i) * (size - 2));
      const slabW = 6 + Math.floor(cavernHash(tx, ty, 320 + i) * 9);
      const slabX = Math.floor(cavernHash(tx, ty, 330 + i) * (size - slabW));
      fill(ctx, creviceShade, x + slabX, y + slabY, slabW, 1);
      fill(
        ctx,
        stoneDetail,
        x + slabX,
        y + slabY + 1,
        Math.max(1, slabW - 2),
        1,
      );
    }
    // Short diagonal fault lines carved into the stone wall.
    for (let i = 0; i < 2; i += 1) {
      const faultX = 1 + Math.floor(cavernHash(tx, ty, 340 + i) * (size - 6));
      const faultY = 2 + Math.floor(cavernHash(tx, ty, 350 + i) * (size - 7));
      fill(ctx, creviceShade, x + faultX, y + faultY, 1, 3);
      fill(ctx, creviceShade, x + faultX + 1, y + faultY + 3, 1, 2);
      fill(ctx, stoneDetail, x + faultX + 1, y + faultY, 1, 2);
    }
    // Cool mineral flecks catching dim cave light.
    for (let i = 0; i < 4; i += 1) {
      const mineralX = Math.floor(cavernHash(tx, ty, 360 + i) * size);
      const mineralY = Math.floor(cavernHash(tx, ty, 370 + i) * size);
      fill(
        ctx,
        i % 3 === 0 ? stoneFleck : subtleFleck,
        x + mineralX,
        y + mineralY,
        1,
        1,
      );
    }
    return;
  }

  // Warm earthen dirt wall of the shallow forest underground: the Terraria
  // background dirt is deliberately darker and more desaturated than the
  // foreground soil, broken by recessed seams and faint loam specks.
  const loamSpeck = hexToRgba(TERRARIA_PALETTE.forest.dirt.shadow, 0.35);
  const recessShade = hexToRgba(
    TERRARIA_PALETTE.forest.bg_wall.edge_shadow,
    0.55,
  );
  fill(ctx, TERRARIA_PALETTE.forest.bg_wall.dirt, x, y, size, size);

  // Subtle strata and recessed seams.
  for (let i = 0; i < 3; i += 1) {
    const strataY = 1 + Math.floor(cavernHash(tx, ty, 380 + i) * (size - 2));
    const strataW = 6 + Math.floor(cavernHash(tx, ty, 390 + i) * 9);
    const strataX = Math.floor(cavernHash(tx, ty, 400 + i) * (size - strataW));
    fill(ctx, recessShade, x + strataX, y + strataY, strataW, 1);
    fill(
      ctx,
      hexToRgba(TERRARIA_PALETTE.forest.bg_wall.edge_shadow, 0.25),
      x + strataX,
      y + strataY + 1,
      Math.max(1, strataW - 2),
      1,
    );
  }

  // Faint warm-muted loam specks.
  for (let i = 0; i < 7; i += 1) {
    const speckX = Math.floor(cavernHash(tx, ty, 410 + i) * size);
    const speckY = Math.floor(cavernHash(tx, ty, 420 + i) * size);
    fill(ctx, loamSpeck, x + speckX, y + speckY, i % 4 === 0 ? 2 : 1, 1);
  }

  // Thin organic roots threading through the soil.
  for (let i = 0; i < 3; i += 1) {
    const rootX = 1 + Math.floor(cavernHash(tx, ty, 430 + i) * (size - 3));
    const rootY = Math.floor(cavernHash(tx, ty, 440 + i) * (size - 7));
    const rootLength = 3 + Math.floor(cavernHash(tx, ty, 450 + i) * 4);
    for (let step = 0; step < rootLength; step += 1) {
      const drift = cavernHash(tx, ty, 460 + step + i * 10) > 0.6 ? 1 : 0;
      fill(ctx, recessShade, x + rootX + drift, y + rootY + step, 1, 1);
      if (step === 0) {
        fill(
          ctx,
          hexToRgba(TERRARIA_PALETTE.forest.dirt.shadow, 0.38),
          x + rootX + drift,
          y + rootY,
          1,
          1,
        );
      }
    }
  }
  fill(ctx, loamSpeck, x + 3, y + 12, 2, 1);
  fill(ctx, recessShade, x + 12, y + 4, 1, 3);
}

/**
 * Draws pulsing golden Spelunker outlines and 4-point sparkles over every
 * treasure tile within roughly 28 tiles of the player. Expects the renderer's
 * world-space transform (`translate(-camera.x, -camera.y)`) to already be set.
 */
export function drawSpelunkerHighlights(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  if ((state.player.spelunkerTimer ?? 0) <= 0) {
    return;
  }

  const world = state.world;
  const player = state.player;
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const reach = 28;

  const minTx = Math.max(0, startTx, playerTx - reach);
  const maxTx = Math.min(world.width - 1, endTx, playerTx + reach);
  const minTy = Math.max(0, startTy, playerTy - reach);
  const maxTy = Math.min(world.height - 1, endTy, playerTy + reach);

  if (minTx > maxTx || minTy > maxTy) {
    return;
  }

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const dx = tx - playerTx;
      const dy = ty - playerTy;
      if (dx * dx + dy * dy > reach * reach) {
        continue;
      }
      const tile = world.tiles[ty * world.width + tx] as TileType;
      if (!SPELUNKER_TREASURE_TILES.has(tile)) {
        continue;
      }

      const worldX = tx * TILE_SIZE;
      const worldY = ty * TILE_SIZE;
      const shimmer =
        0.5 + 0.5 * Math.sin(nowMs * 0.006 + tx * 0.9 + ty * 1.3);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft warm aura behind the vein.
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.05 + 0.05 * shimmer).toFixed(3)})`;
      ctx.fillRect(worldX + 1, worldY + 1, TILE_SIZE - 2, TILE_SIZE - 2);

      // Shimmering golden border, brighter at the corners.
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.5 + 0.35 * shimmer).toFixed(3)})`;
      ctx.strokeRect(worldX + 0.5, worldY + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

      ctx.fillStyle = `rgba(254, 240, 138, ${(0.65 + 0.3 * shimmer).toFixed(3)})`;
      ctx.fillRect(worldX, worldY, 2, 1);
      ctx.fillRect(worldX, worldY, 1, 2);
      ctx.fillRect(worldX + TILE_SIZE - 2, worldY, 2, 1);
      ctx.fillRect(worldX + TILE_SIZE - 1, worldY, 1, 2);
      ctx.fillRect(worldX, worldY + TILE_SIZE - 1, 2, 1);
      ctx.fillRect(worldX, worldY + TILE_SIZE - 2, 1, 2);
      ctx.fillRect(worldX + TILE_SIZE - 2, worldY + TILE_SIZE - 1, 2, 1);
      ctx.fillRect(worldX + TILE_SIZE - 1, worldY + TILE_SIZE - 2, 1, 2);

      // Pulsing four-point pixel star sparkle.
      const starSize = 1 + Math.round(shimmer * 2);
      const starX = worldX + 8;
      const starY = worldY + 8;
      ctx.fillStyle = `rgba(255, 251, 235, ${(0.8 + 0.2 * shimmer).toFixed(3)})`;
      ctx.fillRect(starX - starSize, starY, starSize * 2 + 1, 1);
      ctx.fillRect(starX, starY - starSize, 1, starSize * 2 + 1);
      const diag = Math.max(1, starSize - 1);
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.6 + 0.3 * shimmer).toFixed(3)})`;
      ctx.fillRect(starX - diag, starY - diag, 1, 1);
      ctx.fillRect(starX + diag, starY - diag, 1, 1);
      ctx.fillRect(starX - diag, starY + diag, 1, 1);
      ctx.fillRect(starX + diag, starY + diag, 1, 1);
      ctx.fillStyle = '#fff7d6';
      ctx.fillRect(starX, starY, 1, 1);

      ctx.restore();
    }
  }
}

/**
 * Draws crisp pixel-art cavern enemies. Returns false for every other enemy
 * kind so the caller can fall back to its existing renderer.
 */
export function drawCavernEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  nowMs: number,
): boolean {
  const kind = enemy.kind;
  if (
    kind !== 'cave_bat' &&
    kind !== 'skeleton' &&
    kind !== 'undead_miner'
  ) {
    return false;
  }

  const width = Math.max(12, Math.round(enemy.width));
  const height = Math.max(12, Math.round(enemy.height));
  const cx = Math.round(enemy.x + width / 2);
  const footY = Math.round(enemy.y + height);
  const facing = enemy.facing === -1 ? -1 : 1;

  const block = (
    color: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  if (kind === 'cave_bat') {
    const bob = Math.round(Math.sin(nowMs * 0.006 + enemy.id * 0.9) * 2);
    const cy = Math.round(enemy.y + height / 2 + bob);
    const flap = Math.sin(nowMs * 0.022 + enemy.id);
    const lift = Math.round(flap * 3);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(facing, 1);

    // Flapping plum-violet wings, membrane pulled up or down by `lift`.
    block('#2e1065', -9, -1 + lift, 5, 2);
    block('#4c1d95', -8, -3 + lift, 5, 3);
    block('#6d28d9', -4, -2 + lift, 3, 3);
    block('#7c3aed', -9, -1 + lift, 1, 1);
    block('#2e1065', 4, -1 + lift, 5, 2);
    block('#4c1d95', 3, -3 + lift, 5, 3);
    block('#6d28d9', 1, -2 + lift, 3, 3);
    block('#7c3aed', 8, -1 + lift, 1, 1);
    // Wing claws / membrane ribs.
    block('#a78bfa', -7, -3 + lift, 1, 1);
    block('#a78bfa', 6, -3 + lift, 1, 1);
    block('#3b1f4e', -6, 0 + lift, 2, 1);
    block('#3b1f4e', 4, 0 + lift, 2, 1);

    // Fuzzy plum body with a lighter belly.
    block('#3b1f4e', -3, -2, 6, 6);
    block('#5b21b6', -2, -2, 4, 5);
    block('#7c3aed', -2, -1, 2, 2);
    block('#3b1f4e', 2, 1, 1, 2);
    block('#3b1f4e', -3, 3, 1, 1);
    block('#4c1d95', -1, 3, 2, 1);

    // Pointed ears, head and bright amber eyes.
    block('#3b1f4e', -2, -5, 1, 3);
    block('#3b1f4e', 1, -5, 1, 3);
    block('#4c1d95', -2, -4, 4, 3);
    block('#f59e0b', -2, -3, 1, 2);
    block('#f59e0b', 1, -3, 1, 2);
    block('#fef3c7', -2, -3, 1, 1);
    block('#fef3c7', 1, -3, 1, 1);
    block('#fef3c7', -1, 0, 1, 1);
    block('#fef3c7', 1, 0, 1, 1);
    ctx.restore();
    return true;
  }

  // Ground shadow for the walking cavern undead.
  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, footY + 1, width * 0.42, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const scale = Math.max(
    1,
    Math.min(2, Math.floor(Math.min(width / 16, height / 26))),
  );

  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(facing * scale, scale);

  if (kind === 'skeleton') {
    const walk = Math.sin(nowMs * 0.011 + enemy.id * 1.7);
    const stride = Math.round(walk * 2);
    const armSwing = Math.round(Math.sin(nowMs * 0.009 + enemy.id) * 2);

    // Striding bony legs.
    block('#cbd5e1', -4, -9, 3, 5);
    block('#e5e7eb', -4 + stride, -4, 3, 3);
    block('#f1f5f9', -4 + stride - 1, -1, 4, 1);
    block('#cbd5e1', 1, -9, 3, 5);
    block('#e5e7eb', 1 - stride, -4, 3, 3);
    block('#f1f5f9', 1 - stride, -1, 4, 1);
    block('#94a3b8', -4 + stride, -5, 1, 1);
    block('#94a3b8', 3 - stride, -5, 1, 1);

    // Pelvis and spine.
    block('#e2e8f0', -3, -11, 6, 2);
    block('#94a3b8', -3, -10, 6, 1);
    block('#f1f5f9', -1, -21, 2, 11);
    block('#cbd5e1', 0, -21, 1, 11);

    // Visible ribcage.
    for (let i = 0; i < 4; i += 1) {
      const ribY = -18 + i * 2;
      block('#e2e8f0', -4, ribY, 3, 1);
      block('#e2e8f0', 1, ribY, 3, 1);
      block('#94a3b8', -4, ribY + 1, 2, 1);
      block('#94a3b8', 2, ribY + 1, 2, 1);
    }
    block('#cbd5e1', -4, -19, 8, 1);

    // Shoulder girdle and swinging bone arms.
    block('#f1f5f9', -5, -21, 10, 2);
    block('#cbd5e1', -5, -19, 2, 5);
    block('#e5e7eb', -5, -14, 2, 4);
    block('#f8fafc', -5, -11, 2, 2);
    block('#cbd5e1', 4, -19, 2, 5);
    block('#e5e7eb', 4 + armSwing, -15, 2, 4);
    block('#f8fafc', 4 + armSwing, -12, 2, 2);

    // Skull with hollow eye sockets, nasal cavity and jaw.
    block('#f1f5f9', -4, -28, 8, 7);
    block('#e2e8f0', -3, -22, 6, 2);
    block('#94a3b8', -4, -22, 8, 1);
    block('#0f172a', -3, -26, 2, 2);
    block('#0f172a', 1, -26, 2, 2);
    block('#111827', -1, -24, 1, 1);
    block('#64748b', -2, -21, 1, 1);
    block('#64748b', 0, -21, 1, 1);
    block('#64748b', 2, -21, 1, 1);
    block('#cbd5e1', -4, -25, 1, 1);
    block('#cbd5e1', 4, -25, 1, 1);
    block('#94a3b8', 2, -28, 1, 2);
  } else {
    const walk = Math.sin(nowMs * 0.010 + enemy.id * 1.3);
    const stride = Math.round(walk * 2);

    // Tattered brown overalls and shambling boots.
    block('#3f2a1a', -4, -9, 3, 6);
    block('#3f2a1a', 1, -9, 3, 6);
    block('#1f2937', -5 + stride, -3, 4, 2);
    block('#1f2937', 1 - stride, -3, 4, 2);
    block('#292524', -5 + stride, -1, 4, 1);
    block('#292524', 1 - stride, -1, 4, 1);

    // Zombie-green shirt with soiled brown overalls.
    block('#6b8f3f', -4, -20, 8, 11);
    block('#4a6b2b', -4, -20, 1, 11);
    block('#8fae5b', -3, -20, 3, 2);
    block('#7c4a21', -4, -16, 8, 7);
    block('#8a5a2b', -4, -16, 8, 1);
    block('#5c3417', -4, -10, 8, 1);
    block('#8a5a2b', -3, -20, 2, 5);
    block('#8a5a2b', 2, -20, 2, 5);
    block('#d4a017', -3, -17, 1, 1);
    block('#d4a017', 2, -17, 1, 1);

    // Arms: one hanging, one gripping the pickaxe.
    block('#5f7f38', -6, -19, 2, 6);
    block('#6b8f3f', -6, -13, 2, 3);
    block('#4a6b2b', -5, -19, 1, 5);
    block('#6b8f3f', 4, -19, 2, 4);
    block('#7f9f4a', 5, -16, 2, 3);

    // Pickaxe handle and steel head.
    block('#8b5a2b', 4, -16, 1, 3);
    block('#8b5a2b', 5, -13, 1, 3);
    block('#8b5a2b', 6, -10, 1, 3);
    block('#a16207', 5, -14, 1, 2);
    block('#64748b', 2, -18, 7, 2);
    block('#94a3b8', 1, -17, 3, 1);
    block('#94a3b8', 7, -17, 3, 1);
    block('#e2e8f0', 3, -18, 4, 1);
    block('#334155', 2, -16, 7, 1);

    // Green head with a scruffy jaw.
    block('#6b8f3f', -4, -27, 8, 7);
    block('#7f9f4a', -4, -27, 8, 2);
    block('#5f7f38', -4, -23, 8, 1);
    block('#4a6b2b', -3, -21, 6, 1);
    block('#cbd5e1', -2, -23, 1, 1);
    block('#cbd5e1', 2, -23, 1, 1);
    block('#fef08a', 2, -26, 1, 2);
    block('#78350f', -4, -21, 2, 1);

    // Brass mining helmet with a glowing headlamp lens and forward cone.
    block('#78350f', -6, -29, 12, 2);
    block('#b45309', -5, -30, 10, 1);
    block('#d97706', -4, -33, 8, 3);
    block('#f59e0b', -3, -34, 6, 1);
    block('#facc15', -5, -29, 1, 1);
    block('#facc15', 4, -29, 1, 1);
    block('#fbbf24', -2, -33, 3, 1);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cone = ctx.createLinearGradient(3, -29, 26, -21);
    cone.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
    cone.addColorStop(0.55, 'rgba(254, 240, 138, 0.13)');
    cone.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(4, -29);
    ctx.lineTo(27, -33);
    ctx.lineTo(27, -17);
    ctx.closePath();
    ctx.fill();

    const lampGlow = ctx.createRadialGradient(3, -28, 0, 3, -28, 5);
    lampGlow.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    lampGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = lampGlow;
    ctx.fillRect(-2, -33, 10, 10);
    ctx.restore();

    block('#fef08a', 2, -29, 2, 2);
    block('#fffbeb', 2, -29, 1, 1);
  }

  ctx.restore();
  return true;
}
