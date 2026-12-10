import { CHUNK_SIZE, TILE_SIZE } from '../constants';
import type { CameraState, ChunkStreamingStats, WorldData } from '../types';

/** Chunks surrounding the viewport that stay loaded and ready to blit. */
export const DEFAULT_PRELOAD_RADIUS = 1;
/** Extra ring kept beyond the viewport before a chunk is spatially evicted. */
export const DEFAULT_UNLOAD_RADIUS = 3;
/** Hard ceiling for cached chunk canvases. */
export const DEFAULT_MAX_CACHED_CHUNKS = 36;
/** Per-frame baking budget so streaming never stalls the main loop. */
export const DEFAULT_MAX_BUILDS_PER_FRAME = 3;

export interface ChunkEntry<TCanvas = HTMLCanvasElement> {
  key: string;
  cx: number;
  cy: number;
  minTx: number;
  minTy: number;
  maxTx: number;
  maxTy: number;
  dirty: boolean;
  lastUsedFrame: number;
  surface: TCanvas | null;
}

export interface ChunkStreamingOptions<TCanvas = HTMLCanvasElement> {
  preloadRadius?: number;
  unloadRadius?: number;
  maxCachedChunks?: number;
  maxBuildsPerFrame?: number;
  bakeChunk?: (chunk: ChunkEntry<TCanvas>, world: WorldData) => TCanvas | null;
}

/** Stable cache key for a chunk coordinate pair. */
export function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

/** Converts world tile coordinates into the chunk that owns them. */
export function worldTileToChunk(
  tx: number,
  ty: number,
  chunkSize = CHUNK_SIZE,
): { cx: number; cy: number } {
  return {
    cx: Math.floor(tx / chunkSize),
    cy: Math.floor(ty / chunkSize),
  };
}

/**
 * Entities only need AI/physics while they are near the camera. The bounds are
 * inclusive so an entity exactly on the margin edge keeps simulating.
 */
