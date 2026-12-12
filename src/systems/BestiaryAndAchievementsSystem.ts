import type { AchievementToast, EnemyKind, GameState } from '../types';
import { countItem } from './InventorySystem';

/**
 * v2.30.0 Bestiary (Progressive Kill-Count Lore & Drop-Rate Unlock)
 * & 16-Achievement Collector System with Popup Toasts.
 */

export interface BestiaryEntryMeta {
  kind: EnemyKind;
  name: string;
  habitat: string;
  lore: string;
  drops: readonly { itemName: string; rate: string }[];
}

export interface BestiaryEntryView {
  kind: EnemyKind;
  name: string;
  kills: number;
  tier: 0 | 1 | 2 | 3; // 0=locked, 1=stats(1+), 2=lore(10+), 3=drops(25+)
  habitat: string | null;
  lore: string | null;
  drops: readonly { itemName: string; rate: string }[] | null;
}

export const BESTIARY_CATALOG: readonly BestiaryEntryMeta[] = [
  {
    kind: 'slime',
    name: '绿色史莱姆',
    habitat: '森林地表',
    lore: '最常见的果冻状生物，吞噬一切掉落在地上的小物件。',
    drops: [{ itemName: '凝胶', rate: '100%' }, { itemName: '史莱姆法杖', rate: '0.1%' }],
  },
  {
    kind: 'zombie',
    name: '僵尸',
    habitat: '夜晚地表',
    lore: '夜幕降临后从土中爬出的亡灵，在血月期间甚至会撞开木门。',
    drops: [{ itemName: '金币', rate: '100%' }, { itemName: '镣铐', rate: '2%' }],
  },
  {
    kind: 'eater',
    name: '噬魂怪',
    habitat: '腐化之地',
    lore: '腐化暗影中盘旋的贪婪飞行体，用锯齿口器撕裂旅人。',
    drops: [{ itemName: '魔矿石', rate: '35%' }],
  },
  {
    kind: 'ice_slime',
    name: '冰雪史莱姆',
    habitat: '极地雪原',
    lore: '在严寒中半冻结的蓝晶史莱姆，触碰会带来刺骨寒意。',
    drops: [{ itemName: '凝胶', rate: '100%' }, { itemName: '寒霜核', rate: '8%' }],
  },
  {
    kind: 'antlion',
    name: '蚁狮',
    habitat: '炽热沙漠',
    lore: '潜伏于流沙之下的伏击猎手，善于喷吐高速沙弹。',
    drops: [{ itemName: '颚骨剑', rate: '5%' }],
  },
  {
    kind: 'hornet',
    name: '毒蜂',
    habitat: '地下丛林',
    lore: '守护丛林蜂巢的凶猛巨蜂，尾针附带剧毒。',
    drops: [{ itemName: '蜂刺', rate: '50%' }],
  },
  {
    kind: 'harpy',
    name: '鸟妖',
    habitat: '高空浮岛',
    lore: '盘踞于云层之上的翼人族，会齐射锋利羽毛。',
    drops: [{ itemName: '飞翔之魂', rate: '15%' }],
  },
  {
    kind: 'pixie',
    name: '神圣精灵',
    habitat: '神圣之地',
    lore: '散发耀眼金粉的奇幻灵体，是神圣装备的重要材料来源。',
    drops: [{ itemName: '妖精尘', rate: '100%' }],
  },
  {
    kind: 'unicorn',
    name: '独角兽',
    habitat: '神圣之地',
    lore: '看似圣洁却极具攻击性的彩虹骏马，冲锋速度惊人。',
    drops: [{ itemName: '独角兽角', rate: '100%' }],
  },
  {
    kind: 'shark',
    name: '深海鲨鱼',
    habitat: '东西海洋',
    lore: '游弋在无尽深海中的顶级掠食者。',
    drops: [{ itemName: '鲨鱼鳍', rate: '98%' }],
  },
  {
    kind: 'paladin',
    name: '圣骑士',
    habitat: '困难模式地牢',
    lore: '世纪之花陨落后苏醒的远古黄金重甲骑士，投掷圣骑士锤。',
    drops: [{ itemName: '圣骑士锤', rate: '6.6%' }],
  },
  {
    kind: 'medusa',
    name: '蛇发女妖',
    habitat: '地下大理石洞',
    lore: '栖息于洁白大理石洞窟的古老怪物，直视其双目令人胆寒。',
    drops: [{ itemName: '大理石块', rate: '100%' }],
  },
  {
    kind: 'granite_golem',
    name: '花岗岩巨人',
    habitat: '地下花岗岩洞',
    lore: '由蓝光晶核驱动的坚硬岩石守卫，受伤时会蜷缩进入无敌护盾。',
    drops: [{ itemName: '花岗岩块', rate: '100%' }],
  },
];

export function getBestiaryEntryView(
  state: GameState,
  meta: BestiaryEntryMeta,
): BestiaryEntryView {
  const kills = state.enemyKillCounts?.[meta.kind] ?? 0;
  const tier: 0 | 1 | 2 | 3 =
    kills >= 25 ? 3 : kills >= 10 ? 2 : kills >= 1 ? 1 : 0;
  return {
    kind: meta.kind,
    name: tier >= 1 ? meta.name : '???',
    kills,
    tier,
    habitat: tier >= 1 ? meta.habitat : null,
    lore: tier >= 2 ? meta.lore : null,
    drops: tier >= 3 ? meta.drops : null,
  };
}

