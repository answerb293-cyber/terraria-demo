import {
  BANNER_KILL_THRESHOLD,
  ITEMS,
  PERSONAL_BANK_SIZE,
  TILE_DEFS,
  TILE_SIZE,
} from '../constants';
import {
  TileType,
  WallType,
  type DisplayRackEntry,
  type EnemyKind,
  type GameState,
  type InventorySlot,
  type ItemId,
  type ItemPrefixId,
  type PaintColorId,
  type PlayerState,
  type WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';
import { addToInventory, countItem } from './InventorySystem';

/**
 * v2.26.0 Housing & Building Interaction Depth:
 * - Auto-open/close doors & Blood Moon zombie door breaching
 * - Player-placed vs natural wall distinction (spawn blocking & housing)
 * - Arena buff furniture (Heart Lantern, Star in a Bottle, Bast Statue, Banners)
 * - 50-kill Enemy Banner drops & combat bonuses (+50% dmg / -25% taken)
 * - Portable cross-world storage (Piggy Bank, Safe, Void Bag with overflow)
 * - Weapon Rack & Mannequin display furniture
 * - Paint Brush (8 colors) & Actuators (wire-toggled passable solid blocks)
 */

export type PersonalBankKind = 'piggy_bank' | 'safe' | 'void_vault';

export const BAST_STATUE_DEFENSE_BONUS = 5;
export const HEART_LANTERN_REGEN_PER_SEC = 2.0;
export const STAR_BOTTLE_MANA_PER_SEC = 8.0;
export const BANNER_DAMAGE_DEALT_MULT = 1.5;
export const BANNER_DAMAGE_TAKEN_MULT = 0.75;
export const ARENA_BUFF_RADIUS_TILES = 22;
export const BANNER_BUFF_RADIUS_TILES = 26;
export const BLOOD_MOON_BREACH_HITS = 3;

export const PAINT_COLOR_HEX: Record<PaintColorId, string | null> = {
  0: null,
  1: 'rgba(239, 68, 68, 0.42)',   // 红漆
  2: 'rgba(59, 130, 246, 0.42)',  // 蓝漆
  3: 'rgba(34, 197, 94, 0.42)',   // 绿漆
  4: 'rgba(250, 204, 21, 0.42)',  // 黄漆
  5: 'rgba(168, 85, 247, 0.42)',  // 紫漆
  6: 'rgba(248, 250, 252, 0.42)', // 白漆
  7: 'rgba(15, 23, 42, 0.50)',    // 黑漆
  8: 'rgba(2, 6, 23, 0.72)',      // 暗影漆
};

export const PAINT_COLOR_NAMES: Record<PaintColorId, string> = {
  0: '无油漆',
  1: '深红漆',
  2: '天蓝漆',
  3: '翠绿漆',
  4: '亮黄漆',
  5: '星紫漆',
  6: '纯白漆',
  7: '曜黑漆',
  8: '暗影漆',
};

/** Per-world Blood Moon door knock progress, kept outside WorldData for clean saves. */
const doorBreachProgress = new WeakMap<WorldData, Map<string, number>>();
/** Tracks doors auto-opened by proximity so we only auto-close doors we opened. */
const autoOpenedDoors = new WeakMap<WorldData, Set<string>>();

function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

/* ============================================================================
 * 1. Player-Placed vs Natural Walls
 * ========================================================================== */

export function ensurePlayerPlacedWalls(world: WorldData): Uint8Array {
  if (
    !world.playerPlacedWalls ||
    world.playerPlacedWalls.length !== world.width * world.height
  ) {
    world.playerPlacedWalls = new Uint8Array(world.width * world.height);
  }
  return world.playerPlacedWalls;
}

export function markPlayerWall(
  world: WorldData,
  tx: number,
  ty: number,
  isPlayerPlaced: boolean,
): void {
  if (!inBounds(world, tx, ty)) return;
  ensurePlayerPlacedWalls(world)[ty * world.width + tx] = isPlayerPlaced ? 1 : 0;
}

/**
 * Returns true if the background wall at (tx, ty) is a safe player-placed wall.
 * Legacy worlds where `WoodWall` was placed without `playerPlacedWalls` still count
 * as player-placed wood walls, while natural dungeon/temple/aether walls do NOT
 * unless explicitly marked player-placed.
 */
export function isPlayerPlacedWall(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (!inBounds(world, tx, ty) || !world.walls) return false;
  const idx = ty * world.width + tx;
  const wall = world.walls[idx] as WallType;
  if (wall === WallType.None) return false;
  if (world.playerPlacedWalls) {
    if (world.playerPlacedWalls[idx] === 1) return true;
    // If the tracking array exists and explicitly marks 0, only WoodWall falls back
    // when no explicit flag was set for legacy compatibility.
    return wall === WallType.WoodWall;
  }
  return wall === WallType.WoodWall;
}

/**
 * Natural cave/dungeon walls allow enemy spawns; player-placed safe walls block spawns.
 */
export function isSpawnBlockedByPlayerWall(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  return isPlayerPlacedWall(world, tx, ty);
}

/* ============================================================================
 * 2. Auto-Open / Auto-Close Doors & Blood Moon Zombie Breaching
 * ========================================================================== */

function getDoorBreachMap(world: WorldData): Map<string, number> {
  let map = doorBreachProgress.get(world);
  if (!map) {
    map = new Map<string, number>();
    doorBreachProgress.set(world, map);
  }
  return map;
}

function getAutoOpenSet(world: WorldData): Set<string> {
  let set = autoOpenedDoors.get(world);
  if (!set) {
    set = new Set<string>();
    autoOpenedDoors.set(world, set);
  }
  return set;
}

/**
 * Handles:
 * 1) Player & town NPCs auto-opening adjacent closed doors and auto-closing them
 *    after walking clear.
 * 2) Blood Moon zombies knocking and breaching closed doors into DoorOpen!
 */
export function updateDoorsAndBloodMoonBreach(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): { openedCount: number; closedCount: number; breachedCount: number } {
  const world = state.world;
  const openSet = getAutoOpenSet(world);
  let openedCount = 0;
  let closedCount = 0;
  let breachedCount = 0;

  // Friendly actors that trigger automatic doors (player + town NPCs)
  const actors: Array<{ cx: number; cy: number }> = [];
  if (!state.player.dead) {
    actors.push({
      cx: state.player.x + state.player.width / 2,
      cy: state.player.y + state.player.height / 2,
    });
  }
  for (const npc of state.npcs ?? []) {
    actors.push({
      cx: npc.x + npc.width / 2,
      cy: npc.y + npc.height / 2,
    });
  }

  // Open closed doors within 1.35 tiles of any friendly actor
  for (const actor of actors) {
    const atx = Math.floor(actor.cx / TILE_SIZE);
    const aty = Math.floor(actor.cy / TILE_SIZE);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const tx = atx + dx;
        const ty = aty + dy;
        if (!inBounds(world, tx, ty)) continue;
        if (getTile(world, tx, ty) !== TileType.DoorClosed) continue;
        const doorCx = tx * TILE_SIZE + TILE_SIZE / 2;
        const doorCy = ty * TILE_SIZE + TILE_SIZE / 2;
        if (Math.hypot(actor.cx - doorCx, actor.cy - doorCy) <= TILE_SIZE * 1.45) {
          setTile(world, tx, ty, TileType.DoorOpen);
          openSet.add(tileKey(tx, ty));
          openedCount += 1;
        }
      }
    }
  }

  // Close auto-opened doors once all friendly actors are > 2.5 tiles away
  for (const key of Array.from(openSet)) {
    const [txStr, tyStr] = key.split(',');
    const tx = Number(txStr);
    const ty = Number(tyStr);
    if (!inBounds(world, tx, ty) || getTile(world, tx, ty) !== TileType.DoorOpen) {
      openSet.delete(key);
      continue;
    }
    const doorCx = tx * TILE_SIZE + TILE_SIZE / 2;
    const doorCy = ty * TILE_SIZE + TILE_SIZE / 2;
    const someoneNear = actors.some(
      (a) => Math.hypot(a.cx - doorCx, a.cy - doorCy) <= TILE_SIZE * 2.5,
    );
    if (!someoneNear) {
      setTile(world, tx, ty, TileType.DoorClosed);
      openSet.delete(key);
      closedCount += 1;
    }
  }

  // Blood Moon: zombies bash closed doors until breached!
  const isBloodMoon =
    state.invasion?.active === true && state.invasion.kind === 'blood_moon';
  if (isBloodMoon && dt > 0) {
    const breachMap = getDoorBreachMap(world);
    for (const enemy of state.enemies) {
      if (
        enemy.hp <= 0 ||
        (enemy.kind !== 'zombie' && enemy.kind !== 'blood_zombie')
      ) {
        continue;
      }
      const ecx = enemy.x + enemy.width / 2;
      const ecy = enemy.y + enemy.height / 2;
      const etx = Math.floor(ecx / TILE_SIZE);
      const ety = Math.floor(ecy / TILE_SIZE);

      for (let dx = -1; dx <= 1; dx += 1) {
        const tx = etx + dx;
        const ty = ety;
        if (!inBounds(world, tx, ty)) continue;
        if (getTile(world, tx, ty) !== TileType.DoorClosed) continue;
        const doorCx = tx * TILE_SIZE + TILE_SIZE / 2;
        if (Math.abs(ecx - doorCx) > TILE_SIZE * 1.45) continue;

        const key = tileKey(tx, ty);
        const progress = (breachMap.get(key) ?? 0) + dt * 2.0; // ~1.5s for 3 hits
        if (progress >= BLOOD_MOON_BREACH_HITS) {
          setTile(world, tx, ty, TileType.DoorOpen);
          breachMap.delete(key);
          breachedCount += 1;
          callbacks?.onSpawnParticle?.(
            doorCx,
            ty * TILE_SIZE + TILE_SIZE / 2,
            '#a8713e',
            10,
          );
          callbacks?.onFloatingText?.(
            doorCx,
            ty * TILE_SIZE - 8,
            '💥 血月僵尸撞开了木门！',
            '#f87171',
          );
        } else {
          breachMap.set(key, progress);
        }
      }
    }
  }

  return { openedCount, closedCount, breachedCount };
}

