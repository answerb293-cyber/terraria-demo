import type { ItemId, Particle, ProjectileEntity } from '../types';
import {
  drawCelestialProjectile,
  drawZenithHeldAura,
  drawZenithSwingArc,
} from './ZenithVfx';

const TAU = Math.PI * 2;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Draws a crisp 4-point cross star (holy/celestial sparkle) centered at (x, y).
 */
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

/**
 * Draws a crisp five-point star (used by the Starfury falling-star projectile).
 */
function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  outerR: number,
  innerR: number,
  rotation: number,
  fillStyle: string | CanvasGradient,
): void {
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rotation - Math.PI * 0.5 + (i * Math.PI) / 5;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws a filled, needle-tapered crescent slash arc around (cx, cy).
 * Thickness peaks toward the leading edge (endAngle) and tapers smoothly to
 * zero at both tips so the slash feels sharp and layered rather than blunt.
 */
function drawCrescentArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  maxThickness: number,
  startAngle: number,
  endAngle: number,
  fillStyle: string | CanvasGradient,
  segments = 16,
  leadBias = 0.58,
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

/**
 * Creates a linear gradient spanning from the trailing tip (startAngle) to the
 * leading blade tip (endAngle) of a crescent arc.
 */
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
  grad.addColorStop(0.52, midColor);
  grad.addColorStop(1, headColor);
  return grad;
}

/**
 * Draws a jagged crackling lightning filament along a circular arc.
 */
function drawArcLightning(
  ctx: CanvasRenderingContext2D,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments: number,
  jitter: number,
  seed: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  const span = endAngle - startAngle;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = startAngle + span * t;
    const edgeFade = Math.sin(t * Math.PI);
    const offset =
      i === 0 || i === segments
        ? 0
        : (hash01(seed + i * 7.31) * 2 - 1) * jitter * edgeFade;
    const r = radius + offset;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.stroke();
}

/**
 * Draws a radial glow disc centered at (x, y).
 */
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

// ============================================================================
// 1. Held Weapon Breathing Aura & Micro-Sparkles
// ============================================================================

