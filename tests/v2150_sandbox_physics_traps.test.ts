import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileSlope,
  TileType,
  WallType,
  type EnemyEntity,
  type FallingSandEntity,
  type GameState,
  type ItemId,
  type PlayerState,
  type RollingBoulderEntity,
  type TrapLinkData,
  type WorldData,
} from '../src/types';
import {
  SPAWN_CENTER,
  generateWorld,
} from '../src/world/WorldGen';
import {
  checkPressurePlates,
  detonateExplosivesAt,
  drawRollingBoulders,
  spawnRollingBoulder,
  updateRollingBoulders,
  type TrapCallbacks,
} from '../src/systems/TrapSystem';
import {
  MAX_PLAYER_BREATH,
  enqueueLiquidRegion,
  isPlayerHeadUnderwater,
  stepLiquidSimulation,
  updatePlayerBreath,
  type LiquidCallbacks,
} from '../src/systems/LiquidSystem';
import {
  drawFallingSands,
  isHammerItem,
  setTileSlope,
  triggerSandCollapse,
  updateFallingSands,
  useHammerAt,
  type SandboxCallbacks,
} from '../src/systems/SandAndSlopeSystem';
import {
  getTileSurfaceY,
  moveWithCollision,
  type PhysicsBody,
} from '../src/physics/Collision';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { createInitialSkeletron } from '../src/systems/SkeletronSystem';

// Vite exposes `?raw` imports through `import.meta.glob`. Declared locally so
// this test does not depend on the project's ambient Vite client typings.
declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

interface PackageManifest {
  readonly version: string;
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageManifest(): PackageManifest {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json through import.meta.glob');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('package.json did not parse to an object');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('package.json is missing a string version field');
  }
  return { version };
}

const NEW_TRAP_TILES = [
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
] as const;

const NEW_TRAP_ITEMS = [
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
  'pressure_plate',
  'dart_trap',
  'boulder',
  'explosives',
] as const satisfies readonly ItemId[];

const NEW_TRAP_RECIPE_ITEMS = [
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
  'pressure_plate',
  'boulder',
  'explosives',
] as const satisfies readonly ItemId[];

const HAMMER_ITEMS = [
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
] as const satisfies readonly ItemId[];

function requireTraps(world: WorldData): TrapLinkData[] {
  const traps = world.traps;
  if (!traps) {
    throw new Error('generated world is missing underground traps');
  }
  return traps;
}

function requireNumber(value: number | undefined, label: string): number {
  if (value === undefined) {
    throw new Error(`generated world is missing ${label}`);
  }
  return value;
}

function makeEmptyWorld(width = 80, height = 60): WorldData {
  return {
    width,
    height,
    seed: 2150,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(0),
  };
}

function makeFlatWorld(
  width = 80,
  height = 60,
  groundRow = 30,
): WorldData {
  const world = makeEmptyWorld(width, height);
  world.surfaceHeights.fill(groundRow);
  for (let ty = groundRow; ty < height; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      world.tiles[ty * width + tx] = TileType.Stone;
    }
  }
  return world;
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

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function slopeAt(world: WorldData, tx: number, ty: number): TileSlope {
  if (!world.tileSlopes) {
    return TileSlope.Full;
  }
  return world.tileSlopes[ty * world.width + tx] as TileSlope;
}

function makePlayerAt(x: number, y: number): PlayerState {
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
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    breath: MAX_PLAYER_BREATH,
    maxBreath: MAX_PLAYER_BREATH,
    drownTimer: 0,
  };
}

function makePlayerOnPlate(tx: number, ty: number): PlayerState {
  return makePlayerAt(
    tx * TILE_SIZE + 2,
    ty * TILE_SIZE - 28,
  );
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE),
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '测试首领',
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

