import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type BiomeId,
  type GameState,
  type ItemId,
  type NpcEntity,
  type NpcKind,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  computeTileEdgeMask,
  detectTreeCanopies,
  getTreeBiomeStyle,
  isFramableTerrainTile,
} from '../src/render/TerrariaVisuals';
import {
  computeEntitySubmersion,
  computeWaterTileAppearance,
  sampleCombinedTileLight,
} from '../src/render/WaterVisuals';
import { updateLighting } from '../src/world/Lighting';
import {
  GUIDE_DIALOGUES,
  getGuideDialogues,
  interactWithNpc,
} from '../src/systems/TownSystem';

const WORLD_WIDTH = 40;
const WORLD_HEIGHT = 40;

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

function getLight(world: WorldData, tx: number, ty: number): number {
  return world.light[ty * world.width + tx];
}

function fillTiles(
  world: WorldData,
  tx0: number,
  ty0: number,
  tx1: number,
  ty1: number,
  tile: TileType,
): void {
  for (let ty = ty0; ty <= ty1; ty += 1) {
    for (let tx = tx0; tx <= tx1; tx += 1) {
      setTile(world, tx, ty, tile);
    }
  }
}

function makeWorld(
  width: number = WORLD_WIDTH,
  height: number = WORLD_HEIGHT,
  surfaceY: number = 20,
): WorldData {
  return {
    width,
    height,
    seed: 1700,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(surfaceY),
    skyIslands: [],
  };
}

function makePlayer(
  x: number = 0,
  y: number = 0,
  held: ItemId | null = null,
): PlayerState {
  const inventory = Array.from(
    { length: INVENTORY_SIZE },
    () => null,
  ) as PlayerState['inventory'];
  if (held !== null) {
    inventory[0] = { itemId: held, count: 1 };
  }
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
    inventory,
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeNpc(
  kind: NpcKind,
  x: number,
  y: number,
  name: string = kind,
): NpcEntity {
  return {
    id: 1,
    kind,
    name,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    homeX: x,
    homeY: y,
    aiTimer: 0,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

function makeState(
  world: WorldData,
  player: PlayerState,
  npcs: NpcEntity[],
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    npcs,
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

function paintTree(world: WorldData, trunkX: number, groundY: number): void {
  world.surfaceHeights.fill(groundY);
  for (let y = groundY - 6; y < groundY; y += 1) {
    setTile(world, trunkX, y, TileType.TreeTrunk);
  }
  for (let dy = -9; dy <= -7; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      setTile(world, trunkX + dx, groundY + dy, TileType.TreeLeaves);
    }
  }
  setTile(world, trunkX, groundY, TileType.Grass);
}

function makeWaterWorld(): WorldData {
  const world = makeWorld(20, 20, 0);
  fillTiles(world, 0, 0, world.width - 1, world.height - 1, TileType.WaterTile);
  world.light.fill(0);
  return world;
}

function makeGuideWorld(): WorldData {
  return makeWorld();
}

interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

function parseRgba(fill: string): RgbChannels {
  const match = /rgba?\(([^)]+)\)/.exec(fill);
  if (!match) {
    throw new Error(`Unparseable rgba colour: ${fill}`);
  }
  const parts = match[1].split(',').map((part) => Number(part.trim()));
  return { r: parts[0], g: parts[1], b: parts[2] };
}

function bodyFillLuminance(fill: string): number {
  const { r, g, b } = parseRgba(fill);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('v1.7.0 terraria visual framing', () => {
  it('treats solid terrain blocks as framable', () => {
    for (const tile of [
      TileType.Grass,
      TileType.Stone,
      TileType.SnowBlock,
      TileType.JungleGrass,
      TileType.DungeonBrick,
    ]) {
      expect(isFramableTerrainTile(tile)).toBe(true);
    }
  });

  it('rejects air, water, vegetation and torches as non-framable', () => {
    for (const tile of [
      TileType.Air,
      TileType.WaterTile,
      TileType.TreeTrunk,
      TileType.TreeLeaves,
      TileType.Torch,
    ]) {
      expect(isFramableTerrainTile(tile)).toBe(false);
    }
  });
});

describe('v1.7.0 tile edge mask', () => {
  it('exposes all four edges of an isolated block', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.Stone);

    expect(computeTileEdgeMask(world, 20, 20)).toEqual({
      top: true,
      bottom: true,
      left: true,
      right: true,
    });
  });

  it('exposes no edges for a fully buried block', () => {
    const world = makeWorld();
    fillTiles(world, 19, 19, 21, 21, TileType.Stone);

    expect(computeTileEdgeMask(world, 20, 20)).toEqual({
      top: false,
      bottom: false,
      left: false,
      right: false,
    });
  });

  it('exposes only the top edge of a surface grass block', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.Grass);
    setTile(world, 19, 20, TileType.Stone);
    setTile(world, 21, 20, TileType.Stone);
    setTile(world, 20, 21, TileType.Stone);

    expect(computeTileEdgeMask(world, 20, 20)).toEqual({
      top: true,
      bottom: false,
      left: false,
      right: false,
    });
  });

  it('exposes only the cliff-facing left edge of a stone block', () => {
    const world = makeWorld();
    fillTiles(world, 20, 19, 21, 21, TileType.Stone);

    expect(computeTileEdgeMask(world, 20, 20)).toEqual({
      top: false,
      bottom: false,
      left: true,
      right: false,
    });
  });
});

