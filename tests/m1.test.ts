import { describe, it, expect } from 'vitest';
import {
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import { TileType, type WorldData } from '../src/types';
import {
  generateWorld,
  getTile,
  inBounds,
  setTile,
  SPAWN_CENTER,
} from '../src/world/WorldGen';
import { computeAmbientLight, updateLighting } from '../src/world/Lighting';
import {
  moveWithCollision,
  tileIntersectsRect,
  type PhysicsBody,
} from '../src/physics/Collision';

function makeEmptyWorld(width = 20, height = 20): WorldData {
  return {
    width,
    height,
    seed: 1,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width),
  };
}

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let i = 0; i < world.tiles.length; i++) {
    if (world.tiles[i] === tile) {
      count++;
    }
  }
  return count;
}

describe('WorldGen', () => {
  it('generates a deterministic V2 world', () => {
    const world = generateWorld(12345);
    const again = generateWorld(12345);

    expect(world.width).toBe(WORLD_WIDTH);
    expect(world.height).toBe(WORLD_HEIGHT);
    expect(world.seed).toBe(12345);
    expect(world.tiles.length).toBe(WORLD_WIDTH * WORLD_HEIGHT);
    expect(world.light.length).toBe(WORLD_WIDTH * WORLD_HEIGHT);
    expect(world.surfaceHeights.length).toBe(WORLD_WIDTH);
    expect(again.tiles).toEqual(world.tiles);
    expect(again.surfaceHeights).toEqual(world.surfaceHeights);

    for (let x = 0; x < WORLD_WIDTH; x++) {
      const h = world.surfaceHeights[x];
      expect(h).toBeGreaterThanOrEqual(SURFACE_MIN_Y);
      expect(h).toBeLessThanOrEqual(SURFACE_MAX_Y);
    }
  });

  it('keeps the spawn point clear and includes all required terrain', () => {
    const world = generateWorld(12345);
    const center = SPAWN_CENTER;
    const spawnSurface = getTile(world, center, world.surfaceHeights[center]);

    expect(spawnSurface).toBe(TileType.Grass);
    for (let x = center - 5; x <= center + 5; x++) {
      expect(world.surfaceHeights[x]).toBe(world.surfaceHeights[center]);
      for (let y = 0; y < world.surfaceHeights[x]; y++) {
        expect(getTile(world, x, y)).toBe(TileType.Air);
      }
    }

    expect(countTile(world, TileType.Grass)).toBeGreaterThan(0);
    expect(countTile(world, TileType.Dirt)).toBeGreaterThan(0);
    expect(countTile(world, TileType.Stone)).toBeGreaterThan(0);
    expect(countTile(world, TileType.TreeTrunk)).toBeGreaterThan(0);
    expect(countTile(world, TileType.CopperOre)).toBeGreaterThan(80);
    expect(countTile(world, TileType.IronOre)).toBeGreaterThan(60);
  });

  it('honours bounds and treats out-of-bounds tiles as rock or air', () => {
    const world = makeEmptyWorld(10, 10);
    expect(inBounds(world, 0, 0)).toBe(true);
    expect(inBounds(world, -1, 0)).toBe(false);
    expect(inBounds(world, 0, 10)).toBe(false);
    expect(getTile(world, -1, 5)).toBe(TileType.Stone);
    expect(getTile(world, 5, 10)).toBe(TileType.Stone);
    expect(getTile(world, 5, -1)).toBe(TileType.Air);

    setTile(world, 3, 4, TileType.Torch);
    expect(getTile(world, 3, 4)).toBe(TileType.Torch);
  });
});

