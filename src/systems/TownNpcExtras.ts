import {
  DEMOLITIONIST_SHOP_OFFERS,
  DRYAD_SHOP_OFFERS,
  ITEMS,
  SHOP_OFFERS,
  TILE_SIZE,
} from '../constants';
import type {
  GameState,
  ItemId,
  NpcEntity,
  NpcKind,
  PlayerState,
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
import { addItem } from './InventorySystem';
import { findValidHouseNear } from './TownSystem';
import {
  findRosterOfferById,
  getRosterShopOffers,
  getRosterShopTitle,
} from './TownNpcRoster';

export type { ShopNpcKind };

export const NURSE_HEAL_COST = 25;
export const DRYAD_BLESSING_DURATION = 60;
export const DRYAD_BLESSING_DEFENSE_BONUS = 8;

const NPC_WIDTH = 12;
const NPC_HEIGHT = 28;
const DRYAD_REGEN_PER_SECOND = 1.5;

interface BossDefeatSlice {
  defeated?: boolean;
  defeatedCount?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isBossDefeated(slice?: BossDefeatSlice): boolean {
  return Boolean(slice?.defeated) || (slice?.defeatedCount ?? 0) > 0;
}

export function anyBossDefeated(state: GameState): boolean {
  return (
    isBossDefeated(state.boss) ||
    isBossDefeated(state.wormBoss) ||
    isBossDefeated(state.wallBoss) ||
    isBossDefeated(state.kingSlime) ||
    isBossDefeated(state.skeletron) ||
    isBossDefeated(state.twinsBoss) ||
    isBossDefeated(state.destroyerBoss) ||
    isBossDefeated(state.skeletronPrime) ||
    isBossDefeated(state.moonLord) ||
    isBossDefeated(state.queenBee) ||
    isBossDefeated(state.plantera)
  );
}

export function getShopOffersForNpc(
  npcKind: ShopNpcKind | undefined,
): ShopOffer[] {
  const rosterOffers = getRosterShopOffers(npcKind);
  if (rosterOffers) {
    return rosterOffers;
  }
  if (npcKind === 'demolitionist') {
    return DEMOLITIONIST_SHOP_OFFERS;
  }
  if (npcKind === 'dryad') {
    return DRYAD_SHOP_OFFERS;
  }
  return SHOP_OFFERS;
}

export function getShopTitleForNpc(
  npcKind: ShopNpcKind | undefined,
): { title: string; subtitle: string } {
  const rosterTitle = getRosterShopTitle(npcKind);
  if (rosterTitle) {
    return rosterTitle;
  }
  if (npcKind === 'demolitionist') {
    return {
      title: '爆破军火店 · DEMOLITIONIST',
      subtitle: 'EXPLOSIVES & GEAR',
    };
  }
  if (npcKind === 'dryad') {
    return {
      title: '树妖自然圣殿 · DRYAD',
      subtitle: 'NATURE & SUMMONS',
    };
  }
  return {
    title: '商人商店 · MERCHANT',
    subtitle: 'MERCHANT SHOP',
  };
}

function inventoryCanHold(
  player: PlayerState,
  itemId: ItemId,
  count: number,
): boolean {
  const simulated: PlayerState = {
    ...player,
    inventory: player.inventory.map((slot) =>
      slot ? { itemId: slot.itemId, count: slot.count } : null,
    ),
  };
  return addItem(simulated, itemId, count) === 0;
}

export function buyAnyNpcShopOffer(
  state: GameState,
  offerId: string,
): { ok: boolean; message: string } {
  const offer =
    SHOP_OFFERS.find((entry) => entry.id === offerId) ??
    DEMOLITIONIST_SHOP_OFFERS.find((entry) => entry.id === offerId) ??
    DRYAD_SHOP_OFFERS.find((entry) => entry.id === offerId) ??
    findRosterOfferById(offerId);

  if (!offer) {
    return { ok: false, message: '商品不存在' };
  }

  const player = state.player;
  const coins = player.coins ?? 0;
  if (coins < offer.price) {
    return { ok: false, message: '金币不足，无法购买' };
  }
  if (!inventoryCanHold(player, offer.itemId, offer.count)) {
    return { ok: false, message: '背包已满，无法购买' };
  }

  player.coins = coins - offer.price;
  const leftover = addItem(player, offer.itemId, offer.count);
  if (leftover > 0) {
    player.coins = coins;
    return { ok: false, message: '背包已满，无法购买' };
  }

  return {
    ok: true,
    message: `购买成功：${ITEMS[offer.itemId].name} x${offer.count}`,
  };
}

function resolveTownAnchor(state: GameState): { x: number; y: number } {
  const player = state.player;
  const playerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const playerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  const spawnTx = Math.floor(player.spawnX / TILE_SIZE);
  const spawnTy = Math.floor(player.spawnY / TILE_SIZE);
  const house =
    findValidHouseNear(state.world, playerTx, playerTy) ??
    findValidHouseNear(state.world, spawnTx, spawnTy);
  if (house) {
    return {
      x: house.x + (TILE_SIZE - NPC_WIDTH) / 2,
      y: house.y,
    };
  }
  return {
    x: player.spawnX,
    y: player.spawnY,
  };
}

function createTownNpc(
  state: GameState,
  kind: NpcKind,
  name: string,
  anchorX: number,
  anchorY: number,
  offsetX: number,
  facing: 1 | -1,
): NpcEntity {
  const maxX = Math.max(0, state.world.width * TILE_SIZE - NPC_WIDTH);
  const x = clamp(anchorX + offsetX, 0, maxX);
  const npc: NpcEntity = {
    id: state.nextEntityId,
    kind,
    name,
    x,
    y: anchorY,
    vx: 0,
    vy: 0,
    width: NPC_WIDTH,
    height: NPC_HEIGHT,
    facing,
    onGround: false,
    homeX: x,
    homeY: anchorY,
    aiTimer: 1.5,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
  state.nextEntityId += 1;
  return npc;
}

interface ExtraArrivalSpec {
  kind: NpcKind;
  name: string;
  facing: 1 | -1;
  announce: string;
}

const EXTRA_ARRIVAL_SPECS: readonly ExtraArrivalSpec[] = [
  {
    kind: 'nurse',
    name: '护士',
    facing: 1,
    announce: '护士已入住你的合格房屋！点击她可花费 25 金币瞬间满血治疗！',
  },
  {
    kind: 'demolitionist',
    name: '爆破专家',
    facing: -1,
    announce: '爆破专家已入住你的合格房屋！点击他可批量采购炸弹、狱石与抓钩！',
  },
  {
    kind: 'dryad',
    name: '树妖',
    facing: 1,
    announce:
      '树妖已入住你的合格房屋！点击她可获赠「树妖的祝福」护盾并采购丛林 Boss 召唤物！',
  },
];

// Notify at most once per NPC per GameState that they are ready but homeless.
const housingHintNotified = new WeakMap<GameState, Set<NpcKind>>();

function getHousingHintSet(state: GameState): Set<NpcKind> {
  let notified = housingHintNotified.get(state);
  if (!notified) {
    notified = new Set<NpcKind>();
    housingHintNotified.set(state, notified);
  }
  return notified;
}

function notifyMissingHousingOnce(
  state: GameState,
  spec: ExtraArrivalSpec,
  callbacks?: CombatCallbacks,
): void {
  const notified = getHousingHintSet(state);
  if (notified.has(spec.kind)) {
    return;
  }
  notified.add(spec.kind);
  callbacks?.onStatusMessage?.(
    `💡 ${spec.name} 已满足解锁条件（${NPC_CONDITION_HINTS[spec.kind]}），但缺少合格空房！请建造新房间（按 K 可查房）。`,
  );
}

function createTownNpcInHouse(
  state: GameState,
  spec: ExtraArrivalSpec,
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
    aiTimer: 1.5,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
  state.nextEntityId += 1;
  return npc;
}

export function updateExtraNpcArrivals(
  state: GameState,
  callbacks?: CombatCallbacks,
): void {
  if (!state.npcs) {
    state.npcs = [];
  }
  const npcs = state.npcs;

  for (const spec of EXTRA_ARRIVAL_SPECS) {
    if (npcs.some((npc) => npc.kind === spec.kind)) {
      continue;
    }
    if (!checkNpcPersonalCondition(state, spec.kind)) {
      continue;
    }

    // Fresh lookup per iteration: claiming one house immediately occupies it
    // before the next NPC is considered.
    const house = findVacantHouse(state);
    if (!house) {
      notifyMissingHousingOnce(state, spec, callbacks);
      continue;
    }

    npcs.push(createTownNpcInHouse(state, spec, house));
    getHousingHintSet(state).delete(spec.kind);
    callbacks?.onStatusMessage?.(spec.announce);
  }
}

export function spawnAllTownNpcsForKit(state: GameState): void {
  if (!state.npcs) {
    state.npcs = [];
  }
  const npcs = state.npcs;
  const has = (kind: NpcKind): boolean => npcs.some((npc) => npc.kind === kind);
  const anchor = resolveTownAnchor(state);

  const specs: { kind: NpcKind; name: string; offsetX: number; facing: 1 | -1 }[] = [
    { kind: 'merchant', name: '商人', offsetX: 48, facing: -1 },
    { kind: 'nurse', name: '护士', offsetX: -44, facing: 1 },
    { kind: 'demolitionist', name: '爆破专家', offsetX: 76, facing: -1 },
    { kind: 'dryad', name: '树妖', offsetX: -88, facing: 1 },
  ];

  for (const spec of specs) {
    if (!has(spec.kind)) {
      npcs.push(
        createTownNpc(
          state,
          spec.kind,
          spec.name,
          anchor.x,
          anchor.y,
          spec.offsetX,
          spec.facing,
        ),
      );
    }
  }
}

export function interactWithExtraNpc(
  state: GameState,
  npc: NpcEntity,
  callbacks?: CombatCallbacks,
): boolean {
  if (npc.kind === 'nurse') {
    const player = state.player;
    if (player.hp >= player.maxHp) {
      state.activeDialogue = {
        npcName: '护士',
        text: '你现在活蹦乱跳的，一滴血都没掉呢！受伤了再来找我吧。',
      };
    } else if ((player.coins ?? 0) < NURSE_HEAL_COST) {
      state.activeDialogue = {
        npcName: '护士',
        text: '诊费需要 25 金币哦，你的钱袋好像不够呢…先去打点史莱姆吧！',
      };
    } else {
      player.coins = (player.coins ?? 0) - NURSE_HEAL_COST;
      player.hp = player.maxHp;
      const cx = player.x + player.width / 2;
      const cy = player.y + player.height / 2;
      callbacks?.onSpawnParticle?.(cx, cy, '#f472b6', 14);
      callbacks?.onFloatingText?.(cx, player.y - 10, '满血治愈！', '#4ade80');
      state.activeDialogue = {
        npcName: '护士',
        text: '包扎完毕！生命值已完全恢复（花费 25 金币），下次小心点别被 Boss 拍扁啦！',
      };
    }
    state.shopOpen = false;
    return true;
  }

  if (npc.kind === 'demolitionist') {
    state.activeShopNpc = 'demolitionist';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return true;
  }

  if (npc.kind === 'dryad') {
    const player = state.player;
    player.dryadBlessingTimer = DRYAD_BLESSING_DURATION;
    const cx = player.x + player.width / 2;
    const cy = player.y + player.height / 2;
    callbacks?.onSpawnParticle?.(cx, cy, '#4ade80', 16);
    callbacks?.onFloatingText?.(cx, player.y - 10, '树妖的祝福 +8防御', '#86efac');
    state.activeShopNpc = 'dryad';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    callbacks?.onStatusMessage?.(
      '树妖为你施加了「树妖的祝福」：防御 +8、持续回血（60秒）！',
    );
    return true;
  }

  return false;
}

export function updateDryadBlessing(state: GameState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }
  const player = state.player;
  const remaining = player.dryadBlessingTimer ?? 0;
  if (remaining <= 0 || player.dead) {
    return;
  }

  player.dryadBlessingTimer = Math.max(0, remaining - dt);
  if ((player.moonBiteTimer ?? 0) > 0) {
    return;
  }
  if (player.hp < player.maxHp) {
    player.regenAccumulator = (player.regenAccumulator ?? 0) + dt * DRYAD_REGEN_PER_SECOND;
    while ((player.regenAccumulator ?? 0) >= 1 && player.hp < player.maxHp) {
      player.hp = Math.min(player.maxHp, player.hp + 1);
      player.regenAccumulator = (player.regenAccumulator ?? 0) - 1;
    }
  }
}

export function drawDryadBlessingAura(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  player: PlayerState,
  now: number,
): void {
  const timer = player.dryadBlessingTimer ?? 0;
  if (timer <= 0 || player.dead) {
    return;
  }

  const fade = Math.min(1, timer / 5);
  const pulse = 0.85 + 0.15 * Math.sin(now * 0.006);
  const ringRadius = 21 + Math.sin(now * 0.0045) * 1.4;
  const baseAngle = now * 0.0018;

  ctx.save();

  // Soft emerald aura halo behind the player.
  ctx.globalAlpha = 0.18 * fade * pulse;
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(cx, cy, ringRadius + 3, 0, Math.PI * 2);
  ctx.fill();

  // Segmented outer rotating emerald ring.
  ctx.globalAlpha = 0.62 * fade;
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 1.5;
  const segments = 6;
  const arcStep = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i += 1) {
    const start = baseAngle + i * arcStep;
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, start, start + arcStep * 0.58);
    ctx.stroke();
  }

  // Subtle counter-rotating inner rune ring.
  ctx.globalAlpha = 0.35 * fade;
  ctx.strokeStyle = '#bbf7d0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, ringRadius - 4.5, -baseAngle * 1.3, -baseAngle * 1.3 + Math.PI * 1.5);
  ctx.stroke();

  // Orbiting emerald leaves and nature pollen motes.
  const leafCount = 6;
  for (let i = 0; i < leafCount; i += 1) {
    const angle = baseAngle + (i * Math.PI * 2) / leafCount;
    const lx = cx + Math.cos(angle) * ringRadius;
    const ly = cy + Math.sin(angle) * (ringRadius * 0.86);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle + Math.PI * 0.5);
    ctx.globalAlpha = 0.9 * fade;
    ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#4ade80';
    ctx.beginPath();
    ctx.ellipse(0, 0, 4, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bright leaf vein highlight.
    ctx.fillStyle = '#dcfce7';
    ctx.fillRect(-2, -0.5, 4, 1);
    ctx.restore();

    // Drifting blossom / pollen sparkle offset from the leaves.
    const sparkAngle = -baseAngle * 1.4 + (i * Math.PI * 2) / leafCount + 0.5;
    const sx = cx + Math.cos(sparkAngle) * (ringRadius - 6);
    const sy = cy + Math.sin(sparkAngle) * (ringRadius - 6) + Math.sin(now * 0.008 + i) * 2;
    ctx.globalAlpha = (0.45 + 0.35 * Math.sin(now * 0.009 + i * 1.7)) * fade;
    ctx.fillStyle = i % 3 === 0 ? '#f9a8d4' : '#fef08a';
    ctx.beginPath();
    ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawExtraNpc(
  ctx: CanvasRenderingContext2D,
  npc: NpcEntity,
  x: number,
  y: number,
  width: number,
  height: number,
  now: number,
): boolean {
  if (
    npc.kind !== 'nurse' &&
    npc.kind !== 'demolitionist' &&
    npc.kind !== 'dryad'
  ) {
    return false;
  }

  const dir = npc.facing;
  const bob = Math.sin(now * 0.0035 + npc.id * 1.4) * 1;
  const baseY = y - bob;
  const moving = npc.onGround && Math.abs(npc.vx) > 4;
  const step = moving ? Math.round(Math.sin(npc.aiTimer * 10) * 1.5) : 0;

  ctx.save();

  if (npc.kind === 'nurse') {
    // Clean clinical white shoes with stride animation.
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x + 2, baseY + height - 4 + step, 4, 3);
    ctx.fillRect(x + width - 6, baseY + height - 4 - step, 4, 3);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 2, baseY + height - 2 + step, 4, 1);
    ctx.fillRect(x + width - 6, baseY + height - 2 - step, 4, 1);

    // Legs beneath uniform hem.
    ctx.fillStyle = '#f3c9a4';
    ctx.fillRect(x + 3, baseY + height - 7 + step * 0.5, 2, 3);
    ctx.fillRect(x + width - 5, baseY + height - 7 - step * 0.5, 2, 3);

    // Crisp white nurse dress & apron shading.
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + 1, baseY + 10, width - 2, 12);
    ctx.fillRect(x, baseY + 18, width, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x + 1, baseY + 20, width - 2, 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 1, baseY + 16, width - 2, 1);

    // Stethoscope draped around collar.
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 2, baseY + 10, 2, 4);
    ctx.fillRect(x + width - 4, baseY + 10, 2, 4);
    ctx.fillRect(x + 3, baseY + 13, width - 6, 1);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + (dir === 1 ? width - 4 : 2), baseY + 14, 2, 2);

    // Iconic red cross emblem on chest.
    const crossX = Math.round(x + width / 2);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(crossX - 1, baseY + 11, 2, 5);
    ctx.fillRect(crossX - 2, baseY + 12, 4, 2);

    // Sleeves and hands.
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(x + (dir === 1 ? width - 1 : -1), baseY + 11, 2, 6);
    ctx.fillStyle = '#f3c9a4';
    ctx.fillRect(x + (dir === 1 ? width : -1), baseY + 16, 2, 2);

    // Blonde / warm amber hair + back bun.
    ctx.fillStyle = '#d97706';
    ctx.fillRect(x + 1, baseY + 2, width - 2, 8);
    ctx.fillRect(x + (dir === 1 ? -1 : width - 1), baseY + 4, 2, 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x + 2, baseY + 2, width - 4, 2);

    // Face, blush and eye.
    ctx.fillStyle = '#f6cfa9';
    ctx.fillRect(x + 3, baseY + 3, width - 6, 7);
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(x + (dir === 1 ? width - 5 : 3), baseY + 7, 2, 1);
    ctx.fillStyle = '#1e293b';
    const eyeX = dir === 1 ? x + width - 5 : x + 4;
    ctx.fillRect(eyeX, baseY + 5, 1, 2);

    // Crisp white nurse cap with crimson cross.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 2, baseY - 2, width - 4, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 2, baseY + 1, width - 4, 1);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(crossX - 1, baseY - 1, 2, 2);
    ctx.fillRect(crossX - 2, baseY - 1, 4, 1);

    ctx.restore();
    return true;
  }

  if (npc.kind === 'demolitionist') {
    // Heavy iron-toed miner boots.
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x + 1, baseY + height - 4 + step, 4, 3);
    ctx.fillRect(x + width - 5, baseY + height - 4 - step, 4, 3);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x + (dir === 1 ? 4 : 1), baseY + height - 3 + step, 1, 2);
    ctx.fillRect(x + (dir === 1 ? width - 2 : width - 5), baseY + height - 3 - step, 1, 2);

    // Sturdy dwarf trousers.
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + 2, baseY + height - 9, 3, 5);
    ctx.fillRect(x + width - 5, baseY + height - 9, 3, 5);

    // Stocky coal-dark leather vest & shirt.
    ctx.fillStyle = '#57534e';
    ctx.fillRect(x, baseY + 11, width, 10);
    ctx.fillStyle = '#292524';
    ctx.fillRect(x + 1, baseY + 11, width - 2, 9);
    ctx.fillStyle = '#44403c';
    ctx.fillRect(x + 2, baseY + 12, width - 4, 3);
    // Belt & brass buckle.
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x, baseY + 18, width, 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(Math.round(x + width / 2) - 1, baseY + 18, 2, 2);

    // Sturdy miner arm.
    ctx.fillStyle = '#44403c';
    ctx.fillRect(x + (dir === 1 ? width - 1 : -2), baseY + 12, 3, 6);
    ctx.fillStyle = '#e5b082';
    ctx.fillRect(x + (dir === 1 ? width : -2), baseY + 17, 2, 2);

    // Face and thick ginger/brown beard.
    ctx.fillStyle = '#e5b082';
    ctx.fillRect(x + 2, baseY + 5, width - 4, 6);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(x + 1, baseY + 9, width - 2, 5);
    ctx.fillRect(x + 2, baseY + 13, width - 4, 3);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(x + 2, baseY + 10, width - 4, 2);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(x + 3, baseY + 14, width - 6, 2);
    // Bushy eyebrow & eye.
    ctx.fillStyle = '#92400e';
    ctx.fillRect(x + 3, baseY + 6, width - 6, 1);
    ctx.fillStyle = '#111827';
    const eyeX = dir === 1 ? x + width - 5 : x + 4;
    ctx.fillRect(eyeX, baseY + 7, 1, 2);

    // Miner helmet with glowing golden headlamp.
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 1, baseY + 2, width - 2, 4);
    ctx.fillRect(x, baseY + 4, width, 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 2, baseY + 2, width - 5, 1);

    const lampX = dir === 1 ? x + width - 2 : x;
    const lampY = baseY + 3;
    const lampPulse = 0.65 + 0.35 * Math.sin(now * 0.008 + npc.id);
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.35 * lampPulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(lampX + 1, lampY + 1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(lampX, lampY, 2, 2);
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(lampX, lampY, 1, 1);

    // Sparkling fuse bomb carried at his hip!
    const bombX = dir === 1 ? x + width + 1 : x - 4;
    const bombY = baseY + 18;
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(bombX + 1.5, bombY + 1.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4b5563';
    ctx.fillRect(bombX + 0.5, bombY, 1, 1);
    // Fuse and flickering spark.
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(bombX + 1, bombY - 3, 1, 2);
    const sparkFlicker = Math.sin(now * 0.03 + npc.id);
    ctx.fillStyle = sparkFlicker > 0 ? '#f97316' : '#fef08a';
    ctx.fillRect(bombX + 1, bombY - 5, 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bombX + 1.5, bombY - 4.5, 1, 1);

    ctx.restore();
    return true;
  }

  // Dryad: forest guardian with flowing green vine tunic, wavy emerald hair, pink blossoms & nature aura.
  const hairSway = Math.sin(now * 0.004 + npc.id) * 0.8;

  // Drifting glowing nature aura particles around her.
  for (let i = 0; i < 4; i += 1) {
    const orbAngle = now * 0.0024 + i * (Math.PI * 0.5) + npc.id;
    const px = x + width / 2 + Math.cos(orbAngle) * (width * 0.85);
    const py = baseY + height * 0.45 + Math.sin(orbAngle * 1.3) * 10;
    ctx.globalAlpha = 0.45 + 0.4 * Math.sin(now * 0.007 + i * 1.9);
    ctx.fillStyle = i % 2 === 0 ? '#86efac' : '#f9a8d4';
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Barefoot legs with delicate ankle vines.
  ctx.fillStyle = '#e8c49a';
  ctx.fillRect(x + 3, baseY + height - 7 + step, 2, 6);
  ctx.fillRect(x + width - 5, baseY + height - 7 - step, 2, 6);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(x + 3, baseY + height - 4 + step, 2, 1);
  ctx.fillRect(x + width - 5, baseY + height - 4 - step, 2, 1);

  // Flowing forest-green vine tunic.
  ctx.fillStyle = '#e8c49a';
  ctx.fillRect(x + 2, baseY + 10, width - 4, 11);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(x + 2, baseY + 11, width - 4, 4);
  ctx.fillRect(x + 1, baseY + 17, width - 2, 5);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(x + 2, baseY + 11, width - 4, 2);
  ctx.fillRect(x + 2, baseY + 17, width - 4, 2);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(x + 3, baseY + 18, 2, 2);
  ctx.fillRect(x + width - 5, baseY + 19, 2, 2);
  // Diagonal waist vine sash.
  ctx.fillStyle = '#166534';
  ctx.fillRect(x + 3, baseY + 15, width - 6, 2);

  // Bare arms with green leaf wristlets.
  ctx.fillStyle = '#e8c49a';
  ctx.fillRect(x + (dir === 1 ? width - 1 : -1), baseY + 11, 2, 7);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(x + (dir === 1 ? width - 1 : -1), baseY + 15, 2, 1);

  // Long wavy emerald hair flowing behind her.
  ctx.fillStyle = '#059669';
  ctx.fillRect(x + (dir === 1 ? -1 : width - 2) + hairSway * 0.5, baseY + 4, 3, 13);
  ctx.fillRect(x + 1, baseY + 1, width - 2, 4);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(x + (dir === 1 ? 0 : width - 2) + hairSway, baseY + 6, 2, 10);
  ctx.fillRect(x + 2, baseY + 1, width - 4, 2);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(x + 3, baseY + 1, width - 6, 1);

  // Serene face & emerald eyes.
  ctx.fillStyle = '#f0cca4';
  ctx.fillRect(x + 3, baseY + 3, width - 6, 7);
  ctx.fillStyle = '#047857';
  const eyeX = dir === 1 ? x + width - 5 : x + 4;
  ctx.fillRect(eyeX, baseY + 6, 1, 2);

  // Pink blossoms woven into her emerald hair.
  ctx.fillStyle = '#f472b6';
  ctx.fillRect(x + 2, baseY + 1, 3, 2);
  ctx.fillRect(x + width - 5, baseY + 2, 3, 2);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(x + 3, baseY + 1, 1, 1);
  ctx.fillRect(x + width - 4, baseY + 2, 1, 1);

  ctx.restore();
  return true;
}
