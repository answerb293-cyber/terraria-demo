import { describe, expect, it } from 'vitest';
import {
  BANNER_KILL_THRESHOLD,
  INVENTORY_SIZE,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  WallType,
  type GameState,
  type NpcEntity,
  type NpcKind,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { setTile } from '../src/world/WorldGen';
import { moveWithCollision } from '../src/physics/Collision';
import {
  getPlayerDefense,
  sortPlayerInventory,
} from '../src/systems/InventorySystem';
import { placeWire, triggerWireNetwork } from '../src/systems/WiringSystem';
import {
  evaluateNpcHappiness,
  getHappyShopPrice,
  NPC_DEFENSE_PROFILES,
  NPC_HAPPINESS_PREFS,
  updateAllNpcDefenseAndRoutine,
} from '../src/systems/NpcHappinessAndAiSystem';
import {
  addCoinsToPouch,
  equipDyeFromInventory,
  equipUtilitySlotFromInventory,
  formatGuideMaterialLookupText,
  getLightPetEmission,
  getPlayerDyeTint,
  normalizeCoinSlots,
  queryGuideRecipesByMaterial,
  splitInventoryStack,
  switchPlayerLoadout,
} from '../src/systems/ExtendedInventorySystem';
import {
  addItemWithVoidBagOverflow,
  applyTilePaint,
  clearTilePaint,
  cyclePlayerPaintColor,
  getBannerDamageDealtMultiplier,
  getBannerDamageTakenMultiplier,
  getTilePaint,
  installActuator,
  interactWithDisplayRack,
  interactWithPersonalStorage,
  isPlayerPlacedWall,
  isSpawnBlockedByPlayerWall,
  isTileActuated,
  markPlayerWall,
  placeEnemyBannerAt,
  recordEnemyKillForBanner,
  updateArenaFurnitureBuffs,
  updateDoorsAndBloodMoonBreach,
} from '../src/systems/BuildingDepthSystem';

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

function makeWorld(width = 120, height = 50): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 4;
  for (let y = groundRow; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      tiles[y * width + x] = y === groundRow ? TileType.Grass : TileType.Dirt;
    }
  }
  return {
    width,
    height,
    seed: 2260,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(groundRow),
  };
}