export function drawHeldWeaponAura(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId,
  size: number,
  now: number,
): void {
  const t = now * 0.001;
  const midY = -size * 0.52;
  const tipY = -size * 0.86;

  switch (itemId) {
    case 'zenith': {
      drawZenithHeldAura(ctx, size, now);
      return;
    }
    case 'seedler':
    case 'terra_blade': {
      const breathe = 0.9 + 0.14 * Math.sin(t * 4.8);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 1.05 * breathe,
        'rgba(209, 250, 229, 0.58)',
        'rgba(16, 185, 129, 0.34)',
        'rgba(6, 95, 70, 0)',
        0.48,
      );
      ctx.strokeStyle = `rgba(110, 231, 183, ${(0.38 + 0.2 * Math.sin(t * 5.8)).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.3 * breathe, size * 0.5 * breathe, 0, 0, TAU);
      ctx.stroke();
      const starR = (3.8 + 1.0 * Math.sin(t * 6.8)) * (size / 24);
      drawCrossStar(ctx, size * 0.08, tipY, starR, starR * 0.24, t * 1.5, 'rgba(236, 253, 245, 0.95)');
      drawCrossStar(ctx, size * 0.08, tipY, starR * 1.55, starR * 0.16, t * 1.5, 'rgba(52, 211, 153, 0.58)');
      ctx.restore();
      return;
    }
    case 'excalibur': {
      const breathe = 0.88 + 0.14 * Math.sin(t * 4.2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Warm holy golden aura enveloping the blade
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.95 * breathe,
        'rgba(255, 251, 224, 0.52)',
        'rgba(250, 204, 21, 0.28)',
        'rgba(217, 119, 6, 0)',
        0.42,
      );

      // Elongated sacred golden halo ring around blade center
      ctx.strokeStyle = `rgba(254, 240, 138, ${(0.34 + 0.18 * Math.sin(t * 5.2)).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.28 * breathe, size * 0.46 * breathe, 0, 0, TAU);
      ctx.stroke();

      // Gently rotating holy cross star near blade tip
      const starR = (3.4 + 0.9 * Math.sin(t * 6.4)) * (size / 24);
      drawCrossStar(
        ctx,
        size * 0.08,
        tipY + 1,
        starR,
        starR * 0.24,
        t * 1.35,
        'rgba(255, 255, 245, 0.92)',
      );
      drawCrossStar(
        ctx,
        size * 0.08,
        tipY + 1,
        starR * 1.45,
        starR * 0.16,
        t * 1.35,
        'rgba(253, 224, 71, 0.5)',
      );

      // Subtle orbiting golden holy motes
      for (let i = 0; i < 2; i += 1) {
        const phase = t * 2.6 + i * Math.PI;
        const mx = Math.cos(phase) * size * 0.28;
        const my = midY + Math.sin(phase * 1.3) * size * 0.34;
        const sparkle = 0.5 + 0.5 * Math.sin(t * 8.5 + i * 2.3);
        drawCrossStar(
          ctx,
          mx,
          my,
          2.2 * sparkle,
          0.55 * sparkle,
          -t * 1.8 + i,
          'rgba(254, 249, 195, 0.85)',
        );
      }
      ctx.restore();
      return;
    }

    case 'mythril_sword':
    case 'mythril_pickaxe': {
      const pulse = 0.86 + 0.14 * Math.sin(t * 4.8);
      const isSword = itemId === 'mythril_sword';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      drawRadialGlow(
        ctx,
        0,
        isSword ? midY : tipY * 0.88,
        size * (isSword ? 0.8 : 0.72) * pulse,
        'rgba(209, 250, 229, 0.44)',
        'rgba(16, 185, 129, 0.24)',
        'rgba(4, 120, 87, 0)',
        0.44,
      );

      // Crystalline shimmer traveling along the mythril edge
      const glide = (t * 0.85) % 1;
      const glintY = -size * (0.25 + glide * 0.65);
      const glintAlpha = Math.sin(glide * Math.PI);
      if (glintAlpha > 0.05) {
        drawCrossStar(
          ctx,
          isSword ? 1 : size * 0.12,
          glintY,
          3.1 * glintAlpha,
          0.75 * glintAlpha,
          Math.PI * 0.25,
          `rgba(236, 253, 245, ${(glintAlpha * 0.9).toFixed(3)})`,
        );
      }

      // Secondary jade diamond facet sparkle
      const twinkle = 0.45 + 0.55 * Math.sin(t * 6.8 + 1.4);
      drawCrossStar(
        ctx,
        -size * 0.16,
        tipY * 0.85,
        2.3 * twinkle,
        0.65 * twinkle,
        t * 0.9,
        'rgba(110, 231, 183, 0.82)',
      );
      ctx.restore();
      return;
    }

    case 'molten_sword':
    case 'molten_bow': {
      const flicker = 0.86 + 0.16 * Math.sin(t * 9.2) + 0.06 * Math.sin(t * 17.5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Searing lava-gold to crimson heat bloom
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.92 * flicker,
        'rgba(254, 240, 138, 0.48)',
        'rgba(249, 115, 22, 0.3)',
        'rgba(185, 28, 28, 0)',
        0.42,
      );

      // Tiny rising molten embers dancing around the heated weapon
      const emberCount = itemId === 'molten_sword' ? 3 : 2;
      for (let i = 0; i < emberCount; i += 1) {
        const life = (t * 1.15 + i * 0.37) % 1;
        const ex = Math.sin(t * 5.2 + i * 2.7) * size * 0.24;
        const ey = -size * (0.22 + life * 0.78);
        const alpha = Math.sin(life * Math.PI);
        const r = (1.5 - life * 0.7) * (0.85 + 0.3 * alpha);
        ctx.fillStyle =
          life < 0.45
            ? `rgba(254, 240, 138, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(251, 146, 60, ${(alpha * 0.82).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(0.5, r), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    case 'demonite_sword':
    case 'demonite_bow':
    case 'demonite_pickaxe':
    case 'star_staff': {
      const pulse = 0.84 + 0.16 * Math.sin(t * 5.4);
      const isStaff = itemId === 'star_staff';
      const anchorY = isStaff ? tipY : midY;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Shadow-violet arcane aura
      drawRadialGlow(
        ctx,
        0,
        anchorY,
        size * (isStaff ? 0.82 : 0.88) * pulse,
        'rgba(233, 213, 255, 0.44)',
        'rgba(147, 51, 234, 0.27)',
        'rgba(88, 28, 135, 0)',
        0.46,
      );

      // Orbiting dark-purple miasma wisps
      for (let i = 0; i < 2; i += 1) {
        const orbit = t * 3.1 + i * Math.PI;
        const wx = Math.cos(orbit) * size * 0.25;
        const wy = anchorY + Math.sin(orbit) * size * (isStaff ? 0.18 : 0.32);
        const wispR = 1.6 + 0.6 * Math.sin(t * 7.5 + i);
        ctx.fillStyle = 'rgba(192, 132, 252, 0.72)';
        ctx.beginPath();
        ctx.arc(wx, wy, wispR, 0, TAU);
        ctx.fill();
      }

      if (isStaff) {
        // Astral star-core twinkle at the staff finial
        const starR = 3.2 + 0.8 * Math.sin(t * 7.2);
        drawCrossStar(
          ctx,
          0,
          tipY,
          starR,
          starR * 0.26,
          t * 1.9,
          'rgba(254, 240, 138, 0.9)',
        );
      }
      ctx.restore();
      return;
    }

    case 'muramasa': {
      const chill = 0.88 + 0.12 * Math.sin(t * 6.5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Cold cobalt katana frost-gleam
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.82 * chill,
        'rgba(224, 242, 254, 0.42)',
        'rgba(14, 165, 233, 0.24)',
        'rgba(3, 105, 161, 0)',
        0.42,
      );

      // Fast traveling cold-blade glint sweeping up to the tip
      const sweep = (t * 1.4) % 1;
      const sy = -size * (0.18 + sweep * 0.74);
      const sa = Math.sin(sweep * Math.PI);
      if (sa > 0.05) {
        ctx.strokeStyle = `rgba(224, 242, 254, ${(sa * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-2.4, sy + 2.2);
        ctx.lineTo(2.4, sy - 2.2);
        ctx.stroke();
      }

      // Sharp icy gleam pinned at the katana kissaki (tip)
      const tipSpark = 0.55 + 0.45 * Math.sin(t * 10.2);
      drawCrossStar(
        ctx,
        size * 0.06,
        tipY,
        3.0 * tipSpark,
        0.55 * tipSpark,
        0,
        'rgba(186, 230, 253, 0.92)',
      );
      ctx.restore();
      return;
    }

    case 'ice_blade': {
      const chill = 0.86 + 0.14 * Math.sin(t * 5.6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Chilly cyan-white frost halo wrapped around the crystalline blade.
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.92 * chill,
        'rgba(240, 249, 255, 0.52)',
        'rgba(56, 189, 248, 0.3)',
        'rgba(2, 132, 199, 0)',
        0.44,
      );

      // Slow crystalline ring breathing around the blade.
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.32 + 0.2 * Math.sin(t * 4.4)).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.26 * chill, size * 0.44 * chill, 0, 0, TAU);
      ctx.stroke();

      // Rotating six-pointed ice star glint near the tip.
      const starR = (4.0 + 0.9 * Math.sin(t * 6.2)) * (size / 24);
      for (let i = 0; i < 3; i += 1) {
        const rot = t * 1.25 + (i * Math.PI) / 3;
        drawCrossStar(
          ctx,
          size * 0.07,
          tipY,
          i === 0 ? starR : starR * 0.72,
          starR * 0.16,
          rot,
          i === 0 ? 'rgba(255, 255, 255, 0.95)' : 'rgba(125, 211, 252, 0.72)',
        );
      }

      // Drifting frost shards orbiting the blade.
      for (let i = 0; i < 3; i += 1) {
        const phase = t * 2.2 + (i * TAU) / 3;
        const fx = Math.cos(phase) * size * 0.24;
        const fy = midY + Math.sin(phase * 1.4) * size * 0.32;
        const fleck = 0.45 + 0.55 * Math.sin(t * 7.8 + i * 2.1);
        drawCrossStar(
          ctx,
          fx,
          fy,
          2.1 * fleck,
          0.5 * fleck,
          -t * 1.6 + i,
          'rgba(224, 242, 254, 0.88)',
        );
      }
      ctx.restore();
      return;
    }

    case 'blade_of_grass': {
      const breathe = 0.88 + 0.15 * Math.sin(t * 4.4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Lush emerald-lime jungle spore aura.
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 1.02 * breathe,
        'rgba(236, 252, 203, 0.54)',
        'rgba(74, 222, 128, 0.32)',
        'rgba(21, 128, 61, 0)',
        0.46,
      );

      ctx.strokeStyle = `rgba(190, 242, 100, ${(0.3 + 0.18 * Math.sin(t * 5.2)).toFixed(3)})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.3 * breathe, size * 0.48 * breathe, 0, 0, TAU);
      ctx.stroke();

      // Leaf motes drifting upward through the aura.
      for (let i = 0; i < 4; i += 1) {
        const life = (t * 0.42 + i * 0.26) % 1;
        const lx = Math.sin(t * 2.4 + i * 1.9) * size * 0.28;
        const ly = -size * (0.15 + life * 0.8);
        const alpha = Math.sin(life * Math.PI);
        const r = (2.6 - life * 0.8) * (size / 24);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(t * 1.6 + i * 0.9);
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(132, 204, 22, ${(alpha * 0.82).toFixed(3)})`
            : `rgba(190, 242, 100, ${(alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(0.7, r), Math.max(0.4, r * 0.42), 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Glowing jungle-leaf aura star near the blade tip.
      const starR = (3.3 + 0.9 * Math.sin(t * 6.4)) * (size / 24);
      drawCrossStar(
        ctx,
        size * 0.06,
        tipY,
        starR * 1.35,
        starR * 0.18,
        t * 1.2,
        'rgba(74, 222, 128, 0.6)',
      );
      drawCrossStar(
        ctx,
        size * 0.06,
        tipY,
        starR,
        starR * 0.22,
        t * 1.2,
        'rgba(236, 252, 203, 0.95)',
      );
      ctx.restore();
      return;
    }

    case 'vampire_knives': {
      const pulse = 0.82 + 0.18 * Math.sin(t * 5.4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Crimson-ruby mist aura pulsing around the fanned daggers.
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.98 * pulse,
        'rgba(254, 205, 211, 0.52)',
        'rgba(225, 29, 72, 0.3)',
        'rgba(127, 29, 29, 0)',
        0.44,
      );

      // Slow blood-mist bands curling around the blade cluster.
      for (let i = 0; i < 3; i += 1) {
        const phase = t * 1.6 + i * 1.9;
        const bx = Math.sin(phase) * size * 0.14;
        const by = midY + Math.cos(phase * 1.3) * size * 0.3;
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.16 + 0.1 * Math.sin(t * 4.2 + i)).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(bx, by, size * (0.2 + i * 0.04), size * 0.11, phase * 0.35, 0, TAU);
        ctx.stroke();
      }

      // Rising blood motes.
      for (let i = 0; i < 4; i += 1) {
        const life = (t * 0.7 + i * 0.24) % 1;
        const mx = Math.sin(t * 3.4 + i * 2.1) * size * 0.22;
        const my = -size * (0.12 + life * 0.72);
        const alpha = Math.sin(life * Math.PI);
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(251, 113, 133, ${(alpha * 0.86).toFixed(3)})`
            : `rgba(190, 18, 60, ${(alpha * 0.74).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(0.6, 1.7 * alpha), 0, TAU);
        ctx.fill();
      }

      // Sharp ruby glint near the dagger tips.
      const starR = (3.1 + 0.8 * Math.sin(t * 6.8)) * (size / 24);
      drawCrossStar(ctx, size * 0.05, tipY, starR, starR * 0.22, t * 1.4, 'rgba(255, 228, 230, 0.95)');
      drawCrossStar(
        ctx,
        -size * 0.07,
        midY,
        starR * 0.7,
        starR * 0.16,
        -t * 1.1,
        'rgba(244, 63, 94, 0.72)',
      );
      ctx.restore();
      return;
    }

    case 'shadowflame_knife': {
      const flicker = 0.84 + 0.12 * Math.sin(t * 8.6) + 0.05 * Math.sin(t * 17.3);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Vivid violet-magenta shadowflame halo.
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 1.02 * flicker,
        'rgba(245, 208, 254, 0.54)',
        'rgba(168, 85, 247, 0.34)',
        'rgba(59, 7, 100, 0)',
        0.42,
      );

      // Licking shadowflame tongues spiralling up the dagger.
      for (let i = 0; i < 4; i += 1) {
        const phase = t * 1.9 + i * 1.55;
        const fx = Math.sin(phase * 1.3) * size * 0.24;
        const fy = midY + Math.cos(phase) * size * 0.34;
        const h = size * (0.16 + 0.05 * Math.sin(phase * 2.1));
        const flame = ctx.createLinearGradient(fx, fy + h, fx, fy - h);
        flame.addColorStop(0, 'rgba(88, 28, 135, 0)');
        flame.addColorStop(0.5, 'rgba(192, 38, 211, 0.5)');
        flame.addColorStop(1, 'rgba(240, 171, 252, 0.88)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(fx - size * 0.055, fy + h);
        ctx.quadraticCurveTo(fx - size * 0.09, fy, fx + size * 0.02, fy - h);
        ctx.quadraticCurveTo(fx + size * 0.035, fy, fx + size * 0.07, fy + h);
        ctx.closePath();
        ctx.fill();
      }

      // Dark void ring behind the flame shroud.
      ctx.strokeStyle = `rgba(126, 34, 206, ${(0.22 + 0.12 * Math.sin(t * 5.1)).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.29 * flicker, size * 0.46 * flicker, 0, 0, TAU);
      ctx.stroke();

      const starR = (3.4 + 0.9 * Math.sin(t * 7.2)) * (size / 24);
      drawCrossStar(ctx, size * 0.06, tipY, starR, starR * 0.2, t * 1.5, 'rgba(245, 208, 254, 0.94)');
      drawCrossStar(
        ctx,
        -size * 0.06,
        tipY + size * 0.12,
        starR * 1.5,
        starR * 0.14,
        -t * 1.2,
        'rgba(217, 70, 239, 0.62)',
      );
      ctx.restore();
      return;
    }

    case 'influx_waver': {
      const plasma = 0.86 + 0.14 * Math.sin(t * 9.4) + 0.05 * Math.sin(t * 21.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Cyan-gold high-tech plasma aura.
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 1.06 * plasma,
        'rgba(236, 254, 255, 0.5)',
        'rgba(6, 182, 212, 0.32)',
        'rgba(8, 145, 178, 0)',
        0.4,
      );
      drawRadialGlow(
        ctx,
        0,
        midY,
        size * 0.62 * plasma,
        'rgba(254, 240, 138, 0.34)',
        'rgba(250, 204, 21, 0.18)',
        'rgba(161, 98, 7, 0)',
        0.5,
      );

      // Electric plasma containment rings.
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.36 + 0.2 * Math.sin(t * 7.4)).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.3 * plasma, size * 0.48 * plasma, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = `rgba(254, 240, 138, ${(0.24 + 0.14 * Math.sin(t * 8.8 + 1.2)).toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, midY, size * 0.22 * plasma, size * 0.38 * plasma, t * 0.35, 0, TAU);
      ctx.stroke();

      // Crackling electric arcs racing down the blade.
      const fluxTick = Math.floor(now * 0.05);
      for (let i = 0; i < 3; i += 1) {
        const frac = 0.18 + i * 0.27 + (hash01(fluxTick + i * 4.7) - 0.5) * 0.06;
        const ay = tipY + size * 1.02 * frac;
        const wobble = (hash01(fluxTick * 2.1 + i * 9.3) - 0.5) * size * 0.16;
        ctx.strokeStyle = i === 0 ? 'rgba(254, 240, 138, 0.82)' : 'rgba(165, 243, 252, 0.86)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-size * 0.16, ay);
        ctx.lineTo(-size * 0.04 + wobble, ay - size * 0.03);
        ctx.lineTo(size * 0.06, ay + size * 0.02);
        ctx.stroke();
      }

      // Sparkling cyan-gold cross star at the plasma tip.
      const starR = (3.8 + 1.1 * Math.sin(t * 8.2)) * (size / 24);
      drawCrossStar(ctx, size * 0.07, tipY, starR * 1.5, starR * 0.18, t * 1.8, 'rgba(6, 182, 212, 0.55)');
      drawCrossStar(ctx, size * 0.07, tipY, starR, starR * 0.22, t * 1.8, 'rgba(236, 254, 255, 0.96)');
      drawCrossStar(
        ctx,
        -size * 0.09,
        tipY + size * 0.16,
        starR * 0.55,
        starR * 0.12,
        -t,
        'rgba(254, 240, 138, 0.9)',
      );
      ctx.restore();
      return;
    }

    case 'spark_wand': {
      const flicker = 0.82 + 0.2 * Math.sin(t * 13.4) + 0.08 * Math.cos(t * 23.1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      drawRadialGlow(
        ctx,
        0,
        tipY,
        size * 0.68 * flicker,
        'rgba(255, 251, 214, 0.72)',
        'rgba(251, 146, 60, 0.38)',
        'rgba(234, 88, 12, 0)',
        0.4,
      );

      // Tiny dancing flame spark right above wand tip
      const sx = Math.sin(t * 11.5) * 1.6;
      const sy = tipY - 1.5 - Math.abs(Math.cos(t * 9.3)) * 2.2;
      drawCrossStar(
        ctx,
        sx,
        sy,
        2.5 * flicker,
        0.65 * flicker,
        t * 2.4,
        'rgba(254, 240, 138, 0.95)',
      );
      ctx.restore();
      return;
    }

    case 'torch': {
      const flicker = 0.85 + 0.16 * Math.sin(t * 15.2) + 0.07 * Math.sin(t * 27.7);
      const swayX = Math.sin(t * 12.1) * 0.85;
      const flameY = -size * 0.78;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Broad warm torchlight bloom
      drawRadialGlow(
        ctx,
        swayX,
        flameY,
        size * 1.15 * flicker,
        'rgba(254, 243, 199, 0.62)',
        'rgba(251, 191, 36, 0.28)',
        'rgba(234, 88, 12, 0)',
        0.38,
      );

      // Crisp warm-white dancing flame core
      ctx.fillStyle = 'rgba(255, 251, 235, 0.88)';
      ctx.beginPath();
      ctx.ellipse(
        swayX,
        flameY - 0.8,
        1.8 * flicker,
        2.9 * flicker,
        swayX * 0.15,
        0,
        TAU,
      );
      ctx.fill();
      ctx.restore();
      return;
    }

    case 'crystal_storm': {
      // v2.16.0 Crystal Storm: a ring of orbiting magenta/ice-blue shards.
      const breathe = 0.88 + 0.16 * Math.sin(t * 6.2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawRadialGlow(
        ctx,
        0,
        tipY,
        size * 0.82 * breathe,
        'rgba(253, 242, 248, 0.62)',
        'rgba(244, 114, 182, 0.34)',
        'rgba(56, 189, 248, 0)',
        0.44,
      );
      for (let i = 0; i < 3; i += 1) {
        const orbit = t * 3.4 + (i * TAU) / 3;
        const ox = Math.cos(orbit) * size * 0.26;
        const oy = tipY + Math.sin(orbit) * size * 0.2;
        const spin = orbit * 1.7;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(spin);
        ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(0, -3.1 * (size / 24));
        ctx.lineTo(1.5 * (size / 24), 0);
        ctx.lineTo(0, 3.1 * (size / 24));
        ctx.lineTo(-1.5 * (size / 24), 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-0.5, -0.5, 1, 1);
        ctx.restore();
      }
      drawCrossStar(ctx, size * 0.04, tipY, 2.8, 0.6, t * 2.1, 'rgba(255, 255, 255, 0.92)');
      ctx.restore();
      return;
    }

    case 'rainbow_rod': {
      // v2.16.0 Rainbow Rod: a slowly cycling rainbow star at the wand tip.
      const hue = (t * 120) % 360;
      const breathe = 0.9 + 0.14 * Math.sin(t * 4.6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawRadialGlow(
        ctx,
        0,
        tipY,
        size * 0.86 * breathe,
        'rgba(255, 255, 255, 0.68)',
        `hsla(${hue.toFixed(0)}, 94%, 72%, 0.38)`,
        `hsla(${((hue + 120) % 360).toFixed(0)}, 94%, 60%, 0)`,
        0.44,
      );
      drawCrossStar(
        ctx,
        size * 0.04,
        tipY,
        (3.6 + 0.9 * Math.sin(t * 7.1)) * (size / 24),
        0.8,
        t * 1.6,
        `hsl(${hue.toFixed(0)}, 100%, 82%)`,
      );
      drawCrossStar(
        ctx,
        size * 0.04,
        tipY,
        (2.2 + 0.5 * Math.sin(t * 5.3)) * (size / 24),
        0.45,
        -t * 1.1,
        '#ffffff',
      );
      for (let i = 0; i < 2; i += 1) {
        const phase = t * 2.2 + i * Math.PI;
        ctx.fillStyle = i === 0 ? '#fde047' : '#f472b6';
        ctx.fillRect(
          Math.cos(phase) * size * 0.22,
          tipY + Math.sin(phase) * size * 0.24,
          1.4,
          1.4,
        );
      }
      ctx.restore();
      return;
    }

    default:
      return;
  }
}

// ============================================================================
// 2. Weapon Swing Crescent Slash & Ranged/Magic Cast Ring VFX
// ============================================================================

interface CastRingTheme {
  outer: string;
  mid: string;
  core: string;
  spark: string;
  muzzleX: number;
  muzzleYFactor: number;
  spokes: number;
  starSeal: boolean;
}

function drawCastReleaseVfx(
  ctx: CanvasRenderingContext2D,
  size: number,
  progress: number,
  now: number,
  theme: CastRingTheme,
): void {
  const p = clamp01(progress);
  const fade = Math.sin(p * Math.PI);
  if (fade <= 0.02) {
    return;
  }

  const cx = theme.muzzleX;
  const cy = -size * theme.muzzleYFactor;
  const expand = 0.45 + p * 0.95;
  const ringR = Math.max(5.5, size * 0.46) * expand;
  const innerR = ringR * 0.62;
  const rot = now * 0.0055 + p * 1.8;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft burst bloom peaking right on release
  const burstFade = Math.max(0, 1 - p * 1.75);
  if (burstFade > 0.02) {
    ctx.globalAlpha = burstFade * 0.9;
    drawRadialGlow(
      ctx,
      cx,
      cy,
      ringR * 1.25,
      theme.core,
      theme.mid,
      'rgba(0, 0, 0, 0)',
      0.42,
    );
  }

  // Primary expanding energy ring
  ctx.globalAlpha = fade * 0.88;
  ctx.strokeStyle = theme.outer;
  ctx.lineWidth = 2.6 * (1 - p * 0.45);
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = theme.core;
  ctx.lineWidth = 1.15 * (1 - p * 0.35);
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, TAU);
  ctx.stroke();

  // Rotating arcane spokes / directional energy ticks
  ctx.globalAlpha = fade * 0.82;
  ctx.strokeStyle = theme.mid;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < theme.spokes; i += 1) {
    const a = rot + (i * TAU) / theme.spokes;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(cx + cosA * innerR * 0.85, cy + sinA * innerR * 0.85);
    ctx.lineTo(cx + cosA * (ringR + 2.2), cy + sinA * (ringR + 2.2));
    ctx.stroke();
  }

  // Optional 4-point astral seal / central flash star
  if (theme.starSeal) {
    ctx.globalAlpha = fade * 0.95;
    drawCrossStar(
      ctx,
      cx,
      cy,
      ringR * 0.72,
      ringR * 0.16,
      rot * 0.8,
      theme.core,
    );
  }

  // Outward drifting release motes
  ctx.globalAlpha = fade * 0.9;
  ctx.fillStyle = theme.spark;
  for (let i = 0; i < 4; i += 1) {
    const a = rot * 1.15 + (i * TAU) / 4;
    const dist = ringR * (0.92 + 0.35 * p);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 1.3 * (1 - p * 0.4), 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

export function drawWeaponSwingVfx(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId,
  size: number,
  progress: number,
  now: number,
): void {
  const p = clamp01(progress);
  const envelope = Math.sin(p * Math.PI);
  if (envelope <= 0.015) {
    return;
  }

  // Dynamic sweep span: widens smoothly at mid-swing for snappy motion feel
  const sweepExpand = 0.08 * envelope;
  const t = now * 0.001;

  switch (itemId) {
    case 'zenith': {
      drawZenithSwingArc(ctx, size, progress, now);
      return;
    }
    case 'wood_sword':
    case 'copper_sword':
    case 'iron_sword': {
      const a0 = -Math.PI * (0.72 + sweepExpand * 0.6);
      const a1 = -Math.PI * 0.06;
      const rOuter = size * 1.12;
      const isCopper = itemId === 'copper_sword';
      const isIron = itemId === 'iron_sword';

      const outerTail = isCopper
        ? 'rgba(180, 83, 9, 0)'
        : isIron
          ? 'rgba(148, 163, 184, 0)'
          : 'rgba(214, 211, 209, 0)';
      const outerMid = isCopper
        ? 'rgba(245, 158, 11, 0.42)'
        : isIron
          ? 'rgba(203, 213, 225, 0.48)'
          : 'rgba(245, 245, 244, 0.38)';
      const outerHead = isCopper
        ? 'rgba(253, 230, 138, 0.85)'
        : isIron
          ? 'rgba(248, 250, 252, 0.92)'
          : 'rgba(255, 255, 255, 0.78)';

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Tapered main wind crescent
      const mainGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter,
        a0,
        a1,
        outerTail,
        outerMid,
        outerHead,
      );
      drawCrescentArc(ctx, 0, 0, rOuter, size * 0.28, a0, a1, mainGrad, 14, 0.65);

      // Sharp razor-white leading blade gleam
      const edgeGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.98,
        a0 + 0.18,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(255, 255, 255, 0.55)',
        'rgba(255, 255, 255, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.98, size * 0.09, a0 + 0.18, a1, edgeGrad, 12, 0.72);

      // Subtle metallic glints for copper & iron swords
      if (isCopper || isIron) {
        const sparkCount = isIron ? 3 : 2;
        const sparkColor = isCopper ? '#fde68a' : '#f8fafc';
        for (let i = 0; i < sparkCount; i += 1) {
          const frac = 0.42 + i * 0.22;
          const a = a0 + (a1 - a0) * frac;
          const sr = rOuter * (0.94 + (i % 2) * 0.08);
          drawCrossStar(
            ctx,
            Math.cos(a) * sr,
            Math.sin(a) * sr,
            2.4 * envelope,
            0.55 * envelope,
            a,
            sparkColor,
          );
        }
      }

      ctx.restore();
      return;
    }

    case 'muramasa': {
      const a0 = -Math.PI * (0.82 + sweepExpand);
      const a1 = -Math.PI * 0.01;
      const rOuter = size * 1.18;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Outer deep-cobalt speed wash
      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.04,
        a0,
        a1,
        'rgba(2, 132, 199, 0)',
        'rgba(14, 165, 233, 0.48)',
        'rgba(56, 189, 248, 0.88)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.04, size * 0.36, a0, a1, outerGrad, 16, 0.62);

      // Vivid electric cyan main iaijutsu crescent
      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.98,
        a0 + 0.08,
        a1,
        'rgba(56, 189, 248, 0)',
        'rgba(125, 211, 252, 0.78)',
        'rgba(224, 242, 254, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.98, size * 0.2, a0 + 0.08, a1, midGrad, 16, 0.68);

      // Razor cold-white blade core
      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.95,
        a0 + 0.2,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(224, 242, 254, 0.85)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.95, size * 0.075, a0 + 0.2, a1, coreGrad, 14, 0.75);

      // Two high-velocity lingering afterimage arcs
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.44)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.11, a0 + 0.22, a1 - 0.14);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.56)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.2, a0 + 0.34, a1 - 0.22);
      ctx.stroke();

      // Cold-white icy spark flecks & crystalline flashes along the blade path
      const tick = Math.floor(now * 0.03);
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.24 + i * 0.17 + (hash01(tick + i * 3.1) - 0.5) * 0.05;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.92 + hash01(i * 11.7 + tick) * 0.22);
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        drawCrossStar(
          ctx,
          sx,
          sy,
          (2.6 + (i % 2) * 1.2) * envelope,
          0.55 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#ffffff' : '#7dd3fc',
        );
      }

      ctx.restore();
      return;
    }

    case 'demonite_sword': {
      const a0 = -Math.PI * (0.78 + sweepExpand);
      const a1 = -Math.PI * 0.02;
      const rOuter = size * 1.14;

      ctx.save();
      ctx.globalAlpha = envelope;

      // Dark shadow-void underlayer (source-over for dramatic contrast!)
      const voidGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.06,
        a0,
        a1,
        'rgba(30, 10, 56, 0)',
        'rgba(59, 7, 100, 0.62)',
        'rgba(88, 28, 135, 0.78)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.06, size * 0.42, a0, a1, voidGrad, 16, 0.58);

      // Additive luminous shadow-violet crescent layers
      ctx.globalCompositeOperation = 'lighter';
      const violetGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter,
        a0 + 0.06,
        a1,
        'rgba(126, 34, 206, 0)',
        'rgba(168, 85, 247, 0.72)',
        'rgba(216, 180, 254, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter, size * 0.28, a0 + 0.06, a1, violetGrad, 16, 0.64);

      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.94,
        a0 + 0.2,
        a1,
        'rgba(243, 232, 255, 0)',
        'rgba(233, 213, 255, 0.8)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.94, size * 0.09, a0 + 0.2, a1, coreGrad, 14, 0.74);

      // Jagged crackling shadow-lightning micro-arcs along the slash
      const boltSeed = Math.floor(now * 0.028);
      drawArcLightning(
        ctx,
        rOuter * 0.98,
        a0 + 0.14,
        a1 - 0.04,
        10,
        3.6,
        boltSeed,
        'rgba(233, 213, 255, 0.9)',
        1.25,
      );
      drawArcLightning(
        ctx,
        rOuter * 0.84,
        a0 + 0.26,
        a1 - 0.1,
        8,
        2.6,
        boltSeed + 19.4,
        'rgba(192, 132, 252, 0.72)',
        0.95,
      );

      ctx.restore();
      return;
    }

    case 'molten_sword': {
      const a0 = -Math.PI * (0.8 + sweepExpand);
      const a1 = -Math.PI * 0.01;
      const rOuter = size * 1.18;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Layer 1: Deep crimson-red magma wave
      const redGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.07,
        a0,
        a1,
        'rgba(185, 28, 28, 0)',
        'rgba(220, 38, 38, 0.56)',
        'rgba(239, 68, 68, 0.88)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.07, size * 0.44, a0, a1, redGrad, 18, 0.58);

      // Layer 2: Searing volcanic orange mid flame-wave
      const orangeGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.0,
        a0 + 0.07,
        a1,
        'rgba(234, 88, 12, 0)',
        'rgba(249, 115, 22, 0.78)',
        'rgba(251, 191, 36, 0.95)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.0, size * 0.28, a0 + 0.07, a1, orangeGrad, 16, 0.65);

      // Layer 3: Bright molten gold & white-hot edge
      const goldGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.93,
        a0 + 0.18,
        a1,
        'rgba(253, 224, 71, 0)',
        'rgba(254, 240, 138, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.93, size * 0.12, a0 + 0.18, a1, goldGrad, 14, 0.74);

      // Flying incandescent embers spraying off the fiery arc
      const sparkTick = Math.floor(now * 0.025);
      for (let i = 0; i < 7; i += 1) {
        const frac = 0.16 + i * 0.125;
        const a = a0 + (a1 - a0) * frac;
        const outward = p * 5.5 + hash01(sparkTick + i * 5.7) * 4.5;
        const sr = rOuter * 0.9 + outward;
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        const r = (1.9 - (i % 3) * 0.35) * envelope;
        ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#fb923c';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.6, r), 0, TAU);
        ctx.fill();
      }

      ctx.restore();
      return;
    }

    case 'mythril_sword': {
      const a0 = -Math.PI * (0.78 + sweepExpand);
      const a1 = -Math.PI * 0.02;
      const rOuter = size * 1.18;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Primary emerald-jade whirlwind crescent
      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.04,
        a0,
        a1,
        'rgba(5, 150, 105, 0)',
        'rgba(16, 185, 129, 0.62)',
        'rgba(110, 231, 183, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.04, size * 0.3, a0, a1, outerGrad, 16, 0.64);

      // Secondary parallel inner turquoise ribbon (twin-track whirlwind!)
      const innerTrackGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.78,
        a0 + 0.12,
        a1 - 0.06,
        'rgba(20, 184, 166, 0)',
        'rgba(45, 212, 191, 0.65)',
        'rgba(204, 251, 241, 0.92)',
      );
      drawCrescentArc(
        ctx,
        0,
        0,
        rOuter * 0.78,
        size * 0.16,
        a0 + 0.12,
        a1 - 0.06,
        innerTrackGrad,
        14,
        0.62,
      );

      // Crisp cyan-white leading razor highlight
      const edgeGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.98,
        a0 + 0.22,
        a1,
        'rgba(236, 253, 245, 0)',
        'rgba(167, 243, 208, 0.85)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.98, size * 0.08, a0 + 0.22, a1, edgeGrad, 14, 0.75);

      // Prismatic cyan-white diamond sparkles dancing between tracks
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.2 + i * 0.18;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (i % 2 === 0 ? 1.04 : 0.79);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (3.0 - (i % 2) * 0.6) * envelope,
          0.7 * envelope,
          t * 3.2 + i,
          i % 2 === 0 ? '#ecfdf5' : '#5eead4',
        );
      }

      ctx.restore();
      return;
    }

    case 'seedler':
    case 'terra_blade': {
      // Ultimate emerald-and-gold Terra Blade grand crescent slash
      const a0 = -Math.PI * (0.9 + sweepExpand * 1.2);
      const a1 = Math.PI * 0.06;
      const rOuter = size * 1.36;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.08,
        a0,
        a1,
        'rgba(5, 150, 105, 0)',
        'rgba(16, 185, 129, 0.58)',
        'rgba(110, 231, 183, 0.92)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.08, size * 0.54, a0, a1, outerGrad, 22, 0.56);

      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.01,
        a0 + 0.06,
        a1,
        'rgba(52, 211, 153, 0)',
        'rgba(167, 243, 208, 0.88)',
        'rgba(254, 249, 195, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.01, size * 0.34, a0 + 0.06, a1, midGrad, 20, 0.65);

      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.96,
        a0 + 0.16,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(236, 253, 245, 0.95)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.14, a0 + 0.16, a1, coreGrad, 18, 0.74);

      for (let i = 0; i < 6; i += 1) {
        const f = 0.15 + i * 0.15;
        const ang = a0 + (a1 - a0) * f;
        const sr = rOuter * (0.88 + (i % 2) * 0.12);
        const sx = Math.cos(ang) * sr;
        const sy = Math.sin(ang) * sr;
        drawCrossStar(ctx, sx, sy, 3.8 + (i % 3), 0.9, ang + t * 2, i % 2 === 0 ? '#a7f3d0' : '#fef08a');
      }
      ctx.restore();
      return;
    }

    case 'excalibur': {
      // Grandest slash in the game: radiant hallowed golden grand crescent halo + incandescent white edge + holy cross stars
      const a0 = -Math.PI * (0.86 + sweepExpand * 1.15);
      const a1 = Math.PI * 0.04;
      const rOuter = size * 1.28;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Broad warm sacred amber outer aura
      const auraGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.08,
        a0,
        a1,
        'rgba(217, 119, 6, 0)',
        'rgba(245, 158, 11, 0.5)',
        'rgba(253, 224, 71, 0.88)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.08, size * 0.5, a0, a1, auraGrad, 20, 0.56);

      // Radiant royal-gold grand crescent body
      const goldGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.01,
        a0 + 0.06,
        a1,
        'rgba(250, 204, 21, 0)',
        'rgba(253, 224, 71, 0.84)',
        'rgba(255, 251, 235, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.01, size * 0.34, a0 + 0.06, a1, goldGrad, 20, 0.64);

      // Pure incandescent white razor edge
      const whiteGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.96,
        a0 + 0.18,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(255, 255, 240, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.13, a0 + 0.18, a1, whiteGrad, 18, 0.74);

      // Inner secondary sacred halo ribbon
      const innerRingGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.72,
        a0 + 0.18,
        a1 - 0.1,
        'rgba(251, 191, 36, 0)',
        'rgba(254, 240, 138, 0.58)',
        'rgba(255, 255, 255, 0.85)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.72, size * 0.11, a0 + 0.18, a1 - 0.1, innerRingGrad, 14, 0.62);

      // Blooming holy 4-point cross stars distributed along the grand golden arc
      for (let i = 0; i < 6; i += 1) {
        const frac = 0.14 + i * 0.165;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.9 + (i % 2 === 0 ? 0.13 : -0.05));
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        const starSize = (i === 4 || i === 5 ? 5.2 : 3.6 + (i % 2) * 0.9) * envelope;
        const rot = t * 2.8 + i * 0.75;
        drawCrossStar(ctx, sx, sy, starSize * 1.3, starSize * 0.2, rot, 'rgba(253, 224, 71, 0.68)');
        drawCrossStar(ctx, sx, sy, starSize, starSize * 0.22, rot, '#ffffff');
      }

      ctx.restore();
      return;
    }

    case 'ice_blade': {
      const a0 = -Math.PI * (0.82 + sweepExpand);
      const a1 = -Math.PI * 0.015;
      const rOuter = size * 1.16;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Deep glacial-blue speed wash.
      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.04,
        a0,
        a1,
        'rgba(2, 132, 199, 0)',
        'rgba(56, 189, 248, 0.6)',
        'rgba(224, 242, 254, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.04, size * 0.38, a0, a1, outerGrad, 18, 0.6);

      // Frost-cyan main crescent.
      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.98,
        a0 + 0.07,
        a1,
        'rgba(56, 189, 248, 0)',
        'rgba(125, 211, 252, 0.82)',
        'rgba(240, 249, 255, 0.99)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.98, size * 0.22, a0 + 0.07, a1, midGrad, 16, 0.68);

      // Razor-white icy edge core.
      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.95,
        a0 + 0.2,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(224, 242, 254, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.95, size * 0.08, a0 + 0.2, a1, coreGrad, 14, 0.75);

      // Lingering frost afterimage arc.
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.46)';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.11, a0 + 0.2, a1 - 0.12);
      ctx.stroke();

      // Frost cross stars sparkling along the frozen slash.
      const frostTick = Math.floor(now * 0.03);
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.22 + i * 0.17 + (hash01(frostTick + i * 4.3) - 0.5) * 0.05;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.93 + hash01(i * 9.1 + frostTick) * 0.2);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (2.7 + (i % 2) * 1.1) * envelope,
          0.6 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#ffffff' : '#7dd3fc',
        );
      }
      ctx.restore();
      return;
    }

    case 'mandible_blade': {
      // Snappy, short golden-sand crescent with serrated antlion teeth.
      const a0 = -Math.PI * (0.7 + sweepExpand * 0.9);
      const a1 = -Math.PI * 0.03;
      const rOuter = size * 1.12;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.05,
        a0,
        a1,
        'rgba(120, 53, 15, 0)',
        'rgba(217, 119, 6, 0.62)',
        'rgba(251, 191, 36, 0.94)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.05, size * 0.34, a0, a1, outerGrad, 16, 0.6);

      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.98,
        a0 + 0.07,
        a1,
        'rgba(217, 119, 6, 0)',
        'rgba(251, 191, 36, 0.86)',
        'rgba(254, 243, 199, 0.99)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.98, size * 0.18, a0 + 0.07, a1, midGrad, 14, 0.7);

      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.94,
        a0 + 0.18,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(254, 243, 199, 0.9)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.94, size * 0.07, a0 + 0.18, a1, coreGrad, 12, 0.76);

      // Serrated jaw teeth jutting off the leading edge.
      for (let i = 0; i < 7; i += 1) {
        const frac = 0.18 + i * 0.11;
        const a = a0 + (a1 - a0) * frac;
        const inner = rOuter * 0.92;
        const outer = rOuter * (1.02 + (i % 2) * 0.03);
        const tangent = a + Math.PI * 0.5;
        const halfW = 0.045;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 158, 11, 0.92)' : 'rgba(217, 119, 6, 0.88)';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - halfW) * inner, Math.sin(a - halfW) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.lineTo(
          Math.cos(a + halfW) * inner + Math.cos(tangent) * 0.4,
          Math.sin(a + halfW) * inner + Math.sin(tangent) * 0.4,
        );
        ctx.closePath();
        ctx.fill();
      }

      // Dry golden-sand sparks spraying off the snap.
      const sandTick = Math.floor(now * 0.028);
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.2 + i * 0.16;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.98 + hash01(sandTick + i * 6.2) * 0.16);
        ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          Math.max(0.5, (1.7 - (i % 3) * 0.3) * envelope),
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    case 'blade_of_grass': {
      // Wide emerald-lime thorn crescent trailing jungle leaf aura.
      const a0 = -Math.PI * (0.9 + sweepExpand * 1.1);
      const a1 = Math.PI * 0.03;
      const rOuter = size * 1.3;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.07,
        a0,
        a1,
        'rgba(21, 128, 61, 0)',
        'rgba(34, 197, 94, 0.52)',
        'rgba(132, 204, 22, 0.9)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.07, size * 0.5, a0, a1, outerGrad, 20, 0.56);

      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter,
        a0 + 0.06,
        a1,
        'rgba(22, 163, 74, 0)',
        'rgba(74, 222, 128, 0.82)',
        'rgba(190, 242, 100, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter, size * 0.3, a0 + 0.06, a1, midGrad, 18, 0.64);

      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.95,
        a0 + 0.16,
        a1,
        'rgba(236, 252, 203, 0)',
        'rgba(236, 252, 203, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.95, size * 0.12, a0 + 0.16, a1, coreGrad, 16, 0.74);

      // Thorn barbs bristling outward from the emerald arc.
      for (let i = 0; i < 6; i += 1) {
        const frac = 0.18 + i * 0.14;
        const a = a0 + (a1 - a0) * frac;
        const base = rOuter * 0.94;
        const tip = rOuter * 1.08 + 3.2 * envelope;
        const halfW = 0.035;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(74, 222, 128, 0.9)' : 'rgba(21, 128, 61, 0.85)';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - halfW) * base, Math.sin(a - halfW) * base);
        ctx.lineTo(Math.cos(a) * tip, Math.sin(a) * tip);
        ctx.lineTo(Math.cos(a + halfW) * base, Math.sin(a + halfW) * base);
        ctx.closePath();
        ctx.fill();
      }

      // Bright lime sparkles and drifting leaf motes.
      for (let i = 0; i < 6; i += 1) {
        const frac = 0.14 + i * 0.15;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.9 + (i % 2) * 0.12);
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        if (i % 3 === 0) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(a + t * 2.2);
          ctx.fillStyle = 'rgba(132, 204, 22, 0.85)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.2 * envelope, 1.5 * envelope, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        } else {
          drawCrossStar(
            ctx,
            sx,
            sy,
            (3.2 - (i % 2) * 0.7) * envelope,
            0.7 * envelope,
            a + t * 2,
            i % 2 === 0 ? '#bef264' : '#ecfccb',
          );
        }
      }
      ctx.restore();
      return;
    }

    case 'wood_bow': {
      drawCastReleaseVfx(ctx, size, p, now, {
        outer: 'rgba(226, 232, 240, 0.72)',
        mid: 'rgba(241, 245, 249, 0.68)',
        core: 'rgba(255, 255, 255, 0.85)',
        spark: '#f8fafc',
        muzzleX: 4,
        muzzleYFactor: 0.5,
        spokes: 4,
        starSeal: false,
      });
      return;
    }

    case 'demonite_bow': {
      drawCastReleaseVfx(ctx, size, p, now, {
        outer: 'rgba(168, 85, 247, 0.88)',
        mid: 'rgba(192, 132, 252, 0.82)',
        core: 'rgba(245, 243, 255, 0.96)',
        spark: '#e9d5ff',
        muzzleX: 4,
        muzzleYFactor: 0.5,
        spokes: 6,
        starSeal: true,
      });
      return;
    }

    case 'molten_bow': {
      drawCastReleaseVfx(ctx, size, p, now, {
        outer: 'rgba(239, 68, 68, 0.86)',
        mid: 'rgba(249, 115, 22, 0.88)',
        core: 'rgba(254, 240, 138, 0.98)',
        spark: '#fde047',
        muzzleX: 4,
        muzzleYFactor: 0.5,
        spokes: 6,
        starSeal: true,
      });
      return;
    }

    case 'spark_wand': {
      drawCastReleaseVfx(ctx, size, p, now, {
        outer: 'rgba(249, 115, 22, 0.84)',
        mid: 'rgba(251, 191, 36, 0.88)',
        core: 'rgba(255, 251, 235, 0.98)',
        spark: '#fed7aa',
        muzzleX: 1,
        muzzleYFactor: 0.84,
        spokes: 4,
        starSeal: true,
      });
      return;
    }

    case 'star_staff': {
      drawCastReleaseVfx(ctx, size, p, now, {
        outer: 'rgba(147, 51, 234, 0.86)',
        mid: 'rgba(253, 224, 71, 0.86)',
        core: 'rgba(255, 251, 235, 0.98)',
        spark: '#fde047',
        muzzleX: 1,
        muzzleYFactor: 0.86,
        spokes: 6,
        starSeal: true,
      });
      return;
    }

    case 'vampire_knives': {
      const a0 = -Math.PI * (0.8 + sweepExpand);
      const a1 = -Math.PI * 0.015;
      const rOuter = size * 1.16;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Deep crimson speed wash.
      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.05,
        a0,
        a1,
        'rgba(127, 29, 29, 0)',
        'rgba(185, 28, 28, 0.56)',
        'rgba(251, 113, 133, 0.94)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.05, size * 0.34, a0, a1, outerGrad, 16, 0.6);

      // Razor-sharp scarlet main slash.
      const midGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.99,
        a0 + 0.06,
        a1,
        'rgba(220, 38, 38, 0)',
        'rgba(244, 63, 94, 0.82)',
        'rgba(254, 205, 211, 0.99)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.99, size * 0.17, a0 + 0.06, a1, midGrad, 18, 0.7);

      // Needle-white leading edge.
      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.95,
        a0 + 0.18,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(255, 228, 230, 0.9)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.95, size * 0.065, a0 + 0.18, a1, coreGrad, 14, 0.76);

      // Twin lingering blood-scar afterimages.
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.12, a0 + 0.2, a1 - 0.12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(254, 205, 211, 0.5)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.2, a0 + 0.32, a1 - 0.22);
      ctx.stroke();

      // Blood-droplet glints flung from the slash.
      const bloodTick = Math.floor(now * 0.04);
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.2 + i * 0.18 + (hash01(bloodTick + i * 5.9) - 0.5) * 0.05;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.93 + hash01(i * 8.7 + bloodTick) * 0.22);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (2.3 + (i % 2) * 1.1) * envelope,
          0.5 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#ffe4e6' : '#f43f5e',
        );
      }
      ctx.restore();
      return;
    }

    case 'shadowflame_knife': {
      const a0 = -Math.PI * (0.78 + sweepExpand);
      const a1 = -Math.PI * 0.02;
      const rOuter = size * 1.15;

      ctx.save();
      ctx.globalAlpha = envelope;

      // Dark-violet void underlayer for dramatic shadow contrast.
      const voidGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.06,
        a0,
        a1,
        'rgba(30, 10, 56, 0)',
        'rgba(76, 29, 149, 0.62)',
        'rgba(112, 26, 117, 0.82)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.06, size * 0.4, a0, a1, voidGrad, 16, 0.58);

      // Additive magenta shadowflame crescent.
      ctx.globalCompositeOperation = 'lighter';
      const outerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.01,
        a0 + 0.05,
        a1,
        'rgba(126, 34, 206, 0)',
        'rgba(168, 85, 247, 0.72)',
        'rgba(232, 121, 249, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.01, size * 0.3, a0 + 0.05, a1, outerGrad, 18, 0.64);

      // Flickering magenta inner flame slash.
      const innerGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.96,
        a0 + 0.16,
        a1,
        'rgba(217, 70, 239, 0)',
        'rgba(240, 171, 252, 0.82)',
        'rgba(253, 244, 255, 0.99)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.11, a0 + 0.16, a1, innerGrad, 16, 0.72);

      // Dark-violet crackling shadow-lightning along the wake.
      const flameTick = Math.floor(now * 0.05);
      drawArcLightning(
        ctx,
        rOuter * 1.03,
        a0 + 0.18,
        a1 - 0.06,
        13,
        size * 0.05,
        flameTick,
        'rgba(192, 38, 211, 0.72)',
        1.1,
      );

      // Violet-magenta embers shed along the crescent.
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.24 + i * 0.16 + (hash01(flameTick + i * 3.3) - 0.5) * 0.06;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.97 + hash01(i * 6.1 + flameTick) * 0.16);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (2.5 + (i % 2) * 1.2) * envelope,
          0.55 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#f5d0fe' : '#d946ef',
        );
      }
      ctx.restore();
      return;
    }

    case 'influx_waver': {
      const a0 = -Math.PI * (0.82 + sweepExpand);
      const a1 = -Math.PI * 0.012;
      const rOuter = size * 1.2;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Radiant cyan outer plasma crescent.
      const cyanGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.05,
        a0,
        a1,
        'rgba(8, 145, 178, 0)',
        'rgba(6, 182, 212, 0.7)',
        'rgba(165, 243, 252, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.05, size * 0.34, a0, a1, cyanGrad, 18, 0.6);

      // Golden inner energy crescent (double-crescent plasma wave).
      const goldGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.99,
        a0 + 0.06,
        a1,
        'rgba(161, 98, 7, 0)',
        'rgba(250, 204, 21, 0.72)',
        'rgba(254, 240, 138, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.99, size * 0.19, a0 + 0.06, a1, goldGrad, 18, 0.68);

      // Blinding white-hot core edge.
      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.95,
        a0 + 0.2,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(236, 254, 255, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.95, size * 0.07, a0 + 0.2, a1, coreGrad, 14, 0.76);

      // Crackling cyan and gold lightning sparks along the plasma wake.
      const sparkTick = Math.floor(now * 0.06);
      drawArcLightning(
        ctx,
        rOuter * 1.08,
        a0 + 0.12,
        a1 - 0.05,
        15,
        size * 0.06,
        sparkTick,
        'rgba(165, 243, 252, 0.88)',
        1.2,
      );
      drawArcLightning(
        ctx,
        rOuter * 1.02,
        a0 + 0.24,
        a1 - 0.12,
        11,
        size * 0.045,
        sparkTick + 23,
        'rgba(254, 240, 138, 0.82)',
        0.9,
      );

      for (let i = 0; i < 7; i += 1) {
        const frac = 0.16 + i * 0.115 + (hash01(sparkTick + i * 4.1) - 0.5) * 0.05;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.96 + hash01(i * 7.7 + sparkTick) * 0.2);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (2.4 + (i % 3) * 0.9) * envelope,
          0.5 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#a5f3fc' : '#fef08a',
        );
      }
      ctx.restore();
      return;
    }

    case 'starfury': {
      const a0 = -Math.PI * (0.84 + sweepExpand);
      const a1 = -Math.PI * 0.015;
      const rOuter = size * 1.2;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Broad pink cosmic wake behind the blade.
      const pinkGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.06,
        a0,
        a1,
        'rgba(190, 24, 93, 0)',
        'rgba(244, 114, 182, 0.66)',
        'rgba(251, 207, 232, 0.96)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.06, size * 0.38, a0, a1, pinkGrad, 18, 0.58);

      // Golden starlight slash riding inside the magenta aura.
      const goldGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter,
        a0 + 0.07,
        a1,
        'rgba(161, 98, 7, 0)',
        'rgba(253, 224, 71, 0.78)',
        'rgba(254, 249, 195, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter, size * 0.2, a0 + 0.07, a1, goldGrad, 18, 0.66);

      // Incandescent razor edge at the leading tip.
      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.96,
        a0 + 0.2,
        a1,
        'rgba(255, 255, 255, 0)',
        'rgba(255, 241, 242, 0.94)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.075, a0 + 0.2, a1, coreGrad, 14, 0.76);

      // Twinkling 4-point stars scattered through the starlight arc.
      const starTick = Math.floor(now * 0.045);
      for (let i = 0; i < 8; i += 1) {
        const frac = 0.1 + i * 0.115 + (hash01(starTick + i * 5.3) - 0.5) * 0.045;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.9 + hash01(i * 9.1 + starTick) * 0.24);
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        const twinkle = 0.55 + 0.45 * Math.sin(starTick * 0.9 + i * 1.7);
        const starSize = (2.2 + (i % 3) * 1.1) * envelope * twinkle;
        const rot = t * 2.4 + i * 0.8;
        drawCrossStar(
          ctx,
          sx,
          sy,
          starSize * 1.8,
          starSize * 0.28,
          rot,
          'rgba(244, 114, 182, 0.7)',
        );
        drawCrossStar(ctx, sx, sy, starSize, starSize * 0.18, rot, i % 2 === 0 ? '#fde047' : '#ffffff');
      }

      // Drifting pink-gold stardust motes.
      for (let i = 0; i < 4; i += 1) {
        const a = a0 + (a1 - a0) * (0.2 + i * 0.2);
        const dist = rOuter * (0.82 + 0.16 * Math.sin(t * 5 + i));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(253, 224, 71, 0.8)' : 'rgba(244, 114, 182, 0.85)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 1.2 * envelope, 0, TAU);
        ctx.fill();
      }

      ctx.restore();
      return;
    }

    case 'solar_eruption': {
      // Blazing orange-gold flame whip sweeping through the strike arc.
      const a0 = -Math.PI * (0.86 + sweepExpand);
      const a1 = -Math.PI * 0.01;
      const rOuter = size * 1.3;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const emberGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.08,
        a0,
        a1,
        'rgba(154, 52, 18, 0)',
        'rgba(249, 115, 22, 0.62)',
        'rgba(253, 224, 71, 0.92)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.08, size * 0.46, a0, a1, emberGrad, 20, 0.56);

      const flameGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter,
        a0 + 0.06,
        a1,
        'rgba(249, 115, 22, 0)',
        'rgba(251, 146, 60, 0.86)',
        'rgba(254, 240, 138, 0.99)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter, size * 0.26, a0 + 0.06, a1, flameGrad, 18, 0.68);

      const whiteHotGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.94,
        a0 + 0.18,
        a1,
        'rgba(254, 240, 138, 0)',
        'rgba(254, 249, 195, 0.92)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.94, size * 0.1, a0 + 0.18, a1, whiteHotGrad, 14, 0.76);

      // Licking flame tongues peeling off the outer edge.
      const lickTick = Math.floor(now * 0.03);
      for (let i = 0; i < 6; i += 1) {
        const frac = 0.1 + i * 0.16;
        const a = a0 + (a1 - a0) * frac;
        const lick = 4 + hash01(lickTick + i * 4.3) * 7;
        const bx = Math.cos(a) * rOuter * 0.98;
        const by = Math.sin(a) * rOuter * 0.98;
        const tx = Math.cos(a) * (rOuter * 0.98 + lick);
        const ty = Math.sin(a) * (rOuter * 0.98 + lick);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(253, 224, 71, 0.88)' : 'rgba(249, 115, 22, 0.82)';
        ctx.lineWidth = 2.2 - (i % 3) * 0.4;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(
          (bx + tx) * 0.5 + Math.sin(a) * 3,
          (by + ty) * 0.5 - Math.cos(a) * 3,
          tx,
          ty,
        );
        ctx.stroke();
      }

      // Incandescent embers drifting off the whip.
      for (let i = 0; i < 7; i += 1) {
        const frac = 0.14 + i * 0.12;
        const a = a0 + (a1 - a0) * frac;
        const dist = rOuter * (0.92 + hash01(i * 5.9 + lickTick) * 0.28) + p * 4;
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#fef08a' : '#fb923c';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(0.6, 2.1 * envelope), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    case 'vortex_beater': {
      // Razor teal pulse flash with concentric energy rings.
      const a0 = -Math.PI * (0.72 + sweepExpand * 0.5);
      const a1 = -Math.PI * 0.04;
      const rOuter = size * 1.06;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const pulseGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 1.1,
        a0,
        a1,
        'rgba(13, 148, 136, 0)',
        'rgba(20, 184, 166, 0.72)',
        'rgba(94, 234, 212, 0.98)',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 1.1, size * 0.32, a0, a1, pulseGrad, 16, 0.62);

      const coreGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        rOuter * 0.96,
        a0 + 0.12,
        a1,
        'rgba(153, 246, 228, 0)',
        'rgba(204, 251, 241, 0.9)',
        '#ffffff',
      );
      drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.1, a0 + 0.12, a1, coreGrad, 14, 0.74);

      // Expanding mach-diamond shock rings around the muzzle direction.
      for (let ring = 0; ring < 3; ring += 1) {
        const ringR = size * (0.34 + ring * 0.22) + p * size * 0.55;
        ctx.strokeStyle =
          ring === 0 ? 'rgba(204, 251, 241, 0.86)' : 'rgba(45, 212, 191, 0.42)';
        ctx.lineWidth = 1.8 - ring * 0.4;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, a0 + 0.2, a1 - 0.12);
        ctx.stroke();
      }

      const sparkTick = Math.floor(now * 0.05);
      for (let i = 0; i < 5; i += 1) {
        const frac = 0.18 + i * 0.17;
        const a = a0 + (a1 - a0) * frac;
        const sr = rOuter * (0.9 + hash01(sparkTick + i * 3.7) * 0.25);
        drawCrossStar(
          ctx,
          Math.cos(a) * sr,
          Math.sin(a) * sr,
          (2.4 + (i % 2) * 0.9) * envelope,
          0.6 * envelope,
          a + Math.PI * 0.25,
          i % 2 === 0 ? '#ccfbf1' : '#5eead4',
        );
      }
      ctx.restore();
      return;
    }

    case 'nebula_arcanum': {
      // Swirling violet arcane ring orbiting the caster's hand.
      const baseR = size * 0.92;
      const spin = now * 0.0024;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      // Broad cosmic aura.
      drawRadialGlow(
        ctx,
        0,
        0,
        baseR * 1.15,
        'rgba(245, 208, 254, 0.5)',
        'rgba(232, 121, 249, 0.26)',
        'rgba(126, 34, 206, 0)',
        0.48,
      );

      // Twin counter-rotating arcane rings.
      for (let ring = 0; ring < 2; ring += 1) {
        const r = baseR * (0.86 + ring * 0.24);
        const tilt = (ring === 0 ? 0.42 : -0.34) + Math.sin(now * 0.0013 + ring) * 0.1;
        ctx.save();
        ctx.rotate(tilt);
        const ringGrad = ctx.createLinearGradient(-r, 0, r, 0);
        ringGrad.addColorStop(0, 'rgba(192, 132, 252, 0)');
        ringGrad.addColorStop(0.4, 'rgba(232, 121, 249, 0.68)');
        ringGrad.addColorStop(1, 'rgba(245, 208, 254, 0.96)');
        ctx.strokeStyle = ringGrad;
        ctx.lineWidth = 2.6 - ring * 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, r, spin * (ring === 0 ? 1 : -1.35), spin * (ring === 0 ? 1 : -1.35) + Math.PI * 1.55);
        ctx.stroke();
        ctx.restore();
      }

      // Swirling violet crescent inside the ring.
      const swirlGrad = createArcTrailGradient(
        ctx,
        0,
        0,
        baseR * 0.78,
        -Math.PI * 0.7,
        Math.PI * 0.5,
        'rgba(126, 34, 206, 0)',
        'rgba(192, 132, 252, 0.78)',
        'rgba(245, 208, 254, 0.98)',
      );
      drawCrescentArc(
        ctx,
        0,
        0,
        baseR * 0.78,
        size * 0.16,
        -Math.PI * 0.7,
        Math.PI * 0.5,
        swirlGrad,
        16,
        0.64,
      );

      // Orbiting starlight motes.
      for (let i = 0; i < 7; i += 1) {
        const a = spin * 1.6 + (i / 7) * TAU;
        const r = baseR * (0.72 + (i % 3) * 0.14);
        const sx = Math.cos(a) * r;
        const sy = Math.sin(a) * r * 0.72;
        const twinkle = 0.6 + 0.4 * Math.sin(now * 0.008 + i * 1.9);
        drawCrossStar(
          ctx,
          sx,
          sy,
          (2.2 + (i % 3)) * envelope * twinkle,
          0.5 * envelope,
          a,
          i % 2 === 0 ? '#f5d0fe' : '#e879f9',
        );
      }
      ctx.restore();
      return;
    }

    case 'phantasm': {
      // Cyan spectral bow shimmer: twin mirrored crescents plus a glowing string.
      const rOuter = size * 1.18;
      const drawLimb = (dir: 1 | -1): void => {
        const a0 = -Math.PI * 0.52;
        const a1 = -Math.PI * 0.02;
        const grad = createArcTrailGradient(
          ctx,
          0,
          0,
          rOuter,
          a0,
          a1,
          'rgba(8, 145, 178, 0)',
          'rgba(34, 211, 238, 0.62)',
          'rgba(165, 243, 252, 0.98)',
        );
        ctx.save();
        ctx.scale(dir, 1);
        drawCrescentArc(ctx, 0, 0, rOuter, size * 0.16, a0, a1, grad, 14, 0.68);
        const edge = createArcTrailGradient(
          ctx,
          0,
          0,
          rOuter * 0.96,
          a0 + 0.1,
          a1,
          'rgba(255, 255, 255, 0)',
          'rgba(224, 242, 254, 0.9)',
          '#ffffff',
        );
        drawCrescentArc(ctx, 0, 0, rOuter * 0.96, size * 0.06, a0 + 0.1, a1, edge, 12, 0.76);
        ctx.restore();
      };

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope;

      const aura = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, rOuter * 1.1);
      aura.addColorStop(0, 'rgba(165, 243, 252, 0.34)');
      aura.addColorStop(0.6, 'rgba(34, 211, 238, 0.16)');
      aura.addColorStop(1, 'rgba(8, 145, 178, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 1.1, 0, TAU);
      ctx.fill();

      drawLimb(-1);
      drawLimb(1);

      // Spectral bowstring and nocked energy arrow.
      ctx.strokeStyle = `rgba(165, 243, 252, ${(0.72 * envelope).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -rOuter * 0.94);
      ctx.lineTo(size * 0.24, 0);
      ctx.lineTo(0, rOuter * 0.94);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(size * 0.18, 0);
      ctx.lineTo(size * 1.3, 0);
      ctx.stroke();
      drawCrossStar(ctx, size * 0.15, 0, 4.4 * envelope, 0.9, now * 0.002, '#a5f3fc');
      drawCrossStar(ctx, 0, -rOuter * 0.94, 3 * envelope, 0.55, 0, '#67e8f9');
      drawCrossStar(ctx, 0, rOuter * 0.94, 3 * envelope, 0.55, 0, '#67e8f9');
      ctx.restore();
      return;
    }

    default:
      return;
  }
}

// ============================================================================
// 3. Enhanced Projectiles (All 8 ProjectileKind Variants)
// ============================================================================

function drawFireballProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.12 * Math.sin(t * 20 + projectile.id * 1.7);
  const spin = t * 9.5 + projectile.id * 1.3;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Broad warm bloom
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    24 * pulse,
    'rgba(254, 249, 195, 0.78)',
    'rgba(249, 115, 22, 0.45)',
    'rgba(220, 38, 38, 0)',
    0.38,
  );

  // Outer fluttering crimson-orange flame wake
  const wave = Math.sin(t * 28 + projectile.id) * 2.2;
  const outerTail = ctx.createLinearGradient(-28 * pulse, 0, 5, 0);
  outerTail.addColorStop(0, 'rgba(185, 28, 28, 0)');
  outerTail.addColorStop(0.45, 'rgba(239, 68, 68, 0.56)');
  outerTail.addColorStop(1, 'rgba(251, 146, 60, 0.85)');
  ctx.fillStyle = outerTail;
  ctx.beginPath();
  ctx.moveTo(-28 * pulse, wave * 0.55);
  ctx.quadraticCurveTo(-11, 7.2 * pulse + wave * 0.3, 4, 3.2);
  ctx.quadraticCurveTo(-11, -7.2 * pulse + wave * 0.3, -28 * pulse, wave * 0.55);
  ctx.closePath();
  ctx.fill();

  // Inner hot golden flame tongue
  const innerTail = ctx.createLinearGradient(-18 * pulse, 0, 4, 0);
  innerTail.addColorStop(0, 'rgba(249, 115, 22, 0)');
  innerTail.addColorStop(0.5, 'rgba(251, 191, 36, 0.65)');
  innerTail.addColorStop(1, 'rgba(255, 251, 235, 0.92)');
  ctx.fillStyle = innerTail;
  ctx.beginPath();
  ctx.moveTo(-18 * pulse, -wave * 0.35);
  ctx.quadraticCurveTo(-7, 3.8 * pulse, 3.5, 1.5);
  ctx.quadraticCurveTo(-7, -3.8 * pulse, -18 * pulse, -wave * 0.35);
  ctx.closePath();
  ctx.fill();

  // Dancing embers trailing behind the fireball
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 4.5 + i * 0.25 + projectile.id * 0.13) % 1;
    const ex = -6 - phase * 22;
    const ey = Math.sin(phase * 9 + i * 2.1 + projectile.id) * (3 + phase * 3.5);
    const er = (1.6 - phase * 1.0) * pulse;
    ctx.fillStyle = phase < 0.45 ? '#fef08a' : '#fb923c';
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.45, er), 0, TAU);
    ctx.fill();
  }

  // Rolling molten magma core
  ctx.globalCompositeOperation = 'source-over';
  const coreGrad = ctx.createRadialGradient(-1.8, -1.6, 0.6, 0, 0, 7.6 * pulse);
  coreGrad.addColorStop(0, '#fffef2');
  coreGrad.addColorStop(0.32, '#fef08a');
  coreGrad.addColorStop(0.68, '#f97316');
  coreGrad.addColorStop(1, '#dc2626');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 7.4 * pulse, 0, TAU);
  ctx.fill();

  // Rolling lava-crust swirl spots inside core
  ctx.save();
  ctx.rotate(spin);
  ctx.fillStyle = 'rgba(153, 27, 27, 0.42)';
  ctx.beginPath();
  ctx.arc(2.4, 1.2, 2.0, 0, TAU);
  ctx.arc(-2.6, -1.5, 1.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(-1.4, -1.6, 2.0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawStarProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const spin = t * 5.2 + projectile.id * 0.9;
  const size = 10.2 + 0.9 * Math.sin(t * 12 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Violet-gold stardust comet tail aligned with velocity
  ctx.save();
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';
  const tailGrad = ctx.createLinearGradient(-32, 0, 4, 0);
  tailGrad.addColorStop(0, 'rgba(126, 34, 206, 0)');
  tailGrad.addColorStop(0.45, 'rgba(192, 132, 252, 0.44)');
  tailGrad.addColorStop(0.82, 'rgba(253, 224, 71, 0.65)');
  tailGrad.addColorStop(1, 'rgba(255, 251, 235, 0.85)');
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(-32, 0);
  ctx.quadraticCurveTo(-12, 5.2, 3, 2.2);
  ctx.quadraticCurveTo(-12, -5.2, -32, 0);
  ctx.closePath();
  ctx.fill();

  // Twinkling stardust motes in the comet wake
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 3.8 + i * 0.25 + projectile.id * 0.17) % 1;
    const dx = -7 - phase * 24;
    const dy = Math.sin(phase * 8 + i * 2.4) * (2.5 + phase * 3.2);
    const sr = (2.2 - phase * 1.4) * (0.7 + 0.3 * Math.sin(t * 16 + i));
    drawCrossStar(
      ctx,
      dx,
      dy,
      Math.max(0.6, sr),
      Math.max(0.2, sr * 0.25),
      t * 3 + i,
      i % 2 === 0 ? '#fef08a' : '#e9d5ff',
    );
  }
  ctx.restore();

  // Soft outer astral violet halo
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    size * 2.45,
    'rgba(254, 249, 195, 0.56)',
    'rgba(192, 132, 252, 0.34)',
    'rgba(88, 28, 135, 0)',
    0.38,
  );

  // Rotating 8-point celestial star core (4 primary long rays + 4 secondary medium rays)
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(spin);

  const starGrad = ctx.createRadialGradient(-1.2, -1.2, 0.6, 0, 0, size);
  starGrad.addColorStop(0, '#ffffff');
  starGrad.addColorStop(0.28, '#fef08a');
  starGrad.addColorStop(0.64, '#c084fc');
  starGrad.addColorStop(1, '#7e22ce');
  ctx.fillStyle = starGrad;
  ctx.beginPath();
  for (let i = 0; i < 16; i += 1) {
    let r: number;
    if ((i & 3) === 0) {
      r = size; // 4 primary spikes
    } else if ((i & 1) === 0) {
      r = size * 0.66; // 4 diagonal spikes
    } else {
      r = size * 0.28; // inner valley
    }
    const a = (i * Math.PI) / 8;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Bright pure-white celestial nucleus
  ctx.fillStyle = '#fffef7';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawHellArrowProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.92 + 0.1 * Math.sin(t * 22 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Additive fiery aura & spiraling flame wake
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    2,
    0,
    18 * pulse,
    'rgba(254, 243, 199, 0.76)',
    'rgba(249, 115, 22, 0.44)',
    'rgba(220, 38, 38, 0)',
    0.38,
  );

  // Streamlined flame comet tail
  const tailGrad = ctx.createLinearGradient(-28 * pulse, 0, 4, 0);
  tailGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
  tailGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.56)');
  tailGrad.addColorStop(1, 'rgba(253, 224, 71, 0.88)');
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(-28 * pulse, 0);
  ctx.quadraticCurveTo(-10, 4.8 * pulse, 3, 2.0);
  ctx.quadraticCurveTo(-10, -4.8 * pulse, -28 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  // Additive spiral ribbon & spark flecks winding behind the arrow
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let i = 0; i <= 10; i += 1) {
    const u = i / 10;
    const sx = -24 * u - 2;
    const sy = Math.sin(u * 10 - t * 24 + projectile.id) * (2.6 * (1 - u * 0.35));
    if (i === 0) {
      ctx.moveTo(sx, sy);
    } else {
      ctx.lineTo(sx, sy);
    }
  }
  ctx.stroke();

  for (let i = 0; i < 3; i += 1) {
    const u = (t * 4.2 + i * 0.33 + projectile.id * 0.11) % 1;
    const sx = -6 - u * 20;
    const sy = Math.cos(u * 11 - t * 20 + i * 2) * 3.2;
    ctx.fillStyle = u < 0.5 ? '#fef08a' : '#fb923c';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.5, 1.4 - u * 0.9), 0, TAU);
    ctx.fill();
  }

  // Molten crimson-gold shaft
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(-11, -1.2, 16, 2.4);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(-10, -1, 14, 1.2);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(-6, -0.7, 9, 0.8);

  // Fiery swept fletching
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-8, -1);
  ctx.lineTo(-14, -4.4);
  ctx.lineTo(-11, -1);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, 1);
  ctx.lineTo(-14, 4.4);
  ctx.lineTo(-11, 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(-12, -3, 3, 1.4);
  ctx.fillRect(-12, 1.6, 3, 1.4);

  // Incandescent barbed golden arrowhead
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(3.5, -4.8);
  ctx.lineTo(5.2, 0);
  ctx.lineTo(3.5, 4.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(11.8, 0);
  ctx.lineTo(5, -2.8);
  ctx.lineTo(6, 0);
  ctx.lineTo(5, 2.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(6.5, -1.2);
  ctx.lineTo(6.5, 1.2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawExcaliburBeamProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.94 + 0.08 * Math.sin(t * 18 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Broad radiant golden halo behind the sword wave
  drawRadialGlow(
    ctx,
    2,
    0,
    26 * pulse,
    'rgba(255, 251, 224, 0.62)',
    'rgba(250, 204, 21, 0.34)',
    'rgba(217, 119, 6, 0)',
    0.42,
  );

  // Large symmetric golden crescent sword-wave centered slightly aft so the arc thrusts forward
  const cx = -10;
  const rOut = 21 * pulse;

  // Outer warm golden wave glow
  const outerGrad = ctx.createLinearGradient(cx + 4, 0, cx + rOut + 2, 0);
  outerGrad.addColorStop(0, 'rgba(217, 119, 6, 0.12)');
  outerGrad.addColorStop(0.55, 'rgba(250, 204, 21, 0.62)');
  outerGrad.addColorStop(1, 'rgba(254, 240, 138, 0.94)');
  drawCrescentArc(ctx, cx, 0, rOut + 2.2, 11.5, -Math.PI * 0.48, Math.PI * 0.48, outerGrad, 18, 0);

  // Mid vivid hallowed gold crescent
  const midGrad = ctx.createLinearGradient(cx + 8, 0, cx + rOut, 0);
  midGrad.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
  midGrad.addColorStop(0.6, 'rgba(254, 240, 138, 0.92)');
  midGrad.addColorStop(1, 'rgba(255, 255, 240, 1)');
  drawCrescentArc(ctx, cx, 0, rOut, 7.2, -Math.PI * 0.44, Math.PI * 0.44, midGrad, 18, 0);

  // Blazing pure-white leading razor edge
  drawCrescentArc(
    ctx,
    cx + 1.2,
    0,
    rOut - 0.5,
    2.6,
    -Math.PI * 0.36,
    Math.PI * 0.36,
    '#ffffff',
    14,
    0,
  );

  // Two trailing holy cross stars orbiting gently behind the crescent wave
  const bob1 = Math.sin(t * 14 + projectile.id) * 2.4;
  const bob2 = Math.cos(t * 12 + projectile.id * 1.7) * 2.6;
  const s1x = -12;
  const s1y = -6.5 + bob1;
  const s2x = -19;
  const s2y = 5.8 + bob2;

  drawCrossStar(ctx, s1x, s1y, 5.4, 1.1, t * 3.4, 'rgba(253, 224, 71, 0.72)');
  drawCrossStar(ctx, s1x, s1y, 3.8, 0.85, t * 3.4, '#ffffff');

  drawCrossStar(ctx, s2x, s2y, 4.4, 0.9, -t * 3.0 + 0.6, 'rgba(253, 224, 71, 0.65)');
  drawCrossStar(ctx, s2x, s2y, 3.0, 0.7, -t * 3.0 + 0.6, '#fffef5');

  ctx.restore();
}

function drawEnergyLaserProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
  isTwinLaser: boolean,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const speed = Math.hypot(projectile.vx, projectile.vy);
  const length = isTwinLaser
    ? Math.min(44, Math.max(22, speed * 0.055))
    : Math.min(56, Math.max(26, speed * 0.065));
  const pulse = 0.88 + 0.14 * Math.sin(now * 0.028 + projectile.id);
  const tipX = 10;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Outer heat halo enveloping the front and body
  drawRadialGlow(
    ctx,
    0,
    0,
    (isTwinLaser ? 19 : 22) * pulse,
    isTwinLaser ? 'rgba(255, 228, 230, 0.62)' : 'rgba(254, 202, 202, 0.6)',
    isTwinLaser ? 'rgba(244, 63, 94, 0.34)' : 'rgba(220, 38, 38, 0.34)',
    'rgba(127, 29, 29, 0)',
    0.38,
  );

  ctx.lineCap = 'round';

  // Outer diffuse laser heat sheath
  const outerGrad = ctx.createLinearGradient(-length, 0, tipX, 0);
  outerGrad.addColorStop(0, isTwinLaser ? 'rgba(225, 29, 72, 0)' : 'rgba(185, 28, 28, 0)');
  outerGrad.addColorStop(0.35, isTwinLaser ? 'rgba(244, 63, 94, 0.45)' : 'rgba(220, 38, 38, 0.5)');
  outerGrad.addColorStop(1, isTwinLaser ? 'rgba(251, 113, 133, 0.72)' : 'rgba(239, 68, 68, 0.72)');
  ctx.strokeStyle = outerGrad;
  ctx.lineWidth = (isTwinLaser ? 8.2 : 9.4) * pulse;
  ctx.beginPath();
  ctx.moveTo(-length, 0);
  ctx.lineTo(tipX, 0);
  ctx.stroke();

  // Intense main laser column
  const midGrad = ctx.createLinearGradient(-length, 0, tipX, 0);
  midGrad.addColorStop(0, isTwinLaser ? 'rgba(244, 63, 94, 0.15)' : 'rgba(239, 68, 68, 0.18)');
  midGrad.addColorStop(0.45, isTwinLaser ? 'rgba(251, 113, 133, 0.92)' : 'rgba(248, 113, 113, 0.95)');
  midGrad.addColorStop(1, '#ffe4e6');
  ctx.strokeStyle = midGrad;
  ctx.lineWidth = isTwinLaser ? 3.8 : 4.2;
  ctx.beginPath();
  ctx.moveTo(-length * 0.95, 0);
  ctx.lineTo(tipX, 0);
  ctx.stroke();

  // White-hot plasma core
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-length * 0.8, 0);
  ctx.lineTo(tipX - 0.5, 0);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // High-energy leading tip flare & cross glint
  drawRadialGlow(
    ctx,
    tipX,
    0,
    7.5 * pulse,
    'rgba(255, 255, 255, 0.96)',
    isTwinLaser ? 'rgba(251, 113, 133, 0.65)' : 'rgba(248, 113, 113, 0.65)',
    'rgba(220, 38, 38, 0)',
    0.42,
  );
  drawCrossStar(ctx, tipX, 0, 5.2 * pulse, 1.0, 0, '#ffffff');

  ctx.restore();
}

/**
 * Crisp crimson-white mini laser bolt fired by summoned mini-twins.
 */
function drawMinionLaserProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const speed = Math.hypot(projectile.vx, projectile.vy);
  const length = Math.min(26, Math.max(12, speed * 0.04));
  const pulse = 0.9 + 0.12 * Math.sin(now * 0.032 + projectile.id * 1.7);
  const tipX = 7;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Soft red outer bloom.
  drawRadialGlow(
    ctx,
    0,
    0,
    13 * pulse,
    'rgba(254, 226, 226, 0.6)',
    'rgba(239, 68, 68, 0.32)',
    'rgba(127, 29, 29, 0)',
    0.4,
  );

  ctx.lineCap = 'round';
  // Outer red beam sheath.
  const outer = ctx.createLinearGradient(-length, 0, tipX, 0);
  outer.addColorStop(0, 'rgba(239, 68, 68, 0)');
  outer.addColorStop(0.42, 'rgba(239, 68, 68, 0.7)');
  outer.addColorStop(1, 'rgba(252, 165, 165, 0.92)');
  ctx.strokeStyle = outer;
  ctx.lineWidth = 5.4 * pulse;
  ctx.beginPath();
  ctx.moveTo(-length, 0);
  ctx.lineTo(tipX, 0);
  ctx.stroke();

  // Bright rose body.
  const mid = ctx.createLinearGradient(-length, 0, tipX, 0);
  mid.addColorStop(0, 'rgba(248, 113, 113, 0.15)');
  mid.addColorStop(0.55, 'rgba(239, 68, 68, 0.95)');
  mid.addColorStop(1, '#ffe4e6');
  ctx.strokeStyle = mid;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-length * 0.92, 0);
  ctx.lineTo(tipX, 0);
  ctx.stroke();

  // White-hot core.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-length * 0.74, 0);
  ctx.lineTo(tipX - 0.5, 0);
  ctx.stroke();

  // Leading tip flare and cross glint for a crisp pixel-readable head.
  drawRadialGlow(
    ctx,
    tipX,
    0,
    5.5 * pulse,
    'rgba(255, 255, 255, 0.96)',
    'rgba(254, 202, 202, 0.66)',
    'rgba(239, 68, 68, 0)',
    0.42,
  );
  drawCrossStar(ctx, tipX, 0, 3.6 * pulse, 0.8, 0, '#ffffff');
  ctx.lineCap = 'butt';
  ctx.restore();
}

function drawCursedFlameProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.14 * Math.sin(t * 22 + projectile.id);
  const spin = t * 7.4 + projectile.id;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Twisting toxic cursed-flame wake behind velocity
  ctx.save();
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  const sway = Math.sin(t * 24 + projectile.id) * 2.8;
  const wakeGrad = ctx.createLinearGradient(-28 * pulse, 0, 4, 0);
  wakeGrad.addColorStop(0, 'rgba(21, 128, 61, 0)');
  wakeGrad.addColorStop(0.45, 'rgba(34, 197, 94, 0.54)');
  wakeGrad.addColorStop(1, 'rgba(134, 239, 172, 0.88)');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(-28 * pulse, sway);
  ctx.bezierCurveTo(-18, -6.5 * pulse - sway * 0.4, -7, 6.8 * pulse + sway * 0.4, 4, 2.5);
  ctx.bezierCurveTo(-7, -6.8 * pulse + sway * 0.4, -18, 6.5 * pulse - sway * 0.4, -28 * pulse, sway);
  ctx.closePath();
  ctx.fill();

  // Drifting toxic green wisp sparks
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 3.8 + i * 0.25 + projectile.id * 0.19) % 1;
    const px = -6 - phase * 22;
    const py = Math.sin(phase * 10 + t * 8 + i * 2.1) * (3.2 + phase * 3.0);
    ctx.fillStyle = phase < 0.4 ? '#dcfce7' : '#4ade80';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.5, 1.7 - phase * 1.1), 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Necrotic emerald outer aura
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    20 * pulse,
    'rgba(220, 252, 231, 0.86)',
    'rgba(34, 197, 94, 0.56)',
    'rgba(21, 128, 61, 0)',
    0.42,
  );

  // Rotating cursed emerald fire ring (3 curved flame tongues orbiting core)
  ctx.save();
  ctx.rotate(spin);
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.78)';
  ctx.lineWidth = 1.9;
  for (let i = 0; i < 3; i += 1) {
    const aStart = (i * TAU) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, 8.2 * pulse, aStart, aStart + Math.PI * 0.44);
    ctx.stroke();
  }
  ctx.restore();

  // Eerie glowing green ghost-fire core
  ctx.globalCompositeOperation = 'source-over';
  const coreGrad = ctx.createRadialGradient(-1.2, -1.2, 0.5, 0, 0, 6.2 * pulse);
  coreGrad.addColorStop(0, '#f0fdf4');
  coreGrad.addColorStop(0.38, '#86efac');
  coreGrad.addColorStop(0.75, '#22c55e');
  coreGrad.addColorStop(1, '#15803d');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 5.8 * pulse, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-1.1, -1.2, 1.7, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawArrowProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  if (projectile.color) {
    // Glowing shadow-violet demonite arrow with additive energy wake
    const pulse = 0.92 + 0.1 * Math.sin(now * 0.02 + projectile.id);
    ctx.globalCompositeOperation = 'lighter';

    drawRadialGlow(
      ctx,
      1,
      0,
      14 * pulse,
      'rgba(243, 232, 255, 0.52)',
      'rgba(168, 85, 247, 0.32)',
      'rgba(88, 28, 135, 0)',
      0.42,
    );

    const trailGrad = ctx.createLinearGradient(-24, 0, 5, 0);
    trailGrad.addColorStop(0, 'rgba(126, 34, 206, 0)');
    trailGrad.addColorStop(0.5, 'rgba(168, 85, 247, 0.48)');
    trailGrad.addColorStop(1, 'rgba(233, 213, 255, 0.85)');
    ctx.fillStyle = trailGrad;
    ctx.beginPath();
    ctx.moveTo(-24 * pulse, 0);
    ctx.quadraticCurveTo(-8, 3.8, 4, 1.4);
    ctx.quadraticCurveTo(-8, -3.8, -24 * pulse, 0);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    // Dark demonite shaft with luminous violet core
    ctx.fillStyle = '#4c1d95';
    ctx.fillRect(-10, -1.1, 15, 2.2);
    ctx.fillStyle = projectile.color;
    ctx.fillRect(-9, -0.7, 13, 1.1);

    // Sleek energy fletching
    ctx.fillStyle = '#9333ea';
    ctx.beginPath();
    ctx.moveTo(-7, -1);
    ctx.lineTo(-12.5, -3.8);
    ctx.lineTo(-10, -1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 1);
    ctx.lineTo(-12.5, 3.8);
    ctx.lineTo(-10, 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e9d5ff';
    ctx.fillRect(-11, -2.5, 2.5, 0.9);
    ctx.fillRect(-11, 1.6, 2.5, 0.9);

    // Crystalline glowing arrowhead
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(3.8, -4.2);
    ctx.lineTo(5.2, 0);
    ctx.lineTo(3.8, 4.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#faf5ff';
    ctx.beginPath();
    ctx.moveTo(10.8, 0);
    ctx.lineTo(5.2, -2.0);
    ctx.lineTo(5.2, 2.0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    return;
  }

  // Standard finely crafted wooden arrow with subtle slipstream wind-tail
  const windGrad = ctx.createLinearGradient(-20, 0, -4, 0);
  windGrad.addColorStop(0, 'rgba(248, 250, 252, 0)');
  windGrad.addColorStop(1, 'rgba(241, 245, 249, 0.32)');
  ctx.fillStyle = windGrad;
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-7, -2.4);
  ctx.lineTo(-7, 2.4);
  ctx.closePath();
  ctx.fill();

  // Wooden shaft with warm top highlight
  ctx.fillStyle = '#6b3f1d';
  ctx.fillRect(-9, -1, 14, 2);
  ctx.fillStyle = '#c9935b';
  ctx.fillRect(-9, -1, 13, 1);

  // Feathered fletching (crisp angled vanes + barb shading)
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-6, -1);
  ctx.lineTo(-11.5, -3.5);
  ctx.lineTo(-9.5, -1);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6, 1);
  ctx.lineTo(-11.5, 3.5);
  ctx.lineTo(-9.5, 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-10.5, -2.5, 2.2, 0.8);
  ctx.fillRect(-10.5, 1.7, 2.2, 0.8);

  // Polished steel arrowhead with specular top facet
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(4, -3.8);
  ctx.lineTo(5, 0);
  ctx.lineTo(4, 3.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(4.6, -2.6);
  ctx.lineTo(5.4, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawTerraBeamProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.09 * Math.sin(t * 18 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  drawRadialGlow(
    ctx,
    0,
    0,
    28 * pulse,
    'rgba(236, 253, 245, 0.75)',
    'rgba(16, 185, 129, 0.42)',
    'rgba(5, 150, 105, 0)',
    0.45,
  );

  // Outer sweeping emerald crescent wave
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
  ctx.lineWidth = 10 * pulse;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-8, 0, 21, -Math.PI * 0.46, Math.PI * 0.46);
  ctx.stroke();

  // Mid glowing jade-gold blade
  ctx.strokeStyle = 'rgba(167, 243, 208, 0.95)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(-7, 0, 21, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();

  // Pure white incandescent core
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-6, 0, 21, -Math.PI * 0.34, Math.PI * 0.34);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Trailing emerald & gold cross stars
  drawCrossStar(ctx, -16, -6, 4.5, 1.1, t * 5, '#6ee7b7');
  drawCrossStar(ctx, -22, 5, 3.8, 0.9, -t * 6, '#fef08a');
  ctx.restore();
}

function drawPrimeBombProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.03 + projectile.id);
  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    14 + pulse * 4,
    'rgba(254, 215, 170, 0.55)',
    'rgba(249, 115, 22, 0.32)',
    'rgba(220, 38, 38, 0)',
    0.45,
  );
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = pulse > 0.5 ? '#ef4444' : '#facc15';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawIceBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.94 + 0.1 * Math.sin(t * 22 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Sharp glowing frost aura.
  drawRadialGlow(
    ctx,
    0,
    0,
    18 * pulse,
    'rgba(240, 249, 255, 0.74)',
    'rgba(56, 189, 248, 0.44)',
    'rgba(2, 132, 199, 0)',
    0.4,
  );

  // Streamlined icy slipstream wake.
  const wakeGrad = ctx.createLinearGradient(-28 * pulse, 0, 4, 0);
  wakeGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  wakeGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.5)');
  wakeGrad.addColorStop(1, 'rgba(224, 242, 254, 0.88)');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(-28 * pulse, 0);
  ctx.quadraticCurveTo(-11, 5.2 * pulse, 4, 2.1);
  ctx.quadraticCurveTo(-11, -5.2 * pulse, -28 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  // Icy sparkling wake motes.
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 4.4 + i * 0.26 + projectile.id * 0.17) % 1;
    const dx = -6 - phase * 21;
    const dy = Math.sin(phase * 9 + i * 2.2 + projectile.id) * (2.4 + phase * 3.1);
    const sr = (2.3 - phase * 1.4) * (0.7 + 0.3 * Math.sin(t * 17 + i));
    drawCrossStar(
      ctx,
      dx,
      dy,
      Math.max(0.6, sr),
      Math.max(0.2, sr * 0.25),
      t * 3.2 + i,
      i % 2 === 0 ? '#e0f2fe' : '#7dd3fc',
    );
  }

  // Crystalline frost blade bolt body.
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(2, -5);
  ctx.lineTo(-5, 0);
  ctx.lineTo(2, 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(11.5, 0);
  ctx.lineTo(2.4, -3.6);
  ctx.lineTo(-3.4, 0);
  ctx.lineTo(2.4, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(2.8, -2.3);
  ctx.lineTo(-1.8, 0);
  ctx.lineTo(2.8, 2.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(8.4, 0);
  ctx.lineTo(2.8, -1.1);
  ctx.lineTo(0.6, 0);
  ctx.lineTo(2.8, 1.1);
  ctx.closePath();
  ctx.fill();

  // Frozen facet seam & tip glint.
  ctx.strokeStyle = 'rgba(240, 249, 255, 0.9)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-1.4, 0);
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(-2, -1, 3, 1);

  ctx.globalCompositeOperation = 'lighter';
  drawCrossStar(ctx, 13.5, 0, 4.6 * pulse, 0.9, 0, '#ffffff');
  drawCrossStar(ctx, 13.5, 0, 6.4 * pulse, 0.6, Math.PI * 0.25, 'rgba(125, 211, 252, 0.7)');

  ctx.restore();
}

function drawChaosBallProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.9 + 0.14 * Math.sin(t * 13 + projectile.id * 1.7);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.globalCompositeOperation = 'lighter';

  // Trailing violet sorcery wake.
  ctx.save();
  ctx.rotate(angle);
  for (let i = 0; i < 4; i += 1) {
    const u = (i + 1) / 5;
    const wobble = Math.sin(t * 7.5 + i * 1.4 + projectile.id) * 2.1;
    drawRadialGlow(
      ctx,
      -u * 17,
      wobble,
      9.5 * (1 - u * 0.55),
      `rgba(216, 180, 254, ${(0.37 * (1 - u * 0.7)).toFixed(3)})`,
      `rgba(147, 51, 234, ${(0.22 * (1 - u * 0.6)).toFixed(3)})`,
      'rgba(59, 7, 100, 0)',
      0.45,
    );
  }
  ctx.restore();

  // Pulsing dark-purple / magenta arcane bloom.
  drawRadialGlow(
    ctx,
    0,
    0,
    17 * pulse,
    'rgba(245, 208, 254, 0.72)',
    'rgba(168, 85, 247, 0.44)',
    'rgba(59, 7, 100, 0)',
    0.42,
  );

  // Swirling chaos ring.
  ctx.strokeStyle = `rgba(232, 121, 249, ${(0.5 + 0.24 * Math.sin(t * 9.2)).toFixed(3)})`;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.5 * pulse, 6.4 * pulse, t * 2.2 + projectile.id * 0.4, 0, TAU);
  ctx.stroke();

  // Orbiting goblin-sorcery motes.
  for (let i = 0; i < 3; i += 1) {
    const a = t * 4.6 + (i * TAU) / 3 + projectile.id;
    const rr = 7.2 + Math.sin(t * 6 + i) * 1.4;
    drawCrossStar(
      ctx,
      Math.cos(a) * rr,
      Math.sin(a) * rr,
      2.4 + (i % 2) * 0.8,
      0.55,
      a,
      i % 2 === 0 ? 'rgba(245, 208, 254, 0.92)' : 'rgba(192, 38, 211, 0.85)',
    );
  }

  // Solid dark magic core with a hot magenta heart.
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#2e1065';
  ctx.beginPath();
  ctx.arc(0, 0, 6.4 * pulse, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#6b21a8';
  ctx.beginPath();
  ctx.arc(0, 0, 4.9 * pulse, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d946ef';
  ctx.beginPath();
  ctx.arc(-0.7, -0.7, 2.6 * pulse, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fdf4ff';
  ctx.beginPath();
  ctx.arc(-1.1, -1.1, 1.05, 0, TAU);
  ctx.fill();

  // Crackling violet rim.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(240, 171, 252, 0.7)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, 6.4 * pulse, t * 1.7, t * 1.7 + Math.PI * 1.4);
  ctx.stroke();
  ctx.restore();
}

function drawMartianLaserProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.94 + 0.08 * Math.sin(t * 24 + projectile.id * 1.9);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Aft cyan-yellow bloom.
  drawRadialGlow(
    ctx,
    -5,
    0,
    19 * pulse,
    'rgba(236, 254, 255, 0.66)',
    'rgba(6, 182, 212, 0.4)',
    'rgba(8, 145, 178, 0)',
    0.42,
  );

  // Blazing tapered sci-fi beam bolt.
  const beam = ctx.createLinearGradient(-22, 0, 20, 0);
  beam.addColorStop(0, 'rgba(8, 145, 178, 0)');
  beam.addColorStop(0.28, 'rgba(6, 182, 212, 0.46)');
  beam.addColorStop(0.68, 'rgba(254, 240, 138, 0.82)');
  beam.addColorStop(1, 'rgba(236, 254, 255, 0.98)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(4, -5.4);
  ctx.lineTo(-16, -2.5);
  ctx.lineTo(-22, 0);
  ctx.lineTo(-16, 2.5);
  ctx.lineTo(4, 5.4);
  ctx.closePath();
  ctx.fill();

  // Inner cyan bolt and white-hot core.
  const inner = ctx.createLinearGradient(-15, 0, 18, 0);
  inner.addColorStop(0, 'rgba(34, 211, 238, 0)');
  inner.addColorStop(0.45, 'rgba(34, 211, 238, 0.9)');
  inner.addColorStop(1, '#ecfeff');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(2, -2.6);
  ctx.lineTo(-14, -1.2);
  ctx.lineTo(-14, 1.2);
  ctx.lineTo(2, 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-15, -0.8, 32, 1.6);

  // Yellow energy rings traveling down the beam.
  for (let i = 0; i < 3; i += 1) {
    const rx = -11 + i * 8.5;
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(254, 240, 138, 0.78)' : 'rgba(165, 243, 252, 0.76)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(rx, 0, 1.3, 3.9 - i * 0.5, 0, 0, TAU);
    ctx.stroke();
  }

  // Glowing muzzle point and racing sparks.
  ctx.fillStyle = '#ecfeff';
  ctx.beginPath();
  ctx.arc(18, 0, 2.5 * pulse, 0, TAU);
  ctx.fill();
  drawCrossStar(ctx, 16.5, 0, 5.2 * pulse, 1.0, 0, 'rgba(254, 240, 138, 0.9)');
  drawCrossStar(ctx, 16.5, 0, 3.1 * pulse, 0.65, Math.PI * 0.25, '#ffffff');
  for (let i = 0; i < 4; i += 1) {
    const u = (t * 2.8 + i * 0.25 + projectile.id * 0.13) % 1;
    ctx.fillStyle = u < 0.5 ? '#a5f3fc' : '#fef08a';
    ctx.fillRect(-18 + u * 30, (i % 2 === 0 ? -1 : 1) * (2.5 + u * 2), 1.2, 1.2);
  }
  ctx.restore();
}

function drawVampireKnifeProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const spin = angle + t * 17 + projectile.id * 0.8;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.globalCompositeOperation = 'lighter';

  // Scarlet afterimage tail streaming behind the spinning blade.
  ctx.save();
  ctx.rotate(angle);
  for (let i = 0; i < 4; i += 1) {
    const u = (i + 1) / 4;
    drawRadialGlow(
      ctx,
      -u * 17,
      Math.sin(t * 9 + i * 1.7 + projectile.id) * 1.8,
      7.4 * (1 - u * 0.5),
      `rgba(254, 205, 211, ${(0.42 * (1 - u * 0.65)).toFixed(3)})`,
      `rgba(225, 29, 72, ${(0.26 * (1 - u * 0.55)).toFixed(3)})`,
      'rgba(127, 29, 29, 0)',
      0.45,
    );
  }
  ctx.restore();

  // Ruby corona around the blade.
  drawRadialGlow(
    ctx,
    0,
    0,
    12.5,
    'rgba(255, 228, 230, 0.72)',
    'rgba(244, 63, 94, 0.4)',
    'rgba(159, 18, 57, 0)',
    0.44,
  );

  ctx.rotate(spin);

  // Curved crimson throwing knife.
  const blade = ctx.createLinearGradient(-6, -3, 11, 0);
  blade.addColorStop(0, '#7f1d1d');
  blade.addColorStop(0.45, '#e11d48');
  blade.addColorStop(0.82, '#fda4af');
  blade.addColorStop(1, '#ffe4e6');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(11.5, 0);
  ctx.quadraticCurveTo(3.5, -4.1, -4.5, -2.5);
  ctx.lineTo(-2.2, 0);
  ctx.lineTo(-4.5, 2.5);
  ctx.quadraticCurveTo(3.5, 4.1, 11.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#4c0519';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Dark grip, guard and pommel.
  ctx.fillStyle = '#450a0a';
  ctx.fillRect(-9.5, -1.4, 5.4, 2.8);
  ctx.fillStyle = '#9f1239';
  ctx.fillRect(-4.9, -2.3, 1.6, 4.6);
  ctx.fillStyle = '#fda4af';
  ctx.fillRect(-9.1, -1, 0.7, 2);
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(-10, 0, 1.4, 0, TAU);
  ctx.fill();

  // Razor highlight and spinning glint.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255, 228, 230, 0.9)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(10, -0.5);
  ctx.quadraticCurveTo(3.2, -2.4, -2.8, -1.7);
  ctx.stroke();
  drawCrossStar(ctx, 11.5, 0, 3.8, 0.8, spin, '#ffffff');
  drawCrossStar(ctx, 11.5, 0, 5.6, 0.55, spin + Math.PI * 0.25, 'rgba(244, 63, 94, 0.7)');
  ctx.restore();
}

function drawShadowflameDaggerProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const flicker = 0.86 + 0.14 * Math.sin(t * 19 + projectile.id * 2.3);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.globalCompositeOperation = 'lighter';

  // Flickering violet-magenta flame wake.
  ctx.save();
  ctx.rotate(angle);
  for (let i = 0; i < 5; i += 1) {
    const u = (i + 1) / 5;
    const fx = -u * 18;
    const fy = Math.sin(t * 12 + i * 1.6 + projectile.id) * 2.6 * u;
    drawRadialGlow(
      ctx,
      fx,
      fy,
      7.5 * (1 - u * 0.45) * flicker,
      `rgba(245, 208, 254, ${(0.4 * (1 - u * 0.6)).toFixed(3)})`,
      `rgba(192, 38, 211, ${(0.26 * (1 - u * 0.55)).toFixed(3)})`,
      'rgba(59, 7, 100, 0)',
      0.45,
    );
    if (i < 3) {
      const tongue = ctx.createLinearGradient(fx, fy - 6, fx, fy + 5);
      tongue.addColorStop(0, 'rgba(240, 171, 252, 0)');
      tongue.addColorStop(0.55, 'rgba(217, 70, 239, 0.55)');
      tongue.addColorStop(1, 'rgba(126, 34, 206, 0.82)');
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.moveTo(fx - 2, fy + 5);
      ctx.quadraticCurveTo(fx - 3.4, fy, fx + 0.6, fy - 6.5);
      ctx.quadraticCurveTo(fx + 2.4, fy - 1, fx + 2.6, fy + 5);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Witchfire corona.
  drawRadialGlow(
    ctx,
    0,
    0,
    13.5 * flicker,
    'rgba(245, 208, 254, 0.68)',
    'rgba(168, 85, 247, 0.42)',
    'rgba(59, 7, 100, 0)',
    0.43,
  );

  ctx.rotate(angle + Math.sin(t * 16 + projectile.id) * 0.18);

  // Obsidian curved dagger.
  const blade = ctx.createLinearGradient(-6, -3, 10, 0);
  blade.addColorStop(0, '#09090b');
  blade.addColorStop(0.42, '#2e1065');
  blade.addColorStop(0.78, '#7e22ce');
  blade.addColorStop(1, '#f0abfc');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.quadraticCurveTo(3, -4.3, -4.8, -2.4);
  ctx.lineTo(-2.4, 0);
  ctx.lineTo(-4.8, 2.4);
  ctx.quadraticCurveTo(3, 4.3, 10.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#581c87';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(-9, -1.5, 5.2, 3);
  ctx.fillStyle = '#3b0764';
  ctx.fillRect(-4.6, -2.4, 1.5, 4.8);
  ctx.fillStyle = '#e879f9';
  ctx.fillRect(-8.8, -1.1, 0.7, 2.2);
  ctx.beginPath();
  ctx.arc(-9.6, 0, 1.5, 0, TAU);
  ctx.fill();

  // Glowing shadowflame edge and sparks.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(240, 171, 252, 0.92)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(9.2, -0.4);
  ctx.quadraticCurveTo(3, -2.5, -2.8, -1.6);
  ctx.stroke();
  drawCrossStar(ctx, 10, 0, 3.6 * flicker, 0.8, angle, 'rgba(253, 244, 255, 0.96)');
  drawCrossStar(
    ctx,
    7.5,
    0,
    5.6 * flicker,
    0.5,
    angle + Math.PI * 0.25,
    'rgba(217, 70, 239, 0.72)',
  );
  for (let i = 0; i < 3; i += 1) {
    const a = t * 8 + i * 2.1 + projectile.id;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 208, 254, 0.9)' : 'rgba(192, 38, 211, 0.8)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 7, Math.sin(a) * 5, 0.9, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawInfluxBeamProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.95 + 0.07 * Math.sin(t * 20 + projectile.id * 1.4);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Huge cyan-gold electric bloom.
  drawRadialGlow(
    ctx,
    -2,
    0,
    34 * pulse,
    'rgba(236, 254, 255, 0.58)',
    'rgba(6, 182, 212, 0.36)',
    'rgba(8, 145, 178, 0)',
    0.42,
  );

  const cx = -11;
  const rOut = 23 * pulse;

  // Outer cyan plasma sword-wave.
  const cyanGrad = ctx.createLinearGradient(cx + 4, 0, cx + rOut + 3, 0);
  cyanGrad.addColorStop(0, 'rgba(8, 145, 178, 0.1)');
  cyanGrad.addColorStop(0.55, 'rgba(6, 182, 212, 0.66)');
  cyanGrad.addColorStop(1, 'rgba(165, 243, 252, 0.96)');
  drawCrescentArc(ctx, cx, 0, rOut + 2.4, 12.5, -Math.PI * 0.49, Math.PI * 0.49, cyanGrad, 20, 0);

  // Golden inner plasma crescent.
  const goldGrad = ctx.createLinearGradient(cx + 8, 0, cx + rOut, 0);
  goldGrad.addColorStop(0, 'rgba(161, 98, 7, 0.16)');
  goldGrad.addColorStop(0.58, 'rgba(250, 204, 21, 0.76)');
  goldGrad.addColorStop(1, 'rgba(254, 240, 138, 1)');
  drawCrescentArc(ctx, cx + 0.6, 0, rOut - 0.4, 7.8, -Math.PI * 0.45, Math.PI * 0.45, goldGrad, 20, 0);

  // Blinding white-hot leading edge.
  drawCrescentArc(
    ctx,
    cx + 1.4,
    0,
    rOut - 1.8,
    2.9,
    -Math.PI * 0.36,
    Math.PI * 0.36,
    '#ffffff',
    16,
    0,
  );

  // Crackling energy arcs around the wave.
  ctx.save();
  ctx.translate(cx, 0);
  const sparkTick = Math.floor(now * 0.06);
  drawArcLightning(
    ctx,
    rOut + 3.4,
    -Math.PI * 0.46,
    Math.PI * 0.46,
    16,
    3.4,
    sparkTick,
    'rgba(165, 243, 252, 0.9)',
    1.3,
  );
  drawArcLightning(
    ctx,
    rOut + 0.4,
    -Math.PI * 0.4,
    Math.PI * 0.4,
    12,
    2.4,
    sparkTick + 31,
    'rgba(254, 240, 138, 0.86)',
    0.9,
  );
  ctx.restore();

  // Crackling energy sparks and sci-fi cross stars.
  for (let i = 0; i < 7; i += 1) {
    const a = -Math.PI * 0.44 + (i / 6) * Math.PI * 0.88;
    const rr = rOut + (i % 2 === 0 ? 4.5 : 1.5);
    drawCrossStar(
      ctx,
      cx + Math.cos(a) * rr,
      Math.sin(a) * rr,
      (2.6 + (i % 3) * 1.1) * pulse,
      0.6 * pulse,
      a + Math.PI * 0.25,
      i % 2 === 0 ? '#a5f3fc' : '#fef08a',
    );
  }

  ctx.restore();
}

function drawStarfuryStarProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const pulse = 0.94 + 0.08 * Math.sin(t * 18 + projectile.id * 1.6);
  const spin = t * 7.2 + projectile.id * 0.9;
  const wave = Math.sin(t * 14 + projectile.id * 2.3) * 1.8;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Blazing pink-gold head bloom.
  drawRadialGlow(
    ctx,
    2,
    0,
    27 * pulse,
    'rgba(255, 247, 237, 0.82)',
    'rgba(244, 114, 182, 0.46)',
    'rgba(190, 24, 93, 0)',
    0.38,
  );

  // Long comet tail streaming behind the falling star.
  const outerTail = ctx.createLinearGradient(-50 * pulse, 0, 5, 0);
  outerTail.addColorStop(0, 'rgba(126, 34, 206, 0)');
  outerTail.addColorStop(0.35, 'rgba(244, 114, 182, 0.34)');
  outerTail.addColorStop(0.75, 'rgba(251, 207, 232, 0.72)');
  outerTail.addColorStop(1, 'rgba(255, 251, 235, 0.96)');
  ctx.fillStyle = outerTail;
  ctx.beginPath();
  ctx.moveTo(-50 * pulse, 0);
  ctx.quadraticCurveTo(-22, 7.5 * pulse + wave, 4, 4.2);
  ctx.quadraticCurveTo(-22, -7.5 * pulse + wave, -50 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  const innerTail = ctx.createLinearGradient(-34 * pulse, 0, 4, 0);
  innerTail.addColorStop(0, 'rgba(253, 224, 71, 0)');
  innerTail.addColorStop(0.5, 'rgba(253, 224, 71, 0.56)');
  innerTail.addColorStop(1, 'rgba(255, 255, 255, 0.98)');
  ctx.fillStyle = innerTail;
  ctx.beginPath();
  ctx.moveTo(-34 * pulse, 0);
  ctx.quadraticCurveTo(-15, 3.6 * pulse - wave * 0.4, 4, 1.8);
  ctx.quadraticCurveTo(-15, -3.6 * pulse - wave * 0.4, -34 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  // Hot white core streak down the comet.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-26 * pulse, 0);
  ctx.lineTo(5, 0);
  ctx.stroke();

  // Sparkle trail falling away from the tail.
  for (let i = 0; i < 8; i += 1) {
    const phase = (t * 1.8 + i * 0.16 + projectile.id * 0.11) % 1;
    const sx = -8 - phase * 42;
    const sy = Math.sin(phase * 11 + i * 2.4 + projectile.id) * (2.4 + phase * 5.4);
    const sr = (1.7 - phase * 1.05) * pulse;
    if (sr <= 0.15) {
      continue;
    }
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#f9a8d4';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fill();
    if (i % 3 === 0) {
      drawCrossStar(ctx, sx, sy, sr * 2.6, sr * 0.35, phase * 2.4, 'rgba(255, 255, 255, 0.86)');
    }
  }

  // Rotating five-point magenta-gold star body.
  ctx.save();
  ctx.rotate(spin);
  drawFivePointStar(ctx, 11.5 * pulse, 5.2 * pulse, 0, 'rgba(244, 114, 182, 0.96)');
  drawFivePointStar(ctx, 8.4 * pulse, 3.8 * pulse, Math.PI * 0.18, '#fde047');
  drawFivePointStar(ctx, 4.4 * pulse, 1.9 * pulse, Math.PI * 0.34, '#ffffff');
  ctx.restore();

  // Blazing halo star and orbiting sparkles.
  drawCrossStar(ctx, 0, 0, 19 * pulse, 1.4, t * 3.1, 'rgba(253, 224, 71, 0.46)');
  drawCrossStar(ctx, 0, 0, 13 * pulse, 0.9, -t * 2.4, 'rgba(255, 255, 255, 0.82)');
  for (let i = 0; i < 3; i += 1) {
    const a = t * 5.5 + i * 2.1 + projectile.id;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#f472b6';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 8, Math.sin(a) * 8, 1, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function drawHarpyFeatherProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const pulse = 0.94 + 0.08 * Math.sin(t * 16 + projectile.id * 2.1);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Soft sky-blue blade bloom.
  drawRadialGlow(
    ctx,
    0,
    0,
    17 * pulse,
    'rgba(224, 242, 254, 0.74)',
    'rgba(56, 189, 248, 0.38)',
    'rgba(49, 46, 129, 0)',
    0.4,
  );

  // Razor feather silhouette: sharp tip at the front, quill at the rear.
  const feather = ctx.createLinearGradient(-11, 0, 15, 0);
  feather.addColorStop(0, '#312e81');
  feather.addColorStop(0.35, '#1d4ed8');
  feather.addColorStop(0.72, '#38bdf8');
  feather.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = feather;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.quadraticCurveTo(6, -5.4, -7, -2.7);
  ctx.lineTo(-11, 0);
  ctx.lineTo(-7, 2.7);
  ctx.quadraticCurveTo(6, 5.4, 15, 0);
  ctx.closePath();
  ctx.fill();

  // Indigo edge fletching and a glowing icy rachis.
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(14, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.96)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(13, 0);
  ctx.stroke();
  for (let i = 0; i < 5; i += 1) {
    const bx = 4 - i * 3.1;
    const spread = 2.5 + i * 0.45;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(125, 211, 252, 0.82)' : 'rgba(129, 140, 248, 0.78)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx - 2.2, -spread);
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx - 2.2, spread);
    ctx.stroke();
  }

  // White-hot leading point and violet-blue sparkle trail.
  drawCrossStar(ctx, 14, 0, 5.4 * pulse, 0.8, angle, 'rgba(255, 255, 255, 0.94)');
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 2.4 + i * 0.2 + projectile.id * 0.13) % 1;
    const sx = -9 - phase * 20;
    const sy = Math.sin(phase * 8.5 + i * 2.2) * (1.4 + phase * 3);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(186, 230, 253, 0.9)' : 'rgba(129, 140, 248, 0.82)';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.3, 1.2 - phase * 0.7), 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

/** v1.4.0 Solar Eruption: blazing orange-gold fiery lance with ember trail. */
function drawSolarFlareProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.14 * Math.sin(t * 21 + projectile.id * 1.7);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Broad solar corona bloom.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    27 * pulse,
    'rgba(254, 249, 195, 0.86)',
    'rgba(249, 115, 22, 0.5)',
    'rgba(154, 52, 18, 0)',
    0.42,
  );

  // Fluttering flame tail streaming behind the lance.
  const wave = Math.sin(t * 26 + projectile.id) * 2.6;
  const tail = ctx.createLinearGradient(-30 * pulse, 0, 3, 0);
  tail.addColorStop(0, 'rgba(154, 52, 18, 0)');
  tail.addColorStop(0.4, 'rgba(249, 115, 22, 0.62)');
  tail.addColorStop(0.82, 'rgba(253, 224, 71, 0.88)');
  tail.addColorStop(1, 'rgba(255, 251, 235, 0.98)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-30 * pulse, wave * 0.5);
  ctx.quadraticCurveTo(-12, 8 + wave * 0.25, 6, 2.6);
  ctx.quadraticCurveTo(9, 0, 6, -2.6);
  ctx.quadraticCurveTo(-12, -8 + wave * 0.25, -30 * pulse, wave * 0.5);
  ctx.closePath();
  ctx.fill();

  // Segmented white-hot spear core.
  const core = ctx.createLinearGradient(-12, 0, 12, 0);
  core.addColorStop(0, 'rgba(249, 115, 22, 0)');
  core.addColorStop(0.4, '#fdba74');
  core.addColorStop(0.78, '#fef08a');
  core.addColorStop(1, '#ffffff');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(15 * pulse, 0);
  ctx.lineTo(2, -3.2);
  ctx.lineTo(-9, -1.6);
  ctx.lineTo(-9, 1.6);
  ctx.lineTo(2, 3.2);
  ctx.closePath();
  ctx.fill();

  // Trailing embers.
  for (let i = 0; i < 7; i += 1) {
    const phase = (t * 3.4 + i * 0.19 + projectile.id * 0.11) % 1;
    const ex = -5 - phase * 26;
    const ey = Math.sin(phase * 9.5 + i * 2.3 + projectile.id) * (2.4 + phase * 4);
    ctx.fillStyle = phase < 0.4 ? '#fef08a' : '#fb923c';
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.4, (1.8 - phase) * pulse), 0, TAU);
    ctx.fill();
  }

  drawCrossStar(ctx, 12 * pulse, 0, 5.4 * pulse, 0.9, angle, 'rgba(254, 240, 138, 0.9)');
  ctx.restore();
}

/** v1.4.0 Vortex Beater: razor-fast glowing cyan-teal energy pulse bolt. */
function drawVortexBulletProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.1 * Math.sin(t * 30 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  drawRadialGlow(
    ctx,
    0,
    0,
    16 * pulse,
    'rgba(204, 251, 241, 0.9)',
    'rgba(20, 184, 166, 0.5)',
    'rgba(13, 148, 136, 0)',
    0.42,
  );

  // Hypersonic teal streak.
  const streak = ctx.createLinearGradient(-24, 0, 6, 0);
  streak.addColorStop(0, 'rgba(13, 148, 136, 0)');
  streak.addColorStop(0.45, 'rgba(45, 212, 191, 0.56)');
  streak.addColorStop(0.82, 'rgba(153, 246, 228, 0.92)');
  streak.addColorStop(1, '#ffffff');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.lineTo(3, -2.6);
  ctx.lineTo(9, 0);
  ctx.lineTo(3, 2.6);
  ctx.closePath();
  ctx.fill();

  // Bright bolt head.
  ctx.fillStyle = '#f0fdfa';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(2, -2.2);
  ctx.lineTo(2, 2.2);
  ctx.closePath();
  ctx.fill();

  // Razor shock-wave ticks.
  for (let i = 0; i < 3; i += 1) {
    const bx = -4 - i * 6;
    const h = 4 - i * 0.9;
    ctx.strokeStyle = i === 0 ? 'rgba(204, 251, 241, 0.9)' : 'rgba(94, 234, 212, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(bx, -h);
    ctx.lineTo(bx + 2.4, 0);
    ctx.lineTo(bx, h);
    ctx.stroke();
  }

  drawCrossStar(ctx, 9, 0, 4.6 * pulse, 0.7, angle, '#ffffff');
  ctx.restore();
}

/** v1.4.0 Vortex Beater rocket: homing turquoise missile with spiral exhaust. */
function drawVortexRocketProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.1 * Math.sin(t * 24 + projectile.id * 1.4);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Thruster exhaust cone.
  const exhaust = ctx.createLinearGradient(-30, 0, -4, 0);
  exhaust.addColorStop(0, 'rgba(13, 148, 136, 0)');
  exhaust.addColorStop(0.4, 'rgba(45, 212, 191, 0.5)');
  exhaust.addColorStop(0.82, 'rgba(153, 246, 228, 0.94)');
  exhaust.addColorStop(1, '#ffffff');
  ctx.fillStyle = exhaust;
  ctx.beginPath();
  ctx.moveTo(-30 * pulse, 0);
  ctx.quadraticCurveTo(-16, -4.6, -4, -2.4);
  ctx.lineTo(-4, 2.4);
  ctx.quadraticCurveTo(-16, 4.6, -30 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  // Spiral exhaust rings.
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 2.8 + i * 0.2 + projectile.id * 0.1) % 1;
    const ex = -6 - phase * 22;
    const spin = phase * 8 + i * 1.3;
    const ey = Math.sin(spin) * (2.6 + phase * 2.4);
    ctx.fillStyle = i % 2 === 0 ? '#99f6e4' : '#5eead4';
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.4, (1.8 - phase) * pulse), 0, TAU);
    ctx.fill();
  }

  drawRadialGlow(
    ctx,
    0,
    0,
    18 * pulse,
    'rgba(204, 251, 241, 0.7)',
    'rgba(20, 184, 166, 0.36)',
    'rgba(13, 148, 136, 0)',
    0.45,
  );

  // Missile body.
  ctx.globalCompositeOperation = 'source-over';
  const body = ctx.createLinearGradient(-10, -4, 10, 4);
  body.addColorStop(0, '#042f2e');
  body.addColorStop(0.5, '#0f766e');
  body.addColorStop(1, '#2dd4bf');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(5, -3.6);
  ctx.lineTo(-8, -3.2);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-8, 3.2);
  ctx.lineTo(5, 3.6);
  ctx.closePath();
  ctx.fill();

  // Fins.
  ctx.fillStyle = '#115e59';
  ctx.beginPath();
  ctx.moveTo(-7, -3.2);
  ctx.lineTo(-12, -6.2);
  ctx.lineTo(-9.5, -1.2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 3.2);
  ctx.lineTo(-12, 6.2);
  ctx.lineTo(-9.5, 1.2);
  ctx.closePath();
  ctx.fill();

  // Glowing nose sensor and hull stripes.
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#ccfbf1';
  ctx.beginPath();
  ctx.arc(8.5, 0, 2.1 * pulse, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#5eead4';
  ctx.fillRect(-3, -1, 7, 1);
  ctx.fillStyle = '#99f6e4';
  ctx.fillRect(-5, 1.6, 4, 0.9);
  drawCrossStar(ctx, 9, 0, 4.4 * pulse, 0.7, angle, '#ffffff');
  ctx.restore();
}

