import { ITEMS, RECIPES, TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  DropEntity,
  GameState,
  ItemId,
  PlayerState,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import { isSlotFavorited } from './InventorySystem';
import type { CombatCallbacks } from './CombatSystem';

/**
 * v2.17.0 Aether Shimmer core: transmutation table, decrafting, drop soaking,
 * player buoyancy, permanent crystal buffs and the Rod of Harmony.
 *
 * Pure game logic: no DOM, no canvas, no audio. All random values only drive
 * cosmetic particle/floating-text variation so unit tests stay deterministic
 * for state changes.
 */

/** Seconds a convertible drop must stay submerged before it transforms. */
export const SHIMMER_SOAK_DURATION = 0.45;

export const SHIMMER_TRANSMUTATIONS: Partial<Record<ItemId, ItemId>> = {
  life_crystal: 'vital_crystal',
  gem_crystal: 'arcane_crystal',
  mushroom: 'ambrosia',
  glowing_mushroom: 'ambrosia',
  magic_mirror: 'rod_of_harmony',
  soul_of_night: 'soul_of_light',
  soul_of_light: 'soul_of_night',
  adamantite_ore: 'mythril_ore',
  mythril_ore: 'gold_ore',
  gold_ore: 'iron_ore',
  iron_ore: 'copper_ore',
  copper_ore: 'stone',
  pearlstone: 'stone',
  pearlsand: 'sand_block',
  ebonstone: 'stone',
  cursed_ebonstone: 'ebonstone',
};

export interface ShimmerResolution {
  kind: 'transmute' | 'decraft';
  consumedCount: number;
  outputs: Array<{ itemId: ItemId; count: number }>;
  label: string;
}

const SHIMMER_COLORS = [
  '#e879f9',
  '#c084fc',
  '#a78bfa',
  '#67e8f9',
  '#fde047',
  '#f472b6',
] as const;

const SHIMMER_CRYSTAL_COLORS = '#e879f9';
const SHIMMER_GOLD_COLORS = '#fde047';
const MAX_DROPS = 220;
const MAX_PARTICLES = 640;
const PLAYER_SHIMMER_MAX_FALL_SPEED = 75;
const DROP_FLOAT_SPEED = 36;
const DROP_SPAWN_LIFE = 120;
const ROD_HARMONY_PARTICLE_COUNT = 22;

interface ShimmerCrystalDef {
  readonly key: 'vitalCrystal' | 'arcaneCrystal' | 'ambrosia';
  readonly name: string;
}

const SHIMMER_CRYSTALS: Partial<Record<ItemId, ShimmerCrystalDef>> = {
  vital_crystal: { key: 'vitalCrystal', name: '活力水晶' },
  arcane_crystal: { key: 'arcaneCrystal', name: '奥术水晶' },
  ambrosia: { key: 'ambrosia', name: '仙馔密酒' },
};

/**
 * Soak progress lives outside DropEntity so saved/loaded contracts stay clean.
 * Entries disappear with the entity once it is garbage collected.
 */
const shimmerSoakTimers = new WeakMap<DropEntity, number>();

function itemName(itemId: ItemId): string {
  return ITEMS[itemId].name;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickShimmerColor(): string {
  return SHIMMER_COLORS[Math.floor(Math.random() * SHIMMER_COLORS.length)];
}

function emitShimmerParticles(
  state: GameState,
  x: number,
  y: number,
  count: number,
  callbacks?: CombatCallbacks,
  spread = 10,
  rise = 90,
): void {
  for (let index = 0; index < count; index += 1) {
    const color = pickShimmerColor();
    if (callbacks?.onSpawnParticle) {
      callbacks.onSpawnParticle(
        x + randomRange(-spread, spread),
        y + randomRange(-spread * 0.7, spread * 0.7),
        color,
        1,
      );
      continue;
    }
    const life = randomRange(0.45, 1.05);
    state.particles.push({
      x: x + randomRange(-spread, spread),
      y: y + randomRange(-spread * 0.7, spread * 0.7),
      vx: randomRange(-55, 55),
      vy: -randomRange(rise * 0.25, rise),
      color,
      size: Math.random() > 0.55 ? 3 : 2,
      life,
      maxLife: life,
      gravity: -18,
      drag: 0.965,
      emitsLight: true,
    });
  }

  if (state.particles.length > MAX_PARTICLES) {
    state.particles.splice(0, state.particles.length - MAX_PARTICLES);
  }
}

function emitFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onFloatingText) {
    callbacks.onFloatingText(x, y, text, color);
    return;
  }
  state.floatingTexts.push({
    x,
    y,
    vy: -34,
    text,
    color,
    life: 1.7,
    maxLife: 1.7,
    scale: 1.08,
  });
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
  state.statusMessageTimer = 2.8;
}

