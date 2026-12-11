import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  PLAYER_JUMP_SPEED,
  RECIPES,
  SHOP_OFFERS,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  type EnemyEntity,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { moveWithCollision } from '../src/physics/Collision';
import {
  DASH_SPEED,
  FALL_DAMAGE_SAFE_TILES,
  MINECART_MAX_SPEED,
  computeFallDamage,
  findNearbyTrackTile,
  getTrackNeighborInfo,
  isPlayerTouchingRope,
  quickBuff,
  quickHeal,
  quickMana,
  resolveShiftAutoTool,
  tryMountMinecart,
  tryPlaceRopeExtendDown,
  updateMinecartPhysics,
  updatePlayerDash,
  updatePlayerFallDamage,
  updateRopeClimbing,
} from '../src/systems/TraversalAndFeelSystem';
import { generateAbandonedMinecartTracks } from '../src/world/MinecartTrackGen';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageVersion(): string {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid package.json');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('Missing version');
  }
  return version;
}

function makeWorld(
  width = 80,
  height = 60,
  groundRow = 30,
): WorldData {
  return {
    width,
    height,
    seed: 2190,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(groundRow),
    underworldStartY: Math.floor(height * 0.8),
  };
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function playerAt(
  tx: number,
  ty: number,
  overrides: Partial<PlayerState> = {},
): PlayerState {
  const x = tx * TILE_SIZE + (TILE_SIZE - 12) / 2;
  const y = ty * TILE_SIZE - 28;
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
    maxMana: 200,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: x,
    spawnY: y,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.2,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(
  world: WorldData,
  player: PlayerState,
  enemies: EnemyEntity[] = [],
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies,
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
    nextEntityId: 100,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function makeEnemy(x: number, y: number, hp = 100): EnemyEntity {
  return {
    id: 7,
    kind: 'zombie',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 14,
    height: 26,
    hp,
    maxHp: hp,
    damage: 10,
    facing: -1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function fillGround(world: WorldData, groundRow: number): void {
  for (let ty = groundRow; ty < world.height; ty += 1) {
    for (let tx = 0; tx < world.width; tx += 1) {
      setTile(world, tx, ty, TileType.Stone);
    }
  }
}

describe('v2.19.0 definitions, items, recipes and shops', () => {
  it('adds contiguous rope and minecart track tile ids with full tile defs', () => {
    expect(TileType.Rope).toBe(70);
    expect(TileType.MinecartTrack).toBe(71);
    expect(TILE_DEFS[TileType.Rope]).toMatchObject({
      type: TileType.Rope,
      solid: false,
      platform: false,
      opaque: false,
      breakable: true,
      hardness: 0.2,
      dropItem: 'rope',
    });
    expect(TILE_DEFS[TileType.MinecartTrack]).toMatchObject({
      type: TileType.MinecartTrack,
      solid: false,
      platform: false,
      opaque: false,
      breakable: true,
      hardness: 0.4,
      dropItem: 'minecart_track',
    });
  });

  it('defines the four traversal items and their recipes/shop offers', () => {
    expect(ITEMS.rope).toMatchObject({
      name: '绳索',
      category: 'block',
      tileType: TileType.Rope,
      maxStack: 999,
    });
    expect(ITEMS.minecart_track).toMatchObject({
      name: '矿车轨道',
      category: 'block',
      tileType: TileType.MinecartTrack,
      maxStack: 999,
    });
    expect(ITEMS.shield_of_cthulhu).toMatchObject({
      name: '克苏鲁护盾',
      category: 'accessory',
      defenseBonus: 2,
      maxStack: 1,
    });
    expect(ITEMS.mana_potion).toMatchObject({
      name: '魔力药水',
      category: 'consumable',
      manaAmount: 100,
      maxStack: 99,
    });

    const ropeWood = RECIPES.find((recipe) => recipe.id === 'craft_rope');
    expect(ropeWood?.result).toEqual({ itemId: 'rope', count: 4 });
    expect(ropeWood?.requiresWorkbench).toBe(false);
    const ropeWeb = RECIPES.find(
      (recipe) => recipe.id === 'craft_rope_cobweb',
    );
    expect(ropeWeb?.result).toEqual({ itemId: 'rope', count: 6 });
    const track = RECIPES.find(
      (recipe) => recipe.id === 'craft_minecart_track',
    );
    expect(track?.result).toEqual({ itemId: 'minecart_track', count: 50 });
    expect(track?.requiresWorkbench).toBe(true);
    expect(
      RECIPES.find((recipe) => recipe.id === 'craft_mana_potion')?.result,
    ).toEqual({ itemId: 'mana_potion', count: 2 });
    expect(
      RECIPES.find((recipe) => recipe.id === 'craft_shield_of_cthulhu')
        ?.ingredients,
    ).toEqual([
      { itemId: 'demonite_ore', count: 6 },
      { itemId: 'iron_ore', count: 4 },
    ]);

    expect(
      SHOP_OFFERS.some(
        (offer) => offer.itemId === 'rope' && offer.price === 2,
      ),
    ).toBe(true);
    expect(
      SHOP_OFFERS.some(
        (offer) => offer.itemId === 'mana_potion' && offer.price === 15,
      ),
    ).toBe(true);
    expect(readPackageVersion()).toMatch(/^2\.\d+\.\d+$/);
  });
});

describe('v2.19.0 ropes', () => {
  it('extends an existing rope down to the first air cell and seeds new ropes', () => {
    const world = makeWorld();
    setTile(world, 10, 10, TileType.Rope);
    setTile(world, 10, 11, TileType.Rope);
    const placed = tryPlaceRopeExtendDown(world, 10, 10);
    expect(placed).toEqual({ tx: 10, ty: 12 });
    expect(world.tiles[12 * world.width + 10]).toBe(TileType.Rope);

    // Air with an adjacent solid tile starts a fresh rope column.
    setTile(world, 15, 12, TileType.Stone);
    const seeded = tryPlaceRopeExtendDown(world, 15, 11);
    expect(seeded).toEqual({ tx: 15, ty: 11 });
    expect(world.tiles[11 * world.width + 15]).toBe(TileType.Rope);

    // Air with a background wall also counts as support.
    world.walls![20 * world.width + 20] = 1;
    expect(tryPlaceRopeExtendDown(world, 20, 20)).toEqual({ tx: 20, ty: 20 });
  });

  it('grips ropes, climbs with W/S and detaches on Space', () => {
    const world = makeWorld();
    for (let ty = 10; ty <= 15; ty += 1) {
      setTile(world, 10, ty, TileType.Rope);
      setTile(world, 11, ty, TileType.Rope);
    }
    const player = playerAt(10, 12, {
      onGround: false,
      x: 10 * TILE_SIZE + 1,
      y: 11 * TILE_SIZE,
    });
    const state = makeState(world, player);
    expect(isPlayerTouchingRope(world, player)).toBe(true);
    const climbed = updateRopeClimbing(state, 0.5, {
      up: true,
      down: false,
      left: false,
      right: false,
      jumpPressed: false,
    });
    expect(climbed).toBe(true);
    expect(player.onRope).toBe(true);
    expect(player.vy).toBe(-180);
    expect(player.y).toBe(11 * TILE_SIZE - 90);
    expect(player.fallStartY).toBe(11 * TILE_SIZE - 90);
    expect(player.doubleJumpAvailable).toBe(true);

    const detached = updateRopeClimbing(state, 0.1, {
      up: false,
      down: false,
      left: false,
      right: false,
      jumpPressed: true,
    });
    expect(detached).toBe(false);
    expect(player.onRope).toBe(false);
    expect(player.vy).toBe(-PLAYER_JUMP_SPEED);
    expect(player.onGround).toBe(false);
  });
});

describe('v2.19.0 minecarts and rails', () => {
  it('reads neighbouring rails and finds a nearby mount point', () => {
    const world = makeWorld();
    setTile(world, 10, 20, TileType.MinecartTrack);
    setTile(world, 11, 20, TileType.MinecartTrack);
    setTile(world, 12, 19, TileType.MinecartTrack);
    const info = getTrackNeighborInfo(world, 11, 20);
    expect(info.leftSame).toBe(true);
    expect(info.rightUp).toBe(true);
    expect(info.isEndLeft).toBe(false);
    expect(info.isEndRight).toBe(false);

    const player = playerAt(11, 20);
    const found = findNearbyTrackTile(world, player);
    expect(found).not.toBeNull();
    expect(found?.ty).toBe(20);
  });

  it('mounts, accelerates, follows a ±1 slope and jumps off with Space', () => {
    const world = makeWorld(80, 60, 30);
    fillGround(world, 31);
    for (let tx = 10; tx <= 30; tx += 1) {
      const ty = tx <= 19 ? 20 : 19;
      setTile(world, tx, ty, TileType.MinecartTrack);
    }
    const player = playerAt(15, 20, {
      x: 15 * TILE_SIZE + 2,
      y: 20 * TILE_SIZE - 28,
      onGround: true,
    });
    const state = makeState(world, player);
    expect(tryMountMinecart(state)).toBe(true);
    expect(player.inMinecart).toBe(true);

    expect(
      updateMinecartPhysics(
        state,
        0.5,
        { left: false, right: true, jumpPressed: false },
      ),
    ).toBe(true);
    expect(player.minecartSpeed).toBeGreaterThan(0);
    expect(player.x).toBeGreaterThan(15 * TILE_SIZE);

    // Fast-forward onto the raised slope; the cart body must snap up a row.
    player.minecartSpeed = MINECART_MAX_SPEED;
    player.x = 18 * TILE_SIZE + 4;
    player.y = 20 * TILE_SIZE - 28;
    updateMinecartPhysics(state, 0.08, {
      left: false,
      right: true,
      jumpPressed: false,
    });
    expect(player.y).toBe(19 * TILE_SIZE - 28);
    expect(player.onGround).toBe(true);

    const exitSpeed = player.minecartSpeed ?? 0;
    expect(
      updateMinecartPhysics(state, 0.016, {
        left: false,
        right: false,
        jumpPressed: true,
      }),
    ).toBe(false);
    expect(player.inMinecart).toBe(false);
    expect(player.vy).toBe(-PLAYER_JUMP_SPEED);
    expect(player.vx).toBeCloseTo(exitSpeed * 0.85, 6);
  });

  it('deals 35 damage when a high-speed cart hits a normal enemy', () => {
    const world = makeWorld(80, 60, 30);
    fillGround(world, 31);
    for (let tx = 10; tx <= 40; tx += 1) {
      setTile(world, tx, 20, TileType.MinecartTrack);
    }
    const player = playerAt(20, 20, {
      inMinecart: true,
      minecartSpeed: 400,
      onGround: true,
    });
    const enemy = makeEnemy(player.x + 4, player.y + 4, 100);
    const state = makeState(world, player, [enemy]);
    const hit = updateMinecartPhysics(state, 0.016, {
      left: false,
      right: true,
      jumpPressed: false,
    });
    expect(hit).toBe(true);
    expect(enemy.hp).toBe(65);
    expect(enemy.invulnTimer).toBeGreaterThan(0);
    expect(enemy.vx).toBeGreaterThan(0);
  });
});

function copyWorld(world: WorldData): WorldData {
  return {
    ...world,
    tiles: new Uint8Array(world.tiles),
    walls: world.walls ? new Uint8Array(world.walls) : undefined,
    light: new Float32Array(world.light),
    surfaceHeights: new Int16Array(world.surfaceHeights),
  };
}

function countTrackComponents(world: WorldData): number {
  const seen = new Uint8Array(world.width * world.height);
  let components = 0;
  const stack: Array<[number, number]> = [];
  for (let ty = 0; ty < world.height; ty += 1) {
    for (let tx = 0; tx < world.width; tx += 1) {
      const index = ty * world.width + tx;
      if (seen[index] === 1 || world.tiles[index] !== TileType.MinecartTrack) {
        continue;
      }
      components += 1;
      stack.push([tx, ty]);
      seen[index] = 1;
      while (stack.length > 0) {
        const [cx, cy] = stack.pop()!;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) {
              continue;
            }
            const nextIndex = ny * world.width + nx;
            if (
              seen[nextIndex] === 0 &&
              world.tiles[nextIndex] === TileType.MinecartTrack
            ) {
              seen[nextIndex] = 1;
              stack.push([nx, ny]);
            }
          }
        }
      }
    }
  }
  return components;
}

describe('v2.19.0 abandoned minecart tracks', () => {
  it('is deterministic, builds four rails in large worlds and protects chests', () => {
    const world = makeWorld(2000, 300, 40);
    fillGround(world, 40);
    world.underworldStartY = 260;
    setTile(world, 400, 120, TileType.ChestTile);
    setTile(world, 900, 90, TileType.LifeCrystal);
    setTile(world, 1500, 150, TileType.LihzahrdAltar);
    const copy = copyWorld(world);

    const countA = generateAbandonedMinecartTracks(world, 2026);
    const countB = generateAbandonedMinecartTracks(copy, 2026);
    expect(countA).toBe(countB);
    expect(countA).toBeGreaterThan(0);
    expect(world.tiles).toEqual(copy.tiles);
    expect(countTrackComponents(world)).toBeGreaterThanOrEqual(4);
    expect(world.tiles[120 * world.width + 400]).toBe(TileType.ChestTile);
    expect(world.tiles[90 * world.width + 900]).toBe(TileType.LifeCrystal);
    expect(world.tiles[150 * world.width + 1500]).toBe(TileType.LihzahrdAltar);

    let torches = 0;
    for (const tile of world.tiles) {
      if (tile === TileType.Torch) {
        torches += 1;
      }
    }
    expect(torches).toBeGreaterThan(0);
  });
});

describe('v2.19.0 auto-step', () => {
  function makeBody(y: number, vx: number) {
    return {
      x: 8 * TILE_SIZE,
      y,
      vx,
      vy: 0,
      width: 12,
      height: 28,
      onGround: true,
    };
  }

  it('smoothly climbs a 1-tile step and keeps horizontal speed', () => {
    const world = makeWorld(40, 40, 20);
    fillGround(world, 20);
    setTile(world, 10, 19, TileType.Stone);
    const groundY = 20 * TILE_SIZE - 28;
    const body = makeBody(groundY, 140);
    moveWithCollision(world, body, 0.5, false, { autoStep: true });
    expect(body.y).toBe(19 * TILE_SIZE - 28);
    expect(body.x).toBeGreaterThan(10 * TILE_SIZE);
    expect(body.vx).toBe(140);
    expect(body.onGround).toBe(true);
  });

  it('does not climb a 2-tile wall or a low ceiling', () => {
    const wallWorld = makeWorld(40, 40, 20);
    fillGround(wallWorld, 20);
    setTile(wallWorld, 10, 18, TileType.Stone);
    setTile(wallWorld, 10, 19, TileType.Stone);
    const wallBody = makeBody(20 * TILE_SIZE - 28, 140);
    moveWithCollision(wallWorld, wallBody, 0.5, false, { autoStep: true });
    expect(wallBody.y).toBe(20 * TILE_SIZE - 28);
    expect(wallBody.vx).toBe(0);

    const ceilingWorld = makeWorld(40, 40, 20);
    fillGround(ceilingWorld, 20);
    setTile(ceilingWorld, 10, 19, TileType.Stone);
    setTile(ceilingWorld, 10, 17, TileType.Stone);
    const ceilingBody = makeBody(20 * TILE_SIZE - 28, 140);
    moveWithCollision(ceilingWorld, ceilingBody, 0.5, false, {
      autoStep: true,
    });
    expect(ceilingBody.y).toBe(20 * TILE_SIZE - 28);
    expect(ceilingBody.vx).toBe(0);
  });

  it('keeps legacy calls blocked unless autoStep is opted into', () => {
    const world = makeWorld(40, 40, 20);
    fillGround(world, 20);
    setTile(world, 10, 19, TileType.Stone);
    const body = makeBody(20 * TILE_SIZE - 28, 140);
    moveWithCollision(world, body, 0.5);
    expect(body.y).toBe(20 * TILE_SIZE - 28);
    expect(body.vx).toBe(0);
  });
});

describe('v2.19.0 fall damage', () => {
  it('computes zero through 25 tiles and 10 per tile beyond', () => {
    expect(computeFallDamage(0)).toBe(0);
    expect(computeFallDamage(FALL_DAMAGE_SAFE_TILES)).toBe(0);
    expect(computeFallDamage(35)).toBe(100);
  });

  it('damages a 35-tile landing and fully immunizes horseshoe/wings/water', () => {
    const world = makeWorld(40, 40, 30);
    const falling = playerAt(10, 35, {
      onGround: true,
      hp: 200,
      maxHp: 200,
      fallStartY: 0,
    });
    falling.y = 35 * TILE_SIZE - 28;
    falling.fallStartY = falling.y - 35 * TILE_SIZE;
    const state = makeState(world, falling);
    expect(
      updatePlayerFallDamage(state, false, false, false),
    ).toBe(100);
    expect(falling.hp).toBe(100);

    for (const setup of ['horseshoe', 'wings', 'water'] as const) {
      const safePlayer = playerAt(10, 35, {
        onGround: true,
        hp: 200,
        maxHp: 200,
        fallStartY: 0,
      });
      safePlayer.y = 35 * TILE_SIZE - 28;
      safePlayer.fallStartY = safePlayer.y - 35 * TILE_SIZE;
      if (setup === 'horseshoe') {
        safePlayer.accessories = ['lucky_horseshoe', null, null];
      } else if (setup === 'wings') {
        safePlayer.accessories = ['angel_wings', null, null];
      }
      const safeState = makeState(world, safePlayer);
      expect(
        updatePlayerFallDamage(
          safeState,
          false,
          setup === 'water',
          false,
        ),
      ).toBe(0);
      expect(safePlayer.hp).toBe(200);
    }
  });
});

describe('v2.19.0 Shield of Cthulhu dash', () => {
  it('double-taps into a 560 px/s dash and hits for 30 with a bounce', () => {
    const world = makeWorld(60, 40, 30);
    const player = playerAt(10, 30, {
      onGround: true,
      accessories: ['shield_of_cthulhu', null, null],
      dashCooldown: 0,
      dashTimer: 0,
    });
    const enemy = makeEnemy(player.x + 8, player.y + 2, 100);
    const state = makeState(world, player, [enemy]);
    expect(
      updatePlayerDash(state, 0.1, {
        leftPressed: false,
        rightPressed: true,
      }),
    ).toBe(false);
    expect(
      updatePlayerDash(state, 0.1, {
        leftPressed: false,
        rightPressed: true,
      }),
    ).toBe(false); // Enemy overlap ends the dash this same frame.
    expect(enemy.hp).toBe(70);
    expect(player.vx).toBe(-220);
    expect(player.dashTimer).toBe(0);
    expect(player.invulnTimer).toBeGreaterThanOrEqual(0.3);

    const freePlayer = playerAt(10, 30, {
      accessories: ['shield_of_cthulhu', null, null],
    });
    const freeState = makeState(world, freePlayer);
    updatePlayerDash(freeState, 0.1, {
      leftPressed: false,
      rightPressed: true,
    });
    expect(
      updatePlayerDash(freeState, 0.1, {
        leftPressed: false,
        rightPressed: true,
      }),
    ).toBe(true);
    expect(freePlayer.vx).toBe(DASH_SPEED);
    expect(freePlayer.dashTimer).toBeGreaterThan(0);
  });

  it('does not trigger without the shield equipped', () => {
    const world = makeWorld(60, 40, 30);
    const player = playerAt(10, 30, { accessories: [null, null, null] });
    const state = makeState(world, player);
    updatePlayerDash(state, 0.1, {
      leftPressed: true,
      rightPressed: false,
    });
    expect(
      updatePlayerDash(state, 0.1, {
        leftPressed: true,
        rightPressed: false,
      }),
    ).toBe(false);
    expect(player.dashTimer).toBe(0);
    expect(player.vx).toBe(0);
  });
});

describe('v2.19.0 quick potions and buffs', () => {
  it('quickHeal consumes the strongest potion first', () => {
    const world = makeWorld();
    const player = playerAt(10, 20, { hp: 10, maxHp: 100 });
    player.inventory[0] = { itemId: 'mushroom', count: 1 };
    player.inventory[1] = { itemId: 'glowing_mushroom', count: 1 };
    player.inventory[2] = { itemId: 'healing_potion', count: 2 };
    const state = makeState(world, player);
    expect(quickHeal(state)).toBe(true);
    expect(player.hp).toBe(65);
    expect(player.inventory[2]).toEqual({
      itemId: 'healing_potion',
      count: 1,
    });
    expect(player.inventory[1]?.count).toBe(1);
  });

  it('quickMana restores 100 mana and consumes one blue potion', () => {
    const world = makeWorld();
    const player = playerAt(10, 20, { mana: 20, maxMana: 200 });
    player.inventory[4] = { itemId: 'mana_potion', count: 2 };
    const state = makeState(world, player);
    expect(quickMana(state)).toBe(true);
    expect(player.mana).toBe(120);
    expect(player.inventory[4]).toEqual({ itemId: 'mana_potion', count: 1 });
  });

  it('quickBuff drinks every inactive buff potion at once', () => {
    const world = makeWorld();
    const player = playerAt(10, 20);
    player.inventory[0] = { itemId: 'ironskin_potion', count: 1 };
    player.inventory[1] = { itemId: 'swiftness_potion', count: 1 };
    player.inventory[2] = { itemId: 'regen_potion', count: 1 };
    player.inventory[3] = { itemId: 'spelunker_potion', count: 1 };
    const state = makeState(world, player);
    expect(quickBuff(state)).toBe(4);
    expect(player.buffs?.ironskinTimer).toBe(180);
    expect(player.buffs?.swiftnessTimer).toBe(180);
    expect(player.buffs?.regenTimer).toBe(180);
    expect(player.spelunkerTimer).toBe(45);
    expect(player.inventory.slice(0, 4)).toEqual([null, null, null, null]);
  });
});

describe('v2.19.0 Shift smart tool', () => {
  it('selects the best pickaxe for stone, an axe for trunks and a torch for air', () => {
    const world = makeWorld(60, 40, 30);
    const player = playerAt(10, 30);
    player.inventory[3] = { itemId: 'copper_pickaxe', count: 1 };
    player.inventory[12] = { itemId: 'iron_pickaxe', count: 1 };
    player.inventory[20] = { itemId: 'torch', count: 10 };
    const state = makeState(world, player);

    setTile(world, 12, 29, TileType.Stone);
    expect(
      resolveShiftAutoTool(
        state,
        12 * TILE_SIZE + 8,
        29 * TILE_SIZE + 8,
      ),
    ).toEqual({ slotIndex: 12, kind: 'pickaxe' });

    setTile(world, 12, 29, TileType.TreeTrunk);
    expect(
      resolveShiftAutoTool(
        state,
        12 * TILE_SIZE + 8,
        29 * TILE_SIZE + 8,
      ),
    ).toEqual({ slotIndex: 12, kind: 'axe' });

    setTile(world, 12, 29, TileType.Air);
    expect(
      resolveShiftAutoTool(
        state,
        12 * TILE_SIZE + 8,
        29 * TILE_SIZE + 8,
      ),
    ).toEqual({ slotIndex: 20, kind: 'torch' });
  });
});
