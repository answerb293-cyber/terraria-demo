import type { GameState } from '../types';

export type BossStage = '肉前' | '机械三王' | '终局';

export interface BossChecklistEntry {
  id: string;
  order: number;
  name: string;
  stage: BossStage;
  summonHint: string;
  lootSummary: string;
  accentColor: string;
  defeated: boolean;
  defeatedCount: number;
  active: boolean;
}

export interface BossProgressSummary {
  total: number;
  defeated: number;
  percent: number;
  nextRecommended: BossChecklistEntry | null;
  entries: BossChecklistEntry[];
}

interface BossStatusSlice {
  active?: boolean;
  defeated?: boolean;
  defeatedCount?: number;
}

interface BossCatalogSpec {
  id: string;
  order: number;
  name: string;
  stage: BossStage;
  summonHint: string;
  lootSummary: string;
  accentColor: string;
  select: (state: GameState) => BossStatusSlice | undefined;
}

const BOSS_CATALOG: readonly BossCatalogSpec[] = [
  {
    id: 'king_slime',
    order: 1,
    name: '史莱姆王',
    stage: '肉前',
    summonHint: '使用「凝胶皇冠」，或在「史莱姆雨」事件中累计击杀史莱姆召唤',
    lootSummary: '史莱姆鞍、皇家凝胶',
    accentColor: '#38bdf8',
    select: (state) => state.kingSlime,
  },
  {
    id: 'eye_of_cthulhu',
    order: 2,
    name: '暗夜之眼',
    stage: '肉前',
    summonHint: '夜晚使用「可疑眼球」召唤',
    lootSummary: '治疗药水、铁矿',
    accentColor: '#ef4444',
    select: (state) => state.boss,
  },
  {
    id: 'eater_of_worlds',
    order: 3,
    name: '噬地巨虫',
    stage: '肉前',
    summonHint: '在腐化之地使用「蠕虫诱饵」召唤',
    lootSummary: '魔矿石、暗影装备素材',
    accentColor: '#a855f7',
    select: (state) => state.wormBoss,
  },
  {
    id: 'queen_bee',
    order: 4,
    name: '蜂后',
    stage: '肉前',
    summonHint: '全时段使用「憎恶之蜂」召唤（工作台合成或向树妖购买）',
    lootSummary: '蜂枪、蜂巢饰品、治疗药水',
    accentColor: '#f59e0b',
    select: (state) => state.queenBee,
  },
  {
    id: 'skeletron',
    order: 5,
    name: '骷髅王',
    stage: '肉前',
    summonHint: '夜晚找地牢老人解除诅咒，或使用「诅咒骷髅头」召唤',
    lootSummary: '解除地牢封印、骨头、村正',
    accentColor: '#cbd5e1',
    select: (state) => state.skeletron,
  },
  {
    id: 'wall_of_flesh',
    order: 6,
    name: '血肉之墙',
    stage: '肉前',
    summonHint: '前往地狱深层使用「向导巫毒娃娃」召唤',
    lootSummary: '解锁困难模式、秘银/精金矿、飞翔之魂',
    accentColor: '#f43f5e',
    select: (state) => state.wallBoss,
  },
  {
    id: 'queen_slime',
    order: 7,
    name: '史莱姆皇后',
    stage: '机械三王',
    summonHint: '困难模式使用「明胶水晶」召唤（工作台合成）',
    lootSummary: '刃杖、明胶女式鞍、治疗药水',
    accentColor: '#e879f9',
    select: (state) => state.queenSlime,
  },
  {
    id: 'the_twins',
    order: 8,
    name: '双子魔眼',
    stage: '机械三王',
    summonHint: '困难模式夜晚使用「机械魔眼」召唤',
    lootSummary: '神圣锭、飞翔之魂',
    accentColor: '#22c55e',
    select: (state) => state.twinsBoss,
  },
  {
    id: 'the_destroyer',
    order: 9,
    name: '毁灭者',
    stage: '机械三王',
    summonHint: '困难模式夜晚使用「机械蠕虫」召唤',
    lootSummary: '神圣锭、力量之魂',
    accentColor: '#60a5fa',
    select: (state) => state.destroyerBoss,
  },
  {
    id: 'skeletron_prime',
    order: 10,
    name: '机械骷髅王',
    stage: '机械三王',
    summonHint: '困难模式夜晚使用「机械骷髅头」召唤',
    lootSummary: '神圣锭、恐惧之魂',
    accentColor: '#f59e0b',
    select: (state) => state.skeletronPrime,
  },
  {
    id: 'plantera',
    order: 11,
    name: '世纪之花',
    stage: '终局',
    summonHint: '使用「世纪之花球茎」召唤（工作台合成或向树妖购买）',
    lootSummary: '种子弯刀、孢子囊、治疗药水',
    accentColor: '#ec4899',
    select: (state) => state.plantera,
  },
  {
    id: 'golem',
    order: 12,
    name: '石巨人',
    stage: '终局',
    summonHint: '使用「丛林蜥蜴电池」召唤太阳神庙守护者（工作台合成）',
    lootSummary: '太阳石、锯刃镐（挖掘力5）、治疗药水',
    accentColor: '#f59e0b',
    select: (state) => state.golem,
  },
  {
    id: 'duke_fishron',
    order: 13,
    name: '猪龙鱼公爵',
    stage: '终局',
    summonHint: '使用「松露虫」召唤沧海霸主（建议在东西海洋迎战）',
    lootSummary: '利刃台风、猪龙鱼之翼、治疗药水',
    accentColor: '#14b8a6',
    select: (state) => state.dukeFishron,
  },
  {
    id: 'empress_of_light',
    order: 14,
    name: '光之女皇',
    stage: '终局',
    summonHint: '使用「七彩草蛉」召唤（白天狂暴击败必掉泰拉棱镜！）',
    lootSummary: '夜光、泰拉棱镜、治疗药水',
    accentColor: '#f472b6',
    select: (state) => state.empressOfLight,
  },
  {
    id: 'moon_lord',
    order: 15,
    name: '月亮领主',
    stage: '终局',
    summonHint: '使用「天界符」召唤终极古神',
    lootSummary: '夜明锭、日耀之翼、天顶剑素材',
    accentColor: '#2dd4bf',
    select: (state) => state.moonLord,
  },
];

