import {
  ACCESSORY_SLOTS,
  AMMO_SLOTS,
  ITEMS,
  STORAGE_CHEST_SIZE,
} from '../constants';
import type {
  AetherShimmerData,
  AnglerQuestState,
  ChestData,
  GameState,
  HerbKind,
  HerbPlotData,
  InventorySlot,
  ItemId,
  ItemPrefixId,
  InvasionKind,
  JungleTempleData,
  LunarEventState,
  MinionEntity,
  MinionKind,
  NpcEntity,
  NpcKind,
  OceanWorldData,
  PillarEntity,
  PillarKind,
  PlayerBuffs,
  PylonBiome,
  PylonNode,
  ShimmerPermaBuffs,
  StorageChestData,
  TrapKind,
  TrapLinkData,
  UndergroundBiomeBox,
  UndergroundBiomeZones,
  UndergroundCorruptionZone,
  UndergroundHallowZone,
  WeatherKind,
  WeatherState,
  WorldEvilType,
} from '../types';
import { computeAmbientLight } from '../world/Lighting';
import { getFogDimensions } from './WorldMapSystem';
import { PREFIX_DEFS, isValidPrefixForItem } from './ReforgeSystem';
import { isVanityEquippableItem } from './FurnitureAndVanitySystem';
import { createInitialWeather } from './WeatherSystem';
import { createInitialKingSlime } from './KingSlimeSystem';
import { createInitialSkeletron } from './SkeletronSystem';
import { createInitialTwinsBoss } from './TwinsBossSystem';
import { createInitialDestroyer } from './DestroyerSystem';
import { createInitialSkeletronPrime } from './SkeletronPrimeSystem';
import { createInitialMoonLord } from './MoonLordSystem';
import { createInitialQueenBee } from './QueenBeeSystem';
import { createInitialPlantera } from './PlanteraSystem';
import {
  createInitialDukeFishron,
  createInitialEmpressOfLight,
  createInitialGolem,
  createInitialQueenSlime,
} from './ExtraBossesSystem';
import { createInitialInvasion } from './InvasionSystem';
import { createInitialBuffs } from './BuffAndExpertSystem';

export const SAVE_STORAGE_KEY = 'terraria_demo_save_v3';

const SAVE_VERSION = 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isItemId(value: unknown): value is ItemId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, value);
}

/** Compresses tiles into `[tileType, runLength, ...]` pairs. */
export function encodeTilesRLE(tiles: Uint8Array): number[] {
  if (tiles.length === 0) {
    return [];
  }

  const encoded: number[] = [];
  let current = tiles[0];
  let runLength = 1;

  for (let index = 1; index < tiles.length; index += 1) {
    const tile = tiles[index];
    if (tile === current) {
      runLength += 1;
      continue;
    }
    encoded.push(current, runLength);
    current = tile;
    runLength = 1;
  }
  encoded.push(current, runLength);
  return encoded;
}

export function decodeTilesRLE(rle: number[], expectedLength: number): Uint8Array {
  const tiles = new Uint8Array(Math.max(0, Math.floor(expectedLength)));
  let cursor = 0;

  for (let index = 0; index + 1 < rle.length; index += 2) {
    const tile = rle[index];
    const runLength = rle[index + 1];
    if (
      !Number.isFinite(tile) ||
      !Number.isFinite(runLength) ||
      runLength <= 0
    ) {
      continue;
    }
    const count = Math.floor(runLength);
    const end = Math.min(tiles.length, cursor + count);
    tiles.fill(Math.floor(tile) & 0xff, cursor, end);
    cursor = end;
    if (cursor >= tiles.length) {
      break;
    }
  }

  return tiles;
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let chunk = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const b0 = bytes[index];
    const hasB1 = index + 1 < bytes.length;
    const hasB2 = index + 2 < bytes.length;
    const b1 = hasB1 ? bytes[index + 1] : 0;
    const b2 = hasB2 ? bytes[index + 2] : 0;
    chunk += BASE64_ALPHABET[b0 >> 2];
    chunk += BASE64_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    chunk += hasB1
      ? BASE64_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)]
      : '=';
    chunk += hasB2 ? BASE64_ALPHABET[b2 & 0x3f] : '=';
    if (chunk.length >= 8192) {
      chunks.push(chunk);
      chunk = '';
    }
  }
  if (chunk.length > 0) {
    chunks.push(chunk);
  }
  return chunks.join('');
}

/** `null` when the payload contains a non-Base64 character. */
function base64ToBytes(encoded: string): Uint8Array | null {
  const capacity = Math.floor((encoded.length * 3) / 4) + 3;
  const bytes = new Uint8Array(capacity);
  let byteLength = 0;
  let buffer = 0;
  let bits = 0;

  for (let index = 0; index < encoded.length; index += 1) {
    const code = encoded.charCodeAt(index);
    // Ignore ASCII whitespace and padding so saves stay tolerant of both.
    if (
      code === 32 ||
      code === 9 ||
      code === 10 ||
      code === 13 ||
      code === 12 ||
      code === 11 ||
      code === 61
    ) {
      continue;
    }

    let value: number;
    if (code >= 65 && code <= 90) {
      value = code - 65;
    } else if (code >= 97 && code <= 122) {
      value = code - 97 + 26;
    } else if (code >= 48 && code <= 57) {
      value = code - 48 + 52;
    } else if (code === 43) {
      value = 62;
    } else if (code === 47) {
      value = 63;
    } else {
      return null;
    }

    buffer = (buffer << 6) | value;
    bits += 6;
    while (bits >= 8) {
      bits -= 8;
      bytes[byteLength] = (buffer >> bits) & 0xff;
      byteLength += 1;
    }
    buffer &= (1 << bits) - 1;
  }

  return bytes.subarray(0, byteLength);
}

function unpackTilesRLEBytes(
  bytes: Uint8Array,
  expectedLength: number,
): Uint8Array {
  const tiles = new Uint8Array(Math.max(0, Math.floor(expectedLength)));
  let cursor = 0;

  for (let index = 0; index + 2 < bytes.length; index += 3) {
    const tile = bytes[index];
    const runLength = bytes[index + 1] | (bytes[index + 2] << 8);
    if (runLength <= 0) {
      continue;
    }
    const end = Math.min(tiles.length, cursor + runLength);
    tiles.fill(tile, cursor, end);
    cursor = end;
    if (cursor >= tiles.length) {
      break;
    }
  }

  return tiles;
}

/**
 * Compact persistence format: each run is three bytes `[tile, runLenLo,
 * runLenHi]` (runs are split at 65535), then Base64 encoded without relying on
 * `btoa`, `Buffer`, or stack-unsafe spread calls.
 */
export function encodeTilesRLEBase64(tiles: Uint8Array): string {
  if (tiles.length === 0) {
    return '';
  }

  let capacity = Math.max(3, Math.min(tiles.length, 4096) * 3);
  let bytes = new Uint8Array(capacity);
  let byteLength = 0;

  const pushRun = (tile: number, runLength: number): void => {
    if (byteLength + 3 > capacity) {
      capacity *= 2;
      const grown = new Uint8Array(capacity);
      grown.set(bytes.subarray(0, byteLength));
      bytes = grown;
    }
    bytes[byteLength] = tile;
    bytes[byteLength + 1] = runLength & 0xff;
    bytes[byteLength + 2] = (runLength >>> 8) & 0xff;
    byteLength += 3;
  };

  let current = tiles[0];
  let runLength = 1;
  for (let index = 1; index < tiles.length; index += 1) {
    const tile = tiles[index];
    if (tile === current && runLength < 0xffff) {
      runLength += 1;
      continue;
    }
    pushRun(current, runLength);
    current = tile;
    runLength = 1;
  }
  pushRun(current, runLength);

  return bytesToBase64(bytes.subarray(0, byteLength));
}

export function decodeTilesRLEBase64(
  encoded: string,
  expectedLength: number,
): Uint8Array {
  const bytes = base64ToBytes(encoded) ?? new Uint8Array(0);
  return unpackTilesRLEBytes(bytes, expectedLength);
}

function parseTilesBase64(
  value: unknown,
  expectedLength: number,
): Uint8Array | null {
  if (typeof value !== 'string') {
    return null;
  }

  const bytes = base64ToBytes(value);
  if (!bytes || bytes.length % 3 !== 0) {
    return null;
  }

  let total = 0;
  for (let index = 0; index < bytes.length; index += 3) {
    const runLength = bytes[index + 1] | (bytes[index + 2] << 8);
    if (runLength <= 0) {
      return null;
    }
    total += runLength;
    if (total > expectedLength) {
      return null;
    }
  }

  return total === expectedLength
    ? unpackTilesRLEBytes(bytes, expectedLength)
    : null;
}

function serializeInventorySlot(slot: InventorySlot | null): InventorySlot | null {
  if (!slot) {
    return null;
  }
  return {
    itemId: slot.itemId,
    count: slot.count,
    ...(slot.prefix !== undefined ? { prefix: slot.prefix } : {}),
    ...(slot.favorited === true ? { favorited: true } : {}),
  };
}

/** Saves only meaningful prefixes, always in accessory-slot order. */
function serializeAccessoryPrefixes(
  prefixes: (ItemPrefixId | null)[] | undefined,
): (ItemPrefixId | null)[] | undefined {
  if (!prefixes) {
    return undefined;
  }
  const serialized: (ItemPrefixId | null)[] = [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    serialized.push(prefixes[index] ?? null);
  }
  return serialized;
}

