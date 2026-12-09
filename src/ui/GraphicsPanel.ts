/**
 * Non-blocking floating graphics & lighting tuning drawer.
 *
 * The panel never dims or blocks the canvas: every slider writes straight to the
 * shared GraphicsSettings store, so the world can be re-lit live while the
 * player drags a slider.
 */

import {
  applyGraphicsPreset,
  getGraphicsSettings,
  GRAPHICS_PRESETS,
  resetGraphicsSettings,
  subscribeGraphicsSettings,
  updateGraphicsSettings,
  type GraphicsPresetId,
  type GraphicsSettings,
} from '../render/GraphicsSettings';

type NumericGraphicsKey = {
  [K in keyof GraphicsSettings]: GraphicsSettings[K] extends number ? K : never;
}[keyof GraphicsSettings];

type BooleanGraphicsKey = {
  [K in keyof GraphicsSettings]: GraphicsSettings[K] extends boolean ? K : never;
}[keyof GraphicsSettings];

type GraphicsControlKey = NumericGraphicsKey | BooleanGraphicsKey;

interface NumericControlSpec {
  readonly kind: 'range';
  readonly key: NumericGraphicsKey;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

interface BooleanControlSpec {
  readonly kind: 'toggle';
  readonly key: BooleanGraphicsKey;
  readonly label: string;
}

type ControlSpec = NumericControlSpec | BooleanControlSpec;

interface SectionSpec {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  readonly accent: string;
  readonly open: boolean;
  readonly controls: readonly ControlSpec[];
}

const NUMERIC_KEYS: readonly NumericGraphicsKey[] = [
  'sunWarmth',
  'shadowCoolness',
  'keyLightIntensity',
  'ambientShadowFloor',
  'aoStrength',
  'bloomIntensity',
  'bloomThreshold',
  'acesExposure',
  'acesContrast',
  'acesSaturation',
  'fogDensity',
  'fogHeight',
  'specularGlintStrength',
  'foliageSwayStrength',
  'ambientLifeDensity',
  'surfaceNoiseStrength',
  'roughnessVariation',
  'rimLightStrength',
  'characterColorBands',
  'characterAmbientTintStrength',
];

const BOOLEAN_KEYS: readonly BooleanGraphicsKey[] = [
  'aoEnabled',
  'bloomEnabled',
  'acesEnabled',
  'fogEnabled',
  'materialDetailEnabled',
  'rimLightEnabled',
  'pixelCharacterShaderEnabled',
  'characterOutlineEnabled',
];

const NUMERIC_KEY_SET: ReadonlySet<string> = new Set<string>(NUMERIC_KEYS);
const BOOLEAN_KEY_SET: ReadonlySet<string> = new Set<string>(BOOLEAN_KEYS);
const PRESET_IDS: ReadonlySet<string> = new Set<string>(
  Object.keys(GRAPHICS_PRESETS),
);

const SECTIONS: readonly SectionSpec[] = [
  {
    id: 'key-light',
    title: '主光与环境冷暖',
    icon: '☀',
    accent: '#fbbf24',
    open: true,
    controls: [
      { kind: 'range', key: 'sunWarmth', label: '主光暖度', min: 0, max: 1, step: 0.01 },
      { kind: 'range', key: 'shadowCoolness', label: '阴影冷度', min: 0, max: 1, step: 0.01 },
      {
        kind: 'range',
        key: 'keyLightIntensity',
        label: '主光强度',
        min: 0.6,
        max: 1.4,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'ambientShadowFloor',
        label: '暗部底光',
        min: 0.06,
        max: 0.34,
        step: 0.01,
      },
    ],
  },
  {
    id: 'ambient-occlusion',
    title: '环境光遮蔽 (AO)',
    icon: '◐',
    accent: '#38bdf8',
    open: false,
    controls: [
      { kind: 'toggle', key: 'aoEnabled', label: '启用 AO / 落地影' },
      { kind: 'range', key: 'aoStrength', label: 'AO 强度', min: 0, max: 1.5, step: 0.01 },
    ],
  },
  {
    id: 'bloom-aces',
    title: '泛光 (Bloom) 与 ACES 调色',
    icon: '✦',
    accent: '#c084fc',
    open: false,
    controls: [
      { kind: 'toggle', key: 'bloomEnabled', label: '启用 Bloom 泛光' },
      {
        kind: 'range',
        key: 'bloomIntensity',
        label: '泛光强度',
        min: 0,
        max: 1.6,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'bloomThreshold',
        label: '泛光阈值',
        min: 0.3,
        max: 0.95,
        step: 0.01,
      },
      { kind: 'toggle', key: 'acesEnabled', label: '启用 ACES 调色' },
      {
        kind: 'range',
        key: 'acesExposure',
        label: 'ACES 曝光',
        min: 0.7,
        max: 1.4,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'acesContrast',
        label: '对比度',
        min: 0.8,
        max: 1.35,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'acesSaturation',
        label: '饱和度',
        min: 0.75,
        max: 1.35,
        step: 0.01,
      },
    ],
  },
  {
    id: 'height-fog',
    title: '远景高度雾 (Height Fog)',
    icon: '≋',
    accent: '#34d399',
    open: false,
    controls: [
      { kind: 'toggle', key: 'fogEnabled', label: '启用高度雾' },
      { kind: 'range', key: 'fogDensity', label: '雾效浓度', min: 0, max: 1.5, step: 0.01 },
      {
        kind: 'range',
        key: 'fogHeight',
        label: '雾层高度',
        min: 0.15,
        max: 0.75,
        step: 0.01,
      },
    ],
  },
  {
    id: 'material-life',
    title: '材质质感与动态生机',
    icon: '✨',
    accent: '#f472b6',
    open: true,
    controls: [
      {
        kind: 'toggle',
        key: 'materialDetailEnabled',
        label: '材质微倒角与拼缝过渡',
      },
      {
        kind: 'range',
        key: 'specularGlintStrength',
        label: '矿石/水面高光闪烁',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'foliageSwayStrength',
        label: '风吹草动与拂草摆幅',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'ambientLifeDensity',
        label: '生态活物与微尘密度',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
    ],
  },
  {
    id: 'surface-shader',
    title: '材质噪点与边缘光 (Shader)',
    icon: '🎨',
    accent: '#38bdf8',
    open: true,
    controls: [
      {
        kind: 'range',
        key: 'surfaceNoiseStrength',
        label: '程序化噪点破重复',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
      {
        kind: 'range',
        key: 'roughnessVariation',
        label: '粗糙度随机反光层次',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
      { kind: 'toggle', key: 'rimLightEnabled', label: '启用角色/物体边缘光' },
      {
        kind: 'range',
        key: 'rimLightStrength',
        label: '柔和边缘光强度',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
    ],
  },
  {
    id: 'character-pixel-shader',
    title: '16-bit 角色像素着色',
    icon: '👾',
    accent: '#a78bfa',
    open: true,
    controls: [
      {
        kind: 'toggle',
        key: 'pixelCharacterShaderEnabled',
        label: '启用 16-bit 角色像素着色',
      },
      {
        kind: 'range',
        key: 'characterColorBands',
        label: '色阶量化档位 (阶)',
        min: 2,
        max: 8,
        step: 1,
      },
      {
        kind: 'toggle',
        key: 'characterOutlineEnabled',
        label: '1px 冷暗色外描边',
      },
      {
        kind: 'range',
        key: 'characterAmbientTintStrength',
        label: '角色柔和环境染色',
        min: 0,
        max: 1.5,
        step: 0.01,
      },
    ],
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

/** Numeric keys whose badge readout is an integer rather than a 2-decimal value. */
const INTEGER_FORMAT_KEYS: ReadonlySet<NumericGraphicsKey> = new Set<NumericGraphicsKey>([
  'characterColorBands',
]);

function formatValue(key: NumericGraphicsKey, value: number): string {
  if (INTEGER_FORMAT_KEYS.has(key)) {
    return String(Math.round(value));
  }
  return value.toFixed(2);
}

function isNumericKey(value: string): value is NumericGraphicsKey {
  return NUMERIC_KEY_SET.has(value);
}

function isBooleanKey(value: string): value is BooleanGraphicsKey {
  return BOOLEAN_KEY_SET.has(value);
}

function isPresetId(value: string | undefined): value is GraphicsPresetId {
  return value !== undefined && PRESET_IDS.has(value);
}

function patchFor(
  key: GraphicsControlKey,
  value: number | boolean,
): Partial<GraphicsSettings> {
  return { [key]: value } as unknown as Partial<GraphicsSettings>;
}

function rangePercent(min: number, max: number, value: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return 0;
  }
  const clamped = Math.min(max, Math.max(min, value));
  return ((clamped - min) / (max - min)) * 100;
}

function percentFromInput(input: HTMLInputElement): number {
  return rangePercent(Number(input.min), Number(input.max), Number(input.value));
}

function isPresetActive(
  presetId: GraphicsPresetId,
  settings: Readonly<GraphicsSettings>,
): boolean {
  const preset = GRAPHICS_PRESETS[presetId];
  return (
    NUMERIC_KEYS.every(
      (key) => Math.abs(settings[key] - preset.values[key]) <= 0.001,
    ) &&
    BOOLEAN_KEYS.every((key) => settings[key] === preset.values[key])
  );
}

function renderControlHtml(
  control: ControlSpec,
  settings: Readonly<GraphicsSettings>,
): string {
  const key = escapeHtml(control.key);
  const label = escapeHtml(control.label);

  if (control.kind === 'toggle') {
    const checked = settings[control.key] ? ' checked' : '';
    return `<label class="tr-gfx-row is-toggle">
        <span class="tr-gfx-label">${label}</span>
        <input class="tr-gfx-check" type="checkbox" data-gfx-input="${key}" data-gfx-key="${key}"${checked} aria-label="${label}">
        <span class="tr-gfx-switch" aria-hidden="true"></span>
      </label>`;
  }

  const value = settings[control.key];
  const percent = rangePercent(control.min, control.max, value);
  return `<label class="tr-gfx-row">
        <span class="tr-gfx-row-top">
          <span class="tr-gfx-label">${label}</span>
          <output class="tr-gfx-value" data-gfx-value="${key}" data-gfx-key="${key}">${formatValue(control.key, value)}</output>
        </span>
        <input
          class="tr-gfx-range"
          type="range"
          data-gfx-input="${key}"
          min="${control.min}"
          max="${control.max}"
          step="${control.step}"
          value="${value}"
          style="--gfx-pct:${percent.toFixed(2)}%"
          aria-label="${label}"
        >
      </label>`;
}

function renderSectionHtml(
  section: SectionSpec,
  settings: Readonly<GraphicsSettings>,
): string {
  const controls = section.controls
    .map((control) => renderControlHtml(control, settings))
    .join('\n      ');
  return `<details class="tr-gfx-section" data-gfx-section="${escapeHtml(section.id)}"${section.open ? ' open' : ''} style="--gfx-accent:${section.accent};">
      <summary class="tr-gfx-summary">
        <span class="tr-gfx-icon" aria-hidden="true">${section.icon}</span>
        <span class="tr-gfx-section-title">${escapeHtml(section.title)}</span>
        <span class="tr-gfx-chevron" aria-hidden="true">▾</span>
      </summary>
      <div class="tr-gfx-controls">
      ${controls}
      </div>
    </details>`;
}

function renderPresetButtons(settings: Readonly<GraphicsSettings>): string {
  return (Object.keys(GRAPHICS_PRESETS) as GraphicsPresetId[])
    .map((presetId) => {
      const preset = GRAPHICS_PRESETS[presetId];
      const active = isPresetActive(presetId, settings);
      return `<button
          type="button"
          class="tr-gfx-preset${active ? ' is-active' : ''}"
          data-gfx-preset="${presetId}"
          aria-pressed="${active ? 'true' : 'false'}"
          title="应用「${escapeHtml(preset.label)}」画面预设"
        >${escapeHtml(preset.label)}</button>`;
    })
    .join('\n      ');
}

function renderPanelHtml(settings: Readonly<GraphicsSettings>): string {
  const sections = SECTIONS.map((section) =>
    renderSectionHtml(section, settings),
  ).join('\n    ');

  return `<div class="tr-gfx-head">
      <div class="tr-gfx-title-wrap">
        <span class="tr-gfx-title">画面与光影调校</span>
        <span class="tr-gfx-sub">LIVE LIGHTING</span>
      </div>
      <div class="tr-gfx-head-actions">
        <button type="button" class="tr-gfx-reset" data-gfx-reset title="恢复默认画面设置">重置</button>
        <button type="button" class="tr-gfx-close" data-gfx-close title="关闭画面调校" aria-label="关闭画面调校">×</button>
      </div>
    </div>
    <div class="tr-gfx-presets" role="group" aria-label="画面预设">
      ${renderPresetButtons(settings)}
    </div>
    <div class="tr-gfx-scroll">
    ${sections}
    </div>
    <div class="tr-gfx-foot">
      <span class="tr-gfx-live" aria-hidden="true">●</span>拖动滑杆实时预览，游戏不会暂停
    </div>`;
}

export const GRAPHICS_PANEL_CSS: string = `
.tr-gfx-panel{
  position:fixed;
  top:142px;
  right:12px;
  width:288px;
  max-height:calc(100vh - 160px);
  z-index:38;
  pointer-events:auto;
  display:flex;
  flex-direction:column;
  color:#e5edf7;
  font-family:"Consolas","Cascadia Mono","Microsoft YaHei",sans-serif;
  background:rgba(8,13,24,0.90);
  backdrop-filter:blur(10px);
  -webkit-backdrop-filter:blur(10px);
  border:1px solid rgba(251,191,36,0.28);
  border-radius:10px;
  box-shadow:0 12px 32px rgba(0,0,0,0.56);
  overflow:hidden;
  user-select:none;
  animation:tr-gfx-in 160ms ease-out;
}
.tr-gfx-panel[hidden]{
  display:none !important;
}
.tr-gfx-header,
.tr-gfx-footer{
  flex-shrink:0;
}
@keyframes tr-gfx-in{
  from{opacity:0;transform:translateX(8px);}
  to{opacity:1;transform:translateX(0);}
}
.tr-gfx-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding:9px 10px 8px 12px;
  border-bottom:1px solid rgba(251,191,36,0.16);
  background:linear-gradient(180deg,rgba(251,191,36,0.08),rgba(251,191,36,0));
  flex-shrink:0;
}
.tr-gfx-title-wrap{
  display:flex;
  flex-direction:column;
  gap:1px;
  min-width:0;
}
.tr-gfx-title{
  font-size:13px;
  font-weight:700;
  letter-spacing:0.04em;
  color:#fde68a;
  white-space:nowrap;
}
.tr-gfx-sub{
  font-size:8px;
  font-weight:700;
  letter-spacing:0.18em;
  color:#64748b;
}
.tr-gfx-head-actions{
  display:flex;
  align-items:center;
  gap:5px;
  flex-shrink:0;
}
.tr-gfx-reset{
  appearance:none;
  cursor:pointer;
  padding:3px 8px;
  border-radius:999px;
  border:1px solid rgba(251,191,36,0.36);
  background:rgba(251,191,36,0.10);
  color:#fde68a;
  font-family:inherit;
  font-size:10px;
  font-weight:700;
  transition:background 120ms ease,border-color 120ms ease;
}
.tr-gfx-reset:hover{
  background:rgba(251,191,36,0.22);
  border-color:rgba(251,191,36,0.62);
}
.tr-gfx-close{
  appearance:none;
  cursor:pointer;
  width:20px;
  height:20px;
  display:flex;
  align-items:center;
  justify-content:center;
  padding:0;
  border-radius:6px;
  border:1px solid rgba(148,163,184,0.3);
  background:rgba(15,23,42,0.8);
  color:#cbd5e1;
  font-family:inherit;
  font-size:13px;
  line-height:1;
  transition:color 120ms ease,border-color 120ms ease;
}
.tr-gfx-close:hover{
  color:#fecaca;
  border-color:rgba(248,113,113,0.6);
}
.tr-gfx-reset:focus-visible,
.tr-gfx-close:focus-visible,
.tr-gfx-preset:focus-visible,
.tr-gfx-range:focus-visible{
  outline:2px solid rgba(251,191,36,0.75);
  outline-offset:1px;
}
.tr-gfx-presets{
  display:flex;
  gap:5px;
  padding:8px 10px;
  border-bottom:1px solid rgba(148,163,184,0.12);
  flex-shrink:0;
}
.tr-gfx-preset{
  flex:1 1 0;
  min-width:0;
  appearance:none;
  cursor:pointer;
  padding:4px 2px;
  border-radius:999px;
  border:1px solid rgba(148,163,184,0.26);
  background:rgba(15,23,42,0.78);
  color:#cbd5e1;
  font-family:inherit;
  font-size:10px;
  font-weight:700;
  white-space:nowrap;
  transition:background 120ms ease,border-color 120ms ease,color 120ms ease;
}
.tr-gfx-preset:hover{
  border-color:rgba(251,191,36,0.5);
  color:#fde68a;
}
.tr-gfx-preset.is-active{
  color:#0b1220;
  background:linear-gradient(180deg,#fde68a,#fbbf24);
  border-color:#fbbf24;
  box-shadow:0 0 10px rgba(251,191,36,0.32);
}
.tr-gfx-scroll{
  flex:1 1 auto;
  min-height:0;
  overflow-y:auto;
  overflow-x:hidden;
  overscroll-behavior:contain;
  display:flex;
  flex-direction:column;
  gap:8px;
  padding:8px 2px 9px 10px;
  scrollbar-width:thin;
  scrollbar-color:rgba(246,200,95,0.35) transparent;
}
.tr-gfx-scroll::-webkit-scrollbar{
  width:5px;
}
.tr-gfx-scroll::-webkit-scrollbar-thumb{
  background:rgba(246,200,95,0.35);
  border-radius:3px;
}
.tr-gfx-scroll::-webkit-scrollbar-track{
  background:transparent;
}
.tr-gfx-section{
  flex-shrink:0;
  border:1px solid rgba(148,163,184,0.16);
  border-left:2px solid var(--gfx-accent,#fbbf24);
  border-radius:7px;
  background:rgba(15,23,42,0.5);
  overflow:visible;
}
.tr-gfx-summary{
  display:flex;
  align-items:center;
  gap:6px;
  padding:6px 8px;
  cursor:pointer;
  list-style:none;
  font-size:11px;
  font-weight:700;
  color:#e2e8f0;
}
.tr-gfx-summary::-webkit-details-marker{
  display:none;
}
.tr-gfx-summary:hover{
  background:rgba(148,163,184,0.08);
}
.tr-gfx-icon{
  color:var(--gfx-accent,#fbbf24);
  font-size:11px;
  line-height:1;
}
.tr-gfx-section-title{
  flex:1 1 auto;
  min-width:0;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.tr-gfx-chevron{
  color:#64748b;
  font-size:9px;
  transition:transform 140ms ease;
}
.tr-gfx-section[open] .tr-gfx-chevron{
  transform:rotate(180deg);
}
.tr-gfx-controls{
  display:flex;
  flex-direction:column;
  gap:7px;
  padding:2px 9px 9px;
}
.tr-gfx-row{
  display:flex;
  flex-direction:column;
  gap:3px;
  cursor:pointer;
}
.tr-gfx-row-top{
  display:flex;
  align-items:baseline;
  justify-content:space-between;
  gap:8px;
}
.tr-gfx-label{
  font-size:10.5px;
  color:#cbd5e1;
  line-height:1.3;
}
.tr-gfx-value{
  flex-shrink:0;
  min-width:34px;
  padding:0 4px;
  border-radius:4px;
  background:rgba(2,6,23,0.72);
  border:1px solid rgba(251,191,36,0.22);
  color:#fde68a;
  font-family:"Consolas","Cascadia Mono",monospace;
  font-size:10px;
  font-weight:700;
  text-align:right;
  line-height:1.5;
}
.tr-gfx-range{
  appearance:none;
  -webkit-appearance:none;
  width:100%;
  height:14px;
  margin:0;
  background:transparent;
  cursor:pointer;
}
.tr-gfx-range::-webkit-slider-runnable-track{
  height:4px;
  border-radius:999px;
  background:linear-gradient(90deg,#fbbf24 0 var(--gfx-pct,50%),rgba(100,116,139,0.36) var(--gfx-pct,50%) 100%);
  box-shadow:inset 0 0 0 1px rgba(2,6,23,0.6);
}
.tr-gfx-range::-webkit-slider-thumb{
  -webkit-appearance:none;
  appearance:none;
  width:12px;
  height:12px;
  margin-top:-4px;
  border-radius:50%;
  border:2px solid #0b1220;
  background:#fde68a;
  box-shadow:0 0 0 1px rgba(251,191,36,0.8),0 0 8px rgba(251,191,36,0.45);
  transition:transform 100ms ease;
}
.tr-gfx-range:hover::-webkit-slider-thumb,
.tr-gfx-range:active::-webkit-slider-thumb{
  transform:scale(1.12);
}
.tr-gfx-range::-moz-range-track{
  height:4px;
  border-radius:999px;
  background:rgba(100,116,139,0.36);
}
.tr-gfx-range::-moz-range-progress{
  height:4px;
  border-radius:999px;
  background:#fbbf24;
}
.tr-gfx-range::-moz-range-thumb{
  width:10px;
  height:10px;
  border-radius:50%;
  border:2px solid #0b1220;
  background:#fde68a;
  box-shadow:0 0 0 1px rgba(251,191,36,0.8);
}
.tr-gfx-row.is-toggle{
  position:relative;
  flex-direction:row;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding:1px 0;
}
.tr-gfx-row.is-toggle .tr-gfx-label{
  flex:1 1 auto;
}
.tr-gfx-check{
  position:absolute;
  width:1px;
  height:1px;
  opacity:0;
  pointer-events:none;
}
.tr-gfx-switch{
  position:relative;
  flex-shrink:0;
  width:30px;
  height:16px;
  border-radius:999px;
  border:1px solid rgba(148,163,184,0.38);
  background:rgba(51,65,85,0.7);
  transition:background 120ms ease,border-color 120ms ease;
}
.tr-gfx-switch::after{
  content:"";
  position:absolute;
  top:2px;
  left:2px;
  width:10px;
  height:10px;
  border-radius:50%;
  background:#94a3b8;
  transition:transform 140ms ease,background 120ms ease;
}
.tr-gfx-check:checked + .tr-gfx-switch{
  background:rgba(251,191,36,0.85);
  border-color:#fbbf24;
}
.tr-gfx-check:checked + .tr-gfx-switch::after{
  transform:translateX(14px);
  background:#0b1220;
}
.tr-gfx-check:focus-visible + .tr-gfx-switch{
  outline:2px solid rgba(251,191,36,0.75);
  outline-offset:1px;
}
.tr-gfx-foot{
  display:flex;
  align-items:center;
  gap:5px;
  padding:6px 11px 7px;
  border-top:1px solid rgba(148,163,184,0.12);
  background:rgba(2,6,23,0.42);
  font-size:9px;
  color:#64748b;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  flex-shrink:0;
}
.tr-gfx-live{
  color:#34d399;
  font-size:8px;
  animation:tr-gfx-pulse 1.8s ease-in-out infinite;
}
@keyframes tr-gfx-pulse{
  0%,100%{opacity:0.45;}
  50%{opacity:1;}
}
@media (max-width:720px){
  .tr-gfx-panel{
    top:128px;
    right:8px;
    width:min(288px,calc(100vw - 16px));
    max-height:calc(100vh - 160px);
  }
}
@media (max-height:620px){
  .tr-gfx-panel{
    max-height:calc(100vh - 160px);
  }
}
`;

/** A fixed, non-modal side drawer that edits the live GraphicsSettings store. */
export class GraphicsPanel {
  private readonly root: HTMLDivElement;
  private readonly styleEl: HTMLStyleElement;
  private readonly abort = new AbortController();
  private readonly inputByKey = new Map<GraphicsControlKey, HTMLInputElement>();
  private readonly readoutByKey = new Map<NumericGraphicsKey, HTMLOutputElement>();
  private readonly presetButtons = new Map<GraphicsPresetId, HTMLButtonElement>();
  private readonly unsubscribe: () => void;
  private destroyed = false;

  constructor(parent: HTMLElement) {
    this.styleEl = document.createElement('style');
    this.styleEl.textContent = GRAPHICS_PANEL_CSS;
    document.head.appendChild(this.styleEl);

    this.root = document.createElement('div');
    this.root.className = 'tr-gfx-panel';
    this.root.hidden = true;
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', '画面与光影调校');
    this.root.innerHTML = renderPanelHtml(getGraphicsSettings());

    this.registerControls();
    this.bindEvents();
    parent.appendChild(this.root);

    this.unsubscribe = subscribeGraphicsSettings((settings) => {
      this.syncFromSettings(settings);
    });
    this.syncFromSettings(getGraphicsSettings());
  }

  toggle(): void {
    if (this.destroyed) {
      return;
    }
    if (this.root.hidden) {
      this.open();
    } else {
      this.close();
    }
  }

  open(): void {
    if (this.destroyed) {
      return;
    }
    this.root.hidden = false;
    this.syncFromSettings(getGraphicsSettings());
  }

  close(): void {
    if (this.destroyed) {
      return;
    }
    this.root.hidden = true;
  }

  isOpen(): boolean {
    return !this.destroyed && !this.root.hidden;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.unsubscribe();
    this.abort.abort();
    this.inputByKey.clear();
    this.readoutByKey.clear();
    this.presetButtons.clear();
    this.root.remove();
    this.styleEl.remove();
  }

  private bindEvents(): void {
    const options: AddEventListenerOptions = { signal: this.abort.signal };
    this.root.addEventListener('click', this.handleClick, options);
    this.root.addEventListener('input', this.handleInput, options);
    this.root.addEventListener('mousedown', this.stopPropagation, options);
    this.root.addEventListener('pointerdown', this.stopPropagation, options);
    this.root.addEventListener('wheel', this.stopPropagation, options);
    this.root.addEventListener('keydown', this.stopPropagation, options);
  }

  private registerControls(): void {
    this.inputByKey.clear();
    this.readoutByKey.clear();
    this.presetButtons.clear();

    this.root
      .querySelectorAll<HTMLInputElement>('[data-gfx-input]')
      .forEach((input) => {
        const key = input.dataset.gfxInput;
        if (key === undefined) {
          return;
        }
        if (isNumericKey(key)) {
          this.inputByKey.set(key, input);
          const readout = this.root.querySelector<HTMLOutputElement>(
            `[data-gfx-value="${key}"]`,
          );
          if (readout !== null) {
            this.readoutByKey.set(key, readout);
          }
        } else if (isBooleanKey(key)) {
          this.inputByKey.set(key, input);
        }
      });

    this.root
      .querySelectorAll<HTMLButtonElement>('[data-gfx-preset]')
      .forEach((button) => {
        const presetId = button.dataset.gfxPreset;
        if (isPresetId(presetId)) {
          this.presetButtons.set(presetId, button);
        }
      });
  }

  private syncFromSettings(settings: Readonly<GraphicsSettings>): void {
    for (const key of NUMERIC_KEYS) {
      const value = settings[key];
      const input = this.inputByKey.get(key);
      if (input !== undefined) {
        input.value = String(value);
        input.style.setProperty('--gfx-pct', `${percentFromInput(input)}%`);
      }
      const readout = this.readoutByKey.get(key);
      if (readout !== undefined) {
        readout.textContent = formatValue(key, value);
      }
    }

    for (const key of BOOLEAN_KEYS) {
      const input = this.inputByKey.get(key);
      if (input !== undefined) {
        input.checked = settings[key];
      }
    }

    for (const [presetId, button] of this.presetButtons) {
      const active = isPresetActive(presetId, settings);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  private readonly handleInput = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const key = target.dataset.gfxInput;
    if (key === undefined) {
      return;
    }

    if (isNumericKey(key)) {
      const value = Number(target.value);
      if (Number.isFinite(value)) {
        updateGraphicsSettings(patchFor(key, value));
      }
      return;
    }
    if (isBooleanKey(key)) {
      updateGraphicsSettings(patchFor(key, target.checked));
    }
  };

  private readonly handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const presetButton = target.closest<HTMLButtonElement>('[data-gfx-preset]');
    if (presetButton !== null) {
      const presetId = presetButton.dataset.gfxPreset;
      if (isPresetId(presetId)) {
        applyGraphicsPreset(presetId);
      }
      presetButton.blur();
      return;
    }

    const resetButton = target.closest<HTMLButtonElement>('[data-gfx-reset]');
    if (resetButton !== null) {
      resetGraphicsSettings();
      resetButton.blur();
      return;
    }

    if (target.closest('[data-gfx-close]') !== null) {
      this.close();
    }
  };

  private readonly stopPropagation = (event: Event): void => {
    event.stopPropagation();
  };
}