/* ============================================================================
 * 3. Arena Buff Furniture & 50-Kill Monster Banners
 * ========================================================================== */

/**
 * Scans around the player for Heart Lantern, Star in a Bottle, Bast Statue,
 * and placed Enemy Banners, applying passive regeneration and updating buff flags.
 */
export function updateArenaFurnitureBuffs(state: GameState, dt: number): void {
  const player = state.player;
  if (!player.buffs) {
    player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
    };
  }

  const ptx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const pty = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const world = state.world;

  let heartLantern = false;
  let starBottle = false;
  let bastStatue = false;

  const minTx = Math.max(0, ptx - ARENA_BUFF_RADIUS_TILES);
  const maxTx = Math.min(world.width - 1, ptx + ARENA_BUFF_RADIUS_TILES);
  const minTy = Math.max(0, pty - ARENA_BUFF_RADIUS_TILES);
  const maxTy = Math.min(world.height - 1, pty + ARENA_BUFF_RADIUS_TILES);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const tile = getTile(world, tx, ty);
      if (tile === TileType.HeartLantern) heartLantern = true;
      else if (tile === TileType.StarInABottle) starBottle = true;
      else if (tile === TileType.BastStatue) bastStatue = true;
      if (heartLantern && starBottle && bastStatue) break;
    }
    if (heartLantern && starBottle && bastStatue) break;
  }

  player.buffs.heartLanternActive = heartLantern;
  player.buffs.starInABottleActive = starBottle;
  player.buffs.bastDefenseActive = bastStatue;

  // Placed Enemy Banners within 26 tiles
  const activeBanners = new Set<EnemyKind>();
  if (world.placedBanners) {
    for (const entry of Object.values(world.placedBanners)) {
      if (getTile(world, entry.tx, entry.ty) !== TileType.EnemyBanner) continue;
      if (
        Math.hypot(entry.tx - ptx, entry.ty - pty) <= BANNER_BUFF_RADIUS_TILES
      ) {
        activeBanners.add(entry.enemyKind);
      }
    }
  }
  player.buffs.activeBannerKinds = Array.from(activeBanners);

  // Apply Heart Lantern HP regen & Star in a Bottle Mana regen
  if (!player.dead && dt > 0) {
    if (heartLantern && (player.moonBiteTimer ?? 0) <= 0 && player.hp < player.maxHp) {
      const acc =
        (player.regenAccumulator ?? 0) + HEART_LANTERN_REGEN_PER_SEC * dt;
      const whole = Math.floor(acc);
      if (whole > 0) {
        player.hp = Math.min(player.maxHp, player.hp + whole);
        player.regenAccumulator = acc - whole;
      } else {
        player.regenAccumulator = acc;
      }
    }
    if (starBottle && player.mana !== undefined && player.maxMana !== undefined) {
      player.mana = Math.min(
        player.maxMana,
        player.mana + STAR_BOTTLE_MANA_PER_SEC * dt,
      );
    }
  }
}

