import { ITEMS, TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType, WallType } from '../types';
import type {
  GameState,
  NpcKind,
  PlayerState,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import { countItem } from './InventorySystem';
import { isAnyExtraBossDefeated } from './ExtraBossesSystem';

/**
 * Self-contained housing & NPC arrival rules.
 *
 * This module intentionally imports neither TownSystem nor TownNpcExtras /
 * TownNpcRoster. Those modules may import this one without creating a circular
 * dependency.
 */

export interface ValidHouse {
  tx: number; // workbench tile X
  ty: number; // workbench tile Y
  x: number; // pixel anchor X for NPC spawn
  y: number; // pixel anchor Y for NPC spawn
  occupantKind: NpcKind | null;
}

export interface HouseCheckResult {
  valid: boolean;
  tx: number;
  ty: number;
  hasWorkbench: boolean;
  hasRoof: boolean;
  hasLight: boolean;
  hasDoor: boolean;
  wallCount: number;
  missing: string[];
}

export interface HousingSummary {
  totalHouses: number;
  occupiedHouses: number;
  vacantHouses: number;
  houses: ValidHouse[];
}

export type NpcUnlockStatus = 'arrived' | 'ready_needs_house' | 'locked';

export const HOUSE_MIN_WALLS = 12;
export const HOUSE_SCAN_RADIUS = 10;
export const HOUSE_MIN_SEPARATION_TILES = 5;

const HOUSE_REQUIRED_KINDS: readonly NpcKind[] = [
  'merchant',
  'nurse',
  'demolitionist',
  'dryad',
  'arms_dealer',
  'goblin_tinkerer',
  'wizard',
  'mechanic',
  'angler',
  'witch_doctor',
  'steampunker',
  'dye_trader',
  'clothier',
  'tavernkeep',
];

const EXEMPT_KINDS: readonly NpcKind[] = ['guide', 'old_man'];

export function isTownHouseRequired(kind: NpcKind): boolean {
  if (EXEMPT_KINDS.includes(kind)) {
    return false;
  }
  return HOUSE_REQUIRED_KINDS.includes(kind);
}

function readWall(world: WorldData, tx: number, ty: number): WallType {
  const walls = world.walls;
  if (!walls) {
    return WallType.None;
  }
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return WallType.None;
  }
  return walls[ty * world.width + tx] as WallType;
}

function hasSolidRoof(world: WorldData, tx: number, ty: number): boolean {
  for (let offset = 1; offset <= 12; offset += 1) {
    const def = TILE_DEFS[getTile(world, tx, ty - offset)];
    if (def.solid || def.platform) {
      return true;
    }
  }
  return false;
}

export function checkHouseAt(
  world: WorldData,
  tx: number,
  ty: number,
): HouseCheckResult {
  const hasWorkbench = getTile(world, tx, ty) === TileType.Workbench;
  const hasRoof = hasSolidRoof(world, tx, ty);

  let wallCount = 0;
  let hasLight = false;
  let hasDoor = false;

  const minTx = Math.max(0, tx - HOUSE_SCAN_RADIUS);
  const maxTx = Math.min(world.width - 1, tx + HOUSE_SCAN_RADIUS);
  const minTy = Math.max(0, ty - HOUSE_SCAN_RADIUS);
  const maxTy = Math.min(world.height - 1, ty + HOUSE_SCAN_RADIUS);

  for (let scanTy = minTy; scanTy <= maxTy; scanTy += 1) {
    for (let scanTx = minTx; scanTx <= maxTx; scanTx += 1) {
      const wall = readWall(world, scanTx, scanTy);
      if (wall === WallType.WoodWall || wall === WallType.DungeonWall) {
        wallCount += 1;
      }

      const tile = getTile(world, scanTx, scanTy);
      if (tile === TileType.Torch || tile === TileType.Campfire) {
        hasLight = true;
      }
      if (tile === TileType.DoorClosed || tile === TileType.DoorOpen) {
        hasDoor = true;
      }
    }
  }

  const missing: string[] = [];
  if (!hasWorkbench) {
    missing.push('缺少工作台');
  }
  if (!hasRoof) {
    missing.push('工作台上方缺少屋顶');
  }
  if (!hasLight) {
    missing.push('缺少光源（火把或篝火）');
  }
  if (!hasDoor) {
    missing.push('缺少木门');
  }
  if (wallCount < HOUSE_MIN_WALLS) {
    missing.push(`背景墙不足（当前 ${wallCount}/${HOUSE_MIN_WALLS} 格）`);
  }

  return {
    valid: missing.length === 0,
    tx,
    ty,
    hasWorkbench,
    hasRoof,
    hasLight,
    hasDoor,
    wallCount,
    missing,
  };
}

