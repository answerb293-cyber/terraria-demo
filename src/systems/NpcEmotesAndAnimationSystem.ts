import { TILE_SIZE } from '../constants';
import type {
  CapeNode,
  GameState,
  NpcEmoteKind,
  PlayerState,
} from '../types';
import { NPC_HAPPINESS_PREFS } from './NpcHappinessAndAiSystem';

/**
 * v2.33.0 NPC Social Emote Bubbles + 20-Frame Terraria Walk Cycle + 6-Node Cape Physics.
 */

export const WALK_CYCLE_FRAMES = 20;
export const CAPE_NODE_COUNT = 6;
export const CAPE_SEGMENT_LEN = 3.2;
export const NPC_SOCIAL_RADIUS_PX = 5 * TILE_SIZE; // 80px

/* ============================================================================
 * 1. NPC Social Emote Bubbles (Chat, RPS, Heart, Anger, Music)
 * ========================================================================== */

const RPS_EMOTES: readonly NpcEmoteKind[] = ['rock', 'paper', 'scissors'];

export function updateNpcSocialEmotes(state: GameState, dt: number): void {
  const npcs = state.npcs;
  if (!npcs || npcs.length === 0 || dt <= 0) return;

  for (const npc of npcs) {
    if (npc.emoteBubble) {
      npc.emoteBubble.timer -= dt;
      if (npc.emoteBubble.timer <= 0) {
        npc.emoteBubble = null;
      }
    }
    npc.emoteCooldown = Math.max(0, (npc.emoteCooldown ?? 0) - dt);
  }

  // Pairwise social interaction when two town NPCs stand within 5 tiles
  for (let i = 0; i < npcs.length; i += 1) {
    const a = npcs[i];
    if (a.emoteBubble || (a.emoteCooldown ?? 0) > 0) continue;

    for (let j = i + 1; j < npcs.length; j += 1) {
      const b = npcs[j];
      if (b.emoteBubble || (b.emoteCooldown ?? 0) > 0) continue;

      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist > NPC_SOCIAL_RADIUS_PX) continue;

      const prefA = NPC_HAPPINESS_PREFS[a.kind];
      let emoteA: NpcEmoteKind = 'chat';
      let emoteB: NpcEmoteKind = 'music';

      if (prefA.lovedNeighbors.includes(b.kind)) {
        emoteA = 'heart';
        emoteB = 'heart';
      } else if (prefA.dislikedNeighbors.includes(b.kind)) {
        emoteA = 'anger';
        emoteB = 'anger';
      } else if ((a.id + b.id + Math.floor(state.time.dayTime * 100)) % 2 === 0) {
        // Classic Terraria NPC Rock-Paper-Scissors!
        emoteA = RPS_EMOTES[(a.id + Math.floor(state.time.dayTime * 50)) % 3];
        emoteB = RPS_EMOTES[(b.id + 1 + Math.floor(state.time.dayTime * 50)) % 3];
      }

      a.emoteBubble = { kind: emoteA, timer: 3.2, maxTimer: 3.2 };
      b.emoteBubble = { kind: emoteB, timer: 3.2, maxTimer: 3.2 };
      a.emoteCooldown = 9.0;
      b.emoteCooldown = 9.0;
      break;
    }
  }
}

export function drawNpcEmoteBubbles(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const npcs = state.npcs;
  if (!npcs || npcs.length === 0) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const npc of npcs) {
    const bubble = npc.emoteBubble;
    if (!bubble || bubble.timer <= 0) continue;

    const bob = Math.round(Math.sin(nowMs * 0.008 + npc.id) * 1.5);
    const bx = Math.round(npc.x + npc.width / 2 - 8);
    const by = Math.round(npc.y - 20 + bob);

    // 16x14 crisp pixel speech bubble with 1px dark outline + pointer tail
    ctx.fillStyle = '#141016';
    ctx.fillRect(bx - 1, by - 1, 18, 15);
    ctx.fillRect(bx + 6, by + 14, 4, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(bx, by, 16, 13);
    ctx.fillRect(bx + 7, by + 13, 2, 2);

    // Pixel emote glyph inside bubble
    if (bubble.kind === 'heart') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx + 4, by + 3, 3, 3);
      ctx.fillRect(bx + 9, by + 3, 3, 3);
      ctx.fillRect(bx + 5, by + 5, 6, 3);
      ctx.fillRect(bx + 7, by + 8, 2, 2);
    } else if (bubble.kind === 'anger') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bx + 4, by + 3, 8, 2);
      ctx.fillRect(bx + 7, by + 5, 2, 5);
    } else if (bubble.kind === 'rock') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(bx + 4, by + 4, 8, 6);
    } else if (bubble.kind === 'paper') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx + 4, by + 2, 8, 9);
    } else if (bubble.kind === 'scissors') {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx + 4, by + 3, 3, 3);
      ctx.fillRect(bx + 9, by + 3, 3, 3);
      ctx.fillRect(bx + 6, by + 6, 4, 4);
    } else if (bubble.kind === 'music') {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(bx + 5, by + 3, 6, 2);
      ctx.fillRect(bx + 5, by + 5, 2, 5);
      ctx.fillRect(bx + 9, by + 5, 2, 4);
    } else {
      // chat ellipsis
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx + 4, by + 6, 2, 2);
      ctx.fillRect(bx + 7, by + 6, 2, 2);
      ctx.fillRect(bx + 10, by + 6, 2, 2);
    }
  }
  ctx.restore();
}