export function getBastDefenseBonus(player: PlayerState): number {
  return player.buffs?.bastDefenseActive === true ? BAST_STATUE_DEFENSE_BONUS : 0;
}

export function hasBannerBuffFor(
  player: PlayerState,
  enemyKind: EnemyKind,
): boolean {
  return player.buffs?.activeBannerKinds?.includes(enemyKind) === true;
}

export function getBannerDamageDealtMultiplier(
  player: PlayerState,
  enemyKind: EnemyKind,
): number {
  return hasBannerBuffFor(player, enemyKind) ? BANNER_DAMAGE_DEALT_MULT : 1;
}

export function getBannerDamageTakenMultiplier(
  player: PlayerState,
  enemyKind: EnemyKind,
): number {
  return hasBannerBuffFor(player, enemyKind) ? BANNER_DAMAGE_TAKEN_MULT : 1;
}

/**
 * Records a kill for `enemyKind`. Every 50 kills awards an `enemy_banner` item
 * (routing into Void Bag if inventory is full) and returns `{ kills, bannerAwarded }`.
 */
export function recordEnemyKillForBanner(
  state: GameState,
  enemyKind: EnemyKind,
  callbacks?: CombatCallbacks,
): { kills: number; bannerAwarded: boolean } {
  if (!state.enemyKillCounts) {
    state.enemyKillCounts = {};
  }
  const kills = (state.enemyKillCounts[enemyKind] ?? 0) + 1;
  state.enemyKillCounts[enemyKind] = kills;

  if (kills % BANNER_KILL_THRESHOLD === 0) {
    addItemWithVoidBagOverflow(state.player, 'enemy_banner', 1);
    const msg = `🚩 击杀第 ${kills} 只【${enemyKind}】！获得专属怪物旗帜（挂起增伤 +50% / 减伤 -25%）`;
    state.statusMessage = msg;
    state.statusMessageTimer = 3.5;
    callbacks?.onStatusMessage?.(msg);
    callbacks?.onFloatingText?.(
      state.player.x + state.player.width / 2,
      state.player.y - 16,
      `🚩 获得怪物旗帜 (${kills} 杀)`,
      '#facc15',
    );
    return { kills, bannerAwarded: true };
  }
  return { kills, bannerAwarded: false };
}

