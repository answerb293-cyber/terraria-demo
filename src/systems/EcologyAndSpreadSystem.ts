import { TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  BoundNpcEntity,
  GameState,
  PlayerBuffs,
  PlayerState,
  WorldData,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';

export type SolutionItemId =
  | 'green_solution'
  | 'blue_solution'
  | 'purple_solution'
  | 'red_solution';

export const SUNFLOWER_BLOCK_RADIUS = 5;

const SOLUTION_IDS: ReadonlySet<string> = new Set<SolutionItemId>([
  'green_solution',
  'blue_solution',
  'purple_solution',
  'red_solution',
]);

const SOLUTION_COLORS: Record<SolutionItemId, string> = {
  green_solution: '#22c55e',
  blue_solution: '#3b82f6',
  purple_solution: '#9333ea',
  red_solution: '#dc2626',
};

const HONEY_HEAL_PER_SECOND = 4;
const SUNFLOWER_HAPPY_RADIUS_TILES = 12;
const BIOME_SPREAD_INTERVAL = 2.5;

const biomeSpreadTimers = new WeakMap<GameState, number>();

function inBounds(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBounds(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  if (inBounds(world, tx, ty)) {
    world.tiles[ty * world.width + tx] = tile;
  }
}

function ensureBuffs(player: PlayerState): PlayerBuffs {
  if (!player.buffs) {
    player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
      honeyTimer: 0,
      happyTimer: 0,
    };
  }
  return player.buffs;
}

/** True while any part of the player's hitbox overlaps a honey tile. */
export function isPlayerInHoney(world: WorldData, player: PlayerState): boolean {
  const minTx = Math.floor(player.x / TILE_SIZE);
  const maxTx = Math.floor((player.x + Math.max(0, player.width - 1)) / TILE_SIZE);
  const minTy = Math.floor(player.y / TILE_SIZE);
  const maxTy = Math.floor(
    (player.y + Math.max(0, player.height - 1)) / TILE_SIZE,
  );
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tileAt(world, tx, ty) === TileType.HoneyTile) {
        return true;
      }
    }
  }
  return false;
}

function isNearSunflower(
  world: WorldData,
  tx: number,
  ty: number,
  radiusTiles: number,
): boolean {
  const radius = Math.max(0, Math.floor(radiusTiles));
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (tileAt(world, tx + dx, ty + dy) === TileType.Sunflower) {
        return true;
      }
    }
  }
  return false;
}

export function isNearSunflowerTile(
  world: WorldData,
  tx: number,
  ty: number,
  radiusTiles = 5,
): boolean {
  return isNearSunflower(world, tx, ty, radiusTiles);
}

/** Exported under the contract name used by the writer/renderer. */
export { isNearSunflower };

/**
 * Refreshes honey's regeneration buff and the sunflower's cheer buff, then
 * applies the honey +4 HP/s heal through the shared regen accumulator.
 */
export function updateHoneyAndSunflowerEffects(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): { inHoney: boolean; nearSunflower: boolean } {
  const player = state.player;
  const buffs = ensureBuffs(player);
  const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;

  buffs.honeyTimer = Math.max(0, (buffs.honeyTimer ?? 0) - delta);
  buffs.happyTimer = Math.max(0, (buffs.happyTimer ?? 0) - delta);

  const inHoney = !player.dead && isPlayerInHoney(state.world, player);
  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const nearSunflower = isNearSunflower(
    state.world,
    centerTx,
    centerTy,
    SUNFLOWER_HAPPY_RADIUS_TILES,
  );

  if (inHoney) {
    buffs.honeyTimer = 30;
  }
  if (nearSunflower && !player.dead) {
    buffs.happyTimer = 2;
  }

  if (
    buffs.honeyTimer > 0 &&
    !player.dead &&
    player.hp > 0 &&
    player.hp < player.maxHp &&
    (player.moonBiteTimer ?? 0) <= 0
  ) {
    let accumulator =
      (player.regenAccumulator ?? 0) + delta * HONEY_HEAL_PER_SECOND;
    let healed = 0;
    while (accumulator >= 1 && player.hp < player.maxHp) {
      player.hp += 1;
      accumulator -= 1;
      healed += 1;
    }
    player.regenAccumulator = accumulator;
    if (healed > 0) {
      callbacks?.onFloatingText?.(
        player.x + player.width / 2,
        player.y - 8,
        `+${healed}`,
        '#fbbf24',
      );
    }
  }

  return { inHoney, nearSunflower };
}

function announce(
  state: GameState,
  message: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onStatusMessage) {
    callbacks.onStatusMessage(message);
    return;
  }
  state.statusMessage = message;
  state.statusMessageTimer = 4;
}