export function isValidHouseAt(world: WorldData, tx: number, ty: number): boolean {
  return checkHouseAt(world, tx, ty).valid;
}

function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function houseAnchor(tx: number, ty: number): { x: number; y: number } {
  return {
    x: tx * TILE_SIZE + Math.floor((TILE_SIZE - 12) / 2),
    y: (ty - 1) * TILE_SIZE,
  };
}

function assignOccupants(state: GameState, houses: ValidHouse[]): void {
  const npcs = state.npcs ?? [];

  for (const npc of npcs) {
    if (!isTownHouseRequired(npc.kind)) {
      continue;
    }

    let assigned: ValidHouse | null = null;

    // 1) Exact assignment saved on the NPC (v1.5.0+ saves).
    if (npc.homeHouseTx !== undefined && npc.homeHouseTy !== undefined) {
      const exact = houses.find(
        (house) =>
          house.occupantKind === null &&
          house.tx === npc.homeHouseTx &&
          house.ty === npc.homeHouseTy,
      );
      if (exact) {
        assigned = exact;
      }
    }

    // 2) Legacy fallback: closest unoccupied house within 6 tiles.
    if (!assigned) {
      let bestHouse: ValidHouse | null = null;
      let bestDistSq = (6 * TILE_SIZE) ** 2;
      for (const house of houses) {
        if (house.occupantKind !== null) {
          continue;
        }
        const distSq = distanceSquared(house.x, house.y, npc.homeX, npc.homeY);
        if (distSq <= bestDistSq) {
          bestHouse = house;
          bestDistSq = distSq;
        }
      }
      if (bestHouse) {
        assigned = bestHouse;
      }
    }

    // 3) Still unmatched legacy NPC: first remaining vacant house within 10 tiles.
    if (!assigned) {
      const maxDistSq = (10 * TILE_SIZE) ** 2;
      for (const house of houses) {
        if (house.occupantKind !== null) {
          continue;
        }
        if (distanceSquared(house.x, house.y, npc.homeX, npc.homeY) <= maxDistSq) {
          assigned = house;
          break;
        }
      }
    }

    if (assigned) {
      assigned.occupantKind = npc.kind;
    }
  }
}

export function findAllValidHouses(state: GameState): ValidHouse[] {
  const world = state.world;
  const player = state.player;

  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const spawnTx = Math.floor(player.spawnX / TILE_SIZE);
  const spawnTy = Math.floor(player.spawnY / TILE_SIZE);

  const centers: { tx: number; ty: number }[] = [
    { tx: centerTx, ty: centerTy },
    { tx: spawnTx, ty: spawnTy },
  ];
  for (const pylon of state.pylons ?? []) {
    centers.push({ tx: pylon.tx, ty: pylon.ty });
  }

  const seenCenters = new Set<number>();
  const houses: ValidHouse[] = [];

  for (const center of centers) {
    const centerKey = center.ty * world.width + center.tx;
    if (seenCenters.has(centerKey)) {
      continue;
    }
    seenCenters.add(centerKey);

    const minTx = Math.max(0, center.tx - 60);
    const maxTx = Math.min(world.width - 1, center.tx + 60);
    const minTy = Math.max(0, center.ty - 28);
    const maxTy = Math.min(world.height - 1, center.ty + 28);

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (getTile(world, tx, ty) !== TileType.Workbench) {
          continue;
        }

        const tooClose = houses.some(
          (house) =>
            Math.abs(house.tx - tx) < HOUSE_MIN_SEPARATION_TILES &&
            Math.abs(house.ty - ty) < HOUSE_MIN_SEPARATION_TILES,
        );
        if (tooClose) {
          continue;
        }

        if (!isValidHouseAt(world, tx, ty)) {
          continue;
        }

        const anchor = houseAnchor(tx, ty);
        houses.push({
          tx,
          ty,
          x: anchor.x,
          y: anchor.y,
          occupantKind: null,
        });
      }
    }
  }

  houses.sort((a, b) => {
    const distA = distanceSquared(a.x, a.y, player.spawnX, player.spawnY);
    const distB = distanceSquared(b.x, b.y, player.spawnX, player.spawnY);
    if (distA !== distB) {
      return distA - distB;
    }
    if (a.tx !== b.tx) {
      return a.tx - b.tx;
    }
    return a.ty - b.ty;
  });

  assignOccupants(state, houses);
  return houses;
}

