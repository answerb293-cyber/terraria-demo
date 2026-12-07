import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  WallType,
  type EnemyEntity,
  type GameState,
  type PlayerState,
  type WallOfFleshState,
  type WorldData,
} from '../src/types';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  deserializeGameState,
  SAVE_STORAGE_KEY,
  serializeGameState,
} from '../src/systems/SaveSystem';
import {
  buyShopOffer,
  createInitialNpcs,
  ensureWalls,
  findValidHouseNear,
  getWall,
  setWall,
  throwBomb,
  updateBombs,
  updateDoors,
  updateNpcs,
} from '../src/systems/TownSystem';
import { getTile, setTile } from '../src/world/WorldGen';

function makeWorld(width = 80, height = 40): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 2026,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(world: WorldData): PlayerState {
  const groundTop = (world.height - 2) * TILE_SIZE;
  return {
    x: 5 * TILE_SIZE,
    y: groundTop - 28,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: groundTop - 28,
    equippedArmor: null,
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

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
    player: makePlayer(world),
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
      dayTime: 0.3,
      dayCount: 1,
      ambientLight: 0.9,
    },
    camera: {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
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

function makeWallBoss(): WallOfFleshState {
  return {
    active: false,
    name: '血肉之墙',
    x: 0,
    direction: 1,
    speed: 0,
    topY: 0,
    bottomY: 0,
    hp: 800,
    maxHp: 800,
    damage: 30,
    laserTimer: 0,
    invulnTimer: 0,
    defeated: false,
    defeatedCount: 0,
  };
}

function makeEnemy(x: number, y: number): EnemyEntity {
  return {
    id: 99,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp: 100,
    maxHp: 100,
    damage: 8,
    facing: 1,
    onGround: true,
    aiTimer: 1,
    invulnTimer: 0,
  };
}

interface HouseOptions {
  door?: boolean;
  torch?: boolean;
  walls?: boolean;
  workbench?: boolean;
  roof?: boolean;
}

function buildHouse(
  world: WorldData,
  tx: number,
  ty: number,
  options: HouseOptions = {},
): void {
  const withDoor = options.door ?? true;
  const withTorch = options.torch ?? true;
  const withWalls = options.walls ?? true;
  const withWorkbench = options.workbench ?? true;
  const withRoof = options.roof ?? true;

  if (withWorkbench) {
    setTile(world, tx, ty, TileType.Workbench);
  }
  if (withTorch) {
    setTile(world, tx + 2, ty, TileType.Torch);
  }
  if (withDoor) {
    setTile(world, tx - 2, ty, TileType.DoorClosed);
  }
  if (withRoof) {
    setTile(world, tx, ty - 3, TileType.Wood);
  }

  if (withWalls) {
    for (let wallY = ty - 2; wallY <= ty + 1; wallY += 1) {
      for (let wallX = tx - 2; wallX <= tx + 1; wallX += 1) {
        setWall(world, wallX, wallY, WallType.WoodWall);
      }
    }
  } else {
    setWall(world, tx, ty, WallType.WoodWall);
    setWall(world, tx + 1, ty, WallType.WoodWall);
  }
}

describe('TownSystem background walls', () => {
  it('initializes, writes and reads background walls', () => {
    const world = makeWorld();
    const walls = ensureWalls(world);

    expect(walls).toBe(world.walls);
    expect(walls).toHaveLength(world.width * world.height);
    expect(ensureWalls(world)).toBe(walls);
    expect(getWall(world, 3, 4)).toBe(WallType.None);

    setWall(world, 3, 4, WallType.WoodWall);
    expect(getWall(world, 3, 4)).toBe(WallType.WoodWall);
    expect(getWall(world, -1, 4)).toBe(WallType.None);
  });
});

describe('TownSystem.findValidHouseNear', () => {
  it('returns the workbench coordinate for a complete safe house', () => {
    const world = makeWorld();
    buildHouse(world, 20, 20);

    expect(findValidHouseNear(world, 20, 20)).toEqual({
      x: 20 * TILE_SIZE,
      y: 19 * TILE_SIZE,
    });
  });

  it('rejects a house without a door', () => {
    const world = makeWorld();
    buildHouse(world, 20, 20, { door: false });

    expect(findValidHouseNear(world, 20, 20)).toBeNull();
  });

  it('rejects a house with fewer than twelve wood walls', () => {
    const world = makeWorld();
    buildHouse(world, 20, 20, { walls: false });

    expect(findValidHouseNear(world, 20, 20)).toBeNull();
  });

  it('rejects an area without a workbench', () => {
    const world = makeWorld();
    buildHouse(world, 20, 20, { workbench: false });

    expect(findValidHouseNear(world, 20, 20)).toBeNull();
  });
});

describe('TownSystem merchant arrival and shop', () => {
  it('moves a merchant into a valid safe house once the player has 50 coins', () => {
    const state = makeState();
    buildHouse(state.world, 20, 20);
    state.player.spawnX = 20 * TILE_SIZE;
    state.player.spawnY = 20 * TILE_SIZE;
    state.player.coins = 50;
    state.npcs = [];

    let message = '';
    updateNpcs(state, 1 / 60, {
      onStatusMessage: (value) => {
        message = value;
      },
    });

    expect(state.npcs).toHaveLength(1);
    const npcs = state.npcs ?? [];
    const merchant = npcs[0];
    if (!merchant) {
      throw new Error('merchant did not arrive');
    }
    expect(merchant.kind).toBe('merchant');
    expect(merchant.name).toBe('商人');
    expect(merchant.homeX).toBe(20 * TILE_SIZE + 2);
    expect(merchant.homeY).toBe(19 * TILE_SIZE);
    expect(message).toBe(
      '商人已入住你的安全屋！点击他可购买炸弹、护符与巫毒娃娃',
    );

    updateNpcs(state, 1 / 60);
    expect(state.npcs).toHaveLength(1);
  });

  it('buys a shop offer by deducting coins and adding items', () => {
    const state = makeState();
    state.player.coins = 50;

    const result = buyShopOffer(state, 'buy_torches');

    expect(result.ok).toBe(true);
    expect(state.player.coins).toBe(35);
    expect(countItem(state.player, 'torch')).toBe(20);
  });

  it('fails when the player cannot afford the offer', () => {
    const state = makeState();
    state.player.coins = 10;

    const result = buyShopOffer(state, 'buy_torches');

    expect(result.ok).toBe(false);
    expect(state.player.coins).toBe(10);
    expect(countItem(state.player, 'torch')).toBe(0);
  });

  it('refunds the purchase when the inventory is full', () => {
    const state = makeState();
    state.player.coins = 50;
    for (let index = 0; index < state.player.inventory.length; index += 1) {
      state.player.inventory[index] = { itemId: 'dirt', count: 1 };
    }

    const result = buyShopOffer(state, 'buy_bombs');

    expect(result.ok).toBe(false);
    expect(state.player.coins).toBe(50);
    expect(countItem(state.player, 'bomb')).toBe(0);
  });
});

describe('TownSystem.updateDoors', () => {
  it('opens doors when the player is near and closes them after walking away', () => {
    const state = makeState();
    setTile(state.world, 20, 20, TileType.DoorClosed);

    state.player.x = 20 * TILE_SIZE + 2;
    state.player.y = 20 * TILE_SIZE + 2;
    updateDoors(state);
    expect(getTile(state.world, 20, 20)).toBe(TileType.DoorOpen);

    state.player.x = 20 * TILE_SIZE + 4 * TILE_SIZE;
    updateDoors(state);
    expect(getTile(state.world, 20, 20)).toBe(TileType.DoorClosed);
  });
});

describe('TownSystem bombs', () => {
  it('explodes after its fuse, destroys nearby stone and damages enemies', () => {
    const state = makeState();
    setTile(state.world, 30, 26, TileType.Stone);
    setTile(state.world, 32, 25, TileType.Stone);
    setTile(state.world, 34, 25, TileType.Stone);
    addItem(state.player, 'bomb', 1);

    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    expect(throwBomb(state, centerX + 120, centerY)).toBe(true);
    expect(countItem(state.player, 'bomb')).toBe(0);

    const bomb = state.bombs?.[0];
    if (!bomb) {
      throw new Error('bomb was not thrown');
    }
    expect(bomb.fuse).toBeCloseTo(1.8);
    expect(bomb.radius).toBe(3);

    bomb.x = 30 * TILE_SIZE + TILE_SIZE / 2;
    bomb.y = 25 * TILE_SIZE + TILE_SIZE / 2;
    bomb.vx = 0;
    bomb.vy = 0;
    state.enemies.push(makeEnemy(bomb.x + 40, bomb.y - 12));

    let exploded = false;
    let shakeDuration = 0;
    let particleColor = '';
    let particleCount = 0;
    let roared = false;

    for (let frame = 0; frame < 120; frame += 1) {
      const didExplode = updateBombs(state, 1 / 60, {
        onScreenShake: (duration) => {
          shakeDuration = duration;
        },
        onSpawnParticle: (_x, _y, color, count) => {
          particleColor = color;
          particleCount = count;
        },
        onBossRoar: () => {
          roared = true;
        },
      });
      exploded = exploded || didExplode;
      if ((state.bombs?.length ?? 0) === 0) {
        break;
      }
    }

    expect(exploded).toBe(true);
    expect(state.bombs).toHaveLength(0);
    expect(getTile(state.world, 30, 26)).toBe(TileType.Air);
    expect(getTile(state.world, 32, 25)).toBe(TileType.Air);
    expect(getTile(state.world, 34, 25)).toBe(TileType.Stone);
    expect(state.enemies[0].hp).toBe(35);
    expect(shakeDuration).toBeCloseTo(0.35);
    expect(particleColor).toBe('#f97316');
    expect(particleCount).toBe(24);
    expect(roared).toBe(true);
  });
});

describe('SaveSystem V3', () => {
  it('round-trips walls, coins, npcs, underworld and hardmode state', () => {
    expect(SAVE_STORAGE_KEY).toBe('terraria_demo_save_v3');

    const state = makeState();
    const walls = ensureWalls(state.world);
    setWall(state.world, 7, 9, WallType.WoodWall);
    setWall(state.world, 8, 9, WallType.WoodWall);
    state.world.underworldStartY = 30;
    state.player.coins = 123;
    state.npcs = createInitialNpcs(
      state.world,
      5 * TILE_SIZE,
      10 * TILE_SIZE,
    );
    state.wallBoss = makeWallBoss();
    state.wallBoss.defeated = true;
    state.wallBoss.defeatedCount = 2;
    state.hardmodeUnlocked = true;

    const json = serializeGameState(state);
    const restored = makeState();
    restored.wallBoss = makeWallBoss();

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.underworldStartY).toBe(30);
    expect(restored.world.walls).toBeDefined();
    expect(Array.from(restored.world.walls ?? [])).toEqual(Array.from(walls));
    expect(restored.player.coins).toBe(123);
    expect(restored.npcs).toEqual(state.npcs);
    expect(restored.wallBoss?.defeated).toBe(true);
    expect(restored.wallBoss?.defeatedCount).toBe(2);
    expect(restored.hardmodeUnlocked).toBe(true);
  });
});