/** v1.4.0 Nebula Arcanum: large swirling cosmic singularity with star rings. */
function drawNebulaOrbProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const pulse = 1 + 0.08 * Math.sin(t * 9 + projectile.id * 1.3);
  const spin = t * 3.2 + projectile.id * 0.7;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Deep cosmic bloom.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    34 * pulse,
    'rgba(245, 208, 254, 0.8)',
    'rgba(192, 84, 252, 0.42)',
    'rgba(88, 28, 135, 0)',
    0.42,
  );

  // Swirling accretion wisps.
  for (let i = 0; i < 5; i += 1) {
    const a = spin * (i % 2 === 0 ? 1 : -1.2) + (i / 5) * TAU;
    const r = 15 + (i % 3) * 3.5;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(232, 121, 249, 0.66)' : 'rgba(192, 132, 252, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + Math.PI * 0.8);
    ctx.stroke();
  }

  // Orbiting star rings.
  for (let ring = 0; ring < 3; ring += 1) {
    const r = (17 + ring * 5) * pulse;
    ctx.save();
    ctx.rotate(spin * (ring === 1 ? -1.35 : 1) + ring * 0.55);
    ctx.strokeStyle =
      ring === 0
        ? 'rgba(245, 208, 254, 0.86)'
        : ring === 1
          ? 'rgba(232, 121, 249, 0.62)'
          : 'rgba(192, 132, 252, 0.42)';
    ctx.lineWidth = ring === 0 ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * (0.42 + ring * 0.05), 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Singularity core.
  ctx.globalCompositeOperation = 'source-over';
  const core = ctx.createRadialGradient(-2.4, -2.4, 0.8, 0, 0, 11 * pulse);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.28, '#f5d0fe');
  core.addColorStop(0.62, '#e879f9');
  core.addColorStop(1, '#7e22ce');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 11 * pulse, 0, TAU);
  ctx.fill();

  // Inner star cluster and rim glints.
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#f5d0fe';
  ctx.fillRect(-3.5, -2.5, 2, 2);
  ctx.fillRect(3.5, 2.5, 1.8, 1.8);
  ctx.fillRect(1.5, -5.5, 1.4, 1.4);
  for (let i = 0; i < 4; i += 1) {
    const a = spin * 0.9 + (i / 4) * TAU;
    const rr = 20 + (i % 2) * 4;
    drawCrossStar(
      ctx,
      Math.cos(a) * rr,
      Math.sin(a) * rr * 0.7,
      2.4 + (i % 2) * 1.2,
      0.5,
      a,
      i % 2 === 0 ? '#f5d0fe' : '#c084fc',
    );
  }
  ctx.restore();
}

