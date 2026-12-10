import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  PYLON_BIOMES,
  PYLON_META,
  createInitialPylons,
  isPylonTeleportBlocked,
  placeOrRelocatePylon,
  renderPylonNetworkHtml,
  teleportToPylon,
} from '../src/systems/PylonSystem';

const WORLD_WIDTH = 400;
const WORLD_HEIGHT = 180;
const SPAWN_TX = 100;

function makeWorld(overrides: Partial<WorldData> = {}): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  for (let tx = 0; tx < WORLD_WIDTH; tx += 1) {
    surfaceHeights[tx] = 58 + (tx % 5);
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
    snowStartX: 96,
    snowEndX: 162,
    desertStartX: 233,
    desertEndX: 298,
    jungleStartX: 299,
    jungleEndX: 365,
    ...overrides,
  };
}

function makePlayer(spawnX = SPAWN_TX * TILE_SIZE): PlayerState {
  return {
    x: spawnX,
    y: 58 * TILE_SIZE,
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
    spawnX,
    spawnY: 58 * TILE_SIZE,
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

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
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
    time: {
      dayTime: 0.25,
      dayCount: 1,
      ambientLight: 1,
    },
    camera: {
      x: 0,
      y: 0,
      width: 640,
      height: 360,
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

function expectedTy(world: WorldData, tx: number): number {
  return Math.max(4, (world.surfaceHeights[tx] ?? 60) - 1);
}

function activeInvasion(): NonNullable<GameState['invasion']> {
  return {
    active: true,
    kind: 'goblin_army',
    kills: 0,
    targetKills: 120,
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

describe('v1.2.0 pylon metadata', () => {
  it('exports the four biomes and their exact dark-fantasy theme metadata', () => {
    expect(PYLON_BIOMES).toEqual(['forest', 'snow', 'desert', 'jungle']);
    expect(PYLON_META.forest).toMatchObject({
      name: '森林晶塔',
      biomeLabel: '森林营地',
      color: '#22c55e',
      itemId: 'forest_pylon',
    });
    expect(PYLON_META.snow).toMatchObject({
      name: '雪原晶塔',
      biomeLabel: '极地雪原',
      color: '#38bdf8',
      itemId: 'snow_pylon',
    });
    expect(PYLON_META.desert).toMatchObject({
      name: '沙漠晶塔',
      biomeLabel: '炽热沙漠',
      color: '#f59e0b',
      itemId: 'desert_pylon',
    });
    expect(PYLON_META.jungle).toMatchObject({
      name: '丛林晶塔',
      biomeLabel: '远古丛林',
      color: '#84cc16',
      itemId: 'jungle_pylon',
    });
  });
});

describe('v1.2.0 createInitialPylons', () => {
  it('creates all four biome pylons anchored one tile above the surface', () => {
    const world = makeWorld();
    const pylons = createInitialPylons(world, SPAWN_TX * TILE_SIZE);

    expect(pylons.map((pylon) => pylon.biome)).toEqual([
      'forest',
      'snow',
      'desert',
      'jungle',
    ]);
    expect(pylons.map((pylon) => pylon.name)).toEqual([
      '森林晶塔',
      '雪原晶塔',
      '沙漠晶塔',
      '丛林晶塔',
    ]);

    for (const pylon of pylons) {
      expect(pylon.tx).toBeGreaterThanOrEqual(8);
      expect(pylon.tx).toBeLessThanOrEqual(world.width - 9);
      expect(pylon.ty).toBe(expectedTy(world, pylon.tx));
      expect(pylon.ty).toBeGreaterThanOrEqual(4);
    }

    const byBiome = new Map(pylons.map((pylon) => [pylon.biome, pylon]));
    expect(byBiome.get('forest')?.tx).toBe(SPAWN_TX + 5);
    expect(byBiome.get('snow')?.tx).toBe(Math.floor((96 + 162) / 2));
    expect(byBiome.get('desert')?.tx).toBe(Math.floor((233 + 298) / 2));
    expect(byBiome.get('jungle')?.tx).toBe(Math.floor((299 + 365) / 2));
  });

  it('falls back to proportional bands for legacy worlds without biome bounds', () => {
    const world = makeWorld({
      snowStartX: undefined,
      snowEndX: undefined,
      desertStartX: undefined,
      desertEndX: undefined,
      jungleStartX: undefined,
      jungleEndX: undefined,
    });
    const pylons = createInitialPylons(world, SPAWN_TX * TILE_SIZE);
    const byBiome = new Map(pylons.map((pylon) => [pylon.biome, pylon]));

    expect(byBiome.get('snow')?.tx).toBe(Math.floor(WORLD_WIDTH * 0.14));
    expect(byBiome.get('desert')?.tx).toBe(Math.floor(WORLD_WIDTH * 0.62));
    expect(byBiome.get('jungle')?.tx).toBe(Math.floor(WORLD_WIDTH * 0.84));
    for (const pylon of pylons) {
      expect(pylon.ty).toBe(expectedTy(world, pylon.tx));
    }
  });

  it('clamps the forest pylon safely away from both world edges', () => {
    const leftWorld = makeWorld();
    const left = createInitialPylons(leftWorld, 0)[0];
    expect(left.biome).toBe('forest');
    expect(left.tx).toBe(8);

    const rightWorld = makeWorld();
    const right = createInitialPylons(
      rightWorld,
      WORLD_WIDTH * TILE_SIZE,
    )[0];
    expect(right.biome).toBe('forest');
    expect(right.tx).toBe(WORLD_WIDTH - 9);
  });
});

describe('v1.2.0 placeOrRelocatePylon', () => {
  it('relocates an existing biome pylon without creating duplicates', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    const before = state.pylons.length;

    const node = placeOrRelocatePylon(
      state,
      'snow',
      200 * TILE_SIZE + 3,
      70 * TILE_SIZE + 8,
    );

    expect(state.pylons).toHaveLength(before);
    expect(state.pylons.filter((pylon) => pylon.biome === 'snow')).toHaveLength(
      1,
    );
    expect(node).toBe(
      state.pylons.find((pylon) => pylon.biome === 'snow'),
    );
    expect(node.tx).toBe(200);
    expect(node.ty).toBe(70);
    expect(state.pylons.some((pylon) => pylon.biome === 'forest')).toBe(true);
    expect(state.pylons.some((pylon) => pylon.biome === 'desert')).toBe(true);
    expect(state.pylons.some((pylon) => pylon.biome === 'jungle')).toBe(true);

    expect(state.particles.length).toBeGreaterThan(0);
    expect(state.floatingTexts.at(-1)?.text).toBe('雪原晶塔 已部署！');
    expect(state.statusMessage).toBe(
      '已将 雪原晶塔 部署至 (200, 70)，按 P 随时传送！',
    );
  });

  it('seeds the network when pylons are missing and clamps target tiles', () => {
    const state = makeState();
    expect(state.pylons).toBeUndefined();

    const jungle = placeOrRelocatePylon(state, 'jungle', -100, 99999);
    expect(state.pylons).toHaveLength(4);
    expect(jungle.tx).toBe(4);
    expect(jungle.ty).toBe(WORLD_HEIGHT - 5);

    const desert = placeOrRelocatePylon(state, 'desert', 999999, -999);
    expect(state.pylons).toHaveLength(4);
    expect(desert.tx).toBe(WORLD_WIDTH - 5);
    expect(desert.ty).toBe(4);
  });

  it('routes deployment effects through CombatCallbacks when supplied', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    const onSpawnParticle = vi.fn();
    const onFloatingText = vi.fn();
    const onStatusMessage = vi.fn();

    placeOrRelocatePylon(
      state,
      'forest',
      120 * TILE_SIZE,
      60 * TILE_SIZE,
      { onSpawnParticle, onFloatingText, onStatusMessage },
    );

    expect(onSpawnParticle).toHaveBeenCalledWith(
      120 * TILE_SIZE,
      60 * TILE_SIZE,
      PYLON_META.forest.color,
      26,
    );
    expect(onFloatingText).toHaveBeenCalledWith(
      120 * TILE_SIZE,
      60 * TILE_SIZE - 20,
      '森林晶塔 已部署！',
      PYLON_META.forest.accent,
    );
    expect(onStatusMessage).toHaveBeenCalledWith(
      '已将 森林晶塔 部署至 (120, 60)，按 P 随时传送！',
    );
    expect(state.particles).toHaveLength(0);
  });
});

describe('v1.2.0 teleportToPylon', () => {
  it('moves the player cleanly onto the target pylon and closes the panel', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    const target = state.pylons.find((pylon) => pylon.biome === 'desert');
    expect(target).toBeDefined();
    if (!target) {
      return;
    }

    state.player.x = 10;
    state.player.y = 20;
    state.player.vx = 120;
    state.player.vy = -300;
    state.player.onGround = true;
    state.player.miningTarget = { tx: 1, ty: 2, progress: 0.5 };
    state.player.dead = false;
    state.pylonOpen = true;
    state.grapple = {
      active: true,
      latched: true,
      x: 40,
      y: 40,
      vx: 0,
      vy: 0,
      maxLength: 220,
    };

    const result = teleportToPylon(state, 'desert');

    expect(result.ok).toBe(true);
    expect(result.message).toBe(
      '已通过 沙漠晶塔 瞬间传送至 炽热沙漠！',
    );
    expect(state.player.x).toBe(
      target.tx * TILE_SIZE + (TILE_SIZE - state.player.width) / 2,
    );
    expect(state.player.y).toBe(
      (target.ty + 1) * TILE_SIZE - state.player.height,
    );
    expect(state.player.vx).toBe(0);
    expect(state.player.vy).toBe(0);
    expect(state.player.onGround).toBe(false);
    expect(state.player.miningTarget).toBeNull();
    expect(state.grapple).toBeNull();
    expect(state.pylonOpen).toBe(false);
    expect(state.particles.length).toBeGreaterThanOrEqual(22);
    expect(
      state.floatingTexts.some(
        (text) => text.text === '传送至 炽热沙漠!',
      ),
    ).toBe(true);
  });

  it('auto-initializes the network when state.pylons is undefined', () => {
    const state = makeState();
    expect(state.pylons).toBeUndefined();

    const result = teleportToPylon(state, 'forest');

    expect(result.ok).toBe(true);
    expect(state.pylons).toHaveLength(4);
    const forest = state.pylons?.find((pylon) => pylon.biome === 'forest');
    expect(forest).toBeDefined();
    expect(state.player.x).toBe(
      (forest?.tx ?? 0) * TILE_SIZE + (TILE_SIZE - state.player.width) / 2,
    );
  });

  it('reports a missing destination when an empty network has no matching pylon', () => {
    const state = makeState();
    state.pylons = [];

    const result = teleportToPylon(state, 'snow');

    expect(result).toEqual({ ok: false, message: '未找到目标晶塔' });
    expect(state.player.vx).toBe(0);
    expect(state.player.vy).toBe(0);
  });
});

describe('v1.2.0 teleport locks', () => {
  it('blocks teleporting during a regular boss fight without moving the player', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    state.boss.active = true;
    const onStatusMessage = vi.fn();
    const startX = state.player.x;
    const startY = state.player.y;

    const result = teleportToPylon(state, 'snow', { onStatusMessage });

    expect(result).toEqual({
      ok: false,
      message: 'Boss 战进行中，晶塔传送已暂时锁定！',
    });
    expect(onStatusMessage).toHaveBeenCalledWith(
      'Boss 战进行中，晶塔传送已暂时锁定！',
    );
    expect(state.player.x).toBe(startX);
    expect(state.player.y).toBe(startY);
    expect(state.particles).toHaveLength(0);
  });

  it('blocks teleporting while the Moon Lord encounter is active', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    state.moonLord = { active: true } as unknown as NonNullable<
      GameState['moonLord']
    >;

    expect(isPylonTeleportBlocked(state)).toBe(
      'Boss 战进行中，晶塔传送已暂时锁定！',
    );
    const result = teleportToPylon(state, 'jungle');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Boss 战进行中');
  });

  it('blocks teleporting while an invasion is active', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    state.invasion = activeInvasion();

    expect(isPylonTeleportBlocked(state)).toBe(
      '入侵事件进行中，晶塔传送已暂时锁定！',
    );
    const result = teleportToPylon(state, 'forest');
    expect(result).toEqual({
      ok: false,
      message: '入侵事件进行中，晶塔传送已暂时锁定！',
    });
  });

  it('blocks teleporting while the player is dead', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    state.player.dead = true;

    expect(isPylonTeleportBlocked(state)).toBe(
      '阵亡状态下无法使用晶塔传送',
    );
    const result = teleportToPylon(state, 'forest');
    expect(result).toEqual({
      ok: false,
      message: '阵亡状态下无法使用晶塔传送',
    });
    expect(state.player.x).toBe(state.player.spawnX);
  });
});

