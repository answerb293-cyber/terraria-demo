import type {
  BrainCreeperEntity,
  BrainOfCthulhuState,
  GameState,
  ItemId,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';
import { damagePlayer } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { dropExpertTreasureBagIfEnabled } from './BuffAndExpertSystem';
import { drawBossPixelSprite } from '../render/TerrariaBossPixelArt';

const BRAIN_NAME = '克苏鲁之脑';
const BRAIN_HP = 1250;
const BRAIN_RADIUS = 46;
const BRAIN_DAMAGE = 32;
const CREEPER_COUNT = 12;
const CREEPER_HP = 100;
const CREEPER_RADIUS = 10;
const CREEPER_DAMAGE = 14;
const PHASE_1_DRIFT_SPEED = 105;
const PHASE_2_DASH_SPEED = 420;
const TELEPORT_INTERVAL = 1.05;
const ILLUSION_COUNT = 3;
const MAX_TRAIL = 24;
const TRAIL_DECAY = 2.6;

function playerCenterX(state: GameState): number {
  return state.player.x + state.player.width / 2;
}

function playerCenterY(state: GameState): number {
  return state.player.y + state.player.height / 2;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function spawnReward(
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
    vx: (Math.random() - 0.5) * 100,
    vy: -110 - Math.random() * 60,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 180,
  });
  state.nextEntityId += 1;
}

function createCreeper(id: number, index: number, x: number, y: number): BrainCreeperEntity {
  const angle = (index / CREEPER_COUNT) * Math.PI * 2;
  const orbitRadius = 70 + (index % 3) * 12;
  return {
    id,
    x: x + Math.cos(angle) * orbitRadius,
    y: y + Math.sin(angle) * orbitRadius,
    vx: 0,
    vy: 0,
    radius: CREEPER_RADIUS,
    hp: CREEPER_HP,
    maxHp: CREEPER_HP,
    angle,
    orbitRadius,
    alive: true,
    invulnTimer: 0,
  };
}

export function createInitialBrainBoss(): BrainOfCthulhuState {
  return {
    active: false,
    name: BRAIN_NAME,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: BRAIN_RADIUS,
    hp: BRAIN_HP,
    maxHp: BRAIN_HP,
    damage: BRAIN_DAMAGE,
    phase: 1,
    aiTimer: 0,
    teleportTimer: TELEPORT_INTERVAL,
    dashTimer: 0,
    shootTimer: 0,
    invulnTimer: 0,
    creepers: [],
    illusions: [],
    trail: [],
    defeated: false,
    defeatedCount: 0,
  };
}

/**
 * Summons the two-phase Brain of Cthulhu. A held Bloody Spine is consumed when
 * present, but direct programmatic summons (tests / boss rush) never fail.
 */
export function summonBrainOfCthulhu(
  state: GameState,
  callbacks?: CombatCallbacks,
): boolean {
  const brain = state.brainBoss ?? createInitialBrainBoss();
  if (brain.active) {
    callbacks?.onStatusMessage?.('克苏鲁之脑已经苏醒！');
    return false;
  }

  removeItem(state.player, 'bloody_spine', 1);

  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);
  brain.active = true;
  brain.name = BRAIN_NAME;
  brain.x = centerX + state.player.facing * 180;
  brain.y = Math.max(60, centerY - 190);
  brain.vx = 0;
  brain.vy = 0;
  brain.radius = BRAIN_RADIUS;
  brain.hp = BRAIN_HP;
  brain.maxHp = BRAIN_HP;
  brain.damage = BRAIN_DAMAGE;
  brain.phase = 1;
  brain.aiTimer = 2.2;
  brain.teleportTimer = TELEPORT_INTERVAL;
  brain.dashTimer = 0;
  brain.shootTimer = 0;
  brain.invulnTimer = 0;
  brain.creepers = Array.from({ length: CREEPER_COUNT }, (_, index) =>
    createCreeper(state.nextEntityId + index, index, brain.x, brain.y),
  );
  state.nextEntityId += CREEPER_COUNT;
  brain.illusions = [];
  brain.trail = [];
  state.brainBoss = brain;

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.7, 9);
  callbacks?.onSpawnParticle?.(brain.x, brain.y, '#dc2626', 34);
  callbacks?.onSpawnParticle?.(brain.x, brain.y, '#fda4af', 22);
  callbacks?.onStatusMessage?.(
    '克苏鲁之脑降临！先击碎环绕它的 12 只飞眼，才能伤害本体！',
  );
  return true;
}

