import type { WorldData, WorldEvilType } from '../types';
import { generateWorld } from './WorldGen';

/**
 * v2.30.0 Async World Generator:
 * Offloads 4200x1200 world generation onto a Web Worker when available in the
 * browser so the UI stays 60fps responsive during world creation. Gracefully
 * falls back to synchronous `generateWorld` in Node/Vitest or legacy browsers.
 */
export async function generateWorldAsync(
  seed: number,
  options?: { evilType?: WorldEvilType; useWorker?: boolean },
): Promise<WorldData> {
  const allowWorker =
    options?.useWorker !== false && typeof Worker !== 'undefined';
  if (!allowWorker) {
    return generateWorld(seed, options?.evilType ? { evilType: options.evilType } : undefined);
  }

  return new Promise<WorldData>((resolve) => {
    try {
      const worker = new Worker(
        new URL('./WorldGenWorker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (event: MessageEvent<WorldData>) => {
        worker.terminate();
        resolve(event.data);
      };
      worker.onerror = () => {
        worker.terminate();
        resolve(
          generateWorld(
            seed,
            options?.evilType ? { evilType: options.evilType } : undefined,
          ),
        );
      };
      worker.postMessage({ seed, evilType: options?.evilType });
    } catch {
      resolve(
        generateWorld(
          seed,
          options?.evilType ? { evilType: options.evilType } : undefined,
        ),
      );
    }
  });
}
