export const enum TileType {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Wood = 4,
  TreeTrunk = 5,
  TreeLeaves = 6,
  CopperOre = 7,
  IronOre = 8,
  Workbench = 9,
  Torch = 10,
  Platform = 11,
  MushroomTile = 12,
  // V2 Corruption & Exploration tiles
  CorruptGrass = 13,
  Ebonstone = 14,
  DemoniteOre = 15,
  LifeCrystal = 16,
  ChestTile = 17,
  // v0.2.0 Town & Underworld tiles
  DoorClosed = 18,
  DoorOpen = 19,
  Ash = 20,
  Hellstone = 21,
  ObsidianBrick = 22,
  LavaTile = 23,
  StorageChest = 24,
  // v0.3.0 Dungeon
  DungeonBrick = 25,
  // v0.4.0 Natural water pools & fishing
  WaterTile = 26,
  // v0.5.0 Hardmode ores
  MythrilOre = 27,
  AdamantiteOre = 28,
  // v1.0.0 Biomes (Snow, Desert, Jungle)
  SnowBlock = 29,
  IceBlock = 30,
  SandBlock = 31,
  SandstoneBlock = 32,
  JungleGrass = 33,
  MudBlock = 34,
  // v1.3.0 Floating Sky Islands & Campfire
  CloudBlock = 35,
  SunplateBlock = 36,
  Campfire = 37,
  // v1.8.0 Underground Caverns & Glowing Mushroom Biome
  GoldOre = 38,
  GemOre = 39,
  GlowingMushroomGrass = 40,
  GlowingMushroom = 41,
  Cobweb = 42,
  CavePot = 43,
  // v2.9.0 Underground Biomes & Hardmode Underground Corruption
  HardenedSandstone = 44,
  FrozenIceBrick = 45,
  HiveBlock = 46,
  CursedEbonstone = 47,
  // v2.12.0 Ocean Biomes (West & East Coasts)
  Coral = 48,
  Seashell = 49,
  PalmTrunk = 50,
  PalmLeaves = 51,
  // v2.15.0 Underground Traps & Sandbox Physics
  PressurePlate = 52,
  DartTrap = 53,
  BoulderBlock = 54,
  Explosives = 55,
  // v2.16.0 The Hallow & Tiered Crafting Stations
  Pearlgrass = 56,
  Pearlstone = 57,
  Pearlsand = 58,
  CrystalShardBlock = 59,
  Furnace = 60,
  IronAnvil = 61,
  MythrilAnvil = 62,
  AlchemyTable = 63,
  // v2.17.0 Jungle Temple & Aether Shimmer
  LihzahrdBrick = 64,
  TempleDoorLocked = 65,
  TempleDoorOpen = 66,
  LihzahrdAltar = 67,
  ShimmerLiquid = 68,
  // v2.18.0 Interactive Furniture
  Bed = 69,
  // v2.19.0 Traversal & feel
  Rope = 70,
  MinecartTrack = 71,
  // v2.21.0 Living ecology & exploration landmarks.
  LivingWood = 72,
  HoneyTile = 73,
  Sunflower = 74,
  // v2.22.0 wiring, mechanisms & the Crimson.
  Lever = 75,
  SlimeStatue = 76,
  HeartStatue = 77,
  Teleporter = 78,
  CrimsonGrass = 79,
  Crimstone = 80,
  CrimtaneOre = 81,
  // v2.23.0 herb farming.
  PlanterBox = 82,
  HerbCrop = 83,
  // v2.26.0 chairs, arena buff furniture, personal storage, displays & banners.
  Chair = 84,
  HeartLantern = 85,
  StarInABottle = 86,
  BastStatue = 87,
  PiggyBank = 88,
  Safe = 89,
  VoidVault = 90,
  WeaponRack = 91,
  Mannequin = 92,
  EnemyBanner = 93,
  // v2.27.0 meteorite ore & eternia crystal stand.
  Meteorite = 94,
  EterniaCrystalStand = 95,
  // v2.28.0 marble/granite caves, shadow chest, sword shrine, cabin furniture, terrarium, liquid blocks & pumps.
  MarbleBlock = 96,
  GraniteBlock = 97,
  ShadowChest = 98,
  EnchantedSwordShrine = 99,
  Loom = 100,
  Terrarium = 101,
  HoneyBlock = 102,
  CrispyHoneyBlock = 103,
  AetheriumBlock = 104,
  InletPump = 105,
  OutletPump = 106,
  // v2.29.0 colored torches for 2D RGB light mixing.
  IceTorch = 107,
  CorruptTorch = 108,
  HallowedTorch = 109,
  DemonTorch = 110,
}

export type WorldEvilType = 'corruption' | 'crimson';

export const enum WallType {
  None = 0,
  WoodWall = 1,
  DungeonWall = 2,
  LihzahrdWall = 3,
  AetherWall = 4,
}

export const enum TileSlope {
  Full = 0,
  Half = 1,
  SlopeUpRight = 2,
  SlopeUpLeft = 3,
  SlopeDownRight = 4,
  SlopeDownLeft = 5,
}

