import {
  ACCESSORY_SLOTS,
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  STORAGE_CHEST_SIZE,
  TILE_SIZE,
} from '../constants';
import type {
  GameState,
  InventorySlot,
  ItemId,
  PlayerState,
  PylonBiome,
  RecipeDef,
  StorageChestData,
  WeatherKind,
} from '../types';
import { BGM_TRACK_LABELS, type BgmTrackId } from '../audio/SoundEngine';
import {
  canCraft,
  countItem,
  findStorageChest,
  getPlayerDefense,
  isNearWorkbench,
} from '../systems/InventorySystem';
import { getWeatherLabel } from '../systems/WeatherSystem';
import { getInvasionLabel } from '../systems/InvasionSystem';
import { renderBossChecklistHtml } from './BossChecklist';
import { renderNpcDirectoryHtml } from './NpcDirectory';
import {
  getShopOffersForNpc,
  getShopTitleForNpc,
} from '../systems/TownNpcExtras';
import { getMinionCap } from '../systems/MinionSystem';
import { renderPylonNetworkHtml } from '../systems/PylonSystem';
import {
  PILLAR_META,
  getNearestActivePillar,
} from '../systems/LunarPillarsSystem';

export interface HudActions {
  onToggleInventory: () => void;
  onToggleChecklist?: () => void;
  onCloseChecklist?: () => void;
  onCraft: (recipeId: string) => void;
  onSlotClick: (slotIndex: number) => void;
  onUnequipAccessory: (accIndex: number) => void;
  onSave: () => void;
  onNewWorld: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onCycleWeather?: () => void;
  onToggleExpertMode?: () => void;
  onCloseVictory: () => void;
  onBuyOffer: (offerId: string) => void;
  onCloseShop: () => void;
  onCloseDialogue: () => void;
  onGrantV2Kit?: () => void;
  onSortInventory: () => void;
  onQuickStack: () => void;
  onTrashSlot: (slotIndex: number) => void;
  onRestoreTrash: () => void;
  onDepositToChest: (invSlotIndex: number) => void;
  onWithdrawFromChest: (chestSlotIndex: number) => void;
  onCloseStorageChest: () => void;
  onTogglePylons?: () => void;
  onClosePylons?: () => void;
  onTeleportPylon?: (biome: PylonBiome) => void;
}

