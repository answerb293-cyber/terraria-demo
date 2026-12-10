import { TILE_SIZE } from '../constants';
import type {
  GameState,
  NpcKind,
  PylonBiome,
  WorldData,
} from '../types';
import { PILLAR_META } from './LunarPillarsSystem';
import { PYLON_META } from './PylonSystem';

/* ------------------------------------------------------------------ */
/* Fog of war: compressed bitmap, one bit per 4x4 tile cell            */
/* ------------------------------------------------------------------ */

export const FOG_CELL_SIZE = 4;
export const DEFAULT_REVEAL_RADIUS_TILES = 28;

/**
 * Popcount lookup table. Counting explored cells is the only hot path that
 * touches every fog byte, so avoiding per-bit loops keeps it inexpensive.
 */
const POPCOUNT_TABLE = (() => {
  const table = new Uint8Array(256);
  for (let value = 0; value < 256; value += 1) {
    let bits = 0;
    let remaining = value;
    while (remaining !== 0) {
      remaining &= remaining - 1;
      bits += 1;
    }
    table[value] = bits;
  }
  return table;
})();

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function getFogDimensions(
  world: Pick<WorldData, 'width' | 'height'>,
): {
  fogWidth: number;
  fogHeight: number;
  totalCells: number;
  byteLength: number;
} {
  const fogWidth = Math.max(1, Math.ceil(world.width / FOG_CELL_SIZE));
  const fogHeight = Math.max(1, Math.ceil(world.height / FOG_CELL_SIZE));
  const totalCells = fogWidth * fogHeight;
  return {
    fogWidth,
    fogHeight,
    totalCells,
    byteLength: Math.ceil(totalCells / 8),
  };
}

/**
 * Guarantees that `world.exploredFog` matches the world dimensions. A stale or
 * missing bitmap is replaced with a fully-unexplored one.
 */
export function ensureExploredFog(world: WorldData): Uint8Array {
  const { byteLength } = getFogDimensions(world);
  const current = world.exploredFog;
  if (current && current.length === byteLength) {
    return current;
  }
  const fog = new Uint8Array(byteLength);
  world.exploredFog = fog;
  return fog;
}

export function isFogCellExplored(
  world: WorldData,
  cellX: number,
  cellY: number,
): boolean {
  const { fogWidth, fogHeight } = getFogDimensions(world);
  if (
    !Number.isInteger(cellX) ||
    !Number.isInteger(cellY) ||
    cellX < 0 ||
    cellY < 0 ||
    cellX >= fogWidth ||
    cellY >= fogHeight
  ) {
    return false;
  }
  const fog = ensureExploredFog(world);
  const cellIndex = cellY * fogWidth + cellX;
  const byteIndex = cellIndex >> 3;
  const mask = 1 << (cellIndex & 7);
  return (fog[byteIndex] & mask) !== 0;
}

export function isTileExplored(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (
    !Number.isFinite(tx) ||
    !Number.isFinite(ty) ||
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height
  ) {
    return false;
  }
  return isFogCellExplored(
    world,
    Math.floor(tx / FOG_CELL_SIZE),
    Math.floor(ty / FOG_CELL_SIZE),
  );
}

/** Lights the cell containing the tile. Returns true only for a new reveal. */
export function markTileExplored(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  if (
    !Number.isFinite(tx) ||
    !Number.isFinite(ty) ||
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height
  ) {
    return false;
  }
  const { fogWidth } = getFogDimensions(world);
  const fog = ensureExploredFog(world);
  const cellX = Math.floor(tx / FOG_CELL_SIZE);
  const cellY = Math.floor(ty / FOG_CELL_SIZE);
  const cellIndex = cellY * fogWidth + cellX;
  const byteIndex = cellIndex >> 3;
  const mask = 1 << (cellIndex & 7);
  if ((fog[byteIndex] & mask) !== 0) {
    return false;
  }
  fog[byteIndex] |= mask;
  return true;
}

/**
 * Reveals every fog cell overlapping the circle around `(centerTx, centerTy)`.
 * Only the cell rectangle covered by the radius is visited; each cell is
 * tested using the nearest point of its tile block, so the center cell is
 * always revealed even with a zero radius.
 */
