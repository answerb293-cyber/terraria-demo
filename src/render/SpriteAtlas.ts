import { ITEMS } from '../constants';
import { TileType } from '../types';
import type { ItemId } from '../types';
import { TERRARIA_PALETTE } from './TerrariaPalette';

const SPRITE_SIZE = 16;

export type EntitySpriteKey =
  | 'player'
  | 'guide'
  | 'merchant'
  | 'old_man'
  | 'slime'
  | 'zombie'
  | 'boss_p1'
  | 'boss_p2'
  | 'eye_minion'
  | 'eater'
  | 'worm_head'
  | 'worm_body';

interface CanvasPair {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

interface ExternalTileSpec {
  file: string;
  tile: TileType;
  itemId: ItemId | null;
}

const EXTERNAL_TILES: readonly ExternalTileSpec[] = [
  { file: 'tile_grass.png', tile: TileType.Grass, itemId: null },
  { file: 'tile_dirt.png', tile: TileType.Dirt, itemId: 'dirt' },
  { file: 'tile_stone.png', tile: TileType.Stone, itemId: 'stone' },
  { file: 'tile_wood.png', tile: TileType.Wood, itemId: 'wood' },
  { file: 'tile_copper_ore.png', tile: TileType.CopperOre, itemId: 'copper_ore' },
  { file: 'tile_iron_ore.png', tile: TileType.IronOre, itemId: 'iron_ore' },
  { file: 'tile_corrupt_grass.png', tile: TileType.CorruptGrass, itemId: null },
  { file: 'tile_ebonstone.png', tile: TileType.Ebonstone, itemId: null },
  { file: 'tile_demonite_ore.png', tile: TileType.DemoniteOre, itemId: null },
  { file: 'tile_ash.png', tile: TileType.Ash, itemId: null },
  { file: 'tile_hellstone.png', tile: TileType.Hellstone, itemId: null },
];

/**
 * Terrain that is baked from the shared 16x16 palette ramps. These sprites are
 * intentionally borderless so neighbouring tiles fuse, and the old 32x32
 * bordered PNGs must never replace them in {@link loadExternalSprites}.
 */
const SEAMLESS_PALETTE_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.Grass,
  TileType.Dirt,
  TileType.Stone,
]);

const ENTITY_SPRITE_FILES: Record<EntitySpriteKey, string> = {
  player: 'entity_player.png',
  guide: 'entity_guide.png',
  merchant: 'entity_merchant.png',
  old_man: 'entity_old_man.png',
  slime: 'entity_slime.png',
  zombie: 'entity_zombie.png',
  boss_p1: 'entity_boss_p1.png',
  boss_p2: 'entity_boss_p2.png',
  eye_minion: 'entity_eye_minion.png',
  eater: 'entity_eater.png',
  worm_head: 'entity_worm_head.png',
  worm_body: 'entity_worm_body.png',
};

const ENTITY_SPRITE_KEYS: readonly EntitySpriteKey[] = [
  'player',
  'guide',
  'merchant',
  'old_man',
  'slime',
  'zombie',
  'boss_p1',
  'boss_p2',
  'eye_minion',
  'eater',
  'worm_head',
  'worm_body',
];

const DETAILED_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'ebonstone',
  'demonite_ore',
  'demonite_pickaxe',
  'demonite_sword',
  'demonite_armor',
  'spark_wand',
  'star_staff',
  'cloud_bottle',
  'hermes_boots',
  'regen_band',
  'magic_mirror',
  'life_crystal',
  'worm_bait',
  'wood_wall',
  'door',
  'bomb',
  'obsidian_skull',
  'voodoo_doll',
  'hellstone',
  'obsidian_brick',
  'molten_sword',
  'molten_bow',
  'molten_armor',
]);

/** v2.12.0 ocean-biome items drawn by {@link SpriteAtlas.paintV2120OceanItemIcon}. */
const OCEAN_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'coral',
  'seashell',
  'palm_wood',
  'shark_fin',
  'magic_conch',
  'ocean_crate',
  'reaver_shark',
]);

/** v2.13.0 boss drops & weapons drawn by {@link SpriteAtlas.paintV2130ExtraBossItemIcon}. */
const EXTRA_BOSS_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'gelatin_crystal',
  'lihzahrd_power_cell',
  'truffle_worm',
  'prismatic_lacewing',
  'blade_staff',
  'gelatinous_pillion',
  'sun_stone',
  'picksaw',
  'razorblade_typhoon',
  'fishron_wings',
  'nightglow',
  'terraprisma',
]);

/** v2.15.0 hammers, trap blocks and sandbox props drawn by {@link SpriteAtlas.paintV2150SandboxItemIcon}. */
const SANDBOX_TRAP_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_hammer',
  'iron_hammer',
  'pwnhammer',
  'pressure_plate',
  'dart_trap',
  'boulder',
  'explosives',
]);

/** v2.16.0 Hallow materials, trophies and crafting stations. */
const HALLOW_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'pearlstone',
  'pearlsand',
  'crystal_shard',
  'pixie_dust',
  'unicorn_horn',
  'soul_of_light',
  'crystal_storm',
  'rainbow_rod',
  'furnace',
  'iron_anvil',
  'mythril_anvil',
  'alchemy_table',
]);

/** v2.18.0 signature weapons, the bed block and the four vanity outfits. */
const COMBAT_FURNITURE_V2180_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wood_yoyo',
  'amazon_yoyo',
  'terrarian_yoyo',
  'enchanted_boomerang',
  'flamarang',
  'paladins_hammer',
  'iron_flail',
  'sunfury',
  'dao_of_pow',
  'bed',
  'familiar_wig',
  'hero_outfit',
  'archaeologist_suit',
  'princess_dress',
]);

/** v2.19.0 rope / rail traversal items and the Cthulhu shield dash. */
const TRAVERSAL_V2190_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'rope',
  'minecart_track',
  'shield_of_cthulhu',
  'mana_potion',
]);

/** v2.21.0 living ecology, solutions and the pyramid vanity reward. */
const ECOLOGY_V2210_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'living_wood',
  'sunflower',
  'clentaminator',
  'green_solution',
  'blue_solution',
  'purple_solution',
  'red_solution',
  'pharaoh_robe',
]);

/** v2.22.0 wiring, mechanisms and Crimson / Brain loot. */
const WIRING_CRIMSON_V2220_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'wire',
  'wrench',
  'wire_cutter',
  'lever',
  'slime_statue',
  'heart_statue',
  'teleporter',
  'crimtane_ore',
  'bloody_spine',
  'crimson_armor',
  'brain_of_confusion',
  'blood_butcherer',
]);

/** v2.23.0 expert accessories, crates, quest fish and herb-farm items. */
const EXPERT_FISHING_HERBS_V2230_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'worm_scarf',
  'soaring_insignia',
  'iron_crate',
  'golden_crate',
  'cloud_fish',
  'slime_fish',
  'crimson_tigerfish',
  'jungle_catfish',
  'planter_box',
  'herb_seeds',
  'daybloom',
  'moonglow',
  'blinkroot',
  'fireblossom',
]);

/** v2.20.0 loadout items: accessory trees, special ammo, emblems and armor. */
const LOADOUT_V2200_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'rocket_boots',
  'aglet',
  'ice_skates',
  'spectre_boots',
  'lightning_boots',
  'terraspark_boots',
  'shiny_red_balloon',
  'cloud_in_a_balloon',
  'blue_horseshoe_balloon',
  'obsidian_shield',
  'ankh_charm',
  'ankh_shield',
  'musket_ball',
  'jester_arrow',
  'ichor_arrow',
  'chlorophyte_bullet',
  'warrior_emblem',
  'ranger_emblem',
  'sorcerer_emblem',
  'summoner_emblem',
  'avenger_emblem',
  'molten_armor',
  'necro_armor',
  'jungle_armor',
  'spider_armor',
]);

/** v2.17.0 Jungle Temple & Aether Shimmer landmark rewards. */
const TEMPLE_SHIMMER_ITEM_ICONS: ReadonlySet<ItemId> = new Set<ItemId>([
  'temple_key',
  'lihzahrd_brick',
  'aetherium_block',
  'vital_crystal',
  'arcane_crystal',
  'ambrosia',
  'rod_of_harmony',
]);

function createCanvas(size = SPRITE_SIZE, height = size): CanvasPair {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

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

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

/** Crisp 1x1-core, 3px-arm sparkle used by the v2.13.0 boss item icons. */
function drawPixelSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  core: string,
  outer: string,
): void {
  ctx.fillStyle = outer;
  ctx.fillRect(x - 1, y, 3, 1);
  ctx.fillRect(x, y - 1, 1, 3);
  px(ctx, x, y, core);
}

/** Crisp 4-point sparkle used by the v1.3.0 HD item icons. */
function drawIconSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.24, y - size * 0.24);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size * 0.24, y + size * 0.24);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * 0.24, y + size * 0.24);
  ctx.lineTo(x - size, y);
  ctx.lineTo(x - size * 0.24, y - size * 0.24);
  ctx.closePath();
  ctx.fill();
}

function noisyPixels(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: string[],
  count: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(rng() * SPRITE_SIZE);
    const y = Math.floor(rng() * SPRITE_SIZE);
    px(ctx, x, y, colors[Math.floor(rng() * colors.length)]);
  }
}

function paintStoneBase(ctx: CanvasRenderingContext2D, seed: number): void {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#747d8b';
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  noisyPixels(ctx, rng, ['#626b78', '#858e9b', '#69727f', '#9199a5', '#5b6470'], 78);
  // Rocky chunks and cracks.
  ctx.fillStyle = '#565f6b';
  ctx.fillRect(2, 4, 4, 3);
  ctx.fillRect(10, 2, 3, 4);
  ctx.fillRect(7, 11, 5, 3);
  ctx.fillStyle = '#9099a6';
  ctx.fillRect(3, 3, 2, 1);
  ctx.fillRect(11, 10, 2, 1);
  ctx.fillStyle = '#4b535e';
  const crack = [
    [4, 0],
    [5, 1],
    [5, 2],
    [6, 3],
    [6, 4],
    [7, 5],
    [7, 6],
    [8, 7],
    [8, 8],
    [9, 9],
    [9, 10],
  ];
  for (const [x, y] of crack) {
    px(ctx, x, y, '#474f5a');
  }
  px(ctx, 2, 13, '#4b535e');
  px(ctx, 3, 14, '#4b535e');
  px(ctx, 12, 5, '#4b535e');
  px(ctx, 13, 6, '#4b535e');
}

/**
 * Writes a pixel through the tile edges, so a hand-pixelled loam/facet motif
 * that crosses the 16x16 perimeter continues unbroken on the opposite side.
 * Repeating identical borderless tiles then fuse with no grid seam.
 */
function wrappedPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
): void {
  const wx = ((x % SPRITE_SIZE) + SPRITE_SIZE) % SPRITE_SIZE;
  const wy = ((y % SPRITE_SIZE) + SPRITE_SIZE) % SPRITE_SIZE;
  px(ctx, wx, wy, color);
}

function paintWrappedDots(
  ctx: CanvasRenderingContext2D,
  dots: ReadonlyArray<readonly [number, number]>,
  color: string,
): void {
  for (const [x, y] of dots) {
    wrappedPixel(ctx, x, y, color);
  }
}

/** Organic hand-pixelled loam highlights in the exact interior dirt ramp. */
const DIRT_HIGHLIGHT_DOTS: ReadonlyArray<readonly [number, number]> = [
  [1, 1], [2, 1], [1, 2],
  [9, 0], [10, 0], [11, 0], [10, 1],
  [13, 5], [14, 5], [14, 6],
  [4, 8], [5, 8], [5, 9], [6, 9],
  [0, 12], [0, 13], [1, 13],
  [10, 12], [11, 12],
  [7, 4], [3, 14], [15, 3], [8, 6],
];

/** Soft loam pockets / cracks kept inside the borderless loam body. */
const DIRT_SHADOW_DOTS: ReadonlyArray<readonly [number, number]> = [
  [4, 2], [5, 2], [5, 3],
  [8, 7], [9, 7], [9, 8], [10, 8],
  [2, 10], [2, 11], [3, 11],
  [6, 12], [6, 13],
  [12, 7], [12, 8],
  [1, 6],
];

/** Interlocking mineral facet lit edges, wrapped across the tile border. */
const STONE_HIGHLIGHT_DOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3],
  [8, 0], [9, 0], [10, 1], [11, 1], [12, 2],
  [3, 7], [4, 7], [4, 8], [5, 8],
  [10, 7], [11, 7], [12, 8],
  [0, 10], [1, 10], [1, 11],
  [13, 10], [14, 10], [14, 11],
  [6, 13], [7, 13], [8, 13], [7, 14],
  [15, 5], [0, 5],
  [6, 2], [9, 9], [2, 14], [14, 14], [5, 11], [12, 14],
];

/** Deep rock facet seams, kept clear of the borderless outer perimeter. */
const STONE_SHADOW_DOTS: ReadonlyArray<readonly [number, number]> = [
  [1, 3], [2, 4], [3, 5], [4, 5], [5, 6],
  [9, 3], [10, 3], [11, 4], [12, 4], [13, 5],
  [6, 6], [7, 6], [7, 7],
  [3, 9], [4, 9], [5, 10],
  [10, 9], [11, 10], [12, 10],
  [1, 12], [1, 13],
  [13, 12], [14, 13],
];

/**
 * Borderless 16x16 dirt: a flat #915D3E loam bed with organic hand-pixelled
 * clusters in #B37952 / #663D29. No perimeter outline exists, so dirt rows and
 * columns fuse seamlessly with their neighbours.
 */
function paintSeamlessDirtBase(ctx: CanvasRenderingContext2D): void {
  const dirt = TERRARIA_PALETTE.forest.dirt;
  ctx.fillStyle = dirt.base;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  paintWrappedDots(ctx, DIRT_HIGHLIGHT_DOTS, dirt.highlight);
  paintWrappedDots(ctx, DIRT_SHADOW_DOTS, dirt.shadow);
}

/**
 * Same seamless loam body as dirt, with a lush palette turf cap across rows
 * 0..2. Left/right/bottom stay borderless; the exposed-surface framing outline
 * and hanging turf teeth are drawn later by TerrariaVisuals.
 */
function paintSeamlessGrass(ctx: CanvasRenderingContext2D): void {
  paintSeamlessDirtBase(ctx);
  const grass = TERRARIA_PALETTE.forest.grass;

  for (let x = 0; x < SPRITE_SIZE; x += 1) {
    const depth = 2 + ((x * 7 + 3) % 5 < 2 ? 1 : 0);
    for (let y = 0; y < depth; y += 1) {
      const grain = (x * 5 + y * 7 + 1) % 11;
      let color = grass.base;
      if (y === 0 && (grain < 3 || x % 7 === 1)) {
        color = grass.highlight;
      } else if (y === 1 && grain === 4) {
        color = grass.highlight;
      } else if (y === depth - 1 && grain > 5 && x > 0 && x < SPRITE_SIZE - 1) {
        color = grass.shadow;
      }
      px(ctx, x, y, color);
    }
  }
}

/**
 * Borderless 16x16 stone: a #636A78 bedrock base with interlocking lit facets
 * (#8D96A6) and deep seams (#424754), all hand-set clear of any outer outline.
 */
function paintSeamlessStone(ctx: CanvasRenderingContext2D): void {
  const stone = TERRARIA_PALETTE.cavern.stone;
  ctx.fillStyle = stone.base;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  paintWrappedDots(ctx, STONE_HIGHLIGHT_DOTS, stone.highlight);
  paintWrappedDots(ctx, STONE_SHADOW_DOTS, stone.shadow);
}

function paintOre(ctx: CanvasRenderingContext2D, seed: number, ore: string, shine: string): void {
  paintStoneBase(ctx, seed);
  const rng = mulberry32(seed + 91);
  const blobs: [number, number, number][] = [
    [2, 3, 3],
    [10, 2, 2],
    [5, 9, 3],
    [11, 10, 2],
  ];
  for (const [bx, by, radius] of blobs) {
    ctx.fillStyle = ore;
    for (let y = -radius; y <= radius; y += 1) {
      for (let x = -radius; x <= radius; x += 1) {
        if (x * x + y * y <= radius * radius) {
          px(ctx, bx + x, by + y, ore);
        }
      }
    }
    ctx.fillStyle = shine;
    px(ctx, bx - 1, by - 1, shine);
    px(ctx, bx, by - 1, shine);
    px(ctx, bx - 1, by, shine);
    if (rng() > 0.35) {
      px(ctx, bx + 1, by + 1, shine);
    }
  }
}

interface IsoBlockPalette {
  top: string;
  topHi: string;
  left: string;
  leftHi: string;
  right: string;
  rightHi: string;
  edge: string;
  speckle: string;
  sparkle: string;
  strata: string | null;
  facet: boolean;
}

/**
 * 32x32 isometric framed block icon: a lit top rhombus, a deep left face and a
 * shadowed right face, then per-biome speckles / strata / crystal facets.
 */
function paintIsoBlockIcon(ctx: CanvasRenderingContext2D, palette: IsoBlockPalette): void {
  // Soft grounded contact shadow so the cube reads as a solid object.
  ctx.fillStyle = 'rgba(2, 6, 23, 0.26)';
  ctx.beginPath();
  ctx.ellipse(16, 29.4, 11, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();

  const topFace = new Path2D();
  topFace.moveTo(16, 3);
  topFace.lineTo(29, 10);
  topFace.lineTo(16, 17);
  topFace.lineTo(3, 10);
  topFace.closePath();

  const leftFace = new Path2D();
  leftFace.moveTo(3, 10);
  leftFace.lineTo(16, 17);
  leftFace.lineTo(16, 30);
  leftFace.lineTo(3, 23);
  leftFace.closePath();

  const rightFace = new Path2D();
  rightFace.moveTo(16, 17);
  rightFace.lineTo(29, 10);
  rightFace.lineTo(29, 23);
  rightFace.lineTo(16, 30);
  rightFace.closePath();

  const topGrad = ctx.createLinearGradient(5, 4, 27, 16);
  topGrad.addColorStop(0, palette.topHi);
  topGrad.addColorStop(1, palette.top);
  ctx.fillStyle = topGrad;
  ctx.fill(topFace);

  const leftGrad = ctx.createLinearGradient(4, 11, 4, 29);
  leftGrad.addColorStop(0, palette.leftHi);
  leftGrad.addColorStop(1, palette.left);
  ctx.fillStyle = leftGrad;
  ctx.fill(leftFace);

  const rightGrad = ctx.createLinearGradient(17, 17, 30, 29);
  rightGrad.addColorStop(0, palette.rightHi);
  rightGrad.addColorStop(1, palette.right);
  ctx.fillStyle = rightGrad;
  ctx.fill(rightFace);

  // Texture per face, clipped so the pixel grain never bleeds off the cube.
  const topSpeckles: ReadonlyArray<readonly [number, number]> = [
    [11, 6], [20, 6], [14, 10], [19, 12], [16, 8], [8, 9], [23, 10],
  ];
  const leftSpeckles: ReadonlyArray<readonly [number, number]> = [
    [6, 13], [9, 16], [13, 14], [7, 20], [12, 22], [5, 18], [10, 25],
  ];
  const rightSpeckles: ReadonlyArray<readonly [number, number]> = [
    [19, 19], [24, 18], [21, 23], [26, 24], [20, 27], [25, 27], [27, 20],
  ];

  ctx.save();
  ctx.clip(topFace);
  for (let i = 0; i < topSpeckles.length; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? palette.speckle : palette.leftHi;
    ctx.fillRect(topSpeckles[i][0], topSpeckles[i][1], 1.4, 1.4);
  }
  ctx.restore();

  ctx.save();
  ctx.clip(leftFace);
  for (let i = 0; i < leftSpeckles.length; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? palette.speckle : palette.leftHi;
    ctx.fillRect(leftSpeckles[i][0], leftSpeckles[i][1], 1.4, 1.4);
  }
  if (palette.strata !== null) {
    ctx.fillStyle = palette.strata;
    ctx.fillRect(3, 15, 13, 1.2);
    ctx.fillRect(3, 20, 13, 1);
    ctx.fillRect(3, 25, 13, 1.2);
  }
  if (palette.facet) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(4, 22);
    ctx.lineTo(15, 12);
    ctx.moveTo(5, 27);
    ctx.lineTo(15, 17);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.clip(rightFace);
  for (let i = 0; i < rightSpeckles.length; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? palette.speckle : palette.rightHi;
    ctx.fillRect(rightSpeckles[i][0], rightSpeckles[i][1], 1.4, 1.4);
  }
  if (palette.strata !== null) {
    ctx.fillStyle = palette.strata;
    ctx.fillRect(16, 20, 13, 1);
    ctx.fillRect(16, 25, 13, 1.2);
    ctx.fillRect(16, 29, 11, 1);
  }
  if (palette.facet) {
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.42)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(17, 24);
    ctx.lineTo(28, 14);
    ctx.moveTo(18, 29);
    ctx.lineTo(28, 19);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp rim light around the silhouette plus faceted top edge.
  ctx.strokeStyle = palette.edge;
  ctx.lineWidth = 1;
  ctx.stroke(topFace);
  ctx.stroke(leftFace);
  ctx.stroke(rightFace);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(3.4, 10);
  ctx.lineTo(16, 3.4);
  ctx.lineTo(28.6, 10);
  ctx.stroke();

  // A few bright mineral/crystal glints on the lit faces.
  ctx.fillStyle = palette.sparkle;
  ctx.fillRect(9, 7, 2, 1);
  ctx.fillRect(14, 5, 1, 2);
  ctx.fillRect(21, 8, 1.6, 1.6);
  ctx.fillRect(6, 16, 1.4, 1.4);
  ctx.fillRect(24, 20, 1.4, 1.4);
}

export class SpriteAtlas {
  private readonly tileSprites: Map<TileType, HTMLCanvasElement> = new Map();
  private readonly crackSprites: HTMLCanvasElement[] = [];
  private readonly itemIcons: Map<ItemId, HTMLCanvasElement> = new Map();
  private readonly entitySprites: Map<EntitySpriteKey, HTMLImageElement> = new Map();
  private readonly proceduralEntitySprites: Map<EntitySpriteKey, HTMLCanvasElement> =
    new Map();

  constructor() {
    const tiles: TileType[] = [
      TileType.Air,
      TileType.Grass,
      TileType.Dirt,
      TileType.Stone,
      TileType.Wood,
      TileType.TreeTrunk,
      TileType.TreeLeaves,
      TileType.CopperOre,
      TileType.IronOre,
      TileType.Workbench,
      TileType.Torch,
      TileType.Platform,
      TileType.MushroomTile,
      TileType.CorruptGrass,
      TileType.Ebonstone,
      TileType.DemoniteOre,
      TileType.LifeCrystal,
      TileType.ChestTile,
      TileType.DoorClosed,
      TileType.DoorOpen,
      TileType.Ash,
      TileType.Hellstone,
      TileType.ObsidianBrick,
      TileType.LavaTile,
      TileType.StorageChest,
      TileType.DungeonBrick,
      TileType.MythrilOre,
      TileType.AdamantiteOre,
      TileType.SnowBlock,
      TileType.IceBlock,
      TileType.SandBlock,
      TileType.SandstoneBlock,
      TileType.JungleGrass,
      TileType.MudBlock,
      TileType.CloudBlock,
      TileType.SunplateBlock,
      TileType.Campfire,
      TileType.GoldOre,
      TileType.GemOre,
      TileType.GlowingMushroomGrass,
      TileType.GlowingMushroom,
      TileType.Cobweb,
      TileType.CavePot,
      TileType.HardenedSandstone,
      TileType.FrozenIceBrick,
      TileType.HiveBlock,
      TileType.CursedEbonstone,
      TileType.Coral,
      TileType.Seashell,
      TileType.PalmTrunk,
      TileType.PalmLeaves,
      TileType.PressurePlate,
      TileType.DartTrap,
      TileType.BoulderBlock,
      TileType.Explosives,
      TileType.Pearlgrass,
      TileType.Pearlstone,
      TileType.Pearlsand,
      TileType.CrystalShardBlock,
      TileType.Furnace,
      TileType.IronAnvil,
      TileType.MythrilAnvil,
      TileType.AlchemyTable,
      // v2.17.0 Jungle Temple & Aether Shimmer landmark blocks.
      TileType.LihzahrdBrick,
      TileType.TempleDoorLocked,
      TileType.TempleDoorOpen,
      TileType.LihzahrdAltar,
      TileType.ShimmerLiquid,
      // v2.18.0 interactive furniture.
      TileType.Bed,
      // v2.19.0 traversal blocks.
      TileType.Rope,
      TileType.MinecartTrack,
      // v2.21.0 living ecology landmarks.
      TileType.LivingWood,
      TileType.HoneyTile,
      TileType.Sunflower,
      // v2.22.0 wiring, mechanisms & the Crimson.
      TileType.Lever,
      TileType.SlimeStatue,
      TileType.HeartStatue,
      TileType.Teleporter,
      TileType.CrimsonGrass,
      TileType.Crimstone,
      TileType.CrimtaneOre,
      // v2.23.0 herb farming.
      TileType.PlanterBox,
      TileType.HerbCrop,
      // v2.26.0 chairs, arena buff furniture, personal storage, displays & banners.
      TileType.Chair,
      TileType.HeartLantern,
      TileType.StarInABottle,
      TileType.BastStatue,
      TileType.PiggyBank,
      TileType.Safe,
      TileType.VoidVault,
      TileType.WeaponRack,
      TileType.Mannequin,
      TileType.EnemyBanner,
      // v2.27.0 meteorite & eternia crystal stand.
      TileType.Meteorite,
      TileType.EterniaCrystalStand,
      // v2.28.0 marble/granite, shadow chest, sword shrine, loom, terrarium, liquid blocks & pumps.
      TileType.MarbleBlock,
      TileType.GraniteBlock,
      TileType.ShadowChest,
      TileType.EnchantedSwordShrine,
      TileType.Loom,
      TileType.Terrarium,
      TileType.HoneyBlock,
      TileType.CrispyHoneyBlock,
      TileType.AetheriumBlock,
      TileType.InletPump,
      TileType.OutletPump,
      // v2.29.0 colored torches.
      TileType.IceTorch,
      TileType.CorruptTorch,
      TileType.HallowedTorch,
      TileType.DemonTorch,
    ];
    for (const tile of tiles) {
      this.tileSprites.set(tile, this.paintTile(tile));
    }
    for (let stage = 0; stage < 4; stage += 1) {
      this.crackSprites.push(this.paintCrack(stage));
    }
    // The dungeon guardian has no external asset: bake his hooded pixel art
    // directly from the same offscreen-canvas pipeline as the terrain sprites.
    this.proceduralEntitySprites.set('old_man', this.paintOldManSprite());
    this.loadExternalSprites();
  }

  getEntitySprite(key: EntitySpriteKey): HTMLImageElement | null {
    const image = this.entitySprites.get(key);
    if (!image || !image.complete || image.naturalWidth <= 0) {
      return null;
    }
    return image;
  }

  getEntitySpriteCanvas(key: EntitySpriteKey): HTMLCanvasElement | null {
    return this.proceduralEntitySprites.get(key) ?? null;
  }

  getTileSprite(tile: TileType): HTMLCanvasElement | null {
    if (tile === TileType.Air) {
      return null;
    }
    return this.tileSprites.get(tile) ?? null;
  }

  getCrackSprite(stage: number): HTMLCanvasElement | null {
    if (!Number.isFinite(stage) || stage < 0 || stage >= 4) {
      return null;
    }
    return this.crackSprites[Math.floor(stage)] ?? null;
  }

  getItemIcon(itemId: ItemId): HTMLCanvasElement {
    const cached = this.itemIcons.get(itemId);
    if (cached) {
      return cached;
    }
    if (EXPERT_FISHING_HERBS_V2230_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2230ExpertFishingHerbItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (WIRING_CRIMSON_V2220_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2220WiringCrimsonItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (ECOLOGY_V2210_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2210EcologyItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (LOADOUT_V2200_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2200LoadoutItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (TRAVERSAL_V2190_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2190TraversalItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (COMBAT_FURNITURE_V2180_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2180CombatFurnitureItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (TEMPLE_SHIMMER_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2170LandmarkItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (HALLOW_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2160HallowItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (SANDBOX_TRAP_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2150SandboxItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (EXTRA_BOSS_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2130ExtraBossItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    if (OCEAN_ITEM_ICONS.has(itemId)) {
      const { canvas, ctx } = createCanvas();
      this.paintV2120OceanItemIcon(ctx, itemId);
      this.itemIcons.set(itemId, canvas);
      return canvas;
    }
    const v180Icon = this.paintV180ItemIcon(itemId);
    if (v180Icon) {
      this.itemIcons.set(itemId, v180Icon);
      return v180Icon;
    }
    const v290Icon = this.paintV290ItemIcon(itemId);
    if (v290Icon) {
      this.itemIcons.set(itemId, v290Icon);
      return v290Icon;
    }
    const eventDropIcon = this.paintV2110EventItemIcon(itemId);
    if (eventDropIcon) {
      this.itemIcons.set(itemId, eventDropIcon);
      return eventDropIcon;
    }
    const v140Icon = this.paintV140ItemIcon(itemId);
    if (v140Icon) {
      this.itemIcons.set(itemId, v140Icon);
      return v140Icon;
    }
    const v130Icon = this.paintV130ItemIcon(itemId);
    if (v130Icon) {
      this.itemIcons.set(itemId, v130Icon);
      return v130Icon;
    }
    const v120Icon = this.paintV120ItemIcon(itemId);
    if (v120Icon) {
      this.itemIcons.set(itemId, v120Icon);
      return v120Icon;
    }
    const hdWeapon = this.paintHighTierWeaponIcon(itemId);
    if (hdWeapon) {
      this.itemIcons.set(itemId, hdWeapon);
      return hdWeapon;
    }
    const slimeReward = this.paintSlimeRewardIcon(itemId);
    if (slimeReward) {
      this.itemIcons.set(itemId, slimeReward);
      return slimeReward;
    }
    const dungeonIcon = this.paintDungeonItemIcon(itemId);
    if (dungeonIcon) {
      this.itemIcons.set(itemId, dungeonIcon);
      return dungeonIcon;
    }
    const fishingIcon = this.paintFishingItemIcon(itemId);
    if (fishingIcon) {
      this.itemIcons.set(itemId, fishingIcon);
      return fishingIcon;
    }
    const hardmodeIcon = this.paintHardmodeItemIcon(itemId);
    if (hardmodeIcon) {
      this.itemIcons.set(itemId, hardmodeIcon);
      return hardmodeIcon;
    }
    if (DETAILED_ITEM_ICONS.has(itemId)) {
      const icon = this.paintItemIcon(itemId);
      this.itemIcons.set(itemId, icon);
      return icon;
    }
    const item = ITEMS[itemId];
    const tileType = item.tileType;
    if (tileType !== undefined) {
      const tileSprite = this.getTileSprite(tileType);
      if (tileSprite) {
        return tileSprite;
      }
    }
    const icon = this.paintItemIcon(itemId);
    this.itemIcons.set(itemId, icon);
    return icon;
  }

  /**
   * 32x32 v1.2.0 HD icons for the summoner staves, the pygmy necklace and the
   * four floating-crystal biome pylons.
   */
  private paintV120ItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'slime_staff' &&
      itemId !== 'optic_staff' &&
      itemId !== 'stardust_dragon_staff' &&
      itemId !== 'pygmy_necklace' &&
      itemId !== 'forest_pylon' &&
      itemId !== 'snow_pylon' &&
      itemId !== 'desert_pylon' &&
      itemId !== 'jungle_pylon'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'slime_staff') {
      // Warm lacquered wooden shaft running bottom-left to upper-right.
      for (let i = 0; i < 17; i += 1) {
        const x = 7 + i;
        const y = 28 - i;
        ctx.fillStyle = '#3f2a16';
        ctx.fillRect(x, y, 3, 3);
        ctx.fillStyle = i % 3 === 0 ? '#c27c34' : '#8a5a2b';
        ctx.fillRect(x + 1, y + 1, 2, 2);
        if (i % 4 === 0) {
          ctx.fillStyle = '#e8c08a';
          ctx.fillRect(x + 1, y + 1, 1, 1);
        }
      }
      // Slim cyan wrap beneath the orb.
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(19, 13, 5, 3);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(20, 13, 2, 1);
      // Soft orb halo.
      const halo = ctx.createRadialGradient(22, 8, 1, 22, 8, 12);
      halo.addColorStop(0, 'rgba(236, 254, 255, 0.68)');
      halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.34)');
      halo.addColorStop(1, 'rgba(2, 132, 199, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(22, 8, 12, 0, Math.PI * 2);
      ctx.fill();
      // Glossy slime orb.
      const orb = ctx.createRadialGradient(19.5, 5.5, 1, 22, 8, 7.5);
      orb.addColorStop(0, '#ecfeff');
      orb.addColorStop(0.3, '#7dd3fc');
      orb.addColorStop(0.72, '#38bdf8');
      orb.addColorStop(1, '#0369a1');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(22, 8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#075985';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Cute eyes and a tiny slime smile.
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(19.6, 8.2, 1.25, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(24.2, 8.2, 1.25, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(19, 7, 1, 1);
      ctx.fillRect(23, 7, 1, 1);
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(21, 10, 2, 1);
      // Glossy highlight and sparkle.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(19.4, 5.2, 2.2, 1.2, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(28, 2, 2, 1);
      ctx.fillRect(28, 1, 1, 3);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
      ctx.fillRect(26, 4, 1, 1);
      return canvas;
    }

    if (itemId === 'optic_staff') {
      // Dark-silver mechanical shaft with bolted bands.
      for (let i = 0; i < 17; i += 1) {
        const x = 6 + i;
        const y = 28 - i;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x, y, 4, 4);
        ctx.fillStyle = i % 4 === 0 ? '#64748b' : '#334155';
        ctx.fillRect(x + 1, y + 1, 2, 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x + 1, y + 1, 1, 1);
        if (i % 5 === 2) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(x, y + 1, 4, 1);
        }
      }
      // Twin mechanical armature and eye sockets.
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(16, 6, 14, 5);
      ctx.fillRect(15, 9, 3, 3);
      ctx.fillStyle = '#475569';
      ctx.fillRect(17, 7, 12, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(17, 7, 10, 1);
      // Retinazer (crimson) glow.
      const redHalo = ctx.createRadialGradient(20, 7, 1, 20, 7, 9);
      redHalo.addColorStop(0, 'rgba(255, 228, 230, 0.75)');
      redHalo.addColorStop(0.55, 'rgba(239, 68, 68, 0.35)');
      redHalo.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = redHalo;
      ctx.beginPath();
      ctx.arc(20, 7, 9, 0, Math.PI * 2);
      ctx.fill();
      const red = ctx.createRadialGradient(18.8, 5.3, 0.5, 20, 7, 5);
      red.addColorStop(0, '#fff1f2');
      red.addColorStop(0.42, '#ef4444');
      red.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.arc(20, 7, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(19, 5, 2, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(18.5, 4.6, 2, 1);
      // Spazmatism (green) glow.
      const greenHalo = ctx.createRadialGradient(27, 12, 1, 27, 12, 8);
      greenHalo.addColorStop(0, 'rgba(240, 253, 244, 0.7)');
      greenHalo.addColorStop(0.55, 'rgba(74, 222, 128, 0.32)');
      greenHalo.addColorStop(1, 'rgba(20, 83, 45, 0)');
      ctx.fillStyle = greenHalo;
      ctx.beginPath();
      ctx.arc(27, 12, 8, 0, Math.PI * 2);
      ctx.fill();
      const green = ctx.createRadialGradient(25.8, 10.4, 0.5, 27, 12, 4.4);
      green.addColorStop(0, '#f0fdf4');
      green.addColorStop(0.42, '#4ade80');
      green.addColorStop(1, '#14532d');
      ctx.fillStyle = green;
      ctx.beginPath();
      ctx.arc(27, 12, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#052e16';
      ctx.fillRect(26, 10, 2, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(25.6, 9.6, 2, 1);
      // Silver connector and a small energy electrode.
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(22, 10, 5, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(12, 16, 2, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(12, 16, 1, 1);
      return canvas;
    }

    if (itemId === 'stardust_dragon_staff') {
      // Celestial cyan shaft with golden rings.
      for (let i = 0; i < 17; i += 1) {
        const x = 6 + i;
        const y = 28 - i;
        ctx.fillStyle = '#083344';
        ctx.fillRect(x, y, 4, 4);
        ctx.fillStyle = i % 4 === 0 ? '#fbbf24' : '#0891b2';
        ctx.fillRect(x + 1, y + 1, 2, 2);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(x + 1, y + 1, 1, 1);
      }
      // Starlight halo behind the crest.
      const halo = ctx.createRadialGradient(21, 7, 2, 21, 7, 14);
      halo.addColorStop(0, 'rgba(236, 254, 255, 0.4)');
      halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.2)');
      halo.addColorStop(0.8, 'rgba(253, 224, 71, 0.12)');
      halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(21, 7, 14, 0, Math.PI * 2);
      ctx.fill();
      // Golden halo ring.
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(21, 7, 10.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.7)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(21, 7, 12, 0.3, Math.PI * 1.55);
      ctx.stroke();
      // Coiled golden dragon crest.
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(13, 12);
      ctx.quadraticCurveTo(17, 2, 25, 5);
      ctx.stroke();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(13, 12);
      ctx.quadraticCurveTo(17, 3, 25, 5);
      ctx.stroke();
      // Dragon head facing right with swept horns.
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(20, 2);
      ctx.lineTo(28, 3);
      ctx.lineTo(29, 7);
      ctx.lineTo(25, 10);
      ctx.lineTo(20, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(20, 3);
      ctx.lineTo(27, 4);
      ctx.lineTo(27.6, 7);
      ctx.lineTo(24.5, 9);
      ctx.lineTo(20.4, 7.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(21, 4);
      ctx.lineTo(25, 4.6);
      ctx.lineTo(23, 6.2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(22, 2.5);
      ctx.lineTo(19, -0.5);
      ctx.moveTo(25, 2.8);
      ctx.lineTo(24, -1);
      ctx.stroke();
      // Cyan dragon eye and fang.
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(24, 5, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(24, 5, 1, 1);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(26, 8, 2, 1);
      // Starlight sparks around the crest.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 3, 2, 1);
      ctx.fillRect(8, 2, 1, 3);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(30, 12, 1, 3);
      ctx.fillRect(29, 13, 3, 1);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(14, 18, 1, 1);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.fillRect(11, 20, 1, 1);
      return canvas;
    }

    if (itemId === 'pygmy_necklace') {
      // Jade pendant aura.
      const glow = ctx.createRadialGradient(16, 24, 1, 16, 24, 12);
      glow.addColorStop(0, 'rgba(220, 252, 231, 0.6)');
      glow.addColorStop(0.5, 'rgba(34, 197, 94, 0.28)');
      glow.addColorStop(1, 'rgba(20, 83, 45, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(16, 24, 12, 0, Math.PI * 2);
      ctx.fill();
      // Braided tribal cord.
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(16, 8, 12, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(16, 8, 12, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      // Alternating golden and emerald beads along the cord.
      for (let i = 0; i <= 12; i += 1) {
        const angle = Math.PI * (0.12 + (0.76 * i) / 12);
        const bx = 16 + Math.cos(angle) * 12;
        const by = 8 + Math.sin(angle) * 12;
        const isEmerald = i % 2 === 1;
        ctx.fillStyle = isEmerald ? '#166534' : '#92400e';
        ctx.beginPath();
        ctx.arc(bx, by, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isEmerald ? '#4ade80' : '#facc15';
        ctx.beginPath();
        ctx.arc(bx - 0.4, by - 0.4, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fefce8';
        ctx.fillRect(bx - 1, by - 1, 1, 1);
      }
      // Golden hanger and tribal side fangs.
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(15, 19, 2, 3);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(15, 19, 1, 2);
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(10, 22);
      ctx.lineTo(13, 23);
      ctx.lineTo(12, 26);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(22, 22);
      ctx.lineTo(19, 23);
      ctx.lineTo(20, 26);
      ctx.closePath();
      ctx.fill();
      // Faceted glowing jade pendant.
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.moveTo(16, 19);
      ctx.lineTo(21, 24);
      ctx.lineTo(16, 30);
      ctx.lineTo(11, 24);
      ctx.closePath();
      ctx.fill();
      const jade = ctx.createLinearGradient(11, 19, 21, 30);
      jade.addColorStop(0, '#bbf7d0');
      jade.addColorStop(0.4, '#4ade80');
      jade.addColorStop(1, '#15803d');
      ctx.fillStyle = jade;
      ctx.beginPath();
      ctx.moveTo(16, 20);
      ctx.lineTo(20, 24);
      ctx.lineTo(16, 29);
      ctx.lineTo(12, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(16, 20);
      ctx.lineTo(20, 24);
      ctx.lineTo(16, 29);
      ctx.lineTo(12, 24);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(16, 21);
      ctx.lineTo(18, 24);
      ctx.lineTo(16, 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ecfccb';
      ctx.fillRect(16, 25, 1, 2);
      return canvas;
    }

    // The four biome pylons share an ornate pedestal but keep their own
    // floating faceted crystal colour and glow.
    const pylonStyles: Record<
      'forest_pylon' | 'snow_pylon' | 'desert_pylon' | 'jungle_pylon',
      { color: string; light: string; bright: string; glow: string }
    > = {
      forest_pylon: {
        color: '#22c55e',
        light: '#86efac',
        bright: '#dcfce7',
        glow: 'rgba(34, 197, 94, 0.34)',
      },
      snow_pylon: {
        color: '#38bdf8',
        light: '#7dd3fc',
        bright: '#e0f2fe',
        glow: 'rgba(56, 189, 248, 0.34)',
      },
      desert_pylon: {
        color: '#f59e0b',
        light: '#fbbf24',
        bright: '#fef3c7',
        glow: 'rgba(245, 158, 11, 0.34)',
      },
      jungle_pylon: {
        color: '#84cc16',
        light: '#bef264',
        bright: '#ecfccb',
        glow: 'rgba(132, 204, 22, 0.34)',
      },
    };
    const style = pylonStyles[itemId];
    // Crystal halo.
    const crystalGlow = ctx.createRadialGradient(16, 7, 1, 16, 7, 14);
    crystalGlow.addColorStop(0, style.bright);
    crystalGlow.addColorStop(0.35, style.glow);
    crystalGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = crystalGlow;
    ctx.beginPath();
    ctx.arc(16, 7, 14, 0, Math.PI * 2);
    ctx.fill();
    // Carved stone pedestal: wide foot, stepped plinth and runed column.
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(16, 29.5, 12, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 26, 26, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 26, 24, 3);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(5, 26, 22, 1);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, 23, 20, 3);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(7, 23, 18, 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(8, 23, 16, 1);
    const column = ctx.createLinearGradient(11, 13, 21, 24);
    column.addColorStop(0, '#94a3b8');
    column.addColorStop(0.45, '#64748b');
    column.addColorStop(1, '#334155');
    ctx.fillStyle = column;
    ctx.fillRect(12, 13, 8, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(12, 13, 2, 10);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(19, 13, 1, 10);
    // Golden rune carved into the column.
    ctx.fillStyle = style.light;
    ctx.fillRect(15, 16, 2, 5);
    ctx.fillRect(13, 17, 2, 1);
    ctx.fillRect(17, 19, 2, 1);
    ctx.fillStyle = style.bright;
    ctx.fillRect(15, 16, 1, 1);
    // Ornate capital the crystal floats above.
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(9, 11, 14, 3);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(10, 11, 12, 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(11, 11, 10, 1);
    ctx.fillStyle = style.color;
    ctx.fillRect(14, 11, 4, 1);
    // Floating faceted crystal.
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(23, 7);
    ctx.lineTo(16, 15);
    ctx.lineTo(9, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = style.bright;
    ctx.beginPath();
    ctx.moveTo(16, 1);
    ctx.lineTo(15, 7);
    ctx.lineTo(10, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = style.light;
    ctx.beginPath();
    ctx.moveTo(16, 1);
    ctx.lineTo(22, 7);
    ctx.lineTo(16, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.moveTo(16, 8);
    ctx.lineTo(22, 7);
    ctx.lineTo(16, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(23, 7);
    ctx.lineTo(16, 15);
    ctx.lineTo(9, 7);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = style.bright;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(16, 1);
    ctx.lineTo(16, 14);
    ctx.stroke();
    // Crisp sparkles orbiting the crystal.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, 3, 2, 1);
    ctx.fillRect(7, 2, 1, 3);
    ctx.fillStyle = style.bright;
    ctx.fillRect(25, 9, 1, 2);
    ctx.fillRect(24, 10, 3, 1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillRect(12, 4, 1, 1);
    return canvas;
  }

  /**
   * 32x32 v1.3.0 HD icons for the sky-island blocks, the Starfury blade, the
   * lucky horseshoe, the expert treasure bag and the three buff potions.
   */
  private paintV130ItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'cloud_block' &&
      itemId !== 'sunplate_block' &&
      itemId !== 'campfire' &&
      itemId !== 'starfury' &&
      itemId !== 'lucky_horseshoe' &&
      itemId !== 'treasure_bag' &&
      itemId !== 'ironskin_potion' &&
      itemId !== 'swiftness_potion' &&
      itemId !== 'regen_potion'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'cloud_block') {
      // Soft contact shadow keeps the fluffy block grounded.
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.beginPath();
      ctx.ellipse(16, 27, 12, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sky-blue underside puffs.
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(8, 20, 6.4, 0, Math.PI * 2);
      ctx.arc(16, 22, 7.4, 0, Math.PI * 2);
      ctx.arc(24, 19, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(7, 15, 7.2, 0, Math.PI * 2);
      ctx.arc(15, 12, 8.6, 0, Math.PI * 2);
      ctx.arc(24, 15, 7.2, 0, Math.PI * 2);
      ctx.fill();
      // Pearl-white crown of cloud fluff.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(8, 13, 6.2, 0, Math.PI * 2);
      ctx.arc(16, 10, 7.2, 0, Math.PI * 2);
      ctx.arc(24, 13, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(3, 12, 26, 6);
      // Crisp rim light and a couple of tiny sparkles.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(16, 10, 6.6, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 8, 2, 1);
      ctx.fillRect(5, 9, 1, 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(25, 8, 2, 1);
      ctx.fillRect(26, 7, 1, 2);
      return canvas;
    }

    if (itemId === 'sunplate_block') {
      // Isometric royal-azure temple brick with beveled faces.
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.fillRect(5, 27, 22, 2);
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(16, 4);
      ctx.lineTo(28, 10);
      ctx.lineTo(16, 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(16, 16);
      ctx.lineTo(16, 27);
      ctx.lineTo(4, 21);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.moveTo(28, 10);
      ctx.lineTo(16, 16);
      ctx.lineTo(16, 27);
      ctx.lineTo(28, 21);
      ctx.closePath();
      ctx.fill();
      // Gold celestial filigree trim along every edge.
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(16, 4);
      ctx.lineTo(28, 10);
      ctx.lineTo(16, 16);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(4, 21);
      ctx.lineTo(16, 27);
      ctx.moveTo(28, 10);
      ctx.lineTo(28, 21);
      ctx.lineTo(16, 27);
      ctx.stroke();
      // Golden sun-disc emblem on the top face.
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(16, 10, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(15, 9, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.fillRect(16 + Math.cos(a) * 5 - 0.6, 10 + Math.sin(a) * 5 - 0.6, 1.2, 1.2);
      }
      // Runed gold band on the visible side faces.
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 15, 2, 5);
      ctx.fillRect(23, 15, 2, 5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(9, 17, 3, 1);
      ctx.fillRect(20, 17, 3, 1);
      return canvas;
    }

    if (itemId === 'campfire') {
      // Crossed charred logs resting on a small ash bed.
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.beginPath();
      ctx.ellipse(16, 28, 12, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 16; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#3f2712' : '#5c3a1d';
        ctx.fillRect(4 + i, 25 - Math.floor(i * 0.45), 2, 4);
        ctx.fillStyle = i % 2 === 0 ? '#5c3a1d' : '#3f2712';
        ctx.fillRect(28 - i, 25 - Math.floor(i * 0.45), 2, 4);
      }
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(5, 23, 3, 2);
      ctx.fillRect(24, 23, 3, 2);
      // Broad orange flame body.
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.quadraticCurveTo(23, 10, 22, 19);
      ctx.quadraticCurveTo(20, 26, 16, 26);
      ctx.quadraticCurveTo(12, 26, 10, 19);
      ctx.quadraticCurveTo(9, 11, 16, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(16, 5);
      ctx.quadraticCurveTo(21, 12, 20, 20);
      ctx.quadraticCurveTo(18, 25, 16, 25);
      ctx.quadraticCurveTo(13, 25, 12, 20);
      ctx.quadraticCurveTo(11, 13, 16, 5);
      ctx.closePath();
      ctx.fill();
      // Golden inner flame and white-hot core.
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(16, 10);
      ctx.quadraticCurveTo(19, 15, 18, 21);
      ctx.quadraticCurveTo(17, 24, 16, 24);
      ctx.quadraticCurveTo(14, 24, 13.6, 21);
      ctx.quadraticCurveTo(13, 16, 16, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(16, 15);
      ctx.quadraticCurveTo(17.5, 18, 17, 22);
      ctx.quadraticCurveTo(16, 24, 15.4, 21.5);
      ctx.quadraticCurveTo(15, 18, 16, 15);
      ctx.closePath();
      ctx.fill();
      // Rising embers.
      ctx.fillStyle = '#fde047';
      ctx.fillRect(9, 7, 1.4, 1.4);
      ctx.fillRect(22, 9, 1.2, 1.2);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(12, 3, 1, 1);
      ctx.fillRect(25, 5, 1, 1);
      return canvas;
    }

    if (itemId === 'starfury') {
      // Magenta-gold cosmic halo behind the blade.
      const halo = ctx.createRadialGradient(18, 14, 2, 18, 14, 17);
      halo.addColorStop(0, 'rgba(253, 240, 138, 0.62)');
      halo.addColorStop(0.45, 'rgba(244, 114, 182, 0.38)');
      halo.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(18, 14, 17, 0, Math.PI * 2);
      ctx.fill();
      // Winged magenta-gold star blade sweeping bottom-left to upper-right.
      const bladeGrad = ctx.createLinearGradient(7, 26, 27, 5);
      bladeGrad.addColorStop(0, '#9d174d');
      bladeGrad.addColorStop(0.55, '#f472b6');
      bladeGrad.addColorStop(1, '#fde047');
      ctx.fillStyle = bladeGrad;
      ctx.beginPath();
      ctx.moveTo(7, 26);
      ctx.lineTo(25, 7);
      ctx.lineTo(28, 4);
      ctx.lineTo(27, 9);
      ctx.lineTo(10, 28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(9, 26);
      ctx.lineTo(26, 8);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(25, 6, 1, 3);
      // Swept gold-and-pink wings around the crossguard.
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(7, 18);
      ctx.lineTo(15, 21);
      ctx.lineTo(13, 25);
      ctx.lineTo(5, 22);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(13, 13);
      ctx.lineTo(20, 17);
      ctx.lineTo(17, 21);
      ctx.lineTo(10, 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.moveTo(8, 19);
      ctx.lineTo(13, 22);
      ctx.lineTo(11, 24);
      ctx.lineTo(6, 21);
      ctx.closePath();
      ctx.fill();
      // Glowing star pommel and cosmic sparkles.
      drawIconSparkle(ctx, 7, 26, 4.2, '#fde047');
      drawIconSparkle(ctx, 7, 26, 2.2, '#ffffff');
      drawIconSparkle(ctx, 27, 5, 3.4, '#ffffff');
      drawIconSparkle(ctx, 22, 13, 2.2, '#fef08a');
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(4, 8, 1.4, 1.4);
      ctx.fillRect(29, 17, 1.2, 1.2);
      return canvas;
    }

    if (itemId === 'lucky_horseshoe') {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
      ctx.beginPath();
      ctx.arc(16, 17, 15, 0, Math.PI * 2);
      ctx.fill();
      // Dark bronze outline then a bright golden horseshoe body.
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(16, 17, 8.5, Math.PI * 1.84, Math.PI * 1.16, false);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.arc(16, 17, 8.5, Math.PI * 1.84, Math.PI * 1.16, false);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(16, 17, 8.5, Math.PI * 1.88, Math.PI * 1.12, false);
      ctx.stroke();
      // Rounded arm tips with dark nail holes and bevel highlights.
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(9.4, 9.8, 4.2, 0, Math.PI * 2);
      ctx.arc(22.6, 9.8, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(9.4, 10, 1.1, 0, Math.PI * 2);
      ctx.arc(22.6, 10, 1.1, 0, Math.PI * 2);
      ctx.arc(8.4, 18, 1.1, 0, Math.PI * 2);
      ctx.arc(23.6, 18, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 7, 2, 1);
      ctx.fillRect(21, 7, 2, 1);
      drawIconSparkle(ctx, 26, 7, 4, '#ffffff');
      drawIconSparkle(ctx, 26, 7, 2.2, '#fef08a');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(11, 23, 1, 1);
      ctx.fillRect(20, 23, 1, 1);
      return canvas;
    }

    if (itemId === 'treasure_bag') {
      // Violet expert-mode aura.
      const aura = ctx.createRadialGradient(16, 18, 2, 16, 18, 17);
      aura.addColorStop(0, 'rgba(168, 85, 247, 0.54)');
      aura.addColorStop(0.6, 'rgba(126, 34, 206, 0.22)');
      aura.addColorStop(1, 'rgba(88, 28, 135, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(16, 18, 17, 0, Math.PI * 2);
      ctx.fill();
      // Plump purple sack with a cinched neck.
      const bag = ctx.createLinearGradient(7, 10, 24, 28);
      bag.addColorStop(0, '#c084fc');
      bag.addColorStop(0.45, '#a855f7');
      bag.addColorStop(1, '#6b21a8');
      ctx.fillStyle = bag;
      ctx.beginPath();
      ctx.moveTo(11, 10);
      ctx.quadraticCurveTo(4, 15, 6, 22);
      ctx.quadraticCurveTo(8, 29, 16, 29);
      ctx.quadraticCurveTo(24, 29, 26, 22);
      ctx.quadraticCurveTo(28, 15, 21, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#581c87';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Gold drawstring and tied bow.
      ctx.fillStyle = '#facc15';
      ctx.fillRect(10, 11, 12, 2.6);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(10, 11, 12, 1);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(12, 9, 3.2, 0.2, Math.PI * 1.55);
      ctx.arc(20, 9, 3.2, Math.PI * 1.45, Math.PI * 2.8);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(16, 9, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15, 8, 1, 1);
      // Gold seam and star clasp.
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(9, 20);
      ctx.quadraticCurveTo(16, 23, 23, 20);
      ctx.stroke();
      drawIconSparkle(ctx, 16, 20, 3.4, '#facc15');
      drawIconSparkle(ctx, 16, 20, 1.7, '#ffffff');
      drawIconSparkle(ctx, 27, 8, 3, '#fde047');
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(4, 15, 1.4, 1.4);
      ctx.fillRect(27, 24, 1.2, 1.2);
      return canvas;
    }

    // The three buff potions share a glass flask silhouette but keep their
    // own liquid colour and bottle shape.
    const isRegen = itemId === 'regen_potion';
    if (isRegen) {
      // Heart-shaped ruby-rose flask.
      const heart = (): void => {
        ctx.beginPath();
        ctx.moveTo(16, 29);
        ctx.bezierCurveTo(8, 23, 4, 17, 7, 12);
        ctx.bezierCurveTo(10, 7, 15, 9, 16, 13);
        ctx.bezierCurveTo(17, 9, 22, 7, 25, 12);
        ctx.bezierCurveTo(28, 17, 24, 23, 16, 29);
        ctx.closePath();
      };
      heart();
      const liquid = ctx.createLinearGradient(8, 12, 24, 28);
      liquid.addColorStop(0, '#fda4af');
      liquid.addColorStop(0.45, '#f43f5e');
      liquid.addColorStop(1, '#9f1239');
      ctx.fillStyle = liquid;
      ctx.fill();
      heart();
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Neck, glass collar and cork stopper.
      ctx.fillStyle = 'rgba(255, 241, 242, 0.72)';
      ctx.fillRect(13, 6, 6, 7);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(14, 8, 4, 5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(12, 5, 8, 1.4);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(13, 2, 6, 4);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(13, 2, 6, 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(14, 3, 2, 1);
      // Shine and bubbles.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(11, 15, 2.2, 3.4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecdd3';
      ctx.beginPath();
      ctx.arc(13, 23, 1.3, 0, Math.PI * 2);
      ctx.arc(20, 19, 1, 0, Math.PI * 2);
      ctx.arc(18, 25, 0.9, 0, Math.PI * 2);
      ctx.fill();
      drawIconSparkle(ctx, 25, 11, 2.6, '#ffffff');
      return canvas;
    }

    const isSwiftness = itemId === 'swiftness_potion';
    const liquidTop = isSwiftness ? '#bbf7d0' : '#fef08a';
    const liquidMid = isSwiftness ? '#4ade80' : '#eab308';
    const liquidBottom = isSwiftness ? '#15803d' : '#a16207';
    const glow = isSwiftness ? 'rgba(74, 222, 128, 0.42)' : 'rgba(234, 179, 8, 0.42)';
    const halo = ctx.createRadialGradient(16, 19, 2, 16, 19, 15);
    halo.addColorStop(0, glow);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(16, 19, 15, 0, Math.PI * 2);
    ctx.fill();
    // Round glass body with a clipped liquid fill.
    ctx.save();
    ctx.beginPath();
    ctx.arc(16, 20, 9, 0, Math.PI * 2);
    ctx.clip();
    const liquid = ctx.createLinearGradient(8, 13, 24, 29);
    liquid.addColorStop(0, liquidTop);
    liquid.addColorStop(0.5, liquidMid);
    liquid.addColorStop(1, liquidBottom);
    ctx.fillStyle = liquid;
    ctx.fillRect(6, 14, 20, 16);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(8, 15, 16, 2);
    ctx.fillStyle = liquidTop;
    ctx.beginPath();
    ctx.arc(12.5, 23, 1.5, 0, Math.PI * 2);
    ctx.arc(19, 18, 1.1, 0, Math.PI * 2);
    ctx.arc(20.5, 24.5, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(16, 20, 9, 0, Math.PI * 2);
    ctx.stroke();
    // Neck and cork.
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.fillRect(12, 8, 8, 6);
    ctx.fillStyle = liquidMid;
    ctx.fillRect(13, 10, 6, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(11, 7, 10, 1.5);
    ctx.fillStyle = '#a16207';
    ctx.fillRect(13, 3, 6, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(13, 3, 6, 1);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(14, 4, 2, 1);
    // Bottle shine.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.beginPath();
    ctx.ellipse(11, 17, 2, 3.2, -0.45, 0, Math.PI * 2);
    ctx.fill();
    drawIconSparkle(ctx, 25, 13, 2.6, isSwiftness ? '#dcfce7' : '#fef9c3');
    return canvas;
  }

  /**
   * 32x32 v1.4.0 HD icons for the Lunar Event summon medallion, the four
   * celestial fragments and the four pillar weapons.
   */
  private paintV140ItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'cultist_medallion' &&
      itemId !== 'solar_fragment' &&
      itemId !== 'vortex_fragment' &&
      itemId !== 'nebula_fragment' &&
      itemId !== 'stardust_fragment' &&
      itemId !== 'solar_eruption' &&
      itemId !== 'vortex_beater' &&
      itemId !== 'nebula_arcanum' &&
      itemId !== 'phantasm'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);
    const TAU = Math.PI * 2;

    // Shared faceted crystal shard painter used by the four celestial fragments.
    const paintShard = (
      glowColor: string,
      midColor: string,
      lightColor: string,
      deepColor: string,
      rayCount: number,
    ): void => {
      const halo = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
      halo.addColorStop(0, lightColor);
      halo.addColorStop(0.34, midColor);
      halo.addColorStop(0.72, glowColor);
      halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);
      ctx.globalAlpha = 1;

      // Flaring corona rays behind the jagged shard.
      ctx.strokeStyle = lightColor;
      ctx.lineWidth = 1;
      for (let i = 0; i < rayCount; i += 1) {
        const angle = (i / rayCount) * TAU + 0.22;
        const inner = 10 + (i % 3) * 1.2;
        const outer = inner + 3.5 + (i % 2) * 2.4;
        ctx.globalAlpha = i % 2 === 0 ? 0.72 : 0.42;
        ctx.beginPath();
        ctx.moveTo(16 + Math.cos(angle) * inner, 16 + Math.sin(angle) * inner);
        ctx.lineTo(16 + Math.cos(angle) * outer, 16 + Math.sin(angle) * outer);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Main jagged crystal body.
      const body = ctx.createLinearGradient(10, 4, 23, 29);
      body.addColorStop(0, lightColor);
      body.addColorStop(0.42, midColor);
      body.addColorStop(0.78, glowColor);
      body.addColorStop(1, deepColor);
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.lineTo(22, 9);
      ctx.lineTo(20, 15);
      ctx.lineTo(24, 21);
      ctx.lineTo(17, 30);
      ctx.lineTo(12, 25);
      ctx.lineTo(10, 16);
      ctx.lineTo(12, 9);
      ctx.closePath();
      ctx.fill();

      // Bright left facet.
      ctx.fillStyle = lightColor;
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.lineTo(22, 9);
      ctx.lineTo(16, 17);
      ctx.lineTo(12, 9);
      ctx.closePath();
      ctx.fill();

      // Deep right facet.
      ctx.fillStyle = deepColor;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(22, 9);
      ctx.lineTo(24, 21);
      ctx.lineTo(17, 30);
      ctx.lineTo(16, 17);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Inner incandescent core and crisp rim highlight.
      const core = ctx.createRadialGradient(15, 14, 0.5, 15, 14, 5.5);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.5, lightColor);
      core.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(15, 14, 5.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(13, 9.6);
      ctx.lineTo(16, 3.4);
      ctx.lineTo(20.4, 8.6);
      ctx.stroke();
      drawIconSparkle(ctx, 25, 6, 2.8, lightColor);
      drawIconSparkle(ctx, 7, 23, 2.2, '#ffffff');
    };

    if (itemId === 'cultist_medallion') {
      // Ancient celestial halo behind the tablet.
      const halo = ctx.createRadialGradient(16, 15, 1, 16, 15, 16);
      halo.addColorStop(0, 'rgba(56, 189, 248, 0.62)');
      halo.addColorStop(0.5, 'rgba(37, 99, 235, 0.3)');
      halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Chamfered ancient tablet silhouette.
      ctx.fillStyle = '#0b1220';
      ctx.beginPath();
      ctx.moveTo(8, 3);
      ctx.lineTo(24, 3);
      ctx.lineTo(24, 26);
      ctx.lineTo(16, 30);
      ctx.lineTo(8, 26);
      ctx.closePath();
      ctx.fill();

      // Gold outer frame.
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(9, 4);
      ctx.lineTo(23, 4);
      ctx.lineTo(23, 25);
      ctx.lineTo(16, 28.5);
      ctx.lineTo(9, 25);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(9, 4, 2, 21);
      ctx.fillRect(9, 4, 14, 2);
      ctx.fillRect(21, 4, 2, 21);
      ctx.fillRect(11, 23, 10, 2);

      // Deep lapis lazuli tablet face.
      const lapis = ctx.createLinearGradient(11, 6, 21, 23);
      lapis.addColorStop(0, '#1e3a8a');
      lapis.addColorStop(0.5, '#0c4a6e');
      lapis.addColorStop(1, '#0b1220');
      ctx.fillStyle = lapis;
      ctx.fillRect(11, 6, 10, 17);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.fillRect(11, 6, 10, 1);

      // Glowing sky-gold crescent moon rune.
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 5;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(16, 14.5, 5.2, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.arc(18.4, 12.8, 4.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(14, 10, 1, 1);
      ctx.fillRect(13, 11, 1, 1);
      // Tiny constellation studs.
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(13, 20, 1, 1);
      ctx.fillRect(18, 20, 1, 1);
      ctx.fillRect(16, 22, 1, 1);
      drawIconSparkle(ctx, 25, 8, 3, '#fde047');
      drawIconSparkle(ctx, 26, 8, 1.5, '#ffffff');
      return canvas;
    }

    if (itemId === 'solar_fragment') {
      paintShard('#f97316', '#fb923c', '#fde047', '#9a3412', 12);
      // Extra blazing solar corona tongues.
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i += 1) {
        const angle = -Math.PI * 0.05 + i * 0.5;
        ctx.beginPath();
        ctx.moveTo(16 + Math.cos(angle) * 12, 16 + Math.sin(angle) * 12);
        ctx.lineTo(16 + Math.cos(angle) * 17, 16 + Math.sin(angle) * 17);
        ctx.stroke();
      }
      drawIconSparkle(ctx, 6, 8, 3, '#fde047');
      return canvas;
    }

    if (itemId === 'vortex_fragment') {
      paintShard('#14b8a6', '#2dd4bf', '#99f6e4', '#115e59', 10);
      // Faceted vortex swirl arcs.
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(16, 16, 9.5, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16, 16, 6.5, Math.PI * 1.1, Math.PI * 1.7);
      ctx.stroke();
      drawIconSparkle(ctx, 24, 24, 2.6, '#ccfbf1');
      return canvas;
    }

    if (itemId === 'nebula_fragment') {
      paintShard('#e879f9', '#d946ef', '#f5d0fe', '#701a75', 9);
      // Starry nebula dust specks.
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(8, 9, 1, 1);
      ctx.fillRect(23, 13, 1, 1);
      ctx.fillRect(11, 24, 1, 1);
      ctx.fillRect(21, 26, 1, 1);
      drawIconSparkle(ctx, 6, 6, 3.2, '#f5d0fe');
      drawIconSparkle(ctx, 27, 21, 2.4, '#c084fc');
      return canvas;
    }

    if (itemId === 'stardust_fragment') {
      paintShard('#38bdf8', '#7dd3fc', '#bae6fd', '#075985', 11);
      // Radiant starlight cross flare.
      drawIconSparkle(ctx, 16, 15, 7.5, 'rgba(224, 242, 254, 0.82)');
      drawIconSparkle(ctx, 16, 15, 4.2, '#ffffff');
      drawIconSparkle(ctx, 26, 6, 2.6, '#bae6fd');
      return canvas;
    }

    if (itemId === 'solar_eruption') {
      // Blazing corona behind the segmented spear-whip.
      const halo = ctx.createRadialGradient(19, 13, 1, 19, 13, 16);
      halo.addColorStop(0, 'rgba(254, 240, 138, 0.7)');
      halo.addColorStop(0.45, 'rgba(249, 115, 22, 0.36)');
      halo.addColorStop(1, 'rgba(154, 52, 18, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Segmented molten spear-whip blade from lower-left to upper-right.
      for (let i = 0; i < 10; i += 1) {
        const x = 6 + i * 2.15;
        const y = 26 - i * 2.1;
        const width = 1.1 + (9 - i) * 0.26;
        ctx.fillStyle = i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#fde047' : '#f97316';
        ctx.fillRect(x - width * 0.5, y - width * 0.5, width, width);
        ctx.fillStyle = '#c2410c';
        ctx.fillRect(x - width * 0.5, y + width * 0.35, width, Math.max(0.7, width * 0.3));
      }
      // Spear head.
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(28, 2);
      ctx.lineTo(23, 8.5);
      ctx.lineTo(27, 8);
      ctx.closePath();
      ctx.fill();
      // Dark wrapped grip and gold guard.
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(9, 23);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, 25);
      ctx.lineTo(11, 22);
      ctx.stroke();
      // Licking flame tongues and embers.
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, 20);
      ctx.quadraticCurveTo(10, 17, 12, 12);
      ctx.quadraticCurveTo(14, 16, 16, 17);
      ctx.stroke();
      drawIconSparkle(ctx, 24, 6, 4, '#fef08a');
      drawIconSparkle(ctx, 24, 6, 2, '#ffffff');
      drawIconSparkle(ctx, 9, 23, 2.6, '#fdba74');
      return canvas;
    }

    if (itemId === 'vortex_beater') {
      // Teal energy bloom around the muzzle.
      const halo = ctx.createRadialGradient(26, 14, 1, 26, 14, 12);
      halo.addColorStop(0, 'rgba(94, 234, 212, 0.7)');
      halo.addColorStop(0.5, 'rgba(20, 184, 166, 0.28)');
      halo.addColorStop(1, 'rgba(13, 148, 136, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Sci-fi rifle body.
      const body = ctx.createLinearGradient(4, 11, 4, 20);
      body.addColorStop(0, '#134e4a');
      body.addColorStop(0.5, '#0f766e');
      body.addColorStop(1, '#042f2e');
      ctx.fillStyle = body;
      ctx.fillRect(5, 12, 18, 5);
      ctx.fillRect(3, 13, 4, 4);
      // Stock.
      ctx.fillStyle = '#042f2e';
      ctx.beginPath();
      ctx.moveTo(5, 12);
      ctx.lineTo(8, 9);
      ctx.lineTo(11, 9);
      ctx.lineTo(9, 12);
      ctx.closePath();
      ctx.fill();
      // Barrel shroud.
      ctx.fillStyle = '#115e59';
      ctx.fillRect(22, 13, 6, 3);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(23, 13, 4, 1);
      // Glowing turquoise muzzle core.
      const muzzle = ctx.createRadialGradient(27.5, 14.5, 0.4, 27.5, 14.5, 4.2);
      muzzle.addColorStop(0, '#ffffff');
      muzzle.addColorStop(0.4, '#5eead4');
      muzzle.addColorStop(1, 'rgba(20, 184, 166, 0)');
      ctx.fillStyle = muzzle;
      ctx.beginPath();
      ctx.arc(27.5, 14.5, 4.2, 0, TAU);
      ctx.fill();
      // Magazine and grip.
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(12, 17, 4, 6);
      ctx.fillStyle = '#134e4a';
      ctx.fillRect(15, 17, 2, 7);
      ctx.fillStyle = '#042f2e';
      ctx.fillRect(8, 17, 3, 5);
      // Top rail and cooling vents.
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(10, 10.5, 9, 1);
      ctx.fillStyle = '#99f6e4';
      ctx.fillRect(12, 15, 1.4, 1.4);
      ctx.fillRect(15.4, 15, 1.4, 1.4);
      ctx.fillRect(18.8, 15, 1.4, 1.4);
      // Energy pulse rings.
      ctx.strokeStyle = 'rgba(153, 246, 228, 0.8)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(27.5, 14.5, 6.2, -0.9, 0.9);
      ctx.stroke();
      drawIconSparkle(ctx, 28, 9, 2.4, '#ccfbf1');
      return canvas;
    }

    if (itemId === 'nebula_arcanum') {
      // Levitating cosmic orb aura.
      const halo = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
      halo.addColorStop(0, 'rgba(245, 208, 254, 0.72)');
      halo.addColorStop(0.42, 'rgba(232, 121, 249, 0.34)');
      halo.addColorStop(1, 'rgba(88, 28, 135, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Starry orbital bands behind the core.
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(16, 16, 13, 4.8, -0.5, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 208, 254, 0.66)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(16, 16, 12, 5.2, 0.72, 0, TAU);
      ctx.stroke();

      // Magenta-violet singularity core.
      const orb = ctx.createRadialGradient(13.5, 13, 1, 16, 16, 8.5);
      orb.addColorStop(0, '#ffffff');
      orb.addColorStop(0.3, '#f5d0fe');
      orb.addColorStop(0.68, '#e879f9');
      orb.addColorStop(1, '#7e22ce');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(16, 16, 8.5, 0, TAU);
      ctx.fill();
      // Orbiting star motes and ring highlights.
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(26, 10, 2, 2);
      ctx.fillRect(4, 20, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(12, 10, 1, 1);
      ctx.fillRect(19, 14, 1, 1);
      ctx.fillRect(15, 20, 1, 1);
      drawIconSparkle(ctx, 25, 24, 3.4, '#f0abfc');
      drawIconSparkle(ctx, 6, 6, 2.8, '#c084fc');
      return canvas;
    }

    // phantasm: luminous cyan celestial recurve bow.
    const halo = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    halo.addColorStop(0, 'rgba(165, 243, 252, 0.6)');
    halo.addColorStop(0.45, 'rgba(34, 211, 238, 0.26)');
    halo.addColorStop(1, 'rgba(8, 145, 178, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 32, 32);

    // Curved bow limbs.
    ctx.strokeStyle = '#0891b2';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.quadraticCurveTo(22, 10, 21, 16);
    ctx.quadraticCurveTo(22, 22, 8, 28);
    ctx.stroke();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.quadraticCurveTo(22, 10, 21, 16);
    ctx.quadraticCurveTo(22, 22, 8, 28);
    ctx.stroke();
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.quadraticCurveTo(20.4, 10, 19.4, 16);
    ctx.stroke();
    // Grip and riser.
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(18, 13.4, 5, 5.2);
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(19, 14, 3, 1);
    ctx.fillRect(19, 17, 3, 1);
    // Glowing bowstring and nocked energy arrow.
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 5;
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.lineTo(13.5, 16);
    ctx.lineTo(8, 28);
    ctx.stroke();
    ctx.strokeStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(12.5, 16);
    ctx.lineTo(30, 16);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Arrowhead.
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.moveTo(30, 16);
    ctx.lineTo(25.5, 13.6);
    ctx.lineTo(26.6, 16);
    ctx.lineTo(25.5, 18.4);
    ctx.closePath();
    ctx.fill();
    // Spectral fletching and starlight motes.
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(12.5, 16);
    ctx.lineTo(15.5, 13.4);
    ctx.lineTo(15.5, 16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(12.5, 16);
    ctx.lineTo(15.5, 18.6);
    ctx.lineTo(15.5, 16);
    ctx.closePath();
    ctx.fill();
    drawIconSparkle(ctx, 24, 7, 3.6, '#a5f3fc');
    drawIconSparkle(ctx, 24, 7, 1.8, '#ffffff');
    drawIconSparkle(ctx, 6, 16, 2.8, '#67e8f9');
    return canvas;
  }

  /**
   * 32x32 dungeon reward icons: cold blue masonry, ivory bone, a slender
   * Muramasa blade, a cobalt kite shield and a crimson-eyed skull.
   */
  private paintDungeonItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'dungeon_brick' &&
      itemId !== 'bone' &&
      itemId !== 'muramasa' &&
      itemId !== 'cobalt_shield' &&
      itemId !== 'skeletron_skull'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'dungeon_brick') {
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(2, 4, 28, 24);
      const rows: Array<[number, number]> = [
        [5, 0],
        [11, 7],
        [17, 0],
        [23, 7],
      ];
      for (const [rowY, offset] of rows) {
        for (let bx = 2 - offset; bx < 30; bx += 14) {
          const left = Math.max(3, bx);
          const right = Math.min(29, bx + 12);
          if (right <= left) {
            continue;
          }
          const width = right - left;
          const block = ctx.createLinearGradient(left, rowY, left, rowY + 5);
          block.addColorStop(0, '#64748b');
          block.addColorStop(0.35, '#475569');
          block.addColorStop(1, '#293548');
          ctx.fillStyle = block;
          ctx.fillRect(left, rowY, width, 5);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(left, rowY, width, 1);
          ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
          ctx.fillRect(left, rowY + 1, 1, 3);
          ctx.fillStyle = '#162033';
          ctx.fillRect(left, rowY + 5, width, 1);
        }
      }
      // Dark mortar joints plus a couple of cold chipped highlights.
      ctx.fillStyle = '#050a14';
      for (let y = 10; y < 30; y += 6) {
        ctx.fillRect(2, y, 28, 1);
      }
      ctx.fillStyle = 'rgba(125, 211, 252, 0.7)';
      px(ctx, 6, 6, 'rgba(125, 211, 252, 0.7)');
      px(ctx, 20, 12, 'rgba(125, 211, 252, 0.7)');
      px(ctx, 12, 24, 'rgba(125, 211, 252, 0.55)');
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.strokeRect(2.5, 4.5, 27, 23);
      return canvas;
    }

    if (itemId === 'bone') {
      const drawBone = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
      ): void => {
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x1 - 0.5, y1 - 1);
        ctx.lineTo(x2 - 0.5, y2 - 1);
        ctx.stroke();
      };
      drawBone(7, 25, 25, 7);
      drawBone(7, 7, 25, 25);
      for (const [kx, ky] of [
        [7, 25],
        [25, 7],
        [7, 7],
        [25, 25],
      ]) {
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(kx, ky, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.arc(kx, ky, 4.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(kx - 1, ky - 1, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(kx + 1.2, ky + 1.2, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.ellipse(16, 27, 11, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    if (itemId === 'muramasa') {
      // Cold blue energy halo around the slender katana.
      const halo = ctx.createRadialGradient(17, 15, 2, 17, 15, 16);
      halo.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
      halo.addColorStop(0.55, 'rgba(14, 165, 233, 0.12)');
      halo.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      ctx.lineCap = 'round';
      // Handle wrap running to the pommel at bottom-left.
      ctx.strokeStyle = '#0b1220';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(10, 22);
      ctx.stroke();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(10, 22);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      for (let step = 0; step < 3; step += 1) {
        const t = 0.2 + step * 0.28;
        const hx = 4 + (10 - 4) * t;
        const hy = 28 + (22 - 28) * t;
        ctx.beginPath();
        ctx.moveTo(hx - 1.4, hy + 0.4);
        ctx.lineTo(hx + 1.4, hy - 0.4);
        ctx.stroke();
      }

      // Deep-blue tsuba.
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(7, 19.5);
      ctx.lineTo(14, 26);
      ctx.stroke();
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(7, 19.5);
      ctx.lineTo(14, 26);
      ctx.stroke();
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(8, 20);
      ctx.lineTo(13, 25);
      ctx.stroke();

      // Long, needle-sharp blade with a layered cold-white highlight.
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(11, 23);
      ctx.lineTo(28, 6);
      ctx.stroke();
      ctx.strokeStyle = '#075985';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(11.5, 22.5);
      ctx.lineTo(28, 6);
      ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(11.5, 22.5);
      ctx.lineTo(28, 6);
      ctx.stroke();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(12, 21.5);
      ctx.lineTo(28.5, 5.2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(30, 3.4);
      ctx.lineTo(27.3, 4.4);
      ctx.lineTo(27.9, 7.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      px(ctx, 21, 12, 'rgba(224, 242, 254, 0.9)');
      px(ctx, 24, 9, 'rgba(224, 242, 254, 0.75)');
      return canvas;
    }

    if (itemId === 'cobalt_shield') {
      const shield = new Path2D();
      shield.moveTo(16, 2.5);
      shield.lineTo(27.5, 6.5);
      shield.lineTo(26, 19.5);
      shield.quadraticCurveTo(24.5, 25.5, 16, 29.5);
      shield.quadraticCurveTo(7.5, 25.5, 6, 19.5);
      shield.lineTo(4.5, 6.5);
      shield.closePath();

      const cobalt = ctx.createLinearGradient(5, 4, 27, 28);
      cobalt.addColorStop(0, '#93c5fd');
      cobalt.addColorStop(0.24, '#3b82f6');
      cobalt.addColorStop(0.6, '#1d4ed8');
      cobalt.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = cobalt;
      ctx.fill(shield);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke(shield);
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke(shield);

      // Silver cross and the raised central boss.
      const silver = ctx.createLinearGradient(8, 6, 24, 27);
      silver.addColorStop(0, '#f8fafc');
      silver.addColorStop(0.5, '#cbd5e1');
      silver.addColorStop(1, '#94a3b8');
      ctx.fillStyle = silver;
      ctx.fillRect(14.2, 6, 3.6, 19.5);
      ctx.fillRect(7.2, 13.6, 17.6, 3.6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.fillRect(14.8, 7, 1.2, 17.5);
      ctx.fillRect(8.2, 14.3, 15.6, 1.1);

      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.arc(16, 15.4, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(16, 15.4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      px(ctx, 15, 14, '#e0f2fe');

      ctx.fillStyle = '#fde68a';
      for (const [rx, ry] of [
        [6.5, 8],
        [25.5, 8],
        [9, 22],
        [23, 22],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      return canvas;
    }

    // skeletron_skull: ivory cranium with blazing crimson eye sockets.
    const boneGradient = ctx.createRadialGradient(12, 9, 2, 16, 15, 14);
    boneGradient.addColorStop(0, '#ffffff');
    boneGradient.addColorStop(0.45, '#f1f5f9');
    boneGradient.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = boneGradient;
    ctx.beginPath();
    ctx.ellipse(16, 13, 11, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    const jaw = new Path2D();
    jaw.moveTo(8, 19);
    jaw.lineTo(8.8, 25.5);
    jaw.lineTo(11.5, 24.4);
    jaw.lineTo(12.2, 28);
    jaw.lineTo(14.4, 26.2);
    jaw.lineTo(16, 29);
    jaw.lineTo(17.6, 26.2);
    jaw.lineTo(19.8, 28);
    jaw.lineTo(20.5, 24.4);
    jaw.lineTo(23.2, 25.5);
    jaw.lineTo(24, 19);
    jaw.closePath();
    ctx.fillStyle = '#e2e8f0';
    ctx.fill(jaw);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.1;
    ctx.stroke(jaw);

    // Deep sockets with intensely glowing red pupils.
    for (const [ex, slope] of [
      [11.4, -0.08],
      [20.6, 0.08],
    ]) {
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.ellipse(ex, 12.8, 3.6, 4.1, slope, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(ex, 13.2, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fca5a5';
      ctx.beginPath();
      ctx.arc(ex, 13.2, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff1f2';
      px(ctx, Math.round(ex), 12, '#fff1f2');
    }

    // Triangular nasal cavity and old cracks across the cranium.
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(16, 16);
    ctx.lineTo(14.3, 19.5);
    ctx.lineTo(17.7, 19.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(9, 5);
    ctx.lineTo(11, 7);
    ctx.lineTo(10, 9.5);
    ctx.moveTo(23, 5.5);
    ctx.lineTo(21, 8);
    ctx.lineTo(22, 10.5);
    ctx.moveTo(15.5, 3.5);
    ctx.lineTo(16.5, 6);
    ctx.stroke();

    // Teeth gaps.
    ctx.fillStyle = '#64748b';
    for (let x = 10; x < 23; x += 3.2) {
      ctx.fillRect(x, 21, 1, 5);
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(16, 28.4, 10, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  /**
   * 32x32 high-detail icons for the v0.3 King Slime rewards. These use smooth
   * Canvas gradients plus hand-placed pixel highlights, matching the richer
   * signature weapon icons rather than the flat 16x16 fallback art.
   */
  private paintSlimeRewardIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'gel' &&
      itemId !== 'slime_crown' &&
      itemId !== 'slime_saddle' &&
      itemId !== 'royal_gel'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'gel') {
      // Glossy blue gel droplet with a translucent body and dark cyan base.
      const droplet = new Path2D();
      droplet.moveTo(16, 2.5);
      droplet.bezierCurveTo(21.5, 9.5, 27, 14, 27, 20);
      droplet.bezierCurveTo(27, 26.4, 22.2, 30, 16, 30);
      droplet.bezierCurveTo(9.8, 30, 5, 26.4, 5, 20);
      droplet.bezierCurveTo(5, 14, 10.5, 9.5, 16, 2.5);
      droplet.closePath();

      const body = ctx.createRadialGradient(12, 12, 2, 16, 21, 18);
      body.addColorStop(0, 'rgba(224, 247, 255, 0.98)');
      body.addColorStop(0.32, 'rgba(125, 211, 252, 0.96)');
      body.addColorStop(0.72, 'rgba(14, 165, 233, 0.94)');
      body.addColorStop(1, 'rgba(3, 105, 161, 0.98)');
      ctx.fillStyle = body;
      ctx.fill(droplet);

      // Inner bottom shadow makes the droplet feel thick and jelly-like.
      ctx.save();
      ctx.clip(droplet);
      const shade = ctx.createLinearGradient(0, 19, 0, 30);
      shade.addColorStop(0, 'rgba(8, 47, 73, 0)');
      shade.addColorStop(1, 'rgba(8, 47, 73, 0.62)');
      ctx.fillStyle = shade;
      ctx.fillRect(3, 18, 26, 14);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.ellipse(12, 24, 6, 3.6, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.3;
      ctx.stroke(droplet);

      // Specular streak and a tiny suspended bubble.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.ellipse(11.5, 14.5, 2.6, 4.4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(19, 11.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
      px(ctx, 17, 23, '#bae6fd');
      px(ctx, 18, 24, '#bae6fd');
      return canvas;
    }

    if (itemId === 'slime_crown') {
      // Blue gel glow pooled under a three-spiked golden crown.
      const glow = ctx.createRadialGradient(16, 26, 2, 16, 26, 15);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.7)');
      glow.addColorStop(0.55, 'rgba(14, 165, 233, 0.3)');
      glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 13, 32, 19);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.beginPath();
      ctx.ellipse(16, 27.5, 12, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 247, 255, 0.7)';
      ctx.fillRect(7, 27, 4, 1);
      ctx.fillRect(20, 28, 5, 1);

      const crown = new Path2D();
      crown.moveTo(5, 21.5);
      crown.lineTo(5.5, 11);
      crown.lineTo(10, 15.5);
      crown.lineTo(13.5, 5);
      crown.lineTo(17, 12.5);
      crown.lineTo(21, 4);
      crown.lineTo(23.5, 15.5);
      crown.lineTo(27, 10.5);
      crown.lineTo(27, 21.5);
      crown.closePath();
      const gold = ctx.createLinearGradient(5, 4, 27, 23);
      gold.addColorStop(0, '#fff7c2');
      gold.addColorStop(0.24, '#fde047');
      gold.addColorStop(0.6, '#f59e0b');
      gold.addColorStop(1, '#b45309');
      ctx.fillStyle = gold;
      ctx.fill(crown);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.3;
      ctx.stroke(crown);

      // Gem settings and bright facets.
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(10.5, 19, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(10.5, 19, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      px(ctx, 10, 18, '#fecaca');
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.arc(16, 19, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(16, 19, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dbeafe';
      px(ctx, 15, 18, '#dbeafe');
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(21.5, 19, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(21.5, 19, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      px(ctx, 21, 18, '#fecaca');

      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(6, 13, 1, 5);
      ctx.fillRect(14, 8, 1, 3);
      ctx.fillRect(21, 6, 1, 4);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(6, 21, 20, 1.5);
      return canvas;
    }

    if (itemId === 'slime_saddle') {
      // Navy leather saddle, gold trim and a springy blue slime cushion.
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.ellipse(16, 27, 12, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      const cushion = ctx.createRadialGradient(12, 9, 2, 16, 12, 12);
      cushion.addColorStop(0, '#e0f2fe');
      cushion.addColorStop(0.4, '#7dd3fc');
      cushion.addColorStop(1, '#0284c7');
      ctx.fillStyle = cushion;
      ctx.beginPath();
      ctx.ellipse(16, 11, 11, 7, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(27, 14);
      ctx.quadraticCurveTo(16, 19, 5, 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#075985';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const saddle = new Path2D();
      saddle.moveTo(5, 13);
      saddle.quadraticCurveTo(16, 9.5, 27, 13);
      saddle.lineTo(29, 20);
      saddle.quadraticCurveTo(24, 24.5, 20, 22);
      saddle.lineTo(18, 25);
      saddle.lineTo(14, 25);
      saddle.lineTo(12, 22);
      saddle.quadraticCurveTo(8, 24.5, 3, 20);
      saddle.closePath();
      const leather = ctx.createLinearGradient(5, 13, 27, 25);
      leather.addColorStop(0, '#334155');
      leather.addColorStop(0.5, '#1e3a8a');
      leather.addColorStop(1, '#172554');
      ctx.fillStyle = leather;
      ctx.fill(saddle);
      ctx.strokeStyle = '#0b1220';
      ctx.lineWidth = 1.2;
      ctx.stroke(saddle);

      // Gold edging follows the seat and skirts.
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(5.5, 14.5);
      ctx.quadraticCurveTo(16, 11, 26.5, 14.5);
      ctx.stroke();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(6, 16);
      ctx.quadraticCurveTo(16, 13, 26, 16);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(14, 21, 4, 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(15, 21.5, 2, 1);

      // Cushion highlight and tiny stitching.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(11.5, 9, 2.6, 1.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(21, 10.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c4a6e';
      for (const sx of [8, 12, 20, 24]) {
        px(ctx, sx, 22, '#0c4a6e');
      }
      return canvas;
    }

    // royal_gel: a crystalline blue orb with an embedded golden crown.
    const halo = ctx.createRadialGradient(16, 18, 2, 16, 18, 16);
    halo.addColorStop(0, 'rgba(125, 211, 252, 0.45)');
    halo.addColorStop(0.6, 'rgba(56, 189, 248, 0.2)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 1, 32, 31);

    const orb = ctx.createRadialGradient(11.5, 12, 1.5, 16, 19, 12.5);
    orb.addColorStop(0, '#f0f9ff');
    orb.addColorStop(0.25, '#bae6fd');
    orb.addColorStop(0.62, '#38bdf8');
    orb.addColorStop(0.9, '#0369a1');
    orb.addColorStop(1, '#082f49');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(16, 19, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(16, 19, 11, 0, Math.PI * 2);
    ctx.clip();
    const depth = ctx.createLinearGradient(0, 18, 0, 31);
    depth.addColorStop(0, 'rgba(8, 47, 73, 0)');
    depth.addColorStop(1, 'rgba(8, 47, 73, 0.5)');
    ctx.fillStyle = depth;
    ctx.fillRect(4, 18, 24, 14);
    ctx.restore();

    // The miniature crown sits inside the gel at the orb's heart.
    const miniCrown = new Path2D();
    miniCrown.moveTo(10.5, 20);
    miniCrown.lineTo(10.5, 14);
    miniCrown.lineTo(13, 16);
    miniCrown.lineTo(15, 12);
    miniCrown.lineTo(17, 15.5);
    miniCrown.lineTo(19.5, 11.5);
    miniCrown.lineTo(21.5, 16);
    miniCrown.lineTo(21.5, 20);
    miniCrown.closePath();
    const miniGold = ctx.createLinearGradient(10, 11, 22, 21);
    miniGold.addColorStop(0, '#fef9c3');
    miniGold.addColorStop(0.55, '#fde047');
    miniGold.addColorStop(1, '#d97706');
    ctx.fillStyle = miniGold;
    ctx.fill(miniCrown);
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.9)';
    ctx.lineWidth = 0.9;
    ctx.stroke(miniCrown);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(16, 18, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecaca';
    px(ctx, 16, 17, '#fecaca');

    // White glints on the glassy surface.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.ellipse(11.5, 13.5, 2.4, 3.6, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(22.5, 11.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
    px(ctx, 14, 26, '#bae6fd');
    px(ctx, 18, 25, '#bae6fd');
    px(ctx, 20, 27, '#bae6fd');
    return canvas;
  }

  /**
   * 32x32 high-detail pixel art icons for signature Demonite & Molten weapons.
   */
  private paintHighTierWeaponIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'demonite_sword' &&
      itemId !== 'molten_sword' &&
      itemId !== 'demonite_bow' &&
      itemId !== 'molten_bow' &&
      itemId !== 'demonite_pickaxe' &&
      itemId !== 'star_staff'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'demonite_sword') {
      // 32x32 Light's Bane style demonic serrated greatsword
      // Pommel + wrapped grip (bottom-left)
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(2, 26, 4, 4);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(3, 27, 2, 2);
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#1e1b4b' : '#4338ca';
        ctx.fillRect(4 + i, 25 - i, 3, 3);
      }
      // Bat-wing demonic crossguard
      ctx.fillStyle = '#1e1033';
      ctx.fillRect(5, 16, 4, 3);
      ctx.fillRect(7, 17, 7, 4);
      ctx.fillRect(11, 20, 4, 4);
      ctx.fillRect(13, 22, 3, 4);
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(6, 17, 3, 2);
      ctx.fillRect(8, 18, 5, 2);
      ctx.fillRect(12, 21, 2, 3);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(9, 19, 3, 3);
      ctx.fillStyle = '#fecdd3';
      px(ctx, 10, 20, '#fecdd3');
      // Wide jagged shadow blade (bottom-left -> top-right)
      for (let i = 0; i < 18; i += 1) {
        const bx = 10 + i;
        const by = 18 - i;
        const notch = i === 5 || i === 11 ? 1 : 0;
        ctx.fillStyle = '#1e1033';
        ctx.fillRect(bx - 1, by - 1, 6 - notch, 6 - notch);
        ctx.fillStyle = '#5b21b6';
        ctx.fillRect(bx, by, 4 - notch, 4 - notch);
        ctx.fillStyle = '#9333ea';
        ctx.fillRect(bx + 1, by, 3 - notch, 2);
        ctx.fillStyle = '#e9d5ff';
        px(ctx, bx + 2, by, '#e9d5ff');
        if (i % 3 === 0) {
          px(ctx, bx + 1, by + 1, '#c4b5fd');
        }
      }
      // Razor tip
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(27, 1, 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(29, 1, 2, 2);
      return canvas;
    }

    if (itemId === 'molten_sword') {
      // 32x32 Terraria Fiery Greatsword: huge wavy flame-serrated molten blade
      // Obsidian pommel & magma grip
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(1, 26, 5, 5);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(2, 27, 3, 3);
      ctx.fillStyle = '#fde047';
      px(ctx, 3, 28, '#fde047');
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#292524' : '#7c2d12';
        ctx.fillRect(4 + i, 25 - i, 3, 3);
      }
      // Horned obsidian-gold crossguard
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(4, 14, 5, 4);
      ctx.fillRect(6, 16, 9, 4);
      ctx.fillRect(12, 19, 4, 6);
      ctx.fillRect(14, 22, 4, 5);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(5, 15, 4, 2);
      ctx.fillRect(8, 17, 6, 2);
      ctx.fillRect(13, 20, 2, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(9, 18, 3, 3);
      // Massive flame-wave blade
      for (let i = 0; i < 18; i += 1) {
        const bx = 10 + i;
        const by = 18 - i;
        const wave = i % 4 < 2 ? 1 : 0;
        // Dark volcanic rim
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(bx - 1 - wave, by - 1, 8 + wave, 7);
        // Crimson magma body
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(bx - wave, by, 6 + wave, 5);
        // Bright orange flame ridge
        ctx.fillStyle = '#f97316';
        ctx.fillRect(bx + 1, by, 4, 3);
        // White-hot molten core
        ctx.fillStyle = '#fde047';
        ctx.fillRect(bx + 2, by + 1, 2, 2);
        if (i % 2 === 0) {
          px(ctx, bx + 2, by + 1, '#fffbeb');
        }
      }
      // Blazing tip
      ctx.fillStyle = '#f97316';
      ctx.fillRect(26, 1, 5, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(28, 1, 3, 3);
      ctx.fillStyle = '#ffffff';
      px(ctx, 30, 1, '#ffffff');
      return canvas;
    }

    if (itemId === 'demonite_bow') {
      // 32x32 Demon Bow: recurved horned violet bow + glowing string
      ctx.fillStyle = '#1e1033';
      ctx.fillRect(9, 2, 6, 4);
      ctx.fillRect(13, 4, 6, 4);
      ctx.fillRect(17, 7, 5, 18);
      ctx.fillRect(13, 24, 6, 4);
      ctx.fillRect(9, 26, 6, 4);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(10, 3, 4, 2);
      ctx.fillRect(14, 5, 4, 3);
      ctx.fillRect(18, 8, 3, 16);
      ctx.fillRect(14, 24, 4, 3);
      ctx.fillRect(10, 27, 4, 2);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(15, 6, 2, 2);
      ctx.fillRect(19, 10, 2, 12);
      ctx.fillRect(15, 24, 2, 2);
      ctx.fillStyle = '#f5f3ff';
      px(ctx, 20, 11, '#f5f3ff');
      px(ctx, 20, 16, '#f5f3ff');
      px(ctx, 20, 20, '#f5f3ff');
      // Gold grip & ruby
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(17, 14, 4, 4);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(18, 15, 2, 2);
      // Glowing violet bowstring
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(10, 5, 1, 22);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.55)';
      ctx.fillRect(9, 6, 3, 20);
      return canvas;
    }

    if (itemId === 'molten_bow') {
      // 32x32 Molten Fury: winged flame bow + blazing string
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(8, 2, 7, 4);
      ctx.fillRect(13, 4, 7, 5);
      ctx.fillRect(18, 8, 5, 16);
      ctx.fillRect(13, 23, 7, 5);
      ctx.fillRect(8, 26, 7, 4);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(9, 3, 5, 2);
      ctx.fillRect(14, 5, 5, 3);
      ctx.fillRect(19, 9, 3, 14);
      ctx.fillRect(14, 24, 5, 3);
      ctx.fillRect(9, 27, 5, 2);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(15, 6, 3, 2);
      ctx.fillRect(20, 10, 2, 12);
      ctx.fillRect(15, 24, 3, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(20, 12, 1, 8);
      ctx.fillRect(18, 14, 4, 4);
      ctx.fillStyle = '#ffffff';
      px(ctx, 20, 15, '#ffffff');
      // Blazing energy bowstring
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(10, 5, 1, 22);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.55)';
      ctx.fillRect(9, 6, 3, 20);
      return canvas;
    }

    if (itemId === 'demonite_pickaxe') {
      // 32x32 Nightmare Pickaxe
      for (let i = 0; i < 18; i += 1) {
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(4 + i, 26 - i, 4, 4);
        ctx.fillStyle = '#4c1d95';
        ctx.fillRect(5 + i, 26 - i, 2, 2);
      }
      ctx.fillStyle = '#1e1033';
      ctx.fillRect(4, 3, 18, 5);
      ctx.fillRect(3, 6, 5, 10);
      ctx.fillRect(19, 5, 6, 13);
      ctx.fillRect(23, 12, 4, 9);
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(6, 4, 14, 3);
      ctx.fillRect(4, 7, 3, 7);
      ctx.fillRect(20, 6, 4, 10);
      ctx.fillRect(24, 14, 2, 6);
      ctx.fillStyle = '#d8b4fe';
      ctx.fillRect(8, 5, 10, 1);
      ctx.fillRect(21, 7, 2, 7);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(3, 25, 4, 4);
      return canvas;
    }

    // star_staff: 32x32 Arcane Star Staff
    for (let i = 0; i < 17; i += 1) {
      ctx.fillStyle = '#1e1033';
      ctx.fillRect(3 + i, 27 - i, 4, 4);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(4 + i, 27 - i, 2, 2);
    }
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(17, 10, 5, 5);
    // Radiant 8-point star crown
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(20, 2, 6, 14);
    ctx.fillRect(16, 6, 14, 6);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(21, 3, 4, 12);
    ctx.fillRect(17, 7, 12, 4);
    ctx.fillRect(19, 5, 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(22, 7, 2, 4);
    ctx.fillRect(21, 8, 4, 2);
    return canvas;
  }

  private loadExternalSprites(): void {
    for (const spec of EXTERNAL_TILES) {
      const image = new Image();
      image.onload = (): void => {
        if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
          return;
        }
        // Keep external ComfyUI terrain art at 32x32 so high-DPI screens can
        // resolve twice as many detail pixels as the legacy 16x16 bake.
        const { canvas, ctx } = createCanvas(SPRITE_SIZE * 2);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0, SPRITE_SIZE * 2, SPRITE_SIZE * 2);
        // These three terrain types are always rendered from the seamless
        // 16x16 palette bake: never let the legacy bordered PNG replace them.
        if (!SEAMLESS_PALETTE_TILES.has(spec.tile)) {
          this.tileSprites.set(spec.tile, canvas);
        }
        if (spec.itemId !== null) {
          // Block icons keep their detailed external art, independently of the
          // seamless world-tile canvas above.
          this.itemIcons.set(spec.itemId, canvas);
        }
      };
      image.src = './sprites/' + spec.file;
    }

    for (const key of ENTITY_SPRITE_KEYS) {
      if (this.proceduralEntitySprites.has(key)) {
        continue;
      }
      const image = new Image();
      this.entitySprites.set(key, image);
      image.src = './sprites/' + ENTITY_SPRITE_FILES[key];
    }
  }

  /**
   * 16x32 procedural old-man sprite for the dungeon entrance. The palette and
   * silhouette deliberately match the guide/merchant NPC sprites: a deep
   * crimson hood and robe, an aged ivory face and a long silver beard.
   */
  private paintOldManSprite(): HTMLCanvasElement {
    const { canvas, ctx } = createCanvas(SPRITE_SIZE, SPRITE_SIZE * 2);

    // Hood silhouette and its darkest outer lining.
    ctx.fillStyle = '#3f0d12';
    ctx.fillRect(3, 1, 10, 2);
    ctx.fillRect(2, 3, 12, 3);
    ctx.fillRect(2, 6, 2, 8);
    ctx.fillRect(12, 6, 2, 8);
    ctx.fillRect(3, 2, 2, 2);
    ctx.fillRect(11, 2, 2, 2);

    // Deep crimson hood, with a warmer lit fold on the left.
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(4, 2, 8, 2);
    ctx.fillRect(3, 4, 10, 3);
    ctx.fillRect(3, 7, 2, 7);
    ctx.fillRect(11, 7, 2, 7);
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(4, 3, 4, 1);
    ctx.fillRect(3, 5, 2, 4);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(4, 4, 2, 1);

    // Aged face under the hood.
    ctx.fillStyle = '#d6b48c';
    ctx.fillRect(5, 6, 6, 7);
    ctx.fillStyle = '#e6c9a3';
    ctx.fillRect(5, 6, 6, 1);
    ctx.fillRect(6, 7, 4, 2);
    ctx.fillStyle = '#c9a47c';
    ctx.fillRect(4, 10, 1, 2);
    ctx.fillRect(11, 10, 1, 2);
    ctx.fillRect(7, 11, 1, 1);
    ctx.fillRect(9, 12, 1, 1);

    // Bushy eyebrows, tired eyes and an old scar.
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(5, 7, 2, 1);
    ctx.fillRect(9, 7, 2, 1);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(6, 9, 1, 1);
    ctx.fillRect(9, 9, 1, 1);
    ctx.fillStyle = '#a8855f';
    ctx.fillRect(6, 11, 1, 1);
    ctx.fillRect(10, 10, 1, 1);
    ctx.fillRect(8, 10, 1, 2);
    ctx.fillStyle = '#7c5a3a';
    ctx.fillRect(10, 12, 1, 1);

    // Long silver moustache and beard, tapering toward the belt.
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(4, 12, 8, 1);
    ctx.fillRect(3, 13, 10, 4);
    ctx.fillRect(4, 17, 8, 2);
    ctx.fillRect(5, 19, 6, 3);
    ctx.fillRect(6, 22, 4, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(5, 14, 3, 3);
    ctx.fillRect(8, 16, 2, 2);
    ctx.fillRect(6, 20, 2, 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 14, 1, 3);
    ctx.fillRect(12, 14, 1, 3);
    ctx.fillRect(4, 18, 1, 1);
    ctx.fillRect(11, 18, 1, 1);
    ctx.fillRect(5, 22, 1, 1);
    ctx.fillRect(10, 22, 1, 1);
    px(ctx, 7, 13, '#ffffff');
    px(ctx, 9, 15, '#ffffff');

    // Crimson robe and shoulder mantle.
    ctx.fillStyle = '#5b1414';
    ctx.fillRect(2, 17, 12, 3);
    ctx.fillRect(1, 20, 2, 5);
    ctx.fillRect(13, 20, 2, 5);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(3, 19, 10, 8);
    ctx.fillRect(4, 27, 8, 2);
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(4, 19, 3, 2);
    ctx.fillRect(4, 21, 2, 5);
    ctx.fillStyle = '#5b1414';
    ctx.fillRect(3, 25, 2, 3);
    ctx.fillRect(11, 25, 2, 3);
    ctx.fillRect(10, 19, 3, 1);

    // Gold mantle clasp and rope belt.
    ctx.fillStyle = '#b45309';
    ctx.fillRect(4, 18, 8, 1);
    ctx.fillStyle = '#d4a24c';
    ctx.fillRect(7, 18, 2, 2);
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(3, 24, 10, 1);
    ctx.fillStyle = '#d4a24c';
    ctx.fillRect(7, 23, 2, 2);

    // Hands and worn leather boots.
    ctx.fillStyle = '#c9a47c';
    ctx.fillRect(1, 24, 2, 2);
    ctx.fillRect(13, 24, 2, 2);
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(3, 29, 4, 3);
    ctx.fillRect(9, 29, 4, 3);
    ctx.fillStyle = '#3f2a1e';
    ctx.fillRect(3, 29, 4, 1);
    ctx.fillRect(9, 29, 4, 1);
    ctx.fillStyle = '#1c110b';
    ctx.fillRect(3, 31, 4, 1);
    ctx.fillRect(9, 31, 4, 1);
    return canvas;
  }

  private paintTile(tile: TileType): HTMLCanvasElement {
    const { canvas, ctx } = createCanvas();
    ctx.imageSmoothingEnabled = false;
    if (tile === TileType.Air) {
      return canvas;
    }
    if (tile === TileType.Grass) {
      paintSeamlessGrass(ctx);
      return canvas;
    }
    if (tile === TileType.Dirt) {
      paintSeamlessDirtBase(ctx);
      return canvas;
    }
    if (tile === TileType.Stone) {
      paintSeamlessStone(ctx);
      return canvas;
    }
    if (tile === TileType.Wood) {
      const rng = mulberry32(59);
      ctx.fillStyle = '#a8713e';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      for (let band = 0; band < 4; band += 1) {
        const y = band * 4;
        ctx.fillStyle = band % 2 === 0 ? '#b37b45' : '#9c6637';
        ctx.fillRect(0, y, SPRITE_SIZE, 3);
        ctx.fillStyle = '#7d4f29';
        ctx.fillRect(0, y + 3, SPRITE_SIZE, 1);
        ctx.fillStyle = '#c58c54';
        ctx.fillRect(1 + Math.floor(rng() * 4), y + 1, 4 + Math.floor(rng() * 6), 1);
      }
      ctx.fillStyle = '#6f4524';
      ctx.fillRect(5, 1, 1, 1);
      ctx.fillRect(11, 9, 1, 1);
      ctx.fillRect(3, 13, 1, 1);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(9, 5, 2, 1);
      return canvas;
    }
    if (tile === TileType.TreeTrunk) {
      const rng = mulberry32(73);
      ctx.fillStyle = '#6b4728';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      for (let x = 0; x < SPRITE_SIZE; x += 2) {
        ctx.fillStyle = x % 4 === 0 ? '#5a3a20' : '#7b5330';
        ctx.fillRect(x, 0, 1, SPRITE_SIZE);
      }
      ctx.fillStyle = '#4a2f19';
      ctx.fillRect(2, 0, 1, SPRITE_SIZE);
      ctx.fillRect(13, 0, 1, SPRITE_SIZE);
      for (let i = 0; i < 14; i += 1) {
        const x = Math.floor(rng() * SPRITE_SIZE);
        const y = Math.floor(rng() * SPRITE_SIZE);
        ctx.fillStyle = rng() > 0.5 ? '#8c6239' : '#53351d';
        ctx.fillRect(x, y, 1, 2 + Math.floor(rng() * 3));
      }
      ctx.fillStyle = '#3b2513';
      ctx.fillRect(4, 1, 1, 3);
      ctx.fillRect(10, 8, 1, 4);
      return canvas;
    }
    if (tile === TileType.TreeLeaves) {
      const rng = mulberry32(89);
      const colors = ['#2f6b2c', '#3f8535', '#4f9c3b', '#286027', '#64b04b'];
      for (let i = 0; i < 110; i += 1) {
        const x = Math.floor(rng() * SPRITE_SIZE);
        const y = Math.floor(rng() * SPRITE_SIZE);
        const edge = x === 0 || y === 0 || x === 15 || y === 15;
        if (edge && rng() > 0.35) {
          continue;
        }
        px(ctx, x, y, colors[Math.floor(rng() * colors.length)]);
      }
      for (let i = 0; i < 8; i += 1) {
        const x = 2 + Math.floor(rng() * 12);
        const y = 2 + Math.floor(rng() * 12);
        ctx.fillStyle = '#1f4c1d';
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.fillStyle = '#82c763';
      px(ctx, 4, 4, '#82c763');
      px(ctx, 11, 7, '#82c763');
      px(ctx, 7, 12, '#82c763');
      return canvas;
    }
    if (tile === TileType.CopperOre) {
      paintOre(ctx, 103, '#c9763d', '#f3a469');
      return canvas;
    }
    if (tile === TileType.IronOre) {
      paintOre(ctx, 131, '#b8c4d4', '#eef5ff');
      return canvas;
    }
    if (tile === TileType.CloudBlock) {
      // Full sky-blue base keeps the solid tile seamless.
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      // Fluffy pearl-white upper puffs.
      const cloudRows: Array<[number, number]> = [
        [5, 10],
        [3, 12],
        [2, 13],
        [1, 14],
        [0, 15],
        [0, 15],
        [0, 15],
        [1, 14],
        [2, 13],
        [4, 11],
      ];
      ctx.fillStyle = '#ffffff';
      for (let y = 0; y < cloudRows.length; y += 1) {
        const [start, end] = cloudRows[y];
        ctx.fillRect(start, y + 1, end - start + 1, 1);
      }
      // Soft sky-blue shaded underside puffs.
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(0, 11, 16, 3);
      ctx.fillRect(1, 14, 14, 2);
      ctx.fillRect(0, 8, 1, 5);
      ctx.fillRect(15, 8, 1, 5);
      ctx.fillRect(6, 9, 4, 1);
      ctx.fillRect(3, 10, 3, 1);
      ctx.fillRect(10, 10, 3, 1);
      // Crisp top rim highlights and a tiny sparkle.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 4, 3, 1);
      ctx.fillRect(9, 3, 3, 1);
      ctx.fillRect(12, 5, 1, 1);
      px(ctx, 13, 2, '#ffffff');
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(2, 12, 3, 1);
      ctx.fillRect(11, 12, 3, 1);
      return canvas;
    }
    if (tile === TileType.SunplateBlock) {
      // Royal azure stone base with staggered brick courses.
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      ctx.fillStyle = '#1e3a8a';
      for (let y = 3; y < SPRITE_SIZE; y += 4) {
        ctx.fillRect(0, y, SPRITE_SIZE, 1);
      }
      for (let y = 0; y < SPRITE_SIZE; y += 4) {
        const offset = (y / 4) % 2 === 0 ? 4 : 0;
        ctx.fillRect(offset, y, 1, 4);
        ctx.fillRect(offset + 8, y, 1, 4);
      }
      // Cool blue brick bevels.
      ctx.fillStyle = '#2563eb';
      for (let y = 0; y < SPRITE_SIZE; y += 4) {
        ctx.fillRect(0, y, SPRITE_SIZE, 1);
        const offset = (y / 4) % 2 === 0 ? 4 : 0;
        ctx.fillRect(offset + 1, y + 1, 6, 1);
        ctx.fillRect(offset + 9, y + 1, 6, 1);
      }
      // Gleaming gold celestial trim around the whole tile.
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, SPRITE_SIZE, 1);
      ctx.fillRect(0, 15, SPRITE_SIZE, 1);
      ctx.fillRect(0, 0, 1, SPRITE_SIZE);
      ctx.fillRect(15, 0, 1, SPRITE_SIZE);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(1, 1, 14, 1);
      ctx.fillRect(1, 1, 1, 14);
      ctx.fillRect(4, 0, 1, 2);
      ctx.fillRect(11, 0, 1, 2);
      ctx.fillRect(4, 14, 1, 2);
      ctx.fillRect(11, 14, 1, 2);
      // Central gold sun-disc filigree.
      ctx.fillStyle = '#facc15';
      ctx.fillRect(7, 6, 2, 2);
      ctx.fillRect(5, 8, 6, 1);
      ctx.fillRect(6, 9, 4, 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 6, 1, 1);
      ctx.fillRect(6, 7, 4, 1);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(8, 4, 1, 1);
      ctx.fillRect(8, 11, 1, 1);
      ctx.fillRect(3, 8, 1, 1);
      ctx.fillRect(12, 8, 1, 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(4, 4, 1, 1);
      ctx.fillRect(11, 11, 1, 1);
      return canvas;
    }
    if (tile === TileType.Campfire) {
      // Crossed charred logs.
      ctx.fillStyle = '#3f2712';
      for (let i = 0; i < 10; i += 1) {
        px(ctx, 3 + i, 14 - Math.floor(i * 0.35), '#3f2712');
        px(ctx, 4 + i, 14 - Math.floor(i * 0.35), '#5c3a1d');
        px(ctx, 12 - i, 14 - Math.floor(i * 0.35), '#3f2712');
        px(ctx, 12 - i, 15 - Math.floor(i * 0.35), '#5c3a1d');
      }
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(2, 13, 12, 2);
      ctx.fillStyle = '#5c3a1d';
      ctx.fillRect(3, 13, 10, 1);
      // Layered flickering orange-gold-white flames.
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(5, 7, 6, 6);
      ctx.fillRect(4, 9, 8, 3);
      ctx.fillRect(6, 4, 4, 4);
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(6, 8, 4, 5);
      ctx.fillRect(5, 10, 6, 2);
      ctx.fillRect(7, 5, 2, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(6, 10, 4, 3);
      ctx.fillRect(7, 7, 2, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 11, 2, 2);
      ctx.fillRect(7, 9, 1, 2);
      // Rising ember dots.
      px(ctx, 3, 6, '#fde047');
      px(ctx, 12, 5, '#f97316');
      px(ctx, 9, 2, '#fde047');
      px(ctx, 4, 10, '#ea580c');
      px(ctx, 12, 10, '#fde047');
      return canvas;
    }
    if (tile === TileType.Workbench) {
      ctx.fillStyle = '#3d2917';
      ctx.fillRect(1, 3, 14, 5);
      ctx.fillStyle = '#9c6230';
      ctx.fillRect(2, 4, 12, 3);
      ctx.fillStyle = '#c4874b';
      ctx.fillRect(2, 4, 12, 1);
      ctx.fillStyle = '#b8834d';
      ctx.fillRect(3, 8, 3, 7);
      ctx.fillRect(10, 8, 3, 7);
      ctx.fillStyle = '#7a4c25';
      ctx.fillRect(3, 8, 1, 7);
      ctx.fillRect(11, 8, 1, 7);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(4, 11, 8, 2);
      ctx.fillStyle = '#5f3a1d';
      ctx.fillRect(3, 14, 3, 1);
      ctx.fillRect(10, 14, 3, 1);
      ctx.fillStyle = '#d9a566';
      ctx.fillRect(2, 4, 2, 1);
      return canvas;
    }
    if (tile === TileType.Torch) {
      ctx.fillStyle = '#5c3a1d';
      ctx.fillRect(7, 7, 2, 8);
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(7, 7, 1, 8);
      ctx.fillStyle = '#3f2712';
      ctx.fillRect(6, 14, 4, 2);
      ctx.fillStyle = '#ff8c1a';
      ctx.fillRect(6, 3, 4, 5);
      ctx.fillRect(5, 4, 6, 3);
      ctx.fillStyle = '#ffb433';
      ctx.fillRect(6, 2, 3, 5);
      ctx.fillRect(5, 4, 5, 2);
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#fff6c2';
      ctx.fillRect(7, 3, 1, 1);
      ctx.fillStyle = '#ff7a00';
      px(ctx, 5, 1, '#ff7a00');
      px(ctx, 10, 2, '#ffb433');
      px(ctx, 4, 5, '#ff9d20');
      px(ctx, 11, 5, '#ff9d20');
      return canvas;
    }
    if (tile === TileType.Platform) {
      ctx.fillStyle = '#7d4f29';
      ctx.fillRect(0, 4, 16, 5);
      ctx.fillStyle = '#b8834d';
      ctx.fillRect(0, 4, 16, 3);
      ctx.fillStyle = '#d9a566';
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillStyle = '#6b4424';
      ctx.fillRect(0, 8, 16, 1);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(2, 9, 2, 3);
      ctx.fillRect(12, 9, 2, 3);
      ctx.fillStyle = '#5f3a1d';
      ctx.fillRect(4, 6, 1, 1);
      ctx.fillRect(9, 6, 1, 1);
      ctx.fillRect(14, 6, 1, 1);
      return canvas;
    }
    if (tile === TileType.CorruptGrass) {
      const rng = mulberry32(211);
      ctx.fillStyle = '#3a2b24';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#2f221d', '#463229', '#33251f', '#513a2e', '#281c18'], 84);
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const depth = 3 + Math.floor(rng() * 3);
        ctx.fillStyle = '#2b1638';
        ctx.fillRect(x, 0, 1, depth);
        ctx.fillStyle = '#4b2a5e';
        ctx.fillRect(x, 0, 1, Math.max(1, depth - 2));
        if (rng() > 0.66) {
          ctx.fillStyle = '#6d3f86';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.58) {
          ctx.fillStyle = '#1d0f27';
          ctx.fillRect(x, depth, 1, 1);
        }
      }
      ctx.fillStyle = '#170c1f';
      ctx.fillRect(0, 5, SPRITE_SIZE, 1);
      ctx.fillStyle = '#5c3d2c';
      ctx.fillRect(3, 9, 3, 2);
      ctx.fillRect(10, 12, 2, 1);
      return canvas;
    }
    if (tile === TileType.Ebonstone) {
      const rng = mulberry32(229);
      ctx.fillStyle = '#2c2135';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#241a2c', '#382942', '#1e1626', '#43304f', '#30233a'], 92);
      ctx.fillStyle = '#170f1d';
      ctx.fillRect(2, 3, 4, 2);
      ctx.fillRect(10, 9, 4, 2);
      ctx.fillRect(5, 12, 3, 2);
      ctx.fillStyle = '#4c3a6e';
      ctx.fillRect(3, 2, 2, 1);
      ctx.fillRect(11, 8, 2, 1);
      ctx.fillRect(7, 6, 3, 1);
      const cracks: Array<[number, number]> = [
        [4, 0], [5, 1], [5, 2], [6, 3], [6, 4], [8, 5], [8, 6], [9, 7], [10, 8],
        [11, 8], [2, 13], [3, 14], [12, 4], [13, 5], [13, 6],
      ];
      for (const [x, y] of cracks) {
        px(ctx, x, y, '#120b17');
      }
      px(ctx, 2, 5, '#5b4477');
      px(ctx, 9, 11, '#5b4477');
      return canvas;
    }
    if (tile === TileType.DemoniteOre) {
      const rng = mulberry32(251);
      ctx.fillStyle = '#241a2c';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#1e1626', '#30223a', '#43304f', '#2a1d34'], 88);
      ctx.fillStyle = '#170f1d';
      ctx.fillRect(2, 4, 4, 2);
      ctx.fillRect(10, 10, 4, 2);
      const oreBlobs: Array<[number, number, number]> = [
        [4, 4, 3],
        [11, 4, 2],
        [5, 11, 2],
        [11, 11, 3],
      ];
      for (const [bx, by, radius] of oreBlobs) {
        ctx.fillStyle = '#6d28d9';
        for (let y = -radius; y <= radius; y += 1) {
          for (let x = -radius; x <= radius; x += 1) {
            if (x * x + y * y <= radius * radius) {
              px(ctx, bx + x, by + y, '#6d28d9');
            }
          }
        }
        ctx.fillStyle = '#a855f7';
        px(ctx, bx - 1, by - 1, '#a855f7');
        px(ctx, bx, by - 1, '#a855f7');
        px(ctx, bx - 1, by, '#a855f7');
        ctx.fillStyle = '#e9d5ff';
        px(ctx, bx - 1, by - 2, '#e9d5ff');
        px(ctx, bx - 2, by - 1, '#e9d5ff');
        ctx.fillStyle = '#4c1d95';
        px(ctx, bx + 1, by + 1, '#4c1d95');
        px(ctx, bx + 2, by + 1, '#4c1d95');
      }
      ctx.fillStyle = 'rgba(192, 132, 252, 0.25)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.LifeCrystal) {
      // Faceted pink heart floating on a transparent background.
      ctx.fillStyle = '#7f1d4a';
      ctx.fillRect(3, 3, 4, 2);
      ctx.fillRect(9, 3, 4, 2);
      ctx.fillRect(2, 4, 5, 3);
      ctx.fillRect(9, 4, 5, 3);
      ctx.fillRect(2, 6, 12, 3);
      ctx.fillRect(3, 9, 10, 2);
      ctx.fillRect(5, 11, 6, 2);
      ctx.fillRect(7, 13, 2, 1);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(4, 4, 3, 2);
      ctx.fillRect(9, 4, 3, 2);
      ctx.fillRect(3, 5, 10, 4);
      ctx.fillRect(4, 9, 8, 2);
      ctx.fillRect(6, 11, 4, 1);
      ctx.fillStyle = '#f9a8d4';
      ctx.fillRect(4, 5, 3, 2);
      ctx.fillRect(7, 6, 4, 2);
      ctx.fillRect(5, 9, 5, 1);
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(5, 5, 2, 1);
      ctx.fillRect(8, 7, 2, 1);
      ctx.fillStyle = '#ffffff';
      px(ctx, 5, 4, '#ffffff');
      px(ctx, 11, 10, '#ffffff');
      ctx.fillStyle = '#be185d';
      px(ctx, 3, 8, '#be185d');
      px(ctx, 12, 7, '#be185d');
      return canvas;
    }
    if (tile === TileType.ChestTile) {
      // Gold-trimmed wooden chest.
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(1, 5, 14, 10);
      ctx.fillStyle = '#7c4a25';
      ctx.fillRect(2, 6, 12, 4);
      ctx.fillRect(2, 10, 12, 4);
      ctx.fillStyle = '#9c6230';
      ctx.fillRect(2, 6, 12, 2);
      ctx.fillRect(2, 10, 12, 1);
      ctx.fillStyle = '#5f3a1d';
      ctx.fillRect(2, 9, 12, 1);
      ctx.fillRect(5, 7, 1, 5);
      ctx.fillRect(10, 7, 1, 5);
      // Gold frame, lid seam and lock.
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(1, 5, 14, 1);
      ctx.fillRect(1, 14, 14, 1);
      ctx.fillRect(1, 5, 1, 10);
      ctx.fillRect(14, 5, 1, 10);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(2, 6, 1, 1);
      ctx.fillRect(13, 6, 1, 1);
      ctx.fillRect(2, 13, 1, 1);
      ctx.fillRect(13, 13, 1, 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(7, 11, 2, 3);
      ctx.fillStyle = '#7c4a25';
      ctx.fillRect(7, 11, 1, 2);
      ctx.fillStyle = '#fff7c2';
      px(ctx, 7, 12, '#fff7c2');
      return canvas;
    }
    if (tile === TileType.StorageChest) {
      // Refined oak storage chest: warm wood, dark iron bands and a gold lock.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(2, 14, 12, 2);
      ctx.fillStyle = '#3a2412';
      ctx.fillRect(1, 4, 14, 11);
      ctx.fillStyle = '#8f5a2d';
      ctx.fillRect(2, 5, 12, 9);
      // Domed oak lid with a lighter top highlight.
      ctx.fillStyle = '#a86a35';
      ctx.fillRect(2, 4, 12, 3);
      ctx.fillRect(3, 3, 10, 1);
      ctx.fillStyle = '#c98a4b';
      ctx.fillRect(3, 3, 9, 1);
      ctx.fillStyle = '#b97a3f';
      ctx.fillRect(2, 5, 12, 1);
      // Vertical oak planks.
      ctx.fillStyle = '#7a4a24';
      ctx.fillRect(5, 6, 1, 8);
      ctx.fillRect(10, 6, 1, 8);
      ctx.fillStyle = '#c2854a';
      ctx.fillRect(4, 6, 1, 8);
      ctx.fillRect(9, 6, 1, 8);
      // Lid seam.
      ctx.fillStyle = '#4a2c14';
      ctx.fillRect(2, 7, 12, 1);
      ctx.fillStyle = '#d19a5c';
      ctx.fillRect(2, 6, 12, 1);
      // Dark iron corner bands and rivets.
      ctx.fillStyle = '#2f2a26';
      ctx.fillRect(1, 4, 2, 11);
      ctx.fillRect(13, 4, 2, 11);
      ctx.fillRect(1, 13, 14, 2);
      ctx.fillStyle = '#4b443d';
      ctx.fillRect(1, 4, 1, 11);
      ctx.fillRect(13, 4, 1, 11);
      ctx.fillRect(2, 13, 12, 1);
      ctx.fillStyle = '#8b8178';
      px(ctx, 2, 5, '#8b8178');
      px(ctx, 13, 5, '#8b8178');
      px(ctx, 2, 12, '#8b8178');
      px(ctx, 13, 12, '#8b8178');
      // Gold lock plate with a dark keyhole.
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(6, 8, 4, 4);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(6, 8, 4, 1);
      ctx.fillRect(7, 8, 2, 5);
      ctx.fillStyle = '#fde68a';
      px(ctx, 7, 8, '#fde68a');
      ctx.fillStyle = '#3a2412';
      ctx.fillRect(7, 9, 2, 2);
      px(ctx, 7, 11, '#3a2412');
      px(ctx, 8, 11, '#3a2412');
      // Warm rim light from the top-left.
      ctx.fillStyle = 'rgba(255, 214, 150, 0.16)';
      ctx.fillRect(2, 4, 12, 1);
      return canvas;
    }
    if (tile === TileType.DoorClosed) {
      // Brown wooden door with iron hinges and a gold handle.
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(2, 1, 12, 14);
      ctx.fillStyle = '#8c5528';
      ctx.fillRect(3, 2, 10, 12);
      ctx.fillStyle = '#a86a33';
      ctx.fillRect(3, 2, 10, 1);
      ctx.fillRect(3, 2, 1, 12);
      ctx.fillStyle = '#6b3f1d';
      ctx.fillRect(12, 2, 1, 12);
      ctx.fillRect(3, 13, 10, 1);
      // Recessed panels.
      ctx.fillStyle = '#7a4a24';
      ctx.fillRect(5, 4, 6, 4);
      ctx.fillRect(5, 9, 6, 3);
      ctx.fillStyle = '#9a5f2e';
      ctx.fillRect(5, 4, 6, 1);
      ctx.fillRect(5, 9, 6, 1);
      // Iron hinges on the left edge.
      ctx.fillStyle = '#2f2a26';
      ctx.fillRect(2, 5, 3, 2);
      ctx.fillRect(2, 10, 3, 2);
      ctx.fillStyle = '#9ca3af';
      px(ctx, 3, 5, '#9ca3af');
      px(ctx, 3, 10, '#9ca3af');
      // Gold handle.
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(10, 8, 2, 2);
      ctx.fillStyle = '#fde68a';
      px(ctx, 10, 8, '#fde68a');
      return canvas;
    }
    if (tile === TileType.DoorOpen) {
      // Ajar door: translucent narrow wooden jambs framing the open passage.
      ctx.fillStyle = 'rgba(59, 36, 19, 0.62)';
      ctx.fillRect(1, 1, 3, 15);
      ctx.fillRect(12, 1, 3, 15);
      ctx.fillRect(1, 1, 14, 2);
      ctx.fillStyle = 'rgba(140, 85, 40, 0.55)';
      ctx.fillRect(2, 3, 1, 12);
      ctx.fillRect(13, 3, 1, 12);
      ctx.fillStyle = 'rgba(212, 162, 76, 0.7)';
      px(ctx, 2, 2, 'rgba(212, 162, 76, 0.7)');
      px(ctx, 13, 2, 'rgba(212, 162, 76, 0.7)');
      // Thin swung-open door leaf, leaning into the frame.
      ctx.fillStyle = 'rgba(140, 85, 40, 0.42)';
      ctx.fillRect(3, 4, 1, 11);
      ctx.fillRect(4, 5, 1, 9);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.8)';
      px(ctx, 4, 8, 'rgba(251, 191, 36, 0.8)');
      return canvas;
    }
    if (tile === TileType.Ash) {
      const rng = mulberry32(313);
      ctx.fillStyle = '#3b3b40';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#2f2f34', '#4a4a50', '#56565c', '#252529', '#616168'], 96);
      ctx.fillStyle = '#202024';
      ctx.fillRect(2, 3, 4, 3);
      ctx.fillRect(10, 8, 3, 4);
      ctx.fillRect(5, 11, 3, 2);
      ctx.fillStyle = '#6b6b73';
      ctx.fillRect(3, 2, 2, 1);
      ctx.fillRect(11, 7, 2, 1);
      ctx.fillRect(6, 10, 2, 1);
      // Faint cinders trapped in the ash.
      px(ctx, 7, 5, '#7c2d12');
      px(ctx, 13, 12, '#7c2d12');
      px(ctx, 1, 14, '#4a4a50');
      return canvas;
    }
    if (tile === TileType.Hellstone) {
      const rng = mulberry32(331);
      ctx.fillStyle = '#5c1a12';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#4a140e', '#7c2d1b', '#3d0f0a', '#8c3a22', '#672016'], 92);
      ctx.fillStyle = '#2b0a07';
      ctx.fillRect(2, 4, 4, 3);
      ctx.fillRect(10, 2, 3, 4);
      ctx.fillRect(7, 11, 5, 3);
      // Molten hellstone veins cutting through the dark rock.
      const veins: Array<[number, number]> = [
        [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [8, 4], [9, 5], [10, 5],
        [11, 6], [11, 7], [12, 8], [12, 9], [13, 10], [13, 11], [13, 12],
        [4, 8], [5, 8], [6, 9], [7, 9], [8, 10], [8, 11], [9, 12], [10, 12],
        [2, 12], [3, 12], [4, 13], [5, 13], [5, 14],
      ];
      for (const [x, y] of veins) {
        px(ctx, x, y, '#f97316');
      }
      const hotCore: Array<[number, number]> = [
        [5, 3], [7, 4], [9, 5], [11, 6], [12, 8], [13, 10],
        [6, 9], [8, 10], [9, 12], [4, 12], [5, 13],
      ];
      for (const [x, y] of hotCore) {
        px(ctx, x, y, '#fde047');
      }
      px(ctx, 6, 3, '#fef3c7');
      px(ctx, 8, 9, '#fef3c7');
      px(ctx, 12, 9, '#fef3c7');
      ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.ObsidianBrick) {
      ctx.fillStyle = '#0b0b18';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      const brickRows: Array<[number, number]> = [
        [0, 0],
        [4, 4],
        [8, 8],
        [12, 12],
      ];
      for (const [y, offset] of brickRows) {
        for (let bx = -offset; bx < SPRITE_SIZE; bx += 8) {
          ctx.fillStyle = offset % 8 === 0 ? '#1d1b38' : '#221f42';
          ctx.fillRect(Math.max(0, bx), y, Math.min(7, 16 - Math.max(0, bx)), 3);
          ctx.fillStyle = '#312e81';
          ctx.fillRect(Math.max(0, bx), y, Math.min(6, 16 - Math.max(0, bx)), 1);
          if (bx + 1 >= 0 && bx + 1 < SPRITE_SIZE) {
            ctx.fillStyle = '#4f46e5';
            px(ctx, bx + 1, y, '#4f46e5');
          }
        }
      }
      ctx.fillStyle = '#070711';
      ctx.fillRect(0, 3, 16, 1);
      ctx.fillRect(0, 7, 16, 1);
      ctx.fillRect(0, 11, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillStyle = 'rgba(99, 102, 241, 0.12)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.DungeonBrick) {
      const rng = mulberry32(367);
      ctx.fillStyle = '#1f2b40';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#25334d', '#2d3d5a', '#1b2638', '#34465f', '#223049'], 90);
      // Offset blue-grey brick courses with pale mortar lines.
      for (let row = 0; row < 4; row += 1) {
        const brickY = row * 4;
        const offset = row % 2 === 0 ? 0 : 5;
        for (let bx = -offset; bx < SPRITE_SIZE; bx += 10) {
          const left = Math.max(0, bx);
          const width = Math.min(9, SPRITE_SIZE - left);
          if (width <= 0) {
            continue;
          }
          ctx.fillStyle = row % 2 === 0 ? '#3b4d6b' : '#33445f';
          ctx.fillRect(left, brickY + 1, width, 2);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(left, brickY + 1, Math.min(width, 4), 1);
        }
      }
      ctx.fillStyle = '#141d2c';
      ctx.fillRect(0, 3, SPRITE_SIZE, 1);
      ctx.fillRect(0, 7, SPRITE_SIZE, 1);
      ctx.fillRect(0, 11, SPRITE_SIZE, 1);
      ctx.fillRect(0, 15, SPRITE_SIZE, 1);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.MythrilOre) {
      const rng = mulberry32(509);
      ctx.fillStyle = '#5a6372';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#4b5463', '#667080', '#3f4756'], 65);
      // Emerald-teal Mythril crystal clusters embedded in stone
      const specks: Array<[number, number, number, number]> = [
        [2, 2, 4, 3],
        [9, 3, 5, 4],
        [4, 8, 5, 4],
        [10, 10, 4, 4],
      ];
      for (const [ox, oy, ow, oh] of specks) {
        ctx.fillStyle = '#0f766e';
        ctx.fillRect(ox, oy, ow, oh);
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(ox + 1, oy, Math.max(1, ow - 2), Math.max(1, oh - 1));
        ctx.fillStyle = '#99f6e4';
        ctx.fillRect(ox + 1, oy, 2, 1);
      }
      return canvas;
    }
    if (tile === TileType.AdamantiteOre) {
      const rng = mulberry32(521);
      ctx.fillStyle = '#545c6b';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#434b59', '#626b7a', '#39404d'], 65);
      // Crimson-rose Adamantite crystal veins
      const specks: Array<[number, number, number, number]> = [
        [2, 3, 4, 4],
        [8, 2, 5, 3],
        [5, 8, 5, 4],
        [11, 9, 3, 5],
      ];
      for (const [ox, oy, ow, oh] of specks) {
        ctx.fillStyle = '#9f1239';
        ctx.fillRect(ox, oy, ow, oh);
        ctx.fillStyle = '#e11d48';
        ctx.fillRect(ox + 1, oy + 1, Math.max(1, ow - 2), Math.max(1, oh - 2));
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(ox + 1, oy + 1, 2, 1);
      }
      return canvas;
    }
    if (tile === TileType.LavaTile) {
      const rng = mulberry32(349);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#dc2626', '#f97316', '#c2410c', '#fb923c', '#b91c1c'], 40);
      // Bright molten wave crests.
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 3, 16, 2);
      ctx.fillRect(0, 9, 16, 2);
      ctx.fillRect(0, 14, 16, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(1, 2, 4, 1);
      ctx.fillRect(7, 2, 6, 1);
      ctx.fillRect(3, 8, 5, 1);
      ctx.fillRect(11, 8, 4, 1);
      ctx.fillRect(0, 13, 6, 1);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(2, 2, 2, 1);
      ctx.fillRect(9, 2, 2, 1);
      ctx.fillRect(4, 8, 2, 1);
      ctx.fillRect(12, 8, 1, 1);
      px(ctx, 14, 4, '#fde68a');
      px(ctx, 5, 11, '#fde68a');
      px(ctx, 10, 12, '#fff7c2');
      ctx.fillStyle = 'rgba(254, 240, 138, 0.14)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.SnowBlock) {
      const rng = mulberry32(601);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#f8fafc', '#e2e8f0', '#cbd5e1', '#dbeafe', '#f1f5f9'], 82);
      // Soft powdery drift cap and rounded mounds.
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, SPRITE_SIZE, 3);
      ctx.fillRect(2, 3, 6, 2);
      ctx.fillRect(10, 3, 4, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 1, 5, 1);
      ctx.fillRect(11, 2, 3, 1);
      // Layered blue-grey shadow pockets under the drifts.
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(1, 9, 5, 2);
      ctx.fillRect(9, 11, 4, 2);
      ctx.fillRect(5, 14, 6, 2);
      ctx.fillStyle = '#b6c4d4';
      ctx.fillRect(2, 12, 3, 1);
      ctx.fillRect(12, 8, 2, 1);
      // Bright ice-blue sparkles catching the light.
      ctx.fillStyle = '#bae6fd';
      px(ctx, 4, 6, '#bae6fd');
      px(ctx, 13, 4, '#bae6fd');
      px(ctx, 8, 10, '#bae6fd');
      ctx.fillStyle = '#ffffff';
      px(ctx, 6, 5, '#ffffff');
      px(ctx, 11, 12, '#ffffff');
      px(ctx, 14, 13, '#e0f2fe');
      return canvas;
    }
    if (tile === TileType.IceBlock) {
      const rng = mulberry32(617);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#7dd3fc', '#38bdf8', '#0284c7', '#0ea5e9', '#bae6fd'], 64);
      // Translucent glacial body with a darker frozen core.
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(1, 1, 6, 5);
      ctx.fillRect(9, 8, 5, 4);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(10, 2, 4, 3);
      ctx.fillRect(3, 10, 4, 3);
      // Diagonal white crystal facet lines.
      ctx.strokeStyle = 'rgba(240, 249, 255, 0.82)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0.5, 12.5);
      ctx.lineTo(6.5, 6.5);
      ctx.lineTo(12.5, 0.5);
      ctx.moveTo(4.5, 15.5);
      ctx.lineTo(11.5, 8.5);
      ctx.lineTo(15.5, 4.5);
      ctx.moveTo(9.5, 15.5);
      ctx.lineTo(15.5, 9.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0.5, 6.5);
      ctx.lineTo(4.5, 10.5);
      ctx.moveTo(11.5, 3.5);
      ctx.lineTo(15.5, 7.5);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      px(ctx, 3, 3, '#ffffff');
      px(ctx, 12, 6, '#ffffff');
      px(ctx, 7, 13, '#e0f2fe');
      return canvas;
    }
    if (tile === TileType.SandBlock) {
      const rng = mulberry32(631);
      ctx.fillStyle = '#fcd34d';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#fde68a', '#fcd34d', '#f59e0b', '#fbbf24', '#fef3c7'], 88);
      // Warm rippling wind-wave crests.
      ctx.fillStyle = '#fde68a';
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const y = 3 + Math.round(Math.sin(x * 0.85) * 1.4);
        ctx.fillRect(x, y, 1, 1);
        ctx.fillRect(x, y + 6, 1, 1);
      }
      ctx.fillStyle = '#f59e0b';
      for (let x = 1; x < SPRITE_SIZE; x += 2) {
        const y = 4 + Math.round(Math.sin(x * 0.85) * 1.4);
        if (x % 4 === 1) {
          ctx.fillRect(x, y + 1, 2, 1);
        }
      }
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(0, 7, SPRITE_SIZE, 1);
      ctx.fillRect(2, 13, 11, 1);
      // Tiny dark pebble speckles.
      ctx.fillStyle = '#b45309';
      px(ctx, 3, 5, '#b45309');
      px(ctx, 11, 9, '#b45309');
      px(ctx, 6, 12, '#b45309');
      px(ctx, 13, 14, '#92400e');
      px(ctx, 8, 2, '#92400e');
      return canvas;
    }
    if (tile === TileType.SandstoneBlock) {
      const rng = mulberry32(647);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#b45309', '#d97706', '#f59e0b', '#92400e', '#fbbf24'], 76);
      // Horizontal sedimentary strata slabs.
      const strataRows: ReadonlyArray<readonly [number, number, string]> = [
        [0, 3, '#f59e0b'],
        [4, 3, '#b45309'],
        [8, 3, '#d97706'],
        [12, 3, '#b45309'],
      ];
      for (const [rowY, rowH, color] of strataRows) {
        ctx.fillStyle = color;
        ctx.fillRect(0, rowY, SPRITE_SIZE, rowH);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(0, rowY, SPRITE_SIZE, 1);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(0, rowY + rowH, SPRITE_SIZE, 1);
      }
      // Sedimentary cracks splitting the slabs.
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(2.5, 0.5);
      ctx.lineTo(4.5, 3.5);
      ctx.lineTo(3.5, 6.5);
      ctx.moveTo(11.5, 4.5);
      ctx.lineTo(13.5, 7.5);
      ctx.lineTo(12.5, 10.5);
      ctx.moveTo(6.5, 8.5);
      ctx.lineTo(8.5, 11.5);
      ctx.lineTo(7.5, 14.5);
      ctx.moveTo(14.5, 12.5);
      ctx.lineTo(13.5, 15.5);
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      px(ctx, 5, 2, '#fde68a');
      px(ctx, 9, 6, '#fde68a');
      px(ctx, 2, 10, '#fde68a');
      return canvas;
    }
    if (tile === TileType.HardenedSandstone) {
      const rng = mulberry32(2901);
      // Warm fossil-ochre sandstone body with crisp sedimentary strata.
      ctx.fillStyle = '#b67b42';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#a86f3b', '#b67b42', '#8f592a', '#c08850', '#9c6434'], 82);
      const fossilStrata: ReadonlyArray<readonly [number, number, string]> = [
        [0, 3, '#c08850'],
        [4, 2, '#8f592a'],
        [7, 3, '#b67b42'],
        [11, 2, '#8f592a'],
        [14, 2, '#b67b42'],
      ];
      for (const [rowY, rowH, color] of fossilStrata) {
        ctx.fillStyle = color;
        ctx.fillRect(0, rowY, SPRITE_SIZE, rowH);
        ctx.fillStyle = '#5e3619';
        ctx.fillRect(0, rowY + rowH - 1, SPRITE_SIZE, 1);
      }
      ctx.fillStyle = '#5e3619';
      ctx.fillRect(0, 6, SPRITE_SIZE, 1);
      ctx.fillRect(0, 13, SPRITE_SIZE, 1);
      // Crisp pale fossil bone fragments and shell curls.
      ctx.fillStyle = '#e4c394';
      ctx.fillRect(2, 2, 3, 1);
      ctx.fillRect(4, 1, 1, 2);
      ctx.fillRect(9, 4, 2, 1);
      ctx.fillRect(11, 3, 1, 2);
      ctx.fillRect(5, 8, 1, 3);
      ctx.fillRect(6, 10, 2, 1);
      ctx.fillRect(12, 9, 3, 1);
      ctx.fillRect(13, 8, 1, 1);
      ctx.fillRect(3, 12, 2, 1);
      px(ctx, 15, 2, '#f2d8ab');
      px(ctx, 8, 6, '#f2d8ab');
      px(ctx, 10, 13, '#e4c394');
      ctx.fillStyle = '#5e3619';
      px(ctx, 3, 3, '#5e3619');
      px(ctx, 10, 11, '#5e3619');
      return canvas;
    }
    if (tile === TileType.FrozenIceBrick) {
      const rng = mulberry32(2917);
      // Faceted crystalline frost-blue block.
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#7dd3fc', '#38bdf8', '#0284c7', '#0ea5e9', '#5cc8f5'], 66);
      // Brick/facet seams and cool frozen core slabs.
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 5, SPRITE_SIZE, 1);
      ctx.fillRect(0, 11, SPRITE_SIZE, 1);
      ctx.fillRect(7, 0, 1, 5);
      ctx.fillRect(3, 6, 1, 5);
      ctx.fillRect(12, 12, 1, 4);
      ctx.fillStyle = '#1d9fe0';
      ctx.fillRect(1, 1, 6, 3);
      ctx.fillRect(9, 7, 5, 3);
      ctx.fillRect(4, 13, 6, 2);
      // Crisp diagonal specular glints across the crystal facets.
      const glints: ReadonlyArray<readonly [number, number]> = [
        [1, 4], [2, 3], [3, 2], [4, 1],
        [9, 10], [10, 9], [11, 8], [12, 7],
        [5, 15], [6, 14], [7, 13],
      ];
      for (const [gx, gy] of glints) {
        px(ctx, gx, gy, '#e0f2fe');
      }
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(10, 5, 2, 1);
      ctx.fillRect(5, 9, 2, 1);
      ctx.fillStyle = '#f0f9ff';
      px(ctx, 2, 2, '#f0f9ff');
      px(ctx, 13, 3, '#f0f9ff');
      px(ctx, 8, 8, '#f0f9ff');
      ctx.fillStyle = '#0369a1';
      px(ctx, 14, 9, '#0369a1');
      px(ctx, 3, 10, '#0369a1');
      return canvas;
    }
    if (tile === TileType.HiveBlock) {
      // Amber-gold hexagonal honeycomb tile.
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      const combCenters: ReadonlyArray<readonly [number, number]> = [
        [4, 3], [11, 3], [1, 9], [8, 9], [14, 9], [4, 14], [11, 14],
      ];
      for (const [hx, hy] of combCenters) {
        // Hex outline rows: 2, 4, 4, 4, 2 pixels wide.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(hx, hy - 2, 2, 1);
        ctx.fillRect(hx - 1, hy - 1, 4, 3);
        ctx.fillRect(hx, hy + 2, 2, 1);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(hx, hy - 1, 2, 1);
        ctx.fillRect(hx - 1, hy, 4, 1);
        ctx.fillRect(hx, hy + 1, 2, 1);
        ctx.fillStyle = '#fbbf24';
        px(ctx, hx, hy - 1, '#fbbf24');
        px(ctx, hx - 1, hy, '#fbbf24');
        ctx.fillStyle = '#92400e';
        px(ctx, hx + 1, hy + 1, '#92400e');
      }
      // Glowing honey drips between cells.
      ctx.fillStyle = '#fbbf24';
      px(ctx, 7, 4, '#fbbf24');
      px(ctx, 7, 5, '#fbbf24');
      px(ctx, 12, 8, '#fbbf24');
      px(ctx, 2, 13, '#fde68a');
      px(ctx, 15, 1, '#fde68a');
      ctx.fillStyle = '#fde68a';
      px(ctx, 8, 0, '#fde68a');
      return canvas;
    }
    if (tile === TileType.CursedEbonstone) {
      const rng = mulberry32(2933);
      // Dark corrupted violet-slate stone.
      ctx.fillStyle = '#241738';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#3b2a54', '#241738', '#140b24', '#2f2046', '#453063'], 88);
      ctx.fillStyle = '#140b24';
      ctx.fillRect(2, 3, 4, 2);
      ctx.fillRect(10, 8, 4, 2);
      ctx.fillRect(4, 12, 3, 2);
      ctx.fillStyle = '#3b2a54';
      ctx.fillRect(3, 2, 2, 1);
      ctx.fillRect(11, 7, 2, 1);
      ctx.fillRect(6, 5, 3, 1);
      // Glowing neon chartreuse cursed-flame cracks.
      const cursedCracks: ReadonlyArray<readonly [number, number]> = [
        [4, 1], [5, 2], [5, 3], [6, 4], [7, 5], [8, 6], [9, 7], [10, 8],
        [11, 9], [2, 9], [3, 10], [3, 11], [12, 3], [13, 4], [13, 5],
        [6, 12], [7, 13], [8, 14], [14, 12], [15, 13],
      ];
      for (const [cx, cy] of cursedCracks) {
        px(ctx, cx, cy, '#84cc16');
      }
      ctx.fillStyle = '#bef264';
      px(ctx, 5, 3, '#bef264');
      px(ctx, 8, 6, '#bef264');
      px(ctx, 10, 8, '#bef264');
      px(ctx, 3, 10, '#bef264');
      px(ctx, 13, 4, '#bef264');
      px(ctx, 7, 13, '#bef264');
      ctx.fillStyle = '#4d7c0f';
      px(ctx, 4, 2, '#4d7c0f');
      px(ctx, 9, 9, '#4d7c0f');
      px(ctx, 12, 14, '#4d7c0f');
      ctx.fillStyle = 'rgba(132, 204, 22, 0.10)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return canvas;
    }
    if (tile === TileType.JungleGrass) {
      const rng = mulberry32(659);
      ctx.fillStyle = '#57413c';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#44332f', '#6b4f48', '#57413c', '#3c2b28', '#7a5a50'], 88);
      // Rich lush grass tufts crowning the mud.
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const depth = 3 + Math.floor(rng() * 3);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(x, 0, 1, depth);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(x, 0, 1, Math.max(1, depth - 1));
        if (rng() > 0.45) {
          ctx.fillStyle = '#84cc16';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.7) {
          ctx.fillStyle = '#bef264';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.52) {
          ctx.fillStyle = '#166534';
          ctx.fillRect(x, depth, 1, 1);
        }
      }
      // Hanging roots and bright leafy fringe.
      ctx.fillStyle = '#14532d';
      ctx.fillRect(0, 5, SPRITE_SIZE, 1);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(2, 6, 1, 2);
      ctx.fillRect(7, 6, 1, 3);
      ctx.fillRect(12, 6, 1, 2);
      ctx.fillStyle = '#84cc16';
      px(ctx, 4, 2, '#84cc16');
      px(ctx, 9, 2, '#bef264');
      px(ctx, 14, 3, '#84cc16');
      ctx.fillStyle = '#6b4f48';
      ctx.fillRect(3, 10, 3, 2);
      ctx.fillRect(10, 12, 2, 1);
      return canvas;
    }
    if (tile === TileType.MudBlock) {
      const rng = mulberry32(673);
      ctx.fillStyle = '#57413c';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#44332f', '#6b4f48', '#57413c', '#3c2b28', '#7a5a50'], 96);
      // Mottled clods of damp jungle earth.
      ctx.fillStyle = '#44332f';
      ctx.fillRect(2, 3, 4, 3);
      ctx.fillRect(10, 8, 4, 3);
      ctx.fillRect(5, 12, 3, 2);
      ctx.fillStyle = '#6b4f48';
      ctx.fillRect(9, 2, 3, 2);
      ctx.fillRect(3, 8, 3, 2);
      ctx.fillRect(12, 12, 2, 2);
      ctx.fillStyle = '#3c2b28';
      ctx.fillRect(6, 6, 2, 1);
      ctx.fillRect(13, 5, 2, 1);
      ctx.fillRect(1, 14, 3, 1);
      // Faint olive moss in the crevices.
      px(ctx, 2, 7, '#4d5c33');
      px(ctx, 11, 11, '#4d5c33');
      px(ctx, 7, 14, '#5c6b38');
      ctx.fillStyle = '#7a5a50';
      px(ctx, 4, 2, '#7a5a50');
      px(ctx, 12, 9, '#7a5a50');
      return canvas;
    }
    if (tile === TileType.GoldOre) {
      // Dark stone laced with fat, gleaming gold veins.
      const rng = mulberry32(701);
      paintStoneBase(ctx, 701);
      const goldBlobs: Array<[number, number, number]> = [
        [3, 3, 2],
        [10, 2, 2],
        [5, 9, 3],
        [12, 11, 2],
      ];
      for (const [bx, by, radius] of goldBlobs) {
        ctx.fillStyle = '#b45309';
        for (let y = -radius; y <= radius; y += 1) {
          for (let x = -radius; x <= radius; x += 1) {
            if (x * x + y * y <= radius * radius) {
              px(ctx, bx + x, by + y, '#b45309');
            }
          }
        }
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(bx - radius + 1, by - 1, radius * 2 - 1, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx - 1, by - 1, 2, 2);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(bx - 1, by - 1, 1, 1);
      }
      ctx.fillStyle = '#facc15';
      ctx.fillRect(4, 6, 3, 1);
      ctx.fillRect(9, 7, 2, 1);
      ctx.fillRect(5, 12, 1, 3);
      ctx.fillStyle = '#fde68a';
      px(ctx, 6, 6, '#fde68a');
      px(ctx, 11, 4, '#fde68a');
      px(ctx, 13, 10, '#fde68a');
      if (rng() > 0.4) {
        px(ctx, 2, 7, '#fef9c3');
      }
      return canvas;
    }
    if (tile === TileType.GemOre) {
      // Stone studded with luminous cyan crystal shards.
      paintStoneBase(ctx, 733);
      const shards: Array<[number, number, number]> = [
        [4, 5, 2],
        [11, 3, 1],
        [10, 10, 2],
        [3, 11, 1],
      ];
      for (const [cx, cy, radius] of shards) {
        for (let row = -radius; row <= radius; row += 1) {
          const half = radius - Math.abs(row) + 1;
          ctx.fillStyle = '#0e7490';
          ctx.fillRect(cx - half, cy + row, half * 2 + 1, 1);
          ctx.fillStyle = '#22d3ee';
          ctx.fillRect(cx - half + 1, cy + row, Math.max(1, half * 2 - 1), 1);
          if (row < 0) {
            ctx.fillStyle = '#a5f3fc';
            ctx.fillRect(cx - half + 1, cy + row, 1, 1);
          }
        }
        ctx.fillStyle = '#ecfeff';
        px(ctx, cx, cy - radius, '#ecfeff');
        px(ctx, cx - radius + 1, cy, '#ecfeff');
        ctx.fillStyle = '#0891b2';
        px(ctx, cx + radius, cy + 1, '#0891b2');
      }
      ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      ctx.fillStyle = '#ffffff';
      px(ctx, 8, 2, '#ffffff');
      px(ctx, 13, 8, '#a5f3fc');
      return canvas;
    }
    if (tile === TileType.GlowingMushroomGrass) {
      // Damp cavern mud crowned by luminous blue mycelium.
      const rng = mulberry32(757);
      ctx.fillStyle = '#3f2f2a';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#342622', '#4a3832', '#2d211d', '#523e36'], 82);
      ctx.fillStyle = '#2a1f1b';
      ctx.fillRect(2, 8, 4, 2);
      ctx.fillRect(10, 12, 3, 2);
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const depth = 3 + Math.floor(rng() * 3);
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(x, 0, 1, depth);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(x, 0, 1, Math.max(1, depth - 1));
        if (rng() > 0.5) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.72) {
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.55) {
          ctx.fillStyle = '#1e40af';
          ctx.fillRect(x, depth, 1, 1);
        }
      }
      ctx.fillStyle = '#172554';
      ctx.fillRect(0, 5, SPRITE_SIZE, 1);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(2, 6, 1, 2);
      ctx.fillRect(7, 6, 1, 3);
      ctx.fillRect(12, 6, 1, 2);
      ctx.fillStyle = '#60a5fa';
      px(ctx, 4, 2, '#60a5fa');
      px(ctx, 9, 2, '#93c5fd');
      px(ctx, 14, 3, '#60a5fa');
      // Faint bioluminescent glow lifting off the cap.
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.fillRect(0, 0, SPRITE_SIZE, 3);
      ctx.fillStyle = '#bae6fd';
      px(ctx, 5, 1, '#bae6fd');
      px(ctx, 11, 1, '#e0f2fe');
      return canvas;
    }
    if (tile === TileType.GlowingMushroom) {
      // Transparent tile carrying a cluster of glowing blue mushrooms.
      const glow = ctx.createRadialGradient(8, 9, 1, 8, 9, 8);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 1, SPRITE_SIZE, SPRITE_SIZE - 1);

      // Stems.
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, 8, 3, 6);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(8, 8, 1, 6);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 8, 1, 5);
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(11, 11, 2, 3);
      ctx.fillRect(3, 12, 2, 2);

      // Big azure cap with bright spots.
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(3, 5, 10, 4);
      ctx.fillRect(4, 3, 8, 3);
      ctx.fillRect(5, 2, 6, 2);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(4, 5, 8, 3);
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(5, 4, 6, 2);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(5, 4, 4, 1);
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(6, 3, 2, 1);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(4, 5, 1, 1);
      ctx.fillRect(10, 6, 1, 1);
      ctx.fillStyle = '#e0f2fe';
      px(ctx, 6, 4, '#e0f2fe');
      px(ctx, 9, 5, '#e0f2fe');
      // Small mushroom caps.
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(10, 10, 4, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(11, 10, 2, 1);
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(2, 11, 3, 2);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(3, 11, 1, 1);
      // Drifting spores.
      ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
      px(ctx, 13, 2, 'rgba(186, 230, 253, 0.8)');
      px(ctx, 2, 6, 'rgba(147, 197, 253, 0.7)');
      px(ctx, 12, 7, 'rgba(224, 242, 254, 0.8)');
      return canvas;
    }
    if (tile === TileType.Cobweb) {
      // Silky strands spanning the tile with a few dew beads.
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.68)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0.5, 0.5);
      ctx.lineTo(15.5, 15.5);
      ctx.moveTo(15.5, 0.5);
      ctx.lineTo(0.5, 15.5);
      ctx.moveTo(0.5, 0.5);
      ctx.lineTo(8, 12);
      ctx.moveTo(15.5, 0.5);
      ctx.lineTo(8, 12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, 5.5);
      ctx.lineTo(5.5, 0);
      ctx.moveTo(0, 11.5);
      ctx.lineTo(11.5, 0);
      ctx.moveTo(16, 4.5);
      ctx.lineTo(4.5, 16);
      ctx.moveTo(16, 10.5);
      ctx.lineTo(10.5, 16);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.4)';
      ctx.beginPath();
      ctx.moveTo(3.5, 3.5);
      ctx.lineTo(12.5, 12.5);
      ctx.moveTo(12.5, 3.5);
      ctx.lineTo(3.5, 12.5);
      ctx.stroke();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      px(ctx, 3, 4, 'rgba(224, 242, 254, 0.9)');
      px(ctx, 12, 5, 'rgba(224, 242, 254, 0.9)');
      px(ctx, 7, 12, 'rgba(226, 232, 240, 0.85)');
      px(ctx, 13, 11, 'rgba(241, 245, 249, 0.7)');
      return canvas;
    }
    if (tile === TileType.CavePot) {
      // Hand-thrown clay pot resting on the cave floor.
      ctx.fillStyle = 'rgba(2, 6, 23, 0.3)';
      ctx.fillRect(2, 15, 12, 1);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 6, 8, 2);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(4, 5, 8, 1);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(3, 8, 10, 7);
      ctx.fillRect(4, 7, 8, 1);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(5, 8, 6, 1);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 9, 4, 5);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(4, 9, 1, 5);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(11, 9, 1, 5);
      ctx.fillRect(3, 14, 10, 1);
      ctx.fillStyle = '#5c2e0b';
      ctx.fillRect(7, 11, 1, 2);
      ctx.fillRect(8, 12, 2, 1);
      ctx.fillStyle = '#fbbf24';
      px(ctx, 6, 5, '#fbbf24');
      px(ctx, 9, 6, '#fbbf24');
      ctx.fillStyle = '#eab308';
      ctx.fillRect(2, 5, 1, 3);
      ctx.fillRect(13, 5, 1, 3);
      ctx.fillStyle = '#ca8a04';
      px(ctx, 2, 8, '#ca8a04');
      px(ctx, 13, 8, '#ca8a04');
      return canvas;
    }
    if (tile === TileType.Coral) {
      // Branching tropical reef coral on a dark, rounded live-rock base.
      ctx.fillStyle = '#881337';
      ctx.fillRect(4, 13, 9, 3);
      ctx.fillRect(5, 12, 7, 1);
      ctx.fillStyle = '#9f1239';
      ctx.fillRect(3, 14, 11, 1);

      // Central trunk and its two raised coral buds.
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(7, 5, 3, 8);
      ctx.fillRect(7, 2, 3, 4);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(7, 6, 1, 7);
      ctx.fillRect(7, 2, 1, 3);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(8, 1, 2, 2);
      ctx.fillRect(7, 1, 1, 1);

      // Left branch sweeping up and out.
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(5, 9, 3, 2);
      ctx.fillRect(3, 7, 3, 3);
      ctx.fillRect(2, 4, 3, 4);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(5, 9, 1, 2);
      ctx.fillRect(3, 7, 1, 2);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(2, 3, 2, 2);
      ctx.fillRect(1, 4, 1, 2);

      // Right branch with a wider coral fan.
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(9, 9, 3, 2);
      ctx.fillRect(11, 6, 3, 4);
      ctx.fillRect(12, 3, 3, 4);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(11, 7, 1, 3);
      ctx.fillRect(13, 4, 1, 3);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(12, 2, 2, 2);
      ctx.fillRect(14, 3, 1, 2);

      // Deep shadow pockets and tiny polyp glints.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(4, 12, 1, 2);
      ctx.fillRect(11, 12, 2, 2);
      ctx.fillRect(9, 5, 1, 2);
      ctx.fillStyle = '#fecdd3';
      px(ctx, 8, 4, '#fecdd3');
      px(ctx, 3, 6, '#fecdd3');
      px(ctx, 13, 5, '#fecdd3');
      px(ctx, 6, 10, '#fecdd3');
      return canvas;
    }
    if (tile === TileType.Seashell) {
      // Ivory fan shell resting flat on the sand with a small starfish.
      ctx.fillStyle = 'rgba(120, 53, 15, 0.28)';
      ctx.fillRect(2, 14, 12, 2);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 3, 8, 1);
      ctx.fillRect(3, 4, 10, 3);
      ctx.fillRect(2, 7, 12, 5);
      ctx.fillRect(3, 12, 10, 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(5, 4, 6, 2);
      ctx.fillRect(4, 6, 8, 4);
      ctx.fillRect(3, 9, 10, 3);
      ctx.fillRect(4, 12, 8, 1);
      // Pink radial ribs fanning from the hinge.
      ctx.fillStyle = '#f9a8d4';
      ctx.fillRect(7, 5, 1, 8);
      ctx.fillRect(5, 6, 1, 7);
      ctx.fillRect(9, 6, 1, 7);
      ctx.fillRect(4, 9, 1, 4);
      ctx.fillRect(10, 9, 1, 4);
      ctx.fillRect(6, 5, 1, 2);
      ctx.fillRect(8, 5, 1, 2);
      // Soft ivory highlights along the crown.
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(5, 4, 3, 1);
      ctx.fillRect(7, 4, 2, 1);
      ctx.fillRect(3, 8, 2, 1);
      ctx.fillRect(10, 7, 2, 1);
      // Tiny orange starfish accent.
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(11, 10, 3, 1);
      ctx.fillRect(12, 9, 1, 3);
      ctx.fillRect(11, 11, 1, 1);
      ctx.fillRect(13, 9, 1, 1);
      ctx.fillStyle = '#fda4af';
      px(ctx, 12, 10, '#fda4af');
      ctx.fillStyle = '#78350f';
      ctx.fillRect(6, 13, 4, 1);
      return canvas;
    }
    if (tile === TileType.PalmTrunk) {
      // 10px-wide warm palm trunk with broad, offset growth rings.
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(3, 0, 10, SPRITE_SIZE);
      ctx.fillStyle = '#b4834b';
      ctx.fillRect(4, 0, 8, SPRITE_SIZE);
      ctx.fillStyle = '#e2b87d';
      ctx.fillRect(4, 0, 2, SPRITE_SIZE);
      ctx.fillStyle = '#8a5a2e';
      ctx.fillRect(10, 0, 2, SPRITE_SIZE);
      for (let y = 1; y < SPRITE_SIZE; y += 5) {
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(4, y, 8, 1);
        ctx.fillStyle = '#e2b87d';
        ctx.fillRect(4, y + 1, 8, 1);
        ctx.fillStyle = '#c99558';
        ctx.fillRect(5, y + 2, 5, 1);
      }
      // Staggered notches and fibrous grain.
      ctx.fillStyle = '#7a4d28';
      ctx.fillRect(8, 3, 2, 1);
      ctx.fillRect(6, 8, 2, 1);
      ctx.fillRect(9, 12, 1, 1);
      ctx.fillStyle = '#5a3719';
      px(ctx, 4, 3, '#5a3719');
      px(ctx, 11, 7, '#5a3719');
      px(ctx, 4, 13, '#5a3719');
      ctx.fillStyle = '#f0cf98';
      ctx.fillRect(5, 2, 1, 1);
      ctx.fillRect(5, 7, 1, 1);
      ctx.fillRect(6, 12, 1, 1);
      return canvas;
    }
    if (tile === TileType.PalmLeaves) {
      // Feathery palm crown: arching stems with drooping leaflets.
      const fronds: ReadonlyArray<readonly [number, number, number]> = [
        [-1, 1, 9],
        [1, 1, 9],
        [-0.7, 0.4, 7],
        [0.7, 0.4, 7],
        [0, 1, 6],
      ];
      for (const [dirX, dirY, steps] of fronds) {
        for (let i = 0; i < steps; i += 1) {
          const x = Math.round(8 + dirX * i);
          const y = Math.round(13 - dirY * i + (i * i) / 14);
          if (x < 0 || x >= SPRITE_SIZE || y < 0 || y >= SPRITE_SIZE) {
            continue;
          }
          // Dark central vein.
          px(ctx, x, y, '#14532d');
          // Leaflets fan out on both sides of the vein, drooping at the tip.
          const spread = i < 3 ? 1 : 2;
          ctx.fillStyle = i % 2 === 0 ? '#16a34a' : '#4ade80';
          ctx.fillRect(x - 1, y - spread, 1, 1);
          ctx.fillRect(x + 1, y - spread, 1, 1);
          if (i > 1) {
            ctx.fillStyle = i % 3 === 0 ? '#22c55e' : '#16a34a';
            ctx.fillRect(x - 1, y + 1, 1, 1);
            ctx.fillRect(x + 1, y + 1, 1, 1);
          }
          if (i === steps - 1) {
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(x, y - 1, 1, 1);
            ctx.fillRect(x, y + 1, 1, 1);
          }
        }
      }
      // Bright sunlit frond crests and deep shadow gaps.
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(7, 6, 1, 1);
      ctx.fillRect(9, 5, 1, 1);
      ctx.fillRect(4, 8, 1, 1);
      ctx.fillRect(11, 8, 1, 1);
      ctx.fillStyle = '#86efac';
      px(ctx, 8, 4, '#86efac');
      px(ctx, 3, 7, '#86efac');
      px(ctx, 12, 7, '#86efac');
      ctx.fillStyle = '#14532d';
      ctx.fillRect(7, 12, 2, 2);
      ctx.fillRect(6, 10, 1, 1);
      ctx.fillRect(9, 10, 1, 1);
      // Coconuts tucked into the crown base.
      ctx.fillStyle = '#5c3a1d';
      ctx.fillRect(6, 13, 2, 2);
      ctx.fillRect(9, 13, 2, 2);
      ctx.fillStyle = '#8b5a2b';
      px(ctx, 6, 13, '#8b5a2b');
      px(ctx, 9, 13, '#8b5a2b');
      return canvas;
    }
    if (tile === TileType.PressurePlate) {
      // Flat stone pressure plate hugging the floor: rows 13..15 only, so the
      // empty space above stays transparent for the player to stand on.
      ctx.fillStyle = '#2b1c19';
      ctx.fillRect(1, 15, 14, 1);
      ctx.fillStyle = '#5a332b';
      ctx.fillRect(1, 14, 14, 1);
      ctx.fillStyle = '#7c4a3f';
      ctx.fillRect(1, 13, 14, 1);
      ctx.fillStyle = '#a86a55';
      ctx.fillRect(2, 13, 12, 1);
      ctx.fillStyle = '#4a2b24';
      ctx.fillRect(1, 13, 1, 2);
      ctx.fillRect(14, 13, 1, 2);
      // Rust-red raised sensor pad with a hot warning core.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(5, 13, 6, 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(6, 13, 4, 1);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(6, 14, 4, 1);
      px(ctx, 7, 13, '#fecaca');
      px(ctx, 8, 13, '#f87171');
      // Worn rivets at both ends.
      ctx.fillStyle = '#3b241f';
      px(ctx, 3, 13, '#3b241f');
      px(ctx, 12, 13, '#3b241f');
      ctx.fillStyle = '#cbd5e1';
      px(ctx, 2, 14, '#cbd5e1');
      px(ctx, 13, 14, '#cbd5e1');
      return canvas;
    }
    if (tile === TileType.DartTrap) {
      // Grey-teal Lihzahrd temple stone with a carved, venom-fanged firing slot.
      ctx.fillStyle = '#4b6470';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      ctx.fillStyle = '#5b7580';
      ctx.fillRect(2, 2, 4, 2);
      ctx.fillRect(9, 8, 4, 3);
      ctx.fillRect(6, 12, 5, 2);
      ctx.fillStyle = '#3b505a';
      ctx.fillRect(1, 9, 3, 3);
      ctx.fillRect(11, 2, 3, 2);
      ctx.fillRect(7, 5, 2, 1);
      // Dark temple masonry frame with a lit top-left bevel.
      ctx.fillStyle = '#2f3f47';
      ctx.fillRect(0, 0, SPRITE_SIZE, 1);
      ctx.fillRect(0, 15, SPRITE_SIZE, 1);
      ctx.fillRect(0, 0, 1, SPRITE_SIZE);
      ctx.fillRect(15, 0, 1, SPRITE_SIZE);
      ctx.fillStyle = '#7f99a3';
      ctx.fillRect(1, 1, 14, 1);
      ctx.fillRect(1, 1, 1, 14);
      ctx.fillStyle = '#26333a';
      ctx.fillRect(1, 14, 14, 1);
      ctx.fillRect(14, 1, 1, 14);
      // Carved firing recess.
      ctx.fillStyle = '#243137';
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = '#162126';
      ctx.fillRect(4, 4, 8, 8);
      // Venom fangs biting inward from all four sides.
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(4, 3, 2, 2);
      ctx.fillRect(10, 3, 2, 2);
      ctx.fillRect(3, 5, 2, 3);
      ctx.fillRect(11, 5, 2, 3);
      ctx.fillRect(4, 10, 2, 2);
      ctx.fillRect(10, 10, 2, 2);
      ctx.fillStyle = '#4ade80';
      px(ctx, 4, 3, '#4ade80');
      px(ctx, 11, 3, '#4ade80');
      px(ctx, 3, 5, '#4ade80');
      px(ctx, 12, 7, '#4ade80');
      px(ctx, 4, 11, '#4ade80');
      px(ctx, 11, 11, '#4ade80');
      // Central bore glowing with poison green.
      ctx.fillStyle = '#052e16';
      ctx.fillRect(6, 5, 4, 6);
      ctx.fillRect(7, 4, 2, 8);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(7, 6, 2, 4);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(8, 7, 1, 2);
      // A couple of venom drips below the slot.
      ctx.fillStyle = '#22c55e';
      px(ctx, 5, 13, '#22c55e');
      px(ctx, 10, 12, '#22c55e');
      return canvas;
    }
    if (tile === TileType.BoulderBlock) {
      // Round, heavy granite boulder with 1px transparent rounded corners and a
      // stepped top-left light / bottom-right shadow for a rolling 3D read.
      const rows: ReadonlyArray<readonly [number, number, number]> = [
        [0, 5, 10],
        [1, 3, 12],
        [2, 2, 13],
        [3, 1, 14],
        [4, 0, 15],
        [5, 0, 15],
        [6, 0, 15],
        [7, 0, 15],
        [8, 0, 15],
        [9, 0, 15],
        [10, 0, 15],
        [11, 1, 14],
        [12, 1, 14],
        [13, 2, 13],
        [14, 3, 12],
        [15, 5, 10],
      ];
      for (const [y, start, end] of rows) {
        ctx.fillStyle = '#27272a';
        ctx.fillRect(start, y, end - start + 1, 1);
        if (end - start > 2) {
          ctx.fillStyle = '#57534e';
          ctx.fillRect(start + 1, y, end - start - 1, 1);
        }
      }
      // Broad sunlit crown.
      ctx.fillStyle = '#78716c';
      ctx.fillRect(5, 2, 4, 1);
      ctx.fillRect(4, 3, 3, 1);
      ctx.fillRect(3, 4, 3, 2);
      ctx.fillRect(2, 6, 2, 4);
      ctx.fillRect(4, 5, 2, 1);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(5, 2, 2, 1);
      px(ctx, 4, 3, '#a8a29e');
      px(ctx, 3, 5, '#a8a29e');
      // Deep bottom-right weight.
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(10, 10, 4, 2);
      ctx.fillRect(11, 7, 3, 4);
      ctx.fillRect(7, 13, 5, 1);
      ctx.fillStyle = '#292524';
      ctx.fillRect(12, 9, 2, 4);
      ctx.fillRect(9, 12, 4, 2);
      // Jagged granite cracks.
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(7, 1, 1, 2);
      ctx.fillRect(6, 3, 1, 3);
      ctx.fillRect(7, 6, 2, 1);
      ctx.fillRect(9, 7, 1, 3);
      ctx.fillRect(8, 10, 1, 2);
      ctx.fillRect(5, 8, 1, 2);
      ctx.fillRect(6, 10, 1, 1);
      ctx.fillRect(10, 5, 1, 2);
      ctx.fillStyle = '#44403c';
      px(ctx, 10, 4, '#44403c');
      px(ctx, 12, 6, '#44403c');
      px(ctx, 4, 11, '#44403c');
      return canvas;
    }
    if (tile === TileType.Explosives) {
      // Bundled red dynamite barrel with brass hoops, hazard band and lit fuse.
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(2, 4, 12, 12);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(3, 5, 10, 10);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(4, 5, 8, 10);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(4, 5, 2, 10);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(11, 5, 2, 10);
      // Rounded lid and dark base.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(2, 3, 12, 2);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(2, 15, 12, 1);
      // Brass hoops.
      ctx.fillStyle = '#b45309';
      ctx.fillRect(2, 7, 12, 2);
      ctx.fillRect(2, 12, 12, 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(3, 7, 10, 1);
      ctx.fillRect(3, 12, 10, 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(3, 7, 7, 1);
      ctx.fillRect(3, 12, 7, 1);
      // Yellow powder warning band with black hazard ticks.
      ctx.fillStyle = '#facc15';
      ctx.fillRect(3, 9, 10, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(3, 9, 10, 1);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(4, 10, 1, 2);
      ctx.fillRect(7, 9, 1, 3);
      ctx.fillRect(10, 10, 1, 2);
      // Fuse curling off the lid with a burning spark.
      ctx.fillStyle = '#292524';
      px(ctx, 12, 3, '#292524');
      px(ctx, 13, 2, '#292524');
      px(ctx, 13, 1, '#292524');
      px(ctx, 14, 0, '#292524');
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(13, 0, 2, 1);
      ctx.fillRect(14, 1, 1, 1);
      ctx.fillStyle = '#ffffff';
      px(ctx, 14, 0, '#ffffff');
      ctx.fillStyle = '#fde047';
      px(ctx, 12, 1, '#fde047');
      return canvas;
    }
    if (tile === TileType.Pearlgrass) {
      // v2.16.0 Hallow turf: a cool mauve-pink loam bed capped with a neon
      // cyan/teal grass crown and tiny pink pearl-crystal buds.
      const rng = mulberry32(6161);
      ctx.fillStyle = '#8a6a92';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(
        ctx,
        rng,
        ['#7a5a84', '#9a78a2', '#6f5078', '#a887b0', '#5f4269'],
        74,
      );
      // Layered cool-pink soil strata.
      ctx.fillStyle = '#a887b0';
      ctx.fillRect(1, 6, 6, 1);
      ctx.fillRect(9, 9, 5, 1);
      ctx.fillRect(3, 12, 4, 1);
      ctx.fillStyle = '#64466e';
      ctx.fillRect(2, 8, 4, 1);
      ctx.fillRect(10, 12, 4, 1);
      ctx.fillRect(6, 14, 3, 1);
      // Turquoise neon turf cap with a ragged lower fringe.
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const depth = 2 + ((x * 7 + 3) % 5 < 2 ? 1 : 0);
        for (let y = 0; y < depth; y += 1) {
          const grain = (x * 5 + y * 7 + 1) % 11;
          let color = '#22d3ee';
          if (y === 0 && (grain < 4 || x % 6 === 1)) {
            color = '#38bdf8';
          } else if (y === 1 && grain === 5) {
            color = '#67e8f9';
          } else if (y === depth - 1 && grain > 5) {
            color = '#0e7490';
          }
          px(ctx, x, y, color);
        }
      }
      // Magenta crystal buds scattered through the turf.
      drawPixelSparkle(ctx, 3, 1, '#fdf2f8', '#f472b6');
      drawPixelSparkle(ctx, 11, 2, '#ffffff', '#f9a8d4');
      px(ctx, 7, 1, '#f472b6');
      px(ctx, 14, 1, '#fbcfe8');
      px(ctx, 5, 3, '#f472b6');
      // Deep teal shadow seam where turf meets soil.
      ctx.fillStyle = '#155e75';
      ctx.fillRect(0, 3, SPRITE_SIZE, 1);
      ctx.fillStyle = 'rgba(21, 94, 117, 0.55)';
      ctx.fillRect(2, 4, 5, 1);
      ctx.fillRect(11, 4, 3, 1);
      return canvas;
    }
    if (tile === TileType.Pearlstone) {
      // v2.16.0 pearlstone: milky lilac bedrock split into elegant strata with
      // sharp amethyst facet wedges and crisp white mineral glints.
      const rng = mulberry32(6262);
      ctx.fillStyle = '#cbb8e6';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(
        ctx,
        rng,
        ['#b8a2d8', '#ddcdf2', '#a88cc9', '#e9def8', '#9678b8'],
        82,
      );
      // Creamy layered strata.
      ctx.fillStyle = '#efe6fb';
      ctx.fillRect(0, 2, 11, 1);
      ctx.fillRect(5, 7, 11, 1);
      ctx.fillRect(0, 12, 9, 1);
      ctx.fillStyle = '#a083c2';
      ctx.fillRect(2, 4, 9, 1);
      ctx.fillRect(8, 9, 8, 1);
      ctx.fillRect(3, 14, 10, 1);
      // Angular amethyst facets.
      ctx.fillStyle = '#7e57a8';
      ctx.fillRect(3, 5, 3, 1);
      ctx.fillRect(4, 6, 2, 1);
      ctx.fillRect(11, 8, 3, 1);
      ctx.fillRect(10, 9, 2, 2);
      ctx.fillRect(6, 10, 3, 1);
      ctx.fillRect(7, 11, 2, 1);
      ctx.fillRect(13, 3, 2, 2);
      ctx.fillStyle = '#b388e0';
      ctx.fillRect(4, 5, 2, 1);
      ctx.fillRect(11, 8, 2, 1);
      ctx.fillRect(6, 10, 2, 1);
      // White-lit crystal tips.
      px(ctx, 3, 4, '#ffffff');
      px(ctx, 13, 3, '#ffffff');
      px(ctx, 11, 7, '#fdf4ff');
      px(ctx, 6, 9, '#ffffff');
      px(ctx, 14, 13, '#efe6fb');
      return canvas;
    }
    if (tile === TileType.Pearlsand) {
      // v2.16.0 pearlsand: a soft cherry-blossom pink dune speckled with pale
      // lavender and white crystal grains.
      const rng = mulberry32(6363);
      ctx.fillStyle = '#f3cfe8';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(
        ctx,
        rng,
        ['#eab8dd', '#fbdff1', '#d6a6d0', '#fff1fa', '#c9a0d8'],
        96,
      );
      // Gentle crescent ripple ridges.
      ctx.fillStyle = '#d8a6cf';
      ctx.fillRect(1, 4, 7, 1);
      ctx.fillRect(8, 5, 5, 1);
      ctx.fillRect(2, 10, 5, 1);
      ctx.fillRect(9, 11, 5, 1);
      ctx.fillStyle = '#fff5fb';
      ctx.fillRect(2, 3, 5, 1);
      ctx.fillRect(9, 9, 4, 1);
      ctx.fillRect(4, 14, 6, 1);
      // Bright crystalline grains.
      px(ctx, 13, 2, '#ffffff');
      px(ctx, 4, 7, '#fdf2f8');
      px(ctx, 11, 7, '#f0abfc');
      px(ctx, 7, 12, '#ffffff');
      px(ctx, 14, 13, '#f9a8d4');
      px(ctx, 1, 13, '#e9d5ff');
      return canvas;
    }
    if (tile === TileType.CrystalShardBlock) {
      // v2.16.0 crystal shard: faceted pink-blue prisms growing from a dark
      // stone base, each with a white-hot inner core and icy side facets.
      ctx.fillStyle = '#4c1d3d';
      ctx.fillRect(3, 13, 10, 3);
      ctx.fillStyle = '#6b2a52';
      ctx.fillRect(4, 13, 8, 1);
      ctx.fillStyle = '#2e1026';
      ctx.fillRect(5, 15, 6, 1);
      // Main central prism.
      for (let y = 1; y <= 13; y += 1) {
        const half = Math.min(5, 1 + Math.floor((y + 1) / 3));
        const left = 8 - half;
        const right = 8 + half;
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(left, y, right - left + 1, 1);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(left + 1, y, right - left - 1, 1);
        if (y >= 3) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(8, y, Math.max(1, right - 8), 1);
        }
        if (y >= 3 && y <= 11) {
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(8, y, 1, 1);
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 4, 1, 2);
      ctx.fillRect(7, 8, 1, 3);
      px(ctx, 7, 2, '#fdf2f8');
      // Left side shard.
      ctx.fillStyle = '#831843';
      ctx.fillRect(3, 7, 4, 1);
      ctx.fillRect(2, 8, 4, 6);
      ctx.fillRect(3, 14, 3, 1);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(3, 8, 3, 5);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(3, 9, 1, 3);
      px(ctx, 2, 7, '#f9a8d4');
      // Right side shard.
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(11, 10, 3, 1);
      ctx.fillRect(12, 11, 3, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(12, 11, 2, 3);
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(12, 11, 1, 1);
      px(ctx, 14, 9, '#fdf2f8');
      // Faint prismatic motes around the cluster.
      px(ctx, 1, 4, '#f9a8d4');
      px(ctx, 14, 5, '#bae6fd');
      px(ctx, 6, 0, '#fdf2f8');
      return canvas;
    }
    if (tile === TileType.Furnace) {
      // v2.16.0 furnace: rough stone block with an arched mouth, roaring
      // orange-yellow fire and a squat chimney venting embers.
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(1, 4, 14, 12);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(2, 5, 12, 10);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(2, 5, 12, 1);
      ctx.fillRect(2, 5, 1, 9);
      ctx.fillStyle = '#292524';
      ctx.fillRect(3, 14, 10, 1);
      // Masonry blocks and crusty stone chips.
      ctx.fillStyle = '#44403c';
      ctx.fillRect(4, 7, 2, 1);
      ctx.fillRect(10, 6, 2, 1);
      ctx.fillRect(3, 11, 1, 2);
      ctx.fillRect(12, 10, 1, 2);
      ctx.fillStyle = '#a8a29e';
      px(ctx, 3, 6, '#a8a29e');
      px(ctx, 12, 6, '#a8a29e');
      px(ctx, 5, 12, '#a8a29e');
      // Arched furnace mouth.
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(4, 8, 8, 7);
      ctx.fillRect(5, 7, 6, 1);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(5, 9, 6, 6);
      // Roaring fire: deep orange body, gold tongues, white-hot core.
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(5, 12, 6, 3);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(5, 10, 2, 4);
      ctx.fillRect(9, 10, 2, 4);
      ctx.fillRect(7, 9, 2, 5);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(6, 11, 1, 3);
      ctx.fillRect(8, 9, 2, 4);
      ctx.fillRect(10, 12, 1, 2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 11, 1, 2);
      ctx.fillRect(9, 10, 1, 2);
      ctx.fillStyle = '#ffffff';
      px(ctx, 8, 12, '#ffffff');
      // Chimney stack and drifting embers.
      ctx.fillStyle = '#292524';
      ctx.fillRect(10, 0, 4, 5);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(11, 1, 2, 4);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(11, 1, 2, 1);
      ctx.fillStyle = '#f97316';
      px(ctx, 13, 0, '#f97316');
      px(ctx, 9, 1, '#fbbf24');
      px(ctx, 15, 2, '#fde047');
      return canvas;
    }
    if (tile === TileType.IronAnvil) {
      // v2.16.0 iron anvil: classic twin-horn blacksmith silhouette with a
      // forged steel highlight along the top face.
      const rows: ReadonlyArray<readonly [number, number, number]> = [
        [4, 3, 12],
        [5, 1, 14],
        [6, 1, 14],
        [7, 4, 11],
        [8, 5, 10],
        [9, 5, 10],
        [10, 3, 12],
        [11, 2, 13],
        [12, 2, 13],
        [13, 1, 14],
        [14, 1, 14],
      ];
      for (const [y, start, end] of rows) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(start, y, end - start + 1, 1);
        if (end - start > 1) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(start + 1, y, end - start - 1, 1);
        }
      }
      // Top face light and left horn highlight.
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(3, 5, 9, 1);
      ctx.fillRect(2, 6, 7, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(4, 5, 5, 1);
      px(ctx, 1, 6, '#cbd5e1');
      px(ctx, 14, 5, '#cbd5e1');
      // Waist shadow and base weight.
      ctx.fillStyle = '#334155';
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillRect(4, 11, 8, 1);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(3, 13, 10, 1);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(6, 10, 4, 1);
      px(ctx, 4, 7, '#94a3b8');
      px(ctx, 11, 12, '#94a3b8');
      return canvas;
    }
    if (tile === TileType.MythrilAnvil) {
      // v2.16.0 mythril anvil: the same twin-horn forge silhouette cast in
      // luminous emerald-teal mythril with crystal-bright edge glints.
      const rows: ReadonlyArray<readonly [number, number, number]> = [
        [4, 3, 12],
        [5, 1, 14],
        [6, 1, 14],
        [7, 4, 11],
        [8, 5, 10],
        [9, 5, 10],
        [10, 3, 12],
        [11, 2, 13],
        [12, 2, 13],
        [13, 1, 14],
        [14, 1, 14],
      ];
      for (const [y, start, end] of rows) {
        ctx.fillStyle = '#042f2e';
        ctx.fillRect(start, y, end - start + 1, 1);
        if (end - start > 1) {
          ctx.fillStyle = '#0f766e';
          ctx.fillRect(start + 1, y, end - start - 1, 1);
        }
      }
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(3, 5, 9, 1);
      ctx.fillRect(2, 6, 7, 1);
      ctx.fillStyle = '#99f6e4';
      ctx.fillRect(4, 5, 5, 1);
      px(ctx, 1, 6, '#5eead4');
      px(ctx, 14, 5, '#5eead4');
      ctx.fillStyle = '#115e59';
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillRect(4, 11, 8, 1);
      ctx.fillStyle = '#134e4a';
      ctx.fillRect(3, 13, 10, 1);
      ctx.fillStyle = '#14b8a6';
      ctx.fillRect(6, 10, 4, 1);
      // Prismatic mythril glints.
      drawPixelSparkle(ctx, 12, 4, '#ecfeff', '#5eead4');
      drawPixelSparkle(ctx, 4, 12, '#f0fdfa', '#2dd4bf');
      px(ctx, 8, 7, '#ccfbf1');
      return canvas;
    }
    if (tile === TileType.AlchemyTable) {
      // v2.16.0 alchemy table: a dark-wood bench crowded with glowing green,
      // pink and blue glass flasks plus a bubbling little cauldron.
      ctx.fillStyle = '#2b1a10';
      ctx.fillRect(1, 8, 14, 3);
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(2, 9, 12, 2);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(2, 9, 12, 1);
      ctx.fillStyle = '#c08552';
      ctx.fillRect(3, 9, 5, 1);
      // Legs and stretcher.
      ctx.fillStyle = '#3f2a16';
      ctx.fillRect(2, 11, 3, 5);
      ctx.fillRect(11, 11, 3, 5);
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(3, 11, 1, 4);
      ctx.fillRect(12, 11, 1, 4);
      ctx.fillStyle = '#4a2f19';
      ctx.fillRect(4, 13, 8, 1);
      // Green flask.
      ctx.fillStyle = '#14532d';
      ctx.fillRect(3, 4, 3, 5);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(4, 5, 1, 4);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(3, 6, 1, 2);
      ctx.fillStyle = '#bbf7d0';
      px(ctx, 4, 5, '#bbf7d0');
      // Pink flask.
      ctx.fillStyle = '#831843';
      ctx.fillRect(7, 3, 3, 6);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(8, 4, 1, 5);
      ctx.fillStyle = '#f9a8d4';
      ctx.fillRect(7, 5, 1, 2);
      px(ctx, 8, 4, '#fdf2f8');
      // Blue flask.
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(11, 5, 3, 4);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(12, 6, 1, 3);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(11, 6, 1, 2);
      px(ctx, 12, 5, '#e0f2fe');
      // Cork stoppers and glowing bubbles.
      ctx.fillStyle = '#a16207';
      ctx.fillRect(3, 3, 2, 1);
      ctx.fillRect(7, 2, 2, 1);
      ctx.fillRect(11, 4, 2, 1);
      ctx.fillStyle = '#86efac';
      px(ctx, 2, 2, '#86efac');
      px(ctx, 10, 1, '#f9a8d4');
      px(ctx, 14, 2, '#7dd3fc');
      px(ctx, 5, 1, '#bbf7d0');
      return canvas;
    }
    if (tile === TileType.Rope) {
      // Hemp rope: two interwoven strands with a lit left edge and dark gap.
      ctx.fillStyle = 'rgba(52, 35, 18, 0.35)';
      ctx.fillRect(6, 1, 4, 14);
      for (let y = 0; y < SPRITE_SIZE; y += 1) {
        const phase = y % 4;
        ctx.fillStyle = '#7a542c';
        ctx.fillRect(5, y, 2, 1);
        ctx.fillStyle = '#b0864e';
        ctx.fillRect(7, y, 2, 1);
        ctx.fillStyle = '#d8b47a';
        ctx.fillRect(9, y, 1, 1);
        ctx.fillStyle = '#5f3f20';
        ctx.fillRect(5 + (phase < 2 ? 0 : 2), y, 1, 1);
        ctx.fillStyle = '#e3c08a';
        ctx.fillRect(6 + (phase % 2), y, 1, 1);
        if (phase === 0) {
          ctx.fillStyle = '#8f6737';
          ctx.fillRect(4, y, 1, 1);
          ctx.fillRect(10, y, 1, 1);
        }
      }
      // Knots every four rows give the clamp a hand-painted pixel feel.
      ctx.fillStyle = '#4a321a';
      ctx.fillRect(6, 3, 4, 1);
      ctx.fillRect(6, 11, 4, 1);
      return canvas;
    }
    if (tile === TileType.MinecartTrack) {
      // Steel rails over dark timber sleepers; the baker adds 45° variants.
      ctx.fillStyle = '#4a321a';
      ctx.fillRect(1, 11, 14, 2);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(2, 11, 4, 1);
      ctx.fillRect(9, 11, 4, 1);
      ctx.fillStyle = '#3b2a1a';
      ctx.fillRect(5, 10, 2, 4);
      ctx.fillRect(9, 10, 2, 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(1, 6, 14, 1);
      ctx.fillRect(1, 9, 14, 1);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(1, 5, 14, 1);
      ctx.fillRect(1, 8, 14, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(2, 5, 4, 1);
      ctx.fillRect(9, 8, 3, 1);
      px(ctx, 13, 5, '#cbd5e1');
      px(ctx, 1, 8, '#cbd5e1');
      return canvas;
    }
    if (tile === TileType.Bed) {
      // v2.18.0 wooden bed: tall headboard post, low footboard post, a soft white
      // pillow and a plump crimson quilt with folded highlights and a dark rim.
      ctx.fillStyle = 'rgba(12, 8, 5, 0.38)';
      ctx.fillRect(2, 14, 12, 1);
      // Dark 1px silhouette around both posts and the base rail.
      ctx.fillStyle = '#3b2114';
      ctx.fillRect(1, 1, 2, 13);
      ctx.fillRect(13, 3, 2, 11);
      ctx.fillRect(2, 12, 12, 2);
      // Headboard (left) and footboard (right) timber.
      ctx.fillStyle = '#78350f';
      ctx.fillRect(1, 2, 2, 11);
      ctx.fillRect(13, 4, 2, 9);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(1, 2, 1, 11);
      ctx.fillRect(13, 4, 1, 9);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(1, 2, 1, 2);
      ctx.fillRect(13, 4, 1, 2);
      ctx.fillStyle = '#5b2c0d';
      ctx.fillRect(2, 11, 1, 2);
      ctx.fillRect(14, 11, 1, 2);
      // Headboard top rail.
      ctx.fillStyle = '#3b2114';
      ctx.fillRect(2, 3, 11, 1);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(3, 4, 10, 1);
      // Mattress and shaded lower seam.
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(3, 5, 10, 5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(3, 9, 10, 1);
      // Soft white pillow with a crease and cool underside.
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(3, 5, 4, 3);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(4, 5, 3, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 5, 2, 1);
      px(ctx, 6, 6, '#e2e8f0');
      // Plump crimson quilt: 1px dark outline, bright folded top, deep folds.
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(6, 6, 7, 6);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(7, 7, 6, 4);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(7, 7, 5, 1);
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(8, 8, 1, 3);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(12, 7, 1, 4);
      ctx.fillRect(7, 10, 5, 1);
      ctx.fillStyle = '#f87171';
      px(ctx, 9, 7, '#f87171');
      px(ctx, 11, 8, '#f87171');
      px(ctx, 9, 10, '#f87171');
      // Warm wooden base rail and its dark lower edge.
      ctx.fillStyle = '#92400e';
      ctx.fillRect(2, 12, 12, 1);
      ctx.fillStyle = '#6b3410';
      ctx.fillRect(3, 13, 10, 1);
      return canvas;
    }
    if (this.paintV2170LandmarkTile(ctx, tile)) {
      return canvas;
    }
    if (this.paintV2230HerbFarmTile(ctx, tile)) {
      return canvas;
    }
    if (this.paintV2260FurnitureTile(ctx, tile)) {
      return canvas;
    }
    if (this.paintV2220WiringCrimsonTile(ctx, tile)) {
      return canvas;
    }
    // MushroomTile
    ctx.fillStyle = '#e8d3a9';
    ctx.fillRect(6, 9, 4, 6);
    ctx.fillStyle = '#c9b184';
    ctx.fillRect(6, 9, 1, 6);
    ctx.fillRect(9, 9, 1, 6);
    ctx.fillStyle = '#b8362d';
    ctx.fillRect(3, 4, 10, 5);
    ctx.fillRect(2, 5, 12, 3);
    ctx.fillRect(4, 3, 8, 1);
    ctx.fillStyle = '#e25645';
    ctx.fillRect(3, 4, 8, 2);
    ctx.fillStyle = '#f3e6cf';
    ctx.fillRect(4, 5, 2, 2);
    ctx.fillRect(9, 4, 2, 2);
    ctx.fillRect(7, 7, 2, 1);
    ctx.fillStyle = '#7d1f19';
    ctx.fillRect(3, 8, 9, 1);
    return canvas;
  }

  /** v2.23.0 planter box and growing herb crop tiles. */
  private paintV2230HerbFarmTile(
    ctx: CanvasRenderingContext2D,
    tile: TileType,
  ): boolean {
    if (tile === TileType.PlanterBox) {
      // Weathered wooden planter with a rich soil bed and golden rim.
      ctx.fillStyle = '#5b3418';
      ctx.fillRect(0, 7, 16, 9);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(1, 8, 14, 6);
      ctx.fillStyle = '#a8713e';
      ctx.fillRect(2, 9, 12, 2);
      ctx.fillStyle = '#3f2410';
      ctx.fillRect(1, 13, 14, 2);
      ctx.fillStyle = '#6b4a25';
      ctx.fillRect(1, 5, 14, 3);
      ctx.fillStyle = '#4b2d12';
      ctx.fillRect(2, 4, 12, 2);
      ctx.fillStyle = '#3b2a16';
      ctx.fillRect(3, 6, 10, 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(1, 4, 5, 1);
      px(ctx, 2, 10, '#d97706');
      px(ctx, 13, 10, '#d97706');
      return true;
    }

    if (tile === TileType.HerbCrop) {
      // Sprouting green alchemy herb with two seed leaves.
      ctx.fillStyle = '#166534';
      ctx.fillRect(7, 5, 2, 11);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(8, 6, 1, 9);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(4, 7, 4, 2);
      ctx.fillRect(9, 9, 4, 2);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(5, 6, 3, 2);
      ctx.fillRect(9, 8, 3, 1);
      ctx.fillStyle = '#65a30d';
      ctx.fillRect(3, 11, 3, 1);
      ctx.fillRect(11, 12, 3, 1);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 1, 2, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(6, 4, 4, 1);
      return true;
    }

    return false;
  }

  /** v2.26.0 chairs, arena buff furniture, personal storage, displays & banners. */
  private paintV2260FurnitureTile(
    ctx: CanvasRenderingContext2D,
    tile: TileType,
  ): boolean {
    if (tile === TileType.Chair) {
      ctx.fillStyle = '#3b2010';
      ctx.fillRect(3, 2, 3, 14);
      ctx.fillRect(3, 9, 10, 3);
      ctx.fillRect(10, 10, 3, 6);
      ctx.fillStyle = '#9a6234';
      ctx.fillRect(4, 3, 2, 12);
      ctx.fillRect(4, 10, 8, 2);
      ctx.fillRect(11, 11, 2, 4);
      ctx.fillStyle = '#d49a6a';
      ctx.fillRect(4, 3, 1, 6);
      ctx.fillRect(5, 10, 6, 1);
      return true;
    }
    if (tile === TileType.HeartLantern) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(7, 0, 2, 4);
      ctx.fillStyle = '#881337';
      ctx.fillRect(3, 4, 10, 9);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(4, 5, 8, 7);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(5, 6, 3, 3);
      ctx.fillStyle = '#fff1f2';
      ctx.fillRect(6, 6, 1, 2);
      return true;
    }
    if (tile === TileType.StarInABottle) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(6, 1, 4, 2);
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(3, 3, 10, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(4, 4, 8, 10);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(6, 6, 4, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 7, 2, 3);
      return true;
    }
    if (tile === TileType.BastStatue) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(2, 12, 12, 4);
      ctx.fillRect(4, 3, 8, 9);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(3, 13, 10, 2);
      ctx.fillRect(5, 4, 6, 8);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(6, 2, 4, 2);
      ctx.fillRect(6, 6, 1, 1);
      ctx.fillRect(9, 6, 1, 1);
      return true;
    }
    if (tile === TileType.PiggyBank) {
      ctx.fillStyle = '#831843';
      ctx.fillRect(2, 5, 12, 9);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(3, 6, 10, 7);
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(4, 7, 4, 2);
      ctx.fillStyle = '#141016';
      ctx.fillRect(11, 8, 1, 1);
      ctx.fillRect(7, 6, 3, 1);
      return true;
    }
    if (tile === TileType.Safe) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(2, 3, 12, 13);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(3, 4, 10, 11);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, 6, 6, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(7, 8, 2, 2);
      return true;
    }
    if (tile === TileType.VoidVault) {
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(2, 2, 12, 13);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(3, 3, 10, 11);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(5, 5, 6, 7);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(7, 7, 2, 3);
      return true;
    }
    if (tile === TileType.WeaponRack) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(1, 3, 14, 10);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(2, 4, 12, 8);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(3, 7, 10, 2);
      return true;
    }
    if (tile === TileType.Mannequin) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(3, 14, 10, 2);
      ctx.fillRect(6, 2, 4, 12);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(7, 3, 2, 11);
      ctx.fillRect(3, 6, 10, 2);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(7, 3, 1, 3);
      return true;
    }
    if (tile === TileType.EnemyBanner) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(2, 1, 12, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(3, 3, 10, 12);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(4, 3, 8, 10);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(6, 5, 4, 4);
      return true;
    }
    if (tile === TileType.Meteorite) {
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(3, 3, 4, 3);
      ctx.fillRect(9, 8, 4, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(4, 4, 2, 1);
      ctx.fillRect(10, 9, 2, 2);
      return true;
    }
    if (tile === TileType.EterniaCrystalStand) {
      ctx.fillStyle = '#134e4a';
      ctx.fillRect(2, 12, 12, 4);
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(3, 10, 10, 4);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(6, 3, 4, 8);
      ctx.fillStyle = '#ccfbf1';
      ctx.fillRect(7, 4, 2, 5);
      return true;
    }
    if (tile === TileType.MarbleBlock) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(3, 4, 10, 2);
      ctx.fillRect(2, 10, 8, 2);
      return true;
    }
    if (tile === TileType.GraniteBlock) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(3, 3, 3, 2);
      ctx.fillRect(10, 9, 3, 2);
      return true;
    }
    if (tile === TileType.ShadowChest) {
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(1, 3, 14, 13);
      ctx.fillStyle = '#581c87';
      ctx.fillRect(2, 4, 12, 11);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(2, 8, 12, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(7, 8, 2, 3);
      return true;
    }
    if (tile === TileType.EnchantedSwordShrine) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(2, 10, 12, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(7, 2, 2, 9);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(5, 4, 6, 2);
      return true;
    }
    if (tile === TileType.Loom) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(2, 4, 12, 12);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(3, 5, 10, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(5, 6, 6, 5);
      return true;
    }
    if (tile === TileType.Terrarium) {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(1, 3, 14, 13);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(2, 4, 12, 10);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(2, 12, 12, 3);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(6, 9, 4, 3);
      return true;
    }
    if (tile === TileType.HoneyBlock) {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(2, 2, 5, 3);
      return true;
    }
    if (tile === TileType.CrispyHoneyBlock) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(3, 4, 4, 3);
      ctx.fillRect(9, 9, 4, 3);
      return true;
    }
    if (tile === TileType.AetheriumBlock) {
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(3, 3, 4, 2);
      ctx.fillRect(9, 10, 4, 2);
      return true;
    }
    if (tile === TileType.InletPump || tile === TileType.OutletPump) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(2, 2, 12, 14);
      ctx.fillStyle = tile === TileType.InletPump ? '#3b82f6' : '#06b6d4';
      ctx.fillRect(3, 3, 10, 11);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 5, 4, 6);
      return true;
    }
    if (
      tile === TileType.IceTorch ||
      tile === TileType.CorruptTorch ||
      tile === TileType.HallowedTorch ||
      tile === TileType.DemonTorch
    ) {
      const flameOuter =
        tile === TileType.IceTorch
          ? '#2dd4bf'
          : tile === TileType.CorruptTorch
            ? '#a855f7'
            : tile === TileType.HallowedTorch
              ? '#f472b6'
              : '#f97316';
      const flameCore =
        tile === TileType.IceTorch
          ? '#ccfbf1'
          : tile === TileType.CorruptTorch
            ? '#e9d5ff'
            : tile === TileType.HallowedTorch
              ? '#fef08a'
              : '#fde047';
      ctx.fillStyle = '#5b3418';
      ctx.fillRect(7, 7, 2, 8);
      ctx.fillStyle = flameOuter;
      ctx.fillRect(5, 2, 6, 6);
      ctx.fillStyle = flameCore;
      ctx.fillRect(6, 3, 4, 4);
      return true;
    }
    return false;
  }

  /** v2.22.0 16x16 textures for wiring mechanisms and Crimson terrain. */
  private paintV2220WiringCrimsonTile(
    ctx: CanvasRenderingContext2D,
    tile: TileType,
  ): boolean {
    if (tile === TileType.Lever) {
      // Bolted stone plate with a tilted brass handle and red grip.
      ctx.fillStyle = '#475569';
      ctx.fillRect(3, 9, 10, 5);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(3, 9, 10, 2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, 13, 8, 1);
      ctx.fillStyle = '#334155';
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(7, 3, 2, 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, 1, 4, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 1, 2, 1);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(11, 4, 2, 2);
      px(ctx, 2, 10, '#94a3b8');
      px(ctx, 13, 10, '#94a3b8');
      return true;
    }

    if (tile === TileType.SlimeStatue) {
      // Weathered stone plinth holding a glossy green slime.
      ctx.fillStyle = '#44403c';
      ctx.fillRect(2, 12, 12, 3);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(2, 11, 12, 2);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(4, 4, 8, 1);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(5, 6, 6, 5);
      ctx.fillRect(4, 7, 8, 3);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(6, 6, 3, 2);
      ctx.fillStyle = '#166534';
      ctx.fillRect(6, 9, 1, 1);
      ctx.fillRect(9, 9, 1, 1);
      px(ctx, 4, 5, '#bbf7d0');
      ctx.fillStyle = '#292524';
      ctx.fillRect(3, 4, 1, 8);
      ctx.fillRect(12, 4, 1, 8);
      return true;
    }

    if (tile === TileType.HeartStatue) {
      // Stone angel plinth with a throbbing ruby heart.
      ctx.fillStyle = '#44403c';
      ctx.fillRect(2, 12, 12, 3);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(2, 11, 12, 2);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(5, 3, 6, 9);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(5, 3, 1, 8);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(5, 5, 3, 3);
      ctx.fillRect(8, 5, 3, 3);
      ctx.fillRect(6, 7, 4, 2);
      ctx.fillRect(7, 9, 2, 1);
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(6, 5, 1, 1);
      ctx.fillStyle = '#9d174d';
      ctx.fillRect(7, 6, 1, 1);
      px(ctx, 10, 7, '#fda4af');
      return true;
    }

    if (tile === TileType.Teleporter) {
      // Cyan energy pad with a dark frame, glowing rings and corner bolts.
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(1, 10, 14, 4);
      ctx.fillStyle = '#155e75';
      ctx.fillRect(2, 9, 12, 3);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(2, 8, 12, 2);
      ctx.fillStyle = '#a5f3fc';
      ctx.fillRect(4, 8, 8, 1);
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(3, 3, 10, 5);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(4, 4, 8, 3);
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(6, 5, 4, 1);
      ctx.fillStyle = '#c084fc';
      px(ctx, 2, 3, '#c084fc');
      px(ctx, 13, 3, '#c084fc');
      px(ctx, 2, 12, '#22d3ee');
      px(ctx, 13, 12, '#22d3ee');
      return true;
    }

    if (tile === TileType.CrimsonGrass) {
      // Blood-red topsoil with a matted crimson grass fringe.
      const rng = mulberry32(2221);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 5, 16, 11);
      for (let i = 0; i < 26; i += 1) {
        const x = Math.floor(rng() * 16);
        const y = 5 + Math.floor(rng() * 11);
        ctx.fillStyle = rng() > 0.5 ? '#b91c1c' : '#6b1010';
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillStyle = '#f87171';
      for (let x = 0; x < 16; x += 2) {
        ctx.fillRect(x, 0, 1, 2 + (x % 4 === 0 ? 1 : 0));
      }
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillStyle = '#fca5a5';
      px(ctx, 3, 1, '#fca5a5');
      px(ctx, 10, 2, '#fca5a5');
      return true;
    }

    if (tile === TileType.Crimstone) {
      // Dense maroon stone with jagged dark fissures.
      const rng = mulberry32(2222);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(0, 0, 15, 15);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(1, 1, 6, 5);
      ctx.fillRect(8, 3, 6, 6);
      ctx.fillRect(3, 8, 6, 6);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(2, 1, 4, 1);
      ctx.fillRect(9, 4, 3, 1);
      for (let i = 0; i < 20; i += 1) {
        const x = Math.floor(rng() * 16);
        const y = Math.floor(rng() * 16);
        ctx.fillStyle = rng() > 0.5 ? '#5f1010' : '#a71d1d';
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.strokeStyle = '#2b0505';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(4, 8);
      ctx.lineTo(3, 12);
      ctx.moveTo(11, 0);
      ctx.lineTo(10, 5);
      ctx.lineTo(14, 8);
      ctx.stroke();
      return true;
    }

    if (tile === TileType.CrimtaneOre) {
      // Crimstone host with glowing ruby veins.
      const rng = mulberry32(2223);
      ctx.fillStyle = '#4c0a0a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(0, 0, 15, 15);
      for (let i = 0; i < 14; i += 1) {
        const x = Math.floor(rng() * 16);
        const y = Math.floor(rng() * 16);
        ctx.fillStyle = rng() > 0.5 ? '#991b1b' : '#5f1010';
        ctx.fillRect(x, y, 2, 1);
      }
      const veins: ReadonlyArray<readonly [number, number, number, number]> = [
        [2, 3, 4, 2],
        [9, 2, 3, 3],
        [4, 9, 5, 2],
        [10, 10, 3, 3],
        [6, 6, 3, 2],
      ];
      for (const [x, y, w, h] of veins) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#fecaca';
        ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(x, y + h - 1, w, 1);
      }
      return true;
    }

    return false;
  }

  /** v2.23.0 16x16 icons for expert loot, crates, quest fish & herbs. */
  private paintV2230ExpertFishingHerbItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    if (itemId === 'worm_scarf') {
      // Coiled violet scarf with a devourer-eye clasp.
      ctx.strokeStyle = '#4c1d95';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(8, 7, 5, 0.2, Math.PI * 1.7);
      ctx.stroke();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(8, 7, 5, 0.2, Math.PI * 1.7);
      ctx.stroke();
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(10, 10, 3, 5);
      ctx.fillStyle = '#c4b5fd';
      ctx.fillRect(11, 11, 1, 3);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(7, 4, 2, 2);
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(8, 4, 1, 1);
      return;
    }

    if (itemId === 'soaring_insignia') {
      // Golden winged medallion.
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(8, 8, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(8, 8, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(8 + side * 4, 5);
        ctx.lineTo(8 + side * 8, 2);
        ctx.lineTo(8 + side * 7, 8);
        ctx.lineTo(8 + side * 4, 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(7, 6, 2, 4);
      ctx.fillRect(6, 7, 4, 1);
      return;
    }

    if (itemId === 'iron_crate' || itemId === 'golden_crate') {
      const golden = itemId === 'golden_crate';
      const dark = golden ? '#854d0e' : '#334155';
      const mid = golden ? '#eab308' : '#64748b';
      const light = golden ? '#fef08a' : '#e2e8f0';
      ctx.fillStyle = dark;
      ctx.fillRect(1, 3, 14, 11);
      ctx.fillStyle = mid;
      ctx.fillRect(2, 4, 12, 9);
      ctx.fillStyle = light;
      ctx.fillRect(2, 4, 12, 1);
      ctx.fillRect(2, 12, 12, 1);
      ctx.fillStyle = dark;
      ctx.fillRect(7, 4, 2, 9);
      ctx.fillRect(2, 7, 12, 2);
      ctx.fillStyle = light;
      ctx.fillRect(4, 6, 2, 2);
      ctx.fillRect(10, 6, 2, 2);
      ctx.fillStyle = dark;
      ctx.fillRect(7, 8, 2, 2);
      return;
    }

    if (
      itemId === 'cloud_fish' ||
      itemId === 'slime_fish' ||
      itemId === 'crimson_tigerfish' ||
      itemId === 'jungle_catfish'
    ) {
      const colors: Record<string, [string, string, string]> = {
        cloud_fish: ['#bae6fd', '#e0f2fe', '#0c4a6e'],
        slime_fish: ['#22c55e', '#86efac', '#14532d'],
        crimson_tigerfish: ['#dc2626', '#fca5a5', '#450a0a'],
        jungle_catfish: ['#65a30d', '#bef264', '#1a2e05'],
      };
      const [body, shine, eye] = colors[itemId];
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(8, 8, 5.5, 3.5, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.ellipse(7, 7, 3.6, 1.6, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(2.5, 8);
      ctx.lineTo(0.5, 4.5);
      ctx.lineTo(1.5, 11.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.moveTo(12, 5);
      ctx.lineTo(15.5, 3);
      ctx.lineTo(13.5, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = eye;
      ctx.fillRect(10, 6, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 6, 1, 1);
      return;
    }

    if (itemId === 'planter_box') {
      ctx.fillStyle = '#5b3418';
      ctx.fillRect(1, 5, 14, 9);
      ctx.fillStyle = '#925c2c';
      ctx.fillRect(2, 6, 12, 6);
      ctx.fillStyle = '#3b2a16';
      ctx.fillRect(3, 4, 10, 3);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(1, 3, 14, 1);
      ctx.fillStyle = '#65a30d';
      ctx.fillRect(4, 2, 3, 3);
      ctx.fillRect(9, 1, 3, 4);
      ctx.fillStyle = '#bef264';
      ctx.fillRect(4, 2, 1, 1);
      ctx.fillRect(9, 1, 1, 1);
      return;
    }

    if (itemId === 'herb_seeds') {
      // Burlap seed pouch with three lime seeds spilling out.
      ctx.fillStyle = '#78350f';
      ctx.fillRect(3, 2, 10, 12);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(4, 3, 8, 9);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(4, 8, 8, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(5, 9, 1, 2);
      ctx.fillRect(8, 9, 1, 2);
      ctx.fillRect(11, 9, 1, 2);
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(3, 12, 2, 2);
      ctx.fillRect(7, 13, 2, 2);
      ctx.fillRect(11, 12, 2, 2);
      return;
    }

    // Four alchemy herbs share a stem silhouette with distinct blossoms.
    const palette: Record<string, [string, string, string]> = {
      daybloom: ['#facc15', '#fef08a', '#166534'],
      moonglow: ['#38bdf8', '#e0f2fe', '#1e3a8a'],
      blinkroot: ['#f59e0b', '#fde68a', '#7c2d12'],
      fireblossom: ['#f97316', '#fed7aa', '#7f1d1d'],
    };
    const herb = palette[itemId] ?? palette.daybloom;
    ctx.fillStyle = '#166534';
    ctx.fillRect(7, 7, 2, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(4, 9, 3, 2);
    ctx.fillRect(9, 11, 3, 2);
    if (itemId === 'daybloom') {
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4;
        ctx.fillStyle = i % 2 === 0 ? herb[0] : herb[1];
        ctx.fillRect(8 + Math.cos(angle) * 4 - 1, 5 + Math.sin(angle) * 4 - 1, 3, 3);
      }
      ctx.fillStyle = '#b45309';
      ctx.fillRect(7, 4, 2, 2);
    } else if (itemId === 'moonglow') {
      ctx.fillStyle = herb[0];
      ctx.beginPath();
      ctx.arc(8, 4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = herb[1];
      ctx.fillRect(6, 2, 2, 2);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(8, 4, 2, 2);
      ctx.fillStyle = herb[1];
      ctx.fillRect(3, 5, 1, 1);
      ctx.fillRect(12, 5, 1, 1);
    } else if (itemId === 'blinkroot') {
      ctx.fillStyle = herb[0];
      ctx.fillRect(5, 2, 6, 4);
      ctx.fillStyle = herb[1];
      ctx.fillRect(6, 2, 4, 1);
      ctx.fillStyle = herb[2];
      ctx.fillRect(4, 3, 1, 2);
      ctx.fillRect(11, 3, 1, 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(7, 3, 1, 1);
      ctx.fillRect(9, 4, 1, 1);
    } else {
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? herb[0] : herb[1];
        ctx.fillRect(4 + i * 2, 1 + (i % 2), 2, 5);
      }
      ctx.fillStyle = '#fde047';
      ctx.fillRect(7, 4, 2, 2);
      ctx.fillStyle = herb[2];
      ctx.fillRect(5, 6, 6, 1);
    }
  }

  /** v2.22.0 crisp 16x16 inventory icons for the 12 new items. */
  private paintV2220WiringCrimsonItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    if (itemId === 'wire') {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(1, 11);
      ctx.lineTo(5, 11);
      ctx.lineTo(5, 5);
      ctx.lineTo(11, 5);
      ctx.lineTo(11, 10);
      ctx.lineTo(15, 10);
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(4, 4, 3, 3);
      ctx.fillRect(10, 9, 3, 3);
      return;
    }

    if (itemId === 'wrench') {
      // Red-handled open-end wrench with a steel jaw.
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(7, 5, 3, 9);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(7, 5, 2, 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(5, 1, 6, 5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6, 2, 4, 2);
      ctx.fillStyle = '#334155';
      ctx.fillRect(7, 3, 2, 2);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(8, 6, 1, 5);
      return;
    }

    if (itemId === 'wire_cutter') {
      // Steel pliers with red insulated grips.
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, 2);
      ctx.lineTo(10, 9);
      ctx.moveTo(12, 2);
      ctx.lineTo(6, 9);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(4, 9, 3, 5);
      ctx.fillRect(9, 9, 3, 5);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(5, 12, 1, 2);
      ctx.fillRect(10, 12, 1, 2);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(5, 9, 1, 1);
      return;
    }

    if (itemId === 'lever') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(3, 11, 10, 3);
      ctx.fillStyle = '#334155';
      ctx.fillRect(4, 13, 8, 1);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(7, 4, 2, 8);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 2, 2, 1);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(2, 6, 2, 2);
      return;
    }

    if (itemId === 'slime_statue' || itemId === 'heart_statue') {
      ctx.fillStyle = '#44403c';
      ctx.fillRect(2, 12, 12, 3);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(3, 9, 10, 3);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(4, 3, 8, 6);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(4, 3, 8, 1);
      if (itemId === 'slime_statue') {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(5, 4, 6, 4);
        ctx.fillStyle = '#86efac';
        ctx.fillRect(6, 4, 3, 2);
        ctx.fillStyle = '#166534';
        ctx.fillRect(6, 7, 1, 1);
        ctx.fillRect(9, 7, 1, 1);
      } else {
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(6, 4, 2, 2);
        ctx.fillRect(9, 4, 2, 2);
        ctx.fillRect(7, 6, 3, 2);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(6, 4, 1, 1);
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(8, 5, 1, 1);
      }
      return;
    }

    if (itemId === 'teleporter') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(1, 9, 14, 5);
      ctx.fillStyle = '#155e75';
      ctx.fillRect(2, 8, 12, 3);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(3, 7, 10, 2);
      ctx.fillStyle = '#a5f3fc';
      ctx.fillRect(5, 7, 6, 1);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(5, 2, 6, 4);
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(7, 3, 2, 2);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(2, 5, 2, 2);
      ctx.fillRect(12, 5, 2, 2);
      return;
    }

    if (itemId === 'crimtane_ore') {
      ctx.fillStyle = '#5f1010';
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(4, 4, 4, 3);
      ctx.fillRect(9, 5, 3, 4);
      ctx.fillRect(5, 9, 5, 3);
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(4, 4, 1, 1);
      ctx.fillRect(9, 5, 1, 1);
      ctx.fillRect(5, 9, 1, 1);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(8, 3, 1, 10);
      ctx.fillRect(3, 8, 10, 1);
      return;
    }

    if (itemId === 'bloody_spine') {
      // Curved crimson vertebrae with two bloody tips.
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(3, 13);
      ctx.quadraticCurveTo(6, 4, 13, 3);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      for (const [x, y] of [[4, 11], [7, 8], [10, 5]] as const) {
        ctx.fillRect(x, y, 3, 2);
        ctx.fillRect(x + 1, y - 1, 1, 4);
      }
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(2, 12, 2, 2);
      ctx.fillRect(12, 2, 2, 2);
      return;
    }

    if (itemId === 'crimson_armor') {
      // Blood-red breastplate with pale bone trim.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(4, 3, 8, 10);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(5, 4, 6, 8);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(6, 4, 4, 2);
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(4, 3, 2, 3);
      ctx.fillRect(10, 3, 2, 3);
      ctx.fillRect(5, 11, 6, 1);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(7, 6, 2, 4);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(8, 7, 1, 1);
      return;
    }

    if (itemId === 'brain_of_confusion') {
      // Folded pink brain with a dark exposed core.
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.ellipse(8, 8, 6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.2;
      for (let row = -2; row <= 2; row += 1) {
        ctx.beginPath();
        ctx.ellipse(8, 8 + row * 2, 4.5, 1.2, row * 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(6, 3, 4, 2);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(7, 9, 2, 2);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(7, 10, 1, 1);
      return;
    }

    // blood_butcherer — oversized serrated crimson cleaver.
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(3, 2, 8, 2);
    ctx.fillStyle = '#be123c';
    ctx.fillRect(3, 4, 9, 7);
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(4, 4, 7, 1);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(5, 6, 6, 3);
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(11, 4, 1, 7);
    ctx.fillRect(3, 10, 9, 1);
    ctx.fillStyle = '#6b3410';
    ctx.fillRect(7, 11, 2, 3);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(6, 10, 4, 1);
    px(ctx, 4, 3, '#fecaca');
    px(ctx, 10, 2, '#fecaca');
  }

  /**
   * v2.17.0 Jungle Temple & Aether Shimmer 16x16 textures. Returns true when the
   * tile was painted here so {@link paintTile} can skip its legacy fallbacks.
   */
  private paintV2170LandmarkTile(
    ctx: CanvasRenderingContext2D,
    tile: TileType,
  ): boolean {
    if (tile === TileType.LihzahrdBrick) {
      // Ancient red-brown block with a 1px dark mortar rim, staggered courses
      // and a carved Maya stepped-fret glyph on each brick.
      ctx.fillStyle = '#3a1a0e';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#6b3418';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#8f4a22';
      ctx.fillRect(1, 1, 14, 6);
      ctx.fillStyle = '#9c5426';
      ctx.fillRect(1, 8, 14, 6);
      // Sunlit upper bevels on every brick course.
      ctx.fillStyle = '#c8813c';
      ctx.fillRect(2, 1, 5, 1);
      ctx.fillRect(9, 1, 5, 1);
      ctx.fillRect(2, 8, 3, 1);
      ctx.fillRect(6, 8, 7, 1);
      // Dark mortar bed and staggered vertical joints.
      ctx.fillStyle = '#4a2312';
      ctx.fillRect(1, 7, 14, 1);
      ctx.fillRect(1, 14, 14, 1);
      ctx.fillRect(7, 1, 1, 6);
      ctx.fillRect(3, 8, 1, 6);
      ctx.fillRect(12, 8, 1, 6);
      ctx.fillStyle = '#b86a30';
      ctx.fillRect(8, 2, 1, 4);
      ctx.fillRect(4, 9, 1, 4);
      // Primary Maya glyph: a stepped diamond inset in the upper brick.
      ctx.fillStyle = '#5c2c14';
      ctx.fillRect(5, 3, 6, 1);
      ctx.fillRect(4, 4, 1, 2);
      ctx.fillRect(11, 4, 1, 2);
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(7, 3, 2, 1);
      ctx.fillRect(6, 4, 1, 2);
      ctx.fillRect(9, 4, 1, 2);
      ctx.fillRect(7, 6, 2, 1);
      ctx.fillStyle = '#f0c96a';
      ctx.fillRect(7, 4, 2, 2);
      // Secondary stepped-fret glyph in the lower brick.
      ctx.fillStyle = '#5c2c14';
      ctx.fillRect(5, 10, 6, 1);
      ctx.fillRect(4, 11, 1, 2);
      ctx.fillRect(11, 11, 1, 2);
      ctx.fillRect(5, 13, 6, 1);
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(7, 10, 2, 1);
      ctx.fillRect(6, 11, 4, 1);
      ctx.fillRect(7, 12, 2, 1);
      // Sparse amber mineral flecks.
      px(ctx, 2, 5, '#d9a441');
      px(ctx, 13, 6, '#b86a30');
      px(ctx, 2, 12, '#e0b45a');
      px(ctx, 13, 9, '#d9a441');
      return true;
    }

    if (tile === TileType.TempleDoorLocked) {
      // Heavy dark-gold bronze door framed by a near-black temple jamb.
      ctx.fillStyle = '#2b1c0a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#6b4b12';
      ctx.fillRect(1, 1, 14, 14);
      // Recessed vertical planks with gold-lit left edges.
      ctx.fillStyle = '#4a350c';
      ctx.fillRect(1, 1, 1, 14);
      ctx.fillRect(14, 1, 1, 14);
      ctx.fillRect(5, 2, 1, 12);
      ctx.fillRect(10, 2, 1, 12);
      ctx.fillStyle = '#8a651b';
      ctx.fillRect(2, 2, 3, 12);
      ctx.fillRect(6, 2, 4, 12);
      ctx.fillRect(11, 2, 3, 12);
      ctx.fillStyle = '#b8860b';
      ctx.fillRect(2, 2, 3, 1);
      ctx.fillRect(6, 2, 4, 1);
      ctx.fillRect(11, 2, 3, 1);
      ctx.fillStyle = '#d4a72c';
      ctx.fillRect(2, 3, 1, 10);
      ctx.fillRect(6, 3, 1, 10);
      ctx.fillRect(11, 3, 1, 10);
      // Two heavy horizontal bronze bands.
      ctx.fillStyle = '#9a7418';
      ctx.fillRect(1, 4, 14, 1);
      ctx.fillRect(1, 11, 14, 1);
      ctx.fillStyle = '#5a400e';
      ctx.fillRect(1, 5, 14, 1);
      ctx.fillRect(1, 12, 14, 1);
      // Dark-gold rivets in each corner.
      ctx.fillStyle = '#3a2808';
      for (const [rx, ry] of [
        [3, 3],
        [12, 3],
        [3, 13],
        [12, 13],
        [3, 7],
        [12, 7],
      ] as const) {
        ctx.fillRect(rx, ry, 1, 1);
      }
      ctx.fillStyle = '#facc15';
      px(ctx, 3, 3, '#facc15');
      px(ctx, 12, 13, '#facc15');
      // Recessed central sun lock.
      ctx.fillStyle = '#3a2808';
      ctx.fillRect(5, 5, 6, 6);
      ctx.fillRect(6, 4, 4, 1);
      ctx.fillRect(6, 11, 4, 1);
      ctx.fillStyle = '#7a5a12';
      ctx.fillRect(5, 6, 1, 4);
      ctx.fillRect(10, 6, 1, 4);
      // Radiant #fde047 sun disc with a dark keyhole at its heart.
      ctx.fillStyle = '#fde047';
      ctx.fillRect(6, 6, 4, 4);
      ctx.fillRect(7, 4, 2, 1);
      ctx.fillRect(7, 11, 2, 1);
      ctx.fillRect(4, 7, 1, 2);
      ctx.fillRect(11, 7, 1, 2);
      px(ctx, 5, 5, '#fde047');
      px(ctx, 10, 5, '#fde047');
      px(ctx, 5, 10, '#fde047');
      px(ctx, 10, 10, '#fde047');
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(7, 6, 2, 2);
      ctx.fillStyle = '#3a2808';
      ctx.fillRect(7, 7, 2, 2);
      ctx.fillRect(8, 9, 1, 1);
      return true;
    }

    if (tile === TileType.TempleDoorOpen) {
      // Open temple gateway: a carved lintel and twin jambs with a fully
      // transparent central walkway (the sprite is non-solid).
      ctx.fillStyle = '#2b1c0a';
      ctx.fillRect(0, 0, 16, 3);
      ctx.fillStyle = '#8a651b';
      ctx.fillRect(1, 1, 14, 1);
      ctx.fillStyle = '#d4a72c';
      ctx.fillRect(2, 1, 4, 1);
      ctx.fillRect(10, 1, 4, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(7, 1, 2, 1);
      px(ctx, 6, 2, '#b8860b');
      px(ctx, 9, 2, '#b8860b');
      // Twin outer pillars.
      ctx.fillStyle = '#2b1c0a';
      ctx.fillRect(0, 3, 4, 13);
      ctx.fillRect(12, 3, 4, 13);
      ctx.fillStyle = '#6b4b12';
      ctx.fillRect(1, 3, 2, 13);
      ctx.fillRect(13, 3, 2, 13);
      ctx.fillStyle = '#b8860b';
      ctx.fillRect(1, 3, 1, 12);
      ctx.fillRect(13, 3, 1, 12);
      ctx.fillStyle = '#d4a72c';
      ctx.fillRect(2, 3, 1, 12);
      ctx.fillRect(14, 3, 1, 12);
      // Inner jambs: only the door frame remains, the middle stays open.
      ctx.fillStyle = '#3a2808';
      ctx.fillRect(3, 3, 1, 13);
      ctx.fillRect(12, 3, 1, 13);
      ctx.fillStyle = '#facc15';
      for (const gy of [5, 9, 13] as const) {
        px(ctx, 3, gy, '#facc15');
        px(ctx, 12, gy, '#facc15');
      }
      // Folded-open leaves hug each jamb.
      ctx.fillStyle = '#5a400e';
      ctx.fillRect(4, 4, 1, 10);
      ctx.fillRect(11, 4, 1, 10);
      ctx.fillStyle = '#d4a72c';
      px(ctx, 4, 4, '#d4a72c');
      px(ctx, 11, 13, '#d4a72c');
      // Worn threshold.
      ctx.fillStyle = '#2b1c0a';
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillStyle = '#8a651b';
      ctx.fillRect(4, 15, 8, 1);
      return true;
    }

    if (tile === TileType.LihzahrdAltar) {
      // Sun-stone pedestal: stepped base, carved column and a blazing gold orb.
      ctx.fillStyle = '#3a1a0e';
      ctx.fillRect(2, 14, 12, 2);
      ctx.fillRect(3, 12, 10, 2);
      ctx.fillStyle = '#a65f2e';
      ctx.fillRect(4, 12, 8, 1);
      ctx.fillStyle = '#6b3418';
      ctx.fillRect(3, 13, 10, 1);
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(5, 12, 6, 1);
      ctx.fillStyle = '#8f4a22';
      ctx.fillRect(6, 7, 4, 6);
      ctx.fillStyle = '#c8813c';
      ctx.fillRect(6, 7, 1, 6);
      ctx.fillStyle = '#6b3418';
      ctx.fillRect(9, 8, 1, 5);
      // Carved sun glyph on the column.
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(7, 9, 2, 1);
      ctx.fillRect(7, 11, 2, 1);
      px(ctx, 8, 10, '#f0c96a');
      // Broad altar capital.
      ctx.fillStyle = '#3a1a0e';
      ctx.fillRect(3, 6, 10, 2);
      ctx.fillStyle = '#8f4a22';
      ctx.fillRect(4, 6, 8, 1);
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(4, 6, 2, 1);
      ctx.fillRect(10, 6, 2, 1);
      // Warm halo and faceted gold sun orb.
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.fillRect(4, 1, 8, 5);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(6, 2, 3, 2);
      ctx.fillRect(5, 3, 5, 2);
      ctx.fillRect(7, 1, 2, 1);
      ctx.fillRect(7, 4, 2, 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(6, 2, 2, 1);
      ctx.fillRect(7, 3, 1, 1);
      ctx.fillStyle = '#ffffff';
      px(ctx, 7, 2, '#ffffff');
      // Radiating sun rays.
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(7, 0, 2, 1);
      ctx.fillRect(7, 5, 2, 1);
      ctx.fillRect(4, 3, 1, 2);
      ctx.fillRect(11, 3, 1, 2);
      px(ctx, 5, 1, '#fbbf24');
      px(ctx, 10, 1, '#fbbf24');
      px(ctx, 5, 5, '#fbbf24');
      px(ctx, 10, 5, '#fbbf24');
      return true;
    }

    if (tile === TileType.ShimmerLiquid) {
      // Iridescent aether pool: dithered magenta / lavender / cyan bands with
      // white starlight flecks so the liquid reads as a galaxy in the dark.
      const rng = mulberry32(2170);
      const bands: readonly string[] = [
        '#a5f3fc',
        '#a5f3fc',
        '#67e8f9',
        '#c4b5fd',
        '#d8b4fe',
        '#e879f9',
        '#e879f9',
        '#c084fc',
        '#c084fc',
        '#a855f7',
        '#a855f7',
        '#9333ea',
        '#7e22ce',
        '#7e22ce',
        '#6b21a8',
        '#581c87',
      ];
      for (let y = 0; y < SPRITE_SIZE; y += 1) {
        ctx.fillStyle = y === 0 ? '#bae6fd' : bands[y];
        ctx.fillRect(0, y, SPRITE_SIZE, 1);
        // Dither neighbouring band colours for a liquid, non-flat gradient.
        const dither = rng() > 0.55 ? bands[Math.max(0, y - 1)] : bands[Math.min(15, y + 1)];
        for (let x = 0; x < SPRITE_SIZE; x += 1) {
          if (rng() > 0.82) {
            px(ctx, x, y, dither);
          }
        }
      }
      // Cyan liquid surface crest with lavender undertow.
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(2, 0, 4, 1);
      ctx.fillRect(10, 0, 3, 1);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(0, 1, 16, 1);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(4, 2, 3, 1);
      ctx.fillRect(11, 2, 2, 1);
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(6, 3, 3, 1);
      ctx.fillRect(2, 6, 2, 1);
      ctx.fillRect(12, 7, 2, 1);
      // Liquid highlight ripples.
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(5, 9, 3, 1);
      ctx.fillRect(9, 12, 3, 1);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(3, 11, 2, 1);
      ctx.fillRect(12, 4, 2, 1);
      // Shimmering white stars.
      drawPixelSparkle(ctx, 3, 4, '#ffffff', '#e879f9');
      drawPixelSparkle(ctx, 12, 8, '#ffffff', '#c084fc');
      drawPixelSparkle(ctx, 6, 13, '#fdf4ff', '#67e8f9');
      drawPixelSparkle(ctx, 9, 2, '#ffffff', '#f0abfc');
      px(ctx, 14, 13, '#ffffff');
      px(ctx, 1, 9, '#fdf4ff');
      return true;
    }

    if (tile === TileType.LivingWood) {
      // Warm living heartwood: deep amber grain with glowing sap flecks.
      const rng = mulberry32(2210);
      ctx.fillStyle = '#80522e';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      for (let band = 0; band < 4; band += 1) {
        const y = band * 4;
        ctx.fillStyle = band % 2 === 0 ? '#946037' : '#744928';
        ctx.fillRect(0, y, SPRITE_SIZE, 3);
        ctx.fillStyle = '#5a371d';
        ctx.fillRect(0, y + 3, SPRITE_SIZE, 1);
      }
      for (let i = 0; i < 12; i += 1) {
        const x = Math.floor(rng() * SPRITE_SIZE);
        const y = Math.floor(rng() * SPRITE_SIZE);
        ctx.fillStyle = rng() > 0.55 ? '#b98048' : '#6b4224';
        ctx.fillRect(x, y, 1, 2 + Math.floor(rng() * 3));
      }
      ctx.fillStyle = '#d8a35f';
      ctx.fillRect(3, 2, 5, 1);
      ctx.fillRect(8, 9, 4, 1);
      ctx.fillStyle = '#f2d08a';
      px(ctx, 5, 6, '#f2d08a');
      px(ctx, 12, 12, '#f2d08a');
      px(ctx, 2, 13, '#9cffb0');
      px(ctx, 13, 4, '#9cffb0');
      ctx.fillStyle = 'rgba(255, 224, 150, 0.22)';
      ctx.fillRect(0, 0, 2, SPRITE_SIZE);
      return true;
    }

    if (tile === TileType.HoneyTile) {
      // Amber honey with a bright top meniscus and slow golden swirls.
      const rng = mulberry32(2211);
      ctx.fillStyle = '#f5b024';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      for (let y = 0; y < SPRITE_SIZE; y += 1) {
        const shade =
          y < 3
            ? '#ffd35a'
            : y < 8
              ? '#f5b024'
              : y < 12
                ? '#e39a16'
                : '#c97f10';
        ctx.fillStyle = shade;
        ctx.fillRect(0, y, SPRITE_SIZE, 1);
      }
      ctx.fillStyle = '#ffe28a';
      ctx.fillRect(1, 0, 14, 2);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(3, 0, 5, 1);
      ctx.fillRect(11, 1, 3, 1);
      for (let i = 0; i < 16; i += 1) {
        const x = Math.floor(rng() * SPRITE_SIZE);
        const y = 3 + Math.floor(rng() * 12);
        ctx.fillStyle = rng() > 0.5 ? '#ffcf58' : '#b96f0d';
        ctx.fillRect(x, y, 2, 1);
      }
      ctx.fillStyle = 'rgba(255, 247, 200, 0.55)';
      ctx.fillRect(4, 5, 3, 1);
      ctx.fillRect(10, 10, 2, 1);
      return true;
    }

    if (tile === TileType.Sunflower) {
      // Cheerful golden sunflower on a green stalk.
      ctx.fillStyle = '#2f7d32';
      ctx.fillRect(7, 7, 2, 9);
      ctx.fillStyle = '#4fa64a';
      ctx.fillRect(4, 10, 4, 2);
      ctx.fillRect(8, 12, 4, 2);
      const petals: ReadonlyArray<readonly [number, number]> = [
        [7, 1],
        [4, 2],
        [10, 2],
        [2, 5],
        [12, 5],
        [3, 8],
        [11, 8],
        [6, 9],
        [9, 9],
      ];
      for (const [pxX, pxY] of petals) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(pxX, pxY, 2, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(pxX, pxY, 1, 1);
      }
      ctx.fillStyle = '#a16207';
      ctx.fillRect(6, 5, 4, 4);
      ctx.fillStyle = '#713f12';
      ctx.fillRect(7, 6, 2, 2);
      ctx.fillStyle = '#fef9c3';
      px(ctx, 6, 4, '#fef9c3');
      px(ctx, 9, 4, '#fef9c3');
      return true;
    }

    return false;
  }

  /**
   * v2.21.0 16x16 icons for living wood, sunflowers, the Clentaminator, its
   * four glass solution bottles and the pyramid's pharaoh robe.
   */
  private paintV2210EcologyItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    if (itemId === 'living_wood') {
      ctx.fillStyle = '#5a371d';
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#946037';
      ctx.fillRect(3, 3, 10, 10);
      for (let y = 4; y < 12; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? '#b98048' : '#744928';
        ctx.fillRect(4, y, 8, 1);
      }
      ctx.fillStyle = '#d8a35f';
      ctx.fillRect(4, 4, 3, 1);
      ctx.fillRect(8, 10, 3, 1);
      px(ctx, 6, 7, '#9cffb0');
      px(ctx, 10, 5, '#9cffb0');
      return;
    }

    if (itemId === 'sunflower') {
      ctx.fillStyle = '#2f7d32';
      ctx.fillRect(7, 7, 2, 8);
      ctx.fillStyle = '#3f9142';
      ctx.fillRect(4, 10, 4, 2);
      ctx.fillRect(8, 12, 4, 2);
      const petals: ReadonlyArray<readonly [number, number]> = [
        [7, 1],
        [4, 3],
        [10, 3],
        [2, 5],
        [12, 5],
        [3, 8],
        [11, 8],
        [6, 9],
        [9, 9],
      ];
      for (const [x, y] of petals) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x, y, 2, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = '#a16207';
      ctx.fillRect(6, 5, 4, 4);
      ctx.fillStyle = '#713f12';
      ctx.fillRect(7, 6, 2, 2);
      px(ctx, 6, 4, '#fef9c3');
      px(ctx, 9, 4, '#fef9c3');
      return;
    }

    if (itemId === 'clentaminator') {
      // Steam-metal spray gun with a cyan pressure tank and brass nozzle.
      ctx.fillStyle = '#334155';
      ctx.fillRect(2, 6, 11, 4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(2, 6, 11, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(3, 6, 8, 1);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(12, 5, 3, 3);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(13, 5, 2, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(4, 10, 3, 4);
      ctx.fillRect(8, 10, 2, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(3, 2, 7, 5);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(4, 2, 5, 2);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(4, 5, 5, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(2, 1, 2, 2);
      px(ctx, 14, 4, '#fde047');
      return;
    }

    const solutionColors: Partial<
      Record<ItemId, { glass: string; liquid: string; shine: string }>
    > = {
      green_solution: { glass: '#86efac', liquid: '#22c55e', shine: '#dcfce7' },
      blue_solution: { glass: '#93c5fd', liquid: '#3b82f6', shine: '#dbeafe' },
      purple_solution: { glass: '#d8b4fe', liquid: '#9333ea', shine: '#f3e8ff' },
      red_solution: { glass: '#fca5a5', liquid: '#dc2626', shine: '#fee2e2' },
    };
    const solution = solutionColors[itemId];
    if (solution) {
      // Four-color stoppered glass bottle, each with its own luminous liquid.
      ctx.fillStyle = '#475569';
      ctx.fillRect(6, 1, 4, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(6, 1, 3, 1);
      ctx.fillStyle = solution.glass;
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillRect(3, 5, 10, 9);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.fillRect(4, 6, 2, 7);
      ctx.fillStyle = solution.liquid;
      ctx.fillRect(4, 8, 8, 5);
      ctx.fillRect(5, 6, 6, 2);
      ctx.fillStyle = solution.shine;
      ctx.fillRect(5, 7, 2, 1);
      px(ctx, 11, 9, solution.shine);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(3, 13, 10, 1);
      return;
    }

    if (itemId === 'pharaoh_robe') {
      // Gold-trimmed white robe with a lapis collar and nemes headcloth clue.
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(5, 5, 6, 9);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(4, 7, 8, 7);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillRect(5, 1, 6, 1);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(5, 5, 6, 2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(4, 6, 1, 8);
      ctx.fillRect(11, 6, 1, 8);
      ctx.fillRect(5, 14, 6, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, 4, 1, 1);
      ctx.fillRect(9, 4, 1, 1);
      px(ctx, 8, 3, '#fef08a');
      px(ctx, 7, 10, '#1d4ed8');
      px(ctx, 8, 11, '#facc15');
      return;
    }
  }

  /**
   * v2.17.0 16x16 icons for the Jungle Temple key, the Lihzahrd material, the
   * four Aether Shimmer relics and the Rod of Harmony. Hard 1px edges keep the
   * silhouettes crisp in the hotbar and inventory grid.
   */
  private paintV2170LandmarkItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'temple_key': {
        // Antique-gold key with a sun-disc bow and two blunt temple teeth.
        ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
        ctx.fillRect(3, 1, 10, 14);
        ctx.fillStyle = '#57330a';
        ctx.fillRect(7, 5, 4, 10);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(8, 6, 2, 9);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(8, 6, 1, 9);
        // Sun-disc bow.
        ctx.fillStyle = '#57330a';
        ctx.fillRect(5, 1, 7, 5);
        ctx.fillRect(4, 2, 9, 3);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(6, 2, 5, 3);
        ctx.fillRect(5, 3, 7, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(6, 2, 4, 1);
        ctx.fillRect(5, 3, 6, 1);
        ctx.fillStyle = '#fde047';
        px(ctx, 7, 2, '#fde047');
        px(ctx, 8, 3, '#fde047');
        ctx.fillStyle = '#3a1a0e';
        ctx.fillRect(7, 3, 2, 1);
        // Solar rays.
        ctx.fillStyle = '#fbbf24';
        px(ctx, 8, 0, '#fbbf24');
        px(ctx, 3, 3, '#fbbf24');
        px(ctx, 12, 3, '#fbbf24');
        px(ctx, 4, 1, '#fde047');
        px(ctx, 11, 1, '#fde047');
        // Teeth and bright spine.
        ctx.fillStyle = '#57330a';
        ctx.fillRect(9, 10, 4, 2);
        ctx.fillRect(9, 13, 3, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(10, 10, 2, 1);
        ctx.fillRect(10, 13, 1, 1);
        ctx.fillStyle = '#fef08a';
        px(ctx, 8, 7, '#fef08a');
        px(ctx, 8, 9, '#fef08a');
        px(ctx, 10, 10, '#fef08a');
        return;
      }
      case 'lihzahrd_brick': {
        // Red-brown Maya brick with dark mortar and an amber stepped glyph.
        ctx.fillStyle = '#3a1a0e';
        ctx.fillRect(1, 2, 14, 12);
        ctx.fillStyle = '#8f4a22';
        ctx.fillRect(2, 3, 12, 4);
        ctx.fillStyle = '#9c5426';
        ctx.fillRect(2, 8, 12, 4);
        ctx.fillStyle = '#c8813c';
        ctx.fillRect(3, 3, 4, 1);
        ctx.fillRect(9, 3, 4, 1);
        ctx.fillRect(3, 8, 3, 1);
        ctx.fillRect(7, 8, 5, 1);
        ctx.fillStyle = '#4a2312';
        ctx.fillRect(2, 7, 12, 1);
        ctx.fillRect(2, 12, 12, 1);
        ctx.fillRect(7, 3, 1, 4);
        ctx.fillRect(4, 8, 1, 4);
        ctx.fillRect(11, 8, 1, 4);
        // Maya stepped-fret glyph.
        ctx.fillStyle = '#5c2c14';
        ctx.fillRect(5, 4, 5, 1);
        ctx.fillRect(4, 5, 1, 1);
        ctx.fillRect(10, 5, 1, 1);
        ctx.fillStyle = '#d9a441';
        ctx.fillRect(7, 4, 2, 1);
        ctx.fillRect(6, 5, 1, 1);
        ctx.fillRect(9, 5, 1, 1);
        ctx.fillRect(7, 6, 2, 1);
        ctx.fillStyle = '#f0c96a';
        ctx.fillRect(7, 5, 2, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.fillRect(1, 14, 14, 1);
        px(ctx, 12, 10, '#d9a441');
        px(ctx, 3, 11, '#c8813c');
        return;
      }
      case 'aetherium_block': {
        // Iridescent crystal cube: lavender top, magenta left, cyan right.
        ctx.fillStyle = 'rgba(232, 121, 249, 0.18)';
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#4c1d95';
        ctx.beginPath();
        ctx.moveTo(8, 1);
        ctx.lineTo(14, 4);
        ctx.lineTo(8, 7);
        ctx.lineTo(2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, 4);
        ctx.lineTo(8, 7);
        ctx.lineTo(8, 14);
        ctx.lineTo(2, 11);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(14, 4);
        ctx.lineTo(8, 7);
        ctx.lineTo(8, 14);
        ctx.lineTo(14, 11);
        ctx.closePath();
        ctx.fill();
        // Top facet.
        ctx.fillStyle = '#e9d5ff';
        ctx.beginPath();
        ctx.moveTo(8, 2);
        ctx.lineTo(12, 4);
        ctx.lineTo(8, 6);
        ctx.lineTo(4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f0abfc';
        ctx.fillRect(7, 3, 2, 2);
        // Magenta left face with a violet inner facet.
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(3, 5, 5, 5);
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(4, 6, 3, 4);
        ctx.fillStyle = '#f0abfc';
        ctx.fillRect(4, 6, 1, 3);
        // Cyan right face with an icy highlight.
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(8, 6, 5, 6);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(9, 7, 3, 4);
        ctx.fillStyle = '#cffafe';
        ctx.fillRect(9, 7, 1, 3);
        // 1px crystal rims.
        ctx.strokeStyle = '#4c1d95';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(8, 1);
        ctx.lineTo(2, 4);
        ctx.lineTo(2, 11);
        ctx.lineTo(8, 14);
        ctx.lineTo(14, 11);
        ctx.lineTo(14, 4);
        ctx.closePath();
        ctx.stroke();
        drawPixelSparkle(ctx, 4, 9, '#ffffff', '#e879f9');
        drawPixelSparkle(ctx, 12, 5, '#ffffff', '#67e8f9');
        px(ctx, 7, 3, '#ffffff');
        return;
      }
      case 'vital_crystal': {
        // Rose-pink faceted heart crystal with a hot white core.
        ctx.fillStyle = 'rgba(251, 113, 133, 0.2)';
        ctx.fillRect(1, 2, 14, 13);
        ctx.fillStyle = '#881337';
        ctx.fillRect(3, 3, 4, 2);
        ctx.fillRect(9, 3, 4, 2);
        ctx.fillRect(2, 4, 5, 4);
        ctx.fillRect(9, 4, 5, 4);
        ctx.fillRect(2, 8, 12, 2);
        ctx.fillRect(3, 10, 10, 2);
        ctx.fillRect(5, 12, 6, 1);
        ctx.fillRect(7, 13, 2, 1);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(3, 4, 4, 2);
        ctx.fillRect(9, 4, 4, 2);
        ctx.fillRect(3, 6, 10, 3);
        ctx.fillRect(4, 9, 8, 2);
        ctx.fillRect(6, 11, 4, 1);
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(3, 5, 3, 1);
        ctx.fillRect(4, 7, 5, 2);
        ctx.fillRect(6, 9, 4, 1);
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(4, 4, 2, 1);
        ctx.fillRect(7, 6, 2, 1);
        // Cool facet seams running through the gem.
        ctx.fillStyle = '#9f1239';
        px(ctx, 8, 5, '#9f1239');
        px(ctx, 6, 7, '#9f1239');
        px(ctx, 10, 8, '#9f1239');
        px(ctx, 8, 10, '#9f1239');
        ctx.fillStyle = '#fecdd3';
        px(ctx, 5, 9, '#fecdd3');
        px(ctx, 11, 6, '#fecdd3');
        drawPixelSparkle(ctx, 12, 2, '#ffffff', '#fb7185');
        drawPixelSparkle(ctx, 2, 11, '#fff1f2', '#fda4af');
        return;
      }
      case 'arcane_crystal': {
        // Purple-blue arcane starburst with an elongated faceted core.
        const rows: ReadonlyArray<readonly [number, number, number]> = [
          [1, 7, 8],
          [2, 6, 9],
          [3, 5, 10],
          [4, 4, 11],
          [5, 2, 13],
          [6, 2, 13],
          [7, 1, 14],
          [8, 1, 14],
          [9, 2, 13],
          [10, 2, 13],
          [11, 4, 11],
          [12, 5, 10],
          [13, 6, 9],
          [14, 7, 8],
        ];
        for (const [y, start, end] of rows) {
          const width = end - start + 1;
          ctx.fillStyle = '#2e1065';
          ctx.fillRect(start, y, width, 1);
          if (width > 2) {
            const mid = start + Math.floor(width / 2);
            ctx.fillStyle = '#a855f7';
            ctx.fillRect(start + 1, y, Math.max(1, mid - start), 1);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(mid, y, Math.max(1, end - mid), 1);
          }
        }
        // Bright crystalline spine.
        ctx.fillStyle = '#e9d5ff';
        ctx.fillRect(7, 3, 2, 9);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, 5, 1, 5);
        px(ctx, 8, 8, '#ffffff');
        // Four-point starlight arms.
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(0, 7, 3, 2);
        ctx.fillRect(13, 7, 3, 2);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(1, 8, 2, 1);
        ctx.fillRect(13, 8, 2, 1);
        ctx.fillStyle = '#f0abfc';
        px(ctx, 3, 4, '#f0abfc');
        px(ctx, 12, 11, '#f0abfc');
        drawPixelSparkle(ctx, 13, 2, '#ffffff', '#38bdf8');
        drawPixelSparkle(ctx, 2, 12, '#fdf4ff', '#a855f7');
        drawPixelSparkle(ctx, 14, 12, '#ffffff', '#c084fc');
        return;
      }
      case 'ambrosia': {
        // Golden aura around a jade nectar fruit crowned with sunlit leaves.
        ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(8, 0, 1, 3);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(4, 1, 4, 2);
        ctx.fillRect(9, 1, 4, 2);
        ctx.fillRect(3, 2, 1, 1);
        ctx.fillRect(12, 2, 1, 1);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(5, 1, 2, 1);
        ctx.fillRect(10, 1, 2, 1);
        // Jade fruit silhouette.
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(4, 4, 8, 2);
        ctx.fillRect(3, 6, 10, 5);
        ctx.fillRect(4, 11, 8, 3);
        ctx.fillRect(6, 14, 4, 1);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(5, 4, 6, 2);
        ctx.fillRect(4, 6, 8, 5);
        ctx.fillRect(5, 11, 6, 3);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(5, 5, 5, 2);
        ctx.fillRect(5, 7, 6, 3);
        ctx.fillRect(6, 10, 4, 2);
        ctx.fillStyle = '#86efac';
        ctx.fillRect(5, 7, 2, 4);
        ctx.fillRect(6, 6, 2, 1);
        ctx.fillStyle = '#d9f99d';
        px(ctx, 6, 7, '#d9f99d');
        px(ctx, 7, 8, '#d9f99d');
        // Golden nectar banding and shine.
        ctx.fillStyle = '#facc15';
        ctx.fillRect(4, 5, 1, 1);
        ctx.fillRect(11, 8, 1, 1);
        ctx.fillRect(6, 13, 4, 1);
        ctx.fillStyle = '#fef08a';
        px(ctx, 4, 5, '#fef08a');
        px(ctx, 7, 12, '#fef08a');
        drawPixelSparkle(ctx, 12, 3, '#ffffff', '#facc15');
        drawPixelSparkle(ctx, 3, 12, '#fef9c3', '#4ade80');
        drawPixelSparkle(ctx, 13, 10, '#ffffff', '#fde047');
        return;
      }
      case 'rod_of_harmony': {
        // Golden staff crowned by a prismatic star: magenta, violet and cyan.
        for (let i = 0; i < 9; i += 1) {
          const x = 2 + i;
          const y = 14 - i;
          ctx.fillStyle = '#57330a';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#d97706' : '#b45309';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          if (i % 3 === 0) {
            ctx.fillStyle = '#fde047';
            px(ctx, x + 1, y + 1, '#fde047');
          }
        }
        // Gold crown prongs.
        ctx.fillStyle = '#57330a';
        ctx.fillRect(8, 3, 7, 4);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(9, 4, 5, 2);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(9, 4, 3, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(9, 1, 2, 3);
        ctx.fillRect(12, 0, 2, 4);
        ctx.fillRect(15, 2, 1, 2);
        ctx.fillStyle = '#fde047';
        px(ctx, 9, 1, '#fde047');
        px(ctx, 12, 0, '#fde047');
        // Prismatic star gem.
        ctx.fillStyle = '#7e22ce';
        ctx.fillRect(11, 2, 3, 3);
        ctx.fillStyle = '#e879f9';
        ctx.fillRect(11, 2, 2, 2);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(12, 3, 2, 2);
        ctx.fillStyle = '#ffffff';
        px(ctx, 12, 2, '#ffffff');
        // Harmony sparkles.
        drawPixelSparkle(ctx, 2, 3, '#ffffff', '#e879f9');
        drawPixelSparkle(ctx, 14, 9, '#fdf4ff', '#67e8f9');
        drawPixelSparkle(ctx, 5, 8, '#fef08a', '#fbbf24');
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.20.0 16x16 icons for the three accessory trees, special ammo, the five
   * class emblems and the four class armor sets. Every silhouette is built
   * from hard-edged pixel blocks so it stays legible in the hotbar.
   */
  private paintV2200LoadoutItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'rocket_boots':
      case 'spectre_boots':
      case 'lightning_boots':
      case 'terraspark_boots':
      case 'ice_skates': {
        const body =
          itemId === 'rocket_boots'
            ? '#92400e'
            : itemId === 'spectre_boots'
              ? '#6d28d9'
              : itemId === 'lightning_boots'
                ? '#ca8a04'
                : itemId === 'terraspark_boots'
                  ? '#c2410c'
                  : '#2563eb';
        const accent =
          itemId === 'rocket_boots'
            ? '#fbbf24'
            : itemId === 'spectre_boots'
              ? '#c4b5fd'
              : itemId === 'lightning_boots'
                ? '#fef08a'
                : itemId === 'terraspark_boots'
                  ? '#fde047'
                  : '#bfdbfe';
        // Boot shaft and sole.
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(3, 3, 6, 9);
        ctx.fillStyle = body;
        ctx.fillRect(4, 3, 5, 8);
        ctx.fillRect(4, 10, 8, 3);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(4, 13, 9, 1);
        ctx.fillStyle = accent;
        ctx.fillRect(5, 4, 1, 5);
        if (itemId === 'rocket_boots' || itemId === 'terraspark_boots') {
          ctx.fillStyle = '#f97316';
          ctx.fillRect(1, 9, 3, 2);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(2, 7, 2, 2);
          ctx.fillStyle = '#fff7ed';
          px(ctx, 2, 6, '#fff7ed');
        }
        if (itemId === 'spectre_boots') {
          ctx.fillStyle = '#ddd6fe';
          ctx.fillRect(1, 5, 2, 2);
          ctx.fillRect(0, 8, 2, 1);
        }
        if (itemId === 'lightning_boots' || itemId === 'terraspark_boots') {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(11, 3, 1, 3);
          ctx.fillRect(10, 5, 2, 1);
          ctx.fillRect(12, 5, 1, 3);
          ctx.fillRect(11, 8, 1, 2);
        }
        if (itemId === 'ice_skates') {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(3, 13, 11, 1);
          ctx.fillRect(2, 12, 2, 1);
        }
        return;
      }
      case 'aglet': {
        ctx.fillStyle = '#b45309';
        ctx.fillRect(3, 6, 10, 4);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(4, 6, 8, 3);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(5, 7, 2, 1);
        ctx.fillRect(9, 7, 2, 1);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(3, 10, 10, 1);
        return;
      }
      case 'shiny_red_balloon':
      case 'cloud_in_a_balloon':
      case 'blue_horseshoe_balloon': {
        const balloon =
          itemId === 'shiny_red_balloon'
            ? '#ef4444'
            : itemId === 'cloud_in_a_balloon'
              ? '#60a5fa'
              : '#3b82f6';
        const shine =
          itemId === 'shiny_red_balloon'
            ? '#fecaca'
            : itemId === 'cloud_in_a_balloon'
              ? '#f8fafc'
              : '#bfdbfe';
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(5, 2, 6, 2);
        ctx.fillRect(3, 4, 10, 6);
        ctx.fillRect(4, 10, 8, 2);
        ctx.fillRect(6, 12, 4, 1);
        ctx.fillStyle = balloon;
        ctx.fillRect(4, 3, 8, 2);
        ctx.fillRect(3, 5, 10, 4);
        ctx.fillRect(5, 9, 6, 2);
        ctx.fillStyle = shine;
        ctx.fillRect(5, 4, 2, 1);
        ctx.fillRect(6, 5, 1, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(8, 12, 1, 3);
        if (itemId === 'cloud_in_a_balloon') {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(9, 2, 4, 2);
          ctx.fillRect(10, 1, 2, 1);
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(12, 3, 2, 1);
        }
        if (itemId === 'blue_horseshoe_balloon') {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(9, 8, 2, 2);
          ctx.fillRect(11, 7, 2, 1);
          ctx.fillRect(12, 9, 1, 2);
          ctx.fillRect(10, 11, 1, 1);
        }
        return;
      }
      case 'obsidian_shield':
      case 'ankh_shield': {
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(3, 2, 10, 3);
        ctx.fillRect(2, 5, 12, 6);
        ctx.fillRect(4, 11, 8, 3);
        ctx.fillRect(6, 14, 4, 1);
        ctx.fillStyle = '#4338ca';
        ctx.fillRect(3, 4, 10, 2);
        ctx.fillRect(3, 6, 10, 4);
        ctx.fillStyle = '#818cf8';
        ctx.fillRect(4, 5, 4, 1);
        if (itemId === 'ankh_shield') {
          ctx.fillStyle = '#eab308';
          ctx.fillRect(7, 4, 2, 8);
          ctx.fillRect(5, 6, 6, 2);
          ctx.fillRect(5, 10, 6, 1);
          ctx.fillStyle = '#fef9c3';
          px(ctx, 7, 4, '#fef9c3');
        } else {
          ctx.fillStyle = '#a5b4fc';
          ctx.fillRect(6, 6, 4, 4);
          ctx.fillStyle = '#312e81';
          ctx.fillRect(7, 7, 2, 2);
        }
        return;
      }
      case 'ankh_charm': {
        ctx.fillStyle = '#a16207';
        ctx.fillRect(7, 2, 2, 11);
        ctx.fillRect(4, 4, 8, 2);
        ctx.fillRect(4, 9, 8, 2);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(7, 3, 1, 9);
        ctx.fillRect(5, 5, 6, 1);
        ctx.fillRect(5, 10, 6, 1);
        ctx.fillStyle = '#fef9c3';
        px(ctx, 7, 3, '#fef9c3');
        px(ctx, 5, 5, '#fef9c3');
        return;
      }
      case 'musket_ball': {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(5, 5, 6, 6);
        ctx.fillRect(4, 6, 8, 4);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(5, 4, 6, 1);
        ctx.fillRect(5, 6, 6, 3);
        ctx.fillStyle = '#fcd34d';
        ctx.fillRect(6, 5, 2, 1);
        ctx.fillRect(7, 6, 2, 1);
        ctx.fillStyle = '#fef3c7';
        px(ctx, 6, 5, '#fef3c7');
        ctx.fillStyle = '#f97316';
        ctx.fillRect(1, 10, 2, 1);
        ctx.fillRect(12, 4, 2, 1);
        return;
      }
      case 'jester_arrow':
      case 'ichor_arrow': {
        const shaft = itemId === 'jester_arrow' ? '#a855f7' : '#eab308';
        const tip = itemId === 'jester_arrow' ? '#f5d0fe' : '#fef08a';
        ctx.fillStyle = '#4c1d95';
        ctx.fillRect(2, 12, 10, 1);
        ctx.fillStyle = shaft;
        ctx.fillRect(3, 11, 9, 1);
        ctx.fillRect(4, 10, 8, 1);
        ctx.fillStyle = tip;
        ctx.fillRect(12, 9, 2, 2);
        ctx.fillRect(13, 8, 1, 1);
        ctx.fillRect(13, 11, 1, 1);
        ctx.fillStyle = tip;
        ctx.fillRect(2, 11, 1, 3);
        ctx.fillRect(1, 12, 1, 3);
        if (itemId === 'jester_arrow') {
          ctx.fillStyle = '#f5d0fe';
          ctx.fillRect(7, 3, 1, 3);
          ctx.fillRect(6, 4, 3, 1);
        } else {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(8, 5, 2, 2);
          ctx.fillRect(9, 7, 1, 2);
        }
        return;
      }
      case 'chlorophyte_bullet': {
        ctx.fillStyle = '#14532d';
        ctx.fillRect(5, 4, 6, 8);
        ctx.fillRect(6, 3, 4, 1);
        ctx.fillRect(6, 12, 4, 1);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(6, 4, 4, 7);
        ctx.fillStyle = '#bbf7d0';
        ctx.fillRect(7, 5, 2, 1);
        ctx.fillRect(8, 6, 1, 2);
        ctx.fillStyle = '#86efac';
        ctx.fillRect(2, 5, 2, 1);
        ctx.fillRect(12, 9, 2, 1);
        ctx.fillRect(1, 9, 2, 1);
        return;
      }
      case 'warrior_emblem':
      case 'ranger_emblem':
      case 'sorcerer_emblem':
      case 'summoner_emblem':
      case 'avenger_emblem': {
        const colors: Record<string, [string, string, string]> = {
          warrior_emblem: ['#7f1d1d', '#dc2626', '#fca5a5'],
          ranger_emblem: ['#14532d', '#16a34a', '#bbf7d0'],
          sorcerer_emblem: ['#1e3a8a', '#2563eb', '#bfdbfe'],
          summoner_emblem: ['#4c1d95', '#9333ea', '#e9d5ff'],
          avenger_emblem: ['#7c2d12', '#ea580c', '#fed7aa'],
        };
        const [dark, mid, light] = colors[itemId];
        ctx.fillStyle = dark;
        ctx.fillRect(3, 2, 10, 2);
        ctx.fillRect(2, 4, 12, 7);
        ctx.fillRect(3, 11, 10, 2);
        ctx.fillStyle = mid;
        ctx.fillRect(4, 3, 8, 2);
        ctx.fillRect(3, 5, 10, 5);
        ctx.fillStyle = light;
        // Simple class sigil: sword / arrow / star / claw / crossed blades.
        if (itemId === 'warrior_emblem') {
          ctx.fillRect(7, 4, 2, 7);
          ctx.fillRect(5, 6, 6, 1);
        } else if (itemId === 'ranger_emblem') {
          ctx.fillRect(5, 8, 7, 1);
          ctx.fillRect(10, 6, 2, 2);
          ctx.fillRect(4, 7, 2, 1);
        } else if (itemId === 'sorcerer_emblem') {
          ctx.fillRect(7, 5, 1, 5);
          ctx.fillRect(5, 7, 5, 1);
          ctx.fillRect(6, 6, 3, 3);
        } else if (itemId === 'summoner_emblem') {
          ctx.fillRect(5, 5, 2, 5);
          ctx.fillRect(9, 5, 2, 5);
          ctx.fillRect(7, 7, 2, 2);
          ctx.fillRect(4, 10, 3, 1);
          ctx.fillRect(9, 10, 3, 1);
        } else {
          ctx.fillRect(5, 4, 1, 8);
          ctx.fillRect(10, 4, 1, 8);
          ctx.fillRect(6, 6, 4, 1);
          ctx.fillRect(7, 8, 2, 2);
        }
        return;
      }
      case 'molten_armor':
      case 'necro_armor':
      case 'jungle_armor':
      case 'spider_armor': {
        const palettes: Record<string, [string, string, string]> = {
          molten_armor: ['#7c2d12', '#ea580c', '#fde047'],
          necro_armor: ['#1e293b', '#475569', '#cbd5e1'],
          jungle_armor: ['#14532d', '#15803d', '#fde047'],
          spider_armor: ['#3b0764', '#6b21a8', '#d8b4fe'],
        };
        const [dark, mid, accent] = palettes[itemId];
        // Chestplate: shoulders, torso, skirt.
        ctx.fillStyle = dark;
        ctx.fillRect(2, 3, 12, 2);
        ctx.fillRect(3, 5, 10, 6);
        ctx.fillRect(4, 11, 8, 3);
        ctx.fillStyle = mid;
        ctx.fillRect(4, 4, 8, 2);
        ctx.fillRect(4, 6, 8, 4);
        ctx.fillRect(5, 11, 6, 2);
        ctx.fillStyle = accent;
        ctx.fillRect(7, 6, 2, 5);
        ctx.fillRect(4, 6, 1, 3);
        ctx.fillRect(11, 6, 1, 3);
        if (itemId === 'molten_armor') {
          ctx.fillStyle = '#f97316';
          ctx.fillRect(1, 8, 2, 2);
          ctx.fillRect(13, 8, 2, 2);
        }
        if (itemId === 'necro_armor') {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(6, 3, 1, 2);
          ctx.fillRect(9, 3, 1, 2);
        }
        if (itemId === 'spider_armor') {
          ctx.fillStyle = '#e9d5ff';
          ctx.fillRect(3, 10, 1, 3);
          ctx.fillRect(12, 10, 1, 3);
        }
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.19.0 traversal icons: coiled hemp rope, a rail sleeper pair, the cyan
   * Cthulhu shield and a corked blue mana flask.
   */
  private paintV2190TraversalItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'rope': {
        // Coiled rope with a loose hanging tail.
        ctx.fillStyle = '#4a321a';
        ctx.fillRect(2, 3, 12, 8);
        ctx.fillStyle = '#8f6737';
        ctx.fillRect(3, 2, 10, 8);
        for (let row = 0; row < 7; row += 1) {
          ctx.fillStyle = row % 2 === 0 ? '#b0864e' : '#d8b47a';
          ctx.fillRect(4, 3 + row, 8, 1);
          ctx.fillStyle = '#6b4a24';
          ctx.fillRect(4 + (row % 4), 3 + row, 2, 1);
        }
        ctx.fillStyle = '#b0864e';
        ctx.fillRect(10, 9, 2, 5);
        ctx.fillStyle = '#d8b47a';
        ctx.fillRect(9, 10, 1, 4);
        ctx.fillStyle = '#4a321a';
        ctx.fillRect(10, 14, 2, 1);
        return;
      }
      case 'minecart_track': {
        // Two rails over three sleepers.
        ctx.fillStyle = '#4a321a';
        ctx.fillRect(1, 10, 14, 2);
        ctx.fillStyle = '#8b5a2b';
        for (const sleeperX of [2, 7, 12]) {
          ctx.fillRect(sleeperX, 9, 2, 5);
        }
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(1, 4, 14, 1);
        ctx.fillRect(1, 8, 14, 1);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(1, 3, 14, 1);
        ctx.fillRect(1, 7, 14, 1);
        ctx.fillStyle = '#cbd5e1';
        px(ctx, 1, 3, '#ffffff');
        px(ctx, 14, 7, '#ffffff');
        return;
      }
      case 'shield_of_cthulhu': {
        // Bulwark with a brooding eye and twin cyan wings.
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(3, 2, 10, 2);
        ctx.fillRect(2, 4, 12, 6);
        ctx.fillRect(4, 10, 8, 3);
        ctx.fillRect(6, 13, 4, 1);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(4, 3, 8, 2);
        ctx.fillRect(3, 5, 10, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(4, 5, 8, 1);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillRect(5, 4, 3, 1);
        // Eye sigil.
        ctx.fillStyle = '#082f49';
        ctx.fillRect(5, 6, 6, 3);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(6, 6, 4, 2);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(7, 6, 2, 2);
        ctx.fillStyle = '#67e8f9';
        px(ctx, 7, 6, '#67e8f9');
        // Wing tips.
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(0, 4, 2, 2);
        ctx.fillRect(14, 4, 2, 2);
        ctx.fillRect(1, 7, 1, 1);
        ctx.fillRect(14, 7, 1, 1);
        return;
      }
      case 'mana_potion': {
        // Round blue flask with a cork and a star-shaped highlight.
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(5, 2, 6, 2);
        ctx.fillRect(6, 4, 4, 2);
        ctx.fillRect(4, 6, 8, 7);
        ctx.fillRect(5, 13, 6, 1);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(5, 7, 6, 5);
        ctx.fillRect(4, 8, 8, 3);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(6, 8, 3, 2);
        ctx.fillStyle = '#bfdbfe';
        ctx.fillRect(6, 7, 1, 3);
        px(ctx, 7, 6, '#dbeafe');
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(6, 2, 4, 1);
        ctx.fillStyle = '#a16207';
        ctx.fillRect(7, 1, 2, 1);
        // Sparkle.
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(11, 8, 1, 3);
        ctx.fillRect(10, 9, 3, 1);
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.18.0 16x16 icons for the three yo-yos, three boomerangs, three flails,
   * the bed furniture block and the four vanity outfits. Every silhouette is
   * built from hard-edged 1px blocks so it stays readable in the hotbar.
   */
  private paintV2180CombatFurnitureItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    // Shared bent-blade silhouette for the enchanted boomerang and Flamarang.
    const curvedBladeRows: ReadonlyArray<readonly [number, number, number]> = [
      [2, 10, 5],
      [3, 9, 4],
      [4, 8, 4],
      [5, 7, 4],
      [6, 6, 4],
      [7, 6, 3],
      [8, 5, 4],
      [9, 5, 5],
      [10, 6, 5],
      [11, 7, 5],
      [12, 8, 5],
      [13, 9, 5],
    ];

    switch (itemId) {
      case 'wood_yoyo': {
        // Warm twin wooden discs and a taut white string.
        ctx.fillStyle = 'rgba(217, 119, 6, 0.16)';
        ctx.fillRect(2, 4, 12, 11);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(8, 0, 1, 6);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(9, 0, 1, 5);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(7, 0, 3, 1);
        // Dark wooden disc rim.
        ctx.fillStyle = '#3b2114';
        ctx.fillRect(3, 6, 10, 2);
        ctx.fillRect(2, 8, 12, 4);
        ctx.fillRect(3, 12, 10, 2);
        // Warm timber body.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(4, 6, 8, 2);
        ctx.fillRect(3, 8, 10, 4);
        ctx.fillRect(4, 12, 8, 1);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(4, 6, 6, 1);
        ctx.fillRect(3, 8, 8, 1);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(4, 9, 5, 1);
        ctx.fillStyle = '#5b2c0d';
        ctx.fillRect(10, 8, 3, 4);
        ctx.fillRect(4, 12, 8, 1);
        // Pale axle where the string meets the disc.
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(7, 8, 2, 3);
        px(ctx, 7, 8, '#ffffff');
        px(ctx, 11, 7, '#fbbf24');
        px(ctx, 5, 10, '#fbbf24');
        return;
      }
      case 'amazon_yoyo': {
        // Emerald jungle disc with a vine-patterned face and mint string.
        ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
        ctx.fillRect(2, 4, 12, 11);
        ctx.fillStyle = '#d1fae5';
        ctx.fillRect(8, 0, 1, 6);
        ctx.fillStyle = '#6ee7b7';
        ctx.fillRect(9, 0, 1, 3);
        ctx.fillStyle = '#022c22';
        ctx.fillRect(3, 6, 10, 2);
        ctx.fillRect(2, 8, 12, 4);
        ctx.fillRect(3, 12, 10, 2);
        ctx.fillStyle = '#065f46';
        ctx.fillRect(4, 6, 8, 2);
        ctx.fillRect(3, 8, 10, 4);
        ctx.fillRect(4, 12, 8, 1);
        ctx.fillStyle = '#059669';
        ctx.fillRect(4, 7, 7, 1);
        ctx.fillRect(3, 9, 9, 2);
        // Interlocking jungle vines.
        ctx.fillStyle = '#34d399';
        ctx.fillRect(5, 8, 2, 1);
        ctx.fillRect(7, 9, 2, 1);
        ctx.fillRect(9, 10, 2, 1);
        ctx.fillStyle = '#a7f3d0';
        px(ctx, 5, 8, '#a7f3d0');
        px(ctx, 8, 9, '#a7f3d0');
        px(ctx, 10, 10, '#a7f3d0');
        ctx.fillStyle = '#064e3b';
        px(ctx, 11, 8, '#064e3b');
        px(ctx, 6, 11, '#064e3b');
        px(ctx, 10, 6, '#064e3b');
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(7, 8, 2, 2);
        px(ctx, 7, 8, '#ffffff');
        return;
      }
      case 'terrarian_yoyo': {
        // Starlit Terra disc: emerald rim, glowing cross-star core, green aura.
        ctx.fillStyle = 'rgba(52, 211, 153, 0.24)';
        ctx.fillRect(1, 3, 14, 12);
        ctx.fillStyle = '#a7f3d0';
        ctx.fillRect(8, 0, 1, 4);
        ctx.fillStyle = '#d1fae5';
        px(ctx, 9, 1, '#d1fae5');
        // Dark round rim.
        ctx.fillStyle = '#022c22';
        ctx.fillRect(4, 5, 8, 1);
        ctx.fillRect(3, 6, 10, 2);
        ctx.fillRect(2, 8, 12, 4);
        ctx.fillRect(3, 12, 10, 2);
        ctx.fillRect(4, 14, 8, 1);
        // Terra-green disc body.
        ctx.fillStyle = '#10b981';
        ctx.fillRect(5, 6, 6, 1);
        ctx.fillRect(4, 7, 8, 2);
        ctx.fillRect(3, 9, 10, 2);
        ctx.fillRect(4, 11, 8, 2);
        ctx.fillRect(5, 13, 6, 1);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(4, 8, 7, 1);
        ctx.fillRect(4, 10, 8, 1);
        ctx.fillStyle = '#a7f3d0';
        ctx.fillRect(6, 7, 3, 1);
        // Four-point incandescent star core.
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(7, 6, 2, 7);
        ctx.fillRect(5, 8, 6, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, 8, 2, 2);
        drawPixelSparkle(ctx, 12, 10, '#ffffff', '#6ee7b7');
        drawPixelSparkle(ctx, 4, 13, '#d1fae5', '#34d399');
        return;
      }
      case 'enchanted_boomerang': {
        // Blue-silver magic crescent with a cyan rune down the outer edge.
        ctx.fillStyle = 'rgba(96, 165, 250, 0.2)';
        ctx.fillRect(1, 1, 14, 14);
        for (const [y, x, w] of curvedBladeRows) {
          ctx.fillStyle = '#1e3a8a';
          ctx.fillRect(x, y, w, 1);
        }
        for (const [y, x, w] of curvedBladeRows) {
          if (w <= 2) {
            continue;
          }
          ctx.fillStyle = y < 8 ? '#60a5fa' : '#3b82f6';
          ctx.fillRect(x + 1, y, w - 2, 1);
        }
        // Silver cutting edge and bright rune notches.
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(11, 2, 3, 1);
        ctx.fillRect(9, 4, 2, 1);
        ctx.fillRect(7, 6, 2, 1);
        ctx.fillRect(5, 9, 2, 1);
        ctx.fillRect(8, 11, 2, 1);
        ctx.fillRect(10, 12, 2, 1);
        ctx.fillStyle = '#67e8f9';
        px(ctx, 10, 3, '#67e8f9');
        px(ctx, 7, 8, '#67e8f9');
        px(ctx, 10, 10, '#67e8f9');
        drawPixelSparkle(ctx, 13, 6, '#ffffff', '#93c5fd');
        drawPixelSparkle(ctx, 3, 12, '#dbeafe', '#60a5fa');
        return;
      }
      case 'flamarang': {
        // Molten boomerang: charred rim, lava body and white-hot flame tips.
        ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
        ctx.fillRect(1, 1, 14, 14);
        for (const [y, x, w] of curvedBladeRows) {
          ctx.fillStyle = '#7c2d12';
          ctx.fillRect(x, y, w, 1);
        }
        for (const [y, x, w] of curvedBladeRows) {
          if (w <= 2) {
            continue;
          }
          ctx.fillStyle = y < 8 ? '#ea580c' : '#c2410c';
          ctx.fillRect(x + 1, y, w - 2, 1);
        }
        ctx.fillStyle = '#f97316';
        ctx.fillRect(11, 2, 2, 1);
        ctx.fillRect(9, 4, 1, 1);
        ctx.fillRect(7, 6, 1, 1);
        ctx.fillRect(6, 9, 1, 1);
        ctx.fillRect(9, 11, 1, 1);
        ctx.fillStyle = '#fdba74';
        ctx.fillRect(10, 2, 2, 1);
        ctx.fillRect(7, 7, 1, 1);
        ctx.fillRect(8, 10, 1, 1);
        ctx.fillStyle = '#fde047';
        px(ctx, 12, 1, '#fde047');
        px(ctx, 11, 2, '#fde047');
        px(ctx, 7, 8, '#fde047');
        px(ctx, 3, 14, '#fde047');
        // Flickering flame tongues off both tips.
        ctx.fillStyle = '#fb923c';
        px(ctx, 13, 0, '#fb923c');
        px(ctx, 14, 1, '#fb923c');
        px(ctx, 2, 15, '#fb923c');
        px(ctx, 1, 14, '#fb923c');
        drawPixelSparkle(ctx, 14, 7, '#fff7ed', '#fb923c');
        drawPixelSparkle(ctx, 2, 11, '#ffedd5', '#f97316');
        return;
      }
      case 'paladins_hammer': {
        // Golden two-faced warhammer wreathed in holy light.
        ctx.fillStyle = 'rgba(253, 224, 71, 0.2)';
        ctx.fillRect(1, 1, 14, 14);
        // Gilded shaft and flared pommel.
        ctx.fillStyle = '#57330a';
        ctx.fillRect(6, 6, 4, 8);
        ctx.fillRect(5, 13, 6, 2);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(7, 7, 2, 7);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(7, 7, 1, 6);
        ctx.fillStyle = '#fde047';
        px(ctx, 7, 13, '#fde047');
        // Twin hammer heads joined across the centre.
        ctx.fillStyle = '#713f12';
        ctx.fillRect(1, 2, 14, 4);
        ctx.fillRect(2, 1, 3, 6);
        ctx.fillRect(11, 1, 3, 6);
        ctx.fillRect(5, 1, 6, 6);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(2, 2, 12, 3);
        ctx.fillRect(3, 1, 2, 1);
        ctx.fillRect(11, 1, 2, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(3, 2, 3, 2);
        ctx.fillRect(10, 2, 3, 2);
        ctx.fillRect(6, 2, 4, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(3, 2, 2, 1);
        ctx.fillRect(10, 2, 2, 1);
        ctx.fillStyle = '#fef9c3';
        px(ctx, 4, 2, '#fef9c3');
        px(ctx, 11, 2, '#fef9c3');
        // Blazing white gem set between the faces.
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(7, 2, 2, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(1, 5, 14, 1);
        drawPixelSparkle(ctx, 13, 8, '#ffffff', '#fde047');
        drawPixelSparkle(ctx, 2, 10, '#fef9c3', '#fbbf24');
        return;
      }
      case 'iron_flail': {
        // Heavy iron chain rising to a spiked iron ball.
        for (let i = 0; i < 6; i += 1) {
          const linkX = 2 + i;
          const linkY = 14 - i * 2;
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(linkX, linkY, 2, 2);
          ctx.fillStyle = i % 2 === 0 ? '#94a3b8' : '#64748b';
          ctx.fillRect(linkX, linkY, 1, 1);
        }
        // Round dark-iron silhouette.
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(8, 2, 4, 1);
        ctx.fillRect(7, 3, 6, 2);
        ctx.fillRect(6, 5, 8, 4);
        ctx.fillRect(7, 9, 6, 2);
        ctx.fillRect(8, 11, 4, 1);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(8, 3, 4, 1);
        ctx.fillRect(7, 4, 6, 1);
        ctx.fillRect(7, 5, 7, 3);
        ctx.fillRect(8, 8, 5, 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(8, 4, 3, 1);
        ctx.fillRect(7, 5, 2, 2);
        ctx.fillStyle = '#cbd5e1';
        px(ctx, 8, 4, '#cbd5e1');
        px(ctx, 7, 5, '#e2e8f0');
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 7, 3, 2);
        ctx.fillRect(9, 9, 3, 1);
        // Cardinal and diagonal spikes.
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(9, 0, 2, 2);
        ctx.fillRect(9, 12, 2, 2);
        ctx.fillRect(4, 5, 2, 2);
        ctx.fillRect(13, 5, 2, 2);
        ctx.fillStyle = '#cbd5e1';
        px(ctx, 9, 0, '#cbd5e1');
        px(ctx, 10, 12, '#94a3b8');
        px(ctx, 4, 5, '#94a3b8');
        px(ctx, 14, 5, '#cbd5e1');
        px(ctx, 5, 1, '#94a3b8');
        px(ctx, 12, 2, '#cbd5e1');
        // Central rivet.
        ctx.fillStyle = '#e2e8f0';
        px(ctx, 9, 6, '#e2e8f0');
        return;
      }
      case 'sunfury': {
        // Blazing-gold spiked ball trailing a molten chain.
        ctx.fillStyle = 'rgba(251, 146, 60, 0.24)';
        ctx.fillRect(1, 1, 14, 14);
        for (let i = 0; i < 6; i += 1) {
          const linkX = 2 + i;
          const linkY = 14 - i * 2;
          ctx.fillStyle = '#7c2d12';
          ctx.fillRect(linkX, linkY, 2, 2);
          ctx.fillStyle = i % 2 === 0 ? '#f59e0b' : '#b45309';
          ctx.fillRect(linkX, linkY, 1, 1);
        }
        // Fiery spikes on all four sides.
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(9, 0, 2, 2);
        ctx.fillRect(9, 12, 2, 2);
        ctx.fillRect(4, 4, 2, 2);
        ctx.fillRect(13, 4, 2, 2);
        ctx.fillStyle = '#fbbf24';
        px(ctx, 9, 0, '#fbbf24');
        px(ctx, 10, 12, '#fbbf24');
        px(ctx, 4, 4, '#fbbf24');
        px(ctx, 14, 4, '#fbbf24');
        // Charred rim and molten body.
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(8, 2, 4, 1);
        ctx.fillRect(7, 3, 6, 2);
        ctx.fillRect(6, 5, 8, 4);
        ctx.fillRect(7, 9, 6, 2);
        ctx.fillRect(8, 11, 4, 1);
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(8, 3, 4, 1);
        ctx.fillRect(7, 4, 6, 1);
        ctx.fillRect(7, 5, 7, 3);
        ctx.fillRect(8, 8, 5, 2);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(8, 4, 3, 1);
        ctx.fillRect(7, 5, 3, 2);
        ctx.fillRect(8, 8, 3, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(8, 5, 4, 3);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(9, 6, 2, 2);
        ctx.fillStyle = '#fffbeb';
        px(ctx, 9, 6, '#fffbeb');
        px(ctx, 10, 7, '#fffbeb');
        // Airborne embers.
        ctx.fillStyle = '#fdba74';
        px(ctx, 14, 1, '#fdba74');
        px(ctx, 1, 13, '#fdba74');
        px(ctx, 13, 11, '#fbbf24');
        drawPixelSparkle(ctx, 13, 2, '#fff7ed', '#fb923c');
        drawPixelSparkle(ctx, 2, 10, '#ffedd5', '#f97316');
        return;
      }
      case 'dao_of_pow': {
        // Yin-yang chain ball wrapped in a violet-white balance aura.
        ctx.fillStyle = 'rgba(192, 132, 252, 0.24)';
        ctx.fillRect(1, 1, 14, 14);
        for (let i = 0; i < 5; i += 1) {
          const linkX = 2 + i;
          const linkY = 14 - i * 2;
          ctx.fillStyle = '#3b0764';
          ctx.fillRect(linkX, linkY, 2, 2);
          ctx.fillStyle = i % 2 === 0 ? '#c084fc' : '#7e22ce';
          ctx.fillRect(linkX, linkY, 1, 1);
        }
        // Violet circular rim.
        ctx.fillStyle = '#3b0764';
        ctx.fillRect(6, 2, 4, 1);
        ctx.fillRect(4, 3, 8, 2);
        ctx.fillRect(3, 5, 10, 6);
        ctx.fillRect(4, 11, 8, 2);
        ctx.fillRect(6, 13, 4, 1);
        // White light half.
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(7, 3, 2, 1);
        ctx.fillRect(5, 4, 6, 1);
        ctx.fillRect(4, 5, 8, 1);
        ctx.fillRect(4, 6, 8, 5);
        ctx.fillRect(5, 11, 6, 1);
        ctx.fillRect(7, 12, 2, 1);
        // Black shadow half flowing through the centre.
        ctx.fillStyle = '#111827';
        ctx.fillRect(6, 3, 1, 1);
        ctx.fillRect(5, 4, 2, 1);
        ctx.fillRect(4, 5, 4, 1);
        ctx.fillRect(4, 6, 4, 2);
        ctx.fillRect(4, 8, 3, 2);
        ctx.fillRect(5, 10, 2, 1);
        ctx.fillRect(6, 11, 1, 1);
        // Opposing eyes complete the taiji read.
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(5, 6, 1, 1);
        ctx.fillStyle = '#111827';
        ctx.fillRect(10, 9, 1, 1);
        // Purple rim glow and balance sparkles.
        ctx.fillStyle = '#c084fc';
        px(ctx, 8, 2, '#c084fc');
        px(ctx, 12, 5, '#c084fc');
        px(ctx, 3, 8, '#c084fc');
        px(ctx, 9, 13, '#c084fc');
        px(ctx, 13, 11, '#c084fc');
        drawPixelSparkle(ctx, 13, 3, '#ffffff', '#c084fc');
        drawPixelSparkle(ctx, 2, 11, '#f5d0fe', '#c084fc');
        return;
      }
      case 'bed': {
        // Miniature crimson-wood bed with white pillow and dark quilt rim.
        ctx.fillStyle = 'rgba(185, 28, 28, 0.14)';
        ctx.fillRect(1, 2, 14, 12);
        ctx.fillStyle = '#3b2114';
        ctx.fillRect(2, 3, 2, 10);
        ctx.fillRect(12, 4, 2, 9);
        ctx.fillRect(2, 12, 12, 2);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(2, 4, 1, 8);
        ctx.fillRect(12, 5, 1, 7);
        ctx.fillStyle = '#b45309';
        px(ctx, 2, 4, '#b45309');
        px(ctx, 12, 5, '#b45309');
        // Mattress.
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(3, 7, 10, 4);
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(3, 7, 10, 3);
        // Pillow.
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(3, 6, 4, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(4, 6, 3, 2);
        // Crimson quilt with folded highlights and 1px dark rim.
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(6, 7, 7, 5);
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(7, 8, 6, 3);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(7, 8, 4, 1);
        ctx.fillStyle = '#f87171';
        px(ctx, 8, 9, '#f87171');
        px(ctx, 10, 8, '#f87171');
        // Base rail.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(3, 12, 10, 1);
        ctx.fillStyle = '#6b3410';
        ctx.fillRect(4, 13, 8, 1);
        return;
      }
      case 'familiar_wig': {
        // Tousled adventurer hair above a cobalt travelling tunic.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(4, 2, 8, 1);
        ctx.fillRect(3, 3, 10, 3);
        ctx.fillRect(3, 6, 2, 3);
        ctx.fillRect(11, 6, 2, 3);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(4, 2, 6, 1);
        ctx.fillRect(4, 3, 7, 2);
        ctx.fillRect(4, 6, 1, 2);
        ctx.fillStyle = '#b45309';
        px(ctx, 5, 2, '#b45309');
        px(ctx, 6, 3, '#b45309');
        px(ctx, 9, 3, '#b45309');
        px(ctx, 10, 2, '#b45309');
        ctx.fillStyle = '#3b2114';
        px(ctx, 4, 5, '#3b2114');
        px(ctx, 7, 5, '#3b2114');
        px(ctx, 10, 5, '#3b2114');
        // Face and confident eyes.
        ctx.fillStyle = '#f5d0a9';
        ctx.fillRect(5, 5, 6, 4);
        ctx.fillStyle = '#e7b98f';
        ctx.fillRect(5, 8, 6, 1);
        ctx.fillStyle = '#1e293b';
        px(ctx, 6, 6, '#1e293b');
        px(ctx, 9, 6, '#1e293b');
        ctx.fillStyle = '#b91c1c';
        px(ctx, 7, 8, '#b91c1c');
        // Blue tunic with a pale open collar.
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(3, 10, 10, 4);
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(4, 10, 8, 3);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(5, 10, 2, 1);
        ctx.fillStyle = '#dbeafe';
        ctx.fillRect(7, 9, 2, 2);
        px(ctx, 7, 9, '#ffffff');
        ctx.fillStyle = '#93c5fd';
        px(ctx, 10, 11, '#93c5fd');
        return;
      }
      case 'hero_outfit': {
        // Emerald hero's pointed cap, gold band and a jaunty feather.
        const hatRows: ReadonlyArray<readonly [number, number, number]> = [
          [1, 11, 2],
          [2, 10, 2],
          [3, 9, 2],
          [4, 8, 2],
          [5, 7, 2],
          [6, 6, 3],
          [7, 5, 4],
          [8, 4, 6],
          [9, 2, 12],
          [10, 1, 14],
          [11, 2, 12],
        ];
        for (const [y, x, w] of hatRows) {
          ctx.fillStyle = '#022c22';
          ctx.fillRect(x, y, w, 1);
        }
        for (const [y, x, w] of hatRows) {
          if (w <= 1) {
            continue;
          }
          ctx.fillStyle = y < 8 ? '#059669' : '#047857';
          if (w > 2) {
            ctx.fillRect(x + 1, y, w - 2, 1);
          } else {
            ctx.fillRect(x, y, 1, 1);
          }
        }
        // Lit cone edge and gold hatband.
        ctx.fillStyle = '#10b981';
        ctx.fillRect(10, 2, 1, 1);
        ctx.fillRect(9, 3, 1, 1);
        ctx.fillRect(8, 4, 1, 1);
        ctx.fillRect(7, 5, 1, 1);
        ctx.fillRect(6, 6, 1, 1);
        ctx.fillRect(5, 7, 1, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(5, 8, 6, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(5, 8, 3, 1);
        // Feather plume.
        ctx.fillStyle = '#fde047';
        ctx.fillRect(11, 3, 2, 1);
        px(ctx, 12, 2, '#fde047');
        px(ctx, 13, 4, '#fde047');
        ctx.fillStyle = '#fef9c3';
        px(ctx, 12, 3, '#fef9c3');
        drawPixelSparkle(ctx, 13, 8, '#ffffff', '#fde047');
        drawPixelSparkle(ctx, 3, 12, '#ecfdf5', '#34d399');
        return;
      }
      case 'archaeologist_suit': {
        // Rugged brown explorer fedora with a dark band and gold buckle.
        ctx.fillStyle = '#451a03';
        ctx.fillRect(5, 2, 6, 1);
        ctx.fillRect(4, 3, 8, 1);
        ctx.fillRect(4, 4, 8, 4);
        ctx.fillRect(3, 8, 10, 1);
        ctx.fillRect(1, 9, 14, 1);
        ctx.fillRect(2, 10, 12, 1);
        ctx.fillRect(3, 11, 10, 1);
        // Crown timber.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(5, 3, 6, 1);
        ctx.fillRect(5, 4, 6, 4);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(5, 3, 3, 1);
        ctx.fillRect(5, 4, 2, 2);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(9, 4, 2, 4);
        ctx.fillStyle = '#451a03';
        px(ctx, 6, 3, '#451a03');
        px(ctx, 9, 3, '#451a03');
        // Curved brim with a sunlit left sweep.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(2, 9, 12, 1);
        ctx.fillRect(3, 10, 10, 1);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(2, 9, 5, 1);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(11, 9, 3, 1);
        // Leather band and gold buckle.
        ctx.fillStyle = '#292524';
        ctx.fillRect(4, 7, 8, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(7, 7, 2, 1);
        ctx.fillStyle = '#fde047';
        px(ctx, 7, 7, '#fde047');
        return;
      }
      case 'princess_dress': {
        // Starlight pink gown with a gold tiara and sparkling hem.
        ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
        ctx.fillRect(1, 1, 14, 14);
        // Gold crown with three points and rose gems.
        ctx.fillStyle = '#713f12';
        ctx.fillRect(4, 3, 8, 1);
        ctx.fillRect(3, 4, 10, 2);
        ctx.fillRect(4, 6, 8, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(4, 3, 7, 1);
        ctx.fillRect(4, 4, 8, 1);
        ctx.fillRect(4, 5, 8, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(4, 3, 2, 1);
        ctx.fillRect(9, 4, 2, 1);
        ctx.fillStyle = '#fbbf24';
        px(ctx, 4, 1, '#fbbf24');
        px(ctx, 6, 2, '#fbbf24');
        px(ctx, 8, 1, '#fbbf24');
        px(ctx, 10, 2, '#fbbf24');
        px(ctx, 12, 1, '#fbbf24');
        ctx.fillStyle = '#f472b6';
        px(ctx, 5, 4, '#f472b6');
        px(ctx, 8, 5, '#f472b6');
        px(ctx, 11, 4, '#f472b6');
        // Bodice.
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(6, 6, 4, 3);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(6, 6, 3, 2);
        ctx.fillRect(7, 7, 2, 2);
        // Flared skirt.
        ctx.fillStyle = '#831843';
        ctx.fillRect(5, 8, 6, 1);
        ctx.fillRect(4, 9, 8, 1);
        ctx.fillRect(3, 10, 10, 1);
        ctx.fillRect(3, 11, 10, 1);
        ctx.fillRect(2, 12, 12, 1);
        ctx.fillRect(2, 13, 12, 1);
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(5, 8, 5, 1);
        ctx.fillRect(4, 9, 7, 1);
        ctx.fillRect(4, 10, 8, 1);
        ctx.fillRect(3, 11, 9, 1);
        ctx.fillRect(3, 12, 10, 2);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(5, 9, 2, 2);
        ctx.fillRect(6, 10, 2, 2);
        ctx.fillRect(10, 11, 1, 2);
        // Gold hem and starlight.
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(2, 14, 12, 1);
        ctx.fillStyle = '#fde047';
        px(ctx, 4, 13, '#fde047');
        px(ctx, 11, 13, '#fde047');
        drawPixelSparkle(ctx, 13, 7, '#ffffff', '#f9a8d4');
        drawPixelSparkle(ctx, 2, 10, '#fdf4ff', '#f472b6');
        ctx.fillStyle = '#ffffff';
        px(ctx, 8, 9, '#ffffff');
        px(ctx, 6, 12, '#fdf4ff');
        return;
      }
      default:
        return;
    }
  }

  private paintCrack(stage: number): HTMLCanvasElement {
    const { canvas, ctx } = createCanvas();
    const rng = mulberry32(401 + stage * 37);
    const color = stage >= 3 ? 'rgba(24, 18, 12, 0.92)' : 'rgba(34, 26, 18, 0.78)';
    const highlight = 'rgba(225, 205, 170, 0.45)';
    const lines = 1 + stage;
    for (let line = 0; line < lines; line += 1) {
      let x = 4 + Math.floor(rng() * 8);
      let y = 3 + Math.floor(rng() * 9);
      const steps = 4 + stage * 3;
      for (let step = 0; step < steps; step += 1) {
        px(ctx, x, y, color);
        if (step % 2 === 0 && stage > 0) {
          px(ctx, x + 1, y, highlight);
        }
        const dir = Math.floor(rng() * 4);
        if (dir === 0) x += 1;
        else if (dir === 1) x -= 1;
        else if (dir === 2) y += 1;
        else y -= 1;
        x = Math.max(0, Math.min(15, x));
        y = Math.max(0, Math.min(15, y));
      }
    }
    if (stage === 3) {
      ctx.fillStyle = 'rgba(18, 13, 9, 0.55)';
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(15, 0, 1, 16);
    }
    return canvas;
  }

  private paintV2ItemIcon(ctx: CanvasRenderingContext2D, itemId: ItemId): boolean {
    if (itemId === 'ebonstone') {
      ctx.fillStyle = '#1d1526';
      ctx.fillRect(3, 5, 10, 8);
      ctx.fillRect(4, 3, 8, 2);
      ctx.fillRect(4, 12, 8, 2);
      ctx.fillStyle = '#3b2b4c';
      ctx.fillRect(4, 4, 8, 3);
      ctx.fillRect(3, 6, 9, 3);
      ctx.fillStyle = '#5b4477';
      ctx.fillRect(5, 5, 3, 2);
      ctx.fillRect(9, 8, 2, 2);
      ctx.fillStyle = '#7c5cb0';
      ctx.fillRect(5, 11, 2, 1);
      ctx.fillStyle = '#100a16';
      ctx.fillRect(7, 4, 1, 3);
      ctx.fillRect(8, 7, 1, 3);
      ctx.fillRect(10, 10, 1, 2);
      ctx.fillStyle = '#a78bfa';
      px(ctx, 5, 6, '#a78bfa');
      px(ctx, 11, 6, '#a78bfa');
      return true;
    }
    if (itemId === 'demonite_ore') {
      ctx.fillStyle = '#2c2135';
      ctx.fillRect(2, 4, 12, 9);
      ctx.fillStyle = '#43304f';
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(4, 7, 3, 3);
      ctx.fillRect(9, 5, 3, 3);
      ctx.fillRect(8, 10, 3, 2);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(5, 6, 2, 2);
      ctx.fillRect(10, 5, 2, 1);
      ctx.fillStyle = '#e9d5ff';
      px(ctx, 5, 6, '#e9d5ff');
      px(ctx, 10, 5, '#e9d5ff');
      px(ctx, 9, 11, '#e9d5ff');
      ctx.fillStyle = 'rgba(192, 132, 252, 0.35)';
      ctx.fillRect(1, 3, 14, 11);
      return true;
    }
    if (itemId === 'demonite_pickaxe') {
      ctx.fillStyle = '#3f2a18';
      for (let i = 0; i < 10; i += 1) {
        ctx.fillRect(4 + i, 13 - i, 2, 2);
      }
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(1, 2, 7, 2);
      ctx.fillRect(1, 4, 2, 4);
      ctx.fillRect(7, 1, 3, 5);
      ctx.fillRect(9, 2, 2, 3);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(2, 3, 4, 1);
      ctx.fillRect(8, 2, 2, 1);
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(2, 2, 2, 1);
      ctx.fillRect(9, 1, 1, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(3, 12, 3, 2);
      return true;
    }
    if (itemId === 'demonite_sword') {
      // Classic 45-degree diagonal Terraria broadsword silhouette
      // Pommel & leather grip (bottom-left)
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(1, 13, 2, 2);
      ctx.fillStyle = '#5b21b6';
      ctx.fillRect(2, 12, 2, 2);
      ctx.fillRect(3, 11, 2, 2);
      // Wide golden crossguard with crimson gem
      ctx.fillStyle = '#d97706';
      ctx.fillRect(2, 8, 2, 2);
      ctx.fillRect(3, 9, 4, 2);
      ctx.fillRect(5, 11, 2, 2);
      ctx.fillRect(6, 12, 2, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(3, 9, 2, 1);
      ctx.fillRect(6, 12, 1, 1);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(4, 10, 2, 2);
      // Wide diagonal violet-black blade (bottom-left to top-right)
      for (let i = 0; i < 8; i += 1) {
        const bx = 5 + i;
        const by = 8 - i;
        ctx.fillStyle = '#2e1065';
        ctx.fillRect(bx, by, 3, 3);
        ctx.fillStyle = '#7c3aed';
        ctx.fillRect(bx + 1, by, 2, 2);
        ctx.fillStyle = '#c4b5fd';
        px(ctx, bx + 1, by, '#c4b5fd');
        if (i >= 2) {
          px(ctx, bx + 2, by, '#f5f3ff');
        }
      }
      // Sharp glowing tip at top-right
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(13, 1, 2, 2);
      ctx.fillStyle = '#ffffff';
      px(ctx, 14, 1, '#ffffff');
      return true;
    }
    if (itemId === 'demonite_bow') {
      // Curved demonite warbow + taut glowing bowstring
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(5, 1, 3, 2);
      ctx.fillRect(7, 2, 3, 2);
      ctx.fillRect(9, 4, 2, 8);
      ctx.fillRect(7, 12, 3, 2);
      ctx.fillRect(5, 13, 3, 2);
      ctx.fillStyle = '#8b5cf6';
      ctx.fillRect(6, 2, 2, 1);
      ctx.fillRect(8, 3, 2, 2);
      ctx.fillRect(10, 5, 1, 6);
      ctx.fillRect(8, 11, 2, 2);
      ctx.fillRect(6, 13, 2, 1);
      ctx.fillStyle = '#e9d5ff';
      px(ctx, 8, 3, '#e9d5ff');
      px(ctx, 10, 6, '#e9d5ff');
      px(ctx, 10, 9, '#e9d5ff');
      px(ctx, 8, 12, '#e9d5ff');
      // Golden grip
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(9, 7, 2, 2);
      // Taut silver-violet string
      ctx.fillStyle = '#ddd6fe';
      ctx.fillRect(5, 3, 1, 10);
      return true;
    }
    if (itemId === 'demonite_armor') {
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(4, 3, 3, 2);
      ctx.fillRect(9, 3, 3, 2);
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillRect(4, 12, 3, 2);
      ctx.fillRect(9, 12, 3, 2);
      ctx.fillStyle = '#8b5cf6';
      ctx.fillRect(4, 5, 3, 5);
      ctx.fillRect(9, 5, 3, 5);
      ctx.fillRect(6, 4, 4, 2);
      ctx.fillStyle = '#c4b5fd';
      ctx.fillRect(7, 5, 2, 7);
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(7, 7, 2, 2);
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(5, 8, 1, 3);
      ctx.fillRect(10, 8, 1, 3);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.3)';
      ctx.fillRect(2, 2, 12, 13);
      return true;
    }
    if (itemId === 'spark_wand') {
      ctx.fillStyle = '#6b3f1d';
      for (let i = 0; i < 9; i += 1) {
        ctx.fillRect(3 + i, 13 - i, 2, 2);
      }
      ctx.fillStyle = '#a8713e';
      for (let i = 0; i < 6; i += 1) {
        ctx.fillRect(4 + i, 12 - i, 1, 1);
      }
      ctx.fillStyle = '#f97316';
      ctx.fillRect(10, 2, 4, 4);
      ctx.fillRect(9, 3, 6, 2);
      ctx.fillRect(11, 1, 2, 6);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(11, 2, 2, 3);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(11, 3, 1, 1);
      ctx.fillStyle = '#fff7c2';
      px(ctx, 11, 2, '#fff7c2');
      return true;
    }
    if (itemId === 'star_staff') {
      ctx.fillStyle = '#3b2b4c';
      for (let i = 0; i < 8; i += 1) {
        ctx.fillRect(3 + i, 13 - i, 2, 2);
      }
      ctx.fillStyle = '#7c5cb0';
      for (let i = 0; i < 5; i += 1) {
        ctx.fillRect(4 + i, 12 - i, 1, 1);
      }
      ctx.fillStyle = '#fde047';
      ctx.fillRect(10, 2, 2, 6);
      ctx.fillRect(8, 4, 6, 2);
      ctx.fillRect(9, 3, 4, 4);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(9, 3, 2, 2);
      ctx.fillStyle = '#ffffff';
      px(ctx, 10, 3, '#ffffff');
      ctx.fillStyle = '#a855f7';
      px(ctx, 7, 7, '#a855f7');
      px(ctx, 14, 5, '#a855f7');
      return true;
    }
    if (itemId === 'cloud_bottle') {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(5, 4, 6, 2);
      ctx.fillRect(4, 6, 8, 8);
      ctx.fillRect(5, 14, 6, 1);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(5, 6, 6, 7);
      ctx.fillRect(6, 5, 4, 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(5, 7, 2, 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(7, 8, 3, 3);
      ctx.fillRect(6, 9, 5, 2);
      ctx.fillRect(9, 7, 2, 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(7, 9, 2, 1);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(4, 12, 8, 2);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(6, 2, 4, 2);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 1, 4, 1);
      ctx.fillStyle = '#ffffff';
      px(ctx, 5, 7, '#ffffff');
      return true;
    }
    if (itemId === 'hermes_boots') {
      ctx.fillStyle = '#166534';
      ctx.fillRect(4, 4, 4, 8);
      ctx.fillRect(3, 10, 9, 3);
      ctx.fillRect(2, 13, 12, 1);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(4, 4, 3, 6);
      ctx.fillRect(3, 10, 7, 2);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(4, 5, 1, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(2, 12, 12, 1);
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(9, 2, 4, 1);
      ctx.fillRect(11, 3, 3, 1);
      ctx.fillRect(12, 4, 2, 1);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(2, 9, 2, 1);
      ctx.fillRect(1, 10, 2, 1);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(3, 10, 1, 3);
      return true;
    }
    if (itemId === 'regen_band') {
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(4, 3, 8, 2);
      ctx.fillRect(3, 4, 2, 8);
      ctx.fillRect(11, 4, 2, 8);
      ctx.fillRect(4, 12, 8, 2);
      ctx.fillRect(6, 10, 4, 3);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(5, 4, 6, 1);
      ctx.fillRect(4, 5, 2, 5);
      ctx.fillRect(10, 5, 2, 5);
      ctx.fillRect(5, 11, 6, 1);
      ctx.fillStyle = '#fecdd3';
      ctx.fillRect(6, 5, 4, 1);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(7, 7, 2, 1);
      ctx.fillStyle = '#fff1f2';
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillRect(7, 7, 2, 1);
      ctx.fillStyle = '#be123c';
      px(ctx, 8, 10, '#be123c');
      return true;
    }
    if (itemId === 'magic_mirror') {
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(4, 2, 8, 2);
      ctx.fillRect(3, 4, 2, 8);
      ctx.fillRect(11, 4, 2, 8);
      ctx.fillRect(4, 12, 8, 2);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(5, 3, 6, 1);
      ctx.fillRect(4, 4, 1, 7);
      ctx.fillRect(11, 4, 1, 7);
      ctx.fillRect(5, 11, 6, 1);
      ctx.fillStyle = '#bfdbfe';
      ctx.fillRect(5, 5, 6, 6);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 5, 3, 4);
      ctx.fillRect(5, 6, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 6, 1, 1);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(9, 9, 2, 1);
      ctx.fillStyle = '#c4b5fd';
      ctx.fillRect(5, 4, 1, 1);
      ctx.fillRect(10, 11, 1, 1);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(7, 14, 2, 2);
      return true;
    }
    if (itemId === 'life_crystal') {
      ctx.fillStyle = '#831843';
      ctx.fillRect(4, 4, 3, 2);
      ctx.fillRect(9, 4, 3, 2);
      ctx.fillRect(3, 5, 10, 4);
      ctx.fillRect(4, 9, 8, 2);
      ctx.fillRect(6, 11, 4, 2);
      ctx.fillRect(7, 13, 2, 1);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(4, 4, 3, 2);
      ctx.fillRect(9, 4, 3, 2);
      ctx.fillRect(4, 6, 8, 3);
      ctx.fillRect(5, 9, 6, 1);
      ctx.fillRect(7, 11, 2, 1);
      ctx.fillStyle = '#f9a8d4';
      ctx.fillRect(5, 5, 2, 2);
      ctx.fillRect(8, 6, 3, 2);
      ctx.fillRect(6, 9, 3, 1);
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(5, 5, 1, 1);
      ctx.fillRect(9, 7, 1, 1);
      ctx.fillStyle = '#ffffff';
      px(ctx, 6, 4, '#ffffff');
      px(ctx, 11, 10, '#ffffff');
      ctx.fillStyle = '#f472b6';
      px(ctx, 2, 7, '#f472b6');
      px(ctx, 13, 8, '#f472b6');
      return true;
    }
    if (itemId === 'worm_bait') {
      ctx.fillStyle = '#581c87';
      ctx.fillRect(6, 4, 4, 2);
      ctx.fillRect(4, 5, 3, 3);
      ctx.fillRect(9, 6, 3, 2);
      ctx.fillRect(5, 8, 7, 3);
      ctx.fillRect(4, 10, 3, 2);
      ctx.fillRect(9, 10, 3, 2);
      ctx.fillRect(6, 12, 5, 2);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(7, 5, 3, 1);
      ctx.fillRect(5, 6, 2, 1);
      ctx.fillRect(10, 7, 1, 1);
      ctx.fillRect(6, 9, 5, 1);
      ctx.fillRect(8, 12, 2, 1);
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(6, 8, 1, 1);
      ctx.fillRect(10, 9, 1, 1);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(7, 12, 1, 2);
      ctx.fillRect(10, 11, 1, 2);
      ctx.fillStyle = '#d1d5db';
      ctx.fillRect(11, 2, 1, 4);
      ctx.fillRect(12, 2, 1, 2);
      ctx.fillRect(12, 5, 1, 2);
      ctx.fillStyle = '#f8fafc';
      px(ctx, 11, 2, '#f8fafc');
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(3, 13, 2, 1);
      ctx.fillRect(2, 14, 2, 1);
      return true;
    }
    if (itemId === 'wood_wall') {
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(1, 2, 14, 12);
      for (let band = 0; band < 3; band += 1) {
        const y = 3 + band * 4;
        ctx.fillStyle = band % 2 === 0 ? '#6e4726' : '#5c3a1f';
        ctx.fillRect(2, y, 12, 3);
        ctx.fillStyle = '#915f34';
        ctx.fillRect(2, y, 12, 1);
        ctx.fillStyle = '#4a2f1b';
        ctx.fillRect(2, y + 3, 12, 1);
      }
      ctx.fillStyle = '#d6a84a';
      px(ctx, 4, 4, '#d6a84a');
      px(ctx, 11, 8, '#d6a84a');
      px(ctx, 6, 12, '#d6a84a');
      ctx.fillStyle = '#2d1b0e';
      ctx.fillRect(1, 13, 14, 1);
      return true;
    }
    if (itemId === 'door') {
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(3, 1, 10, 14);
      ctx.fillStyle = '#8c5528';
      ctx.fillRect(4, 2, 8, 12);
      ctx.fillStyle = '#a86a33';
      ctx.fillRect(4, 2, 8, 1);
      ctx.fillRect(4, 2, 1, 12);
      ctx.fillStyle = '#6b3f1d';
      ctx.fillRect(5, 4, 6, 4);
      ctx.fillRect(5, 9, 6, 3);
      ctx.fillStyle = '#2f2a26';
      ctx.fillRect(3, 5, 2, 2);
      ctx.fillRect(3, 10, 2, 2);
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(10, 8, 2, 2);
      ctx.fillStyle = '#fde68a';
      px(ctx, 10, 8, '#fde68a');
      ctx.fillStyle = '#5f3a1d';
      ctx.fillRect(3, 14, 10, 1);
      return true;
    }
    if (itemId === 'bomb') {
      // Rounded black iron bomb with a lit fuse.
      ctx.fillStyle = '#111827';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillRect(5, 3, 6, 10);
      ctx.fillStyle = '#374151';
      ctx.fillRect(4, 5, 6, 2);
      ctx.fillRect(4, 5, 2, 6);
      ctx.fillStyle = '#6b7280';
      ctx.fillRect(5, 5, 3, 1);
      ctx.fillRect(5, 6, 1, 2);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(7, 10, 3, 1);
      // Fuse cap and curling cord.
      ctx.fillStyle = '#78716c';
      ctx.fillRect(7, 2, 3, 2);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(9, 1, 1, 3);
      ctx.fillStyle = '#4b3621';
      px(ctx, 10, 1, '#4b3621');
      px(ctx, 11, 2, '#4b3621');
      // Spark.
      ctx.fillStyle = '#f97316';
      ctx.fillRect(11, 0, 2, 2);
      ctx.fillStyle = '#fde047';
      px(ctx, 12, 0, '#fde047');
      ctx.fillStyle = '#fff7c2';
      px(ctx, 11, 1, '#fff7c2');
      return true;
    }
    if (itemId === 'obsidian_skull') {
      // Purple-black obsidian charm hanging from a small chain.
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(7, 1, 2, 1);
      ctx.fillRect(6, 2, 1, 1);
      ctx.fillRect(9, 2, 1, 1);
      ctx.fillStyle = '#312e81';
      ctx.fillRect(4, 3, 8, 2);
      ctx.fillRect(3, 5, 10, 5);
      ctx.fillRect(4, 10, 3, 3);
      ctx.fillRect(9, 10, 3, 3);
      ctx.fillStyle = '#4338ca';
      ctx.fillRect(4, 4, 3, 2);
      ctx.fillRect(9, 4, 3, 2);
      ctx.fillRect(4, 6, 2, 3);
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(5, 6, 2, 2);
      ctx.fillRect(9, 6, 2, 2);
      ctx.fillRect(7, 8, 2, 2);
      ctx.fillStyle = '#a5b4fc';
      px(ctx, 4, 4, '#a5b4fc');
      px(ctx, 11, 4, '#a5b4fc');
      ctx.fillStyle = '#6366f1';
      ctx.fillRect(7, 5, 1, 2);
      ctx.fillStyle = '#e0e7ff';
      px(ctx, 5, 5, '#e0e7ff');
      ctx.fillStyle = '#111827';
      ctx.fillRect(5, 13, 6, 1);
      return true;
    }
    if (itemId === 'voodoo_doll') {
      // Burlap guide doll pierced with a red pin.
      ctx.fillStyle = '#92400e';
      ctx.fillRect(6, 1, 4, 4);
      ctx.fillRect(4, 5, 8, 5);
      ctx.fillRect(3, 6, 2, 2);
      ctx.fillRect(11, 6, 2, 2);
      ctx.fillRect(5, 10, 2, 4);
      ctx.fillRect(9, 10, 2, 4);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 2, 3, 2);
      ctx.fillRect(5, 5, 6, 1);
      ctx.fillStyle = '#f5e6cc';
      px(ctx, 7, 3, '#f5e6cc');
      px(ctx, 9, 3, '#f5e6cc');
      ctx.fillStyle = '#7c2d12';
      px(ctx, 7, 2, '#7c2d12');
      px(ctx, 9, 2, '#7c2d12');
      // Stitches and heart.
      ctx.fillStyle = '#4b2e14';
      ctx.fillRect(6, 6, 4, 1);
      ctx.fillRect(7, 8, 1, 2);
      ctx.fillRect(5, 12, 2, 1);
      ctx.fillRect(9, 12, 2, 1);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(7, 6, 2, 2);
      ctx.fillStyle = '#fca5a5';
      px(ctx, 7, 6, '#fca5a5');
      // Pin.
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(12, 1, 1, 5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(12, 6, 2, 2);
      return true;
    }
    if (itemId === 'hellstone') {
      ctx.fillStyle = '#4a140e';
      ctx.fillRect(2, 4, 12, 9);
      ctx.fillRect(4, 2, 8, 2);
      ctx.fillRect(4, 13, 8, 1);
      ctx.fillStyle = '#7c2d1b';
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(4, 6, 2, 1);
      ctx.fillRect(8, 4, 2, 1);
      ctx.fillRect(10, 8, 2, 1);
      ctx.fillRect(6, 9, 2, 2);
      ctx.fillRect(5, 12, 2, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(4, 6, 1, 1);
      ctx.fillRect(8, 4, 1, 1);
      ctx.fillRect(10, 8, 1, 1);
      ctx.fillRect(6, 9, 1, 1);
      ctx.fillStyle = '#fef3c7';
      px(ctx, 5, 7, '#fef3c7');
      px(ctx, 9, 9, '#fef3c7');
      ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
      ctx.fillRect(1, 2, 14, 12);
      return true;
    }
    if (itemId === 'obsidian_brick') {
      ctx.fillStyle = '#0b0b18';
      ctx.fillRect(1, 3, 14, 11);
      const rows: Array<[number, number]> = [
        [3, 0],
        [7, 3],
        [11, 0],
      ];
      for (const [y, offset] of rows) {
        for (let bx = 1 - offset; bx < 15; bx += 7) {
          ctx.fillStyle = '#221f42';
          ctx.fillRect(Math.max(1, bx), y, Math.min(6, 15 - Math.max(1, bx)), 3);
          ctx.fillStyle = '#312e81';
          ctx.fillRect(Math.max(1, bx), y, Math.min(5, 15 - Math.max(1, bx)), 1);
          ctx.fillStyle = '#4f46e5';
          px(ctx, Math.max(1, bx + 1), y, '#4f46e5');
        }
      }
      ctx.fillStyle = '#070711';
      ctx.fillRect(1, 6, 14, 1);
      ctx.fillRect(1, 10, 14, 1);
      ctx.fillRect(1, 14, 14, 1);
      return true;
    }
    if (itemId === 'molten_sword') {
      // Broad 45-degree Hellstone greatsword wreathed in flame.
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(1, 13, 2, 2);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(2, 12, 2, 2);
      ctx.fillRect(3, 11, 2, 2);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(2, 8, 2, 2);
      ctx.fillRect(3, 9, 4, 2);
      ctx.fillRect(5, 11, 2, 2);
      ctx.fillRect(6, 12, 2, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(3, 9, 2, 1);
      ctx.fillRect(6, 12, 1, 1);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(4, 10, 2, 2);
      // Wide diagonal blade.
      for (let i = 0; i < 8; i += 1) {
        const bx = 5 + i;
        const by = 8 - i;
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(bx, by, 3, 3);
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(bx + 1, by, 2, 2);
        ctx.fillStyle = '#fbbf24';
        px(ctx, bx + 1, by, '#fbbf24');
        if (i >= 2) {
          px(ctx, bx + 2, by, '#fef3c7');
        }
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.65)';
          px(ctx, bx, by + 2, 'rgba(249, 115, 22, 0.65)');
        }
      }
      // Tongues of flame licking off the edge.
      ctx.fillStyle = '#f97316';
      px(ctx, 4, 6, '#f97316');
      px(ctx, 7, 3, '#f97316');
      px(ctx, 11, 1, '#f97316');
      px(ctx, 13, 0, '#fbbf24');
      ctx.fillStyle = '#fde047';
      px(ctx, 4, 5, '#fde047');
      px(ctx, 7, 2, '#fde047');
      ctx.fillStyle = '#ef4444';
      px(ctx, 6, 5, '#ef4444');
      px(ctx, 9, 2, '#ef4444');
      // Glowing tip.
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(13, 0, 2, 2);
      ctx.fillStyle = '#ffffff';
      px(ctx, 14, 0, '#ffffff');
      return true;
    }
    if (itemId === 'molten_bow') {
      // Curved fiery warbow with a molten glowing string.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(5, 1, 3, 2);
      ctx.fillRect(7, 2, 3, 2);
      ctx.fillRect(9, 4, 2, 8);
      ctx.fillRect(7, 12, 3, 2);
      ctx.fillRect(5, 13, 3, 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(6, 2, 2, 1);
      ctx.fillRect(8, 3, 2, 2);
      ctx.fillRect(10, 5, 1, 6);
      ctx.fillRect(8, 11, 2, 2);
      ctx.fillRect(6, 13, 2, 1);
      ctx.fillStyle = '#f97316';
      px(ctx, 8, 3, '#f97316');
      px(ctx, 10, 6, '#f97316');
      px(ctx, 10, 9, '#f97316');
      px(ctx, 8, 12, '#f97316');
      // Golden grip and searing bowstring.
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(9, 7, 2, 2);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(5, 3, 1, 10);
      ctx.fillStyle = '#f97316';
      px(ctx, 5, 2, '#f97316');
      px(ctx, 5, 13, '#f97316');
      // Flame bursts at both tips.
      px(ctx, 4, 1, '#fbbf24');
      px(ctx, 6, 0, '#fde047');
      px(ctx, 4, 14, '#fbbf24');
      px(ctx, 3, 13, '#fde047');
      ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
      ctx.fillRect(3, 0, 10, 16);
      return true;
    }
    if (itemId === 'molten_armor') {
      // Molten hellstone plate with glowing lava seams.
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(4, 3, 3, 2);
      ctx.fillRect(9, 3, 3, 2);
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillRect(4, 12, 3, 2);
      ctx.fillRect(9, 12, 3, 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(4, 5, 3, 5);
      ctx.fillRect(9, 5, 3, 5);
      ctx.fillRect(6, 4, 4, 2);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(7, 5, 2, 7);
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillRect(4, 11, 8, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(7, 7, 2, 2);
      ctx.fillRect(5, 10, 2, 1);
      ctx.fillRect(9, 10, 2, 1);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(8, 7, 1, 1);
      ctx.fillStyle = '#2b0a07';
      ctx.fillRect(5, 8, 1, 2);
      ctx.fillRect(10, 8, 1, 2);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
      ctx.fillRect(2, 2, 12, 13);
      return true;
    }
    return false;
  }

  /**
   * 32x32 fishing rewards: a lacquered wooden rod, a sleek blue bass, a radiant
   * golden carp and a banded wooden crate.
   */
  private paintFishingItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'fishing_rod' &&
      itemId !== 'bass' &&
      itemId !== 'golden_carp' &&
      itemId !== 'wooden_crate'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);
    ctx.imageSmoothingEnabled = false;

    if (itemId === 'fishing_rod') {
      // Bamboo shaft running from the grip (bottom-left) to the flexible tip.
      for (let i = 0; i < 24; i += 1) {
        const x = 5 + i;
        const y = 27 - Math.round(i * 0.92);
        ctx.fillStyle = i % 4 === 0 ? '#fcd34d' : '#b45309';
        ctx.fillRect(x, y, 2, 2);
        ctx.fillStyle = 'rgba(253, 230, 138, 0.65)';
        ctx.fillRect(x, y, 1, 1);
      }
      // Dark leather grip and golden reel seat.
      ctx.fillStyle = '#4b2a12';
      ctx.fillRect(3, 25, 6, 4);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(4, 25, 4, 3);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(9, 23, 3, 2);
      // Spinning reel and crank.
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(12, 26, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(12, 26, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.fillRect(13, 27, 3, 1);
      ctx.fillRect(15, 26, 1, 2);
      // Thin white line trailing off the tip.
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(29, 4);
      ctx.quadraticCurveTo(31, 12, 25, 19);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(25, 19, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(24, 19, 2, 1);
      return canvas;
    }

    if (itemId === 'bass') {
      // Body silhouette and blue back.
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.ellipse(15, 16, 11, 6.5, -0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(15, 15, 10, 5.2, -0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.ellipse(15, 18, 8.5, 3.4, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // Forked tail.
      ctx.fillStyle = '#0369a1';
      ctx.beginPath();
      ctx.moveTo(26, 15);
      ctx.lineTo(31, 9);
      ctx.lineTo(30, 16);
      ctx.lineTo(31, 23);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(26, 15);
      ctx.lineTo(30, 12);
      ctx.lineTo(29, 16);
      ctx.closePath();
      ctx.fill();
      // Dorsal and belly fins.
      ctx.fillStyle = '#075985';
      ctx.beginPath();
      ctx.moveTo(10, 10);
      ctx.lineTo(16, 6);
      ctx.lineTo(20, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.moveTo(13, 21);
      ctx.lineTo(17, 24);
      ctx.lineTo(19, 20);
      ctx.closePath();
      ctx.fill();
      // Gill, eye and lateral shine.
      ctx.strokeStyle = '#075985';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(8, 16, 3.2, -1.1, 1.1);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(21, 14, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(21, 13, 1, 1);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.moveTo(9, 14);
      ctx.quadraticCurveTo(15, 12, 22, 13);
      ctx.stroke();
      return canvas;
    }

    if (itemId === 'golden_carp') {
      const body = ctx.createLinearGradient(0, 8, 0, 26);
      body.addColorStop(0, '#fef08a');
      body.addColorStop(0.45, '#facc15');
      body.addColorStop(1, '#b45309');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(14, 16, 11, 7, -0.08, 0, Math.PI * 2);
      ctx.fill();
      // Flowing tail and fins.
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(25, 15);
      ctx.quadraticCurveTo(32, 8, 29, 17);
      ctx.quadraticCurveTo(32, 25, 24, 19);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(11, 9);
      ctx.quadraticCurveTo(15, 3, 18, 9);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(12, 22);
      ctx.quadraticCurveTo(15, 28, 19, 22);
      ctx.closePath();
      ctx.fill();
      // Scales.
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.65)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 4; col += 1) {
          ctx.beginPath();
          ctx.arc(9 + col * 3 + (row % 2), 13 + row * 3, 1.5, -0.4, Math.PI - 0.4);
          ctx.stroke();
        }
      }
      // Eye and bright highlight.
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(6, 15, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 14, 1, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.ellipse(12, 11, 4, 1.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    // Wooden crate: plank body, iron corner brackets and a warm gold latch.
    ctx.fillStyle = '#4b2a12';
    ctx.fillRect(4, 6, 24, 22);
    const planks = ['#a16207', '#b7791f', '#8a5209', '#a16207'];
    for (let row = 0; row < 4; row += 1) {
      ctx.fillStyle = planks[row];
      ctx.fillRect(5, 7 + row * 5, 22, 4);
      ctx.fillStyle = 'rgba(253, 230, 138, 0.32)';
      ctx.fillRect(5, 7 + row * 5, 22, 1);
      ctx.fillStyle = 'rgba(69, 26, 3, 0.5)';
      ctx.fillRect(5, 10 + row * 5, 22, 1);
    }
    // Diagonal reinforcing brace.
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, 25);
    ctx.lineTo(26, 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(6, 24);
    ctx.lineTo(25, 8);
    ctx.stroke();
    // Iron corner brackets.
    ctx.fillStyle = '#78716c';
    ctx.fillRect(3, 5, 6, 3);
    ctx.fillRect(23, 5, 6, 3);
    ctx.fillRect(3, 27, 6, 3);
    ctx.fillRect(23, 27, 6, 3);
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(4, 5, 4, 1);
    ctx.fillRect(24, 5, 4, 1);
    // Golden latch and nails.
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(14, 14, 4, 6);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(15, 15, 2, 3);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(15, 18, 2, 2);
    for (const [nx, ny] of [
      [6, 7],
      [25, 7],
      [6, 26],
      [25, 26],
    ]) {
      ctx.fillStyle = '#e7e5e4';
      ctx.fillRect(nx, ny, 1, 1);
    }
    return canvas;
  }

  /**
   * v2.13.0 16x16 pixel icons for the four classic boss drops (Queen Slime,
   * Golem, Duke Fishron and Empress of Light) plus their signature weapons.
   * Drawn directly into the supplied 16x16 context so the atlas can cache one
   * canvas per item id.
   */
  private paintV2130ExtraBossItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'gelatin_crystal': {
        // Pink-violet octahedral gelatin crystal with a soft inner glow.
        const glow = ctx.createRadialGradient(8, 8, 1, 8, 8, 7.5);
        glow.addColorStop(0, 'rgba(253, 244, 255, 0.75)');
        glow.addColorStop(0.4, 'rgba(244, 114, 182, 0.4)');
        glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Dark purple silhouette of the crystal.
        ctx.fillStyle = '#581c87';
        ctx.beginPath();
        ctx.moveTo(8, 1);
        ctx.lineTo(13, 6);
        ctx.lineTo(11, 12);
        ctx.lineTo(8, 14);
        ctx.lineTo(4, 12);
        ctx.lineTo(2, 6);
        ctx.closePath();
        ctx.fill();

        // Saturated magenta body.
        ctx.fillStyle = '#d946ef';
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.lineTo(11, 6);
        ctx.lineTo(10, 11);
        ctx.lineTo(8, 12);
        ctx.lineTo(6, 11);
        ctx.lineTo(5, 6);
        ctx.closePath();
        ctx.fill();

        // Bright left facet and shadowed right facet.
        ctx.fillStyle = '#f0abfc';
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.lineTo(5, 6);
        ctx.lineTo(6, 11);
        ctx.lineTo(8, 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#a21caf';
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.lineTo(11, 6);
        ctx.lineTo(10, 11);
        ctx.lineTo(8, 12);
        ctx.closePath();
        ctx.fill();

        // Crisp top facet and central incandescent core.
        ctx.fillStyle = '#fdf4ff';
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.lineTo(9, 5);
        ctx.lineTo(8, 6);
        ctx.lineTo(7, 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(7, 8, 2, 2);
        ctx.fillStyle = '#ffffff';
        px(ctx, 7, 8, '#ffffff');
        // Trapped air bubbles and outer sparkles.
        ctx.fillStyle = '#f9a8d4';
        px(ctx, 9, 9, '#f9a8d4');
        px(ctx, 6, 10, '#f9a8d4');
        drawPixelSparkle(ctx, 4, 3, '#fdf4ff', '#f472b6');
        drawPixelSparkle(ctx, 12, 4, '#fdf4ff', '#c084fc');
        return;
      }
      case 'lihzahrd_power_cell': {
        // Golden-orange Solar Temple energy cell with a blazing sun sigil.
        const glow = ctx.createRadialGradient(8, 8, 1, 8, 8, 7);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.7)');
        glow.addColorStop(0.45, 'rgba(251, 146, 60, 0.34)');
        glow.addColorStop(1, 'rgba(194, 65, 12, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Dark bronze casing.
        ctx.fillStyle = '#451a03';
        ctx.fillRect(4, 1, 8, 14);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(5, 2, 6, 12);
        // Top and bottom gold terminals.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(3, 2, 10, 2);
        ctx.fillRect(3, 12, 10, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(4, 2, 8, 1);
        ctx.fillRect(4, 12, 8, 1);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(5, 3, 5, 1);
        // Inner orange energy column.
        ctx.fillStyle = '#f97316';
        ctx.fillRect(6, 4, 4, 8);
        ctx.fillStyle = '#fdba74';
        ctx.fillRect(6, 5, 1, 6);
        // Sun emblem: core, corona and four cardinal rays.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(5, 6, 6, 6);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(6, 7, 4, 4);
        ctx.fillRect(7, 6, 2, 6);
        ctx.fillRect(5, 8, 6, 2);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(7, 7, 2, 2);
        ctx.fillStyle = '#fff7ed';
        px(ctx, 7, 7, '#fff7ed');
        // Alternating hot rays beyond the plate.
        ctx.fillStyle = '#fbbf24';
        px(ctx, 8, 4, '#fbbf24');
        px(ctx, 8, 11, '#fbbf24');
        px(ctx, 4, 8, '#fbbf24');
        px(ctx, 11, 8, '#fbbf24');
        ctx.fillStyle = '#f59e0b';
        px(ctx, 3, 5, '#f59e0b');
        px(ctx, 12, 5, '#f59e0b');
        px(ctx, 3, 10, '#f59e0b');
        px(ctx, 12, 10, '#f59e0b');
        // Crackling energy escaping the glass.
        ctx.fillStyle = '#fef3c7';
        px(ctx, 12, 3, '#fef3c7');
        px(ctx, 2, 12, '#fef3c7');
        return;
      }
      case 'truffle_worm': {
        // Electric cyan truffle worm with a glowing segmented body.
        const glow = ctx.createRadialGradient(8, 8, 1, 8, 8, 7.5);
        glow.addColorStop(0, 'rgba(165, 243, 252, 0.66)');
        glow.addColorStop(0.5, 'rgba(34, 211, 238, 0.32)');
        glow.addColorStop(1, 'rgba(8, 145, 178, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Curved segmented body: dark outline then cyan flesh per segment.
        const segments: readonly (readonly [number, number])[] = [
          [3, 11],
          [4, 9],
          [6, 8],
          [7, 6],
          [9, 5],
          [10, 3],
        ];
        ctx.fillStyle = '#082f49';
        for (const [sx, sy] of segments) {
          ctx.fillRect(sx, sy, 4, 4);
        }
        ctx.fillRect(3, 9, 3, 3);
        ctx.fillStyle = '#0891b2';
        for (const [sx, sy] of segments) {
          ctx.fillRect(sx + 1, sy + 1, 3, 3);
        }
        ctx.fillStyle = '#22d3ee';
        for (const [sx, sy] of segments) {
          ctx.fillRect(sx + 1, sy + 1, 2, 2);
        }
        ctx.fillStyle = '#a5f3fc';
        for (const [sx, sy] of segments) {
          ctx.fillRect(sx + 1, sy + 1, 1, 1);
        }
        // Head with a bright eye and sensory antennae.
        ctx.fillStyle = '#082f49';
        ctx.fillRect(10, 3, 4, 4);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(11, 4, 3, 3);
        ctx.fillStyle = '#f8fafc';
        px(ctx, 12, 4, '#f8fafc');
        ctx.fillStyle = '#0f172a';
        px(ctx, 12, 4, '#0f172a');
        ctx.strokeStyle = '#a5f3fc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(11, 4);
        ctx.lineTo(9, 1);
        ctx.moveTo(13, 4);
        ctx.lineTo(15, 1);
        ctx.stroke();
        ctx.fillStyle = '#ecfeff';
        px(ctx, 9, 1, '#ecfeff');
        px(ctx, 15, 1, '#ecfeff');
        // Dripping spore glow beneath the tail.
        ctx.fillStyle = '#38bdf8';
        px(ctx, 3, 13, '#38bdf8');
        px(ctx, 5, 14, '#38bdf8');
        ctx.fillStyle = '#a5f3fc';
        px(ctx, 2, 14, '#a5f3fc');
        return;
      }
      case 'prismatic_lacewing': {
        // Prismatic spirit butterfly with rainbow wing panes.
        const glow = ctx.createRadialGradient(8, 7, 1, 8, 7, 8);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        glow.addColorStop(0.45, 'rgba(192, 132, 252, 0.3)');
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Upper left wing: pink -> amber panes.
        ctx.fillStyle = '#831843';
        ctx.beginPath();
        ctx.moveTo(7, 7);
        ctx.lineTo(3, 2);
        ctx.lineTo(0, 4);
        ctx.lineTo(2, 8);
        ctx.lineTo(6, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.moveTo(7, 7);
        ctx.lineTo(3, 3);
        ctx.lineTo(1, 5);
        ctx.lineTo(4, 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(4, 8);
        ctx.lineTo(1, 5);
        ctx.lineTo(1, 7);
        ctx.lineTo(5, 9);
        ctx.closePath();
        ctx.fill();
        // Lower left wing: cyan -> violet.
        ctx.fillStyle = '#164e63';
        ctx.beginPath();
        ctx.moveTo(6, 9);
        ctx.lineTo(2, 10);
        ctx.lineTo(1, 14);
        ctx.lineTo(6, 12);
        ctx.lineTo(7, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(6, 9);
        ctx.lineTo(3, 10);
        ctx.lineTo(2, 13);
        ctx.lineTo(6, 11);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(2, 12, 3, 2);

        // Upper right wing: violet -> emerald panes.
        ctx.fillStyle = '#3b0764';
        ctx.beginPath();
        ctx.moveTo(8, 7);
        ctx.lineTo(12, 2);
        ctx.lineTo(15, 4);
        ctx.lineTo(13, 8);
        ctx.lineTo(9, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.moveTo(8, 7);
        ctx.lineTo(12, 3);
        ctx.lineTo(14, 5);
        ctx.lineTo(11, 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(11, 8);
        ctx.lineTo(14, 5);
        ctx.lineTo(14, 7);
        ctx.lineTo(10, 9);
        ctx.closePath();
        ctx.fill();
        // Lower right wing: rose -> gold.
        ctx.fillStyle = '#4c0519';
        ctx.beginPath();
        ctx.moveTo(9, 9);
        ctx.lineTo(13, 10);
        ctx.lineTo(14, 14);
        ctx.lineTo(9, 12);
        ctx.lineTo(8, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(9, 9);
        ctx.lineTo(12, 10);
        ctx.lineTo(13, 13);
        ctx.lineTo(9, 11);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(11, 12, 3, 2);

        // Pearly body and curled antennae.
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(7, 6, 2, 7);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(7, 6, 1, 6);
        ctx.fillStyle = '#fef9c3';
        px(ctx, 8, 5, '#fef9c3');
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(7, 6);
        ctx.lineTo(5, 1);
        ctx.moveTo(8, 6);
        ctx.lineTo(10, 1);
        ctx.stroke();
        drawPixelSparkle(ctx, 13, 1, '#ffffff', '#f472b6');
        drawPixelSparkle(ctx, 1, 2, '#ffffff', '#38bdf8');
        return;
      }
      case 'blade_staff': {
        // Silver-pink crystal staff with a levitating enchanted dagger.
        const glow = ctx.createRadialGradient(11, 3, 1, 11, 3, 6);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.7)');
        glow.addColorStop(0.5, 'rgba(244, 114, 182, 0.32)');
        glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Leaning silver shaft with a pink spiral wrap.
        for (let i = 0; i < 9; i += 1) {
          const sx = 2 + i;
          const sy = 14 - i;
          ctx.fillStyle = '#334155';
          ctx.fillRect(sx, sy, 2, 2);
          ctx.fillStyle = i % 2 === 0 ? '#cbd5e1' : '#f9a8d4';
          ctx.fillRect(sx, sy, 1, 2);
        }
        ctx.fillStyle = '#7e22ce';
        ctx.fillRect(2, 14, 2, 1);
        ctx.fillStyle = '#fbcfe8';
        px(ctx, 3, 13, '#fbcfe8');

        // Pronged silver head cradling a pink crystal.
        ctx.fillStyle = '#475569';
        ctx.fillRect(9, 2, 2, 5);
        ctx.fillRect(13, 2, 2, 5);
        ctx.fillRect(10, 1, 4, 1);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(9, 2, 1, 4);
        ctx.fillRect(14, 2, 1, 4);
        ctx.fillStyle = '#831843';
        ctx.beginPath();
        ctx.moveTo(12, 2);
        ctx.lineTo(14, 4);
        ctx.lineTo(12, 7);
        ctx.lineTo(10, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.moveTo(12, 2);
        ctx.lineTo(13, 4);
        ctx.lineTo(12, 6);
        ctx.lineTo(11, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fdf2f8';
        px(ctx, 12, 3, '#fdf2f8');
        px(ctx, 11, 4, '#fbcfe8');

        // Miniature floating throwing dagger (top-left).
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(1, 1);
        ctx.lineTo(5, 3);
        ctx.lineTo(3, 6);
        ctx.lineTo(2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(1, 1);
        ctx.lineTo(4, 3);
        ctx.lineTo(3, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(3, 5, 2, 1);
        ctx.fillStyle = '#a855f7';
        px(ctx, 5, 6, '#a855f7');
        drawPixelSparkle(ctx, 5, 1, '#ffffff', '#f9a8d4');
        drawPixelSparkle(ctx, 14, 8, '#ffffff', '#c084fc');
        return;
      }
      case 'gelatinous_pillion': {
        // Royal pink-violet gelatin saddle with ornate gold trim.
        const glow = ctx.createRadialGradient(8, 8, 2, 8, 8, 8);
        glow.addColorStop(0, 'rgba(251, 207, 232, 0.42)');
        glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Dark violet underside / shadow.
        ctx.fillStyle = '#3b0764';
        ctx.fillRect(2, 11, 12, 3);
        ctx.fillRect(2, 4, 12, 8);
        // Royal pink seat cushion.
        ctx.fillStyle = '#db2777';
        ctx.fillRect(3, 5, 10, 6);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(3, 5, 10, 4);
        ctx.fillRect(4, 4, 8, 1);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(4, 5, 7, 1);
        // High back cantle and front pommel.
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(10, 2, 4, 5);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(11, 2, 3, 4);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(11, 2, 2, 1);
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(2, 3, 3, 5);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(2, 3, 2, 4);
        // Gold border trim around the whole saddle.
        ctx.fillStyle = '#b45309';
        ctx.fillRect(2, 4, 1, 7);
        ctx.fillRect(13, 4, 1, 7);
        ctx.fillRect(2, 10, 12, 1);
        ctx.fillRect(3, 13, 10, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(2, 4, 1, 6);
        ctx.fillRect(13, 4, 1, 6);
        ctx.fillRect(3, 10, 10, 1);
        ctx.fillRect(3, 14, 10, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 4, 4, '#fde68a');
        px(ctx, 11, 4, '#fde68a');
        // Central royal gem and gold rivets.
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(7, 7, 3, 3);
        ctx.fillStyle = '#fdf4ff';
        ctx.fillRect(7, 7, 1, 1);
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(9, 8, 1, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 4, 12, '#fde68a');
        px(ctx, 8, 12, '#fde68a');
        px(ctx, 12, 12, '#fde68a');
        // Hanging gold tassels and a stirrup.
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(1, 11, 1, 3);
        ctx.fillRect(14, 11, 1, 3);
        ctx.fillStyle = '#f59e0b';
        px(ctx, 1, 14, '#f59e0b');
        px(ctx, 14, 14, '#f59e0b');
        ctx.fillStyle = '#92400e';
        ctx.fillRect(6, 14, 4, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 7, 15, '#fde68a');
        return;
      }
      case 'sun_stone': {
        // Blazing Solar pendant: golden chain, corona and molten core.
        const glow = ctx.createRadialGradient(8, 9, 1, 8, 9, 7);
        glow.addColorStop(0, 'rgba(254, 249, 195, 0.8)');
        glow.addColorStop(0.45, 'rgba(251, 146, 60, 0.36)');
        glow.addColorStop(1, 'rgba(194, 65, 12, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Neck cord.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(4, 0, 1, 2);
        ctx.fillRect(10, 0, 1, 2);
        ctx.fillRect(5, 2, 1, 1);
        ctx.fillRect(9, 2, 1, 1);
        ctx.fillRect(6, 3, 1, 1);
        ctx.fillRect(8, 3, 1, 1);
        ctx.fillStyle = '#fbbf24';
        px(ctx, 7, 3, '#fbbf24');
        px(ctx, 8, 3, '#fbbf24');
        // Dark bronze sun disc.
        ctx.fillStyle = '#7c2d12';
        ctx.beginPath();
        ctx.arc(8, 9, 5, 0, Math.PI * 2);
        ctx.fill();
        // Molten orange corona rays.
        ctx.fillStyle = '#f97316';
        ctx.fillRect(7, 2, 2, 2);
        ctx.fillRect(7, 14, 2, 2);
        ctx.fillRect(1, 8, 2, 2);
        ctx.fillRect(13, 8, 2, 2);
        ctx.fillRect(3, 4, 2, 2);
        ctx.fillRect(11, 4, 2, 2);
        ctx.fillRect(3, 12, 2, 2);
        ctx.fillRect(11, 12, 2, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(7, 3, 2, 1);
        ctx.fillRect(7, 14, 2, 1);
        ctx.fillRect(2, 8, 1, 2);
        ctx.fillRect(13, 8, 1, 2);
        // Golden disc and incandescent core.
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(8, 9, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(8, 9, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(7, 8, 2, 2);
        ctx.fillStyle = '#fef08a';
        px(ctx, 6, 10, '#fef08a');
        px(ctx, 9, 10, '#fef08a');
        // Hanging gold clasp.
        ctx.fillStyle = '#fbbf24';
        px(ctx, 8, 4, '#fbbf24');
        ctx.fillStyle = '#fff7ed';
        px(ctx, 7, 7, '#fff7ed');
        return;
      }
      case 'picksaw': {
        // Golem's brown-gold temple picksaw: serrated twin blades + sun sigil.
        const glow = ctx.createRadialGradient(8, 6, 1, 8, 6, 7);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
        glow.addColorStop(0.5, 'rgba(245, 158, 11, 0.26)');
        glow.addColorStop(1, 'rgba(120, 53, 15, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Diagonal temple-wood haft.
        for (let i = 0; i < 9; i += 1) {
          const sx = 2 + i;
          const sy = 14 - i;
          ctx.fillStyle = '#451a03';
          ctx.fillRect(sx, sy, 3, 3);
          ctx.fillStyle = i % 3 === 0 ? '#d97706' : '#92400e';
          ctx.fillRect(sx + 1, sy + 1, 2, 2);
          ctx.fillStyle = '#fde68a';
          px(ctx, sx + 1, sy + 1, '#fde68a');
        }
        // Broad arched head with ferocious down-facing saw teeth.
        ctx.fillStyle = '#451a03';
        ctx.beginPath();
        ctx.moveTo(1, 2);
        ctx.lineTo(7, 4);
        ctx.lineTo(9, 4);
        ctx.lineTo(15, 2);
        ctx.lineTo(14, 7);
        ctx.lineTo(11, 8);
        ctx.lineTo(11, 10);
        ctx.lineTo(9, 8);
        ctx.lineTo(7, 8);
        ctx.lineTo(7, 10);
        ctx.lineTo(5, 8);
        ctx.lineTo(2, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(2, 3);
        ctx.lineTo(7, 5);
        ctx.lineTo(9, 5);
        ctx.lineTo(14, 3);
        ctx.lineTo(13, 6);
        ctx.lineTo(3, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(2, 3, 12, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(2, 3, 11, 1);
        // Saw teeth along the underside.
        ctx.fillStyle = '#fde68a';
        px(ctx, 3, 6, '#fde68a');
        px(ctx, 5, 6, '#fde68a');
        px(ctx, 7, 7, '#fde68a');
        px(ctx, 9, 7, '#fde68a');
        px(ctx, 11, 6, '#fde68a');
        px(ctx, 13, 6, '#fde68a');
        // Blazing sun emblem at the center of the head.
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(6, 4, 5, 5);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(7, 5, 3, 3);
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(8, 5, 1, 1);
        ctx.fillStyle = '#f97316';
        px(ctx, 8, 3, '#f97316');
        px(ctx, 6, 8, '#f97316');
        px(ctx, 10, 8, '#f97316');
        // Gold binding at the base of the haft.
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(2, 13, 3, 2);
        ctx.fillStyle = '#fde68a';
        px(ctx, 2, 13, '#fde68a');
        return;
      }
      case 'razorblade_typhoon': {
        // Ancient azure spellbook wreathed in a razor water vortex.
        const glow = ctx.createRadialGradient(9, 5, 1, 9, 5, 7);
        glow.addColorStop(0, 'rgba(207, 250, 254, 0.66)');
        glow.addColorStop(0.5, 'rgba(34, 211, 238, 0.3)');
        glow.addColorStop(1, 'rgba(8, 145, 178, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Water vortex: layered arcs and spray above the book.
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(10, 5, 4.5, 0.4, Math.PI * 1.75);
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(10, 5, 3.2, 1.1, Math.PI * 1.9);
        ctx.stroke();
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(10, 5, 2, 1.8, Math.PI * 2.1);
        ctx.stroke();
        ctx.fillStyle = '#ecfeff';
        px(ctx, 13, 2, '#ecfeff');
        px(ctx, 15, 4, '#ecfeff');
        px(ctx, 7, 1, '#ecfeff');
        ctx.fillStyle = '#7dd3fc';
        px(ctx, 14, 6, '#7dd3fc');
        px(ctx, 6, 2, '#7dd3fc');

        // Tilted tome: dark cover, pale page block and gilded corners.
        ctx.fillStyle = '#082f49';
        ctx.beginPath();
        ctx.moveTo(2, 9);
        ctx.lineTo(10, 7);
        ctx.lineTo(14, 9);
        ctx.lineTo(10, 15);
        ctx.lineTo(2, 13);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#0e7490';
        ctx.beginPath();
        ctx.moveTo(3, 10);
        ctx.lineTo(10, 8);
        ctx.lineTo(13, 9);
        ctx.lineTo(10, 14);
        ctx.lineTo(3, 12);
        ctx.closePath();
        ctx.fill();
        // Ivory page block along the top edge.
        ctx.fillStyle = '#f0fdfa';
        ctx.beginPath();
        ctx.moveTo(3, 9);
        ctx.lineTo(10, 7);
        ctx.lineTo(13, 8.5);
        ctx.lineTo(10, 10);
        ctx.lineTo(3, 11);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        px(ctx, 5, 9, '#bae6fd');
        px(ctx, 8, 8, '#bae6fd');
        ctx.fillStyle = '#67e8f9';
        px(ctx, 11, 8, '#67e8f9');
        // Gilded spine and corner caps.
        ctx.fillStyle = '#d6a84a';
        ctx.fillRect(2, 9, 1, 4);
        ctx.fillRect(10, 8, 1, 1);
        ctx.fillRect(12, 10, 1, 2);
        ctx.fillStyle = '#fde68a';
        px(ctx, 3, 12, '#fde68a');
        px(ctx, 11, 13, '#fde68a');
        // Foaming wave sigil on the cover.
        ctx.strokeStyle = '#a5f3fc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(5, 12);
        ctx.lineTo(6, 10.5);
        ctx.lineTo(8, 11.5);
        ctx.lineTo(9, 10);
        ctx.stroke();
        ctx.fillStyle = '#ecfeff';
        px(ctx, 4, 10, '#ecfeff');
        return;
      }
      case 'fishron_wings': {
        // Duke Fishron's sea-green dragon-fin wings.
        const glow = ctx.createRadialGradient(8, 8, 1, 8, 8, 8);
        glow.addColorStop(0, 'rgba(153, 246, 228, 0.62)');
        glow.addColorStop(0.5, 'rgba(20, 184, 166, 0.3)');
        glow.addColorStop(1, 'rgba(6, 78, 59, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Left wing membrane / right wing membrane (dark green outline).
        ctx.fillStyle = '#064e3b';
        ctx.beginPath();
        ctx.moveTo(8, 8);
        ctx.quadraticCurveTo(3, 2, 0, 4);
        ctx.lineTo(2, 8);
        ctx.lineTo(0, 10);
        ctx.quadraticCurveTo(4, 12, 7, 10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(8, 8);
        ctx.quadraticCurveTo(13, 2, 16, 4);
        ctx.lineTo(14, 8);
        ctx.lineTo(16, 10);
        ctx.quadraticCurveTo(12, 12, 9, 10);
        ctx.closePath();
        ctx.fill();
        // Teal inner membranes.
        ctx.fillStyle = '#14b8a6';
        ctx.beginPath();
        ctx.moveTo(7, 8);
        ctx.quadraticCurveTo(3, 4, 1, 5);
        ctx.lineTo(3, 8);
        ctx.lineTo(1, 10);
        ctx.quadraticCurveTo(4, 11, 7, 9);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(9, 8);
        ctx.quadraticCurveTo(13, 4, 15, 5);
        ctx.lineTo(13, 8);
        ctx.lineTo(15, 10);
        ctx.quadraticCurveTo(12, 11, 9, 9);
        ctx.closePath();
        ctx.fill();
        // Emerald leading edge scales.
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(7, 8);
        ctx.quadraticCurveTo(3, 4, 1, 5);
        ctx.lineTo(2, 7);
        ctx.quadraticCurveTo(4, 7, 7, 8);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(9, 8);
        ctx.quadraticCurveTo(13, 4, 15, 5);
        ctx.lineTo(14, 7);
        ctx.quadraticCurveTo(12, 7, 9, 8);
        ctx.closePath();
        ctx.fill();
        // Pale fin rays and cyan highlights.
        ctx.strokeStyle = '#a7f3d0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(7, 8);
        ctx.lineTo(1, 6);
        ctx.moveTo(7, 8);
        ctx.lineTo(2, 10);
        ctx.moveTo(9, 8);
        ctx.lineTo(15, 6);
        ctx.moveTo(9, 8);
        ctx.lineTo(14, 10);
        ctx.stroke();
        ctx.fillStyle = '#67e8f9';
        px(ctx, 2, 5, '#67e8f9');
        px(ctx, 3, 8, '#67e8f9');
        px(ctx, 13, 5, '#67e8f9');
        px(ctx, 12, 8, '#67e8f9');
        // Central dorsal spine and fin.
        ctx.fillStyle = '#065f46';
        ctx.fillRect(7, 5, 2, 9);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(8, 6, 1, 7);
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.lineTo(6, 6);
        ctx.lineTo(10, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ecfeff';
        px(ctx, 8, 4, '#ecfeff');
        return;
      }
      case 'nightglow': {
        // Purple-gold star lantern with a prismatic rainbow core.
        const glow = ctx.createRadialGradient(8, 8, 1, 8, 8, 8);
        glow.addColorStop(0, 'rgba(245, 208, 254, 0.66)');
        glow.addColorStop(0.45, 'rgba(192, 132, 252, 0.34)');
        glow.addColorStop(1, 'rgba(88, 28, 135, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // Hanging chain and gold crown cap.
        ctx.fillStyle = '#78350f';
        ctx.fillRect(7, 0, 2, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(5, 2, 6, 1);
        ctx.fillRect(6, 1, 4, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 7, 1, '#fde68a');
        px(ctx, 9, 2, '#fde68a');
        // Lantern frame.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(3, 3, 10, 9);
        ctx.fillRect(4, 12, 8, 2);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(4, 4, 8, 7);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(3, 3, 1, 9);
        ctx.fillRect(12, 3, 1, 9);
        ctx.fillRect(4, 3, 8, 1);
        ctx.fillRect(4, 11, 8, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 3, 3, '#fde68a');
        px(ctx, 12, 3, '#fde68a');
        // Purple glass panes.
        ctx.fillStyle = '#581c87';
        ctx.fillRect(5, 5, 6, 6);
        ctx.fillStyle = '#7e22ce';
        ctx.fillRect(5, 5, 3, 6);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(5, 5, 2, 3);
        // Rainbow core orb: pink, gold, cyan, white.
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(7, 5, 3, 5);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(7, 6, 2, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(9, 6, 1, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, 6, 1, 1);
        ctx.fillStyle = '#c084fc';
        px(ctx, 9, 5, '#c084fc');
        px(ctx, 9, 9, '#c084fc');
        // Bottom gold finial and star glints.
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(6, 14, 4, 1);
        ctx.fillRect(7, 13, 2, 1);
        ctx.fillStyle = '#fde68a';
        px(ctx, 7, 15, '#fde68a');
        drawPixelSparkle(ctx, 2, 2, '#ffffff', '#c084fc');
        drawPixelSparkle(ctx, 14, 6, '#ffffff', '#f472b6');
        return;
      }
      case 'terraprisma': {
        // Empress of Light's Terraprisma: radiant white prism sword with
        // rainbow wing-guard and a shower of holy sparkles.
        const glow = ctx.createRadialGradient(8, 7, 1, 8, 7, 8);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        glow.addColorStop(0.45, 'rgba(254, 240, 138, 0.32)');
        glow.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 16, 16);

        // White blade angled from bottom-right guard to top-left tip.
        ctx.fillStyle = '#831843';
        ctx.beginPath();
        ctx.moveTo(2, 1);
        ctx.lineTo(11, 8);
        ctx.lineTo(9, 10);
        ctx.lineTo(1, 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(2, 2);
        ctx.lineTo(10, 8);
        ctx.lineTo(9, 9);
        ctx.lineTo(2, 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.moveTo(3, 2);
        ctx.lineTo(10, 8);
        ctx.lineTo(9, 8);
        ctx.lineTo(3, 3);
        ctx.closePath();
        ctx.fill();
        // Prismatic refraction along the blade spine.
        ctx.fillStyle = '#f472b6';
        px(ctx, 4, 3, '#f472b6');
        ctx.fillStyle = '#fde047';
        px(ctx, 5, 4, '#fde047');
        ctx.fillStyle = '#34d399';
        px(ctx, 6, 5, '#34d399');
        ctx.fillStyle = '#38bdf8';
        px(ctx, 7, 6, '#38bdf8');
        ctx.fillStyle = '#c084fc';
        px(ctx, 8, 7, '#c084fc');
        // Radiant white edge highlight.
        ctx.fillStyle = '#ffffff';
        px(ctx, 2, 2, '#ffffff');
        px(ctx, 3, 2, '#ffffff');
        px(ctx, 2, 3, '#ffffff');

        // Rainbow prismatic wing-guard at the hilt.
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(9, 8);
        ctx.lineTo(14, 5);
        ctx.lineTo(13, 9);
        ctx.lineTo(10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.moveTo(9, 9);
        ctx.lineTo(13, 7);
        ctx.lineTo(12, 10);
        ctx.lineTo(9, 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(8, 9);
        ctx.lineTo(5, 12);
        ctx.lineTo(4, 9);
        ctx.lineTo(7, 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.moveTo(8, 9);
        ctx.lineTo(6, 11);
        ctx.lineTo(6, 9);
        ctx.closePath();
        ctx.fill();
        // Hilt and pommel.
        ctx.fillStyle = '#4c1d95';
        ctx.fillRect(7, 10, 2, 4);
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(8, 10, 1, 3);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(6, 13, 4, 1);
        ctx.fillStyle = '#fbbf24';
        px(ctx, 8, 15, '#fbbf24');
        // Holy star shower.
        drawPixelSparkle(ctx, 12, 2, '#ffffff', '#fde047');
        drawPixelSparkle(ctx, 2, 12, '#ffffff', '#38bdf8');
        drawPixelSparkle(ctx, 14, 12, '#ffffff', '#f472b6');
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.12.0 16x16 pixel icons for the seven ocean-biome items. Drawn directly
   * into the supplied 16x16 context so the atlas can cache one canvas per id.
   */
  private paintV2120OceanItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'coral': {
        // Forked coral branch with a dark live-rock base.
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(4, 13, 8, 2);
        ctx.fillStyle = '#9f1239';
        ctx.fillRect(5, 12, 6, 1);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(7, 5, 2, 8);
        ctx.fillRect(5, 8, 2, 2);
        ctx.fillRect(3, 6, 2, 3);
        ctx.fillRect(4, 4, 2, 2);
        ctx.fillRect(9, 7, 2, 2);
        ctx.fillRect(11, 5, 2, 3);
        ctx.fillRect(10, 3, 2, 2);
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(7, 6, 1, 7);
        ctx.fillRect(4, 6, 1, 2);
        ctx.fillRect(11, 5, 1, 2);
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(4, 3, 2, 1);
        ctx.fillRect(3, 5, 1, 1);
        ctx.fillRect(10, 2, 2, 1);
        ctx.fillStyle = '#fecdd3';
        px(ctx, 8, 4, '#fecdd3');
        px(ctx, 5, 7, '#fecdd3');
        px(ctx, 12, 4, '#fecdd3');
        ctx.fillStyle = '#7f1d1d';
        px(ctx, 9, 10, '#7f1d1d');
        px(ctx, 4, 9, '#7f1d1d');
        return;
      }
      case 'seashell': {
        // Fan shell: dark hinge, ivory body and pink radial ribs.
        ctx.fillStyle = 'rgba(120, 53, 15, 0.3)';
        ctx.fillRect(3, 14, 10, 1);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(6, 12, 4, 2);
        ctx.fillRect(4, 3, 8, 1);
        ctx.fillRect(3, 4, 10, 2);
        ctx.fillRect(2, 6, 12, 5);
        ctx.fillRect(3, 11, 10, 2);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(5, 4, 6, 2);
        ctx.fillRect(4, 6, 8, 3);
        ctx.fillRect(3, 9, 10, 2);
        ctx.fillRect(5, 11, 6, 1);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(7, 4, 1, 8);
        ctx.fillRect(5, 6, 1, 6);
        ctx.fillRect(9, 6, 1, 6);
        ctx.fillRect(3, 9, 1, 2);
        ctx.fillRect(11, 9, 1, 2);
        ctx.fillRect(4, 5, 1, 2);
        ctx.fillRect(10, 5, 1, 2);
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(5, 4, 2, 1);
        ctx.fillRect(7, 5, 2, 1);
        ctx.fillRect(4, 8, 1, 1);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(7, 12, 2, 1);
        return;
      }
      case 'palm_wood': {
        // Diagonal split palm log: warm rings around a dark cut face.
        for (let i = 0; i < 10; i += 1) {
          const x = 2 + i;
          const y = 13 - i;
          ctx.fillStyle = '#5c3a1d';
          ctx.fillRect(x, y, 5, 5);
          ctx.fillStyle = '#b4834b';
          ctx.fillRect(x + 1, y + 1, 3, 3);
          ctx.fillStyle = '#e2b87d';
          ctx.fillRect(x + 1, y + 1, 2, 1);
          if (i === 2 || i === 5 || i === 8) {
            ctx.fillStyle = '#e2b87d';
            ctx.fillRect(x + 1, y + 2, 3, 1);
            ctx.fillStyle = '#6b4423';
            ctx.fillRect(x + 1, y + 3, 3, 1);
          }
        }
        // Bright exposed cut face at the top-right end.
        ctx.fillStyle = '#e2b87d';
        ctx.fillRect(11, 2, 3, 3);
        ctx.fillStyle = '#f5d9ac';
        ctx.fillRect(12, 2, 2, 2);
        ctx.fillStyle = '#8a5a2e';
        px(ctx, 12, 4, '#8a5a2e');
        ctx.fillStyle = '#6b4423';
        px(ctx, 2, 15, '#6b4423');
        px(ctx, 3, 14, '#6b4423');
        return;
      }
      case 'shark_fin': {
        // Streamlined blue-grey dorsal fin with a white leading blade edge.
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 2, 3, 2);
        ctx.fillRect(8, 4, 6, 2);
        ctx.fillRect(6, 6, 8, 3);
        ctx.fillRect(4, 9, 9, 3);
        ctx.fillRect(2, 12, 11, 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(11, 3, 2, 2);
        ctx.fillRect(9, 5, 5, 2);
        ctx.fillRect(7, 7, 6, 3);
        ctx.fillRect(5, 10, 7, 2);
        ctx.fillRect(3, 12, 9, 1);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(10, 4, 3, 1);
        ctx.fillRect(8, 6, 4, 1);
        ctx.fillRect(6, 9, 4, 2);
        // Crisp white highlight running down the leading edge.
        ctx.fillStyle = '#f8fafc';
        px(ctx, 11, 3, '#f8fafc');
        px(ctx, 9, 5, '#f8fafc');
        px(ctx, 7, 7, '#f8fafc');
        px(ctx, 5, 9, '#f8fafc');
        px(ctx, 4, 10, '#f8fafc');
        px(ctx, 3, 11, '#f8fafc');
        // Cool trailing shadow and a couple of sea glints.
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(12, 8, 2, 4);
        ctx.fillRect(11, 12, 2, 2);
        ctx.fillStyle = '#bae6fd';
        px(ctx, 13, 3, '#bae6fd');
        px(ctx, 6, 13, '#bae6fd');
        px(ctx, 14, 11, '#bae6fd');
        return;
      }
      case 'magic_conch': {
        // Turquoise spiral conch with pink-gold ridges and a glowing aperture.
        const glow = ctx.createRadialGradient(10, 8, 1, 10, 8, 8);
        glow.addColorStop(0, 'rgba(165, 243, 252, 0.55)');
        glow.addColorStop(0.55, 'rgba(34, 211, 238, 0.22)');
        glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(3, 4, 10, 8);
        ctx.fillRect(4, 3, 8, 1);
        ctx.fillRect(4, 12, 8, 1);
        ctx.fillRect(12, 6, 2, 4);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(4, 5, 8, 6);
        ctx.fillRect(5, 4, 6, 1);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(5, 6, 6, 4);
        ctx.fillRect(6, 5, 4, 1);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(6, 7, 4, 2);
        ctx.fillRect(7, 6, 2, 1);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillRect(7, 7, 2, 1);
        ctx.fillRect(8, 6, 1, 1);
        // Pink-gold spiral bands.
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(11, 5, 2, 5);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(12, 6, 1, 3);
        ctx.fillStyle = '#f472b6';
        px(ctx, 10, 4, '#f472b6');
        px(ctx, 9, 9, '#f472b6');
        // Dark whorl and bright cyan aperture light.
        ctx.fillStyle = '#082f49';
        ctx.fillRect(5, 11, 5, 2);
        ctx.fillRect(11, 8, 2, 3);
        ctx.fillStyle = '#a5f3fc';
        ctx.fillRect(10, 9, 2, 2);
        ctx.fillStyle = '#ecfeff';
        px(ctx, 10, 9, '#ecfeff');
        px(ctx, 12, 4, '#ecfeff');
        return;
      }
      case 'ocean_crate': {
        // Blue-white lacquered ocean crate with gold bands and an anchor.
        ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
        ctx.fillRect(2, 14, 12, 2);
        ctx.fillStyle = '#3b2413';
        ctx.fillRect(1, 3, 14, 11);
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(2, 4, 12, 9);
        ctx.fillStyle = '#a9713a';
        ctx.fillRect(3, 5, 10, 2);
        ctx.fillRect(3, 9, 10, 3);
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(2, 7, 12, 1);
        ctx.fillRect(7, 4, 1, 9);
        ctx.fillRect(10, 4, 1, 9);
        // Gold iron bands and corner nails.
        ctx.fillStyle = '#d6a84a';
        ctx.fillRect(1, 4, 14, 1);
        ctx.fillRect(1, 12, 14, 1);
        ctx.fillRect(2, 4, 1, 9);
        ctx.fillRect(13, 4, 1, 9);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(2, 4, 12, 1);
        ctx.fillRect(3, 12, 10, 1);
        // Blue-white cresting wave across the lid.
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(4, 5, 5, 1);
        ctx.fillRect(9, 6, 3, 1);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(5, 5, 3, 1);
        ctx.fillRect(10, 6, 2, 1);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(7, 6, 2, 1);
        // White anchor emblem on the lower plank.
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(8, 8, 1, 4);
        ctx.fillRect(6, 11, 5, 1);
        ctx.fillRect(5, 10, 1, 1);
        ctx.fillRect(11, 10, 1, 1);
        ctx.fillRect(7, 8, 3, 1);
        ctx.fillStyle = '#bae6fd';
        px(ctx, 7, 8, '#bae6fd');
        ctx.fillStyle = '#fde047';
        px(ctx, 8, 8, '#fde047');
        return;
      }
      case 'reaver_shark': {
        // Shark-headed pickaxe: blue striped head, fangs, dorsal fin, wood haft.
        // Diagonal palm-wood handle.
        for (let i = 0; i < 7; i += 1) {
          const x = 3 + i;
          const y = 13 - i;
          ctx.fillStyle = '#3f2a16';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#a9713a' : '#7a4a24';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          ctx.fillStyle = '#e2b87d';
          px(ctx, x + 1, y + 1, '#e2b87d');
        }
        // Dorsal fin rising above the head.
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(7, 0, 3, 3);
        ctx.fillRect(8, 2, 3, 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(7, 1, 2, 2);
        // Broad shark-head pick head with a snout at each end.
        ctx.fillStyle = '#075985';
        ctx.fillRect(1, 3, 13, 4);
        ctx.fillRect(1, 2, 5, 2);
        ctx.fillRect(12, 2, 3, 3);
        ctx.fillRect(2, 7, 3, 1);
        ctx.fillRect(11, 7, 3, 1);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(2, 4, 11, 2);
        ctx.fillRect(2, 3, 9, 1);
        ctx.fillRect(8, 3, 5, 1);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(3, 4, 4, 1);
        ctx.fillRect(9, 4, 3, 1);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(3, 3, 3, 1);
        // Signature darker blue tiger stripes.
        ctx.fillStyle = '#075985';
        ctx.fillRect(6, 3, 1, 3);
        ctx.fillRect(9, 3, 1, 3);
        ctx.fillRect(4, 5, 1, 1);
        ctx.fillRect(11, 5, 1, 1);
        // Eye, gill and ivory fangs.
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(10, 4, 2, 1);
        ctx.fillStyle = '#0f172a';
        px(ctx, 11, 4, '#0f172a');
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(5, 7, 1, 2);
        ctx.fillRect(8, 7, 1, 2);
        ctx.fillRect(10, 7, 1, 1);
        ctx.fillStyle = '#cbd5e1';
        px(ctx, 5, 8, '#cbd5e1');
        px(ctx, 8, 8, '#cbd5e1');
        // Bright blade highlight on the leading tip.
        ctx.fillStyle = '#ecfeff';
        px(ctx, 13, 3, '#ecfeff');
        px(ctx, 2, 3, '#ecfeff');
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.15.0 16x16 crisp pixel icons for the three hammers and the four sandbox
   * trap props. Drawn straight into the supplied 16x16 context so getItemIcon
   * can cache one canvas per item id.
   */
  private paintV2150SandboxItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'wood_hammer': {
        // Warm lacquered wood handle running bottom-left to upper-right.
        for (let i = 0; i < 7; i += 1) {
          const x = 3 + i;
          const y = 13 - i;
          ctx.fillStyle = '#3f2a16';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#a16207' : '#854d0e';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          if (i % 3 === 0) {
            ctx.fillStyle = '#eab308';
            px(ctx, x + 1, y + 1, '#eab308');
          }
        }
        // Squared wooden mallet head with a lit crown and dark grain.
        ctx.fillStyle = '#3f2a16';
        ctx.fillRect(7, 1, 8, 7);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(8, 2, 6, 5);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(8, 2, 6, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(9, 2, 3, 1);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(8, 6, 6, 1);
        px(ctx, 10, 4, '#78350f');
        px(ctx, 12, 5, '#78350f');
        return;
      }
      case 'iron_hammer': {
        // Dark wrapped grip and a cold forged-steel head.
        for (let i = 0; i < 7; i += 1) {
          const x = 3 + i;
          const y = 13 - i;
          ctx.fillStyle = '#27272a';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#57534e' : '#44403c';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          if (i === 2 || i === 5) {
            ctx.fillStyle = '#78716c';
            ctx.fillRect(x + 1, y + 1, 2, 1);
          }
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(7, 1, 8, 7);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(8, 2, 6, 5);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(8, 2, 6, 1);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(9, 2, 3, 1);
        ctx.fillStyle = '#475569';
        ctx.fillRect(8, 6, 6, 1);
        ctx.fillStyle = '#94a3b8';
        px(ctx, 9, 4, '#94a3b8');
        px(ctx, 12, 4, '#94a3b8');
        ctx.fillStyle = '#e2e8f0';
        px(ctx, 11, 3, '#e2e8f0');
        return;
      }
      case 'pwnhammer': {
        // Radiant golden haft.
        for (let i = 0; i < 7; i += 1) {
          const x = 3 + i;
          const y = 13 - i;
          ctx.fillStyle = '#78350f';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#eab308';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          ctx.fillStyle = '#fef08a';
          px(ctx, x + 1, y + 1, '#fef08a');
        }
        // Ornate hallowed hammer head with a pink diamond heart.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(7, 1, 8, 7);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(8, 2, 6, 5);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(8, 2, 6, 1);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(8, 6, 6, 1);
        ctx.fillStyle = '#fcd34d';
        ctx.fillRect(6, 3, 1, 3);
        ctx.fillRect(15, 3, 1, 3);
        ctx.fillStyle = '#831843';
        ctx.fillRect(10, 3, 3, 3);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(10, 3, 3, 2);
        ctx.fillStyle = '#ffffff';
        px(ctx, 10, 3, '#ffffff');
        // Holy sparkles orbiting the head.
        drawPixelSparkle(ctx, 2, 4, '#ffffff', '#f472b6');
        drawPixelSparkle(ctx, 13, 11, '#fef08a', '#fbbf24');
        ctx.fillStyle = '#fdf2f8';
        px(ctx, 13, 2, '#fdf2f8');
        return;
      }
      case 'pressure_plate': {
        // Low stone slab with a raised rust-red sensor pad.
        ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
        ctx.fillRect(1, 14, 14, 1);
        ctx.fillStyle = '#292524';
        ctx.fillRect(1, 9, 14, 5);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(2, 10, 12, 3);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(2, 10, 12, 1);
        ctx.fillStyle = '#3f3f46';
        ctx.fillRect(2, 13, 12, 1);
        ctx.fillStyle = '#cbd5e1';
        px(ctx, 3, 11, '#cbd5e1');
        px(ctx, 12, 11, '#cbd5e1');
        ctx.fillStyle = '#a8a29e';
        px(ctx, 6, 12, '#a8a29e');
        px(ctx, 10, 12, '#a8a29e');
        // Raised sensor pad sits on top of the slab.
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(4, 6, 8, 5);
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(5, 7, 6, 3);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(5, 7, 6, 2);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(6, 7, 4, 1);
        ctx.fillStyle = '#fca5a5';
        px(ctx, 7, 7, '#fca5a5');
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(4, 10, 8, 1);
        return;
      }
      case 'dart_trap': {
        // Compact grey-teal temple block with green venom fangs and a bore.
        ctx.fillStyle = '#2f3f47';
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#4b6470';
        ctx.fillRect(2, 2, 12, 12);
        ctx.fillStyle = '#5b7580';
        ctx.fillRect(3, 3, 4, 2);
        ctx.fillRect(9, 9, 4, 2);
        ctx.fillStyle = '#3b505a';
        ctx.fillRect(3, 9, 3, 2);
        ctx.fillRect(9, 3, 3, 2);
        ctx.fillStyle = '#7f99a3';
        ctx.fillRect(2, 2, 12, 1);
        ctx.fillStyle = '#162126';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(4, 4, 2, 2);
        ctx.fillRect(10, 4, 2, 2);
        ctx.fillRect(4, 10, 2, 2);
        ctx.fillRect(10, 10, 2, 2);
        ctx.fillStyle = '#4ade80';
        px(ctx, 4, 4, '#4ade80');
        px(ctx, 11, 4, '#4ade80');
        px(ctx, 4, 11, '#4ade80');
        px(ctx, 11, 11, '#4ade80');
        ctx.fillStyle = '#052e16';
        ctx.fillRect(6, 6, 4, 4);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(7, 7, 2, 2);
        ctx.fillStyle = '#bbf7d0';
        px(ctx, 8, 7, '#bbf7d0');
        ctx.fillStyle = '#22c55e';
        px(ctx, 3, 7, '#22c55e');
        px(ctx, 12, 8, '#22c55e');
        return;
      }
      case 'boulder': {
        // Rounded cracked granite ball with transparent corners.
        const rows: ReadonlyArray<readonly [number, number, number]> = [
          [1, 4, 11],
          [2, 2, 13],
          [3, 1, 14],
          [4, 1, 14],
          [5, 1, 14],
          [6, 1, 14],
          [7, 1, 14],
          [8, 1, 14],
          [9, 1, 14],
          [10, 2, 13],
          [11, 3, 12],
          [12, 4, 11],
          [13, 5, 10],
        ];
        for (const [y, start, end] of rows) {
          ctx.fillStyle = '#27272a';
          ctx.fillRect(start, y, end - start + 1, 1);
          if (end - start > 2) {
            ctx.fillStyle = '#57534e';
            ctx.fillRect(start + 1, y, end - start - 1, 1);
          }
        }
        ctx.fillStyle = '#78716c';
        ctx.fillRect(5, 3, 4, 1);
        ctx.fillRect(3, 5, 3, 2);
        ctx.fillRect(2, 7, 2, 3);
        ctx.fillStyle = '#a8a29e';
        ctx.fillRect(5, 3, 2, 1);
        px(ctx, 4, 4, '#a8a29e');
        ctx.fillStyle = '#3f3f46';
        ctx.fillRect(9, 8, 4, 2);
        ctx.fillRect(8, 11, 4, 1);
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(7, 2, 1, 2);
        ctx.fillRect(6, 4, 1, 3);
        ctx.fillRect(7, 7, 2, 1);
        ctx.fillRect(9, 8, 1, 2);
        ctx.fillRect(6, 9, 1, 2);
        return;
      }
      case 'explosives': {
        // Red dynamite barrel with brass bands and a burning fuse.
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(2, 3, 12, 12);
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(3, 4, 10, 10);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(4, 4, 8, 10);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(4, 4, 2, 10);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(2, 2, 12, 2);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(2, 6, 12, 2);
        ctx.fillRect(2, 11, 12, 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(3, 6, 10, 1);
        ctx.fillRect(3, 11, 10, 1);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(3, 6, 7, 1);
        ctx.fillRect(3, 11, 7, 1);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(3, 8, 10, 3);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(3, 8, 10, 1);
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(5, 9, 1, 2);
        ctx.fillRect(8, 8, 1, 3);
        ctx.fillRect(11, 9, 1, 2);
        ctx.fillStyle = '#292524';
        px(ctx, 12, 2, '#292524');
        px(ctx, 13, 1, '#292524');
        px(ctx, 14, 0, '#292524');
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(13, 0, 2, 1);
        ctx.fillStyle = '#ffffff';
        px(ctx, 14, 0, '#ffffff');
        ctx.fillStyle = '#fde047';
        px(ctx, 11, 1, '#fde047');
        return;
      }
      default:
        return;
    }
  }

  /**
   * v2.16.0 16x16 icons for the Hallow materials, its magic weapons and the
   * three tiered crafting stations. Every icon is drawn straight into the
   * supplied context with hard 1px edges so it stays crisp in the hotbar.
   */
  private paintV2160HallowItemIcon(
    ctx: CanvasRenderingContext2D,
    itemId: ItemId,
  ): void {
    switch (itemId) {
      case 'pearlstone': {
        // Rounded lilac pearl-rock with creamy strata and amethyst facets.
        const rows: ReadonlyArray<readonly [number, number, number]> = [
          [3, 5, 10],
          [4, 3, 12],
          [5, 2, 13],
          [6, 1, 14],
          [7, 1, 14],
          [8, 1, 14],
          [9, 1, 14],
          [10, 2, 13],
          [11, 3, 12],
          [12, 5, 10],
        ];
        for (const [y, start, end] of rows) {
          ctx.fillStyle = '#5b3b7a';
          ctx.fillRect(start, y, end - start + 1, 1);
          if (end - start > 2) {
            ctx.fillStyle = '#cbb8e6';
            ctx.fillRect(start + 1, y, end - start - 1, 1);
          }
        }
        ctx.fillStyle = '#efe6fb';
        ctx.fillRect(4, 4, 7, 1);
        ctx.fillRect(5, 6, 6, 1);
        ctx.fillRect(4, 9, 5, 1);
        ctx.fillStyle = '#a083c2';
        ctx.fillRect(3, 7, 4, 1);
        ctx.fillRect(9, 8, 4, 1);
        ctx.fillRect(6, 10, 3, 1);
        ctx.fillStyle = '#7e57a8';
        ctx.fillRect(7, 5, 2, 2);
        ctx.fillRect(10, 7, 2, 2);
        ctx.fillStyle = '#ffffff';
        px(ctx, 5, 4, '#ffffff');
        px(ctx, 11, 6, '#ffffff');
        px(ctx, 5, 10, '#fdf4ff');
        drawPixelSparkle(ctx, 12, 10, '#ffffff', '#b388e0');
        return;
      }
      case 'pearlsand': {
        // Soft cherry-pink dune with pale lavender and white crystal grains.
        for (let y = 4; y <= 13; y += 1) {
          const inset = y < 7 ? 6 - (y - 4) : 2;
          ctx.fillStyle = '#c084fc';
          ctx.fillRect(inset, y, 16 - inset * 2, 1);
          if (16 - inset * 2 > 2) {
            ctx.fillStyle = '#f3cfe8';
            ctx.fillRect(inset + 1, y, 14 - inset * 2, 1);
          }
        }
        ctx.fillStyle = '#fbdff1';
        ctx.fillRect(5, 6, 6, 2);
        ctx.fillRect(7, 4, 4, 1);
        ctx.fillStyle = '#eab8dd';
        ctx.fillRect(4, 9, 5, 1);
        ctx.fillRect(9, 10, 4, 1);
        ctx.fillRect(6, 12, 5, 1);
        ctx.fillStyle = '#d6a6d0';
        ctx.fillRect(3, 11, 3, 1);
        ctx.fillRect(12, 8, 2, 1);
        ctx.fillStyle = '#ffffff';
        px(ctx, 8, 5, '#ffffff');
        px(ctx, 6, 8, '#ffffff');
        px(ctx, 11, 11, '#f0abfc');
        px(ctx, 4, 13, '#e9d5ff');
        drawPixelSparkle(ctx, 13, 4, '#fdf2f8', '#f9a8d4');
        ctx.fillStyle = 'rgba(192, 132, 252, 0.4)';
        ctx.fillRect(2, 14, 12, 1);
        return;
      }
      case 'crystal_shard': {
        // Faceted prism chunk: magenta shadow side, ice-blue lit side, white core.
        const shards: ReadonlyArray<
          readonly [number, number, number, number, string, string]
        > = [
          [3, 4, 4, 10, '#f472b6', '#38bdf8'],
          [7, 1, 3, 13, '#f9a8d4', '#7dd3fc'],
          [10, 6, 3, 8, '#ec4899', '#22d3ee'],
        ];
        for (const [sx, sy, width, height, leftColor, rightColor] of shards) {
          for (let y = 0; y < height; y += 1) {
            const grow = y < 2 ? y : 2;
            const left = sx - grow;
            const right = sx + width - 1 + Math.min(1, grow);
            ctx.fillStyle = '#831843';
            ctx.fillRect(left, sy + y, right - left + 1, 1);
            ctx.fillStyle = leftColor;
            ctx.fillRect(left + 1, sy + y, Math.min(width, right - left - 1), 1);
            ctx.fillStyle = rightColor;
            ctx.fillRect(Math.min(sx + 1, right), sy + y, Math.max(1, right - sx - 1), 1);
          }
          ctx.fillStyle = '#ffffff';
          px(ctx, sx, sy + 1, '#ffffff');
          px(ctx, sx, sy + Math.floor(height * 0.6), '#fdf2f8');
        }
        ctx.fillStyle = '#4c1d3d';
        ctx.fillRect(2, 14, 12, 1);
        ctx.fillStyle = '#6b2a52';
        ctx.fillRect(3, 13, 10, 1);
        drawPixelSparkle(ctx, 2, 3, '#ffffff', '#f472b6');
        drawPixelSparkle(ctx, 13, 9, '#ffffff', '#38bdf8');
        px(ctx, 5, 2, '#bae6fd');
        return;
      }
      case 'pixie_dust': {
        // Golden fairy dust heap with drifting pink and white sparkles.
        ctx.fillStyle = '#a16207';
        ctx.fillRect(3, 11, 10, 3);
        ctx.fillRect(4, 9, 8, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(4, 10, 8, 2);
        ctx.fillRect(5, 8, 6, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(6, 9, 4, 2);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(7, 8, 2, 1);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(3, 13, 3, 1);
        ctx.fillRect(10, 12, 3, 1);
        // Floating dust motes.
        ctx.fillStyle = '#f472b6';
        px(ctx, 3, 5, '#f472b6');
        px(ctx, 12, 6, '#f9a8d4');
        px(ctx, 8, 3, '#fde047');
        drawPixelSparkle(ctx, 5, 3, '#ffffff', '#fde047');
        drawPixelSparkle(ctx, 11, 2, '#fdf2f8', '#f472b6');
        drawPixelSparkle(ctx, 13, 9, '#ffffff', '#fde047');
        drawPixelSparkle(ctx, 2, 8, '#fef9c3', '#facc15');
        return;
      }
      case 'unicorn_horn': {
        // Spiral ivory horn with pink growth bands and a golden tip.
        for (let i = 0; i < 11; i += 1) {
          const x = 3 + i;
          const y = 13 - i;
          const thickness = i > 7 ? 4 : i > 3 ? 3 : 2;
          ctx.fillStyle = '#831843';
          ctx.fillRect(x - 1, y - 1, thickness + 2, thickness + 2);
          ctx.fillStyle = i % 3 === 0 ? '#f9a8d4' : '#fdf2f8';
          ctx.fillRect(x, y, thickness, thickness);
          ctx.fillStyle = i % 2 === 0 ? '#fbcfe8' : '#fce7f3';
          ctx.fillRect(x + 1, y + 1, thickness - 1, thickness - 1);
          if (i % 3 === 1) {
            ctx.fillStyle = '#ec4899';
            ctx.fillRect(x, y + thickness - 1, thickness, 1);
          }
          if (i === 10) {
            ctx.fillStyle = '#fde047';
            ctx.fillRect(x, y, thickness, thickness);
            ctx.fillStyle = '#ffffff';
            px(ctx, x + 1, y + 1, '#ffffff');
          }
        }
        // Soft rainbow glints around the base.
        px(ctx, 2, 12, '#f472b6');
        px(ctx, 1, 8, '#fde047');
        px(ctx, 14, 3, '#ffffff');
        drawPixelSparkle(ctx, 13, 2, '#ffffff', '#f9a8d4');
        drawPixelSparkle(ctx, 4, 14, '#fef9c3', '#f472b6');
        return;
      }
      case 'soul_of_light': {
        // Radiant pink soul wisp with an inner white diamond and trailing motes.
        drawPixelSparkle(ctx, 8, 7, '#ffffff', '#f472b6');
        ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(5, 5, 6, 6);
        ctx.fillRect(6, 3, 4, 10);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(6, 5, 4, 6);
        ctx.fillRect(5, 6, 6, 4);
        ctx.fillStyle = '#fdf2f8';
        ctx.fillRect(7, 6, 2, 4);
        ctx.fillRect(6, 7, 4, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, 7, 2, 2);
        // Rising soul tail and orbiting sparks.
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(9, 9, 2, 1);
        ctx.fillRect(10, 11, 2, 1);
        ctx.fillRect(11, 13, 2, 1);
        ctx.fillStyle = '#fbcfe8';
        px(ctx, 12, 14, '#fbcfe8');
        drawPixelSparkle(ctx, 3, 12, '#ffffff', '#f472b6');
        drawPixelSparkle(ctx, 12, 3, '#fdf2f8', '#f472b6');
        px(ctx, 2, 5, '#fbcfe8');
        px(ctx, 14, 8, '#fdf2f8');
        return;
      }
      case 'crystal_storm': {
        // Enchanted tome with a magenta crystal cluster erupting from its pages.
        ctx.fillStyle = '#4c1d3d';
        ctx.fillRect(2, 6, 12, 9);
        ctx.fillStyle = '#831843';
        ctx.fillRect(3, 7, 10, 7);
        ctx.fillStyle = '#fdf2f8';
        ctx.fillRect(4, 8, 8, 5);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(4, 8, 8, 1);
        ctx.fillStyle = '#e9d5ff';
        ctx.fillRect(7, 8, 2, 5);
        ctx.fillStyle = '#9d174d';
        ctx.fillRect(2, 13, 12, 2);
        ctx.fillRect(2, 5, 12, 1);
        // Crystal cluster rising out of the spine.
        for (let y = 1; y <= 7; y += 1) {
          const half = Math.min(2, Math.floor((y + 1) / 3));
          ctx.fillStyle = '#9d174d';
          ctx.fillRect(8 - half, y, half * 2 + 1, 1);
          ctx.fillStyle = '#f472b6';
          ctx.fillRect(8 - half + 1, y, Math.max(1, half * 2 - 1), 1);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(8, y, Math.max(1, half), 1);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, 2, 1, 4);
        px(ctx, 7, 1, '#ffffff');
        px(ctx, 4, 2, '#f9a8d4');
        px(ctx, 12, 3, '#7dd3fc');
        drawPixelSparkle(ctx, 13, 1, '#ffffff', '#38bdf8');
        drawPixelSparkle(ctx, 2, 3, '#fdf2f8', '#f472b6');
        return;
      }
      case 'rainbow_rod': {
        // Golden wand with a rainbow prism star cradled in a silver fork.
        for (let i = 0; i < 8; i += 1) {
          const x = 3 + i;
          const y = 14 - i;
          ctx.fillStyle = '#78350f';
          ctx.fillRect(x, y, 3, 3);
          ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#eab308';
          ctx.fillRect(x + 1, y + 1, 2, 2);
          if (i % 3 === 0) {
            ctx.fillStyle = '#fef9c3';
            px(ctx, x + 1, y + 1, '#fef9c3');
          }
        }
        ctx.fillStyle = '#64748b';
        ctx.fillRect(9, 4, 3, 4);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(10, 5, 1, 3);
        ctx.fillStyle = '#334155';
        ctx.fillRect(8, 6, 5, 1);
        // Prismatic star head.
        ctx.fillStyle = '#be185d';
        ctx.fillRect(9, 1, 5, 5);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(10, 2, 3, 3);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(9, 2, 2, 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(12, 2, 2, 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(10, 3, 2, 1);
        // Rainbow arc of motes.
        ctx.fillStyle = '#f472b6';
        px(ctx, 3, 3, '#f472b6');
        ctx.fillStyle = '#fde047';
        px(ctx, 5, 1, '#fde047');
        ctx.fillStyle = '#4ade80';
        px(ctx, 8, 0, '#4ade80');
        ctx.fillStyle = '#38bdf8';
        px(ctx, 14, 4, '#38bdf8');
        drawPixelSparkle(ctx, 3, 8, '#ffffff', '#f472b6');
        drawPixelSparkle(ctx, 14, 8, '#fdf2f8', '#fde047');
        return;
      }
      case 'furnace': {
        // Miniature stone kiln with an arched firebox and smoking chimney.
        ctx.fillStyle = '#292524';
        ctx.fillRect(1, 4, 14, 12);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(2, 5, 12, 10);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(2, 5, 12, 1);
        ctx.fillRect(2, 5, 1, 9);
        ctx.fillStyle = '#3f3f46';
        ctx.fillRect(3, 6, 3, 1);
        ctx.fillRect(11, 7, 2, 1);
        ctx.fillStyle = '#a8a29e';
        px(ctx, 3, 6, '#a8a29e');
        px(ctx, 12, 7, '#a8a29e');
        // Arched mouth.
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(4, 8, 8, 7);
        ctx.fillRect(5, 7, 6, 1);
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(5, 9, 6, 6);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(5, 11, 2, 4);
        ctx.fillRect(9, 11, 2, 4);
        ctx.fillRect(7, 10, 2, 5);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(6, 12, 1, 3);
        ctx.fillRect(8, 10, 2, 4);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(7, 12, 1, 2);
        ctx.fillStyle = '#ffffff';
        px(ctx, 8, 13, '#ffffff');
        // Chimney and embers.
        ctx.fillStyle = '#292524';
        ctx.fillRect(10, 0, 4, 5);
        ctx.fillStyle = '#78716c';
        ctx.fillRect(11, 1, 2, 3);
        ctx.fillStyle = '#f97316';
        px(ctx, 13, 0, '#f97316');
        px(ctx, 8, 1, '#fbbf24');
        px(ctx, 14, 2, '#fde047');
        return;
      }
      case 'iron_anvil': {
        // Compact twin-horn steel anvil with a white forged top edge.
        const rows: ReadonlyArray<readonly [number, number, number]> = [
          [4, 4, 11],
          [5, 1, 14],
          [6, 1, 14],
          [7, 4, 11],
          [8, 5, 10],
          [9, 5, 10],
          [10, 3, 12],
          [11, 2, 13],
          [12, 2, 13],
          [13, 1, 14],
          [14, 2, 13],
        ];
        for (const [y, start, end] of rows) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(start, y, end - start + 1, 1);
          if (end - start > 1) {
            ctx.fillStyle = '#475569';
            ctx.fillRect(start + 1, y, end - start - 1, 1);
          }
        }
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(3, 5, 9, 1);
        ctx.fillRect(2, 6, 7, 1);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(4, 5, 5, 1);
        px(ctx, 1, 6, '#cbd5e1');
        px(ctx, 14, 5, '#cbd5e1');
        ctx.fillStyle = '#334155';
        ctx.fillRect(6, 8, 4, 2);
        ctx.fillRect(4, 11, 8, 1);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(3, 13, 10, 1);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(6, 10, 4, 1);
        px(ctx, 4, 7, '#94a3b8');
        px(ctx, 11, 12, '#94a3b8');
        return;
      }
      case 'mythril_anvil': {
        // Emerald-teal mythril anvil with crystal-bright rim light.
        const rows: ReadonlyArray<readonly [number, number, number]> = [
          [4, 4, 11],
          [5, 1, 14],
          [6, 1, 14],
          [7, 4, 11],
          [8, 5, 10],
          [9, 5, 10],
          [10, 3, 12],
          [11, 2, 13],
          [12, 2, 13],
          [13, 1, 14],
          [14, 2, 13],
        ];
        for (const [y, start, end] of rows) {
          ctx.fillStyle = '#042f2e';
          ctx.fillRect(start, y, end - start + 1, 1);
          if (end - start > 1) {
            ctx.fillStyle = '#0f766e';
            ctx.fillRect(start + 1, y, end - start - 1, 1);
          }
        }
        ctx.fillStyle = '#2dd4bf';
        ctx.fillRect(3, 5, 9, 1);
        ctx.fillRect(2, 6, 7, 1);
        ctx.fillStyle = '#99f6e4';
        ctx.fillRect(4, 5, 5, 1);
        px(ctx, 1, 6, '#5eead4');
        px(ctx, 14, 5, '#5eead4');
        ctx.fillStyle = '#115e59';
        ctx.fillRect(6, 8, 4, 2);
        ctx.fillRect(4, 11, 8, 1);
        ctx.fillStyle = '#134e4a';
        ctx.fillRect(3, 13, 10, 1);
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(6, 10, 4, 1);
        drawPixelSparkle(ctx, 12, 3, '#ecfeff', '#5eead4');
        drawPixelSparkle(ctx, 4, 11, '#f0fdfa', '#2dd4bf');
        px(ctx, 8, 7, '#ccfbf1');
        return;
      }
      case 'alchemy_table': {
        // Dark-wood bench with three glowing flasks and a bubbling cauldron.
        ctx.fillStyle = '#2b1a10';
        ctx.fillRect(1, 9, 14, 3);
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(2, 10, 12, 2);
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(2, 10, 12, 1);
        ctx.fillStyle = '#c08552';
        ctx.fillRect(4, 10, 5, 1);
        ctx.fillStyle = '#3f2a16';
        ctx.fillRect(2, 12, 3, 4);
        ctx.fillRect(11, 12, 3, 4);
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(3, 12, 1, 3);
        ctx.fillRect(12, 12, 1, 3);
        ctx.fillStyle = '#4a2f19';
        ctx.fillRect(4, 13, 8, 1);
        // Cauldron.
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(6, 7, 4, 3);
        ctx.fillStyle = '#44403c';
        ctx.fillRect(7, 7, 3, 1);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(7, 6, 2, 1);
        // Green flask.
        ctx.fillStyle = '#14532d';
        ctx.fillRect(2, 5, 3, 5);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(3, 6, 1, 4);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(2, 7, 1, 2);
        px(ctx, 3, 6, '#bbf7d0');
        // Pink flask.
        ctx.fillStyle = '#831843';
        ctx.fillRect(10, 4, 3, 6);
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(11, 5, 1, 4);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(10, 6, 1, 2);
        px(ctx, 11, 4, '#fdf2f8');
        // Cork stoppers and glass glints.
        ctx.fillStyle = '#a16207';
        ctx.fillRect(2, 4, 2, 1);
        ctx.fillRect(10, 3, 2, 1);
        ctx.fillStyle = '#7dd3fc';
        px(ctx, 13, 6, '#7dd3fc');
        ctx.fillStyle = '#fde047';
        px(ctx, 6, 3, '#fde047');
        px(ctx, 13, 1, '#f9a8d4');
        px(ctx, 5, 1, '#bbf7d0');
        return;
      }
      default:
        return;
    }
  }

  private paintItemIcon(itemId: ItemId): HTMLCanvasElement {
    const { canvas, ctx } = createCanvas();
    const item = ITEMS[itemId];
    const color = item.color;
    const accent = item.accentColor ?? '#f5e6cc';

    if (this.paintV2ItemIcon(ctx, itemId)) {
      return canvas;
    }

    if (item.category === 'pickaxe') {
      ctx.fillStyle = '#8a5a2b';
      for (let i = 0; i < 9; i += 1) {
        ctx.fillRect(4 + i, 13 - i, 2, 2);
      }
      ctx.fillStyle = '#5f3a1d';
      ctx.fillRect(3, 12, 3, 3);
      ctx.fillStyle = color;
      ctx.fillRect(1, 2, 7, 2);
      ctx.fillRect(1, 4, 2, 4);
      ctx.fillRect(7, 1, 2, 5);
      ctx.fillRect(9, 2, 2, 3);
      ctx.fillStyle = accent;
      ctx.fillRect(2, 3, 4, 1);
      ctx.fillRect(8, 2, 1, 1);
      return canvas;
    }

    if (item.category === 'weapon') {
      ctx.fillStyle = color;
      for (let i = 0; i < 10; i += 1) {
        ctx.fillRect(7 + Math.floor(i / 2), 10 - i, 2, 2);
      }
      ctx.fillStyle = accent;
      ctx.fillRect(8, 3, 1, 6);
      ctx.fillStyle = '#caa25b';
      ctx.fillRect(4, 10, 7, 2);
      ctx.fillRect(10, 9, 2, 4);
      ctx.fillStyle = '#6f4524';
      ctx.fillRect(4, 12, 3, 2);
      ctx.fillStyle = '#e8d3a9';
      ctx.fillRect(3, 14, 2, 1);
      return canvas;
    }

    if (item.category === 'bow') {
      ctx.fillStyle = color;
      ctx.fillRect(3, 2, 2, 3);
      ctx.fillRect(2, 4, 2, 8);
      ctx.fillRect(3, 12, 2, 2);
      ctx.fillRect(4, 6, 2, 4);
      ctx.fillRect(6, 4, 1, 2);
      ctx.fillRect(6, 10, 1, 2);
      ctx.fillStyle = '#e8e0cc';
      ctx.fillRect(4, 3, 1, 10);
      ctx.fillStyle = accent;
      ctx.fillRect(5, 8, 9, 1);
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(13, 7, 1, 3);
      ctx.fillRect(14, 8, 1, 1);
      ctx.fillStyle = '#d1d5db';
      ctx.fillRect(8, 7, 1, 3);
      return canvas;
    }

    if (item.category === 'ammo') {
      ctx.fillStyle = '#8a5a2b';
      for (let i = 0; i < 8; i += 1) {
        ctx.fillRect(4 + i, 12 - i, 1, 2);
      }
      ctx.fillStyle = '#c8b28e';
      ctx.fillRect(3, 12, 2, 2);
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(12, 2, 2, 2);
      ctx.fillRect(13, 3, 1, 1);
      ctx.fillStyle = accent;
      ctx.fillRect(3, 8, 2, 1);
      ctx.fillRect(2, 7, 2, 1);
      return canvas;
    }

    if (item.category === 'armor') {
      ctx.fillStyle = color;
      ctx.fillRect(4, 3, 3, 2);
      ctx.fillRect(9, 3, 3, 2);
      ctx.fillRect(3, 4, 10, 7);
      ctx.fillRect(4, 11, 3, 3);
      ctx.fillRect(9, 11, 3, 3);
      ctx.fillStyle = accent;
      ctx.fillRect(7, 5, 2, 8);
      ctx.fillRect(4, 5, 8, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(5, 6, 1, 4);
      ctx.fillRect(10, 6, 1, 4);
      return canvas;
    }

    if (item.category === 'consumable' && itemId === 'mushroom') {
      ctx.fillStyle = '#e8d3a9';
      ctx.fillRect(6, 8, 4, 7);
      ctx.fillStyle = '#c9b184';
      ctx.fillRect(6, 8, 1, 7);
      ctx.fillStyle = color;
      ctx.fillRect(2, 4, 12, 5);
      ctx.fillRect(3, 3, 10, 2);
      ctx.fillRect(1, 6, 14, 2);
      ctx.fillStyle = '#f28b77';
      ctx.fillRect(3, 4, 8, 2);
      ctx.fillStyle = accent;
      ctx.fillRect(4, 5, 2, 2);
      ctx.fillRect(10, 4, 2, 2);
      ctx.fillRect(7, 7, 2, 1);
      return canvas;
    }

    if (itemId === 'healing_potion') {
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillStyle = '#6b7280';
      ctx.fillRect(6, 2, 4, 1);
      ctx.fillStyle = 'rgba(220, 235, 245, 0.9)';
      ctx.fillRect(5, 5, 6, 2);
      ctx.fillRect(4, 7, 8, 7);
      ctx.fillStyle = color;
      ctx.fillRect(5, 9, 6, 5);
      ctx.fillRect(6, 8, 4, 1);
      ctx.fillStyle = accent;
      ctx.fillRect(6, 9, 2, 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(5, 6, 1, 3);
      ctx.fillStyle = '#4b3621';
      ctx.fillRect(6, 1, 4, 1);
      return canvas;
    }

    // Summon: suspicious eye.
    ctx.fillStyle = '#d8d2c4';
    ctx.fillRect(3, 4, 10, 9);
    ctx.fillRect(2, 5, 12, 7);
    ctx.fillRect(4, 3, 8, 1);
    ctx.fillRect(4, 13, 8, 1);
    ctx.fillStyle = '#f6f1e6';
    ctx.fillRect(4, 5, 7, 4);
    ctx.fillStyle = color;
    ctx.fillRect(8, 5, 4, 5);
    ctx.fillRect(7, 6, 5, 3);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(9, 6, 2, 3);
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(8, 6, 1, 1);
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(3, 7, 3, 1);
    ctx.fillRect(3, 10, 3, 1);
    ctx.fillRect(11, 7, 2, 1);
    ctx.fillRect(11, 10, 2, 1);
    ctx.fillStyle = '#5c1919';
    ctx.fillRect(12, 8, 1, 2);
    return canvas;
  }

  /**
   * 32x32 HD procedural icons for v0.5.0 Hardmode items, Angel Wings & Twins loot.
   */
  private paintHardmodeItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    const hardmodeSet = new Set<ItemId>([
      'mythril_ore',
      'adamantite_ore',
      'mythril_pickaxe',
      'mythril_sword',
      'adamantite_armor',
      'soul_of_flight',
      'angel_wings',
      'mechanical_eye',
      'hallowed_bar',
      'excalibur',
      'grappling_hook',
      'mechanical_worm',
      'mechanical_skull',
      'soul_of_might',
      'soul_of_fright',
      'hallowed_armor',
      'terra_blade',
      'celestial_sigil',
      'luminite_bar',
      'solar_wings',
      'zenith',
      'abeemination',
      'bee_gun',
      'honey_comb',
      'plantera_bulb',
      'seedler',
      'spore_sac',
      'snow_block',
      'ice_block',
      'sand_block',
      'sandstone_block',
      'mud_block',
      'frost_core',
      'ice_blade',
      'mandible_blade',
      'blade_of_grass',
      'blood_tear',
      'goblin_standard',
      'martian_beacon',
      'vampire_knives',
      'shadowflame_knife',
      'influx_waver',
      'cosmic_car_key',
    ]);
    if (!hardmodeSet.has(itemId)) {
      return null;
    }

    const { canvas, ctx } = createCanvas(32, 32);
    ctx.imageSmoothingEnabled = false;

    if (itemId === 'mythril_ore' || itemId === 'adamantite_ore') {
      const dark = itemId === 'mythril_ore' ? '#0f766e' : '#9f1239';
      const mid = itemId === 'mythril_ore' ? '#14b8a6' : '#e11d48';
      const hi = itemId === 'mythril_ore' ? '#99f6e4' : '#fda4af';
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(7, 24);
      ctx.lineTo(5, 14);
      ctx.lineTo(13, 6);
      ctx.lineTo(24, 9);
      ctx.lineTo(27, 20);
      ctx.lineTo(18, 27);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(8, 10, 16, 14);
      ctx.fillStyle = mid;
      ctx.fillRect(9, 9, 12, 11);
      ctx.fillRect(15, 15, 9, 8);
      ctx.fillStyle = hi;
      ctx.fillRect(11, 10, 5, 3);
      ctx.fillRect(18, 16, 3, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(12, 10, 2, 1);
      return canvas;
    }

    if (itemId === 'mythril_pickaxe') {
      // Handle
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, 26);
      ctx.lineTo(22, 10);
      ctx.stroke();
      // Teal crescent pick head
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(10, 6);
      ctx.quadraticCurveTo(22, 6, 26, 20);
      ctx.stroke();
      ctx.strokeStyle = '#14b8a6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(11, 6);
      ctx.quadraticCurveTo(22, 7, 25, 19);
      ctx.stroke();
      ctx.fillStyle = '#99f6e4';
      ctx.fillRect(18, 7, 4, 2);
      return canvas;
    }

    if (itemId === 'mythril_sword') {
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(9, 23);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.strokeStyle = '#14b8a6';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(10, 22);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.strokeStyle = '#ccfbf1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(12, 20);
      ctx.lineTo(26, 6);
      ctx.stroke();
      // Crossguard & hilt
      ctx.strokeStyle = '#0d9488';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, 17);
      ctx.lineTo(15, 26);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(5, 27);
      ctx.lineTo(10, 22);
      ctx.stroke();
      return canvas;
    }

    if (itemId === 'adamantite_armor') {
      ctx.fillStyle = '#881337';
      ctx.fillRect(6, 7, 20, 20);
      ctx.fillStyle = '#be123c';
      ctx.fillRect(8, 8, 16, 17);
      ctx.fillRect(4, 9, 5, 8);
      ctx.fillRect(23, 9, 5, 8);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(10, 10, 12, 3);
      ctx.fillRect(14, 13, 4, 9);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(14, 14, 4, 3);
      return canvas;
    }

    if (itemId === 'soul_of_flight') {
      const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 13);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, '#7dd3fc');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(2, 2, 28, 28);
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(16, 16, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, 13, 4, 4);
      return canvas;
    }

    if (itemId === 'angel_wings') {
      // Twin feathered angelic wings with gold rim
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(16, 18);
        ctx.scale(side, 1);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(1, 0);
        ctx.quadraticCurveTo(11, -13, 15, -5);
        ctx.quadraticCurveTo(13, 3, 2, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(2, 0);
        ctx.quadraticCurveTo(10, -10, 13, -4);
        ctx.quadraticCurveTo(11, 2, 2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(5, -2, 6, 2);
        ctx.restore();
      }
      return canvas;
    }

    if (itemId === 'mechanical_eye') {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(16, 16, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(16, 16, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 15, 20, 2);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(19, 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(17, 14, 2, 2);
      return canvas;
    }

    if (itemId === 'hallowed_bar') {
      ctx.fillStyle = '#a16207';
      ctx.fillRect(5, 11, 22, 12);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, 12, 20, 9);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(8, 13, 14, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 13, 5, 2);
      return canvas;
    }

    if (itemId === 'grappling_hook') {
      // Steel chain & tri-prong grappling claw
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, 26);
      ctx.lineTo(18, 14);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(13, 9);
      ctx.lineTo(24, 8);
      ctx.lineTo(23, 19);
      ctx.moveTo(18, 14);
      ctx.lineTo(26, 6);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(16, 12, 4, 4);
      return canvas;
    }

    if (itemId === 'mechanical_worm') {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, 22);
      ctx.quadraticCurveTo(15, 6, 26, 16);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.stroke();
      for (const [rx, ry] of [
        [9, 19],
        [15, 13],
        [22, 14],
      ]) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
      }
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'mechanical_skull') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(7, 6, 18, 17);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(9, 8, 14, 13);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(10, 12, 4, 4);
      ctx.fillRect(18, 12, 4, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(11, 13, 2, 2);
      ctx.fillRect(19, 13, 2, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(11, 21, 10, 4);
      ctx.fillStyle = '#f8fafc';
      for (let tx = 12; tx <= 19; tx += 3) {
        ctx.fillRect(tx, 21, 2, 3);
      }
      return canvas;
    }

    if (itemId === 'soul_of_might' || itemId === 'soul_of_fright') {
      const inner = itemId === 'soul_of_might' ? '#bae6fd' : '#fed7aa';
      const mid = itemId === 'soul_of_might' ? '#38bdf8' : '#fb923c';
      const outer = itemId === 'soul_of_might' ? 'rgba(14, 165, 233, 0)' : 'rgba(234, 88, 12, 0)';
      const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 13);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, mid);
      grad.addColorStop(1, outer);
      ctx.fillStyle = grad;
      ctx.fillRect(2, 2, 28, 28);
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(16, 16, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, 13, 4, 4);
      return canvas;
    }

    if (itemId === 'hallowed_armor') {
      ctx.fillStyle = '#a16207';
      ctx.fillRect(6, 7, 20, 20);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(8, 8, 16, 17);
      ctx.fillRect(4, 9, 5, 8);
      ctx.fillRect(23, 9, 5, 8);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(10, 10, 12, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(14, 14, 4, 5);
      return canvas;
    }

    if (itemId === 'terra_blade') {
      // Iconic emerald-and-gold Terra Blade greatsword
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(28, 4);
      ctx.stroke();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(9, 23);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(11, 21);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(5, 16);
      ctx.lineTo(16, 27);
      ctx.stroke();
      ctx.fillStyle = '#34d399';
      ctx.fillRect(9, 20, 3, 3);
      return canvas;
    }

    if (itemId === 'celestial_sigil') {
      // Moon Lord summoning sigil: four-pillar cosmic medallion with teal core
      const halo = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
      halo.addColorStop(0, 'rgba(94, 234, 212, 0.75)');
      halo.addColorStop(0.6, 'rgba(20, 184, 166, 0.25)');
      halo.addColorStop(1, 'rgba(20, 184, 166, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Outer celestial ring
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(16, 16, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 4 pillar jewels (Solar, Vortex, Nebula, Stardust)
      const jewels: Array<[number, number, string]> = [
        [16, 5, '#f97316'],
        [27, 16, '#2dd4bf'],
        [16, 27, '#e879f9'],
        [5, 16, '#38bdf8'],
      ];
      for (const [jx, jy, col] of jewels) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(jx, jy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(jx - 1, jy - 1, 1.5, 1.5);
      }

      // Central True Eye sigil
      ctx.fillStyle = '#042f2e';
      ctx.beginPath();
      ctx.arc(16, 16, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.ellipse(16, 16, 4.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15, 14, 2, 4);
      return canvas;
    }

    if (itemId === 'luminite_bar') {
      // Moon Lord iridescent cyan-silver ingot
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(5, 11, 22, 12);
      const grad = ctx.createLinearGradient(6, 12, 26, 21);
      grad.addColorStop(0, '#99f6e4');
      grad.addColorStop(0.5, '#2dd4bf');
      grad.addColorStop(1, '#0d9488');
      ctx.fillStyle = grad;
      ctx.fillRect(6, 12, 20, 9);
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(8, 13, 14, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 13, 6, 2);
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(7, 18, 18, 2);
      return canvas;
    }

    if (itemId === 'solar_wings') {
      // Blazing fiery Solar Flare wings
      const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0.5)');
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);

      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(16, 19);
        ctx.scale(side, 1);
        // Outer flame silhouette
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(1, 0);
        ctx.quadraticCurveTo(10, -15, 15, -7);
        ctx.lineTo(13, -1);
        ctx.lineTo(14, 3);
        ctx.quadraticCurveTo(9, 7, 2, 6);
        ctx.closePath();
        ctx.fill();
        // Mid solar orange
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(2, 0);
        ctx.quadraticCurveTo(9, -12, 13, -6);
        ctx.quadraticCurveTo(11, 3, 2, 4);
        ctx.closePath();
        ctx.fill();
        // Molten gold core
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(3, 0);
        ctx.quadraticCurveTo(8, -7, 10, -3);
        ctx.quadraticCurveTo(8, 2, 3, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      return canvas;
    }

    if (itemId === 'zenith') {
      // Ultimate Zenith greatsword: cosmic cyan/emerald/magenta prismatic blade
      const aura = ctx.createRadialGradient(18, 14, 2, 18, 14, 15);
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      aura.addColorStop(0.55, 'rgba(192, 132, 252, 0.2)');
      aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, 32, 32);

      // Dark cosmic edge
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(28, 4);
      ctx.stroke();

      // Prismatic blade gradient
      const bladeGrad = ctx.createLinearGradient(8, 24, 28, 4);
      bladeGrad.addColorStop(0, '#a855f7');
      bladeGrad.addColorStop(0.38, '#38bdf8');
      bladeGrad.addColorStop(0.72, '#34d399');
      bladeGrad.addColorStop(1, '#fef08a');
      ctx.strokeStyle = bladeGrad;
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(9, 23);
      ctx.lineTo(28, 4);
      ctx.stroke();

      // Razor white-cyan core line
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(11, 21);
      ctx.lineTo(28, 4);
      ctx.stroke();

      // Winged prismatic crossguard
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(5, 16);
      ctx.lineTo(16, 27);
      ctx.stroke();
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(5.5, 16.5);
      ctx.lineTo(15.5, 26.5);
      ctx.stroke();

      // Pommel & gem
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(9, 23);
      ctx.stroke();
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(9, 20, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(25, 5, 2, 2);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'abeemination') {
      // Golden-black larval Queen Bee summon talisman
      const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 14);
      glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);
      // Translucent wings
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.beginPath();
      ctx.ellipse(10, 10, 6, 4, -0.5, 0, Math.PI * 2);
      ctx.ellipse(22, 10, 6, 4, 0.5, 0, Math.PI * 2);
      ctx.fill();
      // Striped bee body
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.ellipse(16, 18, 9, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.fillRect(9, 15, 14, 3);
      ctx.fillRect(10, 21, 12, 3);
      // Red eyes
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(12, 12, 2, 2);
      ctx.fillRect(18, 12, 2, 2);
      return canvas;
    }

    if (itemId === 'bee_gun') {
      // Golden honeycomb-patterned magic bee blaster
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 13, 22, 9);
      ctx.fillRect(7, 20, 6, 7);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, 14, 19, 6);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(10, 14, 3, 6);
      ctx.fillRect(17, 14, 3, 6);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(24, 15, 4, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(7, 15, 16, 1.5);
      return canvas;
    }

    if (itemId === 'honey_comb') {
      // Hexagonal golden honeycomb accessory dripping honey
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.arc(16, 15, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(16, 15, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      for (const [hx, hy] of [
        [12, 11],
        [19, 11],
        [15.5, 15.5],
        [11.5, 19.5],
        [19.5, 19.5],
      ]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(14, 24, 3, 5);
      ctx.fillRect(11, 8, 4, 2);
      return canvas;
    }

    if (itemId === 'plantera_bulb') {
      // Glowing magenta Plantera bulb nestled in emerald jungle leaves
      const glow = ctx.createRadialGradient(16, 14, 2, 16, 14, 15);
      glow.addColorStop(0, 'rgba(244, 114, 182, 0.72)');
      glow.addColorStop(1, 'rgba(236, 72, 153, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(10, 23, 7, 4, -0.35, 0, Math.PI * 2);
      ctx.ellipse(22, 23, 7, 4, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#db2777';
      ctx.beginPath();
      ctx.arc(16, 14, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(16, 13, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fdf2f8';
      ctx.beginPath();
      ctx.arc(14, 11, 2.4, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    if (itemId === 'seedler') {
      // Jungle emerald & magenta thorn greatsword
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(28, 4);
      ctx.stroke();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(9, 23);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(11, 21);
      ctx.lineTo(27, 5);
      ctx.stroke();
      // Pink floral crossguard
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(5, 16);
      ctx.lineTo(16, 27);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(9, 20, 3, 3);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'spore_sac') {
      // Bioluminescent toxic-lime jungle spore sac
      const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 14);
      glow.addColorStop(0, 'rgba(190, 242, 100, 0.7)');
      glow.addColorStop(1, 'rgba(22, 163, 74, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(16, 17, 9, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(15, 16, 6.5, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(12, 12, 2.5, 2.5);
      ctx.fillRect(18, 17, 2.5, 2.5);
      ctx.fillRect(14, 21, 2, 2);
      return canvas;
    }

    if (
      itemId === 'snow_block' ||
      itemId === 'ice_block' ||
      itemId === 'sand_block' ||
      itemId === 'sandstone_block' ||
      itemId === 'mud_block'
    ) {
      let palette: IsoBlockPalette;
      if (itemId === 'snow_block') {
        palette = {
          top: '#e2e8f0',
          topHi: '#ffffff',
          left: '#cbd5e1',
          leftHi: '#f1f5f9',
          right: '#b6c4d4',
          rightHi: '#e2e8f0',
          edge: '#94a3b8',
          speckle: '#f8fafc',
          sparkle: '#ffffff',
          strata: null,
          facet: false,
        };
      } else if (itemId === 'ice_block') {
        palette = {
          top: '#7dd3fc',
          topHi: '#e0f2fe',
          left: '#38bdf8',
          leftHi: '#7dd3fc',
          right: '#0284c7',
          rightHi: '#38bdf8',
          edge: '#0c4a6e',
          speckle: '#bae6fd',
          sparkle: '#ffffff',
          strata: null,
          facet: true,
        };
      } else if (itemId === 'sand_block') {
        palette = {
          top: '#fde68a',
          topHi: '#fef3c7',
          left: '#fcd34d',
          leftHi: '#fde68a',
          right: '#f59e0b',
          rightHi: '#fbbf24',
          edge: '#b45309',
          speckle: '#b45309',
          sparkle: '#fff7ed',
          strata: null,
          facet: false,
        };
      } else if (itemId === 'sandstone_block') {
        palette = {
          top: '#f59e0b',
          topHi: '#fde68a',
          left: '#d97706',
          leftHi: '#f59e0b',
          right: '#b45309',
          rightHi: '#d97706',
          edge: '#78350f',
          speckle: '#fbbf24',
          sparkle: '#fef3c7',
          strata: '#92400e',
          facet: false,
        };
      } else {
        palette = {
          top: '#6b4f48',
          topHi: '#7a5a50',
          left: '#57413c',
          leftHi: '#6b4f48',
          right: '#44332f',
          rightHi: '#57413c',
          edge: '#2f2320',
          speckle: '#3c2b28',
          sparkle: '#84cc16',
          strata: null,
          facet: false,
        };
      }
      paintIsoBlockIcon(ctx, palette);
      return canvas;
    }

    if (itemId === 'frost_core') {
      // Cyan-white snowflake core with a radial icy halo.
      const halo = ctx.createRadialGradient(16, 16, 1.5, 16, 16, 15);
      halo.addColorStop(0, 'rgba(240, 249, 255, 0.95)');
      halo.addColorStop(0.34, 'rgba(125, 211, 252, 0.48)');
      halo.addColorStop(0.7, 'rgba(56, 189, 248, 0.2)');
      halo.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i += 1) {
        const angle = (i * Math.PI) / 3 - Math.PI * 0.5;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(16 + cosA * 2, 16 + sinA * 2);
        ctx.lineTo(16 + cosA * 12, 16 + sinA * 12);
        ctx.stroke();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(16 + cosA * 2, 16 + sinA * 2);
        ctx.lineTo(16 + cosA * 11.4, 16 + sinA * 11.4);
        ctx.stroke();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(16 + cosA * 3, 16 + sinA * 3);
        ctx.lineTo(16 + cosA * 10.8, 16 + sinA * 10.8);
        ctx.stroke();
        // Side branches make each spoke a crystalline fern.
        for (const branch of [0.45, 0.68]) {
          const bx = 16 + cosA * 12 * branch;
          const by = 16 + sinA * 12 * branch;
          const leftAngle = angle + Math.PI * 0.28;
          const rightAngle = angle - Math.PI * 0.28;
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.92)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(leftAngle) * 3.4, by + Math.sin(leftAngle) * 3.4);
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(rightAngle) * 3.4, by + Math.sin(rightAngle) * 3.4);
          ctx.stroke();
        }
        // Diamond shard tips.
        ctx.save();
        ctx.translate(16 + cosA * 13.2, 16 + sinA * 13.2);
        ctx.rotate(angle + Math.PI * 0.5);
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(0, -2.6);
        ctx.lineTo(1.5, 0);
        ctx.lineTo(0, 2.6);
        ctx.lineTo(-1.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Bright faceted nucleus.
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.arc(16, 16, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(16, 16, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(16, 16, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(15.2, 15.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'ice_blade') {
      // Gleaming frost-blue crystalline sword with an icy diamond hilt.
      const halo = ctx.createRadialGradient(18, 14, 2, 18, 14, 16);
      halo.addColorStop(0, 'rgba(224, 242, 254, 0.5)');
      halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.2)');
      halo.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      ctx.lineCap = 'round';
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.moveTo(9, 24);
      ctx.lineTo(28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(9.4, 23.6);
      ctx.lineTo(28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(9.8, 23.2);
      ctx.lineTo(28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10.4, 22.6);
      ctx.lineTo(28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(11, 22);
      ctx.lineTo(27.6, 5.4);
      ctx.stroke();

      // Icy diamond crossguard.
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.moveTo(11, 17.5);
      ctx.lineTo(16.5, 22.5);
      ctx.lineTo(11, 27.5);
      ctx.lineTo(5.5, 22.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(11, 19);
      ctx.lineTo(15, 22.5);
      ctx.lineTo(11, 26);
      ctx.lineTo(7, 22.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0f9ff';
      ctx.beginPath();
      ctx.moveTo(11, 20.5);
      ctx.lineTo(13.2, 22.5);
      ctx.lineTo(11, 24.5);
      ctx.lineTo(8.8, 22.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 21, 2, 2);

      // Wrapped grip and diamond pommel.
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(6, 27.5);
      ctx.lineTo(9.5, 24);
      ctx.stroke();
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(6, 27.5);
      ctx.lineTo(9.5, 24);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(4, 29);
      ctx.lineTo(6, 27);
      ctx.lineTo(8, 29);
      ctx.lineTo(6, 31);
      ctx.closePath();
      ctx.fill();

      // Bright white gleam star at the tip.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(26, 2, 2, 6);
      ctx.fillRect(24, 4, 6, 2);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.fillRect(18, 11, 2, 1);
      ctx.fillRect(22, 8, 1, 2);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'mandible_blade') {
      // Jagged golden-amber antlion jaw serrated curved blade.
      const halo = ctx.createRadialGradient(17, 15, 2, 17, 15, 16);
      halo.addColorStop(0, 'rgba(254, 243, 199, 0.5)');
      halo.addColorStop(0.58, 'rgba(245, 158, 11, 0.2)');
      halo.addColorStop(1, 'rgba(146, 64, 14, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      const qx = (t: number): number => (1 - t) * (1 - t) * 7 + 2 * (1 - t) * t * 20 + t * t * 28;
      const qy = (t: number): number => (1 - t) * (1 - t) * 25 + 2 * (1 - t) * t * 21 + t * t * 5;

      ctx.lineCap = 'round';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(7, 25);
      ctx.quadraticCurveTo(20, 21, 28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(7, 24.6);
      ctx.quadraticCurveTo(20, 20.6, 28, 5);
      ctx.stroke();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(7.5, 24);
      ctx.quadraticCurveTo(20, 20, 27.8, 5);
      ctx.stroke();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(8.5, 23.4);
      ctx.quadraticCurveTo(19.5, 19.4, 27.4, 5);
      ctx.stroke();

      // Serrated antlion teeth bristling off the jaw's inner edge.
      for (let i = 0; i < 6; i += 1) {
        const t = 0.14 + i * 0.135;
        const bx = qx(t);
        const by = qy(t);
        const dx = 21;
        const dy = -20;
        const len = Math.hypot(dx, dy);
        const nx = -dy / len;
        const ny = dx / len;
        const halfW = 2.1;
        ctx.fillStyle = i % 2 === 0 ? '#f59e0b' : '#d97706';
        ctx.beginPath();
        ctx.moveTo(bx + nx * halfW, by + ny * halfW);
        ctx.lineTo(bx + nx * 5.2 + (dx / len) * 1.2, by + ny * 5.2 + (dy / len) * 1.2);
        ctx.lineTo(bx - nx * halfW, by - ny * halfW);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Dark chitin grip and flared mandible guard.
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(8, 24);
      ctx.stroke();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(8, 24);
      ctx.stroke();
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(4, 20);
      ctx.lineTo(9, 23);
      ctx.lineTo(5, 26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(3, 28, 3, 2);
      // Gold dust sparkles.
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(23, 7, 2, 2);
      ctx.fillRect(12, 16, 2, 2);
      ctx.fillRect(26, 15, 1, 1);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'blade_of_grass') {
      // Broad emerald-lime thorn greatsword with a glowing jungle leaf aura.
      const halo = ctx.createRadialGradient(17, 15, 2, 17, 15, 17);
      halo.addColorStop(0, 'rgba(236, 252, 203, 0.5)');
      halo.addColorStop(0.5, 'rgba(74, 222, 128, 0.24)');
      halo.addColorStop(1, 'rgba(21, 128, 61, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      ctx.lineCap = 'round';
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(8, 25);
      ctx.lineTo(28, 4);
      ctx.stroke();
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 6.4;
      ctx.beginPath();
      ctx.moveTo(8.4, 24.6);
      ctx.lineTo(28, 4);
      ctx.stroke();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(8.8, 24.2);
      ctx.lineTo(28, 4);
      ctx.stroke();
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(9.4, 23.6);
      ctx.lineTo(27.6, 4.4);
      ctx.stroke();
      ctx.strokeStyle = '#bef264';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(10, 23);
      ctx.lineTo(27.4, 4.8);
      ctx.stroke();

      // Thorn barbs sprouting from both blade edges.
      for (let i = 0; i < 4; i += 1) {
        const t = 0.2 + i * 0.2;
        const bx = 8 + 20 * t;
        const by = 25 - 21 * t;
        for (const side of [-1, 1]) {
          ctx.fillStyle = side < 0 ? '#4ade80' : '#15803d';
          ctx.beginPath();
          ctx.moveTo(bx - 2.2, by + side * 1.4);
          ctx.lineTo(bx + 1.6, by + side * 5.4);
          ctx.lineTo(bx + 2.2, by - side * 1.4);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Vine crossguard curling into leaves.
      ctx.strokeStyle = '#166534';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, 17);
      ctx.quadraticCurveTo(9, 21, 15, 26);
      ctx.stroke();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(4.5, 17.2);
      ctx.quadraticCurveTo(9, 20.8, 14.8, 25.8);
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(5.5, 16.5, 3.4, 1.7, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(13.5, 24.5, 3, 1.5, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bef264';
      ctx.fillRect(5, 15, 2, 1);
      ctx.fillRect(12, 23, 2, 1);

      // Wrapped root grip with a leaf pommel.
      ctx.strokeStyle = '#3f2a1c';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.lineTo(8, 24);
      ctx.stroke();
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i += 1) {
        const hx = 4.6 + i * 1.2;
        const hy = 27.4 - i * 1.2;
        ctx.beginPath();
        ctx.moveTo(hx - 1, hy + 0.6);
        ctx.lineTo(hx + 1, hy - 0.6);
        ctx.stroke();
      }
      ctx.fillStyle = '#65a30d';
      ctx.beginPath();
      ctx.ellipse(3.6, 29, 2.8, 1.6, 0.5, 0, Math.PI * 2);
      ctx.fill();

      // Drifting lime spore sparkles around the leaf aura.
      ctx.fillStyle = '#ecfccb';
      ctx.fillRect(7, 10, 2, 2);
      ctx.fillRect(23, 20, 2, 2);
      ctx.fillRect(18, 26, 1.4, 1.4);
      ctx.fillStyle = '#bef264';
      ctx.fillRect(12, 6, 1.4, 1.4);
      ctx.fillRect(27, 12, 1.4, 1.4);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'blood_tear') {
      const halo = ctx.createRadialGradient(16, 17, 2, 16, 17, 16);
      halo.addColorStop(0, 'rgba(251, 113, 133, 0.5)');
      halo.addColorStop(0.45, 'rgba(220, 38, 38, 0.26)');
      halo.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Faceted teardrop crystal silhouette.
      const drop = ctx.createLinearGradient(10, 5, 23, 28);
      drop.addColorStop(0, '#fda4af');
      drop.addColorStop(0.28, '#ef4444');
      drop.addColorStop(0.68, '#b91c1c');
      drop.addColorStop(1, '#4c0519');
      ctx.fillStyle = drop;
      ctx.beginPath();
      ctx.moveTo(16, 2.5);
      ctx.bezierCurveTo(21.5, 9.5, 26.5, 15.5, 26, 21);
      ctx.bezierCurveTo(25.5, 26.5, 21, 30, 16, 30);
      ctx.bezierCurveTo(11, 30, 6.5, 26.5, 6, 21);
      ctx.bezierCurveTo(5.5, 15.5, 10.5, 9.5, 16, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(76, 5, 25, 0.9)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Inner ruby core heat.
      const core = ctx.createRadialGradient(13.5, 20, 1, 14.5, 20, 8);
      core.addColorStop(0, 'rgba(254, 226, 226, 0.95)');
      core.addColorStop(0.35, 'rgba(248, 113, 113, 0.7)');
      core.addColorStop(1, 'rgba(153, 27, 27, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(14.5, 20, 8, 0, Math.PI * 2);
      ctx.fill();

      // Bright specular glint + secondary facet shine.
      ctx.fillStyle = '#ffe4e6';
      ctx.beginPath();
      ctx.ellipse(12.5, 18, 2.2, 5.2, -0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(12, 14, 1.6, 3);
      ctx.fillStyle = 'rgba(254, 205, 211, 0.8)';
      ctx.fillRect(20, 21, 1.4, 1.4);
      ctx.fillRect(22, 18, 1, 1);

      // Scarlet halo ring and tiny blood motes.
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(16, 17, 13.5, 14.5, 0.08, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(254, 202, 202, 0.9)';
      ctx.fillRect(5, 12, 1.4, 1.4);
      ctx.fillRect(26, 9, 1.2, 1.2);
      ctx.fillRect(24, 26, 1.4, 1.4);
      return canvas;
    }

    if (itemId === 'goblin_standard') {
      // Tattered purple war-banner with lime trim.
      const cloth = ctx.createLinearGradient(11, 5, 29, 22);
      cloth.addColorStop(0, '#7e22ce');
      cloth.addColorStop(0.52, '#581c87');
      cloth.addColorStop(1, '#3b0764');
      ctx.fillStyle = cloth;
      ctx.beginPath();
      ctx.moveTo(11, 5.5);
      ctx.lineTo(29.5, 6.5);
      ctx.lineTo(28.2, 12);
      ctx.lineTo(30, 15.5);
      ctx.lineTo(26.5, 15);
      ctx.lineTo(25, 20.5);
      ctx.lineTo(22, 18.5);
      ctx.lineTo(20, 22.5);
      ctx.lineTo(17.5, 18.5);
      ctx.lineTo(15, 21);
      ctx.lineTo(13.5, 16);
      ctx.lineTo(11, 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#a3e635';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Lime border stripes and battle-worn seam.
      ctx.fillStyle = 'rgba(163, 230, 53, 0.9)';
      ctx.fillRect(11.5, 6.2, 17, 1.2);
      ctx.fillStyle = 'rgba(77, 124, 15, 0.8)';
      ctx.fillRect(14, 8.2, 1.2, 8.5);
      ctx.fillRect(23, 8.2, 1, 6.5);

      // Skull / glowing-eye emblem.
      ctx.fillStyle = '#e5e7eb';
      ctx.beginPath();
      ctx.ellipse(20.5, 11.8, 3.7, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(18.4, 13.7, 4.2, 2.2);
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.arc(19.2, 11.4, 1.2, 0, Math.PI * 2);
      ctx.arc(21.8, 11.4, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bef264';
      ctx.fillRect(18.8, 11, 0.8, 0.8);
      ctx.fillRect(21.4, 11, 0.8, 0.8);
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(19.3, 14.3, 0.7, 1.2);
      ctx.fillRect(21, 14.3, 0.7, 1.2);

      // Dark wooden battle-spear shaft over the cloth.
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#3f2a1c';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(9, 30);
      ctx.lineTo(11.5, 4);
      ctx.stroke();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(9.6, 29.4);
      ctx.lineTo(11.9, 4.5);
      ctx.stroke();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(10.4, 28);
      ctx.lineTo(11.5, 8);
      ctx.stroke();

      // Forged spearhead and iron butt-spike.
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.moveTo(11.2, 1.2);
      ctx.lineTo(14.8, 5.6);
      ctx.lineTo(11.4, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d9f99d';
      ctx.beginPath();
      ctx.moveTo(11.2, 1.2);
      ctx.lineTo(12.6, 4.5);
      ctx.lineTo(11.4, 4.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#57534e';
      ctx.beginPath();
      ctx.moveTo(8, 30);
      ctx.lineTo(10, 27.2);
      ctx.lineTo(10.4, 30);
      ctx.closePath();
      ctx.fill();

      // Rope bindings and drifting banner sparks.
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(10.6, 9, 2.6, 0.8);
      ctx.fillRect(10.9, 12, 2.6, 0.8);
      ctx.fillRect(10.2, 25, 2.4, 0.8);
      ctx.fillStyle = 'rgba(217, 249, 157, 0.85)';
      ctx.fillRect(27, 9, 1.2, 1.2);
      ctx.fillRect(24, 17, 1, 1);
      return canvas;
    }

    if (itemId === 'martian_beacon') {
      // Radiating yellow-cyan radar rings.
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.ellipse(16, 17.5, 10 + i * 3, 3.4 + i * 1.3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(16, 16, 13, -Math.PI * 0.82, -Math.PI * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16, 16, 9.5, -Math.PI * 0.74, -Math.PI * 0.3);
      ctx.stroke();

      // Probe antenna with beacon bulb.
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(16, 9);
      ctx.lineTo(16, 3.5);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(16, 3, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15.6, 2.4, 0.7, 0.7);

      // Sleek metallic saucer hull.
      const hull = ctx.createLinearGradient(4, 12, 28, 24);
      hull.addColorStop(0, '#f1f5f9');
      hull.addColorStop(0.32, '#94a3b8');
      hull.addColorStop(0.62, '#475569');
      hull.addColorStop(1, '#0e7490');
      ctx.fillStyle = hull;
      ctx.beginPath();
      ctx.ellipse(16, 18, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Lower shadow rim and cyan underside strip.
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      ctx.ellipse(16, 20.4, 10, 2.4, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.8)';
      ctx.fillRect(8, 20.2, 16, 1);

      // Glass dome and glowing cyan core.
      const dome = ctx.createLinearGradient(16, 8, 16, 17);
      dome.addColorStop(0, '#ecfeff');
      dome.addColorStop(0.55, '#67e8f9');
      dome.addColorStop(1, '#0e7490');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(16, 15.8, 5.2, Math.PI, 0, false);
      ctx.lineTo(21.2, 18);
      ctx.lineTo(10.8, 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.arc(16, 17.6, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(16, 17.6, 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Yellow beacon dots around the hull.
      for (let i = 0; i < 5; i += 1) {
        const bx = 6.5 + i * 4.8;
        const by = 18 + Math.abs(i - 2) * 0.7;
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(bx, by, 1.4, 1.4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx + 0.3, by + 0.3, 0.6, 0.6);
      }
      return canvas;
    }

    if (itemId === 'vampire_knives') {
      const halo = ctx.createRadialGradient(16, 15, 1, 16, 15, 16);
      halo.addColorStop(0, 'rgba(254, 205, 211, 0.5)');
      halo.addColorStop(0.45, 'rgba(225, 29, 72, 0.28)');
      halo.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Fanned trio of curved crimson throwing daggers.
      for (let i = 0; i < 3; i += 1) {
        ctx.save();
        ctx.translate(16, 15.5);
        ctx.rotate((i - 1) * 0.6);
        const blade = ctx.createLinearGradient(-3, -15, 4, 2);
        blade.addColorStop(0, '#fecdd3');
        blade.addColorStop(0.32, '#f43f5e');
        blade.addColorStop(0.7, '#be123c');
        blade.addColorStop(1, '#4c0519');
        ctx.fillStyle = blade;
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.quadraticCurveTo(4.9, -9, 3.2, -1);
        ctx.lineTo(-0.2, 1.2);
        ctx.quadraticCurveTo(-2.7, -7.5, 0, -15);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#4c0519';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 228, 230, 0.9)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(0.3, -13.5);
        ctx.quadraticCurveTo(2.4, -8, 1.2, -2.5);
        ctx.stroke();

        // Ruby-blooded guard and wrapped grip.
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(-2.2, 0.6, 4.4, 1.4);
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(-1.3, 1.8, 2.6, 6.2);
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(-1.3, 2.6, 2.6, 0.7);
        ctx.fillRect(-1.3, 4.3, 2.6, 0.7);
        ctx.fillStyle = '#9f1239';
        ctx.beginPath();
        ctx.arc(0, 8.4, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Bloody ruby glints around the fan.
      ctx.fillStyle = '#ffe4e6';
      ctx.fillRect(8, 9, 1.6, 1.6);
      ctx.fillRect(23, 12, 1.5, 1.5);
      ctx.fillRect(14, 27, 1.2, 1.2);
      ctx.fillStyle = 'rgba(248, 113, 113, 0.85)';
      ctx.fillRect(20, 24, 1.8, 1.8);
      ctx.fillRect(4, 18, 1.4, 1.4);
      return canvas;
    }

    if (itemId === 'shadowflame_knife') {
      // Violet-magenta shadowflame shroud.
      const shroud = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
      shroud.addColorStop(0, 'rgba(232, 121, 249, 0.5)');
      shroud.addColorStop(0.45, 'rgba(147, 51, 234, 0.26)');
      shroud.addColorStop(1, 'rgba(59, 7, 100, 0)');
      ctx.fillStyle = shroud;
      ctx.fillRect(0, 0, 32, 32);

      // Flickering shadowflame wisps licking around the blade.
      for (let i = 0; i < 4; i += 1) {
        const wx = 8 + i * 4.6;
        const wy = 8 + (i % 2) * 2.4;
        const flame = ctx.createLinearGradient(wx, wy + 7, wx, wy - 4);
        flame.addColorStop(0, 'rgba(88, 28, 135, 0)');
        flame.addColorStop(0.45, 'rgba(168, 85, 247, 0.7)');
        flame.addColorStop(1, 'rgba(240, 171, 252, 0.9)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(wx - 2.3, wy + 7);
        ctx.quadraticCurveTo(wx - 3.8, wy + 1, wx + 0.6, wy - 5);
        ctx.quadraticCurveTo(wx + 1.4, wy - 1, wx + 2.8, wy + 7);
        ctx.closePath();
        ctx.fill();
      }

      // Wicked obsidian curved dagger.
      ctx.save();
      ctx.translate(15.5, 17);
      ctx.rotate(-0.52);
      const obsidian = ctx.createLinearGradient(-3, -14, 4, 2);
      obsidian.addColorStop(0, '#c084fc');
      obsidian.addColorStop(0.24, '#6b21a8');
      obsidian.addColorStop(0.58, '#2e1065');
      obsidian.addColorStop(1, '#09090b');
      ctx.fillStyle = obsidian;
      ctx.beginPath();
      ctx.moveTo(0, -14.5);
      ctx.quadraticCurveTo(5.2, -8.2, 3.4, 0.2);
      ctx.lineTo(-0.4, 1.8);
      ctx.quadraticCurveTo(-3.1, -7, 0, -14.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0.2, -13);
      ctx.quadraticCurveTo(3.4, -7, 2, -0.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 6, 5.2, -0.5, 1.9);
      ctx.stroke();

      // Obsidian guard, grip and pommel.
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(-2.5, 1.2, 5, 1.5);
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(-1.4, 2.5, 2.8, 6);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(-1.4, 3.2, 2.8, 0.6);
      ctx.fillRect(-1.4, 4.8, 2.8, 0.6);
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.arc(0, 9.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sparkling violet embers.
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(7, 12, 1.4, 1.4);
      ctx.fillRect(24, 9, 1.2, 1.2);
      ctx.fillRect(20, 25, 1.6, 1.6);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.8)';
      ctx.fillRect(5, 22, 1.4, 1.4);
      return canvas;
    }

    if (itemId === 'influx_waver') {
      const aura = ctx.createRadialGradient(16, 15, 2, 16, 15, 16);
      aura.addColorStop(0, 'rgba(236, 254, 255, 0.6)');
      aura.addColorStop(0.4, 'rgba(6, 182, 212, 0.32)');
      aura.addColorStop(1, 'rgba(8, 145, 178, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, 32, 32);

      // Futuristic plasma greatsword: layered teal-gold blade.
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(8, 27);
      ctx.lineTo(27, 4);
      ctx.stroke();
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(8.4, 26.6);
      ctx.lineTo(27, 4);
      ctx.stroke();
      ctx.strokeStyle = '#0e7490';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(8.8, 26.2);
      ctx.lineTo(26.8, 4.2);
      ctx.stroke();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2.9;
      ctx.beginPath();
      ctx.moveTo(9.2, 25.8);
      ctx.lineTo(26.6, 4.4);
      ctx.stroke();
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(9.6, 25.4);
      ctx.lineTo(26.3, 4.8);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(10.2, 24.8);
      ctx.lineTo(25.9, 5.4);
      ctx.stroke();

      // Gold energy facet along the cutting edge.
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(10.8, 23.6);
      ctx.lineTo(22.5, 9.6);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(18, 14, 2, 1);

      // Tech hilt, crossguard and pommel.
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(4, 18);
      ctx.lineTo(14, 28);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(4.4, 18.4);
      ctx.lineTo(13.6, 27.6);
      ctx.stroke();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(4, 29);
      ctx.lineTo(8.6, 24.4);
      ctx.stroke();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(4.2, 28.8);
      ctx.lineTo(8.4, 24.6);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(2.6, 28.4, 2.6, 2.2);

      // Electric plasma crackles and tip star.
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.9)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(12, 21);
      ctx.lineTo(16, 21);
      ctx.lineTo(14, 18);
      ctx.lineTo(20, 17);
      ctx.stroke();
      const tipStar = ctx.createRadialGradient(27, 4, 0, 27, 4, 4);
      tipStar.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      tipStar.addColorStop(0.5, 'rgba(165, 243, 252, 0.6)');
      tipStar.addColorStop(1, 'rgba(6, 182, 212, 0)');
      ctx.fillStyle = tipStar;
      ctx.fillRect(21, 0, 11, 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(26, 3, 1.6, 1.6);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(14, 9, 1.2, 1.2);
      ctx.fillRect(23, 22, 1.4, 1.4);
      ctx.lineCap = 'butt';
      return canvas;
    }

    if (itemId === 'cosmic_car_key') {
      // Cool cyan-silver key fob halo.
      const glow = ctx.createRadialGradient(16, 17, 2, 16, 17, 16);
      glow.addColorStop(0, 'rgba(236, 254, 255, 0.55)');
      glow.addColorStop(0.45, 'rgba(34, 211, 238, 0.28)');
      glow.addColorStop(1, 'rgba(8, 145, 178, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);

      // Keychain ring with a small linking loop.
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(23.5, 6.5, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(23.5, 6.5, 3.2, -1.2, 1.3);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(21.4, 9.2);
      ctx.lineTo(19.2, 12.4);
      ctx.stroke();

      // Miniature UFO saucer body.
      const body = ctx.createLinearGradient(4, 12, 28, 23);
      body.addColorStop(0, '#f8fafc');
      body.addColorStop(0.3, '#bae6fd');
      body.addColorStop(0.58, '#22d3ee');
      body.addColorStop(0.82, '#0e7490');
      body.addColorStop(1, '#164e63');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(15, 17.5, 12, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = 'rgba(8, 51, 68, 0.9)';
      ctx.beginPath();
      ctx.ellipse(15, 20, 8.8, 2.2, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(165, 243, 252, 0.9)';
      ctx.fillRect(7.5, 19.6, 15, 0.9);

      // Cockpit dome and cyan core.
      const dome = ctx.createLinearGradient(15, 9, 15, 17);
      dome.addColorStop(0, '#ffffff');
      dome.addColorStop(0.5, '#a5f3fc');
      dome.addColorStop(1, '#0891b2');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(15, 15.8, 4.6, Math.PI, 0, false);
      ctx.lineTo(19.6, 17.5);
      ctx.lineTo(10.4, 17.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.fillStyle = '#ecfeff';
      ctx.beginPath();
      ctx.arc(15, 17.2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(15, 17.2, 1.1, 0, Math.PI * 2);
      ctx.fill();

      // Glowing yellow beacon dots around the rim.
      for (let i = 0; i < 5; i += 1) {
        const bx = 5.5 + i * 4.7;
        const by = 17.4 + Math.abs(i - 2) * 0.6;
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx, by, 1.5, 1.5);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(bx + 0.3, by + 0.3, 0.7, 0.7);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(13.8, 6.8, 1.4, 1.4);
      ctx.fillStyle = 'rgba(165, 243, 252, 0.9)';
      ctx.fillRect(27, 15, 1.2, 1.2);
      ctx.fillRect(4, 20, 1.2, 1.2);
      return canvas;
    }

    // Excalibur: gleaming gold/white holy greatsword
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(8, 24);
    ctx.lineTo(28, 4);
    ctx.stroke();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(9, 23);
    ctx.lineTo(27, 5);
    ctx.stroke();
    ctx.strokeStyle = '#fefce8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(11, 21);
    ctx.lineTo(27, 5);
    ctx.stroke();
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(5, 16);
    ctx.lineTo(16, 27);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(9, 20, 3, 3);
    return canvas;
  }

  /**
   * 32x32 v1.8.0 HD icons for gold gear, cave gems, glowing mushrooms, the
   * Spelunker potion, cobwebs and the miner's helmet / silk cloak.
   */
  /**
   * Crisp 16x16 pixel-art icons for the v2.9.0 underground biome blocks, the
   * Soul of Night and the Cursed Flames spell line.
   */
  private paintV290ItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'hardened_sandstone' &&
      itemId !== 'frozen_ice_brick' &&
      itemId !== 'hive_block' &&
      itemId !== 'cursed_ebonstone' &&
      itemId !== 'soul_of_night' &&
      itemId !== 'cursed_flame' &&
      itemId !== 'cursed_flames_tome'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas();

    if (itemId === 'hardened_sandstone') {
      ctx.fillStyle = '#5e3619';
      ctx.fillRect(1, 3, 14, 11);
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#b67b42';
      ctx.fillRect(2, 3, 12, 10);
      ctx.fillStyle = '#8f592a';
      ctx.fillRect(2, 6, 12, 2);
      ctx.fillRect(2, 10, 12, 2);
      ctx.fillStyle = '#c08850';
      ctx.fillRect(2, 3, 12, 1);
      ctx.fillRect(3, 9, 10, 1);
      ctx.fillStyle = '#5e3619';
      ctx.fillRect(2, 7, 12, 1);
      ctx.fillRect(2, 11, 12, 1);
      // Pale fossil bone / shell flecks.
      ctx.fillStyle = '#e4c394';
      ctx.fillRect(4, 4, 3, 1);
      ctx.fillRect(6, 3, 1, 2);
      ctx.fillRect(9, 8, 2, 1);
      ctx.fillRect(10, 7, 1, 1);
      ctx.fillRect(5, 9, 1, 1);
      ctx.fillRect(12, 4, 1, 1);
      px(ctx, 8, 12, '#f2d8ab');
      return canvas;
    }

    if (itemId === 'frozen_ice_brick') {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(2, 3, 12, 10);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(2, 3, 6, 4);
      ctx.fillRect(9, 8, 5, 4);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(8, 3, 1, 10);
      ctx.fillRect(2, 7, 12, 1);
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(3, 4, 4, 1);
      ctx.fillRect(10, 9, 3, 1);
      // Crisp diagonal specular glints.
      const glints: ReadonlyArray<readonly [number, number]> = [
        [3, 8], [4, 7], [5, 6],
        [9, 12], [10, 11], [11, 10],
        [12, 5], [13, 4],
      ];
      for (const [gx, gy] of glints) {
        px(ctx, gx, gy, '#e0f2fe');
      }
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(3, 5, 2, 1);
      ctx.fillRect(10, 10, 2, 1);
      px(ctx, 7, 4, '#ffffff');
      return canvas;
    }

    if (itemId === 'hive_block') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(2, 3, 12, 10);
      const cells: ReadonlyArray<readonly [number, number]> = [
        [5, 5], [11, 5], [3, 10], [8, 10], [13, 10],
      ];
      for (const [hx, hy] of cells) {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(hx, hy - 2, 2, 1);
        ctx.fillRect(hx - 1, hy - 1, 4, 2);
        ctx.fillRect(hx, hy + 1, 2, 1);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(hx, hy - 1, 2, 2);
        ctx.fillStyle = '#fbbf24';
        px(ctx, hx, hy - 1, '#fbbf24');
        px(ctx, hx - 1, hy, '#fbbf24');
      }
      ctx.fillStyle = '#fbbf24';
      px(ctx, 8, 4, '#fbbf24');
      px(ctx, 8, 5, '#fbbf24');
      px(ctx, 15, 8, '#fde68a');
      px(ctx, 1, 13, '#fde68a');
      px(ctx, 6, 13, '#fde68a');
      return canvas;
    }

    if (itemId === 'cursed_ebonstone') {
      ctx.fillStyle = '#140b24';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#241738';
      ctx.fillRect(2, 3, 12, 10);
      ctx.fillStyle = '#3b2a54';
      ctx.fillRect(3, 4, 5, 3);
      ctx.fillRect(8, 8, 5, 3);
      ctx.fillRect(3, 10, 4, 2);
      ctx.fillStyle = '#140b24';
      ctx.fillRect(8, 4, 4, 2);
      ctx.fillRect(3, 8, 3, 1);
      // Neon cursed-flame fissures.
      const cracks: ReadonlyArray<readonly [number, number]> = [
        [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10],
        [4, 9], [5, 10], [6, 11], [11, 5], [12, 6], [13, 7],
      ];
      for (const [cx, cy] of cracks) {
        px(ctx, cx, cy, '#84cc16');
      }
      ctx.fillStyle = '#bef264';
      px(ctx, 6, 6, '#bef264');
      px(ctx, 9, 9, '#bef264');
      px(ctx, 5, 10, '#bef264');
      px(ctx, 12, 6, '#bef264');
      ctx.fillStyle = 'rgba(132, 204, 22, 0.14)';
      ctx.fillRect(1, 2, 14, 12);
      return canvas;
    }

    if (itemId === 'soul_of_night') {
      // Swirling violet soul orb with a wispy tail.
      ctx.fillStyle = 'rgba(139, 92, 246, 0.18)';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillRect(5, 11, 6, 1);
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(5, 5, 6, 5);
      ctx.fillRect(4, 6, 8, 3);
      ctx.fillStyle = '#a78bfa';
      ctx.fillRect(6, 5, 3, 3);
      ctx.fillRect(5, 7, 2, 2);
      ctx.fillStyle = '#ddd6fe';
      ctx.fillRect(7, 6, 2, 2);
      px(ctx, 6, 5, '#f5f3ff');
      // Swirling tail and orbiting soul motes.
      ctx.fillStyle = '#8b5cf6';
      ctx.fillRect(10, 11, 2, 2);
      ctx.fillRect(11, 12, 1, 1);
      px(ctx, 2, 4, '#c4b5fd');
      px(ctx, 13, 3, '#c4b5fd');
      px(ctx, 3, 10, '#a78bfa');
      px(ctx, 12, 13, '#7c3aed');
      return canvas;
    }

    if (itemId === 'cursed_flame') {
      // Vivid neon-green flame cluster.
      ctx.fillStyle = '#14532d';
      ctx.fillRect(4, 7, 3, 6);
      ctx.fillRect(8, 5, 3, 8);
      ctx.fillRect(11, 9, 2, 4);
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(5, 5, 2, 7);
      ctx.fillRect(8, 3, 3, 9);
      ctx.fillRect(11, 7, 2, 5);
      ctx.fillRect(3, 9, 3, 3);
      ctx.fillStyle = '#bef264';
      ctx.fillRect(5, 6, 2, 5);
      ctx.fillRect(9, 4, 1, 6);
      ctx.fillRect(11, 8, 1, 3);
      ctx.fillStyle = '#ecfccb';
      px(ctx, 5, 8, '#ecfccb');
      px(ctx, 9, 6, '#ecfccb');
      px(ctx, 6, 4, '#bef264');
      px(ctx, 10, 2, '#bef264');
      ctx.fillStyle = 'rgba(132, 204, 22, 0.16)';
      ctx.fillRect(2, 1, 12, 13);
      return canvas;
    }

    // Cursed Flames tome: dark purple spellbook with a glowing green emblem.
    ctx.fillStyle = '#241738';
    ctx.fillRect(2, 2, 13, 13);
    ctx.fillStyle = '#3b2a54';
    ctx.fillRect(3, 3, 11, 11);
    ctx.fillStyle = '#4c1d95';
    ctx.fillRect(3, 3, 10, 2);
    ctx.fillRect(3, 12, 10, 2);
    ctx.fillStyle = '#140b24';
    ctx.fillRect(2, 2, 2, 13);
    for (let y = 4; y < 14; y += 2) {
      ctx.fillStyle = '#e4c394';
      ctx.fillRect(2, y, 1, 1);
    }
    // Green cursed-flame emblem.
    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(6, 6, 4, 5);
    ctx.fillStyle = '#84cc16';
    ctx.fillRect(7, 5, 2, 5);
    ctx.fillRect(5, 8, 7, 2);
    ctx.fillStyle = '#bef264';
    ctx.fillRect(7, 7, 2, 3);
    px(ctx, 8, 5, '#ecfccb');
    px(ctx, 10, 6, '#bef264');
    ctx.fillStyle = 'rgba(132, 204, 22, 0.12)';
    ctx.fillRect(4, 4, 10, 9);
    return canvas;
  }

  /**
   * Crisp 16x16 pixel-art icons for the nine v2.11.0 event drops: the Solar
   * Tablet, Pirate Map, Pumpkin Medallion, Naughty Present and the five event
   * weapons. Each icon is hand-placed on the 16x16 grid so it stays razor sharp
   * when the HUD blits it without smoothing.
   */
  private paintV2110EventItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'solar_tablet' &&
      itemId !== 'pirate_map' &&
      itemId !== 'pumpkin_medallion' &&
      itemId !== 'naughty_present' &&
      itemId !== 'broken_hero_sword' &&
      itemId !== 'death_sickle' &&
      itemId !== 'cutlass' &&
      itemId !== 'horseman_blade' &&
      itemId !== 'blizzard_staff'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas();

    if (itemId === 'solar_tablet') {
      // Carved warm-brown stone tablet with a beveled frame.
      ctx.fillStyle = '#3b2412';
      ctx.fillRect(2, 1, 12, 14);
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(3, 2, 10, 12);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(3, 2, 10, 1);
      ctx.fillRect(3, 2, 1, 12);
      ctx.fillStyle = '#4a2c14';
      ctx.fillRect(4, 13, 9, 1);
      ctx.fillRect(12, 3, 1, 11);
      px(ctx, 3, 1, '#8b5a2b');
      px(ctx, 14, 1, '#3b2412');
      px(ctx, 14, 14, '#2a1608');
      px(ctx, 2, 14, '#2a1608');

      // Engraved eclipse socket: dark carbon disk inside a gold corona ring.
      ctx.fillStyle = '#2a1608';
      ctx.fillRect(5, 4, 6, 8);
      ctx.fillRect(4, 5, 8, 6);
      const corona: ReadonlyArray<readonly [number, number]> = [
        [8, 2], [8, 3], [3, 8], [2, 8], [13, 8], [12, 8],
        [5, 3], [4, 4], [11, 3], [12, 4],
        [4, 12], [5, 13], [12, 12], [11, 13],
      ];
      for (const [sx, sy] of corona) {
        px(ctx, sx, sy, '#f59e0b');
      }
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(5, 5, 6, 6);
      ctx.fillRect(4, 6, 8, 4);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(5, 5, 5, 1);
      ctx.fillRect(5, 5, 1, 5);
      // Eclipsed core with a thin glowing crescent on the right limb.
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(6, 6, 5, 5);
      ctx.fillRect(5, 7, 6, 3);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(10, 6, 1, 5);
      px(ctx, 11, 8, '#fde68a');
      px(ctx, 9, 5, '#fbbf24');
      px(ctx, 8, 6, '#7c2d12');
      px(ctx, 7, 8, '#0c0a09');
      return canvas;
    }

    if (itemId === 'pirate_map') {
      // Vertical parchment scroll with chipped, curled roll ends.
      ctx.fillStyle = '#a87b4a';
      ctx.fillRect(2, 1, 2, 2);
      ctx.fillRect(12, 1, 2, 2);
      ctx.fillRect(2, 13, 2, 2);
      ctx.fillRect(12, 13, 2, 2);
      ctx.fillStyle = '#d6b87a';
      ctx.fillRect(3, 1, 10, 2);
      ctx.fillRect(2, 3, 12, 10);
      ctx.fillRect(3, 12, 10, 2);
      ctx.fillStyle = '#f5e3b3';
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = '#b08a55';
      ctx.fillRect(3, 3, 1, 10);
      ctx.fillRect(12, 3, 1, 10);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(4, 1, 7, 1);
      ctx.fillRect(4, 12, 7, 1);

      // Dotted route and a bold crimson X over the treasure spot.
      const trail: ReadonlyArray<readonly [number, number]> = [
        [5, 5], [6, 6], [7, 6], [8, 6], [9, 7], [10, 8],
      ];
      for (const [tx, ty] of trail) {
        px(ctx, tx, ty, '#8b5e34');
      }
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(8, 5, 1, 1);
      ctx.fillRect(10, 5, 1, 1);
      ctx.fillRect(7, 6, 1, 1);
      ctx.fillRect(11, 6, 1, 1);
      ctx.fillRect(6, 7, 1, 1);
      ctx.fillRect(12, 7, 1, 1);
      ctx.fillRect(7, 8, 1, 1);
      ctx.fillRect(11, 8, 1, 1);
      ctx.fillRect(8, 9, 1, 1);
      ctx.fillRect(10, 9, 1, 1);
      ctx.fillRect(9, 7, 1, 1);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(8, 5, 1, 1);
      ctx.fillRect(9, 6, 1, 1);
      ctx.fillRect(10, 7, 1, 1);
      ctx.fillRect(11, 8, 1, 1);
      ctx.fillRect(10, 5, 1, 1);
      ctx.fillRect(9, 6, 1, 1);
      ctx.fillRect(8, 7, 1, 1);
      ctx.fillRect(7, 8, 1, 1);
      // Gold compass seal anchoring the chart's lower-left corner.
      ctx.fillStyle = '#b45309';
      ctx.fillRect(3, 9, 4, 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(3, 9, 3, 3);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(3, 9, 2, 1);
      ctx.fillStyle = '#7c2d12';
      px(ctx, 4, 10, '#7c2d12');
      px(ctx, 5, 11, '#7c2d12');
      ctx.fillStyle = '#f8fafc';
      px(ctx, 5, 10, '#f8fafc');
      px(ctx, 6, 12, '#f59e0b');
      return canvas;
    }

    if (itemId === 'pumpkin_medallion') {
      // Gold chain loop, then the ornate medallion disc.
      ctx.fillStyle = '#b45309';
      ctx.fillRect(7, 0, 2, 2);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(7, 0, 1, 1);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(5, 2, 6, 1);
      ctx.fillRect(3, 3, 10, 1);
      ctx.fillRect(2, 4, 12, 1);
      ctx.fillRect(2, 5, 12, 7);
      ctx.fillRect(3, 12, 10, 1);
      ctx.fillRect(4, 13, 8, 1);
      ctx.fillRect(5, 14, 6, 1);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(4, 3, 8, 1);
      ctx.fillRect(3, 4, 10, 1);
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillRect(4, 11, 8, 1);
      ctx.fillRect(5, 12, 6, 1);
      ctx.fillRect(6, 13, 4, 1);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 5, 4, 1);
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillRect(4, 7, 8, 3);
      ctx.fillRect(5, 10, 6, 1);
      ctx.fillRect(6, 11, 4, 1);
      // Glowing pumpkin inset.
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(6, 6, 4, 5);
      ctx.fillRect(5, 7, 6, 3);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(6, 6, 4, 2);
      ctx.fillStyle = '#7c2d12';
      px(ctx, 6, 8, '#7c2d12');
      px(ctx, 9, 8, '#7c2d12');
      px(ctx, 7, 10, '#7c2d12');
      px(ctx, 8, 10, '#7c2d12');
      px(ctx, 7, 9, '#7c2d12');
      px(ctx, 9, 9, '#7c2d12');
      px(ctx, 8, 7, '#fde68a');
      px(ctx, 5, 11, '#fde68a');
      px(ctx, 10, 11, '#fbbf24');
      return canvas;
    }

    if (itemId === 'naughty_present') {
      // Vivid ice-blue wrapped gift with a bright silver-red ribbon.
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(1, 5, 14, 10);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(2, 6, 12, 8);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(2, 6, 12, 1);
      ctx.fillRect(2, 6, 1, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(12, 7, 1, 7);
      // Lid and ribbon.
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(1, 3, 14, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(2, 3, 12, 1);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(7, 3, 2, 11);
      ctx.fillRect(2, 8, 12, 2);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(7, 3, 1, 11);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(8, 3, 1, 11);
      ctx.fillRect(2, 8, 12, 1);
      // Silver-red bow loops with an icy glint.
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(4, 1, 3, 3);
      ctx.fillRect(9, 1, 3, 3);
      ctx.fillRect(7, 2, 2, 2);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(4, 1, 2, 1);
      ctx.fillRect(9, 1, 2, 1);
      ctx.fillStyle = '#e2e8f0';
      px(ctx, 5, 2, '#e2e8f0');
      px(ctx, 10, 2, '#e2e8f0');
      px(ctx, 7, 3, '#e2e8f0');
      px(ctx, 13, 4, '#f0f9ff');
      px(ctx, 3, 14, '#bae6fd');
      return canvas;
    }

    if (itemId === 'broken_hero_sword') {
      // Vertical ancient broadsword: cracked dark steel blade, bronze guard.
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 2, 5, 8);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(7, 2, 2, 8);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(7, 2, 1, 7);
      ctx.fillStyle = '#475569';
      ctx.fillRect(9, 3, 1, 6);
      // Jagged broken crown.
      px(ctx, 7, 1, '#94a3b8');
      px(ctx, 8, 0, '#cbd5e1');
      px(ctx, 9, 1, '#475569');
      px(ctx, 6, 2, '#1e293b');
      px(ctx, 10, 2, '#334155');
      // Emerald fracture glowing through the snapped blade.
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(5, 4, 7, 3);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(6, 5, 5, 1);
      px(ctx, 7, 4, '#6ee7b7');
      px(ctx, 9, 6, '#34d399');
      ctx.fillStyle = '#a7f3d0';
      px(ctx, 8, 5, '#a7f3d0');
      px(ctx, 7, 6, '#6ee7b7');
      // Bronze crossguard, leather grip and pommel.
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 10, 9, 2);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(4, 10, 9, 1);
      px(ctx, 3, 10, '#f59e0b');
      px(ctx, 13, 10, '#f59e0b');
      px(ctx, 4, 11, '#92400e');
      px(ctx, 12, 11, '#92400e');
      ctx.fillStyle = '#3f2a1a';
      ctx.fillRect(7, 12, 2, 3);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(7, 12, 2, 1);
      ctx.fillRect(7, 13, 2, 1);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(6, 15, 4, 1);
      return canvas;
    }

    if (itemId === 'death_sickle') {
      // Wicked violet crescent blade sweeping down to the left.
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(7, 2, 3, 1);
      ctx.fillRect(5, 3, 5, 1);
      ctx.fillRect(3, 4, 6, 1);
      ctx.fillRect(2, 5, 4, 1);
      ctx.fillRect(1, 6, 3, 1);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(8, 2, 1, 1);
      ctx.fillRect(6, 3, 2, 1);
      ctx.fillRect(4, 4, 2, 1);
      ctx.fillRect(3, 5, 1, 1);
      // Glowing lilac cutting edge.
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(1, 6, 3, 1);
      ctx.fillRect(2, 5, 2, 1);
      ctx.fillRect(4, 4, 2, 1);
      ctx.fillRect(6, 3, 2, 1);
      ctx.fillRect(8, 2, 1, 1);
      ctx.fillStyle = '#e9d5ff';
      px(ctx, 2, 6, '#e9d5ff');
      px(ctx, 5, 4, '#e9d5ff');
      px(ctx, 8, 2, '#e9d5ff');
      // Curved dark handle with violet wraps and a ring pommel.
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(9, 3, 2, 2);
      ctx.fillRect(10, 5, 2, 2);
      ctx.fillRect(11, 7, 2, 2);
      ctx.fillRect(12, 9, 2, 2);
      ctx.fillRect(12, 11, 2, 3);
      ctx.fillStyle = '#7c3aed';
      px(ctx, 10, 4, '#7c3aed');
      px(ctx, 11, 6, '#7c3aed');
      px(ctx, 12, 8, '#7c3aed');
      px(ctx, 13, 10, '#7c3aed');
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(12, 13, 3, 2);
      ctx.fillStyle = '#1e1b4b';
      px(ctx, 13, 13, '#1e1b4b');
      px(ctx, 12, 14, '#1e1b4b');
      return canvas;
    }

    if (itemId === 'cutlass') {
      // Gleaming curved silver saber rising to the upper right.
      for (let i = 0; i < 7; i += 1) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(5 + i, 12 - i, 2, 2);
      }
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(6 + i, 12 - i, 1, 1);
      }
      ctx.fillStyle = '#f1f5f9';
      for (let i = 0; i < 5; i += 1) {
        ctx.fillRect(6 + i, 11 - i, 1, 1);
      }
      // Upward hooked tip.
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(12, 5, 2, 2);
      ctx.fillRect(13, 3, 2, 2);
      ctx.fillRect(12, 2, 2, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(13, 4, 1, 1);
      px(ctx, 11, 6, '#64748b');
      px(ctx, 14, 2, '#f8fafc');
      // Ornate golden crossguard and knuckle bow.
      ctx.fillStyle = '#b45309';
      ctx.fillRect(4, 10, 4, 2);
      ctx.fillRect(3, 11, 2, 2);
      ctx.fillRect(4, 12, 2, 2);
      ctx.fillRect(5, 13, 2, 2);
      ctx.fillRect(6, 14, 2, 1);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(4, 10, 3, 1);
      ctx.fillRect(3, 11, 1, 1);
      ctx.fillRect(4, 12, 1, 1);
      ctx.fillRect(5, 13, 1, 1);
      ctx.fillStyle = '#fbbf24';
      px(ctx, 4, 10, '#fbbf24');
      px(ctx, 3, 11, '#fbbf24');
      px(ctx, 5, 13, '#fbbf24');
      px(ctx, 6, 14, '#fbbf24');
      // Dark leather grip and pommel.
      ctx.fillStyle = '#78350f';
      ctx.fillRect(2, 13, 3, 2);
      ctx.fillRect(1, 14, 3, 2);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(2, 13, 1, 1);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 15, 2, 1);
      return canvas;
    }

    if (itemId === 'horseman_blade') {
      // Blazing black broadsword with a fiery edge and jack-o'-lantern pommel.
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(6, 2, 5, 9);
      ctx.fillRect(7, 1, 3, 1);
      ctx.fillStyle = '#292524';
      ctx.fillRect(7, 2, 3, 8);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(5, 3, 1, 7);
      ctx.fillRect(11, 3, 1, 7);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(4, 4, 1, 5);
      ctx.fillRect(12, 4, 1, 5);
      // Licking flame tongues.
      const flames: ReadonlyArray<readonly [number, number]> = [
        [4, 3], [4, 9], [5, 2], [11, 2], [12, 3], [12, 9], [7, 0], [9, 0],
      ];
      for (const [fx, fy] of flames) {
        px(ctx, fx, fy, '#fbbf24');
      }
      px(ctx, 6, 1, '#fde047');
      px(ctx, 10, 1, '#fde047');
      px(ctx, 5, 5, '#fde047');
      px(ctx, 11, 6, '#fde047');
      // Blackened crossguard with molten tips.
      ctx.fillStyle = '#44403c';
      ctx.fillRect(3, 11, 11, 2);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(3, 11, 2, 1);
      ctx.fillRect(12, 11, 2, 1);
      ctx.fillStyle = '#f97316';
      px(ctx, 2, 11, '#f97316');
      px(ctx, 13, 11, '#f97316');
      // Grip and glowing pumpkin pommel.
      ctx.fillStyle = '#292524';
      ctx.fillRect(7, 13, 3, 2);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(6, 15, 5, 1);
      ctx.fillRect(7, 14, 3, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(7, 14, 1, 1);
      ctx.fillStyle = '#1c1917';
      px(ctx, 7, 15, '#1c1917');
      px(ctx, 9, 15, '#1c1917');
      return canvas;
    }

    // Blizzard Staff: crystal-blue shaft crowned with a snowflake diamond.
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(7, 6, 3, 9);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, 6, 2, 8);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(7, 6, 1, 8);
    ctx.fillStyle = '#bae6fd';
    px(ctx, 8, 8, '#bae6fd');
    px(ctx, 7, 11, '#bae6fd');
    // Icy ferrule at the base.
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(6, 14, 4, 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, 14, 2, 1);
    // Snowflake diamond head.
    ctx.fillStyle = 'rgba(125, 211, 252, 0.20)';
    ctx.fillRect(3, 0, 11, 7);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(8, 1, 1, 1);
    ctx.fillRect(6, 2, 5, 1);
    ctx.fillRect(5, 3, 7, 1);
    ctx.fillRect(6, 4, 5, 1);
    ctx.fillRect(7, 5, 3, 1);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(7, 2, 3, 1);
    ctx.fillRect(6, 3, 5, 1);
    ctx.fillRect(7, 4, 3, 1);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(8, 2, 1, 3);
    px(ctx, 6, 2, '#bae6fd');
    px(ctx, 5, 3, '#bae6fd');
    px(ctx, 10, 4, '#bae6fd');
    // Six-armed snowflake glints.
    const arms: ReadonlyArray<readonly [number, number]> = [
      [8, 0], [3, 2], [4, 2], [12, 2], [13, 2],
      [3, 4], [13, 4], [5, 5], [11, 5], [8, 6],
    ];
    for (const [ax, ay] of arms) {
      px(ctx, ax, ay, '#f0f9ff');
    }
    px(ctx, 8, 3, '#ffffff');
    return canvas;
  }

  private paintV180ItemIcon(itemId: ItemId): HTMLCanvasElement | null {
    if (
      itemId !== 'gold_ore' &&
      itemId !== 'gem_crystal' &&
      itemId !== 'glowing_mushroom' &&
      itemId !== 'cobweb' &&
      itemId !== 'spelunker_potion' &&
      itemId !== 'gold_pickaxe' &&
      itemId !== 'gold_sword' &&
      itemId !== 'gold_armor' &&
      itemId !== 'gem_staff' &&
      itemId !== 'mining_helmet' &&
      itemId !== 'silk_cloak'
    ) {
      return null;
    }
    const { canvas, ctx } = createCanvas(32);

    if (itemId === 'gold_ore') {
      // Rough dark boulder studded with fat gold nuggets.
      const rock = ctx.createLinearGradient(4, 5, 28, 29);
      rock.addColorStop(0, '#64748b');
      rock.addColorStop(0.5, '#475569');
      rock.addColorStop(1, '#1e293b');
      ctx.fillStyle = rock;
      ctx.beginPath();
      ctx.moveTo(5, 24);
      ctx.lineTo(3, 15);
      ctx.lineTo(9, 6);
      ctx.lineTo(21, 4);
      ctx.lineTo(28, 12);
      ctx.lineTo(27, 23);
      ctx.lineTo(19, 29);
      ctx.lineTo(8, 29);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const nuggets: Array<[number, number, number]> = [
        [10, 12, 3.2],
        [19, 9, 2.6],
        [14, 20, 3.6],
        [23, 19, 2.2],
      ];
      for (const [nx, ny, radius] of nuggets) {
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(nx, ny, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(nx - 0.3, ny - 0.4, radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(nx - 0.7, ny - 0.8, radius * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(nx - 1.4, ny - 1.4, 1.1, 1.1);
      }
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(6, 17);
      ctx.lineTo(9, 14);
      ctx.moveTo(17, 25);
      ctx.lineTo(21, 23);
      ctx.stroke();
      drawIconSparkle(ctx, 25, 6, 3.2, '#fef9c3');
      drawIconSparkle(ctx, 6, 21, 2.1, '#fde68a');
      return canvas;
    }

    if (itemId === 'gem_crystal') {
      // Cyan crystal cluster with a cool inner glow.
      const halo = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
      halo.addColorStop(0, 'rgba(165, 243, 252, 0.55)');
      halo.addColorStop(0.5, 'rgba(34, 211, 238, 0.24)');
      halo.addColorStop(1, 'rgba(8, 145, 178, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      const shard = ctx.createLinearGradient(10, 3, 24, 29);
      shard.addColorStop(0, '#ecfeff');
      shard.addColorStop(0.35, '#67e8f9');
      shard.addColorStop(0.72, '#0891b2');
      shard.addColorStop(1, '#164e63');
      ctx.fillStyle = shard;
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.lineTo(21, 10);
      ctx.lineTo(19, 16);
      ctx.lineTo(24, 23);
      ctx.lineTo(16, 30);
      ctx.lineTo(11, 22);
      ctx.lineTo(10, 14);
      ctx.lineTo(12, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 254, 255, 0.75)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = 'rgba(236, 254, 255, 0.7)';
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.lineTo(21, 10);
      ctx.lineTo(16, 17);
      ctx.lineTo(12, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(8, 51, 68, 0.45)';
      ctx.beginPath();
      ctx.moveTo(21, 10);
      ctx.lineTo(24, 23);
      ctx.lineTo(16, 30);
      ctx.lineTo(16, 17);
      ctx.closePath();
      ctx.fill();

      // Small saturating side shards.
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(7, 16);
      ctx.lineTo(11, 12);
      ctx.lineTo(12, 22);
      ctx.lineTo(8, 25);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath();
      ctx.moveTo(24, 8);
      ctx.lineTo(28, 13);
      ctx.lineTo(25, 19);
      ctx.lineTo(22, 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 254, 255, 0.8)';
      ctx.beginPath();
      ctx.moveTo(16, 5);
      ctx.lineTo(16, 15);
      ctx.stroke();
      drawIconSparkle(ctx, 25, 5, 3, '#ecfeff');
      drawIconSparkle(ctx, 6, 12, 1.8, '#a5f3fc');
      return canvas;
    }

    if (itemId === 'glowing_mushroom') {
      // Bioluminescent blue mushroom with a soft cyan halo.
      const halo = ctx.createRadialGradient(16, 13, 2, 16, 13, 16);
      halo.addColorStop(0, 'rgba(56, 189, 248, 0.5)');
      halo.addColorStop(0.55, 'rgba(37, 99, 235, 0.2)');
      halo.addColorStop(1, 'rgba(30, 58, 138, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 32, 32);

      // Pale stem with a shaded right side.
      ctx.fillStyle = '#dbeafe';
      ctx.beginPath();
      ctx.moveTo(12, 18);
      ctx.lineTo(19, 18);
      ctx.lineTo(20, 27);
      ctx.quadraticCurveTo(16, 29, 12, 27);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(17, 19, 2, 8);
      ctx.fillStyle = '#bfdbfe';
      ctx.fillRect(13, 19, 2, 7);

      // Cap and bright spots.
      const cap = ctx.createLinearGradient(6, 5, 26, 19);
      cap.addColorStop(0, '#1e3a8a');
      cap.addColorStop(0.55, '#2563eb');
      cap.addColorStop(1, '#38bdf8');
      ctx.fillStyle = cap;
      ctx.beginPath();
      ctx.ellipse(16, 12, 11, 8, 0, Math.PI, 0, false);
      ctx.lineTo(27, 16);
      ctx.quadraticCurveTo(16, 21, 5, 16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.ellipse(12, 9, 2.4, 1.6, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(20, 11, 1.8, 1.2, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.ellipse(15, 7, 1.4, 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(8, 47, 73, 0.45)';
      ctx.fillRect(8, 15, 16, 1);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.5)';
      ctx.beginPath();
      ctx.moveTo(11, 15);
      ctx.lineTo(11, 19);
      ctx.moveTo(16, 16);
      ctx.lineTo(16, 19);
      ctx.moveTo(21, 15);
      ctx.lineTo(21, 19);
      ctx.stroke();

      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.fillRect(6, 4, 1.4, 1.4);
      ctx.fillRect(26, 8, 1.2, 1.2);
      ctx.fillRect(24, 22, 1.2, 1.2);
      drawIconSparkle(ctx, 25, 4, 2.4, '#e0f2fe');
      return canvas;
    }

    if (itemId === 'cobweb') {
      // Gossamer web with dew beads strung between the strands.
      const haze = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
      haze.addColorStop(0, 'rgba(226, 232, 240, 0.18)');
      haze.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, 32, 32);

      ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2 + 0.15;
        ctx.beginPath();
        ctx.moveTo(16, 16);
        ctx.lineTo(
          16 + Math.cos(angle) * 13.5,
          16 + Math.sin(angle) * 13.5,
        );
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.62)';
      for (let ring = 1; ring <= 3; ring += 1) {
        const radius = ring * 4.2;
        ctx.beginPath();
        for (let step = 0; step <= 16; step += 1) {
          const angle = (step / 16) * Math.PI * 2;
          const sag = 1 + Math.sin(angle * 4) * 0.12;
          const sx = 16 + Math.cos(angle) * radius * sag;
          const sy = 16 + Math.sin(angle) * radius * sag;
          if (step === 0) {
            ctx.moveTo(sx, sy);
          } else {
            ctx.lineTo(sx, sy);
          }
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(7, 9, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(24, 21, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.beginPath();
      ctx.arc(25, 8, 1, 0, Math.PI * 2);
      ctx.fill();
      drawIconSparkle(ctx, 16, 2, 2.4, '#f8fafc');
      return canvas;
    }

    if (itemId === 'spelunker_potion') {
      // Round glass flask filled with glowing golden Spelunker brew.
      const aura = ctx.createRadialGradient(16, 20, 1, 16, 20, 15);
      aura.addColorStop(0, 'rgba(253, 224, 71, 0.4)');
      aura.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, 32, 32);

      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(13, 4, 6, 3);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(13, 3, 6, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(14, 7, 4, 5);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.75)';
      ctx.fillRect(14, 7, 2, 5);

      const glass = ctx.createLinearGradient(6, 11, 26, 29);
      glass.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
      glass.addColorStop(1, 'rgba(125, 211, 252, 0.35)');
      ctx.fillStyle = glass;
      ctx.beginPath();
      ctx.arc(16, 20, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.arc(16, 20, 8.3, 0, Math.PI * 2);
      ctx.clip();
      const liquid = ctx.createLinearGradient(15, 13, 15, 28);
      liquid.addColorStop(0, '#fef08a');
      liquid.addColorStop(0.5, '#facc15');
      liquid.addColorStop(1, '#ca8a04');
      ctx.fillStyle = liquid;
      ctx.fillRect(7, 15, 18, 14);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fillRect(7, 14, 18, 1.2);
      ctx.fillStyle = 'rgba(255, 251, 235, 0.55)';
      ctx.beginPath();
      ctx.arc(12, 23, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(19, 19, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.ellipse(11, 16, 1.8, 3.4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(16, 20, 9.5, 0.15, Math.PI * 0.75);
      ctx.stroke();

      drawIconSparkle(ctx, 25, 9, 3, '#fef9c3');
      drawIconSparkle(ctx, 6, 22, 1.8, '#fde047');
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(24, 24, 1.4, 1.4);
      return canvas;
    }

    if (itemId === 'gold_pickaxe') {
      // Warm wooden haft.
      ctx.strokeStyle = '#7c4a21';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(9, 28);
      ctx.lineTo(21, 10);
      ctx.stroke();
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(10, 27);
      ctx.lineTo(21, 10);
      ctx.stroke();

      // Curved golden pick head.
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, 13);
      ctx.quadraticCurveTo(16, 2, 28, 13);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, 13);
      ctx.quadraticCurveTo(16, 3, 28, 13);
      ctx.stroke();
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(5, 11);
      ctx.quadraticCurveTo(16, 2, 27, 11);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(2, 10);
      ctx.lineTo(6, 10);
      ctx.lineTo(4, 17);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(30, 10);
      ctx.lineTo(26, 10);
      ctx.lineTo(28, 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(3, 9, 1.2, 1.2);
      ctx.fillRect(27, 9, 1.2, 1.2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(17, 5, 2, 2);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(12, 21, 4, 2);
      drawIconSparkle(ctx, 23, 4, 2.4, '#fef9c3');
      return canvas;
    }

    if (itemId === 'gold_sword') {
      // Broad golden blade with a bright cutting edge.
      const blade = ctx.createLinearGradient(9, 25, 27, 5);
      blade.addColorStop(0, '#a16207');
      blade.addColorStop(0.4, '#facc15');
      blade.addColorStop(0.75, '#fde047');
      blade.addColorStop(1, '#fefce8');
      ctx.fillStyle = blade;
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(23, 5);
      ctx.lineTo(28, 3);
      ctx.lineTo(26, 8);
      ctx.lineTo(11, 27);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.85)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.strokeStyle = '#fff7d6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(11, 22);
      ctx.lineTo(24, 6);
      ctx.stroke();

      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, 18);
      ctx.lineTo(16, 29);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(5, 19);
      ctx.lineTo(15, 28);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(5, 18);
      ctx.lineTo(14, 27);
      ctx.stroke();

      ctx.strokeStyle = '#7c4a21';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, 22);
      ctx.lineTo(2, 27);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(3, 27, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(10, 23, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(9.4, 22.4, 0.9, 0.9);
      drawIconSparkle(ctx, 26, 8, 2.6, '#fef9c3');
      return canvas;
    }

    if (itemId === 'gold_armor') {
      // Polished golden breastplate with a raised collar.
      const armor = ctx.createLinearGradient(4, 5, 28, 29);
      armor.addColorStop(0, '#fef9c3');
      armor.addColorStop(0.3, '#facc15');
      armor.addColorStop(0.7, '#d97706');
      armor.addColorStop(1, '#78350f');
      ctx.fillStyle = armor;
      ctx.beginPath();
      ctx.moveTo(10, 5);
      ctx.lineTo(4, 9);
      ctx.lineTo(5, 17);
      ctx.lineTo(8, 16);
      ctx.lineTo(7, 27);
      ctx.lineTo(16, 29);
      ctx.lineTo(25, 27);
      ctx.lineTo(24, 16);
      ctx.lineTo(27, 17);
      ctx.lineTo(28, 9);
      ctx.lineTo(22, 5);
      ctx.lineTo(16, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(120, 53, 15, 0.85)';
      ctx.beginPath();
      ctx.moveTo(12, 5);
      ctx.lineTo(16, 8);
      ctx.lineTo(20, 5);
      ctx.lineTo(19, 9);
      ctx.lineTo(16, 11);
      ctx.lineTo(13, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(9, 14);
      ctx.quadraticCurveTo(16, 19, 23, 14);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 25);
      ctx.quadraticCurveTo(16, 27, 24, 25);
      ctx.stroke();
      ctx.fillStyle = '#fff7d6';
      ctx.fillRect(7, 10, 2, 5);
      ctx.fillRect(11, 7, 2, 2);
      ctx.fillStyle = 'rgba(120, 53, 15, 0.7)';
      ctx.fillRect(14, 16, 4, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(16, 17, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(15.2, 16.2, 1, 1);
      drawIconSparkle(ctx, 25, 6, 2.4, '#fef9c3');
      return canvas;
    }

    if (itemId === 'gem_staff') {
      // Wooden staff crowned by a faceted floating gem.
      const glow = ctx.createRadialGradient(21, 10, 1, 21, 10, 14);
      glow.addColorStop(0, 'rgba(103, 232, 249, 0.5)');
      glow.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 32, 32);

      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 29);
      ctx.lineTo(18, 13);
      ctx.stroke();
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(9, 28);
      ctx.lineTo(18, 13);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(14, 17, 4, 2);
      ctx.fillRect(11, 23, 4, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(14, 17, 2, 1);
      ctx.fillStyle = '#7c4a21';
      ctx.fillRect(7, 28, 4, 2);

      // Gold prongs around the crystal.
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(17, 14);
      ctx.lineTo(15, 9);
      ctx.moveTo(19, 13);
      ctx.lineTo(22, 5);
      ctx.moveTo(21, 14);
      ctx.lineTo(27, 9);
      ctx.stroke();

      const gem = ctx.createLinearGradient(16, 2, 27, 17);
      gem.addColorStop(0, '#ecfeff');
      gem.addColorStop(0.4, '#67e8f9');
      gem.addColorStop(0.75, '#0891b2');
      gem.addColorStop(1, '#164e63');
      ctx.fillStyle = gem;
      ctx.beginPath();
      ctx.moveTo(21, 2);
      ctx.lineTo(27, 8);
      ctx.lineTo(24, 15);
      ctx.lineTo(18, 12);
      ctx.lineTo(17, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 254, 255, 0.9)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(236, 254, 255, 0.75)';
      ctx.beginPath();
      ctx.moveTo(21, 2);
      ctx.lineTo(27, 8);
      ctx.lineTo(21, 9);
      ctx.closePath();
      ctx.fill();
      drawIconSparkle(ctx, 28, 4, 2.6, '#ecfeff');
      return canvas;
    }

    if (itemId === 'mining_helmet') {
      // Brass helmet with a bright forward headlamp and a light cone.
      const beam = ctx.createLinearGradient(24, 18, 32, 18);
      beam.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(24, 15);
      ctx.lineTo(32, 8);
      ctx.lineTo(32, 28);
      ctx.lineTo(24, 21);
      ctx.closePath();
      ctx.fill();

      const brass = ctx.createLinearGradient(4, 6, 26, 28);
      brass.addColorStop(0, '#fef3c7');
      brass.addColorStop(0.3, '#fbbf24');
      brass.addColorStop(0.7, '#b45309');
      brass.addColorStop(1, '#78350f');
      ctx.fillStyle = brass;
      ctx.beginPath();
      ctx.moveTo(5, 19);
      ctx.quadraticCurveTo(5, 5, 16, 5);
      ctx.quadraticCurveTo(27, 5, 27, 19);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#b45309';
      ctx.fillRect(3, 19, 26, 4);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(4, 19, 24, 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(5, 18, 22, 1);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(3, 22, 26, 1);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(8, 8, 4, 2);
      ctx.fillRect(10, 6, 6, 1);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(14, 9, 8, 2);

      // Lamp housing and glowing lens.
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.arc(24, 18, 4, 0, Math.PI * 2);
      ctx.fill();
      const lamp = ctx.createRadialGradient(24, 18, 0.5, 24, 18, 3.4);
      lamp.addColorStop(0, '#fffbeb');
      lamp.addColorStop(0.5, '#fef08a');
      lamp.addColorStop(1, '#eab308');
      ctx.fillStyle = lamp;
      ctx.beginPath();
      ctx.arc(24, 18, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(23, 16.6, 1.2, 1.2);
      drawIconSparkle(ctx, 28, 12, 2.2, '#fef9c3');
      return canvas;
    }

    // Silk cloak: flowing silvery weave with a gem clasp.
    const cloak = ctx.createLinearGradient(5, 4, 27, 29);
    cloak.addColorStop(0, '#f8fafc');
    cloak.addColorStop(0.35, '#e2e8f0');
    cloak.addColorStop(0.7, '#cbd5e1');
    cloak.addColorStop(1, '#94a3b8');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(16, 3);
    ctx.lineTo(25, 8);
    ctx.lineTo(28, 27);
    ctx.lineTo(19, 24);
    ctx.lineTo(16, 29);
    ctx.lineTo(13, 24);
    ctx.lineTo(4, 27);
    ctx.lineTo(7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, 8);
    ctx.lineTo(13, 22);
    ctx.lineTo(9, 25);
    ctx.moveTo(16, 8);
    ctx.lineTo(19, 22);
    ctx.lineTo(23, 25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.quadraticCurveTo(8, 18, 6, 24);
    ctx.moveTo(22, 10);
    ctx.quadraticCurveTo(24, 18, 26, 24);
    ctx.stroke();

    // Woven collar and gem clasp.
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(10, 6);
    ctx.lineTo(16, 11);
    ctx.lineTo(22, 6);
    ctx.lineTo(20, 4);
    ctx.lineTo(16, 7);
    ctx.lineTo(12, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(16, 10, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(15.3, 9.3, 0.9, 0.9);
    drawIconSparkle(ctx, 25, 7, 2.2, '#ffffff');
    return canvas;
  }
}
