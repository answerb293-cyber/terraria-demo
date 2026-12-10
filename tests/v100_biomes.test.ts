import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  TILE_SIZE,
  UNDERWORLD_START_Y,
  WORLD_WIDTH,
} from '../src/constants';
import {
  TileType,
  type GameState,
  type ItemId,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  DESERT_END_X,
  DESERT_START_X,
  DUNGEON_X,
  JUNGLE_END_X,
  JUNGLE_START_X,
  SNOW_END_X,
  SNOW_START_X,
  SPAWN_CENTER,
  generateWorld,
  getTile,
} from '../src/world/WorldGen';
import {
  computeParallaxWeights,
  getBiomeAtTile,
  getBiomeLabel,
} from '../src/render/parallax';

const SEED = 2026;
const SURFACE_Y = 60;
const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 320;

const world = generateWorld(SEED);

function countTilesInRange(
  target: WorldData,
  startX: number,
  endX: number,
  startY: number,
  endY: number,
  tile: TileType,
): number {
  let count = 0;
  for (let y = startY; y <= endY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      if (getTile(target, x, y) === tile) {
        count += 1;
      }
    }
  }
  return count;
}

function isInsideMushroomMudFootprint(
  target: WorldData,
  x: number,
  y: number,
): boolean {
  for (const zone of target.mushroomZones ?? []) {
    // UndergroundGen lays the mud floor at `cy + halfW`-ish depth with a
    // slightly curved span, so allow the full half-width plus thickness.
    const floorBottom =
      Math.floor((zone.minTy + zone.maxTy) / 2) +
      Math.ceil((zone.maxTx - zone.minTx) / 2) +
      4;
    if (
      x >= zone.minTx &&
      x <= zone.maxTx &&
      y >= zone.minTy &&
      y <= floorBottom
    ) {
      return true;
    }
  }
  return false;
}

