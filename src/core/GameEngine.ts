import { SoundEngine, selectBgmTrack } from '../audio/SoundEngine';
import {
  DAY_LENGTH_SECONDS,
  GRAVITY,
  HOTBAR_SIZE,
  INVENTORY_SIZE,
  ITEMS,
  MAX_FALL_SPEED,
  PLAYER_BASE_MAX_MANA,
  PLAYER_HEIGHT,
  PLAYER_JUMP_SPEED,
  PLAYER_MAX_HP_CAP,
  PLAYER_REACH_TILES,
  PLAYER_SPEED,
  PLAYER_WIDTH,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../constants';
import { moveWithCollision, tileIntersectsRect } from '../physics/Collision';
import { isEntityInActiveSimulation } from '../world/ChunkManager';
import { GameRenderer } from '../render/Renderer';
import { SpriteAtlas } from '../render/SpriteAtlas';
import { getFootstepDustSpec } from '../render/AmbientEffects';
import {
  getTileDebrisColor,
  isAimedWeaponItem,
  updateSlashArcs,
} from '../render/WeaponCombatVfx';
import { computeEntitySubmersion } from '../render/WaterVisuals';
import {
  addItem,
  consumeHealingItem,
  consumeLifeCrystal,
  countItem,
  craftRecipeDetailed,
  depositAllToChest,
  depositToChest,
  ensureAccessories,
  ensureAmmoSlots,
  equipAccessory,
  equipAmmoSlot,
  equipArmor,
  equipVanityArmor,
  unequipAmmoSlot,
  findStorageChest,
  getOrCreateStorageChest,
  hasAccessory,
  isSlotFavorited,
  isStorageChestEmpty,
  lootAllFromChest,
  openChestAt,
  quickStackToNearbyChests,
  removeItem,
  removeStorageChest,
  restoreTrashSlot,
  sortPlayerInventory,
  sortStorageChest,
  toggleSlotFavorite,
  trashInventorySlot,
  unequipAccessory,
  unequipVanityArmor,
  withdrawFromChest,
} from '../systems/InventorySystem';
import {
  getSignatureWeaponKind,
  deployOrHoldYoyo,
  startOrSpinFlail,
  throwBoomerang,
  updateSignatureWeapons,
} from '../systems/SignatureWeaponsSystem';
import {
  getSleepTimeScale,
  interactWithBed,
  updateBedSleepStep,
  wakePlayerFromBed,
} from '../systems/FurnitureAndVanitySystem';
import {
  updateArenaFurnitureBuffs,
  updateDoorsAndBloodMoonBreach,
} from '../systems/BuildingDepthSystem';
import { switchPlayerLoadout } from '../systems/ExtendedInventorySystem';
import {
  updateClassBuffTimers,
  updateSentries,
} from '../systems/ClassWeaponsAndPotionsSystem';
import { updateEventBosses } from '../systems/EventBossesAndWorldEventsSystem';
import {
  spawnCritter,
  updateCritters,
} from '../systems/CritterAndLiquidDepthSystem';
import type { TouchInputState } from '../ui/TouchControls';
import { updateGorePieces } from '../render/VisualPolishAndGoreSystem';
import {
  evaluateAchievements,
  updateAchievementToasts,
} from '../systems/BestiaryAndAchievementsSystem';
import {
  compute20FrameWalkPose,
  updateNpcSocialEmotes,
  updatePlayerCapePhysics,
} from '../systems/NpcEmotesAndAnimationSystem';
import {
  applyCharacterProfileToPlayer,
  extractCharacterProfileFromPlayer,
  saveCharacterProfile,
} from '../systems/ProfileAndTitleSystem';
import type { CharacterProfile, WorldProfile } from '../types';
import {
  MAX_WING_FLIGHT_TIME,
  applyWingFlightStep,
  castMagicWeapon,
  fireBow,
  performMeleeAttack,
  performMountedStomp,
  updateEnemies,
  updateProjectiles,
  updateSporeSac,
} from '../systems/CombatSystem';
import type { CombatCallbacks } from '../systems/CombatSystem';
import {
  castOrReelFishingRod,
  redeemGoldenCarp,
  updateFishingBobber,
} from '../systems/FishingSystem';
import type { FishingCallbacks } from '../systems/FishingSystem';
import type { BossCallbacks } from '../systems/BossSystem';
import { damageBoss, summonBoss, updateBoss } from '../systems/BossSystem';
import {
  createInitialKingSlime,
  createInitialSlimeRain,
  damageKingSlime,
  summonKingSlime,
  updateKingSlime,
  updateSlimeRain,
} from '../systems/KingSlimeSystem';
import {
  createInitialWormBoss,
  damageWormSegment,
  summonWormBoss,
  updateWormBoss,
} from '../systems/WormBossSystem';
import {
  createInitialWallBoss,
  summonWallBoss,
  updateLavaHazard,
  updateWallBoss,
} from '../systems/WallBossSystem';
import {
  createInitialSkeletron,
  damageSkeletronPart,
  summonSkeletron,
  updateDungeonCurse,
  updateSkeletron,
} from '../systems/SkeletronSystem';
import {
  createInitialTwinsBoss,
  summonTwinsBoss,
  updateTwinsBoss,
} from '../systems/TwinsBossSystem';
import {
  createInitialDestroyer,
  summonDestroyer,
  updateDestroyer,
} from '../systems/DestroyerSystem';
import {
  createInitialSkeletronPrime,
  summonSkeletronPrime,
  updateSkeletronPrime,
} from '../systems/SkeletronPrimeSystem';
import {
  createInitialMoonLord,
  summonMoonLord,
  tickMoonBite,
  updateMoonLord,
} from '../systems/MoonLordSystem';
import {
  createInitialQueenBee,
  summonQueenBee,
  updateQueenBee,
} from '../systems/QueenBeeSystem';
import {
  createInitialPlantera,
  summonPlantera,
  updatePlantera,
} from '../systems/PlanteraSystem';
import {
  createInitialBrainBoss,
  summonBrainOfCthulhu,
  updateBrainOfCthulhu,
} from '../systems/CrimsonAndBrainSystem';
import {
  hasWire,
  isWiringTool,
  placeWire,
  removeWire,
  triggerWireNetwork,
} from '../systems/WiringSystem';
import {
  createInitialDukeFishron,
  createInitialEmpressOfLight,
  createInitialGolem,
  createInitialQueenSlime,
  summonExtraBoss,
  updateExtraBosses,
} from '../systems/ExtraBossesSystem';
import {
  spawnAllTownNpcsForKit,
  updateDryadBlessing,
} from '../systems/TownNpcExtras';
import { spawnRosterNpcsForKit } from '../systems/TownNpcRoster';
import {
  createInitialWeather,
  cycleWeather,
  getWeatherLabel,
  updateWeather,
} from '../systems/WeatherSystem';
import { getMaxWingFlightTime, hasAnyWings } from '../render/ZenithVfx';
import {
  computePlayerClassStats,
  getBootSpeedBonus,
  getJumpHeightMultiplier,
  getRocketFlightDuration,
  hasDoubleJumpAccessory,
} from '../systems/LoadoutAndClassSystem';
import {
  createInitialInvasion,
  startInvasion,
  triggerNaturalWorldEvent,
  updateInvasion,
} from '../systems/InvasionSystem';
import {
  createInitialLunarEvent,
  startLunarEvent,
  updateLunarEvent,
} from '../systems/LunarPillarsSystem';
import {
  fireGrappleHook,
  releaseGrappleHook,
  updateGrappleHook,
} from '../systems/GrappleSystem';
import {
  dismissAllMinions,
  summonMinion,
  updateMinions,
} from '../systems/MinionSystem';
import {
  createInitialPylons,
  placeOrRelocatePylon,
  teleportToPylon,
} from '../systems/PylonSystem';
import {
  consumeBuffPotion,
  createInitialBuffs,
  dropExpertTreasureBagIfEnabled,
  getSpeedMultiplier,
  isBuffPotion,
  openTreasureBag,
  toggleExpertMode,
  updatePlayerBuffs,
} from '../systems/BuffAndExpertSystem';
import {
  fireClentaminator,
  tryRescueBoundNpc,
  updateBiomeSpread,
  updateHoneyAndSunflowerEffects,
} from '../systems/EcologyAndSpreadSystem';
import {
  ensureDailyAnglerQuest,
  harvestHerbCrop,
  openFishingCrate,
  plantHerbOnPlanter,
  updateHerbGrowth,
} from '../systems/FishingAndHerbSystem';
import {
  breakCavePot,
  consumeSpelunkerPotion,
  isPlayerInCobweb,
  updateSpelunkerBuff,
} from '../systems/UndergroundSystem';
import { openSkyShrine } from '../systems/SkyIslandSystem';
import { diagnoseHousingAt } from '../systems/HousingSystem';
import {
  clearStorage,
  loadFromStorage,
  saveToStorage,
} from '../systems/SaveSystem';
import {
  buyShopOffer,
  createInitialNpcs,
  ensureWalls,
  getWall,
  interactWithNpc,
  setWall,
  throwBomb,
  updateBombs,
  updateDoors,
  updateNpcs,
} from '../systems/TownSystem';
import {
  MAX_PLAYER_BREATH,
  enqueueLiquidRegion,
  isPlayerHeadUnderwater,
  updateLiquidSimulation,
  updatePlayerBreath,
} from '../systems/LiquidSystem';
import type { LiquidCallbacks } from '../systems/LiquidSystem';
import {
  PREFIX_DEFS,
  formatPrefixedItemName,
  getAccessoryPrefixManaBonus,
  getAccessoryPrefixMoveSpeedMultiplier,
  reforgeInventorySlot,
} from '../systems/ReforgeSystem';
import {
  getEffectiveTileCursor,
  resolveSmartCursorTarget,
} from '../systems/SmartCursorSystem';
import {
  DASH_SPEED,
  quickBuff,
  quickHeal,
  quickMana,
  resolveShiftAutoTool,
  tryMountMinecart,
  tryPlaceRopeExtendDown,
  updateMinecartPhysics,
  updatePlayerDash,
  updatePlayerFallDamage,
  updateRopeClimbing,
} from '../systems/TraversalAndFeelSystem';
import {
  isHammerItem,
  setTileSlope,
  triggerSandCollapse,
  updateFallingSands,
  useHammerAt,
} from '../systems/SandAndSlopeSystem';
import type { SandboxCallbacks } from '../systems/SandAndSlopeSystem';
import {
  isLihzahrdWallProtected,
  tryActivateLihzahrdAltar,
  tryUnlockTempleDoor,
} from '../systems/LandmarksSystem';
import { revealFogAroundTile } from '../systems/WorldMapSystem';
import {
  applyPlayerShimmerEffect,
  consumeShimmerCrystal,
  dropSelectedItem,
  getShimmerMaxManaBonus,
  getShimmerMiningSpeedMultiplier,
  getShimmerMoveSpeedMultiplier,
  getShimmerRegenBonus,
  isTileShimmer,
  updateShimmerDrops,
  useRodOfHarmony,
} from '../systems/ShimmerSystem';
import {
  checkPressurePlates,
  spawnRollingBoulder,
  updateRollingBoulders,
} from '../systems/TrapSystem';
import type { TrapCallbacks } from '../systems/TrapSystem';
import { TileSlope, TileType, WallType } from '../types';
import type {
  GameState,
  ItemId,
  PylonBiome,
  WorldEvilType,
} from '../types';
import { HudOverlay } from '../ui/HudOverlay';
import { computeAmbientLight, updateLighting } from '../world/Lighting';
import { generateWorld, getTile, inBounds, setTile } from '../world/WorldGen';
import { unlockHardmodeHallow } from '../world/HallowGen';
import { InputManager } from './Input';

const FIXED_DELTA = 1 / 60;
const START_DAY_TIME = 0.26;

/** Bright spell/fire/crit hues that should cast a local glow. */
const LUMINOUS_PARTICLE_COLORS: ReadonlySet<string> = new Set([
  '#fff4b8',
  '#ff7b1a',
  '#f2c2ff',
  '#9b30ff',
  '#d9fff0',
  '#2ce8a2',
  '#ffe45e',
  '#ff5ca8',
  '#33c6ff',
  '#ffe38c',
  '#ff8533',
  '#fde047',
  '#fef08a',
  '#fb923c',
  '#38bdf8',
  '#a855f7',
  '#f472b6',
]);
const NIGHT_TIME = 0.74;
const DROP_LIFETIME = 120;
const MAGNET_RADIUS = 48;
const AUTO_SAVE_INTERVAL = 30;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Blue/pearl pixel burst shared by both ends of the conch teleport. */
function spawnConchBurst(state: GameState, x: number, y: number): void {
  const particles = state.particles;
  for (const color of ['#38bdf8', '#f8fafc']) {
    for (let index = 0; index < 10; index += 1) {
      const life = 0.4 + Math.random() * 0.5;
      particles.push({
        x: x + (Math.random() * 14 - 7),
        y: y + (Math.random() * 14 - 7),
        vx: (Math.random() * 2 - 1) * 105,
        vy: (Math.random() * 2 - 1.35) * 100,
        color,
        size: Math.random() > 0.6 ? 2 : 1,
        life,
        maxLife: life,
        gravity: 260,
        drag: 0.9 + Math.random() * 0.06,
        emitsLight: true,
      });
    }
  }
  if (particles.length > 520) {
    particles.splice(0, particles.length - 520);
  }
}

/**
 * v2.12.0 magic conch: teleports to the opposite ocean's safe dry beach.
 * The conch is reusable, so this helper never removes the item.
 */
export function teleportWithMagicConch(state: GameState): 'west' | 'east' {
  const player = state.player;
  const world = state.world;
  const westTx =
    world.oceanData?.westBeachTx ??
    Math.max(8, (world.westOceanEndX ?? 314) - 42);
  const eastTx =
    world.oceanData?.eastBeachTx ??
    Math.min(
      world.width - 9,
      (world.eastOceanStartX ?? world.width - 315) + 42,
    );
  const playerTx = Math.floor(
    (player.x + player.width / 2) / TILE_SIZE,
  );
  const headingEast = playerTx <= Math.floor(world.width / 2);
  const targetTx = Math.round(headingEast ? eastTx : westTx);
  const originX = player.x + player.width / 2;
  const originY = player.y + player.height / 2;

  spawnConchBurst(state, originX, originY);

  const surfaceY = world.surfaceHeights[targetTx] ?? 220;
  player.x = targetTx * TILE_SIZE + (TILE_SIZE - player.width) / 2;
  player.y = surfaceY * TILE_SIZE - player.height;
  player.vx = 0;
  player.vy = 0;
  player.onGround = false;
  player.useCooldown = 0.45;

  spawnConchBurst(
    state,
    player.x + player.width / 2,
    player.y + player.height / 2,
  );

  state.statusMessage = headingEast
    ? '吹响魔法海螺！传送至东海海滩'
    : '吹响魔法海螺！传送至西海海滩';
  state.statusMessageTimer = 3.2;
  return headingEast ? 'east' : 'west';
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

export class GameEngine {
  private readonly atlas: SpriteAtlas;
  private readonly renderer: GameRenderer;
  private readonly sound: SoundEngine;
  private readonly input: InputManager;
  private readonly hud: HudOverlay;

  private state: GameState;
  private viewWidth: number;
  private viewHeight: number;
  private running = false;
  private animationFrame = 0;
  private lastFrameTime = 0;
  private accumulator = 0;
  private autoSaveTimer = 0;

  private mouseWorldX = 0;
  private mouseWorldY = 0;
  private digSoundTimer = 0;
  private hermesParticleTimer = 0;
  private lightingTimer = 0;
  private lastLightAmbient = Number.NaN;
  private lastLightCameraX = Number.NaN;
  private lastLightCameraY = Number.NaN;
  private lightDirty = true;
  /** Accessory prefix mana already baked into `player.maxMana` last sync. */
  private lastManaPrefixBonus = 0;
  /** Aether Arcane Crystal mana already baked into `player.maxMana` last sync. */
  private lastManaShimmerBonus = 0;
  /** v2.20.0 armor/emblem bonus mana already baked into `player.maxMana`. */
  private lastManaClassBonus = 0;
  private lastFogTx = Number.NEGATIVE_INFINITY;
  private lastFogTy = Number.NEGATIVE_INFINITY;
  private wasHardmodeCorruptionUnlocked = false;
  private playerWasInWater = false;
  private wasUnderwater = false;
  private waterBubbleTimer = 0;
  private playerWasOnGround = true;
  private playerInHoney = false;
  private footstepDustTimer = 0;
  private wiredPlateCooldown = 0;

  private readonly handleFirstInteraction = (): void => {
    window.removeEventListener('keydown', this.handleFirstInteraction);
    window.removeEventListener('mousedown', this.handleFirstInteraction);
    this.sound.unlock();
  };

  private readonly combatCallbacks: CombatCallbacks = {
    onHit: () => {
      this.sound.playHit();
    },
    onHurt: () => {
      this.sound.playHurt();
      if (this.state.player.dead) {
        this.setStatus('你已阵亡 — 3 秒后在出生点复活（装备已保留）', 3);
      }
    },
    onSwing: () => {
      this.sound.playSwing();
    },
    onBow: () => {
      this.sound.playBow();
    },
    onBossRoar: () => {
      this.sound.playBossRoar();
    },
    onVictory: () => {
      this.sound.playVictory();
      if (this.state.expertMode === true) {
        dropExpertTreasureBagIfEnabled(
          this.state,
          this.state.player.x + 22,
          this.state.player.y - 16,
          'Boss',
          this.combatCallbacks,
        );
      }
    },
    onScreenShake: (duration: number, intensity: number) => {
      this.state.camera.shakeTimer = Math.max(0, duration);
      this.state.camera.shakeIntensity = Math.max(0, intensity);
    },
    onSpawnParticle: (x: number, y: number, color: string, count: number) => {
      this.spawnParticles(x, y, color, count, 0.9);
    },
    onFloatingText: (
      x: number,
      y: number,
      text: string,
      color: string,
      isCrit?: boolean,
    ) => {
      this.addFloatingText(x, y, text, color, isCrit);
    },
    onStatusMessage: (message: string) => {
      this.setStatus(message, 1.8);
    },
    onDropItem: (x: number, y: number, itemId: ItemId, count: number) => {
      this.spawnDropAt(x, y, itemId, count);
    },
  };

  private readonly fishingCallbacks: FishingCallbacks = {
    onSplash: () => {
      this.sound.playSplash();
    },
    onCatch: () => {
      this.sound.playPickup();
    },
    onFloatingText: (x: number, y: number, text: string, color: string) => {
      this.addFloatingText(x, y, text, color);
    },
    onStatusMessage: (message: string) => {
      this.setStatus(message, 2.2);
    },
    onDropItem: (x: number, y: number, itemId: ItemId, count: number) => {
      this.spawnDropAt(x, y, itemId, count);
    },
  };

  constructor(canvas: HTMLCanvasElement) {
    this.atlas = new SpriteAtlas();
    this.renderer = new GameRenderer(canvas, this.atlas);
    this.sound = new SoundEngine();
    this.input = new InputManager(canvas);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const fallbackWidth = canvas.width > 0 ? canvas.width / dpr : window.innerWidth;
    const fallbackHeight = canvas.height > 0 ? canvas.height / dpr : window.innerHeight;
    this.viewWidth = Math.max(1, canvas.clientWidth || fallbackWidth || 960);
    this.viewHeight = Math.max(1, canvas.clientHeight || fallbackHeight || 540);
    this.state = this.createInitialState(this.viewWidth, this.viewHeight);
    if (loadFromStorage(this.state)) {
      if (
        this.state.world.width < WORLD_WIDTH ||
        this.state.world.height < WORLD_HEIGHT
      ) {
        // Legacy browser saves still carry the old 1680 x 260 world. Rebuild a
        // fresh 4200 x 1200 world so returning players immediately get the
        // expanded layout instead of being stranded in the shrunken one.
        clearStorage();
        this.state = this.createInitialState(this.viewWidth, this.viewHeight);
        this.recenterCamera();
        this.autoSaveTimer = 0;
        this.lightDirty = true;
        this.lastLightAmbient = Number.NaN;
        this.lastLightCameraX = Number.NaN;
        this.lastLightCameraY = Number.NaN;
        this.refreshLighting(true);
        this.setStatus('世界已扩展至原版小世界 4200×1200！', 4);
      } else {
        this.recenterCamera();
        this.autoSaveTimer = 0;
        this.lightDirty = true;
        this.lastLightAmbient = Number.NaN;
        this.lastLightCameraX = Number.NaN;
        this.lastLightCameraY = Number.NaN;
        this.refreshLighting(true);
        this.setStatus('已加载上次存档', 4);
      }
    } else {
      this.refreshLighting(true);
    }
    if (!this.state.lunarEvent) {
      this.state.lunarEvent = createInitialLunarEvent();
    }
    this.renderer.resetChunkCache(this.state.world);
    this.wasHardmodeCorruptionUnlocked =
      this.state.world.hardmodeCorruptionUnlocked === true;
    ensureAccessories(this.state.player);
    ensureAmmoSlots(this.state.player);
    // Saved `maxMana` already includes the previously applied prefix bonus, so
    // seed the tracker before the first sync to avoid stacking it twice.
    this.lastManaPrefixBonus = getAccessoryPrefixManaBonus(this.state.player);
    this.lastManaShimmerBonus = getShimmerMaxManaBonus(this.state.player);
    this.lastManaClassBonus =
      computePlayerClassStats(this.state.player).bonusMaxMana;
    this.refreshFogReveal(true);
    if (this.state.player.mountedSlime === undefined) {
      this.state.player.mountedSlime = false;
    }
    if (this.state.player.trashSlot === undefined) {
      this.state.player.trashSlot = null;
    }
    if (this.state.openStorageChest === undefined) {
      this.state.openStorageChest = null;
    }
    if (!this.state.pylons || this.state.pylons.length === 0) {
      this.state.pylons = createInitialPylons(
        this.state.world,
        this.state.player.spawnX,
      );
    }
    if (!this.state.minions) {
      this.state.minions = [];
    }
    if (this.state.pylonOpen === undefined) {
      this.state.pylonOpen = false;
    }
    if (!this.state.player.buffs) {
      this.state.player.buffs = createInitialBuffs();
    }
    if (!this.state.fallingSands) {
      this.state.fallingSands = [];
    }
    if (!this.state.rollingBoulders) {
      this.state.rollingBoulders = [];
    }
    // Legacy saves predate the breath meter; seed it so the HUD and drowning
    // logic never read undefined.
    if (this.state.player.breath === undefined) {
      this.state.player.breath = MAX_PLAYER_BREATH;
      this.state.player.maxBreath = MAX_PLAYER_BREATH;
      this.state.player.drownTimer = 0;
    }

    this.hud = new HudOverlay({
      onToggleInventory: () => this.toggleInventory(),
      onToggleChecklist: () => this.toggleChecklist(),
      onCloseChecklist: () => {
        this.state.checklistOpen = false;
      },
      onCraft: (recipeId) => this.handleCraft(recipeId),
      onSlotClick: (slotIndex) => this.handleSlotClick(slotIndex),
      onUnequipAccessory: (accIndex) => this.handleUnequipAccessory(accIndex),
      onEquipAmmoSlot: (slotIndex) => this.handleEquipAmmoSlot(slotIndex),
      onUnequipAmmoSlot: (ammoIndex) => this.handleUnequipAmmoSlot(ammoIndex),
      onSave: () => this.handleManualSave(),
      onNewWorld: () => this.handleNewWorld(),
      onNewWorldWithEvil: (evilType) => this.handleNewWorld(evilType),
      onToggleMute: () => this.handleToggleMute(),
      onToggleBgm: () => this.handleToggleBgm(),
      onCycleWeather: () => this.handleCycleWeather(),
      onToggleExpertMode: () => this.handleToggleExpertMode(),
      onCloseVictory: () => {
        this.state.victoryShown = false;
        this.state.wormVictoryShown = false;
        this.state.wallVictoryShown = false;
        this.state.kingSlimeVictoryShown = false;
        this.state.skeletronVictoryShown = false;
        this.state.twinsVictoryShown = false;
        this.state.destroyerVictoryShown = false;
        this.state.primeVictoryShown = false;
        this.state.moonLordVictoryShown = false;
        this.state.queenBeeVictoryShown = false;
        this.state.planteraVictoryShown = false;
      },
      onBuyOffer: (offerId) => this.handleBuyOffer(offerId),
      onCloseShop: () => {
        this.state.shopOpen = false;
      },
      onCloseDialogue: () => {
        this.state.activeDialogue = null;
      },
      onGrantV2Kit: () => this.grantV2Kit(),
      onSortInventory: () => this.handleSortInventory(),
      onQuickStack: () => this.handleQuickStack(),
      onTrashSlot: (slotIndex) => this.handleTrashSlot(slotIndex),
      onRestoreTrash: () => this.handleRestoreTrash(),
      onReforgeSlot: (slotIndex) => this.handleReforgeSlot(slotIndex),
      onToggleFavorite: (slotIndex) => this.handleToggleFavorite(slotIndex),
      onToggleSmartCursor: () => this.toggleSmartCursor(),
      onDepositToChest: (invSlotIndex) => this.handleDepositToChest(invSlotIndex),
      onWithdrawFromChest: (chestSlotIndex) => this.handleWithdrawFromChest(chestSlotIndex),
      onDepositAllToChest: () => this.handleDepositAllToChest(),
      onLootAllFromChest: () => this.handleLootAllFromChest(),
      onSortChest: () => this.handleSortStorageChest(),
      onQuickStackChest: () => this.handleQuickStack(),
      onEquipVanity: (slotIndex) => this.handleEquipVanity(slotIndex),
      onUnequipVanity: () => this.handleUnequipVanity(),
      onCloseStorageChest: () => {
        this.closeStorageChest();
      },
      onTogglePylons: () => this.togglePylons(),
      onClosePylons: () => {
        this.state.pylonOpen = false;
      },
      onToggleWorldMap: () => this.toggleWorldMap(),
      onTeleportPylon: (biome) => this.handleTeleportPylon(biome),
      onHousingQuery: () => this.handleHousingQuery(),
      onGuideNextTip: () => {
        const guide = (this.state.npcs ?? []).find(
          (npc) => npc.kind === 'guide',
        );
        if (guide) {
          interactWithNpc(
            this.state,
            guide.x + guide.width / 2,
            guide.y + guide.height / 2,
            this.combatCallbacks,
          );
        }
      },
    });
    this.hud.sync(this.state, this.sound.muted, this.sound.bgmMuted, this.sound.currentTrack);

    this.input.mouseScreenX = this.viewWidth / 2;
    this.input.mouseScreenY = this.viewHeight / 2;
    const startX = this.state.player.spawnX + this.state.player.width / 2;
    const startY = this.state.player.spawnY + this.state.player.height / 2;
    this.mouseWorldX = startX;
    this.mouseWorldY = startY;

    // Browsers only allow an AudioContext to start after a user gesture.
    // Unlock on the very first keyboard or mouse interaction so BGM can begin
    // without a page-load autoplay warning.
    window.addEventListener('keydown', this.handleFirstInteraction, { once: true });
    window.addEventListener('mousedown', this.handleFirstInteraction, { once: true });
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    this.animationFrame = requestAnimationFrame(this.frame);
  }

  stop(): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
  }

  getState(): GameState {
    return this.state;
  }

  /**
   * Boss and combat share one callback bag so melee, arrows and boss AI all
   * route through the same roar / victory / screen-shake plumbing.
   */
  private buildBossCallbacks(): BossCallbacks {
    return this.combatCallbacks;
  }

  /**
   * A tile was cleared, filled or landed on by falling material. Wake the
   * neighbouring liquid cells and let any sand resting above the edit fall.
   * `triggerSandCollapse` never calls back into `onTileMutated`, so this stays
   * a one-way notification instead of a recursive loop.
   */
  private handleTileMutated(tx: number, ty: number): void {
    this.renderer.markTileDirty(tx, ty);
    this.lightDirty = true;
    enqueueLiquidRegion(this.state.world, tx, ty, 3);
    triggerSandCollapse(this.state, tx, ty, this.buildSandboxCallbacks());
  }

  private buildLiquidCallbacks(): LiquidCallbacks {
    return {
      onMarkTileDirty: (tx, ty) => {
        this.renderer.markTileDirty(tx, ty);
        this.lightDirty = true;
      },
      onPlaySplash: () => this.sound.playSplash(),
      onPlayerHurt: () => this.sound.playHurt(),
      onFloatingText: (x, y, text, color) => {
        this.addFloatingText(x, y, text, color);
      },
      onStatusMessage: (message) => this.setStatus(message, 2.2),
    };
  }

  private buildSandboxCallbacks(): SandboxCallbacks {
    return {
      onMarkTileDirty: (tx, ty) => {
        this.renderer.markTileDirty(tx, ty);
        this.lightDirty = true;
      },
      onTileMutated: (tx, ty) => this.handleTileMutated(tx, ty),
      onPlayPlace: () => this.sound.playPlace(),
      onPlayBreak: () => this.sound.playBreak(),
      onPlayerHurt: () => this.sound.playHurt(),
      onDropItem: (x, y, itemId, count) => this.spawnDropAt(x, y, itemId, count),
      onFloatingText: (x, y, text, color) => {
        this.addFloatingText(x, y, text, color);
      },
      onStatusMessage: (message) => this.setStatus(message, 2.2),
    };
  }

  private buildTrapCallbacks(): TrapCallbacks {
    return {
      onMarkTileDirty: (tx, ty) => {
        this.renderer.markTileDirty(tx, ty);
        this.lightDirty = true;
      },
      onTileMutated: (tx, ty) => this.handleTileMutated(tx, ty),
      onCameraShake: (duration, intensity) => {
        this.state.camera.shakeTimer = Math.max(0, duration);
        this.state.camera.shakeIntensity = Math.max(0, intensity);
      },
      onPlayHit: () => this.sound.playHit(),
      onPlayBreak: () => this.sound.playBreak(),
      onPlayBow: () => this.sound.playBow(),
      onStatusMessage: (message) => this.setStatus(message, 2.2),
      onFloatingText: (x, y, text, color) => {
        this.addFloatingText(x, y, text, color);
      },
      onPlayerHurt: () => this.sound.playHurt(),
    };
  }

  private grantV2Kit(): void {
    const player = this.state.player;
    // Endgame test kit: the v2.11.0 event summons are Hardmode-gated, so make
    // sure testers can actually fire them right after receiving the kit.
    this.state.hardmodeUnlocked = true;
    player.equippedArmor = 'hallowed_armor';
    player.accessories = ['solar_wings', 'pygmy_necklace', 'lucky_horseshoe'];
    // Showcase the reforge system immediately: solar wings start Warding and
    // the companion slots carry Menacing / Lucky so all affix colours pop.
    player.accessoryPrefixes = ['warding', 'menacing', 'lucky'];
    player.maxHp = 200;
    player.hp = 200;
    player.maxMana = 100;
    player.mana = 100;
    player.coins = (player.coins ?? 0) + 800;

    // v2.16.0: give the test world its full Hallow immediately (pearlgrass,
    // pearlstone, crystal shards, pink/purple water and Hallow BGM).
    if (!this.state.world.hardmodeHallowUnlocked) {
      unlockHardmodeHallow(this.state.world);
      this.renderer.resetChunkCache(this.state.world);
      this.lightDirty = true;
      this.lastLightAmbient = Number.NaN;
      this.lastLightCameraX = Number.NaN;
      this.lastLightCameraY = Number.NaN;
      this.refreshLighting(true);
    }

    // Seed flagship endgame showcase gear into free hotbar slots 0..8 without
    // overwriting a kit the player has already curated.
    const hotbarKit: Array<[number, ItemId, number]> = [
      [0, 'solar_eruption', 1],
      [1, 'vortex_beater', 1],
      [2, 'nebula_arcanum', 1],
      [3, 'phantasm', 1],
      [4, 'cultist_medallion', 2],
      [5, 'stardust_dragon_staff', 1],
      [6, 'starfury', 1],
      [7, 'cosmic_car_key', 1],
      [8, 'healing_potion', 10],
    ];
    for (const [slotIdx, itemId, count] of hotbarKit) {
      const existing = player.inventory[slotIdx];
      if (!existing) {
        player.inventory[slotIdx] = { itemId, count };
      } else if (existing.itemId === itemId) {
        existing.count = Math.max(existing.count, count);
      } else {
        // Never clobber a hotbar slot the player already curated.
        addItem(player, itemId, count);
      }
    }
    // v2.18.0 Wave 4A showcase: signature yo-yo / boomerang / flail, the bed
    // sleep loop, extra storage chests and two vanity outfits. Each entry is
    // only added when the player does not already carry one, so re-granting
    // the kit never clobbers a curated bag.
    const wave4aKit: Array<[ItemId, number]> = [
      ['terrarian_yoyo', 1],
      ['paladins_hammer', 1],
      ['sunfury', 1],
      ['bed', 1],
      ['storage_chest', 2],
      ['hero_outfit', 1],
      ['princess_dress', 1],
    ];
    for (const [itemId, count] of wave4aKit) {
      if (countItem(player, itemId) <= 0) {
        addItem(player, itemId, count);
      }
    }
    // v2.16.0 Hallow / reforge showcase kit goes first so these ten entries
    // always fit inside the front half of the 36-slot backpack.
    addItem(player, 'crystal_storm', 1);
    addItem(player, 'rainbow_rod', 1);
    addItem(player, 'furnace', 1);
    addItem(player, 'iron_anvil', 1);
    addItem(player, 'mythril_anvil', 1);
    addItem(player, 'alchemy_table', 1);
    addItem(player, 'crystal_shard', 20);
    addItem(player, 'soul_of_light', 15);
    addItem(player, 'pixie_dust', 15);
    addItem(player, 'unicorn_horn', 3);
    // v2.17.0 Wave 4C: temple key, one permanent Aether crystal and the Rod of
    // Harmony, each only granted when the player does not already carry one.
    if (countItem(player, 'temple_key') <= 0) {
      addItem(player, 'temple_key', 1);
    }
    if (countItem(player, 'vital_crystal') <= 0) {
      addItem(player, 'vital_crystal', 1);
    }
    if (countItem(player, 'rod_of_harmony') <= 0) {
      addItem(player, 'rod_of_harmony', 1);
    }
    // Give the flagship blade a dazzling starting affix when it arrived with
    // none, so players can immediately try the Goblin Tinkerer reforge flow.
    const solarSlot = player.inventory.find(
      (slot) => slot?.itemId === 'solar_eruption',
    );
    if (solarSlot && solarSlot.prefix === undefined) {
      solarSlot.prefix = 'legendary';
    }
    this.syncPlayerMaxMana();
    // v2.12.0 ocean showcase + v2.11.0 event summons go first so a fresh
    // world's 36-slot inventory can never overflow before they are granted.
    if (countItem(player, 'magic_conch') <= 0) {
      addItem(player, 'magic_conch', 1);
    }
    if (countItem(player, 'fishing_rod') <= 0) {
      addItem(player, 'fishing_rod', 1);
    }
    // v2.13.0 extra-boss summons go before the older kit items so they always
    // fit in the 36-slot inventory.
    if (countItem(player, 'gelatin_crystal') <= 0) {
      addItem(player, 'gelatin_crystal', 1);
    }
    if (countItem(player, 'lihzahrd_power_cell') <= 0) {
      addItem(player, 'lihzahrd_power_cell', 1);
    }
    if (countItem(player, 'truffle_worm') <= 0) {
      addItem(player, 'truffle_worm', 1);
    }
    if (countItem(player, 'prismatic_lacewing') <= 0) {
      addItem(player, 'prismatic_lacewing', 1);
    }
    // v2.15.0 sandbox kit: hammer slopes, pressure-plate wiring and the three
    // underground hazards are granted before the 36-slot bag starts filling.
    if (countItem(player, 'pwnhammer') <= 0) {
      addItem(player, 'pwnhammer', 1);
    }
    addItem(player, 'pressure_plate', 3);
    addItem(player, 'boulder', 3);
    addItem(player, 'explosives', 2);
    addItem(player, 'solar_tablet', 1);
    addItem(player, 'pirate_map', 1);
    addItem(player, 'pumpkin_medallion', 1);
    addItem(player, 'naughty_present', 1);
    addItem(player, 'cursed_flames_tome', 1);
    addItem(player, 'zenith', 1);
    addItem(player, 'optic_staff', 1);
    addItem(player, 'treasure_bag', 3);
    addItem(player, 'campfire', 2);
    addItem(player, 'ironskin_potion', 3);
    addItem(player, 'swiftness_potion', 3);
    addItem(player, 'regen_potion', 3);
    addItem(player, 'vampire_knives', 1);
    addItem(player, 'influx_waver', 1);
    addItem(player, 'blood_tear', 2);
    addItem(player, 'goblin_standard', 2);
    addItem(player, 'martian_beacon', 2);
    addItem(player, 'celestial_sigil', 2);
    addItem(player, 'plantera_bulb', 2);
    addItem(player, 'abeemination', 2);
    addItem(player, 'grappling_hook', 1);
    addItem(player, 'mythril_pickaxe', 1);
    addItem(player, 'magic_mirror', 1);
    spawnAllTownNpcsForKit(this.state);
    spawnRosterNpcsForKit(this.state);
    saveToStorage(this.state);
    this.sound.playVictory();
    this.spawnParticles(
      player.x + player.width / 2,
      player.y + player.height / 2,
      '#c084fc',
      24,
      1.3,
    );
    this.setStatus(
      '已发放 v2.17.0 终局测试礼包：按 M 打开全屏探索大地图（自动揭雾），Q 丢弃 / 鼠标右键可向微光湖投掷物品；神庙钥匙已放入背包，前往丛林神庙开启大门并召唤石巨人！',
      6,
    );
  }

  private handleBuyOffer(offerId: string): void {
    const result = buyShopOffer(this.state, offerId);
    if (result.ok) {
      this.sound.playPickup();
      this.setStatus(result.message, 2.4);
    } else {
      this.setStatus(result.message, 1.8);
    }
  }

  resize(width: number, height: number): void {
    this.viewWidth = Math.max(1, Math.floor(width));
    this.viewHeight = Math.max(1, Math.floor(height));
    this.state.camera.width = this.viewWidth;
    this.state.camera.height = this.viewHeight;
    const player = this.state.player;
    const world = this.state.world;
    this.state.camera.x = clamp(
      player.x + player.width / 2 - this.viewWidth / 2,
      0,
      Math.max(0, world.width * TILE_SIZE - this.viewWidth),
    );
    this.state.camera.y = clamp(
      player.y + player.height / 2 - this.viewHeight / 2 - 14,
      0,
      Math.max(0, world.height * TILE_SIZE - this.viewHeight),
    );
    this.lightDirty = true;
    this.refreshLighting(true);
  }

  private readonly frame = (timestamp: number): void => {
    if (!this.running) {
      return;
    }
    const elapsed = Math.max(0, (timestamp - this.lastFrameTime) / 1000);
    this.lastFrameTime = timestamp;
    this.accumulator += Math.min(elapsed, 0.12);
    if (this.accumulator >= FIXED_DELTA) {
      this.handleFrameInput();
    }

    let steps = 0;
    while (this.accumulator >= FIXED_DELTA && steps < 6) {
      this.update(FIXED_DELTA);
      this.accumulator -= FIXED_DELTA;
      steps += 1;
    }
    if (steps === 6) {
      this.accumulator = 0;
    }

    this.updateMouseWorld();
    this.renderer.render(
      this.state,
      this.mouseWorldX,
      this.mouseWorldY,
      resolveSmartCursorTarget(this.state, this.mouseWorldX, this.mouseWorldY),
    );
    this.hud.sync(this.state, this.sound.muted, this.sound.bgmMuted, this.sound.currentTrack);
    if (steps > 0) {
      this.input.endFrame();
    }
    if (this.running) {
      this.animationFrame = requestAnimationFrame(this.frame);
    }
  };

  private activeCharacterProfile: CharacterProfile | null = null;
  private touchState: TouchInputState | null = null;
  // v2.34.2: edge-detect the touch jump so the virtual joystick jump button
  // behaves exactly like a Space key press (including double jump / wings).
  private prevTouchJumpHeld = false;

  public bindTouchControls(touch: TouchInputState): void {
    this.touchState = touch;
    this.prevTouchJumpHeld = false;
  }

  public selectHotbarSlot(slot: number): void {
    if (slot >= 0 && slot < 9) {
      this.state.player.selectedSlot = slot;
    }
  }

  public loadCharacterAndWorld(
    character: CharacterProfile,
    worldProfile: WorldProfile,
  ): void {
    this.activeCharacterProfile = character;
    this.state = this.createInitialState(
      this.state.camera.width,
      this.state.camera.height,
      worldProfile.evilType,
      worldProfile.seed,
    );
    applyCharacterProfileToPlayer(this.state.player, character);
    // The menu preview generated a different random seed, so the renderer's
    // chunk and lighting/fog caches still describe the old world. Drop every
    // cache before the first in-game frame or the player appears to spawn
    // inside terrain from the preview seed.
    this.lastLightCameraX = Number.NaN;
    this.lastLightCameraY = Number.NaN;
    this.refreshLighting(true);
    this.renderer.resetChunkCache(this.state.world);
    this.refreshFogReveal(true);
    this.state.worldProfileId = worldProfile.id;
    this.state.worldName = worldProfile.name;
    this.state.worldSize = worldProfile.size;
    this.state.worldDifficulty = worldProfile.difficulty;
    this.state.specialSeed = worldProfile.specialSeed;
    this.state.expertMode =
      worldProfile.difficulty === 'expert' || worldProfile.difficulty === 'master';
    this.setStatus(
      `🌍 ${character.name} 进入了【${worldProfile.name}】`,
      3.0,
    );
  }

  public syncActiveCharacterProfile(): void {
    if (!this.activeCharacterProfile) return;
    const updated = extractCharacterProfileFromPlayer(
      this.state.player,
      this.activeCharacterProfile,
    );
    this.activeCharacterProfile = updated;
    saveCharacterProfile(updated);
  }

  private createInitialState(
    viewWidth: number,
    viewHeight: number,
    evilType: WorldEvilType = 'corruption',
    customSeed?: number,
  ): GameState {
    const world = generateWorld(
      customSeed ?? Math.floor(Math.random() * 0xffffffff),
      { evilType },
    );
    ensureWalls(world);
    const spawnTx = Math.floor(world.width * 0.35);
    const surface = world.surfaceHeights[spawnTx] ?? 232;
    const spawnX = spawnTx * TILE_SIZE + (TILE_SIZE - PLAYER_WIDTH) / 2;
    const spawnY = surface * TILE_SIZE - PLAYER_HEIGHT;
    const inventory: GameState['player']['inventory'] = Array.from(
      { length: INVENTORY_SIZE },
      () => null,
    );
    const starter: Array<[ItemId, number]> = [
      ['wood_pickaxe', 1],
      ['wood_sword', 1],
      ['torch', 20],
      ['platform', 20],
      ['workbench', 1],
      ['dirt', 30],
      ['mushroom', 3],
    ];
    starter.forEach(([itemId, count], index) => {
      inventory[index] = { itemId, count };
    });
    // v2.19.0 traversal taste-test supplies: appended after the starter tools
    // so slots 0..6 (and all legacy startup assumptions) stay untouched.
    inventory[7] = { itemId: 'rope', count: 30 };
    inventory[8] = { itemId: 'minecart_track', count: 25 };
    inventory[9] = { itemId: 'mana_potion', count: 3 };

    const dayTime = START_DAY_TIME;
    const ambient = computeAmbientLight(dayTime);
    const cameraWidth = Math.max(1, viewWidth);
    const cameraHeight = Math.max(1, viewHeight);
    const worldPixelWidth = world.width * TILE_SIZE;
    const worldPixelHeight = world.height * TILE_SIZE;

    const player: GameState['player'] = {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      facing: 1,
      onGround: true,
      dropThroughTimer: 0,
      hp: 100,
      maxHp: 100,
      mana: PLAYER_BASE_MAX_MANA,
      maxMana: PLAYER_BASE_MAX_MANA,
      coins: 0,
      invulnTimer: 0,
      respawnTimer: 0,
      dead: false,
      spawnX,
      spawnY,
      equippedArmor: null,
      accessories: [null, null, null, null, null],
      ammoSlots: [null, null, null, null],
      rocketFlightTime: 0,
      doubleJumpAvailable: false,
      wingFlightTime: MAX_WING_FLIGHT_TIME,
      isGliding: false,
      holyDodgeCooldown: 0,
      holyDodgeReady: false,
      regenAccumulator: 0,
      inventory,
      trashSlot: null,
      selectedSlot: 0,
      swingTimer: 0,
      swingDuration: 0.28,
      swingAngle: 0,
      useCooldown: 0,
      miningTarget: null,
      animTimer: 0,
      mountedSlime: false,
      mountedUfo: false,
      buffs: createInitialBuffs(),
      recoilTimer: 0,
      recoilDuration: 0.12,
      aimAngle: 0,
      breath: MAX_PLAYER_BREATH,
      maxBreath: MAX_PLAYER_BREATH,
      drownTimer: 0,
      onRope: false,
      inMinecart: false,
      minecartSpeed: 0,
      dashTimer: 0,
      dashCooldown: 0,
      fallStartY: spawnY,
      shiftAutoToolSlot: null,
    };

    const boss: GameState['boss'] = {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 32,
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
    };

    const npcs = createInitialNpcs(world, spawnX, spawnY);

    return {
      world,
      player,
      drops: [],
      enemies: [],
      npcs,
      bombs: [],
      boss,
      wormBoss: createInitialWormBoss(),
      wallBoss: createInitialWallBoss(),
      kingSlime: createInitialKingSlime(),
      slimeRain: createInitialSlimeRain(),
      skeletron: createInitialSkeletron(),
      twinsBoss: createInitialTwinsBoss(),
      destroyerBoss: createInitialDestroyer(),
      skeletronPrime: createInitialSkeletronPrime(),
      moonLord: createInitialMoonLord(),
      queenBee: createInitialQueenBee(),
      plantera: createInitialPlantera(),
      queenSlime: createInitialQueenSlime(),
      golem: createInitialGolem(),
      dukeFishron: createInitialDukeFishron(),
      empressOfLight: createInitialEmpressOfLight(),
      brainBoss: createInitialBrainBoss(),
      brainDefeated: false,
      invasion: createInitialInvasion(),
      lunarEvent: createInitialLunarEvent(),
      grapple: null,
      projectiles: [],
      particles: [],
      fallingSands: [],
      rollingBoulders: [],
      floatingTexts: [],
      slashArcs: [],
      time: {
        dayTime,
        dayCount: 1,
        ambientLight: ambient,
      },
      weather: createInitialWeather(),
      camera: {
        x: clamp(player.x + player.width / 2 - cameraWidth / 2, 0, Math.max(0, worldPixelWidth - cameraWidth)),
        y: clamp(player.y + player.height / 2 - cameraHeight / 2, 0, Math.max(0, worldPixelHeight - cameraHeight)),
        width: cameraWidth,
        height: cameraHeight,
        shakeTimer: 0,
        shakeIntensity: 0,
      },
      inventoryOpen: false,
      checklistOpen: false,
      shopOpen: false,
      openStorageChest: null,
      activeDialogue: null,
      minions: [],
      pylons: createInitialPylons(world, spawnX),
      pylonOpen: false,
      victoryShown: false,
      wormVictoryShown: false,
      wallVictoryShown: false,
      kingSlimeVictoryShown: false,
      skeletronVictoryShown: false,
      twinsVictoryShown: false,
      destroyerVictoryShown: false,
      primeVictoryShown: false,
      moonLordVictoryShown: false,
      queenBeeVictoryShown: false,
      planteraVictoryShown: false,
      dungeonGuardianCooldown: 0,
      hardmodeUnlocked: false,
      hardmodeOresBlessed: false,
      expertMode: false,
      treasureBagsOpened: 0,
      nextEntityId: 1,
      statusMessage: '欢迎来到泰拉瑞亚 Demo！左键挖掘，右键放置；向右探索可进入腐化之地。',
      statusMessageTimer: 5,
    };
  }

  private handleFrameInput(): void {
    const player = this.state.player;
    const victoryModalOpen =
      this.state.victoryShown ||
      this.state.wormVictoryShown ||
      this.state.wallVictoryShown ||
      this.state.kingSlimeVictoryShown ||
      this.state.skeletronVictoryShown ||
      this.state.twinsVictoryShown ||
      this.state.destroyerVictoryShown ||
      this.state.primeVictoryShown ||
      this.state.moonLordVictoryShown ||
      this.state.queenBeeVictoryShown ||
      this.state.planteraVictoryShown;
    if (this.input.wasPressed('Escape')) {
      if (this.state.worldMapOpen === true) {
        // Escape always closes the full-screen map before any other modal.
        this.state.worldMapOpen = false;
        player.miningTarget = null;
      } else {
        const otherModalOpen =
          this.hud.isHelpOpen() ||
          this.state.inventoryOpen ||
          this.state.checklistOpen === true ||
          this.state.shopOpen === true ||
          (this.state.openStorageChest ?? null) !== null ||
          (this.state.activeDialogue ?? null) !== null ||
          this.state.pylonOpen === true ||
          victoryModalOpen;
        if (!otherModalOpen && this.hud.isGraphicsPanelOpen()) {
          this.hud.closeGraphicsPanel();
        }
        if (this.hud.isHelpOpen()) {
          this.hud.closeHelp();
        }
        this.state.inventoryOpen = false;
        this.state.checklistOpen = false;
        this.state.shopOpen = false;
        this.closeStorageChest();
        this.state.activeDialogue = null;
        this.state.pylonOpen = false;
        player.miningTarget = null;
      }
    }
    if (this.input.wasPressed('KeyM')) {
      this.toggleWorldMap();
    }
    if (this.input.wasPressed('KeyL')) {
      this.toggleChecklist();
    }
    if (this.input.wasPressed('KeyE')) {
      if (this.state.openStorageChest) {
        this.closeStorageChest();
        player.miningTarget = null;
      } else {
        this.toggleInventory();
      }
    }
    for (let index = 0; index < HOTBAR_SIZE; index += 1) {
      if (this.input.wasPressed(`Digit${index + 1}`)) {
        player.selectedSlot = index;
        player.miningTarget = null;
      }
    }
    if (this.input.wheelDelta !== 0) {
      const direction = this.input.wheelDelta > 0 ? 1 : -1;
      const steps = Math.max(1, Math.round(Math.abs(this.input.wheelDelta)));
      const shifted = player.selectedSlot + direction * steps;
      player.selectedSlot = ((shifted % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
      player.miningTarget = null;
    }
    this.cancelFishingOnHotbarChange();
    if (this.input.wasPressed('KeyT')) {
      this.toggleDayNight();
    }
    if (this.input.wasPressed('KeyV')) {
      this.handleCycleWeather();
    }
    if (this.input.wasPressed('KeyP') && !player.dead && !victoryModalOpen) {
      this.togglePylons();
    }
    const uiOpen =
      this.state.worldMapOpen === true ||
      this.state.inventoryOpen ||
      this.state.checklistOpen === true ||
      this.state.shopOpen === true ||
      (this.state.openStorageChest ?? null) !== null ||
      (this.state.activeDialogue ?? null) !== null ||
      this.state.pylonOpen === true ||
      this.hud.isHelpOpen() ||
      victoryModalOpen;
    if (
      !uiOpen &&
      !player.dead &&
      (this.input.wasPressed('ControlLeft') ||
        this.input.wasPressed('ControlRight'))
    ) {
      this.toggleSmartCursor();
    }
    if (this.input.wasPressed('KeyH') && !uiOpen && !player.dead) {
      if (quickHeal(this.state, this.combatCallbacks)) {
        this.sound.playPickup();
      } else {
        this.setStatus(
          player.hp >= player.maxHp ? '生命值已满' : '背包里没有可用的回复品',
          1.6,
        );
      }
    }
    if (this.input.wasPressed('KeyJ') && !uiOpen && !player.dead) {
      if (quickMana(this.state, this.combatCallbacks)) {
        this.sound.playPickup();
      } else {
        this.setStatus(
          (player.mana ?? 0) >= (player.maxMana ?? 200)
            ? '魔力已满'
            : '背包里没有魔力药水',
          1.6,
        );
      }
    }
    if (this.input.wasPressed('KeyB') && !uiOpen && !player.dead) {
      const buffCount = quickBuff(this.state, this.combatCallbacks);
      if (buffCount > 0) {
        this.sound.playPickup();
      } else {
        this.setStatus('没有可补充的增益药水', 1.6);
      }
    }
    if (this.input.wasPressed('KeyK') && !uiOpen && !player.dead) {
      this.handleHousingQuery();
    }
    if (this.input.wasPressed('KeyX') && !uiOpen && !player.dead) {
      const dismissed = dismissAllMinions(this.state, this.combatCallbacks);
      if (dismissed > 0) {
        this.sound.playBreak();
      }
    }
    if (this.input.wasPressed('KeyR') && !uiOpen && !player.dead) {
      if (tryMountMinecart(this.state, this.combatCallbacks)) {
        this.sound.playPickup();
      } else {
        this.toggleSlimeMount();
      }
    }
    if (this.input.wasPressed('KeyU') && !uiOpen && !player.dead) {
      this.toggleUfoMount();
    }
    if (this.input.wasPressed('KeyF') && !uiOpen && !player.dead) {
      if (tryRescueBoundNpc(this.state, undefined, undefined, this.combatCallbacks)) {
        this.sound.playPickup();
      } else if (countItem(player, 'grappling_hook') > 0) {
        if (this.state.grapple?.active && this.state.grapple.latched) {
          releaseGrappleHook(this.state, false);
        } else {
          fireGrappleHook(this.state, this.mouseWorldX, this.mouseWorldY, {
            onShoot: () => this.sound.playBow(),
            onLatch: () => this.sound.playHit(),
            onSpawnParticle: (px, py, color, count) =>
              this.spawnParticles(px, py, color, count, 1),
          });
        }
      }
    }

    if (this.input.wasPressed('KeyQ') && !uiOpen && !player.dead) {
      // Quick throw toward the cursor so loot can be dropped straight into a
      // nearby shimmer pool without opening the inventory.
      if (
        dropSelectedItem(
          this.state,
          this.mouseWorldX,
          this.mouseWorldY,
          1,
          this.combatCallbacks,
        )
      ) {
        player.miningTarget = null;
      }
    }
    if (this.input.wasPressed('Slash') && !player.dead) {
      if (!this.hud.isHelpOpen()) {
        this.state.inventoryOpen = false;
        this.state.checklistOpen = false;
        this.state.shopOpen = false;
        this.closeStorageChest();
        this.state.activeDialogue = null;
        this.state.pylonOpen = false;
        player.miningTarget = null;
      }
      this.hud.toggleHelp();
    }
  }

  private handleHousingQuery(): void {
    const targetTx = Math.floor(this.mouseWorldX / TILE_SIZE);
    const targetTy = Math.floor(this.mouseWorldY / TILE_SIZE);
    const result = diagnoseHousingAt(this.state, targetTx, targetTy);

    if (result.ok) {
      this.sound.playPickup();
    } else {
      this.sound.playHit();
    }

    const color = result.ok ? '#4ade80' : '#f59e0b';
    const px = result.tx * TILE_SIZE + 8;
    const py = result.ty * TILE_SIZE;
    this.spawnParticles(px, py, color, 14, 1);
    this.addFloatingText(px, py - 6, result.ok ? '合格房屋!' : '房屋不合格', color);
    this.setStatus(result.message, 4.5);
  }

  private toggleDayNight(): void {
    const time = this.state.time;
    const toNight = time.dayTime < 0.6;
    time.dayTime = toNight ? NIGHT_TIME : START_DAY_TIME;
    time.ambientLight = computeAmbientLight(time.dayTime);
    this.lightDirty = true;
    this.setStatus(toNight ? '时间切换到夜晚，火把能照亮洞穴' : '时间切换到白天', 2.2);
  }

  private handleCycleWeather(): void {
    const next = cycleWeather(this.state);
    this.setStatus(
      `天气已切换为：${getWeatherLabel(next)}（按 V 键随时切换）`,
      2.4,
    );
  }

  private handleToggleExpertMode(): void {
    toggleExpertMode(this.state, this.combatCallbacks);
    this.sound.playPickup();
    saveToStorage(this.state);
  }

  /** Closes the storage chest panel and plays the latch thud when it was open. */
  private closeStorageChest(): void {
    if ((this.state.openStorageChest ?? null) !== null) {
      this.sound.playChestClose();
      this.state.openStorageChest = null;
    }
  }

  private toggleInventory(): void {
    this.state.inventoryOpen = !this.state.inventoryOpen;
    if (this.state.inventoryOpen) {
      this.state.checklistOpen = false;
      this.state.pylonOpen = false;
    }
    this.closeStorageChest();
    this.state.player.miningTarget = null;
  }

  private toggleChecklist(): void {
    this.state.checklistOpen = !(this.state.checklistOpen === true);
    if (this.state.checklistOpen) {
      this.state.inventoryOpen = false;
      this.state.shopOpen = false;
      this.closeStorageChest();
      this.state.pylonOpen = false;
    }
    this.state.player.miningTarget = null;
  }

  private togglePylons(): void {
    this.state.pylonOpen = !(this.state.pylonOpen === true);
    if (this.state.pylonOpen) {
      this.state.inventoryOpen = false;
      this.state.checklistOpen = false;
      this.state.shopOpen = false;
      this.closeStorageChest();
      this.state.player.miningTarget = null;
    }
  }

  private toggleWorldMap(): void {
    const opening = this.state.worldMapOpen !== true;
    this.state.worldMapOpen = opening;
    if (opening) {
      // The full-screen map is exclusive: drop every competing panel so the
      // world stays paused behind the fog-of-war overlay.
      this.state.inventoryOpen = false;
      this.state.checklistOpen = false;
      this.state.shopOpen = false;
      this.closeStorageChest();
      this.state.activeDialogue = null;
      this.state.pylonOpen = false;
      if (this.hud.isHelpOpen()) {
        this.hud.closeHelp();
      }
      if (this.hud.isGraphicsPanelOpen()) {
        this.hud.closeGraphicsPanel();
      }
    }
    this.state.player.miningTarget = null;
  }

  private handleTeleportPylon(biome: PylonBiome): void {
    const result = teleportToPylon(
      this.state,
      biome,
      this.combatCallbacks,
    );
    if (result.ok) {
      this.sound.playPickup();
      this.recenterCamera();
      this.lightDirty = true;
      this.refreshLighting(true);
      saveToStorage(this.state);
    }
  }

  private cancelFishingOnHotbarChange(): void {
    const bobber = this.state.fishingBobber;
    if (!bobber || !bobber.active) {
      return;
    }
    const player = this.state.player;
    const selected = player.inventory[player.selectedSlot];
    if (!selected || selected.itemId !== 'fishing_rod') {
      this.state.fishingBobber = null;
      this.setStatus('已收回鱼线', 1.2);
    }
  }

  private handleReforgeSlot(slotIndex: number): void {
    const player = this.state.player;
    const result = reforgeInventorySlot(this.state, slotIndex);
    if (!result.ok) {
      this.sound.playHit();
      this.setStatus(result.message, 2.2);
      return;
    }
    this.sound.playReforgeAnvil();
    const itemId = result.itemId;
    const newPrefix = result.newPrefix;
    const affixColor =
      newPrefix !== undefined ? PREFIX_DEFS[newPrefix].color : '#fbbf24';
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    this.spawnParticles(centerX, centerY, '#fbbf24', 18, 1.25);
    this.spawnParticles(centerX, centerY, affixColor, 14, 1);
    if (itemId !== undefined) {
      const displayName = formatPrefixedItemName(itemId, newPrefix);
      this.addFloatingText(centerX, player.y - 10, displayName, affixColor);
    }
    this.setStatus(result.message, 2.8);
  }

  private handleToggleFavorite(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot || slot.count <= 0) {
      this.setStatus('该槽位没有可收藏的物品', 1.6);
      return;
    }
    const itemName = ITEMS[slot.itemId].name;
    const favorited = toggleSlotFavorite(player, slotIndex);
    this.sound.playPickup();
    this.setStatus(
      favorited
        ? `★ 已收藏锁定：${itemName}（防丢弃/防堆叠）`
        : `已取消收藏锁定：${itemName}`,
      2.4,
    );
  }

  private toggleSmartCursor(): void {
    const enabled = this.state.smartCursorEnabled !== true;
    this.state.smartCursorEnabled = enabled;
    this.sound.playPickup();
    this.setStatus(
      enabled
        ? '✦ 智能光标已开启（自动挖矿/铺路）'
        : '已关闭智能光标（恢复精准手动光标）',
      2.6,
    );
  }

  private handleTrashSlot(slotIndex: number): void {
    const player = this.state.player;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= player.inventory.length) {
      return;
    }
    if (isSlotFavorited(player, slotIndex)) {
      this.setStatus('★ 已收藏锁定的物品无法丢弃（Alt+点击可解锁）', 2.4);
      return;
    }
    const slot = player.inventory[slotIndex];
    if (!slot) {
      this.setStatus('该槽位没有可丢弃的物品', 1.4);
      return;
    }
    const itemId = slot.itemId;
    const before = slot.count;
    trashInventorySlot(player, slotIndex);
    const after = player.inventory[slotIndex];
    const remaining = after && after.itemId === itemId ? after.count : 0;
    if (remaining >= before) {
      this.setStatus('垃圾桶已满，无法丢弃该物品', 1.8);
      return;
    }
    this.sound.playBreak();
    this.setStatus(
      `已丢弃 ${ITEMS[itemId].name} ×${before - remaining} 到垃圾桶`,
      2.2,
    );
  }

  private handleRestoreTrash(): void {
    const player = this.state.player;
    const trash = player.trashSlot;
    if (!trash) {
      this.setStatus('垃圾桶是空的', 1.4);
      return;
    }
    const itemId = trash.itemId;
    const before = trash.count;
    restoreTrashSlot(player);
    const after = player.trashSlot;
    const remaining = after && after.itemId === itemId ? after.count : 0;
    if (remaining >= before) {
      this.setStatus('背包已满，无法从垃圾桶取回物品', 2);
      return;
    }
    this.sound.playPickup();
    this.setStatus(
      `已从垃圾桶取回 ${ITEMS[itemId].name} ×${before - remaining}`,
      2.2,
    );
  }

  private handleSortInventory(): void {
    const changed = sortPlayerInventory(this.state.player);
    this.sound.playSort();
    this.setStatus(changed ? '背包已整理' : '背包已很整齐', 2);
  }

  private handleQuickStack(): void {
    const result = quickStackToNearbyChests(this.state, 12);
    if (result.movedItems > 0) {
      const player = this.state.player;
      const fromX = player.x + player.width / 2;
      const fromY = player.y + player.height / 2;
      const flights = this.state.chestFlights ?? [];
      this.state.chestFlights = flights;
      for (const transfer of result.transfers) {
        // Keep the sky readable: the oldest trail yields its slot first.
        if (flights.length >= 16) {
          flights.shift();
        }
        flights.push({
          fromX,
          fromY,
          toX: transfer.chestTx * TILE_SIZE + TILE_SIZE / 2,
          toY: transfer.chestTy * TILE_SIZE + TILE_SIZE / 2,
          color: ITEMS[transfer.itemId].color,
          age: 0,
          maxAge: 0.48,
        });
      }
      this.sound.playSort();
      this.setStatus(
        `已向附近 ${result.affectedChests} 个宝箱快速堆叠 ${result.movedItems} 件物品`,
        2.4,
      );
      return;
    }
    this.setStatus('附近宝箱没有可合并的同类物品', 2);
  }

  /** One-click "deposit all": protected hotbar/favourited stacks stay put. */
  private handleDepositAllToChest(): void {
    const open = this.state.openStorageChest;
    if (!open) {
      return;
    }
    const chest = getOrCreateStorageChest(this.state.world, open.tx, open.ty);
    const transferred = depositAllToChest(this.state, chest);
    this.sound.playSort();
    this.setStatus(
      `📥 已存入 ${transferred} 件物品（已保护快捷栏与收藏物品）`,
      2.6,
    );
  }

  /** One-click "loot all": the entire chest content flies into the bag. */
  private handleLootAllFromChest(): void {
    const open = this.state.openStorageChest;
    if (!open) {
      return;
    }
    const chest = getOrCreateStorageChest(this.state.world, open.tx, open.ty);
    const transferred = lootAllFromChest(this.state, chest);
    this.sound.playPickup();
    this.setStatus(`📤 已取回 ${transferred} 件物品`, 2.6);
  }

  /** One-click chest tidy-up that never folds prefixed gear into plain stacks. */
  private handleSortStorageChest(): void {
    const open = this.state.openStorageChest;
    if (!open) {
      return;
    }
    const chest = getOrCreateStorageChest(this.state.world, open.tx, open.ty);
    sortStorageChest(chest);
    this.sound.playSort();
    this.setStatus('⇅ 已整理储物箱', 2);
  }

  private handleDepositToChest(invSlotIndex: number): void {
    const open = this.state.openStorageChest;
    if (!open) {
      return;
    }
    const player = this.state.player;
    if (
      !Number.isInteger(invSlotIndex) ||
      invSlotIndex < 0 ||
      invSlotIndex >= player.inventory.length
    ) {
      return;
    }
    const slot = player.inventory[invSlotIndex];
    if (!slot) {
      return;
    }
    const itemId = slot.itemId;
    const before = slot.count;
    const chest = getOrCreateStorageChest(this.state.world, open.tx, open.ty);
    depositToChest(player, chest, invSlotIndex);
    const after = player.inventory[invSlotIndex];
    const remaining = after && after.itemId === itemId ? after.count : 0;
    if (remaining >= before) {
      this.setStatus('储物木箱已满，无法存入该物品', 1.8);
      return;
    }
    this.sound.playPlace();
    this.setStatus(
      `已存入储物木箱：${ITEMS[itemId].name} ×${before - remaining}`,
      2,
    );
  }

  private handleWithdrawFromChest(chestSlotIndex: number): void {
    const open = this.state.openStorageChest;
    if (!open) {
      return;
    }
    const chest = getOrCreateStorageChest(this.state.world, open.tx, open.ty);
    if (
      !Number.isInteger(chestSlotIndex) ||
      chestSlotIndex < 0 ||
      chestSlotIndex >= chest.slots.length
    ) {
      return;
    }
    const slot = chest.slots[chestSlotIndex];
    if (!slot) {
      return;
    }
    const itemId = slot.itemId;
    const before = slot.count;
    withdrawFromChest(this.state.player, chest, chestSlotIndex);
    const after = chest.slots[chestSlotIndex];
    const remaining = after && after.itemId === itemId ? after.count : 0;
    if (remaining >= before) {
      this.setStatus('背包已满，无法从储物木箱取回物品', 1.8);
      return;
    }
    this.sound.playPickup();
    this.setStatus(
      `已取回：${ITEMS[itemId].name} ×${before - remaining}`,
      2,
    );
  }

  private handleCraft(recipeId: string): void {
    const recipe = RECIPES.find((entry) => entry.id === recipeId);
    if (!recipe) {
      return;
    }
    const result = craftRecipeDetailed(
      this.state.world,
      this.state.player,
      recipe,
    );
    if (!result.ok) {
      this.setStatus('材料不足，或需要靠近工作台', 1.8);
      return;
    }
    this.sound.playPickup();
    const displayName = formatPrefixedItemName(
      recipe.result.itemId,
      result.craftedPrefix,
    );
    const alchemySuffix = result.alchemySaved
      ? '（⚗ 炼药台节材生效！）'
      : '';
    this.setStatus(
      `合成成功：${displayName} ×${recipe.result.count}${alchemySuffix}`,
      2.6,
    );
  }

  private handleSlotClick(slotIndex: number): void {
    const player = this.state.player;
    if (slotIndex < 0 || slotIndex >= player.inventory.length) {
      return;
    }
    const slot = player.inventory[slotIndex];
    if (slot) {
      const item = ITEMS[slot.itemId];
      if (item.category === 'vanity') {
        this.handleEquipVanity(slotIndex);
        return;
      }
      if (item.category === 'armor') {
        if (equipArmor(player, slotIndex)) {
          this.sound.playPickup();
          this.setStatus(`已穿戴 ${item.name}`, 1.8);
        }
        return;
      }
      if (item.category === 'accessory') {
        this.equipAccessoryFromSlot(slotIndex);
        return;
      }
      if (item.category === 'ammo') {
        this.handleEquipAmmoSlot(slotIndex);
        return;
      }
      if (item.category === 'consumable') {
        if (slot.itemId === 'treasure_bag') {
          if (openTreasureBag(this.state, slotIndex, this.combatCallbacks)) {
            this.sound.playVictory();
          }
        } else if (isBuffPotion(slot.itemId)) {
          if (consumeBuffPotion(player, slotIndex, this.combatCallbacks)) {
            this.sound.playPickup();
          }
        } else if (this.tryConsumeShimmerCrystal(slotIndex)) {
          // Permanent Aether crystal consumption is handled by the helper.
        } else if (slot.itemId === 'life_crystal') {
          this.useLifeCrystal(slotIndex);
        } else if (
          slot.itemId === 'wooden_crate' ||
          slot.itemId === 'iron_crate' ||
          slot.itemId === 'golden_crate' ||
          slot.itemId === 'ocean_crate'
        ) {
          openFishingCrate(this.state, slotIndex, this.combatCallbacks);
        } else if (slot.itemId === 'golden_carp') {
          redeemGoldenCarp(this.state, slotIndex, this.fishingCallbacks);
        } else {
          this.useConsumable(slotIndex);
        }
        return;
      }
    }
    this.swapWithHotbar(slotIndex);
  }

  private swapWithHotbar(slotIndex: number): void {
    const player = this.state.player;
    if (slotIndex === player.selectedSlot) {
      return;
    }
    const selected = player.selectedSlot;
    const temp = player.inventory[selected];
    player.inventory[selected] = player.inventory[slotIndex];
    player.inventory[slotIndex] = temp;
  }

  private handleManualSave(): void {
    const saved = saveToStorage(this.state);
    if (saved) {
      this.sound.playPickup();
      this.setStatus('存档已保存', 2);
    } else {
      this.setStatus('存档失败：浏览器存储不可用', 2.4);
    }
  }

  private handleNewWorld(evilType: WorldEvilType = 'corruption'): void {
    clearStorage();
    this.state = this.createInitialState(
      this.viewWidth,
      this.viewHeight,
      evilType,
    );
    this.renderer.resetChunkCache(this.state.world);
    this.wasHardmodeCorruptionUnlocked = false;
    this.autoSaveTimer = 0;
    this.digSoundTimer = 0;
    this.hermesParticleTimer = 0;
    this.waterBubbleTimer = 0;
    this.playerWasInWater = false;
    this.wasUnderwater = false;
    this.playerWasOnGround = true;
    this.footstepDustTimer = 0;
    this.wiredPlateCooldown = 0;
    this.lightingTimer = 0;
    this.lastLightAmbient = Number.NaN;
    this.lastLightCameraX = Number.NaN;
    this.lastLightCameraY = Number.NaN;
    this.lightDirty = true;
    this.recenterCamera();
    this.refreshFogReveal(true);
    this.refreshLighting(true);
    this.mouseWorldX = this.state.player.spawnX + this.state.player.width / 2;
    this.mouseWorldY = this.state.player.spawnY + this.state.player.height / 2;
    this.setStatus(
      evilType === 'crimson'
        ? '已创建猩红世界：向右探索猩红之地，用血腥脊椎召唤克苏鲁之脑'
        : '已创建新世界',
      3,
    );
    this.hud.sync(this.state, this.sound.muted, this.sound.bgmMuted, this.sound.currentTrack);
  }

  private handleToggleMute(): void {
    this.sound.muted = !this.sound.muted;
    this.setStatus(this.sound.muted ? '音效已关闭' : '音效已开启', 1.6);
    this.hud.sync(this.state, this.sound.muted, this.sound.bgmMuted, this.sound.currentTrack);
  }

  private handleToggleBgm(): void {
    this.sound.setBgmMuted(!this.sound.bgmMuted);
    this.setStatus(
      this.sound.bgmMuted ? '背景音乐已关闭' : '背景音乐已开启',
      1.6,
    );
    this.hud.sync(this.state, this.sound.muted, this.sound.bgmMuted, this.sound.currentTrack);
  }

  private recenterCamera(): void {
    const state = this.state;
    const player = state.player;
    const camera = state.camera;
    camera.width = this.viewWidth;
    camera.height = this.viewHeight;
    camera.x = clamp(
      player.x + player.width / 2 - this.viewWidth / 2,
      0,
      Math.max(0, state.world.width * TILE_SIZE - this.viewWidth),
    );
    camera.y = clamp(
      player.y + player.height / 2 - this.viewHeight / 2 - 14,
      0,
      Math.max(0, state.world.height * TILE_SIZE - this.viewHeight),
    );
  }

  private update(dt: number): void {
    const time = this.state.time;
    const sleepingPlayer = this.state.player;
    if (sleepingPlayer.sleeping === true) {
      // Any movement / jump key (or S) stands the player up immediately.
      const wakePressed =
        this.input.wasPressed('KeyA') ||
        this.input.wasPressed('KeyD') ||
        this.input.wasPressed('ArrowLeft') ||
        this.input.wasPressed('ArrowRight') ||
        this.input.wasPressed('KeyW') ||
        this.input.wasPressed('Space') ||
        this.input.wasPressed('ArrowUp') ||
        this.input.wasPressed('KeyS');
      if (wakePressed) {
        wakePlayerFromBed(this.state, false, this.combatCallbacks);
      }
    }
    updateBedSleepStep(this.state, dt, this.combatCallbacks);
    updateDoorsAndBloodMoonBreach(this.state, dt, this.combatCallbacks);
    updateArenaFurnitureBuffs(this.state, dt);
    updateClassBuffTimers(this.state, dt);
    updateSentries(this.state, dt, this.combatCallbacks);
    updateEventBosses(this.state, dt, this.combatCallbacks);
    updateCritters(this.state, dt);
    if ((this.state.critters?.length ?? 0) === 0 && !this.state.player.dead) {
      const baseX = this.state.player.spawnX;
      const baseY = this.state.player.spawnY + 18;
      spawnCritter(this.state, 'bunny', baseX + 56, baseY);
      spawnCritter(this.state, 'squirrel', baseX - 64, baseY);
      spawnCritter(this.state, 'butterfly', baseX + 36, baseY - 34);
      spawnCritter(this.state, 'bird', baseX - 42, baseY - 46);
    }
    if (this.touchState) {
      const ts = this.touchState;
      if (ts.toggleInventory) {
        ts.toggleInventory = false;
        this.state.inventoryOpen = !this.state.inventoryOpen;
      }
      if (!this.state.player.dead && !this.state.inventoryOpen) {
        // v2.34.2: horizontal velocity, jumping, wing glide and platform
        // drop-through are all resolved inside updatePlayer(), where the
        // physics pass actually consumes them. Writing player.vx/vy here was
        // immediately overwritten by the keyboard-only branch and zeroed the
        // joystick every single frame.
        // Joystick pushed down: refresh the one-way platform drop timer so the
        // player falls smoothly through wooden platforms.
        if (ts.moveY > 0.6) {
          this.state.player.dropThroughTimer = Math.max(
            this.state.player.dropThroughTimer,
            0.2,
          );
        }
        if (ts.quickHeal) {
          ts.quickHeal = false;
          if (quickHeal(this.state, this.combatCallbacks)) {
            this.sound.playPickup();
          } else {
            this.setStatus(
              this.state.player.hp >= this.state.player.maxHp
                ? '生命值已满'
                : '背包里没有可用的回复品',
              1.6,
            );
          }
        }
        if (ts.actionHold) {
          this.handleTouchPrimaryAction(dt);
        }
      } else {
        ts.quickHeal = false;
      }
    }
    updateGorePieces(this.state, dt);
    evaluateAchievements(this.state);
    updateAchievementToasts(this.state, dt);
    updateNpcSocialEmotes(this.state, dt);
    compute20FrameWalkPose(this.state.player, dt);
    updatePlayerCapePhysics(
      this.state.player,
      this.state.weather?.windSpeed ?? 0,
      dt,
    );
    if (this.input.wasPressed('F1')) {
      if (switchPlayerLoadout(this.state.player, 0)) {
        this.setStatus('🛡 已切换至配装 1（F1）', 1.8);
      }
    } else if (this.input.wasPressed('F2')) {
      if (switchPlayerLoadout(this.state.player, 1)) {
        this.setStatus('⚔ 已切换至配装 2（F2）', 1.8);
      }
    } else if (this.input.wasPressed('F3')) {
      if (switchPlayerLoadout(this.state.player, 2)) {
        this.setStatus('✨ 已切换至配装 3（F3）', 1.8);
      }
    }
    const prevDayTime = time.dayTime;
    // The bed sleep loop makes day/night flow at a precise 5x.
    time.dayTime +=
      (dt * getSleepTimeScale(this.state)) / DAY_LENGTH_SECONDS;
    if (prevDayTime < 0.6 && time.dayTime >= 0.6) {
      triggerNaturalWorldEvent(this.state, 'dusk', this.buildBossCallbacks());
    }
    if (time.dayTime >= 1) {
      time.dayTime -= 1;
      time.dayCount += 1;
      this.setStatus(`第 ${time.dayCount} 天开始了`, 2.5);
      triggerNaturalWorldEvent(this.state, 'dawn', this.buildBossCallbacks());
    }
    time.ambientLight = computeAmbientLight(time.dayTime);
    updateWeather(this.state, dt, {
      onStatusMessage: (message) => this.setStatus(message, 3.0),
    });
    if (this.state.statusMessageTimer > 0) {
      this.state.statusMessageTimer = Math.max(0, this.state.statusMessageTimer - dt);
    }

    this.updateMouseWorld();
    // Honey and sunflower contact are evaluated before movement so the same
    // frame already uses honey drag and the sunflower cheer speed bonus.
    this.playerInHoney = updateHoneyAndSunflowerEffects(
      this.state,
      dt,
      this.combatCallbacks,
    ).inHoney;
    this.updatePlayer(dt);
    const headUnderwater = isPlayerHeadUnderwater(this.state);
    this.sound.setUnderwaterMuffle(headUnderwater);
    if (headUnderwater && !this.wasUnderwater) {
      // Just ducked under the surface: one splash accent on the transition.
      this.sound.playSplash();
    }
    this.wasUnderwater = headUnderwater;
    // Aether buoyancy caps the fall speed while the player touches shimmer.
    applyPlayerShimmerEffect(this.state, dt, this.combatCallbacks);
    // Fog-of-war reveal is throttled to every 2 tiles of movement so the
    // bitmap only changes when the player actually explores new ground.
    this.refreshFogReveal(false);
    const aimPlayer = this.state.player;
    aimPlayer.aimAngle = Math.atan2(
      this.mouseWorldY - (aimPlayer.y + 11),
      this.mouseWorldX - (aimPlayer.x + aimPlayer.width / 2),
    );
    aimPlayer.recoilTimer = Math.max(0, (aimPlayer.recoilTimer ?? 0) - dt);
    if (this.state.slashArcs && this.state.slashArcs.length > 0) {
      updateSlashArcs(this.state.slashArcs, dt);
    }
    this.updateSlimeMountStomp();
    this.updateActions(dt);
    const signatureUiOpen =
      this.state.worldMapOpen === true ||
      this.state.inventoryOpen ||
      this.state.checklistOpen === true ||
      this.state.shopOpen === true ||
      (this.state.openStorageChest ?? null) !== null ||
      (this.state.activeDialogue ?? null) !== null ||
      this.state.pylonOpen === true ||
      this.hud.isHelpOpen() ||
      this.state.victoryShown ||
      this.state.wormVictoryShown ||
      this.state.wallVictoryShown ||
      this.state.kingSlimeVictoryShown ||
      this.state.skeletronVictoryShown ||
      this.state.twinsVictoryShown ||
      this.state.destroyerVictoryShown ||
      this.state.primeVictoryShown ||
      this.state.moonLordVictoryShown ||
      this.state.queenBeeVictoryShown ||
      this.state.planteraVictoryShown;
    const sigRes = updateSignatureWeapons(
      this.state,
      dt,
      this.mouseWorldX,
      this.mouseWorldY,
      this.input.mouseLeft && !signatureUiOpen,
      this.combatCallbacks,
    );
    if (sigRes.flailImpact) {
      this.sound.playFlailImpact();
    }
    updateFishingBobber(this.state, dt, this.fishingCallbacks);
    const wasDead = this.state.player.dead;
    updateEnemies(this.state, dt, this.combatCallbacks);
    updateProjectiles(this.state, dt, this.combatCallbacks);
    updatePlayerBreath(this.state, dt, this.buildLiquidCallbacks());
    updateLiquidSimulation(this.state, dt, this.buildLiquidCallbacks());
    updateFallingSands(this.state, dt, this.buildSandboxCallbacks());
    checkPressurePlates(this.state, dt, this.buildTrapCallbacks());
    // v2.22.0 wired pressure plates fire the connected mechanism circuit.
    this.wiredPlateCooldown = Math.max(0, this.wiredPlateCooldown - dt);
    if (this.wiredPlateCooldown <= 0 && !this.state.player.dead) {
      const platePlayer = this.state.player;
      const minTx = Math.floor(platePlayer.x / TILE_SIZE) - 1;
      const maxTx = Math.floor((platePlayer.x + platePlayer.width) / TILE_SIZE) + 1;
      const minTy = Math.floor((platePlayer.y + platePlayer.height - 4) / TILE_SIZE) - 1;
      const maxTy = Math.floor((platePlayer.y + platePlayer.height + 4) / TILE_SIZE) + 1;
      let fired = false;
      for (let ty = minTy; ty <= maxTy && !fired; ty += 1) {
        for (let tx = minTx; tx <= maxTx; tx += 1) {
          if (
            getTile(this.state.world, tx, ty) !== TileType.PressurePlate ||
            !hasWire(this.state.world, tx, ty)
          ) {
            continue;
          }
          triggerWireNetwork(
            this.state,
            tx,
            ty,
            this.combatCallbacks,
            performance.now(),
          );
          this.renderer.markRegionDirty(tx - 2, ty - 2, tx + 2, ty + 2);
          this.lightDirty = true;
          this.wiredPlateCooldown = 0.9;
          fired = true;
          break;
        }
      }
    }
    updateRollingBoulders(this.state, dt, this.buildTrapCallbacks());
    updateMinions(this.state, dt, this.combatCallbacks);
    updateLavaHazard(this.state, dt, this.combatCallbacks);
    const doorCenterTx = Math.floor(
      (this.state.player.x + this.state.player.width / 2) / TILE_SIZE,
    );
    const doorCenterTy = Math.floor(
      (this.state.player.y + this.state.player.height / 2) / TILE_SIZE,
    );
    const doorSnapshot: Array<[number, number, TileType]> = [];
    for (let ty = doorCenterTy - 5; ty <= doorCenterTy + 5; ty += 1) {
      for (let tx = doorCenterTx - 5; tx <= doorCenterTx + 5; tx += 1) {
        const tile = getTile(this.state.world, tx, ty);
        if (tile === TileType.DoorClosed || tile === TileType.DoorOpen) {
          doorSnapshot.push([tx, ty, tile]);
        }
      }
    }
    updateDoors(this.state, {
      onDoorOpen: () => this.sound.playDoorOpen(),
      onDoorClose: () => this.sound.playDoorClose(),
    });
    for (const [tx, ty, tile] of doorSnapshot) {
      if (getTile(this.state.world, tx, ty) !== tile) {
        this.renderer.markTileDirty(tx, ty);
      }
    }
    updateNpcs(this.state, dt, this.combatCallbacks);
    const bombsBefore = this.state.bombs ? [...this.state.bombs] : [];
    if (updateBombs(this.state, dt, this.buildBossCallbacks())) {
      this.lightDirty = true;
      const remainingBombs = new Set(this.state.bombs ?? []);
      const sandboxCallbacks = this.buildSandboxCallbacks();
      for (const bomb of bombsBefore) {
        if (remainingBombs.has(bomb)) {
          continue;
        }
        const centerTx = Math.floor(bomb.x / TILE_SIZE);
        const centerTy = Math.floor(bomb.y / TILE_SIZE);
        const radius = Math.max(0, Math.floor(bomb.radius)) + 1;
        this.renderer.markRegionDirty(
          centerTx - radius,
          centerTy - radius,
          centerTx + radius,
          centerTy + radius,
        );
        enqueueLiquidRegion(this.state.world, centerTx, centerTy, radius + 1);
        const topTy = Math.max(0, centerTy - radius);
        const bottomTy = Math.min(this.state.world.height - 1, centerTy + radius);
        for (let tx = centerTx - radius; tx <= centerTx + radius; tx += 1) {
          if (tx < 0 || tx >= this.state.world.width) {
            continue;
          }
          for (let ty = topTy; ty <= bottomTy; ty += 1) {
            setTileSlope(this.state.world, tx, ty, TileSlope.Full);
          }
          // Detonations carve a fresh vertical shaft, so every column may now
          // have unsupported sand waiting directly above the crater.
          triggerSandCollapse(this.state, tx, topTy, sandboxCallbacks);
        }
      }
    }
    updateBoss(this.state, dt, this.buildBossCallbacks());
    if (!this.state.player.dead) {
      const player = this.state.player;
      const maxMana = this.syncPlayerMaxMana();
      player.mana = Math.min(
        maxMana,
        (player.mana ?? PLAYER_BASE_MAX_MANA) + 16 * dt,
      );
      updateWormBoss(this.state, dt, this.buildBossCallbacks());
    }
    const hardmodeOresBlessedBefore = this.state.hardmodeOresBlessed === true;
    updateWallBoss(this.state, dt, this.buildBossCallbacks());
    const corruptionUnlocked =
      this.state.world.hardmodeCorruptionUnlocked === true;
    if (corruptionUnlocked && !this.wasHardmodeCorruptionUnlocked) {
      // The newly carved diagonal V-stripe of Ebonstone / CursedEbonstone must
      // replace stale cached chunks on the very same frame it appears.
      this.renderer.resetChunkCache(this.state.world);
      this.lightDirty = true;
    }
    this.wasHardmodeCorruptionUnlocked = corruptionUnlocked;
    // v2.21.0 hardmode biome creep: throttled to 2.5s and blocked by any
    // sunflower within five tiles. Only changed rectangles are rebaked.
    updateBiomeSpread(this.state, dt, {
      onTilesChanged: (minTx, minTy, maxTx, maxTy) => {
        this.renderer.markRegionDirty(
          minTx - 1,
          minTy - 1,
          maxTx + 1,
          maxTy + 1,
        );
        this.lightDirty = true;
      },
    });
    if (!hardmodeOresBlessedBefore && this.state.hardmodeOresBlessed) {
      this.renderer.markRegionDirty(
        0,
        0,
        this.state.world.width - 1,
        this.state.world.height - 1,
      );
    }
    updateSlimeRain(this.state, dt, this.buildBossCallbacks());
    updateInvasion(this.state, dt, this.buildBossCallbacks());
    updateLunarEvent(this.state, dt, this.buildBossCallbacks());
    this.state.chunkStats = this.renderer.getChunkStats();
    updateKingSlime(this.state, dt, this.buildBossCallbacks());
    updateSkeletron(this.state, dt, this.buildBossCallbacks());
    updateTwinsBoss(this.state, dt, this.buildBossCallbacks());
    updateDestroyer(this.state, dt, this.buildBossCallbacks());
    updateSkeletronPrime(this.state, dt, this.buildBossCallbacks());
    updateQueenBee(this.state, dt, this.buildBossCallbacks());
    updatePlantera(this.state, dt, this.buildBossCallbacks());
    updateExtraBosses(this.state, dt, this.buildBossCallbacks());
    updateMoonLord(this.state, dt, this.buildBossCallbacks());
    updateBrainOfCthulhu(this.state, dt, this.combatCallbacks);
    // v2.23.0 angler daily rotation, herb farm growth and Moon Bite tick.
    ensureDailyAnglerQuest(this.state);
    updateHerbGrowth(this.state, dt);
    tickMoonBite(this.state.player, dt);
    updateDryadBlessing(this.state, dt);
    updatePlayerBuffs(this.state, dt, this.combatCallbacks);
    updateSporeSac(this.state, dt, this.combatCallbacks);
    updateDungeonCurse(this.state, dt, this.buildBossCallbacks());
    if (this.state.player.dead) {
      this.state.player.mountedSlime = false;
      this.state.player.mountedUfo = false;
    }
    if (!wasDead && this.state.player.dead) {
      this.state.inventoryOpen = false;
      this.setStatus('你已阵亡 — 3 秒后在出生点复活（装备已保留）', 3);
    }
    this.updateDrops(dt);
    if (updateShimmerDrops(this.state, dt, this.combatCallbacks) > 0) {
      this.sound.playPickup();
      this.lightDirty = true;
    }
    this.updateParticles(dt);
    this.updateChestFlights(dt);
    this.updateFloatingTexts(dt);
    this.updateCamera(dt);
    this.sound.updateBgm(selectBgmTrack(this.state), dt);
    this.refreshLighting(false);
    if (this.state.camera.shakeTimer > 0) {
      this.state.camera.shakeTimer = Math.max(0, this.state.camera.shakeTimer - dt);
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= AUTO_SAVE_INTERVAL) {
      this.autoSaveTimer = 0;
      saveToStorage(this.state);
    }
  }

  private updateMouseWorld(): void {
    this.mouseWorldX = this.state.camera.x + this.input.mouseScreenX;
    this.mouseWorldY = this.state.camera.y + this.input.mouseScreenY;
  }

  private updatePlayer(dt: number): void {
    const player = this.state.player;
    updateSpelunkerBuff(player, dt);
    if (player.dead) {
      player.mountedSlime = false;
      player.mountedUfo = false;
      player.miningTarget = null;
      player.respawnTimer -= dt;
      this.prevTouchJumpHeld = false;
      if (player.respawnTimer <= 0) {
        this.respawnPlayer();
      }
      return;
    }

    if (player.hp <= 0) {
      player.hp = 0;
      player.dead = true;
      player.mountedSlime = false;
      player.mountedUfo = false;
      player.respawnTimer = 3;
      player.miningTarget = null;
      player.vx = 0;
      this.prevTouchJumpHeld = false;
      this.sound.playHurt();
      this.setStatus('你倒下了……3 秒后在出生点复活', 3);
      return;
    }

    if (this.state.worldMapOpen === true) {
      // The full-screen map pauses world traversal but keeps its own camera
      // and fog viewport live, so no movement input leaks through.
      player.vx = 0;
      player.miningTarget = null;
      this.prevTouchJumpHeld = false;
      return;
    }

    if (player.sleeping === true) {
      // The bed owns the player's position while asleep; the sleep step heals
      // and validates the bed, and a movement key wakes the player up.
      player.vx = 0;
      player.vy = 0;
      player.miningTarget = null;
      player.animTimer += dt * 0.2;
      this.prevTouchJumpHeld = false;
      this.playerWasOnGround = player.onGround;
      return;
    }

    // v2.34.2: the virtual joystick is a first-class movement source. These
    // signals are merged with the keyboard below so the normal physics pass
    // owns player.vx / player.vy instead of being overwritten after touch
    // input was written.
    const touchMoveX =
      this.touchState && Math.abs(this.touchState.moveX) > 0.15
        ? this.touchState.moveX
        : 0;
    const touchJumpHeld = this.touchState
      ? this.touchState.jump || this.touchState.moveY < -0.55
      : false;
    const touchJumpPressed = touchJumpHeld && !this.prevTouchJumpHeld;

    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    player.useCooldown = Math.max(0, player.useCooldown - dt);
    player.swingTimer = Math.max(0, player.swingTimer - dt);

    // Hallowed Armor Holy Protection recharge
    if (player.equippedArmor === 'hallowed_armor') {
      if (!player.holyDodgeReady) {
        player.holyDodgeCooldown = Math.max(0, (player.holyDodgeCooldown ?? 0) - dt);
        if (player.holyDodgeCooldown <= 0) {
          player.holyDodgeReady = true;
          this.addFloatingText(
            player.x + player.width / 2,
            player.y - 10,
            '神圣庇护就绪',
            '#fef08a',
          );
        }
      }
    } else {
      player.holyDodgeReady = false;
    }

    const wasOnGroundBeforeMove = this.playerWasOnGround;
    updatePlayerDash(
      this.state,
      dt,
      {
        leftPressed:
          this.input.wasPressed('KeyA') || this.input.wasPressed('ArrowLeft'),
        rightPressed:
          this.input.wasPressed('KeyD') || this.input.wasPressed('ArrowRight'),
      },
      this.combatCallbacks,
    );

    if (player.inMinecart === true) {
      const riding = updateMinecartPhysics(
        this.state,
        dt,
        {
          left:
            this.input.isDown('KeyA') ||
            this.input.isDown('ArrowLeft') ||
            touchMoveX < 0,
          right:
            this.input.isDown('KeyD') ||
            this.input.isDown('ArrowRight') ||
            touchMoveX > 0,
          jumpPressed: this.input.wasPressed('Space') || touchJumpPressed,
        },
        this.combatCallbacks,
      );
      if (riding) {
        updatePlayerFallDamage(
          this.state,
          wasOnGroundBeforeMove,
          false,
          false,
          this.combatCallbacks,
        );
        if (Math.abs(player.vx) > 1) {
          player.animTimer += dt;
        }
        this.prevTouchJumpHeld = touchJumpHeld;
        this.playerWasOnGround = player.onGround;
        return;
      }
      // Space launched the player out of the cart: keep processing regular
      // walking/jump physics this same frame for a seamless leap.
    }

    if (
      updateRopeClimbing(
        this.state,
        dt,
        {
          up: this.input.isDown('KeyW') || this.input.isDown('ArrowUp'),
          down:
            this.input.isDown('KeyS') ||
            this.input.isDown('ArrowDown') ||
            (this.touchState?.moveY ?? 0) > 0.6,
          left:
            this.input.isDown('KeyA') ||
            this.input.isDown('ArrowLeft') ||
            touchMoveX < 0,
          right:
            this.input.isDown('KeyD') ||
            this.input.isDown('ArrowRight') ||
            touchMoveX > 0,
          jumpPressed: this.input.wasPressed('Space') || touchJumpPressed,
        },
      )
    ) {
      updatePlayerFallDamage(
        this.state,
        wasOnGroundBeforeMove,
        false,
        false,
        this.combatCallbacks,
      );
      this.prevTouchJumpHeld = touchJumpHeld;
      this.playerWasOnGround = player.onGround;
      return;
    }

    if (player.mountedUfo === true) {
      const left =
        this.input.isDown('KeyA') ||
        this.input.isDown('ArrowLeft') ||
        touchMoveX < 0;
      const right =
        this.input.isDown('KeyD') ||
        this.input.isDown('ArrowRight') ||
        touchMoveX > 0;
      if (left && !right) {
        player.vx = -280;
        player.facing = -1;
      } else if (right && !left) {
        player.vx = 280;
        player.facing = 1;
      } else {
        player.vx = 0;
      }

      const upHeld =
        this.input.isDown('KeyW') ||
        this.input.isDown('ArrowUp') ||
        this.input.isDown('Space') ||
        touchJumpHeld;
      const downHeld =
        this.input.isDown('KeyS') ||
        this.input.isDown('ArrowDown') ||
        (this.touchState?.moveY ?? 0) > 0.6;
      if (upHeld) {
        player.vy = -240;
      } else if (downHeld) {
        player.vy = 240;
      } else {
        player.vy *= Math.pow(0.08, dt);
      }

      moveWithCollision(this.state.world, player, dt, downHeld);

      // Keep the flying mount below the world sky ceiling.
      const minY = TILE_SIZE * 2;
      if (player.y < minY) {
        player.y = minY;
        if (player.vy < 0) {
          player.vy = 0;
        }
      }

      if (Math.random() < 0.35) {
        this.spawnParticles(
          player.x + player.width / 2,
          player.y + player.height,
          '#38bdf8',
          1,
          0.45,
        );
      }

      if (
        hasAccessory(player, 'regen_band') &&
        player.hp < player.maxHp &&
        (player.moonBiteTimer ?? 0) <= 0
      ) {
        player.regenAccumulator = (player.regenAccumulator ?? 0) + dt * 1.5;
        while ((player.regenAccumulator ?? 0) >= 1 && player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + 1);
          player.regenAccumulator = (player.regenAccumulator ?? 0) - 1;
        }
      }

      if (player.onGround && Math.abs(player.vx) > 1) {
        player.animTimer += dt;
      } else if (player.onGround) {
        player.animTimer += dt * 0.35;
      }
      this.prevTouchJumpHeld = touchJumpHeld;
      this.playerWasOnGround = player.onGround;
      return;
    }

    const submersion = computeEntitySubmersion(
      this.state,
      player.x,
      player.y,
      player.width,
      player.height,
    );
    const inCobweb = isPlayerInCobweb(this.state.world, player);

    // Splash droplets when the player breaks the water line either way.
    if (submersion.inWater !== this.playerWasInWater) {
      const splashX = player.x + player.width / 2;
      const splashY =
        submersion.waterSurfaceY ?? player.y + player.height - 2;
      this.spawnParticles(splashX, splashY, '#7dd3fc', 10, 0.85);
      this.spawnParticles(splashX, splashY, '#e0f2fe', 6, 0.65);
      this.playerWasInWater = submersion.inWater;
    }

    // Rising pixel air bubbles while the player is mostly submerged.
    if (submersion.submersionRatio >= 0.55) {
      this.waterBubbleTimer -= dt;
      if (this.waterBubbleTimer <= 0) {
        this.waterBubbleTimer = 0.45 + Math.random() * 0.35;
        this.state.particles.push({
          x:
            player.x +
            player.width / 2 +
            (Math.random() - 0.5) * 6,
          y: player.y + 4,
          vx: (Math.random() - 0.5) * 14,
          vy: -42 - Math.random() * 18,
          life: 0.72,
          maxLife: 0.72,
          size: 2,
          color: '#e0f2fe',
          gravity: 0,
        });
        if (this.state.particles.length > 520) {
          this.state.particles.splice(
            0,
            this.state.particles.length - 520,
          );
        }
      }
    }

    const jumpPressedEarly =
      this.input.wasPressed('Space') ||
      this.input.wasPressed('KeyW') ||
      this.input.wasPressed('ArrowUp') ||
      touchJumpPressed;
    if (this.state.grapple?.active) {
      if (jumpPressedEarly && this.state.grapple.latched) {
        releaseGrappleHook(this.state, true);
        this.sound.playJump();
      } else {
        const latchedPull = updateGrappleHook(this.state, dt, {
          onLatch: () => this.sound.playHit(),
          onSpawnParticle: (px, py, color, count) =>
            this.spawnParticles(px, py, color, count, 1),
        });
        if (latchedPull) {
          this.prevTouchJumpHeld = touchJumpHeld;
          return;
        }
      }
    }
    if (player.onGround) {
      player.doubleJumpAvailable = true;
    }

    const bootSpeedBonus = getBootSpeedBonus(player);
    const hasSpeedBoots = bootSpeedBonus > 0;
    let moveSpeed =
      PLAYER_SPEED *
      (1 + bootSpeedBonus) *
      getSpeedMultiplier(player) *
      getAccessoryPrefixMoveSpeedMultiplier(player) *
      getShimmerMoveSpeedMultiplier(player);
    if (this.playerInHoney) {
      // Honey is thick: roughly 58% walking speed and a gentle 42% fall.
      moveSpeed *= 0.58;
    }
    const keyLeft =
      this.input.isDown('KeyA') || this.input.isDown('ArrowLeft');
    const keyRight =
      this.input.isDown('KeyD') || this.input.isDown('ArrowRight');
    if ((player.dashTimer ?? 0) > 0) {
      // The shield owns horizontal velocity for its full 0.18s window.
      const dashDir = player.dashDir ?? player.facing;
      player.vx = dashDir * DASH_SPEED;
      player.facing = dashDir;
    } else if (keyLeft && !keyRight) {
      player.vx = -moveSpeed;
      player.facing = -1;
    } else if (keyRight && !keyLeft) {
      player.vx = moveSpeed;
      player.facing = 1;
    } else if (touchMoveX !== 0) {
      // v2.34.2: analog joystick drives the same movement speed pipeline as
      // the keyboard, so it is not zeroed by the physics pass anymore.
      player.vx = touchMoveX * moveSpeed;
      player.facing = touchMoveX >= 0 ? 1 : -1;
    } else {
      player.vx = 0;
    }
    if (submersion.inWater) {
      // Water drag: roughly 78% of dry-land speed.
      player.vx *= 0.86;
    }
    if (inCobweb) {
      // Cobwebs cling to the player, heavily dampening horizontal momentum.
      player.vx *= 0.48;
    }

    const jumpPressed =
      this.input.wasPressed('Space') ||
      this.input.wasPressed('KeyW') ||
      this.input.wasPressed('ArrowUp') ||
      touchJumpPressed;
    const mountedSlime = player.mountedSlime === true;
    if (jumpPressed && player.onGround) {
      const pillionBonus = hasAccessory(player, 'gelatinous_pillion')
        ? 1.12
        : 1;
      const jumpSpeed =
        (mountedSlime ? PLAYER_JUMP_SPEED * 1.38 : PLAYER_JUMP_SPEED) *
        pillionBonus *
        getJumpHeightMultiplier(player);
      player.vy = -jumpSpeed;
      player.onGround = false;
      this.sound.playJump();
      if (mountedSlime) {
        this.spawnParticles(
          player.x + player.width / 2,
          player.y + player.height,
          '#7dd3fc',
          5,
          0.5,
        );
      }
    } else if (
      jumpPressed &&
      !player.onGround &&
      player.doubleJumpAvailable &&
      hasDoubleJumpAccessory(player)
    ) {
      player.vy = -PLAYER_JUMP_SPEED * 0.92 * getJumpHeightMultiplier(player);
      player.doubleJumpAvailable = false;
      player.onGround = false;
      this.sound.playJump();
      const centerX = player.x + player.width / 2;
      const feetY = player.y + player.height;
      this.spawnParticles(centerX, feetY, '#f8fafc', 10, 0.7);
      this.addFloatingText(centerX, player.y - 6, '二段跳', '#bae6fd');
    }

    const downHeld =
      this.input.isDown('KeyS') ||
      this.input.isDown('ArrowDown') ||
      (this.touchState?.moveY ?? 0) > 0.6;
    if (player.onGround && downHeld) {
      // v2.19.0 hold-S: refresh the one-way platform timer every frame while
      // standing on a platform, so holding S chains through stacked arenas.
      const footTy = Math.floor(
        (player.y + player.height + 2) / TILE_SIZE,
      );
      const footCenterTx = Math.floor(
        (player.x + player.width / 2) / TILE_SIZE,
      );
      const onPlatform =
        getTile(this.state.world, footCenterTx, footTy) ===
          TileType.Platform ||
        getTile(this.state.world, footCenterTx - 1, footTy) ===
          TileType.Platform ||
        getTile(this.state.world, footCenterTx + 1, footTy) ===
          TileType.Platform;
      if (onPlatform) {
        player.dropThroughTimer = 0.16;
        player.onGround = false;
      }
    }

    const dropThrough = player.dropThroughTimer > 0;
    if (dropThrough) {
      player.dropThroughTimer = Math.max(0, player.dropThroughTimer - dt);
    }

    const jumpHeld =
      this.input.isDown('Space') ||
      this.input.isDown('KeyW') ||
      this.input.isDown('ArrowUp') ||
      touchJumpHeld;
    let fallSpeedCap = mountedSlime
      ? MAX_FALL_SPEED * (downHeld ? 1.9 : 1.3)
      : MAX_FALL_SPEED;
    let gravityScale = mountedSlime && downHeld ? 1.4 : 1;
    if (submersion.inWater) {
      // Buoyancy: sink gracefully instead of dropping like a rock, and let
      // held jump input swim smoothly up out of lakes.
      gravityScale *= 0.42;
      fallSpeedCap *= 0.42;
    }
    if (inCobweb) {
      // Terraria-style cobweb stickiness: slow, sticky descent.
      gravityScale *= 0.42;
      fallSpeedCap *= 0.42;
    }
    if (this.playerInHoney) {
      gravityScale *= 0.42;
      fallSpeedCap *= 0.42;
    }
    player.vy = Math.min(
      fallSpeedCap,
      player.vy + GRAVITY * gravityScale * dt,
    );
    if (submersion.inWater && jumpHeld) {
      player.vy = Math.max(player.vy - 420 * dt, -150);
    }

    const wingThrust = applyWingFlightStep(player, jumpHeld, dt);
    if (wingThrust && Math.random() < 0.55) {
      const solar = hasAccessory(player, 'solar_wings');
      this.spawnParticles(
        player.x + player.width / 2 - player.facing * 6,
        player.y + player.height * 0.55,
        solar
          ? Math.random() > 0.45
            ? '#f97316'
            : '#fef08a'
          : Math.random() > 0.4
            ? '#fef9c3'
            : '#f8fafc',
        solar ? 2 : 1,
        solar ? 0.55 : 0.35,
      );
    }

    // v2.20.0 rocket boots: while airborne, holding jump spends fuel for a
    // short orange-white jet lift. Wings always take priority.
    const rocketDuration = getRocketFlightDuration(player);
    if (
      !hasAnyWings(player) &&
      rocketDuration > 0 &&
      jumpHeld &&
      !player.onGround
    ) {
      const remaining = player.rocketFlightTime ?? rocketDuration;
      if (remaining > 0) {
        player.rocketFlightTime = Math.max(0, remaining - dt);
        player.vy += (-285 - player.vy) * Math.min(1, dt * 12);
        if (Math.random() < 0.85) {
          this.spawnParticles(
            player.x + player.width / 2 - player.facing * 4,
            player.y + player.height - 2,
            Math.random() > 0.45 ? '#fb923c' : '#fef3c7',
            Math.random() > 0.5 ? 2 : 1,
            0.35,
          );
        }
      }
    }

    // Capture the takeoff surface before moving so the jump puff still reads
    // the tile the player is pushing off from.
    const takeoffDust = getFootstepDustSpec(
      getTile(
        this.state.world,
        Math.floor((player.x + player.width * 0.5) / TILE_SIZE),
        Math.floor((player.y + player.height + 2) / TILE_SIZE),
      ),
    );

    moveWithCollision(this.state.world, player, dt, dropThrough, {
      autoStep: true,
    });

    updatePlayerFallDamage(
      this.state,
      wasOnGroundBeforeMove,
      submersion.inWater,
      inCobweb,
      this.combatCallbacks,
      this.playerInHoney,
    );

    if (!submersion.inWater) {
      const footTx = Math.floor(
        (player.x + player.width * 0.5) / TILE_SIZE,
      );
      const footTy = Math.floor(
        (player.y + player.height + 2) / TILE_SIZE,
      );
      const dust = getFootstepDustSpec(
        getTile(this.state.world, footTx, footTy),
      );

      // Running footsteps: periodic puffs kicked up behind the trailing boot.
      if (
        player.onGround &&
        Math.abs(player.vx) > 45 &&
        dust !== null
      ) {
        this.footstepDustTimer -= dt;
        if (this.footstepDustTimer <= 0) {
          this.footstepDustTimer = 0.16;
          this.emitFootstepDust(
            player.x + player.width * 0.5 - player.facing * 4,
            player.y + player.height - 1,
            dust.primary,
            dust.secondary,
            2,
            22,
            34,
          );
        }
      }

      // Landing puff: a gentle material-matched burst on touchdown.
      if (!this.playerWasOnGround && player.onGround && dust !== null) {
        this.emitFootstepDust(
          player.x + player.width * 0.5,
          player.y + player.height - 1,
          dust.primary,
          dust.secondary,
          5,
          55,
          38,
        );
      }

      // Jump takeoff puff: dust from the surface left behind.
      if (
        this.playerWasOnGround &&
        !player.onGround &&
        player.vy < -100 &&
        takeoffDust !== null
      ) {
        this.emitFootstepDust(
          player.x + player.width * 0.5,
          player.y + player.height - 1,
          takeoffDust.primary,
          takeoffDust.secondary,
          4,
          38,
          46,
        );
      }
    }

    // Keep the player below the world sky ceiling (also blocks knockback upward).
    const minY = TILE_SIZE * 2;
    if (player.y < minY) {
      player.y = minY;
      if (player.vy < 0) {
        player.vy = 0;
      }
    }

    if (player.onGround) {
      player.doubleJumpAvailable = true;
      player.wingFlightTime = getMaxWingFlightTime(player) || MAX_WING_FLIGHT_TIME;
      player.rocketFlightTime = getRocketFlightDuration(player);
      player.isGliding = false;
    }

    if (hasSpeedBoots && player.onGround && Math.abs(player.vx) > PLAYER_SPEED * 1.1) {
      this.hermesParticleTimer -= dt;
      if (this.hermesParticleTimer <= 0) {
        this.hermesParticleTimer = 0.12;
        this.spawnParticles(
          player.x + player.width / 2 - player.facing * 4,
          player.y + player.height - 2,
          Math.random() > 0.5 ? '#4ade80' : '#a7f3d0',
          1,
          0.35,
        );
      }
    } else {
      this.hermesParticleTimer = Math.max(0, this.hermesParticleTimer - dt);
    }

    const regenRate =
      (hasAccessory(player, 'regen_band') ? 1.5 : 0) +
      (hasAccessory(player, 'sun_stone') && this.state.time.dayTime < 0.6
        ? 2.5
        : 0) +
      getShimmerRegenBonus(player);
    if (
      regenRate > 0 &&
      !player.dead &&
      player.hp < player.maxHp &&
      (player.moonBiteTimer ?? 0) <= 0
    ) {
      player.regenAccumulator = (player.regenAccumulator ?? 0) + dt * regenRate;
      while ((player.regenAccumulator ?? 0) >= 1 && player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 1);
        player.regenAccumulator = (player.regenAccumulator ?? 0) - 1;
      }
    }

    if (player.onGround && Math.abs(player.vx) > 1) {
      player.animTimer += dt;
    } else if (player.onGround) {
      player.animTimer += dt * 0.35;
    }
    this.prevTouchJumpHeld = touchJumpHeld;
    this.playerWasOnGround = player.onGround;
  }

  private updateActions(dt: number): void {
    const state = this.state;
    const player = state.player;
    if (
      player.dead ||
      state.worldMapOpen === true ||
      state.inventoryOpen ||
      state.checklistOpen === true ||
      state.shopOpen === true ||
      (state.openStorageChest ?? null) !== null ||
      state.pylonOpen === true ||
      this.hud.isHelpOpen() ||
      state.victoryShown ||
      state.wormVictoryShown ||
      state.wallVictoryShown ||
      state.kingSlimeVictoryShown ||
      state.skeletronVictoryShown ||
      state.twinsVictoryShown ||
      state.destroyerVictoryShown ||
      state.primeVictoryShown ||
      state.moonLordVictoryShown ||
      state.queenBeeVictoryShown ||
      state.planteraVictoryShown
    ) {
      player.miningTarget = null;
      player.shiftAutoToolSlot = null;
      return;
    }
    // v2.19.0 hold-Shift smart tool: resolve against the cursor and temporarily
    // treat the resolved backpack slot as active without changing the hotbar.
    const shiftHeld =
      this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
    if (shiftHeld) {
      const autoTool = resolveShiftAutoTool(
        state,
        this.mouseWorldX,
        this.mouseWorldY,
      );
      player.shiftAutoToolSlot = autoTool?.slotIndex ?? null;
    } else {
      player.shiftAutoToolSlot = null;
    }
    const activeSlotIndex =
      player.shiftAutoToolSlot ?? player.selectedSlot;
    const selected = player.inventory[activeSlotIndex];
    const item = selected ? ITEMS[selected.itemId] : null;
    this.cancelFishingOnHotbarChange();
    const wantPlace = this.input.mouseRight || this.input.mouseRightJustPressed;
    const leftHeld = this.input.mouseLeft;
    const leftJust = this.input.mouseLeftJustPressed;
    const rightJust = this.input.mouseRightJustPressed;

    const targetTx = Math.floor(this.mouseWorldX / TILE_SIZE);
    const targetTy = Math.floor(this.mouseWorldY / TILE_SIZE);
    // NPC clicks take priority over mining/building so interacting with a
    // guide or merchant never accidentally swings a pickaxe.
    if (
      (leftJust || rightJust) &&
      interactWithNpc(state, this.mouseWorldX, this.mouseWorldY, this.combatCallbacks) !== null
    ) {
      player.miningTarget = null;
      return;
    }
    if (
      (leftJust || rightJust) &&
      tryRescueBoundNpc(
        state,
        this.mouseWorldX,
        this.mouseWorldY,
        this.combatCallbacks,
      )
    ) {
      this.sound.playPickup();
      player.miningTarget = null;
      return;
    }
    if (
      rightJust &&
      openSkyShrine(state, this.mouseWorldX, this.mouseWorldY, this.combatCallbacks)
    ) {
      this.sound.playVictory();
      player.miningTarget = null;
      return;
    }
    if (
      (leftJust || rightJust) &&
      inBounds(state.world, targetTx, targetTy) &&
      getTile(state.world, targetTx, targetTy) === TileType.ChestTile &&
      this.withinReach(targetTx, targetTy) &&
      this.tryOpenChest(targetTx, targetTy)
    ) {
      player.miningTarget = null;
      return;
    }
    if (
      (leftJust || rightJust) &&
      inBounds(state.world, targetTx, targetTy) &&
      getTile(state.world, targetTx, targetTy) === TileType.StorageChest &&
      this.withinReach(targetTx, targetTy)
    ) {
      getOrCreateStorageChest(state.world, targetTx, targetTy);
      state.openStorageChest = { tx: targetTx, ty: targetTy };
      state.inventoryOpen = false;
      state.shopOpen = false;
      player.miningTarget = null;
      this.sound.playChestOpen();
      this.setStatus('打开了储物木箱 — 点击物品即可存入或取回', 2.2);
      return;
    }
    if (
      (leftJust || rightJust) &&
      inBounds(state.world, targetTx, targetTy) &&
      getTile(state.world, targetTx, targetTy) === TileType.Bed &&
      this.withinReach(targetTx, targetTy)
    ) {
      // Beds set the respawn anchor on first use and then toggle sleep mode.
      const bedRes = interactWithBed(
        state,
        targetTx,
        targetTy,
        this.combatCallbacks,
      );
      if (bedRes.handled) {
        if (bedRes.sleeping) {
          this.sound.playBedSleep();
        }
        player.miningTarget = null;
        return;
      }
    }

    // Right-clicking a shimmer tile throws the held item into the Aether pool
    // instead of placing it, feeding the transmutation/decraft loop.
    if (
      rightJust &&
      inBounds(state.world, targetTx, targetTy) &&
      isTileShimmer(state.world, targetTx, targetTy) &&
      this.withinReach(targetTx, targetTy)
    ) {
      dropSelectedItem(
        state,
        this.mouseWorldX,
        this.mouseWorldY,
        1,
        this.combatCallbacks,
      );
      player.miningTarget = null;
      return;
    }

    // Jungle temple interactions resolve before generic placement/mining so a
    // click on the locked door or the Lihzahrd altar never swings a pickaxe.
    if (
      (leftJust || rightJust) &&
      inBounds(state.world, targetTx, targetTy) &&
      this.withinReach(targetTx, targetTy)
    ) {
      const unlockResult = tryUnlockTempleDoor(
        state,
        targetTx,
        targetTy,
        this.combatCallbacks,
      );
      if (unlockResult.unlocked) {
        this.sound.playBreak();
        this.sound.playPickup();
        this.renderer.markRegionDirty(
          targetTx - 2,
          targetTy - 5,
          targetTx + 2,
          targetTy + 5,
        );
        this.lightDirty = true;
        player.miningTarget = null;
        player.useCooldown = 0.35;
        return;
      }
      if (unlockResult.handled) {
        player.miningTarget = null;
        player.useCooldown = 0.35;
        return;
      }
      const altarResult = tryActivateLihzahrdAltar(
        state,
        targetTx,
        targetTy,
        this.buildBossCallbacks(),
      );
      if (altarResult.handled) {
        player.miningTarget = null;
        player.useCooldown = 0.45;
        return;
      }
    }

    // v2.22.0 levers fire the connected red-wire network on left/right click.
    if (
      (leftJust || rightJust) &&
      inBounds(state.world, targetTx, targetTy) &&
      getTile(state.world, targetTx, targetTy) === TileType.Lever &&
      this.withinReach(targetTx, targetTy)
    ) {
      const leverX = targetTx * TILE_SIZE + TILE_SIZE / 2;
      const leverY = targetTy * TILE_SIZE + TILE_SIZE / 2;
      triggerWireNetwork(
        state,
        targetTx,
        targetTy,
        this.combatCallbacks,
        performance.now(),
      );
      this.spawnParticles(leverX, leverY, '#facc15', 10, 0.8);
      this.sound.playHit();
      player.miningTarget = null;
      player.useCooldown = 0.3;
      return;
    }

    if (wantPlace && player.useCooldown <= 0) {
      if (item?.category === 'wall') {
        this.tryPlaceWall();
      } else {
        this.tryPlaceBlock();
      }
    }

    if (!leftHeld && !leftJust) {
      // v2.34.0: the touch "攻/挖" hold drives mining through its own branch;
      // keep its accumulated target alive instead of cancelling every frame.
      const touchMining =
        this.touchState?.actionHold === true &&
        !player.dead &&
        !state.inventoryOpen;
      if (!touchMining) {
        player.miningTarget = null;
      }
      return;
    }

    // Smart cursor resolves the real target tile for tile-based actions.
    // When it is disabled this is exactly the raw mouse tile, preserving feel.
    const cursor = getEffectiveTileCursor(
      state,
      this.mouseWorldX,
      this.mouseWorldY,
    );

    switch (item?.category) {
      case 'wall':
        player.miningTarget = null;
        if ((leftHeld || leftJust || wantPlace) && player.useCooldown <= 0) {
          this.tryPlaceWall();
        }
        return;
      case 'throwable':
        player.miningTarget = null;
        if (leftJust) {
          throwBomb(
            state,
            this.mouseWorldX,
            this.mouseWorldY,
            this.combatCallbacks,
          );
          if (selected && isAimedWeaponItem(selected.itemId)) {
            this.kickWeaponRecoil();
          }
        }
        return;
      case 'block':
        if (player.useCooldown <= 0) {
          this.tryPlaceBlock();
        }
        player.miningTarget = null;
        return;
      case 'weapon': {
        player.miningTarget = null;
        const sigKind = getSignatureWeaponKind(selected?.itemId);
        if (sigKind === 'yoyo') {
          // Hold to steer the yo-yo; release lets the per-frame updater reel
          // it home automatically. Plain sword swings are fully bypassed.
          if (leftHeld) {
            const deployed = deployOrHoldYoyo(
              state,
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            if (deployed) {
              this.sound.playYoyoThrow();
            }
          }
          return;
        }
        if (sigKind === 'boomerang') {
          if (leftJust || (leftHeld && player.useCooldown <= 0)) {
            const thrown = throwBoomerang(
              state,
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            if (thrown) {
              this.sound.playBoomerangWhoosh();
              player.swingDuration = 0.18;
              player.swingTimer = 0.18;
              player.swingAngle = Math.atan2(
                this.mouseWorldY - (player.y + 11),
                this.mouseWorldX - (player.x + player.width / 2),
              );
              player.useCooldown = 0.22;
            }
          }
          return;
        }
        if (sigKind === 'flail') {
          // Hold to whirl the chain; releasing launches the heavy head on its
          // own inside `updateSignatureWeapons`.
          if (leftHeld) {
            const started = startOrSpinFlail(
              state,
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            if (started) {
              this.sound.playFlailSpin();
            }
          }
          return;
        }
        performMeleeAttack(state, this.mouseWorldX, this.mouseWorldY, this.combatCallbacks);
        return;
      }
      case 'bow':
        player.miningTarget = null;
        if (player.useCooldown <= 0) {
          const fired = fireBow(
            state,
            this.mouseWorldX,
            this.mouseWorldY,
            this.combatCallbacks,
          );
          if (fired) {
            if (selected && isAimedWeaponItem(selected.itemId)) {
              this.kickWeaponRecoil();
            }
          } else {
            player.useCooldown = 0.35;
          }
        }
        return;
      case 'magic':
        player.miningTarget = null;
        if (leftHeld) {
          if (
            castMagicWeapon(
              this.state,
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            ) &&
            selected &&
            (isAimedWeaponItem(selected.itemId) ||
              selected.itemId === 'blizzard_staff' ||
              selected.itemId === 'blade_staff' ||
              selected.itemId === 'razorblade_typhoon' ||
              selected.itemId === 'nightglow')
          ) {
            this.kickWeaponRecoil();
          }
        }
        return;
      case 'consumable':
        player.miningTarget = null;
        if (leftJust && selected?.itemId === 'herb_seeds') {
          const plot = plantHerbOnPlanter(state, targetTx, targetTy);
          if (plot) {
            this.renderer.markTileDirty(targetTx, targetTy);
            this.lightDirty = true;
            player.useCooldown = 0.15;
            this.sound.playPlace();
            this.spawnParticles(
              targetTx * TILE_SIZE + TILE_SIZE / 2,
              targetTy * TILE_SIZE + TILE_SIZE / 2,
              '#bef264',
              5,
              0.6,
            );
          } else {
            this.setStatus('草药种子只能种在种植盆正上方', 1.6);
          }
          return;
        }
        if (leftJust) {
          if (selected?.itemId === 'treasure_bag') {
            if (openTreasureBag(state, player.selectedSlot, this.combatCallbacks)) {
              this.sound.playVictory();
            }
          } else if (selected && isBuffPotion(selected.itemId)) {
            if (consumeBuffPotion(player, player.selectedSlot, this.combatCallbacks)) {
              this.sound.playPickup();
            }
          } else if (this.tryConsumeShimmerCrystal(player.selectedSlot)) {
            // Permanent Aether crystal consumption is handled by the helper.
          } else if (selected?.itemId === 'life_crystal') {
            this.useLifeCrystal(player.selectedSlot);
          } else if (
            selected?.itemId === 'wooden_crate' ||
            selected?.itemId === 'iron_crate' ||
            selected?.itemId === 'golden_crate' ||
            selected?.itemId === 'ocean_crate'
          ) {
            openFishingCrate(state, player.selectedSlot, this.combatCallbacks);
          } else if (selected?.itemId === 'golden_carp') {
            redeemGoldenCarp(state, player.selectedSlot, this.fishingCallbacks);
          } else {
            this.useConsumable(player.selectedSlot);
          }
        }
        return;
      case 'accessory':
        player.miningTarget = null;
        if (leftJust) {
          this.equipAccessoryFromSlot(player.selectedSlot);
        }
        return;
      case 'tool': {
        player.miningTarget = null;
        if (selected && isWiringTool(selected.itemId)) {
          const wireTx = cursor.tx;
          const wireTy = cursor.ty;
          if (
            (leftHeld || leftJust) &&
            inBounds(state.world, wireTx, wireTy) &&
            this.withinReach(wireTx, wireTy)
          ) {
            if (selected.itemId === 'wrench') {
              if (hasWire(state.world, wireTx, wireTy)) {
                this.setStatus('这里已经铺好了红电线', 1.2);
              } else if (countItem(player, 'wire') <= 0) {
                this.setStatus('背包里没有电线（机械师商店 / 铜矿合成）', 1.8);
              } else if (placeWire(state.world, wireTx, wireTy)) {
                removeItem(player, 'wire', 1);
                this.renderer.markTileDirty(wireTx, wireTy);
                this.sound.playPlace();
                player.useCooldown = 0.08;
              }
            } else if (removeWire(state.world, wireTx, wireTy)) {
              addItem(player, 'wire', 1);
              this.renderer.markTileDirty(wireTx, wireTy);
              this.sound.playBreak();
              player.useCooldown = 0.08;
            }
          }
          return;
        }
        if (
          selected?.itemId === 'clentaminator' &&
          (leftJust || leftHeld) &&
          player.useCooldown <= 0
        ) {
          const spray = fireClentaminator(
            state,
            this.mouseWorldX,
            this.mouseWorldY,
            this.combatCallbacks,
          );
          if (spray.solution) {
            if (spray.converted > 0) {
              this.renderer.markRegionDirty(
                spray.minTx - 1,
                spray.minTy - 1,
                spray.maxTx + 1,
                spray.maxTy + 1,
              );
              this.lightDirty = true;
            }
            player.useCooldown = 0.32;
            this.sound.playBow();
          } else {
            this.setStatus(
              '环境改造枪需要绿/蓝/紫/红溶液（可放入弹药栏或背包）',
              2.4,
            );
            player.useCooldown = 0.5;
          }
          return;
        }
        if (
          selected &&
          isHammerItem(selected.itemId) &&
          player.useCooldown <= 0
        ) {
          const tx = cursor.tx;
          const ty = cursor.ty;
          const centerX = player.x + player.width / 2;
          const centerY = player.y + player.height / 2;
          const maxRange = (ITEMS[selected.itemId].range ?? 68) + 20;
          const reachable =
            inBounds(state.world, tx, ty) &&
            Math.hypot(
              tx * TILE_SIZE + TILE_SIZE / 2 - centerX,
              ty * TILE_SIZE + TILE_SIZE / 2 - centerY,
            ) <= maxRange;
          if (reachable) {
            if (
              getWall(state.world, tx, ty) === WallType.LihzahrdWall &&
              isLihzahrdWallProtected(state)
            ) {
              this.sound.playHit();
              this.setStatus(
                '🔒 需击败世纪之花后才能拆除神庙背景墙！',
                2.4,
              );
              player.miningTarget = null;
              return;
            }
            const swingDuration = item?.swingDuration ?? 0.24;
            player.swingDuration = swingDuration;
            player.swingTimer = swingDuration;
            player.useCooldown = swingDuration;
            player.swingAngle = Math.atan2(
              this.mouseWorldY - (player.y + 11),
              this.mouseWorldX - centerX,
            );
            const hammerResult = useHammerAt(
              state,
              tx,
              ty,
              this.buildSandboxCallbacks(),
            );
            if (
              hammerResult === 'sloped' ||
              hammerResult === 'wall_broken'
            ) {
              this.lightDirty = true;
            }
          }
          return;
        }
        if (leftJust) {
          if (
            selected?.itemId === 'rod_of_harmony' &&
            player.useCooldown <= 0
          ) {
            if (
              useRodOfHarmony(
                state,
                this.mouseWorldX,
                this.mouseWorldY,
                this.combatCallbacks,
              )
            ) {
              this.sound.playPickup();
              this.playerWasInWater = false;
              this.waterBubbleTimer = 0;
              this.playerWasOnGround = false;
              this.updateMouseWorld();
              this.recenterCamera();
              this.refreshFogReveal(true);
              this.lightDirty = true;
              player.useCooldown = 0.25;
            }
            return;
          }
          if (selected?.itemId === 'magic_conch' && player.useCooldown <= 0) {
            const destination = teleportWithMagicConch(state);
            this.recenterCamera();
            this.playerWasInWater = false;
            this.waterBubbleTimer = 0;
            this.playerWasOnGround = false;
            this.sound.playSplash();
            const centerX = player.x + player.width / 2;
            this.addFloatingText(
              centerX,
              player.y - 8,
              destination === 'east' ? '东海海滩' : '西海海滩',
              '#bae6fd',
            );
          } else if (selected?.itemId === 'magic_mirror') {
            this.useMagicMirror();
          } else if (selected?.itemId === 'grappling_hook') {
            if (state.grapple?.active && state.grapple.latched) {
              releaseGrappleHook(state, false);
            } else {
              fireGrappleHook(state, this.mouseWorldX, this.mouseWorldY, {
                onShoot: () => this.sound.playBow(),
                onLatch: () => this.sound.playHit(),
                onSpawnParticle: (px, py, color, count) =>
                  this.spawnParticles(px, py, color, count, 1),
              });
            }
          } else if (selected?.itemId === 'slime_saddle') {
            this.toggleSlimeMount();
          } else if (selected?.itemId === 'cosmic_car_key') {
            this.toggleUfoMount();
          } else if (selected?.itemId === 'fishing_rod') {
            castOrReelFishingRod(
              state,
              this.mouseWorldX,
              this.mouseWorldY,
              this.fishingCallbacks,
            );
          } else if (selected?.itemId === 'slime_staff') {
            if (summonMinion(state, 'baby_slime', this.combatCallbacks)) {
              this.sound.playPickup();
              player.swingTimer = item?.swingDuration ?? 0.38;
              player.swingDuration = item?.swingDuration ?? 0.38;
              player.useCooldown = 0.4;
            }
          } else if (selected?.itemId === 'optic_staff') {
            if (summonMinion(state, 'mini_twins', this.combatCallbacks)) {
              this.sound.playPickup();
              player.swingTimer = item?.swingDuration ?? 0.38;
              player.swingDuration = item?.swingDuration ?? 0.38;
              player.useCooldown = 0.4;
            }
          } else if (selected?.itemId === 'stardust_dragon_staff') {
            if (summonMinion(state, 'stardust_dragon', this.combatCallbacks)) {
              this.sound.playPickup();
              player.swingTimer = item?.swingDuration ?? 0.38;
              player.swingDuration = item?.swingDuration ?? 0.38;
              player.useCooldown = 0.4;
            }
          } else if (selected?.itemId === 'forest_pylon') {
            placeOrRelocatePylon(
              state,
              'forest',
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            this.sound.playPlace();
            this.lightDirty = true;
            player.useCooldown = 0.4;
          } else if (selected?.itemId === 'snow_pylon') {
            placeOrRelocatePylon(
              state,
              'snow',
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            this.sound.playPlace();
            this.lightDirty = true;
            player.useCooldown = 0.4;
          } else if (selected?.itemId === 'desert_pylon') {
            placeOrRelocatePylon(
              state,
              'desert',
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            this.sound.playPlace();
            this.lightDirty = true;
            player.useCooldown = 0.4;
          } else if (selected?.itemId === 'jungle_pylon') {
            placeOrRelocatePylon(
              state,
              'jungle',
              this.mouseWorldX,
              this.mouseWorldY,
              this.combatCallbacks,
            );
            this.sound.playPlace();
            this.lightDirty = true;
            player.useCooldown = 0.4;
          }
          if (selected && isAimedWeaponItem(selected.itemId)) {
            this.kickWeaponRecoil();
          }
        }
        return;
      }
      case 'armor':
        player.miningTarget = null;
        if (leftJust) {
          this.equipSelectedArmor();
        }
        return;
      case 'summon':
        player.miningTarget = null;
        if (leftJust) {
          if (selected?.itemId === 'suspicious_eye') {
            summonBoss(state, this.buildBossCallbacks());
          } else if (selected?.itemId === 'worm_bait') {
            summonWormBoss(state, this.buildBossCallbacks());
          } else if (selected?.itemId === 'voodoo_doll') {
            summonWallBoss(state, this.buildBossCallbacks());
          } else if (selected?.itemId === 'slime_crown') {
            summonKingSlime(state, this.buildBossCallbacks());
          } else if (selected?.itemId === 'skeletron_skull') {
            summonSkeletron(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'mechanical_eye') {
            summonTwinsBoss(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'mechanical_worm') {
            summonDestroyer(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'mechanical_skull') {
            summonSkeletronPrime(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'celestial_sigil') {
            summonMoonLord(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'abeemination') {
            summonQueenBee(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'plantera_bulb') {
            summonPlantera(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'bloody_spine') {
            if (summonBrainOfCthulhu(state, this.combatCallbacks)) {
              this.sound.playBossRoar();
            }
          } else if (selected?.itemId === 'gelatin_crystal') {
            summonExtraBoss(state, 'queen_slime', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'lihzahrd_power_cell') {
            summonExtraBoss(state, 'golem', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'truffle_worm') {
            summonExtraBoss(state, 'duke_fishron', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'prismatic_lacewing') {
            summonExtraBoss(state, 'empress_of_light', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'cultist_medallion') {
            startLunarEvent(state, this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'blood_tear') {
            startInvasion(state, 'blood_moon', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'goblin_standard') {
            startInvasion(state, 'goblin_army', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'martian_beacon') {
            startInvasion(state, 'martian_madness', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'solar_tablet') {
            startInvasion(state, 'solar_eclipse', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'pirate_map') {
            startInvasion(state, 'pirate_invasion', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'pumpkin_medallion') {
            startInvasion(state, 'pumpkin_moon', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          } else if (selected?.itemId === 'naughty_present') {
            startInvasion(state, 'frost_moon', this.buildBossCallbacks(), {
              consumeItem: true,
            });
          }
          if (selected && isAimedWeaponItem(selected.itemId)) {
            this.kickWeaponRecoil();
          }
        }
        return;
      case 'pickaxe': {
        const tx = cursor.tx;
        const ty = cursor.ty;
        const tile =
          inBounds(state.world, tx, ty) ? getTile(state.world, tx, ty) : TileType.Air;
        if (tile !== TileType.Air && this.withinReach(tx, ty)) {
          this.updateMining(dt);
          return;
        }
        player.miningTarget = null;
        // Pickaxe self-defence: clicking open air near an enemy swings the tool.
        if (tile === TileType.Air && this.hasEnemyNearby(64)) {
          performMeleeAttack(state, this.mouseWorldX, this.mouseWorldY, this.combatCallbacks);
        }
        return;
      }
      default:
        this.updateMining(dt);
        return;
    }
  }

  private kickWeaponRecoil(): void {
    const player = this.state.player;
    player.recoilTimer = 0.12;
    player.recoilDuration = 0.12;
  }

  private hasEnemyNearby(radius: number): boolean {
    const player = this.state.player;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    for (const enemy of this.state.enemies) {
      const enemyX = enemy.x + enemy.width / 2;
      const enemyY = enemy.y + enemy.height / 2;
      if (Math.hypot(enemyX - centerX, enemyY - centerY) <= radius) {
        return true;
      }
    }
    return false;
  }

  /** v2.34.0 nearest living mob / boss for the touch "攻/挖" button. */
  private findTouchCombatTarget(
    maxDistance: number,
  ): { x: number; y: number } | null {
    const player = this.state.player;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    let bestX = 0;
    let bestY = 0;
    let bestDistance = maxDistance;
    for (const enemy of this.state.enemies) {
      if (enemy.hp <= 0) {
        continue;
      }
      const enemyX = enemy.x + enemy.width / 2;
      const enemyY = enemy.y + enemy.height / 2;
      const distance = Math.hypot(enemyX - centerX, enemyY - centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestX = enemyX;
        bestY = enemyY;
      }
    }
    const boss = this.state.boss;
    if (boss.active && !boss.defeated && boss.hp > 0) {
      const distance = Math.hypot(boss.x - centerX, boss.y - centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestX = boss.x;
        bestY = boss.y;
      }
    }
    return bestDistance < maxDistance ? { x: bestX, y: bestY } : null;
  }

  /**
   * Touch "攻/挖" hold behaviour: auto-aim the main-hand weapon at a nearby
   * enemy/boss, otherwise mine or use the held item 1.5 tiles ahead.
   */
  private handleTouchPrimaryAction(dt: number): void {
    const state = this.state;
    const player = state.player;
    if (player.dead || state.inventoryOpen) {
      return;
    }
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    const target = this.findTouchCombatTarget(220);
    if (target) {
      player.facing = target.x >= centerX ? 1 : -1;
      this.mouseWorldX = target.x;
      this.mouseWorldY = target.y;
      const selected = player.inventory[player.selectedSlot];
      const item = selected && selected.count > 0 ? ITEMS[selected.itemId] : null;
      if (item?.category === 'bow') {
        if (player.useCooldown <= 0) {
          fireBow(state, target.x, target.y, this.combatCallbacks);
        }
      } else if (item?.category === 'magic') {
        if (player.useCooldown <= 0) {
          castMagicWeapon(state, target.x, target.y, this.combatCallbacks);
        }
      } else {
        performMeleeAttack(state, target.x, target.y, this.combatCallbacks);
      }
      return;
    }

    const aheadX = centerX + player.facing * TILE_SIZE * 1.5;
    const aheadY = centerY;
    this.mouseWorldX = aheadX;
    this.mouseWorldY = aheadY;
    const tx = Math.floor(aheadX / TILE_SIZE);
    const ty = Math.floor(aheadY / TILE_SIZE);
    if (inBounds(state.world, tx, ty) && getTile(state.world, tx, ty) !== TileType.Air) {
      this.updateMining(dt);
      return;
    }

    const selected = player.inventory[player.selectedSlot];
    const item = selected && selected.count > 0 ? ITEMS[selected.itemId] : null;
    if (player.useCooldown > 0) {
      return;
    }
    if (item?.category === 'block') {
      this.tryPlaceBlock();
    } else if (item?.category === 'wall') {
      this.tryPlaceWall();
    } else if (item?.category === 'bow') {
      fireBow(state, aheadX, aheadY, this.combatCallbacks);
    } else if (item?.category === 'magic') {
      castMagicWeapon(state, aheadX, aheadY, this.combatCallbacks);
    } else {
      performMeleeAttack(state, aheadX, aheadY, this.combatCallbacks);
    }
  }

  private useConsumable(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (slot?.itemId === 'spelunker_potion') {
      if (removeItem(player, 'spelunker_potion', 1)) {
        consumeSpelunkerPotion(this.state, this.combatCallbacks);
        this.sound.playPickup();
        this.setStatus('洞穴探险药水生效 45 秒', 2);
      }
      return;
    }
    const healed = consumeHealingItem(player, slotIndex);
    if (healed > 0) {
      this.sound.playPickup();
      this.addFloatingText(
        player.x + player.width / 2,
        player.y - 4,
        `+${healed}`,
        '#4ade80',
      );
      this.setStatus(`恢复了 ${healed} 点生命`, 1.4);
    } else if (player.hp >= player.maxHp) {
      this.setStatus('生命值已满，无需使用回复品', 1.4);
    }
  }

  private equipSelectedArmor(): void {
    const player = this.state.player;
    if (!equipArmor(player, player.selectedSlot)) {
      return;
    }
    const armorName = player.equippedArmor ? ITEMS[player.equippedArmor].name : '护甲';
    this.sound.playPickup();
    this.setStatus(`已穿戴 ${armorName}`, 1.8);
  }

  private equipAccessoryFromSlot(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot || ITEMS[slot.itemId].category !== 'accessory') {
      return;
    }
    const itemId = slot.itemId;
    const equipped = equipAccessory(player, slotIndex);
    if (!equipped) {
      this.setStatus('无法装备该饰品（栏位已满或已装备）', 1.6);
      return;
    }
    this.sound.playPickup();
    this.setStatus(`已装备饰品 ${ITEMS[itemId].name}`, 1.8);
  }

  /** Equips a cosmetic look without changing the real armor's defense. */
  private handleEquipVanity(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot) {
      return;
    }
    const itemId = slot.itemId;
    const equipped = equipVanityArmor(player, slotIndex);
    if (!equipped) {
      this.setStatus('无法穿戴该时装（背包空间不足）', 1.8);
      return;
    }
    this.sound.playPickup();
    this.setStatus(`✨ 已幻化外观：${ITEMS[itemId].name}（防御不变）`, 2.2);
  }

  private handleUnequipVanity(): void {
    const player = this.state.player;
    const vanity = player.equippedVanityArmor ?? null;
    if (vanity === null) {
      this.setStatus('当前没有穿戴时装', 1.6);
      return;
    }
    if (!unequipVanityArmor(player)) {
      this.setStatus('背包已满，无法卸下时装', 1.8);
      return;
    }
    this.sound.playPickup();
    this.setStatus(`已卸下时装 ${ITEMS[vanity].name}`, 1.8);
  }

  private handleUnequipAccessory(accIndex: number): void {
    const player = this.state.player;
    const before = player.accessories?.[accIndex] ?? null;
    if (!before) {
      return;
    }
    const unequipped = unequipAccessory(player, accIndex);
    if (unequipped) {
      this.sound.playPickup();
      this.setStatus(`已卸下 ${ITEMS[before].name}`, 1.8);
    } else {
      this.setStatus('背包已满，无法卸下饰品', 1.8);
    }
  }

  private handleEquipAmmoSlot(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot || ITEMS[slot.itemId].category !== 'ammo') {
      this.setStatus('请选择一种弹药再装入弹药栏', 1.6);
      return;
    }
    const itemId = slot.itemId;
    if (!equipAmmoSlot(player, slotIndex)) {
      this.setStatus('弹药栏已满（4 格）', 1.6);
      return;
    }
    this.sound.playPickup();
    this.setStatus(`已装入弹药栏：${ITEMS[itemId].name}`, 1.8);
  }

  private handleUnequipAmmoSlot(ammoIndex: number): void {
    const player = this.state.player;
    const before = player.ammoSlots?.[ammoIndex] ?? null;
    if (!before) {
      return;
    }
    if (!unequipAmmoSlot(player, ammoIndex)) {
      this.setStatus('背包已满，无法卸下弹药', 1.8);
      return;
    }
    this.sound.playPickup();
    this.setStatus(`已卸下弹药 ${ITEMS[before.itemId].name}`, 1.8);
  }

  /**
   * Routes the three permanent Aether crystals through the shared consumption
   * path. Returns true for any crystal (even a refused duplicate) so callers
   * never fall through to generic healing-potion logic.
   */
  private tryConsumeShimmerCrystal(slotIndex: number): boolean {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot) {
      return false;
    }
    const itemId = slot.itemId;
    if (
      itemId !== 'vital_crystal' &&
      itemId !== 'arcane_crystal' &&
      itemId !== 'ambrosia'
    ) {
      return false;
    }
    if (consumeShimmerCrystal(player, slotIndex, this.combatCallbacks)) {
      this.syncPlayerMaxMana();
      this.sound.playVictory();
      this.lightDirty = true;
    }
    return true;
  }

  private useLifeCrystal(slotIndex: number): void {
    const player = this.state.player;
    const slot = player.inventory[slotIndex];
    if (!slot || slot.itemId !== 'life_crystal') {
      return;
    }
    if (player.maxHp >= PLAYER_MAX_HP_CAP) {
      this.setStatus(`生命上限已达上限（${PLAYER_MAX_HP_CAP}）`, 2);
      return;
    }
    const beforeMax = player.maxHp;
    const consumed = consumeLifeCrystal(player, slotIndex);
    if (!consumed || player.maxHp <= beforeMax) {
      return;
    }
    this.sound.playPickup();
    const centerX = player.x + player.width / 2;
    this.spawnParticles(centerX, player.y + player.height / 2, '#f472b6', 16, 1.1);
    this.spawnParticles(centerX, player.y + player.height / 2, '#fbcfe8', 8, 0.7);
    this.addFloatingText(centerX, player.y - 8, `生命上限 +20`, '#f9a8d4');
    this.setStatus(`生命上限提升至 ${player.maxHp}！`, 2.6);
  }

  private useMagicMirror(): void {
    const player = this.state.player;
    player.x = player.spawnX;
    player.y = player.spawnY;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    player.dropThroughTimer = 0;
    player.miningTarget = null;
    player.swingTimer = 0;
    this.recenterCamera();
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    this.spawnParticles(centerX, centerY, '#60a5fa', 9, 1.2);
    this.spawnParticles(centerX, centerY, '#e0f2fe', 9, 0.9);
    this.sound.playPickup();
    this.setStatus('魔镜带你回到了出生点', 2.6);
    this.addFloatingText(centerX, player.y - 8, '传送', '#bfdbfe');
  }

  private toggleSlimeMount(): void {
    const player = this.state.player;
    if (player.dead) {
      return;
    }
    if (!player.mountedSlime && countItem(player, 'slime_saddle') <= 0) {
      this.setStatus('需要史莱姆鞍才能骑乘史莱姆坐骑', 1.8);
      return;
    }

    player.mountedSlime = !player.mountedSlime;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    if (player.mountedSlime) {
      player.mountedUfo = false;
      this.spawnParticles(centerX, centerY, '#7dd3fc', 12, 0.9);
      this.spawnParticles(centerX, centerY, '#e0f2fe', 8, 0.6);
      this.addFloatingText(centerX, player.y - 6, '史莱姆坐骑', '#bae6fd');
      this.sound.playJump();
      this.setStatus(
        '已骑上史莱姆坐骑 — 空格高跳，空中按 S 快速下坠，从上方踩踏敌人！',
        3,
      );
    } else {
      this.spawnParticles(centerX, centerY, '#93c5fd', 8, 0.6);
      this.setStatus('已收起史莱姆坐骑', 1.8);
    }
  }

  private toggleUfoMount(): void {
    const player = this.state.player;
    if (player.dead) {
      return;
    }
    if (!player.mountedUfo && countItem(player, 'cosmic_car_key') <= 0) {
      this.setStatus('需要宇宙车钥匙才能召唤 UFO 宇宙飞碟', 1.8);
      return;
    }

    player.mountedUfo = !player.mountedUfo;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    if (player.mountedUfo) {
      player.mountedSlime = false;
      player.onGround = false;
      this.spawnParticles(centerX, centerY, '#38bdf8', 14, 0.9);
      this.sound.playJump();
      this.sound.playPickup();
      this.addFloatingText(centerX, player.y - 8, 'UFO 启动！', '#a5f3fc');
      this.setStatus(
        '已启动 UFO 宇宙飞碟：WASD/空格全向无限悬浮飞行，按 U 降落！',
        3.5,
      );
    } else {
      this.spawnParticles(centerX, centerY, '#94a3b8', 8, 0.6);
      this.addFloatingText(centerX, player.y - 8, 'UFO 降落', '#cbd5e1');
      this.setStatus('已收起 UFO 宇宙飞碟', 1.8);
    }
  }

  /**
   * Mounted slime stomp: while falling onto an enemy's upper half, deal 26
   * damage, bounce the player and grant brief invulnerability.
   */
  private updateSlimeMountStomp(): void {
    const state = this.state;
    const player = state.player;
    if (!player.mountedSlime || player.dead || player.vy <= 40) {
      return;
    }

    const footY = player.y + player.height;
    const footLeft = player.x - 2;
    const footWidth = player.width + 4;
    const footTop = player.y + player.height - 10;
    const footHeight = 12;
    const stompResult = performMountedStomp(state, 26, this.combatCallbacks);
    let stomped = stompResult.stomped;
    let stompTextX = stompResult.x;
    let stompTextY = stompResult.y;

    const king = state.kingSlime;
    if (
      king?.active &&
      player.vy > 40 &&
      circleIntersectsRect(
        king.x,
        king.y,
        king.radius + 10,
        footLeft,
        footTop,
        footWidth,
        footHeight,
      ) &&
      footY <= king.y + king.radius * 0.4
    ) {
      if (damageKingSlime(state, 26, this.combatCallbacks)) {
        stompTextX = king.x;
        stompTextY = king.y - king.radius - 8;
        stomped = true;
      }
    }

    if (
      state.boss.active &&
      circleIntersectsRect(
        state.boss.x,
        state.boss.y,
        state.boss.radius + 10,
        footLeft,
        footTop,
        footWidth,
        footHeight,
      ) &&
      footY <= state.boss.y + state.boss.radius * 0.4
    ) {
      if (damageBoss(state, 26, this.buildBossCallbacks())) {
        stompTextX = state.boss.x;
        stompTextY = state.boss.y - state.boss.radius - 8;
        stomped = true;
      }
    }

    const skeletron = state.skeletron;
    if (
      skeletron?.active &&
      circleIntersectsRect(
        skeletron.x,
        skeletron.y,
        skeletron.radius + 10,
        footLeft,
        footTop,
        footWidth,
        footHeight,
      ) &&
      footY <= skeletron.y + skeletron.radius * 0.4
    ) {
      if (damageSkeletronPart(state, 'head', 26, this.buildBossCallbacks())) {
        stompTextX = skeletron.x;
        stompTextY = skeletron.y - skeletron.radius - 8;
        stomped = true;
      }
    }

    const worm = state.wormBoss;
    if (worm?.active) {
      for (let index = 0; index < worm.segments.length; index += 1) {
        const segment = worm.segments[index];
        if (
          !circleIntersectsRect(
            segment.x,
            segment.y,
            segment.radius + 10,
            footLeft,
            footTop,
            footWidth,
            footHeight,
          ) ||
          footY > segment.y + segment.radius * 0.4
        ) {
          continue;
        }
        if (damageWormSegment(state, index, 26, this.buildBossCallbacks())) {
          stompTextX = segment.x;
          stompTextY = segment.y - segment.radius - 8;
          stomped = true;
        }
        break;
      }
    }

    if (!stomped) {
      return;
    }

    player.vy = -420;
    player.onGround = false;
    player.invulnTimer = Math.max(player.invulnTimer, 0.25);
    this.spawnParticles(stompTextX, stompTextY, '#bae6fd', 16, 1.1);
    this.spawnParticles(stompTextX, stompTextY, '#f8fafc', 10, 0.8);
    this.addFloatingText(stompTextX, stompTextY, '踩踏 -26', '#bae6fd');
  }

  private tryOpenChest(tx: number, ty: number): boolean {
    const state = this.state;
    const player = state.player;
    // v2.21.0 landmark loot lives in world.ecologyChests while legacy chests
    // stay in world.chests; both must remain openable.
    const registered =
      state.world.chests?.some(
        (chest) => chest.tx === tx && chest.ty === ty && !chest.opened,
      ) === true ||
      state.world.ecologyChests?.some(
        (chest) => chest.tx === tx && chest.ty === ty && !chest.opened,
      ) === true;
    if (!registered) {
      return false;
    }
    const loot = openChestAt(state.world, player, tx, ty);
    if (!loot) {
      return false;
    }
    this.renderer.markTileDirty(tx, ty);
    const centerX = tx * TILE_SIZE + TILE_SIZE / 2;
    const centerY = ty * TILE_SIZE + TILE_SIZE / 2;
    this.lightDirty = true;
    this.sound.playPickup();
    this.spawnParticles(centerX, centerY, '#fbbf24', 14, 1.2);
    this.spawnParticles(centerX, centerY, '#fde68a', 6, 0.7);
    const lootText = loot
      .map((entry) => `${ITEMS[entry.itemId].name}×${entry.count}`)
      .join('、');
    this.addFloatingText(centerX, centerY - 10, '宝箱开启', '#fde68a');
    this.setStatus(
      lootText.length > 0 ? `宝箱开启：${lootText}` : '宝箱已开启！',
      3.4,
    );
    return true;
  }

  private updateMining(dt: number): void {
    const state = this.state;
    const player = state.player;
    const cursor = getEffectiveTileCursor(
      state,
      this.mouseWorldX,
      this.mouseWorldY,
    );
    const tx = cursor.tx;
    const ty = cursor.ty;
    if (!inBounds(state.world, tx, ty) || !this.withinReach(tx, ty)) {
      player.miningTarget = null;
      return;
    }
    const tile = getTile(state.world, tx, ty);
    if (tile === TileType.Air) {
      player.miningTarget = null;
      return;
    }
    const def = TILE_DEFS[tile];
    const activeSlotIndex =
      player.shiftAutoToolSlot ?? player.selectedSlot;
    const selected = player.inventory[activeSlotIndex];
    const item = selected ? ITEMS[selected.itemId] : null;
    const miningPower = item?.miningPower ?? 1;
    if (miningPower + 1e-6 < def.minPickaxePower) {
      player.miningTarget = null;
      return;
    }

    let target = player.miningTarget;
    if (!target || target.tx !== tx || target.ty !== ty) {
      target = { tx, ty, progress: 0 };
      player.miningTarget = target;
      player.swingDuration = Math.max(0.14, item?.swingDuration ?? 0.3);
      player.swingTimer = player.swingDuration;
      this.sound.playSwing();
    }
    if (player.swingTimer <= 0) {
      player.swingTimer = player.swingDuration;
    }

    const requiredSeconds = Math.max(0.05, def.hardness / Math.max(0.1, miningPower));
    target.progress = Math.min(
      1,
      target.progress +
        (dt * getShimmerMiningSpeedMultiplier(player)) / requiredSeconds,
    );

    this.digSoundTimer -= dt;
    if (this.digSoundTimer <= 0) {
      this.digSoundTimer = 0.16;
      this.sound.playDig();
      this.spawnParticles(
        tx * TILE_SIZE + TILE_SIZE / 2,
        ty * TILE_SIZE + TILE_SIZE / 2,
        this.tileColor(tile),
        3,
        0.8,
      );
      this.spawnMiningDebris(
        tile,
        tx * TILE_SIZE + TILE_SIZE / 2,
        ty * TILE_SIZE + TILE_SIZE / 2,
        player.x + player.width / 2,
        player.y + player.height / 2,
        3 + Math.floor(Math.random() * 3),
      );
    }

    if (target.progress >= 1) {
      this.breakTile(tx, ty);
      player.miningTarget = null;
      player.swingTimer = 0;
      this.sound.playBreak();
    }
  }

  private tryPlaceBlock(): void {
    const state = this.state;
    const player = state.player;
    const activeSlotIndex =
      player.shiftAutoToolSlot ?? player.selectedSlot;
    const selected = player.inventory[activeSlotIndex];
    if (!selected || selected.count <= 0) {
      return;
    }
    const cursor = getEffectiveTileCursor(
      state,
      this.mouseWorldX,
      this.mouseWorldY,
    );
    const tx = cursor.tx;
    const ty = cursor.ty;
    if (!inBounds(state.world, tx, ty) || !this.withinReach(tx, ty)) {
      return;
    }

    // v2.23.0 herb seeds are planted directly above a planter box. Seeds have
    // no tileType, so this branch must run before the generic placement guard.
    if (selected.itemId === 'herb_seeds') {
      const plot = plantHerbOnPlanter(state, tx, ty);
      if (!plot) {
        this.setStatus('草药种子只能种在种植盆正上方，且需要 1 颗种子', 1.8);
        return;
      }
      this.renderer.markTileDirty(tx, ty);
      this.lightDirty = true;
      player.useCooldown = 0.15;
      player.swingDuration = 0.18;
      player.swingTimer = 0.18;
      this.sound.playPlace();
      this.spawnParticles(
        tx * TILE_SIZE + TILE_SIZE / 2,
        ty * TILE_SIZE + TILE_SIZE / 2,
        '#bef264',
        5,
        0.6,
      );
      return;
    }

    const item = ITEMS[selected.itemId];
    const tile = item.tileType;
    if (tile === undefined) {
      return;
    }

    // v2.19.0 rope: clicking an existing rope extends it downward; clicking
    // empty space places the first segment when it has any support.
    if (tile === TileType.Rope) {
      const existing = getTile(state.world, tx, ty);
      if (existing === TileType.Rope || existing === TileType.Air) {
        const placed = tryPlaceRopeExtendDown(state.world, tx, ty);
        if (!placed) {
          return;
        }
        this.renderer.markTileDirty(placed.tx, placed.ty);
        // Extending a rope can span many tiles; invalidate the column cache.
        this.renderer.markRegionDirty(
          placed.tx - 1,
          Math.min(ty, placed.ty) - 1,
          placed.tx + 1,
          Math.max(ty, placed.ty) + 1,
        );
        selected.count -= 1;
        if (selected.count <= 0) {
          player.inventory[activeSlotIndex] = null;
        }
        player.useCooldown = 0.11;
        player.swingDuration = 0.18;
        player.swingTimer = 0.18;
        this.lightDirty = true;
        this.sound.playPlace();
        this.spawnParticles(
          placed.tx * TILE_SIZE + TILE_SIZE / 2,
          placed.ty * TILE_SIZE + TILE_SIZE / 2,
          item.color,
          5,
          0.6,
        );
        return;
      }
    }

    if (getTile(state.world, tx, ty) !== TileType.Air) {
      return;
    }
    const def = TILE_DEFS[tile];
    if (
      def.solid &&
      tileIntersectsRect(tx, ty, player.x, player.y, player.width, player.height)
    ) {
      this.setStatus('这里放不下，会卡住自己！', 1.2);
      player.useCooldown = 0.3;
      return;
    }

    const underground = ty > (state.world.surfaceHeights[tx] ?? state.world.height);
    let adjacent = false;
    const neighbours: Array<[number, number]> = [
      [tx - 1, ty],
      [tx + 1, ty],
      [tx, ty - 1],
      [tx, ty + 1],
    ];
    for (const [nx, ny] of neighbours) {
      if (inBounds(state.world, nx, ny) && getTile(state.world, nx, ny) !== TileType.Air) {
        adjacent = true;
        break;
      }
    }
    // Platforms and rails snap to same-kind neighbours on all four diagonals,
    // enabling fast stair/diagonal rail runs without needing solid support.
    if (
      !adjacent &&
      (tile === TileType.Platform || tile === TileType.MinecartTrack)
    ) {
      const diagonals: Array<[number, number]> = [
        [tx - 1, ty - 1],
        [tx + 1, ty - 1],
        [tx - 1, ty + 1],
        [tx + 1, ty + 1],
      ];
      for (const [nx, ny] of diagonals) {
        if (
          inBounds(state.world, nx, ny) &&
          getTile(state.world, nx, ny) === tile
        ) {
          adjacent = true;
          break;
        }
      }
    }
    if (!underground && !adjacent) {
      return;
    }

    setTile(state.world, tx, ty, tile);
    setTileSlope(state.world, tx, ty, TileSlope.Full);
    enqueueLiquidRegion(state.world, tx, ty, 2);
    this.renderer.markTileDirty(tx, ty);
    if (tile === TileType.StorageChest) {
      getOrCreateStorageChest(state.world, tx, ty);
    }
    selected.count -= 1;
    if (selected.count <= 0) {
      player.inventory[activeSlotIndex] = null;
    }
    player.useCooldown = 0.11;
    player.swingDuration = 0.18;
    player.swingTimer = 0.18;
    this.lightDirty = true;
    this.sound.playPlace();
    this.spawnParticles(
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      item.color,
      5,
      0.6,
    );
  }

  private tryPlaceWall(): void {
    const state = this.state;
    const player = state.player;
    const activeSlotIndex =
      player.shiftAutoToolSlot ?? player.selectedSlot;
    const selected = player.inventory[activeSlotIndex];
    if (!selected || selected.count <= 0) {
      return;
    }
    const item = ITEMS[selected.itemId];
    const wall = item.wallType;
    if (wall === undefined) {
      return;
    }
    const cursor = getEffectiveTileCursor(
      state,
      this.mouseWorldX,
      this.mouseWorldY,
    );
    const tx = cursor.tx;
    const ty = cursor.ty;
    if (!inBounds(state.world, tx, ty) || !this.withinReach(tx, ty)) {
      return;
    }
    if (getWall(state.world, tx, ty) === wall) {
      return;
    }

    setWall(state.world, tx, ty, wall);
    this.renderer.markTileDirty(tx, ty);
    selected.count -= 1;
    if (selected.count <= 0) {
      player.inventory[activeSlotIndex] = null;
    }
    player.useCooldown = 0.09;
    player.swingDuration = 0.16;
    player.swingTimer = 0.16;
    this.sound.playPlace();
    this.spawnParticles(
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      item.color,
      4,
      0.5,
    );
  }

  /**
   * Directional pixel debris: chunks spray out of the block back toward the
   * miner with a lively upward fan, then tumble under heavy gravity.
   */
  private spawnMiningDebris(
    tile: TileType,
    tileCenterX: number,
    tileCenterY: number,
    fromX: number,
    fromY: number,
    count: number,
  ): void {
    const particles = this.state.particles;
    const color = getTileDebrisColor(tile);
    const baseAngle = Math.atan2(fromY - tileCenterY, fromX - tileCenterX);
    for (let index = 0; index < count; index += 1) {
      const angle = baseAngle + (Math.random() - 0.5) * 1.15;
      const speed = 80 + Math.random() * 150;
      const life = 0.34 + Math.random() * 0.42;
      particles.push({
        x: tileCenterX + (Math.random() * 2 - 1) * 4,
        y: tileCenterY + (Math.random() * 2 - 1) * 4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70 - Math.random() * 110,
        color,
        size: Math.random() > 0.5 ? 4 : 2,
        life,
        maxLife: life,
        gravity: 340,
        drag: 0.91 + Math.random() * 0.04,
      });
    }
    if (particles.length > 520) {
      particles.splice(0, particles.length - 520);
    }
  }

  private breakTile(tx: number, ty: number): void {
    const state = this.state;
    const world = state.world;
    const tile = getTile(world, tx, ty);
    if (tile === TileType.Air) {
      return;
    }
    if (tile === TileType.StorageChest) {
      const chest = findStorageChest(world, tx, ty);
      if (chest && !isStorageChestEmpty(chest)) {
        state.player.miningTarget = null;
        this.setStatus('木箱内还有物品，请先取出再拆走！', 2.4);
        return;
      }
    }
    if (tile === TileType.HerbCrop) {
      // v2.23.0 harvested herbs own their drops and clear the plot entry.
      const harvested = harvestHerbCrop(
        state,
        tx,
        ty,
        this.combatCallbacks,
      );
      if (harvested) {
        setTileSlope(world, tx, ty, TileSlope.Full);
        enqueueLiquidRegion(world, tx, ty, 2);
        this.renderer.markTileDirty(tx, ty);
        this.spawnParticles(
          tx * TILE_SIZE + TILE_SIZE / 2,
          ty * TILE_SIZE + TILE_SIZE / 2,
          ITEMS[harvested.herbId].color,
          9,
          0.9,
        );
        this.lightDirty = true;
        this.sound.playBreak();
      }
      return;
    }
    if (tile === TileType.CavePot) {
      // Cave pots own their smashing loot table and set the tile to air.
      breakCavePot(state, tx, ty, this.combatCallbacks);
      setTileSlope(world, tx, ty, TileSlope.Full);
      enqueueLiquidRegion(world, tx, ty, 3);
      this.renderer.markTileDirty(tx, ty);
      this.lightDirty = true;
      triggerSandCollapse(state, tx, ty, this.buildSandboxCallbacks());
      return;
    }
    if (tile === TileType.BoulderBlock) {
      // Knocking out the boulder itself (or the block under it) releases it as
      // a rolling hazard and consumes the tile, just like Terraria.
      spawnRollingBoulder(
        state,
        tx,
        ty,
        state.player.facing,
        this.buildTrapCallbacks(),
      );
      this.renderer.markTileDirty(tx, ty);
      this.lightDirty = true;
      return;
    }
    setTile(world, tx, ty, TileType.Air);
    setTileSlope(world, tx, ty, TileSlope.Full);
    enqueueLiquidRegion(world, tx, ty, 3);
    this.renderer.markTileDirty(tx, ty);
    triggerSandCollapse(state, tx, ty, this.buildSandboxCallbacks());
    // Removing the support under a suspended boulder must also drop it.
    if (ty > 0 && getTile(world, tx, ty - 1) === TileType.BoulderBlock) {
      spawnRollingBoulder(
        state,
        tx,
        ty - 1,
        state.player.facing,
        this.buildTrapCallbacks(),
      );
    }
    if (tile === TileType.StorageChest) {
      removeStorageChest(world, tx, ty);
    }
    this.lightDirty = true;
    const def = TILE_DEFS[tile];
    this.spawnParticles(
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      this.tileColor(tile),
      9,
      1,
    );
    this.spawnMiningDebris(
      tile,
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      state.player.x + state.player.width / 2,
      state.player.y + state.player.height / 2,
      3 + Math.floor(Math.random() * 3),
    );

    if (tile === TileType.TreeTrunk) {
      this.spawnDrop(tx, ty, 'wood', 1);
      const felled = this.fellTree(tx, ty);
      if (felled > 0) {
        this.setStatus(`砍倒了一棵树，获得 ${felled + 1} 个木材`, 2);
      }
      return;
    }

    if (def.dropItem) {
      const min = def.minDrop ?? 1;
      const max = def.maxDrop ?? 1;
      const count = min + Math.floor(Math.random() * (max - min + 1));
      this.spawnDrop(tx, ty, def.dropItem, count);
    }
  }

  private fellTree(tx: number, ty: number): number {
    const world = this.state.world;
    let topY = ty;
    let felled = 0;
    for (let y = ty - 1; y >= 0; y -= 1) {
      const above = getTile(world, tx, y);
      if (above !== TileType.TreeTrunk) {
        break;
      }
      setTile(world, tx, y, TileType.Air);
      this.spawnDrop(tx, y, 'wood', 1);
      this.spawnParticles(
        tx * TILE_SIZE + TILE_SIZE / 2,
        y * TILE_SIZE + TILE_SIZE / 2,
        this.tileColor(TileType.TreeTrunk),
        4,
        0.8,
      );
      topY = y;
      felled += 1;
    }

    // Flood-fill every leaf cluster attached to this trunk. Seeding a 5-wide
    // corridor around the trunk (plus the canopy top) catches both connected
    // leaves and the "hanging" leaves within two tiles that used to float.
    const visited = new Set<number>();
    const queue: Array<[number, number]> = [];
    const pushLeaf = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) {
        return;
      }
      const index = y * world.width + x;
      if (visited.has(index) || visited.size >= 2000) {
        return;
      }
      if (getTile(world, x, y) !== TileType.TreeLeaves) {
        return;
      }
      visited.add(index);
      queue.push([x, y]);
    };

    for (let y = topY - 3; y <= topY + 3; y += 1) {
      for (let x = tx - 2; x <= tx + 2; x += 1) {
        pushLeaf(x, y);
      }
    }
    for (let y = topY; y <= ty; y += 1) {
      for (let x = tx - 2; x <= tx + 2; x += 1) {
        pushLeaf(x, y);
      }
    }

    while (queue.length > 0) {
      const current = queue.pop();
      if (!current) {
        break;
      }
      const [x, y] = current;
      if (getTile(world, x, y) !== TileType.TreeLeaves) {
        continue;
      }
      setTile(world, x, y, TileType.Air);
      this.spawnParticles(
        x * TILE_SIZE + TILE_SIZE / 2,
        y * TILE_SIZE + TILE_SIZE / 2,
        this.tileColor(TileType.TreeLeaves),
        3,
        1,
      );
      for (let ny = y - 1; ny <= y + 1; ny += 1) {
        for (let nx = x - 1; nx <= x + 1; nx += 1) {
          if (nx !== x || ny !== y) {
            pushLeaf(nx, ny);
          }
        }
      }
    }

    this.renderer.markRegionDirty(tx - 6, topY - 10, tx + 6, ty + 2);
    this.lightDirty = true;
    return felled;
  }

  private withinReach(tx: number, ty: number): boolean {
    const player = this.state.player;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    const distance = Math.hypot(
      tx * TILE_SIZE + TILE_SIZE / 2 - centerX,
      ty * TILE_SIZE + TILE_SIZE / 2 - centerY,
    );
    return distance <= PLAYER_REACH_TILES * TILE_SIZE;
  }

  private spawnDrop(tx: number, ty: number, itemId: ItemId, count: number): void {
    this.spawnDropAt(
      tx * TILE_SIZE + TILE_SIZE / 2,
      ty * TILE_SIZE + TILE_SIZE / 2,
      itemId,
      count,
    );
  }

  private spawnDropAt(x: number, y: number, itemId: ItemId, count: number): void {
    const state = this.state;
    const drop = {
      id: state.nextEntityId,
      x,
      y,
      vx: (Math.random() * 2 - 1) * 48,
      vy: -70 - Math.random() * 45,
      itemId,
      count,
      pickupDelay: 0.38,
      life: DROP_LIFETIME,
    };
    state.nextEntityId += 1;
    state.drops.push(drop);
    if (state.drops.length > 220) {
      state.drops.splice(0, state.drops.length - 220);
    }
  }

  private updateDrops(dt: number): void {
    const state = this.state;
    const world = state.world;
    const player = state.player;
    const playerCenterX = player.x + player.width / 2;
    const playerCenterY = player.y + player.height / 2;

    for (let index = state.drops.length - 1; index >= 0; index -= 1) {
      const drop = state.drops[index];
      drop.life -= dt;
      drop.pickupDelay = Math.max(0, drop.pickupDelay - dt);
      if (drop.life <= 0) {
        state.drops.splice(index, 1);
        continue;
      }

      // Distant drops keep aging but skip collision physics and magnet math.
      // With a 1680x260 world this keeps far-away loot at near-zero CPU cost.
      if (
        !isEntityInActiveSimulation(drop.x, drop.y, state.camera, 640)
      ) {
        continue;
      }

      const dx = playerCenterX - drop.x;
      const dy = playerCenterY - drop.y;
      const distance = Math.hypot(dx, dy);
      if (distance < MAGNET_RADIUS && drop.pickupDelay <= 0 && !player.dead) {
        if (distance < 11) {
          const remaining = addItem(player, drop.itemId, drop.count);
          if (remaining < drop.count) {
            const picked = drop.count - remaining;
            this.sound.playPickup();
            this.addFloatingText(
              playerCenterX,
              player.y - 4,
              `+${picked} ${ITEMS[drop.itemId].name}`,
              '#fde68a',
            );
            if (remaining <= 0) {
              state.drops.splice(index, 1);
            } else {
              drop.count = remaining;
            }
            continue;
          }
        } else {
          const speed = 210 + (MAGNET_RADIUS - distance) * 7;
          drop.vx = (dx / distance) * speed;
          drop.vy = (dy / distance) * speed;
          drop.x += drop.vx * dt;
          drop.y += drop.vy * dt;
          continue;
        }
      }

      drop.vy = Math.min(MAX_FALL_SPEED, drop.vy + GRAVITY * 0.55 * dt);
      drop.vx *= Math.max(0, 1 - dt * 1.8);
      const body = {
        x: drop.x - 4,
        y: drop.y - 4,
        vx: drop.vx,
        vy: drop.vy,
        width: 8,
        height: 8,
        onGround: false,
      };
      moveWithCollision(world, body, dt, true);
      drop.x = body.x + 4;
      drop.y = body.y + 4;
      drop.vx = body.vx;
      drop.vy = body.vy;
    }
  }

  /** Advances the quick-stack loot trails and drops fully faded flights. */
  private updateChestFlights(dt: number): void {
    const flights = this.state.chestFlights;
    if (!flights || flights.length === 0) {
      return;
    }
    for (let index = flights.length - 1; index >= 0; index -= 1) {
      const flight = flights[index];
      flight.age += dt;
      if (flight.age >= flight.maxAge) {
        flights.splice(index, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    const particles = this.state.particles;
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        particles.splice(index, 1);
        continue;
      }
      const drag = particle.drag;
      if (drag !== undefined && drag > 0 && drag < 1) {
        const damping = Math.pow(drag, dt * 60);
        particle.vx *= damping;
        particle.vy *= damping;
      }
      particle.vy += particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  private updateFloatingTexts(dt: number): void {
    const texts = this.state.floatingTexts;
    for (let index = texts.length - 1; index >= 0; index -= 1) {
      const text = texts[index];
      text.life -= dt;
      text.x += (text.vx ?? 0) * dt;
      text.vy += (text.gravity ?? 0) * dt;
      text.y += text.vy * dt;
      if (text.life <= 0) {
        texts.splice(index, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    const state = this.state;
    const camera = state.camera;
    const player = state.player;
    const targetX = player.x + player.width / 2 - camera.width / 2;
    const targetY = player.y + player.height / 2 - camera.height / 2 - 14;
    const smoothing = 1 - Math.exp(-9 * dt);
    camera.x += (targetX - camera.x) * smoothing;
    camera.y += (targetY - camera.y) * smoothing;
    this.clampCamera();
  }

  private clampCamera(): void {
    const state = this.state;
    const camera = state.camera;
    const worldWidth = state.world.width * TILE_SIZE;
    const worldHeight = state.world.height * TILE_SIZE;
    camera.x = clamp(camera.x, 0, Math.max(0, worldWidth - camera.width));
    camera.y = clamp(camera.y, 0, Math.max(0, worldHeight - camera.height));
  }

  private refreshLighting(force: boolean): void {
    const state = this.state;
    const camera = state.camera;
    const time = state.time;
    this.lightingTimer += FIXED_DELTA;
    const ambientChanged =
      !Number.isFinite(this.lastLightAmbient) ||
      Math.abs(time.ambientLight - this.lastLightAmbient) > 0.015;
    const cameraMoved =
      !Number.isFinite(this.lastLightCameraX) ||
      !Number.isFinite(this.lastLightCameraY) ||
      Math.abs(camera.x - this.lastLightCameraX) > TILE_SIZE * 3 ||
      Math.abs(camera.y - this.lastLightCameraY) > TILE_SIZE * 3;
    const due = force || this.lightDirty || ambientChanged || cameraMoved;
    if (!due) {
      return;
    }
    if (!force && !this.lightDirty && this.lightingTimer < 0.08) {
      return;
    }

    const minTx = Math.floor(camera.x / TILE_SIZE) - 2;
    const maxTx = Math.floor((camera.x + camera.width) / TILE_SIZE) + 2;
    const minTy = Math.floor(camera.y / TILE_SIZE) - 2;
    const maxTy = Math.floor((camera.y + camera.height) / TILE_SIZE) + 2;
    updateLighting(state.world, time.ambientLight, minTx, maxTx, minTy, maxTy);
    this.lastLightAmbient = time.ambientLight;
    this.lastLightCameraX = camera.x;
    this.lastLightCameraY = camera.y;
    this.lightingTimer = 0;
    this.lightDirty = false;
  }

  private emitFootstepDust(
    x: number,
    y: number,
    primary: string,
    secondary: string,
    count: number,
    spreadX: number,
    liftY: number,
  ): void {
    const particles = this.state.particles;
    for (let index = 0; index < count; index += 1) {
      const life = 0.28 + Math.random() * 0.14;
      const direction = index % 2 === 0 ? -1 : 1;
      particles.push({
        x: x + (Math.random() * 2 - 1) * spreadX * 0.35,
        y: y + (Math.random() * 2 - 1) * 2,
        vx: direction * spreadX * (0.35 + Math.random() * 0.65),
        vy: -liftY - Math.random() * liftY * 0.4,
        color: index % 2 === 0 ? primary : secondary,
        size: 2,
        life,
        maxLife: life,
        gravity: 160,
      });
    }
    if (particles.length > 520) {
      particles.splice(0, particles.length - 520);
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    color: string,
    count: number,
    power: number,
  ): void {
    const particles = this.state.particles;
    const luminous = LUMINOUS_PARTICLE_COLORS.has(color.toLowerCase());
    for (let index = 0; index < count; index += 1) {
      const life = 0.35 + Math.random() * 0.5;
      particles.push({
        x: x + (Math.random() * 12 - 6),
        y: y + (Math.random() * 12 - 6),
        vx: (Math.random() * 2 - 1) * 90 * power,
        vy: (Math.random() * 2 - 1.4) * 90 * power,
        color,
        size: Math.random() > 0.65 ? 2 : 1,
        life,
        maxLife: life,
        gravity: 420,
        drag: 0.89 + Math.random() * 0.07,
        emitsLight: luminous,
      });
    }
    if (particles.length > 520) {
      particles.splice(0, particles.length - 520);
    }
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit = false,
  ): void {
    const texts = this.state.floatingTexts;
    const isDamageNumber = isCrit || /^-?\d+$/.test(text.trim());
    if (isDamageNumber) {
      const maxLife = isCrit ? 0.95 : 0.8;
      texts.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (isCrit ? 76 : 56),
        vy: isCrit ? -92 : -68,
        text,
        color,
        life: maxLife,
        maxLife,
        gravity: 195,
        isCrit,
        scale: isCrit ? 1.3 : 1.0,
      });
    } else {
      // Status/utility text (heals, housing, buffs) keeps drifting gently up.
      texts.push({
        x,
        y,
        vy: -24,
        text,
        color,
        life: 1,
        maxLife: 1,
      });
    }
    if (texts.length > 40) {
      texts.splice(0, texts.length - 40);
    }
  }

  private setStatus(message: string, duration: number): void {
    this.state.statusMessage = message;
    this.state.statusMessageTimer = duration;
  }

  /**
   * Reveals fog around the player. The update loop calls this every frame but
   * it only writes to the bitmap after the player crosses a 2-tile threshold;
   * `force` is used on spawn, load and Rod of Harmony teleports.
   */
  private refreshFogReveal(force: boolean): void {
    const player = this.state.player;
    const playerTx = Math.floor(
      (player.x + player.width / 2) / TILE_SIZE,
    );
    const playerTy = Math.floor(
      (player.y + player.height / 2) / TILE_SIZE,
    );
    if (
      force ||
      Math.abs(playerTx - this.lastFogTx) > 2 ||
      Math.abs(playerTy - this.lastFogTy) > 2
    ) {
      revealFogAroundTile(this.state.world, playerTx, playerTy);
      this.lastFogTx = playerTx;
      this.lastFogTy = playerTy;
    }
  }

  /**
   * Recomputes `player.maxMana` from the stable base value plus the current
   * Arcane accessory-prefix and Aether Arcane Crystal bonuses. Tracking the
   * last applied bonuses keeps the sync idempotent, so neither +20 bonus
   * stacks frame after frame.
   */
  private syncPlayerMaxMana(): number {
    const player = this.state.player;
    const previousMax = player.maxMana ?? PLAYER_BASE_MAX_MANA;
    const baseMax = Math.max(
      PLAYER_BASE_MAX_MANA,
      previousMax -
        this.lastManaPrefixBonus -
        this.lastManaShimmerBonus -
        this.lastManaClassBonus,
    );
    const manaBonus = getAccessoryPrefixManaBonus(player);
    const shimmerBonus = getShimmerMaxManaBonus(player);
    const classBonus = computePlayerClassStats(player).bonusMaxMana;
    this.lastManaPrefixBonus = manaBonus;
    this.lastManaShimmerBonus = shimmerBonus;
    this.lastManaClassBonus = classBonus;
    const nextMax = baseMax + manaBonus + shimmerBonus + classBonus;
    player.maxMana = nextMax;
    if ((player.mana ?? nextMax) > nextMax) {
      player.mana = nextMax;
    }
    return nextMax;
  }

  private respawnPlayer(): void {
    const player = this.state.player;
    player.x = player.spawnX;
    player.y = player.spawnY;
    player.vx = 0;
    player.vy = 0;
    player.hp = player.maxHp;
    player.dead = false;
    player.respawnTimer = 0;
    player.invulnTimer = 1.5;
    player.onGround = false;
    player.dropThroughTimer = 0;
    player.miningTarget = null;
    player.swingTimer = 0;
    player.useCooldown = 0;
    this.playerWasInWater = false;
    this.wasUnderwater = false;
    this.waterBubbleTimer = 0;
    this.playerWasOnGround = true;
    this.footstepDustTimer = 0;
    this.state.camera.x = clamp(
      player.x + player.width / 2 - this.state.camera.width / 2,
      0,
      Math.max(0, this.state.world.width * TILE_SIZE - this.state.camera.width),
    );
    this.state.camera.y = clamp(
      player.y + player.height / 2 - this.state.camera.height / 2,
      0,
      Math.max(0, this.state.world.height * TILE_SIZE - this.state.camera.height),
    );
    this.setStatus('你在出生点复活了', 2);
  }

  private tileColor(tile: TileType): string {
    switch (tile) {
      case TileType.Grass:
        return '#6cae4a';
      case TileType.Dirt:
        return '#8b5a2b';
      case TileType.Stone:
        return '#7c8594';
      case TileType.Wood:
        return '#a8713e';
      case TileType.TreeTrunk:
        return '#6b4728';
      case TileType.TreeLeaves:
        return '#3f8535';
      case TileType.CopperOre:
        return '#f3a469';
      case TileType.IronOre:
        return '#dbe6f2';
      case TileType.Workbench:
        return '#9c6230';
      case TileType.Torch:
        return '#ffb433';
      case TileType.Platform:
        return '#b8834d';
      case TileType.MushroomTile:
        return '#d94a3a';
      case TileType.CorruptGrass:
        return '#5b2a7a';
      case TileType.Ebonstone:
        return '#4c3a6e';
      case TileType.DemoniteOre:
        return '#c084fc';
      case TileType.LifeCrystal:
        return '#f472b6';
      case TileType.ChestTile:
        return '#d6a84a';
      case TileType.StorageChest:
        return '#b47338';
      case TileType.DoorClosed:
      case TileType.DoorOpen:
        return '#8c5528';
      case TileType.Ash:
        return '#4a4a50';
      case TileType.Hellstone:
        return '#f97316';
      case TileType.ObsidianBrick:
        return '#4338ca';
      case TileType.DungeonBrick:
        return '#3b4d6b';
      case TileType.WaterTile:
        return '#38bdf8';
      case TileType.LavaTile:
        return '#fb923c';
      case TileType.MythrilOre:
        return '#2dd4bf';
      case TileType.AdamantiteOre:
        return '#fb7185';
      case TileType.CloudBlock:
        return '#f1f5f9';
      case TileType.SunplateBlock:
        return '#2563eb';
      case TileType.Campfire:
        return '#f97316';
      default:
        return '#e2e8f0';
    }
  }
}
