import { TILE_DEFS } from '../constants';
import {
  TileType,
  type ItemId,
  type MultiTileFurnitureEntry,
  type WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import { isLiquidTile } from './CritterAndLiquidDepthSystem';

/**
 * v2.33.0 Multi-Tile Furniture Footprints & True Communicating-Vessels Hydrostatics:
 * 1) Classic Terraria multi-tile dimensions (1x3 Door, 2x2 Chest/Anvil, 3x2 Furnace, 4x2 Bed)
 *    with full footprint clearance checking & base-support collapse drops.
 * 2) Fine-grained (0..255) hydrostatic liquid pressure balancing across U-tubes
 *    and connected basins so both ends equalize to the same water level!
 */

export interface MultiTileFootprint {
  width: number;
  height: number;
  requiresFloor: boolean;
}

export const MULTI_TILE_FOOTPRINTS: Partial<Record<TileType, MultiTileFootprint>> = {
  [TileType.DoorClosed]: { width: 1, height: 3, requiresFloor: true },
  [TileType.DoorOpen]: { width: 1, height: 3, requiresFloor: true },
  [TileType.Workbench]: { width: 2, height: 1, requiresFloor: true },
  [TileType.StorageChest]: { width: 2, height: 2, requiresFloor: true },
  [TileType.ChestTile]: { width: 2, height: 2, requiresFloor: true },
  [TileType.ShadowChest]: { width: 2, height: 2, requiresFloor: true },
  [TileType.PiggyBank]: { width: 2, height: 1, requiresFloor: true },
  [TileType.Safe]: { width: 2, height: 2, requiresFloor: true },
  [TileType.VoidVault]: { width: 2, height: 2, requiresFloor: true },
  [TileType.IronAnvil]: { width: 2, height: 1, requiresFloor: true },
  [TileType.MythrilAnvil]: { width: 2, height: 1, requiresFloor: true },
  [TileType.Furnace]: { width: 3, height: 2, requiresFloor: true },
  [TileType.AlchemyTable]: { width: 3, height: 2, requiresFloor: true },
  [TileType.Loom]: { width: 3, height: 2, requiresFloor: true },
  [TileType.Bed]: { width: 4, height: 2, requiresFloor: true },
};

function anchorKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

export function getMultiTileFootprint(tileType: TileType): MultiTileFootprint {
  return MULTI_TILE_FOOTPRINTS[tileType] ?? { width: 1, height: 1, requiresFloor: false };
}

/**
 * Places a multi-tile furniture piece whose bottom-left corner is at `(anchorTx, anchorTy)`.
 * Verifies every tile in the `width × height` footprint is Air and that solid/platform floor
 * supports the base row.
 */
export function placeMultiTileFurniture(
  world: WorldData,
  anchorTx: number,
  anchorTy: number,
  tileType: TileType,
): { placed: boolean; entry?: MultiTileFurnitureEntry } {
  const fp = getMultiTileFootprint(tileType);
  const topTy = anchorTy - fp.height + 1;

  for (let ty = topTy; ty <= anchorTy; ty += 1) {
    for (let tx = anchorTx; tx < anchorTx + fp.width; tx += 1) {
      if (!inBounds(world, tx, ty) || getTile(world, tx, ty) !== TileType.Air) {
        return { placed: false };
      }
    }
  }

  if (fp.requiresFloor) {
    const floorTy = anchorTy + 1;
    for (let tx = anchorTx; tx < anchorTx + fp.width; tx += 1) {
      if (!inBounds(world, tx, floorTy)) return { placed: false };
      const floorDef = TILE_DEFS[getTile(world, tx, floorTy)];
      if (!floorDef.solid && !floorDef.platform) {
        return { placed: false };
      }
    }
  }

  // Stamp footprint tiles
  for (let ty = topTy; ty <= anchorTy; ty += 1) {
    for (let tx = anchorTx; tx < anchorTx + fp.width; tx += 1) {
      setTile(world, tx, ty, tileType);
    }
  }

  if (!world.multiTileObjects) {
    world.multiTileObjects = {};
  }
  const entry: MultiTileFurnitureEntry = {
    anchorTx,
    anchorTy,
    tileType,
    width: fp.width,
    height: fp.height,
  };
  world.multiTileObjects[anchorKey(anchorTx, anchorTy)] = entry;
  return { placed: true, entry };
}

/** Finds any multi-tile furniture entry occupying tile `(tx, ty)`. */
export function findMultiTileAt(
  world: WorldData,
  tx: number,
  ty: number,
): MultiTileFurnitureEntry | null {
  if (!world.multiTileObjects) return null;
  for (const entry of Object.values(world.multiTileObjects)) {
    const topTy = entry.anchorTy - entry.height + 1;
    if (
      tx >= entry.anchorTx &&
      tx < entry.anchorTx + entry.width &&
      ty >= topTy &&
      ty <= entry.anchorTy
    ) {
      return entry;
    }
  }
  return null;
}

/** Breaks an entire multi-tile furniture piece cleanly and returns its dropped item. */
export function breakMultiTileFurniture(
  world: WorldData,
  tx: number,
  ty: number,
): { broken: boolean; dropItem: ItemId | null; clearedTiles: number } {
  const entry = findMultiTileAt(world, tx, ty);
  if (!entry || !world.multiTileObjects) {
    return { broken: false, dropItem: null, clearedTiles: 0 };
  }
  const topTy = entry.anchorTy - entry.height + 1;
  let clearedTiles = 0;
  for (let y = topTy; y <= entry.anchorTy; y += 1) {
    for (let x = entry.anchorTx; x < entry.anchorTx + entry.width; x += 1) {
      if (inBounds(world, x, y)) {
        setTile(world, x, y, TileType.Air);
        clearedTiles += 1;
      }
    }
  }
  delete world.multiTileObjects[anchorKey(entry.anchorTx, entry.anchorTy)];
  const dropItem = TILE_DEFS[entry.tileType]?.dropItem ?? null;
  return { broken: true, dropItem, clearedTiles };
}

/**
 * Called after a solid floor tile at `(brokenTx, brokenTy)` is mined:
 * any multi-tile furniture resting on top of it loses support and collapses into drops!
 */
export function checkMultiTileSupportCollapse(
  world: WorldData,
  brokenTx: number,
  brokenTy: number,
): ItemId[] {
  if (!world.multiTileObjects) return [];
  const drops: ItemId[] = [];
  const entries = Object.values(world.multiTileObjects);

  for (const entry of entries) {
    const restsOnBrokenTile =
      entry.anchorTy + 1 === brokenTy &&
      brokenTx >= entry.anchorTx &&
      brokenTx < entry.anchorTx + entry.width;
    if (!restsOnBrokenTile) continue;

    const res = breakMultiTileFurniture(world, entry.anchorTx, entry.anchorTy);
    if (res.broken && res.dropItem) {
      drops.push(res.dropItem);
    }
  }
  return drops;
}

/* ============================================================================
 * 2. True Communicating-Vessels Hydrostatic Liquid Leveling
 * ========================================================================== */

export function ensureLiquidLevels(world: WorldData): Uint8Array {
  if (
    !world.liquidLevels ||
    world.liquidLevels.length !== world.width * world.height
  ) {
    const levels = new Uint8Array(world.width * world.height);
    for (let i = 0; i < world.tiles.length; i += 1) {
      if (isLiquidTile(world.tiles[i] as TileType)) {
        levels[i] = 255;
      }
    }
    world.liquidLevels = levels;
  }
  return world.liquidLevels;
}

/**
 * Simulates hydrostatic pressure equalization (communicating vessels) within
 * a region `[minTx..maxTx, minTy..maxTy]`:
 * 1) Gravity falls into Air below.
 * 2) Adjacent same-row tiles equalize liquid levels.
 * 3) Connected U-tube basins transfer volume from a higher surface cell through
 *    a submerged channel to a lower open surface cell until both surfaces equalize!
 */
export function stepCommunicatingVesselsLiquid(
  world: WorldData,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number,
): { transfers: number } {
  const levels = ensureLiquidLevels(world);
  const w = world.width;
  const x0 = Math.max(1, minTx);
  const x1 = Math.min(world.width - 2, maxTx);
  const y0 = Math.max(1, minTy);
  const y1 = Math.min(world.height - 2, maxTy);

  let transfers = 0;

  // Pass 1: Gravity + horizontal pressure spread
  for (let ty = y1; ty >= y0; ty -= 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      const idx = ty * w + tx;
      const tile = world.tiles[idx] as TileType;
      if (!isLiquidTile(tile) || levels[idx] === 0) continue;

      // Fall straight down
      const belowIdx = (ty + 1) * w + tx;
      const belowTile = world.tiles[belowIdx] as TileType;
      if (belowTile === TileType.Air) {
        world.tiles[belowIdx] = tile;
        levels[belowIdx] = levels[idx];
        world.tiles[idx] = TileType.Air;
        levels[idx] = 0;
        transfers += 1;
        continue;
      }
      if (belowTile === tile && levels[belowIdx] < 255) {
        const move = Math.min(levels[idx], 255 - levels[belowIdx]);
        levels[belowIdx] += move;
        levels[idx] -= move;
        if (levels[idx] === 0) world.tiles[idx] = TileType.Air;
        transfers += 1;
        continue;
      }

      // Equalize left & right
      for (const dx of [-1, 1]) {
        const nIdx = ty * w + (tx + dx);
        const nTile = world.tiles[nIdx] as TileType;
        if (nTile === TileType.Air && levels[idx] > 16) {
          const share = Math.floor(levels[idx] / 2);
          world.tiles[nIdx] = tile;
          levels[nIdx] = share;
          levels[idx] -= share;
          transfers += 1;
        } else if (nTile === tile && levels[idx] > levels[nIdx] + 2) {
          const share = Math.floor((levels[idx] - levels[nIdx]) / 2);
          levels[nIdx] += share;
          levels[idx] -= share;
          transfers += 1;
        }
      }
    }
  }

  // Pass 2: True Communicating-Vessels U-tube hydrostatic equalization
  // Find connected liquid components; if highest surface row (smallest ty) is
  // strictly above the lowest open air cell above a liquid cell in the same
  // connected component, transfer liquid from the high surface to the low open cell!
  const visited = new Uint8Array(world.width * world.height);
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      const startIdx = ty * w + tx;
      if (visited[startIdx]) continue;
      const liquidType = world.tiles[startIdx] as TileType;
      if (!isLiquidTile(liquidType) || levels[startIdx] === 0) continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      let highestSurfaceIdx = -1;
      let highestSurfaceTy = Number.POSITIVE_INFINITY;
      let lowestOpenAboveIdx = -1;
      let lowestOpenAboveTy = -1;

      for (let head = 0; head < queue.length && queue.length < 512; head += 1) {
        const cur = queue[head];
        const cx = cur % w;
        const cy = Math.floor(cur / w);

        // Is this a top surface cell (Air above)?
        if (cy > y0 && (world.tiles[(cy - 1) * w + cx] as TileType) === TileType.Air) {
          if (cy < highestSurfaceTy) {
            highestSurfaceTy = cy;
            highestSurfaceIdx = cur;
          }
          // The open air cell above this liquid is a candidate rise target if deeper (larger ty)
          const airAboveIdx = (cy - 1) * w + cx;
          if (cy - 1 > lowestOpenAboveTy) {
            lowestOpenAboveTy = cy - 1;
            lowestOpenAboveIdx = airAboveIdx;
          }
        }

        // Expand 4-neighbors of same liquid
        const neighbors = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
          const nIdx = ny * w + nx;
          if (visited[nIdx]) continue;
          if ((world.tiles[nIdx] as TileType) === liquidType && levels[nIdx] > 0) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      // If high end is strictly above the low end's open air cell, pressure pushes liquid up the low arm!
      if (
        highestSurfaceIdx >= 0 &&
        lowestOpenAboveIdx >= 0 &&
        highestSurfaceTy < lowestOpenAboveTy
      ) {
        const moved = Math.min(255, levels[highestSurfaceIdx]);
        world.tiles[lowestOpenAboveIdx] = liquidType;
        levels[lowestOpenAboveIdx] = moved;
        levels[highestSurfaceIdx] -= moved;
        if (levels[highestSurfaceIdx] <= 0) {
          world.tiles[highestSurfaceIdx] = TileType.Air;
          levels[highestSurfaceIdx] = 0;
        }
        transfers += 1;
      }
    }
  }

  return { transfers };
}
