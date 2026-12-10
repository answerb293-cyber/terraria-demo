import { TILE_DEFS, TILE_SIZE } from '../constants';
import { getTile } from '../world/WorldGen';
import type {
  ActiveBoomerangEntity,
  ActiveFlailEntity,
  ActiveYoyoEntity,
  EnemyEntity,
  GameState,
  ItemId,
  PlayerState,
  ProjectileEntity,
  SignatureWeaponKind,
  WorldData,
} from '../types';
import { damageBoss } from './BossSystem';
import {
  computeCombatCrit,
  hurtEnemy,
  type CombatCallbacks,
} from './CombatSystem';
import { damageDestroyer, damageDestroyerProbe } from './DestroyerSystem';
import { damageExtraBossesAtCircle } from './ExtraBossesSystem';
import { damageKingSlime } from './KingSlimeSystem';
import { damagePillar } from './LunarPillarsSystem';
import { damageMoonLordPart } from './MoonLordSystem';
import { damagePlantera, damagePlanteraTentacle } from './PlanteraSystem';
import { damageQueenBee } from './QueenBeeSystem';
import { getEffectiveWeaponStats } from './ReforgeSystem';
import { damageSkeletronPart } from './SkeletronSystem';
import { damageSkeletronPrimePart } from './SkeletronPrimeSystem';
import { damageTwinEye } from './TwinsBossSystem';
import { damageWallBoss } from './WallBossSystem';
import { damageWormSegment } from './WormBossSystem';

/**
 * v2.18.0 signature weapon physics.
 *
 * All simulation code below is pure data/logic and runs in Node without a DOM.
 * Only `drawSignatureWeapons` touches Canvas 2D. Damage is routed through the
 * existing enemy / boss / pillar systems so loot, victory flags, boss phases and
 * invulnerability windows stay authoritative.
 */

export interface SignatureWeaponConfig {
  readonly kind: SignatureWeaponKind;
  /** Maximum rope / chain length or boomerang travel distance in px. */
  readonly maxReach: number;
  /** Yo-yo hover duration, or flail lifetime after launch, in seconds. */
  readonly maxLife: number;
  /** Boomerang launch speed or flail launch speed in px/s. */
  readonly launchSpeed: number;
  /** Only Paladin's Hammer cleaves through multiple targets. */
  readonly piercing: boolean;
  /** Flail orbit angular speed in rad/s. */
  readonly orbitSpeed: number;
  /** Terrain bounces before a launched flail starts retracting. */
  readonly bounces: number;
  /** Terrarian Yo-yo only: seconds between homing terra beams. */
  readonly boltInterval: number;
}

export const SIGNATURE_WEAPON_CONFIGS: Readonly<
  Partial<Record<ItemId, SignatureWeaponConfig>>
> = {
  wood_yoyo: {
    kind: 'yoyo',
    maxReach: 168,
    maxLife: 7,
    launchSpeed: 0,
    piercing: false,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0,
  },
  amazon_yoyo: {
    kind: 'yoyo',
    maxReach: 232,
    maxLife: 11,
    launchSpeed: 0,
    piercing: false,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0,
  },
  terrarian_yoyo: {
    kind: 'yoyo',
    maxReach: 320,
    maxLife: 16,
    launchSpeed: 0,
    piercing: false,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0.38,
  },
  enchanted_boomerang: {
    kind: 'boomerang',
    maxReach: 240,
    maxLife: 3.6,
    launchSpeed: 370,
    piercing: false,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0,
  },
  flamarang: {
    kind: 'boomerang',
    maxReach: 280,
    maxLife: 3.8,
    launchSpeed: 430,
    piercing: false,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0,
  },
  paladins_hammer: {
    kind: 'boomerang',
    maxReach: 340,
    maxLife: 4.2,
    launchSpeed: 510,
    piercing: true,
    orbitSpeed: 0,
    bounces: 0,
    boltInterval: 0,
  },
  iron_flail: {
    kind: 'flail',
    maxReach: 210,
    maxLife: 6,
    launchSpeed: 460,
    piercing: false,
    orbitSpeed: 9.5,
    bounces: 1,
    boltInterval: 0,
  },
  sunfury: {
    kind: 'flail',
    maxReach: 260,
    maxLife: 6,
    launchSpeed: 500,
    piercing: false,
    orbitSpeed: 11,
    bounces: 2,
    boltInterval: 0,
  },
  dao_of_pow: {
    kind: 'flail',
    maxReach: 290,
    maxLife: 6,
    launchSpeed: 540,
    piercing: false,
    orbitSpeed: 12.5,
    bounces: 3,
    boltInterval: 0,
  },
};

/** Alias kept for callers that prefer the repo's `*_STATS` naming. */
export const SIGNATURE_WEAPON_STATS = SIGNATURE_WEAPON_CONFIGS;

const YOYO_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_yoyo',
  'amazon_yoyo',
  'terrarian_yoyo',
]);

const BOOMERANG_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'enchanted_boomerang',
  'flamarang',
  'paladins_hammer',
]);

const FLAIL_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'iron_flail',
  'sunfury',
  'dao_of_pow',
]);

const YOYO_RADIUS = 13;
const YOYO_DAMAGE_INTERVAL = 0.14;
const YOYO_RETURN_CLEAR_DISTANCE = 14;
const BOOMERANG_RADIUS = 11;
const BOOMERANG_RETURN_CLEAR_DISTANCE = 18;
const BOOMERANG_TRAIL_INTERVAL = 0.05;
const FLAIL_ORBIT_RADIUS = 34;
const FLAIL_SPIN_DAMAGE_INTERVAL = 0.18;
const FLAIL_LAUNCHED_RADIUS = 16;
const FLAIL_LAUNCHED_DAMAGE_INTERVAL = 0.16;
const FLAIL_GRAVITY = 240;
const FLAIL_RETURN_CLEAR_DISTANCE = 18;
const FLAIL_SPIN_DAMAGE_MULT = 0.65;
const FLAIL_LAUNCH_DAMAGE_MULT = 1.35;

/** Tracks per-entity trail cadence without adding fields to the save contract. */
const boomerangTrailTimers = new WeakMap<ActiveBoomerangEntity, number>();
/** Set when a flail bounces off terrain or smashes a target this frame. */
const flailImpactStates = new WeakSet<GameState>();