export function findVacantHouse(state: GameState): ValidHouse | null {
  for (const house of findAllValidHouses(state)) {
    if (house.occupantKind === null) {
      return house;
    }
  }
  return null;
}

export function getHousingSummary(state: GameState): HousingSummary {
  const houses = findAllValidHouses(state);
  let occupiedHouses = 0;
  for (const house of houses) {
    if (house.occupantKind !== null) {
      occupiedHouses += 1;
    }
  }
  return {
    totalHouses: houses.length,
    occupiedHouses,
    vacantHouses: houses.length - occupiedHouses,
    houses,
  };
}

export function diagnoseHousingAt(
  state: GameState,
  targetTx?: number,
  targetTy?: number,
): { ok: boolean; message: string; tx: number; ty: number } {
  const player = state.player;
  const fallbackTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const fallbackTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const centerTx = targetTx ?? fallbackTx;
  const centerTy = targetTy ?? fallbackTy;
  const world = state.world;

  let bench: { tx: number; ty: number } | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  const minTx = Math.max(0, centerTx - 40);
  const maxTx = Math.min(world.width - 1, centerTx + 40);
  const minTy = Math.max(0, centerTy - 20);
  const maxTy = Math.min(world.height - 1, centerTy + 20);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) !== TileType.Workbench) {
        continue;
      }
      const distSq = distanceSquared(tx, ty, centerTx, centerTy);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bench = { tx, ty };
      }
    }
  }

  if (!bench) {
    return {
      ok: false,
      message:
        '房屋检测：附近没有找到【工作台】，请建造含屋顶、背景墙≥12、木门、火把/篝火与工作台的合格房屋！',
      tx: centerTx,
      ty: centerTy,
    };
  }

  const res = checkHouseAt(world, bench.tx, bench.ty);
  if (!res.valid) {
    return {
      ok: false,
      message: `房屋不合格（${bench.tx}, ${bench.ty}）：${res.missing.join('、')}。`,
      tx: bench.tx,
      ty: bench.ty,
    };
  }

  const summary = getHousingSummary(state);
  const house = summary.houses.find(
    (entry) => entry.tx === bench?.tx && entry.ty === bench?.ty,
  );
  const occupantText = house?.occupantKind
    ? `已入住：${house.occupantKind}`
    : '当前为空房（可安排新 NPC 入住）';

  return {
    ok: true,
    message: `✅ 合格房屋（${bench.tx}, ${bench.ty}）：${occupantText}｜全镇共 ${summary.totalHouses} 间合格房（空房 ${summary.vacantHouses} 间）`,
    tx: bench.tx,
    ty: bench.ty,
  };
}

interface BossDefeatSlice {
  defeated?: boolean;
  defeatedCount?: number;
}

function isBossDefeatedLocal(slice: BossDefeatSlice | undefined): boolean {
  return Boolean(slice?.defeated) || (slice?.defeatedCount ?? 0) > 0;
}

export function anyBossDefeatedLocal(state: GameState): boolean {
  return (
    isBossDefeatedLocal(state.boss) ||
    isBossDefeatedLocal(state.wormBoss) ||
    isBossDefeatedLocal(state.wallBoss) ||
    isBossDefeatedLocal(state.kingSlime) ||
    isBossDefeatedLocal(state.skeletron) ||
    isBossDefeatedLocal(state.twinsBoss) ||
    isBossDefeatedLocal(state.destroyerBoss) ||
    isBossDefeatedLocal(state.skeletronPrime) ||
    isBossDefeatedLocal(state.moonLord) ||
    isBossDefeatedLocal(state.queenBee) ||
    isBossDefeatedLocal(state.plantera) ||
    isAnyExtraBossDefeated(state)
  );
}

function hasAnyArmor(player: PlayerState): boolean {
  if (player.equippedArmor !== null) {
    return true;
  }
  for (const slot of player.inventory) {
    if (slot && ITEMS[slot.itemId].category === 'armor') {
      return true;
    }
  }
  return false;
}