function createDrop(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  vx: number,
  vy: number,
  pickupDelay: number,
): DropEntity {
  const drop: DropEntity = {
    id: state.nextEntityId,
    x,
    y,
    vx,
    vy,
    itemId,
    count,
    pickupDelay,
    life: DROP_SPAWN_LIFE,
  };
  state.nextEntityId += 1;
  return drop;
}

function trimDrops(drops: DropEntity[]): void {
  if (drops.length > MAX_DROPS) {
    drops.splice(0, drops.length - MAX_DROPS);
  }
}

/**
 * Prefers a classic transmutation over decrafting. Decrafting uses the first
 * recipe whose output matches and fits the stack, so normal crafted materials
 * can be recycled losslessly. Self-referential recipes are skipped to avoid a
 * transmutation loop.
 */
export function resolveShimmerTransform(
  itemId: ItemId,
  count: number,
): ShimmerResolution | null {
  if (!Number.isFinite(count)) {
    return null;
  }
  const amount = Math.floor(count);
  if (amount <= 0) {
    return null;
  }

  const target = SHIMMER_TRANSMUTATIONS[itemId];
  if (target !== undefined) {
    return {
      kind: 'transmute',
      consumedCount: amount,
      outputs: [{ itemId: target, count: amount }],
      label: `微光蜕变：${itemName(target)}`,
    };
  }

  const recipe = RECIPES.find(
    (candidate) =>
      candidate.result.itemId === itemId &&
      candidate.result.count > 0 &&
      candidate.result.count <= amount &&
      candidate.ingredients.length > 0 &&
      !candidate.ingredients.some((ingredient) => ingredient.itemId === itemId),
  );
  if (!recipe) {
    return null;
  }

  const batches = Math.floor(amount / recipe.result.count);
  if (batches <= 0) {
    return null;
  }

  return {
    kind: 'decraft',
    consumedCount: batches * recipe.result.count,
    outputs: recipe.ingredients.map((ingredient) => ({
      itemId: ingredient.itemId,
      count: ingredient.count * batches,
    })),
    label: '微光拆解：退回材料',
  };
}

export function isTileShimmer(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (
    !Number.isInteger(tx) ||
    !Number.isInteger(ty) ||
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height
  ) {
    return false;
  }
  return getTile(world, tx, ty) === TileType.ShimmerLiquid;
}

export function isPointInShimmer(
  world: WorldData,
  worldX: number,
  worldY: number,
): boolean {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    return false;
  }
  return isTileShimmer(
    world,
    Math.floor(worldX / TILE_SIZE),
    Math.floor(worldY / TILE_SIZE),
  );
}

/** Walks up through the contiguous shimmer column to find the pool surface. */
function findShimmerSurfaceY(
  world: WorldData,
  tx: number,
  ty: number,
): number {
  let topTy = ty;
  let guard = 0;
  while (
    guard < 48 &&
    topTy - 1 >= 0 &&
    getTile(world, tx, topTy - 1) === TileType.ShimmerLiquid
  ) {
    topTy -= 1;
    guard += 1;
  }
  return topTy * TILE_SIZE - 4;
}

/**
 * Soaks convertible drops that sit inside shimmer, then pops every output back
 * out of the pool like a fountain. Returns how many drops were transformed.
 */
export function updateShimmerDrops(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): number {
  if (!Number.isFinite(dt) || dt <= 0) {
    return 0;
  }

  const world = state.world;
  const keptDrops: DropEntity[] = [];
  let transformedDrops = 0;

  for (const drop of state.drops) {
    if (!isPointInShimmer(world, drop.x, drop.y)) {
      shimmerSoakTimers.delete(drop);
      keptDrops.push(drop);
      continue;
    }

    const resolution = resolveShimmerTransform(drop.itemId, drop.count);
    if (!resolution) {
      shimmerSoakTimers.delete(drop);
      keptDrops.push(drop);
      continue;
    }

    const elapsed = (shimmerSoakTimers.get(drop) ?? 0) + dt;

    // Buoyant drift: gravity is heavily damped and capped so loot bobs gently
    // beneath the surface instead of sinking through the pool.
    drop.vy = clamp(drop.vy + 150 * dt, -DROP_FLOAT_SPEED, DROP_FLOAT_SPEED);
    drop.vx *= Math.max(0, 1 - dt * 2.6);
    drop.x += Math.sin((elapsed + drop.id * 0.7) * 2.4) * 9 * dt;

    if (Math.random() < dt * 10) {
      emitShimmerParticles(state, drop.x, drop.y - 3, 1, callbacks, 5, 55);
    }

    if (elapsed < SHIMMER_SOAK_DURATION) {
      shimmerSoakTimers.set(drop, elapsed);
      keptDrops.push(drop);
      continue;
    }

    shimmerSoakTimers.delete(drop);
    transformedDrops += 1;

    const surfaceY = findShimmerSurfaceY(
      world,
      Math.floor(drop.x / TILE_SIZE),
      Math.floor(drop.y / TILE_SIZE),
    );
    const originX = drop.x;
    const originY = surfaceY;

    // Partial stacks survive with their remaining amount intact.
    const remaining = drop.count - resolution.consumedCount;
    if (remaining > 0) {
      drop.count = remaining;
      drop.y = Math.min(drop.y, surfaceY);
      keptDrops.push(drop);
    }

    resolution.outputs.forEach((output, index) => {
      const spread = (index - (resolution.outputs.length - 1) / 2) * 34;
      keptDrops.push(
        createDrop(
          state,
          originX + spread * 0.35,
          originY,
          output.itemId,
          output.count,
          spread + randomRange(-22, 22),
          -175 - Math.random() * 80 - index * 6,
          0.55,
        ),
      );
    });

    emitShimmerParticles(
      state,
      originX,
      originY,
      24,
      callbacks,
      16,
      150,
    );
    emitFloatingText(
      state,
      originX,
      originY - 18,
      `✨ ${resolution.label}`,
      resolution.kind === 'transmute'
        ? SHIMMER_CRYSTAL_COLORS
        : SHIMMER_GOLD_COLORS,
      callbacks,
    );
  }

  trimDrops(keptDrops);
  state.drops = keptDrops;
  return transformedDrops;
}

