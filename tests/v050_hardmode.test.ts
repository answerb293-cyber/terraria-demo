import { describe, expect, it } from 'vitest';
import { selectBgmTrack } from '../src/audio/SoundEngine';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import {
  MAX_WING_FLIGHT_TIME,
  applyWingFlightStep,
  performMeleeAttack,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import { deserializeGameState, serializeGameState } from '../src/systems/SaveSystem';
import { createInitialTwinsBoss, damageTwinEye, summonTwinsBoss, updateTwinsBoss } from '../src/systems/TwinsBossSystem';
import { createInitialWallBoss, damageWallBoss, summonWallBoss } from '../src/systems/WallBossSystem';
import { TileType, type GameState, type PlayerState, type WorldData } from '../src/types';
import { blessWorldWithHardmodeOres, generateWorld } from '../src/world/WorldGen';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 320,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 320,
    spawnY: 400,
    equippedArmor: null,
    accessories: [null, null, null],
    doubleJumpAvailable: false,
    wingFlightTime: MAX_WING_FLIGHT_TIME,
    isGliding: false,
    regenAccumulator: 0,
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.2,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(world?: WorldData): GameState {
  const w = world ?? generateWorld(2026);
  return {
    world: w,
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
    wallBoss: createInitialWallBoss(),
    twinsBoss: createInitialTwinsBoss(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.72, dayCount: 3, ambientLight: 0.2 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    hardmodeUnlocked: false,
    hardmodeOresBlessed: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v0.5.0 Hardmode: Ores, Angel Wings & The Twins', () => {
  it('registers all 10 Hardmode items, 2 ore tiles, and 6 recipes', () => {
    expect(TILE_DEFS[TileType.MythrilOre].minPickaxePower).toBe(4);
    expect(TILE_DEFS[TileType.AdamantiteOre].minPickaxePower).toBe(5);

    const expectedItems = [
      'mythril_ore',
      'adamantite_ore',
      'mythril_pickaxe',
      'mythril_sword',
      'adamantite_armor',
      'soul_of_flight',
      'angel_wings',
      'mechanical_eye',
      'hallowed_bar',
      'excalibur',
    ] as const;
    for (const id of expectedItems) {
      expect(ITEMS[id]).toBeDefined();
    }
    expect(ITEMS.adamantite_armor.defense).toBeGreaterThan(ITEMS.molten_armor.defense ?? 0);

    const recipeIds = new Set(RECIPES.map((r) => r.id));
    for (const rid of [
      'craft_mythril_pickaxe',
      'craft_mythril_sword',
      'craft_adamantite_armor',
      'craft_angel_wings',
      'craft_mechanical_eye',
      'craft_excalibur',
    ]) {
      expect(recipeIds.has(rid)).toBe(true);
    }
  });

  it('blesses underground stone with deterministic Mythril & Adamantite veins without touching chests', () => {
    const worldA = generateWorld(2026);
    const worldB = generateWorld(2026);
    const chestCountBefore = worldA.tiles.filter((t) => t === TileType.ChestTile).length;

    const resA = blessWorldWithHardmodeOres(worldA);
    const resB = blessWorldWithHardmodeOres(worldB);

    expect(resA.mythrilPlaced).toBeGreaterThan(60);
    expect(resA.adamantitePlaced).toBeGreaterThan(40);
    expect(resA).toEqual(resB);
    expect(worldA.tiles).toEqual(worldB.tiles);
    expect(worldA.tiles.filter((t) => t === TileType.ChestTile).length).toBe(chestCountBefore);
  });

  it('defeating Wall of Flesh unlocks Hardmode, blesses ores, and drops Souls of Flight', () => {
    const state = makeState();
    state.player.y = (UNDERWORLD_START_Y + 6) * TILE_SIZE;
    addItem(state.player, 'voodoo_doll', 1);
    expect(summonWallBoss(state)).toBe(true);

    state.wallBoss!.hp = 40;
    damageWallBoss(state, 100);

    expect(state.hardmodeUnlocked).toBe(true);
    expect(state.hardmodeOresBlessed).toBe(true);
    expect(state.world.tiles.some((t) => t === TileType.MythrilOre)).toBe(true);
    expect(state.world.tiles.some((t) => t === TileType.AdamantiteOre)).toBe(true);
    expect(state.drops.some((d) => d.itemId === 'soul_of_flight')).toBe(true);
  });

  it('Angel Wings provide upward flight lift, consume flight meter, slow-glide when empty, and recharge on ground', () => {
    const player = makePlayer({ onGround: false, vy: 200 });
    expect(applyWingFlightStep(player, true, 0.1)).toBe(false);

    player.accessories = ['angel_wings', null, null];
    const thrust = applyWingFlightStep(player, true, 0.1);
    expect(thrust).toBe(true);
    expect(player.vy).toBeLessThan(200);
    expect(player.isGliding).toBe(true);
    expect(player.wingFlightTime).toBeLessThan(MAX_WING_FLIGHT_TIME);

    // Exhaust flight bar -> gentle glide caps fall velocity at 95
    player.wingFlightTime = 0;
    player.vy = 400;
    expect(applyWingFlightStep(player, true, 0.1)).toBe(false);
    expect(player.vy).toBe(95);
    expect(player.isGliding).toBe(true);

    // Landing immediately recharges flight time
    player.onGround = true;
    applyWingFlightStep(player, false, 0.05);
    expect(player.wingFlightTime).toBe(MAX_WING_FLIGHT_TIME);
    expect(player.isGliding).toBe(false);
  });

  it('summonTwinsBoss requires night time and consumes Mechanical Eye', () => {
    const state = makeState();
    addItem(state.player, 'mechanical_eye', 2);

    // Daytime rejected
    state.time.dayTime = 0.25;
    expect(summonTwinsBoss(state)).toBe(false);
    expect(countItem(state.player, 'mechanical_eye')).toBe(2);

    // Nighttime succeeds
    state.time.dayTime = 0.72;
    expect(summonTwinsBoss(state)).toBe(true);
    expect(state.twinsBoss?.active).toBe(true);
    expect(state.twinsBoss?.retinazer.alive).toBe(true);
    expect(state.twinsBoss?.spazmatism.alive).toBe(true);
    expect(countItem(state.player, 'mechanical_eye')).toBe(1);
    expect(selectBgmTrack(state)).toBe('boss_epic');
  });

  it('transitions each Twin eye to phase 2 at <= 50% HP and awards Hallowed Bars on defeating both', () => {
    const state = makeState();
    summonTwinsBoss(state, undefined, { consumeItem: false });
    const twins = state.twinsBoss!;

    // Trigger Retinazer phase 2
    damageTwinEye(state, 'retinazer', 400);
    expect(twins.retinazer.phase).toBe(2);
    expect(twins.spazmatism.phase).toBe(1);

    // Destroy Retinazer: battle continues while Spazmatism lives
    twins.retinazer.invulnTimer = 0;
    damageTwinEye(state, 'retinazer', 500);
    expect(twins.retinazer.alive).toBe(false);
    expect(twins.active).toBe(true);

    // Destroy Spazmatism: full victory
    damageTwinEye(state, 'spazmatism', 450);
    expect(twins.spazmatism.phase).toBe(2);
    twins.spazmatism.invulnTimer = 0;
    damageTwinEye(state, 'spazmatism', 600);

    expect(twins.active).toBe(false);
    expect(twins.defeated).toBe(true);
    expect(twins.defeatedCount).toBe(1);
    expect(state.twinsVictoryShown).toBe(true);
    expect(state.player.coins).toBe(350);
    expect(state.drops.some((d) => d.itemId === 'hallowed_bar')).toBe(true);
    expect(state.drops.some((d) => d.itemId === 'soul_of_flight')).toBe(true);
  });

  it('updateTwinsBoss fires twin_laser and cursed_flame projectiles', () => {
    const state = makeState();
    summonTwinsBoss(state, undefined, { consumeItem: false });
    state.twinsBoss!.retinazer.shootTimer = 0.05;
    state.twinsBoss!.spazmatism.shootTimer = 0.05;

    updateTwinsBoss(state, 0.1);

    expect(state.projectiles.some((p) => p.kind === 'twin_laser' && !p.fromPlayer)).toBe(true);
    expect(state.projectiles.some((p) => p.kind === 'cursed_flame' && !p.fromPlayer)).toBe(true);
  });

  it('Excalibur melee swing fires an excalibur_beam projectile and damages Twins', () => {
    const state = makeState();
    summonTwinsBoss(state, undefined, { consumeItem: false });
    state.player.inventory[0] = { itemId: 'excalibur', count: 1 };
    state.player.selectedSlot = 0;

    // Position Retinazer right in front of the player
    state.twinsBoss!.retinazer.x = state.player.x + 48;
    state.twinsBoss!.retinazer.y = state.player.y + 10;
    const hpBefore = state.twinsBoss!.retinazer.hp;

    performMeleeAttack(state, state.player.x + 120, state.player.y + 10);
    expect(state.projectiles.some((p) => p.kind === 'excalibur_beam' && p.fromPlayer)).toBe(true);
    expect(state.twinsBoss!.retinazer.hp).toBeLessThan(hpBefore);

    // Beam projectile hits Spazmatism cleanly
    const spazHpBefore = state.twinsBoss!.spazmatism.hp;
    const beam = state.projectiles.find((p) => p.kind === 'excalibur_beam')!;
    state.twinsBoss!.retinazer.x = 2000;
    state.twinsBoss!.spazmatism.x = beam.x + 18;
    state.twinsBoss!.spazmatism.y = beam.y;
    updateProjectiles(state, 0.08);
    expect(state.twinsBoss!.spazmatism.hp).toBeLessThan(spazHpBefore);
  });

  it('SaveSystem persists hardmodeOresBlessed and twinsBoss progress while staying backward compatible', () => {
    const state = makeState();
    state.hardmodeUnlocked = true;
    state.hardmodeOresBlessed = true;
    state.twinsBoss!.defeated = true;
    state.twinsBoss!.defeatedCount = 2;
    addItem(state.player, 'angel_wings', 1);
    addItem(state.player, 'excalibur', 1);

    const raw = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(raw, restored)).toBe(true);
    expect(restored.hardmodeOresBlessed).toBe(true);
    expect(restored.twinsBoss?.defeated).toBe(true);
    expect(restored.twinsBoss?.defeatedCount).toBe(2);
    expect(countItem(restored.player, 'angel_wings')).toBe(1);
    expect(countItem(restored.player, 'excalibur')).toBe(1);

    // Backward compatibility: strip v0.5 fields from save JSON
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    delete parsed.twinsBoss;
    delete parsed.hardmodeOresBlessed;
    const legacyRestored = makeState();
    expect(deserializeGameState(JSON.stringify(parsed), legacyRestored)).toBe(true);
    expect(legacyRestored.hardmodeOresBlessed).toBe(false);
    expect(legacyRestored.twinsBoss?.defeated).toBe(false);
  });
});
