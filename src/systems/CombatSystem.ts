import {
  GRAVITY,
  ITEMS,
  MAX_FALL_SPEED,
  PLAYER_BASE_MAX_MANA,
  TILE_DEFS,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../constants';
import { moveWithCollision } from '../physics/Collision';
import { TileType } from '../types';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  ItemId,
  PlayerState,
  ProjectileEntity,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import { damageBoss } from './BossSystem';
import {
  damageKingSlime,
  onSlimeKilledDuringRain,
} from './KingSlimeSystem';
import { getPlayerDefense, hasAccessory } from './InventorySystem';
import {
  getBannerDamageDealtMultiplier,
  recordEnemyKillForBanner,
} from './BuildingDepthSystem';
import { spawnEnemyGore } from '../render/VisualPolishAndGoreSystem';
import { onInvasionEnemyKilled } from './InvasionSystem';
import { damagePillar, onCelestialEnemyKilled } from './LunarPillarsSystem';
import { damageWallBoss } from './WallBossSystem';
import { damageWormSegment } from './WormBossSystem';
import { damageSkeletronPart } from './SkeletronSystem';
import { damageTwinEye } from './TwinsBossSystem';
import { damageDestroyer, damageDestroyerProbe } from './DestroyerSystem';
import { damageSkeletronPrimePart } from './SkeletronPrimeSystem';
import { damageMoonLordPart } from './MoonLordSystem';
import { damageQueenBee } from './QueenBeeSystem';
import { damagePlantera, damagePlanteraTentacle } from './PlanteraSystem';
import { damageBrainOfCthulhu } from './CrimsonAndBrainSystem';
import {
  damageExtraBossesAtCircle,
  findNearestActiveExtraBoss,
} from './ExtraBossesSystem';
import {
  getMaxWingFlightTime,
  hasAnyWings,
  spawnZenithVolley,
} from '../render/ZenithVfx';
import { getBiomeAtTile } from '../render/parallax';
import {
  SLASH_PALETTES,
  createSlashArcEffect,
  isAimedWeaponItem,
  resolveWeaponSlashElement,
} from '../render/WeaponCombatVfx';
import { getEffectiveWeaponStats } from './ReforgeSystem';
import {
  computePlayerClassStats,
  consumeBestAmmo,
  hasKnockbackImmunity,
} from './LoadoutAndClassSystem';
import { isInSkyLayer } from './SkyIslandSystem';
import {
  breakCavePot,
  dropCavernEnemyLoot,
  fireGemStaff,
  isCavernEnemyKind,
  trySpawnCavernEnemy,
  updateCavernEnemyAI,
} from './UndergroundSystem';
import {
  BIOME_MOB_STATS,
  dropBiomeMobLoot,
  isBiomeMobKind,
  pickBiomeMobForLocation,
  type BiomeMobKind,
  updateBiomeMobAI,
} from './BiomeMobsSystem';

export const MAX_WING_FLIGHT_TIME = 1.8;

/**
 * Pure step for Angel Wings / Solar Wings flight & slow-fall gliding so both
 * GameEngine and unit tests share identical flight semantics.
 * Returns true when active upward thrust is applied (for wing sparkle VFX).
 */
export function applyWingFlightStep(
  player: GameState['player'],
  jumpHeld: boolean,
  dt: number,
): boolean {
  const maxFlight = getMaxWingFlightTime(player) || MAX_WING_FLIGHT_TIME;
  if (player.onGround) {
    player.wingFlightTime = maxFlight;
    player.isGliding = false;
    return false;
  }

  if (!hasAnyWings(player) || !jumpHeld) {
    player.isGliding = false;
    return false;
  }

  const remaining = player.wingFlightTime ?? maxFlight;
  const soaring = hasAccessory(player, 'soaring_insignia');
  if (remaining > 0 || soaring) {
    // Soaring Insignia grants unlimited wing time and 20% stronger lift.
    if (!soaring) {
      player.wingFlightTime = Math.max(0, remaining - dt);
    }
    const baseThrust = hasAccessory(player, 'solar_wings') ? -290 : -245;
    const targetVy = baseThrust * (soaring ? 1.2 : 1);
    player.vy += (targetVy - player.vy) * Math.min(1, dt * 11);
    player.isGliding = true;
    return true;
  }

  // Flight bar depleted: hold Space to glide gently with zero fall damage.
  if (player.vy > 95) {
    player.vy = 95;
  }
  player.isGliding = true;
  return false;
}

export interface CombatCallbacks {
  onHit?: () => void;
  onHurt?: () => void;
  onSwing?: () => void;
  onBow?: () => void;
  onBossRoar?: () => void;
  onVictory?: () => void;
  onScreenShake?: (duration: number, intensity: number) => void;
  onSpawnParticle?: (x: number, y: number, color: string, count: number) => void;
  onFloatingText?: (
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit?: boolean,
  ) => void;
  onStatusMessage?: (msg: string) => void;
  onDropItem?: (x: number, y: number, itemId: ItemId, count: number) => void;
}

const MAX_ENEMIES_DAY = 3;
const MAX_ENEMIES_NIGHT = 5;
const DESPAWN_DISTANCE = 1500;
const SPAWN_MIN_TILES = 42;
const SPAWN_MAX_EXTRA_TILES = 18;
const SPAWN_INTERVAL_MIN = 7.5;
const SPAWN_INTERVAL_MAX = 13.0;
const EYE_MINION_SPEED = 95;
const EATER_SPEED = 105;
const HORNET_SPEED = 118;
const HORNET_FIRE_INTERVAL = 2.2;
const HARPY_SPEED = 140;
const HARPY_FIRE_INTERVAL = 2.1;
const HARPY_FEATHER_SPEED = 280;
const ICE_SLIME_HOP_SPEED = 115;
const ICE_SLIME_HOP_VY = -275;
const ANTLION_PROWL_SPEED = 120;
const ANTLION_LEAP_VY = -290;
const PROJECTILE_SPEED = 440;
const PROJECTILE_LIFE = 3.0;
const HOMING_RANGE = 360;
const HOMING_TURN_RATE = 6.5;

interface EnemyStats {
  hp: number;
  damage: number;
  width: number;
  height: number;
}

/** ProjectileEntity has no pierce field; gem bolts carry one at runtime. */
interface PiercingProjectile extends ProjectileEntity {
  pierce?: number;
}

/** Bouncing bolts (cursed fireball, crystal shards) carry runtime arc data. */
interface BouncingFireballProjectile extends ProjectileEntity {
  pierce?: number;
  gravity?: number;
  bounces?: number;
}

/** Prismatic bolts only begin tracking once their 0.35s unfold animation ends. */
interface AgingProjectile extends ProjectileEntity {
  age?: number;
}

/** Projects a v1.9.0 biome mob definition onto the combat stat shape. */
function biomeEnemyStats(kind: BiomeMobKind): EnemyStats {
  const def = BIOME_MOB_STATS[kind];
  return {
    hp: def.hp,
    damage: def.damage,
    width: def.width,
    height: def.height,
  };
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  slime: { hp: 28, damage: 8, width: 16, height: 12 },
  zombie: { hp: 48, damage: 14, width: 14, height: 26 },
  eye_minion: { hp: 30, damage: 12, width: 14, height: 14 },
  eater: { hp: 42, damage: 15, width: 20, height: 18 },
  ice_slime: { hp: 46, damage: 14, width: 16, height: 12 },
  antlion: { hp: 56, damage: 17, width: 18, height: 16 },
  hornet: { hp: 62, damage: 19, width: 18, height: 16 },
  blood_zombie: { hp: 72, damage: 18, width: 14, height: 26 },
  goblin_warrior: { hp: 85, damage: 20, width: 14, height: 26 },
  goblin_sorcerer: { hp: 68, damage: 18, width: 14, height: 26 },
  martian_saucer: { hp: 180, damage: 28, width: 34, height: 20 },
  harpy: { hp: 65, damage: 22, width: 22, height: 20 },
  solar_corite: { hp: 130, damage: 34, width: 22, height: 18 },
  vortex_hornet: { hp: 115, damage: 30, width: 22, height: 18 },
  nebula_floater: { hp: 120, damage: 32, width: 22, height: 22 },
  stardust_cell: { hp: 110, damage: 28, width: 20, height: 20 },
  // v1.8.0 Cavern enemies (AI and loot live in UndergroundSystem).
  cave_bat: { hp: 28, damage: 11, width: 16, height: 12 },
  skeleton: { hp: 62, damage: 16, width: 14, height: 28 },
  undead_miner: { hp: 78, damage: 19, width: 14, height: 28 },
  // v1.9.0 biome-native mobs (AI and loot live in BiomeMobsSystem).
  ice_bat: biomeEnemyStats('ice_bat'),
  snow_flinx: biomeEnemyStats('snow_flinx'),
  vulture: biomeEnemyStats('vulture'),
  jungle_slime: biomeEnemyStats('jungle_slime'),
  man_eater: biomeEnemyStats('man_eater'),
  devourer: biomeEnemyStats('devourer'),
  spore_zombie: biomeEnemyStats('spore_zombie'),
  hellbat: biomeEnemyStats('hellbat'),
  fire_imp: biomeEnemyStats('fire_imp'),
  angry_bones: biomeEnemyStats('angry_bones'),
  // v2.9.0 underground biome mobs (AI and loot live in BiomeMobsSystem).
  antlion_charger: biomeEnemyStats('antlion_charger'),
  dune_splicer: biomeEnemyStats('dune_splicer'),
  ice_elemental: biomeEnemyStats('ice_elemental'),
  jungle_bat: biomeEnemyStats('jungle_bat'),
  spiked_jungle_slime: biomeEnemyStats('spiked_jungle_slime'),
  corruptor: biomeEnemyStats('corruptor'),
  clinger: biomeEnemyStats('clinger'),
  // v2.10.0 expanded biome mob roster (AI and loot live in BiomeMobsSystem).
  antlion_swarmer: biomeEnemyStats('antlion_swarmer'),
  tomb_crawler: biomeEnemyStats('tomb_crawler'),
  desert_spirit: biomeEnemyStats('desert_spirit'),
  spiked_ice_slime: biomeEnemyStats('spiked_ice_slime'),
  undead_viking: biomeEnemyStats('undead_viking'),
  ice_tortoise: biomeEnemyStats('ice_tortoise'),
  snatcher: biomeEnemyStats('snatcher'),
  moss_hornet: biomeEnemyStats('moss_hornet'),
  giant_tortoise: biomeEnemyStats('giant_tortoise'),
  world_feeder: biomeEnemyStats('world_feeder'),
  cursed_hammer: biomeEnemyStats('cursed_hammer'),
  dark_caster: biomeEnemyStats('dark_caster'),
  // v2.12.0 ocean mobs (AI and loot live in BiomeMobsSystem).
  crab: biomeEnemyStats('crab'),
  pink_jellyfish: biomeEnemyStats('pink_jellyfish'),
  shark: biomeEnemyStats('shark'),
  sea_snail: biomeEnemyStats('sea_snail'),
  // v2.16.0 Hallow mobs (AI and loot live in BiomeMobsSystem).
  pixie: biomeEnemyStats('pixie'),
  unicorn: biomeEnemyStats('unicorn'),
  gastropod: biomeEnemyStats('gastropod'),
  chaos_elemental: biomeEnemyStats('chaos_elemental'),
  // v2.17.0 Jungle Temple guards (AI and loot live in BiomeMobsSystem).
  lihzahrd: biomeEnemyStats('lihzahrd'),
  flying_snake: biomeEnemyStats('flying_snake'),
  // v2.11.0 world-event invaders (AI lives in updateEnemies).
  vampire: { hp: 165, damage: 34, width: 18, height: 24 },
  reaper: { hp: 210, damage: 42, width: 20, height: 28 },
  mothron: { hp: 340, damage: 48, width: 32, height: 24 },
  pirate_corsair: { hp: 145, damage: 30, width: 14, height: 26 },
  pirate_captain: { hp: 240, damage: 38, width: 18, height: 28 },
  scarecrow: { hp: 170, damage: 36, width: 16, height: 28 },
  pumpking: { hp: 380, damage: 52, width: 32, height: 32 },
  gingerbread_man: { hp: 160, damage: 34, width: 14, height: 24 },
  ice_queen: { hp: 390, damage: 54, width: 30, height: 32 },
  // v2.28.0 Hardmode Dungeon & Marble/Granite mini-biome enemies.
  paladin: { hp: 5000, damage: 75, width: 22, height: 34 },
  skeleton_sniper: { hp: 620, damage: 85, width: 16, height: 28 },
  necromancer: { hp: 540, damage: 64, width: 16, height: 28 },
  medusa: { hp: 200, damage: 40, width: 16, height: 28 },
  granite_golem: { hp: 240, damage: 45, width: 20, height: 32 },
};

/** Coin reward: a fixed amount, or an inclusive random range for newer mobs. */
export type EnemyCoinReward = number | readonly [number, number];

export const ENEMY_COINS: Record<EnemyKind, EnemyCoinReward> = {
  slime: 8,
  zombie: 14,
  eater: 22,
  eye_minion: 5,
  ice_slime: 16,
  antlion: 20,
  hornet: 24,
  blood_zombie: 24,
  goblin_warrior: 22,
  goblin_sorcerer: 28,
  martian_saucer: 55,
  harpy: 26,
  solar_corite: 40,
  vortex_hornet: 38,
  nebula_floater: 42,
  stardust_cell: 36,
  // Cavern enemies award their coins through dropCavernEnemyLoot instead.
  cave_bat: 0,
  skeleton: 0,
  undead_miner: 0,
  // Biome mobs award their randomised coin range through dropBiomeMobLoot.
  ice_bat: 0,
  snow_flinx: 0,
  vulture: 0,
  jungle_slime: 0,
  man_eater: 0,
  devourer: 0,
  spore_zombie: 0,
  hellbat: 0,
  fire_imp: 0,
  angry_bones: 0,
  antlion_charger: 0,
  dune_splicer: 0,
  ice_elemental: 0,
  jungle_bat: 0,
  spiked_jungle_slime: 0,
  corruptor: 0,
  clinger: 0,
  // v2.10.0 biome mobs award their randomised coin range through dropBiomeMobLoot.
  antlion_swarmer: 0,
  tomb_crawler: 0,
  desert_spirit: 0,
  spiked_ice_slime: 0,
  undead_viking: 0,
  ice_tortoise: 0,
  snatcher: 0,
  moss_hornet: 0,
  giant_tortoise: 0,
  world_feeder: 0,
  cursed_hammer: 0,
  dark_caster: 0,
  // v2.12.0 ocean mobs keep their coin ranges in sync with BIOME_MOB_STATS.
  crab: [5, 10] as const,
  pink_jellyfish: [6, 12] as const,
  shark: [18, 30] as const,
  sea_snail: [8, 14] as const,
  // v2.16.0 Hallow mobs award their randomised coin range through dropBiomeMobLoot.
  pixie: 0,
  unicorn: 0,
  gastropod: 0,
  chaos_elemental: 0,
  // v2.17.0 Jungle Temple guards award coins through dropBiomeMobLoot.
  lihzahrd: 0,
  flying_snake: 0,
  // v2.11.0 world-event invaders.
  vampire: 24,
  reaper: 30,
  mothron: 55,
  pirate_corsair: 22,
  pirate_captain: 45,
  scarecrow: 26,
  pumpking: 65,
  gingerbread_man: 24,
  ice_queen: 68,
  // v2.28.0 Hardmode Dungeon & Marble/Granite mini-biome enemies.
  paladin: 120,
  skeleton_sniper: 55,
  necromancer: 50,
  medusa: 30,
  granite_golem: 32,
};

/** Celestial guard fragments, with a healing potion as the consolation drop. */
const CELESTIAL_FRAGMENT_DROPS: Partial<Record<EnemyKind, ItemId>> = {
  solar_corite: 'solar_fragment',
  vortex_hornet: 'vortex_fragment',
  nebula_floater: 'nebula_fragment',
  stardust_cell: 'stardust_fragment',
};

/** Per-state spawn timers. GameState deliberately has no spawn bookkeeping field. */
const spawnTimers = new WeakMap<GameState, number>();

/** Per-projectile rainbow dust cadence, kept off the shared projectile type. */
const rainbowTrailTimers = new WeakMap<ProjectileEntity, number>();

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function playerCenter(player: PlayerState): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function enemyCenter(enemy: EnemyEntity): { x: number; y: number } {
  return {
    x: enemy.x + enemy.width / 2,
    y: enemy.y + enemy.height / 2,
  };
}

/** Bright neon-green cursed-flame pixels that also light up the cave. */
function spawnCursedFlameDust(
  state: GameState,
  x: number,
  y: number,
  count: number,
): void {
  const particles = state.particles;
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 24 + Math.random() * 110;
    const life = 0.28 + Math.random() * 0.34;
    particles.push({
      x: x + (Math.random() * 2 - 1) * 4,
      y: y + (Math.random() * 2 - 1) * 4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 34,
      color: index % 2 === 0 ? '#84cc16' : '#bef264',
      size: Math.random() > 0.5 ? 4 : 2,
      life,
      maxLife: life,
      gravity: -45,
      drag: 0.92,
      emitsLight: true,
    });
  }
  if (particles.length > 520) {
    particles.splice(0, particles.length - 520);
  }
}

/** Pink/blue crystal motes shed by the Crystal Storm's bouncing shards. */
function spawnCrystalShardDust(
  state: GameState,
  x: number,
  y: number,
  count: number,
): void {
  const particles = state.particles;
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 18 + Math.random() * 84;
    const life = 0.24 + Math.random() * 0.28;
    particles.push({
      x: x + (Math.random() * 2 - 1) * 4,
      y: y + (Math.random() * 2 - 1) * 4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 26,
      color: index % 2 === 0 ? '#ec4899' : '#38bdf8',
      size: Math.random() > 0.5 ? 4 : 2,
      life,
      maxLife: life,
      gravity: -20,
      drag: 0.93,
      emitsLight: true,
    });
  }
  if (particles.length > 520) {
    particles.splice(0, particles.length - 520);
  }
}

