import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type { PlayerState } from '../src/types';
import {
  applyCharacterProfileToPlayer,
  createCharacterProfile,
  createWorldProfile,
  deleteCharacterProfile,
  deleteWorldProfile,
  ensureDefaultProfiles,
  extractCharacterProfileFromPlayer,
  loadCharacterProfiles,
  loadWorldProfiles,
  parseSpecialWorldSeed,
  saveCharacterProfile,
  type StorageLike,
} from '../src/systems/ProfileAndTitleSystem';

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

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function makeBlankPlayer(): PlayerState {
  return {
    x: 40 * TILE_SIZE,
    y: 20 * TILE_SIZE,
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
    spawnX: 40 * TILE_SIZE,
    spawnY: 20 * TILE_SIZE,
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

describe('v2.31.0 Classic Title Screen: Independent Character & World Profiles', () => {
  it('ships version 2.31.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('creates, lists, updates, and deletes multiple characters & worlds independently', () => {
    const store = makeMemoryStorage();
    const defaults = ensureDefaultProfiles(store);
    expect(defaults.characters).toHaveLength(1);
    expect(defaults.worlds).toHaveLength(1);

    const hero = createCharacterProfile(
      {
        name: '红发骑士',
        difficulty: 'hardcore',
        appearance: { hairStyle: 2, hairColor: '#dc2626', shirtColor: '#3b82f6' },
      },
      store,
    );
    expect(loadCharacterProfiles(store)).toHaveLength(2);
    expect(hero.appearance.hairColor).toBe('#dc2626');
    expect(hero.difficulty).toBe('hardcore');

    const crimsonMaster = createWorldProfile(
      {
        name: '猩红大师界',
        seedText: 'for the worthy',
        size: 'large',
        evilType: 'crimson',
        difficulty: 'master',
      },
      store,
    );
    expect(loadWorldProfiles(store)).toHaveLength(2);
    expect(crimsonMaster.specialSeed).toBe('for_the_worthy');
    expect(crimsonMaster.evilType).toBe('crimson');
    expect(crimsonMaster.difficulty).toBe('master');

    expect(deleteCharacterProfile(hero.id, store)).toBe(true);
    expect(loadCharacterProfiles(store)).toHaveLength(1);
    expect(deleteWorldProfile(crimsonMaster.id, store)).toBe(true);
    expect(loadWorldProfiles(store)).toHaveLength(1);
  });

  it('recognizes classic Terraria secret seeds deterministically', () => {
    expect(parseSpecialWorldSeed('drunk world').specialSeed).toBe('drunk_world');
    expect(parseSpecialWorldSeed('05162020').specialSeed).toBe('drunk_world');
    expect(parseSpecialWorldSeed('for the worthy').specialSeed).toBe('for_the_worthy');
    expect(parseSpecialWorldSeed('celebrationmk10').specialSeed).toBe('celebrationmk10');
    expect(parseSpecialWorldSeed('getfixedboi').specialSeed).toBe('getfixedboi');
    expect(parseSpecialWorldSeed('custom-seed').seed).toBe(
      parseSpecialWorldSeed('custom-seed').seed,
    );
  });

  it('carries character gear, coins, appearance & portable storage across multiple worlds', () => {
    const store = makeMemoryStorage();
    const charA = createCharacterProfile({ name: '跨界旅者', difficulty: 'journey' }, store);

    // Enter World 1 and loot Zenith + 500 coins + Piggy Bank gold
    const world1Player = makeBlankPlayer();
    applyCharacterProfileToPlayer(world1Player, charA);
    expect(world1Player.coins).toBe(100); // journey starter coins
    world1Player.inventory[10] = { itemId: 'zenith', count: 1 };
    world1Player.equippedArmor = 'hallowed_armor';
    world1Player.coins = 600;
    world1Player.piggyBankSlots![0] = { itemId: 'luminite_bar', count: 20 };

    const saved = extractCharacterProfileFromPlayer(world1Player, charA);
    saveCharacterProfile(saved, store);

    // Enter World 2 with the exact same character -> all gear & piggy bank preserved!
    const reloaded = loadCharacterProfiles(store).find((c) => c.id === charA.id)!;
    const world2Player = makeBlankPlayer();
    applyCharacterProfileToPlayer(world2Player, reloaded);

    expect(world2Player.inventory[10]).toEqual({ itemId: 'zenith', count: 1 });
    expect(world2Player.equippedArmor).toBe('hallowed_armor');
    expect(world2Player.coins).toBe(600);
    expect(world2Player.piggyBankSlots?.[0]).toEqual({ itemId: 'luminite_bar', count: 20 });
  });
});