function makeEnemy(x: number, y: number, hp = 100): EnemyEntity {
  return {
    id: 100,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 16,
    hp,
    maxHp: hp,
    damage: 10,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function makeFallingSand(
  x: number,
  y: number,
  id = 1,
): FallingSandEntity {
  return {
    id,
    x,
    y,
    vy: 0,
    tileType: TileType.SandBlock,
  };
}

function makeBoulder(
  x: number,
  y: number,
  vx = 200,
): RollingBoulderEntity {
  return {
    id: 50,
    x,
    y,
    vx,
    vy: 0,
    radius: 11,
    rotation: 0,
    life: 5,
    bounces: 0,
  };
}

function createMockContext(): CanvasRenderingContext2D {
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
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

const trapWorld = generateWorld(2026);
const trapLinks = requireTraps(trapWorld);

describe('v2.15.0 sandbox manifest, tiles, items and recipes', () => {
  it('advertises a 2.x package version with a semver shape', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers all four underground trap tiles with their drops', () => {
    for (const tile of NEW_TRAP_TILES) {
      expect(TILE_DEFS[tile]).toBeDefined();
      expect(TILE_DEFS[tile].type).toBe(tile);
      expect(TILE_DEFS[tile].name).toMatch(/[\u3400-\u9fff]/);
    }

    expect(TILE_DEFS[TileType.PressurePlate]).toMatchObject({
      solid: false,
      dropItem: 'pressure_plate',
    });
    expect(TILE_DEFS[TileType.DartTrap]).toMatchObject({
      solid: true,
      dropItem: 'dart_trap',
    });
    expect(TILE_DEFS[TileType.BoulderBlock]).toMatchObject({
      solid: true,
      dropItem: 'boulder',
    });
    expect(TILE_DEFS[TileType.Explosives]).toMatchObject({
      solid: true,
      dropItem: 'explosives',
    });
  });

  it('registers all seven new hammer and trap items', () => {
    for (const itemId of NEW_TRAP_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      const item = ITEMS[itemId];
      expect(item.id).toBe(itemId);
      expect(item.name).toMatch(/[\u3400-\u9fff]/);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.maxStack).toBeGreaterThan(0);
    }

    expect(ITEMS.wood_hammer).toMatchObject({ category: 'tool' });
    expect(ITEMS.iron_hammer).toMatchObject({ category: 'tool' });
    expect(ITEMS.pwnhammer).toMatchObject({ category: 'tool' });
    expect(ITEMS.pressure_plate).toMatchObject({
      category: 'block',
      tileType: TileType.PressurePlate,
    });
    expect(ITEMS.dart_trap).toMatchObject({
      category: 'block',
      tileType: TileType.DartTrap,
    });
    expect(ITEMS.boulder).toMatchObject({
      category: 'block',
      tileType: TileType.BoulderBlock,
    });
    expect(ITEMS.explosives).toMatchObject({
      category: 'block',
      tileType: TileType.Explosives,
    });
  });

  it('registers all six new hammer and trap recipes', () => {
    const newRecipes = RECIPES.filter((recipe) =>
      (NEW_TRAP_RECIPE_ITEMS as readonly ItemId[]).includes(
        recipe.result.itemId,
      ),
    );
    expect(newRecipes).toHaveLength(NEW_TRAP_RECIPE_ITEMS.length);

    for (const itemId of NEW_TRAP_RECIPE_ITEMS) {
      const recipe = RECIPES.find(
        (entry) => entry.result.itemId === itemId,
      );
      expect(recipe, `expected a crafting recipe for ${itemId}`).toBeDefined();
      if (!recipe) {
        continue;
      }
      expect(recipe.id).toMatch(/^craft_/);
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      expect(recipe.requiresWorkbench).toBe(true);
    }
  });
});

describe('v2.15.0 deterministic underground trap generation', () => {
  it('generates between 36 and 52 paired traps on seed 2026', () => {
    expect(trapLinks.length).toBeGreaterThanOrEqual(36);
    expect(trapLinks.length).toBeLessThanOrEqual(52);
    expect(trapWorld.traps).toBe(trapLinks);
  });

  it('includes boulder, dart and explosives trap families', () => {
    const kinds = new Set(trapLinks.map((trap) => trap.kind));
    expect(kinds.has('boulder')).toBe(true);
    expect(kinds.has('dart')).toBe(true);
    expect(kinds.has('explosives')).toBe(true);
  });

  it(
    'is 100% deterministic for the same seed',
    () => {
      const twin = generateWorld(2026);
      const twinTraps = requireTraps(twin);
      expect(twinTraps).toEqual(trapLinks);

      for (const trap of twinTraps) {
        expect(tileAt(twin, trap.plateTx, trap.plateTy)).toBe(
          tileAt(trapWorld, trap.plateTx, trap.plateTy),
        );
        expect(tileAt(twin, trap.targetTx, trap.targetTy)).toBe(
          tileAt(trapWorld, trap.targetTx, trap.targetTy),
        );
      }
    },
    20_000,
  );

  it('keeps every pair of pressure plates at least 18 tiles apart', () => {
    for (let i = 0; i < trapLinks.length; i += 1) {
      for (let j = i + 1; j < trapLinks.length; j += 1) {
        const a = trapLinks[i];
        const b = trapLinks[j];
        const dx = Math.abs(a.plateTx - b.plateTx);
        const dy = Math.abs(a.plateTy - b.plateTy);
        // The generator rejects a pair only when BOTH axes are within 18, so
        // the Chebyshev distance must always stay at 18 or more.
        const chebyshev = Math.max(dx, dy);
        expect(
          chebyshev,
          `plates ${i} and ${j} are too close (${dx},${dy})`,
        ).toBeGreaterThanOrEqual(18);
      }
    }
  });

  it('keeps traps out of oceans, the spawn plateau, the dungeon and chests', () => {
    const westOceanEnd = requireNumber(trapWorld.westOceanEndX, 'westOceanEndX');
    const eastOceanStart = requireNumber(
      trapWorld.eastOceanStartX,
      'eastOceanStartX',
    );
    const dungeonTx = requireNumber(
      trapWorld.dungeonEntranceX,
      'dungeonEntranceX',
    );
    const chestAnchors = [
      ...(trapWorld.chests ?? []),
      ...(trapWorld.storageChests ?? []),
    ];

    for (const trap of trapLinks) {
      const points = [
        { tx: trap.plateTx, ty: trap.plateTy },
        { tx: trap.targetTx, ty: trap.targetTy },
      ];
      for (const point of points) {
        expect(point.tx).toBeGreaterThan(westOceanEnd + 10);
        expect(point.tx).toBeLessThan(eastOceanStart - 10);
        expect(Math.abs(point.tx - SPAWN_CENTER)).toBeGreaterThan(32);
        expect(Math.abs(point.tx - dungeonTx)).toBeGreaterThan(34);

        for (const chest of chestAnchors) {
          const nearChest =
            Math.abs(chest.tx - point.tx) <= 8 &&
            Math.abs(chest.ty - point.ty) <= 8;
          expect(
            nearChest,
            `trap point ${point.tx},${point.ty} is next to chest ${chest.tx},${chest.ty}`,
          ).toBe(false);
        }
      }
    }
  });

  it('never suspends a solid trap directly above natural water', () => {
    for (const trap of trapLinks) {
      const below = tileAt(
        trapWorld,
        trap.targetTx,
        trap.targetTy + 1,
      );
      expect(
        below,
        `trap at ${trap.targetTx},${trap.targetTy} sits above water`,
      ).not.toBe(TileType.WaterTile);
    }
  });

  it('wires every trap to a pressure plate and the matching hardware tile', () => {
    const underworldStart =
      trapWorld.underworldStartY ?? trapWorld.height;

    for (const trap of trapLinks) {
      expect(tileAt(trapWorld, trap.plateTx, trap.plateTy)).toBe(
        TileType.PressurePlate,
      );
      const expectedTile =
        trap.kind === 'boulder'
          ? TileType.BoulderBlock
          : trap.kind === 'dart'
            ? TileType.DartTrap
            : TileType.Explosives;
      expect(tileAt(trapWorld, trap.targetTx, trap.targetTy)).toBe(
        expectedTile,
      );
      expect(trap.facing === 1 || trap.facing === -1).toBe(true);
      expect(trap.cooldown).toBe(0);
      expect(trap.triggered).toBe(false);

      const surface =
        trapWorld.surfaceHeights[trap.targetTx] ?? 0;
      expect(trap.targetTy).toBeGreaterThanOrEqual(surface + 26);
      expect(trap.targetTy).toBeLessThanOrEqual(underworldStart - 14);
    }
  });
});

describe('v2.15.0 pressure plates, rolling boulders, darts and explosives', () => {
  it('releases a rolling boulder and consumes the plate and boulder block', () => {
    const world = makeFlatWorld();
    const plateTx = 20;
    const plateTy = 25;
    const targetTy = 18;
    setTile(world, plateTx, plateTy, TileType.PressurePlate);
    setTile(world, plateTx, targetTy, TileType.BoulderBlock);
    const trap: TrapLinkData = {
      plateTx,
      plateTy,
      targetTx: plateTx,
      targetTy,
      kind: 'boulder',
      facing: 1,
      cooldown: 0,
      triggered: false,
    };
    world.traps = [trap];
    const state = makeState(world, makePlayerOnPlate(plateTx, plateTy));

    checkPressurePlates(state, 0.016);

    expect(state.rollingBoulders).toHaveLength(1);
    expect(tileAt(world, plateTx, plateTy)).toBe(TileType.Air);
    expect(tileAt(world, plateTx, targetTy)).toBe(TileType.Air);
    expect(trap.triggered).toBe(true);
    expect(trap.cooldown).toBe(99);
  });

  it('accelerates a rolling boulder downward under gravity', () => {
    const world = makeFlatWorld();
    const state = makeState(world);
    const boulder = spawnRollingBoulder(state, 20, 10);
    const startY = boulder.y;
    const startVy = boulder.vy;

    updateRollingBoulders(state, 0.1);

    expect(boulder.vy).toBeGreaterThan(startVy);
    expect(boulder.y).toBeGreaterThan(startY);
    expect(boulder.x).toBeGreaterThan(20.5 * TILE_SIZE);
  });

  it('crushes enemies that overlap a rolling boulder', () => {
    const world = makeFlatWorld();
    const state = makeState(
      world,
      makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE),
    );
    spawnRollingBoulder(state, 20, 20);
    const enemy = makeEnemy(326, 322);
    state.enemies.push(enemy);

    updateRollingBoulders(state, 0.016);

    expect(enemy.hp).toBe(10);
    expect(enemy.invulnTimer).toBeGreaterThanOrEqual(0.35);
    expect(enemy.onGround).toBe(false);
  });

  it('rolls over the player and deals boulder damage', () => {
    const world = makeFlatWorld();
    const player = makePlayerAt(322, 314);
    const state = makeState(world, player);
    spawnRollingBoulder(state, 20, 20);

    updateRollingBoulders(state, 0.016);

    expect(player.hp).toBe(35);
    expect(player.invulnTimer).toBeGreaterThan(0);
    expect(player.onGround).toBe(false);
  });

  it('shatters a rolling boulder against a solid wall', () => {
    const world = makeFlatWorld();
    setTile(world, 21, 27, TileType.Stone);
    setTile(world, 22, 27, TileType.Stone);
    const state = makeState(world);
    const boulder = spawnRollingBoulder(state, 20, 27);
    expect(state.rollingBoulders).toEqual([boulder]);

    updateRollingBoulders(state, 0.05);

    expect(state.rollingBoulders).toHaveLength(0);
    expect(boulder.vx).toBe(0);
  });

  it('fires a poison dart outside the trap mouth and respects its cooldown', () => {
    const world = makeFlatWorld();
    const plateTx = 20;
    const plateTy = 25;
    const targetTx = 25;
    const targetTy = 24;
    setTile(world, plateTx, plateTy, TileType.PressurePlate);
    setTile(world, targetTx, targetTy, TileType.DartTrap);
    const trap: TrapLinkData = {
      plateTx,
      plateTy,
      targetTx,
      targetTy,
      kind: 'dart',
      facing: -1,
      cooldown: 0,
      triggered: false,
    };
    world.traps = [trap];
    const state = makeState(world, makePlayerOnPlate(plateTx, plateTy));

    checkPressurePlates(state, 0.016);

    expect(state.projectiles).toHaveLength(1);
    const dart = state.projectiles[0];
    expect(dart.kind).toBe('poison_dart');
    expect(dart.fromPlayer).toBe(false);
    expect(dart.vx).toBe(-390);
    expect(dart.vy).toBe(0);
    expect(dart.x).toBe(targetTx * TILE_SIZE - 2);
    expect(dart.y).toBe((targetTy + 0.5) * TILE_SIZE);
    expect(trap.cooldown).toBe(3.2);

    checkPressurePlates(state, 0.1);

    expect(state.projectiles).toHaveLength(1);
    expect(trap.cooldown).toBeGreaterThan(0);
  });

  it('detonates explosives while protecting chests, dungeon, obsidian and liquids', () => {
    const world = makeFlatWorld();
    const targetTx = 20;
    const targetTy = 27;
    for (let ty = 24; ty <= 30; ty += 1) {
      for (let tx = 15; tx <= 25; tx += 1) {
        setTile(world, tx, ty, TileType.Stone);
      }
    }
    setTile(world, targetTx, targetTy, TileType.Explosives);
    setTile(world, 18, 27, TileType.ChestTile);
    setTile(world, 19, 27, TileType.StorageChest);
    setTile(world, 20, 26, TileType.DungeonBrick);
    setTile(world, 21, 27, TileType.ObsidianBrick);
    setTile(world, 22, 27, TileType.WaterTile);
    setTile(world, 23, 27, TileType.LavaTile);
    const state = makeState(world);
    state.enemies = [];
    state.player.x = 5 * TILE_SIZE;
    state.player.y = 5 * TILE_SIZE;

    detonateExplosivesAt(state, targetTx, targetTy);

    expect(tileAt(world, targetTx, targetTy)).toBe(TileType.Air);
    expect(tileAt(world, 18, 28)).toBe(TileType.Air);
    expect(tileAt(world, 20, 29)).toBe(TileType.Air);
    expect(tileAt(world, 18, 27)).toBe(TileType.ChestTile);
    expect(tileAt(world, 19, 27)).toBe(TileType.StorageChest);
    expect(tileAt(world, 20, 26)).toBe(TileType.DungeonBrick);
    expect(tileAt(world, 21, 27)).toBe(TileType.ObsidianBrick);
    expect(tileAt(world, 22, 27)).toBe(TileType.WaterTile);
    expect(tileAt(world, 23, 27)).toBe(TileType.LavaTile);
    expect(state.particles.length).toBeGreaterThan(0);
  });

  it('applies blast damage and camera shake to nearby targets', () => {
    const world = makeEmptyWorld();
    const targetTx = 20;
    const targetTy = 27;
    setTile(world, targetTx, targetTy, TileType.Explosives);
    const player = makePlayerAt(322, 426);
    const state = makeState(world, player);
    const enemy = makeEnemy(320, 432, 200);
    state.enemies.push(enemy);

    let shake: { duration: number; intensity: number } | null = null;
    let status = '';
    let breakSounds = 0;
    const callbacks: TrapCallbacks = {
      onCameraShake: (duration, intensity) => {
        shake = { duration, intensity };
      },
      onStatusMessage: (message) => {
        status = message;
      },
      onPlayBreak: () => {
        breakSounds += 1;
      },
    };

    detonateExplosivesAt(state, targetTx, targetTy, callbacks);

    expect(enemy.hp).toBe(80);
    expect(enemy.vx).toBe(280);
    expect(enemy.vy).toBe(-140);
    expect(player.hp).toBe(25);
    expect(player.invulnTimer).toBeGreaterThan(0);
    expect(shake).not.toBeNull();
    expect(shake).toEqual({ duration: 0.38, intensity: 9 });
    expect(status).toContain('炸药桶');
    expect(breakSounds).toBe(1);
  });

  it('lets a player-built plate trigger a nearby unlinked trap', () => {
    const world = makeFlatWorld();
    const plateTx = 20;
    const plateTy = 25;
    setTile(world, plateTx, plateTy, TileType.PressurePlate);
    setTile(world, plateTx + 3, plateTy - 5, TileType.BoulderBlock);
    const state = makeState(world, makePlayerOnPlate(plateTx, plateTy));

    checkPressurePlates(state, 0.016);

    expect(state.rollingBoulders).toHaveLength(1);
    expect(
      tileAt(world, plateTx + 3, plateTy - 5),
    ).toBe(TileType.Air);
    expect(state.statusMessage).toBe('');
  });

  it('draws rolling boulders on a headless mock Canvas2D context', () => {
    const world = makeFlatWorld();
    const state = makeState(world);
    spawnRollingBoulder(state, 20, 20);
    const ctx = createMockContext();

    expect(() => drawRollingBoulders(ctx, state)).not.toThrow();
  });
});

