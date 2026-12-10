import {
  ITEMS,
  PLAYER_REACH_TILES,
  TILE_DEFS,
  TILE_SIZE,
} from '../constants';
import { TileType, WallType } from '../types';
import type { GameState, PlayerState, WorldData } from '../types';
import { getTile, inBounds } from '../world/WorldGen';
import { isHammerItem } from './SandAndSlopeSystem';

export type SmartCursorMode = 'mine' | 'place' | 'torch' | 'hammer' | 'wall';

export interface SmartCursorTarget {
  tx: number;
  ty: number;
  mode: SmartCursorMode;
}

interface CursorFrame {
  /** Player centre in tile space. */
  pxT: number;
  pyT: number;
  pMinTx: number;
  pMaxTx: number;
  pMinTy: number;
  pMaxTy: number;
  dirX: number;
  dirY: number;
  reach: number;
}

const EPSILON = 1e-6;
const TILE_CENTER = 0.5;

/** Read-only wall lookup: never materialises a missing wall array. */
function readWall(world: WorldData, tx: number, ty: number): WallType {
  if (!inBounds(world, tx, ty)) {
    return WallType.None;
  }
  const walls = world.walls;
  if (!walls) {
    return WallType.None;
  }
  return (walls[ty * world.width + tx] ?? WallType.None) as WallType;
}

function isSolidOrPlatform(tile: TileType): boolean {
  const def = TILE_DEFS[tile];
  if (!def) {
    return false;
  }
  return def.solid || def.platform;
}

/** A placement needs a neighbouring solid/platform tile or a background wall. */
function hasPlacementSupport(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (readWall(world, tx, ty) !== WallType.None) {
    return true;
  }
  return (
    isSolidOrPlatform(getTile(world, tx - 1, ty)) ||
    isSolidOrPlatform(getTile(world, tx + 1, ty)) ||
    isSolidOrPlatform(getTile(world, tx, ty - 1)) ||
    isSolidOrPlatform(getTile(world, tx, ty + 1))
  );
}

function tileOverlapsPlayer(
  player: PlayerState,
  tx: number,
  ty: number,
): boolean {
  const left = tx * TILE_SIZE;
  const top = ty * TILE_SIZE;
  return (
    left < player.x + player.width &&
    left + TILE_SIZE > player.x &&
    top < player.y + player.height &&
    top + TILE_SIZE > player.y
  );
}

function buildFrame(
  player: PlayerState,
  mouseWorldX: number,
  mouseWorldY: number,
  maxReachTiles?: number,
): CursorFrame {
  const px = player.x + player.width / 2;
  const py = player.y + player.height / 2;
  const width = Math.max(0, player.width);
  const height = Math.max(0, player.height);

  const mouseDx = mouseWorldX - px;
  const mouseDy = mouseWorldY - py;
  const magnitude = Math.hypot(mouseDx, mouseDy);

  let dirX: number;
  let dirY: number;
  if (magnitude <= EPSILON) {
    dirX = player.facing;
    dirY = 0;
  } else {
    dirX = mouseDx / magnitude;
    dirY = mouseDy / magnitude;
  }

  const rawReach = maxReachTiles ?? PLAYER_REACH_TILES;
  const reach = Number.isFinite(rawReach)
    ? Math.max(0.5, rawReach)
    : PLAYER_REACH_TILES;

  return {
    pxT: px / TILE_SIZE,
    pyT: py / TILE_SIZE,
    pMinTx: Math.floor(player.x / TILE_SIZE),
    pMaxTx: Math.floor((player.x + Math.max(0, width - EPSILON)) / TILE_SIZE),
    pMinTy: Math.floor(player.y / TILE_SIZE),
    pMaxTy: Math.floor((player.y + Math.max(0, height - EPSILON)) / TILE_SIZE),
    dirX,
    dirY,
    reach,
  };
}

function tileBounds(
  frame: CursorFrame,
  world: WorldData,
): { minTx: number; maxTx: number; minTy: number; maxTy: number } {
  return {
    minTx: Math.max(0, Math.floor(frame.pxT - frame.reach)),
    maxTx: Math.min(world.width - 1, Math.ceil(frame.pxT + frame.reach)),
    minTy: Math.max(0, Math.floor(frame.pyT - frame.reach)),
    maxTy: Math.min(world.height - 1, Math.ceil(frame.pyT + frame.reach)),
  };
}

