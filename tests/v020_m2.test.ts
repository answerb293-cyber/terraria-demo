import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import {
  TileType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  fireBow,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  createInitialWallBoss,
  damageWallBoss,
  summonWallBoss,
  updateLavaHazard,
  updateWallBoss,
} from '../src/systems/WallBossSystem';
import { generateWorld, setTile } from '../src/world/WorldGen';

function makeWorld(
  width = 100,
  height = 60,
  underworldStartY = 40,
): WorldData {
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(10);
  return {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights,
    underworldStartY,
  };
}

function makePlayer(): PlayerState {
  const startY = 5 * TILE_SIZE;
  return {
    x: 5 * TILE_SIZE,
    y: startY,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: startY,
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
  };
}

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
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
    wallBoss: createInitialWallBoss(),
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
    wallVictoryShown: false,
    hardmodeUnlocked: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function requireWall(state: GameState) {
  if (!state.wallBoss) {
    throw new Error('wallBoss was not initialized');
  }
  return state.wallBoss;
}

function movePlayerToUnderworld(state: GameState): void {
  const underworldStartY =
    state.world.underworldStartY ?? UNDERWORLD_START_Y;
  state.player.y = (underworldStartY + 4) * TILE_SIZE;
}

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (const value of world.tiles) {
    if (value === tile) {
      count += 1;
    }
  }
  return count;
}

describe('v0.2.0-M2 underworld world generation', () => {
  const world = generateWorld(2026);

  it('marks the underworld start and fills a huge ash hellscape', () => {
    expect(world.underworldStartY).toBe(UNDERWORLD_START_Y);
    expect(world.underworldStartY).toBe(1000);
    expect(countTile(world, TileType.Ash)).toBeGreaterThan(1000);
    expect(countTile(world, TileType.Hellstone)).toBeGreaterThan(70);
    expect(countTile(world, TileType.Hellstone)).toBeGreaterThan(90);
    expect(countTile(world, TileType.ObsidianBrick)).toBeGreaterThan(0);
    expect(countTile(world, TileType.LavaTile)).toBeGreaterThan(100);
    expect(countTile(world, TileType.LavaTile)).toBeGreaterThan(150);
  });
});

describe('updateLavaHazard', () => {
  it('burns the player and reports the obsidian charm hint', () => {
    const state = makeState();
    setTile(state.world, 5, 5, TileType.LavaTile);
    let message = '';

    updateLavaHazard(state, 1 / 60, {
      onStatusMessage: (value) => {
        message = value;
      },
    });

    expect(state.player.hp).toBeLessThan(100);
    expect(state.player.invulnTimer).toBeGreaterThan(0);
    expect(message).toBe('岩浆灼伤！装备商人售卖的黑曜石护符可免疫');
  });

  it('grants complete immunity while the obsidian skull is equipped', () => {
    const state = makeState();
    setTile(state.world, 5, 5, TileType.LavaTile);
    state.player.accessories = ['obsidian_skull', null, null];

    updateLavaHazard(state, 1 / 60);

    expect(state.player.hp).toBe(100);
    expect(state.player.invulnTimer).toBe(0);
  });
});

describe('summonWallBoss', () => {
  it('refuses to summon anywhere above the underworld', () => {
    const state = makeState();
    addItem(state.player, 'voodoo_doll', 1);
    let message = '';

    const result = summonWallBoss(state, {
      onStatusMessage: (value) => {
        message = value;
      },
    });

    expect(result).toBe(false);
    expect(message).toBe('必须在最底层的地狱才能召唤血肉之墙！');
    expect(countItem(state.player, 'voodoo_doll')).toBe(1);
    expect(requireWall(state).active).toBe(false);
  });

  it('consumes a voodoo doll in hell and awakens the 1400 HP wall', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    addItem(state.player, 'voodoo_doll', 2);
    let roared = false;
    let shakeDuration = 0;
    let shakeIntensity = 0;
    let message = '';

    const result = summonWallBoss(state, {
      onBossRoar: () => {
        roared = true;
      },
      onScreenShake: (duration, intensity) => {
        shakeDuration = duration;
        shakeIntensity = intensity;
      },
      onStatusMessage: (value) => {
        message = value;
      },
    });

    const wall = requireWall(state);
    const underworldStartY =
      state.world.underworldStartY ?? UNDERWORLD_START_Y;
    expect(result).toBe(true);
    expect(countItem(state.player, 'voodoo_doll')).toBe(1);
    expect(wall.active).toBe(true);
    expect(wall.name).toBe('血肉之墙');
    expect(wall.hp).toBe(1400);
    expect(wall.maxHp).toBe(1400);
    expect(wall.damage).toBe(26);
    expect(wall.speed).toBe(82);
    expect(wall.direction).toBe(1);
    expect(wall.x).toBe(48);
    expect(wall.topY).toBe(underworldStartY * TILE_SIZE);
    expect(wall.bottomY).toBe(state.world.height * TILE_SIZE);
    expect(wall.laserTimer).toBe(1.6);
    expect(roared).toBe(true);
    expect(shakeDuration).toBe(0.8);
    expect(shakeIntensity).toBe(10);
    expect(message).toBe('血肉之墙苏醒了！快沿着地狱边退边打！');
  });
});

