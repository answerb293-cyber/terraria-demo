import { TILE_DEFS, UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  WallType,
  type CaveCabinBounds,
  type MushroomBiomeZone,
  type WorldData,
} from '../types';

export interface UndergroundGenOptions {
  spawnCenterX: number;
  dungeonCenterX: number;
  protectedRanges: ReadonlyArray<readonly [number, number]>;
}

type Rng = () => number;

interface Point {
  x: number;
  y: number;
}

const GOLD_VEIN_TARGET = 42;
const GEM_VEIN_TARGET = 38;
const POT_CLUSTER_TARGET = 70;

/** Tiles the underground pass must preserve no matter which pass runs. */
const KEEP_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.DungeonBrick,
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.LifeCrystal,
]);

/** Independent deterministic 32-bit PRNG so the main world RNG is untouched. */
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

function isProtectedCell(world: WorldData, tx: number, ty: number): boolean {
  if (!inBoundsWorld(world, tx, ty)) {
    return true;
  }
  const index = ty * world.width + tx;
  if (KEEP_TILES.has(world.tiles[index] as TileType)) {
    return true;
  }
  return world.walls?.[index] === WallType.DungeonWall;
}

function assignTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
  shield?: ReadonlySet<number>,
): boolean {
  if (!inBoundsWorld(world, tx, ty) || isProtectedCell(world, tx, ty)) {
    return false;
  }
  const index = ty * world.width + tx;
  if (shield !== undefined && shield.has(index)) {
    return false;
  }
  world.tiles[index] = tile;
  return true;
}

function assignWall(
  world: WorldData,
  tx: number,
  ty: number,
  wall: WallType,
): void {
  if (!inBoundsWorld(world, tx, ty)) {
    return;
  }
  const walls = world.walls;
  if (!walls) {
    return;
  }
  const index = ty * world.width + tx;
  if (walls[index] === WallType.DungeonWall) {
    return;
  }
  walls[index] = wall;
}

/** Chests get a two-tile breathing room so their little rooms stay intact. */
function buildChestShield(world: WorldData): Set<number> {
  const shield = new Set<number>();
  for (let y = 0; y < world.height; y += 1) {
    for (let x = 0; x < world.width; x += 1) {
      if (tileAt(world, x, y) !== TileType.ChestTile) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (inBoundsWorld(world, x + dx, y + dy)) {
            shield.add((y + dy) * world.width + x + dx);
          }
        }
      }
    }
  }
  return shield;
}

function boxHasBlocked(
  world: WorldData,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  shield: ReadonlySet<number>,
): boolean {
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (
        !inBoundsWorld(world, x, y) ||
        isProtectedCell(world, x, y) ||
        shield.has(y * world.width + x)
      ) {
        return true;
      }
    }
  }
  return false;
}

function isSolidGround(tile: TileType): boolean {
  const def = TILE_DEFS[tile];
  return def.solid && !def.platform;
}

function surfaceAt(world: WorldData, tx: number): number {
  const x = clampInt(tx, 0, world.width - 1);
  const height = world.surfaceHeights[x];
  return Number.isFinite(height) ? height : Math.floor(world.height * 0.22);
}

function hasAdjacentAir(world: WorldData, tx: number, ty: number): boolean {
  return (
    tileAt(world, tx - 1, ty) === TileType.Air ||
    tileAt(world, tx + 1, ty) === TileType.Air ||
    tileAt(world, tx, ty - 1) === TileType.Air ||
    tileAt(world, tx, ty + 1) === TileType.Air
  );
}

function isGoldHost(tile: TileType): boolean {
  return (
    tile === TileType.Stone ||
    tile === TileType.IceBlock ||
    tile === TileType.SandstoneBlock ||
    tile === TileType.MudBlock
  );
}

function isMudHost(tile: TileType): boolean {
  if (tile === TileType.Air) {
    return true;
  }
  return TILE_DEFS[tile].solid && !TILE_DEFS[tile].platform;
}

