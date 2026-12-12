import { TILE_SIZE } from '../constants';
import {
  TileType,
  type BiomeId,
  type EnemyEntity,
  type GameState,
  type NpcEntity,
  type NpcKind,
  type ProjectileKind,
  type PylonBiome,
  type WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';

function detectNpcBiomeAt(world: WorldData, worldX: number, worldY: number): BiomeId {
  const tx = Math.floor(worldX / TILE_SIZE);
  const ty = Math.floor(worldY / TILE_SIZE);
  if (world.underworldStartY !== undefined && ty >= world.underworldStartY) {
    return 'underworld';
  }
  if (
    (world.westOceanEndX !== undefined && tx <= world.westOceanEndX) ||
    (world.eastOceanStartX !== undefined && tx >= world.eastOceanStartX)
  ) {
    return 'ocean';
  }
  if (
    world.hallowStartX !== undefined &&
    world.hallowEndX !== undefined &&
    tx >= world.hallowStartX &&
    tx <= world.hallowEndX
  ) {
    return 'hallow';
  }
  if (
    world.snowStartX !== undefined &&
    world.snowEndX !== undefined &&
    tx >= world.snowStartX &&
    tx <= world.snowEndX
  ) {
    return 'snow';
  }
  if (
    world.desertStartX !== undefined &&
    world.desertEndX !== undefined &&
    tx >= world.desertStartX &&
    tx <= world.desertEndX
  ) {
    return 'desert';
  }
  if (
    world.jungleStartX !== undefined &&
    world.jungleEndX !== undefined &&
    tx >= world.jungleStartX &&
    tx <= world.jungleEndX
  ) {
    return 'jungle';
  }
  if (
    world.dungeonEntranceX !== undefined &&
    Math.abs(tx - world.dungeonEntranceX) <= 32
  ) {
    return 'dungeon';
  }
  return 'forest';
}

/**
 * v2.26.0 NPC Happiness, Self-Defense AI & Nighttime Chair Routine.
 *
 * Pure game logic (no DOM / Canvas / Audio) so every rule can be deterministically
 * unit-tested and cleanly wired into TownSystem, PylonSystem, and HudOverlay.
 */

export type NpcHappinessRating =
  | 'ecstatic'
  | 'happy'
  | 'neutral'
  | 'unhappy'
  | 'miserable';

export interface NpcHappinessPreference {
  lovedBiome?: BiomeId;
  likedBiome?: BiomeId;
  dislikedBiome?: BiomeId;
  lovedNeighbors: readonly NpcKind[];
  likedNeighbors: readonly NpcKind[];
  dislikedNeighbors: readonly NpcKind[];
}

export interface NpcHappinessReport {
  npcKind: NpcKind;
  biome: BiomeId;
  nearbyNeighbors: NpcKind[];
  priceMultiplier: number; // clamped to 0.75 .. 1.50
  rating: NpcHappinessRating;
  canSellPylon: boolean;
  pylonBiome: PylonBiome | null;
  reasons: string[];
}

export interface NpcDefenseProfile {
  range: number;
  cooldown: number;
  damage: number;
  projectileSpeed: number;
  projectileKind: ProjectileKind;
  color: string;
  healsAllies?: boolean;
  weaponLabel: string;
}

export const HAPPINESS_NEIGHBOR_RADIUS_PX = 25 * TILE_SIZE; // 25 tiles
export const HAPPINESS_PYLON_THRESHOLD = 0.85;
export const NPC_CHAIR_SEARCH_RADIUS_TILES = 10;

export const NPC_HAPPINESS_PREFS: Record<NpcKind, NpcHappinessPreference> = {
  guide: {
    likedBiome: 'forest',
    dislikedBiome: 'ocean',
    lovedNeighbors: [],
    likedNeighbors: ['clothier', 'merchant'],
    dislikedNeighbors: ['steampunker'],
  },
  merchant: {
    likedBiome: 'forest',
    dislikedBiome: 'desert',
    lovedNeighbors: [],
    likedNeighbors: ['nurse', 'guide'],
    dislikedNeighbors: ['angler', 'goblin_tinkerer'],
  },
  nurse: {
    likedBiome: 'hallow',
    dislikedBiome: 'snow',
    lovedNeighbors: ['arms_dealer'],
    likedNeighbors: ['wizard', 'merchant'],
    dislikedNeighbors: ['dryad'],
  },
  demolitionist: {
    likedBiome: 'underground_desert',
    dislikedBiome: 'ocean',
    lovedNeighbors: ['tavernkeep'],
    likedNeighbors: ['mechanic'],
    dislikedNeighbors: ['arms_dealer', 'goblin_tinkerer'],
  },
  dryad: {
    likedBiome: 'jungle',
    dislikedBiome: 'desert',
    lovedNeighbors: [],
    likedNeighbors: ['witch_doctor', 'guide'],
    dislikedNeighbors: ['angler', 'arms_dealer'],
  },
  arms_dealer: {
    likedBiome: 'desert',
    dislikedBiome: 'snow',
    lovedNeighbors: ['nurse'],
    likedNeighbors: ['steampunker'],
    dislikedNeighbors: ['demolitionist', 'dryad'],
  },
  old_man: {
    likedBiome: 'dungeon',
    dislikedBiome: 'hallow',
    lovedNeighbors: [],
    likedNeighbors: ['clothier'],
    dislikedNeighbors: [],
  },
  goblin_tinkerer: {
    likedBiome: 'snow',
    dislikedBiome: 'jungle',
    lovedNeighbors: ['mechanic'],
    likedNeighbors: ['dye_trader'],
    dislikedNeighbors: ['clothier', 'merchant'],
  },
  wizard: {
    likedBiome: 'hallow',
    dislikedBiome: 'ocean',
    lovedNeighbors: ['merchant'],
    likedNeighbors: ['nurse', 'dryad'],
    dislikedNeighbors: ['witch_doctor'],
  },
  mechanic: {
    likedBiome: 'snow',
    dislikedBiome: 'underworld',
    lovedNeighbors: ['goblin_tinkerer'],
    likedNeighbors: ['steampunker'],
    dislikedNeighbors: ['arms_dealer', 'clothier'],
  },
  angler: {
    lovedBiome: 'ocean',
    dislikedBiome: 'desert',
    lovedNeighbors: [],
    likedNeighbors: ['demolitionist'],
    dislikedNeighbors: ['tavernkeep', 'merchant'],
  },
  witch_doctor: {
    lovedBiome: 'jungle',
    dislikedBiome: 'hallow',
    lovedNeighbors: [],
    likedNeighbors: ['dryad', 'guide'],
    dislikedNeighbors: ['nurse', 'wizard'],
  },
  steampunker: {
    likedBiome: 'desert',
    dislikedBiome: 'jungle',
    lovedNeighbors: [],
    likedNeighbors: ['mechanic', 'arms_dealer'],
    dislikedNeighbors: ['dryad', 'wizard'],
  },
  dye_trader: {
    likedBiome: 'desert',
    dislikedBiome: 'forest',
    lovedNeighbors: [],
    likedNeighbors: ['arms_dealer', 'goblin_tinkerer'],
    dislikedNeighbors: ['steampunker'],
  },
  clothier: {
    likedBiome: 'dungeon',
    dislikedBiome: 'hallow',
    lovedNeighbors: [],
    likedNeighbors: ['mechanic', 'guide'],
    dislikedNeighbors: ['nurse'],
  },
  tavernkeep: {
    likedBiome: 'hallow',
    dislikedBiome: 'snow',
    lovedNeighbors: ['demolitionist'],
    likedNeighbors: ['goblin_tinkerer'],
    dislikedNeighbors: ['guide', 'dye_trader'],
  },
};

export const NPC_DEFENSE_PROFILES: Record<NpcKind, NpcDefenseProfile> = {
  guide: {
    range: 240,
    cooldown: 1.4,
    damage: 12,
    projectileSpeed: 380,
    projectileKind: 'arrow',
    color: '#d6c3a5',
    weaponLabel: '木弓',
  },
  merchant: {
    range: 200,
    cooldown: 1.35,
    damage: 14,
    projectileSpeed: 340,
    projectileKind: 'arrow',
    color: '#cbd5e1',
    weaponLabel: '飞刀',
  },
  nurse: {
    range: 220,
    cooldown: 1.6,
    damage: 10,
    projectileSpeed: 320,
    projectileKind: 'gem_bolt',
    color: '#f472b6',
    healsAllies: true,
    weaponLabel: '治疗注射器',
  },
  demolitionist: {
    range: 210,
    cooldown: 2.0,
    damage: 28,
    projectileSpeed: 280,
    projectileKind: 'cursed_fireball',
    color: '#f97316',
    weaponLabel: '手榴弹',
  },
  dryad: {
    range: 240,
    cooldown: 1.8,
    damage: 16,
    projectileSpeed: 300,
    projectileKind: 'spore_orb',
    color: '#4ade80',
    healsAllies: true,
    weaponLabel: '树妖祝福',
  },
  arms_dealer: {
    range: 270,
    cooldown: 1.1,
    damage: 24,
    projectileSpeed: 480,
    projectileKind: 'musket_ball',
    color: '#fbbf24',
    weaponLabel: '迷你鲨',
  },
  old_man: {
    range: 190,
    cooldown: 1.6,
    damage: 18,
    projectileSpeed: 320,
    projectileKind: 'arrow',
    color: '#e5e7eb',
    weaponLabel: '投掷骨头',
  },
  goblin_tinkerer: {
    range: 210,
    cooldown: 1.45,
    damage: 20,
    projectileSpeed: 310,
    projectileKind: 'thorn_ball',
    color: '#94a3b8',
    weaponLabel: '尖球',
  },
  wizard: {
    range: 260,
    cooldown: 1.3,
    damage: 32,
    projectileSpeed: 360,
    projectileKind: 'gem_bolt',
    color: '#60a5fa',
    weaponLabel: '烈焰火球',
  },
  mechanic: {
    range: 220,
    cooldown: 1.25,
    damage: 22,
    projectileSpeed: 370,
    projectileKind: 'arrow',
    color: '#ef4444',
    weaponLabel: '回旋扳手',
  },
  angler: {
    range: 200,
    cooldown: 1.5,
    damage: 15,
    projectileSpeed: 340,
    projectileKind: 'ice_bolt',
    color: '#38bdf8',
    weaponLabel: '寒霜飞鱼',
  },
  witch_doctor: {
    range: 240,
    cooldown: 1.35,
    damage: 24,
    projectileSpeed: 410,
    projectileKind: 'poison_dart',
    color: '#22c55e',
    weaponLabel: '剧毒吹箭',
  },
  steampunker: {
    range: 270,
    cooldown: 1.0,
    damage: 34,
    projectileSpeed: 500,
    projectileKind: 'musket_ball',
    color: '#f59e0b',
    weaponLabel: '发条突击步枪',
  },
  dye_trader: {
    range: 190,
    cooldown: 1.2,
    damage: 22,
    projectileSpeed: 350,
    projectileKind: 'star',
    color: '#a855f7',
    weaponLabel: '异域弯刀',
  },
  clothier: {
    range: 230,
    cooldown: 1.4,
    damage: 26,
    projectileSpeed: 350,
    projectileKind: 'shadowflame_dagger',
    color: '#c084fc',
    weaponLabel: '暗影焰骷髅',
  },
  tavernkeep: {
    range: 215,
    cooldown: 1.35,
    damage: 25,
    projectileSpeed: 320,
    projectileKind: 'gem_bolt',
    color: '#d97706',
    weaponLabel: '麦芽酒投掷',
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function mapBiomeToPylon(biome: BiomeId): PylonBiome | null {
  switch (biome) {
    case 'forest':
    case 'hallow':
      return 'forest';
    case 'snow':
    case 'underground_snow':
      return 'snow';
    case 'desert':
    case 'underground_desert':
      return 'desert';
    case 'jungle':
    case 'underground_jungle':
    case 'jungle_temple':
      return 'jungle';
    default:
      return null;
  }
}

function ratingFromMultiplier(mult: number): NpcHappinessRating {
  if (mult <= 0.8) return 'ecstatic';
  if (mult <= 0.9) return 'happy';
  if (mult <= 1.05) return 'neutral';
  if (mult <= 1.2) return 'unhappy';
  return 'miserable';
}

/**
 * Evaluates a town NPC's Terraria-style happiness:
 * - Loved/liked/disliked biome
 * - Loved/liked/disliked neighbors within 25 tiles
 * - Solitude bonus (<= 2 neighbors) vs crowding penalty (>= 4 neighbors)
 * Returns a clamped price multiplier (0.75..1.50) and whether they will sell a pylon.
 */
export function evaluateNpcHappiness(
  state: GameState,
  npc: NpcEntity,
): NpcHappinessReport {
  const pref = NPC_HAPPINESS_PREFS[npc.kind];
  const biome = detectNpcBiomeAt(
    state.world,
    npc.x + npc.width / 2,
    npc.y + npc.height / 2,
  );

  const npcs = state.npcs ?? [];
  const nearbyNeighbors: NpcKind[] = [];
  const cx = npc.x + npc.width / 2;
  const cy = npc.y + npc.height / 2;
  const radiusSq = HAPPINESS_NEIGHBOR_RADIUS_PX * HAPPINESS_NEIGHBOR_RADIUS_PX;

  for (const other of npcs) {
    if (other.id === npc.id) continue;
    const dx = other.x + other.width / 2 - cx;
    const dy = other.y + other.height / 2 - cy;
    if (dx * dx + dy * dy <= radiusSq) {
      nearbyNeighbors.push(other.kind);
    }
  }

  let mult = 1.0;
  const reasons: string[] = [];

  // 1. Crowding / solitude rule
  if (nearbyNeighbors.length <= 2) {
    mult *= 0.9;
    reasons.push('周围清静不拥挤（优惠）');
  } else if (nearbyNeighbors.length >= 4) {
    const extra = nearbyNeighbors.length - 3;
    mult *= Math.min(1.35, 1 + extra * 0.05);
    reasons.push(`邻居过多略显拥挤（${nearbyNeighbors.length} 位）`);
  }

  // 2. Biome preference
  if (pref.lovedBiome && biome === pref.lovedBiome) {
    mult *= 0.88;
    reasons.push(`非常喜爱当前群系（${biome}）`);
  } else if (pref.likedBiome && biome === pref.likedBiome) {
    mult *= 0.94;
    reasons.push(`喜欢当前群系（${biome}）`);
  } else if (pref.dislikedBiome && biome === pref.dislikedBiome) {
    mult *= 1.06;
    reasons.push(`不喜欢当前群系（${biome}）`);
  }

  // 3. Neighbor preferences
  for (const neighbor of nearbyNeighbors) {
    if (pref.lovedNeighbors.includes(neighbor)) {
      mult *= 0.88;
      reasons.push(`挚爱邻居：${neighbor}`);
    } else if (pref.likedNeighbors.includes(neighbor)) {
      mult *= 0.94;
      reasons.push(`喜欢邻居：${neighbor}`);
    } else if (pref.dislikedNeighbors.includes(neighbor)) {
      mult *= 1.06;
      reasons.push(`讨厌邻居：${neighbor}`);
    }
  }

  const priceMultiplier = Math.round(clamp(mult, 0.75, 1.5) * 100) / 100;
  npc.happinessMultiplier = priceMultiplier;

  const pylonBiome = mapBiomeToPylon(biome);
  const canSellPylon =
    priceMultiplier <= HAPPINESS_PYLON_THRESHOLD &&
    nearbyNeighbors.length >= 1 &&
    pylonBiome !== null;

  return {
    npcKind: npc.kind,
    biome,
    nearbyNeighbors,
    priceMultiplier,
    rating: ratingFromMultiplier(priceMultiplier),
    canSellPylon,
    pylonBiome,
    reasons,
  };
}

/**
 * Computes the happiness-adjusted price for a shop item offered by `npcKind`.
 * Falls back cleanly to `basePrice` if that NPC is not currently in town.
 */
export function getHappyShopPrice(
  state: GameState,
  npcKind: NpcKind,
  basePrice: number,
): number {
  const npc = (state.npcs ?? []).find((n) => n.kind === npcKind);
  if (!npc) return Math.max(1, Math.round(basePrice));
  const report = evaluateNpcHappiness(state, npc);
  return Math.max(1, Math.round(basePrice * report.priceMultiplier));
}

/**
 * Finds the nearest Chair tile within `radiusTiles` of an NPC's home anchor.
 */
export function findNearestChairNearHome(
  world: WorldData,
  homeX: number,
  homeY: number,
  radiusTiles = NPC_CHAIR_SEARCH_RADIUS_TILES,
): { tx: number; ty: number } | null {
  const centerTx = Math.floor(homeX / TILE_SIZE);
  const centerTy = Math.floor(homeY / TILE_SIZE);
  let best: { tx: number; ty: number; distSq: number } | null = null;

  const minTx = Math.max(0, centerTx - radiusTiles);
  const maxTx = Math.min(world.width - 1, centerTx + radiusTiles);
  const minTy = Math.max(0, centerTy - 5);
  const maxTy = Math.min(world.height - 1, centerTy + 5);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) !== TileType.Chair) continue;
      const d = (tx - centerTx) ** 2 + (ty - centerTy) ** 2;
      if (!best || d < best.distSq) {
        best = { tx, ty, distSq: d };
      }
    }
  }
  return best ? { tx: best.tx, ty: best.ty } : null;
}

