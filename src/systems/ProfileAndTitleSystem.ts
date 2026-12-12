import {
  ACCESSORY_SLOTS,
  INVENTORY_SIZE,
  PERSONAL_BANK_SIZE,
  PLAYER_BASE_MAX_MANA,
} from '../constants';
import type {
  CharacterDifficulty,
  CharacterProfile,
  InventorySlot,
  PlayerAppearance,
  PlayerState,
  SpecialWorldSeedKind,
  WorldDifficultyKind,
  WorldEvilType,
  WorldProfile,
  WorldSizeKind,
} from '../types';

/**
 * v2.31.0 Independent Character & World Profile Manager:
 * - Multiple Characters (custom hair/skin/eye/shirt/pants/shoes + Journey/Classic/Mediumcore/Hardcore)
 * - Multiple Worlds (Small/Medium/Large, Corruption/Crimson, Classic/Expert/Master/Journey, Secret Seeds)
 * - Full Cross-World Character Gear & Personal Storage Sync
 */

export const CHARACTERS_STORAGE_KEY = 'terraria_demo_characters_v1';
export const WORLDS_STORAGE_KEY = 'terraria_demo_worlds_v1';
export const LAST_SELECTION_STORAGE_KEY = 'terraria_demo_last_selection_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memoryFallbackStore = new Map<string, string>();
const FALLBACK_STORAGE: StorageLike = {
  getItem: (k) => memoryFallbackStore.get(k) ?? null,
  setItem: (k, v) => {
    memoryFallbackStore.set(k, v);
  },
};

function resolveStorage(storage?: StorageLike): StorageLike {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      const ls = (globalThis as unknown as { localStorage: StorageLike }).localStorage;
      if (ls && typeof ls.getItem === 'function') return ls;
    } catch {
      // Ignore blocked storage in sandboxed iframes
    }
  }
  return FALLBACK_STORAGE;
}

export const HAIR_STYLE_LABELS = [
  '经典刺头',
  '飘逸长发',
  '骑士短发',
  '双马尾',
  '光头勇者',
] as const;

export const HAIR_COLOR_PRESETS = [
  '#8b4513',
  '#facc15',
  '#1e293b',
  '#dc2626',
  '#22c55e',
  '#38bdf8',
  '#a855f7',
  '#f8fafc',
] as const;

export const SKIN_COLOR_PRESETS = [
  '#f6c8a8',
  '#e8b28e',
  '#c68642',
  '#8d5524',
  '#a7f3d0',
] as const;

export const SHIRT_COLOR_PRESETS = [
  '#4ade80',
  '#3b82f6',
  '#ef4444',
  '#f59e0b',
  '#a855f7',
  '#e2e8f0',
  '#334155',
] as const;

export const PANTS_COLOR_PRESETS = [
  '#334155',
  '#1d4ed8',
  '#78350f',
  '#15803d',
  '#581c87',
  '#0f172a',
] as const;

export const CHARACTER_DIFFICULTY_LABELS: Record<CharacterDifficulty, string> = {
  journey: '旅途',
  classic: '经典（软核）',
  mediumcore: '中核（死掉装备）',
  hardcore: '硬核（永久死亡）',
};

export const WORLD_DIFFICULTY_LABELS: Record<WorldDifficultyKind, string> = {
  journey: '旅途模式',
  classic: '经典模式',
  expert: '专家模式',
  master: '大师模式',
};

export const WORLD_SIZE_LABELS: Record<WorldSizeKind, string> = {
  small: '小世界',
  medium: '中世界',
  large: '大世界',
};

export const SPECIAL_SEED_LABELS: Record<SpecialWorldSeedKind, string> = {
  normal: '标准世界',
  drunk_world: '醉酒世界（腐化+猩红双生态）',
  for_the_worthy: 'For The Worthy（高难强化）',
  celebrationmk10: '十周年庆典世界',
  getfixedboi: '天顶终极缝合世界',
};

