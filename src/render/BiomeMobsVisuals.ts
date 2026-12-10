import type { EnemyEntity } from '../types';

/**
 * Crisp pixel-art renderer for the seventeen v1.9.0/v2.9.0 biome-native mobs.
 *
 * Every sprite is drawn from integer-aligned fillRect blocks so it stays sharp
 * at any canvas scale. Returns false for any other enemy kind so the caller can
 * fall back to its existing renderer.
 */
export function drawBiomeMob(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyEntity,
  nowMs: number,
): boolean {
  const width = Math.max(12, Math.round(enemy.width));
  const height = Math.max(12, Math.round(enemy.height));
  const cx = Math.round(enemy.x + width / 2);
  const footY = Math.round(enemy.y + height);
  const facing = enemy.facing === -1 ? -1 : 1;

  const block = (
    color: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  const shadow = (radius: number): void => {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, radius, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  switch (enemy.kind) {
    case 'ice_bat': {
      const bob = Math.round(Math.sin(nowMs * 0.007 + enemy.id * 0.9) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const flap = Math.sin(nowMs * 0.026 + enemy.id * 1.3);
      const lift = Math.round(flap * 3);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing, 1);

      // Frost-blue wings with a dark silhouette edge.
      block('#0c4a6e', -11, -1 + lift, 5, 2);
      block('#075985', -10, -3 + lift, 5, 3);
      block('#0284c7', -8, -2 + lift, 5, 3);
      block('#38bdf8', -7, -1 + lift, 4, 2);
      block('#bae6fd', -9, -3 + lift, 2, 1);
      block('#0c4a6e', 6, -1 + lift, 5, 2);
      block('#075985', 5, -3 + lift, 5, 3);
      block('#0284c7', 3, -2 + lift, 5, 3);
      block('#38bdf8', 3, -1 + lift, 4, 2);
      block('#bae6fd', 7, -3 + lift, 2, 1);
      block('#0c4a6e', -6, 1 + lift, 2, 1);
      block('#0c4a6e', 4, 1 + lift, 2, 1);

      // Compact furry body.
      block('#0c4a6e', -3, -2, 6, 6);
      block('#0284c7', -2, -2, 4, 5);
      block('#38bdf8', -2, -1, 2, 2);
      block('#bae6fd', -1, 0, 1, 1);
      block('#0c4a6e', 2, 2, 1, 2);

      // Crystalline ears poking above the head.
      block('#075985', -2, -6, 1, 3);
      block('#38bdf8', -2, -5, 1, 2);
      block('#075985', 1, -6, 1, 3);
      block('#38bdf8', 1, -5, 1, 2);

      // Head with glowing sky-blue eyes.
      block('#075985', -3, -4, 6, 3);
      block('#38bdf8', -2, -3, 1, 2);
      block('#38bdf8', 1, -3, 1, 2);
      block('#bae6fd', -2, -3, 1, 1);
      block('#bae6fd', 1, -3, 1, 1);
      block('#bae6fd', -1, 4, 2, 1);

      ctx.restore();
      return true;
    }

    case 'snow_flinx': {
      const hop = Math.max(0, Math.sin(nowMs * 0.007 + enemy.id * 1.4));
      const lift = Math.round(hop * 5);
      const squash = Math.round(hop * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 16))),
      );
      const bodyTop = -13 + squash;
      const bodyH = 11 - squash;

      shadow(6);

      ctx.save();
      ctx.translate(cx, footY - lift);
      ctx.scale(facing * scale, scale);

      // Fluffy tail sweeping out behind the body.
      block('#1e293b', -10, bodyTop + 4, 4, 4);
      block('#cbd5e1', -9, bodyTop + 5, 3, 2);
      block('#f8fafc', -8, bodyTop + 6, 2, 1);

      // Pale-blue feet.
      block('#93c5fd', -5, -3, 4, 2);
      block('#93c5fd', 2, -3, 4, 2);
      block('#cbd5e1', -5, -1, 4, 1);
      block('#cbd5e1', 2, -1, 4, 1);

      // Fluffy white body with crisp dark outline.
      block('#1e293b', -7, bodyTop, 14, bodyH);
      block('#f8fafc', -6, bodyTop + 1, 12, bodyH - 2);
      block('#e2e8f0', -6, bodyTop + bodyH - 4, 12, 2);
      block('#cbd5e1', -6, bodyTop + bodyH - 2, 12, 1);
      block('#93c5fd', -7, bodyTop + 3, 2, Math.max(1, bodyH - 5));
      block('#93c5fd', 5, bodyTop + 3, 2, Math.max(1, bodyH - 5));

      // Expressive dark pixel eyes with glints.
      block('#1e293b', -4, bodyTop + 3, 2, 2);
      block('#1e293b', 2, bodyTop + 3, 2, 2);
      block('#f8fafc', -4, bodyTop + 3, 1, 1);
      block('#f8fafc', 2, bodyTop + 3, 1, 1);
      block('#64748b', 0, bodyTop + 6, 1, 1);

      // Cute tufted ears and cheek fluff.
      block('#1e293b', -6, bodyTop - 3, 3, 4);
      block('#f8fafc', -5, bodyTop - 2, 2, 3);
      block('#93c5fd', -5, bodyTop - 1, 1, 1);
      block('#1e293b', 3, bodyTop - 3, 3, 4);
      block('#f8fafc', 4, bodyTop - 2, 2, 3);
      block('#93c5fd', 4, bodyTop - 1, 1, 1);
      block('#93c5fd', -8, bodyTop + 5, 1, 2);
      block('#93c5fd', 7, bodyTop + 5, 1, 2);

      ctx.restore();
      return true;
    }

    case 'vulture': {
      const airborne = Math.abs(enemy.vy) > 10 || !enemy.onGround;
      const flap = Math.sin(nowMs * 0.012 + enemy.id * 1.7);
      const wingLift = Math.round(flap * 4);
      const bodyLift = airborne ? -8 + Math.round(flap * 2) : 0;
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 22))),
      );

      if (!airborne) {
        shadow(9);
      }

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Tail feathers.
      block('#451a03', -12, -10 + bodyLift, 5, 2);
      block('#78350f', -10, -11 + bodyLift, 5, 3);
      block('#b45309', -9, -11 + bodyLift, 3, 1);

      // Legs and talons.
      block('#a16207', -3, -5 + bodyLift, 2, 4);
      block('#a16207', 1, -5 + bodyLift, 2, 4);
      block('#facc15', -4, -2 + bodyLift, 3, 1);
      block('#facc15', 1, -2 + bodyLift, 3, 1);
      block('#1c1917', -4, -1 + bodyLift, 1, 1);
      block('#1c1917', 3, -1 + bodyLift, 1, 1);

      // Dusty brown body.
      block('#451a03', -7, -14 + bodyLift, 13, 9);
      block('#78350f', -6, -13 + bodyLift, 11, 7);
      block('#b45309', -5, -12 + bodyLift, 7, 4);
      block('#78350f', 2, -12 + bodyLift, 3, 5);
      block('#1c1917', -6, -6 + bodyLift, 10, 1);

      // Wings: wide dark flapping span in the air, folded against the body on a perch.
      if (airborne) {
        block('#451a03', -16, -12 + bodyLift + wingLift, 12, 3);
        block('#78350f', -14, -11 + bodyLift + wingLift, 10, 3);
        block('#b45309', -13, -10 + bodyLift + wingLift, 8, 2);
        block('#d6d3d1', -16, -12 + bodyLift + wingLift, 2, 1);
        block('#451a03', 4, -12 + bodyLift - wingLift, 12, 3);
        block('#78350f', 4, -11 + bodyLift - wingLift, 10, 3);
        block('#b45309', 5, -10 + bodyLift - wingLift, 8, 2);
        block('#d6d3d1', 14, -12 + bodyLift - wingLift, 2, 1);
      } else {
        block('#451a03', -2, -13 + bodyLift, 6, 8);
        block('#78350f', -1, -12 + bodyLift, 4, 6);
        block('#b45309', 0, -12 + bodyLift, 2, 3);
        block('#1c1917', 2, -9 + bodyLift, 1, 3);
      }

      // Pale neck ruff and bald head.
      block('#d6d3d1', -5, -17 + bodyLift, 9, 4);
      block('#a8a29e', -5, -14 + bodyLift, 9, 1);
      block('#e7e5e4', 3, -20 + bodyLift, 4, 4);
      block('#d6d3d1', 3, -17 + bodyLift, 3, 1);
      block('#1c1917', 5, -19 + bodyLift, 1, 1);
      block('#facc15', 7, -19 + bodyLift, 3, 2);
      block('#f59e0b', 10, -18 + bodyLift, 1, 1);
      block('#facc15', 9, -17 + bodyLift, 2, 1);

      ctx.restore();
      return true;
    }

    case 'jungle_slime': {
      const bounce = Math.abs(Math.sin(nowMs * 0.006 + enemy.id * 1.2));
      const lift = Math.round(bounce * 7);
      const squish = Math.round((1 - bounce) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 16))),
      );
      const bodyW = 18 + squish * 2;
      const bodyH = 12 - squish;
      const bodyTop = -bodyH;

      shadow(9);

      ctx.save();
      ctx.translate(cx, footY - lift);
      ctx.scale(facing * scale, scale);

      // Mossy emerald body with a translucent lime rim.
      block('#14532d', -9 - squish, bodyTop, bodyW, bodyH);
      block('#15803d', -8 - squish, bodyTop + 1, bodyW - 2, bodyH - 2);
      block('#22c55e', -7 - squish, bodyTop + 2, bodyW - 4, bodyH - 3);
      block('#86efac', -5 - squish, bodyTop + 2, 5, 2);
      block('#86efac', -2 - squish, bodyTop + 1, 3, 1);
      block('#166534', -8 - squish, bodyTop + bodyH - 3, bodyW - 2, 2);

      // Mossy dark core.
      block('#14532d', -2, bodyTop + 5, 4, 3);
      block('#166534', -1, bodyTop + 5, 2, 2);
      block('#86efac', 2, bodyTop + 4, 1, 1);

      // Cute dark eyes and a tiny smile.
      block('#052e16', -4, bodyTop + 5, 1, 2);
      block('#052e16', 2, bodyTop + 5, 1, 2);
      block('#052e16', -1, bodyTop + 8, 2, 1);

      // Two-leaf jungle sprout on top.
      block('#166534', 0, bodyTop - 3, 1, 3);
      block('#22c55e', -3, bodyTop - 4, 3, 2);
      block('#4ade80', -3, bodyTop - 4, 2, 1);
      block('#15803d', 1, bodyTop - 5, 3, 2);
      block('#4ade80', 2, bodyTop - 5, 2, 1);

      ctx.restore();
      return true;
    }

    case 'man_eater': {
      const snap = Math.sin(nowMs * 0.015 + enemy.id);
      const jawOpen = Math.round((snap * 0.5 + 0.5) * 5);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 26))),
      );
      const upperBottom = -22 - jawOpen;
      const lowerTop = -20 + jawOpen;

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Thorny green vine tail curling behind the stalk.
      for (let i = 0; i < 4; i += 1) {
        const vx = -3 - i * 3;
        const vy = -2 + Math.round(Math.sin(nowMs * 0.005 + enemy.id + i * 0.8) * 2) + i;
        block('#14532d', vx, vy, 4, 3);
        block('#15803d', vx + 1, vy, 2, 2);
        block('#4ade80', vx + 1, vy - 1, 1, 1);
      }

      // Stalk and calyx cup.
      block('#14532d', -2, -14, 4, 11);
      block('#15803d', -1, -14, 2, 10);
      block('#22c55e', 0, -12, 1, 5);
      block('#14532d', -8, -19, 16, 6);
      block('#15803d', -7, -18, 14, 5);
      block('#22c55e', -5, -17, 10, 2);
      block('#86efac', -4, -17, 4, 1);

      // Upper and lower crimson jaws.
      block('#14532d', -8, upperBottom - 3, 16, 4);
      block('#15803d', -7, upperBottom - 2, 14, 2);
      block('#22c55e', -6, upperBottom - 3, 8, 1);
      block('#14532d', -8, lowerTop, 16, 4);
      block('#15803d', -7, lowerTop + 1, 14, 2);
      block('#4ade80', -5, lowerTop + 2, 8, 1);

      // Blood-red maw with snapping white fangs.
      if (lowerTop > upperBottom) {
        block('#7f1d1d', -7, upperBottom, 14, lowerTop - upperBottom);
        block('#b91c1c', -6, upperBottom, 12, 1);
        block('#ef4444', -5, upperBottom + 1, 10, 1);
        for (let f = 0; f < 5; f += 1) {
          block('#f8fafc', -6 + f * 3, upperBottom, 1, 2);
          block('#f8fafc', -5 + f * 3, lowerTop - 2, 1, 2);
          block('#e2e8f0', -6 + f * 3, upperBottom + 1, 1, 1);
        }
      }

      // Leafy crown around the calyx.
      block('#15803d', -10, upperBottom - 1, 3, 3);
      block('#22c55e', -9, upperBottom - 1, 2, 1);
      block('#15803d', 7, upperBottom - 1, 3, 3);
      block('#22c55e', 7, upperBottom - 1, 2, 1);

      ctx.restore();
      return true;
    }

    case 'devourer': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 32, height / 18))),
      );
      const phase = nowMs * 0.008 + enemy.id;
      const cy = Math.round(enemy.y + height / 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Four undulating body segments, tail first so the head overlaps.
      for (let i = 3; i >= 0; i -= 1) {
        const sx = 6 - i * 7;
        const sy = Math.round(Math.sin(phase - i * 0.9) * 3);
        const segment = 4 - i;
        block('#2e1065', sx - segment, sy - segment, segment * 2, segment * 2);
        block('#3b0764', sx - segment + 1, sy - segment + 1, segment * 2 - 2, segment * 2 - 2);
        block('#6b21a8', sx - segment + 2, sy - segment + 1, Math.max(1, segment * 2 - 4), Math.max(1, segment * 2 - 4));
        block('#a855f7', sx, sy - segment + 1, 1, 1);
        // Dorsal spike.
        block('#6b21a8', sx, sy - segment - 2, 1, 2);
        block('#c084fc', sx, sy - segment - 2, 1, 1);
      }

      // Head with glowing magenta-yellow mandibles.
      const hy = Math.round(Math.sin(phase) * 2);
      block('#2e1065', 3, hy - 4, 7, 8);
      block('#3b0764', 4, hy - 3, 5, 6);
      block('#6b21a8', 5, hy - 2, 4, 4);
      block('#a855f7', 6, hy - 2, 2, 1);
      block('#f0abfc', 9, hy - 3, 2, 1);
      block('#f0abfc', 9, hy + 2, 2, 1);
      block('#facc15', 8, hy - 1, 2, 2);
      block('#fde047', 9, hy, 1, 1);
      block('#facc15', 6, hy - 2, 1, 1);
      block('#facc15', 6, hy + 1, 1, 1);

      // Curling tail tip connected to the last segment.
      const tailY = Math.round(Math.sin(phase - 3.2) * 3);
      block('#3b0764', -19, tailY - 1, 5, 3);
      block('#6b21a8', -17, tailY, 3, 1);
      block('#3b0764', -22, tailY - 2, 3, 2);
      block('#6b21a8', -21, tailY - 1, 1, 1);

      ctx.restore();
      return true;
    }

    case 'spore_zombie': {
      const walk = Math.sin(nowMs * 0.009 + enemy.id * 1.4);
      const stride = Math.round(walk * 2);
      const armSwing = Math.round(Math.sin(nowMs * 0.007 + enemy.id) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 30))),
      );

      shadow(8);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Striding legs and heavy fungal boots.
      block('#1e3a8a', -4, -10, 3, 6);
      block('#93c5fd', -4 + stride, -5, 3, 3);
      block('#172554', -6 + stride, -2, 5, 2);
      block('#1e3a8a', 1, -10, 3, 6);
      block('#93c5fd', 1 - stride, -5, 3, 3);
      block('#172554', 1 - stride, -2, 5, 2);

      // Pale-blue torso and ragged fungal shirt.
      block('#1e3a8a', -5, -21, 10, 12);
      block('#3b82f6', -4, -21, 8, 10);
      block('#60a5fa', -3, -20, 4, 2);
      block('#1e40af', -4, -12, 8, 1);
      block('#172554', -5, -14, 2, 3);
      block('#172554', 3, -13, 2, 2);

      // Arms: one reaching, one hanging.
      block('#1e3a8a', -7, -20, 2, 8);
      block('#60a5fa', -7, -14, 2, 3);
      block('#93c5fd', -7, -11, 2, 1);
      block('#1e3a8a', 5, -20, 2, 6);
      block('#60a5fa', 5 + armSwing, -15, 2, 4);
      block('#93c5fd', 5 + armSwing, -12, 2, 1);

      // Shambling pale-blue head with hollow sockets.
      block('#1e3a8a', -4, -28, 8, 7);
      block('#60a5fa', -3, -27, 6, 5);
      block('#93c5fd', -3, -27, 3, 2);
      block('#0f172a', -2, -25, 2, 2);
      block('#0f172a', 1, -25, 2, 2);
      block('#172554', -2, -22, 4, 1);
      block('#1e3a8a', -1, -21, 2, 1);

      // Glowing electric-blue umbrella mushroom cap.
      block('#1e3a8a', -12, -34, 24, 3);
      block('#2563eb', -12, -37, 24, 4);
      block('#38bdf8', -10, -38, 20, 3);
      block('#60a5fa', -9, -36, 18, 1);
      block('#e0f2fe', -7, -38, 4, 2);
      block('#e0f2fe', 1, -37, 3, 2);
      block('#e0f2fe', 7, -38, 2, 1);
      block('#1d4ed8', -12, -35, 24, 1);
      block('#1e3a8a', -2, -31, 4, 3);
      block('#38bdf8', -1, -31, 2, 2);
      block('#e0f2fe', 0, -31, 1, 1);

      ctx.restore();
      return true;
    }

    case 'hellbat': {
      const bob = Math.round(Math.sin(nowMs * 0.009 + enemy.id * 1.1) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const flap = Math.sin(nowMs * 0.036 + enemy.id * 1.9);
      const lift = Math.round(flap * 4);
      const ember = Math.sin(nowMs * 0.02 + enemy.id * 3.1) > 0.2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing, 1);

      // Obsidian wings with molten-orange membranes and ember tips.
      block('#0c0a09', -11, -1 + lift, 5, 2);
      block('#1c1917', -10, -3 + lift, 5, 3);
      block('#9a3412', -8, -2 + lift, 5, 3);
      block('#ea580c', -7, -1 + lift, 4, 2);
      block('#facc15', -9, -3 + lift, 2, 1);
      block('#0c0a09', 6, -1 + lift, 5, 2);
      block('#1c1917', 5, -3 + lift, 5, 3);
      block('#9a3412', 3, -2 + lift, 5, 3);
      block('#ea580c', 3, -1 + lift, 4, 2);
      block('#facc15', 7, -3 + lift, 2, 1);
      if (ember) {
        block('#fde047', -10, -4 + lift, 1, 1);
        block('#fde047', 9, -4 + lift, 1, 1);
      }

      // Blazing obsidian body with a molten belly crack.
      block('#1c1917', -3, -2, 6, 6);
      block('#292524', -2, -2, 4, 5);
      block('#ea580c', -1, 0, 2, 2);
      block('#facc15', -1, 1, 1, 1);
      block('#1c1917', 2, 2, 1, 2);

      // Ears and fiery yellow eyes.
      block('#1c1917', -2, -6, 1, 3);
      block('#1c1917', 1, -6, 1, 3);
      block('#292524', -2, -5, 1, 1);
      block('#292524', 1, -5, 1, 1);
      block('#1c1917', -3, -4, 6, 3);
      block('#facc15', -2, -3, 1, 2);
      block('#facc15', 1, -3, 1, 2);
      block('#fde047', -2, -3, 1, 1);
      block('#fde047', 1, -3, 1, 1);
      block('#ea580c', -1, 4, 2, 1);

      ctx.restore();
      return true;
    }

    case 'fire_imp': {
      const bob = Math.round(Math.sin(nowMs * 0.006 + enemy.id * 1.2) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 22))),
      );
      const wingFlap = Math.round(Math.sin(nowMs * 0.02 + enemy.id) * 2);
      const flicker = 0.5 + 0.5 * Math.sin(nowMs * 0.02 + enemy.id * 2.1);
      const orb = flicker > 0.45 ? 3 : 2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Curling tail with a flame tip.
      block('#7f1d1d', -2, 3, 2, 6);
      block('#991b1b', -1, 6, 1, 4);
      block('#ea580c', -2, 9, 2, 2);
      block('#facc15', -1, 10, 1, 1);

      // Small dark bat wings beating behind the body.
      block('#1c1917', -10, -4 + wingFlap, 6, 3);
      block('#450a0a', -8, -3 + wingFlap, 4, 2);
      block('#1c1917', 4, -4 - wingFlap, 6, 3);
      block('#450a0a', 4, -3 - wingFlap, 4, 2);

      // Crimson body with a hot core.
      block('#1c1917', -4, -4, 8, 10);
      block('#991b1b', -3, -4, 6, 9);
      block('#dc2626', -2, -3, 4, 6);
      block('#f87171', -2, -2, 2, 2);
      block('#7f1d1d', -3, 3, 6, 2);

      // Arms holding flickering flame orbs.
      block('#991b1b', -6, -3, 2, 5);
      block('#dc2626', -6, 0, 2, 2);
      block('#991b1b', 4, -3, 2, 5);
      block('#dc2626', 4, 0, 2, 2);
      block('#fde047', -8, -5, orb, orb);
      block('#f59e0b', -8, -4, orb - 1, orb - 1);
      block('#fde047', 5, -5, orb, orb);
      block('#f59e0b', 6, -4, orb - 1, orb - 1);

      // Head, curved dark horns and glowing yellow eyes.
      block('#1c1917', -4, -9, 2, 4);
      block('#1c1917', -5, -10, 1, 2);
      block('#1c1917', 2, -9, 2, 4);
      block('#1c1917', 4, -10, 1, 2);
      block('#7f1d1d', -3, -8, 6, 5);
      block('#dc2626', -2, -7, 4, 3);
      block('#fde047', -2, -6, 1, 1);
      block('#fde047', 1, -6, 1, 1);
      block('#fca5a5', -1, -4, 2, 1);
      block('#fde047', -1, -4, 1, 1);

      ctx.restore();
      return true;
    }

    case 'angry_bones': {
      const walk = Math.sin(nowMs * 0.01 + enemy.id * 1.6);
      const stride = Math.round(walk * 2);
      const armSwing = Math.round(Math.sin(nowMs * 0.008 + enemy.id) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 30))),
      );

      shadow(8);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Striding bony legs.
      block('#94a3b8', -4, -9, 3, 5);
      block('#e2e8f0', -4 + stride, -4, 3, 3);
      block('#cbd5e1', -5 + stride, -1, 4, 1);
      block('#94a3b8', 1, -9, 3, 5);
      block('#e2e8f0', 1 - stride, -4, 3, 3);
      block('#cbd5e1', 1 - stride, -1, 4, 1);
      block('#64748b', -4 + stride, -3, 1, 1);
      block('#64748b', 3 - stride, -3, 1, 1);

      // Pelvis and tattered indigo dungeon tunic.
      block('#e2e8f0', -3, -11, 6, 2);
      block('#1e1b4b', -5, -20, 10, 10);
      block('#312e81', -4, -20, 8, 8);
      block('#4338ca', -3, -19, 6, 2);
      block('#1e1b4b', -5, -12, 2, 3);
      block('#1e1b4b', 3, -12, 2, 2);
      block('#4338ca', -2, -15, 4, 1);

      // Bone arms; the forward hand grips an iron club.
      block('#e2e8f0', -6, -19, 2, 6);
      block('#cbd5e1', -6, -13, 2, 2);
      block('#94a3b8', -6, -18, 1, 4);
      block('#e2e8f0', 4, -19, 2, 4);
      block('#cbd5e1', 4 + armSwing, -16, 2, 3);
      block('#f8fafc', 4 + armSwing, -13, 2, 2);

      // Iron club with a wrapped brown grip.
      block('#78350f', 6, -13, 1, 8);
      block('#a16207', 6, -9, 1, 3);
      block('#64748b', 4, -18, 7, 3);
      block('#94a3b8', 3, -17, 2, 2);
      block('#cbd5e1', 5, -18, 3, 1);
      block('#334155', 4, -16, 7, 1);

      // Skull with hollow sockets.
      block('#e2e8f0', -4, -28, 8, 7);
      block('#f8fafc', -4, -28, 8, 2);
      block('#cbd5e1', -3, -22, 6, 2);
      block('#0f172a', -3, -26, 2, 2);
      block('#0f172a', 1, -26, 2, 2);
      block('#3b82f6', -3, -25, 1, 1);
      block('#3b82f6', 2, -25, 1, 1);
      block('#111827', -1, -24, 1, 1);
      block('#94a3b8', -2, -21, 1, 1);
      block('#94a3b8', 0, -21, 1, 1);
      block('#94a3b8', 2, -21, 1, 1);

      // Dark cobalt-steel iron helm with a glowing blue brow band.
      block('#1e3a8a', -5, -32, 10, 6);
      block('#3b82f6', -4, -31, 8, 2);
      block('#60a5fa', -3, -32, 4, 1);
      block('#1e3a8a', -6, -29, 2, 4);
      block('#1e3a8a', 5, -29, 2, 4);
      block('#172554', -5, -27, 10, 1);
      block('#1e3a8a', -1, -34, 2, 2);
      block('#3b82f6', 0, -34, 1, 1);
      block('#93c5fd', -3, -30, 2, 1);

      ctx.restore();
      return true;
    }

    case 'antlion_charger': {
      const scuttle = Math.sin(nowMs * 0.024 + enemy.id * 1.4);
      const legLift = Math.round(scuttle * 2);
      const jaw = Math.round(Math.max(0, Math.sin(nowMs * 0.02 + enemy.id * 1.1)) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 16))),
      );

      shadow(10);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Three pairs of scuttling chitin legs.
      block('#451a03', -9, -4 + legLift, 3, 2);
      block('#78350f', -8, -3 + legLift, 2, 2);
      block('#451a03', -5, -3 - legLift, 3, 2);
      block('#7c2d12', -4, -2 - legLift, 2, 2);
      block('#451a03', 0, -4 + legLift, 3, 2);
      block('#78350f', 1, -3 + legLift, 2, 2);

      // Warm sandstone-gold armored carapace with plate seams.
      block('#451a03', -10, -12, 19, 10);
      block('#b45309', -9, -11, 17, 8);
      block('#d97706', -8, -11, 14, 5);
      block('#f59e0b', -7, -10, 10, 3);
      block('#fbbf24', -6, -10, 6, 2);
      block('#fde68a', -4, -10, 3, 1);
      block('#7c2d12', -9, -5, 17, 2);
      block('#451a03', -4, -11, 1, 7);
      block('#451a03', 2, -10, 1, 6);

      // Dorsal armor spikes.
      block('#451a03', -6, -14, 2, 2);
      block('#d97706', -6, -14, 1, 1);
      block('#451a03', -1, -15, 2, 3);
      block('#f59e0b', -1, -15, 1, 1);
      block('#451a03', 4, -13, 2, 2);
      block('#d97706', 4, -13, 1, 1);

      // Head with snapping pincers and a glowing amber eye.
      block('#451a03', 7, -10, 5, 7);
      block('#b45309', 8, -9, 4, 5);
      block('#d97706', 9, -9, 3, 2);
      block('#1c1917', 9, -7, 2, 2);
      block('#fde047', 9, -7, 1, 1);
      block('#451a03', 11, -9 - jaw, 4, 2);
      block('#f59e0b', 12, -9 - jaw, 3, 1);
      block('#fde68a', 14, -9 - jaw, 1, 1);
      block('#451a03', 11, -4 + jaw, 4, 2);
      block('#d97706', 12, -3 + jaw, 3, 1);
      block('#fde68a', 14, -3 + jaw, 1, 1);

      ctx.restore();
      return true;
    }

    case 'dune_splicer': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 28, height / 16))),
      );
      const phase = nowMs * 0.009 + enemy.id;
      const cy = Math.round(enemy.y + height / 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Amber-ochre body segments, tail first so the head overlaps.
      for (let i = 3; i >= 0; i -= 1) {
        const sx = 6 - i * 6;
        const sy = Math.round(Math.sin(phase - i * 0.9) * 2);
        const segment = 4 - i;
        block('#451a03', sx - segment, sy - segment, segment * 2, segment * 2);
        block(
          '#78350f',
          sx - segment + 1,
          sy - segment + 1,
          segment * 2 - 2,
          segment * 2 - 2,
        );
        block(
          '#d97706',
          sx - segment + 2,
          sy - segment + 1,
          Math.max(1, segment * 2 - 4),
          Math.max(1, segment * 2 - 4),
        );
        block('#fbbf24', sx, sy - segment + 1, 1, 1);
        block('#78350f', sx, sy - segment - 2, 1, 2);
        block('#f59e0b', sx, sy - segment - 2, 1, 1);
      }

      // Head with dark, snapping mandibles.
      const hy = Math.round(Math.sin(phase) * 2);
      block('#451a03', 3, hy - 4, 7, 8);
      block('#b45309', 4, hy - 3, 5, 6);
      block('#d97706', 5, hy - 2, 4, 4);
      block('#fde047', 7, hy - 2, 1, 1);
      block('#fde047', 7, hy + 1, 1, 1);
      block('#1c1917', 9, hy - 4, 4, 2);
      block('#292524', 11, hy - 5, 2, 1);
      block('#1c1917', 9, hy + 2, 4, 2);
      block('#292524', 11, hy + 4, 2, 1);

      // Curling tail tip.
      const tailY = Math.round(Math.sin(phase - 3.2) * 2);
      block('#451a03', -20, tailY - 1, 5, 3);
      block('#b45309', -18, tailY, 3, 1);
      block('#451a03', -23, tailY - 2, 3, 2);
      block('#d97706', -22, tailY - 1, 1, 1);

      ctx.restore();
      return true;
    }

    case 'ice_elemental': {
      const bob = Math.round(Math.sin(nowMs * 0.006 + enemy.id * 1.2) * 3);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 24))),
      );
      const flicker = 0.5 + 0.5 * Math.sin(nowMs * 0.014 + enemy.id * 2.3);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Orbiting ice shards.
      for (let i = 0; i < 3; i += 1) {
        const angle = nowMs * 0.0032 + enemy.id + (i * Math.PI * 2) / 3;
        const shardX = Math.round(Math.cos(angle) * 14);
        const shardY = Math.round(Math.sin(angle) * 11);
        block('#bae6fd', shardX, shardY, 3, 2);
        block('#e0f2fe', shardX, shardY, 2, 1);
        block('#38bdf8', shardX + 1, shardY + 2, 1, 1);
      }

      // Translucent cyan-white crystalline diamond torso.
      block('#0e7490', -1, -13, 4, 3);
      block('#22d3ee', -2, -11, 6, 2);
      block('#67e8f9', -4, -9, 10, 3);
      block('#a5f3fc', -6, -6, 14, 6);
      block('#cffafe', -5, 0, 12, 4);
      block('#67e8f9', -4, 4, 10, 3);
      block('#22d3ee', -3, 7, 8, 3);
      block('#0891b2', -1, 10, 4, 2);
      block('#f0fdff', -4, -7, 3, 3);
      block('#ffffff', -3, -6, 1, 2);
      block('#e0f2fe', 2, -1, 3, 2);
      block('#7dd3fc', -7, -4, 1, 4);
      block('#7dd3fc', 7, -4, 1, 4);

      // Glowing frost eyes and a faint rune core.
      block('#0e7490', -4, -4, 3, 2);
      block('#0e7490', 2, -4, 3, 2);
      block('#e0f2fe', -4, -4, 2, 1);
      block('#e0f2fe', 2, -4, 2, 1);
      if (flicker > 0.4) {
        block('#ffffff', -4, -4, 1, 1);
        block('#ffffff', 2, -4, 1, 1);
      }
      block('#7dd3fc', -1, 2, 3, 2);
      block('#e0f2fe', 0, 2, 1, 1);

      ctx.restore();
      return true;
    }

    case 'jungle_bat': {
      const bob = Math.round(Math.sin(nowMs * 0.008 + enemy.id * 0.9) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const flap = Math.sin(nowMs * 0.03 + enemy.id * 1.6);
      const lift = Math.round(flap * 3);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing, 1);

      // Deep olive wings with emerald membranes.
      block('#052e16', -11, -1 + lift, 5, 2);
      block('#14532d', -10, -3 + lift, 5, 3);
      block('#166534', -8, -2 + lift, 5, 3);
      block('#22c55e', -7, -1 + lift, 4, 2);
      block('#86efac', -9, -3 + lift, 2, 1);
      block('#052e16', 6, -1 + lift, 5, 2);
      block('#14532d', 5, -3 + lift, 5, 3);
      block('#166534', 3, -2 + lift, 5, 3);
      block('#22c55e', 3, -1 + lift, 4, 2);
      block('#86efac', 7, -3 + lift, 2, 1);
      block('#052e16', -6, 1 + lift, 2, 1);
      block('#052e16', 4, 1 + lift, 2, 1);

      // Compact olive-emerald furry body.
      block('#052e16', -3, -2, 6, 6);
      block('#166534', -2, -2, 4, 5);
      block('#15803d', -2, -1, 2, 2);
      block('#4ade80', -1, 0, 1, 1);
      block('#052e16', 2, 2, 1, 2);

      // Pointed ears.
      block('#14532d', -2, -6, 1, 3);
      block('#22c55e', -2, -5, 1, 2);
      block('#14532d', 1, -6, 1, 3);
      block('#22c55e', 1, -5, 1, 2);

      // Head with bright amber eyes.
      block('#14532d', -3, -4, 6, 3);
      block('#fbbf24', -2, -3, 1, 2);
      block('#fbbf24', 1, -3, 1, 2);
      block('#fde047', -2, -3, 1, 1);
      block('#fde047', 1, -3, 1, 1);
      block('#86efac', -1, 4, 2, 1);

      ctx.restore();
      return true;
    }

    case 'spiked_jungle_slime': {
      const bounce = Math.abs(Math.sin(nowMs * 0.007 + enemy.id * 1.3));
      const lift = Math.round(bounce * 8);
      const squish = Math.round((1 - bounce) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 20, height / 18))),
      );
      const bodyW = 20 + squish * 2;
      const bodyH = 13 - squish;
      const bodyTop = -bodyH;

      shadow(10);

      ctx.save();
      ctx.translate(cx, footY - lift);
      ctx.scale(facing * scale, scale);

      // Vibrant emerald dome with a darker rim.
      block('#14532d', -10 - squish, bodyTop, bodyW, bodyH);
      block('#15803d', -9 - squish, bodyTop + 1, bodyW - 2, bodyH - 2);
      block('#22c55e', -8 - squish, bodyTop + 2, bodyW - 4, bodyH - 3);
      block('#4ade80', -6 - squish, bodyTop + 2, 5, 2);
      block('#86efac', -4 - squish, bodyTop + 1, 3, 1);
      block('#166534', -9 - squish, bodyTop + bodyH - 3, bodyW - 2, 2);

      // Bristling dark-green pixel thorns around the dome.
      block('#052e16', -9 - squish, bodyTop - 3, 2, 3);
      block('#14532d', -9 - squish, bodyTop - 2, 1, 2);
      block('#052e16', -4 - squish, bodyTop - 5, 2, 5);
      block('#14532d', -4 - squish, bodyTop - 4, 1, 3);
      block('#052e16', 2 - squish, bodyTop - 4, 2, 4);
      block('#15803d', 2 - squish, bodyTop - 3, 1, 2);
      block('#052e16', 7 - squish, bodyTop - 2, 2, 2);
      block('#14532d', 7 - squish, bodyTop - 1, 1, 1);
      block('#052e16', -11 - squish, bodyTop + 3, 2, 2);
      block('#052e16', 10 - squish, bodyTop + 4, 2, 2);
      block('#052e16', -6 - squish, bodyTop + bodyH - 1, 2, 2);
      block('#052e16', 4 - squish, bodyTop + bodyH - 1, 2, 2);

      // Dark core, angry glowing eyes and a jagged grin.
      block('#052e16', -3, bodyTop + 5, 5, 4);
      block('#14532d', -2, bodyTop + 5, 3, 3);
      block('#052e16', -5, bodyTop + 4, 2, 2);
      block('#052e16', 2, bodyTop + 4, 2, 2);
      block('#fde047', -4, bodyTop + 5, 1, 1);
      block('#fde047', 3, bodyTop + 5, 1, 1);
      block('#052e16', -3, bodyTop + 8, 5, 1);
      block('#052e16', -2, bodyTop + 9, 1, 1);
      block('#052e16', 0, bodyTop + 8, 1, 2);
      block('#052e16', 2, bodyTop + 9, 1, 1);

      ctx.restore();
      return true;
    }

    case 'corruptor': {
      const bob = Math.round(Math.sin(nowMs * 0.007 + enemy.id * 1.1) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const phase = nowMs * 0.006 + enemy.id;
      const wing = Math.round(Math.sin(phase * 2) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 24, height / 22))),
      );
      const flare = 0.5 + 0.5 * Math.sin(nowMs * 0.02 + enemy.id * 2.4);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Trailing indigo tentacles.
      for (let i = 0; i < 4; i += 1) {
        const wave = Math.round(Math.sin(phase * 2.2 + i * 1.3) * 3);
        const tx = -6 + i * 4;
        block('#1e1b4b', tx, 6 + wave, 2, 4);
        block('#4c1d95', tx, 7 + wave, 2, 3);
        block('#7c3aed', tx + 1, 9 + wave, 1, 1);
      }

      // Spreading corruption wings with violet membranes.
      block('#1e1b4b', -13, -4 + wing, 7, 4);
      block('#312e81', -12, -3 + wing, 6, 3);
      block('#6d28d9', -10, -2 + wing, 4, 2);
      block('#1e1b4b', 7, -4 - wing, 7, 4);
      block('#312e81', 7, -3 - wing, 6, 3);
      block('#6d28d9', 7, -2 - wing, 4, 2);

      // Floating violet-indigo beast body.
      block('#1e1b4b', -7, -9, 14, 15);
      block('#312e81', -6, -8, 12, 13);
      block('#4c1d95', -5, -6, 10, 9);
      block('#6d28d9', -3, -5, 6, 5);
      block('#8b5cf6', -2, -4, 3, 2);
      block('#1e1b4b', -7, 3, 14, 2);

      // Horned head and glowing chartreuse cursed-flame eyes.
      block('#1e1b4b', -5, -13, 10, 6);
      block('#312e81', -4, -12, 8, 4);
      block('#1e1b4b', -6, -15, 2, 3);
      block('#1e1b4b', 4, -15, 2, 3);
      block('#84cc16', -3, -11, 2, 2);
      block('#84cc16', 1, -11, 2, 2);
      block('#bef264', -3, -11, 1, 1);
      block('#bef264', 1, -11, 1, 1);
      if (flare > 0.45) {
        block('#bef264', -4, -12, 1, 1);
        block('#bef264', 3, -12, 1, 1);
      }
      block('#84cc16', -2, -7, 4, 1);

      ctx.restore();
      return true;
    }

    case 'clinger': {
      const phase = nowMs * 0.007 + enemy.id;
      const bob = Math.round(Math.sin(phase * 1.4) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 22))),
      );
      const snap = Math.sin(nowMs * 0.016 + enemy.id);
      const jaw = Math.round((snap * 0.5 + 0.5) * 4);
      const flare = 0.5 + 0.5 * Math.sin(nowMs * 0.024 + enemy.id * 2.7);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Gnarled purple-green vine tendrils.
      for (let i = 0; i < 5; i += 1) {
        const wave = Math.round(Math.sin(phase * 2 + i * 0.9) * 3);
        const tx = -10 + i * 5;
        block('#3f6212', tx, 7 + wave, 2, 5);
        block('#4d7c0f', tx, 8 + wave, 2, 4);
        block('#65a30d', tx + 1, 10 + wave, 1, 2);
        block('#6d28d9', tx, 5 + wave, 2, 2);
        block('#7c3aed', tx + 1, 5 + wave, 1, 1);
      }

      // Coiled purple vine body around the maw.
      block('#1e1b4b', -8, -10, 16, 18);
      block('#3b0764', -7, -9, 14, 16);
      block('#4c1d95', -6, -8, 12, 13);
      block('#6d28d9', -4, -6, 8, 8);
      block('#3f6212', -9, -2, 2, 9);
      block('#4d7c0f', 7, -1, 2, 8);

      // Gnarled upper and lower jaws with bone-white fangs.
      block('#1e1b4b', -8, -12 - jaw, 16, 4);
      block('#4c1d95', -7, -11 - jaw, 14, 2);
      block('#7c3aed', -6, -12 - jaw, 9, 1);
      block('#1e1b4b', -8, 4 + jaw, 16, 4);
      block('#4c1d95', -7, 5 + jaw, 14, 2);
      block('#4d7c0f', -5, 6 + jaw, 8, 1);

      // Flickering neon-green cursed flame core inside the maw.
      const core = flare > 0.5 ? 5 : 4;
      block('#365314', -3, -3, 6, 7);
      block('#65a30d', -2, -3, 4, 6);
      block('#84cc16', -2, -2, 4, core);
      block('#bef264', -1, -1, 2, Math.max(2, core - 1));
      if (flare > 0.55) {
        block('#f7fee7', 0, 0, 1, 1);
      }

      // Glowing eyes above the maw.
      block('#84cc16', -5, -7, 2, 2);
      block('#84cc16', 3, -7, 2, 2);
      block('#bef264', -5, -7, 1, 1);
      block('#bef264', 3, -7, 1, 1);

      // Jagged fangs around the opening.
      for (let f = 0; f < 4; f += 1) {
        block('#f8fafc', -6 + f * 3, -8 - jaw + 1, 1, 2);
        block('#e2e8f0', -5 + f * 3, 4 + jaw - 1, 1, 2);
      }

      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