interface Point {
  x: number;
  y: number;
}

export function getSignatureWeaponKind(
  itemId: ItemId | null | undefined,
): SignatureWeaponKind | null {
  if (itemId === null || itemId === undefined) {
    return null;
  }
  if (YOYO_IDS.has(itemId)) {
    return 'yoyo';
  }
  if (BOOMERANG_IDS.has(itemId)) {
    return 'boomerang';
  }
  if (FLAIL_IDS.has(itemId)) {
    return 'flail';
  }
  return null;
}

export function isSignatureWeapon(
  itemId: ItemId | null | undefined,
): boolean {
  return getSignatureWeaponKind(itemId) !== null;
}

export function getSignatureWeaponConfig(
  itemId: ItemId | null | undefined,
): SignatureWeaponConfig | null {
  if (itemId === null || itemId === undefined) {
    return null;
  }
  return SIGNATURE_WEAPON_CONFIGS[itemId] ?? null;
}

function selectedItemId(player: PlayerState): ItemId | null {
  const slot = player.inventory[player.selectedSlot];
  return slot ? slot.itemId : null;
}

function playerCenter(player: PlayerState): Point {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

/** Same hand anchor the renderer uses, so ropes visually leave the wrist. */
function playerHand(player: PlayerState): Point {
  return {
    x: player.x + player.width / 2 + player.facing * 7,
    y: player.y + player.height * 0.42,
  };
}

function enemyCenter(enemy: EnemyEntity): Point {
  return {
    x: enemy.x + enemy.width / 2,
    y: enemy.y + enemy.height / 2,
  };
}

function circleIntersectsCircle(
  ax: number,
  ay: number,
  aRadius: number,
  bx: number,
  by: number,
  bRadius: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const radius = aRadius + bRadius;
  return dx * dx + dy * dy <= radius * radius;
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

function circleHitsSolid(
  world: WorldData,
  x: number,
  y: number,
  radius: number,
): boolean {
  const minTx = Math.max(0, Math.floor((x - radius) / TILE_SIZE));
  const maxTx = Math.min(world.width - 1, Math.floor((x + radius) / TILE_SIZE));
  const minTy = Math.max(0, Math.floor((y - radius) / TILE_SIZE));
  const maxTy = Math.min(
    world.height - 1,
    Math.floor((y + radius) / TILE_SIZE),
  );
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!TILE_DEFS[getTile(world, tx, ty)].solid) {
        continue;
      }
      if (
        circleIntersectsRect(
          x,
          y,
          radius,
          tx * TILE_SIZE,
          ty * TILE_SIZE,
          TILE_SIZE,
          TILE_SIZE,
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function clampToReach(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  maxReach: number,
): Point {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const distance = Math.hypot(dx, dy);
  if (distance <= maxReach || distance < 1e-6) {
    return { x: toX, y: toY };
  }
  const scale = maxReach / distance;
  return { x: fromX + dx * scale, y: fromY + dy * scale };
}

function pushPixelSparks(
  state: GameState,
  x: number,
  y: number,
  count: number,
  crit: boolean,
): void {
  const palette = crit
    ? ['#ff3b3b', '#fff4b8', '#fbbf24', '#34d399', '#93c5fd']
    : ['#fbbf24', '#f97316', '#fef08a'];
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 58 + Math.random() * (crit ? 210 : 120);
    const life = 0.22 + Math.random() * 0.26;
    state.particles.push({
      x: x + (Math.random() * 2 - 1) * 5,
      y: y + (Math.random() * 2 - 1) * 5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 28,
      color: palette[index % palette.length],
      size: Math.random() > 0.55 ? 4 : 2,
      life,
      maxLife: life,
      gravity: 280,
      drag: 0.92,
    });
  }
  if (state.particles.length > 620) {
    state.particles.splice(0, state.particles.length - 620);
  }
}

/**
 * Single circle-damage resolver for every signature weapon. Rolls one crit per
 * swing, scales damage by 1.8x through the shared combat helper, then applies it
 * to ordinary enemies, every active boss family, extra bosses and lunar pillars.
 */
export function damageSignatureWeaponsAtCircle(
  state: GameState,
  cx: number,
  cy: number,
  radius: number,
  damage: number,
  critChance = 0,
  knockbackX = 0,
  callbacks?: CombatCallbacks,
): boolean {
  const isCrit =
    critChance > 0 && Number.isFinite(critChance) && Math.random() < critChance;
  const baseDamage = Math.max(1, Math.round(damage));
  const finalDamage = computeCombatCrit(baseDamage, isCrit);
  let hit = false;

  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    if (enemy.hp <= 0 || enemy.invulnTimer > 0) {
      continue;
    }
    if (
      !circleIntersectsRect(
        cx,
        cy,
        radius,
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
      baseDamage,
      knockbackX,
      callbacks,
      isCrit,
    );
    hit = true;
  }

  const boss = state.boss;
  if (
    boss.active &&
    circleIntersectsCircle(cx, cy, radius, boss.x, boss.y, boss.radius)
  ) {
    if (damageBoss(state, finalDamage, callbacks)) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, boss.x, boss.y, 14, true);
        callbacks?.onFloatingText?.(
          boss.x,
          boss.y - boss.radius - 12,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
  }

  const king = state.kingSlime;
  if (
    king?.active &&
    circleIntersectsCircle(cx, cy, radius, king.x, king.y, king.radius)
  ) {
    if (damageKingSlime(state, finalDamage, callbacks)) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, king.x, king.y, 14, true);
        callbacks?.onFloatingText?.(
          king.x,
          king.y - king.radius - 12,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
  }

  const skeletron = state.skeletron;
  if (skeletron?.active) {
    if (
      circleIntersectsCircle(
        cx,
        cy,
        radius,
        skeletron.x,
        skeletron.y,
        skeletron.radius,
      )
    ) {
      if (damageSkeletronPart(state, 'head', finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, skeletron.x, skeletron.y, 14, true);
          callbacks?.onFloatingText?.(
            skeletron.x,
            skeletron.y - skeletron.radius - 12,
            `暴击 ${finalDamage}`,
            '#FF3B3B',
            true,
          );
        }
      }
    }
    for (const hand of skeletron.hands) {
      if (
        !hand.alive ||
        !circleIntersectsCircle(cx, cy, radius, hand.x, hand.y, hand.radius)
      ) {
        continue;
      }
      const part = hand.side === -1 ? 'left' : 'right';
      if (damageSkeletronPart(state, part, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, hand.x, hand.y, 10, true);
        }
      }
    }
  }

  const wall = state.wallBoss;
  if (
    wall?.active &&
    circleIntersectsRect(
      cx,
      cy,
      radius,
      wall.x - 36,
      wall.topY,
      72,
      wall.bottomY - wall.topY,
    )
  ) {
    if (damageWallBoss(state, finalDamage, callbacks)) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, wall.x, (wall.topY + wall.bottomY) / 2, 14, true);
        callbacks?.onFloatingText?.(
          wall.x,
          wall.topY + 24,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
  }

  const twins = state.twinsBoss;
  if (twins?.active) {
    for (const eye of [twins.retinazer, twins.spazmatism] as const) {
      if (
        !eye.alive ||
        !circleIntersectsCircle(cx, cy, radius, eye.x, eye.y, eye.radius)
      ) {
        continue;
      }
      if (damageTwinEye(state, eye.id, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, eye.x, eye.y, 12, true);
          callbacks?.onFloatingText?.(
            eye.x,
            eye.y - eye.radius - 12,
            `暴击 ${finalDamage}`,
            '#FF3B3B',
            true,
          );
        }
      }
    }
  }

  const worm = state.wormBoss;
  if (worm?.active) {
    // Like melee swings, a single hit can catch at most two worm segments.
    let segmentHits = 0;
    let index = 0;
    while (index < worm.segments.length && segmentHits < 2) {
      const segment = worm.segments[index];
      if (
        !circleIntersectsCircle(
          cx,
          cy,
          radius,
          segment.x,
          segment.y,
          segment.radius,
        )
      ) {
        index += 1;
        continue;
      }
      if (damageWormSegment(state, index, finalDamage, callbacks)) {
        hit = true;
        segmentHits += 1;
        if (isCrit) {
          pushPixelSparks(state, segment.x, segment.y, 12, true);
        }
      }
      if (worm.segments[index] === segment) {
        index += 1;
      }
    }
  }

  const destroyer = state.destroyerBoss;
  if (destroyer?.active) {
    for (let index = 0; index < destroyer.segments.length; index += 1) {
      const segment = destroyer.segments[index];
      if (
        !circleIntersectsCircle(
          cx,
          cy,
          radius,
          segment.x,
          segment.y,
          segment.radius,
        )
      ) {
        continue;
      }
      if (damageDestroyer(state, index, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, segment.x, segment.y, 12, true);
        }
        break;
      }
    }
    for (let index = destroyer.probes.length - 1; index >= 0; index -= 1) {
      const probe = destroyer.probes[index];
      if (
        !circleIntersectsCircle(
          cx,
          cy,
          radius,
          probe.x,
          probe.y,
          probe.radius,
        )
      ) {
        continue;
      }
      if (damageDestroyerProbe(state, index, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, probe.x, probe.y, 10, true);
        }
      }
    }
  }

  const prime = state.skeletronPrime;
  if (prime?.active) {
    if (
      circleIntersectsCircle(cx, cy, radius, prime.x, prime.y, prime.radius) &&
      damageSkeletronPrimePart(state, 'head', finalDamage, callbacks)
    ) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, prime.x, prime.y, 14, true);
        callbacks?.onFloatingText?.(
          prime.x,
          prime.y - prime.radius - 12,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
    for (const limb of prime.limbs) {
      if (
        !limb.alive ||
        !circleIntersectsCircle(cx, cy, radius, limb.x, limb.y, limb.radius)
      ) {
        continue;
      }
      if (damageSkeletronPrimePart(state, limb.kind, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, limb.x, limb.y, 10, true);
        }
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
        !part.alive ||
        !part.open ||
        !circleIntersectsCircle(cx, cy, radius, part.x, part.y, part.radius)
      ) {
        continue;
      }
      if (damageMoonLordPart(state, part.id, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, part.x, part.y, 12, true);
          callbacks?.onFloatingText?.(
            part.x,
            part.y - part.radius - 12,
            `暴击 ${finalDamage}`,
            '#FF3B3B',
            true,
          );
        }
      }
    }
  }

  const queenBee = state.queenBee;
  if (
    queenBee?.active &&
    circleIntersectsCircle(
      cx,
      cy,
      radius,
      queenBee.x,
      queenBee.y,
      queenBee.radius,
    )
  ) {
    if (damageQueenBee(state, finalDamage, callbacks)) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, queenBee.x, queenBee.y, 14, true);
        callbacks?.onFloatingText?.(
          queenBee.x,
          queenBee.y - queenBee.radius - 12,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
  }

  const plantera = state.plantera;
  if (plantera?.active) {
    if (
      circleIntersectsCircle(
        cx,
        cy,
        radius,
        plantera.x,
        plantera.y,
        plantera.radius,
      ) &&
      damagePlantera(state, finalDamage, callbacks)
    ) {
      hit = true;
      if (isCrit) {
        pushPixelSparks(state, plantera.x, plantera.y, 14, true);
        callbacks?.onFloatingText?.(
          plantera.x,
          plantera.y - plantera.radius - 12,
          `暴击 ${finalDamage}`,
          '#FF3B3B',
          true,
        );
      }
    }
    for (let index = 0; index < plantera.tentacles.length; index += 1) {
      const tentacle = plantera.tentacles[index];
      if (
        !tentacle.alive ||
        !circleIntersectsCircle(
          cx,
          cy,
          radius,
          tentacle.x,
          tentacle.y,
          tentacle.radius,
        )
      ) {
        continue;
      }
      if (damagePlanteraTentacle(state, index, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, tentacle.x, tentacle.y, 9, true);
        }
      }
    }
  }

  let extraBossCritPoint: Point | null = null;
  if (isCrit) {
    const extraCandidates = [
      state.queenSlime,
      state.golem,
      state.dukeFishron,
      state.empressOfLight,
    ] as const;
    for (const extra of extraCandidates) {
      if (
        extra?.active &&
        circleIntersectsCircle(cx, cy, radius, extra.x, extra.y, extra.radius)
      ) {
        extraBossCritPoint = { x: extra.x, y: extra.y };
        break;
      }
    }
  }

  if (
    damageExtraBossesAtCircle(
      state,
      cx,
      cy,
      radius,
      finalDamage,
      callbacks ?? {},
    )
  ) {
    hit = true;
    if (isCrit) {
      const point = extraBossCritPoint ?? { x: cx, y: cy };
      pushPixelSparks(state, point.x, point.y, 14, true);
      callbacks?.onFloatingText?.(
        point.x,
        point.y - 42,
        `暴击 ${finalDamage}`,
        '#FF3B3B',
        true,
      );
    }
  }

  const pillars = state.lunarEvent?.pillars;
  if (pillars) {
    for (const pillar of pillars) {
      if (
        !pillar.alive ||
        !circleIntersectsRect(cx, cy, radius, pillar.x, pillar.y, 44, 96)
      ) {
        continue;
      }
      if (damagePillar(state, pillar, finalDamage, callbacks)) {
        hit = true;
        if (isCrit) {
          pushPixelSparks(state, pillar.x + 22, pillar.y + 48, 14, true);
          callbacks?.onFloatingText?.(
            pillar.x,
            pillar.y - 34,
            `暴击 ${finalDamage}`,
            '#FF3B3B',
            true,
          );
        }
      }
    }
  }

  return hit;
}

