import { TILE_SIZE } from '../constants';
import {
  TileType,
  type GameState,
  type ItemId,
  type WorldData,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';
import { hasActuator, toggleActuatedTile } from './BuildingDepthSystem';
import { transferLiquidBetweenPumps } from './CritterAndLiquidDepthSystem';

/** Maximum connected circuit tiles one trigger may visit (loop guard). */
const MAX_WIRE_VISIT = 2048;
const SLIME_STATUE_COOLDOWN_MS = 2000;
const HEART_STATUE_COOLDOWN_MS = 5000;
const HEART_STATUE_HEAL = 20;
const TELEPORTER_REACH_PX = 36;

/**
 * Per-world mechanism cooldowns. Kept outside `WorldData` so save payloads and
 * legacy byte-level world comparisons stay untouched.
 */
const mechanismCooldowns = new WeakMap<WorldData, Map<string, number>>();

export interface WireTriggerResult {
  visitedWires: number;
  slimesSpawned: number;
  heartsHealed: number;
  teleported: boolean;
  destTx?: number;
  destTy?: number;
  actuatedToggled?: number;
  liquidsPumped?: number;
}

function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBounds(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

/** Lazily allocates the one-byte-per-tile red-wire layer. */
export function ensureWires(world: WorldData): Uint8Array {
  if (!world.wires || world.wires.length !== world.width * world.height) {
    const wires = new Uint8Array(world.width * world.height);
    if (world.wires) {
      wires.set(
        world.wires.subarray(
          0,
          Math.min(world.wires.length, wires.length),
        ),
      );
    }
    world.wires = wires;
  }
  return world.wires;
}

export function hasWire(world: WorldData, tx: number, ty: number): boolean {
  if (!world.wires || !inBounds(world, tx, ty)) {
    return false;
  }
  return world.wires[ty * world.width + tx] === 1;
}

/** Places red wire on an empty tile. Returns false when already wired / OOB. */
export function placeWire(world: WorldData, tx: number, ty: number): boolean {
  if (!inBounds(world, tx, ty)) {
    return false;
  }
  const wires = ensureWires(world);
  const index = ty * world.width + tx;
  if (wires[index] === 1) {
    return false;
  }
  wires[index] = 1;
  return true;
}

/** Removes red wire, returning true only when something was cut. */
export function removeWire(world: WorldData, tx: number, ty: number): boolean {
  if (!world.wires || !inBounds(world, tx, ty)) {
    return false;
  }
  const index = ty * world.width + tx;
  if (world.wires[index] !== 1) {
    return false;
  }
  world.wires[index] = 0;
  return true;
}

export function isWiringTool(itemId: ItemId | null | undefined): boolean {
  return itemId === 'wrench' || itemId === 'wire_cutter';
}

function getCooldowns(world: WorldData): Map<string, number> {
  let cooldowns = mechanismCooldowns.get(world);
  if (!cooldowns) {
    cooldowns = new Map<string, number>();
    mechanismCooldowns.set(world, cooldowns);
  }
  return cooldowns;
}

function cooldownReady(
  world: WorldData,
  key: string,
  durationMs: number,
  nowMs: number,
): boolean {
  const cooldowns = getCooldowns(world);
  const last = cooldowns.get(key) ?? Number.NEGATIVE_INFINITY;
  return nowMs - last >= durationMs;
}

interface TeleporterPoint {
  tx: number;
  ty: number;
}

/**
 * Walks the connected red-wire circuit starting at the origin tile and its four
 * neighbours, then fires every wired mechanism exactly once. Cooldowns are
 * wall-clock based and stored per-world so repeated triggers cannot be farmed.
 */
export function triggerWireNetwork(
  state: GameState,
  originTx: number,
  originTy: number,
  callbacks?: CombatCallbacks,
  nowMs?: number,
): WireTriggerResult {
  const world = state.world;
  const result: WireTriggerResult = {
    visitedWires: 0,
    slimesSpawned: 0,
    heartsHealed: 0,
    teleported: false,
  };
  if (!world.wires) {
    return result;
  }

  const now = Number.isFinite(nowMs) ? (nowMs as number) : Date.now();
  const queue: number[] = [];
  const visited = new Set<number>();
  const seed = (tx: number, ty: number): void => {
    if (!hasWire(world, tx, ty)) {
      return;
    }
    const index = ty * world.width + tx;
    if (visited.has(index)) {
      return;
    }
    visited.add(index);
    queue.push(index);
  };

  seed(originTx, originTy);
  seed(originTx - 1, originTy);
  seed(originTx + 1, originTy);
  seed(originTx, originTy - 1);
  seed(originTx, originTy + 1);

  const cooldowns = getCooldowns(world);
  const teleporters: TeleporterPoint[] = [];
  const inletPumps: TeleporterPoint[] = [];
  const outletPumps: TeleporterPoint[] = [];
  const triggeredStatues = new Set<number>();

  for (let head = 0; head < queue.length; head += 1) {
    if (result.visitedWires >= MAX_WIRE_VISIT) {
      break;
    }
    const index = queue[head];
    const tx = index % world.width;
    const ty = Math.floor(index / world.width);
    result.visitedWires += 1;

    const tile = tileAt(world, tx, ty);
    if (tile === TileType.SlimeStatue) {
      const key = `slime:${tx},${ty}`;
      if (
        !triggeredStatues.has(index) &&
        cooldownReady(world, key, SLIME_STATUE_COOLDOWN_MS, now)
      ) {
        triggeredStatues.add(index);
        cooldowns.set(key, now);
        const spawnX = tx * TILE_SIZE + TILE_SIZE / 2;
        const spawnY = ty * TILE_SIZE - 14;
        state.enemies.push({
          id: state.nextEntityId,
          kind: 'slime',
          x: spawnX - 8,
          y: spawnY,
          vx: 0,
          vy: -120,
          width: 16,
          height: 14,
          hp: 25,
          maxHp: 25,
          damage: 8,
          facing: 1,
          onGround: false,
          aiTimer: 0,
          invulnTimer: 0,
        });
        state.nextEntityId += 1;
        result.slimesSpawned += 1;
        callbacks?.onSpawnParticle?.(spawnX, spawnY, '#4ade80', 10);
        callbacks?.onSpawnParticle?.(spawnX, spawnY, '#86efac', 6);
      }
    } else if (tile === TileType.HeartStatue) {
      const key = `heart:${tx},${ty}`;
      if (
        !triggeredStatues.has(index) &&
        cooldownReady(world, key, HEART_STATUE_COOLDOWN_MS, now)
      ) {
        triggeredStatues.add(index);
        cooldowns.set(key, now);
        const player = state.player;
        const centerX = player.x + player.width / 2;
        const centerY = ty * TILE_SIZE - 6;
        const healed = Math.min(
          HEART_STATUE_HEAL,
          Math.max(0, player.maxHp - player.hp),
        );
        if (healed > 0) {
          player.hp = Math.min(player.maxHp, player.hp + HEART_STATUE_HEAL);
          result.heartsHealed += healed;
        }
        callbacks?.onSpawnParticle?.(centerX, centerY, '#f472b6', 12);
        callbacks?.onSpawnParticle?.(centerX, centerY, '#fbcfe8', 8);
        if (healed > 0) {
          callbacks?.onFloatingText?.(centerX, centerY, '+20', '#4ade80');
        }
      }
    } else if (tile === TileType.Teleporter) {
      teleporters.push({ tx, ty });
    } else if (tile === TileType.InletPump) {
      inletPumps.push({ tx, ty });
    } else if (tile === TileType.OutletPump) {
      outletPumps.push({ tx, ty });
    }

    if (hasActuator(world, tx, ty)) {
      toggleActuatedTile(world, tx, ty);
      result.actuatedToggled = (result.actuatedToggled ?? 0) + 1;
    }

    if (hasWire(world, tx - 1, ty)) {
      seed(tx - 1, ty);
    }
    if (hasWire(world, tx + 1, ty)) {
      seed(tx + 1, ty);
    }
    if (hasWire(world, tx, ty - 1)) {
      seed(tx, ty - 1);
    }
    if (hasWire(world, tx, ty + 1)) {
      seed(tx, ty + 1);
    }
  }

  if (inletPumps.length > 0 && outletPumps.length > 0) {
    let pumped = 0;
    const pairs = Math.min(inletPumps.length, outletPumps.length);
    for (let i = 0; i < pairs; i += 1) {
      const res = transferLiquidBetweenPumps(
        world,
        inletPumps[i].tx,
        inletPumps[i].ty,
        outletPumps[i].tx,
        outletPumps[i].ty,
      );
      if (res.transferred) pumped += 1;
    }
    if (pumped > 0) {
      result.liquidsPumped = pumped;
    }
  }

  if (teleporters.length >= 2) {
    const player = state.player;
    const playerCenterX = player.x + player.width / 2;
    const playerCenterY = player.y + player.height / 2;
    let standing: TeleporterPoint | null = null;
    let standingDistance = Number.POSITIVE_INFINITY;
    for (const point of teleporters) {
      const centerX = point.tx * TILE_SIZE + TILE_SIZE / 2;
      const centerY = point.ty * TILE_SIZE + TILE_SIZE / 2;
      const distance = Math.hypot(centerX - playerCenterX, centerY - playerCenterY);
      if (distance <= TELEPORTER_REACH_PX && distance < standingDistance) {
        standing = point;
        standingDistance = distance;
      }
    }

    if (standing) {
      let destination: TeleporterPoint | null = null;
      let destinationDistance = Number.POSITIVE_INFINITY;
      for (const point of teleporters) {
        if (point.tx === standing.tx && point.ty === standing.ty) {
          continue;
        }
        const distance = Math.hypot(
          point.tx - standing.tx,
          point.ty - standing.ty,
        );
        if (distance < destinationDistance) {
          destination = point;
          destinationDistance = distance;
        }
      }

      if (destination) {
        const sourceX = standing.tx * TILE_SIZE + TILE_SIZE / 2;
        const sourceY = standing.ty * TILE_SIZE + TILE_SIZE / 2;
        const destX = destination.tx * TILE_SIZE + TILE_SIZE / 2;
        const destY = destination.ty * TILE_SIZE;
        callbacks?.onSpawnParticle?.(sourceX, sourceY, '#22d3ee', 16);
        callbacks?.onSpawnParticle?.(sourceX, sourceY, '#a855f7', 10);
        player.x = destX - player.width / 2;
        player.y = destY - player.height;
        player.vx = 0;
        player.vy = 0;
        player.onGround = false;
        result.teleported = true;
        result.destTx = destination.tx;
        result.destTy = destination.ty;
        callbacks?.onSpawnParticle?.(destX, destY - 8, '#22d3ee', 22);
        callbacks?.onSpawnParticle?.(destX, destY - 8, '#c084fc', 14);
        callbacks?.onFloatingText?.(destX, destY - 26, '传送！', '#67e8f9');
        callbacks?.onStatusMessage?.('传送机嗡鸣，瞬间跨越了空间！');
      }
    }
  }

  return result;
}