export function revealFogAroundTile(
  world: WorldData,
  centerTx: number,
  centerTy: number,
  radiusTiles = DEFAULT_REVEAL_RADIUS_TILES,
): number {
  if (!Number.isFinite(centerTx) || !Number.isFinite(centerTy)) {
    return 0;
  }
  const { fogWidth, fogHeight } = getFogDimensions(world);
  const fog = ensureExploredFog(world);
  const radius =
    Number.isFinite(radiusTiles) && radiusTiles > 0 ? radiusTiles : 0;
  const radiusSquared = radius * radius;

  const minCellX = Math.max(
    0,
    Math.floor((centerTx - radius) / FOG_CELL_SIZE),
  );
  const maxCellX = Math.min(
    fogWidth - 1,
    Math.floor((centerTx + radius) / FOG_CELL_SIZE),
  );
  const minCellY = Math.max(
    0,
    Math.floor((centerTy - radius) / FOG_CELL_SIZE),
  );
  const maxCellY = Math.min(
    fogHeight - 1,
    Math.floor((centerTy + radius) / FOG_CELL_SIZE),
  );
  if (minCellX > maxCellX || minCellY > maxCellY) {
    return 0;
  }

  let revealed = 0;
  for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
    const cellTopTy = cellY * FOG_CELL_SIZE;
    const cellBottomTy = cellTopTy + FOG_CELL_SIZE - 1;
    const nearestTy = clamp(centerTy, cellTopTy, cellBottomTy);
    const dy = centerTy - nearestTy;
    const dySquared = dy * dy;
    const rowOffset = cellY * fogWidth;

    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      const cellLeftTx = cellX * FOG_CELL_SIZE;
      const cellRightTx = cellLeftTx + FOG_CELL_SIZE - 1;
      const nearestTx = clamp(centerTx, cellLeftTx, cellRightTx);
      const dx = centerTx - nearestTx;
      if (dx * dx + dySquared > radiusSquared) {
        continue;
      }

      const cellIndex = rowOffset + cellX;
      const byteIndex = cellIndex >> 3;
      const mask = 1 << (cellIndex & 7);
      if ((fog[byteIndex] & mask) === 0) {
        fog[byteIndex] |= mask;
        revealed += 1;
      }
    }
  }

  return revealed;
}

/** Marks every valid fog bit as explored, leaving trailing padding bits at 0. */
export function revealFogFullWorld(world: WorldData): void {
  const { totalCells, byteLength } = getFogDimensions(world);
  const fog = ensureExploredFog(world);
  fog.fill(0xff);
  const remainder = totalCells % 8;
  if (remainder !== 0) {
    fog[byteLength - 1] = (1 << remainder) - 1;
  }
}

/** Returns the explored percentage in the 0..100 range with one decimal. */
export function getExplorationPercent(world: WorldData): number {
  const { totalCells } = getFogDimensions(world);
  if (totalCells <= 0) {
    return 0;
  }
  const fog = ensureExploredFog(world);
  let exploredCells = 0;
  for (let index = 0; index < fog.length; index += 1) {
    exploredCells += POPCOUNT_TABLE[fog[index]];
  }
  exploredCells = Math.min(exploredCells, totalCells);
  const percent = (exploredCells / totalCells) * 100;
  return clamp(Math.round(percent * 10) / 10, 0, 100);
}

/* ------------------------------------------------------------------ */
/* Full-screen map markers                                             */
/* ------------------------------------------------------------------ */

export type WorldMapMarkerKind =
  | 'player'
  | 'npc'
  | 'boss'
  | 'pylon'
  | 'landmark';

export interface WorldMapMarker {
  id: string;
  kind: WorldMapMarkerKind;
  label: string;
  tx: number;
  ty: number;
  color: string;
  accent?: string;
  alwaysVisible?: boolean;
  pylonBiome?: PylonBiome;
}