export type ItemId =
  | 'dirt'
  | 'stone'
  | 'wood'
  | 'copper_ore'
  | 'iron_ore'
  | 'workbench'
  | 'torch'
  | 'platform'
  | 'wood_pickaxe'
  | 'copper_pickaxe'
  | 'iron_pickaxe'
  | 'wood_sword'
  | 'copper_sword'
  | 'iron_sword'
  | 'wood_bow'
  | 'arrow'
  | 'copper_armor'
  | 'iron_armor'
  | 'mushroom'
  | 'healing_potion'
  | 'suspicious_eye'
  // V2 items
  | 'ebonstone'
  | 'demonite_ore'
  | 'demonite_pickaxe'
  | 'demonite_sword'
  | 'demonite_bow'
  | 'demonite_armor'
  | 'spark_wand'
  | 'star_staff'
  | 'cloud_bottle'
  | 'hermes_boots'
  | 'regen_band'
  | 'magic_mirror'
  | 'life_crystal'
  | 'worm_bait'
  // v0.2.0 Town & Underworld items
  | 'wood_wall'
  | 'door'
  | 'bomb'
  | 'obsidian_skull'
  | 'voodoo_doll'
  | 'hellstone'
  | 'obsidian_brick'
  | 'molten_sword'
  | 'molten_bow'
  | 'molten_armor'
  | 'storage_chest'
  // v0.3 Slime King & mounts
  | 'gel'
  | 'slime_crown'
  | 'slime_saddle'
  | 'royal_gel'
  // v0.3 Dungeon & Skeletron
  | 'dungeon_brick'
  | 'bone'
  | 'muramasa'
  | 'cobalt_shield'
  | 'skeletron_skull'
  // v0.4 M3-B fishing & crates
  | 'fishing_rod'
  | 'bass'
  | 'golden_carp'
  | 'wooden_crate'
  // v0.5.0 Hardmode ores, gear, wings & Twins boss
  | 'mythril_ore'
  | 'adamantite_ore'
  | 'mythril_pickaxe'
  | 'mythril_sword'
  | 'adamantite_armor'
  | 'soul_of_flight'
  | 'angel_wings'
  | 'mechanical_eye'
  | 'hallowed_bar'
  | 'excalibur'
  // v0.6.0 Grapple, Mechanical Bosses (Destroyer & Skeletron Prime) & Endgame Gear
  | 'grappling_hook'
  | 'mechanical_worm'
  | 'mechanical_skull'
  | 'soul_of_might'
  | 'soul_of_fright'
  | 'hallowed_armor'
  | 'terra_blade'
  // v0.7.0 Moon Lord Finale, Zenith & Solar Wings
  | 'celestial_sigil'
  | 'luminite_bar'
  | 'solar_wings'
  | 'zenith'
  // v0.8.0 Queen Bee, Plantera & Town Expansion
  | 'abeemination'
  | 'bee_gun'
  | 'honey_comb'
  | 'plantera_bulb'
  | 'seedler'
  | 'spore_sac'
  // v1.0.0 Biomes & Weather gear/blocks
  | 'snow_block'
  | 'ice_block'
  | 'sand_block'
  | 'sandstone_block'
  | 'mud_block'
  | 'frost_core'
  | 'ice_blade'
  | 'mandible_blade'
  | 'blade_of_grass'
  // v1.1.0 Invasion Events & Rewards
  | 'blood_tear'
  | 'goblin_standard'
  | 'martian_beacon'
  | 'vampire_knives'
  | 'shadowflame_knife'
  | 'influx_waver'
  | 'cosmic_car_key'
  // v1.2.0 Summoner Minions & Biome Pylons
  | 'slime_staff'
  | 'optic_staff'
  | 'stardust_dragon_staff'
  | 'pygmy_necklace'
  | 'forest_pylon'
  | 'snow_pylon'
  | 'desert_pylon'
  | 'jungle_pylon'
  // v1.3.0 Sky Islands, Expert Mode & Buff Potions
  | 'cloud_block'
  | 'sunplate_block'
  | 'campfire'
  | 'starfury'
  | 'lucky_horseshoe'
  | 'treasure_bag'
  | 'ironskin_potion'
  | 'swiftness_potion'
  | 'regen_potion'
  // v1.4.0 Lunar Events & Celestial Pillar Gear
  | 'cultist_medallion'
  | 'solar_fragment'
  | 'vortex_fragment'
  | 'nebula_fragment'
  | 'stardust_fragment'
  | 'solar_eruption'
  | 'vortex_beater'
  | 'nebula_arcanum'
  | 'phantasm'
  // v1.8.0 Underground Caverns, Gems & Glowing Mushroom
  | 'gold_ore'
  | 'gem_crystal'
  | 'glowing_mushroom'
  | 'cobweb'
  | 'spelunker_potion'
  | 'gold_pickaxe'
  | 'gold_sword'
  | 'gold_armor'
  | 'gem_staff'
  | 'mining_helmet'
  | 'silk_cloak'
  // v2.9.0 Underground Biomes & Hardmode Underground Corruption
  | 'hardened_sandstone'
  | 'frozen_ice_brick'
  | 'hive_block'
  | 'cursed_ebonstone'
  | 'soul_of_night'
  | 'cursed_flame'
  | 'cursed_flames_tome'
  // v2.11.0 world event summons, materials & legendary rewards
  | 'solar_tablet'
  | 'pirate_map'
  | 'pumpkin_medallion'
  | 'naughty_present'
  | 'broken_hero_sword'
  | 'death_sickle'
  | 'cutlass'
  | 'horseman_blade'
  | 'blizzard_staff'
  // v2.12.0 Ocean biomes, fishing & conch
  | 'coral'
  | 'seashell'
  | 'palm_wood'
  | 'shark_fin'
  | 'magic_conch'
  | 'ocean_crate'
  | 'reaver_shark'
  // v2.13.0 Extra Bosses summons, weapons, tools & accessories
  | 'gelatin_crystal'
  | 'lihzahrd_power_cell'
  | 'truffle_worm'
  | 'prismatic_lacewing'
  | 'blade_staff'
  | 'gelatinous_pillion'
  | 'sun_stone'
  | 'picksaw'
  | 'razorblade_typhoon'
  | 'fishron_wings'
  | 'nightglow'
  | 'terraprisma'
  // v2.15.0 Hammers & Underground Traps
  | 'wood_hammer'
  | 'iron_hammer'
  | 'pwnhammer'
  | 'pressure_plate'
  | 'dart_trap'
  | 'boulder'
  | 'explosives'
  // v2.16.0 The Hallow & Tiered Crafting Stations
  | 'pearlstone'
  | 'pearlsand'
  | 'crystal_shard'
  | 'pixie_dust'
  | 'unicorn_horn'
  | 'soul_of_light'
  | 'crystal_storm'
  | 'rainbow_rod'
  | 'furnace'
  | 'iron_anvil'
  | 'mythril_anvil'
  | 'alchemy_table'
  // v2.17.0 Jungle Temple & Aether Shimmer
  | 'temple_key'
  | 'lihzahrd_brick'
  | 'aetherium_block'
  | 'vital_crystal'
  | 'arcane_crystal'
  | 'ambrosia'
  | 'rod_of_harmony'
  // v2.18.0 Signature Weapons (Yo-yos, Boomerangs, Flails), Bed & Vanity Outfits
  | 'wood_yoyo'
  | 'amazon_yoyo'
  | 'terrarian_yoyo'
  | 'enchanted_boomerang'
  | 'flamarang'
  | 'paladins_hammer'
  | 'iron_flail'
  | 'sunfury'
  | 'dao_of_pow'
  | 'bed'
  | 'familiar_wig'
  | 'hero_outfit'
  | 'archaeologist_suit'
  | 'princess_dress'
  // v2.19.0 Traversal & feel
  | 'rope'
  | 'minecart_track'
  | 'shield_of_cthulhu'
  | 'mana_potion'
  // v2.20.0 loadout depth: accessory trees, special ammo, class emblems & armor
  | 'rocket_boots'
  | 'aglet'
  | 'ice_skates'
  | 'spectre_boots'
  | 'lightning_boots'
  | 'terraspark_boots'
  | 'shiny_red_balloon'
  | 'cloud_in_a_balloon'
  | 'blue_horseshoe_balloon'
  | 'obsidian_shield'
  | 'ankh_charm'
  | 'ankh_shield'
  | 'musket_ball'
  | 'jester_arrow'
  | 'ichor_arrow'
  | 'chlorophyte_bullet'
  | 'warrior_emblem'
  | 'ranger_emblem'
  | 'sorcerer_emblem'
  | 'summoner_emblem'
  | 'avenger_emblem'
  | 'necro_armor'
  | 'jungle_armor'
  | 'spider_armor'
  // v2.21.0 living ecology & exploration landmarks
  | 'living_wood'
  | 'sunflower'
  | 'clentaminator'
  | 'green_solution'
  | 'blue_solution'
  | 'purple_solution'
  | 'red_solution'
  | 'pharaoh_robe'
  // v2.22.0 wiring & mechanisms (7)
  | 'wire'
  | 'wrench'
  | 'wire_cutter'
  | 'lever'
  | 'slime_statue'
  | 'heart_statue'
  | 'teleporter'
  // v2.22.0 Crimson & Brain of Cthulhu (5)
  | 'crimtane_ore'
  | 'bloody_spine'
  | 'crimson_armor'
  | 'brain_of_confusion'
  | 'blood_butcherer'
  // v2.23.0 expert accessories, angler quest fish, crates & herb farming.
  | 'worm_scarf'
  | 'soaring_insignia'
  | 'iron_crate'
  | 'golden_crate'
  | 'cloud_fish'
  | 'slime_fish'
  | 'crimson_tigerfish'
  | 'jungle_catfish'
  | 'planter_box'
  | 'herb_seeds'
  | 'daybloom'
  | 'moonglow'
  | 'blinkroot'
  | 'fireblossom'
  // v2.26.0 coins, equipment slots, dyes, arena furniture, portable storage, banners, paint & actuators.
  | 'copper_coin'
  | 'silver_coin'
  | 'gold_coin'
  | 'platinum_coin'
  | 'iron_minecart'
  | 'mechanical_cart'
  | 'bunny_carrot'
  | 'shadow_orb'
  | 'wisp_in_a_bottle'
  | 'red_dye'
  | 'blue_dye'
  | 'gold_dye'
  | 'shadow_dye'
  | 'rainbow_dye'
  | 'chair'
  | 'heart_lantern'
  | 'star_in_a_bottle'
  | 'bast_statue'
  | 'piggy_bank'
  | 'safe'
  | 'void_bag'
  | 'weapon_rack'
  | 'mannequin'
  | 'enemy_banner'
  | 'paint_brush'
  | 'actuator'
  // v2.27.0 whips, sentries, signature weapons, food tiers, potions, meteorite & event boss summons.
  | 'leather_whip'
  | 'snapthorn'
  | 'kaleidoscope'
  | 'ballista_rod'
  | 'frost_hydra_staff'
  | 'last_prism'
  | 'daedalus_stormbow'
  | 'yoyo_bag'
  | 'cooked_fish'
  | 'pho'
  | 'golden_delight'
  | 'gravity_potion'
  | 'recall_potion'
  | 'teleportation_potion'
  | 'endurance_potion'
  | 'wrath_potion'
  | 'lifeforce_potion'
  | 'meteorite_ore'
  | 'eternia_crystal_stand'
  | 'eternia_crystal'
  | 'deer_thing'
  // v2.28.0 biome keys & chests, marble/granite, shadow key, enchanted sword, critters, pumps & infinite bucket/sponge.
  | 'jungle_key'
  | 'corruption_key'
  | 'crimson_key'
  | 'hallowed_key'
  | 'frozen_key'
  | 'desert_key'
  | 'piranha_gun'
  | 'scourge_of_the_corruptor'
  | 'rainbow_gun'
  | 'desert_tiger_staff'
  | 'marble_block'
  | 'granite_block'
  | 'shadow_key'
  | 'enchanted_sword'
  | 'loom'
  | 'bug_net'
  | 'terrarium'
  | 'critter_bait'
  | 'honey_block'
  | 'crispy_honey_block'
  | 'inlet_pump'
  | 'outlet_pump'
  | 'bottomless_water_bucket'
  | 'super_absorbent_sponge'
  // v2.29.0 colored torches for 2D RGB lighting.
  | 'ice_torch'
  | 'corrupt_torch'
  | 'hallowed_torch'
  | 'demon_torch';

