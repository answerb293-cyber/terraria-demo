import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type { GameState } from '../types';
import type { LightEmitterTile } from './DynamicLighting';
import { getBiomeAtTile } from './parallax';

/**
 * Material-matched pixel colours for the footstep dust puff emitted when the
 * player lands on a solid tile. Terrain that should not kick up dust (air,
 * water, lava, torches, platforms used as decoration, ...) returns null.
 */
export interface FootstepDustSpec {
  readonly primary: string;
  readonly secondary: string;
}

const DUST_GRASS: FootstepDustSpec = { primary: '#4ade80', secondary: '#8b5a2b' };
const DUST_DIRT: FootstepDustSpec = { primary: '#8b5a2b', secondary: '#5c3a1e' };
const DUST_STONE: FootstepDustSpec = { primary: '#94a3b8', secondary: '#64748b' };
const DUST_SNOW: FootstepDustSpec = { primary: '#f0f9ff', secondary: '#7dd3fc' };
const DUST_SAND: FootstepDustSpec = { primary: '#fde68a', secondary: '#d97706' };
const DUST_JUNGLE: FootstepDustSpec = { primary: '#22c55e', secondary: '#78350f' };
const DUST_CORRUPT: FootstepDustSpec = { primary: '#a855f7', secondary: '#4c1d95' };
const DUST_MUSHROOM: FootstepDustSpec = { primary: '#38bdf8', secondary: '#1d4ed8' };
const DUST_HELL: FootstepDustSpec = { primary: '#fb923c', secondary: '#44403c' };
const DUST_WOOD: FootstepDustSpec = { primary: '#b47840', secondary: '#784820' };
const DUST_DUNGEON: FootstepDustSpec = { primary: '#60a5fa', secondary: '#1e3a5f' };
const DUST_SKY: FootstepDustSpec = { primary: '#f8fafc', secondary: '#fde047' };

/**
 * Resolves the authentic Terraria material colour pair for a tile underfoot.
 * Returns null for any tile that is not a solid surface, so callers can simply
 * skip the dust puff.
 */
