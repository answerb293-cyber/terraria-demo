import { ITEMS, TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  FoodBuffTier,
  GameState,
  ItemId,
  PlayerState,
  SentryEntity,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';
import { removeItem } from './InventorySystem';

/**
 * v2.27.0 Four-Class Depth (Summoner Whips, Sentries, Right-Click Focus),
 * Iconic Signature Weapons (Last Prism, Daedalus Stormbow, Yoyo Bag),
 * 3-Tier Food Fullness Buffs & Utility/Combat Potions.
 */

export interface WhipSpec {
  itemId: ItemId;
  damage: number;
  range: number;
  tagBonusDamage: number;
  tagCritBonus: number;
  tagDuration: number;
  color: string;
}

export const WHIP_SPECS: Partial<Record<ItemId, WhipSpec>> = {
  leather_whip: {
    itemId: 'leather_whip',
    damage: 14,
    range: 112,
    tagBonusDamage: 4,
    tagCritBonus: 0,
    tagDuration: 4.0,
    color: '#d97706',
  },
  snapthorn: {
    itemId: 'snapthorn',
    damage: 24,
    range: 136,
    tagBonusDamage: 8,
    tagCritBonus: 0.04,
    tagDuration: 4.5,
    color: '#22c55e',
  },
  kaleidoscope: {
    itemId: 'kaleidoscope',
    damage: 165,
    range: 185,
    tagBonusDamage: 22,
    tagCritBonus: 0.1,
    tagDuration: 5.0,
    color: '#ec4899',
  },
};

export interface FoodTierStats {
  tier: FoodBuffTier;
  label: string;
  defenseBonus: number;
  critBonus: number;
  damageMultiplier: number;
  speedBonus: number;
  duration: number;
}

export const FOOD_TIER_STATS: Record<FoodBuffTier, FoodTierStats> = {
  0: {
    tier: 0,
    label: '无',
    defenseBonus: 0,
    critBonus: 0,
    damageMultiplier: 1,
    speedBonus: 0,
    duration: 0,
  },
  1: {
    tier: 1,
    label: '吃得好',
    defenseBonus: 2,
    critBonus: 0.02,
    damageMultiplier: 1.05,
    speedBonus: 0.2,
    duration: 300,
  },
  2: {
    tier: 2,
    label: '很满意',
    defenseBonus: 3,
    critBonus: 0.03,
    damageMultiplier: 1.075,
    speedBonus: 0.3,
    duration: 480,
  },
  3: {
    tier: 3,
    label: '酒足饭饱',
    defenseBonus: 4,
    critBonus: 0.04,
    damageMultiplier: 1.1,
    speedBonus: 0.4,
    duration: 600,
  },
};

export const MAX_SENTRIES = 2;
export const SENTRY_DURATION_SEC = 120;
export const SENTRY_RANGE_PX = 340;
export const LAST_PRISM_FOCUS_TIME = 1.5;

/* ============================================================================
 * 1. Summoner Whips, Sentries & Right-Click Minion Focus Target
 * ========================================================================== */

export function isWhipWeapon(itemId: ItemId | null | undefined): boolean {
  return itemId != null && WHIP_SPECS[itemId] !== undefined;
}

/**
 * Swings a summoner whip toward `(targetX, targetY)`, damaging enemies in the
 * whip arc, applying the whip tag bonus, and focusing minions onto the hit enemy.
 */
export function swingWhip(
  state: GameState,
  itemId: ItemId,
  targetX: number,
  targetY: number,
  callbacks?: CombatCallbacks,
): { hitCount: number; taggedEnemyId: number | null } {
  const spec = WHIP_SPECS[itemId];
  if (!spec) return { hitCount: 0, taggedEnemyId: null };

  const player = state.player;
  const px = player.x + player.width / 2;
  const py = player.y + player.height / 2;
  const dx = targetX - px;
  const dy = targetY - py;
  const aimAngle = Math.atan2(dy, dx);
  player.facing = dx >= 0 ? 1 : -1;

  let hitCount = 0;
  let taggedEnemyId: number | null = null;
  const dmgMult = getWrathAndFoodDamageMultiplier(player);

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;
    const ex = enemy.x + enemy.width / 2;
    const ey = enemy.y + enemy.height / 2;
    const dist = Math.hypot(ex - px, ey - py);
    if (dist > spec.range) continue;

    // Check forward cone (~75 degrees either side of aim)
    const angle = Math.atan2(ey - py, ex - px);
    let diff = Math.abs(angle - aimAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > Math.PI * 0.45 && dist > 28) continue;

    const dmg = Math.max(1, Math.round(spec.damage * dmgMult));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.095;
    enemy.whipTagTimer = spec.tagDuration;
    enemy.whipTagBonusDamage = spec.tagBonusDamage;
    enemy.whipTagCritBonus = spec.tagCritBonus;
    taggedEnemyId = enemy.id;
    hitCount += 1;

    callbacks?.onFloatingText?.(ex, ey - 10, `${dmg}`, spec.color);
    callbacks?.onSpawnParticle?.(ex, ey, spec.color, 6);
  }

  if (taggedEnemyId !== null) {
    state.minionFocusTargetId = taggedEnemyId;
  }

  return { hitCount, taggedEnemyId };
}

