import {
  GRAVITY,
  MAX_FALL_SPEED,
  TILE_DEFS,
  TILE_SIZE,
} from '../constants';
import { TileSlope, TileType, WallType } from '../types';
import type {
  FallingSandEntity,
  GameState,
  ItemId,
  WorldData,
} from '../types';
import { getTile, inBounds, setTile } from '../world/WorldGen';
import { damagePlayer } from './CombatSystem';

export interface SandboxCallbacks {
  onMarkTileDirty?: (tx: number, ty: number) => void;
  onTileMutated?: (tx: number, ty: number) => void;
  onPlayPlace?: () => void;
  onPlayBreak?: () => void;
  onPlayerHurt?: () => void;
  onDropItem?: (x: number, y: number, itemId: ItemId, count: number) => void;
  onFloatingText?: (x: number, y: number, text: string, color: string) => void;
  onStatusMessage?: (msg: string) => void;
}

const HAMMER_ITEM_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
]);

/** Tiles a hammer cannot reshape (containers, doors and wired traps). */
const UNHAMMERABLE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DoorClosed,
  TileType.DoorOpen,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
]);

const MAX_COLLAPSE_COLUMN = 48;
const FALLING_SAND_DAMAGE_ENEMY = 18;
const FALLING_SAND_DAMAGE_PLAYER = 12;
const FALLING_SAND_SIZE = TILE_SIZE;

export function isHammerItem(itemId: ItemId | null | undefined): boolean {
  return itemId !== null && itemId !== undefined && HAMMER_ITEM_IDS.has(itemId);
}

/** Tiles that obey sand physics and cascade downward when unsupported. */
export function isGravitySandTile(tile: TileType): boolean {
  return tile === TileType.SandBlock || tile === TileType.Pearlsand;
}

export function getTileSlope(world: WorldData, tx: number, ty: number): TileSlope {
  if (!world.tileSlopes || !inBounds(world, tx, ty)) {
    return TileSlope.Full;
  }
  return world.tileSlopes[ty * world.width + tx] as TileSlope;
}

export function setTileSlope(
  world: WorldData,
  tx: number,
  ty: number,
  slope: TileSlope,
): void {
  if (!inBounds(world, tx, ty)) {
    return;
  }

  // Keep zero-slope worlds allocation-free: slopes are only materialized once
  // a tile is actually reshaped away from Full.
  if (slope === TileSlope.Full && !world.tileSlopes) {
    return;
  }

  if (!world.tileSlopes) {
    world.tileSlopes = new Uint8Array(world.width * world.height);
  }
  world.tileSlopes[ty * world.width + tx] = slope;
}

export function cycleTileSlope(
  world: WorldData,
  tx: number,
  ty: number,
): TileSlope {
  const current = getTileSlope(world, tx, ty);
  const next = ((current + 1) % 4) as TileSlope;
  setTileSlope(world, tx, ty, next);
  return next;
}

function spawnDust(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
): void {
  const particles = state.particles;
  if (!particles) {
    return;
  }

  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 22 + Math.random() * 55;
    const life = 0.3 + Math.random() * 0.3;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      color,
      size: 1 + Math.floor(Math.random() * 2),
      life,
      maxLife: life,
      gravity: 420,
    });
  }
}

function particleColorForTile(tile: TileType): string {
  switch (tile) {
    case TileType.SandBlock:
    case TileType.SandstoneBlock:
    case TileType.HardenedSandstone:
      return '#eab308';
    case TileType.Pearlsand:
      return '#f0abfc';
    case TileType.SnowBlock:
    case TileType.IceBlock:
      return '#e0f2fe';
    case TileType.Wood:
    case TileType.TreeTrunk:
      return '#a16207';
    case TileType.CorruptGrass:
    case TileType.Ebonstone:
      return '#6b21a8';
    default:
      return '#94a3b8';
  }
}

