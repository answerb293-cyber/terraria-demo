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
import { isAnyExtraBossActive } from './ExtraBossesSystem';

const INVASION_LABELS: Record<InvasionKind, string> = {
  blood_moon: '血月降临',
  goblin_army: '哥布林军团',
  martian_madness: '火星暴乱',
  solar_eclipse: '日食降临',
  pirate_invasion: '海盗入侵',
  pumpkin_moon: '南瓜月',
  frost_moon: '霜月',
};

const SUMMON_ITEMS: Record<InvasionKind, ItemId> = {
  blood_moon: 'blood_tear',
  goblin_army: 'goblin_standard',
  martian_madness: 'martian_beacon',
  solar_eclipse: 'solar_tablet',
  pirate_invasion: 'pirate_map',
  pumpkin_moon: 'pumpkin_medallion',
  frost_moon: 'naughty_present',
};

const INVASION_MATCHES: Record<InvasionKind, readonly EnemyKind[]> = {
  blood_moon: ['blood_zombie', 'zombie', 'slime', 'eater', 'eye_minion'],
  goblin_army: ['goblin_warrior', 'goblin_sorcerer'],
  martian_madness: ['martian_saucer'],
  solar_eclipse: ['vampire', 'reaper', 'mothron'],
  pirate_invasion: ['pirate_corsair', 'pirate_captain'],
  pumpkin_moon: ['scarecrow', 'pumpking'],
  frost_moon: ['gingerbread_man', 'ice_queen'],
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
      solar_eclipse: 0,
      pirate_invasion: 0,
      pumpkin_moon: 0,
      frost_moon: 0,
    },
  };
}

export function isHardmodeEvent(kind: InvasionKind): boolean {
  return (
    kind === 'solar_eclipse' ||
    kind === 'pirate_invasion' ||
    kind === 'pumpkin_moon' ||
    kind === 'frost_moon'
  );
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
    case 'vampire':
      return { hp: 165, damage: 34, width: 18, height: 24, flying: true };
    case 'reaper':
      return { hp: 210, damage: 42, width: 20, height: 28, flying: true };
    case 'mothron':
      return { hp: 340, damage: 48, width: 32, height: 24, flying: true };
    case 'pirate_corsair':
      return { hp: 145, damage: 30, width: 14, height: 26, flying: false };
    case 'pirate_captain':
      return { hp: 240, damage: 38, width: 18, height: 28, flying: false };
    case 'scarecrow':
      return { hp: 170, damage: 36, width: 16, height: 28, flying: false };
    case 'pumpking':
      return { hp: 380, damage: 52, width: 32, height: 32, flying: true };
    case 'gingerbread_man':
      return { hp: 160, damage: 34, width: 14, height: 24, flying: false };
    case 'ice_queen':
      return { hp: 390, damage: 54, width: 30, height: 32, flying: true };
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
  if (kind === 'solar_eclipse') {
    const r = Math.random();
    const invaderKind: EnemyKind =
      r < 0.46 ? 'vampire' : r < 0.82 ? 'reaper' : 'mothron';
    return spawnInvader(state, invaderKind, callbacks);
  }
  if (kind === 'pirate_invasion') {
    const invaderKind: EnemyKind =
      Math.random() < 0.68 ? 'pirate_corsair' : 'pirate_captain';
    return spawnInvader(state, invaderKind, callbacks);
  }
  if (kind === 'pumpkin_moon') {
    const invaderKind: EnemyKind =
      Math.random() < 0.64 ? 'scarecrow' : 'pumpking';
    return spawnInvader(state, invaderKind, callbacks);
  }
  if (kind === 'frost_moon') {
    const invaderKind: EnemyKind =
      Math.random() < 0.64 ? 'gingerbread_man' : 'ice_queen';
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
  if (isHardmodeEvent(kind) && state.hardmodeUnlocked !== true) {
    callbacks?.onStatusMessage?.(
      '必须先击败血肉之墙进入困难模式，该世界事件才会降临！',
    );
    return false;
  }
  if (consumeItem && !removeItem(state.player, SUMMON_ITEMS[kind], 1)) {
    callbacks?.onStatusMessage?.('缺少对应的入侵召唤物，无法发起事件！');
    return false;
  }

  invasion.active = true;
  invasion.kind = kind;
  invasion.kills = 0;
  invasion.targetKills =
    kind === 'goblin_army' || kind === 'pirate_invasion'
      ? 25
      : kind === 'solar_eclipse' ||
          kind === 'pumpkin_moon' ||
          kind === 'frost_moon'
        ? 22
        : 20;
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
    case 'solar_eclipse': {
      if (state.time.dayTime >= 0.6) {
        state.time.dayTime = 0.25;
        state.time.ambientLight = 0.35;
      }
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.75, 9);
      callbacks?.onStatusMessage?.(
        '日食正在发生！黑日遮蔽了苍穹，击退 22 只日食魔物！',
      );
      break;
    }
    case 'pirate_invasion': {
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.7, 8);
      callbacks?.onStatusMessage?.(
        '海盗正从东方逼近！击退 25 名海盗入侵者！',
      );
      break;
    }
    case 'pumpkin_moon': {
      if (state.time.dayTime < 0.65) {
        state.time.dayTime = 0.72;
        state.time.ambientLight = 0.2;
      }
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.8, 10);
      callbacks?.onStatusMessage?.(
        '南瓜月正在升起……万圣节的恐怖军团降临！击退 22 只南瓜月魔物！',
      );
      break;
    }
    case 'frost_moon': {
      if (state.time.dayTime < 0.65) {
        state.time.dayTime = 0.72;
        state.time.ambientLight = 0.2;
      }
      callbacks?.onBossRoar?.();
      callbacks?.onScreenShake?.(0.8, 10);
      callbacks?.onStatusMessage?.(
        '霜月正在升起……极寒的冬夜狂潮来袭！击退 22 只霜月魔物！',
      );
      break;
    }
  }

  // The opening wave appears immediately so the event never feels delayed.
  spawnWaveEnemy(state, kind, callbacks);
  spawnWaveEnemy(state, kind, callbacks);

  return true;
}

/**
 * Rolls a natural day-night world event. Dawn may bring a solar eclipse or
 * pirate invasion in Hardmode (or a goblin army early on); dusk may bring a
 * blood moon (and the Halloween / Christmas moons in Hardmode).
 */
export function rollNaturalWorldEvent(
  state: GameState,
  transition: 'dawn' | 'dusk',
  roll = Math.random(),
): InvasionKind | null {
  if (
    state.player.dead ||
    state.invasion?.active ||
    state.boss.active ||
    state.wormBoss?.active ||
    state.wallBoss?.active ||
    state.kingSlime?.active ||
    state.skeletron?.active ||
    state.twinsBoss?.active ||
    state.destroyerBoss?.active ||
    state.skeletronPrime?.active ||
    state.moonLord?.active ||
    state.queenBee?.active ||
    state.plantera?.active ||
    isAnyExtraBossActive(state)
  ) {
    return null;
  }

  if (transition === 'dusk') {
    const dayCount = state.time.dayCount ?? 1;
    if (
      dayCount < 2 &&
      state.player.maxHp < 120 &&
      state.hardmodeUnlocked !== true
    ) {
      return null;
    }
    if (state.hardmodeUnlocked === true) {
      if (roll < 0.14) return 'blood_moon';
      if (roll < 0.24) return 'pumpkin_moon';
      if (roll < 0.32) return 'frost_moon';
      return null;
    }
    return roll < 0.16 ? 'blood_moon' : null;
  }

  if (state.hardmodeUnlocked === true) {
    if (roll < 0.18) return 'solar_eclipse';
    if (roll < 0.3) return 'pirate_invasion';
    return null;
  }
  if ((state.time.dayCount ?? 1) >= 3 && roll < 0.1) return 'goblin_army';
  return null;
}

