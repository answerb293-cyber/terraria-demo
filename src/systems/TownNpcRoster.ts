import { PLAYER_BASE_MAX_MANA, TILE_SIZE } from '../constants';
import type {
  EnemyEntity,
  GameState,
  NpcEntity,
  ProjectileEntity,
  ShopNpcKind,
  ShopOffer,
} from '../types';
import type { CombatCallbacks } from './CombatSystem';
import {
  NPC_CONDITION_HINTS,
  checkNpcPersonalCondition,
  findVacantHouse,
  type ValidHouse,
} from './HousingSystem';
import { addItem, removeItem } from './InventorySystem';
import {
  ensureDailyAnglerQuest,
  turnInAnglerQuest,
} from './FishingAndHerbSystem';

export type RosterNpcKind =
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

const ROSTER_NPC_KINDS: readonly RosterNpcKind[] = [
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

const ROSTER_KIND_SET: ReadonlySet<string> = new Set(ROSTER_NPC_KINDS);

export function isRosterNpcKind(kind: string): kind is RosterNpcKind {
  return ROSTER_KIND_SET.has(kind);
}

const NPC_WIDTH = 12;
const NPC_HEIGHT = 28;
const COMBAT_RANGE = 260;

export const ROSTER_SHOP_OFFERS: Record<RosterNpcKind, ShopOffer[]> = {
  arms_dealer: [
    {
      id: 'arms_arrows_pack',
      itemId: 'arrow',
      count: 99,
      price: 35,
      description: '军火商特供弹药箱：木箭 ×99',
    },
    {
      id: 'arms_demonite_bow',
      itemId: 'demonite_bow',
      count: 1,
      price: 140,
      description: '暗影腐蚀强弓：高弹速远程主力',
    },
    {
      id: 'arms_molten_bow',
      itemId: 'molten_bow',
      count: 1,
      price: 240,
      description: '地狱烈焰弓：附带爆裂火箭效果',
    },
    {
      id: 'arms_bombs',
      itemId: 'bomb',
      count: 10,
      price: 45,
      description: '军火黑市爆破炸弹 ×10',
    },
    {
      id: 'arms_potions',
      itemId: 'healing_potion',
      count: 3,
      price: 35,
      description: '战地急救治疗药水 ×3',
    },
    {
      id: 'arms_blood_tear',
      itemId: 'blood_tear',
      count: 1,
      price: 80,
      description: '血泪：召唤「血月」猩红之夜入侵事件',
    },
  ],
  goblin_tinkerer: [
    {
      id: 'goblin_hermes_boots',
      itemId: 'hermes_boots',
      count: 1,
      price: 110,
      description: '赫尔墨斯之靴：大幅提升奔跑速度',
    },
    {
      id: 'goblin_cloud_bottle',
      itemId: 'cloud_bottle',
      count: 1,
      price: 100,
      description: '云朵瓶：解锁空中二段跳',
    },
    {
      id: 'goblin_grappling_hook',
      itemId: 'grappling_hook',
      count: 1,
      price: 115,
      description: '精钢抓钩：按 F 键勾墙飞荡',
    },
    {
      id: 'goblin_magic_mirror',
      itemId: 'magic_mirror',
      count: 1,
      price: 95,
      description: '魔镜：瞬间传送回出生点',
    },
    {
      id: 'goblin_regen_band',
      itemId: 'regen_band',
      count: 1,
      price: 120,
      description: '再生手环：持续缓慢回复生命值',
    },
    {
      id: 'goblin_cobalt_shield',
      itemId: 'cobalt_shield',
      count: 1,
      price: 160,
      description: '钴护盾：防御 +2 且免疫击退',
    },
    {
      id: 'goblin_war_standard',
      itemId: 'goblin_standard',
      count: 1,
      price: 90,
      description: '哥布林战旗：召唤「哥布林军团」入侵事件',
    },
  ],
  wizard: [
    {
      id: 'wizard_spark_wand',
      itemId: 'spark_wand',
      count: 1,
      price: 85,
      description: '火花魔杖：发射灼热魔法火球',
    },
    {
      id: 'wizard_star_staff',
      itemId: 'star_staff',
      count: 1,
      price: 165,
      description: '星辰法杖：释放自动追踪星芒弹',
    },
    {
      id: 'wizard_soul_flight',
      itemId: 'soul_of_flight',
      count: 5,
      price: 120,
      description: '飞翔之魂 ×5：锻造翅膀与机械魔眼',
    },
    {
      id: 'wizard_soul_might',
      itemId: 'soul_of_might',
      count: 3,
      price: 150,
      description: '力量之魂 ×3：终局神器核心精魄',
    },
    {
      id: 'wizard_soul_fright',
      itemId: 'soul_of_fright',
      count: 3,
      price: 150,
      description: '恐惧之魂 ×3：终局神器核心精魄',
    },
    {
      id: 'wizard_optic_staff',
      itemId: 'optic_staff',
      count: 1,
      price: 220,
      description: '魔眼法杖：召唤双子小魔眼持续发射激光',
    },
    {
      id: 'wizard_stardust_dragon_staff',
      itemId: 'stardust_dragon_staff',
      count: 1,
      price: 420,
      description: '星尘之龙法杖：召唤终局星尘之龙随从',
    },
    {
      id: 'wizard_cultist_medallion',
      itemId: 'cultist_medallion',
      count: 1,
      price: 280,
      description: '召唤天界四柱月亮事件，掉落四职业终极神器！',
    },
  ],
  mechanic: [
    {
      id: 'mech_eye',
      itemId: 'mechanical_eye',
      count: 1,
      price: 140,
      description: '机械魔眼：夜晚召唤 Boss「双子魔眼」',
    },
    {
      id: 'mech_worm',
      itemId: 'mechanical_worm',
      count: 1,
      price: 140,
      description: '机械蠕虫：夜晚召唤 Boss「毁灭者」',
    },
    {
      id: 'mech_skull',
      itemId: 'mechanical_skull',
      count: 1,
      price: 140,
      description: '机械骷髅头：夜晚召唤 Boss「机械骷髅王」',
    },
    {
      id: 'mech_chests',
      itemId: 'storage_chest',
      count: 2,
      price: 50,
      description: '储物木箱 ×2：扩展营地收纳仓库',
    },
    {
      id: 'mech_torches',
      itemId: 'torch',
      count: 50,
      price: 25,
      description: '工程照明火把大捆 ×50',
    },
    // v2.22.0 wiring & mechanisms.
    {
      id: 'mech_wrench',
      itemId: 'wrench',
      count: 1,
      price: 60,
      description: '红扳手：左键铺设红电线并高亮显示整张电路',
    },
    {
      id: 'mech_wire_cutter',
      itemId: 'wire_cutter',
      count: 1,
      price: 55,
      description: '钢丝钳：拆除红电线并返还 1 根电线',
    },
    {
      id: 'mech_wire',
      itemId: 'wire',
      count: 50,
      price: 20,
      description: '红电线 ×50：连接拉杆、雕像与传送机',
    },
    {
      id: 'mech_lever',
      itemId: 'lever',
      count: 1,
      price: 30,
      description: '拉杆开关：手动触发相连电路',
    },
    {
      id: 'mech_teleporter',
      itemId: 'teleporter',
      count: 1,
      price: 150,
      description: '传送机：两台同网传送机可瞬间双向传送',
    },
    {
      id: 'mech_slime_statue',
      itemId: 'slime_statue',
      count: 1,
      price: 80,
      description: '史莱姆雕像：通电后刷新绿色史莱姆',
    },
    {
      id: 'mech_heart_statue',
      itemId: 'heart_statue',
      count: 1,
      price: 90,
      description: '爱心雕像：通电后立即回复 20 点生命',
    },
  ],
  angler: [
    {
      id: 'angler_rod',
      itemId: 'fishing_rod',
      count: 1,
      price: 45,
      description: '木制钓竿：前往水域垂钓稀有宝匣',
    },
    {
      id: 'angler_crates',
      itemId: 'wooden_crate',
      count: 2,
      price: 70,
      description: '神秘木匣 ×2：点击开启随机矿石与珍宝',
    },
    {
      id: 'angler_iron_crate',
      itemId: 'iron_crate',
      count: 1,
      price: 110,
      description: '铁匣：开启后获得矿锭、药水、金币，有机会开出稀有饰品',
    },
    {
      id: 'angler_worm_bait',
      itemId: 'worm_bait',
      count: 2,
      price: 80,
      description: '蠕虫诱饵 ×2：腐化之地召唤噬地巨虫',
    },
    {
      id: 'angler_slime_crown',
      itemId: 'slime_crown',
      count: 1,
      price: 75,
      description: '凝胶皇冠：召唤 Boss「史莱姆王」',
    },
  ],
  witch_doctor: [
    {
      id: 'wd_bee_gun',
      itemId: 'bee_gun',
      count: 1,
      price: 180,
      description: '蜂枪：连发 3 只自动追踪小蜜蜂',
    },
    {
      id: 'wd_honey_comb',
      itemId: 'honey_comb',
      count: 1,
      price: 150,
      description: '蜂巢饰品：受伤自动释放蜂群反击',
    },
    {
      id: 'wd_abeemination',
      itemId: 'abeemination',
      count: 1,
      price: 55,
      description: '憎恶之蜂：召唤丛林 Boss「蜂后」',
    },
    {
      id: 'wd_angel_wings',
      itemId: 'angel_wings',
      count: 1,
      price: 260,
      description: '天使之翼：长按空格自由翱翔天际',
    },
    {
      id: 'wd_spore_sac',
      itemId: 'spore_sac',
      count: 1,
      price: 280,
      description: '孢子囊饰品：持续生成追踪爆裂毒孢子',
    },
    {
      id: 'wd_pygmy_necklace',
      itemId: 'pygmy_necklace',
      count: 1,
      price: 150,
      description: '矮人项链：最大随从上限 +1，召唤流核心饰品',
    },
    {
      id: 'wd_jungle_pylon',
      itemId: 'jungle_pylon',
      count: 1,
      price: 120,
      description: '丛林晶塔：放置后可加入晶塔网络快速传送',
    },
  ],
  steampunker: [
    {
      id: 'steam_hallowed_bar',
      itemId: 'hallowed_bar',
      count: 5,
      price: 180,
      description: '神圣锭 ×5：锻造神圣套与泰拉刃',
    },
    {
      id: 'steam_mythril',
      itemId: 'mythril_ore',
      count: 10,
      price: 110,
      description: '秘银矿石 ×10：困难模式翡翠矿材',
    },
    {
      id: 'steam_adamantite',
      itemId: 'adamantite_ore',
      count: 10,
      price: 140,
      description: '精金矿石 ×10：困难模式绯红重矿',
    },
    {
      id: 'steam_solar_wings',
      itemId: 'solar_wings',
      count: 1,
      price: 420,
      description: '日耀之翼：3.2 秒超长烈焰极速神翼',
    },
    {
      id: 'steam_celestial_sigil',
      itemId: 'celestial_sigil',
      count: 1,
      price: 260,
      description: '天界符：召唤最终古神「月亮领主」',
    },
    {
      id: 'steam_martian_beacon',
      itemId: 'martian_beacon',
      count: 1,
      price: 180,
      description: '火星探测器信标：召唤「火星暴乱」外星舰队入侵',
    },
    {
      id: 'steam_forest_pylon',
      itemId: 'forest_pylon',
      count: 1,
      price: 100,
      description: '森林晶塔：放置后可加入晶塔网络快速传送',
    },
    {
      id: 'steam_snow_pylon',
      itemId: 'snow_pylon',
      count: 1,
      price: 120,
      description: '雪原晶塔：放置后可加入晶塔网络快速传送',
    },
    // v2.21.0 Clentaminator and its four biome solutions.
    {
      id: 'steam_clentaminator',
      itemId: 'clentaminator',
      count: 1,
      price: 320,
      description: '环境改造枪：喷射溶液瞬间净化或改造大片地形生态',
    },
    {
      id: 'steam_green_solution',
      itemId: 'green_solution',
      count: 25,
      price: 30,
      description: '绿溶液 ×25：净化腐化/神圣，回归纯净森林',
    },
    {
      id: 'steam_blue_solution',
      itemId: 'blue_solution',
      count: 25,
      price: 30,
      description: '蓝溶液 ×25：将地形转化为神圣之地',
    },
    {
      id: 'steam_purple_solution',
      itemId: 'purple_solution',
      count: 25,
      price: 30,
      description: '紫溶液 ×25：将地形转化为腐化之地',
    },
  ],
  dye_trader: [
    {
      id: 'dye_slime_saddle',
      itemId: 'slime_saddle',
      count: 1,
      price: 150,
      description: '史莱姆鞍：按 R 骑乘弹跳踩踏坐骑',
    },
    {
      id: 'dye_royal_gel',
      itemId: 'royal_gel',
      count: 1,
      price: 120,
      description: '皇家凝胶饰品：让所有史莱姆转为友好',
    },
    {
      id: 'dye_wood_wall',
      itemId: 'wood_wall',
      count: 50,
      price: 25,
      description: '装饰背景木墙 ×50：快速搭建安全屋',
    },
    {
      id: 'dye_dungeon_brick',
      itemId: 'dungeon_brick',
      count: 30,
      price: 60,
      description: '复古地牢石砖 ×30：打造城堡据点',
    },
    {
      id: 'dye_obsidian_brick',
      itemId: 'obsidian_brick',
      count: 30,
      price: 60,
      description: '深紫黑曜石砖 ×30：地狱风精致建材',
    },
    {
      id: 'dye_desert_pylon',
      itemId: 'desert_pylon',
      count: 1,
      price: 120,
      description: '沙漠晶塔：放置后可加入晶塔网络快速传送',
    },
    {
      id: 'dye_slime_staff',
      itemId: 'slime_staff',
      count: 1,
      price: 85,
      description: '史莱姆法杖：召唤史莱姆宝宝随从自动扑咬敌人',
    },
  ],
  clothier: [
    {
      id: 'cloth_copper_armor',
      itemId: 'copper_armor',
      count: 1,
      price: 40,
      description: '铜质护甲：入门基础防御装备',
    },
    {
      id: 'cloth_iron_armor',
      itemId: 'iron_armor',
      count: 1,
      price: 75,
      description: '铁质护甲：稳健的地下探险套装',
    },
    {
      id: 'cloth_demonite_armor',
      itemId: 'demonite_armor',
      count: 1,
      price: 140,
      description: '魔矿护甲：腐化紫光重甲',
    },
    {
      id: 'cloth_molten_armor',
      itemId: 'molten_armor',
      count: 1,
      price: 220,
      description: '熔岩护甲：肉前最强炽炎战甲',
    },
    {
      id: 'cloth_adamantite_armor',
      itemId: 'adamantite_armor',
      count: 1,
      price: 300,
      description: '精金护甲：提供高达 26 点防御',
    },
    {
      id: 'cloth_hallowed_armor',
      itemId: 'hallowed_armor',
      count: 1,
      price: 380,
      description: '神圣护甲（防御 +32）：每 15 秒神圣庇护格挡',
    },
  ],
  tavernkeep: [
    {
      id: 'tavern_potions',
      itemId: 'healing_potion',
      count: 5,
      price: 50,
      description: '酒馆特酿治疗药水 ×5',
    },
    {
      id: 'tavern_iron_sword',
      itemId: 'iron_sword',
      count: 1,
      price: 65,
      description: '精锻铁剑：可靠的前期近战武器',
    },
    {
      id: 'tavern_muramasa',
      itemId: 'muramasa',
      count: 1,
      price: 160,
      description: '村正妖刀：地牢高速蔚蓝斩击名刀',
    },
    {
      id: 'tavern_excalibur',
      itemId: 'excalibur',
      count: 1,
      price: 260,
      description: '断钢圣剑：挥舞释放璀璨圣光剑气',
    },
    {
      id: 'tavern_terra_blade',
      itemId: 'terra_blade',
      count: 1,
      price: 420,
      description: '泰拉刃：释放巨大翡翠剑气波的传说圣剑',
    },
    {
      id: 'tavern_ironskin_potion',
      itemId: 'ironskin_potion',
      count: 1,
      price: 25,
      description: '铁皮药水：180 秒内防御力 +8',
    },
    {
      id: 'tavern_swiftness_potion',
      itemId: 'swiftness_potion',
      count: 1,
      price: 25,
      description: '敏捷药水：180 秒内移动速度 +25%',
    },
    {
      id: 'tavern_regen_potion',
      itemId: 'regen_potion',
      count: 1,
      price: 30,
      description: '再生药水：180 秒内大幅提升生命再生',
    },
    {
      id: 'tavern_campfire',
      itemId: 'campfire',
      count: 1,
      price: 20,
      description: '便携篝火：照亮营地并提供温馨之火回血',
    },
  ],
};

const ROSTER_SHOP_TITLES: Record<RosterNpcKind, { title: string; subtitle: string }> = {
  arms_dealer: { title: '军火商黑市 · ARMS DEALER', subtitle: 'RANGED & AMMO' },
  goblin_tinkerer: { title: '哥布林工坊 · GOBLIN TINKERER', subtitle: 'ACCESSORIES & MOBILITY' },
  wizard: { title: '奥术魔塔 · WIZARD', subtitle: 'MAGIC & SOULS' },
  mechanic: { title: '机械工坊 · MECHANIC', subtitle: 'MECH SUMMONS & TOOLS' },
  angler: { title: '渔夫补给摊 · ANGLER', subtitle: 'FISHING & CRATES' },
  witch_doctor: { title: '巫医图腾铺 · WITCH DOCTOR', subtitle: 'JUNGLE & WINGS' },
  steampunker: { title: '蒸汽飞艇站 · STEAMPUNKER', subtitle: 'ENDGAME METALS & GEAR' },
  dye_trader: { title: '异域染色集市 · DYE TRADER', subtitle: 'MOUNTS & BUILDING' },
  clothier: { title: '裁缝护甲铺 · CLOTHIER', subtitle: 'ARMOR COLLECTION' },
  tavernkeep: { title: '冒险者酒馆 · TAVERNKEEP', subtitle: 'ALE & LEGENDARY BLADES' },
};

interface RosterArrivalSpec {
  kind: RosterNpcKind;
  name: string;
  offsetX: number;
  facing: 1 | -1;
  announce: string;
}

const ROSTER_ARRIVAL_SPECS: readonly RosterArrivalSpec[] = [
  {
    kind: 'arms_dealer',
    name: '军火商',
    offsetX: -124,
    facing: 1,
    announce: '军火商已抵达营地！点击他采购远程强弓与弹药，他还会开火驱逐怪物！',
  },
  {
    kind: 'goblin_tinkerer',
    name: '哥布林工匠',
    offsetX: 112,
    facing: -1,
    announce: '哥布林工匠已入住营地！点击他购买风靴、云朵瓶、抓钩与钴护盾！',
  },
  {
    kind: 'wizard',
    name: '巫师',
    offsetX: -162,
    facing: 1,
    announce: '巫师已降临营地！点击他瞬间回满魔力并选购法杖与精魄！',
  },
  {
    kind: 'mechanic',
    name: '机械师',
    offsetX: 148,
    facing: -1,
    announce: '机械师已摆脱地牢抵达营地！点击她采购机械三王召唤物与工程设施！',
  },
  {
    kind: 'angler',
    name: '渔夫',
    offsetX: -200,
    facing: 1,
    announce: '渔夫已来到营地！带着鲈鱼找他可兑换 45 金币与木匣悬赏！',
  },
  {
    kind: 'witch_doctor',
    name: '巫医',
    offsetX: 184,
    facing: -1,
    announce: '巫医已从丛林抵达营地！点击他购买蜂枪、蜂巢、翅膀与孢子囊！',
  },
  {
    kind: 'steampunker',
    name: '蒸汽朋克人',
    offsetX: -238,
    facing: 1,
    announce: '蒸汽朋克人乘飞艇抵达营地！点击她采购神圣锭、日耀之翼与天界符！',
  },
  {
    kind: 'dye_trader',
    name: '染料商',
    offsetX: 220,
    facing: -1,
    announce: '染料商已光临营地！点击他体验彩虹祝福并选购坐骑与特色建材！',
  },
  {
    kind: 'clothier',
    name: '服装商',
    offsetX: -274,
    facing: 1,
    announce: '解脱诅咒的服装商已入驻营地！点击他选购从铜甲到神圣护甲的全系列战甲！',
  },
  {
    kind: 'tavernkeep',
    name: '酒馆老板',
    offsetX: 256,
    facing: -1,
    announce: '酒馆老板在营地开张了！点击他畅饮麦芽酒回血并挑选传奇名剑！',
  },
];

export function getRosterShopOffers(kind: ShopNpcKind | undefined): ShopOffer[] | null {
  if (!kind || !isRosterNpcKind(kind)) {
    return null;
  }
  return ROSTER_SHOP_OFFERS[kind];
}

export function getRosterShopTitle(
  kind: ShopNpcKind | undefined,
): { title: string; subtitle: string } | null {
  if (!kind || !isRosterNpcKind(kind)) {
    return null;
  }
  return ROSTER_SHOP_TITLES[kind];
}

export function findRosterOfferById(offerId: string): ShopOffer | undefined {
  for (const kind of ROSTER_NPC_KINDS) {
    const found = ROSTER_SHOP_OFFERS[kind].find((entry) => entry.id === offerId);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeCampPosition(
  state: GameState,
  offsetX: number,
): { x: number; y: number } {
  const maxX = Math.max(0, state.world.width * TILE_SIZE - NPC_WIDTH);
  const x = clamp(state.player.spawnX + offsetX, 0, maxX);
  const tx = clamp(Math.floor(x / TILE_SIZE), 0, Math.max(0, state.world.width - 1));
  const surfaceRow = state.world.surfaceHeights[tx] ?? 0;
  const y = surfaceRow > 0 ? surfaceRow * TILE_SIZE - NPC_HEIGHT : state.player.spawnY;
  return { x, y };
}

function createRosterNpc(
  state: GameState,
  spec: RosterArrivalSpec,
): NpcEntity {
  const pos = computeCampPosition(state, spec.offsetX);
  const npc: NpcEntity = {
    id: state.nextEntityId,
    kind: spec.kind,
    name: spec.name,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    width: NPC_WIDTH,
    height: NPC_HEIGHT,
    facing: spec.facing,
    onGround: false,
    homeX: pos.x,
    homeY: pos.y,
    aiTimer: 1.5 + (state.nextEntityId % 5) * 0.25,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
  state.nextEntityId += 1;
  return npc;
}

// Notify at most once per roster NPC per GameState that they are ready but homeless.
const rosterHousingHintNotified = new WeakMap<GameState, Set<RosterNpcKind>>();

function getRosterHousingHintSet(state: GameState): Set<RosterNpcKind> {
  let notified = rosterHousingHintNotified.get(state);
  if (!notified) {
    notified = new Set<RosterNpcKind>();
    rosterHousingHintNotified.set(state, notified);
  }
  return notified;
}

function notifyRosterMissingHousingOnce(
  state: GameState,
  spec: RosterArrivalSpec,
  callbacks?: CombatCallbacks,
): void {
  const notified = getRosterHousingHintSet(state);
  if (notified.has(spec.kind)) {
    return;
  }
  notified.add(spec.kind);
  callbacks?.onStatusMessage?.(
    `💡 ${spec.name} 已满足解锁条件（${NPC_CONDITION_HINTS[spec.kind]}），但缺少合格空房！请建造新房间（按 K 可查房）。`,
  );
}

function createRosterNpcInHouse(
  state: GameState,
  spec: RosterArrivalSpec,
  house: ValidHouse,
): NpcEntity {
  const npc: NpcEntity = {
    id: state.nextEntityId,
    kind: spec.kind,
    name: spec.name,
    x: house.x,
    y: house.y,
    vx: 0,
    vy: 0,
    width: NPC_WIDTH,
    height: NPC_HEIGHT,
    facing: spec.facing,
    onGround: false,
    homeX: house.x,
    homeY: house.y,
    homeHouseTx: house.tx,
    homeHouseTy: house.ty,
    aiTimer: 1.5 + (state.nextEntityId % 5) * 0.25,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
  state.nextEntityId += 1;
  return npc;
}

export function updateRosterNpcArrivals(
  state: GameState,
  callbacks?: CombatCallbacks,
): void {
  if (!state.npcs) {
    state.npcs = [];
  }
  const npcs = state.npcs;

  for (const spec of ROSTER_ARRIVAL_SPECS) {
    if (npcs.some((npc) => npc.kind === spec.kind)) {
      continue;
    }
    if (!checkNpcPersonalCondition(state, spec.kind)) {
      continue;
    }

    // Fresh lookup per iteration: claiming one house immediately occupies it
    // before the next candidate is evaluated.
    const house = findVacantHouse(state);
    if (!house) {
      notifyRosterMissingHousingOnce(state, spec, callbacks);
      continue;
    }

    npcs.push(createRosterNpcInHouse(state, spec, house));
    getRosterHousingHintSet(state).delete(spec.kind);
    callbacks?.onStatusMessage?.(spec.announce);
  }
}

export function spawnRosterNpcsForKit(state: GameState): void {
  if (!state.npcs) {
    state.npcs = [];
  }
  for (const spec of ROSTER_ARRIVAL_SPECS) {
    if (!state.npcs.some((npc) => npc.kind === spec.kind)) {
      state.npcs.push(createRosterNpc(state, spec));
    }
  }
}

function findNearestEnemyForNpc(
  state: GameState,
  originX: number,
  originY: number,
  range: number,
): EnemyEntity | null {
  let nearest: EnemyEntity | null = null;
  let nearestDistSq = range * range;
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    const ex = enemy.x + enemy.width / 2;
    const ey = enemy.y + enemy.height / 2;
    const dx = ex - originX;
    const dy = ey - originY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= nearestDistSq) {
      nearest = enemy;
      nearestDistSq = distSq;
    }
  }
  return nearest;
}

export function updateRosterNpcCombat(
  state: GameState,
  npc: NpcEntity,
  dt: number,
): void {
  if (npc.kind !== 'arms_dealer' && npc.kind !== 'wizard') {
    return;
  }
  npc.attackCooldown = Math.max(0, npc.attackCooldown - dt);
  if (npc.attackCooldown > 0) {
    return;
  }
  const originX = npc.x + npc.width / 2;
  const originY = npc.y + npc.height / 2;
  const target = findNearestEnemyForNpc(state, originX, originY, COMBAT_RANGE);
  if (!target) {
    return;
  }

  const targetX = target.x + target.width / 2;
  const targetY = target.y + target.height / 2;
  let dx = targetX - originX;
  let dy = targetY - originY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    dx = npc.facing;
    dy = 0;
  } else {
    dx /= dist;
    dy /= dist;
  }

  const isWizard = npc.kind === 'wizard';
  const speed = isWizard ? 360 : 520;
  const proj: ProjectileEntity = {
    id: state.nextEntityId,
    x: originX,
    y: originY,
    vx: dx * speed,
    vy: dy * speed,
    damage: isWizard ? 22 : 16,
    fromPlayer: true,
    life: isWizard ? 2.4 : 2.2,
    kind: isWizard ? 'fireball' : 'arrow',
    color: isWizard ? '#c084fc' : '#facc15',
  };
  state.nextEntityId += 1;
  state.projectiles.push(proj);
  npc.facing = dx < 0 ? -1 : 1;
  npc.attackCooldown = isWizard ? 1.15 : 0.85;
}

export function interactWithRosterNpc(
  state: GameState,
  npc: NpcEntity,
  callbacks?: CombatCallbacks,
): boolean {
  if (!isRosterNpcKind(npc.kind)) {
    return false;
  }
  const player = state.player;
  const px = player.x + player.width / 2;
  const py = player.y + player.height / 2;

  if (npc.kind === 'angler') {
    ensureDailyAnglerQuest(state);
    if (turnInAnglerQuest(state, callbacks)) {
      state.activeDialogue = {
        npcName: '渔夫',
        text: '干得不错！今天的任务鱼正是这一条。奖励收好，明天再来领新任务吧！',
      };
      state.shopOpen = false;
      state.inventoryOpen = false;
      return true;
    }
    if (removeItem(player, 'bass', 1)) {
      player.coins = (player.coins ?? 0) + 45;
      addItem(player, 'wooden_crate', 1);
      callbacks?.onSpawnParticle?.(px, py, '#facc15', 14);
      callbacks?.onFloatingText?.(px, player.y - 8, '+45金 +木匣', '#fde047');
      callbacks?.onStatusMessage?.('渔夫悬赏完成！交付 1 条鲈鱼获得 45 金币与 1 个神秘木匣！');
      state.activeDialogue = {
        npcName: '渔夫',
        text: '哼，这条鲈鱼勉强还算新鲜！拿着这 45 金币和木匣，快再去帮我钓条更大的来！',
      };
      state.shopOpen = false;
      state.inventoryOpen = false;
      return true;
    }
    state.activeShopNpc = 'angler';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return true;
  }

  if (npc.kind === 'wizard') {
    const maxMana = player.maxMana ?? PLAYER_BASE_MAX_MANA;
    const currentMana = player.mana ?? maxMana;
    if (currentMana < maxMana) {
      player.mana = maxMana;
      callbacks?.onSpawnParticle?.(px, py, '#c084fc', 14);
      callbacks?.onFloatingText?.(px, player.y - 8, '魔力回满!', '#e9d5ff');
      callbacks?.onStatusMessage?.('巫师为你注入奥术能量，魔力已瞬间回满！');
    }
    state.activeShopNpc = 'wizard';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return true;
  }

  if (npc.kind === 'tavernkeep') {
    if (player.hp < player.maxHp) {
      const healed = Math.min(30, player.maxHp - player.hp);
      player.hp += healed;
      callbacks?.onSpawnParticle?.(px, py, '#fbbf24', 12);
      callbacks?.onFloatingText?.(px, player.y - 8, `麦芽酒 +${healed}HP`, '#fde68a');
      callbacks?.onStatusMessage?.(`酒馆老板请喝了一大杯麦芽酒，恢复了 ${healed} 点生命！`);
    }
    state.activeShopNpc = 'tavernkeep';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return true;
  }

  if (npc.kind === 'dye_trader') {
    callbacks?.onSpawnParticle?.(px, py, '#f472b6', 6);
    callbacks?.onSpawnParticle?.(px, py, '#38bdf8', 6);
    callbacks?.onSpawnParticle?.(px, py, '#facc15', 6);
    callbacks?.onFloatingText?.(px, player.y - 8, '彩虹染色祝福!', '#f5d0fe');
    state.activeShopNpc = 'dye_trader';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return true;
  }

  state.activeShopNpc = npc.kind;
  state.shopOpen = true;
  state.inventoryOpen = false;
  state.activeDialogue = null;
  return true;
}
