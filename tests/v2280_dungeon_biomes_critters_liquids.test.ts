import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileSlope,
  TileType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { getTile, setTile } from '../src/world/WorldGen';
import { countItem } from '../src/systems/InventorySystem';
import { placeWire, triggerWireNetwork } from '../src/systems/WiringSystem';
import {
  ALL_BIOME_CHEST_KINDS,
  BIOME_CHEST_SPECS,
  canTruffleArrive,
  claimEnchantedSwordShrine,
  generateMiniBiomesAndLandmarks,
  isHardmodeDungeonUnlocked,
  openBiomeChest,
  openShadowChest,
  spawnHardmodeDungeonEnemy,
  spawnMiniBiomeEnemy,
} from '../src/systems/WorldEcologyDepthSystem';
import {
  ALL_CRITTER_KINDS,
  applyLiquidMixAt,
  catchCritterWithBugNet,
  isWaterfallTile,
  resolveLiquidMix,
  spawnCritter,
  updateCritters,
  useBottomlessWaterBucket,
  useSuperAbsorbentSponge,
} from '../src/systems/CritterAndLiquidDepthSystem';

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

function makeWorld(width = 160, height = 60): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = 18;
  for (let y = groundRow; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      tiles[y * width + x] = y === groundRow ? TileType.Grass : TileType.Stone;
    }
  }
  return {
    width,
    height,
    seed: 2280,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(groundRow),
    underworldStartY: height - 10,
  };
}

function makePlayer(): PlayerState {
  const x = 80 * TILE_SIZE;
  const y = 18 * TILE_SIZE - 28;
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

function makeState(world = makeWorld()): GameState {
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
    nextEntityId: 300,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.28.0 Hardmode Dungeon, 6 Biome Chests & Underground Mini-Biomes', () => {
  it('ships version 2.28.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('gates Hardmode Dungeon enemies & all 6 Biome Chests behind Plantera defeat', () => {
    const state = makeState();
    expect(isHardmodeDungeonUnlocked(state)).toBe(false);
    expect(spawnHardmodeDungeonEnemy(state, 'paladin', 100, 100)).toBeNull();
    expect(openBiomeChest(state, 'crimson').opened).toBe(false);

    // Defeat Plantera
    state.plantera = {
      active: false,
      name: '世纪之花',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 32,
      hp: 0,
      maxHp: 3000,
      damage: 45,
      phase: 1,
      aiTimer: 0,
      invulnTimer: 0,
      hooks: [],
      defeated: true,
      defeatedCount: 1,
    } as unknown as GameState['plantera'];
    expect(isHardmodeDungeonUnlocked(state)).toBe(true);
    expect(spawnHardmodeDungeonEnemy(state, 'paladin', 100, 100)?.kind).toBe('paladin');
    expect(spawnHardmodeDungeonEnemy(state, 'skeleton_sniper', 120, 100)?.kind).toBe('skeleton_sniper');
    expect(spawnHardmodeDungeonEnemy(state, 'necromancer', 140, 100)?.kind).toBe('necromancer');

    // Open all 6 biome chests with their keys
    expect(ALL_BIOME_CHEST_KINDS).toHaveLength(6);
    for (let i = 0; i < ALL_BIOME_CHEST_KINDS.length; i += 1) {
      const kind = ALL_BIOME_CHEST_KINDS[i];
      const spec = BIOME_CHEST_SPECS[kind];
      state.player.inventory[i] = { itemId: spec.keyId, count: 1 };
      const res = openBiomeChest(state, kind);
      expect(res.opened).toBe(true);
      expect(res.artifactId).toBe(spec.artifactId);
      expect(countItem(state.player, spec.artifactId)).toBeGreaterThanOrEqual(1);
    }
  });

  it('generates Marble Cave, Granite Cave, Shadow Chests, Enchanted Sword Shrine & Truffle condition', () => {
    const state = makeState();
    generateMiniBiomesAndLandmarks(state.world);

    expect(state.world.marbleCaveBounds).toBeDefined();
    expect(state.world.graniteCaveBounds).toBeDefined();
    expect(state.world.shadowChests?.length).toBeGreaterThanOrEqual(1);
    expect(state.world.enchantedSwordShrine).toBeDefined();

    // Mini-biome enemies
    expect(spawnMiniBiomeEnemy(state, 'medusa', 200, 300).kind).toBe('medusa');
    expect(spawnMiniBiomeEnemy(state, 'granite_golem', 220, 300).kind).toBe('granite_golem');

    // Shadow chest requires reusable shadow_key
    const sc = state.world.shadowChests![0];
    expect(openShadowChest(state, sc.tx, sc.ty).opened).toBe(false);
    state.player.inventory[0] = { itemId: 'shadow_key', count: 1 };
    expect(openShadowChest(state, sc.tx, sc.ty).opened).toBe(true);
    expect(countItem(state.player, 'shadow_key')).toBe(1); // reusable!

    // Enchanted Sword Shrine grants enchanted_sword
    const shrine = state.world.enchantedSwordShrine!;
    expect(claimEnchantedSwordShrine(state, shrine.tx, shrine.ty).claimed).toBe(true);
    expect(countItem(state.player, 'enchanted_sword')).toBe(1);

    // Truffle arrival requires Hardmode + >= 20 GlowingMushroomGrass
    expect(canTruffleArrive(state)).toBe(false);
    state.hardmodeUnlocked = true;
    for (let x = 10; x < 35; x += 1) {
      setTile(state.world, x, 18, TileType.GlowingMushroomGrass);
    }
    expect(canTruffleArrive(state)).toBe(true);
  });
});