export function serializeGameState(state: GameState): string {
  const player = state.player;
  const tileSlopes = state.world.tileSlopes;
  const hasTileSlopes =
    tileSlopes !== undefined && tileSlopes.some((slope) => slope !== 0);
  const exploredFog = state.world.exploredFog;
  const hasExploredFog =
    exploredFog !== undefined && exploredFog.some((mask) => mask !== 0);
  const permaBuffs = player.shimmerPermaBuffs;
  const shimmerPermaBuffs =
    permaBuffs &&
    (permaBuffs.vitalCrystal === true ||
      permaBuffs.arcaneCrystal === true ||
      permaBuffs.ambrosia === true)
      ? {
          ...(permaBuffs.vitalCrystal === true ? { vitalCrystal: true } : {}),
          ...(permaBuffs.arcaneCrystal === true ? { arcaneCrystal: true } : {}),
          ...(permaBuffs.ambrosia === true ? { ambrosia: true } : {}),
        }
      : undefined;
  return JSON.stringify({
    version: SAVE_VERSION,
    seed: state.world.seed,
    width: state.world.width,
    height: state.world.height,
    evilType: state.world.evilType ?? 'corruption',
    brainDefeated: state.brainDefeated === true,
    tilesB64: encodeTilesRLEBase64(state.world.tiles),
    wallsB64: state.world.walls
      ? encodeTilesRLEBase64(state.world.walls)
      : undefined,
    tileSlopesB64:
      hasTileSlopes && tileSlopes
        ? encodeTilesRLEBase64(tileSlopes)
        : undefined,
    exploredFogB64:
      hasExploredFog && exploredFog
        ? encodeTilesRLEBase64(exploredFog)
        : undefined,
    templeData: state.world.templeData
      ? { ...state.world.templeData }
      : undefined,
    shimmerData: state.world.shimmerData
      ? { ...state.world.shimmerData }
      : undefined,
    traps: state.world.traps
      ? state.world.traps.map((trap) => ({ ...trap }))
      : undefined,
    // v2.23.0 herb farm plots and angler daily quest progress.
    herbPlots: state.world.herbPlots
      ? { ...state.world.herbPlots }
      : undefined,
    anglerQuest: state.anglerQuest ? { ...state.anglerQuest } : undefined,
    anglerQuestsCompleted: state.anglerQuestsCompleted ?? 0,
    surfaceHeights: Array.from(state.world.surfaceHeights),
    corruptionStartX: state.world.corruptionStartX,
    snowStartX: state.world.snowStartX,
    snowEndX: state.world.snowEndX,
    desertStartX: state.world.desertStartX,
    desertEndX: state.world.desertEndX,
    jungleStartX: state.world.jungleStartX,
    jungleEndX: state.world.jungleEndX,
    westOceanEndX: state.world.westOceanEndX,
    eastOceanStartX: state.world.eastOceanStartX,
    oceanData: state.world.oceanData
      ? { ...state.world.oceanData }
      : undefined,
    underworldStartY: state.world.underworldStartY,
    hardmodeCorruptionUnlocked:
      state.world.hardmodeCorruptionUnlocked ?? false,
    undergroundCorruptionZone: state.world.undergroundCorruptionZone
      ? { ...state.world.undergroundCorruptionZone }
      : undefined,
    hardmodeHallowUnlocked: state.world.hardmodeHallowUnlocked ?? false,
    hallowZone: state.world.hallowZone
      ? { ...state.world.hallowZone }
      : undefined,
    hallowStartX: state.world.hallowStartX,
    hallowEndX: state.world.hallowEndX,
    undergroundBiomes: state.world.undergroundBiomes
      ? {
          desert: state.world.undergroundBiomes.desert
            ? { ...state.world.undergroundBiomes.desert }
            : undefined,
          snow: state.world.undergroundBiomes.snow
            ? { ...state.world.undergroundBiomes.snow }
            : undefined,
          jungle: state.world.undergroundBiomes.jungle
            ? { ...state.world.undergroundBiomes.jungle }
            : undefined,
          hives: state.world.undergroundBiomes.hives
            ? state.world.undergroundBiomes.hives.map((hive) => ({ ...hive }))
            : undefined,
        }
      : undefined,
    chests: state.world.chests,
    storageChests: state.world.storageChests,
    dungeonEntranceX: state.world.dungeonEntranceX,
    dungeonEntranceY: state.world.dungeonEntranceY,
    player: {
      x: player.x,
      y: player.y,
      hp: player.hp,
      maxHp: player.maxHp,
      mana: player.mana,
      maxMana: player.maxMana,
      coins: player.coins,
      spawnX: player.spawnX,
      spawnY: player.spawnY,
      equippedArmor: player.equippedArmor,
      equippedVanityArmor: player.equippedVanityArmor ?? null,
      accessories: Array.from(
        { length: ACCESSORY_SLOTS },
        (_, index) => player.accessories?.[index] ?? null,
      ),
      accessoryPrefixes: serializeAccessoryPrefixes(player.accessoryPrefixes),
      ammoSlots: Array.from(
        { length: AMMO_SLOTS },
        (_, index) => serializeInventorySlot(player.ammoSlots?.[index] ?? null),
      ),
      inventory: player.inventory.map((slot) => serializeInventorySlot(slot)),
      trashSlot: player.trashSlot ?? null,
      selectedSlot: player.selectedSlot,
      mountedSlime: player.mountedSlime ?? false,
      mountedUfo: player.mountedUfo ?? false,
      buffs: player.buffs ? { ...player.buffs } : undefined,
      shimmerPermaBuffs,
    },
    npcs: (state.npcs ?? []).map((npc) => ({
      id: npc.id,
      kind: npc.kind,
      name: npc.name,
      x: npc.x,
      y: npc.y,
      vx: npc.vx,
      vy: npc.vy,
      width: npc.width,
      height: npc.height,
      facing: npc.facing,
      onGround: npc.onGround,
      homeX: npc.homeX,
      homeY: npc.homeY,
      ...(npc.homeHouseTx !== undefined ? { homeHouseTx: npc.homeHouseTx } : {}),
      ...(npc.homeHouseTy !== undefined ? { homeHouseTy: npc.homeHouseTy } : {}),
      aiTimer: npc.aiTimer,
      attackCooldown: npc.attackCooldown,
      dialogueIndex: npc.dialogueIndex,
    })),
    time: {
      dayTime: state.time.dayTime,
      dayCount: state.time.dayCount,
      ambientLight: state.time.ambientLight,
    },
    boss: {
      defeated: state.boss.defeated,
      defeatedCount: state.boss.defeatedCount,
    },
    wormBoss: state.wormBoss
      ? {
          defeated: state.wormBoss.defeated,
          defeatedCount: state.wormBoss.defeatedCount,
        }
      : undefined,
    wallBoss: state.wallBoss
      ? {
          defeated: state.wallBoss.defeated,
          defeatedCount: state.wallBoss.defeatedCount,
        }
      : undefined,
    kingSlime: state.kingSlime
      ? {
          defeated: state.kingSlime.defeated,
          defeatedCount: state.kingSlime.defeatedCount,
        }
      : undefined,
    skeletron: state.skeletron
      ? {
          defeated: state.skeletron.defeated,
          defeatedCount: state.skeletron.defeatedCount,
        }
      : undefined,
    twinsBoss: state.twinsBoss
      ? {
          defeated: state.twinsBoss.defeated,
          defeatedCount: state.twinsBoss.defeatedCount,
        }
      : undefined,
    destroyerBoss: state.destroyerBoss
      ? {
          defeated: state.destroyerBoss.defeated,
          defeatedCount: state.destroyerBoss.defeatedCount,
        }
      : undefined,
    skeletronPrime: state.skeletronPrime
      ? {
          defeated: state.skeletronPrime.defeated,
          defeatedCount: state.skeletronPrime.defeatedCount,
        }
      : undefined,
    moonLord: state.moonLord
      ? {
          defeated: state.moonLord.defeated,
          defeatedCount: state.moonLord.defeatedCount,
        }
      : undefined,
    queenBee: state.queenBee
      ? {
          defeated: state.queenBee.defeated,
          defeatedCount: state.queenBee.defeatedCount,
        }
      : undefined,
    plantera: state.plantera
      ? {
          defeated: state.plantera.defeated,
          defeatedCount: state.plantera.defeatedCount,
        }
      : undefined,
    queenSlime: state.queenSlime
      ? {
          defeated: state.queenSlime.defeated,
          defeatedCount: state.queenSlime.defeatedCount,
        }
      : undefined,
    golem: state.golem
      ? {
          defeated: state.golem.defeated,
          defeatedCount: state.golem.defeatedCount,
        }
      : undefined,
    dukeFishron: state.dukeFishron
      ? {
          defeated: state.dukeFishron.defeated,
          defeatedCount: state.dukeFishron.defeatedCount,
        }
      : undefined,
    empressOfLight: state.empressOfLight
      ? {
          defeated: state.empressOfLight.defeated,
          defeatedCount: state.empressOfLight.defeatedCount,
        }
      : undefined,
    hardmodeUnlocked: state.hardmodeUnlocked ?? false,
    hardmodeOresBlessed: state.hardmodeOresBlessed ?? false,
    invasionCleared: state.invasion
      ? {
          blood_moon: state.invasion.clearedCounts.blood_moon ?? 0,
          goblin_army: state.invasion.clearedCounts.goblin_army ?? 0,
          martian_madness: state.invasion.clearedCounts.martian_madness ?? 0,
          solar_eclipse: state.invasion.clearedCounts.solar_eclipse ?? 0,
          pirate_invasion: state.invasion.clearedCounts.pirate_invasion ?? 0,
          pumpkin_moon: state.invasion.clearedCounts.pumpkin_moon ?? 0,
          frost_moon: state.invasion.clearedCounts.frost_moon ?? 0,
        }
      : undefined,
    weather: state.weather
      ? {
          kind: state.weather.kind,
          intensity: state.weather.intensity,
          windSpeed: state.weather.windSpeed,
          timer: state.weather.timer,
          nextChangeTimer: state.weather.nextChangeTimer,
          lightningFlash: state.weather.lightningFlash,
        }
      : undefined,
    pylons: state.pylons
      ? state.pylons.map((pylon) => ({
          biome: pylon.biome,
          tx: pylon.tx,
          ty: pylon.ty,
          name: pylon.name,
        }))
      : undefined,
    minionKinds: state.minions
      ? state.minions.map((minion) => minion.kind)
      : undefined,
    lunarEvent: state.lunarEvent
      ? {
          active: state.lunarEvent.active,
          clearedCount: state.lunarEvent.clearedCount,
          pillars: state.lunarEvent.pillars.map((pillar) => ({
            kind: pillar.kind,
            name: pillar.name,
            x: pillar.x,
            y: pillar.y,
            hp: pillar.hp,
            maxHp: pillar.maxHp,
            shieldKills: pillar.shieldKills,
            shieldTarget: pillar.shieldTarget,
            shieldBroken: pillar.shieldBroken,
            alive: pillar.alive,
            invulnTimer: pillar.invulnTimer,
            spawnTimer: pillar.spawnTimer,
            pulseTimer: pillar.pulseTimer,
          })),
        }
      : undefined,
    expertMode: state.expertMode ?? false,
    treasureBagsOpened: state.treasureBagsOpened ?? 0,
    smartCursorEnabled: state.smartCursorEnabled ?? false,
    rescuedBoundNpcs:
      state.rescuedBoundNpcs && state.rescuedBoundNpcs.length > 0
        ? [...state.rescuedBoundNpcs]
        : undefined,
    skyIslandShrinesOpened: state.world.skyIslands
      ? state.world.skyIslands.map((island) => island.shrineOpened === true)
      : undefined,
  });
}

function parseChests(value: unknown): ChestData[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const chests: ChestData[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const tx = readNumber(entry, 'tx');
    const ty = readNumber(entry, 'ty');
    const opened = entry.opened;
    if (
      tx === null ||
      ty === null ||
      !Number.isInteger(tx) ||
      !Number.isInteger(ty) ||
      typeof opened !== 'boolean'
    ) {
      return null;
    }

    const itemsRaw = entry.items;
    if (!Array.isArray(itemsRaw)) {
      return null;
    }
    const items: ChestData['items'] = [];
    const itemEntries: unknown[] = itemsRaw;
    for (const itemEntry of itemEntries) {
      if (!isRecord(itemEntry)) {
        return null;
      }
      const itemId = itemEntry.itemId;
      const count = itemEntry.count;
      if (
        !isItemId(itemId) ||
        !Number.isInteger(count) ||
        (count as number) <= 0
      ) {
        return null;
      }
      items.push({ itemId, count: count as number });
    }

    chests.push({ tx, ty, opened, items });
  }
  return chests;
}