/**
 * Best nearby attack anchor for the Terrarian Yo-yo's auto-fired terra beam.
 * Enemies win over bosses only by distance; the mouse cursor is the fallback.
 */
function findNearestAttackPoint(
  state: GameState,
  x: number,
  y: number,
  maxRange: number,
): Point | null {
  let bestX = 0;
  let bestY = 0;
  let found = false;
  let bestDistance = maxRange * maxRange;

  const consider = (tx: number, ty: number): void => {
    const dx = tx - x;
    const dy = ty - y;
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared < bestDistance) {
      bestDistance = distanceSquared;
      bestX = tx;
      bestY = ty;
      found = true;
    }
  };

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    const center = enemyCenter(enemy);
    consider(center.x, center.y);
  }

  if (state.boss.active) {
    consider(state.boss.x, state.boss.y);
  }
  const king = state.kingSlime;
  if (king?.active) {
    consider(king.x, king.y);
  }
  const queenBee = state.queenBee;
  if (queenBee?.active) {
    consider(queenBee.x, queenBee.y);
  }
  const plantera = state.plantera;
  if (plantera?.active) {
    consider(plantera.x, plantera.y);
  }
  const skeletron = state.skeletron;
  if (skeletron?.active) {
    consider(skeletron.x, skeletron.y);
    for (const hand of skeletron.hands) {
      if (hand.alive) {
        consider(hand.x, hand.y);
      }
    }
  }
  const twins = state.twinsBoss;
  if (twins?.active) {
    for (const eye of [twins.retinazer, twins.spazmatism] as const) {
      if (eye.alive) {
        consider(eye.x, eye.y);
      }
    }
  }
  const destroyer = state.destroyerBoss;
  if (destroyer?.active) {
    for (const segment of destroyer.segments) {
      consider(segment.x, segment.y);
    }
  }
  const prime = state.skeletronPrime;
  if (prime?.active) {
    consider(prime.x, prime.y);
    for (const limb of prime.limbs) {
      if (limb.alive) {
        consider(limb.x, limb.y);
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
      if (part.alive && part.open) {
        consider(part.x, part.y);
      }
    }
  }
  const worm = state.wormBoss;
  if (worm?.active) {
    for (const segment of worm.segments) {
      consider(segment.x, segment.y);
    }
  }
  return found ? { x: bestX, y: bestY } : null;
}

