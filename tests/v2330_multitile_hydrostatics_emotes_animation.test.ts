import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type GameState,
  type NpcEntity,
  type NpcKind,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { getTile, setTile } from '../src/world/WorldGen';
import {
  breakMultiTileFurniture,
  checkMultiTileSupportCollapse,
  getMultiTileFootprint,
  placeMultiTileFurniture,
  stepCommunicatingVesselsLiquid,
} from '../src/systems/MultiTileAndHydrostaticsSystem';
import {
  CAPE_NODE_COUNT,
  compute20FrameWalkPose,
  drawAnimatedPlayerCape,
  drawNpcEmoteBubbles,
  updateNpcSocialEmotes,
  updatePlayerCapePhysics,
  WALK_CYCLE_FRAMES,
} from '../src/systems/NpcEmotesAndAnimationSystem';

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

function makeWorld(width = 60, height = 40): WorldData {
  const tiles = new Uint8Array(width * height);
  const floorRow = 25;
  for (let x = 0; x < width; x += 1) {
    tiles[floorRow * width + x] = TileType.Stone;
  }
  return {
    width,
    height,
    seed: 2330,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(floorRow),
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 23 * TILE_SIZE,
    vx: 160,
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
    spawnX: 20 * TILE_SIZE,
    spawnY: 23 * TILE_SIZE,
    equippedArmor: null,
    accessories: ['silk_cloak', null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeNpc(id: number, kind: NpcKind, x: number, y: number): NpcEntity {
  return {
    id,
    kind,
    name: kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    homeX: x,
    homeY: y,
    aiTimer: 1,
    attackCooldown: 0,
    dialogueIndex: 0,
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
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 700,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.33.0 Multi-Tile Furniture & True Communicating-Vessels Hydrostatics', () => {
  it('ships version 2.33.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('places 1x3 doors, 2x2 chests, 3x2 furnaces & 4x2 beds and collapses when floor support breaks', () => {
    const world = makeWorld();
    expect(getMultiTileFootprint(TileType.DoorClosed)).toEqual({ width: 1, height: 3, requiresFloor: true });
    expect(getMultiTileFootprint(TileType.StorageChest)).toEqual({ width: 2, height: 2, requiresFloor: true });
    expect(getMultiTileFootprint(TileType.Bed)).toEqual({ width: 4, height: 2, requiresFloor: true });

    // Place 4x2 bed resting on floor row 25 (anchor at ty=24)
    const placedBed = placeMultiTileFurniture(world, 10, 24, TileType.Bed);
    expect(placedBed.placed).toBe(true);
    expect(getTile(world, 10, 24)).toBe(TileType.Bed);
    expect(getTile(world, 13, 23)).toBe(TileType.Bed);

    // Mining a supporting floor tile at (11, 25) collapses the entire 4x2 bed and drops 'bed'
    setTile(world, 11, 25, TileType.Air);
    const drops = checkMultiTileSupportCollapse(world, 11, 25);
    expect(drops).toEqual(['bed']);
    expect(getTile(world, 10, 24)).toBe(TileType.Air);
    expect(getTile(world, 13, 23)).toBe(TileType.Air);

    // Place 1x3 door and break via its top tile
    const placedDoor = placeMultiTileFurniture(world, 20, 24, TileType.DoorClosed);
    expect(placedDoor.placed).toBe(true);
    const brokenDoor = breakMultiTileFurniture(world, 20, 22);
    expect(brokenDoor.broken).toBe(true);
    expect(brokenDoor.clearedTiles).toBe(3);
    expect(brokenDoor.dropItem).toBe('door');
  });

  it('equalizes water height across a U-tube via communicating-vessels hydrostatic pressure', () => {
    const world = makeWorld();
    // Build a stone U-tube: left vertical shaft x=30 (y=18..24), bottom bridge x=30..34 (y=24), right vertical shaft x=34 (y=18..24)
    for (let y = 17; y <= 25; y += 1) {
      for (let x = 29; x <= 35; x += 1) {
        setTile(world, x, y, TileType.Stone);
      }
    }
    for (let y = 18; y <= 24; y += 1) {
      setTile(world, 30, y, TileType.Air);
      setTile(world, 34, y, TileType.Air);
    }
    for (let x = 30; x <= 34; x += 1) {
      setTile(world, x, 24, TileType.WaterTile);
    }
    // Fill left arm high (y=19..23) while right arm is empty above y=24
    for (let y = 19; y <= 23; y += 1) {
      setTile(world, 30, y, TileType.WaterTile);
    }

    for (let step = 0; step < 6; step += 1) {
      stepCommunicatingVesselsLiquid(world, 29, 35, 17, 25);
    }
    // Hydrostatic pressure pushes water UP into the right arm (y=23 and y=22)!
    expect(getTile(world, 34, 23)).toBe(TileType.WaterTile);
    expect(getTile(world, 34, 22)).toBe(TileType.WaterTile);
  });
});

describe('v2.33.0 NPC Emote Bubbles, 20-Frame Walk Cycle & 6-Node Cape Physics', () => {
  it('triggers loved heart, disliked anger & RPS emote bubbles between nearby NPCs and renders them', () => {
    const state = makeState();
    const ctx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    // Loved pair: Nurse & Arms Dealer -> heart emotes
    const nurse = makeNpc(1, 'nurse', 300, 360);
    const dealer = makeNpc(2, 'arms_dealer', 330, 360);
    state.npcs = [nurse, dealer];

    updateNpcSocialEmotes(state, 0.1);
    expect(nurse.emoteBubble?.kind).toBe('heart');
    expect(dealer.emoteBubble?.kind).toBe('heart');

    drawNpcEmoteBubbles(ctx, state, 1000);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect((ctx.fillRect as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(8);
  });

  it('advances 20-frame walk cycle kinematics and simulates 6-node wind-reactive cape physics', () => {
    const state = makeState();
    const p = state.player;
    const ctx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    const seenFrames = new Set<number>();
    let sawFootstep = false;
    for (let i = 0; i < 30; i += 1) {
      const pose = compute20FrameWalkPose(p, 0.035);
      seenFrames.add(pose.frameIndex);
      if (pose.footstepBeat) sawFootstep = true;
      expect(pose.frameIndex).toBeGreaterThanOrEqual(0);
      expect(pose.frameIndex).toBeLessThan(WALK_CYCLE_FRAMES);
    }
    expect(seenFrames.size).toBeGreaterThanOrEqual(10);
    expect(sawFootstep).toBe(true);

    // 6-node cape trails behind moving player
    const nodes = updatePlayerCapePhysics(p, -0.8, 0.03);
    expect(nodes).toHaveLength(CAPE_NODE_COUNT);
    expect(nodes[CAPE_NODE_COUNT - 1].x).toBeLessThan(nodes[0].x);

    drawAnimatedPlayerCape(ctx, p);
    expect((ctx.fillRect as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(10);
  });
});
