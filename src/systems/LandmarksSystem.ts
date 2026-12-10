import { TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState } from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { BossCallbacks } from './BossSystem';
import type { CombatCallbacks } from './CombatSystem';
import { countItem, removeItem } from './InventorySystem';
import { summonExtraBoss } from './ExtraBossesSystem';

const TEMPLE_DOOR_SCAN_RADIUS = 1;
const TEMPLE_DOOR_COLUMN_SPAN = 4;

const TEMPLE_DOOR_LOCKED_MESSAGE =
  '🔒 丛林神庙大门紧锁！需击败世纪之花获得【神庙钥匙】才能开启。';
const TEMPLE_DOOR_UNLOCKED_MESSAGE =
  '🔓 咔嚓！神庙钥匙开启了古老的丛林蜥蜴神庙，石巨人就在深处祭坛等待挑战！';
const TEMPLE_DOOR_UNLOCKED_FLOAT_TEXT = '🔓 神庙大门已开启！';
const ALTAR_NEEDS_CELL_MESSAGE =
  '⚡ 丛林蜥蜴祭坛需要【丛林蜥蜴电池】才能唤醒石巨人！（可在神庙宝箱或击杀丛林蜥蜴获取）';

/**
 * Finds a still-locked temple door in the requested tile or directly above /
 * below it. The vertical tolerance matches how the door tile can be targeted
 * with the cursor while the player stands next to the frame.
 */
function findLockedTempleDoor(
  state: GameState,
  tx: number,
  ty: number,
): { tx: number; ty: number } | null {
  for (let offset = -TEMPLE_DOOR_SCAN_RADIUS; offset <= TEMPLE_DOOR_SCAN_RADIUS; offset += 1) {
    const candidateY = ty + offset;
    if (getTile(state.world, tx, candidateY) === TileType.TempleDoorLocked) {
      return { tx, ty: candidateY };
    }
  }
  return null;
}

/**
 * Attempts to open the jungle temple door at (or within one tile vertically of)
 * `(tx, ty)` with a `temple_key`. The whole contiguous locked column segment is
 * converted to open door tiles so the doorway never leaves a sealed sliver.
 */
export function tryUnlockTempleDoor(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: CombatCallbacks,
): { handled: boolean; unlocked: boolean; message?: string } {
  const door = findLockedTempleDoor(state, tx, ty);
  if (!door) {
    return { handled: false, unlocked: false };
  }

  if (countItem(state.player, 'temple_key') <= 0) {
    callbacks?.onStatusMessage?.(TEMPLE_DOOR_LOCKED_MESSAGE);
    return {
      handled: true,
      unlocked: false,
      message: TEMPLE_DOOR_LOCKED_MESSAGE,
    };
  }

  if (!removeItem(state.player, 'temple_key', 1)) {
    callbacks?.onStatusMessage?.(TEMPLE_DOOR_LOCKED_MESSAGE);
    return {
      handled: true,
      unlocked: false,
      message: TEMPLE_DOOR_LOCKED_MESSAGE,
    };
  }

  const unlockTile = (tileX: number, tileY: number): void => {
    if (getTile(state.world, tileX, tileY) === TileType.TempleDoorLocked) {
      setTile(state.world, tileX, tileY, TileType.TempleDoorOpen);
    }
  };

  unlockTile(door.tx, door.ty);
  for (
    let offset = 1;
    offset <= TEMPLE_DOOR_COLUMN_SPAN &&
    getTile(state.world, door.tx, door.ty - offset) === TileType.TempleDoorLocked;
    offset += 1
  ) {
    unlockTile(door.tx, door.ty - offset);
  }
  for (
    let offset = 1;
    offset <= TEMPLE_DOOR_COLUMN_SPAN &&
    getTile(state.world, door.tx, door.ty + offset) === TileType.TempleDoorLocked;
    offset += 1
  ) {
    unlockTile(door.tx, door.ty + offset);
  }

  const templeData = state.world.templeData;
  if (templeData) {
    templeData.unlocked = true;
  }

  const centerX = (door.tx + 0.5) * TILE_SIZE;
  const centerY = (door.ty + 0.5) * TILE_SIZE;
  callbacks?.onSpawnParticle?.(centerX, centerY, '#facc15', 20);
  callbacks?.onSpawnParticle?.(centerX, centerY, '#fde047', 12);
  callbacks?.onFloatingText?.(centerX, centerY - TILE_SIZE, TEMPLE_DOOR_UNLOCKED_FLOAT_TEXT, '#fbbf24');
  callbacks?.onStatusMessage?.(TEMPLE_DOOR_UNLOCKED_MESSAGE);

  return {
    handled: true,
    unlocked: true,
    message: TEMPLE_DOOR_UNLOCKED_MESSAGE,
  };
}

/**
 * Activates the Lihzahrd altar and summons the Golem when the player carries a
 * Lihzahrd power cell. The cell is consumed through the shared extra-boss
 * summoning path so its checks and effects stay in one place.
 */
export function tryActivateLihzahrdAltar(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: BossCallbacks,
): { handled: boolean; summoned: boolean; message?: string } {
  if (getTile(state.world, tx, ty) !== TileType.LihzahrdAltar) {
    return { handled: false, summoned: false };
  }

  if (countItem(state.player, 'lihzahrd_power_cell') <= 0) {
    callbacks?.onStatusMessage?.(ALTAR_NEEDS_CELL_MESSAGE);
    return {
      handled: true,
      summoned: false,
      message: ALTAR_NEEDS_CELL_MESSAGE,
    };
  }

  const summoned = summonExtraBoss(state, 'golem', callbacks ?? {}, {
    consumeItem: true,
  });
  return { handled: true, summoned };
}

/**
 * Jungle temple background walls are indestructible until Plantera has been
 * defeated and the temple door has actually been unlocked with a temple key.
 */
export function isLihzahrdWallProtected(state: GameState): boolean {
  return !state.plantera?.defeated && !state.world.templeData?.unlocked;
}
