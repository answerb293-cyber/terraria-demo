import { TILE_DEFS, TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  InvasionKind,
  InvasionState,
  ItemId,
  PlayerState,
} from '../types';
import { getTile } from '../world/WorldGen';
import type { BossCallbacks } from './BossSystem';
import { removeItem } from './InventorySystem';

const INVASION_LABELS: Record<InvasionKind, string> = {
  blood_moon: '血月降临',
  goblin_army: '哥布林军团',
  martian_madness: '火星暴乱',
};

const SUMMON_ITEMS: Record<InvasionKind, ItemId> = {
  blood_moon: 'blood_tear',
  goblin_army: 'goblin_standard',
  martian_madness: 'martian_beacon',
};

const INVASION_MATCHES: Record<InvasionKind, readonly EnemyKind[]> = {
  blood_moon: ['blood_zombie', 'zombie', 'slime', 'eater', 'eye_minion'],
  goblin_army: ['goblin_warrior', 'goblin_sorcerer'],
  martian_madness: ['martian_saucer'],
};

const MAX_INVASION_ENEMIES = 7;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Exposed for the HUD / status banner. */
export function getInvasionLabel(kind: InvasionKind): string {
  return INVASION_LABELS[kind];
}

export function createInitialInvasion(): InvasionState {
  return {
    active: false,
    kind: null,
    kills: 0,
    targetKills: 20,
    spawnTimer: 0,
    clearedCounts: {
      blood_moon: 0,
      goblin_army: 0,
      martian_madness: 0,
    },
  };
}

/**
 * Finds the surface row for a spawn column. Falls back to a short downward
 * tile scan and finally to the player's feet so invaders never appear inside
 * the ground on hand-built test worlds.
 */
function findGroundSpawnY(state: GameState, centerX: number, height: number): number {
  const world = state.world;
  const tx = clamp(Math.floor(centerX / TILE_SIZE), 0, world.width - 1);
  const surfaceRow = world.surfaceHeights[tx] ?? 0;
  if (surfaceRow > 0 && surfaceRow < world.height) {
    return surfaceRow * TILE_SIZE - height;
  }

  const startTy = clamp(
    Math.floor((state.player.y + state.player.height) / TILE_SIZE),
    0,
    world.height - 1,
  );
  for (let ty = startTy; ty < world.height; ty += 1) {
    if (TILE_DEFS[getTile(world, tx, ty)].solid) {
      return ty * TILE_SIZE - height;
    }
  }

  return Math.max(0, state.player.y + state.player.height - height);
}

interface InvaderStats {
  hp: number;
  damage: number;
  width: number;
  height: number;
  flying: boolean;
}

function getInvaderStats(kind: EnemyKind): InvaderStats {
  switch (kind) {
    case 'blood_zombie':
      return { hp: 72, damage: 18, width: 14, height: 26, flying: false };
    case 'goblin_warrior':
      return { hp: 85, damage: 20, width: 14, height: 26, flying: false };
    case 'goblin_sorcerer':
      return { hp: 68, damage: 18, width: 14, height: 26, flying: false };
    case 'martian_saucer':
      return { hp: 180, damage: 28, width: 34, height: 20, flying: true };
    default:
      return { hp: 50, damage: 12, width: 14, height: 26, flying: false };
  }
}