/** Places a monster banner tile and associates it with an enemy kind. */
export function placeEnemyBannerAt(
  world: WorldData,
  tx: number,
  ty: number,
  enemyKind: EnemyKind,
): boolean {
  if (!inBounds(world, tx, ty)) return false;
  setTile(world, tx, ty, TileType.EnemyBanner);
  if (!world.placedBanners) {
    world.placedBanners = {};
  }
  world.placedBanners[tileKey(tx, ty)] = { tx, ty, enemyKind };
  return true;
}

/* ============================================================================
 * 4. Portable Cross-World Personal Storage (Piggy Bank, Safe, Void Bag)
 * ========================================================================== */

export function ensurePersonalBank(
  player: PlayerState,
  bank: PersonalBankKind,
): (InventorySlot | null)[] {
  const prop =
    bank === 'piggy_bank'
      ? 'piggyBankSlots'
      : bank === 'safe'
        ? 'safeSlots'
        : 'voidVaultSlots';
  if (!player[prop]) {
    player[prop] = Array.from({ length: PERSONAL_BANK_SIZE }, () => null);
  }
  while (player[prop]!.length < PERSONAL_BANK_SIZE) {
    player[prop]!.push(null);
  }
  return player[prop]!;
}

/**
 * Adds items to the player's main inventory; if the inventory is full AND the
 * player carries a `void_bag`, overflow automatically goes into `voidVaultSlots`!
 */
