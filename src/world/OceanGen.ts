import { SURFACE_MAX_Y, SURFACE_MIN_Y, WORLD_WIDTH } from '../constants';
import { TileType, type OceanWorldData, type WorldData } from '../types';

type Rng = () => number;
type OceanSide = 'west' | 'east';

export const OCEAN_WIDTH = Math.floor(WORLD_WIDTH * 0.075);
export const WEST_OCEAN_END_X = OCEAN_WIDTH - 1;
export const EAST_OCEAN_START_X = WORLD_WIDTH - OCEAN_WIDTH;

const SAND_DEPTH_MIN = 20;
const SAND_DEPTH_MAX = 26;
const SANDSTONE_DEPTH = 24;
const SEA_SAND_DEPTH = 16;
const SEA_SANDSTONE_DEPTH = 12;
const BEACH_PALM_MIN_COUNT = 6;
const BEACH_PALM_MAX_COUNT = 9;
const BEACH_SHELL_MIN_COUNT = 12;
const BEACH_SHELL_MAX_COUNT = 18;
const CORAL_MIN_COUNT = 18;
const CORAL_MAX_COUNT = 28;
const PALM_MIN_SPACING = 10;

interface SeaFloorCandidate {
  x: number;
  y: number;
}

interface OceanSideResult {
  shoreX: number;
  seaLevelY: number;
  beachTx: number;
  deepFloorY: number;
}