/** Distinct town-NPC marker tones so the map stays readable at a glance. */
export const NPC_MARKER_COLORS: Record<NpcKind, string> = {
  guide: '#bef264',
  merchant: '#fbbf24',
  old_man: '#e2e8f0',
  nurse: '#f9a8d4',
  demolitionist: '#f87171',
  dryad: '#86efac',
  arms_dealer: '#fdba74',
  goblin_tinkerer: '#818cf8',
  wizard: '#c084fc',
  mechanic: '#fb923c',
  angler: '#34d399',
  witch_doctor: '#a855f7',
  steampunker: '#94a3b8',
  dye_trader: '#f472b6',
  clothier: '#fca5a5',
  tavernkeep: '#facc15',
};

function pixelToTile(pixel: number): number {
  return Number.isFinite(pixel) ? Math.floor(pixel / TILE_SIZE) : 0;
}

function entityCenterTile(
  x: number,
  y: number,
  width: number,
  height: number,
): { tx: number; ty: number } {
  return {
    tx: pixelToTile(x + width / 2),
    ty: pixelToTile(y + height / 2),
  };
}

function pushExploredLandmark(
  world: WorldData,
  markers: WorldMapMarker[],
  marker: WorldMapMarker,
): void {
  if (!isTileExplored(world, marker.tx, marker.ty)) {
    return;
  }
  markers.push(marker);
}

/**
 * Collects every live overlay marker for the world map: the player, town NPCs,
 * active bosses and celestial pillars, deployed pylons, and discovered
 * landmarks (the spawn point is always known).
 */
