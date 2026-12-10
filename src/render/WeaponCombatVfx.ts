import { TileType } from '../types';
import type { ItemId, SlashArcEffect, SlashElement } from '../types';
import { TERRARIA_PALETTE } from './TerrariaPalette';

export interface SlashColorTriad {
  readonly core: string;
  readonly main: string;
  readonly edge: string;
}

/** Authentic Terraria slash colors: white-hot core, saturated body, dark rim. */
export const SLASH_PALETTES: Readonly<
  Record<SlashElement, SlashColorTriad>
> = Object.freeze({
  fire: Object.freeze({ core: '#FFF4B8', main: '#FF7B1A', edge: '#B8220A' }),
  shadow: Object.freeze({ core: '#F2C2FF', main: '#9B30FF', edge: '#3D0B6B' }),
  terra: Object.freeze({ core: '#D9FFF0', main: '#2CE8A2', edge: '#0B6E5B' }),
  hallowed: Object.freeze({
    core: '#FFFFFF',
    main: '#FFE45E',
    edge: '#FF5CA8',
  }),
});

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return Number.isNaN(value) ? 0 : value;
}

/** Resolves every weapon family to one of the four crisp slash elements. */
export function resolveWeaponSlashElement(itemId: ItemId): SlashElement {
  switch (itemId) {
    case 'molten_sword':
    case 'solar_eruption':
    case 'molten_bow':
    case 'horseman_blade':
    case 'picksaw':
      return 'fire';
    case 'demonite_sword':
    case 'muramasa':
    case 'shadowflame_knife':
    case 'nebula_arcanum':
    case 'vampire_knives':
    case 'demonite_bow':
    case 'death_sickle':
      return 'shadow';
    case 'terra_blade':
    case 'blade_of_grass':
    case 'cursed_flames_tome':
    case 'seedler':
    case 'mythril_sword':
    case 'influx_waver':
    case 'vortex_beater':
    case 'bee_gun':
      return 'terra';
    case 'excalibur':
    case 'starfury':
    case 'zenith':
    case 'pwnhammer':
    case 'gold_sword':
    case 'iron_sword':
    case 'copper_sword':
    case 'wood_sword':
    case 'ice_blade':
    case 'mandible_blade':
    case 'star_staff':
    case 'gem_staff':
    case 'phantasm':
    case 'cutlass':
    case 'blizzard_staff':
    case 'reaver_shark':
    case 'terraprisma':
    case 'crystal_storm':
    case 'rainbow_rod':
      return 'hallowed';
    default:
      return 'hallowed';
  }
}

/**
 * True for weapons held point-first or fired toward the cursor. These use the
 * aimed recoil offset rather than only the melee sweep animation.
 */
export function isAimedWeaponItem(itemId: ItemId): boolean {
  switch (itemId) {
    case 'wood_bow':
    case 'demonite_bow':
    case 'molten_bow':
    case 'phantasm':
    case 'vortex_beater':
    case 'bee_gun':
    case 'star_staff':
    case 'gem_staff':
    case 'nebula_arcanum':
    case 'cursed_flames_tome':
    case 'vampire_knives':
    case 'shadowflame_knife':
    case 'solar_eruption':
    case 'slime_staff':
    case 'optic_staff':
    case 'stardust_dragon_staff':
    case 'blizzard_staff':
    case 'blade_staff':
    case 'razorblade_typhoon':
    case 'nightglow':
    case 'crystal_storm':
    case 'rainbow_rod':
      return true;
    default:
      return false;
  }
}

/**
 * Cubic ease-out single-stroke swing: an instant wind-up, a crisp strike, and
 * a quick settle. The result is the arm angle, already mirrored by facing.
 */
export function computeEaseOutSwingAngle(
  progress: number,
  facing: 1 | -1,
): number {
  const t = clamp01(progress);
  const inv = 1 - t;
  const eased = 1 - inv * inv * inv;
  return facing * (-1.48 + eased * 2.8);
}

export interface RecoilOffset {
  readonly dx: number;
  readonly dy: number;
}

/** Aim-opposed cushioning kick used after firing or thrusting a weapon. */
export function computeRecoilOffset(
  recoilTimer: number,
  recoilDuration: number,
  aimAngle: number,
  strengthPx = 4.5,
): RecoilOffset {
  if (!(recoilTimer > 0) || !(recoilDuration > 0)) {
    return { dx: 0, dy: 0 };
  }

  const t = clamp01(recoilTimer / recoilDuration);
  const kick = t * t * strengthPx;
  return {
    dx: -Math.cos(aimAngle) * kick,
    dy: -Math.sin(aimAngle) * kick,
  };
}

