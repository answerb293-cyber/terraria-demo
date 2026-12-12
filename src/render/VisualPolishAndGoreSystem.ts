import { GRAVITY, ITEMS, TILE_SIZE } from '../constants';
import {
  TileSlope,
  TileType,
  type EnemyEntity,
  type GameState,
  type GorePiece,
  type ItemId,
  type PlayerState,
  type WorldData,
} from '../types';
import { getTile } from '../world/WorldGen';

/**
 * v2.29.0 Visual Polish:
 * 1) Layered Visible Player Equipment (helmet, chestplate, leggings, cape, boots, shield)
 * 2) Pixel Gore Kill Shattering Physics (slime jelly, bone shards, flesh, mech sparks)
 * 3) True 2D RGB Colored Lighting (Ice / Corrupt / Hallowed / Demon torches + Lava + Shimmer)
 * 4) 4-Way Slopes & Water Ripple Refraction Offset
 */

/* ============================================================================
 * 1. Layered Visible Equipment Resolution & Drawing
 * ========================================================================== */

export interface PlayerEquipmentVisualLayers {
  helmetColor: string | null;
  chestplateColor: string | null;
  leggingsColor: string | null;
  capeColor: string | null;
  bootsColor: string | null;
  shieldColor: string | null;
}

export function resolvePlayerEquipmentLayers(
  player: PlayerState,
): PlayerEquipmentVisualLayers {
  const armorId: ItemId | null =
    player.equippedVanityArmor ?? player.equippedArmor ?? null;
  const armorDef = armorId ? ITEMS[armorId] : null;
  const acc = player.accessories ?? [];

  const capeColor = acc.includes('silk_cloak')
    ? '#dc2626'
    : acc.includes('worm_scarf')
      ? '#7c3aed'
      : null;

  const bootsColor = acc.includes('terraspark_boots')
    ? '#22c55e'
    : acc.includes('lightning_boots')
      ? '#facc15'
      : acc.includes('spectre_boots')
        ? '#38bdf8'
        : acc.includes('hermes_boots')
          ? '#16a34a'
          : null;

  const shieldColor = acc.includes('ankh_shield')
    ? '#eab308'
    : acc.includes('obsidian_shield')
      ? '#4c1d95'
      : acc.includes('cobalt_shield')
        ? '#2563eb'
        : acc.includes('shield_of_cthulhu')
          ? '#dc2626'
          : null;

  return {
    helmetColor: acc.includes('mining_helmet')
      ? '#facc15'
      : (armorDef?.accentColor ?? armorDef?.color ?? null),
    chestplateColor: armorDef?.color ?? null,
    leggingsColor: armorDef?.color ?? null,
    capeColor,
    bootsColor,
    shieldColor,
  };
}

export function drawPlayerEquipmentLayers(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  x: number,
  y: number,
): void {
  const layers = resolvePlayerEquipmentLayers(player);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const px = Math.round(x);
  const py = Math.round(y);

  // Back cape
  if (layers.capeColor) {
    const capeX = player.facing === 1 ? px - 3 : px + player.width - 1;
    ctx.fillStyle = '#141016';
    ctx.fillRect(capeX - 1, py + 8, 5, 14);
    ctx.fillStyle = layers.capeColor;
    ctx.fillRect(capeX, py + 9, 3, 12);
  }
  // Boots accent
  if (layers.bootsColor) {
    ctx.fillStyle = layers.bootsColor;
    ctx.fillRect(px + 1, py + player.height - 4, 4, 3);
    ctx.fillRect(px + player.width - 5, py + player.height - 4, 4, 3);
  }
  // Front shield
  if (layers.shieldColor) {
    const shieldX = player.facing === 1 ? px + player.width - 2 : px - 3;
    ctx.fillStyle = '#141016';
    ctx.fillRect(shieldX - 1, py + 11, 6, 10);
    ctx.fillStyle = layers.shieldColor;
    ctx.fillRect(shieldX, py + 12, 4, 8);
  }
  ctx.restore();
}

/* ============================================================================
 * 2. Kill Gore Shattering System (Mobs & Bosses)
 * ========================================================================== */

const MAX_GORE_PIECES = 120;

function gorePaletteForKind(kind: string): [string, string] {
  if (kind.includes('slime')) return ['#4ade80', '#166534'];
  if (kind.includes('skeleton') || kind.includes('skull') || kind.includes('bone')) {
    return ['#e2e8f0', '#475569'];
  }
  if (kind.includes('destroyer') || kind.includes('prime') || kind.includes('martian')) {
    return ['#94a3b8', '#ef4444'];
  }
  if (kind.includes('ice') || kind.includes('frost')) return ['#38bdf8', '#1e3a8a'];
  return ['#dc2626', '#7f1d1d'];
}

export function spawnEnemyGore(
  state: GameState,
  enemy: Pick<EnemyEntity, 'kind' | 'x' | 'y' | 'width' | 'height'>,
  count = 6,
): number {
  if (!state.gorePieces) state.gorePieces = [];
  const [mainColor, accentColor] = gorePaletteForKind(enemy.kind);
  const cx = enemy.x + enemy.width / 2;
  const cy = enemy.y + enemy.height / 2;

  for (let i = 0; i < count; i += 1) {
    const angle = (i / Math.max(1, count)) * Math.PI * 2;
    const speed = 70 + (i % 3) * 45;
    state.gorePieces.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: -120 - (i % 4) * 35,
      size: i % 2 === 0 ? 5 : 4,
      color: i % 3 === 0 ? accentColor : mainColor,
      outlineColor: '#141016',
      rotation: angle,
      vRot: (i % 2 === 0 ? 1 : -1) * 5.5,
      life: 2.2,
      maxLife: 2.2,
    });
  }
  if (state.gorePieces.length > MAX_GORE_PIECES) {
    state.gorePieces.splice(0, state.gorePieces.length - MAX_GORE_PIECES);
  }
  return count;
}

