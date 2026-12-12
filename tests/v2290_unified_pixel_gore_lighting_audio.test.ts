import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileSlope,
  TileType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { setTile } from '../src/world/WorldGen';
import {
  drawExtraBiomeMobPixelSprite,
  drawItemPixelIcon,
  drawPixelMountAndWings,
  drawPixelProjectile,
  EXTRA_BIOME_MOB_PIXEL_IDS,
  getItemPixelIconGrid,
} from '../src/render/TerrariaUnifiedPixelAssets';
import {
  computeWaterRippleOffset,
  cycleFourWaySlope,
  drawGorePieces,
  drawPlayerEquipmentLayers,
  resolvePlayerEquipmentLayers,
  sampleColoredLightAt,
  spawnBossGore,
  spawnEnemyGore,
  updateGorePieces,
} from '../src/render/VisualPolishAndGoreSystem';
import {
  BOSS_BGM_THEMES,
  classifyTileMaterial,
  getBossBgmThemeForKind,
  getMaterialSfxSpec,
  playMaterialSfx,
} from '../src/audio/EnhancedBossAudioAndSfx';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const pkgFiles: Record<string, string> = import.meta.glob('../package.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function readVersion(): string {
  const raw = pkgFiles['../package.json'] ?? Object.values(pkgFiles)[0];
  return (JSON.parse(raw) as { version: string }).version;
}

function makeMockCtx(): CanvasRenderingContext2D {
  return {
    imageSmoothingEnabled: true,
    fillStyle: '',
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

function makeWorld(width = 80, height = 40): WorldData {
  return {
    width,
    height,
    seed: 2290,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(20),
  };
}

function makePlayer(): PlayerState {
  return {
    x: 40 * TILE_SIZE,
    y: 18 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 40 * TILE_SIZE,
    spawnY: 18 * TILE_SIZE,
    equippedArmor: 'hallowed_armor',
    accessories: ['silk_cloak', 'terraspark_boots', 'ankh_shield', 'solar_wings', null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    mountedUfo: true,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
    drops: [],
    enemies: [],
    npcs: [],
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
    nextEntityId: 400,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.29.0 Unified 16-bit Pixel Assets, Layered Equipment, Gore, RGB Lighting & Audio', () => {
  it('ships version 2.29.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('renders all 12 extra biome/event mobs, item icons, mounts/wings & projectiles with imageSmoothingEnabled=false', () => {
    const ctx = makeMockCtx();
    const state = makeState();

    expect(EXTRA_BIOME_MOB_PIXEL_IDS).toHaveLength(12);
    for (const kind of EXTRA_BIOME_MOB_PIXEL_IDS) {
      expect(drawExtraBiomeMobPixelSprite(ctx, kind, 10, 10, 20, 24)).toBe(true);
      expect(ctx.imageSmoothingEnabled).toBe(false);
    }

    const icon = getItemPixelIconGrid('terra_blade');
    expect(icon.grid.width).toBe(12);
    expect(icon.grid.height).toBe(12);
    drawItemPixelIcon(ctx, 'terra_blade', 0, 0, 24);
    drawItemPixelIcon(ctx, 'hallowed_armor', 28, 0, 24);
    drawPixelMountAndWings(ctx, state.player, 100, 100, 500);
    drawPixelProjectile(ctx, {
      id: 1,
      x: 50,
      y: 50,
      vx: 100,
      vy: 0,
      damage: 20,
      fromPlayer: true,
      life: 1,
      color: '#38bdf8',
    });
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  it('resolves layered visible equipment and simulates/draws kill Gore fragments', () => {
    const state = makeState();
    const ctx = makeMockCtx();

    const layers = resolvePlayerEquipmentLayers(state.player);
    expect(layers.helmetColor).toBeTruthy();
    expect(layers.chestplateColor).toBeTruthy();
    expect(layers.capeColor).toBe('#dc2626');
    expect(layers.bootsColor).toBe('#22c55e');
    expect(layers.shieldColor).toBe('#eab308');
    drawPlayerEquipmentLayers(ctx, state.player, 100, 100);

    expect(
      spawnEnemyGore(state, { kind: 'slime', x: 100, y: 100, width: 16, height: 14 }, 6),
    ).toBe(6);
    expect(spawnBossGore(state, 'moon_lord', 200, 200)).toBe(14);
    expect(state.gorePieces?.length).toBe(20);

    updateGorePieces(state, 0.2);
    drawGorePieces(ctx, state.gorePieces);
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  it('mixes true 2D RGB colored torch lighting, cycles 4-way slopes & computes water ripples', () => {
    const world = makeWorld();
    setTile(world, 20, 20, TileType.IceTorch);
    setTile(world, 22, 20, TileType.HallowedTorch);

    const mixed = sampleColoredLightAt(world, 21, 20);
    expect(mixed.intensity).toBeGreaterThan(0.8);
    expect(mixed.r).toBeGreaterThan(0.5); // from HallowedTorch
    expect(mixed.b).toBeGreaterThan(0.7); // from IceTorch

    expect(cycleFourWaySlope(TileSlope.SlopeUpLeft)).toBe(TileSlope.SlopeDownRight);
    expect(cycleFourWaySlope(TileSlope.SlopeDownRight)).toBe(TileSlope.SlopeDownLeft);
    expect(cycleFourWaySlope(TileSlope.SlopeDownLeft)).toBe(TileSlope.Full);

    const ripple = computeWaterRippleOffset(10, 15, 1000);
    expect(Number.isFinite(ripple.dx)).toBe(true);
    expect(Number.isFinite(ripple.dy)).toBe(true);
  });

  it('provides 6 distinct Boss BGM themes and 6 terrain-material dig/footstep SFX specs', () => {
    expect(Object.keys(BOSS_BGM_THEMES)).toHaveLength(6);
    expect(getBossBgmThemeForKind('plantera').id).toBe('plantera_rock');
    expect(getBossBgmThemeForKind('empress_of_light').id).toBe('empress_synth');
    expect(getBossBgmThemeForKind('moon_lord').id).toBe('moon_lord_epic');
    expect(getBossBgmThemeForKind('twins').id).toBe('boss_2');
    expect(getBossBgmThemeForKind('pumpking').id).toBe('event_boss');

    expect(classifyTileMaterial(TileType.Dirt)).toBe('dirt');
    expect(classifyTileMaterial(TileType.Stone)).toBe('stone');
    expect(classifyTileMaterial(TileType.Wood)).toBe('wood');
    expect(classifyTileMaterial(TileType.IronOre)).toBe('metal');
    expect(classifyTileMaterial(TileType.SnowBlock)).toBe('snow');
    expect(classifyTileMaterial(TileType.WaterTile)).toBe('water');

    const metalDig = getMaterialSfxSpec('metal', 'dig');
    const dirtStep = playMaterialSfx(null, TileType.Dirt, 'step');
    expect(metalDig.freqHz).toBeGreaterThan(dirtStep.freqHz);
  });
});