const STAGE_THEME: Record<BossStage, { bg: string; border: string; text: string }> = {
  肉前: {
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(251, 191, 36, 0.42)',
    text: '#fcd34d',
  },
  机械三王: {
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(96, 165, 250, 0.45)',
    text: '#7dd3fc',
  },
  终局: {
    bg: 'rgba(45, 212, 191, 0.18)',
    border: 'rgba(45, 212, 191, 0.55)',
    text: '#5eead4',
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeBossProgress(state: GameState): BossProgressSummary {
  const entries: BossChecklistEntry[] = BOSS_CATALOG.map((spec) => {
    const slice = spec.select(state);
    const defeatedCount = Math.max(0, Math.floor(slice?.defeatedCount ?? 0));
    const defeated = Boolean(slice?.defeated) || defeatedCount > 0;
    const active = Boolean(slice?.active);

    return {
      id: spec.id,
      order: spec.order,
      name: spec.name,
      stage: spec.stage,
      summonHint: spec.summonHint,
      lootSummary: spec.lootSummary,
      accentColor: spec.accentColor,
      defeated,
      defeatedCount,
      active,
    };
  });

  const total = entries.length;
  const defeated = entries.reduce((acc, entry) => acc + (entry.defeated ? 1 : 0), 0);
  const percent = total === 0 ? 0 : Math.round((defeated / total) * 100);
  const nextRecommended = entries.find((entry) => !entry.defeated) ?? null;

  return {
    total,
    defeated,
    percent,
    nextRecommended,
    entries,
  };
}

const CHECKLIST_STYLE = `<style>
.tr-bc-wrap{
  color:#e5edf7;
  font-family:"Consolas","Cascadia Mono","Microsoft YaHei",sans-serif;
  background:linear-gradient(165deg,rgba(10,16,30,0.92),rgba(6,10,20,0.94));
  border:1px solid rgba(148,163,184,0.26);
  border-radius:12px;
  padding:14px 16px;
  backdrop-filter:blur(12px);
  -webkit-backdrop-filter:blur(12px);
  box-shadow:0 18px 42px rgba(0,0,0,0.52),inset 0 1px 0 rgba(255,255,255,0.08);
}
.tr-bc-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  margin-bottom:8px;
}
.tr-bc-title{
  font-size:14px;
  font-weight:700;
  letter-spacing:0.04em;
  color:#f8fafc;
}
.tr-bc-stat{
  font-size:12px;
  font-weight:700;
  color:#fde68a;
  background:rgba(251,191,36,0.12);
  border:1px solid rgba(251,191,36,0.34);
  border-radius:999px;
  padding:2px 10px;
  white-space:nowrap;
}
.tr-bc-bar{
  height:8px;
  border-radius:999px;
  background:rgba(15,23,42,0.9);
  border:1px solid rgba(148,163,184,0.22);
  overflow:hidden;
  margin-bottom:10px;
}
.tr-bc-bar-fill{
  height:100%;
  border-radius:999px;
  background:linear-gradient(90deg,#38bdf8 0%,#22c55e 55%,#facc15 100%);
  box-shadow:0 0 12px rgba(56,189,248,0.45);
  transition:width 220ms ease;
}
.tr-bc-next{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  padding:8px 11px;
  margin-bottom:12px;
  border-radius:8px;
  background:linear-gradient(90deg,rgba(30,41,59,0.84),rgba(15,23,42,0.72));
  border:1px solid rgba(251,191,36,0.38);
}
.tr-bc-next.is-complete{
  background:linear-gradient(90deg,rgba(16,185,129,0.2),rgba(45,212,191,0.16));
  border-color:rgba(52,211,153,0.52);
}
.tr-bc-next-label{
  font-size:11px;
  font-weight:700;
  color:#fcd34d;
  margin-right:6px;
}
.tr-bc-next-name{
  font-size:12px;
  font-weight:700;
  color:#f8fafc;
}
.tr-bc-next-hint{
  font-size:11px;
  color:#cbd5e1;
  margin-top:2px;
}
.tr-bc-grid{
  display:grid;
  grid-template-columns:repeat(auto-fill,minmax(235px,1fr));
  gap:8px;
}
.tr-bc-card{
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
.tr-bc-card::before{
  content:"";
  position:absolute;
  left:0;
  top:0;
  bottom:0;
  width:3px;
  background:var(--boss-accent,#64748b);
}
.tr-bc-card.is-defeated{
  background:rgba(6,40,30,0.44);
  border-color:rgba(52,211,153,0.34);
}
.tr-bc-card.is-next{
  border-color:rgba(251,191,36,0.55);
  box-shadow:0 0 0 1px rgba(251,191,36,0.18),0 4px 14px rgba(0,0,0,0.26);
}
.tr-bc-card.is-active{
  background:rgba(69,10,10,0.55);
  border-color:rgba(248,113,113,0.72);
  box-shadow:0 0 14px rgba(239,68,68,0.28);
}
.tr-bc-card-top{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
}
.tr-bc-name-wrap{
  display:flex;
  align-items:center;
  gap:6px;
  min-width:0;
}
.tr-bc-order{
  font-size:10px;
  font-weight:700;
  color:#94a3b8;
  background:rgba(30,41,59,0.9);
  border-radius:4px;
  padding:1px 5px;
}
.tr-bc-name{
  font-size:12px;
  font-weight:700;
  color:#f8fafc;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.tr-bc-badges{
  display:flex;
  align-items:center;
  gap:4px;
  flex-shrink:0;
}
.tr-bc-stage{
  font-size:10px;
  font-weight:600;
  padding:1px 6px;
  border-radius:999px;
  border:1px solid transparent;
}
.tr-bc-status{
  display:inline-flex;
  align-items:center;
  gap:4px;
  font-size:10px;
  font-weight:700;
  padding:1px 6px;
  border-radius:999px;
}
.tr-bc-status.is-defeated{
  color:#6ee7b7;
  background:rgba(16,185,129,0.18);
  border:1px solid rgba(52,211,153,0.42);
}
.tr-bc-status.is-active{
  color:#fecaca;
  background:rgba(220,38,38,0.28);
  border:1px solid rgba(248,113,113,0.68);
  animation:tr-bc-pulse 1.15s ease-in-out infinite;
}
.tr-bc-status.is-pending{
  color:#94a3b8;
  background:rgba(51,65,85,0.45);
  border:1px solid rgba(100,116,139,0.34);
}
.tr-bc-dot{
  width:6px;
  height:6px;
  border-radius:50%;
  background:#f87171;
  box-shadow:0 0 6px #ef4444;
}
.tr-bc-meta{
  font-size:11px;
  line-height:1.38;
  color:#cbd5e1;
}
.tr-bc-meta-label{
  color:#94a3b8;
}
.tr-bc-loot{
  color:#e2e8f0;
}
@keyframes tr-bc-pulse{
  0%,100%{opacity:1;transform:scale(1);}
  50%{opacity:0.62;transform:scale(0.98);}
}
</style>`;

function renderStatusBadge(entry: BossChecklistEntry): string {
  if (entry.active) {
    const countSuffix =
      entry.defeated && entry.defeatedCount > 0 ? ` · 胜${entry.defeatedCount}` : '';
    return `<span class="tr-bc-status is-active"><span class="tr-bc-dot"></span>战斗中${countSuffix}</span>`;
  }
  if (entry.defeated) {
    const countText = entry.defeatedCount > 0 ? ` ×${entry.defeatedCount}` : '';
    return `<span class="tr-bc-status is-defeated">✓ 已征服${countText}</span>`;
  }
  return `<span class="tr-bc-status is-pending">待挑战</span>`;
}

function renderBossCard(entry: BossChecklistEntry, isNext: boolean): string {
  const stageStyle = STAGE_THEME[entry.stage];
  const cardClasses = [
    'tr-bc-card',
    entry.defeated ? 'is-defeated' : '',
    entry.active ? 'is-active' : '',
    isNext ? 'is-next' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `<article class="${cardClasses}" data-boss-id="${escapeHtml(entry.id)}" style="--boss-accent:${escapeHtml(entry.accentColor)};">
  <div class="tr-bc-card-top">
    <div class="tr-bc-name-wrap">
      <span class="tr-bc-order">#${entry.order}</span>
      <span class="tr-bc-name">${escapeHtml(entry.name)}</span>
    </div>
    <div class="tr-bc-badges">
      <span class="tr-bc-stage" style="background:${stageStyle.bg};border-color:${stageStyle.border};color:${stageStyle.text};">${escapeHtml(entry.stage)}</span>
      ${renderStatusBadge(entry)}
    </div>
  </div>
  <div class="tr-bc-meta"><span class="tr-bc-meta-label">召唤：</span>${escapeHtml(entry.summonHint)}</div>
  <div class="tr-bc-meta tr-bc-loot"><span class="tr-bc-meta-label">掉落：</span>${escapeHtml(entry.lootSummary)}</div>
</article>`;
}

export function renderBossChecklistHtml(state: GameState): string {
  const summary = computeBossProgress(state);
  const next = summary.nextRecommended;

  const nextBannerHtml = next
    ? `<div class="tr-bc-next">
  <div>
    <div><span class="tr-bc-next-label">下一目标</span><span class="tr-bc-next-name">#${next.order} ${escapeHtml(next.name)}</span></div>
    <div class="tr-bc-next-hint">${escapeHtml(next.summonHint)}</div>
  </div>
  <span class="tr-bc-stage" style="background:${STAGE_THEME[next.stage].bg};border-color:${STAGE_THEME[next.stage].border};color:${STAGE_THEME[next.stage].text};">${escapeHtml(next.stage)}</span>
</div>`
    : `<div class="tr-bc-next is-complete">
  <div>
    <div><span class="tr-bc-next-label" style="color:#6ee7b7;">全图鉴制霸</span><span class="tr-bc-next-name">已征服泰拉瑞亚全部 ${summary.total} 大 Boss！</span></div>
    <div class="tr-bc-next-hint">恭喜完成全部肉前、机械三王与终局古神挑战。</div>
  </div>
  <span class="tr-bc-status is-defeated">100%</span>
</div>`;

  const cardsHtml = summary.entries
    .map((entry) => renderBossCard(entry, next?.id === entry.id))
    .join('\n');

  return `${CHECKLIST_STYLE}
<section class="tr-bc-wrap" aria-label="Boss 冒险进度图鉴">
  <header class="tr-bc-header">
    <div class="tr-bc-title">Boss 冒险进度图鉴</div>
    <div class="tr-bc-stat">已征服 ${summary.defeated} / ${summary.total} · ${summary.percent}%</div>
  </header>
  <div class="tr-bc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${summary.percent}">
    <div class="tr-bc-bar-fill" style="width:${summary.percent}%;"></div>
  </div>
  ${nextBannerHtml}
  <div class="tr-bc-grid">
${cardsHtml}
  </div>
</section>`;
}
