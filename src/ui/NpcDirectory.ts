import type { GameState, NpcKind } from '../types';
import {
  NPC_CONDITION_HINTS,
  getHousingSummary,
  getNpcUnlockStatus,
  isTownHouseRequired,
  type HousingSummary,
  type NpcUnlockStatus,
} from '../systems/HousingSystem';

export interface NpcDirectoryEntry {
  kind: NpcKind;
  name: string;
  role: string;
  unlockHint: string;
  accentColor: string;
  arrived: boolean;
  status: NpcUnlockStatus;
  requiresHouse: boolean;
  homeHouseTx?: number;
  homeHouseTy?: number;
}

export interface NpcDirectorySummary {
  total: number;
  arrived: number;
  percent: number;
  housing: HousingSummary;
  entries: NpcDirectoryEntry[];
}

interface NpcCatalogSpec {
  kind: NpcKind;
  name: string;
  role: string;
  unlockHint: string;
  accentColor: string;
}

const NPC_CATALOG: readonly NpcCatalogSpec[] = [
  {
    kind: 'guide',
    name: '向导',
    role: '引导与防守',
    unlockHint: '开局自动驻守出生点，提供冒险指引与弓箭协防',
    accentColor: '#38bdf8',
  },
  {
    kind: 'merchant',
    name: '商人',
    role: '日常杂货商',
    unlockHint: '建造含工作台、木墙、木门、火把的安全屋并持有 50 金币',
    accentColor: '#facc15',
  },
  {
    kind: 'old_man',
    name: '老人',
    role: '地牢诅咒守卫',
    unlockHint: '常驻地牢入口，夜晚对话可解除诅咒并召唤骷髅王',
    accentColor: '#94a3b8',
  },
  {
    kind: 'nurse',
    name: '护士',
    role: '瞬间满血治愈',
    unlockHint: '使用生命水晶将生命上限提升至超过 100 后入住',
    accentColor: '#f472b6',
  },
  {
    kind: 'demolitionist',
    name: '爆破专家',
    role: '爆破军火商',
    unlockHint: '背包内持有任意「炸弹」后自动抵达营地',
    accentColor: '#f97316',
  },
  {
    kind: 'dryad',
    name: '树妖',
    role: '自然祝福与丛林商',
    unlockHint: '击败任意一位 Boss 或解锁困难模式后降临',
    accentColor: '#22c55e',
  },
  {
    kind: 'arms_dealer',
    name: '军火商',
    role: '黑市军火与自卫',
    unlockHint: '持有远程弓箭、魔矿装备或军火补给后入驻城镇',
    accentColor: '#ef4444',
  },
  {
    kind: 'goblin_tinkerer',
    name: '哥布林工匠',
    role: '移动饰品工坊',
    unlockHint: '击败史莱姆王或暗夜之眼后前来开设饰品工坊',
    accentColor: '#84cc16',
  },
  {
    kind: 'wizard',
    name: '巫师',
    role: '奥术回蓝与法杖',
    unlockHint: '解锁困难模式或持有魔法法杖后入驻城镇',
    accentColor: '#a855f7',
  },
  {
    kind: 'mechanic',
    name: '机械师',
    role: '机械三王召唤商',
    unlockHint: '击败骷髅王或进入困难模式后抵达营地',
    accentColor: '#60a5fa',
  },
  {
    kind: 'angler',
    name: '渔夫',
    role: '钓鱼悬赏与补给',
    unlockHint: '持有鱼竿或钓获任意渔获后前来营地定居',
    accentColor: '#06b6d4',
  },
  {
    kind: 'witch_doctor',
    name: '巫医',
    role: '丛林蜂巢图腾商',
    unlockHint: '击败「蜂后」后自丛林赶来入驻营地',
    accentColor: '#10b981',
  },
  {
    kind: 'steampunker',
    name: '蒸汽朋克人',
    role: '终局矿锭与神翼',
    unlockHint: '击败任意一位机械三王 Boss 后乘飞艇抵达',
    accentColor: '#d97706',
  },
  {
    kind: 'dye_trader',
    name: '染料商',
    role: '异域染色与建材',
    unlockHint: '累计持有 100 金币或收集稀有矿材后入住',
    accentColor: '#ec4899',
  },
  {
    kind: 'clothier',
    name: '服装商',
    role: '全阶段护甲裁缝',
    unlockHint: '击败地牢守卫「骷髅王」解除诅咒后入住城镇',
    accentColor: '#e11d48',
  },
  {
    kind: 'tavernkeep',
    name: '酒馆老板',
    role: '麦芽酒回血与名剑',
    unlockHint: '击败「噬地巨虫」或进入困难模式后前来开馆',
    accentColor: '#f59e0b',
  },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeNpcDirectory(state: GameState): NpcDirectorySummary {
  const npcs = state.npcs ?? [];
  const housing = getHousingSummary(state);
  const entries: NpcDirectoryEntry[] = NPC_CATALOG.map((spec) => {
    const arrivedNpc = npcs.find((npc) => npc.kind === spec.kind);
    return {
      kind: spec.kind,
      name: spec.name,
      role: spec.role,
      unlockHint: NPC_CONDITION_HINTS[spec.kind],
      accentColor: spec.accentColor,
      arrived: arrivedNpc !== undefined,
      status: getNpcUnlockStatus(state, spec.kind),
      requiresHouse: isTownHouseRequired(spec.kind),
      homeHouseTx: arrivedNpc?.homeHouseTx,
      homeHouseTy: arrivedNpc?.homeHouseTy,
    };
  });

  const total = entries.length;
  const arrived = entries.reduce((acc, entry) => acc + (entry.arrived ? 1 : 0), 0);
  const percent = total === 0 ? 0 : Math.round((arrived / total) * 100);

  return {
    total,
    arrived,
    percent,
    housing,
    entries,
  };
}

const DIRECTORY_STYLE = `<style>
.tr-nd-wrap{
  color:#e5edf7;
  font-family:"Consolas","Cascadia Mono","Microsoft YaHei",sans-serif;
  background:linear-gradient(165deg,rgba(10,16,30,0.92),rgba(6,10,20,0.94));
  border:1px solid rgba(148,163,184,0.26);
  border-radius:12px;
  padding:14px 16px;
  margin-top:14px;
  backdrop-filter:blur(12px);
  -webkit-backdrop-filter:blur(12px);
  box-shadow:0 18px 42px rgba(0,0,0,0.52),inset 0 1px 0 rgba(255,255,255,0.08);
}
.tr-nd-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  margin-bottom:8px;
}
.tr-nd-title{
  font-size:14px;
  font-weight:700;
  letter-spacing:0.04em;
  color:#f8fafc;
}
.tr-nd-stat{
  font-size:12px;
  font-weight:700;
  color:#6ee7b7;
  background:rgba(16,185,129,0.14);
  border:1px solid rgba(52,211,153,0.38);
  border-radius:999px;
  padding:2px 10px;
  white-space:nowrap;
}
.tr-nd-bar{
  height:8px;
  border-radius:999px;
  background:rgba(15,23,42,0.9);
  border:1px solid rgba(148,163,184,0.22);
  overflow:hidden;
  margin-bottom:12px;
}
.tr-nd-bar-fill{
  height:100%;
  border-radius:999px;
  background:linear-gradient(90deg,#10b981 0%,#38bdf8 55%,#facc15 100%);
  box-shadow:0 0 12px rgba(16,185,129,0.45);
  transition:width 220ms ease;
}
.tr-nd-housing{
  display:flex;
  align-items:center;
  gap:6px;
  margin:-6px 0 12px;
  padding:6px 10px;
  border-radius:8px;
  font-size:11px;
  line-height:1.45;
  color:#cbd5e1;
  background:rgba(15,23,42,0.72);
  border:1px solid rgba(251,191,36,0.22);
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.05);
}
.tr-nd-housing strong{
  color:#fde68a;
  font-weight:700;
}
.tr-nd-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:8px;
}
@media (max-width:560px){
  .tr-nd-grid{
    grid-template-columns:1fr;
  }
}
.tr-nd-card{
  position:relative;
  display:flex;
  flex-direction:column;
  gap:5px;
  padding:9px 10px 9px 12px;
  border-radius:8px;
  background:rgba(15,23,42,0.68);
  border:1px solid rgba(148,163,184,0.2);
  overflow:hidden;
}
.tr-nd-card::before{
  content:"";
  position:absolute;
  left:0;
  top:0;
  bottom:0;
  width:3px;
  background:var(--npc-accent,#64748b);
}
.tr-nd-card.is-arrived{
  background:rgba(6,40,30,0.44);
  border-color:rgba(52,211,153,0.34);
}
.tr-nd-card.is-ready{
  border-color:rgba(251,191,36,0.52);
  background:rgba(66,32,6,0.42);
}
.tr-nd-card-top{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
}
.tr-nd-identity{
  display:flex;
  align-items:center;
  gap:6px;
  min-width:0;
  flex-wrap:wrap;
}
.tr-nd-name{
  font-size:12px;
  font-weight:700;
  color:#f8fafc;
  white-space:nowrap;
}
.tr-nd-role{
  font-size:10px;
  font-weight:600;
  color:#cbd5e1;
  background:rgba(30,41,59,0.85);
  border:1px solid rgba(148,163,184,0.28);
  border-radius:999px;
  padding:1px 7px;
  white-space:nowrap;
}
.tr-nd-badge{
  display:inline-flex;
  align-items:center;
  gap:3px;
  font-size:10px;
  font-weight:700;
  padding:1px 7px;
  border-radius:999px;
  white-space:nowrap;
  flex-shrink:0;
}
.tr-nd-badge.is-arrived{
  color:#6ee7b7;
  background:rgba(16,185,129,0.18);
  border:1px solid rgba(52,211,153,0.42);
}
.tr-nd-badge.is-ready{
  color:#fde68a;
  background:rgba(245,158,11,0.18);
  border:1px solid rgba(251,191,36,0.45);
}
.tr-nd-badge.is-pending{
  color:#94a3b8;
  background:rgba(51,65,85,0.45);
  border:1px solid rgba(100,116,139,0.34);
}
.tr-nd-hint{
  font-size:11px;
  line-height:1.38;
  color:#cbd5e1;
}
.tr-nd-hint-label{
  color:#94a3b8;
}
</style>`;

function renderNpcCard(entry: NpcDirectoryEntry): string {
  let cardClass = 'tr-nd-card';
  let statusBadge: string;

  if (entry.status === 'arrived') {
    cardClass = 'tr-nd-card is-arrived';
    const houseSuffix =
      entry.homeHouseTx !== undefined && entry.homeHouseTy !== undefined
        ? ` · 🏠(${entry.homeHouseTx},${entry.homeHouseTy})`
        : '';
    statusBadge = `<span class="tr-nd-badge is-arrived">✓ 已入住${escapeHtml(houseSuffix)}</span>`;
  } else if (entry.status === 'ready_needs_house') {
    cardClass = 'tr-nd-card is-ready';
    statusBadge = '<span class="tr-nd-badge is-ready">🏠 条件达标 · 缺空房</span>';
  } else {
    statusBadge = '<span class="tr-nd-badge is-pending">未解锁</span>';
  }

  return `<article class="${cardClass}" data-npc-kind="${escapeHtml(entry.kind)}" style="--npc-accent:${escapeHtml(entry.accentColor)};">
  <div class="tr-nd-card-top">
    <div class="tr-nd-identity">
      <span class="tr-nd-name">${escapeHtml(entry.name)}</span>
      <span class="tr-nd-role">${escapeHtml(entry.role)}</span>
    </div>
    ${statusBadge}
  </div>
  <div class="tr-nd-hint"><span class="tr-nd-hint-label">${entry.requiresHouse ? '入驻（需合格房屋）：' : '入驻：'}</span>${escapeHtml(entry.unlockHint)}</div>
</article>`;
}

export function renderNpcDirectoryHtml(state: GameState): string {
  const summary = computeNpcDirectory(state);
  const cardsHtml = summary.entries.map(renderNpcCard).join('\n');
  const { housing } = summary;

  return `${DIRECTORY_STYLE}
<section class="tr-nd-wrap" aria-label="城镇居民图鉴">
  <header class="tr-nd-header">
    <div class="tr-nd-title">城镇居民图鉴</div>
    <div class="tr-nd-stat">已入驻 ${summary.arrived} / ${summary.total} · ${summary.percent}%</div>
  </header>
  <div class="tr-nd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${summary.percent}">
    <div class="tr-nd-bar-fill" style="width:${summary.percent}%;"></div>
  </div>
  <div class="tr-nd-housing">🏠 合格房屋：<strong>已住 ${housing.occupiedHouses} / 共 ${housing.totalHouses} 间</strong>（空房 ${housing.vacantHouses} 间） · 标准：屋顶 + 背景墙≥12 + 木门 + 火把/篝火 + 工作台（按 K 查房）</div>
  <div class="tr-nd-grid">
${cardsHtml}
  </div>
</section>`;
}