describe('v2.15.0 dynamic liquids, obsidian and underwater breath', () => {
  it('falls water vertically into the empty tile below', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 5, TileType.WaterTile);
    const state = makeState(world);
    enqueueLiquidRegion(world, 10, 5, 1);

    const changes = stepLiquidSimulation(state);

    expect(changes).toBe(1);
    expect(tileAt(world, 10, 5)).toBe(TileType.Air);
    expect(tileAt(world, 10, 6)).toBe(TileType.WaterTile);
  });

  it('falls lava vertically into the empty tile below', () => {
    const world = makeEmptyWorld();
    setTile(world, 20, 5, TileType.LavaTile);
    const state = makeState(world);
    enqueueLiquidRegion(world, 20, 5, 1);

    const changes = stepLiquidSimulation(state);

    expect(changes).toBe(1);
    expect(tileAt(world, 20, 5)).toBe(TileType.Air);
    expect(tileAt(world, 20, 6)).toBe(TileType.LavaTile);
  });

  it('spreads water sideways when the tile below is solid', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.WaterTile);
    setTile(world, 10, 11, TileType.Stone);
    setTile(world, 9, 11, TileType.Air);
    setTile(world, 11, 11, TileType.Air);
    const state = makeState(world);
    enqueueLiquidRegion(world, 10, 10, 1);

    const changes = stepLiquidSimulation(state);

    expect(changes).toBe(1);
    const flowedLeft = tileAt(world, 9, 10) === TileType.WaterTile;
    const flowedRight = tileAt(world, 11, 10) === TileType.WaterTile;
    expect(flowedLeft || flowedRight).toBe(true);

    const cliffTx = flowedLeft ? 9 : 11;
    expect(tileAt(world, cliffTx, 11)).toBe(TileType.Air);
    expect(stepLiquidSimulation(state)).toBe(1);
    expect(tileAt(world, cliffTx, 11)).toBe(TileType.WaterTile);
  });

  it('condenses lava into obsidian when touched by water and emits steam', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.WaterTile);
    setTile(world, 11, 10, TileType.LavaTile);
    const state = makeState(world);
    let splashSounds = 0;
    const callbacks: LiquidCallbacks = {
      onPlaySplash: () => {
        splashSounds += 1;
      },
    };
    enqueueLiquidRegion(world, 10, 10, 2);

    const changes = stepLiquidSimulation(state, 180, callbacks);

    expect(changes).toBe(1);
    expect(tileAt(world, 10, 10)).toBe(TileType.Air);
    expect(tileAt(world, 11, 10)).toBe(TileType.ObsidianBrick);
    expect(state.particles).toHaveLength(6);
    for (const particle of state.particles) {
      expect(['#e2e8f0', '#f8fafc']).toContain(particle.color);
    }
    expect(splashSounds).toBe(1);
  });

  it('detects the player head underwater and drains breath at 20 per second', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.WaterTile);
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.breath = MAX_PLAYER_BREATH;
    const state = makeState(world, player);

    expect(isPlayerHeadUnderwater(state)).toBe(true);

    updatePlayerBreath(state, 1);

    expect(player.breath).toBe(MAX_PLAYER_BREATH - 20);
  });

  it('halves breath drain to 10 per second with fishron wings', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.WaterTile);
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.breath = MAX_PLAYER_BREATH;
    player.accessories = ['fishron_wings', null, null];
    const state = makeState(world, player);

    updatePlayerBreath(state, 1);

    expect(player.breath).toBe(MAX_PLAYER_BREATH - 10);
  });

  it('deals 12 suffocation damage every 0.9s once breath hits zero', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.WaterTile);
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.breath = 0;
    player.drownTimer = 0;
    player.hp = 100;
    const state = makeState(world, player);
    const floatedTexts: string[] = [];
    let hurtSounds = 0;
    const callbacks: LiquidCallbacks = {
      onFloatingText: (_x, _y, text) => {
        floatedTexts.push(text);
      },
      onPlayerHurt: () => {
        hurtSounds += 1;
      },
    };

    updatePlayerBreath(state, 0.9, callbacks);

    expect(player.hp).toBe(88);
    expect(player.dead).toBe(false);
    expect(player.breath).toBe(0);
    expect(player.drownTimer).toBe(0);
    expect(floatedTexts).toEqual(['窒息 -12']);
    expect(hurtSounds).toBe(1);
  });

  it('refills breath at 95 per second after the head leaves water', () => {
    const world = makeEmptyWorld();
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.breath = 50;
    player.drownTimer = 1;
    const state = makeState(world, player);

    expect(isPlayerHeadUnderwater(state)).toBe(false);

    updatePlayerBreath(state, 1);

    expect(player.breath).toBe(145);
    expect(player.drownTimer).toBe(0);
  });
});