const RAINBOW_DUST_COLORS = ['#f472b6', '#fde047', '#67e8f9', '#c084fc', '#86efac'] as const;

/** Light prismatic star dust that trails and bursts from rainbow magic. */
function spawnRainbowDust(
  state: GameState,
  x: number,
  y: number,
  count: number,
): void {
  const particles = state.particles;
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 22 + Math.random() * 96;
    const life = 0.34 + Math.random() * 0.4;
    particles.push({
      x: x + (Math.random() * 2 - 1) * 5,
      y: y + (Math.random() * 2 - 1) * 5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 34,
      color: RAINBOW_DUST_COLORS[index % RAINBOW_DUST_COLORS.length],
      size: Math.random() > 0.5 ? 4 : 2,
      life,
      maxLife: life,
      gravity: -34,
      drag: 0.9,
      emitsLight: true,
    });
  }
  if (particles.length > 520) {
    particles.splice(0, particles.length - 520);
  }
}

/**
 * Vampire Knives lifesteal: each knife hit restores a small amount of HP,
 * capped by the player's missing health and by the 3 HP per-hit budget.
 */
function applyVampireLifesteal(
  state: GameState,
  projectile: ProjectileEntity,
  callbacks?: CombatCallbacks,
): void {
  if (projectile.kind !== 'vampire_knife') {
    return;
  }
  const player = state.player;
  if (player.dead || player.hp >= player.maxHp) {
    return;
  }
  // v2.23.0 Moon Bite blocks all lifesteal, Vampire Knives included.
  if ((player.moonBiteTimer ?? 0) > 0) {
    return;
  }
  const heal = Math.min(3, player.maxHp - player.hp);
  player.hp += heal;
  const center = playerCenter(player);
  callbacks?.onFloatingText?.(center.x, player.y - 8, `+${heal}`, '#4ade80');
}

interface PointLike {
  x: number;
  y: number;
}

function findHomingTarget(
  state: GameState,
  projectile: ProjectileEntity,
  range = HOMING_RANGE,
): PointLike | null {
  let nearest: PointLike | null = null;
  let nearestDistanceSquared = range * range;

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    const center = enemyCenter(enemy);
    const dx = center.x - projectile.x;
    const dy = center.y - projectile.y;
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared <= nearestDistanceSquared) {
      nearest = center;
      nearestDistanceSquared = distanceSquared;
    }
  }

  // Enemies are prioritised; only fall back to bosses when none are in range.
  if (nearest) {
    return nearest;
  }

  if (state.boss.active) {
    const dx = state.boss.x - projectile.x;
    const dy = state.boss.y - projectile.y;
    if (dx * dx + dy * dy <= nearestDistanceSquared) {
      nearest = { x: state.boss.x, y: state.boss.y };
      nearestDistanceSquared = dx * dx + dy * dy;
    }
  }

  if (nearest) {
    return nearest;
  }

  const worm = state.wormBoss;
  if (worm?.active && worm.segments.length > 0) {
    const head = worm.segments[0];
    const dx = head.x - projectile.x;
    const dy = head.y - projectile.y;
    if (dx * dx + dy * dy <= nearestDistanceSquared) {
      nearest = { x: head.x, y: head.y };
    }
  }

  const wall = state.wallBoss;
  if (wall?.active) {
    const targetY = state.player.y + state.player.height / 2;
    const dx = wall.x - projectile.x;
    const dy = targetY - projectile.y;
    if (dx * dx + dy * dy <= nearestDistanceSquared) {
      nearest = { x: wall.x, y: targetY };
      nearestDistanceSquared = dx * dx + dy * dy;
    }
  }

  const qb = state.queenBee;
  if (qb?.active) {
    const dx = qb.x - projectile.x;
    const dy = qb.y - projectile.y;
    if (dx * dx + dy * dy <= nearestDistanceSquared) {
      nearest = { x: qb.x, y: qb.y };
      nearestDistanceSquared = dx * dx + dy * dy;
    }
  }

  const plantera = state.plantera;
  if (plantera?.active) {
    const dx = plantera.x - projectile.x;
    const dy = plantera.y - projectile.y;
    if (dx * dx + dy * dy <= nearestDistanceSquared) {
      nearest = { x: plantera.x, y: plantera.y };
      nearestDistanceSquared = dx * dx + dy * dy;
    }
  }

  const extraBoss = findNearestActiveExtraBoss(
    state,
    projectile.x,
    projectile.y,
    Math.sqrt(nearestDistanceSquared),
  );
  if (extraBoss) {
    nearest = { x: extraBoss.x, y: extraBoss.y };
    nearestDistanceSquared = extraBoss.dist * extraBoss.dist;
  }

  const ml = state.moonLord;
  if (ml?.active) {
    for (const part of [ml.leftHand, ml.rightHand, ml.forehead, ml.core] as const) {
      if (!part.alive || !part.open) continue;
      const dx = part.x - projectile.x;
      const dy = part.y - projectile.y;
      if (dx * dx + dy * dy <= nearestDistanceSquared) {
        nearest = { x: part.x, y: part.y };
        nearestDistanceSquared = dx * dx + dy * dy;
      }
    }
  }

  return nearest;
}

const CELESTIAL_HOMING_RANGE = 380;

/**
 * v1.4.0 celestial weapons home in on the nearest living enemy, falling back to
 * an unshielded celestial pillar core when no enemy is in range.
 */
function findCelestialHomingTarget(
  state: GameState,
  projectile: ProjectileEntity,
): PointLike | null {
  let nearest: PointLike | null = null;
  let nearestDistanceSquared = CELESTIAL_HOMING_RANGE * CELESTIAL_HOMING_RANGE;

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    const center = enemyCenter(enemy);
    const dx = center.x - projectile.x;
    const dy = center.y - projectile.y;
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared <= nearestDistanceSquared) {
      nearest = center;
      nearestDistanceSquared = distanceSquared;
    }
  }

  if (nearest) {
    return nearest;
  }

  const pillars = state.lunarEvent?.pillars;
  if (pillars) {
    for (const pillar of pillars) {
      if (!pillar.alive || !pillar.shieldBroken) {
        continue;
      }
      const coreX = pillar.x + 22;
      const coreY = pillar.y + 48;
      const dx = coreX - projectile.x;
      const dy = coreY - projectile.y;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared <= nearestDistanceSquared) {
        nearest = { x: coreX, y: coreY };
        nearestDistanceSquared = distanceSquared;
      }
    }
  }

  return nearest;
}

function steerHomingProjectile(
  projectile: ProjectileEntity,
  target: PointLike,
  dt: number,
): void {
  const speed = Math.hypot(projectile.vx, projectile.vy);
  if (speed <= 1e-6) {
    return;
  }

  const desiredAngle = Math.atan2(target.y - projectile.y, target.x - projectile.x);
  const currentAngle = Math.atan2(projectile.vy, projectile.vx);
  let angleDelta = desiredAngle - currentAngle;
  while (angleDelta > Math.PI) {
    angleDelta -= Math.PI * 2;
  }
  while (angleDelta < -Math.PI) {
    angleDelta += Math.PI * 2;
  }

  const maxTurn = HOMING_TURN_RATE * dt;
  const turn = Math.max(-maxTurn, Math.min(maxTurn, angleDelta));
  const angle = currentAngle + turn;
  projectile.vx = Math.cos(angle) * speed;
  projectile.vy = Math.sin(angle) * speed;
}

/** Gentler steering used by drifting bubbles and expanding prismatic bolts. */
function steerProjectileSlowly(
  projectile: ProjectileEntity,
  target: PointLike,
  dt: number,
  turnRate: number,
): void {
  const speed = Math.hypot(projectile.vx, projectile.vy);
  if (speed <= 1e-6) {
    return;
  }

  const desiredAngle = Math.atan2(target.y - projectile.y, target.x - projectile.x);
  const currentAngle = Math.atan2(projectile.vy, projectile.vx);
  let angleDelta = desiredAngle - currentAngle;
  while (angleDelta > Math.PI) {
    angleDelta -= Math.PI * 2;
  }
  while (angleDelta < -Math.PI) {
    angleDelta += Math.PI * 2;
  }

  const maxTurn = turnRate * dt;
  const turn = Math.max(-maxTurn, Math.min(maxTurn, angleDelta));
  const angle = currentAngle + turn;
  projectile.vx = Math.cos(angle) * speed;
  projectile.vy = Math.sin(angle) * speed;
}

export function damagePlayer(
  state: GameState,
  rawDamage: number,
  knockbackX: number,
  callbacks?: CombatCallbacks,
): number {
  const player = state.player;
  if (player.dead || player.invulnTimer > 0) {
    return 0;
  }

  // Hallowed Armor set bonus: Holy Protection dodges 1 hit every 15 seconds.
  if (player.equippedArmor === 'hallowed_armor' && player.holyDodgeReady) {
    player.holyDodgeReady = false;
    player.holyDodgeCooldown = 15;
    player.invulnTimer = 1.1;
    const center = playerCenter(player);
    callbacks?.onSpawnParticle?.(center.x, center.y, '#fef08a', 18);
    callbacks?.onFloatingText?.(center.x, player.y - 8, '神圣庇护！', '#fef08a');
    return 0;
  }

  // Brain of Confusion: 16% chance to phase through the hit and reflect a
  // crimson shockwave into nearby enemies.
  if (
    hasAccessory(player, 'brain_of_confusion') &&
    Math.random() < 0.16
  ) {
    player.invulnTimer = 0.7;
    const center = playerCenter(player);
    callbacks?.onSpawnParticle?.(center.x, center.y, '#be123c', 18);
    callbacks?.onSpawnParticle?.(center.x, center.y, '#fda4af', 10);
    callbacks?.onFloatingText?.(center.x, player.y - 8, '混乱闪避！', '#fda4af');
    for (const enemy of state.enemies) {
      const enemyCenterX = enemy.x + enemy.width / 2;
      const enemyCenterY = enemy.y + enemy.height / 2;
      if (Math.hypot(enemyCenterX - center.x, enemyCenterY - center.y) > 96) {
        continue;
      }
      enemy.hp = Math.max(0, enemy.hp - 20);
      enemy.invulnTimer = Math.max(enemy.invulnTimer, 0.2);
      enemy.vx = enemyCenterX < center.x ? -180 : 180;
      enemy.vy = -90;
      enemy.onGround = false;
    }
    state.enemies = state.enemies.filter((enemy) => enemy.hp > 0);
    return 0;
  }

  const defense = getPlayerDefense(player);
  let damage = Math.max(1, rawDamage - defense);
  // v2.23.0 Worm Scarf: 17% final damage reduction.
  if (hasAccessory(player, 'worm_scarf')) {
    damage = Math.max(1, Math.round(damage * 0.83));
  }
  const knockback = hasKnockbackImmunity(player) ? 0 : knockbackX;
  player.hp = Math.max(0, player.hp - damage);
  player.invulnTimer = 0.85;
  player.vx = knockback;
  player.vy = Math.min(player.vy, -150);
  player.onGround = false;

  const center = playerCenter(player);
  callbacks?.onHurt?.();
  callbacks?.onSpawnParticle?.(center.x, center.y, '#ef4444', 8);
  callbacks?.onFloatingText?.(center.x, player.y - 4, `-${damage}`, '#fca5a5');

  // Honey Comb accessory: release 4 homing counter-attack bees & honey heal on damage.
  if (player.hp > 0 && hasAccessory(player, 'honey_comb')) {
    player.hp = Math.min(player.maxHp, player.hp + 4);
    for (let b = 0; b < 4; b += 1) {
      const ang = (b * Math.PI) / 2 + Math.random() * 0.6;
      state.projectiles.push({
        id: state.nextEntityId,
        x: center.x,
        y: center.y,
        vx: Math.cos(ang) * 260,
        vy: Math.sin(ang) * 260,
        damage: 18,
        fromPlayer: true,
        life: 3.4,
        kind: 'homing_bee',
        homing: true,
        color: '#facc15',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(center.x, center.y, '#fde047', 10);
  }

  if (player.hp <= 0) {
    player.hp = 0;
    player.dead = true;
    player.respawnTimer = 3.0;
    player.mountedSlime = false;
  }

  return damage;
}

function findGroundTile(world: GameState['world'], tx: number): number {
  for (let ty = 1; ty < world.height; ty += 1) {
    if (TILE_DEFS[getTile(world, tx, ty)].solid) {
      return ty;
    }
  }
  return -1;
}

function isPlayerHighInSky(state: GameState): boolean {
  const player = state.player;
  if (!isInSkyLayer(player)) {
    return false;
  }
  const tx = Math.max(
    0,
    Math.min(state.world.width - 1, Math.floor((player.x + player.width / 2) / TILE_SIZE)),
  );
  const surfaceTy = state.world.surfaceHeights[tx] ?? 60;
  const playerTy = (player.y + player.height / 2) / TILE_SIZE;
  return surfaceTy - playerTy >= 14;
}

type FlyingEnemyKind =
  | 'eater'
  | 'hornet'
  | 'harpy'
  | 'ice_bat'
  | 'vulture'
  | 'man_eater'
  | 'hellbat'
  | 'fire_imp'
  | 'ice_elemental'
  | 'jungle_bat'
  | 'corruptor'
  | 'clinger'
  | 'antlion_swarmer'
  | 'desert_spirit'
  | 'snatcher'
  | 'moss_hornet'
  | 'cursed_hammer'
  | 'vampire'
  | 'reaper'
  | 'mothron'
  | 'pumpking'
  | 'ice_queen'
  | 'pink_jellyfish'
  | 'shark'
  | 'pixie'
  | 'gastropod'
  | 'flying_snake';

type OceanSwimmerKind = 'pink_jellyfish' | 'shark';

function isFlyingEnemyKind(kind: EnemyKind): kind is FlyingEnemyKind {
  switch (kind) {
    case 'eater':
    case 'hornet':
    case 'harpy':
    case 'ice_bat':
    case 'vulture':
    case 'man_eater':
    case 'hellbat':
    case 'fire_imp':
    case 'ice_elemental':
    case 'jungle_bat':
    case 'corruptor':
    case 'clinger':
    case 'antlion_swarmer':
    case 'desert_spirit':
    case 'snatcher':
    case 'moss_hornet':
    case 'cursed_hammer':
    case 'vampire':
    case 'reaper':
    case 'mothron':
    case 'pumpking':
    case 'ice_queen':
    case 'pink_jellyfish':
    case 'shark':
    case 'pixie':
    case 'gastropod':
    case 'flying_snake':
      return true;
    default:
      return false;
  }
}

function isOceanSwimmerKind(kind: EnemyKind): kind is OceanSwimmerKind {
  return kind === 'pink_jellyfish' || kind === 'shark';
}

function trySpawnEnemy(state: GameState, kind: EnemyKind): boolean {
  const world = state.world;
  const player = state.player;

  // A player flying high through the sky layer attracts harpies instead of the
  // requested ground enemy. Require a real altitude gap above the surface so
  // small synthetic worlds with a low surface do not spawn harpies on the
  // ground.
  if (isPlayerHighInSky(state)) {
    return trySpawnFlyingEnemy(state, 'harpy');
  }

  // Ocean swimmers use free-flight movement, but must appear in the sea rather
  // than in the sky, so they get a water-surface spawn pass first.
  if (isOceanSwimmerKind(kind)) {
    return trySpawnOceanSwimmer(state, kind);
  }

  // Biome flyers (bats, vultures, man-eaters, imps) spawn in open air above
  // the player exactly like eaters/hornets.
  if (isFlyingEnemyKind(kind)) {
    return trySpawnFlyingEnemy(state, kind);
  }

  const stats = ENEMY_STATS[kind];
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const surfaceTy = world.surfaceHeights[playerTx] ?? 60;
  const undergroundSpawn = playerTy > surfaceTy + 10;
  const halfViewTiles = Math.ceil((state.camera.width / 2) / TILE_SIZE);
  const minSpawnTiles = Math.max(SPAWN_MIN_TILES, halfViewTiles + 5);

  for (let attempt = 0; attempt < 28; attempt += 1) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const distance =
      minSpawnTiles + Math.floor(Math.random() * (SPAWN_MAX_EXTRA_TILES + 1));
    const tx = playerTx + side * distance;
    if (tx < 1 || tx >= world.width - 1) {
      continue;
    }
    if (Math.abs(tx - playerTx) < minSpawnTiles) {
      continue;
    }

    // Underground ground mobs need a cave floor at the player's depth, not the
    // distant surface. Fall back to the classic surface floor when the column
    // has no nearby cave shelf.
    const caveFloorTy = undergroundSpawn
      ? findCaveFloorNear(world, tx, playerTy)
      : -1;
    const groundTy = caveFloorTy >= 0 ? caveFloorTy : findGroundTile(world, tx);
    if (groundTy < 2) {
      continue;
    }

    const x = tx * TILE_SIZE + (TILE_SIZE - stats.width) / 2;
    const y = groundTy * TILE_SIZE - stats.height;
    if (y < TILE_SIZE) {
      continue;
    }

    // The body must be entirely in open air while the tile below is solid.
    const minTy = Math.floor(y / TILE_SIZE);
    const maxTy = Math.floor((y + stats.height - 1) / TILE_SIZE);
    const minBodyTx = Math.floor(x / TILE_SIZE);
    const maxBodyTx = Math.floor((x + stats.width - 1) / TILE_SIZE);
    let blocked = false;
    for (let bodyTx = minBodyTx; bodyTx <= maxBodyTx && !blocked; bodyTx += 1) {
      for (let ty = minTy; ty <= maxTy; ty += 1) {
        if (TILE_DEFS[getTile(world, bodyTx, ty)].solid) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) {
      continue;
    }

    const dir: 1 | -1 = playerTx < tx ? -1 : 1;
    state.enemies.push({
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
      facing: dir,
      onGround: true,
      aiTimer: randomRange(1.4, 2.2),
      invulnTimer: 0,
    });
    state.nextEntityId += 1;
    return true;
  }

  return false;
}

/** Finds the nearest cave floor around the player's depth in one column. */
function findCaveFloorNear(world: GameState['world'], tx: number, centerTy: number): number {
  for (let offset = 0; offset <= 12; offset += 1) {
    const candidates = offset === 0 ? [centerTy] : [centerTy + offset, centerTy - offset];
    for (const ty of candidates) {
      if (ty < 2 || ty >= world.height - 2) {
        continue;
      }
      if (!TILE_DEFS[getTile(world, tx, ty)].solid) {
        continue;
      }
      const aboveOne = TILE_DEFS[getTile(world, tx, ty - 1)].solid;
      const aboveTwo = TILE_DEFS[getTile(world, tx, ty - 2)].solid;
      if (!aboveOne && !aboveTwo) {
        return ty;
      }
    }
  }
  return -1;
}

/**
 * Spawns a cavern enemy on a nearby cave floor. Only used while the player is
 * properly underground, so surface spawn tables stay untouched.
 */
function trySpawnCavernEnemyNearPlayer(state: GameState): boolean {
  const world = state.world;
  const player = state.player;
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const surfaceTy = world.surfaceHeights[playerTx] ?? 60;
  const isDeepCavern = playerTy > surfaceTy + 40;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const distance = 7 + Math.floor(Math.random() * 13);
    const tx = playerTx + side * distance;
    if (tx < 1 || tx >= world.width - 1) {
      continue;
    }

    const groundTy = findCaveFloorNear(world, tx, playerTy);
    let spawnY: number;
    if (groundTy >= 0) {
      spawnY = groundTy * TILE_SIZE - 28;
    } else {
      // No nearby floor: use an open pocket around the player's depth.
      const fallbackTy = Math.max(2, Math.min(world.height - 3, playerTy - 1));
      if (
        TILE_DEFS[getTile(world, tx, fallbackTy)].solid ||
        TILE_DEFS[getTile(world, tx, fallbackTy + 1)].solid
      ) {
        continue;
      }
      spawnY = fallbackTy * TILE_SIZE;
    }

    const spawnX = tx * TILE_SIZE + (TILE_SIZE - 16) / 2;
    const enemy = trySpawnCavernEnemy(state, spawnX, spawnY, isDeepCavern);
    if (!enemy) {
      continue;
    }
    state.enemies.push(enemy);
    state.nextEntityId += 1;
    return true;
  }

  return false;
}

/** Spawns an aerial enemy above the player, ignoring terrain. */
function trySpawnFlyingEnemy(state: GameState, kind: FlyingEnemyKind): boolean {
  const world = state.world;
  const player = state.player;
  const stats = ENEMY_STATS[kind];
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const halfViewTilesX = Math.ceil(state.camera.width / 2 / TILE_SIZE);
  const halfViewTilesY = Math.ceil(state.camera.height / 2 / TILE_SIZE);
  const horizontalSpread = Math.max(4, Math.floor(halfViewTilesX * 0.6));

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const tx = Math.max(
      1,
      Math.min(
        world.width - 2,
        playerTx + Math.floor(randomRange(-horizontalSpread, horizontalSpread)),
      ),
    );
    const ty = Math.max(
      1,
      Math.min(
        world.height - 2,
        playerTy - halfViewTilesY - 3 - Math.floor(Math.random() * 8),
      ),
    );

    const x = tx * TILE_SIZE + (TILE_SIZE - stats.width) / 2;
    const y = ty * TILE_SIZE;
    state.enemies.push({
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
      facing: playerTx < tx ? -1 : 1,
      onGround: false,
      // Ranged mobs get a deterministic first volley timer; flyers use their
      // aiTimer as a sinusoidal wing/attack phase.
      aiTimer:
        kind === 'hornet' || kind === 'harpy'
          ? 0
          : kind === 'fire_imp'
            ? 1.3
            : randomRange(0, Math.PI * 2),
      invulnTimer: 0,
    });
    state.nextEntityId += 1;
    return true;
  }

  return false;
}

/**
 * Spawns jellyfish/sharks inside open sea water near the player. Ocean mobs use
 * the free-swimming body mover, so anchoring their spawn to the water surface
 * keeps them out of the sky while still allowing shallow-water encounters.
 */
function trySpawnOceanSwimmer(
  state: GameState,
  kind: OceanSwimmerKind,
): boolean {
  const world = state.world;
  const player = state.player;
  const stats = ENEMY_STATS[kind];
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const halfViewTilesX = Math.max(
    8,
    Math.ceil(state.camera.width / 2 / TILE_SIZE),
  );
  const westOceanEndX =
    world.oceanData?.westOceanEndX ?? world.westOceanEndX;
  const eastOceanStartX =
    world.oceanData?.eastOceanStartX ?? world.eastOceanStartX;

  for (let attempt = 0; attempt < 28; attempt += 1) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const distance = 5 + Math.floor(Math.random() * (halfViewTilesX + 4));
    const tx = playerTx + side * distance;
    if (tx < 1 || tx >= world.width - 1) {
      continue;
    }

    // Stay inside the ocean biome when the world exposes its shoreline bounds.
    const inWestOcean =
      westOceanEndX !== undefined && tx <= westOceanEndX;
    const inEastOcean =
      eastOceanStartX !== undefined && tx >= eastOceanStartX;
    if (
      (westOceanEndX !== undefined || eastOceanStartX !== undefined) &&
      !inWestOcean &&
      !inEastOcean
    ) {
      continue;
    }

    const surfaceTy = world.surfaceHeights[tx] ?? 60;
    let waterTy = -1;
    for (
      let ty = Math.max(1, surfaceTy - 2);
      ty <= Math.min(world.height - 2, surfaceTy + 8);
      ty += 1
    ) {
      if (getTile(world, tx, ty) === TileType.WaterTile) {
        waterTy = ty;
        break;
      }
    }
    if (waterTy < 0) {
      continue;
    }

    const x = tx * TILE_SIZE + (TILE_SIZE - stats.width) / 2;
    const y = waterTy * TILE_SIZE + (TILE_SIZE - stats.height) / 2;
    if (y < TILE_SIZE) {
      continue;
    }

    const minTy = Math.floor(y / TILE_SIZE);
    const maxTy = Math.floor((y + stats.height - 1) / TILE_SIZE);
    const minBodyTx = Math.floor(x / TILE_SIZE);
    const maxBodyTx = Math.floor((x + stats.width - 1) / TILE_SIZE);
    let blocked = false;
    for (let bodyTx = minBodyTx; bodyTx <= maxBodyTx && !blocked; bodyTx += 1) {
      for (let ty = minTy; ty <= maxTy; ty += 1) {
        if (TILE_DEFS[getTile(world, bodyTx, ty)].solid) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) {
      continue;
    }

    state.enemies.push({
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
      facing: playerTx < tx ? -1 : 1,
      onGround: false,
      aiTimer: randomRange(0, Math.PI * 2),
      invulnTimer: 0,
    });
    state.nextEntityId += 1;
    return true;
  }

  return false;
}

function spawnLoot(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: randomRange(-45, 45),
    vy: randomRange(-110, -65),
    itemId,
    count,
    pickupDelay: 0.35,
    life: 120,
  });
  state.nextEntityId += 1;
  if (state.drops.length > 220) {
    state.drops.splice(0, state.drops.length - 220);
  }
}