/** v1.4.0 Celestial enemy bolt: radiant energy lance tinted by projectile.color. */
function drawCelestialBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.13 * Math.sin(t * 18 + projectile.id * 2.1);
  const color = projectile.color ?? '#38bdf8';

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  drawRadialGlow(
    ctx,
    0,
    0,
    20 * pulse,
    'rgba(255, 255, 255, 0.9)',
    color,
    'rgba(76, 29, 149, 0)',
    0.46,
  );

  // Tapered celestial energy lance.
  const lance = ctx.createLinearGradient(-22 * pulse, 0, 12, 0);
  lance.addColorStop(0, 'rgba(76, 29, 149, 0)');
  lance.addColorStop(0.5, color);
  lance.addColorStop(1, '#ffffff');
  ctx.fillStyle = lance;
  ctx.beginPath();
  ctx.moveTo(-22 * pulse, 0);
  ctx.quadraticCurveTo(-6, -5.2 * pulse, 8, -1.8);
  ctx.lineTo(13, 0);
  ctx.lineTo(8, 1.8);
  ctx.quadraticCurveTo(-6, 5.2 * pulse, -22 * pulse, 0);
  ctx.closePath();
  ctx.fill();

  // White-hot core.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(1, 0, 6.4, 1.5, 0, 0, TAU);
  ctx.fill();

  // Crackling arcs and drifting motes.
  const seed = Math.floor(now * 0.04);
  drawArcLightning(
    ctx,
    11 * pulse,
    -0.9,
    0.9,
    6,
    2.4,
    seed + projectile.id,
    'rgba(224, 242, 254, 0.8)',
    0.9,
  );
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 3.8 + i * 0.2 + projectile.id * 0.17) % 1;
    const ex = -4 - phase * 20;
    const ey = Math.sin(phase * 10 + i * 2.4) * (1.6 + phase * 2.8);
    ctx.fillStyle = i % 2 === 0 ? '#e0f2fe' : color;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(0.35, 1.4 - phase * 0.9), 0, TAU);
    ctx.fill();
  }
  drawCrossStar(ctx, 11, 0, 5.2 * pulse, 0.8, angle, '#ffffff');
  ctx.restore();
}

