import { TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  GameState,
  Particle,
  PlayerState,
  WorldData,
} from '../types';
import { getTile, inBounds, setTile } from '../world/WorldGen';
import { hasAccessory } from './InventorySystem';

export const MAX_PLAYER_BREATH = 200;
export const LIQUID_STEP_INTERVAL = 0.085;

const MAX_ACTIVE_LIQUID_CELLS = 2400;
const MAX_STEPS_PER_UPDATE = 12;
const DROWN_DAMAGE_INTERVAL = 0.9;
const DROWN_DAMAGE = 12;
const MAX_PARTICLES = 560;

export interface LiquidCallbacks {
  onMarkTileDirty?: (tx: number, ty: number) => void;
  onPlaySplash?: () => void;
  onPlayerHurt?: () => void;
  onFloatingText?: (x: number, y: number, text: string, color: string) => void;
  onStatusMessage?: (msg: string) => void;
}

/** Only cells near recent edits are simulated; oceans and ponds stay asleep. */
const activeLiquidCells = new WeakMap<WorldData, Set<number>>();
const liquidTimers = new WeakMap<WorldData, number>();
const breathBubbleTimers = new WeakMap<PlayerState, number>();

const STEAM_COLORS = ['#e2e8f0', '#f8fafc'] as const;
const BUBBLE_COLORS = ['#bae6fd', '#e0f2fe'] as const;
const SHIMMER_MOTE_COLORS = ['#e879f9', '#67e8f9'] as const;
const LIQUID_NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, -1],
  [-1, 0],
  [1, 0],
];

let horizontalFlowToggle = 0;

function isLiquid(tile: TileType): boolean {
  return tile === TileType.WaterTile || tile === TileType.LavaTile;
}

function oppositeLiquid(tile: TileType): TileType | null {
  if (tile === TileType.WaterTile) {
    return TileType.LavaTile;
  }
  if (tile === TileType.LavaTile) {
    return TileType.WaterTile;
  }
  return null;
}

function getActiveLiquidSet(world: WorldData): Set<number> {
  let queue = activeLiquidCells.get(world);
  if (!queue) {
    queue = new Set<number>();
    activeLiquidCells.set(world, queue);
  }
  return queue;
}

function addActiveLiquidCell(world: WorldData, tx: number, ty: number): void {
  if (!inBounds(world, tx, ty)) {
    return;
  }
  if (!isLiquid(getTile(world, tx, ty))) {
    return;
  }
  const queue = getActiveLiquidSet(world);
  if (queue.size >= MAX_ACTIVE_LIQUID_CELLS) {
    return;
  }
  queue.add(ty * world.width + tx);
}

/**
 * Queue liquid cells around an edit so only the touched neighbourhood wakes up.
 * The extra one-tile ring catches liquid that sits immediately next to the edit.
 */
export function enqueueLiquidRegion(
  world: WorldData,
  centerTx: number,
  centerTy: number,
  radius = 3,
): void {
  const r = Math.max(0, Math.floor(radius));
  const minTx = centerTx - r - 1;
  const maxTx = centerTx + r + 1;
  const minTy = centerTy - r - 1;
  const maxTy = centerTy + r + 1;
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      addActiveLiquidCell(world, tx, ty);
    }
  }
}

function clearSlope(world: WorldData, tx: number, ty: number): void {
  if (!world.tileSlopes || !inBounds(world, tx, ty)) {
    return;
  }
  world.tileSlopes[ty * world.width + tx] = 0;
}

function markTileDirty(
  callbacks: LiquidCallbacks | undefined,
  tx: number,
  ty: number,
): void {
  callbacks?.onMarkTileDirty?.(tx, ty);
}

function pushParticle(state: GameState, particle: Particle): void {
  if (state.particles.length >= MAX_PARTICLES) {
    state.particles.splice(0, state.particles.length - MAX_PARTICLES + 1);
  }
  state.particles.push(particle);
}

