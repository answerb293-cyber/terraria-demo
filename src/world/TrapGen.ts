import { TILE_DEFS, UNDERWORLD_START_Y } from '../constants';
import {
  TileType,
  type TrapKind,
  type TrapLinkData,
  type WorldData,
} from '../types';
import { EAST_OCEAN_START_X, WEST_OCEAN_END_X } from './OceanGen';

/** Independent deterministic PRNG so no other world pass consumes its stream. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TRAP_COUNT_MIN = 36;
const TRAP_COUNT_MAX = 52;
const PLATE_MIN_SPACING = 18;
const SPAWN_SAFE_RADIUS = 32;
const DUNGEON_SAFE_RADIUS = 34;
const CHEST_SAFE_RADIUS = 8;

const NATURAL_FLOOR_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Stone,
  TileType.Dirt,
  TileType.MudBlock,
  TileType.SandstoneBlock,
  TileType.IceBlock,
]);

const PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DungeonBrick,
  TileType.ObsidianBrick,
  TileType.LavaTile,
  TileType.WaterTile,
  // Never overwrite an already authored trap with another trap's hardware.
  TileType.PressurePlate,
  TileType.DartTrap,
  TileType.BoulderBlock,
  TileType.Explosives,
]);

interface PlateCandidate {
  tx: number;
  ty: number;
}

interface ChestAnchor {
  tx: number;
  ty: number;
}

interface TrapPlacementContext {
  spawnTx: number;
  dungeonTx: number;
  chests: readonly ChestAnchor[];
  westOceanEnd: number;
  eastOceanStart: number;
  underworldStart: number;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return ty < 0 ? TileType.Air : TileType.Stone;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function setTileAt(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function wouldPlaceSolidAboveWater(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  return tileAt(world, tx, ty + 1) === TileType.WaterTile;
}

function collectChestAnchors(world: WorldData): ChestAnchor[] {
  const anchors: ChestAnchor[] = [];
  for (const chest of world.chests ?? []) {
    anchors.push({ tx: chest.tx, ty: chest.ty });
  }
  for (const chest of world.storageChests ?? []) {
    anchors.push({ tx: chest.tx, ty: chest.ty });
  }
  return anchors;
}

function isNearChest(
  anchors: readonly ChestAnchor[],
  tx: number,
  ty: number,
): boolean {
  for (const anchor of anchors) {
    if (
      Math.abs(anchor.tx - tx) <= CHEST_SAFE_RADIUS &&
      Math.abs(anchor.ty - ty) <= CHEST_SAFE_RADIUS
    ) {
      return true;
    }
  }
  return false;
}

function isTargetInAllowedZone(
  world: WorldData,
  context: TrapPlacementContext,
  tx: number,
  ty: number,
): boolean {
  if (tx <= context.westOceanEnd + 10 || tx >= context.eastOceanStart - 10) {
    return false;
  }
  if (Math.abs(tx - context.spawnTx) <= SPAWN_SAFE_RADIUS) {
    return false;
  }
  if (Math.abs(tx - context.dungeonTx) <= DUNGEON_SAFE_RADIUS) {
    return false;
  }
  if (isNearChest(context.chests, tx, ty)) {
    return false;
  }
  const surfaceY = world.surfaceHeights[tx] ?? Math.floor(world.height * 0.2);
  return ty >= surfaceY + 26 && ty <= context.underworldStart - 14;
}

function collectPlateCandidates(
  world: WorldData,
  spawnTx: number,
  dungeonTx: number,
  chests: readonly ChestAnchor[],
): PlateCandidate[] {
  const westOceanEnd = world.westOceanEndX ?? WEST_OCEAN_END_X;
  const eastOceanStart = world.eastOceanStartX ?? EAST_OCEAN_START_X;
  const underworldStart = world.underworldStartY ?? UNDERWORLD_START_Y;
  const candidates: PlateCandidate[] = [];

  for (let tx = 0; tx < world.width; tx += 1) {
    if (tx <= westOceanEnd + 10 || tx >= eastOceanStart - 10) {
      continue;
    }
    if (Math.abs(tx - spawnTx) <= SPAWN_SAFE_RADIUS) {
      continue;
    }
    if (Math.abs(tx - dungeonTx) <= DUNGEON_SAFE_RADIUS) {
      continue;
    }

    const surfaceY = world.surfaceHeights[tx] ?? Math.floor(world.height * 0.2);
    const minTy = Math.max(1, surfaceY + 26);
    const maxTy = Math.min(world.height - 3, underworldStart - 14);

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      if (tileAt(world, tx, ty) !== TileType.Air) {
        continue;
      }
      // A natural cave floor with a three-tile-tall air pocket above it.
      if (!NATURAL_FLOOR_TILES.has(tileAt(world, tx, ty + 1))) {
        continue;
      }
      if (
        tileAt(world, tx, ty - 1) !== TileType.Air ||
        tileAt(world, tx, ty - 2) !== TileType.Air
      ) {
        continue;
      }
      if (isNearChest(chests, tx, ty)) {
        continue;
      }
      candidates.push({ tx, ty });
    }
  }

  return candidates;
}

function shuffleCandidates(
  candidates: PlateCandidate[],
  rng: () => number,
): void {
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    const tmp = candidates[index];
    candidates[index] = candidates[swapIndex];
    candidates[swapIndex] = tmp;
  }
}

function hasPlateSpacing(
  placed: readonly TrapLinkData[],
  tx: number,
  ty: number,
): boolean {
  for (const trap of placed) {
    if (
      Math.abs(trap.plateTx - tx) < PLATE_MIN_SPACING &&
      Math.abs(trap.plateTy - ty) < PLATE_MIN_SPACING
    ) {
      return false;
    }
  }
  return true;
}

function placePressurePlate(world: WorldData, tx: number, ty: number): void {
  setTileAt(world, tx, ty, TileType.PressurePlate);
}

function tryBuildBoulderTrap(
  world: WorldData,
  candidate: PlateCandidate,
  context: TrapPlacementContext,
): TrapLinkData | null {
  const { tx, ty } = candidate;
  // Search the rocky roof directly above the plate, nearest shelf first.
  for (let offset = 5; offset <= 8; offset += 1) {
    const targetTy = ty - offset;
    if (targetTy <= 0) {
      continue;
    }
    if (!isTargetInAllowedZone(world, context, tx, targetTy)) {
      continue;
    }
    const targetTile = tileAt(world, tx, targetTy);
    if (
      !TILE_DEFS[targetTile].solid ||
      PROTECTED_TILES.has(targetTile) ||
      wouldPlaceSolidAboveWater(world, tx, targetTy)
    ) {
      continue;
    }
    // Keep one open tile beneath the suspended boulder so it can drop free.
    if (tileAt(world, tx, targetTy + 1) !== TileType.Air) {
      continue;
    }

    setTileAt(world, tx, targetTy, TileType.BoulderBlock);
    placePressurePlate(world, tx, ty);
    return {
      plateTx: tx,
      plateTy: ty,
      targetTx: tx,
      targetTy,
      kind: 'boulder',
      facing: 1,
      cooldown: 0,
      triggered: false,
    };
  }
  return null;
}

function tryBuildDartTrap(
  world: WorldData,
  candidate: PlateCandidate,
  rng: () => number,
  context: TrapPlacementContext,
): TrapLinkData | null {
  const { tx, ty } = candidate;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const dir: 1 | -1 = rng() < 0.5 ? -1 : 1;
    const distance = 4 + Math.floor(rng() * 8);
    const rowOffset = rng() < 0.5 ? 0 : 1;
    const targetTx = tx + dir * distance;
    const targetTy = ty - rowOffset;
    if (
      targetTx <= 0 ||
      targetTx >= world.width - 1 ||
      targetTy <= 0
    ) {
      continue;
    }
    if (!isTargetInAllowedZone(world, context, targetTx, targetTy)) {
      continue;
    }

    const targetTile = tileAt(world, targetTx, targetTy);
    if (
      !TILE_DEFS[targetTile].solid ||
      PROTECTED_TILES.has(targetTile) ||
      wouldPlaceSolidAboveWater(world, targetTx, targetTy)
    ) {
      continue;
    }

    // The dart corridor must be completely open between the wall and the plate.
    let corridorClear = true;
    for (let step = 1; step < distance; step += 1) {
      if (tileAt(world, tx + dir * step, targetTy) !== TileType.Air) {
        corridorClear = false;
        break;
      }
    }
    if (!corridorClear) {
      continue;
    }
    if (rowOffset === 1 && tileAt(world, tx, ty - 1) !== TileType.Air) {
      continue;
    }

    setTileAt(world, targetTx, targetTy, TileType.DartTrap);
    placePressurePlate(world, tx, ty);
    return {
      plateTx: tx,
      plateTy: ty,
      targetTx,
      targetTy,
      kind: 'dart',
      facing: dir === 1 ? -1 : 1,
      cooldown: 0,
      triggered: false,
    };
  }
  return null;
}

function tryBuildExplosivesTrap(
  world: WorldData,
  candidate: PlateCandidate,
  rng: () => number,
  context: TrapPlacementContext,
): TrapLinkData | null {
  const { tx, ty } = candidate;
  const dir: 1 | -1 = rng() < 0.5 ? -1 : 1;
  const options: Array<{ tx: number; ty: number; buried: boolean }> = [
    { tx: tx + dir, ty, buried: false },
    { tx: tx - dir, ty, buried: false },
    { tx: tx + dir, ty: ty + 1, buried: true },
    { tx: tx - dir, ty: ty + 1, buried: true },
    { tx, ty: ty + 1, buried: true },
    { tx, ty: ty - 1, buried: false },
  ];

  for (const option of options) {
    if (
      option.tx <= 0 ||
      option.tx >= world.width - 1 ||
      option.ty <= 0 ||
      option.ty >= world.height - 1
    ) {
      continue;
    }
    if (!isTargetInAllowedZone(world, context, option.tx, option.ty)) {
      continue;
    }
    const existing = tileAt(world, option.tx, option.ty);
    if (option.buried) {
      // A shallowly buried barrel replaces one natural floor block.
      if (!NATURAL_FLOOR_TILES.has(existing)) {
        continue;
      }
    } else if (existing !== TileType.Air) {
      continue;
    }
    if (
      existing === TileType.WaterTile ||
      wouldPlaceSolidAboveWater(world, option.tx, option.ty)
    ) {
      continue;
    }

    setTileAt(world, option.tx, option.ty, TileType.Explosives);
    placePressurePlate(world, tx, ty);
    return {
      plateTx: tx,
      plateTy: ty,
      targetTx: option.tx,
      targetTy: option.ty,
      kind: 'explosives',
      facing: 1,
      cooldown: 0,
      triggered: false,
    };
  }
  return null;
}

function buildTrap(
  world: WorldData,
  candidate: PlateCandidate,
  kind: TrapKind,
  rng: () => number,
  context: TrapPlacementContext,
): TrapLinkData | null {
  if (kind === 'boulder') {
    return tryBuildBoulderTrap(world, candidate, context);
  }
  if (kind === 'dart') {
    return tryBuildDartTrap(world, candidate, rng, context);
  }
  return tryBuildExplosivesTrap(world, candidate, rng, context);
}

/**
 * Generates paired underground pressure-plate traps without touching the
 * surface, oceans, dungeons, caves of interest or any existing chest.
 */