/** v2.29.0 pixel gore fragment spawned when enemies or bosses are slain. */
export interface GorePiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  outlineColor: string;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
}

/** v2.30.0 achievement toast popup queued when the player unlocks an achievement. */
export interface AchievementToast {
  id: string;
  title: string;
  description: string;
  timer: number;
}

/** v2.31.0 Classic Terraria Title Screen: separate Character & World profiles. */
export type CharacterDifficulty = 'journey' | 'classic' | 'mediumcore' | 'hardcore';

/** v2.33.0 multi-tile furniture anchor & dimensions. */
export interface MultiTileFurnitureEntry {
  anchorTx: number;
  anchorTy: number;
  tileType: TileType;
  width: number;
  height: number;
}

/** v2.33.0 NPC social emote bubble. */
export type NpcEmoteKind =
  | 'chat'
  | 'rock'
  | 'paper'
  | 'scissors'
  | 'heart'
  | 'anger'
  | 'music'
  | 'alert';

export interface NpcEmoteBubble {
  kind: NpcEmoteKind;
  timer: number;
  maxTimer: number;
}

/** v2.33.0 chain node for flowing player cape/scarf physics. */
export interface CapeNode {
  x: number;
  y: number;
}
export type WorldSizeKind = 'small' | 'medium' | 'large';
export type WorldDifficultyKind = 'journey' | 'classic' | 'expert' | 'master';
export type SpecialWorldSeedKind =
  | 'normal'
  | 'drunk_world'
  | 'for_the_worthy'
  | 'celebrationmk10'
  | 'getfixedboi';

export interface PlayerAppearance {
  hairStyle: number; // 0..4
  hairColor: string;
  skinColor: string;
  eyeColor: string;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  difficulty: CharacterDifficulty;
  appearance: PlayerAppearance;
  createdAt: number;
  lastPlayedAt: number;
  maxHp: number;
  maxMana: number;
  coins: number;
  equippedArmor: ItemId | null;
  equippedVanityArmor: ItemId | null;
  accessories: (ItemId | null)[];
  inventory: (InventorySlot | null)[];
  piggyBankSlots?: (InventorySlot | null)[];
  safeSlots?: (InventorySlot | null)[];
  voidVaultSlots?: (InventorySlot | null)[];
}

export interface WorldProfile {
  id: string;
  name: string;
  seed: number;
  seedText: string;
  specialSeed: SpecialWorldSeedKind;
  size: WorldSizeKind;
  evilType: WorldEvilType;
  difficulty: WorldDifficultyKind;
  createdAt: number;
  lastPlayedAt: number;
  hardmodeUnlocked: boolean;
}

/** v2.28.0 the 6 Plantera-locked biome chest keys. */
export type BiomeChestKind =
  | 'jungle'
  | 'corruption'
  | 'crimson'
  | 'hallow'
  | 'frozen'
  | 'desert';

/** v2.28.0 catchable wildlife critter species. */
export type CritterKind =
  | 'bunny'
  | 'squirrel'
  | 'bird'
  | 'butterfly'
  | 'firefly'
  | 'snail'
  | 'worm';

export interface CritterEntity {
  id: number;
  kind: CritterKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aiTimer: number;
  baitPower: number;
}

export interface ShadowChestData {
  tx: number;
  ty: number;
  opened: boolean;
  loot: ItemId;
}

export interface EnchantedSwordShrineData {
  tx: number;
  ty: number;
  claimed: boolean;
}

/** v2.27.0 3-tier food fullness level (0 = none, 1 = Well Fed, 2 = Plenty Satisfied, 3 = Exquisitely Stuffed). */
export type FoodBuffTier = 0 | 1 | 2 | 3;

/** v2.27.0 stationary summoner sentry turret entity. */
export interface SentryEntity {
  id: number;
  kind: 'ballista' | 'frost_hydra';
  x: number;
  y: number;
  damage: number;
  attackCooldown: number;
  life: number;
  maxLife: number;
  facing: 1 | -1;
}

/** v2.27.0 7 classic Terraria event & biome bosses. */
export type EventBossKind =
  | 'deerclops'
  | 'betsy'
  | 'mourning_wood'
  | 'pumpking'
  | 'santa_nk1'
  | 'ice_queen'
  | 'martian_saucer_boss';

export interface EventBossEntity {
  id: number;
  kind: EventBossKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiTimer: number;
  attackCooldown: number;
  invulnTimer: number;
}

/** v2.27.0 Old One's Army tower-defense crystal state. */
export interface OldOnesArmyState {
  active: boolean;
  wave: number; // 1..7
  maxWaves: number;
  waveKills: number;
  waveTargetKills: number;
  crystalTx: number;
  crystalTy: number;
  crystalHp: number;
  crystalMaxHp: number;
  betsySpawned: boolean;
  clearedCount: number;
}

/** v2.27.0 Meteorite crash site metadata. */
export interface MeteorSiteData {
  centerTx: number;
  centerTy: number;
  radius: number;
  oreCount: number;
}

/** v2.26.0 paint color indices stored per tile (0 = unpainted). */
export type PaintColorId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** v2.26.0 five dedicated utility equipment slots. */
export interface PlayerEquipmentSlots {
  mount: ItemId | null;
  minecart: ItemId | null;
  hook: ItemId | null;
  pet: ItemId | null;
  lightPet: ItemId | null;
}

/** v2.26.0 one saved loadout snapshot (1 of 3). */
export interface PlayerLoadoutSnapshot {
  equippedArmor: ItemId | null;
  equippedVanityArmor: ItemId | null;
  accessories: (ItemId | null)[];
  accessoryPrefixes: (ItemPrefixId | null)[];
  dyeSlots: (ItemId | null)[];
}

/** v2.26.0 placed weapon rack or mannequin holding one displayed item. */
export interface DisplayRackEntry {
  tx: number;
  ty: number;
  kind: 'weapon_rack' | 'mannequin';
  itemId: ItemId | null;
}

/** v2.26.0 placed monster banner providing arena bonus vs that enemy kind. */
export interface PlacedBannerEntry {
  tx: number;
  ty: number;
  enemyKind: EnemyKind;
}

/** v2.23.0 the four plantable alchemy herbs. */
export type HerbKind = 'daybloom' | 'moonglow' | 'blinkroot' | 'fireblossom';

