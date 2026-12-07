import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, RECIPES, TILE_SIZE } from '../src/constants';
import { TileType, type EnemyEntity, type GameState, type WorldData } from '../src/types';
import { getTile, setTile } from '../src/world/WorldGen';
import {
  addItem,
  canCraft,
  consumeHealingItem,
  countItem,
  craftRecipe,
  equipArmor,
  getPlayerDefense,
  isNearWorkbench,
  removeItem,
} from '../src/systems/InventorySystem';
import {
  damagePlayer,
  fireBow,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import {
  decodeTilesRLE,
  deserializeGameState,
  encodeTilesRLE,
  serializeGameState,
} from '../src/systems/SaveSystem';

function makeWorld(width = 60, height = 24): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 12345,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makeInventory(): GameState['player']['inventory'] {
  return Array.from({ length: INVENTORY_SIZE }, () => null);
}

function makeState(world: WorldData = makeWorld()): GameState {
  const groundTop = (world.height - 2) * TILE_SIZE;
  const player = {
    x: 5 * TILE_SIZE,
    y: groundTop - 28,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1 as const,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: groundTop - 28,
    equippedArmor: null,
    inventory: makeInventory(),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };

  return {
    world,
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 32,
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

function makeSlime(x: number, y: number): EnemyEntity {
  return {
    id: 100,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp: 28,
    maxHp: 28,
    damage: 8,
    facing: -1,
    onGround: true,
    aiTimer: 2,
    invulnTimer: 0,
  };
}

describe('InventorySystem', () => {
  it('stacks into existing slots before using empty slots', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[0] = { itemId: 'dirt', count: 990 };

    const remaining = addItem(player, 'dirt', 20);

    expect(remaining).toBe(0);
    expect(player.inventory[0]).toEqual({ itemId: 'dirt', count: 999 });
    expect(player.inventory[1]).toEqual({ itemId: 'dirt', count: 11 });
  });

  it('splits oversized stacks across slots and reports overflow', () => {
    const state = makeState();
    const player = state.player;
    for (let index = 0; index < player.inventory.length; index += 1) {
      player.inventory[index] = { itemId: 'stone', count: 999 };
    }

    expect(addItem(player, 'dirt', 5)).toBe(5);
    expect(countItem(player, 'dirt')).toBe(0);

    player.inventory[0] = null;
    player.inventory[1] = null;
    expect(addItem(player, 'dirt', 1005)).toBe(0);
    expect(player.inventory[0]).toEqual({ itemId: 'dirt', count: 999 });
    expect(player.inventory[1]).toEqual({ itemId: 'dirt', count: 6 });
  });

  it('removes only when the total count is sufficient', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[0] = { itemId: 'iron_ore', count: 5 };
    player.inventory[3] = { itemId: 'iron_ore', count: 3 };

    expect(removeItem(player, 'iron_ore', 9)).toBe(false);
    expect(countItem(player, 'iron_ore')).toBe(8);

    expect(removeItem(player, 'iron_ore', 7)).toBe(true);
    expect(countItem(player, 'iron_ore')).toBe(1);
  });

  it('detects a workbench only within four tiles of the player', () => {
    const near = makeState();
    setTile(near.world, 9, 21, TileType.Workbench);
    expect(isNearWorkbench(near.world, near.player)).toBe(true);

    const far = makeState();
    setTile(far.world, 20, 21, TileType.Workbench);
    expect(isNearWorkbench(far.world, far.player)).toBe(false);
  });

  it('crafts a copper sword near a workbench and consumes ingredients', () => {
    const state = makeState();
    const player = state.player;
    setTile(state.world, 6, 20, TileType.Workbench);
    addItem(player, 'copper_ore', 6);
    addItem(player, 'wood', 2);

    const recipe = RECIPES.find((entry) => entry.id === 'craft_copper_sword');
    if (!recipe) {
      throw new Error('craft_copper_sword recipe is missing');
    }

    expect(canCraft(state.world, player, recipe)).toBe(true);
    expect(craftRecipe(state.world, player, recipe)).toBe(true);
    expect(countItem(player, 'copper_sword')).toBe(1);
    expect(countItem(player, 'copper_ore')).toBe(0);
    expect(countItem(player, 'wood')).toBe(0);
  });

  it('equips armour and exposes its defense value', () => {
    const state = makeState();
    const player = state.player;
    addItem(player, 'copper_armor', 1);

    expect(getPlayerDefense(player)).toBe(0);
    expect(equipArmor(player, 0)).toBe(true);
    expect(player.equippedArmor).toBe('copper_armor');
    expect(getPlayerDefense(player)).toBe(4);
    expect(player.inventory[0]).toBeNull();
  });

  it('consumes a healing item and never wastes one at full health', () => {
    const state = makeState();
    const player = state.player;
    player.hp = 50;
    addItem(player, 'mushroom', 2);

    expect(consumeHealingItem(player, 0)).toBe(20);
    expect(player.hp).toBe(70);
    expect(countItem(player, 'mushroom')).toBe(1);

    player.hp = player.maxHp;
    expect(consumeHealingItem(player, 0)).toBe(0);
    expect(countItem(player, 'mushroom')).toBe(1);
  });
});

describe('CombatSystem', () => {
  it('melee hits a slime for sword damage and applies knockback', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[0] = { itemId: 'copper_sword', count: 1 };
    const slime = makeSlime(player.x + player.width + 8, player.y + player.height - 12);
    state.enemies.push(slime);
    let hits = 0;

    const result = performMeleeAttack(
      state,
      slime.x + slime.width / 2,
      slime.y + slime.height / 2,
      { onHit: () => { hits += 1; } },
    );

    expect(result).toBe(true);
    expect(slime.hp).toBe(28 - 17);
    expect(slime.invulnTimer).toBeCloseTo(0.22);
    expect(slime.vx).toBeGreaterThan(0);
    expect(hits).toBe(1);
    expect(player.swingTimer).toBeGreaterThan(0);
    expect(player.useCooldown).toBeGreaterThan(0);

    const hpAfterFirstHit = slime.hp;
    expect(performMeleeAttack(state, slime.x, slime.y)).toBe(false);
    expect(slime.hp).toBe(hpAfterFirstHit);
  });

  it('fireBow consumes an arrow and the projectile damages an enemy', () => {
    const state = makeState();
    const player = state.player;
    player.inventory[0] = { itemId: 'wood_bow', count: 1 };
    player.inventory[1] = { itemId: 'arrow', count: 5 };
    const slime = makeSlime(player.x + player.width + 4, player.y + 8);
    state.enemies.push(slime);
    let bowShots = 0;

    expect(
      fireBow(state, slime.x + slime.width / 2, slime.y + slime.height / 2, {
        onBow: () => { bowShots += 1; },
      }),
    ).toBe(true);

    expect(bowShots).toBe(1);
    expect(countItem(player, 'arrow')).toBe(4);
    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0].damage).toBe(20);

    updateProjectiles(state, 0.03);

    expect(state.projectiles).toHaveLength(0);
    expect(slime.hp).toBe(8);
  });

  it('reports missing arrows without firing', () => {
    const state = makeState();
    state.player.inventory[0] = { itemId: 'wood_bow', count: 1 };
    let message = '';

    expect(
      fireBow(state, state.player.x + 100, state.player.y, {
        onStatusMessage: (value) => { message = value; },
      }),
    ).toBe(false);
    expect(message).toBe('箭矢不足，请在工作台合成木箭');
    expect(state.projectiles).toHaveLength(0);
  });

  it('applies defence reduction with a minimum of one damage', () => {
    const state = makeState();
    const player = state.player;
    player.equippedArmor = 'iron_armor';

    expect(damagePlayer(state, 10, 120)).toBe(2);
    expect(player.hp).toBe(98);
    expect(player.invulnTimer).toBeCloseTo(0.85);
    expect(player.vx).toBe(120);

    player.invulnTimer = 0;
    expect(damagePlayer(state, 5, -120)).toBe(1);
    expect(player.hp).toBe(97);
  });

  it('marks the player dead at zero hp without changing the inventory', () => {
    const state = makeState();
    const player = state.player;
    player.hp = 5;
    player.equippedArmor = 'iron_armor';
    player.inventory[0] = { itemId: 'wood_sword', count: 1 };
    player.inventory[4] = { itemId: 'mushroom', count: 3 };
    const inventoryBefore = JSON.stringify(player.inventory);

    const damage = damagePlayer(state, 100, 200);

    expect(damage).toBe(92);
    expect(player.hp).toBe(0);
    expect(player.dead).toBe(true);
    expect(player.respawnTimer).toBe(3);
    expect(JSON.stringify(player.inventory)).toBe(inventoryBefore);
    expect(player.equippedArmor).toBe('iron_armor');
  });
});