function celebrate(
  state: GameState,
  x: number,
  y: number,
  text: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onFloatingText) {
    callbacks.onFloatingText(x, y, text, '#fbbf24');
    return;
  }
  state.floatingTexts.push({
    x,
    y,
    vy: -42,
    text,
    color: '#fbbf24',
    life: 1.4,
    maxLife: 1.4,
    scale: 1.15,
  });
}

/**
 * Frees a bound goblin tinkerer / mechanic within interaction range. Returns the
 * rescued entity once; subsequent calls return null.
 */
export function tryRescueBoundNpc(
  state: GameState,
  targetWorldX?: number,
  targetWorldY?: number,
  callbacks?: CombatCallbacks,
): BoundNpcEntity | null {
  const bound = state.world.boundNpcs;
  if (!bound || bound.length === 0) {
    return null;
  }
  const player = state.player;
  const playerCenterX = player.x + player.width / 2;
  const playerCenterY = player.y + player.height / 2;

  for (const npc of bound) {
    if (npc.rescued) {
      continue;
    }
    const npcCenterX = npc.x + 6;
    const npcCenterY = npc.y + 14;
    const playerDistance = Math.hypot(
      npcCenterX - playerCenterX,
      npcCenterY - playerCenterY,
    );
    let inRange = playerDistance <= 80;
    if (
      inRange &&
      targetWorldX !== undefined &&
      targetWorldY !== undefined
    ) {
      const clickDistance = Math.hypot(
        npcCenterX - targetWorldX,
        npcCenterY - targetWorldY,
      );
      inRange = clickDistance <= 40 && playerDistance <= 120;
    }
    if (!inRange) {
      continue;
    }

    npc.rescued = true;
    if (!state.rescuedBoundNpcs) {
      state.rescuedBoundNpcs = [];
    }
    if (!state.rescuedBoundNpcs.includes(npc.kind)) {
      state.rescuedBoundNpcs.push(npc.kind);
    }
    player.coins = (player.coins ?? 0) + 50;
    const name = npc.kind === 'goblin_tinkerer' ? '哥布林工匠' : '机械师';
    const pronoun = npc.kind === 'goblin_tinkerer' ? '他' : '她';
    announce(
      state,
      `已解救${name}！${pronoun}将前往你的城镇定居！`,
      callbacks,
    );
    celebrate(
      state,
      npcCenterX,
      npc.y - 10,
      '解救成功！+50金',
      callbacks,
    );
    callbacks?.onSpawnParticle?.(npcCenterX, npcCenterY, '#fbbf24', 20);
    callbacks?.onSpawnParticle?.(npcCenterX, npcCenterY, '#fde68a', 10);
    return npc;
  }
  return null;
}

function spreadSourceNeighbor(
  source: TileType,
  target: TileType,
): TileType | null {
  const corruptSource =
    source === TileType.CorruptGrass ||
    source === TileType.Ebonstone ||
    source === TileType.CursedEbonstone;
  const hallowSource =
    source === TileType.Pearlgrass ||
    source === TileType.Pearlstone ||
    source === TileType.Pearlsand;
  const crimsonSource =
    source === TileType.CrimsonGrass || source === TileType.Crimstone;

  if (crimsonSource) {
    if (target === TileType.Grass) return TileType.CrimsonGrass;
    if (target === TileType.Stone) return TileType.Crimstone;
    if (target === TileType.SandBlock) return TileType.Crimstone;
    return null;
  }
  if (corruptSource) {
    if (target === TileType.Grass) return TileType.CorruptGrass;
    if (target === TileType.Stone) return TileType.Ebonstone;
    if (target === TileType.SandBlock) return TileType.Ebonstone;
    return null;
  }
  if (hallowSource) {
    if (target === TileType.Grass) return TileType.Pearlgrass;
    if (target === TileType.Stone) return TileType.Pearlstone;
    if (target === TileType.SandBlock) return TileType.Pearlsand;
    return null;
  }
  return null;
}

/**
 * Samples `sampleCount` random tiles and expands hardmode corruption / hallow
 * into adjacent convertible grass, stone or sand. A sunflower within five
 * tiles of the target strictly blocks the conversion.
 */
