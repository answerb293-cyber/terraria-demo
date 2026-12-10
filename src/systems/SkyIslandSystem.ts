import { SPACE_LAYER_MAX_Y, TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  GameState,
  PlayerState,
  SkyIslandData,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';
import { addItem } from './InventorySystem';

/** Anything whose centre sits at or above this tile row counts as sky layer. */
export const SKY_ALTITUDE_MAX_TY = SPACE_LAYER_MAX_Y;

const SHRINE_CLICK_RADIUS = 60;
const SHRINE_PLAYER_RADIUS = 140;
const SHRINE_LABEL_RADIUS = 130;

function playerCenter(player: PlayerState): { x: number; y: number } {
  return {
    x: player.x + player.width / 2,
    y: player.y + player.height / 2,
  };
}

function emitParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onSpawnParticle) {
    callbacks.onSpawnParticle(x, y, color, count);
    return;
  }
  for (let index = 0; index < count; index += 1) {
    const life = 0.5 + Math.random() * 0.7;
    state.particles.push({
      x: x + (Math.random() * 22 - 11),
      y: y + (Math.random() * 16 - 8),
      vx: (Math.random() * 2 - 1) * 85,
      vy: -35 - Math.random() * 135,
      color,
      size: Math.random() > 0.45 ? 3 : 2,
      life,
      maxLife: life,
      gravity: 185,
    });
  }
  if (state.particles.length > 640) {
    state.particles.splice(0, state.particles.length - 640);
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
    vy: -26,
    text,
    color,
    life: 1.7,
    maxLife: 1.7,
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

/** True while the player's body centre is inside the high sky layer. */
export function isInSkyLayer(player: PlayerState): boolean {
  return (
    (player.y + player.height / 2) / TILE_SIZE <= SKY_ALTITUDE_MAX_TY
  );
}

/**
 * Finds the first sky shrine whose centre is close to the clicked world point
 * and still within interaction range of the player.
 */
export function findNearbySkyShrine(
  state: GameState,
  worldX: number,
  worldY: number,
): SkyIslandData | null {
  const islands = state.world.skyIslands ?? [];
  const player = playerCenter(state.player);

  for (const island of islands) {
    const shrineX = island.shrineTx * TILE_SIZE + 8;
    const shrineY = island.shrineTy * TILE_SIZE + 8;
    const clickDistance = Math.hypot(worldX - shrineX, worldY - shrineY);
    if (clickDistance > SHRINE_CLICK_RADIUS) {
      continue;
    }
    const playerDistance = Math.hypot(player.x - shrineX, player.y - shrineY);
    if (playerDistance > SHRINE_PLAYER_RADIUS) {
      continue;
    }
    return island;
  }

  return null;
}

/**
 * Opens a sky shrine once, granting its unique loot, potion supplies and coins.
 * Returns true whenever a shrine was clicked, including an already-opened one.
 */
export function openSkyShrine(
  state: GameState,
  worldX: number,
  worldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const island = findNearbySkyShrine(state, worldX, worldY);
  if (!island) {
    return false;
  }

  if (island.shrineOpened) {
    announce(state, '这座天空神龛已经被开启过了', callbacks);
    return true;
  }

  island.shrineOpened = true;

  const player = state.player;
  for (const itemId of island.loot) {
    const count =
      itemId === 'cloud_block' || itemId === 'sunplate_block' ? 20 : 1;
    addItem(player, itemId, count);
  }
  addItem(player, 'ironskin_potion', 2);
  addItem(player, 'regen_potion', 2);
  player.coins = (player.coins ?? 0) + 150;

  const shrineX = island.shrineTx * TILE_SIZE + 8;
  const shrineY = island.shrineTy * TILE_SIZE + 8;
  emitParticles(state, shrineX, shrineY - 8, '#facc15', 20, callbacks);
  emitParticles(state, shrineX, shrineY - 8, '#f472b6', 12, callbacks);
  emitFloatingText(state, shrineX, shrineY - 28, '开启天空神龛！', '#fde047', callbacks);
  announce(
    state,
    '已开启空岛天空神龛：获得星怒、幸运马蹄铁、药水与 150 金币！',
    callbacks,
  );

  return true;
}

function drawPedestal(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  opened: boolean,
): void {
  ctx.save();

  // Soft ground shadow beneath the floating plinth.
  ctx.fillStyle = 'rgba(8, 15, 32, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, baseY + 5, 18, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wide base slab.
  ctx.fillStyle = opened ? '#334155' : '#1e3a8a';
  ctx.beginPath();
  ctx.ellipse(x, baseY, 16, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = opened ? '#a16207' : '#facc15';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Tapered sunplate column.
  ctx.fillStyle = opened ? '#475569' : '#2563eb';
  ctx.beginPath();
  ctx.moveTo(x - 9, baseY - 1);
  ctx.lineTo(x - 6, baseY - 12);
  ctx.lineTo(x + 6, baseY - 12);
  ctx.lineTo(x + 9, baseY - 1);
  ctx.closePath();
  ctx.fill();

  // Golden-blue trim bands.
  ctx.fillStyle = opened ? '#b45309' : '#38bdf8';
  ctx.fillRect(x - 7, baseY - 8, 14, 2);
  ctx.fillStyle = opened ? '#854d0e' : '#facc15';
  ctx.fillRect(x - 6, baseY - 4, 12, 1);

  // Top plate.
  ctx.fillStyle = opened ? '#64748b' : '#60a5fa';
  ctx.beginPath();
  ctx.ellipse(x, baseY - 12, 8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = opened ? '#ca8a04' : '#fde047';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

function drawStarPrism(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  now: number,
): void {
  const bob = Math.sin(now * 0.004) * 3.5;
  const spin = now * 0.0016;

  ctx.save();
  ctx.translate(x, y + bob);

  // Vertical radiant light ray.
  for (let layer = 0; layer < 4; layer += 1) {
    ctx.globalAlpha = 0.12 - layer * 0.024;
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-3 - layer, -66 + layer * 4, 6 + layer * 2, 54);
  }
  ctx.globalAlpha = 1;

  // Orbiting sparkles.
  for (let index = 0; index < 4; index += 1) {
    const angle = spin * 2 + (index * Math.PI) / 2;
    const sparkleX = Math.cos(angle) * 15;
    const sparkleY = Math.sin(angle) * 7 - 4;
    ctx.fillStyle = index % 2 === 0 ? '#facc15' : '#f472b6';
    ctx.beginPath();
    ctx.moveTo(sparkleX, sparkleY - 3);
    ctx.lineTo(sparkleX + 1.6, sparkleY);
    ctx.lineTo(sparkleX, sparkleY + 3);
    ctx.lineTo(sparkleX - 1.6, sparkleY);
    ctx.closePath();
    ctx.fill();
  }

  // Golden-pink four-point crystal.
  ctx.save();
  ctx.rotate(spin);
  ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
  ctx.beginPath();
  ctx.arc(0, -4, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(5, -8);
  ctx.lineTo(15, -4);
  ctx.lineTo(5, 0);
  ctx.lineTo(0, 10);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-15, -4);
  ctx.lineTo(-5, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(3, -4);
  ctx.lineTo(0, 3);
  ctx.lineTo(-3, -4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawShrineLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): void {
  const width = 132;
  const height = 20;
  const left = x - width / 2;
  const top = y - height / 2;
  const radius = 9;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.lineTo(left + width - radius, top);
  ctx.arcTo(left + width, top, left + width, top + radius, radius);
  ctx.lineTo(left + width, top + height - radius);
  ctx.arcTo(left + width, top + height, left + width - radius, top + height, radius);
  ctx.lineTo(left + radius, top + height);
  ctx.arcTo(left, top + height, left, top + height - radius, radius);
  ctx.lineTo(left, top + radius);
  ctx.arcTo(left, top, left + radius, top, radius);
  ctx.closePath();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fill();
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('天空神龛 [右键开启]', x, y + 0.5);
  ctx.restore();
}

/**
 * Renders every sky shrine, culled against the active camera. Unopened shrines
 * bob a radiant star prism with a light ray; opened ones become dim relics.
 */
export function drawSkyIslandsShrines(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const islands = state.world.skyIslands ?? [];
  if (islands.length === 0) {
    return;
  }

  const camera = state.camera;
  const player = playerCenter(state.player);

  for (const island of islands) {
    const shrineX = island.shrineTx * TILE_SIZE + 8;
    const baseY = (island.shrineTy + 1) * TILE_SIZE;
    if (
      shrineX + 80 < camera.x ||
      shrineX - 80 > camera.x + camera.width ||
      baseY + 70 < camera.y ||
      baseY - 110 > camera.y + camera.height
    ) {
      continue;
    }

    drawPedestal(ctx, shrineX, baseY, island.shrineOpened);

    const playerDistance = Math.hypot(player.x - shrineX, player.y - baseY);
    if (!island.shrineOpened) {
      drawStarPrism(ctx, shrineX, baseY - 26, now);
      if (playerDistance <= SHRINE_LABEL_RADIUS) {
        ctx.save();
        ctx.globalAlpha = 0.92;
        drawShrineLabel(ctx, shrineX, baseY - 62);
        ctx.restore();
      }
    } else {
      // Serene, dimmed afterglow for a shrine that has already been looted.
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.4)';
      ctx.beginPath();
      ctx.ellipse(shrineX, baseY - 16, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(shrineX, baseY - 18, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawHarpyWing(
  ctx: CanvasRenderingContext2D,
  side: 1 | -1,
  flap: number,
  flash: boolean,
): void {
  ctx.save();
  ctx.scale(side, 1);
  ctx.translate(3, -3);
  ctx.rotate(-0.32 + flap * 0.16);

  for (let feather = 0; feather < 4; feather += 1) {
    ctx.save();
    ctx.rotate(-0.12 + feather * 0.16 + flap * 0.1);
    ctx.fillStyle = flash
      ? '#ffffff'
      : feather % 2 === 0
        ? '#38bdf8'
        : '#6366f1';
    ctx.strokeStyle = flash ? '#e0f2fe' : '#1e1b4b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      7 + feather * 2,
      -5 - feather * 2,
      18 + feather * 4,
      -3 - feather * 2,
      25 + feather * 3,
      5 + feather * 2,
    );
    ctx.bezierCurveTo(
      18 + feather * 3,
      7 + feather * 2,
      8 + feather * 2,
      6 + feather,
      0,
      0,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = flash ? '#ffffff' : 'rgba(224, 242, 254, 0.75)';
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.quadraticCurveTo(
      10 + feather * 2,
      0,
      22 + feather * 3,
      5 + feather * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the winged high-sky Harpy. Returns false for every other enemy kind so
 * the renderer can fall back to its standard sprite path.
 */
export function drawHarpyEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): boolean {
  if (enemy.kind !== 'harpy') {
    return false;
  }

  const width = Math.max(18, enemy.width);
  const height = Math.max(16, enemy.height);
  const cx = Math.round(enemy.x + width / 2);
  const cy = Math.round(enemy.y + height / 2);
  const bob = Math.sin(now * 0.006 + enemy.id * 1.3) * 2.2;
  const flap = Math.sin(now * 0.016 + enemy.id);
  const hitFlash =
    (enemy as EnemyEntity & { hitFlash?: number }).hitFlash ?? 0;
  const flash =
    hitFlash > 0 ||
    (enemy.invulnTimer > 0 && Math.floor(enemy.invulnTimer * 28) % 2 === 0);
  const dir = enemy.facing;

  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(dir, 1);

  // Fanned azure / indigo feather wings.
  drawHarpyWing(ctx, -1, flap, flash);
  drawHarpyWing(ctx, 1, flap, flash);

  // Feathered torso.
  ctx.fillStyle = flash ? '#ffffff' : '#4338ca';
  ctx.strokeStyle = flash ? '#e0f2fe' : '#1e1b4b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 5, 8.5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = flash ? '#f8fafc' : '#a5b4fc';
  for (let row = 0; row < 3; row += 1) {
    for (let col = -1; col <= 1; col += 1) {
      ctx.beginPath();
      ctx.ellipse(col * 4, 2 + row * 4, 3.2, 2.1, 0, 0, Math.PI);
      ctx.fill();
    }
  }

  // Head and swept crest feathers.
  ctx.fillStyle = flash ? '#ffffff' : '#6366f1';
  ctx.beginPath();
  ctx.arc(0, -8, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = flash ? '#ffffff' : '#38bdf8';
  ctx.lineWidth = 2;
  for (let crest = 0; crest < 3; crest += 1) {
    ctx.beginPath();
    ctx.moveTo(-3 + crest * 2.4, -12);
    ctx.lineTo(-7 + crest * 2.4 + flap, -19 - crest * 2);
    ctx.stroke();
  }

  // Fierce glowing yellow eyes.
  ctx.fillStyle = flash ? '#ffffff' : '#fef08a';
  ctx.beginPath();
  ctx.ellipse(-2.2, -9.4, 2.2, 2.6, -0.2, 0, Math.PI * 2);
  ctx.ellipse(2.2, -9.4, 2.2, 2.6, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = flash ? '#64748b' : '#facc15';
  ctx.beginPath();
  ctx.arc(-2.2, -9.2, 1.2, 0, Math.PI * 2);
  ctx.arc(2.2, -9.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(-1.9, -9.1, 0.6, 0, Math.PI * 2);
  ctx.arc(2.5, -9.1, 0.6, 0, Math.PI * 2);
  ctx.fill();

  // Golden hooked beak.
  ctx.fillStyle = flash ? '#ffffff' : '#f59e0b';
  ctx.strokeStyle = flash ? '#e0f2fe' : '#92400e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-1.5, -6.4);
  ctx.lineTo(4.8, -5.2);
  ctx.lineTo(-0.6, -3.4);
  ctx.lineTo(1.8, -5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dangling golden talons.
  ctx.strokeStyle = flash ? '#ffffff' : '#f59e0b';
  ctx.lineWidth = 2;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(side * 2.2, 15);
    ctx.lineTo(side * 3.4, 21);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 3.4, 21);
    ctx.lineTo(side * 5.2, 22.5);
    ctx.moveTo(side * 3.4, 21);
    ctx.lineTo(side * 1.8, 22.8);
    ctx.stroke();
  }

  if (flash) {
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 3, 11, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
  return true;
}