function collectVein(
  world: WorldData,
  rng: Rng,
  startX: number,
  startY: number,
  size: number,
  minY: number,
  maxY: number,
  shield: ReadonlySet<number>,
  canReplace: (tile: TileType, tx: number) => boolean,
): number[] {
  const positions = new Set<number>();
  let x = startX;
  let y = startY;
  const attempts = size * 14;
  for (let i = 0; i < attempts && positions.size < size; i += 1) {
    if (x > 0 && x < world.width - 1 && y >= minY && y < maxY) {
      const index = y * world.width + x;
      const tile = world.tiles[index] as TileType;
      if (
        !isProtectedCell(world, x, y) &&
        !shield.has(index) &&
        canReplace(tile, x)
      ) {
        positions.add(index);
      }
    }
    x = clampInt(x + Math.floor(rng() * 3) - 1, 1, world.width - 2);
    y = clampInt(y + Math.floor(rng() * 3) - 1, minY, Math.max(minY, maxY - 1));
  }
  return [...positions];
}

function shuffleInPlace<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = items[i];
    items[i] = items[j];
    items[j] = swap;
  }
}

function pointInCabins(
  world: WorldData,
  tx: number,
  ty: number,
  margin: number,
): boolean {
  const cabins = world.caveCabins;
  if (!cabins) {
    return false;
  }
  return cabins.some(
    (cabin) =>
      tx >= cabin.minTx - margin &&
      tx <= cabin.maxTx + margin &&
      ty >= cabin.minTy - margin &&
      ty <= cabin.maxTy + margin,
  );
}

/* ------------------------------------------------------------------ */
/* 1. Natural surface cave entrances and winding mine tunnels          */
/* ------------------------------------------------------------------ */

function isInProtectedRange(
  tx: number,
  ranges: ReadonlyArray<readonly [number, number]>,
): boolean {
  return ranges.some(([min, max]) => tx >= min && tx <= max);
}

function isValidEntrance(
  world: WorldData,
  tx: number,
  protectedRanges: ReadonlyArray<readonly [number, number]>,
  shield: ReadonlySet<number>,
): boolean {
  if (tx < 12 || tx >= world.width - 12 || isInProtectedRange(tx, protectedRanges)) {
    return false;
  }
  // The carved mouth spans anchor +/- 3, so reserve a full +/- 4 cradle and
  // reject any anchor whose complete mouth would touch a protected range.
  for (let dx = -4; dx <= 4; dx += 1) {
    if (isInProtectedRange(tx + dx, protectedRanges)) {
      return false;
    }
  }
  const surface = surfaceAt(world, tx);
  if (surface < 12 || surface > world.height - 80) {
    return false;
  }

  // Keep a calm, level 7-wide mouth with solid natural ground and no chest.
  for (let dx = -3; dx <= 3; dx += 1) {
    const sx = tx + dx;
    if (isInProtectedRange(sx, protectedRanges)) {
      return false;
    }
    const sxSurface = surfaceAt(world, sx);
    if (Math.abs(sxSurface - surface) > 6) {
      return false;
    }
    if (!isSolidGround(tileAt(world, sx, sxSurface))) {
      return false;
    }
    for (let y = 0; y <= sxSurface + 1; y += 1) {
      if (shield.has(y * world.width + sx)) {
        return false;
      }
    }
  }

  // At least twelve tiles of clearance from pools and dungeon masonry.
  for (let dx = -12; dx <= 12; dx += 1) {
    const px = tx + dx;
    if (px < 0 || px >= world.width) {
      continue;
    }
    const pxSurface = surfaceAt(world, px);
    for (let y = pxSurface - 2; y <= pxSurface + 10; y += 1) {
      const tile = tileAt(world, px, y);
      if (tile === TileType.WaterTile || tile === TileType.DungeonBrick) {
        return false;
      }
      if (isProtectedCell(world, px, y)) {
        return false;
      }
      if (shield.has(y * world.width + px)) {
        return false;
      }
    }
  }
  return true;
}

