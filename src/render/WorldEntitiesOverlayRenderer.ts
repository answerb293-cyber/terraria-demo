import type { GameState, PlayerState } from '../types';
import { CRITTER_SPECS } from '../systems/CritterAndLiquidDepthSystem';
import { EVENT_BOSS_SPECS } from '../systems/EventBossesAndWorldEventsSystem';
import {
  getLightPetEmission,
  getPlayerDyeTint,
} from '../systems/ExtendedInventorySystem';
import {
  drawGorePieces,
  drawPlayerEquipmentLayers,
} from './VisualPolishAndGoreSystem';
import {
  drawAnimatedPlayerCape,
  drawNpcEmoteBubbles,
} from '../systems/NpcEmotesAndAnimationSystem';

/**
 * v2.32.0 Live Canvas Rendering Integration for v2.26.0–v2.31.0 entities:
 * - 7 Event Bosses (Deerclops, Betsy, Mourning Wood, Pumpking, Santa-NK1, Ice Queen, Martian Saucer)
 * - 7 Wildlife Critters (Bunny, Squirrel, Bird, Butterfly, Firefly, Snail, Worm)
 * - Summoner Sentries (Ballista & Frost Hydra)
 * - Kill Gore Fragments, Layered Equipment, Player Dye Tint & Light Pets
 * - Golden Achievement Unlock Toast Banners
 */

export function drawWorldCritters(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const critters = state.critters;
  if (!critters || critters.length === 0) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const c of critters) {
    const spec = CRITTER_SPECS[c.kind];
    const bob = spec.flying ? Math.round(Math.sin(nowMs * 0.012 + c.id) * 3) : 0;
    const x = Math.round(c.x);
    const y = Math.round(c.y + bob);

    // Firefly warm glow halo
    if (c.kind === 'firefly') {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.fillRect(x - 4, y - 4, 12, 12);
    }

    // 1px dark pixel outline + body + 1px eye
    ctx.fillStyle = '#141016';
    ctx.fillRect(x - 1, y - 1, 10, 8);
    ctx.fillStyle = spec.color;
    ctx.fillRect(x, y, 8, 6);
    if (c.kind === 'bunny') {
      // Classic white bunny ears!
      ctx.fillStyle = '#141016';
      ctx.fillRect(x + 1, y - 5, 3, 5);
      ctx.fillRect(x + 5, y - 5, 3, 5);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, y - 4, 1, 4);
      ctx.fillRect(x + 6, y - 4, 1, 4);
    } else if (c.kind === 'butterfly') {
      const wingY = Math.floor(nowMs / 120) % 2 === 0 ? -3 : -1;
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(x - 2, y + wingY, 4, 4);
      ctx.fillRect(x + 6, y + wingY, 4, 4);
    }
    ctx.fillStyle = '#141016';
    ctx.fillRect(c.facing === 1 ? x + 6 : x + 1, y + 2, 1, 1);
  }
  ctx.restore();
}

export function drawSummonerSentries(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const sentries = state.sentries;
  if (!sentries || sentries.length === 0) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const s of sentries) {
    const x = Math.round(s.x - 10);
    const y = Math.round(s.y - 18);
    const pulse = Math.floor(nowMs / 200) % 2;
    ctx.fillStyle = '#141016';
    ctx.fillRect(x - 1, y - 1, 22, 20);
    if (s.kind === 'frost_hydra') {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(x, y, 20, 18);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(x + 3, y + 2 + pulse, 14, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(s.facing === 1 ? x + 13 : x + 4, y + 4, 2, 2);
    } else {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x, y + 6, 20, 12);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 2, y + 2, 16, 6);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(x + 6, y + 4, 8, 2);
    }
  }
  ctx.restore();
}

