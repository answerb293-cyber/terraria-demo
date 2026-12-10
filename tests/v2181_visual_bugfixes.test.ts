import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_DEFS, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type GameState,
  type PlayerState,
  type WeatherState,
  type WorldData,
} from '../src/types';
import {
  generateWorld,
  sweepOrphanTreeLeaves,
} from '../src/world/WorldGen';
import {
  drawTerrariaTreeTrunkTile,
  tileHash,
} from '../src/render/TerrariaVisuals';
import {
  createInitialWeather,
  drawWeatherOverlay,
} from '../src/systems/WeatherSystem';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  type GraphicsSettings,
} from '../src/render/GraphicsSettings';
import { renderHeightFogLayer } from '../src/render/PostProcess';

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 640;
const SURFACE_ROW = 15;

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

function getTile(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function makeWorld(
  width = 60,
  height = 60,
  surfaceRow = SURFACE_ROW,
): WorldData {
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(surfaceRow),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 8 * TILE_SIZE,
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
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
    spawnY: 8 * TILE_SIZE,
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
  weather?: WeatherState,
  playerOverrides: Partial<PlayerState> = {},
): GameState {
  return {
    world,
    player: makePlayer(playerOverrides),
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
    time: { dayTime: 0.35, dayCount: 3, ambientLight: 0.9 },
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
    weather,
  };
}

function weatherOf(overrides: Partial<WeatherState>): WeatherState {
  return { ...createInitialWeather(), ...overrides };
}

function hasTreeTrunkNear(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  for (let dy = 0; dy <= 3; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (getTile(world, tx + dx, ty + dy) === TileType.TreeTrunk) {
        return true;
      }
    }
  }
  return false;
}

function findOrphanTreeIssues(world: WorldData): string[] {
  const issues: string[] = [];
  const { width, height, tiles } = world;

  for (let ty = 0; ty < height; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      const tile = tiles[ty * width + tx] as TileType;
      if (tile === TileType.TreeLeaves && !hasTreeTrunkNear(world, tx, ty)) {
        issues.push(`orphan leaves at ${tx},${ty}`);
      }
      if (tile === TileType.TreeTrunk) {
        const below =
          ty + 1 < height
            ? (tiles[(ty + 1) * width + tx] as TileType)
            : TileType.Stone;
        if (
          below !== TileType.TreeTrunk &&
          TILE_DEFS[below].solid !== true
        ) {
          issues.push(`floating trunk at ${tx},${ty}`);
        }
      }
      if (issues.length >= 20) {
        return issues;
      }
    }
  }

  return issues;
}

interface RecordedRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function createRectRecordingContext(): {
  ctx: CanvasRenderingContext2D;
  rects: RecordedRect[];
} {
  const rects: RecordedRect[] = [];
  const ctx = {
    fillStyle: '',
    fillRect: vi.fn(
      (x: number, y: number, width: number, height: number): void => {
        rects.push({ x, y, width, height });
      },
    ),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, rects };
}

interface ParsedRgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function parseRgba(color: string): ParsedRgba {
  const match = /rgba?\(([^)]+)\)/.exec(color);
  if (!match) {
    throw new Error(`Unparseable colour: ${color}`);
  }
  const parts = match[1].split(',').map((part) => Number(part.trim()));
  return {
    r: parts[0],
    g: parts[1],
    b: parts[2],
    a: parts.length > 3 ? parts[3] : 1,
  };
}

interface RecordedStop {
  readonly offset: number;
  readonly color: string;
}

interface RecordedGradient {
  readonly stops: RecordedStop[];
}

function createGradientRecordingContext(): {
  ctx: CanvasRenderingContext2D;
  gradients: RecordedGradient[];
} {
  const gradients: RecordedGradient[] = [];
  const makeGradient = (): RecordedGradient & {
    addColorStop: (offset: number, color: string) => void;
  } => {
    const gradient = {
      stops: [] as RecordedStop[],
      addColorStop: (offset: number, color: string): void => {
        gradient.stops.push({ offset, color });
      },
    };
    gradients.push(gradient);
    return gradient;
  };

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    createLinearGradient: vi.fn(() => makeGradient()),
    createRadialGradient: vi.fn(() => makeGradient()),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, gradients };
}