describe('v2.15.0 sand collapse, hammers, slopes and 45-degree walking', () => {
  it('turns an entire unsupported sand column into falling sand entities', () => {
    const world = makeEmptyWorld();
    for (let ty = 5; ty <= 8; ty += 1) {
      setTile(world, 10, ty, TileType.SandBlock);
    }
    const state = makeState(world);

    const collapsed = triggerSandCollapse(state, 10, 9);

    expect(collapsed).toBe(4);
    expect(state.fallingSands).toHaveLength(4);
    for (let ty = 5; ty <= 8; ty += 1) {
      expect(tileAt(world, 10, ty)).toBe(TileType.Air);
    }
    for (const sand of state.fallingSands ?? []) {
      expect(sand.tileType).toBe(TileType.SandBlock);
    }
  });

  it('falls under gravity and solidifies into a sand tile on the floor', () => {
    const world = makeFlatWorld(40, 30, 20);
    const state = makeState(world);
    state.fallingSands = [makeFallingSand(10 * TILE_SIZE, 5 * TILE_SIZE)];

    for (let frame = 0; frame < 40; frame += 1) {
      updateFallingSands(state, 0.05);
      if ((state.fallingSands ?? []).length === 0) {
        break;
      }
    }

    expect(state.fallingSands).toHaveLength(0);
    expect(tileAt(world, 10, 19)).toBe(TileType.SandBlock);
    expect(slopeAt(world, 10, 19)).toBe(TileSlope.Full);
  });

  it('recognises exactly the three hammer items', () => {
    for (const itemId of HAMMER_ITEMS) {
      expect(isHammerItem(itemId)).toBe(true);
    }
    expect(isHammerItem('wood_pickaxe')).toBe(false);
    expect(isHammerItem('iron_pickaxe')).toBe(false);
    expect(isHammerItem(null)).toBe(false);
    expect(isHammerItem(undefined)).toBe(false);
  });

  it('cycles solid blocks Full → Half → SlopeUpRight → SlopeUpLeft → Full', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Stone);
    const state = makeState(world);

    expect(useHammerAt(state, 10, 10)).toBe('sloped');
    expect(slopeAt(world, 10, 10)).toBe(TileSlope.Half);
    expect(useHammerAt(state, 10, 10)).toBe('sloped');
    expect(slopeAt(world, 10, 10)).toBe(TileSlope.SlopeUpRight);
    expect(useHammerAt(state, 10, 10)).toBe('sloped');
    expect(slopeAt(world, 10, 10)).toBe(TileSlope.SlopeUpLeft);
    expect(useHammerAt(state, 10, 10)).toBe('sloped');
    expect(slopeAt(world, 10, 10)).toBe(TileSlope.Full);
    expect(useHammerAt(state, 10, 10)).toBe('sloped');
    expect(slopeAt(world, 10, 10)).toBe(TileSlope.Half);
  });

  it('does not allocate slope storage when nothing is reshaped', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Stone);
    const state = makeState(world);

    expect(world.tileSlopes).toBeUndefined();
    expect(useHammerAt(state, 5, 5)).toBe('none');
    expect(world.tileSlopes).toBeUndefined();

    setTileSlope(world, 10, 10, TileSlope.Full);
    expect(world.tileSlopes).toBeUndefined();
  });

  it('breaks wood walls and drops a wood wall item', () => {
    const world = makeEmptyWorld();
    world.walls![10 * world.width + 10] = WallType.WoodWall;
    const state = makeState(world);
    let dropped: { itemId: ItemId; count: number } | null = null;
    const callbacks: SandboxCallbacks = {
      onDropItem: (_x, _y, itemId, count) => {
        dropped = { itemId, count };
      },
    };

    const result = useHammerAt(state, 10, 10, callbacks);

    expect(result).toBe('wall_broken');
    expect(world.walls?.[10 * world.width + 10]).toBe(WallType.None);
    expect(dropped).toEqual({ itemId: 'wood_wall', count: 1 });
  });

  it('refuses to break dungeon walls before Skeletron and allows it afterwards', () => {
    const world = makeEmptyWorld();
    world.walls![10 * world.width + 10] = WallType.DungeonWall;
    const state = makeState(world);
    const skeletron = createInitialSkeletron();
    state.skeletron = skeletron;
    const messages: string[] = [];
    const callbacks: SandboxCallbacks = {
      onStatusMessage: (message) => {
        messages.push(message);
      },
    };

    expect(useHammerAt(state, 10, 10, callbacks)).toBe('none');
    expect(world.walls?.[10 * world.width + 10]).toBe(
      WallType.DungeonWall,
    );
    expect(messages.some((message) => message.includes('骷髅王'))).toBe(
      true,
    );

    skeletron.defeated = true;
    expect(useHammerAt(state, 10, 10, callbacks)).toBe('wall_broken');
    expect(world.walls?.[10 * world.width + 10]).toBe(WallType.None);
  });

  it('computes exact Full, Half and 45-degree slope surface heights', () => {
    const world = makeEmptyWorld();
    setTile(world, 10, 10, TileType.Stone);
    const tileTop = 10 * TILE_SIZE;
    const tileLeft = 10 * TILE_SIZE;

    expect(getTileSurfaceY(world, 10, 10, tileLeft)).toBe(tileTop);

    setTileSlope(world, 10, 10, TileSlope.Half);
    expect(getTileSurfaceY(world, 10, 10, tileLeft)).toBe(
      tileTop + TILE_SIZE * 0.5,
    );
    expect(getTileSurfaceY(world, 10, 10, tileLeft + TILE_SIZE)).toBe(
      tileTop + TILE_SIZE * 0.5,
    );

    setTileSlope(world, 10, 10, TileSlope.SlopeUpRight);
    expect(getTileSurfaceY(world, 10, 10, tileLeft)).toBe(
      tileTop + TILE_SIZE,
    );
    expect(getTileSurfaceY(world, 10, 10, tileLeft + TILE_SIZE / 2)).toBe(
      tileTop + TILE_SIZE / 2,
    );
    expect(getTileSurfaceY(world, 10, 10, tileLeft + TILE_SIZE)).toBe(
      tileTop,
    );

    setTileSlope(world, 10, 10, TileSlope.SlopeUpLeft);
    expect(getTileSurfaceY(world, 10, 10, tileLeft)).toBe(tileTop);
    expect(getTileSurfaceY(world, 10, 10, tileLeft + TILE_SIZE / 2)).toBe(
      tileTop + TILE_SIZE / 2,
    );
    expect(getTileSurfaceY(world, 10, 10, tileLeft + TILE_SIZE)).toBe(
      tileTop + TILE_SIZE,
    );

    expect(getTileSurfaceY(world, 11, 10, tileLeft + TILE_SIZE)).toBeNull();
  });

  it('auto-climbs a SlopeUpRight ramp while running right without losing vx', () => {
    const world = makeFlatWorld(40, 40, 20);
    setTile(world, 10, 19, TileType.Stone);
    setTileSlope(world, 10, 19, TileSlope.SlopeUpRight);
    const body: PhysicsBody = {
      x: 9 * TILE_SIZE + 14,
      y: 20 * TILE_SIZE - 28,
      vx: 120,
      vy: 0,
      width: 12,
      height: 28,
      onGround: true,
    };
    const startY = body.y;

    moveWithCollision(world, body, 0.05);

    expect(body.vx).toBe(120);
    expect(body.y).toBeLessThan(startY);
    expect(body.y).toBeCloseTo(19 * TILE_SIZE - 28, 6);
    expect(body.onGround).toBe(true);
  });

  it('auto-climbs a SlopeUpLeft ramp while running left without losing vx', () => {
    const world = makeFlatWorld(40, 40, 20);
    setTile(world, 10, 19, TileType.Stone);
    setTileSlope(world, 10, 19, TileSlope.SlopeUpLeft);
    const body: PhysicsBody = {
      x: 10 * TILE_SIZE + 10,
      y: 20 * TILE_SIZE - 28,
      vx: -120,
      vy: 0,
      width: 12,
      height: 28,
      onGround: true,
    };
    const startY = body.y;

    moveWithCollision(world, body, 0.1);

    expect(body.vx).toBe(-120);
    expect(body.y).toBeLessThan(startY);
    expect(body.y).toBeCloseTo(19 * TILE_SIZE - 28, 6);
    expect(body.onGround).toBe(true);
  });

  it('auto-steps onto a Half block while running right without losing vx', () => {
    const world = makeFlatWorld(40, 40, 20);
    setTile(world, 10, 19, TileType.Stone);
    setTileSlope(world, 10, 19, TileSlope.Half);
    const body: PhysicsBody = {
      x: 9 * TILE_SIZE + 14,
      y: 20 * TILE_SIZE - 28,
      vx: 120,
      vy: 0,
      width: 12,
      height: 28,
      onGround: true,
    };

    moveWithCollision(world, body, 0.05);

    expect(body.vx).toBe(120);
    expect(body.y).toBeCloseTo(19 * TILE_SIZE + 8 - 28, 6);
    expect(body.onGround).toBe(true);
  });

  it('draws falling sand on a headless mock Canvas2D context', () => {
    const world = makeEmptyWorld();
    const state = makeState(world);
    state.fallingSands = [makeFallingSand(8 * TILE_SIZE, 3 * TILE_SIZE)];
    const ctx = createMockContext();

    expect(() => drawFallingSands(ctx, state)).not.toThrow();
  });
});