function dropEnemyLoot(state: GameState, enemy: EnemyEntity, callbacks?: CombatCallbacks): void {
  const celestialFragment = CELESTIAL_FRAGMENT_DROPS[enemy.kind];
  if (celestialFragment) {
    const lootCenter = enemyCenter(enemy);
    if (Math.random() < 0.6) {
      spawnLoot(state, lootCenter.x, lootCenter.y, celestialFragment, 1, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'healing_potion', 1, callbacks);
    }
    return;
  }

  if (enemy.kind === 'eater') {
    if (Math.random() < 0.85) {
      const eaterCenter = enemyCenter(enemy);
      spawnLoot(state, eaterCenter.x, eaterCenter.y, 'demonite_ore', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'ice_slime') {
    const lootCenter = enemyCenter(enemy);
    spawnLoot(state, lootCenter.x, lootCenter.y, 'snow_block', 2, callbacks);
    if (Math.random() < 0.35) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'frost_core', 1, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'ice_block', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'antlion') {
    const lootCenter = enemyCenter(enemy);
    spawnLoot(state, lootCenter.x, lootCenter.y, 'sand_block', 2, callbacks);
    if (Math.random() < 0.2) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'mandible_blade', 1, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'sandstone_block', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'hornet') {
    const lootCenter = enemyCenter(enemy);
    spawnLoot(state, lootCenter.x, lootCenter.y, 'mud_block', 2, callbacks);
    if (Math.random() < 0.5) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'gel', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'harpy') {
    const lootCenter = enemyCenter(enemy);
    if (Math.random() < 0.5) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'swiftness_potion', 1, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'cloud_block', 6, callbacks);
    }
    return;
  }

  if (enemy.kind === 'blood_zombie') {
    const lootCenter = enemyCenter(enemy);
    if (Math.random() < 0.5) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'healing_potion', 1, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'gel', 3, callbacks);
    }
    return;
  }

  if (enemy.kind === 'goblin_warrior' || enemy.kind === 'goblin_sorcerer') {
    const lootCenter = enemyCenter(enemy);
    if (Math.random() < 0.55) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'iron_ore', 3, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'bomb', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'martian_saucer') {
    const lootCenter = enemyCenter(enemy);
    if (Math.random() < 0.65) {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'hallowed_bar', 2, callbacks);
    } else {
      spawnLoot(state, lootCenter.x, lootCenter.y, 'healing_potion', 2, callbacks);
    }
    return;
  }

  if (enemy.kind === 'slime') {
    const slimeCenter = enemyCenter(enemy);
    spawnLoot(
      state,
      slimeCenter.x,
      slimeCenter.y,
      'gel',
      1 + Math.floor(Math.random() * 3),
      callbacks,
    );
    return;
  }

  if (Math.random() > 0.65) {
    return;
  }

  let itemId: ItemId;
  let count = 1;
  if (enemy.kind === 'zombie') {
    if (Math.random() < 0.5) {
      itemId = 'iron_ore';
    } else {
      itemId = 'arrow';
      count = 3;
    }
  } else {
    return;
  }

  const center = enemyCenter(enemy);
  spawnLoot(state, center.x, center.y, itemId, count, callbacks);
}

function killEnemy(
  state: GameState,
  enemy: EnemyEntity,
  callbacks?: CombatCallbacks,
): void {
  const index = state.enemies.indexOf(enemy);
  if (index >= 0) {
    state.enemies.splice(index, 1);
  }
  const center = enemyCenter(enemy);
  let soulOfNightDropped = false;
  if (isBiomeMobKind(enemy.kind)) {
    // Biome loot owns both its coin range and themed block/ore drops.
    soulOfNightDropped = dropBiomeMobLoot(state, enemy, callbacks);
  } else if (isCavernEnemyKind(enemy.kind)) {
    // Cavern loot owns its coin rewards and rare accessory drops.
    dropCavernEnemyLoot(state, enemy, callbacks);
  } else {
    const rewardDef = ENEMY_COINS[enemy.kind];
    const reward =
      typeof rewardDef === 'number'
        ? rewardDef
        : rewardDef[0] +
          Math.floor(Math.random() * (rewardDef[1] - rewardDef[0] + 1));
    state.player.coins = (state.player.coins ?? 0) + reward;
    callbacks?.onFloatingText?.(center.x, center.y - 18, `+${reward}金`, '#facc15');
    dropEnemyLoot(state, enemy, callbacks);
  }
  callbacks?.onSpawnParticle?.(center.x, center.y, '#f97316', 12);
  const lootTx = Math.floor(center.x / TILE_SIZE);
  const lootTy = Math.floor(center.y / TILE_SIZE);
  if (state.hardmodeUnlocked) {
    // Hardmode underground corruption corpses can shed a Shadow Soul even when
    // the biome-specific loot table did not already grant one.
    if (
      !soulOfNightDropped &&
      Math.random() < 0.35 &&
      getBiomeAtTile(state.world, lootTx, lootTy) === 'underground_corruption'
    ) {
      spawnLoot(state, center.x, center.y - 4, 'soul_of_night', 1, callbacks);
    }
    if (Math.random() < 0.25) {
      spawnLoot(state, center.x, center.y - 4, 'soul_of_flight', 1, callbacks);
    }
  }
  if (
    state.world.hardmodeHallowUnlocked === true &&
    enemy.kind !== 'chaos_elemental' &&
    getBiomeAtTile(state.world, lootTx, lootTy) === 'underground_hallow' &&
    Math.random() < 0.25
  ) {
    // Underground Hallow kills can shed a Soul of Light even when the mob's own
    // loot table did not roll one.
    spawnLoot(state, center.x, center.y - 4, 'soul_of_light', 1, callbacks);
    callbacks?.onSpawnParticle?.(center.x, center.y - 4, '#f9a8d4', 8);
    callbacks?.onSpawnParticle?.(center.x, center.y - 4, '#ffffff', 5);
  }
  if (enemy.kind === 'slime') {
    onSlimeKilledDuringRain(state, callbacks);
  }
  onInvasionEnemyKilled(state, enemy.kind, callbacks);
  onCelestialEnemyKilled(state, enemy.kind, callbacks);
}

/**
 * Pure critical-strike resolver shared by combat code and unit tests. A crit
 * always adds at least one point of damage so even 1-damage hits read clearly.
 */
export function computeCombatCrit(damage: number, isCrit: boolean): number {
  return isCrit ? Math.max(damage + 1, Math.round(damage * 1.8)) : damage;
}

export function hurtEnemy(
  state: GameState,
  enemy: EnemyEntity,
  damage: number,
  knockbackX: number,
  callbacks?: CombatCallbacks,
  forceCrit?: boolean,
  critChance?: number,
): void {
  // A full-HP enemy can never randomly crit: the first hit is always the
  // deterministic base damage, keeping every existing damage assertion exact.
  const isCrit =
    forceCrit !== undefined
      ? forceCrit
      : enemy.hp < enemy.maxHp &&
        (critChance !== undefined
          ? Math.random() < critChance
          : (enemy.id + Math.round(enemy.hp)) % 4 === 0);
  // v2.20.0 Ichor Arrow shreds armor: all incoming damage is amplified while
  // the golden debuff timer is running.
  const ichorMultiplier = (enemy.ichorTimer ?? 0) > 0 ? 1.25 : 1;
  const bannerMultiplier = getBannerDamageDealtMultiplier(
    state.player,
    enemy.kind,
  );
  const finalDamage = computeCombatCrit(
    Math.max(1, Math.round(damage * ichorMultiplier * bannerMultiplier)),
    isCrit,
  );

  enemy.hp = Math.max(0, enemy.hp - finalDamage);
  enemy.invulnTimer = 0.22;
  enemy.hitFlashTimer = 0.095;
  // Crisp attack-direction knockback: shove along the swing, pop slightly up.
  enemy.vx = knockbackX;
  enemy.vy = Math.min(enemy.vy, -95);

  const center = enemyCenter(enemy);
  callbacks?.onHit?.();

  const particles = state.particles;
  const burstCount = isCrit ? 10 : 6;
  const burstColors = isCrit
    ? ['#FF3B3B', '#FFF4B8', '#FFA940']
    : ['#FFA940', '#FFF4B8', '#FF3B3B'];
  for (let index = 0; index < burstCount; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * (isCrit ? 190 : 130);
    const life = 0.24 + Math.random() * 0.22;
    particles.push({
      x: center.x + (Math.random() * 2 - 1) * 4,
      y: center.y + (Math.random() * 2 - 1) * 4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      color: burstColors[index % burstColors.length],
      size: Math.random() > 0.55 ? 4 : 2,
      life,
      maxLife: life,
      gravity: 300,
      drag: 0.9 + Math.random() * 0.05,
    });
  }
  if (particles.length > 520) {
    particles.splice(0, particles.length - 520);
  }

  callbacks?.onFloatingText?.(
    center.x,
    center.y - 8,
    `${finalDamage}`,
    isCrit ? '#FF3B3B' : '#FFA940',
    isCrit,
  );
  if (enemy.hp <= 0) {
    recordEnemyKillForBanner(state, enemy.kind, callbacks);
    spawnEnemyGore(state, enemy);
    killEnemy(state, enemy, callbacks);
  }
}

/** Applies mounted stomp damage while reusing the normal kill and loot flow. */
export function stompEnemy(
  state: GameState,
  enemy: EnemyEntity,
  damage: number,
  callbacks?: CombatCallbacks,
): void {
  if (enemy.invulnTimer > 0 || enemy.hp <= 0) {
    return;
  }
  hurtEnemy(state, enemy, Math.max(1, Math.round(damage)), 0, callbacks);
}

export interface MountedStompResult {
  stomped: boolean;
  x: number;
  y: number;
}

/**
 * Resolves the slime mount's foot hitbox against ordinary enemies. On a
 * successful stomp the player bounces upward and receives brief invulnerability,
 * matching the Terraria slime mount feel. Royal Gel protects slimes.
 */