describe('v1.7.0 tree biome styles', () => {
  it('returns forest over plain grass', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.TreeTrunk);
    setTile(world, 20, 21, TileType.Grass);

    expect(getTreeBiomeStyle(world, 20, 20)).toBe('forest');
  });

  it('returns snow over snow or ice blocks', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.TreeTrunk);
    setTile(world, 20, 21, TileType.SnowBlock);

    expect(getTreeBiomeStyle(world, 20, 20)).toBe('snow');
  });

  it('returns jungle over jungle grass', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.TreeTrunk);
    setTile(world, 20, 21, TileType.JungleGrass);

    expect(getTreeBiomeStyle(world, 20, 20)).toBe('jungle');
  });

  it('returns corruption over corrupt grass or ebonstone', () => {
    const corruptGrassWorld = makeWorld();
    setTile(corruptGrassWorld, 20, 20, TileType.TreeTrunk);
    setTile(corruptGrassWorld, 20, 21, TileType.CorruptGrass);

    const ebonstoneWorld = makeWorld();
    setTile(ebonstoneWorld, 20, 20, TileType.TreeTrunk);
    setTile(ebonstoneWorld, 20, 21, TileType.Ebonstone);

    expect(getTreeBiomeStyle(corruptGrassWorld, 20, 20)).toBe('corruption');
    expect(getTreeBiomeStyle(ebonstoneWorld, 20, 20)).toBe('corruption');
  });
});

describe('v1.7.0 tree canopy detection', () => {
  it('detects one crown for a 3x3 leaf cluster instead of one per leaf', () => {
    const world = makeWorld();
    paintTree(world, 20, 25);

    const canopies = detectTreeCanopies(world, 10, 30, 10, 30);

    expect(canopies).toHaveLength(1);
    expect(canopies[0].anchorTx).toBe(20);
    expect(canopies[0].anchorTy).toBe(18);
    expect(canopies[0].style).toBe('forest');
  });

  it('preserves the crown height in trunk tiles', () => {
    const world = makeWorld();
    paintTree(world, 20, 25);

    const canopies = detectTreeCanopies(world, 10, 30, 10, 30);

    expect(canopies).toHaveLength(1);
    expect(canopies[0].heightTiles).toBe(6);
  });

  it('still detects orphan floating leaves after the trunk is removed', () => {
    const world = makeWorld();
    paintTree(world, 20, 25);
    for (let y = 19; y < 25; y += 1) {
      setTile(world, 20, y, TileType.Air);
    }

    const canopies = detectTreeCanopies(world, 10, 30, 10, 30);

    expect(canopies.length).toBeGreaterThanOrEqual(1);
    expect(canopies.some((canopy) => canopy.anchorTy === 16)).toBe(true);
  });
});