describe('v1.2.0 renderPylonNetworkHtml', () => {
  it('renders all four pylon cards, data hooks, distances and an online banner', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);

    const html = renderPylonNetworkHtml(state);

    for (const biome of PYLON_BIOMES) {
      expect(html).toContain(PYLON_META[biome].name);
      expect(html).toContain(PYLON_META[biome].biomeLabel);
      expect(html).toContain(`data-pylon-tp="${biome}"`);
    }
    expect(html).toContain('晶塔网络在线');
    expect(html).toContain('点击任意群落立即瞬间传送');
    expect(html).toContain('就在身旁');
    expect(html).toContain('class="tr-pylon-btn"');
    expect(html).not.toMatch(
      /<button[^>]*data-pylon-tp="[^"]+"[^>]*disabled/,
    );
    expect(html.match(/<button/g) ?? []).toHaveLength(4);
  });

  it('disables every teleport button and shows the crimson lock warning', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    state.boss.active = true;

    const html = renderPylonNetworkHtml(state);

    for (const biome of PYLON_BIOMES) {
      expect(html).toContain(PYLON_META[biome].name);
      expect(html).toContain(`data-pylon-tp="${biome}"`);
    }
    expect(html).toContain('Boss 战进行中，晶塔传送已暂时锁定！');
    expect(html).toContain('tr-pylon-banner is-blocked');
    const disabledButtons =
      html.match(/<button[^>]*data-pylon-tp="[^"]+"[^>]*disabled/g) ?? [];
    expect(disabledButtons).toHaveLength(4);
  });

  it('shows supplied pylons and their relocated coordinates in the cards', () => {
    const state = makeState();
    state.pylons = createInitialPylons(state.world, state.player.spawnX);
    placeOrRelocatePylon(
      state,
      'jungle',
      330 * TILE_SIZE,
      61 * TILE_SIZE,
    );

    const html = renderPylonNetworkHtml(state);

    expect(html).toContain('坐标 (330, 61)');
    expect(html).toContain('远古丛林');
    expect(html).toContain('data-pylon-tp="jungle"');
  });
});
