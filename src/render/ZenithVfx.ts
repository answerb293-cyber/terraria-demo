import { hasAccessory } from '../systems/InventorySystem';
import type { GameState, PlayerState, ProjectileEntity } from '../types';

const TAU = Math.PI * 2;

export const SOLAR_WING_FLIGHT_TIME = 3.2;
const FISHRON_WING_FLIGHT_TIME = 3.2;
const ANGEL_WING_FLIGHT_TIME = 1.8;

/**
 * Iconic blade theme colors cycled by Zenith volleys:
 * Copper, Muramasa, Light's Bane / Demonite, Fiery Greatsword, Excalibur, Terra Blade.
 */
export const ZENITH_BLADE_COLORS: readonly string[] = [
  '#f59e0b', // 铜 (Copper)
  '#38bdf8', // 村正 (Muramasa)
  '#a855f7', // 魔光 (Demonite / Night's Edge)
  '#f97316', // 炽炎 (Molten / Fiery)
  '#facc15', // 断钢 (Excalibur)
  '#10b981', // 泰拉 (Terra Blade)
];

const ZENITH_VOLLEY_OFFSETS: readonly number[] = [-0.18, 0, 0.18];
const ZENITH_BLADE_DAMAGE = 72;
const ZENITH_BLADE_SPEED = 680;
const ZENITH_BLADE_LIFE = 0.65;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha).toFixed(3)})`;
    }
  }
  return `rgba(16, 185, 129, ${clamp01(alpha).toFixed(3)})`;
}

function drawCrossStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  rotation: number,
  fillStyle: string,
): void {
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = (i & 1) === 0 ? outerR : innerR;
    const angle = rotation + (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  c0: string,
  c1: string,
  c2: string,
  midStop = 0.45,
): void {
  if (radius <= 0.5) {
    return;
  }
  const grad = ctx.createRadialGradient(x, y, 0.5, x, y, radius);
  grad.addColorStop(0, c0);
  grad.addColorStop(midStop, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

function drawCrescentArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  maxThickness: number,
  startAngle: number,
  endAngle: number,
  fillStyle: string | CanvasGradient,
  segments = 18,
  leadBias = 0.6,
): void {
  if (maxThickness <= 0.1 || Math.abs(endAngle - startAngle) <= 0.01) {
    return;
  }
  const span = endAngle - startAngle;
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, startAngle, endAngle, false);
  for (let i = segments; i >= 0; i -= 1) {
    const t = i / segments;
    const angle = startAngle + span * t;
    const arch = Math.pow(Math.sin(t * Math.PI), 0.72);
    const bias = 1 - leadBias + leadBias * t;
    const r = Math.max(0.5, outerR - maxThickness * arch * bias);
    ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function createArcTrailGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  tailColor: string,
  midColor: string,
  headColor: string,
): CanvasGradient {
  const x0 = cx + Math.cos(startAngle) * radius;
  const y0 = cy + Math.sin(startAngle) * radius;
  const x1 = cx + Math.cos(endAngle) * radius;
  const y1 = cy + Math.sin(endAngle) * radius;
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, tailColor);
  grad.addColorStop(0.5, midColor);
  grad.addColorStop(1, headColor);
  return grad;
}

// ============================================================================
// 1. Wing Flight Logic Helpers
// ============================================================================

/**
 * Returns the maximum continuous wing flight duration in seconds:
 * Solar Wings / Fishron Wings (3.2s) > Angel Wings (1.8s) > no wings (0).
 */
export function getMaxWingFlightTime(player: PlayerState): number {
  if (hasAccessory(player, 'solar_wings')) {
    return SOLAR_WING_FLIGHT_TIME;
  }
  if (hasAccessory(player, 'fishron_wings')) {
    return FISHRON_WING_FLIGHT_TIME;
  }
  if (hasAccessory(player, 'angel_wings')) {
    return ANGEL_WING_FLIGHT_TIME;
  }
  return 0;
}

export function hasAnyWings(player: PlayerState): boolean {
  return (
    hasAccessory(player, 'solar_wings') ||
    hasAccessory(player, 'fishron_wings') ||
    hasAccessory(player, 'angel_wings')
  );
}

// ============================================================================
// 2. Zenith Volley Spawning Logic
// ============================================================================

/**
 * Spawns a volley of 3 high-speed piercing Zenith blade projectiles from the
 * player's center toward (targetWorldX, targetWorldY), each carrying a distinct
 * arc spread angle and iconic legendary sword theme color.
 */
export function spawnZenithVolley(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
): number {
  const player = state.player;
  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;

  const dx = targetWorldX - centerX;
  const dy = targetWorldY - centerY;
  const dist = Math.hypot(dx, dy);
  const baseAngle =
    dist > 1e-4 ? Math.atan2(dy, dx) : player.facing >= 0 ? 0 : Math.PI;

  const paletteLen = ZENITH_BLADE_COLORS.length;
  const baseColorOffset = Math.abs(Math.floor(state.nextEntityId)) % paletteLen;

  let spawned = 0;
  for (let i = 0; i < ZENITH_VOLLEY_OFFSETS.length; i += 1) {
    const angle = baseAngle + ZENITH_VOLLEY_OFFSETS[i];
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const color = ZENITH_BLADE_COLORS[(baseColorOffset + i * 2) % paletteLen];

    state.projectiles.push({
      id: state.nextEntityId,
      x: centerX + cosA * 8,
      y: centerY + sinA * 8,
      vx: cosA * ZENITH_BLADE_SPEED,
      vy: sinA * ZENITH_BLADE_SPEED,
      damage: ZENITH_BLADE_DAMAGE,
      fromPlayer: true,
      life: ZENITH_BLADE_LIFE,
      kind: 'zenith_blade',
      color,
    });
    state.nextEntityId += 1;
    spawned += 1;

    if (Array.isArray(state.particles)) {
      state.particles.push({
        x: centerX + cosA * 14,
        y: centerY + sinA * 14,
        vx: cosA * 95 + (i - 1) * 28,
        vy: sinA * 95 - 18,
        color,
        size: 3,
        life: 0.24,
        maxLife: 0.24,
        gravity: 0,
      });
    }
  }

  return spawned;
}

// ============================================================================
// 3. Solar Wings Rendering
// ============================================================================

/**
 * Draws the blazing Solar Wings with layered crimson, molten-orange, and bright-gold
 * flame feathers, vigorous solar flapping aura during flight, and a 3.2s orange-gold
 * flight energy bar beneath the player's feet.
 */
export function drawSolarWings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  player: PlayerState,
  now: number,
): void {
  // Fishron Wings share this wing entry point but get a dedicated sea-green
  // dragon-fin treatment. Solar Wings keep priority when both are equipped.
  if (
    hasAccessory(player, 'fishron_wings') &&
    !hasAccessory(player, 'solar_wings')
  ) {
    drawFishronWings(ctx, cx, cy, player, now);
    return;
  }

  const t = now * 0.001;
  const flying = player.isGliding === true && !player.onGround;
  const airborne = !player.onGround;
  const flap = flying
    ? Math.sin(now * 0.036) * 0.68
    : airborne
      ? 0.22 + Math.sin(now * 0.012) * 0.08
      : -0.3 + Math.sin(now * 0.006) * 0.05;
  const spread = flying ? 1.32 : airborne ? 1.06 : 0.78;
  const flamePulse = 0.9 + 0.14 * Math.sin(t * 16);

  ctx.save();

  // Fiery golden-red corona aura when actively flying
  if (flying) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawRadialGlow(
      ctx,
      cx,
      cy,
      30 * flamePulse,
      'rgba(254, 240, 138, 0.52)',
      'rgba(249, 115, 22, 0.34)',
      'rgba(185, 28, 28, 0)',
      0.44,
    );
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.38 + 0.22 * Math.sin(t * 20)).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 20 + 4 * Math.sin(t * 18), 0, TAU);
    ctx.stroke();

    // Flickering solar embers trailing downward during flight
    for (let i = 0; i < 4; i += 1) {
      const phase = (t * 3.4 + i * 0.25) % 1;
      const ex = cx + Math.sin(t * 9 + i * 2.1) * 14;
      const ey = cy + 4 + phase * 18;
      const alpha = Math.sin(phase * Math.PI);
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(254, 240, 138, ${(alpha * 0.9).toFixed(3)})`
          : `rgba(249, 115, 22, ${(alpha * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, Math.max(0.7, 2.2 * (1 - phase * 0.5)), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx - player.facing * 2, cy);
    ctx.scale(side, 1);
    ctx.rotate(flap);

    // Layer 1: Additive scorching outer solar halo
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const haloGrad = ctx.createLinearGradient(0, -14 * spread, 20 * spread, 8 * spread);
    haloGrad.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    haloGrad.addColorStop(0.5, 'rgba(249, 115, 22, 0.45)');
    haloGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(12 * spread, -19 * spread * flamePulse, 23 * spread, -8 * spread);
    ctx.quadraticCurveTo(18 * spread, 8 * spread, 2, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Layer 2: Deep crimson outer flame pinions
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.quadraticCurveTo(11 * spread, -16 * spread, 20 * spread, -8 * spread);
    ctx.lineTo(17 * spread, -3 * spread);
    ctx.lineTo(21 * spread, -1 * spread);
    ctx.quadraticCurveTo(15 * spread, 7 * spread, 2, 8);
    ctx.closePath();
    ctx.fill();

    // Layer 3: Molten orange mid-feathers
    const midGrad = ctx.createLinearGradient(2, -10 * spread, 18 * spread, 4 * spread);
    midGrad.addColorStop(0, '#f97316');
    midGrad.addColorStop(0.65, '#fb923c');
    midGrad.addColorStop(1, '#dc2626');
    ctx.fillStyle = midGrad;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.quadraticCurveTo(10 * spread, -13 * spread, 17.5 * spread, -6 * spread);
    ctx.lineTo(14.5 * spread, -1.5 * spread);
    ctx.lineTo(17 * spread, 1.5 * spread);
    ctx.quadraticCurveTo(12 * spread, 5.5 * spread, 2, 6);
    ctx.closePath();
    ctx.fill();

    // Layer 4: Radiant bright-gold inner plumes & incandescent white ridge
    const goldGrad = ctx.createLinearGradient(2, -7 * spread, 13 * spread, 2 * spread);
    goldGrad.addColorStop(0, '#fffbeb');
    goldGrad.addColorStop(0.4, '#fef08a');
    goldGrad.addColorStop(1, '#facc15');
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.quadraticCurveTo(8.5 * spread, -9 * spread, 13.5 * spread, -4 * spread);
    ctx.quadraticCurveTo(10 * spread, 2.5 * spread, 2, 4);
    ctx.closePath();
    ctx.fill();

    // Feather rib accents
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(2, -0.5);
    ctx.quadraticCurveTo(8 * spread, -7 * spread, 14 * spread, -5 * spread);
    ctx.stroke();

    ctx.restore();
  }

  // 3.2s orange-gold flight energy bar beneath the player's feet while airborne & draining
  const remaining = player.wingFlightTime ?? SOLAR_WING_FLIGHT_TIME;
  if (airborne && remaining < SOLAR_WING_FLIGHT_TIME - 0.01) {
    const ratio = clamp01(remaining / SOLAR_WING_FLIGHT_TIME);
    const bw = 28;
    const bx = Math.round(cx - bw / 2);
    const by = Math.round(cy + 20);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 4);

    const fillW = Math.max(0, Math.round(bw * ratio));
    if (fillW > 0) {
      if (ratio > 0.25) {
        const barGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
        barGrad.addColorStop(0, '#f97316');
        barGrad.addColorStop(0.55, '#facc15');
        barGrad.addColorStop(1, '#fef08a');
        ctx.fillStyle = barGrad;
      } else {
        ctx.fillStyle = '#ef4444';
      }
      ctx.fillRect(bx, by, fillW, 2);
    }
  }

  ctx.restore();
}

/**
 * Draws Duke Fishron's sea-green dragon-fin wings. Used in place of the solar
 * wing art when the player has `fishron_wings` equipped (Solar Wings win when
 * both accessories are present). Mirrors the flapping and energy-bar language
 * of {@link drawSolarWings} with a cold abyssal palette.
 */
export function drawFishronWings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  player: PlayerState,
  now: number,
): void {
  const t = now * 0.001;
  const flying = player.isGliding === true && !player.onGround;
  const airborne = !player.onGround;
  const flap = flying
    ? Math.sin(now * 0.034) * 0.62
    : airborne
      ? 0.2 + Math.sin(now * 0.011) * 0.08
      : -0.28 + Math.sin(now * 0.006) * 0.05;
  const spread = flying ? 1.3 : airborne ? 1.04 : 0.78;
  const pulse = 0.9 + 0.14 * Math.sin(t * 12);

  ctx.save();

  // Abyssal teal corona while actively flying, plus trailing sea bubbles.
  if (flying) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawRadialGlow(
      ctx,
      cx,
      cy,
      30 * pulse,
      'rgba(165, 243, 252, 0.48)',
      'rgba(20, 184, 166, 0.32)',
      'rgba(6, 78, 59, 0)',
      0.44,
    );
    ctx.strokeStyle = `rgba(103, 232, 249, ${(0.34 + 0.2 * Math.sin(t * 16)).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 19 + 4 * Math.sin(t * 14), 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 5; i += 1) {
      const phase = (t * 2.8 + i * 0.21) % 1;
      const bx = cx + Math.sin(t * 7 + i * 2.3) * 15;
      const by = cy + 5 + phase * 19;
      const alpha = Math.sin(phase * Math.PI);
      ctx.strokeStyle = `rgba(186, 230, 253, ${(alpha * 0.8).toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(0.6, 2.1 * (1 - phase * 0.6)), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx - player.facing * 2, cy);
    ctx.scale(side, 1);
    ctx.rotate(flap);

    // Layer 1: additive cold halo around the membranes.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createLinearGradient(0, -14 * spread, 22 * spread, 8 * spread);
    halo.addColorStop(0, 'rgba(165, 243, 252, 0.48)');
    halo.addColorStop(0.5, 'rgba(20, 184, 166, 0.36)');
    halo.addColorStop(1, 'rgba(6, 78, 59, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(12 * spread, -18 * spread * pulse, 24 * spread, -10 * spread);
    ctx.quadraticCurveTo(17 * spread, 8 * spread, 2, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Layer 2: dark abyssal fin outline with scalloped trailing edge.
    ctx.fillStyle = '#064e3b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(8 * spread, -16 * spread, 22 * spread, -10 * spread);
    ctx.lineTo(18 * spread, -3 * spread);
    ctx.lineTo(21.5 * spread, 0);
    ctx.lineTo(16 * spread, 2 * spread);
    ctx.lineTo(18 * spread, 5 * spread);
    ctx.lineTo(11 * spread, 5 * spread);
    ctx.lineTo(12 * spread, 8 * spread);
    ctx.quadraticCurveTo(5 * spread, 4.5 * spread, 0, 4);
    ctx.closePath();
    ctx.fill();

    // Layer 3: teal membrane panes.
    const membrane = ctx.createLinearGradient(2, -9 * spread, 18 * spread, 5 * spread);
    membrane.addColorStop(0, '#0f766e');
    membrane.addColorStop(0.55, '#14b8a6');
    membrane.addColorStop(1, '#0e7490');
    ctx.fillStyle = membrane;
    ctx.beginPath();
    ctx.moveTo(1, 0.5);
    ctx.quadraticCurveTo(8 * spread, -13.5 * spread, 19 * spread, -8.5 * spread);
    ctx.lineTo(16 * spread, -2.5 * spread);
    ctx.lineTo(19 * spread, 0);
    ctx.lineTo(14 * spread, 2 * spread);
    ctx.lineTo(15.5 * spread, 4.6 * spread);
    ctx.lineTo(9.5 * spread, 4.4 * spread);
    ctx.quadraticCurveTo(4 * spread, 3 * spread, 1, 3);
    ctx.closePath();
    ctx.fill();

    // Layer 4: emerald leading edge and pale cyan dragon-fin rays.
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.quadraticCurveTo(9 * spread, -13 * spread, 19 * spread, -8.5 * spread);
    ctx.lineTo(18 * spread, -6.5 * spread);
    ctx.quadraticCurveTo(9 * spread, -9.5 * spread, 2, 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.82)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1, 0.5);
    ctx.lineTo(17 * spread, -8 * spread);
    ctx.moveTo(2, 2);
    ctx.lineTo(16 * spread, -2.5 * spread);
    ctx.moveTo(3, 3.2);
    ctx.lineTo(14 * spread, 2 * spread);
    ctx.stroke();

    // Layer 5: cyan bioluminescent glints along the rim.
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(6 * spread, -7.5 * spread, 1.4, 1.4);
    ctx.fillRect(11 * spread, -5.4 * spread, 1.4, 1.4);
    ctx.fillRect(15 * spread, -3 * spread, 1.2, 1.2);
    ctx.fillStyle = '#ecfeff';
    ctx.fillRect(19 * spread, -8.6 * spread, 1.2, 1.2);
    ctx.fillRect(2, 0, 1.2, 1.2);

    ctx.restore();
  }

  // 3.2s sea-green flight energy bar beneath the player's feet while draining.
  const remaining = player.wingFlightTime ?? FISHRON_WING_FLIGHT_TIME;
  if (airborne && remaining < FISHRON_WING_FLIGHT_TIME - 0.01) {
    const ratio = clamp01(remaining / FISHRON_WING_FLIGHT_TIME);
    const bw = 28;
    const bx = Math.round(cx - bw / 2);
    const by = Math.round(cy + 20);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 4);

    const fillW = Math.max(0, Math.round(bw * ratio));
    if (fillW > 0) {
      if (ratio > 0.25) {
        const barGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
        barGrad.addColorStop(0, '#0f766e');
        barGrad.addColorStop(0.55, '#14b8a6');
        barGrad.addColorStop(1, '#a5f3fc');
        ctx.fillStyle = barGrad;
      } else {
        ctx.fillStyle = '#ef4444';
      }
      ctx.fillRect(bx, by, fillW, 2);
    }
  }

  ctx.restore();
}

// ============================================================================
// 4. Zenith Held Aura & Grand Swing Arc
// ============================================================================

/**
 * Draws the permanent rainbow-celestial aura around the held Zenith sword:
 * pulsing emerald / sacred-gold / cosmic-violet glow layers + dual rotating cross stars.
 */
export function drawZenithHeldAura(
  ctx: CanvasRenderingContext2D,
  size: number,
  now: number,
): void {
  const t = now * 0.001;
  const midY = -size * 0.52;
  const tipY = -size * 0.88;
  const breathe = 0.9 + 0.16 * Math.sin(t * 5.2);

  // Smooth tricolor cycling weights: emerald, gold, violet
  const emeraldPhase = 0.5 + 0.5 * Math.sin(t * 3.4);
  const goldPhase = 0.5 + 0.5 * Math.sin(t * 3.4 + (TAU / 3));
  const violetPhase = 0.5 + 0.5 * Math.sin(t * 3.4 + (2 * TAU) / 3);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Layered tricolor rainbow bloom
  drawRadialGlow(
    ctx,
    0,
    midY,
    size * 1.18 * breathe,
    `rgba(236, 253, 245, ${(0.46 + 0.18 * emeraldPhase).toFixed(3)})`,
    `rgba(16, 185, 129, ${(0.24 + 0.18 * emeraldPhase).toFixed(3)})`,
    'rgba(6, 78, 59, 0)',
    0.45,
  );
  drawRadialGlow(
    ctx,
    Math.cos(t * 2.4) * size * 0.12,
    midY - size * 0.08,
    size * 1.02 * breathe,
    `rgba(254, 249, 195, ${(0.36 + 0.18 * goldPhase).toFixed(3)})`,
    `rgba(250, 204, 21, ${(0.2 + 0.16 * goldPhase).toFixed(3)})`,
    'rgba(217, 119, 6, 0)',
    0.42,
  );
  drawRadialGlow(
    ctx,
    -Math.cos(t * 2.4) * size * 0.12,
    midY + size * 0.08,
    size * 1.04 * breathe,
    `rgba(243, 232, 255, ${(0.34 + 0.18 * violetPhase).toFixed(3)})`,
    `rgba(168, 85, 247, ${(0.22 + 0.18 * violetPhase).toFixed(3)})`,
    'rgba(88, 28, 135, 0)',
    0.46,
  );

  // Intertwined prismatic elliptical orbit rings
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = `rgba(52, 211, 153, ${(0.34 + 0.24 * emeraldPhase).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, midY, size * 0.34 * breathe, size * 0.56 * breathe, 0.22, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = `rgba(192, 132, 252, ${(0.32 + 0.24 * violetPhase).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, midY, size * 0.34 * breathe, size * 0.56 * breathe, -0.22, 0, TAU);
  ctx.stroke();

  // Dual counter-rotating celestial cross stars near blade tip
  const starR = (4.4 + 1.2 * Math.sin(t * 7.2)) * (size / 26);
  drawCrossStar(
    ctx,
    size * 0.06,
    tipY,
    starR * 1.65,
    starR * 0.2,
    t * 1.9,
    'rgba(168, 85, 247, 0.62)',
  );
  drawCrossStar(
    ctx,
    size * 0.06,
    tipY,
    starR * 1.35,
    starR * 0.22,
    -t * 2.5 + Math.PI * 0.25,
    'rgba(250, 204, 21, 0.78)',
  );
  drawCrossStar(
    ctx,
    size * 0.06,
    tipY,
    starR,
    starR * 0.25,
    t * 1.9,
    'rgba(236, 253, 245, 0.96)',
  );

  // Second smaller counter-rotating cross star along the mid-blade
  const subStarR = starR * 0.68;
  drawCrossStar(
    ctx,
    -size * 0.12,
    midY + size * 0.06,
    subStarR * 1.35,
    subStarR * 0.2,
    -t * 3.1,
    'rgba(16, 185, 129, 0.76)',
  );
  drawCrossStar(
    ctx,
    -size * 0.12,
    midY + size * 0.06,
    subStarR * 0.85,
    subStarR * 0.22,
    t * 2.4,
    '#ffffff',
  );

  ctx.restore();
}

/**
 * Draws the signature Zenith swing burst: an oversized tricolor (emerald + sacred gold +
 * star-violet) boomerang sword-wheel crescent halo studded with cosmic cross stars.
 */
export function drawZenithSwingArc(
  ctx: CanvasRenderingContext2D,
  size: number,
  progress: number,
  now: number,
): void {
  const p = clamp01(progress);
  const envelope = Math.sin(p * Math.PI);
  if (envelope <= 0.015) {
    return;
  }

  const t = now * 0.001;
  const sweepExpand = 0.14 * envelope;
  const a0 = -Math.PI * (1.05 + sweepExpand);
  const a1 = Math.PI * (0.24 + sweepExpand * 0.5);
  const rOuter = size * 1.62;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = envelope;

  // 1. Outermost cosmic violet boomerang vortex arc
  const violetGrad = createArcTrailGradient(
    ctx,
    0,
    0,
    rOuter * 1.12,
    a0,
    a1,
    'rgba(88, 28, 135, 0)',
    'rgba(168, 85, 247, 0.62)',
    'rgba(233, 213, 255, 0.94)',
  );
  drawCrescentArc(ctx, 0, 0, rOuter * 1.12, size * 0.68, a0, a1, violetGrad, 24, 0.54);

  // 2. Wide emerald Terra-grade crescent wheel
  const emeraldGrad = createArcTrailGradient(
    ctx,
    0,
    0,
    rOuter * 1.02,
    a0 + 0.06,
    a1,
    'rgba(5, 150, 105, 0)',
    'rgba(16, 185, 129, 0.82)',
    'rgba(167, 243, 208, 0.98)',
  );
  drawCrescentArc(ctx, 0, 0, rOuter * 1.02, size * 0.46, a0 + 0.06, a1, emeraldGrad, 22, 0.62);

  // 3. Sacred golden Excalibur inner ribbon
  const goldGrad = createArcTrailGradient(
    ctx,
    0,
    0,
    rOuter * 0.93,
    a0 + 0.14,
    a1,
    'rgba(217, 119, 6, 0)',
    'rgba(250, 204, 21, 0.88)',
    'rgba(255, 251, 235, 0.98)',
  );
  drawCrescentArc(ctx, 0, 0, rOuter * 0.93, size * 0.28, a0 + 0.14, a1, goldGrad, 20, 0.68);

  // 4. Incandescent pure-white leading razor edge
  const coreGrad = createArcTrailGradient(
    ctx,
    0,
    0,
    rOuter * 0.96,
    a0 + 0.24,
    a1,
    'rgba(255, 255, 255, 0)',
    'rgba(236, 253, 245, 0.94)',
    '#ffffff',
  );
  drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.12, a0 + 0.24, a1, coreGrad, 18, 0.76);

  // 5. Inner counter-spinning prismatic ring
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.56)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, rOuter * 0.64, a0 + 0.25, a1 - 0.12);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(192, 132, 252, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, rOuter * 1.18, a0 + 0.18, a1 - 0.08);
  ctx.stroke();

  // 6. Spectral boomerang blade silhouettes sweeping inside the wheel
  const ghostColors = ['#10b981', '#facc15', '#a855f7'];
  for (let i = 0; i < 3; i += 1) {
    const frac = 0.22 + i * 0.28 + p * 0.12;
    const ang = a0 + (a1 - a0) * clamp01(frac);
    const gx = Math.cos(ang) * rOuter * (0.82 + i * 0.08);
    const gy = Math.sin(ang) * rOuter * (0.82 + i * 0.08);
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(ang + Math.PI * 0.5);
    ctx.fillStyle = hexToRgba(ghostColors[i], 0.76 * envelope);
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-2, -3);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-2, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 7. Scattering starfield sparkles across the entire swing arc
  const starPalette = ['#10b981', '#facc15', '#c084fc', '#ffffff'];
  for (let i = 0; i < 9; i += 1) {
    const frac = 0.08 + i * 0.105;
    const ang = a0 + (a1 - a0) * frac;
    const sr = rOuter * (0.76 + (i % 3) * 0.18);
    const sx = Math.cos(ang) * sr;
    const sy = Math.sin(ang) * sr;
    const starR = (3.4 + (i % 3) * 1.3) * envelope;
    const color = starPalette[i % starPalette.length];
    drawCrossStar(ctx, sx, sy, starR * 1.3, starR * 0.22, t * 4.2 + i, color);
    drawCrossStar(ctx, sx, sy, starR * 0.72, starR * 0.2, -t * 3.5 + i, '#ffffff');
  }

  ctx.restore();
}

// ============================================================================
// 5. Celestial & Zenith Projectile Renderers
// ============================================================================

function drawZenithBladeProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const themeColor =
    projectile.color ??
    ZENITH_BLADE_COLORS[Math.abs(projectile.id) % ZENITH_BLADE_COLORS.length];
  const spin = t * 18 + projectile.id * 1.37;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // 1. Long rainbow / theme-colored boomerang light ribbon aligned with flight path
  ctx.save();
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Broad theme-colored energy glow
  drawRadialGlow(
    ctx,
    0,
    0,
    24,
    'rgba(255, 255, 255, 0.72)',
    hexToRgba(themeColor, 0.45),
    hexToRgba(themeColor, 0),
    0.42,
  );

  // Outer prismatic ribbon trail (violet -> emerald -> theme -> white)
  const ribbonGrad = ctx.createLinearGradient(-46, 0, 12, 0);
  ribbonGrad.addColorStop(0, 'rgba(168, 85, 247, 0)');
  ribbonGrad.addColorStop(0.28, 'rgba(16, 185, 129, 0.44)');
  ribbonGrad.addColorStop(0.62, hexToRgba(themeColor, 0.82));
  ribbonGrad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
  ctx.fillStyle = ribbonGrad;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.quadraticCurveTo(-18, -9.5, 10, -2.2);
  ctx.lineTo(13, 0);
  ctx.lineTo(10, 2.2);
  ctx.quadraticCurveTo(-18, 9.5, -46, 0);
  ctx.closePath();
  ctx.fill();

  // Secondary golden-white boomerang arc streak
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.76)';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(-8, 0, 15, -Math.PI * 0.48, Math.PI * 0.48);
  ctx.stroke();

  // Trailing cosmic cross stars
  drawCrossStar(ctx, -20, -5, 3.6, 0.85, t * 6 + projectile.id, themeColor);
  drawCrossStar(ctx, -31, 4, 3.0, 0.75, -t * 5 + projectile.id, '#fef08a');
  ctx.restore();

  // 2. Spinning legendary sword phantom silhouette
  ctx.save();
  ctx.rotate(spin);

  // Soft blade aura
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = hexToRgba(themeColor, 0.42);
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-4, -5.2);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-4, 5.2);
  ctx.closePath();
  ctx.fill();

  // Crisp sword blade body
  ctx.globalCompositeOperation = 'source-over';
  const bladeGrad = ctx.createLinearGradient(-6, 0, 15, 0);
  bladeGrad.addColorStop(0, themeColor);
  bladeGrad.addColorStop(0.75, '#ffffff');
  bladeGrad.addColorStop(1, themeColor);
  ctx.fillStyle = bladeGrad;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(10, -3.2);
  ctx.lineTo(-5, -2.6);
  ctx.lineTo(-5, 2.6);
  ctx.lineTo(10, 3.2);
  ctx.closePath();
  ctx.fill();

  // Specular centerline fuller
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(13, 0);
  ctx.stroke();

  // Ornate crossguard & hilt
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-7, -5.5, 2.4, 11);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-12, -1.3, 5, 2.6);
  ctx.fillStyle = themeColor;
  ctx.beginPath();
  ctx.arc(-13, 0, 1.8, 0, TAU);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function drawPhantasmalSphereProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const pulse = 1 + 0.1 * Math.sin(t * 14 + projectile.id * 1.1);
  const spin = t * 4.2 + projectile.id;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Outer cyan-teal abyssal electrical halo
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    24 * pulse,
    'rgba(224, 255, 250, 0.85)',
    'rgba(45, 212, 191, 0.48)',
    'rgba(13, 148, 136, 0)',
    0.42,
  );

  // Orbiting crackling phantasmal lightning rings
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 13.5 * pulse, spin, spin + Math.PI * 1.35);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(94, 234, 212, 0.56)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 16.5 * pulse, -spin * 1.2, -spin * 1.2 + Math.PI * 1.1);
  ctx.stroke();

  // Luminous cyan-white abyssal energy orb
  ctx.globalCompositeOperation = 'source-over';
  const orbGrad = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 0, 10.5 * pulse);
  orbGrad.addColorStop(0, '#f0fdfa');
  orbGrad.addColorStop(0.45, '#5eead4');
  orbGrad.addColorStop(0.82, '#0d9488');
  orbGrad.addColorStop(1, '#115e59');
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 10.2 * pulse, 0, TAU);
  ctx.fill();

  // Deep eldritch true-eye core in the center
  ctx.fillStyle = '#042f2e';
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.4, 3.6, 0, 0, TAU);
  ctx.fill();

  // Glowing cyan iris ring + vertical eldritch slit pupil
  ctx.fillStyle = '#2dd4bf';
  ctx.beginPath();
  ctx.arc(0, 0, 2.7, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.95, 2.5, 0, 0, TAU);
  ctx.fill();

  // Crisp specular eye glint
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-1.4, -1.2, 1.0, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawPhantasmalBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const shimmer = 0.88 + 0.14 * Math.sin(t * 24 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Additive cyan-white energy wake & bloom
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    2,
    0,
    15 * shimmer,
    'rgba(240, 253, 250, 0.82)',
    'rgba(45, 212, 191, 0.42)',
    'rgba(15, 118, 110, 0)',
    0.4,
  );

  // Sharp tapered phantasmal trail
  const trailGrad = ctx.createLinearGradient(-34, 0, 10, 0);
  trailGrad.addColorStop(0, 'rgba(13, 148, 136, 0)');
  trailGrad.addColorStop(0.5, 'rgba(45, 212, 191, 0.65)');
  trailGrad.addColorStop(1, 'rgba(240, 253, 250, 0.96)');
  ctx.fillStyle = trailGrad;
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.lineTo(-4, -4.2 * shimmer);
  ctx.lineTo(13, 0);
  ctx.lineTo(-4, 4.2 * shimmer);
  ctx.closePath();
  ctx.fill();

  // Razor-sharp cyan-white needle bolt core
  ctx.fillStyle = '#ccfbf1';
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(3, -3.2);
  ctx.lineTo(-10, 0);
  ctx.lineTo(3, 3.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(3, -1.4);
  ctx.lineTo(-7, 0);
  ctx.lineTo(3, 1.4);
  ctx.closePath();
  ctx.fill();

  // Flanking arcane glints
  drawCrossStar(ctx, -14, -2.5, 2.4, 0.6, t * 8 + projectile.id, '#99f6e4');
  drawCrossStar(ctx, -22, 2.2, 1.9, 0.5, -t * 7 + projectile.id, '#ffffff');

  ctx.restore();
}

/**
 * Renders the three v0.7.0 celestial/Zenith projectiles.
 * Returns true if the projectile kind was handled, false otherwise.
 */
export function drawCelestialProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): boolean {
  switch (projectile.kind) {
    case 'zenith_blade':
      drawZenithBladeProjectile(ctx, projectile, now);
      return true;
    case 'phantasmal_sphere':
      drawPhantasmalSphereProjectile(ctx, projectile, now);
      return true;
    case 'phantasmal_bolt':
      drawPhantasmalBoltProjectile(ctx, projectile, now);
      return true;
    default:
      return false;
  }
}