/** Spawns one invader near the player, 240..360px to either side. */
function spawnInvader(
  state: GameState,
  kind: EnemyKind,
  callbacks?: BossCallbacks,
): EnemyEntity | null {
  const stats = getInvaderStats(kind);
  const world = state.world;
  const player = state.player;
  const centerX = player.x + player.width / 2;
  const side = Math.random() < 0.5 ? -1 : 1;
  const distance = randomRange(240, 360);
  const x = clamp(
    centerX + side * distance - stats.width / 2,
    8,
    world.width * TILE_SIZE - stats.width - 8,
  );

  const y = stats.flying
    ? Math.max(16, player.y - randomRange(140, 200))
    : findGroundSpawnY(state, x + stats.width / 2, stats.height);

  const enemy: EnemyEntity = {
    id: state.nextEntityId,
    kind,
    x,
    y,
    vx: stats.flying ? 0 : side * -34,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: centerX < x ? -1 : 1,
    onGround: !stats.flying,
    aiTimer: randomRange(0.6, 1.4),
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(enemy);

  const particleColor =
    kind === 'blood_zombie'
      ? '#dc2626'
      : kind === 'martian_saucer'
        ? '#22d3ee'
        : '#a3e635';
  callbacks?.onSpawnParticle?.(x + stats.width / 2, y + stats.height / 2, particleColor, 10);

  return enemy;
}

function spawnWaveEnemy(
  state: GameState,
  kind: InvasionKind,
  callbacks?: BossCallbacks,
): EnemyEntity | null {
  if (kind === 'blood_moon') {
    return spawnInvader(state, 'blood_zombie', callbacks);
  }
  if (kind === 'goblin_army') {
    const invaderKind: EnemyKind =
      Math.random() < 0.65 ? 'goblin_warrior' : 'goblin_sorcerer';
    return spawnInvader(state, invaderKind, callbacks);
  }
  return spawnInvader(state, 'martian_saucer', callbacks);
}

export function startInvasion(
  state: GameState,
  kind: InvasionKind,
  callbacks?: BossCallbacks,
  options?: { consumeItem?: boolean },
): boolean {
  if (!state.invasion) {
    state.invasion = createInitialInvasion();
  }
  const invasion = state.invasion;
  if (invasion.active) {
    callbacks?.onStatusMessage?.('当前已有入侵事件正在进行中！');
    return false;
  }

  const consumeItem = options?.consumeItem ?? true;
  if (consumeItem && !removeItem(state.player, SUMMON_ITEMS[kind], 1)) {
    callbacks?.onStatusMessage?.('缺少对应的入侵召唤物，无法发起事件！');
    return false;
  }

  invasion.active = true;
  invasion.kind = kind;
  invasion.kills = 0;
  invasion.targetKills = kind === 'goblin_army' ? 25 : 20;
  invasion.spawnTimer = 0.5;

  switch (kind) {
    case 'blood_moon': {
      if (state.time.dayTime < 0.65) {
        state.time.dayTime = 0.72;
        state.time.ambientLight = 0.22;
      }
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.7, 9);
      callbacks?.onStatusMessage?.(
        '血月正在升起……猩红的夜幕笼罩大地！击杀 20 只血月怪物平息血夜！',
      );
      break;
    }
    case 'goblin_army': {
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.6, 8);
      callbacks?.onStatusMessage?.(
        '哥布林军团正在从远方逼近！保卫营地并击退 25 名哥布林！',
      );
      break;
    }
    case 'martian_madness': {
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.8, 10);
      callbacks?.onStatusMessage?.(
        '火星暴乱爆发！外星飞碟舰队封锁了天空！击毁 20 单位火星部队！',
      );
      break;
    }
  }

  // The opening wave appears immediately so the event never feels delayed.
  spawnWaveEnemy(state, kind, callbacks);
  spawnWaveEnemy(state, kind, callbacks);

  return true;
}

export function updateInvasion(
  state: GameState,
  dt: number,
  callbacks?: BossCallbacks,
): void {
  const invasion = state.invasion;
  if (!invasion?.active || !invasion.kind || state.player.dead) {
    return;
  }

  invasion.spawnTimer -= dt;
  if (invasion.spawnTimer > 0) {
    return;
  }

  const kind = invasion.kind;
  invasion.spawnTimer =
    kind === 'martian_madness' ? 2.1 : kind === 'goblin_army' ? 1.7 : 1.9;

  if (state.enemies.length >= MAX_INVASION_ENEMIES) {
    return;
  }

  spawnWaveEnemy(state, kind, callbacks);
}

function spawnReward(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks?: BossCallbacks,
): void {
  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: randomRange(-70, 70),
    vy: randomRange(-140, -80),
    itemId,
    count,
    pickupDelay: 0.35,
    life: 240,
  });
  state.nextEntityId += 1;
}

interface InvasionCompletion {
  coins: number;
  drops: { itemId: ItemId; count: number }[];
  message: string;
}

function getCompletion(kind: InvasionKind): InvasionCompletion {
  switch (kind) {
    case 'blood_moon':
      return {
        coins: 220,
        drops: [
          { itemId: 'vampire_knives', count: 1 },
          { itemId: 'healing_potion', count: 4 },
        ],
        message: '血月已消散！你获得了传奇吸血神器「吸血鬼刀」！',
      };
    case 'goblin_army':
      return {
        coins: 260,
        drops: [
          { itemId: 'shadowflame_knife', count: 1 },
          { itemId: 'healing_potion', count: 4 },
        ],
        message: '哥布林军团已被击退！你获得了「暗影焰刀」！',
      };
    case 'martian_madness':
      return {
        coins: 600,
        drops: [
          { itemId: 'influx_waver', count: 1 },
          { itemId: 'cosmic_car_key', count: 1 },
          { itemId: 'healing_potion', count: 6 },
        ],
        message:
          '火星暴乱已被平息！获得终极「波涌之刃」与 UFO「宇宙车钥匙」（按 U 飞行）！',
      };
  }
}