function averageStopLuminance(gradient: RecordedGradient): number {
  const visible = gradient.stops
    .map((stop) => parseRgba(stop.color))
    .filter((color) => color.a > 0.001);
  const luminance = visible.map(
    (color) => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b,
  );
  return luminance.reduce((sum, value) => sum + value, 0) / luminance.length;
}

describe('v2.18.1 tree orphan sweep', () => {
  it(
    'leaves no unsupported canopy or floating trunk across deterministic seeds',
    { timeout: 120_000 },
    () => {
      const seeds = [2026, 1, 2, 3, 42, 100, 256, 512, 999, 1337, 12345, 77777];

      for (const seed of seeds) {
        const world = generateWorld(seed);
        expect(findOrphanTreeIssues(world), `seed ${seed}`).toEqual([]);
      }
    },
  );

  it('precisely clears orphan leaves and floating trunks while keeping real trees', () => {
    const world = makeWorld(30, 30, 10);

    // Genuine grounded tree: trunk reaches the grass at y = 10 and carries a
    // compact canopy at y = 4..5.
    for (let ty = 6; ty <= 9; ty += 1) {
      setTile(world, 5, ty, TileType.TreeTrunk);
    }
    setTile(world, 5, 10, TileType.Grass);
    for (let ty = 4; ty <= 5; ty += 1) {
      for (let tx = 4; tx <= 6; tx += 1) {
        setTile(world, tx, ty, TileType.TreeLeaves);
      }
    }

    // Disembodied tree: trunk stack floating above air plus its canopy.
    for (let ty = 8; ty <= 9; ty += 1) {
      setTile(world, 20, ty, TileType.TreeTrunk);
    }
    for (let ty = 6; ty <= 7; ty += 1) {
      for (let tx = 19; tx <= 21; tx += 1) {
        setTile(world, tx, ty, TileType.TreeLeaves);
      }
    }

    // A single isolated leaf pixel far from every trunk.
    setTile(world, 15, 3, TileType.TreeLeaves);

    const cleared = sweepOrphanTreeLeaves(world);

    for (let ty = 6; ty <= 9; ty += 1) {
      expect(getTile(world, 5, ty)).toBe(TileType.TreeTrunk);
    }
    for (let ty = 4; ty <= 5; ty += 1) {
      for (let tx = 4; tx <= 6; tx += 1) {
        expect(getTile(world, tx, ty)).toBe(TileType.TreeLeaves);
      }
    }

    expect(getTile(world, 20, 8)).toBe(TileType.Air);
    expect(getTile(world, 20, 9)).toBe(TileType.Air);
    for (let ty = 6; ty <= 7; ty += 1) {
      for (let tx = 19; tx <= 21; tx += 1) {
        expect(getTile(world, tx, ty)).toBe(TileType.Air);
      }
    }
    expect(getTile(world, 15, 3)).toBe(TileType.Air);

    // Two floating trunks + seven unstupported leaves.
    expect(cleared).toBe(9);
  });

  it('draws every tree-trunk pixel, including the bark knot, inside its tile', () => {
    const world = makeWorld(64, 64, 40);
    setTile(world, 10, 11, TileType.Grass);

    // Find a tile whose deterministic hash actually renders the knot so this
    // regression cannot silently pass without exercising the buggy branch.
    let knotTx = -1;
    let knotTy = -1;
    for (let ty = 1; ty < 30 && knotTy < 0; ty += 1) {
      for (let tx = 1; tx < 30; tx += 1) {
        if (tileHash(tx, ty, 691) > 0.68) {
          knotTx = tx;
          knotTy = ty;
          break;
        }
      }
    }
    expect(knotTx).toBeGreaterThan(0);
    expect(knotTy).toBeGreaterThan(0);

    setTile(world, knotTx, knotTy, TileType.TreeTrunk);
    setTile(world, knotTx, knotTy + 1, TileType.Grass);

    const screenX = 32;
    const screenY = 100;
    const { ctx, rects } = createRectRecordingContext();
    drawTerrariaTreeTrunkTile(
      ctx,
      world,
      knotTx,
      knotTy,
      screenX,
      screenY,
    );

    const knotX =
      screenX + 6 + Math.floor(tileHash(knotTx, knotTy, 692) * 4);
    const knotY =
      screenY + 3 + Math.floor(tileHash(knotTx, knotTy, 693) * 9);
    expect(
      rects.some(
        (rect) =>
          rect.x === knotX &&
          rect.y === knotY &&
          rect.width === 2 &&
          rect.height === 2,
      ),
    ).toBe(true);

    expect(rects.length).toBeGreaterThan(0);
    for (const rect of rects) {
      expect(rect.y).toBeGreaterThanOrEqual(screenY);
      expect(rect.y + rect.height).toBeLessThanOrEqual(
        screenY + TILE_SIZE,
      );
    }
  });
});

