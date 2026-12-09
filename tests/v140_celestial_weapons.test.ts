import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type {
  EnemyEntity,
  EnemyKind,
  GameState,
  ItemId,
  PillarEntity,
  PlayerState,
  ProjectileEntity,
  WorldData,
} from '../src/types';
import {
  ENEMY_STATS,
  performMeleeAttack,
  stompEnemy,
  updateEnemies,
  updateProjectiles,
  type CombatCallbacks,
} from '../src/systems/CombatSystem';
import {
  PILLAR_CORE_HP,
  startLunarEvent,
} from '../src/systems/LunarPillarsSystem';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 30;
const GROUND_ROW = 20;
const GROUND_TOP = GROUND_ROW * TILE_SIZE;
const SPAWN_TX = 40;

function makeWorld(): WorldData {
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let y = GROUND_ROW; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      tiles[y * WORLD_WIDTH + x] = 1;
    }
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(GROUND_ROW),
  };
}

function makePlayer(): PlayerState {
  return {
    x: SPAWN_TX * TILE_SIZE,
    y: GROUND_TOP - 28,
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
    spawnX: SPAWN_TX * TILE_SIZE,
    spawnY: GROUND_TOP - 28,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    mountedSlime: false,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 0,
      damage: 0,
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
    camera: {
      x: 0,
      y: 0,
      width: 960,
      height: 640,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function makeEnemy(
  kind: EnemyKind,
  overrides: Partial<EnemyEntity> = {},
): EnemyEntity {
  return {
    id: 900,
    kind,
    x: 700,
    y: 300,
    vx: 0,
    vy: 0,
    width: 14,
    height: 26,
    hp: 500,
    maxHp: 500,
    damage: 10,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function makeProjectile(
  overrides: Partial<ProjectileEntity> = {},
): ProjectileEntity {
  return {
    id: 1,
    x: 680,
    y: 300,
    vx: 0,
    vy: 0,
    damage: 10,
    fromPlayer: true,
    life: 1,
    ...overrides,
  };
}

function giveItem(state: GameState, itemId: ItemId, count = 1): void {
  state.player.inventory[0] = { itemId, count };
}

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

/** Solid tile block, used to prove a projectile is not stopped by terrain. */
function fillSolidTiles(
  state: GameState,
  txStart: number,
  txEnd: number,
  tyStart: number,
  tyEnd: number,
): void {
  for (let ty = tyStart; ty <= tyEnd; ty += 1) {
    for (let tx = txStart; tx <= txEnd; tx += 1) {
      state.world.tiles[ty * WORLD_WIDTH + tx] = 1;
    }
  }
}

function activateLunarEvent(state: GameState): {
  solar: PillarEntity;
  vortex: PillarEntity;
} {
  startLunarEvent(state);
  const pillars = state.lunarEvent?.pillars ?? [];
  const solar = pillars.find((pillar) => pillar.kind === 'solar');
  const vortex = pillars.find((pillar) => pillar.kind === 'vortex');
  if (!solar || !vortex) {
    throw new Error('missing lunar pillars');
  }
  return { solar, vortex };
}

interface DropRecord {
  itemId: string;
  count: number;
}

function captureDrops(): { drops: DropRecord[]; callbacks: CombatCallbacks } {
  const drops: DropRecord[] = [];
  return {
    drops,
    callbacks: {
      onDropItem: (_x, _y, itemId, count) => drops.push({ itemId, count }),
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v1.4.0 celestial enemy stats', () => {
  it('registers the four celestial guard kinds with the documented stats', () => {
    expect(ENEMY_STATS.solar_corite).toEqual({
      hp: 130,
      damage: 34,
      width: 22,
      height: 18,
    });
    expect(ENEMY_STATS.vortex_hornet).toEqual({
      hp: 115,
      damage: 30,
      width: 22,
      height: 18,
    });
    expect(ENEMY_STATS.nebula_floater).toEqual({
      hp: 120,
      damage: 32,
      width: 22,
      height: 22,
    });
    expect(ENEMY_STATS.stardust_cell).toEqual({
      hp: 110,
      damage: 28,
      width: 20,
      height: 20,
    });
  });
});

describe('v1.4.0 solar eruption', () => {
  it('fires a piercing solar_flare with the documented stats', () => {
    const state = makeState();
    giveItem(state, 'solar_eruption');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 200, center.y)).toBe(true);

    expect(state.projectiles).toHaveLength(1);
    const flare = state.projectiles[0];
    expect(flare.kind).toBe('solar_flare');
    expect(flare.fromPlayer).toBe(true);
    expect(flare.damage).toBe(78);
    expect(flare.life).toBeCloseTo(0.45, 6);
    expect(flare.color).toBe('#f97316');
    expect(Math.hypot(flare.vx, flare.vy)).toBeCloseTo(620, 4);
  });

  it('pierces solid tiles and damages an enemy hiding behind a wall', () => {
    const state = makeState();
    // A thick wall directly in the flare's flight path.
    fillSolidTiles(state, 32, 33, 10, 25);
    const enemy = makeEnemy('zombie', { x: 576, y: 290 });
    state.enemies.push(enemy);
    state.projectiles.push(
      makeProjectile({
        x: 480,
        y: 300,
        vx: 620,
        damage: 78,
        life: 0.5,
        kind: 'solar_flare',
        color: '#f97316',
      }),
    );

    for (let tick = 0; tick < 4; tick += 1) {
      updateProjectiles(state, 0.1);
    }

    expect(enemy.hp).toBe(500 - 78);
    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0].kind).toBe('solar_flare');
  });
});

describe('v1.4.0 vortex beater', () => {
  it('fires two vortex_bullets plus one homing vortex_rocket', () => {
    const state = makeState();
    giveItem(state, 'vortex_beater');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 200, center.y)).toBe(true);

    const bullets = state.projectiles.filter((p) => p.kind === 'vortex_bullet');
    const rockets = state.projectiles.filter((p) => p.kind === 'vortex_rocket');
    expect(bullets).toHaveLength(2);
    expect(rockets).toHaveLength(1);

    for (const bullet of bullets) {
      expect(bullet.fromPlayer).toBe(true);
      expect(bullet.damage).toBe(46);
      expect(bullet.life).toBeCloseTo(1.1, 6);
      expect(bullet.color).toBe('#14b8a6');
      expect(Math.hypot(bullet.vx, bullet.vy)).toBeCloseTo(680, 4);
    }
    expect(bullets[1].vy).toBeGreaterThan(bullets[0].vy);

    const rocket = rockets[0];
    expect(rocket.damage).toBe(72);
    expect(rocket.life).toBeCloseTo(1.8, 6);
    expect(rocket.color).toBe('#5eead4');
    expect(Math.hypot(rocket.vx, rocket.vy)).toBeCloseTo(460, 4);
  });

  it('steers the vortex_rocket toward a nearby enemy', () => {
    const state = makeState();
    giveItem(state, 'vortex_beater');
    const center = playerCenter(state);
    performMeleeAttack(state, center.x + 200, center.y);

    state.enemies.push(makeEnemy('zombie', { x: center.x, y: center.y - 200 }));

    for (let tick = 0; tick < 5; tick += 1) {
      updateProjectiles(state, 0.05);
    }

    const rocket = state.projectiles.find((p) => p.kind === 'vortex_rocket');
    if (!rocket) {
      throw new Error('rocket missing');
    }
    expect(rocket.vy).toBeLessThan(-100);
    expect(Math.hypot(rocket.vx, rocket.vy)).toBeCloseTo(460, 2);
  });
});

