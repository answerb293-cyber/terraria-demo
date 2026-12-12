import type {
  DukeFishronState,
  EmpressOfLightState,
  GameState,
  GolemFistState,
  GolemState,
  QueenSlimeState,
} from '../types';
import { drawBossPixelSprite } from './TerrariaBossPixelArt';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Rounded rect built from arcTo so headless Canvas2D mocks without roundRect work. */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function isOnScreen(
  state: GameState,
  x: number,
  y: number,
  pad: number,
): boolean {
  const camera = state.camera;
  return (
    x + pad >= camera.x &&
    x - pad <= camera.x + camera.width &&
    y + pad >= camera.y &&
    y - pad <= camera.y + camera.height
  );
}

function hueAt(base: number, offset: number): number {
  return (((base + offset) % 360) + 360) % 360;
}

// ---------------------------------------------------------------------------
// Queen Slime
// ---------------------------------------------------------------------------

function drawSlimeAngelWing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 1 | -1,
  flap: number,
  r: number,
  flash: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.translate(0, -r * 0.18);
  ctx.rotate(dir * (0.16 + flap * 0.34));
  ctx.scale(dir, 1);

  const wingSpan = r * (1.65 + Math.sin(flap * 0.5) * 0.08);

  const grad = ctx.createLinearGradient(0, 0, wingSpan, -r * 1.5);
  if (flash) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.8)');
    grad.addColorStop(1, 'rgba(255, 241, 252, 0.35)');
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.86)');
    grad.addColorStop(0.4, 'rgba(253, 242, 255, 0.72)');
    grad.addColorStop(0.72, 'rgba(244, 114, 182, 0.5)');
    grad.addColorStop(1, 'rgba(192, 132, 252, 0.18)');
  }

  // Sweeping seraph wing blade
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(
    r * 0.35,
    -r * 0.52,
    r * 0.95,
    -r * 1.42,
    wingSpan,
    -r * 1.2,
  );
  ctx.bezierCurveTo(
    wingSpan * 0.92,
    -r * 0.7,
    r * 0.78,
    -r * 0.2,
    0,
    r * 0.14,
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = flash
    ? 'rgba(255, 255, 255, 0.98)'
    : 'rgba(255, 251, 235, 0.9)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Gel membrane ribs
  ctx.strokeStyle = flash
    ? 'rgba(255, 255, 255, 0.8)'
    : 'rgba(252, 231, 243, 0.72)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 3; i += 1) {
    const t = 0.34 + i * 0.2;
    ctx.beginPath();
    ctx.moveTo(r * 0.08, -r * 0.02);
    ctx.quadraticCurveTo(
      r * 0.72,
      -r * (0.3 + t * 0.55),
      wingSpan * (0.78 + i * 0.07),
      -r * (0.94 + i * 0.1),
    );
    ctx.stroke();
  }

  // Soft lower lobe
  ctx.fillStyle = flash
    ? 'rgba(255, 255, 255, 0.7)'
    : 'rgba(244, 114, 182, 0.38)';
  ctx.beginPath();
  ctx.moveTo(r * 0.05, 0);
  ctx.quadraticCurveTo(r * 0.85, r * 0.02, r * 1.05, -r * 0.34);
  ctx.quadraticCurveTo(r * 0.55, -r * 0.42, r * 0.05, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawQueenSlimeCrown(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  flash: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Crown body
  const grad = ctx.createLinearGradient(0, -18, 0, 3);
  grad.addColorStop(0, '#fef9c3');
  grad.addColorStop(0.45, '#facc15');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = flash ? '#ffffff' : grad;
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, 3);
  ctx.lineTo(-14, -10);
  ctx.lineTo(-6.5, -5);
  ctx.lineTo(-1.5, -16);
  ctx.lineTo(4, -5);
  ctx.lineTo(12, -10);
  ctx.lineTo(10, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crown band
  ctx.fillStyle = flash ? '#ffffff' : '#f59e0b';
  ctx.fillRect(-12, -1, 23, 4);

  // Ruby centerpiece
  ctx.fillStyle = flash ? '#ffffff' : '#e11d48';
  ctx.beginPath();
  ctx.arc(-0.5, -2.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe4e6';
  ctx.beginPath();
  ctx.arc(-1.5, -3.6, 1, 0, Math.PI * 2);
  ctx.fill();

  // Gem glints
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-8, -6.5, 1.1, 0, Math.PI * 2);
  ctx.arc(7.5, -6.5, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawQueenSlime(
  ctx: CanvasRenderingContext2D,
  qs: QueenSlimeState,
  now: number,
): void {
  const r = Math.max(18, finiteOr(qs.radius, 34));
  const sx = Math.max(0.55, Math.min(1.6, finiteOr(qs.squashX, 1)));
  const sy = Math.max(0.55, Math.min(1.6, finiteOr(qs.squashY, 1)));
  const phase2 = qs.phase === 2;
  const flash = finiteOr(qs.invulnTimer, 0) > 0;
  const breathe = 1 + Math.sin(now * 0.0042) * 0.025;
  const pulse = 0.82 + Math.sin(now * 0.006) * 0.18;

  // Grounding shadow
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#1e1029';
  ctx.beginPath();
  ctx.ellipse(qs.x, qs.y + r * sy * 0.92, r * sx * 0.94, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Phase-two angelic halo + wings behind the jelly body
  if (phase2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const haloY = qs.y - r * 0.16;
    const haloR = r * (2.05 + pulse * 0.16);
    const halo = ctx.createRadialGradient(
      qs.x,
      haloY,
      r * 0.15,
      qs.x,
      haloY,
      haloR,
    );
    halo.addColorStop(0, `rgba(255, 251, 235, ${0.34 * pulse})`);
    halo.addColorStop(0.45, `rgba(249, 168, 212, ${0.24 * pulse})`);
    halo.addColorStop(0.75, 'rgba(192, 132, 252, 0.12)');
    halo.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(qs.x, haloY, haloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const flap = Math.sin(finiteOr(qs.wingPhase, 0)) * 0.42;
    drawSlimeAngelWing(ctx, qs.x - r * 0.12, qs.y - r * 0.34, -1, flap, r, flash);
    drawSlimeAngelWing(ctx, qs.x + r * 0.12, qs.y - r * 0.34, 1, flap, r, flash);
  }

  // Crown sits on the dome, partially sunk into the gel
  drawQueenSlimeCrown(
    ctx,
    qs.x,
    qs.y - r * sy * 0.82,
    Math.max(0.7, Math.min(1.3, r / 34)),
    flash,
  );

  // Translucent crystalline jelly dome
  ctx.save();
  ctx.translate(qs.x, qs.y);
  ctx.scale(sx * breathe, sy * breathe);

  const bodyPath = (): void => {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.04, r * 0.9, 0, 0, Math.PI * 2);
  };

  const jelly = ctx.createRadialGradient(
    -r * 0.3,
    -r * 0.42,
    r * 0.08,
    0,
    0,
    r * 1.08,
  );
  if (flash) {
    jelly.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    jelly.addColorStop(0.65, 'rgba(255, 255, 255, 0.9)');
    jelly.addColorStop(1, 'rgba(249, 168, 212, 0.82)');
  } else {
    jelly.addColorStop(0, 'rgba(255, 250, 255, 0.94)');
    jelly.addColorStop(0.32, 'rgba(250, 232, 255, 0.88)');
    jelly.addColorStop(0.62, 'rgba(233, 173, 255, 0.85)');
    jelly.addColorStop(0.85, 'rgba(192, 132, 252, 0.82)');
    jelly.addColorStop(1, 'rgba(126, 34, 206, 0.86)');
  }
  bodyPath();
  ctx.fillStyle = jelly;
  ctx.fill();

  // Inner prismatic core and suspended bubbles, clipped to the dome
  ctx.save();
  bodyPath();
  ctx.clip();

  // Deep gel interior tint
  const interior = ctx.createRadialGradient(
    0,
    r * 0.1,
    r * 0.05,
    0,
    r * 0.1,
    r * 0.85,
  );
  interior.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
  interior.addColorStop(0.6, 'rgba(216, 180, 254, 0.2)');
  interior.addColorStop(1, 'rgba(88, 28, 135, 0.35)');
  ctx.fillStyle = interior;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.04, r * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floating prism core
  ctx.save();
  ctx.translate(0, -r * 0.04 + Math.sin(now * 0.0038) * r * 0.08);
  ctx.rotate(now * 0.0016);
  const coreSize = r * (0.36 + pulse * 0.05);
  const coreGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, coreSize * 1.7);
  coreGlow.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  coreGlow.addColorStop(0.4, 'rgba(251, 207, 232, 0.5)');
  coreGlow.addColorStop(1, 'rgba(232, 121, 249, 0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, coreSize * 1.7, 0, Math.PI * 2);
  ctx.fill();

  const prism = ctx.createLinearGradient(
    -coreSize,
    -coreSize,
    coreSize,
    coreSize,
  );
  prism.addColorStop(0, '#ffffff');
  prism.addColorStop(0.35, '#f9a8d4');
  prism.addColorStop(0.7, '#c084fc');
  prism.addColorStop(1, '#67e8f9');
  ctx.fillStyle = flash ? '#ffffff' : prism;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -coreSize);
  ctx.lineTo(coreSize * 0.66, 0);
  ctx.lineTo(0, coreSize);
  ctx.lineTo(-coreSize * 0.66, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -coreSize);
  ctx.lineTo(0, coreSize);
  ctx.moveTo(-coreSize * 0.66, 0);
  ctx.lineTo(coreSize * 0.66, 0);
  ctx.stroke();
  ctx.restore();

  // Suspended high-light bubbles
  const bubbles: ReadonlyArray<readonly [number, number, number, number]> = [
    [-0.52, -0.18, 0.11, 0.9],
    [0.46, -0.34, 0.08, 1.7],
    [0.31, 0.33, 0.13, 2.4],
    [-0.3, 0.42, 0.07, 3.1],
    [0.62, 0.05, 0.05, 4.2],
    [-0.68, 0.22, 0.05, 5.0],
  ];
  for (let i = 0; i < bubbles.length; i += 1) {
    const [bx, by, br, phase] = bubbles[i];
    const bob = Math.sin(now * 0.003 + phase) * r * 0.05;
    const bubbleX = bx * r;
    const bubbleY = by * r + bob;
    const bubbleR = br * r;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.arc(bubbleX, bubbleY, bubbleR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(
      bubbleX - bubbleR * 0.32,
      bubbleY - bubbleR * 0.32,
      Math.max(0.7, bubbleR * 0.28),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Gel inner top sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.16, -r * 0.55, r * 0.6, r * 0.16, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crystalline rim
  ctx.strokeStyle = flash ? '#ffffff' : 'rgba(76, 29, 149, 0.92)';
  ctx.lineWidth = 2.4;
  bodyPath();
  ctx.stroke();

  // Glossy droplet highlights on the outer surface
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-r * 0.18, -r * 0.18, r * 0.66, Math.PI * 0.92, Math.PI * 1.26);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.ellipse(r * 0.5, -r * 0.44, r * 0.12, r * 0.06, -0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Phase-two wingtip sparkles
  if (phase2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i += 1) {
      const t = now * 0.0015 + i * 1.13;
      const side = i % 2 === 0 ? -1 : 1;
      const px = qs.x + side * (r * 1.5 + Math.sin(t * 0.8) * r * 0.35);
      const py = qs.y - r * 0.75 + Math.cos(t) * r * 0.5;
      const sparkle = 0.5 + 0.5 * Math.sin(now * 0.006 + i * 1.7);
      ctx.fillStyle = `rgba(255, 244, 255, ${0.35 + sparkle * 0.4})`;
      ctx.beginPath();
      ctx.arc(px, py, 1.4 + sparkle * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Golem
// ---------------------------------------------------------------------------

function drawGolemChain(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): void {
  const dist = Math.hypot(bx - ax, by - ay);
  if (dist < 2) {
    return;
  }
  const links = Math.max(3, Math.min(11, Math.round(dist / 13)));
  const angle = Math.atan2(by - ay, bx - ax);

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < links; i += 1) {
    const t = (i + 0.5) / links;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + (i % 2 === 0 ? 0 : Math.PI / 2));
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2, 2.9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2, 2.9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawGolemFist(
  ctx: CanvasRenderingContext2D,
  fist: GolemFistState,
  r: number,
  now: number,
  flash: boolean,
): void {
  const fx = finiteOr(fist.x, 0);
  const fy = finiteOr(fist.y, 0);
  const punching = fist.punching === true;
  const fr = Math.max(10, finiteOr(fist.radius, r * 0.34));

  // Molten-gold punch afterimages
  if (punching) {
    const vx = finiteOr(fist.vx, 0);
    const vy = finiteOr(fist.vy, 0);
    for (let i = 2; i >= 0; i -= 1) {
      const lag = 0.035 * (i + 1);
      const ghostX = fx - vx * lag;
      const ghostY = fy - vy * lag;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 - i * 0.07;
      ctx.fillStyle = i === 0 ? '#fef08a' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(ghostX, ghostY, fr * (1 + i * 0.09), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Speed streaks behind the fist
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i += 1) {
      const nx = -vy === 0 ? 0 : -vy;
      const ny = vx === 0 ? 0 : vx;
      const nLen = Math.hypot(nx, ny) || 1;
      const ox = (nx / nLen) * i * fr * 0.42;
      const oy = (ny / nLen) * i * fr * 0.42;
      ctx.beginPath();
      ctx.moveTo(fx + ox - vx * 0.08, fy + oy - vy * 0.08);
      ctx.lineTo(fx + ox, fy + oy);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(fx, fy);

  // Heavy temple-stone boulder fist
  const stone = ctx.createRadialGradient(
    -fr * 0.28,
    -fr * 0.34,
    fr * 0.1,
    0,
    0,
    fr * 1.08,
  );
  stone.addColorStop(0, flash ? '#ffffff' : '#d97706');
  stone.addColorStop(0.45, flash ? '#ffffff' : '#92400e');
  stone.addColorStop(0.82, flash ? '#ffffff' : '#78350f');
  stone.addColorStop(1, flash ? '#ffffff' : '#451a03');
  ctx.fillStyle = stone;
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-fr * 0.82, -fr * 0.2);
  ctx.lineTo(-fr * 0.5, -fr * 0.78);
  ctx.lineTo(fr * 0.18, -fr * 0.92);
  ctx.lineTo(fr * 0.76, -fr * 0.48);
  ctx.lineTo(fr * 0.94, fr * 0.16);
  ctx.lineTo(fr * 0.52, fr * 0.78);
  ctx.lineTo(-fr * 0.2, fr * 0.86);
  ctx.lineTo(-fr * 0.78, fr * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Knuckle plates glowing with temple runes
  ctx.fillStyle = flash ? '#ffffff' : '#b45309';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i += 1) {
    const kx = -fr * 0.46 + i * fr * 0.42;
    ctx.beginPath();
    ctx.ellipse(kx, -fr * 0.5, fr * 0.19, fr * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Molten cracks
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-fr * 0.5, -fr * 0.1);
  ctx.lineTo(-fr * 0.16, fr * 0.06);
  ctx.lineTo(-fr * 0.04, fr * 0.38);
  ctx.moveTo(fr * 0.24, -fr * 0.2);
  ctx.lineTo(fr * 0.46, fr * 0.06);
  ctx.lineTo(fr * 0.7, fr * 0.1);
  ctx.stroke();

  // Punching energy core
  if (punching) {
    const pulse = 0.6 + 0.4 * Math.sin(now * 0.02);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, fr * 0.9);
    core.addColorStop(0, `rgba(254, 240, 138, ${0.7 * pulse})`);
    core.addColorStop(0.55, 'rgba(245, 158, 11, 0.24)');
    core.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, fr * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawGolemHead(
  ctx: CanvasRenderingContext2D,
  g: GolemState,
  r: number,
  now: number,
  detached: boolean,
  flash: boolean,
): void {
  const hx = detached ? finiteOr(g.headX, g.x) : g.x;
  const hy = detached
    ? finiteOr(g.headY, g.y - r * 0.92)
    : g.y - r * 0.98 + Math.sin(now * 0.003) * r * 0.02;
  const hw = r * 0.44;
  const hh = r * 0.4;

  if (detached) {
    // Blazing solar corona behind the flying head
    ctx.save();
    ctx.translate(hx, hy);
    ctx.globalCompositeOperation = 'lighter';

    const glowR = r * (1.55 + 0.12 * Math.sin(now * 0.007));
    const glow = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, glowR);
    glow.addColorStop(0, 'rgba(254, 249, 195, 0.55)');
    glow.addColorStop(0.5, 'rgba(251, 191, 36, 0.24)');
    glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    const coronaSpin = now * 0.0011;
    ctx.fillStyle = 'rgba(253, 224, 71, 0.5)';
    for (let i = 0; i < 12; i += 1) {
      const ang = coronaSpin + (i * Math.PI * 2) / 12;
      const outer = r * (1.18 + (i % 3) * 0.13);
      const width = 0.13;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang - width) * r * 0.62, Math.sin(ang - width) * r * 0.62);
      ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
      ctx.lineTo(Math.cos(ang + width) * r * 0.62, Math.sin(ang + width) * r * 0.62);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, coronaSpin, coronaSpin + Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(hx, hy);

  // Ancient carved head block
  const headGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  headGrad.addColorStop(0, flash ? '#ffffff' : '#d97706');
  headGrad.addColorStop(0.5, flash ? '#ffffff' : '#a16207');
  headGrad.addColorStop(1, flash ? '#ffffff' : '#713f12');
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.82, -hh);
  ctx.lineTo(hw * 0.82, -hh);
  ctx.lineTo(hw, -hh * 0.18);
  ctx.lineTo(hw * 0.7, hh);
  ctx.lineTo(-hw * 0.7, hh);
  ctx.lineTo(-hw, -hh * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brow ridge
  ctx.fillStyle = flash ? '#ffffff' : '#78350f';
  ctx.fillRect(-hw * 0.86, -hh * 0.48, hw * 1.72, hh * 0.22);

  // Sun crest on the forehead
  ctx.save();
  ctx.translate(0, -hh * 0.72);
  ctx.fillStyle = flash ? '#ffffff' : '#fef08a';
  for (let i = 0; i < 8; i += 1) {
    const ang = (i * Math.PI * 2) / 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * hw * 0.16, Math.sin(ang) * hw * 0.16);
    ctx.lineTo(Math.cos(ang) * hw * 0.3, Math.sin(ang) * hw * 0.3);
    ctx.lineTo(
      Math.cos(ang + 0.22) * hw * 0.16,
      Math.sin(ang + 0.22) * hw * 0.16,
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = flash ? '#ffffff' : '#f59e0b';
  ctx.beginPath();
  ctx.arc(0, 0, hw * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Blazing golden laser eyes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const eyePulse = 0.7 + 0.3 * Math.sin(now * 0.012);
  const eyeGlowR = r * 0.5;
  for (const side of [-1, 1]) {
    const ex = side * hw * 0.42;
    const ey = -hh * 0.12;
    const eyeGlow = ctx.createRadialGradient(ex, ey, 1, ex, ey, eyeGlowR);
    eyeGlow.addColorStop(0, `rgba(255, 255, 255, ${0.95 * eyePulse})`);
    eyeGlow.addColorStop(0.34, `rgba(253, 224, 71, ${0.86 * eyePulse})`);
    eyeGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(ex, ey, eyeGlowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.ellipse(ex, ey, hw * 0.15, hh * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Stone jaw grille
  ctx.strokeStyle = flash ? '#ffffff' : '#451a03';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i += 1) {
    const gx = -hw * 0.46 + i * hw * 0.3;
    ctx.beginPath();
    ctx.moveTo(gx, hh * 0.32);
    ctx.lineTo(gx, hh * 0.78);
    ctx.stroke();
  }

  // Hit flash veil
  if (flash) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, hw * 1.02, hh * 1.02, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawGolem(
  ctx: CanvasRenderingContext2D,
  g: GolemState,
  now: number,
): void {
  const r = Math.max(24, finiteOr(g.radius, 44));
  const flash = finiteOr(g.invulnTimer, 0) > 0;
  const detached = g.phase === 2 || g.headDetached === true;
  const torsoTop = g.y - r * 0.64;
  const shoulderY = g.y - r * 0.42;

  // Ground shadow
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#0c0a09';
  ctx.beginPath();
  ctx.ellipse(g.x, g.y + r * 1.46, r * 1.08, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Chains behind the torso, linking shoulders to the temple fists
  for (let i = 0; i < 2; i += 1) {
    const fist = g.fists?.[i];
    if (!fist) {
      continue;
    }
    const side = fist.side === -1 ? -1 : 1;
    drawGolemChain(
      ctx,
      g.x + side * r * 0.86,
      shoulderY,
      finiteOr(fist.x, g.x + side * r * 1.4),
      finiteOr(fist.y, g.y + r * 0.2),
    );
  }

  // Legs
  for (const side of [-1, 1] as const) {
    const hipX = g.x + side * r * 0.34;
    const legGrad = ctx.createLinearGradient(0, g.y + r * 0.3, 0, g.y + r * 1.42);
    legGrad.addColorStop(0, flash ? '#ffffff' : '#a16207');
    legGrad.addColorStop(0.6, flash ? '#ffffff' : '#78350f');
    legGrad.addColorStop(1, flash ? '#ffffff' : '#451a03');
    ctx.fillStyle = legGrad;
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(hipX - r * 0.22, g.y + r * 0.28);
    ctx.lineTo(hipX + r * 0.22, g.y + r * 0.28);
    ctx.lineTo(hipX + r * 0.26, g.y + r * 1.3);
    ctx.lineTo(hipX + r * 0.38, g.y + r * 1.4);
    ctx.lineTo(hipX - r * 0.3, g.y + r * 1.4);
    ctx.lineTo(hipX - r * 0.26, g.y + r * 1.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Knee band
    ctx.fillStyle = flash ? '#ffffff' : '#d97706';
    ctx.fillRect(hipX - r * 0.24, g.y + r * 0.74, r * 0.48, r * 0.1);
  }

  // Ancient torso slab
  const torsoGrad = ctx.createLinearGradient(0, torsoTop, 0, g.y + r * 0.56);
  torsoGrad.addColorStop(0, flash ? '#ffffff' : '#b45309');
  torsoGrad.addColorStop(0.5, flash ? '#ffffff' : '#92400e');
  torsoGrad.addColorStop(1, flash ? '#ffffff' : '#57250a');
  ctx.fillStyle = torsoGrad;
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(g.x - r * 0.6, torsoTop);
  ctx.lineTo(g.x + r * 0.6, torsoTop);
  ctx.lineTo(g.x + r * 0.5, g.y + r * 0.52);
  ctx.lineTo(g.x + r * 0.28, g.y + r * 0.6);
  ctx.lineTo(g.x - r * 0.28, g.y + r * 0.6);
  ctx.lineTo(g.x - r * 0.5, g.y + r * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Temple brick seams
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.55)';
  ctx.lineWidth = 1.3;
  for (let i = 1; i <= 3; i += 1) {
    const sy = torsoTop + ((g.y + r * 0.5 - torsoTop) * i) / 4;
    ctx.beginPath();
    ctx.moveTo(g.x - r * 0.5, sy);
    ctx.lineTo(g.x + r * 0.5, sy);
    ctx.stroke();
  }
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 2; i += 1) {
      const sx = g.x + side * r * (0.18 + i * 0.26);
      const sy = torsoTop + (i === 0 ? r * 0.18 : r * 0.46);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy + r * 0.2);
      ctx.stroke();
    }
  }

  // Sun relief chestplate
  const chestY = g.y - r * 0.1;
  const chestR = r * 0.34;
  ctx.save();
  ctx.translate(g.x, chestY);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const chestGlow = ctx.createRadialGradient(0, 0, chestR * 0.2, 0, 0, chestR * 2);
  chestGlow.addColorStop(0, 'rgba(254, 240, 138, 0.5)');
  chestGlow.addColorStop(0.55, 'rgba(245, 158, 11, 0.18)');
  chestGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = chestGlow;
  ctx.beginPath();
  ctx.arc(0, 0, chestR * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = flash ? '#ffffff' : '#fbbf24';
  for (let i = 0; i < 12; i += 1) {
    const ang = (i * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang - 0.11) * chestR * 1.1, Math.sin(ang - 0.11) * chestR * 1.1);
    ctx.lineTo(Math.cos(ang) * chestR * 1.5, Math.sin(ang) * chestR * 1.5);
    ctx.lineTo(Math.cos(ang + 0.11) * chestR * 1.1, Math.sin(ang + 0.11) * chestR * 1.1);
    ctx.closePath();
    ctx.fill();
  }

  const sunDisc = ctx.createRadialGradient(
    -chestR * 0.3,
    -chestR * 0.3,
    1,
    0,
    0,
    chestR,
  );
  sunDisc.addColorStop(0, '#fef9c3');
  sunDisc.addColorStop(0.5, '#facc15');
  sunDisc.addColorStop(1, '#b45309');
  ctx.fillStyle = flash ? '#ffffff' : sunDisc;
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, chestR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, chestR * 0.62, 0.4, Math.PI * 1.8);
  ctx.stroke();
  ctx.restore();

  // Shoulder blocks
  for (const side of [-1, 1] as const) {
    const shX = g.x + side * r * 0.66;
    const shGrad = ctx.createLinearGradient(0, shoulderY - r * 0.3, 0, shoulderY + r * 0.28);
    shGrad.addColorStop(0, flash ? '#ffffff' : '#d97706');
    shGrad.addColorStop(1, flash ? '#ffffff' : '#713f12');
    ctx.fillStyle = shGrad;
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(shX, shoulderY, r * 0.32, r * 0.29, side * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = flash ? '#ffffff' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(shX, shoulderY - r * 0.04, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fists in front of the torso
  for (let i = 0; i < 2; i += 1) {
    const fist = g.fists?.[i];
    if (fist) {
      drawGolemFist(ctx, fist, r, now, flash);
    }
  }

  // Neck socket / sparks when the head has left the body
  if (detached) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const neckY = torsoTop + r * 0.02;
    for (let i = 0; i < 7; i += 1) {
      const t = ((now * 0.0018 + i / 7) % 1);
      const sway = Math.sin(now * 0.004 + i * 1.8) * r * 0.18;
      const px = g.x + sway;
      const py = neckY - t * r * 0.52;
      const sparkAlpha = (1 - t) * 0.8;
      ctx.fillStyle = `rgba(253, 224, 71, ${sparkAlpha})`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.2, r * 0.055 * (1 - t * 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }
    const neckGlow = ctx.createRadialGradient(
      g.x,
      neckY,
      1,
      g.x,
      neckY,
      r * 0.5,
    );
    neckGlow.addColorStop(0, 'rgba(254, 240, 138, 0.6)');
    neckGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = neckGlow;
    ctx.beginPath();
    ctx.arc(g.x, neckY, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawGolemHead(ctx, g, r, now, detached, flash);
}

// ---------------------------------------------------------------------------
// Duke Fishron
// ---------------------------------------------------------------------------

function drawSharknado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  index: number,
  now: number,
  life: number,
): void {
  const h = 138 + Math.sin(now * 0.0022 + index * 1.7) * 16;
  const topY = y - h * 0.46;
  const bottomY = y + h * 0.54;
  const topRx = 30 + index * 2;
  const bottomRx = 8;
  const spin = now * 0.0045 + index * 1.9;
  const alpha = Math.min(1, 0.4 + clamp01(life) * 0.6);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Funnel body
  const water = ctx.createLinearGradient(0, topY, 0, bottomY);
  water.addColorStop(0, 'rgba(207, 250, 254, 0.42)');
  water.addColorStop(0.28, 'rgba(34, 211, 238, 0.4)');
  water.addColorStop(0.7, 'rgba(8, 145, 178, 0.34)');
  water.addColorStop(1, 'rgba(8, 51, 68, 0.2)');
  ctx.fillStyle = water;
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - topRx, topY);
  ctx.bezierCurveTo(
    x - topRx * 0.62,
    topY + h * 0.34,
    x - bottomRx * 2.4,
    bottomY - h * 0.2,
    x - bottomRx,
    bottomY,
  );
  ctx.lineTo(x + bottomRx, bottomY);
  ctx.bezierCurveTo(
    x + bottomRx * 2.4,
    bottomY - h * 0.2,
    x + topRx * 0.62,
    topY + h * 0.34,
    x + topRx,
    topY,
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Spiral roaring water ribbons
  ctx.lineCap = 'round';
  for (let band = 0; band < 5; band += 1) {
    ctx.strokeStyle =
      band % 2 === 0
        ? 'rgba(224, 255, 255, 0.4)'
        : 'rgba(103, 232, 249, 0.28)';
    ctx.lineWidth = band % 2 === 0 ? 2.2 : 1.4;
    ctx.beginPath();
    for (let step = 0; step <= 12; step += 1) {
      const t = step / 12;
      const rx = topRx + (bottomRx - topRx) * t;
      const py = topY + h * t;
      const ang = spin + band * 1.15 + t * 6.4;
      const px = x + Math.sin(ang) * rx * 0.9;
      if (step === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }

  // White foam cap
  ctx.fillStyle = 'rgba(248, 253, 255, 0.9)';
  ctx.beginPath();
  ctx.ellipse(
    x + Math.sin(spin) * 2,
    topY,
    topRx * 0.92,
    topRx * 0.24,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  const foamCount = 6;
  for (let i = 0; i < foamCount; i += 1) {
    const ang = spin + (i * Math.PI * 2) / foamCount;
    const fx = x + Math.cos(ang) * topRx * (0.55 + 0.3 * Math.sin(now * 0.006 + i));
    const fy = topY + Math.sin(ang) * topRx * 0.18;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.6 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  // Bottom splash foam
  ctx.fillStyle = 'rgba(236, 254, 255, 0.82)';
  ctx.beginPath();
  ctx.ellipse(x, bottomY, bottomRx * 2.1, bottomRx * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(224, 255, 255, 0.5)';
  for (let i = 0; i < 4; i += 1) {
    const ang = spin * 1.3 + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(ang) * bottomRx * 1.7,
      bottomY + Math.sin(ang) * bottomRx * 0.4,
      2.2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
}

function drawFishronWing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  flap: number,
  r: number,
  front: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((front ? -0.12 : 0.06) + flap * 0.3);

  const span = r * (1.5 + Math.sin(flap) * 0.06);
  const grad = ctx.createLinearGradient(0, 0, -span, -r * 1.2);
  if (front) {
    grad.addColorStop(0, 'rgba(20, 184, 166, 0.92)');
    grad.addColorStop(0.55, 'rgba(13, 148, 136, 0.82)');
    grad.addColorStop(1, 'rgba(8, 89, 92, 0.55)');
  } else {
    grad.addColorStop(0, 'rgba(15, 118, 110, 0.8)');
    grad.addColorStop(1, 'rgba(8, 51, 68, 0.5)');
  }
  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(4, 47, 46, 0.9)';
  ctx.lineWidth = 2;

  // Dragon-wing membrane with three trailing points
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-r * 0.35, -r * 1.0, -r * 1.15, -r * 1.45, -span, -r * 0.92);
  ctx.bezierCurveTo(-span * 0.82, -r * 0.45, -span * 0.6, -r * 0.38, -span * 0.7, -r * 0.12);
  ctx.bezierCurveTo(-span * 0.48, -r * 0.2, -span * 0.34, -r * 0.16, -span * 0.4, r * 0.18);
  ctx.bezierCurveTo(-r * 0.5, -r * 0.02, -r * 0.2, r * 0.08, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wing ribs
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.6)';
  ctx.lineWidth = 1.2;
  const tips: ReadonlyArray<readonly [number, number]> = [
    [-span, -r * 0.92],
    [-span * 0.7, -r * 0.12],
    [-span * 0.4, r * 0.18],
  ];
  for (const [tx, ty] of tips) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(tx * 0.55, ty * 0.6 - r * 0.12, tx, ty);
    ctx.stroke();
  }

  // Glowing membrane veins
  ctx.strokeStyle = front
    ? 'rgba(94, 234, 212, 0.55)'
    : 'rgba(45, 212, 191, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-r * 0.12, -r * 0.2);
  ctx.quadraticCurveTo(-span * 0.42, -r * 0.9, -span * 0.72, -r * 0.72);
  ctx.stroke();

  ctx.restore();
}

function drawDukeFishron(
  ctx: CanvasRenderingContext2D,
  d: DukeFishronState,
  now: number,
): void {
  const r = Math.max(20, finiteOr(d.radius, 32));
  const flash = finiteOr(d.invulnTimer, 0) > 0;
  const facing = d.facing === -1 ? -1 : 1;
  const phase = d.phase ?? 1;

  // Sharknadoes are drawn first, behind the duke and his trail
  const tornadoes = d.sharknadoes ?? [];
  for (let i = 0; i < tornadoes.length; i += 1) {
    const sn = tornadoes[i];
    drawSharknado(
      ctx,
      finiteOr(sn.x, d.x),
      finiteOr(sn.y, d.y),
      i,
      now,
      finiteOr(sn.life, 1),
    );
  }

  // Phase 2/3 watery-electric aura behind the body
  if (phase >= 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.8 + 0.2 * Math.sin(now * 0.009);
    const auraR = r * (2.1 + phase * 0.14) * pulse;
    const aura = ctx.createRadialGradient(d.x, d.y, r * 0.2, d.x, d.y, auraR);
    aura.addColorStop(0, `rgba(103, 232, 249, ${0.3 * pulse})`);
    aura.addColorStop(0.5, 'rgba(34, 211, 238, 0.14)');
    aura.addColorStop(1, 'rgba(8, 145, 178, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(d.x, d.y, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Blue-green dash afterimages
  const trail = d.trail ?? [];
  for (let i = 0; i < trail.length; i += 1) {
    const ghost = trail[i];
    const a = clamp01(finiteOr(ghost.alpha, 0)) * 0.55;
    if (a <= 0.02) {
      continue;
    }
    ctx.save();
    ctx.translate(finiteOr(ghost.x, d.x), finiteOr(ghost.y, d.y));
    ctx.scale(facing, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = phase >= 2 ? '#22d3ee' : '#14b8a6';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.12, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.moveTo(r * 0.98, 0);
    ctx.lineTo(r * 1.55, -r * 0.16);
    ctx.lineTo(r * 1.12, r * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(103, 232, 249, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, -r * 0.38);
    ctx.lineTo(-r * 0.86, -r * 0.95);
    ctx.lineTo(-r * 0.5, -r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const flap = Math.sin(finiteOr(d.wingPhase, 0));

  // Rear wing
  drawFishronWing(ctx, d.x + facing * r * 0.05, d.y - r * 0.34, flap + 0.5, r, false);

  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.scale(facing, 1);

  // Powerful tail fin
  const tailGrad = ctx.createLinearGradient(-r * 2.1, 0, -r * 0.6, 0);
  tailGrad.addColorStop(0, flash ? '#ffffff' : '#0f766e');
  tailGrad.addColorStop(0.62, flash ? '#ffffff' : '#14b8a6');
  tailGrad.addColorStop(1, flash ? '#ffffff' : '#0d9488');
  ctx.fillStyle = tailGrad;
  ctx.strokeStyle = '#042f2e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.82, -r * 0.12);
  ctx.bezierCurveTo(-r * 1.3, -r * 0.5, -r * 1.75, -r * 0.86, -r * 2.05, -r * 0.98);
  ctx.bezierCurveTo(-r * 1.82, -r * 0.5, -r * 1.68, -r * 0.16, -r * 1.9, r * 0.02);
  ctx.bezierCurveTo(-r * 1.66, r * 0.24, -r * 1.58, r * 0.6, -r * 1.8, r * 0.94);
  ctx.bezierCurveTo(-r * 1.36, r * 0.72, -r * 1.2, r * 0.42, -r * 0.82, r * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tail fin rays
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.55)';
  ctx.lineWidth = 1.1;
  for (const ty of [-0.7, -0.32, 0.1, 0.55]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, 0);
    ctx.lineTo(-r * 1.78, r * ty);
    ctx.stroke();
  }

  // Dorsal spines
  ctx.fillStyle = flash ? '#ffffff' : '#0f766e';
  ctx.strokeStyle = '#042f2e';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i += 1) {
    const sx = -r * 0.42 + i * r * 0.3;
    ctx.beginPath();
    ctx.moveTo(sx, -r * 0.44);
    ctx.lineTo(sx + r * 0.14, -r * 0.78 - (i % 2) * r * 0.12);
    ctx.lineTo(sx + r * 0.26, -r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Pig-dragon body
  const bodyGrad = ctx.createRadialGradient(
    r * 0.2,
    -r * 0.3,
    r * 0.1,
    0,
    0,
    r * 1.28,
  );
  bodyGrad.addColorStop(0, flash ? '#ffffff' : '#5eead4');
  bodyGrad.addColorStop(0.42, flash ? '#ffffff' : '#14b8a6');
  bodyGrad.addColorStop(0.78, flash ? '#ffffff' : '#0f766e');
  bodyGrad.addColorStop(1, flash ? '#ffffff' : '#064e3b');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#042f2e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(-r * 0.02, r * 0.02, r * 1.02, r * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pale ventral belly
  ctx.fillStyle = flash ? '#ffffff' : 'rgba(204, 251, 241, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.02, r * 0.2, r * 0.72, r * 0.28, 0, 0, Math.PI);
  ctx.fill();

  // Scale glints along the flank
  ctx.fillStyle = 'rgba(240, 253, 250, 0.4)';
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(-r * 0.5 + i * r * 0.26, r * 0.02 + (i % 2) * r * 0.1, r * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(4, 47, 46, 0.45)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(-r * 0.42 + i * r * 0.26, r * 0.04, r * 0.14, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // Front wing over the shoulder
  drawFishronWing(ctx, r * 0.12, -r * 0.32, flap, r, true);

  // Saw-toothed shark snout
  const snoutGrad = ctx.createLinearGradient(r * 0.3, -r * 0.34, r * 1.62, r * 0.2);
  snoutGrad.addColorStop(0, flash ? '#ffffff' : '#14b8a6');
  snoutGrad.addColorStop(0.7, flash ? '#ffffff' : '#0f766e');
  snoutGrad.addColorStop(1, flash ? '#ffffff' : '#115e59');
  ctx.fillStyle = snoutGrad;
  ctx.strokeStyle = '#042f2e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r * 0.36, -r * 0.4);
  ctx.lineTo(r * 1.34, -r * 0.24);
  ctx.lineTo(r * 1.66, r * 0.02);
  ctx.lineTo(r * 1.28, r * 0.3);
  ctx.lineTo(r * 0.36, r * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Open maw with triangular teeth
  ctx.fillStyle = '#082f49';
  ctx.beginPath();
  ctx.moveTo(r * 0.6, r * 0.04);
  ctx.quadraticCurveTo(r * 1.14, -r * 0.08, r * 1.52, r * 0.04);
  ctx.quadraticCurveTo(r * 1.1, r * 0.24, r * 0.62, r * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  for (let i = 0; i < 5; i += 1) {
    const tx = r * (0.7 + i * 0.16);
    const flip = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(tx, r * (flip > 0 ? 0.03 : 0.19));
    ctx.lineTo(tx + r * 0.08, r * (flip > 0 ? 0.15 : 0.06));
    ctx.lineTo(tx + r * 0.15, r * (flip > 0 ? 0.03 : 0.19));
    ctx.closePath();
    ctx.fill();
  }

  // Up-turned pig snout
  ctx.save();
  ctx.translate(r * 0.74, -r * 0.38);
  ctx.rotate(-0.22);
  const snoutSkin = ctx.createRadialGradient(-r * 0.05, -r * 0.05, 1, 0, 0, r * 0.3);
  snoutSkin.addColorStop(0, flash ? '#ffffff' : '#fbcfe8');
  snoutSkin.addColorStop(0.6, flash ? '#ffffff' : '#f9a8d4');
  snoutSkin.addColorStop(1, flash ? '#ffffff' : '#be185d');
  ctx.fillStyle = snoutSkin;
  ctx.strokeStyle = '#831843';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.28, r * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.ellipse(-r * 0.09, 0, r * 0.045, r * 0.065, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.09, 0, r * 0.045, r * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(-r * 0.1, -r * 0.08, r * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Gills
  ctx.strokeStyle = 'rgba(4, 47, 46, 0.7)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(r * (0.22 + i * 0.06), -r * 0.2);
    ctx.quadraticCurveTo(r * (0.16 + i * 0.06), 0, r * (0.22 + i * 0.06), r * 0.2);
    ctx.stroke();
  }

  // Glowing cyan eye (brighter, electric in phase 2/3)
  const eyeX = r * 0.5;
  const eyeY = -r * 0.18;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const eyePulse = 0.72 + 0.28 * Math.sin(now * 0.011);
  const eyeGlowR = r * (phase >= 2 ? 0.48 : 0.34);
  const eyeGlow = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, eyeGlowR);
  eyeGlow.addColorStop(0, `rgba(236, 254, 255, ${0.95 * eyePulse})`);
  eyeGlow.addColorStop(0.4, `rgba(34, 211, 238, ${0.8 * eyePulse})`);
  eyeGlow.addColorStop(1, 'rgba(8, 145, 178, 0)');
  ctx.fillStyle = eyeGlow;
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, eyeGlowR, 0, Math.PI * 2);
  ctx.fill();

  if (phase >= 2) {
    // Electric arcs crackling around the eye
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.85)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 3; i += 1) {
      const ang = now * 0.004 + i * 2.1;
      ctx.beginPath();
      ctx.moveTo(eyeX + Math.cos(ang) * r * 0.18, eyeY + Math.sin(ang) * r * 0.18);
      ctx.lineTo(eyeX + Math.cos(ang + 0.35) * r * 0.3, eyeY + Math.sin(ang + 0.35) * r * 0.3);
      ctx.lineTo(eyeX + Math.cos(ang + 0.1) * r * 0.42, eyeY + Math.sin(ang + 0.1) * r * 0.42);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.fillStyle = '#ecfeff';
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, r * 0.13, r * 0.16, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = phase >= 2 ? '#06b6d4' : '#0891b2';
  ctx.beginPath();
  ctx.ellipse(eyeX + r * 0.015, eyeY, r * 0.065, r * 0.12, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(eyeX - r * 0.04, eyeY - r * 0.05, r * 0.035, 0, Math.PI * 2);
  ctx.fill();

  // Hit flash veil
  if (flash) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(r * 0.36, -r * 0.42);
    ctx.lineTo(r * 1.62, r * 0.02);
    ctx.lineTo(r * 0.36, r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Phase 3 electric mist halo around the whole creature
  if (phase >= 3) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.34)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i += 1) {
      const ringR = r * (1.5 + i * 0.24) + Math.sin(now * 0.005 + i) * r * 0.06;
      ctx.beginPath();
      ctx.arc(d.x, d.y, ringR, now * 0.002 + i * 1.4, now * 0.002 + i * 1.4 + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Empress of Light
// ---------------------------------------------------------------------------

function drawEmpressStarCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  now: number,
  gold: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.34);
  ctx.rotate(now * 0.0006);
  ctx.globalCompositeOperation = 'lighter';

  const circleR = r * 1.28;
  const primary = gold
    ? 'rgba(253, 224, 71, 0.72)'
    : 'rgba(192, 132, 252, 0.62)';
  const secondary = gold
    ? 'rgba(255, 251, 235, 0.55)'
    : 'rgba(103, 232, 249, 0.48)';

  ctx.strokeStyle = primary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, circleR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = secondary;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, circleR * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Eight-pointed star
  ctx.fillStyle = primary;
  const points = 8;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const ang = (i * Math.PI) / points;
    const rad = i % 2 === 0 ? circleR * 0.72 : circleR * 0.28;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();

  // Orbiting starlight
  const spin = now * 0.0012;
  for (let i = 0; i < 6; i += 1) {
    const ang = spin + (i * Math.PI * 2) / 6;
    ctx.fillStyle = i % 2 === 0 ? '#fff7ed' : secondary;
    ctx.beginPath();
    ctx.arc(
      Math.cos(ang) * circleR,
      Math.sin(ang) * circleR,
      1.8 + (i % 3) * 0.7,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
}

function drawEmpressWing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  side: 1 | -1,
  upper: boolean,
  flap: number,
  hue: number,
  gold: boolean,
  r: number,
  flash: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(side * (upper ? -0.05 : 0.07) + flap * 0.05);
  ctx.scale(side, 1);
  if (!upper) {
    ctx.scale(1, 0.92 + 0.06 * flap);
  }

  const tipX = upper ? r * 2.45 : r * 1.72;
  const tipY = upper ? -r * 1.42 : r * 1.34;

  const grad = ctx.createLinearGradient(0, 0, tipX, tipY);
  if (gold) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.35, flash ? '#ffffff' : '#fef9c3');
    grad.addColorStop(0.7, flash ? '#ffffff' : '#facc15');
    grad.addColorStop(1, flash ? '#ffffff' : '#f59e0b');
  } else {
    grad.addColorStop(0, `hsl(${hueAt(hue, 0)}, 100%, 86%)`);
    grad.addColorStop(0.32, `hsl(${hueAt(hue, 55)}, 96%, 72%)`);
    grad.addColorStop(0.66, `hsl(${hueAt(hue, 130)}, 92%, 64%)`);
    grad.addColorStop(1, `hsl(${hueAt(hue, 205)}, 90%, 68%)`);
  }

  ctx.fillStyle = grad;
  ctx.strokeStyle = gold
    ? 'rgba(255, 251, 235, 0.92)'
    : 'rgba(255, 250, 250, 0.82)';
  ctx.lineWidth = 2;

  if (upper) {
    ctx.beginPath();
    ctx.moveTo(r * 0.12, 0);
    ctx.bezierCurveTo(r * 0.72, -r * 1.02, r * 1.56, -r * 1.78, r * 2.38, -r * 1.38);
    ctx.bezierCurveTo(r * 2.05, -r * 0.62, r * 1.2, -r * 0.24, r * 0.12, r * 0.08);
    ctx.closePath();
  } else {
    ctx.beginPath();
    ctx.moveTo(r * 0.1, r * 0.08);
    ctx.bezierCurveTo(r * 0.86, r * 0.16, r * 1.62, r * 0.72, r * 1.56, r * 1.32);
    ctx.bezierCurveTo(r * 0.96, r * 1.2, r * 0.36, r * 0.66, r * 0.1, r * 0.18);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Prismatic inner glow along the leading edge
  ctx.strokeStyle = gold
    ? 'rgba(255, 255, 255, 0.7)'
    : `hsla(${hueAt(hue, 300)}, 100%, 88%, 0.7)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(r * 0.2, -r * 0.02);
  ctx.bezierCurveTo(
    r * 0.8,
    upper ? -r * 0.9 : r * 0.3,
    r * 1.3,
    upper ? -r * 1.4 : r * 1.0,
    upper ? r * 2.1 : r * 1.42,
    upper ? -r * 1.26 : r * 1.16,
  );
  ctx.stroke();

  // Wing veins
  ctx.strokeStyle = gold
    ? 'rgba(180, 83, 9, 0.35)'
    : 'rgba(88, 28, 135, 0.3)';
  ctx.lineWidth = 1;
  const veins: ReadonlyArray<readonly [number, number]> = upper
    ? [
        [r * 1.1, -r * 1.22],
        [r * 1.72, -r * 1.3],
        [r * 2.15, -r * 1.02],
      ]
    : [
        [r * 0.7, r * 1.06],
        [r * 1.2, r * 1.24],
        [r * 1.45, r * 1.06],
      ];
  for (const [vx, vy] of veins) {
    ctx.beginPath();
    ctx.moveTo(r * 0.12, 0);
    ctx.quadraticCurveTo(vx * 0.58, vy * 0.6, vx, vy);
    ctx.stroke();
  }

  // Butterfly eye spots
  const spotX = upper ? r * 1.42 : r * 1.02;
  const spotY = upper ? -r * 1.02 : r * 0.92;
  ctx.fillStyle = gold
    ? 'rgba(254, 249, 195, 0.82)'
    : `hsla(${hueAt(hue, 180)}, 96%, 82%, 0.78)`;
  ctx.beginPath();
  ctx.ellipse(spotX, spotY, r * 0.19, r * 0.25, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = gold ? '#f59e0b' : `hsla(${hueAt(hue, 12)}, 92%, 58%, 0.9)`;
  ctx.beginPath();
  ctx.ellipse(spotX, spotY, r * 0.09, r * 0.13, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEmpressOfLight(
  ctx: CanvasRenderingContext2D,
  e: EmpressOfLightState,
  now: number,
): void {
  const r = Math.max(18, finiteOr(e.radius, 28));
  const flash = finiteOr(e.invulnTimer, 0) > 0;
  const gold = e.daytimeEnraged === true;
  const hueBase = finiteOr(e.huePhase, 0) * 57.29578 + now * 0.03;
  const flap = Math.sin(finiteOr(e.wingPhase, 0) * 1.6) * 0.5;
  const pulse = 0.82 + 0.18 * Math.sin(now * 0.006);

  // Rotating star magic circle beneath her
  drawEmpressStarCircle(ctx, e.x, e.y + r * 1.62, r, now, gold);

  // Prismatic / golden light aura
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraR = r * (2.2 + (gold ? 0.45 : 0.15) * pulse);
  const aura = ctx.createRadialGradient(e.x, e.y - r * 0.1, r * 0.15, e.x, e.y - r * 0.1, auraR);
  if (gold) {
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    aura.addColorStop(0.42, 'rgba(253, 224, 71, 0.28)');
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
  } else {
    aura.addColorStop(0, `hsla(${hueAt(hueBase, 0)}, 100%, 88%, 0.34)`);
    aura.addColorStop(0.5, `hsla(${hueAt(hueBase, 90)}, 100%, 72%, 0.18)`);
    aura.addColorStop(1, `hsla(${hueAt(hueBase, 180)}, 100%, 70%, 0)`);
  }
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(e.x, e.y - r * 0.1, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rainbow / golden flowing trail
  const trail = e.trail ?? [];
  for (let i = 0; i < trail.length; i += 1) {
    const ghost = trail[i];
    const a = clamp01(finiteOr(ghost.alpha, 0)) * 0.5;
    if (a <= 0.02) {
      continue;
    }
    const gx = finiteOr(ghost.x, e.x);
    const gy = finiteOr(ghost.y, e.y);
    const ghostHue = hueAt(hueBase, finiteOr(ghost.hue, i * 26));
    ctx.save();
    ctx.translate(gx, gy);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'lighter';

    if (gold || flash) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = r * 0.34;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, 0);
      ctx.lineTo(r * 0.7, 0);
      ctx.stroke();
    } else {
      const streak = ctx.createLinearGradient(-r * 0.9, 0, r * 0.9, 0);
      streak.addColorStop(0, `hsla(${hueAt(ghostHue, 0)}, 100%, 70%, 0)`);
      streak.addColorStop(0.5, `hsla(${hueAt(ghostHue, 40)}, 100%, 76%, 0.9)`);
      streak.addColorStop(1, `hsla(${hueAt(ghostHue, 100)}, 100%, 80%, 0)`);
      ctx.strokeStyle = streak;
      ctx.lineWidth = r * (0.22 + i * 0.012);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, 0);
      ctx.lineTo(r * 0.95, 0);
      ctx.stroke();
      ctx.strokeStyle = `hsla(${hueAt(ghostHue, 160)}, 100%, 76%, 0.55)`;
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.12);
      ctx.lineTo(r * 0.6, r * 0.12);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Four magnificent butterfly wings
  drawEmpressWing(ctx, e.x - r * 0.18, e.y - r * 0.18, -1, true, flap, hueBase, gold, r, flash);
  drawEmpressWing(ctx, e.x + r * 0.18, e.y - r * 0.18, 1, true, flap, hueBase, gold, r, flash);
  drawEmpressWing(ctx, e.x - r * 0.16, e.y + r * 0.2, -1, false, -flap, hueBase, gold, r, flash);
  drawEmpressWing(ctx, e.x + r * 0.16, e.y + r * 0.2, 1, false, -flap, hueBase, gold, r, flash);

  ctx.save();
  ctx.translate(e.x, e.y);

  // Radiant halo behind the head
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = gold
    ? 'rgba(254, 240, 138, 0.92)'
    : 'hsla(48, 100%, 82%, 0.85)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.92, r * 0.44, r * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = gold
    ? 'rgba(255, 255, 255, 0.5)'
    : 'hsla(280, 100%, 88%, 0.5)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.92, r * 0.56, r * 0.18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Flowing white-and-gold robe silhouette
  const robe = ctx.createLinearGradient(0, -r * 0.3, 0, r * 1.62);
  if (gold) {
    robe.addColorStop(0, '#ffffff');
    robe.addColorStop(0.55, '#fef9c3');
    robe.addColorStop(1, '#fbbf24');
  } else {
    robe.addColorStop(0, '#ffffff');
    robe.addColorStop(0.5, '#f5f3ff');
    robe.addColorStop(0.82, '#ddd6fe');
    robe.addColorStop(1, '#c4b5fd');
  }
  ctx.fillStyle = flash ? '#ffffff' : robe;
  ctx.strokeStyle = gold ? '#b45309' : 'rgba(76, 29, 149, 0.75)';
  ctx.lineWidth = 1.8;

  ctx.beginPath();
  ctx.moveTo(-r * 0.24, -r * 0.24);
  ctx.bezierCurveTo(-r * 0.5, r * 0.5, -r * 0.66, r * 1.1, -r * 0.56, r * 1.5);
  ctx.quadraticCurveTo(-r * 0.22, r * 1.64, 0, r * 1.5);
  ctx.quadraticCurveTo(r * 0.22, r * 1.64, r * 0.56, r * 1.5);
  ctx.bezierCurveTo(r * 0.66, r * 1.1, r * 0.5, r * 0.5, r * 0.24, -r * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Robe folds and golden hem
  ctx.strokeStyle = gold
    ? 'rgba(180, 83, 9, 0.45)'
    : 'rgba(126, 34, 206, 0.24)';
  ctx.lineWidth = 1;
  for (const fold of [-0.16, 0, 0.16]) {
    ctx.beginPath();
    ctx.moveTo(r * fold * 0.7, r * 0.1);
    ctx.quadraticCurveTo(r * fold, r * 0.9, r * fold * 1.15, r * 1.42);
    ctx.stroke();
  }
  ctx.strokeStyle = gold ? '#f59e0b' : '#e9d5ff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.56, r * 1.5);
  ctx.quadraticCurveTo(-r * 0.22, r * 1.64, 0, r * 1.5);
  ctx.quadraticCurveTo(r * 0.22, r * 1.64, r * 0.56, r * 1.5);
  ctx.stroke();

  // Slim arms and cuffs
  for (const side of [-1, 1] as const) {
    ctx.strokeStyle = flash ? '#ffffff' : '#fefce8';
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * r * 0.24, -r * 0.08);
    ctx.quadraticCurveTo(
      side * r * 0.52,
      r * 0.32,
      side * r * 0.44,
      r * 0.72,
    );
    ctx.stroke();
    ctx.fillStyle = gold ? '#fbbf24' : '#fde68a';
    ctx.beginPath();
    ctx.arc(side * r * 0.44, r * 0.72, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chest prismatic jewel
  const jewel = ctx.createLinearGradient(-r * 0.1, -r * 0.24, r * 0.12, r * 0.06);
  if (gold) {
    jewel.addColorStop(0, '#ffffff');
    jewel.addColorStop(1, '#f59e0b');
  } else {
    jewel.addColorStop(0, '#f0abfc');
    jewel.addColorStop(0.5, '#818cf8');
    jewel.addColorStop(1, '#22d3ee');
  }
  ctx.fillStyle = flash ? '#ffffff' : jewel;
  ctx.strokeStyle = gold ? '#fde047' : '#f5f3ff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.26);
  ctx.lineTo(r * 0.12, r * 0.04);
  ctx.lineTo(0, r * 0.2);
  ctx.lineTo(-r * 0.12, r * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Neck and head
  ctx.fillStyle = flash ? '#ffffff' : '#fef3c7';
  ctx.fillRect(-r * 0.08, -r * 0.68, r * 0.16, r * 0.18);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.84, r * 0.23, r * 0.27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = gold ? '#b45309' : 'rgba(76, 29, 149, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Golden hair flowing beside the face
  ctx.fillStyle = flash ? '#ffffff' : gold ? '#fef08a' : '#fde68a';
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(side * r * 0.25, -r * 0.76, r * 0.11, r * 0.28, side * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, -r * 1.02, r * 0.24, r * 0.1, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Serene glowing eyes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const eyeGlowColor = gold
    ? 'rgba(255, 255, 255, 0.95)'
    : 'rgba(224, 231, 255, 0.95)';
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = eyeGlowColor;
    ctx.beginPath();
    ctx.ellipse(
      side * r * 0.08,
      -r * 0.86,
      r * 0.035,
      r * 0.05,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Golden halo crown
  ctx.save();
  ctx.translate(0, -r * 1.12);
  ctx.fillStyle = gold ? '#fff7ed' : '#fde047';
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, r * 0.05);
  ctx.lineTo(-r * 0.24, -r * 0.16);
  ctx.lineTo(-r * 0.1, -r * 0.06);
  ctx.lineTo(0, -r * 0.24);
  ctx.lineTo(r * 0.1, -r * 0.06);
  ctx.lineTo(r * 0.24, -r * 0.16);
  ctx.lineTo(r * 0.2, r * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = gold ? '#f59e0b' : '#f472b6';
  ctx.beginPath();
  ctx.arc(0, -r * 0.02, r * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Hit flash veil
  if (flash) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.2, r * 0.75, r * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Floating prismatic motes around the empress
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i += 1) {
    const t = now * 0.001 + i * 0.79;
    const ang = t * 0.9 + (i * Math.PI * 2) / 8;
    const orbit = r * (1.4 + 0.28 * Math.sin(t * 0.7));
    const px = e.x + Math.cos(ang) * orbit;
    const py = e.y + Math.sin(ang) * orbit * 0.7 - r * 0.2;
    const alpha = 0.28 + 0.5 * (0.5 + 0.5 * Math.sin(now * 0.005 + i * 1.3));
    ctx.fillStyle = gold
      ? `rgba(254, 249, 195, ${alpha})`
      : `hsla(${hueAt(hueBase, i * 42)}, 100%, 82%, ${alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, 1.2 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Public world-space renderer
// ---------------------------------------------------------------------------

export function drawExtraBosses(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  now: number,
): void {
  const queenSlime = state.queenSlime;
  if (queenSlime?.active) {
    const qr = Math.max(18, finiteOr(queenSlime.radius, 34));
    if (
      isOnScreen(
        state,
        finiteOr(queenSlime.x, 0),
        finiteOr(queenSlime.y, 0),
        qr * 4 + 140,
      )
    ) {
      drawQueenSlime(ctx, queenSlime, now);
      drawBossPixelSprite(
        ctx,
        'queen_slime',
        Math.sin(finiteOr(queenSlime.wingPhase, 0)) >= 0 ? 'wing_a' : 'wing_b',
        queenSlime.x,
        queenSlime.y,
        qr * 2.7,
        qr * 2.5,
        { hitFlash: finiteOr(queenSlime.invulnTimer, 0) > 0 },
      );
    }
  }

  const golem = state.golem;
  if (golem?.active) {
    const gr = Math.max(24, finiteOr(golem.radius, 44));
    if (
      isOnScreen(
        state,
        finiteOr(golem.x, 0),
        finiteOr(golem.y, 0),
        gr * 4 + 220,
      )
    ) {
      drawGolem(ctx, golem, now);
      drawBossPixelSprite(ctx, 'golem', 'body', golem.x, golem.y, gr * 2.3, gr * 2.45, {
        hitFlash: golem.invulnTimer > 0,
      });
      const headX = golem.headDetached ? golem.headX : golem.x;
      const headY = golem.headDetached ? golem.headY : golem.y - gr * 0.55;
      drawBossPixelSprite(ctx, 'golem', 'head', headX, headY, gr * 1.5, gr * 1.45, {
        hitFlash: golem.invulnTimer > 0,
      });
      for (const fist of golem.fists) {
        drawBossPixelSprite(
          ctx,
          'golem',
          'fist',
          fist.x,
          fist.y,
          Math.max(24, fist.radius * 2.1),
          Math.max(24, fist.radius * 2.1),
          { hitFlash: golem.invulnTimer > 0 },
        );
      }
    }
  }

  const duke = state.dukeFishron;
  if (duke?.active) {
    const dr = Math.max(20, finiteOr(duke.radius, 32));
    if (
      isOnScreen(
        state,
        finiteOr(duke.x, 0),
        finiteOr(duke.y, 0),
        dr * 5 + 200,
      )
    ) {
      drawDukeFishron(ctx, duke, now);
      drawBossPixelSprite(
        ctx,
        'duke_fishron',
        Math.sin(finiteOr(duke.wingPhase, 0)) >= 0 ? 'wing_a' : 'wing_b',
        duke.x,
        duke.y,
        dr * 3.1,
        dr * 2.6,
        { flipX: duke.facing === -1, hitFlash: duke.invulnTimer > 0 },
      );
    }
  }

  const empress = state.empressOfLight;
  if (empress?.active) {
    const er = Math.max(18, finiteOr(empress.radius, 28));
    if (
      isOnScreen(
        state,
        finiteOr(empress.x, 0),
        finiteOr(empress.y, 0),
        er * 4 + 120,
      )
    ) {
      drawEmpressOfLight(ctx, empress, now);
      drawBossPixelSprite(
        ctx,
        'empress_of_light',
        Math.sin(finiteOr(empress.wingPhase, 0)) >= 0 ? 'wing_a' : 'wing_b',
        empress.x,
        empress.y,
        er * 3,
        er * 3.2,
        { hitFlash: empress.invulnTimer > 0 },
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Boss health bars
// ---------------------------------------------------------------------------

interface BossBarPalette {
  panel: string;
  frame: string;
  title: string;
  track: string;
  pips: string;
  fill: [string, string, string, string];
}

function drawExtraBossBarPanel(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  barWidth: number,
  y: number,
  ratio: number,
  title: string,
  hpText: string,
  palette: BossBarPalette,
): void {
  const barHeight = 14;
  const x = Math.round((viewWidth - barWidth) / 2);
  const safeRatio = clamp01(ratio);

  ctx.save();

  // Dark fantasy chassis panel
  ctx.fillStyle = palette.panel;
  roundedRect(ctx, x - 10, y - 24, barWidth + 20, 40, 6);
  ctx.fill();
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Corner gem pips
  ctx.fillStyle = palette.pips;
  for (const cx of [x - 6, x + barWidth + 6]) {
    for (const cy of [y - 19, y + 13]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Title
  ctx.font = 'bold 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.title;
  ctx.fillText(title, x, y - 8);

  // HP readout
  ctx.font = 'bold 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(hpText, x + barWidth, y - 8);

  // Bar track
  ctx.fillStyle = palette.track;
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.fill();

  // Themed gradient fill
  if (safeRatio > 0) {
    const fillWidth = Math.max(1, (barWidth - 2) * safeRatio);
    const gradient = ctx.createLinearGradient(x, 0, x + barWidth, 0);
    gradient.addColorStop(0, palette.fill[0]);
    gradient.addColorStop(0.36, palette.fill[1]);
    gradient.addColorStop(0.72, palette.fill[2]);
    gradient.addColorStop(1, palette.fill[3]);
    ctx.fillStyle = gradient;
    roundedRect(ctx, x + 1, y + 1, fillWidth, barHeight - 2, 2);
    ctx.fill();

    // Specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, fillWidth - 2), 2);
  }

  // Segment ticks
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 9; i += 1) {
    const tickX = x + (barWidth * i) / 9;
    ctx.beginPath();
    ctx.moveTo(tickX, y + 2);
    ctx.lineTo(tickX, y + barHeight - 2);
    ctx.stroke();
  }

  // Frame border
  ctx.strokeStyle = palette.frame;
  roundedRect(ctx, x, y, barWidth, barHeight, 3);
  ctx.stroke();

  ctx.restore();
}

const QUEEN_SLIME_BAR: BossBarPalette = {
  panel: 'rgba(28, 12, 34, 0.92)',
  frame: 'rgba(244, 114, 182, 0.95)',
  title: '#fbcfe8',
  track: 'rgba(59, 7, 100, 0.85)',
  pips: '#f9a8d4',
  fill: ['#6b21a8', '#c026d3', '#f472b6', '#fdf2f8'],
};

const QUEEN_SLIME_BAR_PHASE2: BossBarPalette = {
  panel: 'rgba(34, 14, 42, 0.94)',
  frame: 'rgba(232, 121, 249, 0.98)',
  title: '#fce7f3',
  track: 'rgba(76, 5, 110, 0.9)',
  pips: '#f0abfc',
  fill: ['#7e22ce', '#db2777', '#f9a8d4', '#ffffff'],
};

const GOLEM_BAR: BossBarPalette = {
  panel: 'rgba(32, 19, 7, 0.93)',
  frame: 'rgba(251, 191, 36, 0.92)',
  title: '#fde68a',
  track: 'rgba(69, 26, 3, 0.9)',
  pips: '#fbbf24',
  fill: ['#7c2d12', '#b45309', '#f59e0b', '#fde047'],
};

const GOLEM_BAR_PHASE2: BossBarPalette = {
  panel: 'rgba(38, 22, 6, 0.95)',
  frame: 'rgba(253, 224, 71, 0.98)',
  title: '#fef9c3',
  track: 'rgba(87, 37, 10, 0.92)',
  pips: '#fde047',
  fill: ['#b45309', '#f59e0b', '#facc15', '#fffbeb'],
};

const DUKE_BAR: BossBarPalette = {
  panel: 'rgba(5, 27, 33, 0.93)',
  frame: 'rgba(34, 211, 238, 0.92)',
  title: '#a5f3fc',
  track: 'rgba(8, 51, 68, 0.9)',
  pips: '#67e8f9',
  fill: ['#0e7490', '#0891b2', '#22d3ee', '#cffafe'],
};

const DUKE_BAR_PHASE2: BossBarPalette = {
  panel: 'rgba(4, 30, 40, 0.94)',
  frame: 'rgba(103, 232, 249, 0.96)',
  title: '#cffafe',
  track: 'rgba(8, 47, 73, 0.92)',
  pips: '#a5f3fc',
  fill: ['#155e75', '#0e7490', '#22d3ee', '#ecfeff'],
};

const DUKE_BAR_PHASE3: BossBarPalette = {
  panel: 'rgba(3, 20, 32, 0.96)',
  frame: 'rgba(94, 234, 212, 0.98)',
  title: '#ccfbf1',
  track: 'rgba(12, 74, 110, 0.94)',
  pips: '#5eead4',
  fill: ['#0f766e', '#0891b2', '#22d3ee', '#ffffff'],
};

const EMPRESS_BAR_NIGHT: BossBarPalette = {
  panel: 'rgba(24, 16, 36, 0.93)',
  frame: 'rgba(240, 171, 252, 0.95)',
  title: '#f5d0fe',
  track: 'rgba(49, 46, 129, 0.88)',
  pips: '#e9d5ff',
  fill: ['#f472b6', '#facc15', '#4ade80', '#38bdf8'],
};

const EMPRESS_BAR_DAY: BossBarPalette = {
  panel: 'rgba(38, 28, 6, 0.95)',
  frame: 'rgba(253, 224, 71, 0.99)',
  title: '#fef9c3',
  track: 'rgba(120, 53, 15, 0.9)',
  pips: '#fde047',
  fill: ['#fbbf24', '#fde047', '#fffbeb', '#ffffff'],
};

export function drawExtraBossBars(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewWidth: number,
  barWidth: number,
  baseY: number,
  startStackIndex: number,
): number {
  const spacing = 42;
  let stackIndex = Number.isFinite(startStackIndex)
    ? Math.max(0, Math.floor(startStackIndex))
    : 0;

  const barY = (): number => baseY - stackIndex * spacing;

  const queenSlime = state.queenSlime;
  if (queenSlime?.active) {
    const phase2 = queenSlime.phase === 2;
    drawExtraBossBarPanel(
      ctx,
      viewWidth,
      barWidth,
      barY(),
      finiteOr(queenSlime.hp, 0) / Math.max(1, finiteOr(queenSlime.maxHp, 1)),
      phase2 ? '史莱姆皇后 · 圣翼降临' : '史莱姆皇后',
      `${Math.ceil(Math.max(0, finiteOr(queenSlime.hp, 0)))} / ${Math.max(1, finiteOr(queenSlime.maxHp, 1))}`,
      phase2 ? QUEEN_SLIME_BAR_PHASE2 : QUEEN_SLIME_BAR,
    );
    stackIndex += 1;
  }

  const golem = state.golem;
  if (golem?.active) {
    const phase2 = golem.phase === 2 || golem.headDetached === true;
    drawExtraBossBarPanel(
      ctx,
      viewWidth,
      barWidth,
      barY(),
      finiteOr(golem.hp, 0) / Math.max(1, finiteOr(golem.maxHp, 1)),
      phase2 ? '石巨人 · 离体炽阳' : '石巨人',
      `${Math.ceil(Math.max(0, finiteOr(golem.hp, 0)))} / ${Math.max(1, finiteOr(golem.maxHp, 1))}`,
      phase2 ? GOLEM_BAR_PHASE2 : GOLEM_BAR,
    );
    stackIndex += 1;
  }

  const duke = state.dukeFishron;
  if (duke?.active) {
    const phase = duke.phase ?? 1;
    const title =
      phase >= 3
        ? '猪龙鱼公爵 · 沧海幻影'
        : phase === 2
          ? '猪龙鱼公爵 · 深海狂澜'
          : '猪龙鱼公爵';
    const palette =
      phase >= 3
        ? DUKE_BAR_PHASE3
        : phase === 2
          ? DUKE_BAR_PHASE2
          : DUKE_BAR;
    drawExtraBossBarPanel(
      ctx,
      viewWidth,
      barWidth,
      barY(),
      finiteOr(duke.hp, 0) / Math.max(1, finiteOr(duke.maxHp, 1)),
      title,
      `${Math.ceil(Math.max(0, finiteOr(duke.hp, 0)))} / ${Math.max(1, finiteOr(duke.maxHp, 1))}`,
      palette,
    );
    stackIndex += 1;
  }

  const empress = state.empressOfLight;
  if (empress?.active) {
    const enraged = empress.daytimeEnraged === true;
    drawExtraBossBarPanel(
      ctx,
      viewWidth,
      barWidth,
      barY(),
      finiteOr(empress.hp, 0) / Math.max(1, finiteOr(empress.maxHp, 1)),
      enraged ? '光之女皇 · 烈日狂暴' : '光之女皇',
      `${Math.ceil(Math.max(0, finiteOr(empress.hp, 0)))} / ${Math.max(1, finiteOr(empress.maxHp, 1))}`,
      enraged ? EMPRESS_BAR_DAY : EMPRESS_BAR_NIGHT,
    );
    stackIndex += 1;
  }

  return stackIndex;
}
