import { TILE_DEFS, UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  WallType,
  type UndergroundBiomeBox,
  type UndergroundBiomeZones,
  type UndergroundCorruptionZone,
  type WorldData,
} from '../types';

type Rng = () => number;

/** Tiles the underground biome pass must always preserve. */
const KEEP_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DungeonBrick,
  TileType.LifeCrystal,
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.GlowingMushroomGrass,
  TileType.GlowingMushroom,
]);

const HARDMODE_KEEP_TILES: ReadonlySet<TileType> = new Set<TileType>([
  ...KEEP_TILES,
  TileType.MythrilOre,
  TileType.AdamantiteOre,
]);

const CORRUPTIBLE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Stone,
  TileType.Dirt,
  TileType.IceBlock,
  TileType.SandstoneBlock,
  TileType.HardenedSandstone,
  TileType.MudBlock,
  TileType.SnowBlock,
  TileType.SandBlock,
]);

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

function inBoundsWorld(world: WorldData, tx: number, ty: number): boolean {
  return tx >= 0 && tx < world.width && ty >= 0 && ty < world.height;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (!inBoundsWorld(world, tx, ty)) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

function isSolidTile(tile: TileType): boolean {
  return TILE_DEFS[tile].solid;
}

interface ProtectionContext {
  chestShield: ReadonlySet<number>;
  cabinShield: ReadonlySet<number>;
}

/** Precomputes chest / cabin shields once so the carve loops stay O(1) per cell. */
function buildProtectionContext(world: WorldData): ProtectionContext {
  const chestShield = new Set<number>();
  const chests = world.chests;
  if (chests !== undefined) {
    for (const chest of chests) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const tx = chest.tx + dx;
          const ty = chest.ty + dy;
          if (inBoundsWorld(world, tx, ty)) {
            chestShield.add(ty * world.width + tx);
          }
        }
      }
    }
  }

  const cabinShield = new Set<number>();
  const cabins = world.caveCabins;
  if (cabins !== undefined) {
    for (const cabin of cabins) {
      for (let y = cabin.minTy; y <= cabin.maxTy; y += 1) {
        for (let x = cabin.minTx; x <= cabin.maxTx; x += 1) {
          if (inBoundsWorld(world, x, y)) {
            cabinShield.add(y * world.width + x);
          }
        }
      }
    }
  }

  return { chestShield, cabinShield };
}

function isProtectedCell(
  world: WorldData,
  tx: number,
  ty: number,
  ctx: ProtectionContext,
  extra?: ReadonlySet<TileType>,
): boolean {
  if (!inBoundsWorld(world, tx, ty)) {
    return true;
  }
  const index = ty * world.width + tx;
  const tile = world.tiles[index] as TileType;
  if (KEEP_TILES.has(tile) || extra?.has(tile) === true) {
    return true;
  }
  if (world.walls?.[index] === WallType.DungeonWall) {
    return true;
  }
  return ctx.chestShield.has(index) || ctx.cabinShield.has(index);
}

function writeTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
  ctx: ProtectionContext,
  extra?: ReadonlySet<TileType>,
): boolean {
  if (!inBoundsWorld(world, tx, ty)) {
    return false;
  }
  if (isProtectedCell(world, tx, ty, ctx, extra)) {
    return false;
  }
  world.tiles[ty * world.width + tx] = tile;
  return true;
}

function hasSolidNeighbor(world: WorldData, tx: number, ty: number): boolean {
  return (
    isSolidTile(tileAt(world, tx - 1, ty)) ||
    isSolidTile(tileAt(world, tx + 1, ty)) ||
    isSolidTile(tileAt(world, tx, ty - 1)) ||
    isSolidTile(tileAt(world, tx, ty + 1))
  );
}

function hasAirNeighbor(world: WorldData, tx: number, ty: number): boolean {
  return (
    tileAt(world, tx - 1, ty) === TileType.Air ||
    tileAt(world, tx + 1, ty) === TileType.Air ||
    tileAt(world, tx, ty - 1) === TileType.Air ||
    tileAt(world, tx, ty + 1) === TileType.Air
  );
}

function carveCircle(
  world: WorldData,
  ctx: ProtectionContext,
  cx: number,
  cy: number,
  radius: number,
): void {
  const limit = Math.max(0, Math.floor(radius));
  const radiusSq = radius * radius;
  for (let dy = -limit; dy <= limit; dy += 1) {
    for (let dx = -limit; dx <= limit; dx += 1) {
      if (dx * dx + dy * dy > radiusSq) {
        continue;
      }
      writeTile(world, cx + dx, cy + dy, TileType.Air, ctx);
    }
  }
}

