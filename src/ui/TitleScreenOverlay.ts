import type {
  CharacterDifficulty,
  CharacterProfile,
  PlayerAppearance,
  WorldDifficultyKind,
  WorldEvilType,
  WorldProfile,
  WorldSizeKind,
} from '../types';
import {
  CHARACTER_DIFFICULTY_LABELS,
  createCharacterProfile,
  createDefaultAppearance,
  createWorldProfile,
  deleteCharacterProfile,
  deleteWorldProfile,
  ensureDefaultProfiles,
  HAIR_COLOR_PRESETS,
  HAIR_STYLE_LABELS,
  loadCharacterProfiles,
  loadWorldProfiles,
  PANTS_COLOR_PRESETS,
  parseSpecialWorldSeed,
  SHIRT_COLOR_PRESETS,
  SKIN_COLOR_PRESETS,
  SPECIAL_SEED_LABELS,
  WORLD_DIFFICULTY_LABELS,
  WORLD_SIZE_LABELS,
} from '../systems/ProfileAndTitleSystem';

/**
 * v2.31.0 Classic Terraria Title Screen Overlay:
 * - Main Menu -> Character Select / Live Appearance Creator -> World Select / Creator
 * - Allows carrying the exact same character & gear across multiple worlds!
 */

type TitleView = 'main' | 'characters' | 'create_character' | 'worlds' | 'create_world';

export interface TitleScreenLaunchPayload {
  character: CharacterProfile;
  world: WorldProfile;
}

export class TitleScreenOverlay {
  private readonly root: HTMLDivElement;
  private view: TitleView = 'main';
  private selectedCharacter: CharacterProfile | null = null;
  private draftAppearance: PlayerAppearance = createDefaultAppearance();
  private draftCharName = '新冒险家';
  private draftCharDiff: CharacterDifficulty = 'classic';
  private draftWorldName = '新的泰拉世界';
  private draftWorldSeed = '';
  private draftWorldSize: WorldSizeKind = 'small';
  private draftWorldEvil: WorldEvilType = 'corruption';
  private draftWorldDiff: WorldDifficultyKind = 'classic';
  private readonly onLaunch: (payload: TitleScreenLaunchPayload) => void;

  constructor(onLaunch: (payload: TitleScreenLaunchPayload) => void) {
    this.onLaunch = onLaunch;
    const { characters } = ensureDefaultProfiles();
    this.selectedCharacter = characters[0] ?? null;

    this.root = document.createElement('div');
    this.root.id = 'terraria-title-screen';
    this.root.style.cssText =
      'position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(180deg,rgba(15,23,42,0.52) 0%,rgba(15,23,42,0.78) 100%);backdrop-filter:blur(3px);font-family:"Microsoft YaHei",system-ui,sans-serif;color:#f8fafc;padding:16px;box-sizing:border-box;';
    document.body.appendChild(this.root);
    this.render();
  }

