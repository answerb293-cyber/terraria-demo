import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  drawAchievementToastsOverlay,
  drawPlayerV232Overlays,
  drawWorldGoreAndEntities,
} from '../src/render/WorldEntitiesOverlayRenderer';
import { drawTerrariaPixelPlayer } from '../src/render/TerrariaHumanoidSprites';
import { spawnCritter } from '../src/systems/CritterAndLiquidDepthSystem';
import { deploySentry } from '../src/systems/ClassWeaponsAndPotionsSystem';
import { summonEventBoss } from '../src/systems/EventBossesAndWorldEventsSystem';
import { spawnEnemyGore } from '../src/render/VisualPolishAndGoreSystem';

function makeMockCtx(): CanvasRenderingContext2D {
  return {
    imageSmoothingEnabled: true,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

function makeWorld(): WorldData {
  return {
    width: 80,
    height: 40,
    seed: 2320,
    tiles: new Uint8Array(80 * 40),
    walls: new Uint8Array(80 * 40),
    light: new Float32Array(80 * 40).fill(1),
    surfaceHeights: new Int16Array(80).fill(20),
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
    coins: 250,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 40 * TILE_SIZE,
    spawnY: 18 * TILE_SIZE,
    equippedArmor: null,
    accessories: ['silk_cloak', 'terraspark_boots', 'ankh_shield', null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    appearance: {
      hairStyle: 1,
      hairColor: '#dc2626',
      skinColor: '#f6c8a8',
      eyeColor: '#1e3a8a',
      shirtColor: '#3b82f6',
      pantsColor: '#1e293b',
      shoeColor: '#5c3a21',
    },
    equipmentSlots: {
      mount: 'slime_saddle',
      minecart: 'iron_minecart',
      hook: 'grappling_hook',
      pet: 'bunny_carrot',
      lightPet: 'wisp_in_a_bottle',
    },
    dyeSlots: ['rainbow_dye', null, null, null, null],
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
    nextEntityId: 600,
    statusMessage: '',
    statusMessageTimer: 0,
    achievementToasts: [
      { id: 'timber', title: '伐木工', description: '收集木材', timer: 4.0 },
    ],
  };
}

describe('v2.32.0 Live Canvas & UI Integration', () => {
  it('renders custom player appearance, layered equipment, light pet, critters, sentries, event bosses, gore & achievement toasts cleanly', () => {
    const state = makeState();
    const ctx = makeMockCtx();

    spawnCritter(state, 'bunny', 620, 290);
    spawnCritter(state, 'firefly', 650, 260);
    deploySentry(state, 'frost_hydra_staff', 630, 290);
    summonEventBoss(state, 'pumpking');
    spawnEnemyGore(state, { kind: 'slime', x: 640, y: 280, width: 16, height: 14 }, 6);

    expect(drawTerrariaPixelPlayer(ctx, state, state.player.x, state.player.y, 12, 28, 1000)).toBe(true);
    drawPlayerV232Overlays(ctx, state.player, 1000);
    drawWorldGoreAndEntities(ctx, state, 1000);
    drawAchievementToastsOverlay(ctx, state, 1024);

    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect((ctx.fillRect as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(20);
    expect((ctx.fillText as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
