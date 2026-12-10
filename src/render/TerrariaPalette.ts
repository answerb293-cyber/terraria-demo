import { TileType } from '../types';

export interface MaterialColorRamp {
  readonly highlight: string;
  readonly base: string;
  readonly shadow: string;
  readonly outline: string;
}

export const TERRARIA_PALETTE = Object.freeze({
  forest: Object.freeze({
    grass: Object.freeze({
      highlight: '#86D94B',
      base: '#4EA634',
      shadow: '#2B6B2E',
      outline: '#1A3820',
    } satisfies MaterialColorRamp),
    dirt: Object.freeze({
      highlight: '#B37952',
      base: '#915D3E',
      shadow: '#663D29',
      outline: '#3B2016',
    } satisfies MaterialColorRamp),
    bg_wall: Object.freeze({
      dirt: '#4D3224',
      wood: '#593D2D',
      edge_shadow: '#24150F',
    }),
    lighting: Object.freeze({
      day: '#FFFDF5',
      dusk: '#FF9E66',
      night: '#1D2747',
    }),
  }),
  cavern: Object.freeze({
    stone: Object.freeze({
      highlight: '#8D96A6',
      base: '#636A78',
      shadow: '#424754',
      outline: '#232530',
    } satisfies MaterialColorRamp),
    bg_wall: Object.freeze({
      stone_detail: '#343845',
      stone_base: '#242733',
    }),
    lighting: Object.freeze({
      ambient_dark: '#0C0E14',
      torch_core: '#FFE38C',
      torch_falloff: '#FF8533',
      glow_crystal: '#33C6FF',
    }),
  }),
  hallow: Object.freeze({
    pearlstone: Object.freeze({
      highlight: '#F3E8FF',
      base: '#CBB8E6',
      shadow: '#8B6BB0',
      outline: '#4C2D66',
    } satisfies MaterialColorRamp),
    pearlsand: Object.freeze({
      highlight: '#FFF1FA',
      base: '#F3CFE8',
      shadow: '#C084FC',
      outline: '#6B2A52',
    } satisfies MaterialColorRamp),
    pearlgrass: Object.freeze({
      highlight: '#67E8F9',
      base: '#22D3EE',
      shadow: '#0E7490',
      outline: '#083344',
    } satisfies MaterialColorRamp),
  }),
  temple: Object.freeze({
    lihzahrd_brick: Object.freeze({
      highlight: '#C8813C',
      base: '#8F4A22',
      shadow: '#5C2C14',
      outline: '#3A1A0E',
    } satisfies MaterialColorRamp),
    temple_door: Object.freeze({
      highlight: '#D4A72C',
      base: '#8A651B',
      shadow: '#4A350C',
      outline: '#2B1C0A',
    } satisfies MaterialColorRamp),
    lihzahrd_altar: Object.freeze({
      highlight: '#F0C96A',
      base: '#A65F2E',
      shadow: '#6B3418',
      outline: '#3A1A0E',
    } satisfies MaterialColorRamp),
    shimmer: Object.freeze({
      highlight: '#F5D0FE',
      base: '#E879F9',
      shadow: '#7E22CE',
      outline: '#581C87',
    } satisfies MaterialColorRamp),
  }),
});

export interface UnitRgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

interface RgbBytes {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const WHITE_BYTES: RgbBytes = Object.freeze({ r: 255, g: 255, b: 255 });

function parseHexRgb(hex: string): RgbBytes | null {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return null;
  }

  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

export function hexToUnitRgb(hex: string): UnitRgb {
  const bytes = parseHexRgb(hex) ?? WHITE_BYTES;
  return {
    r: bytes.r / 255,
    g: bytes.g / 255,
    b: bytes.b / 255,
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const bytes = parseHexRgb(hex) ?? WHITE_BYTES;
  const clampedAlpha = Number.isFinite(alpha)
    ? Math.min(1, Math.max(0, alpha))
    : 1;
  return `rgba(${bytes.r}, ${bytes.g}, ${bytes.b}, ${clampedAlpha})`;
}

export function getTileMaterialRamp(
  tile: TileType,
): MaterialColorRamp | null {
  switch (tile) {
    case TileType.Grass:
      return TERRARIA_PALETTE.forest.grass;
    case TileType.Dirt:
      return TERRARIA_PALETTE.forest.dirt;
    case TileType.Stone:
      return TERRARIA_PALETTE.cavern.stone;
    case TileType.Pearlstone:
      return TERRARIA_PALETTE.hallow.pearlstone;
    case TileType.Pearlsand:
      return TERRARIA_PALETTE.hallow.pearlsand;
    case TileType.Pearlgrass:
      return TERRARIA_PALETTE.hallow.pearlgrass;
    case TileType.LihzahrdBrick:
      return TERRARIA_PALETTE.temple.lihzahrd_brick;
    case TileType.TempleDoorLocked:
      return TERRARIA_PALETTE.temple.temple_door;
    case TileType.LihzahrdAltar:
      return TERRARIA_PALETTE.temple.lihzahrd_altar;
    default:
      return null;
  }
}

export function getTileOutlineHex(tile: TileType): string {
  switch (tile) {
    case TileType.Grass:
      return '#1A3820';
    case TileType.Dirt:
    case TileType.MudBlock:
    case TileType.Wood:
      return '#3B2016';
    case TileType.Stone:
    case TileType.Ebonstone:
    case TileType.DungeonBrick:
    case TileType.ObsidianBrick:
    case TileType.CopperOre:
    case TileType.IronOre:
    case TileType.DemoniteOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
    case TileType.GoldOre:
    case TileType.GemOre:
      return '#232530';
    case TileType.Pearlgrass:
      return '#083344';
    case TileType.Pearlstone:
      return '#4C2D66';
    case TileType.Pearlsand:
      return '#6B2A52';
    case TileType.LihzahrdBrick:
      return TERRARIA_PALETTE.temple.lihzahrd_brick.outline;
    case TileType.TempleDoorLocked:
    case TileType.TempleDoorOpen:
      return TERRARIA_PALETTE.temple.temple_door.outline;
    case TileType.LihzahrdAltar:
      return TERRARIA_PALETTE.temple.lihzahrd_altar.outline;
    case TileType.ShimmerLiquid:
      return TERRARIA_PALETTE.temple.shimmer.outline;
    default:
      return '#1E293B';
  }
}
