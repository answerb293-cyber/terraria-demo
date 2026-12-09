import { TILE_SIZE } from '../constants';
import type {
  GameState,
  ItemId,
  PylonBiome,
  PylonNode,
  WorldData,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';

export const PYLON_BIOMES: readonly PylonBiome[] = [
  'forest',
  'snow',
  'desert',
  'jungle',
];

export const PYLON_META: Record<
  PylonBiome,
  {
    name: string;
    biomeLabel: string;
    color: string;
    accent: string;
    glow: string;
    itemId: ItemId;
  }
> = {
  forest: {
    name: '森林晶塔',
    biomeLabel: '森林营地',
    color: '#22c55e',
    accent: '#bbf7d0',
    glow: 'rgba(34,197,94,0.45)',
    itemId: 'forest_pylon',
  },
  snow: {
    name: '雪原晶塔',
    biomeLabel: '极地雪原',
    color: '#38bdf8',
    accent: '#e0f2fe',
    glow: 'rgba(56,189,248,0.45)',
    itemId: 'snow_pylon',
  },
  desert: {
    name: '沙漠晶塔',
    biomeLabel: '炽热沙漠',
    color: '#f59e0b',
    accent: '#fef08a',
    glow: 'rgba(245,158,11,0.45)',
    itemId: 'desert_pylon',
  },
  jungle: {
    name: '丛林晶塔',
    biomeLabel: '远古丛林',
    color: '#84cc16',
    accent: '#dcfce7',
    glow: 'rgba(132,204,22,0.45)',
    itemId: 'jungle_pylon',
  },
};

const DEFAULT_SURFACE_TY = 60;
const INITIAL_MIN_TX = 8;
const INITIAL_EDGE_MARGIN = 9;
const PLACE_MIN_TILE = 4;
const PLACE_EDGE_MARGIN = 5;
const NEARBY_TILE_RANGE = 96;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function biomeMidpointOrDefault(
  startX: number | undefined,
  endX: number | undefined,
  fallback: number,
): number {
  if (startX != null && endX != null) {
    return Math.floor((startX + endX) / 2);
  }
  return fallback;
}

/**
 * Builds the four deterministic surface pylons for a fresh or legacy world.
 * Tile X coordinates are clamped so a pylon can never land in the world edge.
 */
export function createInitialPylons(
  world: WorldData,
  spawnX: number,
): PylonNode[] {
  const maxTx = Math.max(INITIAL_MIN_TX, world.width - INITIAL_EDGE_MARGIN);
  const rawTx: Record<PylonBiome, number> = {
    forest: Math.floor(spawnX / TILE_SIZE) + 5,
    snow: biomeMidpointOrDefault(
      world.snowStartX,
      world.snowEndX,
      Math.floor(world.width * 0.14),
    ),
    desert: biomeMidpointOrDefault(
      world.desertStartX,
      world.desertEndX,
      Math.floor(world.width * 0.62),
    ),
    jungle: biomeMidpointOrDefault(
      world.jungleStartX,
      world.jungleEndX,
      Math.floor(world.width * 0.84),
    ),
  };

  return PYLON_BIOMES.map((biome) => {
    const tx = clamp(rawTx[biome], INITIAL_MIN_TX, maxTx);
    const surfaceY = world.surfaceHeights[tx] ?? DEFAULT_SURFACE_TY;
    const ty = Math.max(4, surfaceY - 1);
    return {
      biome,
      tx,
      ty,
      name: PYLON_META[biome].name,
    };
  });
}

function ensurePylons(state: GameState): PylonNode[] {
  if (state.pylons && state.pylons.length > 0) {
    return state.pylons;
  }
  const seeded = createInitialPylons(state.world, state.player.spawnX);
  state.pylons = seeded;
  return seeded;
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
    const life = 0.45 + Math.random() * 0.55;
    state.particles.push({
      x: x + (Math.random() * 18 - 9),
      y: y + (Math.random() * 14 - 7),
      vx: (Math.random() * 2 - 1) * 95,
      vy: -40 - Math.random() * 120,
      color,
      size: Math.random() > 0.5 ? 3 : 2,
      life,
      maxLife: life,
      gravity: 230,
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
    vy: -24,
    text,
    color,
    life: 1.6,
    maxLife: 1.6,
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

/** Deploys or relocates a single biome pylon at the given world position. */
export function placeOrRelocatePylon(
  state: GameState,
  biome: PylonBiome,
  worldX: number,
  worldY: number,
  callbacks?: CombatCallbacks,
): PylonNode {
  const pylons = ensurePylons(state);
  const meta = PYLON_META[biome];
  const tx = clamp(
    Math.floor(worldX / TILE_SIZE),
    PLACE_MIN_TILE,
    Math.max(PLACE_MIN_TILE, state.world.width - PLACE_EDGE_MARGIN),
  );
  const ty = clamp(
    Math.floor(worldY / TILE_SIZE),
    PLACE_MIN_TILE,
    Math.max(PLACE_MIN_TILE, state.world.height - PLACE_EDGE_MARGIN),
  );

  const existing = pylons.find((pylon) => pylon.biome === biome);
  let node: PylonNode;
  if (existing) {
    existing.tx = tx;
    existing.ty = ty;
    existing.name = meta.name;
    node = existing;
  } else {
    node = { biome, tx, ty, name: meta.name };
    pylons.push(node);
  }

  emitParticles(state, worldX, worldY, meta.color, 26, callbacks);
  emitParticles(state, worldX, worldY, meta.accent, 10, callbacks);
  emitFloatingText(
    state,
    worldX,
    worldY - 20,
    `${meta.name} 已部署！`,
    meta.accent,
    callbacks,
  );
  announce(
    state,
    `已将 ${meta.name} 部署至 (${tx}, ${ty})，按 P 随时传送！`,
    callbacks,
  );

  return node;
}

/** Returns a player-facing lock reason while teleporting is unsafe. */
export function isPylonTeleportBlocked(state: GameState): string | null {
  if (state.player.dead) {
    return '阵亡状态下无法使用晶塔传送';
  }

  const bossActive =
    state.boss.active ||
    Boolean(state.wormBoss?.active) ||
    Boolean(state.wallBoss?.active) ||
    Boolean(state.kingSlime?.active) ||
    Boolean(state.skeletron?.active) ||
    Boolean(state.twinsBoss?.active) ||
    Boolean(state.destroyerBoss?.active) ||
    Boolean(state.skeletronPrime?.active) ||
    Boolean(state.queenBee?.active) ||
    Boolean(state.plantera?.active) ||
    Boolean(state.moonLord?.active);
  if (bossActive) {
    return 'Boss 战进行中，晶塔传送已暂时锁定！';
  }

  if (state.invasion?.active) {
    return '入侵事件进行中，晶塔传送已暂时锁定！';
  }

  return null;
}

/** Teleports the player to a biome pylon, closing the network panel. */
export function teleportToPylon(
  state: GameState,
  biome: PylonBiome,
  callbacks?: CombatCallbacks,
): { ok: boolean; message: string } {
  const blocked = isPylonTeleportBlocked(state);
  if (blocked) {
    callbacks?.onStatusMessage?.(blocked);
    return { ok: false, message: blocked };
  }

  const pylons =
    state.pylons ?? createInitialPylons(state.world, state.player.spawnX);
  state.pylons = pylons;
  const pylon = pylons.find((node) => node.biome === biome);
  if (!pylon) {
    return { ok: false, message: '未找到目标晶塔' };
  }

  const meta = PYLON_META[biome];
  const player = state.player;
  const departureX = player.x + player.width / 2;
  const departureY = player.y + player.height / 2;
  emitParticles(state, departureX, departureY, meta.color, 20, callbacks);
  emitParticles(state, departureX, departureY, meta.accent, 8, callbacks);

  player.x = pylon.tx * TILE_SIZE + (TILE_SIZE - player.width) / 2;
  player.y = (pylon.ty + 1) * TILE_SIZE - player.height;
  player.vx = 0;
  player.vy = 0;
  player.onGround = false;
  player.miningTarget = null;

  if (state.grapple?.active) {
    state.grapple = null;
  }
  state.pylonOpen = false;

  const arrivalX = pylon.tx * TILE_SIZE + TILE_SIZE / 2;
  const arrivalY = pylon.ty * TILE_SIZE + TILE_SIZE / 2;
  emitParticles(state, arrivalX, arrivalY, meta.color, 22, callbacks);
  emitParticles(state, arrivalX, arrivalY, meta.accent, 8, callbacks);
  emitFloatingText(
    state,
    arrivalX,
    arrivalY - 16,
    `传送至 ${meta.biomeLabel}!`,
    meta.accent,
    callbacks,
  );

  const message = `已通过 ${meta.name} 瞬间传送至 ${meta.biomeLabel}！`;
  announce(state, message, callbacks);
  return { ok: true, message };
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawMote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Renders every pylon in world space. Call inside the camera translation. */
export function drawPylons(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const pylons = state.pylons;
  if (!pylons || pylons.length === 0) {
    return;
  }

  const { camera, player } = state;
  const playerCenterX = player.x + player.width / 2;
  const playerCenterY = player.y + player.height / 2;

  ctx.save();
  for (const pylon of pylons) {
    const meta = PYLON_META[pylon.biome];
    const px = pylon.tx * TILE_SIZE + 8;
    const baseY = (pylon.ty + 1) * TILE_SIZE;

    if (
      px + 32 < camera.x - NEARBY_TILE_RANGE ||
      px - 32 > camera.x + camera.width + NEARBY_TILE_RANGE ||
      baseY + 32 < camera.y - NEARBY_TILE_RANGE ||
      baseY - 110 > camera.y + camera.height + NEARBY_TILE_RANGE
    ) {
      continue;
    }

    const bob = Math.sin(now * 0.0035 + pylon.tx) * 3.5;
    const crystalX = px;
    const crystalY = baseY - 32 + bob;

    // Soft vertical energy column rising behind the crystal.
    const column = ctx.createLinearGradient(0, baseY - 82, 0, baseY - 8);
    column.addColorStop(0, 'rgba(255,255,255,0)');
    column.addColorStop(0.48, meta.glow);
    column.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = column;
    ctx.fillRect(px - 7, baseY - 82, 14, 74);

    // Ornate stone pedestal with gold trim.
    ctx.fillStyle = '#334155';
    ctx.fillRect(px - 12, baseY - 12, 24, 12);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px - 10, baseY - 12, 20, 3);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(px - 12, baseY - 13, 24, 2);
    ctx.fillRect(px - 12, baseY - 2, 24, 2);
    ctx.fillStyle = 'rgba(251,191,36,0.55)';
    ctx.fillRect(px - 2, baseY - 10, 4, 8);

    // Radial halo behind the crystal.
    const halo = ctx.createRadialGradient(
      crystalX,
      crystalY,
      1,
      crystalX,
      crystalY,
      27,
    );
    halo.addColorStop(0, meta.glow);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(crystalX, crystalY, 27, 0, Math.PI * 2);
    ctx.fill();

    // Faceted diamond crystal, 14 x 22 px.
    ctx.beginPath();
    ctx.moveTo(crystalX, crystalY - 11);
    ctx.lineTo(crystalX + 7, crystalY);
    ctx.lineTo(crystalX, crystalY + 11);
    ctx.lineTo(crystalX - 7, crystalY);
    ctx.closePath();
    ctx.fillStyle = meta.color;
    ctx.fill();
    ctx.strokeStyle = meta.accent;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Bright inner facet catching the light.
    ctx.beginPath();
    ctx.moveTo(crystalX, crystalY - 6);
    ctx.lineTo(crystalX + 3.4, crystalY + 0.5);
    ctx.lineTo(crystalX, crystalY + 6);
    ctx.lineTo(crystalX - 1.2, crystalY + 0.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(crystalX + 1.4, crystalY - 2);
    ctx.lineTo(crystalX + 3.4, crystalY + 0.5);
    ctx.lineTo(crystalX + 1.4, crystalY + 3.5);
    ctx.lineTo(crystalX + 0.4, crystalY + 0.5);
    ctx.closePath();
    ctx.fillStyle = meta.accent;
    ctx.fill();

    // Two orbiting crystal motes.
    const orbit = now * 0.0026 + pylon.tx * 0.7;
    for (let index = 0; index < 2; index += 1) {
      const angle = orbit + index * Math.PI;
      const moteX = crystalX + Math.cos(angle) * 17;
      const moteY = crystalY + Math.sin(angle) * 10;
      drawMote(ctx, moteX, moteY, index === 0 ? 2.4 : 1.8, meta.accent);
    }

    // Nearby nameplate pill.
    const distance = Math.hypot(
      crystalX - playerCenterX,
      crystalY - playerCenterY,
    );
    if (distance <= NEARBY_TILE_RANGE) {
      const label = `${pylon.name} [P 传送]`;
      ctx.font = '600 10px "Segoe UI", "Microsoft YaHei", sans-serif';
      const textWidth = ctx.measureText(label).width;
      const pillWidth = textWidth + 16;
      const pillHeight = 16;
      const pillX = crystalX - pillWidth / 2;
      const pillY = crystalY - 31;

      ctx.fillStyle = 'rgba(7,12,24,0.86)';
      roundedRect(ctx, pillX, pillY, pillWidth, pillHeight, 7);
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = meta.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, crystalX, pillY + pillHeight / 2 + 0.5);
    }
  }
  ctx.restore();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pylonDistanceTiles(state: GameState, pylon: PylonNode): number {
  const pylonX = pylon.tx * TILE_SIZE + TILE_SIZE / 2;
  const pylonY = (pylon.ty + 1) * TILE_SIZE;
  const playerX = state.player.x + state.player.width / 2;
  const playerY = state.player.y + state.player.height / 2;
  return Math.hypot(
    (pylonX - playerX) / TILE_SIZE,
    (pylonY - playerY) / TILE_SIZE,
  );
}

const PYLON_NETWORK_STYLE = `<style>
.tr-pylon-net{
  display:flex;
  flex-direction:column;
  gap:10px;
  font-family:"Segoe UI","Microsoft YaHei",sans-serif;
}
.tr-pylon-banner{
  display:flex;
  flex-direction:column;
  gap:2px;
  padding:8px 11px;
  border-radius:8px;
  border:1px solid rgba(148,163,184,0.28);
  background:rgba(15,23,42,0.72);
}
.tr-pylon-banner.is-safe{
  border-color:rgba(52,211,153,0.48);
  background:linear-gradient(90deg,rgba(6,78,59,0.55),rgba(15,23,42,0.78));
  box-shadow:inset 0 0 18px rgba(16,185,129,0.12);
}
.tr-pylon-banner.is-blocked{
  border-color:rgba(248,113,113,0.68);
  background:linear-gradient(90deg,rgba(69,10,10,0.78),rgba(15,23,42,0.82));
  box-shadow:inset 0 0 18px rgba(239,68,68,0.18);
}
.tr-pylon-banner-title{
  font-size:12px;
  font-weight:700;
  letter-spacing:0.2px;
  color:#f8fafc;
}
.tr-pylon-banner.is-safe .tr-pylon-banner-title{
  color:#6ee7b7;
}
.tr-pylon-banner.is-blocked .tr-pylon-banner-title{
  color:#fecaca;
}
.tr-pylon-banner-sub{
  font-size:11px;
  line-height:1.4;
  color:#cbd5e1;
}
.tr-pylon-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:8px;
}
.tr-pylon-card{
  position:relative;
  display:flex;
  flex-direction:column;
  gap:7px;
  padding:10px 10px 10px 12px;
  border-radius:9px;
  border:1px solid rgba(148,163,184,0.22);
  border-left:3px solid var(--pylon-color,#64748b);
  background:linear-gradient(145deg,rgba(15,23,42,0.9),rgba(2,6,23,0.82));
  box-shadow:inset 0 0 16px rgba(0,0,0,0.28);
  overflow:hidden;
}
.tr-pylon-card::after{
  content:"";
  position:absolute;
  right:-18px;
  top:-22px;
  width:68px;
  height:68px;
  border-radius:50%;
  background:radial-gradient(circle,var(--pylon-glow,rgba(100,116,139,0.3)),transparent 68%);
  pointer-events:none;
}
.tr-pylon-card-head{
  display:flex;
  align-items:center;
  gap:8px;
  min-width:0;
}
.tr-pylon-emblem{
  flex-shrink:0;
  width:26px;
  height:26px;
  background:radial-gradient(circle at 34% 28%,#fff 0%,var(--pylon-accent,#e2e8f0) 26%,var(--pylon-color,#64748b) 100%);
  box-shadow:0 0 12px var(--pylon-glow,rgba(100,116,139,0.35));
  clip-path:polygon(50% 0%,100% 50%,50% 100%,0% 50%);
}
.tr-pylon-card-title{
  display:flex;
  flex-direction:column;
  gap:1px;
  min-width:0;
}
.tr-pylon-name{
  font-size:12px;
  font-weight:700;
  color:#f8fafc;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.tr-pylon-biome{
  font-size:10px;
  font-weight:600;
  color:var(--pylon-accent,#cbd5e1);
}
.tr-pylon-meta{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  font-size:10px;
  color:#94a3b8;
}
.tr-pylon-distance{
  color:#e2e8f0;
  font-weight:600;
}
.tr-pylon-btn{
  align-self:flex-end;
  min-width:64px;
  padding:5px 12px;
  border-radius:6px;
  border:1px solid var(--pylon-color,#64748b);
  background:linear-gradient(180deg,rgba(15,23,42,0.4),rgba(2,6,23,0.5));
  color:var(--pylon-accent,#e2e8f0);
  font-family:inherit;
  font-size:11px;
  font-weight:700;
  letter-spacing:0.4px;
  cursor:pointer;
  transition:background 0.15s ease,box-shadow 0.15s ease,transform 0.1s ease;
}
.tr-pylon-btn:hover:not(:disabled){
  background:var(--pylon-color,#334155);
  color:#04121f;
  box-shadow:0 0 12px var(--pylon-glow,rgba(100,116,139,0.35));
}
.tr-pylon-btn:active:not(:disabled){
  transform:translateY(1px);
}
.tr-pylon-btn:disabled{
  opacity:0.42;
  cursor:not-allowed;
  filter:grayscale(0.55);
  box-shadow:none;
}
@media (max-width:560px){
  .tr-pylon-grid{
    grid-template-columns:1fr;
  }
}
</style>`;

/** Returns the dark-fantasy Pylon Teleport Network panel body markup. */
export function renderPylonNetworkHtml(state: GameState): string {
  const blocked = isPylonTeleportBlocked(state);
  const fallbackPylons = createInitialPylons(
    state.world,
    state.player.spawnX,
  );
  const pylons =
    state.pylons && state.pylons.length > 0 ? state.pylons : fallbackPylons;
  const bannerTitle = blocked
    ? '⚠ 晶塔网络已锁定'
    : '晶塔网络在线 · 点击任意群落立即瞬间传送';
  const bannerSub = blocked
    ? blocked
    : '4 座群落晶塔全部在线，随时可进行跨群落瞬间传送';

  const cards = PYLON_BIOMES.map((biome) => {
    const meta = PYLON_META[biome];
    const pylon =
      pylons.find((node) => node.biome === biome) ??
      fallbackPylons.find((node) => node.biome === biome);
    const tx = pylon?.tx ?? 0;
    const ty = pylon?.ty ?? 0;
    const distance = pylon ? pylonDistanceTiles(state, pylon) : Infinity;
    const distanceLabel =
      distance < 15 ? '就在身旁' : `距离 ${Math.round(distance)} 格`;

    return `<article class="tr-pylon-card" data-pylon-biome="${biome}" style="--pylon-color:${meta.color};--pylon-accent:${meta.accent};--pylon-glow:${meta.glow};">
  <div class="tr-pylon-card-head">
    <span class="tr-pylon-emblem" aria-hidden="true"></span>
    <div class="tr-pylon-card-title">
      <span class="tr-pylon-name">${escapeHtml(meta.name)}</span>
      <span class="tr-pylon-biome">${escapeHtml(meta.biomeLabel)}</span>
    </div>
  </div>
  <div class="tr-pylon-meta">
    <span>坐标 (${tx}, ${ty})</span>
    <span class="tr-pylon-distance">${distanceLabel}</span>
  </div>
  <button type="button" class="tr-pylon-btn" data-pylon-tp="${biome}" ${blocked ? 'disabled' : ''}>传送</button>
</article>`;
  }).join('\n');

  return `${PYLON_NETWORK_STYLE}
<section class="tr-pylon-net" aria-label="晶塔传送网络">
  <header class="tr-pylon-banner ${blocked ? 'is-blocked' : 'is-safe'}">
    <div class="tr-pylon-banner-title">${bannerTitle}</div>
    <div class="tr-pylon-banner-sub">${escapeHtml(bannerSub)}</div>
  </header>
  <div class="tr-pylon-grid">
${cards}
  </div>
</section>`;
}