describe('v1.4.0 nebula arcanum', () => {
  it('fires a slow homing piercing nebula_orb', () => {
    const state = makeState();
    giveItem(state, 'nebula_arcanum');
    const center = playerCenter(state);
    performMeleeAttack(state, center.x + 200, center.y);

    const orb = state.projectiles.find((p) => p.kind === 'nebula_orb');
    if (!orb) {
      throw new Error('orb missing');
    }
    expect(orb.fromPlayer).toBe(true);
    expect(orb.damage).toBe(64);
    expect(orb.life).toBeCloseTo(2.6, 6);
    expect(orb.color).toBe('#e879f9');
    expect(Math.hypot(orb.vx, orb.vy)).toBeCloseTo(240, 4);

    state.enemies.push(makeEnemy('zombie', { x: center.x, y: center.y - 180 }));
    for (let tick = 0; tick < 5; tick += 1) {
      updateProjectiles(state, 0.05);
    }
    const steered = state.projectiles.find((p) => p.kind === 'nebula_orb');
    if (!steered) {
      throw new Error('orb was destroyed while homing');
    }
    expect(steered.vy).toBeLessThan(0);
  });

  it('pierces two enemies without being destroyed', () => {
    const state = makeState();
    const first = makeEnemy('zombie', { x: 700, y: 290, id: 901 });
    const second = makeEnemy('zombie', { x: 720, y: 290, id: 902 });
    state.enemies.push(first, second);
    state.projectiles.push(
      makeProjectile({
        x: 680,
        y: 300,
        vx: 240,
        damage: 64,
        life: 2.6,
        kind: 'nebula_orb',
        color: '#e879f9',
      }),
    );

    updateProjectiles(state, 0.2);

    expect(first.hp).toBe(500 - 64);
    expect(second.hp).toBe(500 - 64);
    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0].kind).toBe('nebula_orb');
  });
});