export function generateUndergroundTraps(
  world: WorldData,
  seed: number,
): TrapLinkData[] {
  const rng = mulberry32(((seed >>> 0) ^ 0x7a951337) >>> 0);
  const spawnTx = Math.floor(world.width * 0.35);
  const dungeonTx =
    world.dungeonEntranceX ?? Math.floor(world.width * 0.12);
  const chests = collectChestAnchors(world);
  const context: TrapPlacementContext = {
    spawnTx,
    dungeonTx,
    chests,
    westOceanEnd: world.westOceanEndX ?? WEST_OCEAN_END_X,
    eastOceanStart: world.eastOceanStartX ?? EAST_OCEAN_START_X,
    underworldStart: world.underworldStartY ?? UNDERWORLD_START_Y,
  };
  const candidates = collectPlateCandidates(world, spawnTx, dungeonTx, chests);
  shuffleCandidates(candidates, rng);

  const trapCount =
    TRAP_COUNT_MIN +
    Math.floor(rng() * (TRAP_COUNT_MAX - TRAP_COUNT_MIN + 1));

  const plan: TrapKind[] = [];
  for (let index = 0; index < trapCount; index += 1) {
    const roll = rng();
    plan.push(roll < 0.4 ? 'boulder' : roll < 0.8 ? 'dart' : 'explosives');
  }

  const traps: TrapLinkData[] = [];
  let candidateCursor = 0;
  while (traps.length < trapCount && candidateCursor < candidates.length) {
    const preferred = plan[traps.length] ?? 'explosives';
    const fallbackOrder: TrapKind[] = [
      preferred,
      ...(['boulder', 'dart', 'explosives'] as TrapKind[]).filter(
        (kind) => kind !== preferred,
      ),
    ];

    let built: TrapLinkData | null = null;
    for (const kind of fallbackOrder) {
      // Give each preferred mechanism a decent stretch of cave floor before
      // falling back, keeping the 40/40/20 mix close to the plan.
      let attempts = 0;
      while (!built && attempts < 160 && candidateCursor < candidates.length) {
        const candidate = candidates[candidateCursor];
        candidateCursor += 1;
        if (!hasPlateSpacing(traps, candidate.tx, candidate.ty)) {
          continue;
        }
        attempts += 1;
        built = buildTrap(world, candidate, kind, rng, context);
      }
      if (built) {
        break;
      }
    }

    if (built) {
      traps.push(built);
    }
  }

  world.traps = traps;
  return traps;
}