export function spawnBossGore(
  state: GameState,
  bossKind: string,
  cx: number,
  cy: number,
): number {
  return spawnEnemyGore(
    state,
    { kind: bossKind as EnemyEntity['kind'], x: cx - 16, y: cy - 16, width: 32, height: 32 },
    14,
  );
}

export function updateGorePieces(state: GameState, dt: number): void {
  const pieces = state.gorePieces;
  if (!pieces || pieces.length === 0 || dt <= 0) return;

  for (let i = pieces.length - 1; i >= 0; i -= 1) {
    const g = pieces[i];
    g.life -= dt;
    if (g.life <= 0) {
      pieces.splice(i, 1);
      continue;
    }
    g.vy = Math.min(480, g.vy + GRAVITY * 0.72 * dt);
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    g.rotation += g.vRot * dt;

    // Bounce lightly on solid floor tiles
    const tx = Math.floor(g.x / TILE_SIZE);
    const ty = Math.floor((g.y + g.size) / TILE_SIZE);
    if (
      tx >= 0 &&
      ty >= 0 &&
      tx < state.world.width &&
      ty < state.world.height &&
      getTile(state.world, tx, ty) !== TileType.Air &&
      g.vy > 0
    ) {
      g.vy = -g.vy * 0.35;
      g.vx *= 0.7;
    }
  }
}

export function drawGorePieces(
  ctx: CanvasRenderingContext2D,
  pieces: readonly GorePiece[] | undefined,
): void {
  if (!pieces || pieces.length === 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const g of pieces) {
    const alpha = Math.max(0, Math.min(1, g.life / (g.maxLife * 0.45)));
    ctx.globalAlpha = alpha;
    const px = Math.round(g.x);
    const py = Math.round(g.y);
    ctx.fillStyle = g.outlineColor;
    ctx.fillRect(px - 1, py - 1, g.size + 2, g.size + 2);
    ctx.fillStyle = g.color;
    ctx.fillRect(px, py, g.size, g.size);
  }
  ctx.restore();
}

/* ============================================================================
 * 3. True 2D RGB Colored Lighting + 4-Way Slopes + Water Ripples
 * ========================================================================== */

export interface RgbLightSample {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
  intensity: number; // 0..1
}

export const COLORED_LIGHT_SOURCES: Partial<
  Record<TileType, { r: number; g: number; b: number; radius: number }>
> = {
  [TileType.Torch]: { r: 1.0, g: 0.86, b: 0.52, radius: 9 },
  [TileType.IceTorch]: { r: 0.36, g: 0.92, b: 0.85, radius: 9 },
  [TileType.CorruptTorch]: { r: 0.68, g: 0.34, b: 0.98, radius: 9 },
  [TileType.HallowedTorch]: { r: 0.96, g: 0.48, b: 0.78, radius: 10 },
  [TileType.DemonTorch]: { r: 0.98, g: 0.45, b: 0.16, radius: 10 },
  [TileType.LavaTile]: { r: 1.0, g: 0.42, b: 0.14, radius: 7 },
  [TileType.ShimmerLiquid]: { r: 0.91, g: 0.47, b: 0.98, radius: 8 },
  [TileType.Campfire]: { r: 1.0, g: 0.72, b: 0.35, radius: 10 },
};

/**
 * Samples additive RGB colored lighting at `(tx, ty)` from all nearby colored
 * torches, lava, shimmer, and campfires.
 */
export function sampleColoredLightAt(
  world: WorldData,
  tx: number,
  ty: number,
  scanRadius = 10,
): RgbLightSample {
  let r = 0;
  let g = 0;
  let b = 0;
  const minTx = Math.max(0, tx - scanRadius);
  const maxTx = Math.min(world.width - 1, tx + scanRadius);
  const minTy = Math.max(0, ty - scanRadius);
  const maxTy = Math.min(world.height - 1, ty + scanRadius);

  for (let sy = minTy; sy <= maxTy; sy += 1) {
    for (let sx = minTx; sx <= maxTx; sx += 1) {
      const tile = getTile(world, sx, sy);
      const src = COLORED_LIGHT_SOURCES[tile];
      if (!src) continue;
      const dist = Math.hypot(sx - tx, sy - ty);
      if (dist > src.radius) continue;
      const falloff = Math.max(0, 1 - dist / src.radius);
      r = Math.min(1, r + src.r * falloff);
      g = Math.min(1, g + src.g * falloff);
      b = Math.min(1, b + src.b * falloff);
    }
  }
  const intensity = Math.max(r, g, b);
  return { r, g, b, intensity };
}

/** Cycles a block through Full -> Half -> 4-Way Slopes (UpRight, UpLeft, DownRight, DownLeft). */
export function cycleFourWaySlope(current: TileSlope): TileSlope {
  return (((current as number) + 1) % 6) as TileSlope;
}

/** Deterministic pixel refraction ripple offset for water surfaces. */
export function computeWaterRippleOffset(
  tx: number,
  ty: number,
  nowMs: number,
): { dx: number; dy: number } {
  const phase = nowMs * 0.004 + tx * 0.85 + ty * 0.35;
  return {
    dx: Math.round(Math.sin(phase) * 1.5),
    dy: Math.round(Math.cos(phase * 0.7) * 1.0),
  };
}