/**
 * Throws up to `count` items from the selected hotbar slot toward a world
 * position. Favourited slots are protected, and the initial pickup delay keeps
 * the thrower from instantly vacuuming the item back up.
 */
export function dropSelectedItem(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  count = 1,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  const slotIndex = player.selectedSlot;
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  if (isSlotFavorited(player, slotIndex)) {
    announce(
      state,
      '★ 已收藏物品无法丢弃或投入微光湖',
      callbacks,
    );
    return false;
  }

  if (!Number.isFinite(count)) {
    return false;
  }
  const requested = Math.floor(count);
  if (requested <= 0) {
    return false;
  }
  if (!Number.isFinite(targetWorldX) || !Number.isFinite(targetWorldY)) {
    return false;
  }

  const actualCount = Math.min(requested, slot.count);
  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;

  let directionX = targetWorldX - centerX;
  let directionY = targetWorldY - centerY;
  const length = Math.hypot(directionX, directionY);
  if (length < 0.001) {
    directionX = player.facing;
    directionY = -0.35;
  } else {
    directionX /= length;
    directionY /= length;
  }
  const directionLength = Math.hypot(directionX, directionY) || 1;
  directionX /= directionLength;
  directionY /= directionLength;

  const throwSpeed = 285;
  const drop = createDrop(
    state,
    centerX + directionX * 12,
    centerY + directionY * 12,
    slot.itemId,
    actualCount,
    directionX * throwSpeed,
    directionY * throwSpeed - 70,
    0.75,
  );
  state.drops.push(drop);
  trimDrops(state.drops);

  slot.count -= actualCount;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }

  return true;
}