/**
 * Updates all town NPCs' self-defense attacks against nearby hostile enemies
 * AND their nighttime return-home / sit-in-chair routine.
 */
export function updateAllNpcDefenseAndRoutine(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const npcs = state.npcs ?? [];
  if (npcs.length === 0) return;

  const isNight = state.time.dayTime >= 0.6;

  for (const npc of npcs) {
    const profile = NPC_DEFENSE_PROFILES[npc.kind];
    npc.attackCooldown = Math.max(0, npc.attackCooldown - dt);

    const npcCenterX = npc.x + npc.width / 2;
    const npcCenterY = npc.y + npc.height / 2;

    // 1. Scan nearest hostile enemy within defense range
    let target: EnemyEntity | null = null;
    let bestDistSq = profile.range * profile.range;
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      const ex = enemy.x + enemy.width / 2;
      const ey = enemy.y + enemy.height / 2;
      const dSq = (ex - npcCenterX) ** 2 + (ey - npcCenterY) ** 2;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        target = enemy;
      }
    }

    // Stand up from chair if an enemy gets close or if daytime returns
    if (npc.sitting) {
      const chairStillExists =
        npc.chairTx !== undefined &&
        npc.chairTy !== undefined &&
        getTile(state.world, npc.chairTx, npc.chairTy) === TileType.Chair;
      if (!isNight || !chairStillExists || (target && bestDistSq < 120 * 120)) {
        npc.sitting = false;
        npc.chairTx = undefined;
        npc.chairTy = undefined;
      }
    }

    // 2. Self-defense attack when cooldown ready
    if (target && npc.attackCooldown <= 0) {
      const tx = target.x + target.width / 2;
      const ty = target.y + target.height / 2;
      const dx = tx - npcCenterX;
      const dy = ty - npcCenterY;
      const dist = Math.hypot(dx, dy) || 1;
      npc.facing = dx >= 0 ? 1 : -1;

      state.projectiles.push({
        id: state.nextEntityId,
        x: npcCenterX,
        y: npcCenterY - 2,
        vx: (dx / dist) * profile.projectileSpeed,
        vy: (dy / dist) * profile.projectileSpeed,
        damage: profile.damage,
        fromPlayer: true,
        life: 1.5,
        kind: profile.projectileKind,
        color: profile.color,
      });
      state.nextEntityId += 1;
      npc.attackCooldown = profile.cooldown;
      callbacks?.onSpawnParticle?.(npcCenterX, npcCenterY - 2, profile.color, 4);

      // Nurse & Dryad also lightly heal nearby wounded player during defense
      if (profile.healsAllies && !state.player.dead) {
        const pDx = state.player.x + state.player.width / 2 - npcCenterX;
        const pDy = state.player.y + state.player.height / 2 - npcCenterY;
        if (
          pDx * pDx + pDy * pDy <= profile.range * profile.range &&
          state.player.hp < state.player.maxHp &&
          (state.player.moonBiteTimer ?? 0) <= 0
        ) {
          const heal = npc.kind === 'nurse' ? 12 : 5;
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
          callbacks?.onFloatingText?.(
            state.player.x + state.player.width / 2,
            state.player.y - 8,
            `+${heal}`,
            '#4ade80',
          );
        }
      }
      continue;
    }

    // 3. Nighttime return-home & sit-on-chair routine
    if (isNight && !target) {
      const chair = findNearestChairNearHome(state.world, npc.homeX, npc.homeY);
      if (chair) {
        const chairX = chair.tx * TILE_SIZE + (TILE_SIZE - npc.width) / 2;
        const chairY = (chair.ty + 1) * TILE_SIZE - npc.height;
        const distToChair = Math.abs(npc.x - chairX);
        if (distToChair <= 10 && Math.abs(npc.y - chairY) <= TILE_SIZE * 2) {
          npc.x = chairX;
          npc.y = chairY;
          npc.vx = 0;
          npc.sitting = true;
          npc.chairTx = chair.tx;
          npc.chairTy = chair.ty;
        } else {
          npc.sitting = false;
          npc.facing = chairX >= npc.x ? 1 : -1;
          npc.vx = npc.facing * 42;
        }
      } else {
        // Walk back to homeX at night even without a chair
        const distHome = npc.homeX - npc.x;
        if (Math.abs(distHome) > 12) {
          npc.facing = distHome >= 0 ? 1 : -1;
          npc.vx = npc.facing * 40;
        } else {
          npc.vx = 0;
        }
      }
    }
  }
}