describe('updateWallBoss', () => {
  it('advances horizontally in its chosen direction', () => {
    const state = makeState();
    state.player.x = 20 * TILE_SIZE;
    movePlayerToUnderworld(state);
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    const startX = wall.x;

    updateWallBoss(state, 0.1);

    expect(wall.x - startX).toBeCloseTo(82 * 0.1, 5);
  });

  it('fires crimson flesh lasers once the laser timer elapses', () => {
    const state = makeState();
    state.player.x = 20 * TILE_SIZE;
    movePlayerToUnderworld(state);
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    wall.laserTimer = 0.001;

    updateWallBoss(state, 0.02);

    const lasers = state.projectiles.filter(
      (projectile) => projectile.kind === 'flesh_laser',
    );
    expect(lasers).toHaveLength(2);
    for (const laser of lasers) {
      expect(laser.fromPlayer).toBe(false);
      expect(laser.damage).toBe(20);
      expect(laser.life).toBeCloseTo(3.5);
      expect(laser.color).toBe('#ef4444');
      expect(Math.hypot(laser.vx, laser.vy)).toBeCloseTo(320, 5);
    }
    expect(wall.laserTimer).toBeGreaterThan(0.9);
  });

  it('crushes the player when the wall body touches them', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    const centerX = state.player.x + state.player.width / 2;
    wall.x = centerX;
    wall.topY = state.player.y - 100;
    wall.bottomY = state.player.y + 100;
    wall.laserTimer = 10;

    updateWallBoss(state, 0.016);

    expect(state.player.hp).toBeLessThan(100);
    expect(state.player.invulnTimer).toBeGreaterThan(0);
  });
});

describe('damageWallBoss', () => {
  it('speeds up as its health drops', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    wall.hp = 700;
    wall.invulnTimer = 0;

    expect(damageWallBoss(state, 70)).toBe(true);

    expect(wall.hp).toBe(630);
    expect(wall.speed).toBeCloseTo(82 + (1 - 630 / 1400) * 44, 5);
    expect(wall.speed).toBeGreaterThan(82);
  });

  it('unlocks hardmode, marks victory and pays 250 coins at zero HP', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    wall.hp = 20;
    wall.invulnTimer = 0;
    state.player.coins = 10;
    let victory = false;
    let message = '';

    expect(
      damageWallBoss(state, 9999, {
        onVictory: () => {
          victory = true;
        },
        onStatusMessage: (value) => {
          message = value;
        },
      }),
    ).toBe(true);

    expect(wall.hp).toBe(0);
    expect(wall.active).toBe(false);
    expect(wall.defeated).toBe(true);
    expect(wall.defeatedCount).toBe(1);
    expect(state.hardmodeUnlocked).toBe(true);
    expect(state.wallVictoryShown).toBe(true);
    expect(state.player.coins).toBe(260);
    expect(
      state.drops.some(
        (drop) => drop.itemId === 'hellstone' && drop.count === 16,
      ),
    ).toBe(true);
    expect(
      state.drops.some(
        (drop) => drop.itemId === 'healing_potion' && drop.count === 4,
      ),
    ).toBe(true);
    expect(victory).toBe(true);
    expect(message).toBe(
      '史诗通关！血肉之墙已倒下，古老的光明与黑暗之魂已释放！神圣之地与地下腐化呈 V 字席卷世界！秘银/精金已赐福！',
    );
  });
});

describe('CombatSystem wall boss integration', () => {
  it('lets a molten sword swing damage the wall', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    addItem(state.player, 'molten_sword', 1);
    state.player.selectedSlot = 0;
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    wall.x = centerX + 20;
    wall.topY = centerY - 100;
    wall.bottomY = centerY + 100;
    wall.invulnTimer = 0;

    expect(performMeleeAttack(state, centerX + 20, centerY)).toBe(true);

    expect(wall.hp).toBe(1400 - 54);
  });

  it('lets a molten bow hell arrow damage and disappear into the wall', () => {
    const state = makeState();
    movePlayerToUnderworld(state);
    addItem(state.player, 'molten_bow', 1);
    addItem(state.player, 'arrow', 5);
    state.player.selectedSlot = 0;
    expect(summonWallBoss(state, undefined, false)).toBe(true);
    const wall = requireWall(state);
    const centerX = state.player.x + state.player.width / 2;
    const centerY = state.player.y + state.player.height / 2;
    wall.x = centerX + 30;
    wall.topY = centerY - 100;
    wall.bottomY = centerY + 100;
    wall.invulnTimer = 0;

    expect(fireBow(state, centerX + 30, centerY)).toBe(true);
    expect(state.projectiles).toHaveLength(1);
    updateProjectiles(state, 0.02);

    expect(wall.hp).toBe(1400 - 46);
    expect(state.projectiles).toHaveLength(0);
  });
});