export function spreadBiomeStep(
  world: WorldData,
  sampleCount = 40,
  rng: () => number = Math.random,
  onConvert?: (tx: number, ty: number) => void,
): number {
  const hardmodeActive =
    world.hardmodeCorruptionUnlocked === true ||
    world.hardmodeHallowUnlocked === true ||
    world.evilType === 'crimson';
  if (!hardmodeActive) {
    return 0;
  }
  const samples = Math.max(0, Math.floor(sampleCount));
  const width = Math.max(1, world.width);
  const height = Math.max(1, world.height);
  let converted = 0;

  for (let sample = 0; sample < samples; sample += 1) {
    const tx = Math.min(width - 1, Math.floor(rng() * width));
    const ty = Math.min(height - 1, Math.floor(rng() * height));
    const source = tileAt(world, tx, ty);
    if (
      source !== TileType.CorruptGrass &&
      source !== TileType.Ebonstone &&
      source !== TileType.CursedEbonstone &&
      source !== TileType.Pearlgrass &&
      source !== TileType.Pearlstone &&
      source !== TileType.Pearlsand &&
      source !== TileType.CrimsonGrass &&
      source !== TileType.Crimstone
    ) {
      continue;
    }
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) {
          continue;
        }
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(world, nx, ny)) {
          continue;
        }
        if (isNearSunflower(world, nx, ny, SUNFLOWER_BLOCK_RADIUS)) {
          continue;
        }
        const target = tileAt(world, nx, ny);
        const replacement = spreadSourceNeighbor(source, target);
        if (!replacement) {
          continue;
        }
        setTile(world, nx, ny, replacement);
        converted += 1;
        onConvert?.(nx, ny);
      }
    }
  }
  return converted;
}

/**
 * Throttled world tick used by GameEngine. Returns the number of changed tiles
 * and reports the dirty rectangle through the optional callback.
 */
export function updateBiomeSpread(
  state: GameState,
  dt: number,
  callbacks?: {
    onTilesChanged?: (
      minTx: number,
      minTy: number,
      maxTx: number,
      maxTy: number,
    ) => void;
  },
): number {
  const timer = (biomeSpreadTimers.get(state) ?? 0) + Math.max(0, dt);
  if (timer < BIOME_SPREAD_INTERVAL) {
    biomeSpreadTimers.set(state, timer);
    return 0;
  }
  biomeSpreadTimers.set(state, 0);
  let minTx = Infinity;
  let minTy = Infinity;
  let maxTx = -Infinity;
  let maxTy = -Infinity;
  const converted = spreadBiomeStep(
    state.world,
    40,
    Math.random,
    (tx, ty) => {
      minTx = Math.min(minTx, tx);
      minTy = Math.min(minTy, ty);
      maxTx = Math.max(maxTx, tx);
      maxTy = Math.max(maxTy, ty);
    },
  );
  if (converted > 0 && callbacks?.onTilesChanged) {
    callbacks.onTilesChanged(minTx, minTy, maxTx, maxTy);
  }
  return converted;
}

export function findAvailableSolution(player: PlayerState): {
  source: 'ammo' | 'inventory';
  index: number;
  itemId: SolutionItemId;
} | null {
  const ammoSlots = player.ammoSlots;
  if (ammoSlots) {
    for (let index = 0; index < ammoSlots.length; index += 1) {
      const slot = ammoSlots[index];
      if (slot && slot.count > 0 && SOLUTION_IDS.has(slot.itemId)) {
        return {
          source: 'ammo',
          index,
          itemId: slot.itemId as SolutionItemId,
        };
      }
    }
  }
  for (let index = 0; index < player.inventory.length; index += 1) {
    const slot = player.inventory[index];
    if (slot && slot.count > 0 && SOLUTION_IDS.has(slot.itemId)) {
      return {
        source: 'inventory',
        index,
        itemId: slot.itemId as SolutionItemId,
      };
    }
  }
  return null;
}