function spawnSteam(
  state: GameState,
  contactX: number,
  contactY: number,
): void {
  for (let index = 0; index < 6; index += 1) {
    const life = 0.6 + Math.random() * 0.6;
    pushParticle(state, {
      x: contactX + (Math.random() * TILE_SIZE - TILE_SIZE * 0.5),
      y: contactY + (Math.random() * TILE_SIZE - TILE_SIZE * 0.5),
      vx: (Math.random() - 0.5) * 34,
      vy: -20 - Math.random() * 42,
      color: STEAM_COLORS[index % 2],
      size: index % 3 === 0 ? 2 : 1,
      life,
      maxLife: life,
      gravity: -14,
      drag: 0.97,
    });
  }
}

/** Aether light dust released when water and shimmer meet. */
function spawnShimmerMotes(
  state: GameState,
  contactX: number,
  contactY: number,
): void {
  for (let index = 0; index < 7; index += 1) {
    const life = 0.55 + Math.random() * 0.7;
    pushParticle(state, {
      x: contactX + (Math.random() * TILE_SIZE - TILE_SIZE * 0.5),
      y: contactY + (Math.random() * TILE_SIZE - TILE_SIZE * 0.5),
      vx: (Math.random() - 0.5) * 26,
      vy: -16 - Math.random() * 38,
      color: SHIMMER_MOTE_COLORS[index % 2],
      size: index % 3 === 0 ? 2 : 1,
      life,
      maxLife: life,
      gravity: -20,
      drag: 0.965,
    });
  }
}

function moveLiquid(
  world: WorldData,
  tx: number,
  ty: number,
  nx: number,
  ny: number,
  tile: TileType,
): void {
  setTile(world, tx, ty, TileType.Air);
  clearSlope(world, tx, ty);
  setTile(world, nx, ny, tile);
  clearSlope(world, nx, ny);
}

function tryLiquidReaction(
  state: GameState,
  tx: number,
  ty: number,
  tile: TileType,
  callbacks: LiquidCallbacks | undefined,
): boolean {
  const world = state.world;
  const wanted = oppositeLiquid(tile);
  if (wanted === null) {
    return false;
  }

  for (const [dx, dy] of LIQUID_NEIGHBORS) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (getTile(world, nx, ny) !== wanted) {
      continue;
    }

    // The lava cell always condenses into obsidian; the water cell is spent as steam.
    const lavaTx = tile === TileType.LavaTile ? tx : nx;
    const lavaTy = tile === TileType.LavaTile ? ty : ny;
    const waterTx = tile === TileType.WaterTile ? tx : nx;
    const waterTy = tile === TileType.WaterTile ? ty : ny;

    setTile(world, lavaTx, lavaTy, TileType.ObsidianBrick);
    clearSlope(world, lavaTx, lavaTy);
    setTile(world, waterTx, waterTy, TileType.Air);
    clearSlope(world, waterTx, waterTy);

    markTileDirty(callbacks, lavaTx, lavaTy);
    markTileDirty(callbacks, waterTx, waterTy);

    const contactX = ((tx + nx + 1) * TILE_SIZE) / 2;
    const contactY = ((ty + ny + 1) * TILE_SIZE) / 2;
    spawnSteam(state, contactX, contactY);

    callbacks?.onPlaySplash?.();
    enqueueLiquidRegion(world, lavaTx, lavaTy, 2);
    enqueueLiquidRegion(world, waterTx, waterTy, 2);
    return true;
  }

  return false;
}

/**
 * Aether easter egg: water touching shimmer condenses into a Pearlstone crust
 * and releases shimmer motes. The shimmer cell itself is never consumed or
 * simulated, so the aether lake stays calm instead of draining away.
 */
function tryShimmerReaction(
  state: GameState,
  tx: number,
  ty: number,
  tile: TileType,
  callbacks: LiquidCallbacks | undefined,
): boolean {
  if (tile !== TileType.WaterTile) {
    return false;
  }

  const world = state.world;
  for (const [dx, dy] of LIQUID_NEIGHBORS) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (getTile(world, nx, ny) !== TileType.ShimmerLiquid) {
      continue;
    }

    // Only the water cell is spent; shimmer keeps its lake level untouched.
    setTile(world, tx, ty, TileType.Pearlstone);
    clearSlope(world, tx, ty);
    markTileDirty(callbacks, tx, ty);

    const contactX = ((tx + nx + 1) * TILE_SIZE) / 2;
    const contactY = ((ty + ny + 1) * TILE_SIZE) / 2;
    spawnShimmerMotes(state, contactX, contactY);

    callbacks?.onPlaySplash?.();
    enqueueLiquidRegion(world, tx, ty, 2);
    return true;
  }

  return false;
}