function parseStorageChests(value: unknown): StorageChestData[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const chests: StorageChestData[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const tx = readNumber(entry, 'tx');
    const ty = readNumber(entry, 'ty');
    if (
      tx === null ||
      ty === null ||
      !Number.isInteger(tx) ||
      !Number.isInteger(ty)
    ) {
      return null;
    }

    const slotsRaw = entry.slots;
    if (
      !Array.isArray(slotsRaw) ||
      slotsRaw.length !== STORAGE_CHEST_SIZE
    ) {
      return null;
    }
    const slotEntries: unknown[] = slotsRaw;
    const slots: (InventorySlot | null)[] = [];
    for (let index = 0; index < STORAGE_CHEST_SIZE; index += 1) {
      const slot = parseInventorySlot(slotEntries[index]);
      if (slot === undefined) {
        return null;
      }
      slots.push(slot);
    }

    chests.push({ tx, ty, slots });
  }
  return chests;
}

const VALID_TRAP_KINDS: ReadonlySet<string> = new Set<TrapKind>([
  'boulder',
  'dart',
  'explosives',
]);

function isTrapKind(value: unknown): value is TrapKind {
  return typeof value === 'string' && VALID_TRAP_KINDS.has(value);
}

/** `null` only when the saved trap links are malformed. */
function parseTraps(value: unknown): TrapLinkData[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const traps: TrapLinkData[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const plateTx = readNumber(entry, 'plateTx');
    const plateTy = readNumber(entry, 'plateTy');
    const targetTx = readNumber(entry, 'targetTx');
    const targetTy = readNumber(entry, 'targetTy');
    const kind = entry.kind;
    const facing = readNumber(entry, 'facing');
    const cooldown = readNumber(entry, 'cooldown');
    const triggered = entry.triggered;
    if (
      plateTx === null ||
      plateTy === null ||
      targetTx === null ||
      targetTy === null ||
      !Number.isInteger(plateTx) ||
      !Number.isInteger(plateTy) ||
      !Number.isInteger(targetTx) ||
      !Number.isInteger(targetTy) ||
      plateTx < 0 ||
      plateTy < 0 ||
      targetTx < 0 ||
      targetTy < 0 ||
      !isTrapKind(kind) ||
      (facing !== 1 && facing !== -1) ||
      cooldown === null ||
      cooldown < 0 ||
      typeof triggered !== 'boolean'
    ) {
      return null;
    }
    traps.push({
      plateTx,
      plateTy,
      targetTx,
      targetTy,
      kind,
      facing,
      cooldown,
      triggered,
    });
  }
  return traps;
}

const VALID_HERB_KINDS: ReadonlySet<string> = new Set<HerbKind>([
  'daybloom',
  'moonglow',
  'blinkroot',
  'fireblossom',
]);

/** v2.23.0 accepts either an array or a `"tx,ty"` keyed object. */
function parseHerbPlots(value: unknown): Record<string, HerbPlotData> | null {
  const plots: Record<string, HerbPlotData> = {};
  const entries: unknown[] = Array.isArray(value)
    ? value
    : isRecord(value)
      ? Object.values(value)
      : [];
  if (!Array.isArray(value) && !isRecord(value)) {
    return null;
  }

  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const tx = readNumber(entry, 'tx');
    const ty = readNumber(entry, 'ty');
    const growth = readNumber(entry, 'growth');
    const kind = entry.kind;
    const bloomed = entry.bloomed;
    if (
      tx === null ||
      ty === null ||
      growth === null ||
      !Number.isInteger(tx) ||
      !Number.isInteger(ty) ||
      tx < 0 ||
      ty < 0 ||
      growth < 0 ||
      typeof kind !== 'string' ||
      !VALID_HERB_KINDS.has(kind) ||
      typeof bloomed !== 'boolean'
    ) {
      return null;
    }
    plots[`${tx},${ty}`] = {
      tx,
      ty,
      kind: kind as HerbKind,
      growth: Math.min(1, growth),
      bloomed,
    };
  }
  return plots;
}

function parseAnglerQuest(value: unknown): AnglerQuestState | null {
  if (!isRecord(value)) {
    return null;
  }
  const dayNumber = readNumber(value, 'dayNumber');
  const fishId = value.fishId;
  const fishName = value.fishName;
  const biomeHint = value.biomeHint;
  const completed = value.completed;
  if (
    dayNumber === null ||
    !Number.isInteger(dayNumber) ||
    dayNumber < 1 ||
    !isItemId(fishId) ||
    typeof fishName !== 'string' ||
    typeof biomeHint !== 'string' ||
    typeof completed !== 'boolean'
  ) {
    return null;
  }
  return { dayNumber, fishId, fishName, biomeHint, completed };
}

const VALID_NPC_KINDS: ReadonlySet<string> = new Set<NpcKind>([
  'guide',
  'merchant',
  'old_man',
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
]);

function isNpcKind(value: unknown): value is NpcKind {
  return typeof value === 'string' && VALID_NPC_KINDS.has(value);
}

function parseNpcs(value: unknown): NpcEntity[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const npcs: NpcEntity[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }

    const id = readNumber(entry, 'id');
    const kind = entry.kind;
    const name = entry.name;
    const x = readNumber(entry, 'x');
    const y = readNumber(entry, 'y');
    const vx = readNumber(entry, 'vx');
    const vy = readNumber(entry, 'vy');
    const width = readNumber(entry, 'width');
    const height = readNumber(entry, 'height');
    const facing = readNumber(entry, 'facing');
    const onGround = entry.onGround;
    const homeX = readNumber(entry, 'homeX');
    const homeY = readNumber(entry, 'homeY');
    const homeHouseTx =
      entry.homeHouseTx === undefined ? undefined : readNumber(entry, 'homeHouseTx');
    const homeHouseTy =
      entry.homeHouseTy === undefined ? undefined : readNumber(entry, 'homeHouseTy');
    const aiTimer = readNumber(entry, 'aiTimer');
    const attackCooldown = readNumber(entry, 'attackCooldown');
    const dialogueIndex = readNumber(entry, 'dialogueIndex');

    if (
      homeHouseTx === null ||
      (homeHouseTx !== undefined &&
        (!Number.isInteger(homeHouseTx) || homeHouseTx < 0)) ||
      homeHouseTy === null ||
      (homeHouseTy !== undefined &&
        (!Number.isInteger(homeHouseTy) || homeHouseTy < 0))
    ) {
      return null;
    }

    if (
      id === null ||
      !Number.isInteger(id) ||
      id < 0 ||
      !isNpcKind(kind) ||
      typeof name !== 'string' ||
      x === null ||
      y === null ||
      vx === null ||
      vy === null ||
      width === null ||
      height === null ||
      width <= 0 ||
      height <= 0 ||
      (facing !== 1 && facing !== -1) ||
      typeof onGround !== 'boolean' ||
      homeX === null ||
      homeY === null ||
      aiTimer === null ||
      aiTimer < 0 ||
      attackCooldown === null ||
      attackCooldown < 0 ||
      dialogueIndex === null ||
      !Number.isInteger(dialogueIndex) ||
      dialogueIndex < 0
    ) {
      return null;
    }

    npcs.push({
      id,
      kind,
      name,
      x,
      y,
      vx,
      vy,
      width,
      height,
      facing: facing === -1 ? -1 : 1,
      onGround,
      homeX,
      homeY,
      ...(homeHouseTx !== undefined ? { homeHouseTx } : {}),
      ...(homeHouseTy !== undefined ? { homeHouseTy } : {}),
      aiTimer,
      attackCooldown,
      dialogueIndex,
    });
  }

  return npcs;
}

function parseAccessories(value: unknown): (ItemId | null)[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const entries: unknown[] = value;
  const accessories: (ItemId | null)[] = [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    const entry = entries[index];
    if (entry === null || entry === undefined) {
      accessories.push(null);
      continue;
    }
    if (!isItemId(entry)) {
      return null;
    }
    accessories.push(entry);
  }
  return accessories;
}

/**
 * v2.20.0 independent ammo bar. The whole array is optional for legacy saves;
 * malformed present arrays are rejected. Missing/trailing entries are padded
 * with empty slots so the bar is always usable after loading.
 */
function parseAmmoSlots(value: unknown): (InventorySlot | null)[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const entries: unknown[] = value;
  const slots: (InventorySlot | null)[] = [];
  for (let index = 0; index < AMMO_SLOTS; index += 1) {
    const slot = parseInventorySlot(entries[index]);
    if (slot === undefined) {
      return null;
    }
    slots.push(slot);
  }
  return slots;
}

/**
 * Validates the per-accessory prefixes. Entries that no longer match the
 * equipped accessory (or invalid ids) are dropped to `null` so legacy or
 * hand-edited saves still load.
 */
function parseAccessoryPrefixes(
  value: unknown,
  accessories: (ItemId | null)[] | undefined,
): (ItemPrefixId | null)[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const entries: unknown[] = value;
  const prefixes: (ItemPrefixId | null)[] = [];
  for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
    const entry = entries[index];
    const accessory = accessories?.[index] ?? null;
    if (accessory !== null && isValidPrefixForItem(accessory, entry)) {
      prefixes.push(entry);
    } else if (
      accessories === undefined &&
      typeof entry === 'string' &&
      Object.prototype.hasOwnProperty.call(PREFIX_DEFS, entry) &&
      PREFIX_DEFS[entry as ItemPrefixId].pools.includes('accessory')
    ) {
      // A few legacy payloads stored prefixes without an accessories array.
      prefixes.push(entry as ItemPrefixId);
    } else {
      prefixes.push(null);
    }
  }
  return prefixes;
}

function parseInventorySlot(
  value: unknown,
): InventorySlot | null | undefined {
  if (value === null) {
    return null;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const itemId = value.itemId;
  const count = value.count;
  if (
    !isItemId(itemId) ||
    !Number.isInteger(count) ||
    (count as number) <= 0
  ) {
    return undefined;
  }

  const slot: InventorySlot = { itemId, count: count as number };
  // Old saves omit both fields; malformed modifiers are ignored, never fatal.
  const rawPrefix = value.prefix;
  if (isValidPrefixForItem(itemId, rawPrefix)) {
    slot.prefix = rawPrefix;
  }
  if (value.favorited === true) {
    slot.favorited = true;
  }
  return slot;
}

function parseInventory(value: unknown): (InventorySlot | null)[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }

  const inventory: (InventorySlot | null)[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    const slot = parseInventorySlot(entry);
    if (slot === undefined) {
      return null;
    }
    inventory.push(slot);
  }
  return inventory;
}

function parseTilesRLE(
  value: unknown,
  expectedLength: number,
): number[] | null {
  if (!Array.isArray(value) || value.length % 2 !== 0) {
    return null;
  }

  const raw: unknown[] = value;
  const rle: number[] = [];
  let total = 0;
  for (let index = 0; index < raw.length; index += 2) {
    const tile = raw[index];
    const runLength = raw[index + 1];
    if (
      !Number.isInteger(tile) ||
      !Number.isInteger(runLength) ||
      (tile as number) < 0 ||
      (tile as number) > 255 ||
      (runLength as number) <= 0
    ) {
      return null;
    }
    total += runLength as number;
    if (total > expectedLength) {
      return null;
    }
    rle.push(tile as number, runLength as number);
  }

  return total === expectedLength ? rle : null;
}

function readNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return isFiniteNumber(value) ? value : null;
}

