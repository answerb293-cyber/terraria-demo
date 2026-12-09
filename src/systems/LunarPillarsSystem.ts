import { TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  ItemId,
  LunarEventState,
  PillarEntity,
  PillarKind,
} from '../types';
import type { BossCallbacks } from './BossSystem';
import { addItem, removeItem } from './InventorySystem';

export const PILLAR_SHIELD_TARGET = 12;
export const PILLAR_CORE_HP = 1200;

interface PillarMeta {
  name: string;
  color: string;
  accent: string;
  glow: string;
  enemyKind: EnemyKind;
  fragmentId: ItemId;
  weaponId: ItemId;
  weaponName: string;
}

export const PILLAR_META: Record<PillarKind, PillarMeta> = {
  solar: {
    name: '日耀柱',
    color: '#f97316',
    accent: '#fde047',
    glow: 'rgba(249,115,22,0.55)',
    enemyKind: 'solar_corite',
    fragmentId: 'solar_fragment',
    weaponId: 'solar_eruption',
    weaponName: '日耀喷发剑',
  },
  vortex: {
    name: '星旋柱',
    color: '#14b8a6',
    accent: '#99f6e4',
    glow: 'rgba(20,184,166,0.55)',
    enemyKind: 'vortex_hornet',
    fragmentId: 'vortex_fragment',
    weaponId: 'vortex_beater',
    weaponName: '星旋机枪',
  },
  nebula: {
    name: '星云柱',
    color: '#e879f9',
    accent: '#f5d0fe',
    glow: 'rgba(232,121,249,0.55)',
    enemyKind: 'nebula_floater',
    fragmentId: 'nebula_fragment',
    weaponId: 'nebula_arcanum',
    weaponName: '星云奥秘',
  },
  stardust: {
    name: '星尘柱',
    color: '#38bdf8',
    accent: '#bae6fd',
    glow: 'rgba(56,189,248,0.55)',
    enemyKind: 'stardust_cell',
    fragmentId: 'stardust_fragment',
    weaponId: 'phantasm',
    weaponName: '幻象弓',
  },
};

type CelestialKind =
  | 'solar_corite'
  | 'vortex_hornet'
  | 'nebula_floater'
  | 'stardust_cell';

interface CelestialStats {
  hp: number;
  damage: number;
  width: number;
  height: number;
}

const CELESTIAL_STATS: Record<PillarKind, CelestialStats> = {
  solar: { hp: 130, damage: 34, width: 22, height: 18 },
  vortex: { hp: 115, damage: 30, width: 24, height: 16 },
  nebula: { hp: 120, damage: 32, width: 22, height: 22 },
  stardust: { hp: 110, damage: 28, width: 18, height: 18 },
};

const CELESTIAL_SPAWN_RADIUS = 520;
const MAX_NEARBY_CELESTIALS = 5;
const PILLAR_AGGRO_RANGE = 760;
const PILLAR_CORE_OFFSET_X = 22;
const PILLAR_CORE_OFFSET_Y = 48;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function isCelestialKind(kind: EnemyKind): kind is CelestialKind {
  return (
    kind === 'solar_corite' ||
    kind === 'vortex_hornet' ||
    kind === 'nebula_floater' ||
    kind === 'stardust_cell'
  );
}

function distanceToPillar(state: GameState, pillar: PillarEntity): number {
  const playerCenterX = state.player.x + state.player.width / 2;
  const playerCenterY = state.player.y + state.player.height / 2;
  const dx = playerCenterX - (pillar.x + PILLAR_CORE_OFFSET_X);
  const dy = playerCenterY - (pillar.y + PILLAR_CORE_OFFSET_Y);
  return Math.hypot(dx, dy);
}

export function createInitialLunarEvent(): LunarEventState {
  return { active: false, pillars: [], clearedCount: 0 };
}