function carveTunnelBore(
  world: WorldData,
  ctx: ProtectionContext,
  cx: number,
  cy: number,
  width: number,
): void {
  const clampedWidth = Math.max(1, Math.floor(width));
  const halfLeft = Math.floor((clampedWidth - 1) / 2);
  const halfRight = clampedWidth - 1 - halfLeft;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -halfLeft; dx <= halfRight; dx += 1) {
      writeTile(world, cx + dx, cy + dy, TileType.Air, ctx);
    }
  }
}

function carveEllipse(
  world: WorldData,
  ctx: ProtectionContext,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  if (rx <= 0 || ry <= 0) {
    return;
  }
  for (let y = cy - ry; y <= cy + ry; y += 1) {
    const ny = (y - cy) / ry;
    const width = Math.floor(rx * Math.sqrt(Math.max(0, 1 - ny * ny)));
    for (let x = cx - width; x <= cx + width; x += 1) {
      writeTile(world, x, y, TileType.Air, ctx);
    }
  }
}

function carveCorridor(
  world: WorldData,
  ctx: ProtectionContext,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
): void {
  const distance = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(distance));
  const radius = Math.max(1, width / 2);
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    carveCircle(world, ctx, x, y, radius);
  }
}

function tileBox(
  world: WorldData,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number,
): UndergroundBiomeBox {
  return {
    minTx: clampInt(minTx, 0, world.width - 1),
    maxTx: clampInt(maxTx, 0, world.width - 1),
    minTy: clampInt(minTy, 0, world.height - 1),
    maxTy: clampInt(maxTy, 0, world.height - 1),
  };
}

/* ------------------------------------------------------------------ */
/* A. Underground Desert: oval anthill caverns                         */
/* ------------------------------------------------------------------ */