/** `null` when the buff payload is malformed; legacy saves simply omit it. */
function parsePlayerBuffs(value: unknown): PlayerBuffs | null {
  if (!isRecord(value)) {
    return null;
  }
  const ironskinTimer = readNumber(value, 'ironskinTimer');
  const swiftnessTimer = readNumber(value, 'swiftnessTimer');
  const regenTimer = readNumber(value, 'regenTimer');
  const campfireActive = value.campfireActive;
  if (
    ironskinTimer === null ||
    swiftnessTimer === null ||
    regenTimer === null ||
    ironskinTimer < 0 ||
    swiftnessTimer < 0 ||
    regenTimer < 0 ||
    typeof campfireActive !== 'boolean'
  ) {
    return null;
  }
  return {
    ironskinTimer,
    swiftnessTimer,
    regenTimer,
    campfireActive,
  };
}

const VALID_WEATHER_KINDS: ReadonlySet<string> = new Set<WeatherKind>([
  'clear',
  'rain',
  'blizzard',
  'sandstorm',
  'windy_day',
  'thunderstorm',
]);

function isWeatherKind(value: unknown): value is WeatherKind {
  return typeof value === 'string' && VALID_WEATHER_KINDS.has(value);
}

/** `undefined` = key absent (legacy save), `null` = present but malformed. */
function readOptionalInteger(
  record: Record<string, unknown>,
  key: string,
): number | undefined | null {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value)
  ) {
    return null;
  }
  return value;
}

/** Validates one v2.9.0 underground biome rectangle against the world size. */
function parseUndergroundBiomeBox(
  value: unknown,
  width: number,
  height: number,
): UndergroundBiomeBox | null {
  if (!isRecord(value)) {
    return null;
  }
  const minTx = readNumber(value, 'minTx');
  const maxTx = readNumber(value, 'maxTx');
  const minTy = readNumber(value, 'minTy');
  const maxTy = readNumber(value, 'maxTy');
  if (
    minTx === null ||
    maxTx === null ||
    minTy === null ||
    maxTy === null ||
    !Number.isInteger(minTx) ||
    !Number.isInteger(maxTx) ||
    !Number.isInteger(minTy) ||
    !Number.isInteger(maxTy) ||
    minTx < 0 ||
    maxTx < minTx ||
    maxTx >= width ||
    minTy < 0 ||
    maxTy < minTy ||
    maxTy >= height
  ) {
    return null;
  }
  return { minTx, maxTx, minTy, maxTy };
}

/** `undefined` = omitted (legacy save), `null` = present but malformed. */
function parseUndergroundBiomes(
  value: unknown,
  width: number,
  height: number,
): UndergroundBiomeZones | undefined | null {
  if (!isRecord(value)) {
    return null;
  }
  const zones: UndergroundBiomeZones = {};

  for (const key of ['desert', 'snow', 'jungle'] as const) {
    const raw = value[key];
    if (raw === undefined) {
      continue;
    }
    const box = parseUndergroundBiomeBox(raw, width, height);
    if (!box) {
      return null;
    }
    zones[key] = box;
  }

  if (value.hives !== undefined) {
    if (!Array.isArray(value.hives)) {
      return null;
    }
    const hives: UndergroundBiomeBox[] = [];
    for (const entry of value.hives) {
      const box = parseUndergroundBiomeBox(entry, width, height);
      if (!box) {
        return null;
      }
      hives.push(box);
    }
    zones.hives = hives;
  }

  return zones;
}

function isIntegerInRange(
  value: number | null,
  min: number,
  max: number,
): value is number {
  return (
    value !== null &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/** v2.17.0 jungle temple metadata: `null` only when present but malformed. */
function parseJungleTempleData(
  value: unknown,
  width: number,
  height: number,
): JungleTempleData | null {
  if (!isRecord(value)) {
    return null;
  }
  const minTx = readNumber(value, 'minTx');
  const maxTx = readNumber(value, 'maxTx');
  const minTy = readNumber(value, 'minTy');
  const maxTy = readNumber(value, 'maxTy');
  const doorTx = readNumber(value, 'doorTx');
  const doorTy = readNumber(value, 'doorTy');
  const altarTx = readNumber(value, 'altarTx');
  const altarTy = readNumber(value, 'altarTy');
  const bossRoomMinTx = readNumber(value, 'bossRoomMinTx');
  const bossRoomMaxTx = readNumber(value, 'bossRoomMaxTx');
  const bossRoomMinTy = readNumber(value, 'bossRoomMinTy');
  const bossRoomMaxTy = readNumber(value, 'bossRoomMaxTy');
  const unlocked = value.unlocked;
  if (
    !isIntegerInRange(minTx, 0, width - 1) ||
    !isIntegerInRange(maxTx, 0, width - 1) ||
    !isIntegerInRange(minTy, 0, height - 1) ||
    !isIntegerInRange(maxTy, 0, height - 1) ||
    !isIntegerInRange(doorTx, 0, width - 1) ||
    !isIntegerInRange(doorTy, 0, height - 1) ||
    !isIntegerInRange(altarTx, 0, width - 1) ||
    !isIntegerInRange(altarTy, 0, height - 1) ||
    !isIntegerInRange(bossRoomMinTx, 0, width - 1) ||
    !isIntegerInRange(bossRoomMaxTx, 0, width - 1) ||
    !isIntegerInRange(bossRoomMinTy, 0, height - 1) ||
    !isIntegerInRange(bossRoomMaxTy, 0, height - 1) ||
    maxTx < minTx ||
    maxTy < minTy ||
    bossRoomMaxTx < bossRoomMinTx ||
    bossRoomMaxTy < bossRoomMinTy ||
    typeof unlocked !== 'boolean'
  ) {
    return null;
  }
  return {
    minTx,
    maxTx,
    minTy,
    maxTy,
    doorTx,
    doorTy,
    unlocked,
    altarTx,
    altarTy,
    bossRoomMinTx,
    bossRoomMaxTx,
    bossRoomMinTy,
    bossRoomMaxTy,
  };
}

/** v2.17.0 aether shimmer lake metadata: `null` only when malformed. */
function parseAetherShimmerData(
  value: unknown,
  width: number,
  height: number,
): AetherShimmerData | null {
  if (!isRecord(value)) {
    return null;
  }
  const centerTx = readNumber(value, 'centerTx');
  const centerTy = readNumber(value, 'centerTy');
  const minTx = readNumber(value, 'minTx');
  const maxTx = readNumber(value, 'maxTx');
  const minTy = readNumber(value, 'minTy');
  const maxTy = readNumber(value, 'maxTy');
  const poolMinTx = readNumber(value, 'poolMinTx');
  const poolMaxTx = readNumber(value, 'poolMaxTx');
  const poolSurfaceTy = readNumber(value, 'poolSurfaceTy');
  const poolBottomTy = readNumber(value, 'poolBottomTy');
  if (
    !isIntegerInRange(centerTx, 0, width - 1) ||
    !isIntegerInRange(centerTy, 0, height - 1) ||
    !isIntegerInRange(minTx, 0, width - 1) ||
    !isIntegerInRange(maxTx, 0, width - 1) ||
    !isIntegerInRange(minTy, 0, height - 1) ||
    !isIntegerInRange(maxTy, 0, height - 1) ||
    !isIntegerInRange(poolMinTx, 0, width - 1) ||
    !isIntegerInRange(poolMaxTx, 0, width - 1) ||
    !isIntegerInRange(poolSurfaceTy, 0, height - 1) ||
    !isIntegerInRange(poolBottomTy, 0, height - 1) ||
    maxTx < minTx ||
    maxTy < minTy ||
    poolMaxTx < poolMinTx ||
    poolBottomTy < poolSurfaceTy
  ) {
    return null;
  }
  return {
    centerTx,
    centerTy,
    minTx,
    maxTx,
    minTy,
    maxTy,
    poolMinTx,
    poolMaxTx,
    poolSurfaceTy,
    poolBottomTy,
  };
}

/** v2.17.0 shimmer permanent upgrades: only `true` flags are meaningful. */
function parseShimmerPermaBuffs(value: unknown): ShimmerPermaBuffs | null {
  if (!isRecord(value)) {
    return null;
  }
  const buffs: ShimmerPermaBuffs = {};
  for (const key of ['vitalCrystal', 'arcaneCrystal', 'ambrosia'] as const) {
    const raw = value[key];
    if (raw === undefined) {
      continue;
    }
    if (typeof raw !== 'boolean') {
      return null;
    }
    if (raw) {
      buffs[key] = true;
    }
  }
  return buffs;
}

/** `undefined` = omitted (legacy save), `null` = present but malformed. */
function parseUndergroundCorruptionZone(
  value: unknown,
  width: number,
  height: number,
): UndergroundCorruptionZone | undefined | null {
  if (!isRecord(value)) {
    return null;
  }
  const originTx = readNumber(value, 'originTx');
  const topTx = readNumber(value, 'topTx');
  const minTy = readNumber(value, 'minTy');
  const maxTy = readNumber(value, 'maxTy');
  const halfWidth = readNumber(value, 'halfWidth');
  if (
    originTx === null ||
    topTx === null ||
    minTy === null ||
    maxTy === null ||
    halfWidth === null ||
    !Number.isInteger(originTx) ||
    !Number.isInteger(topTx) ||
    !Number.isInteger(minTy) ||
    !Number.isInteger(maxTy) ||
    !Number.isInteger(halfWidth) ||
    originTx < 0 ||
    originTx >= width ||
    topTx < 0 ||
    topTx >= width ||
    minTy < 0 ||
    maxTy < minTy ||
    maxTy >= height ||
    halfWidth < 0
  ) {
    return null;
  }
  return { originTx, topTx, minTy, maxTy, halfWidth };
}

/** The Hallow uses the same diagonal-stripe shape as underground corruption. */
function parseUndergroundHallowZone(
  value: unknown,
  width: number,
  height: number,
): UndergroundHallowZone | undefined | null {
  return parseUndergroundCorruptionZone(value, width, height);
}

/** `undefined` = omitted (legacy save), `null` = present but malformed. */
function parseOceanData(
  value: unknown,
): OceanWorldData | undefined | null {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    return null;
  }
  const westOceanEndX = readNumber(value, 'westOceanEndX');
  const eastOceanStartX = readNumber(value, 'eastOceanStartX');
  const westShoreX = readNumber(value, 'westShoreX');
  const westSeaLevelY = readNumber(value, 'westSeaLevelY');
  const westBeachTx = readNumber(value, 'westBeachTx');
  const westDeepFloorY = readNumber(value, 'westDeepFloorY');
  const eastShoreX = readNumber(value, 'eastShoreX');
  const eastSeaLevelY = readNumber(value, 'eastSeaLevelY');
  const eastBeachTx = readNumber(value, 'eastBeachTx');
  const eastDeepFloorY = readNumber(value, 'eastDeepFloorY');
  if (
    westOceanEndX === null ||
    eastOceanStartX === null ||
    westShoreX === null ||
    westSeaLevelY === null ||
    westBeachTx === null ||
    westDeepFloorY === null ||
    eastShoreX === null ||
    eastSeaLevelY === null ||
    eastBeachTx === null ||
    eastDeepFloorY === null
  ) {
    return null;
  }
  return {
    westOceanEndX,
    eastOceanStartX,
    westShoreX,
    westSeaLevelY,
    westBeachTx,
    westDeepFloorY,
    eastShoreX,
    eastSeaLevelY,
    eastBeachTx,
    eastDeepFloorY,
  };
}

function parseWeather(value: unknown): WeatherState | null {
  if (!isRecord(value)) {
    return null;
  }
  const kind = value.kind;
  const intensity = readNumber(value, 'intensity');
  const windSpeed = readNumber(value, 'windSpeed');
  const timer = readNumber(value, 'timer');
  const nextChangeTimer = readNumber(value, 'nextChangeTimer');
  const lightningFlash = readNumber(value, 'lightningFlash');
  if (
    !isWeatherKind(kind) ||
    intensity === null ||
    windSpeed === null ||
    timer === null ||
    nextChangeTimer === null ||
    lightningFlash === null
  ) {
    return null;
  }
  return {
    kind,
    intensity,
    windSpeed,
    timer,
    nextChangeTimer,
    lightningFlash,
  };
}

const VALID_PYLON_BIOMES: ReadonlySet<string> = new Set<PylonBiome>([
  'forest',
  'snow',
  'desert',
  'jungle',
]);

function isPylonBiome(value: unknown): value is PylonBiome {
  return typeof value === 'string' && VALID_PYLON_BIOMES.has(value);
}

/** Returns `null` only when the saved pylon array is malformed. */
function parsePylons(value: unknown): PylonNode[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const pylons: PylonNode[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const biome = entry.biome;
    const tx = readNumber(entry, 'tx');
    const ty = readNumber(entry, 'ty');
    const name = entry.name;
    if (
      !isPylonBiome(biome) ||
      tx === null ||
      ty === null ||
      !Number.isInteger(tx) ||
      !Number.isInteger(ty) ||
      tx < 0 ||
      ty < 0 ||
      typeof name !== 'string'
    ) {
      return null;
    }
    pylons.push({ biome, tx, ty, name });
  }
  return pylons;
}

const VALID_PILLAR_KINDS: ReadonlySet<string> = new Set<PillarKind>([
  'solar',
  'vortex',
  'nebula',
  'stardust',
]);

function isPillarKind(value: unknown): value is PillarKind {
  return typeof value === 'string' && VALID_PILLAR_KINDS.has(value);
}

/** `null` only when the saved celestial pillar array is malformed. */
function parseLunarPillars(value: unknown): PillarEntity[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const pillars: PillarEntity[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return null;
    }
    const kind = entry.kind;
    const name = entry.name;
    const x = readNumber(entry, 'x');
    const y = readNumber(entry, 'y');
    const hp = readNumber(entry, 'hp');
    const maxHp = readNumber(entry, 'maxHp');
    const shieldKills = readNumber(entry, 'shieldKills');
    const shieldTarget = readNumber(entry, 'shieldTarget');
    const invulnTimer = readNumber(entry, 'invulnTimer');
    const spawnTimer = readNumber(entry, 'spawnTimer');
    const pulseTimer = readNumber(entry, 'pulseTimer');
    const shieldBroken = entry.shieldBroken;
    const alive = entry.alive;
    if (
      !isPillarKind(kind) ||
      typeof name !== 'string' ||
      x === null ||
      y === null ||
      hp === null ||
      maxHp === null ||
      maxHp <= 0 ||
      hp < 0 ||
      shieldKills === null ||
      !Number.isInteger(shieldKills) ||
      shieldKills < 0 ||
      shieldTarget === null ||
      !Number.isInteger(shieldTarget) ||
      shieldTarget < 0 ||
      invulnTimer === null ||
      invulnTimer < 0 ||
      spawnTimer === null ||
      spawnTimer < 0 ||
      pulseTimer === null ||
      pulseTimer < 0 ||
      typeof shieldBroken !== 'boolean' ||
      typeof alive !== 'boolean'
    ) {
      return null;
    }
    pillars.push({
      kind,
      name,
      x,
      y,
      hp,
      maxHp,
      shieldKills,
      shieldTarget,
      invulnTimer,
      spawnTimer,
      pulseTimer,
      shieldBroken,
      alive,
    });
  }
  return pillars;
}