/** v2.23.0 one planted herb growing above a planter box. */
export interface HerbPlotData {
  tx: number;
  ty: number;
  kind: HerbKind;
  growth: number;
  bloomed: boolean;
}

/** v2.23.0 the angler's deterministic daily request. */
export interface AnglerQuestState {
  dayNumber: number;
  fishId: ItemId;
  fishName: string;
  biomeHint: string;
  completed: boolean;
}

export type ItemCategory =
  | 'block'
  | 'wall'
  | 'pickaxe'
  | 'weapon'
  | 'bow'
  | 'magic'
  | 'ammo'
  | 'armor'
  | 'accessory'
  | 'tool'
  | 'throwable'
  | 'consumable'
  | 'summon'
  | 'material'
  | 'vanity';

export type CraftingStationKind =
  | 'none'
  | 'workbench'
  | 'furnace'
  | 'iron_anvil'
  | 'mythril_anvil'
  | 'alchemy_table';

export type ItemPrefixId =
  | 'legendary'
  | 'godly'
  | 'demonic'
  | 'sharp'
  | 'agile'
  | 'broken'
  | 'unreal'
  | 'deadly'
  | 'rapid'
  | 'mythical'
  | 'celestial'
  | 'mystic'
  | 'warding'
  | 'menacing'
  | 'lucky'
  | 'quick'
  | 'arcane'
  | 'armored'
  | 'jagged';

export interface ItemDef {
  id: ItemId;
  name: string;
  category: ItemCategory;
  maxStack: number;
  tileType?: TileType;
  wallType?: WallType;
  miningPower?: number;
  damage?: number;
  swingDuration?: number;
  range?: number;
  defense?: number;
  defenseBonus?: number;
  healAmount?: number;
  manaAmount?: number;
  manaCost?: number;
  maxHpBonus?: number;
  color: string;
  accentColor?: string;
  description: string;
}

export interface TileDef {
  type: TileType;
  name: string;
  solid: boolean;
  platform: boolean;
  opaque: boolean;
  breakable?: boolean;
  lightEmit: number; // 0..1
  hardness: number; // seconds with power 1
  minPickaxePower: number;
  dropItem: ItemId | null;
  minDrop?: number;
  maxDrop?: number;
}

export interface InventorySlot {
  itemId: ItemId;
  count: number;
  prefix?: ItemPrefixId;
  favorited?: boolean;
}

export interface RecipeDef {
  id: string;
  result: { itemId: ItemId; count: number };
  ingredients: { itemId: ItemId; count: number }[];
  requiresWorkbench: boolean;
  station?: CraftingStationKind;
}

export interface ShopOffer {
  id: string;
  itemId: ItemId;
  count: number;
  price: number;
  description: string;
}

export interface ChestData {
  tx: number;
  ty: number;
  opened: boolean;
  items: { itemId: ItemId; count: number }[];
}

export interface StorageChestData {
  tx: number;
  ty: number;
  slots: (InventorySlot | null)[]; // length 20
}

/** v2.21.0 underground NPC still tied up and waiting to be rescued. */
export interface BoundNpcEntity {
  id: number;
  kind: 'goblin_tinkerer' | 'mechanic';
  name: string;
  x: number;
  y: number;
  rescued: boolean;
}

/** v2.21.0 generated landmark footprint plus its treasure chest. */
export interface StructureBounds {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  chestTx: number;
  chestTy: number;
}

export interface SkyIslandData {
  cx: number;
  cy: number;
  width: number;
  shrineTx: number;
  shrineTy: number;
  shrineOpened: boolean;
  loot: ItemId[];
}