  show(initialView: TitleView = 'main'): void {
    this.view = initialView;
    this.root.style.display = 'flex';
    this.render();
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  private render(): void {
    const { characters, worlds } = ensureDefaultProfiles();
    if (
      !this.selectedCharacter ||
      !characters.some((c) => c.id === this.selectedCharacter?.id)
    ) {
      this.selectedCharacter = characters[0] ?? null;
    }

    if (this.view === 'main') {
      const quickChar = this.selectedCharacter ?? characters[0];
      const quickWorld = worlds[0];
      this.root.innerHTML = `
        <div style="text-align:center;max-width:520px;width:100%;">
          <div style="font-size:44px;font-weight:900;letter-spacing:3px;color:#86efac;text-shadow:0 4px 0 #14532d,0 0 24px rgba(34,197,94,0.55);margin-bottom:6px;">我拉的世</div>
          <div style="font-size:13px;color:#cbd5e1;letter-spacing:2px;margin-bottom:28px;">TERRARIA SANDBOX · v2.34.1</div>
          <div style="display:flex;flex-direction:column;gap:12px;background:rgba(15,23,42,0.84);border:2px solid #475569;border-radius:14px;padding:22px;box-shadow:0 16px 40px rgba(0,0,0,0.45);">
            <button data-action="quick-play" style="padding:14px 18px;font-size:17px;font-weight:800;border-radius:10px;border:2px solid #4ade80;background:linear-gradient(180deg,#22c55e,#15803d);color:#fff;cursor:pointer;">▶ 快速继续（${quickChar.name} → ${quickWorld.name}）</button>
            <button data-action="go-characters" style="padding:13px 18px;font-size:16px;font-weight:700;border-radius:10px;border:2px solid #60a5fa;background:linear-gradient(180deg,#2563eb,#1d4ed8);color:#fff;cursor:pointer;">👤 单人游戏（选择/创建人物与世界）</button>
            <div style="font-size:12px;color:#94a3b8;margin-top:4px;">支持多人物独立捏人存档 · 同一人物可携装备跨多个世界冒险</div>
          </div>
        </div>
      `;
    } else if (this.view === 'characters') {
      const cards = characters
        .map(
          (c) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border-radius:10px;background:rgba(30,41,59,0.92);border:2px solid ${c.id === this.selectedCharacter?.id ? '#facc15' : '#475569'};">
            <div style="display:flex;align-items:center;gap:12px;">
              ${this.renderMiniAvatar(c.appearance)}
              <div>
                <div style="font-weight:800;font-size:15px;">${c.name} <span style="font-size:11px;padding:2px 6px;border-radius:6px;background:#334155;color:#fde047;margin-left:4px;">${CHARACTER_DIFFICULTY_LABELS[c.difficulty]}</span></div>
                <div style="font-size:12px;color:#94a3b8;margin-top:3px;">❤ ${c.maxHp} · 💧 ${c.maxMana} · 🪙 ${c.coins}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;">
              <button data-select-char="${c.id}" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#fff;font-weight:700;cursor:pointer;">选择人物</button>
              ${characters.length > 1 ? `<button data-del-char="${c.id}" style="padding:8px 10px;border-radius:8px;border:none;background:#ef4444;color:#fff;cursor:pointer;">删</button>` : ''}
            </div>
          </div>`,
        )
        .join('');
      this.root.innerHTML = `
        <div style="max-width:640px;width:100%;background:rgba(15,23,42,0.92);border:2px solid #475569;border-radius:14px;padding:20px;max-height:86vh;overflow:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div style="font-size:20px;font-weight:800;color:#fde047;">👤 选择人物</div>
            <div style="display:flex;gap:8px;">
              <button data-action="new-char" style="padding:8px 14px;border-radius:8px;border:none;background:#3b82f6;color:#fff;font-weight:700;cursor:pointer;">+ 新建人物</button>
              <button data-action="back-main" style="padding:8px 12px;border-radius:8px;border:1px solid #64748b;background:transparent;color:#cbd5e1;cursor:pointer;">返回</button>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">${cards}</div>
        </div>
      `;
    } else if (this.view === 'create_character') {
      const swatchRow = (
        label: string,
        attr: string,
        colors: readonly string[],
        current: string,
      ) => `
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="width:52px;font-size:12px;color:#cbd5e1;">${label}</span>
          ${colors
            .map(
              (hex) =>
                `<button data-swatch="${attr}" data-color="${hex}" style="width:24px;height:24px;border-radius:6px;background:${hex};border:2px solid ${hex === current ? '#fde047' : '#334155'};cursor:pointer;"></button>`,
            )
            .join('')}
        </div>`;

      this.root.innerHTML = `
        <div style="max-width:600px;width:100%;background:rgba(15,23,42,0.94);border:2px solid #60a5fa;border-radius:14px;padding:20px;max-height:88vh;overflow:auto;">
          <div style="font-size:20px;font-weight:800;color:#93c5fd;margin-bottom:14px;">✨ 创建新人物（捏人）</div>
          <div style="display:flex;gap:18px;align-items:center;margin-bottom:14px;">
            ${this.renderMiniAvatar(this.draftAppearance, 2)}
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <input id="tr-char-name" value="${this.draftCharName}" placeholder="输入人物名称" style="padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:14px;" />
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${(['classic', 'journey', 'mediumcore', 'hardcore'] as CharacterDifficulty[])
                  .map(
                    (d) =>
                      `<button data-char-diff="${d}" style="padding:6px 10px;border-radius:6px;border:1px solid ${this.draftCharDiff === d ? '#fde047' : '#475569'};background:${this.draftCharDiff === d ? '#1d4ed8' : '#1e293b'};color:#fff;font-size:12px;cursor:pointer;">${CHARACTER_DIFFICULTY_LABELS[d]}</button>`,
                  )
                  .join('')}
              </div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="width:52px;font-size:12px;color:#cbd5e1;">发型</span>
              ${HAIR_STYLE_LABELS.map(
                (h, i) =>
                  `<button data-hair-style="${i}" style="padding:4px 8px;border-radius:6px;border:1px solid ${this.draftAppearance.hairStyle === i ? '#fde047' : '#475569'};background:#1e293b;color:#fff;font-size:12px;cursor:pointer;">${h}</button>`,
              ).join('')}
            </div>
            ${swatchRow('发色', 'hairColor', HAIR_COLOR_PRESETS, this.draftAppearance.hairColor)}
            ${swatchRow('肤色', 'skinColor', SKIN_COLOR_PRESETS, this.draftAppearance.skinColor)}
            ${swatchRow('上衣', 'shirtColor', SHIRT_COLOR_PRESETS, this.draftAppearance.shirtColor)}
            ${swatchRow('裤子', 'pantsColor', PANTS_COLOR_PRESETS, this.draftAppearance.pantsColor)}
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button data-action="go-characters" style="padding:8px 14px;border-radius:8px;border:1px solid #64748b;background:transparent;color:#cbd5e1;cursor:pointer;">取消</button>
            <button data-action="confirm-create-char" style="padding:8px 18px;border-radius:8px;border:none;background:#22c55e;color:#fff;font-weight:700;cursor:pointer;">创建人物</button>
          </div>
        </div>
      `;
    } else if (this.view === 'worlds') {
      const charName = this.selectedCharacter?.name ?? '冒险家';
      const cards = worlds
        .map(
          (w) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border-radius:10px;background:rgba(30,41,59,0.92);border:2px solid #475569;">
            <div>
              <div style="font-weight:800;font-size:15px;">${w.name}
                <span style="font-size:11px;padding:2px 6px;border-radius:6px;background:${w.evilType === 'crimson' ? '#7f1d1d' : '#4c1d95'};color:#fff;margin-left:4px;">${w.evilType === 'crimson' ? '猩红' : '腐化'}</span>
                <span style="font-size:11px;padding:2px 6px;border-radius:6px;background:#334155;color:#fde047;margin-left:4px;">${WORLD_DIFFICULTY_LABELS[w.difficulty]}</span>
              </div>
              <div style="font-size:12px;color:#94a3b8;margin-top:3px;">${WORLD_SIZE_LABELS[w.size]} · 种子 ${w.seedText} · ${SPECIAL_SEED_LABELS[w.specialSeed]}</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button data-enter-world="${w.id}" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#fff;font-weight:700;cursor:pointer;">进入世界</button>
              ${worlds.length > 1 ? `<button data-del-world="${w.id}" style="padding:8px 10px;border-radius:8px;border:none;background:#ef4444;color:#fff;cursor:pointer;">删</button>` : ''}
            </div>
          </div>`,
        )
        .join('');
      this.root.innerHTML = `
        <div style="max-width:660px;width:100%;background:rgba(15,23,42,0.92);border:2px solid #475569;border-radius:14px;padding:20px;max-height:86vh;overflow:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div style="font-size:20px;font-weight:800;color:#86efac;">🌍 选择世界（当前人物：${charName}）</div>
            <div style="display:flex;gap:8px;">
              <button data-action="new-world" style="padding:8px 14px;border-radius:8px;border:none;background:#3b82f6;color:#fff;font-weight:700;cursor:pointer;">+ 新建世界</button>
              <button data-action="go-characters" style="padding:8px 12px;border-radius:8px;border:1px solid #64748b;background:transparent;color:#cbd5e1;cursor:pointer;">换人物</button>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">${cards}</div>
        </div>
      `;
    } else if (this.view === 'create_world') {
      const seedPreview = parseSpecialWorldSeed(this.draftWorldSeed);
      this.root.innerHTML = `
        <div style="max-width:600px;width:100%;background:rgba(15,23,42,0.94);border:2px solid #4ade80;border-radius:14px;padding:20px;max-height:88vh;overflow:auto;">
          <div style="font-size:20px;font-weight:800;color:#86efac;margin-bottom:14px;">🌍 创建新世界</div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
            <input id="tr-world-name" value="${this.draftWorldName}" placeholder="输入世界名称" style="padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;" />
            <input id="tr-world-seed" value="${this.draftWorldSeed}" placeholder="种子（留空随机，或输入彩蛋：drunk world / for the worthy / getfixedboi）" style="padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;" />
            <div style="font-size:12px;color:#fde047;">当前识别：${SPECIAL_SEED_LABELS[seedPreview.specialSeed]}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${(['small', 'medium', 'large'] as WorldSizeKind[])
                .map(
                  (sz) =>
                    `<button data-world-size="${sz}" style="padding:6px 10px;border-radius:6px;border:1px solid ${this.draftWorldSize === sz ? '#fde047' : '#475569'};background:#1e293b;color:#fff;font-size:12px;cursor:pointer;">${WORLD_SIZE_LABELS[sz]}</button>`,
                )
                .join('')}
              ${(['corruption', 'crimson'] as WorldEvilType[])
                .map(
                  (ev) =>
                    `<button data-world-evil="${ev}" style="padding:6px 10px;border-radius:6px;border:1px solid ${this.draftWorldEvil === ev ? '#fde047' : '#475569'};background:${ev === 'crimson' ? '#7f1d1d' : '#4c1d95'};color:#fff;font-size:12px;cursor:pointer;">${ev === 'crimson' ? '猩红之地' : '腐化之地'}</button>`,
                )
                .join('')}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${(['classic', 'expert', 'master', 'journey'] as WorldDifficultyKind[])
                .map(
                  (df) =>
                    `<button data-world-diff="${df}" style="padding:6px 10px;border-radius:6px;border:1px solid ${this.draftWorldDiff === df ? '#fde047' : '#475569'};background:#1e293b;color:#fff;font-size:12px;cursor:pointer;">${WORLD_DIFFICULTY_LABELS[df]}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button data-action="go-worlds" style="padding:8px 14px;border-radius:8px;border:1px solid #64748b;background:transparent;color:#cbd5e1;cursor:pointer;">取消</button>
            <button data-action="confirm-create-world" style="padding:8px 18px;border-radius:8px;border:none;background:#22c55e;color:#fff;font-weight:700;cursor:pointer;">创建世界</button>
          </div>
        </div>
      `;
    }

    this.bindEvents();
  }

  private renderMiniAvatar(app: PlayerAppearance, scale = 1): string {
    const w = 28 * scale;
    const h = 42 * scale;
    return `
      <div style="width:${w}px;height:${h}px;background:rgba(15,23,42,0.7);border:2px solid #64748b;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;flex-shrink:0;">
        <div style="width:${14 * scale}px;height:${5 * scale}px;background:${app.hairStyle === 4 ? app.skinColor : app.hairColor};border:1px solid #141016;"></div>
        <div style="width:${12 * scale}px;height:${8 * scale}px;background:${app.skinColor};border:1px solid #141016;"></div>
        <div style="width:${14 * scale}px;height:${10 * scale}px;background:${app.shirtColor};border:1px solid #141016;"></div>
        <div style="width:${12 * scale}px;height:${8 * scale}px;background:${app.pantsColor};border:1px solid #141016;"></div>
      </div>`;
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.action;
        if (action === 'quick-play') {
          const { characters, worlds } = ensureDefaultProfiles();
          this.hide();
          this.onLaunch({
            character: this.selectedCharacter ?? characters[0],
            world: worlds[0],
          });
          return;
        }
        if (action === 'back-main') {
          this.view = 'main';
          this.render();
          return;
        }
        if (action === 'go-characters') {
          this.view = 'characters';
          this.render();
          return;
        }
        if (action === 'go-worlds') {
          this.view = 'worlds';
          this.render();
          return;
        }
        if (action === 'new-char') {
          this.draftAppearance = createDefaultAppearance();
          this.draftCharName = `冒险家 ${loadCharacterProfiles().length + 1}`;
          this.view = 'create_character';
          this.render();
          return;
        }
        if (action === 'confirm-create-char') {
          const nameInput = this.root.querySelector<HTMLInputElement>('#tr-char-name');
          const created = createCharacterProfile({
            name: nameInput?.value || this.draftCharName,
            difficulty: this.draftCharDiff,
            appearance: this.draftAppearance,
          });
          this.selectedCharacter = created;
          this.view = 'worlds';
          this.render();
          return;
        }
        if (action === 'new-world') {
          this.draftWorldName = `泰拉世界 ${loadWorldProfiles().length + 1}`;
          this.draftWorldSeed = '';
          this.view = 'create_world';
          this.render();
          return;
        }
        if (action === 'confirm-create-world') {
          const nameInput = this.root.querySelector<HTMLInputElement>('#tr-world-name');
          const seedInput = this.root.querySelector<HTMLInputElement>('#tr-world-seed');
          createWorldProfile({
            name: nameInput?.value || this.draftWorldName,
            seedText: seedInput?.value || undefined,
            size: this.draftWorldSize,
            evilType: this.draftWorldEvil,
            difficulty: this.draftWorldDiff,
          });
          this.view = 'worlds';
          this.render();
          return;
        }

        if (btn.dataset.selectChar) {
          const found = loadCharacterProfiles().find(
            (c) => c.id === btn.dataset.selectChar,
          );
          if (found) {
            this.selectedCharacter = found;
            this.view = 'worlds';
            this.render();
          }
          return;
        }
        if (btn.dataset.delChar) {
          deleteCharacterProfile(btn.dataset.delChar);
          this.render();
          return;
        }
        if (btn.dataset.enterWorld) {
          const world = loadWorldProfiles().find(
            (w) => w.id === btn.dataset.enterWorld,
          );
          const { characters } = ensureDefaultProfiles();
          const character = this.selectedCharacter ?? characters[0];
          if (world && character) {
            this.hide();
            this.onLaunch({ character, world });
          }
          return;
        }
        if (btn.dataset.delWorld) {
          deleteWorldProfile(btn.dataset.delWorld);
          this.render();
          return;
        }
        if (btn.dataset.charDiff) {
          const nameInput = this.root.querySelector<HTMLInputElement>('#tr-char-name');
          if (nameInput) this.draftCharName = nameInput.value;
          this.draftCharDiff = btn.dataset.charDiff as CharacterDifficulty;
          this.render();
          return;
        }
        if (btn.dataset.hairStyle) {
          const nameInput = this.root.querySelector<HTMLInputElement>('#tr-char-name');
          if (nameInput) this.draftCharName = nameInput.value;
          this.draftAppearance.hairStyle = Number(btn.dataset.hairStyle);
          this.render();
          return;
        }
        if (btn.dataset.swatch && btn.dataset.color) {
          const nameInput = this.root.querySelector<HTMLInputElement>('#tr-char-name');
          if (nameInput) this.draftCharName = nameInput.value;
          const key = btn.dataset.swatch as keyof PlayerAppearance;
          if (key !== 'hairStyle') {
            this.draftAppearance[key] = btn.dataset.color;
          }
          this.render();
          return;
        }
        if (btn.dataset.worldSize) {
          this.draftWorldSize = btn.dataset.worldSize as WorldSizeKind;
          this.render();
          return;
        }
        if (btn.dataset.worldEvil) {
          this.draftWorldEvil = btn.dataset.worldEvil as WorldEvilType;
          this.render();
          return;
        }
        if (btn.dataset.worldDiff) {
          this.draftWorldDiff = btn.dataset.worldDiff as WorldDifficultyKind;
          this.render();
          return;
        }
      };
    });
  }
}