/** v1.4.0 lunar event: optional for backward compatibility, strict when present. */
function parseLunarEvent(value: unknown): LunarEventState | null {
  if (!isRecord(value)) {
    return null;
  }
  const active = value.active;
  const clearedCount = readNumber(value, 'clearedCount');
  const pillars = parseLunarPillars(value.pillars);
  if (
    typeof active !== 'boolean' ||
    clearedCount === null ||
    !Number.isInteger(clearedCount) ||
    clearedCount < 0 ||
    !pillars
  ) {
    return null;
  }
  return { active, pillars, clearedCount };
}

const VALID_MINION_KINDS: ReadonlySet<string> = new Set<MinionKind>([
  'baby_slime',
  'mini_twins',
  'stardust_dragon',
]);

function isMinionKind(value: unknown): value is MinionKind {
  return typeof value === 'string' && VALID_MINION_KINDS.has(value);
}

/** Returns `null` only when the saved minion kind array is malformed. */
function parseMinionKinds(value: unknown): MinionKind[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const kinds: MinionKind[] = [];
  const entries: unknown[] = value;
  for (const entry of entries) {
    if (!isMinionKind(entry)) {
      return null;
    }
    kinds.push(entry);
  }
  return kinds;
}

interface RestoredMinionStats {
  width: number;
  height: number;
  damage: number;
}

const RESTORED_MINION_STATS: Record<MinionKind, RestoredMinionStats> = {
  baby_slime: { width: 14, height: 12, damage: 12 },
  mini_twins: { width: 16, height: 16, damage: 28 },
  stardust_dragon: { width: 22, height: 18, damage: 48 },
};

function createRestoredMinion(
  kind: MinionKind,
  index: number,
  playerX: number,
  playerY: number,
  id: number,
): MinionEntity {
  const stats = RESTORED_MINION_STATS[kind];
  const column = index % 3;
  const row = Math.floor(index / 3);
  const x = playerX + (column - 1) * 18;
  const y = playerY - 26 - row * 16;
  const trail =
    kind === 'stardust_dragon'
      ? Array.from({ length: 10 }, (_, point) => ({
          x: x - 4 - point * 3,
          y: y + Math.sin(point * 0.7) * 3,
        }))
      : undefined;
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    damage: stats.damage,
    facing: 1,
    onGround: false,
    attackCooldown: 0,
    animTimer: 0,
    trail,
  };
}

