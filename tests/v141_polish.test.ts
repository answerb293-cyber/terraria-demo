import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import {
  getMinimapTileRgba,
  layoutNpcNameplates,
  type NameplateBox,
} from '../src/render/Renderer';
import { drawLunarPillars } from '../src/systems/LunarPillarsSystem';
import { TileType } from '../src/types';
import type {
  GameState,
  PillarEntity,
  PlayerState,
  WorldData,
} from '../src/types';

const WORLD_WIDTH = 400;
const WORLD_HEIGHT = 180;

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(60);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
    skyIslands: [],
  };
}

function makePlayer(): PlayerState {
  return {
    x: 2000,
    y: 1000,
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
    spawnX: 2000,
    spawnY: 1000,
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

function makeBox(
  id: number,
  x: number,
  y: number,
  width = 60,
  height = 14,
): NameplateBox {
  return { id, x, y, width, height };
}

function rectanglesOverlap(a: NameplateBox, b: NameplateBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function expectNoOverlaps(boxes: NameplateBox[]): void {
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      expect(rectanglesOverlap(boxes[i], boxes[j])).toBe(false);
    }
  }
}

function makeLunarState(): GameState {
  const state = makeState();
  const pillar: PillarEntity = {
    kind: 'solar',
    name: '日耀柱',
    x: 5000,
    y: 300,
    hp: 2000,
    maxHp: 2000,
    shieldKills: 0,
    shieldTarget: 12,
    shieldBroken: false,
    alive: true,
    invulnTimer: 0,
    spawnTimer: 0,
    pulseTimer: 0,
  };
  state.lunarEvent = { active: true, pillars: [pillar], clearedCount: 0 };
  return state;
}

function createMockContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Map<string, ReturnType<typeof vi.fn>>;
} {
  const gradient = { addColorStop: vi.fn() };
  const calls = new Map<string, ReturnType<typeof vi.fn>>();
  const target: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(target, {
    get(object, property) {
      if (property === 'measureText') {
        return () => ({ width: 72 });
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
      const key = String(property);
      let fn = calls.get(key);
      if (!fn) {
        fn = vi.fn();
        calls.set(key, fn);
      }
      return fn;
    },
    set(object, property, value) {
      return Reflect.set(object, property, value);
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('v1.4.1 NPC nameplate de-overlapping', () => {
  it('stacks five tightly clustered NPC plates into zero overlapping rectangles', () => {
    const boxes = [
      makeBox(1, 200, 120),
      makeBox(2, 200, 120),
      makeBox(3, 200, 120),
      makeBox(4, 200, 120),
      makeBox(5, 200, 120),
    ];
    const laidOut = layoutNpcNameplates(boxes, 16);

    expect(laidOut).toHaveLength(5);
    expect(laidOut.map((box) => box.id)).toEqual([1, 2, 3, 4, 5]);
    expectNoOverlaps(laidOut);
    expect(new Set(laidOut.map((box) => box.y)).size).toBe(5);
    // Every plate still floats above the original anchor.
    for (const box of laidOut) {
      expect(box.y).toBeLessThanOrEqual(120);
    }
  });

  it('leaves spaced-out NPC plates untouched and does not mutate the input', () => {
    const boxes = [makeBox(1, 40, 90), makeBox(2, 260, 90), makeBox(3, 520, 140)];
    const snapshot = boxes.map((box) => ({ ...box }));
    const laidOut = layoutNpcNameplates(boxes);

    expect(laidOut).toEqual(snapshot);
    expect(boxes).toEqual(snapshot);
  });

  it('sorts a copy by x then id without reordering the caller array', () => {
    const boxes = [
      makeBox(2, 100, 50, 10),
      makeBox(9, 20, 50, 10),
      makeBox(3, 20, 50, 10),
      makeBox(1, 100, 50, 10),
    ];
    const laidOut = layoutNpcNameplates(boxes);

    expect(laidOut.map((box) => box.id)).toEqual([3, 9, 1, 2]);
    expect(boxes.map((box) => box.id)).toEqual([2, 9, 3, 1]);
  });

  it('caps upward nudges at four lanes for a dense pile', () => {
    const boxes = Array.from({ length: 6 }, (_, index) =>
      makeBox(index + 1, 300, 200),
    );
    const laidOut = layoutNpcNameplates(boxes, 16);

    expect(Math.min(...laidOut.map((box) => box.y))).toBe(200 - 4 * 16);
    expect(laidOut.every((box) => box.y >= 200 - 4 * 16)).toBe(true);
    expect(laidOut.every((box) => box.y <= 200)).toBe(true);
  });

  it('honours a custom laneStep when pushing plates apart', () => {
    const boxes = [makeBox(1, 80, 100), makeBox(2, 80, 100)];
    const laidOut = layoutNpcNameplates(boxes, 24);

    expect(laidOut[1].y).toBe(laidOut[0].y - 24);
    expectNoOverlaps(laidOut);
  });

  it('does not shift boxes that overlap vertically but not horizontally', () => {
    const boxes = [makeBox(1, 0, 70, 40), makeBox(2, 100, 70, 40)];
    const laidOut = layoutNpcNameplates(boxes, 16);

    expect(laidOut.map((box) => box.y)).toEqual([70, 70]);
  });
});

describe('v1.4.1 packed minimap palette', () => {
  it('returns distinct non-null RGBA tuples for the required tile palette', () => {
    const tiles = [
      TileType.CloudBlock,
      TileType.SunplateBlock,
      TileType.Campfire,
      TileType.DungeonBrick,
      TileType.SnowBlock,
      TileType.SandBlock,
      TileType.JungleGrass,
      TileType.Grass,
    ];
    const tuples = tiles.map((tile) => getMinimapTileRgba(tile));

    for (const tuple of tuples) {
      expect(tuple).not.toBeNull();
      if (!tuple) {
        throw new Error('expected a palette entry');
      }
      expect(tuple).toHaveLength(4);
    }
    expect(new Set(tuples.map((tuple) => JSON.stringify(tuple))).size).toBe(
      tiles.length,
    );
  });

  it('returns null for Air and clean opaque channels for every solid tile', () => {
    expect(getMinimapTileRgba(TileType.Air)).toBeNull();

    const solidTiles = [
      TileType.Grass,
      TileType.Dirt,
      TileType.Stone,
      TileType.Wood,
      TileType.TreeTrunk,
      TileType.TreeLeaves,
      TileType.CopperOre,
      TileType.IronOre,
      TileType.Workbench,
      TileType.Torch,
      TileType.Platform,
      TileType.MushroomTile,
      TileType.CorruptGrass,
      TileType.Ebonstone,
      TileType.DemoniteOre,
      TileType.LifeCrystal,
      TileType.ChestTile,
      TileType.DoorClosed,
      TileType.DoorOpen,
      TileType.Ash,
      TileType.Hellstone,
      TileType.ObsidianBrick,
      TileType.LavaTile,
      TileType.StorageChest,
      TileType.DungeonBrick,
      TileType.WaterTile,
      TileType.MythrilOre,
      TileType.AdamantiteOre,
      TileType.SnowBlock,
      TileType.IceBlock,
      TileType.SandBlock,
      TileType.SandstoneBlock,
      TileType.JungleGrass,
      TileType.MudBlock,
      TileType.CloudBlock,
      TileType.SunplateBlock,
      TileType.Campfire,
    ];
    for (const tile of solidTiles) {
      const tuple = getMinimapTileRgba(tile);
      expect(tuple).not.toBeNull();
      if (!tuple) {
        throw new Error(`missing palette entry for tile ${tile}`);
      }
      for (const channel of tuple) {
        expect(Number.isInteger(channel)).toBe(true);
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(255);
      }
      expect(tuple[3]).toBe(255);
    }
  });

  it('distinguishes closed, opened and unknown chest states', () => {
    expect(getMinimapTileRgba(TileType.ChestTile, true, false)).toEqual([
      251, 191, 36, 255,
    ]);
    expect(getMinimapTileRgba(TileType.ChestTile, false, true)).toEqual([
      91, 58, 29, 255,
    ]);
    expect(getMinimapTileRgba(TileType.ChestTile, false, false)).toEqual([
      138, 106, 47, 255,
    ]);
  });

  it('covers the previously missing door, storage, dungeon and pylon-era tiles', () => {
    expect(getMinimapTileRgba(TileType.DoorClosed)).toEqual([140, 85, 40, 255]);
    expect(getMinimapTileRgba(TileType.DoorOpen)).toEqual([140, 85, 40, 255]);
    expect(getMinimapTileRgba(TileType.StorageChest)).toEqual([
      180, 115, 56, 255,
    ]);
    expect(getMinimapTileRgba(TileType.DungeonBrick)).toEqual([59, 77, 107, 255]);
    expect(getMinimapTileRgba(TileType.CloudBlock)).toEqual([241, 245, 249, 255]);
    expect(getMinimapTileRgba(TileType.SunplateBlock)).toEqual([37, 99, 235, 255]);
    expect(getMinimapTileRgba(TileType.Campfire)).toEqual([249, 115, 22, 255]);
  });

  it('returns stable tuple references so the ImageData loop allocates nothing', () => {
    expect(getMinimapTileRgba(TileType.Grass)).toBe(
      getMinimapTileRgba(TileType.Grass),
    );
    expect(getMinimapTileRgba(TileType.Campfire)).toBe(
      getMinimapTileRgba(TileType.Campfire),
    );
  });
});

describe('v1.4.1 lunar pillar world-space rendering', () => {
  it('translates with world coordinates (pillar.x + 22) even at camera.x = 4000', () => {
    const state = makeLunarState();
    state.camera.x = 4000;
    state.camera.y = 0;
    const { ctx, calls } = createMockContext();

    drawLunarPillars(ctx, state, 1000);

    const translate = calls.get('translate');
    expect(translate).toBeDefined();
    expect(translate?.mock.calls.length).toBeGreaterThan(0);
    const [x, y] = translate?.mock.calls[0] as [number, number];
    expect(x).toBe(5022);
    expect(x).not.toBe(5022 - 4000);
    expect(y).toBeCloseTo(300 + Math.sin(1 * 1.7) * 3.5, 5);
  });

  it('handles millisecond timestamps without NaN or throwing', () => {
    const state = makeLunarState();
    state.camera.x = 4000;
    const { ctx, calls } = createMockContext();
    const nowMs = 1_735_689_123_456;

    expect(() => drawLunarPillars(ctx, state, nowMs)).not.toThrow();

    for (const fn of calls.values()) {
      for (const call of fn.mock.calls) {
        for (const argument of call) {
          if (typeof argument === 'number') {
            expect(Number.isFinite(argument)).toBe(true);
          }
        }
      }
    }
  });

  it('still renders a shield-broken core with a finite HP ratio', () => {
    const state = makeLunarState();
    const pillar = state.lunarEvent?.pillars[0];
    if (!pillar) {
      throw new Error('missing pillar');
    }
    pillar.shieldBroken = true;
    pillar.hp = 0;
    state.camera.x = 4000;
    const { ctx, calls } = createMockContext();

    expect(() => drawLunarPillars(ctx, state, 1000)).not.toThrow();

    const translate = calls.get('translate');
    const [x] = translate?.mock.calls[0] as [number, number];
    expect(x).toBe(5022);
    expect(Number.isFinite(x)).toBe(true);
  });
});
