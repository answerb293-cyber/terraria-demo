import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  WallType,
  type GameState,
  type NpcKind,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { setTile } from '../src/world/WorldGen';
import { addItem } from '../src/systems/InventorySystem';
import {
  checkHouseAt,
  checkNpcPersonalCondition,
  diagnoseHousingAt,
  findAllValidHouses,
  findVacantHouse,
  getHousingSummary,
  getNpcUnlockStatus,
  isTownHouseRequired,
  isValidHouseAt,
  NPC_CONDITION_HINTS,
} from '../src/systems/HousingSystem';
import { setWall, updateNpcs } from '../src/systems/TownSystem';
import { updateExtraNpcArrivals } from '../src/systems/TownNpcExtras';
import { updateRosterNpcArrivals } from '../src/systems/TownNpcRoster';
import {
  computeNpcDirectory,
  renderNpcDirectoryHtml,
} from '../src/ui/NpcDirectory';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { createInitialSkeletron } from '../src/systems/SkeletronSystem';
import { createInitialQueenBee } from '../src/systems/QueenBeeSystem';
import { createInitialDestroyer } from '../src/systems/DestroyerSystem';

function makeWorld(width = 160, height = 60): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width).fill(groundRow);
  return {
    width,
    height,
    seed: 1500,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights,
  };
}