describe('v1.7.0 water light attenuation', () => {
  it('attenuates sunlight through stacked water so deeper water is darker', () => {
    const world = makeWorld(6, 16, 7);
    fillTiles(world, 0, 7, 5, 7, TileType.Grass);
    fillTiles(world, 0, 2, 5, 6, TileType.WaterTile);

    updateLighting(world, 1);

    const surface = getLight(world, 2, 2);
    const middle = getLight(world, 2, 4);
    const deep = getLight(world, 2, 6);
    expect(surface).toBeLessThan(1);
    expect(surface).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(deep);
  });

  it('lets a torch pierce the darkness of deep water', () => {
    const withoutTorch = makeWorld(12, 20, 0);
    fillTiles(withoutTorch, 1, 4, 6, 12, TileType.WaterTile);
    updateLighting(withoutTorch, 0);

    const withTorch = makeWorld(12, 20, 0);
    fillTiles(withTorch, 1, 4, 6, 12, TileType.WaterTile);
    setTile(withTorch, 2, 8, TileType.Torch);
    updateLighting(withTorch, 0);

    const nearLit = getLight(withTorch, 3, 8);
    const deepLit = getLight(withTorch, 4, 10);
    expect(nearLit).toBeGreaterThan(getLight(withoutTorch, 3, 8) + 0.1);
    expect(deepLit).toBeGreaterThan(getLight(withoutTorch, 4, 10) + 0.01);
    expect(deepLit).toBeGreaterThan(0.1);
  });
});

describe('v1.7.0 water tile appearance', () => {
  it('scales light factor and caustics strongly with the light level', () => {
    const bright = computeWaterTileAppearance('forest', 1, 0, true);
    const dim = computeWaterTileAppearance('forest', 0.1, 0, true);

    expect(bright.lightFactor).toBeGreaterThan(dim.lightFactor);
    expect(bright.lightFactor).toBeGreaterThan(dim.lightFactor * 1.5);
    expect(bright.causticAlpha).toBeGreaterThan(dim.causticAlpha);
  });

  it('produces a darker body fill at depth than at the surface', () => {
    const shallow = computeWaterTileAppearance('forest', 0.7, 0, true);
    const deep = computeWaterTileAppearance('forest', 0.7, 6, false);

    expect(bodyFillLuminance(deep.bodyFill)).toBeLessThan(
      bodyFillLuminance(shallow.bodyFill),
    );
  });

  it('uses distinct body fills for forest, snow, jungle, corruption and desert', () => {
    const biomes: BiomeId[] = [
      'forest',
      'snow',
      'jungle',
      'corruption',
      'desert',
    ];
    const fills = biomes.map(
      (biome) => computeWaterTileAppearance(biome, 0.8, 2, true).bodyFill,
    );

    expect(new Set(fills).size).toBe(biomes.length);
  });
});

describe('v1.7.0 combined water lighting', () => {
  it('brightens dark water when the player holds a torch', () => {
    const world = makeWaterWorld();
    const darkState = makeState(world, makePlayer(8 * TILE_SIZE, 8 * TILE_SIZE), []);
    const torchState = makeState(
      world,
      makePlayer(8 * TILE_SIZE, 8 * TILE_SIZE, 'torch'),
      [],
    );

    const dark = sampleCombinedTileLight(darkState, 8, 8);
    const lit = sampleCombinedTileLight(torchState, 8, 8);

    expect(dark).toBe(0);
    expect(lit).toBeGreaterThan(dark);
  });

  it('brightens dark water when the player holds Solar Eruption', () => {
    const world = makeWaterWorld();
    const darkState = makeState(world, makePlayer(8 * TILE_SIZE, 8 * TILE_SIZE), []);
    const solarState = makeState(
      world,
      makePlayer(8 * TILE_SIZE, 8 * TILE_SIZE, 'solar_eruption'),
      [],
    );

    const dark = sampleCombinedTileLight(darkState, 8, 8);
    const lit = sampleCombinedTileLight(solarState, 8, 8);

    expect(dark).toBe(0);
    expect(lit).toBeGreaterThan(dark);
  });
});