export function performMountedStomp(
  state: GameState,
  damage: number,
  callbacks?: CombatCallbacks,
): MountedStompResult {
  const player = state.player;
  const result: MountedStompResult = {
    stomped: false,
    x: player.x + player.width / 2,
    y: player.y + player.height,
  };
  if (!player.mountedSlime || player.dead || player.vy <= 40) {
    return result;
  }

  const footLeft = player.x - 2;
  const footWidth = player.width + 4;
  const footTop = player.y + player.height - 10;
  const footHeight = 12;
  const royalGel = hasAccessory(player, 'royal_gel');

  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    if (enemy.invulnTimer > 0 || enemy.hp <= 0) {
      continue;
    }
    if (enemy.kind === 'slime' && royalGel) {
      continue;
    }
    const upperBottom = enemy.y + enemy.height * 0.65;
    const overlapsFeet =
      footLeft < enemy.x + enemy.width &&
      footLeft + footWidth > enemy.x &&
      footTop < upperBottom + 6 &&
      footTop + footHeight > enemy.y;
    if (!overlapsFeet) {
      continue;
    }
    stompEnemy(state, enemy, damage, callbacks);
    result.stomped = true;
    result.x = enemy.x + enemy.width / 2;
    result.y = enemy.y - 4;
  }

  if (result.stomped) {
    player.vy = -420;
    player.onGround = false;
    player.invulnTimer = Math.max(player.invulnTimer, 0.25);
  }
  return result;
}