/** v2.13.0 Queen Slime: lustrous pink gelatin crystal droplet with inner facets. */
function drawQueenGelProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.12 * Math.sin(t * 16 + projectile.id * 1.7);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Saturated pink bloom with a cool violet rim.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    17 * pulse,
    'rgba(253, 242, 248, 0.9)',
    'rgba(244, 114, 182, 0.5)',
    'rgba(147, 51, 234, 0)',
    0.44,
  );

  // Wobbling gel droplet body.
  ctx.fillStyle = 'rgba(219, 39, 119, 0.92)';
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.quadraticCurveTo(4, -6.4 * pulse, -3, -4.2);
  ctx.quadraticCurveTo(-8, -2, -7, 0);
  ctx.quadraticCurveTo(-8, 2, -3, 4.2);
  ctx.quadraticCurveTo(4, 6.4 * pulse, 9, 0);
  ctx.closePath();
  ctx.fill();

  // Translucent magenta core and glassy highlight.
  ctx.fillStyle = 'rgba(244, 114, 182, 0.95)';
  ctx.beginPath();
  ctx.ellipse(-1, 0, 5.8, 3.6, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(251, 207, 232, 0.95)';
  ctx.beginPath();
  ctx.ellipse(-2.8, -1.6, 2.2, 1.1, -0.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-3, -2, 1.6, 1.2);

  // Hard pixel facets inside the jelly.
  ctx.fillStyle = 'rgba(168, 85, 247, 0.75)';
  ctx.beginPath();
  ctx.moveTo(1, -3.4);
  ctx.lineTo(4, 0);
  ctx.lineTo(1, 3.4);
  ctx.lineTo(-1, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillRect(0, -1, 1.4, 1);
  ctx.fillRect(2.2, 1.4, 1.1, 1);

  // Dripping gel beads trailing behind.
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 4.6 + i * 0.27 + projectile.id * 0.13) % 1;
    const bx = -6 - phase * 16;
    const by = Math.sin(phase * 9 + i * 2.2) * (1.4 + phase * 2.4);
    ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#fbcfe8';
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(0.5, 1.7 - phase * 1.1), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** v2.13.0 Golem: thin white-hot solar laser with a molten gold sheath. */
function drawGolemLaserProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const speed = Math.hypot(projectile.vx, projectile.vy);
  const length = Math.min(56, Math.max(28, speed * 0.065));
  const pulse = 0.9 + 0.12 * Math.sin(now * 0.03 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Sun-gold heat halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    18 * pulse,
    'rgba(254, 249, 195, 0.72)',
    'rgba(251, 146, 60, 0.4)',
    'rgba(194, 65, 12, 0)',
    0.4,
  );

  ctx.lineCap = 'round';
  // Broad translucent outer beam.
  const outer = ctx.createLinearGradient(-length, 0, 10, 0);
  outer.addColorStop(0, 'rgba(194, 65, 12, 0)');
  outer.addColorStop(0.45, 'rgba(249, 115, 22, 0.45)');
  outer.addColorStop(1, 'rgba(251, 191, 36, 0.82)');
  ctx.strokeStyle = outer;
  ctx.lineWidth = 8.4 * pulse;
  ctx.beginPath();
  ctx.moveTo(-length, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();

  // Intense gold-orange main column.
  const mid = ctx.createLinearGradient(-length, 0, 10, 0);
  mid.addColorStop(0, 'rgba(245, 158, 11, 0.12)');
  mid.addColorStop(0.5, 'rgba(251, 191, 36, 0.95)');
  mid.addColorStop(1, '#fef08a');
  ctx.strokeStyle = mid;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-length * 0.94, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();

  // Incandescent white core.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-length * 0.76, 0);
  ctx.lineTo(9.4, 0);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Blazing leading tip.
  drawRadialGlow(
    ctx,
    10,
    0,
    8 * pulse,
    'rgba(255, 255, 255, 0.98)',
    'rgba(251, 191, 36, 0.68)',
    'rgba(234, 88, 12, 0)',
    0.42,
  );
  drawCrossStar(ctx, 10, 0, 5.4 * pulse, 0.9, 0, '#ffffff');

  // Sun-gold sparks falling away from the beam.
  for (let i = 0; i < 4; i += 1) {
    const phase = (now * 0.0032 + i * 0.25 + projectile.id * 0.11) % 1;
    const sx = -phase * length * 0.85;
    const sy = Math.sin(phase * 7 + i * 1.9) * 2.6;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.restore();
}

/** v2.13.0 Duke Fishron: crystalline sea-blue bubble with white glints. */
function drawFishronBubbleProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const pulse = 1 + 0.08 * Math.sin(t * 7 + projectile.id * 1.3);
  const radius = 6 * pulse;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Cool outer bloom.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    15 * pulse,
    'rgba(224, 242, 254, 0.66)',
    'rgba(56, 189, 248, 0.34)',
    'rgba(3, 105, 161, 0)',
    0.46,
  );

  // Glassy bubble body with a transparent heart.
  const body = ctx.createRadialGradient(-1.6, -2, 0.4, 0, 0, radius);
  body.addColorStop(0, 'rgba(240, 249, 255, 0.22)');
  body.addColorStop(0.62, 'rgba(56, 189, 248, 0.18)');
  body.addColorStop(0.88, 'rgba(14, 165, 233, 0.55)');
  body.addColorStop(1, 'rgba(186, 230, 253, 0.95)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();

  // Crisp rim and inner caustic ring.
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.92)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 0.4, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(1.4, 1.2, radius * 0.62, 0.5, 2.5);
  ctx.stroke();

  // White specular highlights (large upper-left, small lower-right).
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-2.4, -2.6, 2.3, 1.35, -0.55, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(2.6, 2.2, 0.85, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.fillRect(-3.4, -3.4, 1.2, 1.2);

  // Tiny satellite bubbles drifting in the wake.
  for (let i = 0; i < 3; i += 1) {
    const phase = (t * 3.2 + i * 0.31 + projectile.id * 0.19) % 1;
    const bx = -phase * 16;
    const by = Math.sin(phase * 8 + i * 2.1) * (2 + phase * 2);
    ctx.strokeStyle = `rgba(186, 230, 253, ${(0.85 - phase * 0.6).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(0.6, 2 - phase * 1.3), 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** v2.13.0 Duke Fishron: leaping cyan shark silhouette with a splash wake. */
function drawSharkronProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const wiggle = Math.sin(t * 18 + projectile.id * 2.1);
  const pulse = 1 + 0.08 * Math.sin(t * 22 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Sea-cyan wake glow.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    -2,
    0,
    15 * pulse,
    'rgba(165, 243, 252, 0.7)',
    'rgba(6, 182, 212, 0.38)',
    'rgba(8, 51, 68, 0)',
    0.44,
  );

  // Foaming splash trail behind the shark.
  ctx.fillStyle = 'rgba(224, 242, 254, 0.74)';
  for (let i = 0; i < 4; i += 1) {
    const phase = (t * 4 + i * 0.24 + projectile.id * 0.13) % 1;
    const bx = -8 - phase * 18;
    const by = Math.sin(phase * 10 + i * 2.4) * (1.4 + phase * 2.8);
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(0.4, 1.8 - phase * 1.2), 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(103, 232, 249, 0.55)';
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-4, -5.4 * pulse);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 5.4 * pulse);
  ctx.closePath();
  ctx.fill();

  // Shark body silhouette.
  ctx.fillStyle = '#0e7490';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.quadraticCurveTo(6, -5.4, 0, -4.2);
  ctx.lineTo(-6, -2.2 + wiggle * 1.2);
  ctx.lineTo(-11, -4 + wiggle * 1.8);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-11, 4 + wiggle * 1.8);
  ctx.lineTo(-6, 2.2 + wiggle * 1.2);
  ctx.lineTo(0, 4.2);
  ctx.quadraticCurveTo(6, 5.4, 10, 0);
  ctx.closePath();
  ctx.fill();

  // Lighter belly and back.
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.quadraticCurveTo(4, -3.1, -1, -2.4);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-1, 2.4);
  ctx.quadraticCurveTo(4, 3.1, 8.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a5f3fc';
  ctx.beginPath();
  ctx.moveTo(7, 0.6);
  ctx.quadraticCurveTo(3, 2.2, -2, 1.6);
  ctx.lineTo(-5, 0.4);
  ctx.quadraticCurveTo(1, 0.2, 7, 0.6);
  ctx.closePath();
  ctx.fill();

  // Dorsal fin, pectoral fin and tail flukes.
  ctx.fillStyle = '#155e75';
  ctx.beginPath();
  ctx.moveTo(1, -4.1);
  ctx.lineTo(-1, -8.6);
  ctx.lineTo(-4, -3.4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1, 3.6);
  ctx.lineTo(-2, 7.4);
  ctx.lineTo(-4, 3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-14, -4.4);
  ctx.lineTo(-12, 0);
  ctx.lineTo(-14, 4.4);
  ctx.closePath();
  ctx.fill();

  // Predatory eye, gill and needle teeth.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(5, -1.8, 2, 1.6);
  ctx.fillStyle = '#082f49';
  ctx.fillRect(6, -1.5, 1, 1.1);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(3, -1.4, 1, 3.4);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(8.2, 0.9, 1.6, 0.8);
  ctx.fillRect(6.6, 1.3, 1.2, 0.7);
  drawCrossStar(ctx, 9.4, 0, 3.4 * pulse, 0.6, angle, '#ffffff');
  ctx.restore();
}

/** v2.13.0 Empress of Light: phase-shifting prismatic diamond star bolt. */
function drawPrismaticBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.14 * Math.sin(t * 20 + projectile.id * 1.9);
  const hue = (t * 130 + projectile.id * 47) % 360;
  const hue2 = (hue + 70) % 360;
  const hue3 = (hue + 155) % 360;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Rainbow bloom halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    18 * pulse,
    'rgba(255, 255, 255, 0.86)',
    `hsla(${hue.toFixed(0)}, 92%, 70%, 0.5)`,
    `hsla(${hue2.toFixed(0)}, 92%, 55%, 0)`,
    0.44,
  );

  // Iridescent flowing tail.
  for (let i = 0; i < 7; i += 1) {
    const phase = i / 7;
    const tx = -3 - phase * 21;
    const ty = Math.sin(phase * 7 + t * 12 + projectile.id) * (0.6 + phase * 2.3);
    const tailHue = (hue + phase * 170) % 360;
    ctx.fillStyle = `hsla(${tailHue.toFixed(0)}, 95%, 68%, ${(0.92 - phase * 0.8).toFixed(3)})`;
    const size = Math.max(0.7, 2.8 - phase * 1.9);
    ctx.fillRect(tx - size * 0.5, ty - size * 0.5, size, size);
  }

  // Diamond star core with two chromatic facets.
  ctx.fillStyle = `hsl(${hue.toFixed(0)}, 96%, 72%)`;
  ctx.beginPath();
  ctx.moveTo(10 * pulse, 0);
  ctx.lineTo(2, -5.2 * pulse);
  ctx.lineTo(-7, 0);
  ctx.lineTo(2, 5.2 * pulse);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `hsl(${hue3.toFixed(0)}, 96%, 62%)`;
  ctx.beginPath();
  ctx.moveTo(10 * pulse, 0);
  ctx.lineTo(2, 5.2 * pulse);
  ctx.lineTo(-7, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `hsl(${hue2.toFixed(0)}, 100%, 86%)`;
  ctx.beginPath();
  ctx.moveTo(10 * pulse, 0);
  ctx.lineTo(2, -5.2 * pulse);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();

  // White-hot center and orbiting sparkles.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(2, -2.1);
  ctx.lineTo(-1, 0);
  ctx.lineTo(2, 2.1);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 4; i += 1) {
    const orbit = t * 5 + i * (TAU / 4) + projectile.id;
    const ox = Math.cos(orbit) * 8;
    const oy = Math.sin(orbit) * 5.5;
    ctx.fillStyle = `hsl(${((hue + i * 90) % 360).toFixed(0)}, 100%, 78%)`;
    ctx.fillRect(ox, oy, 1.4, 1.4);
  }
  drawCrossStar(ctx, 8.4, 0, 5 * pulse, 0.8, angle + t, '#ffffff');
  ctx.restore();
}

/** v2.13.0 Empress of Light: needle-thin rainbow / white-gold light lance. */
function drawEtherealLanceProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.92 + 0.1 * Math.sin(t * 26 + projectile.id);
  const hue = (t * 90 + projectile.id * 61) % 360;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Sacred halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    20 * pulse,
    'rgba(255, 255, 255, 0.8)',
    'rgba(254, 240, 138, 0.42)',
    'rgba(244, 114, 182, 0)',
    0.42,
  );

  // Long rainbow sheath.
  const sheath = ctx.createLinearGradient(-38, 0, 14, 0);
  sheath.addColorStop(0, `hsla(${hue.toFixed(0)}, 95%, 65%, 0)`);
  sheath.addColorStop(0.35, `hsla(${hue.toFixed(0)}, 95%, 65%, 0.5)`);
  sheath.addColorStop(0.72, `hsla(${((hue + 90) % 360).toFixed(0)}, 95%, 72%, 0.85)`);
  sheath.addColorStop(1, '#ffffff');
  ctx.fillStyle = sheath;
  ctx.beginPath();
  ctx.moveTo(-38 * pulse, 0);
  ctx.lineTo(-4, -3.8);
  ctx.lineTo(14, 0);
  ctx.lineTo(-4, 3.8);
  ctx.closePath();
  ctx.fill();

  // Pure gold-white central ray.
  const core = ctx.createLinearGradient(-34, 0, 14, 0);
  core.addColorStop(0, 'rgba(254, 240, 138, 0)');
  core.addColorStop(0.5, 'rgba(254, 240, 138, 0.92)');
  core.addColorStop(1, '#ffffff');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(-34 * pulse, 0);
  ctx.lineTo(14, 0);
  ctx.lineTo(-4, 1.7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-28 * pulse, 0);
  ctx.lineTo(13, 0);
  ctx.stroke();

  // Prismatic refraction ticks along the shaft.
  for (let i = 0; i < 5; i += 1) {
    const phase = i / 5;
    const sx = 6 - phase * 34;
    ctx.fillStyle = `hsla(${((hue + phase * 220) % 360).toFixed(0)}, 100%, 80%, 0.9)`;
    ctx.fillRect(sx, (i % 2 === 0 ? -2.2 : 1.6), 2.4, 0.8);
  }

  // Piercing tip glint and trailing motes.
  drawCrossStar(ctx, 13, 0, 6.4 * pulse, 1, 0, '#ffffff');
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 3.4 + i * 0.21 + projectile.id * 0.17) % 1;
    const mx = -4 - phase * 32;
    const my = Math.sin(phase * 9 + i * 2.3) * (1.2 + phase * 2.2);
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#ffffff';
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(0.4, 1.4 - phase * 0.9), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** v2.13.0 Razorblade Typhoon: spinning saw-toothed azure water disc. */
function drawTyphoonBladeProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const spin = now * 0.032 + projectile.id * 1.3;
  const pulse = 1 + 0.1 * Math.sin(t * 18 + projectile.id);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);

  // Cold electric-azure bloom.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    0,
    0,
    22 * pulse,
    'rgba(207, 250, 254, 0.72)',
    'rgba(34, 211, 238, 0.42)',
    'rgba(8, 51, 68, 0)',
    0.44,
  );

  // Expanding water ripple rings.
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    const phase = (t * 2.4 + i * 0.33 + projectile.id * 0.12) % 1;
    ctx.globalAlpha = 0.55 * (1 - phase);
    ctx.beginPath();
    ctx.arc(0, 0, 7 + phase * 15, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.rotate(spin);

  // Outer saw ring with alternating long / short water fangs.
  ctx.fillStyle = '#0891b2';
  ctx.beginPath();
  for (let i = 0; i < 16; i += 1) {
    const a = (i * TAU) / 16;
    const r = (i & 1) === 0 ? 13 * pulse : 8.6;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
  ctx.fill();

  // Inner disc.
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.arc(0, 0, 8.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#67e8f9';
  ctx.beginPath();
  ctx.arc(-1, -1, 6.2, 0, TAU);
  ctx.fill();

  // Spiral water-blade arms.
  ctx.strokeStyle = '#ecfeff';
  ctx.lineWidth = 1.2;
  for (let arm = 0; arm < 4; arm += 1) {
    const base = (arm * TAU) / 4;
    ctx.beginPath();
    for (let s = 0; s <= 8; s += 1) {
      const u = s / 8;
      const a = base + u * 1.7;
      const r = 1.4 + u * 7.6;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (s === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  // White hub with a sharp glint.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#a5f3fc';
  ctx.strokeStyle = '#a5f3fc';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0.3, 4.2);
  ctx.stroke();
  drawCrossStar(ctx, 0, 0, 4.2 * pulse, 0.7, spin, '#ffffff');
  ctx.restore();
}

/** v2.13.0 Empress of Light: soft prismatic star-lantern light cluster. */
function drawNightglowBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const t = now * 0.001;
  const pulse = 1 + 0.1 * Math.sin(t * 6 + projectile.id * 1.4);
  const bob = Math.sin(t * 4 + projectile.id) * 1.6;
  const hue = (t * 80 + projectile.id * 53) % 360;

  ctx.save();
  ctx.translate(projectile.x, projectile.y + bob);
  ctx.rotate(Math.sin(t * 2.2 + projectile.id) * 0.12);
  ctx.globalCompositeOperation = 'lighter';

  // Layered violet / gold halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    20 * pulse,
    'rgba(250, 245, 255, 0.78)',
    'rgba(192, 132, 252, 0.4)',
    'rgba(88, 28, 135, 0)',
    0.46,
  );

  // Soft diamond lantern body.
  ctx.fillStyle = 'rgba(168, 85, 247, 0.8)';
  ctx.beginPath();
  ctx.moveTo(0, -8.6 * pulse);
  ctx.lineTo(6.4, 0);
  ctx.lineTo(0, 8.6 * pulse);
  ctx.lineTo(-6.4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(233, 213, 255, 0.92)';
  ctx.beginPath();
  ctx.moveTo(0, -6.4 * pulse);
  ctx.lineTo(4.4, 0);
  ctx.lineTo(0, 6.4 * pulse);
  ctx.lineTo(-4.4, 0);
  ctx.closePath();
  ctx.fill();

  // Tiny colored lantern facets: pink, gold, cyan, white.
  ctx.fillStyle = '#f472b6';
  ctx.fillRect(-3.4, -2.8, 2.2, 2.2);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(1.2, -3.2, 2, 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-2.8, 1.4, 2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0.8, 1, 2.2, 2.2);

  // Rainbow core orb with a slow wandering hue.
  const core = ctx.createRadialGradient(0, 0, 0.4, 0, 0, 5.2);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.38, `hsl(${hue.toFixed(0)}, 100%, 78%)`);
  core.addColorStop(0.74, `hsla(${((hue + 110) % 360).toFixed(0)}, 100%, 68%, 0.65)`);
  core.addColorStop(1, 'rgba(192, 132, 252, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 5.2 * pulse, 0, TAU);
  ctx.fill();

  // Six-point star filigree and drifting holy motes.
  drawCrossStar(ctx, 0, 0, 7.4 * pulse, 1.4, t * 0.6, 'rgba(255, 255, 255, 0.92)');
  drawCrossStar(ctx, 0, 0, 4.2 * pulse, 0.8, t * 0.6 + Math.PI / 4, 'rgba(254, 240, 138, 0.9)');
  for (let i = 0; i < 5; i += 1) {
    const a = t * 1.8 + i * (TAU / 5) + projectile.id;
    const r = 7 + Math.sin(t * 3 + i) * 2;
    ctx.fillStyle = i % 2 === 0 ? '#fbcfe8' : '#fef08a';
    ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.6, 1.6);
  }
  ctx.restore();
}

/** v2.13.0 Empress of Light: sleek silver-pink enchanted throwing dagger. */
function drawEnchantedDaggerProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const spin = Math.sin(t * 14 + projectile.id) * 0.18;
  const pulse = 1 + 0.1 * Math.sin(t * 18 + projectile.id * 1.5);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle + spin);

  // Pink-silver magic trail.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    -2,
    0,
    14 * pulse,
    'rgba(253, 242, 248, 0.85)',
    'rgba(249, 168, 212, 0.44)',
    'rgba(168, 85, 247, 0)',
    0.44,
  );
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 4 + i * 0.22 + projectile.id * 0.15) % 1;
    const tx = -7 - phase * 16;
    const ty = Math.sin(phase * 8 + i * 2.1) * (0.8 + phase * 1.9);
    ctx.fillStyle = i % 2 === 0 ? '#f9a8d4' : '#fdf2f8';
    ctx.fillRect(tx, ty, Math.max(0.7, 2 - phase * 1.2), Math.max(0.7, 2 - phase * 1.2));
  }

  // Long, sharp silver blade.
  ctx.fillStyle = '#831843';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(2, -3.6);
  ctx.lineTo(-3, -1.8);
  ctx.lineTo(-3, 1.8);
  ctx.lineTo(2, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f1f5f9';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(2, -2.4);
  ctx.lineTo(-2, -1);
  ctx.lineTo(-2, 1);
  ctx.lineTo(2, 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(2, -2.4);
  ctx.lineTo(1, -0.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.moveTo(2, 2.4);
  ctx.lineTo(-2, 1);
  ctx.lineTo(1, 0.4);
  ctx.closePath();
  ctx.fill();

  // Ornate pink guard and wrapped hilt.
  ctx.fillStyle = '#be185d';
  ctx.fillRect(-3.6, -3.6, 2, 7.2);
  ctx.fillStyle = '#f9a8d4';
  ctx.fillRect(-3.4, -3, 1, 6);
  ctx.fillStyle = '#a855f7';
  ctx.fillRect(-8, -1.2, 5, 2.4);
  ctx.fillStyle = '#fbcfe8';
  ctx.fillRect(-7, -0.6, 3, 1.2);
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.moveTo(-8, -1.4);
  ctx.lineTo(-10.4, 0);
  ctx.lineTo(-8, 1.4);
  ctx.closePath();
  ctx.fill();

  // Arcane glint at the tip.
  drawCrossStar(ctx, 11, 0, 4.2 * pulse, 0.7, now * 0.001, '#ffffff');
  ctx.restore();
}

/** v2.15.0 underground Dart Trap projectile: a sharp stone bolt with a venom tip. */
function drawPoisonDartProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 0.94 + 0.1 * Math.sin(t * 22 + projectile.id * 1.7);

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);

  // Soft emerald poison mist bleeding off the trailing end.
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlow(
    ctx,
    -3,
    0,
    13 * pulse,
    'rgba(220, 252, 231, 0.72)',
    'rgba(34, 197, 94, 0.38)',
    'rgba(20, 83, 45, 0)',
    0.45,
  );
  for (let i = 0; i < 5; i += 1) {
    const phase = (t * 5.5 + i * 0.2 + projectile.id * 0.13) % 1;
    const tx = -6 - phase * 13;
    const ty = Math.sin(phase * 9 + i * 2.2 + projectile.id) * (1 + phase * 2.2);
    ctx.globalAlpha = (1 - phase) * 0.7;
    ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#4ade80';
    const size = Math.max(1, 2.4 - phase * 1.5);
    ctx.fillRect(Math.round(tx), Math.round(ty - size * 0.5), size, size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // Shadowed stone shaft with a faceted, sunlit upper ridge.
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(9.5, 0);
  ctx.lineTo(2, -2.6);
  ctx.lineTo(-4, -1.8);
  ctx.lineTo(-5.5, 0);
  ctx.lineTo(-4, 1.8);
  ctx.lineTo(2, 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(2, -1.8);
  ctx.lineTo(-3, -1.2);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-3, 1.2);
  ctx.lineTo(2, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(2, -1.8);
  ctx.lineTo(-2, -1.2);
  ctx.lineTo(2, -0.3);
  ctx.closePath();
  ctx.fill();

  // Chipped stone veins across the shaft.
  ctx.fillStyle = '#334155';
  ctx.fillRect(-2, -0.6, 3, 1);
  ctx.fillRect(2, 0.6, 2, 1);

  // Bright emerald venom head and needle point.
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(6, -2.2);
  ctx.lineTo(4.5, 0);
  ctx.lineTo(6, 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(6.5, -1.6);
  ctx.lineTo(5.5, 0);
  ctx.lineTo(6.5, 1.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#bbf7d0';
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(6.5, -1.4);
  ctx.lineTo(6.5, -0.2);
  ctx.closePath();
  ctx.fill();

  // Venom bead at the very tip.
  ctx.fillStyle = '#dcfce7';
  ctx.fillRect(9, -1, 2, 2);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(10, -1, 1, 1);

  // Small dark stone fletching fins at the tail.
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-5.5, 0);
  ctx.lineTo(-2.5, -2.6);
  ctx.lineTo(-3.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5.5, 0);
  ctx.lineTo(-2.5, 2.6);
  ctx.lineTo(-3.5, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/** v2.16.0 Crystal Storm: high-speed spinning prism shard with a flashing trail. */
function drawCrystalShardBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.13 * Math.sin(t * 24 + projectile.id * 1.7);
  const spin = t * 17 + projectile.id * 0.9;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Prismatic magenta / ice-blue halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    15 * pulse,
    'rgba(255, 255, 255, 0.82)',
    'rgba(244, 114, 182, 0.36)',
    'rgba(56, 189, 248, 0)',
    0.4,
  );

  // Flashing pixel trail: alternating hot pink and ice-blue chips.
  for (let i = 0; i < 6; i += 1) {
    const phase = i / 6;
    const tx = -3 - phase * 17;
    const ty = Math.sin(t * 15 - phase * 7 + projectile.id) * (0.5 + phase * 2.4);
    const flicker = 0.55 + 0.45 * Math.sin(t * 32 + i * 2.1 + projectile.id);
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(249, 168, 212, ${(0.9 - phase * 0.66).toFixed(3)})`
        : `rgba(125, 211, 252, ${(0.82 - phase * 0.6).toFixed(3)})`;
    const size = Math.max(0.9, 3.1 - phase * 2.1) * flicker;
    ctx.fillRect(tx - size * 0.5, ty - size * 0.5, size, size);
  }

  // Spinning faceted prism: dark magenta rim, pink body, blue lit facet.
  ctx.save();
  ctx.rotate(spin);
  ctx.fillStyle = '#9d174d';
  ctx.beginPath();
  ctx.moveTo(9.4 * pulse, 0);
  ctx.lineTo(1.8, -5.6 * pulse);
  ctx.lineTo(-8.4, -1.2);
  ctx.lineTo(-5.2, 3.2);
  ctx.lineTo(2.2, 5.6 * pulse);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.moveTo(7.6 * pulse, 0);
  ctx.lineTo(1.4, -4.2 * pulse);
  ctx.lineTo(-6.6, -0.9);
  ctx.lineTo(-4.2, 2.4);
  ctx.lineTo(2, 4.2 * pulse);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(7.6 * pulse, 0);
  ctx.lineTo(1.4, 4.2 * pulse);
  ctx.lineTo(-4.2, 2.4);
  ctx.lineTo(-6.6, -0.9);
  ctx.lineTo(1.4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#bae6fd';
  ctx.beginPath();
  ctx.moveTo(6.4 * pulse, 0);
  ctx.lineTo(1.4, -3.2 * pulse);
  ctx.lineTo(1.2, 0);
  ctx.closePath();
  ctx.fill();
  // White-hot inner core.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(5.3 * pulse, 0);
  ctx.lineTo(1.2, -1.8);
  ctx.lineTo(-1.6, 0);
  ctx.lineTo(1.2, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sharp 4-point glints orbiting the shard.
  drawCrossStar(
    ctx,
    6.5,
    0,
    4.2 * pulse,
    0.7,
    spin * 0.6,
    'rgba(255, 255, 255, 0.96)',
  );
  ctx.fillStyle = '#fdf2f8';
  ctx.fillRect(-1, -7.2, 1.4, 1.4);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(-2.5, 6.4, 1.4, 1.4);
  ctx.restore();
}

/** v2.16.0 Rainbow Rod: hue-cycling prismatic star with a soft rainbow wake. */
function drawRainbowBoltProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const t = now * 0.001;
  const pulse = 1 + 0.14 * Math.sin(t * 18 + projectile.id * 1.3);
  const hue = (t * 140 + projectile.id * 47) % 360;
  const hue2 = (hue + 55) % 360;
  const hue3 = (hue + 190) % 360;

  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Soft multi-hue outer halo.
  drawRadialGlow(
    ctx,
    0,
    0,
    19 * pulse,
    'rgba(255, 255, 255, 0.88)',
    `hsla(${hue.toFixed(0)}, 96%, 72%, 0.48)`,
    `hsla(${hue2.toFixed(0)}, 96%, 58%, 0)`,
    0.42,
  );

  // Rainbow pixel wake.
  for (let i = 0; i < 8; i += 1) {
    const phase = i / 8;
    const tx = -3 - phase * 22;
    const ty = Math.sin(phase * 8 + t * 11 + projectile.id) * (0.7 + phase * 2.6);
    const tailHue = (hue + phase * 190) % 360;
    const alpha = 0.9 - phase * 0.78;
    ctx.fillStyle = `hsla(${tailHue.toFixed(0)}, 98%, 70%, ${alpha.toFixed(3)})`;
    const size = Math.max(0.8, 2.9 - phase * 2);
    ctx.fillRect(tx - size * 0.5, ty - size * 0.5, size, size);
  }

  // Prismatic star: eight-point cross with an inner diamond.
  drawCrossStar(ctx, 0, 0, 11 * pulse, 2.2, angle + t * 1.4, `hsl(${hue.toFixed(0)}, 100%, 74%)`);
  drawCrossStar(ctx, 0, 0, 6.8 * pulse, 1.2, angle - t * 1.9, '#ffffff');
  ctx.fillStyle = `hsl(${hue3.toFixed(0)}, 100%, 66%)`;
  ctx.beginPath();
  ctx.moveTo(7.2 * pulse, 0);
  ctx.lineTo(1.4, -4.2 * pulse);
  ctx.lineTo(-6.4, 0);
  ctx.lineTo(1.4, 4.2 * pulse);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `hsl(${hue2.toFixed(0)}, 100%, 80%)`;
  ctx.beginPath();
  ctx.moveTo(7.2 * pulse, 0);
  ctx.lineTo(1.4, -4.2 * pulse);
  ctx.lineTo(1.4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(4.6 * pulse, 0);
  ctx.lineTo(1, -2.2);
  ctx.lineTo(-2.4, 0);
  ctx.lineTo(1, 2.2);
  ctx.closePath();
  ctx.fill();

  // Orbiting rainbow motes.
  for (let i = 0; i < 5; i += 1) {
    const orbit = t * 4.6 + (i * TAU) / 5 + projectile.id;
    const ox = Math.cos(orbit) * 9.5;
    const oy = Math.sin(orbit) * 6.5;
    ctx.fillStyle = `hsl(${((hue + i * 72) % 360).toFixed(0)}, 100%, 78%)`;
    ctx.fillRect(ox, oy, 1.5, 1.5);
  }
  ctx.restore();
}

export function drawEnhancedProjectile(
  ctx: CanvasRenderingContext2D,
  projectile: ProjectileEntity,
  now: number,
): void {
  if (drawCelestialProjectile(ctx, projectile, now)) {
    return;
  }
  switch (projectile.kind) {
    case 'fireball':
      drawFireballProjectile(ctx, projectile, now);
      return;
    case 'star':
      drawStarProjectile(ctx, projectile, now);
      return;
    case 'hell_arrow':
      drawHellArrowProjectile(ctx, projectile, now);
      return;
    case 'excalibur_beam':
      drawExcaliburBeamProjectile(ctx, projectile, now);
      return;
    case 'terra_beam':
      drawTerraBeamProjectile(ctx, projectile, now);
      return;
    case 'prime_bomb':
      drawPrimeBombProjectile(ctx, projectile, now);
      return;
    case 'bee_stinger': {
      const ang = Math.atan2(projectile.vy, projectile.vx);
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -2.6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-5, 2.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-3, -1.5, 4, 3);
      ctx.restore();
      return;
    }
    case 'homing_bee': {
      const flap = Math.sin(now * 0.06 + projectile.id * 2) * 3;
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      if (projectile.vx < 0) ctx.scale(-1, 1);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.beginPath();
      ctx.ellipse(-1, -4 + flap * 0.4, 3.5, 2, -0.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 3, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-1.5, -2.5, 2, 5);
      ctx.restore();
      return;
    }
    case 'plantera_seed':
    case 'seedler_shard': {
      const ang = Math.atan2(projectile.vy, projectile.vx);
      const isPink = projectile.kind === 'seedler_shard';
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      ctx.rotate(ang);
      ctx.globalCompositeOperation = 'lighter';
      drawRadialGlow(
        ctx,
        0,
        0,
        10,
        isPink ? 'rgba(253, 242, 248, 0.8)' : 'rgba(220, 252, 231, 0.8)',
        isPink ? 'rgba(236, 72, 153, 0.45)' : 'rgba(74, 222, 128, 0.45)',
        'rgba(0, 0, 0, 0)',
        0.45,
      );
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = isPink ? '#f472b6' : '#4ade80';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-4, -3.2);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-4, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, -1, 4, 2);
      ctx.restore();
      return;
    }
    case 'thorn_ball':
    case 'seedler_nut': {
      const spin = now * 0.012 + projectile.id;
      const isThorn = projectile.kind === 'thorn_ball';
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      ctx.rotate(spin);
      ctx.fillStyle = isThorn ? '#db2777' : '#15803d';
      ctx.beginPath();
      ctx.arc(0, 0, isThorn ? 7 : 6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = isThorn ? '#fbcfe8' : '#bbf7d0';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 6; i += 1) {
        const a = (i * TAU) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
        ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.stroke();
      }
      ctx.fillStyle = isThorn ? '#f472b6' : '#4ade80';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    case 'spore_orb': {
      const pulse = 0.8 + 0.25 * Math.sin(now * 0.01 + projectile.id);
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      ctx.globalCompositeOperation = 'lighter';
      drawRadialGlow(
        ctx,
        0,
        0,
        14 * pulse,
        'rgba(236, 252, 203, 0.85)',
        'rgba(132, 204, 22, 0.45)',
        'rgba(22, 163, 74, 0)',
        0.45,
      );
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#84cc16';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(-1, -1, 1.8, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    case 'flesh_laser':
      drawEnergyLaserProjectile(ctx, projectile, now, false);
      return;
    case 'twin_laser':
      drawEnergyLaserProjectile(ctx, projectile, now, true);
      return;
    case 'cursed_flame':
      drawCursedFlameProjectile(ctx, projectile, now);
      return;
    case 'ice_bolt':
      drawIceBoltProjectile(ctx, projectile, now);
      return;
    case 'chaos_ball':
      drawChaosBallProjectile(ctx, projectile, now);
      return;
    case 'martian_laser':
      drawMartianLaserProjectile(ctx, projectile, now);
      return;
    case 'vampire_knife':
      drawVampireKnifeProjectile(ctx, projectile, now);
      return;
    case 'shadowflame_dagger':
      drawShadowflameDaggerProjectile(ctx, projectile, now);
      return;
    case 'influx_beam':
      drawInfluxBeamProjectile(ctx, projectile, now);
      return;
    case 'minion_laser':
      drawMinionLaserProjectile(ctx, projectile, now);
      return;
    case 'starfury_star':
      drawStarfuryStarProjectile(ctx, projectile, now);
      return;
    case 'harpy_feather':
      drawHarpyFeatherProjectile(ctx, projectile, now);
      return;
    case 'solar_flare':
      drawSolarFlareProjectile(ctx, projectile, now);
      return;
    case 'vortex_bullet':
      drawVortexBulletProjectile(ctx, projectile, now);
      return;
    case 'vortex_rocket':
      drawVortexRocketProjectile(ctx, projectile, now);
      return;
    case 'nebula_orb':
      drawNebulaOrbProjectile(ctx, projectile, now);
      return;
    case 'celestial_bolt':
      drawCelestialBoltProjectile(ctx, projectile, now);
      return;
    case 'queen_gel':
      drawQueenGelProjectile(ctx, projectile, now);
      return;
    case 'golem_laser':
      drawGolemLaserProjectile(ctx, projectile, now);
      return;
    case 'fishron_bubble':
      drawFishronBubbleProjectile(ctx, projectile, now);
      return;
    case 'sharkron':
      drawSharkronProjectile(ctx, projectile, now);
      return;
    case 'prismatic_bolt':
      drawPrismaticBoltProjectile(ctx, projectile, now);
      return;
    case 'ethereal_lance':
      drawEtherealLanceProjectile(ctx, projectile, now);
      return;
    case 'typhoon_blade':
      drawTyphoonBladeProjectile(ctx, projectile, now);
      return;
    case 'nightglow_bolt':
      drawNightglowBoltProjectile(ctx, projectile, now);
      return;
    case 'enchanted_dagger':
      drawEnchantedDaggerProjectile(ctx, projectile, now);
      return;
    case 'crystal_shard_bolt':
      drawCrystalShardBoltProjectile(ctx, projectile, now);
      return;
    case 'rainbow_bolt':
      drawRainbowBoltProjectile(ctx, projectile, now);
      return;
    case 'poison_dart':
      drawPoisonDartProjectile(ctx, projectile, now);
      return;
    case 'arrow':
    default:
      drawArrowProjectile(ctx, projectile, now);
      return;
  }
}

// ============================================================================
// 4. Enhanced Particles (Glow Bloom for Energy Colors + Crisp Pixel Debris)
// ============================================================================

interface GlowColorSpec {
  outerStyle: string;
  midStyle: string;
  coreStyle: string;
}

const particleGlowCache = new Map<string, GlowColorSpec | null>();

function parseRgb(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return [r, g, b];
      }
      return null;
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return [r, g, b];
      }
      return null;
    }
    return null;
  }

  if (trimmed.startsWith('rgb')) {
    const open = trimmed.indexOf('(');
    const close = trimmed.indexOf(')');
    if (open !== -1 && close > open) {
      const parts = trimmed.slice(open + 1, close).split(',');
      if (parts.length >= 3) {
        const r = Number(parts[0]);
        const g = Number(parts[1]);
        const b = Number(parts[2]);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
          return [
            Math.max(0, Math.min(255, Math.round(r))),
            Math.max(0, Math.min(255, Math.round(g))),
            Math.max(0, Math.min(255, Math.round(b))),
          ];
        }
      }
    }
  }
  return null;
}

