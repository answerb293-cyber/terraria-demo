import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, ITEMS, TILE_SIZE } from '../src/constants';
import {
  TileType,
  WallType,
  type EnemyEntity,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { addItem, countItem } from '../src/systems/InventorySystem';
import { setWall } from '../src/systems/TownSystem';
import { setTile } from '../src/world/WorldGen';
import {
  findRosterOfferById,
  getRosterShopOffers,
  getRosterShopTitle,
  interactWithRosterNpc,
  isRosterNpcKind,
  ROSTER_SHOP_OFFERS,
  spawnRosterNpcsForKit,
  updateRosterNpcArrivals,
  updateRosterNpcCombat,
  type RosterNpcKind,
} from '../src/systems/TownNpcRoster';

const ALL_ROSTER_KINDS: RosterNpcKind[] = [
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

function makeState(): GameState {
  const width = 120;
  const height = 40;
  const tiles = new Uint8Array(width * height);
  const surfaceHeights = new Int16Array(width).fill(30);
  for (let x = 0; x < width; x += 1) {
    tiles[30 * width + x] = TileType.Grass;
  }
  const world: WorldData = {
    width,
    height,
    seed: 90,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
  const spawnX = 60 * TILE_SIZE;
  const spawnY = 30 * TILE_SIZE - 28;
  const player: PlayerState = {
    x: spawnX,
    y: spawnY,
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
    coins: 50,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX,
    spawnY,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.25,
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
    nextEntityId: 10,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function buildValidHouse(world: WorldData, tx: number, ty: number): void {
  // Workbench + torch + door + wood roof + 16 background walls = valid house.
  setTile(world, tx, ty, TileType.Workbench);
  setTile(world, tx + 2, ty, TileType.Torch);
  setTile(world, tx - 2, ty, TileType.DoorClosed);
  setTile(world, tx, ty - 3, TileType.Wood);
  for (let wy = ty - 2; wy <= ty + 1; wy += 1) {
    for (let wx = tx - 2; wx <= tx + 1; wx += 1) {
      setWall(world, wx, wy, WallType.WoodWall);
    }
  }
}

function makeEnemy(x: number, y: number): EnemyEntity {
  return {
    id: 99,
    kind: 'slime',
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp: 50,
    maxHp: 50,
    damage: 8,
    facing: 1,
    onGround: true,
    aiTimer: 1,
    invulnTimer: 0,
  };
}

describe('v0.9.0 TownNpcRoster (10 new functional Town NPCs)', () => {
  it('spawns ZERO roster NPCs on fresh 50-coin state (preserves v020_m1 merchant test)', () => {
    const state = makeState();
    updateRosterNpcArrivals(state);
    expect(state.npcs).toHaveLength(0);
  });

  it('spawns Arms Dealer when player holds a bow or >= 20 arrows', () => {
    const state = makeState();
    addItem(state.player, 'arrow', 20);
    buildValidHouse(state.world, 60, 29);
    const messages: string[] = [];
    updateRosterNpcArrivals(state, { onStatusMessage: (m) => messages.push(m) });
    expect(state.npcs?.some((n) => n.kind === 'arms_dealer')).toBe(true);
    expect(messages.some((m) => m.includes('军火商'))).toBe(true);
  });

  it('spawns Goblin Tinkerer and Dye Trader at 120 coins, and Angler with fishing rod', () => {
    const state = makeState();
    state.player.coins = 120;
    addItem(state.player, 'fishing_rod', 1);
    buildValidHouse(state.world, 52, 29);
    buildValidHouse(state.world, 60, 29);
    buildValidHouse(state.world, 68, 29);
    updateRosterNpcArrivals(state);
    expect(state.npcs?.some((n) => n.kind === 'goblin_tinkerer')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'dye_trader')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'angler')).toBe(true);
  });

  it('spawns Mechanic and Clothier after Skeletron is defeated, and Tavernkeep after Eye', () => {
    const state = makeState();
    state.boss.defeated = true;
    state.player.coins = 50;
    state.player.equippedArmor = 'copper_armor';
    buildValidHouse(state.world, 44, 29);
    buildValidHouse(state.world, 52, 29);
    buildValidHouse(state.world, 60, 29);
    buildValidHouse(state.world, 68, 29);
    state.skeletron = {
      active: false,
      name: '骷髅王',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 1200,
      damage: 25,
      defense: 10,
      aiState: 'hover',
      aiTimer: 0,
      rotation: 0,
      invulnTimer: 0,
      hands: [
        {
          alive: false,
          side: -1,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 16,
          hp: 0,
          maxHp: 400,
          damage: 20,
          attackTimer: 0,
          slapping: false,
          invulnTimer: 0,
        },
        {
          alive: false,
          side: 1,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 16,
          hp: 0,
          maxHp: 400,
          damage: 20,
          attackTimer: 0,
          slapping: false,
          invulnTimer: 0,
        },
      ],
      defeated: true,
      defeatedCount: 1,
    };
    updateRosterNpcArrivals(state);
    expect(state.npcs?.some((n) => n.kind === 'mechanic')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'clothier')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'tavernkeep')).toBe(true);
  });

  it('spawns Witch Doctor after Queen Bee, Wizard in Hardmode, and Steampunker after a Mech Boss', () => {
    const state = makeState();
    state.hardmodeUnlocked = true;
    buildValidHouse(state.world, 52, 29);
    buildValidHouse(state.world, 60, 29);
    buildValidHouse(state.world, 68, 29);
    state.queenBee = {
      active: false,
      name: '蜂后',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 760,
      damage: 24,
      facing: 1,
      enraged: false,
      aiState: 'hover_bees',
      aiTimer: 0,
      chargeCount: 0,
      chargeDir: 1,
      shootTimer: 0,
      wingPhase: 0,
      invulnTimer: 0,
      trail: [],
      defeated: true,
      defeatedCount: 1,
    };
    state.destroyerBoss = {
      active: false,
      name: '毁灭者',
      hp: 0,
      maxHp: 2200,
      damage: 32,
      invulnTimer: 0,
      aiTimer: 0,
      segments: [],
      probes: [],
      defeated: true,
      defeatedCount: 1,
    };
    updateRosterNpcArrivals(state);
    expect(state.npcs?.some((n) => n.kind === 'wizard')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'witch_doctor')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'steampunker')).toBe(true);
  });

  it('spawnRosterNpcsForKit spawns all 10 unique NPCs without duplicates on repeated calls', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    expect(state.npcs).toHaveLength(10);
    for (const kind of ALL_ROSTER_KINDS) {
      expect(state.npcs?.some((n) => n.kind === kind)).toBe(true);
    }
    spawnRosterNpcsForKit(state);
    expect(state.npcs).toHaveLength(10);
  });

  it('Angler trades 1 bass for +45 coins and 1 wooden_crate, or opens Angler shop if no bass', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    const angler = state.npcs!.find((n) => n.kind === 'angler')!;

    addItem(state.player, 'bass', 1);
    const coinsBefore = state.player.coins ?? 0;
    const handledTrade = interactWithRosterNpc(state, angler);
    expect(handledTrade).toBe(true);
    expect(countItem(state.player, 'bass')).toBe(0);
    expect(countItem(state.player, 'wooden_crate')).toBe(1);
    expect(state.player.coins).toBe(coinsBefore + 45);
    expect(state.activeDialogue?.npcName).toBe('渔夫');
    expect(state.shopOpen).toBe(false);

    const handledShop = interactWithRosterNpc(state, angler);
    expect(handledShop).toBe(true);
    expect(state.shopOpen).toBe(true);
    expect(state.activeShopNpc).toBe('angler');
  });

  it('Wizard refills player mana to max and opens Wizard shop', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    const wizard = state.npcs!.find((n) => n.kind === 'wizard')!;
    state.player.mana = 20;
    state.player.maxMana = 100;

    const handled = interactWithRosterNpc(state, wizard);
    expect(handled).toBe(true);
    expect(state.player.mana).toBe(100);
    expect(state.shopOpen).toBe(true);
    expect(state.activeShopNpc).toBe('wizard');
  });

  it('Tavernkeep heals +30 HP with ale and opens Tavernkeep shop', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    const tavernkeep = state.npcs!.find((n) => n.kind === 'tavernkeep')!;
    state.player.hp = 55;
    state.player.maxHp = 100;

    const handled = interactWithRosterNpc(state, tavernkeep);
    expect(handled).toBe(true);
    expect(state.player.hp).toBe(85);
    expect(state.shopOpen).toBe(true);
    expect(state.activeShopNpc).toBe('tavernkeep');
  });

  it('Dye Trader triggers rainbow particles and opens Dye Trader shop', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    const dyeTrader = state.npcs!.find((n) => n.kind === 'dye_trader')!;
    const onSpawnParticle = vi.fn();

    const handled = interactWithRosterNpc(state, dyeTrader, { onSpawnParticle });
    expect(handled).toBe(true);
    expect(onSpawnParticle).toHaveBeenCalledTimes(3);
    expect(state.shopOpen).toBe(true);
    expect(state.activeShopNpc).toBe('dye_trader');
  });

  it('Arms Dealer fires fast golden bullets and Wizard casts fireballs at nearby enemies', () => {
    const state = makeState();
    spawnRosterNpcsForKit(state);
    const arms = state.npcs!.find((n) => n.kind === 'arms_dealer')!;
    const wizard = state.npcs!.find((n) => n.kind === 'wizard')!;
    state.enemies.push(makeEnemy(arms.x + 80, arms.y));

    updateRosterNpcCombat(state, arms, 0.1);
    expect(state.projectiles.some((p) => p.kind === 'arrow' && p.fromPlayer)).toBe(true);

    state.enemies.length = 0;
    state.projectiles.length = 0;
    state.enemies.push(makeEnemy(wizard.x + 80, wizard.y));
    updateRosterNpcCombat(state, wizard, 0.1);
    expect(state.projectiles.some((p) => p.kind === 'fireball' && p.fromPlayer)).toBe(true);
  });

  it('exposes valid ItemIds, unique offer IDs, and titles across all 10 roster shops', () => {
    const seenIds = new Set<string>();
    for (const kind of ALL_ROSTER_KINDS) {
      expect(isRosterNpcKind(kind)).toBe(true);
      const offers = getRosterShopOffers(kind);
      const title = getRosterShopTitle(kind);
      expect(offers).not.toBeNull();
      expect(offers!.length).toBeGreaterThanOrEqual(4);
      expect(title?.title.length).toBeGreaterThan(0);
      for (const offer of ROSTER_SHOP_OFFERS[kind]) {
        expect(ITEMS[offer.itemId]).toBeDefined();
        expect(offer.price).toBeGreaterThan(0);
        expect(seenIds.has(offer.id)).toBe(false);
        seenIds.add(offer.id);
        expect(findRosterOfferById(offer.id)).toEqual(offer);
      }
    }
    expect(isRosterNpcKind('merchant')).toBe(false);
    expect(getRosterShopOffers('merchant')).toBeNull();
  });
});