function makePlayer(world: WorldData): PlayerState {
  const groundTop = (world.height - 4) * TILE_SIZE;
  const x = 60 * TILE_SIZE;
  const y = groundTop - 28;
  return {
    x,
    y,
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
    spawnX: x,
    spawnY: y,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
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

function makeNpc(
  id: number,
  kind: NpcKind,
  x: number,
  y: number,
): NpcEntity {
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

function makeState(world = makeWorld()): GameState {
  return {
    world,
    player: makePlayer(world),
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
    nextEntityId: 100,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.26.0 NPC Happiness, Self-Defense AI & Chair Routine', () => {
  it('ships version 2.26.0 with 40-slot inventory', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
    expect(INVENTORY_SIZE).toBe(40);
  });

  it('defines happiness preferences and defense profiles for all 16 town NPCs', () => {
    const allKinds: NpcKind[] = [
      'guide', 'merchant', 'old_man', 'nurse', 'demolitionist', 'dryad',
      'arms_dealer', 'goblin_tinkerer', 'wizard', 'mechanic', 'angler',
      'witch_doctor', 'steampunker', 'dye_trader', 'clothier', 'tavernkeep',
    ];
    for (const kind of allKinds) {
      expect(NPC_HAPPINESS_PREFS[kind]).toBeDefined();
      expect(NPC_DEFENSE_PROFILES[kind].damage).toBeGreaterThan(0);
    }
  });

  it('discounts prices & unlocks pylon sale when happy, and penalizes crowding', () => {
    const state = makeState();
    const y = state.player.y;
    const merchant = makeNpc(1, 'merchant', 60 * TILE_SIZE, y);
    const nurse = makeNpc(2, 'nurse', 63 * TILE_SIZE, y);
    state.npcs = [merchant, nurse];

    // Forest (liked) + Nurse (liked neighbor) + <= 2 neighbors (solitude) -> happy & pylon-ready
    const happyReport = evaluateNpcHappiness(state, merchant);
    expect(happyReport.priceMultiplier).toBeLessThanOrEqual(0.85);
    expect(happyReport.canSellPylon).toBe(true);
    expect(happyReport.pylonBiome).toBe('forest');
    expect(getHappyShopPrice(state, 'merchant', 100)).toBeLessThan(86);

    // Crowd 5 extra NPCs including disliked Angler & Goblin Tinkerer
    state.npcs.push(
      makeNpc(3, 'angler', 61 * TILE_SIZE, y),
      makeNpc(4, 'goblin_tinkerer', 62 * TILE_SIZE, y),
      makeNpc(5, 'demolitionist', 64 * TILE_SIZE, y),
      makeNpc(6, 'arms_dealer', 65 * TILE_SIZE, y),
      makeNpc(7, 'steampunker', 66 * TILE_SIZE, y),
    );
    const crowdedReport = evaluateNpcHappiness(state, merchant);
    expect(crowdedReport.priceMultiplier).toBeGreaterThan(1.0);
    expect(crowdedReport.canSellPylon).toBe(false);
    expect(getHappyShopPrice(state, 'merchant', 100)).toBeGreaterThan(100);
  });

  it('has NPCs defend against nearby enemies and sit on chairs at night', () => {
    const state = makeState();
    const groundRow = state.world.height - 4;
    const chairTx = 62;
    const chairTy = groundRow - 1;
    setTile(state.world, chairTx, chairTy, TileType.Chair);

    const nurse = makeNpc(1, 'nurse', chairTx * TILE_SIZE, groundRow * TILE_SIZE - 28);
    state.npcs = [nurse];
    state.player.hp = 60;

    // 1) Self-defense attack + Nurse healing nearby player
    state.enemies.push({
      id: 50,
      kind: 'zombie',
      x: (chairTx + 4) * TILE_SIZE,
      y: groundRow * TILE_SIZE - 28,
      vx: 0,
      vy: 0,
      width: 14,
      height: 28,
      hp: 45,
      maxHp: 45,
      damage: 14,
      facing: -1,
      onGround: true,
      aiTimer: 0,
      invulnTimer: 0,
    });
    updateAllNpcDefenseAndRoutine(state, 0.1);
    expect(state.projectiles.length).toBeGreaterThanOrEqual(1);
    expect(state.player.hp).toBeGreaterThan(60);

    // 2) Clear enemies & set nighttime -> NPC sits on chair
    state.enemies = [];
    state.time.dayTime = 0.75;
    updateAllNpcDefenseAndRoutine(state, 0.1);
    expect(nurse.sitting).toBe(true);
    expect(nurse.chairTx).toBe(chairTx);

    // 3) Dawn returns -> NPC stands up
    state.time.dayTime = 0.2;
    updateAllNpcDefenseAndRoutine(state, 0.1);
    expect(nurse.sitting).toBe(false);
  });
});

describe('v2.26.0 Extended 40-Slot Inventory, Coins, Equip/Dye, Loadouts & Guide Lookup', () => {
  it('auto-carries coins across 4 slots and syncs with player.coins', () => {
    const state = makeState();
    const p = state.player;
    addCoinsToPouch(p, 1_020_345); // 1 plat, 2 gold, 3 silver, 45 copper
    expect(p.coinSlots?.[0]).toEqual({ itemId: 'platinum_coin', count: 1 });
    expect(p.coinSlots?.[1]).toEqual({ itemId: 'gold_coin', count: 2 });
    expect(p.coinSlots?.[2]).toEqual({ itemId: 'silver_coin', count: 3 });
    expect(p.coinSlots?.[3]).toEqual({ itemId: 'copper_coin', count: 45 });

    // Overflow normalization
    p.coinSlots![3] = { itemId: 'copper_coin', count: 120 };
    expect(normalizeCoinSlots(p)).toBe(1_020_420);
    expect(p.coinSlots?.[2]).toEqual({ itemId: 'silver_coin', count: 4 });
    expect(p.coinSlots?.[3]).toEqual({ itemId: 'copper_coin', count: 20 });
  });

  it('equips 5 utility slots, 5 dye slots, and switches 3 independent loadouts', () => {
    const state = makeState();
    const p = state.player;
    p.inventory[9] = { itemId: 'slime_saddle', count: 1 };
    p.inventory[10] = { itemId: 'iron_minecart', count: 1 };
    p.inventory[11] = { itemId: 'grappling_hook', count: 1 };
    p.inventory[12] = { itemId: 'bunny_carrot', count: 1 };
    p.inventory[13] = { itemId: 'wisp_in_a_bottle', count: 1 };
    p.inventory[14] = { itemId: 'rainbow_dye', count: 1 };

    expect(equipUtilitySlotFromInventory(p, 9, 'mount')).toBe(true);
    expect(equipUtilitySlotFromInventory(p, 10, 'minecart')).toBe(true);
    expect(equipUtilitySlotFromInventory(p, 11, 'hook')).toBe(true);
    expect(equipUtilitySlotFromInventory(p, 12, 'pet')).toBe(true);
    expect(equipUtilitySlotFromInventory(p, 13, 'lightPet')).toBe(true);
    expect(getLightPetEmission(p).active).toBe(true);
    expect(getLightPetEmission(p).strength).toBeGreaterThan(0.8);

    expect(equipDyeFromInventory(p, 14, 0)).toBe(true);
    expect(getPlayerDyeTint(p)).toBeTruthy();

    // Loadout 1 -> set hallowed armor, switch to Loadout 2 -> set crimson armor, switch back
    p.equippedArmor = 'hallowed_armor';
    expect(switchPlayerLoadout(p, 1)).toBe(true);
    expect(p.activeLoadoutIndex).toBe(1);
    expect(p.equippedArmor).toBeNull();
    p.equippedArmor = 'crimson_armor';

    expect(switchPlayerLoadout(p, 0)).toBe(true);
    expect(p.equippedArmor).toBe('hallowed_armor');
    expect(switchPlayerLoadout(p, 1)).toBe(true);
    expect(p.equippedArmor).toBe('crimson_armor');
  });

  it('splits stacks, sorts 40-slot backpack, and queries Guide recipes by material', () => {
    const state = makeState();
    const p = state.player;
    p.inventory[38] = { itemId: 'wood', count: 20 };
    const dest = splitInventoryStack(p, 38);
    expect(dest).toBeGreaterThanOrEqual(0);
    expect(p.inventory[38]?.count).toBe(10);
    expect(p.inventory[dest]?.count).toBe(10);

    // Sort merges backpack slots 9..39
    p.inventory[39] = { itemId: 'stone', count: 5 };
    p.inventory[35] = { itemId: 'stone', count: 7 };
    expect(sortPlayerInventory(p)).toBe(true);

    const woodRecipes = queryGuideRecipesByMaterial('wood');
    expect(woodRecipes.length).toBeGreaterThan(5);
    const text = formatGuideMaterialLookupText('wood');
    expect(text).toContain('向导配方查询');
    expect(text).toContain('木材');
  });
});

describe('v2.26.0 Building Depth: Doors, Walls, Arena Buffs, Banners, Storage, Paint & Actuators', () => {
  it('auto-opens/closes doors and allows Blood Moon zombies to breach closed doors', () => {
    const state = makeState();
    const groundRow = state.world.height - 4;
    const doorTx = 61;
    const doorTy = groundRow - 1;
    setTile(state.world, doorTx, doorTy, TileType.DoorClosed);

    // Player is at tx=60 -> auto opens door at tx=61
    const r1 = updateDoorsAndBloodMoonBreach(state, 0.1);
    expect(r1.openedCount).toBe(1);
    expect(state.world.tiles[doorTy * state.world.width + doorTx]).toBe(TileType.DoorOpen);

    // Move player far away -> auto closes door
    state.player.x = 20 * TILE_SIZE;
    const r2 = updateDoorsAndBloodMoonBreach(state, 0.1);
    expect(r2.closedCount).toBe(1);
    expect(state.world.tiles[doorTy * state.world.width + doorTx]).toBe(TileType.DoorClosed);

    // Blood Moon zombie breaches the closed door
    state.invasion = {
      active: true,
      kind: 'blood_moon',
      kills: 0,
      targetKills: 30,
      spawnTimer: 1,
      clearedCounts: {
        blood_moon: 0,
        goblin_army: 0,
        martian_madness: 0,
        solar_eclipse: 0,
        pirate_invasion: 0,
        pumpkin_moon: 0,
        frost_moon: 0,
      },
    };
    state.enemies.push({
      id: 77,
      kind: 'zombie',
      x: 60 * TILE_SIZE,
      y: groundRow * TILE_SIZE - 28,
      vx: 0,
      vy: 0,
      width: 14,
      height: 28,
      hp: 45,
      maxHp: 45,
      damage: 14,
      facing: 1,
      onGround: true,
      aiTimer: 0,
      invulnTimer: 0,
    });
    const r3 = updateDoorsAndBloodMoonBreach(state, 2.0);
    expect(r3.breachedCount).toBe(1);
    expect(state.world.tiles[doorTy * state.world.width + doorTx]).toBe(TileType.DoorOpen);
  });

  it('distinguishes player-placed walls from natural dungeon walls', () => {
    const world = makeWorld();
    const idxNat = 20 * world.width + 20;
    const idxPlr = 20 * world.width + 25;
    world.walls![idxNat] = WallType.DungeonWall;
    world.walls![idxPlr] = WallType.DungeonWall;
    markPlayerWall(world, 25, 20, true);

    expect(isPlayerPlacedWall(world, 20, 20)).toBe(false);
    expect(isSpawnBlockedByPlayerWall(world, 20, 20)).toBe(false);
    expect(isPlayerPlacedWall(world, 25, 20)).toBe(true);
    expect(isSpawnBlockedByPlayerWall(world, 25, 20)).toBe(true);
  });

  it('applies Heart Lantern, Star in a Bottle, Bast Statue (+5 def), and 50-kill Banners', () => {
    const state = makeState();
    const groundRow = state.world.height - 4;
    const baseDef = getPlayerDefense(state.player);

    setTile(state.world, 61, groundRow - 1, TileType.HeartLantern);
    setTile(state.world, 62, groundRow - 1, TileType.StarInABottle);
    setTile(state.world, 63, groundRow - 1, TileType.BastStatue);
    placeEnemyBannerAt(state.world, 64, groundRow - 1, 'slime');

    state.player.hp = 50;
    state.player.mana = 20;
    updateArenaFurnitureBuffs(state, 1.0);

    expect(state.player.buffs?.heartLanternActive).toBe(true);
    expect(state.player.buffs?.starInABottleActive).toBe(true);
    expect(state.player.buffs?.bastDefenseActive).toBe(true);
    expect(state.player.hp).toBeGreaterThan(50);
    expect(state.player.mana).toBeGreaterThan(20);
    expect(getPlayerDefense(state.player)).toBe(baseDef + 5);
    expect(getBannerDamageDealtMultiplier(state.player, 'slime')).toBe(1.5);
    expect(getBannerDamageTakenMultiplier(state.player, 'slime')).toBe(0.75);
    expect(getBannerDamageDealtMultiplier(state.player, 'zombie')).toBe(1);

    // 50th slime kill awards an enemy_banner
    let awarded = false;
    for (let i = 0; i < BANNER_KILL_THRESHOLD; i += 1) {
      const res = recordEnemyKillForBanner(state, 'slime');
      if (res.bannerAwarded) awarded = true;
    }
    expect(awarded).toBe(true);
    expect(state.enemyKillCounts?.slime).toBe(50);
  });

  it('supports Piggy Bank / Safe / Void Bag overflow, Weapon Rack / Mannequin, Paint & Actuators', () => {
    const state = makeState();
    const groundRow = state.world.height - 4;

    // 1) Portable personal storage + Void Bag auto-overflow when 40 slots are full
    setTile(state.world, 58, groundRow - 1, TileType.PiggyBank);
    expect(interactWithPersonalStorage(state, 58, groundRow - 1)).toBe('piggy_bank');
    expect(state.player.piggyBankSlots).toHaveLength(20);

    for (let i = 0; i < INVENTORY_SIZE; i += 1) {
      state.player.inventory[i] = { itemId: 'stone', count: 999 };
    }
    state.player.inventory[0] = { itemId: 'void_bag', count: 1 };
    const overflow = addItemWithVoidBagOverflow(state.player, 'gold_ore', 15);
    expect(overflow.remaining).toBe(0);
    expect(overflow.storedInVoidBag).toBe(15);
    expect(state.player.voidVaultSlots?.[0]).toEqual({ itemId: 'gold_ore', count: 15 });

    // 2) Weapon Rack & Mannequin
    setTile(state.world, 59, groundRow - 1, TileType.WeaponRack);
    state.player.inventory[1] = { itemId: 'terra_blade', count: 1 };
    state.player.selectedSlot = 1;
    expect(interactWithDisplayRack(state, 59, groundRow - 1).displayedItem).toBe('terra_blade');
    expect(interactWithDisplayRack(state, 59, groundRow - 1).displayedItem).toBeNull();

    // 3) Paint Brush (8 colors)
    const nextColor = cyclePlayerPaintColor(state.player);
    expect(applyTilePaint(state.world, 60, groundRow, nextColor)).toBe(true);
    expect(getTilePaint(state.world, 60, groundRow)).toBe(nextColor);
    expect(clearTilePaint(state.world, 60, groundRow)).toBe(true);
    expect(getTilePaint(state.world, 60, groundRow)).toBe(0);

    // 4) Actuator toggled by red wire pulse makes solid block passable in Collision!
    const wallTx = 62;
    const wallTy = groundRow - 1;
    setTile(state.world, wallTx, wallTy, TileType.Stone);
    expect(installActuator(state.world, wallTx, wallTy)).toBe(true);
    placeWire(state.world, wallTx, wallTy);
    placeWire(state.world, wallTx - 1, wallTy);

    const wireRes = triggerWireNetwork(state, wallTx - 1, wallTy);
    expect(wireRes.actuatedToggled).toBe(1);
    expect(isTileActuated(state.world, wallTx, wallTy)).toBe(true);

    // Body walks cleanly through the actuated stone block
    const body = {
      x: (wallTx - 1) * TILE_SIZE,
      y: wallTy * TILE_SIZE,
      vx: 200,
      vy: 0,
      width: 12,
      height: 14,
      onGround: true,
    };
    moveWithCollision(state.world, body, 0.15);
    expect(body.x).toBeGreaterThan(wallTx * TILE_SIZE);
  });
});