export function startLunarEvent(
  state: GameState,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  if (state.lunarEvent?.active) {
    callbacks?.onStatusMessage?.('天界四柱月亮事件正在进行中！');
    return false;
  }

  if (options?.consumeItem) {
    if (!removeItem(state.player, 'cultist_medallion', 1)) {
      callbacks?.onStatusMessage?.('缺少天界信物，无法召唤四座天界柱！');
      return false;
    }
  }

  const width = state.world.width;
  const spawnTx = Math.floor(state.player.spawnX / TILE_SIZE);
  const minTx = 18;
  const maxTx = width - 18;

  const layout: { kind: PillarKind; tx: number }[] = [
    { kind: 'solar', tx: clamp(spawnTx + 34, minTx, maxTx) },
    { kind: 'stardust', tx: clamp(spawnTx - 44, minTx, maxTx) },
    { kind: 'vortex', tx: clamp(Math.floor(width * 0.6), minTx, maxTx) },
    { kind: 'nebula', tx: clamp(Math.floor(width * 0.78), minTx, maxTx) },
  ];

  const pillars: PillarEntity[] = layout.map(({ kind, tx }) => {
    const meta = PILLAR_META[kind];
    const surface = state.world.surfaceHeights[tx] ?? 60;
    return {
      kind,
      name: meta.name,
      x: tx * TILE_SIZE,
      y: surface * TILE_SIZE - 108,
      hp: PILLAR_CORE_HP,
      maxHp: PILLAR_CORE_HP,
      shieldKills: 0,
      shieldTarget: PILLAR_SHIELD_TARGET,
      shieldBroken: false,
      alive: true,
      invulnTimer: 0,
      spawnTimer: 1.2,
      pulseTimer: 0,
    };
  });

  const clearedCount = state.lunarEvent?.clearedCount ?? 0;
  state.lunarEvent = { active: true, pillars, clearedCount };

  callbacks?.onBossRoar?.();
  callbacks?.onScreenShake?.(0.5, 6);
  callbacks?.onStatusMessage?.(
    '🌌 天界生物正在入侵！四座天界柱（日耀/星尘/星旋/星云）已降临世界！',
  );

  return true;
}

export function getNearestActivePillar(
  state: GameState,
  maxDistPx = 760,
): PillarEntity | null {
  const event = state.lunarEvent;
  if (!event?.active) {
    return null;
  }

  let nearest: PillarEntity | null = null;
  let nearestDist = maxDistPx;
  for (const pillar of event.pillars) {
    if (!pillar.alive) {
      continue;
    }
    const distance = distanceToPillar(state, pillar);
    if (distance <= nearestDist) {
      nearest = pillar;
      nearestDist = distance;
    }
  }
  return nearest;
}

function countNearbyCelestials(state: GameState, pillar: PillarEntity): number {
  let count = 0;
  for (const enemy of state.enemies) {
    if (!isCelestialKind(enemy.kind)) {
      continue;
    }
    const dx = enemy.x - (pillar.x + PILLAR_CORE_OFFSET_X);
    const dy = enemy.y - (pillar.y + PILLAR_CORE_OFFSET_Y);
    if (Math.hypot(dx, dy) <= CELESTIAL_SPAWN_RADIUS) {
      count += 1;
    }
  }
  return count;
}