export function useHammerAt(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: SandboxCallbacks,
): 'sloped' | 'wall_broken' | 'none' {
  const world = state.world;
  if (!inBounds(world, tx, ty)) {
    return 'none';
  }

  const tile = getTile(world, tx, ty);
  if (UNHAMMERABLE_TILES.has(tile)) {
    return 'none';
  }

  // 1) Reshape a solid block into a half block / 45-degree slope.
  if (TILE_DEFS[tile].solid) {
    cycleTileSlope(world, tx, ty);
    callbacks?.onMarkTileDirty?.(tx, ty);
    callbacks?.onPlayPlace?.();
    spawnDust(
      state,
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      particleColorForTile(tile),
      4,
    );
    return 'sloped';
  }

  // 2) Break a background wall on an otherwise empty tile.
  if (!TILE_DEFS[tile].solid) {
    const index = ty * world.width + tx;
    const wall = world.walls?.[index];

    if (wall !== undefined && wall !== WallType.None) {
      if (wall === WallType.DungeonWall && !state.skeletron?.defeated) {
        callbacks?.onStatusMessage?.('需要击败骷髅王才能敲碎地牢砖墙');
        return 'none';
      }

      world.walls![index] = WallType.None;
      if (wall === WallType.WoodWall) {
        callbacks?.onDropItem?.(
          tx * TILE_SIZE + TILE_SIZE / 2,
          ty * TILE_SIZE + TILE_SIZE / 2,
          'wood_wall',
          1,
        );
      }
      callbacks?.onMarkTileDirty?.(tx, ty);
      callbacks?.onPlayBreak?.();
      spawnDust(
        state,
        tx * TILE_SIZE + TILE_SIZE / 2,
        ty * TILE_SIZE + TILE_SIZE / 2,
        wall === WallType.DungeonWall ? '#64748b' : '#a16207',
        4,
      );
      return 'wall_broken';
    }
  }

  return 'none';
}

function isFreeSandCell(tile: TileType): boolean {
  return tile === TileType.Air || tile === TileType.WaterTile;
}

export function triggerSandCollapse(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: SandboxCallbacks,
): number {
  const world = state.world;
  if (!inBounds(world, tx, ty)) {
    return 0;
  }

  const firstY = ty - 1;
  const lastY = Math.max(0, firstY - (MAX_COLLAPSE_COLUMN - 1));
  let collapsed = 0;

  for (let y = firstY; y >= lastY; y -= 1) {
    const tile = getTile(world, tx, y);
    if (!isGravitySandTile(tile)) {
      continue;
    }

    const below = getTile(world, tx, y + 1);
    if (!isFreeSandCell(below)) {
      // This sand is supported; keep scanning upward so a floating sand
      // pocket separated by an air gap can still collapse.
      continue;
    }

    setTile(world, tx, y, TileType.Air);
    setTileSlope(world, tx, y, TileSlope.Full);

    if (!state.fallingSands) {
      state.fallingSands = [];
    }
    const fallingSands = state.fallingSands;

    const sand: FallingSandEntity = {
      id: state.nextEntityId,
      x: tx * TILE_SIZE,
      y: y * TILE_SIZE,
      vy: 20,
      tileType: tile,
    };
    state.nextEntityId += 1;
    fallingSands.push(sand);

    callbacks?.onMarkTileDirty?.(tx, y);
    collapsed += 1;
  }

  return collapsed;
}

interface SandLanding {
  tx: number;
  ty: number;
}

function findSandLanding(
  world: WorldData,
  sand: FallingSandEntity,
  nextBottom: number,
): SandLanding | null {
  const tx = Math.floor((sand.x + FALLING_SAND_SIZE / 2) / TILE_SIZE);
  if (tx < 0 || tx >= world.width) {
    return null;
  }

  const startBottom = sand.y + FALLING_SAND_SIZE;
  const startTy = Math.floor(startBottom / TILE_SIZE);
  const endTy = Math.floor((nextBottom - 1e-6) / TILE_SIZE);

  let landingRow = -1;
  for (let ty = Math.max(0, startTy); ty <= endTy; ty += 1) {
    if (ty >= world.height || TILE_DEFS[getTile(world, tx, ty)].solid) {
      landingRow = ty;
      break;
    }
  }

  if (landingRow < 0 && nextBottom > world.height * TILE_SIZE) {
    landingRow = world.height;
  }

  if (landingRow < 0) {
    return null;
  }

  let landTy = Math.min(world.height - 1, landingRow - 1);
  while (landTy > 0 && !isFreeSandCell(getTile(world, tx, landTy))) {
    landTy -= 1;
  }

  return { tx, ty: Math.max(0, landTy) };
}

function sandOverlapsBody(
  sand: FallingSandEntity,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  return (
    sand.x < x + width &&
    sand.x + FALLING_SAND_SIZE > x &&
    sand.y < y + height &&
    sand.y + FALLING_SAND_SIZE > y
  );
}