export interface MushroomBiomeZone {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

export interface CaveCabinBounds {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

export interface UndergroundBiomeBox {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

export interface UndergroundCorruptionZone {
  /** Bottom anchor X near the Underworld ceiling where the V-stripe starts. */
  originTx: number;
  /** Top anchor X near the surface where the diagonal V-stripe terminates. */
  topTx: number;
  minTy: number;
  maxTy: number;
  /** Half-width in tiles of the diagonal corruption V-stripe. */
  halfWidth: number;
}

export interface UndergroundHallowZone {
  originTx: number;
  topTx: number;
  minTy: number;
  maxTy: number;
  halfWidth: number;
}

export interface UndergroundBiomeZones {
  desert?: UndergroundBiomeBox;
  snow?: UndergroundBiomeBox;
  jungle?: UndergroundBiomeBox;
  hives?: UndergroundBiomeBox[];
}

export interface PlayerBuffs {
  ironskinTimer: number;
  swiftnessTimer: number;
  regenTimer: number;
  campfireActive: boolean;
  /** v2.21.0 honey's Well Fed regeneration, refreshed while touching honey. */
  honeyTimer?: number;
  /** v2.21.0 sunflower cheer, refreshed near a sunflower. */
  happyTimer?: number;
  /** v2.26.0 arena furniture buffs. */
  heartLanternActive?: boolean;
  starInABottleActive?: boolean;
  bastDefenseActive?: boolean;
  activeBannerKinds?: EnemyKind[];
  /** v2.27.0 3-tier food fullness & combat/utility potions. */
  foodTier?: FoodBuffTier;
  foodTimer?: number;
  gravityTimer?: number;
  enduranceTimer?: number;
  wrathTimer?: number;
  lifeforceTimer?: number;
}

export interface OceanWorldData {
  westOceanEndX: number;
  eastOceanStartX: number;
  westShoreX: number;
  westSeaLevelY: number;
  westBeachTx: number;
  westDeepFloorY: number;
  eastShoreX: number;
  eastSeaLevelY: number;
  eastBeachTx: number;
  eastDeepFloorY: number;
}

export type TrapKind = 'boulder' | 'dart' | 'explosives';

export interface TrapLinkData {
  plateTx: number;
  plateTy: number;
  targetTx: number;
  targetTy: number;
  kind: TrapKind;
  facing: 1 | -1;
  cooldown: number;
  triggered: boolean;
}

export interface FallingSandEntity {
  id: number;
  x: number;
  y: number;
  vy: number;
  tileType: TileType;
}

export interface RollingBoulderEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  life: number;
  bounces: number;
}

export interface JungleTempleData {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  doorTx: number;
  doorTy: number;
  unlocked: boolean;
  altarTx: number;
  altarTy: number;
  bossRoomMinTx: number;
  bossRoomMaxTx: number;
  bossRoomMinTy: number;
  bossRoomMaxTy: number;
}

export interface AetherShimmerData {
  centerTx: number;
  centerTy: number;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  poolMinTx: number;
  poolMaxTx: number;
  poolSurfaceTy: number;
  poolBottomTy: number;
}

export interface ShimmerPermaBuffs {
  vitalCrystal?: boolean;
  arcaneCrystal?: boolean;
  ambrosia?: boolean;
}

export interface WorldData {
  width: number;
  height: number;
  seed: number;
  tiles: Uint8Array;
  walls?: Uint8Array;
  tileSlopes?: Uint8Array;
  traps?: TrapLinkData[];
  light: Float32Array;
  surfaceHeights: Int16Array;
  corruptionStartX?: number;
  underworldStartY?: number;
  chests?: ChestData[];
  /** v2.21.0 landmark loot kept out of the legacy 6..8 `world.chests` contract. */
  ecologyChests?: ChestData[];
  storageChests?: StorageChestData[];
  dungeonEntranceX?: number;
  dungeonEntranceY?: number;
  snowStartX?: number;
  snowEndX?: number;
  desertStartX?: number;
  desertEndX?: number;
  jungleStartX?: number;
  jungleEndX?: number;
  skyIslands?: SkyIslandData[];
  mushroomZones?: MushroomBiomeZone[];
  caveCabins?: CaveCabinBounds[];
  undergroundBiomes?: UndergroundBiomeZones;
  hardmodeCorruptionUnlocked?: boolean;
  undergroundCorruptionZone?: UndergroundCorruptionZone;
  westOceanEndX?: number;
  eastOceanStartX?: number;
  oceanData?: OceanWorldData;
  hardmodeHallowUnlocked?: boolean;
  hallowZone?: UndergroundHallowZone;
  hallowStartX?: number;
  hallowEndX?: number;
  exploredFog?: Uint8Array;
  templeData?: JungleTempleData;
  shimmerData?: AetherShimmerData;
  // v2.21.0 living ecology & exploration landmarks.
  livingTreeBounds?: StructureBounds;
  pyramidBounds?: StructureBounds;
  spiderCaveBounds?: StructureBounds[];
  honeyPoolCenter?: { tx: number; ty: number };
  boundNpcs?: BoundNpcEntity[];
  // v2.22.0 selectable world evil and lazily allocated red-wire layer.
  evilType?: WorldEvilType;
  /** One byte per tile: 0 = no wire, 1 = red wire. Allocated on first use. */
  wires?: Uint8Array;
  /** v2.23.0 planted herbs keyed by `"tx,ty"`. */
  herbPlots?: Record<string, HerbPlotData>;
  /** v2.26.0 1 = player-placed wall (blocks spawns & qualifies housing), 0 = natural wall. */
  playerPlacedWalls?: Uint8Array;
  /** v2.26.0 paint color id per tile (0..8). */
  tilePaints?: Uint8Array;
  /** v2.26.0 1 = actuator installed on this tile. */
  actuators?: Uint8Array;
  /** v2.26.0 1 = solid tile currently actuated (non-solid / passable). */
  actuatedTiles?: Uint8Array;
  /** v2.26.0 weapon racks & mannequins keyed by `"tx,ty"`. */
  displayRacks?: Record<string, DisplayRackEntry>;
  /** v2.26.0 placed enemy banners keyed by `"tx,ty"`. */
  placedBanners?: Record<string, PlacedBannerEntry>;
  /** v2.27.0 meteorite crash sites. */
  meteorSites?: MeteorSiteData[];
  /** v2.28.0 marble/granite mini-biomes, underworld shadow chests & enchanted sword shrine. */
  marbleCaveBounds?: StructureBounds;
  graniteCaveBounds?: StructureBounds;
  shadowChests?: ShadowChestData[];
  enchantedSwordShrine?: EnchantedSwordShrineData;
  /** v2.33.0 multi-tile furniture occupancy records keyed by anchor `"tx,ty"`. */
  multiTileObjects?: Record<string, MultiTileFurnitureEntry>;
  /** v2.33.0 fine-grained liquid levels (0..255 per tile) for hydrostatic balancing. */
  liquidLevels?: Uint8Array;
}

export interface MiningTarget {
  tx: number;
  ty: number;
  progress: number; // 0..1
}

export interface PlayerState {
  x: number; // pixel coords (top-left of AABB)
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  onGround: boolean;
  dropThroughTimer: number;
  hp: number;
  maxHp: number;
  mana?: number;
  maxMana?: number;
  coins?: number;
  invulnTimer: number;
  respawnTimer: number;
  dead: boolean;
  spawnX: number;
  spawnY: number;
  equippedArmor: ItemId | null;
  accessories?: (ItemId | null)[]; // length ACCESSORY_SLOTS (legacy 3-slot saves auto-expand)
  accessoryPrefixes?: (ItemPrefixId | null)[];
  /** v2.20.0 independent ammo slots, length AMMO_SLOTS. */
  ammoSlots?: (InventorySlot | null)[];
  /** Remaining rocket-boot lift time in seconds. */
  rocketFlightTime?: number;
  doubleJumpAvailable?: boolean;
  wingFlightTime?: number;
  isGliding?: boolean;
  holyDodgeCooldown?: number;
  holyDodgeReady?: boolean;
  dryadBlessingTimer?: number;
  regenAccumulator?: number;
  inventory: (InventorySlot | null)[]; // length 36, 0..8 = hotbar
  trashSlot?: InventorySlot | null;
  selectedSlot: number; // 0..8
  swingTimer: number;
  swingDuration: number;
  swingAngle: number;
  useCooldown: number;
  miningTarget: MiningTarget | null;
  animTimer: number;
  mountedSlime?: boolean;
  mountedUfo?: boolean;
  buffs?: PlayerBuffs;
  spelunkerTimer?: number;
  recoilTimer?: number;
  recoilDuration?: number;
  aimAngle?: number;
  breath?: number;
  maxBreath?: number;
  drownTimer?: number;
  shimmerPermaBuffs?: ShimmerPermaBuffs;
  equippedVanityArmor?: ItemId | null;
  sleeping?: boolean;
  bedTileX?: number;
  bedTileY?: number;
  // v2.19.0 traversal & feel
  onRope?: boolean;
  inMinecart?: boolean;
  minecartSpeed?: number;
  dashTimer?: number;
  dashCooldown?: number;
  dashDir?: 1 | -1;
  lastTapDir?: 1 | -1;
  lastTapTimer?: number;
  fallStartY?: number;
  shiftAutoToolSlot?: number | null;
  /** v2.23.0 Moon Bite debuff remaining seconds (blocks lifesteal & regen). */
  moonBiteTimer?: number;
  /** v2.26.0 4 dedicated coin slots (copper / silver / gold / platinum). */
  coinSlots?: (InventorySlot | null)[];
  /** v2.26.0 5 dedicated equipment slots (mount, minecart, hook, pet, lightPet). */
  equipmentSlots?: PlayerEquipmentSlots;
  /** v2.26.0 5 dye slots for armor & accessories. */
  dyeSlots?: (ItemId | null)[];
  /** v2.26.0 3 swappable equipment loadouts (F1 / F2 / F3). */
  loadouts?: PlayerLoadoutSnapshot[];
  /** v2.26.0 active loadout index (0, 1, or 2). */
  activeLoadoutIndex?: 0 | 1 | 2;
  /** v2.26.0 personal portable storage banks (20 slots each). */
  piggyBankSlots?: (InventorySlot | null)[];
  safeSlots?: (InventorySlot | null)[];
  voidVaultSlots?: (InventorySlot | null)[];
  /** v2.26.0 active paint brush color (1..8). */
  selectedPaintColor?: PaintColorId;
  /** v2.27.0 inverted gravity state when Gravity Potion is active. */
  gravityInverted?: boolean;
  /** v2.27.0 Last Prism continuous beam charge time (seconds). */
  lastPrismCharge?: number;
  /** v2.31.0 independent character profile metadata & custom appearance. */
  characterId?: string;
  characterName?: string;
  characterDifficulty?: CharacterDifficulty;
  appearance?: PlayerAppearance;
  /** v2.33.0 20-frame walk cycle phase (0..19) & 6-node cape physics chain. */
  walkCycleFrame?: number;
  capeNodes?: CapeNode[];
}

export interface DropEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  itemId: ItemId;
  count: number;
  pickupDelay: number;
  life: number;
}

export type EnemyKind =
  | 'slime'
  | 'zombie'
  | 'eye_minion'
  | 'eater'
  | 'ice_slime'
  | 'antlion'
  | 'hornet'
  | 'blood_zombie'
  | 'goblin_warrior'
  | 'goblin_sorcerer'
  | 'martian_saucer'
  | 'harpy'
  // v1.4.0 Celestial Pillar minions
  | 'solar_corite'
  | 'vortex_hornet'
  | 'nebula_floater'
  | 'stardust_cell'
  // v1.8.0 Cavern Enemies
  | 'cave_bat'
  | 'skeleton'
  | 'undead_miner'
  // v1.9.0 Biome-Native Mobs (Snow, Desert, Jungle, Corruption, Mushroom, Underworld, Dungeon)
  | 'ice_bat'
  | 'snow_flinx'
  | 'vulture'
  | 'jungle_slime'
  | 'man_eater'
  | 'devourer'
  | 'spore_zombie'
  | 'hellbat'
  | 'fire_imp'
  | 'angry_bones'
  // v2.9.0 Underground Biome Mobs
  | 'antlion_charger'
  | 'dune_splicer'
  | 'ice_elemental'
  | 'jungle_bat'
  | 'spiked_jungle_slime'
  | 'corruptor'
  | 'clinger'
  // v2.10.0 expanded biome mob roster
  | 'antlion_swarmer'
  | 'tomb_crawler'
  | 'desert_spirit'
  | 'spiked_ice_slime'
  | 'undead_viking'
  | 'ice_tortoise'
  | 'snatcher'
  | 'moss_hornet'
  | 'giant_tortoise'
  | 'world_feeder'
  | 'cursed_hammer'
  | 'dark_caster'
  // v2.11.0 world events (Solar Eclipse, Pirate Invasion, Pumpkin Moon, Frost Moon)
  | 'vampire'
  | 'reaper'
  | 'mothron'
  | 'pirate_corsair'
  | 'pirate_captain'
  | 'scarecrow'
  | 'pumpking'
  | 'gingerbread_man'
  | 'ice_queen'
  // v2.12.0 Ocean biome mobs
  | 'crab'
  | 'pink_jellyfish'
  | 'shark'
  | 'sea_snail'
  // v2.16.0 Hallow biome mobs
  | 'pixie'
  | 'unicorn'
  | 'gastropod'
  | 'chaos_elemental'
  // v2.17.0 Jungle Temple guards
  | 'lihzahrd'
  | 'flying_snake'
  // v2.28.0 Hardmode Dungeon & Marble/Granite mini-biome enemies
  | 'paladin'
  | 'skeleton_sniper'
  | 'necromancer'
  | 'medusa'
  | 'granite_golem';

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  damage: number;
  facing: 1 | -1;
  onGround: boolean;
  aiTimer: number;
  invulnTimer: number;
  hitFlashTimer?: number;
  /** v2.20.0 Ichor arrow armor-shred timer; incoming damage ×1.25 while > 0. */
  ichorTimer?: number;
  /** v2.27.0 Summoner whip tag debuff (flat minion bonus dmg + crit bonus). */
  whipTagTimer?: number;
  whipTagBonusDamage?: number;
  whipTagCritBonus?: number;
}