export function onInvasionEnemyKilled(
  state: GameState,
  enemyKind: EnemyKind,
  callbacks?: BossCallbacks,
): boolean {
  const invasion = state.invasion;
  if (!invasion?.active || !invasion.kind) {
    return false;
  }

  const kind = invasion.kind;
  if (!INVASION_MATCHES[kind].includes(enemyKind)) {
    return false;
  }

  invasion.kills += 1;
  if (invasion.kills < invasion.targetKills) {
    return true;
  }

  const finishedKind: InvasionKind = kind;
  invasion.active = false;
  invasion.kind = null;
  invasion.clearedCounts[finishedKind] =
    (invasion.clearedCounts[finishedKind] ?? 0) + 1;

  const completion = getCompletion(finishedKind);
  const player = state.player;
  const dropX = player.x + player.width / 2;
  const dropY = player.y + player.height / 2;

  state.player.coins = (state.player.coins ?? 0) + completion.coins;
  completion.drops.forEach((drop, index) => {
    spawnReward(
      state,
      dropX + (index - 1) * 18,
      dropY - 8,
      drop.itemId,
      drop.count,
      callbacks,
    );
  });

  callbacks?.onVictory?.();
  callbacks?.onScreenShake?.(0.9, 10);
  callbacks?.onStatusMessage?.(completion.message);

  return true;
}

/* ------------------------------------------------------------------ */
/* Canvas2D visuals                                                    */
/* ------------------------------------------------------------------ */