export function collectMapMarkers(state: GameState): WorldMapMarker[] {
  const markers: WorldMapMarker[] = [];
  const world = state.world;
  const player = state.player;

  // Player: always visible.
  const playerTile = entityCenterTile(
    player.x,
    player.y,
    player.width,
    player.height,
  );
  markers.push({
    id: 'player',
    kind: 'player',
    label: '玩家',
    tx: playerTile.tx,
    ty: playerTile.ty,
    color: '#ffffff',
    accent: '#e2e8f0',
    alwaysVisible: true,
  });

  // Town NPCs: always visible, each kind gets its own readable hue.
  for (const npc of state.npcs ?? []) {
    const tile = entityCenterTile(npc.x, npc.y, npc.width, npc.height);
    markers.push({
      id: `npc-${npc.id}`,
      kind: 'npc',
      label: npc.name,
      tx: tile.tx,
      ty: tile.ty,
      color: NPC_MARKER_COLORS[npc.kind],
      alwaysVisible: true,
    });
  }

  const pushBossMarker = (
    id: string,
    label: string,
    x: number,
    y: number,
    accent = '#fca5a5',
  ): void => {
    markers.push({
      id,
      kind: 'boss',
      label,
      tx: pixelToTile(x),
      ty: pixelToTile(y),
      color: '#ef4444',
      accent,
      alwaysVisible: true,
    });
  };

  // Active bosses: all fifteen encounters, plus the four celestial pillars.
  const eyeBoss = state.boss;
  if (eyeBoss.active && !eyeBoss.defeated) {
    pushBossMarker('boss-eye', eyeBoss.name || '克苏鲁之眼', eyeBoss.x, eyeBoss.y);
  }

  const wormBoss = state.wormBoss;
  if (
    wormBoss?.active &&
    !wormBoss.defeated &&
    wormBoss.segments.length > 0
  ) {
    const head = wormBoss.segments[0];
    pushBossMarker('boss-worm', wormBoss.name || '世界吞噬者', head.x, head.y);
  }

  const wallBoss = state.wallBoss;
  if (wallBoss?.active && !wallBoss.defeated) {
    pushBossMarker(
      'boss-wall',
      wallBoss.name || '血肉墙',
      wallBoss.x,
      (wallBoss.topY + wallBoss.bottomY) / 2,
    );
  }

  const kingSlime = state.kingSlime;
  if (kingSlime?.active && !kingSlime.defeated) {
    pushBossMarker(
      'boss-king-slime',
      kingSlime.name || '史莱姆王',
      kingSlime.x,
      kingSlime.y,
    );
  }

  const skeletron = state.skeletron;
  if (skeletron?.active && !skeletron.defeated) {
    pushBossMarker(
      'boss-skeletron',
      skeletron.name || '骷髅王',
      skeletron.x,
      skeletron.y,
    );
  }

  const twins = state.twinsBoss;
  if (twins?.active && !twins.defeated) {
    for (const eye of [twins.retinazer, twins.spazmatism] as const) {
      if (!eye.alive) {
        continue;
      }
      pushBossMarker(
        `boss-twin-${eye.id}`,
        eye.name,
        eye.x,
        eye.y,
        eye.id === 'retinazer' ? '#f87171' : '#4ade80',
      );
    }
  }

  const destroyer = state.destroyerBoss;
  if (
    destroyer?.active &&
    !destroyer.defeated &&
    destroyer.segments.length > 0
  ) {
    const head = destroyer.segments[0];
    pushBossMarker(
      'boss-destroyer',
      destroyer.name || '毁灭者',
      head.x,
      head.y,
    );
  }

  const prime = state.skeletronPrime;
  if (prime?.active && !prime.defeated) {
    pushBossMarker(
      'boss-prime',
      prime.name || '机械骷髅王',
      prime.x,
      prime.y,
    );
  }

  const moonLord = state.moonLord;
  if (moonLord?.active && !moonLord.defeated) {
    pushBossMarker(
      'boss-moon-lord',
      moonLord.name || '月亮领主',
      moonLord.x,
      moonLord.y,
    );
  }

  const queenBee = state.queenBee;
  if (queenBee?.active && !queenBee.defeated) {
    pushBossMarker(
      'boss-queen-bee',
      queenBee.name || '蜂后',
      queenBee.x,
      queenBee.y,
    );
  }

  const plantera = state.plantera;
  if (plantera?.active && !plantera.defeated) {
    pushBossMarker(
      'boss-plantera',
      plantera.name || '世纪之花',
      plantera.x,
      plantera.y,
    );
  }

  const queenSlime = state.queenSlime;
  if (queenSlime?.active && !queenSlime.defeated) {
    pushBossMarker(
      'boss-queen-slime',
      queenSlime.name || '史莱姆皇后',
      queenSlime.x,
      queenSlime.y,
    );
  }

  const golem = state.golem;
  if (golem?.active && !golem.defeated) {
    pushBossMarker('boss-golem', golem.name || '石巨人', golem.x, golem.y);
  }

  const dukeFishron = state.dukeFishron;
  if (dukeFishron?.active && !dukeFishron.defeated) {
    pushBossMarker(
      'boss-duke-fishron',
      dukeFishron.name || '猪龙鱼公爵',
      dukeFishron.x,
      dukeFishron.y,
    );
  }

  const empressOfLight = state.empressOfLight;
  if (empressOfLight?.active && !empressOfLight.defeated) {
    pushBossMarker(
      'boss-empress-of-light',
      empressOfLight.name || '光之女皇',
      empressOfLight.x,
      empressOfLight.y,
    );
  }

  for (const pillar of state.lunarEvent?.pillars ?? []) {
    if (!pillar.alive) {
      continue;
    }
    const meta = PILLAR_META[pillar.kind];
    pushBossMarker(
      `pillar-${pillar.kind}`,
      pillar.name || meta.name,
      pillar.x,
      pillar.y,
      meta.color,
    );
  }

  // Deployed biome pylons: always visible.
  for (const pylon of state.pylons ?? []) {
    const meta = PYLON_META[pylon.biome];
    markers.push({
      id: `pylon-${pylon.biome}`,
      kind: 'pylon',
      label: pylon.name || meta.name,
      tx: pylon.tx,
      ty: pylon.ty,
      color: meta.color,
      accent: meta.accent,
      alwaysVisible: true,
      pylonBiome: pylon.biome,
    });
  }

  // Spawn point: known from the very first frame.
  markers.push({
    id: 'landmark-spawn',
    kind: 'landmark',
    label: '出生点',
    tx: pixelToTile(player.spawnX),
    ty: pixelToTile(player.spawnY),
    color: '#facc15',
    accent: '#fef9c3',
    alwaysVisible: true,
  });

  const dungeonEntranceX = world.dungeonEntranceX;
  const dungeonEntranceY = world.dungeonEntranceY;
  if (dungeonEntranceX != null && dungeonEntranceY != null) {
    pushExploredLandmark(world, markers, {
      id: 'landmark-dungeon',
      kind: 'landmark',
      label: '古老地牢',
      tx: Math.floor(dungeonEntranceX),
      ty: Math.floor(dungeonEntranceY),
      color: '#94a3b8',
      accent: '#cbd5e1',
    });
  }

  const temple = world.templeData;
  if (temple) {
    pushExploredLandmark(world, markers, {
      id: 'landmark-jungle-temple',
      kind: 'landmark',
      label: '丛林蜥蜴神庙',
      tx: Math.floor((temple.doorTx + temple.altarTx) / 2),
      ty: Math.floor((temple.doorTy + temple.altarTy) / 2),
      color: '#f59e0b',
      accent: '#fef3c7',
    });
  }

  const shimmer = world.shimmerData;
  if (shimmer) {
    pushExploredLandmark(world, markers, {
      id: 'landmark-aether',
      kind: 'landmark',
      label: '以太微光湖',
      tx: shimmer.centerTx,
      ty: shimmer.centerTy,
      color: '#e879f9',
      accent: '#f5d0fe',
    });
  }

  const ocean = world.oceanData;
  if (ocean) {
    pushExploredLandmark(world, markers, {
      id: 'landmark-west-ocean',
      kind: 'landmark',
      label: '西海海滩',
      tx: Math.floor(ocean.westBeachTx),
      ty: Math.floor(ocean.westSeaLevelY),
      color: '#22d3ee',
      accent: '#cffafe',
    });
    pushExploredLandmark(world, markers, {
      id: 'landmark-east-ocean',
      kind: 'landmark',
      label: '东海海滩',
      tx: Math.floor(ocean.eastBeachTx),
      ty: Math.floor(ocean.eastSeaLevelY),
      color: '#22d3ee',
      accent: '#cffafe',
    });
  }

  const skyIslands = world.skyIslands ?? [];
  skyIslands.forEach((island, index) => {
    if (island.shrineOpened) {
      return;
    }
    pushExploredLandmark(world, markers, {
      id: `landmark-sky-shrine-${index}`,
      kind: 'landmark',
      label: '天空神龛',
      tx: island.shrineTx,
      ty: island.shrineTy,
      color: '#fde047',
      accent: '#fef9c3',
    });
  });

  return markers;
}