/* ============================================================================
 * 2. 20-Frame Terraria Walk Cycle Kinematics
 * ========================================================================== */

export interface Walk20FramePose {
  frameIndex: number; // 0..19
  leftLegAngle: number;
  rightLegAngle: number;
  leftArmAngle: number;
  rightArmAngle: number;
  torsoBobY: number;
  footstepBeat: boolean;
}

/**
 * Advances and computes the 20-frame Terraria walk pose with independent leg/arm
 * swing curves, smooth vertical torso bob, and footstep cadence on frames 4 & 14.
 */
export function compute20FrameWalkPose(
  player: PlayerState,
  dt: number,
): Walk20FramePose {
  const speed = Math.abs(player.vx);
  const moving = player.onGround && speed > 8;
  const prevFrame = Math.floor(player.walkCycleFrame ?? 0) % WALK_CYCLE_FRAMES;

  if (moving && dt > 0) {
    const fps = 16 + Math.min(18, speed * 0.08);
    const next = ((player.walkCycleFrame ?? 0) + dt * fps) % WALK_CYCLE_FRAMES;
    player.walkCycleFrame = next;
  } else if (!moving) {
    player.walkCycleFrame = 0;
  }

  const frameIndex = Math.floor(player.walkCycleFrame ?? 0) % WALK_CYCLE_FRAMES;
  const phase = (frameIndex / WALK_CYCLE_FRAMES) * Math.PI * 2;
  const stride = moving ? 1 : 0;

  return {
    frameIndex,
    leftLegAngle: Math.sin(phase) * 0.62 * stride,
    rightLegAngle: -Math.sin(phase) * 0.62 * stride,
    leftArmAngle: -Math.sin(phase) * 0.48 * stride,
    rightArmAngle: Math.sin(phase) * 0.48 * stride,
    torsoBobY: moving ? Math.round(Math.abs(Math.cos(phase)) * -1.5) : 0,
    footstepBeat:
      moving &&
      frameIndex !== prevFrame &&
      (frameIndex === 4 || frameIndex === 14),
  };
}

/* ============================================================================
 * 3. 6-Node Wind & Velocity Flowing Cape Physics
 * ========================================================================== */

export function updatePlayerCapePhysics(
  player: PlayerState,
  windSpeed: number,
  dt: number,
): CapeNode[] {
  const anchorX = player.x + (player.facing === 1 ? 2 : player.width - 2);
  const anchorY = player.y + 9;

  if (!player.capeNodes || player.capeNodes.length !== CAPE_NODE_COUNT) {
    player.capeNodes = Array.from({ length: CAPE_NODE_COUNT }, (_, i) => ({
      x: anchorX - player.facing * i * CAPE_SEGMENT_LEN,
      y: anchorY + i * 2.2,
    }));
  }

  const nodes = player.capeNodes;
  nodes[0].x = anchorX;
  nodes[0].y = anchorY;

  const step = Math.min(0.05, Math.max(0.001, dt));
  const trailForceX = -player.vx * 0.14 + windSpeed * 28 - player.facing * 14;
  const gravityY = 62 - Math.min(40, Math.abs(player.vx) * 0.12);

  for (let i = 1; i < nodes.length; i += 1) {
    const prev = nodes[i - 1];
    const cur = nodes[i];
    cur.x += trailForceX * step;
    cur.y += gravityY * step;

    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    const dist = Math.hypot(dx, dy) || 1;
    cur.x = prev.x + (dx / dist) * CAPE_SEGMENT_LEN;
    cur.y = prev.y + (dy / dist) * CAPE_SEGMENT_LEN;
  }

  return nodes;
}

export function drawAnimatedPlayerCape(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
): void {
  const nodes = player.capeNodes;
  if (!nodes || nodes.length < 2) return;

  const acc = player.accessories ?? [];
  const capeColor = acc.includes('silk_cloak')
    ? '#dc2626'
    : acc.includes('worm_scarf')
      ? '#7c3aed'
      : null;
  if (!capeColor) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let i = 1; i < nodes.length; i += 1) {
    const n = nodes[i];
    const w = 3 + Math.floor(i / 2);
    const x = Math.round(n.x - w / 2);
    const y = Math.round(n.y);
    ctx.fillStyle = '#141016';
    ctx.fillRect(x - 1, y - 1, w + 2, 5);
    ctx.fillStyle = capeColor;
    ctx.fillRect(x, y, w, 3);
  }
  ctx.restore();
}