function findEntranceAnchor(
  world: WorldData,
  rng: Rng,
  band: readonly [number, number],
  protectedRanges: ReadonlyArray<readonly [number, number]>,
  shield: ReadonlySet<number>,
): number | null {
  const lo = Math.max(12, Math.min(band[0], band[1]));
  const hi = Math.min(world.width - 13, Math.max(band[0], band[1]));
  if (hi <= lo) {
    return null;
  }
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const tx = lo + Math.floor(rng() * (hi - lo + 1));
    if (isValidEntrance(world, tx, protectedRanges, shield)) {
      return tx;
    }
  }
  for (let tx = lo; tx <= hi; tx += 1) {
    if (isValidEntrance(world, tx, protectedRanges, shield)) {
      return tx;
    }
  }
  return null;
}

function carveEntrance(
  world: WorldData,
  rng: Rng,
  anchorX: number,
  dungeonCenterX: number,
  shield: ReadonlySet<number>,
): void {
  const surface = surfaceAt(world, anchorX);
  const carve = (tx: number, ty: number): void => {
    assignTile(world, tx, ty, TileType.Air, shield);
  };

  // Trees over the 7-tile mouth are removed so no canopy floats over the hole.
  for (let dx = -3; dx <= 3; dx += 1) {
    const sx = anchorX + dx;
    if (sx < 0 || sx >= world.width) {
      continue;
    }
    for (let y = 0; y <= surface + 3; y += 1) {
      const tile = tileAt(world, sx, y);
      if (tile === TileType.TreeTrunk || tile === TileType.TreeLeaves) {
        assignTile(world, sx, y, TileType.Air, shield);
      }
    }
  }

  const depth = 46 + Math.floor(rng() * 23);
  const bottomY = Math.min(world.height - 6, surface + depth);
  const tunnelWidth = 4 + Math.floor(rng() * 2);
  const halfLeft = Math.floor((tunnelWidth - 1) / 2);
  const halfRight = tunnelWidth - 1 - halfLeft;
  let center = anchorX;
  let drift = 0;

  for (let y = surface - 1; y <= bottomY; y += 1) {
    const progress = y - (surface - 1);
    if (progress > 0 && progress % 4 === 0) {
      drift = Math.floor(rng() * 5) - 2;
      center = clampInt(center + drift, 8, world.width - 9);
      // Never let a winding shaft bore into the dungeon band.
      const dungeonLimit = dungeonCenterX + 42;
      if (center < dungeonLimit) {
        center = Math.min(world.width - 9, dungeonLimit);
      }
    }
    for (let dx = -halfLeft; dx <= halfRight; dx += 1) {
      carve(center + dx, y);
    }
  }

  // Natural horizontal gallery opening at the bottom of the shaft.
  const galleryHalf = 6 + Math.floor(rng() * 5);
  const galleryCenter = clampInt(
    Math.max(center, dungeonCenterX + 42 + galleryHalf),
    galleryHalf + 5,
    world.width - galleryHalf - 6,
  );
  const galleryTop = Math.max(surface + 30, bottomY - 2);
  for (let row = 0; row < 4; row += 1) {
    const y = galleryTop + row;
    const taper = row === 0 || row === 3 ? 2 : 0;
    const span = Math.max(2, galleryHalf - taper);
    for (let dx = -span; dx <= span; dx += 1) {
      carve(galleryCenter + dx, y);
    }
  }
}