export type NpcKind =
  | 'guide'
  | 'merchant'
  | 'old_man'
  | 'nurse'
  | 'demolitionist'
  | 'dryad'
  | 'arms_dealer'
  | 'goblin_tinkerer'
  | 'wizard'
  | 'mechanic'
  | 'angler'
  | 'witch_doctor'
  | 'steampunker'
  | 'dye_trader'
  | 'clothier'
  | 'tavernkeep';

export type ShopNpcKind =
  | 'merchant'
  | 'demolitionist'
  | 'dryad'
  | 'arms_dealer'
  | 'goblin_tinkerer'
  | 'wizard'
  | 'mechanic'
  | 'angler'
  | 'witch_doctor'
  | 'steampunker'
  | 'dye_trader'
  | 'clothier'
  | 'tavernkeep';

export interface NpcEntity {
  id: number;
  kind: NpcKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  onGround: boolean;
  homeX: number;
  homeY: number;
  homeHouseTx?: number;
  homeHouseTy?: number;
  aiTimer: number;
  attackCooldown: number;
  dialogueIndex: number;
  /** v2.26.0 true while the NPC is seated on a chair at night. */
  sitting?: boolean;
  chairTx?: number;
  chairTy?: number;
  /** v2.26.0 cached happiness price multiplier (0.75..1.5). */
  happinessMultiplier?: number;
  /** v2.33.0 active pixel emote bubble above NPC head. */
  emoteBubble?: NpcEmoteBubble | null;
  emoteCooldown?: number;
}

export interface BombEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuse: number;
  radius: number;
}

export type BossAIState = 'hover' | 'dash_prepare' | 'dashing' | 'enrage_transition';

export interface BossState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiState: BossAIState;
  aiTimer: number;
  dashTargetX: number;
  dashTargetY: number;
  dashCount: number;
  minionCooldown: number;
  invulnTimer: number;
  rotation: number;
  trail: { x: number; y: number; alpha: number }[];
  defeated: boolean;
  defeatedCount: number;
}

export interface WormSegment {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  rotation: number;
  invulnTimer: number;
}

export interface WormBossState {
  active: boolean;
  name: string;
  segments: WormSegment[];
  damage: number;
  aiTimer: number;
  targetX: number;
  targetY: number;
  defeated: boolean;
  defeatedCount: number;
}

export interface WallOfFleshState {
  active: boolean;
  name: string;
  x: number;
  direction: 1 | -1;
  speed: number;
  topY: number;
  bottomY: number;
  hp: number;
  maxHp: number;
  damage: number;
  laserTimer: number;
  invulnTimer: number;
  defeated: boolean;
  defeatedCount: number;
}

export type KingSlimeAIState =
  | 'idle'
  | 'hop'
  | 'big_jump'
  | 'teleport_out'
  | 'teleport_in';

export interface KingSlimeState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  onGround: boolean;
  aiState: KingSlimeAIState;
  aiTimer: number;
  hopCount: number;
  teleportTargetX: number;
  teleportTargetY: number;
  teleportAlpha: number;
  squashX: number;
  squashY: number;
  invulnTimer: number;
  lastSpawnThreshold: number;
  defeated: boolean;
  defeatedCount: number;
}

export interface SlimeRainState {
  active: boolean;
  timer: number;
  spawnTimer: number;
  kills: number;
  targetKills: number;
  bossSummoned: boolean;
  cooldown: number;
}

export type SkeletronAIState = 'hover' | 'spin' | 'enrage';

export interface SkeletronHandState {
  alive: boolean;
  side: -1 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackTimer: number;
  slapping: boolean;
  invulnTimer: number;
}

export interface SkeletronState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  defense: number;
  aiState: SkeletronAIState;
  aiTimer: number;
  rotation: number;
  invulnTimer: number;
  hands: [SkeletronHandState, SkeletronHandState];
  defeated: boolean;
  defeatedCount: number;
}

export interface TwinEyeState {
  id: 'retinazer' | 'spazmatism';
  name: string;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiState: 'hover' | 'dash_prepare' | 'dashing' | 'flame_breath';
  aiTimer: number;
  shootTimer: number;
  dashCount: number;
  dashTargetX: number;
  dashTargetY: number;
  rotation: number;
  invulnTimer: number;
}

export interface TwinsBossState {
  active: boolean;
  name: string;
  retinazer: TwinEyeState;
  spazmatism: TwinEyeState;
  defeated: boolean;
  defeatedCount: number;
}

export interface GrappleHookState {
  active: boolean;
  latched: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  maxLength: number;
}

export interface DestroyerSegment {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  laserCooldown: number;
  probeReleased: boolean;
}

export interface DestroyerProbe {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  shootTimer: number;
  invulnTimer: number;
}

export interface DestroyerBossState {
  active: boolean;
  name: string;
  hp: number;
  maxHp: number;
  damage: number;
  invulnTimer: number;
  aiTimer: number;
  segments: DestroyerSegment[];
  probes: DestroyerProbe[];
  defeated: boolean;
  defeatedCount: number;
}

export type PrimeLimbKind = 'saw' | 'vice' | 'laser' | 'cannon';

export interface PrimeLimbState {
  kind: PrimeLimbKind;
  name: string;
  alive: boolean;
  side: -1 | 1;
  tier: 0 | 1; // 0 upper, 1 lower
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  actionTimer: number;
  invulnTimer: number;
}

export interface SkeletronPrimeState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  defense: number;
  aiState: 'hover' | 'spin' | 'enrage';
  aiTimer: number;
  rotation: number;
  invulnTimer: number;
  limbs: PrimeLimbState[];
  defeated: boolean;
  defeatedCount: number;
}

export type MoonLordPartId = 'left_hand' | 'right_hand' | 'forehead' | 'core';

export interface MoonLordEyePart {
  id: MoonLordPartId;
  name: string;
  alive: boolean;
  open: boolean;
  openTimer: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  shootTimer: number;
  invulnTimer: number;
}

