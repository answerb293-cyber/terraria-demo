import { TILE_SIZE } from '../constants';
import type { GameState, WorldData } from '../types';
import { computeRainOvercastFactor } from '../systems/WeatherSystem';
import {
  computeParallaxWeights,
  getBiomeAtTile,
  type ParallaxWeights,
} from './parallax';
import type { GraphicsSettings } from './GraphicsSettings';

/**
 * Wave 1B post-processing: ACES Filmic tone mapping, multi-layer atmospheric
 * height fog, entity grounding contact AO and an offscreen screen-bloom pass.
 *
 * Every exported helper is deterministic for a given `nowMs` and allocates
 * only tiny colour-blend objects, keeping the renderer GC-friendly.
 */

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/* -------------------------------------------------------------------------- */
/* ACES Filmic tone mapping                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Narkowicz ACES Filmic approximation for one linear channel.
 * Negative radiance maps to black and HDR values are clipped to 1.
 */
export function acesFilmicChannel(x: number): number {
  if (x <= 0) {
    return 0;
  }
  const a = 2.51;
  const b = 0.03;
  const c = 2.43;
  const d = 0.59;
  const e = 0.14;
  return clamp01((x * (a * x + b)) / (x * (c * x + d) + e));
}

export interface GradedRgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Exposure -> ACES -> gentle S-curve contrast -> Rec.709 luma-preserving
 * saturation. The returned channels are always safely inside `[0, 1]`.
 */
export function applyAcesColorGradeRgb(
  r: number,
  g: number,
  b: number,
  exposure: number,
  contrast: number,
  saturation: number,
): GradedRgb {
  const exposedR = r * exposure;
  const exposedG = g * exposure;
  const exposedB = b * exposure;

  const toneR = acesFilmicChannel(exposedR);
  const toneG = acesFilmicChannel(exposedG);
  const toneB = acesFilmicChannel(exposedB);

  // Subtle S-curve around middle grey; contrast 1 is a no-op.
  const gradedR = 0.5 + (toneR - 0.5) * contrast;
  const gradedG = 0.5 + (toneG - 0.5) * contrast;
  const gradedB = 0.5 + (toneB - 0.5) * contrast;

  const luma = 0.2126 * gradedR + 0.7152 * gradedG + 0.0722 * gradedB;
  const saturatedR = luma + (gradedR - luma) * saturation;
  const saturatedG = luma + (gradedG - luma) * saturation;
  const saturatedB = luma + (gradedB - luma) * saturation;

  return {
    r: clamp01(saturatedR),
    g: clamp01(saturatedG),
    b: clamp01(saturatedB),
  };
}

/* -------------------------------------------------------------------------- */
/* Entity grounding contact AO                                                */
/* -------------------------------------------------------------------------- */

/**
 * Two-tier contact shadow beneath a grounded entity: a wide, soft ambient
 * penumbra plus a tight inner occlusion core. Both ellipses shrink and fade
 * as the entity lifts off the floor.
 */
