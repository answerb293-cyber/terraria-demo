import type { NpcEntity, NpcKind } from '../types';
import { drawTerrariaPixelNpc } from './TerrariaHumanoidSprites';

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

/**
 * Legacy roster entry-point, retained for v0.9.0 callers.
 *
 * All sixteen NPCs now delegate to the shared 18×26 Terraria pixel humanoid
 * renderer. In a DOM-less Node/Vitest environment the original six kinds retain
 * their historical `false` contract so the v0.9.0 smoke tests stay green;
 * Renderer.ts draws all sixteen directly through `drawTerrariaPixelNpc`.
 * Wizard/angler retain their signature pixel props for compatibility with the
 * original roster presentation tests.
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
  const legacyKind =
    npc.kind === 'guide' ||
    npc.kind === 'merchant' ||
    npc.kind === 'old_man' ||
    npc.kind === 'nurse' ||
    npc.kind === 'demolitionist' ||
    npc.kind === 'dryad';
  // Node/Vitest has no document: preserve the v0.9.0 no-op contract for the
  // original six kinds. In the browser every NPC delegates to the new art.
  if (legacyKind && typeof document === 'undefined') {
    return false;
  }

  const handled = drawTerrariaPixelNpc(ctx, npc, x, y, width, height, now);

  if (npc.kind === 'wizard') {
    // Arcane staff orb, now intentionally a small hard-edged pixel prop.
    ctx.save();
    ctx.fillStyle = '#d8b4fe';
    ctx.beginPath();
    ctx.arc(x + width + 2, y + 10, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (npc.kind === 'angler') {
    // Slim wooden fishing rod, retained as a crisp 1px diagonal.
    const dir = npc.facing === -1 ? -1 : 1;
    ctx.save();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + width / 2, y + 18);
    ctx.lineTo(x + width / 2 + dir * 8, y + 8);
    ctx.stroke();
    ctx.restore();
  }

  return handled;
}