/** Independent deterministic 32-bit PRNG so the shared world RNG is untouched. */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function inBoundsWorld(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBoundsWorld(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function setTile(world: WorldData, tx: number, ty: number, tile: TileType): void {
  if (!inBoundsWorld(world, tx, ty)) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

/** Places the trunk and feathery crown of a single beach palm. */
function placePalm(world: WorldData, rng: Rng, baseX: number, groundY: number): void {
  // Keep the trunk a seamless vertical column of solid tiles: bending it
  // sideways on a 16x16 tile grid would leave the upper half floating.
  const height = 8 + Math.floor(rng() * 5); // 8..12
  for (let i = 0; i < height; i += 1) {
    const ty = groundY - 1 - i;
    if (tileAt(world, baseX, ty) === TileType.Air) {
      setTile(world, baseX, ty, TileType.PalmTrunk);
    }
  }

  const topY = groundY - height;
  // Full, drooping tropical canopy that wraps the top of the trunk.
  const crownRows: ReadonlyArray<readonly [number, number, number]> = [
    [topY - 2, -1, 1],
    [topY - 1, -2, 2],
  ];
  for (const [y, minDx, maxDx] of crownRows) {
    for (let dx = minDx; dx <= maxDx; dx += 1) {
      const tx = baseX + dx;
      if (tileAt(world, tx, y) === TileType.Air) {
        setTile(world, tx, y, TileType.PalmLeaves);
      }
    }
  }
  // Drooping fronds framing the trunk top on both sides.
  for (const dx of [-3, -2, 2, 3]) {
    const tx = baseX + dx;
    if (tileAt(world, tx, topY) === TileType.Air) {
      setTile(world, tx, topY, TileType.PalmLeaves);
    }
  }
}

function generatePalms(
  world: WorldData,
  rng: Rng,
  side: OceanSide,
  oceanWidth: number,
  shoreDist: number,
  seaLevelY: number,
): void {
  const minD = shoreDist + 5;
  const maxD = oceanWidth - 1 - 10;
  if (maxD < minD) {
    return;
  }

  const span = maxD - minD;
  const capacity = Math.floor(span / PALM_MIN_SPACING) + 1;
  if (capacity <= 0) {
    return;
  }

  const target = BEACH_PALM_MIN_COUNT + Math.floor(rng() * (BEACH_PALM_MAX_COUNT - BEACH_PALM_MIN_COUNT + 1));
  const count = Math.min(target, capacity);
  const gap = count > 1 ? Math.floor(span / (count - 1)) : 0;
  const leftover = span - gap * (count - 1);
  const startD = minD + Math.floor(rng() * (leftover + 1));

  for (let i = 0; i < count; i += 1) {
    const d = startD + i * gap;
    const x = side === 'west' ? d : world.width - 1 - d;
    const groundY = surfaceAt(world, x);
    if (groundY > seaLevelY - 1) {
      continue;
    }
    placePalm(world, rng, x, groundY);
  }
}

function generateSeashells(
  world: WorldData,
  rng: Rng,
  side: OceanSide,
  oceanWidth: number,
  shoreDist: number,
  seaLevelY: number,
): void {
  const minD = shoreDist + 5;
  const maxD = oceanWidth - 1 - 10;
  if (maxD < minD) {
    return;
  }

  const target =
    BEACH_SHELL_MIN_COUNT + Math.floor(rng() * (BEACH_SHELL_MAX_COUNT - BEACH_SHELL_MIN_COUNT + 1));
  let placed = 0;
  let attempts = 0;
  const maxAttempts = target * 160;

  while (placed < target && attempts < maxAttempts) {
    attempts += 1;
    const d = minD + Math.floor(rng() * (maxD - minD + 1));
    const x = side === 'west' ? d : world.width - 1 - d;
    const groundY = surfaceAt(world, x);
    if (groundY > seaLevelY - 1) {
      continue;
    }
    const shellY = groundY - 1;
    if (tileAt(world, x, shellY) !== TileType.Air) {
      continue;
    }
    if (tileAt(world, x, shellY - 1) !== TileType.Air) {
      continue;
    }
    setTile(world, x, shellY, TileType.Seashell);
    placed += 1;
  }
}

function generateCorals(
  world: WorldData,
  rng: Rng,
  candidates: ReadonlyArray<SeaFloorCandidate>,
): void {
  if (candidates.length === 0) {
    return;
  }

  const target =
    CORAL_MIN_COUNT + Math.floor(rng() * (CORAL_MAX_COUNT - CORAL_MIN_COUNT + 1));
  const used = new Set<number>();
  let placed = 0;
  let attempts = 0;
  const maxAttempts = Math.min(candidates.length * 6, target * 240);

  while (placed < target && used.size < candidates.length && attempts < maxAttempts) {
    attempts += 1;
    const index = Math.floor(rng() * candidates.length);
    if (used.has(index)) {
      continue;
    }
    used.add(index);
    const candidate = candidates[index];
    if (tileAt(world, candidate.x, candidate.y) !== TileType.WaterTile) {
      continue;
    }
    if (tileAt(world, candidate.x, candidate.y + 1) !== TileType.SandBlock) {
      continue;
    }
    if (tileAt(world, candidate.x, candidate.y - 1) !== TileType.WaterTile) {
      continue;
    }
    setTile(world, candidate.x, candidate.y, TileType.Coral);
    placed += 1;
  }
}

function findBeachSpawnX(
  world: WorldData,
  side: OceanSide,
  oceanWidth: number,
  shoreDist: number,
  seaLevelY: number,
): number {
  const minD = shoreDist + 5;
  const maxD = oceanWidth - 1 - 10;
  const toX = (d: number): number => (side === 'west' ? d : world.width - 1 - d);
  if (maxD < minD) {
    // Too narrow for the decorative margin: fall back to any dry beach column.
    for (let d = oceanWidth - 1; d >= 0; d -= 1) {
      const x = toX(d);
      const groundY = surfaceAt(world, x);
      if (
        groundY <= seaLevelY - 1 &&
        tileAt(world, x, groundY - 1) === TileType.Air &&
        tileAt(world, x, groundY - 2) === TileType.Air
      ) {
        return x;
      }
    }
    return clampInt(toX(Math.floor(oceanWidth / 2)), 0, world.width - 1);
  }

  const centerD = Math.floor((minD + maxD) / 2);
  const maxDelta = Math.max(centerD - minD, maxD - centerD);
  for (let delta = 0; delta <= maxDelta; delta += 1) {
    const candidates = delta === 0 ? [centerD] : [centerD - delta, centerD + delta];
    for (const d of candidates) {
      if (d < minD || d > maxD) {
        continue;
      }
      const x = toX(d);
      const groundY = surfaceAt(world, x);
      if (groundY > seaLevelY - 1) {
        continue;
      }
      if (tileAt(world, x, groundY - 1) !== TileType.Air) {
        continue;
      }
      if (tileAt(world, x, groundY - 2) !== TileType.Air) {
        continue;
      }
      let blocked = false;
      for (let dx = -1; dx <= 1 && !blocked; dx += 1) {
        for (let dy = 1; dy <= 3; dy += 1) {
          if (tileAt(world, x + dx, groundY - dy) === TileType.PalmTrunk) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        return x;
      }
    }
  }

  return clampInt(toX(centerD), 0, world.width - 1);
}

function generateOceanSide(
  world: WorldData,
  rng: Rng,
  side: OceanSide,
  oceanWidth: number,
): OceanSideResult {
  const inlandEdge = side === 'west' ? oceanWidth - 1 : world.width - oceanWidth;
  const seaLevelY = clampInt(
    surfaceAt(world, inlandEdge),
    SURFACE_MIN_Y + 6,
    SURFACE_MAX_Y - 10,
  );
  const shoreDist = Math.floor(oceanWidth * 0.68);
  const deepStart = Math.floor(shoreDist * 0.45);
  const deepTargetDepth = 34 + Math.floor(rng() * 7);
  const dunePhase = rng() * Math.PI * 2;
  const beachBlendStart = Math.max(shoreDist, oceanWidth - 18);
  const beachBlendSpan = Math.max(1, oceanWidth - 1 - beachBlendStart);
  const slopeSpan = Math.max(1, shoreDist - 1 - deepStart);
  const seawallX = side === 'west' ? shoreDist : world.width - 1 - shoreDist;
  const coralCandidates: SeaFloorCandidate[] = [];
  let deepFloorY = seaLevelY;

  const toX = (d: number): number => (side === 'west' ? d : world.width - 1 - d);

  for (let d = 0; d < oceanWidth; d += 1) {
    const x = toX(d);
    if (x < 0 || x >= world.width) {
      continue;
    }

    if (d < shoreDist) {
      const ramp = smoothstep((shoreDist - 1 - d) / slopeSpan);
      let depth = 2 + (deepTargetDepth - 2) * ramp;
      if (d <= deepStart) {
        depth = clampInt(
          Math.round(depth + Math.sin(d * 0.19 + dunePhase) * 2),
          34,
          40,
        );
      } else {
        depth = Math.max(2, Math.round(depth));
      }
      const seabedCap = Math.max(seaLevelY + 2, world.height - 28);
      const seabedY = Math.min(seaLevelY + depth, seabedCap);
      if (seabedY > deepFloorY) {
        deepFloorY = seabedY;
      }

      // Open sky above the water line.
      for (let y = 0; y < seaLevelY && y < world.height; y += 1) {
        setTile(world, x, y, TileType.Air);
      }
      for (let y = seaLevelY; y < seabedY; y += 1) {
        setTile(world, x, y, TileType.WaterTile);
      }
      const sandBottom = Math.min(world.height - 1, seabedY + SEA_SAND_DEPTH - 1);
      for (let y = seabedY; y <= sandBottom; y += 1) {
        setTile(world, x, y, TileType.SandBlock);
      }
      const stoneBottom = Math.min(world.height - 1, sandBottom + SEA_SANDSTONE_DEPTH);
      for (let y = sandBottom + 1; y <= stoneBottom; y += 1) {
        setTile(world, x, y, TileType.SandstoneBlock);
      }

      const walls = world.walls;
      if (walls !== undefined) {
        for (let y = 0; y < world.height; y += 1) {
          walls[y * world.width + x] = 0;
        }
      }

      world.surfaceHeights[x] = seaLevelY;

      if (seabedY - seaLevelY >= 4) {
        coralCandidates.push({ x, y: seabedY - 1 });
      }
      continue;
    }

    let groundY: number;
    if (d >= beachBlendStart) {
      const blend = smoothstep((d - beachBlendStart) / beachBlendSpan);
      groundY = Math.round(seaLevelY - 2 + 2 * blend);
    } else {
      const blend = smoothstep((d - shoreDist) / Math.max(1, beachBlendStart - shoreDist));
      groundY = Math.round(seaLevelY - 1 - blend);
    }
    groundY = clampInt(groundY, 1, world.height - 1);

    // Clear every legacy trunk, leaf, corrupt grass and mushroom above the
    // new golden beach. This is what makes the eastern shore pristine too.
    for (let y = 0; y < groundY; y += 1) {
      setTile(world, x, y, TileType.Air);
    }

    const sandDepth =
      SAND_DEPTH_MIN + Math.floor(rng() * (SAND_DEPTH_MAX - SAND_DEPTH_MIN + 1));
    const sandBottom = Math.min(world.height - 1, groundY + sandDepth - 1);
    for (let y = groundY; y <= sandBottom; y += 1) {
      setTile(world, x, y, TileType.SandBlock);
    }
    const stoneBottom = Math.min(world.height - 1, sandBottom + SANDSTONE_DEPTH);
    for (let y = sandBottom + 1; y <= stoneBottom; y += 1) {
      setTile(world, x, y, TileType.SandstoneBlock);
    }

    world.surfaceHeights[x] = groundY;
  }

  generatePalms(world, rng, side, oceanWidth, shoreDist, seaLevelY);
  generateSeashells(world, rng, side, oceanWidth, shoreDist, seaLevelY);
  generateCorals(world, rng, coralCandidates);

  // The beach carve clears every trunk above the new sand, which can strand a
  // strip of old canopy on the first inland boundary column (d = oceanWidth).
  // Drop only the leaves there that have no trunk left in their local support
  // neighbourhood, so genuine trees just outside the beach keep their crown.
  const inlandBoundaryX = toX(oceanWidth);
  if (inlandBoundaryX >= 0 && inlandBoundaryX < world.width) {
    for (let y = 0; y < world.height; y += 1) {
      if (tileAt(world, inlandBoundaryX, y) !== TileType.TreeLeaves) {
        continue;
      }
      let supported = false;
      for (let dy = 0; dy <= 3 && !supported; dy += 1) {
        const sy = y + dy;
        if (sy >= world.height) {
          break;
        }
        for (let dx = -2; dx <= 2; dx += 1) {
          const sx = inlandBoundaryX + dx;
          if (sx < 0 || sx >= world.width) {
            continue;
          }
          if (tileAt(world, sx, sy) === TileType.TreeTrunk) {
            supported = true;
            break;
          }
        }
      }
      if (!supported) {
        setTile(world, inlandBoundaryX, y, TileType.Air);
      }
    }
  }

  return {
    shoreX: seawallX,
    seaLevelY,
    beachTx: findBeachSpawnX(world, side, oceanWidth, shoreDist, seaLevelY),
    deepFloorY,
  };
}

/**
 * Creates the western and eastern Ocean biomes: beaches, palm groves, seashells,
 * sheltered sea basins, sandy seabeds and coral reefs. This pass uses its own
 * deterministic PRNG and never consumes the main WorldGen RNG stream, so the
 * inland terrain, ore veins, chests and forest pools stay byte-for-byte stable.
 */
export function generateOceanBiomes(world: WorldData, seed: number): OceanWorldData {
  const rng = mulberry32(((seed >>> 0) ^ 0x0c3a4901) >>> 0);
  const adaptiveWidth =
    world.width < OCEAN_WIDTH * 3
      ? Math.max(24, Math.floor(world.width * 0.075))
      : OCEAN_WIDTH;
  // Tiny synthetic test worlds cannot host two full oceans; keep a one-column
  // inland gap so the west and east bands never overlap.
  const oceanWidth = Math.min(
    adaptiveWidth,
    Math.max(1, Math.floor((world.width - 1) / 2)),
  );
  const westEnd = oceanWidth - 1;
  const eastStart = world.width - oceanWidth;

  const west = generateOceanSide(world, rng, 'west', oceanWidth);
  const east = generateOceanSide(world, rng, 'east', oceanWidth);

  const data: OceanWorldData = {
    westOceanEndX: westEnd,
    eastOceanStartX: eastStart,
    westShoreX: west.shoreX,
    westSeaLevelY: west.seaLevelY,
    westBeachTx: west.beachTx,
    westDeepFloorY: west.deepFloorY,
    eastShoreX: east.shoreX,
    eastSeaLevelY: east.seaLevelY,
    eastBeachTx: east.beachTx,
    eastDeepFloorY: east.deepFloorY,
  };

  world.westOceanEndX = westEnd;
  world.eastOceanStartX = eastStart;
  world.oceanData = data;

  return data;
}
