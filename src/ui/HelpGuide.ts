interface HelpShortcut {
  keys: string;
  action: string;
}

interface HelpSection {
  title: string;
  accent: string;
  icon: string;
  shortcuts: readonly HelpShortcut[];
}

const HELP_SECTIONS: readonly HelpSection[] = [
  {
    title: '基础移动与战斗',
    accent: '#38bdf8',
    icon: '⚔️',
    shortcuts: [
      { keys: 'A / D', action: '移动（双击触发克苏鲁护盾冲刺）' },
      { keys: 'Space / W', action: '跳跃 / 滑翔 / 绳索起跳' },
      { keys: 'W / S', action: '绳索攀爬 / 按住穿下平台' },
      { keys: 'Shift', action: '智能切换火把 / 镐子 / 斧头' },
      { keys: '左键', action: '挖掘 / 攻击 / 使用' },
      { keys: '右键', action: '放置 / 交互' },
      { keys: '1–9 / 滚轮', action: '切换快捷栏' },
    ],
  },
  {
    title: '坐骑与高阶机动',
    accent: '#c084fc',
    icon: '🛸',
    shortcuts: [
      { keys: 'F', action: '发射抓钩' },
      { keys: 'R', action: '铁轨上乘/下矿车，否则史莱姆坐骑' },
      { keys: 'U', action: '宇宙飞碟 UFO 全向悬停' },
      { keys: 'X', action: '解散全部随从' },
    ],
  },
  {
    title: '背包、图鉴与城镇',
    accent: '#fde047',
    icon: '🎒',
    shortcuts: [
      { keys: 'E', action: '背包与分类合成' },
      { keys: 'H', action: '一键喝红药' },
      { keys: 'J', action: '一键喝蓝药' },
      { keys: 'B', action: '一键全 Buff' },
      { keys: 'K', action: '检测当前房屋是否合格' },
      { keys: 'L', action: '11 Boss 与 16 NPC 图鉴' },
      { keys: 'P', action: '四大群落晶塔传送' },
    ],
  },
  {
    title: '世界环境与系统',
    accent: '#34d399',
    icon: '🌍',
    shortcuts: [
      { keys: 'T', action: '切换昼夜' },
      { keys: 'V', action: '切换天气' },
      { keys: '?', action: '打开 / 关闭快捷键指南' },
      { keys: 'Esc', action: '关闭任意弹窗' },
    ],
  },
];

const HELP_GUIDE_STYLE = `<style>
.tr-hg-wrap{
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
.tr-hg-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  margin-bottom:11px;
}
.tr-hg-title{
  font-size:14px;
  font-weight:700;
  letter-spacing:0.04em;
  color:#f8fafc;
}
.tr-hg-sub{
  font-size:11px;
  color:#94a3b8;
  white-space:nowrap;
}
.tr-hg-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:9px;
}
@media (max-width:560px){
  .tr-hg-grid{
    grid-template-columns:1fr;
  }
}
.tr-hg-card{
  position:relative;
  display:flex;
  flex-direction:column;
  gap:6px;
  padding:10px 11px 10px 13px;
  border-radius:9px;
  background:rgba(15,23,42,0.68);
  border:1px solid rgba(148,163,184,0.2);
  overflow:hidden;
}
.tr-hg-card::before{
  content:"";
  position:absolute;
  left:0;
  top:0;
  bottom:0;
  width:3px;
  background:var(--hg-accent,#64748b);
}
.tr-hg-card-title{
  display:flex;
  align-items:center;
  gap:6px;
  font-size:12px;
  font-weight:700;
  color:#f8fafc;
}
.tr-hg-icon{
  font-size:12px;
  line-height:1;
}
.tr-hg-rows{
  display:flex;
  flex-direction:column;
  gap:4px;
}
.tr-hg-row{
  display:flex;
  align-items:baseline;
  gap:8px;
  font-size:11px;
  line-height:1.35;
}
.tr-hg-key{
  flex-shrink:0;
  min-width:66px;
  padding:1px 6px;
  border-radius:5px;
  border:1px solid color-mix(in srgb,var(--hg-accent,#64748b) 55%,transparent);
  background:rgba(2,6,23,0.72);
  color:var(--hg-accent,#e2e8f0);
  font-family:inherit;
  font-size:10px;
  font-weight:700;
  text-align:center;
  white-space:nowrap;
}
.tr-hg-action{
  color:#cbd5e1;
}
</style>`;

/** Returns the dark-fantasy two-by-two hotkey and adventure guide. */
export function renderHelpGuideHtml(): string {
  const cards = HELP_SECTIONS.map((section) => {
    const rows = section.shortcuts
      .map(
        (shortcut) =>
          `<div class="tr-hg-row"><kbd class="tr-hg-key">${shortcut.keys}</kbd><span class="tr-hg-action">${shortcut.action}</span></div>`,
      )
      .join('\n      ');
    return `<article class="tr-hg-card" style="--hg-accent:${section.accent};">
    <div class="tr-hg-card-title"><span class="tr-hg-icon" aria-hidden="true">${section.icon}</span>${section.title}</div>
    <div class="tr-hg-rows">
      ${rows}
    </div>
  </article>`;
  }).join('\n');

  return `${HELP_GUIDE_STYLE}
<section class="tr-hg-wrap" aria-label="快捷键与冒险操作指南">
  <header class="tr-hg-header">
    <div class="tr-hg-title">快捷键与冒险操作指南</div>
    <div class="tr-hg-sub">按 ? 随时打开 / 关闭</div>
  </header>
  <div class="tr-hg-grid">
${cards}
  </div>
</section>`;
}