export function getBestiarySummary(state: GameState): {
  unlockedCount: number;
  totalCount: number;
  completionPercent: number;
  entries: BestiaryEntryView[];
} {
  const entries = BESTIARY_CATALOG.map((m) => getBestiaryEntryView(state, m));
  const unlockedCount = entries.filter((e) => e.tier >= 1).length;
  const totalCount = entries.length;
  const completionPercent =
    totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  return { unlockedCount, totalCount, completionPercent, entries };
}

/* ============================================================================
 * 2. 16 Classic Terraria Achievements + Toast Notifications
 * ========================================================================== */

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  check: (state: GameState) => boolean;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'timber',
    title: '伐木工',
    description: '收集木材迈出泰拉冒险第一步',
    check: (s) => countItem(s.player, 'wood') > 0,
  },
  {
    id: 'benched',
    title: '开工大吉',
    description: '制作你的第一张工作台',
    check: (s) => countItem(s.player, 'workbench') > 0,
  },
  {
    id: 'no_hobo',
    title: '不再流浪',
    description: '建成合格房屋并迎来第一位入住城镇的 NPC',
    check: (s) => (s.npcs?.length ?? 0) >= 3,
  },
  {
    id: 'get_a_life',
    title: '生命绽放',
    description: '使用生命水晶突破初始 100 点生命上限',
    check: (s) => s.player.maxHp > 100,
  },
  {
    id: 'heavy_metal',
    title: '重金属时代',
    description: '拥有铁砧或秘银砧开启锻造之路',
    check: (s) =>
      countItem(s.player, 'iron_anvil') > 0 ||
      countItem(s.player, 'mythril_anvil') > 0,
  },
  {
    id: 'eye_on_you',
    title: '盯着你呢',
    description: '首次击败克苏鲁之眼',
    check: (s) => s.boss.defeated,
  },
  {
    id: 'it_can_talk',
    title: '困难模式降临',
    description: '击败血肉之墙，释放古老的光明与黑暗之魂',
    check: (s) => s.hardmodeUnlocked === true,
  },
  {
    id: 'boots_of_the_hero',
    title: '英雄之靴',
    description: '合成终极跑图饰品【泰拉闪耀靴】',
    check: (s) =>
      countItem(s.player, 'terraspark_boots') > 0 ||
      s.player.accessories?.includes('terraspark_boots') === true,
  },
  {
    id: 'you_and_what_army',
    title: '你和哪支军队？',
    description: '同时指挥至少 3 只召唤物或哨兵作战',
    check: (s) => (s.minions?.length ?? 0) + (s.sentries?.length ?? 0) >= 3,
  },
  {
    id: 'bloodbath',
    title: '血月生还者',
    description: '成功抵御一次血月入侵事件',
    check: (s) => (s.invasion?.clearedCounts?.blood_moon ?? 0) >= 1,
  },
  {
    id: 'glorious_golden_pole',
    title: '金牌渔夫',
    description: '完成渔夫的每日钓鱼任务',
    check: (s) => (s.anglerQuestsCompleted ?? 0) >= 1,
  },
  {
    id: 'banner_hunter',
    title: '旗帜猎手',
    description: '累计击杀 50 只同种怪物赢得专属旗帜',
    check: (s) =>
      Object.values(s.enemyKillCounts ?? {}).some((c) => (c ?? 0) >= 50),
  },
  {
    id: 'bestiary_collector',
    title: '博物学家',
    description: '在怪物图鉴中解锁至少 5 种不同生物条目',
    check: (s) => getBestiarySummary(s).unlockedCount >= 5,
  },
  {
    id: 'old_ones_champion',
    title: '水晶守护者',
    description: '击败双足翼龙，守卫撒旦军队全部 7 波攻势',
    check: (s) => (s.oldOnesArmy?.clearedCount ?? 0) >= 1,
  },
  {
    id: 'slayer_of_worlds',
    title: '世界毁灭者',
    description: '同时击败克苏鲁之眼、骷髅王与世纪之花',
    check: (s) =>
      s.boss.defeated &&
      s.skeletron?.defeated === true &&
      s.plantera?.defeated === true,
  },
  {
    id: 'champion_of_terraria',
    title: '泰拉瑞亚勇士',
    description: '击败终极古神【月亮领主】',
    check: (s) => s.moonLord?.defeated === true,
  },
];

/**
 * Evaluates all 16 achievements, unlocking newly earned ones and pushing
 * popup toast notifications into `state.achievementToasts`.
 */
export function evaluateAchievements(state: GameState): AchievementToast[] {
  if (!state.unlockedAchievements) {
    state.unlockedAchievements = [];
  }
  if (!state.achievementToasts) {
    state.achievementToasts = [];
  }

  const unlockedSet = new Set(state.unlockedAchievements);
  const newlyUnlocked: AchievementToast[] = [];

  for (const def of ACHIEVEMENTS) {
    if (unlockedSet.has(def.id)) continue;
    if (def.check(state)) {
      state.unlockedAchievements.push(def.id);
      unlockedSet.add(def.id);
      const toast: AchievementToast = {
        id: def.id,
        title: def.title,
        description: def.description,
        timer: 4.5,
      };
      state.achievementToasts.push(toast);
      newlyUnlocked.push(toast);
      state.statusMessage = `🏆 解锁成就【${def.title}】：${def.description}`;
      state.statusMessageTimer = 3.8;
    }
  }
  return newlyUnlocked;
}

/** Ticks down active achievement popup toast timers. */
export function updateAchievementToasts(state: GameState, dt: number): void {
  const toasts = state.achievementToasts;
  if (!toasts || toasts.length === 0 || dt <= 0) return;
  for (let i = toasts.length - 1; i >= 0; i -= 1) {
    toasts[i].timer -= dt;
    if (toasts[i].timer <= 0) {
      toasts.splice(i, 1);
    }
  }
}
