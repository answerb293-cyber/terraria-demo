import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  WallType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { DUNGEON_X, generateWorld, getTile } from '../src/world/WorldGen';
import { createInitialNpcs, interactWithNpc } from '../src/systems/TownSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialSkeletron,
  damageSkeletronPart,
  summonSkeletron,
  updateDungeonCurse,
  updateSkeletron,
} from '../src/systems/SkeletronSystem';
import {
  damagePlayer,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { GameEngine } from '../src/core/GameEngine';

function makeWorld(width = 100, height = 70): WorldData {
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(Math.floor(height * 0.6));
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 20 * TILE_SIZE,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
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
    spawnY: 400,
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

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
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
    skeletron: createInitialSkeletron(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: {
      dayTime: 0.8,
      dayCount: 1,
      ambientLight: 0.3,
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

function summonAtNight(state: GameState): void {
  state.time.dayTime = 0.8;
  expect(summonSkeletron(state)).toBe(true);
}

describe('v0.3-M2 dungeon content registration', () => {
  it('registers the dungeon tile, five items and the cursed skull recipe', () => {
    expect(TILE_DEFS[TileType.DungeonBrick]).toBeDefined();
    expect(TILE_DEFS[TileType.DungeonBrick].solid).toBe(true);
    expect(TILE_DEFS[TileType.DungeonBrick].dropItem).toBe('dungeon_brick');

    for (const itemId of [
      'dungeon_brick',
      'bone',
      'muramasa',
      'cobalt_shield',
      'skeletron_skull',
    ] as const) {
      expect(ITEMS[itemId]).toBeDefined();
      expect(ITEMS[itemId].name.length).toBeGreaterThan(0);
    }
    expect(ITEMS.dungeon_brick.tileType).toBe(TileType.DungeonBrick);
    expect(ITEMS.muramasa.category).toBe('weapon');
    expect(ITEMS.cobalt_shield.category).toBe('accessory');
    expect(ITEMS.cobalt_shield.defense).toBe(2);
    expect(ITEMS.skeletron_skull.category).toBe('summon');

    const recipe = RECIPES.find((entry) => entry.id === 'craft_skeletron_skull');
    expect(recipe).toBeDefined();
    expect(recipe?.result).toEqual({ itemId: 'skeletron_skull', count: 1 });
    expect(recipe?.ingredients).toEqual(
      expect.arrayContaining([
        { itemId: 'bone', count: 10 },
        { itemId: 'stone', count: 10 },
      ]),
    );
  });
});

describe('v0.3-M2 deterministic dungeon generation', () => {
  it('builds the same dungeon entrance, bricks, walls and two vault chests for seed 2026', () => {
    const first = generateWorld(2026);
    const second = generateWorld(2026);

    expect(first.dungeonEntranceX).toBe(second.dungeonEntranceX);
    expect(first.dungeonEntranceY).toBe(second.dungeonEntranceY);
    expect(first.dungeonEntranceX).toBeGreaterThan(0);
    expect(first.dungeonEntranceY).toBeGreaterThan(0);

    let dungeonBricks = 0;
    let dungeonWalls = 0;
    for (let index = 0; index < first.tiles.length; index += 1) {
      if (first.tiles[index] === TileType.DungeonBrick) {
        dungeonBricks += 1;
      }
      if (first.walls?.[index] === WallType.DungeonWall) {
        dungeonWalls += 1;
      }
    }
    expect(dungeonBricks).toBeGreaterThan(0);
    expect(dungeonWalls).toBeGreaterThan(0);

    const chests = first.chests ?? [];
    const muramasaChests = chests.filter((chest) =>
      chest.items.some((item) => item.itemId === 'muramasa'),
    );
    const shieldChests = chests.filter((chest) =>
      chest.items.some((item) => item.itemId === 'cobalt_shield'),
    );
    expect(muramasaChests).toHaveLength(1);
    expect(shieldChests).toHaveLength(1);
    expect(muramasaChests[0]).not.toBe(shieldChests[0]);
  });

  it('builds a wide surface hall with open side doorways and a solid old-man floor', () => {
    const world = generateWorld(2026);
    const entranceY = world.dungeonEntranceY;
    if (entranceY === undefined) {
      throw new Error('dungeon entrance missing');
    }
    const left = DUNGEON_X - 14;
    const right = DUNGEON_X + 14;
    expect(right - left + 1).toBeGreaterThanOrEqual(25);

    for (let y = entranceY - 4; y <= entranceY - 1; y += 1) {
      for (const x of [left, left + 1, right - 1, right]) {
        expect(getTile(world, x, y)).toBe(TileType.Air);
      }
    }

    // The left/centre hall floor is continuous brick for the old man.
    for (let x = DUNGEON_X - 12; x <= DUNGEON_X + 4; x += 1) {
      expect(getTile(world, x, entranceY)).toBe(TileType.DungeonBrick);
    }
  });

  it('carves a four-tile entrance shaft with walkable platforms into the dungeon', () => {
    const world = generateWorld(2026);
    const entranceY = world.dungeonEntranceY;
    if (entranceY === undefined) {
      throw new Error('dungeon entrance missing');
    }
    for (let x = DUNGEON_X + 6; x <= DUNGEON_X + 9; x += 1) {
      expect(getTile(world, x, entranceY)).toBe(TileType.Platform);
      expect(getTile(world, x, entranceY + 1)).toBe(TileType.Air);
    }

    // Platform layers continue every four tiles down the open shaft.
    expect(getTile(world, DUNGEON_X + 7, entranceY + 4)).toBe(
      TileType.Platform,
    );
    expect(getTile(world, DUNGEON_X + 7, entranceY + 8)).toBe(
      TileType.Platform,
    );
    expect(getTile(world, DUNGEON_X + 7, entranceY + 12)).toBe(
      TileType.Platform,
    );
    expect(getTile(world, DUNGEON_X + 7, entranceY + 16)).toBe(
      TileType.Platform,
    );
    expect(getTile(world, DUNGEON_X + 7, entranceY + 28)).toBe(
      TileType.Platform,
    );
    // The shaft opens into the lower corridor underneath the last platform.
    expect(getTile(world, DUNGEON_X + 7, entranceY + 29)).toBe(TileType.Air);
  });
});

describe('v0.3-M2 old man and Skeletron summoning', () => {
  it('places the old man at the dungeon entrance and gates the night summon', () => {
    const world = generateWorld(2026);
    const npcs = createInitialNpcs(world, 200, 800);
    const oldMan = npcs.find((npc) => npc.kind === 'old_man');
    expect(oldMan).toBeDefined();
    if (!oldMan) {
      throw new Error('old man missing');
    }
    expect(oldMan.y).toBe((world.dungeonEntranceY ?? 0) * TILE_SIZE - oldMan.height);
    expect(
      Math.floor((oldMan.x + oldMan.width / 2) / TILE_SIZE),
    ).toBe((world.dungeonEntranceX ?? 0) - 2);

    const state = makeState(world);
    state.npcs = npcs;
    state.time.dayTime = 0.3;
    const targetX = oldMan.x + oldMan.width / 2;
    const targetY = oldMan.y + oldMan.height / 2;

    const dayResult = interactWithNpc(state, targetX, targetY);
    expect(dayResult?.kind).toBe('old_man');
    expect(state.activeDialogue?.text).toContain('夜晚');
    expect(state.skeletron?.active).toBe(false);

    state.time.dayTime = 0.8;
    const nightResult = interactWithNpc(state, targetX, targetY);
    expect(nightResult?.kind).toBe('old_man');
    expect(state.skeletron?.active).toBe(true);
    expect(state.skeletron?.hands).toHaveLength(2);
    expect(state.skeletron?.hands.every((hand) => hand.alive)).toBe(true);
  });

  it('spawns the old man on solid surface brick without triggering the curse', () => {
    const world = generateWorld(2026);
    const npcs = createInitialNpcs(world, 200, 800);
    const oldMan = npcs.find((npc) => npc.kind === 'old_man');
    if (!oldMan) {
      throw new Error('old man missing');
    }
    const entranceY = world.dungeonEntranceY ?? 0;
    const footTx = Math.floor((oldMan.x + oldMan.width / 2) / TILE_SIZE);
    expect(oldMan.y).toBe(entranceY * TILE_SIZE - oldMan.height);
    expect(getTile(world, footTx, entranceY)).toBe(TileType.DungeonBrick);
    expect(getTile(world, footTx, entranceY - 1)).toBe(TileType.Air);

    const state = makeState(world);
    state.npcs = npcs;
    state.player.x = oldMan.x;
    state.player.y = oldMan.y;
    state.player.invulnTimer = 0;
    state.dungeonGuardianCooldown = 0;
    const hp = state.player.hp;

    updateDungeonCurse(state, 0.1);
    expect(state.player.hp).toBe(hp);
    expect(state.camera.shakeTimer).toBe(0);
    expect(state.statusMessage).toBe('');
  });

  it('rejects a daytime item summon and consumes the cursed skull at night', () => {
    const state = makeState();
    addItem(state.player, 'skeletron_skull', 2);
    state.time.dayTime = 0.3;
    expect(summonSkeletron(state, undefined, { consumeItem: true })).toBe(false);
    expect(countItem(state.player, 'skeletron_skull')).toBe(2);
    expect(state.skeletron?.active).toBe(false);

    state.time.dayTime = 0.8;
    expect(summonSkeletron(state, undefined, { consumeItem: true })).toBe(true);
    expect(countItem(state.player, 'skeletron_skull')).toBe(1);
    expect(state.skeletron?.active).toBe(true);
    expect(state.skeletron?.hp).toBe(620);
    expect(state.skeletron?.hands[0].alive).toBe(true);
    expect(state.skeletron?.hands[1].alive).toBe(true);
  });
});

describe('v0.3-M2 Skeletron defense and defeat rewards', () => {
  it('breaks each hand and lowers head defense from 12 to 7 to 2', () => {
    const state = makeState();
    summonAtNight(state);
    const skeletron = state.skeletron;
    if (!skeletron) {
      throw new Error('skeletron missing');
    }
    expect(skeletron.defense).toBe(12);

    skeletron.hands[0].hp = 10;
    expect(damageSkeletronPart(state, 'left', 100)).toBe(true);
    expect(skeletron.hands[0].alive).toBe(false);
    expect(skeletron.defense).toBe(7);

    skeletron.hands[1].hp = 10;
    expect(damageSkeletronPart(state, 'right', 100)).toBe(true);
    expect(skeletron.hands[1].alive).toBe(false);
    expect(skeletron.defense).toBe(2);
  });

  it('reduces head damage by defense and grants coins, bone and the first Muramasa', () => {
    const state = makeState();
    summonAtNight(state);
    const skeletron = state.skeletron;
    if (!skeletron) {
      throw new Error('skeletron missing');
    }

    const initialHp = skeletron.hp;
    expect(damageSkeletronPart(state, 'head', 50)).toBe(true);
    expect(skeletron.hp).toBe(initialHp - (50 - 12));

    skeletron.hp = 5;
    skeletron.invulnTimer = 0;
    expect(damageSkeletronPart(state, 'head', 100)).toBe(true);
    expect(skeletron.active).toBe(false);
    expect(skeletron.defeated).toBe(true);
    expect(skeletron.defeatedCount).toBe(1);
    expect(state.player.coins).toBe(180);

    const droppedIds = state.drops.map((drop) => drop.itemId);
    expect(droppedIds).toContain('bone');
    expect(droppedIds).toContain('muramasa');
    expect(
      state.drops.find((drop) => drop.itemId === 'muramasa')?.count,
    ).toBe(1);
  });
});

describe('v0.3-M2 Skeletron AI and dungeon curse', () => {
  it('alternates between hover and spin, then enrages with 999 damage in daylight', () => {
    const state = makeState();
    summonAtNight(state);
    const skeletron = state.skeletron;
    if (!skeletron) {
      throw new Error('skeletron missing');
    }

    skeletron.aiState = 'hover';
    skeletron.aiTimer = 0.001;
    updateSkeletron(state, 0.01);
    expect(skeletron.aiState).toBe('spin');

    skeletron.aiTimer = 0.001;
    updateSkeletron(state, 0.01);
    expect(skeletron.aiState).toBe('hover');

    state.time.dayTime = 0.3;
    updateSkeletron(state, 1 / 60);
    expect(skeletron.aiState).toBe('enrage');
    expect(skeletron.damage).toBeGreaterThanOrEqual(999);
  });

  it('curses deep dungeon explorers until Skeletron is defeated', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 10;
    state.world.dungeonEntranceY = 20;
    state.player.x = 10 * TILE_SIZE;
    state.player.y = (20 + 15) * TILE_SIZE;
    state.player.invulnTimer = 0;
    state.dungeonGuardianCooldown = 0;

    updateDungeonCurse(state, 0.1);
    const cursedHp = state.player.hp;
    expect(cursedHp).toBeLessThan(100);

    if (!state.skeletron) {
      throw new Error('skeletron missing');
    }
    state.skeletron.defeated = true;
    state.player.invulnTimer = 0;
    state.dungeonGuardianCooldown = 0;
    updateDungeonCurse(state, 0.1);
    expect(state.player.hp).toBe(cursedHp);
  });

  it('never curses the surface hall, shallow entrance or old man area', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 10;
    state.world.dungeonEntranceY = 20;
    state.player.x = (10 - 2) * TILE_SIZE;
    state.player.invulnTimer = 0;
    const hp = state.player.hp;

    // Surface row just above the temple floor.
    state.player.y = (20 - 1) * TILE_SIZE;
    state.dungeonGuardianCooldown = 0;
    updateDungeonCurse(state, 0.1);
    expect(state.player.hp).toBe(hp);
    expect(state.camera.shakeTimer).toBe(0);
    expect(state.statusMessage).toBe('');

    // Two rows above the curse threshold (entranceY + 14).
    state.player.y = (20 + 13) * TILE_SIZE;
    state.dungeonGuardianCooldown = 0;
    updateDungeonCurse(state, 0.1);
    expect(state.player.hp).toBe(hp);
  });
});

describe('v0.3-M2 cobalt shield and mounted stomp', () => {
  it('grants +2 defense and full horizontal knockback immunity', () => {
    const exposed = makeState();
    exposed.player.equippedArmor = 'iron_armor';
    exposed.player.invulnTimer = 0;
    expect(damagePlayer(exposed, 20, 300)).toBe(12);
    expect(exposed.player.vx).toBe(300);

    const shielded = makeState();
    shielded.player.equippedArmor = 'iron_armor';
    shielded.player.accessories = ['cobalt_shield', null, null];
    shielded.player.invulnTimer = 0;
    expect(damagePlayer(shielded, 20, 300)).toBe(10);
    expect(shielded.player.vx).toBe(0);
  });

  it('damages Skeletron head and bounces the player on a mounted stomp', () => {
    const state = makeState();
    summonAtNight(state);
    const skeletron = state.skeletron;
    if (!skeletron) {
      throw new Error('skeletron missing');
    }
    state.player.mountedSlime = true;
    state.player.dead = false;
    state.player.vy = 200;
    state.player.x = 100;
    state.player.y = 100;
    skeletron.x = 106;
    skeletron.y = 120;
    skeletron.invulnTimer = 0;

    type StompHost = {
      state: GameState;
      combatCallbacks: Record<string, never>;
      buildBossCallbacks: () => Record<string, never>;
      spawnParticles: (...args: unknown[]) => void;
      addFloatingText: (...args: unknown[]) => void;
    };
    const stompMethod = (
      GameEngine.prototype as unknown as {
        updateSlimeMountStomp(this: StompHost): void;
      }
    ).updateSlimeMountStomp;
    stompMethod.call({
      state,
      combatCallbacks: {},
      buildBossCallbacks: () => ({}),
      spawnParticles: () => undefined,
      addFloatingText: () => undefined,
    });

    expect(skeletron.hp).toBe(620 - (26 - 12));
    expect(state.player.vy).toBe(-420);
    expect(state.player.onGround).toBe(false);
  });
});

describe('v0.3-M2 save compatibility', () => {
  it('persists the dungeon entrance and Skeletron defeat counters', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 12;
    state.world.dungeonEntranceY = 34;
    if (!state.skeletron) {
      throw new Error('skeletron missing');
    }
    state.skeletron.defeated = true;
    state.skeletron.defeatedCount = 2;

    const json = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.dungeonEntranceX).toBe(12);
    expect(restored.world.dungeonEntranceY).toBe(34);
    expect(restored.skeletron?.defeated).toBe(true);
    expect(restored.skeletron?.defeatedCount).toBe(2);
    expect(restored.skeletron?.active).toBe(false);
  });

  it('falls back to safe defaults for saves that predate the dungeon', () => {
    const state = makeState();
    state.world.dungeonEntranceX = 12;
    state.world.dungeonEntranceY = 34;
    if (!state.skeletron) {
      throw new Error('skeletron missing');
    }
    state.skeletron.defeated = true;
    state.skeletron.defeatedCount = 2;

    const parsed = JSON.parse(serializeGameState(state)) as Record<string, unknown>;
    delete parsed.dungeonEntranceX;
    delete parsed.dungeonEntranceY;
    delete parsed.skeletron;

    const restored = makeState();
    restored.world.dungeonEntranceX = 1;
    restored.world.dungeonEntranceY = 1;
    if (!restored.skeletron) {
      throw new Error('skeletron missing');
    }
    restored.skeletron.defeated = true;
    restored.skeletron.defeatedCount = 9;

    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(restored.world.dungeonEntranceX).toBeUndefined();
    expect(restored.world.dungeonEntranceY).toBeUndefined();
    expect(restored.skeletron?.defeated).toBe(false);
    expect(restored.skeletron?.defeatedCount).toBe(0);
  });
});

