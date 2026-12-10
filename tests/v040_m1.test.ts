import { describe, expect, it } from 'vitest';
import {
  BGM_TRACK_LABELS,
  SoundEngine,
  selectBgmTrack,
  type BgmTrackId,
} from '../src/audio/SoundEngine';
import { INVENTORY_SIZE, TILE_SIZE, UNDERWORLD_START_Y } from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  createInitialSkeletron,
} from '../src/systems/SkeletronSystem';
import { createInitialKingSlime } from '../src/systems/KingSlimeSystem';
import { createInitialWallBoss } from '../src/systems/WallBossSystem';
import { createInitialWormBoss } from '../src/systems/WormBossSystem';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 210;
const SURFACE_Y = 60;

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(SURFACE_Y);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 404,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    walls: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
    underworldStartY: UNDERWORLD_START_Y,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: SURFACE_Y * TILE_SIZE,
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
    spawnX: 20 * TILE_SIZE,
    spawnY: SURFACE_Y * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    mountedSlime: false,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 0,
      damage: 0,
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
    kingSlime: createInitialKingSlime(),
    wormBoss: createInitialWormBoss(),
    wallBoss: createInitialWallBoss(),
    skeletron: createInitialSkeletron(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: {
      dayTime: 0.25,
      dayCount: 1,
      ambientLight: 0.9,
    },
    camera: {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function movePlayerToTile(state: GameState, tx: number, ty: number): void {
  state.player.x = tx * TILE_SIZE;
  state.player.y = ty * TILE_SIZE;
}

describe('selectBgmTrack', () => {
  it('defaults to the bright forest theme during the day', () => {
    const state = makeState();
    state.time.dayTime = 0.2;
    expect(selectBgmTrack(state)).toBe('forest_day');
  });

  it('switches to the quiet forest theme at night (dayTime >= 0.6)', () => {
    const state = makeState();
    state.time.dayTime = 0.72;
    expect(selectBgmTrack(state)).toBe('forest_night');
  });

  it('detects underground caves twelve tiles below the surface', () => {
    const state = makeState();
    movePlayerToTile(state, 30, SURFACE_Y + 12);
    expect(selectBgmTrack(state)).toBe('underground');
  });

  it('detects the corruption band by horizontal world position', () => {
    const state = makeState();
    state.world.corruptionStartX = 12;
    movePlayerToTile(state, 24, SURFACE_Y);
    expect(selectBgmTrack(state)).toBe('corruption');
  });

  it('detects the dungeon area around its entrance', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 40;
    state.world.dungeonEntranceY = 52;
    movePlayerToTile(state, 45, 56);
    expect(selectBgmTrack(state)).toBe('dungeon');
  });

  it('prioritises the underworld over the dungeon/underground layers', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 20;
    state.world.dungeonEntranceY = 52;
    movePlayerToTile(state, 20, UNDERWORLD_START_Y - 4);
    expect(selectBgmTrack(state)).toBe('underworld');
  });

  it('returns boss_epic for every boss variant regardless of location', () => {
    const variants: Array<(state: GameState) => void> = [
      (state) => {
        state.boss.active = true;
      },
      (state) => {
        if (state.wormBoss) state.wormBoss.active = true;
      },
      (state) => {
        if (state.wallBoss) state.wallBoss.active = true;
      },
      (state) => {
        if (state.kingSlime) state.kingSlime.active = true;
      },
      (state) => {
        if (state.skeletron) state.skeletron.active = true;
      },
    ];

    for (const activate of variants) {
      const state = makeState();
      // Deep in the underworld: the boss theme must still win.
      movePlayerToTile(state, 30, UNDERWORLD_START_Y);
      activate(state);
      expect(selectBgmTrack(state)).toBe('boss_epic');
    }
  });

  it('keeps a label for each of the seven themes', () => {
    const tracks: BgmTrackId[] = [
      'forest_day',
      'forest_night',
      'underground',
      'corruption',
      'dungeon',
      'underworld',
      'boss_epic',
    ];
    expect(Object.keys(BGM_TRACK_LABELS)).toEqual(expect.arrayContaining(tracks));
    for (const track of tracks) {
      expect(BGM_TRACK_LABELS[track].length).toBeGreaterThan(0);
    }
  });
});

describe('SoundEngine BGM in a Node environment', () => {
  it('tracks the selected theme without creating an AudioContext', () => {
    const sound = new SoundEngine();
    expect(() => sound.updateBgm('forest_day', 1 / 60)).not.toThrow();
    expect(sound.currentTrack).toBe('forest_day');

    expect(() => sound.updateBgm('boss_epic', 1 / 60)).not.toThrow();
    expect(sound.currentTrack).toBe('boss_epic');
  });

  it('records track changes while muted and never throws', () => {
    const sound = new SoundEngine();
    sound.setBgmMuted(true);
    expect(sound.bgmMuted).toBe(true);
    expect(() => sound.updateBgm('underworld', 0.5)).not.toThrow();
    expect(sound.currentTrack).toBe('underworld');

    expect(() => sound.setBgmMuted(false)).not.toThrow();
    expect(sound.bgmMuted).toBe(false);
  });

  it('survives unlock, splash and sort calls without Web Audio', () => {
    const sound = new SoundEngine();
    expect(() => sound.unlock()).not.toThrow();
    expect(() => sound.playSplash()).not.toThrow();
    expect(() => sound.playSort()).not.toThrow();
  });

  it('still remembers the track when SFX are globally muted', () => {
    const sound = new SoundEngine();
    sound.muted = true;
    expect(() => sound.updateBgm('corruption', 1 / 30)).not.toThrow();
    expect(sound.currentTrack).toBe('corruption');
    expect(() => sound.playSplash()).not.toThrow();
    expect(() => sound.playSort()).not.toThrow();
  });
});
