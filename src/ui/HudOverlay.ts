import {
  ACCESSORY_SLOTS,
  AMMO_SLOTS,
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  STORAGE_CHEST_SIZE,
  TILE_SIZE,
} from '../constants';
import type {
  GameState,
  InvasionKind,
  InventorySlot,
  ItemId,
  ItemPrefixId,
  PlayerState,
  PylonBiome,
  RecipeDef,
  StorageChestData,
  WeatherKind,
  WorldEvilType,
} from '../types';
import {
  BGM_TRACK_LABELS,
  BGM_TRACK_META,
  type BgmTrackId,
} from '../audio/SoundEngine';
import {
  canCraft,
  countItem,
  findStorageChest,
  getPlayerDefense,
} from '../systems/InventorySystem';
import {
  ACHIEVEMENTS,
  getBestiarySummary,
} from '../systems/BestiaryAndAchievementsSystem';
import {
  formatGuideMaterialLookupText,
  syncCoinSlotsFromTotal,
  switchPlayerLoadout,
} from '../systems/ExtendedInventorySystem';
import {
  ORDERED_PLACEABLE_STATIONS,
  STATION_META,
  getNearbyStations,
  getRecipeRequiredStation,
  getStationSignature,
  type NearbyStations,
} from '../systems/CraftingStationSystem';
import {
  PREFIX_DEFS,
  describePrefixBonuses,
  formatPrefixedItemName,
  isValidPrefixForItem,
  listReforgeableSlots,
  type PrefixDef,
  type ReforgeableSlot,
} from '../systems/ReforgeSystem';
import { getWeatherLabel } from '../systems/WeatherSystem';
import { getInvasionLabel } from '../systems/InvasionSystem';
import { isVanityEquippableItem } from '../systems/FurnitureAndVanitySystem';
import { renderBossChecklistHtml } from './BossChecklist';
import { renderNpcDirectoryHtml } from './NpcDirectory';
import {
  getShopOffersForNpc,
  getShopTitleForNpc,
} from '../systems/TownNpcExtras';
import { getMinionCap } from '../systems/MinionSystem';
import { computePlayerClassStats } from '../systems/LoadoutAndClassSystem';
import { renderPylonNetworkHtml } from '../systems/PylonSystem';
import {
  PILLAR_META,
  getNearestActivePillar,
} from '../systems/LunarPillarsSystem';
import {
  CRAFT_FILTER_TABS,
  matchesCraftFilter,
  renderItemTooltipHtml,
  type CraftFilterTab,
} from './ItemTooltip';
import { renderHelpGuideHtml } from './HelpGuide';
import { GraphicsPanel } from './GraphicsPanel';
import { WorldMapOverlay } from './WorldMapOverlay';