/** Main debris pixel color for a mineable tile. */
export function getTileDebrisColor(tile: TileType): string {
  switch (tile) {
    case TileType.Grass:
      return TERRARIA_PALETTE.forest.grass.base;
    case TileType.Dirt:
      return TERRARIA_PALETTE.forest.dirt.base;
    case TileType.Stone:
      return TERRARIA_PALETTE.cavern.stone.base;
    case TileType.Wood:
    case TileType.Platform:
    case TileType.Workbench:
    case TileType.TreeTrunk:
      return '#8c5a34';
    case TileType.CopperOre:
      return '#d97736';
    case TileType.IronOre:
      return '#94a3b8';
    case TileType.GoldOre:
      return '#facc15';
    case TileType.GemOre:
      return '#33C6FF';
    case TileType.DemoniteOre:
      return '#9B30FF';
    case TileType.Hellstone:
      return '#FF7B1A';
    case TileType.MythrilOre:
      return '#2CE8A2';
    case TileType.AdamantiteOre:
      return '#fb7185';
    case TileType.SandBlock:
    case TileType.SandstoneBlock:
      return '#e5b96b';
    // v2.12.0 ocean biome debris.
    case TileType.Coral:
      return '#fb7185';
    case TileType.Seashell:
      return '#fef3c7';
    case TileType.PalmTrunk:
      return '#b4834b';
    case TileType.PalmLeaves:
      return '#4ade80';
    case TileType.SnowBlock:
      return '#e2f1ff';
    case TileType.IceBlock:
      return '#7dd3fc';
    case TileType.JungleGrass:
      return '#22c55e';
    case TileType.MudBlock:
      return '#5c4033';
    case TileType.CorruptGrass:
    case TileType.Ebonstone:
      return '#7e22ce';
    case TileType.GlowingMushroomGrass:
      return '#33C6FF';
    case TileType.DungeonBrick:
      return '#475569';
    case TileType.ObsidianBrick:
    case TileType.Ash:
      return '#44403c';
    case TileType.CloudBlock:
      return '#f1f5f9';
    case TileType.SunplateBlock:
      return '#facc15';
    case TileType.LifeCrystal:
      return '#FF5CA8';
    case TileType.CavePot:
      return '#b45309';
    case TileType.HardenedSandstone:
      return '#B67B42';
    case TileType.FrozenIceBrick:
      return '#7DD3FC';
    case TileType.HiveBlock:
      return '#D97706';
    case TileType.CursedEbonstone:
      return '#84CC16';
    // v2.15.0 underground trap & sandbox debris.
    case TileType.PressurePlate:
      return '#8a4b3c';
    case TileType.DartTrap:
      return '#5b7580';
    case TileType.BoulderBlock:
      return '#57534e';
    case TileType.Explosives:
      return '#dc2626';
    // v2.16.0 Hallow terrain, crystal clusters and tiered crafting stations.
    case TileType.Pearlgrass:
      return '#22d3ee';
    case TileType.Pearlstone:
      return '#cbb8e6';
    case TileType.Pearlsand:
      return '#f3cfe8';
    case TileType.CrystalShardBlock:
      return '#f472b6';
    case TileType.Furnace:
      return '#78716c';
    case TileType.IronAnvil:
      return '#475569';
    case TileType.MythrilAnvil:
      return '#2dd4bf';
    case TileType.AlchemyTable:
      return '#8b5a2b';
    // v2.18.0 bed furniture debris: dark warm wood.
    case TileType.Bed:
      return '#92400e';
    // v2.17.0 Jungle Temple & Aether Shimmer landmark debris.
    case TileType.LihzahrdBrick:
      return '#a65f2e';
    case TileType.TempleDoorLocked:
      return '#b8860b';
    case TileType.TempleDoorOpen:
      return '#d4a72c';
    case TileType.LihzahrdAltar:
      return '#fbbf24';
    case TileType.ShimmerLiquid:
      return '#e879f9';
    default:
      return TERRARIA_PALETTE.cavern.stone.base;
  }
}

function getWeaponSlashRadius(itemId: ItemId): number {
  switch (itemId) {
    case 'terra_blade':
    case 'zenith':
    case 'terraprisma':
      return 48;
    case 'solar_eruption':
    case 'influx_waver':
      return 46;
    case 'excalibur':
    case 'picksaw':
      return 44;
    case 'vortex_beater':
      return 40;
    case 'molten_sword':
    case 'starfury':
      return 38;
    case 'mythril_sword':
      return 37;
    case 'demonite_sword':
    case 'blade_of_grass':
    case 'seedler':
      return 36;
    case 'reaver_shark':
      return 36;
    case 'muramasa':
    case 'ice_blade':
      return 35;
    case 'mandible_blade':
      return 34;
    case 'gold_sword':
    case 'iron_sword':
    case 'copper_sword':
    case 'wood_sword':
      return 28;
    default:
      return 32;
  }
}

function getWeaponSlashMaxAge(itemId: ItemId): number {
  switch (itemId) {
    case 'terra_blade':
    case 'zenith':
    case 'terraprisma':
      return 0.23;
    case 'solar_eruption':
    case 'influx_waver':
    case 'excalibur':
    case 'picksaw':
      return 0.22;
    case 'vortex_beater':
    case 'molten_sword':
    case 'mythril_sword':
    case 'starfury':
      return 0.21;
    case 'demonite_sword':
    case 'blade_of_grass':
    case 'seedler':
    case 'muramasa':
    case 'ice_blade':
      return 0.19;
    case 'reaver_shark':
      return 0.19;
    case 'mandible_blade':
    case 'gold_sword':
      return 0.18;
    case 'iron_sword':
    case 'copper_sword':
    case 'wood_sword':
      return 0.17;
    default:
      return 0.18;
  }
}