function generateUndergroundDesert(
  world: WorldData,
  rng: Rng,
  ctx: ProtectionContext,
  bandStart: number,
  bandEnd: number,
  underworldStartY: number,
): UndergroundBiomeBox | undefined {
  const start = Math.max(2, bandStart + 8);
  const end = Math.min(world.width - 3, bandEnd - 8);
  if (end - start < 16) {
    return undefined;
  }

  const bandWidth = end - start + 1;
  const centerX = clampInt(
    start + Math.floor(rng() * bandWidth),
    start,
    end,
  );
  const minTy = Math.max(2, surfaceAt(world, centerX) + 26);
  const maxTy = Math.min(world.height - 4, underworldStartY - 60);
  if (maxTy - minTy < 24) {
    return undefined;
  }

  let rx = clampInt(Math.floor(bandWidth * 0.3), 10, 100);
  const maxRx = Math.max(4, Math.floor((bandWidth - 6) / 2));
  rx = Math.min(rx, maxRx);
  const maxRy = Math.max(8, Math.floor((maxTy - minTy) / 2) - 4);
  let ry = clampInt(Math.floor((maxTy - minTy) * 0.34), 14, 130);
  ry = Math.min(ry, maxRy);

  const cx = clampInt(
    start + rx + Math.floor(rng() * Math.max(1, bandWidth - rx * 2)),
    start + rx,
    end - rx,
  );
  const minCy = minTy + ry;
  const maxCy = maxTy - ry;
  const cy =
    minCy >= maxCy
      ? Math.floor((minTy + maxTy) / 2)
      : minCy + Math.floor(rng() * (maxCy - minCy + 1));

  const box = tileBox(world, cx - rx, cx + rx, cy - ry, cy + ry);

  // Central fossil gallery: a broad, low chamber at the heart of the anthill.
  const galleryRx = Math.min(rx, clampInt(Math.floor(rx * 0.55), 8, 30));
  const galleryRy = Math.min(ry, clampInt(Math.floor(ry * 0.22), 4, 9));
  carveEllipse(world, ctx, cx, cy, galleryRx, galleryRy);

  // 5-7 winding honeycombed antlion tunnels radiate out from the gallery.
  const tunnelCount = 5 + Math.floor(rng() * 3);
  for (let tunnel = 0; tunnel < tunnelCount; tunnel += 1) {
    let angle = (tunnel / tunnelCount) * Math.PI * 2 + rng() * 0.7;
    let px = cx + Math.cos(angle) * galleryRx * 0.35;
    let py = cy + Math.sin(angle) * galleryRy * 0.35;
    const steps = 28 + Math.floor(rng() * 24);
    const width = 3 + Math.floor(rng() * 2);
    for (let step = 0; step < steps; step += 1) {
      const nx = (px - cx) / Math.max(1, rx - 2);
      const ny = (py - cy) / Math.max(1, ry - 2);
      if (nx * nx + ny * ny >= 0.94) {
        break;
      }
      const outward = Math.atan2(ny, nx);
      angle = angle * 0.7 + outward * 0.3 + (rng() - 0.5) * 0.4;
      px += Math.cos(angle);
      py += Math.sin(angle);
      carveTunnelBore(world, ctx, Math.round(px), Math.round(py), width);

      // Occasional honeycomb side pocket widens the tunnel network.
      if (rng() < 0.07) {
        carveCircle(
          world,
          ctx,
          Math.round(px) + Math.floor(rng() * 5) - 2,
          Math.round(py) + Math.floor(rng() * 5) - 2,
          2 + Math.floor(rng() * 2),
        );
      }
    }
  }

  // Line exposed sandstone rims with hardened sandstone while keeping plenty of
  // plain sandstone intact in the surrounding rock mass.
  const hardened: number[] = [];
  for (let y = box.minTy; y <= box.maxTy; y += 1) {
    for (let x = box.minTx; x <= box.maxTx; x += 1) {
      const nx = (x - cx) / Math.max(1, rx);
      const ny = (y - cy) / Math.max(1, ry);
      if (nx * nx + ny * ny > 1) {
        continue;
      }
      if (tileAt(world, x, y) !== TileType.SandstoneBlock) {
        continue;
      }
      if (!hasAirNeighbor(world, x, y)) {
        continue;
      }
      if (rng() < 0.8 && writeTile(world, x, y, TileType.HardenedSandstone, ctx)) {
        hardened.push(y * world.width + x);
      }
    }
  }

  // A handful of compact hardened-sandstone pockets inside otherwise solid rock.
  const pocketCount = 8 + Math.floor(rng() * 5);
  for (let pocket = 0; pocket < pocketCount; pocket += 1) {
    const px = cx + Math.floor((rng() * 2 - 1) * rx * 0.85);
    const py = cy + Math.floor((rng() * 2 - 1) * ry * 0.85);
    const radius = 2 + Math.floor(rng() * 2);
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx * dx + dy * dy > radius * radius) {
          continue;
        }
        const tx = px + dx;
        const ty = py + dy;
        if (tileAt(world, tx, ty) === TileType.SandstoneBlock) {
          writeTile(world, tx, ty, TileType.HardenedSandstone, ctx);
        }
      }
    }
  }

  // Fossil flecks: a few gem / gold glints embedded in the hardened walls.
  if (hardened.length > 0) {
    const fleckCount = Math.min(hardened.length, 8 + Math.floor(rng() * 8));
    for (let fleck = 0; fleck < fleckCount; fleck += 1) {
      const pick = Math.floor(rng() * hardened.length);
      const index = hardened[pick];
      const ox = index % world.width;
      const oy = Math.floor(index / world.width);
      if (tileAt(world, ox, oy) !== TileType.HardenedSandstone) {
        continue;
      }
      const ore = rng() < 0.6 ? TileType.GemOre : TileType.GoldOre;
      writeTile(world, ox, oy, ore, ctx);
    }
  }

  return box;
}

/* ------------------------------------------------------------------ */
/* B. Underground Snow: glacial caverns, frozen pools and ice crystals */
/* ------------------------------------------------------------------ */

