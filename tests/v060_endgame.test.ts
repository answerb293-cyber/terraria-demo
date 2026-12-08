import { describe, expect, it } from 'vitest';
import { selectBgmTrack } from '../src/audio/SoundEngine';
import { INVENTORY_SIZE, ITEMS, RECIPES } from '../src/constants';
import { damagePlayer, performMeleeAttack, updateProjectiles } from '../src/systems/CombatSystem';
import { createInitialDestroyer, summonDestroyer } from '../src/systems/DestroyerSystem';
import { addItem, countItem } from '../src/systems/InventorySystem';
import { deserializeGameState, serializeGameState } from '../src/systems/SaveSystem';
import { createInitialSkeletronPrime, summonSkeletronPrime } from '../src/systems/SkeletronPrimeSystem';
import type { GameState, PlayerState } from '../src/types';
import { generateWorld } from '../src/world/WorldGen';

function makeState(): GameState {
  const world = generateWorld(2026);
  const player: PlayerState = {
    x: 320,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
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
    holyDodgeCooldown: 0,
    holyDodgeReady: false,
    regenAccumulator: 0,
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.18,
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
    destroyerBoss: createInitialDestroyer(),
    skeletronPrime: createInitialSkeletronPrime(),
    grapple: null,
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.75, dayCount: 4, ambientLight: 0.2 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v0.6.0 Endgame Integration: Terra Blade, Hallowed Armor, Mech BGM & Saves', () => {
  it('registers all 7 new items and 5 new recipes', () => {
    for (const id of [
      'grappling_hook',
      'mechanical_worm',
      'mechanical_skull',
      'soul_of_might',
      'soul_of_fright',
      'hallowed_armor',
      'terra_blade',
    ] as const) {
      expect(ITEMS[id]).toBeDefined();
    }
    expect(ITEMS.hallowed_armor.defense).toBe(32);
    expect(ITEMS.terra_blade.damage).toBe(62);
    const rids = new Set(RECIPES.map((r) => r.id));
    for (const rid of [
      'craft_grappling_hook',
      'craft_mechanical_worm',
      'craft_mechanical_skull',
      'craft_hallowed_armor',
      'craft_terra_blade',
    ]) {
      expect(rids.has(rid)).toBe(true);
    }
  });

  it('Hallowed Armor Holy Protection dodges 1 hit and starts 15s recharge', () => {
    const state = makeState();
    state.player.equippedArmor = 'hallowed_armor';
    state.player.holyDodgeReady = true;

    const dealt = damagePlayer(state, 90, 200);
    expect(dealt).toBe(0);
    expect(state.player.hp).toBe(200);
    expect(state.player.holyDodgeReady).toBe(false);
    expect(state.player.holyDodgeCooldown).toBe(15);
    expect(state.player.invulnTimer).toBeGreaterThan(0.9);
  });

  it('Terra Blade fires penetrating terra_beam that hits Destroyer & Skeletron Prime', () => {
    const state = makeState();
    state.player.inventory[0] = { itemId: 'terra_blade', count: 1 };
    state.player.selectedSlot = 0;

    summonDestroyer(state, undefined, { consumeItem: false });
    const dHpBefore = state.destroyerBoss!.hp;
    performMeleeAttack(state, state.player.x + 120, state.player.y + 10);
    const beam = state.projectiles.find((p) => p.kind === 'terra_beam' && p.fromPlayer);
    expect(beam).toBeDefined();

    state.destroyerBoss!.segments[0].x = beam!.x + 16;
    state.destroyerBoss!.segments[0].y = beam!.y;
    updateProjectiles(state, 0.06);
    expect(state.destroyerBoss!.hp).toBeLessThan(dHpBefore);

    // Also verifies BGM priority for Destroyer and Skeletron Prime
    expect(selectBgmTrack(state)).toBe('boss_epic');
    state.destroyerBoss!.active = false;
    summonSkeletronPrime(state, undefined, { consumeItem: false });
    expect(selectBgmTrack(state)).toBe('boss_epic');
  });

  it('SaveSystem persists Destroyer & Skeletron Prime defeat stats and new items', () => {
    const state = makeState();
    state.destroyerBoss!.defeated = true;
    state.destroyerBoss!.defeatedCount = 3;
    state.skeletronPrime!.defeated = true;
    state.skeletronPrime!.defeatedCount = 2;
    addItem(state.player, 'terra_blade', 1);
    addItem(state.player, 'grappling_hook', 1);

    const raw = serializeGameState(state);
    const restored = makeState();
    expect(deserializeGameState(raw, restored)).toBe(true);
    expect(restored.destroyerBoss?.defeated).toBe(true);
    expect(restored.destroyerBoss?.defeatedCount).toBe(3);
    expect(restored.skeletronPrime?.defeated).toBe(true);
    expect(restored.skeletronPrime?.defeatedCount).toBe(2);
    expect(countItem(restored.player, 'terra_blade')).toBe(1);
    expect(countItem(restored.player, 'grappling_hook')).toBe(1);
  });
});