function transitionToPhaseTwo(
  brain: BrainOfCthulhuState,
  callbacks?: CombatCallbacks,
): void {
  if (brain.phase === 2) {
    return;
  }
  brain.phase = 2;
  brain.aiTimer = 0.6;
  brain.teleportTimer = 0.2;
  brain.invulnTimer = 0;
  brain.trail = [];
  brain.illusions = [];
  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.8, 11);
  callbacks?.onSpawnParticle?.(brain.x, brain.y, '#be123c', 40);
  callbacks?.onSpawnParticle?.(brain.x, brain.y, '#fecaca', 24);
  callbacks?.onStatusMessage?.('克苏鲁之脑失去了护卫，露出狂暴核心！');
}

function livingCreepers(brain: BrainOfCthulhuState): BrainCreeperEntity[] {
  return brain.creepers.filter((creeper) => creeper.alive);
}

/**
 * Phase 1 redirects every hit to the closest living Creeper. Once all 12 are
 * gone the shield shatters and later calls damage the exposed core directly.
 */
export function damageBrainOfCthulhu(
  state: GameState,
  rawDamage: number,
  hitX: number,
  hitY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const brain = state.brainBoss;
  if (!brain?.active) {
    return false;
  }
  if (brain.phase === 1) {
    const living = livingCreepers(brain);
    if (living.length > 0) {
      let target = living[0];
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const creeper of living) {
        const distance = Math.hypot(creeper.x - hitX, creeper.y - hitY);
        if (distance < bestDistance) {
          bestDistance = distance;
          target = creeper;
        }
      }
      const applied = Math.max(1, Math.round(rawDamage));
      target.hp = Math.max(0, target.hp - applied);
      // Creepers are one-hit swarm targets: no per-eye invulnerability, so a
      // rapid multi-hit weapon can mow through the whole orbit.
      target.invulnTimer = 0;
      callbacks?.onHit?.();
      callbacks?.onSpawnParticle?.(target.x, target.y, '#ef4444', 8);
      callbacks?.onFloatingText?.(
        target.x,
        target.y - target.radius - 6,
        `-${applied}`,
        '#fca5a5',
      );
      if (target.hp <= 0) {
        target.alive = false;
        callbacks?.onSpawnParticle?.(target.x, target.y, '#7f1d1d', 14);
        callbacks?.onSpawnParticle?.(target.x, target.y, '#fda4af', 8);
      }
      if (livingCreepers(brain).length === 0) {
        transitionToPhaseTwo(brain, callbacks);
      }
      return true;
    }
    transitionToPhaseTwo(brain, callbacks);
  }

  const applied = Math.max(1, Math.round(rawDamage));
  brain.hp = Math.max(0, brain.hp - applied);
  callbacks?.onHit?.();
  callbacks?.onSpawnParticle?.(hitX, hitY, '#dc2626', 10);
  callbacks?.onSpawnParticle?.(hitX, hitY, '#fecaca', 6);
  callbacks?.onFloatingText?.(hitX, hitY - 8, `-${applied}`, '#fda4af');

  if (brain.hp <= 0) {
    brain.hp = 0;
    brain.active = false;
    brain.defeated = true;
    brain.defeatedCount += 1;
    brain.creepers = [];
    brain.illusions = [];
    brain.trail = [];
    state.brainDefeated = true;

    state.player.coins = (state.player.coins ?? 0) + 350;
    spawnReward(state, brain.x - 24, brain.y, 'crimtane_ore', 25, callbacks);
    spawnReward(state, brain.x + 20, brain.y - 6, 'brain_of_confusion', 1, callbacks);
    spawnReward(state, brain.x, brain.y + 10, 'blood_butcherer', 1, callbacks);
    spawnReward(state, brain.x + 8, brain.y + 22, 'healing_potion', 5, callbacks);
    dropExpertTreasureBagIfEnabled(
      state,
      brain.x,
      brain.y,
      BRAIN_NAME,
      callbacks,
    );

    callbacks?.onSpawnParticle?.(brain.x, brain.y, '#dc2626', 46);
    callbacks?.onSpawnParticle?.(brain.x, brain.y, '#fecaca', 28);
    callbacks?.onVictory?.();
    callbacks?.onScreenShake?.(0.9, 12);
    callbacks?.onStatusMessage?.(
      '击碎克苏鲁之脑！获得猩红矿、混乱之脑与血腥屠刀！',
    );
  }

  return true;
}