export interface MoonLordState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  coreExposed: boolean;
  rayState: 'idle' | 'telegraph' | 'firing';
  rayTimer: number;
  rayAngle: number;
  raySweepDir: 1 | -1;
  leftHand: MoonLordEyePart;
  rightHand: MoonLordEyePart;
  forehead: MoonLordEyePart;
  core: MoonLordEyePart;
  defeated: boolean;
  defeatedCount: number;
}

export type QueenBeeAIState = 'hover_bees' | 'charge_prepare' | 'charging';

export interface QueenBeeState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  facing: 1 | -1;
  enraged: boolean;
  aiState: QueenBeeAIState;
  aiTimer: number;
  chargeCount: number;
  chargeDir: 1 | -1;
  shootTimer: number;
  wingPhase: number;
  invulnTimer: number;
  trail: { x: number; y: number; alpha: number }[];
  defeated: boolean;
  defeatedCount: number;
}

export interface PlanteraHookState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  reanchorTimer: number;
}

export interface PlanteraTentacleState {
  x: number;
  y: number;
  angle: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  radius: number;
  invulnTimer: number;
}

export interface PlanteraState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiTimer: number;
  shootTimer: number;
  thornTimer: number;
  rotation: number;
  jawOpen: number;
  invulnTimer: number;
  hooks: PlanteraHookState[];
  tentacles: PlanteraTentacleState[];
  /** v2.23.0 true while Plantera has left the jungle. */
  enraged?: boolean;
  defeated: boolean;
  defeatedCount: number;
}

export type ExtraBossKind =
  | 'queen_slime'
  | 'golem'
  | 'duke_fishron'
  | 'empress_of_light';

export interface QueenSlimeState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiState: 'bounce' | 'slam' | 'hover' | 'dive';
  aiTimer: number;
  attackTimer: number;
  wingPhase: number;
  squashX: number;
  squashY: number;
  invulnTimer: number;
  defeated: boolean;
  defeatedCount: number;
}

export interface GolemFistState {
  side: -1 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  punching: boolean;
  punchTimer: number;
}

export interface GolemState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  headDetached: boolean;
  headX: number;
  headY: number;
  headVx: number;
  headVy: number;
  fists: [GolemFistState, GolemFistState];
  aiTimer: number;
  laserTimer: number;
  jumpTimer: number;
  invulnTimer: number;
  defeated: boolean;
  defeatedCount: number;
}

export interface SharknadoState {
  x: number;
  y: number;
  life: number;
  spawnTimer: number;
}

export interface DukeFishronState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2 | 3;
  aiState: 'dash' | 'bubbles' | 'tornado' | 'teleport';
  aiTimer: number;
  dashCount: number;
  facing: 1 | -1;
  wingPhase: number;
  invulnTimer: number;
  trail: Array<{ x: number; y: number; alpha: number }>;
  sharknadoes: SharknadoState[];
  defeated: boolean;
  defeatedCount: number;
}

export interface EmpressOfLightState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  daytimeEnraged: boolean;
  aiState: 'bolts' | 'dash' | 'rainbow' | 'lance';
  aiTimer: number;
  attackStep: number;
  wingPhase: number;
  huePhase: number;
  invulnTimer: number;
  trail: Array<{ x: number; y: number; alpha: number; hue: number }>;
  defeated: boolean;
  defeatedCount: number;
}

/** v2.22.0 one orbiting Creeper eye of the Brain of Cthulhu. */
export interface BrainCreeperEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** Orbit angle around the brain in radians. */
  angle: number;
  orbitRadius: number;
  alive: boolean;
  invulnTimer: number;
}

export interface BrainIllusion {
  x: number;
  y: number;
  alpha: number;
}

export interface BrainOfCthulhuState {
  active: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: 1 | 2;
  aiTimer: number;
  teleportTimer: number;
  dashTimer: number;
  shootTimer: number;
  invulnTimer: number;
  /** 12 orbiting Creepers; the phase-1 shield drops when every one is dead. */
  creepers: BrainCreeperEntity[];
  illusions: BrainIllusion[];
  trail: Array<{ x: number; y: number; alpha: number }>;
  defeated: boolean;
  defeatedCount: number;
}

export type ProjectileKind =
  | 'arrow'
  | 'fireball'
  | 'star'
  | 'hell_arrow'
  | 'flesh_laser'
  | 'cursed_flame'
  | 'twin_laser'
  | 'excalibur_beam'
  | 'terra_beam'
  | 'prime_bomb'
  | 'phantasmal_sphere'
  | 'phantasmal_bolt'
  | 'zenith_blade'
  | 'bee_stinger'
  | 'homing_bee'
  | 'plantera_seed'
  | 'thorn_ball'
  | 'seedler_nut'
  | 'seedler_shard'
  | 'spore_orb'
  | 'ice_bolt'
  | 'chaos_ball'
  | 'martian_laser'
  | 'vampire_knife'
  | 'shadowflame_dagger'
  | 'influx_beam'
  | 'minion_laser'
  | 'starfury_star'
  | 'harpy_feather'
  // v1.4.0 Lunar Event projectiles
  | 'solar_flare'
  | 'vortex_bullet'
  | 'vortex_rocket'
  | 'nebula_orb'
  | 'celestial_bolt'
  | 'gem_bolt'
  // v2.9.0 Cursed Flames Tome projectile
  | 'cursed_fireball'
  // v2.13.0 Extra Bosses & weapon projectiles
  | 'queen_gel'
  | 'golem_laser'
  | 'fishron_bubble'
  | 'sharkron'
  | 'prismatic_bolt'
  | 'ethereal_lance'
  | 'typhoon_blade'
  | 'nightglow_bolt'
  | 'enchanted_dagger'
  // v2.15.0 Dart trap projectile
  | 'poison_dart'
  // v2.16.0 Hallow magic projectiles
  | 'crystal_shard_bolt'
  | 'rainbow_bolt'
  // v2.20.0 special ammo projectiles
  | 'jester_arrow'
  | 'ichor_arrow'
  | 'musket_ball'
  | 'chlorophyte_bullet';

export interface ProjectileEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayer: boolean;
  life: number;
  kind?: ProjectileKind;
  homing?: boolean;
  color?: string;
  pierceLeft?: number;
  appliesIchor?: boolean;
  ammoItemId?: ItemId;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag?: number;
  emitsLight?: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  vx?: number;
  gravity?: number;
  isCrit?: boolean;
  scale?: number;
}

export interface GameTime {
  dayTime: number; // 0..1 (0.0-0.6 day, 0.6-1.0 night)
  dayCount: number;
  ambientLight: number; // 0.14..1.0
}

export interface CameraState {
  x: number;
  y: number;
  width: number;
  height: number;
  shakeTimer: number;
  shakeIntensity: number;
}

export interface FishingBobberState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inWater: boolean;
  biteTimer: number;
  biting: boolean;
  biteWindow: number;
  bobPhase: number;
}

export type BiomeId =
  | 'forest'
  | 'snow'
  | 'desert'
  | 'jungle'
  | 'corruption'
  | 'dungeon'
  | 'underworld'
  | 'underground_desert'
  | 'underground_snow'
  | 'underground_jungle'
  | 'underground_corruption'
  | 'ocean'
  | 'hallow'
  | 'underground_hallow'
  // v2.17.0 Landmark biomes
  | 'jungle_temple'
  | 'aether'
  // v2.22.0 Crimson variant of the corruption biome.
  | 'crimson';

export type WeatherKind =
  | 'clear'
  | 'rain'
  | 'blizzard'
  | 'sandstorm'
  | 'windy_day'
  | 'thunderstorm';

export interface WeatherState {
  kind: WeatherKind;
  intensity: number; // 0..1
  windSpeed: number; // -1..1
  timer: number;
  nextChangeTimer: number;
  lightningFlash: number; // 0..1 brief flash during heavy rain
}

export type InvasionKind =
  | 'blood_moon'
  | 'goblin_army'
  | 'martian_madness'
  | 'solar_eclipse'
  | 'pirate_invasion'
  | 'pumpkin_moon'
  | 'frost_moon';