function findMiningTarget(
  state: GameState,
  frame: CursorFrame,
  miningPower: number,
): SmartCursorTarget | null {
  const world = state.world;
  const bounds = tileBounds(frame, world);
  const horizontalAim = Math.abs(frame.dirY) < 0.45;
  const downwardAim = frame.dirY >= 0.45;
  const upwardAim = frame.dirY <= -0.45;

  let bestScore = Number.NEGATIVE_INFINITY;
  let best: SmartCursorTarget | null = null;

  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty += 1) {
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx += 1) {
      const tile = getTile(world, tx, ty);
      if (
        tile === TileType.Air ||
        tile === TileType.WaterTile ||
        tile === TileType.LavaTile
      ) {
        continue;
      }

      const def = TILE_DEFS[tile];
      if (!def || def.hardness <= 0 || miningPower < def.minPickaxePower) {
        continue;
      }

      const vx = tx + TILE_CENTER - frame.pxT;
      const vy = ty + TILE_CENTER - frame.pyT;
      const distance = Math.hypot(vx, vy);
      if (distance > frame.reach) {
        continue;
      }

      const dot = vx * frame.dirX + vy * frame.dirY;
      // Stay on the cursor's half-space, with a small tolerance so blocks
      // directly beside the player are still reachable.
      if (dot <= -0.25) {
        continue;
      }

      const perp = Math.abs(vx * frame.dirY - vy * frame.dirX);
      let score = -distance * 0.6 - perp * 1.5 + Math.min(dot, 0) * 0.5;

      if (horizontalAim && dot > 0) {
        // Carve a two-tile-high walking tunnel at body height.
        if (ty >= frame.pMinTy && ty <= frame.pMaxTy) {
          score += 6;
        }
      } else if (downwardAim) {
        // Prefer the floor under the player and the diagonal forward-down
        // step so holding the cursor low digs stairs or a shaft.
        if (ty >= frame.pMaxTy + 1) {
          score += 4.5;
          if (Math.abs(vx) < 2.5) {
            score += 0.75;
          }
        }
      } else if (upwardAim) {
        // Prefer the two-tile-wide ceiling directly overhead.
        if (ty <= frame.pMinTy - 1 && Math.abs(vx) <= 1.5) {
          score += 5.5;
          if (ty <= frame.pMinTy - 2) {
            score += 0.75;
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = { tx, ty, mode: 'mine' };
      }
    }
  }

  return best;
}

function findTorchTarget(
  state: GameState,
  frame: CursorFrame,
  mouseWorldX: number,
  mouseWorldY: number,
): SmartCursorTarget | null {
  const world = state.world;
  const player = state.player;
  const bounds = tileBounds(frame, world);
  const mouseTx = Math.floor(mouseWorldX / TILE_SIZE);
  const mouseTy = Math.floor(mouseWorldY / TILE_SIZE);

  let bestScore = Number.NEGATIVE_INFINITY;
  let best: SmartCursorTarget | null = null;

  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty += 1) {
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx += 1) {
      if (getTile(world, tx, ty) !== TileType.Air) {
        continue;
      }
      if (tileOverlapsPlayer(player, tx, ty)) {
        continue;
      }
      if (!hasPlacementSupport(world, tx, ty)) {
        continue;
      }

      const vx = tx + TILE_CENTER - frame.pxT;
      const vy = ty + TILE_CENTER - frame.pyT;
      if (Math.hypot(vx, vy) > frame.reach) {
        continue;
      }

      const mouseDistance = Math.hypot(tx - mouseTx, ty - mouseTy);
      const light = world.light[ty * world.width + tx] ?? 0;
      // Closer to the mouse wins; darker cells win among equally close ones.
      const score = -mouseDistance * 2 - light * 4;

      if (score > bestScore) {
        bestScore = score;
        best = { tx, ty, mode: 'torch' };
      }
    }
  }

  return best;
}

function findPlacementTarget(
  state: GameState,
  frame: CursorFrame,
  mouseWorldX: number,
  mouseWorldY: number,
  tileType: TileType,
): SmartCursorTarget | null {
  const world = state.world;
  const player = state.player;
  const def = TILE_DEFS[tileType];
  if (!def) {
    return null;
  }
  const bounds = tileBounds(frame, world);
  const mouseTx = Math.floor(mouseWorldX / TILE_SIZE);
  const mouseTy = Math.floor(mouseWorldY / TILE_SIZE);
  const horizontalAim = Math.abs(frame.dirY) < 0.5;

  let bestScore = Number.NEGATIVE_INFINITY;
  let best: SmartCursorTarget | null = null;

  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty += 1) {
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx += 1) {
      if (getTile(world, tx, ty) !== TileType.Air) {
        continue;
      }
      // Solid blocks may not be placed inside the player's body; platforms
      // and other non-solid furniture can safely overlap.
      if (def.solid && tileOverlapsPlayer(player, tx, ty)) {
        continue;
      }
      if (!hasPlacementSupport(world, tx, ty)) {
        continue;
      }

      const vx = tx + TILE_CENTER - frame.pxT;
      const vy = ty + TILE_CENTER - frame.pyT;
      const distance = Math.hypot(vx, vy);
      if (distance > frame.reach) {
        continue;
      }

      const dot = vx * frame.dirX + vy * frame.dirY;
      const perp = Math.abs(vx * frame.dirY - vy * frame.dirX);
      const mouseDistance = Math.hypot(tx - mouseTx, ty - mouseTy);

      let score = -mouseDistance * 2 - distance * 0.25 - perp * 0.35;

      // Bridge/path autolayout: while aiming sideways, the row just under the
      // player's feet (or at the foot line for platforms) gets top priority,
      // so holding the button lays a smooth walkway.
      if (
        horizontalAim &&
        dot > -0.25 &&
        (ty === frame.pMaxTy + 1 || ty === frame.pMaxTy)
      ) {
        score += 8;
        if (dot > 0) {
          score += 1;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = { tx, ty, mode: 'place' };
      }
    }
  }

  return best;
}

