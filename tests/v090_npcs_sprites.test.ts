import { describe, expect, it, vi } from 'vitest';
import type { NpcEntity, NpcKind } from '../src/types';
import {
  drawRosterNpcSprite,
  getNpcNameplateStyle,
} from '../src/render/TownNpcSprites';

const ALL_16_NPC_KINDS: NpcKind[] = [
  'guide',
  'merchant',
  'old_man',
  'nurse',
  'demolitionist',
  'dryad',
  'arms_dealer',
  'goblin_tinkerer',
  'wizard',
  'mechanic',
  'angler',
  'witch_doctor',
  'steampunker',
  'dye_trader',
  'clothier',
  'tavernkeep',
];

const NEW_10_NPC_KINDS: NpcKind[] = [
  'arms_dealer',
  'goblin_tinkerer',
  'wizard',
  'mechanic',
  'angler',
  'witch_doctor',
  'steampunker',
  'dye_trader',
  'clothier',
  'tavernkeep',
];

const OLD_6_NPC_KINDS: NpcKind[] = [
  'guide',
  'merchant',
  'old_man',
  'nurse',
  'demolitionist',
  'dryad',
];

function makeNpc(kind: NpcKind, facing: 1 | -1 = 1, vx = 24): NpcEntity {
  return {
    id: 10,
    kind,
    name: kind,
    x: 100,
    y: 200,
    vx,
    vy: 0,
    width: 12,
    height: 28,
    facing,
    onGround: true,
    homeX: 100,
    homeY: 200,
    aiTimer: 1,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

function makeMockCtx() {
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  };
  return ctx;
}

describe('v0.9.0 TownNpcSprites (10 new NPCs + 16 nameplates)', () => {
  it('provides unique labels and valid theme colors for all 16 NpcKind values', () => {
    const labels = new Set<string>();
    for (const kind of ALL_16_NPC_KINDS) {
      const style = getNpcNameplateStyle(kind);
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.borderColor).toMatch(/^rgba\(/);
      expect(style.textColor).toMatch(/^#/);
      labels.add(style.label);
    }
    expect(labels.size).toBe(16);
  });

  it('returns false without drawing for the 6 older NPC kinds', () => {
    for (const kind of OLD_6_NPC_KINDS) {
      const ctx = makeMockCtx();
      const handled = drawRosterNpcSprite(
        ctx as unknown as CanvasRenderingContext2D,
        makeNpc(kind),
        100,
        200,
        12,
        28,
        1000,
      );
      expect(handled).toBe(false);
      expect(ctx.fillRect).not.toHaveBeenCalled();
    }
  });

  it('draws all 10 new NPCs cleanly with balanced save/restore when facing right and walking', () => {
    for (const kind of NEW_10_NPC_KINDS) {
      const ctx = makeMockCtx();
      const handled = drawRosterNpcSprite(
        ctx as unknown as CanvasRenderingContext2D,
        makeNpc(kind, 1, 30),
        100,
        200,
        12,
        28,
        2500,
      );
      expect(handled).toBe(true);
      expect(ctx.save.mock.calls.length).toBeGreaterThan(0);
      expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
      expect(ctx.fillRect.mock.calls.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('draws all 10 new NPCs cleanly when facing left and standing idle', () => {
    for (const kind of NEW_10_NPC_KINDS) {
      const ctx = makeMockCtx();
      const handled = drawRosterNpcSprite(
        ctx as unknown as CanvasRenderingContext2D,
        makeNpc(kind, -1, 0),
        100,
        200,
        12,
        28,
        4200,
      );
      expect(handled).toBe(true);
      expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
      expect(ctx.fillRect.mock.calls.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('renders wizard arcane staff orb and angler fishing rod stroke', () => {
    const wizardCtx = makeMockCtx();
    drawRosterNpcSprite(
      wizardCtx as unknown as CanvasRenderingContext2D,
      makeNpc('wizard', 1, 0),
      100,
      200,
      12,
      28,
      1200,
    );
    expect(wizardCtx.arc).toHaveBeenCalled();

    const anglerCtx = makeMockCtx();
    drawRosterNpcSprite(
      anglerCtx as unknown as CanvasRenderingContext2D,
      makeNpc('angler', 1, 0),
      100,
      200,
      12,
      28,
      1200,
    );
    expect(anglerCtx.stroke).toHaveBeenCalled();
  });

  it('includes distinct role subtitles for new specialty NPCs', () => {
    expect(getNpcNameplateStyle('arms_dealer').label).toContain('军火商');
    expect(getNpcNameplateStyle('goblin_tinkerer').label).toContain('哥布林工匠');
    expect(getNpcNameplateStyle('wizard').label).toContain('巫师');
    expect(getNpcNameplateStyle('mechanic').label).toContain('机械师');
    expect(getNpcNameplateStyle('angler').label).toContain('渔夫');
    expect(getNpcNameplateStyle('witch_doctor').label).toContain('巫医');
    expect(getNpcNameplateStyle('steampunker').label).toContain('蒸汽朋克人');
    expect(getNpcNameplateStyle('dye_trader').label).toContain('染料商');
    expect(getNpcNameplateStyle('clothier').label).toContain('服装商');
    expect(getNpcNameplateStyle('tavernkeep').label).toContain('酒馆老板');
  });
});