export function deployOrHoldYoyo(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  void targetWorldY;
  const player = state.player;
  if (player.dead) {
    return false;
  }
  const itemId = selectedItemId(player);
  const config = getSignatureWeaponConfig(itemId);
  if (!config || config.kind !== 'yoyo' || itemId === null) {
    return false;
  }

  const existing = state.activeYoyo;
  if (existing && existing.itemId === itemId && !existing.returning) {
    return false;
  }
  // A returning or different yo-yo is retired before the fresh throw.
  state.activeYoyo = null;

  const stats = getEffectiveWeaponStats(player);
  const hand = playerHand(player);
  const center = playerCenter(player);
  if (targetWorldX < center.x - 0.01) {
    player.facing = -1;
  } else if (targetWorldX > center.x + 0.01) {
    player.facing = 1;
  }

  const yoyo: ActiveYoyoEntity = {
    id: state.nextEntityId,
    itemId,
    x: hand.x,
    y: hand.y,
    vx: player.facing * 120,
    vy: -40,
    maxReach: config.maxReach,
    life: config.maxLife,
    maxLife: config.maxLife,
    returning: false,
    damage: Math.max(1, stats.damage),
    critChance: stats.critChance,
    spinAngle: 0,
    hitCooldown: 0,
    boltTimer: config.boltInterval,
  };
  state.nextEntityId += 1;
  state.activeYoyo = yoyo;
  callbacks?.onSwing?.();
  callbacks?.onSpawnParticle?.(hand.x, hand.y, '#f8fafc', 4);
  return true;
}

export function releaseYoyo(state: GameState): void {
  if (state.activeYoyo) {
    state.activeYoyo.returning = true;
  }
}