describe('v1.7.0 entity water submersion', () => {
  function makePoolState(): GameState {
    const world = makeWorld(16, 30, 10);
    fillTiles(world, 0, 10, 15, 25, TileType.WaterTile);
    return makeState(world, makePlayer(), []);
  }

  it('reports dry land for an entity above the pool', () => {
    const state = makePoolState();

    const info = computeEntitySubmersion(
      state,
      4 * TILE_SIZE,
      3 * TILE_SIZE,
      12,
      28,
    );

    expect(info.inWater).toBe(false);
    expect(info.submersionRatio).toBe(0);
    expect(info.depthTiles).toBe(0);
  });

  it('reports partial submersion when wading knee-deep', () => {
    const state = makePoolState();

    const info = computeEntitySubmersion(
      state,
      4 * TILE_SIZE,
      9 * TILE_SIZE + 2,
      12,
      28,
    );

    expect(info.inWater).toBe(true);
    expect(info.submersionRatio).toBeGreaterThan(0);
    expect(info.submersionRatio).toBeLessThan(1);
  });

  it('reports full submersion with positive depth when fully underwater', () => {
    const state = makePoolState();

    const info = computeEntitySubmersion(
      state,
      4 * TILE_SIZE,
      13 * TILE_SIZE,
      12,
      28,
    );

    expect(info.inWater).toBe(true);
    expect(info.submersionRatio).toBeGreaterThanOrEqual(0.95);
    expect(info.depthTiles).toBeGreaterThan(0);
  });
});

describe('v1.7.0 Guide dialogue guidance', () => {
  it('ships hotkey and water-exploration guidance in the Guide repertoire', () => {
    const hotkeyLine =
      GUIDE_DIALOGUES.find(
        (line) =>
          line.includes('E') &&
          line.includes('背包') &&
          line.includes('B') &&
          line.includes('图鉴') &&
          line.includes('P') &&
          line.includes('晶塔') &&
          line.includes('H') &&
          line.includes('房屋'),
      ) ?? '';
    expect(hotkeyLine).toBeTruthy();
    expect(hotkeyLine).toContain('操作与快捷键');

    const waterLine =
      GUIDE_DIALOGUES.find(
        (line) =>
          line.includes('水下') &&
          line.includes('火把') &&
          line.includes('发光武器'),
      ) ?? '';
    expect(waterLine).toBeTruthy();
  });

  it('exposes the same repertoire through getGuideDialogues', () => {
    expect(getGuideDialogues()).toEqual(GUIDE_DIALOGUES);
  });

  it('serves the hotkey guidance when interacting with the Guide NPC', () => {
    const world = makeGuideWorld();
    const player = makePlayer(10 * TILE_SIZE, 18 * TILE_SIZE);
    const guide = makeNpc('guide', 10 * TILE_SIZE, 18 * TILE_SIZE, '向导');
    const hotkeyIndex = GUIDE_DIALOGUES.findIndex(
      (line) =>
        line.includes('E') &&
        line.includes('背包') &&
        line.includes('B') &&
        line.includes('图鉴'),
    );
    expect(hotkeyIndex).toBeGreaterThanOrEqual(0);
    guide.dialogueIndex = hotkeyIndex;
    const state = makeState(world, player, [guide]);

    const result = interactWithNpc(
      state,
      guide.x + guide.width / 2,
      guide.y + guide.height / 2,
    );

    expect(result?.kind).toBe('guide');
    const text = state.activeDialogue?.text ?? '';
    expect(text).toBe(GUIDE_DIALOGUES[hotkeyIndex]);
    expect(text).toContain('E');
    expect(text).toContain('背包');
    expect(text).toContain('B');
    expect(text).toContain('图鉴');
    expect(text).toContain('P');
    expect(text).toContain('晶塔');
    expect(text).toContain('H');
    expect(text).toContain('房屋');
  });
});