export interface InvasionState {
  active: boolean;
  kind: InvasionKind | null;
  kills: number;
  targetKills: number;
  spawnTimer: number;
  clearedCounts: Record<InvasionKind, number>;
}

export type MinionKind = 'baby_slime' | 'mini_twins' | 'stardust_dragon';

export interface MinionEntity {
  id: number;
  kind: MinionKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  damage: number;
  facing: 1 | -1;
  onGround: boolean;
  attackCooldown: number;
  animTimer: number;
  trail?: Array<{ x: number; y: number }>;
}

export type PylonBiome = 'forest' | 'snow' | 'desert' | 'jungle';

export interface PylonNode {
  biome: PylonBiome;
  tx: number;
  ty: number;
  name: string;
}

export type PillarKind = 'solar' | 'vortex' | 'nebula' | 'stardust';

export interface PillarEntity {
  kind: PillarKind;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shieldKills: number;
  shieldTarget: number;
  shieldBroken: boolean;
  alive: boolean;
  invulnTimer: number;
  spawnTimer: number;
  pulseTimer: number;
}

export interface LunarEventState {
  active: boolean;
  pillars: PillarEntity[];
  clearedCount: number;
}

export interface ChunkStreamingStats {
  chunkSize: number;
  chunksX: number;
  chunksY: number;
  totalChunks: number;
  loadedChunks: number;
  visibleChunks: number;
  dirtyChunks: number;
  evictedTotal: number;
}

export type SlashElement = 'fire' | 'shadow' | 'terra' | 'hallowed';

export interface SlashArcEffect {
  x: number;
  y: number;
  facing: 1 | -1;
  radius: number;
  element: SlashElement;
  age: number;
  maxAge: number;
  aimAngle: number;
}

// v2.18.0 Signature Weapons (yo-yos, boomerangs, flails) & chest flight effects
export type SignatureWeaponKind = 'yoyo' | 'boomerang' | 'flail';

export interface ActiveYoyoEntity {
  id: number;
  itemId: ItemId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  maxReach: number;
  life: number;
  maxLife: number;
  returning: boolean;
  damage: number;
  critChance: number;
  spinAngle: number;
  hitCooldown: number;
  boltTimer: number;
}

export interface ActiveBoomerangEntity {
  id: number;
  itemId: ItemId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  originX: number;
  originY: number;
  maxRange: number;
  returning: boolean;
  damage: number;
  critChance: number;
  spinAngle: number;
  life: number;
  piercing: boolean;
  hitCooldown: number;
}

export type FlailPhase = 'spinning' | 'launched' | 'retracting';

export interface ActiveFlailEntity {
  id: number;
  itemId: ItemId;
  phase: FlailPhase;
  x: number;
  y: number;
  vx: number;
  vy: number;
  orbitAngle: number;
  maxRange: number;
  damage: number;
  critChance: number;
  life: number;
  bounces: number;
  hitCooldown: number;
}

export interface ChestFlightEffect {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  age: number;
  maxAge: number;
}

export interface GameState {
  world: WorldData;
  player: PlayerState;
  drops: DropEntity[];
  enemies: EnemyEntity[];
  npcs?: NpcEntity[];
  bombs?: BombEntity[];
  boss: BossState;
  wormBoss?: WormBossState;
  wallBoss?: WallOfFleshState;
  kingSlime?: KingSlimeState;
  slimeRain?: SlimeRainState;
  skeletron?: SkeletronState;
  twinsBoss?: TwinsBossState;
  destroyerBoss?: DestroyerBossState;
  skeletronPrime?: SkeletronPrimeState;
  moonLord?: MoonLordState;
  queenBee?: QueenBeeState;
  plantera?: PlanteraState;
  queenSlime?: QueenSlimeState;
  golem?: GolemState;
  dukeFishron?: DukeFishronState;
  empressOfLight?: EmpressOfLightState;
  brainBoss?: BrainOfCthulhuState;
  brainDefeated?: boolean;
  grapple?: GrappleHookState | null;
  projectiles: ProjectileEntity[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  time: GameTime;
  camera: CameraState;
  inventoryOpen: boolean;
  checklistOpen?: boolean;
  shopOpen?: boolean;
  activeShopNpc?: ShopNpcKind;
  openStorageChest?: { tx: number; ty: number } | null;
  activeDialogue?: { npcName: string; text: string } | null;
  victoryShown: boolean;
  wormVictoryShown?: boolean;
  wallVictoryShown?: boolean;
  kingSlimeVictoryShown?: boolean;
  skeletronVictoryShown?: boolean;
  twinsVictoryShown?: boolean;
  destroyerVictoryShown?: boolean;
  primeVictoryShown?: boolean;
  moonLordVictoryShown?: boolean;
  queenBeeVictoryShown?: boolean;
  planteraVictoryShown?: boolean;
  dungeonGuardianCooldown?: number;
  hardmodeUnlocked?: boolean;
  hardmodeOresBlessed?: boolean;
  nextEntityId: number;
  statusMessage: string;
  statusMessageTimer: number;
  fishingBobber?: FishingBobberState | null;
  weather?: WeatherState;
  invasion?: InvasionState;
  minions?: MinionEntity[];
  pylons?: PylonNode[];
  pylonOpen?: boolean;
  expertMode?: boolean;
  treasureBagsOpened?: number;
  lunarEvent?: LunarEventState;
  chunkStats?: ChunkStreamingStats;
  slashArcs?: SlashArcEffect[];
  fallingSands?: FallingSandEntity[];
  rollingBoulders?: RollingBoulderEntity[];
  smartCursorEnabled?: boolean;
  worldMapOpen?: boolean;
  activeYoyo?: ActiveYoyoEntity | null;
  activeBoomerangs?: ActiveBoomerangEntity[];
  activeFlail?: ActiveFlailEntity | null;
  chestFlights?: ChestFlightEffect[];
  /** v2.21.0 bound underground NPC kinds that have already been freed. */
  rescuedBoundNpcs?: string[];
  /** v2.23.0 the angler's current daily fish request. */
  anglerQuest?: AnglerQuestState;
  /** v2.23.0 lifetime number of completed angler quests. */
  anglerQuestsCompleted?: number;
  /** v2.26.0 cumulative kills per enemy kind (every 50 awards a banner). */
  enemyKillCounts?: Partial<Record<EnemyKind, number>>;
  /** v2.26.0 active portable storage bank open in UI. */
  openPersonalBank?: 'piggy_bank' | 'safe' | 'void_vault' | null;
  /** v2.26.0 item currently placed in Guide's material crafting lookup slot. */
  guideLookupItem?: ItemId | null;
  /** v2.27.0 summoner sentries & right-click minion focus target enemy ID. */
  sentries?: SentryEntity[];
  minionFocusTargetId?: number | null;
  /** v2.27.0 active event bosses (Deerclops, Betsy, Pumpking, Ice Queen, etc.). */
  eventBosses?: EventBossEntity[];
  defeatedEventBosses?: Partial<Record<EventBossKind, number>>;
  /** v2.27.0 Old One's Army tower-defense event state. */
  oldOnesArmy?: OldOnesArmyState;
  /** v2.28.0 opened biome chests, living critters & truffle arrival flag. */
  openedBiomeChests?: Partial<Record<BiomeChestKind, boolean>>;
  critters?: CritterEntity[];
  truffleArrived?: boolean;
  /** v2.29.0 active pixel gore fragments from slain mobs & bosses. */
  gorePieces?: GorePiece[];
  /** v2.30.0 unlocked achievement IDs & active popup toasts. */
  unlockedAchievements?: string[];
  achievementToasts?: AchievementToast[];
  /** v2.31.0 active world profile metadata. */
  worldProfileId?: string;
  worldName?: string;
  worldSize?: WorldSizeKind;
  worldDifficulty?: WorldDifficultyKind;
  specialSeed?: SpecialWorldSeedKind;
}