export function updateActiveYoyo(
  state: GameState,
  dt: number,
  targetWorldX: number,
  targetWorldY: number,
  holdingLeft: boolean,
  callbacks?: CombatCallbacks,
): void {
  const yoyo = state.activeYoyo;
  if (!yoyo) {
    return;
  }
  const player = state.player;
  if (player.dead) {
    state.activeYoyo = null;
    return;
  }

  const selectedId = selectedItemId(player);
  if (selectedId !== yoyo.itemId) {
    yoyo.returning = true;
  }

  yoyo.spinAngle += dt * 30;
  if (yoyo.hitCooldown > 0) {
    yoyo.hitCooldown = Math.max(0, yoyo.hitCooldown - dt);
  }

  const hand = playerHand(player);

  if (holdingLeft && !yoyo.returning) {
    const clamped = clampToReach(
      hand.x,
      hand.y,
      targetWorldX,
      targetWorldY,
      yoyo.maxReach,
    );
    const dx = clamped.x - yoyo.x;
    const dy = clamped.y - yoyo.y;
    const distance = Math.hypot(dx, dy);
    let desiredVx = 0;
    let desiredVy = 0;
    if (distance > 2) {
      const speed = Math.min(1350, 320 + distance * 9);
      desiredVx = (dx / distance) * speed;
      desiredVy = (dy / distance) * speed;
    }
    const blend = Math.min(1, dt * 16);
    yoyo.vx += (desiredVx - yoyo.vx) * blend;
    yoyo.vy += (desiredVy - yoyo.vy) * blend;

    const nextX = yoyo.x + yoyo.vx * dt;
    const nextY = yoyo.y + yoyo.vy * dt;
    if (circleHitsSolid(state.world, nextX, nextY, 7)) {
      // Bump off the brick instead of clipping through it.
      yoyo.vx *= -0.35;
      yoyo.vy *= -0.35;
      yoyo.x += yoyo.vx * dt * 0.5;
      yoyo.y += yoyo.vy * dt * 0.5;
    } else {
      yoyo.x = nextX;
      yoyo.y = nextY;
    }

    yoyo.life = Math.max(0, yoyo.life - dt);
    if (yoyo.life <= 0) {
      yoyo.returning = true;
    }

    if (yoyo.hitCooldown <= 0) {
      yoyo.hitCooldown = YOYO_DAMAGE_INTERVAL;
      const knockback = Math.sign(yoyo.vx) * 190;
      damageSignatureWeaponsAtCircle(
        state,
        yoyo.x,
        yoyo.y,
        YOYO_RADIUS,
        yoyo.damage,
        yoyo.critChance,
        knockback === 0 ? player.facing * 190 : knockback,
        callbacks,
      );
    }

    if (yoyo.itemId === 'terrarian_yoyo') {
      yoyo.boltTimer = Math.max(0, yoyo.boltTimer - dt);
      if (yoyo.boltTimer <= 0) {
        yoyo.boltTimer = 0.38;
        const aim =
          findNearestAttackPoint(state, yoyo.x, yoyo.y, 460) ?? {
            x: targetWorldX,
            y: targetWorldY,
          };
        let beamDx = aim.x - yoyo.x;
        let beamDy = aim.y - yoyo.y;
        let beamDistance = Math.hypot(beamDx, beamDy);
        if (beamDistance < 1e-4) {
          beamDx = player.facing;
          beamDy = 0;
          beamDistance = 1;
        }
        const projectile: ProjectileEntity = {
          id: state.nextEntityId,
          x: yoyo.x,
          y: yoyo.y,
          vx: (beamDx / beamDistance) * 580,
          vy: (beamDy / beamDistance) * 580,
          damage: Math.max(1, Math.round(yoyo.damage * 0.72)),
          fromPlayer: true,
          life: 1.8,
          kind: 'terra_beam',
          homing: true,
          color: '#34d399',
        };
        state.nextEntityId += 1;
        state.projectiles.push(projectile);
        callbacks?.onSpawnParticle?.(yoyo.x, yoyo.y, '#34d399', 5);
      }
    }
    return;
  }

  // Return along a straight high-speed line all the way back to the hand.
  yoyo.returning = true;
  const dx = hand.x - yoyo.x;
  const dy = hand.y - yoyo.y;
  const distance = Math.hypot(dx, dy);
  if (distance < YOYO_RETURN_CLEAR_DISTANCE) {
    state.activeYoyo = null;
    return;
  }
  const speed = 1080;
  const blend = Math.min(1, dt * 20);
  yoyo.vx += ((dx / distance) * speed - yoyo.vx) * blend;
  yoyo.vy += ((dy / distance) * speed - yoyo.vy) * blend;
  yoyo.x += yoyo.vx * dt;
  yoyo.y += yoyo.vy * dt;
}

function getBoomerangs(state: GameState): ActiveBoomerangEntity[] {
  if (!state.activeBoomerangs) {
    state.activeBoomerangs = [];
  }
  return state.activeBoomerangs;
}

export function throwBoomerang(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead) {
    return false;
  }
  const itemId = selectedItemId(player);
  const config = getSignatureWeaponConfig(itemId);
  if (!config || config.kind !== 'boomerang' || itemId === null) {
    return false;
  }

  const boomerangs = getBoomerangs(state);
  if (boomerangs.length >= 2) {
    return false;
  }
  for (const active of boomerangs) {
    if (active.itemId === itemId) {
      return false;
    }
  }

  const stats = getEffectiveWeaponStats(player);
  const hand = playerHand(player);
  const center = playerCenter(player);
  let dx = targetWorldX - hand.x;
  let dy = targetWorldY - hand.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy);
  if (targetWorldX < center.x - 0.01) {
    player.facing = -1;
  } else if (targetWorldX > center.x + 0.01) {
    player.facing = 1;
  }

  const boomerang: ActiveBoomerangEntity = {
    id: state.nextEntityId,
    itemId,
    x: hand.x,
    y: hand.y,
    vx: (dx / distance) * config.launchSpeed,
    vy: (dy / distance) * config.launchSpeed,
    originX: hand.x,
    originY: hand.y,
    maxRange: config.maxReach,
    returning: false,
    damage: Math.max(1, stats.damage),
    critChance: stats.critChance,
    spinAngle: 0,
    life: config.maxLife,
    piercing: config.piercing,
    hitCooldown: 0,
  };
  state.nextEntityId += 1;
  boomerangs.push(boomerang);
  callbacks?.onSwing?.();
  callbacks?.onSpawnParticle?.(hand.x, hand.y, '#fef08a', 3);
  return true;
}

