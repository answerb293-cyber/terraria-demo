import { TILE_SIZE } from '../constants';
import {
  TileType,
  type EventBossEntity,
  type EventBossKind,
  type GameState,
  type ItemId,
  type MeteorSiteData,
  type OldOnesArmyState,
  type ProjectileKind,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import type { CombatCallbacks } from './CombatSystem';
import { addItem, removeItem } from './InventorySystem';

/**
 * v2.27.0 Missing Terraria Bosses & World Events:
 * - 7 Event & Biome Bosses: Deerclops, Betsy, Mourning Wood, Pumpking,
 *   Santa-NK1, Ice Queen, Martian Saucer Boss
 * - Old One's Army 7-Wave Eternia Crystal Tower Defense
 * - Real Meteorite Crash (carves crater & populates TileType.Meteorite)
 * - Windy Day & Thunderstorm weather events
 */

export interface EventBossSpec {
  kind: EventBossKind;
  name: string;
  maxHp: number;
  damage: number;
  radius: number;
  speed: number;
  attackInterval: number;
  projectileKind: ProjectileKind;
  projectileColor: string;
  lootItem: ItemId;
  coinReward: number;
}

export const EVENT_BOSS_SPECS: Record<EventBossKind, EventBossSpec> = {
  deerclops: {
    kind: 'deerclops',
    name: '鹿角怪',
    maxHp: 2200,
    damage: 34,
    radius: 34,
    speed: 110,
    attackInterval: 1.6,
    projectileKind: 'ice_bolt',
    projectileColor: '#93c5fd',
    lootItem: 'frost_core',
    coinReward: 180,
  },
  betsy: {
    kind: 'betsy',
    name: '双足翼龙',
    maxHp: 8500,
    damage: 64,
    radius: 42,
    speed: 195,
    attackInterval: 1.25,
    projectileKind: 'cursed_fireball',
    projectileColor: '#f97316',
    lootItem: 'ballista_rod',
    coinReward: 420,
  },
  mourning_wood: {
    kind: 'mourning_wood',
    name: '哀木',
    maxHp: 4200,
    damage: 48,
    radius: 34,
    speed: 120,
    attackInterval: 1.5,
    projectileKind: 'cursed_fireball',
    projectileColor: '#fb923c',
    lootItem: 'horseman_blade',
    coinReward: 260,
  },
  pumpking: {
    kind: 'pumpking',
    name: '南瓜王',
    maxHp: 7800,
    damage: 62,
    radius: 40,
    speed: 185,
    attackInterval: 1.2,
    projectileKind: 'cursed_fireball',
    projectileColor: '#f59e0b',
    lootItem: 'horseman_blade',
    coinReward: 380,
  },
  santa_nk1: {
    kind: 'santa_nk1',
    name: '圣诞坦克',
    maxHp: 5200,
    damage: 54,
    radius: 36,
    speed: 115,
    attackInterval: 1.15,
    projectileKind: 'vortex_rocket',
    projectileColor: '#ef4444',
    lootItem: 'frost_hydra_staff',
    coinReward: 300,
  },
  ice_queen: {
    kind: 'ice_queen',
    name: '冰雪女王',
    maxHp: 8200,
    damage: 60,
    radius: 36,
    speed: 210,
    attackInterval: 1.1,
    projectileKind: 'ice_bolt',
    projectileColor: '#38bdf8',
    lootItem: 'blizzard_staff',
    coinReward: 400,
  },
  martian_saucer_boss: {
    kind: 'martian_saucer_boss',
    name: '火星飞碟',
    maxHp: 9000,
    damage: 68,
    radius: 44,
    speed: 180,
    attackInterval: 1.05,
    projectileKind: 'martian_laser',
    projectileColor: '#22d3ee',
    lootItem: 'influx_waver',
    coinReward: 450,
  },
};

export const ALL_EVENT_BOSS_KINDS: readonly EventBossKind[] = [
  'deerclops',
  'betsy',
  'mourning_wood',
  'pumpking',
  'santa_nk1',
  'ice_queen',
  'martian_saucer_boss',
];

/* ============================================================================
 * 1. Event & Biome Boss Lifecycle (7 Bosses)
 * ========================================================================== */

export function summonEventBoss(
  state: GameState,
  kind: EventBossKind,
  callbacks?: CombatCallbacks,
): EventBossEntity {
  const spec = EVENT_BOSS_SPECS[kind];
  if (!state.eventBosses) {
    state.eventBosses = [];
  }
  const boss: EventBossEntity = {
    id: state.nextEntityId,
    kind,
    name: spec.name,
    x: state.player.x + state.player.facing * 240,
    y: Math.max(48, state.player.y - 160),
    vx: 0,
    vy: 0,
    radius: spec.radius,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    damage: spec.damage,
    phase: 1,
    aiTimer: 0,
    attackCooldown: 0.9,
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.eventBosses.push(boss);

  const msg = `👑 【${spec.name}】降临战场！`;
  state.statusMessage = msg;
  state.statusMessageTimer = 3.2;
  callbacks?.onStatusMessage?.(msg);
  return boss;
}

export function damageEventBoss(
  state: GameState,
  boss: EventBossEntity,
  damage: number,
  callbacks?: CombatCallbacks,
): { defeated: boolean; finalDamage: number } {
  if (boss.hp <= 0 || boss.invulnTimer > 0) {
    return { defeated: false, finalDamage: 0 };
  }
  const finalDamage = Math.max(1, Math.round(damage));
  boss.hp = Math.max(0, boss.hp - finalDamage);
  boss.invulnTimer = 0.14;
  if (boss.hp <= boss.maxHp * 0.5 && boss.phase === 1) {
    boss.phase = 2;
    callbacks?.onFloatingText?.(boss.x, boss.y - boss.radius, '⚡ 进入二阶段！', '#facc15');
  }
  callbacks?.onFloatingText?.(boss.x, boss.y - 10, `${finalDamage}`, '#fbbf24');

  if (boss.hp <= 0) {
    const spec = EVENT_BOSS_SPECS[boss.kind];
    if (!state.defeatedEventBosses) {
      state.defeatedEventBosses = {};
    }
    state.defeatedEventBosses[boss.kind] =
      (state.defeatedEventBosses[boss.kind] ?? 0) + 1;
    state.player.coins = (state.player.coins ?? 0) + spec.coinReward;
    addItem(state.player, spec.lootItem, 1);

    if (boss.kind === 'betsy' && state.oldOnesArmy?.active) {
      state.oldOnesArmy.active = false;
      state.oldOnesArmy.clearedCount += 1;
      state.statusMessage = '🏆 撒旦军队全 7 波守卫成功！双足翼龙已被击败！';
      state.statusMessageTimer = 4.0;
    } else {
      state.statusMessage = `🏆 已击败【${spec.name}】！获得战利品与 ${spec.coinReward} 金币！`;
      state.statusMessageTimer = 3.5;
    }
    callbacks?.onSpawnParticle?.(boss.x, boss.y, spec.projectileColor, 20);
    return { defeated: true, finalDamage };
  }
  return { defeated: false, finalDamage };
}

export function updateEventBosses(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  const bosses = state.eventBosses;
  if (!bosses || bosses.length === 0 || dt <= 0) return;

  const px = state.player.x + state.player.width / 2;
  const py = state.player.y + state.player.height / 2;

  for (let i = bosses.length - 1; i >= 0; i -= 1) {
    const boss = bosses[i];
    if (boss.hp <= 0) {
      bosses.splice(i, 1);
      continue;
    }
    const spec = EVENT_BOSS_SPECS[boss.kind];
    boss.aiTimer += dt;
    boss.invulnTimer = Math.max(0, boss.invulnTimer - dt);
    boss.attackCooldown = Math.max(0, boss.attackCooldown - dt);

    const speed = boss.phase === 2 ? spec.speed * 1.25 : spec.speed;
    const targetX = px + Math.cos(boss.aiTimer * 1.6) * 140;
    const targetY = py - 110 + Math.sin(boss.aiTimer * 2.2) * 55;
    const dx = targetX - boss.x;
    const dy = targetY - boss.y;
    const dist = Math.hypot(dx, dy) || 1;
    boss.vx = (dx / dist) * speed;
    boss.vy = (dy / dist) * speed;
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;

    if (boss.attackCooldown <= 0) {
      const adx = px - boss.x;
      const ady = py - boss.y;
      const adist = Math.hypot(adx, ady) || 1;
      const volley = boss.phase === 2 ? 3 : 1;
      const baseAngle = Math.atan2(ady, adx);
      for (let v = 0; v < volley; v += 1) {
        const spread = volley === 1 ? 0 : (v - 1) * 0.22;
        const a = baseAngle + spread;
        state.projectiles.push({
          id: state.nextEntityId,
          x: boss.x,
          y: boss.y,
          vx: Math.cos(a) * (adist > 0 ? 310 : 310),
          vy: Math.sin(a) * 310,
          damage: boss.damage,
          fromPlayer: false,
          life: 2.2,
          kind: spec.projectileKind,
          color: spec.projectileColor,
        });
        state.nextEntityId += 1;
      }
      boss.attackCooldown =
        boss.phase === 2 ? spec.attackInterval * 0.78 : spec.attackInterval;
      callbacks?.onSpawnParticle?.(boss.x, boss.y, spec.projectileColor, 6);
    }
  }
}

/* ============================================================================
 * 2. Old One's Army (7-Wave Eternia Crystal Tower Defense)
 * ========================================================================== */

export function createInitialOldOnesArmy(): OldOnesArmyState {
  return {
    active: false,
    wave: 1,
    maxWaves: 7,
    waveKills: 0,
    waveTargetKills: 6,
    crystalTx: 0,
    crystalTy: 0,
    crystalHp: 500,
    crystalMaxHp: 500,
    betsySpawned: false,
    clearedCount: 0,
  };
}

export function startOldOnesArmy(
  state: GameState,
  standTx: number,
  standTy: number,
  callbacks?: CombatCallbacks,
): { started: boolean; message: string } {
  if (getTile(state.world, standTx, standTy) !== TileType.EterniaCrystalStand) {
    return { started: false, message: '请先放置永恒水晶座！' };
  }
  if (!removeItem(state.player, 'eternia_crystal', 1)) {
    return { started: false, message: '背包中缺少永恒水晶！' };
  }
  const army = state.oldOnesArmy ?? createInitialOldOnesArmy();
  army.active = true;
  army.wave = 1;
  army.waveKills = 0;
  army.waveTargetKills = 6;
  army.crystalTx = standTx;
  army.crystalTy = standTy;
  army.crystalHp = army.crystalMaxHp;
  army.betsySpawned = false;
  state.oldOnesArmy = army;

  const msg = '🛡 撒旦军队入侵开始！守护永恒水晶挺过 7 波攻势！';
  state.statusMessage = msg;
  state.statusMessageTimer = 3.5;
  callbacks?.onStatusMessage?.(msg);
  return { started: true, message: msg };
}

export function advanceOldOnesArmyKill(
  state: GameState,
  callbacks?: CombatCallbacks,
): { waveAdvanced: boolean; betsySummoned: boolean } {
  const army = state.oldOnesArmy;
  if (!army || !army.active) {
    return { waveAdvanced: false, betsySummoned: false };
  }
  army.waveKills += 1;
  if (army.waveKills < army.waveTargetKills) {
    return { waveAdvanced: false, betsySummoned: false };
  }

  if (army.wave < army.maxWaves) {
    army.wave += 1;
    army.waveKills = 0;
    army.waveTargetKills = 6 + army.wave * 2;
    let betsySummoned = false;
    if (army.wave === army.maxWaves && !army.betsySpawned) {
      army.betsySpawned = true;
      summonEventBoss(state, 'betsy', callbacks);
      betsySummoned = true;
    } else {
      state.statusMessage = `⚔ 撒旦军队第 ${army.wave}/${army.maxWaves} 波来袭！`;
      state.statusMessageTimer = 2.6;
    }
    return { waveAdvanced: true, betsySummoned };
  }

  return { waveAdvanced: false, betsySummoned: false };
}

export function damageEterniaCrystal(
  state: GameState,
  damage: number,
): { shattered: boolean; hp: number } {
  const army = state.oldOnesArmy;
  if (!army || !army.active) return { shattered: false, hp: 0 };
  army.crystalHp = Math.max(0, army.crystalHp - Math.max(1, Math.round(damage)));
  if (army.crystalHp <= 0) {
    army.active = false;
    state.statusMessage = '💔 永恒水晶碎裂！撒旦军队撤退了…';
    state.statusMessageTimer = 3.5;
    return { shattered: true, hp: 0 };
  }
  return { shattered: false, hp: army.crystalHp };
}

/* ============================================================================
 * 3. Meteor Shower (Carves Real Crater & Fills TileType.Meteorite)
 * ========================================================================== */

/**
 * Drops a meteorite onto the surface at `targetTx` (or a safe deterministic spot
 * away from player spawn), carving a real crater and embedding `TileType.Meteorite`.
 */
export function triggerMeteorCrash(
  state: GameState,
  targetTx?: number,
  callbacks?: CombatCallbacks,
): MeteorSiteData {
  const world = state.world;
  const spawnTx = Math.floor(state.player.spawnX / TILE_SIZE);
  const chosenTx =
    targetTx !== undefined
      ? Math.max(12, Math.min(world.width - 13, Math.floor(targetTx)))
      : spawnTx > world.width / 2
        ? Math.max(16, spawnTx - 45)
        : Math.min(world.width - 17, spawnTx + 45);
  const centerTy = world.surfaceHeights[chosenTx] ?? Math.floor(world.height * 0.3);
  const radius = 6;
  let oreCount = 0;

  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const tx = chosenTx + dx;
      const ty = centerTy + dy;
      if (tx < 2 || tx >= world.width - 2 || ty < 2 || ty >= world.height - 2) {
        continue;
      }
      const dist = Math.hypot(dx, dy);
      if (dist <= radius * 0.55) {
        setTile(world, tx, ty, TileType.Air);
      } else if (dist <= radius && dy >= -1) {
        setTile(world, tx, ty, TileType.Meteorite);
        oreCount += 1;
      }
    }
  }

  const site: MeteorSiteData = {
    centerTx: chosenTx,
    centerTy,
    radius,
    oreCount,
  };
  if (!world.meteorSites) {
    world.meteorSites = [];
  }
  world.meteorSites.push(site);

  const msg = `☄ 一颗陨石坠落在了 (${chosenTx}, ${centerTy})！生成了 ${oreCount} 块陨石矿！`;
  state.statusMessage = msg;
  state.statusMessageTimer = 4.0;
  callbacks?.onStatusMessage?.(msg);
  return site;
}

/* ============================================================================
 * 4. Extended Weather Events (Windy Day & Thunderstorm)
 * ========================================================================== */

export function triggerWindyDay(state: GameState, duration = 180): void {
  state.weather = {
    kind: 'windy_day',
    intensity: 0.75,
    windSpeed: 0.9,
    timer: 0,
    nextChangeTimer: duration,
    lightningFlash: 0,
  };
  state.statusMessage = '🍃 大风天来了！狂风吹拂着蒲公英与风筝！';
  state.statusMessageTimer = 3.0;
}

export function triggerThunderstorm(state: GameState, duration = 180): void {
  state.weather = {
    kind: 'thunderstorm',
    intensity: 1.0,
    windSpeed: -0.85,
    timer: 0,
    nextChangeTimer: duration,
    lightningFlash: 0.85,
  };
  state.statusMessage = '⛈ 雷暴降临！电闪雷鸣伴随倾盆暴雨！';
  state.statusMessageTimer = 3.0;
}