export function isEntityInActiveSimulation(
  x: number,
  y: number,
  camera: CameraState,
  marginPx = 640,
): boolean {
  return (
    x >= camera.x - marginPx &&
    x <= camera.x + camera.width + marginPx &&
    y >= camera.y - marginPx &&
    y <= camera.y + camera.height + marginPx
  );
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function nonNegativeInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

/**
 * 2D chunk streaming engine for the giant `4200 x 1200` world.
 *
 * Only chunks near the camera are kept in memory. Visible / nearby dirty
 * chunks are baked progressively (closest first) through a caller-supplied
 * `bakeChunk`, which keeps the render path free of full-world work.
 */
export class ChunkManager<TCanvas = HTMLCanvasElement> {
  readonly chunkSize: number;
  worldWidth = 0;
  worldHeight = 0;
  chunksX = 0;
  chunksY = 0;

  private chunks = new Map<string, ChunkEntry<TCanvas>>();
  private frameCounter = 0;
  private evictedTotal = 0;
  private lastVisibleCount = 0;
  private lastDirtyCount = 0;

  constructor(chunkSize = CHUNK_SIZE) {
    this.chunkSize = Math.max(1, Math.floor(chunkSize));
  }

  /** Clears all cached chunks and re-derives the chunk grid for a world. */
  resetForWorld(world: WorldData): void {
    this.chunks.clear();
    this.worldWidth = world.width;
    this.worldHeight = world.height;
    this.chunksX = Math.ceil(world.width / this.chunkSize);
    this.chunksY = Math.ceil(world.height / this.chunkSize);
    this.evictedTotal = 0;
    this.lastVisibleCount = 0;
    this.lastDirtyCount = 0;
  }

  private markLoadedChunkDirty(cx: number, cy: number): void {
    const chunk = this.chunks.get(chunkKey(cx, cy));
    if (chunk) {
      chunk.dirty = true;
    }
  }

  /**
   * Marks the owning chunk dirty. Tiles on a chunk edge also dirty the
   * neighbouring loaded chunk so autotiling seams re-bake correctly.
   */
  markTileDirty(tx: number, ty: number): void {
    if (
      tx < 0 ||
      ty < 0 ||
      tx >= this.worldWidth ||
      ty >= this.worldHeight
    ) {
      return;
    }

    const cx = Math.floor(tx / this.chunkSize);
    const cy = Math.floor(ty / this.chunkSize);
    this.markLoadedChunkDirty(cx, cy);

    const localX = tx - cx * this.chunkSize;
    const localY = ty - cy * this.chunkSize;
    const lastLocal = this.chunkSize - 1;

    if (localX === 0) {
      this.markLoadedChunkDirty(cx - 1, cy);
    } else if (localX === lastLocal) {
      this.markLoadedChunkDirty(cx + 1, cy);
    }

    if (localY === 0) {
      this.markLoadedChunkDirty(cx, cy - 1);
    } else if (localY === lastLocal) {
      this.markLoadedChunkDirty(cx, cy + 1);
    }
  }

  /**
   * Marks every loaded chunk overlapping the region, expanded by one tile so
   * neighbouring autotile border chunks are refreshed as well.
   */
  markRegionDirty(
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): void {
    if (this.chunksX === 0 || this.chunksY === 0) {
      return;
    }

    const rawMinCx = Math.floor((minTx - 1) / this.chunkSize);
    const rawMaxCx = Math.floor((maxTx + 1) / this.chunkSize);
    const rawMinCy = Math.floor((minTy - 1) / this.chunkSize);
    const rawMaxCy = Math.floor((maxTy + 1) / this.chunkSize);

    if (
      rawMaxCx < 0 ||
      rawMinCx > this.chunksX - 1 ||
      rawMaxCy < 0 ||
      rawMinCy > this.chunksY - 1
    ) {
      return;
    }

    const minCx = Math.max(0, rawMinCx);
    const maxCx = Math.min(this.chunksX - 1, rawMaxCx);
    const minCy = Math.max(0, rawMinCy);
    const maxCy = Math.min(this.chunksY - 1, rawMaxCy);

    for (let cy = minCy; cy <= maxCy; cy += 1) {
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        this.markLoadedChunkDirty(cx, cy);
      }
    }
  }

  getLoadedChunk(cx: number, cy: number): ChunkEntry<TCanvas> | undefined {
    return this.chunks.get(chunkKey(cx, cy));
  }

  getLoadedKeys(): string[] {
    return Array.from(this.chunks.keys());
  }

  /**
   * Advances one streaming frame: creates missing preload chunks, bakes a
   * bounded number of dirty chunks (nearest first), evicts distant chunks and
   * enforces the LRU cache cap. Returns the visible chunks for rendering.
   */
  updateStreamingWindow(
    world: WorldData,
    camera: CameraState,
    options: ChunkStreamingOptions<TCanvas> = {},
  ): ChunkEntry<TCanvas>[] {
    if (world.width !== this.worldWidth || world.height !== this.worldHeight) {
      this.resetForWorld(world);
    }

    this.frameCounter += 1;

    if (this.chunksX === 0 || this.chunksY === 0) {
      this.lastVisibleCount = 0;
      this.lastDirtyCount = 0;
      return [];
    }

    const preloadRadius = nonNegativeInt(
      options.preloadRadius,
      DEFAULT_PRELOAD_RADIUS,
    );
    const unloadRadius = nonNegativeInt(
      options.unloadRadius,
      DEFAULT_UNLOAD_RADIUS,
    );
    const maxCachedChunks = Math.max(
      1,
      nonNegativeInt(options.maxCachedChunks, DEFAULT_MAX_CACHED_CHUNKS),
    );
    const maxBuildsPerFrame = nonNegativeInt(
      options.maxBuildsPerFrame,
      DEFAULT_MAX_BUILDS_PER_FRAME,
    );

    const chunkPixels = this.chunkSize * TILE_SIZE;

    const visMinCx = clamp(
      Math.floor(camera.x / chunkPixels),
      0,
      this.chunksX - 1,
    );
    const visMaxCx = clamp(
      Math.floor((camera.x + camera.width) / chunkPixels),
      0,
      this.chunksX - 1,
    );
    const visMinCy = clamp(
      Math.floor(camera.y / chunkPixels),
      0,
      this.chunksY - 1,
    );
    const visMaxCy = clamp(
      Math.floor((camera.y + camera.height) / chunkPixels),
      0,
      this.chunksY - 1,
    );

    const activeMinCx = clamp(visMinCx - preloadRadius, 0, this.chunksX - 1);
    const activeMaxCx = clamp(visMaxCx + preloadRadius, 0, this.chunksX - 1);
    const activeMinCy = clamp(visMinCy - preloadRadius, 0, this.chunksY - 1);
    const activeMaxCy = clamp(visMaxCy + preloadRadius, 0, this.chunksY - 1);

    // Create / touch every chunk in the active preload window.
    for (let cy = activeMinCy; cy <= activeMaxCy; cy += 1) {
      for (let cx = activeMinCx; cx <= activeMaxCx; cx += 1) {
        const key = chunkKey(cx, cy);
        let chunk = this.chunks.get(key);
        if (!chunk) {
          chunk = {
            key,
            cx,
            cy,
            minTx: cx * this.chunkSize,
            minTy: cy * this.chunkSize,
            maxTx: Math.min(
              this.worldWidth - 1,
              (cx + 1) * this.chunkSize - 1,
            ),
            maxTy: Math.min(
              this.worldHeight - 1,
              (cy + 1) * this.chunkSize - 1,
            ),
            dirty: true,
            lastUsedFrame: this.frameCounter,
            surface: null,
          };
          this.chunks.set(key, chunk);
        } else {
          chunk.lastUsedFrame = this.frameCounter;
        }
      }
    }

    const visibleChunks: ChunkEntry<TCanvas>[] = [];
    for (let cy = visMinCy; cy <= visMaxCy; cy += 1) {
      for (let cx = visMinCx; cx <= visMaxCx; cx += 1) {
        const chunk = this.chunks.get(chunkKey(cx, cy));
        if (chunk) {
          visibleChunks.push(chunk);
        }
      }
    }

    // Prioritise dirty chunks nearest the camera centre.
    const centerCx = clamp(
      Math.floor((camera.x + camera.width * 0.5) / chunkPixels),
      0,
      this.chunksX - 1,
    );
    const centerCy = clamp(
      Math.floor((camera.y + camera.height * 0.5) / chunkPixels),
      0,
      this.chunksY - 1,
    );

    const dirtyQueue: ChunkEntry<TCanvas>[] = [];
    for (let cy = activeMinCy; cy <= activeMaxCy; cy += 1) {
      for (let cx = activeMinCx; cx <= activeMaxCx; cx += 1) {
        const chunk = this.chunks.get(chunkKey(cx, cy));
        if (chunk && chunk.dirty) {
          dirtyQueue.push(chunk);
        }
      }
    }

    dirtyQueue.sort((a, b) => {
      const dxA = a.cx - centerCx;
      const dyA = a.cy - centerCy;
      const dxB = b.cx - centerCx;
      const dyB = b.cy - centerCy;
      const distA = dxA * dxA + dyA * dyA;
      const distB = dxB * dxB + dyB * dyB;
      if (distA !== distB) {
        return distA - distB;
      }
      if (a.cy !== b.cy) {
        return a.cy - b.cy;
      }
      return a.cx - b.cx;
    });

    const buildCount = Math.min(maxBuildsPerFrame, dirtyQueue.length);
    for (let index = 0; index < buildCount; index += 1) {
      const chunk = dirtyQueue[index];
      if (options.bakeChunk) {
        chunk.surface = options.bakeChunk(chunk, world);
      }
      chunk.dirty = false;
    }

    this.lastDirtyCount = Math.max(0, dirtyQueue.length - buildCount);
    this.lastVisibleCount = visibleChunks.length;

    // 1) Spatial eviction: drop anything beyond the unload ring.
    const unloadMinCx = visMinCx - unloadRadius;
    const unloadMaxCx = visMaxCx + unloadRadius;
    const unloadMinCy = visMinCy - unloadRadius;
    const unloadMaxCy = visMaxCy + unloadRadius;

    for (const [key, chunk] of this.chunks) {
      if (
        chunk.cx < unloadMinCx ||
        chunk.cx > unloadMaxCx ||
        chunk.cy < unloadMinCy ||
        chunk.cy > unloadMaxCy
      ) {
        this.chunks.delete(key);
        this.evictedTotal += 1;
      }
    }

    // 2) LRU cap: never evict a currently visible chunk.
    const visibleKeys = new Set<string>();
    for (const chunk of visibleChunks) {
      visibleKeys.add(chunk.key);
    }

    while (this.chunks.size > maxCachedChunks) {
      let lruChunk: ChunkEntry<TCanvas> | null = null;
      for (const chunk of this.chunks.values()) {
        if (visibleKeys.has(chunk.key)) {
          continue;
        }
        if (!lruChunk || chunk.lastUsedFrame < lruChunk.lastUsedFrame) {
          lruChunk = chunk;
        }
      }
      if (!lruChunk) {
        break;
      }
      this.chunks.delete(lruChunk.key);
      this.evictedTotal += 1;
    }

    return visibleChunks;
  }

  getStats(): ChunkStreamingStats {
    return {
      chunkSize: this.chunkSize,
      chunksX: this.chunksX,
      chunksY: this.chunksY,
      totalChunks: this.chunksX * this.chunksY,
      loadedChunks: this.chunks.size,
      visibleChunks: this.lastVisibleCount,
      dirtyChunks: this.lastDirtyCount,
      evictedTotal: this.evictedTotal,
    };
  }
}