export function drawEntityGroundingAO(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  footY: number,
  baseHalfWidth: number,
  onGround: boolean,
  heightAboveGroundPx: number,
  aoEnabled: boolean,
  aoStrength: number,
): void {
  if (!aoEnabled || aoStrength <= 0.01) {
    return;
  }

  const elevationFade = onGround
    ? 1
    : clamp01(1 - heightAboveGroundPx / 56);
  if (elevationFade <= 0.02) {
    return;
  }

  ctx.save();

  // Outer ambient penumbra: broad and very soft.
  ctx.fillStyle = `rgba(4, 9, 20, ${clamp01(
    0.22 * aoStrength * elevationFade,
  )})`;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    footY + 1.2,
    baseHalfWidth * (1.28 - 0.18 * (1 - elevationFade)),
    3.2 * elevationFade,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Tight inner core: the real contact point that anchors the sprite.
  ctx.fillStyle = `rgba(2, 5, 14, ${clamp01(
    0.46 * aoStrength * elevationFade,
  )})`;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    footY + 0.8,
    baseHalfWidth * 0.82,
    1.9 * elevationFade,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Atmospheric height fog                                                     */
/* -------------------------------------------------------------------------- */

const SURFACE_DAY = '#d8eeff';
const SURFACE_DUSK = '#f8b688';
const SURFACE_NIGHT = '#1e3158';
const SURFACE_SNOW = '#dff2fe';
const SURFACE_DESERT = '#e8c588';
const SURFACE_JUNGLE = '#88ccb0';
const SURFACE_OCEAN = '#9fe9f2';
const SURFACE_CORRUPTION = '#644588';

const CAVERN_STONE_RGB = '12, 22, 44';
const CAVERN_MUSHROOM_RGB = '14, 48, 92';
const CAVERN_UNDERWORLD_RGB = '180, 62, 18';

function hexToRgb(hex: string): GradedRgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function mixRgb(from: GradedRgb, to: GradedRgb, t: number): GradedRgb {
  const amount = clamp01(t);
  return {
    r: from.r + (to.r - from.r) * amount,
    g: from.g + (to.g - from.g) * amount,
    b: from.b + (to.b - from.b) * amount,
  };
}

function warmRgb(rgb: GradedRgb, warmth: number): GradedRgb {
  const amount = clamp01(warmth);
  return {
    r: rgb.r + (255 - rgb.r) * amount * 0.1,
    g: rgb.g + (238 - rgb.g) * amount * 0.05,
    b: rgb.b - rgb.b * amount * 0.06,
  };
}

function rgbaString(rgb: GradedRgb, alpha: number): string {
  const safeAlpha = clamp01(alpha);
  return `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(
    rgb.b,
  )}, ${safeAlpha})`;
}

function resolveSurfaceFogTint(
  weights: ParallaxWeights,
  sunWarmth: number,
  overcast = 0,
): GradedRgb {
  let tint = mixRgb(
    hexToRgb(SURFACE_DAY),
    hexToRgb(SURFACE_DUSK),
    weights.duskFactor,
  );
  tint = mixRgb(tint, hexToRgb(SURFACE_NIGHT), weights.nightFactor);

  // Biome haze overrides the neutral sky tint, but night still dims it so the
  // fog never reads as a flat daylight overlay after sunset.
  const biomeInfluence = 0.82 * (1 - weights.nightFactor * 0.45);
  if (weights.snowWeight > 0) {
    tint = mixRgb(
      tint,
      hexToRgb(SURFACE_SNOW),
      weights.snowWeight * biomeInfluence,
    );
  }
  if (weights.desertWeight > 0) {
    tint = mixRgb(
      tint,
      hexToRgb(SURFACE_DESERT),
      weights.desertWeight * biomeInfluence,
    );
  }
  if (weights.jungleWeight > 0) {
    tint = mixRgb(
      tint,
      hexToRgb(SURFACE_JUNGLE),
      weights.jungleWeight * biomeInfluence,
    );
  }
  if (weights.oceanWeight > 0) {
    // Restrained sea-breeze cyan: a light coastal haze, never a flat overlay.
    tint = mixRgb(
      tint,
      hexToRgb(SURFACE_OCEAN),
      weights.oceanWeight * biomeInfluence * 0.55,
    );
  }
  if (weights.corruptionWeight > 0) {
    tint = mixRgb(
      tint,
      hexToRgb(SURFACE_CORRUPTION),
      weights.corruptionWeight * biomeInfluence,
    );
  }

  // Rain/blizzard overcast: damp slate-blue haze instead of the bright sunny
  // white fog that used to wash over half of the screen.
  if (overcast > 0.01) {
    tint = mixRgb(
      tint,
      mixRgb(
        hexToRgb('#4f657d'),
        hexToRgb('#17243b'),
        weights.nightFactor * 0.78,
      ),
      overcast * 0.88,
    );
  }

  return warmRgb(tint, sunWarmth);
}

function isInsideMushroomZone(
  world: WorldData,
  tx: number,
  ty: number,
): boolean {
  const zones = world.mushroomZones;
  if (zones === undefined) {
    return false;
  }
  for (let i = 0; i < zones.length; i += 1) {
    const zone = zones[i];
    if (
      tx >= zone.minTx &&
      tx <= zone.maxTx &&
      ty >= zone.minTy &&
      ty <= zone.maxTy
    ) {
      return true;
    }
  }
  return false;
}

function drawSurfaceHeightFog(
  ctx: CanvasRenderingContext2D,
  width: number,
  horizonY: number,
  fogBandH: number,
  density: number,
  weights: ParallaxWeights,
  sunWarmth: number,
  nowMs: number,
  overcast = 0,
): void {
  const visibility = weights.surfaceVisibility;
  if (visibility <= 0.04) {
    return;
  }

  const tint = resolveSurfaceFogTint(weights, sunWarmth, overcast);
  const topY = horizonY - fogBandH * 0.72;
  const bottomY = horizonY + fogBandH * 0.35;
  const peakAlpha =
    0.18 * density * visibility * (1 - overcast * 0.5);

  // Five-stop exponential-feel band: crisp sky above, dense haze at the
  // horizon, then a quick fall-off into the terrain below. The bottom stop is
  // fully transparent so the fog never leaves a hard horizontal seam on the
  // ground.
  const gradient = ctx.createLinearGradient(0, topY, 0, bottomY);
  gradient.addColorStop(0, rgbaString(tint, 0));
  gradient.addColorStop(0.3, rgbaString(tint, peakAlpha * 0.18));
  gradient.addColorStop(0.55, rgbaString(tint, peakAlpha * 0.55));
  gradient.addColorStop(0.72, rgbaString(tint, peakAlpha));
  gradient.addColorStop(1, rgbaString(tint, 0));

  ctx.fillStyle = gradient;
  ctx.fillRect(0, topY, width, bottomY - topY);

  // Three drifting low mist ribbons keep the valley haze alive.
  for (let i = 0; i < 3; i += 1) {
    const wave = Math.sin(nowMs * 0.0003 + i);
    const ribbonH = Math.max(6, fogBandH * (0.1 + i * 0.025));
    const ribbonCenterY =
      horizonY +
      fogBandH * (0.04 + i * 0.09) +
      wave * fogBandH * 0.018;
    const ribbonTop = ribbonCenterY - ribbonH * 0.5;
    const drift = wave * width * 0.09;
    const ribbonAlpha =
      0.035 *
      density *
      visibility *
      (1 - overcast * 0.65) *
      (0.72 + 0.28 * Math.sin(i * 1.7 + 0.6));

    const ribbon = ctx.createLinearGradient(
      0,
      ribbonTop,
      0,
      ribbonTop + ribbonH,
    );
    ribbon.addColorStop(0, rgbaString(tint, 0));
    ribbon.addColorStop(0.5, rgbaString(tint, ribbonAlpha));
    ribbon.addColorStop(1, rgbaString(tint, 0));
    ctx.fillStyle = ribbon;
    ctx.fillRect(
      -width * 0.15 + drift,
      ribbonTop,
      width * 1.3,
      ribbonH,
    );
  }
}

function drawCavernDepthFog(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  density: number,
  weights: ParallaxWeights,
  fogHeight: number,
): void {
  const depth = clamp01(1 - weights.surfaceVisibility);
  if (depth <= 0.15) {
    return;
  }

  const camera = state.camera;
  const camTx =
    camera.width > 0
      ? Math.floor((camera.x + camera.width * 0.5) / TILE_SIZE)
      : Math.floor((state.player.x + state.player.width * 0.5) / TILE_SIZE);
  const camTy =
    camera.height > 0
      ? Math.floor((camera.y + camera.height * 0.5) / TILE_SIZE)
      : Math.floor(
          (state.player.y + state.player.height * 0.5) / TILE_SIZE,
        );

  let channels = CAVERN_STONE_RGB;
  if (weights.underworldWeight > 0.45) {
    channels = CAVERN_UNDERWORLD_RGB;
  } else if (isInsideMushroomZone(state.world, camTx, camTy)) {
    channels = CAVERN_MUSHROOM_RGB;
  }

  const bandHeight = Math.max(24, height * fogHeight * 0.65);
  const topY = Math.max(0, height - bandHeight);
  const peakAlpha = 0.3 * density * depth;

  // Bottom-up cavern haze: deep mine shafts dissolve into cold blue depth.
  const gradient = ctx.createLinearGradient(0, topY, 0, height);
  gradient.addColorStop(0, `rgba(${channels}, 0)`);
  gradient.addColorStop(0.45, `rgba(${channels}, ${peakAlpha * 0.35})`);
  gradient.addColorStop(0.78, `rgba(${channels}, ${peakAlpha * 0.72})`);
  gradient.addColorStop(1, `rgba(${channels}, ${peakAlpha})`);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, topY, width, height - topY);
}