export function deserializeGameState(json: string, state: GameState): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return false;
  }

  if (!isRecord(parsed)) {
    return false;
  }

  const seed = readNumber(parsed, 'seed');
  const width = readNumber(parsed, 'width');
  const height = readNumber(parsed, 'height');
  if (
    seed === null ||
    width === null ||
    height === null ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isSafeInteger(width * height)
  ) {
    return false;
  }

  const expectedLength = width * height;

  // New compact Base64 payload first, then fall back to the legacy decimal RLE.
  let tiles: Uint8Array | null = null;
  if (typeof parsed.tilesB64 === 'string') {
    tiles = parseTilesBase64(parsed.tilesB64, expectedLength);
  }
  if (!tiles && parsed.tilesRLE !== undefined) {
    const rle = parseTilesRLE(parsed.tilesRLE, expectedLength);
    if (rle) {
      tiles = decodeTilesRLE(rle, expectedLength);
    }
  }
  if (!tiles) {
    return false;
  }

  let walls: Uint8Array | undefined;
  if (parsed.wallsB64 !== undefined || parsed.wallsRLE !== undefined) {
    let restoredWalls: Uint8Array | null = null;
    if (typeof parsed.wallsB64 === 'string') {
      restoredWalls = parseTilesBase64(parsed.wallsB64, expectedLength);
    }
    if (!restoredWalls && parsed.wallsRLE !== undefined) {
      const wallsRle = parseTilesRLE(parsed.wallsRLE, expectedLength);
      if (wallsRle) {
        restoredWalls = decodeTilesRLE(wallsRle, expectedLength);
      }
    }
    if (!restoredWalls) {
      return false;
    }
    walls = restoredWalls;
  }

  let tileSlopes: Uint8Array | undefined;
  if (parsed.tileSlopesB64 !== undefined) {
    if (typeof parsed.tileSlopesB64 !== 'string') {
      return false;
    }
    const restoredSlopes = parseTilesBase64(
      parsed.tileSlopesB64,
      expectedLength,
    );
    if (!restoredSlopes) {
      return false;
    }
    tileSlopes = restoredSlopes;
  }

  const surfaceRaw = parsed.surfaceHeights;
  if (!Array.isArray(surfaceRaw) || surfaceRaw.length !== width) {
    return false;
  }
  const surfaceEntries: unknown[] = surfaceRaw;
  const surfaceHeights = new Int16Array(width);
  for (let index = 0; index < width; index += 1) {
    const value = surfaceEntries[index];
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      return false;
    }
    surfaceHeights[index] = value as number;
  }

  let corruptionStartX: number | undefined;
  if (parsed.corruptionStartX !== undefined) {
    const value = readNumber(parsed, 'corruptionStartX');
    if (value === null || !Number.isInteger(value) || value < 0) {
      return false;
    }
    corruptionStartX = value;
  }

  // v1.0.0 surface biome bands are optional so legacy saves still load.
  const snowStartX = readOptionalInteger(parsed, 'snowStartX');
  const snowEndX = readOptionalInteger(parsed, 'snowEndX');
  const desertStartX = readOptionalInteger(parsed, 'desertStartX');
  const desertEndX = readOptionalInteger(parsed, 'desertEndX');
  const jungleStartX = readOptionalInteger(parsed, 'jungleStartX');
  const jungleEndX = readOptionalInteger(parsed, 'jungleEndX');
  // v2.12.0 ocean metadata is optional so pre-ocean saves keep loading.
  const westOceanEndX = readOptionalInteger(parsed, 'westOceanEndX');
  const eastOceanStartX = readOptionalInteger(parsed, 'eastOceanStartX');
  if (
    snowStartX === null ||
    snowEndX === null ||
    desertStartX === null ||
    desertEndX === null ||
    jungleStartX === null ||
    jungleEndX === null ||
    westOceanEndX === null ||
    eastOceanStartX === null
  ) {
    return false;
  }

  const oceanData = parseOceanData(parsed.oceanData);
  if (oceanData === null) {
    return false;
  }

  let underworldStartY: number | undefined;
  if (parsed.underworldStartY !== undefined) {
    const value = readNumber(parsed, 'underworldStartY');
    if (
      value === null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > height
    ) {
      return false;
    }
    underworldStartY = value;
  }

  // v2.9.0 underground biome metadata is optional so older saves are untouched.
  let hardmodeCorruptionUnlocked: boolean | undefined;
  if (parsed.hardmodeCorruptionUnlocked !== undefined) {
    if (typeof parsed.hardmodeCorruptionUnlocked !== 'boolean') {
      return false;
    }
    hardmodeCorruptionUnlocked = parsed.hardmodeCorruptionUnlocked;
  }

  let undergroundCorruptionZone: UndergroundCorruptionZone | undefined;
  if (parsed.undergroundCorruptionZone !== undefined) {
    const parsedZone = parseUndergroundCorruptionZone(
      parsed.undergroundCorruptionZone,
      width,
      height,
    );
    if (!parsedZone) {
      return false;
    }
    undergroundCorruptionZone = parsedZone;
  }

  // v2.22.0 world evil is optional and defaults to classic corruption.
  let evilType: WorldEvilType = 'corruption';
  if (parsed.evilType !== undefined) {
    if (parsed.evilType !== 'corruption' && parsed.evilType !== 'crimson') {
      return false;
    }
    evilType = parsed.evilType;
  }

  let brainDefeated = false;
  if (parsed.brainDefeated !== undefined) {
    if (typeof parsed.brainDefeated !== 'boolean') {
      return false;
    }
    brainDefeated = parsed.brainDefeated;
  }

  // v3.x hardmode Hallow metadata is optional so older saves still load.
  let hardmodeHallowUnlocked: boolean | undefined;
  if (parsed.hardmodeHallowUnlocked !== undefined) {
    if (typeof parsed.hardmodeHallowUnlocked !== 'boolean') {
      return false;
    }
    hardmodeHallowUnlocked = parsed.hardmodeHallowUnlocked;
  }

  const hallowStartX = readOptionalInteger(parsed, 'hallowStartX');
  const hallowEndX = readOptionalInteger(parsed, 'hallowEndX');
  if (
    hallowStartX === null ||
    hallowEndX === null ||
    (hallowStartX !== undefined && hallowStartX < 0) ||
    (hallowEndX !== undefined && hallowEndX < 0)
  ) {
    return false;
  }

  let hallowZone: UndergroundHallowZone | undefined;
  if (parsed.hallowZone !== undefined) {
    const parsedHallowZone = parseUndergroundHallowZone(
      parsed.hallowZone,
      width,
      height,
    );
    if (!parsedHallowZone) {
      return false;
    }
    hallowZone = parsedHallowZone;
  }

  let undergroundBiomes: UndergroundBiomeZones | undefined;
  if (parsed.undergroundBiomes !== undefined) {
    const parsedBiomes = parseUndergroundBiomes(
      parsed.undergroundBiomes,
      width,
      height,
    );
    if (!parsedBiomes) {
      return false;
    }
    undergroundBiomes = parsedBiomes;
  }

  // v2.17.0 exploration fog is optional so older saves start fully unexplored.
  let exploredFog: Uint8Array | undefined;
  if (parsed.exploredFogB64 !== undefined) {
    if (typeof parsed.exploredFogB64 !== 'string') {
      return false;
    }
    const { byteLength } = getFogDimensions({ width, height });
    const restoredFog = parseTilesBase64(parsed.exploredFogB64, byteLength);
    if (!restoredFog) {
      return false;
    }
    exploredFog = restoredFog;
  }

  // v2.17.0 landmark metadata is optional so pre-2.17.0 saves keep loading.
  let templeData: JungleTempleData | undefined;
  if (parsed.templeData !== undefined) {
    const parsedTemple = parseJungleTempleData(
      parsed.templeData,
      width,
      height,
    );
    if (!parsedTemple) {
      return false;
    }
    templeData = parsedTemple;
  }

  let shimmerData: AetherShimmerData | undefined;
  if (parsed.shimmerData !== undefined) {
    const parsedShimmer = parseAetherShimmerData(
      parsed.shimmerData,
      width,
      height,
    );
    if (!parsedShimmer) {
      return false;
    }
    shimmerData = parsedShimmer;
  }

  let dungeonEntranceX: number | undefined;
  if (parsed.dungeonEntranceX !== undefined) {
    const value = readNumber(parsed, 'dungeonEntranceX');
    if (
      value === null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value >= width
    ) {
      return false;
    }
    dungeonEntranceX = value;
  }

  let dungeonEntranceY: number | undefined;
  if (parsed.dungeonEntranceY !== undefined) {
    const value = readNumber(parsed, 'dungeonEntranceY');
    if (
      value === null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value >= height
    ) {
      return false;
    }
    dungeonEntranceY = value;
  }

  let chests: ChestData[] | undefined;
  if (parsed.chests !== undefined) {
    const parsedChests = parseChests(parsed.chests);
    if (!parsedChests) {
      return false;
    }
    chests = parsedChests;
  }

  let storageChests: StorageChestData[] | undefined;
  if (parsed.storageChests !== undefined) {
    const parsedStorageChests = parseStorageChests(parsed.storageChests);
    if (!parsedStorageChests) {
      return false;
    }
    storageChests = parsedStorageChests;
  }

  let traps: TrapLinkData[] | undefined;
  if (parsed.traps !== undefined) {
    const parsedTraps = parseTraps(parsed.traps);
    if (!parsedTraps) {
      return false;
    }
    traps = parsedTraps;
  }

  // v2.23.0 herb farm plots & angler progress are optional for legacy saves.
  let herbPlots: Record<string, HerbPlotData> | undefined;
  if (parsed.herbPlots !== undefined) {
    const parsedHerbPlots = parseHerbPlots(parsed.herbPlots);
    if (!parsedHerbPlots) {
      return false;
    }
    herbPlots = parsedHerbPlots;
  }

  let anglerQuest: AnglerQuestState | undefined;
  if (parsed.anglerQuest !== undefined) {
    const parsedAnglerQuest = parseAnglerQuest(parsed.anglerQuest);
    if (!parsedAnglerQuest) {
      return false;
    }
    anglerQuest = parsedAnglerQuest;
  }

  let anglerQuestsCompleted = 0;
  if (parsed.anglerQuestsCompleted !== undefined) {
    const value = readNumber(parsed, 'anglerQuestsCompleted');
    if (value === null || value < 0) {
      return false;
    }
    anglerQuestsCompleted = Math.floor(value);
  }

  const playerRaw = parsed.player;
  if (!isRecord(playerRaw)) {
    return false;
  }
  const x = readNumber(playerRaw, 'x');
  const y = readNumber(playerRaw, 'y');
  const hp = readNumber(playerRaw, 'hp');
  const maxHp = readNumber(playerRaw, 'maxHp');
  const spawnX = readNumber(playerRaw, 'spawnX');
  const spawnY = readNumber(playerRaw, 'spawnY');
  if (
    x === null ||
    y === null ||
    hp === null ||
    maxHp === null ||
    maxHp <= 0 ||
    spawnX === null ||
    spawnY === null
  ) {
    return false;
  }

  const inventory = parseInventory(playerRaw.inventory);
  if (!inventory) {
    return false;
  }

  let trashSlot: InventorySlot | null = null;
  if (
    playerRaw.trashSlot !== undefined &&
    playerRaw.trashSlot !== null
  ) {
    const parsedTrashSlot = parseInventorySlot(playerRaw.trashSlot);
    if (parsedTrashSlot === undefined || parsedTrashSlot === null) {
      return false;
    }
    trashSlot = parsedTrashSlot;
  }

  const selectedSlotRaw = readNumber(playerRaw, 'selectedSlot');
  if (
    selectedSlotRaw === null ||
    !Number.isInteger(selectedSlotRaw) ||
    selectedSlotRaw < 0 ||
    selectedSlotRaw >= inventory.length
  ) {
    return false;
  }

  let mountedSlime = false;
  if (playerRaw.mountedSlime !== undefined) {
    if (typeof playerRaw.mountedSlime !== 'boolean') {
      return false;
    }
    mountedSlime = playerRaw.mountedSlime;
  }

  let mountedUfo = false;
  if (playerRaw.mountedUfo !== undefined) {
    if (typeof playerRaw.mountedUfo !== 'boolean') {
      return false;
    }
    mountedUfo = playerRaw.mountedUfo;
  }

  // v1.3.0 buff timers are optional so pre-1.3.0 saves keep loading cleanly.
  const restoredBuffs = parsePlayerBuffs(playerRaw.buffs) ?? createInitialBuffs();

  // v2.17.0 shimmer upgrades are optional; missing flags simply stay false.
  let shimmerPermaBuffs: ShimmerPermaBuffs | undefined;
  if (playerRaw.shimmerPermaBuffs !== undefined) {
    const parsedPermaBuffs = parseShimmerPermaBuffs(
      playerRaw.shimmerPermaBuffs,
    );
    if (!parsedPermaBuffs) {
      return false;
    }
    shimmerPermaBuffs = parsedPermaBuffs;
  }

  const equippedRaw = playerRaw.equippedArmor;
  let equippedArmor: ItemId | null;
  if (equippedRaw === null) {
    equippedArmor = null;
  } else if (isItemId(equippedRaw)) {
    equippedArmor = equippedRaw;
  } else {
    return false;
  }

  // v2.18.0 vanity transmog is optional: legacy saves simply load `null`, and
  // a malformed or non-vanity id is rejected rather than silently equipped.
  let equippedVanityArmor: ItemId | null = null;
  if (
    playerRaw.equippedVanityArmor !== undefined &&
    playerRaw.equippedVanityArmor !== null
  ) {
    const vanityRaw = playerRaw.equippedVanityArmor;
    if (!isItemId(vanityRaw) || !isVanityEquippableItem(vanityRaw)) {
      return false;
    }
    equippedVanityArmor = vanityRaw;
  }

  let mana: number | undefined;
  if (playerRaw.mana !== undefined) {
    const value = readNumber(playerRaw, 'mana');
    if (value === null || value < 0) {
      return false;
    }
    mana = value;
  }

  let maxMana: number | undefined;
  if (playerRaw.maxMana !== undefined) {
    const value = readNumber(playerRaw, 'maxMana');
    if (value === null || value < 0) {
      return false;
    }
    maxMana = value;
  }

  let coins = 0;
  if (playerRaw.coins !== undefined) {
    const value = readNumber(playerRaw, 'coins');
    if (value === null || value < 0) {
      return false;
    }
    coins = Math.floor(value);
  }

  let npcs: NpcEntity[] | undefined;
  if (parsed.npcs !== undefined) {
    const parsedNpcs = parseNpcs(parsed.npcs);
    if (!parsedNpcs) {
      return false;
    }
    npcs = parsedNpcs;
  }

  let accessories: (ItemId | null)[] | undefined;
  if (playerRaw.accessories !== undefined) {
    const parsedAccessories = parseAccessories(playerRaw.accessories);
    if (!parsedAccessories) {
      return false;
    }
    accessories = parsedAccessories;
  }

  let accessoryPrefixes: (ItemPrefixId | null)[] | undefined;
  if (playerRaw.accessoryPrefixes !== undefined) {
    const parsedAccessoryPrefixes = parseAccessoryPrefixes(
      playerRaw.accessoryPrefixes,
      accessories,
    );
    if (!parsedAccessoryPrefixes) {
      return false;
    }
    accessoryPrefixes = parsedAccessoryPrefixes;
  }

  let ammoSlots: (InventorySlot | null)[] | undefined;
  if (playerRaw.ammoSlots !== undefined) {
    const parsedAmmoSlots = parseAmmoSlots(playerRaw.ammoSlots);
    if (!parsedAmmoSlots) {
      return false;
    }
    ammoSlots = parsedAmmoSlots;
  }

  const timeRaw = parsed.time;
  if (!isRecord(timeRaw)) {
    return false;
  }
  const dayTime = readNumber(timeRaw, 'dayTime');
  const dayCount = readNumber(timeRaw, 'dayCount');
  if (dayTime === null || dayCount === null) {
    return false;
  }
  const ambientLight =
    readNumber(timeRaw, 'ambientLight') ?? computeAmbientLight(dayTime);

  const bossRaw = parsed.boss;
  if (!isRecord(bossRaw)) {
    return false;
  }
  const defeated = bossRaw.defeated;
  const defeatedCount = readNumber(bossRaw, 'defeatedCount');
  if (typeof defeated !== 'boolean' || defeatedCount === null || defeatedCount < 0) {
    return false;
  }

  let wormDefeated: boolean | undefined;
  let wormDefeatedCount: number | undefined;
  if (parsed.wormBoss !== undefined) {
    const wormRaw = parsed.wormBoss;
    if (!isRecord(wormRaw)) {
      return false;
    }
    const wormDefeatedValue = wormRaw.defeated;
    const wormCountValue = readNumber(wormRaw, 'defeatedCount');
    if (
      typeof wormDefeatedValue !== 'boolean' ||
      wormCountValue === null ||
      wormCountValue < 0
    ) {
      return false;
    }
    wormDefeated = wormDefeatedValue;
    wormDefeatedCount = Math.floor(wormCountValue);
  }

  let wallDefeated: boolean | undefined;
  let wallDefeatedCount: number | undefined;
  if (parsed.wallBoss !== undefined) {
    const wallRaw = parsed.wallBoss;
    if (!isRecord(wallRaw)) {
      return false;
    }
    const wallDefeatedValue = wallRaw.defeated;
    const wallCountValue = readNumber(wallRaw, 'defeatedCount');
    if (
      typeof wallDefeatedValue !== 'boolean' ||
      wallCountValue === null ||
      wallCountValue < 0
    ) {
      return false;
    }
    wallDefeated = wallDefeatedValue;
    wallDefeatedCount = Math.floor(wallCountValue);
  }

  let kingDefeated: boolean | undefined;
  let kingDefeatedCount: number | undefined;
  if (parsed.kingSlime !== undefined) {
    const kingRaw = parsed.kingSlime;
    if (!isRecord(kingRaw)) {
      return false;
    }
    const kingDefeatedValue = kingRaw.defeated;
    const kingCountValue = readNumber(kingRaw, 'defeatedCount');
    if (
      typeof kingDefeatedValue !== 'boolean' ||
      kingCountValue === null ||
      kingCountValue < 0
    ) {
      return false;
    }
    kingDefeated = kingDefeatedValue;
    kingDefeatedCount = Math.floor(kingCountValue);
  }

  let skeletronDefeated: boolean | undefined;
  let skeletronDefeatedCount: number | undefined;
  if (parsed.skeletron !== undefined) {
    const skeletronRaw = parsed.skeletron;
    if (!isRecord(skeletronRaw)) {
      return false;
    }
    const defeatedValue = skeletronRaw.defeated;
    const countValue = readNumber(skeletronRaw, 'defeatedCount');
    if (
      typeof defeatedValue !== 'boolean' ||
      countValue === null ||
      countValue < 0
    ) {
      return false;
    }
    skeletronDefeated = defeatedValue;
    skeletronDefeatedCount = Math.floor(countValue);
  }

  let twinsDefeated: boolean | undefined;
  let twinsDefeatedCount: number | undefined;
  if (parsed.twinsBoss !== undefined) {
    const twinsRaw = parsed.twinsBoss;
    if (!isRecord(twinsRaw)) {
      return false;
    }
    const defeatedValue = twinsRaw.defeated;
    const countValue = readNumber(twinsRaw, 'defeatedCount');
    if (
      typeof defeatedValue !== 'boolean' ||
      countValue === null ||
      countValue < 0
    ) {
      return false;
    }
    twinsDefeated = defeatedValue;
    twinsDefeatedCount = Math.floor(countValue);
  }

  let destroyerDefeated: boolean | undefined;
  let destroyerDefeatedCount: number | undefined;
  if (parsed.destroyerBoss !== undefined) {
    const raw = parsed.destroyerBoss;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    destroyerDefeated = def;
    destroyerDefeatedCount = Math.floor(cnt);
  }

  let primeDefeated: boolean | undefined;
  let primeDefeatedCount: number | undefined;
  if (parsed.skeletronPrime !== undefined) {
    const raw = parsed.skeletronPrime;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    primeDefeated = def;
    primeDefeatedCount = Math.floor(cnt);
  }

  let moonLordDefeated: boolean | undefined;
  let moonLordDefeatedCount: number | undefined;
  if (parsed.moonLord !== undefined) {
    const raw = parsed.moonLord;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    moonLordDefeated = def;
    moonLordDefeatedCount = Math.floor(cnt);
  }

  let queenBeeDefeated: boolean | undefined;
  let queenBeeDefeatedCount: number | undefined;
  if (parsed.queenBee !== undefined) {
    const raw = parsed.queenBee;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    queenBeeDefeated = def;
    queenBeeDefeatedCount = Math.floor(cnt);
  }

  let planteraDefeated: boolean | undefined;
  let planteraDefeatedCount: number | undefined;
  if (parsed.plantera !== undefined) {
    const raw = parsed.plantera;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    planteraDefeated = def;
    planteraDefeatedCount = Math.floor(cnt);
  }

  let queenSlimeDefeated: boolean | undefined;
  let queenSlimeDefeatedCount: number | undefined;
  if (parsed.queenSlime !== undefined) {
    const raw = parsed.queenSlime;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    queenSlimeDefeated = def;
    queenSlimeDefeatedCount = Math.floor(cnt);
  }

  let golemDefeated: boolean | undefined;
  let golemDefeatedCount: number | undefined;
  if (parsed.golem !== undefined) {
    const raw = parsed.golem;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    golemDefeated = def;
    golemDefeatedCount = Math.floor(cnt);
  }

  let dukeFishronDefeated: boolean | undefined;
  let dukeFishronDefeatedCount: number | undefined;
  if (parsed.dukeFishron !== undefined) {
    const raw = parsed.dukeFishron;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    dukeFishronDefeated = def;
    dukeFishronDefeatedCount = Math.floor(cnt);
  }

  let empressOfLightDefeated: boolean | undefined;
  let empressOfLightDefeatedCount: number | undefined;
  if (parsed.empressOfLight !== undefined) {
    const raw = parsed.empressOfLight;
    if (!isRecord(raw)) return false;
    const def = raw.defeated;
    const cnt = readNumber(raw, 'defeatedCount');
    if (typeof def !== 'boolean' || cnt === null || cnt < 0) return false;
    empressOfLightDefeated = def;
    empressOfLightDefeatedCount = Math.floor(cnt);
  }

  let hardmodeUnlocked: boolean | undefined;
  if (parsed.hardmodeUnlocked !== undefined) {
    if (typeof parsed.hardmodeUnlocked !== 'boolean') {
      return false;
    }
    hardmodeUnlocked = parsed.hardmodeUnlocked;
  }

  let hardmodeOresBlessed: boolean | undefined;
  if (parsed.hardmodeOresBlessed !== undefined) {
    if (typeof parsed.hardmodeOresBlessed !== 'boolean') {
      return false;
    }
    hardmodeOresBlessed = parsed.hardmodeOresBlessed;
  }

  // Legacy saves predate invasions: missing counts default to zero.
  let invasionCleared: Record<InvasionKind, number> | undefined;
  if (parsed.invasionCleared !== undefined) {
    const raw = parsed.invasionCleared;
    if (!isRecord(raw)) {
      return false;
    }
    const counts: Record<InvasionKind, number> = {
      blood_moon: 0,
      goblin_army: 0,
      martian_madness: 0,
      solar_eclipse: 0,
      pirate_invasion: 0,
      pumpkin_moon: 0,
      frost_moon: 0,
    };
    for (const kind of [
      'blood_moon',
      'goblin_army',
      'martian_madness',
      'solar_eclipse',
      'pirate_invasion',
      'pumpkin_moon',
      'frost_moon',
    ] as const) {
      const value = raw[kind];
      if (value === undefined) {
        continue;
      }
      if (!isFiniteNumber(value) || !Number.isInteger(value) || value < 0) {
        return false;
      }
      counts[kind] = value;
    }
    invasionCleared = counts;
  }

  // Legacy saves predate weather entirely: fall back to a clean sky.
  let weather: WeatherState;
  if (parsed.weather !== undefined) {
    const parsedWeather = parseWeather(parsed.weather);
    if (!parsedWeather) {
      return false;
    }
    weather = parsedWeather;
  } else {
    weather = createInitialWeather();
  }

  // v1.2.0 pylon/minion arrays are optional so older saves still load.
  let pylons: PylonNode[] | undefined;
  if (parsed.pylons !== undefined) {
    const parsedPylons = parsePylons(parsed.pylons);
    if (!parsedPylons) {
      return false;
    }
    pylons = parsedPylons;
  }

  let minionKinds: MinionKind[] | undefined;
  if (parsed.minionKinds !== undefined) {
    const parsedMinionKinds = parseMinionKinds(parsed.minionKinds);
    if (!parsedMinionKinds) {
      return false;
    }
    minionKinds = parsedMinionKinds;
  }

  // v1.4.0 lunar event is optional so pre-1.4.0 saves keep loading cleanly.
  let lunarEvent: LunarEventState;
  if (parsed.lunarEvent !== undefined) {
    const parsedLunarEvent = parseLunarEvent(parsed.lunarEvent);
    if (!parsedLunarEvent) {
      return false;
    }
    lunarEvent = parsedLunarEvent;
  } else {
    lunarEvent = { active: false, pillars: [], clearedCount: 0 };
  }

  // v1.3.0 expert-mode progress defaults cleanly for legacy saves.
  const expertMode = parsed.expertMode === true;

  let smartCursorEnabled = false;
  if (parsed.smartCursorEnabled !== undefined) {
    if (typeof parsed.smartCursorEnabled !== 'boolean') {
      return false;
    }
    smartCursorEnabled = parsed.smartCursorEnabled;
  }

  // v2.21.0 rescued bound NPCs. Legacy saves simply omit the key.
  let rescuedBoundNpcs: string[] | undefined;
  if (parsed.rescuedBoundNpcs !== undefined) {
    if (!Array.isArray(parsed.rescuedBoundNpcs)) {
      return false;
    }
    const rescued: string[] = [];
    for (const entry of parsed.rescuedBoundNpcs) {
      if (typeof entry !== 'string') {
        return false;
      }
      rescued.push(entry);
    }
    rescuedBoundNpcs = rescued;
  }

  const treasureBagsRaw = parsed.treasureBagsOpened;
  const treasureBagsOpened =
    isFiniteNumber(treasureBagsRaw) && treasureBagsRaw >= 0
      ? Math.floor(treasureBagsRaw)
      : 0;

  let skyIslandShrinesOpened: boolean[] | undefined;
  if (Array.isArray(parsed.skyIslandShrinesOpened)) {
    const shrineEntries: unknown[] = parsed.skyIslandShrinesOpened;
    const shrineFlags: boolean[] = [];
    let shrinesValid = true;
    for (const entry of shrineEntries) {
      if (typeof entry !== 'boolean') {
        shrinesValid = false;
        break;
      }
      shrineFlags.push(entry);
    }
    if (shrinesValid) {
      skyIslandShrinesOpened = shrineFlags;
    }
  }

  // All validation passed; commit the restored world and player atomically.
  const world = state.world;
  world.seed = seed;
  world.width = width;
  world.height = height;
  world.evilType = evilType;
  world.tiles = tiles;
  world.walls = walls;
  world.tileSlopes = tileSlopes;
  world.exploredFog = exploredFog;
  world.templeData = templeData;
  world.shimmerData = shimmerData;
  world.traps = traps;
  world.light = new Float32Array(expectedLength);
  world.surfaceHeights = surfaceHeights;
  world.corruptionStartX = corruptionStartX;
  world.snowStartX = snowStartX;
  world.snowEndX = snowEndX;
  world.desertStartX = desertStartX;
  world.desertEndX = desertEndX;
  world.jungleStartX = jungleStartX;
  world.jungleEndX = jungleEndX;
  world.westOceanEndX = westOceanEndX;
  world.eastOceanStartX = eastOceanStartX;
  world.oceanData = oceanData;
  world.underworldStartY = underworldStartY;
  world.hardmodeCorruptionUnlocked = hardmodeCorruptionUnlocked ?? false;
  world.undergroundCorruptionZone = undergroundCorruptionZone;
  world.hardmodeHallowUnlocked = hardmodeHallowUnlocked ?? false;
  world.hallowZone = hallowZone;
  world.hallowStartX = hallowStartX;
  world.hallowEndX = hallowEndX;
  world.undergroundBiomes = undergroundBiomes;
  world.herbPlots = herbPlots;
  world.chests = chests;
  world.storageChests = storageChests;
  world.dungeonEntranceX = dungeonEntranceX;
  world.dungeonEntranceY = dungeonEntranceY;
  if (
    skyIslandShrinesOpened &&
    world.skyIslands &&
    world.skyIslands.length === skyIslandShrinesOpened.length
  ) {
    for (let index = 0; index < world.skyIslands.length; index += 1) {
      world.skyIslands[index].shrineOpened = skyIslandShrinesOpened[index];
    }
  }

  const player = state.player;
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.hp = hp;
  player.maxHp = maxHp;
  player.coins = coins;
  if (mana !== undefined) {
    player.mana = mana;
  }
  if (maxMana !== undefined) {
    player.maxMana = maxMana;
  }
  player.spawnX = spawnX;
  player.spawnY = spawnY;
  player.equippedArmor = equippedArmor;
  player.equippedVanityArmor = equippedVanityArmor;
  if (accessories !== undefined) {
    player.accessories = accessories;
  }
  player.accessoryPrefixes = accessoryPrefixes;
  // Legacy saves have no ammo bar: always materialize four empty slots.
  player.ammoSlots =
    ammoSlots ?? Array.from({ length: AMMO_SLOTS }, () => null);
  player.inventory = inventory;
  player.trashSlot = trashSlot;
  player.selectedSlot = selectedSlotRaw;
  player.mountedSlime = mountedSlime;
  player.mountedUfo = mountedUfo;
  player.buffs = restoredBuffs;
  player.shimmerPermaBuffs = shimmerPermaBuffs;
  if (npcs !== undefined) {
    state.npcs = npcs;
  }
  if (hardmodeUnlocked !== undefined) {
    state.hardmodeUnlocked = hardmodeUnlocked;
  } else {
    state.hardmodeUnlocked = false;
  }
  state.hardmodeOresBlessed = hardmodeOresBlessed ?? false;
  player.dead = false;
  // Loading a save must never restore the transient bed-sleep state, otherwise
  // time would stay 5× and movement would remain locked after reloading.
  player.sleeping = false;
  player.bedTileX = undefined;
  player.bedTileY = undefined;
  player.respawnTimer = 0;
  player.invulnTimer = 0;
  player.dropThroughTimer = 0;
  player.swingTimer = 0;
  player.useCooldown = 0;
  player.miningTarget = null;
  player.onGround = false;
  player.breath = player.maxBreath ?? 200;
  player.drownTimer = 0;
  state.fallingSands = [];
  state.rollingBoulders = [];

  state.brainDefeated = brainDefeated;
  state.expertMode = expertMode;
  state.treasureBagsOpened = treasureBagsOpened;
  state.smartCursorEnabled = smartCursorEnabled;
  state.anglerQuest = anglerQuest;
  state.anglerQuestsCompleted = anglerQuestsCompleted;
  state.rescuedBoundNpcs = rescuedBoundNpcs ?? [];
  if (state.world.boundNpcs) {
    for (const npc of state.world.boundNpcs) {
      npc.rescued = state.rescuedBoundNpcs.includes(npc.kind);
    }
  }
  state.pylons = pylons ?? [];
  state.lunarEvent = lunarEvent;
  if (minionKinds !== undefined) {
    const restoredMinions: MinionEntity[] = [];
    let nextMinionId = state.nextEntityId;
    for (let index = 0; index < minionKinds.length; index += 1) {
      restoredMinions.push(
        createRestoredMinion(minionKinds[index], index, x, y, nextMinionId),
      );
      nextMinionId += 1;
    }
    state.minions = restoredMinions;
    state.nextEntityId = nextMinionId;
  } else {
    state.minions = [];
  }

  state.time.dayTime = dayTime;
  state.time.dayCount = dayCount;
  state.time.ambientLight = ambientLight;
  state.weather = weather;

  state.boss.defeated = defeated;
  state.boss.defeatedCount = Math.floor(defeatedCount);
  state.boss.active = false;
  state.boss.trail = [];

  if (
    state.wormBoss &&
    wormDefeated !== undefined &&
    wormDefeatedCount !== undefined
  ) {
    state.wormBoss.defeated = wormDefeated;
    state.wormBoss.defeatedCount = wormDefeatedCount;
    state.wormBoss.active = false;
  }

  if (
    state.wallBoss &&
    wallDefeated !== undefined &&
    wallDefeatedCount !== undefined
  ) {
    state.wallBoss.defeated = wallDefeated;
    state.wallBoss.defeatedCount = wallDefeatedCount;
    state.wallBoss.active = false;
  }

  if (!state.kingSlime) {
    state.kingSlime = createInitialKingSlime();
  }
  state.kingSlime.defeated = kingDefeated ?? false;
  state.kingSlime.defeatedCount = kingDefeatedCount ?? 0;
  state.kingSlime.active = false;
  state.kingSlime.aiState = 'idle';
  state.kingSlime.aiTimer = 0;
  state.kingSlime.hp = state.kingSlime.maxHp;
  state.kingSlime.radius = state.kingSlime.baseRadius;
  state.kingSlime.teleportAlpha = 1;
  state.kingSlime.squashX = 1;
  state.kingSlime.squashY = 1;
  state.kingSlimeVictoryShown = false;
  if (state.slimeRain) {
    state.slimeRain.active = false;
    state.slimeRain.timer = 0;
    state.slimeRain.spawnTimer = 0;
    state.slimeRain.kills = 0;
    state.slimeRain.bossSummoned = false;
    state.slimeRain.cooldown = 180;
  }

  const restoredSkeletron = createInitialSkeletron();
  restoredSkeletron.defeated = skeletronDefeated ?? false;
  restoredSkeletron.defeatedCount = skeletronDefeatedCount ?? 0;
  state.skeletron = restoredSkeletron;
  state.skeletronVictoryShown = false;
  state.dungeonGuardianCooldown = 0;

  const restoredTwins = createInitialTwinsBoss();
  restoredTwins.defeated = twinsDefeated ?? false;
  restoredTwins.defeatedCount = twinsDefeatedCount ?? 0;
  state.twinsBoss = restoredTwins;
  state.twinsVictoryShown = false;

  const restoredDestroyer = createInitialDestroyer();
  restoredDestroyer.defeated = destroyerDefeated ?? false;
  restoredDestroyer.defeatedCount = destroyerDefeatedCount ?? 0;
  state.destroyerBoss = restoredDestroyer;
  state.destroyerVictoryShown = false;

  const restoredPrime = createInitialSkeletronPrime();
  restoredPrime.defeated = primeDefeated ?? false;
  restoredPrime.defeatedCount = primeDefeatedCount ?? 0;
  state.skeletronPrime = restoredPrime;
  state.primeVictoryShown = false;

  const restoredMoonLord = createInitialMoonLord();
  restoredMoonLord.defeated = moonLordDefeated ?? false;
  restoredMoonLord.defeatedCount = moonLordDefeatedCount ?? 0;
  state.moonLord = restoredMoonLord;
  state.moonLordVictoryShown = false;

  const restoredQueenBee = createInitialQueenBee();
  restoredQueenBee.defeated = queenBeeDefeated ?? false;
  restoredQueenBee.defeatedCount = queenBeeDefeatedCount ?? 0;
  state.queenBee = restoredQueenBee;
  state.queenBeeVictoryShown = false;

  const restoredPlantera = createInitialPlantera();
  restoredPlantera.defeated = planteraDefeated ?? false;
  restoredPlantera.defeatedCount = planteraDefeatedCount ?? 0;
  state.plantera = restoredPlantera;
  state.planteraVictoryShown = false;

  const restoredQueenSlime = createInitialQueenSlime();
  restoredQueenSlime.defeated = queenSlimeDefeated ?? false;
  restoredQueenSlime.defeatedCount = queenSlimeDefeatedCount ?? 0;
  state.queenSlime = restoredQueenSlime;

  const restoredGolem = createInitialGolem();
  restoredGolem.defeated = golemDefeated ?? false;
  restoredGolem.defeatedCount = golemDefeatedCount ?? 0;
  state.golem = restoredGolem;

  const restoredDukeFishron = createInitialDukeFishron();
  restoredDukeFishron.defeated = dukeFishronDefeated ?? false;
  restoredDukeFishron.defeatedCount = dukeFishronDefeatedCount ?? 0;
  state.dukeFishron = restoredDukeFishron;

  const restoredEmpressOfLight = createInitialEmpressOfLight();
  restoredEmpressOfLight.defeated = empressOfLightDefeated ?? false;
  restoredEmpressOfLight.defeatedCount = empressOfLightDefeatedCount ?? 0;
  state.empressOfLight = restoredEmpressOfLight;

  const restoredInvasion = createInitialInvasion();
  if (invasionCleared) {
    restoredInvasion.clearedCounts = {
      ...restoredInvasion.clearedCounts,
      ...invasionCleared,
    };
  }
  state.invasion = restoredInvasion;

  state.checklistOpen = false;
  state.grapple = null;

  state.enemies.length = 0;
  state.projectiles.length = 0;
  return true;
}

export function saveToStorage(state: GameState): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return false;
    }
    storage.setItem(SAVE_STORAGE_KEY, serializeGameState(state));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(state: GameState): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return false;
    }
    const json = storage.getItem(SAVE_STORAGE_KEY);
    if (json === null) {
      return false;
    }
    return deserializeGameState(json, state);
  } catch {
    return false;
  }
}

export function clearStorage(): void {
  try {
    const storage = globalThis.localStorage;
    if (storage) {
      storage.removeItem(SAVE_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable (private mode / SSR); clearing is best effort.
  }
}