/** Returns bonus minion damage & crit rate when hitting a whip-tagged enemy. */
export function getMinionWhipTagBonus(enemy: EnemyEntity): {
  bonusDamage: number;
  critBonus: number;
} {
  if ((enemy.whipTagTimer ?? 0) <= 0) {
    return { bonusDamage: 0, critBonus: 0 };
  }
  return {
    bonusDamage: enemy.whipTagBonusDamage ?? 0,
    critBonus: enemy.whipTagCritBonus ?? 0,
  };
}

/** Right-click targeting: locks minions & sentries onto the enemy nearest `(worldX, worldY)`. */
export function setMinionFocusTargetAt(
  state: GameState,
  worldX: number,
  worldY: number,
  maxDistPx = 64,
): EnemyEntity | null {
  let best: EnemyEntity | null = null;
  let bestDistSq = maxDistPx * maxDistPx;
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;
    const ex = enemy.x + enemy.width / 2;
    const ey = enemy.y + enemy.height / 2;
    const dSq = (ex - worldX) ** 2 + (ey - worldY) ** 2;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = enemy;
    }
  }
  if (best) {
    state.minionFocusTargetId = best.id;
    state.statusMessage = `🎯 召唤物已锁定集火目标！`;
    state.statusMessageTimer = 1.6;
  }
  return best;
}

/** Returns the living focused enemy if set, otherwise null. */
export function getMinionFocusTarget(state: GameState): EnemyEntity | null {
  const id = state.minionFocusTargetId;
  if (id == null) return null;
  const found = state.enemies.find((e) => e.id === id && e.hp > 0) ?? null;
  if (!found) {
    state.minionFocusTargetId = null;
  }
  return found;
}

/** Deploys a Ballista or Frost Hydra sentry turret at `(worldX, worldY)`. */
export function deploySentry(
  state: GameState,
  itemId: 'ballista_rod' | 'frost_hydra_staff',
  worldX: number,
  worldY: number,
  callbacks?: CombatCallbacks,
): SentryEntity | null {
  const def = ITEMS[itemId];
  const manaCost = def.manaCost ?? 14;
  if ((state.player.mana ?? 0) < manaCost) {
    return null;
  }
  state.player.mana = Math.max(0, (state.player.mana ?? 0) - manaCost);

  if (!state.sentries) {
    state.sentries = [];
  }
  const sentry: SentryEntity = {
    id: state.nextEntityId,
    kind: itemId === 'frost_hydra_staff' ? 'frost_hydra' : 'ballista',
    x: worldX,
    y: worldY,
    damage: def.damage ?? 38,
    attackCooldown: 0,
    life: SENTRY_DURATION_SEC,
    maxLife: SENTRY_DURATION_SEC,
    facing: state.player.facing,
  };
  state.nextEntityId += 1;
  state.sentries.push(sentry);
  while (state.sentries.length > MAX_SENTRIES) {
    state.sentries.shift();
  }
  callbacks?.onSpawnParticle?.(
    worldX,
    worldY,
    sentry.kind === 'frost_hydra' ? '#38bdf8' : '#f59e0b',
    10,
  );
  return sentry;
}