function processActiveLiquidCell(
  state: GameState,
  tx: number,
  ty: number,
  callbacks: LiquidCallbacks | undefined,
): boolean {
  const world = state.world;
  const tile = getTile(world, tx, ty);
  if (!isLiquid(tile)) {
    return false;
  }

  if (tryLiquidReaction(state, tx, ty, tile, callbacks)) {
    return true;
  }

  if (tryShimmerReaction(state, tx, ty, tile, callbacks)) {
    return true;
  }

  const belowY = ty + 1;
  if (
    inBounds(world, tx, belowY) &&
    getTile(world, tx, belowY) === TileType.Air
  ) {
    moveLiquid(world, tx, ty, tx, belowY, tile);
    markTileDirty(callbacks, tx, ty);
    markTileDirty(callbacks, tx, belowY);
    enqueueLiquidRegion(world, tx, ty, 2);
    enqueueLiquidRegion(world, tx, belowY, 2);
    return true;
  }

  const leftTx = tx - 1;
  const rightTx = tx + 1;
  const sameLiquidAbove = getTile(world, tx, ty - 1) === tile;

  const canFlowLeft =
    inBounds(world, leftTx, ty) &&
    getTile(world, leftTx, ty) === TileType.Air &&
    (getTile(world, leftTx, belowY) === TileType.Air || sameLiquidAbove);
  const canFlowRight =
    inBounds(world, rightTx, ty) &&
    getTile(world, rightTx, ty) === TileType.Air &&
    (getTile(world, rightTx, belowY) === TileType.Air || sameLiquidAbove);

  if (!canFlowLeft && !canFlowRight) {
    return false;
  }

  let targetTx: number;
  if (canFlowLeft && canFlowRight) {
    // Alternate the preferred side for symmetrical edges so water does not drift.
    targetTx = horizontalFlowToggle % 2 === 0 ? leftTx : rightTx;
    horizontalFlowToggle += 1;
  } else {
    targetTx = canFlowLeft ? leftTx : rightTx;
  }

  moveLiquid(world, tx, ty, targetTx, ty, tile);
  markTileDirty(callbacks, tx, ty);
  markTileDirty(callbacks, targetTx, ty);
  enqueueLiquidRegion(world, tx, ty, 2);
  enqueueLiquidRegion(world, targetTx, ty, 2);
  return true;
}

/**
 * Runs at most `maxMoves` local liquid updates, deepest rows first so falling
 * water finishes its drop before spreading sideways.
 */
export function stepLiquidSimulation(
  state: GameState,
  maxMoves = 180,
  callbacks?: LiquidCallbacks,
): number {
  const world = state.world;
  const queue = activeLiquidCells.get(world);
  if (!queue || queue.size === 0) {
    return 0;
  }

  const moveLimit = Math.max(0, Math.floor(maxMoves));
  if (moveLimit === 0) {
    return 0;
  }

  const pending = Array.from(queue);
  queue.clear();
  pending.sort((a, b) => {
    const tyA = Math.floor(a / world.width);
    const tyB = Math.floor(b / world.width);
    if (tyA !== tyB) {
      return tyB - tyA;
    }
    return (a % world.width) - (b % world.width);
  });

  let changes = 0;
  for (let cursor = 0; cursor < pending.length; cursor += 1) {
    if (changes >= moveLimit) {
      // Keep the untouched tail active for the next tick instead of dropping it.
      for (let rest = cursor; rest < pending.length; rest += 1) {
        const restIndex = pending[rest];
        addActiveLiquidCell(
          world,
          restIndex % world.width,
          Math.floor(restIndex / world.width),
        );
      }
      break;
    }

    const index = pending[cursor];
    const tx = index % world.width;
    const ty = Math.floor(index / world.width);
    if (processActiveLiquidCell(state, tx, ty, callbacks)) {
      changes += 1;
    }
  }

  return changes;
}

