import { describe, expect, it } from 'vitest';
import {
  DEMOLITIONIST_SHOP_OFFERS,
  DRYAD_SHOP_OFFERS,
  INVENTORY_SIZE,
  SHOP_OFFERS,
  TILE_SIZE,
} from '../src/constants';
import { addItem, countItem } from '../src/systems/InventorySystem';
import {
  DRYAD_BLESSING_DEFENSE_BONUS,
  DRYAD_BLESSING_DURATION,
  NURSE_HEAL_COST,
  buyAnyNpcShopOffer,
  drawDryadBlessingAura,
  drawExtraNpc,
  getShopOffersForNpc,
  getShopTitleForNpc,
  interactWithExtraNpc,
  spawnAllTownNpcsForKit,
  updateDryadBlessing,
  updateExtraNpcArrivals,
} from '../src/systems/TownNpcExtras';
import { setWall } from '../src/systems/TownSystem';
import {
  TileType,
  WallType,
  type GameState,
  type NpcEntity,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { setTile } from '../src/world/WorldGen';

function makeWorld(width = 80, height = 40): WorldData {
  const tiles = new Uint8Array(width * height);
  const groundRow = height - 2;
  for (let x = 0; x < width; x += 1) {
    tiles[groundRow * width + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(width);
  surfaceHeights.fill(groundRow);
  return {
    width,
    height,
    seed: 8080,
    tiles,
    light: new Float32Array(width * height),
    surfaceHeights,
  };
}

function makePlayer(world: WorldData): PlayerState {
  const groundTop = (world.height - 2) * TILE_SIZE;
  return {
    x: 20 * TILE_SIZE,
    y: groundTop - 28,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 20 * TILE_SIZE,
    spawnY: groundTop - 28,
    equippedArmor: null,
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
    player: makePlayer(world),
    drops: [],
    enemies: [],
    npcs: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 420,
      damage: 18,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.3, dayCount: 1, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    shopOpen: false,
    victoryShown: false,
    nextEntityId: 10,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

function buildSafeHouse(world: WorldData, tx: number, ty: number): void {
  setTile(world, tx, ty, TileType.Workbench);
  setTile(world, tx + 2, ty, TileType.Torch);
  setTile(world, tx - 2, ty, TileType.DoorClosed);
  setTile(world, tx, ty - 3, TileType.Wood);
  for (let wy = ty - 2; wy <= ty + 1; wy += 1) {
    for (let wx = tx - 2; wx <= tx + 1; wx += 1) {
      setWall(world, wx, wy, WallType.WoodWall);
    }
  }
}

function makeNpc(kind: NpcEntity['kind'], name: string): NpcEntity {
  return {
    id: 42,
    kind,
    name,
    x: 200,
    y: 300,
    vx: 24,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    homeX: 200,
    homeY: 300,
    aiTimer: 1.2,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

interface MockCanvasMetrics {
  saves: number;
  restores: number;
  fills: number;
  strokes: number;
  fillRects: number;
  arcs: number;
  ellipses: number;
}

function createMockCtx(): {
  ctx: CanvasRenderingContext2D;
  metrics: MockCanvasMetrics;
} {
  const metrics: MockCanvasMetrics = {
    saves: 0,
    restores: 0,
    fills: 0,
    strokes: 0,
    fillRects: 0,
    arcs: 0,
    ellipses: 0,
  };
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    save: () => {
      metrics.saves += 1;
    },
    restore: () => {
      metrics.restores += 1;
    },
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {
      metrics.arcs += 1;
    },
    ellipse: () => {
      metrics.ellipses += 1;
    },
    fill: () => {
      metrics.fills += 1;
    },
    stroke: () => {
      metrics.strokes += 1;
    },
    fillRect: () => {
      metrics.fillRects += 1;
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, metrics };
}

describe('TownNpcExtras conditional arrivals & kit helper', () => {
  it('does not spawn any extra NPC on a fresh world state (preserving merchant test isolation)', () => {
    const state = makeState();
    buildSafeHouse(state.world, 20, 20);
    state.player.coins = 50;
    const messages: string[] = [];

    updateExtraNpcArrivals(state, {
      onStatusMessage: (msg) => messages.push(msg),
    });

    expect(state.npcs).toHaveLength(0);
    expect(messages).toHaveLength(0);
  });

  it('spawns Nurse, Demolitionist, and Dryad only when their respective conditions are met', () => {
    const state = makeState();
    // One distinct valid vacant house per expected arrival, spaced >= 6 tiles.
    buildSafeHouse(state.world, 20, 20);
    buildSafeHouse(state.world, 30, 20);
    buildSafeHouse(state.world, 40, 20);
    const messages: string[] = [];
    const callbacks = { onStatusMessage: (msg: string) => messages.push(msg) };

    // 1. Nurse arrives once maxHp > 100 and a vacant house exists
    state.player.maxHp = 120;
    updateExtraNpcArrivals(state, callbacks);
    expect(state.npcs?.map((n) => n.kind)).toEqual(['nurse']);
    expect(state.npcs?.[0].name).toBe('护士');
    expect(state.npcs?.[0].homeHouseTx).toBe(20);
    expect(state.npcs?.[0].homeHouseTy).toBe(20);
    expect(state.npcs?.[0].x).toBe(20 * TILE_SIZE + 2);
    expect(messages[0]).toBe(
      '护士已入住你的合格房屋！点击她可花费 25 金币瞬间满血治疗！',
    );

    // 2. Demolitionist arrives once player owns at least one bomb
    addItem(state.player, 'bomb', 3);
    updateExtraNpcArrivals(state, callbacks);
    expect(state.npcs?.map((n) => n.kind)).toEqual(['nurse', 'demolitionist']);
    const demo = state.npcs?.find((n) => n.kind === 'demolitionist');
    expect(demo?.name).toBe('爆破专家');
    expect(demo?.homeHouseTx).toBe(30);
    expect(demo?.homeHouseTy).toBe(20);
    expect(demo?.x).toBe(30 * TILE_SIZE + 2);
    expect(messages[1]).toBe(
      '爆破专家已入住你的合格房屋！点击他可批量采购炸弹、狱石与抓钩！',
    );

    // 3. Dryad arrives once any boss is defeated (or hardmodeUnlocked is true)
    state.boss.defeated = true;
    updateExtraNpcArrivals(state, callbacks);
    expect(state.npcs?.map((n) => n.kind)).toEqual([
      'nurse',
      'demolitionist',
      'dryad',
    ]);
    const dryad = state.npcs?.find((n) => n.kind === 'dryad');
    expect(dryad?.name).toBe('树妖');
    expect(dryad?.homeHouseTx).toBe(40);
    expect(dryad?.homeHouseTy).toBe(20);
    expect(dryad?.x).toBe(40 * TILE_SIZE + 2);
    expect(messages[2]).toBe(
      '树妖已入住你的合格房屋！点击她可获赠「树妖的祝福」护盾并采购丛林 Boss 召唤物！',
    );

    // Idempotent: calling again does not duplicate NPCs
    updateExtraNpcArrivals(state, callbacks);
    expect(state.npcs).toHaveLength(3);
    expect(messages).toHaveLength(3);
  });

  it('spawns Dryad when hardmodeUnlocked is true even with no boss defeated flag set', () => {
    const state = makeState();
    state.hardmodeUnlocked = true;
    buildSafeHouse(state.world, 20, 20);

    updateExtraNpcArrivals(state);

    expect(state.npcs?.map((n) => n.kind)).toEqual(['dryad']);
    expect(state.npcs?.[0].homeHouseTx).toBe(20);
    expect(state.npcs?.[0].homeHouseTy).toBe(20);
  });

  it('spawnAllTownNpcsForKit ensures merchant, nurse, demolitionist, and dryad are all present without duplicates', () => {
    const state = makeState();
    state.npcs = [makeNpc('guide', '向导')];

    spawnAllTownNpcsForKit(state);
    const kinds = state.npcs.map((n) => n.kind);
    expect(kinds).toContain('guide');
    expect(kinds).toContain('merchant');
    expect(kinds).toContain('nurse');
    expect(kinds).toContain('demolitionist');
    expect(kinds).toContain('dryad');
    expect(state.npcs).toHaveLength(5);

    // Distinct X positions so the town NPCs do not stack on top of one another
    const spawnedXs = state.npcs
      .filter((n) => n.kind !== 'guide')
      .map((n) => n.x);
    expect(new Set(spawnedXs).size).toBe(4);

    // Calling again is idempotent
    spawnAllTownNpcsForKit(state);
    expect(state.npcs).toHaveLength(5);
  });
});

describe('TownNpcExtras Nurse interaction', () => {
  it('heals an injured player to full HP, deducts 25 coins, emits VFX and closes shop', () => {
    const state = makeState();
    state.player.maxHp = 160;
    state.player.hp = 45;
    state.player.coins = 60;
    state.shopOpen = true;

    const nurse = makeNpc('nurse', '护士');
    let particleColor = '';
    let particleCount = 0;
    let floatingText = '';
    let floatingColor = '';

    const handled = interactWithExtraNpc(state, nurse, {
      onSpawnParticle: (_x, _y, color, count) => {
        particleColor = color;
        particleCount = count;
      },
      onFloatingText: (_x, _y, text, color) => {
        floatingText = text;
        floatingColor = color;
      },
    });

    expect(handled).toBe(true);
    expect(state.player.hp).toBe(160);
    expect(state.player.coins).toBe(60 - NURSE_HEAL_COST);
    expect(state.shopOpen).toBe(false);
    expect(particleColor).toBe('#f472b6');
    expect(particleCount).toBe(14);
    expect(floatingText).toBe('满血治愈！');
    expect(floatingColor).toBe('#4ade80');
    expect(state.activeDialogue).toEqual({
      npcName: '护士',
      text: '包扎完毕！生命值已完全恢复（花费 25 金币），下次小心点别被 Boss 拍扁啦！',
    });
  });

  it('shows appropriate dialogues for full HP and insufficient coins without charging', () => {
    const state = makeState();
    const nurse = makeNpc('nurse', '护士');

    // Full HP case
    state.player.hp = state.player.maxHp;
    state.player.coins = 100;
    state.shopOpen = true;
    expect(interactWithExtraNpc(state, nurse)).toBe(true);
    expect(state.player.coins).toBe(100);
    expect(state.shopOpen).toBe(false);
    expect(state.activeDialogue?.text).toBe(
      '你现在活蹦乱跳的，一滴血都没掉呢！受伤了再来找我吧。',
    );

    // Insufficient coins case
    state.player.hp = 50;
    state.player.coins = NURSE_HEAL_COST - 1;
    state.shopOpen = true;
    expect(interactWithExtraNpc(state, nurse)).toBe(true);
    expect(state.player.hp).toBe(50);
    expect(state.player.coins).toBe(NURSE_HEAL_COST - 1);
    expect(state.shopOpen).toBe(false);
    expect(state.activeDialogue?.text).toBe(
      '诊费需要 25 金币哦，你的钱袋好像不够呢…先去打点史莱姆吧！',
    );
  });
});

describe('TownNpcExtras Demolitionist & Dryad shops and Dryad blessing', () => {
  it('opens Demolitionist shop, exposes titles/offers, and purchases offers safely with refunds on full inventory', () => {
    const state = makeState();
    state.inventoryOpen = true;
    state.activeDialogue = { npcName: '向导', text: '旧对话' };

    const demo = makeNpc('demolitionist', '爆破专家');
    expect(interactWithExtraNpc(state, demo)).toBe(true);
    expect(state.activeShopNpc).toBe('demolitionist');
    expect(state.shopOpen).toBe(true);
    expect(state.inventoryOpen).toBe(false);
    expect(state.activeDialogue).toBeNull();

    expect(getShopOffersForNpc('demolitionist')).toBe(DEMOLITIONIST_SHOP_OFFERS);
    expect(getShopOffersForNpc('dryad')).toBe(DRYAD_SHOP_OFFERS);
    expect(getShopOffersForNpc('merchant')).toBe(SHOP_OFFERS);
    expect(getShopOffersForNpc(undefined)).toBe(SHOP_OFFERS);

    expect(getShopTitleForNpc('merchant')).toEqual({
      title: '商人商店 · MERCHANT',
      subtitle: 'MERCHANT SHOP',
    });
    expect(getShopTitleForNpc('demolitionist')).toEqual({
      title: '爆破军火店 · DEMOLITIONIST',
      subtitle: 'EXPLOSIVES & GEAR',
    });
    expect(getShopTitleForNpc('dryad')).toEqual({
      title: '树妖自然圣殿 · DRYAD',
      subtitle: 'NATURE & SUMMONS',
    });

    // Successful purchase from Demolitionist catalog
    state.player.coins = 200;
    const buyPack = buyAnyNpcShopOffer(state, 'demo_bombs_pack');
    expect(buyPack.ok).toBe(true);
    expect(state.player.coins).toBe(155);
    expect(countItem(state.player, 'bomb')).toBe(10);

    // Merchant offer also works through buyAnyNpcShopOffer
    const buyTorches = buyAnyNpcShopOffer(state, 'buy_torches');
    expect(buyTorches.ok).toBe(true);
    expect(countItem(state.player, 'torch')).toBe(20);

    // Full inventory refuses purchase without losing coins
    for (let i = 0; i < state.player.inventory.length; i += 1) {
      state.player.inventory[i] = { itemId: 'dirt', count: 1 };
    }
    const coinsBeforeFull = state.player.coins;
    const buyFull = buyAnyNpcShopOffer(state, 'demo_grappling_hook');
    expect(buyFull.ok).toBe(false);
    expect(state.player.coins).toBe(coinsBeforeFull);
    expect(countItem(state.player, 'grappling_hook')).toBe(0);

    // Non-extra NPCs are ignored by interactWithExtraNpc
    expect(interactWithExtraNpc(state, makeNpc('guide', '向导'))).toBe(false);
    expect(interactWithExtraNpc(state, makeNpc('merchant', '商人'))).toBe(false);
    expect(interactWithExtraNpc(state, makeNpc('old_man', '老人'))).toBe(false);
  });

  it('applies Dryad blessing, opens Dryad shop, purchases jungle summons, and smoothly regenerates HP', () => {
    const state = makeState();
    state.player.hp = 70;
    state.player.maxHp = 100;
    state.player.coins = 300;
    state.inventoryOpen = true;

    const dryad = makeNpc('dryad', '树妖');
    let particleColor = '';
    let particleCount = 0;
    let floatingText = '';
    let floatingColor = '';
    let statusMsg = '';

    expect(
      interactWithExtraNpc(state, dryad, {
        onSpawnParticle: (_x, _y, color, count) => {
          particleColor = color;
          particleCount = count;
        },
        onFloatingText: (_x, _y, text, color) => {
          floatingText = text;
          floatingColor = color;
        },
        onStatusMessage: (msg) => {
          statusMsg = msg;
        },
      }),
    ).toBe(true);

    expect(DRYAD_BLESSING_DEFENSE_BONUS).toBe(8);
    expect(state.player.dryadBlessingTimer).toBe(DRYAD_BLESSING_DURATION);
    expect(state.activeShopNpc).toBe('dryad');
    expect(state.shopOpen).toBe(true);
    expect(state.inventoryOpen).toBe(false);
    expect(state.activeDialogue).toBeNull();
    expect(particleColor).toBe('#4ade80');
    expect(particleCount).toBe(16);
    expect(floatingText).toBe('树妖的祝福 +8防御');
    expect(floatingColor).toBe('#86efac');
    expect(statusMsg).toBe(
      '树妖为你施加了「树妖的祝福」：防御 +8、持续回血（60秒）！',
    );

    // Purchase Dryad jungle boss summons
    const buyBee = buyAnyNpcShopOffer(state, 'dryad_abeemination');
    expect(buyBee.ok).toBe(true);
    expect(countItem(state.player, 'abeemination')).toBe(1);
    const buyBulb = buyAnyNpcShopOffer(state, 'dryad_plantera_bulb');
    expect(buyBulb.ok).toBe(true);
    expect(countItem(state.player, 'plantera_bulb')).toBe(1);
    expect(state.player.coins).toBe(300 - 60 - 160);

    // Update Dryad blessing for 2 seconds -> +3 HP smoothly via regenAccumulator
    for (let i = 0; i < 4; i += 1) {
      updateDryadBlessing(state, 0.5);
    }
    expect(state.player.dryadBlessingTimer).toBeCloseTo(58, 5);
    expect(state.player.hp).toBe(73);

    // Dead player does not tick blessing or regenerate
    state.player.dead = true;
    updateDryadBlessing(state, 2);
    expect(state.player.dryadBlessingTimer).toBeCloseTo(58, 5);
    expect(state.player.hp).toBe(73);
  });
});

describe('TownNpcExtras Canvas2D rendering', () => {
  it('draws nurse, demolitionist, and dryad sprites cleanly and ignores base NPCs', () => {
    for (const [kind, name] of [
      ['nurse', '护士'],
      ['demolitionist', '爆破专家'],
      ['dryad', '树妖'],
    ] as const) {
      const { ctx, metrics } = createMockCtx();
      const npc = makeNpc(kind, name);

      const handled = drawExtraNpc(ctx, npc, 100, 120, 12, 28, 1234);

      expect(handled).toBe(true);
      expect(metrics.saves).toBeGreaterThan(0);
      expect(metrics.saves).toBe(metrics.restores);
      expect(metrics.fillRects + metrics.fills).toBeGreaterThan(10);
    }

    const { ctx, metrics } = createMockCtx();
    expect(drawExtraNpc(ctx, makeNpc('guide', '向导'), 100, 120, 12, 28, 0)).toBe(
      false,
    );
    expect(
      drawExtraNpc(ctx, makeNpc('merchant', '商人'), 100, 120, 12, 28, 0),
    ).toBe(false);
    expect(metrics.saves).toBe(0);
    expect(metrics.fillRects).toBe(0);
  });

  it('draws Dryad blessing rotating emerald-leaf aura only when active and alive', () => {
    const state = makeState();

    // Inactive -> no-op
    const inactive = createMockCtx();
    drawDryadBlessingAura(inactive.ctx, 200, 200, state.player, 1000);
    expect(inactive.metrics.saves).toBe(0);

    // Active -> renders rotating ring and leaves with balanced save/restore
    state.player.dryadBlessingTimer = 30;
    const active = createMockCtx();
    drawDryadBlessingAura(active.ctx, 200, 200, state.player, 1000);
    expect(active.metrics.saves).toBeGreaterThan(1);
    expect(active.metrics.saves).toBe(active.metrics.restores);
    expect(active.metrics.arcs).toBeGreaterThan(0);
    expect(active.metrics.ellipses).toBeGreaterThan(0);
    expect(active.metrics.strokes).toBeGreaterThan(0);
    expect(active.metrics.fills).toBeGreaterThan(0);

    // Dead -> no-op
    state.player.dead = true;
    const dead = createMockCtx();
    drawDryadBlessingAura(dead.ctx, 200, 200, state.player, 1000);
    expect(dead.metrics.saves).toBe(0);
  });
});
