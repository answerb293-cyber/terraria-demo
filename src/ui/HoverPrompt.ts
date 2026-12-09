import { TILE_SIZE } from '../constants';
import { PYLON_META } from '../systems/PylonSystem';
import type { GameState, NpcKind } from '../types';
import { TileType } from '../types';

export interface WorldHoverPrompt {
  kind: 'npc' | 'shrine' | 'pylon' | 'chest' | 'door';
  worldX: number;
  worldY: number;
  title: string;
  action: string;
  accent: string;
}

interface NpcPromptSpec {
  action: string;
  accent: string;
}

const NPC_PROMPTS: Partial<Record<NpcKind, NpcPromptSpec>> = {
  guide: { action: '[右键] 对话与指引', accent: '#38bdf8' },
  old_man: { action: '[右键] 对话 / 夜间召唤骷髅王', accent: '#94a3b8' },
  nurse: { action: '[右键] 治疗满血 (25金)', accent: '#f472b6' },
  dryad: { action: '[右键] 自然祝福与商店', accent: '#22c55e' },
  angler: { action: '[右键] 钓鱼悬赏与补给', accent: '#06b6d4' },
  wizard: { action: '[右键] 免费回蓝与法杖商店', accent: '#a855f7' },
  tavernkeep: { action: '[右键] 麦芽酒回血与名剑', accent: '#f59e0b' },
};

const DEFAULT_NPC_PROMPT: NpcPromptSpec = {
  action: '[右键] 打开商店',
  accent: '#facc15',
};

const NPC_PLAYER_RANGE = 160;
const NPC_CURSOR_PADDING = 20;
const SHRINE_PLAYER_RANGE = 145;
const SHRINE_CURSOR_RANGE = 42;
const PYLON_PLAYER_RANGE = 180;
const PYLON_CURSOR_RANGE = 34;
const TILE_PLAYER_RANGE = 110;

/**
 * Resolves the world-space interaction hint under the cursor. Prompts are
 * only surfaced for interactables the player is close enough to use.
 */
export function resolveWorldHoverPrompt(
  state: GameState,
  mouseWorldX: number,
  mouseWorldY: number,
): WorldHoverPrompt | null {
  const { player } = state;
  if (player.dead) {
    return null;
  }

  const px = player.x + player.width / 2;
  const py = player.y + player.height / 2;

  // 1. Town NPCs (highest priority).
  for (const npc of state.npcs ?? []) {
    const withinCursor =
      mouseWorldX >= npc.x - NPC_CURSOR_PADDING &&
      mouseWorldX <= npc.x + npc.width + NPC_CURSOR_PADDING &&
      mouseWorldY >= npc.y - NPC_CURSOR_PADDING &&
      mouseWorldY <= npc.y + npc.height + NPC_CURSOR_PADDING;
    if (!withinCursor) {
      continue;
    }

    const npcCenterX = npc.x + npc.width / 2;
    const npcCenterY = npc.y + npc.height / 2;
    if (Math.hypot(npcCenterX - px, npcCenterY - py) > NPC_PLAYER_RANGE) {
      continue;
    }

    const spec = NPC_PROMPTS[npc.kind] ?? DEFAULT_NPC_PROMPT;
    return {
      kind: 'npc',
      worldX: npcCenterX,
      worldY: npc.y,
      title: npc.name,
      action: spec.action,
      accent: spec.accent,
    };
  }

  // 2. Unopened sky island shrines.
  for (const shrine of state.world.skyIslands ?? []) {
    if (shrine.shrineOpened) {
      continue;
    }
    const anchorX = shrine.shrineTx * TILE_SIZE + 8;
    const anchorY = shrine.shrineTy * TILE_SIZE + 8;
    if (
      Math.hypot(mouseWorldX - anchorX, mouseWorldY - anchorY) >
      SHRINE_CURSOR_RANGE
    ) {
      continue;
    }
    if (Math.hypot(anchorX - px, anchorY - py) > SHRINE_PLAYER_RANGE) {
      continue;
    }
    return {
      kind: 'shrine',
      worldX: anchorX,
      worldY: anchorY,
      title: '天空神龛',
      action: '[右键] 开启空岛宝藏',
      accent: '#fde047',
    };
  }

  // 3. Biome pylons.
  for (const pylon of state.pylons ?? []) {
    const anchorX = pylon.tx * TILE_SIZE + 8;
    const anchorY = pylon.ty * TILE_SIZE;
    if (
      Math.hypot(mouseWorldX - anchorX, mouseWorldY - anchorY) >
      PYLON_CURSOR_RANGE
    ) {
      continue;
    }
    if (Math.hypot(anchorX - px, anchorY - py) > PYLON_PLAYER_RANGE) {
      continue;
    }
    return {
      kind: 'pylon',
      worldX: anchorX,
      worldY: anchorY,
      title: pylon.name,
      action: '[P] 打开晶塔传送网络',
      accent: PYLON_META[pylon.biome].color,
    };
  }

  // 4. Interactable tiles at the cursor.
  const tx = Math.floor(mouseWorldX / TILE_SIZE);
  const ty = Math.floor(mouseWorldY / TILE_SIZE);
  if (
    tx < 0 ||
    ty < 0 ||
    tx >= state.world.width ||
    ty >= state.world.height
  ) {
    return null;
  }

  const tileX = tx * TILE_SIZE + TILE_SIZE / 2;
  const tileY = ty * TILE_SIZE + TILE_SIZE / 2;
  if (Math.hypot(tileX - px, tileY - py) > TILE_PLAYER_RANGE) {
    return null;
  }

  const tile = state.world.tiles[ty * state.world.width + tx];
  if (tile === TileType.ChestTile) {
    return {
      kind: 'chest',
      worldX: tileX,
      worldY: tileY,
      title: '地下宝箱',
      action: '[右键] 开启拾取',
      accent: '#fbbf24',
    };
  }
  if (tile === TileType.StorageChest) {
    return {
      kind: 'chest',
      worldX: tileX,
      worldY: tileY,
      title: '储物箱',
      action: '[右键] 打开储物箱',
      accent: '#f59e0b',
    };
  }
  if (tile === TileType.DoorClosed || tile === TileType.DoorOpen) {
    return {
      kind: 'door',
      worldX: tileX,
      worldY: tileY,
      title: '木门',
      action: '[右键] 开关木门',
      accent: '#d97706',
    };
  }

  return null;
}
