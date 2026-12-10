import { TILE_DEFS } from '../constants';
import { TileType, type WorldData } from '../types';

const LOCAL_MARGIN = 18;
const AIR_ATTENUATION = 0.06;
const WATER_ATTENUATION = 0.13;
const OPAQUE_ATTENUATION = 0.19;
const MIN_LIGHT = 0.05;
const EPSILON = 1e-4;

const DAY_LIGHT = 1;
const NIGHT_LIGHT = 0.14;

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Maps a 0..1 day cycle to an ambient light value.
 * 0.00-0.60 is daytime, 0.60-0.70 dusk, 0.70-0.95 night,
 * and 0.95-1.00 dawn (wrapping back to the bright start of the day).
 */
export function computeAmbientLight(dayTime: number): number {
  let t = dayTime % 1;
  if (t < 0) {
    t += 1;
  }

  if (t < 0.6) {
    return DAY_LIGHT;
  }
  if (t < 0.7) {
    return DAY_LIGHT + (NIGHT_LIGHT - DAY_LIGHT) * smoothstep((t - 0.6) / 0.1);
  }
  if (t < 0.95) {
    return NIGHT_LIGHT;
  }
  return NIGHT_LIGHT + (DAY_LIGHT - NIGHT_LIGHT) * smoothstep((t - 0.95) / 0.05);
}

// Reusable scratch buffers keep repeated local light updates allocation-free.
let queueBuffer = new Int32Array(0);
let inQueueBuffer = new Uint8Array(0);

function ensureScratch(area: number): void {
  if (queueBuffer.length < area) {
    queueBuffer = new Int32Array(area);
    inQueueBuffer = new Uint8Array(area);
  }
  inQueueBuffer.fill(0, 0, area);
}

export function updateLighting(
  world: WorldData,
  ambientLight: number,
  minX: number = 0,
  maxX: number = world.width - 1,
  minY: number = 0,
  maxY: number = world.height - 1,
): void {
  const width = world.width;
  const height = world.height;
  if (width <= 0 || height <= 0) {
    return;
  }

  const startX = Math.max(0, Math.floor(Math.min(minX, maxX)) - LOCAL_MARGIN);
  const endX = Math.min(width - 1, Math.ceil(Math.max(minX, maxX)) + LOCAL_MARGIN);
  const startY = Math.max(0, Math.floor(Math.min(minY, maxY)) - LOCAL_MARGIN);
  const endY = Math.min(height - 1, Math.ceil(Math.max(minY, maxY)) + LOCAL_MARGIN);
  if (startX > endX || startY > endY) {
    return;
  }

  const boundsWidth = endX - startX + 1;
  const boundsHeight = endY - startY + 1;
  const area = boundsWidth * boundsHeight;
  ensureScratch(area);

  const queue = queueBuffer;
  const inQueue = inQueueBuffer;
  const light = world.light;
  const tiles = world.tiles;
  const surfaceHeights = world.surfaceHeights;
  const ambient = Math.max(0, Math.min(1, ambientLight));

  // Reset only the expanded local region; outside light remains untouched.
  for (let y = startY; y <= endY; y++) {
    const row = y * width;
    for (let x = startX; x <= endX; x++) {
      light[row + x] = 0;
    }
  }

  const capacity = area;
  let head = 0;
  let tail = 0;
  let queuedCount = 0;

  const enqueue = (localIndex: number): void => {
    if (inQueue[localIndex] === 0) {
      inQueue[localIndex] = 1;
      queue[tail] = localIndex;
      tail = (tail + 1) % capacity;
      queuedCount++;
    }
  };

  const worldToLocal = (x: number, y: number): number =>
    (y - startY) * boundsWidth + (x - startX);

  // Sunlight pass 1: paint each vertical sky column down to the first opaque
  // tile, exactly as before (including water attenuation).
  if (ambient > 0) {
    for (let x = startX; x <= endX; x++) {
      const surface = surfaceHeights[x];
      if (startY > surface) {
        continue;
      }
      const lastSkyY = Math.min(surface, endY);
      let skyLight = ambient;
      for (let y = startY; y <= lastSkyY; y++) {
        const index = y * width + x;
        const tile = tiles[index] as TileType;
        const def = TILE_DEFS[tile];
        if (tile === TileType.WaterTile) {
          skyLight = Math.max(MIN_LIGHT, skyLight - WATER_ATTENUATION);
        }
        light[index] = skyLight;
        if (def.opaque) {
          break;
        }
      }
    }

    // Sunlight pass 2: enqueue only painted sky tiles that actually border a
    // dimmer cell. Every sunlit light value is already written above, so a
    // tile whose four neighbours are at least as bright can never improve one
    // of them through BFS attenuation. This also catches shadows under sky
    // islands: their neighbours have light 0 and therefore stay enqueued.
    for (let x = startX; x <= endX; x++) {
      const lastSkyY = Math.min(surfaceHeights[x], endY);
      for (let y = startY; y <= lastSkyY; y++) {
        const index = y * width + x;
        const current = light[index];
        if (current <= 0) {
          continue;
        }
        const bordersDimmer =
          (x > startX && light[index - 1] < current - EPSILON) ||
          (x < endX && light[index + 1] < current - EPSILON) ||
          (y > startY && light[index - width] < current - EPSILON) ||
          (y < endY && light[index + width] < current - EPSILON);
        if (bordersDimmer) {
          enqueue(worldToLocal(x, y));
        }
      }
    }
  }

  // Light-emitting tiles such as torches and wild mushrooms.
  for (let y = startY; y <= endY; y++) {
    const row = y * width;
    for (let x = startX; x <= endX; x++) {
      const index = row + x;
      const tile = tiles[index] as TileType;
      const emit = TILE_DEFS[tile].lightEmit;
      if (emit > 0 && emit > light[index]) {
        light[index] = emit;
        enqueue(worldToLocal(x, y));
      }
    }
  }

  // Fixed-array BFS propagation over the four cardinal neighbours.
  while (queuedCount > 0) {
    const localIndex = queue[head];
    head = (head + 1) % capacity;
    queuedCount--;
    inQueue[localIndex] = 0;

    const ly = Math.floor(localIndex / boundsWidth);
    const lx = localIndex - ly * boundsWidth;
    const worldX = startX + lx;
    const worldY = startY + ly;
    const current = light[worldY * width + worldX];
    if (current < MIN_LIGHT) {
      continue;
    }

    for (let dir = 0; dir < 4; dir++) {
      let nx = worldX;
      let ny = worldY;
      if (dir === 0) {
        nx--;
      } else if (dir === 1) {
        nx++;
      } else if (dir === 2) {
        ny--;
      } else {
        ny++;
      }

      if (nx < startX || nx > endX || ny < startY || ny > endY) {
        continue;
      }

      const neighbourIndex = ny * width + nx;
      const neighbourTile = tiles[neighbourIndex] as TileType;
      const attenuation =
        neighbourTile === TileType.WaterTile
          ? WATER_ATTENUATION
          : TILE_DEFS[neighbourTile].opaque
            ? OPAQUE_ATTENUATION
            : AIR_ATTENUATION;
      const nextLight = current - attenuation;
      if (nextLight < MIN_LIGHT || nextLight <= light[neighbourIndex] + EPSILON) {
        continue;
      }

      light[neighbourIndex] = nextLight;
      enqueue((ny - startY) * boundsWidth + (nx - startX));
    }
  }
}