function findWallTarget(
  state: GameState,
  frame: CursorFrame,
  mouseWorldX: number,
  mouseWorldY: number,
): SmartCursorTarget | null {
  const world = state.world;
  const bounds = tileBounds(frame, world);
  const mouseTx = Math.floor(mouseWorldX / TILE_SIZE);
  const mouseTy = Math.floor(mouseWorldY / TILE_SIZE);

  let bestScore = Number.NEGATIVE_INFINITY;
  let best: SmartCursorTarget | null = null;

  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty += 1) {
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx += 1) {
      if (readWall(world, tx, ty) !== WallType.None) {
        continue;
      }

      const vx = tx + TILE_CENTER - frame.pxT;
      const vy = ty + TILE_CENTER - frame.pyT;
      if (Math.hypot(vx, vy) > frame.reach) {
        continue;
      }

      const mouseDistance = Math.hypot(tx - mouseTx, ty - mouseTy);
      const score = -mouseDistance * 2;

      if (score > bestScore) {
        bestScore = score;
        best = { tx, ty, mode: 'wall' };
      }
    }
  }

  return best;
}

function findHammerTarget(
  state: GameState,
  frame: CursorFrame,
  mouseWorldX: number,
  mouseWorldY: number,
): SmartCursorTarget | null {
  const world = state.world;
  const bounds = tileBounds(frame, world);
  const mouseTx = Math.floor(mouseWorldX / TILE_SIZE);
  const mouseTy = Math.floor(mouseWorldY / TILE_SIZE);

  let bestScore = Number.NEGATIVE_INFINITY;
  let best: SmartCursorTarget | null = null;

  for (let ty = bounds.minTy; ty <= bounds.maxTy; ty += 1) {
    for (let tx = bounds.minTx; tx <= bounds.maxTx; tx += 1) {
      const tile = getTile(world, tx, ty);
      const solid = TILE_DEFS[tile]?.solid ?? false;
      const removableWall =
        tile === TileType.Air &&
        readWall(world, tx, ty) !== WallType.None;
      if (!solid && !removableWall) {
        continue;
      }

      const vx = tx + TILE_CENTER - frame.pxT;
      const vy = ty + TILE_CENTER - frame.pyT;
      if (Math.hypot(vx, vy) > frame.reach) {
        continue;
      }

      const mouseDistance = Math.hypot(tx - mouseTx, ty - mouseTy);
      // Solid blocks are the primary hammer target; walls are the fallback.
      const score = -mouseDistance * 2 + (solid ? 3 : 0);

      if (score > bestScore) {
        bestScore = score;
        best = { tx, ty, mode: 'hammer' };
      }
    }
  }

  return best;
}

/**
 * Resolve the tile the player actually wants to act on when smart cursor is
 * enabled. Returns `null` when smart cursor is off, the hand is empty, or the
 * held item has no smart-cursor behaviour.
 */
export function resolveSmartCursorTarget(
  state: GameState,
  mouseWorldX: number,
  mouseWorldY: number,
  maxReachTiles?: number,
): SmartCursorTarget | null {
  if (!state.smartCursorEnabled) {
    return null;
  }

  const player = state.player;
  const selected = player.inventory[player.selectedSlot];
  if (!selected) {
    return null;
  }

  const item = ITEMS[selected.itemId];
  if (!item) {
    return null;
  }

  const frame = buildFrame(player, mouseWorldX, mouseWorldY, maxReachTiles);

  if (item.category === 'pickaxe') {
    return findMiningTarget(state, frame, item.miningPower ?? 1);
  }

  if (selected.itemId === 'torch') {
    return findTorchTarget(state, frame, mouseWorldX, mouseWorldY);
  }

  if (item.category === 'block' && item.tileType !== undefined) {
    return findPlacementTarget(
      state,
      frame,
      mouseWorldX,
      mouseWorldY,
      item.tileType,
    );
  }

  if (item.category === 'wall') {
    return findWallTarget(state, frame, mouseWorldX, mouseWorldY);
  }

  if (isHammerItem(selected.itemId)) {
    return findHammerTarget(state, frame, mouseWorldX, mouseWorldY);
  }

  return null;
}

/**
 * Smart-cursor-aware tile cursor. Falls back to the raw mouse tile when no
 * smart target is available, while reporting which path was used.
 */
export function getEffectiveTileCursor(
  state: GameState,
  mouseWorldX: number,
  mouseWorldY: number,
  maxReachTiles?: number,
): { tx: number; ty: number; isSmart: boolean; mode?: SmartCursorMode } {
  const smart = resolveSmartCursorTarget(
    state,
    mouseWorldX,
    mouseWorldY,
    maxReachTiles,
  );

  if (smart) {
    return { tx: smart.tx, ty: smart.ty, isSmart: true, mode: smart.mode };
  }

  return {
    tx: Math.floor(mouseWorldX / TILE_SIZE),
    ty: Math.floor(mouseWorldY / TILE_SIZE),
    isSmart: false,
  };
}
