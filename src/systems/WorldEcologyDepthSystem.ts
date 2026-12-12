import { ITEMS, TILE_SIZE } from '../constants';
import {
  TileType,
  type BiomeChestKind,
  type EnemyEntity,
  type GameState,
  type ItemId,
  type WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';
import { addItem, countItem, removeItem } from './InventorySystem';

/**
 * v2.28.0 World Exploration & Underground Ecology Depth:
 * - Post-Plantera Hardmode Dungeon (Paladin, Skeleton Sniper, Necromancer)
 * - 6 Plantera-locked Dungeon Biome Chests & Artifacts
 * - Glowing Mushroom Biome Truffle NPC arrival & Truffle Worm
 * - Marble Cave (Medusa), Granite Cave (Granite Golem), Underworld Shadow Chests,
 *   Enchanted Sword Shrine & Miner Cabin (Loom)
 */

export interface BiomeChestSpec {
  kind: BiomeChestKind;
  label: string;
  keyId: ItemId;
  artifactId: ItemId;
}

export const BIOME_CHEST_SPECS: Record<BiomeChestKind, BiomeChestSpec> = {
  jungle: {
    kind: 'jungle',
    label: '丛林神器宝箱',
    keyId: 'jungle_key',
    artifactId: 'piranha_gun',
  },
  corruption: {
    kind: 'corruption',
    label: '腐化神器宝箱',
    keyId: 'corruption_key',
    artifactId: 'scourge_of_the_corruptor',
  },
  crimson: {
    kind: 'crimson',
    label: '猩红神器宝箱',
    keyId: 'crimson_key',
    artifactId: 'vampire_knives',
  },
  hallow: {
    kind: 'hallow',
    label: '神圣神器宝箱',
    keyId: 'hallowed_key',
    artifactId: 'rainbow_gun',
  },
  frozen: {
    kind: 'frozen',
    label: '冰霜神器宝箱',
    keyId: 'frozen_key',
    artifactId: 'frost_hydra_staff',
  },
  desert: {
    kind: 'desert',
    label: '沙漠神器宝箱',
    keyId: 'desert_key',
    artifactId: 'desert_tiger_staff',
  },
};

export const ALL_BIOME_CHEST_KINDS: readonly BiomeChestKind[] = [
  'jungle',
  'corruption',
  'crimson',
  'hallow',
  'frozen',
  'desert',
];

export type HardmodeDungeonEnemyKind =
  | 'paladin'
  | 'skeleton_sniper'
  | 'necromancer';

export function isHardmodeDungeonUnlocked(state: GameState): boolean {
  return state.plantera?.defeated === true;
}

/**
 * Spawns one of the 3 post-Plantera Hardmode Dungeon elites:
 * Paladin, Skeleton Sniper, or Necromancer.
 */
export function spawnHardmodeDungeonEnemy(
  state: GameState,
  kind: HardmodeDungeonEnemyKind,
  x: number,
  y: number,
): EnemyEntity | null {
  if (!isHardmodeDungeonUnlocked(state)) {
    return null;
  }
  const stats =
    kind === 'paladin'
      ? { hp: 5000, damage: 75, width: 22, height: 34 }
      : kind === 'skeleton_sniper'
        ? { hp: 620, damage: 85, width: 16, height: 28 }
        : { hp: 540, damage: 64, width: 16, height: 28 };

  const enemy: EnemyEntity = {
    id: state.nextEntityId,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: -1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(enemy);
  return enemy;
}

/**
 * Opens one of the 6 Dungeon Biome Chests: requires Plantera defeated AND
 * consumes the matching biome key to award the signature artifact!
 */
export function openBiomeChest(
  state: GameState,
  kind: BiomeChestKind,
  callbacks?: CombatCallbacks,
): { opened: boolean; artifactId?: ItemId; message: string } {
  const spec = BIOME_CHEST_SPECS[kind];
  if (!isHardmodeDungeonUnlocked(state)) {
    return {
      opened: false,
      message: `🔒 【${spec.label}】被丛林的强大魔咒封印，需先击败世纪之花！`,
    };
  }
  if (state.openedBiomeChests?.[kind]) {
    return {
      opened: false,
      message: `【${spec.label}】已被开启过。`,
    };
  }
  if (!removeItem(state.player, spec.keyId, 1)) {
    return {
      opened: false,
      message: `🔑 需要【${ITEMS[spec.keyId].name}】才能开启${spec.label}！`,
    };
  }

  if (!state.openedBiomeChests) {
    state.openedBiomeChests = {};
  }
  state.openedBiomeChests[kind] = true;
  addItem(state.player, spec.artifactId, 1);

  const msg = `✨ 开启【${spec.label}】！获得神器【${ITEMS[spec.artifactId].name}】！`;
  state.statusMessage = msg;
  state.statusMessageTimer = 3.5;
  callbacks?.onStatusMessage?.(msg);
  return { opened: true, artifactId: spec.artifactId, message: msg };
}

/**
 * Checks whether the Truffle NPC can arrive: Hardmode unlocked AND at least
 * 20 Glowing Mushroom Grass tiles exist in the world (surface/underground mushroom biome).
 */
export function canTruffleArrive(state: GameState): boolean {
  if (!state.hardmodeUnlocked) return false;
  const world = state.world;
  let count = 0;
  for (let i = 0; i < world.tiles.length; i += 1) {
    if (world.tiles[i] === TileType.GlowingMushroomGrass) {
      count += 1;
      if (count >= 20) return true;
    }
  }
  return false;
}

/** Spawns Marble Cave Medusa or Granite Cave Granite Golem. */
export function spawnMiniBiomeEnemy(
  state: GameState,
  kind: 'medusa' | 'granite_golem',
  x: number,
  y: number,
): EnemyEntity {
  const stats =
    kind === 'medusa'
      ? { hp: 200, damage: 40, width: 16, height: 28 }
      : { hp: 240, damage: 45, width: 20, height: 32 };
  const enemy: EnemyEntity = {
    id: state.nextEntityId,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: -1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(enemy);
  return enemy;
}

/**
 * Deterministically stamps the Marble Cave, Granite Cave, Underworld Obsidian
 * Ruins with Shadow Chests, Enchanted Sword Shrine, and Miner Cabin Loom into `world`.
 */
export function generateMiniBiomesAndLandmarks(world: WorldData): void {
  const w = world.width;
  const h = world.height;
  if (w < 80 || h < 45) return;

  // 1) Marble Cave (left-center cavern)
  const marbleCx = Math.floor(w * 0.32);
  const marbleCy = Math.min(h - 12, Math.max(18, Math.floor(h * 0.52)));
  for (let dy = -5; dy <= 5; dy += 1) {
    for (let dx = -8; dx <= 8; dx += 1) {
      const tx = marbleCx + dx;
      const ty = marbleCy + dy;
      if (tx < 2 || tx >= w - 2 || ty < 2 || ty >= h - 2) continue;
      const edge = Math.abs(dx) >= 7 || Math.abs(dy) >= 4;
      setTile(world, tx, ty, edge ? TileType.MarbleBlock : TileType.Air);
    }
  }
  world.marbleCaveBounds = {
    minTx: marbleCx - 8,
    maxTx: marbleCx + 8,
    minTy: marbleCy - 5,
    maxTy: marbleCy + 5,
    chestTx: marbleCx,
    chestTy: marbleCy + 3,
  };

  // 2) Granite Cave (right-center cavern)
  const graniteCx = Math.floor(w * 0.68);
  const graniteCy = Math.min(h - 12, Math.max(18, Math.floor(h * 0.56)));
  for (let dy = -5; dy <= 5; dy += 1) {
    for (let dx = -8; dx <= 8; dx += 1) {
      const tx = graniteCx + dx;
      const ty = graniteCy + dy;
      if (tx < 2 || tx >= w - 2 || ty < 2 || ty >= h - 2) continue;
      const edge = Math.abs(dx) >= 7 || Math.abs(dy) >= 4;
      setTile(world, tx, ty, edge ? TileType.GraniteBlock : TileType.Air);
    }
  }
  world.graniteCaveBounds = {
    minTx: graniteCx - 8,
    maxTx: graniteCx + 8,
    minTy: graniteCy - 5,
    maxTy: graniteCy + 5,
    chestTx: graniteCx,
    chestTy: graniteCy + 3,
  };

  // 3) Underworld Obsidian Ruins + Shadow Chest
  const ruinTx = Math.floor(w * 0.5);
  const ruinTy = Math.min(h - 5, (world.underworldStartY ?? Math.floor(h * 0.82)) + 2);
  for (let dx = -4; dx <= 4; dx += 1) {
    setTile(world, ruinTx + dx, ruinTy + 1, TileType.ObsidianBrick);
    setTile(world, ruinTx + dx, ruinTy - 3, TileType.ObsidianBrick);
  }
  setTile(world, ruinTx - 4, ruinTy, TileType.ObsidianBrick);
  setTile(world, ruinTx + 4, ruinTy, TileType.ObsidianBrick);
  setTile(world, ruinTx, ruinTy, TileType.ShadowChest);
  world.shadowChests = [
    { tx: ruinTx, ty: ruinTy, opened: false, loot: 'sunfury' },
  ];

  // 4) Enchanted Sword Shrine (shallow underground pocket)
  const shrineTx = Math.floor(w * 0.22);
  const shrineTy = Math.min(h - 10, (world.surfaceHeights[shrineTx] ?? 18) + 8);
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      setTile(world, shrineTx + dx, shrineTy + dy, dy === 2 ? TileType.Grass : TileType.Air);
    }
  }
  setTile(world, shrineTx, shrineTy + 1, TileType.EnchantedSwordShrine);
  world.enchantedSwordShrine = {
    tx: shrineTx,
    ty: shrineTy + 1,
    claimed: false,
  };

  // 5) Miner Cabin Loom in first cave cabin (or beside marble cave)
  const loomTx = Math.min(w - 3, marbleCx + 2);
  const loomTy = marbleCy + 3;
  setTile(world, loomTx, loomTy, TileType.Loom);
}

/** Opens an Underworld Shadow Chest if the player holds a reusable Shadow Key. */
export function openShadowChest(
  state: GameState,
  tx: number,
  ty: number,
): { opened: boolean; loot?: ItemId; message: string } {
  const chest = state.world.shadowChests?.find((c) => c.tx === tx && c.ty === ty);
  if (!chest) return { opened: false, message: '此处没有暗影宝箱。' };
  if (chest.opened) return { opened: false, message: '该暗影宝箱已被开启。' };
  if (countItem(state.player, 'shadow_key') <= 0) {
    return { opened: false, message: '🔑 需要携带【暗影钥匙】（不消耗）才能开启暗影宝箱！' };
  }
  chest.opened = true;
  addItem(state.player, chest.loot, 1);
  const msg = `🔥 用暗影钥匙开启了地狱暗影宝箱！获得【${ITEMS[chest.loot].name}】！`;
  state.statusMessage = msg;
  state.statusMessageTimer = 3.2;
  return { opened: true, loot: chest.loot, message: msg };
}

/** Claims the Enchanted Sword from an Enchanted Sword Shrine! */
export function claimEnchantedSwordShrine(
  state: GameState,
  tx: number,
  ty: number,
): { claimed: boolean; message: string } {
  const shrine = state.world.enchantedSwordShrine;
  if (
    !shrine ||
    shrine.tx !== tx ||
    shrine.ty !== ty ||
    shrine.claimed ||
    getTile(state.world, tx, ty) !== TileType.EnchantedSwordShrine
  ) {
    return { claimed: false, message: '此处没有可拔出的附魔剑石。' };
  }
  shrine.claimed = true;
  setTile(state.world, tx, ty, TileType.Air);
  addItem(state.player, 'enchanted_sword', 1);
  const msg = '⚔ 你从远古剑冢中拔出了传说中的【附魔剑】！';
  state.statusMessage = msg;
  state.statusMessageTimer = 3.5;
  return { claimed: true, message: msg };
}

/** Convenience helper returning world pixel position of the Enchanted Sword Shrine. */
export function getSwordShrineWorldPos(world: WorldData): { x: number; y: number } | null {
  const s = world.enchantedSwordShrine;
  if (!s) return null;
  return { x: s.tx * TILE_SIZE, y: s.ty * TILE_SIZE };
}