const HUD_CSS = `
.tr-hud-root {
  position: absolute;
  inset: 0;
  z-index: 30;
  pointer-events: none;
  color: #e5edf7;
  font-family: "Consolas", "Cascadia Mono", "Microsoft YaHei", monospace;
  font-size: 12px;
  line-height: 1.35;
  -webkit-font-smoothing: none;
}
.tr-hud-root [hidden] { display: none !important; }
.tr-hud-root button { font-family: inherit; }
.tr-toolbar {
  position: absolute;
  top: 10px;
  right: 12px;
  display: flex;
  gap: 4px;
  z-index: 60;
  pointer-events: auto;
}
.tr-toolbar button {
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(7, 11, 20, 0.68);
  color: #dbe6f3;
  font-size: 11px;
  letter-spacing: 0.02em;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.tr-toolbar button:hover {
  background: rgba(24, 36, 54, 0.9);
  border-color: rgba(251, 191, 36, 0.55);
  color: #fde68a;
}
.tr-toolbar button.is-active {
  border-color: rgba(251, 191, 36, 0.7);
  color: #fde68a;
  background: rgba(48, 38, 14, 0.72);
}
.tr-toolbar .tr-muted { color: #94a3b8; }
.tr-now-playing {
  position: absolute;
  top: 118px;
  left: 12px;
  z-index: 35;
  padding: 3px 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 999px;
  background: rgba(7, 11, 20, 0.58);
  color: #c7d2fe;
  font-size: 10px;
  letter-spacing: 0.04em;
  pointer-events: none;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
  transition: color 160ms ease, border-color 160ms ease;
}
.tr-now-playing.is-muted {
  color: #64748b;
  border-color: rgba(100, 116, 139, 0.18);
}
.tr-toast {
  position: absolute;
  top: 44px;
  left: 50%;
  z-index: 55;
  max-width: min(60vw, 560px);
  padding: 6px 14px;
  transform: translateX(-50%);
  border: 1px solid rgba(125, 211, 252, 0.32);
  border-radius: 5px;
  background: rgba(6, 12, 21, 0.92);
  color: #bae6fd;
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
  pointer-events: none;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
}
.tr-status-stack {
  position: absolute;
  top: 146px;
  left: 12px;
  z-index: 35;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 240px;
  pointer-events: none;
}
.tr-rain-capsule {
  min-width: 190px;
  padding: 6px 9px 7px;
  border: 1px solid rgba(125, 211, 252, 0.48);
  border-radius: 8px;
  background: linear-gradient(180deg, rgba(8, 47, 73, 0.94), rgba(3, 15, 28, 0.92));
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(224, 247, 255, 0.12);
}
.tr-rain-capsule.is-boss {
  border-color: rgba(250, 204, 21, 0.62);
  background: linear-gradient(180deg, rgba(48, 38, 14, 0.94), rgba(12, 20, 31, 0.94));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.34), 0 0 12px rgba(56, 189, 248, 0.22);
}
.tr-rain-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 10px;
  letter-spacing: 0.02em;
}
.tr-rain-title {
  color: #bae6fd;
  font-weight: 700;
  white-space: nowrap;
}
.tr-rain-capsule.is-boss .tr-rain-title {
  color: #fde68a;
}
.tr-rain-sub {
  color: #7dd3fc;
  font-size: 9px;
  white-space: nowrap;
}
.tr-rain-capsule.is-boss .tr-rain-sub {
  color: #fef3c7;
}
.tr-rain-track {
  height: 5px;
  margin-top: 5px;
  overflow: hidden;
  border: 1px solid rgba(56, 189, 248, 0.28);
  border-radius: 999px;
  background: rgba(8, 20, 34, 0.9);
}
.tr-rain-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #0369a1, #38bdf8, #bae6fd);
  box-shadow: 0 0 6px rgba(56, 189, 248, 0.55);
  transition: width 160ms ease-out;
}
.tr-rain-capsule.is-boss .tr-rain-fill {
  background: linear-gradient(90deg, #0369a1, #38bdf8, #fde047);
}
.tr-mount-badge {
  align-self: flex-start;
  padding: 3px 8px;
  border: 1px solid rgba(56, 189, 248, 0.42);
  border-radius: 999px;
  background: rgba(8, 47, 73, 0.9);
  color: #bae6fd;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(224, 247, 255, 0.1);
}
.tr-inventory {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  pointer-events: auto;
  background: rgba(2, 5, 10, 0.56);
  backdrop-filter: blur(2px);
}
.tr-panel {
  width: min(940px, 95vw);
  max-height: min(82vh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 9px;
  background:
    linear-gradient(180deg, rgba(19, 27, 41, 0.98) 0%, rgba(9, 14, 23, 0.99) 100%);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.tr-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(4, 8, 14, 0.55);
}
.tr-panel-title {
  color: #f8fafc;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
}
.tr-panel-title small {
  margin-left: 8px;
  color: #64748b;
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0;
}
.tr-panel-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tr-inv-action {
  padding: 4px 9px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.78);
  color: #cbd5e1;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
}
.tr-inv-action:hover {
  border-color: rgba(251, 191, 36, 0.62);
  background: rgba(48, 38, 14, 0.78);
  color: #fde68a;
}
.tr-inv-action.is-stack {
  border-color: rgba(74, 222, 128, 0.32);
  color: #bbf7d0;
}
.tr-inv-action.is-stack:hover {
  border-color: rgba(74, 222, 128, 0.7);
  background: rgba(20, 83, 45, 0.55);
  color: #dcfce7;
}
.tr-close {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.7);
  color: #cbd5e1;
  cursor: pointer;
  line-height: 1;
}
.tr-close:hover { color: #fecaca; border-color: rgba(248, 113, 113, 0.55); }
.tr-panel-body {
  display: grid;
  grid-template-columns: minmax(360px, 0.92fr) minmax(340px, 1.08fr);
  gap: 0;
  min-height: 0;
  flex: 1;
}
.tr-left {
  padding: 11px 12px 12px;
  border-right: 1px solid rgba(148, 163, 184, 0.14);
  min-height: 0;
  overflow-y: auto;
}
.tr-right {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 11px 12px 12px;
}
.tr-armor {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  margin-bottom: 9px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.55);
}
.tr-armor-icon {
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  display: grid;
  place-items: center;
  border-radius: 4px;
  border: 1px solid rgba(203, 213, 225, 0.3);
  background: rgba(71, 85, 105, 0.35);
  color: #cbd5e1;
  font-size: 14px;
}
.tr-armor-main { flex: 1; min-width: 0; }
.tr-armor-label { color: #64748b; font-size: 10px; }
.tr-armor-name {
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tr-defense {
  flex: 0 0 auto;
  padding: 2px 6px;
  border-radius: 3px;
  border: 1px solid rgba(96, 165, 250, 0.35);
  background: rgba(30, 64, 175, 0.22);
  color: #93c5fd;
  font-size: 11px;
  font-weight: 700;
}
.tr-accessories {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 9px;
}
.tr-accessory {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 5px 6px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.55);
  color: #cbd5e1;
  font-size: 10px;
  text-align: left;
  cursor: default;
}
.tr-accessory.is-filled {
  cursor: pointer;
  background: rgba(45, 29, 72, 0.58);
}
.tr-accessory.is-filled:hover {
  border-color: rgba(192, 132, 252, 0.72);
  background: rgba(69, 42, 105, 0.7);
}
.tr-accessory-icon {
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  display: grid;
  place-items: center;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #fff7ed;
  font-size: 9px;
  font-weight: 700;
}
.tr-accessory-main { min-width: 0; display: flex; flex-direction: column; }
.tr-accessory-label { color: #64748b; font-size: 9px; line-height: 1.1; }
.tr-accessory-name {
  display: block;
  color: #e2e8f0;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tr-accessory.is-empty .tr-accessory-name { color: #475569; font-weight: 400; }
.tr-inv-grid {
  display: grid;
  grid-template-columns: repeat(9, minmax(34px, 1fr));
  gap: 4px;
}
.tr-slot {
  position: relative;
  aspect-ratio: 1 / 1;
  min-height: 38px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 100ms ease, background 100ms ease;
}
.tr-slot:hover { border-color: rgba(251, 191, 36, 0.7); background: rgba(30, 41, 59, 0.95); }
.tr-slot.is-hotbar { border-color: rgba(96, 165, 250, 0.28); }
.tr-slot.is-selected {
  border-color: #fbbf24;
  background: rgba(120, 86, 16, 0.3);
  box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.4), 0 0 7px rgba(251, 191, 36, 0.15);
}
.tr-slot-key {
  position: absolute;
  top: 1px;
  left: 3px;
  color: rgba(148, 163, 184, 0.75);
  font-size: 9px;
  line-height: 1.2;
}
.tr-slot.is-selected .tr-slot-key { color: #fde68a; }
.tr-slot-icon {
  width: 20px;
  height: 20px;
  margin: 7px auto 0;
  display: grid;
  place-items: center;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #fff7ed;
  font-size: 9px;
  font-weight: 700;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.65);
}
.tr-slot-count {
  position: absolute;
  right: 2px;
  bottom: 1px;
  padding: 0 1px;
  color: #f8fafc;
  font-size: 9px;
  font-weight: 700;
  text-shadow: 0 1px 2px #000, 0 0 2px #000;
}
.tr-slot-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgba(148, 163, 184, 0.16);
  font-size: 15px;
}
.tr-inv-hint {
  margin-top: 8px;
  color: #64748b;
  font-size: 10px;
}
.tr-inv-hint b { color: #94a3b8; font-weight: 600; }
.tr-trash-row {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-top: 8px;
}
.tr-trash-btn {
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid rgba(248, 113, 113, 0.46);
  border-radius: 5px;
  background: rgba(69, 21, 23, 0.62);
  color: #fecaca;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 100ms ease, border-color 100ms ease, color 100ms ease;
}
.tr-trash-btn:hover {
  border-color: #f87171;
  background: rgba(127, 29, 29, 0.78);
  color: #fff1f2;
}
.tr-trash-slot {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 8px;
  border: 1px dashed rgba(248, 113, 113, 0.5);
  border-radius: 5px;
  background: rgba(45, 16, 20, 0.44);
  color: #fca5a5;
  font-family: inherit;
  font-size: 10px;
  text-align: left;
  cursor: pointer;
}
.tr-trash-slot.is-filled {
  border-style: solid;
  border-color: rgba(248, 113, 113, 0.72);
  background: rgba(87, 25, 31, 0.62);
}
.tr-trash-slot:hover {
  border-color: #fca5a5;
  background: rgba(120, 34, 40, 0.7);
}
.tr-trash-swatch {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  display: grid;
  place-items: center;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: #fff7ed;
  font-size: 9px;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.tr-trash-main { min-width: 0; display: flex; flex-direction: column; }
.tr-trash-title {
  color: #fecaca;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tr-trash-hint { color: #b77b7b; font-size: 9px; white-space: nowrap; }
.tr-trash-empty {
  flex: 1;
  display: flex;
  align-items: center;
  color: #a86b6b;
  font-size: 10px;
  letter-spacing: 0.02em;
}
.tr-chest {
  position: absolute;
  inset: 0;
  z-index: 46;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  pointer-events: auto;
  background:
    radial-gradient(ellipse at center, rgba(38, 26, 10, 0.28) 0%, rgba(2, 4, 8, 0.7) 100%),
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.14) 0 2px, transparent 2px 4px);
  backdrop-filter: blur(2px);
}
.tr-chest-panel {
  width: min(920px, 95vw);
  max-height: min(86vh, 780px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 2px solid #6b4a1d;
  outline: 1px solid rgba(251, 191, 36, 0.18);
  outline-offset: 3px;
  border-radius: 4px;
  background: linear-gradient(180deg, rgba(27, 21, 12, 0.99) 0%, rgba(9, 8, 5, 0.99) 100%);
  box-shadow:
    0 22px 60px rgba(0, 0, 0, 0.72),
    inset 0 0 46px rgba(120, 80, 20, 0.16),
    inset 0 1px 0 rgba(253, 230, 138, 0.16);
}
.tr-chest-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(182, 134, 60, 0.34);
  background: rgba(12, 9, 4, 0.72);
}
.tr-chest-title {
  color: #ffe9a8;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-shadow: 0 0 14px rgba(251, 191, 36, 0.18), 0 2px 0 #2b1c07;
}
.tr-chest-title small {
  margin-left: 10px;
  color: #a08a63;
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.18em;
}
.tr-chest-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0;
  min-height: 0;
  padding: 12px 14px 14px;
  overflow-y: auto;
}
.tr-chest-column { min-width: 0; padding-right: 12px; }
.tr-chest-column + .tr-chest-column {
  padding-right: 0;
  padding-left: 12px;
  border-left: 1px solid rgba(182, 134, 60, 0.24);
}
.tr-chest-subtitle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  color: #d9c294;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.tr-chest-subtitle span { color: #8c7551; font-size: 9px; font-weight: 400; letter-spacing: 0; }
.tr-chest-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(32px, 1fr));
  gap: 4px;
}
.tr-chest-inv-grid { grid-template-columns: repeat(9, minmax(30px, 1fr)); }
.tr-chest .tr-slot {
  border-color: rgba(182, 134, 60, 0.28);
  background: rgba(31, 23, 12, 0.72);
}
.tr-chest .tr-slot:hover {
  border-color: rgba(251, 191, 36, 0.72);
  background: rgba(62, 44, 18, 0.9);
}
.tr-chest .tr-slot:disabled {
  cursor: default;
  opacity: 0.48;
}
.tr-chest .tr-slot:disabled:hover {
  border-color: rgba(182, 134, 60, 0.28);
  background: rgba(31, 23, 12, 0.72);
}
.tr-chest-hint {
  margin-top: 9px;
  color: #857252;
  font-size: 9px;
  line-height: 1.5;
}
@media (max-width: 720px) {
  .tr-chest-body { grid-template-columns: 1fr; }
  .tr-chest-column { padding-right: 0; }
  .tr-chest-column + .tr-chest-column {
    padding-left: 0;
    margin-top: 12px;
    padding-top: 12px;
    border-left: 0;
    border-top: 1px solid rgba(182, 134, 60, 0.24);
  }
}
.tr-craft-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.tr-craft-title { color: #f8fafc; font-size: 13px; font-weight: 700; letter-spacing: 0.06em; }
.tr-workbench {
  padding: 2px 6px;
  border-radius: 3px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  color: #94a3b8;
  background: rgba(30, 41, 59, 0.45);
  font-size: 10px;
  white-space: nowrap;
}
.tr-workbench.is-ready {
  border-color: rgba(74, 222, 128, 0.4);
  color: #86efac;
  background: rgba(20, 83, 45, 0.28);
}
.tr-recipe-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 6px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 3px;
}
.tr-recipe {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px 8px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.5);
}
.tr-recipe.is-craftable {
  border-color: rgba(74, 222, 128, 0.32);
  background: rgba(20, 43, 33, 0.4);
}
.tr-recipe-top {
  display: flex;
  align-items: center;
  gap: 5px;
}
.tr-recipe-swatch {
  width: 12px;
  height: 12px;
  flex: 0 0 12px;
  border-radius: 2px;
  border: 1px solid rgba(255, 255, 255, 0.25);
}
.tr-recipe-name {
  flex: 1;
  min-width: 0;
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 700;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tr-recipe-out { color: #94a3b8; font-size: 10px; }
.tr-ingredients {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 6px;
  color: #94a3b8;
  font-size: 10px;
}
.tr-ingredient.has-enough { color: #86efac; }
.tr-ingredient.is-missing { color: #fca5a5; }
.tr-recipe-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tr-recipe-req { color: #64748b; font-size: 9px; }
.tr-recipe-req.is-ready { color: #4ade80; }
.tr-craft-button {
  padding: 3px 9px;
  border-radius: 3px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(51, 65, 85, 0.55);
  color: #94a3b8;
  font-size: 10px;
  cursor: not-allowed;
}
.tr-craft-button.is-craftable {
  cursor: pointer;
  border-color: rgba(74, 222, 128, 0.5);
  background: rgba(22, 101, 52, 0.62);
  color: #dcfce7;
}
.tr-craft-button.is-craftable:hover {
  border-color: #4ade80;
  background: rgba(22, 128, 61, 0.8);
  color: #f0fdf4;
}
.tr-death {
  position: absolute;
  inset: 0;
  z-index: 45;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(20, 5, 8, 0.28) 0%, rgba(2, 4, 9, 0.66) 100%);
}
.tr-death-card {
  padding: 18px 28px;
  text-align: center;
  border-top: 1px solid rgba(248, 113, 113, 0.32);
  border-bottom: 1px solid rgba(248, 113, 113, 0.32);
  background: linear-gradient(90deg, transparent, rgba(12, 8, 12, 0.74) 16%, rgba(12, 8, 12, 0.74) 84%, transparent);
}
.tr-death-title {
  color: #fca5a5;
  font-size: clamp(20px, 3.2vw, 30px);
  font-weight: 800;
  letter-spacing: 0.18em;
  text-shadow: 0 0 18px rgba(239, 68, 68, 0.45), 0 2px 0 #450a0a;
}
.tr-death-sub {
  margin-top: 7px;
  color: #e2e8f0;
  font-size: 12px;
  letter-spacing: 0.04em;
}
.tr-death-sub b { color: #fde68a; font-weight: 700; }
.tr-slot-icon.is-long { font-size: 7px; letter-spacing: -0.04em; }
.tr-victory {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 20px;
  pointer-events: auto;
  background:
    radial-gradient(ellipse at center, rgba(48, 31, 8, 0.34) 0%, rgba(2, 4, 9, 0.82) 72%),
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.12) 0 2px, transparent 2px 4px);
}
.tr-victory-card {
  position: relative;
  width: min(560px, 94vw);
  padding: 26px 30px 22px;
  text-align: center;
  color: #f5e6c8;
  border: 2px solid #7d5a22;
  outline: 1px solid rgba(253, 230, 138, 0.22);
  outline-offset: 4px;
  background: linear-gradient(180deg, rgba(26, 21, 13, 0.98), rgba(11, 9, 6, 0.99));
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 24px 60px rgba(0, 0, 0, 0.75),
    inset 0 0 42px rgba(120, 80, 20, 0.18),
    inset 0 1px 0 rgba(253, 230, 138, 0.18);
  animation: tr-victory-pop 180ms ease-out;
}
.tr-victory-card::before,
.tr-victory-card::after {
  content: "";
  position: absolute;
  width: 16px;
  height: 16px;
  border: 2px solid #d6a84a;
  pointer-events: none;
}
.tr-victory-card::before {
  top: -2px;
  left: -2px;
  border-right: 0;
  border-bottom: 0;
}
.tr-victory-card::after {
  right: -2px;
  bottom: -2px;
  border-left: 0;
  border-top: 0;
}
.tr-victory-kicker {
  color: #c9a25a;
  font-size: 10px;
  letter-spacing: 0.42em;
  text-transform: uppercase;
  margin-bottom: 9px;
}
.tr-victory-title {
  margin: 0;
  color: #ffe9a8;
  font-size: clamp(19px, 3.2vw, 27px);
  font-weight: 800;
  letter-spacing: 0.06em;
  text-shadow: 0 0 18px rgba(251, 191, 36, 0.34), 0 2px 0 #3d2408;
}
.tr-victory-sub {
  margin: 10px 0 0;
  color: #c9b995;
  font-size: 12px;
  letter-spacing: 0.04em;
}
.tr-victory-rule {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 0 14px;
  color: #9b7a3a;
}
.tr-victory-rule::before,
.tr-victory-rule::after {
  content: "";
  height: 1px;
  flex: 1;
  background: linear-gradient(90deg, transparent, #6f5222);
}
.tr-victory-rule::after {
  background: linear-gradient(90deg, #6f5222, transparent);
}
.tr-victory-rule span {
  font-size: 9px;
  line-height: 1;
}
.tr-victory-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 18px;
}
.tr-victory-stats.is-four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.tr-victory-stats.is-five {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.tr-victory-stats.is-six {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}
.tr-victory-stats.is-seven {
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.tr-victory-stat {
  padding: 9px 7px;
  border: 1px solid rgba(182, 134, 60, 0.32);
  background: linear-gradient(180deg, rgba(46, 35, 16, 0.72), rgba(15, 12, 8, 0.8));
  box-shadow: inset 0 1px 0 rgba(255, 235, 180, 0.08);
}
.tr-victory-stat span {
  display: block;
  margin-bottom: 4px;
  color: #a08a63;
  font-size: 10px;
  letter-spacing: 0.08em;
}
.tr-victory-stat b {
  display: block;
  color: #f8e7bd;
  font-size: 12px;
  line-height: 1.35;
  word-break: break-word;
}
.tr-victory-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}
.tr-victory-button {
  min-width: 150px;
  padding: 10px 18px;
  border: 1px solid #8a6a2f;
  border-radius: 2px;
  background: linear-gradient(180deg, #332713, #1b1409);
  color: #f2dfb2;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 235, 180, 0.14), 0 3px 0 #0c0904;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease, transform 120ms ease;
}
.tr-victory-button:hover {
  border-color: #f0c96a;
  color: #fff3cf;
  background: linear-gradient(180deg, #4a3818, #241a0b);
  transform: translateY(-1px);
}
.tr-victory-button.is-primary {
  border-color: #d6a84a;
  background: linear-gradient(180deg, #6d4c13, #3a280a);
  color: #fff1c1;
  box-shadow:
    inset 0 1px 0 rgba(255, 245, 200, 0.3),
    0 3px 0 #0c0904,
    0 0 18px rgba(251, 191, 36, 0.18);
}
.tr-victory-button.is-primary:hover {
  border-color: #fde68a;
  color: #fffbe8;
  background: linear-gradient(180deg, #86601a, #4a340c);
}
.tr-victory-hint {
  margin: 14px 0 0;
  color: #7d6c50;
  font-size: 10px;
  letter-spacing: 0.02em;
}
@keyframes tr-victory-pop {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (max-width: 560px) {
  .tr-victory-card { padding: 20px 16px 18px; }
  .tr-victory-stats { grid-template-columns: 1fr; }
  .tr-victory-stats.is-four { grid-template-columns: 1fr; }
  .tr-victory-stats.is-five { grid-template-columns: 1fr; }
  .tr-victory-stats.is-six { grid-template-columns: 1fr; }
  .tr-victory-stats.is-seven { grid-template-columns: 1fr; }
  .tr-victory-button { min-width: 0; flex: 1 1 130px; }
}
.tr-shop {
  position: absolute;
  inset: 0;
  z-index: 44;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  pointer-events: auto;
  background: rgba(2, 5, 10, 0.56);
  backdrop-filter: blur(2px);
}
.tr-shop-panel {
  width: min(660px, 94vw);
  max-height: min(82vh, 680px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(251, 191, 36, 0.34);
  border-radius: 9px;
  background: linear-gradient(180deg, rgba(31, 24, 13, 0.98) 0%, rgba(12, 10, 7, 0.99) 100%);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255, 235, 180, 0.12);
}
.tr-shop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  border-bottom: 1px solid rgba(251, 191, 36, 0.2);
  background: rgba(12, 9, 4, 0.7);
}
.tr-shop-title {
  color: #ffe9a8;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
}
.tr-shop-title small {
  margin-left: 8px;
  color: #a08a63;
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.08em;
}
.tr-shop-coins {
  padding: 2px 8px;
  border: 1px solid rgba(251, 191, 36, 0.45);
  border-radius: 4px;
  background: rgba(120, 86, 16, 0.28);
  color: #fde047;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-shop-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tr-shop-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px 12px;
  overflow-y: auto;
}
.tr-shop-offer {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 9px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.48);
}
.tr-shop-offer.is-affordable {
  border-color: rgba(74, 222, 128, 0.28);
  background: rgba(20, 43, 33, 0.36);
}
.tr-shop-swatch {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 4px;
  color: #fff7ed;
  font-size: 9px;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.tr-shop-main { flex: 1; min-width: 0; }
.tr-shop-name {
  color: #f1f5f9;
  font-size: 12px;
  font-weight: 700;
}
.tr-shop-name span { margin-left: 6px; color: #94a3b8; font-size: 10px; font-weight: 400; }
.tr-shop-desc {
  margin-top: 2px;
  color: #94a3b8;
  font-size: 10px;
  line-height: 1.35;
}
.tr-shop-price {
  flex: 0 0 auto;
  padding: 2px 7px;
  border: 1px solid rgba(251, 191, 36, 0.4);
  border-radius: 3px;
  background: rgba(120, 86, 16, 0.24);
  color: #fbbf24;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-shop-buy {
  flex: 0 0 auto;
  min-width: 58px;
  padding: 5px 9px;
  border: 1px solid rgba(74, 222, 128, 0.5);
  border-radius: 4px;
  background: rgba(22, 101, 52, 0.62);
  color: #dcfce7;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 100ms ease, border-color 100ms ease;
}
.tr-shop-buy:hover {
  border-color: #4ade80;
  background: rgba(22, 128, 61, 0.82);
  color: #f0fdf4;
}
.tr-shop-buy:disabled {
  border-color: rgba(148, 163, 184, 0.22);
  background: rgba(51, 65, 85, 0.45);
  color: #64748b;
  cursor: not-allowed;
}
.tr-dialogue {
  position: absolute;
  left: 50%;
  bottom: 92px;
  z-index: 43;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: min(720px, 92vw);
  padding: 9px 11px;
  transform: translateX(-50%);
  pointer-events: auto;
  border: 1px solid rgba(251, 191, 36, 0.34);
  border-radius: 7px;
  background: linear-gradient(180deg, rgba(20, 16, 9, 0.96), rgba(8, 7, 5, 0.97));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 235, 180, 0.12);
}
.tr-dialogue-name {
  flex: 0 0 auto;
  padding-top: 1px;
  color: #fde68a;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-dialogue-text {
  flex: 1;
  min-width: 0;
  color: #e2e8f0;
  font-size: 11px;
  line-height: 1.5;
}
.tr-dialogue .tr-close { flex: 0 0 auto; }
@media (max-width: 560px) {
  .tr-shop-offer { gap: 6px; }
  .tr-shop-price, .tr-shop-buy { min-width: 0; }
  .tr-dialogue { bottom: 80px; }
}
.tr-checklist-modal {
  position: absolute;
  inset: 0;
  z-index: 46;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  pointer-events: auto;
  background: rgba(2, 6, 14, 0.68);
  backdrop-filter: blur(4px);
}
.tr-checklist-shell {
  position: relative;
  width: min(820px, 95vw);
  max-height: min(86vh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(45, 212, 191, 0.36);
  border-radius: 11px;
  background: linear-gradient(180deg, rgba(13, 21, 36, 0.98), rgba(7, 11, 20, 0.99));
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(94, 234, 212, 0.14);
}
.tr-checklist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(4, 9, 18, 0.72);
}
.tr-checklist-title {
  color: #f0fdfa;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
}
.tr-checklist-title small {
  margin-left: 8px;
  color: #5eead4;
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.06em;
}
.tr-checklist-body {
  padding: 12px 14px 14px;
  overflow-y: auto;
}
@media (max-width: 820px) {
  .tr-panel-body { grid-template-columns: 1fr; }
  .tr-left { border-right: 0; border-bottom: 1px solid rgba(148, 163, 184, 0.14); }
  .tr-panel { max-height: 88vh; }
  .tr-panel-body { overflow-y: auto; }
  .tr-recipe-list { overflow: visible; }
}
`;