export function updateEnemies(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  const world = state.world;
  const royalGel = hasAccessory(player, 'royal_gel');

  // Remove enemies that wandered far away, freeing spawn slots.
  const center = playerCenter(player);
  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    const enemyPos = enemyCenter(enemy);
    if (Math.hypot(enemyPos.x - center.x, enemyPos.y - center.y) > DESPAWN_DISTANCE) {
      state.enemies.splice(index, 1);
    }
  }

  const isDay = state.time.dayTime < 0.6;
  const maxEnemies = isDay ? MAX_ENEMIES_DAY : MAX_ENEMIES_NIGHT;
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const surfaceTy = world.surfaceHeights[playerTx] ?? 60;
  const underground =
    playerTy > surfaceTy + 10 && playerTy < UNDERWORLD_START_Y;
  const biome = getBiomeAtTile(world, playerTx, playerTy);
  let spawnTimer = spawnTimers.get(state) ?? randomRange(5.5, 8.5);
  spawnTimer -= dt;
  if (!player.dead && state.enemies.length < maxEnemies && spawnTimer <= 0) {
    // Biome-native spawn table wins first: mushroom zones, underworld, dungeon,
    // snow, desert, jungle and corruption all get their own roster on both
    // surface and underground layers.
    const biomeMob = pickBiomeMobForLocation(
      state,
      playerTx,
      playerTy,
      biome,
      underground,
    );
    const spawned = isPlayerHighInSky(state)
      ? trySpawnFlyingEnemy(state, 'harpy')
      : biomeMob !== null
        ? trySpawnEnemy(state, biomeMob)
        : underground
          ? trySpawnCavernEnemyNearPlayer(state)
          : trySpawnEnemy(state, isDay ? 'slime' : 'zombie');
    if (spawned) {
      spawnTimer = randomRange(SPAWN_INTERVAL_MIN, SPAWN_INTERVAL_MAX);
    } else {
      spawnTimer = 1.5;
    }
  }
  spawnTimers.set(state, spawnTimer);

  for (const enemy of state.enemies) {
    enemy.invulnTimer = Math.max(0, enemy.invulnTimer - dt);
    enemy.hitFlashTimer = Math.max(0, (enemy.hitFlashTimer ?? 0) - dt);
    if (enemy.ichorTimer !== undefined) {
      enemy.ichorTimer = Math.max(0, enemy.ichorTimer - dt);
    }

    const neutralSlime = royalGel && enemy.kind === 'slime';
    const enemyPos = enemyCenter(enemy);
    const dirX = center.x < enemyPos.x ? -1 : 1;
    enemy.facing = neutralSlime ? (enemy.vx < 0 ? -1 : 1) : dirX;

    if (isBiomeMobKind(enemy.kind)) {
      // v1.9.0: each biome mob owns its distinct Terraria-style behaviour.
      updateBiomeMobAI(state, enemy, dt, callbacks);
    } else if (isCavernEnemyKind(enemy.kind)) {
      // Bats swoop, skeletons patrol-jump and undead miners leap relentlessly.
      updateCavernEnemyAI(state, enemy, dt);
    } else if (enemy.kind === 'eye_minion') {
      // Reserved for the boss fight: fly straight through terrain.
      const dx = center.x - enemyPos.x;
      const dy = center.y - enemyPos.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1e-6) {
        enemy.vx = (dx / distance) * EYE_MINION_SPEED;
        enemy.vy = (dy / distance) * EYE_MINION_SPEED;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else if (enemy.kind === 'martian_saucer') {
      // Martian saucer: smooth hovering flight that ignores terrain, holding
      // station 130px above the player and firing twin angled lasers.
      const hoverTargetY = center.y - 130;
      const saucerDx = center.x - enemyPos.x;
      const saucerDy = hoverTargetY - enemyPos.y;
      const saucerDistance = Math.hypot(saucerDx, saucerDy);
      if (saucerDistance > 1e-6) {
        enemy.vx = (saucerDx / saucerDistance) * 155;
        enemy.vy = (saucerDy / saucerDistance) * 155;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      enemy.aiTimer += dt;
      if (enemy.aiTimer >= 1.75) {
        enemy.aiTimer -= 1.75;
        const baseAngle = Math.atan2(center.y - enemyPos.y, center.x - enemyPos.x);
        for (const offset of [-0.08, 0.08]) {
          const laserAngle = baseAngle + offset;
          state.projectiles.push({
            id: state.nextEntityId,
            x: enemyPos.x,
            y: enemyPos.y,
            vx: Math.cos(laserAngle) * 420,
            vy: Math.sin(laserAngle) * 420,
            damage: 26,
            fromPlayer: false,
            life: 3.0,
            kind: 'martian_laser',
            color: '#06b6d4',
          });
          state.nextEntityId += 1;
        }
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#06b6d4', 8);
      }
    } else if (enemy.kind === 'harpy') {
      // Harpy: smooth aerial hover beside the player, firing fanned feathers.
      const hoverOffsetX = enemyPos.x < center.x ? -120 : 120;
      const hoverX = center.x + hoverOffsetX;
      const hoverY = center.y - 68;
      const hoverDx = hoverX - enemyPos.x;
      const hoverDy = hoverY - enemyPos.y;
      const hoverDistance = Math.hypot(hoverDx, hoverDy);
      if (hoverDistance > 1e-6) {
        enemy.vx = (hoverDx / hoverDistance) * HARPY_SPEED;
        enemy.vy = (hoverDy / hoverDistance) * HARPY_SPEED;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      enemy.aiTimer += dt;
      if (enemy.aiTimer >= HARPY_FIRE_INTERVAL) {
        enemy.aiTimer -= HARPY_FIRE_INTERVAL;
        const baseAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        for (const offset of [-0.2, 0, 0.2]) {
          const featherAngle = baseAngle + offset;
          state.projectiles.push({
            id: state.nextEntityId,
            x: enemyPos.x,
            y: enemyPos.y,
            vx: Math.cos(featherAngle) * HARPY_FEATHER_SPEED,
            vy: Math.sin(featherAngle) * HARPY_FEATHER_SPEED,
            damage: 18,
            fromPlayer: false,
            life: 2.2,
            kind: 'harpy_feather',
            color: '#38bdf8',
          });
          state.nextEntityId += 1;
        }
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#38bdf8', 6);
      }
    } else if (enemy.kind === 'solar_corite') {
      // Solar corite: a living meteor that charges the player through terrain.
      const coriteDx = center.x - enemyPos.x;
      const coriteDy = center.y - enemyPos.y;
      const coriteDistance = Math.hypot(coriteDx, coriteDy);
      if (coriteDistance > 1e-6) {
        enemy.vx = (coriteDx / coriteDistance) * 210;
        enemy.vy = (coriteDy / coriteDistance) * 210;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else if (enemy.kind === 'vortex_hornet') {
      // Vortex hornet: hovers off the player's shoulder and snipes celestial bolts.
      const hornetSide = enemyPos.x < center.x ? -1 : 1;
      const hornetTargetX = center.x + hornetSide * 140;
      const hornetTargetY = center.y - 75;
      const hornetDx = hornetTargetX - enemyPos.x;
      const hornetDy = hornetTargetY - enemyPos.y;
      const hornetDistance = Math.hypot(hornetDx, hornetDy);
      if (hornetDistance > 1e-6) {
        enemy.vx = (hornetDx / hornetDistance) * 165;
        enemy.vy = (hornetDy / hornetDistance) * 165;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      enemy.aiTimer += dt;
      if (enemy.aiTimer >= 1.6) {
        enemy.aiTimer -= 1.6;
        const boltAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        state.projectiles.push({
          id: state.nextEntityId,
          x: enemyPos.x,
          y: enemyPos.y,
          vx: Math.cos(boltAngle) * 380,
          vy: Math.sin(boltAngle) * 380,
          damage: 28,
          fromPlayer: false,
          life: 2.2,
          kind: 'celestial_bolt',
          color: '#14b8a6',
        });
        state.nextEntityId += 1;
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#14b8a6', 6);
      }
    } else if (enemy.kind === 'nebula_floater') {
      // Nebula floater: drifts above the player and lobs slow psychic bolts.
      const floaterSide = enemyPos.x < center.x ? -1 : 1;
      const floaterTargetX = center.x + floaterSide * 150;
      const floaterTargetY = center.y - 60;
      const floaterDx = floaterTargetX - enemyPos.x;
      const floaterDy = floaterTargetY - enemyPos.y;
      const floaterDistance = Math.hypot(floaterDx, floaterDy);
      if (floaterDistance > 1e-6) {
        enemy.vx = (floaterDx / floaterDistance) * 145;
        enemy.vy = (floaterDy / floaterDistance) * 145;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      enemy.aiTimer += dt;
      if (enemy.aiTimer >= 1.8) {
        enemy.aiTimer -= 1.8;
        const boltAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        state.projectiles.push({
          id: state.nextEntityId,
          x: enemyPos.x,
          y: enemyPos.y,
          vx: Math.cos(boltAngle) * 340,
          vy: Math.sin(boltAngle) * 340,
          damage: 30,
          fromPlayer: false,
          life: 2.4,
          kind: 'celestial_bolt',
          color: '#e879f9',
        });
        state.nextEntityId += 1;
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#e879f9', 6);
      }
    } else if (enemy.kind === 'stardust_cell') {
      // Stardust cell: a luminous mote that drifts smoothly through terrain.
      const cellDx = center.x - enemyPos.x;
      const cellDy = center.y - enemyPos.y;
      const cellDistance = Math.hypot(cellDx, cellDy);
      if (cellDistance > 1e-6) {
        enemy.vx = (cellDx / cellDistance) * 130;
        enemy.vy = (cellDy / cellDistance) * 130;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else if (enemy.kind === 'vampire') {
      // Vampire: swift swooping flyer that weaves in on leathery wings.
      enemy.aiTimer += dt;
      const vampDx = center.x - enemyPos.x;
      const vampDy = center.y - enemyPos.y;
      const vampDistance = Math.hypot(vampDx, vampDy);
      if (vampDistance > 1e-6) {
        const swoop = Math.sin(enemy.aiTimer * 5.4) * 0.55;
        const towardX = vampDx / vampDistance;
        const towardY = vampDy / vampDistance;
        let targetX = towardX - towardY * swoop;
        let targetY = towardY + towardX * swoop;
        const targetLength = Math.hypot(targetX, targetY);
        if (targetLength > 1e-6) {
          targetX /= targetLength;
          targetY /= targetLength;
        }
        enemy.vx = targetX * 138;
        enemy.vy = targetY * 138;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else if (enemy.kind === 'reaper') {
      // Reaper: spectral flyer that glides through terrain and hurls dark scythes.
      enemy.aiTimer += dt;
      const reaperDx = center.x - enemyPos.x;
      const reaperDy = center.y - enemyPos.y;
      const reaperDistance = Math.hypot(reaperDx, reaperDy);
      if (reaperDistance > 1e-6) {
        enemy.vx = (reaperDx / reaperDistance) * 96;
        enemy.vy = (reaperDy / reaperDistance) * 96;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      if (enemy.aiTimer >= 2.3) {
        enemy.aiTimer -= 2.3;
        const scytheAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        state.projectiles.push({
          id: state.nextEntityId,
          x: enemyPos.x,
          y: enemyPos.y,
          vx: Math.cos(scytheAngle) * 280,
          vy: Math.sin(scytheAngle) * 280,
          damage: 28,
          fromPlayer: false,
          life: 3.0,
          kind: 'fireball',
          color: '#a855f7',
        });
        state.nextEntityId += 1;
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#a855f7', 7);
      }
    } else if (enemy.kind === 'mothron') {
      // Mothron: boss-tier flyer that mixes fast pursuit with diving swoop dashes.
      enemy.aiTimer += dt;
      const mothronDx = center.x - enemyPos.x;
      const mothronDy = center.y - enemyPos.y;
      const mothronDistance = Math.hypot(mothronDx, mothronDy);
      const mothronSwoop = Math.sin(enemy.aiTimer * 3.2);
      const mothronSpeed = mothronSwoop > 0.35 ? 235 : 155;
      if (mothronDistance > 1e-6) {
        const mothronWeave = mothronSwoop * 0.4;
        const towardX = mothronDx / mothronDistance;
        const towardY = mothronDy / mothronDistance;
        let targetX = towardX - towardY * mothronWeave;
        let targetY = towardY + towardX * mothronWeave;
        const targetLength = Math.hypot(targetX, targetY);
        if (targetLength > 1e-6) {
          targetX /= targetLength;
          targetY /= targetLength;
        }
        enemy.vx = targetX * mothronSpeed;
        enemy.vy = targetY * mothronSpeed;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else if (enemy.kind === 'pumpking') {
      // Pumpking: soaring Halloween lord raining blazing orange flame bolts.
      enemy.aiTimer += dt;
      const pumpkingDx = center.x - enemyPos.x;
      const pumpkingDy = center.y - enemyPos.y;
      const pumpkingDistance = Math.hypot(pumpkingDx, pumpkingDy);
      if (pumpkingDistance > 1e-6) {
        enemy.vx = (pumpkingDx / pumpkingDistance) * 122;
        enemy.vy = (pumpkingDy / pumpkingDistance) * 122;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      if (enemy.aiTimer >= 1.8) {
        enemy.aiTimer -= 1.8;
        const flameAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        state.projectiles.push({
          id: state.nextEntityId,
          x: enemyPos.x,
          y: enemyPos.y,
          vx: Math.cos(flameAngle) * 300,
          vy: Math.sin(flameAngle) * 300,
          damage: 30,
          fromPlayer: false,
          life: 3.0,
          kind: 'fireball',
          color: '#f97316',
        });
        state.nextEntityId += 1;
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#f97316', 8);
      }
    } else if (enemy.kind === 'ice_queen') {
      // Ice Queen: soaring frost empress firing three-way cyan ice shards.
      enemy.aiTimer += dt;
      const queenDx = center.x - enemyPos.x;
      const queenDy = center.y - enemyPos.y;
      const queenDistance = Math.hypot(queenDx, queenDy);
      if (queenDistance > 1e-6) {
        enemy.vx = (queenDx / queenDistance) * 128;
        enemy.vy = (queenDy / queenDistance) * 128;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      if (enemy.aiTimer >= 2.0) {
        enemy.aiTimer -= 2.0;
        const shardAngle = Math.atan2(
          center.y - enemyPos.y,
          center.x - enemyPos.x,
        );
        for (const offset of [-0.22, 0, 0.22]) {
          const spreadAngle = shardAngle + offset;
          state.projectiles.push({
            id: state.nextEntityId,
            x: enemyPos.x,
            y: enemyPos.y,
            vx: Math.cos(spreadAngle) * 340,
            vy: Math.sin(spreadAngle) * 340,
            damage: 26,
            fromPlayer: false,
            life: 3.0,
            kind: 'ice_bolt',
            color: '#7dd3fc',
          });
          state.nextEntityId += 1;
        }
        callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#7dd3fc', 8);
      }
    } else if (enemy.kind === 'eater' || enemy.kind === 'hornet') {
      // Eater / hornet: fly through everything and weave towards the player.
      const isHornet = enemy.kind === 'hornet';
      const speed = isHornet ? HORNET_SPEED : EATER_SPEED;
      const dx = center.x - enemyPos.x;
      const dy = center.y - enemyPos.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1e-6) {
        const towardX = dx / distance;
        const towardY = dy / distance;
        const wave = Math.sin(enemy.aiTimer * 7) * 0.6;
        let targetX = towardX - towardY * wave;
        let targetY = towardY + towardX * wave;
        const targetLength = Math.hypot(targetX, targetY);
        if (targetLength > 1e-6) {
          targetX /= targetLength;
          targetY /= targetLength;
        }
        enemy.vx = targetX * speed;
        enemy.vy = targetY * speed;
      } else {
        enemy.vx = 0;
        enemy.vy = 0;
      }
      const previousAiTimer = enemy.aiTimer;
      enemy.aiTimer += dt;
      if (
        isHornet &&
        Math.floor(enemy.aiTimer / HORNET_FIRE_INTERVAL) >
          Math.floor(previousAiTimer / HORNET_FIRE_INTERVAL)
      ) {
        let stingDx = center.x - enemyPos.x;
        let stingDy = center.y - enemyPos.y;
        const stingDistance = Math.hypot(stingDx, stingDy);
        if (stingDistance > 1e-6) {
          stingDx /= stingDistance;
          stingDy /= stingDistance;
        } else {
          stingDx = enemy.facing;
          stingDy = 0;
        }
        state.projectiles.push({
          id: state.nextEntityId,
          x: enemyPos.x,
          y: enemyPos.y,
          vx: stingDx * 290,
          vy: stingDy * 290,
          damage: 15,
          fromPlayer: false,
          life: 3.0,
          kind: 'bee_stinger',
          color: '#facc15',
        });
        state.nextEntityId += 1;
      }
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else {
      enemy.aiTimer = Math.max(0, enemy.aiTimer - dt);
      let jumped = false;

      if (enemy.kind === 'slime') {
        if (neutralSlime) {
          // Royal Gel turns ordinary slimes into harmless, stationary critters.
          enemy.vx = 0;
        } else if (enemy.onGround) {
          if (enemy.aiTimer <= 0) {
            enemy.vx = dirX * 95;
            enemy.vy = -260;
            enemy.aiTimer = randomRange(1.4, 2.2);
            enemy.onGround = false;
            jumped = true;
          } else {
            enemy.vx = 0;
          }
        }
      } else if (enemy.kind === 'ice_slime') {
        // Brisk frost slime: short, fast hops straight at the player.
        if (enemy.onGround) {
          if (enemy.aiTimer <= 0) {
            enemy.vx = dirX * ICE_SLIME_HOP_SPEED;
            enemy.vy = ICE_SLIME_HOP_VY;
            enemy.aiTimer = randomRange(1.1, 1.8);
            enemy.onGround = false;
            jumped = true;
          } else {
            enemy.vx = 0;
          }
        }
      } else if (enemy.kind === 'antlion') {
        // Antlion prowls relentlessly and leaps at the player when ready.
        enemy.vx = dirX * ANTLION_PROWL_SPEED;
        if (enemy.onGround && enemy.aiTimer <= 0) {
          enemy.vy = ANTLION_LEAP_VY;
          enemy.aiTimer = randomRange(1.0, 1.6);
          enemy.onGround = false;
          jumped = true;
        }
      } else if (enemy.kind === 'goblin_sorcerer') {
        // Goblin sorcerer: shuffles forward slowly while lobbing chaos orbs.
        enemy.vx = dirX * 48;
        if (enemy.aiTimer <= 0) {
          enemy.aiTimer = 2.2;
          let orbDx = center.x - enemyPos.x;
          let orbDy = center.y - enemyPos.y;
          const orbDistance = Math.hypot(orbDx, orbDy);
          if (orbDistance > 1e-6) {
            orbDx /= orbDistance;
            orbDy /= orbDistance;
          } else {
            orbDx = enemy.facing;
            orbDy = 0;
          }
          state.projectiles.push({
            id: state.nextEntityId,
            x: enemyPos.x,
            y: enemyPos.y,
            vx: orbDx * 250,
            vy: orbDy * 250,
            damage: 22,
            fromPlayer: false,
            life: 3.0,
            kind: 'chaos_ball',
            color: '#c084fc',
          });
          state.nextEntityId += 1;
          callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#c084fc', 8);
        }
      } else if (enemy.kind === 'blood_zombie') {
        // Blood zombie: brisk, relentless pursuit.
        enemy.vx = dirX * 92;
      } else if (enemy.kind === 'goblin_warrior') {
        // Goblin warrior: fast charging melee attacker.
        enemy.vx = dirX * 112;
      } else if (enemy.kind === 'pirate_corsair') {
        // Pirate corsair: aggressive cutlass-wielding boarder.
        enemy.vx = dirX * 96;
      } else if (enemy.kind === 'scarecrow') {
        // Scarecrow: relentless straw-stuffed stalker.
        enemy.vx = dirX * 92;
      } else if (enemy.kind === 'gingerbread_man') {
        // Gingerbread man: brisk, sugar-fueled charger.
        enemy.vx = dirX * 114;
      } else if (enemy.kind === 'pirate_captain') {
        // Pirate captain: slow bruiser who fires musket/cannon shots.
        enemy.vx = dirX * 72;
        if (enemy.aiTimer <= 0) {
          enemy.aiTimer = 2.2;
          let shotDx = center.x - enemyPos.x;
          let shotDy = center.y - enemyPos.y;
          const shotDistance = Math.hypot(shotDx, shotDy);
          if (shotDistance > 1e-6) {
            shotDx /= shotDistance;
            shotDy /= shotDistance;
          } else {
            shotDx = enemy.facing;
            shotDy = 0;
          }
          state.projectiles.push({
            id: state.nextEntityId,
            x: enemyPos.x,
            y: enemyPos.y,
            vx: shotDx * 340,
            vy: shotDy * 340,
            damage: 26,
            fromPlayer: false,
            life: 3.0,
            kind: 'fireball',
            color: '#f59e0b',
          });
          state.nextEntityId += 1;
          callbacks?.onSpawnParticle?.(enemyPos.x, enemyPos.y, '#f59e0b', 7);
        }
      } else {
        // Zombie: walk towards the player and hop when a wall blocks the way.
        enemy.vx = dirX * 68;
      }

      if (!jumped) {
        enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
      }
      const intendedVx = enemy.vx;
      const beforeX = enemy.x;
      moveWithCollision(world, enemy, dt);
      const hopsObstacles =
        enemy.kind === 'zombie' ||
        enemy.kind === 'blood_zombie' ||
        enemy.kind === 'goblin_warrior' ||
        enemy.kind === 'goblin_sorcerer' ||
        enemy.kind === 'pirate_corsair' ||
        enemy.kind === 'pirate_captain' ||
        enemy.kind === 'scarecrow' ||
        enemy.kind === 'gingerbread_man';
      if (
        hopsObstacles &&
        intendedVx !== 0 &&
        enemy.onGround &&
        Math.abs(enemy.x - beforeX) < 0.01
      ) {
        enemy.vy = -300;
        enemy.onGround = false;
      }
    }

    if (
      !player.dead &&
      !neutralSlime &&
      rectsOverlap(
        enemy.x,
        enemy.y,
        enemy.width,
        enemy.height,
        player.x,
        player.y,
        player.width,
        player.height,
      )
    ) {
      const knockback = center.x < enemyPos.x ? -210 : 210;
      damagePlayer(state, enemy.damage, knockback, callbacks);
    }
  }
}

export function performMeleeAttack(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || player.useCooldown > 0) {
    return false;
  }

  const selected = player.inventory[player.selectedSlot];
  const item = selected ? ITEMS[selected.itemId] : null;
  if (!item || (item.category !== 'weapon' && item.category !== 'pickaxe')) {
    return false;
  }

  const center = playerCenter(player);
  if (targetWorldX < center.x - 0.01) {
    player.facing = -1;
  } else if (targetWorldX > center.x + 0.01) {
    player.facing = 1;
  }

  const eff = getEffectiveWeaponStats(player);
  const classStats = computePlayerClassStats(player);
  const scaledDamage = (base: number): number =>
    Math.max(
      1,
      Math.round(base * eff.damageMultiplier * classStats.meleeDamageMult),
    );
  const swingDuration = eff.swingDuration;
  player.swingDuration = swingDuration;
  player.swingTimer = swingDuration;
  player.useCooldown = swingDuration;
  player.swingAngle = Math.atan2(targetWorldY - center.y, targetWorldX - center.x);

  callbacks?.onSwing?.();

  const shoulderX = player.x + player.width / 2 + player.facing * 2;
  const shoulderY = player.y + 11;
  const rawAimX = targetWorldX - shoulderX;
  const rawAimY = targetWorldY - shoulderY;
  const aimAngle =
    Math.abs(rawAimX) < 1e-6 && Math.abs(rawAimY) < 1e-6
      ? player.facing === 1
        ? 0
        : Math.PI
      : Math.atan2(rawAimY, rawAimX);

  if (isAimedWeaponItem(item.id)) {
    // Point-first weapons kick the arm back along the aim line.
    player.recoilTimer = 0.12;
    player.recoilDuration = 0.12;
    player.aimAngle = aimAngle;
  } else {
    // Melee blades leave a crisp three-band elemental crescent behind.
    const arcs = state.slashArcs ?? (state.slashArcs = []);
    arcs.push(
      createSlashArcEffect(shoulderX, shoulderY, player.facing, item.id, aimAngle),
    );
    if (arcs.length > 16) {
      arcs.splice(0, arcs.length - 16);
    }

    const palette = SLASH_PALETTES[resolveWeaponSlashElement(item.id)];
    const slashParticles = state.particles;
    for (let index = 0; index < 4; index += 1) {
      const arcAngle = aimAngle + (index - 1.5) * 0.26;
      const radius = 18 + index * 5;
      const life = 0.3 + Math.random() * 0.18;
      slashParticles.push({
        x: shoulderX + Math.cos(arcAngle) * radius,
        y: shoulderY + Math.sin(arcAngle) * radius,
        vx: Math.cos(arcAngle) * (70 + index * 18),
        vy: Math.sin(arcAngle) * (70 + index * 18) - 18,
        color: index % 2 === 0 ? palette.main : palette.core,
        size: index % 2 === 0 ? 4 : 2,
        life,
        maxLife: life,
        gravity: 55,
        drag: 0.9,
        emitsLight: true,
      });
    }
    if (slashParticles.length > 520) {
      slashParticles.splice(0, slashParticles.length - 520);
    }
  }

  // Pre-hardmode melee weapons: flashy swing particle trails only (no ranged sword beams)
  if (item.id === 'ice_blade') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (20 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#38bdf8', 3);
      callbacks?.onSpawnParticle?.(px, py, '#e0f2fe', 2);
    }
    let boltDx = targetWorldX - center.x;
    let boltDy = targetWorldY - center.y;
    const boltDistance = Math.hypot(boltDx, boltDy);
    if (boltDistance > 1e-6) {
      boltDx /= boltDistance;
      boltDy /= boltDistance;
    } else {
      boltDx = player.facing;
      boltDy = 0;
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 14,
      y: center.y - 2,
      vx: boltDx * 450,
      vy: boltDy * 450,
      damage: scaledDamage(30),
      fromPlayer: true,
      life: 1.45,
      kind: 'ice_bolt',
      color: '#38bdf8',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'starfury') {
    const dir = targetWorldX >= center.x ? 1 : -1;
    for (const step of [-0.55, -0.2, 0.15, 0.5]) {
      const px = center.x + dir * (18 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#f472b6', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fde047', 2);
    }

    const spawnX = targetWorldX - dir * 90;
    const spawnY = targetWorldY - 260;
    const starDx = targetWorldX - spawnX;
    const starDy = targetWorldY - spawnY;
    const starDistance = Math.hypot(starDx, starDy);
    state.projectiles.push({
      id: state.nextEntityId,
      x: spawnX,
      y: spawnY,
      vx: (starDx / starDistance) * 640,
      vy: (starDy / starDistance) * 640,
      damage: scaledDamage(52),
      fromPlayer: true,
      life: 1.4,
      kind: 'starfury_star',
      color: '#f472b6',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'blade_of_grass') {
    for (const step of [-0.65, -0.25, 0.15, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#22c55e', 3);
      callbacks?.onSpawnParticle?.(px, py, '#bef264', 2);
    }
  } else if (item.id === 'mandible_blade') {
    for (const step of [-0.55, -0.15, 0.25, 0.6]) {
      const px = center.x + player.facing * (18 + Math.cos(step) * 20);
      const py = center.y + Math.sin(step) * 20;
      callbacks?.onSpawnParticle?.(px, py, '#f59e0b', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fef08a', 2);
    }
  } else if (item.id === 'demonite_sword') {
    for (const step of [-0.55, -0.2, 0.15, 0.45]) {
      const px = center.x + player.facing * (18 + Math.cos(step) * 20);
      const py = center.y + Math.sin(step) * 20;
      callbacks?.onSpawnParticle?.(px, py, '#a855f7', 3);
      callbacks?.onSpawnParticle?.(px, py, '#e9d5ff', 2);
    }
  } else if (item.id === 'molten_sword') {
    for (const step of [-0.6, -0.25, 0.1, 0.45]) {
      const px = center.x + player.facing * (20 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#ef4444', 3);
      callbacks?.onSpawnParticle?.(px, py, '#f97316', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fde047', 2);
    }
  } else if (item.id === 'demonite_pickaxe') {
    callbacks?.onSpawnParticle?.(
      center.x + player.facing * 16,
      center.y - 2,
      '#c084fc',
      5,
    );
  } else if (item.id === 'mythril_sword') {
    for (const step of [-0.55, -0.2, 0.15, 0.45]) {
      const px = center.x + player.facing * (20 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#14b8a6', 3);
      callbacks?.onSpawnParticle?.(px, py, '#ccfbf1', 2);
    }
  } else if (item.id === 'excalibur') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#facc15', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fef9c3', 2);
    }
    const beamDx = targetWorldX - center.x;
    const beamDy = targetWorldY - center.y;
    const beamDist = Math.hypot(beamDx, beamDy);
    const bvx = beamDist > 1e-4 ? (beamDx / beamDist) * 460 : player.facing * 460;
    const bvy = beamDist > 1e-4 ? (beamDy / beamDist) * 460 : 0;
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 14,
      y: center.y - 2,
      vx: bvx,
      vy: bvy,
      damage: scaledDamage(34),
      fromPlayer: true,
      life: 1.4,
      kind: 'excalibur_beam',
      color: '#fde047',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'terra_blade') {
    for (const step of [-0.65, -0.25, 0.15, 0.55]) {
      const px = center.x + player.facing * (24 + Math.cos(step) * 26);
      const py = center.y + Math.sin(step) * 26;
      callbacks?.onSpawnParticle?.(px, py, '#10b981', 3);
      callbacks?.onSpawnParticle?.(px, py, '#a7f3d0', 2);
      callbacks?.onSpawnParticle?.(px, py, '#fef08a', 1);
    }
    const beamDx = targetWorldX - center.x;
    const beamDy = targetWorldY - center.y;
    const beamDist = Math.hypot(beamDx, beamDy);
    const bvx = beamDist > 1e-4 ? (beamDx / beamDist) * 540 : player.facing * 540;
    const bvy = beamDist > 1e-4 ? (beamDy / beamDist) * 540 : 0;
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 16,
      y: center.y - 2,
      vx: bvx,
      vy: bvy,
      damage: scaledDamage(50),
      fromPlayer: true,
      life: 1.6,
      kind: 'terra_beam',
      color: '#34d399',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'terraprisma') {
    // Terraprisma: each swing releases twin piercing rainbow aether lances.
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (24 + Math.cos(step) * 26);
      const py = center.y + Math.sin(step) * 26;
      callbacks?.onSpawnParticle?.(px, py, '#fef08a', 3);
      callbacks?.onSpawnParticle?.(px, py, '#f472b6', 2);
      callbacks?.onSpawnParticle?.(px, py, '#a5f3fc', 1);
    }
    for (const offset of [-0.05, 0.05]) {
      const lanceAngle = aimAngle + offset;
      const lance: PiercingProjectile = {
        id: state.nextEntityId,
        x: center.x + player.facing * 18,
        y: center.y - 2,
        vx: Math.cos(lanceAngle) * 620,
        vy: Math.sin(lanceAngle) * 620,
        damage: scaledDamage(118),
        fromPlayer: true,
        life: 1.4,
        kind: 'ethereal_lance',
        pierce: 4,
        color: '#fef08a',
      };
      state.projectiles.push(lance);
      state.nextEntityId += 1;
    }
  } else if (item.id === 'zenith') {
    for (const step of [-0.7, -0.3, 0.1, 0.5]) {
      const px = center.x + player.facing * (26 + Math.cos(step) * 28);
      const py = center.y + Math.sin(step) * 28;
      callbacks?.onSpawnParticle?.(px, py, '#38bdf8', 3);
      callbacks?.onSpawnParticle?.(px, py, '#c084fc', 2);
      callbacks?.onSpawnParticle?.(px, py, '#34d399', 2);
    }
    spawnZenithVolley(state, targetWorldX, targetWorldY);
  } else if (item.id === 'seedler') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (24 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#22c55e', 3);
      callbacks?.onSpawnParticle?.(px, py, '#f472b6', 2);
    }
    const dxN = targetWorldX - center.x;
    const dyN = targetWorldY - center.y;
    const distN = Math.hypot(dxN, dyN);
    const nvx = distN > 1e-4 ? (dxN / distN) * 470 : player.facing * 470;
    const nvy = distN > 1e-4 ? (dyN / distN) * 470 : 0;
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 16,
      y: center.y - 2,
      vx: nvx,
      vy: nvy,
      damage: scaledDamage(54),
      fromPlayer: true,
      life: 0.95,
      kind: 'seedler_nut',
      color: '#4ade80',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'vampire_knives') {
    for (const step of [-0.5, -0.2, 0.2, 0.5]) {
      const px = center.x + player.facing * (16 + Math.cos(step) * 20);
      const py = center.y + Math.sin(step) * 20;
      callbacks?.onSpawnParticle?.(px, py, '#ef4444', 3);
    }
    for (const offset of [-0.22, -0.07, 0.07, 0.22]) {
      const knifeAngle = aimAngle + offset;
      state.projectiles.push({
        id: state.nextEntityId,
        x: center.x + player.facing * 14,
        y: center.y - 2,
        vx: Math.cos(knifeAngle) * 520,
        vy: Math.sin(knifeAngle) * 520,
        damage: scaledDamage(26),
        fromPlayer: true,
        life: 0.9,
        kind: 'vampire_knife',
        color: '#ef4444',
      });
      state.nextEntityId += 1;
    }
  } else if (item.id === 'shadowflame_knife') {
    for (const step of [-0.5, -0.15, 0.2, 0.5]) {
      const px = center.x + player.facing * (18 + Math.cos(step) * 20);
      const py = center.y + Math.sin(step) * 20;
      callbacks?.onSpawnParticle?.(px, py, '#a855f7', 3);
      callbacks?.onSpawnParticle?.(px, py, '#e9d5ff', 2);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 14,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 560,
      vy: Math.sin(aimAngle) * 560,
      damage: scaledDamage(38),
      fromPlayer: true,
      life: 1.3,
      kind: 'shadowflame_dagger',
      color: '#a855f7',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'death_sickle') {
    // Death Sickle: the melee arc also releases a piercing purple scythe wave.
    for (const step of [-0.55, -0.18, 0.18, 0.55]) {
      const px = center.x + player.facing * (20 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#c084fc', 3);
      callbacks?.onSpawnParticle?.(px, py, '#e9d5ff', 2);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 16,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 520,
      vy: Math.sin(aimAngle) * 520,
      damage: scaledDamage(64),
      fromPlayer: true,
      life: 1.5,
      kind: 'shadowflame_dagger',
      color: '#c084fc',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'horseman_blade') {
    // Horseman's Blade: the swing also hurls a homing fiery pumpkin head.
    for (const step of [-0.55, -0.15, 0.2, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#f97316', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fde047', 2);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 16,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 420,
      vy: Math.sin(aimAngle) * 420,
      damage: scaledDamage(76),
      fromPlayer: true,
      life: 2.0,
      kind: 'fireball',
      homing: true,
      color: '#f97316',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'influx_waver') {
    for (const step of [-0.55, -0.2, 0.15, 0.5]) {
      const px = center.x + player.facing * (20 + Math.cos(step) * 22);
      const py = center.y + Math.sin(step) * 22;
      callbacks?.onSpawnParticle?.(px, py, '#06b6d4', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fde047', 2);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 16,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 620,
      vy: Math.sin(aimAngle) * 620,
      damage: scaledDamage(68),
      fromPlayer: true,
      life: 1.5,
      kind: 'influx_beam',
      color: '#06b6d4',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'solar_eruption') {
    for (const step of [-0.65, -0.25, 0.15, 0.55]) {
      const px = center.x + player.facing * (24 + Math.cos(step) * 26);
      const py = center.y + Math.sin(step) * 26;
      callbacks?.onSpawnParticle?.(px, py, '#f97316', 3);
      callbacks?.onSpawnParticle?.(px, py, '#fde047', 2);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 18,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 620,
      vy: Math.sin(aimAngle) * 620,
      damage: scaledDamage(78),
      fromPlayer: true,
      life: 0.45,
      kind: 'solar_flare',
      color: '#f97316',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'vortex_beater') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#14b8a6', 3);
    }
    for (const offset of [-0.04, 0.04]) {
      const bulletAngle = aimAngle + offset;
      state.projectiles.push({
        id: state.nextEntityId,
        x: center.x + player.facing * 16,
        y: center.y - 2,
        vx: Math.cos(bulletAngle) * 680,
        vy: Math.sin(bulletAngle) * 680,
        damage: scaledDamage(46),
        fromPlayer: true,
        life: 1.1,
        kind: 'vortex_bullet',
        color: '#14b8a6',
      });
      state.nextEntityId += 1;
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 14,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 460,
      vy: Math.sin(aimAngle) * 460,
      damage: scaledDamage(72),
      fromPlayer: true,
      life: 1.8,
      kind: 'vortex_rocket',
      color: '#5eead4',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'nebula_arcanum') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#e879f9', 3);
    }
    state.projectiles.push({
      id: state.nextEntityId,
      x: center.x + player.facing * 18,
      y: center.y - 2,
      vx: Math.cos(aimAngle) * 240,
      vy: Math.sin(aimAngle) * 240,
      damage: scaledDamage(64),
      fromPlayer: true,
      life: 2.6,
      kind: 'nebula_orb',
      color: '#e879f9',
    });
    state.nextEntityId += 1;
  } else if (item.id === 'phantasm') {
    for (const step of [-0.6, -0.2, 0.2, 0.55]) {
      const px = center.x + player.facing * (22 + Math.cos(step) * 24);
      const py = center.y + Math.sin(step) * 24;
      callbacks?.onSpawnParticle?.(px, py, '#22d3ee', 3);
    }
    for (const offset of [-0.14, -0.045, 0.045, 0.14]) {
      const arrowAngle = aimAngle + offset;
      state.projectiles.push({
        id: state.nextEntityId,
        x: center.x + player.facing * 16,
        y: center.y - 2,
        vx: Math.cos(arrowAngle) * 640,
        vy: Math.sin(arrowAngle) * 640,
        damage: scaledDamage(48),
        fromPlayer: true,
        life: 1.3,
        kind: 'vortex_bullet',
        color: '#22d3ee',
      });
      state.nextEntityId += 1;
    }
  }

  const range = item.range ?? 48;
  const verticalHalf = Math.max(26, player.height / 2 + 12);
  const minX = player.facing === 1 ? center.x : center.x - range;
  const maxX = player.facing === 1 ? center.x + range : center.x;
  const minY = center.y - verticalHalf;
  const maxY = center.y + verticalHalf;
  const damage = Math.max(
    1,
    Math.round(eff.damage * classStats.meleeDamageMult),
  );

  // Cavern props: swings smash cave pots and shred cobwebs within reach.
  const minPropTx = Math.max(0, Math.floor(minX / TILE_SIZE));
  const maxPropTx = Math.min(state.world.width - 1, Math.floor(maxX / TILE_SIZE));
  const minPropTy = Math.max(0, Math.floor(minY / TILE_SIZE));
  const maxPropTy = Math.min(state.world.height - 1, Math.floor(maxY / TILE_SIZE));
  for (let ty = minPropTy; ty <= maxPropTy; ty += 1) {
    for (let tx = minPropTx; tx <= maxPropTx; tx += 1) {
      const tile = getTile(state.world, tx, ty);
      if (tile === TileType.CavePot) {
        breakCavePot(state, tx, ty, callbacks);
      } else if (tile === TileType.Cobweb) {
        setTile(state.world, tx, ty, TileType.Air);
        spawnLoot(
          state,
          tx * TILE_SIZE + TILE_SIZE / 2,
          ty * TILE_SIZE + TILE_SIZE / 2,
          'cobweb',
          1,
          callbacks,
        );
      }
    }
  }

  // Melee swings can strike the celestial monoliths directly (44x96 hitbox).
  const lunarPillars = state.lunarEvent?.pillars;
  if (lunarPillars) {
    for (const pillar of lunarPillars) {
      if (!pillar.alive) {
        continue;
      }
      if (
        rectsOverlap(
          minX,
          minY,
          maxX - minX,
          maxY - minY,
          pillar.x,
          pillar.y,
          44,
          96,
        )
      ) {
        damagePillar(state, pillar, damage, callbacks);
      }
    }
  }

  if (
    state.boss.active &&
    circleIntersectsRect(
      state.boss.x,
      state.boss.y,
      state.boss.radius + 8,
      minX,
      minY,
      maxX - minX,
      maxY - minY,
    )
  ) {
    damageBoss(state, damage, callbacks);
  }

  const kingSlime = state.kingSlime;
  if (
    kingSlime?.active &&
    circleIntersectsRect(
      kingSlime.x,
      kingSlime.y,
      kingSlime.radius + 8,
      minX,
      minY,
      maxX - minX,
      maxY - minY,
    )
  ) {
    damageKingSlime(state, damage, callbacks);
  }

  const skeletron = state.skeletron;
  if (skeletron?.active) {
    const hitRectWidth = maxX - minX;
    const hitRectHeight = maxY - minY;
    if (
      circleIntersectsRect(
        skeletron.x,
        skeletron.y,
        skeletron.radius + 8,
        minX,
        minY,
        hitRectWidth,
        hitRectHeight,
      )
    ) {
      damageSkeletronPart(state, 'head', damage, callbacks);
    }
    for (let handIndex = 0; handIndex < skeletron.hands.length; handIndex += 1) {
      const hand = skeletron.hands[handIndex];
      if (
        !hand.alive ||
        !circleIntersectsRect(
          hand.x,
          hand.y,
          hand.radius + 8,
          minX,
          minY,
          hitRectWidth,
          hitRectHeight,
        )
      ) {
        continue;
      }
      damageSkeletronPart(
        state,
        hand.side === -1 ? 'left' : 'right',
        damage,
        callbacks,
      );
    }
  }

  const wall = state.wallBoss;
  if (
    wall?.active &&
    rectsOverlap(
      minX,
      minY,
      maxX - minX,
      maxY - minY,
      wall.x - 36,
      wall.topY,
      72,
      wall.bottomY - wall.topY,
    )
  ) {
    damageWallBoss(state, damage, callbacks);
  }

  const twins = state.twinsBoss;
  if (twins?.active) {
    for (const eye of [twins.retinazer, twins.spazmatism] as const) {
      if (
        eye.alive &&
        circleIntersectsRect(
          eye.x,
          eye.y,
          eye.radius + 8,
          minX,
          minY,
          maxX - minX,
          maxY - minY,
        )
      ) {
        damageTwinEye(state, eye.id, damage, callbacks);
      }
    }
  }

  const destroyer = state.destroyerBoss;
  if (destroyer?.active) {
    for (let sIdx = 0; sIdx < destroyer.segments.length; sIdx += 1) {
      const seg = destroyer.segments[sIdx];
      if (
        circleIntersectsRect(seg.x, seg.y, seg.radius + 6, minX, minY, maxX - minX, maxY - minY)
      ) {
        damageDestroyer(state, sIdx, damage, callbacks);
        break;
      }
    }
    for (let pIdx = destroyer.probes.length - 1; pIdx >= 0; pIdx -= 1) {
      const probe = destroyer.probes[pIdx];
      if (
        circleIntersectsRect(probe.x, probe.y, probe.radius + 6, minX, minY, maxX - minX, maxY - minY)
      ) {
        damageDestroyerProbe(state, pIdx, damage, callbacks);
      }
    }
  }

  const prime = state.skeletronPrime;
  if (prime?.active) {
    if (
      circleIntersectsRect(prime.x, prime.y, prime.radius + 8, minX, minY, maxX - minX, maxY - minY)
    ) {
      damageSkeletronPrimePart(state, 'head', damage, callbacks);
    }
    for (const limb of prime.limbs) {
      if (
        limb.alive &&
        circleIntersectsRect(limb.x, limb.y, limb.radius + 6, minX, minY, maxX - minX, maxY - minY)
      ) {
        damageSkeletronPrimePart(state, limb.kind, damage, callbacks);
      }
    }
  }

  const moonLord = state.moonLord;
  if (moonLord?.active) {
    for (const part of [
      moonLord.leftHand,
      moonLord.rightHand,
      moonLord.forehead,
      moonLord.core,
    ] as const) {
      if (
        part.alive &&
        part.open &&
        circleIntersectsRect(part.x, part.y, part.radius + 8, minX, minY, maxX - minX, maxY - minY)
      ) {
        damageMoonLordPart(state, part.id, damage, callbacks);
      }
    }
  }

  const queenBee = state.queenBee;
  if (
    queenBee?.active &&
    circleIntersectsRect(
      queenBee.x,
      queenBee.y,
      queenBee.radius + 8,
      minX,
      minY,
      maxX - minX,
      maxY - minY,
    )
  ) {
    damageQueenBee(state, damage, callbacks);
  }

  const plantera = state.plantera;
  if (plantera?.active) {
    if (
      circleIntersectsRect(
        plantera.x,
        plantera.y,
        plantera.radius + 8,
        minX,
        minY,
        maxX - minX,
        maxY - minY,
      )
    ) {
      damagePlantera(state, damage, callbacks);
    }
    for (let tIdx = 0; tIdx < plantera.tentacles.length; tIdx += 1) {
      const tent = plantera.tentacles[tIdx];
      if (
        tent.alive &&
        circleIntersectsRect(tent.x, tent.y, tent.radius + 6, minX, minY, maxX - minX, maxY - minY)
      ) {
        damagePlanteraTentacle(state, tIdx, damage, callbacks);
      }
    }
  }

  // v2.22.0 Brain of Cthulhu: phase 1 redirects hits to the nearest Creeper,
  // phase 2 lets the blade bite into the exposed core.
  const brain = state.brainBoss;
  if (brain?.active) {
    if (brain.phase === 1) {
      for (const creeper of brain.creepers) {
        if (
          creeper.alive &&
          circleIntersectsRect(
            creeper.x,
            creeper.y,
            creeper.radius + 6,
            minX,
            minY,
            maxX - minX,
            maxY - minY,
          )
        ) {
          damageBrainOfCthulhu(
            state,
            damage,
            creeper.x,
            creeper.y,
            callbacks,
          );
        }
      }
    } else if (
      circleIntersectsRect(
        brain.x,
        brain.y,
        brain.radius + 8,
        minX,
        minY,
        maxX - minX,
        maxY - minY,
      )
    ) {
      damageBrainOfCthulhu(state, damage, brain.x, brain.y, callbacks);
    }
  }

  // v2.13.0 boss weapons: a melee arc reaches every extra boss inside its swing.
  const attackCenterX = (minX + maxX) / 2;
  const attackCenterY = (minY + maxY) / 2;
  const hitRadius = Math.max((maxX - minX) / 2, (maxY - minY) / 2);
  damageExtraBossesAtCircle(
    state,
    attackCenterX,
    attackCenterY,
    hitRadius,
    damage,
    callbacks ?? {},
  );

  const worm = state.wormBoss;
  if (worm?.active) {
    let segmentHits = 0;
    let segmentIndex = 0;
    while (segmentIndex < worm.segments.length && segmentHits < 2) {
      const segment = worm.segments[segmentIndex];
      if (
        !circleIntersectsRect(
          segment.x,
          segment.y,
          segment.radius,
          minX,
          minY,
          maxX - minX,
          maxY - minY,
        )
      ) {
        segmentIndex += 1;
        continue;
      }

      if (damageWormSegment(state, segmentIndex, damage, callbacks)) {
        segmentHits += 1;
      }
      if (worm.segments[segmentIndex] === segment) {
        segmentIndex += 1;
      }
    }
  }

  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    if (enemy.invulnTimer > 0) {
      continue;
    }
    if (
      !rectsOverlap(
        minX,
        minY,
        maxX - minX,
        maxY - minY,
        enemy.x,
        enemy.y,
        enemy.width,
        enemy.height,
      )
    ) {
      continue;
    }

    hurtEnemy(
      state,
      enemy,
      damage,
      player.facing * 220,
      callbacks,
      undefined,
      Math.min(1, eff.critChance + classStats.meleeCritBonus),
    );
  }

  return true;
}

export function fireBow(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || player.useCooldown > 0) {
    return false;
  }

  const selected = player.inventory[player.selectedSlot];
  const item = selected ? ITEMS[selected.itemId] : null;
  if (!item || item.category !== 'bow') {
    return false;
  }

  const classStats = computePlayerClassStats(player);
  const ammo = consumeBestAmmo(player, 'arrow', classStats.ammoSaveChance);
  if (!ammo) {
    callbacks?.onStatusMessage?.('箭矢不足，请在工作台合成木箭');
    return false;
  }

  const center = playerCenter(player);
  let dx = targetWorldX - center.x;
  let dy = targetWorldY - center.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy);
  const eff = getEffectiveWeaponStats(player);
  const isDemonBow = item.id === 'demonite_bow';
  const isMoltenBow = item.id === 'molten_bow';
  const baseSpeed = isMoltenBow ? 620 : isDemonBow ? 580 : PROJECTILE_SPEED;
  const speed = baseSpeed * ammo.speedMult;
  const vx = (dx / distance) * speed;
  const vy = (dy / distance) * speed;

  if (Math.abs(dx) > 0.01) {
    player.facing = dx < 0 ? -1 : 1;
  }
  const swingDuration = eff.swingDuration;
  player.swingDuration = swingDuration;
  player.swingTimer = swingDuration;
  player.useCooldown = swingDuration;
  player.swingAngle = Math.atan2(dy, dx);

  const projectile: ProjectileEntity = {
    id: state.nextEntityId,
    x: center.x,
    y: center.y,
    vx,
    vy,
    damage: Math.max(
      1,
      Math.round((eff.damage + ammo.damageBonus) * classStats.rangedDamageMult),
    ),
    fromPlayer: true,
    life: PROJECTILE_LIFE,
    kind: isMoltenBow && ammo.itemId === 'arrow' ? 'hell_arrow' : ammo.projectileKind,
    color: ammo.color,
    pierceLeft: ammo.pierceCount,
    homing: ammo.homing,
    appliesIchor: ammo.appliesIchor,
    ammoItemId: ammo.itemId,
  };
  state.nextEntityId += 1;
  state.projectiles.push(projectile);
  if (isMoltenBow) {
    callbacks?.onSpawnParticle?.(center.x + player.facing * 10, center.y, '#fb923c', 8);
  } else if (isDemonBow) {
    callbacks?.onSpawnParticle?.(center.x + player.facing * 10, center.y, '#c084fc', 6);
  }
  callbacks?.onBow?.();
  return true;
}

export function castMagicWeapon(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || player.useCooldown > 0) {
    return false;
  }

  const selected = player.inventory[player.selectedSlot];
  const item = selected ? ITEMS[selected.itemId] : null;
  if (!item || item.category !== 'magic') {
    return false;
  }

  const baseEff = getEffectiveWeaponStats(player);
  const classStats = computePlayerClassStats(player);
  // Fold the class magic multiplier and mana-cost reduction into the effective
  // stats so every spell branch below inherits them consistently.
  const eff = {
    ...baseEff,
    damage: Math.max(1, Math.round(baseEff.damage * classStats.magicDamageMult)),
    manaCost: Math.max(0, Math.round(baseEff.manaCost * classStats.manaCostMult)),
  };
  const mana = player.mana ?? PLAYER_BASE_MAX_MANA;
  const cost = eff.manaCost;
  if (mana < cost) {
    callbacks?.onStatusMessage?.('魔力不足！');
    return false;
  }

  const center = playerCenter(player);
  let dx = targetWorldX - center.x;
  let dy = targetWorldY - center.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy);
  if (item.id === 'bee_gun') {
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const baseAngle = Math.atan2(dy, dx);
    player.swingAngle = baseAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    for (const spread of [-0.18, 0, 0.18]) {
      const ang = baseAngle + spread;
      state.projectiles.push({
        id: state.nextEntityId,
        x: center.x + player.facing * 10,
        y: center.y - 2,
        vx: Math.cos(ang) * 320,
        vy: Math.sin(ang) * 320,
        damage: eff.damage,
        fromPlayer: true,
        life: 3.2,
        kind: 'homing_bee',
        homing: true,
        color: '#facc15',
      });
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(center.x + player.facing * 12, center.y - 2, '#facc15', 8);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'cursed_flames_tome') {
    // Hardmode corruption spellbook: a bouncing, piercing cursed fireball.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    player.swingAngle = Math.atan2(dy, dx);
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    const spawnX = center.x + player.facing * 14;
    const spawnY = center.y - 2;
    const fireball: BouncingFireballProjectile = {
      id: state.nextEntityId,
      x: spawnX,
      y: spawnY,
      vx: (dx / distance) * 310,
      vy: (dy / distance) * 310,
      damage: eff.damage,
      fromPlayer: true,
      life: 2.6,
      kind: 'cursed_fireball',
      color: '#84cc16',
      pierce: 2,
      gravity: 220,
      bounces: 3,
    };
    state.nextEntityId += 1;
    state.projectiles.push(fireball);
    spawnCursedFlameDust(state, spawnX, spawnY, 10);
    callbacks?.onSpawnParticle?.(spawnX, spawnY, '#bef264', 6);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'blizzard_staff') {
    // Blizzard Staff: three rapid frost shards rain down from high above.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    player.swingAngle = Math.atan2(dy, dx);
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    for (let index = 0; index < 3; index += 1) {
      const spawnX = targetWorldX + (index - 1) * 28;
      const spawnY = targetWorldY - 260;
      state.projectiles.push({
        id: state.nextEntityId,
        x: spawnX,
        y: spawnY,
        vx: 0,
        vy: 440,
        damage: eff.damage,
        fromPlayer: true,
        life: 1.2,
        kind: 'ice_bolt',
        color: '#7dd3fc',
      });
      state.nextEntityId += 1;
      callbacks?.onSpawnParticle?.(spawnX, spawnY, '#7dd3fc', 5);
    }
    callbacks?.onSpawnParticle?.(targetWorldX, targetWorldY, '#e0f2fe', 8);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'blade_staff') {
    // Blade Staff: a fanned volley of three fast, armour-piercing daggers.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const baseAngle = Math.atan2(dy, dx);
    player.swingAngle = baseAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    for (const spread of [-0.16, 0, 0.16]) {
      const daggerAngle = baseAngle + spread;
      const dagger: PiercingProjectile = {
        id: state.nextEntityId,
        x: center.x + player.facing * 14,
        y: center.y - 2,
        vx: Math.cos(daggerAngle) * 540,
        vy: Math.sin(daggerAngle) * 540,
        damage: eff.damage,
        fromPlayer: true,
        life: 1.5,
        kind: 'enchanted_dagger',
        pierce: 3,
        color: '#f472b6',
      };
      state.projectiles.push(dagger);
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(center.x + player.facing * 14, center.y - 2, '#f472b6', 10);
    callbacks?.onSpawnParticle?.(center.x + player.facing * 14, center.y - 2, '#fce7f3', 5);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'razorblade_typhoon') {
    // Razorblade Typhoon: twin homing water-blade cyclones.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const baseAngle = Math.atan2(dy, dx);
    player.swingAngle = baseAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    for (const spread of [-0.12, 0.12]) {
      const bladeAngle = baseAngle + spread;
      const blade: PiercingProjectile = {
        id: state.nextEntityId,
        x: center.x + player.facing * 14,
        y: center.y - 2,
        vx: Math.cos(bladeAngle) * 380,
        vy: Math.sin(bladeAngle) * 380,
        damage: eff.damage,
        fromPlayer: true,
        life: 2.4,
        kind: 'typhoon_blade',
        pierce: 4,
        homing: true,
        color: '#22d3ee',
      };
      state.projectiles.push(blade);
      state.nextEntityId += 1;
    }
    callbacks?.onSpawnParticle?.(center.x + player.facing * 14, center.y - 2, '#22d3ee', 10);
    callbacks?.onSpawnParticle?.(center.x + player.facing * 14, center.y - 2, '#a5f3fc', 6);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'nightglow') {
    // Nightglow: four rainbow star bolts that curve toward nearby foes.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const baseAngle = Math.atan2(dy, dx);
    player.swingAngle = baseAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    for (const spread of [-0.24, -0.08, 0.08, 0.24]) {
      const boltAngle = baseAngle + spread;
      const bolt: PiercingProjectile = {
        id: state.nextEntityId,
        x: center.x + player.facing * 12,
        y: center.y - 2,
        vx: Math.cos(boltAngle) * 350,
        vy: Math.sin(boltAngle) * 350,
        damage: eff.damage,
        fromPlayer: true,
        life: 2.4,
        kind: 'nightglow_bolt',
        pierce: 2,
        homing: true,
        color: '#c084fc',
      };
      state.projectiles.push(bolt);
      state.nextEntityId += 1;
    }
    for (const tint of ['#c084fc', '#22d3ee', '#fef08a', '#f472b6']) {
      callbacks?.onSpawnParticle?.(center.x + player.facing * 12, center.y - 2, tint, 3);
    }
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'crystal_storm') {
    // Crystal Storm: one high-rate shard per cast, slightly scattered.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const shardAngle = Math.atan2(dy, dx) + (Math.random() * 2 - 1) * 0.14;
    player.swingAngle = shardAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    const shardX = center.x + player.facing * 14;
    const shardY = center.y - 2;
    const shard: BouncingFireballProjectile = {
      id: state.nextEntityId,
      x: shardX,
      y: shardY,
      vx: Math.cos(shardAngle) * 520,
      vy: Math.sin(shardAngle) * 520,
      damage: eff.damage,
      fromPlayer: true,
      life: 1.5,
      kind: 'crystal_shard_bolt',
      color: '#ec4899',
      gravity: 95,
      bounces: 3,
    };
    state.nextEntityId += 1;
    state.projectiles.push(shard);
    callbacks?.onSpawnParticle?.(shardX, shardY, '#ec4899', 8);
    callbacks?.onSpawnParticle?.(shardX, shardY, '#38bdf8', 5);
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'rainbow_rod') {
    // Rainbow Rod: one strong homing prismatic bolt trailing star dust.
    player.mana = mana - cost;
    const swingDuration = eff.swingDuration;
    player.swingDuration = swingDuration;
    player.swingTimer = swingDuration;
    player.useCooldown = swingDuration;
    const boltAngle = Math.atan2(dy, dx);
    player.swingAngle = boltAngle;
    if (Math.abs(dx) > 0.01) {
      player.facing = dx < 0 ? -1 : 1;
    }
    const boltX = center.x + player.facing * 14;
    const boltY = center.y - 2;
    state.projectiles.push({
      id: state.nextEntityId,
      x: boltX,
      y: boltY,
      vx: Math.cos(boltAngle) * 380,
      vy: Math.sin(boltAngle) * 380,
      damage: eff.damage,
      fromPlayer: true,
      life: 3.2,
      kind: 'rainbow_bolt',
      homing: true,
      color: '#f472b6',
    });
    state.nextEntityId += 1;
    for (const tint of RAINBOW_DUST_COLORS) {
      callbacks?.onSpawnParticle?.(boltX, boltY, tint, 2);
    }
    callbacks?.onBow?.();
    return true;
  }

  if (item.id === 'gem_staff') {
    // Gem Staff owns its mana deduction, cooldown and piercing crystal bolt.
    return fireGemStaff(state, targetWorldX, targetWorldY, callbacks);
  }

  const isSparkWand = item.id === 'spark_wand';
  const speed = isSparkWand ? 380 : 340;

  player.mana = mana - cost;
  const swingDuration = eff.swingDuration;
  player.swingDuration = swingDuration;
  player.swingTimer = swingDuration;
  player.useCooldown = swingDuration;
  player.swingAngle = Math.atan2(dy, dx);
  if (Math.abs(dx) > 0.01) {
    player.facing = dx < 0 ? -1 : 1;
  }

  const projectile: ProjectileEntity = {
    id: state.nextEntityId,
    x: center.x,
    y: center.y,
    vx: (dx / distance) * speed,
    vy: (dy / distance) * speed,
    damage: eff.damage,
    fromPlayer: true,
    life: isSparkWand ? 2.2 : 3.0,
    kind: isSparkWand ? 'fireball' : 'star',
    homing: !isSparkWand,
    color: isSparkWand ? '#fb923c' : '#e879f9',
  };
  state.nextEntityId += 1;
  state.projectiles.push(projectile);
  callbacks?.onSpawnParticle?.(
    center.x + player.facing * 12,
    center.y - 4,
    isSparkWand ? '#fb923c' : '#e879f9',
    8,
  );
  callbacks?.onBow?.();
  return true;
}

export function updateProjectiles(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const world = state.world;

  for (let index = state.projectiles.length - 1; index >= 0; index -= 1) {
    const projectile = state.projectiles[index];
    projectile.life -= dt;
    if (projectile.life <= 0) {
      state.projectiles.splice(index, 1);
      continue;
    }

    const isMagicProjectile =
      projectile.kind === 'fireball' ||
      projectile.kind === 'star' ||
      projectile.kind === 'excalibur_beam' ||
      projectile.kind === 'terra_beam' ||
      projectile.kind === 'zenith_blade' ||
      projectile.kind === 'homing_bee' ||
      projectile.kind === 'seedler_nut' ||
      projectile.kind === 'seedler_shard' ||
      projectile.kind === 'spore_orb' ||
      projectile.kind === 'ice_bolt' ||
      projectile.kind === 'vampire_knife' ||
      projectile.kind === 'shadowflame_dagger' ||
      projectile.kind === 'influx_beam' ||
      projectile.kind === 'minion_laser' ||
      projectile.kind === 'starfury_star' ||
      projectile.kind === 'harpy_feather' ||
      projectile.kind === 'solar_flare' ||
      projectile.kind === 'vortex_bullet' ||
      projectile.kind === 'vortex_rocket' ||
      projectile.kind === 'nebula_orb' ||
      projectile.kind === 'celestial_bolt' ||
      projectile.kind === 'gem_bolt' ||
      projectile.kind === 'cursed_fireball' ||
      projectile.kind === 'ethereal_lance' ||
      projectile.kind === 'enchanted_dagger' ||
      projectile.kind === 'typhoon_blade' ||
      projectile.kind === 'nightglow_bolt' ||
      projectile.kind === 'crystal_shard_bolt' ||
      projectile.kind === 'rainbow_bolt';
    const isPiercing = projectile.kind === 'zenith_blade';
    // Solar flares burn straight through solid terrain and enemy ranks.
    const piercesTerrain = projectile.kind === 'solar_flare';
    // Nebula orbs and solar flares keep travelling after damaging enemies.
    const piercesEnemies =
      projectile.kind === 'solar_flare' ||
      projectile.kind === 'nebula_orb' ||
      projectile.kind === 'shadowflame_dagger';
    // These bolts spend a pierce charge instead of vanishing on contact.
    const hasPierceCharge =
      projectile.kind === 'gem_bolt' ||
      projectile.kind === 'cursed_fireball' ||
      projectile.kind === 'ethereal_lance' ||
      projectile.kind === 'enchanted_dagger' ||
      projectile.kind === 'typhoon_blade' ||
      projectile.kind === 'nightglow_bolt';
    // Straight trap bolts (poison_dart) fly level and never receive gravity.
    if (projectile.fromPlayer && !isMagicProjectile) {
      projectile.vy += GRAVITY * 0.35 * dt;
    } else if (
      !projectile.fromPlayer &&
      (projectile.kind === 'prime_bomb' ||
        projectile.kind === 'thorn_ball' ||
        projectile.kind === 'queen_gel' ||
        projectile.kind === 'sharkron')
    ) {
      const gravityScale =
        projectile.kind === 'queen_gel' || projectile.kind === 'sharkron' ? 0.45 : 0.55;
      projectile.vy += GRAVITY * gravityScale * dt;
    }

    if (!projectile.fromPlayer && projectile.kind === 'fishron_bubble') {
      // Bubbles drift slowly with drag, gently curving toward the player.
      const drag = Math.max(0, 1 - 1.1 * dt);
      projectile.vx *= drag;
      projectile.vy *= drag;
      steerProjectileSlowly(projectile, playerCenter(state.player), dt, 1.2);
    }

    if (projectile.kind === 'prismatic_bolt') {
      // The prismatic bolt unfolds for 0.35s before it begins light tracking.
      const prismatic = projectile as AgingProjectile;
      prismatic.age = (prismatic.age ?? 0) + dt;
      if (!projectile.fromPlayer && prismatic.age > 0.35) {
        steerProjectileSlowly(projectile, playerCenter(state.player), dt, 1.6);
      }
    }

    if (
      projectile.fromPlayer &&
      (projectile.kind === 'vortex_rocket' || projectile.kind === 'nebula_orb')
    ) {
      const celestialTarget = findCelestialHomingTarget(state, projectile);
      if (celestialTarget) {
        steerHomingProjectile(projectile, celestialTarget, dt);
      }
    }

    if (projectile.homing && projectile.fromPlayer) {
      // Chlorophyte bullets only lock on within 280px; other homing shots keep
      // the broader default radius.
      const homingRange =
        projectile.kind === 'chlorophyte_bullet' ? 280 : HOMING_RANGE;
      const target = findHomingTarget(state, projectile, homingRange);
      if (target) {
        steerHomingProjectile(projectile, target, dt);
      }
    }

    if (projectile.fromPlayer && projectile.kind === 'rainbow_bolt') {
      // The Rainbow Rod sheds a light prismatic stardust wake as it flies.
      const trailTimer = (rainbowTrailTimers.get(projectile) ?? 0) - dt;
      if (trailTimer <= 0) {
        spawnRainbowDust(state, projectile.x, projectile.y, 2);
        rainbowTrailTimers.set(projectile, 0.05);
      } else {
        rainbowTrailTimers.set(projectile, trailTimer);
      }
    }

    const distance = Math.hypot(projectile.vx * dt, projectile.vy * dt);
    const steps = Math.max(1, Math.min(10, Math.ceil(distance / 8)));
    const stepDt = dt / steps;
    let destroyed = false;
    let stoppedByTerrain = false;

    for (let step = 0; step < steps && !destroyed; step += 1) {
      if (
        projectile.fromPlayer &&
        (projectile.kind === 'cursed_fireball' ||
          projectile.kind === 'crystal_shard_bolt')
      ) {
        // Gentle arc, then clean solid-tile bounces up to three times.
        const bouncer = projectile as BouncingFireballProjectile;
        const gravity = bouncer.gravity ?? 220;
        bouncer.vy = (bouncer.vy ?? 0) + gravity * stepDt;
      }
      projectile.x += projectile.vx * stepDt;
      projectile.y += projectile.vy * stepDt;

      if (!projectile.fromPlayer) {
        if (
          rectsOverlap(
            projectile.x - 2,
            projectile.y - 2,
            4,
            4,
            state.player.x,
            state.player.y,
            state.player.width,
            state.player.height,
          )
        ) {
          if (projectile.kind === 'poison_dart') {
            // Trap darts are straight, gravity-free bolts: a clean green burst
            // plus a status hint reads clearly even in a dark corridor.
            const hitCenter = playerCenter(state.player);
            callbacks?.onSpawnParticle?.(hitCenter.x, hitCenter.y, '#22c55e', 6);
            callbacks?.onStatusMessage?.('被地下毒镖击中！');
          }
          damagePlayer(
            state,
            projectile.damage,
            projectile.vx >= 0 ? 180 : -180,
            callbacks,
          );
          destroyed = true;
          break;
        }
        continue;
      }

      if (
        projectile.fromPlayer &&
        (projectile.kind === 'cursed_fireball' ||
          projectile.kind === 'crystal_shard_bolt')
      ) {
        const fireTx = Math.floor(projectile.x / TILE_SIZE);
        const fireTy = Math.floor(projectile.y / TILE_SIZE);
        if (TILE_DEFS[getTile(world, fireTx, fireTy)].solid) {
          const bouncer = projectile as BouncingFireballProjectile;
          const previousX = projectile.x - projectile.vx * stepDt;
          const previousY = projectile.y - projectile.vy * stepDt;
          const blockedHorizontally =
            TILE_DEFS[
              getTile(world, Math.floor(previousX / TILE_SIZE), fireTy)
            ].solid;
          const blockedVertically =
            TILE_DEFS[
              getTile(world, fireTx, Math.floor(previousY / TILE_SIZE))
            ].solid;
          if (blockedHorizontally || !blockedVertically) {
            projectile.vx = -projectile.vx;
          }
          if (blockedVertically || !blockedHorizontally) {
            projectile.vy = -projectile.vy;
          }
          projectile.x = previousX;
          projectile.y = previousY;
          bouncer.bounces = (bouncer.bounces ?? 0) - 1;
          if (projectile.kind === 'crystal_shard_bolt') {
            spawnCrystalShardDust(state, projectile.x, projectile.y, 6);
            callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#f9a8d4', 4);
          } else {
            spawnCursedFlameDust(state, projectile.x, projectile.y, 6);
            callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#bef264', 4);
          }
          if (bouncer.bounces <= 0) {
            stoppedByTerrain = true;
            destroyed = true;
          }
          break;
        }
      }

      const tx = Math.floor(projectile.x / TILE_SIZE);
      const ty = Math.floor(projectile.y / TILE_SIZE);
      const starPassesOverhead =
        projectile.kind === 'starfury_star' &&
        projectile.y < state.player.y - 60;
      if (
        !isPiercing &&
        !piercesTerrain &&
        !starPassesOverhead &&
        TILE_DEFS[getTile(world, tx, ty)].solid
      ) {
        const wallParticleColor = isMagicProjectile
          ? (projectile.color ?? '#cbd5e1')
          : '#cbd5e1';
        callbacks?.onSpawnParticle?.(
          projectile.x,
          projectile.y,
          wallParticleColor,
          isMagicProjectile ? 10 : 5,
        );
        if (projectile.kind === 'poison_dart') {
          // Poison darts shatter into stone chips instead of magical sparks.
          callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#94a3b8', 7);
          callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#57534e', 3);
          callbacks?.onHit?.();
        }
        stoppedByTerrain = true;
        destroyed = true;
        break;
      }

      const lunarPillars = state.lunarEvent?.pillars;
      if (lunarPillars) {
        for (const pillar of lunarPillars) {
          if (!pillar.alive) {
            continue;
          }
          if (
            !rectsOverlap(
              projectile.x - 2,
              projectile.y - 2,
              4,
              4,
              pillar.x,
              pillar.y,
              44,
              96,
            )
          ) {
            continue;
          }
          damagePillar(state, pillar, projectile.damage, callbacks);
          if (
            projectile.kind !== 'solar_flare' &&
            projectile.kind !== 'nebula_orb' &&
            projectile.kind !== 'zenith_blade'
          ) {
            destroyed = true;
          }
          break;
        }
        if (destroyed) {
          break;
        }
      }

      const wall = state.wallBoss;
      if (
        wall?.active &&
        Math.abs(projectile.x - wall.x) <= 40 &&
        projectile.y >= wall.topY &&
        projectile.y <= wall.bottomY
      ) {
        damageWallBoss(state, projectile.damage, callbacks);
        applyVampireLifesteal(state, projectile, callbacks);
        destroyed = true;
        break;
      }

      if (state.boss.active) {
        const bossDx = projectile.x - state.boss.x;
        const bossDy = projectile.y - state.boss.y;
        const bossRadius = state.boss.radius + 4;
        if (bossDx * bossDx + bossDy * bossDy <= bossRadius * bossRadius) {
          damageBoss(state, projectile.damage, callbacks);
          applyVampireLifesteal(state, projectile, callbacks);
          destroyed = true;
          break;
        }
      }

      const kingSlime = state.kingSlime;
      if (kingSlime?.active) {
        const kingDx = projectile.x - kingSlime.x;
        const kingDy = projectile.y - kingSlime.y;
        const kingRadius = kingSlime.radius + 4;
        if (kingDx * kingDx + kingDy * kingDy <= kingRadius * kingRadius) {
          damageKingSlime(state, projectile.damage, callbacks);
          applyVampireLifesteal(state, projectile, callbacks);
          destroyed = true;
          break;
        }
      }

      const skeletron = state.skeletron;
      if (skeletron?.active) {
        const hitPart = (
          part: 'head' | 'left' | 'right',
          x: number,
          y: number,
          radius: number,
        ): boolean => {
          const dx = projectile.x - x;
          const dy = projectile.y - y;
          const hitRadius = radius + 4;
          if (dx * dx + dy * dy > hitRadius * hitRadius) {
            return false;
          }
          const hit = damageSkeletronPart(state, part, projectile.damage, callbacks);
          if (hit) {
            applyVampireLifesteal(state, projectile, callbacks);
          }
          return hit;
        };

        if (
          hitPart('head', skeletron.x, skeletron.y, skeletron.radius) ||
          (skeletron.hands[0].alive &&
            hitPart(
              'left',
              skeletron.hands[0].x,
              skeletron.hands[0].y,
              skeletron.hands[0].radius,
            )) ||
          (skeletron.hands[1].alive &&
            hitPart(
              'right',
              skeletron.hands[1].x,
              skeletron.hands[1].y,
              skeletron.hands[1].radius,
            ))
        ) {
          destroyed = true;
          break;
        }
      }

      const twins = state.twinsBoss;
      if (twins?.active) {
        for (const eye of [twins.retinazer, twins.spazmatism] as const) {
          if (!eye.alive) continue;
          const dxEye = projectile.x - eye.x;
          const dyEye = projectile.y - eye.y;
          const rEye = eye.radius + 4;
          if (dxEye * dxEye + dyEye * dyEye <= rEye * rEye) {
            if (damageTwinEye(state, eye.id, projectile.damage, callbacks)) {
              applyVampireLifesteal(state, projectile, callbacks);
              destroyed = true;
              break;
            }
          }
        }
        if (destroyed) {
          break;
        }
      }

      const destroyer = state.destroyerBoss;
      if (destroyer?.active) {
        for (let sIdx = 0; sIdx < destroyer.segments.length; sIdx += 1) {
          const seg = destroyer.segments[sIdx];
          const dxS = projectile.x - seg.x;
          const dyS = projectile.y - seg.y;
          const rS = seg.radius + 4;
          if (dxS * dxS + dyS * dyS <= rS * rS) {
            if (damageDestroyer(state, sIdx, projectile.damage, callbacks)) {
              applyVampireLifesteal(state, projectile, callbacks);
              if (projectile.kind !== 'terra_beam') {
                destroyed = true;
              }
              break;
            }
          }
        }
        if (destroyed) break;
        for (let pIdx = destroyer.probes.length - 1; pIdx >= 0; pIdx -= 1) {
          const probe = destroyer.probes[pIdx];
          const dxP = projectile.x - probe.x;
          const dyP = projectile.y - probe.y;
          const rP = probe.radius + 4;
          if (dxP * dxP + dyP * dyP <= rP * rP) {
            damageDestroyerProbe(state, pIdx, projectile.damage, callbacks);
            applyVampireLifesteal(state, projectile, callbacks);
            destroyed = true;
            break;
          }
        }
        if (destroyed) break;
      }

      const prime = state.skeletronPrime;
      if (prime?.active) {
        const dxH = projectile.x - prime.x;
        const dyH = projectile.y - prime.y;
        const rH = prime.radius + 4;
        if (dxH * dxH + dyH * dyH <= rH * rH) {
          if (damageSkeletronPrimePart(state, 'head', projectile.damage, callbacks)) {
            applyVampireLifesteal(state, projectile, callbacks);
            destroyed = true;
            break;
          }
        }
        for (const limb of prime.limbs) {
          if (!limb.alive) continue;
          const dxL = projectile.x - limb.x;
          const dyL = projectile.y - limb.y;
          const rL = limb.radius + 4;
          if (dxL * dxL + dyL * dyL <= rL * rL) {
            if (damageSkeletronPrimePart(state, limb.kind, projectile.damage, callbacks)) {
              applyVampireLifesteal(state, projectile, callbacks);
              if (!isPiercing) {
                destroyed = true;
              }
              break;
            }
          }
        }
        if (destroyed) break;
      }

      const moonLord = state.moonLord;
      if (moonLord?.active) {
        for (const part of [
          moonLord.leftHand,
          moonLord.rightHand,
          moonLord.forehead,
          moonLord.core,
        ] as const) {
          if (!part.alive || !part.open) continue;
          const dxM = projectile.x - part.x;
          const dyM = projectile.y - part.y;
          const rM = part.radius + 6;
          if (dxM * dxM + dyM * dyM <= rM * rM) {
            if (damageMoonLordPart(state, part.id, projectile.damage, callbacks)) {
              applyVampireLifesteal(state, projectile, callbacks);
              if (!isPiercing) {
                destroyed = true;
                break;
              }
            }
          }
        }
        if (destroyed) break;
      }

      const queenBee = state.queenBee;
      if (queenBee?.active) {
        const dxQ = projectile.x - queenBee.x;
        const dyQ = projectile.y - queenBee.y;
        const rQ = queenBee.radius + 5;
        if (dxQ * dxQ + dyQ * dyQ <= rQ * rQ) {
          if (damageQueenBee(state, projectile.damage, callbacks)) {
            applyVampireLifesteal(state, projectile, callbacks);
            if (!isPiercing) {
              destroyed = true;
              break;
            }
          }
        }
      }

      const plantera = state.plantera;
      if (plantera?.active) {
        const dxP = projectile.x - plantera.x;
        const dyP = projectile.y - plantera.y;
        const rP = plantera.radius + 5;
        if (dxP * dxP + dyP * dyP <= rP * rP) {
          if (damagePlantera(state, projectile.damage, callbacks)) {
            applyVampireLifesteal(state, projectile, callbacks);
            if (!isPiercing) {
              destroyed = true;
              break;
            }
          }
        }
        for (let tIdx = 0; tIdx < plantera.tentacles.length; tIdx += 1) {
          const tent = plantera.tentacles[tIdx];
          if (!tent.alive) continue;
          const dxT = projectile.x - tent.x;
          const dyT = projectile.y - tent.y;
          const rT = tent.radius + 4;
          if (dxT * dxT + dyT * dyT <= rT * rT) {
            if (damagePlanteraTentacle(state, tIdx, projectile.damage, callbacks)) {
              applyVampireLifesteal(state, projectile, callbacks);
              if (!isPiercing) {
                destroyed = true;
                break;
              }
            }
          }
        }
        if (destroyed) break;
      }

      const brain = state.brainBoss;
      if (brain?.active) {
        let brainHit = false;
        if (brain.phase === 1) {
          for (const creeper of brain.creepers) {
            if (!creeper.alive) continue;
            const dxC = projectile.x - creeper.x;
            const dyC = projectile.y - creeper.y;
            const rC = creeper.radius + 4;
            if (dxC * dxC + dyC * dyC <= rC * rC) {
              if (
                damageBrainOfCthulhu(
                  state,
                  projectile.damage,
                  creeper.x,
                  creeper.y,
                  callbacks,
                )
              ) {
                applyVampireLifesteal(state, projectile, callbacks);
                brainHit = true;
                if (!isPiercing) {
                  destroyed = true;
                }
                break;
              }
            }
          }
        } else {
          const dxB = projectile.x - brain.x;
          const dyB = projectile.y - brain.y;
          const rB = brain.radius + 5;
          if (dxB * dxB + dyB * dyB <= rB * rB) {
            if (
              damageBrainOfCthulhu(
                state,
                projectile.damage,
                projectile.x,
                projectile.y,
                callbacks,
              )
            ) {
              applyVampireLifesteal(state, projectile, callbacks);
              brainHit = true;
              if (!isPiercing) {
                destroyed = true;
              }
            }
          }
        }
        if (brainHit && destroyed) {
          break;
        }
      }

      // v2.13.0 extra bosses: bullets check a compact 10px circle, then either
      // spend a pierce charge or are destroyed exactly like other boss hits.
      if (
        damageExtraBossesAtCircle(
          state,
          projectile.x,
          projectile.y,
          10,
          projectile.damage,
          callbacks ?? {},
        )
      ) {
        applyVampireLifesteal(state, projectile, callbacks);
        if (!isPiercing && !piercesEnemies) {
          destroyed = true;
          break;
        }
      }

      const worm = state.wormBoss;
      if (worm?.active) {
        for (
          let segmentIndex = 0;
          segmentIndex < worm.segments.length;
          segmentIndex += 1
        ) {
          const segment = worm.segments[segmentIndex];
          const segmentDx = projectile.x - segment.x;
          const segmentDy = projectile.y - segment.y;
          const hitRadius = segment.radius + 4;
          if (segmentDx * segmentDx + segmentDy * segmentDy > hitRadius * hitRadius) {
            continue;
          }

          damageWormSegment(state, segmentIndex, projectile.damage, callbacks);
          applyVampireLifesteal(state, projectile, callbacks);
          destroyed = true;
          break;
        }
        if (destroyed) {
          break;
        }
      }

      for (let enemyIndex = state.enemies.length - 1; enemyIndex >= 0; enemyIndex -= 1) {
        const enemy = state.enemies[enemyIndex];
        if (enemy.invulnTimer > 0) {
          continue;
        }
        if (
          !rectsOverlap(
            projectile.x - 2,
            projectile.y - 2,
            4,
            4,
            enemy.x,
            enemy.y,
            enemy.width,
            enemy.height,
          )
        ) {
          continue;
        }

        const knockback = projectile.vx < 0 ? -190 : 190;
        const primaryCenter = enemyCenter(enemy);
        hurtEnemy(state, enemy, projectile.damage, knockback, callbacks);
        applyVampireLifesteal(state, projectile, callbacks);
        if (projectile.appliesIchor && enemy.hp > 0) {
          // Ichor Arrow: 6s armor shred, visually called out with golden motes.
          enemy.ichorTimer = 6;
          callbacks?.onSpawnParticle?.(primaryCenter.x, primaryCenter.y, '#facc15', 8);
          callbacks?.onSpawnParticle?.(primaryCenter.x, primaryCenter.y, '#fef08a', 4);
        }
        if ((projectile.pierceLeft ?? 0) > 0) {
          projectile.pierceLeft = (projectile.pierceLeft ?? 0) - 1;
          callbacks?.onSpawnParticle?.(primaryCenter.x, primaryCenter.y, '#c084fc', 6);
          continue;
        }

        if (projectile.kind === 'influx_beam') {
          // Influx Waver: arc electricity from the primary target to one more
          // enemy within 140px for bonus damage.
          callbacks?.onSpawnParticle?.(primaryCenter.x, primaryCenter.y, '#06b6d4', 8);
          callbacks?.onSpawnParticle?.(primaryCenter.x, primaryCenter.y, '#fde047', 5);
          let chainTarget: EnemyEntity | null = null;
          let chainDistance = 140;
          for (const other of state.enemies) {
            if (other === enemy || other.hp <= 0 || other.invulnTimer > 0) {
              continue;
            }
            const otherCenter = enemyCenter(other);
            const distance = Math.hypot(
              otherCenter.x - primaryCenter.x,
              otherCenter.y - primaryCenter.y,
            );
            if (distance <= chainDistance) {
              chainTarget = other;
              chainDistance = distance;
            }
          }
          if (chainTarget) {
            const chainCenter = enemyCenter(chainTarget);
            callbacks?.onSpawnParticle?.(chainCenter.x, chainCenter.y, '#06b6d4', 6);
            callbacks?.onSpawnParticle?.(chainCenter.x, chainCenter.y, '#fde047', 4);
            hurtEnemy(
              state,
              chainTarget,
              34,
              chainTarget.x < primaryCenter.x ? -160 : 160,
              callbacks,
            );
          }
        }

        if (!isPiercing && !piercesEnemies) {
          destroyed = true;
          break;
        }
      }
    }

    // Piercing bolts spend one charge instead of vanishing on a target hit.
    if (destroyed && hasPierceCharge && !stoppedByTerrain) {
      const piercing = projectile as PiercingProjectile;
      const remaining = piercing.pierce ?? 0;
      if (remaining > 1) {
        piercing.pierce = remaining - 1;
        destroyed = false;
      } else {
        piercing.pierce = 0;
      }
    }

    if (projectile.fromPlayer && projectile.color && Math.random() < 0.45) {
      callbacks?.onSpawnParticle?.(projectile.x, projectile.y, projectile.color, 1);
    }

    if (projectile.kind === 'cursed_fireball' && Math.random() < 0.65) {
      spawnCursedFlameDust(state, projectile.x, projectile.y, 1);
    }
    if (
      projectile.kind === 'crystal_shard_bolt' &&
      Math.random() < 0.4
    ) {
      spawnCrystalShardDust(state, projectile.x, projectile.y, 1);
    }

    if (destroyed) {
      if (projectile.kind === 'cursed_fireball') {
        spawnCursedFlameDust(state, projectile.x, projectile.y, 12);
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#84cc16', 8);
      }
      if (projectile.kind === 'crystal_shard_bolt') {
        spawnCrystalShardDust(state, projectile.x, projectile.y, 10);
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#ec4899', 8);
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#38bdf8', 6);
      }
      if (projectile.kind === 'rainbow_bolt') {
        spawnRainbowDust(state, projectile.x, projectile.y, 18);
        for (const tint of RAINBOW_DUST_COLORS) {
          callbacks?.onSpawnParticle?.(projectile.x, projectile.y, tint, 5);
        }
      }
      if (projectile.kind === 'seedler_nut') {
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#f472b6', 10);
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#4ade80', 8);
        for (let s = 0; s < 3; s += 1) {
          const ang = (s * Math.PI * 2) / 3 + Math.random() * 0.5;
          state.projectiles.push({
            id: state.nextEntityId,
            x: projectile.x,
            y: projectile.y,
            vx: Math.cos(ang) * 340,
            vy: Math.sin(ang) * 340,
            damage: 28,
            fromPlayer: true,
            life: 1.5,
            kind: 'seedler_shard',
            homing: true,
            color: '#f472b6',
          });
          state.nextEntityId += 1;
        }
      }
      if (projectile.kind === 'hell_arrow') {
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#f97316', 14);
        callbacks?.onSpawnParticle?.(projectile.x, projectile.y, '#fde047', 6);
        for (let ei = state.enemies.length - 1; ei >= 0; ei -= 1) {
          const splashTarget = state.enemies[ei];
          if (splashTarget.invulnTimer > 0) continue;
          const sc = enemyCenter(splashTarget);
          if (Math.hypot(sc.x - projectile.x, sc.y - projectile.y) <= 52) {
            hurtEnemy(state, splashTarget, 18, sc.x < projectile.x ? -140 : 140, callbacks);
          }
        }
      }
      state.projectiles.splice(index, 1);
    }
  }
}

const sporeSacTimers = new WeakMap<GameState, number>();

/** Spore Sac accessory: periodically spawns homing toxic spore orbs around the player. */
export function updateSporeSac(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const player = state.player;
  if (player.dead || !hasAccessory(player, 'spore_sac')) {
    return;
  }
  const timer = (sporeSacTimers.get(state) ?? 0.6) - dt;
  if (timer > 0) {
    sporeSacTimers.set(state, timer);
    return;
  }
  sporeSacTimers.set(state, 1.25);

  let activeSpores = 0;
  for (const p of state.projectiles) {
    if (p.kind === 'spore_orb') activeSpores += 1;
  }
  if (activeSpores >= 5) {
    return;
  }

  const angle = Math.random() * Math.PI * 2;
  const dist = 28 + Math.random() * 44;
  const sx = player.x + player.width / 2 + Math.cos(angle) * dist;
  const sy = player.y + player.height / 2 + Math.sin(angle) * dist;
  state.projectiles.push({
    id: state.nextEntityId,
    x: sx,
    y: sy,
    vx: Math.cos(angle) * 140,
    vy: Math.sin(angle) * 140,
    damage: 34,
    fromPlayer: true,
    life: 5.0,
    kind: 'spore_orb',
    homing: true,
    color: '#84cc16',
  });
  state.nextEntityId += 1;
  callbacks?.onSpawnParticle?.(sx, sy, '#bef264', 5);
}