/**
 * Multi-layer atmospheric perspective fog. A horizon band dissolves distant
 * mountains into sky-coloured haze while a separate bottom-up layer gives
 * caverns, mushroom grottos and the underworld real vertical depth.
 */
export function renderHeightFogLayer(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  horizonY: number,
  settings: Readonly<GraphicsSettings>,
  nowMs: number,
): void {
  if (
    !settings.fogEnabled ||
    settings.fogDensity <= 0.01 ||
    width <= 0 ||
    height <= 0
  ) {
    return;
  }

  const weights = computeParallaxWeights(state);
  const density = clamp01(settings.fogDensity / 1.5);
  const fogBandH = Math.max(48, height * settings.fogHeight);

  // Match Renderer.drawParallaxBackground exactly: sample the biome / depth at
  // the player's centre tile so every surface layer shares one overcast value.
  const world = state.world;
  const weatherTx = Math.floor(
    (state.player.x + state.player.width / 2) / TILE_SIZE,
  );
  const weatherTy = Math.floor(
    (state.player.y + state.player.height / 2) / TILE_SIZE,
  );
  const weatherSurfaceY = world.surfaceHeights[weatherTx] ?? world.height;
  const overcast = computeRainOvercastFactor(
    state.weather,
    getBiomeAtTile(world, weatherTx, weatherTy),
    weatherTy > weatherSurfaceY + 8,
  );

  ctx.save();
  drawSurfaceHeightFog(
    ctx,
    width,
    horizonY,
    fogBandH,
    density,
    weights,
    settings.sunWarmth,
    nowMs,
    overcast,
  );
  drawCavernDepthFog(
    ctx,
    state,
    width,
    height,
    density,
    weights,
    settings.fogHeight,
  );
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Screen bloom + ACES split-tone polish                                      */
/* -------------------------------------------------------------------------- */

function drawScreenBloom(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  bloomCanvas: HTMLCanvasElement,
  bloomCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  threshold: number,
  intensity: number,
): void {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));

  if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
    bloomCanvas.width = bw;
    bloomCanvas.height = bh;
  }

  bloomCtx.clearRect(0, 0, bw, bh);

  const contrastPct = Math.round(135 + threshold * 95);
  const brightnessPct = Math.round(108 - threshold * 38);
  const supportsFilter = typeof bloomCtx.filter === 'string';
  if (supportsFilter) {
    bloomCtx.filter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) blur(4px)`;
  }
  bloomCtx.imageSmoothingEnabled = true;
  bloomCtx.drawImage(sourceCanvas, 0, 0, bw, bh);
  if (supportsFilter) {
    bloomCtx.filter = 'none';
  }

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = clamp01(intensity * 0.22);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bloomCanvas, 0, 0, width, height);
  ctx.restore();
}

function drawAcesSplitTone(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: Readonly<GraphicsSettings>,
  weights: ParallaxWeights,
  nowMs: number,
): void {
  const contrastNorm = clamp01((settings.acesContrast - 0.75) / 0.75);
  const exposureNorm = clamp01(settings.acesExposure / 1.6);
  const saturationNorm = clamp01(settings.acesSaturation / 1.4);
  const warmth = clamp01(settings.sunWarmth);
  const coolness = clamp01(settings.shadowCoolness);
  const pulse = 0.97 + 0.03 * Math.sin(nowMs * 0.0004);

  // Warm highlights: pale ivory at low sun warmth, amber at golden hour.
  const warmR = 238 + 17 * warmth;
  const warmG = 228 - 30 * warmth;
  const warmB = 202 - 58 * warmth;
  const warmGray = (warmR + warmG + warmB) / 3;
  const warmSaturation = 0.7 + 0.3 * saturationNorm;
  const warmTint: GradedRgb = {
    r: warmGray + (warmR - warmGray) * warmSaturation,
    g: warmGray + (warmG - warmGray) * warmSaturation,
    b: warmGray + (warmB - warmGray) * warmSaturation,
  };

  const daylightBias =
    0.72 +
    0.28 * weights.surfaceVisibility +
    0.12 * weights.duskFactor;
  const warmAlpha = Math.min(
    0.14,
    clamp01(
      (0.06 +
        0.08 * contrastNorm * (0.45 + 0.55 * exposureNorm)) *
        daylightBias *
        pulse,
    ),
  );

  const coolTint: GradedRgb = {
    r: 118 - 18 * coolness,
    g: 150 - 10 * coolness,
    b: 198 + 22 * coolness,
  };
  const coolAlpha = clamp01(
    (0.04 + 0.06 * coolness) *
      (0.88 + 0.12 * weights.nightFactor) *
      pulse,
  );

  ctx.save();

  // Soft-light highlight warmth and a faint top-lit contrast lift.
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = rgbaString(warmTint, warmAlpha);
  ctx.fillRect(0, 0, width, height);

  const contrastGradient = ctx.createLinearGradient(0, 0, 0, height);
  contrastGradient.addColorStop(
    0,
    `rgba(255, 250, 238, ${warmAlpha * 0.45})`,
  );
  contrastGradient.addColorStop(0.55, 'rgba(128, 128, 128, 0)');
  contrastGradient.addColorStop(
    1,
    `rgba(14, 22, 40, ${warmAlpha * 0.32})`,
  );
  ctx.fillStyle = contrastGradient;
  ctx.fillRect(0, 0, width, height);

  // Cool shadow depth anchor: deepens the palette without crushing blacks.
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgbaString(coolTint, coolAlpha);
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}

/**
 * Final screen-space post pass: quarter-resolution bloom halo followed by a
 * restrained ACES-inspired split-tone grade. Both stages are individually
 * toggleable through {@link GraphicsSettings}.
 */
export function renderScreenBloomAndAcesPost(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  bloomCanvas: HTMLCanvasElement,
  bloomCtx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  settings: Readonly<GraphicsSettings>,
  nowMs: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }

  if (settings.bloomEnabled && settings.bloomIntensity > 0.01) {
    drawScreenBloom(
      ctx,
      sourceCanvas,
      bloomCanvas,
      bloomCtx,
      width,
      height,
      settings.bloomThreshold,
      settings.bloomIntensity,
    );
  }

  if (settings.acesEnabled) {
    const weights = computeParallaxWeights(state);
    drawAcesSplitTone(ctx, width, height, settings, weights, nowMs);
  }
}