/** True when any tile overlapped by the player's AABB is shimmer. */
export function isPlayerInShimmer(state: GameState): boolean {
  const player = state.player;
  const world = state.world;
  if (
    !Number.isFinite(player.x) ||
    !Number.isFinite(player.y) ||
    player.width <= 0 ||
    player.height <= 0
  ) {
    return false;
  }

  const epsilon = 0.001;
  const minTx = Math.floor(player.x / TILE_SIZE);
  const maxTx = Math.floor(
    (player.x + player.width - epsilon) / TILE_SIZE,
  );
  const minTy = Math.floor(player.y / TILE_SIZE);
  const maxTy = Math.floor(
    (player.y + player.height - epsilon) / TILE_SIZE,
  );

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (isTileShimmer(world, tx, ty)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Dreamy Aether buoyancy: caps fall speed at 75 px/s and occasionally sheds
 * iridescent stardust while the player touches shimmer.
 */
export function applyPlayerShimmerEffect(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): boolean {
  if (!isPlayerInShimmer(state)) {
    return false;
  }

  const player = state.player;
  if (player.vy > PLAYER_SHIMMER_MAX_FALL_SPEED) {
    player.vy = PLAYER_SHIMMER_MAX_FALL_SPEED;
  }

  if (Math.random() < dt * 14) {
    emitShimmerParticles(
      state,
      player.x + player.width / 2,
      player.y + player.height * 0.4,
      1,
      callbacks,
      Math.max(4, player.width * 0.5),
      50,
    );
  }

  return true;
}

/**
 * Consumes one of the three permanent shimmer crystals. Re-eating an already
 * absorbed crystal is refused without consuming the item.
 */
export function consumeShimmerCrystal(
  player: PlayerState,
  slotIndex: number,
  callbacks?: CombatCallbacks,
): boolean {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= player.inventory.length
  ) {
    return false;
  }

  const slot = player.inventory[slotIndex];
  if (!slot || slot.count <= 0) {
    return false;
  }

  const crystal = SHIMMER_CRYSTALS[slot.itemId];
  if (!crystal) {
    return false;
  }

  const permaBuffs = player.shimmerPermaBuffs ?? {};
  player.shimmerPermaBuffs = permaBuffs;

  if (permaBuffs[crystal.key] === true) {
    callbacks?.onStatusMessage?.(
      '你已吸收过该微光水晶的永久力量！',
    );
    callbacks?.onFloatingText?.(
      player.x + player.width / 2,
      player.y - 8,
      '✦ 永久力量已满溢',
      '#c084fc',
    );
    return false;
  }

  permaBuffs[crystal.key] = true;
  slot.count -= 1;
  if (slot.count <= 0) {
    player.inventory[slotIndex] = null;
  }

  callbacks?.onFloatingText?.(
    player.x + player.width / 2,
    player.y - 8,
    `✦ 永久增益：${crystal.name}`,
    SHIMMER_CRYSTAL_COLORS,
  );
  callbacks?.onStatusMessage?.(
    `你吸收了${crystal.name}的微光之力！`,
  );
  return true;
}

export function getShimmerRegenBonus(player: PlayerState): number {
  return player.shimmerPermaBuffs?.vitalCrystal === true ? 2.5 : 0;
}

export function getShimmerMaxManaBonus(player: PlayerState): number {
  return player.shimmerPermaBuffs?.arcaneCrystal === true ? 20 : 0;
}

export function getShimmerMiningSpeedMultiplier(player: PlayerState): number {
  return player.shimmerPermaBuffs?.ambrosia === true ? 1.15 : 1;
}

export function getShimmerMoveSpeedMultiplier(player: PlayerState): number {
  return player.shimmerPermaBuffs?.ambrosia === true ? 1.08 : 1;
}

function isPlayerAabbClear(
  world: WorldData,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  const worldWidth = world.width * TILE_SIZE;
  const worldHeight = world.height * TILE_SIZE;
  if (
    x < 0 ||
    y < 0 ||
    x + width > worldWidth ||
    y + height > worldHeight
  ) {
    return false;
  }

  const epsilon = 0.001;
  const minTx = Math.floor(x / TILE_SIZE);
  const maxTx = Math.floor((x + width - epsilon) / TILE_SIZE);
  const minTy = Math.floor(y / TILE_SIZE);
  const maxTy = Math.floor((y + height - epsilon) / TILE_SIZE);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!TILE_DEFS[getTile(world, tx, ty)].solid) {
        continue;
      }
      const tileX = tx * TILE_SIZE;
      const tileY = ty * TILE_SIZE;
      if (
        x < tileX + TILE_SIZE &&
        x + width > tileX &&
        y < tileY + TILE_SIZE &&
        y + height > tileY
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Rod of Harmony teleport: validates the target AABB (with a ±1 tile vertical
 * nudge), then instantly relocates the player with shimmer VFX at both ends.
 */
export function useRodOfHarmony(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  if (!Number.isFinite(targetWorldX) || !Number.isFinite(targetWorldY)) {
    return false;
  }

  const player = state.player;
  const world = state.world;
  const baseX = targetWorldX - player.width / 2;
  const baseY = targetWorldY - player.height;

  let landingX = Number.NaN;
  let landingY = Number.NaN;
  const verticalOffsets = [0, -TILE_SIZE, TILE_SIZE];
  for (const offset of verticalOffsets) {
    const candidateY = baseY + offset;
    if (
      isPlayerAabbClear(world, baseX, candidateY, player.width, player.height)
    ) {
      landingX = baseX;
      landingY = candidateY;
      break;
    }
  }

  if (!Number.isFinite(landingX) || !Number.isFinite(landingY)) {
    announce(
      state,
      '✦ 目标位置无法安全立足，和谐传送失败',
      callbacks,
    );
    return false;
  }

  const startX = player.x + player.width / 2;
  const startY = player.y + player.height / 2;
  emitShimmerParticles(
    state,
    startX,
    startY,
    ROD_HARMONY_PARTICLE_COUNT,
    callbacks,
    14,
    130,
  );

  player.x = landingX;
  player.y = landingY;
  player.vx = 0;
  player.vy = 0;
  player.onGround = false;

  emitShimmerParticles(
    state,
    player.x + player.width / 2,
    player.y + player.height / 2,
    ROD_HARMONY_PARTICLE_COUNT,
    callbacks,
    16,
    150,
  );
  emitFloatingText(
    state,
    player.x + player.width / 2,
    player.y - 10,
    '✦ 和谐瞬移',
    SHIMMER_CRYSTAL_COLORS,
    callbacks,
  );

  return true;
}