export function addItemWithVoidBagOverflow(
  player: PlayerState,
  itemId: ItemId,
  count: number,
  prefix?: ItemPrefixId,
): { remaining: number; storedInVoidBag: number } {
  const leftoverMain = addToInventory(player.inventory, itemId, count, prefix);
  if (leftoverMain <= 0) {
    return { remaining: 0, storedInVoidBag: 0 };
  }
  const hasVoidBag = countItem(player, 'void_bag') > 0;
  if (!hasVoidBag) {
    return { remaining: leftoverMain, storedInVoidBag: 0 };
  }
  const voidSlots = ensurePersonalBank(player, 'void_vault');
  const leftoverVoid = addToInventory(voidSlots, itemId, leftoverMain, prefix);
  return {
    remaining: leftoverVoid,
    storedInVoidBag: leftoverMain - leftoverVoid,
  };
}

/** Opens the corresponding portable personal bank when interacting with its tile. */
export function interactWithPersonalStorage(
  state: GameState,
  tx: number,
  ty: number,
): PersonalBankKind | null {
  const tile = getTile(state.world, tx, ty);
  let kind: PersonalBankKind | null = null;
  if (tile === TileType.PiggyBank) kind = 'piggy_bank';
  else if (tile === TileType.Safe) kind = 'safe';
  else if (tile === TileType.VoidVault) kind = 'void_vault';
  if (!kind) return null;

  ensurePersonalBank(state.player, kind);
  state.openPersonalBank = kind;
  state.inventoryOpen = true;
  const label =
    kind === 'piggy_bank'
      ? '猪猪存钱罐'
      : kind === 'safe'
        ? '保险箱'
        : '虚空保险库';
  state.statusMessage = `📦 已打开跨世界个人仓库：${label}（20 格）`;
  state.statusMessageTimer = 2.4;
  return kind;
}

/* ============================================================================
 * 5. Weapon Rack & Mannequin Displays
 * ========================================================================== */

function isWeaponDisplayable(itemId: ItemId): boolean {
  const cat = ITEMS[itemId]?.category;
  return cat === 'weapon' || cat === 'bow' || cat === 'magic' || cat === 'pickaxe';
}

function isArmorDisplayable(itemId: ItemId): boolean {
  const cat = ITEMS[itemId]?.category;
  return cat === 'armor' || cat === 'vanity';
}

/**
 * Interacts with a Weapon Rack or Mannequin at (tx, ty):
 * - If holding a matching weapon/armor, mounts it (returning any previously displayed item).
 * - If holding nothing or a non-matching item while something is displayed, retrieves it.
 */
export function interactWithDisplayRack(
  state: GameState,
  tx: number,
  ty: number,
): { handled: boolean; displayedItem: ItemId | null } {
  const tile = getTile(state.world, tx, ty);
  if (tile !== TileType.WeaponRack && tile !== TileType.Mannequin) {
    return { handled: false, displayedItem: null };
  }
  const kind: DisplayRackEntry['kind'] =
    tile === TileType.WeaponRack ? 'weapon_rack' : 'mannequin';

  if (!state.world.displayRacks) {
    state.world.displayRacks = {};
  }
  const key = tileKey(tx, ty);
  const existing = state.world.displayRacks[key] ?? {
    tx,
    ty,
    kind,
    itemId: null,
  };

  const selected = state.player.inventory[state.player.selectedSlot];
  const canMount =
    selected !== null &&
    (kind === 'weapon_rack'
      ? isWeaponDisplayable(selected.itemId)
      : isArmorDisplayable(selected.itemId));

  if (canMount && selected) {
    const prev = existing.itemId;
    existing.itemId = selected.itemId;
    state.world.displayRacks[key] = existing;
    if (selected.count > 1) {
      selected.count -= 1;
      if (prev) addToInventory(state.player.inventory, prev, 1);
    } else {
      state.player.inventory[state.player.selectedSlot] = prev
        ? { itemId: prev, count: 1 }
        : null;
    }
    state.statusMessage = `✨ 已在${kind === 'weapon_rack' ? '武器架' : '盔甲架'}展示【${ITEMS[existing.itemId].name}】`;
    state.statusMessageTimer = 2.2;
    return { handled: true, displayedItem: existing.itemId };
  }

  if (existing.itemId) {
    const taken = existing.itemId;
    existing.itemId = null;
    state.world.displayRacks[key] = existing;
    addToInventory(state.player.inventory, taken, 1);
    state.statusMessage = `取出展示物品【${ITEMS[taken].name}】`;
    state.statusMessageTimer = 2.0;
    return { handled: true, displayedItem: null };
  }

  return { handled: true, displayedItem: null };
}