export function drawInvasionSkyEffect(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewWidth: number,
  viewHeight: number,
  now: number,
): void {
  const invasion = state.invasion;
  if (!invasion?.active || !invasion.kind) {
    return;
  }

  ctx.save();

  switch (invasion.kind) {
    case 'blood_moon': {
      // Crimson atmospheric wash across the whole sky.
      const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
      wash.addColorStop(0, 'rgba(153, 27, 27, 0.24)');
      wash.addColorStop(0.55, 'rgba(127, 29, 29, 0.16)');
      wash.addColorStop(1, 'rgba(69, 10, 10, 0.04)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, viewWidth, viewHeight);

      const moonX = viewWidth * 0.72;
      const moonY = viewHeight * 0.18;
      const pulse = 0.5 + 0.5 * Math.sin(now * 2.2);

      // Pulsing red corona.
      const corona = ctx.createRadialGradient(
        moonX,
        moonY,
        34,
        moonX,
        moonY,
        34 + 30 + pulse * 12,
      );
      corona.addColorStop(0, 'rgba(248, 113, 113, 0.42)');
      corona.addColorStop(0.5, 'rgba(220, 38, 38, 0.18)');
      corona.addColorStop(1, 'rgba(153, 27, 27, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 34 + 32 + pulse * 12, 0, Math.PI * 2);
      ctx.fill();

      // Scarlet disc.
      const disc = ctx.createRadialGradient(
        moonX - 10,
        moonY - 12,
        3,
        moonX,
        moonY,
        34,
      );
      disc.addColorStop(0, '#ff8a80');
      disc.addColorStop(0.45, '#dc2626');
      disc.addColorStop(0.82, '#991b1b');
      disc.addColorStop(1, '#450a0a');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 34, 0, Math.PI * 2);
      ctx.fill();

      // Dark craters.
      ctx.fillStyle = 'rgba(69, 10, 10, 0.42)';
      ctx.beginPath();
      ctx.arc(moonX - 10, moonY - 7, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(moonX + 9, moonY + 4, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(69, 10, 10, 0.28)';
      ctx.beginPath();
      ctx.arc(moonX + 3, moonY - 15, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(moonX - 17, moonY + 12, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Pulsing rim light.
      ctx.strokeStyle = `rgba(254, 202, 202, ${0.35 + pulse * 0.35})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 36 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();

      // Slow crimson cloud bands at the horizon.
      ctx.fillStyle = 'rgba(69, 10, 10, 0.22)';
      for (let i = 0; i < 4; i += 1) {
        const drift = ((now * (7 + i * 3) + i * 170) % (viewWidth + 260)) - 130;
        const cloudY = viewHeight * (0.32 + i * 0.1);
        ctx.beginPath();
        ctx.ellipse(drift, cloudY, 96 + i * 18, 9 + i * 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'martian_madness': {
      // Cyan-violet aurora ribbons.
      const aurora = ctx.createLinearGradient(0, 0, 0, viewHeight * 0.52);
      aurora.addColorStop(0, 'rgba(34, 211, 238, 0.2)');
      aurora.addColorStop(0.5, 'rgba(139, 92, 246, 0.17)');
      aurora.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = aurora;
      ctx.fillRect(0, 0, viewWidth, viewHeight * 0.52);

      ctx.lineWidth = 2;
      for (let band = 0; band < 3; band += 1) {
        const baseY = viewHeight * (0.09 + band * 0.055);
        const phase = now * (0.45 + band * 0.12) + band * 1.7;
        ctx.strokeStyle =
          band % 2 === 0
            ? 'rgba(34, 211, 238, 0.22)'
            : 'rgba(167, 139, 250, 0.22)';
        ctx.beginPath();
        ctx.moveTo(-20, baseY);
        for (let x = -20; x <= viewWidth + 20; x += 42) {
          const y = baseY + Math.sin(x * 0.008 + phase) * 17;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Twinkling stars behind the fleet.
      ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
      for (let i = 0; i < 26; i += 1) {
        const sx = (i * 97 + 31) % Math.max(1, viewWidth);
        const sy = (i * 53 + 17) % Math.max(1, Math.floor(viewHeight * 0.4));
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(now * 1.8 + i));
        ctx.globalAlpha = twinkle;
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;

      // Three distant patrolling saucers with faint scan cones.
      for (let i = 0; i < 3; i += 1) {
        const span = viewWidth + 260;
        const saucerX =
          ((now * (16 + i * 7) + i * 260) % span) + -130;
        const saucerY =
          viewHeight * (0.1 + i * 0.07) +
          Math.sin(now * 1.1 + i * 2.3) * 8;
        const scale = 0.8 + i * 0.16;

        // Scan cone.
        const cone = ctx.createLinearGradient(
          saucerX,
          saucerY,
          saucerX,
          saucerY + 180,
        );
        cone.addColorStop(0, 'rgba(34, 211, 238, 0.2)');
        cone.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(saucerX - 5 * scale, saucerY + 5);
        ctx.lineTo(saucerX + 5 * scale, saucerY + 5);
        ctx.lineTo(saucerX + 34 * scale, saucerY + 170);
        ctx.lineTo(saucerX - 34 * scale, saucerY + 170);
        ctx.closePath();
        ctx.fill();

        // Hull silhouette.
        ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
        ctx.beginPath();
        ctx.ellipse(saucerX, saucerY, 20 * scale, 5 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(165, 243, 252, 0.3)';
        ctx.beginPath();
        ctx.ellipse(saucerX, saucerY - 4 * scale, 8 * scale, 5 * scale, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
        for (let light = -1; light <= 1; light += 1) {
          ctx.beginPath();
          ctx.arc(
            saucerX + light * 9 * scale,
            saucerY + 2 * scale,
            1.4,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      break;
    }

    case 'goblin_army': {
      // Amber-violet battle haze hugging the horizon.
      const horizon = viewHeight * 0.52;
      const haze = ctx.createLinearGradient(0, horizon, 0, viewHeight);
      haze.addColorStop(0, 'rgba(120, 53, 15, 0)');
      haze.addColorStop(0.55, 'rgba(146, 64, 14, 0.15)');
      haze.addColorStop(0.82, 'rgba(107, 33, 168, 0.14)');
      haze.addColorStop(1, 'rgba(60, 20, 80, 0.05)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizon, viewWidth, viewHeight - horizon);

      // Distant jagged ridgeline and war banners beneath the smoke.
      ctx.fillStyle = 'rgba(69, 26, 3, 0.18)';
      ctx.beginPath();
      ctx.moveTo(0, viewHeight * 0.82);
      for (let x = 0; x <= viewWidth + 60; x += 60) {
        const peak = 0.74 + ((x / 60) % 3) * 0.045;
        ctx.lineTo(x, viewHeight * peak);
        ctx.lineTo(x + 30, viewHeight * 0.84);
      }
      ctx.lineTo(viewWidth, viewHeight);
      ctx.lineTo(0, viewHeight);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(146, 64, 14, 0.24)';
      for (let i = 0; i < 3; i += 1) {
        const bannerX = viewWidth * (0.24 + i * 0.26) + Math.sin(now + i) * 4;
        const bannerY = viewHeight * 0.78;
        ctx.beginPath();
        ctx.moveTo(bannerX, bannerY);
        ctx.lineTo(bannerX + 15, bannerY + 4);
        ctx.lineTo(bannerX + 2, bannerY + 20);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(bannerX - 1, bannerY, 2, 26);
      }

      // Drifting smoke wisps.
      for (let i = 0; i < 5; i += 1) {
        const drift = ((now * (9 + i * 2) + i * 210) % (viewWidth + 300)) - 150;
        const smokeY = viewHeight * (0.58 + i * 0.055);
        ctx.strokeStyle =
          i % 2 === 0
            ? 'rgba(217, 119, 6, 0.13)'
            : 'rgba(168, 85, 247, 0.11)';
        ctx.lineWidth = 8 + i;
        ctx.beginPath();
        ctx.moveTo(drift - 70, smokeY);
        ctx.quadraticCurveTo(drift, smokeY - 16, drift + 70, smokeY);
        ctx.stroke();
      }

      // A faint war-drum glow near the ground.
      const glow = ctx.createRadialGradient(
        viewWidth * 0.5,
        viewHeight * 0.92,
        8,
        viewWidth * 0.5,
        viewHeight * 0.92,
        viewWidth * 0.55,
      );
      glow.addColorStop(0, 'rgba(245, 158, 11, 0.12)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, viewHeight * 0.45, viewWidth, viewHeight * 0.55);
      break;
    }
  }

  ctx.restore();
}

function drawBloodZombie(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const sway = Math.sin(now * 4 + enemy.id) * 0.8;

  // Tattered legs.
  ctx.fillStyle = '#5b1113';
  ctx.fillRect(-5, -10, 4, 10);
  ctx.fillRect(1, -10, 4, 9);
  ctx.fillStyle = '#3b0a0c';
  ctx.fillRect(-6, -2, 6, 2);
  ctx.fillRect(0, -3, 6, 2);

  // Drenched coat.
  const coat = ctx.createLinearGradient(0, -22, 0, -8);
  coat.addColorStop(0, '#b91c1c');
  coat.addColorStop(0.55, '#8b1414');
  coat.addColorStop(1, '#4c0a0c');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-6 + sway, -22);
  ctx.lineTo(6 + sway, -22);
  ctx.lineTo(7, -9);
  ctx.lineTo(4, -12);
  ctx.lineTo(2, -8);
  ctx.lineTo(-1, -12);
  ctx.lineTo(-4, -8);
  ctx.lineTo(-7, -11);
  ctx.closePath();
  ctx.fill();

  // Exposed dark chest wound.
  ctx.fillStyle = 'rgba(39, 8, 10, 0.8)';
  ctx.beginPath();
  ctx.moveTo(-1, -19);
  ctx.lineTo(4, -16);
  ctx.lineTo(1, -12);
  ctx.lineTo(-3, -15);
  ctx.closePath();
  ctx.fill();

  // Forward-reaching arms.
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4 + sway, -20);
  ctx.lineTo(12, -18 + sway);
  ctx.moveTo(3 + sway, -17);
  ctx.lineTo(11, -14 + sway);
  ctx.stroke();
  ctx.strokeStyle = '#d4a5a5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(12, -19 + sway);
  ctx.lineTo(14, -18 + sway);
  ctx.moveTo(11, -15 + sway);
  ctx.lineTo(13, -14 + sway);
  ctx.stroke();

  // Head.
  const head = ctx.createRadialGradient(1, -22, 1, 0, -21, 6);
  head.addColorStop(0, '#d9a3a3');
  head.addColorStop(1, '#8b1a1a');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(0 + sway * 0.5, -21, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Glowing blood-red eyes.
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 7;
  ctx.fillStyle = '#ff3b3b';
  ctx.fillRect(-3 + sway * 0.5, -22.5, 2, 1.8);
  ctx.fillRect(1 + sway * 0.5, -22.5, 2, 1.8);
  ctx.shadowBlur = 0;

  // Grim mouth.
  ctx.strokeStyle = '#2b0607';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2 + sway * 0.5, -18.2);
  ctx.lineTo(2 + sway * 0.5, -18.6);
  ctx.stroke();

  // Dripping blood flecks.
  ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
  for (let i = 0; i < 3; i += 1) {
    const drip = (now * 16 + i * 5.3 + enemy.id) % 10;
    const dx = -4 + i * 3.4;
    ctx.fillRect(dx, -17 + drip, 1.2, 2.6);
  }

  ctx.restore();
}

function drawGoblinWarrior(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const bob = Math.sin(now * 5 + enemy.id) * 0.7;

  // Scaled legs.
  ctx.fillStyle = '#4d6b1f';
  ctx.fillRect(-5, -9, 4, 9);
  ctx.fillRect(1, -9, 4, 9);
  ctx.fillStyle = '#2f3b13';
  ctx.fillRect(-6, -1, 6, 2);
  ctx.fillRect(0, -1, 6, 2);

  // Green torso.
  const torso = ctx.createLinearGradient(0, -22, 0, -9);
  torso.addColorStop(0, '#84cc16');
  torso.addColorStop(1, '#3f6212');
  ctx.fillStyle = torso;
  ctx.beginPath();
  ctx.moveTo(-6, -21 + bob);
  ctx.lineTo(6, -21 + bob);
  ctx.lineTo(5, -9);
  ctx.lineTo(-5, -9);
  ctx.closePath();
  ctx.fill();

  // Purple loincloth.
  ctx.fillStyle = '#7e22ce';
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.lineTo(6, -12);
  ctx.lineTo(4, -6);
  ctx.lineTo(0, -8);
  ctx.lineTo(-4, -6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.lineTo(6, -12);
  ctx.stroke();

  // Arms.
  ctx.strokeStyle = '#4d7c0f';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, -19 + bob);
  ctx.lineTo(-9, -13 + bob);
  ctx.moveTo(5, -19 + bob);
  ctx.lineTo(10, -16 + bob);
  ctx.stroke();

  // Spiked iron pauldrons.
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(-5.5, -19 + bob, 4, Math.PI, Math.PI * 2);
  ctx.arc(5.5, -19 + bob, 4, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-8, -22 + bob);
  ctx.lineTo(-6, -27 + bob);
  ctx.lineTo(-4.5, -22 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4.5, -22 + bob);
  ctx.lineTo(6.5, -27 + bob);
  ctx.lineTo(8, -22 + bob);
  ctx.closePath();
  ctx.fill();

  // Goblin head with pointed ears.
  ctx.fillStyle = '#65a30d';
  ctx.beginPath();
  ctx.arc(0, -24 + bob, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#84cc16';
  ctx.beginPath();
  ctx.moveTo(-4.5, -26 + bob);
  ctx.lineTo(-11, -29 + bob);
  ctx.lineTo(-5, -22.5 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4.5, -26 + bob);
  ctx.lineTo(11, -29 + bob);
  ctx.lineTo(5, -22.5 + bob);
  ctx.closePath();
  ctx.fill();

  // Face: nose, red eyes, tusks.
  ctx.fillStyle = '#3f6212';
  ctx.beginPath();
  ctx.moveTo(0, -24 + bob);
  ctx.lineTo(2.4, -22 + bob);
  ctx.lineTo(-1.2, -22 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-3, -25.5 + bob, 2, 1.6);
  ctx.fillRect(1.4, -25.5 + bob, 2, 1.6);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-2, -20.5 + bob);
  ctx.lineTo(-1.2, -18.5 + bob);
  ctx.lineTo(-0.4, -20.5 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1, -20.5 + bob);
  ctx.lineTo(1.8, -18.8 + bob);
  ctx.lineTo(2.6, -20.5 + bob);
  ctx.closePath();
  ctx.fill();

  // Jagged cleaver in the forward hand.
  ctx.save();
  ctx.translate(10, -16 + bob);
  ctx.rotate(-0.35 + Math.sin(now * 3 + enemy.id) * 0.05);
  ctx.fillStyle = '#5b3a1a';
  ctx.fillRect(-1.4, -2, 2.8, 9);
  const blade = ctx.createLinearGradient(0, -18, 0, -4);
  blade.addColorStop(0, '#e2e8f0');
  blade.addColorStop(0.6, '#94a3b8');
  blade.addColorStop(1, '#475569');
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(-1, -4);
  ctx.lineTo(8, -6);
  ctx.lineTo(10, -11);
  ctx.lineTo(7, -12);
  ctx.lineTo(9, -16);
  ctx.lineTo(5, -16.5);
  ctx.lineTo(5.5, -20);
  ctx.lineTo(0, -14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(8, -6);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawGoblinSorcerer(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const hover = Math.sin(now * 3.2 + enemy.id) * 1.2;

  // Flowing robe.
  const robe = ctx.createLinearGradient(0, -22, 0, 0);
  robe.addColorStop(0, '#a855f7');
  robe.addColorStop(0.6, '#6b21a8');
  robe.addColorStop(1, '#3b0764');
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(0, -21 + hover);
  ctx.lineTo(6, -14 + hover);
  ctx.lineTo(8, 0);
  ctx.lineTo(4, -2);
  ctx.lineTo(1, 1);
  ctx.lineTo(-2, -2);
  ctx.lineTo(-5, 1);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-6, -14 + hover);
  ctx.closePath();
  ctx.fill();

  // Rune trim.
  ctx.strokeStyle = 'rgba(232, 121, 249, 0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -5);
  ctx.lineTo(-1, -7);
  ctx.lineTo(2, -4);
  ctx.lineTo(5, -6);
  ctx.stroke();

  // Pointed hood.
  ctx.fillStyle = '#7e22ce';
  ctx.beginPath();
  ctx.moveTo(0, -34 + hover);
  ctx.lineTo(7, -23 + hover);
  ctx.lineTo(-7, -23 + hover);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -33 + hover);
  ctx.lineTo(6.5, -23.5 + hover);
  ctx.stroke();

  // Shadowed green face within the hood.
  ctx.fillStyle = '#4d7c0f';
  ctx.beginPath();
  ctx.arc(0, -22.5 + hover, 4.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = '#e879f9';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#f0abfc';
  ctx.fillRect(-2.6, -23.5 + hover, 1.7, 1.5);
  ctx.fillRect(0.9, -23.5 + hover, 1.7, 1.5);
  ctx.shadowBlur = 0;

  // Raised hand.
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(5, -17 + hover);
  ctx.lineTo(9, -20 + hover);
  ctx.stroke();

  // Hovering chaos orb with aura and orbiting sparks.
  const orbX = 10;
  const orbY = -23 + hover + Math.sin(now * 4.4) * 1.6;
  const aura = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 9);
  aura.addColorStop(0, 'rgba(240, 171, 252, 0.9)');
  aura.addColorStop(0.45, 'rgba(168, 85, 247, 0.45)');
  aura.addColorStop(1, 'rgba(126, 34, 206, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = '#e879f9';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#f5d0fe';
  ctx.beginPath();
  ctx.arc(orbX, orbY, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(216, 180, 254, 0.85)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    const angle = now * 3.4 + (i * Math.PI * 2) / 3;
    const sx = orbX + Math.cos(angle) * 6.5;
    const sy = orbY + Math.sin(angle) * 4.6;
    ctx.beginPath();
    ctx.arc(sx, sy, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawMartianSaucer(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
  ctx.scale(enemy.width / 34, enemy.height / 20);
  ctx.rotate(Math.sin(now * 1.6 + enemy.id) * 0.04);

  const hover = Math.sin(now * 3 + enemy.id) * 1.2;
  ctx.translate(0, hover);

  // Cyan anti-gravity glow below the hull.
  const glow = ctx.createRadialGradient(0, 9, 1, 0, 9, 20);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.5)');
  glow.addColorStop(0.6, 'rgba(34, 211, 238, 0.12)');
  glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 10, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Underside laser cannon turret.
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 6, 4, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-1.4, 6, 2.8, 7);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-0.9, 12, 1.8, 1.8);

  // Silver-slate hull.
  const hull = ctx.createLinearGradient(0, -6, 0, 8);
  hull.addColorStop(0, '#e2e8f0');
  hull.addColorStop(0.4, '#94a3b8');
  hull.addColorStop(0.75, '#475569');
  hull.addColorStop(1, '#1e293b');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.ellipse(0, 1, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Rim band.
  ctx.strokeStyle = 'rgba(14, 116, 144, 0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 2.5, 15.5, 4.6, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating cyan/yellow rim lights.
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + now * 2.8;
    const lx = Math.cos(angle) * 14;
    const ly = 2.5 + Math.sin(angle) * 3.9;
    const isCyan = (i + Math.floor(now * 4)) % 2 === 0;
    ctx.shadowColor = isCyan ? '#22d3ee' : '#facc15';
    ctx.shadowBlur = 5;
    ctx.fillStyle = isCyan ? '#67e8f9' : '#fde047';
    ctx.beginPath();
    ctx.arc(lx, ly, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Glass cockpit dome.
  const dome = ctx.createLinearGradient(0, -10, 0, -1);
  dome.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
  dome.addColorStop(0.5, 'rgba(103, 232, 249, 0.7)');
  dome.addColorStop(1, 'rgba(8, 145, 178, 0.5)');
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(0, -1, 9, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.95)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Pilot silhouette.
  ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0.5, -3.4, 3.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dome highlight.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(-3, -2, 5, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();

  ctx.restore();
}

export function drawInvasionEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): boolean {
  if (
    enemy.kind !== 'blood_zombie' &&
    enemy.kind !== 'goblin_warrior' &&
    enemy.kind !== 'goblin_sorcerer' &&
    enemy.kind !== 'martian_saucer'
  ) {
    return false;
  }

  ctx.save();
  switch (enemy.kind) {
    case 'blood_zombie':
      drawBloodZombie(ctx, enemy, now);
      break;
    case 'goblin_warrior':
      drawGoblinWarrior(ctx, enemy, now);
      break;
    case 'goblin_sorcerer':
      drawGoblinSorcerer(ctx, enemy, now);
      break;
    case 'martian_saucer':
      drawMartianSaucer(ctx, enemy, now);
      break;
  }
  ctx.restore();
  return true;
}

export function drawUfoMount(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  player: PlayerState,
  now: number,
): void {
  ctx.save();
  const bob = Math.sin(now * 3.4) * 2;
  ctx.translate(cx, footY - 5 + bob);

  const pulse = 0.5 + 0.5 * Math.sin(now * 4.2 + (player.mountedUfo ? 0 : 1.1));

  // Cyan anti-gravity thruster cone beneath the craft.
  const thrust = ctx.createLinearGradient(0, 7, 0, 32);
  thrust.addColorStop(0, `rgba(103, 232, 249, ${0.55 + pulse * 0.25})`);
  thrust.addColorStop(0.55, 'rgba(34, 211, 238, 0.28)');
  thrust.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = thrust;
  ctx.beginPath();
  ctx.moveTo(-9, 7);
  ctx.lineTo(9, 7);
  ctx.lineTo(3 + pulse * 2, 25);
  ctx.lineTo(0, 32 + pulse * 4);
  ctx.lineTo(-3 - pulse * 2, 25);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = `rgba(224, 242, 254, ${0.5 + pulse * 0.4})`;
  ctx.beginPath();
  ctx.ellipse(0, 9, 6.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Metallic silver-slate hull.
  const hull = ctx.createLinearGradient(0, -7, 0, 9);
  hull.addColorStop(0, '#f1f5f9');
  hull.addColorStop(0.35, '#cbd5e1');
  hull.addColorStop(0.7, '#64748b');
  hull.addColorStop(1, '#1e293b');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.ellipse(0, 2, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Lower rim.
  ctx.strokeStyle = 'rgba(8, 145, 178, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, 3.8, 19, 4.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Pulsing teal / gold beacon lights around the rim.
  for (let i = 0; i < 7; i += 1) {
    const angle = Math.PI * 0.1 + (i / 7) * Math.PI * 0.8;
    const lx = Math.cos(angle) * 18;
    const ly = 2.5 + Math.sin(angle) * 4.2;
    const warm = (i + Math.floor(now * 3)) % 3 === 0;
    ctx.shadowColor = warm ? '#facc15' : '#22d3ee';
    ctx.shadowBlur = 6 + pulse * 4;
    ctx.fillStyle = warm
      ? `rgba(253, 224, 71, ${0.65 + pulse * 0.35})`
      : `rgba(103, 232, 249, ${0.65 + pulse * 0.35})`;
    ctx.beginPath();
    ctx.arc(lx, ly, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Translucent turquoise energy dome rim.
  const dome = ctx.createLinearGradient(0, -12, 0, 0);
  dome.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
  dome.addColorStop(0.55, 'rgba(103, 232, 249, 0.55)');
  dome.addColorStop(1, 'rgba(8, 145, 178, 0.25)');
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(0, -1, 10.5, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(165, 243, 252, ${0.6 + pulse * 0.4})`;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Dome highlight arc.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(-3.5, -2.5, 5.4, Math.PI * 1.02, Math.PI * 1.5);
  ctx.stroke();

  // Nose antenna.
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(0, 6);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(0, 7, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
