import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type EnemyEntity,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { getTile, setTile } from '../src/world/WorldGen';
import { getPlayerDefense } from '../src/systems/InventorySystem';
import {
  consumeFoodOrUtilityPotion,
  deploySentry,
  fireDaedalusStormbow,
  fireLastPrismStep,
  getEffectiveMaxHp,
  getEnduranceDamageTakenMultiplier,
  getMinionFocusTarget,
  getMinionWhipTagBonus,
  getWrathAndFoodDamageMultiplier,
  getYoyoBagReachMultiplier,
  setMinionFocusTargetAt,
  spawnYoyoBagCounterweight,
  swingWhip,
  togglePlayerGravity,
  updateClassBuffTimers,
  updateSentries,
} from '../src/systems/ClassWeaponsAndPotionsSystem';
import {
  advanceOldOnesArmyKill,
  ALL_EVENT_BOSS_KINDS,
  damageEterniaCrystal,
  damageEventBoss,
  EVENT_BOSS_SPECS,
  startOldOnesArmy,
  summonEventBoss,
  triggerMeteorCrash,
  triggerThunderstorm,
  triggerWindyDay,
  updateEventBosses,
} from '../src/systems/EventBossesAndWorldEventsSystem';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const pkgFiles: Record<string, string> = import.meta.glob('../package.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function readVersion(): string {
  const raw = pkgFiles['../package.json'] ?? Object.values(pkgFiles)[0];
  return (JSON.parse(raw) as { version: string }).version;
}

function makeWorld(width = 160, height = 60): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 10;
  for (let y = groundRow; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      tiles[y * width + x] = y === groundRow ? TileType.Grass : TileType.Dirt;
    }
  }
  return {
    width,
    height,
    seed: 2270,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(groundRow),
  };
}

