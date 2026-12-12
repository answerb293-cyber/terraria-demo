import { TILE_SIZE } from '../constants';
import {
  TileSlope,
  TileType,
  type CritterEntity,
  type CritterKind,
  type GameState,
  type WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';
import { addItem } from './InventorySystem';

/**
 * v2.28.0 Critters Ecology (Bug Net + Terrarium + Bait) &
 * Advanced Liquid Physics (Honey/Shimmer mixing, Half-block Waterfalls,
 * Inlet/Outlet Pumps, Bottomless Water Bucket & Super Absorbent Sponge).
 */

export interface CritterSpec {
  kind: CritterKind;
  name: string;
  baitPower: number;
  flying: boolean;
  speed: number;
  color: string;
}

export const CRITTER_SPECS: Record<CritterKind, CritterSpec> = {
  bunny: { kind: 'bunny', name: '兔子', baitPower: 5, flying: false, speed: 32, color: '#f8fafc' },
  squirrel: { kind: 'squirrel', name: '松鼠', baitPower: 5, flying: false, speed: 38, color: '#b45309' },
  bird: { kind: 'bird', name: '小鸟', baitPower: 10, flying: true, speed: 58, color: '#38bdf8' },
  butterfly: { kind: 'butterfly', name: '蝴蝶', baitPower: 25, flying: true, speed: 34, color: '#f472b6' },
  firefly: { kind: 'firefly', name: '萤火虫', baitPower: 20, flying: true, speed: 28, color: '#fde047' },
  snail: { kind: 'snail', name: '蜗牛', baitPower: 15, flying: false, speed: 12, color: '#94a3b8' },
  worm: { kind: 'worm', name: '蠕虫', baitPower: 25, flying: false, speed: 16, color: '#fda4af' },
};

export const ALL_CRITTER_KINDS: readonly CritterKind[] = [
  'bunny',
  'squirrel',
  'bird',
  'butterfly',
  'firefly',
  'snail',
  'worm',
];

const LIQUID_TILES: ReadonlySet<TileType> = new Set([
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.HoneyTile,
  TileType.ShimmerLiquid,
]);

export function isLiquidTile(tile: TileType): boolean {
  return LIQUID_TILES.has(tile);
}

/* ============================================================================
 * 1. Wildlife Critters & Bug Net Catching
 * ========================================================================== */

export function spawnCritter(
  state: GameState,
  kind: CritterKind,
  x: number,
  y: number,
): CritterEntity {
  const spec = CRITTER_SPECS[kind];
  if (!state.critters) {
    state.critters = [];
  }
  const critter: CritterEntity = {
    id: state.nextEntityId,
    kind,
    x,
    y,
    vx: spec.speed,
    vy: 0,
    facing: 1,
    aiTimer: 1.5,
    baitPower: spec.baitPower,
  };
  state.nextEntityId += 1;
  state.critters.push(critter);
  return critter;
}

export function updateCritters(state: GameState, dt: number): void {
  const critters = state.critters;
  if (!critters || critters.length === 0 || dt <= 0) return;

  for (const c of critters) {
    const spec = CRITTER_SPECS[c.kind];
    c.aiTimer -= dt;
    if (c.aiTimer <= 0) {
      c.facing = c.facing === 1 ? -1 : 1;
      c.vx = c.facing * spec.speed;
      c.vy = spec.flying ? (c.id % 2 === 0 ? -18 : 18) : 0;
      c.aiTimer = 1.8;
    }
    c.x += c.vx * dt;
    if (spec.flying) {
      c.y += c.vy * dt;
    }
  }
}

/**
 * Swings the Bug Net around `(worldX, worldY)` (radius 48px), catching all
 * critters inside and awarding `critter_bait` (usable as fishing bait or Terrarium material).
 */
export function catchCritterWithBugNet(
  state: GameState,
  worldX: number,
  worldY: number,
  radiusPx = 48,
  callbacks?: CombatCallbacks,
): { caught: CritterKind[]; totalBaitPower: number } {
  const critters = state.critters;
  if (!critters || critters.length === 0) {
    return { caught: [], totalBaitPower: 0 };
  }
  const caught: CritterKind[] = [];
  let totalBaitPower = 0;

  for (let i = critters.length - 1; i >= 0; i -= 1) {
    const c = critters[i];
    if (Math.hypot(c.x - worldX, c.y - worldY) <= radiusPx) {
      caught.push(c.kind);
      totalBaitPower += c.baitPower;
      critters.splice(i, 1);
      addItem(state.player, 'critter_bait', 1);
      const spec = CRITTER_SPECS[c.kind];
      callbacks?.onFloatingText?.(c.x, c.y - 8, `🕸 捕获${spec.name}`, spec.color);
    }
  }
  return { caught, totalBaitPower };
}

/* ============================================================================
 * 2. Advanced Liquid Mixing, Half-Block Waterfalls, Pumps & Bucket/Sponge
 * ========================================================================== */

/**
 * Classic Terraria liquid-mixing solidification matrix:
 * - Water + Lava -> ObsidianBrick
 * - Water + Honey -> HoneyBlock
 * - Lava + Honey -> CrispyHoneyBlock
 * - Any liquid (Water/Lava/Honey) + Shimmer -> AetheriumBlock
 */
export function resolveLiquidMix(
  a: TileType,
  b: TileType,
): TileType | null {
  if (a === b) return null;
  if (!isLiquidTile(a) || !isLiquidTile(b)) return null;

  const pair = new Set<TileType>([a, b]);
  if (pair.has(TileType.ShimmerLiquid)) {
    return TileType.AetheriumBlock;
  }
  if (pair.has(TileType.WaterTile) && pair.has(TileType.LavaTile)) {
    return TileType.ObsidianBrick;
  }
  if (pair.has(TileType.WaterTile) && pair.has(TileType.HoneyTile)) {
    return TileType.HoneyBlock;
  }
  if (pair.has(TileType.LavaTile) && pair.has(TileType.HoneyTile)) {
    return TileType.CrispyHoneyBlock;
  }
  return null;
}

/**
 * Checks the 4 cardinal neighbors of a liquid tile at `(tx, ty)`. If an
 * incompatible liquid touches it, solidifies `(tx, ty)` into the mixed block!
 */
export function applyLiquidMixAt(
  world: WorldData,
  tx: number,
  ty: number,
): TileType | null {
  const self = getTile(world, tx, ty);
  if (!isLiquidTile(self)) return null;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const neighbor = getTile(world, tx + dx, ty + dy);
    const mixed = resolveLiquidMix(self, neighbor);
    if (mixed !== null) {
      setTile(world, tx, ty, mixed);
      return mixed;
    }
  }
  return null;
}