/* ------------------------------------------------------------------ */
/* Zoomable full-screen map viewport math                              */
/* ------------------------------------------------------------------ */

export interface WorldMapViewport {
  zoom: number; // 1..12
  centerTx: number; // current viewport center in world tiles
  centerTy: number;
}

export const MAP_MIN_ZOOM = 1;
export const MAP_MAX_ZOOM = 12;

function normalizeMapZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return MAP_MIN_ZOOM;
  }
  return clamp(zoom, MAP_MIN_ZOOM, MAP_MAX_ZOOM);
}

function safeCanvasDimension(value: number): number {
  return Number.isFinite(value) ? Math.max(1, value) : 1;
}

/**
 * Screen pixels per world tile: at zoom 1 the whole world fits the canvas,
 * and each additional zoom level magnifies that fit scale.
 */
function getMapTileScreenScale(
  zoom: number,
  world: Pick<WorldData, 'width' | 'height'>,
  canvasWidth: number,
  canvasHeight: number,
): number {
  const worldWidth = Math.max(1, world.width);
  const worldHeight = Math.max(1, world.height);
  const fitScale = Math.min(
    safeCanvasDimension(canvasWidth) / worldWidth,
    safeCanvasDimension(canvasHeight) / worldHeight,
  );
  return Math.max(1e-6, fitScale * normalizeMapZoom(zoom));
}

export function createDefaultMapViewport(
  world: Pick<WorldData, 'width' | 'height'>,
  focusTx?: number,
  focusTy?: number,
  zoom?: number,
): WorldMapViewport {
  const requestedZoom =
    typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : MAP_MIN_ZOOM;
  const centerTx =
    typeof focusTx === 'number' && Number.isFinite(focusTx)
      ? focusTx
      : world.width / 2;
  const centerTy =
    typeof focusTy === 'number' && Number.isFinite(focusTy)
      ? focusTy
      : world.height / 2;
  return clampMapViewport(
    {
      zoom: normalizeMapZoom(requestedZoom),
      centerTx,
      centerTy,
    },
    world,
  );
}