/** Updates all active sentries, firing at the focus target or nearest enemy. */
export function updateSentries(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const sentries = state.sentries;
  if (!sentries || sentries.length === 0) return;

  const focus = getMinionFocusTarget(state);

  for (let i = sentries.length - 1; i >= 0; i -= 1) {
    const s = sentries[i];
    s.life -= dt;
    if (s.life <= 0) {
      sentries.splice(i, 1);
      continue;
    }
    s.attackCooldown = Math.max(0, s.attackCooldown - dt);
    if (s.attackCooldown > 0) continue;

    let target: EnemyEntity | null = null;
    if (
      focus &&
      Math.hypot(focus.x - s.x, focus.y - s.y) <= SENTRY_RANGE_PX
    ) {
      target = focus;
    } else {
      let bestDistSq = SENTRY_RANGE_PX * SENTRY_RANGE_PX;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dSq = (e.x - s.x) ** 2 + (e.y - s.y) ** 2;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          target = e;
        }
      }
    }

    if (!target) continue;
    const dx = target.x + target.width / 2 - s.x;
    const dy = target.y + target.height / 2 - s.y;
    const dist = Math.hypot(dx, dy) || 1;
    s.facing = dx >= 0 ? 1 : -1;

    const whipBonus = getMinionWhipTagBonus(target);
    const speed = s.kind === 'frost_hydra' ? 460 : 420;
    state.projectiles.push({
      id: state.nextEntityId,
      x: s.x,
      y: s.y - 6,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      damage: s.damage + whipBonus.bonusDamage,
      fromPlayer: true,
      life: 1.6,
      kind: s.kind === 'frost_hydra' ? 'ice_bolt' : 'jester_arrow',
      color: s.kind === 'frost_hydra' ? '#38bdf8' : '#f59e0b',
      pierceLeft: s.kind === 'ballista' ? 3 : 0,
    });
    state.nextEntityId += 1;
    s.attackCooldown = s.kind === 'frost_hydra' ? 0.65 : 0.95;
    callbacks?.onSpawnParticle?.(
      s.x,
      s.y - 6,
      s.kind === 'frost_hydra' ? '#bae6fd' : '#fde68a',
      5,
    );
  }
}

/* ============================================================================
 * 2. Iconic Signature Weapons (Last Prism, Daedalus Stormbow, Yoyo Bag)
 * ========================================================================== */

/**
 * Channels the Last Prism: drains mana over `dt`, builds `lastPrismCharge` up to
 * 1.5s, and emits refracting rainbow beams that converge into a focused beam!
 */
export function fireLastPrismStep(
  state: GameState,
  targetX: number,
  targetY: number,
  dt: number,
  callbacks?: CombatCallbacks,
): { fired: boolean; converged: boolean; beamCount: number } {
  const player = state.player;
  const manaDrain = 18 * Math.max(0.05, dt);
  if ((player.mana ?? 0) < manaDrain) {
    player.lastPrismCharge = 0;
    return { fired: false, converged: false, beamCount: 0 };
  }
  player.mana = Math.max(0, (player.mana ?? 0) - manaDrain);
  const charge = Math.min(
    LAST_PRISM_FOCUS_TIME,
    (player.lastPrismCharge ?? 0) + dt,
  );
  player.lastPrismCharge = charge;

  const progress = charge / LAST_PRISM_FOCUS_TIME;
  const converged = progress >= 0.98;
  const px = player.x + player.width / 2;
  const py = player.y + player.height / 2;
  const baseAngle = Math.atan2(targetY - py, targetX - px);
  const dmgMult = getWrathAndFoodDamageMultiplier(player);
  const baseDmg = ITEMS.last_prism.damage ?? 140;

  if (converged) {
    state.projectiles.push({
      id: state.nextEntityId,
      x: px,
      y: py,
      vx: Math.cos(baseAngle) * 760,
      vy: Math.sin(baseAngle) * 760,
      damage: Math.round(baseDmg * 1.8 * dmgMult),
      fromPlayer: true,
      life: 0.9,
      kind: 'prismatic_bolt',
      color: '#ffffff',
      pierceLeft: 8,
    });
    state.nextEntityId += 1;
    callbacks?.onSpawnParticle?.(px, py, '#f472b6', 6);
    return { fired: true, converged: true, beamCount: 1 };
  }

  const colors = ['#ef4444', '#f59e0b', '#facc15', '#22c55e', '#38bdf8', '#a855f7'];
  const spread = (1 - progress) * 0.42;
  for (let i = 0; i < 6; i += 1) {
    const offset = ((i - 2.5) / 2.5) * spread;
    const angle = baseAngle + offset;
    state.projectiles.push({
      id: state.nextEntityId,
      x: px,
      y: py,
      vx: Math.cos(angle) * 620,
      vy: Math.sin(angle) * 620,
      damage: Math.round(baseDmg * 0.45 * dmgMult),
      fromPlayer: true,
      life: 0.75,
      kind: 'prismatic_bolt',
      color: colors[i],
      pierceLeft: 2,
    });
    state.nextEntityId += 1;
  }
  return { fired: true, converged: false, beamCount: 6 };
}

/**
 * Fires the Daedalus Stormbow: rains 4 arrows from high above the cursor area.
 */