function getGlowSpec(color: string): GlowColorSpec | null {
  const cached = particleGlowCache.get(color);
  if (cached !== undefined) {
    return cached;
  }

  const rgb = parseRgb(color);
  if (!rgb) {
    particleGlowCache.set(color, null);
    return null;
  }

  const [r, g, b] = rgb;
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = 0.299 * rn + 0.587 * gn + 0.114 * bn;

  // High-luminance whites/pastels OR vibrant high-value energy hues (fire red,
  // orange, gold, cyan, sky blue, violet, pink, neon/cursed green) receive glow;
  // muted earth, dirt, stone, wood, grass, and dark rock stay crisp pixel blocks.
  const isGlowing = lum >= 0.84 || (max >= 0.76 && sat >= 0.34);
  if (!isGlowing) {
    particleGlowCache.set(color, null);
    return null;
  }

  // Hot white-tinted core blending 65% toward pure white
  const cr = Math.round(r + (255 - r) * 0.65);
  const cg = Math.round(g + (255 - g) * 0.65);
  const cb = Math.round(b + (255 - b) * 0.65);

  const spec: GlowColorSpec = {
    outerStyle: `rgba(${r}, ${g}, ${b}, 0.24)`,
    midStyle: `rgba(${r}, ${g}, ${b}, 0.62)`,
    coreStyle: `rgb(${cr}, ${cg}, ${cb})`,
  };
  particleGlowCache.set(color, spec);
  return spec;
}

export function drawEnhancedParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
): void {
  const count = particles.length;
  if (count === 0) {
    return;
  }

  ctx.save();
  // 16-bit hard edges: never let the canvas resample our particle blocks.
  ctx.imageSmoothingEnabled = false;
  let hasGlow = false;

  // Pass 1: Crisp opaque pixel debris dust (dirt, stone, wood, grass, ore).
  // Every mote is a hard 2x2 or 4x4 block, snapped to whole-pixel coordinates.
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < count; i += 1) {
    const p = particles[i];
    if (p.life <= 0) {
      continue;
    }
    const spec = getGlowSpec(p.color);
    if (p.emitsLight === true || spec !== null) {
      hasGlow = true;
      continue;
    }

    const ratio = clamp01(p.life / Math.max(0.001, p.maxLife));
    const smoothAlpha = ratio < 0.25 ? ratio * 4 : 1;
    const blockSize = p.size >= 3.0 && ratio > 0.3 ? 4 : 2;
    const px = Math.round(p.x - blockSize * 0.5);
    const py = Math.round(p.y - blockSize * 0.5);

    ctx.globalAlpha = smoothAlpha * 0.95;
    ctx.fillStyle = p.color;
    ctx.fillRect(px, py, blockSize, blockSize);

    // Carve the chunk: one crisp top-left highlight and bottom-right shade pixel.
    if (blockSize === 4) {
      ctx.globalAlpha = smoothAlpha * 0.95;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(px, py, 1, 1);

      ctx.fillStyle = 'rgba(10, 14, 24, 0.30)';
      ctx.fillRect(px + blockSize - 1, py + blockSize - 1, 1, 1);
    }
  }

  // Pass 2: Additive glowing magic / fire / slash / energy pixel dust.
  // No arcs, no anti-aliasing: quantized 4x4 (2x2 when fading) luminous blocks.
  if (hasGlow) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < count; i += 1) {
      const p = particles[i];
      if (p.life <= 0) {
        continue;
      }
      const spec = getGlowSpec(p.color);
      if (p.emitsLight !== true && spec === null) {
        continue;
      }

      const ratio = clamp01(p.life / Math.max(0.001, p.maxLife));
      const alpha = Math.pow(ratio, 0.72);
      const outerSize = ratio < 0.35 ? 2 : 4;
      const px = Math.round(p.x - outerSize * 0.5);
      const py = Math.round(p.y - outerSize * 0.5);

      // Outer luminous block in the particle's saturated mid tone.
      ctx.globalAlpha = alpha * 0.52;
      ctx.fillStyle = spec?.midStyle ?? p.color;
      ctx.fillRect(px, py, outerSize, outerSize);

      // Crisp 2x2 incandescent core centered inside the glow block.
      const coreOffset = (outerSize - 2) * 0.5;
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = outerSize === 4 ? '#FFFDF5' : '#FFFFFF';
      ctx.fillRect(px + coreOffset, py + coreOffset, 2, 2);
    }
  }

  ctx.restore();
}