export interface HudActions {
  onToggleInventory: () => void;
  onToggleChecklist?: () => void;
  onCloseChecklist?: () => void;
  onCraft: (recipeId: string) => void;
  onSlotClick: (slotIndex: number) => void;
  onUnequipAccessory: (accIndex: number) => void;
  onEquipAmmoSlot?: (slotIndex: number) => void;
  onUnequipAmmoSlot?: (ammoIndex: number) => void;
  onSave: () => void;
  onNewWorld: () => void;
  onNewWorldWithEvil?: (evilType: WorldEvilType) => void;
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
  onEquipVanity?: (slotIndex: number) => void;
  onUnequipVanity?: () => void;
  onDepositAllToChest?: () => void;
  onLootAllFromChest?: () => void;
  onSortChest?: () => void;
  onQuickStackChest?: () => void;
  onTogglePylons?: () => void;
  onClosePylons?: () => void;
  onToggleWorldMap?: () => void;
  onTeleportPylon?: (biome: PylonBiome) => void;
  onHousingQuery?: () => void;
  onGuideNextTip?: () => void;
  onReforgeSlot?: (slotIndex: number) => void;
  onToggleFavorite?: (slotIndex: number) => void;
  onToggleSmartCursor?: () => void;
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
  flex-direction: column;
  align-items: flex-end;
  gap: 0;
  z-index: 60;
  pointer-events: auto;
}
.tr-toolbar-group {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 2px solid #0a0f22;
  border-radius: 3px;
  background: rgba(21, 31, 64, 0.90);
  box-shadow: 0 3px 0 rgba(5, 8, 18, 0.72), inset 1px 1px 0 rgba(147, 197, 253, 0.30), inset -1px -1px 0 rgba(8, 12, 28, 0.85);
}
.tr-toolbar button {
  padding: 4px 7px;
  border-radius: 2px;
  border: 1px solid transparent;
  background: transparent;
  color: #e2ecff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-shadow: 1px 1px 0 rgba(5, 8, 18, 0.85);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.tr-toolbar button:hover {
  background: rgba(38, 56, 108, 0.95);
  border-color: #e5b94c;
  color: #fef08a;
}
.tr-toolbar button.is-active {
  background: rgba(74, 54, 18, 0.92);
  border-color: #f4c553;
  color: #fef08a;
  box-shadow: inset 1px 1px 0 rgba(254, 240, 138, 0.35);
}
.tr-menu-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  min-width: 186px;
  padding: 8px;
  border: 2px solid #0a0f22;
  border-radius: 3px;
  background: rgba(18, 27, 56, 0.96);
  box-shadow: 0 6px 0 rgba(5, 8, 18, 0.68), inset 1px 1px 0 rgba(147, 197, 253, 0.28), inset -1px -1px 0 rgba(8, 12, 28, 0.88);
  animation: trMenuIn 110ms ease-out;
}
@keyframes trMenuIn {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}
.tr-menu-popover button {
  width: 100%;
  padding: 5px 8px;
  text-align: left;
  white-space: nowrap;
}
.tr-toolbar .tr-muted { color: #94a3b8; }
.tr-toolbar button.tr-bgm-theme {
  padding-left: 6px;
  border-left: 2px solid var(--tr-bgm-accent, #93c5fd);
  color: var(--tr-bgm-accent, #e2ecff);
  text-shadow:
    0 0 7px var(--tr-bgm-accent, rgba(147, 197, 253, 0.55)),
    1px 1px 0 rgba(5, 8, 18, 0.85);
}
.tr-toolbar button.tr-bgm-theme:hover {
  border-left-color: var(--tr-bgm-accent, #fef08a);
  color: #fef08a;
}
.tr-now-playing {
  position: absolute;
  top: 90px;
  left: 12px;
  z-index: 35;
  padding: 3px 8px;
  border: 2px solid #0a0f22;
  border-radius: 3px;
  background: rgba(20, 30, 62, 0.86);
  color: #dbeafe;
  font-size: 10px;
  letter-spacing: 0.04em;
  pointer-events: none;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
  box-shadow: 0 2px 0 rgba(5, 8, 18, 0.65), inset 1px 1px 0 rgba(147, 197, 253, 0.22);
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
  border: 1px solid rgba(251, 191, 36, 0.42);
  border-radius: 6px;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.94), rgba(6, 12, 21, 0.94));
  color: #fde68a;
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
  pointer-events: none;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow:
    0 6px 18px rgba(0, 0, 0, 0.42),
    0 0 16px rgba(56, 189, 248, 0.18),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  animation: trToastIn 180ms ease-out;
}
@keyframes trToastIn {
  from { opacity: 0; transform: translate(-50%, -6px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
.tr-tooltip {
  position: fixed;
  z-index: 95;
  pointer-events: none;
  max-width: 260px;
}
.tr-tt-card {
  min-width: 180px;
  max-width: 260px;
  padding: 8px 10px;
  border: 1px solid rgba(251, 191, 36, 0.38);
  border-radius: 8px;
  background: linear-gradient(165deg, rgba(12, 19, 34, 0.97), rgba(6, 10, 19, 0.98));
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow:
    0 12px 28px rgba(0, 0, 0, 0.62),
    inset 0 1px 0 rgba(255, 255, 255, 0.07);
  color: #e5edf7;
  font-family: inherit;
  animation: trTooltipIn 90ms ease-out;
}
@keyframes trTooltipIn {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}
.tr-tt-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.tr-tt-name {
  color: #f8fafc;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-shadow: 0 1px 2px #000;
}
.tr-tt-count {
  color: #fbbf24;
  font-size: 10px;
  font-weight: 700;
}
.tr-tt-cat {
  margin-left: auto;
  padding: 1px 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 3px;
  background: rgba(15, 23, 42, 0.72);
  color: #94a3b8;
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.tr-tt-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 5px;
  margin-top: 6px;
}
.tr-tt-stat {
  padding: 1px 5px;
  border: 1px solid rgba(96, 165, 250, 0.28);
  border-radius: 3px;
  background: rgba(30, 64, 175, 0.18);
  color: #bfdbfe;
  font-size: 9px;
  white-space: nowrap;
}
.tr-tt-desc {
  margin-top: 6px;
  color: #a9b8cc;
  font-size: 10px;
  line-height: 1.45;
}
.tr-tt-hint {
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px dashed rgba(148, 163, 184, 0.22);
  color: #fcd34d;
  font-size: 9px;
  line-height: 1.4;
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
.tr-status-capsules {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tr-breath-row {
  align-self: flex-start;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px 5px;
  border: 1px solid rgba(56, 189, 248, 0.46);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(8, 47, 73, 0.94), rgba(3, 15, 28, 0.93));
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(224, 247, 255, 0.14);
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.tr-breath-label {
  color: #7dd3fc;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.72);
}
.tr-breath-bubbles {
  display: flex;
  align-items: center;
  gap: 3px;
}
.tr-bubble {
  position: relative;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1px solid rgba(56, 189, 248, 0.32);
  background: rgba(8, 22, 40, 0.92);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.72);
  transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease, opacity 120ms ease;
}
.tr-bubble.is-full {
  border-color: rgba(186, 230, 253, 0.92);
  background: radial-gradient(circle at 35% 30%, #f0f9ff 0 18%, #7dd3fc 24%, #22d3ee 58%, #0369a1 100%);
  box-shadow: 0 0 5px rgba(56, 189, 248, 0.75), inset 0 -1px 1px rgba(3, 105, 161, 0.62);
}
.tr-bubble.is-half {
  border-color: rgba(125, 211, 252, 0.66);
  background: linear-gradient(180deg, rgba(125, 211, 252, 0.88) 0 48%, rgba(8, 22, 40, 0.9) 52% 100%);
  opacity: 0.78;
  box-shadow: 0 0 3px rgba(56, 189, 248, 0.38), inset 0 -1px 1px rgba(3, 105, 161, 0.5);
}
.tr-bubble.is-empty {
  border-color: rgba(51, 65, 85, 0.78);
  background: rgba(4, 10, 20, 0.94);
  opacity: 0.72;
}
.tr-bubble-gloss {
  position: absolute;
  top: 1px;
  left: 2px;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.96);
  opacity: 0;
  pointer-events: none;
}
.tr-bubble.is-full .tr-bubble-gloss { opacity: 1; }
.tr-breath-row.is-critical {
  animation: trBreathCritical 640ms steps(2, end) infinite;
}
.tr-breath-row.is-critical .tr-breath-label { color: #fecaca; }
.tr-breath-row.is-critical .tr-bubble { border-color: rgba(248, 113, 113, 0.55); }
.tr-breath-row.is-critical .tr-bubble.is-full {
  border-color: rgba(254, 202, 202, 0.92);
  background: radial-gradient(circle at 35% 30%, #fff1f2 0 18%, #fca5a5 24%, #ef4444 58%, #7f1d1d 100%);
  box-shadow: 0 0 6px rgba(239, 68, 68, 0.82), inset 0 -1px 1px rgba(127, 29, 29, 0.7);
}
@keyframes trBreathCritical {
  0%, 100% {
    border-color: rgba(248, 113, 113, 0.95);
    box-shadow: 0 0 11px rgba(239, 68, 68, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  }
  50% {
    border-color: rgba(125, 211, 252, 0.95);
    box-shadow: 0 0 13px rgba(56, 189, 248, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  }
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
.tr-vanity-bar {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 7px 9px;
  margin-bottom: 9px;
  border: 1px solid rgba(249, 168, 212, 0.34);
  border-radius: 5px;
  background:
    linear-gradient(135deg, rgba(83, 28, 62, 0.58), rgba(15, 23, 42, 0.62));
  box-shadow:
    inset 0 1px 0 rgba(251, 207, 232, 0.16),
    0 2px 10px rgba(0, 0, 0, 0.22);
  color: #fbcfe8;
  font-family: inherit;
  text-align: left;
}
button.tr-vanity-bar {
  cursor: default;
}
button.tr-vanity-bar.is-filled {
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
}
button.tr-vanity-bar.is-filled:hover {
  border-color: rgba(249, 168, 212, 0.82);
  background:
    linear-gradient(135deg, rgba(112, 37, 84, 0.74), rgba(30, 27, 75, 0.7));
  box-shadow:
    inset 0 1px 0 rgba(251, 207, 232, 0.28),
    0 0 14px rgba(249, 168, 212, 0.26);
}
.tr-vanity-icon {
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 4px;
  border: 1px solid rgba(251, 207, 232, 0.42);
  background: rgba(131, 24, 67, 0.42);
  color: #fce7f3;
  font-size: 10px;
  font-weight: 700;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.62);
}
.tr-vanity-icon.is-empty {
  background: rgba(249, 168, 212, 0.1);
  border-color: rgba(249, 168, 212, 0.22);
  color: #f0abfc;
  font-size: 14px;
}
.tr-vanity-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.tr-vanity-label {
  color: #f0abfc;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.06em;
}
.tr-vanity-name {
  color: #fce7f3;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tr-vanity-name.is-empty {
  color: #94a3b8;
  font-size: 10px;
  font-weight: 400;
}
.tr-vanity-hint {
  color: #d8b4fe;
  font-size: 9px;
  opacity: 0.86;
}
.tr-vanity-badge {
  flex: 0 0 auto;
  padding: 2px 6px;
  border: 1px solid rgba(249, 168, 212, 0.55);
  border-radius: 999px;
  background: rgba(131, 24, 67, 0.44);
  color: #fbcfe8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.tr-vanity-select-btn {
  flex: 0 0 auto;
  padding: 6px 9px;
  border: 1px solid rgba(249, 168, 212, 0.58);
  border-radius: 5px;
  background: linear-gradient(180deg, rgba(112, 37, 84, 0.62), rgba(69, 21, 61, 0.66));
  color: #fbcfe8;
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 100ms ease, border-color 100ms ease, color 100ms ease, box-shadow 100ms ease;
}
.tr-vanity-select-btn:hover {
  border-color: #f9a8d4;
  background: linear-gradient(180deg, rgba(157, 45, 111, 0.76), rgba(88, 28, 78, 0.8));
  color: #fff1f7;
  box-shadow: 0 0 10px rgba(249, 168, 212, 0.3);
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
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 9px;
}
.tr-ammo-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 9px;
}
.tr-ammo-title {
  flex: 0 0 auto;
  color: #fbbf24;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.tr-ammo-slots {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  flex: 1 1 auto;
}
.tr-ammo-slot {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 4px 5px;
  border: 1px dashed rgba(251, 191, 36, 0.35);
  border-radius: 5px;
  background: rgba(41, 37, 16, 0.55);
  color: #fde68a;
  font-size: 10px;
  text-align: left;
  cursor: default;
}
.tr-ammo-slot.is-filled {
  cursor: pointer;
  border-style: solid;
  background: rgba(69, 48, 12, 0.65);
}
.tr-ammo-slot.is-filled:hover {
  border-color: rgba(253, 224, 71, 0.85);
  background: rgba(92, 64, 18, 0.78);
}
.tr-ammo-icon {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  display: grid;
  place-items: center;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #fffbeb;
  font-size: 9px;
  font-weight: 700;
}
.tr-ammo-name {
  display: block;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tr-ammo-count { color: #fbbf24; font-size: 9px; }
.tr-class-summary {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 0 9px;
  padding: 6px 8px;
  border: 1px solid rgba(129, 140, 248, 0.3);
  border-radius: 5px;
  background: linear-gradient(90deg, rgba(30, 41, 59, 0.72), rgba(49, 46, 129, 0.35));
  font-size: 10px;
}
.tr-class-summary .tr-class-set { color: #fbbf24; font-weight: 700; }
.tr-class-summary .tr-class-damage { color: #c7d2fe; }
.tr-class-summary .tr-class-extra { color: #94a3b8; }
.tr-class-summary .tr-class-none { color: #64748b; }
.tr-ammo-select-btn {
  border: 1px solid rgba(251, 191, 36, 0.45);
  border-radius: 4px;
  background: rgba(120, 53, 15, 0.55);
  color: #fde68a;
  padding: 3px 7px;
  font-size: 10px;
  cursor: pointer;
}
.tr-ammo-select-btn:hover { background: rgba(146, 64, 14, 0.78); }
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
.tr-chest-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 11px;
  padding: 7px 8px;
  border: 1px solid rgba(182, 134, 60, 0.34);
  border-radius: 5px;
  background: linear-gradient(180deg, rgba(42, 31, 15, 0.72), rgba(16, 12, 6, 0.72));
  box-shadow: inset 0 1px 0 rgba(253, 230, 138, 0.12);
}
.tr-chest-action {
  flex: 1 1 0;
  min-width: 92px;
  padding: 6px 8px;
  border: 1px solid rgba(251, 191, 36, 0.42);
  border-radius: 4px;
  background: linear-gradient(180deg, rgba(69, 52, 13, 0.68), rgba(42, 31, 10, 0.72));
  color: #fde68a;
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  cursor: pointer;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease, box-shadow 110ms ease;
}
.tr-chest-action:hover {
  border-color: #fbbf24;
  background: linear-gradient(180deg, rgba(120, 86, 16, 0.82), rgba(69, 48, 12, 0.86));
  color: #fffbeb;
  box-shadow: 0 0 10px rgba(251, 191, 36, 0.22);
}
.tr-chest-action:active {
  transform: translateY(1px);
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
.tr-craft-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-bottom: 7px;
}
.tr-craft-tab {
  padding: 3px 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 999px;
  background: rgba(8, 13, 24, 0.6);
  color: #94a3b8;
  font-family: inherit;
  font-size: 10px;
  letter-spacing: 0.02em;
  cursor: pointer;
  white-space: nowrap;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
}
.tr-craft-tab:hover {
  border-color: rgba(251, 191, 36, 0.55);
  color: #fde68a;
}
.tr-craft-tab.is-active {
  border-color: rgba(251, 191, 36, 0.7);
  background: rgba(120, 86, 16, 0.3);
  color: #fde68a;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.tr-craft-empty {
  grid-column: 1 / -1;
  padding: 18px 10px;
  border: 1px dashed rgba(148, 163, 184, 0.2);
  border-radius: 6px;
  color: #64748b;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-align: center;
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
.tr-dialogue.is-guide {
  width: min(680px, calc(100vw - 32px));
  max-width: min(680px, calc(100vw - 32px));
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 10px 12px 11px;
  border-color: rgba(214, 168, 74, 0.58);
  border-radius: 8px;
  background: linear-gradient(180deg, rgba(40, 30, 15, 0.97), rgba(14, 11, 6, 0.98));
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.58),
    inset 0 0 26px rgba(120, 80, 20, 0.16),
    inset 0 1px 0 rgba(253, 230, 138, 0.18);
}
.tr-dialogue-name {
  flex: 0 0 auto;
  padding-top: 1px;
  color: #fde68a;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-dialogue.is-guide .tr-dialogue-name {
  color: #ffe9a8;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-shadow: 0 0 10px rgba(251, 191, 36, 0.22), 0 2px 0 #2b1c07;
}
.tr-dialogue-text {
  flex: 1;
  min-width: 0;
  color: #e2e8f0;
  font-size: 11px;
  line-height: 1.5;
}
.tr-dialogue.is-guide .tr-dialogue-text {
  flex: 0 0 auto;
  color: #f1e4c8;
  font-size: 12px;
  line-height: 1.62;
}
.tr-dialogue .tr-close { flex: 0 0 auto; }
.tr-dialogue.is-guide .tr-dialogue-close {
  position: absolute;
  top: 7px;
  right: 8px;
}
.tr-dialogue-tabs {
  display: none;
  align-items: center;
  gap: 4px;
}
.tr-dialogue.is-guide .tr-dialogue-tabs { display: flex; }
.tr-guide-tab {
  padding: 3px 10px;
  border: 1px solid rgba(182, 134, 60, 0.36);
  border-radius: 4px;
  background: rgba(18, 13, 6, 0.7);
  color: #b9a071;
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
}
.tr-guide-tab:hover {
  border-color: rgba(251, 191, 36, 0.62);
  color: #fde68a;
}
.tr-guide-tab.is-active {
  border-color: rgba(251, 191, 36, 0.72);
  background: rgba(120, 86, 16, 0.4);
  color: #ffe9a8;
  box-shadow: inset 0 1px 0 rgba(255, 245, 200, 0.16);
}
.tr-dialogue-tips-foot {
  display: none;
  justify-content: flex-end;
}
.tr-dialogue.is-guide .tr-dialogue-tips-foot { display: flex; }
.tr-guide-next {
  padding: 4px 12px;
  border: 1px solid rgba(214, 168, 74, 0.62);
  border-radius: 4px;
  background: linear-gradient(180deg, rgba(72, 52, 18, 0.92), rgba(36, 26, 9, 0.94));
  color: #ffe9a8;
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 245, 200, 0.18), 0 2px 0 #0c0904;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
}
.tr-guide-next:hover {
  border-color: #fde68a;
  background: linear-gradient(180deg, rgba(102, 74, 26, 0.96), rgba(48, 35, 12, 0.96));
  color: #fffbe8;
}
.tr-dialogue-controls {
  display: none;
  max-height: 340px;
  overflow-y: auto;
  padding-right: 2px;
}
.tr-dialogue.is-guide .tr-dialogue-controls:not([hidden]) { display: block; }
.tr-dialogue-controls .tr-hg-wrap {
  padding: 10px 11px;
  border-radius: 6px;
}
@media (max-width: 560px) {
  .tr-shop-offer { gap: 6px; }
  .tr-shop-price, .tr-shop-buy { min-width: 0; }
  .tr-dialogue { bottom: 80px; }
  .tr-dialogue.is-guide { bottom: 76px; }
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
.tr-tt-prefix {
  padding: 1px 5px;
  border: 1px solid currentColor;
  border-radius: 3px;
  background: rgba(8, 13, 24, 0.72);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.tr-tt-fav {
  padding: 1px 5px;
  border: 1px solid rgba(251, 191, 36, 0.72);
  border-radius: 3px;
  background: rgba(120, 86, 16, 0.32);
  color: #fde047;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 0 8px rgba(251, 191, 36, 0.18);
}
.tr-tt-prefix-bonus {
  padding: 1px 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 3px;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-tt-prefix-bonus.is-positive {
  border-color: rgba(74, 222, 128, 0.42);
  background: rgba(20, 83, 45, 0.34);
  color: #86efac;
}
.tr-tt-prefix-bonus.is-negative {
  border-color: rgba(148, 163, 184, 0.32);
  background: rgba(51, 65, 85, 0.35);
  color: #94a3b8;
}
.tr-slot.is-favorited {
  border-color: #fbbf24;
  background: rgba(87, 63, 12, 0.38);
  box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.52), 0 0 9px rgba(251, 191, 36, 0.22);
}
.tr-slot.is-favorited:hover {
  border-color: #fde047;
  box-shadow: inset 0 0 0 1px rgba(253, 224, 71, 0.62), 0 0 11px rgba(251, 191, 36, 0.32);
}
.tr-slot-fav {
  position: absolute;
  top: 1px;
  z-index: 2;
  color: #fde047;
  font-size: 9px;
  line-height: 1;
  text-shadow: 0 0 4px rgba(251, 191, 36, 0.85), 0 1px 1px #000;
  pointer-events: none;
}
.tr-slot-fav.is-left { left: 2px; }
.tr-slot-fav.is-right { right: 2px; }
.tr-slot-prefix-dot {
  position: absolute;
  left: 4px;
  bottom: 3px;
  z-index: 2;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid rgba(2, 6, 23, 0.72);
  box-shadow: 0 0 4px currentColor;
  pointer-events: none;
}
.tr-accessory { position: relative; }
.tr-accessory-prefix-dot {
  position: absolute;
  left: 4px;
  bottom: 3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid rgba(2, 6, 23, 0.72);
  box-shadow: 0 0 4px currentColor;
  pointer-events: none;
}
.tr-fav-btn {
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid rgba(251, 191, 36, 0.45);
  border-radius: 5px;
  background: rgba(69, 52, 13, 0.55);
  color: #fde68a;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 100ms ease, border-color 100ms ease, color 100ms ease;
}
.tr-fav-btn:hover {
  border-color: #fbbf24;
  background: rgba(120, 86, 16, 0.62);
  color: #fef9c3;
}
.tr-fav-btn.is-active {
  border-color: #fde047;
  background: rgba(161, 98, 7, 0.55);
  color: #fffbeb;
  box-shadow: 0 0 8px rgba(251, 191, 36, 0.25);
}
.tr-trash-btn:disabled {
  border-color: rgba(148, 163, 184, 0.22);
  background: rgba(51, 65, 85, 0.42);
  color: #64748b;
  cursor: not-allowed;
}
.tr-station-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0 0 7px;
}
.tr-station-badge {
  padding: 2px 6px;
  border: 1px solid rgba(100, 116, 139, 0.35);
  border-radius: 3px;
  background: rgba(15, 23, 42, 0.55);
  color: #64748b;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
  transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
}
.tr-station-badge.is-ready {
  border-color: rgba(74, 222, 128, 0.48);
  background: rgba(20, 83, 45, 0.32);
  color: #86efac;
  box-shadow: inset 0 1px 0 rgba(240, 253, 244, 0.08);
}
.tr-craft-search-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 7px;
}
.tr-craft-search-icon {
  flex: 0 0 auto;
  color: #64748b;
  font-size: 10px;
}
.tr-craft-search {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 4px;
  background: rgba(4, 9, 18, 0.72);
  color: #e2e8f0;
  font-family: inherit;
  font-size: 10px;
  outline: none;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.tr-craft-search::placeholder { color: #475569; }
.tr-craft-search:focus {
  border-color: rgba(251, 191, 36, 0.64);
  box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.16), 0 0 10px rgba(251, 191, 36, 0.12);
}
.tr-craft-search-clear {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 3px;
  background: rgba(15, 23, 42, 0.7);
  color: #94a3b8;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
}
.tr-craft-search-clear:hover { color: #fde68a; border-color: rgba(251, 191, 36, 0.5); }
.tr-recipe-station {
  padding: 1px 5px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 3px;
  background: rgba(15, 23, 42, 0.6);
  color: #94a3b8;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-recipe-station.is-ready {
  border-color: rgba(74, 222, 128, 0.42);
  background: rgba(20, 83, 45, 0.3);
  color: #86efac;
}
.tr-recipe-station.is-missing {
  border-color: rgba(248, 113, 113, 0.36);
  background: rgba(69, 21, 23, 0.4);
  color: #fca5a5;
}
.tr-reforge-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-bottom: 4px;
  border: 1px solid rgba(251, 191, 36, 0.4);
  border-radius: 7px;
  background:
    radial-gradient(ellipse at top left, rgba(120, 86, 16, 0.3), transparent 62%),
    linear-gradient(180deg, rgba(31, 23, 10, 0.96), rgba(12, 10, 6, 0.96));
  box-shadow: inset 0 1px 0 rgba(253, 230, 138, 0.14), 0 4px 16px rgba(0, 0, 0, 0.3);
}
.tr-reforge-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px dashed rgba(251, 191, 36, 0.24);
}
.tr-reforge-title {
  color: #fde68a;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-shadow: 0 0 12px rgba(251, 191, 36, 0.22);
}
.tr-reforge-sub { color: #a08a63; font-size: 9px; white-space: nowrap; }
.tr-reforge-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(146px, 1fr));
  gap: 5px;
  max-height: 132px;
  overflow-y: auto;
}
.tr-reforge-card {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 5px 6px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.55);
  color: #cbd5e1;
  font-family: inherit;
  font-size: 9px;
  text-align: left;
  cursor: pointer;
}
.tr-reforge-card:hover { border-color: rgba(251, 191, 36, 0.6); background: rgba(48, 38, 14, 0.72); }
.tr-reforge-card.is-selected {
  border-color: #fbbf24;
  background: rgba(120, 86, 16, 0.34);
  box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.32);
}
.tr-reforge-card-swatch {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 3px;
  color: #fff7ed;
  font-size: 8px;
  font-weight: 700;
}
.tr-reforge-card-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.tr-reforge-card-name {
  overflow: hidden;
  color: #e2e8f0;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tr-reforge-card-cost { color: #fbbf24; font-size: 8px; }
.tr-reforge-detail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 7px 8px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 5px;
  background: rgba(4, 9, 18, 0.45);
}
.tr-reforge-name { flex: 1 1 150px; min-width: 0; font-size: 11px; font-weight: 800; }
.tr-reforge-bonuses { display: flex; flex-wrap: wrap; gap: 3px 4px; }
.tr-reforge-chip {
  padding: 1px 5px;
  border: 1px solid rgba(74, 222, 128, 0.38);
  border-radius: 3px;
  background: rgba(20, 83, 45, 0.32);
  color: #86efac;
  font-size: 8px;
  font-weight: 700;
  white-space: nowrap;
}
.tr-reforge-chip.is-negative {
  border-color: rgba(148, 163, 184, 0.32);
  background: rgba(51, 65, 85, 0.4);
  color: #94a3b8;
}
.tr-reforge-price {
  padding: 2px 7px;
  border: 1px solid rgba(251, 191, 36, 0.46);
  border-radius: 3px;
  background: rgba(120, 86, 16, 0.26);
  color: #fde047;
  font-size: 10px;
  font-weight: 800;
  white-space: nowrap;
}
.tr-reforge-exec {
  padding: 5px 11px;
  border: 1px solid rgba(251, 191, 36, 0.65);
  border-radius: 4px;
  background: linear-gradient(180deg, rgba(161, 98, 7, 0.9), rgba(120, 53, 15, 0.92));
  color: #fffbeb;
  font-family: inherit;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.03em;
  cursor: pointer;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.55);
  box-shadow: inset 0 1px 0 rgba(254, 240, 138, 0.24), 0 2px 0 rgba(5, 8, 18, 0.5);
}
.tr-reforge-exec:hover { border-color: #fde047; background: linear-gradient(180deg, rgba(202, 138, 4, 0.95), rgba(146, 64, 14, 0.95)); }
.tr-reforge-exec:disabled {
  border-color: rgba(148, 163, 184, 0.24);
  background: rgba(51, 65, 85, 0.42);
  color: #64748b;
  cursor: not-allowed;
  box-shadow: none;
}
.tr-reforge-empty {
  padding: 10px;
  border: 1px dashed rgba(148, 163, 184, 0.24);
  border-radius: 5px;
  color: #64748b;
  font-size: 10px;
  text-align: center;
}
.tr-smart-cursor-capsule {
  border-color: rgba(251, 191, 36, 0.72) !important;
  background: linear-gradient(180deg, rgba(87, 63, 12, 0.94), rgba(31, 23, 10, 0.94)) !important;
  color: #fde047 !important;
  box-shadow: 0 0 10px rgba(251, 191, 36, 0.2), inset 0 1px 0 rgba(254, 240, 138, 0.18) !important;
}
@media (max-width: 820px) {
  .tr-panel-body { grid-template-columns: 1fr; }
  .tr-left { border-right: 0; border-bottom: 1px solid rgba(148, 163, 184, 0.14); }
  .tr-panel { max-height: 88vh; }
  .tr-panel-body { overflow-y: auto; }
  .tr-recipe-list { overflow: visible; }
}
/* v2.34.0 Mobile portrait & landscape HUD anti-overlap rules. */
@media (max-width: 768px) {
  .tr-hud-root { font-size: 11px; }
  /* The top-left status card (canvas HUD) is bounded to the viewport so the
     HP / MP / coin / defense line never spills under the toolbar. */
  .tr-top-left,
  .tr-status-card {
    max-width: calc(100vw - 16px);
    padding: 3px 5px;
    font-size: 10px;
    line-height: 1.25;
  }
  /* Move the whole top-right toolbar below the status card and let it scroll
     horizontally as one compact row instead of stacking over the minimap. */
  .tr-toolbar {
    top: calc(86px + env(safe-area-inset-top, 0px));
    left: calc(8px + env(safe-area-inset-left, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    flex-direction: row;
    align-items: center;
    flex-wrap: nowrap;
    overflow-x: auto;
    gap: 4px;
    padding-bottom: 2px;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .tr-toolbar::-webkit-scrollbar { display: none; }
  .tr-toolbar-group {
    flex: 0 0 auto;
    flex-wrap: nowrap;
    padding: 1px;
  }
  .tr-toolbar button {
    min-width: 44px;
    min-height: 34px;
    padding: 5px 8px;
    font-size: 11px;
    white-space: nowrap;
  }
  .tr-menu-popover {
    position: fixed;
    top: calc(128px + env(safe-area-inset-top, 0px));
    left: calc(8px + env(safe-area-inset-left, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    min-width: 0;
    max-height: 64vh;
    overflow-y: auto;
  }
  /* Secondary floating bars shrink to a tiny capsule; the long angler quest
     text is folded away on narrow screens and remains available in the guide. */
  .tr-now-playing {
    top: auto;
    left: calc(8px + env(safe-area-inset-left, 0px));
    bottom: calc(48px + env(safe-area-inset-bottom, 0px));
    max-width: 44vw;
    padding: 2px 6px;
    font-size: 9px;
    opacity: 0.82;
  }
  .tr-angler-quest { display: none !important; }
  .tr-status-stack {
    top: calc(126px + env(safe-area-inset-top, 0px));
    left: calc(8px + env(safe-area-inset-left, 0px));
    max-width: calc(100vw - 16px);
  }
  .tr-status-capsules { gap: 2px; }
  .tr-mount-badge { padding: 2px 6px; font-size: 9px; }
  .tr-toast {
    top: calc(126px + env(safe-area-inset-top, 0px));
    max-width: 92vw;
    padding: 4px 10px;
    font-size: 10px;
  }
  /* Native 9-slot hotbar stays centered, compact and fully tappable. */
  .tr-hotbar {
    position: fixed;
    left: 50%;
    bottom: calc(6px + env(safe-area-inset-bottom, 0px));
    display: flex;
    gap: 3px;
    max-width: calc(100vw - 8px);
    transform: translateX(-50%);
  }
  .tr-hotbar .tr-hotbar-slot {
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    border-radius: 4px;
  }
}
@media (max-width: 520px) {
  /* Extremely narrow portrait: the minimap would cover the world, so hide it
     and rely on the top toolbar's full-screen map button instead. */
  .tr-minimap,
  .tr-minimap-canvas { display: none !important; }
  .tr-now-playing { display: none; }
  .tr-hotbar .tr-hotbar-slot {
    flex-basis: 36px;
    width: 36px;
    height: 36px;
  }
}
@media (max-height: 500px) {
  /* Landscape phones: status panel on the left, toolbar on the right, hotbar
     pinned to the bottom with 34px slots for maximum world view. */
  .tr-toolbar {
    top: calc(8px + env(safe-area-inset-top, 0px));
    left: auto;
    right: calc(6px + env(safe-area-inset-right, 0px));
    max-width: calc(100vw - 276px);
    flex-direction: row;
    flex-wrap: nowrap;
    overflow-x: auto;
  }
  .tr-toolbar button {
    min-height: 28px;
    padding: 3px 6px;
    font-size: 10px;
  }
  .tr-menu-popover {
    top: calc(44px + env(safe-area-inset-top, 0px));
    left: auto;
    right: calc(6px + env(safe-area-inset-right, 0px));
    width: min(320px, calc(100vw - 20px));
    max-height: 72vh;
  }
  .tr-top-left,
  .tr-status-card { max-width: 270px; padding: 2px 4px; }
  .tr-status-stack {
    top: calc(84px + env(safe-area-inset-top, 0px));
    max-width: 46vw;
  }
  .tr-now-playing,
  .tr-angler-quest { display: none !important; }
  .tr-hotbar {
    bottom: calc(4px + env(safe-area-inset-bottom, 0px));
    gap: 3px;
  }
  .tr-hotbar .tr-hotbar-slot {
    flex-basis: 34px;
    width: 34px;
    height: 34px;
  }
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
  gold_ore: '金矿',
  gem_crystal: '宝石',
  glowing_mushroom: '荧光',
  cobweb: '蛛网',
  spelunker_potion: '探药',
  gold_pickaxe: '金镐',
  gold_sword: '金剑',
  gold_armor: '金甲',
  gem_staff: '宝杖',
  mining_helmet: '矿盔',
  silk_cloak: '披风',
  hardened_sandstone: '硬砂',
  frozen_ice_brick: '冰晶',
  hive_block: '蜂巢',
  cursed_ebonstone: '咒石',
  soul_of_night: '暗魂',
  cursed_flame: '咒焰',
  cursed_flames_tome: '咒书',
  solar_tablet: '日耀',
  pirate_map: '海图',
  pumpkin_medallion: '南瓜',
  naughty_present: '礼物',
  broken_hero_sword: '断剑',
  death_sickle: '死镰',
  cutlass: '弯刀',
  horseman_blade: '骑剑',
  blizzard_staff: '暴雪',
  coral: '珊瑚',
  seashell: '贝壳',
  palm_wood: '棕榈',
  shark_fin: '鲨鳍',
  magic_conch: '海螺',
  ocean_crate: '海匣',
  reaver_shark: '鲨镐',
  gelatin_crystal: '胶晶',
  lihzahrd_power_cell: '蜥电池',
  truffle_worm: '松露虫',
  prismatic_lacewing: '草蛉',
  blade_staff: '刃杖',
  gelatinous_pillion: '明胶鞍',
  sun_stone: '太阳石',
  picksaw: '锯刃镐',
  razorblade_typhoon: '台风',
  fishron_wings: '鱼龙翼',
  nightglow: '夜光',
  terraprisma: '棱镜',
  wood_hammer: '木锤',
  iron_hammer: '铁锤',
  pwnhammer: '神锤',
  pressure_plate: '压板',
  dart_trap: '镖机',
  boulder: '巨石',
  explosives: '炸药',
  pearlstone: '珠石',
  pearlsand: '珠沙',
  crystal_shard: '水晶',
  pixie_dust: '妖尘',
  unicorn_horn: '独角',
  soul_of_light: '光魂',
  crystal_storm: '晶暴',
  rainbow_rod: '彩杖',
  furnace: '熔炉',
  iron_anvil: '铁砧',
  mythril_anvil: '秘砧',
  alchemy_table: '药台',
  temple_key: '庙钥',
  lihzahrd_brick: '蜥砖',
  aetherium_block: '以太',
  vital_crystal: '活晶',
  arcane_crystal: '奥晶',
  ambrosia: '仙酒',
  rod_of_harmony: '谐杖',
  wood_yoyo: '木悠',
  amazon_yoyo: '亚球',
  terrarian_yoyo: '泰悠',
  enchanted_boomerang: '魔镖',
  flamarang: '焰镖',
  paladins_hammer: '圣锤',
  iron_flail: '铁球',
  sunfury: '烈日',
  dao_of_pow: '太极',
  bed: '木床',
  familiar_wig: '便装',
  hero_outfit: '勇者',
  archaeologist_suit: '考古',
  princess_dress: '礼服',
  rope: '绳索',
  minecart_track: '铁轨',
  shield_of_cthulhu: '克盾',
  mana_potion: '蓝药',
  rocket_boots: '火箭靴',
  aglet: '脚镯',
  ice_skates: '冰鞋',
  spectre_boots: '幽灵靴',
  lightning_boots: '闪电靴',
  terraspark_boots: '泰拉靴',
  shiny_red_balloon: '红气球',
  cloud_in_a_balloon: '云气球',
  blue_horseshoe_balloon: '蓝马掌',
  obsidian_shield: '黑盾',
  ankh_charm: '十字章',
  ankh_shield: '十字盾',
  musket_ball: '火枪弹',
  jester_arrow: '小丑箭',
  ichor_arrow: '灵液箭',
  chlorophyte_bullet: '叶绿弹',
  warrior_emblem: '战徽',
  ranger_emblem: '射徽',
  sorcerer_emblem: '法徽',
  summoner_emblem: '召徽',
  avenger_emblem: '复仇徽',
  necro_armor: '死灵甲',
  jungle_armor: '丛林甲',
  spider_armor: '蜘蛛甲',
  living_wood: '生命木',
  sunflower: '向日葵',
  clentaminator: '改造枪',
  green_solution: '绿液',
  blue_solution: '蓝液',
  purple_solution: '紫液',
  red_solution: '红液',
  pharaoh_robe: '法老袍',
  // v2.22.0 wiring & Crimson items.
  wire: '电线',
  wrench: '红扳手',
  wire_cutter: '钢丝钳',
  lever: '拉杆',
  slime_statue: '史雕像',
  heart_statue: '心雕像',
  teleporter: '传送机',
  crimtane_ore: '猩红矿',
  bloody_spine: '血腥脊',
  crimson_armor: '猩红甲',
  brain_of_confusion: '混乱脑',
  blood_butcherer: '血腥刀',
  // v2.23.0 expert accessories, angler fish & herb farming.
  worm_scarf: '蠕虫巾',
  soaring_insignia: '翱翔徽',
  iron_crate: '铁匣',
  golden_crate: '金匣',
  cloud_fish: '云鱼',
  slime_fish: '史鱼',
  crimson_tigerfish: '虎鱼',
  jungle_catfish: '鲶鱼',
  planter_box: '种植盆',
  herb_seeds: '草种',
  daybloom: '太阳花',
  moonglow: '月光草',
  blinkroot: '闪耀根',
  fireblossom: '火焰花',
  // v2.26.0 coins, equipment slots, dyes, furniture, banners, paint & actuators.
  copper_coin: '铜币',
  silver_coin: '银币',
  gold_coin: '金币',
  platinum_coin: '铂金币',
  iron_minecart: '铁矿车',
  mechanical_cart: '机矿车',
  bunny_carrot: '兔萝卜',
  shadow_orb: '暗影珠',
  wisp_in_a_bottle: '瓶精灵',
  red_dye: '红染料',
  blue_dye: '蓝染料',
  gold_dye: '金染料',
  shadow_dye: '暗染料',
  rainbow_dye: '虹染料',
  chair: '木椅',
  heart_lantern: '心灯笼',
  star_in_a_bottle: '星星瓶',
  bast_statue: '巴斯特',
  piggy_bank: '存钱罐',
  safe: '保险箱',
  void_bag: '虚空袋',
  weapon_rack: '武器架',
  mannequin: '盔甲架',
  enemy_banner: '怪旗帜',
  paint_brush: '油漆刷',
  actuator: '致动器',
  // v2.27.0 whips, sentries, signature weapons, food, potions, meteorite & event summons.
  leather_whip: '皮鞭',
  snapthorn: '荆棘鞭',
  kaleidoscope: '万花筒',
  ballista_rod: '弩车杖',
  frost_hydra_staff: '九头蛇',
  last_prism: '终棱镜',
  daedalus_stormbow: '风暴弓',
  yoyo_bag: '悠悠袋',
  cooked_fish: '熟鱼',
  pho: '河粉',
  golden_delight: '金美味',
  gravity_potion: '重力药',
  recall_potion: '回忆药',
  teleportation_potion: '传送药',
  endurance_potion: '耐力药',
  wrath_potion: '怒气药',
  lifeforce_potion: '生命药',
  meteorite_ore: '陨石矿',
  eternia_crystal_stand: '水晶座',
  eternia_crystal: '永恒晶',
  deer_thing: '鹿华',
  // v2.28.0 biome keys/artifacts, marble/granite, critters, liquid blocks & pumps.
  jungle_key: '丛林钥',
  corruption_key: '腐化钥',
  crimson_key: '猩红钥',
  hallowed_key: '神圣钥',
  frozen_key: '冰霜钥',
  desert_key: '沙漠钥',
  piranha_gun: '食人鱼',
  scourge_of_the_corruptor: '腐化戟',
  rainbow_gun: '彩虹枪',
  desert_tiger_staff: '沙漠虎',
  marble_block: '大理石',
  granite_block: '花岗岩',
  shadow_key: '暗影钥',
  enchanted_sword: '附魔剑',
  loom: '织布机',
  bug_net: '虫网',
  terrarium: '生态箱',
  critter_bait: '活鱼饵',
  honey_block: '蜂蜜块',
  crispy_honey_block: '脆蜜块',
  inlet_pump: '进水泵',
  outlet_pump: '出水泵',
  bottomless_water_bucket: '无底桶',
  super_absorbent_sponge: '吸水绵',
  // v2.29.0 colored torches.
  ice_torch: '冰火把',
  corrupt_torch: '腐火把',
  hallowed_torch: '圣火把',
  demon_torch: '魔火把',
};

interface InvasionCapsuleTheme {
  border: string;
  background: string;
  title: string;
  fill: string;
  glow: string;
}

function getInvasionCapsuleTheme(kind: InvasionKind): InvasionCapsuleTheme {
  switch (kind) {
    case 'blood_moon':
      return {
        border: 'rgba(239,68,68,0.68)',
        background:
          'linear-gradient(180deg, rgba(69,10,10,0.95), rgba(15,8,12,0.94))',
        title: '#fecaca',
        fill: 'linear-gradient(90deg, #7f1d1d, #ef4444, #fca5a5)',
        glow: 'rgba(239,68,68,0.65)',
      };
    case 'goblin_army':
      return {
        border: 'rgba(168,85,247,0.68)',
        background:
          'linear-gradient(180deg, rgba(36,20,54,0.95), rgba(6,24,18,0.94))',
        title: '#e9d5ff',
        fill: 'linear-gradient(90deg, #065f46, #10b981, #a855f7)',
        glow: 'rgba(168,85,247,0.6)',
      };
    case 'solar_eclipse':
      return {
        border: 'rgba(251,146,60,0.75)',
        background:
          'linear-gradient(180deg, rgba(28,25,23,0.96), rgba(67,20,7,0.94))',
        title: '#fed7aa',
        fill: 'linear-gradient(90deg, #431407, #ea580c, #fde047)',
        glow: 'rgba(251,146,60,0.68)',
      };
    case 'pirate_invasion':
      return {
        border: 'rgba(245,158,11,0.72)',
        background:
          'linear-gradient(180deg, rgba(69,26,3,0.95), rgba(69,10,10,0.94))',
        title: '#fef08a',
        fill: 'linear-gradient(90deg, #78350f, #d97706, #ef4444)',
        glow: 'rgba(245,158,11,0.62)',
      };
    case 'pumpkin_moon':
      return {
        border: 'rgba(249,115,22,0.75)',
        background:
          'linear-gradient(180deg, rgba(59,7,100,0.95), rgba(67,20,7,0.94))',
        title: '#fdba74',
        fill: 'linear-gradient(90deg, #581c87, #ea580c, #facc15)',
        glow: 'rgba(249,115,22,0.65)',
      };
    case 'frost_moon':
      return {
        border: 'rgba(56,189,248,0.75)',
        background:
          'linear-gradient(180deg, rgba(8,47,73,0.95), rgba(12,74,110,0.94))',
        title: '#bae6fd',
        fill: 'linear-gradient(90deg, #0c4a6e, #0284c7, #e0f2fe)',
        glow: 'rgba(56,189,248,0.68)',
      };
    default:
      return {
        border: 'rgba(6,182,212,0.68)',
        background:
          'linear-gradient(180deg, rgba(8,47,73,0.95), rgba(28,25,10,0.94))',
        title: '#a5f3fc',
        fill: 'linear-gradient(90deg, #0e7490, #06b6d4, #facc15)',
        glow: 'rgba(6,182,212,0.65)',
      };
  }
}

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

function getPrefixDefForItem(
  itemId: ItemId,
  prefix: ItemPrefixId | undefined,
): PrefixDef | null {
  if (prefix === undefined || !isValidPrefixForItem(itemId, prefix)) {
    return null;
  }
  return PREFIX_DEFS[prefix];
}

function prefixBonusChips(prefix: ItemPrefixId): string {
  return describePrefixBonuses(prefix)
    .map((line) => {
      const tone = line.trim().startsWith('-') ? 'is-negative' : '';
      const className = tone ? `tr-reforge-chip ${tone}` : 'tr-reforge-chip';
      return `<span class="${className}">${escapeHtml(line)}</span>`;
    })
    .join('');
}

export class HudOverlay {
  private readonly actions: HudActions;
  private readonly root: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private readonly toolbar: HTMLDivElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menuPopover: HTMLDivElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly bgmButton: HTMLButtonElement;
  private readonly graphicsButton: HTMLButtonElement;
  private readonly graphicsPanel: GraphicsPanel;
  private readonly worldMapOverlay: WorldMapOverlay;
  private readonly helpButton: HTMLButtonElement;
  private readonly nowPlaying: HTMLDivElement;
  private readonly inventoryButton: HTMLButtonElement;
  private readonly checklistButton: HTMLButtonElement;
  private readonly pylonButton: HTMLButtonElement;
  private readonly mapButton: HTMLButtonElement;
  private readonly weatherButton: HTMLButtonElement;
  private readonly expertButton: HTMLButtonElement;
  private readonly smartCursorButton: HTMLButtonElement;
  private readonly inventory: HTMLDivElement;
  private readonly inventoryContent: HTMLDivElement;
  private readonly checklist: HTMLDivElement;
  private readonly checklistBody: HTMLDivElement;
  private readonly pylonOverlayEl: HTMLDivElement;
  private readonly pylonBodyEl: HTMLDivElement;
  private readonly helpOverlayEl: HTMLDivElement;
  private readonly tooltipEl: HTMLDivElement;
  private readonly statusStack: HTMLDivElement;
  private readonly statusCapsules: HTMLDivElement;
  private readonly breathRow: HTMLDivElement;
  private readonly breathBubbles: HTMLSpanElement[];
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
  private readonly dialogueTabs: HTMLDivElement;
  private readonly guideTipsTab: HTMLButtonElement;
  private readonly guideControlsTab: HTMLButtonElement;
  private readonly guideTipsFoot: HTMLDivElement;
  private readonly guideControls: HTMLDivElement;
  private activeGuideTab: 'tips' | 'controls' = 'tips';
  private lastShopSignature = '';
  private lastChestSignature = '';
  private lastDialogueSignature = '';
  private lastInventorySignature = '';
  private lastChecklistSignature = '';
  private lastPylonSignature = '';
  private lastStatusSignature = '';
  private lastBreathSignature = '';
  private lastMuted: boolean | null = null;
  private lastTrack: BgmTrackId | null | undefined = undefined;
  private lastBgmButtonKey = '';
  private lastWeatherKind: WeatherKind | null = null;
  private lastExpertMode: boolean | null = null;
  private lastInventoryOpen: boolean | null = null;
  private lastWorldMapOpen: boolean | null = null;
  private lastDead: boolean | null = null;
  private lastRespawnText = '';
  private lastToastText = '';
  private lastVictoryShown: boolean | null = null;
  private lastVictorySignature = '';
  private lastSmartCursor: boolean | null = null;
  private activeCraftTab: CraftFilterTab = 'all';
  private craftSearchQuery = '';
  private selectedReforgeSlot: number | null = null;
  private lastSyncedState: GameState | null = null;
  private tooltipKey = '';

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
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'tr-tooltip';
    this.tooltipEl.hidden = true;
    this.root.addEventListener('mousemove', this.handleTooltipMove);
    this.root.addEventListener('mouseover', this.handleTooltipOver);
    this.root.addEventListener('mouseout', this.handleTooltipOut);

    this.toolbar = document.createElement('div');
    this.toolbar.className = 'tr-toolbar';
    this.inventoryButton = this.createToolbarButton('背包', 'inventory');
    this.inventoryButton.addEventListener('click', this.actions.onToggleInventory);
    this.checklistButton = this.createToolbarButton('图鉴', 'checklist');
    this.checklistButton.title = '查看 Boss 与 16 NPC 入住条件/住房状态 (L)';
    this.checklistButton.addEventListener('click', () => this.actions.onToggleChecklist?.());
    this.pylonButton = this.createToolbarButton('晶塔', 'pylons');
    this.pylonButton.title = '打开四大生物群落晶塔传送网络 (P)';
    this.pylonButton.addEventListener('click', () => this.actions.onTogglePylons?.());
    this.mapButton = this.createToolbarButton('地图', 'world-map');
    this.mapButton.setAttribute('data-world-map', '1');
    this.mapButton.title = '全屏探索大地图 (M)';
    this.mapButton.addEventListener('click', () => this.actions.onToggleWorldMap?.());
    const housingButton = this.createToolbarButton('查房', 'housing-query');
    housingButton.title = '检测当前房屋是否合格并查询 NPC 入住条件 (K)';
    housingButton.addEventListener('click', () => this.actions.onHousingQuery?.());
    this.smartCursorButton = this.createToolbarButton('光标', 'smart-cursor');
    this.smartCursorButton.setAttribute('data-smart-cursor', '1');
    this.smartCursorButton.title = '切换智能光标 (Ctrl)：自动挖矿/铺路';
    this.smartCursorButton.addEventListener('click', () =>
      this.actions.onToggleSmartCursor?.(),
    );

    this.menuPopover = document.createElement('div');
    this.menuPopover.className = 'tr-menu-popover';
    this.menuPopover.hidden = true;
    this.menuPopover.addEventListener('click', () => this.closeMenu());

    this.weatherButton = this.createToolbarButton('天气:晴朗', 'weather');
    this.weatherButton.title = '切换动态天气：晴朗 / 暴雨 / 暴风雪 / 沙尘暴 (V)';
    this.weatherButton.addEventListener('click', () => this.actions.onCycleWeather?.());
    this.expertButton = this.createToolbarButton('专家:关', 'expert');
    this.expertButton.title = '切换专家模式：Boss 额外掉落专家宝藏袋';
    this.expertButton.addEventListener('click', () => this.actions.onToggleExpertMode?.());
    const kitButton = this.createToolbarButton('测试礼包', 'v2-kit');
    kitButton.title = '一键领取全阶段测试装备、翅膀、天顶剑与 Boss 召唤物';
    kitButton.addEventListener('click', () => this.actions.onGrantV2Kit?.());
    const saveButton = this.createToolbarButton('保存', 'save');
    saveButton.addEventListener('click', this.actions.onSave);
    const newWorldButton = this.createToolbarButton('新世界', 'new-world');
    newWorldButton.addEventListener('click', this.actions.onNewWorld);
    const crimsonWorldButton = this.createToolbarButton(
      '新建猩红世界',
      'new-crimson-world',
    );
    crimsonWorldButton.title = '生成猩红之地世界，挑战双阶段克苏鲁之脑';
    crimsonWorldButton.addEventListener('click', () => {
      this.closeMenu();
      if (this.actions.onNewWorldWithEvil) {
        this.actions.onNewWorldWithEvil('crimson');
      } else {
        this.actions.onNewWorld();
      }
    });
    const corruptionWorldButton = this.createToolbarButton(
      '新建腐化世界',
      'new-corruption-world',
    );
    corruptionWorldButton.title = '生成经典腐化之地世界';
    corruptionWorldButton.addEventListener('click', () => {
      this.closeMenu();
      if (this.actions.onNewWorldWithEvil) {
        this.actions.onNewWorldWithEvil('corruption');
      } else {
        this.actions.onNewWorld();
      }
    });
    this.muteButton = this.createToolbarButton('音效', 'mute');
    this.muteButton.addEventListener('click', this.actions.onToggleMute);
    this.bgmButton = this.createToolbarButton('音乐 开', 'bgm');
    this.bgmButton.title = '切换背景音乐';
    this.bgmButton.addEventListener('click', this.actions.onToggleBgm);
    this.graphicsButton = this.createToolbarButton('画面光影', 'graphics-panel');
    this.graphicsButton.title = '实时调校主光、AO、Bloom、ACES 与高度雾（Esc 关闭）';
    this.graphicsButton.addEventListener('click', () => {
      this.closeMenu();
      this.graphicsPanel.toggle();
      this.syncGraphicsButton();
    });
    // Kept as a detached control so Slash still opens the help overlay without
    // putting a `?` button in the clean top-right sky cluster.
    this.helpButton = this.createToolbarButton('?', 'help');
    this.helpButton.title = '快捷键与操作指南 (?)';
    this.helpButton.addEventListener('click', () => this.toggleHelp());

    this.menuButton = this.createToolbarButton('菜单 ▾', 'system-menu');
    this.menuButton.title = '展开世界与系统菜单';
    this.menuButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setMenuOpen(this.menuPopover.hidden);
    });

    this.menuPopover.append(
      this.weatherButton,
      this.expertButton,
      kitButton,
      saveButton,
      newWorldButton,
      crimsonWorldButton,
      corruptionWorldButton,
      this.muteButton,
      this.bgmButton,
      this.graphicsButton,
    );

    const quickGroup = document.createElement('div');
    quickGroup.className = 'tr-toolbar-group';
    quickGroup.append(
      this.inventoryButton,
      this.checklistButton,
      this.pylonButton,
      this.mapButton,
      housingButton,
      this.smartCursorButton,
      this.menuButton,
    );
    this.toolbar.append(quickGroup, this.menuPopover);
    document.addEventListener('click', this.handleDocumentClick);
    // Capture phase is required: the floating graphics drawer stops keydown
    // propagation while a slider is focused, which would otherwise swallow Esc.
    document.addEventListener('keydown', this.handleDocumentKeyDown, true);

    this.nowPlaying = document.createElement('div');
    this.nowPlaying.className = 'tr-now-playing';
    this.nowPlaying.textContent = '♪ 静默';

    this.inventory = document.createElement('div');
    this.inventory.className = 'tr-inventory';
    this.inventory.hidden = true;
    this.inventory.addEventListener('click', this.handleInventoryClick);
    this.inventory.addEventListener('contextmenu', this.handleInventoryContextMenu);
    this.inventory.addEventListener('input', this.handleInventoryInput);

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

    this.statusCapsules = document.createElement('div');
    this.statusCapsules.className = 'tr-status-capsules';
    this.statusCapsules.hidden = true;

    this.breathRow = document.createElement('div');
    this.breathRow.className = 'tr-breath-row';
    this.breathRow.hidden = true;
    const breathLabel = document.createElement('span');
    breathLabel.className = 'tr-breath-label';
    breathLabel.textContent = '氧气';
    const breathBubbles = document.createElement('div');
    breathBubbles.className = 'tr-breath-bubbles';
    this.breathBubbles = [];
    for (let index = 0; index < 10; index += 1) {
      const bubble = document.createElement('span');
      bubble.className = 'tr-bubble is-empty';
      const gloss = document.createElement('span');
      gloss.className = 'tr-bubble-gloss';
      bubble.appendChild(gloss);
      breathBubbles.appendChild(bubble);
      this.breathBubbles.push(bubble);
    }
    this.breathRow.append(breathLabel, breathBubbles);
    this.statusStack.append(this.breathRow, this.statusCapsules);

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
    this.dialogue.addEventListener('click', this.handleDialogueClick);
    this.dialogueName = document.createElement('div');
    this.dialogueName.className = 'tr-dialogue-name';
    this.dialogueTabs = document.createElement('div');
    this.dialogueTabs.className = 'tr-dialogue-tabs';
    this.dialogueTabs.hidden = true;
    this.guideTipsTab = document.createElement('button');
    this.guideTipsTab.type = 'button';
    this.guideTipsTab.className = 'tr-guide-tab is-active';
    this.guideTipsTab.dataset.guideTab = 'tips';
    this.guideTipsTab.textContent = '冒险提示';
    this.guideControlsTab = document.createElement('button');
    this.guideControlsTab.type = 'button';
    this.guideControlsTab.className = 'tr-guide-tab';
    this.guideControlsTab.dataset.guideTab = 'controls';
    this.guideControlsTab.textContent = '操作与快捷键';
    this.dialogueTabs.append(this.guideTipsTab, this.guideControlsTab);
    this.dialogueText = document.createElement('div');
    this.dialogueText.className = 'tr-dialogue-text';
    this.guideTipsFoot = document.createElement('div');
    this.guideTipsFoot.className = 'tr-dialogue-tips-foot';
    this.guideTipsFoot.hidden = true;
    const guideNextButton = document.createElement('button');
    guideNextButton.type = 'button';
    guideNextButton.className = 'tr-guide-next';
    guideNextButton.dataset.action = 'guide-next-tip';
    guideNextButton.textContent = '下一条提示';
    this.guideTipsFoot.appendChild(guideNextButton);
    this.guideControls = document.createElement('div');
    this.guideControls.className = 'tr-dialogue-controls';
    this.guideControls.hidden = true;
    this.guideControls.innerHTML = renderHelpGuideHtml();
    const dialogueClose = document.createElement('button');
    dialogueClose.type = 'button';
    dialogueClose.className = 'tr-close tr-dialogue-close';
    dialogueClose.textContent = '×';
    dialogueClose.title = '关闭对话 (Esc)';
    dialogueClose.addEventListener('click', this.actions.onCloseDialogue);
    this.dialogue.append(
      this.dialogueName,
      this.dialogueTabs,
      this.dialogueText,
      this.guideTipsFoot,
      this.guideControls,
      dialogueClose,
    );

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
    checklistTitle.innerHTML = '冒险进度图鉴 · 15 大 BOSS & 16 城镇居民<small>CHECKLIST & DIRECTORY (L)</small>';
    const checklistClose = document.createElement('button');
    checklistClose.type = 'button';
    checklistClose.className = 'tr-close';
    checklistClose.textContent = '×';
    checklistClose.title = '关闭图鉴 (L / Esc)';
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

    this.helpOverlayEl = document.createElement('div');
    this.helpOverlayEl.className = 'tr-inventory';
    this.helpOverlayEl.hidden = true;
    this.helpOverlayEl.addEventListener('click', this.handleHelpClick);
    const helpPanel = document.createElement('div');
    helpPanel.className = 'tr-panel';
    const helpHead = document.createElement('div');
    helpHead.className = 'tr-panel-head';
    const helpTitle = document.createElement('div');
    helpTitle.className = 'tr-panel-title';
    helpTitle.innerHTML = '冒险快捷键指南 <small>按 ? 或 Esc 关闭</small>';
    const helpClose = document.createElement('button');
    helpClose.type = 'button';
    helpClose.className = 'tr-close';
    helpClose.textContent = '×';
    helpClose.title = '关闭指南 (? / Esc)';
    helpClose.addEventListener('click', () => this.closeHelp());
    helpHead.append(helpTitle, helpClose);
    const helpBody = document.createElement('div');
    helpBody.className = 'tr-checklist-body';
    helpBody.innerHTML = renderHelpGuideHtml();
    helpPanel.append(helpHead, helpBody);
    this.helpOverlayEl.appendChild(helpPanel);

    this.root.append(
      this.toolbar,
      this.nowPlaying,
      this.statusStack,
      this.inventory,
      this.checklist,
      this.pylonOverlayEl,
      this.shop,
      this.chest,
      this.dialogue,
      this.helpOverlayEl,
      this.toast,
      this.death,
      this.victory,
      this.tooltipEl,
    );
    this.graphicsPanel = new GraphicsPanel(this.root);
    this.worldMapOverlay = new WorldMapOverlay(this.root, {
      onClose: () => this.actions.onToggleWorldMap?.(),
      onTeleportPylon: (biome) => this.actions.onTeleportPylon?.(biome),
    });
    this.syncGraphicsButton();
    app.appendChild(this.root);
  }

  sync(
    state: GameState,
    muted: boolean,
    bgmMuted = false,
    currentTrack: BgmTrackId | null = null,
  ): void {
    const player = state.player;
    this.lastSyncedState = state;
    const smartCursor = state.smartCursorEnabled === true;
    if (this.lastSmartCursor !== smartCursor) {
      this.lastSmartCursor = smartCursor;
      this.smartCursorButton.textContent = smartCursor ? '✦ 智能' : '光标';
      this.smartCursorButton.classList.toggle('is-active', smartCursor);
    }
    if (this.lastMuted !== muted) {
      this.lastMuted = muted;
      this.muteButton.textContent = muted ? '音效 关' : '音效 开';
      this.muteButton.classList.toggle('tr-muted', muted);
      this.muteButton.title = muted ? '当前静音，点击开启音效' : '点击静音';
    }

    if (this.lastTrack !== currentTrack) {
      this.lastTrack = currentTrack;
      this.nowPlaying.textContent = currentTrack
        ? `♪ ${BGM_TRACK_LABELS[currentTrack]}`
        : '♪ 静默';
    }
    this.nowPlaying.classList.toggle('is-muted', bgmMuted || muted);
    this.syncBgmButton(currentTrack, bgmMuted, muted);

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
    const moonBiteSecs = Math.ceil(Math.max(0, player.moonBiteTimer ?? 0));
    const anglerQuest = state.anglerQuest;
    const anglerCompleted = anglerQuest?.completed === true;
    const anglerQuestsDone = state.anglerQuestsCompleted ?? 0;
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
      smartCursor ? 'smart-cursor' : 'normal-cursor',
      campfireActive ? 'campfire' : 'no-campfire',
      ironskinSec,
      swiftnessSec,
      regenSec,
      moonBiteSecs,
      anglerQuest ? `${anglerQuest.dayNumber}:${anglerQuest.fishId}:${anglerCompleted ? 1 : 0}` : 'no-quest',
      anglerQuestsDone,
      player.sleeping === true ? 'sleeping' : 'awake',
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
        const theme = getInvasionCapsuleTheme(invasion.kind);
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
      if (smartCursor) {
        capsules.push(
          '<div class="tr-mount-badge tr-smart-cursor-capsule">✦ 智能光标已开启 (Ctrl)</div>',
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
      if (moonBiteSecs > 0) {
        capsules.push(
          `<div class="tr-mount-badge" style="border-color:rgba(168,85,247,0.75);background:linear-gradient(180deg, rgba(76,29,149,0.94), rgba(30,27,75,0.92));color:#e9d5ff;box-shadow:0 0 12px rgba(168,85,247,0.42)">🌑 月噬 · 吸血与再生受阻 (${moonBiteSecs}s)</div>`,
        );
      }
      if (anglerQuest) {
        capsules.push(
          `<div class="tr-mount-badge tr-angler-quest" style="border-color:rgba(34,211,238,0.66);background:rgba(8,51,68,0.92);color:#a5f3fc">🎣 渔夫任务 · ${anglerCompleted ? '今日已完成' : `钓取 ${anglerQuest.fishName}（${anglerQuest.biomeHint}）`} · 累计 ${anglerQuestsDone} 次</div>`,
        );
      }
      if (player.sleeping === true) {
        capsules.push(
          '<div class="tr-mount-badge tr-sleep-capsule" style="border-color:rgba(192,132,252,0.78);background:linear-gradient(180deg, rgba(88,28,135,0.94), rgba(30,27,75,0.94));color:#e9d5ff;box-shadow:0 0 14px rgba(168,85,247,0.4), inset 0 1px 0 rgba(233,213,255,0.22)">🛏 正在休眠 · 时间 5× 加速（移动起身）</div>',
        );
      }
      this.statusCapsules.innerHTML = capsules.join('');
      this.statusCapsules.hidden = capsules.length === 0;
      this.syncStatusStackVisibility();
    }

    const maxBreath = player.maxBreath ?? 200;
    const breath = player.breath ?? maxBreath;
    const breathHidden = breath >= maxBreath;
    const filledBubbles = breathHidden
      ? 10
      : Math.max(0, Math.min(10, breath / (maxBreath / 10)));
    const fullBubbles = Math.floor(filledBubbles);
    const hasPartialBubble = !breathHidden && filledBubbles - fullBubbles > 0.001;
    const remainingBubbles = Math.ceil(filledBubbles);
    const breathCritical = !breathHidden && remainingBubbles <= 2;
    const breathSignature = breathHidden
      ? 'hidden'
      : `${fullBubbles}|${hasPartialBubble ? 1 : 0}|${breathCritical ? 1 : 0}`;
    if (breathSignature !== this.lastBreathSignature) {
      this.lastBreathSignature = breathSignature;
      this.breathRow.hidden = breathHidden;
      this.breathRow.classList.toggle('is-critical', breathCritical);
      for (let index = 0; index < this.breathBubbles.length; index += 1) {
        const bubble = this.breathBubbles[index];
        const isFull = index < fullBubbles;
        const isHalf = !isFull && hasPartialBubble && index === fullBubbles;
        bubble.classList.toggle('is-full', isFull);
        bubble.classList.toggle('is-half', isHalf);
        bubble.classList.toggle('is-empty', !isFull && !isHalf);
      }
      this.syncStatusStackVisibility();
    }

    if (this.lastInventoryOpen !== state.inventoryOpen) {
      this.lastInventoryOpen = state.inventoryOpen;
      this.inventory.hidden = !state.inventoryOpen;
      this.inventoryButton.classList.toggle('is-active', state.inventoryOpen);
      if (!state.inventoryOpen) {
        this.lastInventorySignature = '';
        this.hideTooltip();
      }
    }

    const worldMapOpen = state.worldMapOpen === true;
    if (this.lastWorldMapOpen !== worldMapOpen) {
      this.lastWorldMapOpen = worldMapOpen;
      this.mapButton.classList.toggle('is-active', worldMapOpen);
    }
    this.worldMapOverlay.sync(state);

    if (state.inventoryOpen) {
      const signature = this.inventorySignature(state);
      if (signature !== this.lastInventorySignature) {
        this.lastInventorySignature = signature;
        const activeElement = document.activeElement;
        const focusedSearch =
          activeElement instanceof HTMLInputElement &&
          activeElement.classList.contains('tr-craft-search')
            ? activeElement
            : null;
        const selectionStart = focusedSearch?.selectionStart ?? null;
        const selectionEnd = focusedSearch?.selectionEnd ?? null;
        this.inventoryContent.innerHTML = this.renderInventory(state);
        if (focusedSearch !== null) {
          const nextInput =
            this.inventoryContent.querySelector<HTMLInputElement>(
              '.tr-craft-search',
            );
          if (nextInput) {
            nextInput.focus({ preventScroll: true });
            if (selectionStart !== null && selectionEnd !== null) {
              nextInput.setSelectionRange(selectionStart, selectionEnd);
            }
          }
        }
        this.hideTooltip();
      }
    }
    this.helpButton.classList.toggle('is-active', this.isHelpOpen());
    this.syncGraphicsButton();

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
    if (shopOpen && shopNpc === 'goblin_tinkerer') {
      this.resolveReforgeSlots(state.player);
    }
    const reforgeInventorySummary = state.player.inventory
      .map((slot) =>
        slot
          ? `${slot.itemId}:${slot.count}:${slot.prefix ?? ''}:${slot.favorited === true ? '1' : '0'}`
          : '-',
      )
      .join(',');
    const shopSignature = [
      shopOpen ? 'open' : 'closed',
      shopNpc,
      coins,
      this.selectedReforgeSlot ?? '-',
      reforgeInventorySummary,
    ].join('|');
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
    const isGuideDialogue = dialogue !== null && dialogue.npcName === '向导';
    const dialogueSignature = dialogue ? `${dialogue.npcName}|${dialogue.text}` : '';
    if (dialogueSignature !== this.lastDialogueSignature) {
      this.lastDialogueSignature = dialogueSignature;
      this.dialogue.hidden = dialogue === null;
      if (dialogue) {
        this.dialogueName.textContent = dialogue.npcName;
        this.dialogueText.textContent = dialogue.text;
        this.dialogue.classList.toggle('is-guide', isGuideDialogue);
        this.dialogueTabs.hidden = !isGuideDialogue;
        if (isGuideDialogue) {
          this.setGuideTab('tips');
        } else {
          this.guideTipsFoot.hidden = true;
          this.guideControls.hidden = true;
          this.dialogueText.hidden = false;
        }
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
          ? '星界陨落，你获得了夜明锭与日耀之翼！快去锻造终极神兵「天顶剑」，按 L 查看全 Boss 图鉴！'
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
                  ? '古老的光明与黑暗之魂已释放！神圣之地与地下腐化呈 V 字席卷世界 — 地下涌现出秘银与精金矿脉！'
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

    if (!state.inventoryOpen && shopOpen !== true && openStorage === null) {
      this.hideTooltip();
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
    document.removeEventListener('click', this.handleDocumentClick);
    document.removeEventListener('keydown', this.handleDocumentKeyDown, true);
    this.inventory.removeEventListener('click', this.handleInventoryClick);
    this.inventory.removeEventListener('contextmenu', this.handleInventoryContextMenu);
    this.inventory.removeEventListener('input', this.handleInventoryInput);
    this.checklist.removeEventListener('click', this.handleChecklistClick);
    this.pylonOverlayEl.removeEventListener('click', this.handlePylonClick);
    this.shop.removeEventListener('click', this.handleShopClick);
    this.chest.removeEventListener('click', this.handleChestClick);
    this.helpOverlayEl.removeEventListener('click', this.handleHelpClick);
    this.dialogue.removeEventListener('click', this.handleDialogueClick);
    this.root.removeEventListener('mousemove', this.handleTooltipMove);
    this.root.removeEventListener('mouseover', this.handleTooltipOver);
    this.root.removeEventListener('mouseout', this.handleTooltipOut);
    this.worldMapOverlay.destroy();
    this.graphicsPanel.destroy();
    this.root.remove();
    this.style.remove();
  }

  /** Alias for destroy(), matching the shared overlay lifecycle contract. */
  dispose(): void {
    this.destroy();
  }

  closeMenu(): void {
    this.setMenuOpen(false);
  }

  closeGraphicsPanel(): void {
    this.graphicsPanel.close();
    this.syncGraphicsButton();
  }

  isGraphicsPanelOpen(): boolean {
    return this.graphicsPanel.isOpen();
  }

  /** The status stack stays mounted while either oxygen or event capsules show. */
  private syncStatusStackVisibility(): void {
    this.statusStack.hidden = this.breathRow.hidden && this.statusCapsules.hidden;
  }

  /**
   * Keeps the BGM toolbar button in sync with the live track. While music is
   * audible the button borrows the theme's accent colour and advertises the
   * current mood; muting falls back to the soft neutral toolbar style.
   */
  private syncBgmButton(
    currentTrack: BgmTrackId | null,
    bgmMuted: boolean,
    muted: boolean,
  ): void {
    const silenced = bgmMuted || muted;
    const key = `${currentTrack ?? 'none'}|${bgmMuted ? 1 : 0}|${muted ? 1 : 0}`;
    if (key === this.lastBgmButtonKey) {
      return;
    }
    this.lastBgmButtonKey = key;

    const meta = currentTrack === null ? null : BGM_TRACK_META[currentTrack];
    this.bgmButton.classList.toggle('tr-muted', silenced);
    if (currentTrack !== null && meta !== null && !silenced) {
      this.bgmButton.textContent = `♪ ${BGM_TRACK_LABELS[currentTrack]}`;
      this.bgmButton.classList.add('tr-bgm-theme');
      this.bgmButton.style.setProperty('--tr-bgm-accent', meta.accent);
      this.bgmButton.title =
        `正在播放：${meta.label} — ${meta.mood}（点击静音/开启）`;
      return;
    }

    this.bgmButton.classList.remove('tr-bgm-theme');
    this.bgmButton.style.removeProperty('--tr-bgm-accent');
    if (bgmMuted) {
      this.bgmButton.textContent = '音乐 关';
      this.bgmButton.title = '当前音乐关闭，点击开启';
    } else if (muted) {
      this.bgmButton.textContent = '音乐 开';
      this.bgmButton.title = '当前静音，点击开启音乐';
    } else if (currentTrack !== null) {
      this.bgmButton.textContent = `♪ ${BGM_TRACK_LABELS[currentTrack]}`;
      this.bgmButton.title = `正在播放：${BGM_TRACK_LABELS[currentTrack]}（点击关闭背景音乐）`;
    } else {
      this.bgmButton.textContent = '音乐 开';
      this.bgmButton.title = '点击关闭背景音乐';
    }
  }

  private syncGraphicsButton(): void {
    this.graphicsButton.classList.toggle(
      'is-active',
      this.graphicsPanel.isOpen(),
    );
  }

  private setMenuOpen(open: boolean): void {
    this.menuPopover.hidden = !open;
    this.menuButton.classList.toggle('is-active', open);
  }

  private readonly handleDocumentClick = (event: MouseEvent): void => {
    if (this.menuPopover.hidden) {
      return;
    }
    const target = event.target;
    if (target instanceof Node && this.toolbar.contains(target)) {
      return;
    }
    this.closeMenu();
  };

  private readonly handleDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' && event.key !== 'Esc') {
      return;
    }
    if (!this.menuPopover.hidden) {
      this.closeMenu();
    }
    if (this.graphicsPanel.isOpen() && this.isHudModalClosed()) {
      this.closeGraphicsPanel();
    }
  };

  private isHudModalClosed(): boolean {
    return (
      this.inventory.hidden &&
      this.checklist.hidden &&
      this.pylonOverlayEl.hidden &&
      this.shop.hidden &&
      this.chest.hidden &&
      this.dialogue.hidden &&
      this.helpOverlayEl.hidden &&
      !this.worldMapOverlay.isOpen() &&
      this.victory.hidden
    );
  }

  private setGuideTab(tab: 'tips' | 'controls'): void {
    this.activeGuideTab = tab;
    const controlsActive = this.activeGuideTab === 'controls';
    this.guideTipsTab.classList.toggle('is-active', !controlsActive);
    this.guideControlsTab.classList.toggle('is-active', controlsActive);
    this.dialogueText.hidden = controlsActive;
    this.guideTipsFoot.hidden = controlsActive;
    this.guideControls.hidden = !controlsActive;
  }

  private readonly handleDialogueClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const tab = target.closest<HTMLElement>('[data-guide-tab]');
    if (tab) {
      const value = tab.dataset.guideTab;
      if (value === 'tips' || value === 'controls') {
        this.setGuideTab(value);
      }
      return;
    }
    if (target.closest<HTMLElement>('[data-action="guide-next-tip"]')) {
      this.actions.onGuideNextTip?.();
    }
  };

  toggleHelp(): void {
    this.setHelpOpen(this.helpOverlayEl.hidden);
  }

  closeHelp(): void {
    this.setHelpOpen(false);
  }

  isHelpOpen(): boolean {
    return !this.helpOverlayEl.hidden;
  }

  private setHelpOpen(open: boolean): void {
    this.helpOverlayEl.hidden = !open;
    this.helpButton.classList.toggle('is-active', open);
    this.hideTooltip();
  }

  private readonly handleHelpClick = (event: MouseEvent): void => {
    if (event.target === this.helpOverlayEl) {
      this.closeHelp();
    }
  };

  private findTooltipTarget(
    target: EventTarget | null,
  ): HTMLElement | null {
    return target instanceof HTMLElement
      ? target.closest<HTMLElement>('[data-tt-item]')
      : null;
  }

  private readonly handleTooltipOver = (event: MouseEvent): void => {
    this.updateTooltip(
      this.findTooltipTarget(event.target),
      event.clientX,
      event.clientY,
    );
  };

  private readonly handleTooltipMove = (event: MouseEvent): void => {
    this.updateTooltip(
      this.findTooltipTarget(event.target),
      event.clientX,
      event.clientY,
    );
  };

  private readonly handleTooltipOut = (event: MouseEvent): void => {
    const from = this.findTooltipTarget(event.target);
    if (!from) {
      return;
    }
    const to = this.findTooltipTarget(event.relatedTarget);
    if (to !== from) {
      this.hideTooltip();
    }
  };

  private updateTooltip(
    el: HTMLElement | null,
    clientX: number,
    clientY: number,
  ): void {
    if (!el) {
      this.hideTooltip();
      return;
    }
    const itemId = el.dataset.ttItem as ItemId | undefined;
    if (!itemId || !(itemId in ITEMS)) {
      this.hideTooltip();
      return;
    }
    const rawCount = el.dataset.ttCount;
    const parsedCount = rawCount !== undefined ? Number(rawCount) : undefined;
    const count =
      parsedCount !== undefined && Number.isFinite(parsedCount)
        ? parsedCount
        : undefined;
    const hint = el.dataset.ttHint;
    let prefix: ItemPrefixId | undefined;
    const rawPrefix = el.dataset.ttPrefix;
    if (rawPrefix !== undefined && isValidPrefixForItem(itemId, rawPrefix)) {
      prefix = rawPrefix;
    }
    const favorited = el.dataset.ttFav === '1';
    const key = `${itemId}|${count ?? ''}|${hint ?? ''}|${prefix ?? ''}|${favorited ? '1' : '0'}`;
    if (key !== this.tooltipKey) {
      this.tooltipKey = key;
      this.tooltipEl.innerHTML = renderItemTooltipHtml(
        itemId,
        count,
        hint,
        { prefix, favorited },
      );
    }
    this.tooltipEl.hidden = false;
    this.positionTooltip(clientX, clientY);
  }

  private positionTooltip(clientX: number, clientY: number): void {
    const rect = this.tooltipEl.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(clientX + 14, window.innerWidth - rect.width - 10),
    );
    const top = Math.max(
      8,
      Math.min(clientY + 14, window.innerHeight - rect.height - 10),
    );
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    if (!this.tooltipEl.hidden) {
      this.tooltipEl.hidden = true;
    }
    this.tooltipKey = '';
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
    if (target.closest<HTMLElement>('[data-unequip-vanity]')) {
      this.actions.onUnequipVanity?.();
      return;
    }
    const switchLoadoutBtn = target.closest<HTMLElement>('[data-switch-loadout]');
    if (switchLoadoutBtn && this.lastSyncedState) {
      const idx = Number(switchLoadoutBtn.dataset.switchLoadout) as 0 | 1 | 2;
      if (idx === 0 || idx === 1 || idx === 2) {
        switchPlayerLoadout(this.lastSyncedState.player, idx);
        this.inventoryContent.innerHTML = this.renderInventory(this.lastSyncedState);
      }
      return;
    }
    if (target.closest<HTMLElement>('[data-open-title-menu]')) {
      const win = window as unknown as {
        __GAME__?: { syncActiveCharacterProfile?: () => void };
        __TITLE_SCREEN__?: { show?: (view?: string) => void };
      };
      win.__GAME__?.syncActiveCharacterProfile?.();
      this.actions.onToggleInventory();
      win.__TITLE_SCREEN__?.show?.('main');
      return;
    }
    const equipVanitySelected = target.closest<HTMLElement>(
      '[data-equip-vanity-selected]',
    );
    if (equipVanitySelected) {
      const index = Number(equipVanitySelected.dataset.equipVanitySelected);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onEquipVanity?.(index);
      }
      return;
    }
    const equipAmmoSelected = target.closest<HTMLElement>(
      '[data-equip-ammo-selected]',
    );
    if (equipAmmoSelected) {
      const index = Number(equipAmmoSelected.dataset.equipAmmoSelected);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onEquipAmmoSlot?.(index);
      }
      return;
    }
    const ammoButton = target.closest<HTMLElement>('[data-unequip-ammo]');
    if (ammoButton) {
      const index = Number(ammoButton.dataset.unequipAmmo);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onUnequipAmmoSlot?.(index);
      }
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
    const favoriteSelected = target.closest<HTMLElement>('[data-fav-selected]');
    if (favoriteSelected) {
      const index = Number(favoriteSelected.dataset.favSelected);
      if (Number.isInteger(index) && index >= 0) {
        this.actions.onToggleFavorite?.(index);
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
    if (target.closest<HTMLElement>('[data-craft-search-clear]')) {
      this.craftSearchQuery = '';
      const searchInput =
        this.inventoryContent.querySelector<HTMLInputElement>('.tr-craft-search');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus({ preventScroll: true });
      }
      this.refreshCraftPanel();
      return;
    }
    const craftTab = target.closest<HTMLElement>('[data-craft-tab]');
    if (craftTab) {
      const tabId = craftTab.dataset.craftTab as CraftFilterTab | undefined;
      if (tabId && CRAFT_FILTER_TABS.some((tab) => tab.id === tabId)) {
        this.activeCraftTab = tabId;
        this.refreshCraftPanel();
        this.hideTooltip();
      }
      return;
    }
    const slotButton = target.closest<HTMLElement>('[data-slot]');
    if (slotButton) {
      const index = Number(slotButton.dataset.slot);
      if (Number.isInteger(index) && index >= 0) {
        if (event.altKey) {
          this.actions.onToggleFavorite?.(index);
        } else if (event.shiftKey) {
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

  private readonly handleInventoryContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const slotButton = target.closest<HTMLElement>('.tr-slot[data-slot]');
    if (!slotButton) {
      return;
    }
    const index = Number(slotButton.dataset.slot);
    if (Number.isInteger(index) && index >= 0) {
      this.actions.onSlotClick(index);
    }
  };

  /**
   * Live search input handler. It deliberately never rebuilds the whole
   * inventory panel: only the tab strip and recipe list are replaced so the
   * focused `<input>` keeps both focus and caret while typing Chinese or pinyin.
   */
  private readonly handleInventoryInput = (event: Event): void => {
    const target = event.target;
    if (
      !(target instanceof HTMLInputElement) ||
      !target.classList.contains('tr-craft-search')
    ) {
      return;
    }
    this.craftSearchQuery = target.value;
    this.refreshCraftPanel();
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
    const reforgeSelect = target.closest<HTMLElement>('[data-reforge-select]');
    if (reforgeSelect) {
      const slotIndex = Number(reforgeSelect.dataset.reforgeSelect);
      if (Number.isInteger(slotIndex) && slotIndex >= 0) {
        this.selectedReforgeSlot = slotIndex;
        this.refreshShopPanel();
      }
      return;
    }
    const reforgeExec = target.closest<HTMLElement>('[data-reforge-exec]');
    if (reforgeExec) {
      const slotIndex = Number(reforgeExec.dataset.reforgeExec);
      if (Number.isInteger(slotIndex) && slotIndex >= 0) {
        this.actions.onReforgeSlot?.(slotIndex);
        this.refreshShopPanel();
      }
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
    const chestAction = target.closest<HTMLElement>('[data-chest-action]');
    if (chestAction) {
      switch (chestAction.dataset.chestAction) {
        case 'deposit-all':
          this.actions.onDepositAllToChest?.();
          break;
        case 'loot-all':
          this.actions.onLootAllFromChest?.();
          break;
        case 'quick-stack':
          this.actions.onQuickStackChest?.();
          break;
        case 'sort-chest':
          this.actions.onSortChest?.();
          break;
        default:
          break;
      }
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

  private resolveReforgeSlots(player: PlayerState): ReforgeableSlot[] {
    const slots = listReforgeableSlots(player);
    const current = this.selectedReforgeSlot;
    if (current === null || !slots.some((slot) => slot.slotIndex === current)) {
      const preferred =
        slots.find((slot) => slot.slotIndex === player.selectedSlot) ??
        slots[0] ??
        null;
      this.selectedReforgeSlot = preferred ? preferred.slotIndex : null;
    }
    return slots;
  }

  private refreshShopPanel(): void {
    const state = this.lastSyncedState;
    if (!state || state.shopOpen !== true) {
      return;
    }
    this.shopBody.innerHTML = this.renderShop(state);
    this.shopCoins.textContent = `金币 ${state.player.coins ?? 0}`;
    this.lastShopSignature = '';
  }

  private renderShop(state: GameState): string {
    const coins = state.player.coins ?? 0;
    const offers = getShopOffersForNpc(state.activeShopNpc);
    const offersHtml = offers.map((offer) => {
      const item = ITEMS[offer.itemId];
      const affordable = coins >= offer.price;
      const accent = itemAccent(offer.itemId);
      const offerClass = affordable ? 'tr-shop-offer is-affordable' : 'tr-shop-offer';
      return `<div class="${offerClass}" data-tt-item="${escapeHtml(offer.itemId)}" data-tt-count="${offer.count}" data-tt-hint="金币 ${offer.price} · 点击「购买」加入背包">
        <span class="tr-shop-swatch" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(SLOT_SHORT_NAMES[offer.itemId])}</span>
        <div class="tr-shop-main">
          <div class="tr-shop-name">${escapeHtml(item.name)}<span>×${offer.count}</span></div>
          <div class="tr-shop-desc">${escapeHtml(offer.description)}</div>
        </div>
        <span class="tr-shop-price">金币 ${offer.price}</span>
        <button type="button" class="tr-shop-buy" data-offer="${escapeHtml(offer.id)}" ${affordable ? '' : 'disabled'}>购买</button>
      </div>`;
    }).join('');
    if (state.activeShopNpc === 'goblin_tinkerer') {
      return `${this.renderReforgePanel(state)}${offersHtml}`;
    }
    return offersHtml;
  }

  private renderReforgePanel(state: GameState): string {
    const player = state.player;
    const coins = player.coins ?? 0;
    const slots = this.resolveReforgeSlots(player);
    const selected =
      slots.find((slot) => slot.slotIndex === this.selectedReforgeSlot) ?? null;
    const cards = slots
      .map((slot) => {
        const item = ITEMS[slot.itemId];
        const prefixDef = getPrefixDefForItem(slot.itemId, slot.prefix);
        const displayName = formatPrefixedItemName(slot.itemId, slot.prefix);
        const selectedClass =
          selected?.slotIndex === slot.slotIndex ? ' is-selected' : '';
        const nameStyle = prefixDef ? ` style="color:${prefixDef.color}"` : '';
        return `<button type="button" class="tr-reforge-card${selectedClass}" data-reforge-select="${slot.slotIndex}" data-tt-item="${escapeHtml(slot.itemId)}" data-tt-count="1" data-tt-prefix="${escapeHtml(slot.prefix ?? '')}" data-tt-hint="点击选中该装备 · 重铸费用 金币 ${slot.cost}">
          <span class="tr-reforge-card-swatch" style="background:linear-gradient(145deg, ${item.color}, ${itemAccent(slot.itemId)})">${escapeHtml(SLOT_SHORT_NAMES[slot.itemId])}</span>
          <span class="tr-reforge-card-main">
            <span class="tr-reforge-card-name"${nameStyle}>${escapeHtml(displayName)}</span>
            <span class="tr-reforge-card-cost">金币 ${slot.cost}</span>
          </span>
        </button>`;
      })
      .join('');
    const cardsMarkup =
      cards.length > 0
        ? `<div class="tr-reforge-grid">${cards}</div>`
        : '<div class="tr-reforge-empty">背包里暂无可重铸的武器 / 工具 / 饰品。</div>';

    if (selected === null) {
      return `<section class="tr-reforge-box">
        <div class="tr-reforge-head">
          <span class="tr-reforge-title">🔨 哥布林重铸工坊 · REFORGE</span>
          <span class="tr-reforge-sub">GOBLIN TINKERER</span>
        </div>
        ${cardsMarkup}
      </section>`;
    }

    const item = ITEMS[selected.itemId];
    const prefixDef = getPrefixDefForItem(selected.itemId, selected.prefix);
    const displayName =
      prefixDef !== null && selected.prefix !== undefined
        ? formatPrefixedItemName(selected.itemId, selected.prefix)
        : `${item.name} · 无词缀`;
    const nameColor = prefixDef?.color ?? '#e2e8f0';
    const bonuses =
      prefixDef !== null && selected.prefix !== undefined
        ? prefixBonusChips(selected.prefix)
        : '<span class="tr-reforge-chip is-negative">无词缀加成</span>';
    const affordable = coins >= selected.cost;
    const disabled = affordable ? '' : 'disabled';
    const execTitle = affordable
      ? `花费 ${selected.cost} 金币随机重铸「${item.name}」的词缀`
      : `金币不足：需要 ${selected.cost}，当前 ${coins}`;

    return `<section class="tr-reforge-box">
  <div class="tr-reforge-head">
    <span class="tr-reforge-title">🔨 哥布林重铸工坊 · REFORGE</span>
    <span class="tr-reforge-sub">金币 ${coins} · 可重铸 ${slots.length} 件</span>
  </div>
  ${cardsMarkup}
  <div class="tr-reforge-detail">
    <span class="tr-reforge-name" style="color:${nameColor}">${escapeHtml(displayName)}</span>
    <span class="tr-reforge-bonuses">${bonuses}</span>
    <span class="tr-reforge-price">金币 ${selected.cost}</span>
    <button type="button" class="tr-reforge-exec" data-reforge-exec="${selected.slotIndex}" title="${escapeHtml(execTitle)}" ${disabled}>🔨 立即重铸</button>
  </div>
</section>`;
  }

  private inventorySignature(state: GameState): string {
    const player = state.player;
    const stations = getNearbyStations(state.world, player);
    const slots = player.inventory
      .map((slot) =>
        slot
          ? `${slot.itemId}:${slot.count}:${slot.prefix ?? ''}:${slot.favorited === true ? '1' : '0'}`
          : '-',
      )
      .join(',');
    const accessories = (player.accessories ?? [])
      .map((itemId) => itemId ?? '-')
      .join(',');
    const accessoryPrefixes = (player.accessoryPrefixes ?? [])
      .map((prefix) => prefix ?? '-')
      .join(',');
    const trash = player.trashSlot
      ? `${player.trashSlot.itemId}:${player.trashSlot.count}:${player.trashSlot.prefix ?? ''}`
      : '-';
    return [
      player.selectedSlot,
      player.equippedArmor ?? 'none',
      player.equippedVanityArmor ?? 'none',
      accessories,
      accessoryPrefixes,
      getPlayerDefense(player),
      getStationSignature(stations),
      slots,
      trash,
    ].join('|');
  }

  private renderCraftTabsHtml(state: GameState): string {
    let craftableCount = 0;
    for (const recipe of RECIPES) {
      if (canCraft(state.world, state.player, recipe)) {
        craftableCount += 1;
      }
    }
    return CRAFT_FILTER_TABS.map((tab) => {
      const label =
        tab.id === 'craftable' ? `可合成 (${craftableCount})` : tab.label;
      const active = tab.id === this.activeCraftTab ? ' is-active' : '';
      return `<button type="button" class="tr-craft-tab${active}" data-craft-tab="${tab.id}">${escapeHtml(label)}</button>`;
    }).join('');
  }

  private renderRecipeListHtml(
    state: GameState,
    stations: NearbyStations,
  ): string {
    const player = state.player;
    const visibleRecipes = RECIPES.filter((recipe) =>
      matchesCraftFilter(
        recipe,
        this.activeCraftTab,
        canCraft(state.world, player, recipe),
        this.craftSearchQuery,
      ),
    );
    if (visibleRecipes.length === 0) {
      const query = this.craftSearchQuery.trim();
      const emptyText =
        query.length > 0
          ? `没有匹配「${escapeHtml(query)}」的配方`
          : '当前分类暂无可合成配方';
      return `<div class="tr-craft-empty">${emptyText}</div>`;
    }
    return visibleRecipes
      .map((recipe) => this.renderRecipe(state, recipe, stations))
      .join('');
  }

  private renderStationBar(stations: NearbyStations): string {
    const badges = ORDERED_PLACEABLE_STATIONS.map((kind) => {
      const meta = STATION_META[kind];
      const ready = stations[kind];
      const readyClass = ready ? ' is-ready' : '';
      const hint = ready ? `${meta.name}已就绪` : `未靠近${meta.name}`;
      return `<span class="tr-station-badge${readyClass}" data-station="${kind}" title="${escapeHtml(hint)}">${meta.icon} ${escapeHtml(meta.name)}</span>`;
    }).join('');
    return `<div class="tr-station-bar">${badges}</div>`;
  }

  /** Replaces only the tab strip and recipe list while the search stays focused. */
  private refreshCraftPanel(): void {
    const state = this.lastSyncedState;
    if (!state) {
      return;
    }
    const stations = getNearbyStations(state.world, state.player);
    const tabsEl = this.inventoryContent.querySelector<HTMLElement>('.tr-craft-tabs');
    if (tabsEl) {
      tabsEl.innerHTML = this.renderCraftTabsHtml(state);
    }
    const listEl = this.inventoryContent.querySelector<HTMLElement>('.tr-recipe-list');
    if (listEl) {
      listEl.innerHTML = this.renderRecipeListHtml(state, stations);
    }
  }

  private renderInventory(state: GameState): string {
    const player = state.player;
    const stations = getNearbyStations(state.world, player);
    const defense = getPlayerDefense(player);
    const armorName = player.equippedArmor ? ITEMS[player.equippedArmor].name : '未穿戴护甲';
    const armorColor = player.equippedArmor
      ? itemAccent(player.equippedArmor)
      : 'rgba(148, 163, 184, 0.35)';
    const armorTooltip = player.equippedArmor
      ? ` data-tt-item="${escapeHtml(player.equippedArmor)}" data-tt-hint="当前穿戴护甲 · 防御 ${defense}"`
      : '';
    const vanityId = player.equippedVanityArmor ?? null;
    const vanityItem = vanityId ? ITEMS[vanityId] : null;
    let vanityMarkup: string;
    if (vanityId !== null && vanityItem) {
      const vanityShort = SLOT_SHORT_NAMES[vanityId];
      const vanityAccent = itemAccent(vanityId);
      vanityMarkup = `<button type="button" class="tr-vanity-bar is-filled" data-unequip-vanity="1" data-tt-item="${escapeHtml(vanityId)}" data-tt-hint="点击卸下幻化时装，恢复护甲外观">
          <span class="tr-vanity-icon" style="background:linear-gradient(145deg, ${vanityItem.color}, ${vanityAccent})">${escapeHtml(vanityShort)}</span>
          <span class="tr-vanity-main">
            <span class="tr-vanity-label">👗 时装外观栏（幻化）</span>
            <span class="tr-vanity-name">${escapeHtml(vanityItem.name)}</span>
            <span class="tr-vanity-hint">点击卸回背包 · 防御仍按护甲计算</span>
          </span>
          <span class="tr-vanity-badge">幻化中</span>
        </button>`;
    } else {
      vanityMarkup = `<div class="tr-vanity-bar">
          <span class="tr-vanity-icon is-empty">👗</span>
          <span class="tr-vanity-main">
            <span class="tr-vanity-label">👗 时装外观栏（幻化）</span>
            <span class="tr-vanity-name is-empty">未幻化（默认显示护甲）</span>
          </span>
        </div>`;
    }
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
    const ammoSlots: string[] = [];
    for (let index = 0; index < AMMO_SLOTS; index += 1) {
      ammoSlots.push(this.renderAmmoSlot(player, index));
    }
    const classStats = computePlayerClassStats(player);
    const classPercent = (mult: number): string =>
      `+${Math.round((mult - 1) * 100)}%`;
    const setBonusText =
      classStats.activeSetBonusLabel ?? '无激活职业套装（装备套装护甲解锁）';
    const setBonusClass = classStats.activeSetBonusLabel
      ? 'tr-class-set'
      : 'tr-class-none';
    const classExtras: string[] = [];
    if (classStats.ammoSaveChance > 0) {
      classExtras.push(`省弹 ${Math.round(classStats.ammoSaveChance * 100)}%`);
    }
    if (classStats.manaCostMult < 1) {
      classExtras.push(`耗蓝 -${Math.round((1 - classStats.manaCostMult) * 100)}%`);
    }
    if (classStats.bonusMaxMana > 0) {
      classExtras.push(`魔力上限 +${classStats.bonusMaxMana}`);
    }
    if (classStats.bonusMinionSlots > 0) {
      classExtras.push(`召唤位 +${classStats.bonusMinionSlots}`);
    }
    const readyStationCount = ORDERED_PLACEABLE_STATIONS.filter(
      (kind) => stations[kind],
    ).length;
    const craftTabs = this.renderCraftTabsHtml(state);
    const recipeListMarkup = this.renderRecipeListHtml(state, stations);
    const stationBar = this.renderStationBar(stations);

    const trash = player.trashSlot ?? null;
    let trashMarkup: string;
    if (trash) {
      const trashItem = ITEMS[trash.itemId];
      const trashShort = SLOT_SHORT_NAMES[trash.itemId];
      const trashAccent = itemAccent(trash.itemId);
      const trashPrefixDef = getPrefixDefForItem(trash.itemId, trash.prefix);
      const trashName = trashPrefixDef
        ? formatPrefixedItemName(trash.itemId, trash.prefix)
        : trashItem.name;
      trashMarkup = `<button type="button" class="tr-trash-slot is-filled" data-trash="1" data-tt-item="${escapeHtml(trash.itemId)}" data-tt-count="${trash.count}" data-tt-prefix="${escapeHtml(trash.prefix ?? '')}" data-tt-hint="垃圾桶暂存 · 点击取回">
        <span class="tr-trash-swatch" style="background:linear-gradient(145deg, ${trashItem.color}, ${trashAccent})">${escapeHtml(trashShort)}</span>
        <span class="tr-trash-main">
          <span class="tr-trash-title">${escapeHtml(trashName)} ×${trash.count}</span>
          <span class="tr-trash-hint">点击取回</span>
        </span>
      </button>`;
    } else {
      trashMarkup = `<button type="button" class="tr-trash-slot" data-trash="1" title="垃圾桶为空">
        <span class="tr-trash-empty">🗑 垃圾桶（Shift+点槽秒扔）</span>
      </button>`;
    }

    const selectedSlot = player.inventory[player.selectedSlot] ?? null;
    const selectedFavorited = selectedSlot?.favorited === true;
    const selectedTrashDisabled = selectedFavorited ? ' disabled' : '';
    const selectedTrashTitle = selectedFavorited
      ? '该快捷栏物品已收藏锁定，取消收藏后才能丢弃'
      : '把当前选中的快捷栏物品丢进垃圾桶';
    const favoriteButtonClass = selectedFavorited
      ? 'tr-fav-btn is-active'
      : 'tr-fav-btn';
    const favoriteButtonLabel = selectedFavorited ? '★ 取消收藏' : '★ 收藏选中';
    const favoriteButtonTitle = selectedSlot
      ? selectedFavorited
        ? '解锁当前选中快捷栏物品，允许丢弃/堆叠'
        : '锁定当前选中快捷栏物品，防止误丢'
      : '当前快捷栏槽位为空，无法收藏';
    const vanitySelectedButton =
      selectedSlot && isVanityEquippableItem(selectedSlot.itemId)
        ? `<button type="button" class="tr-vanity-select-btn" data-equip-vanity-selected="${player.selectedSlot}" title="把选中的护甲/时装放入幻化栏，仅改变外观、不影响防御">👗 幻化选中</button>`
        : '';
    const ammoSelectedButton =
      selectedSlot && ITEMS[selectedSlot.itemId].category === 'ammo'
        ? `<button type="button" class="tr-ammo-select-btn" data-equip-ammo-selected="${player.selectedSlot}" title="把选中的弹药整组装入独立弹药栏">🎯 装入弹药栏</button>`
        : '';
    const searchClearButton =
      this.craftSearchQuery.length > 0
        ? '<button type="button" class="tr-craft-search-clear" data-craft-search-clear="1" title="清空搜索">×</button>'
        : '';
    const workbenchClass =
      readyStationCount === ORDERED_PLACEABLE_STATIONS.length
        ? 'tr-workbench is-ready'
        : 'tr-workbench';

    const coinSlots = syncCoinSlotsFromTotal(player);
    const coinSummary = [
      coinSlots[0] ? `⚪${coinSlots[0].count}铂` : '',
      coinSlots[1] ? `🟡${coinSlots[1].count}金` : '',
      coinSlots[2] ? `🔘${coinSlots[2].count}银` : '',
      coinSlots[3] ? `🟠${coinSlots[3].count}铜` : '',
    ]
      .filter(Boolean)
      .join(' ') || '🪙 0 铜';
    const eq = player.equipmentSlots;
    const activeLoadout = player.activeLoadoutIndex ?? 0;
    const bestiary = getBestiarySummary(state);
    const achCount = state.unlockedAchievements?.length ?? 0;
    const guideLookupPreview = selectedSlot
      ? formatGuideMaterialLookupText(selectedSlot.itemId).split('\n').slice(0, 3).join(' · ')
      : '选中任意材料即可在此查看可合成配方';
    const v232StripMarkup = `
      <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.3);display:flex;flex-direction:column;gap:6px;font-size:11px;color:#cbd5e1;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;gap:4px;">
            ${([0, 1, 2] as const)
              .map(
                (idx) =>
                  `<button type="button" data-switch-loadout="${idx}" style="padding:3px 7px;border-radius:5px;border:1px solid ${activeLoadout === idx ? '#fde047' : '#475569'};background:${activeLoadout === idx ? '#1d4ed8' : '#1e293b'};color:#fff;font-size:11px;cursor:pointer;">F${idx + 1} 配装${idx + 1}</button>`,
              )
              .join('')}
          </div>
          <button type="button" data-open-title-menu="1" style="padding:3px 8px;border-radius:5px;border:1px solid #60a5fa;background:#1e293b;color:#93c5fd;font-size:11px;cursor:pointer;">🏠 主菜单</button>
        </div>
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
          <span>💰 钱币栏：${escapeHtml(coinSummary)}</span>
          <span>📖 图鉴 ${bestiary.unlockedCount}/${bestiary.totalCount} · 🏆 成就 ${achCount}/${ACHIEVEMENTS.length}</span>
        </div>
        <div style="color:#94a3b8;">🐴 坐骑:${eq?.mount ? escapeHtml(ITEMS[eq.mount].name) : '无'} · 🛒 矿车:${eq?.minecart ? escapeHtml(ITEMS[eq.minecart].name) : '无'} · 🪝 抓钩:${eq?.hook ? escapeHtml(ITEMS[eq.hook].name) : '无'} · 💡 照明:${eq?.lightPet ? escapeHtml(ITEMS[eq.lightPet].name) : '无'}</div>
        <div style="color:#fde68a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(guideLookupPreview)}">📘 ${escapeHtml(guideLookupPreview)}</div>
      </div>
    `;

    return `
      <section class="tr-left">
        <div class="tr-armor"${armorTooltip}>
          <div class="tr-armor-icon" style="color:${armorColor}">${player.equippedArmor ? '🛡' : '◇'}</div>
          <div class="tr-armor-main">
            <div class="tr-armor-label">当前穿戴</div>
            <div class="tr-armor-name">${escapeHtml(armorName)}</div>
          </div>
          <div class="tr-defense">防御 ${defense}</div>
        </div>
        ${vanityMarkup}
        <div class="tr-accessories">
          ${accessorySlots.join('')}
        </div>
        ${v232StripMarkup}
        <div class="tr-ammo-bar">
          <span class="tr-ammo-title">弹药栏</span>
          <div class="tr-ammo-slots">${ammoSlots.join('')}</div>
        </div>
        <div class="tr-class-summary">
          <span class="${setBonusClass}">职业套装：${escapeHtml(setBonusText)}</span>
          <span class="tr-class-damage">近战 ${classPercent(classStats.meleeDamageMult)} · 远程 ${classPercent(classStats.rangedDamageMult)} · 魔法 ${classPercent(classStats.magicDamageMult)} · 召唤 ${classPercent(classStats.summonDamageMult)}</span>
          ${classExtras.length > 0 ? `<span class="tr-class-extra">${escapeHtml(classExtras.join(' · '))}</span>` : ''}
        </div>
        <div class="tr-inv-grid">
          ${hotbarSlots.join('')}
          ${backpackSlots.join('')}
        </div>
        <div class="tr-trash-row">
          <button type="button" class="tr-trash-btn" data-trash-selected="${player.selectedSlot}" title="${escapeHtml(selectedTrashTitle)}"${selectedTrashDisabled}>🗑 丢弃选中</button>
          <button type="button" class="${favoriteButtonClass}" data-fav-selected="${player.selectedSlot}" title="${escapeHtml(favoriteButtonTitle)}">${favoriteButtonLabel}</button>
          ${vanitySelectedButton}
          ${ammoSelectedButton}
          ${trashMarkup}
        </div>
        <div class="tr-inv-hint">
          第 1 行为<b>快捷栏 1-9</b>。点击槽位：盔甲直接穿戴，饰品装入上方 5 格饰品栏，弹药装入 4 格弹药栏，回复品直接使用，其余与当前选中快捷栏交换。<b>右键任意槽位</b>可快速装备/使用，<b>Shift + 点击</b>可秒扔进垃圾桶，<b>Alt+点击可收藏锁定（防误丢）</b>，点击垃圾桶可取回。
        </div>
      </section>
      <section class="tr-right">
        <div class="tr-craft-head">
          <div class="tr-craft-title">合成配方</div>
          <div class="${workbenchClass}">制作站 ${readyStationCount}/${ORDERED_PLACEABLE_STATIONS.length}</div>
        </div>
        ${stationBar}
        <div class="tr-craft-search-row">
          <span class="tr-craft-search-icon">🔍</span>
          <input type="search" class="tr-craft-search" value="${escapeHtml(this.craftSearchQuery)}" placeholder="搜索配方 / 材料 / 制作站…" data-craft-search="1" autocomplete="off" spellcheck="false" aria-label="搜索配方" />
          ${searchClearButton}
        </div>
        <div class="tr-craft-tabs">${craftTabs}</div>
        <div class="tr-recipe-list">${recipeListMarkup}</div>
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
      <div class="tr-chest-actions">
        <button type="button" class="tr-chest-action" data-chest-action="deposit-all" title="把背包中所有可堆叠/可存入的物品整组放进木箱">📥 全部存入</button>
        <button type="button" class="tr-chest-action" data-chest-action="loot-all" title="把木箱里的物品全部取回背包">📤 全部拿取</button>
        <button type="button" class="tr-chest-action" data-chest-action="quick-stack" title="把背包中与木箱已有物品相同的堆叠快速合并">⚡ 快速堆叠</button>
        <button type="button" class="tr-chest-action" data-chest-action="sort-chest" title="按类别与物品 ID 整理木箱，腾出连续空位">⇅ 整理箱子</button>
      </div>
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
    return `<button type="button" class="tr-slot" ${action}="${index}" data-tt-item="${escapeHtml(slot.itemId)}" data-tt-count="${slot.count}" data-tt-hint="${hint}" aria-label="${escapeHtml(item.name)} ×${slot.count} · ${hint}">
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
    const favorited = slot?.favorited === true;
    const classes = [
      'tr-slot',
      hotbar ? 'is-hotbar' : '',
      selected ? 'is-selected' : '',
      favorited ? 'is-favorited' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const key = hotbar ? `<span class="tr-slot-key">${index + 1}</span>` : '';
    if (!slot) {
      return `<button type="button" class="${classes}" data-slot="${index}" title="空槽位">${key}<span class="tr-slot-empty">·</span></button>`;
    }
    const item = ITEMS[slot.itemId];
    const prefixDef = getPrefixDefForItem(slot.itemId, slot.prefix);
    const label = prefixDef
      ? formatPrefixedItemName(slot.itemId, slot.prefix)
      : slotLabel(slot);
    const color = item.color;
    const accent = itemAccent(slot.itemId);
    const shortName = SLOT_SHORT_NAMES[slot.itemId];
    const iconClass = shortName.length > 2 ? 'tr-slot-icon is-long' : 'tr-slot-icon';
    const count = slot.count > 1 ? `<span class="tr-slot-count">${slot.count}</span>` : '';
    const favoriteBadges = favorited
      ? '<span class="tr-slot-fav is-left">★</span><span class="tr-slot-fav is-right">★</span>'
      : '';
    const prefixDot = prefixDef
      ? `<span class="tr-slot-prefix-dot" style="color:${prefixDef.color};background:${prefixDef.color}" title="${escapeHtml(prefixDef.name)}词缀"></span>`
      : '';
    return `<button type="button" class="${classes}" data-slot="${index}" data-tt-item="${escapeHtml(slot.itemId)}" data-tt-count="${slot.count}" data-tt-prefix="${escapeHtml(slot.prefix ?? '')}" data-tt-fav="${favorited ? '1' : ''}" data-tt-hint="左键选中/交换 · 右键快速装备或使用 · Shift+左键丢弃 · Alt+左键收藏锁定" aria-label="${escapeHtml(label)} ×${slot.count}${favorited ? ' · 已收藏锁定' : ''}">
      ${key}
      <span class="${iconClass}" style="background:linear-gradient(145deg, ${color}, ${accent})">${escapeHtml(shortName)}</span>
      ${favoriteBadges}
      ${prefixDot}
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
    const prefix = player.accessoryPrefixes?.[index] ?? undefined;
    const prefixDef = getPrefixDefForItem(itemId, prefix);
    const displayName = prefixDef
      ? formatPrefixedItemName(itemId, prefix)
      : item.name;
    const nameStyle = prefixDef ? ` style="color:${prefixDef.color}"` : '';
    const prefixDot = prefixDef
      ? `<span class="tr-accessory-prefix-dot" style="color:${prefixDef.color};background:${prefixDef.color}" title="${escapeHtml(prefixDef.name)}词缀"></span>`
      : '';
    return `<button type="button" class="tr-accessory is-filled" data-unequip="${index}" data-tt-item="${escapeHtml(itemId)}" data-tt-prefix="${escapeHtml(prefix ?? '')}" data-tt-hint="点击卸下饰品" aria-label="卸下 ${escapeHtml(displayName)}">
      <span class="tr-accessory-icon" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(shortName)}</span>
      <span class="tr-accessory-main">
        <span class="tr-accessory-label">饰品 ${index + 1} · 点击卸下</span>
        <span class="tr-accessory-name"${nameStyle}>${escapeHtml(displayName)}</span>
      </span>
      ${prefixDot}
    </button>`;
  }

  private renderAmmoSlot(player: PlayerState, index: number): string {
    const slot = player.ammoSlots?.[index] ?? null;
    if (!slot) {
      return `<div class="tr-ammo-slot" data-tt-hint="独立弹药栏：在背包中选中弹药后点击「装入弹药栏」">
        <span class="tr-ammo-icon" style="color:rgba(251,191,36,0.45)">▾</span>
        <span class="tr-ammo-main">
          <span class="tr-ammo-name">弹药 ${index + 1} · 空</span>
        </span>
      </div>`;
    }
    const item = ITEMS[slot.itemId];
    const shortName = SLOT_SHORT_NAMES[slot.itemId];
    const accent = itemAccent(slot.itemId);
    return `<button type="button" class="tr-ammo-slot is-filled" data-unequip-ammo="${index}" data-tt-item="${escapeHtml(slot.itemId)}" data-tt-count="${slot.count}" data-tt-hint="点击卸下弹药并放回背包" aria-label="卸下弹药 ${escapeHtml(item.name)} ×${slot.count}">
      <span class="tr-ammo-icon" style="background:linear-gradient(145deg, ${item.color}, ${accent})">${escapeHtml(shortName)}</span>
      <span class="tr-ammo-main">
        <span class="tr-ammo-name">${escapeHtml(item.name)}</span>
        <span class="tr-ammo-count">×${slot.count} · 点击卸下</span>
      </span>
    </button>`;
  }

  private renderRecipe(
    state: GameState,
    recipe: RecipeDef,
    stations: NearbyStations,
  ): string {
    const player = state.player;
    const craftable = canCraft(state.world, player, recipe);
    const result = ITEMS[recipe.result.itemId];
    const requiredStation = getRecipeRequiredStation(recipe);
    const stationMeta = STATION_META[requiredStation];
    const stationReady =
      requiredStation === 'none' || stations[requiredStation];
    const stationBadge =
      requiredStation === 'none'
        ? ''
        : `<span class="tr-recipe-station ${stationReady ? 'is-ready' : 'is-missing'}" data-station="${requiredStation}">${stationMeta.icon} ${escapeHtml(stationMeta.name)}</span>`;
    const ingredients = recipe.ingredients
      .map((ingredient) => {
        const owned = countItem(player, ingredient.itemId);
        const enough = owned >= ingredient.count;
        const className = enough ? 'tr-ingredient has-enough' : 'tr-ingredient is-missing';
        return `<span class="${className}">${escapeHtml(itemLabel(ingredient.itemId))} ${owned}/${ingredient.count}</span>`;
      })
      .join('');
    const requirement =
      requiredStation === 'none'
        ? '<span class="tr-recipe-req is-ready">徒手合成</span>'
        : stationReady
          ? `<span class="tr-recipe-req is-ready">${escapeHtml(stationMeta.name)}就绪</span>`
          : `<span class="tr-recipe-req">需靠近 ${escapeHtml(stationMeta.name)}</span>`;
    const recipeClass = craftable ? 'tr-recipe is-craftable' : 'tr-recipe';
    const buttonClass = craftable ? 'tr-craft-button is-craftable' : 'tr-craft-button';
    const disabled = craftable ? '' : 'disabled';
    return `<div class="${recipeClass}" data-tt-item="${escapeHtml(recipe.result.itemId)}" data-tt-count="${recipe.result.count}" data-tt-hint="合成产出 ×${recipe.result.count} · 点击「合成」消耗材料制作">
      <div class="tr-recipe-top">
        <span class="tr-recipe-swatch" style="background:${result.color}"></span>
        <span class="tr-recipe-name">${escapeHtml(result.name)}</span>
        <span class="tr-recipe-out">×${recipe.result.count}</span>
      </div>
      <div class="tr-ingredients">${ingredients}</div>
      <div class="tr-recipe-foot">
        ${stationBadge}
        ${requirement}
        <button type="button" class="${buttonClass}" data-craft="${escapeHtml(recipe.id)}" data-tt-item="${escapeHtml(recipe.result.itemId)}" data-tt-count="${recipe.result.count}" data-tt-hint="点击消耗材料合成 ${escapeHtml(result.name)}" ${disabled}>合成</button>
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