describe('Lighting', () => {
  it('is bright during the day and dark at night', () => {
    expect(computeAmbientLight(0.25)).toBeGreaterThan(0.8);
    expect(computeAmbientLight(0.8)).toBeLessThan(0.3);
  });

  it('lights the surface by day and keeps deep underground dark', () => {
    const world = generateWorld(12345);
    const dayAmbient = computeAmbientLight(0.25);
    updateLighting(world, dayAmbient);

    const surfaceX = 120;
    const surfaceY = world.surfaceHeights[surfaceX];
    expect(world.light[(surfaceY - 1) * WORLD_WIDTH + surfaceX]).toBeGreaterThan(0.8);

    const nightAmbient = computeAmbientLight(0.8);
    updateLighting(world, nightAmbient);

    expect(world.light[(surfaceY - 1) * WORLD_WIDTH + surfaceX]).toBeLessThan(0.3);

    // V2 adds glowing chests and life crystals underground, so sample several
    // deep columns and require at least one genuinely dark cave.
    const deepLights = [100, 120, 160, 220, 260].map((x) => {
      const deepY = Math.min(WORLD_HEIGHT - 2, world.surfaceHeights[x] + 30);
      return world.light[deepY * WORLD_WIDTH + x];
    });
    expect(Math.min(...deepLights)).toBeLessThan(0.1);
  });

  it('makes a torch and its neighbours bright in the dark', () => {
    const world = generateWorld(12345);
    const nightAmbient = computeAmbientLight(0.8);
    updateLighting(world, nightAmbient);

    const torchX = 140;
    const torchY = world.surfaceHeights[torchX] + 12;
    setTile(world, torchX, torchY, TileType.Torch);

    updateLighting(world, nightAmbient, torchX - 20, torchX + 20, torchY - 20, torchY + 20);

    const torchLight = world.light[torchY * WORLD_WIDTH + torchX];
    const rightLight = world.light[torchY * WORLD_WIDTH + torchX + 1];
    const belowLight = world.light[(torchY + 1) * WORLD_WIDTH + torchX];

    expect(torchLight).toBeGreaterThan(0.7);
    expect(rightLight).toBeGreaterThan(0.7);
    expect(belowLight).toBeGreaterThan(0.7);
  });
});

describe('Collision', () => {
  it('detects tile/rectangle overlap', () => {
    expect(tileIntersectsRect(2, 2, 2 * TILE_SIZE + 1, 2 * TILE_SIZE + 1, 8, 8)).toBe(true);
    expect(tileIntersectsRect(2, 2, 3 * TILE_SIZE, 3 * TILE_SIZE, 4, 4)).toBe(false);
  });

  it('lands a falling body on top of a solid tile', () => {
    const world = makeEmptyWorld();
    setTile(world, 5, 10, TileType.Stone);

    const body: PhysicsBody = {
      x: 5 * TILE_SIZE + 2,
      y: 7 * TILE_SIZE,
      vx: 0,
      vy: 300,
      width: 12,
      height: 28,
      onGround: false,
    };

    moveWithCollision(world, body, 0.2);

    expect(body.y).toBeCloseTo(10 * TILE_SIZE - body.height, 5);
    expect(body.vy).toBe(0);
    expect(body.onGround).toBe(true);
  });

  it('lets a body jump up through a one-way platform and land on it', () => {
    const world = makeEmptyWorld();
    setTile(world, 8, 10, TileType.Platform);

    const jumping: PhysicsBody = {
      x: 8 * TILE_SIZE + 2,
      y: 12 * TILE_SIZE,
      vx: 0,
      vy: -300,
      width: 12,
      height: 28,
      onGround: false,
    };

    moveWithCollision(world, jumping, 0.1);
    expect(jumping.vy).toBe(-300);
    expect(jumping.y).toBeLessThan(12 * TILE_SIZE);
    expect(jumping.onGround).toBe(false);

    const falling: PhysicsBody = {
      x: 8 * TILE_SIZE + 2,
      y: 7 * TILE_SIZE,
      vx: 0,
      vy: 300,
      width: 12,
      height: 28,
      onGround: false,
    };

    moveWithCollision(world, falling, 0.2);
    expect(falling.y).toBeCloseTo(10 * TILE_SIZE - falling.height, 5);
    expect(falling.vy).toBe(0);
    expect(falling.onGround).toBe(true);
  });

  it('drops through a platform when dropThroughPlatforms is enabled', () => {
    const world = makeEmptyWorld();
    setTile(world, 8, 10, TileType.Platform);

    const body: PhysicsBody = {
      x: 8 * TILE_SIZE + 2,
      y: 132,
      vx: 0,
      vy: 100,
      width: 12,
      height: 28,
      onGround: true,
    };

    moveWithCollision(world, body, 0.1, true);

    expect(body.y).toBeGreaterThan(132);
    expect(body.onGround).toBe(false);
  });
});
