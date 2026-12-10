import { describe, expect, it } from 'vitest';
import {
  CHUNK_SIZE,
  TILE_SIZE,
  UNDERWORLD_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import type { CameraState, WorldData } from '../src/types';
import {
  DEFAULT_MAX_BUILDS_PER_FRAME,
  DEFAULT_MAX_CACHED_CHUNKS,
  DEFAULT_PRELOAD_RADIUS,
  DEFAULT_UNLOAD_RADIUS,
  ChunkManager,
  chunkKey,
  isEntityInActiveSimulation,
  worldTileToChunk,
  type ChunkEntry,
  type ChunkStreamingOptions,
} from '../src/world/ChunkManager';
import { generateWorld } from '../src/world/WorldGen';
import { decodeTilesRLE, encodeTilesRLE } from '../src/systems/SaveSystem';

const world = generateWorld(2026);

function makeCamera(
  x = 0,
  y = 0,
  width = 1280,
  height = 720,
): CameraState {
  return { x, y, width, height, shakeTimer: 0, shakeIntensity: 0 };
}

function buildAll<TCanvas>(
  manager: ChunkManager<TCanvas>,
  targetWorld: WorldData,
  camera: CameraState,
  options: ChunkStreamingOptions<TCanvas> = {},
): void {
  for (let frame = 0; frame < 40; frame += 1) {
    manager.updateStreamingWindow(targetWorld, camera, options);
    const stats = manager.getStats();
    if (stats.loadedChunks > 0 && stats.dirtyChunks === 0) {
      return;
    }
  }
  throw new Error('chunk streaming did not settle within the frame budget');
}

function dirtyLoadedKeys<TCanvas>(manager: ChunkManager<TCanvas>): string[] {
  return manager.getLoadedKeys().filter((key) => {
    const [cx, cy] = key.split(',').map(Number);
    return manager.getLoadedChunk(cx, cy)?.dirty === true;
  });
}

function activeChunkCount(
  camera: CameraState,
  preloadRadius = DEFAULT_PRELOAD_RADIUS,
): number {
  const chunkPixels = CHUNK_SIZE * TILE_SIZE;
  const chunksX = Math.ceil(WORLD_WIDTH / CHUNK_SIZE);
  const chunksY = Math.ceil(WORLD_HEIGHT / CHUNK_SIZE);
  const minCx = Math.max(
    0,
    Math.min(
      chunksX - 1,
      Math.floor(camera.x / chunkPixels) - preloadRadius,
    ),
  );
  const maxCx = Math.max(
    0,
    Math.min(
      chunksX - 1,
      Math.floor((camera.x + camera.width) / chunkPixels) + preloadRadius,
    ),
  );
  const minCy = Math.max(
    0,
    Math.min(
      chunksY - 1,
      Math.floor(camera.y / chunkPixels) - preloadRadius,
    ),
  );
  const maxCy = Math.max(
    0,
    Math.min(
      chunksY - 1,
      Math.floor((camera.y + camera.height) / chunkPixels) + preloadRadius,
    ),
  );
  return (maxCx - minCx + 1) * (maxCy - minCy + 1);
}

describe('v2.8.0 chunk streaming: Terraria small world layout', () => {
  it('generates the exact 4200 x 1200 world and 132 x 38 chunk grid', () => {
    expect(world.width).toBe(4200);
    expect(world.height).toBe(1200);
    expect(world.tiles).toHaveLength(4200 * 1200);
    expect(world.tiles).toHaveLength(5_040_000);
    expect(UNDERWORLD_START_Y).toBe(1000);
    expect(world.underworldStartY).toBe(1000);

    const manager = new ChunkManager();
    manager.resetForWorld(world);
    const stats = manager.getStats();

    expect(stats.chunkSize).toBe(32);
    expect(stats.chunksX).toBe(132);
    expect(stats.chunksY).toBe(38);
    expect(stats.totalChunks).toBe(5016);
    expect(stats.loadedChunks).toBe(0);
    expect(stats.visibleChunks).toBe(0);
    expect(stats.evictedTotal).toBe(0);
  });

  it('maps tiles to chunk coordinates and builds stable keys', () => {
    expect(chunkKey(0, 0)).toBe('0,0');
    expect(chunkKey(131, 37)).toBe('131,37');
    expect(worldTileToChunk(0, 0)).toEqual({ cx: 0, cy: 0 });
    expect(worldTileToChunk(31, 31)).toEqual({ cx: 0, cy: 0 });
    expect(worldTileToChunk(32, 32)).toEqual({ cx: 1, cy: 1 });
    expect(worldTileToChunk(4199, 1199)).toEqual({ cx: 131, cy: 37 });
    expect(worldTileToChunk(64, 96, 16)).toEqual({ cx: 4, cy: 6 });
  });

  it('exposes the documented public defaults', () => {
    expect(DEFAULT_PRELOAD_RADIUS).toBe(1);
    expect(DEFAULT_UNLOAD_RADIUS).toBe(3);
    expect(DEFAULT_MAX_CACHED_CHUNKS).toBe(36);
    expect(DEFAULT_MAX_BUILDS_PER_FRAME).toBe(3);
  });
});

describe('v1.4.0 chunk streaming: partial loading window', () => {
  it('loads only a small active subset for a 1280 x 720 camera', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera(100, 100);
    const visible = manager.updateStreamingWindow(world, camera, {
      bakeChunk: (chunk: ChunkEntry<string>) => chunkKey(chunk.cx, chunk.cy),
    });
    const stats = manager.getStats();

    expect(stats.totalChunks).toBe(5016);
    expect(stats.loadedChunks).toBe(activeChunkCount(camera));
    expect(stats.loadedChunks).toBe(12);
    expect(stats.loadedChunks).toBeLessThanOrEqual(24);
    expect(stats.loadedChunks).toBeLessThan(stats.totalChunks / 10);
    expect(stats.visibleChunks).toBe(6);
    expect(visible).toHaveLength(6);
  });

  it('keeps visible chunks inside the preloaded active window', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera(2 * CHUNK_SIZE * TILE_SIZE, 2 * CHUNK_SIZE * TILE_SIZE);
    const visible = manager.updateStreamingWindow(world, camera, {
      bakeChunk: (chunk: ChunkEntry<string>) => chunkKey(chunk.cx, chunk.cy),
    });
    const stats = manager.getStats();

    expect(stats.visibleChunks).toBe(visible.length);
    expect(stats.loadedChunks).toBeGreaterThanOrEqual(stats.visibleChunks);
    for (const chunk of visible) {
      expect(manager.getLoadedChunk(chunk.cx, chunk.cy)).toBe(chunk);
    }
  });
});

