import type { WorldEvilType } from '../types';
import { generateWorld } from './WorldGen';

/**
 * v2.30.0 Dedicated Web Worker for non-blocking 4200x1200 world generation.
 * Transfers the large Uint8Array / Float32Array / Int16Array buffers back to
 * the main thread with zero-copy Transferables.
 */

export interface WorldGenWorkerRequest {
  seed: number;
  evilType?: WorldEvilType;
}

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorldGenWorkerRequest>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<WorldGenWorkerRequest>) => {
  const { seed, evilType } = event.data;
  const world = generateWorld(seed, evilType ? { evilType } : undefined);
  const transferables: Transferable[] = [
    world.tiles.buffer,
    world.light.buffer,
    world.surfaceHeights.buffer,
  ];
  if (world.walls) transferables.push(world.walls.buffer);
  if (world.tileSlopes) transferables.push(world.tileSlopes.buffer);
  if (world.exploredFog) transferables.push(world.exploredFog.buffer);
  workerScope.postMessage(world, transferables);
};