function generateCaveEntrances(
  world: WorldData,
  rng: Rng,
  options: UndergroundGenOptions,
  shield: ReadonlySet<number>,
): void {
  const snowStart = world.snowStartX ?? Math.floor(world.width * 0.17);
  const snowEnd = world.snowEndX ?? Math.floor(world.width * 0.29);
  const desertStart = world.desertStartX ?? Math.floor(world.width * 0.42);
  const spawnCenter = options.spawnCenterX;

  // Every natural mouth lives in an open forest band. Two sit left of spawn
  // (between the dungeon and snow, then between snow and the plateau) and two
  // sit right of spawn in the forest strip before the desert.
  const forestBands: ReadonlyArray<readonly [number, number]> = [
    [options.dungeonCenterX + 52, snowStart - 10],
    [snowEnd + 10, spawnCenter - 30],
  ];
  const anchors: number[] = [];
  for (const band of forestBands) {
    const anchor = findEntranceAnchor(
      world,
      rng,
      band,
      options.protectedRanges,
      shield,
    );
    if (anchor !== null) {
      anchors.push(anchor);
    }
  }

  // The right-hand forest strip holds both remaining mouths. Each accepted
  // anchor is excluded from the next search so the two shafts never share a
  // mouth, while the protected ranges keep them clear of the fishing pools.
  const rightBand: readonly [number, number] = [
    spawnCenter + 30,
    desertStart - 12,
  ];
  const rightAnchors: number[] = [];
  const findRightAnchor = (
    exclusion: number,
  ): number | null => {
    const ranges: Array<readonly [number, number]> = [
      ...options.protectedRanges,
      ...rightAnchors.map(
        (anchor) => [anchor - exclusion, anchor + exclusion] as const,
      ),
    ];
    return findEntranceAnchor(world, rng, rightBand, ranges, shield);
  };
  for (let index = 0; index < 2; index += 1) {
    const anchor =
      index === 0
        ? findRightAnchor(0)
        : (findRightAnchor(8) ?? findRightAnchor(4));
    if (anchor === null) {
      continue;
    }
    rightAnchors.push(anchor);
    anchors.push(anchor);
  }

  for (const anchor of anchors) {
    carveEntrance(
      world,
      rng,
      anchor,
      options.dungeonCenterX,
      shield,
    );
  }
}

/* ------------------------------------------------------------------ */
/* 2. Glowing mushroom biomes                                          */
/* ------------------------------------------------------------------ */