describe('v1.4.0 chunk streaming: progressive frame budget', () => {
  it('builds at most 3 chunks per frame and finishes over later frames', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera();
    const bakedKeys: string[] = [];
    const bakeChunk = (chunk: ChunkEntry<string>): string => {
      bakedKeys.push(chunkKey(chunk.cx, chunk.cy));
      return chunkKey(chunk.cx, chunk.cy);
    };

    const firstVisible = manager.updateStreamingWindow(world, camera, {
      maxBuildsPerFrame: 3,
      bakeChunk,
    });
    const firstStats = manager.getStats();

    expect(firstVisible).toHaveLength(6);
    expect(bakedKeys).toHaveLength(3);
    expect(firstStats.dirtyChunks).toBe(9);
    expect(firstStats.dirtyChunks).toBe(firstStats.loadedChunks - 3);

    for (let frame = 0; frame < 20 && manager.getStats().dirtyChunks > 0; frame += 1) {
      manager.updateStreamingWindow(world, camera, {
        maxBuildsPerFrame: 3,
        bakeChunk,
      });
    }

    const settled = manager.getStats();
    expect(settled.dirtyChunks).toBe(0);
    expect(bakedKeys).toHaveLength(settled.loadedChunks);
    expect(new Set(bakedKeys).size).toBe(bakedKeys.length);
    expect(settled.loadedChunks).toBe(12);
  });

  it('prioritises dirty chunks closest to the camera centre', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera();
    const bakedKeys: string[] = [];
    const bakeChunk = (chunk: ChunkEntry<string>): string => {
      bakedKeys.push(chunkKey(chunk.cx, chunk.cy));
      return chunkKey(chunk.cx, chunk.cy);
    };

    const chunkPixels = CHUNK_SIZE * TILE_SIZE;
    const centerCx = Math.floor((camera.x + camera.width * 0.5) / chunkPixels);
    const centerCy = Math.floor((camera.y + camera.height * 0.5) / chunkPixels);

    for (let frame = 0; frame < 20; frame += 1) {
      manager.updateStreamingWindow(world, camera, {
        maxBuildsPerFrame: 3,
        bakeChunk,
      });
      if (manager.getStats().dirtyChunks === 0) {
        break;
      }
    }

    expect(bakedKeys[0]).toBe(chunkKey(centerCx, centerCy));

    let previousDistance = -1;
    for (const key of bakedKeys) {
      const [cx, cy] = key.split(',').map(Number);
      const distance =
        (cx - centerCx) * (cx - centerCx) +
        (cy - centerCy) * (cy - centerCy);
      expect(distance).toBeGreaterThanOrEqual(previousDistance);
      previousDistance = distance;
    }
  });
});