export function fireDaedalusStormbow(
  state: GameState,
  targetX: number,
  targetY: number,
  callbacks?: CombatCallbacks,
): number {
  const player = state.player;
  const dmgMult = getWrathAndFoodDamageMultiplier(player);
  const baseDmg = Math.round((ITEMS.daedalus_stormbow.damage ?? 46) * dmgMult);
  const skyY = targetY - 340;
  const offsets = [-36, -12, 12, 36];

  for (let i = 0; i < offsets.length; i += 1) {
    const startX = targetX + offsets[i];
    const vx = -offsets[i] * 0.45;
    const vy = 560 + i * 18;
    state.projectiles.push({
      id: state.nextEntityId,
      x: startX,
      y: skyY,
      vx,
      vy,
      damage: baseDmg,
      fromPlayer: true,
      life: 1.5,
      kind: 'jester_arrow',
      color: '#e879f9',
      pierceLeft: 1,
    });
    state.nextEntityId += 1;
  }
  callbacks?.onSpawnParticle?.(targetX, skyY + 20, '#f5d0fe', 8);
  return offsets.length;
}

export function hasYoyoBag(player: PlayerState): boolean {
  return player.accessories?.includes('yoyo_bag') === true;
}

export function getYoyoBagReachMultiplier(player: PlayerState): number {
  return hasYoyoBag(player) ? 1.35 : 1.0;
}

