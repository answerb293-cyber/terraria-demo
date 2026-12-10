import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  SPACE_LAYER_MAX_Y,
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import type {
  EnemyEntity,
  GameState,
  PlayerState,
  SkyIslandData,
  WorldData,
} from '../src/types';
import { TileType } from '../src/types';
import {
  generateSkyIslands,
  generateWorld,
  getTile,
} from '../src/world/WorldGen';
import { countItem } from '../src/systems/InventorySystem';
import {
  SKY_ALTITUDE_MAX_TY,
  drawHarpyEnemy,
  drawSkyIslandsShrines,
  findNearbySkyShrine,
  isInSkyLayer,
  openSkyShrine,
} from '../src/systems/SkyIslandSystem';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: 20 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 20,
    maxMana: 20,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 20 * TILE_SIZE,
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
    ...overrides,
  };
}

function makeState(world: WorldData, player: PlayerState = makePlayer()): GameState {
  return {
    world,
    player,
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
      dayTime: 0.35,
      dayCount: 1,
      ambientLight: 0.9,
    },
    camera: {
      x: 0,
      y: 0,
      width: 960,
      height: 540,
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

function shrineCenter(island: SkyIslandData): { x: number; y: number } {
  return {
    x: island.shrineTx * TILE_SIZE + 8,
    y: island.shrineTy * TILE_SIZE + 8,
  };
}

function playerAtShrine(island: SkyIslandData): PlayerState {
  const center = shrineCenter(island);
  return makePlayer({
    x: center.x - 6,
    y: center.y - 14,
    spawnX: center.x - 6,
    spawnY: center.y - 14,
  });
}

function countTiles(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let index = 0; index < world.tiles.length; index += 1) {
    if (world.tiles[index] === tile) {
      count += 1;
    }
  }
  return count;
}

function createMockContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
      if (property === 'measureText') {
        return () => ({ width: 132 });
      }
      if (
        property === 'createLinearGradient' ||
        property === 'createRadialGradient'
      ) {
        return () => gradient;
      }
      const existing = Reflect.get(object, property);
      if (existing !== undefined) {
        return existing;
      }
      return () => undefined;
    },
    set(object, property, value) {
      return Reflect.set(object, property, value);
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('v1.3.0 floating sky island generation', () => {
  const world = generateWorld(2026);
  const islands = world.skyIslands ?? [];

  it('generates exactly four iconic islands in the high sky', () => {
    expect(islands).toHaveLength(4);
    expect(islands[0]).toMatchObject({
      cx: 798,
      cy: 108,
      width: 28,
      shrineTx: 798,
      shrineTy: 107,
      shrineOpened: false,
      loot: ['starfury', 'lucky_horseshoe', 'cloud_block'],
    });
    expect(islands[1]).toMatchObject({
      cx: 1596,
      cy: 102,
      width: 28,
      shrineTx: 1596,
      shrineTy: 101,
      shrineOpened: false,
      loot: ['lucky_horseshoe', 'starfury', 'sunplate_block'],
    });
    expect(islands[2]).toMatchObject({
      cx: 2436,
      cy: 112,
      width: 28,
      shrineTx: 2436,
      shrineTy: 111,
      shrineOpened: false,
      loot: ['starfury', 'lucky_horseshoe', 'cloud_block'],
    });
    expect(islands[3]).toMatchObject({
      cx: 3276,
      cy: 104,
      width: 28,
      shrineTx: 3276,
      shrineTy: 103,
      shrineOpened: false,
      loot: ['lucky_horseshoe', 'starfury', 'sunplate_block'],
    });
    for (const island of islands) {
      expect(island.cy).toBeLessThanOrEqual(125);
      expect(island.cy - 6).toBeGreaterThanOrEqual(85);
      expect(island.cy + 5).toBeLessThanOrEqual(135);
    }
  });

  it('is deterministic for the same seed and keeps fixed island positions', () => {
    const repeat = generateWorld(2026);
    const differentSeed = generateWorld(7);
    expect(repeat.skyIslands).toEqual(islands);
    expect(differentSeed.skyIslands).toEqual(islands);
    expect(repeat.surfaceHeights).toEqual(world.surfaceHeights);
  });

  it('builds cloud bowls and sunplate pavilions around both island centres', () => {
    for (const island of islands) {
      const halfW = Math.floor(island.width / 2);
      let cloudTiles = 0;
      let sunplateTiles = 0;

      for (let dy = -6; dy <= 5; dy += 1) {
        for (let dx = -halfW; dx <= halfW; dx += 1) {
          const tile = getTile(world, island.cx + dx, island.cy + dy);
          if (tile === TileType.CloudBlock) {
            cloudTiles += 1;
          }
          if (tile === TileType.SunplateBlock) {
            sunplateTiles += 1;
          }
        }
      }

      expect(cloudTiles).toBeGreaterThan(30);
      expect(sunplateTiles).toBeGreaterThanOrEqual(20);
      expect(getTile(world, island.cx, island.cy + 1)).toBe(
        TileType.CloudBlock,
      );
      expect(getTile(world, island.cx, island.cy + 5)).toBe(
        TileType.CloudBlock,
      );
      expect(getTile(world, island.cx, island.cy)).toBe(
        TileType.SunplateBlock,
      );
    }
  });

  it('carves the walk-in pavilion with cloud fringes and a grass crust', () => {
    const island = islands[0];
    const halfW = Math.floor(island.width / 2);

    // Outer top crust is cloud, the interior top crust is grass.
    expect(getTile(world, island.cx + halfW, island.cy)).toBe(
      TileType.CloudBlock,
    );
    expect(getTile(world, island.cx - halfW, island.cy)).toBe(
      TileType.CloudBlock,
    );
    expect(getTile(world, island.cx + halfW - 4, island.cy)).toBe(
      TileType.Grass,
    );

    // The pavilion interior is open air framed by sunplate columns and roof.
    expect(getTile(world, island.cx, island.cy - 1)).toBe(TileType.Air);
    expect(getTile(world, island.cx - 3, island.cy - 4)).toBe(TileType.Air);
    expect(getTile(world, island.cx + 3, island.cy - 4)).toBe(TileType.Air);
    expect(getTile(world, island.cx - 4, island.cy - 4)).toBe(
      TileType.SunplateBlock,
    );
    expect(getTile(world, island.cx + 4, island.cy - 2)).toBe(
      TileType.SunplateBlock,
    );
    expect(getTile(world, island.cx, island.cy - 5)).toBe(
      TileType.SunplateBlock,
    );
    expect(getTile(world, island.cx + 3, island.cy - 6)).toBe(
      TileType.SunplateBlock,
    );
    expect(getTile(world, island.cx, island.cy - 7)).toBe(TileType.Air);
  });

  it('keeps every island tile far above the ground and tree layers', () => {
    for (let ty = 0; ty < SPACE_LAYER_MAX_Y; ty += 1) {
      for (let tx = 0; tx < WORLD_WIDTH; tx += 1) {
        const tile = world.tiles[ty * WORLD_WIDTH + tx];
        if (tile === TileType.CloudBlock || tile === TileType.SunplateBlock) {
          expect(ty).toBeLessThanOrEqual(135);
          expect(ty).toBeGreaterThanOrEqual(85);
        }
      }
    }
    expect(countTiles(world, TileType.CloudBlock)).toBeGreaterThan(0);
    expect(countTiles(world, TileType.SunplateBlock)).toBeGreaterThan(0);
  });

  it('preserves the 6..8 chest contract and untouched surface heights', () => {
    const chests = world.chests ?? [];
    expect(chests.length).toBeGreaterThanOrEqual(6);
    expect(chests.length).toBeLessThanOrEqual(8);
    for (const chest of chests) {
      expect(getTile(world, chest.tx, chest.ty)).toBe(TileType.ChestTile);
      expect(chest.opened).toBe(false);
    }

    const before = Array.from(world.surfaceHeights);
    generateSkyIslands(world.tiles, WORLD_WIDTH, WORLD_HEIGHT);
    expect(Array.from(world.surfaceHeights)).toEqual(before);
    for (const height of world.surfaceHeights) {
      expect(height).toBeGreaterThanOrEqual(SURFACE_MIN_Y);
      expect(height).toBeLessThanOrEqual(SURFACE_MAX_Y);
    }
    expect(world.height).toBe(WORLD_HEIGHT);
  });
});

describe('v1.3.0 sky layer and shrine interaction', () => {
  it('detects the high sky layer and rejects the ground layer', () => {
    expect(SKY_ALTITUDE_MAX_TY).toBe(155);
    expect(isInSkyLayer(makePlayer({ y: 20 * TILE_SIZE }))).toBe(true);
    expect(isInSkyLayer(makePlayer({ y: 31 * TILE_SIZE }))).toBe(true);
    expect(
      isInSkyLayer(makePlayer({ y: (SKY_ALTITUDE_MAX_TY + 10) * TILE_SIZE })),
    ).toBe(false);
  });

  it('finds a shrine near the player and click, but not from far away', () => {
    const world = generateWorld(2026);
    const island = (world.skyIslands ?? [])[0];
    const center = shrineCenter(island);
    const player = playerAtShrine(island);
    const state = makeState(world, player);

    expect(findNearbySkyShrine(state, center.x, center.y)).toBe(island);
    expect(findNearbySkyShrine(state, center.x + 50, center.y)).toBe(island);
    expect(findNearbySkyShrine(state, center.x + 400, center.y)).toBeNull();

    // The click is close, but the player has flown far out of range.
    const farPlayer = makeState(world, makePlayer({ x: 0, y: 20 * TILE_SIZE }));
    expect(findNearbySkyShrine(farPlayer, center.x, center.y)).toBeNull();
  });

  it('opens a sky shrine once and grants starfury, horseshoe, potions and coins', () => {
    const world = generateWorld(2026);
    const island = (world.skyIslands ?? [])[0];
    const center = shrineCenter(island);
    const player = playerAtShrine(island);
    const state = makeState(world, player);

    expect(openSkyShrine(state, center.x, center.y)).toBe(true);
    expect(island.shrineOpened).toBe(true);
    expect(countItem(player, 'starfury')).toBe(1);
    expect(countItem(player, 'lucky_horseshoe')).toBe(1);
    expect(countItem(player, 'cloud_block')).toBe(20);
    expect(countItem(player, 'ironskin_potion')).toBe(2);
    expect(countItem(player, 'regen_potion')).toBe(2);
    expect(player.coins).toBe(150);
    expect(state.particles.length).toBeGreaterThan(0);
    expect(state.floatingTexts.some((text) => text.text === '开启天空神龛！')).toBe(
      true,
    );
    expect(state.statusMessage).toContain('150 金币');
  });

  it('grants sunplate blocks from the second island', () => {
    const world = generateWorld(2026);
    const island = (world.skyIslands ?? [])[1];
    const center = shrineCenter(island);
    const state = makeState(world, playerAtShrine(island));

    expect(openSkyShrine(state, center.x, center.y)).toBe(true);
    expect(countItem(state.player, 'sunplate_block')).toBe(20);
    expect(countItem(state.player, 'starfury')).toBe(1);
    expect(countItem(state.player, 'lucky_horseshoe')).toBe(1);
  });

  it('consumes a second click without double-looting', () => {
    const world = generateWorld(2026);
    const island = (world.skyIslands ?? [])[0];
    const center = shrineCenter(island);
    const state = makeState(world, playerAtShrine(island));

    expect(openSkyShrine(state, center.x, center.y)).toBe(true);
    const coinsAfterFirst = state.player.coins;
    const particlesAfterFirst = state.particles.length;

    expect(openSkyShrine(state, center.x, center.y)).toBe(true);
    expect(state.player.coins).toBe(coinsAfterFirst);
    expect(countItem(state.player, 'starfury')).toBe(1);
    expect(countItem(state.player, 'lucky_horseshoe')).toBe(1);
    expect(countItem(state.player, 'cloud_block')).toBe(20);
    expect(state.particles.length).toBe(particlesAfterFirst);
    expect(state.statusMessage).toBe('这座天空神龛已经被开启过了');
  });

  it('returns false and changes nothing when clicking far from every shrine', () => {
    const world = generateWorld(2026);
    const player = makePlayer();
    const state = makeState(world, player);

    expect(openSkyShrine(state, 0, 0)).toBe(false);
    expect(state.player.coins).toBe(0);
    expect(state.player.inventory.every((slot) => slot === null)).toBe(true);
    expect((world.skyIslands ?? []).every((island) => !island.shrineOpened)).toBe(
      true,
    );
    expect(state.statusMessage).toBe('');
  });
});

describe('v1.3.0 sky renderer smoke tests', () => {
  it('draws both shrine states without throwing', () => {
    const world = generateWorld(2026);
    const island = (world.skyIslands ?? [])[0];
    const center = shrineCenter(island);
    const player = playerAtShrine(island);
    const state = makeState(world, player);
    state.camera.x = center.x - 240;
    state.camera.y = center.y - 200;

    const ctx = createMockContext();
    expect(() => drawSkyIslandsShrines(ctx, state, 1000)).not.toThrow();
    island.shrineOpened = true;
    expect(() => drawSkyIslandsShrines(ctx, state, 2000)).not.toThrow();
  });

  it('draws only harpy enemies and reports whether it handled the enemy', () => {
    const harpy: EnemyEntity = {
      id: 7,
      kind: 'harpy',
      x: 100,
      y: 80,
      vx: 0,
      vy: 0,
      width: 20,
      height: 18,
      hp: 40,
      maxHp: 40,
      damage: 12,
      facing: -1,
      onGround: false,
      aiTimer: 0,
      invulnTimer: 0,
    };
    const ctx = createMockContext();

    expect(drawHarpyEnemy(ctx, harpy, 1000)).toBe(true);
    expect(drawHarpyEnemy(ctx, { ...harpy, invulnTimer: 0.2 }, 1250)).toBe(true);
    expect(drawHarpyEnemy(ctx, { ...harpy, kind: 'slime' }, 1000)).toBe(false);
  });
});