describe('v2.18.1 storm overlay gradients', () => {
  it('fades both heavy-rain background gradients to zero alpha without a white wash', () => {
    const world = makeWorld();
    const state = makeState(
      world,
      weatherOf({
        kind: 'rain',
        intensity: 1,
        windSpeed: -0.35,
        timer: 12.5,
        lightningFlash: 0,
      }),
    );
    const { ctx, gradients } = createGradientRecordingContext();

    drawWeatherOverlay(ctx, state, 'forest', VIEW_WIDTH, VIEW_HEIGHT, 9000);

    expect(gradients).toHaveLength(2);
    for (const gradient of gradients) {
      const end = gradient.stops.find((stop) => stop.offset === 1);
      expect(end).toBeDefined();
      expect(parseRgba(end!.color).a).toBe(0);
    }

    for (const gradient of gradients) {
      for (const stop of gradient.stops) {
        const color = parseRgba(stop.color);
        if (color.a > 0.05) {
          expect(Math.max(color.r, color.g, color.b)).toBeLessThan(190);
        }
      }
    }
  });

  it('fades height fog out at the bottom and uses a darker tint in heavy rain', () => {
    const world = makeWorld();
    const settings: GraphicsSettings = {
      ...DEFAULT_GRAPHICS_SETTINGS,
      fogEnabled: true,
      fogDensity: 0.72,
      fogHeight: 0.42,
    };
    const clearState = makeState(world, weatherOf({ kind: 'clear', intensity: 0 }));
    const rainState = makeState(
      world,
      weatherOf({ kind: 'rain', intensity: 1 }),
    );

    const clearRecording = createGradientRecordingContext();
    renderHeightFogLayer(
      clearRecording.ctx,
      clearState,
      VIEW_WIDTH,
      VIEW_HEIGHT,
      240,
      settings,
      9000,
    );

    const rainRecording = createGradientRecordingContext();
    renderHeightFogLayer(
      rainRecording.ctx,
      rainState,
      VIEW_WIDTH,
      VIEW_HEIGHT,
      240,
      settings,
      9000,
    );

    const clearFog = clearRecording.gradients.find(
      (gradient) => gradient.stops.length === 5,
    );
    const rainFog = rainRecording.gradients.find(
      (gradient) => gradient.stops.length === 5,
    );
    expect(clearFog).toBeDefined();
    expect(rainFog).toBeDefined();

    const rainEnd = rainFog!.stops.find((stop) => stop.offset === 1);
    expect(rainEnd).toBeDefined();
    expect(parseRgba(rainEnd!.color).a).toBe(0);

    expect(averageStopLuminance(rainFog!)).toBeLessThan(
      averageStopLuminance(clearFog!) * 0.75,
    );
  });
});