export function createDefaultAppearance(): PlayerAppearance {
  return {
    hairStyle: 0,
    hairColor: '#8b4513',
    skinColor: '#f6c8a8',
    eyeColor: '#1e3a8a',
    shirtColor: '#4ade80',
    pantsColor: '#334155',
    shoeColor: '#5c3a21',
  };
}

function createStarterInventory(difficulty: CharacterDifficulty): (InventorySlot | null)[] {
  const slots: (InventorySlot | null)[] = Array.from(
    { length: INVENTORY_SIZE },
    () => null,
  );
  slots[0] = { itemId: 'wood_pickaxe', count: 1 };
  slots[1] = { itemId: 'wood_sword', count: 1 };
  slots[2] = { itemId: 'torch', count: 20 };
  slots[3] = { itemId: 'workbench', count: 1 };
  slots[4] = { itemId: 'wood', count: 30 };
  if (difficulty === 'journey') {
    slots[5] = { itemId: 'magic_mirror', count: 1 };
    slots[6] = { itemId: 'angel_wings', count: 1 };
  }
  return slots;
}

/** Parses classic Terraria secret seeds & hashes arbitrary text into a deterministic positive integer seed. */
export function parseSpecialWorldSeed(seedText: string): {
  seed: number;
  specialSeed: SpecialWorldSeedKind;
  normalizedText: string;
} {
  const normalized = seedText.trim().toLowerCase();
  let specialSeed: SpecialWorldSeedKind = 'normal';
  if (
    normalized === '05162020' ||
    normalized === 'drunk' ||
    normalized === 'drunk world'
  ) {
    specialSeed = 'drunk_world';
  } else if (
    normalized === 'for the worthy' ||
    normalized === 'fortheworthy' ||
    normalized === 'ftw'
  ) {
    specialSeed = 'for_the_worthy';
  } else if (
    normalized === 'celebrationmk10' ||
    normalized === '05162021'
  ) {
    specialSeed = 'celebrationmk10';
  } else if (normalized === 'getfixedboi' || normalized === 'zenith') {
    specialSeed = 'getfixedboi';
  }

  if (normalized.length === 0) {
    return { seed: 2026, specialSeed: 'normal', normalizedText: '2026' };
  }
  if (/^\d+$/.test(normalized)) {
    const parsed = Number.parseInt(normalized, 10) % 2_147_483_647;
    return {
      seed: parsed > 0 ? parsed : 2026,
      specialSeed,
      normalizedText: seedText.trim(),
    };
  }

  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const seed = (hash >>> 0) % 2_147_483_647 || 2026;
  return { seed, specialSeed, normalizedText: seedText.trim() };
}

/* ============================================================================
 * Character CRUD
 * ========================================================================== */

export function loadCharacterProfiles(storage?: StorageLike): CharacterProfile[] {
  const s = resolveStorage(storage);
  try {
    const raw = s.getItem(CHARACTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CharacterProfile[]) : [];
  } catch {
    return [];
  }
}

function writeCharacterProfiles(
  profiles: CharacterProfile[],
  storage?: StorageLike,
): void {
  resolveStorage(storage).setItem(CHARACTERS_STORAGE_KEY, JSON.stringify(profiles));
}