export function applySolutionToTile(
  world: WorldData,
  tx: number,
  ty: number,
  solution: SolutionItemId,
): boolean {
  if (!inBounds(world, tx, ty)) {
    return false;
  }
  const current = tileAt(world, tx, ty);
  let replacement: TileType | null = null;

  if (solution === 'green_solution') {
    if (
      current === TileType.CorruptGrass ||
      current === TileType.CrimsonGrass ||
      current === TileType.Pearlgrass
    ) {
      replacement = TileType.Grass;
    } else if (
      current === TileType.Ebonstone ||
      current === TileType.Crimstone ||
      current === TileType.Pearlstone ||
      current === TileType.CursedEbonstone
    ) {
      replacement = TileType.Stone;
    } else if (current === TileType.Pearlsand) {
      replacement = TileType.SandBlock;
    }
  } else if (solution === 'blue_solution') {
    if (current === TileType.Grass || current === TileType.CorruptGrass) {
      replacement = TileType.Pearlgrass;
    } else if (current === TileType.Stone || current === TileType.Ebonstone) {
      replacement = TileType.Pearlstone;
    } else if (current === TileType.SandBlock) {
      replacement = TileType.Pearlsand;
    }
  } else if (solution === 'purple_solution') {
    if (current === TileType.Grass || current === TileType.Pearlgrass) {
      replacement = TileType.CorruptGrass;
    } else if (current === TileType.Stone || current === TileType.Pearlstone) {
      replacement = TileType.Ebonstone;
    }
  } else if (solution === 'red_solution') {
    // v2.22.0 red solution seeds the Crimson biome over pure / corrupt / hallow.
    if (
      current === TileType.Grass ||
      current === TileType.CorruptGrass ||
      current === TileType.Pearlgrass
    ) {
      replacement = TileType.CrimsonGrass;
    } else if (
      current === TileType.Stone ||
      current === TileType.Ebonstone ||
      current === TileType.Pearlstone
    ) {
      replacement = TileType.Crimstone;
    }
  }

  if (replacement === null) {
    return false;
  }
  setTile(world, tx, ty, replacement);
  return true;
}

/**
 * Fires a 14-tile-long, three-tile-wide spray cone from the player toward the
 * cursor, consuming one solution and returning the affected rectangle.
 */
export function fireClentaminator(
  state: GameState,
  aimWorldX: number,
  aimWorldY: number,
  callbacks?: CombatCallbacks,
): {
  converted: number;
  solution: SolutionItemId | null;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
} {
  const player = state.player;
  const available = findAvailableSolution(player);
  if (!available) {
    return {
      converted: 0,
      solution: null,
      minTx: 0,
      maxTx: 0,
      minTy: 0,
      maxTy: 0,
    };
  }

  const sourceSlots =
    available.source === 'ammo' ? player.ammoSlots : player.inventory;
  const slot = sourceSlots?.[available.index] ?? null;
  if (!slot || slot.count <= 0) {
    return {
      converted: 0,
      solution: null,
      minTx: 0,
      maxTx: 0,
      minTy: 0,
      maxTy: 0,
    };
  }
  slot.count -= 1;
  if (slot.count <= 0 && sourceSlots) {
    sourceSlots[available.index] = null;
  }

  const originX = player.x + player.width / 2;
  const originY = player.y + player.height / 2;
  let dirX = aimWorldX - originX;
  let dirY = aimWorldY - originY;
  const length = Math.hypot(dirX, dirY);
  if (length < 1e-6) {
    dirX = player.facing;
    dirY = 0;
  } else {
    dirX /= length;
    dirY /= length;
  }
  const perpX = -dirY;
  const perpY = dirX;

  let minTx = Infinity;
  let minTy = Infinity;
  let maxTx = -Infinity;
  let maxTy = -Infinity;
  let converted = 0;
  for (let step = 0; step <= 13; step += 1) {
    const centerX = originX + dirX * step * TILE_SIZE;
    const centerY = originY + dirY * step * TILE_SIZE;
    const halfWidth = step < 3 ? 0 : 1;
    for (let offset = -halfWidth; offset <= halfWidth; offset += 1) {
      const tx = Math.floor((centerX + perpX * offset * TILE_SIZE) / TILE_SIZE);
      const ty = Math.floor((centerY + perpY * offset * TILE_SIZE) / TILE_SIZE);
      if (!inBounds(state.world, tx, ty)) {
        continue;
      }
      minTx = Math.min(minTx, tx);
      minTy = Math.min(minTy, ty);
      maxTx = Math.max(maxTx, tx);
      maxTy = Math.max(maxTy, ty);
      if (applySolutionToTile(state.world, tx, ty, available.itemId)) {
        converted += 1;
      }
    }
  }

  if (!Number.isFinite(minTx)) {
    minTx = Math.floor(originX / TILE_SIZE);
    maxTx = minTx;
    minTy = Math.floor(originY / TILE_SIZE);
    maxTy = minTy;
  }

  const color = SOLUTION_COLORS[available.itemId];
  callbacks?.onSpawnParticle?.(originX, originY, color, 14);
  callbacks?.onSpawnParticle?.(
    originX + dirX * 9 * TILE_SIZE,
    originY + dirY * 9 * TILE_SIZE,
    color,
    10,
  );
  callbacks?.onStatusMessage?.(
    converted > 0
      ? `环境改造枪${available.itemId === 'green_solution' ? '净化' : '改造'}了 ${converted} 格地形`
      : '环境改造枪喷出的溶液没有命中可改造地形',
  );

  return {
    converted,
    solution: available.itemId,
    minTx,
    maxTx,
    minTy,
    maxTy,
  };
}
