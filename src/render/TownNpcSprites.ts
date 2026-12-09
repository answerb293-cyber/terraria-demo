import type { NpcEntity, NpcKind } from '../types';

export interface NpcNameplateStyle {
  label: string;
  borderColor: string;
  textColor: string;
}

const NAMEPLATE_STYLES: Record<NpcKind, NpcNameplateStyle> = {
  guide: {
    label: '向导',
    borderColor: 'rgba(74, 222, 128, 0.55)',
    textColor: '#86efac',
  },
  merchant: {
    label: '商人 · 商店',
    borderColor: 'rgba(251, 191, 36, 0.55)',
    textColor: '#fde68a',
  },
  old_man: {
    label: '老人 · 地牢守卫',
    borderColor: 'rgba(125, 211, 252, 0.55)',
    textColor: '#bae6fd',
  },
  nurse: {
    label: '护士 · 治愈',
    borderColor: 'rgba(244, 114, 182, 0.65)',
    textColor: '#fbcfe8',
  },
  demolitionist: {
    label: '爆破专家 · 军火',
    borderColor: 'rgba(251, 146, 60, 0.65)',
    textColor: '#fed7aa',
  },
  dryad: {
    label: '树妖 · 祝福',
    borderColor: 'rgba(52, 211, 153, 0.65)',
    textColor: '#a7f3d0',
  },
  arms_dealer: {
    label: '军火商 · 黑市',
    borderColor: 'rgba(248, 113, 113, 0.65)',
    textColor: '#fecaca',
  },
  goblin_tinkerer: {
    label: '哥布林工匠 · 饰品',
    borderColor: 'rgba(163, 230, 53, 0.65)',
    textColor: '#d9f99d',
  },
  wizard: {
    label: '巫师 · 奥术',
    borderColor: 'rgba(192, 132, 252, 0.65)',
    textColor: '#e9d5ff',
  },
  mechanic: {
    label: '机械师 · 机械',
    borderColor: 'rgba(56, 189, 248, 0.65)',
    textColor: '#bae6fd',
  },
  angler: {
    label: '渔夫 · 悬赏',
    borderColor: 'rgba(96, 165, 250, 0.65)',
    textColor: '#bfdbfe',
  },
  witch_doctor: {
    label: '巫医 · 丛林',
    borderColor: 'rgba(34, 197, 94, 0.65)',
    textColor: '#bbf7d0',
  },
  steampunker: {
    label: '蒸汽朋克人 · 飞艇',
    borderColor: 'rgba(245, 158, 11, 0.65)',
    textColor: '#fde68a',
  },
  dye_trader: {
    label: '染料商 · 异域',
    borderColor: 'rgba(232, 121, 249, 0.65)',
    textColor: '#f5d0fe',
  },
  clothier: {
    label: '服装商 · 护甲',
    borderColor: 'rgba(225, 29, 72, 0.65)',
    textColor: '#fecdd3',
  },
  tavernkeep: {
    label: '酒馆老板 · 武器',
    borderColor: 'rgba(217, 119, 6, 0.65)',
    textColor: '#fef3c7',
  },
};

export function getNpcNameplateStyle(kind: NpcKind): NpcNameplateStyle {
  return NAMEPLATE_STYLES[kind];
}

function drawLegs(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  height: number,
  step: number,
  pantsColor: string,
  shoeColor: string,
): void {
  ctx.fillStyle = pantsColor;
  ctx.fillRect(x + 2, baseY + height - 8, 3, 5);
  ctx.fillRect(x + width - 5, baseY + height - 8, 3, 5);
  ctx.fillStyle = shoeColor;
  ctx.fillRect(x + 2, baseY + height - 3 + step, 4, 3);
  ctx.fillRect(x + width - 6, baseY + height - 3 - step, 4, 3);
}

/**
 * Draws crisp Terraria-style procedural pixel art for the 10 v0.9.0 Town NPCs.
 * Returns `true` if `npc.kind` was rendered, `false` for earlier NPC kinds.
 */