export function createCharacterProfile(
  input: {
    name: string;
    difficulty?: CharacterDifficulty;
    appearance?: Partial<PlayerAppearance>;
  },
  storage?: StorageLike,
): CharacterProfile {
  const now = Date.now();
  const difficulty = input.difficulty ?? 'classic';
  const profile: CharacterProfile = {
    id: `char_${now}_${Math.floor(Math.random() * 10000)}`,
    name: input.name.trim() || '冒险家',
    difficulty,
    appearance: {
      ...createDefaultAppearance(),
      ...(input.appearance ?? {}),
    },
    createdAt: now,
    lastPlayedAt: now,
    maxHp: 100,
    maxMana: PLAYER_BASE_MAX_MANA,
    coins: difficulty === 'journey' ? 100 : 0,
    equippedArmor: null,
    equippedVanityArmor: null,
    accessories: Array.from({ length: ACCESSORY_SLOTS }, () => null),
    inventory: createStarterInventory(difficulty),
    piggyBankSlots: Array.from({ length: PERSONAL_BANK_SIZE }, () => null),
    safeSlots: Array.from({ length: PERSONAL_BANK_SIZE }, () => null),
    voidVaultSlots: Array.from({ length: PERSONAL_BANK_SIZE }, () => null),
  };
  const all = loadCharacterProfiles(storage);
  all.push(profile);
  writeCharacterProfiles(all, storage);
  return profile;
}

export function saveCharacterProfile(
  profile: CharacterProfile,
  storage?: StorageLike,
): void {
  const all = loadCharacterProfiles(storage);
  const idx = all.findIndex((c) => c.id === profile.id);
  const copy: CharacterProfile = { ...profile, lastPlayedAt: Date.now() };
  if (idx >= 0) all[idx] = copy;
  else all.push(copy);
  writeCharacterProfiles(all, storage);
}

export function deleteCharacterProfile(
  characterId: string,
  storage?: StorageLike,
): boolean {
  const all = loadCharacterProfiles(storage);
  const filtered = all.filter((c) => c.id !== characterId);
  if (filtered.length === all.length) return false;
  writeCharacterProfiles(filtered, storage);
  return true;
}

/* ============================================================================
 * World CRUD
 * ========================================================================== */

export function loadWorldProfiles(storage?: StorageLike): WorldProfile[] {
  const s = resolveStorage(storage);
  try {
    const raw = s.getItem(WORLDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorldProfile[]) : [];
  } catch {
    return [];
  }
}

function writeWorldProfiles(
  profiles: WorldProfile[],
  storage?: StorageLike,
): void {
  resolveStorage(storage).setItem(WORLDS_STORAGE_KEY, JSON.stringify(profiles));
}

export function createWorldProfile(
  input: {
    name: string;
    seedText?: string;
    size?: WorldSizeKind;
    evilType?: WorldEvilType;
    difficulty?: WorldDifficultyKind;
  },
  storage?: StorageLike,
): WorldProfile {
  const now = Date.now();
  const parsedSeed = parseSpecialWorldSeed(
    input.seedText ?? String(Math.floor(1000 + Math.random() * 900000)),
  );
  const profile: WorldProfile = {
    id: `world_${now}_${Math.floor(Math.random() * 10000)}`,
    name: input.name.trim() || '新泰拉世界',
    seed: parsedSeed.seed,
    seedText: parsedSeed.normalizedText,
    specialSeed: parsedSeed.specialSeed,
    size: input.size ?? 'small',
    evilType: input.evilType ?? 'corruption',
    difficulty: input.difficulty ?? 'classic',
    createdAt: now,
    lastPlayedAt: now,
    hardmodeUnlocked: false,
  };
  const all = loadWorldProfiles(storage);
  all.push(profile);
  writeWorldProfiles(all, storage);
  return profile;
}

export function saveWorldProfile(
  profile: WorldProfile,
  storage?: StorageLike,
): void {
  const all = loadWorldProfiles(storage);
  const idx = all.findIndex((w) => w.id === profile.id);
  const copy: WorldProfile = { ...profile, lastPlayedAt: Date.now() };
  if (idx >= 0) all[idx] = copy;
  else all.push(copy);
  writeWorldProfiles(all, storage);
}

export function deleteWorldProfile(
  worldId: string,
  storage?: StorageLike,
): boolean {
  const all = loadWorldProfiles(storage);
  const filtered = all.filter((w) => w.id !== worldId);
  if (filtered.length === all.length) return false;
  writeWorldProfiles(filtered, storage);
  return true;
}