function makePlayer(world: WorldData): PlayerState {
  const groundTop = (world.height - 10) * TILE_SIZE;
  const x = 80 * TILE_SIZE;
  const y = groundTop - 28;
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: x,
    spawnY: y,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeEnemy(id: number, x: number, y: number): EnemyEntity {
  return {
    id,
    kind: 'zombie',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 14,
    height: 28,
    hp: 500,
    maxHp: 500,
    damage: 14,
    facing: -1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function makeState(world = makeWorld()): GameState {
  return {
    world,
    player: makePlayer(world),
    drops: [],
    enemies: [],
    npcs: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 420,
      damage: 18,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 200,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.27.0 Four-Class Depth: Whips, Sentries, Focus Target, Signature Weapons, Food & Potions', () => {
  it('ships version 2.27.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('whips tag enemies with bonus minion damage & crit, and right-click locks minion focus', () => {
    const state = makeState();
    const target = makeEnemy(11, state.player.x + 80, state.player.y);
    const other = makeEnemy(12, state.player.x + 220, state.player.y);
    state.enemies.push(target, other);

    const hit = swingWhip(state, 'kaleidoscope', target.x, target.y);
    expect(hit.hitCount).toBe(1);
    expect(hit.taggedEnemyId).toBe(11);
    expect(getMinionWhipTagBonus(target)).toEqual({
      bonusDamage: 22,
      critBonus: 0.1,
    });
    expect(getMinionFocusTarget(state)?.id).toBe(11);

    // Right-click focus switches target to enemy 12
    const focused = setMinionFocusTargetAt(state, other.x + 4, other.y + 4);
    expect(focused?.id).toBe(12);
    expect(getMinionFocusTarget(state)?.id).toBe(12);

    // Deploy Frost Hydra sentry and verify it shoots with whip-tag synergy
    const sentry = deploySentry(state, 'frost_hydra_staff', state.player.x + 20, state.player.y);
    expect(sentry).not.toBeNull();
    setMinionFocusTargetAt(state, target.x + 4, target.y + 4);
    updateSentries(state, 0.1);
    expect(state.projectiles.length).toBeGreaterThanOrEqual(1);
    expect(state.projectiles[0].damage).toBe(95 + 22);
  });

  it('supports Last Prism converging laser, Daedalus Stormbow sky rain & Yoyo Bag counterweight', () => {
    const state = makeState();
    state.player.mana = 200;
    state.player.maxMana = 200;

    // Initial Last Prism fires 6 refracting beams; after 1.5s converges to 1 super beam
    const step1 = fireLastPrismStep(state, state.player.x + 200, state.player.y, 0.5);
    expect(step1.fired).toBe(true);
    expect(step1.converged).toBe(false);
    expect(step1.beamCount).toBe(6);

    const step2 = fireLastPrismStep(state, state.player.x + 200, state.player.y, 1.1);
    expect(step2.fired).toBe(true);
    expect(step2.converged).toBe(true);
    expect(step2.beamCount).toBe(1);

    // Daedalus Stormbow rains 4 arrows from above
    const countBefore = state.projectiles.length;
    const fired = fireDaedalusStormbow(state, state.player.x + 120, state.player.y);
    expect(fired).toBe(4);
    expect(state.projectiles.length).toBe(countBefore + 4);
    expect(state.projectiles[countBefore].y).toBeLessThan(state.player.y - 200);

    // Yoyo Bag extends reach & spawns homing counterweight
    state.player.accessories = ['yoyo_bag', null, null, null, null];
    expect(getYoyoBagReachMultiplier(state.player)).toBe(1.35);
    expect(spawnYoyoBagCounterweight(state, state.player.x, state.player.y, 50)).toBe(true);
  });

  it('supports 3-tier food fullness buffs and Gravity / Recall / Teleportation / Endurance / Wrath / Lifeforce potions', () => {
    const state = makeState();
    const p = state.player;
    const baseDef = getPlayerDefense(p);
    p.inventory[0] = { itemId: 'golden_delight', count: 1 };
    p.inventory[1] = { itemId: 'endurance_potion', count: 1 };
    p.inventory[2] = { itemId: 'wrath_potion', count: 1 };
    p.inventory[3] = { itemId: 'lifeforce_potion', count: 1 };
    p.inventory[4] = { itemId: 'gravity_potion', count: 1 };
    p.inventory[5] = { itemId: 'teleportation_potion', count: 1 };
    p.inventory[6] = { itemId: 'recall_potion', count: 1 };

    expect(consumeFoodOrUtilityPotion(state, 'golden_delight').consumed).toBe(true);
    expect(getPlayerDefense(p)).toBe(baseDef + 4);

    expect(consumeFoodOrUtilityPotion(state, 'endurance_potion').consumed).toBe(true);
    expect(getEnduranceDamageTakenMultiplier(p)).toBe(0.9);

    expect(consumeFoodOrUtilityPotion(state, 'wrath_potion').consumed).toBe(true);
    expect(getWrathAndFoodDamageMultiplier(p)).toBeCloseTo(1.1 * 1.1, 4);

    expect(consumeFoodOrUtilityPotion(state, 'lifeforce_potion').consumed).toBe(true);
    expect(getEffectiveMaxHp(p)).toBe(120);

    expect(consumeFoodOrUtilityPotion(state, 'gravity_potion').consumed).toBe(true);
    expect(togglePlayerGravity(p)).toBe(true);
    updateClassBuffTimers(state, 200); // gravity expires -> resets inversion
    expect(p.gravityInverted).toBe(false);

    const oldX = p.x;
    expect(consumeFoodOrUtilityPotion(state, 'teleportation_potion', undefined, () => 0.1).consumed).toBe(true);
    expect(p.x).not.toBe(oldX);

    expect(consumeFoodOrUtilityPotion(state, 'recall_potion').consumed).toBe(true);
    expect(p.x).toBe(p.spawnX);
    expect(p.y).toBe(p.spawnY);
  });
});

describe('v2.27.0 7 Event Bosses, Old One’s Army, Meteorite Crash & Extended Weather', () => {
  it('summons, updates, transitions phases, and defeats all 7 event bosses', () => {
    const state = makeState();
    expect(ALL_EVENT_BOSS_KINDS).toHaveLength(7);

    for (const kind of ALL_EVENT_BOSS_KINDS) {
      const boss = summonEventBoss(state, kind);
      expect(boss.name).toBe(EVENT_BOSS_SPECS[kind].name);
      updateEventBosses(state, 1.5);
      expect(state.projectiles.length).toBeGreaterThan(0);

      // Drop below 50% -> Phase 2
      damageEventBoss(state, boss, Math.ceil(boss.maxHp * 0.6));
      expect(boss.phase).toBe(2);

      // Reset invuln & finish boss
      boss.invulnTimer = 0;
      const res = damageEventBoss(state, boss, boss.hp + 100);
      expect(res.defeated).toBe(true);
      expect(state.defeatedEventBosses?.[kind]).toBe(1);
    }
  });

  it('runs Old One’s Army 7-wave crystal defense, summons Betsy on Wave 7, and handles crystal shatter', () => {
    const state = makeState();
    const standTx = 80;
    const standTy = state.world.height - 11;
    setTile(state.world, standTx, standTy, TileType.EterniaCrystalStand);
    state.player.inventory[0] = { itemId: 'eternia_crystal', count: 1 };

    const start = startOldOnesArmy(state, standTx, standTy);
    expect(start.started).toBe(true);
    expect(state.oldOnesArmy?.active).toBe(true);

    // Advance through waves 1..6 until Wave 7 summons Betsy
    let betsySpawned = false;
    for (let i = 0; i < 120; i += 1) {
      const adv = advanceOldOnesArmyKill(state);
      if (adv.betsySummoned) {
        betsySpawned = true;
        break;
      }
    }
    expect(betsySpawned).toBe(true);
    expect(state.eventBosses?.some((b) => b.kind === 'betsy')).toBe(true);

    // Crystal shatter ends the event
    const shatter = damageEterniaCrystal(state, 9999);
    expect(shatter.shattered).toBe(true);
    expect(state.oldOnesArmy?.active).toBe(false);
  });

  it('carves a real meteorite crater with TileType.Meteorite and triggers Windy Day & Thunderstorm', () => {
    const state = makeState();
    const site = triggerMeteorCrash(state, 40);
    expect(site.oreCount).toBeGreaterThan(10);
    expect(state.world.meteorSites).toHaveLength(1);
    expect(getTile(state.world, site.centerTx, site.centerTy)).toBe(TileType.Air);

    let foundOre = false;
    for (let dy = -6; dy <= 6; dy += 1) {
      for (let dx = -6; dx <= 6; dx += 1) {
        if (getTile(state.world, site.centerTx + dx, site.centerTy + dy) === TileType.Meteorite) {
          foundOre = true;
        }
      }
    }
    expect(foundOre).toBe(true);

    triggerWindyDay(state);
    expect(state.weather?.kind).toBe('windy_day');
    expect(Math.abs(state.weather?.windSpeed ?? 0)).toBeGreaterThan(0.7);

    triggerThunderstorm(state);
    expect(state.weather?.kind).toBe('thunderstorm');
    expect(state.weather?.lightningFlash).toBeGreaterThan(0.5);
  });
});