function spawnBoomerangTrail(
  state: GameState,
  boomerang: ActiveBoomerangEntity,
  dt: number,
): void {
  if (
    boomerang.itemId !== 'flamarang' &&
    boomerang.itemId !== 'paladins_hammer'
  ) {
    return;
  }
  const nextTimer = (boomerangTrailTimers.get(boomerang) ?? 0) - dt;
  if (nextTimer > 0) {
    boomerangTrailTimers.set(boomerang, nextTimer);
    return;
  }
  boomerangTrailTimers.set(
    boomerang,
    boomerang.itemId === 'flamarang'
      ? BOOMERANG_TRAIL_INTERVAL * 0.7
      : BOOMERANG_TRAIL_INTERVAL,
  );

  const fiery = boomerang.itemId === 'flamarang';
  const palette = fiery
    ? ['#f97316', '#fb923c', '#fde047', '#ef4444']
    : ['#fde047', '#fef08a', '#60a5fa', '#f8fafc'];
  const life = fiery ? 0.34 + Math.random() * 0.22 : 0.26 + Math.random() * 0.18;
  state.particles.push({
    x: boomerang.x + (Math.random() * 2 - 1) * 5,
    y: boomerang.y + (Math.random() * 2 - 1) * 5,
    vx: -boomerang.vx * 0.1 + (Math.random() * 2 - 1) * 26,
    vy: -boomerang.vy * 0.1 + (Math.random() * 2 - 1) * 26 - 15,
    color: palette[Math.floor(Math.random() * palette.length)],
    size: fiery ? (Math.random() > 0.5 ? 4 : 2) : 2,
    life,
    maxLife: life,
    gravity: fiery ? -55 : -20,
    drag: 0.93,
    emitsLight: true,
  });
  if (state.particles.length > 620) {
    state.particles.splice(0, state.particles.length - 620);
  }
}

export function updateActiveBoomerangs(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const boomerangs = state.activeBoomerangs;
  if (!boomerangs || boomerangs.length === 0) {
    return;
  }
  const player = state.player;
  if (player.dead) {
    state.activeBoomerangs = [];
    return;
  }
  const center = playerCenter(player);

  for (let index = boomerangs.length - 1; index >= 0; index -= 1) {
    const boomerang = boomerangs[index];
    boomerang.life -= dt;
    if (boomerang.life <= 0) {
      boomerangs.splice(index, 1);
      continue;
    }
    boomerang.spinAngle += dt * 24;
    spawnBoomerangTrail(state, boomerang, dt);

    if (boomerang.returning) {
      // Boomerangs phase through walls on the way home so they never stick.
      const dx = center.x - boomerang.x;
      const dy = center.y - boomerang.y;
      const distance = Math.hypot(dx, dy);
      if (distance < BOOMERANG_RETURN_CLEAR_DISTANCE) {
        boomerangs.splice(index, 1);
        continue;
      }
      const speed = 820;
      const blend = Math.min(1, dt * 15);
      boomerang.vx +=
        ((dx / distance) * speed - boomerang.vx) * blend;
      boomerang.vy +=
        ((dy / distance) * speed - boomerang.vy) * blend;
      boomerang.x += boomerang.vx * dt;
      boomerang.y += boomerang.vy * dt;
      continue;
    }

    if (boomerang.hitCooldown > 0) {
      boomerang.hitCooldown = Math.max(0, boomerang.hitCooldown - dt);
    }

    boomerang.x += boomerang.vx * dt;
    boomerang.y += boomerang.vy * dt;

    if (circleHitsSolid(state.world, boomerang.x, boomerang.y, 6)) {
      boomerang.returning = true;
      pushPixelSparks(state, boomerang.x, boomerang.y, 8, false);
      continue;
    }

    const travelled = Math.hypot(
      boomerang.x - boomerang.originX,
      boomerang.y - boomerang.originY,
    );
    if (travelled >= boomerang.maxRange) {
      boomerang.returning = true;
      continue;
    }

    if (boomerang.hitCooldown <= 0) {
      const direction = Math.sign(boomerang.vx) || player.facing;
      const knockback = direction * 230;
      const didHit = damageSignatureWeaponsAtCircle(
        state,
        boomerang.x,
        boomerang.y,
        BOOMERANG_RADIUS,
        boomerang.damage,
        boomerang.critChance,
        knockback,
        callbacks,
      );
      if (didHit) {
        boomerang.hitCooldown = 0.12;
        if (!boomerang.piercing) {
          boomerang.returning = true;
        }
      }
    }
  }
}

export function startOrSpinFlail(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || state.activeFlail) {
    return false;
  }
  const itemId = selectedItemId(player);
  const config = getSignatureWeaponConfig(itemId);
  if (!config || config.kind !== 'flail' || itemId === null) {
    return false;
  }

  const stats = getEffectiveWeaponStats(player);
  const center = playerCenter(player);
  const angle = Math.atan2(
    targetWorldY - center.y,
    targetWorldX - center.x,
  );
  const flail: ActiveFlailEntity = {
    id: state.nextEntityId,
    itemId,
    phase: 'spinning',
    x: center.x + Math.cos(angle) * FLAIL_ORBIT_RADIUS,
    y: center.y + Math.sin(angle) * FLAIL_ORBIT_RADIUS,
    vx: 0,
    vy: 0,
    orbitAngle: angle,
    maxRange: config.maxReach,
    damage: Math.max(1, stats.damage),
    critChance: stats.critChance,
    life: config.maxLife,
    bounces: config.bounces,
    hitCooldown: 0,
  };
  state.nextEntityId += 1;
  state.activeFlail = flail;
  callbacks?.onSwing?.();
  callbacks?.onSpawnParticle?.(flail.x, flail.y, '#cbd5e1', 4);
  return true;
}

export function launchFlail(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const flail = state.activeFlail;
  if (!flail || flail.phase !== 'spinning') {
    return false;
  }
  const config = getSignatureWeaponConfig(flail.itemId);
  if (!config) {
    return false;
  }
  const center = playerCenter(state.player);
  let dx = targetWorldX - center.x;
  let dy = targetWorldY - center.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = state.player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy);
  flail.phase = 'launched';
  flail.orbitAngle = Math.atan2(dy, dx);
  flail.vx = (dx / distance) * config.launchSpeed;
  flail.vy = (dy / distance) * config.launchSpeed;
  flail.bounces = config.bounces;
  flail.life = config.maxLife;
  flail.hitCooldown = 0;
  callbacks?.onSwing?.();
  callbacks?.onSpawnParticle?.(flail.x, flail.y, '#fef08a', 6);
  return true;
}