export function getFootstepDustSpec(tile: TileType): FootstepDustSpec | null {
  switch (tile) {
    case TileType.Grass:
      return DUST_GRASS;
    case TileType.Dirt:
    case TileType.MudBlock:
      return DUST_DIRT;
    case TileType.Stone:
    case TileType.CopperOre:
    case TileType.IronOre:
    case TileType.GoldOre:
    case TileType.GemOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
      return DUST_STONE;
    case TileType.SnowBlock:
    case TileType.IceBlock:
      return DUST_SNOW;
    case TileType.SandBlock:
    case TileType.SandstoneBlock:
      return DUST_SAND;
    case TileType.JungleGrass:
      return DUST_JUNGLE;
    case TileType.CorruptGrass:
    case TileType.Ebonstone:
    case TileType.DemoniteOre:
      return DUST_CORRUPT;
    case TileType.GlowingMushroomGrass:
      return DUST_MUSHROOM;
    case TileType.Ash:
    case TileType.Hellstone:
    case TileType.ObsidianBrick:
      return DUST_HELL;
    case TileType.Wood:
    case TileType.Platform:
    case TileType.Workbench:
      return DUST_WOOD;
    case TileType.DungeonBrick:
      return DUST_DUNGEON;
    case TileType.CloudBlock:
    case TileType.SunplateBlock:
      return DUST_SKY;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Ambient layer palettes (module constants: no per-frame string churn).
// ---------------------------------------------------------------------------

const COLOR_EMBER_GOLD = '#fde047';
const COLOR_EMBER_ORANGE = '#fb923c';
const COLOR_SMOKE = 'rgba(71, 85, 105, 0.42)';
const COLOR_SPORE_CYAN = '#38bdf8';
const COLOR_SPORE_PALE = '#bae6fd';
const COLOR_DRIP = '#93c5fd';
const COLOR_CAVERN_DUST = 'rgba(203, 213, 225, 0.22)';
const COLOR_FIREFLY_CORE = '#bef264';
const COLOR_FIREFLY_HALO = '#fef08a';
const COLOR_LEAF_FOREST_A = '#4ade80';
const COLOR_LEAF_FOREST_B = '#22c55e';
const COLOR_POLLEN = '#fde68a';
const COLOR_FROST = '#f8fafc';
const COLOR_SAND_WISP = '#fde68a';

const TAU = Math.PI * 2;
const MAX_CAVE_DRIPS = 10;
const CAVERN_DUST_MOTES = 18;

/** Stable integer hash in 0..1 for a tile coordinate and salt. */
function tileHash(tx: number, ty: number, salt: number): number {
  let h =
    Math.imul(tx | 0, 0x1f123bb5) ^
    Math.imul(ty | 0, 0x5f356495) ^
    Math.imul(salt | 0, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Stable scalar hash in 0..1 for procedural particle indices. */
function scalarHash(value: number): number {
  const raw = Math.sin(value * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * Layer 1: torch / campfire embers and a wispy smoke speck.
 * Two rising ember pixels sway above each flame while one translucent smoke
 * mote drifts higher and slowly expands.
 */
function drawFireEmbers(
  ctx: CanvasRenderingContext2D,
  emitters: readonly LightEmitterTile[],
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  for (let i = 0; i < emitters.length; i += 1) {
    const emitter = emitters[i];
    const isTorch = emitter.tile === TileType.Torch;
    if (!isTorch && emitter.tile !== TileType.Campfire) {
      continue;
    }
    if (
      emitter.tx < startTx - 1 ||
      emitter.tx > endTx + 1 ||
      emitter.ty < startTy - 1 ||
      emitter.ty > endTy + 1
    ) {
      continue;
    }

    const baseX = emitter.tx * TILE_SIZE + TILE_SIZE * 0.5;
    const baseY = emitter.ty * TILE_SIZE + (isTorch ? 5 : 9);
    const seedBase = tileHash(emitter.tx, emitter.ty, 17);

    for (let e = 0; e < 2; e += 1) {
      const seed = (seedBase + e * 0.4831) % 1;
      const period = 1150 + seed * 950;
      const age = ((nowMs + seed * 2470) % period) / period;
      const lift = 2 + age * 14;
      const sway =
        Math.sin(age * TAU + seed * 9.4 + e * 2.1) * (0.6 + age * 2.0);
      const px = Math.round(baseX + (e === 0 ? -1.2 : 1.3) + sway);
      const py = Math.round(baseY - lift);

      ctx.globalAlpha = (1 - age) * 0.92;
      ctx.fillStyle = e === 0 ? COLOR_EMBER_GOLD : COLOR_EMBER_ORANGE;
      ctx.fillRect(px, py, 1, 1);
    }

    const smokeSeed = tileHash(emitter.tx, emitter.ty, 91);
    const smokePeriod = 2300 + smokeSeed * 1600;
    const smokeAge = ((nowMs + smokeSeed * 3300) % smokePeriod) / smokePeriod;
    const smokeX = Math.round(
      baseX + Math.sin(smokeAge * 4.2 + smokeSeed * 11.7) * (2 + smokeAge * 5),
    );
    const smokeY = Math.round(baseY - 17 - smokeAge * 15);
    const smokeSize = smokeAge > 0.55 ? 2 : 1;

    ctx.globalAlpha = 0.36 * (1 - smokeAge);
    ctx.fillStyle = COLOR_SMOKE;
    ctx.fillRect(smokeX, smokeY, smokeSize, smokeSize);
  }
}

/**
 * Layer 2: electric cyan-blue bioluminescent spores drifting up from every
 * glowing mushroom inside a visible mushroom zone.
 */
function drawMushroomSpores(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  emitters: readonly LightEmitterTile[],
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const zones = state.world.mushroomZones;

  for (let i = 0; i < emitters.length; i += 1) {
    const emitter = emitters[i];
    if (emitter.tile !== TileType.GlowingMushroom) {
      continue;
    }
    if (
      emitter.tx < startTx - 1 ||
      emitter.tx > endTx + 1 ||
      emitter.ty < startTy - 2 ||
      emitter.ty > endTy + 1
    ) {
      continue;
    }

    if (zones !== undefined && zones.length > 0) {
      let insideZone = false;
      for (let z = 0; z < zones.length; z += 1) {
        const zone = zones[z];
        if (
          emitter.tx >= zone.minTx &&
          emitter.tx <= zone.maxTx &&
          emitter.ty >= zone.minTy &&
          emitter.ty <= zone.maxTy
        ) {
          insideZone = true;
          break;
        }
      }
      if (!insideZone) {
        continue;
      }
    }

    const centerX = emitter.tx * TILE_SIZE + TILE_SIZE * 0.5;
    const baseY = emitter.ty * TILE_SIZE + 11;
    const seedBase = tileHash(emitter.tx, emitter.ty, 41);

    for (let s = 0; s < 2; s += 1) {
      const seed = (seedBase + s * 0.5179) % 1;
      const period = 2900 + seed * 2100;
      const age = ((nowMs + seed * 4100) % period) / period;
      const lift = 3 + age * 15;
      const sway = Math.sin(age * TAU * 0.8 + seed * 7 + s * 1.7) * 3;
      const px = Math.round(centerX + (s === 0 ? -2 : 2) + sway);
      const py = Math.round(baseY - lift);

      ctx.globalAlpha = (1 - age) * 0.88;
      ctx.fillStyle = s === 0 ? COLOR_SPORE_CYAN : COLOR_SPORE_PALE;
      ctx.fillRect(px, py, s === 1 && age > 0.5 ? 2 : 1, 1);
    }
  }
}

/**
 * Layer 3: cave ceiling drips with floor splash glints plus ultra-subtle
 * cavern dust motes floating through lit underground air.
 */
function drawCavernMoisture(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const world = state.world;
  const tiles = world.tiles;
  const width = world.width;
  const height = world.height;
  const surfaceHeights = world.surfaceHeights;
  const light = world.light;

  const minTy = Math.max(1, startTy);
  const maxTy = Math.min(endTy, height - 1);
  const minTx = Math.max(0, startTx);
  const maxTx = Math.min(endTx, width - 1);

  let drips = 0;
  let overhangCandidates = 0;
  for (let ty = minTy; ty <= maxTy && drips < MAX_CAVE_DRIPS; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (drips >= MAX_CAVE_DRIPS) {
        break;
      }
      const surface = surfaceHeights[tx] ?? height;
      if (ty <= surface + 8) {
        continue;
      }

      const index = ty * width + tx;
      const tile = tiles[index] as TileType;
      if (tile === TileType.Air || !TILE_DEFS[tile].solid) {
        continue;
      }
      const belowIndex = index + width;
      if (belowIndex >= tiles.length) {
        continue;
      }
      if ((tiles[belowIndex] as TileType) !== TileType.Air) {
        continue;
      }

      // Locate the cave floor beneath this overhang.
      let floorTy = -1;
      const scanLimit = Math.min(height - 1, ty + 34, endTy + 2);
      for (let fy = ty + 2; fy <= scanLimit; fy += 1) {
        const floorTile = tiles[fy * width + tx] as TileType;
        if (TILE_DEFS[floorTile].solid) {
          floorTy = fy;
          break;
        }
      }
      if (floorTy < 0) {
        continue;
      }

      const startY = ty * TILE_SIZE + TILE_SIZE;
      const floorTop = floorTy * TILE_SIZE;
      if (floorTop - startY < 10) {
        continue;
      }

      // Deterministic thinning: guarantee the first viable overhang, then take
      // every fifth candidate so a dense cavern view tops out near ten drips.
      overhangCandidates += 1;
      if (overhangCandidates > 1 && (overhangCandidates - 1) % 5 !== 0) {
        continue;
      }

      const seed = tileHash(tx, ty, 101);
      const period = 2100 + seed * 1500;
      const phase = ((nowMs + seed * 2900) % period) / period;
      const dripX = tx * TILE_SIZE + 4 + Math.floor(tileHash(tx, ty, 7) * 8);

      if (phase < 0.7) {
        // Quadratic fall: authentic accelerating water droplet.
        const p = phase / 0.7;
        const y = startY + (floorTop - startY - 2) * p * p;
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = COLOR_DRIP;
        ctx.fillRect(dripX, Math.round(y), 1, 2);
      } else if (phase < 0.88) {
        const splash = (phase - 0.7) / 0.18;
        ctx.globalAlpha = (1 - splash) * 0.9;
        ctx.fillStyle = COLOR_DRIP;
        // Two-pixel splash glint across the cave floor.
        ctx.fillRect(dripX - 1, floorTop - 1, 2, 1);
        if (splash > 0.35) {
          ctx.globalAlpha = (1 - splash) * 0.55;
          ctx.fillRect(dripX - 2, floorTop - 2, 1, 1);
          ctx.fillRect(dripX + 2, floorTop - 2, 1, 1);
        }
      }

      drips += 1;
    }
  }

  // Dim cavern dust motes: one pixel each, drawn only in lit underground air.
  const viewW = maxTx - minTx + 1;
  const viewH = maxTy - minTy + 1;
  if (viewW <= 0 || viewH <= 0) {
    return;
  }
  const drift = nowMs * 0.00022;
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLOR_CAVERN_DUST;
  for (let i = 0; i < CAVERN_DUST_MOTES; i += 1) {
    const hx = scalarHash(i * 12.9898 + 4.1);
    const hy = scalarHash(i * 7.233 + 11.7);
    const tx = minTx + Math.floor(hx * viewW);
    const ty = minTy + Math.floor(hy * viewH);
    if (tx < 0 || tx >= width || ty < 0 || ty >= height) {
      continue;
    }
    const surface = surfaceHeights[tx] ?? height;
    if (ty <= surface + 8) {
      continue;
    }
    const index = ty * width + tx;
    const tile = tiles[index] as TileType;
    if (tile !== TileType.Air && TILE_DEFS[tile].solid) {
      continue;
    }
    if (!(light[index] > 0.05)) {
      continue;
    }
    const x =
      tx * TILE_SIZE + hx * TILE_SIZE + Math.sin(drift + i * 1.7) * 3;
    const y =
      ty * TILE_SIZE + hy * TILE_SIZE + Math.cos(drift * 0.8 + i * 2.3) * 2;
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}

/**
 * Layer 4: surface night fireflies over forest / jungle grass, or daytime
 * sunlit pollen and tumbling leaves / frost / sand wisps.
 */
function drawSurfaceLife(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const world = state.world;
  const tiles = world.tiles;
  const width = world.width;
  const surfaceHeights = world.surfaceHeights;
  const viewW = endTx - startTx + 1;
  if (viewW <= 0) {
    return;
  }
  const viewTopPx = startTy * TILE_SIZE;
  const viewBottomPx = (endTy + 1) * TILE_SIZE;

  if (state.time.ambientLight < 0.45) {
    // Night: warm pulsing fireflies bobbing above grass.
    let drawn = 0;
    for (let i = 0; i < 42 && drawn < 14; i += 1) {
      const tx = startTx + Math.floor(scalarHash(i * 5.731 + 2.17) * viewW);
      if (tx < 0 || tx >= width) {
        continue;
      }
      const surfaceY = surfaceHeights[tx];
      if (surfaceY === undefined || !Number.isFinite(surfaceY)) {
        continue;
      }
      if (surfaceY < startTy || surfaceY > endTy) {
        continue;
      }
      const surfaceTile = tiles[surfaceY * width + tx] as TileType;
      if (
        surfaceTile !== TileType.Grass &&
        surfaceTile !== TileType.JungleGrass
      ) {
        continue;
      }
      const biome = getBiomeAtTile(world, tx, surfaceY);
      if (biome !== 'forest' && biome !== 'jungle') {
        continue;
      }
      const seed = scalarHash(i * 2.713 + 0.331);
      const seed2 = scalarHash(i * 9.13 + 6.7);
      const x = tx * TILE_SIZE + 2 + seed * 12;
      const y =
        surfaceY * TILE_SIZE -
        (8 + seed2 * 34) +
        Math.sin(nowMs * 0.0022 + seed * TAU) * 2.4;
      if (y < viewTopPx - 8 || y > viewBottomPx) {
        continue;
      }

      const pulse =
        0.45 + 0.55 * (0.5 + 0.5 * Math.sin(nowMs * 0.0031 + seed * TAU));
      ctx.globalAlpha = pulse * 0.2;
      ctx.fillStyle = COLOR_FIREFLY_HALO;
      ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = COLOR_FIREFLY_CORE;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 2);
      drawn += 1;
    }
    return;
  }

  // Day: pollen / leaves / frost / sand drifting diagonally with the breeze.
  const wind = state.weather?.windSpeed ?? 0;
  const span = viewW * TILE_SIZE + 64;
  let drawn = 0;
  for (let i = 0; i < 24 && drawn < 10; i += 1) {
    const seed = scalarHash(i * 4.173 + 1.219);
    const seed2 = scalarHash(i * 6.917 + 8.421);
    const speed = 0.006 + seed * 0.006;
    let offset = (seed * span + nowMs * speed * (1 + wind * 0.6)) % span;
    if (offset < 0) {
      offset += span;
    }
    const x = startTx * TILE_SIZE - 32 + offset;
    const tx = Math.floor(x / TILE_SIZE);
    if (tx < 0 || tx >= width) {
      continue;
    }
    const surfaceY = surfaceHeights[tx];
    if (surfaceY === undefined || !Number.isFinite(surfaceY)) {
      continue;
    }
    if (surfaceY < startTy - 1 || surfaceY > endTy) {
      continue;
    }
    const biome = getBiomeAtTile(world, tx, surfaceY);

    let color = COLOR_LEAF_FOREST_A;
    let particleW = 2;
    let particleH = 1;
    let isLeaf = true;
    switch (biome) {
      case 'forest':
        color = seed2 > 0.5 ? COLOR_LEAF_FOREST_A : COLOR_LEAF_FOREST_B;
        break;
      case 'jungle':
        color = seed2 > 0.5 ? COLOR_LEAF_FOREST_B : COLOR_LEAF_FOREST_A;
        break;
      case 'snow':
        color = COLOR_FROST;
        particleW = seed2 > 0.6 ? 2 : 1;
        isLeaf = false;
        break;
      case 'desert':
        color = COLOR_SAND_WISP;
        isLeaf = false;
        break;
      default:
        continue;
    }

    if (biome === 'forest' && i % 3 === 0) {
      // Sunlit pollen motes interleaved with the forest leaves.
      color = COLOR_POLLEN;
      particleW = 1;
      particleH = 1;
      isLeaf = false;
    } else if (isLeaf) {
      // Tumbling 2x1 / 1x2 leaf flip.
      if (Math.sin(nowMs * 0.004 + seed * TAU) > 0) {
        particleW = 2;
        particleH = 1;
      } else {
        particleW = 1;
        particleH = 2;
      }
    }

    const rise = 10 + seed2 * 54;
    const bob = Math.sin(nowMs * 0.0016 + seed * TAU) * 3;
    // Slow downward drift plus the horizontal breeze reads as a diagonal tumble.
    const sink = ((nowMs * 0.006 + seed2 * 17) % 22) - 11;
    const y = surfaceY * TILE_SIZE - rise + bob + sink;
    if (y < viewTopPx - 4 || y > viewBottomPx) {
      continue;
    }

    ctx.globalAlpha = biome === 'snow' ? 0.72 : 0.66;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), particleW, particleH);
    drawn += 1;
  }
}

/**
 * Draws the living-world ambient micro-particle pass in world space.
 *
 * Every particle position is derived deterministically from `(nowMs, index,
 * tileCoord)`, and the function allocates no arrays or objects per frame, so
 * the GC stays flat while all five ambient layers animate continuously.
 */
export function drawAmbientWorldParticles(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  emitters: readonly LightEmitterTile[],
  nowMs: number,
): void {
  if (endTx < startTx || endTy < startTy) {
    return;
  }

  ctx.save();
  drawFireEmbers(ctx, emitters, startTx, endTx, startTy, endTy, nowMs);
  drawMushroomSpores(
    ctx,
    state,
    emitters,
    startTx,
    endTx,
    startTy,
    endTy,
    nowMs,
  );
  drawCavernMoisture(ctx, state, startTx, endTx, startTy, endTy, nowMs);
  drawSurfaceLife(ctx, state, startTx, endTx, startTy, endTy, nowMs);
  ctx.restore();
}