function generateMushroomZones(
  world: WorldData,
  rng: Rng,
  dungeonCenterX: number,
  underworldStartY: number,
  shield: ReadonlySet<number>,
): void {
  const zones: MushroomBiomeZone[] = [];
  world.mushroomZones = zones;
  const slots = [0.22, 0.5, 0.78];
  const placedCenters: number[] = [];

  for (const slot of slots) {
    let zone: MushroomBiomeZone | null = null;
    for (let attempt = 0; attempt < 140 && zone === null; attempt += 1) {
      const cx = clampInt(
        Math.floor(world.width * slot) + Math.floor(rng() * 161) - 80,
        34,
        world.width - 35,
      );
      if (Math.abs(cx - dungeonCenterX) < 64) {
        continue;
      }
      if (placedCenters.some((other) => Math.abs(other - cx) < 120)) {
        continue;
      }
      const surface = surfaceAt(world, cx);
      const halfW = 18 + Math.floor(rng() * 7);
      const halfH = 7 + Math.floor(rng() * 3);
      const minCy = surface + 56 + halfH;
      const maxCy = underworldStartY - 22 - halfH;
      if (minCy >= maxCy) {
        continue;
      }
      const cy = minCy + Math.floor(rng() * (maxCy - minCy + 1));
      const minX = cx - halfW;
      const maxX = cx + halfW;
      const minY = cy - halfH;
      const maxY = cy + halfH;
      if (boxHasBlocked(world, minX, minY, maxX, maxY, shield)) {
        continue;
      }
      zone = { minTx: minX, maxTx: maxX, minTy: minY, maxTy: maxY };
      placedCenters.push(cx);

      // Vaulted ellipse: wide, gently domed cavern.
      for (let y = minY; y <= maxY; y += 1) {
        const ny = (y - cy) / halfH;
        const span = Math.floor(halfW * Math.sqrt(Math.max(0, 1 - ny * ny)));
        for (let x = cx - span; x <= cx + span; x += 1) {
          assignTile(world, x, y, TileType.Air, shield);
        }
      }

      // Mud floor, two to three tiles thick.
      for (let x = minX; x <= maxX; x += 1) {
        const nx = (x - cx) / halfW;
        const span = Math.floor(halfW * Math.sqrt(Math.max(0, 1 - nx * nx)));
        const floorY = cy + span;
        const thickness = 2 + Math.floor(rng() * 2);
        for (let k = 0; k < thickness; k += 1) {
          const y = floorY + k;
          if (isMudHost(tileAt(world, x, y))) {
            assignTile(world, x, y, TileType.MudBlock, shield);
          }
        }
      }

      // Two terraced ledges growing inward from the cavern walls.
      for (let sideIndex = 0; sideIndex < 2; sideIndex += 1) {
        const side = sideIndex === 0 ? -1 : 1;
        const ledgeY =
          sideIndex === 0
            ? cy - Math.round(halfH * 0.35)
            : cy + Math.round(halfH * 0.2);
        const ny = (ledgeY - cy) / halfH;
        const span = Math.floor(
          halfW * Math.sqrt(Math.max(0, 1 - ny * ny)),
        );
        const edgeX = cx + side * span;
        const length = 4 + Math.floor(rng() * 5);
        const thickness = 2 + Math.floor(rng() * 2);
        for (let j = 0; j < length; j += 1) {
          const x = edgeX - side * j;
          for (let k = 0; k < thickness; k += 1) {
            const y = ledgeY + k;
            if (isMudHost(tileAt(world, x, y))) {
              assignTile(world, x, y, TileType.MudBlock, shield);
            }
          }
        }
      }

      // Cap exposed mud with glowing grass, then sprout mushrooms.
      for (let y = minY; y <= maxY + 3; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (
            tileAt(world, x, y) === TileType.MudBlock &&
            tileAt(world, x, y - 1) === TileType.Air
          ) {
            assignTile(
              world,
              x,
              y,
              TileType.GlowingMushroomGrass,
              shield,
            );
          }
        }
      }
      for (let y = minY; y <= maxY + 3; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (
            tileAt(world, x, y) === TileType.GlowingMushroomGrass &&
            tileAt(world, x, y - 1) === TileType.Air &&
            rng() < 0.48
          ) {
            assignTile(world, x, y - 1, TileType.GlowingMushroom, shield);
          }
        }
      }

      if (zone !== null) {
        zones.push(zone);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 3. Abandoned mine cabins                                            */
/* ------------------------------------------------------------------ */

function overlapsMushroomZone(
  world: WorldData,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  margin: number,
): boolean {
  const zones = world.mushroomZones;
  if (!zones) {
    return false;
  }
  return zones.some(
    (zone) =>
      minX - margin <= zone.maxTx &&
      maxX + margin >= zone.minTx &&
      minY - margin <= zone.maxTy &&
      maxY + margin >= zone.minTy,
  );
}

function generateCabins(
  world: WorldData,
  rng: Rng,
  dungeonCenterX: number,
  underworldStartY: number,
  shield: ReadonlySet<number>,
): void {
  const cabins: CaveCabinBounds[] = [];
  world.caveCabins = cabins;
  let attempts = 0;

  while (cabins.length < 7 && attempts < 3000) {
    attempts += 1;
    const width = 11 + Math.floor(rng() * 4);
    const height = 6;
    const cx = 20 + Math.floor(rng() * (world.width - 40));
    if (Math.abs(cx - dungeonCenterX) < 56) {
      continue;
    }
    const surface = surfaceAt(world, cx);
    const minTop = surface + 24;
    const maxTop = underworldStartY - 26 - (height - 1);
    if (minTop > maxTop) {
      continue;
    }
    const top = minTop + Math.floor(rng() * (maxTop - minTop + 1));
    const bottom = top + height - 1;
    const left = cx - Math.floor(width / 2);
    const right = left + width - 1;
    if (left < 8 || right >= world.width - 8) {
      continue;
    }
    if (boxHasBlocked(world, left - 1, top - 1, right + 1, bottom + 1, shield)) {
      continue;
    }
    if (overlapsMushroomZone(world, left, top, right, bottom, 4)) {
      continue;
    }
    if (
      cabins.some(
        (cabin) =>
          left - 4 <= cabin.maxTx &&
          right + 4 >= cabin.minTx &&
          top - 4 <= cabin.maxTy &&
          bottom + 4 >= cabin.minTy,
      )
    ) {
      continue;
    }

    // Clear the interior and lay the wooden shell.
    for (let y = top + 1; y <= bottom - 1; y += 1) {
      for (let x = left + 1; x <= right - 1; x += 1) {
        assignTile(world, x, y, TileType.Air, shield);
        assignWall(world, x, y, WallType.WoodWall);
      }
    }

    const entranceX = left + 2 + Math.floor(rng() * (width - 4));
    const gapCount = 1 + (rng() < 0.5 ? 1 : 0);
    const extraGapX = left + 2 + Math.floor(rng() * (width - 4));
    for (let x = left; x <= right; x += 1) {
      const weathered =
        x === entranceX || (gapCount > 1 && x === extraGapX);
      assignTile(world, x, top, weathered ? TileType.Air : TileType.Wood, shield);
      assignTile(world, x, bottom, TileType.Wood, shield);
    }
    for (let y = top; y <= bottom; y += 1) {
      assignTile(world, left, y, TileType.Wood, shield);
      assignTile(world, right, y, TileType.Wood, shield);
    }

    // One platform ladder/drop under the roof gap.
    for (let y = top + 1; y <= bottom - 1; y += 1) {
      assignTile(world, entranceX, y, TileType.Platform, shield);
    }

    let workbenchX = left + Math.floor(width / 2);
    if (workbenchX === entranceX) {
      workbenchX = entranceX + 1 <= right - 1 ? entranceX + 1 : entranceX - 1;
    }
    assignTile(world, workbenchX, bottom - 1, TileType.Workbench, shield);

    // Two warm sconces, one per interior wall.
    assignTile(world, left + 1, top + 2, TileType.Torch, shield);
    assignTile(world, right - 1, top + 2, TileType.Torch, shield);

    // Two to three clay urns on the cabin floor.
    const floorXs: number[] = [];
    for (let x = left + 1; x <= right - 1; x += 1) {
      if (x !== entranceX && x !== workbenchX) {
        floorXs.push(x);
      }
    }
    shuffleInPlace(floorXs, rng);
    const potCount = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < potCount && i < floorXs.length; i += 1) {
      assignTile(world, floorXs[i], bottom - 1, TileType.CavePot, shield);
    }

    // Silky cobweb tufts tucked into the upper corners.
    const webCells: ReadonlyArray<readonly [number, number]> = [
      [left + 1, top + 1],
      [right - 1, top + 1],
      [left + 1, top + 3],
      [right - 1, top + 3],
    ];
    for (let i = 0; i < webCells.length; i += 1) {
      const [wx, wy] = webCells[i];
      if (tileAt(world, wx, wy) === TileType.Air && (i < 2 || rng() < 0.75)) {
        assignTile(world, wx, wy, TileType.Cobweb, shield);
      }
    }

    cabins.push({
      minTx: left,
      maxTx: right,
      minTy: top,
      maxTy: bottom,
    });
  }
}

/* ------------------------------------------------------------------ */
/* 4. Deep gold veins and gem crystal clusters                         */
/* ------------------------------------------------------------------ */

function generateGoldAndGems(
  world: WorldData,
  rng: Rng,
  underworldStartY: number,
  dungeonCenterX: number,
  shield: ReadonlySet<number>,
): void {
  let goldVeins = 0;
  let goldAttempts = 0;
  while (goldVeins < GOLD_VEIN_TARGET && goldAttempts < GOLD_VEIN_TARGET * 45) {
    goldAttempts += 1;
    const x = 8 + Math.floor(rng() * (world.width - 16));
    if (Math.abs(x - dungeonCenterX) <= 34) {
      continue;
    }
    const minY = surfaceAt(world, x) + 22;
    const maxY = underworldStartY - 8;
    if (maxY <= minY) {
      continue;
    }
    const y = minY + Math.floor(rng() * (maxY - minY));
    const positions = collectVein(
      world,
      rng,
      x,
      y,
      4 + Math.floor(rng() * 4),
      minY,
      maxY,
      shield,
      (tile, tx) =>
        isGoldHost(tile) && Math.abs(tx - dungeonCenterX) > 34,
    );
    if (positions.length < 4) {
      continue;
    }
    for (const index of positions) {
      world.tiles[index] = TileType.GoldOre;
    }
    goldVeins += 1;
  }

  let gemVeins = 0;
  let gemAttempts = 0;
  while (gemVeins < GEM_VEIN_TARGET && gemAttempts < GEM_VEIN_TARGET * 70) {
    gemAttempts += 1;
    const x = 8 + Math.floor(rng() * (world.width - 16));
    if (Math.abs(x - dungeonCenterX) <= 34) {
      continue;
    }
    const minY = surfaceAt(world, x) + 26;
    const maxY = underworldStartY - 10;
    if (maxY <= minY) {
      continue;
    }
    const y = minY + Math.floor(rng() * (maxY - minY));

    // Prefer a wall stone that is visibly exposed to a cave or corridor.
    let hostX = -1;
    let hostY = -1;
    for (let probe = 0; probe < 24 && hostX < 0; probe += 1) {
      const px = clampInt(x + Math.floor(rng() * 17) - 8, 4, world.width - 5);
      const py = clampInt(
        y + Math.floor(rng() * 17) - 8,
        minY,
        Math.max(minY, maxY - 1),
      );
      const index = py * world.width + px;
      const tile = world.tiles[index] as TileType;
      if (
        isGoldHost(tile) &&
        !isProtectedCell(world, px, py) &&
        !shield.has(index) &&
        hasAdjacentAir(world, px, py)
      ) {
        hostX = px;
        hostY = py;
      }
    }
    if (hostX < 0) {
      continue;
    }
    const positions = collectVein(
      world,
      rng,
      hostX,
      hostY,
      2 + Math.floor(rng() * 4),
      minY,
      maxY,
      shield,
      (tile, tx) =>
        isGoldHost(tile) && Math.abs(tx - dungeonCenterX) > 34,
    );
    if (positions.length < 2) {
      continue;
    }
    for (const index of positions) {
      world.tiles[index] = TileType.GemOre;
    }
    gemVeins += 1;
  }
}

/* ------------------------------------------------------------------ */
/* 5. Smashable cave pots and ceiling cobwebs                           */
/* ------------------------------------------------------------------ */

function generatePotsAndCobwebs(
  world: WorldData,
  rng: Rng,
  underworldStartY: number,
  dungeonCenterX: number,
  shield: ReadonlySet<number>,
): void {
  const floorCandidates: Point[] = [];
  const webCandidates: Point[] = [];

  for (let x = 4; x < world.width - 4; x += 1) {
    if (Math.abs(x - dungeonCenterX) <= 34) {
      continue;
    }
    const minY = surfaceAt(world, x) + 10;
    const maxY = underworldStartY - 6;
    for (let y = minY; y < maxY; y += 1) {
      if (tileAt(world, x, y) !== TileType.Air) {
        continue;
      }
      if (
        isProtectedCell(world, x, y) ||
        shield.has(y * world.width + x) ||
        pointInCabins(world, x, y, 1)
      ) {
        continue;
      }

      const below = tileAt(world, x, y + 1);
      if (isSolidGround(below)) {
        floorCandidates.push({ x, y });
      }

      const ceiling = tileAt(world, x, y - 1);
      const left = tileAt(world, x - 1, y);
      const right = tileAt(world, x + 1, y);
      if (
        TILE_DEFS[ceiling].solid &&
        (TILE_DEFS[left].solid || TILE_DEFS[right].solid)
      ) {
        webCandidates.push({ x, y });
      }
    }
  }

  shuffleInPlace(floorCandidates, rng);
  const targetPots =
    POT_CLUSTER_TARGET + Math.floor(rng() * 41); // 70..110
  const pots: Point[] = [];
  const potIndices = new Set<number>();

  const placePots = (gapX: number, gapY: number): void => {
    for (const candidate of floorCandidates) {
      if (pots.length >= targetPots) {
        return;
      }
      const index = candidate.y * world.width + candidate.x;
      if (potIndices.has(index)) {
        continue;
      }
      if (tileAt(world, candidate.x, candidate.y) !== TileType.Air) {
        continue;
      }
      if (
        pots.some(
          (pot) =>
            Math.abs(pot.x - candidate.x) < gapX &&
            Math.abs(pot.y - candidate.y) < gapY,
        )
      ) {
        continue;
      }
      if (assignTile(world, candidate.x, candidate.y, TileType.CavePot, shield)) {
        potIndices.add(index);
        pots.push(candidate);
      }
    }
  };

  placePots(7, 5);
  if (pots.length < targetPots) {
    placePots(4, 3);
  }
  if (pots.length < targetPots) {
    placePots(1, 1);
  }

  shuffleInPlace(webCandidates, rng);
  let webClusters = 0;
  const webTarget = 62;
  for (const candidate of webCandidates) {
    if (webClusters >= webTarget) {
      break;
    }
    if (tileAt(world, candidate.x, candidate.y) !== TileType.Air) {
      continue;
    }
    const size = 2 + Math.floor(rng() * 3);
    const offsets: Array<readonly [number, number]> = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ];
    shuffleInPlace(offsets, rng);
    let placed = 0;
    for (const [dx, dy] of offsets) {
      if (placed >= size) {
        break;
      }
      const wx = candidate.x + dx;
      const wy = candidate.y + dy;
      if (tileAt(world, wx, wy) !== TileType.Air) {
        continue;
      }
      if (assignTile(world, wx, wy, TileType.Cobweb, shield)) {
        placed += 1;
      }
    }
    if (placed > 0) {
      webClusters += 1;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function isPointInMushroomBiome(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  const zones = world.mushroomZones;
  if (!zones) {
    return false;
  }
  return zones.some(
    (zone) =>
      tx >= zone.minTx &&
      tx <= zone.maxTx &&
      ty >= zone.minTy &&
      ty <= zone.maxTy,
  );
}

export function getDepthLayerLabel(
  world: WorldData,
  tx: number,
  ty: number,
): string {
  if (isPointInMushroomBiome(world, tx, ty)) {
    return '发光蘑菇群落';
  }
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  if (ty >= underworldStartY - 4) {
    return '地狱';
  }
  const surface = surfaceAt(world, tx);
  if (ty > surface + 44) {
    return '深层洞穴';
  }
  if (ty > surface + 8) {
    return '地下矿洞';
  }
  return '';
}

export function generateUndergroundFeatures(
  world: WorldData,
  seed: number,
  options: UndergroundGenOptions,
): void {
  const rng = mulberry32((seed ^ 0x51a7c0de) >>> 0);
  const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;
  const shield = buildChestShield(world);

  generateCaveEntrances(world, rng, options, shield);
  generateMushroomZones(
    world,
    rng,
    options.dungeonCenterX,
    underworldStartY,
    shield,
  );
  generateCabins(
    world,
    rng,
    options.dungeonCenterX,
    underworldStartY,
    shield,
  );
  generateGoldAndGems(
    world,
    rng,
    underworldStartY,
    options.dungeonCenterX,
    shield,
  );
  generatePotsAndCobwebs(
    world,
    rng,
    underworldStartY,
    options.dungeonCenterX,
    shield,
  );
}