describe('v0.3-M2 combat targeting', () => {
  it('lets melee strikes hit both the Skeletron head and an alive hand', () => {
    const headState = makeState();
    summonAtNight(headState);
    const headSkeletron = headState.skeletron;
    if (!headSkeletron) {
      throw new Error('skeletron missing');
    }
    for (const hand of headSkeletron.hands) {
      hand.x = headSkeletron.x + 400;
      hand.y = headSkeletron.y + 400;
    }
    const headCenterX = headState.player.x + headState.player.width / 2;
    const headCenterY = headState.player.y + headState.player.height / 2;
    headSkeletron.x = headCenterX + 20;
    headSkeletron.y = headCenterY;
    headState.player.inventory[0] = { itemId: 'muramasa', count: 1 };
    headState.player.selectedSlot = 0;
    headState.player.useCooldown = 0;
    headState.player.swingTimer = 0;
    const headHp = headSkeletron.hp;
    expect(
      performMeleeAttack(headState, headSkeletron.x, headSkeletron.y),
    ).toBe(true);
    expect(headSkeletron.hp).toBe(headHp - (24 - 12));

    const handState = makeState();
    summonAtNight(handState);
    const handSkeletron = handState.skeletron;
    if (!handSkeletron) {
      throw new Error('skeletron missing');
    }
    handSkeletron.x = handState.player.x + 500;
    handSkeletron.y = handState.player.y + 300;
    const handCenterX = handState.player.x + handState.player.width / 2;
    const handCenterY = handState.player.y + handState.player.height / 2;
    handSkeletron.hands[0].x = handCenterX + 20;
    handSkeletron.hands[0].y = handCenterY;
    handSkeletron.hands[1].x = handSkeletron.x + 400;
    handSkeletron.hands[1].y = handSkeletron.y + 400;
    handState.player.inventory[0] = { itemId: 'muramasa', count: 1 };
    handState.player.selectedSlot = 0;
    handState.player.useCooldown = 0;
    handState.player.swingTimer = 0;
    const handHp = handSkeletron.hands[0].hp;
    expect(
      performMeleeAttack(
        handState,
        handSkeletron.hands[0].x,
        handSkeletron.hands[0].y,
      ),
    ).toBe(true);
    expect(handSkeletron.hands[0].hp).toBe(handHp - 24);
  });

  it('lets projectiles hit a Skeletron hand and the head', () => {
    const handState = makeState();
    summonAtNight(handState);
    const handSkeletron = handState.skeletron;
    if (!handSkeletron) {
      throw new Error('skeletron missing');
    }
    handSkeletron.x = 900;
    handSkeletron.y = 300;
    handSkeletron.hands[0].x = 300;
    handSkeletron.hands[0].y = 300;
    handSkeletron.hands[1].x = 900;
    handSkeletron.hands[1].y = 500;
    const handHp = handSkeletron.hands[0].hp;
    handState.projectiles.push({
      id: 1,
      x: 300,
      y: 300,
      vx: 0,
      vy: 0,
      damage: 30,
      fromPlayer: true,
      life: 1,
      kind: 'arrow',
    });
    updateProjectiles(handState, 1 / 60);
    expect(handState.projectiles).toHaveLength(0);
    expect(handSkeletron.hands[0].hp).toBe(handHp - 30);

    const headState = makeState();
    summonAtNight(headState);
    const headSkeletron = headState.skeletron;
    if (!headSkeletron) {
      throw new Error('skeletron missing');
    }
    headSkeletron.x = 300;
    headSkeletron.y = 300;
    for (const hand of headSkeletron.hands) {
      hand.x = 900;
      hand.y = 500;
    }
    const headHp = headSkeletron.hp;
    headState.projectiles.push({
      id: 2,
      x: 300,
      y: 300,
      vx: 0,
      vy: 0,
      damage: 30,
      fromPlayer: true,
      life: 1,
      kind: 'arrow',
    });
    updateProjectiles(headState, 1 / 60);
    expect(headState.projectiles).toHaveLength(0);
    expect(headSkeletron.hp).toBe(headHp - (30 - 12));
  });
});