function makePlayer(world: WorldData): PlayerState {
  const groundTop = (world.height - 2) * TILE_SIZE;
  const spawnX = 80 * TILE_SIZE;
  const spawnY = groundTop - 28;
  return {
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
    coins: 0,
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
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 1 },
    camera: {
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 10,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function buildValidHouse(
  world: WorldData,
  tx: number,
  ty: number,
  options?: {
    lightTile?: TileType.Torch | TileType.Campfire;
    wallType?: WallType.WoodWall | WallType.DungeonWall;
    skipRoof?: boolean;
    skipDoor?: boolean;
    skipLight?: boolean;
    skipWorkbench?: boolean;
    wallCount?: number;
  },
): void {
  if (!options?.skipWorkbench) {
    setTile(world, tx, ty, TileType.Workbench);
  }
  if (!options?.skipLight) {
    setTile(world, tx + 2, ty, options?.lightTile ?? TileType.Torch);
  }
  if (!options?.skipDoor) {
    setTile(world, tx - 2, ty, TileType.DoorClosed);
  }
  if (!options?.skipRoof) {
    setTile(world, tx, ty - 3, TileType.Wood);
  }
  const targetWalls = options?.wallCount ?? 16;
  const wallType = options?.wallType ?? WallType.WoodWall;
  let placed = 0;
  for (let wy = ty - 2; wy <= ty + 1 && placed < targetWalls; wy += 1) {
    for (let wx = tx - 2; wx <= tx + 1 && placed < targetWalls; wx += 1) {
      setWall(world, wx, wy, wallType);
      placed += 1;
    }
  }
}

describe('v1.5.0 Housing validation & diagnosis', () => {
  it('validates a standard house with workbench, roof, door, torch and >= 12 wood walls', () => {
    const world = makeWorld();
    buildValidHouse(world, 80, 57);
    const result = checkHouseAt(world, 80, 57);
    expect(result.valid).toBe(true);
    expect(result.missing).toHaveLength(0);
    expect(result.wallCount).toBe(16);
    expect(isValidHouseAt(world, 80, 57)).toBe(true);
  });

  it('accepts Campfire as light source and DungeonWall as valid background walls', () => {
    const world = makeWorld();
    buildValidHouse(world, 80, 57, {
      lightTile: TileType.Campfire,
      wallType: WallType.DungeonWall,
    });
    expect(checkHouseAt(world, 80, 57).valid).toBe(true);
  });

  it('reports exact Chinese missing reasons when roof, door, light, workbench or walls are missing', () => {
    const cases: Array<{
      opts: Parameters<typeof buildValidHouse>[3];
      expected: string;
    }> = [
      { opts: { skipWorkbench: true }, expected: '缺少工作台' },
      { opts: { skipRoof: true }, expected: '屋顶' },
      { opts: { skipLight: true }, expected: '缺少光源' },
      { opts: { skipDoor: true }, expected: '缺少木门' },
      { opts: { wallCount: 8 }, expected: '背景墙不足（当前 8/12 格）' },
    ];

    for (const entry of cases) {
      const world = makeWorld();
      buildValidHouse(world, 80, 57, entry.opts);
      const res = checkHouseAt(world, 80, 57);
      expect(res.valid).toBe(false);
      expect(res.missing.some((line) => line.includes(entry.expected))).toBe(true);
    }
  });

  it('deduplicates workbenches closer than 5 tiles and distinguishes houses >= 5 tiles apart', () => {
    const state = makeState();
    buildValidHouse(state.world, 76, 57);
    // Second workbench only 3 tiles away -> same room
    setTile(state.world, 79, 57, TileType.Workbench);
    setTile(state.world, 79, 54, TileType.Wood);
    expect(findAllValidHouses(state)).toHaveLength(1);

    // Separate valid house 12 tiles away -> 2 distinct houses
    buildValidHouse(state.world, 88, 57);
    expect(findAllValidHouses(state)).toHaveLength(2);
  });

  it('diagnoseHousingAt reports ok=true with summary on valid house and ok=false with missing list on broken house', () => {
    const state = makeState();
    buildValidHouse(state.world, 80, 57, { skipDoor: true });
    const bad = diagnoseHousingAt(state, 80, 57);
    expect(bad.ok).toBe(false);
    expect(bad.message).toContain('缺少木门');

    setTile(state.world, 78, 57, TileType.DoorClosed);
    const good = diagnoseHousingAt(state, 80, 57);
    expect(good.ok).toBe(true);
    expect(good.message).toContain('合格房屋');
    expect(good.message).toContain('空房 1 间');
  });
});

describe('v1.5.0 Strict dual-condition NPC arrival (Personal Condition + Vacant House)', () => {
  it('Nurse requires BOTH maxHp > 100 AND a vacant valid house', () => {
    const state = makeState();
    const hints: string[] = [];

    // Case 1: valid house exists, but maxHp is still 100 -> Nurse must NOT arrive
    buildValidHouse(state.world, 80, 57);
    updateExtraNpcArrivals(state, { onStatusMessage: (m) => hints.push(m) });
    expect(state.npcs?.some((n) => n.kind === 'nurse')).toBe(false);

    // Case 2: maxHp > 100, but NO valid house -> Nurse must NOT arrive, emits throttled housing hint once
    const homelessState = makeState();
    homelessState.player.maxHp = 120;
    const homelessHints: string[] = [];
    updateExtraNpcArrivals(homelessState, {
      onStatusMessage: (m) => homelessHints.push(m),
    });
    updateExtraNpcArrivals(homelessState, {
      onStatusMessage: (m) => homelessHints.push(m),
    });
    expect(homelessState.npcs?.some((n) => n.kind === 'nurse')).toBe(false);
    expect(homelessHints).toHaveLength(1);
    expect(homelessHints[0]).toContain('护士');
    expect(homelessHints[0]).toContain('合格空房');

    // Case 3: maxHp > 100 AND vacant valid house -> Nurse arrives INSIDE that house
    state.player.maxHp = 120;
    updateExtraNpcArrivals(state, { onStatusMessage: (m) => hints.push(m) });
    const nurse = state.npcs?.find((n) => n.kind === 'nurse');
    expect(nurse).toBeDefined();
    expect(nurse?.homeHouseTx).toBe(80);
    expect(nurse?.homeHouseTy).toBe(57);
  });

  it('enforces 1-house-per-NPC: 2 eligible NPCs with 1 house only let 1 move in until a 2nd house is built', () => {
    const state = makeState();
    state.player.maxHp = 120; // Nurse eligible
    addItem(state.player, 'bomb', 1); // Demolitionist eligible

    buildValidHouse(state.world, 74, 57);
    updateExtraNpcArrivals(state);

    expect(state.npcs?.some((n) => n.kind === 'nurse')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'demolitionist')).toBe(false);
    expect(findVacantHouse(state)).toBeNull();
    expect(getHousingSummary(state)).toMatchObject({
      totalHouses: 1,
      occupiedHouses: 1,
      vacantHouses: 0,
    });

    // Build a second distinct house 12 tiles east
    buildValidHouse(state.world, 86, 57);
    updateExtraNpcArrivals(state);

    const demo = state.npcs?.find((n) => n.kind === 'demolitionist');
    expect(demo).toBeDefined();
    expect(demo?.homeHouseTx).toBe(86);
    expect(demo?.homeHouseTy).toBe(57);
    expect(getHousingSummary(state)).toMatchObject({
      totalHouses: 2,
      occupiedHouses: 2,
      vacantHouses: 0,
    });
  });

  it('allocates houses sequentially across Merchant + Nurse in updateNpcs', () => {
    const state = makeState();
    state.player.coins = 50; // Merchant eligible
    state.player.maxHp = 120; // Nurse eligible
    buildValidHouse(state.world, 76, 57);

    updateNpcs(state, 0.016);
    expect(state.npcs?.some((n) => n.kind === 'merchant')).toBe(true);
    expect(state.npcs?.some((n) => n.kind === 'nurse')).toBe(false);

    buildValidHouse(state.world, 88, 57);
    updateNpcs(state, 0.016);
    expect(state.npcs?.some((n) => n.kind === 'nurse')).toBe(true);
    expect(getHousingSummary(state).occupiedHouses).toBe(2);
  });

  it('blocks all 10 roster NPCs from spawning without a vacant house even when personal conditions are met', () => {
    const state = makeState();
    addItem(state.player, 'arrow', 25); // Arms Dealer
    addItem(state.player, 'fishing_rod', 1); // Angler
    addItem(state.player, 'star_staff', 1); // Wizard
    state.player.coins = 150; // Goblin Tinkerer & Dye Trader
    state.boss.defeated = true; // Tavernkeep
    state.skeletron = {
      ...createInitialSkeletron(),
      defeated: true,
      defeatedCount: 1,
    };
    state.player.equippedArmor = 'copper_armor';

    updateRosterNpcArrivals(state);
    expect(state.npcs).toHaveLength(0);

    // Building 2 houses lets exactly 2 roster NPCs move in
    buildValidHouse(state.world, 72, 57);
    buildValidHouse(state.world, 84, 57);
    updateRosterNpcArrivals(state);
    expect(state.npcs).toHaveLength(2);
    expect(findVacantHouse(state)).toBeNull();
  });
});

describe('v1.5.0 Per-NPC unique personal unlock conditions (all 16 NPCs)', () => {
  it('marks guide and old_man exempt from housing and all other 14 NPCs as house-required', () => {
    expect(isTownHouseRequired('guide')).toBe(false);
    expect(isTownHouseRequired('old_man')).toBe(false);

    const houseRequired: NpcKind[] = [
      'merchant',
      'nurse',
      'demolitionist',
      'dryad',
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
    for (const kind of houseRequired) {
      expect(isTownHouseRequired(kind)).toBe(true);
      expect(NPC_CONDITION_HINTS[kind]).toContain('合格空房');
    }
  });

  it('validates distinct personal conditions for Merchant, Nurse, Demolitionist, Dryad', () => {
    const state = makeState();
    expect(checkNpcPersonalCondition(state, 'merchant')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'nurse')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'demolitionist')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'dryad')).toBe(false);

    state.player.coins = 50;
    expect(checkNpcPersonalCondition(state, 'merchant')).toBe(true);

    state.player.maxHp = 120;
    expect(checkNpcPersonalCondition(state, 'nurse')).toBe(true);

    addItem(state.player, 'bomb', 1);
    expect(checkNpcPersonalCondition(state, 'demolitionist')).toBe(true);

    state.boss.defeated = true;
    expect(checkNpcPersonalCondition(state, 'dryad')).toBe(true);
  });

  it('validates distinct personal conditions for Clothier (Skeletron + Armor) vs Mechanic (Skeletron only)', () => {
    const state = makeState();
    state.skeletron = {
      ...createInitialSkeletron(),
      defeated: true,
      defeatedCount: 1,
    };

    expect(checkNpcPersonalCondition(state, 'mechanic')).toBe(true);
    expect(checkNpcPersonalCondition(state, 'clothier')).toBe(false);

    state.player.equippedArmor = 'iron_armor';
    expect(checkNpcPersonalCondition(state, 'clothier')).toBe(true);
  });

  it('validates distinct personal conditions for Arms Dealer, Goblin Tinkerer, Wizard, Angler, Witch Doctor, Steampunker, Dye Trader, Tavernkeep', () => {
    const state = makeState();
    expect(checkNpcPersonalCondition(state, 'arms_dealer')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'goblin_tinkerer')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'wizard')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'angler')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'witch_doctor')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'steampunker')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'dye_trader')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'tavernkeep')).toBe(false);

    addItem(state.player, 'wood_bow', 1);
    expect(checkNpcPersonalCondition(state, 'arms_dealer')).toBe(true);

    addItem(state.player, 'spark_wand', 1);
    expect(checkNpcPersonalCondition(state, 'wizard')).toBe(true);

    addItem(state.player, 'fishing_rod', 1);
    expect(checkNpcPersonalCondition(state, 'angler')).toBe(true);

    state.queenBee = {
      ...createInitialQueenBee(),
      defeated: true,
      defeatedCount: 1,
    };
    expect(checkNpcPersonalCondition(state, 'witch_doctor')).toBe(true);

    state.destroyerBoss = {
      ...createInitialDestroyer(),
      defeated: true,
      defeatedCount: 1,
    };
    expect(checkNpcPersonalCondition(state, 'steampunker')).toBe(true);

    // Tavernkeep needs boss defeated + >= 50 coins
    state.boss.defeated = true;
    expect(checkNpcPersonalCondition(state, 'tavernkeep')).toBe(false);
    expect(checkNpcPersonalCondition(state, 'goblin_tinkerer')).toBe(true);

    state.player.coins = 50;
    expect(checkNpcPersonalCondition(state, 'tavernkeep')).toBe(true);

    // Dye Trader needs (gel>=5 or mushroom>=3) + coins>=80, or coins>=120
    addItem(state.player, 'gel', 5);
    expect(checkNpcPersonalCondition(state, 'dye_trader')).toBe(false);
    state.player.coins = 80;
    expect(checkNpcPersonalCondition(state, 'dye_trader')).toBe(true);
  });
});