export function checkNpcPersonalCondition(
  state: GameState,
  kind: NpcKind,
): boolean {
  const player = state.player;
  const coins = player.coins ?? 0;

  switch (kind) {
    case 'guide':
      return true;
    case 'old_man':
      return true;
    case 'merchant':
      return coins >= 50;
    case 'nurse':
      return player.maxHp > 100;
    case 'demolitionist':
      return countItem(player, 'bomb') > 0;
    case 'dryad':
      return anyBossDefeatedLocal(state) || state.hardmodeUnlocked === true;
    case 'arms_dealer':
      return (
        countItem(player, 'wood_bow') > 0 ||
        countItem(player, 'demonite_bow') > 0 ||
        countItem(player, 'molten_bow') > 0 ||
        countItem(player, 'bee_gun') > 0 ||
        countItem(player, 'vortex_beater') > 0 ||
        countItem(player, 'phantasm') > 0 ||
        countItem(player, 'arrow') >= 20
      );
    case 'goblin_tinkerer':
      return (
        Boolean(state.kingSlime?.defeated) ||
        state.boss.defeated ||
        (state.invasion?.clearedCounts.goblin_army ?? 0) > 0 ||
        coins >= 120
      );
    case 'wizard':
      return (
        state.hardmodeUnlocked === true ||
        countItem(player, 'star_staff') > 0 ||
        countItem(player, 'spark_wand') > 0 ||
        countItem(player, 'nebula_arcanum') > 0
      );
    case 'mechanic':
      return Boolean(state.skeletron?.defeated);
    case 'angler':
      return (
        countItem(player, 'fishing_rod') > 0 ||
        countItem(player, 'bass') > 0 ||
        countItem(player, 'golden_carp') > 0 ||
        countItem(player, 'wooden_crate') > 0
      );
    case 'witch_doctor':
      return Boolean(state.queenBee?.defeated);
    case 'steampunker':
      return (
        Boolean(state.twinsBoss?.defeated) ||
        Boolean(state.destroyerBoss?.defeated) ||
        Boolean(state.skeletronPrime?.defeated)
      );
    case 'dye_trader':
      return (
        ((countItem(player, 'gel') >= 5 ||
          countItem(player, 'mushroom') >= 3) &&
          coins >= 80) ||
        coins >= 120
      );
    case 'clothier':
      return Boolean(state.skeletron?.defeated) && hasAnyArmor(player);
    case 'tavernkeep':
      return (
        (state.boss.defeated || Boolean(state.wormBoss?.defeated)) && coins >= 50
      );
    default:
      return false;
  }
}

export const NPC_CONDITION_HINTS: Record<NpcKind, string> = {
  guide: '初始 NPC，无需房屋，始终可用。',
  old_man: '地牢入口固定出现，夜晚交互可挑战骷髅王。',
  merchant: '持有 ≥50 金币 + 合格空房',
  nurse: '最大生命值 > 100 + 合格空房',
  demolitionist: '背包中持有炸弹 + 合格空房',
  dryad: '击败任意 Boss 或已解锁困难模式 + 合格空房',
  arms_dealer: '持有弓类武器或 ≥20 支箭 + 合格空房',
  goblin_tinkerer:
    '击败史莱姆王/克苏鲁之眼、清剿哥布林军队，或持有 ≥120 金币 + 合格空房',
  wizard: '解锁困难模式，或持有星怒/火花魔杖/星云奥秘 + 合格空房',
  mechanic: '击败骷髅王 + 合格空房',
  angler: '持有钓竿/鲈鱼/金鲤鱼/木匣 + 合格空房',
  witch_doctor: '击败蜂后 + 合格空房',
  steampunker: '击败双子魔眼/毁灭者/机械骷髅王之一 + 合格空房',
  dye_trader: '（≥5 凝胶或 ≥3 蘑菇且 ≥80 金币）或 ≥120 金币 + 合格空房',
  clothier: '击败骷髅王且穿戴或持有护甲 + 合格空房',
  tavernkeep: '击败克苏鲁之眼或世界吞噬者，且持有 ≥50 金币 + 合格空房',
};

export function getNpcUnlockStatus(
  state: GameState,
  kind: NpcKind,
): NpcUnlockStatus {
  if ((state.npcs ?? []).some((npc) => npc.kind === kind)) {
    return 'arrived';
  }
  if (checkNpcPersonalCondition(state, kind)) {
    return 'ready_needs_house';
  }
  return 'locked';
}