/**
 * Compact, hand-tuned labels for the 36 inventory slots. Slicing the full name
 * to two characters produces ugly fragments (e.g. `木平`, `治疗`); these short
 * names keep every grid cell readable at a glance.
 */
const SLOT_SHORT_NAMES: Record<ItemId, string> = {
  dirt: '泥土',
  stone: '石头',
  wood: '木材',
  copper_ore: '铜矿',
  iron_ore: '铁矿',
  workbench: '工作台',
  torch: '火把',
  platform: '平台',
  wood_pickaxe: '木镐',
  copper_pickaxe: '铜镐',
  iron_pickaxe: '铁镐',
  wood_sword: '木剑',
  copper_sword: '铜剑',
  iron_sword: '铁剑',
  wood_bow: '猎弓',
  arrow: '木箭',
  copper_armor: '铜甲',
  iron_armor: '铁甲',
  mushroom: '蘑菇',
  healing_potion: '药水',
  suspicious_eye: '眼球',
  ebonstone: '黑檀',
  demonite_ore: '魔矿',
  demonite_pickaxe: '魔镐',
  demonite_sword: '魔剑',
  demonite_bow: '魔弓',
  demonite_armor: '魔甲',
  spark_wand: '火花',
  star_staff: '星杖',
  cloud_bottle: '云瓶',
  hermes_boots: '风靴',
  regen_band: '再生',
  magic_mirror: '魔镜',
  life_crystal: '水晶',
  worm_bait: '虫饵',
  wood_wall: '木墙',
  door: '木门',
  bomb: '炸弹',
  obsidian_skull: '护符',
  voodoo_doll: '娃娃',
  hellstone: '狱石',
  obsidian_brick: '黑砖',
  molten_sword: '炎剑',
  molten_bow: '炎弓',
  molten_armor: '熔甲',
  storage_chest: '木箱',
  gel: '凝胶',
  slime_crown: '王冠',
  slime_saddle: '史鞍',
  royal_gel: '皇胶',
  dungeon_brick: '地牢砖',
  bone: '骨头',
  muramasa: '村正',
  cobalt_shield: '钴盾',
  skeletron_skull: '骷髅头',
  fishing_rod: '钓竿',
  bass: '鲈鱼',
  golden_carp: '金鲤',
  wooden_crate: '木匣',
  mythril_ore: '秘银',
  adamantite_ore: '精金',
  mythril_pickaxe: '秘银镐',
  mythril_sword: '秘银剑',
  adamantite_armor: '精金甲',
  soul_of_flight: '飞魂',
  angel_wings: '天使翼',
  mechanical_eye: '机魔眼',
  hallowed_bar: '神圣锭',
  excalibur: '断钢剑',
  grappling_hook: '抓钩',
  mechanical_worm: '机蠕虫',
  mechanical_skull: '机骷髅',
  soul_of_might: '力之魂',
  soul_of_fright: '恐之魂',
  hallowed_armor: '神圣甲',
  terra_blade: '泰拉刃',
  celestial_sigil: '天界符',
  luminite_bar: '夜明锭',
  solar_wings: '日耀翼',
  zenith: '天顶剑',
  abeemination: '憎恶蜂',
  bee_gun: '蜂枪',
  honey_comb: '蜂巢',
  plantera_bulb: '花球茎',
  seedler: '种子剑',
  spore_sac: '孢子囊',
  snow_block: '雪块',
  ice_block: '冰块',
  sand_block: '沙块',
  sandstone_block: '砂岩',
  mud_block: '泥块',
  frost_core: '冰核',
  ice_blade: '寒冰刃',
  mandible_blade: '蚁狮刃',
  blade_of_grass: '草剑',
  blood_tear: '血泪',
  goblin_standard: '哥布旗',
  martian_beacon: '火星标',
  vampire_knives: '吸血刀',
  shadowflame_knife: '影焰刀',
  influx_waver: '波涌刃',
  cosmic_car_key: '飞碟钥',
  slime_staff: '史莱杖',
  optic_staff: '魔眼杖',
  stardust_dragon_staff: '星尘龙',
  pygmy_necklace: '矮人链',
  forest_pylon: '森林塔',
  snow_pylon: '雪原塔',
  desert_pylon: '沙漠塔',
  jungle_pylon: '丛林塔',
  cloud_block: '云块',
  sunplate_block: '天域砖',
  campfire: '篝火',
  starfury: '星怒',
  lucky_horseshoe: '马蹄铁',
  treasure_bag: '宝藏袋',
  ironskin_potion: '铁皮药',
  swiftness_potion: '敏捷药',
  regen_potion: '再生药',
  cultist_medallion: '天界符',
  solar_fragment: '日耀碎',
  vortex_fragment: '星旋碎',
  nebula_fragment: '星云碎',
  stardust_fragment: '星尘碎',
  solar_eruption: '日耀剑',
  vortex_beater: '星旋枪',
  nebula_arcanum: '星云球',
  phantasm: '幻象弓',
};

function itemLabel(itemId: ItemId): string {
  return ITEMS[itemId].name;
}

function slotLabel(slot: InventorySlot | null): string {
  return slot ? ITEMS[slot.itemId].name : '';
}

function itemAccent(itemId: ItemId): string {
  const item = ITEMS[itemId];
  return item.accentColor ?? item.color;
}