function makePlayer(): PlayerState {
  return {
    x: 100 * TILE_SIZE,
    y: SURFACE_Y * TILE_SIZE,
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
    spawnX: 100 * TILE_SIZE,
    spawnY: SURFACE_Y * TILE_SIZE,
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

function makeState(target: WorldData): GameState {
  return {
    world: target,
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
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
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

function placeCamera(state: GameState, tx: number, ty: number): void {
  state.camera.x = tx * TILE_SIZE + TILE_SIZE / 2 - state.camera.width / 2;
  state.camera.y = ty * TILE_SIZE + TILE_SIZE / 2 - state.camera.height / 2;
}

function findChestWith(target: WorldData, itemId: ItemId) {
  return (target.chests ?? []).find((chest) =>
    chest.items.some((item) => item.itemId === itemId),
  );
}

describe('v1.0.0 biome metadata & determinism', () => {
  it('exports the exact biome bands and attaches them to WorldData', () => {
    expect({ SNOW_START_X, SNOW_END_X }).toEqual({
      SNOW_START_X: Math.floor(WORLD_WIDTH * 0.17),
      SNOW_END_X: Math.floor(WORLD_WIDTH * 0.29),
    });
    expect({ DESERT_START_X, DESERT_END_X }).toEqual({
      DESERT_START_X: Math.floor(WORLD_WIDTH * 0.42),
      DESERT_END_X: Math.floor(WORLD_WIDTH * 0.53),
    });
    expect({ JUNGLE_START_X, JUNGLE_END_X }).toEqual({
      JUNGLE_START_X: Math.floor(WORLD_WIDTH * 0.54),
      JUNGLE_END_X: Math.floor(WORLD_WIDTH * 0.65),
    });

    expect(world.snowStartX).toBe(SNOW_START_X);
    expect(world.snowEndX).toBe(SNOW_END_X);
    expect(world.desertStartX).toBe(DESERT_START_X);
    expect(world.desertEndX).toBe(DESERT_END_X);
    expect(world.jungleStartX).toBe(JUNGLE_START_X);
    expect(world.jungleEndX).toBe(JUNGLE_END_X);
  });

  it('generates identical biome worlds for the same seed', () => {
    const again = generateWorld(SEED);
    expect(Array.from(again.tiles)).toEqual(Array.from(world.tiles));
    expect(Array.from(again.surfaceHeights)).toEqual(
      Array.from(world.surfaceHeights),
    );
    expect(again.chests).toEqual(world.chests);
    expect(again.snowStartX).toBe(world.snowStartX);
    expect(again.jungleEndX).toBe(world.jungleEndX);
  });
});

describe('v1.0.0 Snow biome', () => {
  it('uses SnowBlock on every snow surface column', () => {
    for (let x = SNOW_START_X; x <= SNOW_END_X; x += 1) {
      expect(getTile(world, x, world.surfaceHeights[x])).toBe(
        TileType.SnowBlock,
      );
    }
    expect(getTile(world, SNOW_START_X - 1, world.surfaceHeights[SNOW_START_X - 1])).toBe(
      TileType.Grass,
    );
    expect(getTile(world, SNOW_END_X + 1, world.surfaceHeights[SNOW_END_X + 1])).toBe(
      TileType.Grass,
    );
  });

  it('layers SnowBlock above IceBlock with no forest stone left behind', () => {
    const sampleX = SNOW_START_X + 20;
    const surface = world.surfaceHeights[sampleX];
    expect(getTile(world, sampleX, surface + 1)).toBe(TileType.SnowBlock);
    expect(getTile(world, sampleX, surface + 3)).toBe(TileType.SnowBlock);

    const deepTop = surface + 12;
    const deepBottom = UNDERWORLD_START_Y - 4;
    expect(
      countTilesInRange(
        world,
        SNOW_START_X,
        SNOW_END_X,
        deepTop,
        deepBottom,
        TileType.IceBlock,
      ),
    ).toBeGreaterThan(100);
    expect(
      countTilesInRange(
        world,
        SNOW_START_X,
        SNOW_END_X,
        surface + 1,
        deepBottom,
        TileType.Stone,
      ),
    ).toBe(0);
  });
});

describe('v1.0.0 Desert biome', () => {
  it('uses SandBlock on every desert surface column', () => {
    for (let x = DESERT_START_X; x <= DESERT_END_X; x += 1) {
      expect(getTile(world, x, world.surfaceHeights[x])).toBe(
        TileType.SandBlock,
      );
    }
    expect(
      getTile(
        world,
        DESERT_START_X - 1,
        world.surfaceHeights[DESERT_START_X - 1],
      ),
    ).toBe(TileType.Grass);
  });

  it('layers SandBlock above SandstoneBlock deep underground', () => {
    const sampleX = DESERT_START_X + 20;
    const surface = world.surfaceHeights[sampleX];
    expect(getTile(world, sampleX, surface + 1)).toBe(TileType.SandBlock);
    expect(getTile(world, sampleX, surface + 3)).toBe(TileType.SandBlock);

    const deepTop = surface + 12;
    const deepBottom = UNDERWORLD_START_Y - 4;
    expect(
      countTilesInRange(
        world,
        DESERT_START_X,
        DESERT_END_X,
        deepTop,
        deepBottom,
        TileType.SandstoneBlock,
      ),
    ).toBeGreaterThan(100);
    expect(
      countTilesInRange(
        world,
        DESERT_START_X,
        DESERT_END_X,
        surface + 1,
        deepBottom,
        TileType.Stone,
      ),
    ).toBe(0);
  });
});

describe('v1.0.0 Jungle biome', () => {
  it('uses JungleGrass on the surface and MudBlock all the way down', () => {
    for (let x = JUNGLE_START_X; x <= JUNGLE_END_X; x += 1) {
      expect(getTile(world, x, world.surfaceHeights[x])).toBe(
        TileType.JungleGrass,
      );
    }
    const sampleX = JUNGLE_START_X + 20;
    const surface = world.surfaceHeights[sampleX];
    expect(getTile(world, sampleX, surface + 1)).toBe(TileType.MudBlock);
    expect(getTile(world, sampleX, surface + 5)).toBe(TileType.MudBlock);
    expect(
      countTilesInRange(
        world,
        JUNGLE_START_X,
        JUNGLE_END_X,
        surface + 1,
        UNDERWORLD_START_Y - 4,
        TileType.MudBlock,
      ),
    ).toBeGreaterThan(100);
    expect(
      countTilesInRange(
        world,
        JUNGLE_START_X,
        JUNGLE_END_X,
        surface + 1,
        UNDERWORLD_START_Y - 4,
        TileType.Stone,
      ),
    ).toBe(0);
  });
});

describe('v1.0.0 forest & corruption preservation', () => {
  it('keeps the spawn forest grassy and free of biome tiles', () => {
    for (const x of [SPAWN_CENTER - 8, SPAWN_CENTER, SPAWN_CENTER + 8]) {
      expect(getTile(world, x, world.surfaceHeights[x])).toBe(TileType.Grass);
    }
    let violations = 0;
    for (let x = SNOW_END_X + 1; x <= DESERT_START_X - 1; x += 1) {
      for (let y = 0; y < UNDERWORLD_START_Y; y += 1) {
        const tile = getTile(world, x, y);
        if (
          tile === TileType.SnowBlock ||
          tile === TileType.IceBlock ||
          tile === TileType.SandBlock ||
          tile === TileType.SandstoneBlock ||
          tile === TileType.JungleGrass
        ) {
          violations += 1;
        } else if (
          tile === TileType.MudBlock &&
          !isInsideMushroomMudFootprint(world, x, y)
        ) {
          violations += 1;
        }
      }
    }
    expect(violations).toBe(0);
  });

  it('keeps corruption grass, ebonstone and demonite intact', () => {
    const corruptionStartX = world.corruptionStartX ?? 0;
    expect(corruptionStartX).toBe(Math.floor(world.width * 0.66));

    // Fissures can open a handful of surface columns, so count the intact
    // corrupt-grass surface rather than pinning a single deterministic column.
    let corruptSurfaceColumns = 0;
    for (let x = corruptionStartX; x < world.width; x += 1) {
      if (getTile(world, x, world.surfaceHeights[x]) === TileType.CorruptGrass) {
        corruptSurfaceColumns += 1;
      }
    }
    expect(corruptSurfaceColumns).toBeGreaterThan(30);

    expect(
      countTilesInRange(
        world,
        corruptionStartX,
        world.width - 1,
        world.surfaceHeights[corruptionStartX],
        UNDERWORLD_START_Y - 4,
        TileType.Ebonstone,
      ),
    ).toBeGreaterThan(100);
    expect(
      countTilesInRange(
        world,
        corruptionStartX,
        world.width - 1,
        0,
        UNDERWORLD_START_Y - 4,
        TileType.DemoniteOre,
      ),
    ).toBeGreaterThan(30);

    for (let x = corruptionStartX; x < world.width; x += 1) {
      expect(getTile(world, x, world.surfaceHeights[x])).not.toBe(
        TileType.JungleGrass,
      );
    }
  });
});

describe('v1.0.0 biome treasure chests', () => {
  it('places the snow ice vault with ice_blade, frost_core and potions', () => {
    const chest = findChestWith(world, 'ice_blade');
    expect(chest).toBeDefined();
    expect(chest?.tx).toBe(Math.floor((SNOW_START_X + SNOW_END_X) / 2));
    expect(getTile(world, chest?.tx ?? 0, chest?.ty ?? 0)).toBe(
      TileType.ChestTile,
    );
    expect(chest?.items).toEqual([
      { itemId: 'ice_blade', count: 1 },
      { itemId: 'frost_core', count: 2 },
      { itemId: 'healing_potion', count: 2 },
    ]);
  });

  it('places the desert pyramid vault with mandible_blade and sandstone', () => {
    const chest = findChestWith(world, 'mandible_blade');
    expect(chest).toBeDefined();
    expect(chest?.tx).toBe(Math.floor((DESERT_START_X + DESERT_END_X) / 2));
    expect(getTile(world, chest?.tx ?? 0, chest?.ty ?? 0)).toBe(
      TileType.ChestTile,
    );
    expect(chest?.items).toEqual([
      { itemId: 'mandible_blade', count: 1 },
      { itemId: 'sandstone_block', count: 25 },
      { itemId: 'healing_potion', count: 2 },
    ]);
  });

  it('places the jungle shrine vault with blade_of_grass and abeemination', () => {
    const chest = findChestWith(world, 'blade_of_grass');
    expect(chest).toBeDefined();
    expect(chest?.tx).toBe(Math.floor((JUNGLE_START_X + JUNGLE_END_X) / 2));
    expect(getTile(world, chest?.tx ?? 0, chest?.ty ?? 0)).toBe(
      TileType.ChestTile,
    );
    expect(chest?.items).toEqual([
      { itemId: 'blade_of_grass', count: 1 },
      { itemId: 'abeemination', count: 1 },
      { itemId: 'healing_potion', count: 3 },
    ]);
  });

  it('keeps every chest anchored to a real chest tile', () => {
    const chests = world.chests ?? [];
    expect(chests.length).toBeGreaterThanOrEqual(6);
    expect(chests.length).toBeLessThanOrEqual(8);
    for (const chest of chests) {
      expect(getTile(world, chest.tx, chest.ty)).toBe(TileType.ChestTile);
      expect(chest.opened).toBe(false);
      expect(chest.items.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('v1.0.0 getBiomeAtTile', () => {
  it('classifies all seven biome regions with the documented precedence', () => {
    expect(getBiomeAtTile(world, 200, UNDERWORLD_START_Y)).toBe('underworld');
    expect(getBiomeAtTile(world, DUNGEON_X, (world.dungeonEntranceY ?? 52) - 5)).toBe(
      'dungeon',
    );
    expect(
      getBiomeAtTile(world, (world.corruptionStartX ?? 1108) + 10, 60),
    ).toBe('corruption');
    expect(getBiomeAtTile(world, SNOW_START_X + 20, 60)).toBe('snow');
    expect(getBiomeAtTile(world, DESERT_START_X + 20, 60)).toBe('desert');
    expect(getBiomeAtTile(world, JUNGLE_START_X + 20, 60)).toBe('jungle');
    expect(getBiomeAtTile(world, SPAWN_CENTER, 60)).toBe('forest');
  });

  it('returns forest for legacy worlds without biome or dungeon bounds', () => {
    const legacy = generateWorld(SEED);
    legacy.snowStartX = undefined;
    legacy.snowEndX = undefined;
    legacy.desertStartX = undefined;
    legacy.desertEndX = undefined;
    legacy.jungleStartX = undefined;
    legacy.jungleEndX = undefined;
    legacy.dungeonEntranceX = undefined;
    legacy.dungeonEntranceY = undefined;
    legacy.corruptionStartX = undefined;
    legacy.underworldStartY = undefined;

    expect(getBiomeAtTile(legacy, 320, 60)).toBe('forest');
    expect(getBiomeAtTile(legacy, 950, 60)).toBe('forest');
    expect(getBiomeAtTile(legacy, 1300, 60)).toBe('forest');
  });
});

describe('v1.0.0 getBiomeLabel', () => {
  it('localises every biome id', () => {
    const labels: [Parameters<typeof getBiomeLabel>[0], string][] = [
      ['forest', '森林'],
      ['snow', '雪原'],
      ['desert', '沙漠'],
      ['jungle', '丛林'],
      ['corruption', '腐化'],
      ['dungeon', '地牢'],
      ['underworld', '地狱'],
    ];
    for (const [biome, label] of labels) {
      expect(getBiomeLabel(biome)).toBe(label);
    }
  });
});

describe('v1.0.0 parallax biome weights', () => {
  it('ramps snow, desert and jungle weights smoothly from 0 to 1', () => {
    const state = makeState(world);

    placeCamera(state, SNOW_START_X - 12, SURFACE_Y);
    expect(computeParallaxWeights(state).snowWeight).toBe(0);
    placeCamera(state, SNOW_START_X - 6, SURFACE_Y);
    const snowEdge = computeParallaxWeights(state).snowWeight;
    expect(snowEdge).toBeGreaterThan(0);
    expect(snowEdge).toBeLessThan(1);
    placeCamera(state, SNOW_START_X, SURFACE_Y);
    expect(computeParallaxWeights(state).snowWeight).toBe(1);
    placeCamera(state, SNOW_END_X, SURFACE_Y);
    expect(computeParallaxWeights(state).snowWeight).toBe(1);
    placeCamera(state, SNOW_END_X + 6, SURFACE_Y);
    const snowFade = computeParallaxWeights(state).snowWeight;
    expect(snowFade).toBeGreaterThan(0);
    expect(snowFade).toBeLessThan(1);
    placeCamera(state, SNOW_END_X + 12, SURFACE_Y);
    expect(computeParallaxWeights(state).snowWeight).toBe(0);

    placeCamera(state, DESERT_START_X + 20, SURFACE_Y);
    expect(computeParallaxWeights(state).desertWeight).toBe(1);
    placeCamera(state, JUNGLE_START_X + 20, SURFACE_Y);
    expect(computeParallaxWeights(state).jungleWeight).toBe(1);
  });

  it('keeps all three weights at zero on legacy worlds without bounds', () => {
    const legacy = generateWorld(SEED);
    legacy.snowStartX = undefined;
    legacy.snowEndX = undefined;
    legacy.desertStartX = undefined;
    legacy.desertEndX = undefined;
    legacy.jungleStartX = undefined;
    legacy.jungleEndX = undefined;
    const state = makeState(legacy);

    for (const tx of [
      SNOW_START_X,
      DESERT_START_X + 20,
      JUNGLE_START_X + 20,
    ]) {
      placeCamera(state, tx, SURFACE_Y);
      const weights = computeParallaxWeights(state);
      expect(weights.snowWeight).toBe(0);
      expect(weights.desertWeight).toBe(0);
      expect(weights.jungleWeight).toBe(0);
    }
  });

  it('clips every biome weight for far-away and wrapped camera positions', () => {
    const state = makeState(world);
    for (const tx of [-50, 0, 320, 750, 950, 1679, 1900]) {
      placeCamera(state, tx, SURFACE_Y);
      const weights = computeParallaxWeights(state);
      for (const value of [
        weights.snowWeight,
        weights.desertWeight,
        weights.jungleWeight,
      ]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });
});
