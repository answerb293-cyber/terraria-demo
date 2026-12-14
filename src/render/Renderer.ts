import {
  HOTBAR_SIZE,
  ITEMS,
  PLAYER_REACH_TILES,
  SPACE_LAYER_MAX_Y,
  TILE_DEFS,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../constants';
import { TileSlope, TileType, WallType } from '../types';
import { TERRARIA_PALETTE } from './TerrariaPalette';
import type {
  BombEntity,
  BossState,
  ChunkStreamingStats,
  EnemyEntity,
  GameState,
  ItemId,
  KingSlimeState,
  NpcEntity,
  ProjectileEntity,
  SkeletronHandState,
  SkeletronState,
  TwinEyeState,
  TwinsBossState,
  WallOfFleshState,
  WorldData,
  WormSegment,
} from '../types';
import {
  ChunkManager,
  type ChunkEntry,
} from '../world/ChunkManager';
import { getDepthLayerLabel } from '../world/UndergroundGen';
import {
  drawCavernContactAO,
  drawCavernEnemy,
  drawSpelunkerHighlights,
  drawStratifiedCavernBackdrop,
} from './UndergroundVisuals';
import {
  drawAchievementToastsOverlay,
  drawPlayerV232Overlays,
  drawWorldGoreAndEntities,
} from './WorldEntitiesOverlayRenderer';
import {
  exposeGraphicsDebugHandle,
  getGraphicsSettings,
  subscribeGraphicsSettings,
  type GraphicsSettings,
} from './GraphicsSettings';
import {
  applyTileProceduralNoiseAndRoughness,
  applyWallProceduralNoiseAndRoughness,
  drawCoreObjectRimLight,
  drawEntityRimLight,
  drawRoughnessSpecularPass,
} from './SurfaceShader';
import {
  drawEntityGroundingAO,
  renderHeightFogLayer,
  renderScreenBloomAndAcesPost,
} from './PostProcess';
import { drawAmbientWorldParticles } from './AmbientEffects';
import { drawBiomeMob } from './BiomeMobsVisuals';
import {
  getExplorationPercent,
  isTileExplored,
} from '../systems/WorldMapSystem';
import { getPlayerDefense, hasAccessory } from '../systems/InventorySystem';
import { getVisualArmorItem } from '../systems/FurnitureAndVanitySystem';
import { drawSignatureWeapons } from '../systems/SignatureWeaponsSystem';
import {
  getTrackNeighborInfo,
  resolveShiftAutoTool,
} from '../systems/TraversalAndFeelSystem';
import { MAX_WING_FLIGHT_TIME } from '../systems/CombatSystem';
import {
  drawBrainOfCthulhu,
} from '../systems/CrimsonAndBrainSystem';
import { hasWire, isWiringTool } from '../systems/WiringSystem';
import {
  computeLayerOffset,
  computeParallaxWeights,
  getBiomeAtTile,
  getBiomeLabel,
  isUndergroundBiome,
  type ParallaxWeights,
} from './parallax';
import {
  computeRainOvercastFactor,
  drawWeatherOverlay,
  getEffectiveWeather,
  getWeatherLabel,
} from '../systems/WeatherSystem';
import {
  renderAtmosphericPostLighting,
  renderColoredLightBlooms,
  renderSmoothDynamicLightmap,
  type LightEmitterTile,
} from './DynamicLighting';
import {
  drawTerrariaPixelNpc,
  drawTerrariaPixelPlayer,
} from './TerrariaHumanoidSprites';
import { drawTerrariaPixelMob } from './TerrariaMobPixelSprites';
import { drawBossPixelSprite } from './TerrariaBossPixelArt';
import {
  drawEnhancedParticles,
  drawEnhancedProjectile,
  drawHeldWeaponAura,
  drawWeaponSwingVfx,
} from './WeaponVfx';
import {
  computeEaseOutSwingAngle,
  computeRecoilOffset,
  drawTerrariaSlashArcs,
  isAimedWeaponItem,
} from './WeaponCombatVfx';
import { drawGrappleHook } from '../systems/GrappleSystem';
import { drawRollingBoulders } from '../systems/TrapSystem';
import { drawFallingSands, getTileSlope } from '../systems/SandAndSlopeSystem';
import { drawDestroyerBoss, drawDestroyerBossBar } from '../systems/DestroyerSystem';
import {
  drawSkeletronPrime,
  drawSkeletronPrimeBossBar,
} from '../systems/SkeletronPrimeSystem';
import {
  drawMoonLord,
  drawMoonLordBossBar,
} from '../systems/MoonLordSystem';
import {
  drawQueenBee,
  drawQueenBeeBossBar,
} from '../systems/QueenBeeSystem';
import {
  drawPlantera,
  drawPlanteraBossBar,
} from '../systems/PlanteraSystem';
import {
  drawExtraBossBars,
  drawExtraBosses,
} from './ExtraBossesVisuals';
import { isAnyExtraBossActive } from '../systems/ExtraBossesSystem';
import {
  drawDryadBlessingAura,
  drawExtraNpc,
} from '../systems/TownNpcExtras';
import {
  drawRosterNpcSprite,
  getNpcNameplateStyle,
} from './TownNpcSprites';
import { drawSolarWings } from './ZenithVfx';
import { SpriteAtlas } from './SpriteAtlas';
import {
  drawTerrariaTileFraming,
  drawTerrariaTreeCanopies,
  drawTerrariaTreeTrunkTile,
} from './TerrariaVisuals';
import {
  drawMaterialSpecularGlints,
  drawSkyBirdsOverlay,
  drawSwayingFoliageAndLife,
  drawTileMaterialDetail,
} from './MaterialDetails';
import {
  computeEntitySubmersion,
  drawEntityUnderwaterTint,
  drawLitWaterBackdrop,
  drawLitWaterForeground,
} from './WaterVisuals';
import { resolveWorldHoverPrompt } from '../ui/HoverPrompt';
import {
  resolveSmartCursorTarget,
  type SmartCursorMode,
  type SmartCursorTarget,
} from '../systems/SmartCursorSystem';
import {
  drawInvasionEnemy,
  drawInvasionSkyEffect,
  drawUfoMount,
} from '../systems/InvasionSystem';
import { drawMinions } from '../systems/MinionSystem';
import { PYLON_META, drawPylons } from '../systems/PylonSystem';
import {
  drawHarpyEnemy,
  drawSkyIslandsShrines,
} from '../systems/SkyIslandSystem';
import {
  PILLAR_META,
  drawCelestialEnemy,
  drawLunarPillars,
  drawLunarSkyEffect,
} from '../systems/LunarPillarsSystem';

interface Star {
  x: number;
  y: number;
  size: number;
  phase: number;
}

interface WorldPassInfo {
  startTx: number;
  endTx: number;
  startTy: number;
  endTy: number;
  emitters: LightEmitterTile[];
}

const WALL_HALF_WIDTH = 34;

const SLIME_RAIN_COLORS = ['#38bdf8', '#4ade80', '#a855f7', '#f472b6', '#facc15'];

/** Tiny top-right mode dot on the smart-cursor target box. */
const SMART_CURSOR_MODE_COLORS: Record<SmartCursorMode, string> = {
  mine: '#facc15',
  place: '#2dd4bf',
  torch: '#fb923c',
  hammer: '#e879f9',
  wall: '#a78bfa',
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hexToRgb(hex: string): [number, number, number] {
  const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(hex);
  if (rgbMatch) {
    return [
      Number.parseInt(rgbMatch[1], 10),
      Number.parseInt(rgbMatch[2], 10),
      Number.parseInt(rgbMatch[3], 10),
    ];
  }
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mixColor(from: string, to: string, t: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const amount = clamp01(t);
  const r = Math.round(a[0] + (b[0] - a[0]) * amount);
  const g = Math.round(a[1] + (b[1] - a[1]) * amount);
  const bl = Math.round(a[2] + (b[2] - a[2]) * amount);
  return `rgb(${r}, ${g}, ${bl})`;
}

function rgba(color: string, alpha: number): string {
  const [r, g, b] = hexToRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha).toFixed(3)})`;
}

/** Cheap deterministic hash used by decorative silhouettes. */
function hash01(value: number): number {
  const raw = Math.sin(value * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

const TAU = Math.PI * 2;

/**
 * Traces the clip region for a hammered tile. Full blocks never call this:
 * Half keeps the lower 8px, while the two 45-degree slopes keep a triangle so
 * the baked sprite and its material detail are cut to the terrain topology.
 */
function traceTileSlopePath(
  ctx: CanvasRenderingContext2D,
  slope: TileSlope,
  px: number,
  py: number,
): void {
  if (slope === TileSlope.Half) {
    ctx.rect(px, py + TILE_SIZE * 0.5, TILE_SIZE, TILE_SIZE * 0.5);
    return;
  }
  if (slope === TileSlope.SlopeUpRight) {
    ctx.moveTo(px, py + TILE_SIZE);
    ctx.lineTo(px + TILE_SIZE, py);
    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
    ctx.closePath();
    return;
  }
  ctx.moveTo(px, py);
  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
  ctx.lineTo(px, py + TILE_SIZE);
  ctx.closePath();
}

/**
 * Crisp 1px dark seam plus a 1px inner highlight along a half block's top edge
 * or a slope's diagonal, giving hammered tiles the sharp 16-bit silhouette.
 */
function strokeTileSlopeEdges(
  ctx: CanvasRenderingContext2D,
  slope: TileSlope,
  px: number,
  py: number,
): void {
  if (slope === TileSlope.Full) {
    return;
  }
  ctx.save();
  if (slope === TileSlope.Half) {
    const top = py + TILE_SIZE * 0.5;
    ctx.fillStyle = 'rgba(18, 20, 28, 0.72)';
    ctx.fillRect(px, top, TILE_SIZE, 1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(px, top + 1, TILE_SIZE, 1);
    ctx.restore();
    return;
  }
  const upRight = slope === TileSlope.SlopeUpRight;
  // Pixel-stepped 1px seam instead of an antialiased stroke keeps the 45-degree
  // silhouette as crisp as a hand-authored Terraria tile.
  ctx.fillStyle = 'rgba(18, 20, 28, 0.72)';
  for (let i = 0; i < TILE_SIZE; i += 1) {
    const x = px + i;
    const y = upRight ? py + TILE_SIZE - 1 - i : py + i;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 1; i < TILE_SIZE - 1; i += 1) {
    const x = upRight ? px + i : px + i - 1;
    const y = upRight ? py + TILE_SIZE - i : py + i;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();
}

/** 7x6 crimson pixel heart: 0 transparent, 1 dark outline, 2 crimson fill. */
const PIXEL_HEART_ROWS = [
  '0110110',
  '1221221',
  '1222221',
  '0122210',
  '0012100',
  '0001000',
] as const;

/** 7x7 sapphire pixel star: 0 transparent, 1 sapphire fill, 2 icy core. */
const PIXEL_STAR_ROWS = [
  '0001000',
  '0011100',
  '0111110',
  '1122211',
  '0111110',
  '0011100',
  '0110110',
] as const;

/** Normalised far-mountain ridge height (0..~1) for a seamless period. */
function mountainProfile(phase: number, corruption: number): number {
  const forest =
    0.52 +
    0.18 * Math.sin(phase) +
    0.11 * Math.sin(phase * 2 + 1.2) +
    0.07 * Math.sin(phase * 3 + 0.6);
  const jagged =
    0.46 +
    0.34 * Math.pow(Math.abs(Math.sin(phase * 3 + 0.4)), 1.55) +
    0.12 * Math.sin(phase * 5 + 2.1);
  return Math.max(0.1, forest + (jagged - forest) * corruption);
}

/** Normalised gentle-hill profile (0..~1) for a seamless period. */
function hillProfile(phase: number): number {
  return (
    0.5 +
    0.18 * Math.sin(phase) +
    0.1 * Math.sin(phase * 2 + 0.9) +
    0.06 * Math.sin(phase * 3 + 2.3)
  );
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface NameplateBox {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Pure vertical lane packer for NPC nameplates. Boxes are sorted by their
 * horizontal anchor (then id) so clustered NPCs push later plates upward
 * instead of stacking unreadable text on top of each other.
 */
export function layoutNpcNameplates(
  boxes: NameplateBox[],
  laneStep = 16,
): NameplateBox[] {
  const placed: NameplateBox[] = boxes
    .map((box) => ({ ...box }))
    .sort((a, b) => (a.x === b.x ? a.id - b.id : a.x - b.x));

  const overlaps = (a: NameplateBox, b: NameplateBox): boolean =>
    a.x < b.x + b.width + 4 &&
    a.x + a.width + 4 > b.x &&
    Math.abs(a.y - b.y) < laneStep - 1;

  for (let index = 0; index < placed.length; index += 1) {
    const box = placed[index];
    let lanesUp = 0;
    while (
      lanesUp < 4 &&
      placed.slice(0, index).some((other) => overlaps(box, other))
    ) {
      box.y -= laneStep;
      lanesUp += 1;
    }
  }
  return placed;
}

/**
 * Packed minimap RGBA lookup. Returns the same tuple instance per tile type so
 * the ImageData blit performs zero per-pixel string parsing or allocations.
 * Index order mirrors the TileType enum in src/types.ts.
 */
const MINIMAP_PALETTE: Array<[number, number, number, number] | null> = [
  null, // Air
  [79, 156, 59, 255], // Grass
  [139, 90, 43, 255], // Dirt
  [107, 114, 128, 255], // Stone
  [168, 113, 62, 255], // Wood
  [107, 71, 40, 255], // TreeTrunk
  [47, 107, 44, 255], // TreeLeaves
  [217, 138, 79, 255], // CopperOre
  [203, 213, 225, 255], // IronOre
  [168, 113, 62, 255], // Workbench
  [255, 209, 102, 255], // Torch
  [168, 113, 62, 255], // Platform
  [217, 74, 58, 255], // MushroomTile
  [91, 42, 122, 255], // CorruptGrass
  [61, 35, 80, 255], // Ebonstone
  [192, 132, 252, 255], // DemoniteOre
  [244, 114, 182, 255], // LifeCrystal
  [138, 106, 47, 255], // ChestTile
  [140, 85, 40, 255], // DoorClosed
  [140, 85, 40, 255], // DoorOpen
  [75, 66, 70, 255], // Ash
  [249, 115, 22, 255], // Hellstone
  [55, 48, 163, 255], // ObsidianBrick
  [251, 146, 60, 255], // LavaTile
  [180, 115, 56, 255], // StorageChest
  [59, 77, 107, 255], // DungeonBrick
  [56, 189, 248, 255], // WaterTile
  [45, 212, 191, 255], // MythrilOre
  [251, 113, 133, 255], // AdamantiteOre
  [226, 232, 240, 255], // SnowBlock
  [125, 211, 252, 255], // IceBlock
  [252, 211, 77, 255], // SandBlock
  [217, 119, 6, 255], // SandstoneBlock
  [34, 197, 94, 255], // JungleGrass
  [87, 65, 60, 255], // MudBlock
  [241, 245, 249, 255], // CloudBlock
  [37, 99, 235, 255], // SunplateBlock
  [249, 115, 22, 255], // Campfire
  [250, 204, 21, 255], // GoldOre
  [56, 189, 248, 255], // GemOre
  [37, 99, 235, 255], // GlowingMushroomGrass
  [96, 165, 250, 255], // GlowingMushroom
  [203, 213, 225, 255], // Cobweb
  [180, 83, 9, 255], // CavePot
  [168, 112, 62, 255], // HardenedSandstone
  [103, 211, 250, 255], // FrozenIceBrick
  [217, 138, 28, 255], // HiveBlock
  [92, 66, 132, 255], // CursedEbonstone
  [251, 113, 133, 255], // Coral
  [253, 230, 138, 255], // Seashell
  [180, 131, 75, 255], // PalmTrunk
  [34, 197, 94, 255], // PalmLeaves
  [168, 162, 158, 255], // PressurePlate
  [100, 116, 139, 255], // DartTrap
  [120, 113, 108, 255], // BoulderBlock
  [220, 38, 38, 255], // Explosives
  // v2.16.0 The Hallow & tiered crafting stations.
  [34, 211, 238, 255], // Pearlgrass
  [216, 180, 254, 255], // Pearlstone
  [245, 208, 254, 255], // Pearlsand
  [244, 114, 182, 255], // CrystalShardBlock
  [249, 115, 22, 255], // Furnace
  [148, 163, 184, 255], // IronAnvil
  [45, 212, 191, 255], // MythrilAnvil
  [167, 139, 250, 255], // AlchemyTable
  // v2.17.0 Jungle Temple & Aether Shimmer.
  [146, 64, 14, 255], // LihzahrdBrick (#92400e)
  [245, 158, 11, 255], // TempleDoorLocked (#f59e0b)
  [180, 83, 9, 255], // TempleDoorOpen (#b45309)
  [253, 224, 71, 255], // LihzahrdAltar (#fde047)
  [232, 121, 249, 255], // ShimmerLiquid (#e879f9)
  // v2.18.0 crimson-wood bed.
  [185, 28, 28, 255], // Bed
  // v2.19.0 traversal: hemp rope and steel rails.
  [176, 134, 78, 255], // Rope
  [148, 163, 184, 255], // MinecartTrack
  // v2.21.0 living ecology landmarks.
  [128, 82, 46, 255], // LivingWood
  [245, 176, 36, 255], // HoneyTile
  [250, 204, 21, 255], // Sunflower
  // v2.22.0 wiring, mechanisms & the Crimson.
  [217, 119, 6, 255], // Lever
  [74, 222, 128, 255], // SlimeStatue
  [244, 114, 182, 255], // HeartStatue
  [34, 211, 238, 255], // Teleporter
  [190, 18, 60, 255], // CrimsonGrass
  [127, 29, 29, 255], // Crimstone
  [239, 68, 68, 255], // CrimtaneOre
  // v2.23.0 herb farming.
  [146, 64, 14, 255], // PlanterBox (#92400e)
  [74, 222, 128, 255], // HerbCrop (#4ade80)
  // v2.26.0 chairs, arena buff furniture, personal storage, displays & banners.
  [154, 98, 52, 255], // Chair
  [244, 63, 94, 255], // HeartLantern
  [56, 189, 248, 255], // StarInABottle
  [217, 119, 6, 255], // BastStatue
  [244, 114, 182, 255], // PiggyBank
  [100, 116, 139, 255], // Safe
  [109, 40, 217, 255], // VoidVault
  [120, 53, 15, 255], // WeaponRack
  [180, 83, 9, 255], // Mannequin
  [34, 197, 94, 255], // EnemyBanner
  // v2.27.0 meteorite & eternia crystal stand.
  [185, 28, 28, 255], // Meteorite
  [45, 212, 191, 255], // EterniaCrystalStand
  // v2.28.0 marble/granite, shadow chest, sword shrine, loom, terrarium, liquid blocks & pumps.
  [241, 245, 249, 255], // MarbleBlock
  [30, 58, 138, 255], // GraniteBlock
  [88, 28, 135, 255], // ShadowChest
  [56, 189, 248, 255], // EnchantedSwordShrine
  [146, 64, 14, 255], // Loom
  [125, 211, 252, 255], // Terrarium
  [245, 158, 11, 255], // HoneyBlock
  [146, 64, 14, 255], // CrispyHoneyBlock
  [192, 132, 252, 255], // AetheriumBlock
  [59, 130, 246, 255], // InletPump
  [6, 182, 212, 255], // OutletPump
  // v2.29.0 colored torches.
  [94, 234, 212, 255], // IceTorch
  [168, 85, 247, 255], // CorruptTorch
  [244, 114, 182, 255], // HallowedTorch
  [249, 115, 22, 255], // DemonTorch
];

const MINIMAP_CHEST_CLOSED: [number, number, number, number] = [
  251, 191, 36, 255,
];
const MINIMAP_CHEST_OPENED: [number, number, number, number] = [
  91, 58, 29, 255,
];

export function getMinimapTileRgba(
  tile: TileType,
  closedChest = false,
  openedChest = false,
): [number, number, number, number] | null {
  if (tile === TileType.ChestTile) {
    if (closedChest) {
      return MINIMAP_CHEST_CLOSED;
    }
    if (openedChest) {
      return MINIMAP_CHEST_OPENED;
    }
  }
  const entry = MINIMAP_PALETTE[tile];
  if (!entry) {
    return null;
  }
  return entry;
}

/**
 * v2.17.0 Lihzahrd temple background wall. Warm red-brown blocks sit about
 * 35% below the foreground `LihzahrdBrick` luminance, with regular offset
 * mortar joints and a sparse dark-gold sun rune so the masonry always reads
 * as a recessed wall behind the playable foreground.
 */
function drawLihzahrdWallTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  // Deep umber mortar bed.
  ctx.fillStyle = '#321506';
  ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

  for (let row = 0; row < 4; row += 1) {
    const brickY = screenY + row * 4;
    const offset = row % 2 === 0 ? 0 : 5;
    for (let bx = -offset; bx < TILE_SIZE; bx += 10) {
      const left = Math.max(0, bx);
      const brickWidth = Math.min(9, TILE_SIZE - left);
      if (brickWidth <= 0) {
        continue;
      }
      const grain = hash01(tx * 5.1 + ty * 3.7 + row * 1.9 + bx * 0.13);
      ctx.fillStyle =
        grain > 0.62 ? '#612b0c' : grain > 0.26 ? '#552407' : '#4a1e06';
      ctx.fillRect(screenX + left, brickY + 1, brickWidth, 2);
      // Sun-baked top bevel and a darker bottom lip keep each brick chiseled.
      ctx.fillStyle = 'rgba(190, 110, 45, 0.22)';
      ctx.fillRect(screenX + left, brickY + 1, Math.min(brickWidth, 3), 1);
      ctx.fillStyle = 'rgba(24, 8, 2, 0.38)';
      ctx.fillRect(screenX + left, brickY + 3, brickWidth, 1);
      const jointX = screenX + left + brickWidth;
      if (jointX < screenX + TILE_SIZE) {
        ctx.fillStyle = 'rgba(15, 5, 1, 0.3)';
        ctx.fillRect(jointX, brickY + 1, 1, 2);
      }
    }
  }

  // Regular horizontal mortar courses.
  ctx.fillStyle = '#2a1105';
  ctx.fillRect(screenX, screenY + 3, TILE_SIZE, 1);
  ctx.fillRect(screenX, screenY + 7, TILE_SIZE, 1);
  ctx.fillRect(screenX, screenY + 11, TILE_SIZE, 1);
  ctx.fillRect(screenX, screenY + 15, TILE_SIZE, 1);

  // Sparse carved sun rune: a small gilded disc with four cardinal rays.
  if ((tx * 5 + ty * 3) % 4 === 0) {
    const cx = screenX + 8;
    const cy = screenY + 8;
    ctx.fillStyle = 'rgba(161, 98, 7, 0.42)';
    ctx.fillRect(cx - 1, cy - 2, 2, 4);
    ctx.fillRect(cx - 2, cy - 1, 4, 2);
    ctx.fillStyle = 'rgba(180, 134, 39, 0.32)';
    ctx.fillRect(cx - 3, cy - 3, 1, 1);
    ctx.fillRect(cx + 2, cy - 3, 1, 1);
    ctx.fillRect(cx - 3, cy + 2, 1, 1);
    ctx.fillRect(cx + 2, cy + 2, 1, 1);
    ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
    ctx.fillRect(cx, cy, 1, 1);
  } else if ((tx * 7 + ty * 11) % 5 === 0) {
    ctx.fillStyle = 'rgba(180, 134, 39, 0.22)';
    ctx.fillRect(screenX + 8, screenY + 8, 1, 1);
  }

  applyWallProceduralNoiseAndRoughness(
    ctx,
    'dungeon',
    tx,
    ty,
    screenX,
    screenY,
  );
}

/**
 * v2.17.0 Aether cavern background wall. Layers of deep indigo/violet rock are
 * dusted with coordinate-hashed starlight and soft magenta/cyan nebula blooms,
 * giving the Shimmer biome its dreamlike cosmic cave backdrop.
 */
function drawAetherWallTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  screenX: number,
  screenY: number,
): void {
  const base = hash01(tx * 3.17 + ty * 7.31);
  ctx.fillStyle = base < 0.46 ? '#1b1035' : '#261447';
  ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

  // Faint violet strata and a cool rim keep the cave rock from going flat.
  ctx.fillStyle = 'rgba(76, 29, 149, 0.22)';
  ctx.fillRect(screenX, screenY + 5, TILE_SIZE, 1);
  ctx.fillStyle = 'rgba(91, 33, 182, 0.16)';
  ctx.fillRect(screenX + ((tx * 5 + ty * 3) % 9), screenY + 11, 5, 1);
  ctx.fillStyle = 'rgba(15, 8, 30, 0.3)';
  ctx.fillRect(screenX, screenY + TILE_SIZE - 1, TILE_SIZE, 1);

  // Two deterministic nebula glows (pink and cyan) per wall tile.
  const nebulaX = screenX + 2 + Math.floor(hash01(tx * 9.7 + ty * 1.3) * 10);
  const nebulaY = screenY + 2 + Math.floor(hash01(tx * 2.3 + ty * 8.7) * 10);
  ctx.fillStyle = 'rgba(232, 121, 249, 0.1)';
  ctx.fillRect(nebulaX, nebulaY, 5, 4);
  ctx.fillStyle = 'rgba(240, 171, 252, 0.06)';
  ctx.fillRect(nebulaX + 1, nebulaY + 1, 3, 2);
  const cyanX = screenX + 2 + Math.floor(hash01(tx * 6.1 + ty * 4.7) * 10);
  const cyanY = screenY + 2 + Math.floor(hash01(tx * 1.9 + ty * 5.3) * 10);
  ctx.fillStyle = 'rgba(103, 232, 249, 0.08)';
  ctx.fillRect(cyanX, cyanY, 4, 3);
  ctx.fillStyle = 'rgba(165, 243, 252, 0.05)';
  ctx.fillRect(cyanX + 1, cyanY + 1, 2, 1);

  // Coordinate-hashed starlight: brightness and hue are stable per tile.
  for (let star = 0; star < 3; star += 1) {
    const seed = hash01(tx * 13.7 + ty * 4.9 + star * 17.3);
    if (seed < 0.44) {
      continue;
    }
    const starX =
      screenX + 1 + Math.floor(hash01(tx * 7.1 + star * 3.3 + ty * 1.7) * 14);
    const starY =
      screenY + 1 + Math.floor(hash01(ty * 6.7 + star * 9.1 + tx * 2.9) * 14);
    if (seed > 0.84) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.fillRect(starX, starY, 1, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(starX - 1, starY, 3, 1);
      ctx.fillRect(starX, starY - 1, 1, 3);
    } else if (seed > 0.66) {
      ctx.fillStyle = 'rgba(240, 171, 252, 0.7)';
      ctx.fillRect(starX, starY, 1, 1);
    } else {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.62)';
      ctx.fillRect(starX, starY, 1, 1);
    }
  }

  applyWallProceduralNoiseAndRoughness(
    ctx,
    'cavern',
    tx,
    ty,
    screenX,
    screenY,
  );
}

/**
 * v2.17.0 per-frame ShimmerLiquid flow pass. The static liquid sprite is baked
 * into the chunk, while this viewport-only overlay supplies the slow magenta
 * -> lavender -> ice-cyan hue drift, drifting ripple crests and white star
 * sparkles that make Aether pools feel alive.
 */
function drawShimmerLiquidOverlay(
  ctx: CanvasRenderingContext2D,
  world: WorldData,
  startTx: number,
  endTx: number,
  startTy: number,
  endTy: number,
  nowMs: number,
): void {
  const tiles = world.tiles;
  const worldWidth = world.width;
  const tSec = nowMs * 0.001;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let ty = startTy; ty <= endTy; ty += 1) {
    if (ty < 0 || ty >= world.height) {
      continue;
    }
    for (let tx = startTx; tx <= endTx; tx += 1) {
      if (tx < 0 || tx >= world.width) {
        continue;
      }
      const index = ty * worldWidth + tx;
      if (tiles[index] !== TileType.ShimmerLiquid) {
        continue;
      }
      const screenX = tx * TILE_SIZE;
      const screenY = ty * TILE_SIZE;
      const seed = hash01(tx * 12.9898 + ty * 78.233);
      const above =
        ty > 0
          ? (tiles[(ty - 1) * worldWidth + tx] as TileType)
          : TileType.Air;
      const isSurface = above === TileType.Air;

      // Slow hue river: 200deg ice cyan -> 270deg lavender -> 340deg magenta.
      const flow = Math.sin(tSec * 1.35 + tx * 0.47 + ty * 0.71 + seed * TAU);
      const bodyHue = 270 + flow * 70;
      const bodyAlpha = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(tSec * 0.9 + seed * TAU));
      ctx.fillStyle = `hsla(${bodyHue}, 92%, 70%, ${bodyAlpha})`;
      ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);

      // Two slender ripple bands drift independently across every tile.
      for (let band = 0; band < 2; band += 1) {
        const phase =
          tSec * (1.05 + band * 0.32) +
          tx * 0.35 +
          ty * 0.9 +
          band * 1.7 +
          seed;
        const bandX =
          screenX +
          Math.floor((Math.sin(phase) * 0.5 + 0.5) * (TILE_SIZE - 6));
        const bandY =
          screenY +
          3 +
          band * 6 +
          Math.floor((Math.sin(phase * 0.7 + 1.3) * 0.5 + 0.5) * 3);
        const bandHue =
          190 + (Math.sin(phase * 0.6 + seed * TAU) * 0.5 + 0.5) * 130;
        const bandAlpha = 0.2 + 0.16 * (0.5 + 0.5 * Math.sin(phase * 1.4));
        ctx.fillStyle = `hsla(${bandHue}, 100%, 78%, ${bandAlpha})`;
        ctx.fillRect(bandX, bandY, 5 + band * 2, 1);
      }

      // Bright meniscus crest hugs the exposed pool surface.
      if (isSurface) {
        const crestHue = 300 + Math.sin(tSec * 1.6 + tx * 0.8) * 45;
        ctx.fillStyle = `hsla(${crestHue}, 100%, 82%, 0.55)`;
        ctx.fillRect(screenX, screenY, TILE_SIZE, 1);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.fillRect(screenX + 2, screenY + 1, TILE_SIZE - 4, 1);
      }

      // Sparse white star sparkles with a gentle twinkle and cross flare.
      const starChance = isSurface ? 0.58 : 0.24;
      if (seed < starChance) {
        const twinkle =
          0.5 + 0.5 * Math.sin(tSec * 3.2 + seed * 29 + tx * 0.9 + ty * 0.4);
        if (twinkle > 0.42) {
          const starX =
            screenX + 1 + Math.floor(hash01(tx * 3.7 + ty * 5.9) * 14);
          const starY =
            screenY + 1 + Math.floor(hash01(tx * 8.1 + ty * 2.3) * 14);
          const starAlpha = 0.3 + twinkle * 0.6;
          ctx.fillStyle = `rgba(255, 255, 255, ${starAlpha})`;
          ctx.fillRect(starX, starY, 1, 1);
          if (seed < starChance * 0.4) {
            ctx.fillStyle = `rgba(253, 244, 255, ${starAlpha * 0.4})`;
            ctx.fillRect(starX - 1, starY, 3, 1);
            ctx.fillRect(starX, starY - 1, 1, 3);
          }
        }
      }
    }
  }
  ctx.restore();
}

export class GameRenderer {
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly atlas: SpriteAtlas;
  private readonly stars: Star[] = [];
  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D;
  private readonly parallaxCanvas: HTMLCanvasElement;
  private readonly parallaxCtx: CanvasRenderingContext2D;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly chunkManager = new ChunkManager<HTMLCanvasElement>();
  private readonly bloomCanvas: HTMLCanvasElement;
  private readonly bloomCtx: CanvasRenderingContext2D;
  private readonly unsubscribeGraphics: () => void;
  private lastHorizonY = 260;
  private minimapUpdatedAt = Number.NEGATIVE_INFINITY;
  private minimapCenterTx = 0;
  private minimapCenterTy = 0;
  private minimapImageData: ImageData | null = null;
  private minimapExplorationPercent = 0;

  constructor(canvas: HTMLCanvasElement, atlas: SpriteAtlas) {
    this.canvas = canvas;
    this.atlas = atlas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable');
    }
    this.ctx = ctx;
    this.lightCanvas = document.createElement('canvas');
    const lightCtx = this.lightCanvas.getContext('2d');
    if (!lightCtx) {
      throw new Error('Lightmap Canvas 2D context is unavailable');
    }
    this.lightCtx = lightCtx;
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = 160;
    this.minimapCanvas.height = 54;
    const minimapCtx = this.minimapCanvas.getContext('2d');
    if (!minimapCtx) {
      throw new Error('Minimap Canvas 2D context is unavailable');
    }
    this.minimapCtx = minimapCtx;
    this.minimapCtx.imageSmoothingEnabled = false;
    this.parallaxCanvas = document.createElement('canvas');
    this.parallaxCanvas.width = 1;
    this.parallaxCanvas.height = 1;
    const parallaxCtx = this.parallaxCanvas.getContext('2d');
    if (!parallaxCtx) {
      throw new Error('Parallax Canvas 2D context is unavailable');
    }
    this.parallaxCtx = parallaxCtx;
    this.parallaxCtx.imageSmoothingEnabled = false;
    this.bloomCanvas = document.createElement('canvas');
    this.bloomCanvas.width = 1;
    this.bloomCanvas.height = 1;
    const bloomCtx = this.bloomCanvas.getContext('2d');
    if (!bloomCtx) {
      throw new Error('Bloom Canvas 2D context is unavailable');
    }
    this.bloomCtx = bloomCtx;

    exposeGraphicsDebugHandle();
    this.unsubscribeGraphics = subscribeGraphicsSettings(
      (_settings, aoChanged) => {
        if (aoChanged) {
          // No dedicated clear() on ChunkManager: dirty every loaded chunk
          // across the whole world so AO-baked tiles re-bake from scratch.
          this.chunkManager.markRegionDirty(
            0,
            0,
            this.chunkManager.worldWidth - 1,
            this.chunkManager.worldHeight - 1,
          );
        }
      },
    );

    let seed = 1337;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 90; i += 1) {
      this.stars.push({
        x: random(),
        y: random() * 0.7,
        size: random() > 0.82 ? 2 : 1,
        phase: random() * Math.PI * 2,
      });
    }
  }

  destroy(): void {
    this.unsubscribeGraphics();
  }

  markTileDirty(tx: number, ty: number): void {
    this.chunkManager.markTileDirty(tx, ty);
  }

  markRegionDirty(
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): void {
    this.chunkManager.markRegionDirty(minTx, minTy, maxTx, maxTy);
  }

  resetChunkCache(world: WorldData): void {
    this.chunkManager.resetForWorld(world);
  }

  getChunkStats(): ChunkStreamingStats {
    return this.chunkManager.getStats();
  }

  /**
   * Paints a frame. `smartCursor` is optional and fully backward compatible:
   * callers that omit it get the smart-cursor target resolved from `state`
   * (which yields `null` while smart cursor is disabled), while callers that
   * already know the target can pass it directly.
   */
  render(
    state: GameState,
    mouseWorldX: number,
    mouseWorldY: number,
    smartCursor?: SmartCursorTarget | null,
  ): void {
    const ratio = this.pixelRatio();
    const viewWidth = this.canvas.width / ratio;
    const viewHeight = this.canvas.height / ratio;
    const now = performance.now();
    const activeSmartCursor =
      smartCursor !== undefined
        ? smartCursor
        : resolveSmartCursorTarget(state, mouseWorldX, mouseWorldY);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.clearRect(0, 0, viewWidth, viewHeight);

    const activeBiome = getBiomeAtTile(
      state.world,
      Math.floor(
        (state.player.x + state.player.width / 2) / TILE_SIZE,
      ),
      Math.floor(
        (state.player.y + state.player.height / 2) / TILE_SIZE,
      ),
    );

    this.drawSky(state, viewWidth, viewHeight, now);
    drawInvasionSkyEffect(this.ctx, state, viewWidth, viewHeight, now);
    drawLunarSkyEffect(this.ctx, state, viewWidth, viewHeight, now);
    this.drawParallaxBackground(state, viewWidth, viewHeight, now);

    const camera = state.camera;
    let shakeX = 0;
    let shakeY = 0;
    if (camera.shakeTimer > 0) {
      const magnitude = Math.max(0, camera.shakeIntensity) * clamp01(camera.shakeTimer * 6);
      shakeX = Math.round((Math.random() * 2 - 1) * magnitude);
      shakeY = Math.round((Math.random() * 2 - 1) * magnitude);
    }

    this.ctx.save();
    const camX = Math.round(camera.x);
    const camY = Math.round(camera.y);
    this.ctx.translate(-camX + shakeX, -camY + shakeY);
    // Keep every baked chunk texel on the integer pixel grid; disabling
    // smoothing after the rounded translate removes half-pixel shimmer.
    this.ctx.imageSmoothingEnabled = false;
    const worldPass = this.drawWorldTiles(state);
    this.drawWireOverlay(state);
    this.drawDrops(state, now);
    drawPylons(this.ctx, state, now);
    drawSkyIslandsShrines(this.ctx, state, now);
    drawLunarPillars(this.ctx, state, now);
    this.drawEnemies(state, now);
    drawFallingSands(this.ctx, state);
    drawRollingBoulders(this.ctx, state);
    this.drawNpcs(state, now);
    this.drawBoundNpcs(state, now);
    this.drawBombs(state, now);
    this.drawProjectiles(state);
    drawSignatureWeapons(this.ctx, state, now);
    this.drawChestFlights(this.ctx, state);
    drawGrappleHook(this.ctx, state);
    this.drawPlayer(state);
    drawPlayerV232Overlays(this.ctx, state.player, now);
    drawMinions(this.ctx, state, now);
    this.drawFishingBobber(state, now);
    this.drawBoss(state);
    this.drawKingSlime(state);
    this.drawSkeletron(state);
    this.drawTwinsBoss(state);
    drawDestroyerBoss(this.ctx, state, now);
    drawSkeletronPrime(this.ctx, state, now);
    drawQueenBee(this.ctx, state, now);
    drawPlantera(this.ctx, state, now);
    drawExtraBosses(this.ctx, state, now);
    drawMoonLord(this.ctx, state, now);
    drawBrainOfCthulhu(this.ctx, state, now);
    this.drawWormBoss(state);
    this.drawWallBoss(state);
    drawWorldGoreAndEntities(this.ctx, state, now);

    // Wind-swaying surface foliage and daytime critters, lit by the dynamic
    // lightmap that is painted immediately afterwards.
    drawSwayingFoliageAndLife(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      now,
      getGraphicsSettings(),
    );

    // Foreground water veil & animated meniscus crest over submerged entities.
    drawLitWaterForeground(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      now,
    );

    // Smooth dynamic lightmap after entities & water so characters darken
    // authentically in caves, at night and in deep water.
    renderSmoothDynamicLightmap(
      this.ctx,
      this.lightCanvas,
      this.lightCtx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      now,
    );

    // Additive colored light blooms on top of the darkness so torches, lava,
    // weapons and eyes shine brightly.
    renderColoredLightBlooms(
      this.ctx,
      state,
      worldPass.emitters,
      now,
    );

    // Lingering three-layer additive slash crescents: they sit above the
    // darkened world and colored blooms, staying crisp even in deep caves.
    drawTerrariaSlashArcs(this.ctx, state.slashArcs, now);

    // Crisp metallic ore/gem glints and water-surface shimmer read on top of
    // the dynamic darkness but stay beneath the spelunker overlay.
    const shaderGfx = getGraphicsSettings();
    drawMaterialSpecularGlints(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      now,
      shaderGfx,
    );

    // Roughness-modulated directional sheen and soft silhouette rims stay
    // crisp and luminous even in caves and at night.
    drawRoughnessSpecularPass(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      worldPass.emitters,
      now,
      shaderGfx,
    );
    drawCoreObjectRimLight(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      worldPass.emitters,
      now,
      shaderGfx,
    );
    this.drawCharacterRimLights(state, worldPass.emitters, shaderGfx);

    drawSpelunkerHighlights(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      now,
    );

    drawAmbientWorldParticles(
      this.ctx,
      state,
      worldPass.startTx,
      worldPass.endTx,
      worldPass.startTy,
      worldPass.endTy,
      worldPass.emitters,
      now,
    );

    this.drawParticles(state);
    this.drawFloatingTexts(state);
    this.drawHover(state, mouseWorldX, mouseWorldY, activeSmartCursor, now);
    this.drawShiftAutoToolBadge(state, mouseWorldX, mouseWorldY);
    this.ctx.restore();

    renderAtmosphericPostLighting(this.ctx, state, viewWidth, viewHeight, now);

    drawWeatherOverlay(
      this.ctx,
      state,
      activeBiome,
      viewWidth,
      viewHeight,
      now,
    );
    drawAchievementToastsOverlay(this.ctx, state, viewWidth);

    renderScreenBloomAndAcesPost(
      this.ctx,
      this.canvas,
      this.bloomCanvas,
      this.bloomCtx,
      state,
      viewWidth,
      viewHeight,
      getGraphicsSettings(),
      now,
    );

    this.drawHud(state, viewWidth, viewHeight);
    this.drawBossBar(state, viewWidth);
    this.drawMinimap(state, viewWidth, now);
  }

  /**
   * Soft light-reactive silhouette rims for the player, town NPCs and enemies.
   * Bosses paint through their dedicated systems and are not stored in
   * `state.enemies`, so every entity here uses the regular mob scale.
   */
  private drawCharacterRimLights(
    state: GameState,
    emitters: readonly LightEmitterTile[],
    settings: Readonly<GraphicsSettings>,
  ): void {
    const camera = state.camera;
    const cullMinX = camera.x - 48;
    const cullMaxX = camera.x + camera.width + 48;
    const cullMinY = camera.y - 48;
    const cullMaxY = camera.y + camera.height + 48;

    const player = state.player;
    if (!player.dead) {
      const mountLift = player.mountedUfo
        ? 14
        : player.mountedSlime
          ? 12
          : 0;
      drawEntityRimLight(
        this.ctx,
        player.x + player.width * 0.5,
        player.y + player.height * 0.48 - mountLift,
        player.width * 0.55,
        player.height * 0.52,
        player.facing,
        state,
        emitters,
        settings,
        undefined,
        1.0,
      );
    }

    const npcs = state.npcs;
    if (npcs) {
      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        if (
          npc.x + npc.width < cullMinX ||
          npc.x > cullMaxX ||
          npc.y + npc.height < cullMinY ||
          npc.y > cullMaxY
        ) {
          continue;
        }
        drawEntityRimLight(
          this.ctx,
          npc.x + npc.width * 0.5,
          npc.y + npc.height * 0.48,
          npc.width * 0.52,
          npc.height * 0.5,
          npc.facing,
          state,
          emitters,
          settings,
          undefined,
          0.88,
        );
      }
    }

    const enemies = state.enemies;
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.hp <= 0) {
        continue;
      }
      if (
        enemy.x + enemy.width < cullMinX ||
        enemy.x > cullMaxX ||
        enemy.y + enemy.height < cullMinY ||
        enemy.y > cullMaxY
      ) {
        continue;
      }
      drawEntityRimLight(
        this.ctx,
        enemy.x + enemy.width * 0.5,
        enemy.y + enemy.height * 0.48,
        enemy.width * 0.52,
        enemy.height * 0.5,
        enemy.facing,
        state,
        emitters,
        settings,
        undefined,
        0.72,
      );
    }
  }

  private pixelRatio(): number {
    if (this.canvas.clientWidth > 0) {
      return Math.max(1, this.canvas.width / this.canvas.clientWidth);
    }
    return Math.max(1, window.devicePixelRatio || 1);
  }

  private drawSky(state: GameState, width: number, height: number, now: number): void {
    const ctx = this.ctx;
    const ambient = clamp01((state.time.ambientLight - 0.14) / 0.86);
    const night = 1 - ambient;
    const weights = computeParallaxWeights(state);
    const dusk = weights.duskFactor;
    const corruption = weights.corruptionWeight;
    const dungeon = weights.dungeonWeight;

    // Camera altitude drives the space-layer atmosphere: near the surface the
    // blend is exactly zero, while high-altitude play fades toward the cosmos.
    const camCenterTy = (state.camera.y + height * 0.5) / TILE_SIZE;
    const spaceBlend =
      state.world.height >= 400
        ? clamp((SPACE_LAYER_MAX_Y + 35 - camCenterTy) / 55, 0, 1)
        : 0;
    const starIntensity = Math.max(night, spaceBlend * 0.95);

    const weatherTx = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const weatherTy = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const weatherBiome = getBiomeAtTile(state.world, weatherTx, weatherTy);
    const weatherSurfaceY =
      state.world.surfaceHeights[weatherTx] ?? state.world.height;
    const weatherUnderground = weatherTy > weatherSurfaceY + 8;
    const overcast = computeRainOvercastFactor(
      state.weather,
      weatherBiome,
      weatherUnderground,
    );

    // Multi-stop atmospheric scattering gradient. The night side leans on the
    // shared forest lighting palette: a deep starry zenith fading down into the
    // canonical night tone at mid-sky and the horizon.
    const skyLighting = TERRARIA_PALETTE.forest.lighting;
    let zenith = mixColor('#050816', '#2b86d6', ambient);
    let midSky = mixColor(skyLighting.night, '#6ec3f4', ambient);
    let horizonCol = mixColor(skyLighting.night, '#d9f2ff', ambient);

    zenith = mixColor(zenith, '#1f1038', corruption * 0.78);
    midSky = mixColor(midSky, '#3b1c5a', corruption * 0.72);
    horizonCol = mixColor(horizonCol, '#5e2e7a', corruption * 0.68);

    zenith = mixColor(zenith, '#0d1528', dungeon * 0.45);
    midSky = mixColor(midSky, '#1c2b47', dungeon * 0.42);
    horizonCol = mixColor(horizonCol, '#364d6e', dungeon * 0.38);

    // Biome sky washes: crisp arctic snow, sunlit ochre desert and humid
    // emerald jungle air, blended softly so the palette never turns flat.
    const snow = weights.snowWeight;
    if (snow > 0.01) {
      zenith = mixColor(zenith, '#7dd3fc', snow * 0.26);
      midSky = mixColor(midSky, '#7dd3fc', snow * 0.34);
      horizonCol = mixColor(horizonCol, '#e0f2fe', snow * 0.48);
    }
    const desert = weights.desertWeight;
    if (desert > 0.01) {
      zenith = mixColor(zenith, '#f59e0b', desert * 0.2);
      midSky = mixColor(midSky, '#f59e0b', desert * 0.28);
      horizonCol = mixColor(horizonCol, '#fef3c7', desert * 0.44);
    }
    const jungle = weights.jungleWeight;
    if (jungle > 0.01) {
      zenith = mixColor(zenith, '#15803d', jungle * 0.16);
      midSky = mixColor(midSky, '#15803d', jungle * 0.26);
      horizonCol = mixColor(horizonCol, '#86efac', jungle * 0.36);
    }

    // Tropical coast: a bright, crisp sea-to-sky gradient that stays readable
    // under dusk/night because it is layered before the twilight wash.
    const ocean = weights.oceanWeight;
    if (ocean > 0.01) {
      zenith = mixColor(zenith, '#0284c7', ocean * 0.28);
      midSky = mixColor(midSky, '#38bdf8', ocean * 0.34);
      horizonCol = mixColor(horizonCol, '#cffafe', ocean * 0.52);
    }

    // Hallow wonderland: a clear pastel pink-blue fairy haze blended into the
    // dome so the pearl biome reads instantly, day or night.
    const hallowWeight = weights.hallowWeight ?? 0;
    if (hallowWeight > 0.02) {
      zenith = mixColor(zenith, '#a5b4fc', hallowWeight * 0.24);
      midSky = mixColor(midSky, '#c4b5fd', hallowWeight * 0.32);
      horizonCol = mixColor(horizonCol, '#fbcfe8', hallowWeight * 0.48);
    }

    // Golden-rose twilight glow near the horizon, anchored on the palette dusk.
    const duskHorizon = mixColor(skyLighting.dusk, '#f472b6', 0.22);
    midSky = mixColor(midSky, duskHorizon, dusk * 0.32);
    horizonCol = mixColor(horizonCol, duskHorizon, dusk * 0.72);

    // Rain and blizzards pull the whole daytime dome toward moody storm slate
    // so the sky can never stay a bright sunny baby-blue above heavy weather.
    if (overcast > 0.01) {
      const stormBlend = clamp01(overcast * (0.35 + ambient * 0.65));
      const stormDark = night * 0.78;
      const stormZenith = mixColor('#3a4d66', '#0a1120', stormDark);
      const stormMid = mixColor('#566c86', '#101b2e', stormDark);
      const stormHorizon = mixColor('#7a8fa6', '#1a2940', stormDark);
      zenith = mixColor(zenith, stormZenith, stormBlend);
      midSky = mixColor(midSky, stormMid, stormBlend);
      horizonCol = mixColor(horizonCol, stormHorizon, stormBlend);
    }

    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, zenith);
    gradient.addColorStop(0.42, midSky);
    gradient.addColorStop(
      0.76,
      mixColor(
        horizonCol,
        skyLighting.dusk,
        dusk * 0.35 * (1 - overcast * 0.85),
      ),
    );
    gradient.addColorStop(1, horizonCol);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    // Space-layer atmosphere: the upper dome smoothly dissolves into the deep
    // indigo cosmos as the camera rises, while the surface (spaceBlend === 0)
    // keeps the original daytime sky completely untouched.
    if (spaceBlend > 0.01) {
      const spaceAlpha = clamp01(spaceBlend * 0.86);
      const spaceGradient = ctx.createLinearGradient(0, 0, 0, height);
      spaceGradient.addColorStop(
        0,
        `rgba(5, 8, 26, ${spaceAlpha.toFixed(3)})`,
      );
      spaceGradient.addColorStop(
        0.58,
        `rgba(5, 8, 26, ${(spaceAlpha * 0.52).toFixed(3)})`,
      );
      spaceGradient.addColorStop(1, 'rgba(5, 8, 26, 0)');
      ctx.fillStyle = spaceGradient;
      ctx.fillRect(0, 0, width, height);
    }

    // Night milky way ribbon, tinted twinkling stars, and deterministic shooting stars
    if (starIntensity > 0.05) {
      ctx.save();
      // Subtle diagonal Milky Way nebula band
      ctx.translate(width * 0.5, height * 0.28);
      ctx.rotate(-0.24);
      const milky = ctx.createLinearGradient(0, -height * 0.16, 0, height * 0.16);
      const mwAlpha = starIntensity * (1 - corruption * 0.45) * 0.14;
      milky.addColorStop(0, 'rgba(147, 197, 253, 0)');
      milky.addColorStop(0.5, `rgba(186, 230, 253, ${mwAlpha.toFixed(3)})`);
      milky.addColorStop(1, 'rgba(147, 197, 253, 0)');
      ctx.fillStyle = milky;
      ctx.fillRect(-width * 0.75, -height * 0.16, width * 1.5, height * 0.32);
      ctx.restore();

      const starPalette = ['#f8fafc', '#e0f2fe', '#fef3c7', '#ddd6fe'];
      for (let i = 0; i < this.stars.length; i += 1) {
        const star = this.stars[i];
        const twinkle = 0.48 + 0.52 * Math.sin(now * 0.0018 + star.phase * 1.3);
        const sx = Math.floor(star.x * width);
        const sy = Math.floor(star.y * height);
        ctx.globalAlpha = clamp01(starIntensity * twinkle * 0.95);
        ctx.fillStyle = starPalette[i % starPalette.length];
        ctx.fillRect(sx, sy, star.size, star.size);
        if (star.size >= 2 && twinkle > 0.85) {
          ctx.globalAlpha = clamp01(starIntensity * (twinkle - 0.8) * 2.2);
          ctx.fillRect(sx - 1, sy, star.size + 2, 1);
          ctx.fillRect(sx, sy - 1, 1, star.size + 2);
        }
      }

      // Deterministic shooting star every ~7.5 seconds
      const meteorCycle = (now * 0.000133) % 1;
      if (meteorCycle < 0.14) {
        const t = meteorCycle / 0.14;
        const cycleIndex = Math.floor(now * 0.000133);
        const startX = width * (0.18 + hash01(cycleIndex * 11.7) * 0.62);
        const startY = height * (0.06 + hash01(cycleIndex * 5.3) * 0.22);
        const mx = startX + t * 170;
        const my = startY + t * 72;
        const fade = Math.sin(t * Math.PI) * starIntensity;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const trail = ctx.createLinearGradient(mx - 48, my - 20, mx, my);
        trail.addColorStop(0, 'rgba(186, 230, 253, 0)');
        trail.addColorStop(1, `rgba(248, 250, 252, ${(fade * 0.9).toFixed(3)})`);
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(mx - 48, my - 20);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 255, 255, ${fade.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, 2, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    const activeInvasionKind = state.invasion?.active ? state.invasion.kind : null;
    const dayPhase = state.time.dayTime / 0.6;
    const sunClear = clamp01(1 - overcast * 1.45);
    if (dayPhase <= 1 && sunClear > 0.02 && activeInvasionKind !== 'solar_eclipse') {
      const x = width * (0.1 + dayPhase * 0.8);
      const y = height * 0.62 - Math.sin(dayPhase * Math.PI) * height * 0.5;
      this.drawSun(x, y, 17, (1 - night * 0.2) * sunClear, dusk, now);
    }
    const nightPhase = (state.time.dayTime - 0.6) / 0.4;
    if (
      nightPhase >= 0 &&
      nightPhase <= 1 &&
      activeInvasionKind !== 'blood_moon' &&
      activeInvasionKind !== 'pumpkin_moon' &&
      activeInvasionKind !== 'frost_moon'
    ) {
      const x = width * (0.1 + nightPhase * 0.8);
      const y = height * 0.62 - Math.sin(nightPhase * Math.PI) * height * 0.5;
      this.drawMoon(x, y, 14, night);
    }

    this.drawSlimeRainSky(state, width, height, now);
  }

  /**
   * Miniature slime shower painted into the sky layer. Positions are derived
   * purely from time and the drop index, so no per-frame arrays are allocated.
   */
  private drawSlimeRainSky(
    state: GameState,
    width: number,
    height: number,
    now: number,
  ): void {
    const rain = state.slimeRain;
    if (!rain?.active) {
      return;
    }
    const ctx = this.ctx;
    const colors = SLIME_RAIN_COLORS;
    const count = 18 + (Math.abs(Math.floor(state.world.seed)) % 7);
    const rainfall = Math.max(40, height * 0.82);
    const bossArrived = rain.bossSummoned || (state.kingSlime?.active ?? false);
    ctx.save();
    for (let index = 0; index < count; index += 1) {
      const speed = 0.00004 + (index % 5) * 0.000012;
      const progress =
        (now * speed + index * 0.137 + (index % 7) * 0.041) % 1;
      const drift = Math.sin(now * 0.0007 + index * 1.93) * 10;
      const x =
        ((index * 0.618 + 0.11) % 1) * width + drift;
      const y = 12 + progress * rainfall;
      const size = 2.6 + (index % 4) * 0.7;
      const edgeFade = Math.min(1, progress * 6, (1 - progress) * 5);
      ctx.globalAlpha = clamp01(edgeFade * (bossArrived ? 0.5 : 0.66));
      ctx.fillStyle = colors[index % colors.length];
      // Dome-shaped mini slime: rounded top, slightly flattened base.
      ctx.beginPath();
      ctx.moveTo(x - size, y + size * 0.55);
      ctx.quadraticCurveTo(x - size, y - size * 0.7, x, y - size * 0.85);
      ctx.quadraticCurveTo(x + size, y - size * 0.7, x + size, y + size * 0.55);
      ctx.quadraticCurveTo(x, y + size, x - size, y + size * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(
        Math.round(x - size * 0.5),
        Math.round(y - size * 0.32),
        1,
        1,
      );
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(
        Math.round(x - size * 0.38),
        Math.round(y - size * 0.05),
        1,
        1,
      );
      ctx.fillRect(
        Math.round(x + size * 0.24),
        Math.round(y - size * 0.05),
        1,
        1,
      );
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawSun(
    x: number,
    y: number,
    radius: number,
    alpha: number,
    dusk: number,
    now: number,
  ): void {
    const ctx = this.ctx;
    const core = mixColor('#fff7cc', '#ffe0a3', dusk);
    const edge = mixColor('#ffd166', '#fb7185', dusk * 0.72);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Slowly rotating delicate sunbeam rays
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(now * 0.00009);
    const rayCount = 8;
    for (let i = 0; i < rayCount; i += 1) {
      const rayLen = radius * (5.4 + (i % 2) * 1.8);
      const rayGrad = ctx.createLinearGradient(0, 0, rayLen, 0);
      rayGrad.addColorStop(0, rgba(core, alpha * 0.22));
      rayGrad.addColorStop(1, rgba(edge, 0));
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(0, -radius * 0.26);
      ctx.lineTo(rayLen, -radius * 0.72);
      ctx.lineTo(rayLen, radius * 0.72);
      ctx.lineTo(0, radius * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(TAU / rayCount);
    }
    ctx.restore();

    // Wide atmospheric corona bloom
    const corona = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * 5.2);
    corona.addColorStop(0, rgba(core, alpha * 0.55));
    corona.addColorStop(0.28, rgba(edge, alpha * 0.26));
    corona.addColorStop(0.62, rgba(edge, alpha * 0.08));
    corona.addColorStop(1, rgba(edge, 0));
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(x, y, radius * 5.2, 0, TAU);
    ctx.fill();

    // Crisp luminous solar disc
    ctx.globalCompositeOperation = 'source-over';
    const disc = ctx.createRadialGradient(
      x - radius * 0.28,
      y - radius * 0.3,
      radius * 0.12,
      x,
      y,
      radius,
    );
    disc.addColorStop(0, '#ffffff');
    disc.addColorStop(0.55, core);
    disc.addColorStop(1, edge);
    ctx.globalAlpha = clamp01(alpha);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawMoon(x: number, y: number, radius: number, alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, radius * 0.55, x, y, radius * 4.4);
    halo.addColorStop(0, rgba('#dbeafe', alpha * 0.42));
    halo.addColorStop(0.32, rgba('#93c5fd', alpha * 0.18));
    halo.addColorStop(1, 'rgba(147, 197, 253, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, radius * 4.4, 0, TAU);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = clamp01(alpha);
    const disc = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.1,
      x,
      y,
      radius,
    );
    disc.addColorStop(0, '#f8fafc');
    disc.addColorStop(0.68, '#dbeafe');
    disc.addColorStop(1, '#94a3b8');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();

    // Delicate lunar maria / craters
    ctx.fillStyle = 'rgba(100, 116, 139, 0.26)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.28, y - radius * 0.12, radius * 0.24, 0, TAU);
    ctx.arc(x + radius * 0.26, y + radius * 0.2, radius * 0.28, 0, TAU);
    ctx.arc(x + radius * 0.1, y - radius * 0.36, radius * 0.14, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Biome / day-night parallax backdrop. It is painted in screen space right
   * after the sky, so terrain walls and tiles always occlude it and the
   * foreground stays perfectly readable.
   */
  private drawParallaxBackground(
    state: GameState,
    width: number,
    height: number,
    now: number,
  ): void {
    const pixelScale = 3;
    const pw = Math.max(1, Math.ceil(width / pixelScale));
    const ph = Math.max(1, Math.ceil(height / pixelScale));
    if (this.parallaxCanvas.width !== pw || this.parallaxCanvas.height !== ph) {
      this.parallaxCanvas.width = pw;
      this.parallaxCanvas.height = ph;
    }
    this.parallaxCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.parallaxCtx.imageSmoothingEnabled = false;
    this.parallaxCtx.clearRect(0, 0, pw, ph);
    this.parallaxCtx.setTransform(1 / pixelScale, 0, 0, 1 / pixelScale, 0, 0);

    const weights = computeParallaxWeights(state);
    const camX = state.camera.x;
    const weatherTx = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const weatherTy = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const weatherSurfaceY =
      state.world.surfaceHeights[weatherTx] ?? state.world.height;
    const overcast = computeRainOvercastFactor(
      state.weather,
      getBiomeAtTile(state.world, weatherTx, weatherTy),
      weatherTy > weatherSurfaceY + 8,
    );
    const mainCtx = this.ctx;
    try {
      this.ctx = this.parallaxCtx;
      if (weights.surfaceVisibility > 0.02) {
        const camTx = Math.floor(
          (state.camera.x + state.camera.width / 2) / TILE_SIZE,
        );
        const surfaceHeights = state.world.surfaceHeights;
        const surfaceIndex = Math.max(
          0,
          Math.min(surfaceHeights.length - 1, camTx),
        );
        const surfaceTile =
          surfaceHeights[surfaceIndex] ?? state.world.height;
        const horizon = clamp(
          surfaceTile * TILE_SIZE - state.camera.y,
          height * 0.34,
          height * 0.78,
        );
        this.drawParallaxClouds(weights, width, height, now, camX, overcast);
        this.drawHallowRainbow(weights, width, height, horizon, camX, now);
        this.drawFarMountains(
          weights,
          width,
          height,
          horizon,
          camX,
          now,
          overcast,
        );
        this.drawHallowCrystalPeaks(weights, width, height, horizon, camX, now);
        this.drawMidgroundForest(
          weights,
          width,
          height,
          horizon,
          camX,
          overcast,
        );
        this.drawNearMist(
          weights,
          width,
          height,
          horizon,
          camX,
          now,
          overcast,
        );
        this.drawHallowSkyDust(weights, width, height, horizon, camX, now);
        this.drawOceanParallax(weights, width, height, horizon, camX, now);
        this.lastHorizonY = horizon;
      }
      if (weights.underworldWeight > 0.02) {
        this.drawUnderworldParallax(weights, width, height, now, camX);
      }
    } finally {
      this.ctx = mainCtx;
    }

    mainCtx.save();
    mainCtx.imageSmoothingEnabled = false;
    mainCtx.drawImage(
      this.parallaxCanvas,
      0,
      0,
      pw,
      ph,
      0,
      0,
      pw * pixelScale,
      ph * pixelScale,
    );
    mainCtx.restore();

    renderHeightFogLayer(
      mainCtx,
      state,
      width,
      height,
      this.lastHorizonY,
      getGraphicsSettings(),
      now,
    );

    // Distant songbird flocks glide through the sky layer, behind all
    // foreground terrain and scenic silhouettes.
    drawSkyBirdsOverlay(
      mainCtx,
      state,
      width,
      height,
      now,
      getGraphicsSettings(),
    );
  }

  /** Layered volumetric clouds with sunlit crests and shaded undersides. */
  private drawParallaxClouds(
    weights: ParallaxWeights,
    width: number,
    height: number,
    now: number,
    camX: number,
    overcast = 0,
  ): void {
    const ctx = this.ctx;
    const period = width + 360;
    const offset = computeLayerOffset(camX, 0.06, period);
    const drift = (now * 0.0045) % period;
    let hiColor = mixColor('#ffffff', '#ffd39b', weights.duskFactor * 0.92);
    hiColor = mixColor(hiColor, '#415278', weights.nightFactor * 0.82);
    hiColor = mixColor(hiColor, '#7a5c94', weights.corruptionWeight * 0.72);
    hiColor = mixColor(hiColor, '#7a8ca4', overcast * 0.85);

    let shadowColor = mixColor('#b8daf2', '#d47c6a', weights.duskFactor * 0.85);
    shadowColor = mixColor(shadowColor, '#19223a', weights.nightFactor * 0.88);
    shadowColor = mixColor(shadowColor, '#3f2c52', weights.corruptionWeight * 0.8);
    shadowColor = mixColor(shadowColor, '#37465c', overcast * 0.88);

    const baseAlpha = Math.min(
      0.92,
      weights.surfaceVisibility * (0.64 - weights.nightFactor * 0.18) +
        overcast * 0.22,
    );
    if (baseAlpha <= 0.01) {
      return;
    }

    ctx.save();
    for (let i = 0; i < 12; i += 1) {
      let x =
        i * (period / 12) +
        hash01(i * 3.7) * 58 +
        drift * (0.75 + (i % 3) * 0.2) -
        offset;
      x = ((x + 260) % period + period) % period - 260;
      const y =
        height * (0.08 + hash01(i * 7.1) * 0.31) +
        Math.sin(now * 0.00038 + i * 1.7) * 3.2;
      const scale = 0.65 + hash01(i * 5.3) * 0.88;
      const cw = 54 * scale;
      const ch = 15 * scale;
      const alpha = clamp01(baseAlpha * (0.48 + hash01(i * 9.2) * 0.42));

      // Shaded cloud underbelly
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = shadowColor;
      ctx.beginPath();
      ctx.ellipse(x, y + ch * 0.18, cw * 0.38, ch * 0.66, 0, 0, TAU);
      ctx.ellipse(x - cw * 0.3, y + ch * 0.22, cw * 0.26, ch * 0.46, 0, 0, TAU);
      ctx.ellipse(x + cw * 0.32, y + ch * 0.22, cw * 0.28, ch * 0.5, 0, 0, TAU);
      ctx.fill();

      // Sunlit fluffy cloud top
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hiColor;
      ctx.beginPath();
      ctx.ellipse(x, y - ch * 0.05, cw * 0.34, ch * 0.68, 0, 0, TAU);
      ctx.ellipse(x - cw * 0.28, y + ch * 0.08, cw * 0.24, ch * 0.46, 0, 0, TAU);
      ctx.ellipse(x + cw * 0.3, y + ch * 0.08, cw * 0.25, ch * 0.48, 0, 0, TAU);
      ctx.ellipse(x - cw * 0.08, y - ch * 0.3, cw * 0.22, ch * 0.52, 0, 0, TAU);
      ctx.ellipse(x + cw * 0.12, y - ch * 0.24, cw * 0.2, ch * 0.48, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Far alpine ridge (parallax 0.12) with aerial perspective, snow caps, corruption glow & gothic keeps. */
  private drawFarMountains(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
    overcast = 0,
  ): void {
    const ctx = this.ctx;
    const period = 780;
    const offset = computeLayerOffset(camX, 0.12, period);
    const layerHeight = clamp(height * 0.32, 120, 275);
    const baseY = horizon + height * 0.05;
    const corruption = weights.corruptionWeight;

    let ridgeTop = mixColor('#3e6f8c', '#3b2152', corruption);
    ridgeTop = mixColor(ridgeTop, '#141e36', weights.nightFactor * 0.76);
    ridgeTop = mixColor(ridgeTop, '#e89566', weights.duskFactor * 0.28);

    let ridgeFoot = mixColor('#89bcd4', '#56326e', corruption);
    ridgeFoot = mixColor(ridgeFoot, '#222f4d', weights.nightFactor * 0.78);
    ridgeFoot = mixColor(ridgeFoot, '#f5b384', weights.duskFactor * 0.35);

    let rimLight = mixColor(
      mixColor('#e0f4ff', '#ffd5a6', weights.duskFactor * 0.85),
      '#647da8',
      weights.nightFactor * 0.75,
    );

    // Rainy overcast must sink the ridges *below* the darkened sky, never let
    // pale sunlight paint a bright "white mountain" in front of a stormy sky.
    if (overcast > 0.01) {
      ridgeTop = mixColor(
        ridgeTop,
        mixColor('#243347', '#0d1526', weights.nightFactor * 0.78),
        overcast * 0.88,
      );
      ridgeFoot = mixColor(
        ridgeFoot,
        mixColor('#394c63', '#141f34', weights.nightFactor * 0.78),
        overcast * 0.9,
      );
      rimLight = mixColor(rimLight, '#5a708a', overcast * 0.85);
    }

    ctx.save();
    ctx.globalAlpha = weights.surfaceVisibility * 0.78;
    const mGrad = ctx.createLinearGradient(0, baseY - layerHeight, 0, baseY + 40);
    mGrad.addColorStop(0, ridgeTop);
    mGrad.addColorStop(0.75, ridgeFoot);
    mGrad.addColorStop(1, ridgeFoot);
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.moveTo(-40, height);
    for (let x = -40; x <= width + 40; x += 12) {
      const phase = ((x + offset) / period) * TAU;
      const ridge = mountainProfile(phase, corruption);
      ctx.lineTo(x, baseY - ridge * layerHeight);
    }
    ctx.lineTo(width + 40, height);
    ctx.closePath();
    ctx.fill();

    // Subtle sunlit ridge highlight along peaks
    ctx.strokeStyle = rgba(
      rimLight,
      weights.surfaceVisibility *
        (0.34 - weights.nightFactor * 0.14) *
        (1 - overcast * 0.78),
    );
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = -40; x <= width + 40; x += 12) {
      const phase = ((x + offset) / period) * TAU;
      const ridge = mountainProfile(phase, corruption);
      const y = baseY - ridge * layerHeight;
      if (x === -40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Snow-dusted alpine summits in pure forest regions
    const snowPresence = clamp01(
      1 - Math.max(corruption, weights.dungeonWeight) * 1.1,
    ) * (1 - overcast * 0.92);
    if (snowPresence > 0.05) {
      ctx.fillStyle = rgba(rimLight, weights.surfaceVisibility * snowPresence * 0.42);
      ctx.beginPath();
      let inPeak = false;
      for (let x = -40; x <= width + 40; x += 10) {
        const phase = ((x + offset) / period) * TAU;
        const ridge = mountainProfile(phase, corruption);
        if (ridge > 0.72) {
          const y = baseY - ridge * layerHeight;
          if (!inPeak) {
            ctx.moveTo(x, baseY - 0.72 * layerHeight + 4);
            inPeak = true;
          }
          ctx.lineTo(x, y);
        } else if (inPeak) {
          ctx.lineTo(x, baseY - 0.72 * layerHeight + 4);
          ctx.closePath();
          inPeak = false;
        }
      }
      if (inPeak) ctx.closePath();
      ctx.fill();
    }

    if (weights.dungeonWeight > 0.02) {
      const spireColor = mixColor(ridgeTop, '#09101f', 0.65);
      ctx.globalAlpha =
        weights.surfaceVisibility * 0.78 * weights.dungeonWeight;
      const blocks = Math.ceil(width / period) + 2;
      const windowPulse = 0.55 + 0.45 * Math.sin(now * 0.0025);
      for (let tile = -1; tile <= blocks; tile += 1) {
        const segmentStart = tile * period - offset;
        for (let j = 0; j < 3; j += 1) {
          const local =
            period * (0.16 + j * 0.29) +
            hash01(tile * 13.1 + j * 7.7) * period * 0.09;
          const sx = segmentStart + local;
          if (sx < -50 || sx > width + 50) {
            continue;
          }
          const phase = ((sx + offset) / period) * TAU;
          const ridgeY =
            baseY - mountainProfile(phase, corruption) * layerHeight;
          const towerHeight =
            layerHeight * (0.36 + hash01(tile * 3.9 + j * 11.3) * 0.4);
          const towerWidth = 9 + hash01(tile * 5.3 + j * 2.1) * 9;
          ctx.fillStyle = spireColor;
          ctx.fillRect(
            sx - towerWidth / 2,
            ridgeY - towerHeight,
            towerWidth,
            towerHeight + 6,
          );
          ctx.beginPath();
          ctx.moveTo(sx - towerWidth * 0.78, ridgeY - towerHeight);
          ctx.lineTo(sx, ridgeY - towerHeight - towerWidth * 2.0);
          ctx.lineTo(sx + towerWidth * 0.78, ridgeY - towerHeight);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(sx - towerWidth * 1.2, ridgeY - towerHeight * 0.55, 3, towerHeight * 0.55);
          ctx.fillRect(sx + towerWidth * 0.95, ridgeY - towerHeight * 0.66, 3, towerHeight * 0.66);
          // Faint arcane blue lancet windows on gothic spires
          ctx.fillStyle = rgba('#7dd3fc', 0.45 * windowPulse);
          ctx.fillRect(sx - 1.5, ridgeY - towerHeight + 7, 3, 5);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /**
   * Hallow dream sky: a translucent multi-band pixel rainbow arc that drifts
   * with slow parallax behind the mountain silhouettes. Only painted during
   * the day (`nightFactor < 0.7`) and inside the pearl biome band.
   */
  private drawHallowRainbow(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
  ): void {
    const hallowWeight = weights.hallowWeight ?? 0;
    if (
      hallowWeight <= 0.02 ||
      weights.surfaceVisibility <= 0.02 ||
      weights.nightFactor >= 0.7
    ) {
      return;
    }
    const ctx = this.ctx;
    const daylight = 1 - weights.nightFactor;
    const alpha = clamp01(
      hallowWeight * weights.surfaceVisibility * (0.2 + daylight * 0.5),
    );
    if (alpha <= 0.01) {
      return;
    }

    const drift =
      Math.sin(camX * 0.0012) * width * 0.12 +
      Math.sin(now * 0.00008) * 10;
    const centerX = width * 0.5 + drift;
    const centerY = horizon + height * 0.05;
    const baseRadius =
      Math.min(width * 0.46, height * 0.4) +
      Math.sin(now * 0.00018) * 4;
    const bandWidth = Math.max(2.4, Math.min(width, height) * 0.008);
    const bands = [
      '#fb7185',
      '#fb923c',
      '#fde047',
      '#4ade80',
      '#38bdf8',
      '#818cf8',
      '#c084fc',
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    for (let i = 0; i < bands.length; i += 1) {
      const radius = baseRadius - i * bandWidth;
      if (radius <= 6) {
        continue;
      }
      // Per-band wobble keeps the arch airy instead of a rigid target ring.
      const wobble = Math.sin(now * 0.0004 + i * 0.7) * 0.9;
      ctx.strokeStyle = rgba(bands[i], alpha * (0.9 - i * 0.03));
      ctx.lineWidth = bandWidth;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius + wobble, Math.PI + 0.1, TAU - 0.1);
      ctx.stroke();
    }

    // Pale fairy veil filling the inside of the arch.
    const veil = ctx.createRadialGradient(
      centerX,
      centerY,
      baseRadius * 0.18,
      centerX,
      centerY,
      baseRadius * 1.05,
    );
    veil.addColorStop(0, rgba('#fbcfe8', alpha * 0.16));
    veil.addColorStop(0.7, rgba('#c4b5fd', alpha * 0.09));
    veil.addColorStop(1, rgba('#c4b5fd', 0));
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, Math.max(0, centerY));
    ctx.restore();
  }

  /**
   * Crystalline pearlstone spires layered over the distant alpine ridge:
   * pale lavender facets with bright left-hand catchlights and pulsing tips.
   */
  private drawHallowCrystalPeaks(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
  ): void {
    const hallowWeight = weights.hallowWeight ?? 0;
    const presence = clamp01(
      hallowWeight * weights.surfaceVisibility,
    );
    if (presence <= 0.02) {
      return;
    }
    const ctx = this.ctx;
    const period = 620;
    const offset = computeLayerOffset(camX, 0.16, period);
    const baseY = horizon + height * 0.045;
    const night = weights.nightFactor;

    let bodyTop = mixColor('#ede9fe', '#7c6a9e', night * 0.55);
    bodyTop = mixColor(bodyTop, '#fbcfe8', 0.18);
    const bodyFoot = mixColor('#c4b5fd', '#3f3358', night * 0.6);
    const facet = mixColor('#ffffff', '#c4b5fd', 0.35);
    const blocks = Math.ceil(width / period) + 2;

    ctx.save();
    const bodyGrad = ctx.createLinearGradient(
      0,
      baseY - height * 0.22,
      0,
      baseY,
    );
    bodyGrad.addColorStop(0, bodyTop);
    bodyGrad.addColorStop(1, bodyFoot);
    for (let tile = -1; tile <= blocks; tile += 1) {
      const segmentStart = tile * period - offset;
      for (let j = 0; j < 4; j += 1) {
        const local =
          ((j + 0.2 + hash01(tile * 19.3 + j * 6.1) * 0.6) / 4) * period;
        const sx = segmentStart + local;
        if (sx < -48 || sx > width + 48) {
          continue;
        }
        const spireHeight =
          height * (0.08 + hash01(tile * 7.7 + j * 11.9) * 0.13);
        const spireWidth = 10 + hash01(tile * 3.3 + j * 5.7) * 16;
        const lean = (hash01(tile * 9.1 + j * 2.9) - 0.5) * spireWidth * 0.5;
        const glide = 0.5 + hash01(tile * 4.1 + j * 3.7) * 0.3;

        ctx.globalAlpha = presence * glide;
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(sx - spireWidth * 0.5, baseY);
        ctx.lineTo(sx - spireWidth * 0.2 + lean * 0.3, baseY - spireHeight * 0.68);
        ctx.lineTo(sx + lean, baseY - spireHeight);
        ctx.lineTo(sx + spireWidth * 0.24 + lean * 0.2, baseY - spireHeight * 0.6);
        ctx.lineTo(sx + spireWidth * 0.5, baseY);
        ctx.closePath();
        ctx.fill();

        // Bright crystalline left facet.
        ctx.globalAlpha = presence * glide * 0.72;
        ctx.fillStyle = rgba(facet, 0.34);
        ctx.beginPath();
        ctx.moveTo(sx + lean, baseY - spireHeight);
        ctx.lineTo(sx - spireWidth * 0.5, baseY);
        ctx.lineTo(sx + lean * 0.4, baseY);
        ctx.closePath();
        ctx.fill();

        // Twinkling apex shard.
        const twinkle = 0.45 + 0.55 * Math.sin(now * 0.0024 + tile * 1.7 + j * 2.3);
        ctx.globalAlpha = presence * 0.85;
        ctx.fillStyle = rgba('#fff7fe', 0.55 * twinkle);
        ctx.fillRect(
          Math.round(sx + lean) - 1,
          Math.round(baseY - spireHeight) - 1,
          2,
          2,
        );
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Weightless holy motes drifting through the pastel hallow sky. */
  private drawHallowSkyDust(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
  ): void {
    const hallowWeight = weights.hallowWeight ?? 0;
    if (hallowWeight <= 0.02 || weights.surfaceVisibility <= 0.02) {
      return;
    }
    const ctx = this.ctx;
    const alpha = clamp01(
      hallowWeight *
        weights.surfaceVisibility *
        (0.3 + (1 - weights.nightFactor) * 0.5),
    );
    if (alpha <= 0.01) {
      return;
    }
    const colors = ['#fef3c7', '#fbcfe8', '#ddd6fe', '#a5f3fc'];
    const span = width + 90;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i += 1) {
      const x =
        ((((i * 0.6180339 * span +
          now * (0.004 + (i % 4) * 0.0015) -
          camX * 0.06) %
          span) +
          span) %
          span) -
        45;
      const y =
        horizon -
        height * (0.03 + hash01(i * 12.7) * 0.38) +
        Math.sin(now * 0.0008 + i * 2.3) * 11;
      const pulse = 0.35 + 0.65 * Math.sin(now * 0.0026 + i * 3.1);
      const size = 1 + (i % 3 === 0 ? 1 : 0);
      const px = Math.round(x);
      const py = Math.round(y);
      ctx.globalAlpha = clamp01(alpha * pulse * 0.4);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(px - size, py - size, size * 2 + 1, size * 2 + 1);
      ctx.globalAlpha = clamp01(alpha * pulse * 0.85);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px, py, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Rolling hills and tree silhouettes (parallax 0.24). */
  private drawMidgroundForest(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    overcast = 0,
  ): void {
    const ctx = this.ctx;
    const period = 640;
    const offset = computeLayerOffset(camX, 0.24, period);
    const baseY = horizon + height * 0.06;
    const amplitude = height * 0.085;
    const corruption = weights.corruptionWeight;
    const dungeon = weights.dungeonWeight;
    let hillColor = mixColor('#2e5b55', '#171f36', weights.nightFactor * 0.78);
    hillColor = mixColor(hillColor, '#3b2348', corruption * 0.85);
    hillColor = mixColor(hillColor, '#e0a06f', weights.duskFactor * 0.14);
    if (overcast > 0.01) {
      hillColor = mixColor(
        hillColor,
        mixColor('#24383b', '#101828', weights.nightFactor * 0.78),
        overcast * 0.62,
      );
    }
    const treeColor = mixColor(hillColor, '#0f1a22', 0.28);
    const deadColor = mixColor('#4b2b5e', '#241a35', weights.nightFactor * 0.3);
    const ruinColor = mixColor('#3a4150', '#151b26', weights.nightFactor * 0.4);
    const forestPresence = clamp01(
      1 - Math.max(corruption, dungeon) * 0.92,
    );

    ctx.save();
    ctx.globalAlpha = weights.surfaceVisibility * 0.74;
    ctx.fillStyle = hillColor;
    ctx.beginPath();
    ctx.moveTo(-40, height);
    for (let x = -40; x <= width + 40; x += 18) {
      const phase = ((x + offset) / period) * TAU;
      ctx.lineTo(x, baseY - hillProfile(phase) * amplitude);
    }
    ctx.lineTo(width + 40, height);
    ctx.closePath();
    ctx.fill();

    const blocks = Math.ceil(width / period) + 2;
    if (forestPresence > 0.02) {
      ctx.globalAlpha =
        weights.surfaceVisibility * 0.66 * forestPresence;
      ctx.fillStyle = treeColor;
      for (let tile = -1; tile <= blocks; tile += 1) {
        const segmentStart = tile * period - offset;
        for (let j = 0; j < 9; j += 1) {
          const local =
            ((j + 0.15 + hash01(tile * 31.7 + j * 7.3) * 0.7) / 9) *
            period;
          const sx = segmentStart + local;
          if (sx < -24 || sx > width + 24) {
            continue;
          }
          const phase = ((sx + offset) / period) * TAU;
          const hy = baseY - hillProfile(phase) * amplitude;
          const scale = 0.72 + hash01(tile * 9.1 + j * 3.7) * 0.65;
          if (j % 3 === 0) {
            const trunkHeight = 7 * scale;
            ctx.fillRect(sx - 1, hy - trunkHeight, 2, trunkHeight);
            ctx.beginPath();
            ctx.ellipse(
              sx,
              hy - trunkHeight - 8 * scale,
              9 * scale,
              8 * scale,
              0,
              0,
              TAU,
            );
            ctx.ellipse(
              sx - 5 * scale,
              hy - trunkHeight - 4 * scale,
              6 * scale,
              5 * scale,
              0,
              0,
              TAU,
            );
            ctx.ellipse(
              sx + 5 * scale,
              hy - trunkHeight - 3 * scale,
              6 * scale,
              5 * scale,
              0,
              0,
              TAU,
            );
            ctx.fill();
          } else {
            const trunkHeight = 10 * scale;
            ctx.fillRect(sx - 1, hy - trunkHeight, 2, trunkHeight);
            for (let tier = 0; tier < 3; tier += 1) {
              const tierBottom = hy - trunkHeight - tier * 7 * scale;
              const tierWidth = (12 - tier * 2.4) * scale;
              ctx.beginPath();
              ctx.moveTo(sx - tierWidth * 0.5, tierBottom);
              ctx.lineTo(sx, tierBottom - 11 * scale);
              ctx.lineTo(sx + tierWidth * 0.5, tierBottom);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
      }
    }

    if (corruption > 0.02) {
      ctx.globalAlpha = weights.surfaceVisibility * 0.7 * corruption;
      ctx.strokeStyle = deadColor;
      ctx.lineCap = 'round';
      for (let tile = -1; tile <= blocks; tile += 1) {
        const segmentStart = tile * period - offset;
        for (let j = 0; j < 6; j += 1) {
          const local =
            ((j + 0.3 + hash01(tile * 17.3 + j * 5.9) * 0.5) / 6) *
            period;
          const sx = segmentStart + local;
          if (sx < -30 || sx > width + 30) {
            continue;
          }
          const phase = ((sx + offset) / period) * TAU;
          const hy = baseY - hillProfile(phase) * amplitude;
          const treeHeight = 22 + hash01(tile * 4.7 + j * 8.1) * 26;
          const widthScale = 0.8 + hash01(tile * 2.9 + j * 6.3) * 0.5;
          ctx.lineWidth = Math.max(1, 1.8 * widthScale);
          ctx.beginPath();
          ctx.moveTo(sx, hy);
          ctx.quadraticCurveTo(
            sx - 4 * widthScale,
            hy - treeHeight * 0.4,
            sx + 2 * widthScale,
            hy - treeHeight * 0.68,
          );
          ctx.moveTo(sx + 1, hy - treeHeight * 0.42);
          ctx.quadraticCurveTo(
            sx - 10 * widthScale,
            hy - treeHeight * 0.5,
            sx - 14 * widthScale,
            hy - treeHeight * 0.76,
          );
          ctx.moveTo(sx + 1, hy - treeHeight * 0.55);
          ctx.quadraticCurveTo(
            sx + 10 * widthScale,
            hy - treeHeight * 0.62,
            sx + 15 * widthScale,
            hy - treeHeight * 0.88,
          );
          ctx.moveTo(sx - 1, hy - treeHeight * 0.62);
          ctx.lineTo(sx - 5, hy - treeHeight * 0.82);
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
    }

    if (dungeon > 0.02) {
      ctx.globalAlpha = weights.surfaceVisibility * 0.62 * dungeon;
      ctx.strokeStyle = ruinColor;
      ctx.lineWidth = 3;
      for (let tile = -1; tile <= blocks; tile += 1) {
        const segmentStart = tile * period - offset;
        for (let j = 0; j < 3; j += 1) {
          const local =
            ((j + 0.25 + hash01(tile * 23.9 + j * 4.1) * 0.5) / 3) *
            period;
          const sx = segmentStart + local;
          if (sx < -40 || sx > width + 40) {
            continue;
          }
          const phase = ((sx + offset) / period) * TAU;
          const hy = baseY - hillProfile(phase) * amplitude;
          const archWidth = 18 + hash01(tile * 6.1 + j * 9.7) * 16;
          const archHeight = 24 + hash01(tile * 8.7 + j * 2.3) * 20;
          ctx.beginPath();
          ctx.moveTo(sx - archWidth * 0.5, hy);
          ctx.lineTo(sx - archWidth * 0.5, hy - archHeight);
          ctx.arc(sx, hy - archHeight, archWidth * 0.5, Math.PI, 0);
          ctx.lineTo(sx + archWidth * 0.5, hy);
          ctx.stroke();
          ctx.fillStyle = ruinColor;
          ctx.fillRect(sx - archWidth * 0.5 - 2, hy - archHeight - 4, 4, 5);
          ctx.fillRect(sx + archWidth * 0.5 - 2, hy - archHeight - 8, 4, 9);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Low foreground hills, atmospheric mist band, and ambient biome motes (fireflies / spores / leaves). */
  private drawNearMist(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
    overcast = 0,
  ): void {
    const ctx = this.ctx;
    const period = 520;
    const offset = computeLayerOffset(camX, 0.38, period);
    const baseY = horizon + height * 0.025;
    const amplitude = height * 0.048;
    let hillTop = mixColor('#234f44', '#0e172a', weights.nightFactor * 0.8);
    hillTop = mixColor(hillTop, '#311c40', weights.corruptionWeight * 0.82);
    hillTop = mixColor(hillTop, '#df9a66', weights.duskFactor * 0.16);
    const hillBot = mixColor(hillTop, '#081018', 0.45);

    ctx.save();
    ctx.globalAlpha = weights.surfaceVisibility * 0.72;
    const hGrad = ctx.createLinearGradient(0, baseY - amplitude, 0, height);
    hGrad.addColorStop(0, hillTop);
    hGrad.addColorStop(1, hillBot);
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.moveTo(-40, height);
    for (let x = -40; x <= width + 40; x += 16) {
      const phase = ((x + offset) / period) * TAU;
      ctx.lineTo(x, baseY - hillProfile(phase * 1.07 + 1.3) * amplitude);
    }
    ctx.lineTo(width + 40, height);
    ctx.closePath();
    ctx.fill();

    let mistColor = mixColor('#e0f4ff', '#ffc187', weights.duskFactor * 0.85);
    mistColor = mixColor(mistColor, '#7a90bd', weights.nightFactor * 0.5);
    mistColor = mixColor(mistColor, '#a882c8', weights.corruptionWeight * 0.65);
    if (overcast > 0.01) {
      mistColor = mixColor(
        mistColor,
        mixColor('#4c6278', '#141f33', weights.nightFactor * 0.78),
        overcast * 0.88,
      );
    }
    const fogTop = horizon - height * 0.12;
    const fogBottom = horizon + height * 0.08;
    const fog = ctx.createLinearGradient(0, fogTop, 0, fogBottom);
    const mistAlpha = weights.surfaceVisibility;
    const overcastMistScale = 1 - overcast * 0.55;
    fog.addColorStop(0, rgba(mistColor, 0));
    fog.addColorStop(0.38, rgba(mistColor, 0.1 * mistAlpha * overcastMistScale));
    fog.addColorStop(
      0.72,
      rgba(mistColor, 0.055 * mistAlpha * overcastMistScale),
    );
    fog.addColorStop(1, rgba(mistColor, 0));
    ctx.fillStyle = fog;
    ctx.fillRect(0, fogTop, width, fogBottom - fogTop);

    // Ambient floating biome particles (fireflies at night, sunlit motes by day, spores in corruption, wisps at dungeon)
    ctx.globalCompositeOperation = 'lighter';
    const moteCount = 20;
    const moteColor =
      weights.corruptionWeight > 0.45
        ? '#c084fc'
        : weights.dungeonWeight > 0.45
          ? '#7dd3fc'
          : weights.nightFactor > 0.35
            ? '#bef264'
            : '#fef9c3';
    for (let i = 0; i < moteCount; i += 1) {
      const speed = 0.00028 + (i % 5) * 0.00009;
      const mx =
        (((i * 0.6180339 * width + now * (0.006 + (i % 3) * 0.003) - camX * 0.45) %
          (width + 80)) +
          (width + 80)) %
          (width + 80) -
        40;
      const my =
        horizon -
        height * (0.04 + hash01(i * 13.7) * 0.32) +
        Math.sin(now * speed * 4 + i * 2.1) * 14;
      const pulse = 0.35 + 0.65 * Math.sin(now * 0.0032 + i * 3.7);
      const vis =
        weights.surfaceVisibility *
        pulse *
        (weights.nightFactor > 0.35 || weights.corruptionWeight > 0.4 || weights.dungeonWeight > 0.4
          ? 0.72
          : 0.36);
      if (vis <= 0.03) continue;
      const r = 1.3 + (i % 3) * 0.55;
      ctx.globalAlpha = vis * 0.32;
      ctx.fillStyle = moteColor;
      ctx.beginPath();
      ctx.arc(mx, my, r * 3.2, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = vis;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mx - r * 0.45, my - r * 0.45, r, r);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /**
   * Tropical ocean backdrop: an open turquoise horizon, glittering wave
   * highlights, a pair of hazy palm islands and a small gull flock. Every
   * layer fades in through `oceanWeight` and is re-tinted by dusk/night so the
   * coast reads correctly around the clock.
   */
  private drawOceanParallax(
    weights: ParallaxWeights,
    width: number,
    height: number,
    horizon: number,
    camX: number,
    now: number,
  ): void {
    const ocean = weights.oceanWeight;
    if (ocean <= 0.02) {
      return;
    }
    const alpha = clamp01(
      ocean * (0.58 + weights.surfaceVisibility * 0.42),
    );
    if (alpha <= 0.01) {
      return;
    }
    const night = weights.nightFactor;
    const dusk = weights.duskFactor;
    const ctx = this.ctx;
    const seaTop = horizon + height * 0.012;
    const seaBottom = height + 4;

    let horizonSea = mixColor('#7dd3fc', '#1e3a5f', night * 0.78);
    horizonSea = mixColor(horizonSea, '#fb923c', dusk * 0.38);
    let deepSea = mixColor('#0ea5e9', '#0b1e33', night * 0.82);
    deepSea = mixColor(deepSea, '#7c2d12', dusk * 0.22);
    let glint = mixColor('#f0f9ff', '#93c5fd', night * 0.55);
    glint = mixColor(glint, '#fde68a', dusk * 0.5);
    let island = mixColor('#14532d', '#0a1720', night * 0.74);
    island = mixColor(island, '#4a2d3a', dusk * 0.46);
    const islandRim = mixColor(island, '#fbbf24', 0.14 + dusk * 0.28);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Wide turquoise water band, palest right at the horizon.
    const seaGrad = ctx.createLinearGradient(0, seaTop, 0, seaBottom);
    seaGrad.addColorStop(0, horizonSea);
    seaGrad.addColorStop(0.34, mixColor(horizonSea, deepSea, 0.55));
    seaGrad.addColorStop(1, deepSea);
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, seaTop, width, seaBottom - seaTop);

    // Soft coastal haze just above the waterline.
    const hazeTop = seaTop - height * 0.055;
    const hazeBottom = seaTop + height * 0.035;
    const haze = ctx.createLinearGradient(0, hazeTop, 0, hazeBottom);
    haze.addColorStop(0, rgba(horizonSea, 0));
    haze.addColorStop(0.55, rgba(horizonSea, 0.34));
    haze.addColorStop(1, rgba(horizonSea, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, hazeTop, width, hazeBottom - hazeTop);

    // One or two soft tropical islands with miniature palm silhouettes.
    const islandPeriod = Math.max(width + 360, 720);
    const islandOffset = computeLayerOffset(camX, 0.08, islandPeriod);
    for (let i = 0; i < 2; i += 1) {
      let ix =
        i * islandPeriod * 0.54 +
        hash01(i * 7.3 + 1.7) * islandPeriod * 0.34 -
        islandOffset;
      ix = (((ix + 120) % islandPeriod) + islandPeriod) % islandPeriod - 120;
      if (ix < -170 || ix > width + 170) {
        continue;
      }
      const iy =
        seaTop - height * (0.003 + hash01(i * 2.1 + 3.9) * 0.012);
      const islandWidth = 84 + hash01(i * 9.7 + 2.3) * 108;
      const islandHeight = 16 + hash01(i * 5.9 + 6.1) * 16;

      ctx.fillStyle = island;
      ctx.beginPath();
      ctx.moveTo(ix - islandWidth * 0.5, iy);
      ctx.quadraticCurveTo(
        ix - islandWidth * 0.31,
        iy - islandHeight * 1.02,
        ix - islandWidth * 0.12,
        iy - islandHeight * 0.94,
      );
      ctx.quadraticCurveTo(
        ix + islandWidth * 0.02,
        iy - islandHeight * 0.58,
        ix + islandWidth * 0.2,
        iy - islandHeight * 0.88,
      );
      ctx.quadraticCurveTo(
        ix + islandWidth * 0.34,
        iy - islandHeight * 0.5,
        ix + islandWidth * 0.5,
        iy,
      );
      ctx.closePath();
      ctx.fill();

      // Warm rim light along the island crown.
      ctx.strokeStyle = rgba(islandRim, 0.38);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ix - islandWidth * 0.34, iy - islandHeight * 0.7);
      ctx.quadraticCurveTo(
        ix - islandWidth * 0.12,
        iy - islandHeight * 0.98,
        ix + islandWidth * 0.1,
        iy - islandHeight * 0.8,
      );
      ctx.stroke();

      const palmCount = islandWidth > 150 ? 3 : 2;
      ctx.strokeStyle = island;
      for (let j = 0; j < palmCount; j += 1) {
        const px =
          ix + (j - (palmCount - 1) * 0.5) * islandWidth * 0.15;
        const py = iy - islandHeight * (0.34 + hash01(i * 4.1 + j * 6.7) * 0.2);
        const trunkHeight = 9 + hash01(i * 8.3 + j * 3.1) * 9;
        const lean = (hash01(i * 2.7 + j * 9.9) - 0.5) * 6;
        const crownX = px + lean;
        const crownY = py - trunkHeight;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(
          px + lean * 0.35,
          py - trunkHeight * 0.55,
          crownX,
          crownY,
        );
        ctx.stroke();

        const fronds: Array<[number, number]> = [
          [-7, -4],
          [-4, -6.5],
          [4, -6.5],
          [7, -4],
          [5, 0.5],
          [-5, 0.5],
        ];
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const [dx, dy] of fronds) {
          ctx.moveTo(crownX, crownY);
          ctx.quadraticCurveTo(
            crownX + dx * 0.5,
            crownY + dy * 0.5 - 1.5,
            crownX + dx,
            crownY + dy,
          );
        }
        ctx.stroke();
      }
    }

    // Slow shimmering pixel highlights that drift with the camera.
    const glintCount = 30;
    const glintWrap = width + 80;
    for (let i = 0; i < glintCount; i += 1) {
      const shimmer =
        0.32 +
        0.68 * Math.max(0, Math.sin(now * 0.0012 + i * 1.73));
      let gx =
        (i * 0.618 * width +
          now * (0.004 + (i % 4) * 0.0012) -
          camX * 0.16) %
        glintWrap;
      if (gx < 0) {
        gx += glintWrap;
      }
      gx -= 40;
      const gy =
        seaTop +
        height * (0.02 + hash01(i * 4.1 + 1.3) * 0.19) +
        Math.sin(now * 0.0008 + i * 0.9) * 1.5;
      ctx.globalAlpha = alpha * shimmer * (0.34 + (1 - night) * 0.4);
      ctx.fillStyle = glint;
      ctx.fillRect(gx, gy, 2 + (i % 4) * 1.6 + shimmer * 2.4, 1);
      if (i % 3 === 0) {
        ctx.fillRect(gx + 3, gy + 2, 2 + shimmer * 1.5, 1);
      }
    }

    // A handful of gulls gliding below the clouds, wings gently flapping.
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = rgba(
      mixColor('#0f172a', '#cbd5e1', night * 0.55),
      0.82,
    );
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    const gullWrap = width + 120;
    for (let i = 0; i < 5; i += 1) {
      let gx =
        (i * 0.205 * width +
          now * (0.004 + hash01(i * 3.3 + 2.7) * 0.003) -
          camX * 0.22) %
        gullWrap;
      if (gx < 0) {
        gx += gullWrap;
      }
      gx -= 60;
      const gy =
        seaTop -
        height * (0.06 + hash01(i * 2.3 + 5.1) * 0.17) +
        Math.sin(now * 0.0007 + i * 1.4) * 5;
      const flap =
        Math.sin(now * 0.0026 + i * 1.7 + hash01(i * 5.1) * 2) * 2.1;
      const wing = 3.5 + hash01(i * 8.3 + 1.1) * 2.6;
      ctx.beginPath();
      ctx.moveTo(gx - wing, gy - flap);
      ctx.lineTo(gx, gy + 0.7);
      ctx.lineTo(gx + wing, gy - flap);
      ctx.stroke();
    }

    ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Underworld cave backdrop, obsidian pillars, ruined keeps and embers. */
  private drawUnderworldParallax(
    weights: ParallaxWeights,
    width: number,
    height: number,
    now: number,
    camX: number,
  ): void {
    const ctx = this.ctx;
    const alpha = weights.underworldWeight;
    ctx.save();
    ctx.globalAlpha = alpha;
    const cave = ctx.createLinearGradient(0, 0, 0, height);
    cave.addColorStop(0, '#16070a');
    cave.addColorStop(0.55, '#2a0e0d');
    cave.addColorStop(1, '#12070a');
    ctx.fillStyle = cave;
    ctx.fillRect(0, 0, width, height);

    const pulse = 0.72 + 0.28 * Math.sin(now * 0.0011);
    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 1.08,
      10,
      width * 0.5,
      height * 1.08,
      width * 0.78,
    );
    glow.addColorStop(0, `rgba(255, 132, 48, ${(0.3 * pulse).toFixed(3)})`);
    glow.addColorStop(0.45, 'rgba(239, 68, 68, 0.1)');
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, height * 0.5, width, height * 0.5);

    const leftGlow = ctx.createRadialGradient(
      width * 0.16,
      height * 1.02,
      6,
      width * 0.16,
      height * 1.02,
      width * 0.36,
    );
    leftGlow.addColorStop(0, `rgba(251, 146, 60, ${(0.14 * (1.3 - pulse)).toFixed(3)})`);
    leftGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, height * 0.58, width * 0.6, height * 0.42);

    // Far obsidian pillars (parallax 0.18).
    const pillarPeriod = 760;
    const pillarOffset = computeLayerOffset(camX, 0.18, pillarPeriod);
    const pillarBlocks = Math.ceil(width / pillarPeriod) + 2;
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = '#0a0509';
    for (let tile = -1; tile <= pillarBlocks; tile += 1) {
      const segmentStart = tile * pillarPeriod - pillarOffset;
      for (let j = 0; j < 4; j += 1) {
        const sx =
          segmentStart +
          pillarPeriod * (0.13 + j * 0.24) +
          hash01(tile * 3.1 + j * 8.9) * 36;
        if (sx < -70 || sx > width + 70) {
          continue;
        }
        const pillarWidth = 24 + hash01(tile * 5.7 + j * 4.3) * 34;
        const pillarHeight =
          height * (0.32 + hash01(tile * 7.9 + j * 2.7) * 0.4);
        const top = height - pillarHeight;
        ctx.beginPath();
        ctx.moveTo(sx - pillarWidth * 0.5, height + 12);
        ctx.lineTo(sx - pillarWidth * 0.44, top + pillarWidth * 0.24);
        ctx.lineTo(sx - pillarWidth * 0.08, top);
        ctx.lineTo(sx + pillarWidth * 0.36, top + pillarWidth * 0.14);
        ctx.lineTo(sx + pillarWidth * 0.5, height + 12);
        ctx.closePath();
        ctx.fill();
      }
    }
    // A faint ember rim on the nearest obsidian edges.
    ctx.globalAlpha = alpha * 0.12;
    ctx.fillStyle = '#f97316';
    for (let tile = -1; tile <= pillarBlocks; tile += 1) {
      const sx =
        tile * pillarPeriod -
        pillarOffset +
        pillarPeriod * 0.13 +
        hash01(tile * 3.1) * 36;
      if (sx > -60 && sx < width + 60) {
        ctx.fillRect(
          sx - 12,
          height - height * 0.28,
          2,
          height * 0.28,
        );
      }
    }

    // Mid ruined hell-keep towers (parallax 0.30).
    const keepPeriod = 680;
    const keepOffset = computeLayerOffset(camX, 0.3, keepPeriod);
    const keepBlocks = Math.ceil(width / keepPeriod) + 2;
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = '#1a0a10';
    for (let tile = -1; tile <= keepBlocks; tile += 1) {
      const segmentStart = tile * keepPeriod - keepOffset;
      for (let j = 0; j < 3; j += 1) {
        const sx =
          segmentStart +
          keepPeriod * (0.18 + j * 0.3) +
          hash01(tile * 11.7 + j * 2.9) * 30;
        if (sx < -70 || sx > width + 70) {
          continue;
        }
        const towerWidth = 30 + hash01(tile * 4.3 + j * 9.1) * 26;
        const towerHeight =
          height * (0.16 + hash01(tile * 6.7 + j * 3.3) * 0.23);
        const top = height - towerHeight;
        ctx.fillRect(sx - towerWidth * 0.5, top, towerWidth, towerHeight + 8);
        for (let merlon = 0; merlon < 3; merlon += 1) {
          if (hash01(tile * 2.1 + j * 5.7 + merlon) > 0.28) {
            ctx.fillRect(
              sx - towerWidth * 0.5 + (merlon * towerWidth) / 3,
              top - 7,
              towerWidth / 4,
              8,
            );
          }
        }
        // A ruined, jagged shoulder on one side of the keep.
        ctx.fillRect(
          sx + towerWidth * 0.5,
          top + towerHeight * 0.22,
          towerWidth * 0.32,
          towerHeight * 0.78,
        );
      }
    }
    // Ember-lit keep windows.
    ctx.globalAlpha = alpha * 0.5;
    ctx.fillStyle = '#fb923c';
    for (let tile = -1; tile <= keepBlocks; tile += 1) {
      const segmentStart = tile * keepPeriod - keepOffset;
      for (let j = 0; j < 3; j += 1) {
        const sx =
          segmentStart +
          keepPeriod * (0.18 + j * 0.3) +
          hash01(tile * 11.7 + j * 2.9) * 30;
        if (sx < -40 || sx > width + 40) {
          continue;
        }
        const towerWidth = 30 + hash01(tile * 4.3 + j * 9.1) * 26;
        const towerHeight =
          height * (0.16 + hash01(tile * 6.7 + j * 3.3) * 0.23);
        ctx.fillRect(sx - 2, height - towerHeight + 12, 3, 4);
        ctx.fillRect(sx + towerWidth * 0.24, height - towerHeight + 24, 3, 4);
      }
    }

    // Twenty-two deterministically animated embers, no per-frame arrays.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 22; i += 1) {
      const speed = 0.000018 + (i % 6) * 0.000004;
      const progress =
        (now * speed + i * 0.137 + (i % 7) * 0.031) % 1;
      const sway =
        Math.sin(now * 0.0012 + i * 2.13) * (8 + (i % 4) * 5);
      const x = ((i * 0.6180339 + 0.07) % 1) * width + sway;
      const y = height - progress * height * 0.82;
      const fade = Math.min(1, progress * 5, (1 - progress) * 3);
      const size = 1 + (i % 3) * 0.8;
      ctx.globalAlpha = clamp01(alpha * fade * 0.2);
      ctx.fillStyle = i % 4 === 0 ? '#facc15' : '#fb923c';
      ctx.beginPath();
      ctx.arc(x, y, size * 2.4, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = clamp01(alpha * fade * 0.86);
      ctx.fillStyle = i % 3 === 0 ? '#fde68a' : '#f97316';
      ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** v2.21.0 warm flowing golden highlights over the baked honey tile. */
  private drawHoneyTileOverlay(
    ctx: CanvasRenderingContext2D,
    tx: number,
    ty: number,
    screenX: number,
    screenY: number,
    nowMs: number,
  ): void {
    const wave = Math.sin(nowMs * 0.0016 + tx * 0.7 + ty * 0.31);
    const shimmer = Math.sin(nowMs * 0.0022 + tx * 0.43 - ty * 0.57);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 226, 138, 0.18)';
    ctx.fillRect(screenX, screenY + ((wave + 1) * 3) | 0, TILE_SIZE, 2);
    ctx.fillStyle = 'rgba(255, 205, 80, 0.16)';
    ctx.fillRect(
      screenX + (((shimmer + 1) * 6) | 0),
      screenY + 9,
      4,
      1,
    );
    ctx.fillStyle = 'rgba(255, 248, 214, 0.34)';
    ctx.fillRect(screenX + 3 + ((wave + 1) * 2 | 0), screenY + 3, 3, 1);
    ctx.restore();
  }

  /**
   * v2.19.0 abandoned-rail baker. Flat rails use two bright steel lines over
   * timber sleepers; neighbours one row up/down become pixel-stepped 45°
   * ramps, and a missing neighbour on either side paints a wooden end bumper.
   */
  private drawBakedMinecartTrack(
    ctx: CanvasRenderingContext2D,
    world: WorldData,
    tx: number,
    ty: number,
    screenX: number,
    screenY: number,
  ): void {
    const info = getTrackNeighborInfo(world, tx, ty);
    const leftX = screenX;
    const rightX = screenX + TILE_SIZE - 1;

    // Sleepers and dark underside.
    ctx.fillStyle = '#3b2a1a';
    ctx.fillRect(screenX + 1, screenY + 12, TILE_SIZE - 2, 3);
    ctx.fillStyle = '#6b4728';
    for (const sleeperX of [2, 7, 12]) {
      ctx.fillRect(screenX + sleeperX, screenY + 10, 2, 4);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(screenX + sleeperX, screenY + 10, 1, 3);
      ctx.fillStyle = '#6b4728';
    }

    // Twin horizontal rails.
    ctx.fillStyle = '#475569';
    ctx.fillRect(screenX, screenY + 7, TILE_SIZE, 2);
    ctx.fillRect(screenX, screenY + 10, TILE_SIZE, 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(screenX, screenY + 6, TILE_SIZE, 1);
    ctx.fillRect(screenX, screenY + 9, TILE_SIZE, 1);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(screenX + 1, screenY + 6, 5, 1);
    ctx.fillRect(screenX + 9, screenY + 9, 4, 1);

    const drawRamp = (direction: 1 | -1, rise: 1 | -1): void => {
      const edgeX = direction === 1 ? rightX : leftX;
      for (let step = 0; step <= 8; step += 1) {
        const t = step / 8;
        const x = Math.round(
          screenX + TILE_SIZE / 2 + direction * t * (TILE_SIZE / 2 - 1),
        );
        const railY = Math.round(
          screenY + 9 + rise * -t * (TILE_SIZE / 2 - 1),
        );
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x, railY, 2, 1);
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, railY + 2, 1, 1);
      }
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(edgeX, screenY + (rise === -1 ? 0 : TILE_SIZE - 1), 1, 1);
    };

    if (info.rightUp) {
      drawRamp(1, -1);
    } else if (info.rightDown) {
      drawRamp(1, 1);
    }
    if (info.leftUp) {
      drawRamp(-1, -1);
    } else if (info.leftDown) {
      drawRamp(-1, 1);
    }

    if (info.isEndLeft) {
      ctx.fillStyle = '#3b2114';
      ctx.fillRect(screenX, screenY + 3, 3, 11);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(screenX + 1, screenY + 4, 2, 9);
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(screenX + 1, screenY + 4, 1, 2);
    }
    if (info.isEndRight) {
      ctx.fillStyle = '#3b2114';
      ctx.fillRect(rightX - 2, screenY + 3, 3, 11);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(rightX - 2, screenY + 4, 2, 9);
      ctx.fillStyle = '#d6a84a';
      ctx.fillRect(rightX - 1, screenY + 4, 1, 2);
    }
  }

  /**
   * Bakes the immutable terrain of one chunk into an offscreen canvas so the
   * render loop can stream the giant world with one `drawImage` per chunk.
   */
  private bakeStaticChunk(
    chunk: ChunkEntry<HTMLCanvasElement>,
    world: WorldData,
  ): HTMLCanvasElement {
    const width = (chunk.maxTx - chunk.minTx + 1) * TILE_SIZE;
    const height = (chunk.maxTy - chunk.minTy + 1) * TILE_SIZE;
    let canvas = chunk.surface;
    if (!canvas || canvas.width !== width || canvas.height !== height) {
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return canvas;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);

    const walls = world.walls;
    const underworldStartY = world.underworldStartY ?? UNDERWORLD_START_Y;

    for (let ty = chunk.minTy; ty <= chunk.maxTy; ty += 1) {
      for (let tx = chunk.minTx; tx <= chunk.maxTx; tx += 1) {
        const index = ty * world.width + tx;
        const tile = world.tiles[index] as TileType;
        const screenX = (tx - chunk.minTx) * TILE_SIZE;
        const screenY = (ty - chunk.minTy) * TILE_SIZE;
        const underground = ty > (world.surfaceHeights[tx] ?? world.height);
        const wall = walls !== undefined ? walls[index] : WallType.None;
        const hasDungeonWall = wall === WallType.DungeonWall;
        const hasLihzahrdWall = wall === WallType.LihzahrdWall;
        const hasAetherWall = wall === WallType.AetherWall;
        const hasLandmarkWall =
          hasDungeonWall || hasLihzahrdWall || hasAetherWall;

        // Background wood wall: same timber family as foreground wood blocks,
        // but ~35% darker and desaturated so rooms read as recessed interiors.
        if (wall === WallType.WoodWall) {
          const woodWall = TERRARIA_PALETTE.forest.bg_wall;
          ctx.fillStyle = woodWall.wood;
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
          for (let row = 0; row < 4; row += 1) {
            const plankY = screenY + row * 4;
            ctx.fillStyle = row % 2 === 0 ? woodWall.wood : woodWall.dirt;
            ctx.fillRect(screenX, plankY, TILE_SIZE, 3);
            ctx.fillStyle = woodWall.edge_shadow;
            ctx.fillRect(screenX, plankY + 3, TILE_SIZE, 1);
          }
          ctx.fillStyle = woodWall.edge_shadow;
          ctx.fillRect(screenX + 5, screenY, 1, TILE_SIZE);
          ctx.fillRect(screenX + 12, screenY, 1, TILE_SIZE);
          applyWallProceduralNoiseAndRoughness(
            ctx,
            'wood',
            tx,
            ty,
            screenX,
            screenY,
          );
          if (tile === TileType.Air || !TILE_DEFS[tile].opaque) {
            drawCavernContactAO(ctx, world, tx, ty, screenX, screenY);
          }
        }

        if (hasDungeonWall) {
          ctx.fillStyle = '#141d2c';
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
          for (let row = 0; row < 4; row += 1) {
            const brickY = screenY + row * 4;
            const offset = row % 2 === 0 ? 0 : 5;
            for (let bx = -offset; bx < TILE_SIZE; bx += 10) {
              const left = Math.max(0, bx);
              const brickWidth = Math.min(9, TILE_SIZE - left);
              if (brickWidth <= 0) {
                continue;
              }
              ctx.fillStyle = row % 2 === 0 ? '#243147' : '#1e2a3d';
              ctx.fillRect(screenX + left, brickY + 1, brickWidth, 2);
              ctx.fillStyle = '#33445f';
              ctx.fillRect(screenX + left, brickY + 1, Math.min(brickWidth, 4), 1);
            }
          }
          ctx.fillStyle = '#0e1521';
          ctx.fillRect(screenX, screenY + 3, TILE_SIZE, 1);
          ctx.fillRect(screenX, screenY + 7, TILE_SIZE, 1);
          ctx.fillRect(screenX, screenY + 11, TILE_SIZE, 1);
          ctx.fillRect(screenX, screenY + 15, TILE_SIZE, 1);
          applyWallProceduralNoiseAndRoughness(
            ctx,
            'dungeon',
            tx,
            ty,
            screenX,
            screenY,
          );
          if (tile === TileType.Air || !TILE_DEFS[tile].opaque) {
            drawCavernContactAO(ctx, world, tx, ty, screenX, screenY);
          }
        }

        if (hasLihzahrdWall) {
          drawLihzahrdWallTile(ctx, tx, ty, screenX, screenY);
          if (tile === TileType.Air || !TILE_DEFS[tile].opaque) {
            drawCavernContactAO(ctx, world, tx, ty, screenX, screenY);
          }
        }

        if (hasAetherWall) {
          drawAetherWallTile(ctx, tx, ty, screenX, screenY);
          if (tile === TileType.Air || !TILE_DEFS[tile].opaque) {
            drawCavernContactAO(ctx, world, tx, ty, screenX, screenY);
          }
        }

        // Stratified cavern backdrop. The translucent underworld bedrock is
        // painted per-frame in the overlay pass because it reacts to the
        // player being inside the underworld.
        if (
          !hasLandmarkWall &&
          underground &&
          ty < underworldStartY &&
          (tile === TileType.Air || !TILE_DEFS[tile].opaque)
        ) {
          drawStratifiedCavernBackdrop(ctx, world, tx, ty, screenX, screenY);
          applyWallProceduralNoiseAndRoughness(
            ctx,
            'cavern',
            tx,
            ty,
            screenX,
            screenY,
          );
        }

        // Only static, non-animated foreground sprites are cached here.
        // Organic tree canopies sway in world space, so square leaf tiles are
        // never blitted; trunks use the dedicated pixel-art trunk renderer.
        if (tile === TileType.TreeTrunk) {
          drawTerrariaTreeTrunkTile(ctx, world, tx, ty, screenX, screenY);
        } else if (tile === TileType.MinecartTrack) {
          this.drawBakedMinecartTrack(ctx, world, tx, ty, screenX, screenY);
        } else if (
          tile !== TileType.Air &&
          tile !== TileType.WaterTile &&
          tile !== TileType.LavaTile &&
          tile !== TileType.Torch &&
          tile !== TileType.Campfire &&
          tile !== TileType.TreeLeaves
        ) {
          const slope = getTileSlope(world, tx, ty);
          const sloped = slope !== TileSlope.Full;
          if (sloped) {
            ctx.save();
            ctx.beginPath();
            traceTileSlopePath(ctx, slope, screenX, screenY);
            ctx.clip();
          }
          const sprite = this.atlas.getTileSprite(tile);
          if (sprite) {
            ctx.drawImage(sprite, screenX, screenY, TILE_SIZE, TILE_SIZE);
          }
          drawTerrariaTileFraming(ctx, world, tx, ty, screenX, screenY);
          drawTileMaterialDetail(ctx, world, tile, tx, ty, screenX, screenY);
          applyTileProceduralNoiseAndRoughness(
            ctx,
            world,
            tile,
            tx,
            ty,
            screenX,
            screenY,
          );
          if (sloped) {
            ctx.restore();
            strokeTileSlopeEdges(ctx, slope, screenX, screenY);
          }
        }
      }
    }

    return canvas;
  }

  /**
   * v2.22.0: while a wrench or wire cutter is held, paint the red circuit grid
   * over visible tiles with node dots and 1px connection lines.
   */
  private drawWireOverlay(state: GameState): void {
    const world = state.world;
    if (!world.wires) {
      return;
    }
    const activeSlot = state.player.shiftAutoToolSlot ?? state.player.selectedSlot;
    const held = state.player.inventory[activeSlot];
    if (!held || !isWiringTool(held.itemId)) {
      return;
    }
    const camera = state.camera;
    const startTx = Math.max(0, Math.floor(camera.x / TILE_SIZE) - 1);
    const endTx = Math.min(
      world.width - 1,
      Math.floor((camera.x + camera.width) / TILE_SIZE) + 1,
    );
    const startTy = Math.max(0, Math.floor(camera.y / TILE_SIZE) - 1);
    const endTy = Math.min(
      world.height - 1,
      Math.floor((camera.y + camera.height) / TILE_SIZE) + 1,
    );
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.78)';
    ctx.lineWidth = 1.6;
    for (let ty = startTy; ty <= endTy; ty += 1) {
      for (let tx = startTx; tx <= endTx; tx += 1) {
        if (!hasWire(world, tx, ty)) {
          continue;
        }
        const centerX = tx * TILE_SIZE + TILE_SIZE / 2;
        const centerY = ty * TILE_SIZE + TILE_SIZE / 2;
        if (hasWire(world, tx + 1, ty)) {
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.lineTo(centerX + TILE_SIZE, centerY);
          ctx.stroke();
        }
        if (hasWire(world, tx, ty + 1)) {
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.lineTo(centerX, centerY + TILE_SIZE);
          ctx.stroke();
        }
        ctx.fillRect(centerX - 2, centerY - 2, 4, 4);
      }
    }
    ctx.restore();
  }

  private drawWorldTiles(state: GameState): WorldPassInfo {
    const { world } = state;
    const camera = state.camera;
    const camX = Math.floor(camera.x);
    const camY = Math.floor(camera.y);
    const startTx = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const endTx = Math.min(
      world.width - 1,
      Math.floor((camX + camera.width) / TILE_SIZE) + 1,
    );
    const startTy = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const endTy = Math.min(
      world.height - 1,
      Math.floor((camY + camera.height) / TILE_SIZE) + 1,
    );
    const ctx = this.ctx;
    const emitters: LightEmitterTile[] = [];
    const nowMs = performance.now();
    const walls = world.walls;
    const playerTy = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const inUnderworld =
      playerTy >= (world.underworldStartY ?? UNDERWORLD_START_Y) - 4;

    // Chunked partial loading: static terrain is baked into offscreen canvases
    // and blitted with one drawImage per visible chunk.
    const visibleChunks = this.chunkManager.updateStreamingWindow(world, camera, {
      bakeChunk: (chunk, chunkWorld) => this.bakeStaticChunk(chunk, chunkWorld),
    });
    for (const chunk of visibleChunks) {
      let surface = chunk.surface;
      if (surface === null) {
        // Initial warp / world load: bake immediately so the viewport never
        // shows a missing or black chunk square.
        surface = this.bakeStaticChunk(chunk, world);
        chunk.surface = surface;
        chunk.dirty = false;
      }
      ctx.drawImage(surface, chunk.minTx * TILE_SIZE, chunk.minTy * TILE_SIZE);
    }

    // Organic swaying pixel-art canopies are drawn in world space above the
    // baked terrain, immediately after the static chunks.
    drawTerrariaTreeCanopies(
      ctx,
      state,
      startTx,
      endTx,
      startTy,
      endTy,
      nowMs,
    );

    // Lightweight viewport overlay: animated tiles, underworld haze and the
    // dynamic light emitter collection all stay per-frame.
    for (let ty = startTy; ty <= endTy; ty += 1) {
      for (let tx = startTx; tx <= endTx; tx += 1) {
        const index = ty * world.width + tx;
        const tile = world.tiles[index] as TileType;
        const screenX = tx * TILE_SIZE;
        const screenY = ty * TILE_SIZE;

        if (
          inUnderworld &&
          (walls === undefined ||
            (walls[index] !== WallType.DungeonWall &&
              walls[index] !== WallType.LihzahrdWall &&
              walls[index] !== WallType.AetherWall)) &&
          ty > (world.surfaceHeights[tx] ?? world.height) &&
          (tile === TileType.Air || !TILE_DEFS[tile].opaque)
        ) {
          const variation = (tx * 7 + ty * 13) % 3;
          // Scorched crimson bedrock stays translucent so the underworld
          // parallax cavern, pillars and embers remain visible behind it.
          ctx.fillStyle =
            variation === 0
              ? 'rgba(43, 17, 17, 0.42)'
              : variation === 1
                ? 'rgba(56, 20, 20, 0.42)'
                : 'rgba(49, 18, 18, 0.42)';
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
          const fleckX = screenX + ((tx * 5 + ty * 3) % 12) + 2;
          const fleckY = screenY + ((tx * 11 + ty * 7) % 11) + 2;
          ctx.fillStyle = 'rgba(255, 118, 64, 0.09)';
          ctx.fillRect(fleckX, fleckY, 2, 1);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          ctx.fillRect(
            screenX + ((tx * 3 + ty * 9) % 13) + 1,
            screenY + ((tx * 13 + ty * 5) % 13) + 1,
            1,
            2,
          );
          ctx.fillStyle = 'rgba(239, 68, 68, 0.05)';
          ctx.fillRect(
            screenX + ((tx * 17 + ty * 29) % 12),
            screenY + ((ty * 19 + tx * 23) % 12),
            3,
            2,
          );
        }

        if (tile === TileType.HerbCrop) {
          const plot = world.herbPlots?.[`${tx},${ty}`];
          if (plot?.bloomed) {
            const herbColor =
              plot.kind === 'daybloom'
                ? '#facc15'
                : plot.kind === 'moonglow'
                  ? '#38bdf8'
                  : plot.kind === 'blinkroot'
                    ? '#f59e0b'
                    : '#f97316';
            const pulse = 0.45 + 0.25 * Math.sin(nowMs * 0.006 + tx * 0.7 + ty * 0.4);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const glow = ctx.createRadialGradient(
              screenX + TILE_SIZE / 2,
              screenY + TILE_SIZE / 2,
              1,
              screenX + TILE_SIZE / 2,
              screenY + TILE_SIZE / 2,
              14,
            );
            glow.addColorStop(0, herbColor);
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalAlpha = pulse;
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(
              screenX + TILE_SIZE / 2,
              screenY + TILE_SIZE / 2,
              14,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.restore();
          }
        }

        if (tile === TileType.HoneyTile) {
          this.drawHoneyTileOverlay(
            ctx,
            tx,
            ty,
            screenX,
            screenY,
            nowMs,
          );
        }

        if (
          tile === TileType.LavaTile ||
          tile === TileType.Torch ||
          tile === TileType.Campfire
        ) {
          const slope = getTileSlope(world, tx, ty);
          const sloped = slope !== TileSlope.Full;
          if (sloped) {
            ctx.save();
            ctx.beginPath();
            traceTileSlopePath(ctx, slope, screenX, screenY);
            ctx.clip();
          }
          const sprite = this.atlas.getTileSprite(tile);
          if (sprite) {
            ctx.drawImage(sprite, screenX, screenY, TILE_SIZE, TILE_SIZE);
          }
          if (sloped) {
            ctx.restore();
            strokeTileSlopeEdges(ctx, slope, screenX, screenY);
          }
        }

        if (
          tile === TileType.Torch ||
          tile === TileType.Campfire ||
          tile === TileType.LavaTile ||
          tile === TileType.LifeCrystal ||
          tile === TileType.DemoniteOre ||
          tile === TileType.Hellstone ||
          tile === TileType.MythrilOre ||
          tile === TileType.AdamantiteOre ||
          tile === TileType.GemOre ||
          tile === TileType.GlowingMushroomGrass ||
          tile === TileType.GlowingMushroom ||
          tile === TileType.CrystalShardBlock ||
          tile === TileType.Furnace ||
          tile === TileType.MythrilAnvil ||
          tile === TileType.AlchemyTable ||
          // v2.17.0 Jungle Temple altar and Aether Shimmer pools.
          tile === TileType.LihzahrdAltar ||
          tile === TileType.ShimmerLiquid
        ) {
          emitters.push({ tx, ty, tile });
        }
      }
    }

    // Light-reactive biome water backdrop, painted before entities so
    // submerged characters are later veiled by the foreground pass.
    drawLitWaterBackdrop(
      ctx,
      state,
      startTx,
      endTx,
      startTy,
      endTy,
      nowMs,
    );

    // Dynamic ShimmerLiquid pass: iridescent ripples and starlight only cover
    // the current viewport, layered over the baked aether liquid sprite.
    drawShimmerLiquidOverlay(
      ctx,
      world,
      startTx,
      endTx,
      startTy,
      endTy,
      nowMs,
    );

    return { startTx, endTx, startTy, endTy, emitters };
  }

  private drawHover(
    state: GameState,
    mouseWorldX: number,
    mouseWorldY: number,
    smartCursor: SmartCursorTarget | null,
    now: number,
  ): void {
    const { world, player } = state;
    const tx = Math.floor(mouseWorldX / TILE_SIZE);
    const ty = Math.floor(mouseWorldY / TILE_SIZE);
    const smartActive =
      smartCursor !== null &&
      smartCursor.tx >= 0 &&
      smartCursor.ty >= 0 &&
      smartCursor.tx < world.width &&
      smartCursor.ty < world.height;
    const activeTarget: SmartCursorTarget | null = smartActive
      ? smartCursor
      : null;
    if (
      activeTarget === null &&
      (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height)
    ) {
      return;
    }
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    const distance =
      Math.hypot(tx * TILE_SIZE + TILE_SIZE / 2 - centerX, ty * TILE_SIZE + TILE_SIZE / 2 - centerY) /
      TILE_SIZE;
    const inReach = distance <= PLAYER_REACH_TILES;
    const ctx = this.ctx;
    const x = tx * TILE_SIZE;
    const y = ty * TILE_SIZE;

    ctx.save();

    if (activeTarget) {
      // Smart cursor takes over the highlight: the classic Terraria pulsing
      // golden target box replaces the raw mouse brackets.
      this.drawSmartCursorHighlight(activeTarget, now);
    } else {
      // Crisp L-shaped corner brackets instead of a heavy boxed tile outline.
      if (inReach) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.08)';
        ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      }
      const bracket = 4;
      const left = x + 1;
      const top = y + 1;
      const right = x + TILE_SIZE - 1;
      const bottom = y + TILE_SIZE - 1;
      ctx.strokeStyle = inReach ? '#fde047' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      // Top-left.
      ctx.moveTo(left + bracket, top);
      ctx.lineTo(left, top);
      ctx.lineTo(left, top + bracket);
      // Top-right.
      ctx.moveTo(right - bracket, top);
      ctx.lineTo(right, top);
      ctx.lineTo(right, top + bracket);
      // Bottom-left.
      ctx.moveTo(left, bottom - bracket);
      ctx.lineTo(left, bottom);
      ctx.lineTo(left + bracket, bottom);
      // Bottom-right.
      ctx.moveTo(right, bottom - bracket);
      ctx.lineTo(right, bottom);
      ctx.lineTo(right - bracket, bottom);
      ctx.stroke();
    }

    const target = player.miningTarget;
    if (target && target.tx === tx && target.ty === ty && target.progress > 0) {
      const stage = Math.max(0, Math.min(3, Math.floor(target.progress * 4)));
      const crack = this.atlas.getCrackSprite(stage);
      if (crack) {
        ctx.drawImage(crack, x, y);
      }
    }

    // Contextual world hover prompt for nearby interactables.
    const prompt = resolveWorldHoverPrompt(state, mouseWorldX, mouseWorldY);
    if (
      prompt !== null &&
      !state.inventoryOpen &&
      !state.shopOpen &&
      !state.checklistOpen &&
      !state.pylonOpen &&
      !state.openStorageChest
    ) {
      const pulse = Math.sin(performance.now() * 0.008) * 2;
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = prompt.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(prompt.worldX, prompt.worldY, 15 + pulse, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;

      const label = `${prompt.title} · ${prompt.action}`;
      ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
      const textWidth = ctx.measureText(label).width;
      const pillHeight = 18;
      const dotRadius = 2.5;
      const paddingX = 8;
      const gap = 6;
      const pillWidth = paddingX * 2 + dotRadius * 2 + gap + textWidth;
      const pillX = prompt.worldX - pillWidth / 2;
      const pillY = prompt.worldY - 28 - pillHeight;

      ctx.fillStyle = 'rgba(6, 11, 22, 0.9)';
      roundedRect(ctx, pillX, pillY, pillWidth, pillHeight, 6);
      ctx.fill();
      ctx.strokeStyle = prompt.accent;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = prompt.accent;
      ctx.beginPath();
      ctx.arc(pillX + paddingX + dotRadius, pillY + pillHeight / 2, dotRadius, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        label,
        pillX + paddingX + dotRadius * 2 + gap,
        pillY + pillHeight / 2 + 0.5,
      );
      ctx.textBaseline = 'alphabetic';
    }

    ctx.restore();
  }

  /**
   * Classic Terraria smart-cursor target box: a breathing gold fill, a 2px
   * golden rim with bright pixel corner guards, and a tiny mode dot.
   */
  private drawSmartCursorHighlight(
    target: SmartCursorTarget,
    now: number,
  ): void {
    const ctx = this.ctx;
    const x = target.tx * TILE_SIZE;
    const y = target.ty * TILE_SIZE;
    // Sine pulse keeps the glow between 0.16 and 0.34 opacity.
    const pulse = 0.16 + (Math.sin(now * 0.006) * 0.5 + 0.5) * 0.18;

    ctx.save();

    // Soft golden interior wash, breathing gently with time.
    ctx.fillStyle = rgba('#facc15', pulse);
    ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // 2px golden outer frame.
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // Crisp bright inner keyline so the box reads over any terrain.
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 3.5, y + 3.5, TILE_SIZE - 7, TILE_SIZE - 7);

    // Pixel corner guards: two 2px bars per corner, no antialiasing.
    const guard = 4;
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(x, y, guard, 2);
    ctx.fillRect(x, y, 2, guard);
    ctx.fillRect(x + TILE_SIZE - guard, y, guard, 2);
    ctx.fillRect(x + TILE_SIZE - 2, y, 2, guard);
    ctx.fillRect(x, y + TILE_SIZE - 2, guard, 2);
    ctx.fillRect(x, y + TILE_SIZE - guard, 2, guard);
    ctx.fillRect(x + TILE_SIZE - guard, y + TILE_SIZE - 2, guard, 2);
    ctx.fillRect(x + TILE_SIZE - 2, y + TILE_SIZE - guard, 2, guard);

    // Top-right micro mode dot with a dark socket so it never muddies.
    const modeColor = SMART_CURSOR_MODE_COLORS[target.mode] ?? '#facc15';
    const dotX = x + TILE_SIZE - 4;
    const dotY = y + 4;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 2.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = modeColor;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 1.5, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  private drawDrops(state: GameState, now: number): void {
    const ctx = this.ctx;
    for (const drop of state.drops) {
      const icon = this.atlas.getItemIcon(drop.itemId);
      const bob = Math.sin(now * 0.004 + drop.id * 1.7) * 2;
      const x = Math.round(drop.x - 6);
      const y = Math.round(drop.y - 6 + bob);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y + 8, 6, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.shadowColor = ITEMS[drop.itemId].accentColor ?? ITEMS[drop.itemId].color;
      ctx.shadowBlur = 7;
      ctx.drawImage(icon, x, y, 12, 12);
      ctx.restore();
    }
  }

  private drawEnemies(state: GameState, now: number): void {
    const camera = state.camera;
    const gfx = getGraphicsSettings();
    for (const enemy of state.enemies) {
      if (
        enemy.x + enemy.width < camera.x - 48 ||
        enemy.x > camera.x + camera.width + 48 ||
        enemy.y + enemy.height < camera.y - 48 ||
        enemy.y > camera.y + camera.height + 48
      ) {
        continue;
      }
      if (enemy.onGround) {
        drawEntityGroundingAO(
          this.ctx,
          enemy.x + enemy.width / 2,
          enemy.y + enemy.height,
          Math.max(6, enemy.width * 0.45),
          true,
          0,
          gfx.aoEnabled,
          gfx.aoStrength,
        );
      }
      const hitWhiteFlash = (enemy.hitFlashTimer ?? 0) > 0;
      if (hitWhiteFlash) {
        // Crisp pure-white impact frame for both sprite-backed and procedural
        // bodies; the enemy's own save/restore pair clears it afterwards.
        this.ctx.save();
        this.ctx.filter = 'brightness(8) contrast(2) saturate(0)';
      }

      let bodyDrawn = false;
      if (drawTerrariaPixelMob(this.ctx, enemy, now)) {
        bodyDrawn = true;
      } else if (drawCavernEnemy(this.ctx, enemy, now)) {
        bodyDrawn = true;
      } else if (drawBiomeMob(this.ctx, enemy, now)) {
        bodyDrawn = true;
      } else if (drawInvasionEnemy(this.ctx, enemy, now)) {
        bodyDrawn = true;
      } else if (drawHarpyEnemy(this.ctx, enemy, now)) {
        bodyDrawn = true;
      } else if (drawCelestialEnemy(this.ctx, enemy, now)) {
        bodyDrawn = true;
      }
      if (!bodyDrawn) {
        switch (enemy.kind) {
          case 'slime':
            this.drawSlime(enemy, now);
            break;
          case 'zombie':
            this.drawZombie(enemy);
            break;
          case 'eye_minion':
            this.drawEyeMinion(enemy, now);
            break;
          case 'eater':
            this.drawEater(enemy, now);
            break;
          case 'ice_slime':
            this.drawIceSlime(enemy, now);
            break;
          case 'antlion':
            this.drawAntlion(enemy, now);
            break;
          case 'hornet':
            this.drawHornet(enemy, now);
            break;
        }
      }

      if (hitWhiteFlash) {
        this.ctx.restore();
      }
      if ((enemy.ichorTimer ?? 0) > 0) {
        // v2.20.0 Ichor shred: a faint pulsing golden rim on the enemy body.
        const pulse = 0.18 + Math.sin(now * 0.012 + enemy.id) * 0.08;
        this.ctx.save();
        this.ctx.globalCompositeOperation = 'lighter';
        this.ctx.globalAlpha = Math.max(0.08, pulse);
        this.ctx.fillStyle = '#facc15';
        this.ctx.fillRect(
          Math.round(enemy.x) - 1,
          Math.round(enemy.y) - 1,
          Math.round(enemy.width) + 2,
          Math.round(enemy.height) + 2,
        );
        this.ctx.restore();
      }
      this.drawEnemyHealth(enemy);
    }
  }

  private drawNpcs(
    state: GameState,
    now: number,
  ): void {
    const npcs = state.npcs;
    if (!npcs) {
      return;
    }
    const camera = state.camera;
    const ctx = this.ctx;
    const gfx = getGraphicsSettings();
    const playerCenterX = state.player.x + state.player.width / 2;
    const playerCenterY = state.player.y + state.player.height / 2;
    const nameplateFont = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    const plates: Array<{
      npc: NpcEntity;
      box: NameplateBox;
      alpha: number;
    }> = [];
    ctx.font = nameplateFont;
    for (const npc of npcs) {
      if (
        npc.x + npc.width < camera.x - 64 ||
        npc.x > camera.x + camera.width + 64 ||
        npc.y + npc.height < camera.y - 64 ||
        npc.y > camera.y + camera.height + 64
      ) {
        continue;
      }
      const x = Math.round(npc.x);
      const y = Math.round(npc.y);
      const width = Math.max(10, Math.round(npc.width));
      const height = Math.max(20, Math.round(npc.height));

      ctx.save();
      drawEntityGroundingAO(
        ctx,
        npc.x + npc.width / 2,
        npc.y + npc.height,
        7,
        npc.onGround,
        npc.onGround ? 0 : 16,
        gfx.aoEnabled,
        gfx.aoStrength,
      );

      // All sixteen town NPCs use the shared 18×26 Terraria pixel humanoid.
      // The legacy procedural draws remain as a graceful future-kind fallback.
      if (!drawTerrariaPixelNpc(ctx, npc, x, y, width, height, now)) {
        const drewLegacy =
          drawExtraNpc(ctx, npc, x, y, width, height, now) ||
          drawRosterNpcSprite(ctx, npc, x, y, width, height, now);
        if (!drewLegacy) {
          this.drawNpcFallback(npc, x, y, width, height, now);
        }
      }
      ctx.restore();

      // Submerged NPCs receive the same water veil as the player before the
      // floating nameplate pass.
      const submersion = computeEntitySubmersion(
        state,
        npc.x,
        npc.y,
        npc.width,
        npc.height,
      );
      if (submersion.inWater) {
        drawEntityUnderwaterTint(
          ctx,
          submersion,
          npc.x,
          npc.y,
          npc.width,
          npc.height,
          now,
        );
      }

      // Nameplates are collected and drawn in a second pass so sprites never
      // cover text and clustered town NPCs can be de-overlapped vertically.
      const { label } = getNpcNameplateStyle(npc.kind);
      ctx.font = nameplateFont;
      const plateWidth = Math.ceil(ctx.measureText(label).width) + 10;
      const plateHeight = 14;
      const plateX = Math.round(npc.x + npc.width / 2 - plateWidth / 2);
      const plateY = Math.round(npc.y - 21);
      const npcCenterX = npc.x + npc.width / 2;
      const npcCenterY = npc.y + npc.height / 2;
      const distance = Math.hypot(
        npcCenterX - playerCenterX,
        npcCenterY - playerCenterY,
      );
      plates.push({
        npc,
        box: { id: npc.id, x: plateX, y: plateY, width: plateWidth, height: plateHeight },
        alpha: distance > 240 ? 0.62 : 1,
      });
    }
    if (plates.length === 0) {
      return;
    }
    const laidOut = layoutNpcNameplates(
      plates.map((plate) => plate.box),
      16,
    );
    const plateById = new Map(
      plates.map((plate) => [plate.npc.id, plate] as const),
    );
    for (const box of laidOut) {
      const plate = plateById.get(box.id);
      if (plate) {
        this.drawNpcNameplate(plate.npc, box.x, box.y, plate.alpha);
      }
    }
  }

  /** v2.21.0 bound underground NPCs with rope bindings and a rescue bubble. */
  private drawBoundNpcs(state: GameState, now: number): void {
    const bound = state.world.boundNpcs;
    if (!bound || bound.length === 0) {
      return;
    }
    const camera = state.camera;
    const ctx = this.ctx;
    for (const npc of bound) {
      if (npc.rescued) {
        continue;
      }
      if (
        npc.x + 24 < camera.x - 64 ||
        npc.x - 24 > camera.x + camera.width + 64 ||
        npc.y + 40 < camera.y - 64 ||
        npc.y - 40 > camera.y + camera.height + 64
      ) {
        continue;
      }
      const bob = Math.sin(now * 0.003 + npc.id * 1.7) * 1.2;
      const x = Math.round(npc.x);
      const y = Math.round(npc.y + bob);
      const width = 12;
      const height = 28;
      const goblin = npc.kind === 'goblin_tinkerer';

      ctx.save();
      // Grounding shadow.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x + width / 2, y + height + 1, 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Feet and bound legs.
      ctx.fillStyle = '#3b2413';
      ctx.fillRect(x + 2, y + height - 3, 4, 3);
      ctx.fillRect(x + width - 6, y + height - 3, 4, 3);
      ctx.fillStyle = goblin ? '#3f6212' : '#7c2d12';
      ctx.fillRect(x + 3, y + height - 9, 3, 6);
      ctx.fillRect(x + width - 6, y + height - 9, 3, 6);

      // Torso and arms pinned to the sides.
      ctx.fillStyle = goblin ? '#4d7c0f' : '#b45309';
      ctx.fillRect(x + 1, y + 9, width - 2, 12);
      ctx.fillStyle = goblin ? '#65a30d' : '#d97706';
      ctx.fillRect(x + 2, y + 9, width - 4, 3);
      ctx.fillStyle = goblin ? '#84cc16' : '#f59e0b';
      ctx.fillRect(x + 2, y + 13, 2, 6);
      ctx.fillRect(x + width - 4, y + 13, 2, 6);

      // Head with bright eyes.
      ctx.fillStyle = goblin ? '#4d7c0f' : '#b45309';
      ctx.fillRect(x + 2, y + 1, width - 4, 8);
      ctx.fillStyle = goblin ? '#a3e635' : '#fbbf24';
      ctx.fillRect(x + 3, y + 3, 2, 1);
      ctx.fillRect(x + width - 5, y + 3, 2, 1);
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(x + 4, y + 7, width - 8, 1);

      // Rope bindings circled around chest and ankles.
      ctx.strokeStyle = '#d6b06b';
      ctx.lineWidth = 1;
      for (const bandY of [y + 12, y + 16, y + height - 5]) {
        ctx.beginPath();
        ctx.moveTo(x, bandY);
        ctx.lineTo(x + width, bandY + 1);
        ctx.stroke();
        ctx.strokeStyle = '#8a5a2b';
        ctx.beginPath();
        ctx.moveTo(x, bandY + 2);
        ctx.lineTo(x + width, bandY + 3);
        ctx.stroke();
        ctx.strokeStyle = '#d6b06b';
      }

      // Soft pulsing golden rescue bubble.
      const pulse = 0.75 + Math.sin(now * 0.005 + npc.id) * 0.18;
      ctx.globalAlpha = pulse;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.fillRect(x - 16, y - 30, 44, 14);
      ctx.strokeStyle = '#fbbf24';
      ctx.strokeRect(x - 16.5, y - 30.5, 44, 14);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('点击解救', x + width / 2, y - 20);
      ctx.textAlign = 'start';
      ctx.restore();
    }
  }

  private drawNpcFallback(
    npc: NpcEntity,
    x: number,
    y: number,
    width: number,
    height: number,
    now: number,
  ): void {
    const ctx = this.ctx;
    const dir = npc.facing;
    const bob = Math.sin(now * 0.0035 + npc.id * 1.4) * 1;
    const baseY = y - bob;
    const step = npc.onGround && Math.abs(npc.vx) > 4 ? Math.round(Math.sin(npc.aiTimer * 10) * 1) : 0;

    // Shoes.
    ctx.fillStyle = '#3b2413';
    ctx.fillRect(x + 2, baseY + height - 4 + step, 4, 3);
    ctx.fillRect(x + width - 6, baseY + height - 4 - step, 4, 3);

    if (npc.kind === 'guide') {
      // Green guide tunic and tan trousers.
      ctx.fillStyle = '#7a5a33';
      ctx.fillRect(x + 3, baseY + height - 9, 3, 6);
      ctx.fillRect(x + width - 6, baseY + height - 9, 3, 6);
      ctx.fillStyle = '#2f7d4d';
      ctx.fillRect(x + 1, baseY + 9, width - 2, 11);
      ctx.fillStyle = '#3fa864';
      ctx.fillRect(x + 2, baseY + 9, width - 4, 3);
      ctx.fillStyle = '#1f5c38';
      ctx.fillRect(x + 1, baseY + 17, width - 2, 2);
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(x + 1, baseY + 16, width - 2, 2);
      ctx.fillStyle = '#d4a24c';
      ctx.fillRect(x + width / 2 - 1, baseY + 16, 2, 2);
      // Arms.
      ctx.fillStyle = '#287043';
      ctx.fillRect(x + (dir === 1 ? width - 1 : -1), baseY + 10, 3, 7);
      ctx.fillStyle = '#e0b184';
      ctx.fillRect(x + (dir === 1 ? width + 1 : -2), baseY + 16, 2, 2);
      // Head, hair and eyes.
      ctx.fillStyle = '#4a2f1d';
      ctx.fillRect(x + 2, baseY, width - 4, 3);
      ctx.fillRect(x + 1, baseY + 1, 2, 7);
      ctx.fillRect(x + width - 3, baseY + 1, 2, 7);
      ctx.fillStyle = '#e8bb8b';
      ctx.fillRect(x + 2, baseY + 2, width - 4, 7);
      ctx.fillStyle = '#d7a578';
      ctx.fillRect(x + 2, baseY + 8, width - 4, 1);
      const eyeX = dir === 1 ? x + width - 5 : x + 3;
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(eyeX, baseY + 5, 1, 2);
      ctx.fillStyle = '#c98f63';
      ctx.fillRect(x + (dir === 1 ? width - 2 : 1), baseY + 6, 1, 2);
      // Guiding staff with a small green gem.
      ctx.fillStyle = '#6b4728';
      ctx.fillRect(x + (dir === 1 ? width + 1 : -3), baseY + 7, 2, 18);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(x + (dir === 1 ? width : -4), baseY + 5, 3, 3);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(x + (dir === 1 ? width : -3), baseY + 5, 1, 1);
      return;
    }

    if (npc.kind === 'old_man') {
      // Dungeon guardian: deep-crimson hood, weathered face and silver beard.
      ctx.fillStyle = '#2a1a12';
      ctx.fillRect(x + 2, baseY + height - 3 + step, 4, 2);
      ctx.fillRect(x + width - 6, baseY + height - 3 - step, 4, 2);
      ctx.fillStyle = '#5b1414';
      ctx.fillRect(x + 1, baseY + 15, width - 2, 12);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(x + 2, baseY + 15, width - 4, 9);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(x + 3, baseY + 16, 3, 6);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + 2, baseY + 20, width - 4, 1);
      // Hood and aged face.
      ctx.fillStyle = '#3f0d12';
      ctx.fillRect(x + 2, baseY + 2, width - 4, 3);
      ctx.fillRect(x + 1, baseY + 4, width - 2, 6);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(x + 3, baseY + 3, width - 6, 2);
      ctx.fillStyle = '#d6b48c';
      ctx.fillRect(x + 3, baseY + 5, width - 6, 7);
      ctx.fillStyle = '#a8855f';
      ctx.fillRect(x + 4, baseY + 6, 2, 1);
      ctx.fillStyle = '#1f2937';
      const eyeX = dir === 1 ? x + width - 5 : x + 4;
      ctx.fillRect(eyeX, baseY + 8, 1, 1);
      // Long silver beard.
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, baseY + 11, width - 4, 4);
      ctx.fillRect(x + 3, baseY + 15, width - 6, 3);
      ctx.fillRect(x + 5, baseY + 18, width - 10, 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 2, baseY + 13, 1, 2);
      ctx.fillRect(x + width - 3, baseY + 13, 1, 2);
      return;
    }

    // Merchant: navy-blue robe, wide hat and a long white beard.
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x + 2, baseY + 12, width - 4, 12);
    ctx.fillRect(x + 1, baseY + 20, width - 2, 3);
    ctx.fillStyle = '#2c4a8a';
    ctx.fillRect(x + 2, baseY + 12, width - 4, 3);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x + 2, baseY + 19, width - 4, 1);
    ctx.fillRect(x + 4, baseY + 22, 2, 2);
    ctx.fillRect(x + width - 6, baseY + 22, 2, 2);
    // Sleeves and hands.
    ctx.fillStyle = '#27408b';
    ctx.fillRect(x + (dir === 1 ? width - 1 : -1), baseY + 13, 3, 7);
    ctx.fillStyle = '#e0b184';
    ctx.fillRect(x + (dir === 1 ? width + 1 : -2), baseY + 19, 2, 2);
    // Face and beard.
    ctx.fillStyle = '#e8bb8b';
    ctx.fillRect(x + 3, baseY + 5, width - 6, 7);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + 2, baseY + 9, width - 4, 5);
    ctx.fillRect(x + 4, baseY + 14, width - 8, 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x + 3, baseY + 11, 2, 2);
    const eyeX = dir === 1 ? x + width - 6 : x + 4;
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(eyeX, baseY + 7, 1, 2);
    // Blue pointed hat with a gold band.
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x + 1, baseY + 4, width - 2, 2);
    ctx.fillRect(x + 3, baseY + 1, width - 6, 3);
    ctx.fillRect(x + width / 2 - 2, baseY - 2, 4, 3);
    ctx.fillStyle = '#3b5bdb';
    ctx.fillRect(x + 3, baseY + 1, width - 7, 1);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x + 1, baseY + 5, width - 2, 1);
    // Coin pouch at the belt.
    ctx.fillStyle = '#b45309';
    ctx.fillRect(x + (dir === 1 ? width - 4 : 2), baseY + 17, 3, 3);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x + (dir === 1 ? width - 3 : 3), baseY + 18, 1, 1);
  }

  private drawNpcNameplate(
    npc: NpcEntity,
    plateXOverride?: number,
    plateYOverride?: number,
    alpha = 1,
  ): void {
    const ctx = this.ctx;
    const { label, borderColor, textColor } = getNpcNameplateStyle(npc.kind);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    const textWidth = ctx.measureText(label).width;
    const plateWidth = Math.ceil(textWidth) + 10;
    const plateHeight = 14;
    const plateX =
      plateXOverride ?? Math.round(npc.x + npc.width / 2 - plateWidth / 2);
    const plateY = plateYOverride ?? Math.round(npc.y - 21);
    ctx.fillStyle = 'rgba(5, 9, 16, 0.8)';
    roundedRect(ctx, plateX, plateY, plateWidth, plateHeight, 3);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = textColor;
    ctx.fillText(label, plateX + plateWidth / 2, plateY + 10);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  private drawBombs(state: GameState, now: number): void {
    const bombs = state.bombs;
    if (!bombs) {
      return;
    }
    const camera = state.camera;
    const ctx = this.ctx;
    for (const bomb of bombs) {
      if (!this.bombVisible(bomb, camera)) {
        continue;
      }
      const x = Math.round(bomb.x);
      const y = Math.round(bomb.y);
      const urgent = bomb.fuse <= 0.7;
      const flicker = Math.sin(now * 0.03 + bomb.id * 2.3) > 0;
      const pulse = 0.7 + 0.3 * Math.sin(now * 0.018 + bomb.id);

      ctx.save();
      // Ground shadow.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y + 7, 6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Black iron sphere.
      const body = ctx.createRadialGradient(x - 2, y - 3, 1, x, y, 7);
      body.addColorStop(0, urgent ? '#4b5563' : '#374151');
      body.addColorStop(0.6, urgent ? '#1f2937' : '#111827');
      body.addColorStop(1, '#030712');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(x - 2, y - 2.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // Iron cap.
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(x - 1, y - 8, 3, 2);

      // Fuse and spark.
      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 1, y - 8);
      ctx.quadraticCurveTo(x + 5, y - 11, x + 7, y - 9);
      ctx.stroke();
      if (flicker) {
        ctx.save();
        ctx.shadowColor = urgent ? '#ef4444' : '#fb923c';
        ctx.shadowBlur = 7;
        ctx.fillStyle = urgent ? '#fca5a5' : '#fde047';
        ctx.beginPath();
        ctx.arc(x + 7, y - 9, urgent ? 2.4 : 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#fff7ed';
        ctx.fillRect(x + 6, y - 10, 1, 1);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.4)';
        ctx.beginPath();
        ctx.arc(x + 7, y - 9, 3 + pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private bombVisible(
    bomb: BombEntity,
    camera: GameState['camera'],
  ): boolean {
    return !(
      bomb.x + 16 < camera.x ||
      bomb.x - 16 > camera.x + camera.width ||
      bomb.y + 16 < camera.y ||
      bomb.y - 16 > camera.y + camera.height
    );
  }

  private drawSlime(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(10, enemy.width);
    const height = Math.max(8, enemy.height);
    const cx = enemy.x + width / 2;
    const footY = enemy.y + height;
    const stretch = Math.max(-0.18, Math.min(0.22, enemy.vy / 900));
    const flash = this.enemyFlash(enemy);
    const idle = Math.sin(now * 0.006 + enemy.id * 1.9) * 0.035;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, width * 0.48, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.atlas.getEntitySprite('slime');
    if (sprite) {
      const drawHeight = Math.max(14, Math.round(height * 1.5));
      const drawWidth = Math.max(
        1,
        Math.round(drawHeight * (sprite.naturalWidth / sprite.naturalHeight)),
      );
      ctx.translate(cx, footY);
      ctx.scale(enemy.facing * (1 + idle - stretch * 0.35), 1 - idle + stretch);
      ctx.globalAlpha = flash ? 0.96 : 0.92;
      ctx.imageSmoothingEnabled = false;
      if (flash) {
        ctx.filter = 'brightness(0) invert(1)';
      }
      ctx.drawImage(sprite, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
      ctx.filter = 'none';
      ctx.restore();
      return;
    }

    ctx.translate(cx, footY);
    ctx.scale(1 + idle - stretch * 0.35, 1 - idle + stretch);
    ctx.globalAlpha = flash ? 0.95 : 0.8;

    const body = ctx.createRadialGradient(
      -width * 0.18,
      -height * 0.72,
      1,
      0,
      -height * 0.48,
      width * 0.75,
    );
    body.addColorStop(0, flash ? '#ffffff' : 'rgba(134, 239, 172, 0.98)');
    body.addColorStop(0.48, flash ? '#f8fafc' : 'rgba(52, 211, 153, 0.9)');
    body.addColorStop(1, flash ? '#e2e8f0' : 'rgba(5, 150, 105, 0.82)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, -height * 0.5, width * 0.5, height * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(16, 185, 129, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = 'rgba(236, 253, 245, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-width * 0.16, -height * 0.72, width * 0.16, height * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();

    const eyeY = -height * 0.58;
    ctx.fillStyle = '#052e23';
    ctx.beginPath();
    ctx.arc(-width * 0.17, eyeY, 1.8, 0, Math.PI * 2);
    ctx.arc(width * 0.17, eyeY, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(-width * 0.21, eyeY - 1.4, 1, 1);
    ctx.fillRect(width * 0.13, eyeY - 1.4, 1, 1);

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawZombie(enemy: EnemyEntity): void {
    const ctx = this.ctx;
    const x = Math.round(enemy.x);
    const y = Math.round(enemy.y);
    const width = Math.max(10, Math.round(enemy.width));
    const height = Math.max(20, Math.round(enemy.height));
    const flash = this.enemyFlash(enemy);
    const walking = enemy.onGround && Math.abs(enemy.vx) > 4;
    const stride = walking ? Math.round(Math.sin(enemy.aiTimer * 11) * 2) : 0;
    const dir = enemy.facing;
    const skin = flash ? '#f8fafc' : '#5f7f58';
    const skinDark = flash ? '#e2e8f0' : '#456443';
    const skinLight = flash ? '#ffffff' : '#78986d';
    const shirt = flash ? '#f1f5f9' : '#35528a';
    const shirtDark = flash ? '#e2e8f0' : '#253d6b';
    const pants = flash ? '#e2e8f0' : '#26395f';
    const eye = flash ? '#7f1d1d' : '#d6f5c9';

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x + width / 2, y + height + 1, width * 0.48, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.atlas.getEntitySprite('zombie');
    if (sprite) {
      const drawHeight = Math.max(30, Math.round(height * 1.15));
      const drawWidth = Math.max(
        1,
        Math.round(drawHeight * (sprite.naturalWidth / sprite.naturalHeight)),
      );
      ctx.globalAlpha = flash ? 0.96 : 1;
      ctx.imageSmoothingEnabled = false;
      if (flash) {
        ctx.filter = 'brightness(0) invert(1)';
      }
      this.drawArticulatedHumanoid(
        sprite,
        sprite.naturalWidth,
        sprite.naturalHeight,
        x + width / 2,
        y + height,
        drawWidth,
        drawHeight,
        enemy.facing,
        walking,
        enemy.onGround,
        enemy.vy,
        enemy.aiTimer,
      );
      ctx.filter = 'none';
      ctx.restore();
      return;
    }

    // Shambling legs.
    ctx.fillStyle = pants;
    ctx.fillRect(x + 1, y + height - 8 + stride, 4, 7);
    ctx.fillRect(x + width - 5, y + height - 8 - stride, 4, 7);
    ctx.fillStyle = flash ? '#cbd5e1' : '#1d2c49';
    ctx.fillRect(x, y + height - 2 + stride, 5, 2);
    ctx.fillRect(x + width - 5, y + height - 2 - stride, 5, 2);

    // Ragged blue shirt.
    ctx.fillStyle = shirt;
    ctx.fillRect(x, y + 9, width, 10);
    ctx.fillStyle = shirtDark;
    ctx.fillRect(x, y + 16, width, 3);
    ctx.fillRect(x + (dir === 1 ? 0 : width - 3), y + 19, 3, 2);
    ctx.fillStyle = flash ? '#ffffff' : '#5272ab';
    ctx.fillRect(x + 2, y + 10, width - 4, 2);
    ctx.fillStyle = flash ? '#cbd5e1' : '#1f3358';
    ctx.fillRect(x + 3, y + 13, 2, 2);
    ctx.fillRect(x + width - 5, y + 15, 2, 1);

    // Outstretched arms; the leading hand reaches toward the player.
    ctx.fillStyle = skinDark;
    ctx.fillRect(x + (dir === 1 ? width - 2 : -4), y + 12, 6, 3);
    ctx.fillStyle = skin;
    ctx.fillRect(x + (dir === 1 ? width + 2 : -6), y + 12, 3, 3);
    ctx.fillStyle = skinLight;
    ctx.fillRect(x + (dir === 1 ? width + 3 : -6), y + 12, 2, 1);
    ctx.fillStyle = skinDark;
    ctx.fillRect(x + (dir === 1 ? -1 : width - 3), y + 11, 3, 5);

    // Head and face.
    ctx.fillStyle = skin;
    ctx.fillRect(x + 1, y, width - 2, 9);
    ctx.fillStyle = skinLight;
    ctx.fillRect(x + 2, y + 1, width - 4, 2);
    ctx.fillStyle = skinDark;
    ctx.fillRect(x + 1, y + 7, width - 2, 2);
    const eyeX = dir === 1 ? x + width - 5 : x + 3;
    ctx.fillStyle = eye;
    ctx.fillRect(eyeX, y + 3, 2, 2);
    ctx.fillStyle = flash ? '#450a0a' : '#1f2a16';
    ctx.fillRect(eyeX + (dir === 1 ? 1 : 0), y + 3, 1, 1);
    ctx.fillStyle = flash ? '#7f1d1d' : '#2f3d22';
    ctx.fillRect(dir === 1 ? x + 3 : x + width - 5, y + 4, 2, 1);
    ctx.fillStyle = '#2f3d22';
    ctx.fillRect(x + (dir === 1 ? width - 4 : 2), y + 7, 2, 1);
    ctx.fillStyle = skinDark;
    ctx.fillRect(x + (dir === 1 ? width - 2 : 0), y + 2, 2, 3);

    ctx.restore();
  }

  private drawEyeMinion(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(10, enemy.width);
    const height = Math.max(10, enemy.height);
    const cx = enemy.x + width / 2;
    const bob = Math.sin(now * 0.004 + enemy.id * 1.7) * 2.2;
    const cy = enemy.y + height / 2 + bob;
    const flash = this.enemyFlash(enemy);
    const irisX = cx + (enemy.facing === 1 ? width * 0.16 : -width * 0.16);
    const tblink = Math.floor(now * 0.0012 + enemy.id) % 11 === 0;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + height * 0.6, width * 0.32, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.atlas.getEntitySprite('eye_minion');
    if (sprite) {
      const drawHeight = Math.max(18, Math.round(Math.max(width, height) * 1.45));
      const drawWidth = Math.max(
        1,
        Math.round(drawHeight * (sprite.naturalWidth / sprite.naturalHeight)),
      );
      ctx.translate(cx, cy);
      ctx.scale(enemy.facing, 1);
      ctx.globalAlpha = 0.95;
      ctx.imageSmoothingEnabled = false;
      if (flash) {
        ctx.filter = 'brightness(0) invert(1)';
      }
      ctx.drawImage(sprite, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      ctx.filter = 'none';
      ctx.restore();
      return;
    }

    ctx.globalAlpha = 0.94;
    ctx.fillStyle = flash ? '#f8fafc' : '#5b1414';
    ctx.beginPath();
    ctx.ellipse(cx, cy, width * 0.5, height * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#9f1d1d';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = flash ? '#e2e8f0' : '#8f1d1d';
    ctx.beginPath();
    ctx.ellipse(cx, cy, width * 0.38, height * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!tblink) {
      ctx.fillStyle = '#1c0a0a';
      ctx.beginPath();
      ctx.ellipse(irisX, cy + 0.5, width * 0.14, height * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(254, 226, 226, 0.9)';
      ctx.fillRect(Math.round(irisX - 1), Math.round(cy - height * 0.18), 1, 1);
    } else {
      ctx.fillStyle = '#3f0a0a';
      ctx.fillRect(Math.round(cx - width * 0.24), Math.round(cy), Math.round(width * 0.48), 1);
    }

    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.7)' : 'rgba(127, 29, 29, 0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - width * 0.34, cy - height * 0.18);
    ctx.lineTo(cx - width * 0.2, cy - height * 0.1);
    ctx.moveTo(cx + width * 0.3, cy - height * 0.2);
    ctx.lineTo(cx + width * 0.18, cy - height * 0.08);
    ctx.stroke();

    ctx.restore();
  }

  private drawEater(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(18, enemy.width);
    const height = Math.max(16, enemy.height);
    const cx = enemy.x + width / 2;
    const cy = enemy.y + height / 2;
    const flash = this.enemyFlash(enemy);
    const bob = Math.sin(now * 0.005 + enemy.id * 1.3) * 1.6;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, enemy.y + height + 1, width * 0.42, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.atlas.getEntitySprite('eater');
    if (sprite) {
      const drawHeight = Math.max(22, Math.round(height * 1.55));
      const drawWidth = Math.max(
        1,
        Math.round(drawHeight * (sprite.naturalWidth / sprite.naturalHeight)),
      );
      ctx.translate(cx, enemy.y + height - bob);
      ctx.scale(enemy.facing, 1);
      ctx.globalAlpha = 0.96;
      ctx.imageSmoothingEnabled = false;
      if (flash) {
        ctx.filter = 'brightness(0) invert(1)';
      }
      ctx.drawImage(sprite, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
      ctx.filter = 'none';
      ctx.restore();
      return;
    }

    ctx.translate(cx, cy + bob);
    ctx.scale(enemy.facing, 1);

    // Twitching tentacles trail out behind the body.
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i += 1) {
      const spread = (i - 2) / 2;
      const baseX = -width * 0.24;
      const baseY = spread * height * 0.28;
      const sway = Math.sin(now * 0.0045 + i * 1.4 + enemy.id) * width * 0.16;
      const length = width * (0.42 + Math.abs(spread) * 0.18);
      const endX = baseX - length;
      const endY = baseY + sway;
      ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.85)' : i % 2 === 0 ? '#3b1f52' : '#2a133b';
      ctx.lineWidth = Math.max(1.5, width * 0.075) * (1 - Math.abs(spread) * 0.16);
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(
        baseX - length * 0.5,
        baseY + sway * 0.25,
        endX,
        endY,
      );
      ctx.stroke();
      ctx.fillStyle = flash ? '#ffffff' : '#6d28d9';
      ctx.beginPath();
      ctx.arc(endX, endY, Math.max(1, width * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineCap = 'butt';

    // Hulking purple-black body with a ragged carapace rim.
    const body = ctx.createRadialGradient(
      -width * 0.16,
      -height * 0.24,
      1,
      0,
      0,
      width * 0.62,
    );
    body.addColorStop(0, flash ? '#ffffff' : '#5b3a72');
    body.addColorStop(0.5, flash ? '#f1f5f9' : '#321b45');
    body.addColorStop(1, flash ? '#cbd5e1' : '#150a1e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.52, height * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(109, 40, 217, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Jagged spikes along the top of the shell.
    ctx.fillStyle = flash ? '#e2e8f0' : '#241030';
    for (let i = -2; i <= 2; i += 1) {
      const spikeX = i * width * 0.14;
      const spikeY = -height * 0.42 + Math.abs(i) * height * 0.05;
      ctx.beginPath();
      ctx.moveTo(spikeX - width * 0.05, spikeY);
      ctx.lineTo(spikeX, spikeY - height * 0.18);
      ctx.lineTo(spikeX + width * 0.05, spikeY);
      ctx.closePath();
      ctx.fill();
    }

    // Three luminous green eyes arranged in a menacing triangle.
    const eyes: Array<[number, number, number]> = [
      [-width * 0.2, height * 0.06, width * 0.085],
      [width * 0.04, -height * 0.12, width * 0.105],
      [width * 0.24, height * 0.02, width * 0.08],
    ];
    for (const [eyeX, eyeY, eyeRadius] of eyes) {
      ctx.save();
      ctx.shadowColor = flash ? '#ffffff' : '#4ade80';
      ctx.shadowBlur = 6;
      ctx.fillStyle = flash ? '#ffffff' : '#4ade80';
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, eyeRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#08210f';
      ctx.beginPath();
      ctx.ellipse(eyeX + eyeRadius * 0.18, eyeY, eyeRadius * 0.28, eyeRadius * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(
        Math.round(eyeX - eyeRadius * 0.4),
        Math.round(eyeY - eyeRadius * 0.42),
        1,
        1,
      );
    }

    // Small dripping maw under the eyes.
    ctx.fillStyle = flash ? '#f8fafc' : '#2b0d36';
    ctx.fillRect(-width * 0.13, height * 0.23, width * 0.3, height * 0.08);
    ctx.fillStyle = flash ? '#7f1d1d' : '#d946ef';
    ctx.fillRect(-width * 0.09, height * 0.24, width * 0.06, height * 0.04);
    ctx.fillRect(width * 0.03, height * 0.24, width * 0.06, height * 0.04);

    ctx.restore();
  }

  private drawIceSlime(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(14, enemy.width);
    const height = Math.max(12, enemy.height);
    const cx = enemy.x + width / 2;
    const footY = enemy.y + height;
    const flash = this.enemyFlash(enemy);
    const idle = Math.sin(now * 0.0055 + enemy.id * 1.7) * 0.035;
    const stretch = Math.max(-0.16, Math.min(0.2, enemy.vy / 1000));
    const squash = 1 + idle - stretch * 0.35;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, width * 0.46, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, footY);
    ctx.scale(squash, 1 - idle + stretch);

    // Frosted crystalline dome.
    const body = ctx.createRadialGradient(
      -width * 0.18,
      -height * 0.78,
      1,
      0,
      -height * 0.48,
      width * 0.72,
    );
    body.addColorStop(0, flash ? '#ffffff' : '#f0f9ff');
    body.addColorStop(0.36, flash ? '#f8fafc' : '#bae6fd');
    body.addColorStop(0.72, flash ? '#e2e8f0' : '#38bdf8');
    body.addColorStop(1, flash ? '#cbd5e1' : '#0369a1');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, -height * 0.5, width * 0.5, height * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.95)' : 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Icy crystal shards jutting from the crown.
    const shards: Array<[number, number, number]> = [
      [-0.24, 0.36, 7],
      [0.02, 0.5, 9],
      [0.26, 0.3, 6],
    ];
    for (const [ox, scale, shardH] of shards) {
      const baseX = ox * width;
      const baseY = -height * 0.88;
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(224, 242, 254, 0.92)';
      ctx.beginPath();
      ctx.moveTo(baseX - width * 0.09 * scale, baseY + 2);
      ctx.lineTo(baseX, baseY - shardH * scale);
      ctx.lineTo(baseX + width * 0.09 * scale, baseY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.stroke();
    }

    // Glossy glaze highlight.
    ctx.fillStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(-width * 0.17, -height * 0.74, width * 0.19, height * 0.12, -0.4, 0, Math.PI * 2);
    ctx.fill();

    const eyeY = -height * 0.56;
    ctx.fillStyle = flash ? '#1e293b' : '#082f49';
    ctx.beginPath();
    ctx.arc(-width * 0.17, eyeY, 1.8, 0, Math.PI * 2);
    ctx.arc(width * 0.17, eyeY, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(Math.round(-width * 0.21), Math.round(eyeY - 1.4), 1, 1);
    ctx.fillRect(Math.round(width * 0.13), Math.round(eyeY - 1.4), 1, 1);

    // Deterministic frost sparkles drifting around the body.
    for (let i = 0; i < 5; i += 1) {
      const sx = (hash01(enemy.id * 7.3 + i * 3.1) - 0.5) * width * 1.35;
      const sy =
        -height * (0.3 + hash01(enemy.id * 5.1 + i * 1.9) * 0.9) +
        Math.sin(now * 0.004 + i * 1.7 + enemy.id) * 2;
      const alpha = 0.35 + 0.55 * Math.abs(Math.sin(now * 0.005 + i * 2.3));
      ctx.globalAlpha = flash ? 0.95 : alpha;
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(sx - 1, sy, 3, 1);
      ctx.fillRect(sx, sy - 1, 1, 3);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawAntlion(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(20, enemy.width);
    const height = Math.max(16, enemy.height);
    const cx = enemy.x + width / 2;
    const footY = enemy.y + height;
    const flash = this.enemyFlash(enemy);
    const dir = enemy.facing;
    const snap = Math.abs(Math.sin(now * 0.012 + enemy.id * 1.9));
    const scuttle = Math.sin(now * 0.013 + enemy.id) * 1.6;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, width * 0.46, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, footY - height * 0.42);
    ctx.scale(dir, 1);

    // Six skittering desert legs.
    ctx.strokeStyle = flash ? '#f8fafc' : '#92400e';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i += 1) {
      const legY = i * height * 0.16 - height * 0.08;
      const swing = Math.sin(now * 0.014 + i * 2.1 + enemy.id) * 2.2;
      ctx.beginPath();
      ctx.moveTo(-width * 0.16, legY);
      ctx.lineTo(-width * 0.42, legY + height * 0.18 + swing);
      ctx.lineTo(-width * 0.52, legY + height * 0.4 + swing + scuttle * 0.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(width * 0.16, legY);
      ctx.lineTo(width * 0.42, legY + height * 0.18 - swing);
      ctx.lineTo(width * 0.52, legY + height * 0.4 - swing + scuttle * 0.3);
      ctx.stroke();
    }

    // Golden-amber segmented abdomen.
    const abdomen = ctx.createRadialGradient(
      -width * 0.2,
      -height * 0.3,
      1,
      0,
      0,
      width * 0.62,
    );
    abdomen.addColorStop(0, flash ? '#ffffff' : '#fde68a');
    abdomen.addColorStop(0.5, flash ? '#f8fafc' : '#f59e0b');
    abdomen.addColorStop(1, flash ? '#cbd5e1' : '#92400e');
    ctx.fillStyle = abdomen;
    ctx.beginPath();
    ctx.ellipse(-width * 0.08, 0, width * 0.42, height * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(120, 53, 15, 0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Chitin segment ridges.
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.6)' : 'rgba(180, 83, 9, 0.6)';
    for (let i = 1; i <= 3; i += 1) {
      const segX = -width * 0.08 + i * width * 0.1;
      ctx.beginPath();
      ctx.moveTo(segX, -height * 0.22);
      ctx.quadraticCurveTo(segX + 2, 0, segX, height * 0.22);
      ctx.stroke();
    }

    // Broad head plate.
    ctx.fillStyle = flash ? '#f1f5f9' : '#d97706';
    ctx.beginPath();
    ctx.ellipse(width * 0.32, -height * 0.02, width * 0.2, height * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#78350f';
    ctx.stroke();

    // Snapping pincer mandibles, animated open and closed.
    const spread = height * (0.16 + snap * 0.3);
    ctx.strokeStyle = flash ? '#ffffff' : '#fbbf24';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(width * 0.46, -height * 0.04);
    ctx.quadraticCurveTo(
      width * 0.68,
      -spread,
      width * 0.84,
      -spread * 0.36,
    );
    ctx.moveTo(width * 0.46, height * 0.08);
    ctx.quadraticCurveTo(
      width * 0.68,
      spread,
      width * 0.84,
      spread * 0.36,
    );
    ctx.stroke();
    ctx.strokeStyle = flash ? '#e2e8f0' : '#92400e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width * 0.8, -spread * 0.4);
    ctx.lineTo(width * 0.9, -spread * 0.18);
    ctx.moveTo(width * 0.8, spread * 0.4);
    ctx.lineTo(width * 0.9, spread * 0.18);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Glossy black eyes and antennae.
    ctx.fillStyle = flash ? '#334155' : '#0c0a09';
    ctx.beginPath();
    ctx.arc(width * 0.28, -height * 0.12, 2, 0, Math.PI * 2);
    ctx.arc(width * 0.38, -height * 0.1, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillRect(Math.round(width * 0.27), Math.round(-height * 0.14), 1, 1);
    ctx.fillRect(Math.round(width * 0.37), Math.round(-height * 0.12), 1, 1);

    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.85)' : '#a16207';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width * 0.4, -height * 0.16);
    ctx.lineTo(width * 0.56, -height * 0.36);
    ctx.moveTo(width * 0.44, -height * 0.12);
    ctx.lineTo(width * 0.64, -height * 0.24);
    ctx.stroke();

    ctx.restore();
  }

  private drawHornet(enemy: EnemyEntity, now: number): void {
    const ctx = this.ctx;
    const width = Math.max(18, enemy.width);
    const height = Math.max(14, enemy.height);
    const cx = enemy.x + width / 2;
    const cy = enemy.y + height / 2;
    const flash = this.enemyFlash(enemy);
    const dir = enemy.facing;
    const hover = Math.sin(now * 0.008 + enemy.id * 1.4) * 2.2;
    const flap = Math.sin(now * 0.05 + enemy.id * 2.3);

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, enemy.y + height + 1, width * 0.34, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, cy + hover);
    ctx.scale(dir, 1);

    // Rapidly flapping translucent wings (two pairs).
    ctx.save();
    ctx.globalAlpha = 0.34 + 0.26 * Math.abs(flap);
    ctx.fillStyle = flash ? '#ffffff' : '#e0f2fe';
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i += 1) {
      ctx.save();
      ctx.rotate(-0.5 + i * 0.32 + flap * 0.22);
      ctx.beginPath();
      ctx.ellipse(-width * 0.08 - i * 3, -height * 0.46, width * 0.34, height * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.rotate(-0.36 + i * 0.3 - flap * 0.22);
      ctx.beginPath();
      ctx.ellipse(width * 0.02 + i * 3, -height * 0.42, width * 0.28, height * 0.13, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Striped abdomen: yellow base with black bands.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(-width * 0.16, 0, width * 0.42, height * 0.3, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = flash ? '#ffffff' : '#facc15';
    ctx.fillRect(-width * 0.7, -height * 0.4, width * 1.1, height * 0.8);
    ctx.fillStyle = flash ? '#334155' : '#1c1917';
    for (let i = 0; i < 4; i += 1) {
      const bandX = -width * (0.44 - i * 0.16);
      ctx.beginPath();
      ctx.moveTo(bandX, -height * 0.34);
      ctx.lineTo(bandX + width * 0.07, -height * 0.34);
      ctx.lineTo(bandX + width * 0.03, height * 0.34);
      ctx.lineTo(bandX - width * 0.04, height * 0.34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(120, 53, 15, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-width * 0.16, 0, width * 0.42, height * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Thorax and head.
    ctx.fillStyle = flash ? '#f1f5f9' : '#292524';
    ctx.beginPath();
    ctx.ellipse(width * 0.16, -height * 0.02, width * 0.18, height * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flash ? '#ffffff' : '#facc15';
    ctx.beginPath();
    ctx.ellipse(width * 0.32, -height * 0.04, width * 0.15, height * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#cbd5e1' : '#78350f';
    ctx.stroke();

    // Compound eyes and antennae.
    ctx.fillStyle = flash ? '#1e293b' : '#0c0a09';
    ctx.beginPath();
    ctx.ellipse(width * 0.38, -height * 0.1, width * 0.06, height * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillRect(Math.round(width * 0.36), Math.round(-height * 0.14), 1, 1);
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.85)' : '#57534e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width * 0.4, -height * 0.16);
    ctx.quadraticCurveTo(width * 0.52, -height * 0.3, width * 0.58, -height * 0.2);
    ctx.stroke();

    // Sharp venomous stinger at the rear.
    ctx.fillStyle = flash ? '#e2e8f0' : '#292524';
    ctx.beginPath();
    ctx.moveTo(-width * 0.5, -height * 0.08);
    ctx.lineTo(-width * 0.7, 0);
    ctx.lineTo(-width * 0.5, height * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#a8a29e';
    ctx.stroke();

    ctx.restore();
  }

  private drawEnemyHealth(enemy: EnemyEntity): void {
    if (enemy.hp >= enemy.maxHp) {
      return;
    }
    const ctx = this.ctx;
    const width = Math.max(14, Math.round(enemy.width));
    const x = Math.round(enemy.x + (enemy.width - width) / 2);
    const y = Math.round(enemy.y - 7);
    const ratio = clamp01(enemy.hp / Math.max(1, enemy.maxHp));
    ctx.fillStyle = 'rgba(3, 6, 12, 0.72)';
    ctx.fillRect(x, y, width, 3);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x, y, Math.max(0, Math.round(width * ratio)), 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(x, y, Math.max(0, Math.round(width * ratio)), 1);
  }

  private enemyFlash(enemy: EnemyEntity): boolean {
    return enemy.invulnTimer > 0 && Math.floor(enemy.invulnTimer * 28) % 2 === 0;
  }

  private drawProjectiles(state: GameState): void {
    const camera = state.camera;
    const now = performance.now();
    for (const projectile of state.projectiles) {
      if (
        projectile.x < camera.x - 48 ||
        projectile.x > camera.x + camera.width + 48 ||
        projectile.y < camera.y - 48 ||
        projectile.y > camera.y + camera.height + 48
      ) {
        continue;
      }
      if (projectile.kind === 'cursed_fireball') {
        this.drawCursedFireballProjectile(projectile, now);
        continue;
      }
      if (
        projectile.kind === 'jester_arrow' ||
        projectile.kind === 'ichor_arrow' ||
        projectile.kind === 'musket_ball' ||
        projectile.kind === 'chlorophyte_bullet'
      ) {
        this.drawSpecialAmmoProjectile(projectile, now);
        continue;
      }
      drawEnhancedProjectile(this.ctx, projectile, now);
    }
  }

  /**
   * v2.9.0 Cursed Flames Tome projectile: a chunky 16-bit chartreuse flame orb
   * with concentric square glow rings and velocity-trailing pixel sparks.
   */
  private drawCursedFireballProjectile(
    projectile: ProjectileEntity,
    now: number,
  ): void {
    const ctx = this.ctx;
    const phase = now * 0.014 + projectile.id * 1.73;
    const pulse = 1 + Math.sin(phase * 1.7) * 0.12;
    ctx.save();
    ctx.translate(Math.round(projectile.x), Math.round(projectile.y));
    ctx.globalCompositeOperation = 'lighter';

    // Wide soft aura, then hard pixel rings (no gradients: crisp 16-bit look).
    ctx.fillStyle = 'rgba(132, 204, 22, 0.14)';
    ctx.fillRect(-10, -10, 20, 20);
    ctx.fillStyle = 'rgba(132, 204, 22, 0.24)';
    ctx.fillRect(-8, -8, 16, 16);
    ctx.fillStyle = '#84cc16';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = '#bef264';
    const mid = Math.max(2, Math.round(4 * pulse));
    ctx.fillRect(-mid, -mid, mid * 2, mid * 2);
    ctx.fillStyle = '#f7fee7';
    ctx.fillRect(-2, -2, 4, 4);
    // Flickering corner tongues.
    ctx.fillStyle = '#84cc16';
    ctx.fillRect(-8, -3, 2, 6);
    ctx.fillRect(6, -2, 2, 4);

    // Trailing square pixel sparks opposite the flight direction.
    const speed = Math.hypot(projectile.vx, projectile.vy) || 1;
    const ux = -projectile.vx / speed;
    const uy = -projectile.vy / speed;
    for (let i = 0; i < 6; i += 1) {
      const t = (phase * 0.5 + i * 0.37) % 1;
      const dist = 9 + t * 20;
      const side = ((i % 3) - 1) * (2 + t * 4);
      const sx = Math.round(ux * dist - uy * side);
      const sy = Math.round(uy * dist + ux * side);
      const size = i < 2 ? 3 : 2;
      ctx.globalAlpha = 0.9 * (1 - t);
      ctx.fillStyle = i < 3 ? '#bef264' : '#84cc16';
      ctx.fillRect(sx, sy, size, size);
    }
    ctx.restore();
  }

  /**
   * v2.20.0 special-ammo visuals: purple starlight jester arrow, golden ichor
   * arrow, copper musket round and the emerald homing chlorophyte bullet.
   */
  private drawSpecialAmmoProjectile(
    projectile: ProjectileEntity,
    now: number,
  ): void {
    const ctx = this.ctx;
    const kind = projectile.kind;
    if (!kind) {
      return;
    }
    const angle = Math.atan2(projectile.vy, projectile.vx);
    const speed = Math.hypot(projectile.vx, projectile.vy) || 1;
    const ux = projectile.vx / speed;
    const uy = projectile.vy / speed;
    const pulse = 0.75 + Math.sin(now * 0.02 + projectile.id) * 0.25;

    ctx.save();
    ctx.translate(Math.round(projectile.x), Math.round(projectile.y));
    ctx.globalCompositeOperation = 'lighter';

    if (kind === 'jester_arrow') {
      // Purple starlight ribbon with a bright four-point star tip.
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.18)';
      ctx.fillRect(-18, -5, 18, 10);
      for (let index = 0; index < 5; index += 1) {
        const t = index / 5;
        ctx.globalAlpha = 0.75 - t * 0.6;
        ctx.fillStyle = index % 2 === 0 ? '#c084fc' : '#f5d0fe';
        ctx.fillRect(-6 - index * 4, Math.sin(now * 0.01 + index) * 2, 3, 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(-1, -1, 7, 2);
      ctx.fillRect(4, -3, 2, 6);
      ctx.fillRect(6, -1, 2, 2);
      ctx.restore();
      return;
    }

    if (kind === 'ichor_arrow') {
      // Golden arrow with a dripping ichor trail.
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
      ctx.fillRect(-16, -6, 16, 12);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-12, -1, 13, 2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(2, -2, 4, 4);
      ctx.fillRect(6, -1, 2, 2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-14, -4, 1, 3);
      ctx.fillRect(-14, 1, 1, 3);
      for (let index = 0; index < 3; index += 1) {
        const drip = (now * 0.004 + index * 0.33) % 1;
        ctx.globalAlpha = 0.7 - drip * 0.5;
        ctx.fillRect(-7 - index * 4, 2 + drip * 6, 1, 2);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      return;
    }

    if (kind === 'musket_ball') {
      // Fast copper round with a white-hot core and short spark trail.
      ctx.fillStyle = 'rgba(249, 115, 22, 0.2)';
      ctx.fillRect(-8, -4, 16, 8);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-3, -2, 6, 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-2, -2, 4, 3);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-1, -1, 2, 2);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(Math.round(-ux * 8), Math.round(-uy * 8), 2, 2);
      ctx.fillRect(Math.round(-ux * 13), Math.round(-uy * 13), 1, 1);
      ctx.globalAlpha = 1;
      ctx.restore();
      return;
    }

    // Chlorophyte bullet: emerald orb with orbiting leaf specks and a soft trail.
    const radius = 4 + pulse * 1.5;
    ctx.fillStyle = `rgba(34, 197, 94, ${0.16 + pulse * 0.08})`;
    ctx.fillRect(-9, -9, 18, 18);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(-radius + 1, -radius + 1, radius * 2 - 2, radius * 2 - 2);
    ctx.fillStyle = '#bbf7d0';
    ctx.fillRect(-1, -1, 2, 2);
    for (let index = 0; index < 4; index += 1) {
      const orbit = now * 0.006 + (index * Math.PI) / 2;
      const ox = Math.round(Math.cos(orbit) * 7);
      const oy = Math.round(Math.sin(orbit) * 7);
      ctx.fillStyle = index % 2 === 0 ? '#86efac' : '#22c55e';
      ctx.fillRect(ox, oy, 2, 1);
    }
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(Math.round(-ux * 10), Math.round(-uy * 10), 2, 2);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /**
   * Draws a sprite-backed humanoid with a real articulated gait. The sprite is
   * sliced into an upper body and a lower-limb strip; walking rotates each leg
   * slice around a hip pivot in opposite directions, while the upper body bobs
   * and leans with the stride. Airborne poses reach forward/back naturally.
   */
  private drawArticulatedHumanoid(
    sprite: CanvasImageSource,
    naturalWidth: number,
    naturalHeight: number,
    cx: number,
    bottomY: number,
    drawWidth: number,
    drawHeight: number,
    facing: 1 | -1,
    moving: boolean,
    onGround: boolean,
    vy: number,
    animTimer: number,
  ): void {
    if (naturalWidth <= 0 || naturalHeight <= 0 || drawWidth <= 0 || drawHeight <= 0) {
      return;
    }
    const ctx = this.ctx;
    const halfWidth = drawWidth / 2;
    const baseFilter = ctx.filter;
    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.scale(facing, 1);
    ctx.imageSmoothingEnabled = false;

    if (!moving && onGround) {
      // Clean, unsliced sprite at rest with a barely perceptible breath.
      const breath = Math.sin(animTimer * 2.4) * 0.35;
      ctx.drawImage(sprite, -halfWidth, -drawHeight + breath, drawWidth, drawHeight);
      ctx.restore();
      return;
    }

    const legRatioTop = 0.72;
    const upperRatioBottom = 0.74;
    const legHeight = drawHeight * (1 - legRatioTop);
    const upperHeight = drawHeight * upperRatioBottom;
    const legSrcY = naturalHeight * legRatioTop;
    const legSrcHeight = naturalHeight - legSrcY;
    const upperSrcHeight = naturalHeight * upperRatioBottom;
    const hipY = -legHeight;
    const phase = animTimer * 10.5;
    // Restrained, natural stride & narrower single-leg width so boots don't look oversized
    const legSwing = Math.sin(phase) * 0.24;
    const stride = moving ? Math.sin(phase) * 0.65 : 0;
    const backAngle = moving ? legSwing : 0.14;
    const frontAngle = moving ? -legSwing : -0.16;
    const singleLegWidth = drawWidth * 0.64;

    const drawLeg = (angle: number, offsetX: number, back: boolean): void => {
      ctx.save();
      ctx.translate(offsetX, hipY);
      ctx.rotate(angle);
      ctx.filter =
        back && baseFilter !== 'none' && baseFilter.length > 0
          ? `${baseFilter} brightness(0.68)`
          : back
            ? 'brightness(0.68)'
            : baseFilter;
      ctx.drawImage(
        sprite,
        naturalWidth * 0.18,
        legSrcY,
        naturalWidth * 0.64,
        legSrcHeight,
        -singleLegWidth / 2,
        0,
        singleLegWidth,
        legHeight * 0.94,
      );
      ctx.filter = baseFilter;
      ctx.restore();
    };

    const shoulderY = -drawHeight * 0.56;
    const armLen = Math.max(5, drawHeight * 0.24);
    const armWidth = Math.max(2, Math.round(drawWidth * 0.15));
    const armSwing = moving ? Math.sin(phase) * 0.38 : onGround ? 0 : vy < 0 ? -0.35 : 0.28;

    const drawArm = (angle: number, back: boolean): void => {
      ctx.save();
      ctx.translate(back ? -1.5 : 1.5, shoulderY + (moving ? -Math.abs(Math.sin(phase)) * 0.8 : 0));
      ctx.rotate(angle);
      // Sleeve
      ctx.fillStyle = back ? '#1e3a5f' : '#2d5a8a';
      ctx.fillRect(-armWidth / 2, 0, armWidth, armLen * 0.62);
      // Hand
      ctx.fillStyle = back ? '#c9966b' : '#f0c49a';
      ctx.fillRect(-armWidth / 2, armLen * 0.58, armWidth, armLen * 0.42);
      ctx.restore();
    };

    // Layer order: back arm -> back leg -> front leg -> upper body -> front arm
    drawArm(-armSwing, true);
    drawLeg(backAngle, -stride, true);
    drawLeg(frontAngle, stride, false);

    const stepBob = moving ? -Math.abs(Math.sin(phase)) * 0.9 : 0;
    const lean = moving ? 0.035 : onGround ? 0 : vy < 0 ? -0.03 : 0.04;
    ctx.save();
    ctx.translate(0, hipY + stepBob);
    ctx.rotate(lean);
    ctx.drawImage(
      sprite,
      0,
      0,
      naturalWidth,
      upperSrcHeight,
      -halfWidth,
      -(drawHeight - legHeight),
      drawWidth,
      upperHeight,
    );
    ctx.restore();

    drawArm(armSwing, false);
    ctx.restore();
  }

  /**
   * Squashy blue slime mount drawn under the player's feet. It stretches while
   * airborne and flattens on landing, with a little gold saddle on top.
   */
  private drawSlimeMount(
    centerX: number,
    footY: number,
    player: GameState['player'],
  ): void {
    const ctx = this.ctx;
    const wobble = Math.sin(player.animTimer * 9) * 0.035;
    const airborne = !player.onGround;
    const scaleX = (airborne ? 0.9 : 1.14) + wobble;
    const scaleY = airborne ? 1.16 : 0.86 - wobble;
    const width = 15;
    const height = 16;
    ctx.save();
    ctx.translate(Math.round(centerX), footY);
    ctx.scale(scaleX, scaleY);

    const body = ctx.createRadialGradient(
      -width * 0.35,
      -height * 0.82,
      2,
      0,
      -height * 0.35,
      width * 1.35,
    );
    body.addColorStop(0, 'rgba(224, 247, 255, 0.98)');
    body.addColorStop(0.38, 'rgba(125, 211, 252, 0.97)');
    body.addColorStop(0.76, 'rgba(14, 165, 233, 0.96)');
    body.addColorStop(1, 'rgba(3, 105, 161, 0.98)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-width, 0);
    ctx.quadraticCurveTo(-width, -height * 0.9, 0, -height);
    ctx.quadraticCurveTo(width, -height * 0.9, width, 0);
    ctx.quadraticCurveTo(0, height * 0.24, -width, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#075985';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Bottom shading and glassy highlight.
    ctx.fillStyle = 'rgba(8, 47, 73, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, -1.5, width * 0.72, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-5, -10.5, 2.7, 3.6, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(6.5, -8, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(8, 47, 73, 0.7)';
    ctx.beginPath();
    ctx.arc(-4.5, -5.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(4.5, -5.5, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Gold saddle resting on the slime's crown.
    const saddleY = -height + 1.5;
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(0, saddleY + 1, 7.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(0, saddleY, 7, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-4, saddleY - 1, 5, 1);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-1, saddleY - 3, 2, 3);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-0.5, saddleY - 3, 1, 1);
    ctx.restore();
  }

  /**
   * Tiny screen-space label beside the cursor while Shift has temporarily
   * selected a torch/pickaxe/axe from anywhere in the backpack.
   */
  private drawShiftAutoToolBadge(
    state: GameState,
    mouseWorldX: number,
    mouseWorldY: number,
  ): void {
    const player = state.player;
    if (
      player.shiftAutoToolSlot === null ||
      player.shiftAutoToolSlot === undefined ||
      state.inventoryOpen ||
      state.shopOpen ||
      state.checklistOpen ||
      state.pylonOpen ||
      state.openStorageChest ||
      state.worldMapOpen
    ) {
      return;
    }
    const result = resolveShiftAutoTool(state, mouseWorldX, mouseWorldY);
    if (!result) {
      return;
    }
    const labels: Record<'pickaxe' | 'axe' | 'torch', string> = {
      torch: '🔥火把',
      pickaxe: '⛏镐子',
      axe: '🪓斧头',
    };
    const label = labels[result.kind];
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    const paddingX = 6;
    const width = ctx.measureText(label).width + paddingX * 2;
    const height = 16;
    const x = mouseWorldX + 10;
    const y = mouseWorldY - 22;
    ctx.fillStyle = 'rgba(5, 12, 22, 0.88)';
    roundedRect(ctx, x, y, width, height, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + paddingX, y + height / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  private drawPlayer(state: GameState): void {
    const p = state.player;
    if (p.dead) {
      return;
    }
    const ctx = this.ctx;
    const gfx = getGraphicsSettings();
    const mounted = p.mountedSlime === true;
    const mountedUfo = p.mountedUfo === true;
    const footY = Math.round(p.y + p.height);
    const x = Math.round(p.x);
    const y = Math.round(p.y) - (mountedUfo ? 14 : mounted ? 12 : 0);
    const blink = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 24) % 2 === 0;
    const sprite = this.atlas.getEntitySprite('player');
    const moving = p.onGround && Math.abs(p.vx) > 12;
    const visualArmor = getVisualArmorItem(p);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = blink ? 0.42 : 1;

    if (p.sleeping === true && !p.dead) {
      this.drawSleepingPlayer(ctx, p, performance.now());
      ctx.restore();
      return;
    }

    drawEntityGroundingAO(
      ctx,
      x + p.width / 2,
      footY,
      mountedUfo ? 12 : mounted ? 11 : 7,
      p.onGround,
      p.onGround ? 0 : 18,
      gfx.aoEnabled,
      gfx.aoStrength,
    );

    if (mountedUfo) {
      drawUfoMount(ctx, x + p.width / 2, footY, p, performance.now());
    } else if (mounted) {
      this.drawSlimeMount(x + p.width / 2, footY, p);
    }

    if (p.inMinecart === true) {
      // Pixel minecart: dark steel tub, timber rim and two rolling spoked
      // wheels. High speed adds a warm spark trail behind the rear axle.
      const cartCX = x + p.width / 2;
      const cartTop = footY - 9;
      ctx.save();
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(cartCX - 9, cartTop + 1, 18, 7);
      ctx.fillStyle = '#475569';
      ctx.fillRect(cartCX - 8, cartTop, 16, 7);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cartCX - 7, cartTop + 1, 14, 2);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(cartCX - 8, cartTop + 6, 16, 3);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(cartCX - 7, cartTop + 6, 14, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cartCX + p.facing * 7, cartTop + 3, 2, 1);
      const wheelSpin = (performance.now() * 0.02 + p.x * 0.08) % 8;
      for (const wheelX of [cartCX - 5, cartCX + 5]) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(wheelX - 2, cartTop + 9, 4, 4);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(wheelX - 1, cartTop + 10, 2, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(
          wheelX + (Math.floor(wheelSpin) % 2 === 0 ? -1 : 1),
          cartTop + 10,
          1,
          1,
        );
      }
      if (Math.abs(p.minecartSpeed ?? 0) >= 420) {
        for (let spark = 0; spark < 3; spark += 1) {
          const sparkX = cartCX - p.facing * (10 + spark * 4);
          ctx.fillStyle = spark % 2 === 0 ? '#fde047' : '#fb923c';
          ctx.fillRect(
            sparkX,
            cartTop + 4 + (spark % 2),
            1 + (spark % 2),
            1,
          );
        }
      }
      ctx.restore();
    }

    if ((p.dashTimer ?? 0) > 0) {
      // Two translucent cyan afterimages plus a shield arc sell the burst.
      const dashDir = p.dashDir ?? p.facing;
      const dashCX = x + p.width / 2;
      ctx.save();
      for (let layer = 0; layer < 2; layer += 1) {
        const offset = dashDir * (7 + layer * 7);
        ctx.globalAlpha = 0.2 - layer * 0.07;
        ctx.fillStyle = layer === 0 ? '#22d3ee' : '#67e8f9';
        ctx.fillRect(dashCX - 5 + offset, y + 3, 10, 8);
        ctx.fillRect(dashCX - 4 + offset, y + 11, 8, 10);
        ctx.fillRect(dashCX - 3 + offset, y + 21, 6, 6);
      }
      ctx.globalAlpha = 1;
      const pulse = 0.5 + Math.sin(performance.now() * 0.03) * 0.5;
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.5 + pulse * 0.25).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(
        dashCX - dashDir * 3,
        y + p.height / 2,
        15 + pulse * 2,
        -Math.PI * 0.55,
        Math.PI * 0.55,
      );
      ctx.stroke();
      ctx.restore();
    }

    if (hasAccessory(p, 'solar_wings')) {
      drawSolarWings(ctx, x + p.width / 2, y + p.height * 0.44, p, performance.now());
    } else if (hasAccessory(p, 'angel_wings')) {
      this.drawAngelWings(x + p.width / 2, y + p.height * 0.44, p);
    }

    if ((p.dryadBlessingTimer ?? 0) > 0) {
      drawDryadBlessingAura(ctx, x + p.width / 2, y + p.height / 2, p, performance.now());
    }

    if (p.equippedArmor === 'hallowed_armor') {
      const auraCX = x + p.width / 2;
      const auraCY = y + p.height / 2;
      const nowH = performance.now();
      const pulse = 0.5 + 0.5 * Math.sin(nowH * 0.005);
      const aura = ctx.createRadialGradient(
        auraCX,
        auraCY,
        2,
        auraCX,
        auraCY,
        20 + pulse * 2,
      );
      aura.addColorStop(0, 'rgba(254, 249, 195, 0.10)');
      aura.addColorStop(0.55, 'rgba(250, 204, 21, 0.06)');
      aura.addColorStop(1, 'rgba(217, 119, 6, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(auraCX - 26, auraCY - 26, 52, 52);
      if (p.holyDodgeReady) {
        ctx.save();
        ctx.strokeStyle = `rgba(254, 240, 138, ${(0.34 + 0.14 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 4]);
        ctx.lineDashOffset = -nowH * 0.025;
        ctx.beginPath();
        ctx.arc(auraCX, auraCY, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (p.equippedArmor === 'adamantite_armor') {
      const auraCX = x + p.width / 2;
      const auraCY = y + p.height / 2;
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.005);
      const aura = ctx.createRadialGradient(
        auraCX,
        auraCY,
        2,
        auraCX,
        auraCY,
        20 + pulse * 2,
      );
      aura.addColorStop(0, 'rgba(251, 113, 133, 0.12)');
      aura.addColorStop(0.55, 'rgba(225, 29, 72, 0.06)');
      aura.addColorStop(1, 'rgba(136, 19, 55, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(auraCX - 26, auraCY - 26, 52, 52);
    }

    if (p.equippedArmor === 'demonite_armor') {
      const auraCX = x + p.width / 2;
      const auraCY = y + p.height / 2;
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);
      const aura = ctx.createRadialGradient(
        auraCX,
        auraCY,
        2,
        auraCX,
        auraCY,
        20 + pulse * 2,
      );
      aura.addColorStop(0, 'rgba(192, 132, 252, 0.09)');
      aura.addColorStop(0.55, 'rgba(139, 92, 246, 0.05)');
      aura.addColorStop(1, 'rgba(76, 29, 149, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(auraCX - 26, auraCY - 26, 52, 52);
    }

    if (p.equippedArmor === 'molten_armor') {
      const auraCX = x + p.width / 2;
      const auraCY = y + p.height / 2;
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
      const fire = ctx.createRadialGradient(
        auraCX,
        auraCY,
        2,
        auraCX,
        auraCY,
        20 + pulse * 2,
      );
      fire.addColorStop(0, 'rgba(254, 240, 138, 0.12)');
      fire.addColorStop(0.42, 'rgba(249, 115, 22, 0.07)');
      fire.addColorStop(0.75, 'rgba(220, 38, 38, 0.05)');
      fire.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = fire;
      ctx.fillRect(auraCX - 26, auraCY - 26, 52, 52);

      // Searing fire ring orbiting the body.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(251, 146, 60, ${(0.24 + pulse * 0.14).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(auraCX, auraCY + 5, 15 + pulse * 2, 5.5 + pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.2 + pulse * 0.12).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(auraCX, auraCY + 4, 11 + pulse * 2, 3.5 + pulse * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Small flame tongues rising around the ring.
      ctx.fillStyle = 'rgba(249, 115, 22, 0.5)';
      for (let i = 0; i < 4; i += 1) {
        const angle = performance.now() * 0.002 + (i * Math.PI) / 2;
        const fx = auraCX + Math.cos(angle) * (14 + pulse * 2);
        const fy = auraCY + 4 + Math.sin(angle) * 5 - 2;
        ctx.fillRect(Math.round(fx), Math.round(fy), 1, 2);
      }
      ctx.restore();
    }

    // 16-bit Terraria body. Armour/vanity, four-frame gait and the airborne
    // key are all resolved inside the shared humanoid sprite module, while the
    // weapon/wings/minecart/dash/lighting layers below keep their exact pivots.
    drawTerrariaPixelPlayer(
      ctx,
      state,
      x,
      y,
      p.width,
      p.height,
      performance.now(),
    );

    // Worn vanity outfits sit on top of either character body so the transmog
    // is visible immediately, even while the armored silhouette is unchanged.
    const vanityHeight = sprite
      ? Math.max(30, Math.round(p.height * 1.16))
      : p.height;
    const vanityTop = sprite
      ? y + p.height - vanityHeight
      : y;
    this.drawVanityOutfit(
      visualArmor,
      x + p.width / 2,
      vanityTop,
      vanityHeight,
      p.facing,
    );

    const selected = p.inventory[p.selectedSlot];
    if (selected) {
      const icon = this.atlas.getItemIcon(selected.itemId);
      const item = ITEMS[selected.itemId];
      const walkArmBob = moving ? Math.sin(p.animTimer * 10.5) : 0;
      const shoulderX = Math.round(x + p.width / 2 + p.facing * 2);
      const shoulderY = Math.round(y + 11);
      const aimedWeapon = isAimedWeaponItem(selected.itemId);
      const aimAngle = aimedWeapon
        ? (p.aimAngle ?? (p.facing === 1 ? 0 : Math.PI))
        : 0;
      let angle = p.facing * (0.25 + walkArmBob * 0.16);
      if (p.swingTimer > 0 && p.swingDuration > 0) {
        const progress = clamp01(1 - p.swingTimer / p.swingDuration);
        // Crisp single-stroke Terraria ease-out arc instead of a sine bounce.
        angle = computeEaseOutSwingAngle(progress, p.facing);
      } else if (item.category === 'weapon' || item.category === 'pickaxe') {
        angle = p.facing * (0.55 + walkArmBob * 0.14);
      }
      ctx.save();
      const size =
        selected.itemId === 'solar_eruption'
          ? 30
          : selected.itemId === 'vortex_beater'
            ? 24
            : selected.itemId === 'nebula_arcanum'
              ? 22
              : selected.itemId === 'phantasm'
                ? 24
                : selected.itemId === 'cultist_medallion'
                  ? 18
                  : selected.itemId === 'zenith'
          ? 31
          : selected.itemId === 'stardust_dragon_staff'
            ? 27
            : selected.itemId === 'optic_staff'
              ? 24
              : selected.itemId === 'slime_staff'
                ? 22
                : selected.itemId === 'influx_waver'
            ? 29
            : selected.itemId === 'terra_blade'
            ? 29
            : selected.itemId === 'seedler'
              ? 28
              : selected.itemId === 'excalibur'
                ? 27
                : selected.itemId === 'blade_of_grass'
                  ? 27
                  : selected.itemId === 'ice_blade'
                    ? 23
                    : selected.itemId === 'mandible_blade'
                      ? 21
                      : selected.itemId === 'vampire_knives' ||
                          selected.itemId === 'shadowflame_knife'
                        ? 20
                        : selected.itemId === 'bee_gun'
                  ? 20
          : selected.itemId === 'molten_sword'
            ? 25
            : selected.itemId === 'mythril_sword'
              ? 24
              : selected.itemId === 'demonite_sword'
                ? 23
                : selected.itemId === 'muramasa'
                  ? 22
                  : selected.itemId === 'starfury'
                    ? 26
                    : selected.itemId === 'treasure_bag'
                      ? 18
                      : selected.itemId === 'campfire' ||
                          selected.itemId === 'ironskin_potion' ||
                          selected.itemId === 'swiftness_potion' ||
                          selected.itemId === 'regen_potion'
                        ? 16
                        : selected.itemId === 'cosmic_car_key'
                          ? 16
                          : selected.itemId === 'demonite_bow' ||
                    selected.itemId === 'molten_bow' ||
                    selected.itemId === 'star_staff' ||
                    selected.itemId === 'demonite_pickaxe' ||
                    selected.itemId === 'mythril_pickaxe' ||
                    selected.itemId === 'forest_pylon' ||
                    selected.itemId === 'snow_pylon' ||
                    selected.itemId === 'desert_pylon' ||
                    selected.itemId === 'jungle_pylon'
                  ? 18
                  : item.category === 'block'
                    ? 8
                    : 14;

      const weaponNow = performance.now();
      ctx.imageSmoothingEnabled = false;
      if (aimedWeapon) {
        const recoil = computeRecoilOffset(
          p.recoilTimer ?? 0,
          p.recoilDuration ?? 0.12,
          aimAngle,
          4.5,
        );
        // Anchor at the shoulder and kick straight back along the aim ray.
        ctx.translate(
          Math.round(shoulderX + recoil.dx),
          Math.round(shoulderY + recoil.dy),
        );
        // The icon points up at rest. Rotate it onto the cursor ray, and mirror
        // vertically on left-half aims so bows/guns/staves stay right-side-up.
        if (Math.cos(aimAngle) < 0) {
          ctx.rotate(aimAngle - Math.PI / 2);
          ctx.scale(1, -1);
        } else {
          ctx.rotate(aimAngle + Math.PI / 2);
        }
        drawHeldWeaponAura(ctx, selected.itemId, size, weaponNow);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(icon, -size / 2, -size + 2, size, size);
      } else {
        // Shoulder-pivot hold with a subtle integer walking bob.
        const bob = moving
          ? Math.round(Math.sin(p.animTimer * 10.5) * 1.2)
          : 0;
        ctx.translate(shoulderX, shoulderY + bob);
        ctx.scale(p.facing, 1);
        ctx.rotate(angle * p.facing);
        drawHeldWeaponAura(ctx, selected.itemId, size, weaponNow);
        if (p.swingTimer > 0 && p.swingDuration > 0) {
          const swingProgress = clamp01(1 - p.swingTimer / p.swingDuration);
          drawWeaponSwingVfx(ctx, selected.itemId, size, swingProgress, weaponNow);
        }
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(icon, -size / 2, -size + 2, size, size);
      }
      ctx.restore();
    }

    if (p.hp < p.maxHp) {
      const barWidth = 14;
      const barY = sprite ? y - 10 : y - 6;
      const ratio = clamp01(p.hp / p.maxHp);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(x - 1, barY, barWidth, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x, barY + 1, Math.max(0, Math.round((barWidth - 2) * ratio)), 1);
    }
    ctx.globalAlpha = 1;
    const submersion = computeEntitySubmersion(
      state,
      p.x,
      p.y,
      p.width,
      p.height,
    );
    if (submersion.inWater) {
      drawEntityUnderwaterTint(
        ctx,
        submersion,
        p.x,
        p.y,
        p.width,
        p.height,
        performance.now(),
      );
    }
    ctx.restore();
  }

  /**
   * v2.18.0 vanity transmog. These outfits are painted over the generic player
   * silhouette so they are visible the moment they enter the vanity slot. The
   * frame follows the drawn sprite box (21x32 when the external sprite loads,
   * 12x28 for the procedural fallback) instead of the raw AABB.
   */
  private drawVanityOutfit(
    visualArmor: ItemId | null,
    centerX: number,
    top: number,
    height: number,
    facing: 1 | -1,
  ): void {
    if (visualArmor === null) {
      return;
    }
    const ctx = this.ctx;
    const cx = Math.round(centerX);
    const torsoY = Math.round(top + height * 0.28);
    const waistY = Math.round(top + height * 0.54);
    const feetY = Math.round(top + height);
    const headTop = Math.round(top - 1);
    const now = performance.now();
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    switch (visualArmor) {
      case 'familiar_wig': {
        // Tousled warm-brown adventurer hair with two sunlit streaks.
        ctx.fillStyle = '#3f2414';
        ctx.fillRect(cx - 5, headTop + 1, 10, 1);
        ctx.fillRect(cx - 6, headTop + 2, 12, 3);
        ctx.fillRect(cx - 6, headTop + 5, 2, 5);
        ctx.fillRect(cx + 4, headTop + 4, 2, 4);
        ctx.fillStyle = '#7c4a24';
        ctx.fillRect(cx - 4, headTop + 2, 7, 2);
        ctx.fillRect(cx - 5, headTop + 4, 2, 3);
        ctx.fillRect(cx + 2, headTop + 2, 3, 1);
        ctx.fillStyle = '#a86b34';
        ctx.fillRect(cx - 3, headTop + 2, 2, 1);
        ctx.fillRect(cx + 1, headTop + 1, 2, 1);
        ctx.fillStyle = '#5b371f';
        ctx.fillRect(cx - 6, headTop + 8, 1, 2);
        ctx.fillRect(cx + 5, headTop + 7, 1, 2);

        // Pale-blue light leather coat.
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 5, torsoY, 10, waistY - torsoY + 2);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(cx - 4, torsoY, 8, 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(cx - 5, waistY - 1, 10, 3);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(cx - 3, torsoY, 2, 2);
        ctx.fillRect(cx + 1, torsoY, 2, 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 7, torsoY + 1, 2, 5);
        ctx.fillRect(cx + 5, torsoY + 1, 2, 5);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(cx - 7, torsoY + 1, 1, 2);
        ctx.fillRect(cx + 5, torsoY + 1, 1, 2);

        // Gold waist clasp.
        ctx.fillStyle = '#92400e';
        ctx.fillRect(cx - 5, waistY - 1, 10, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 2, waistY - 1, 4, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 1, waistY - 1, 2, 1);
        break;
      }
      case 'hero_outfit': {
        const back = facing === 1 ? -1 : 1;
        // Emerald cape sweeping out behind the shoulders.
        for (let row = 0; row < feetY - torsoY - 3; row += 1) {
          const spread = 3 + Math.floor(row * 0.42);
          const startX = back === 1 ? cx + 4 : cx - 4 - spread;
          ctx.fillStyle = row % 4 === 0 ? '#065f46' : '#047857';
          ctx.fillRect(startX, torsoY + row, spread, 1);
        }
        ctx.fillStyle = '#10b981';
        const capeEdgeX = back === 1 ? cx + 4 : cx - 7;
        ctx.fillRect(capeEdgeX, torsoY + 2, 1, feetY - torsoY - 8);

        // Emerald tunic with a gold clasp and belt ring.
        ctx.fillStyle = '#059669';
        ctx.fillRect(cx - 5, torsoY, 10, waistY - torsoY + 3);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(cx - 4, torsoY, 8, 2);
        ctx.fillStyle = '#047857';
        ctx.fillRect(cx - 5, waistY, 10, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 1, torsoY + 1, 2, 2);
        ctx.fillRect(cx - 2, waistY - 1, 4, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 1, waistY - 1, 2, 1);

        // Long leather boots with gold cuffs.
        ctx.fillStyle = '#3b2114';
        ctx.fillRect(cx - 5, feetY - 6, 4, 6);
        ctx.fillRect(cx + 1, feetY - 6, 4, 6);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx - 5, feetY - 4, 4, 2);
        ctx.fillRect(cx + 1, feetY - 4, 4, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 5, feetY - 6, 4, 1);
        ctx.fillRect(cx + 1, feetY - 6, 4, 1);

        // Iconic pointed green cap with a drooping tail.
        const hatCone: ReadonlyArray<readonly [number, number]> = [
          [-3, 2],
          [-2, 4],
          [-1, 5],
          [0, 6],
          [1, 8],
          [2, 9],
          [3, 10],
        ];
        for (let index = 0; index < hatCone.length; index += 1) {
          const [offset, width] = hatCone[index];
          const rowY = headTop + offset;
          ctx.fillStyle = '#022c22';
          ctx.fillRect(cx - width / 2, rowY, width, 1);
          ctx.fillStyle = offset >= 1 ? '#059669' : '#10b981';
          if (width > 2) {
            ctx.fillRect(cx - width / 2 + 1, rowY, width - 2, 1);
          } else {
            ctx.fillRect(cx - width / 2, rowY, 1, 1);
          }
        }
        ctx.fillStyle = '#022c22';
        ctx.fillRect(cx - 7, headTop + 4, 14, 2);
        ctx.fillStyle = '#047857';
        ctx.fillRect(cx - 6, headTop + 4, 12, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 5, headTop + 3, 10, 1);
        // Drooping cap tail toward the character's back.
        ctx.fillStyle = '#059669';
        ctx.fillRect(cx + back * 2, headTop - 4, 4, 1);
        ctx.fillRect(cx + back * 5, headTop - 3, 3, 1);
        ctx.fillRect(cx + back * 7, headTop - 2, 2, 1);
        ctx.fillStyle = '#022c22';
        ctx.fillRect(cx + back * 2, headTop - 3, 4, 1);
        ctx.fillRect(cx + back * 5, headTop - 2, 3, 1);
        break;
      }
      case 'archaeologist_suit': {
        // Classic dark-brown wide-brim explorer fedora.
        ctx.fillStyle = '#451a03';
        ctx.fillRect(cx - 4, headTop, 9, 5);
        ctx.fillRect(cx - 8, headTop + 4, 16, 2);
        ctx.fillRect(cx - 6, headTop + 6, 12, 1);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(cx - 3, headTop + 1, 7, 3);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - 3, headTop + 1, 2, 2);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx + 2, headTop + 1, 2, 3);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - 7, headTop + 4, 14, 1);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(cx - 7, headTop + 4, 5, 1);
        // Leather hatband and gold buckle.
        ctx.fillStyle = '#292524';
        ctx.fillRect(cx - 3, headTop + 3, 7, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 1, headTop + 3, 2, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 1, headTop + 3, 1, 1);

        // Caramel expedition trench coat with a popped collar.
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - 5, torsoY, 10, waistY - torsoY + 4);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(cx - 4, torsoY, 8, 2);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(cx - 5, waistY + 1, 10, 3);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx - 5, torsoY - 1, 3, 3);
        ctx.fillRect(cx + 2, torsoY - 1, 3, 3);
        // Diagonal leather bandolier and its brass buckle.
        ctx.save();
        ctx.translate(cx, torsoY + 3);
        ctx.rotate(facing === 1 ? 0.58 : -0.58);
        ctx.fillStyle = '#451a03';
        ctx.fillRect(-6, -1, 12, 2);
        ctx.fillStyle = '#a16207';
        ctx.fillRect(-6, 0, 12, 1);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        // Wide belt and satchel.
        ctx.fillStyle = '#451a03';
        ctx.fillRect(cx - 5, waistY - 1, 10, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 1, waistY - 1, 2, 2);
        ctx.fillStyle = '#292524';
        ctx.fillRect(cx + (facing === 1 ? 4 : -7), waistY + 2, 3, 4);
        ctx.fillStyle = '#a16207';
        ctx.fillRect(cx + (facing === 1 ? 5 : -6), waistY + 3, 1, 1);
        break;
      }
      case 'princess_dress': {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
        // Shining gold tiara with three points and rose gems.
        ctx.fillStyle = '#a16207';
        ctx.fillRect(cx - 4, headTop + 1, 9, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 4, headTop, 1, 3);
        ctx.fillRect(cx - 0.5, headTop - 1, 1, 4);
        ctx.fillRect(cx + 4, headTop, 1, 3);
        ctx.fillRect(cx - 3, headTop + 1, 7, 2);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 3, headTop + 1, 1, 1);
        ctx.fillRect(cx + 2, headTop + 1, 1, 1);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(cx - 2, headTop + 2, 1, 1);
        ctx.fillRect(cx + 1, headTop + 2, 1, 1);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(cx - 1, headTop + 1, 1, 1);

        // Fitted pink bodice with puff sleeves and a gold waistband.
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(cx - 4, torsoY, 8, waistY - torsoY + 1);
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(cx - 3, torsoY, 6, 1);
        ctx.fillStyle = '#be185d';
        ctx.fillRect(cx - 4, waistY - 1, 8, 1);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(cx - 6, torsoY, 2, 3);
        ctx.fillRect(cx + 4, torsoY, 2, 3);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 4, waistY, 8, 1);

        // Dreamy two-layer pink-and-gold floor-length skirt.
        const skirtTop = waistY + 1;
        for (let row = 0; row < feetY - skirtTop; row += 1) {
          const outerHalf = 5 + Math.floor(row * 0.34);
          ctx.fillStyle = row > feetY - skirtTop - 3 ? '#f59e0b' : '#d97706';
          ctx.fillRect(cx - outerHalf - 1, skirtTop + row, (outerHalf + 1) * 2, 1);
        }
        for (let row = 0; row < feetY - skirtTop; row += 1) {
          const innerHalf = 4 + Math.floor(row * 0.3);
          const shade = row < 3 ? '#f472b6' : row % 3 === 0 ? '#ec4899' : '#db2777';
          ctx.fillStyle = shade;
          ctx.fillRect(cx - innerHalf, skirtTop + row, innerHalf * 2, 1);
          if (row % 2 === 0) {
            ctx.fillStyle = '#fbcfe8';
            ctx.fillRect(cx - innerHalf, skirtTop + row, 1, 1);
          }
        }
        // Starlight sparkles along the hem.
        ctx.globalAlpha = 0.4 + pulse * 0.5;
        ctx.fillStyle = '#fff7ed';
        ctx.fillRect(cx - 8, skirtTop + 3, 3, 1);
        ctx.fillRect(cx - 7, skirtTop + 2, 1, 3);
        ctx.fillRect(cx + 5, skirtTop + 5, 3, 1);
        ctx.fillRect(cx + 6, skirtTop + 4, 1, 3);
        ctx.fillRect(cx - 2, skirtTop + 7, 1, 1);
        ctx.fillRect(cx + 3, skirtTop + 10, 1, 1);
        ctx.fillStyle = '#fde047';
        ctx.globalAlpha = 0.5 + pulse * 0.4;
        ctx.fillRect(cx - 5, skirtTop + 8, 1, 1);
        ctx.fillRect(cx + 1, skirtTop + 4, 1, 1);
        ctx.globalAlpha = 1;
        break;
      }
      default:
        break;
    }

    ctx.restore();
  }

  /**
   * v2.18.0 bed sleep pose: the character is rotated onto the mattress, tucked
   * under a crimson quilt corner and periodically exhales a soft rising "Zzz".
   */
  private drawSleepingPlayer(
    ctx: CanvasRenderingContext2D,
    p: GameState['player'],
    now: number,
  ): void {
    const bedTileX = p.bedTileX ?? Math.floor(p.x / TILE_SIZE);
    const bedTileY =
      p.bedTileY ?? Math.floor((p.y + p.height) / TILE_SIZE);
    const bedCX = bedTileX * TILE_SIZE + TILE_SIZE / 2;
    const bedCY = bedTileY * TILE_SIZE + 9;
    const breathe = Math.sin(now * 0.0018) * 0.55;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.translate(bedCX, bedCY + breathe);
    // Head toward the pillow (left of the headboard) and feet toward the rail.
    ctx.rotate(-Math.PI / 2);
    ctx.scale(0.64, 0.64);

    // Legs and boots tucked beneath the quilt.
    ctx.fillStyle = '#334155';
    ctx.fillRect(-4, 1, 8, 9);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-4, 10, 8, 3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-4, 2, 1, 7);

    // Soft night-shirt torso and a resting arm.
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-4, -4, 8, 6);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(-4, -4, 8, 1);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-4, 1, 8, 1);
    ctx.fillStyle = '#e0b184';
    ctx.fillRect(-6, -3, 2, 5);
    ctx.fillStyle = '#f2cda3';
    ctx.fillRect(-6, -3, 1, 2);

    // Relaxed head with closed eyes and a tuft of brown hair on the pillow.
    ctx.fillStyle = '#4a2f1d';
    ctx.fillRect(-4, -12, 8, 3);
    ctx.fillRect(-4, -9, 2, 5);
    ctx.fillRect(3, -9, 1, 2);
    ctx.fillStyle = '#e8bb8b';
    ctx.fillRect(-2, -11, 6, 7);
    ctx.fillStyle = '#f2cda3';
    ctx.fillRect(-1, -11, 5, 1);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(1, -8, 2, 1);
    ctx.fillStyle = '#c98f63';
    ctx.fillRect(2, -6, 2, 1);

    // Warm crimson quilt folded over the chest with a stitched hem.
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(-5, -1, 10, 15);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(-4, 0, 8, 13);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-4, 0, 8, 2);
    ctx.fillStyle = '#f87171';
    ctx.fillRect(-3, 0, 3, 1);
    ctx.fillRect(-4, 4, 1, 1);
    ctx.fillRect(2, 7, 1, 1);
    ctx.fillRect(-2, 10, 1, 1);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(-4, 11, 8, 2);
    // Draped quilt corner spilling past the mattress edge.
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-7, 8, 3, 6);
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(-7, 13, 3, 1);
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(-6, 9, 1, 1);
    ctx.restore();

    // Two soft "Zzz" puffs drifting up over the pillow.
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 9px "Courier New", monospace';
    ctx.shadowColor = 'rgba(192, 132, 252, 0.65)';
    ctx.shadowBlur = 4;
    for (let puff = 0; puff < 2; puff += 1) {
      const cycle = ((now * 0.00056 + puff * 0.5) % 1 + 1) % 1;
      const rise = cycle * 12;
      const alpha = Math.sin(cycle * Math.PI) * 0.78;
      if (alpha <= 0.02) {
        continue;
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = puff === 0 ? '#f5d0fe' : '#e9d5ff';
      ctx.fillText('Zzz', bedCX - 11, bedCY - 12 - rise);
    }
    ctx.restore();
  }

  /**
   * v2.18.0 quick-stack flights: glowing item motes arc from the player to the
   * target storage chest along an upward quadratic Bezier with a fading star
   * tail. Purely cosmetic; the stack itself is already committed by the system.
   */
  private drawChestFlights(
    ctx: CanvasRenderingContext2D,
    state: GameState,
  ): void {
    const flights = state.chestFlights;
    if (!flights || flights.length === 0) {
      return;
    }
    const camera = state.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const flight of flights) {
      if (
        !Number.isFinite(flight.age) ||
        !Number.isFinite(flight.maxAge) ||
        flight.maxAge <= 0
      ) {
        continue;
      }
      const t = clamp01(flight.age / flight.maxAge);
      const dx = flight.toX - flight.fromX;
      const dy = flight.toY - flight.fromY;
      const minX = Math.min(flight.fromX, flight.toX);
      const maxX = Math.max(flight.fromX, flight.toX);
      const minY = Math.min(flight.fromY, flight.toY);
      const maxY = Math.max(flight.fromY, flight.toY);
      // The control point lifts the arc up to 90 px above both endpoints.
      const arcMinY = minY - 96;
      if (
        maxX < camera.x - 32 ||
        minX > camera.x + camera.width + 32 ||
        maxY < camera.y - 64 ||
        arcMinY > camera.y + camera.height + 32
      ) {
        continue;
      }

      const ctrlX = flight.fromX + dx * 0.5;
      const ctrlY =
        minY - Math.max(30, Math.min(90, Math.hypot(dx, dy) * 0.42));
      const pointAt = (u: number): { x: number; y: number } => {
        const inv = 1 - u;
        return {
          x:
            inv * inv * flight.fromX +
            2 * inv * u * ctrlX +
            u * u * flight.toX,
          y:
            inv * inv * flight.fromY +
            2 * inv * u * ctrlY +
            u * u * flight.toY,
        };
      };

      const fade =
        t < 0.1 ? t / 0.1 : t > 0.82 ? clamp01((1 - t) / 0.18) : 1;

      // Very faint guide arc keeps the destination readable.
      ctx.globalAlpha = 0.1 * fade;
      ctx.strokeStyle = flight.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(flight.fromX, flight.fromY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, flight.toX, flight.toY);
      ctx.stroke();

      // Fading spark trail behind the mote.
      for (let tail = 9; tail >= 1; tail -= 1) {
        const u = t - tail * 0.028;
        if (u <= 0) {
          continue;
        }
        const tailPoint = pointAt(u);
        const tailFade = 1 - tail / 10;
        ctx.globalAlpha = 0.6 * tailFade * fade;
        ctx.fillStyle = flight.color;
        const size = tail < 4 ? 2 : 1;
        ctx.fillRect(
          Math.round(tailPoint.x) - size / 2,
          Math.round(tailPoint.y) - size / 2,
          size,
          size,
        );
        if (tail % 3 === 0) {
          ctx.fillStyle = '#fff7d6';
          ctx.fillRect(Math.round(tailPoint.x), Math.round(tailPoint.y), 1, 1);
        }
      }

      const head = pointAt(t);
      const headX = Math.round(head.x);
      const headY = Math.round(head.y);
      // Soft halo plus a crisp four-point star at the mote.
      ctx.globalAlpha = 0.32 * fade;
      ctx.fillStyle = flight.color;
      ctx.beginPath();
      ctx.arc(headX, headY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95 * fade;
      ctx.beginPath();
      ctx.arc(headX, headY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.8 * fade;
      ctx.fillRect(headX - 3, headY, 7, 1);
      ctx.fillRect(headX, headY - 3, 1, 7);
      ctx.fillStyle = flight.color;
      ctx.fillRect(headX - 1, headY - 1, 2, 2);

      // Landing sparkle once the mote reaches the chest lip.
      if (t > 0.82) {
        const landing = clamp01((t - 0.82) / 0.18);
        ctx.globalAlpha = (1 - landing) * 0.6 * fade;
        ctx.strokeStyle = flight.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(flight.toX, flight.toY, 3 + landing * 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFishingBobber(state: GameState, now: number): void {
    const bobber = state.fishingBobber;
    if (!bobber || !bobber.active) {
      return;
    }
    const ctx = this.ctx;
    const player = state.player;
    const biting = bobber.biting;
    const shake = biting ? Math.sin(now * 0.075) * 3.6 : 0;
    const idleBob = bobber.inWater
      ? Math.sin(bobber.bobPhase + now * 0.0022) * 1.7
      : Math.sin(now * 0.005) * 0.7;
    const bobX = bobber.x + shake;
    const bobY = bobber.y + idleBob + (biting ? Math.sin(now * 0.12) * 2.2 : 0);

    const handX = player.x + player.width / 2 + player.facing * 7;
    const handY = player.y + player.height * 0.42;
    const midX = (handX + bobX) / 2 + Math.sin(now * 0.0016) * 4;
    const sag = Math.min(56, Math.hypot(bobX - handX, bobY - handY) * 0.1) + 5;

    ctx.save();
    // Elegant, faintly sagging monofilament line.
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.quadraticCurveTo(midX, Math.max(handY, bobY) + sag, bobX, bobY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.quadraticCurveTo(midX, Math.max(handY, bobY) + sag, bobX, bobY);
    ctx.stroke();

    if (bobber.inWater && biting) {
      // Golden expanding splash rings telegraph the bite window.
      for (let ring = 0; ring < 2; ring += 1) {
        const progress = ((now * 0.0018 + ring * 0.5) % 1);
        const alpha = (1 - progress) * 0.6;
        ctx.strokeStyle = `rgba(250, 204, 21, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(
          bobber.x,
          bobber.y + 2,
          5 + progress * 18,
          2 + progress * 7,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
    } else if (bobber.inWater) {
      const ripple = 0.5 + 0.5 * Math.sin(now * 0.004 + bobber.bobPhase);
      ctx.strokeStyle = `rgba(224, 242, 254, ${(0.2 + ripple * 0.24).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(bobber.x, bobber.y + 2.4, 5.5, 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Red-and-white float with a soft drop shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(bobX, bobY + 5.2, 4.6, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(bobX, bobY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bobX, bobY, 4.2, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = biting ? '#facc15' : '#334155';
    ctx.lineWidth = biting ? 1.5 : 1;
    ctx.beginPath();
    ctx.arc(bobX, bobY, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(bobX - 1, bobY - 3, 2, 1);

    if (biting) {
      const pulse = 0.72 + 0.28 * Math.sin(now * 0.016);
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.5 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bobX, bobY, 8 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.9)';
      ctx.strokeText('!', bobX, bobY - 11 - Math.abs(shake));
      ctx.fillStyle = `rgba(253, 224, 71, ${pulse.toFixed(3)})`;
      ctx.fillText('!', bobX, bobY - 11 - Math.abs(shake));
    }
    ctx.restore();
  }

  private drawBoss(state: GameState): void {
    const boss = state.boss;
    if (!boss.active) {
      return;
    }
    const camera = state.camera;
    if (
      boss.x + boss.radius < camera.x - 96 ||
      boss.x - boss.radius > camera.x + camera.width + 96 ||
      boss.y + boss.radius < camera.y - 96 ||
      boss.y - boss.radius > camera.y + camera.height + 96
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = performance.now();
    const radius = Math.max(16, boss.radius);
    const phaseTwo = boss.phase === 2;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0032);
    const sprite = this.atlas.getEntitySprite(phaseTwo ? 'boss_p2' : 'boss_p1');
    const spriteScale = sprite
      ? Math.min((radius * 2) / sprite.naturalWidth, (radius * 2) / sprite.naturalHeight)
      : 0;
    const spriteWidth = sprite ? sprite.naturalWidth * spriteScale : 0;
    const spriteHeight = sprite ? sprite.naturalHeight * spriteScale : 0;

    // Dash afterimages live in world space, before the boss transform.
    for (const ghost of boss.trail) {
      const alpha = clamp01(ghost.alpha);
      if (alpha <= 0.01) {
        continue;
      }
      if (sprite) {
        ctx.save();
        ctx.translate(ghost.x, ghost.y);
        ctx.rotate(boss.rotation);
        ctx.globalAlpha = alpha * 0.3;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = alpha * 0.42;
      ctx.fillStyle = phaseTwo ? '#b91c1c' : '#7f1d1d';
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, radius * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(boss.rotation);

    if (!sprite) {
      // Dark-red nerve tentacles streaming out behind the eyeball.
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i += 1) {
        const spread = (i - 2.5) / 2.5;
        const baseX = -radius * 0.55;
        const baseY = spread * radius * 0.52;
        const sway =
          Math.sin(now * 0.0022 + i * 1.37) * radius * 0.38 +
          Math.sin(boss.aiTimer * 2.1 + i) * radius * 0.08;
        const length = radius * (1.2 + Math.abs(spread) * 0.45);
        const endX = baseX - length;
        const endY = baseY + sway;
        ctx.strokeStyle = phaseTwo ? 'rgba(150, 24, 34, 0.92)' : 'rgba(96, 20, 26, 0.86)';
        ctx.lineWidth = Math.max(2, radius * 0.085) * (1 - Math.abs(spread) * 0.18);
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.quadraticCurveTo(baseX - length * 0.55, baseY + sway * 0.18, endX, endY);
        ctx.stroke();
        ctx.fillStyle = phaseTwo ? '#8f1d24' : '#5b1418';
        ctx.beginPath();
        ctx.arc(endX, endY, Math.max(1.3, radius * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = 'butt';
    }

    // Enraged phase: a hungry crimson aura around the shell.
    if (phaseTwo) {
      const auraRadius = radius * (1.55 + pulse * 0.12);
      const aura = ctx.createRadialGradient(0, 0, radius * 0.58, 0, 0, auraRadius);
      aura.addColorStop(0, 'rgba(190, 18, 38, 0.42)');
      aura.addColorStop(0.6, 'rgba(120, 8, 22, 0.2)');
      aura.addColorStop(1, 'rgba(80, 0, 10, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    if (sprite) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);

      if (boss.invulnTimer > 0) {
        const flashAlpha = 0.22 + 0.3 * (0.5 + 0.5 * Math.sin(now * 0.055));
        ctx.globalAlpha = flashAlpha;
        ctx.filter = 'brightness(0) invert(1)';
        ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      return;
    }

    // Huge white eyeball with a subtle rim.
    const eye = ctx.createRadialGradient(
      -radius * 0.34,
      -radius * 0.38,
      radius * 0.1,
      0,
      0,
      radius,
    );
    if (phaseTwo) {
      eye.addColorStop(0, '#fff1ef');
      eye.addColorStop(0.55, '#f3c4bd');
      eye.addColorStop(1, '#a94a44');
    } else {
      eye.addColorStop(0, '#ffffff');
      eye.addColorStop(0.58, '#f1f5f9');
      eye.addColorStop(1, '#c3cedd');
    }
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = phaseTwo ? 'rgba(248, 113, 113, 0.78)' : 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = Math.max(1, radius * 0.045);
    ctx.stroke();

    // Thin red blood vessels crawling across the sclera.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.98, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = phaseTwo ? 'rgba(220, 38, 38, 0.9)' : 'rgba(185, 28, 28, 0.6)';
    ctx.lineWidth = Math.max(1, radius * 0.022);
    for (let i = 0; i < 5; i += 1) {
      const angle = -2.35 + i * 0.92;
      const startX = Math.cos(angle) * radius * 0.96;
      const startY = Math.sin(angle) * radius * 0.96;
      const midX = Math.cos(angle) * radius * 0.55 + Math.sin(angle * 2.3) * radius * 0.12;
      const midY = Math.sin(angle) * radius * 0.55 - Math.cos(angle * 1.7) * radius * 0.12;
      const endX = Math.cos(angle) * radius * 0.18;
      const endY = Math.sin(angle) * radius * 0.18;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY, endX, endY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(
        midX + Math.cos(angle + 0.9) * radius * 0.14,
        midY + Math.sin(angle + 0.9) * radius * 0.14,
      );
      ctx.stroke();
    }
    ctx.restore();

    // Deep-red iris and black vertical pupil at the front (+x after rotation).
    const irisX = radius * 0.32;
    const irisRadius = radius * 0.45;
    const iris = ctx.createRadialGradient(
      irisX - radius * 0.08,
      -radius * 0.08,
      radius * 0.04,
      irisX,
      0,
      irisRadius,
    );
    iris.addColorStop(0, phaseTwo ? '#ff7a6b' : '#ef4444');
    iris.addColorStop(0.55, phaseTwo ? '#c81e1e' : '#991b1b');
    iris.addColorStop(1, '#3f0a0a');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(irisX, 0, irisRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
    ctx.lineWidth = Math.max(1, radius * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#050303';
    ctx.beginPath();
    ctx.ellipse(
      irisX + radius * 0.1,
      0,
      irisRadius * 0.28,
      irisRadius * 0.62,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(
      Math.round(irisX - irisRadius * 0.3),
      Math.round(-irisRadius * 0.34),
      Math.max(1, radius * 0.05),
      Math.max(1, radius * 0.05),
    );

    // Enraged phase: the shell cracks open into a fanged maw.
    if (phaseTwo) {
      const r = radius;
      const maw = ctx.createLinearGradient(r * 0.02, r * 0.2, r * 0.98, r * 0.68);
      maw.addColorStop(0, '#7f1d1d');
      maw.addColorStop(0.55, '#450a0a');
      maw.addColorStop(1, '#160204');
      ctx.fillStyle = maw;
      ctx.beginPath();
      ctx.moveTo(r * 0.02, r * 0.24);
      ctx.quadraticCurveTo(r * 0.44, r * 0.1, r * 0.98, r * 0.3);
      ctx.quadraticCurveTo(r * 0.88, r * 0.66, r * 0.5, r * 0.7);
      ctx.quadraticCurveTo(r * 0.12, r * 0.66, r * 0.02, r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2b0508';
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.stroke();

      ctx.fillStyle = `rgba(239, 68, 68, ${(0.14 + pulse * 0.16).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(r * 0.52, r * 0.46, r * 0.32, r * 0.14, 0.06, 0, Math.PI * 2);
      ctx.fill();

      // Two rows of jagged white fangs.
      for (let i = 0; i < 6; i += 1) {
        const t = (i + 0.5) / 6;
        const x = r * (0.12 + t * 0.76);
        const topY = r * (0.255 - Math.sin(t * Math.PI) * 0.07 + t * 0.035);
        const bottomY = r * (0.49 + Math.sin(t * Math.PI) * 0.12 + t * 0.11);
        const half = r * 0.055;
        const height = r * (0.1 + (i % 2) * 0.026);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(x - half, topY);
        ctx.lineTo(x + half, topY);
        ctx.lineTo(x, topY + height);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - half, bottomY);
        ctx.lineTo(x + half, bottomY);
        ctx.lineTo(x, bottomY - height);
        ctx.closePath();
        ctx.fill();
      }
    }

    // v2.25.0 — crisp 16-bit body replaces the smooth gradient eyeball.
    drawBossPixelSprite(
      ctx,
      'eye_of_cthulhu',
      phaseTwo ? 'phase2' : 'phase1',
      0,
      0,
      radius * 2.7,
      radius * 2.7,
      { hitFlash: boss.invulnTimer > 0 },
    );

    // White hit flash while invulnerable.
    if (boss.invulnTimer > 0) {
      const flashAlpha = 0.16 + 0.24 * (0.5 + 0.5 * Math.sin(now * 0.055));
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private traceKingSlimeBody(
    ctx: CanvasRenderingContext2D,
    radius: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(-radius, 0);
    ctx.bezierCurveTo(
      -radius,
      -radius * 0.92,
      -radius * 0.68,
      -radius * 1.3,
      0,
      -radius * 1.34,
    );
    ctx.bezierCurveTo(
      radius * 0.68,
      -radius * 1.3,
      radius,
      -radius * 0.92,
      radius,
      0,
    );
    ctx.quadraticCurveTo(radius * 0.45, radius * 0.18, 0, radius * 0.2);
    ctx.quadraticCurveTo(-radius * 0.45, radius * 0.18, -radius, 0);
    ctx.closePath();
  }

  private drawKingSlime(state: GameState): void {
    const king = state.kingSlime;
    if (!king?.active) {
      return;
    }
    const camera = state.camera;
    const extent = king.radius * 1.6 + 48;
    if (
      king.x < camera.x - extent ||
      king.x > camera.x + camera.width + extent ||
      king.y < camera.y - extent ||
      king.y > camera.y + camera.height + extent
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = performance.now();
    const alpha = clamp01(king.teleportAlpha);
    if (alpha <= 0.01) {
      return;
    }
    const radius = Math.max(14, king.radius);
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0034);

    ctx.save();
    ctx.globalAlpha = alpha;
    // Squash/stretch around the slime's bottom-center contact point.
    ctx.translate(king.x, king.y + radius);
    ctx.scale(Math.max(0.35, king.squashX), Math.max(0.35, king.squashY));

    // Soft ground glow beneath the jelly body.
    const groundGlow = ctx.createRadialGradient(
      0,
      0,
      radius * 0.2,
      0,
      0,
      radius * 1.35,
    );
    groundGlow.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
    groundGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = groundGlow;
    ctx.fillRect(-radius * 1.5, -radius * 0.5, radius * 3, radius * 1.2);

    // Bright blue dome-shaped body.
    const body = ctx.createRadialGradient(
      -radius * 0.38,
      -radius * 0.92,
      radius * 0.12,
      0,
      -radius * 0.58,
      radius * 1.55,
    );
    body.addColorStop(0, 'rgba(240, 249, 255, 0.98)');
    body.addColorStop(0.3, 'rgba(125, 211, 252, 0.97)');
    body.addColorStop(0.64, 'rgba(56, 189, 248, 0.94)');
    body.addColorStop(0.88, 'rgba(2, 132, 199, 0.94)');
    body.addColorStop(1, 'rgba(7, 89, 133, 0.96)');
    this.traceKingSlimeBody(ctx, radius);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(7, 89, 133, 0.95)';
    ctx.lineWidth = Math.max(1.6, radius * 0.045);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.42)';
    ctx.lineWidth = 1;
    this.traceKingSlimeBody(ctx, radius * 0.93);
    ctx.stroke();

    // Translucent bubbles suspended inside the gel.
    ctx.save();
    this.traceKingSlimeBody(ctx, radius);
    ctx.clip();
    for (let index = 0; index < 7; index += 1) {
      const bubbleX =
        Math.sin(now * 0.0011 + index * 2.13) * radius * 0.46;
      const bubbleY =
        -radius * (0.22 + ((index * 0.137 + now * 0.00008) % 0.82));
      const bubbleR = radius * (0.045 + (index % 3) * 0.016);
      ctx.fillStyle = `rgba(224, 247, 255, ${(0.3 + pulse * 0.18).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bubbleX, bubbleY, bubbleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();

    // Floating black ninja silhouette, gently bobbing and swaying inside.
    const bob = Math.sin(now * 0.0024) * radius * 0.035;
    const sway =
      Math.sin(now * 0.0016) * 0.055 +
      clamp(king.vx / 1400, -0.08, 0.08);
    ctx.save();
    ctx.translate(0, -radius * 0.56);
    ctx.rotate(sway);

    // Crimson headband ribbons trail behind the hood.
    ctx.strokeStyle = '#b91c1c';
    ctx.lineCap = 'round';
    for (let ribbon = 0; ribbon < 2; ribbon += 1) {
      const wave = Math.sin(now * 0.004 + ribbon * 1.7) * radius * 0.05;
      ctx.lineWidth = radius * (0.03 - ribbon * 0.006);
      ctx.beginPath();
      ctx.moveTo(-radius * 0.13, -radius * 0.3 + bob + ribbon * radius * 0.04);
      ctx.quadraticCurveTo(
        -radius * 0.36,
        -radius * 0.34 + bob + wave,
        -radius * 0.55,
        -radius * 0.22 + bob + wave * 1.4,
      );
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // Torso and hood silhouette.
    ctx.fillStyle = '#0b1220';
    ctx.beginPath();
    ctx.ellipse(
      0,
      bob + radius * 0.02,
      radius * 0.21,
      radius * 0.26,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -radius * 0.29 + bob, radius * 0.165, 0, Math.PI * 2);
    ctx.fill();
    // Shoulder pads / scarf knot keep the ninja readable at a distance.
    ctx.beginPath();
    ctx.ellipse(
      -radius * 0.19,
      -radius * 0.1 + bob,
      radius * 0.1,
      radius * 0.07,
      -0.35,
      0,
      Math.PI * 2,
    );
    ctx.ellipse(
      radius * 0.19,
      -radius * 0.1 + bob,
      radius * 0.1,
      radius * 0.07,
      0.35,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Red eye band and pale eye glints.
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(
      -radius * 0.16,
      -radius * 0.32 + bob,
      radius * 0.32,
      radius * 0.035,
    );
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(
      -radius * 0.09,
      -radius * 0.3 + bob,
      radius * 0.035,
      radius * 0.02,
    );
    ctx.fillRect(
      radius * 0.045,
      -radius * 0.3 + bob,
      radius * 0.035,
      radius * 0.02,
    );
    ctx.restore();

    // Damage flash: a soft white wash over the whole body.
    if (king.invulnTimer > 0) {
      ctx.save();
      ctx.globalAlpha = alpha * (0.24 + pulse * 0.22);
      this.traceKingSlimeBody(ctx, radius);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.restore();
    }

    // Oversized golden crown with a ruby, tilting with horizontal motion.
    const crownTilt =
      clamp(king.vx / 900, -0.24, 0.24) + Math.sin(now * 0.0015) * 0.03;
    ctx.save();
    ctx.translate(0, -radius * 1.3);
    ctx.rotate(crownTilt);
    const crownWidth = radius * 0.72;
    const crownHeight = radius * 0.5;
    const gold = ctx.createLinearGradient(
      -crownWidth,
      -crownHeight,
      crownWidth,
      2,
    );
    gold.addColorStop(0, '#fff7c2');
    gold.addColorStop(0.3, '#fde047');
    gold.addColorStop(0.68, '#f59e0b');
    gold.addColorStop(1, '#b45309');
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(-crownWidth, 0);
    ctx.lineTo(-crownWidth, -crownHeight * 0.45);
    ctx.lineTo(-crownWidth * 0.55, -crownHeight * 0.1);
    ctx.lineTo(-crownWidth * 0.3, -crownHeight);
    ctx.lineTo(0, -crownHeight * 0.3);
    ctx.lineTo(crownWidth * 0.3, -crownHeight);
    ctx.lineTo(crownWidth * 0.55, -crownHeight * 0.1);
    ctx.lineTo(crownWidth, -crownHeight * 0.45);
    ctx.lineTo(crownWidth, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = Math.max(1, radius * 0.025);
    ctx.stroke();
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(-crownWidth * 0.86, -crownHeight * 0.34, 1.5, radius * 0.1);
    ctx.fillRect(-crownWidth * 0.23, -crownHeight * 0.86, 1.5, radius * 0.09);
    ctx.fillRect(crownWidth * 0.33, -crownHeight * 0.86, 1.5, radius * 0.09);

    // Ruby set into the crown band.
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(0, -crownHeight * 0.16, radius * 0.085, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -crownHeight * 0.16, radius * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecaca';
    ctx.fillRect(-1, -crownHeight * 0.16 - 1, 1, 1);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-crownWidth, -radius * 0.02, crownWidth * 2, radius * 0.035);
    ctx.restore();

    // v2.25.0 — pixel jelly dome, crown and internal ninja overlay.
    drawBossPixelSprite(
      ctx,
      'king_slime',
      'default',
      0,
      -radius * 0.58,
      radius * 2.35,
      radius * 2.7,
      { hitFlash: king.invulnTimer > 0 },
    );

    ctx.restore();
  }

  private drawSkeletron(state: GameState): void {
    const skeletron = state.skeletron;
    if (!skeletron?.active) {
      return;
    }
    const camera = state.camera;
    const visible =
      skeletron.x + skeletron.radius + 160 > camera.x &&
      skeletron.x - skeletron.radius - 160 < camera.x + camera.width &&
      skeletron.y + skeletron.radius + 160 > camera.y &&
      skeletron.y - skeletron.radius - 160 < camera.y + camera.height;
    const handVisible = skeletron.hands.some(
      (hand) =>
        hand.alive &&
        hand.x + hand.radius + 80 > camera.x &&
        hand.x - hand.radius - 80 < camera.x + camera.width &&
        hand.y + hand.radius + 80 > camera.y &&
        hand.y - hand.radius - 80 < camera.y + camera.height,
    );
    if (!visible && !handVisible) {
      return;
    }

    const now = performance.now();
    const spinning =
      skeletron.aiState === 'spin' || skeletron.aiState === 'enrage';
    const enraged = skeletron.aiState === 'enrage';

    if (spinning) {
      this.drawSkeletronSpinAura(skeletron, enraged, now);
    }
    for (const hand of skeletron.hands) {
      if (hand.alive) {
        this.drawSkeletronArm(skeletron, hand);
      }
    }
    for (const hand of skeletron.hands) {
      if (hand.alive) {
        this.drawSkeletronHand(hand, enraged, now);
      }
    }
    this.drawSkeletronHead(skeletron, enraged, spinning, now);
  }

  private drawAngelWings(
    cx: number,
    cy: number,
    player: GameState['player'],
  ): void {
    const ctx = this.ctx;
    const now = performance.now();
    const flying = player.isGliding === true && !player.onGround;
    const flap = flying
      ? Math.sin(now * 0.026) * 0.55
      : !player.onGround
        ? 0.25
        : -0.35;
    const spread = flying ? 1.15 : !player.onGround ? 0.95 : 0.65;

    ctx.save();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx - player.facing * 2, cy);
      ctx.scale(side, 1);
      ctx.rotate(flap);
      // Outer golden halo rim
      ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.beginPath();
      ctx.moveTo(1, 0);
      ctx.quadraticCurveTo(10 * spread, -13 * spread, 16 * spread, -5 * spread);
      ctx.quadraticCurveTo(13 * spread, 5 * spread, 2, 7);
      ctx.closePath();
      ctx.fill();
      // Pure white feather body
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(9 * spread, -10 * spread, 14 * spread, -4 * spread);
      ctx.quadraticCurveTo(11 * spread, 3 * spread, 2, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Compact flight meter under feet while airborne & draining
    const remaining = player.wingFlightTime ?? MAX_WING_FLIGHT_TIME;
    if (!player.onGround && remaining < MAX_WING_FLIGHT_TIME - 0.01) {
      const ratio = clamp01(remaining / MAX_WING_FLIGHT_TIME);
      const bw = 24;
      const bx = Math.round(cx - bw / 2);
      const by = Math.round(cy + 20);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = ratio > 0.25 ? '#fef08a' : '#fb7185';
      ctx.fillRect(bx, by, Math.round(bw * ratio), 2);
    }
    ctx.restore();
  }

  private drawTwinsBoss(state: GameState): void {
    const twins = state.twinsBoss;
    if (!twins?.active) {
      return;
    }
    const ctx = this.ctx;
    const ret = twins.retinazer;
    const spaz = twins.spazmatism;

    // Draw mechanical tendril tether when both eyes are alive
    if (ret.alive && spaz.alive) {
      const midX = (ret.x + spaz.x) / 2;
      const midY = (ret.y + spaz.y) / 2 + 24;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ret.x, ret.y);
      ctx.quadraticCurveTo(midX, midY, spaz.x, spaz.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    if (ret.alive) {
      this.drawSingleTwinEye(ret);
    }
    if (spaz.alive) {
      this.drawSingleTwinEye(spaz);
    }
  }

  private drawSingleTwinEye(eye: TwinEyeState): void {
    const ctx = this.ctx;
    const isRetinazer = eye.id === 'retinazer';
    const accent = isRetinazer ? '#ef4444' : '#22c55e';
    const glowColor = isRetinazer ? 'rgba(239, 68, 68, 0.35)' : 'rgba(34, 197, 94, 0.35)';
    const r = eye.radius;

    ctx.save();
    ctx.translate(eye.x, eye.y);
    ctx.rotate(eye.rotation);

    // Aura glow
    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.6);
    glow.addColorStop(0, glowColor);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Mechanical trailing cables behind the eye
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    for (const dy of [-12, 0, 12]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, dy);
      ctx.quadraticCurveTo(-r * 1.35, dy * 1.25, -r * 1.65, dy * 0.9);
      ctx.stroke();
    }

    // Armored mechanical sclera
    ctx.fillStyle = eye.phase === 2 ? '#94a3b8' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Metallic seam plating
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();

    if (eye.phase === 1) {
      // Phase 1: glowing mechanical iris
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(r * 0.46, 0, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(r * 0.56, 0, r * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(r * 0.44, -r * 0.16, 4, 4);
    } else if (isRetinazer) {
      // Phase 2 Retinazer: armored laser cannon barrel
      ctx.fillStyle = '#334155';
      ctx.fillRect(r * 0.35, -9, r * 0.85, 18);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(r * 0.95, -5, 10, 10);
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(r * 1.0, -2, 6, 4);
    } else {
      // Phase 2 Spazmatism: jagged mechanical maw glowing with cursed green flame
      ctx.fillStyle = '#052e16';
      ctx.beginPath();
      ctx.moveTo(r * 0.15, 0);
      ctx.lineTo(r * 1.05, -r * 0.58);
      ctx.lineTo(r * 1.05, r * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(r * 0.42, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      for (let t = -3; t <= 3; t += 1) {
        const ty = t * 5;
        ctx.fillRect(r * 0.85, ty - 2, 5, 3);
      }
    }

    // v2.25.0 — metal pixel eye / phase-two cannon or cursed maw.
    drawBossPixelSprite(
      ctx,
      'twins',
      isRetinazer
        ? eye.phase === 2
          ? 'retinazer_p2'
          : 'retinazer_p1'
        : eye.phase === 2
          ? 'spazmatism_p2'
          : 'spazmatism_p1',
      0,
      0,
      r * 2.6,
      r * 2.6,
      { hitFlash: eye.invulnTimer > 0 },
    );

    if (eye.invulnTimer > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSkeletronSpinAura(
    skeletron: SkeletronState,
    enraged: boolean,
    now: number,
  ): void {
    const ctx = this.ctx;
    const radius = Math.max(20, skeletron.radius);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let ring = 0; ring < 3; ring += 1) {
      const alpha = (enraged ? 0.26 : 0.2) - ring * 0.045;
      ctx.strokeStyle = enraged
        ? `rgba(248, 113, 113, ${Math.max(0.06, alpha)})`
        : `rgba(226, 232, 240, ${Math.max(0.05, alpha)})`;
      ctx.lineWidth = Math.max(1, 4 - ring);
      const start = skeletron.rotation + ring * 1.35 + now * 0.0006;
      ctx.beginPath();
      ctx.arc(
        skeletron.x,
        skeletron.y,
        radius * (1.08 + ring * 0.1),
        start,
        start + Math.PI * 1.3,
      );
      ctx.stroke();
    }
    const haze = ctx.createRadialGradient(
      skeletron.x,
      skeletron.y,
      radius * 0.4,
      skeletron.x,
      skeletron.y,
      radius * 1.5,
    );
    haze.addColorStop(0, enraged ? 'rgba(248, 113, 113, 0.13)' : 'rgba(226, 232, 240, 0.1)');
    haze.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(
      skeletron.x - radius * 1.5,
      skeletron.y - radius * 1.5,
      radius * 3,
      radius * 3,
    );
    ctx.restore();
  }

  private drawSkeletronArm(
    skeletron: SkeletronState,
    hand: SkeletronHandState,
  ): void {
    const ctx = this.ctx;
    const radius = Math.max(20, skeletron.radius);
    const shoulderX = skeletron.x + hand.side * radius * 0.42;
    const shoulderY = skeletron.y + radius * 0.22;
    const dx = hand.x - shoulderX;
    const dy = hand.y - shoulderY;
    const length = Math.hypot(dx, dy);
    if (length < 1) {
      return;
    }
    const nx = -dy / length;
    const ny = dx / length;
    const bend = Math.min(34, length * 0.26) * hand.side;
    const elbowX = (shoulderX + hand.x) / 2 + nx * bend;
    const elbowY = (shoulderY + hand.y) / 2 + ny * bend;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const segments: Array<[number, number, number, number]> = [
      [shoulderX, shoulderY, elbowX, elbowY],
      [elbowX, elbowY, hand.x, hand.y],
    ];
    // Dark silhouette gives the arm a readable outline against blue dungeon brick.
    for (const [x1, y1, x2, y2] of segments) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    for (const [x1, y1, x2, y2] of segments) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    for (const [x1, y1, x2, y2] of segments) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x1 - 1, y1 - 1);
      ctx.lineTo(x2 - 1, y2 - 1);
      ctx.stroke();
    }

    // Bulging bone knuckles at the shoulder, elbow and wrist.
    for (const [jx, jy, jr] of [
      [shoulderX, shoulderY, 5.5],
      [elbowX, elbowY, 6.5],
      [hand.x, hand.y, 5],
    ]) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(jx, jy, jr + 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(jx, jy, jr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(jx - 1.2, jy - 1.2, jr * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSkeletronHand(
    hand: SkeletronHandState,
    enraged: boolean,
    now: number,
  ): void {
    const ctx = this.ctx;
    const radius = Math.max(14, hand.radius);
    ctx.save();
    ctx.translate(hand.x, hand.y);

    if (hand.slapping) {
      const pulse = 0.65 + 0.35 * Math.sin(now * 0.02);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const danger = ctx.createRadialGradient(0, 0, radius * 0.3, 0, 0, radius * 2.2);
      danger.addColorStop(0, `rgba(239, 68, 68, ${0.32 * pulse})`);
      danger.addColorStop(0.55, 'rgba(220, 38, 38, 0.14)');
      danger.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = danger;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Mirror the hand so the fingers always point away from the skull.
    ctx.scale(hand.side, 1);

    const bone = ctx.createRadialGradient(
      -radius * 0.2,
      -radius * 0.3,
      radius * 0.1,
      0,
      0,
      radius * 1.1,
    );
    bone.addColorStop(0, '#f8fafc');
    bone.addColorStop(0.55, '#e2e8f0');
    bone.addColorStop(1, '#94a3b8');
    ctx.fillStyle = bone;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.62, radius * 0.72, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Wrist joint where the arm bone enters the palm.
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(-radius * 0.62, 0, radius * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const drawFinger = (
      baseX: number,
      baseY: number,
      tipX: number,
      tipY: number,
      width: number,
    ): void => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = width + 3;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = Math.max(1, width * 0.34);
      ctx.beginPath();
      ctx.moveTo(baseX - 0.8, baseY - 0.8);
      ctx.lineTo(tipX - 0.8, tipY - 0.8);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(tipX, tipY, width * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };

    const curl = hand.slapping ? 0.16 : 0.02;
    for (let finger = 0; finger < 4; finger += 1) {
      const spread = (finger - 1.5) / 1.5;
      const baseX = radius * 0.34;
      const baseY = radius * (spread * 0.38 - 0.06);
      const tipX = radius * (0.98 + Math.abs(spread) * 0.12 + curl);
      const tipY = radius * (spread * 0.66 - 0.04);
      drawFinger(baseX, baseY, tipX, tipY, Math.max(3.2, radius * 0.24));
    }
    // Opposable thumb curling below the palm.
    drawFinger(
      radius * 0.08,
      radius * 0.44,
      radius * (0.72 + curl),
      radius * 0.82,
      Math.max(3.2, radius * 0.25),
    );

    // v2.25.0 — crisp pixel bone palm and fingers.
    drawBossPixelSprite(
      ctx,
      'skeletron',
      'hand',
      0,
      0,
      radius * 2.5,
      radius * 2.5,
      { hitFlash: hand.invulnTimer > 0 },
    );

    if (hand.invulnTimer > 0) {
      const flash = 0.28 + 0.22 * Math.sin(now * 0.045);
      ctx.fillStyle = `rgba(248, 250, 252, ${Math.min(0.58, flash)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 0.62, radius * 0.72, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    if (enraged && hand.slapping) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 0.62, radius * 0.72, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSkeletronHead(
    skeletron: SkeletronState,
    enraged: boolean,
    spinning: boolean,
    now: number,
  ): void {
    const ctx = this.ctx;
    const radius = Math.max(20, skeletron.radius);
    ctx.save();
    ctx.translate(skeletron.x, skeletron.y);
    if (spinning) {
      ctx.rotate(skeletron.rotation);
    }

    // Cranium with a soft ivory-to-bone gradient.
    const skull = ctx.createRadialGradient(
      -radius * 0.28,
      -radius * 0.4,
      radius * 0.12,
      0,
      0,
      radius * 1.05,
    );
    skull.addColorStop(0, '#ffffff');
    skull.addColorStop(0.4, '#f1f5f9');
    skull.addColorStop(0.8, '#d6d3c8');
    skull.addColorStop(1, '#94a3b8');
    ctx.fillStyle = skull;
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.06, radius * 0.92, radius * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1.6, radius * 0.055);
    ctx.stroke();

    // Heavy brow ridge and hollow cheek planes.
    ctx.fillStyle = 'rgba(100, 116, 139, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.12, radius * 0.72, radius * 0.24, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(71, 85, 105, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-radius * 0.58, radius * 0.2, radius * 0.2, radius * 0.3, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(radius * 0.58, radius * 0.2, radius * 0.2, radius * 0.3, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Deep black eye sockets with burning crimson pupils.
    for (const side of [-1, 1] as const) {
      const eyeX = side * radius * 0.35;
      const eyeY = -radius * 0.08;
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.ellipse(
        eyeX,
        eyeY,
        radius * 0.24,
        radius * 0.27,
        side * 0.1,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.save();
      ctx.shadowColor = enraged ? '#ff2d1a' : '#dc2626';
      ctx.shadowBlur = radius * (enraged ? 1.05 : 0.62);
      const glow = ctx.createRadialGradient(
        eyeX,
        eyeY,
        radius * 0.02,
        eyeX,
        eyeY,
        radius * 0.2,
      );
      glow.addColorStop(0, '#fff1f2');
      glow.addColorStop(0.3, enraged ? '#ff3b1f' : '#ef4444');
      glow.addColorStop(1, enraged ? 'rgba(220, 38, 38, 0.78)' : 'rgba(153, 27, 27, 0.55)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, radius * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.arc(eyeX - radius * 0.02, eyeY - radius * 0.02, radius * 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (enraged) {
        // Flickering flame lashes erupt from each socket during enrage.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 69, 26, 0.48)';
        for (let flame = 0; flame < 3; flame += 1) {
          const flicker = 0.5 + 0.5 * Math.sin(now * 0.018 + flame * 2.1 + side);
          const fx = eyeX + side * radius * (0.08 + flame * 0.07);
          const fy = eyeY - radius * (0.22 + flame * 0.12 + flicker * 0.06);
          ctx.beginPath();
          ctx.moveTo(fx - radius * 0.06, eyeY - radius * 0.08);
          ctx.lineTo(fx, fy);
          ctx.lineTo(fx + radius * 0.06, eyeY - radius * 0.08);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Nasal cavity.
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(0, radius * 0.18);
    ctx.lineTo(-radius * 0.13, radius * 0.45);
    ctx.lineTo(radius * 0.13, radius * 0.45);
    ctx.closePath();
    ctx.fill();

    // Cracks radiating across the old skull.
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.82)';
    ctx.lineWidth = Math.max(1, radius * 0.035);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.45, -radius * 0.75);
    ctx.lineTo(-radius * 0.32, -radius * 0.5);
    ctx.lineTo(-radius * 0.4, -radius * 0.32);
    ctx.moveTo(radius * 0.54, -radius * 0.68);
    ctx.lineTo(radius * 0.42, -radius * 0.44);
    ctx.lineTo(radius * 0.5, -radius * 0.24);
    ctx.moveTo(radius * 0.06, -radius * 0.82);
    ctx.lineTo(radius * 0.16, -radius * 0.6);
    ctx.lineTo(radius * 0.08, -radius * 0.48);
    ctx.moveTo(-radius * 0.76, radius * 0.02);
    ctx.lineTo(-radius * 0.58, radius * 0.1);
    ctx.stroke();

    // Serrated jaw.
    const jaw = new Path2D();
    jaw.moveTo(-radius * 0.58, radius * 0.4);
    jaw.lineTo(-radius * 0.5, radius * 0.82);
    jaw.lineTo(-radius * 0.27, radius * 0.68);
    jaw.lineTo(-radius * 0.17, radius * 0.94);
    jaw.lineTo(0, radius * 0.74);
    jaw.lineTo(radius * 0.17, radius * 0.94);
    jaw.lineTo(radius * 0.27, radius * 0.68);
    jaw.lineTo(radius * 0.5, radius * 0.82);
    jaw.lineTo(radius * 0.58, radius * 0.4);
    jaw.closePath();
    const jawGradient = ctx.createLinearGradient(0, radius * 0.35, 0, radius);
    jawGradient.addColorStop(0, '#e2e8f0');
    jawGradient.addColorStop(0.55, '#cbd5e1');
    jawGradient.addColorStop(1, '#94a3b8');
    ctx.fillStyle = jawGradient;
    ctx.fill(jaw);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1.2, radius * 0.04);
    ctx.stroke(jaw);

    // Teeth gaps.
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = Math.max(1, radius * 0.03);
    for (let tooth = -2; tooth <= 2; tooth += 1) {
      const tx = tooth * radius * 0.19;
      ctx.beginPath();
      ctx.moveTo(tx, radius * 0.44);
      ctx.lineTo(tx, radius * 0.74);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
    ctx.lineWidth = Math.max(1, radius * 0.035);
    ctx.beginPath();
    ctx.moveTo(-radius * 0.56, radius * 0.49);
    ctx.lineTo(radius * 0.56, radius * 0.49);
    ctx.stroke();

    // v2.25.0 — high-detail pixel skull (sockets, nasal cavity, tooth rows).
    drawBossPixelSprite(
      ctx,
      'skeletron',
      'skull',
      0,
      0,
      radius * 2.35,
      radius * 2.35,
      { hitFlash: skeletron.invulnTimer > 0 },
    );

    // Hit flash: a soft white wash over the whole skull.
    if (skeletron.invulnTimer > 0) {
      const flash = 0.24 + 0.22 * Math.sin(now * 0.05);
      ctx.fillStyle = `rgba(248, 250, 252, ${Math.min(0.5, flash)})`;
      ctx.beginPath();
      ctx.ellipse(0, -radius * 0.06, radius * 0.92, radius * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWormBoss(state: GameState): void {
    const worm = state.wormBoss;
    if (!worm || !worm.active) {
      return;
    }
    const camera = state.camera;
    const now = performance.now();
    // Tail-to-head so the head naturally overlaps the body segments.
    for (let index = worm.segments.length - 1; index >= 0; index -= 1) {
      const segment = worm.segments[index];
      if (segment.hp <= 0) {
        continue;
      }
      if (
        segment.x + segment.radius < camera.x - 96 ||
        segment.x - segment.radius > camera.x + camera.width + 96 ||
        segment.y + segment.radius < camera.y - 96 ||
        segment.y - segment.radius > camera.y + camera.height + 96
      ) {
        continue;
      }
      this.drawWormSegment(segment, index, now, index === worm.segments.length - 1);
    }
  }

  private drawWormSegment(
    segment: WormSegment,
    index: number,
    now: number,
    isTail: boolean,
  ): void {
    const ctx = this.ctx;
    const isHead = index === 0;
    const radius = Math.max(7, segment.radius);
    const flash = segment.invulnTimer > 0;
    const flashAlpha = 0.18 + 0.24 * (0.5 + 0.5 * Math.sin(now * 0.055));
    const sprite = this.atlas.getEntitySprite(isHead ? 'worm_head' : 'worm_body');

    ctx.save();
    ctx.translate(segment.x, segment.y);
    ctx.rotate(segment.rotation);

    // Corrupt violet aura bleeding out of the carapace.
    const aura = ctx.createRadialGradient(0, 0, radius * 0.35, 0, 0, radius * 2.15);
    aura.addColorStop(0, 'rgba(192, 132, 252, 0.26)');
    aura.addColorStop(0.55, 'rgba(126, 34, 206, 0.1)');
    aura.addColorStop(1, 'rgba(76, 29, 149, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.15, 0, Math.PI * 2);
    ctx.fill();

    if (sprite) {
      const drawSize = radius * 2.9;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      if (flash) {
        ctx.globalAlpha = flashAlpha;
        ctx.filter = 'brightness(0) invert(1)';
        ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
      }
      drawBossPixelSprite(
        ctx,
        'eater_of_worlds',
        isHead ? 'head' : isTail ? 'tail' : 'body',
        0,
        0,
        radius * 2.9,
        radius * 2.7,
        { hitFlash: flash },
      );
      ctx.restore();
      return;
    }

    // Procedural fallback: deep purple-black armoured sphere.
    const body = ctx.createRadialGradient(
      -radius * 0.36,
      -radius * 0.42,
      1,
      0,
      0,
      radius * 1.08,
    );
    body.addColorStop(0, flash ? '#ffffff' : '#5b2b7d');
    body.addColorStop(0.46, flash ? '#f1f5f9' : '#351a4a');
    body.addColorStop(1, flash ? '#cbd5e1' : '#0c0513');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.9)' : 'rgba(147, 51, 234, 0.6)';
    ctx.lineWidth = Math.max(1, radius * 0.08);
    ctx.stroke();

    // Segmented chitin ridges across the shell.
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.7)' : 'rgba(192, 132, 252, 0.32)';
    ctx.lineWidth = Math.max(1, radius * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, -2.5, 2.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.92, -1.25, 1.25);
    ctx.stroke();

    // Glowing dorsal spike nodes.
    for (let spike = -1; spike <= 1; spike += 1) {
      const spikeAngle = -Math.PI / 2 + spike * 0.58;
      const baseX = Math.cos(spikeAngle) * radius * 0.76;
      const baseY = Math.sin(spikeAngle) * radius * 0.76;
      const tipX = Math.cos(spikeAngle) * radius * 1.5;
      const tipY = Math.sin(spikeAngle) * radius * 1.5;
      const halfWidth = radius * 0.18;
      const perpX = Math.cos(spikeAngle + Math.PI / 2) * halfWidth;
      const perpY = Math.sin(spikeAngle + Math.PI / 2) * halfWidth;
      ctx.save();
      ctx.shadowColor = flash ? '#ffffff' : '#c084fc';
      ctx.shadowBlur = 7;
      ctx.fillStyle = flash ? '#ffffff' : '#a855f7';
      ctx.beginPath();
      ctx.moveTo(baseX + perpX, baseY + perpY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(baseX - perpX, baseY - perpY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#f3e8ff';
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(1, radius * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (isHead) {
      // Dark maw.
      ctx.fillStyle = flash ? '#ffffff' : '#0b0410';
      ctx.beginPath();
      ctx.ellipse(radius * 0.42, 0, radius * 0.44, radius * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // A pair of sharp silver-white mandibles.
      for (const side of [-1, 1]) {
        ctx.fillStyle = flash ? '#ffffff' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(radius * 0.5, side * radius * 0.4);
        ctx.lineTo(radius * 1.55, side * radius * 0.96);
        ctx.lineTo(radius * 1.3, side * radius * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = flash ? '#ffffff' : '#64748b';
        ctx.lineWidth = Math.max(1, radius * 0.06);
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(radius * 0.72, side * radius * 0.45);
        ctx.lineTo(radius * 1.38, side * radius * 0.8);
        ctx.lineTo(radius * 1.18, side * radius * 0.42);
        ctx.closePath();
        ctx.fill();
      }

      // Two luminous emerald evil eyes.
      ctx.save();
      ctx.shadowColor = '#34d399';
      ctx.shadowBlur = 9;
      for (const side of [-1, 1]) {
        ctx.fillStyle = flash ? '#ffffff' : '#4ade80';
        ctx.beginPath();
        ctx.arc(radius * 0.12, side * radius * 0.34, radius * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      for (const side of [-1, 1]) {
        ctx.fillStyle = flash ? '#14532d' : '#052e16';
        ctx.beginPath();
        ctx.ellipse(
          radius * 0.18,
          side * radius * 0.34,
          radius * 0.07,
          radius * 0.13,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillRect(
          Math.round(radius * 0.04),
          Math.round(side * radius * 0.34 - radius * 0.1),
          1,
          1,
        );
      }
    }

    if (flash) {
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawBossPixelSprite(
      ctx,
      'eater_of_worlds',
      isHead ? 'head' : isTail ? 'tail' : 'body',
      0,
      0,
      radius * 2.9,
      radius * 2.7,
      { hitFlash: flash },
    );
    ctx.restore();
  }

  private drawWallBoss(state: GameState): void {
    const wall = state.wallBoss;
    if (!wall || !wall.active) {
      return;
    }
    const ctx = this.ctx;
    const camera = state.camera;
    const now = performance.now();
    const centerX = wall.x;
    const topY = Math.max(0, wall.topY);
    const bottomY = Math.max(topY + 40, wall.bottomY);
    const halfWidth = WALL_HALF_WIDTH;
    if (
      centerX + halfWidth + 90 < camera.x ||
      centerX - halfWidth - 90 > camera.x + camera.width ||
      bottomY < camera.y - 40 ||
      topY > camera.y + camera.height + 40
    ) {
      return;
    }

    const flash = wall.invulnTimer > 0;
    const flashAlpha = 0.18 + 0.26 * (0.5 + 0.5 * Math.sin(now * 0.055));
    const bodyPulse = 0.5 + 0.5 * Math.sin(now * 0.0034);
    const playerCx = state.player.x + state.player.width / 2;
    const playerCy = state.player.y + state.player.height / 2;
    const side: 1 | -1 = playerCx >= centerX ? 1 : -1;
    const minY = topY + 56;
    const maxY = Math.max(minY, bottomY - 56);
    const anchorY = clamp(playerCy, minY, maxY);
    const frontX = centerX + side * (halfWidth - 2);

    // Smouldering crimson aura spilling out of the wall.
    const auraCX = centerX + side * halfWidth * 0.6;
    const auraCY = anchorY;
    const aura = ctx.createRadialGradient(
      auraCX,
      auraCY,
      20,
      auraCX,
      auraCY,
      190 + bodyPulse * 24,
    );
    aura.addColorStop(0, 'rgba(220, 38, 38, 0.22)');
    aura.addColorStop(0.5, 'rgba(127, 29, 29, 0.12)');
    aura.addColorStop(1, 'rgba(76, 5, 25, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(auraCX - 220, auraCY - 240, 440, 480);

    // Hungry tentacles reach out before the body so they sit behind the face.
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const baseY = clamp(anchorY + (i - 1.5) * 27, topY + 36, bottomY - 36);
      const startX = centerX + side * halfWidth * 0.72;
      const length = 66 + i * 9 + Math.sin(now * 0.0031 + i * 1.7) * 10;
      const sway = Math.sin(now * 0.0062 + i * 1.55) * 17;
      const endX = startX + side * length;
      const endY = baseY + sway;
      ctx.strokeStyle = flash
        ? 'rgba(255, 255, 255, 0.85)'
        : i % 2 === 0
          ? '#7f1d1d'
          : '#5b1418';
      ctx.lineWidth = 7.5 - i * 0.7;
      ctx.beginPath();
      ctx.moveTo(startX, baseY);
      ctx.quadraticCurveTo(
        startX + side * length * 0.5,
        baseY + sway * 0.55 + (i % 2 === 0 ? 8 : -8),
        endX,
        endY,
      );
      ctx.stroke();
      ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.7)' : 'rgba(190, 24, 48, 0.55)';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Small chattering mouth at the tentacle tip.
      ctx.save();
      ctx.translate(endX, endY);
      ctx.fillStyle = '#2b0509';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = flash ? '#ffffff' : '#b91c1c';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      for (let tooth = 0; tooth < 4; tooth += 1) {
        const angle = (tooth / 4) * Math.PI * 2 + now * 0.002;
        const tx = Math.cos(angle) * 3.4;
        const ty = Math.sin(angle) * 3.4;
        ctx.beginPath();
        ctx.moveTo(tx - 1.2, ty - 1.2);
        ctx.lineTo(tx + 1.2, ty + 1.2);
        ctx.lineTo(tx + Math.cos(angle) * 2.1, ty + Math.sin(angle) * 2.1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.lineCap = 'butt';
    ctx.restore();

    // Massive dark-red flesh column with rippling, irregular rims.
    ctx.save();
    this.traceWallBody(ctx, centerX, topY, bottomY, now);
    const flesh = ctx.createLinearGradient(
      centerX - halfWidth,
      0,
      centerX + halfWidth,
      0,
    );
    flesh.addColorStop(0, flash ? '#e2e8f0' : '#3d0a12');
    flesh.addColorStop(0.22, flash ? '#ffffff' : '#70101c');
    flesh.addColorStop(0.5, flash ? '#ffffff' : '#9f1424');
    flesh.addColorStop(0.76, flash ? '#f1f5f9' : '#6b0f1a');
    flesh.addColorStop(1, flash ? '#cbd5e1' : '#32060d');
    ctx.fillStyle = flesh;
    ctx.fill();

    // Clip to the body for veins and muscle striations.
    ctx.clip();
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.55)' : 'rgba(76, 16, 58, 0.72)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 7; i += 1) {
      const veinX = centerX - halfWidth + 8 + i * 9;
      const drift = Math.sin(now * 0.0018 + i * 1.4) * 5;
      const startY = topY + 30 + (i % 3) * 24;
      ctx.beginPath();
      ctx.moveTo(veinX, startY);
      ctx.bezierCurveTo(
        veinX + drift,
        startY + 70,
        veinX - drift,
        startY + 150,
        veinX + drift * 0.5,
        bottomY - 24,
      );
      ctx.stroke();
      ctx.strokeStyle = flash
        ? 'rgba(255, 255, 255, 0.4)'
        : 'rgba(127, 29, 58, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.55)' : 'rgba(76, 16, 58, 0.72)';
      ctx.lineWidth = 2.4;
    }
    // Darker sinew banding across the flesh.
    ctx.fillStyle = flash ? 'rgba(255, 255, 255, 0.25)' : 'rgba(45, 6, 14, 0.28)';
    for (let y = topY + 18; y < bottomY; y += 34) {
      ctx.fillRect(centerX - halfWidth, y, halfWidth * 2, 3);
    }
    ctx.restore();

    // Pulsating fleshy lumps along both edges.
    ctx.save();
    for (const edge of [-1, 1] as const) {
      for (let y = topY + 14; y < bottomY; y += 26) {
        const wobble =
          3.5 +
          Math.sin(now * 0.0026 + y * 0.041 + edge) * 3.2 +
          Math.sin(y * 0.13) * 1.4;
        const lumpRadius = 3.6 + wobble * 0.7;
        ctx.fillStyle = flash
          ? 'rgba(255, 255, 255, 0.9)'
          : edge === -1
            ? '#74111d'
            : '#5f0c16';
        ctx.beginPath();
        ctx.arc(
          centerX + edge * (halfWidth + wobble * 0.4),
          y,
          lumpRadius,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    // A darker ridge hints at the wall's thickness toward the player.
    const ridge = ctx.createLinearGradient(
      frontX - 18 * side,
      0,
      frontX + 18 * side,
      0,
    );
    ridge.addColorStop(0, 'rgba(40, 4, 10, 0.05)');
    ridge.addColorStop(0.48, 'rgba(40, 4, 10, 0.5)');
    ridge.addColorStop(1, 'rgba(90, 8, 20, 0.18)');
    ctx.fillStyle = ridge;
    ctx.fillRect(frontX - 18, topY + 8, 36, Math.max(0, bottomY - topY - 16));
    ctx.restore();

    // v2.25.0 — stacked pixel flesh columns cover the full wall silhouette.
    const wallSpan = Math.max(80, bottomY - topY);
    for (let slab = 0; slab < 3; slab += 1) {
      drawBossPixelSprite(
        ctx,
        'wall_of_flesh',
        'body',
        centerX,
        topY + (wallSpan * (slab + 0.5)) / 3,
        halfWidth * 2.7,
        160,
        { hitFlash: flash },
      );
    }

    const eyeRadius = 22;
    const eye1Y = clamp(anchorY - 34, minY, maxY);
    const eye2Y = clamp(anchorY + 34, minY, maxY);
    const eyeX = frontX;
    this.drawWallBossEye(eyeX, eye1Y, eyeRadius, playerCx, playerCy, flash);
    this.drawWallBossEye(eyeX, eye2Y, eyeRadius, playerCx, playerCy, flash);
    drawBossPixelSprite(
      ctx,
      'wall_of_flesh',
      'eye',
      eyeX,
      eye1Y,
      eyeRadius * 2.2,
      eyeRadius * 2.2,
      { hitFlash: flash },
    );
    drawBossPixelSprite(
      ctx,
      'wall_of_flesh',
      'eye',
      eyeX,
      eye2Y,
      eyeRadius * 2.2,
      eyeRadius * 2.2,
      { hitFlash: flash },
    );

    // Central chattering maw, opening and closing with the wall's heartbeat.
    const open = 0.42 + 0.58 * Math.abs(Math.sin(now * 0.0032 + wall.laserTimer * 1.7));
    const mouthX = frontX + side * 10;
    const mouthY = clamp(anchorY, minY, maxY);
    const mouthW = 54;
    const mouthH = 15 + open * 24;
    const maw = ctx.createRadialGradient(
      mouthX,
      mouthY,
      2,
      mouthX,
      mouthY,
      mouthW * 0.6,
    );
    maw.addColorStop(0, '#0a0103');
    maw.addColorStop(0.55, '#3f0a0f');
    maw.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = maw;
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, mouthW / 2, mouthH / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#2b0508';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Two rows of jagged ivory fangs.
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 6; i += 1) {
      const t = (i + 0.5) / 6;
      const toothX = mouthX - mouthW / 2 + t * mouthW;
      const topBase = mouthY - mouthH * 0.42;
      const topHeight = mouthH * (0.24 + (i % 2) * 0.08);
      const halfTooth = mouthW * 0.055;
      ctx.beginPath();
      ctx.moveTo(toothX - halfTooth, topBase);
      ctx.lineTo(toothX + halfTooth, topBase);
      ctx.lineTo(toothX, topBase + topHeight);
      ctx.closePath();
      ctx.fill();
      const bottomBase = mouthY + mouthH * 0.42;
      ctx.beginPath();
      ctx.moveTo(toothX - halfTooth, bottomBase);
      ctx.lineTo(toothX + halfTooth, bottomBase);
      ctx.lineTo(toothX, bottomBase - topHeight);
      ctx.closePath();
      ctx.fill();
    }

    drawBossPixelSprite(
      ctx,
      'wall_of_flesh',
      'mouth',
      mouthX,
      mouthY,
      mouthW * 1.3,
      mouthH * 1.35,
      { hitFlash: flash },
    );

    // White hit flash clipped to the silhouette.
    if (flash) {
      ctx.save();
      this.traceWallBody(ctx, centerX, topY, bottomY, now);
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }
  }

  private traceWallBody(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    topY: number,
    bottomY: number,
    now: number,
  ): void {
    const halfWidth = WALL_HALF_WIDTH;
    const top = topY + 8;
    const bottom = bottomY - 8;
    ctx.beginPath();
    ctx.moveTo(centerX - halfWidth, top);
    for (let y = top; y <= bottom; y += 22) {
      const wobble =
        Math.sin(now * 0.0023 + y * 0.045) * 3.6 +
        Math.sin(y * 0.13 + now * 0.0012) * 1.7;
      ctx.lineTo(centerX - halfWidth - wobble, y);
    }
    ctx.lineTo(centerX - halfWidth + 4, bottom);
    ctx.quadraticCurveTo(centerX, bottom + 10, centerX + halfWidth - 4, bottom);
    for (let y = bottom; y >= top; y -= 22) {
      const wobble =
        Math.sin(now * 0.0023 + y * 0.045 + 1.7) * 3.6 +
        Math.sin(y * 0.13 + now * 0.0012 + 0.9) * 1.7;
      ctx.lineTo(centerX + halfWidth + wobble, y);
    }
    ctx.lineTo(centerX + halfWidth, top);
    ctx.quadraticCurveTo(centerX, top - 10, centerX - halfWidth, top);
    ctx.closePath();
  }

  private drawWallBossEye(
    cx: number,
    cy: number,
    radius: number,
    targetX: number,
    targetY: number,
    flash: boolean,
  ): void {
    const ctx = this.ctx;
    const dx = targetX - cx;
    const dy = targetY - cy;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const shiftX = (dx / distance) * radius * 0.3;
    const shiftY = (dy / distance) * radius * 0.3;

    ctx.save();
    // Glowing socket rim.
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius * 1.85);
    glow.addColorStop(0, 'rgba(248, 113, 113, 0.4)');
    glow.addColorStop(0.55, 'rgba(185, 28, 28, 0.22)');
    glow.addColorStop(1, 'rgba(127, 29, 29, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.85, 0, Math.PI * 2);
    ctx.fill();

    // Bloodshot white sclera.
    const sclera = ctx.createRadialGradient(
      cx - radius * 0.28,
      cy - radius * 0.32,
      radius * 0.12,
      cx,
      cy,
      radius,
    );
    sclera.addColorStop(0, '#fff7f5');
    sclera.addColorStop(0.62, '#f3d6d1');
    sclera.addColorStop(1, flash ? '#ffffff' : '#a94a44');
    ctx.fillStyle = sclera;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffffff' : '#450a0a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.94, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.72)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2 + 0.35;
      const startX = cx + Math.cos(angle) * radius * 0.94;
      const startY = cy + Math.sin(angle) * radius * 0.94;
      const midX = cx + Math.cos(angle + 0.22) * radius * 0.52;
      const midY = cy + Math.sin(angle + 0.22) * radius * 0.52;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY, cx + shiftX * 0.4, cy + shiftY * 0.4);
      ctx.stroke();
    }
    ctx.restore();

    // Bright crimson iris and pupil that track the player.
    const iris = ctx.createRadialGradient(
      cx + shiftX,
      cy + shiftY,
      1,
      cx + shiftX,
      cy + shiftY,
      radius * 0.45,
    );
    iris.addColorStop(0, '#ff8a7a');
    iris.addColorStop(0.42, '#ef4444');
    iris.addColorStop(0.8, '#991b1b');
    iris.addColorStop(1, '#3f0a0a');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(cx + shiftX, cy + shiftY, radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#120304';
    ctx.beginPath();
    ctx.arc(cx + shiftX, cy + shiftY, radius * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(
      Math.round(cx + shiftX - radius * 0.11),
      Math.round(cy + shiftY - radius * 0.15),
      2,
      2,
    );
    ctx.restore();
  }

  private drawBossBar(state: GameState, viewWidth: number): void {
    const eyeActive = state.boss.active;
    const worm = state.wormBoss;
    const wormActive = worm !== undefined && worm.active && worm.segments.length > 0;
    const wall = state.wallBoss;
    const wallActive = wall !== undefined && wall.active;
    const king = state.kingSlime;
    const kingActive = king !== undefined && king.active;
    const skeletron = state.skeletron;
    const skeletronActive = skeletron !== undefined && skeletron.active;
    const twins = state.twinsBoss;
    const twinsActive = twins !== undefined && twins.active;
    const destroyer = state.destroyerBoss;
    const destroyerActive = destroyer !== undefined && destroyer.active;
    const prime = state.skeletronPrime;
    const primeActive = prime !== undefined && prime.active;
    const moonLord = state.moonLord;
    const moonLordActive = moonLord !== undefined && moonLord.active;
    const queenBee = state.queenBee;
    const queenBeeActive = queenBee !== undefined && queenBee.active;
    const plantera = state.plantera;
    const planteraActive = plantera !== undefined && plantera.active;
    const brain = state.brainBoss;
    const brainActive = brain !== undefined && brain.active;
    const extraBossActive = isAnyExtraBossActive(state);
    if (
      !eyeActive &&
      !wormActive &&
      !wallActive &&
      !kingActive &&
      !skeletronActive &&
      !twinsActive &&
      !destroyerActive &&
      !primeActive &&
      !moonLordActive &&
      !queenBeeActive &&
      !planteraActive &&
      !brainActive &&
      !extraBossActive
    ) {
      return;
    }
    const barWidth = Math.max(180, Math.min(420, viewWidth - 260));
    const viewHeight = this.canvas.height / this.pixelRatio();
    const baseY = Math.round(viewHeight - 108);
    let stackIndex = 0;
    if (eyeActive) {
      this.drawEyeBossBar(state.boss, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (wormActive && worm) {
      this.drawWormBossBar(worm.segments, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (wallActive && wall) {
      this.drawWallBossBar(wall, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (kingActive && king) {
      this.drawKingSlimeBossBar(king, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (skeletronActive && skeletron) {
      this.drawSkeletronBossBar(skeletron, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (twinsActive && twins) {
      this.drawTwinsBossBar(twins, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (destroyerActive && destroyer) {
      drawDestroyerBossBar(this.ctx, destroyer, viewWidth, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (primeActive && prime) {
      drawSkeletronPrimeBossBar(this.ctx, prime, viewWidth, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (queenBeeActive && queenBee) {
      drawQueenBeeBossBar(this.ctx, queenBee, viewWidth, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (planteraActive && plantera) {
      drawPlanteraBossBar(this.ctx, plantera, viewWidth, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    if (brainActive && brain) {
      this.drawBrainBossBar(state, barWidth, baseY - stackIndex * 54);
      stackIndex += 1;
    }
    stackIndex = drawExtraBossBars(this.ctx, state, viewWidth, barWidth, baseY, stackIndex);
    if (moonLordActive && moonLord) {
      drawMoonLordBossBar(this.ctx, moonLord, viewWidth, barWidth, baseY - 18 - stackIndex * 54);
      stackIndex += 1;
    }
    this.ctx.textAlign = 'left';
  }

  private drawBrainBossBar(
    state: GameState,
    barWidth: number,
    y: number,
  ): void {
    const brain = state.brainBoss;
    if (!brain?.active) {
      return;
    }
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const x = Math.round((viewWidth - barWidth) / 2);
    const ratio = Math.max(0, Math.min(1, brain.hp / Math.max(1, brain.maxHp)));
    const aliveCreepers = brain.creepers.filter((creeper) => creeper.alive).length;
    ctx.fillStyle = 'rgba(30, 8, 16, 0.88)';
    ctx.fillRect(x - 3, y - 3, barWidth + 6, 22);
    const gradient = ctx.createLinearGradient(x, y, x + barWidth, y);
    gradient.addColorStop(0, '#450a0a');
    gradient.addColorStop(0.55, '#be123c');
    gradient.addColorStop(1, '#fda4af');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, Math.round(barWidth * ratio), 16);
    ctx.strokeStyle = 'rgba(254, 205, 211, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 1.5, y - 1.5, barWidth + 3, 19);
    ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fecaca';
    const phaseLabel = brain.phase === 1 ? `·护卫 ${aliveCreepers}/12` : '·狂暴核心';
    ctx.fillText(
      `${brain.name}${phaseLabel} ${Math.ceil(brain.hp)}/${brain.maxHp}`,
      x + barWidth / 2,
      y - 6,
    );
    ctx.textAlign = 'left';
  }

  private drawTwinsBossBar(
    twins: TwinsBossState,
    barWidth: number,
    y: number,
  ): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const x = Math.round((viewWidth - barWidth) / 2);
    const halfW = Math.floor((barWidth - 8) / 2);
    const ret = twins.retinazer;
    const spaz = twins.spazmatism;

    const drawSub = (
      eye: TwinEyeState,
      bx: number,
      c1: string,
      c2: string,
    ): void => {
      const ratio = eye.alive ? clamp01(eye.hp / Math.max(1, eye.maxHp)) : 0;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(bx - 2, y - 2, halfW + 4, 17);
      const grad = ctx.createLinearGradient(bx, y, bx + halfW, y);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, y, Math.round(halfW * ratio), 13);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 1.5, y - 1.5, halfW + 3, 16);

      ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      const label = eye.alive
        ? `${eye.name}${eye.phase === 2 ? '·狂暴' : ''} ${Math.ceil(eye.hp)}/${eye.maxHp}`
        : `${eye.name} · 已击毁`;
      ctx.fillText(label, bx + halfW / 2, y - 6);
    };

    drawSub(ret, x, '#b91c1c', '#f43f5e');
    drawSub(spaz, x + halfW + 8, '#15803d', '#4ade80');
  }

  private drawSkeletronBossBar(
    skeletron: SkeletronState,
    barWidth: number,
    y: number,
  ): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const barHeight = 13;
    const x = Math.round((viewWidth - barWidth) / 2);
    const ratio = clamp01(skeletron.hp / Math.max(1, skeletron.maxHp));
    const enraged = skeletron.aiState === 'enrage';
    const frameColor = enraged
      ? 'rgba(248, 113, 113, 0.9)'
      : 'rgba(203, 213, 225, 0.82)';

    ctx.save();
    ctx.fillStyle = 'rgba(9, 7, 12, 0.9)';
    roundedRect(ctx, x - 10, y - 25, barWidth + 20, 62, 6);
    ctx.fill();
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = enraged ? '#f87171' : '#cbd5e1';
    for (const cx of [x - 7, x + barWidth + 7]) {
      ctx.fillRect(cx - 1, y - 22, 2, 2);
      ctx.fillRect(cx - 1, y + 18, 2, 2);
    }

    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = enraged ? '#fecaca' : '#e2e8f0';
    ctx.fillText(`骷髅王 · 防御 ${skeletron.defense}`, x, y - 9);

    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.ceil(skeletron.hp)} / ${skeletron.maxHp}`, x + barWidth, y - 9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (ratio > 0) {
      const fillWidth = Math.max(1, (barWidth - 2) * ratio);
      const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
      gradient.addColorStop(0, '#450a0a');
      gradient.addColorStop(0.28, '#991b1b');
      gradient.addColorStop(0.52, '#dc2626');
      gradient.addColorStop(0.76, '#e2e8f0');
      gradient.addColorStop(1, '#f8fafc');
      ctx.fillStyle = gradient;
      roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i += 1) {
      const tickX = x + (barWidth * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tickX, y + 2);
      ctx.lineTo(tickX, y + barHeight - 2);
      ctx.stroke();
    }
    ctx.strokeStyle = frameColor;
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.stroke();

    // Compact left/right hand status strips under the main health bar.
    const hands: Array<[string, SkeletronHandState]> = [
      ['左手', skeletron.hands[0]],
      ['右手', skeletron.hands[1]],
    ];
    const miniBarX = x + 38;
    const miniBarWidth = barWidth - 42;
    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    for (let index = 0; index < hands.length; index += 1) {
      const [label, hand] = hands[index];
      const miniY = y + 18 + index * 9;
      ctx.textAlign = 'left';
      ctx.fillStyle = hand.alive ? '#cbd5e1' : '#64748b';
      ctx.fillText(label, x, miniY + 5);

      ctx.fillStyle = hand.alive ? 'rgba(30, 41, 59, 0.9)' : 'rgba(15, 23, 42, 0.65)';
      roundedRect(ctx, miniBarX, miniY, miniBarWidth, 6, 2);
      ctx.fill();

      if (hand.alive) {
        const handRatio = clamp01(hand.hp / Math.max(1, hand.maxHp));
        if (handRatio > 0) {
          const fill = Math.max(1, (miniBarWidth - 2) * handRatio);
          const handGradient = ctx.createLinearGradient(
            miniBarX,
            0,
            miniBarX + miniBarWidth,
            0,
          );
          handGradient.addColorStop(0, '#7f1d1d');
          handGradient.addColorStop(0.7, '#ef4444');
          handGradient.addColorStop(1, '#fecaca');
          ctx.fillStyle = handGradient;
          roundedRect(ctx, miniBarX + 1, miniY + 1, fill, 4, 1.5);
          ctx.fill();
        }
        ctx.textAlign = 'right';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(
          `${Math.ceil(hand.hp)} / ${hand.maxHp}`,
          x + barWidth - 2,
          miniY + 5,
        );
      } else {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#64748b';
        ctx.fillText('已断', x + barWidth - 2, miniY + 5);
      }
    }
    ctx.restore();
  }

  private drawKingSlimeBossBar(
    king: KingSlimeState,
    barWidth: number,
    y: number,
  ): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const barHeight = 13;
    const x = Math.round((viewWidth - barWidth) / 2);
    const ratio = clamp01(king.hp / Math.max(1, king.maxHp));
    const frameColor = 'rgba(56, 189, 248, 0.86)';

    ctx.save();
    ctx.fillStyle = 'rgba(4, 15, 26, 0.88)';
    roundedRect(ctx, x - 10, y - 25, barWidth + 20, 48, 6);
    ctx.fill();
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    for (const cx of [x - 7, x + barWidth + 7]) {
      ctx.fillRect(cx - 1, y - 22, 2, 2);
      ctx.fillRect(cx - 1, y + 18, 2, 2);
    }

    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('史莱姆王', x, y - 9);

    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.ceil(king.hp)} / ${king.maxHp}`, x + barWidth, y - 9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (ratio > 0) {
      const fillWidth = Math.max(1, (barWidth - 2) * ratio);
      const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
      gradient.addColorStop(0, '#082f49');
      gradient.addColorStop(0.32, '#0369a1');
      gradient.addColorStop(0.64, '#0ea5e9');
      gradient.addColorStop(0.88, '#38bdf8');
      gradient.addColorStop(1, '#bae6fd');
      ctx.fillStyle = gradient;
      roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i += 1) {
      const tickX = x + (barWidth * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tickX, y + 2);
      ctx.lineTo(tickX, y + barHeight - 2);
      ctx.stroke();
    }

    ctx.strokeStyle = frameColor;
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.stroke();
    ctx.restore();
  }

  private drawEyeBossBar(boss: BossState, barWidth: number, y: number): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const phaseTwo = boss.phase === 2;
    const barHeight = 13;
    const x = Math.round((viewWidth - barWidth) / 2);
    const ratio = clamp01(boss.hp / Math.max(1, boss.maxHp));
    const frameColor = phaseTwo ? 'rgba(248, 113, 113, 0.8)' : 'rgba(214, 168, 74, 0.8)';

    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 14, 0.84)';
    roundedRect(ctx, x - 10, y - 25, barWidth + 20, 48, 6);
    ctx.fill();
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Gold corner studs give the bar a classic Terraria boss frame.
    ctx.fillStyle = phaseTwo ? '#f87171' : '#d6a84a';
    for (const cx of [x - 7, x + barWidth + 7]) {
      ctx.fillRect(cx - 1, y - 22, 2, 2);
      ctx.fillRect(cx - 1, y + 18, 2, 2);
    }

    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = phaseTwo ? '#fca5a5' : '#fde68a';
    ctx.fillText(phaseTwo ? '暗夜之眼 · 狂暴' : '暗夜之眼', x, y - 9);

    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.ceil(boss.hp)} / ${boss.maxHp}`, x + barWidth, y - 9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.76)';
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (ratio > 0) {
      const fillWidth = Math.max(1, (barWidth - 2) * ratio);
      const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
      gradient.addColorStop(0, '#7f1d1d');
      gradient.addColorStop(0.32, '#dc2626');
      gradient.addColorStop(0.68, '#f97316');
      gradient.addColorStop(1, '#fbbf24');
      ctx.fillStyle = gradient;
      roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i += 1) {
      const tickX = x + (barWidth * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tickX, y + 2);
      ctx.lineTo(tickX, y + barHeight - 2);
      ctx.stroke();
    }

    ctx.strokeStyle = frameColor;
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.stroke();
    ctx.restore();
  }

  private drawWormBossBar(segments: WormSegment[], barWidth: number, y: number): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const barHeight = 13;
    const x = Math.round((viewWidth - barWidth) / 2);
    const livingSegments = segments.filter((segment) => segment.hp > 0);
    let totalHp = 0;
    let totalMaxHp = 0;
    for (const segment of segments) {
      totalHp += Math.max(0, segment.hp);
      totalMaxHp += Math.max(0, segment.maxHp);
    }
    // Initial worm health is 12 segments x 75 HP; keep the denominator stable
    // even after dead segments have been pruned from the array.
    totalMaxHp = Math.max(900, totalMaxHp);
    const ratio = clamp01(totalHp / Math.max(1, totalMaxHp));
    const frameColor = 'rgba(192, 132, 252, 0.82)';

    ctx.save();
    ctx.fillStyle = 'rgba(8, 4, 14, 0.86)';
    roundedRect(ctx, x - 10, y - 25, barWidth + 20, 48, 6);
    ctx.fill();
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Violet-gold corner studs echo the corruption palette.
    ctx.fillStyle = '#d6a84a';
    for (const cx of [x - 7, x + barWidth + 7]) {
      ctx.fillRect(cx - 1, y - 22, 2, 2);
      ctx.fillRect(cx - 1, y + 18, 2, 2);
    }

    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e9d5ff';
    ctx.fillText(`噬地巨虫 · 剩余 ${livingSegments.length} 节`, x, y - 9);

    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.ceil(totalHp)} / ${totalMaxHp}`, x + barWidth, y - 9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (ratio > 0) {
      const fillWidth = Math.max(1, (barWidth - 2) * ratio);
      const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
      gradient.addColorStop(0, '#3b0764');
      gradient.addColorStop(0.3, '#7e22ce');
      gradient.addColorStop(0.62, '#a855f7');
      gradient.addColorStop(0.86, '#c084fc');
      gradient.addColorStop(1, '#fbbf24');
      ctx.fillStyle = gradient;
      roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i += 1) {
      const tickX = x + (barWidth * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tickX, y + 2);
      ctx.lineTo(tickX, y + barHeight - 2);
      ctx.stroke();
    }

    ctx.strokeStyle = frameColor;
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.stroke();
    ctx.restore();
  }

  private drawWallBossBar(
    wall: WallOfFleshState,
    barWidth: number,
    y: number,
  ): void {
    const ctx = this.ctx;
    const viewWidth = this.canvas.width / this.pixelRatio();
    const barHeight = 13;
    const x = Math.round((viewWidth - barWidth) / 2);
    const ratio = clamp01(wall.hp / Math.max(1, wall.maxHp));
    const frameColor = 'rgba(248, 113, 113, 0.86)';

    ctx.save();
    ctx.fillStyle = 'rgba(14, 3, 6, 0.9)';
    roundedRect(ctx, x - 10, y - 25, barWidth + 20, 48, 6);
    ctx.fill();
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f87171';
    for (const cx of [x - 7, x + barWidth + 7]) {
      ctx.fillRect(cx - 1, y - 22, 2, 2);
      ctx.fillRect(cx - 1, y + 18, 2, 2);
    }

    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fecaca';
    ctx.fillText('血肉之墙', x, y - 9);

    ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.ceil(wall.hp)} / ${wall.maxHp}`, x + barWidth, y - 9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (ratio > 0) {
      const fillWidth = Math.max(1, (barWidth - 2) * ratio);
      const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
      gradient.addColorStop(0, '#450a0a');
      gradient.addColorStop(0.25, '#991b1b');
      gradient.addColorStop(0.55, '#dc2626');
      gradient.addColorStop(0.8, '#f97316');
      gradient.addColorStop(1, '#fde047');
      ctx.fillStyle = gradient;
      roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i += 1) {
      const tickX = x + (barWidth * i) / 10;
      ctx.beginPath();
      ctx.moveTo(tickX, y + 2);
      ctx.lineTo(tickX, y + barHeight - 2);
      ctx.stroke();
    }

    ctx.strokeStyle = frameColor;
    roundedRect(ctx, x, y, barWidth, barHeight, 3);
    ctx.stroke();
    ctx.restore();
  }

  private drawMinimap(state: GameState, viewWidth: number, now: number): void {
    if (viewWidth < 520) {
      return;
    }
    const mapW = 160;
    const mapH = 54;
    const frameW = 168;
    const frameH = 72;
    const frameX = Math.round(viewWidth - 180);
    const frameY = 52;
    if (frameX < 8) {
      return;
    }
    if (now - this.minimapUpdatedAt >= 250) {
      this.updateMinimap(state);
      this.minimapUpdatedAt = now;
    }

    const ctx = this.ctx;
    ctx.save();
    this.drawTerrariaPanel(ctx, frameX, frameY, frameW, frameH, false);

    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d8b4fe';
    ctx.fillText(
      `小地图 ${state.world.width}×${state.world.height}`,
      frameX + 6,
      frameY + 12,
    );
    // Lightweight full-map affordance: players immediately learn that M opens
    // the dedicated world map without adding a bulky button to the HUD.
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 8px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('M大地图', frameX + frameW - 5, frameY + 12);
    ctx.textAlign = 'left';

    const mapX = frameX + 4;
    const mapY = frameY + 16;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.minimapCanvas, mapX, mapY, mapW, mapH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.strokeRect(mapX - 0.5, mapY - 0.5, mapW + 1, mapH + 1);

    // Compact exploration badge, only when fog of war is actually enabled.
    if (state.world.exploredFog !== undefined) {
      const label = `探索 ${this.minimapExplorationPercent.toFixed(1)}%`;
      ctx.font = 'bold 8px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      const labelWidth = Math.ceil(ctx.measureText(label).width) + 8;
      const badgeX = mapX + mapW - labelWidth - 2;
      const badgeY = mapY + mapH - 13;
      ctx.fillStyle = 'rgba(5, 8, 18, 0.72)';
      ctx.fillRect(badgeX, badgeY, labelWidth, 11);
      ctx.fillStyle = 'rgba(232, 121, 249, 0.55)';
      ctx.fillRect(badgeX, badgeY, 1, 11);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(label, mapX + mapW - 4, badgeY + 9);
      ctx.textAlign = 'left';
    }

    const startTx = this.minimapCenterTx - 110;
    const startTy = this.minimapCenterTy - 45;
    const gridW = 221;
    const gridH = 91;
    const playerTx = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const playerTy = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const playerPx = mapX + ((playerTx - startTx) * mapW) / gridW;
    const playerPy = mapY + ((playerTy - startTy) * mapH) / gridH;
    if (
      playerPx >= mapX &&
      playerPx < mapX + mapW &&
      playerPy >= mapY &&
      playerPy < mapY + mapH
    ) {
      const blink = Math.floor(now / 320) % 2 === 0;
      ctx.fillStyle = blink ? '#ffffff' : '#e2e8f0';
      ctx.fillRect(Math.round(playerPx) - 1, Math.round(playerPy) - 1, 3, 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(Math.round(playerPx) - 2, Math.round(playerPy) - 2, 5, 5);
    }

    // Biome pylon crystals: tiny 3x3 biome-colored dots with a bright facet.
    for (const pylon of state.pylons ?? []) {
      const pylonPx = mapX + ((pylon.tx - startTx) * mapW) / gridW;
      const pylonPy = mapY + ((pylon.ty - startTy) * mapH) / gridH;
      if (
        pylonPx < mapX ||
        pylonPx >= mapX + mapW ||
        pylonPy < mapY ||
        pylonPy >= mapY + mapH
      ) {
        continue;
      }
      const pylonX = Math.round(pylonPx);
      const pylonY = Math.round(pylonPy);
      const meta = PYLON_META[pylon.biome];
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.fillRect(pylonX - 2, pylonY - 2, 5, 5);
      ctx.fillStyle = meta.color;
      ctx.fillRect(pylonX - 1, pylonY - 1, 3, 3);
      ctx.fillStyle = meta.accent;
      ctx.fillRect(pylonX - 1, pylonY - 1, 1, 1);
    }

    // Unopened sky-island shrines: crisp 3x3 golden star dots.
    for (const island of state.world.skyIslands ?? []) {
      if (island.shrineOpened) {
        continue;
      }
      const shrinePx =
        mapX + ((island.shrineTx - startTx) * mapW) / gridW;
      const shrinePy =
        mapY + ((island.shrineTy - startTy) * mapH) / gridH;
      if (
        shrinePx < mapX ||
        shrinePx >= mapX + mapW ||
        shrinePy < mapY ||
        shrinePy >= mapY + mapH
      ) {
        continue;
      }
      const shrineX = Math.round(shrinePx);
      const shrineY = Math.round(shrinePy);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.3)';
      ctx.fillRect(shrineX - 2, shrineY - 2, 5, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(shrineX - 1, shrineY - 1, 3, 3);
      ctx.fillStyle = '#fff7cc';
      ctx.fillRect(shrineX, shrineY, 1, 1);
    }

    const lunarEvent = state.lunarEvent;
    if (lunarEvent?.active) {
      for (const pillar of lunarEvent.pillars) {
        if (!pillar.alive) {
          continue;
        }
        const pillarTx = Math.floor(pillar.x / TILE_SIZE);
        const pillarTy = Math.floor(pillar.y / TILE_SIZE);
        const pillarPx = mapX + ((pillarTx - startTx) * mapW) / gridW;
        const pillarPy = mapY + ((pillarTy - startTy) * mapH) / gridH;
        if (
          pillarPx < mapX ||
          pillarPx >= mapX + mapW ||
          pillarPy < mapY ||
          pillarPy >= mapY + mapH
        ) {
          continue;
        }
        const meta = PILLAR_META[pillar.kind];
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.004 + pillarTx);
        ctx.save();
        ctx.translate(pillarPx, pillarPy);
        ctx.rotate(Math.PI / 4);
        ctx.shadowColor = meta.color;
        ctx.shadowBlur = 7 + pulse * 4;
        ctx.fillStyle = meta.color;
        const size = 3.4 + pulse * 1.1;
        ctx.fillRect(-size, -size, size * 2, size * 2);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = meta.accent;
        ctx.lineWidth = 1;
        ctx.strokeRect(-size, -size, size * 2, size * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    }

    if (state.boss.active) {
      const bossTx = Math.floor(state.boss.x / TILE_SIZE);
      const bossTy = Math.floor(state.boss.y / TILE_SIZE);
      const bossPx = mapX + ((bossTx - startTx) * mapW) / gridW;
      const bossPy = mapY + ((bossTy - startTy) * mapH) / gridH;
      if (
        bossPx >= mapX &&
        bossPx < mapX + mapW &&
        bossPy >= mapY &&
        bossPy < mapY + mapH
      ) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.fillRect(Math.round(bossPx) - 3, Math.round(bossPy) - 3, 7, 7);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(Math.round(bossPx) - 1, Math.round(bossPy) - 1, 3, 3);
      }
    }

    const wormBoss = state.wormBoss;
    const wormHead =
      wormBoss && wormBoss.active ? wormBoss.segments[0] : undefined;
    if (wormHead && wormHead.hp > 0) {
      const headTx = Math.floor(wormHead.x / TILE_SIZE);
      const headTy = Math.floor(wormHead.y / TILE_SIZE);
      const headPx = mapX + ((headTx - startTx) * mapW) / gridW;
      const headPy = mapY + ((headTy - startTy) * mapH) / gridH;
      if (
        headPx >= mapX &&
        headPx < mapX + mapW &&
        headPy >= mapY &&
        headPy < mapY + mapH
      ) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.4)';
        ctx.fillRect(Math.round(headPx) - 4, Math.round(headPy) - 4, 9, 9);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(Math.round(headPx) - 2, Math.round(headPy) - 2, 5, 5);
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(Math.round(headPx) - 1, Math.round(headPy) - 1, 3, 3);
      }
    }

    const wallBoss = state.wallBoss;
    if (wallBoss && wallBoss.active) {
      const wallTx = Math.floor(wallBoss.x / TILE_SIZE);
      const topTy = Math.floor(wallBoss.topY / TILE_SIZE);
      const bottomTy = Math.floor(wallBoss.bottomY / TILE_SIZE);
      const wallPx = mapX + ((wallTx - startTx) * mapW) / gridW;
      if (wallPx >= mapX && wallPx < mapX + mapW) {
        const rawTop = mapY + ((topTy - startTy) * mapH) / gridH;
        const rawBottom = mapY + ((bottomTy - startTy) * mapH) / gridH;
        const lineTop = Math.max(mapY, Math.min(mapY + mapH, Math.min(rawTop, rawBottom)));
        const lineBottom = Math.max(mapY, Math.min(mapY + mapH, Math.max(rawTop, rawBottom)));
        const lineX = Math.round(wallPx);
        const blink = Math.floor(now / 260) % 2 === 0;
        ctx.fillStyle = 'rgba(248, 113, 113, 0.32)';
        ctx.fillRect(lineX - 3, lineTop, 7, Math.max(1, lineBottom - lineTop));
        ctx.fillStyle = blink ? '#ff3b3b' : '#fca5a5';
        ctx.fillRect(lineX - 1, lineTop, 3, Math.max(1, lineBottom - lineTop));
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(lineX, lineTop, 1, Math.max(1, lineBottom - lineTop));
      }
    }
    ctx.restore();
  }

  private updateMinimap(state: GameState): void {
    const world = state.world;
    const mapW = this.minimapCanvas.width;
    const mapH = this.minimapCanvas.height;
    const centerTx = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const centerTy = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    this.minimapCenterTx = centerTx;
    this.minimapCenterTy = centerTy;
    const startTx = centerTx - 110;
    const startTy = centerTy - 45;
    const gridW = 221;
    const gridH = 91;
    // Fog of war is opt-in: legacy worlds / tests that never reveal fog keep
    // the original fully-visible minimap instead of turning pitch black.
    const fogEnabled = world.exploredFog !== undefined;
    const openedChests = new Set<number>();
    const closedChests = new Set<number>();
    const allChests = [
      ...(world.chests ?? []),
      ...(world.ecologyChests ?? []),
    ];
    for (const chest of allChests) {
      const key = chest.ty * world.width + chest.tx;
      if (chest.opened) {
        openedChests.add(key);
      } else {
        closedChests.add(key);
      }
    }

    // Reuse one ImageData buffer and write packed RGBA values directly. This
    // replaces up to ~20,000 per-pixel fillRect state changes with a single
    // GPU-friendly putImageData upload.
    if (
      !this.minimapImageData ||
      this.minimapImageData.width !== mapW ||
      this.minimapImageData.height !== mapH
    ) {
      this.minimapImageData = this.minimapCtx.createImageData(mapW, mapH);
    }
    const imageData = this.minimapImageData;
    const data = imageData.data;
    for (let offset = 0; offset < data.length; offset += 4) {
      data[offset] = 8;
      data[offset + 1] = 12;
      data[offset + 2] = 21;
      data[offset + 3] = 235;
    }

    const highlights: Array<[number, number, string, number]> = [];
    for (let ty = startTy; ty < startTy + gridH; ty += 1) {
      if (ty < 0 || ty >= world.height) {
        continue;
      }
      const py = Math.floor(((ty - startTy) * mapH) / gridH);
      if (py < 0 || py >= mapH) {
        continue;
      }
      for (let tx = startTx; tx < startTx + gridW; tx += 1) {
        if (tx < 0 || tx >= world.width) {
          continue;
        }
        const px = Math.floor(((tx - startTx) * mapW) / gridW);
        if (px < 0 || px >= mapW) {
          continue;
        }
        const index = ty * world.width + tx;
        const offset = (py * mapW + px) * 4;
        if (fogEnabled && !isTileExplored(world, tx, ty)) {
          // Deep unexplored void. Painted for every tile, including air, so
          // the minimap never leaks terrain through the fog of war.
          data[offset] = 7;
          data[offset + 1] = 11;
          data[offset + 2] = 20;
          data[offset + 3] = 240;
          continue;
        }
        const tile = world.tiles[index] as TileType;
        if (tile === TileType.Air) {
          continue;
        }
        const closed = closedChests.has(index);
        const opened = openedChests.has(index);
        const color = getMinimapTileRgba(tile, closed, opened);
        if (color) {
          data[offset] = color[0];
          data[offset + 1] = color[1];
          data[offset + 2] = color[2];
          data[offset + 3] = color[3];
        }
        if (tile === TileType.LifeCrystal) {
          highlights.push([px, py, '#f9a8d4', 2]);
        } else if (tile === TileType.DemoniteOre) {
          highlights.push([px, py, '#e9d5ff', 2]);
        } else if (tile === TileType.ChestTile && closed) {
          highlights.push([px, py, '#fbbf24', 2]);
        }
      }
    }
    for (const [px, py, color, size] of highlights) {
      const [r, g, b] = hexToRgb(color);
      for (let dy = 0; dy < size; dy += 1) {
        const writeY = py + dy;
        if (writeY >= mapH) {
          continue;
        }
        for (let dx = 0; dx < size; dx += 1) {
          const writeX = px + dx;
          if (writeX >= mapW) {
            continue;
          }
          const offset = (writeY * mapW + writeX) * 4;
          data[offset] = r;
          data[offset + 1] = g;
          data[offset + 2] = b;
          data[offset + 3] = 255;
        }
      }
    }
    // Cache the exploration percentage with the 250ms minimap refresh so the
    // title badge never scans the fog bitmap on every animation frame.
    this.minimapExplorationPercent = fogEnabled
      ? getExplorationPercent(world)
      : 0;
    this.minimapCtx.putImageData(imageData, 0, 0);
  }

  private drawParticles(state: GameState): void {
    drawEnhancedParticles(this.ctx, state.particles);
  }

  private drawFloatingTexts(state: GameState): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    // Crisp monospace pixel text: no antialiased sans-serif haze.
    for (const text of state.floatingTexts) {
      const ratio = clamp01(text.life / Math.max(0.001, text.maxLife));
      const alpha = ratio < 0.35 ? ratio / 0.35 : 1;
      if (alpha <= 0) {
        continue;
      }
      const isCrit = text.isCrit === true;
      const fontSize = isCrit
        ? Math.max(15, Math.round(11 * (text.scale ?? 1.3)))
        : Math.max(9, Math.round(11 * (text.scale ?? 1)));
      ctx.font = `bold ${fontSize}px "Consolas", "Cascadia Mono", "Microsoft YaHei", monospace`;
      ctx.globalAlpha = alpha;
      // 2px near-black pixel outline plus hard integer snapping.
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#090d1a';
      const screenX = Math.round(text.x);
      const screenY = Math.round(text.y);
      ctx.strokeText(text.text, screenX, screenY);
      ctx.fillStyle = text.color;
      ctx.fillText(text.text, screenX, screenY);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  /**
   * Crisp Terraria-style royal-indigo beveled pixel panel. Every edge is an
   * integer-aligned fillRect so the frame stays razor sharp at any UI scale;
   * no blur, no soft SaaS pill curves.
   */
  private drawTerrariaPanel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    selected = false,
  ): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);
    if (rw < 4 || rh < 4) {
      return;
    }

    // Hard pixel drop shadow and 2px near-black outer border.
    ctx.fillStyle = 'rgba(5, 8, 18, 0.65)';
    ctx.fillRect(rx + 2, ry + 2, rw, rh);
    ctx.fillStyle = '#0a0f22';
    ctx.fillRect(rx, ry, rw, rh);

    // Royal-indigo body (warm gilded body for the selected hotbar slot).
    ctx.fillStyle = selected
      ? 'rgba(72, 54, 18, 0.92)'
      : 'rgba(21, 31, 64, 0.90)';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);

    // 1px top/left highlight and bottom/right inner shadow bevels.
    ctx.fillStyle = selected
      ? 'rgba(254, 240, 138, 0.52)'
      : 'rgba(147, 197, 253, 0.30)';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, 1);
    ctx.fillRect(rx + 2, ry + 2, 1, rh - 4);
    ctx.fillStyle = 'rgba(8, 12, 28, 0.82)';
    ctx.fillRect(rx + 2, ry + rh - 3, rw - 4, 1);
    ctx.fillRect(rx + rw - 3, ry + 2, 1, rh - 4);

    if (selected) {
      // Crisp gilded outer rim, drawn as integer strips to avoid AA haze.
      ctx.fillStyle = '#f4c553';
      ctx.fillRect(rx + 1, ry + 1, rw - 2, 1);
      ctx.fillRect(rx + 1, ry + rh - 2, rw - 2, 1);
      ctx.fillRect(rx + 1, ry + 1, 1, rh - 2);
      ctx.fillRect(rx + rw - 2, ry + 1, 1, rh - 2);
    }

    if (rw >= 120) {
      // Four subtle 2x2 gilded corner pins on larger frames.
      ctx.fillStyle = selected
        ? '#fef08a'
        : 'rgba(212, 168, 79, 0.45)';
      ctx.fillRect(rx + 3, ry + 3, 2, 2);
      ctx.fillRect(rx + rw - 5, ry + 3, 2, 2);
      ctx.fillRect(rx + 3, ry + rh - 5, 2, 2);
      ctx.fillRect(rx + rw - 5, ry + rh - 5, 2, 2);
    }
  }

  /** Tiny 7x6 crimson pixel heart with a single pale highlight pixel. */
  private drawPixelHeartIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
  ): void {
    const px = Math.round(x);
    const py = Math.round(y);
    for (let row = 0; row < PIXEL_HEART_ROWS.length; row += 1) {
      const pattern = PIXEL_HEART_ROWS[row];
      for (let col = 0; col < pattern.length; col += 1) {
        const pixel = pattern[col];
        if (pixel === '0') {
          continue;
        }
        if (pixel === '1') {
          ctx.fillStyle = '#7f1d1d';
        } else if (row === 1 && col === 1) {
          ctx.fillStyle = '#fca5a5';
        } else {
          ctx.fillStyle = '#ef4444';
        }
        ctx.fillRect(px + col, py + row, 1, 1);
      }
    }
  }

  /** Tiny 7x7 sapphire pixel mana star with a bright icy core. */
  private drawPixelStarIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
  ): void {
    const px = Math.round(x);
    const py = Math.round(y);
    for (let row = 0; row < PIXEL_STAR_ROWS.length; row += 1) {
      const pattern = PIXEL_STAR_ROWS[row];
      for (let col = 0; col < pattern.length; col += 1) {
        const pixel = pattern[col];
        if (pixel === '0') {
          continue;
        }
        ctx.fillStyle = pixel === '2' ? '#e0f2fe' : '#38bdf8';
        ctx.fillRect(px + col, py + row, 1, 1);
      }
    }
  }

  /**
   * v2.34.3: ultra-compact translucent status strip for phone-sized viewports.
   * Keeps only day/time/biome, 6px HP/MP bars with their values and a single
   * coin/defense line, cutting the old 296x72 card down to ~176x46.
   */
  private drawMobileStatusPanel(
    ctx: CanvasRenderingContext2D,
    state: GameState,
  ): void {
    const panelX = 10;
    const panelY = 8;
    const panelW = 176;
    const panelH = 46;

    roundedRect(ctx, panelX, panelY, panelW, panelH, 7);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const totalMinutes = Math.floor(state.time.dayTime * 24 * 60) % (24 * 60);
    const hours = Math.floor(totalMinutes / 60)
      .toString()
      .padStart(2, '0');
    const minutes = (totalMinutes % 60).toString().padStart(2, '0');
    const player = state.player;
    const playerTile = Math.floor(
      (player.x + player.width / 2) / TILE_SIZE,
    );
    const playerTileY = Math.floor(
      (player.y + player.height / 2) / TILE_SIZE,
    );
    const biomeLabel = getBiomeLabel(
      getBiomeAtTile(state.world, playerTile, playerTileY),
    );

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 9.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(
      `第${state.time.dayCount}天 ${hours}:${minutes} ${biomeLabel}`,
      panelX + 7,
      panelY + 12,
    );

    const barX = panelX + 7;
    const barW = 76;
    const barH = 6;
    const valueX = barX + barW + 5;

    const hpRatio = clamp01(player.hp / Math.max(1, player.maxHp));
    const hpBarY = panelY + 17;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(barX, hpBarY, barW, barH);
    if (hpRatio > 0) {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(
        barX + 1,
        hpBarY + 1,
        Math.max(1, Math.floor((barW - 2) * hpRatio)),
        barH - 2,
      );
    }
    ctx.font = 'bold 8.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fecaca';
    ctx.fillText(
      `HP ${Math.ceil(player.hp)}/${player.maxHp}`,
      valueX,
      hpBarY + 6,
    );

    const mana = player.mana ?? 100;
    const maxMana = player.maxMana ?? 100;
    const manaRatio = clamp01(mana / Math.max(1, maxMana));
    const manaBarY = panelY + 26;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(barX, manaBarY, barW, barH);
    if (manaRatio > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(
        barX + 1,
        manaBarY + 1,
        Math.max(1, Math.floor((barW - 2) * manaRatio)),
        barH - 2,
      );
    }
    ctx.fillStyle = '#bae6fd';
    ctx.fillText(
      `MP ${Math.ceil(mana)}/${maxMana}`,
      valueX,
      manaBarY + 6,
    );

    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(
      `🪙金币 ${player.coins ?? 0} · 🛡防御 ${getPlayerDefense(player)}`,
      panelX + 7,
      panelY + 43,
    );

    const spelunkerTimer = player.spelunkerTimer ?? 0;
    if (spelunkerTimer > 0) {
      const pillLabel = `探险感知 ${Math.ceil(spelunkerTimer)}s`;
      ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
      const pillWidth = Math.ceil(ctx.measureText(pillLabel).width) + 14;
      const pillHeight = 15;
      const pillY = panelY + panelH + 4;
      ctx.fillStyle = 'rgba(24, 18, 5, 0.7)';
      roundedRect(ctx, panelX, pillY, pillWidth, pillHeight, 7);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillText(pillLabel, panelX + 7, pillY + 11);
    }
    ctx.textAlign = 'left';
  }

  private drawHud(state: GameState, width: number, height: number): void {
    const ctx = this.ctx;
    const compact = width < 720;
    const slotSize = width < 360 ? 30 : compact ? 34 : 38;
    const gap = compact ? 3 : 4;
    const hotbarWidth = HOTBAR_SIZE * slotSize + (HOTBAR_SIZE - 1) * gap;
    const hotbarX = Math.round((width - hotbarWidth) / 2);
    const hotbarY = height - slotSize - (compact ? 8 : 16);

    // v2.34.3: phone-sized viewports get an ultra-compact translucent strip so
    // the world stays visible; desktop keeps the full stat card untouched.
    if (width <= 520 || height <= 500) {
      this.drawMobileStatusPanel(ctx, state);
    } else {
    // Top-left status panel. Kept compact so there is no dead space below the
    // text; HP and MP share two slim rows and armor/defense sit on the last line.
    const panelX = 12;
    const panelY = 12;
    const panelW = compact ? 252 : 296;
    const panelH = 70;
    this.drawTerrariaPanel(ctx, panelX, panelY, panelW, panelH, false);

    const totalMinutes = Math.floor(state.time.dayTime * 24 * 60) % (24 * 60);
    const hours = Math.floor(totalMinutes / 60)
      .toString()
      .padStart(2, '0');
    const minutes = (totalMinutes % 60).toString().padStart(2, '0');
    const isDay = state.time.dayTime < 0.6;
    ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`第 ${state.time.dayCount} 天`, panelX + 10, panelY + 17);
    ctx.fillStyle = isDay ? '#fbbf24' : '#c7d2fe';
    ctx.fillText(isDay ? '☀' : '☾', panelX + 90, panelY + 17);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`${hours}:${minutes}`, panelX + 108, panelY + 17);

    const playerTile = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const playerTileY = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const depthLabel = getDepthLayerLabel(
      state.world,
      playerTile,
      playerTileY,
    );
    const inUnderworld =
      playerTileY >=
      (state.world.underworldStartY ?? UNDERWORLD_START_Y) - 4;
    const surfaceY =
      state.world.surfaceHeights[playerTile] ?? state.world.height;
    const underground = playerTileY > surfaceY + 8;
    const biome = getBiomeAtTile(state.world, playerTile, playerTileY);
    const effectiveWeather = getEffectiveWeather(
      state.weather,
      biome,
      underground,
    );
    const deepBiome = isUndergroundBiome(biome);
    const biomeAccent = deepBiome
      ? biome === 'underground_desert'
        ? '#fbbf24'
        : biome === 'underground_snow'
          ? '#7dd3fc'
          : biome === 'underground_jungle'
            ? '#4ade80'
            : '#c084fc'
      : biome === 'snow'
        ? '#bae6fd'
        : biome === 'desert'
          ? '#fde68a'
          : biome === 'jungle'
            ? '#86efac'
            : biome === 'corruption'
              ? '#d8b4fe'
              : biome === 'underworld'
                ? '#fca5a5'
                : biome === 'dungeon'
                  ? '#cbd5e1'
                  : '#86efac';
    const biomeLabel = getBiomeLabel(biome);
    const weatherSuffix =
      effectiveWeather !== 'clear'
        ? ` · ${getWeatherLabel(effectiveWeather)}`
        : '';
    const biomeText = `${biomeLabel}${weatherSuffix}`;
    const depthSuffix =
      depthLabel === '地下矿洞' || depthLabel === '深层洞穴'
        ? ` · ${depthLabel}`
        : '';
    const hudBiomeText =
      depthLabel === '发光蘑菇群落'
        ? depthLabel
        : deepBiome
          ? `${biomeLabel}${weatherSuffix}${
              depthLabel === '深层洞穴' ? ' · 深层' : ''
            }`
          : `${biomeText}${depthSuffix}`;
    const hudBiomeAccent =
      depthLabel === '发光蘑菇群落' ? '#60a5fa' : biomeAccent;
    ctx.textAlign = 'right';
    ctx.fillStyle = hudBiomeAccent;
    if (inUnderworld && depthLabel !== '发光蘑菇群落') {
      ctx.save();
      ctx.font = 'bold 14px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 9;
      ctx.fillText(hudBiomeText, panelX + panelW - 10, panelY + 18);
      ctx.restore();
    } else if (
      biome === 'underground_corruption' &&
      depthLabel !== '发光蘑菇群落'
    ) {
      ctx.save();
      ctx.shadowColor = '#84cc16';
      ctx.shadowBlur = 6;
      ctx.fillText(hudBiomeText, panelX + panelW - 10, panelY + 17);
      ctx.restore();
    } else {
      ctx.fillText(hudBiomeText, panelX + panelW - 10, panelY + 17);
    }
    ctx.textAlign = 'left';

    const player = state.player;
    const spelunkerTimer = player.spelunkerTimer ?? 0;
    if (spelunkerTimer > 0) {
      const pillLabel = `探险感知 ${Math.ceil(spelunkerTimer)}s`;
      ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
      const pillWidth = Math.ceil(ctx.measureText(pillLabel).width) + 18;
      const pillHeight = 18;
      const pillX = panelX;
      const pillY = panelY + panelH + 6;
      ctx.fillStyle = 'rgba(24, 18, 5, 0.82)';
      roundedRect(ctx, pillX, pillY, pillWidth, pillHeight, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.textAlign = 'left';
      ctx.fillText(pillLabel, pillX + 9, pillY + 13);
    }
    const defense = getPlayerDefense(player);
    const armorName = player.equippedArmor ? ITEMS[player.equippedArmor].name : '无';
    const hpRatio = clamp01(player.hp / Math.max(1, player.maxHp));
    const statusBarX = panelX + 20;
    const statusBarW = panelW - 30;
    const hpBarY = panelY + 23;
    const hpBarH = 13;
    this.drawPixelHeartIcon(ctx, panelX + 11, panelY + 27);
    ctx.fillStyle = '#0a0f22';
    ctx.fillRect(statusBarX, hpBarY, statusBarW, hpBarH);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(statusBarX + 1, hpBarY + 1, statusBarW - 2, hpBarH - 2);
    const hpGradient = ctx.createLinearGradient(
      statusBarX,
      0,
      statusBarX + statusBarW,
      0,
    );
    hpGradient.addColorStop(0, '#dc2626');
    hpGradient.addColorStop(0.65, '#ef4444');
    hpGradient.addColorStop(1, '#fb7185');
    ctx.fillStyle = hpGradient;
    if (hpRatio > 0) {
      const hpFillW = Math.max(1, Math.floor((statusBarW - 2) * hpRatio));
      ctx.fillRect(statusBarX + 1, hpBarY + 1, hpFillW, hpBarH - 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(statusBarX + 1, hpBarY + 2, Math.max(0, hpFillW - 1), 1);
    }
    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.textAlign = 'left';
    ctx.fillText('生命值', statusBarX + 7, panelY + 33);
    ctx.textAlign = 'right';
    ctx.fillText(
      `${Math.ceil(player.hp)} / ${player.maxHp}`,
      panelX + panelW - 17,
      panelY + 33,
    );

    const mana = player.mana ?? 100;
    const maxMana = player.maxMana ?? 100;
    const manaRatio = clamp01(mana / Math.max(1, maxMana));
    const manaBarY = panelY + 38;
    const manaBarH = 11;
    this.drawPixelStarIcon(ctx, panelX + 11, panelY + 40);
    ctx.fillStyle = '#0a0f22';
    ctx.fillRect(statusBarX, manaBarY, statusBarW, manaBarH);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(statusBarX + 1, manaBarY + 1, statusBarW - 2, manaBarH - 2);
    const manaGradient = ctx.createLinearGradient(
      statusBarX,
      0,
      statusBarX + statusBarW,
      0,
    );
    manaGradient.addColorStop(0, '#1e3a8a');
    manaGradient.addColorStop(0.55, '#2563eb');
    manaGradient.addColorStop(1, '#38bdf8');
    ctx.fillStyle = manaGradient;
    if (manaRatio > 0) {
      const manaFillW = Math.max(1, Math.floor((statusBarW - 2) * manaRatio));
      ctx.fillRect(statusBarX + 1, manaBarY + 1, manaFillW, manaBarH - 2);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.fillRect(statusBarX + 1, manaBarY + 2, Math.max(0, manaFillW - 1), 1);
    }
    ctx.font = 'bold 8px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(240, 249, 255, 0.96)';
    ctx.textAlign = 'left';
    ctx.fillText(
      `魔力 ${Math.ceil(mana)} / ${maxMana}`,
      statusBarX + 7,
      panelY + 46,
    );

    const armorText = `护甲 ${armorName}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.82)';
    ctx.font = '9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(armorText, panelX + 10, panelY + 63);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(`金币 ${player.coins ?? 0}`, panelX + panelW - 62, panelY + 63);
    ctx.fillStyle = defense > 0 ? '#93c5fd' : 'rgba(148, 163, 184, 0.65)';
    ctx.font = 'bold 9px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(`防御 ${defense}`, panelX + panelW - 10, panelY + 63);
    ctx.textAlign = 'left';
    }

    // Hotbar tray & slots share the crisp royal-indigo pixel-bevel language.
    this.drawTerrariaPanel(
      ctx,
      hotbarX - 6,
      hotbarY - 6,
      hotbarWidth + 12,
      slotSize + 12,
      false,
    );

    for (let index = 0; index < HOTBAR_SIZE; index += 1) {
      const x = hotbarX + index * (slotSize + gap);
      const selected = state.player.selectedSlot === index;
      this.drawTerrariaPanel(ctx, x, hotbarY, slotSize, slotSize, selected);

      const slot = state.player.inventory[index];
      if (!slot) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.font = '9px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(String(index + 1), x + 4, hotbarY + 11);
        continue;
      }
      const icon = this.atlas.getItemIcon(slot.itemId);
      const iconSize = slotSize - (compact ? 8 : 10);
      const iconX = x + (slotSize - iconSize) / 2;
      const iconY = hotbarY + (slotSize - iconSize) / 2;
      ctx.drawImage(icon, iconX, iconY, iconSize, iconSize);
      if (slot.count > 1) {
        ctx.font = 'bold 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(5, 9, 16, 0.9)';
        ctx.strokeText(String(slot.count), x + slotSize - 3, hotbarY + slotSize - 3);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(String(slot.count), x + slotSize - 3, hotbarY + slotSize - 3);
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = selected ? '#fef08a' : 'rgba(148, 163, 184, 0.5)';
      ctx.font = '9px "Segoe UI", sans-serif';
      ctx.fillText(String(index + 1), x + 4, hotbarY + 11);
    }

    const selectedSlot = state.player.inventory[state.player.selectedSlot];
    if (selectedSlot) {
      const name = ITEMS[selectedSlot.itemId].name;
      ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
      const nameWidth = ctx.measureText(name).width;
      const nameX = width / 2 - nameWidth / 2;
      ctx.fillStyle = 'rgba(5, 9, 16, 0.72)';
      roundedRect(ctx, nameX - 8, hotbarY - 28, nameWidth + 16, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.fillText(name, width / 2, hotbarY - 14);
      ctx.textAlign = 'left';
    }

    if (state.statusMessageTimer > 0 && state.statusMessage.length > 0) {
      ctx.globalAlpha = clamp01(state.statusMessageTimer);
      ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
      const messageWidth = ctx.measureText(state.statusMessage).width;
      ctx.fillStyle = 'rgba(8, 14, 24, 0.8)';
      // Keep the toast below the noon sun/moon disc (and never above y=86).
      const toastY = Math.max(86, Math.round(height * 0.12 + 34));
      roundedRect(ctx, width / 2 - messageWidth / 2 - 10, toastY, messageWidth + 20, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.textAlign = 'center';
      ctx.fillText(state.statusMessage, width / 2, toastY + 16);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // Small vignette keeps the HUD readable against bright skies.
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.35,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(2, 5, 10, 0.35)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
}
