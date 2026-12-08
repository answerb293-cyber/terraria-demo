import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_SIZE,
} from '../src/constants';
import type {
  EnemyEntity,
  GameState,
  PlayerState,
  WorldData,
} from '../src/types';
import {
  addItem,
  countItem,
} from '../src/systems/InventorySystem';
import {
  performMountedStomp,
  stompEnemy,
  updateEnemies,
} from '../src/systems/CombatSystem';
import {
  createInitialKingSlime,
  createInitialSlimeRain,
  damageKingSlime,
  onSlimeKilledDuringRain,
  startSlimeRain,
  summonKingSlime,
  updateKingSlime,
} from '../src/systems/KingSlimeSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';

function makeWorld(width = 120, height = 60): WorldData {
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(24);
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 800,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
    spawnY: 800,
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
    slimeRain: createInitialSlimeRain(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: {
      dayTime: 0.3,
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

function makeSlime(
  state: GameState,
  x: number,
  y: number,
  hp = 28,
): EnemyEntity {
  const slime: EnemyEntity = {
    id: state.nextEntityId,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp,
    maxHp: hp,
    damage: 8,
    facing: 1,
    onGround: true,
    aiTimer: 5,
    invulnTimer: 0,
  };
  state.nextEntityId += 1;
  state.enemies.push(slime);
  return slime;
}

describe('v0.3-M1 slime item data', () => {
  it('registers the gel, crown, saddle and royal gel items plus the crown recipe', () => {
    for (const itemId of ['gel', 'slime_crown', 'slime_saddle', 'royal_gel'] as const) {
      expect(ITEMS[itemId]).toBeDefined();
      expect(ITEMS[itemId].name.length).toBeGreaterThan(0);
    }
    expect(ITEMS.slime_crown.category).toBe('summon');
    expect(ITEMS.royal_gel.category).toBe('accessory');

    const recipe = RECIPES.find((entry) => entry.id === 'craft_slime_crown');
    expect(recipe).toBeDefined();
    expect(recipe?.result).toEqual({ itemId: 'slime_crown', count: 1 });
    expect(recipe?.ingredients).toEqual(
      expect.arrayContaining([{ itemId: 'gel', count: 15 }]),
    );
  });
});

describe('v0.3-M1 slime rain and king slime combat', () => {
  it('drops gel when an ordinary slime is killed', () => {
    const state = makeState();
    const slime = makeSlime(state, state.player.x + 4, state.player.y + 10);

    stompEnemy(state, slime, 999);

    expect(state.enemies).toHaveLength(0);
    const gelDrop = state.drops.find((drop) => drop.itemId === 'gel');
    expect(gelDrop).toBeDefined();
    expect(gelDrop?.count).toBeGreaterThanOrEqual(1);
  });

  it('summons the king after 15 slime rain kills without consuming a crown', () => {
    const state = makeState();
    addItem(state.player, 'slime_crown', 2);
    expect(startSlimeRain(state)).toBe(true);
    expect(state.slimeRain?.active).toBe(true);

    for (let kill = 0; kill < 15; kill += 1) {
      const slime = makeSlime(state, state.player.x + 8, state.player.y + 12);
      stompEnemy(state, slime, 999);
    }

    expect(state.slimeRain?.kills).toBe(15);
    expect(state.slimeRain?.bossSummoned).toBe(true);
    expect(state.kingSlime?.active).toBe(true);
    expect(countItem(state.player, 'slime_crown')).toBe(2);
  });

  it('consumes a slime crown to summon the king and rejects a second summon', () => {
    const state = makeState();
    addItem(state.player, 'slime_crown', 2);

    expect(summonKingSlime(state)).toBe(true);
    expect(state.kingSlime?.active).toBe(true);
    expect(countItem(state.player, 'slime_crown')).toBe(1);

    expect(summonKingSlime(state)).toBe(false);
    expect(state.kingSlime?.active).toBe(true);
    expect(countItem(state.player, 'slime_crown')).toBe(1);
  });

  it('damages the king, shrinks its radius and splits slimes every 12% hp', () => {
    const state = makeState();
    expect(summonKingSlime(state, undefined, false)).toBe(true);
    const king = state.kingSlime;
    if (!king) {
      throw new Error('king slime missing');
    }
    const initialRadius = king.radius;

    expect(damageKingSlime(state, 180)).toBe(true);
    expect(king.hp).toBe(180);
    expect(king.radius).toBeLessThan(initialRadius);
    expect(king.radius).toBeGreaterThanOrEqual(26);
    // 50% of the health bar is four complete 12% split thresholds.
    expect(state.enemies).toHaveLength(4);

    // Invulnerability frames prevent back-to-back damage application.
    expect(damageKingSlime(state, 50)).toBe(false);
    expect(king.hp).toBe(180);
  });

  it('marks the king defeated, ends the rain and drops the saddle and royal gel', () => {
    const state = makeState();
    expect(startSlimeRain(state)).toBe(true);
    expect(summonKingSlime(state, undefined, false)).toBe(true);
    const king = state.kingSlime;
    if (!king) {
      throw new Error('king slime missing');
    }
    king.hp = 30;

    expect(damageKingSlime(state, 120)).toBe(true);

    expect(king.active).toBe(false);
    expect(king.defeated).toBe(true);
    expect(king.defeatedCount).toBe(1);
    expect(state.slimeRain?.active).toBe(false);
    const droppedIds = state.drops.map((drop) => drop.itemId);
    expect(droppedIds).toContain('slime_saddle');
    expect(droppedIds).toContain('royal_gel');
    expect(droppedIds).toContain('gel');
  });
});

describe('v0.3-M1 king slime state machine', () => {
  it('launches a hop right after landing and enters the big jump after three hops', () => {
    const landingState = makeState();
    expect(summonKingSlime(landingState, undefined, false)).toBe(true);
    const landingKing = landingState.kingSlime;
    if (!landingKing) {
      throw new Error('king slime missing');
    }
    landingKing.aiState = 'hop';
    landingKing.onGround = true;
    landingKing.vy = 0;
    updateKingSlime(landingState, 1 / 60);
    expect(landingKing.vy).toBeLessThan(0);
    expect(landingKing.onGround).toBe(false);

    const bigJumpState = makeState();
    expect(summonKingSlime(bigJumpState, undefined, false)).toBe(true);
    const bigJumpKing = bigJumpState.kingSlime;
    if (!bigJumpKing) {
      throw new Error('king slime missing');
    }
    bigJumpKing.aiState = 'idle';
    bigJumpKing.aiTimer = 0;
    bigJumpKing.hopCount = 3;
    updateKingSlime(bigJumpState, 1 / 60);
    expect(bigJumpKing.aiState).toBe('big_jump');
    expect(bigJumpKing.hopCount).toBe(0);
    expect(bigJumpKing.vy).toBeLessThan(-400);
  });

  it('teleports out and back in when the player runs too far away', () => {
    const state = makeState();
    expect(summonKingSlime(state, undefined, false)).toBe(true);
    const king = state.kingSlime;
    if (!king) {
      throw new Error('king slime missing');
    }
    king.aiState = 'idle';
    king.aiTimer = 0;
    state.player.x = king.x + 700;

    updateKingSlime(state, 1 / 60);
    expect(king.aiState).toBe('teleport_out');

    updateKingSlime(state, 0.51);
    expect(king.aiState).toBe('teleport_in');
    expect(king.teleportAlpha).toBeLessThan(0.2);

    updateKingSlime(state, 0.46);
    expect(king.aiState).toBe('idle');
    expect(king.teleportAlpha).toBe(1);
  });
});

describe('v0.3-M1 royal gel and slime mount', () => {
  it('makes ordinary slimes harmless while royal gel is equipped', () => {
    const protectedState = makeState();
    protectedState.player.accessories = ['royal_gel', null, null];
    makeSlime(
      protectedState,
      protectedState.player.x + 2,
      protectedState.player.y + 8,
    );
    updateEnemies(protectedState, 1 / 60);
    expect(protectedState.player.hp).toBe(100);

    const exposedState = makeState();
    makeSlime(exposedState, exposedState.player.x + 2, exposedState.player.y + 8);
    updateEnemies(exposedState, 1 / 60);
    expect(exposedState.player.hp).toBeLessThan(100);
  });

  it('stomps an enemy while mounted and bounces the player upward', () => {
    const state = makeState();
    state.player.mountedSlime = true;
    state.player.onGround = false;
    state.player.vy = 200;
    const enemy = makeSlime(
      state,
      state.player.x,
      state.player.y + 20,
      100,
    );

    const result = performMountedStomp(state, 26);

    expect(result.stomped).toBe(true);
    expect(enemy.hp).toBe(74);
    expect(state.player.vy).toBeLessThan(0);
    expect(state.player.onGround).toBe(false);
    expect(state.player.invulnTimer).toBeGreaterThanOrEqual(0.25);

    state.player.mountedSlime = false;
    state.player.vy = 200;
    const idleEnemy = makeSlime(state, state.player.x, state.player.y + 20, 100);
    expect(performMountedStomp(state, 26).stomped).toBe(false);
    expect(idleEnemy.hp).toBe(100);
  });
});

describe('v0.3-M1 SaveSystem king slime persistence', () => {
  it('round-trips king slime progress and the mounted slime flag', () => {
    const state = makeState();
    if (!state.kingSlime) {
      throw new Error('king slime missing');
    }
    state.kingSlime.defeated = true;
    state.kingSlime.defeatedCount = 3;
    state.player.mountedSlime = true;

    const json = serializeGameState(state);
    const restored = makeState();
    if (!restored.kingSlime) {
      throw new Error('king slime missing');
    }
    restored.kingSlime.defeated = false;
    restored.kingSlime.defeatedCount = 0;
    restored.player.mountedSlime = false;

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.kingSlime.defeated).toBe(true);
    expect(restored.kingSlime.defeatedCount).toBe(3);
    expect(restored.player.mountedSlime).toBe(true);
    expect(restored.kingSlime.active).toBe(false);
  });

  it('falls back to safe defaults for saves written before v0.3', () => {
    const state = makeState();
    state.player.mountedSlime = true;

    const parsed = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    delete parsed.kingSlime;
    const playerRecord = parsed.player as Record<string, unknown>;
    delete playerRecord.mountedSlime;
    const legacyJson = JSON.stringify(parsed);

    const restored = makeState();
    if (!restored.kingSlime) {
      throw new Error('king slime missing');
    }
    restored.kingSlime.defeated = true;
    restored.kingSlime.defeatedCount = 9;
    restored.player.mountedSlime = true;

    expect(deserializeGameState(legacyJson, restored)).toBe(true);
    expect(restored.kingSlime.defeated).toBe(false);
    expect(restored.kingSlime.defeatedCount).toBe(0);
    expect(restored.player.mountedSlime).toBe(false);
  });
});

// Keep the rain kill hook covered independently of the stomp-based flow so a
// future combat refactor cannot silently disable the automatic boss summon.
describe('v0.3-M1 slime rain kill hook', () => {
  it('ignores kills while the rain is inactive and counts them when active', () => {
    const state = makeState();
    onSlimeKilledDuringRain(state);
    expect(state.slimeRain?.kills).toBe(0);

    startSlimeRain(state);
    onSlimeKilledDuringRain(state);
    onSlimeKilledDuringRain(state);
    expect(state.slimeRain?.kills).toBe(2);
    expect(state.kingSlime?.active).toBe(false);
  });
});