export function clampMapViewport(
  viewport: WorldMapViewport,
  world: Pick<WorldData, 'width' | 'height'>,
): WorldMapViewport {
  const maxCenterTx = Math.max(0, world.width - 1);
  const maxCenterTy = Math.max(0, world.height - 1);
  const zoom = normalizeMapZoom(viewport.zoom);
  const centerTx = Number.isFinite(viewport.centerTx)
    ? clamp(viewport.centerTx, 0, maxCenterTx)
    : maxCenterTx / 2;
  const centerTy = Number.isFinite(viewport.centerTy)
    ? clamp(viewport.centerTy, 0, maxCenterTy)
    : maxCenterTy / 2;
  return { zoom, centerTx, centerTy };
}

/**
 * Zooms around the cursor's screen position, keeping the world tile under the
 * pointer fixed while the scale changes.
 */
export function zoomMapViewportAt(
  viewport: WorldMapViewport,
  world: Pick<WorldData, 'width' | 'height'>,
  canvasWidth: number,
  canvasHeight: number,
  screenX: number,
  screenY: number,
  zoomFactor: number,
): WorldMapViewport {
  const factor =
    Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1;
  const current = clampMapViewport(viewport, world);
  const nextZoom = normalizeMapZoom(current.zoom * factor);
  if (nextZoom === current.zoom) {
    return current;
  }

  const anchor = mapScreenToWorldTile(
    current,
    world,
    canvasWidth,
    canvasHeight,
    screenX,
    screenY,
  );
  const nextScale = getMapTileScreenScale(
    nextZoom,
    world,
    canvasWidth,
    canvasHeight,
  );
  const width = safeCanvasDimension(canvasWidth);
  const height = safeCanvasDimension(canvasHeight);

  return clampMapViewport(
    {
      zoom: nextZoom,
      centerTx: anchor.tx - (screenX - width / 2) / nextScale,
      centerTy: anchor.ty - (screenY - height / 2) / nextScale,
    },
    world,
  );
}

export function panMapViewport(
  viewport: WorldMapViewport,
  world: Pick<WorldData, 'width' | 'height'>,
  canvasWidth: number,
  canvasHeight: number,
  deltaScreenX: number,
  deltaScreenY: number,
): WorldMapViewport {
  const current = clampMapViewport(viewport, world);
  const scale = getMapTileScreenScale(
    current.zoom,
    world,
    canvasWidth,
    canvasHeight,
  );
  return clampMapViewport(
    {
      zoom: current.zoom,
      centerTx: current.centerTx - deltaScreenX / scale,
      centerTy: current.centerTy - deltaScreenY / scale,
    },
    world,
  );
}

export function worldTileToMapScreen(
  viewport: WorldMapViewport,
  world: Pick<WorldData, 'width' | 'height'>,
  canvasWidth: number,
  canvasHeight: number,
  tx: number,
  ty: number,
): { x: number; y: number } {
  const current = clampMapViewport(viewport, world);
  const scale = getMapTileScreenScale(
    current.zoom,
    world,
    canvasWidth,
    canvasHeight,
  );
  const width = safeCanvasDimension(canvasWidth);
  const height = safeCanvasDimension(canvasHeight);
  return {
    x: width / 2 + (tx - current.centerTx) * scale,
    y: height / 2 + (ty - current.centerTy) * scale,
  };
}

export function mapScreenToWorldTile(
  viewport: WorldMapViewport,
  world: Pick<WorldData, 'width' | 'height'>,
  canvasWidth: number,
  canvasHeight: number,
  screenX: number,
  screenY: number,
): { tx: number; ty: number } {
  const current = clampMapViewport(viewport, world);
  const scale = getMapTileScreenScale(
    current.zoom,
    world,
    canvasWidth,
    canvasHeight,
  );
  const width = safeCanvasDimension(canvasWidth);
  const height = safeCanvasDimension(canvasHeight);
  return {
    tx: current.centerTx + (screenX - width / 2) / scale,
    ty: current.centerTy + (screenY - height / 2) / scale,
  };
}