interface SnowCavern {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

function generateUndergroundSnow(
  world: WorldData,
  rng: Rng,
  ctx: ProtectionContext,
  bandStart: number,
  bandEnd: number,
  underworldStartY: number,
): UndergroundBiomeBox | undefined {
  const start = Math.max(2, bandStart + 8);
  const end = Math.min(world.width - 3, bandEnd - 8);
  if (end - start < 18) {
    return undefined;
  }

  const anchorX = clampInt(
    start + Math.floor(rng() * (end - start + 1)),
    start,
    end,
  );
  const minTy = Math.max(2, surfaceAt(world, anchorX) + 26);
  const maxTy = Math.min(world.height - 4, underworldStartY - 60);
  if (maxTy - minTy < 24) {
    return undefined;
  }

  const bandWidth = end - start + 1;
  const cavernCount = 4 + Math.floor(rng() * 3);
  const halfX = Math.min(
    12,
    Math.max(4, Math.floor(bandWidth / (cavernCount * 2 + 2))),
  );

  const centers: SnowCavern[] = [];
  for (let i = 0; i < cavernCount; i += 1) {
    const slotMin = start + halfX + 2;
    const slotMax = end - halfX - 2;
    if (slotMax < slotMin) {
      break;
    }
    const slot = slotMin + ((i + 0.5) / cavernCount) * (slotMax - slotMin);
    const x = clampInt(
      Math.round(slot) + Math.floor(rng() * 9) - 4,
      slotMin,
      slotMax,
    );
    const ry = 5 + Math.floor(rng() * 4);
    const cavernMinY = minTy + ry + 2;
    const cavernMaxY = maxTy - ry - 2;
    const y =
      cavernMinY >= cavernMaxY
        ? Math.floor((minTy + maxTy) / 2)
        : cavernMinY + Math.floor(rng() * (cavernMaxY - cavernMinY + 1));
    const rx = halfX - 1 + Math.floor(rng() * 3);
    centers.push({ x, y, rx, ry });
    carveEllipse(world, ctx, x, y, rx, ry);
  }

  if (centers.length === 0) {
    return undefined;
  }

  // Slanted ice corridors bind every cavern into one glacial network.
  for (let i = 1; i < centers.length; i += 1) {
    const prev = centers[i - 1];
    const next = centers[i];
    carveCorridor(world, ctx, prev.x, prev.y, next.x, next.y, 4 + Math.floor(rng() * 3));
  }

  let minX = centers[0].x - centers[0].rx;
  let maxX = centers[0].x + centers[0].rx;
  let minY = centers[0].y - centers[0].ry;
  let maxY = centers[0].y + centers[0].ry;
  for (const center of centers) {
    minX = Math.min(minX, center.x - center.rx);
    maxX = Math.max(maxX, center.x + center.rx);
    minY = Math.min(minY, center.y - center.ry);
    maxY = Math.max(maxY, center.y + center.ry);
  }
  const box = tileBox(world, minX, maxX, minY, maxY);

  // Subterranean frozen water pools held inside solid ice basins.
  const poolCount = 2 + Math.floor(rng() * 2);
  const usedPools = new Set<number>();
  const poolHeadspace = new Set<number>();
  for (let pool = 0; pool < poolCount && usedPools.size < centers.length; pool += 1) {
    let index = Math.floor(rng() * centers.length);
    while (usedPools.has(index) && usedPools.size < centers.length) {
      index = (index + 1) % centers.length;
    }
    if (usedPools.has(index)) {
      break;
    }
    usedPools.add(index);
    const center = centers[index];
    const halfW = 4 + Math.floor(rng() * 4);
    const depth = 2 + Math.floor(rng() * 2);
    const topY = clampInt(
      center.y + Math.floor(center.ry * 0.15),
      minTy + 1,
      maxTy - depth - 3,
    );
    const left = center.x - halfW;
    const right = center.x + halfW;

    for (let x = left; x <= right; x += 1) {
      const edge = Math.abs(x - center.x) / halfW;
      const taper = Math.floor(edge * edge * 2);
      const bottom = topY + depth - taper;
      // Carve three rows of open cavern headspace directly above the pool
      // surface so every water tile has clean air above it.
      for (let dy = 1; dy <= 3; dy += 1) {
        const hy = topY - dy;
        if (writeTile(world, x, hy, TileType.Air, ctx)) {
          poolHeadspace.add(hy * world.width + x);
        }
      }
      const aboveWater = tileAt(world, x, topY - 1);
      if (aboveWater !== TileType.Air && aboveWater !== TileType.WaterTile) {
        continue;
      }
      for (let y = topY; y <= bottom; y += 1) {
        writeTile(world, x, y, TileType.WaterTile, ctx);
      }
      for (let k = 1; k <= 2; k += 1) {
        writeTile(world, x, bottom + k, TileType.IceBlock, ctx);
      }
    }
    for (let y = topY - 1; y <= topY + depth + 3; y += 1) {
      writeTile(world, left - 1, y, TileType.IceBlock, ctx);
      writeTile(world, right + 1, y, TileType.IceBlock, ctx);
    }
  }

  // Glowing blue icicle / crystal clusters hang from ceilings and walls.
  for (let y = box.minTy; y <= box.maxTy; y += 1) {
    for (let x = box.minTx; x <= box.maxTx; x += 1) {
      if (tileAt(world, x, y) !== TileType.Air) {
        continue;
      }
      const above = tileAt(world, x, y - 1);
      if (isSolidTile(above) && rng() < 0.16) {
        const length = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < length; k += 1) {
          if (tileAt(world, x, y + k) !== TileType.Air) {
            break;
          }
          writeTile(world, x, y + k, TileType.FrozenIceBrick, ctx);
        }
        continue;
      }
      const leftSolid = isSolidTile(tileAt(world, x - 1, y));
      const rightSolid = isSolidTile(tileAt(world, x + 1, y));
      if ((leftSolid || rightSolid) && rng() < 0.05) {
        const direction = leftSolid ? 1 : -1;
        const length = 1 + Math.floor(rng() * 2);
        for (let k = 0; k < length; k += 1) {
          if (tileAt(world, x + direction * k, y) !== TileType.Air) {
            break;
          }
          writeTile(world, x + direction * k, y, TileType.FrozenIceBrick, ctx);
        }
      }
    }
  }