function spawnCelestialEnemy(
  state: GameState,
  pillar: PillarEntity,
  callbacks?: BossCallbacks,
): EnemyEntity {
  const meta = PILLAR_META[pillar.kind];
  const stats = CELESTIAL_STATS[pillar.kind];
  const worldWidthPx = state.world.width * TILE_SIZE;
  const x = clamp(
    pillar.x + randomRange(-160, 160),
    8,
    worldWidthPx - stats.width - 8,
  );
  const y = Math.max(8, pillar.y + randomRange(-40, 60));
  const playerCenterX = state.player.x + state.player.width / 2;

  const enemy: EnemyEntity = {
    id: state.nextEntityId,
    kind: meta.enemyKind,
    x,
    y,
    vx: randomRange(-24, 24),
    vy: randomRange(-12, 12),
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: playerCenterX < x ? -1 : 1,
    onGround: false,
    aiTimer: randomRange(0.6, 1.4),
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(enemy);

  callbacks?.onSpawnParticle?.(
    x + stats.width / 2,
    y + stats.height / 2,
    meta.color,
    10,
  );

  return enemy;
}

export function updateLunarEvent(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const event = state.lunarEvent;
  if (!event?.active) {
    return;
  }

  for (const pillar of event.pillars) {
    if (!pillar.alive) {
      continue;
    }

    pillar.invulnTimer = Math.max(0, pillar.invulnTimer - dt);
    pillar.pulseTimer += dt;

    if (distanceToPillar(state, pillar) > PILLAR_AGGRO_RANGE) {
      continue;
    }

    pillar.spawnTimer -= dt;
    if (pillar.spawnTimer > 0) {
      continue;
    }

    pillar.spawnTimer = 2.6;
    if (countNearbyCelestials(state, pillar) >= MAX_NEARBY_CELESTIALS) {
      continue;
    }
    spawnCelestialEnemy(state, pillar, callbacks);
  }
}

export function onCelestialEnemyKilled(
  state: GameState,
  enemyKind: EnemyKind,
  callbacks?: BossCallbacks,
): boolean {
  const event = state.lunarEvent;
  if (!event?.active) {
    return false;
  }

  const pillar = event.pillars.find(
    (candidate) =>
      candidate.alive &&
      !candidate.shieldBroken &&
      PILLAR_META[candidate.kind].enemyKind === enemyKind,
  );
  if (!pillar) {
    return false;
  }

  const meta = PILLAR_META[pillar.kind];
  pillar.shieldKills = Math.min(pillar.shieldTarget, pillar.shieldKills + 1);

  // Stream a handful of glowing motes from the kill site toward the pillar.
  const playerCenterX = state.player.x + state.player.width / 2;
  const playerCenterY = state.player.y + state.player.height / 2;
  for (let step = 1; step <= 3; step += 1) {
    const t = step / 4;
    callbacks?.onSpawnParticle?.(
      playerCenterX + (pillar.x + PILLAR_CORE_OFFSET_X - playerCenterX) * t,
      playerCenterY + (pillar.y + PILLAR_CORE_OFFSET_Y - playerCenterY) * t,
      meta.accent,
      3,
    );
  }

  if (pillar.shieldKills >= pillar.shieldTarget) {
    pillar.shieldBroken = true;
    callbacks?.onBossRoar?.();
    callbacks?.onScreenShake?.(0.35, 5);
    callbacks?.onFloatingText?.(pillar.x, pillar.y - 46, '护盾已破碎！', '#fde047');
    callbacks?.onStatusMessage?.(
      `💥 ${pillar.name} 的天界护盾已破碎！现在可以摧毁核心！`,
    );
  }

  return true;
}

export function damagePillar(
  state: GameState,
  pillar: PillarEntity,
  damage: number,
  callbacks?: BossCallbacks,
): boolean {
  if (!pillar.alive || pillar.invulnTimer > 0) {
    return false;
  }

  const meta = PILLAR_META[pillar.kind];

  if (!pillar.shieldBroken) {
    pillar.invulnTimer = 0.25;
    callbacks?.onSpawnParticle?.(pillar.x, pillar.y, '#bae6fd', 10);
    callbacks?.onFloatingText?.(
      pillar.x,
      pillar.y - 30,
      '护盾免疫（先击杀守卫）',
      '#bae6fd',
    );
    return false;
  }

  pillar.hp = Math.max(0, pillar.hp - damage);
  pillar.invulnTimer = 0.14;
  callbacks?.onHit?.();
  callbacks?.onFloatingText?.(pillar.x, pillar.y - 30, `-${damage}`, meta.accent);
  callbacks?.onSpawnParticle?.(pillar.x, pillar.y, meta.color, 8);

  if (pillar.hp > 0) {
    return true;
  }

  pillar.alive = false;
  const player = state.player;
  addItem(player, meta.fragmentId, 12);
  addItem(player, meta.weaponId, 1);
  player.coins = (player.coins ?? 0) + 200;

  callbacks?.onSpawnParticle?.(pillar.x, pillar.y, meta.color, 36);
  callbacks?.onSpawnParticle?.(pillar.x, pillar.y, meta.accent, 24);
  callbacks?.onScreenShake?.(0.45, 7);
  callbacks?.onStatusMessage?.(
    `🌟 ${pillar.name} 已摧毁！获得 ${meta.weaponName}、碎片 ×12 与 200 金币！`,
  );

  const event = state.lunarEvent;
  if (event && !event.pillars.some((candidate) => candidate.alive)) {
    event.active = false;
    event.clearedCount += 1;
    addItem(player, 'celestial_sigil', 2);
    addItem(player, 'luminite_bar', 15);
    player.coins = (player.coins ?? 0) + 800;

    callbacks?.onVictory?.();
    callbacks?.onStatusMessage?.(
      '🌌 天界四柱已全部摧毁！月亮事件胜利：获得天界符 ×2、夜明锭 ×15 与 800 金币！',
    );
  }

  return true;
}

/* ------------------------------------------------------------------ */
/* Canvas2D visuals                                                    */
/* ------------------------------------------------------------------ */

export function drawLunarSkyEffect(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewWidth: number,
  viewHeight: number,
  now: number,
): void {
  const nearest = getNearestActivePillar(state, 900);
  if (!nearest) {
    return;
  }
  const t = now * 0.001;
  const meta = PILLAR_META[nearest.kind];
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);

  ctx.save();

  // Cosmic wash tinted by the nearest pillar.
  const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
  wash.addColorStop(0, meta.glow);
  wash.addColorStop(0.5, 'rgba(2,6,23,0.26)');
  wash.addColorStop(1, 'rgba(2,6,23,0)');
  ctx.globalAlpha = 0.55 + pulse * 0.12;
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, viewWidth, viewHeight);
  ctx.globalAlpha = 1;

  // Giant celestial planet disc in the upper sky.
  const planetX = viewWidth * 0.72 + Math.sin(t * 0.32) * 14;
  const planetY = viewHeight * 0.17 + Math.cos(t * 0.27) * 6;
  const radius = Math.max(34, Math.min(viewWidth, viewHeight) * 0.12);

  const halo = ctx.createRadialGradient(
    planetX,
    planetY,
    radius * 0.7,
    planetX,
    planetY,
    radius * 2.5,
  );
  halo.addColorStop(0, meta.glow);
  halo.addColorStop(0.55, meta.glow);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(planetX, planetY, radius * 2.5, 0, Math.PI * 2);
  ctx.fill();

  const disc = ctx.createRadialGradient(
    planetX - radius * 0.35,
    planetY - radius * 0.4,
    radius * 0.12,
    planetX,
    planetY,
    radius,
  );
  disc.addColorStop(0, meta.accent);
  disc.addColorStop(0.5, meta.color);
  disc.addColorStop(1, 'rgba(2,6,23,0.92)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(planetX, planetY, radius, 0, Math.PI * 2);
  ctx.fill();

  // Flowing surface bands.
  ctx.save();
  ctx.beginPath();
  ctx.arc(planetX, planetY, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = meta.accent;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.ellipse(
      planetX,
      planetY - radius * 0.45 + i * radius * 0.32,
      radius * 0.92,
      radius * (0.08 + i * 0.02),
      Math.sin(t * 0.4 + i) * 0.12,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Shimmering corona ring.
  ctx.strokeStyle = meta.accent;
  ctx.globalAlpha = 0.35 + pulse * 0.25;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(planetX, planetY, radius + 4 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Twinkling celestial motes around the disc.
  ctx.fillStyle = meta.accent;
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2 + t * 0.22;
    const orbit = radius * (1.4 + (i % 4) * 0.22);
    const mx = planetX + Math.cos(angle) * orbit;
    const my = planetY + Math.sin(angle) * orbit * 0.55;
    ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(t * 2 + i));
    ctx.fillRect(mx, my, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

export function drawLunarPillars(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const event = state.lunarEvent;
  if (!event?.active) {
    return;
  }

  const t = now * 0.001;
  const camera = state.camera;
  event.pillars.forEach((pillar, index) => {
    if (!pillar.alive) {
      return;
    }

    const screenX = pillar.x - camera.x;
    const screenY = pillar.y - camera.y;
    if (
      screenX < -120 ||
      screenX > camera.width + 120 ||
      screenY < -180 ||
      screenY > camera.height + 180
    ) {
      return;
    }

    const meta = PILLAR_META[pillar.kind];
    const bob = Math.sin(t * 1.7 + index * 1.31) * 3.5;
    const pulse = 0.5 + 0.5 * Math.sin(pillar.pulseTimer * 3 + index);

    ctx.save();
    // World-space draw: Renderer is already inside the camera transform.
    ctx.translate(pillar.x + PILLAR_CORE_OFFSET_X, pillar.y + bob);

    // Ground / aura glow beneath the monolith.
    const aura = ctx.createRadialGradient(0, 62, 6, 0, 62, 78);
    aura.addColorStop(0, meta.glow);
    aura.addColorStop(0.55, meta.glow);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5 + pulse * 0.2;
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(0, 66, 64, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Towering jagged celestial monolith (44x96).
    const body = ctx.createLinearGradient(0, 0, 0, 96);
    body.addColorStop(0, meta.accent);
    body.addColorStop(0.28, meta.color);
    body.addColorStop(0.78, 'rgba(15,23,42,0.96)');
    body.addColorStop(1, 'rgba(2,6,23,0.98)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-22, 96);
    ctx.lineTo(-18, 26);
    ctx.lineTo(-13, 8);
    ctx.lineTo(-6, 0);
    ctx.lineTo(2, 7);
    ctx.lineTo(9, -2);
    ctx.lineTo(16, 12);
    ctx.lineTo(22, 34);
    ctx.lineTo(20, 96);
    ctx.closePath();
    ctx.fill();
    // Crisp dark silhouette first, then a brighter colored edge highlight.
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Inner facets.
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = meta.accent;
    ctx.beginPath();
    ctx.moveTo(-10, 30);
    ctx.lineTo(-2, 18);
    ctx.lineTo(4, 46);
    ctx.lineTo(-4, 58);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, 52);
    ctx.lineTo(13, 38);
    ctx.lineTo(15, 74);
    ctx.lineTo(8, 82);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Glowing crystal core.
    const coreY = 48;
    const coreGlow = ctx.createRadialGradient(0, coreY, 1, 0, coreY, 24);
    coreGlow.addColorStop(0, '#ffffff');
    coreGlow.addColorStop(0.3, meta.accent);
    coreGlow.addColorStop(0.7, meta.color);
    coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, coreY, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = meta.accent;
    ctx.beginPath();
    ctx.moveTo(0, coreY - 11);
    ctx.lineTo(7, coreY);
    ctx.lineTo(0, coreY + 11);
    ctx.lineTo(-7, coreY);
    ctx.closePath();
    ctx.fill();

    // Floating orbiting rune shards.
    for (let shard = 0; shard < 3; shard += 1) {
      const angle = t * (0.9 + shard * 0.18) + index + (shard * Math.PI * 2) / 3;
      const orbitX = Math.cos(angle) * 36;
      const orbitY = coreY + Math.sin(angle) * 20;
      ctx.save();
      ctx.translate(orbitX, orbitY);
      ctx.rotate(angle * 1.6);
      ctx.fillStyle = meta.accent;
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 3 + shard);
      ctx.fillRect(-2.5, -2.5, 5, 5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Celestial Shield Dome while the shield still holds.
    if (!pillar.shieldBroken) {
      ctx.save();

      // Translucent glowing dome fill.
      ctx.globalAlpha = 0.14 + pulse * 0.08;
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(0, 48, 56, 0, Math.PI * 2);
      ctx.fill();

      // Slowly rotating hex seal inside the dome.
      ctx.globalAlpha = 0.28 + pulse * 0.14;
      ctx.strokeStyle = meta.accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const angle = t * 0.35 + (vertex * Math.PI) / 3;
        const hx = Math.cos(angle) * 48;
        const hy = 48 + Math.sin(angle) * 48;
        if (vertex === 0) {
          ctx.moveTo(hx, hy);
        } else {
          ctx.lineTo(hx, hy);
        }
      }
      ctx.closePath();
      ctx.stroke();

      // Animated dashed ring border hugging the dome edge.
      ctx.globalAlpha = 0.7 + pulse * 0.15;
      ctx.strokeStyle = meta.accent;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -t * 22;
      ctx.beginPath();
      ctx.arc(0, 48, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Dark-backed overhead progress bar.
    const barWidth = 66;
    const barHeight = 7;
    const barX = -barWidth / 2;
    const barY = -28;
    const ratio = pillar.shieldBroken
      ? pillar.hp / Math.max(1, pillar.maxHp)
      : pillar.shieldKills / Math.max(1, pillar.shieldTarget);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
    ctx.fillRect(barX - 7, barY - 14, barWidth + 14, barHeight + 21);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX - 7, barY - 14, barWidth + 14, barHeight + 21);

    ctx.fillStyle = 'rgba(148,163,184,0.25)';
    ctx.fillRect(barX, barY, barWidth, barHeight);
    ctx.fillStyle = pillar.shieldBroken ? meta.color : meta.accent;
    ctx.fillRect(barX, barY, barWidth * clamp(ratio, 0, 1), barHeight);
    ctx.strokeStyle = 'rgba(226,232,240,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barWidth, barHeight);

    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(
      pillar.shieldBroken
        ? `核心 ${Math.ceil(pillar.hp)}/${pillar.maxHp}`
        : `护盾 ${pillar.shieldKills}/${pillar.shieldTarget}`,
      0,
      barY - 3,
    );

    ctx.restore();
  });
}

export function drawCelestialEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): boolean {
  if (!isCelestialKind(enemy.kind)) {
    return false;
  }

  const t = now * 0.001;
  const meta = PILLAR_META[
    enemy.kind === 'solar_corite'
      ? 'solar'
      : enemy.kind === 'vortex_hornet'
        ? 'vortex'
        : enemy.kind === 'nebula_floater'
          ? 'nebula'
          : 'stardust'
  ];

  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
  ctx.scale(enemy.facing, 1);

  switch (enemy.kind) {
    case 'solar_corite': {
      const flicker = 0.5 + 0.5 * Math.sin(t * 7 + enemy.id);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
      glow.addColorStop(0, '#fef3c7');
      glow.addColorStop(0.4, '#f97316');
      glow.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      // Segmented meteor-worm body.
      ctx.fillStyle = '#b45309';
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.arc(i * 4.2, Math.sin(t * 6 + i) * 1.8, 4.6 - Math.abs(i) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(1.4, -1.4, 2, 0, Math.PI * 2);
      ctx.fill();

      // Flame tongues trailing the body.
      ctx.globalAlpha = 0.6 + flicker * 0.4;
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 3; i += 1) {
        const fx = -8 - i * 4;
        const fy = Math.sin(t * 8 + i) * 3;
        ctx.beginPath();
        ctx.moveTo(fx, fy - 3);
        ctx.lineTo(fx - 6, fy);
        ctx.lineTo(fx, fy + 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'vortex_hornet': {
      const wing = Math.sin(t * 22 + enemy.id) * 0.6;
      // Wings.
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = meta.accent;
      ctx.beginPath();
      ctx.ellipse(-4, -8, 8, 3.4, -0.5 + wing, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(4, -8, 8, 3.4, 0.5 - wing, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Teal cyber-wasp body.
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.ellipse(0, 1, 10, 5.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = meta.accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();

      // Head and glowing eye visor.
      ctx.fillStyle = '#115e59';
      ctx.beginPath();
      ctx.arc(9, -1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = meta.accent;
      ctx.fillRect(9, -2.6, 3, 2.2);
      // Stinger.
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.moveTo(-10, 1);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-10, 3);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'nebula_floater': {
      const wobble = Math.sin(t * 2.4 + enemy.id) * 1.6;
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
      glow.addColorStop(0, '#f5d0fe');
      glow.addColorStop(0.5, '#e879f9');
      glow.addColorStop(1, 'rgba(232,121,249,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      // Psychic brain lobes.
      ctx.fillStyle = '#a21caf';
      ctx.beginPath();
      ctx.ellipse(-4, -1 + wobble, 6, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(4, -1 + wobble, 6, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-4, -7 + wobble);
      ctx.quadraticCurveTo(0, -2 + wobble, 0, 5 + wobble);
      ctx.moveTo(4, -7 + wobble);
      ctx.quadraticCurveTo(0, -2 + wobble, 0, 5 + wobble);
      ctx.stroke();

      // Dangling tendrils.
      ctx.strokeStyle = '#e879f9';
      for (let i = 0; i < 4; i += 1) {
        const tx = -6 + i * 4;
        ctx.beginPath();
        ctx.moveTo(tx, 5 + wobble);
        ctx.quadraticCurveTo(
          tx + Math.sin(t * 4 + i) * 3,
          11,
          tx + Math.sin(t * 5 + i) * 5,
          16,
        );
        ctx.stroke();
      }
      break;
    }

    case 'stardust_cell': {
      const spin = t * 2.2 + enemy.id;
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
      glow.addColorStop(0, '#f0f9ff');
      glow.addColorStop(0.35, '#bae6fd');
      glow.addColorStop(0.7, '#38bdf8');
      glow.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();

      // Luminous star-cell membrane.
      ctx.fillStyle = 'rgba(186,230,253,0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Orbiting starlight spikes.
      ctx.fillStyle = '#f8fafc';
      for (let i = 0; i < 5; i += 1) {
        const angle = spin + (i * Math.PI * 2) / 5;
        const sx = Math.cos(angle) * 11;
        const sy = Math.sin(angle) * 11;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-1.5, -1.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
  return true;
}