export function drawEventBosses(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const bosses = state.eventBosses;
  if (!bosses || bosses.length === 0) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const b of bosses) {
    if (b.hp <= 0) continue;
    const spec = EVENT_BOSS_SPECS[b.kind];
    const r = Math.round(b.radius);
    const x = Math.round(b.x - r);
    const y = Math.round(b.y - r);
    const flash = b.invulnTimer > 0 && Math.floor(nowMs / 40) % 2 === 0;

    // Phase 2 aura
    if (b.phase === 2) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.fillRect(x - 6, y - 6, r * 2 + 12, r * 2 + 12);
    }

    // Crisp 16-bit Boss body with 1px dark outline
    ctx.fillStyle = '#141016';
    ctx.fillRect(x - 2, y - 2, r * 2 + 4, r * 2 + 4);
    ctx.fillStyle = flash ? '#ffffff' : spec.projectileColor;
    ctx.fillRect(x, y, r * 2, r * 2);
    ctx.fillStyle = '#141016';
    ctx.fillRect(x + Math.round(r * 0.45), y + Math.round(r * 0.55), 6, 6);
    ctx.fillRect(x + Math.round(r * 1.25), y + Math.round(r * 0.55), 6, 6);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x + Math.round(r * 0.5), y + Math.round(r * 0.6), 3, 3);
    ctx.fillRect(x + Math.round(r * 1.3), y + Math.round(r * 0.6), 3, 3);

    // Overhead HP bar & name
    const barW = Math.max(64, r * 2);
    const ratio = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.fillRect(x, y - 14, barW, 8);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x + 1, y - 13, Math.round((barW - 2) * ratio), 6);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(b.name, x, y - 18);
  }
  ctx.restore();
}

export function drawPlayerV232Overlays(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  nowMs: number,
): void {
  if (player.dead) return;

  // 1) Visible layered equipment (cape, boots, shield) + 6-node flowing cape
  drawAnimatedPlayerCape(ctx, player);
  drawPlayerEquipmentLayers(ctx, player, player.x, player.y);

  // 2) Active dye tint overlay
  const tint = getPlayerDyeTint(player);
  if (tint) {
    ctx.save();
    ctx.fillStyle = tint;
    ctx.fillRect(
      Math.round(player.x),
      Math.round(player.y),
      player.width,
      player.height,
    );
    ctx.restore();
  }

  // 3) Orbiting Light Pet (Shadow Orb / Wisp in a Bottle)
  const lightPet = getLightPetEmission(player);
  if (lightPet.active) {
    const ox = Math.round(
      player.x + player.width / 2 - player.facing * 20 + Math.cos(nowMs * 0.004) * 5,
    );
    const oy = Math.round(player.y - 12 + Math.sin(nowMs * 0.006) * 4);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(ox - 6, oy - 6, 16, 16);
    ctx.fillStyle = '#141016';
    ctx.fillRect(ox - 1, oy - 1, 8, 8);
    ctx.fillStyle = lightPet.color;
    ctx.fillRect(ox, oy, 6, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + 1, oy + 1, 2, 2);
    ctx.restore();
  }
}

export function drawWorldGoreAndEntities(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  drawWorldCritters(ctx, state, nowMs);
  drawSummonerSentries(ctx, state, nowMs);
  drawEventBosses(ctx, state, nowMs);
  drawGorePieces(ctx, state.gorePieces);
  drawNpcEmoteBubbles(ctx, state, nowMs);
}

/** Renders golden achievement unlock toast banners in screen-space HUD. */
export function drawAchievementToastsOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewWidth: number,
): void {
  const toasts = state.achievementToasts;
  if (!toasts || toasts.length === 0) return;

  ctx.save();
  const visible = toasts.slice(0, 3);
  for (let i = 0; i < visible.length; i += 1) {
    const t = visible[i];
    const w = 290;
    const h = 48;
    const x = Math.round((viewWidth - w) / 2);
    const y = 66 + i * 56;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`🏆 成就解锁：${t.title}`, x + 12, y + 20);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px sans-serif';
    ctx.fillText(t.description.slice(0, 28), x + 12, y + 37);
  }
  ctx.restore();
}
