import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import type { GameState, NpcEntity, NpcKind, PlayerState } from '../src/types';
import {
  computeNpcDirectory,
  renderNpcDirectoryHtml,
} from '../src/ui/NpcDirectory';

const EXPECTED_ORDER: readonly NpcKind[] = [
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

function makeNpc(id: number, kind: NpcKind, name = kind): NpcEntity {
  return {
    id,
    kind,
    name,
    x: 320 + id * 16,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    homeX: 320 + id * 16,
    homeY: 400,
    aiTimer: 1.5,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

function makeMinimalGameState(npcs?: NpcEntity[]): GameState {
  const player: PlayerState = {
    x: 320,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 320,
    spawnY: 400,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.18,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };

  return {
    world: {
      width: 32,
      height: 32,
      seed: 90,
      tiles: new Uint8Array(32 * 32),
      light: new Float32Array(32 * 32),
      surfaceHeights: new Int16Array(32),
    },
    player,
    drops: [],
    enemies: [],
    npcs,
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 420,
      damage: 18,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('NPC Town Directory (16 Town NPCs)', () => {
  it('lists all 16 NPCs in the canonical logical order with complete metadata', () => {
    const state = makeMinimalGameState([]);
    const summary = computeNpcDirectory(state);

    expect(summary.total).toBe(16);
    expect(summary.entries).toHaveLength(16);
    expect(summary.entries.map((entry) => entry.kind)).toEqual(EXPECTED_ORDER);

    for (const entry of summary.entries) {
      expect(entry.name.trim().length).toBeGreaterThan(0);
      expect(entry.role.trim().length).toBeGreaterThan(0);
      expect(entry.unlockHint.trim().length).toBeGreaterThan(0);
      expect(entry.accentColor).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it('safely handles state.npcs === undefined and empty arrays as 0/16 (0%)', () => {
    const undefinedState = makeMinimalGameState(undefined);
    const undefinedSummary = computeNpcDirectory(undefinedState);

    expect(undefinedSummary.total).toBe(16);
    expect(undefinedSummary.arrived).toBe(0);
    expect(undefinedSummary.percent).toBe(0);
    expect(undefinedSummary.entries.every((entry) => entry.arrived === false)).toBe(true);

    const emptyState = makeMinimalGameState([]);
    const emptySummary = computeNpcDirectory(emptyState);
    expect(emptySummary.arrived).toBe(0);
    expect(emptySummary.percent).toBe(0);
  });

  it('computes partial arrivals and rounded percentage accurately across milestones', () => {
    const oneNpc = computeNpcDirectory(makeMinimalGameState([makeNpc(1, 'guide')]));
    expect(oneNpc.arrived).toBe(1);
    expect(oneNpc.percent).toBe(Math.round((1 / 16) * 100)); // 6
    expect(oneNpc.entries.find((e) => e.kind === 'guide')?.arrived).toBe(true);
    expect(oneNpc.entries.find((e) => e.kind === 'merchant')?.arrived).toBe(false);

    const threeNpcs = computeNpcDirectory(
      makeMinimalGameState([
        makeNpc(1, 'guide'),
        makeNpc(2, 'nurse'),
        makeNpc(3, 'steampunker'),
      ]),
    );
    expect(threeNpcs.arrived).toBe(3);
    expect(threeNpcs.percent).toBe(19); // Math.round(18.75)
    expect(threeNpcs.entries.filter((e) => e.arrived).map((e) => e.kind)).toEqual([
      'guide',
      'nurse',
      'steampunker',
    ]);

    const halfTown = computeNpcDirectory(
      makeMinimalGameState(
        EXPECTED_ORDER.slice(0, 8).map((kind, idx) => makeNpc(idx + 1, kind)),
      ),
    );
    expect(halfTown.arrived).toBe(8);
    expect(halfTown.percent).toBe(50);
  });

  it('deduplicates multiple NPC entities sharing the same kind', () => {
    const state = makeMinimalGameState([
      makeNpc(1, 'guide'),
      makeNpc(2, 'guide'),
      makeNpc(3, 'merchant'),
      makeNpc(4, 'merchant'),
    ]);

    const summary = computeNpcDirectory(state);
    expect(summary.arrived).toBe(2);
    expect(summary.percent).toBe(13); // Math.round(12.5)
  });

  it('reports 16/16 (100%) when all 16 town NPCs have arrived', () => {
    const allNpcs = EXPECTED_ORDER.map((kind, idx) => makeNpc(idx + 1, kind));
    const summary = computeNpcDirectory(makeMinimalGameState(allNpcs));

    expect(summary.total).toBe(16);
    expect(summary.arrived).toBe(16);
    expect(summary.percent).toBe(100);
    expect(summary.entries.every((entry) => entry.arrived === true)).toBe(true);
  });

  it('renders dark glassmorphic HTML containing all 16 NPC names, roles, unlock hints, and status pills', () => {
    const state = makeMinimalGameState([
      makeNpc(1, 'guide'),
      makeNpc(2, 'merchant'),
      makeNpc(3, 'dryad'),
      makeNpc(4, 'wizard'),
      makeNpc(5, 'tavernkeep'),
    ]);
    const summary = computeNpcDirectory(state);
    const html = renderNpcDirectoryHtml(state);

    expect(html).toContain('<style>');
    expect(html).toContain('城镇居民图鉴');
    expect(html).toContain('已入驻 5 / 16 · 31%');
    expect(html).toContain('width:31%');
    expect(html).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(html).toContain('✓ 已入住');
    expect(html).toContain('未解锁');

    for (const entry of summary.entries) {
      expect(html).toContain(`data-npc-kind="${entry.kind}"`);
      expect(html).toContain(entry.name);
      expect(html).toContain(entry.role);
      expect(html).toContain(
        entry.unlockHint.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      );
      expect(html).toContain(entry.accentColor);
    }
  });

  it('renders clean boundary badges for 0/16 empty town and 16/16 full town', () => {
    const emptyHtml = renderNpcDirectoryHtml(makeMinimalGameState(undefined));
    expect(emptyHtml).toContain('已入驻 0 / 16 · 0%');
    expect(emptyHtml).toContain('width:0%');
    expect(emptyHtml).toContain('未解锁');
    expect(emptyHtml).not.toContain('✓ 已入住');

    const fullHtml = renderNpcDirectoryHtml(
      makeMinimalGameState(
        EXPECTED_ORDER.map((kind, idx) => makeNpc(idx + 1, kind)),
      ),
    );
    expect(fullHtml).toContain('已入驻 16 / 16 · 100%');
    expect(fullHtml).toContain('width:100%');
    expect(fullHtml).toContain('✓ 已入住');
    expect(fullHtml).not.toContain('未解锁');
  });
});