function applySandImpactDamage(
  state: GameState,
  sand: FallingSandEntity,
  callbacks?: SandboxCallbacks,
): void {
  const enemies = state.enemies;
  if (enemies) {
    for (const enemy of enemies) {
      if (enemy.hp <= 0 || enemy.invulnTimer > 0) {
        continue;
      }
      if (
        !sandOverlapsBody(sand, enemy.x, enemy.y, enemy.width, enemy.height)
      ) {
        continue;
      }
      enemy.hp = Math.max(0, enemy.hp - FALLING_SAND_DAMAGE_ENEMY);
      enemy.invulnTimer = 0.35;
      enemy.hitFlashTimer = 0.15;
    }
  }

  const player = state.player;
  if (
    player &&
    !player.dead &&
    sandOverlapsBody(sand, player.x, player.y, player.width, player.height)
  ) {
    damagePlayer(state, FALLING_SAND_DAMAGE_PLAYER, 0, {
      onHurt: callbacks?.onPlayerHurt,
      onFloatingText: callbacks?.onFloatingText,
      onStatusMessage: callbacks?.onStatusMessage,
      onDropItem: callbacks?.onDropItem,
    });
  }
}

export function updateFallingSands(
  state: GameState,
  dt: number,
  callbacks?: SandboxCallbacks,
): void {
  const sands = state.fallingSands;
  if (!sands || sands.length === 0) {
    return;
  }
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  const world = state.world;

  for (let i = sands.length - 1; i >= 0; i -= 1) {
    const sand = sands[i];
    sand.vy = Math.min(sand.vy + GRAVITY * dt, MAX_FALL_SPEED);

    const nextBottom = sand.y + FALLING_SAND_SIZE + sand.vy * dt;
    const landing = findSandLanding(world, sand, nextBottom);

    if (landing) {
      sand.x = landing.tx * TILE_SIZE;
      sand.y = landing.ty * TILE_SIZE;
    } else {
      sand.y = nextBottom - FALLING_SAND_SIZE;
    }

    applySandImpactDamage(state, sand, callbacks);

    if (!landing) {
      continue;
    }

    setTile(world, landing.tx, landing.ty, sand.tileType);
    setTileSlope(world, landing.tx, landing.ty, TileSlope.Full);

    callbacks?.onMarkTileDirty?.(landing.tx, landing.ty);
    callbacks?.onTileMutated?.(landing.tx, landing.ty);
    spawnDust(
      state,
      landing.tx * TILE_SIZE + TILE_SIZE / 2,
      landing.ty * TILE_SIZE + TILE_SIZE / 2,
      particleColorForTile(sand.tileType),
      4,
    );

    sands.splice(i, 1);
  }
}

export function drawFallingSands(
  ctx: CanvasRenderingContext2D,
  state: GameState,
): void {
  const sands = state.fallingSands;
  if (!sands || sands.length === 0) {
    return;
  }

  for (const sand of sands) {
    const px = Math.round(sand.x);
    const py = Math.round(sand.y);

    if (sand.tileType === TileType.Pearlsand) {
      // Pink-violet crystal sand trail and faceted pearl sand block.
      ctx.fillStyle = 'rgba(240, 171, 252, 0.5)';
      ctx.fillRect(px + 3, py - 6, 2, 4);
      ctx.fillRect(px + 10, py - 4, 2, 3);
      ctx.fillStyle = 'rgba(233, 213, 255, 0.35)';
      ctx.fillRect(px + 6, py - 10, 2, 5);

      ctx.fillStyle = '#701a75';
      ctx.fillRect(px, py, FALLING_SAND_SIZE, FALLING_SAND_SIZE);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(px + 1, py + 1, FALLING_SAND_SIZE - 2, FALLING_SAND_SIZE - 2);
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(px + 2, py + 2, FALLING_SAND_SIZE - 5, FALLING_SAND_SIZE - 5);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(px + 3, py + 3, 4, 3);
      ctx.fillRect(px + 10, py + 7, 2, 3);
      ctx.fillStyle = '#fdf2f8';
      ctx.fillRect(px + 3, py + 3, 1, 1);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(px + 9, py + 9, 4, 4);
      ctx.fillRect(px + 11, py + 3, 2, 2);
      continue;
    }

    // Trailing grit streaks above the falling block.
    ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.fillRect(px + 3, py - 6, 2, 4);
    ctx.fillRect(px + 10, py - 4, 2, 3);
    ctx.fillStyle = 'rgba(234, 179, 8, 0.28)';
    ctx.fillRect(px + 6, py - 10, 2, 5);

    // Golden pixel sand block.
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(px, py, FALLING_SAND_SIZE, FALLING_SAND_SIZE);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(px + 1, py + 1, FALLING_SAND_SIZE - 2, FALLING_SAND_SIZE - 2);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(px + 3, py + 3, 4, 3);
    ctx.fillStyle = '#a16207';
    ctx.fillRect(px + 9, py + 9, 4, 4);
    ctx.fillRect(px + 11, py + 3, 2, 2);
  }
}
