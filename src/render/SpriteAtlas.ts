import { ITEMS } from '../constants';
import { TileType } from '../types';
import type { ItemId } from '../types';

const SPRITE_SIZE = 16;

export type EntitySpriteKey =
  | 'player'
  | 'guide'
  | 'merchant'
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

const ENTITY_SPRITE_FILES: Record<EntitySpriteKey, string> = {
  player: 'entity_player.png',
  guide: 'entity_guide.png',
  merchant: 'entity_merchant.png',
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

function createCanvas(size = SPRITE_SIZE): CanvasPair {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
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

function paintDirtBase(ctx: CanvasRenderingContext2D, seed: number): void {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  noisyPixels(ctx, rng, ['#7a4c22', '#9d6834', '#6d411c', '#a7743f', '#5f3818'], 88);
  ctx.fillStyle = '#6d411c';
  ctx.fillRect(3, 5, 2, 2);
  ctx.fillRect(10, 11, 3, 2);
  ctx.fillStyle = '#a7743f';
  ctx.fillRect(11, 4, 2, 1);
  ctx.fillRect(4, 12, 2, 1);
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

export class SpriteAtlas {
  private readonly tileSprites: Map<TileType, HTMLCanvasElement> = new Map();
  private readonly crackSprites: HTMLCanvasElement[] = [];
  private readonly itemIcons: Map<ItemId, HTMLCanvasElement> = new Map();
  private readonly entitySprites: Map<EntitySpriteKey, HTMLImageElement> = new Map();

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
    ];
    for (const tile of tiles) {
      this.tileSprites.set(tile, this.paintTile(tile));
    }
    for (let stage = 0; stage < 4; stage += 1) {
      this.crackSprites.push(this.paintCrack(stage));
    }
    this.loadExternalSprites();
  }

  getEntitySprite(key: EntitySpriteKey): HTMLImageElement | null {
    const image = this.entitySprites.get(key);
    if (!image || !image.complete || image.naturalWidth <= 0) {
      return null;
    }
    return image;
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
        this.tileSprites.set(spec.tile, canvas);
        if (spec.itemId !== null) {
          // Block icons and world tiles share the freshly loaded canvas so
          // hotbar/inventory art updates together with the terrain.
          this.itemIcons.set(spec.itemId, canvas);
        }
      };
      image.src = './sprites/' + spec.file;
    }

    for (const key of ENTITY_SPRITE_KEYS) {
      const image = new Image();
      this.entitySprites.set(key, image);
      image.src = './sprites/' + ENTITY_SPRITE_FILES[key];
    }
  }

  private paintTile(tile: TileType): HTMLCanvasElement {
    const { canvas, ctx } = createCanvas();
    if (tile === TileType.Air) {
      return canvas;
    }
    if (tile === TileType.Grass) {
      const rng = mulberry32(17);
      ctx.fillStyle = '#7a4d25';
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      noisyPixels(ctx, rng, ['#6d411c', '#8b5a2b', '#9d6834', '#5f3818'], 70);
      for (let x = 0; x < SPRITE_SIZE; x += 1) {
        const depth = 3 + Math.floor(rng() * 3);
        ctx.fillStyle = '#4f8d3b';
        ctx.fillRect(x, 0, 1, depth);
        ctx.fillStyle = '#67ad4d';
        ctx.fillRect(x, 0, 1, Math.max(1, depth - 2));
        if (rng() > 0.62) {
          ctx.fillStyle = '#7cc45c';
          ctx.fillRect(x, 0, 1, 1);
        }
        if (rng() > 0.58) {
          ctx.fillStyle = '#3f7530';
          ctx.fillRect(x, depth, 1, 1);
        }
      }
      ctx.fillStyle = '#3a6729';
      ctx.fillRect(0, 5, SPRITE_SIZE, 1);
      return canvas;
    }
    if (tile === TileType.Dirt) {
      const rng = mulberry32(31);
      paintDirtBase(ctx, 31);
      ctx.fillStyle = '#b07c45';
      ctx.fillRect(6, 3, 3, 1);
      ctx.fillRect(12, 12, 2, 1);
      ctx.fillStyle = '#543216';
      ctx.fillRect(1, 9, 2, 2);
      ctx.fillRect(8, 14, 3, 1);
      if (rng() > 0.5) {
        ctx.fillStyle = '#8f98a4';
        px(ctx, 12, 6, '#8f98a4');
      }
      return canvas;
    }
    if (tile === TileType.Stone) {
      paintStoneBase(ctx, 47);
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
}