/** Fixed-timestep driver: ~12 simulation steps per second. */
export function updateLiquidSimulation(
  state: GameState,
  dt: number,
  callbacks?: LiquidCallbacks,
): number {
  const world = state.world;
  if (dt <= 0) {
    return 0;
  }

  let accumulator = (liquidTimers.get(world) ?? 0) + dt;
  let totalChanges = 0;
  let steps = 0;
  while (accumulator >= LIQUID_STEP_INTERVAL && steps < MAX_STEPS_PER_UPDATE) {
    accumulator -= LIQUID_STEP_INTERVAL;
    steps += 1;
    totalChanges += stepLiquidSimulation(state, 180, callbacks);
  }

  // A long frame should not create a giant catch-up burst later.
  if (accumulator >= LIQUID_STEP_INTERVAL) {
    accumulator = 0;
  }
  liquidTimers.set(world, accumulator);
  return totalChanges;
}

export function isPlayerHeadUnderwater(state: GameState): boolean {
  const player = state.player;
  const headTx = Math.floor((player.x + player.width * 0.5) / TILE_SIZE);
  const headTy = Math.floor((player.y + 4) / TILE_SIZE);
  // Only plain water drowns the player: shimmer is a breathable aether lake,
  // so floating in it must never start the drowning timer.
  return getTile(state.world, headTx, headTy) === TileType.WaterTile;
}

function spawnBreathBubble(state: GameState, player: PlayerState): void {
  const mouthX = player.x + player.width * 0.5;
  const mouthY = player.y + 4;
  const life = 0.65 + Math.random() * 0.5;
  pushParticle(state, {
    x: mouthX + (Math.random() * 6 - 3),
    y: mouthY + (Math.random() * 4 - 2),
    vx: (Math.random() - 0.5) * 18,
    vy: -18 - Math.random() * 24,
    color: Math.random() > 0.5 ? BUBBLE_COLORS[0] : BUBBLE_COLORS[1],
    size: Math.random() > 0.65 ? 2 : 1,
    life,
    maxLife: life,
    gravity: -9,
    drag: 0.985,
  });
}

function applyDrowningDamage(
  state: GameState,
  mouthX: number,
  callbacks: LiquidCallbacks | undefined,
): void {
  const player = state.player;
  // Bypass regular i-frames so the 0.9s suffocation ticks always land.
  player.hp = Math.max(0, player.hp - DROWN_DAMAGE);
  callbacks?.onFloatingText?.(
    mouthX,
    player.y - 4,
    `窒息 -${DROWN_DAMAGE}`,
    '#38bdf8',
  );
  callbacks?.onPlayerHurt?.();

  if (player.hp <= 0) {
    player.hp = 0;
    player.dead = true;
    player.respawnTimer = 3.0;
    player.mountedSlime = false;
  }
}

export function updatePlayerBreath(
  state: GameState,
  dt: number,
  callbacks?: LiquidCallbacks,
): void {
  const player = state.player;
  const maxBreath = player.maxBreath ?? MAX_PLAYER_BREATH;
  player.maxBreath = maxBreath;

  let breath = player.breath ?? maxBreath;
  let drownTimer = player.drownTimer ?? 0;

  if (player.dead) {
    player.breath = maxBreath;
    player.drownTimer = 0;
    breathBubbleTimers.set(player, 0);
    return;
  }

  const mouthX = player.x + player.width * 0.5;

  if (isPlayerHeadUnderwater(state)) {
    const drainRate = hasAccessory(player, 'fishron_wings') ? 10 : 20;
    breath = Math.max(0, breath - drainRate * dt);

    const bubbleAccumulator = (breathBubbleTimers.get(player) ?? 0) + dt;
    if (bubbleAccumulator >= 0.24) {
      breathBubbleTimers.set(player, 0);
      spawnBreathBubble(state, player);
    } else {
      breathBubbleTimers.set(player, bubbleAccumulator);
    }

    if (breath <= 0) {
      drownTimer += dt;
      while (drownTimer >= DROWN_DAMAGE_INTERVAL) {
        drownTimer -= DROWN_DAMAGE_INTERVAL;
        applyDrowningDamage(state, mouthX, callbacks);
        if (player.dead) {
          breath = maxBreath;
          drownTimer = 0;
          break;
        }
      }
    } else {
      drownTimer = 0;
    }
  } else {
    breath = Math.min(maxBreath, breath + 95 * dt);
    drownTimer = 0;
    breathBubbleTimers.set(player, 0);
  }

  player.breath = breath;
  player.drownTimer = drownTimer;
}