describe('v1.4.0 chunk streaming: eviction', () => {
  it('spatially unloads old chunks when the camera jumps across the world', () => {
    const manager = new ChunkManager<string>();
    const startCamera = makeCamera(100, 100);
    buildAll(manager, world, startCamera);

    const oldKeys = manager.getLoadedKeys();
    expect(oldKeys.length).toBe(12);
    expect(manager.getStats().evictedTotal).toBe(0);

    const farCamera = makeCamera(20_000, 100);
    manager.updateStreamingWindow(world, farCamera);
    const stats = manager.getStats();

    expect(stats.evictedTotal).toBeGreaterThan(0);
    expect(stats.loadedChunks).toBeLessThanOrEqual(24);
    expect(stats.loadedChunks).toBe(activeChunkCount(farCamera));
    expect(manager.getLoadedChunk(0, 0)).toBeUndefined();
    expect(manager.getLoadedKeys().some((key) => oldKeys.includes(key))).toBe(false);
  });

  it('enforces maxCachedChunks with LRU eviction while keeping visible chunks', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera();
    const visible = manager.updateStreamingWindow(world, camera, {
      preloadRadius: 2,
      unloadRadius: 4,
      maxCachedChunks: 8,
      maxBuildsPerFrame: 3,
    });
    const stats = manager.getStats();

    expect(visible).toHaveLength(6);
    expect(stats.loadedChunks).toBeLessThanOrEqual(8);
    expect(stats.loadedChunks).toBe(8);
    expect(stats.evictedTotal).toBeGreaterThan(0);
    for (const chunk of visible) {
      expect(manager.getLoadedChunk(chunk.cx, chunk.cy)).toBeDefined();
    }
  });

  it('re-derives the grid on reset and clears cached chunks', () => {
    const manager = new ChunkManager<string>();
    buildAll(manager, world, makeCamera(100, 100));
    expect(manager.getStats().loadedChunks).toBeGreaterThan(0);

    const smallWorld: WorldData = {
      ...world,
      width: 64,
      height: 32,
      tiles: new Uint8Array(64 * 32),
    };
    manager.resetForWorld(smallWorld);
    const stats = manager.getStats();

    expect(stats.chunksX).toBe(2);
    expect(stats.chunksY).toBe(1);
    expect(stats.totalChunks).toBe(2);
    expect(stats.loadedChunks).toBe(0);
    expect(stats.evictedTotal).toBe(0);
  });
});

describe('v1.4.0 chunk streaming: dirty invalidation', () => {
  it('marks only the owning chunk dirty for an interior tile', () => {
    const manager = new ChunkManager<string>();
    buildAll(manager, world, makeCamera(100, 100));

    manager.markTileDirty(1 * CHUNK_SIZE + 5, 1 * CHUNK_SIZE + 5);

    expect(manager.getLoadedChunk(1, 1)?.dirty).toBe(true);
    expect(manager.getLoadedChunk(0, 1)?.dirty).toBe(false);
    expect(manager.getLoadedChunk(2, 1)?.dirty).toBe(false);
    expect(manager.getLoadedChunk(1, 0)?.dirty).toBe(false);
    expect(manager.getLoadedChunk(1, 2)?.dirty).toBe(false);
    expect(dirtyLoadedKeys(manager)).toHaveLength(1);
  });

  it('dirty neighbours on chunk edges so autotile seams re-bake', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera(100, 100);
    buildAll(manager, world, camera);

    // tx = 32 is localX 0 / left edge of chunk (1, 1).
    manager.markTileDirty(CHUNK_SIZE, CHUNK_SIZE + 6);

    expect(manager.getLoadedChunk(1, 1)?.dirty).toBe(true);
    expect(manager.getLoadedChunk(0, 1)?.dirty).toBe(true);
    expect(manager.getLoadedChunk(2, 1)?.dirty).toBe(false);

    const rebaked: string[] = [];
    manager.updateStreamingWindow(world, camera, {
      maxBuildsPerFrame: 10,
      bakeChunk: (chunk: ChunkEntry<string>) => {
        rebaked.push(chunkKey(chunk.cx, chunk.cy));
        return chunkKey(chunk.cx, chunk.cy);
      },
    });

    expect(new Set(rebaked)).toEqual(new Set(['1,1', '0,1']));
    expect(manager.getStats().dirtyChunks).toBe(0);
  });

  it('markRegionDirty invalidates only loaded chunks overlapping the region', () => {
    const manager = new ChunkManager<string>();
    buildAll(manager, world, makeCamera(100, 100));

    manager.markRegionDirty(37, 37, 40, 40);
    expect(dirtyLoadedKeys(manager)).toEqual(['1,1']);

    buildAll(manager, world, makeCamera(100, 100));
    expect(dirtyLoadedKeys(manager)).toHaveLength(0);

    manager.markRegionDirty(30, 30, 34, 34);
    expect(new Set(dirtyLoadedKeys(manager))).toEqual(
      new Set(['0,0', '1,0', '0,1', '1,1']),
    );
    expect(manager.getLoadedChunk(2, 1)?.dirty).toBe(false);
  });
});