/**
 * Returns true if a decorative waterfall spills from a liquid tile adjacent
 * to a hammered Half-block (`TileSlope.Half`) with open air below.
 */
export function isWaterfallTile(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (!world.tileSlopes) return false;
  const slope = world.tileSlopes[ty * world.width + tx] as TileSlope;
  if (slope !== TileSlope.Half) return false;
  const left = getTile(world, tx - 1, ty);
  const right = getTile(world, tx + 1, ty);
  const below = getTile(world, tx, ty + 1);
  return (isLiquidTile(left) || isLiquidTile(right)) && below === TileType.Air;
}

/**
 * Transfers one liquid tile from an Inlet Pump's vicinity to an Outlet Pump's
 * vicinity when connected by a triggered red-wire circuit!
 */
export function transferLiquidBetweenPumps(
  world: WorldData,
  inletTx: number,
  inletTy: number,
  outletTx: number,
  outletTy: number,
): { transferred: boolean; liquid?: TileType } {
  const offsets = [
    [0, 0],
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ];
  let sourceLiquid: TileType | null = null;
  let srcTx = inletTx;
  let srcTy = inletTy;

  for (const [dx, dy] of offsets) {
    const t = getTile(world, inletTx + dx, inletTy + dy);
    if (isLiquidTile(t)) {
      sourceLiquid = t;
      srcTx = inletTx + dx;
      srcTy = inletTy + dy;
      break;
    }
  }
  if (sourceLiquid === null) {
    return { transferred: false };
  }

  // Place liquid at an open tile adjacent to the outlet pump (prefer below/above/sides)
  const outOffsets = [
    [0, 1],
    [-1, 0],
    [1, 0],
    [0, -1],
  ];
  for (const [dx, dy] of outOffsets) {
    const otx = outletTx + dx;
    const oty = outletTy + dy;
    if (getTile(world, otx, oty) === TileType.Air) {
      setTile(world, srcTx, srcTy, TileType.Air);
      setTile(world, otx, oty, sourceLiquid);
      applyLiquidMixAt(world, otx, oty);
      return { transferred: true, liquid: sourceLiquid };
    }
  }
  return { transferred: false };
}

/** Bottomless Water Bucket: infinitely pours WaterTile at `(tx, ty)` if Air. */
export function useBottomlessWaterBucket(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (getTile(world, tx, ty) !== TileType.Air) return false;
  setTile(world, tx, ty, TileType.WaterTile);
  applyLiquidMixAt(world, tx, ty);
  return true;
}

/** Super Absorbent Sponge: drains all liquid tiles in a 3×3 area around `(tx, ty)`. */
export function useSuperAbsorbentSponge(
  world: WorldData,
  tx: number,
  ty: number,
): number {
  let drained = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const t = getTile(world, tx + dx, ty + dy);
      if (isLiquidTile(t)) {
        setTile(world, tx + dx, ty + dy, TileType.Air);
        drained += 1;
      }
    }
  }
  return drained;
}

/** Helper to compute world center pixel of a tile for critter/liquid particles. */
export function tileCenterPx(tx: number, ty: number): { x: number; y: number } {
  return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
}