describe('SaveSystem', () => {
  it('round-trips tiles through RLE encoding', () => {
    const tiles = new Uint8Array([0, 0, 0, 1, 1, 2, 2, 2, 2]);
    const rle = encodeTilesRLE(tiles);

    expect(rle).toEqual([0, 3, 1, 2, 2, 4]);
    expect(Array.from(decodeTilesRLE(rle, tiles.length))).toEqual(Array.from(tiles));
    expect(decodeTilesRLE(encodeTilesRLE(new Uint8Array(0)), 0)).toHaveLength(0);
  });

  it('restores the world, player, time and boss progress', () => {
    const state = makeState(makeWorld(20, 12));
    setTile(state.world, 3, 4, TileType.Stone);
    state.world.surfaceHeights[2] = 7;
    state.player.hp = 73;
    state.player.maxHp = 120;
    state.player.spawnX = 40;
    state.player.spawnY = 80;
    state.player.equippedArmor = 'copper_armor';
    state.player.inventory[0] = { itemId: 'iron_ore', count: 9 };
    state.player.inventory[5] = { itemId: 'wood', count: 4 };
    state.player.selectedSlot = 5;
    state.time.dayTime = 0.8;
    state.time.dayCount = 3;
    state.boss.defeated = true;
    state.boss.defeatedCount = 2;

    const json = serializeGameState(state);

    setTile(state.world, 3, 4, TileType.Air);
    state.world.surfaceHeights[2] = 1;
    state.player.hp = 1;
    state.player.inventory[0] = null;
    state.time.dayTime = 0.1;
    state.boss.defeated = false;

    const restored = makeState(makeWorld(20, 12));
    restored.enemies.push(makeSlime(0, 0));
    restored.projectiles.push({
      id: 1,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      damage: 1,
      fromPlayer: true,
      life: 1,
    });
    restored.player.miningTarget = { tx: 1, ty: 1, progress: 0.5 };

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(getTile(restored.world, 3, 4)).toBe(TileType.Stone);
    expect(restored.world.surfaceHeights[2]).toBe(7);
    expect(restored.player.hp).toBe(73);
    expect(restored.player.maxHp).toBe(120);
    expect(restored.player.spawnX).toBe(40);
    expect(restored.player.spawnY).toBe(80);
    expect(restored.player.equippedArmor).toBe('copper_armor');
    expect(restored.player.inventory[0]).toEqual({ itemId: 'iron_ore', count: 9 });
    expect(restored.player.inventory[5]).toEqual({ itemId: 'wood', count: 4 });
    expect(restored.player.selectedSlot).toBe(5);
    expect(restored.time.dayTime).toBe(0.8);
    expect(restored.time.dayCount).toBe(3);
    expect(restored.boss.defeated).toBe(true);
    expect(restored.boss.defeatedCount).toBe(2);
    expect(restored.enemies).toHaveLength(0);
    expect(restored.projectiles).toHaveLength(0);
    expect(restored.player.miningTarget).toBeNull();
  });

  it('rejects malformed save data without touching state', () => {
    const state = makeState();
    state.player.hp = 64;

    expect(deserializeGameState('{ not valid json', state)).toBe(false);
    expect(deserializeGameState(JSON.stringify({ seed: 1 }), state)).toBe(false);
    expect(state.player.hp).toBe(64);
  });
});