  // Decorations may have intruded into the pool headspace; clear it again so
  // the three open rows above every water surface remain guaranteed.
  for (const index of poolHeadspace) {
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    writeTile(world, x, y, TileType.Air, ctx);
  }

  return box;
}

/* ------------------------------------------------------------------ */
/* C. Underground Jungle: mud caverns, grass and three bee hives        */
/* ------------------------------------------------------------------ */

interface JungleCavern {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

function buildHive(
  world: WorldData,
  rng: Rng,
  ctx: ProtectionContext,
  cx: number,
  cy: number,
): UndergroundBiomeBox | undefined {
  const rx = 12 + Math.floor(rng() * 5); // 12..16
  const ry = 8 + Math.floor(rng() * 4); // 8..11
  const shell = 2 + Math.floor(rng() * 2); // 2..3
  const outerRx = rx + shell;
  const outerRy = ry + shell;
  if (
    cx - outerRx < 0 ||
    cx + outerRx >= world.width ||
    cy - outerRy < 0 ||
    cy + outerRy >= world.height
  ) {
    return undefined;
  }

  for (let y = cy - outerRy; y <= cy + outerRy; y += 1) {
    for (let x = cx - outerRx; x <= cx + outerRx; x += 1) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const ox = (x - cx) / outerRx;
      const oy = (y - cy) / outerRy;
      if (nx * nx + ny * ny <= 1) {
        writeTile(world, x, y, TileType.Air, ctx);
      } else if (ox * ox + oy * oy <= 1) {
        writeTile(world, x, y, TileType.HiveBlock, ctx);
      }
    }
  }

  // A small tunnel opens the shell so the hive can be entered from one side.
  const side = rng() < 0.5 ? -1 : 1;
  for (let step = 0; step <= shell + 1; step += 1) {
    const x = cx + side * (rx + step);
    for (let dy = -1; dy <= 1; dy += 1) {
      writeTile(world, x, cy + dy, TileType.Air, ctx);
    }
  }

  // Shallow golden honey floor: two layers of hive block with gold flecks.
  for (let x = cx - rx + 1; x <= cx + rx - 1; x += 1) {
    const nx = (x - cx) / rx;
    const bottom = cy + Math.floor(ry * Math.sqrt(Math.max(0, 1 - nx * nx)));
    for (let k = 1; k <= 2; k += 1) {
      writeTile(world, x, bottom - k, TileType.HiveBlock, ctx);
    }
    if (rng() < 0.18) {
      writeTile(world, x, bottom - 1, TileType.GoldOre, ctx);
    }
  }

  return tileBox(
    world,
    cx - outerRx,
    cx + outerRx,
    cy - outerRy,
    cy + outerRy,
  );
}

