import { ITEMS, TILE_SIZE } from '../constants';
import { TileType } from '../types';
import type {
  CraftingStationKind,
  PlayerState,
  RecipeDef,
  WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';

/** Display metadata for every crafting station tier. */
export const STATION_META: Record<
  CraftingStationKind,
  {
    id: CraftingStationKind;
    name: string;
    shortLabel: string;
    icon: string;
    color: string;
    tileType: TileType | null;
  }
> = {
  none: {
    id: 'none',
    name: '徒手',
    shortLabel: '徒手',
    icon: '✋',
    color: '#94a3b8',
    tileType: null,
  },
  workbench: {
    id: 'workbench',
    name: '工作台',
    shortLabel: '工作台',
    icon: '🪵',
    color: '#d97706',
    tileType: TileType.Workbench,
  },
  furnace: {
    id: 'furnace',
    name: '熔炉',
    shortLabel: '熔炉',
    icon: '🔥',
    color: '#f97316',
    tileType: TileType.Furnace,
  },
  iron_anvil: {
    id: 'iron_anvil',
    name: '铁砧',
    shortLabel: '铁砧',
    icon: '⚒',
    color: '#cbd5e1',
    tileType: TileType.IronAnvil,
  },
  mythril_anvil: {
    id: 'mythril_anvil',
    name: '秘银砧',
    shortLabel: '秘银砧',
    icon: '💎',
    color: '#2dd4bf',
    tileType: TileType.MythrilAnvil,
  },
  alchemy_table: {
    id: 'alchemy_table',
    name: '炼药台',
    shortLabel: '炼药台',
    icon: '⚗',
    color: '#a78bfa',
    tileType: TileType.AlchemyTable,
  },
};

/** Stable UI ordering for the placeable (non-hand) stations. */
export const ORDERED_PLACEABLE_STATIONS: readonly Exclude<
  CraftingStationKind,
  'none'
>[] = [
  'workbench',
  'furnace',
  'iron_anvil',
  'mythril_anvil',
  'alchemy_table',
];

/** Same reach as the original workbench check in InventorySystem. */
export const STATION_SEARCH_RADIUS = 4;

export interface NearbyStations {
  workbench: boolean;
  furnace: boolean;
  iron_anvil: boolean;
  mythril_anvil: boolean;
  alchemy_table: boolean;
}

function emptyNearbyStations(): NearbyStations {
  return {
    workbench: false,
    furnace: false,
    iron_anvil: false,
    mythril_anvil: false,
    alchemy_table: false,
  };
}

/**
 * Scans the tiles within `STATION_SEARCH_RADIUS` of the player's centre and
 * reports which crafting stations are in range. A mythril anvil also satisfies
 * the iron anvil requirement, matching Terraria's tiered upgrade behaviour.
 */
export function getNearbyStations(
  world: WorldData,
  player: PlayerState,
): NearbyStations {
  const stations = emptyNearbyStations();

  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);

  for (
    let ty = centerTy - STATION_SEARCH_RADIUS;
    ty <= centerTy + STATION_SEARCH_RADIUS;
    ty += 1
  ) {
    for (
      let tx = centerTx - STATION_SEARCH_RADIUS;
      tx <= centerTx + STATION_SEARCH_RADIUS;
      tx += 1
    ) {
      const tile = getTile(world, tx, ty);
      switch (tile) {
        case TileType.Workbench:
          stations.workbench = true;
          break;
        case TileType.Furnace:
          stations.furnace = true;
          break;
        case TileType.IronAnvil:
          stations.iron_anvil = true;
          break;
        case TileType.MythrilAnvil:
          stations.mythril_anvil = true;
          break;
        case TileType.AlchemyTable:
          stations.alchemy_table = true;
          break;
        default:
          break;
      }
    }
  }

  // Higher-tier anvil covers the lower tier, just like in Terraria.
  if (stations.mythril_anvil) {
    stations.iron_anvil = true;
  }

  return stations;
}

/**
 * Resolves which station a recipe needs. Explicit `recipe.station` wins;
 * otherwise the legacy `requiresWorkbench` flag maps to the workbench.
 */
export function getRecipeRequiredStation(recipe: RecipeDef): CraftingStationKind {
  if (recipe.station !== undefined) {
    return recipe.station;
  }
  return recipe.requiresWorkbench ? 'workbench' : 'none';
}

/**
 * Returns whether the player is close enough to a station that satisfies the
 * recipe. Pass `cachedStations` to avoid rescanning the world within one frame.
 */
export function hasRequiredStation(
  world: WorldData,
  player: PlayerState,
  recipe: RecipeDef,
  cachedStations?: NearbyStations,
): boolean {
  const required = getRecipeRequiredStation(recipe);
  if (required === 'none') {
    return true;
  }

  const stations = cachedStations ?? getNearbyStations(world, player);
  return stations[required];
}

/**
 * Compact bit-string of the nearby stations in `ORDERED_PLACEABLE_STATIONS`
 * order, e.g. `'10110'`. Handy as an HUD cache key.
 */
export function getStationSignature(stations: NearbyStations): string {
  let signature = '';
  for (const station of ORDERED_PLACEABLE_STATIONS) {
    signature += stations[station] ? '1' : '0';
  }
  return signature;
}

/** Chance that an alchemy table preserves an ingredient. */
export const ALCHEMY_SAVE_CHANCE = 0.33;

/**
 * Rolls whether the alchemy table saves one ingredient: it only applies when
 * an alchemy table is nearby and either the recipe belongs to that station or
 * the crafted result is a consumable. `rng` is injectable for deterministic
 * tests and defaults to `Math.random`.
 */
export function shouldAlchemyTableSaveIngredient(
  recipe: RecipeDef,
  stations: NearbyStations,
  rng: () => number = Math.random,
): boolean {
  if (!stations.alchemy_table) {
    return false;
  }

  const requiredStation = getRecipeRequiredStation(recipe);
  const resultCategory = ITEMS[recipe.result.itemId].category;
  if (requiredStation !== 'alchemy_table' && resultCategory !== 'consumable') {
    return false;
  }

  return rng() < ALCHEMY_SAVE_CHANCE;
}