describe('v1.5.0 NpcDirectory 3-state housing UI & SaveSystem persistence', () => {
  it('shows ready_needs_house badge when Nurse condition is met with 0 houses, then arrived after house move-in', () => {
    const state = makeState();
    state.player.maxHp = 120;

    expect(getNpcUnlockStatus(state, 'nurse')).toBe('ready_needs_house');
    const homelessHtml = renderNpcDirectoryHtml(state);
    expect(homelessHtml).toContain('条件达标 · 缺空房');
    expect(homelessHtml).toContain('已住 0 / 共 0 间');

    buildValidHouse(state.world, 80, 57);
    updateExtraNpcArrivals(state);

    expect(getNpcUnlockStatus(state, 'nurse')).toBe('arrived');
    const summary = computeNpcDirectory(state);
    expect(summary.housing).toMatchObject({
      totalHouses: 1,
      occupiedHouses: 1,
      vacantHouses: 0,
    });
    const housedHtml = renderNpcDirectoryHtml(state);
    expect(housedHtml).toContain('✓ 已入住');
    expect(housedHtml).toContain('🏠(80,57)');
    expect(housedHtml).toContain('已住 1 / 共 1 间');
  });

  it('persists homeHouseTx and homeHouseTy through SaveSystem while loading legacy NPCs without them', () => {
    const state = makeState();
    state.player.maxHp = 120;
    buildValidHouse(state.world, 82, 57);
    updateExtraNpcArrivals(state);

    const saved = serializeGameState(state);
    const loadedState = makeState();
    expect(deserializeGameState(saved, loadedState)).toBe(true);
    const nurse = loadedState.npcs?.find((n) => n.kind === 'nurse');
    expect(nurse?.homeHouseTx).toBe(82);
    expect(nurse?.homeHouseTy).toBe(57);

    // Strip homeHouseTx/Ty to simulate a pre-v1.5.0 legacy save
    const raw = JSON.parse(saved) as {
      npcs?: Array<Record<string, unknown>>;
    };
    if (raw.npcs?.[0]) {
      delete raw.npcs[0].homeHouseTx;
      delete raw.npcs[0].homeHouseTy;
    }
    const legacyLoaded = makeState();
    expect(deserializeGameState(JSON.stringify(raw), legacyLoaded)).toBe(true);
    const legacyNurse = legacyLoaded.npcs?.find((n) => n.kind === 'nurse');
    expect(legacyNurse).toBeDefined();
    expect(legacyNurse?.homeHouseTx).toBeUndefined();
    expect(legacyNurse?.homeHouseTy).toBeUndefined();
  });
});