/* ============================================================================
 * 6. Paint Brush (8 Colors + Scraper)
 * ========================================================================== */

export function ensureTilePaints(world: WorldData): Uint8Array {
  if (!world.tilePaints || world.tilePaints.length !== world.width * world.height) {
    world.tilePaints = new Uint8Array(world.width * world.height);
  }
  return world.tilePaints;
}

export function getTilePaint(world: WorldData, tx: number, ty: number): PaintColorId {
  if (!world.tilePaints || !inBounds(world, tx, ty)) return 0;
  return (world.tilePaints[ty * world.width + tx] ?? 0) as PaintColorId;
}

export function applyTilePaint(
  world: WorldData,
  tx: number,
  ty: number,
  color: PaintColorId,
): boolean {
  if (!inBounds(world, tx, ty)) return false;
  if (getTile(world, tx, ty) === TileType.Air) return false;
  const paints = ensureTilePaints(world);
  const idx = ty * world.width + tx;
  if (paints[idx] === color) return false;
  paints[idx] = color;
  return true;
}

export function clearTilePaint(world: WorldData, tx: number, ty: number): boolean {
  if (!world.tilePaints || !inBounds(world, tx, ty)) return false;
  const idx = ty * world.width + tx;
  if (world.tilePaints[idx] === 0) return false;
  world.tilePaints[idx] = 0;
  return true;
}

export function cyclePlayerPaintColor(player: PlayerState): PaintColorId {
  const cur = player.selectedPaintColor ?? 1;
  const next = ((cur % 8) + 1) as PaintColorId;
  player.selectedPaintColor = next;
  return next;
}

/* ============================================================================
 * 7. Actuators (Wire-Toggled Solid <-> Phantom Passable Blocks)
 * ========================================================================== */

export function ensureActuators(world: WorldData): Uint8Array {
  if (!world.actuators || world.actuators.length !== world.width * world.height) {
    world.actuators = new Uint8Array(world.width * world.height);
  }
  return world.actuators;
}

export function ensureActuatedTiles(world: WorldData): Uint8Array {
  if (
    !world.actuatedTiles ||
    world.actuatedTiles.length !== world.width * world.height
  ) {
    world.actuatedTiles = new Uint8Array(world.width * world.height);
  }
  return world.actuatedTiles;
}

export function hasActuator(world: WorldData, tx: number, ty: number): boolean {
  if (!world.actuators || !inBounds(world, tx, ty)) return false;
  return world.actuators[ty * world.width + tx] === 1;
}

export function isTileActuated(world: WorldData, tx: number, ty: number): boolean {
  if (!world.actuatedTiles || !inBounds(world, tx, ty)) return false;
  return world.actuatedTiles[ty * world.width + tx] === 1;
}

export function installActuator(world: WorldData, tx: number, ty: number): boolean {
  if (!inBounds(world, tx, ty)) return false;
  const tile = getTile(world, tx, ty);
  if (!TILE_DEFS[tile]?.solid) return false;
  const actuators = ensureActuators(world);
  const idx = ty * world.width + tx;
  if (actuators[idx] === 1) return false;
  actuators[idx] = 1;
  return true;
}

export function removeActuator(world: WorldData, tx: number, ty: number): boolean {
  if (!world.actuators || !inBounds(world, tx, ty)) return false;
  const idx = ty * world.width + tx;
  if (world.actuators[idx] !== 1) return false;
  world.actuators[idx] = 0;
  if (world.actuatedTiles) {
    world.actuatedTiles[idx] = 0;
  }
  return true;
}

/** Toggles a tile's actuated (phantom/passable) state when powered by red wire. */
export function toggleActuatedTile(world: WorldData, tx: number, ty: number): boolean {
  if (!hasActuator(world, tx, ty)) return false;
  const actuated = ensureActuatedTiles(world);
  const idx = ty * world.width + tx;
  actuated[idx] = actuated[idx] === 1 ? 0 : 1;
  return actuated[idx] === 1;
}
