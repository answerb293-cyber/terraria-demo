import type { EnemyEntity } from '../types';

/**
 * Crisp pixel-art renderer for the v1.9.0/v2.9.0/v2.10.0/v2.12.0/v2.16.0
 * biome-native mobs, including the four Hallow creatures.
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

    case 'antlion_swarmer': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 20, height / 14))),
      );
      const bob = Math.round(Math.sin(nowMs * 0.012 + enemy.id * 1.1));
      const flap = Math.sin(nowMs * 0.03 + enemy.id * 1.7);
      const wingLift = Math.round(flap * 3);
      const jaw = Math.round(
        (Math.sin(nowMs * 0.04 + enemy.id * 1.3) * 0.5 + 0.5) * 2,
      );

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY - 2 - bob);
      ctx.scale(facing * scale, scale);

      // Two pairs of translucent pale wings beating at blur speed.
      block('rgba(254, 249, 195, 0.45)', -10, -11 + wingLift, 8, 3);
      block('rgba(253, 230, 138, 0.7)', -8, -10 + wingLift, 6, 2);
      block('rgba(254, 249, 195, 0.35)', -8, -8 + wingLift, 5, 2);
      block('rgba(254, 249, 195, 0.45)', 2, -11 - wingLift, 8, 3);
      block('rgba(253, 230, 138, 0.7)', 2, -10 - wingLift, 6, 2);
      block('rgba(254, 249, 195, 0.35)', 3, -8 - wingLift, 5, 2);

      // Golden-amber abdomen banded with dark chitin stripes.
      block('#451a03', -8, -8, 12, 8);
      block('#b45309', -7, -7, 10, 6);
      block('#d97706', -6, -7, 7, 4);
      block('#f59e0b', -5, -6, 4, 2);
      block('#78350f', -6, -5, 2, 4);
      block('#78350f', -2, -5, 2, 4);
      block('#78350f', 2, -4, 2, 3);
      block('#451a03', -7, 0, 11, 2);

      // Six scuttling chitin legs.
      block('#451a03', -8, 1, 3, 2);
      block('#78350f', -7, 1, 2, 1);
      block('#451a03', -5, 2, 3, 2);
      block('#451a03', -1, 2, 3, 2);
      block('#78350f', 0, 2, 2, 1);
      block('#451a03', 4, 1, 3, 2);

      // Head with dark snapping mandibles.
      block('#451a03', 4, -10, 7, 8);
      block('#b45309', 5, -9, 6, 6);
      block('#d97706', 6, -9, 4, 3);
      block('#1c1917', 7, -7, 2, 2);
      block('#fde047', 7, -7, 1, 1);
      block('#451a03', 9, -6, 2, 3);
      block('#292524', 9, -2 - jaw, 6, 2);
      block('#1c1917', 13, -2 - jaw, 2, 1);
      block('#292524', 9, 1 + jaw, 6, 2);
      block('#1c1917', 13, 1 + jaw, 2, 1);

      // Twitching antennae.
      block('#451a03', 6, -13, 1, 3);
      block('#fbbf24', 6, -13, 1, 1);
      block('#451a03', 9, -13, 1, 3);
      block('#fbbf24', 9, -13, 1, 1);

      ctx.restore();
      return true;
    }

    case 'tomb_crawler': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 28, height / 16))),
      );
      const phase = nowMs * 0.009 + enemy.id;
      const cy = Math.round(enemy.y + height / 2);
      const jaw = Math.round(
        (Math.sin(nowMs * 0.022 + enemy.id * 1.4) * 0.5 + 0.5) * 2,
      );

      shadow(10);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Sandy-gold armored segments, tail first so the head overlaps.
      for (let i = 4; i >= 0; i -= 1) {
        const sx = 8 - i * 6;
        const sy = Math.round(Math.sin(phase - i * 0.8) * 2);
        const r = i === 0 ? 5 : i === 1 ? 4 : i >= 3 ? 2 : 3;
        block('#78350f', sx - r - 1, sy - r - 1, r * 2 + 2, r * 2 + 2);
        block('#b45309', sx - r, sy - r, r * 2, r * 2);
        block('#d97706', sx - r + 1, sy - r + 1, r * 2 - 2, r * 2 - 2);
        block('#f59e0b', sx - 1, sy - r + 1, 2, 1);
        block('#fbbf24', sx - Math.floor(r / 2), sy - r + 1, 1, 1);
        // Dorsal armor ridge.
        block('#78350f', sx, sy - r - 2, 1, 2);
        block('#d97706', sx, sy - r - 2, 1, 1);
      }

      // Broad plated head with dark front pincers.
      const hy = Math.round(Math.sin(phase) * 2);
      block('#78350f', 5, hy - 6, 9, 12);
      block('#b45309', 6, hy - 5, 7, 10);
      block('#d97706', 7, hy - 4, 5, 7);
      block('#f59e0b', 8, hy - 4, 3, 2);
      block('#fde047', 9, hy - 2, 2, 2);
      block('#fde047', 9, hy + 2, 2, 2);
      block('#fbbf24', 9, hy - 2, 1, 1);
      block('#fbbf24', 9, hy + 2, 1, 1);
      block('#292524', 13, hy - 5 - jaw, 5, 2);
      block('#451a03', 17, hy - 5 - jaw, 2, 1);
      block('#292524', 13, hy + 3 + jaw, 5, 2);
      block('#451a03', 17, hy + 3 + jaw, 2, 1);

      ctx.restore();
      return true;
    }

    case 'desert_spirit': {
      const bob = Math.round(Math.sin(nowMs * 0.005 + enemy.id * 1.2) * 3);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 26))),
      );

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Orbiting purple flame motes.
      for (let i = 0; i < 4; i += 1) {
        const angle = nowMs * 0.004 + enemy.id + (i * Math.PI) / 2;
        const mx = Math.round(Math.cos(angle) * 15);
        const my = Math.round(Math.sin(angle) * 12 - 4);
        block('#7c3aed', mx, my, 2, 3);
        block('#a855f7', mx, my, 1, 2);
        block('#f0abfc', mx, my, 1, 1);
      }

      // Ragged dark-violet cloak and hood.
      block('#3b0764', -7, -16, 14, 8);
      block('#581c87', -6, -15, 12, 6);
      block('#6b21a8', -5, -14, 10, 3);
      block('#2e1065', -5, -11, 10, 4);
      block('#3b0764', -9, -9, 18, 13);
      block('#581c87', -8, -8, 16, 11);
      block('#6b21a8', -6, -6, 12, 7);
      block('#7c3aed', -4, -5, 7, 3);
      block('#3b0764', -12, -7, 4, 4);
      block('#581c87', -11, -7, 3, 3);
      block('#3b0764', 8, -7, 4, 4);
      block('#581c87', 8, -7, 3, 3);

      // Glowing magenta eyes inside the hood's void.
      block('#f0abfc', -3, -10, 2, 2);
      block('#f0abfc', 1, -10, 2, 2);
      block('#fae8ff', -3, -10, 1, 1);
      block('#fae8ff', 1, -10, 1, 1);
      block('#c084fc', -1, -7, 2, 1);

      // Tapering wispy phantom tail.
      for (let i = 0; i < 4; i += 1) {
        const wave = Math.round(
          Math.sin(nowMs * 0.007 + enemy.id + i * 0.9) * 2,
        );
        const tw = 8 - i * 2;
        block('#3b0764', -tw / 2 + wave, 3 + i * 3, tw, 3);
        block('#581c87', -tw / 2 + 1 + wave, 3 + i * 3, tw - 2, 2);
        block('#a855f7', wave, 3 + i * 3 + 1, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'spiked_ice_slime': {
      const bounce = Math.abs(Math.sin(nowMs * 0.006 + enemy.id * 1.3));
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

      // Sharp white-cyan crystal spikes bristling out of the dome.
      block('#e0f2fe', -1, bodyTop - 7, 2, 7);
      block('#f8fafc', -1, bodyTop - 7, 1, 2);
      block('#bae6fd', 1, bodyTop - 5, 1, 5);
      block('#e0f2fe', -8 - squish, bodyTop - 4, 2, 5);
      block('#f8fafc', -8 - squish, bodyTop - 4, 1, 1);
      block('#e0f2fe', 7 - squish, bodyTop - 4, 2, 5);
      block('#f8fafc', 7 - squish, bodyTop - 4, 1, 1);
      block('#e0f2fe', -12 - squish, bodyTop + 2, 4, 2);
      block('#f8fafc', -12 - squish, bodyTop + 2, 2, 1);
      block('#e0f2fe', 9 - squish, bodyTop + 2, 4, 2);
      block('#f8fafc', 11 - squish, bodyTop + 2, 2, 1);
      block('#e0f2fe', -10 - squish, bodyTop + 7, 3, 2);
      block('#e0f2fe', 8 - squish, bodyTop + 8, 3, 2);

      // Translucent cyan-blue dome with a frosted rim.
      block('#075985', -10 - squish, bodyTop, bodyW, bodyH);
      block('#0284c7', -9 - squish, bodyTop + 1, bodyW - 2, bodyH - 2);
      block('#38bdf8', -8 - squish, bodyTop + 2, bodyW - 4, bodyH - 3);
      block('#7dd3fc', -6 - squish, bodyTop + 2, 5, 2);
      block('#bae6fd', -4 - squish, bodyTop + 1, 3, 1);
      block('#e0f2fe', -3 - squish, bodyTop + 2, 2, 1);
      block('#0369a1', -9 - squish, bodyTop + bodyH - 3, bodyW - 2, 2);
      block('#075985', -8 - squish, bodyTop + bodyH - 1, bodyW - 4, 1);

      // Frozen core and icy dark eyes.
      block('#075985', -3, bodyTop + 5, 5, 4);
      block('#0284c7', -2, bodyTop + 5, 3, 3);
      block('#0c4a6e', -5, bodyTop + 4, 2, 2);
      block('#0c4a6e', 2, bodyTop + 4, 2, 2);
      block('#e0f2fe', -4, bodyTop + 5, 1, 1);
      block('#e0f2fe', 3, bodyTop + 5, 1, 1);
      block('#0c4a6e', -2, bodyTop + 8, 4, 1);

      ctx.restore();
      return true;
    }

    case 'undead_viking': {
      const walk = Math.sin(nowMs * 0.01 + enemy.id * 1.6);
      const stride = Math.round(walk * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 32))),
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

      // Bone pelvis and ragged frost-blue tunic.
      block('#e2e8f0', -3, -11, 6, 2);
      block('#0c4a6e', -5, -21, 10, 11);
      block('#1e40af', -4, -20, 8, 9);
      block('#3b82f6', -3, -19, 5, 2);
      block('#60a5fa', -2, -19, 3, 1);
      block('#172554', -4, -13, 8, 1);
      block('#0c4a6e', -5, -12, 2, 3);
      block('#0c4a6e', 3, -13, 2, 2);

      // Bone arms; the forward hand hoists the battle axe.
      block('#94a3b8', -7, -19, 2, 8);
      block('#e2e8f0', -7, -15, 2, 4);
      block('#cbd5e1', -7, -11, 2, 2);
      block('#94a3b8', 5, -21, 2, 5);
      block('#e2e8f0', 6, -27, 2, 7);
      block('#cbd5e1', 6, -28, 2, 2);

      // Iron battle axe with a wrapped haft.
      block('#78350f', 9, -33, 1, 17);
      block('#a16207', 9, -29, 1, 4);
      block('#334155', 6, -34, 7, 4);
      block('#64748b', 6, -34, 5, 2);
      block('#94a3b8', 10, -35, 5, 5);
      block('#cbd5e1', 12, -35, 3, 2);
      block('#e2e8f0', 14, -34, 2, 3);
      block('#475569', 6, -31, 9, 1);

      // Skull with hollow sockets and a faint cyan glow.
      block('#e2e8f0', -4, -29, 8, 7);
      block('#f8fafc', -4, -29, 8, 2);
      block('#cbd5e1', -3, -23, 6, 2);
      block('#0f172a', -3, -27, 2, 2);
      block('#0f172a', 1, -27, 2, 2);
      block('#38bdf8', -3, -26, 1, 1);
      block('#38bdf8', 2, -26, 1, 1);
      block('#111827', -1, -25, 1, 1);
      block('#94a3b8', -2, -22, 1, 1);
      block('#94a3b8', 0, -22, 1, 1);
      block('#94a3b8', 2, -22, 1, 1);

      // Dark iron horned Viking helmet.
      block('#f8fafc', -9, -35, 3, 2);
      block('#f8fafc', -11, -38, 3, 3);
      block('#f8fafc', -11, -41, 2, 3);
      block('#e2e8f0', -10, -40, 1, 2);
      block('#f8fafc', 7, -35, 3, 2);
      block('#f8fafc', 9, -38, 3, 3);
      block('#f8fafc', 10, -41, 2, 3);
      block('#e2e8f0', 10, -40, 1, 2);
      block('#334155', -5, -35, 10, 7);
      block('#475569', -4, -34, 8, 5);
      block('#94a3b8', -4, -34, 8, 2);
      block('#cbd5e1', -3, -35, 4, 1);
      block('#64748b', 0, -32, 1, 5);
      block('#1e293b', -5, -30, 10, 1);

      ctx.restore();
      return true;
    }

    case 'ice_tortoise': {
      const airborne = Math.abs(enemy.vy) > 40;
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 26, height / 22))),
      );
      const spin = nowMs * 0.02 * facing;

      ctx.save();
      if (airborne) {
        // Frozen shell tumble: rotate the entire body around its center.
        ctx.translate(cx, Math.round(enemy.y + height / 2));
        ctx.rotate(spin);
      } else {
        shadow(11);
        ctx.translate(cx, footY - 9);
      }
      ctx.scale(facing * scale, scale);

      // Stout glacial-blue legs with frost claws.
      block('#082f49', -10, 4, 5, 6);
      block('#0369a1', -9, 4, 3, 5);
      block('#e0f2fe', -10, 9, 2, 1);
      block('#e0f2fe', -7, 9, 2, 1);
      block('#082f49', 4, 4, 5, 6);
      block('#0369a1', 5, 4, 3, 5);
      block('#e0f2fe', 5, 9, 2, 1);
      block('#e0f2fe', 8, 9, 2, 1);

      // Bulky glacial-blue armored shell.
      block('#082f49', -12, -7, 21, 13);
      block('#0369a1', -11, -6, 19, 11);
      block('#0ea5e9', -10, -5, 17, 8);
      block('#38bdf8', -8, -4, 12, 4);
      block('#7dd3fc', -6, -4, 6, 2);
      block('#082f49', -4, -5, 1, 8);
      block('#082f49', 2, -5, 1, 7);
      block('#0369a1', -10, 1, 17, 1);

      // Crystalline faceted shell ridges.
      block('#e0f2fe', -9, -10, 3, 4);
      block('#f8fafc', -9, -10, 2, 2);
      block('#bae6fd', -7, -8, 1, 2);
      block('#e0f2fe', -3, -12, 3, 6);
      block('#f8fafc', -3, -12, 2, 2);
      block('#bae6fd', -1, -9, 1, 3);
      block('#e0f2fe', 3, -10, 3, 4);
      block('#f8fafc', 3, -10, 2, 2);

      // Beaked head with a frosty eye.
      block('#082f49', 8, -3, 7, 7);
      block('#0369a1', 9, -2, 5, 5);
      block('#0ea5e9', 10, -3, 4, 3);
      block('#bae6fd', 11, -3, 2, 1);
      block('#082f49', 12, -1, 2, 1);
      block('#e0f2fe', 14, 0, 1, 1);
      block('#e0f2fe', 10, 3, 3, 1);

      // Tail stub.
      block('#082f49', -15, -2, 4, 4);
      block('#0369a1', -14, -1, 2, 2);

      ctx.restore();
      return true;
    }

    case 'snatcher': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 28))),
      );
      const snap = Math.sin(nowMs * 0.016 + enemy.id);
      const jaw = Math.round((snap * 0.5 + 0.5) * 5);
      const sway = Math.round(Math.sin(nowMs * 0.004 + enemy.id) * 2);
      const upperBottom = -28 - jaw;
      const lowerTop = -23 + jaw;

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Sinuous dark-green vine stalk.
      for (let i = 0; i < 5; i += 1) {
        const vx =
          Math.round(Math.sin(nowMs * 0.004 + enemy.id + i * 0.7) * 2) + sway;
        const vy = -4 - i * 4;
        block('#14532d', vx - 2, vy, 4, 5);
        block('#15803d', vx - 1, vy, 2, 4);
        block('#22c55e', vx, vy + 1, 1, 2);
        block('#14532d', vx - 3, vy + 1, 1, 2);
      }

      // Thorny leaves flanking the stalk.
      block('#15803d', -9, -9, 5, 3);
      block('#22c55e', -8, -9, 3, 1);
      block('#15803d', 4, -14, 5, 3);
      block('#22c55e', 6, -14, 3, 1);
      block('#14532d', -7, -19, 4, 2);
      block('#22c55e', -6, -19, 2, 1);

      // Head calyx beneath the jaws.
      block('#14532d', -7, lowerTop + 5, 14, 5);
      block('#15803d', -6, lowerTop + 5, 12, 4);
      block('#22c55e', -4, lowerTop + 5, 7, 1);

      // Crimson-lined dark emerald flytrap lobes.
      block('#14532d', -10, upperBottom - 4, 20, 5);
      block('#15803d', -9, upperBottom - 3, 18, 3);
      block('#22c55e', -7, upperBottom - 4, 9, 1);
      block('#dc2626', -8, upperBottom - 1, 16, 1);
      block('#b91c1c', -7, upperBottom, 12, 1);
      block('#14532d', -10, lowerTop, 20, 5);
      block('#15803d', -9, lowerTop + 1, 18, 3);
      block('#22c55e', -5, lowerTop + 3, 8, 1);
      block('#dc2626', -8, lowerTop + 1, 16, 1);
      block('#b91c1c', -7, lowerTop, 12, 1);

      // Wet crimson maw with bone-white fangs when the jaws part.
      if (lowerTop > upperBottom) {
        block('#7f1d1d', -8, upperBottom, 16, lowerTop - upperBottom);
        block('#991b1b', -7, upperBottom, 14, lowerTop - upperBottom);
        for (let f = 0; f < 5; f += 1) {
          block('#f8fafc', -7 + f * 3, upperBottom, 1, 2);
          block('#e2e8f0', -6 + f * 3, lowerTop - 2, 1, 2);
        }
      }

      ctx.restore();
      return true;
    }

    case 'moss_hornet': {
      const bob = Math.round(Math.sin(nowMs * 0.011 + enemy.id * 1.3) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 20, height / 18))),
      );
      const flap = Math.sin(nowMs * 0.045 + enemy.id * 2.1);
      const lift = Math.round(flap * 4);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Fast vibrating translucent mossy wings.
      block('rgba(240, 253, 244, 0.5)', -8, -12 + lift, 9, 5);
      block('rgba(220, 252, 231, 0.7)', -6, -11 + lift, 7, 3);
      block('rgba(240, 253, 244, 0.35)', -5, -8 + lift, 5, 2);
      block('rgba(240, 253, 244, 0.5)', 1, -12 - lift, 9, 5);
      block('rgba(220, 252, 231, 0.7)', 1, -11 - lift, 7, 3);
      block('rgba(240, 253, 244, 0.35)', 2, -8 - lift, 5, 2);

      // Gleaming gold tail stinger.
      block('#a16207', -15, -1, 3, 3);
      block('#eab308', -14, -1, 3, 2);
      block('#fde047', -17, 0, 3, 2);
      block('#fef9c3', -19, 0, 2, 1);

      // Mossy dark-emerald abdomen with gold warning stripes.
      block('#052e16', -12, -5, 13, 10);
      block('#166534', -11, -4, 11, 8);
      block('#15803d', -10, -3, 8, 5);
      block('#eab308', -9, -4, 2, 8);
      block('#eab308', -4, -4, 2, 8);
      block('#eab308', 1, -3, 2, 6);
      block('#a16207', -9, 2, 2, 2);
      block('#a16207', -4, 2, 2, 2);
      block('#052e16', -7, -4, 1, 8);
      block('#052e16', -2, -4, 1, 8);

      // Fuzzy thorax and head.
      block('#14532d', 0, -4, 6, 7);
      block('#22c55e', 1, -3, 4, 3);
      block('#052e16', 5, -5, 6, 7);
      block('#166534', 6, -4, 4, 5);
      block('#fde047', 8, -3, 2, 3);
      block('#fef9c3', 8, -3, 1, 1);
      block('#052e16', 9, -8, 1, 3);
      block('#052e16', 11, -7, 1, 2);
      block('#a16207', 10, 2, 1, 2);

      // Barbed legs tucked under the body.
      block('#052e16', -8, 3, 3, 2);
      block('#052e16', -3, 4, 3, 2);
      block('#052e16', 3, 3, 3, 2);

      ctx.restore();
      return true;
    }

    case 'giant_tortoise': {
      const airborne = Math.abs(enemy.vy) > 40;
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 28, height / 24))),
      );
      const spin = nowMs * 0.045 * facing;

      ctx.save();
      if (airborne) {
        // Rolling shell attack: aggressive fast tumble around the body center.
        ctx.translate(cx, Math.round(enemy.y + height / 2));
        ctx.rotate(spin);
      } else {
        shadow(12);
        ctx.translate(cx, footY - 11);
      }
      ctx.scale(facing * scale, scale);

      // Massive mossy brown legs.
      block('#451a03', -12, 4, 6, 7);
      block('#78350f', -11, 4, 4, 6);
      block('#15803d', -11, 4, 3, 2);
      block('#a16207', -12, 10, 2, 1);
      block('#a16207', -9, 10, 2, 1);
      block('#451a03', 4, 4, 6, 7);
      block('#78350f', 5, 4, 4, 6);
      block('#15803d', 6, 4, 3, 2);
      block('#a16207', 5, 10, 2, 1);
      block('#a16207', 8, 10, 2, 1);

      // Towering moss-and-brown armored shell.
      block('#451a03', -13, -8, 23, 15);
      block('#78350f', -12, -7, 21, 13);
      block('#a16207', -11, -6, 19, 10);
      block('#15803d', -9, -7, 15, 6);
      block('#166534', -6, -8, 10, 4);
      block('#22c55e', -5, -7, 6, 2);
      block('#451a03', -4, -6, 1, 10);
      block('#451a03', 3, -6, 1, 9);
      block('#78350f', -11, 1, 19, 1);

      // Spiky ridge plates.
      block('#451a03', -12, -12, 3, 5);
      block('#a16207', -12, -12, 2, 3);
      block('#d97706', -12, -12, 1, 1);
      block('#451a03', -7, -15, 3, 7);
      block('#a16207', -7, -15, 2, 4);
      block('#d97706', -7, -15, 1, 1);
      block('#451a03', -1, -17, 3, 9);
      block('#a16207', -1, -17, 2, 5);
      block('#d97706', -1, -17, 1, 1);
      block('#451a03', 5, -14, 3, 6);
      block('#a16207', 5, -14, 2, 4);
      block('#d97706', 5, -14, 1, 1);

      // Mossy beaked head.
      block('#451a03', 8, -3, 9, 8);
      block('#78350f', 9, -2, 7, 7);
      block('#15803d', 10, -3, 5, 3);
      block('#166534', 10, -3, 3, 2);
      block('#fbbf24', 13, -1, 2, 2);
      block('#1c1917', 15, 0, 2, 1);
      block('#a16207', 14, 3, 3, 1);

      // Heavy spiked tail.
      block('#451a03', -17, -1, 5, 5);
      block('#78350f', -16, 0, 3, 3);
      block('#a16207', -19, 0, 2, 2);

      ctx.restore();
      return true;
    }

    case 'world_feeder': {
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 30, height / 18))),
      );
      const phase = nowMs * 0.008 + enemy.id;
      const cy = Math.round(enemy.y + height / 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Long undulating corruption segments, tail first.
      for (let i = 5; i >= 0; i -= 1) {
        const sx = 12 - i * 7;
        const sy = Math.round(Math.sin(phase - i * 0.7) * 2);
        const r = i === 0 ? 5 : i >= 4 ? 2 : 3;
        block('#2e1065', sx - r - 1, sy - r - 1, r * 2 + 2, r * 2 + 2);
        block('#3b0764', sx - r, sy - r, r * 2, r * 2);
        block('#581c87', sx - r + 1, sy - r + 1, r * 2 - 2, r * 2 - 2);
        block('#6b21a8', sx - 1, sy - r + 1, 2, 1);
        // Glowing chartreuse cursed-flame eye on every segment.
        block('#84cc16', sx - 1, sy, 2, 1);
        block('#bef264', sx, sy, 1, 1);
        block('#84cc16', sx, sy - r - 2, 1, 2);
      }

      // Mawed head with a burning eye pair.
      const hy = Math.round(Math.sin(phase) * 2);
      block('#2e1065', 9, hy - 6, 10, 12);
      block('#3b0764', 10, hy - 5, 8, 10);
      block('#581c87', 11, hy - 4, 6, 8);
      block('#6b21a8', 12, hy - 3, 4, 4);
      block('#84cc16', 13, hy - 3, 2, 2);
      block('#84cc16', 13, hy + 2, 2, 2);
      block('#bef264', 13, hy - 3, 1, 1);
      block('#bef264', 13, hy + 2, 1, 1);
      block('#2e1065', 18, hy - 3, 3, 2);
      block('#2e1065', 18, hy + 2, 3, 2);
      block('#84cc16', 20, hy - 3, 1, 1);
      block('#84cc16', 20, hy + 2, 1, 1);

      ctx.restore();
      return true;
    }

    case 'cursed_hammer': {
      const bob = Math.round(Math.sin(nowMs * 0.006 + enemy.id * 1.2) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 20, height / 24))),
      );

      ctx.save();
      ctx.translate(cx, cy);

      // Eerie purple-green cursed aura sparks orbiting the weapon.
      for (let i = 0; i < 6; i += 1) {
        const angle = nowMs * 0.005 + enemy.id + (i * Math.PI) / 3;
        const auraX = Math.round(Math.cos(angle) * 16);
        const auraY = Math.round(Math.sin(angle) * 14);
        if (i % 2 === 0) {
          block('#84cc16', auraX, auraY, 2, 2);
          block('#bef264', auraX, auraY, 1, 1);
        } else {
          block('#a855f7', auraX, auraY, 2, 2);
          block('#f0abfc', auraX, auraY, 1, 1);
        }
      }

      // Iconic slow enchanted spin.
      ctx.rotate(nowMs * 0.012 * facing);
      ctx.scale(scale, scale);

      // Gold-banded dark haft.
      block('#1c1917', -1, -13, 3, 26);
      block('#78350f', 0, -13, 1, 26);
      block('#a16207', 0, 1, 1, 4);
      block('#eab308', -1, 9, 3, 2);

      // Massive dark-violet warhammer head with radiant gold caps.
      block('#2e1065', -10, -17, 20, 8);
      block('#581c87', -9, -16, 18, 6);
      block('#6b21a8', -8, -16, 14, 4);
      block('#a855f7', -7, -16, 7, 1);
      block('#eab308', -10, -17, 2, 8);
      block('#eab308', 8, -17, 2, 8);
      block('#facc15', -10, -16, 1, 2);
      block('#facc15', 9, -16, 1, 2);
      block('#2e1065', -10, -9, 20, 1);
      block('#f0abfc', -1, -14, 2, 2);
      block('#fde047', 0, -14, 1, 1);

      ctx.restore();
      return true;
    }

    case 'dark_caster': {
      const lift = Math.round(Math.sin(nowMs * 0.005 + enemy.id * 1.3));
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 30))),
      );
      const glow = 0.5 + 0.5 * Math.sin(nowMs * 0.02 + enemy.id * 2.4);

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY - lift);
      ctx.scale(facing * scale, scale);

      // Flowing indigo dungeon robe with a ragged hem.
      block('#172554', -8, -23, 16, 21);
      block('#1e3a8a', -7, -22, 14, 19);
      block('#1e40af', -5, -20, 9, 8);
      block('#3b82f6', -4, -19, 4, 2);
      block('#172554', -8, -3, 4, 2);
      block('#172554', -1, -2, 3, 2);
      block('#172554', 4, -3, 4, 2);
      block('#172554', -7, -9, 14, 1);
      block('#0f172a', -3, -16, 6, 9);

      // Skeletal arms; the raised hand grips the staff.
      block('#1e3a8a', -9, -18, 2, 8);
      block('#cbd5e1', -9, -13, 2, 3);
      block('#e2e8f0', -9, -10, 2, 1);
      block('#1e3a8a', 7, -20, 2, 6);
      block('#cbd5e1', 8, -26, 2, 7);
      block('#e2e8f0', 8, -27, 2, 1);

      // Deep indigo hood.
      block('#172554', -7, -32, 14, 11);
      block('#1e3a8a', -6, -31, 12, 9);
      block('#3b82f6', -4, -31, 8, 2);
      block('#1e40af', -6, -29, 12, 1);
      block('#0f172a', -5, -28, 10, 7);

      // Skull face with glowing cyan eyes.
      block('#cbd5e1', -4, -27, 8, 5);
      block('#94a3b8', -3, -23, 6, 2);
      block('#38bdf8', -3, -25, 2, 2);
      block('#38bdf8', 1, -25, 2, 2);
      block('#bae6fd', -3, -25, 1, 1);
      block('#bae6fd', 1, -25, 1, 1);
      block('#172554', -1, -22, 2, 1);
      block('#1e3a8a', -6, -26, 1, 4);
      block('#1e3a8a', 5, -26, 1, 4);

      // Gnarled staff topped with a glowing blue water-bolt orb.
      block('#78350f', 10, -31, 2, 30);
      block('#a16207', 10, -28, 1, 24);
      block('#cbd5e1', 9, -28, 2, 1);
      block('#0ea5e9', 7, -37, 8, 7);
      block('#38bdf8', 8, -38, 6, 8);
      block('#7dd3fc', 9, -37, 4, 5);
      block('#bae6fd', 10, -36, 2, 3);
      block('#e0f2fe', 10, -36, 2, 2);
      if (glow > 0.4) {
        block('#e0f2fe', 8, -40, 2, 2);
        block('#38bdf8', 14, -35, 2, 1);
        block('#38bdf8', 6, -34, 1, 2);
      }

      ctx.restore();
      return true;
    }

    case 'crab': {
      const scuttle = Math.sin(nowMs * 0.021 + enemy.id * 1.7);
      const legLift = Math.round(scuttle * 2);
      const clawSnap = Math.round(
        Math.max(0, Math.sin(nowMs * 0.014 + enemy.id)) * 2,
      );
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 12))),
      );

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Six scuttling legs with dark chitin outlines.
      block('#450a0a', -8, -4 + legLift, 4, 2);
      block('#dc2626', -7, -4 + legLift, 3, 1);
      block('#450a0a', -5, -3 - legLift, 4, 2);
      block('#b91c1c', -4, -3 - legLift, 3, 1);
      block('#450a0a', 1, -4 + legLift, 4, 2);
      block('#dc2626', 2, -4 + legLift, 3, 1);
      block('#450a0a', 4, -3 - legLift, 4, 2);
      block('#b91c1c', 5, -3 - legLift, 3, 1);

      // Bright scarlet carapace with a crisp dark shell edge.
      block('#450a0a', -6, -11, 12, 9);
      block('#b91c1c', -5, -10, 10, 7);
      block('#dc2626', -4, -9, 8, 5);
      block('#f87171', -3, -9, 4, 2);
      block('#fca5a5', -2, -9, 2, 1);
      block('#7f1d1d', -5, -4, 10, 1);
      block('#450a0a', -4, -13, 2, 2);
      block('#f87171', -4, -13, 1, 1);
      block('#450a0a', 2, -13, 2, 2);
      block('#f87171', 2, -13, 1, 1);

      // Eye stalks poking above the shell.
      block('#450a0a', -4, -15, 2, 4);
      block('#fca5a5', -4, -14, 1, 2);
      block('#450a0a', 2, -15, 2, 4);
      block('#fca5a5', 3, -14, 1, 2);
      block('#111827', -4, -15, 1, 1);
      block('#111827', 2, -15, 1, 1);

      // Oversized bright-red pincers, snapping on a slow cycle.
      block('#450a0a', -13, -10 - clawSnap, 6, 5);
      block('#b91c1c', -12, -9 - clawSnap, 4, 3);
      block('#ef4444', -12, -9 - clawSnap, 3, 1);
      block('#450a0a', -15, -12 - clawSnap, 4, 2);
      block('#dc2626', -14, -12 - clawSnap, 3, 1);
      block('#450a0a', -13, -5 + clawSnap, 4, 2);
      block('#dc2626', -12, -5 + clawSnap, 3, 1);
      block('#f8fafc', -13, -9 - clawSnap, 1, 1);

      block('#450a0a', 7, -10 - clawSnap, 6, 5);
      block('#b91c1c', 8, -9 - clawSnap, 4, 3);
      block('#ef4444', 9, -9 - clawSnap, 3, 1);
      block('#450a0a', 11, -12 - clawSnap, 4, 2);
      block('#dc2626', 11, -12 - clawSnap, 3, 1);
      block('#450a0a', 9, -5 + clawSnap, 4, 2);
      block('#dc2626', 9, -5 + clawSnap, 3, 1);
      block('#f8fafc', 12, -9 - clawSnap, 1, 1);

      ctx.restore();
      return true;
    }

    case 'pink_jellyfish': {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006 + enemy.id * 1.4);
      const bob = Math.round(Math.sin(nowMs * 0.004 + enemy.id * 0.9) * 3);
      const bellW = 12 + Math.round(pulse * 4);
      const bellH = 10 - Math.round(pulse * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 14, height / 16))),
      );

      ctx.save();
      ctx.translate(cx, Math.round(enemy.y + height / 2) + bob);
      ctx.scale(facing * scale, scale);

      // Soft bioluminescent halo.
      block('rgba(244, 114, 182, 0.14)', -bellW / 2 - 3, -bellH - 4, bellW + 6, bellH + 8);
      block('rgba(249, 168, 212, 0.2)', -bellW / 2, -bellH - 1, bellW, bellH + 4);

      // Contracting pink bell with a translucent rim.
      block('#831843', -bellW / 2, -bellH, bellW, bellH + 3);
      block('#be185d', -bellW / 2 + 1, -bellH + 1, bellW - 2, bellH);
      block('#f472b6', -bellW / 2 + 2, -bellH + 1, bellW - 4, bellH - 2);
      block('#f9a8d4', -bellW / 2 + 3, -bellH + 1, 5, 2);
      block('#fbcfe8', -bellW / 2 + 4, -bellH + 1, 2, 1);
      block('#db2777', -bellW / 2 + 2, -1, bellW - 4, 1);

      // Scalloped bell hem.
      for (let i = 0; i < 4; i += 1) {
        const hx = -bellW / 2 + 1 + i * 4;
        block('#831843', hx, 2, 4, 2);
        block('#f472b6', hx + 1, 2, 2, 1);
      }

      // Glowing nerve core.
      block('#fbcfe8', -2, -6, 4, 3);
      block('#fdf2f8', -1, -6, 2, 1);
      block('#f472b6', -3, -3, 6, 2);

      // Five undulating tentacles.
      for (let i = 0; i < 5; i += 1) {
        const wave = Math.round(
          Math.sin(nowMs * 0.006 + enemy.id + i * 0.9) * 2,
        );
        const tx = -bellW / 2 + 1 + i * 3;
        block('#831843', tx, 4 + wave, 2, 7);
        block('#db2777', tx, 5 + wave, 2, 5);
        block('#f9a8d4', tx, 9 + wave, 1, 2);
        block('#fbcfe8', tx, 11 + wave, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'shark': {
      const wag = Math.round(Math.sin(nowMs * 0.005 + enemy.id * 1.3) * 3);
      const bite = Math.round(
        Math.max(0, Math.sin(nowMs * 0.008 + enemy.id)) * 2,
      );
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 32, height / 16))),
      );
      const cy = Math.round(enemy.y + height / 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Powerful crescent tail.
      block('#0f172a', -19, -2 + wag, 6, 5);
      block('#334155', -18, -1 + wag, 5, 3);
      block('#64748b', -17, -1 + wag, 3, 1);
      block('#0f172a', -21, -5 + wag, 4, 3);
      block('#0f172a', -21, 3 + wag, 4, 3);
      block('#475569', -20, -4 + wag, 2, 2);
      block('#475569', -20, 3 + wag, 2, 2);

      // Slate-blue torpedo body with a pale underbelly.
      block('#0f172a', -12, -6, 26, 12);
      block('#334155', -11, -5, 24, 10);
      block('#475569', -9, -4, 21, 6);
      block('#64748b', -7, -3, 17, 3);
      block('#94a3b8', -5, -3, 9, 2);
      block('#cbd5e1', -8, 2, 19, 3);
      block('#e2e8f0', -2, 3, 11, 1);
      block('#0f172a', 10, 2, 6, 2);
      block('#0f172a', 12, 0, 4, 2);

      // Tall dorsal fin and pectoral fins.
      block('#0f172a', -3, -12, 8, 6);
      block('#334155', -2, -11, 6, 5);
      block('#475569', -1, -10, 4, 3);
      block('#64748b', 0, -9, 2, 2);
      block('#0f172a', -2, 4, 8, 3);
      block('#334155', -1, 4, 6, 2);
      block('#475569', 2, 4, 3, 1);
      block('#0f172a', 0, 2, 5, 3);
      block('#334155', 1, 2, 4, 2);

      // Gills, cold eye and a mouth full of triangular teeth.
      block('#0f172a', 1, -3, 1, 5);
      block('#0f172a', 3, -3, 1, 5);
      block('#0f172a', 5, -2, 1, 4);
      block('#0f172a', 8, -4, 3, 2);
      block('#f8fafc', 9, -4, 2, 2);
      block('#111827', 10, -3, 1, 1);
      block('#0f172a', 9, 1, 8, 1 + bite);
      block('#f8fafc', 9, 1, 1, 2);
      block('#f8fafc', 11, 1, 1, 2);
      block('#f8fafc', 13, 1, 1, 2);
      block('#e2e8f0', 15, 1, 1, 1);

      ctx.restore();
      return true;
    }

    case 'sea_snail': {
      const crawl = Math.sin(nowMs * 0.009 + enemy.id * 1.5);
      const footWave = Math.round(crawl * 1.5);
      const stalkWave = Math.round(
        Math.sin(nowMs * 0.007 + enemy.id) * 1,
      );
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 12))),
      );

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Soft lavender foot with a rippling sole.
      block('#4c1d95', -9, -5, 18, 5);
      block('#a78bfa', -8, -4, 16, 3);
      block('#c4b5fd', -7, -4, 9, 2);
      block('#ddd6fe', -5, -4, 4, 1);
      block('#4c1d95', -8, -1 + footWave, 16, 1);
      block('#7c3aed', -6, 0, 4, 1);
      block('#7c3aed', 3, 0, 4, 1);

      // Eye stalks.
      block('#4c1d95', -3, -10 + stalkWave, 2, 5);
      block('#4c1d95', 2, -10 - stalkWave, 2, 5);
      block('#a78bfa', -3, -9 + stalkWave, 1, 3);
      block('#a78bfa', 2, -9 - stalkWave, 1, 3);
      block('#111827', -3, -11 + stalkWave, 2, 2);
      block('#111827', 2, -11 - stalkWave, 2, 2);
      block('#fdf2f8', -3, -11 + stalkWave, 1, 1);
      block('#fdf2f8', 2, -11 - stalkWave, 1, 1);

      // Great violet spiral shell banded with gold.
      block('#2e1065', -10, -15, 14, 12);
      block('#581c87', -9, -14, 12, 10);
      block('#7c3aed', -8, -13, 10, 8);
      block('#a855f7', -7, -12, 8, 6);
      block('#c084fc', -6, -11, 6, 4);
      block('#e9d5ff', -5, -11, 2, 2);

      // Golden spiral trim.
      block('#a16207', -9, -6, 12, 2);
      block('#facc15', -8, -6, 10, 1);
      block('#a16207', -10, -14, 2, 8);
      block('#facc15', -9, -13, 1, 7);
      block('#a16207', 2, -13, 2, 7);
      block('#facc15', 3, -12, 1, 5);
      block('#fde047', -7, -10, 2, 1);
      block('#fde047', -3, -8, 2, 1);

      // Dark spiral center with a bright pearl glint.
      block('#2e1065', -5, -10, 5, 4);
      block('#4c1d95', -4, -9, 3, 2);
      block('#facc15', -3, -9, 2, 1);
      block('#fde047', -3, -9, 1, 1);
      block('#f5d0fe', -6, -12, 1, 1);

      ctx.restore();
      return true;
    }

    case 'pixie': {
      const bob = Math.round(Math.sin(nowMs * 0.009 + enemy.id * 1.4) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const flicker = Math.sin(nowMs * 0.028 + enemy.id * 2.1);
      const wingLift = Math.round(flicker * 3);
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.018 + enemy.id * 1.7);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 16))),
      );

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Starlight trail streaming out behind the sprite.
      for (let i = 0; i < 4; i += 1) {
        const trailX = -7 - i * 4;
        const trailY = Math.round(
          Math.sin(nowMs * 0.011 + enemy.id + i * 0.9) * 2,
        ) + i;
        block('rgba(253, 224, 71, 0.34)', trailX, trailY, 3, 1);
        block('rgba(254, 249, 195, 0.6)', trailX + 1, trailY, 1, 1);
        if (i % 2 === 0) {
          block('rgba(240, 171, 252, 0.45)', trailX, trailY - 2, 1, 1);
        }
      }

      // Soft golden halo behind the body.
      block('rgba(253, 224, 71, 0.16)', -8, -8, 16, 16);
      block('rgba(254, 249, 195, 0.2)', -6, -6, 12, 12);

      // Fluttering translucent double wings.
      block('rgba(254, 249, 195, 0.38)', -7, -9 + wingLift, 6, 7);
      block('rgba(253, 224, 71, 0.58)', -6, -8 + wingLift, 4, 5);
      block('rgba(254, 249, 195, 0.26)', -5, -5 + wingLift, 3, 4);
      block('rgba(254, 249, 195, 0.38)', 2, -9 - wingLift, 6, 7);
      block('rgba(253, 224, 71, 0.58)', 3, -8 - wingLift, 4, 5);
      block('rgba(254, 249, 195, 0.26)', 3, -5 - wingLift, 3, 4);

      // Glowing golden core body.
      block('#a16207', -4, -4, 8, 8);
      block('#f59e0b', -4, -5, 8, 10);
      block('#facc15', -3, -5, 6, 9);
      block('#fde047', -2, -4, 4, 7);
      block('#fef9c3', -2, -3, 2, 3);
      block('#fffbeb', -1, -2, 1, 2);
      block('#fbbf24', 2, 1, 2, 2);

      // Tiny face and sparkle highlights.
      block('#78350f', -3, -2, 1, 2);
      block('#78350f', 2, -2, 1, 2);
      block('#fffbeb', -3, -2, 1, 1);
      block('#fffbeb', 2, -2, 1, 1);
      block('#fde047', -1, 3, 2, 1);
      if (pulse > 0.45) {
        block('#fffbeb', -6, -1, 1, 1);
        block('#f0abfc', 5, -3, 1, 1);
        block('#fde047', 4, 4, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'unicorn': {
      const gallop = Math.sin(nowMs * 0.02 + enemy.id * 1.5);
      const stride = Math.round(gallop * 3);
      const bounce = Math.round(Math.abs(gallop) * 2);
      const maneWave = Math.round(Math.sin(nowMs * 0.012 + enemy.id) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 28, height / 22))),
      );

      shadow(12);

      ctx.save();
      ctx.translate(cx, footY - bounce);
      ctx.scale(facing * scale, scale);

      // Rainbow dust kicked up beneath the hooves.
      block('rgba(244, 114, 182, 0.4)', -10, -1, 4, 1);
      block('rgba(250, 204, 21, 0.35)', -6, 0, 3, 1);
      block('rgba(34, 211, 238, 0.3)', 3, -1, 4, 1);
      block('rgba(168, 85, 247, 0.32)', 7, 0, 3, 1);

      // Flowing pink-violet tail.
      for (let i = 0; i < 5; i += 1) {
        const tailX = -12 - i * 2;
        const tailY = -14 + i * 2 + Math.round(
          Math.sin(nowMs * 0.012 + enemy.id + i * 0.7) * 2,
        );
        block('#831843', tailX, tailY, 3, 3);
        block(i % 2 === 0 ? '#f472b6' : '#c084fc', tailX, tailY, 2, 2);
        block('#fbcfe8', tailX, tailY, 1, 1);
      }

      // Far legs, shaded lavender for depth.
      block('#cbd5e1', -8 - stride, -7, 3, 6);
      block('#94a3b8', -8 - stride, -2, 3, 2);
      block('#312e81', -8 - stride, 0, 3, 1);
      block('#cbd5e1', 4 + stride, -7, 3, 7);
      block('#94a3b8', 4 + stride, -2, 3, 2);
      block('#312e81', 4 + stride, 0, 3, 1);

      // Muscular pure-white hindquarters and barrel.
      block('#312e81', -11, -15, 20, 11);
      block('#f8fafc', -10, -14, 18, 8);
      block('#ffffff', -9, -14, 12, 4);
      block('#e2e8f0', -9, -8, 17, 2);
      block('#cbd5e1', -10, -6, 17, 1);
      block('#f1f5f9', -6, -13, 8, 3);

      // Near legs with a full running gait.
      block('#f8fafc', -5 + stride, -6, 3, 6);
      block('#e2e8f0', -5 + stride, -2, 3, 2);
      block('#312e81', -5 + stride, 0, 3, 1);
      block('#f8fafc', 6 - stride, -6, 3, 7);
      block('#e2e8f0', 6 - stride, -2, 3, 2);
      block('#312e81', 6 - stride, 0, 3, 1);
      block('#fde047', 6 - stride, -1, 1, 1);

      // Arched neck and proud head.
      block('#312e81', 5, -20, 8, 12);
      block('#f8fafc', 6, -19, 6, 10);
      block('#ffffff', 7, -19, 3, 5);
      block('#312e81', 7, -23, 10, 7);
      block('#f8fafc', 8, -22, 8, 5);
      block('#ffffff', 9, -22, 4, 2);
      block('#e2e8f0', 14, -19, 4, 3);
      block('#64748b', 16, -18, 1, 1);
      block('#be185d', 11, -21, 2, 2);
      block('#fbcfe8', 11, -21, 1, 1);
      block('#312e81', 8, -25, 2, 2);
      block('#f8fafc', 12, -25, 2, 2);
      block('#fbcfe8', 8, -25, 1, 1);

      // Flowing pink-purple mane along the crest.
      for (let i = 0; i < 5; i += 1) {
        const mx = 5 - i * 2;
        const my = -23 + i * 2 + maneWave;
        block('#831843', mx, my, 3, 4);
        block(i % 2 === 0 ? '#f472b6' : '#a855f7', mx, my, 2, 3);
        block('#fbcfe8', mx, my, 1, 1);
      }
      block('#c084fc', 3, -14 + maneWave, 2, 4);
      block('#f472b6', 2, -11 + maneWave, 2, 3);

      // Golden spiral horn with a shining tip.
      block('#78350f', 14, -25, 2, 3);
      block('#facc15', 14, -25, 1, 3);
      block('#78350f', 13, -28, 2, 4);
      block('#facc15', 13, -28, 1, 4);
      block('#fde047', 12, -31, 2, 3);
      block('#fef9c3', 12, -31, 1, 1);
      block('#fde047', 11, -33, 2, 2);
      block('#fffbeb', 11, -33, 1, 1);
      if (Math.sin(nowMs * 0.02 + enemy.id) > 0.3) {
        block('#ffffff', 10, -35, 1, 1);
        block('#fde047', 9, -32, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'gastropod': {
      const bob = Math.round(Math.sin(nowMs * 0.006 + enemy.id * 1.2) * 3);
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.014 + enemy.id * 1.8);
      const stalk = Math.round(Math.sin(nowMs * 0.008 + enemy.id) * 2);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 20, height / 18))),
      );

      ctx.save();
      ctx.translate(cx, Math.round(enemy.y + height / 2) + bob);
      ctx.scale(facing * scale, scale);

      // Pale crystal-pink aura.
      block('rgba(244, 114, 182, 0.12)', -11, -10, 22, 18);
      block('rgba(233, 213, 255, 0.18)', -7, -6, 15, 13);

      // Translucent crystal-pink slug body.
      block('#831843', -4, 2, 14, 6);
      block('rgba(244, 114, 182, 0.68)', -3, 2, 12, 5);
      block('rgba(249, 168, 212, 0.6)', -2, 2, 8, 3);
      block('rgba(252, 231, 243, 0.7)', -1, 3, 5, 1);
      block('#f9a8d4', 7, 3, 3, 2);
      block('#831843', -4, 6, 13, 1);
      block('rgba(244, 114, 182, 0.45)', -2, 7, 3, 1);
      block('rgba(244, 114, 182, 0.45)', 3, 7, 3, 1);

      // Purple-blue spiral shell with banded whorls.
      block('#1e1b4b', -11, -11, 15, 15);
      block('#312e81', -10, -10, 13, 13);
      block('#1d4ed8', -9, -10, 11, 11);
      block('#4338ca', -9, -9, 10, 9);
      block('#6d28d9', -8, -8, 8, 8);
      block('#7c3aed', -7, -7, 7, 6);
      block('#a855f7', -6, -7, 5, 4);
      block('#c084fc', -5, -6, 3, 3);
      block('#e9d5ff', -4, -5, 2, 2);
      block('#f5d0fe', -3, -4, 1, 1);
      block('#60a5fa', -9, -3, 8, 1);
      block('#93c5fd', -8, -3, 5, 1);
      block('#818cf8', -6, -1, 5, 1);
      block('#1e1b4b', -1, -8, 2, 6);

      // Glowing eye stalks with luminous pink tips.
      block('#831843', 5, -5 + stalk, 2, 7);
      block('#c084fc', 5, -4 + stalk, 1, 4);
      block('#831843', 2, -4 - stalk, 2, 6);
      block('#f472b6', 2, -3 - stalk, 1, 3);
      block('#f9a8d4', 5, -6 + stalk, 2, 2);
      block('#fdf2f8', 5, -6 + stalk, 1, 1);
      block('#f9a8d4', 2, -5 - stalk, 2, 2);
      block('#fdf2f8', 2, -5 - stalk, 1, 1);
      block('#f0abfc', 6, -7 + stalk, 1, 1);
      block('#f0abfc', 1, -6 - stalk, 1, 1);

      // Floating crystal motes orbiting the shell.
      if (pulse > 0.35) {
        block('rgba(240, 171, 252, 0.7)', -13, -2, 2, 2);
        block('rgba(196, 181, 253, 0.6)', 9, -8, 2, 1);
        block('rgba(244, 114, 182, 0.65)', -9, 5, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'chaos_elemental': {
      const levitate = Math.round(Math.sin(nowMs * 0.007 + enemy.id * 1.3) * 1);
      const flicker = 0.5 + 0.5 * Math.sin(nowMs * 0.026 + enemy.id * 2.4);
      const jitter = Math.round(Math.sin(nowMs * 0.04 + enemy.id * 1.7) * 1);
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 16, height / 26))),
      );

      shadow(7);

      ctx.save();
      ctx.translate(cx, footY - levitate);
      ctx.scale(facing * scale, scale);

      // Flickering teleport afterimages trailing the body.
      block('rgba(217, 70, 239, 0.16)', -10 + jitter, -24, 9, 23);
      block('rgba(168, 85, 247, 0.13)', 3 - jitter, -21, 8, 20);
      block('rgba(240, 171, 252, 0.1)', -12, -18 + jitter, 6, 14);

      // Wispy magenta energy legs.
      block('#701a75', -5, -10, 4, 8);
      block('#a21caf', -5, -9, 3, 6);
      block('#d946ef', -4, -6, 2, 3);
      block('#701a75', 1, -10, 4, 9);
      block('#a21caf', 1, -9, 3, 7);
      block('#e879f9', 2, -5, 2, 3);
      block('rgba(217, 70, 239, 0.5)', -5, -2, 3, 2);
      block('rgba(217, 70, 239, 0.5)', 2, -1, 3, 2);

      // Translucent humanoid torso with a dark rose outline.
      block('#4a044e', -6, -21, 12, 12);
      block('#86198f', -5, -20, 10, 10);
      block('#c026d3', -4, -19, 8, 8);
      block('#e879f9', -3, -18, 5, 5);
      block('rgba(240, 171, 252, 0.75)', -2, -18, 3, 3);
      block('#4a044e', -7, -19, 2, 7);
      block('#a21caf', -7, -18, 2, 6);
      block('#4a044e', 5, -19, 2, 8);
      block('#c026d3', 5, -18, 2, 6);
      block('#f0abfc', 5, -17, 1, 2);

      // Brilliant white-pink core cracks.
      block('#fdf4ff', 0, -18, 1, 6);
      block('#fdf4ff', -1, -14, 3, 1);
      block('#f0abfc', -2, -12, 2, 2);
      block('#fdf4ff', 1, -11, 1, 2);
      block('#f5d0fe', -4, -16, 1, 1);
      block('#f5d0fe', 3, -13, 1, 1);
      if (flicker > 0.4) {
        block('#ffffff', 0, -17, 1, 1);
        block('#ffffff', 1, -12, 1, 1);
        block('#f0abfc', -8, -21, 2, 2);
        block('#f0abfc', 6, -8, 2, 2);
      }

      // Floating horned energy head with blazing pale eyes.
      block('#4a044e', -5, -27, 10, 8);
      block('#86198f', -4, -26, 8, 6);
      block('#c026d3', -3, -26, 6, 4);
      block('#e879f9', -2, -25, 3, 2);
      block('#fdf4ff', -3, -24, 2, 2);
      block('#fdf4ff', 2, -24, 2, 2);
      block('#fffbeb', -3, -24, 1, 1);
      block('#fffbeb', 2, -24, 1, 1);
      block('#4a044e', -6, -29, 2, 3);
      block('#4a044e', 5, -29, 2, 3);
      block('#f0abfc', -6, -29, 1, 1);
      block('#f0abfc', 5, -29, 1, 1);
      block('#f5d0fe', -1, -21, 3, 1);

      // Drifting pink-violet teleport motes.
      for (let i = 0; i < 3; i += 1) {
        const angle = nowMs * 0.004 + enemy.id + (i * Math.PI * 2) / 3;
        const mx = Math.round(Math.cos(angle) * 12);
        const my = Math.round(Math.sin(angle) * 14 - 10);
        block(i % 2 === 0 ? '#e879f9' : '#c084fc', mx, my, 2, 2);
        block('#fdf4ff', mx, my, 1, 1);
      }

      ctx.restore();
      return true;
    }

    case 'lihzahrd': {
      const enraged = enemy.maxHp > 0 && enemy.hp / enemy.maxHp < 0.5;
      const walk = Math.sin(nowMs * (enraged ? 0.021 : 0.011) + enemy.id * 1.5);
      const stride = Math.round(walk * (enraged ? 3 : 2));
      const tailWave = Math.round(Math.sin(nowMs * 0.012 + enemy.id * 1.2) * 2);
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.02 + enemy.id * 2.2);
      const crouch = enraged ? 2 : 0;
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 18, height / 26))),
      );

      shadow(9);

      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(facing * scale, scale);

      // Swaying bronze tail with a gold Maya tip.
      block('#1c0f05', -12, -10 + crouch + tailWave, 6, 4);
      block('#78350f', -11, -9 + crouch + tailWave, 5, 3);
      block('#b45309', -9, -9 + crouch + tailWave, 3, 2);
      block('#1c0f05', -15, -8 + crouch - tailWave, 4, 3);
      block('#a16207', -14, -7 + crouch - tailWave, 3, 2);
      block('#facc15', -14, -7 + crouch - tailWave, 1, 1);
      block('#fde047', -16, -7 + crouch - tailWave, 1, 1);

      // Digitigrade legs; the enraged stance plants the feet wider.
      block('#1c0f05', -6, -11 + crouch, 4, 7);
      block('#78350f', -5, -10 + crouch, 3, 5);
      block('#1c0f05', -7 + stride, -4 + crouch, 6, 3);
      block('#b45309', -6 + stride, -4 + crouch, 4, 2);
      block('#facc15', -7 + stride, -2 + crouch, 2, 2);
      block('#1c0f05', 2, -11 + crouch, 4, 7);
      block('#78350f', 3, -10 + crouch, 3, 5);
      block('#1c0f05', 1 - stride, -4 + crouch, 6, 3);
      block('#b45309', 2 - stride, -4 + crouch, 4, 2);
      block('#facc15', 3 - stride, -2 + crouch, 2, 2);

      // Broad copper-red scaled torso with a paler underbelly.
      block('#1c0f05', -7, -22 + crouch, 14, 12);
      block('#78350f', -6, -21 + crouch, 12, 10);
      block('#b45309', -5, -20 + crouch, 10, 7);
      block('#d97706', -4, -19 + crouch, 7, 3);
      block('#7c2d12', -6, -13 + crouch, 12, 3);
      block('#9a3412', -5, -12 + crouch, 9, 2);
      block('#1c0f05', -5, -17 + crouch, 1, 5);
      block('#1c0f05', 1, -16 + crouch, 1, 4);

      // Golden Maya crest running down the spine.
      block('#a16207', -6, -23 + crouch, 3, 2);
      block('#facc15', -5, -23 + crouch, 2, 1);
      block('#a16207', -8, -21 + crouch, 3, 2);
      block('#facc15', -7, -21 + crouch, 2, 1);
      block('#a16207', -8, -18 + crouch, 3, 2);
      block('#facc15', -7, -18 + crouch, 2, 1);
      block('#a16207', -7, -15 + crouch, 2, 2);
      block('#fde047', -7, -15 + crouch, 1, 1);

      // Arms: raised claws when upright, forelimbs planted when charging.
      if (enraged) {
        block('#1c0f05', 3, -17 + crouch, 5, 4);
        block('#78350f', 4, -16 + crouch, 4, 3);
        block('#b45309', 6, -14 + crouch, 3, 4);
        block('#facc15', 8, -11 + crouch, 2, 2);
        block('#fde047', 7, -10 + crouch, 1, 1);
        block('#1c0f05', -8, -16 + crouch, 4, 5);
        block('#78350f', -7, -15 + crouch, 3, 4);
        block('#facc15', -9, -12 + crouch, 2, 2);
      } else {
        block('#1c0f05', -9, -20 + crouch, 4, 8);
        block('#78350f', -8, -19 + crouch, 3, 6);
        block('#b45309', -8, -14 + crouch, 3, 2);
        block('#facc15', -9, -12 + crouch, 2, 2);
        block('#1c0f05', 4, -19 + crouch, 4, 7);
        block('#78350f', 5, -18 + crouch, 3, 5);
        block('#facc15', 6, -13 + crouch, 2, 2);
      }

      // Long reptilian head with a heavy snout and fangs.
      block('#1c0f05', -4, -29 + crouch, 10, 8);
      block('#78350f', -3, -28 + crouch, 8, 6);
      block('#b45309', -2, -28 + crouch, 6, 4);
      block('#d97706', 1, -27 + crouch, 4, 2);
      block('#1c0f05', 4, -26 + crouch, 5, 4);
      block('#78350f', 5, -25 + crouch, 4, 3);
      block('#7c2d12', 4, -22 + crouch, 6, 2);
      block('#f8fafc', 6, -22 + crouch, 1, 1);
      block('#f8fafc', 9, -22 + crouch, 1, 1);
      block('#facc15', 11, -24 + crouch, 1, 1);

      // Blazing yellow eyes under a dark brow ridge.
      block('#1c0f05', -3, -27 + crouch, 3, 3);
      block('#1c0f05', 1, -27 + crouch, 3, 3);
      block('#facc15', -2, -26 + crouch, 2, 2);
      block('#facc15', 2, -26 + crouch, 2, 2);
      block('#fef08a', -2, -26 + crouch, 1, 1);
      block('#fef08a', 2, -26 + crouch, 1, 1);
      block('#fde047', -1, -24 + crouch, 1, 1);

      // Amber sparks skittering beneath the enraged charge.
      if (enraged) {
        block('rgba(245, 158, 11, 0.85)', -10, -2, 2, 1);
        block('rgba(253, 224, 71, 0.9)', -8, -1, 1, 1);
        if (pulse > 0.45) {
          block('#f59e0b', 8, -2, 2, 1);
          block('#fde047', 6, 0, 1, 1);
          block('#fbbf24', -12, -1, 1, 1);
        }
      }

      ctx.restore();
      return true;
    }

    case 'flying_snake': {
      const flap = Math.sin(nowMs * 0.032 + enemy.id * 1.9);
      const wingLift = Math.round(flap * 4);
      const phase = nowMs * 0.009 + enemy.id;
      const bob = Math.round(Math.sin(nowMs * 0.008 + enemy.id * 1.1) * 2);
      const cy = Math.round(enemy.y + height / 2 + bob);
      const tongueOut = Math.sin(nowMs * 0.024 + enemy.id * 2.3) > 0.15;
      const scale = Math.max(
        1,
        Math.min(2, Math.floor(Math.min(width / 22, height / 14))),
      );

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(facing * scale, scale);

      // Spread emerald-gold feathered wings, flickering on the downbeat.
      block('#052e16', -13, -7 - wingLift, 8, 4);
      block('#14532d', -12, -8 - wingLift, 7, 4);
      block('#65a30d', -10, -9 - wingLift, 5, 3);
      block('#a3e635', -9, -10 - wingLift, 3, 2);
      block('#fde047', -11, -8 - wingLift, 2, 1);
      block('#052e16', 5, -7 + wingLift, 8, 4);
      block('#14532d', 5, -8 + wingLift, 7, 4);
      block('#65a30d', 5, -9 + wingLift, 5, 3);
      block('#a3e635', 6, -10 + wingLift, 3, 2);
      block('#fde047', 9, -8 + wingLift, 2, 1);

      // Long primary feather tips.
      block('#052e16', -17, -5 - wingLift, 5, 2);
      block('#4d7c0f', -16, -5 - wingLift, 4, 1);
      block('#84cc16', -16, -5 - wingLift, 2, 1);
      block('#052e16', 12, -5 + wingLift, 5, 2);
      block('#4d7c0f', 12, -5 + wingLift, 4, 1);
      block('#84cc16', 14, -5 + wingLift, 2, 1);
      if (flap > 0.45) {
        block('#fde047', -13, -10 - wingLift, 1, 1);
        block('#fde047', 12, -10 + wingLift, 1, 1);
      }

      // Curving serpent body, tail first so the head overlaps.
      for (let i = 3; i >= 0; i -= 1) {
        const sx = -11 + i * 4;
        const sy = Math.round(Math.sin(phase - i * 0.8) * 3);
        const r = i === 0 ? 3 : i === 3 ? 1 : 2;
        block('#052e16', sx - r, sy - r, r * 2, r * 2);
        block('#166534', sx - r + 1, sy - r, Math.max(1, r * 2 - 1), Math.max(1, r * 2 - 1));
        block('#22c55e', sx - r + 1, sy - r, Math.max(1, r * 2 - 2), 1);
        if (i % 2 === 0) {
          block('#facc15', sx, sy + r - 1, 1, 1);
        }
      }

      // Emerald head with a golden brow and blazing pale-gold eye.
      const hy = Math.round(Math.sin(phase + 0.6) * 2);
      block('#052e16', 3, hy - 4, 8, 8);
      block('#14532d', 4, hy - 3, 6, 6);
      block('#22c55e', 5, hy - 3, 4, 3);
      block('#86efac', 5, hy - 3, 2, 1);
      block('#facc15', 7, hy - 4, 2, 1);
      block('#1c0f05', 7, hy - 2, 3, 2);
      block('#facc15', 8, hy - 2, 2, 2);
      block('#fef08a', 8, hy - 2, 1, 1);
      block('#052e16', 10, hy - 1, 2, 2);
      block('#166534', 9, hy + 2, 4, 1);

      // Forked red tongue flicking from the snout.
      if (tongueOut) {
        block('#b91c1c', 12, hy, 3, 1);
        block('#dc2626', 14, hy, 2, 1);
        block('#dc2626', 16, hy - 1, 1, 1);
        block('#dc2626', 16, hy + 1, 1, 1);
        block('#f87171', 12, hy, 1, 1);
      }

      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