export function updateActiveFlail(
  state: GameState,
  dt: number,
  targetWorldX: number,
  targetWorldY: number,
  holdingLeft: boolean,
  callbacks?: CombatCallbacks,
): void {
  const flail = state.activeFlail;
  if (!flail) {
    return;
  }
  const player = state.player;
  if (player.dead) {
    state.activeFlail = null;
    return;
  }
  const selectedId = selectedItemId(player);
  if (selectedId !== flail.itemId && flail.phase !== 'retracting') {
    flail.phase = 'retracting';
  }

  if (flail.hitCooldown > 0) {
    flail.hitCooldown = Math.max(0, flail.hitCooldown - dt);
  }
  const center = playerCenter(player);
  const hand = playerHand(player);

  if (flail.phase === 'spinning') {
    if (!holdingLeft) {
      launchFlail(state, targetWorldX, targetWorldY, callbacks);
      return;
    }
    const config = getSignatureWeaponConfig(flail.itemId);
    const orbitSpeed = config?.orbitSpeed ?? 9.5;
    flail.orbitAngle += dt * orbitSpeed;
    flail.x = center.x + Math.cos(flail.orbitAngle) * FLAIL_ORBIT_RADIUS;
    flail.y = center.y + Math.sin(flail.orbitAngle) * FLAIL_ORBIT_RADIUS;
    flail.vx = Math.cos(flail.orbitAngle) * orbitSpeed * FLAIL_ORBIT_RADIUS;
    flail.vy = Math.sin(flail.orbitAngle) * orbitSpeed * FLAIL_ORBIT_RADIUS;

    if (flail.hitCooldown <= 0) {
      flail.hitCooldown = FLAIL_SPIN_DAMAGE_INTERVAL;
      const knockback = Math.sign(flail.x - center.x) * 260;
      damageSignatureWeaponsAtCircle(
        state,
        flail.x,
        flail.y,
        20,
        flail.damage * FLAIL_SPIN_DAMAGE_MULT,
        flail.critChance,
        knockback === 0 ? player.facing * 260 : knockback,
        callbacks,
      );
    }
    return;
  }

  if (flail.phase === 'launched') {
    flail.life = Math.max(0, flail.life - dt);
    flail.vy += FLAIL_GRAVITY * dt;

    const nextX = flail.x + flail.vx * dt;
    const nextY = flail.y + flail.vy * dt;
    let bounced = false;
    if (!circleHitsSolid(state.world, nextX, nextY, 9)) {
      flail.x = nextX;
      flail.y = nextY;
    } else {
      if (!circleHitsSolid(state.world, nextX, flail.y, 9)) {
        flail.x = nextX;
      } else {
        flail.vx = -flail.vx * 0.55;
        bounced = true;
      }
      if (!circleHitsSolid(state.world, flail.x, nextY, 9)) {
        flail.y = nextY;
      } else {
        flail.vy = -flail.vy * 0.5;
        bounced = true;
      }
    }

    if (bounced) {
      flail.bounces -= 1;
      flailImpactStates.add(state);
      pushPixelSparks(state, flail.x, flail.y, 9, false);
      callbacks?.onSpawnParticle?.(flail.x, flail.y, '#f8fafc', 3);
      if (flail.bounces <= 0) {
        flail.phase = 'retracting';
      }
    }

    const distanceFromPlayer = Math.hypot(
      flail.x - center.x,
      flail.y - center.y,
    );
    if (distanceFromPlayer >= flail.maxRange || flail.life <= 0) {
      flail.phase = 'retracting';
    }

    if (flail.phase === 'launched' && flail.hitCooldown <= 0) {
      const direction = Math.sign(flail.vx) || player.facing;
      const knockback = direction * 340;
      const didHit = damageSignatureWeaponsAtCircle(
        state,
        flail.x,
        flail.y,
        FLAIL_LAUNCHED_RADIUS,
        flail.damage * FLAIL_LAUNCH_DAMAGE_MULT,
        flail.critChance,
        knockback,
        callbacks,
      );
      if (didHit) {
        flail.hitCooldown = FLAIL_LAUNCHED_DAMAGE_INTERVAL;
        flailImpactStates.add(state);
        callbacks?.onScreenShake?.(0.12, 4);
      }
    }
    return;
  }

  // Retracting: the chain yanks the head straight back through terrain.
  const dx = hand.x - flail.x;
  const dy = hand.y - flail.y;
  const distance = Math.hypot(dx, dy);
  if (distance < FLAIL_RETURN_CLEAR_DISTANCE) {
    state.activeFlail = null;
    return;
  }
  const speed = 960;
  const blend = Math.min(1, dt * 18);
  flail.vx += ((dx / distance) * speed - flail.vx) * blend;
  flail.vy += ((dy / distance) * speed - flail.vy) * blend;
  flail.x += flail.vx * dt;
  flail.y += flail.vy * dt;
}

export function updateSignatureWeapons(
  state: GameState,
  dt: number,
  targetWorldX: number,
  targetWorldY: number,
  holdingLeft: boolean,
  callbacks?: CombatCallbacks,
): { flailImpact: boolean } {
  flailImpactStates.delete(state);
  updateActiveYoyo(
    state,
    dt,
    targetWorldX,
    targetWorldY,
    holdingLeft,
    callbacks,
  );
  updateActiveBoomerangs(state, dt, callbacks);
  updateActiveFlail(
    state,
    dt,
    targetWorldX,
    targetWorldY,
    holdingLeft,
    callbacks,
  );
  return { flailImpact: flailImpactStates.has(state) };
}

/* ------------------------------------------------------------------------- */
/* Rendering                                                                 */
/* ------------------------------------------------------------------------- */

function drawYoyo(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  yoyo: ActiveYoyoEntity,
  nowMs: number,
): void {
  const hand = playerHand(state.player);
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle =
    yoyo.itemId === 'terrarian_yoyo'
      ? 'rgba(167, 243, 208, 0.95)'
      : 'rgba(248, 250, 252, 0.85)';
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.lineTo(yoyo.x, yoyo.y);
  ctx.stroke();
  if (yoyo.itemId === 'terrarian_yoyo') {
    const pulse = 0.7 + 0.3 * Math.sin(nowMs * 0.009);
    const glow = ctx.createRadialGradient(
      yoyo.x,
      yoyo.y,
      2,
      yoyo.x,
      yoyo.y,
      18,
    );
    glow.addColorStop(0, `rgba(52, 211, 153, ${0.5 * pulse})`);
    glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(yoyo.x, yoyo.y, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(yoyo.x, yoyo.y);
  ctx.rotate(yoyo.spinAngle);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-8, -7, 16, 14);

  if (yoyo.itemId === 'wood_yoyo') {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-7, -6, 14, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-5, -3, 10, 6);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-2, -1, 4, 2);
  } else if (yoyo.itemId === 'amazon_yoyo') {
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = '#86efac';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.fillStyle = '#052e16';
    ctx.fillRect(-2, -2, 4, 4);
  } else {
    ctx.fillStyle = '#10b981';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.fillStyle = '#ecfdf5';
    ctx.fillRect(-2, -2, 4, 4);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.9)';
    ctx.fillRect(-9, -2, 2, 4);
    ctx.fillRect(7, -2, 2, 4);
  }

  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(-9, -1, 2, 2);
  ctx.fillRect(7, -1, 2, 2);
  ctx.restore();
}

function drawBoomerangBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  itemId: ItemId,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (itemId === 'paladins_hammer') {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-9, -8, 18, 7);
    ctx.fillRect(-6, -1, 12, 9);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-7, -7, 6, 4);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(-3, -5, 6, 4);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-2, -2, 4, 12);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-9, -1, 3, 2);
    ctx.restore();
    return;
  }

  const isFire = itemId === 'flamarang';
  ctx.fillStyle = isFire ? '#ea580c' : '#3b82f6';
  ctx.beginPath();
  ctx.arc(0, 0, 9, -Math.PI * 0.85, Math.PI * 0.85);
  ctx.arc(-2.5, 0, 7, -Math.PI * 0.7, Math.PI * 0.7, true);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isFire ? '#fde047' : '#bfdbfe';
  ctx.beginPath();
  ctx.arc(1.5, 0, 5.5, -Math.PI * 0.8, Math.PI * 0.8);
  ctx.arc(-2.5, 0, 4, -Math.PI * 0.62, Math.PI * 0.62, true);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isFire ? '#fff7ed' : '#eff6ff';
  ctx.fillRect(4, -1, 2, 2);
  ctx.restore();
}

function drawBoomerang(
  ctx: CanvasRenderingContext2D,
  boomerang: ActiveBoomerangEntity,
  nowMs: number,
): void {
  const isFire = boomerang.itemId === 'flamarang';
  const isHammer = boomerang.itemId === 'paladins_hammer';
  if (isFire || isHammer) {
    const pulse = 0.65 + 0.35 * Math.sin(nowMs * 0.012);
    const radius = isHammer ? 20 : 17;
    const glow = ctx.createRadialGradient(
      boomerang.x,
      boomerang.y,
      2,
      boomerang.x,
      boomerang.y,
      radius,
    );
    glow.addColorStop(
      0,
      isFire
        ? `rgba(251, 146, 60, ${0.42 * pulse})`
        : `rgba(96, 165, 250, ${0.4 * pulse})`,
    );
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(boomerang.x, boomerang.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Speed ghosts: two fading copies behind the current rotation.
  for (let ghost = 3; ghost >= 1; ghost -= 1) {
    drawBoomerangBody(
      ctx,
      boomerang.x - boomerang.vx * 0.012 * ghost,
      boomerang.y - boomerang.vy * 0.012 * ghost,
      boomerang.spinAngle - ghost * 0.28,
      boomerang.itemId,
      0.07 * (4 - ghost),
    );
  }
  drawBoomerangBody(
    ctx,
    boomerang.x,
    boomerang.y,
    boomerang.spinAngle,
    boomerang.itemId,
    1,
  );
}

function drawChain(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const links = Math.max(1, Math.floor(distance / 9));

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();

  for (let index = 0; index < links; index += 1) {
    const t = (index + 0.5) / links;
    const px = from.x + dx * t;
    const py = from.y + dy * t;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + (index % 2 === 0 ? 0 : Math.PI / 2));
    ctx.strokeStyle = index % 2 === 0 ? '#cbd5e1' : '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.4, 1.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawSpikedBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spin: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    const spikeX = Math.cos(angle) * 13;
    const spikeY = Math.sin(angle) * 13;
    ctx.save();
    ctx.translate(spikeX, spikeY);
    ctx.rotate(angle);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-4, -4, 4, 4);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(1, 1, 4, 4);
  ctx.restore();
}

function drawSunFireball(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spin: number,
  nowMs: number,
): void {
  const pulse = 0.75 + 0.25 * Math.sin(nowMs * 0.011);
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
  glow.addColorStop(0, `rgba(251, 146, 60, ${0.5 * pulse})`);
  glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.save();
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();

  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const flicker = 0.6 + 0.4 * Math.sin(nowMs * 0.02 + index);
    ctx.save();
    ctx.translate(Math.cos(angle) * 10, Math.sin(angle) * 10);
    ctx.rotate(angle);
    ctx.fillStyle = index % 2 === 0 ? '#fb923c' : '#fde047';
    ctx.fillRect(-2, -2, 3 + flicker * 5, 4);
    ctx.restore();
  }
  ctx.restore();
}

function drawTaijiBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spin: number,
  nowMs: number,
): void {
  const pulse = 0.7 + 0.3 * Math.sin(nowMs * 0.008);
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 24);
  glow.addColorStop(0, `rgba(168, 85, 247, ${0.32 * pulse})`);
  glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.save();
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, 10, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 5, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(0, -5, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.fillRect(-1, 3, 2, 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-1, -5, 2, 2);
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawFlail(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  flail: ActiveFlailEntity,
  nowMs: number,
): void {
  const hand = playerHand(state.player);
  drawChain(ctx, hand, { x: flail.x, y: flail.y });
  const spin =
    flail.phase === 'spinning'
      ? flail.orbitAngle * 3 + nowMs * 0.006
      : flail.orbitAngle + nowMs * 0.004;

  if (flail.itemId === 'iron_flail') {
    drawSpikedBall(ctx, flail.x, flail.y, spin);
  } else if (flail.itemId === 'sunfury') {
    drawSunFireball(ctx, flail.x, flail.y, spin, nowMs);
  } else {
    drawTaijiBall(ctx, flail.x, flail.y, spin, nowMs);
  }
}

export function drawSignatureWeapons(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  if (state.player.dead) {
    return;
  }

  const yoyo = state.activeYoyo;
  if (yoyo) {
    drawYoyo(ctx, state, yoyo, nowMs);
  }

  const boomerangs = state.activeBoomerangs;
  if (boomerangs && boomerangs.length > 0) {
    for (const boomerang of boomerangs) {
      drawBoomerang(ctx, boomerang, nowMs);
    }
  }

  const flail = state.activeFlail;
  if (flail) {
    drawFlail(ctx, state, flail, nowMs);
  }
}