function generateUndergroundJungle(
  world: WorldData,
  rng: Rng,
  ctx: ProtectionContext,
  bandStart: number,
  bandEnd: number,
  underworldStartY: number,
  biomes: UndergroundBiomeZones,
): UndergroundBiomeBox | undefined {
  const start = Math.max(2, bandStart + 8);
  const end = Math.min(world.width - 3, bandEnd - 8);
  if (end - start < 20) {
    return undefined;
  }

  const bandWidth = end - start + 1;
  const anchorX = clampInt(
    start + Math.floor(rng() * bandWidth),
    start,
    end,
  );
  const minTy = Math.max(2, surfaceAt(world, anchorX) + 26);
  const maxTy = Math.min(world.height - 4, underworldStartY - 50);
  if (maxTy - minTy < 28) {
    return undefined;
  }

  let rx = clampInt(Math.floor(bandWidth * 0.32), 14, 110);
  rx = Math.min(rx, Math.max(6, Math.floor((bandWidth - 6) / 2)));
  const maxRy = Math.max(9, Math.floor((maxTy - minTy) / 2) - 4);
  let ry = clampInt(Math.floor((maxTy - minTy) * 0.4), 18, 160);
  ry = Math.min(ry, maxRy);

  const cx = clampInt(
    start + rx + Math.floor(rng() * Math.max(1, bandWidth - rx * 2)),
    start + rx,
    end - rx,
  );
  const minCy = minTy + ry;
  const maxCy = maxTy - ry;
  const cy =
    minCy >= maxCy
      ? Math.floor((minTy + maxTy) / 2)
      : minCy + Math.floor(rng() * (maxCy - minCy + 1));

  const box = tileBox(world, cx - rx, cx + rx, cy - ry, cy + ry);

  // Three sprawling mud tiers, each with two or three connected caverns.
  const tiers: JungleCavern[][] = [];
  const tierCount = 3;
  for (let tier = 0; tier < tierCount; tier += 1) {
    const tierMinY = box.minTy + 12 + Math.floor((tier / tierCount) * (box.maxTy - box.minTy - 24));
    const tierMaxY = box.minTy + 12 + Math.floor(((tier + 1) / tierCount) * (box.maxTy - box.minTy - 24));
    const cavernCount = 2 + Math.floor(rng() * 2);
    const tierCaverns: JungleCavern[] = [];
    for (let i = 0; i < cavernCount; i += 1) {
      const slotMin = box.minTx + 10;
      const slotMax = box.maxTx - 10;
      const slot = slotMin + ((i + 0.5) / cavernCount) * (slotMax - slotMin);
      const crx = clampInt(
        Math.floor((slotMax - slotMin) / (cavernCount * 2.3)),
        7,
        26,
      );
      const cry = 6 + Math.floor(rng() * 5);
      const cavX = clampInt(
        Math.round(slot) + Math.floor(rng() * 9) - 4,
        box.minTx + crx,
        box.maxTx - crx,
      );
      const cavY = clampInt(
        tierMinY + cry + Math.floor(rng() * Math.max(1, tierMaxY - tierMinY - cry * 2)),
        box.minTy + cry,
        box.maxTy - cry,
      );
      const cavern: JungleCavern = { x: cavX, y: cavY, rx: crx, ry: cry };
      carveEllipse(world, ctx, cavX, cavY, crx, cry);
      if (tierCaverns.length > 0) {
        const prev = tierCaverns[tierCaverns.length - 1];
        carveCorridor(world, ctx, prev.x, prev.y, cavX, cavY, 4 + Math.floor(rng() * 2));
      }
      tierCaverns.push(cavern);
    }
    tiers.push(tierCaverns);
  }

  // Slanted shafts connect adjacent jungle tiers into a multi-tier network.
  for (let tier = 1; tier < tiers.length; tier += 1) {
    const above = tiers[tier - 1];
    const below = tiers[tier];
    if (above.length === 0 || below.length === 0) {
      continue;
    }
    const a = above[Math.floor(rng() * above.length)];
    const b = below[Math.floor(rng() * below.length)];
    carveCorridor(world, ctx, a.x, a.y, b.x, b.y, 4 + Math.floor(rng() * 2));
  }

  // Mud rims around the carved caverns, then lush jungle grass on every
  // exposed mud ceiling and floor.
  for (let y = box.minTy; y <= box.maxTy; y += 1) {
    for (let x = box.minTx; x <= box.maxTx; x += 1) {
      const tile = tileAt(world, x, y);
      if (
        (tile === TileType.Stone || tile === TileType.Dirt) &&
        hasSolidNeighbor(world, x, y) &&
        rng() < 0.82
      ) {
        writeTile(world, x, y, TileType.MudBlock, ctx);
      }
    }
  }
  for (let y = box.minTy; y <= box.maxTy; y += 1) {
    for (let x = box.minTx; x <= box.maxTx; x += 1) {
      if (tileAt(world, x, y) !== TileType.MudBlock) {
        continue;
      }
      const exposedAbove = tileAt(world, x, y - 1) === TileType.Air;
      const exposedBelow = tileAt(world, x, y + 1) === TileType.Air;
      if ((exposedAbove || exposedBelow) && rng() < 0.9) {
        writeTile(world, x, y, TileType.JungleGrass, ctx);
      }
    }
  }

  // Three authentic underground bee hives, each with a honeycomb shell.
  const hives: UndergroundBiomeBox[] = [];
  if (biomes.hives === undefined) {
    biomes.hives = [];
  }
  for (let hive = 0; hive < 3; hive += 1) {
    const hiveRx = 16;
    const hiveRy = 12;
    const minHiveX = box.minTx + hiveRx + 4;
    const maxHiveX = box.maxTx - hiveRx - 4;
    const minHiveY = box.minTy + hiveRy + 4;
    const maxHiveY = box.maxTy - hiveRy - 4;
    if (minHiveX > maxHiveX || minHiveY > maxHiveY) {
      continue;
    }
    const centerX = clampInt(
      Math.round(
        minHiveX + ((hive + 0.5) / 3) * (maxHiveX - minHiveX) +
          Math.floor(rng() * 15) - 7,
      ),
      minHiveX,
      maxHiveX,
    );
    const centerY = clampInt(
      minHiveY + Math.floor(rng() * Math.max(1, maxHiveY - minHiveY)),
      minHiveY,
      maxHiveY,
    );
    const bounds = buildHive(world, rng, ctx, centerX, centerY);
    if (bounds !== undefined) {
      hives.push(bounds);
    }
  }
  biomes.hives = hives;

  return box;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Creates the Underground Desert, Underground Snow and Underground Jungle
 * biome bands on a freshly generated world. This pass uses its own PRNG and
 * only mutates underground tiles, leaving every existing RNG stream intact.
 */
export function generateUndergroundBiomes(world: WorldData, seed: number): void {
  const rng = mulberry32((seed ^ 0x290b10ee) >>> 0);
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  world.hardmodeCorruptionUnlocked = false;
  world.undergroundCorruptionZone = undefined;

  const biomes: UndergroundBiomeZones = { hives: [] };
  world.undergroundBiomes = biomes;

  const ctx = buildProtectionContext(world);

  const desertStart = world.desertStartX ?? Math.floor(world.width * 0.42);
  const desertEnd = world.desertEndX ?? Math.floor(world.width * 0.53);
  if (desertEnd > desertStart) {
    const desert = generateUndergroundDesert(
      world,
      rng,
      ctx,
      desertStart,
      desertEnd,
      underworldStartY,
    );
    if (desert !== undefined) {
      biomes.desert = desert;
    }
  }

  const snowStart = world.snowStartX ?? Math.floor(world.width * 0.17);
  const snowEnd = world.snowEndX ?? Math.floor(world.width * 0.29);
  if (snowEnd > snowStart) {
    const snow = generateUndergroundSnow(
      world,
      rng,
      ctx,
      snowStart,
      snowEnd,
      underworldStartY,
    );
    if (snow !== undefined) {
      biomes.snow = snow;
    }
  }

  const jungleStart = world.jungleStartX ?? Math.floor(world.width * 0.54);
  const jungleEnd = world.jungleEndX ?? Math.floor(world.width * 0.65);
  if (jungleEnd > jungleStart) {
    const jungle = generateUndergroundJungle(
      world,
      rng,
      ctx,
      jungleStart,
      jungleEnd,
      underworldStartY,
      biomes,
    );
    if (jungle !== undefined) {
      biomes.jungle = jungle;
    }
  }
}

/** True while the tile lies inside the awakened Hardmode Underground Corruption. */
export function isPointInUndergroundCorruptionZone(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (!world.hardmodeCorruptionUnlocked) {
    return false;
  }

  const zone = world.undergroundCorruptionZone;
  if (zone !== undefined && ty >= zone.minTy && ty <= zone.maxTy) {
    const t =
      zone.maxTy > zone.minTy
        ? (ty - zone.minTy) / (zone.maxTy - zone.minTy)
        : 0;
    const centerX = zone.topTx + (zone.originTx - zone.topTx) * t;
    if (Math.abs(tx - centerX) <= zone.halfWidth) {
      return true;
    }
  }

  if (world.corruptionStartX !== undefined && tx >= world.corruptionStartX) {
    const x = clampInt(tx, 0, world.width - 1);
    const surface = world.surfaceHeights[x] ?? 232;
    const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
    if (ty >= surface + 18 && ty < underworldStartY - 4) {
      return true;
    }
  }

  return false;
}

function hash2D(x: number, y: number, seed: number): number {
  let hash = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/**
 * Awakens the Hardmode Underground Corruption after the Wall of Flesh falls.
 * A diagonal V-stripe rises from the Underworld ceiling toward the Corruption,
 * then the deep corruption band is enriched with ebonstone and cursed stone.
 */
export function unlockHardmodeUndergroundCorruption(world: WorldData): {
  convertedTiles: number;
  cursedEbonstonePlaced: number;
  zone: UndergroundCorruptionZone;
} {
  const rng = mulberry32(((world.seed || 2026) ^ 0x6c078965) >>> 0);
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  const originTx = Math.floor(world.width * 0.56);
  const topTx = Math.floor(world.width * 0.72);
  const topSurface = world.surfaceHeights[clampInt(topTx, 0, world.width - 1)] ?? 232;
  const minTy = Math.max(20, topSurface + 18);
  const maxTy = Math.max(minTy + 10, underworldStartY - 8);
  const halfWidth =
    world.width >= 2000 ? 58 : Math.max(12, Math.floor(world.width * 0.04));
  const zone: UndergroundCorruptionZone = {
    originTx,
    topTx,
    minTy,
    maxTy,
    halfWidth,
  };

  const ctx = buildProtectionContext(world);
  let convertedTiles = 0;
  let cursedEbonstonePlaced = 0;

  const corruptTile = (tx: number, ty: number): void => {
    if (!inBoundsWorld(world, tx, ty)) {
      return;
    }
    const index = ty * world.width + tx;
    const tile = world.tiles[index] as TileType;
    const alreadyEbonstone = tile === TileType.Ebonstone;
    if (
      (!alreadyEbonstone && !CORRUPTIBLE_TILES.has(tile)) ||
      isProtectedCell(world, tx, ty, ctx, HARDMODE_KEEP_TILES)
    ) {
      return;
    }

    // Existing ebonstone already matches the base corruption, but a glowing
    // cursed cluster still blooms across it.
    if (alreadyEbonstone) {
      if (rng() < 0.14) {
        world.tiles[index] = TileType.CursedEbonstone;
        cursedEbonstonePlaced += 1;
        convertedTiles += 1;
      }
      return;
    }

    const exposed = hasAirNeighbor(world, tx, ty);
    const cursedChance = exposed ? 0.18 : 0.11;
    let nextTile: TileType = TileType.Ebonstone;
    if (rng() < cursedChance) {
      nextTile = TileType.CursedEbonstone;
    }
    if (rng() < 0.015) {
      nextTile = TileType.DemoniteOre;
    }
    world.tiles[index] = nextTile;
    if (nextTile === TileType.CursedEbonstone) {
      cursedEbonstonePlaced += 1;
    }
    convertedTiles += 1;
  };

  // Main diagonal V-stripe, walked row-major with a ragged organic edge.
  for (let y = minTy; y <= maxTy; y += 1) {
    if (y < 0 || y >= world.height) {
      continue;
    }
    const t = maxTy > minTy ? (y - minTy) / (maxTy - minTy) : 0;
    const centerX = topTx + (originTx - topTx) * t;
    const jitter = Math.floor(rng() * 9) - 4;
    const rowHalf = Math.max(4, halfWidth + jitter);
    const left = clampInt(Math.floor(centerX - rowHalf), 0, world.width - 1);
    const right = clampInt(Math.floor(centerX + rowHalf), 0, world.width - 1);
    for (let x = left; x <= right; x += 1) {
      corruptTile(x, y);
    }
  }

  // Enrich the deep underground beneath the surface Corruption as well.
  if (world.corruptionStartX !== undefined) {
    const corruptionStart = clampInt(
      Math.floor(world.corruptionStartX),
      0,
      world.width - 1,
    );
    const deepBottom = Math.min(world.height, underworldStartY - 4);
    for (let y = 0; y < deepBottom; y += 1) {
      for (let x = corruptionStart; x < world.width; x += 1) {
        const surface = world.surfaceHeights[x] ?? 232;
        if (y < surface + 18) {
          continue;
        }
        // Sparse deterministic sampling avoids flooding the entire deep biome.
        if (hash2D(x, y, world.seed) % 100 >= 12) {
          continue;
        }
        corruptTile(x, y);
      }
    }
  }

  world.hardmodeCorruptionUnlocked = true;
  world.undergroundCorruptionZone = zone;

  return { convertedTiles, cursedEbonstonePlaced, zone };
}
