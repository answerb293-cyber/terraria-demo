import { TILE_DEFS, TILE_SIZE } from '../constants';
import { moveWithCollision } from '../physics/Collision';
import type { GameState } from '../types';
import { getTile } from '../world/WorldGen';

export interface GrappleCallbacks {
  onShoot?: () => void;
  onLatch?: () => void;
  onSpawnParticle?: (x: number, y: number, color: string, count: number) => void;
}

export const GRAPPLE_MAX_LENGTH = 260;
export const GRAPPLE_SHOOT_SPEED = 640;
export const GRAPPLE_PULL_SPEED = 420;

const GRAPPLE_ARRIVE_DISTANCE = 18;
const GRAPPLE_RELEASE_JUMP_VY = -370;
const GRAPPLE_WING_FLIGHT_RESET = 1.8;
const GRAPPLE_SUBSTEP_PX = 2;
const CHAIN_LINK_SPACING = 8;

function getPlayerCenter(state: GameState): { x: number; y: number } {
  const player = state.player;
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

/**
 * Fires a grappling hook from the player's center towards (targetWorldX, targetWorldY).
 */
export function fireGrappleHook(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: GrappleCallbacks,
): boolean {
  if (state.player.dead) {
    return false;
  }

  const { x: cx, y: cy } = getPlayerCenter(state);
  const dx = targetWorldX - cx;
  const dy = targetWorldY - cy;
  const dist = Math.hypot(dx, dy);
  const dirX = dist > 1e-4 ? dx / dist : state.player.facing >= 0 ? 1 : -1;
  const dirY = dist > 1e-4 ? dy / dist : 0;

  state.grapple = {
    active: true,
    latched: false,
    x: cx,
    y: cy,
    vx: dirX * GRAPPLE_SHOOT_SPEED,
    vy: dirY * GRAPPLE_SHOOT_SPEED,
    maxLength: GRAPPLE_MAX_LENGTH,
  };

  callbacks?.onShoot?.();
  callbacks?.onSpawnParticle?.(cx, cy, '#cbd5e1', 5);
  callbacks?.onSpawnParticle?.(cx, cy, '#38bdf8', 4);
  return true;
}

/**
 * Releases the active grappling hook. When jumpBoost is true, launches the player
 * upward and refreshes double jump & Angel Wings flight time for seamless aerial combos.
 */
export function releaseGrappleHook(
  state: GameState,
  jumpBoost = false,
): boolean {
  if (!state.grapple?.active) {
    return false;
  }

  state.grapple = null;
  if (jumpBoost) {
    state.player.vy = GRAPPLE_RELEASE_JUMP_VY;
    state.player.onGround = false;
    state.player.doubleJumpAvailable = true;
    state.player.wingFlightTime = GRAPPLE_WING_FLIGHT_RESET;
  }
  return true;
}

/**
 * Updates grapple flight, tile latching, and player reeling/hovering.
 * Returns true when the grapple controls the player's motion this frame
 * (caller should skip standard gravity).
 */
export function updateGrappleHook(
  state: GameState,
  dt: number,
  callbacks?: GrappleCallbacks,
): boolean {
  if (state.player.dead) {
    state.grapple = null;
    return false;
  }

  const grapple = state.grapple;
  if (!grapple || !grapple.active) {
    return false;
  }

  if (!Number.isFinite(dt) || dt <= 0) {
    return grapple.latched;
  }

  let pullDt = dt;

  if (!grapple.latched) {
    const { x: cx, y: cy } = getPlayerCenter(state);
    const maxLength = grapple.maxLength > 0 ? grapple.maxLength : GRAPPLE_MAX_LENGTH;
    const travel = Math.hypot(grapple.vx * dt, grapple.vy * dt);
    const steps = Math.max(1, Math.min(64, Math.ceil(travel / GRAPPLE_SUBSTEP_PX)));
    const stepDt = dt / steps;
    let remainingSteps = 0;

    for (let i = 0; i < steps; i++) {
      grapple.x += grapple.vx * stepDt;
      grapple.y += grapple.vy * stepDt;

      const distFromPlayer = Math.hypot(grapple.x - cx, grapple.y - cy);
      if (distFromPlayer > maxLength) {
        state.grapple = null;
        return false;
      }

      const tx = Math.floor(grapple.x / TILE_SIZE);
      const ty = Math.floor(grapple.y / TILE_SIZE);
      const tile = getTile(state.world, tx, ty);
      if (TILE_DEFS[tile]?.solid) {
        grapple.latched = true;
        grapple.vx = 0;
        grapple.vy = 0;
        state.player.doubleJumpAvailable = true;
        state.player.wingFlightTime = GRAPPLE_WING_FLIGHT_RESET;
        callbacks?.onLatch?.();
        callbacks?.onSpawnParticle?.(grapple.x, grapple.y, '#e2e8f0', 8);
        callbacks?.onSpawnParticle?.(grapple.x, grapple.y, '#38bdf8', 6);
        remainingSteps = steps - 1 - i;
        break;
      }
    }

    if (!grapple.latched) {
      return false;
    }

    pullDt = remainingSteps * stepDt;
    if (pullDt <= 0) {
      return true;
    }
  }

  const player = state.player;
  const { x: cx, y: cy } = getPlayerCenter(state);
  const dx = grapple.x - cx;
  const dy = grapple.y - cy;
  const dist = Math.hypot(dx, dy);

  if (dist > GRAPPLE_ARRIVE_DISTANCE) {
    const pullSpeed = Math.min(GRAPPLE_PULL_SPEED, dist / pullDt);
    player.vx = (dx / dist) * pullSpeed;
    player.vy = (dy / dist) * pullSpeed;
    player.isGliding = false;
    moveWithCollision(state.world, player, pullDt, true);

    const postCenter = getPlayerCenter(state);
    const postDist = Math.hypot(grapple.x - postCenter.x, grapple.y - postCenter.y);
    if (postDist <= GRAPPLE_ARRIVE_DISTANCE) {
      player.vx = 0;
      player.vy = 0;
    }
  } else {
    player.vx = 0;
    player.vy = 0;
    player.isGliding = false;
  }

  return true;
}

/**
 * Renders the metallic chain links and glowing three-pronged steel grapple head
 * in world space.
 */
export function drawGrappleHook(
  ctx: CanvasRenderingContext2D,
  state: GameState,
): void {
  const grapple = state.grapple;
  if (!grapple?.active) {
    return;
  }

  const { x: startX, y: startY } = getPlayerCenter(state);
  const endX = grapple.x;
  const endY = grapple.y;
  const dx = endX - startX;
  const dy = endY - startY;
  const length = Math.hypot(dx, dy);
  const angle =
    length > 1e-4
      ? Math.atan2(dy, dx)
      : Math.atan2(grapple.vy, grapple.vx || (state.player.facing >= 0 ? 1 : -1));

  ctx.save();

  // Dark backing cord for crisp silhouette against bright skies or dark caves
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Alternating bright & dark forged steel chain links every 8px
  const linkCount = Math.max(1, Math.floor(length / CHAIN_LINK_SPACING));
  for (let i = 0; i <= linkCount; i++) {
    const dist = Math.min(length, i * CHAIN_LINK_SPACING);
    const t = length > 1e-4 ? dist / length : 0;
    const lx = startX + dx * t;
    const ly = startY + dy * t;
    const isBright = i % 2 === 0;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);

    if (isBright) {
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner ring aperture
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.4, 0.7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Specular glint
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-1.5, -1.4, 2.2, 0.8);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.7, 1.35, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-1.2, -0.8, 2, 0.6);
    }

    ctx.restore();
  }

  // Three-pronged refined steel hook head with cyan/blue glow
  ctx.save();
  ctx.translate(endX, endY);

  if (grapple.latched) {
    // Subtle luminous blue anchor ring when latched
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.rotate(angle);

  // Outer upper & lower swept claws
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-2, side * 1.5);
    ctx.quadraticCurveTo(2.5, side * 6.5, 6.5, side * 4.5);
    ctx.stroke();
  }

  // Steel highlight on upper & lower claws
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-2, side * 1.5);
    ctx.quadraticCurveTo(2.5, side * 6.5, 6.5, side * 4.5);
    ctx.stroke();
  }

  // Center spear prong
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(1, -2.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(1, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Steel collar hub
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(-1.5, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing blue energy core & prong tips
  ctx.fillStyle = grapple.latched ? '#bae6fd' : '#38bdf8';
  ctx.beginPath();
  ctx.arc(0.5, 0, grapple.latched ? 2.1 : 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(6.5, -4.5, 1.1, 0, Math.PI * 2);
  ctx.arc(6.5, 4.5, 1.1, 0, Math.PI * 2);
  ctx.arc(8.2, 0, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}