describe('v1.4.0 phantasm', () => {
  it('fires four fanned spectral projectiles', () => {
    const state = makeState();
    giveItem(state, 'phantasm');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 200, center.y)).toBe(true);

    expect(state.projectiles).toHaveLength(4);
    const vys: number[] = [];
    for (const arrow of state.projectiles) {
      expect(arrow.kind).toBe('vortex_bullet');
      expect(arrow.fromPlayer).toBe(true);
      expect(arrow.damage).toBe(48);
      expect(arrow.life).toBeCloseTo(1.3, 6);
      expect(arrow.color).toBe('#22d3ee');
      expect(Math.hypot(arrow.vx, arrow.vy)).toBeCloseTo(640, 4);
      vys.push(arrow.vy);
    }
    for (let index = 1; index < vys.length; index += 1) {
      expect(vys[index]).toBeGreaterThan(vys[index - 1]);
    }
  });
});

describe('v1.4.0 player damage against lunar pillars', () => {
  it('damages an unshielded pillar core with a direct melee swing', () => {
    const state = makeState();
    const { solar } = activateLunarEvent(state);
    solar.shieldBroken = true;
    solar.invulnTimer = 0;
    giveItem(state, 'solar_eruption');

    state.player.x = solar.x - 60;
    state.player.y = solar.y + 40;

    const floatingTexts: string[] = [];
    const callbacks: CombatCallbacks = {
      onFloatingText: (_x, _y, text) => floatingTexts.push(text),
    };

    expect(
      performMeleeAttack(state, solar.x + 22, solar.y + 48, callbacks),
    ).toBe(true);

    expect(solar.hp).toBe(PILLAR_CORE_HP - 78);
    expect(solar.alive).toBe(true);
    expect(floatingTexts).toContain('-78');
  });

  it('lets player projectiles damage a pillar core through damagePillar', () => {
    const state = makeState();
    const { vortex } = activateLunarEvent(state);
    vortex.shieldBroken = true;
    vortex.invulnTimer = 0;
    state.projectiles.push(
      makeProjectile({
        x: vortex.x - 30,
        y: vortex.y + 48,
        vx: 400,
        damage: 46,
        life: 1,
        kind: 'vortex_bullet',
        color: '#14b8a6',
      }),
    );

    updateProjectiles(state, 0.1);

    expect(vortex.hp).toBe(PILLAR_CORE_HP - 46);
    expect(state.projectiles).toHaveLength(0);
  });
});