/** Creates one short-lived Terraria slash effect for a weapon use. */
export function createSlashArcEffect(
  x: number,
  y: number,
  facing: 1 | -1,
  itemId: ItemId,
  aimAngle = 0,
): SlashArcEffect {
  return {
    x,
    y,
    facing,
    radius: getWeaponSlashRadius(itemId),
    element: resolveWeaponSlashElement(itemId),
    age: 0,
    maxAge: getWeaponSlashMaxAge(itemId),
    aimAngle,
  };
}

/** Ages arcs and compacts expired entries in place. */
export function updateSlashArcs(arcs: SlashArcEffect[], dt: number): void {
  let write = 0;
  for (let read = 0; read < arcs.length; read += 1) {
    const arc = arcs[read];
    arc.age += dt;
    if (arc.age < arc.maxAge) {
      if (write !== read) {
        arcs[write] = arc;
      }
      write += 1;
    }
  }
  arcs.length = write;
}

/**
 * Traces a pre-stepped, pointed-at-both-ends crescent. The outer radius has a
 * constant sweep while the inner radius follows a sine taper, producing a
 * needle-thin tip without any intermediate coordinate arrays.
 */
function traceTaperedCrescent(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: 1 | -1,
  startAngle: number,
  span: number,
  outerRadius: number,
  maxThickness: number,
): void {
  const steps = 16;
  ctx.beginPath();

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const angle = startAngle + span * u;
    const x = cx + facing * Math.cos(angle) * outerRadius;
    const y = cy + Math.sin(angle) * outerRadius;
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }

  for (let i = steps; i >= 0; i -= 1) {
    const u = i / steps;
    const angle = startAngle + span * u;
    const taper = Math.sin(Math.PI * u);
    const radius = outerRadius - maxThickness * taper;
    ctx.lineTo(cx + facing * Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }

  ctx.closePath();
}

/**
 * Renders all live slash arcs as three additive, needle-tapered crescents plus
 * pixel-snapped sparks. Allocation-free in the hot path: no temporary arrays,
 * objects, gradients, or rgba strings are built per arc.
 */
export function drawTerrariaSlashArcs(
  ctx: CanvasRenderingContext2D,
  arcs: readonly SlashArcEffect[] | undefined,
  nowMs: number,
): void {
  if (!arcs || arcs.length === 0) {
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = false;

  const sparkPulse = Math.floor(nowMs * 0.02);

  for (let i = 0; i < arcs.length; i += 1) {
    const arc = arcs[i];
    if (arc.age >= arc.maxAge) {
      continue;
    }
    const palette = SLASH_PALETTES[arc.element] ?? SLASH_PALETTES.hallowed;
    const t = clamp01(arc.age / Math.max(0.001, arc.maxAge));
    const inv = 1 - t;
    const sweep = 1 - inv * inv * inv;

    let alpha: number;
    if (t < 0.22) {
      alpha = 0.65 + (t / 0.22) * 0.35;
    } else {
      alpha = Math.pow(1 - (t - 0.22) / 0.78, 1.45);
    }

    const cx = Math.round(arc.x);
    const cy = Math.round(arc.y);
    const drawRadius = arc.radius * (0.82 + 0.18 * sweep);
    const startAngle = -1.48;
    const span = 2.8 * (0.32 + 0.68 * sweep);

    // 1. Widest, darkest outer needle.
    ctx.globalAlpha = alpha * 0.78;
    ctx.fillStyle = palette.edge;
    traceTaperedCrescent(
      ctx,
      cx,
      cy,
      arc.facing,
      startAngle,
      span,
      drawRadius,
      drawRadius * 0.46,
    );
    ctx.fill();

    // 2. Saturated mid-band: slightly inset so the edge reads as a rim.
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = palette.main;
    traceTaperedCrescent(
      ctx,
      cx,
      cy,
      arc.facing,
      startAngle,
      span,
      drawRadius * 0.955,
      drawRadius * 0.31,
    );
    ctx.fill();

    // 3. Razor-thin incandescent inner crescent.
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = palette.core;
    traceTaperedCrescent(
      ctx,
      cx,
      cy,
      arc.facing,
      startAngle,
      span,
      drawRadius * 0.79,
      drawRadius * 0.085,
    );
    ctx.fill();

    // Crisp 2x2 pixel sparks trailing back from the leading blade tip.
    if (alpha > 0.04) {
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = palette.core;
      for (let spark = 0; spark < 5; spark += 1) {
        const trail = spark + 1;
        const sparkAngle = startAngle + span - trail * 0.046;
        const jitter = ((sparkPulse + spark * 5) % 3) - 1;
        const orbit = drawRadius * 0.985 + ((sparkPulse + spark) % 2);
        const sx = Math.round(
          cx + arc.facing * Math.cos(sparkAngle) * orbit + jitter,
        );
        const sy = Math.round(
          cy + Math.sin(sparkAngle) * orbit + (spark % 2),
        );
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
  }

  ctx.restore();
}