export class HudOverlay {
  private readonly actions: HudActions;
  private readonly root: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly bgmButton: HTMLButtonElement;
  private readonly nowPlaying: HTMLDivElement;
  private readonly inventoryButton: HTMLButtonElement;
  private readonly checklistButton: HTMLButtonElement;
  private readonly pylonButton: HTMLButtonElement;
  private readonly weatherButton: HTMLButtonElement;
  private readonly expertButton: HTMLButtonElement;
  private readonly inventory: HTMLDivElement;
  private readonly inventoryContent: HTMLDivElement;
  private readonly checklist: HTMLDivElement;
  private readonly checklistBody: HTMLDivElement;
  private readonly pylonOverlayEl: HTMLDivElement;
  private readonly pylonBodyEl: HTMLDivElement;
  private readonly statusStack: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly death: HTMLDivElement;
  private readonly deathSub: HTMLParagraphElement;
  private readonly victory: HTMLDivElement;
  private readonly victoryStats: HTMLDivElement;
  private readonly victoryTitle: HTMLHeadingElement;
  private readonly victorySub: HTMLParagraphElement;
  private readonly shop: HTMLDivElement;
  private readonly shopTitle: HTMLDivElement;
  private readonly shopCoins: HTMLSpanElement;
  private readonly shopBody: HTMLDivElement;
  private readonly chest: HTMLDivElement;
  private readonly chestBody: HTMLDivElement;
  private readonly dialogue: HTMLDivElement;
  private readonly dialogueName: HTMLDivElement;
  private readonly dialogueText: HTMLDivElement;
  private lastShopSignature = '';
  private lastChestSignature = '';
  private lastDialogueSignature = '';
  private lastInventorySignature = '';
  private lastChecklistSignature = '';
  private lastPylonSignature = '';
  private lastStatusSignature = '';
  private lastMuted: boolean | null = null;
  private lastBgmMuted: boolean | null = null;
  private lastTrack: BgmTrackId | null | undefined = undefined;
  private lastWeatherKind: WeatherKind | null = null;
  private lastExpertMode: boolean | null = null;
  private lastInventoryOpen: boolean | null = null;
  private lastDead: boolean | null = null;
  private lastRespawnText = '';
  private lastToastText = '';
  private lastVictoryShown: boolean | null = null;
  private lastVictorySignature = '';

  constructor(actions: HudActions) {
    this.actions = actions;
    const app = document.getElementById('app');
    if (!app) {
      throw new Error('Missing #app element for HudOverlay');
    }

    this.style = document.createElement('style');
    this.style.textContent = HUD_CSS;
    document.head.appendChild(this.style);

    this.root = document.createElement('div');
    this.root.className = 'tr-hud-root';

    const toolbar = document.createElement('div');
    toolbar.className = 'tr-toolbar';
    this.inventoryButton = this.createToolbarButton('背包(E)', 'inventory');
    this.inventoryButton.addEventListener('click', this.actions.onToggleInventory);
    this.checklistButton = this.createToolbarButton('图鉴(B)', 'checklist');
    this.checklistButton.title = '查看 Boss 与 16 NPC 入住条件/住房状态 (B)';
    this.checklistButton.addEventListener('click', () => this.actions.onToggleChecklist?.());
    this.pylonButton = this.createToolbarButton('晶塔(P)', 'pylons');
    this.pylonButton.title = '打开四大生物群落晶塔传送网络 (P)';
    this.pylonButton.addEventListener('click', () => this.actions.onTogglePylons?.());
    this.weatherButton = this.createToolbarButton('天气:晴朗', 'weather');
    this.weatherButton.title = '切换动态天气：晴朗 / 暴雨 / 暴风雪 / 沙尘暴 (V)';
    this.weatherButton.addEventListener('click', () => this.actions.onCycleWeather?.());
    this.expertButton = this.createToolbarButton('专家:关', 'expert');
    this.expertButton.title = '切换专家模式：Boss 额外掉落专家宝藏袋';
    this.expertButton.addEventListener('click', () => this.actions.onToggleExpertMode?.());
    const saveButton = this.createToolbarButton('保存', 'save');
    saveButton.addEventListener('click', this.actions.onSave);
    const newWorldButton = this.createToolbarButton('新世界', 'new-world');
    newWorldButton.addEventListener('click', this.actions.onNewWorld);
    const kitButton = this.createToolbarButton('测试礼包', 'v2-kit');
    kitButton.title = '一键领取全阶段测试装备、翅膀、天顶剑与 Boss 召唤物';
    kitButton.addEventListener('click', () => this.actions.onGrantV2Kit?.());
    this.muteButton = this.createToolbarButton('音效', 'mute');
    this.muteButton.addEventListener('click', this.actions.onToggleMute);
    this.bgmButton = this.createToolbarButton('音乐 开', 'bgm');
    this.bgmButton.title = '切换背景音乐';
    this.bgmButton.addEventListener('click', this.actions.onToggleBgm);
    toolbar.append(
      kitButton,
      this.checklistButton,
      this.pylonButton,
      this.weatherButton,
      this.expertButton,
      this.inventoryButton,
      saveButton,
      newWorldButton,
      this.muteButton,
      this.bgmButton,
    );

    this.nowPlaying = document.createElement('div');
    this.nowPlaying.className = 'tr-now-playing';
    this.nowPlaying.textContent = '♪ 静默';

    this.inventory = document.createElement('div');
    this.inventory.className = 'tr-inventory';
    this.inventory.hidden = true;
    this.inventory.addEventListener('click', this.handleInventoryClick);
    this.inventory.addEventListener('contextmenu', (event) => event.preventDefault());

    const panel = document.createElement('div');
    panel.className = 'tr-panel';
    const head = document.createElement('div');
    head.className = 'tr-panel-head';
    const title = document.createElement('div');
    title.className = 'tr-panel-title';
    title.innerHTML = '背包与合成<small>INVENTORY / CRAFTING</small>';
    const headActions = document.createElement('div');
    headActions.className = 'tr-panel-head-actions';
    const sortButton = document.createElement('button');
    sortButton.type = 'button';
    sortButton.className = 'tr-inv-action';
    sortButton.textContent = '整理背包';
    sortButton.title = '合并背包主区的同类物品，并按类别排序（快捷栏保持不变）';
    sortButton.addEventListener('click', this.actions.onSortInventory);
    const quickStackButton = document.createElement('button');
    quickStackButton.type = 'button';
    quickStackButton.className = 'tr-inv-action is-stack';
    quickStackButton.textContent = '快速堆叠';
    quickStackButton.title = '把背包主区中附近宝箱已有的同类物品快速存入（快捷栏保持不变）';
    quickStackButton.addEventListener('click', this.actions.onQuickStack);
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'tr-close';
    closeButton.textContent = '×';
    closeButton.title = '关闭背包 (E)';
    closeButton.addEventListener('click', this.actions.onToggleInventory);
    headActions.append(sortButton, quickStackButton, closeButton);
    head.append(title, headActions);

    this.inventoryContent = document.createElement('div');
    this.inventoryContent.className = 'tr-panel-body';
    panel.append(head, this.inventoryContent);
    this.inventory.appendChild(panel);

    this.toast = document.createElement('div');
    this.toast.className = 'tr-toast';
    this.toast.hidden = true;

    this.statusStack = document.createElement('div');
    this.statusStack.className = 'tr-status-stack';
    this.statusStack.hidden = true;

    this.death = document.createElement('div');
    this.death.className = 'tr-death';
    this.death.hidden = true;
    const deathCard = document.createElement('div');
    deathCard.className = 'tr-death-card';
    const deathTitle = document.createElement('div');
    deathTitle.className = 'tr-death-title';
    deathTitle.textContent = '你已阵亡';
    this.deathSub = document.createElement('p');
    this.deathSub.className = 'tr-death-sub';
    deathCard.append(deathTitle, this.deathSub);
    this.death.appendChild(deathCard);

    this.victory = document.createElement('div');
    this.victory.className = 'tr-victory';
    this.victory.hidden = true;
    const victoryCard = document.createElement('div');
    victoryCard.className = 'tr-victory-card';
    const victoryKicker = document.createElement('div');
    victoryKicker.className = 'tr-victory-kicker';
    victoryKicker.textContent = 'VICTORY · 通关';
    const victoryTitle = document.createElement('h2');
    victoryTitle.className = 'tr-victory-title';
    victoryTitle.textContent = '击败暗夜之眼 · 通关达成！';
    this.victoryTitle = victoryTitle;
    const victorySub = document.createElement('p');
    victorySub.className = 'tr-victory-sub';
    victorySub.textContent = '恭喜你完成了微缩泰拉瑞亚的完整冒险闭环';
    this.victorySub = victorySub;
    const victoryRule = document.createElement('div');
    victoryRule.className = 'tr-victory-rule';
    const victoryRuleMark = document.createElement('span');
    victoryRuleMark.textContent = '◆';
    victoryRule.appendChild(victoryRuleMark);
    this.victoryStats = document.createElement('div');
    this.victoryStats.className = 'tr-victory-stats is-seven';
    const victoryActions = document.createElement('div');
    victoryActions.className = 'tr-victory-actions';
    const continueButton = document.createElement('button');
    continueButton.type = 'button';
    continueButton.className = 'tr-victory-button is-primary';
    continueButton.textContent = '继续探索';
    continueButton.addEventListener('click', this.actions.onCloseVictory);
    const victoryNewWorldButton = document.createElement('button');
    victoryNewWorldButton.type = 'button';
    victoryNewWorldButton.className = 'tr-victory-button';
    victoryNewWorldButton.textContent = '开启新世界';
    victoryNewWorldButton.addEventListener('click', this.actions.onNewWorld);
    victoryActions.append(continueButton, victoryNewWorldButton);
    const victoryHint = document.createElement('p');
    victoryHint.className = 'tr-victory-hint';
    victoryHint.textContent = '世界与角色状态均已保存，可继续探索或重新开荒';
    victoryCard.append(
      victoryKicker,
      victoryTitle,
      victorySub,
      victoryRule,
      this.victoryStats,
      victoryActions,
      victoryHint,
    );
    this.victory.appendChild(victoryCard);

    this.shop = document.createElement('div');
    this.shop.className = 'tr-shop';
    this.shop.hidden = true;
    this.shop.addEventListener('click', this.handleShopClick);
    this.shop.addEventListener('contextmenu', (event) => event.preventDefault());
    const shopPanel = document.createElement('div');
    shopPanel.className = 'tr-shop-panel';
    const shopHead = document.createElement('div');
    shopHead.className = 'tr-shop-head';
    const shopTitle = document.createElement('div');
    shopTitle.className = 'tr-shop-title';
    shopTitle.innerHTML = '商人商店 · MERCHANT<small>MERCHANT SHOP</small>';
    this.shopTitle = shopTitle;
    const shopHeadActions = document.createElement('div');
    shopHeadActions.className = 'tr-shop-head-actions';
    this.shopCoins = document.createElement('span');
    this.shopCoins.className = 'tr-shop-coins';
    this.shopCoins.textContent = '金币 0';
    const shopClose = document.createElement('button');
    shopClose.type = 'button';
    shopClose.className = 'tr-close';
    shopClose.textContent = '×';
    shopClose.title = '关闭商店 (Esc)';
    shopClose.addEventListener('click', this.actions.onCloseShop);
    shopHeadActions.append(this.shopCoins, shopClose);
    shopHead.append(shopTitle, shopHeadActions);
    this.shopBody = document.createElement('div');
    this.shopBody.className = 'tr-shop-body';
    shopPanel.append(shopHead, this.shopBody);
    this.shop.appendChild(shopPanel);

    this.chest = document.createElement('div');
    this.chest.className = 'tr-chest';
    this.chest.hidden = true;
    this.chest.addEventListener('click', this.handleChestClick);
    this.chest.addEventListener('contextmenu', (event) => event.preventDefault());
    const chestPanel = document.createElement('div');
    chestPanel.className = 'tr-chest-panel';
    const chestHead = document.createElement('div');
    chestHead.className = 'tr-chest-head';
    const chestTitle = document.createElement('div');
    chestTitle.className = 'tr-chest-title';
    chestTitle.innerHTML = '储物木箱 · STORAGE CHEST<small>20 SLOTS</small>';
    const chestClose = document.createElement('button');
    chestClose.type = 'button';
    chestClose.className = 'tr-close';
    chestClose.textContent = '×';
    chestClose.title = '关闭储物箱 (Esc / E)';
    chestClose.addEventListener('click', this.actions.onCloseStorageChest);
    chestHead.append(chestTitle, chestClose);
    this.chestBody = document.createElement('div');
    this.chestBody.className = 'tr-chest-body';
    chestPanel.append(chestHead, this.chestBody);
    this.chest.appendChild(chestPanel);

    this.dialogue = document.createElement('div');
    this.dialogue.className = 'tr-dialogue';
    this.dialogue.hidden = true;
    this.dialogueName = document.createElement('div');
    this.dialogueName.className = 'tr-dialogue-name';
    this.dialogueText = document.createElement('div');
    this.dialogueText.className = 'tr-dialogue-text';
    const dialogueClose = document.createElement('button');
    dialogueClose.type = 'button';
    dialogueClose.className = 'tr-close';
    dialogueClose.textContent = '×';
    dialogueClose.title = '关闭对话 (Esc)';
    dialogueClose.addEventListener('click', this.actions.onCloseDialogue);
    this.dialogue.append(this.dialogueName, this.dialogueText, dialogueClose);

    this.checklist = document.createElement('div');
    this.checklist.className = 'tr-checklist-modal';
    this.checklist.hidden = true;
    this.checklist.addEventListener('click', this.handleChecklistClick);
    const checklistShell = document.createElement('div');
    checklistShell.className = 'tr-checklist-shell';
    const checklistHead = document.createElement('div');
    checklistHead.className = 'tr-checklist-head';
    const checklistTitle = document.createElement('div');
    checklistTitle.className = 'tr-checklist-title';
    checklistTitle.innerHTML = '冒险进度图鉴 · 11 大 BOSS & 16 城镇居民<small>CHECKLIST & DIRECTORY (B)</small>';
    const checklistClose = document.createElement('button');
    checklistClose.type = 'button';
    checklistClose.className = 'tr-close';
    checklistClose.textContent = '×';
    checklistClose.title = '关闭图鉴 (B / Esc)';
    checklistClose.addEventListener('click', () => this.actions.onCloseChecklist?.());
    checklistHead.append(checklistTitle, checklistClose);
    this.checklistBody = document.createElement('div');
    this.checklistBody.className = 'tr-checklist-body';
    checklistShell.append(checklistHead, this.checklistBody);
    this.checklist.appendChild(checklistShell);

    this.pylonOverlayEl = document.createElement('div');
    this.pylonOverlayEl.className = 'tr-inventory';
    this.pylonOverlayEl.hidden = true;
    this.pylonOverlayEl.addEventListener('click', this.handlePylonClick);
    this.pylonOverlayEl.addEventListener('contextmenu', (event) => event.preventDefault());
    const pylonPanel = document.createElement('div');
    pylonPanel.className = 'tr-panel';
    const pylonHead = document.createElement('div');
    pylonHead.className = 'tr-panel-head';
    const pylonTitle = document.createElement('div');
    pylonTitle.className = 'tr-panel-title';
    pylonTitle.innerHTML = '生物群落晶塔传送网络 <small>按 P 或 Esc 关闭</small>';
    const pylonClose = document.createElement('button');
    pylonClose.type = 'button';
    pylonClose.className = 'tr-close';
    pylonClose.textContent = '×';
    pylonClose.title = '关闭晶塔网络 (P / Esc)';
    pylonClose.addEventListener('click', () => this.actions.onClosePylons?.());
    pylonHead.append(pylonTitle, pylonClose);
    this.pylonBodyEl = document.createElement('div');
    this.pylonBodyEl.className = 'tr-checklist-body';
    pylonPanel.append(pylonHead, this.pylonBodyEl);
    this.pylonOverlayEl.appendChild(pylonPanel);

    this.root.append(
      toolbar,
      this.nowPlaying,
      this.statusStack,
      this.inventory,
      this.checklist,
      this.pylonOverlayEl,
      this.shop,
      this.chest,
      this.dialogue,
      this.toast,
      this.death,
      this.victory,
    );
    app.appendChild(this.root);
  }