export function drawRosterNpcSprite(
  ctx: CanvasRenderingContext2D,
  npc: NpcEntity,
  x: number,
  y: number,
  width: number,
  height: number,
  now: number,
): boolean {
  const dir = npc.facing === -1 ? -1 : 1;
  const moving = npc.onGround && Math.abs(npc.vx) > 4;
  const bob = Math.sin(now * 0.004 + npc.id * 1.37) * (moving ? 1.1 : 0.55);
  const step = moving ? Math.round(Math.sin(now * 0.015 + npc.id) * 1.4) : 0;
  const baseY = Math.round(y - bob);
  const eyeX = dir === 1 ? x + width - 5 : x + 3;
  const frontX = dir === 1 ? x + width - 1 : x - 2;

  switch (npc.kind) {
    case 'arms_dealer': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#1e293b', '#0f172a');
      // Dark tactical trench coat & crimson undershirt
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 12);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(x + 4, baseY + 11, width - 8, 9);
      // Gold ammo bandolier
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 2, baseY + 12, 2, 2);
      ctx.fillRect(x + 5, baseY + 14, 2, 2);
      ctx.fillRect(x + 8, baseY + 16, 2, 2);
      // Head, short hair & cool dark shades
      ctx.fillStyle = '#8d5524';
      ctx.fillRect(x + 2, baseY + 3, width - 4, 7);
      ctx.fillStyle = '#111827';
      ctx.fillRect(x + 2, baseY + 1, width - 4, 3);
      ctx.fillRect(x + 2, baseY + 5, width - 4, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(eyeX, baseY + 5, 2, 1);
      // Metallic rifle held forward
      ctx.fillStyle = '#475569';
      ctx.fillRect(dir === 1 ? x + width - 2 : x - 6, baseY + 14, 8, 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(dir === 1 ? x + width + 4 : x - 7, baseY + 14, 3, 1);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(dir === 1 ? x + width - 3 : x - 1, baseY + 15, 3, 2);
      ctx.restore();
      return true;
    }

    case 'goblin_tinkerer': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#57534e', '#292524');
      // Brown tinkerer leather apron & tool belt
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 11);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(x + 2, baseY + 11, width - 4, 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 1, baseY + 17, width - 2, 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 4, baseY + 17, 2, 2);
      // Green goblin head & pointed ears
      ctx.fillStyle = '#65a30d';
      ctx.fillRect(x + 2, baseY + 3, width - 4, 7);
      ctx.fillRect(x - 1, baseY + 5, 3, 2);
      ctx.fillRect(x + width - 2, baseY + 5, 3, 2);
      // Brass steampunk goggles on forehead
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + 1, baseY + 2, width - 2, 3);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(x + 2, baseY + 2, 3, 2);
      ctx.fillRect(x + width - 5, baseY + 2, 3, 2);
      ctx.fillStyle = '#111827';
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Wrench in hand
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(frontX, baseY + 13, 3, 5);
      ctx.restore();
      return true;
    }

    case 'wizard': {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008 + npc.id);
      // Starry royal-violet wizard robe
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(x + 1, baseY + 10, width - 2, height - 12);
      ctx.fillStyle = '#6d28d9';
      ctx.fillRect(x + 2, baseY + 11, width - 4, height - 15);
      // Gold stars & trim
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x + 3, baseY + 14, 1, 1);
      ctx.fillRect(x + width - 4, baseY + 19, 1, 1);
      ctx.fillRect(x + 1, baseY + height - 4, width - 2, 2);
      // Face & long flowing white beard
      ctx.fillStyle = '#e8bb8b';
      ctx.fillRect(x + 2, baseY + 4, width - 4, 6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, baseY + 8, width - 4, 6);
      ctx.fillRect(x + 3, baseY + 14, width - 6, 3);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Tall pointed wizard hat
      ctx.fillStyle = '#5b21b6';
      ctx.fillRect(x - 1, baseY + 3, width + 2, 2);
      ctx.fillRect(x + 2, baseY - 1, width - 4, 4);
      ctx.fillRect(x + 4, baseY - 4, width - 8, 3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 1, baseY + 3, width - 2, 1);
      ctx.fillRect(x + 5, baseY, 1, 1);
      // Glowing amethyst arcane staff
      const staffX = dir === 1 ? x + width + 1 : x - 3;
      ctx.fillStyle = '#78350f';
      ctx.fillRect(staffX, baseY + 6, 2, 20);
      ctx.fillStyle = `rgba(216, 180, 254, ${(0.55 + pulse * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(staffX + 1, baseY + 5, 3.2 + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(staffX, baseY + 4, 2, 2);
      ctx.restore();
      return true;
    }

    case 'mechanic': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#0369a1', '#334155');
      // Light-blue engineer jumpsuit & tool belt
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 11);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 2, baseY + 11, width - 4, 4);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + 1, baseY + 17, width - 2, 2);
      // Face & bright crimson ponytail
      ctx.fillStyle = '#f1c29b';
      ctx.fillRect(x + 2, baseY + 3, width - 4, 7);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + 2, baseY + 1, width - 4, 3);
      ctx.fillRect(dir === 1 ? x : x + width - 2, baseY + 3, 2, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Silver wrench
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(frontX, baseY + 12, 2, 7);
      ctx.fillRect(frontX - 1, baseY + 11, 4, 2);
      ctx.restore();
      return true;
    }

    case 'angler': {
      ctx.save();
      drawLegs(ctx, x, baseY + 2, width, height - 2, step, '#1d4ed8', '#92400e');
      // Slightly shorter kid silhouette with striped sailor shirt
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 1, baseY + 11, width - 2, 10);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x + 1, baseY + 13, width - 2, 2);
      ctx.fillRect(x + 1, baseY + 17, width - 2, 2);
      // Face
      ctx.fillStyle = '#f1c29b';
      ctx.fillRect(x + 2, baseY + 5, width - 4, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(eyeX, baseY + 7, 1, 2);
      // Wide golden straw sunhat with blue ribbon
      ctx.fillStyle = '#eab308';
      ctx.fillRect(x - 2, baseY + 4, width + 4, 2);
      ctx.fillRect(x + 1, baseY + 1, width - 2, 3);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(x + 1, baseY + 3, width - 2, 1);
      // Tiny wooden fishing rod
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(frontX + 1, baseY + 16);
      ctx.lineTo(frontX + dir * 7, baseY + 6);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'witch_doctor': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#15803d', '#14532d');
      // Lihzahrd reptilian torso & crimson tribal sash
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 11);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + 1, baseY + 17, width - 2, 3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 3, baseY + 11, width - 6, 2);
      // Ivory bone tribal mask
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(x + 2, baseY + 3, width - 4, 7);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(eyeX, baseY + 5, 2, 2);
      // Colorful feathered headdress
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x + 1, baseY, 3, 3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 4, baseY - 2, 4, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 8, baseY, 3, 3);
      // Glowing jade totem staff
      const staffX = dir === 1 ? x + width + 1 : x - 3;
      ctx.fillStyle = '#713f12';
      ctx.fillRect(staffX, baseY + 7, 2, 19);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(staffX - 1, baseY + 4, 4, 4);
      ctx.restore();
      return true;
    }

    case 'steampunker': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#3f1d2e', '#1c1917');
      // Burgundy Victorian coat & gleaming brass gear buckle
      ctx.fillStyle = '#881337';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 12);
      ctx.fillStyle = '#be123c';
      ctx.fillRect(x + 2, baseY + 11, width - 4, 5);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 4, baseY + 16, 4, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(x + 5, baseY + 17, 2, 1);
      // Face & hair
      ctx.fillStyle = '#f1c29b';
      ctx.fillRect(x + 2, baseY + 4, width - 4, 6);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(dir === 1 ? x + 1 : x + width - 3, baseY + 5, 2, 5);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Tall steampunk top hat with brass goggles
      ctx.fillStyle = '#292524';
      ctx.fillRect(x - 1, baseY + 3, width + 2, 2);
      ctx.fillRect(x + 1, baseY - 3, width - 2, 6);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 2, baseY + 1, 3, 2);
      ctx.fillRect(x + width - 5, baseY + 1, 3, 2);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(x + 3, baseY + 1, 1, 2);
      ctx.fillRect(x + width - 4, baseY + 1, 1, 2);
      ctx.restore();
      return true;
    }

    case 'dye_trader': {
      ctx.save();
      // Exotic cobalt-and-gold embroidered robe
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(x + 1, baseY + 10, width - 2, height - 12);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(x + 2, baseY + 11, width - 4, height - 16);
      // Shimmering rainbow dye sash
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(x + 1, baseY + 16, width - 2, 1);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 1, baseY + 17, width - 2, 1);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(x + 1, baseY + 18, width - 2, 1);
      // Face & neat beard
      ctx.fillStyle = '#c68642';
      ctx.fillRect(x + 2, baseY + 4, width - 4, 6);
      ctx.fillStyle = '#111827';
      ctx.fillRect(x + 2, baseY + 8, width - 4, 2);
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Purple silk turban with ruby jewel
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(x + 1, baseY, width - 2, 5);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(x + 2, baseY - 1, width - 4, 3);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(x + Math.floor(width / 2) - 1, baseY + 1, 2, 2);
      ctx.restore();
      return true;
    }

    case 'clothier': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#1f2937', '#0f172a');
      // Royal crimson tailor coat with gold buttons
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + 2, baseY + 11, width - 4, 6);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x + 5, baseY + 12, 2, 1);
      ctx.fillRect(x + 5, baseY + 15, 2, 1);
      ctx.fillRect(x + 5, baseY + 18, 2, 1);
      // Face & neat white beard
      ctx.fillStyle = '#e8bb8b';
      ctx.fillRect(x + 2, baseY + 4, width - 4, 6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, baseY + 8, width - 4, 3);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(eyeX, baseY + 6, 1, 2);
      // Crimson top hat
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(x - 1, baseY + 3, width + 2, 2);
      ctx.fillRect(x + 2, baseY - 3, width - 4, 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 2, baseY + 2, width - 4, 1);
      // Gentleman's cane
      ctx.fillStyle = '#451a03';
      ctx.fillRect(frontX, baseY + 13, 2, 14);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(frontX, baseY + 12, 3, 2);
      ctx.restore();
      return true;
    }

    case 'tavernkeep': {
      ctx.save();
      drawLegs(ctx, x, baseY, width, height, step, '#44403c', '#1c1917');
      // Crisp white shirt & dark leather tavern apron
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 1, baseY + 10, width - 2, 11);
      ctx.fillStyle = '#57341a';
      ctx.fillRect(x + 2, baseY + 12, width - 4, 10);
      // Bald muscular head with shine & thick ginger mustache
      ctx.fillStyle = '#e8bb8b';
      ctx.fillRect(x + 2, baseY + 2, width - 4, 8);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(x + 3, baseY + 3, 3, 1);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + 1, baseY + 7, width - 2, 2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(eyeX, baseY + 5, 1, 2);
      // Frothy golden ale mug in hand
      const mugX = dir === 1 ? x + width : x - 4;
      ctx.fillStyle = '#d97706';
      ctx.fillRect(mugX, baseY + 14, 4, 5);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(mugX, baseY + 13, 4, 2);
      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