export function updateBrainOfCthulhu(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const brain = state.brainBoss;
  if (!brain?.active || dt <= 0) {
    return;
  }

  const player = state.player;
  if (player.dead) {
    brain.active = false;
    brain.illusions = [];
    brain.trail = [];
    callbacks?.onStatusMessage?.('克苏鲁之脑沉入猩红血雾……');
    return;
  }

  brain.invulnTimer = Math.max(0, brain.invulnTimer - dt);
  brain.aiTimer = Math.max(0, brain.aiTimer - dt);
  const centerX = playerCenterX(state);
  const centerY = playerCenterY(state);

  for (const ghost of brain.trail) {
    ghost.alpha -= dt * TRAIL_DECAY;
  }
  brain.trail = brain.trail.filter((ghost) => ghost.alpha > 0);
  for (const illusion of brain.illusions) {
    illusion.alpha -= dt * 1.6;
  }
  brain.illusions = brain.illusions.filter((illusion) => illusion.alpha > 0);

  if (brain.phase === 1) {
    const targetX = centerX - state.player.facing * 120;
    const targetY = centerY - 150;
    const dx = targetX - brain.x;
    const dy = targetY - brain.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(PHASE_1_DRIFT_SPEED, distance * 2.4);
    brain.vx = distance > 1e-6 ? (dx / distance) * speed : 0;
    brain.vy = distance > 1e-6 ? (dy / distance) * speed : 0;
    brain.x += brain.vx * dt;
    brain.y += brain.vy * dt;

    for (const creeper of brain.creepers) {
      if (!creeper.alive) {
        continue;
      }
      creeper.angle += dt * 1.25;
      creeper.invulnTimer = Math.max(0, creeper.invulnTimer - dt);
      const orbitX =
        brain.x + Math.cos(creeper.angle) * creeper.orbitRadius;
      const orbitY =
        brain.y + Math.sin(creeper.angle) * creeper.orbitRadius * 0.72;
      creeper.vx = (orbitX - creeper.x) / Math.max(dt, 1e-6);
      creeper.vy = (orbitY - creeper.y) / Math.max(dt, 1e-6);
      creeper.x = orbitX;
      creeper.y = orbitY;

      const overlap =
        Math.hypot(
          creeper.x - (player.x + player.width / 2),
          creeper.y - (player.y + player.height / 2),
        ) <=
        creeper.radius + Math.max(player.width, player.height) / 2;
      if (overlap) {
        damagePlayer(
          state,
          CREEPER_DAMAGE,
          creeper.x < player.x ? 190 : -190,
          callbacks,
        );
      }
    }
    if (livingCreepers(brain).length === 0) {
      transitionToPhaseTwo(brain, callbacks);
    }
  } else {
    brain.teleportTimer -= dt;
    brain.dashTimer = Math.max(0, brain.dashTimer - dt);

    if (brain.teleportTimer <= 0) {
      brain.teleportTimer = TELEPORT_INTERVAL;
      const angle = Math.random() * Math.PI * 2;
      const distance = 150 + Math.random() * 90;
      brain.trail.push({ x: brain.x, y: brain.y, alpha: 0.55 });
      brain.x = centerX + Math.cos(angle) * distance;
      brain.y = centerY + Math.sin(angle) * distance * 0.7 - 40;
      brain.vx = 0;
      brain.vy = 0;
      brain.illusions = Array.from({ length: ILLUSION_COUNT }, (_, index) => {
        const offsetAngle = angle + (index - 1) * 0.5 + Math.PI;
        return {
          x: brain.x + Math.cos(offsetAngle) * (56 + index * 16),
          y: brain.y + Math.sin(offsetAngle) * (40 + index * 10),
          alpha: 0.42,
        };
      });
      callbacks?.onSpawnParticle?.(brain.x, brain.y, '#be123c', 14);
      callbacks?.onSpawnParticle?.(brain.x, brain.y, '#fda4af', 8);
    }

    if (brain.aiTimer <= 0) {
      brain.aiTimer = 0.95 + Math.random() * 0.35;
      const dx = centerX - brain.x;
      const dy = centerY - brain.y;
      const distance = Math.hypot(dx, dy);
      brain.vx =
        distance > 1e-6 ? (dx / distance) * PHASE_2_DASH_SPEED : PHASE_2_DASH_SPEED;
      brain.vy =
        distance > 1e-6 ? (dy / distance) * PHASE_2_DASH_SPEED : 0;
      brain.dashTimer = 0.38;
      brain.trail.push({ x: brain.x, y: brain.y, alpha: 0.75 });
      if (brain.trail.length > MAX_TRAIL) {
        brain.trail.shift();
      }
      callbacks?.onScreenShake?.(0.12, 3);
    }

    brain.x += brain.vx * dt;
    brain.y += brain.vy * dt;
    if (brain.dashTimer <= 0) {
      brain.vx *= Math.max(0, 1 - dt * 6);
      brain.vy *= Math.max(0, 1 - dt * 6);
    }

    const hitPlayer =
      Math.hypot(
        brain.x - (player.x + player.width / 2),
        brain.y - (player.y + player.height / 2),
      ) <=
      brain.radius + Math.max(player.width, player.height) / 2;
    if (hitPlayer) {
      damagePlayer(
        state,
        brain.damage,
        brain.x < player.x ? 300 : -300,
        callbacks,
      );
    }
  }

  // Keep the arena brain inside the current world bounds.
  brain.x = clamp(brain.x, brain.radius, state.world.width * 16 - brain.radius);
  brain.y = clamp(brain.y, brain.radius, state.world.height * 16 - brain.radius);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function drawCreeper(
  ctx: CanvasRenderingContext2D,
  creeper: BrainCreeperEntity,
  nowMs: number,
): void {
  if (!creeper.alive) {
    return;
  }
  const pulse = 0.85 + Math.sin(nowMs * 0.006 + creeper.id) * 0.15;
  ctx.save();
  ctx.translate(creeper.x, creeper.y);
  ctx.globalAlpha = pulse;
  // Blood-red sclera.
  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.arc(0, 0, creeper.radius + 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, 0, creeper.radius, 0, Math.PI * 2);
  ctx.fill();
  // Angry veins.
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-creeper.radius * 0.7, -2);
  ctx.lineTo(0, 0);
  ctx.lineTo(creeper.radius * 0.7, 2);
  ctx.stroke();
  // Slit pupil.
  ctx.fillStyle = '#fecaca';
  ctx.beginPath();
  ctx.ellipse(0, 0, creeper.radius * 0.42, creeper.radius * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-1, -creeper.radius * 0.55, 2, creeper.radius * 1.1);

  // v2.25.0 — pixel Creeper eye.
  drawBossPixelSprite(
    ctx,
    'brain_of_cthulhu',
    'creeper',
    0,
    0,
    creeper.radius * 2.5,
    creeper.radius * 2.5,
    { hitFlash: creeper.invulnTimer > 0 },
  );
  ctx.restore();
}