  sync(
    state: GameState,
    muted: boolean,
    bgmMuted = false,
    currentTrack: BgmTrackId | null = null,
  ): void {
    if (this.lastMuted !== muted) {
      this.lastMuted = muted;
      this.muteButton.textContent = muted ? '音效 关' : '音效 开';
      this.muteButton.classList.toggle('tr-muted', muted);
      this.muteButton.title = muted ? '当前静音，点击开启音效' : '点击静音';
    }

    if (this.lastBgmMuted !== bgmMuted) {
      this.lastBgmMuted = bgmMuted;
      this.bgmButton.textContent = bgmMuted ? '音乐 关' : '音乐 开';
      this.bgmButton.classList.toggle('tr-muted', bgmMuted);
      this.bgmButton.title = bgmMuted ? '当前音乐关闭，点击开启' : '点击关闭背景音乐';
    }

    if (this.lastTrack !== currentTrack) {
      this.lastTrack = currentTrack;
      this.nowPlaying.textContent = currentTrack
        ? `♪ ${BGM_TRACK_LABELS[currentTrack]}`
        : '♪ 静默';
    }
    this.nowPlaying.classList.toggle('is-muted', bgmMuted || muted);

    const weatherKind = state.weather?.kind ?? 'clear';
    if (this.lastWeatherKind !== weatherKind) {
      this.lastWeatherKind = weatherKind;
      this.weatherButton.textContent = `天气:${getWeatherLabel(weatherKind)}`;
      this.weatherButton.classList.toggle('is-active', weatherKind !== 'clear');
    }

    const expertMode = state.expertMode === true;
    if (this.lastExpertMode !== expertMode) {
      this.lastExpertMode = expertMode;
      this.expertButton.textContent = expertMode ? '专家:开' : '专家:关';
      this.expertButton.classList.toggle('is-active', expertMode);
      this.expertButton.title = expertMode
        ? '专家模式已开启：Boss 额外掉落专家宝藏袋'
        : '切换专家模式：Boss 额外掉落专家宝藏袋';
    }

    const rain = state.slimeRain;
    const rainActive = rain?.active === true;
    const kingArrived =
      rainActive &&
      (rain.bossSummoned === true || state.kingSlime?.active === true);
    const mounted = state.player.mountedSlime === true;
    const mountedUfo = state.player.mountedUfo === true;
    const invasion = state.invasion;
    const blessingSecs = Math.ceil(Math.max(0, state.player.dryadBlessingTimer ?? 0));
    const campfireActive = state.player.buffs?.campfireActive === true;
    const ironskinSec = Math.ceil(state.player.buffs?.ironskinTimer ?? 0);
    const swiftnessSec = Math.ceil(state.player.buffs?.swiftnessTimer ?? 0);
    const regenSec = Math.ceil(state.player.buffs?.regenTimer ?? 0);
    const minionCount = state.minions?.length ?? 0;
    const minionCap = getMinionCap(state.player);
    const lunarEvent = state.lunarEvent;
    const lunarActive = lunarEvent?.active === true;
    const alivePillars =
      lunarEvent?.pillars.filter((pillar) => pillar.alive).length ?? 0;
    const nearestPillar = getNearestActivePillar(state, 900);
    const statusSignature = [
      rainActive ? 'rain' : 'dry',
      rain?.kills ?? 0,
      rain?.targetKills ?? 15,
      kingArrived ? 'boss' : 'normal',
      mounted ? 'mount' : 'walk',
      invasion?.active ? 'invasion' : 'calm',
      invasion?.kind ?? 'none',
      invasion?.kills ?? 0,
      invasion?.targetKills ?? 0,
      mountedUfo ? 'ufo' : 'ground',
      blessingSecs,
      minionCount,
      minionCap,
      expertMode ? 'expert' : 'classic',
      campfireActive ? 'campfire' : 'no-campfire',
      ironskinSec,
      swiftnessSec,
      regenSec,
      lunarActive ? 'lunar' : 'no-lunar',
      alivePillars,
      nearestPillar
        ? `${nearestPillar.kind}:${nearestPillar.shieldBroken ? 'broken' : 'shield'}:${nearestPillar.shieldKills}:${nearestPillar.hp}`
        : 'no-pillar',
    ].join('|');
    if (statusSignature !== this.lastStatusSignature) {
      this.lastStatusSignature = statusSignature;
      const capsules: string[] = [];
      if (rainActive && rain) {
        const target = Math.max(1, rain.targetKills);
        const kills = Math.max(0, Math.min(rain.kills, target));
        const percent = kingArrived
          ? 100
          : Math.max(0, Math.min(100, Math.round((kills / target) * 100)));
        capsules.push(`
          <div class="tr-rain-capsule${kingArrived ? ' is-boss' : ''}">
            <div class="tr-rain-head">
              <span class="tr-rain-title">史莱姆雨 · ${kingArrived ? '史莱姆王已降临！' : `击杀 ${kills} / ${target}`}</span>
              <span class="tr-rain-sub">${kingArrived ? 'BOSS' : `${percent}%`}</span>
            </div>
            <div class="tr-rain-track">
              <div class="tr-rain-fill" style="width:${percent}%"></div>
            </div>
          </div>`);
      }
      if (invasion?.active && invasion.kind) {
        const target = Math.max(1, invasion.targetKills);
        const kills = Math.max(0, Math.min(invasion.kills, target));
        const percent = Math.max(0, Math.min(100, Math.round((kills / target) * 100)));
        const theme =
          invasion.kind === 'blood_moon'
            ? {
                border: 'rgba(239,68,68,0.68)',
                background: 'linear-gradient(180deg, rgba(69,10,10,0.95), rgba(15,8,12,0.94))',
                title: '#fecaca',
                fill: 'linear-gradient(90deg, #7f1d1d, #ef4444, #fca5a5)',
                glow: 'rgba(239,68,68,0.65)',
              }
            : invasion.kind === 'goblin_army'
              ? {
                  border: 'rgba(168,85,247,0.68)',
                  background: 'linear-gradient(180deg, rgba(36,20,54,0.95), rgba(6,24,18,0.94))',
                  title: '#e9d5ff',
                  fill: 'linear-gradient(90deg, #065f46, #10b981, #a855f7)',
                  glow: 'rgba(168,85,247,0.6)',
                }
              : {
                  border: 'rgba(6,182,212,0.68)',
                  background: 'linear-gradient(180deg, rgba(8,47,73,0.95), rgba(28,25,10,0.94))',
                  title: '#a5f3fc',
                  fill: 'linear-gradient(90deg, #0e7490, #06b6d4, #facc15)',
                  glow: 'rgba(6,182,212,0.65)',
                };
        capsules.push(`
          <div class="tr-rain-capsule" style="border-color:${theme.border};background:${theme.background}">
            <div class="tr-rain-head">
              <span class="tr-rain-title" style="color:${theme.title}">${getInvasionLabel(invasion.kind)} · 击杀 ${kills} / ${target}</span>
              <span class="tr-rain-sub" style="color:${theme.title}">${percent}%</span>
            </div>
            <div class="tr-rain-track" style="border-color:${theme.border}">
              <div class="tr-rain-fill" style="width:${percent}%;background:${theme.fill};box-shadow:0 0 6px ${theme.glow}"></div>
            </div>
          </div>`);
      }
      if (lunarActive && lunarEvent) {
        const percent = Math.max(
          0,
          Math.min(100, Math.round(((4 - alivePillars) / 4) * 100)),
        );
        capsules.push(`
          <div class="tr-rain-capsule" style="border-color:rgba(99,102,241,0.72);background:linear-gradient(180deg, rgba(30,27,75,0.95), rgba(8,47,73,0.94));box-shadow:0 0 14px rgba(56,189,248,0.35)">
            <div class="tr-rain-head">
              <span class="tr-rain-title" style="color:#c7d2fe">🌌 月亮事件 · 剩余天界柱 ${alivePillars} / 4</span>
              <span class="tr-rain-sub" style="color:#a5f3fc">${percent}%</span>
            </div>
            <div class="tr-rain-track" style="border-color:rgba(99,102,241,0.72)">
              <div class="tr-rain-fill" style="width:${percent}%;background:linear-gradient(90deg, #4338ca, #06b6d4, #a5f3fc);box-shadow:0 0 8px rgba(56,189,248,0.75)"></div>
            </div>
          </div>`);
        if (nearestPillar) {
          const meta = PILLAR_META[nearestPillar.kind];
          const ratio = nearestPillar.shieldBroken
            ? nearestPillar.hp / Math.max(1, nearestPillar.maxHp)
            : nearestPillar.shieldKills / Math.max(1, nearestPillar.shieldTarget);
          const pillarPercent = Math.max(
            0,
            Math.min(100, Math.round(ratio * 100)),
          );
          const label = nearestPillar.shieldBroken
            ? `${nearestPillar.name} 核心 · ${nearestPillar.hp}/${nearestPillar.maxHp}`
            : `${nearestPillar.name} 护盾 · 击杀 ${nearestPillar.shieldKills}/${nearestPillar.shieldTarget}`;
          capsules.push(`
            <div class="tr-rain-capsule" style="border-color:${meta.color};background:linear-gradient(180deg, rgba(15,23,42,0.95), rgba(2,6,23,0.94));box-shadow:0 0 12px ${meta.glow}">
              <div class="tr-rain-head">
                <span class="tr-rain-title" style="color:${meta.accent}">${label}</span>
                <span class="tr-rain-sub" style="color:${meta.accent}">${pillarPercent}%</span>
              </div>
              <div class="tr-rain-track" style="border-color:${meta.color}">
                <div class="tr-rain-fill" style="width:${pillarPercent}%;background:linear-gradient(90deg, ${meta.color}, ${meta.accent});box-shadow:0 0 8px ${meta.glow}"></div>
              </div>
            </div>`);
        }
      }
      if (mounted) {
        capsules.push('<div class="tr-mount-badge">史莱姆坐骑 (R 下马)</div>');
      }
      if (mountedUfo) {
        capsules.push(
          '<div class="tr-mount-badge" style="border-color:rgba(56,189,248,0.65);background:rgba(8,51,68,0.92);color:#a5f3fc">🛸 宇宙飞碟 UFO (U 降落)</div>',
        );
      }
      if (minionCount > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(250,204,21,0.62);background:rgba(14,28,54,0.92);color:#fef08a">✨ 随从 ${minionCount} / ${minionCap} (X 解散)</div>`,
        );
      }
      if (blessingSecs > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(74,222,128,0.5);background:rgba(20,83,45,0.88);color:#bbf7d0">🌿 树妖的祝福 +8防御 · ${blessingSecs}s</div>`,
        );
      }
      if (expertMode) {
        capsules.push(
          '<div class="tr-mount-badge" style="border-color:rgba(192,132,252,0.72);background:rgba(46,16,101,0.92);color:#f3e8ff">👑 专家模式 · Boss 掉宝藏袋</div>',
        );
      }
      if (campfireActive) {
        capsules.push(
          '<div class="tr-mount-badge" style="border-color:rgba(251,146,60,0.7);background:rgba(67,20,7,0.9);color:#fed7aa">🔥 温馨之火 (+2/s 回血)</div>',
        );
      }
      if (ironskinSec > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(234,179,8,0.68);background:rgba(66,32,6,0.9);color:#fef08a">🛡️ 铁皮 +8防 (${ironskinSec}s)</div>`,
        );
      }
      if (swiftnessSec > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(74,222,128,0.68);background:rgba(5,46,22,0.9);color:#bbf7d0">⚡ 敏捷 +25% (${swiftnessSec}s)</div>`,
        );
      }
      if (regenSec > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(244,63,94,0.68);background:rgba(76,5,25,0.9);color:#fecdd3">❤️ 再生 +3/s (${regenSec}s)</div>`,
        );
      }
      this.statusStack.innerHTML = capsules.join('');
      this.statusStack.hidden = capsules.length === 0;
    }

    if (this.lastInventoryOpen !== state.inventoryOpen) {
      this.lastInventoryOpen = state.inventoryOpen;
      this.inventory.hidden = !state.inventoryOpen;
      this.inventoryButton.classList.toggle('is-active', state.inventoryOpen);
      if (!state.inventoryOpen) {
        this.lastInventorySignature = '';
      }
    }

    if (state.inventoryOpen) {
      const nearWorkbench = isNearWorkbench(state.world, state.player);
      const signature = this.inventorySignature(state, nearWorkbench);
      if (signature !== this.lastInventorySignature) {
        this.lastInventorySignature = signature;
        this.inventoryContent.innerHTML = this.renderInventory(state, nearWorkbench);
      }
    }

    const checklistOpen = state.checklistOpen === true;
    const checklistSignature = checklistOpen
      ? [
          'open',
          state.kingSlime?.defeated ? 1 : 0,
          state.kingSlime?.defeatedCount ?? 0,
          state.kingSlime?.active ? 1 : 0,
          state.boss.defeated ? 1 : 0,
          state.boss.defeatedCount,
          state.boss.active ? 1 : 0,
          state.wormBoss?.defeated ? 1 : 0,
          state.wormBoss?.defeatedCount ?? 0,
          state.wormBoss?.active ? 1 : 0,
          state.skeletron?.defeated ? 1 : 0,
          state.skeletron?.defeatedCount ?? 0,
          state.skeletron?.active ? 1 : 0,
          state.wallBoss?.defeated ? 1 : 0,
          state.wallBoss?.defeatedCount ?? 0,
          state.wallBoss?.active ? 1 : 0,
          state.twinsBoss?.defeated ? 1 : 0,
          state.twinsBoss?.defeatedCount ?? 0,
          state.twinsBoss?.active ? 1 : 0,
          state.destroyerBoss?.defeated ? 1 : 0,
          state.destroyerBoss?.defeatedCount ?? 0,
          state.destroyerBoss?.active ? 1 : 0,
          state.skeletronPrime?.defeated ? 1 : 0,
          state.skeletronPrime?.defeatedCount ?? 0,
          state.skeletronPrime?.active ? 1 : 0,
          state.moonLord?.defeated ? 1 : 0,
          state.moonLord?.defeatedCount ?? 0,
          state.moonLord?.active ? 1 : 0,
          state.queenBee?.defeated ? 1 : 0,
          state.queenBee?.defeatedCount ?? 0,
          state.queenBee?.active ? 1 : 0,
          state.plantera?.defeated ? 1 : 0,
          state.plantera?.defeatedCount ?? 0,
          state.plantera?.active ? 1 : 0,
          (state.npcs ?? [])
            .map((n) => n.kind)
            .sort()
            .join(','),
        ].join('|')
      : 'closed';
    if (checklistSignature !== this.lastChecklistSignature) {
      this.lastChecklistSignature = checklistSignature;
      this.checklist.hidden = !checklistOpen;
      this.checklistButton.classList.toggle('is-active', checklistOpen);
      if (checklistOpen) {
        this.checklistBody.innerHTML = `${renderBossChecklistHtml(state)}<div style="height:12px"></div>${renderNpcDirectoryHtml(state)}`;
      }
    }

    const pylonOpen = state.pylonOpen === true;
    const pylonTileX = Math.floor(
      (state.player.x + state.player.width / 2) / TILE_SIZE,
    );
    const pylonTileY = Math.floor(
      (state.player.y + state.player.height / 2) / TILE_SIZE,
    );
    const pylonBossActive =
      state.boss.active ||
      Boolean(state.wormBoss?.active) ||
      Boolean(state.wallBoss?.active) ||
      Boolean(state.kingSlime?.active) ||
      Boolean(state.skeletron?.active) ||
      Boolean(state.twinsBoss?.active) ||
      Boolean(state.destroyerBoss?.active) ||
      Boolean(state.skeletronPrime?.active) ||
      Boolean(state.queenBee?.active) ||
      Boolean(state.plantera?.active) ||
      Boolean(state.moonLord?.active);
    const pylonNetwork = (state.pylons ?? [])
      .map((pylon) => `${pylon.biome}:${pylon.tx}:${pylon.ty}`)
      .join(',');
    const pylonSignature = pylonOpen
      ? [
          'open',
          pylonTileX,
          pylonTileY,
          pylonBossActive ? 1 : 0,
          state.invasion?.active ? 1 : 0,
          pylonNetwork,
        ].join('|')
      : 'closed';
    if (pylonSignature !== this.lastPylonSignature) {
      this.lastPylonSignature = pylonSignature;
      this.pylonOverlayEl.hidden = !pylonOpen;
      this.pylonButton.classList.toggle('is-active', pylonOpen);
      if (pylonOpen) {
        this.pylonBodyEl.innerHTML = renderPylonNetworkHtml(state);
      }
    }

    const shopOpen = state.shopOpen === true;
    const shopNpc = state.activeShopNpc ?? 'merchant';
    const coins = state.player.coins ?? 0;
    const shopSignature = `${shopOpen ? 'open' : 'closed'}|${shopNpc}|${coins}`;
    if (shopSignature !== this.lastShopSignature) {
      this.lastShopSignature = shopSignature;
      this.shop.hidden = !shopOpen;
      this.shopCoins.textContent = `金币 ${coins}`;
      if (shopOpen) {
        const meta = getShopTitleForNpc(shopNpc);
        this.shopTitle.innerHTML = `${escapeHtml(meta.title)}<small>${escapeHtml(meta.subtitle)}</small>`;
        this.shopBody.innerHTML = this.renderShop(state);
      }
    }

    const openStorage = state.openStorageChest ?? null;
    const openChest = openStorage
      ? (findStorageChest(state.world, openStorage.tx, openStorage.ty) ?? null)
      : null;
    const chestSignature = openStorage
      ? [
          openStorage.tx,
          openStorage.ty,
          state.player.inventory
            .map((slot) => (slot ? `${slot.itemId}:${slot.count}` : '-'))
            .join(','),
          openChest
            ? openChest.slots
                .map((slot) => (slot ? `${slot.itemId}:${slot.count}` : '-'))
                .join(',')
            : 'missing',
        ].join('|')
      : '';
    if (chestSignature !== this.lastChestSignature) {
      this.lastChestSignature = chestSignature;
      this.chest.hidden = openStorage === null;
      if (openStorage !== null) {
        this.chestBody.innerHTML = this.renderStorageChest(state, openChest);
      }
    }

    const dialogue = state.activeDialogue ?? null;
    const dialogueSignature = dialogue ? `${dialogue.npcName}|${dialogue.text}` : '';
    if (dialogueSignature !== this.lastDialogueSignature) {
      this.lastDialogueSignature = dialogueSignature;
      this.dialogue.hidden = dialogue === null;
      if (dialogue) {
        this.dialogueName.textContent = dialogue.npcName;
        this.dialogueText.textContent = dialogue.text;
      }
    }

    if (state.player.dead) {
      if (this.lastDead !== true) {
        this.lastDead = true;
        this.death.hidden = false;
        this.lastRespawnText = '';
      }
      const seconds = Math.max(0, state.player.respawnTimer).toFixed(1);
      if (seconds !== this.lastRespawnText) {
        this.lastRespawnText = seconds;
        this.deathSub.innerHTML = `— <b>${seconds}</b> 秒后在出生点复活（装备已保留）`;
      }
    } else if (this.lastDead !== false) {
      this.lastDead = false;
      this.death.hidden = true;
      this.lastRespawnText = '';
    }

    const victoryVisible =
      state.victoryShown ||
      state.wormVictoryShown === true ||
      state.wallVictoryShown === true ||
      state.kingSlimeVictoryShown === true ||
      state.skeletronVictoryShown === true ||
      state.twinsVictoryShown === true ||
      state.destroyerVictoryShown === true ||
      state.primeVictoryShown === true ||
      state.moonLordVictoryShown === true ||
      state.queenBeeVictoryShown === true ||
      state.planteraVictoryShown === true;
    if (this.lastVictoryShown !== victoryVisible) {
      this.lastVictoryShown = victoryVisible;
      this.victory.hidden = !victoryVisible;
      this.lastVictorySignature = '';
    }
    if (victoryVisible) {
      const moonLordVictory = state.moonLordVictoryShown === true;
      const planteraVictory = !moonLordVictory && state.planteraVictoryShown === true;
      const queenBeeVictory =
        !moonLordVictory && !planteraVictory && state.queenBeeVictoryShown === true;
      const primeVictory =
        !moonLordVictory && !planteraVictory && !queenBeeVictory && state.primeVictoryShown === true;
      const destroyerVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        state.destroyerVictoryShown === true;
      const twinsVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        !destroyerVictory &&
        state.twinsVictoryShown === true;
      const wallVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        !destroyerVictory &&
        !twinsVictory &&
        state.wallVictoryShown === true;
      const kingVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        !destroyerVictory &&
        !twinsVictory &&
        !wallVictory &&
        state.kingSlimeVictoryShown === true;
      const wormVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        !destroyerVictory &&
        !twinsVictory &&
        !wallVictory &&
        !kingVictory &&
        state.wormVictoryShown === true;
      const skeletronVictory =
        !moonLordVictory &&
        !planteraVictory &&
        !queenBeeVictory &&
        !primeVictory &&
        !destroyerVictory &&
        !twinsVictory &&
        !wallVictory &&
        !kingVictory &&
        !wormVictory &&
        state.skeletronVictoryShown === true;
      const signature = [
        moonLordVictory
          ? 'moonlord'
          : planteraVictory
            ? 'plantera'
            : queenBeeVictory
              ? 'queenbee'
              : primeVictory
                ? 'prime'
                : destroyerVictory
                  ? 'destroyer'
                  : twinsVictory
                    ? 'twins'
                    : wallVictory
                      ? 'wall'
                      : kingVictory
                        ? 'king'
                        : wormVictory
                          ? 'worm'
                          : skeletronVictory
                            ? 'skeletron'
                            : 'eye',
        state.time.dayCount,
        state.player.equippedArmor ?? 'none',
        getPlayerDefense(state.player),
        state.player.coins ?? 0,
        state.boss.defeatedCount,
        state.kingSlime?.defeatedCount ?? 0,
        state.wormBoss?.defeatedCount ?? 0,
        state.queenBee?.defeatedCount ?? 0,
        state.wallBoss?.defeatedCount ?? 0,
        state.skeletron?.defeatedCount ?? 0,
        state.twinsBoss?.defeatedCount ?? 0,
        state.destroyerBoss?.defeatedCount ?? 0,
        state.skeletronPrime?.defeatedCount ?? 0,
        state.plantera?.defeatedCount ?? 0,
        state.moonLord?.defeatedCount ?? 0,
      ].join('|');
      if (signature !== this.lastVictorySignature) {
        this.lastVictorySignature = signature;
        this.victoryTitle.textContent = moonLordVictory
          ? '弑杀月亮领主 · 终局大圆满！'
          : planteraVictory
            ? '斩杀世纪之花 · 丛林霸主陨落！'
            : queenBeeVictory
              ? '击败蜂后 · 丛林蜂巢制霸！'
              : primeVictory
                ? '摧毁机械骷髅王 · 机械三王终结！'
                : destroyerVictory
                  ? '粉碎毁灭者 · 钢铁巨虫陨落！'
                  : twinsVictory
                    ? '击毁双子魔眼 · 机械纪元征服！'
                    : wallVictory
                      ? '击败血肉之墙 · 肉前大结局达成！'
                      : kingVictory
                        ? '击败史莱姆王 · 凝胶征服达成！'
                        : wormVictory
                          ? '全歼噬地巨虫 · 腐化征服达成！'
                          : skeletronVictory
                            ? '击败骷髅王 · 地牢诅咒解除！'
                            : '击败暗夜之眼 · 通关达成！';
        this.victorySub.textContent = moonLordVictory
          ? '星界陨落，你获得了夜明锭与日耀之翼！快去锻造终极神兵「天顶剑」，按 B 查看全 Boss 图鉴！'
          : planteraVictory
            ? '丛林的怒火已平息，你获得了「种子弯刀」与「孢子囊」饰品！'
            : queenBeeVictory
              ? '蜂群已臣服，你获得了自动追踪「蜂枪」与反击「蜂巢」饰品！'
              : primeVictory
            ? '你获得了恐惧之魂与神圣锭，快去锻造终局传说神兵「泰拉刃」与神圣护甲！'
            : destroyerVictory
              ? '你获得了力量之魂与神圣锭，距离终局神兵「泰拉刃」更进一步！'
              : twinsVictory
                ? '你获得了神圣锭与飞翔之魂，可锻造传奇断钢圣剑与天使之翼！'
                : wallVictory
                  ? '古老的光明与黑暗之魂已释放 — 地下涌现出秘银与精金矿脉！'
                  : kingVictory
                    ? '你获得了史莱姆鞍与皇家凝胶，史莱姆雨已停歇'
                    : wormVictory
                      ? '你已征服腐化深渊，成为微缩泰拉瑞亚传奇冒险者'
                      : skeletronVictory
                        ? '地牢的古老诅咒已经消散，村正与钴护盾等你取回'
                        : '恭喜你完成了微缩泰拉瑞亚的完整冒险闭环';
        this.victoryStats.innerHTML = this.renderVictoryStats(state);
      }
    }

    // Canvas toasts sit underneath the inventory/shop modals, so mirror
    // important craft/save/purchase messages in a DOM toast while one is open.
    const showToast =
      (state.inventoryOpen || shopOpen || openStorage !== null) &&
      state.statusMessageTimer > 0 &&
      state.statusMessage.length > 0;
    if (showToast) {
      if (this.toast.hidden) {
        this.toast.hidden = false;
      }
      if (state.statusMessage !== this.lastToastText) {
        this.lastToastText = state.statusMessage;
        this.toast.textContent = state.statusMessage;
      }
    } else if (!this.toast.hidden) {
      this.toast.hidden = true;
      this.lastToastText = '';
    }
  }

  destroy(): void {
    this.inventory.removeEventListener('click', this.handleInventoryClick);
    this.checklist.removeEventListener('click', this.handleChecklistClick);
    this.pylonOverlayEl.removeEventListener('click', this.handlePylonClick);
    this.shop.removeEventListener('click', this.handleShopClick);
    this.chest.removeEventListener('click', this.handleChestClick);
    this.root.remove();
    this.style.remove();
  }

  private readonly handleChecklistClick = (event: MouseEvent): void => {
    if (event.target === this.checklist) {
      this.actions.onCloseChecklist?.();
    }
  };

  private readonly handlePylonClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target === this.pylonOverlayEl) {
      this.actions.onClosePylons?.();
      return;
    }
    const teleportButton = target.closest<HTMLElement>('[data-pylon-tp]');
    if (teleportButton) {
      const biome = teleportButton.dataset.pylonTp;
      if (biome) {
        this.actions.onTeleportPylon?.(biome as PylonBiome);
      }
    }
  };

  private createToolbarButton(label: string, action: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.action = action;
    return button;
  }

  private readonly handleInventoryClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target === this.inventory) {
      this.actions.onToggleInventory();
      return;
    }
    const accessoryButton = target.closest<HTMLElement>('[data-unequip]');
    if (accessoryButton) {
      const index = Number(accessoryButton.dataset.unequip);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onUnequipAccessory(index);
      }
      return;
    }
    const trashSelected = target.closest<HTMLElement>('[data-trash-selected]');
    if (trashSelected) {
      const index = Number(trashSelected.dataset.trashSelected);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onTrashSlot(index);
      }
      return;
    }
    if (target.closest<HTMLElement>('[data-trash]')) {
      this.actions.onRestoreTrash();
      return;
    }
    const slotButton = target.closest<HTMLElement>('[data-slot]');
    if (slotButton) {
      const index = Number(slotButton.dataset.slot);
      if (Number.isInteger(index) && index >= 0) {
        if (event.shiftKey) {
          this.actions.onTrashSlot(index);
        } else {
          this.actions.onSlotClick(index);
        }
      }
      return;
    }
    const craftButton = target.closest<HTMLElement>('[data-craft]');
    if (craftButton) {
      const recipeId = craftButton.dataset.craft;
      if (recipeId) {
        this.actions.onCraft(recipeId);
      }
    }
  };

  private readonly handleShopClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target === this.shop) {
      this.actions.onCloseShop();
      return;
    }
    const buyButton = target.closest<HTMLElement>('[data-offer]');
    if (buyButton) {
      const offerId = buyButton.dataset.offer;
      if (offerId) {
        this.actions.onBuyOffer(offerId);
      }
    }
  };

  private readonly handleChestClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target === this.chest) {
      this.actions.onCloseStorageChest();
      return;
    }
    const depositButton = target.closest<HTMLElement>('[data-deposit]');
    if (depositButton) {
      const index = Number(depositButton.dataset.deposit);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onDepositToChest(index);
      }
      return;
    }
    const withdrawButton = target.closest<HTMLElement>('[data-withdraw]');
    if (withdrawButton) {
      const index = Number(withdrawButton.dataset.withdraw);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onWithdrawFromChest(index);
      }
    }
  };

  private renderShop(state: GameState): string {
    const coins = state.player.coins ?? 0;
    const offers = getShopOffersForNpc(state.activeShopNpc);
    return offers.map((offer) => {
      const item = ITEMS[offer.itemId];
      const affordable = coins >= offer.price;
      const accent = itemAccent(offer.itemId);
      const offerClass = affordable ? 'tr-shop-offer is-affordable' : 'tr-shop-offer';
      return `<div class="${offerClass}">
        <span class="tr-shop-swatch" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(SLOT_SHORT_NAMES[offer.itemId])}</span>
        <div class="tr-shop-main">
          <div class="tr-shop-name">${escapeHtml(item.name)}<span>×${offer.count}</span></div>
          <div class="tr-shop-desc">${escapeHtml(offer.description)}</div>
        </div>
        <span class="tr-shop-price">金币 ${offer.price}</span>
        <button type="button" class="tr-shop-buy" data-offer="${escapeHtml(offer.id)}" ${affordable ? '' : 'disabled'}>购买</button>
      </div>`;
    }).join('');
  }

  private inventorySignature(state: GameState, nearWorkbench: boolean): string {
    const player = state.player;
    const slots = player.inventory
      .map((slot) => (slot ? `${slot.itemId}:${slot.count}` : '-'))
      .join(',');
    const accessories = (player.accessories ?? [])
      .map((itemId) => itemId ?? '-')
      .join(',');
    const trash = player.trashSlot
      ? `${player.trashSlot.itemId}:${player.trashSlot.count}`
      : '-';
    return [
      player.selectedSlot,
      player.equippedArmor ?? 'none',
      accessories,
      getPlayerDefense(player),
      nearWorkbench ? 'bench' : 'nobench',
      slots,
      trash,
    ].join('|');
  }

  private renderInventory(state: GameState, nearWorkbench: boolean): string {
    const player = state.player;
    const defense = getPlayerDefense(player);
    const armorName = player.equippedArmor ? ITEMS[player.equippedArmor].name : '未穿戴护甲';
    const armorColor = player.equippedArmor
      ? itemAccent(player.equippedArmor)
      : 'rgba(148, 163, 184, 0.35)';
    const hotbarSlots: string[] = [];
    for (let index = 0; index < 9; index += 1) {
      hotbarSlots.push(this.renderSlot(player, index, true));
    }
    const backpackSlots: string[] = [];
    for (let index = 9; index < INVENTORY_SIZE; index += 1) {
      backpackSlots.push(this.renderSlot(player, index, false));
    }
    const accessorySlots: string[] = [];
    for (let index = 0; index < ACCESSORY_SLOTS; index += 1) {
      accessorySlots.push(this.renderAccessory(player, index));
    }
    const recipes = RECIPES.map((recipe) =>
      this.renderRecipe(state, recipe, nearWorkbench),
    ).join('');

    const workbenchClass = nearWorkbench ? 'tr-workbench is-ready' : 'tr-workbench';
    const workbenchText = nearWorkbench ? '工作台就绪' : '需靠近工作台';
    const trash = player.trashSlot ?? null;
    let trashMarkup: string;
    if (trash) {
      const trashItem = ITEMS[trash.itemId];
      const trashShort = SLOT_SHORT_NAMES[trash.itemId];
      const trashAccent = itemAccent(trash.itemId);
      trashMarkup = `<button type="button" class="tr-trash-slot is-filled" data-trash="1" title="垃圾桶暂存：${escapeHtml(trashItem.name)} ×${trash.count}，点击取回">
        <span class="tr-trash-swatch" style="background:linear-gradient(145deg, ${trashItem.color}, ${trashAccent})">${escapeHtml(trashShort)}</span>
        <span class="tr-trash-main">
          <span class="tr-trash-title">${escapeHtml(trashItem.name)} ×${trash.count}</span>
          <span class="tr-trash-hint">点击取回</span>
        </span>
      </button>`;
    } else {
      trashMarkup = `<button type="button" class="tr-trash-slot" data-trash="1" title="垃圾桶为空">
        <span class="tr-trash-empty">🗑 垃圾桶（Shift+点槽秒扔）</span>
      </button>`;
    }

    return `
      <section class="tr-left">
        <div class="tr-armor">
          <div class="tr-armor-icon" style="color:${armorColor}">${player.equippedArmor ? '🛡' : '◇'}</div>
          <div class="tr-armor-main">
            <div class="tr-armor-label">当前穿戴</div>
            <div class="tr-armor-name">${escapeHtml(armorName)}</div>
          </div>
          <div class="tr-defense">防御 ${defense}</div>
        </div>
        <div class="tr-accessories">
          ${accessorySlots.join('')}
        </div>
        <div class="tr-inv-grid">
          ${hotbarSlots.join('')}
          ${backpackSlots.join('')}
        </div>
        <div class="tr-trash-row">
          <button type="button" class="tr-trash-btn" data-trash-selected="${player.selectedSlot}" title="把当前选中的快捷栏物品丢进垃圾桶">🗑 丢弃选中</button>
          ${trashMarkup}
        </div>
        <div class="tr-inv-hint">
          第 1 行为<b>快捷栏 1-9</b>。点击槽位：盔甲直接穿戴，饰品装入上方 3 格饰品栏，回复品直接使用，其余与当前选中快捷栏交换。<b>Shift + 点击任意槽位</b>可秒扔进垃圾桶，点击垃圾桶可取回。
        </div>
      </section>
      <section class="tr-right">
        <div class="tr-craft-head">
          <div class="tr-craft-title">合成配方</div>
          <div class="${workbenchClass}">${workbenchText}</div>
        </div>
        <div class="tr-recipe-list">${recipes}</div>
      </section>
    `;
  }

  private renderStorageChest(
    state: GameState,
    chest: StorageChestData | null,
  ): string {
    const player = state.player;
    const inventorySlots = player.inventory
      .map((slot, index) => this.renderTransferSlot(slot, 'deposit', index))
      .join('');
    const chestSlots: string[] = [];
    for (let index = 0; index < STORAGE_CHEST_SIZE; index += 1) {
      chestSlots.push(this.renderTransferSlot(chest?.slots[index] ?? null, 'withdraw', index));
    }
    const usedSlots = chest
      ? chest.slots.filter((slot) => slot !== null).length
      : 0;
    return `
      <section class="tr-chest-column">
        <div class="tr-chest-subtitle">背包 · 点击存入<span>36 格 · 一键转移</span></div>
        <div class="tr-chest-grid tr-chest-inv-grid">${inventorySlots}</div>
        <div class="tr-chest-hint">点击背包中有物品的槽位，整组存入右侧木箱；木箱装满时会保留剩余物品。</div>
      </section>
      <section class="tr-chest-column">
        <div class="tr-chest-subtitle">储物箱 · 点击取回<span>${usedSlots}/${STORAGE_CHEST_SIZE} 格已用</span></div>
        <div class="tr-chest-grid">${chestSlots.join('')}</div>
        <div class="tr-chest-hint">点击木箱中的物品可整组取回背包；按 Esc 或 E 关闭木箱。</div>
      </section>
    `;
  }

  private renderTransferSlot(
    slot: InventorySlot | null,
    mode: 'deposit' | 'withdraw',
    index: number,
  ): string {
    const action = mode === 'deposit' ? 'data-deposit' : 'data-withdraw';
    if (!slot) {
      return `<button type="button" class="tr-slot" ${action}="${index}" title="空槽位" disabled><span class="tr-slot-empty">·</span></button>`;
    }
    const item = ITEMS[slot.itemId];
    const shortName = SLOT_SHORT_NAMES[slot.itemId];
    const iconClass = shortName.length > 2 ? 'tr-slot-icon is-long' : 'tr-slot-icon';
    const accent = itemAccent(slot.itemId);
    const hint = mode === 'deposit' ? '点击存入' : '点击取回';
    return `<button type="button" class="tr-slot" ${action}="${index}" title="${escapeHtml(item.name)} ×${slot.count} · ${hint}">
      <span class="${iconClass}" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(shortName)}</span>
      ${slot.count > 1 ? `<span class="tr-slot-count">${slot.count}</span>` : ''}
    </button>`;
  }

  private renderVictoryStats(state: GameState): string {
    const player = state.player;
    const armorName = player.equippedArmor ? ITEMS[player.equippedArmor].name : '未穿戴护甲';
    const defense = getPlayerDefense(player);
    const coins = player.coins ?? 0;
    const wormCount = state.wormBoss?.defeatedCount ?? 0;
    const wallCount = state.wallBoss?.defeatedCount ?? 0;
    const kingCount = state.kingSlime?.defeatedCount ?? 0;
    const skeletronCount = state.skeletron?.defeatedCount ?? 0;
    const twinsCount = state.twinsBoss?.defeatedCount ?? 0;
    const destroyerCount = state.destroyerBoss?.defeatedCount ?? 0;
    const primeCount = state.skeletronPrime?.defeatedCount ?? 0;
    const moonLordCount = state.moonLord?.defeatedCount ?? 0;
    const queenBeeCount = state.queenBee?.defeatedCount ?? 0;
    const planteraCount = state.plantera?.defeatedCount ?? 0;
    return `
      <div class="tr-victory-stat">
        <span>当前天数</span>
        <b>第 ${state.time.dayCount} 天</b>
      </div>
      <div class="tr-victory-stat">
        <span>护甲与防御 / 金币</span>
        <b>${escapeHtml(armorName)} · 防御 ${defense} / 金币 ${coins}</b>
      </div>
      <div class="tr-victory-stat">
        <span>暗夜之眼击败</span>
        <b>已击败 ${state.boss.defeatedCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>噬地巨虫击败</span>
        <b>已击败 ${wormCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>血肉之墙击败</span>
        <b>已击败 ${wallCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>史莱姆王击败</span>
        <b>已击败 ${kingCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>骷髅王击败</span>
        <b>已击败 ${skeletronCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>双子魔眼击败</span>
        <b>已击败 ${twinsCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>毁灭者击败</span>
        <b>已击败 ${destroyerCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>机械骷髅王击败</span>
        <b>已击败 ${primeCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>蜂后 / 世纪之花击败</span>
        <b>${queenBeeCount} / ${planteraCount} 次</b>
      </div>
      <div class="tr-victory-stat">
        <span>月亮领主击败</span>
        <b>已击败 ${moonLordCount} 次</b>
      </div>
    `;
  }

  private renderSlot(player: PlayerState, index: number, hotbar: boolean): string {
    const slot = player.inventory[index] ?? null;
    const selected = hotbar && player.selectedSlot === index;
    const classes = [
      'tr-slot',
      hotbar ? 'is-hotbar' : '',
      selected ? 'is-selected' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const key = hotbar ? `<span class="tr-slot-key">${index + 1}</span>` : '';
    if (!slot) {
      return `<button type="button" class="${classes}" data-slot="${index}" title="空槽位">${key}<span class="tr-slot-empty">·</span></button>`;
    }
    const item = ITEMS[slot.itemId];
    const label = slotLabel(slot);
    const color = item.color;
    const accent = itemAccent(slot.itemId);
    const shortName = SLOT_SHORT_NAMES[slot.itemId];
    const iconClass = shortName.length > 2 ? 'tr-slot-icon is-long' : 'tr-slot-icon';
    const count = slot.count > 1 ? `<span class="tr-slot-count">${slot.count}</span>` : '';
    return `<button type="button" class="${classes}" data-slot="${index}" title="${escapeHtml(label)} ×${slot.count}">
      ${key}
      <span class="${iconClass}" style="background:linear-gradient(145deg, ${color}, ${accent})">${escapeHtml(shortName)}</span>
      ${count}
    </button>`;
  }

  private renderAccessory(player: PlayerState, index: number): string {
    const itemId = player.accessories?.[index] ?? null;
    if (!itemId) {
      return `<div class="tr-accessory is-empty">
        <span class="tr-accessory-icon" style="color:rgba(148,163,184,0.4)">◇</span>
        <span class="tr-accessory-main">
          <span class="tr-accessory-label">饰品 ${index + 1}</span>
          <span class="tr-accessory-name">空槽位</span>
        </span>
      </div>`;
    }
    const item = ITEMS[itemId];
    const shortName = SLOT_SHORT_NAMES[itemId];
    const accent = itemAccent(itemId);
    return `<button type="button" class="tr-accessory is-filled" data-unequip="${index}" title="点击卸下 ${escapeHtml(item.name)}">
      <span class="tr-accessory-icon" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(shortName)}</span>
      <span class="tr-accessory-main">
        <span class="tr-accessory-label">饰品 ${index + 1} · 点击卸下</span>
        <span class="tr-accessory-name">${escapeHtml(item.name)}</span>
      </span>
    </button>`;
  }

  private renderRecipe(state: GameState, recipe: RecipeDef, nearWorkbench: boolean): string {
    const player = state.player;
    const craftable = canCraft(state.world, player, recipe);
    const result = ITEMS[recipe.result.itemId];
    const ingredients = recipe.ingredients
      .map((ingredient) => {
        const owned = countItem(player, ingredient.itemId);
        const enough = owned >= ingredient.count;
        const className = enough ? 'tr-ingredient has-enough' : 'tr-ingredient is-missing';
        return `<span class="${className}">${escapeHtml(itemLabel(ingredient.itemId))} ${owned}/${ingredient.count}</span>`;
      })
      .join('');
    const requirement = recipe.requiresWorkbench
      ? nearWorkbench
        ? '<span class="tr-recipe-req is-ready">工作台就绪</span>'
        : '<span class="tr-recipe-req">需靠近工作台</span>'
      : '<span class="tr-recipe-req is-ready">徒手合成</span>';
    const recipeClass = craftable ? 'tr-recipe is-craftable' : 'tr-recipe';
    const buttonClass = craftable ? 'tr-craft-button is-craftable' : 'tr-craft-button';
    const disabled = craftable ? '' : 'disabled';
    return `<div class="${recipeClass}">
      <div class="tr-recipe-top">
        <span class="tr-recipe-swatch" style="background:${result.color}"></span>
        <span class="tr-recipe-name">${escapeHtml(result.name)}</span>
        <span class="tr-recipe-out">×${recipe.result.count}</span>
      </div>
      <div class="tr-ingredients">${ingredients}</div>
      <div class="tr-recipe-foot">
        ${requirement}
        <button type="button" class="${buttonClass}" data-craft="${escapeHtml(recipe.id)}" ${disabled}>合成</button>
      </div>
    </div>`;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