describe('v1.4.0 chunk streaming: simulation activity bounds', () => {
  it('includes entities near the camera and excludes distant ones', () => {
    const camera = makeCamera(800 * TILE_SIZE, 100 * TILE_SIZE);
    const margin = 640;

    expect(isEntityInActiveSimulation(camera.x, camera.y, camera)).toBe(true);
    expect(
      isEntityInActiveSimulation(camera.x + camera.width, camera.y + camera.height, camera),
    ).toBe(true);
    expect(
      isEntityInActiveSimulation(camera.x - margin, camera.y - margin, camera, margin),
    ).toBe(true);
    expect(
      isEntityInActiveSimulation(
        camera.x + camera.width + margin,
        camera.y + camera.height + margin,
        camera,
        margin,
      ),
    ).toBe(true);

    expect(
      isEntityInActiveSimulation(camera.x - margin - 1, camera.y, camera, margin),
    ).toBe(false);
    expect(
      isEntityInActiveSimulation(camera.x + camera.width + margin + 1, camera.y, camera, margin),
    ).toBe(false);
    expect(
      isEntityInActiveSimulation(camera.x, camera.y - margin - 1, camera, margin),
    ).toBe(false);

    // An entity on the far side of the 4200-tile world is out of simulation.
    expect(
      isEntityInActiveSimulation(10 * TILE_SIZE, 10 * TILE_SIZE, camera, margin),
    ).toBe(false);
    expect(
      isEntityInActiveSimulation(4160 * TILE_SIZE, 1190 * TILE_SIZE, camera, margin),
    ).toBe(false);
  });
});

describe('v1.4.0 chunk streaming: bake surfaces and stats', () => {
  it('stores baked surfaces and reports live streaming stats', () => {
    const manager = new ChunkManager<string>();
    const camera = makeCamera(100, 100);
    const baked: string[] = [];

    buildAll(manager, world, camera, {
      maxBuildsPerFrame: 2,
      bakeChunk: (chunk: ChunkEntry<string>) => {
        const surface = `surface:${chunkKey(chunk.cx, chunk.cy)}`;
        baked.push(surface);
        return surface;
      },
    });

    const stats = manager.getStats();
    expect(stats.loadedChunks).toBe(12);
    expect(stats.dirtyChunks).toBe(0);
    expect(stats.visibleChunks).toBe(6);
    expect(baked).toHaveLength(12);

    const visible = manager.updateStreamingWindow(world, camera);
    for (const chunk of visible) {
      expect(chunk.surface).toBe(`surface:${chunk.key}`);
    }
  });
});

describe('v1.4.0 chunk streaming: RLE persistence on the giant world', () => {
  it('round-trips the 4200 x 1200 world losslessly and compresses strongly', () => {
    const encoded = encodeTilesRLE(world.tiles);
    const decoded = decodeTilesRLE(encoded, world.tiles.length);

    expect(decoded).toHaveLength(world.tiles.length);
    let mismatches = 0;
    for (let index = 0; index < world.tiles.length; index += 1) {
      if (decoded[index] !== world.tiles[index]) {
        mismatches += 1;
      }
    }
    expect(mismatches).toBe(0);

    const runPairCount = encoded.length / 2;
    expect(runPairCount).toBeLessThan(world.tiles.length * 0.15);
  });
});