describe('v2.15.0 save persistence for slopes, traps and transient physics', () => {
  it('round-trips tileSlopes (Base64 RLE) and the trap list', () => {
    const world = makeFlatWorld(24, 20, 15);
    world.tileSlopes = new Uint8Array(world.width * world.height);
    world.tileSlopes[4 * world.width + 3] = TileSlope.SlopeUpRight;
    world.tileSlopes[8 * world.width + 9] = TileSlope.Half;
    const trap: TrapLinkData = {
      plateTx: 7,
      plateTy: 9,
      targetTx: 7,
      targetTy: 3,
      kind: 'boulder',
      facing: 1,
      cooldown: 0,
      triggered: false,
    };
    world.traps = [trap];
    const state = makeState(world);
    const json = serializeGameState(state);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(typeof parsed.tileSlopesB64).toBe('string');
    expect(Array.isArray(parsed.traps)).toBe(true);

    const restored = makeState(makeFlatWorld(24, 20, 15));
    expect(deserializeGameState(json, restored)).toBe(true);

    expect(restored.world.tileSlopes).toBeDefined();
    expect(slopeAt(restored.world, 3, 4)).toBe(TileSlope.SlopeUpRight);
    expect(slopeAt(restored.world, 9, 8)).toBe(TileSlope.Half);
    expect(slopeAt(restored.world, 0, 0)).toBe(TileSlope.Full);
    expect(restored.world.traps).toEqual([trap]);
  });

  it('loads legacy saves without slope/trap keys and resets transient physics', () => {
    const world = makeFlatWorld(24, 20, 15);
    setTileSlope(world, 3, 4, TileSlope.SlopeUpRight);
    world.traps = [
      {
        plateTx: 7,
        plateTy: 9,
        targetTx: 7,
        targetTy: 3,
        kind: 'dart',
        facing: -1,
        cooldown: 0,
        triggered: false,
      },
    ];
    const json = serializeGameState(makeState(world));
    const parsed = JSON.parse(json) as Record<string, unknown>;
    delete parsed.tileSlopesB64;
    delete parsed.traps;

    const restored = makeState(makeFlatWorld(24, 20, 15));
    restored.player.breath = 0;
    restored.player.maxBreath = MAX_PLAYER_BREATH;
    restored.player.drownTimer = 1;
    restored.fallingSands = [
      makeFallingSand(3 * TILE_SIZE, 3 * TILE_SIZE),
    ];
    restored.rollingBoulders = [makeBoulder(4 * TILE_SIZE, 4 * TILE_SIZE)];

    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);

    expect(restored.world.tileSlopes).toBeUndefined();
    expect(restored.world.traps).toBeUndefined();
    expect(restored.player.breath).toBe(MAX_PLAYER_BREATH);
    expect(restored.player.drownTimer).toBe(0);
    expect(restored.fallingSands).toEqual([]);
    expect(restored.rollingBoulders).toEqual([]);
  });
});