/* ============================================================================
 * Cross-World Character Transfer (Apply & Extract)
 * ========================================================================== */

function cloneSlots(
  slots: readonly (InventorySlot | null)[] | undefined,
  size: number,
): (InventorySlot | null)[] {
  return Array.from({ length: size }, (_, i) => {
    const s = slots?.[i];
    return s ? { ...s } : null;
  });
}

/** Applies a saved CharacterProfile onto live `PlayerState` (works across any world!). */
export function applyCharacterProfileToPlayer(
  player: PlayerState,
  profile: CharacterProfile,
): void {
  player.characterId = profile.id;
  player.characterName = profile.name;
  player.characterDifficulty = profile.difficulty;
  player.appearance = { ...profile.appearance };
  player.maxHp = Math.max(100, profile.maxHp);
  player.hp = player.maxHp;
  player.maxMana = Math.max(PLAYER_BASE_MAX_MANA, profile.maxMana);
  player.mana = player.maxMana;
  player.coins = Math.max(0, profile.coins);
  player.equippedArmor = profile.equippedArmor ?? null;
  player.equippedVanityArmor = profile.equippedVanityArmor ?? null;
  player.accessories = Array.from(
    { length: ACCESSORY_SLOTS },
    (_, i) => profile.accessories[i] ?? null,
  );
  player.inventory = cloneSlots(profile.inventory, INVENTORY_SIZE);
  player.piggyBankSlots = cloneSlots(profile.piggyBankSlots, PERSONAL_BANK_SIZE);
  player.safeSlots = cloneSlots(profile.safeSlots, PERSONAL_BANK_SIZE);
  player.voidVaultSlots = cloneSlots(profile.voidVaultSlots, PERSONAL_BANK_SIZE);
}

/** Extracts live `PlayerState` gear & portable banks back into a CharacterProfile for cross-world reuse. */
export function extractCharacterProfileFromPlayer(
  player: PlayerState,
  base: CharacterProfile,
): CharacterProfile {
  return {
    ...base,
    name: player.characterName ?? base.name,
    difficulty: player.characterDifficulty ?? base.difficulty,
    appearance: player.appearance ? { ...player.appearance } : { ...base.appearance },
    lastPlayedAt: Date.now(),
    maxHp: player.maxHp,
    maxMana: player.maxMana ?? base.maxMana,
    coins: player.coins ?? 0,
    equippedArmor: player.equippedArmor ?? null,
    equippedVanityArmor: player.equippedVanityArmor ?? null,
    accessories: Array.from(
      { length: ACCESSORY_SLOTS },
      (_, i) => player.accessories?.[i] ?? null,
    ),
    inventory: cloneSlots(player.inventory, INVENTORY_SIZE),
    piggyBankSlots: cloneSlots(player.piggyBankSlots, PERSONAL_BANK_SIZE),
    safeSlots: cloneSlots(player.safeSlots, PERSONAL_BANK_SIZE),
    voidVaultSlots: cloneSlots(player.voidVaultSlots, PERSONAL_BANK_SIZE),
  };
}

/** Ensures at least one default character & world exist on first boot. */
export function ensureDefaultProfiles(storage?: StorageLike): {
  characters: CharacterProfile[];
  worlds: WorldProfile[];
} {
  let characters = loadCharacterProfiles(storage);
  if (characters.length === 0) {
    characters = [
      createCharacterProfile(
        { name: '泰拉冒险家', difficulty: 'classic' },
        storage,
      ),
    ];
  }
  let worlds = loadWorldProfiles(storage);
  if (worlds.length === 0) {
    worlds = [
      createWorldProfile(
        {
          name: '翠绿初心世界',
          seedText: '2026',
          size: 'small',
          evilType: 'corruption',
          difficulty: 'classic',
        },
        storage,
      ),
    ];
  }
  return { characters, worlds };
}