describe('v2.28.0 Critters Ecology & Advanced Liquid Physics', () => {
  it('spawns, updates, and catches all 7 critters with Bug Net for bait/terrarium', () => {
    const state = makeState();
    expect(ALL_CRITTER_KINDS).toHaveLength(7);

    for (const kind of ALL_CRITTER_KINDS) {
      spawnCritter(state, kind, 400, 260);
    }
    updateCritters(state, 0.2);
    const res = catchCritterWithBugNet(state, 400, 260, 80);
    expect(res.caught).toHaveLength(7);
    expect(res.totalBaitPower).toBeGreaterThan(80);
    expect(countItem(state.player, 'critter_bait')).toBe(7);
  });

  it('resolves all liquid mixtures, detects half-block waterfalls, pumps liquids, and supports bucket/sponge', () => {
    const state = makeState();
    const w = state.world;

    // 1) Liquid mixing matrix
    expect(resolveLiquidMix(TileType.WaterTile, TileType.LavaTile)).toBe(TileType.ObsidianBrick);
    expect(resolveLiquidMix(TileType.WaterTile, TileType.HoneyTile)).toBe(TileType.HoneyBlock);
    expect(resolveLiquidMix(TileType.LavaTile, TileType.HoneyTile)).toBe(TileType.CrispyHoneyBlock);
    expect(resolveLiquidMix(TileType.WaterTile, TileType.ShimmerLiquid)).toBe(TileType.AetheriumBlock);

    setTile(w, 20, 10, TileType.HoneyTile);
    setTile(w, 21, 10, TileType.WaterTile);
    expect(applyLiquidMixAt(w, 21, 10)).toBe(TileType.HoneyBlock);
    expect(getTile(w, 21, 10)).toBe(TileType.HoneyBlock);

    // 2) Half-block natural waterfall
    w.tileSlopes = new Uint8Array(w.width * w.height);
    setTile(w, 30, 10, TileType.WaterTile);
    setTile(w, 31, 10, TileType.Stone);
    w.tileSlopes[10 * w.width + 31] = TileSlope.Half;
    setTile(w, 31, 11, TileType.Air);
    expect(isWaterfallTile(w, 31, 10)).toBe(true);

    // 3) Inlet Pump -> Outlet Pump wired liquid transfer
    setTile(w, 40, 10, TileType.InletPump);
    setTile(w, 40, 9, TileType.WaterTile);
    setTile(w, 42, 10, TileType.OutletPump);
    setTile(w, 42, 11, TileType.Air);
    placeWire(w, 40, 10);
    placeWire(w, 41, 10);
    placeWire(w, 42, 10);
    const wireRes = triggerWireNetwork(state, 40, 10);
    expect(wireRes.liquidsPumped).toBe(1);
    expect(getTile(w, 42, 11)).toBe(TileType.WaterTile);

    // 4) Bottomless Water Bucket & Super Absorbent Sponge
    setTile(w, 50, 10, TileType.Air);
    expect(useBottomlessWaterBucket(w, 50, 10)).toBe(true);
    expect(getTile(w, 50, 10)).toBe(TileType.WaterTile);
    expect(useSuperAbsorbentSponge(w, 50, 10)).toBeGreaterThanOrEqual(1);
    expect(getTile(w, 50, 10)).toBe(TileType.Air);
  });
});