/** Draws the pulsing brain, its tentacles, phase-2 illusions and 12 Creepers. */
export function drawBrainOfCthulhu(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const brain = state.brainBoss;
  if (!brain?.active) {
    return;
  }

  for (const ghost of brain.trail) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ghost.alpha) * 0.5;
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, brain.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const illusion of brain.illusions) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, illusion.alpha);
    ctx.fillStyle = '#be123c';
    ctx.beginPath();
    ctx.ellipse(
      illusion.x,
      illusion.y,
      brain.radius * 0.9,
      brain.radius * 0.72,
      0.3,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.strokeStyle = '#fda4af';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(illusion.x, illusion.y, brain.radius * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const pulse = 1 + Math.sin(nowMs * 0.005) * 0.045;
  const radius = brain.radius * pulse;

  ctx.save();
  ctx.translate(brain.x, brain.y);

  // Nerve tentacles trailing beneath the core.
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 3;
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2 + Math.sin(nowMs * 0.002 + index) * 0.2;
    const startX = Math.cos(angle) * radius * 0.7;
    const startY = Math.sin(angle) * radius * 0.55;
    const endX = Math.cos(angle) * radius * 1.35;
    const endY = Math.sin(angle) * radius * 1.2 + 10;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      startX * 1.15,
      startY * 1.15 + 8,
      endX,
      endY,
    );
    ctx.stroke();
  }

  // Deep outline and fleshy body.
  ctx.fillStyle = '#3f0713';
  ctx.beginPath();
  ctx.ellipse(0, 0, radius + 3, radius * 0.82 + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = brain.phase === 2 ? '#be123c' : '#9f1239';
  ctx.beginPath();
  ctx.ellipse(0, 0, radius, radius * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wrinkle folds.
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 2.4;
  for (let fold = -2; fold <= 2; fold += 1) {
    ctx.beginPath();
    ctx.ellipse(0, fold * 8, radius * 0.72, radius * 0.2, fold * 0.18, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Two hemispheres and the pulsating central seam.
  ctx.strokeStyle = '#fda4af';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.8);
  ctx.quadraticCurveTo(radius * 0.12, 0, 0, radius * 0.8);
  ctx.stroke();
  ctx.fillStyle = `rgba(254, 205, 211, ${0.18 + Math.abs(Math.sin(nowMs * 0.005)) * 0.22})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.16, radius * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  // Core eye / exposed weak point in phase 2.
  if (brain.phase === 2) {
    ctx.fillStyle = '#fecaca';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.16 * (0.85 + Math.sin(nowMs * 0.01) * 0.15), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Phase-1 shield shimmer.
    ctx.strokeStyle = 'rgba(252, 165, 165, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7 + Math.sin(nowMs * 0.004) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  // v2.25.0 — pulsing pixel brain lobes or exposed blood-eye heart.
  drawBossPixelSprite(
    ctx,
    'brain_of_cthulhu',
    brain.phase === 2 ? 'phase2' : 'phase1',
    brain.x,
    brain.y,
    brain.radius * 2.35,
    brain.radius * 2.1,
    { hitFlash: brain.invulnTimer > 0 },
  );

  for (const creeper of brain.creepers) {
    drawCreeper(ctx, creeper, nowMs);
  }
}