export function triggerNaturalWorldEvent(
  state: GameState,
  transition: 'dawn' | 'dusk',
  callbacks?: BossCallbacks,
  roll = Math.random(),
): InvasionKind | null {
  const chosen = rollNaturalWorldEvent(state, transition, roll);
  if (!chosen) {
    return null;
  }
  const started = startInvasion(state, chosen, callbacks, {
    consumeItem: false,
  });
  return started ? chosen : null;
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
    case 'solar_eclipse':
      return {
        coins: 550,
        drops: [
          { itemId: 'broken_hero_sword', count: 1 },
          { itemId: 'death_sickle', count: 1 },
          { itemId: 'healing_potion', count: 5 },
        ],
        message:
          '日食已消散！你获得了传奇神器「死神镰刀」与「断裂英雄剑」！',
      };
    case 'pirate_invasion':
      return {
        coins: 650,
        drops: [
          { itemId: 'cutlass', count: 1 },
          { itemId: 'healing_potion', count: 5 },
        ],
        message: '海盗入侵已被击退！你获得了极速传奇「海盗弯刀」！',
      };
    case 'pumpkin_moon':
      return {
        coins: 750,
        drops: [
          { itemId: 'horseman_blade', count: 1 },
          { itemId: 'healing_potion', count: 6 },
        ],
        message: '南瓜月已平息！你获得了传奇「无头骑士剑」！',
      };
    case 'frost_moon':
      return {
        coins: 800,
        drops: [
          { itemId: 'blizzard_staff', count: 1 },
          { itemId: 'healing_potion', count: 6 },
        ],
        message: '霜月已消退！你获得了传奇「暴雪法杖」！',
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

    case 'solar_eclipse': {
      // Eerie charcoal-amber twilight wash.
      const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
      wash.addColorStop(0, 'rgba(24, 18, 10, 0.55)');
      wash.addColorStop(0.45, 'rgba(64, 42, 16, 0.38)');
      wash.addColorStop(0.78, 'rgba(120, 72, 20, 0.24)');
      wash.addColorStop(1, 'rgba(30, 20, 8, 0.32)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, viewWidth, viewHeight);

      // Faint daytime stars twinkling through the unnatural dark.
      for (let i = 0; i < 34; i += 1) {
        const sx = (i * 113 + 41) % Math.max(1, viewWidth);
        const sy = (i * 67 + 23) % Math.max(1, Math.floor(viewHeight * 0.52));
        const twinkle = 0.25 + 0.6 * Math.abs(Math.sin(now * 1.4 + i * 0.9));
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = i % 4 === 0 ? '#fde68a' : '#e2e8f0';
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;

      const sunX = viewWidth * 0.56;
      const sunY = viewHeight * 0.17;
      const pulse = 0.5 + 0.5 * Math.sin(now * 1.8);

      // Blazing orange-gold corona.
      const corona = ctx.createRadialGradient(
        sunX,
        sunY,
        30,
        sunX,
        sunY,
        96,
      );
      corona.addColorStop(0, `rgba(253, 224, 71, ${0.5 + pulse * 0.18})`);
      corona.addColorStop(0.32, `rgba(251, 146, 60, ${0.3 + pulse * 0.12})`);
      corona.addColorStop(0.68, 'rgba(180, 83, 9, 0.12)');
      corona.addColorStop(1, 'rgba(120, 53, 15, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 96, 0, Math.PI * 2);
      ctx.fill();

      // Spiky coronal streamers.
      ctx.strokeStyle = `rgba(253, 186, 116, ${0.35 + pulse * 0.25})`;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 14; i += 1) {
        const angle = (i / 14) * Math.PI * 2 + now * 0.08;
        const inner = 34;
        const outer = 44 + ((i * 7) % 18) + pulse * 8;
        ctx.beginPath();
        ctx.moveTo(sunX + Math.cos(angle) * inner, sunY + Math.sin(angle) * inner);
        ctx.lineTo(sunX + Math.cos(angle) * outer, sunY + Math.sin(angle) * outer);
        ctx.stroke();
      }

      // Pitch-black eclipsed disc.
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 31, 0, Math.PI * 2);
      ctx.fill();

      // Golden ring of light at the rim (diamond-ring flare).
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.7 + pulse * 0.3})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 32.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 35.5, 0, Math.PI * 2);
      ctx.stroke();

      const flare = ctx.createRadialGradient(
        sunX - 30,
        sunY - 22,
        0,
        sunX - 30,
        sunY - 22,
        16,
      );
      flare.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      flare.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(sunX - 30, sunY - 22, 16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'pirate_invasion': {
      // Salty ocean haze rolling in from the east.
      const horizon = viewHeight * 0.5;
      const haze = ctx.createLinearGradient(0, horizon * 0.55, 0, viewHeight);
      haze.addColorStop(0, 'rgba(14, 116, 144, 0.02)');
      haze.addColorStop(0.5, 'rgba(8, 145, 178, 0.12)');
      haze.addColorStop(0.8, 'rgba(15, 118, 110, 0.2)');
      haze.addColorStop(1, 'rgba(12, 74, 110, 0.14)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizon * 0.55, viewWidth, viewHeight - horizon * 0.55);

      // Two distant pirate galleons gliding along the horizon.
      for (let i = 0; i < 2; i += 1) {
        const scale = i === 0 ? 1 : 0.72;
        const speed = 9 + i * 5;
        const span = viewWidth + 320;
        const gx = ((now * speed + i * 430) % span) - 160;
        const gy =
          viewHeight * (0.56 + i * 0.06) +
          Math.sin(now * 1.2 + i * 2.1) * 2.5;

        ctx.save();
        ctx.translate(gx, gy);
        ctx.scale(scale, scale);

        // Dark wooden hull silhouette.
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.lineTo(42, 0);
        ctx.lineTo(32, 12);
        ctx.lineTo(-30, 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(-38, -3, 76, 3.5);

        // Three masts.
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.lineWidth = 2;
        for (let m = -1; m <= 1; m += 1) {
          const mx = m * 22;
          ctx.beginPath();
          ctx.moveTo(mx, -2);
          ctx.lineTo(mx, -54 + Math.abs(m) * 8);
          ctx.stroke();
        }

        // Tattered dark sails.
        ctx.fillStyle = 'rgba(30, 41, 59, 0.62)';
        for (let m = -1; m <= 1; m += 1) {
          const mx = m * 22;
          const top = -50 + Math.abs(m) * 8;
          ctx.beginPath();
          ctx.moveTo(mx - 13, top + 6);
          ctx.quadraticCurveTo(mx, top - 4, mx + 13, top + 8);
          ctx.lineTo(mx + 10, top + 27);
          ctx.lineTo(mx + 2, top + 22);
          ctx.lineTo(mx - 5, top + 28);
          ctx.lineTo(mx - 11, top + 24);
          ctx.closePath();
          ctx.fill();
        }

        // Tattered black Jolly Roger flag.
        const flagWave = Math.sin(now * 4 + i) * 2;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
        ctx.beginPath();
        ctx.moveTo(22, -58);
        ctx.lineTo(37, -55 + flagWave);
        ctx.lineTo(33, -51 + flagWave * 0.6);
        ctx.lineTo(38, -49 + flagWave);
        ctx.lineTo(22, -48);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.beginPath();
        ctx.arc(27, -53.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(26, -52, 2, 1.2);

        // Occasional distant cannon muzzle flash.
        const flashPhase = Math.sin(now * 2.3 + i * 3.7);
        if (flashPhase > 0.94) {
          const flash = (flashPhase - 0.94) / 0.06;
          const muzzleX = 34;
          const muzzleY = 4;
          const flashGlow = ctx.createRadialGradient(
            muzzleX,
            muzzleY,
            0,
            muzzleX,
            muzzleY,
            18 * flash,
          );
          flashGlow.addColorStop(0, `rgba(254, 240, 138, ${0.9 * flash})`);
          flashGlow.addColorStop(0.4, `rgba(251, 146, 60, ${0.55 * flash})`);
          flashGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = flashGlow;
          ctx.beginPath();
          ctx.arc(muzzleX, muzzleY, 18 * flash, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 255, 255, ${0.8 * flash})`;
          ctx.fillRect(muzzleX, muzzleY - 1, 8 * flash, 2);
        }

        ctx.restore();
      }

      // Salt spray flecks drifting across the haze.
      ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
      for (let i = 0; i < 18; i += 1) {
        const sx = (i * 137 + now * (14 + i)) % (viewWidth + 40);
        const sy = viewHeight * 0.58 + ((i * 37) % Math.max(1, Math.floor(viewHeight * 0.3)));
        ctx.fillRect(sx - 20, sy, 1.6, 1.6);
      }
      break;
    }

    case 'pumpkin_moon': {
      // Halloween amber-violet night sky wash.
      const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
      wash.addColorStop(0, 'rgba(46, 16, 60, 0.45)');
      wash.addColorStop(0.45, 'rgba(88, 28, 20, 0.32)');
      wash.addColorStop(0.75, 'rgba(146, 64, 14, 0.18)');
      wash.addColorStop(1, 'rgba(30, 12, 40, 0.22)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, viewWidth, viewHeight);

      const moonX = viewWidth * 0.74;
      const moonY = viewHeight * 0.18;
      const pulse = 0.5 + 0.5 * Math.sin(now * 2);

      // Huge glowing pumpkin moon aura.
      const aura = ctx.createRadialGradient(
        moonX,
        moonY,
        30,
        moonX,
        moonY,
        120,
      );
      aura.addColorStop(0, `rgba(254, 240, 138, ${0.35 + pulse * 0.12})`);
      aura.addColorStop(0.4, `rgba(249, 115, 22, ${0.24 + pulse * 0.1})`);
      aura.addColorStop(1, 'rgba(124, 45, 18, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 120, 0, Math.PI * 2);
      ctx.fill();

      // Pumpkin body.
      const body = ctx.createRadialGradient(
        moonX - 12,
        moonY - 10,
        4,
        moonX,
        moonY,
        40,
      );
      body.addColorStop(0, '#fdba74');
      body.addColorStop(0.4, '#f97316');
      body.addColorStop(0.8, '#c2410c');
      body.addColorStop(1, '#7c2d12');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(moonX, moonY, 42, 36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vertical pumpkin ridges.
      ctx.strokeStyle = 'rgba(124, 45, 18, 0.5)';
      ctx.lineWidth = 1.4;
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.ellipse(moonX, moonY, 8 + Math.abs(i) * 8, 35, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Curly stem.
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(moonX + 2, moonY - 33);
      ctx.quadraticCurveTo(moonX + 10, moonY - 45, moonX + 2, moonY - 48);
      ctx.stroke();

      // Glowing triangular eyes.
      ctx.shadowColor = '#fef08a';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(moonX - 22, moonY - 10);
      ctx.lineTo(moonX - 6, moonY - 10);
      ctx.lineTo(moonX - 14, moonY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(moonX + 6, moonY - 10);
      ctx.lineTo(moonX + 22, moonY - 10);
      ctx.lineTo(moonX + 14, moonY + 2);
      ctx.closePath();
      ctx.fill();

      // Jagged grin.
      ctx.beginPath();
      ctx.moveTo(moonX - 24, moonY + 11);
      ctx.lineTo(moonX - 16, moonY + 19);
      ctx.lineTo(moonX - 8, moonY + 12);
      ctx.lineTo(moonX, moonY + 21);
      ctx.lineTo(moonX + 8, moonY + 12);
      ctx.lineTo(moonX + 16, moonY + 19);
      ctx.lineTo(moonX + 24, moonY + 11);
      ctx.lineTo(moonX + 18, moonY + 27);
      ctx.lineTo(moonX + 6, moonY + 24);
      ctx.lineTo(moonX - 6, moonY + 27);
      ctx.lineTo(moonX - 18, moonY + 24);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      // Drifting orange embers.
      for (let i = 0; i < 24; i += 1) {
        const ex = (i * 91 + now * (10 + (i % 5) * 4)) % (viewWidth + 60) - 30;
        const ey =
          viewHeight * 0.35 +
          ((now * (8 + (i % 3) * 5) + i * 47) % Math.max(1, Math.floor(viewHeight * 0.55)));
        const flicker = 0.35 + 0.65 * Math.abs(Math.sin(now * 3 + i));
        ctx.globalAlpha = flicker;
        ctx.fillStyle = i % 3 === 0 ? '#fde047' : '#fb923c';
        ctx.fillRect(ex, ey, 2, 2);
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'frost_moon': {
      // Arctic night wash.
      const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
      wash.addColorStop(0, 'rgba(8, 47, 73, 0.42)');
      wash.addColorStop(0.5, 'rgba(12, 74, 110, 0.24)');
      wash.addColorStop(1, 'rgba(224, 242, 254, 0.08)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, viewWidth, viewHeight);

      // Cyan-blue aurora curtains.
      for (let band = 0; band < 4; band += 1) {
        const phase = now * (0.4 + band * 0.13) + band * 1.9;
        const topY = viewHeight * (0.04 + band * 0.035);
        const curtain = ctx.createLinearGradient(0, topY, 0, topY + 120);
        curtain.addColorStop(
          0,
          band % 2 === 0
            ? 'rgba(103, 232, 249, 0.22)'
            : 'rgba(96, 165, 250, 0.2)',
        );
        curtain.addColorStop(0.55, 'rgba(56, 189, 248, 0.12)');
        curtain.addColorStop(1, 'rgba(14, 116, 144, 0)');
        ctx.fillStyle = curtain;
        ctx.beginPath();
        ctx.moveTo(-20, topY);
        for (let x = -20; x <= viewWidth + 20; x += 34) {
          const y = topY + Math.sin(x * 0.01 + phase) * 16;
          ctx.lineTo(x, y);
        }
        for (let x = viewWidth + 20; x >= -20; x -= 34) {
          const y =
            topY +
            82 +
            Math.sin(x * 0.012 + phase * 0.8) * 22 +
            Math.cos(x * 0.006 + phase) * 8;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }

      const moonX = viewWidth * 0.74;
      const moonY = viewHeight * 0.16;
      const pulse = 0.5 + 0.5 * Math.sin(now * 1.7);

      // Icy halo.
      const halo = ctx.createRadialGradient(
        moonX,
        moonY,
        26,
        moonX,
        moonY,
        78,
      );
      halo.addColorStop(0, `rgba(224, 242, 254, ${0.32 + pulse * 0.12})`);
      halo.addColorStop(0.5, 'rgba(125, 211, 252, 0.18)');
      halo.addColorStop(1, 'rgba(2, 132, 199, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 78, 0, Math.PI * 2);
      ctx.fill();

      // Frost Moon disc.
      const disc = ctx.createRadialGradient(
        moonX - 10,
        moonY - 12,
        3,
        moonX,
        moonY,
        34,
      );
      disc.addColorStop(0, '#f0f9ff');
      disc.addColorStop(0.55, '#bae6fd');
      disc.addColorStop(1, '#0284c7');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(240, 249, 255, ${0.5 + pulse * 0.3})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 35.5, 0, Math.PI * 2);
      ctx.stroke();

      // Cute snowman face: coal eyes, carrot nose, dotted smile.
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.arc(moonX - 10, moonY - 8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(moonX + 10, moonY - 8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(moonX - 1, moonY - 1);
      ctx.lineTo(moonX + 12, moonY + 4);
      ctx.lineTo(moonX - 1, moonY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 5; i += 1) {
        const angle = Math.PI * 0.2 + (i / 4) * Math.PI * 0.6;
        const sx = moonX + Math.cos(angle) * 13;
        const sy = moonY + 6 + Math.sin(angle) * 7;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 1.2, sy + 1.2);
      }
      ctx.stroke();

      // Gentle sparkling pixel snowflakes.
      for (let i = 0; i < 42; i += 1) {
        const sx =
          (i * 103 + Math.sin(now * 0.6 + i) * 18 + now * (6 + (i % 4) * 3)) %
            (viewWidth + 40) -
          20;
        const sy = (i * 53 + now * (12 + (i % 5) * 4)) % (viewHeight + 20);
        const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(now * 2 + i * 1.3));
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = i % 3 === 0 ? '#f0f9ff' : '#bae6fd';
        if (i % 4 === 0) {
          ctx.fillRect(sx - 1.5, sy, 3.5, 1);
          ctx.fillRect(sx, sy - 1.5, 1, 3.5);
        } else {
          ctx.fillRect(sx, sy, 1.6, 1.6);
        }
      }
      ctx.globalAlpha = 1;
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

function drawVampire(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const hover = Math.sin(now * 3.6 + enemy.id) * 1.4;
  const flap = 0.75 + 0.35 * Math.sin(now * 7 + enemy.id);
  ctx.translate(0, hover);

  // Broad bat-winged crimson cape.
  ctx.fillStyle = '#4c0519';
  ctx.beginPath();
  ctx.moveTo(-3, -20);
  ctx.lineTo(-20 * flap, -24);
  ctx.lineTo(-15 * flap, -18);
  ctx.lineTo(-22 * flap, -14);
  ctx.lineTo(-12, -8);
  ctx.lineTo(-3, -11);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3, -20);
  ctx.lineTo(20 * flap, -24);
  ctx.lineTo(15 * flap, -18);
  ctx.lineTo(22 * flap, -14);
  ctx.lineTo(12, -8);
  ctx.lineTo(3, -11);
  ctx.closePath();
  ctx.fill();

  // Crimson wing membrane ribs.
  ctx.strokeStyle = 'rgba(190, 18, 60, 0.7)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    const reach = 22 - i * 4;
    ctx.beginPath();
    ctx.moveTo(-3, -18 + i * 2);
    ctx.lineTo(-reach * flap, -22 + i * 4);
    ctx.moveTo(3, -18 + i * 2);
    ctx.lineTo(reach * flap, -22 + i * 4);
    ctx.stroke();
  }

  // Dark inner cape / body.
  const body = ctx.createLinearGradient(0, -22, 0, -4);
  body.addColorStop(0, '#881337');
  body.addColorStop(0.5, '#3f0d1c');
  body.addColorStop(1, '#1c0a10');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-6, -20);
  ctx.lineTo(6, -20);
  ctx.lineTo(8, -8);
  ctx.lineTo(3, -4);
  ctx.lineTo(0, -7);
  ctx.lineTo(-3, -4);
  ctx.lineTo(-8, -8);
  ctx.closePath();
  ctx.fill();

  // High popped collar.
  ctx.fillStyle = '#be123c';
  ctx.beginPath();
  ctx.moveTo(-7, -20);
  ctx.lineTo(-11, -26);
  ctx.lineTo(-4, -22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7, -20);
  ctx.lineTo(11, -26);
  ctx.lineTo(4, -22);
  ctx.closePath();
  ctx.fill();

  // Pale gaunt face.
  const face = ctx.createRadialGradient(-1.5, -23, 1, 0, -21, 6);
  face.addColorStop(0, '#f5e6e0');
  face.addColorStop(0.7, '#cbb3ad');
  face.addColorStop(1, '#8a6f6b');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.ellipse(0, -21, 5.2, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Slicked widow's-peak hair.
  ctx.fillStyle = '#111014';
  ctx.beginPath();
  ctx.moveTo(-5.5, -23);
  ctx.lineTo(0, -27);
  ctx.lineTo(5.5, -23);
  ctx.lineTo(2.6, -24.4);
  ctx.lineTo(0, -22.4);
  ctx.lineTo(-2.6, -24.4);
  ctx.closePath();
  ctx.fill();

  // Glowing red eyes.
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ff2d2d';
  ctx.fillRect(-3.2, -22.6, 2, 1.7);
  ctx.fillRect(1.2, -22.6, 2, 1.7);
  ctx.shadowBlur = 0;

  // Fangs and smirk.
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-1.6, -17.6);
  ctx.lineTo(-1.1, -15.4);
  ctx.lineTo(-0.6, -17.6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0.6, -17.6);
  ctx.lineTo(1.1, -15.4);
  ctx.lineTo(1.6, -17.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-2, -18.4);
  ctx.lineTo(2, -18.8);
  ctx.stroke();

  ctx.restore();
}

function drawReaper(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const hover = Math.sin(now * 2.6 + enemy.id) * 2.2;
  const sway = Math.sin(now * 2 + enemy.id) * 1.5;
  ctx.translate(0, hover);

  // Tattered floating black cloak.
  const cloak = ctx.createLinearGradient(0, -30, 0, 2);
  cloak.addColorStop(0, '#1e1b2e');
  cloak.addColorStop(0.55, '#0f0d1a');
  cloak.addColorStop(1, '#05040a');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(9, -21);
  ctx.lineTo(12 + sway, -2);
  ctx.lineTo(7, -8);
  ctx.lineTo(5, 3);
  ctx.lineTo(1, -5);
  ctx.lineTo(-2, 2);
  ctx.lineTo(-5, -6);
  ctx.lineTo(-9, 4);
  ctx.lineTo(-12 + sway, -4);
  ctx.lineTo(-9, -21);
  ctx.closePath();
  ctx.fill();

  // Hood cavity.
  ctx.fillStyle = '#07060c';
  ctx.beginPath();
  ctx.ellipse(0, -22, 7, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hood rim.
  ctx.strokeStyle = 'rgba(82, 82, 91, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, -22, 7.6, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();

  // Glowing green / purple eyes deep in the hood.
  ctx.shadowBlur = 9;
  ctx.shadowColor = '#4ade80';
  ctx.fillStyle = '#86efac';
  ctx.fillRect(-3.4, -24, 2.4, 1.7);
  ctx.shadowColor = '#a855f7';
  ctx.fillStyle = '#d8b4fe';
  ctx.fillRect(1, -24, 2.4, 1.7);
  ctx.shadowBlur = 0;

  // Skeletal hands.
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -16);
  ctx.lineTo(-11, -12);
  ctx.moveTo(7, -19);
  ctx.lineTo(12, -22);
  ctx.stroke();

  // Long scythe shaft.
  ctx.save();
  ctx.translate(11, -18);
  ctx.rotate(-0.35 + Math.sin(now * 1.8 + enemy.id) * 0.04);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, 26);
  ctx.lineTo(8, -28);
  ctx.stroke();

  // Curved metallic blade.
  const blade = ctx.createLinearGradient(0, -34, 0, -20);
  blade.addColorStop(0, '#f8fafc');
  blade.addColorStop(0.5, '#cbd5e1');
  blade.addColorStop(1, '#475569');
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(8, -28);
  ctx.quadraticCurveTo(24, -36, 30, -24);
  ctx.quadraticCurveTo(20, -29, 9, -24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(9, -28);
  ctx.quadraticCurveTo(23, -33, 29, -25);
  ctx.stroke();
  ctx.restore();

  // Purple soul wisps rising from the cloak hem.
  ctx.fillStyle = 'rgba(168, 85, 247, 0.55)';
  for (let i = 0; i < 3; i += 1) {
    const wy = ((now * 18 + i * 9) % 26) - 8;
    const wx = -6 + i * 5 + Math.sin(now * 2 + i) * 2;
    ctx.fillRect(wx, -wy, 1.5, 1.5);
  }

  ctx.restore();
}

function drawMothron(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
  ctx.scale(enemy.facing, 1);

  const flap = 0.72 + 0.32 * Math.sin(now * 8 + enemy.id);
  const hover = Math.sin(now * 3 + enemy.id) * 1.6;
  ctx.translate(0, hover);

  // Huge brown-gold wings.
  for (const dir of [-1, 1] as const) {
    const wing = ctx.createLinearGradient(0, -8, dir * 18, 10);
    wing.addColorStop(0, '#a16207');
    wing.addColorStop(0.5, '#854d0e');
    wing.addColorStop(1, '#422006');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(dir * 2, -6);
    ctx.quadraticCurveTo(
      dir * 16 * flap,
      -16 * flap,
      dir * 19 * flap,
      -2,
    );
    ctx.quadraticCurveTo(
      dir * 15 * flap,
      4,
      dir * 16 * flap,
      11,
    );
    ctx.quadraticCurveTo(dir * 8, 8, dir * 3, 5);
    ctx.closePath();
    ctx.fill();

    // Wing pattern rings.
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(
      dir * 10 * flap,
      0,
      5,
      6,
      dir * 0.35,
      Math.PI * 0.2,
      Math.PI * 1.8,
    );
    ctx.stroke();
    ctx.fillStyle = 'rgba(69, 26, 3, 0.65)';
    ctx.beginPath();
    ctx.arc(dir * 11 * flap, 1, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.5)';
    ctx.beginPath();
    ctx.arc(dir * 11 * flap, 1, 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Furry brown-gold thorax.
  const body = ctx.createLinearGradient(0, -10, 0, 10);
  body.addColorStop(0, '#d97706');
  body.addColorStop(0.55, '#92400e');
  body.addColorStop(1, '#451a03');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Segment stripes.
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.45)';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-4.6, i * 3.4);
    ctx.lineTo(4.6, i * 3.4);
    ctx.stroke();
  }

  // Head.
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(0, -10, 5, 0, Math.PI * 2);
  ctx.fill();

  // Feathered antennae.
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-2, -14);
  ctx.quadraticCurveTo(-9, -20, -6, -23);
  ctx.moveTo(2, -14);
  ctx.quadraticCurveTo(9, -20, 6, -23);
  ctx.stroke();

  // Glowing crimson eyes.
  ctx.shadowColor = '#dc2626';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ff3b3b';
  ctx.beginPath();
  ctx.arc(-2.2, -10.5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(2.2, -10.5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Proboscis.
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.quadraticCurveTo(1.5, -3, 0, 1);
  ctx.stroke();

  ctx.restore();
}

function drawPirateCorsair(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const swagger = Math.sin(now * 4 + enemy.id) * 0.6;

  // Boots.
  ctx.fillStyle = '#292524';
  ctx.fillRect(-5, -7, 4, 7);
  ctx.fillRect(1, -7, 4, 7);
  ctx.fillStyle = '#111014';
  ctx.fillRect(-6, -1, 6, 2);
  ctx.fillRect(0, -1, 6, 2);

  // Striped sailor shirt.
  ctx.fillStyle = '#e7e5e4';
  ctx.beginPath();
  ctx.moveTo(-6, -21 + swagger);
  ctx.lineTo(6, -21 + swagger);
  ctx.lineTo(6, -7);
  ctx.lineTo(-6, -7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-6, -19 + i * 3.4);
    ctx.lineTo(6, -19 + i * 3.4);
    ctx.stroke();
  }

  // Belt and buckle.
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-6, -11, 12, 3);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-1.5, -11, 3, 3);

  // Arms.
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, -19 + swagger);
  ctx.lineTo(-8, -12);
  ctx.moveTo(5, -19 + swagger);
  ctx.lineTo(9, -14 + swagger);
  ctx.stroke();

  // Head + red bandana.
  const skin = ctx.createRadialGradient(-1, -25, 1, 0, -24, 6);
  skin.addColorStop(0, '#fcd9b6');
  skin.addColorStop(1, '#c98c5c');
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -24 + swagger, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(-5.4, -26 + swagger);
  ctx.quadraticCurveTo(0, -33 + swagger, 5.4, -26 + swagger);
  ctx.lineTo(5, -24 + swagger);
  ctx.quadraticCurveTo(0, -28 + swagger, -5, -24 + swagger);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5, -25 + swagger);
  ctx.lineTo(10, -22 + swagger);
  ctx.lineTo(7, -20 + swagger);
  ctx.closePath();
  ctx.fill();

  // Eyes / eyepatch strap.
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-3.4, -25 + swagger, 2, 1.8);
  ctx.fillRect(1.2, -25 + swagger, 2, 1.8);
  ctx.strokeStyle = '#111014';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -26 + swagger);
  ctx.lineTo(2, -23 + swagger);
  ctx.stroke();
  ctx.fillStyle = '#111014';
  ctx.fillRect(1, -26 + swagger, 3.4, 3);

  // Gleaming curved cutlass in the forward hand.
  ctx.save();
  ctx.translate(9, -14 + swagger);
  ctx.rotate(-0.45 + Math.sin(now * 3 + enemy.id) * 0.08);
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 6);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-3, -1, 6, 1.5);
  const cutlass = ctx.createLinearGradient(0, -18, 0, -2);
  cutlass.addColorStop(0, '#ffffff');
  cutlass.addColorStop(0.45, '#cbd5e1');
  cutlass.addColorStop(1, '#64748b');
  ctx.fillStyle = cutlass;
  ctx.beginPath();
  ctx.moveTo(-1, -2);
  ctx.quadraticCurveTo(2, -10, 8, -17);
  ctx.quadraticCurveTo(7, -9, 1.5, -1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.quadraticCurveTo(4, -10, 7.5, -16);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawPirateCaptain(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const breathe = Math.sin(now * 2.6 + enemy.id) * 0.5;

  // Boots.
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(-6, -8, 5, 8);
  ctx.fillRect(1, -8, 5, 8);
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(-8, -1, 7, 2);
  ctx.fillRect(1, -1, 7, 2);

  // Long crimson coat.
  const coat = ctx.createLinearGradient(0, -24, 0, -6);
  coat.addColorStop(0, '#dc2626');
  coat.addColorStop(0.55, '#991b1b');
  coat.addColorStop(1, '#450a0a');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-7, -23 + breathe);
  ctx.lineTo(7, -23 + breathe);
  ctx.lineTo(9, -7);
  ctx.lineTo(4, -10);
  ctx.lineTo(0, -6);
  ctx.lineTo(-4, -10);
  ctx.lineTo(-9, -7);
  ctx.closePath();
  ctx.fill();

  // Gold trim.
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-5, -22 + breathe);
  ctx.lineTo(0, -12);
  ctx.lineTo(5, -22 + breathe);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(0, -20 + i * 4, 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // White cravat.
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-3, -24 + breathe);
  ctx.lineTo(3, -24 + breathe);
  ctx.lineTo(0, -18 + breathe);
  ctx.closePath();
  ctx.fill();

  // Arms.
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -21 + breathe);
  ctx.lineTo(-10, -14);
  ctx.moveTo(6, -21 + breathe);
  ctx.lineTo(11, -16 + breathe);
  ctx.stroke();

  // Head.
  const skin = ctx.createRadialGradient(-1, -29, 1, 0, -28, 6);
  skin.addColorStop(0, '#fcd9b6');
  skin.addColorStop(1, '#b97b4f');
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -28 + breathe, 5.4, 0, Math.PI * 2);
  ctx.fill();

  // Bushy dark beard.
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.moveTo(-5, -27 + breathe);
  ctx.quadraticCurveTo(0, -18 + breathe, 5, -27 + breathe);
  ctx.lineTo(3, -29 + breathe);
  ctx.lineTo(-3, -29 + breathe);
  ctx.closePath();
  ctx.fill();

  // Eyes and angry brow.
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-3.4, -30 + breathe, 2, 1.7);
  ctx.fillRect(1.4, -30 + breathe, 2, 1.7);
  ctx.strokeStyle = '#111014';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4, -31 + breathe);
  ctx.lineTo(-1, -32 + breathe);
  ctx.moveTo(1, -32 + breathe);
  ctx.lineTo(4, -31 + breathe);
  ctx.stroke();

  // Grand bicorne hat with gold trim.
  ctx.fillStyle = '#0c0a09';
  ctx.beginPath();
  ctx.moveTo(-11, -33 + breathe);
  ctx.quadraticCurveTo(0, -42 + breathe, 11, -33 + breathe);
  ctx.quadraticCurveTo(0, -37 + breathe, -11, -33 + breathe);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-10, -33.5 + breathe);
  ctx.quadraticCurveTo(0, -40 + breathe, 10, -33.5 + breathe);
  ctx.stroke();
  // Skull-and-crossbones hat badge.
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, -36 + breathe, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-2.6, -35 + breathe, 5.2, 1);
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(-0.9, -36.8 + breathe, 0.8, 0.8);
  ctx.fillRect(0.3, -36.8 + breathe, 0.8, 0.8);

  // Brass hand cannon.
  ctx.save();
  ctx.translate(11, -16 + breathe);
  ctx.rotate(-0.12 + Math.sin(now * 2.4 + enemy.id) * 0.06);
  const brass = ctx.createLinearGradient(0, -3, 0, 4);
  brass.addColorStop(0, '#fde68a');
  brass.addColorStop(0.5, '#d97706');
  brass.addColorStop(1, '#78350f');
  ctx.fillStyle = brass;
  ctx.fillRect(-1, -3, 16, 5);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-2, -1, 5, 7);
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.arc(15, -0.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(15, -0.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawScarecrow(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const sway = Math.sin(now * 2.8 + enemy.id) * 1.1;

  // Wooden stake legs.
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-3, -9);
  ctx.lineTo(-5, -1);
  ctx.moveTo(3, -9);
  ctx.lineTo(5, -1);
  ctx.stroke();
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-7, -1, 5, 1.6);
  ctx.fillRect(2, -1, 5, 1.6);

  // Tattered patchwork shirt.
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.moveTo(-7, -22 + sway);
  ctx.lineTo(7, -22 + sway);
  ctx.lineTo(8, -9);
  ctx.lineTo(5, -12);
  ctx.lineTo(3, -8);
  ctx.lineTo(0, -12);
  ctx.lineTo(-3, -8);
  ctx.lineTo(-5, -12);
  ctx.lineTo(-8, -9);
  ctx.closePath();
  ctx.fill();

  // Patches.
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(-6, -19 + sway, 4, 4);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(2, -16, 4, 4);
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.7)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-6, -17 + sway);
  ctx.lineTo(-2, -17 + sway);
  ctx.moveTo(2, -14);
  ctx.lineTo(6, -14);
  ctx.stroke();

  // Crossbar arms with straw.
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-13, -21 + sway);
  ctx.lineTo(13, -21 + sway);
  ctx.stroke();
  ctx.fillStyle = '#eab308';
  for (const dir of [-1, 1] as const) {
    for (let i = 0; i < 4; i += 1) {
      const jx = dir * (14 + (i % 2) * 2);
      const jy = -21 + sway + (i - 1.5) * 1.6;
      ctx.beginPath();
      ctx.moveTo(dir * 12, -21 + sway);
      ctx.lineTo(jx, jy);
      ctx.lineTo(dir * 12.5, jy + 1);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Burlap sack head.
  const sack = ctx.createRadialGradient(-1.5, -28, 1, 0, -27, 6);
  sack.addColorStop(0, '#e7d3a1');
  sack.addColorStop(1, '#a68a5b');
  ctx.fillStyle = sack;
  ctx.beginPath();
  ctx.ellipse(0 + sway * 0.4, -27, 5.6, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-4.5, -28 + sway * 0.4);
  ctx.lineTo(4.5, -28 + sway * 0.4);
  ctx.moveTo(-5, -25 + sway * 0.4);
  ctx.lineTo(5, -25 + sway * 0.4);
  ctx.stroke();

  // Glowing orange eyes.
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 9;
  ctx.fillStyle = '#fdba74';
  ctx.beginPath();
  ctx.moveTo(-3.6, -29 + sway * 0.4);
  ctx.lineTo(-1.4, -29.4 + sway * 0.4);
  ctx.lineTo(-2.2, -27.4 + sway * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3.6, -29 + sway * 0.4);
  ctx.lineTo(1.4, -29.4 + sway * 0.4);
  ctx.lineTo(2.2, -27.4 + sway * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Stitched crooked smile.
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-3.6, -24 + sway * 0.4);
  ctx.lineTo(-1.6, -23 + sway * 0.4);
  ctx.lineTo(0.2, -24.2 + sway * 0.4);
  ctx.lineTo(2.2, -23 + sway * 0.4);
  ctx.lineTo(3.8, -24.2 + sway * 0.4);
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-2 + i * 2, -24.6 + sway * 0.4);
    ctx.lineTo(-1.4 + i * 2, -22.6 + sway * 0.4);
    ctx.stroke();
  }

  // Floppy straw hat.
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(0 + sway * 0.4, -31.5, 10, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.moveTo(-5, -32);
  ctx.lineTo(-3.4, -38);
  ctx.lineTo(3.6, -37.6);
  ctx.lineTo(5, -32);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4.6, -33.5);
  ctx.lineTo(4.6, -33.4);
  ctx.stroke();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-5.2 + i * 3.4, -31.6);
    ctx.lineTo(-6 + i * 3.6, -30);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPumpking(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const hover = Math.sin(now * 2.8 + enemy.id) * 3;
  const pulse = 0.5 + 0.5 * Math.sin(now * 3.2 + enemy.id);
  ctx.translate(0, hover);

  // Hooded mantle.
  const mantle = ctx.createLinearGradient(0, -26, 0, 0);
  mantle.addColorStop(0, '#4a044e');
  mantle.addColorStop(0.6, '#3b0764');
  mantle.addColorStop(1, '#1e1b2e');
  ctx.fillStyle = mantle;
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(12, -16);
  ctx.lineTo(15, -1);
  ctx.lineTo(8, -5);
  ctx.lineTo(4, 1);
  ctx.lineTo(0, -4);
  ctx.lineTo(-4, 1);
  ctx.lineTo(-8, -5);
  ctx.lineTo(-15, -1);
  ctx.lineTo(-12, -16);
  ctx.closePath();
  ctx.fill();

  // Glowing fiery rim beneath the mantle.
  const rim = ctx.createRadialGradient(0, -2, 2, 0, -2, 22);
  rim.addColorStop(0, `rgba(249, 115, 22, ${0.3 + pulse * 0.2})`);
  rim.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.ellipse(0, -1, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Jack-o'-lantern head.
  const head = ctx.createRadialGradient(-3, -28, 2, 0, -26, 13);
  head.addColorStop(0, '#fdba74');
  head.addColorStop(0.45, '#f97316');
  head.addColorStop(0.85, '#c2410c');
  head.addColorStop(1, '#7c2d12');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.ellipse(0, -26, 13, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ridge lines.
  ctx.strokeStyle = 'rgba(124, 45, 18, 0.5)';
  ctx.lineWidth = 0.9;
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, -26, 3 + Math.abs(i) * 2.4, 11.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Stem.
  ctx.strokeStyle = '#365314';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(1, -37);
  ctx.quadraticCurveTo(5, -42, 0, -44);
  ctx.stroke();

  // Blazing carved eyes.
  ctx.shadowColor = '#fde047';
  ctx.shadowBlur = 12 + pulse * 6;
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(-8, -30);
  ctx.lineTo(-2, -30);
  ctx.lineTo(-5.5, -24.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -30);
  ctx.lineTo(2, -30);
  ctx.lineTo(5.5, -24.5);
  ctx.closePath();
  ctx.fill();

  // Jagged grin.
  ctx.beginPath();
  ctx.moveTo(-9, -21);
  ctx.lineTo(-5, -17.5);
  ctx.lineTo(-2.5, -21);
  ctx.lineTo(0, -17);
  ctx.lineTo(2.5, -21);
  ctx.lineTo(5, -17.5);
  ctx.lineTo(9, -21);
  ctx.lineTo(6, -14.5);
  ctx.lineTo(2, -16);
  ctx.lineTo(-2, -16);
  ctx.lineTo(-6, -14.5);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Twin glowing orange scythe blades at the sides.
  for (const dir of [-1, 1] as const) {
    ctx.save();
    ctx.translate(dir * 13, -14);
    ctx.scale(dir, 1);
    ctx.rotate(-0.25 + Math.sin(now * 2.2 + enemy.id + dir) * 0.08);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(4, -18);
    ctx.stroke();
    const blade = ctx.createLinearGradient(0, -26, 0, -14);
    blade.addColorStop(0, `rgba(254, 240, 138, ${0.85 + pulse * 0.15})`);
    blade.addColorStop(0.55, `rgba(249, 115, 22, ${0.7 + pulse * 0.2})`);
    blade.addColorStop(1, 'rgba(124, 45, 18, 0.2)');
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(4, -18);
    ctx.quadraticCurveTo(16, -27, 20, -16);
    ctx.quadraticCurveTo(12, -21, 4, -14);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = `rgba(254, 240, 138, ${0.6 + pulse * 0.3})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5, -18);
    ctx.quadraticCurveTo(15, -24, 19, -17);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // Rising embers.
  ctx.fillStyle = `rgba(253, 186, 116, ${0.45 + pulse * 0.35})`;
  for (let i = 0; i < 5; i += 1) {
    const ey = -8 - ((now * 16 + i * 7) % 24);
    const ex = Math.sin(now * 2 + i * 1.7) * (9 + i);
    ctx.fillRect(ex, ey, 1.5, 1.5);
  }

  ctx.restore();
}

function drawGingerbreadMan(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const stomp = Math.sin(now * 5 + enemy.id) * 0.7;

  // Cookie legs.
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-5, -8, 4, 8);
  ctx.fillRect(1, -8, 4, 8);

  // Cookie torso.
  const cookie = ctx.createLinearGradient(0, -20, 0, -6);
  cookie.addColorStop(0, '#d97706');
  cookie.addColorStop(0.55, '#b45309');
  cookie.addColorStop(1, '#78350f');
  ctx.fillStyle = cookie;
  ctx.fillRect(-6, -20 + stomp, 12, 14);

  // Stubby cookie arms.
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, -18 + stomp);
  ctx.lineTo(-10, -13 + stomp);
  ctx.moveTo(5, -18 + stomp);
  ctx.lineTo(10, -14 + stomp);
  ctx.stroke();

  // White icing trim around the edges.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-5.5, -19 + stomp);
  ctx.lineTo(-5.5, -7);
  ctx.moveTo(5.5, -19 + stomp);
  ctx.lineTo(5.5, -7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -12);
  ctx.quadraticCurveTo(-2, -10.5, 0, -12);
  ctx.quadraticCurveTo(2, -13.5, 4, -12);
  ctx.stroke();

  // Red gumdrop buttons.
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, -17 + i * 4 + stomp, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(-0.5, -17.6 + i * 4 + stomp, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Round cookie head.
  ctx.fillStyle = cookie;
  ctx.beginPath();
  ctx.arc(0, -25 + stomp, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.5)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(0, -25 + stomp, 6.4, 0, Math.PI * 2);
  ctx.stroke();

  // White icing hairline.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -25 + stomp, 5.6, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  // Angry brows and eyes.
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-4.6, -28.4 + stomp);
  ctx.lineTo(-1.4, -27.2 + stomp);
  ctx.moveTo(4.6, -28.4 + stomp);
  ctx.lineTo(1.4, -27.2 + stomp);
  ctx.stroke();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(-2.4, -26 + stomp, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(2.4, -26 + stomp, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-2.8, -26.6 + stomp, 0.7, 0.7);
  ctx.fillRect(2, -26.6 + stomp, 0.7, 0.7);

  // Icing smile.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2.8, -21.6 + stomp);
  ctx.quadraticCurveTo(0, -19.6 + stomp, 2.8, -21.6 + stomp);
  ctx.stroke();

  // Tiny candy cane sword in the forward hand.
  ctx.save();
  ctx.translate(10, -14 + stomp);
  ctx.rotate(-0.4);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(0, -12);
  ctx.quadraticCurveTo(0, -16, 4, -15);
  ctx.stroke();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-0.6, 0);
  ctx.lineTo(-0.6, -6);
  ctx.moveTo(-0.6, -9);
  ctx.lineTo(-0.6, -13);
  ctx.moveTo(1, -15.4);
  ctx.lineTo(3.2, -15.2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawIceQueen(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  now: number,
): void {
  ctx.save();
  ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height);
  ctx.scale(enemy.facing, 1);

  const hover = Math.sin(now * 2.4 + enemy.id) * 2.6;
  const pulse = 0.5 + 0.5 * Math.sin(now * 3 + enemy.id);
  ctx.translate(0, hover);

  // Translucent cyan crystal gown.
  const gown = ctx.createLinearGradient(0, -24, 0, 0);
  gown.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
  gown.addColorStop(0.4, 'rgba(125, 211, 252, 0.75)');
  gown.addColorStop(0.78, 'rgba(2, 132, 199, 0.6)');
  gown.addColorStop(1, 'rgba(8, 47, 73, 0.35)');
  ctx.fillStyle = gown;
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.lineTo(8, -15);
  ctx.lineTo(14, 0);
  ctx.lineTo(8, -4);
  ctx.lineTo(5, 2);
  ctx.lineTo(2, -5);
  ctx.lineTo(-2, 2);
  ctx.lineTo(-5, -5);
  ctx.lineTo(-8, 2);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-8, -15);
  ctx.closePath();
  ctx.fill();

  // Crystal facets.
  ctx.strokeStyle = 'rgba(240, 249, 255, 0.7)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(-6, -6);
  ctx.lineTo(0, -2);
  ctx.lineTo(6, -6);
  ctx.closePath();
  ctx.moveTo(-8, -14);
  ctx.lineTo(-11, -2);
  ctx.moveTo(8, -14);
  ctx.lineTo(11, -3);
  ctx.stroke();

  // Shoulder frost pauldrons.
  ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
  for (const dir of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(dir * 6, -23);
    ctx.lineTo(dir * 12, -26);
    ctx.lineTo(dir * 11, -19);
    ctx.lineTo(dir * 7, -19);
    ctx.closePath();
    ctx.fill();
  }

  // Slim arms.
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6, -21);
  ctx.lineTo(-11, -16);
  ctx.moveTo(6, -21);
  ctx.lineTo(11, -17 + Math.sin(now * 2 + enemy.id) * 1.5);
  ctx.stroke();

  // Pale blue face.
  const face = ctx.createRadialGradient(-1, -29, 1, 0, -28, 6);
  face.addColorStop(0, '#f0f9ff');
  face.addColorStop(0.7, '#bae6fd');
  face.addColorStop(1, '#38bdf8');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, -28, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Cold glowing eyes.
  ctx.shadowColor = '#7dd3fc';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(-3.2, -29.4, 2, 1.7);
  ctx.fillRect(1.2, -29.4, 2, 1.7);
  ctx.shadowBlur = 0;

  // Icy crown.
  ctx.fillStyle = 'rgba(224, 242, 254, 0.95)';
  ctx.beginPath();
  ctx.moveTo(-6, -32);
  ctx.lineTo(-5, -40);
  ctx.lineTo(-2.4, -34.5);
  ctx.lineTo(0, -42);
  ctx.lineTo(2.4, -34.5);
  ctx.lineTo(5, -40);
  ctx.lineTo(6, -32);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(0, -35, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting icicles.
  for (let i = 0; i < 4; i += 1) {
    const angle = now * 1.7 + (i * Math.PI * 2) / 4 + enemy.id;
    const ox = Math.cos(angle) * 17;
    const oy = -17 + Math.sin(angle) * 7;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle + Math.PI / 2);
    const icicle = ctx.createLinearGradient(0, -6, 0, 4);
    icicle.addColorStop(0, 'rgba(240, 249, 255, 0.95)');
    icicle.addColorStop(1, 'rgba(56, 189, 248, 0.5)');
    ctx.fillStyle = icicle;
    ctx.beginPath();
    ctx.moveTo(-2, -4);
    ctx.lineTo(2, -4);
    ctx.lineTo(0, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Frosty sparkles around the gown.
  ctx.fillStyle = `rgba(224, 242, 254, ${0.4 + pulse * 0.45})`;
  for (let i = 0; i < 5; i += 1) {
    const sx = Math.sin(now * 1.4 + i * 1.9) * (8 + i * 2.4);
    const sy = -6 + ((now * 12 + i * 6) % 20);
    ctx.fillRect(sx, -sy, 1.4, 1.4);
  }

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
    enemy.kind !== 'martian_saucer' &&
    enemy.kind !== 'vampire' &&
    enemy.kind !== 'reaper' &&
    enemy.kind !== 'mothron' &&
    enemy.kind !== 'pirate_corsair' &&
    enemy.kind !== 'pirate_captain' &&
    enemy.kind !== 'scarecrow' &&
    enemy.kind !== 'pumpking' &&
    enemy.kind !== 'gingerbread_man' &&
    enemy.kind !== 'ice_queen'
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
    case 'vampire':
      drawVampire(ctx, enemy, now);
      break;
    case 'reaper':
      drawReaper(ctx, enemy, now);
      break;
    case 'mothron':
      drawMothron(ctx, enemy, now);
      break;
    case 'pirate_corsair':
      drawPirateCorsair(ctx, enemy, now);
      break;
    case 'pirate_captain':
      drawPirateCaptain(ctx, enemy, now);
      break;
    case 'scarecrow':
      drawScarecrow(ctx, enemy, now);
      break;
    case 'pumpking':
      drawPumpking(ctx, enemy, now);
      break;
    case 'gingerbread_man':
      drawGingerbreadMan(ctx, enemy, now);
      break;
    case 'ice_queen':
      drawIceQueen(ctx, enemy, now);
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