describe('v1.4.0 celestial guard AI', () => {
  it('solar_corite charges the player through solid terrain', () => {
    const state = makeState();
    const center = playerCenter(state);
    const wallTx = 46;
    fillSolidTiles(state, wallTx, wallTx, 0, 24);
    const startX = center.x + 300;
    const startY = center.y - 200;
    const corite = makeEnemy('solar_corite', {
      x: startX,
      y: startY,
      width: 22,
      height: 18,
    });
    state.enemies.push(corite);

    for (let tick = 0; tick < 12; tick += 1) {
      updateEnemies(state, 0.1);
    }

    // It drove straight through the solid wall column instead of stopping at it.
    expect(corite.x).toBeLessThan(wallTx * TILE_SIZE);
    expect(corite.x).toBeLessThan(startX);
    expect(corite.y).toBeGreaterThan(startY);
    expect(Math.hypot(corite.vx, corite.vy)).toBeCloseTo(210, 4);
  });

  it('stardust_cell drifts smoothly toward the player through terrain', () => {
    const state = makeState();
    const center = playerCenter(state);
    const wallTx = 46;
    fillSolidTiles(state, wallTx, wallTx, 0, 24);
    const startX = center.x + 260;
    const startY = center.y - 160;
    const cell = makeEnemy('stardust_cell', {
      x: startX,
      y: startY,
      width: 20,
      height: 20,
    });
    state.enemies.push(cell);

    for (let tick = 0; tick < 18; tick += 1) {
      updateEnemies(state, 0.1);
    }

    expect(cell.x).toBeLessThan(wallTx * TILE_SIZE);
    expect(cell.x).toBeLessThan(startX);
    expect(cell.y).toBeGreaterThan(startY);
    expect(Math.hypot(cell.vx, cell.vy)).toBeCloseTo(130, 4);
  });

  it('vortex_hornet hovers and fires a celestial_bolt', () => {
    const state = makeState();
    const center = playerCenter(state);
    const hornet = makeEnemy('vortex_hornet', {
      x: center.x + 150,
      y: center.y - 75,
      width: 22,
      height: 18,
      hp: 115,
      maxHp: 115,
      aiTimer: 1.55,
    });
    state.enemies.push(hornet);

    updateEnemies(state, 0.1);

    const bolts = state.projectiles.filter((p) => p.kind === 'celestial_bolt');
    expect(bolts).toHaveLength(1);
    expect(bolts[0].fromPlayer).toBe(false);
    expect(bolts[0].damage).toBe(28);
    expect(bolts[0].life).toBeCloseTo(2.2, 6);
    expect(bolts[0].color).toBe('#14b8a6');
    expect(Math.hypot(bolts[0].vx, bolts[0].vy)).toBeCloseTo(380, 4);
    expect(hornet.aiTimer).toBeCloseTo(0.05, 6);
  });

  it('nebula_floater hovers and fires a celestial_bolt', () => {
    const state = makeState();
    const center = playerCenter(state);
    const floater = makeEnemy('nebula_floater', {
      x: center.x + 160,
      y: center.y - 60,
      width: 22,
      height: 22,
      hp: 120,
      maxHp: 120,
      aiTimer: 1.75,
    });
    state.enemies.push(floater);

    updateEnemies(state, 0.1);

    const bolts = state.projectiles.filter((p) => p.kind === 'celestial_bolt');
    expect(bolts).toHaveLength(1);
    expect(bolts[0].fromPlayer).toBe(false);
    expect(bolts[0].damage).toBe(30);
    expect(bolts[0].life).toBeCloseTo(2.4, 6);
    expect(bolts[0].color).toBe('#e879f9');
    expect(Math.hypot(bolts[0].vx, bolts[0].vy)).toBeCloseTo(340, 4);
    expect(floater.aiTimer).toBeCloseTo(0.05, 6);
  });
});

describe('v1.4.0 celestial kills, shield progress and loot', () => {
  it('a solar_corite kill charges the Solar Pillar and pays 40 coins plus a fragment', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const state = makeState();
    const { solar, vortex } = activateLunarEvent(state);
    const enemy = makeEnemy('solar_corite', { hp: 10, maxHp: 10 });
    state.enemies.push(enemy);
    const capture = captureDrops();

    stompEnemy(state, enemy, 999, capture.callbacks);

    expect(state.enemies).toHaveLength(0);
    expect(solar.shieldKills).toBe(1);
    expect(vortex.shieldKills).toBe(0);
    expect(state.player.coins).toBe(40);
    expect(capture.drops).toEqual([{ itemId: 'solar_fragment', count: 1 }]);
  });

  it('falls back to a healing potion when the fragment roll fails', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const state = makeState();
    const { solar } = activateLunarEvent(state);
    const enemy = makeEnemy('solar_corite', { hp: 10, maxHp: 10 });
    state.enemies.push(enemy);
    const capture = captureDrops();

    stompEnemy(state, enemy, 999, capture.callbacks);

    expect(solar.shieldKills).toBe(1);
    expect(state.player.coins).toBe(40);
    expect(capture.drops).toEqual([{ itemId: 'healing_potion', count: 1 }]);
  });
});