/** Spawns a homing Yoyo Bag counterweight projectile when hitting with a yoyo. */
export function spawnYoyoBagCounterweight(
  state: GameState,
  originX: number,
  originY: number,
  damage: number,
  callbacks?: CombatCallbacks,
): boolean {
  if (!hasYoyoBag(state.player)) return false;
  state.projectiles.push({
    id: state.nextEntityId,
    x: originX,
    y: originY,
    vx: state.player.facing * 220,
    vy: -140,
    damage: Math.max(1, Math.round(damage * 0.85)),
    fromPlayer: true,
    life: 1.2,
    homing: true,
    kind: 'star',
    color: '#fde047',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(originX, originY, '#fde047', 6);
  return true;
}

/* ============================================================================
 * 3. 3-Tier Food Fullness & Utility/Combat Potions
 * ========================================================================== */

function ensureBuffs(player: PlayerState) {
  if (!player.buffs) {
    player.buffs = {
      ironskinTimer: 0,
      swiftnessTimer: 0,
      regenTimer: 0,
      campfireActive: false,
    };
  }
  return player.buffs;
}

export function getFoodTierStats(player: PlayerState): FoodTierStats {
  const tier =
    (player.buffs?.foodTimer ?? 0) > 0 ? (player.buffs?.foodTier ?? 0) : 0;
  return FOOD_TIER_STATS[tier];
}

export function getFoodDefenseBonus(player: PlayerState): number {
  return getFoodTierStats(player).defenseBonus;
}

export function getWrathAndFoodDamageMultiplier(player: PlayerState): number {
  const food = getFoodTierStats(player).damageMultiplier;
  const wrath = (player.buffs?.wrathTimer ?? 0) > 0 ? 1.1 : 1.0;
  return food * wrath;
}

export function getEnduranceDamageTakenMultiplier(player: PlayerState): number {
  return (player.buffs?.enduranceTimer ?? 0) > 0 ? 0.9 : 1.0;
}

export function getEffectiveMaxHp(player: PlayerState): number {
  return (player.buffs?.lifeforceTimer ?? 0) > 0
    ? Math.round(player.maxHp * 1.2)
    : player.maxHp;
}

/** Toggles upside-down gravity while Gravity Potion buff is active. */
export function togglePlayerGravity(player: PlayerState): boolean {
  if ((player.buffs?.gravityTimer ?? 0) <= 0) {
    player.gravityInverted = false;
    return false;
  }
  player.gravityInverted = !player.gravityInverted;
  return player.gravityInverted;
}

/**
 * Consumes a 3-tier food item or one of the v2.27.0 utility/combat potions.
 */
export function consumeFoodOrUtilityPotion(
  state: GameState,
  itemId: ItemId,
  callbacks?: CombatCallbacks,
  rng: () => number = Math.random,
): { consumed: boolean; message: string } {
  const player = state.player;
  const buffs = ensureBuffs(player);

  const foodMap: Partial<Record<ItemId, FoodBuffTier>> = {
    cooked_fish: 1,
    pho: 2,
    golden_delight: 3,
  };
  const foodTier = foodMap[itemId];
  if (foodTier !== undefined) {
    if (!removeItem(player, itemId, 1)) {
      return { consumed: false, message: '物品数量不足' };
    }
    const stats = FOOD_TIER_STATS[foodTier];
    buffs.foodTier = foodTier;
    buffs.foodTimer = stats.duration;
    const msg = `🍽 获得饱食度 Buff【${stats.label}】（防御+${stats.defenseBonus} / 全伤+${Math.round((stats.damageMultiplier - 1) * 100)}%）`;
    state.statusMessage = msg;
    state.statusMessageTimer = 2.6;
    callbacks?.onStatusMessage?.(msg);
    return { consumed: true, message: msg };
  }

  if (itemId === 'recall_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    player.x = player.spawnX;
    player.y = player.spawnY;
    player.vx = 0;
    player.vy = 0;
    const msg = '🌀 饮用回忆药水，瞬间返回重生点！';
    state.statusMessage = msg;
    state.statusMessageTimer = 2.4;
    callbacks?.onSpawnParticle?.(player.x, player.y, '#38bdf8', 14);
    return { consumed: true, message: msg };
  }

  if (itemId === 'teleportation_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    const margin = 12;
    const span = Math.max(1, state.world.width - margin * 2);
    const destTx = margin + Math.floor(rng() * span);
    const surfaceTy = state.world.surfaceHeights[destTx] ?? 220;
    player.x = destTx * TILE_SIZE;
    player.y = Math.max(4, surfaceTy - 3) * TILE_SIZE;
    player.vx = 0;
    player.vy = 0;
    const msg = `✨ 饮用传送药水，随机跃迁至 (${destTx}, ${surfaceTy})！`;
    state.statusMessage = msg;
    state.statusMessageTimer = 2.6;
    callbacks?.onSpawnParticle?.(player.x, player.y, '#a855f7', 16);
    return { consumed: true, message: msg };
  }

  if (itemId === 'gravity_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    buffs.gravityTimer = 180;
    const msg = '🌌 饮用重力药水！可反转天地重力探索浮空岛！';
    state.statusMessage = msg;
    state.statusMessageTimer = 2.6;
    return { consumed: true, message: msg };
  }

  if (itemId === 'endurance_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    buffs.enduranceTimer = 180;
    const msg = '🛡 饮用耐力药水：180 秒内所受伤害 -10%！';
    state.statusMessage = msg;
    state.statusMessageTimer = 2.4;
    return { consumed: true, message: msg };
  }

  if (itemId === 'wrath_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    buffs.wrathTimer = 180;
    const msg = '🔥 饮用怒气药水：180 秒内全伤害 +10%！';
    state.statusMessage = msg;
    state.statusMessageTimer = 2.4;
    return { consumed: true, message: msg };
  }

  if (itemId === 'lifeforce_potion') {
    if (!removeItem(player, itemId, 1)) return { consumed: false, message: '物品数量不足' };
    buffs.lifeforceTimer = 180;
    const msg = '💖 饮用生命力药水：最大生命值临时 +20%！';
    state.statusMessage = msg;
    state.statusMessageTimer = 2.4;
    return { consumed: true, message: msg };
  }

  return { consumed: false, message: '非食物或功能药水' };
}

/** Ticks down whip tags on enemies and v2.27.0 food/potion timers on player. */
export function updateClassBuffTimers(state: GameState, dt: number): void {
  if (dt <= 0) return;
  for (const enemy of state.enemies) {
    if ((enemy.whipTagTimer ?? 0) > 0) {
      enemy.whipTagTimer = Math.max(0, (enemy.whipTagTimer ?? 0) - dt);
    }
  }
  const buffs = state.player.buffs;
  if (!buffs) return;
  if ((buffs.foodTimer ?? 0) > 0) {
    buffs.foodTimer = Math.max(0, (buffs.foodTimer ?? 0) - dt);
    if (buffs.foodTimer <= 0) buffs.foodTier = 0;
  }
  if ((buffs.gravityTimer ?? 0) > 0) {
    buffs.gravityTimer = Math.max(0, (buffs.gravityTimer ?? 0) - dt);
    if (buffs.gravityTimer <= 0) state.player.gravityInverted = false;
  }
  if ((buffs.enduranceTimer ?? 0) > 0) {
    buffs.enduranceTimer = Math.max(0, (buffs.enduranceTimer ?? 0) - dt);
  }
  if ((buffs.wrathTimer ?? 0) > 0) {
    buffs.wrathTimer = Math.max(0, (buffs.wrathTimer ?? 0) - dt);
  }
  if ((buffs.lifeforceTimer ?? 0) > 0) {
    buffs.lifeforceTimer = Math.max(0, (buffs.lifeforceTimer ?? 0) - dt);
  }
}
