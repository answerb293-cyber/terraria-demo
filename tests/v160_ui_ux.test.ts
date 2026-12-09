import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, ITEMS, RECIPES, TILE_SIZE } from '../src/constants';
import type {
  GameState,
  ItemId,
  NpcEntity,
  NpcKind,
  PlayerState,
  RecipeDef,
  SkyIslandData,
  WorldData,
} from '../src/types';
import { TileType } from '../src/types';
import { PYLON_META } from '../src/systems/PylonSystem';
import {
  CRAFT_FILTER_TABS,
  getItemCategoryLabel,
  getItemRarityColor,
  matchesCraftFilter,
  renderItemTooltipHtml,
} from '../src/ui/ItemTooltip';
import { renderHelpGuideHtml } from '../src/ui/HelpGuide';
import { resolveWorldHoverPrompt } from '../src/ui/HoverPrompt';

const WORLD_WIDTH = 80;
const WORLD_HEIGHT = 40;

function makeWorld(): WorldData {
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 160,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights: new Int16Array(WORLD_WIDTH).fill(30),
    skyIslands: [],
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 300,
    y: 300,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 300,
    spawnY: 300,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    ...overrides,
  };
}

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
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
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 960, height: 540, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
    ...overrides,
  };
}

function makeNpc(
  kind: NpcKind,
  x: number,
  y: number,
  name: string = kind,
): NpcEntity {
  return {
    id: 1,
    kind,
    name,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    homeX: x,
    homeY: y,
    aiTimer: 0,
    attackCooldown: 0,
    dialogueIndex: 0,
  };
}

function makeShrine(overrides: Partial<SkyIslandData> = {}): SkyIslandData {
  return {
    cx: 30,
    cy: 10,
    width: 20,
    shrineTx: 30,
    shrineTy: 25,
    shrineOpened: false,
    loot: ['starfury'],
    ...overrides,
  };
}

function recipeFor(itemId: ItemId): RecipeDef {
  return {
    id: `test_${itemId}`,
    result: { itemId, count: 1 },
    ingredients: [],
    requiresWorkbench: false,
  };
}

function placeTile(
  state: GameState,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  state.world.tiles[ty * state.world.width + tx] = tile;
}

function centerPlayerOn(
  state: GameState,
  worldX: number,
  worldY: number,
): void {
  state.player.x = worldX - state.player.width / 2;
  state.player.y = worldY - state.player.height / 2;
}

describe('v1.6.0 ItemTooltip craft filters', () => {
  it('exposes six labelled filter tabs in canonical order', () => {
    expect(CRAFT_FILTER_TABS.map((tab) => tab.id)).toEqual([
      'all',
      'craftable',
      'weapon',
      'gear',
      'consumable',
      'build',
    ]);
    expect(CRAFT_FILTER_TABS.map((tab) => tab.label)).toEqual([
      '全部',
      '可合成',
      '武器',
      '装备工具',
      '药水召唤',
      '建筑材料',
    ]);
  });

  it('matches every recipe for all and gates craftable on the flag', () => {
    const sword = recipeFor('wood_sword');
    expect(matchesCraftFilter(sword, 'all', false)).toBe(true);
    expect(matchesCraftFilter(sword, 'all', true)).toBe(true);
    expect(matchesCraftFilter(sword, 'craftable', true)).toBe(true);
    expect(matchesCraftFilter(sword, 'craftable', false)).toBe(false);
  });

  it('collects weapons, bows, magic, ammo and summon staves under weapon', () => {
    expect(matchesCraftFilter(recipeFor('wood_sword'), 'weapon', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('wood_bow'), 'weapon', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('star_staff'), 'weapon', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('arrow'), 'weapon', false)).toBe(true);
    expect(
      matchesCraftFilter(recipeFor('stardust_dragon_staff'), 'weapon', false),
    ).toBe(true);
    expect(matchesCraftFilter(recipeFor('campfire'), 'weapon', false)).toBe(false);
  });

  it('collects pickaxes, armor, accessories and tools under gear but excludes summon staves', () => {
    expect(matchesCraftFilter(recipeFor('wood_pickaxe'), 'gear', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('copper_armor'), 'gear', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('cloud_bottle'), 'gear', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('slime_staff'), 'gear', false)).toBe(false);
    expect(
      matchesCraftFilter(recipeFor('stardust_dragon_staff'), 'gear', false),
    ).toBe(false);
    expect(matchesCraftFilter(recipeFor('healing_potion'), 'gear', false)).toBe(false);
  });

  it('collects consumables, summons and throwables under consumable', () => {
    expect(
      matchesCraftFilter(recipeFor('healing_potion'), 'consumable', false),
    ).toBe(true);
    expect(matchesCraftFilter(recipeFor('suspicious_eye'), 'consumable', false)).toBe(
      true,
    );
    expect(matchesCraftFilter(recipeFor('bomb'), 'consumable', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('wood_sword'), 'consumable', false)).toBe(
      false,
    );
  });

  it('collects blocks, walls and materials under build including campfire', () => {
    expect(matchesCraftFilter(recipeFor('dirt'), 'build', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('wood_wall'), 'build', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('gel'), 'build', false)).toBe(true);
    expect(matchesCraftFilter(recipeFor('campfire'), 'build', false)).toBe(true);

    const campfireRecipe = RECIPES.find(
      (recipe) => recipe.result.itemId === 'campfire',
    );
    expect(campfireRecipe).toBeDefined();
    expect(matchesCraftFilter(campfireRecipe as RecipeDef, 'build', false)).toBe(
      true,
    );
  });
});

describe('v1.6.0 ItemTooltip rarity and category metadata', () => {
  it('assigns celestial, hardmode, mid-tier, potion and starter rarity colours', () => {
    expect(getItemRarityColor(ITEMS.zenith)).toBe('#38bdf8');
    expect(getItemRarityColor(ITEMS.stardust_dragon_staff)).toBe('#38bdf8');
    expect(getItemRarityColor(ITEMS.terra_blade)).toBe('#fde047');
    expect(getItemRarityColor(ITEMS.starfury)).toBe('#fde047');
    expect(getItemRarityColor(ITEMS.muramasa)).toBe('#c084fc');
    expect(getItemRarityColor(ITEMS.forest_pylon)).toBe('#c084fc');
    expect(getItemRarityColor(ITEMS.healing_potion)).toBe('#86efac');
    expect(getItemRarityColor(ITEMS.cloud_bottle)).toBe('#86efac');
    expect(getItemRarityColor(ITEMS.dirt)).toBe('#f1f5f9');
  });

  it('returns crisp Chinese labels for every item category family', () => {
    expect(getItemCategoryLabel('block')).toBe('方块');
    expect(getItemCategoryLabel('wall')).toBe('背景墙');
    expect(getItemCategoryLabel('pickaxe')).toBe('镐子');
    expect(getItemCategoryLabel('weapon')).toBe('近战武器');
    expect(getItemCategoryLabel('bow')).toBe('远程弓箭');
    expect(getItemCategoryLabel('magic')).toBe('魔法武器');
    expect(getItemCategoryLabel('ammo')).toBe('弹药');
    expect(getItemCategoryLabel('armor')).toBe('护甲');
    expect(getItemCategoryLabel('accessory')).toBe('饰品');
    expect(getItemCategoryLabel('tool')).toBe('工具');
    expect(getItemCategoryLabel('throwable')).toBe('投掷物');
    expect(getItemCategoryLabel('consumable')).toBe('消耗品');
    expect(getItemCategoryLabel('summon')).toBe('召唤物');
    expect(getItemCategoryLabel('material')).toBe('材料');
  });
});

describe('v1.6.0 renderItemTooltipHtml', () => {
  it('renders name, count and category pill with the rarity colour', () => {
    const html = renderItemTooltipHtml('zenith', 3);
    expect(html).toContain('天顶剑');
    expect(html).toContain('×3');
    expect(html).toContain('tr-tt-cat');
    expect(html).toContain('近战武器');
    expect(html).toContain('color:#38bdf8');
  });

  it('renders damage and defense stat chips only when present', () => {
    const sword = renderItemTooltipHtml('zenith');
    expect(sword).toContain('⚔️ 伤害 95');
    expect(sword).not.toContain('🛡️ 防御');

    const armor = renderItemTooltipHtml('hallowed_armor');
    expect(armor).toContain('🛡️ 防御 +32');
    expect(armor).toContain('护甲');
  });

  it('renders healing, mana, mining and max HP chips', () => {
    expect(renderItemTooltipHtml('healing_potion')).toContain('❤️ 回复 +55');
    expect(renderItemTooltipHtml('star_staff')).toContain('💧 魔力 18');
    expect(renderItemTooltipHtml('copper_pickaxe')).toContain('⛏️ 镐力 1.65');
    expect(renderItemTooltipHtml('life_crystal')).toContain('💗 上限 +20');
  });

  it('renders the description and an optional extra hint', () => {
    const html = renderItemTooltipHtml('terra_blade', 1, '按 R 切换坐骑');
    expect(html).toContain(ITEMS.terra_blade.description);
    expect(html).toContain('tr-tt-desc');
    expect(html).toContain('tr-tt-hint');
    expect(html).toContain('按 R 切换坐骑');
  });

  it('escapes HTML-sensitive text in hint and description safely', () => {
    const html = renderItemTooltipHtml(
      'terra_blade',
      undefined,
      `<script>alert("x&y")</script>'`,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;/script&gt;');
    expect(html).toContain('&quot;x&amp;y&quot;');
    expect(html).toContain('&#39;');
  });
});

describe('v1.6.0 renderHelpGuideHtml', () => {
  it('renders every core hotkey and both guide titles', () => {
    const html = renderHelpGuideHtml();
    expect(html).toContain('快捷键与冒险操作指南');
    expect(html).toContain('tr-hg-grid');
    for (const key of ['E', 'B', 'P', 'H', 'U', 'F', 'T', 'V', 'X', '?', 'Esc']) {
      expect(html).toContain(`>${key}</kbd>`);
    }
  });

  it('renders the four adventure categories with a two-column grid', () => {
    const html = renderHelpGuideHtml();
    expect(html).toContain('基础移动与战斗');
    expect(html).toContain('坐骑与高阶机动');
    expect(html).toContain('背包、图鉴与城镇');
    expect(html).toContain('世界环境与系统');
    expect(html).toContain('11 Boss 与 16 NPC');
    expect(html).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
  });
});

describe('v1.6.0 resolveWorldHoverPrompt', () => {
  it('detects a nearby hovered Nurse with her tailored healing action', () => {
    const npc = makeNpc('nurse', 300, 300, '护士');
    const state = makeState({ npcs: [npc] });
    const prompt = resolveWorldHoverPrompt(state, npc.x + 6, npc.y + 14);
    expect(prompt).toMatchObject({
      kind: 'npc',
      title: '护士',
      action: '[右键] 治疗满血 (25金)',
      accent: '#f472b6',
    });
  });

  it('falls back to the generic shop prompt for a Merchant', () => {
    const npc = makeNpc('merchant', 300, 300, '商人');
    const state = makeState({ npcs: [npc] });
    const prompt = resolveWorldHoverPrompt(state, npc.x + 6, npc.y + 14);
    expect(prompt).toMatchObject({
      kind: 'npc',
      title: '商人',
      action: '[右键] 打开商店',
      accent: '#facc15',
    });
  });

  it('detects an unopened Sky Island shrine', () => {
    const shrine = makeShrine();
    const anchorX = shrine.shrineTx * TILE_SIZE + 8;
    const anchorY = shrine.shrineTy * TILE_SIZE + 8;
    const state = makeState();
    state.world.skyIslands = [shrine];
    centerPlayerOn(state, anchorX, anchorY);

    const prompt = resolveWorldHoverPrompt(state, anchorX, anchorY);
    expect(prompt).toMatchObject({
      kind: 'shrine',
      worldX: anchorX,
      worldY: anchorY,
      title: '天空神龛',
      action: '[右键] 开启空岛宝藏',
      accent: '#fde047',
    });
  });

  it('ignores an already opened Sky Island shrine', () => {
    const shrine = makeShrine({ shrineOpened: true });
    const anchorX = shrine.shrineTx * TILE_SIZE + 8;
    const anchorY = shrine.shrineTy * TILE_SIZE + 8;
    const state = makeState();
    state.world.skyIslands = [shrine];
    centerPlayerOn(state, anchorX, anchorY);

    expect(resolveWorldHoverPrompt(state, anchorX, anchorY)).toBeNull();
  });

  it('detects a nearby Forest Pylon with its biome accent colour', () => {
    const state = makeState();
    state.pylons = [
      { biome: 'forest', tx: 30, ty: 25, name: '森林晶塔' },
    ];
    const anchorX = 30 * TILE_SIZE + 8;
    const anchorY = 25 * TILE_SIZE;
    centerPlayerOn(state, anchorX, anchorY);

    const prompt = resolveWorldHoverPrompt(state, anchorX, anchorY);
    expect(prompt).toMatchObject({
      kind: 'pylon',
      title: '森林晶塔',
      action: '[P] 打开晶塔传送网络',
      accent: PYLON_META.forest.color,
    });
  });

  it('detects a hovered ChestTile', () => {
    const state = makeState();
    const tx = 30;
    const ty = 25;
    placeTile(state, tx, ty, TileType.ChestTile);
    centerPlayerOn(state, tx * TILE_SIZE + 8, ty * TILE_SIZE + 8);

    const prompt = resolveWorldHoverPrompt(
      state,
      tx * TILE_SIZE + 8,
      ty * TILE_SIZE + 8,
    );
    expect(prompt).toMatchObject({
      kind: 'chest',
      title: '地下宝箱',
      action: '[右键] 开启拾取',
      accent: '#fbbf24',
    });
  });

  it('detects a hovered StorageChest', () => {
    const state = makeState();
    const tx = 30;
    const ty = 25;
    placeTile(state, tx, ty, TileType.StorageChest);
    centerPlayerOn(state, tx * TILE_SIZE + 8, ty * TILE_SIZE + 8);

    const prompt = resolveWorldHoverPrompt(
      state,
      tx * TILE_SIZE + 8,
      ty * TILE_SIZE + 8,
    );
    expect(prompt).toMatchObject({
      kind: 'chest',
      title: '储物箱',
      action: '[右键] 打开储物箱',
      accent: '#f59e0b',
    });
  });

  it('detects both closed and open wooden doors', () => {
    for (const tile of [TileType.DoorClosed, TileType.DoorOpen]) {
      const state = makeState();
      const tx = 30;
      const ty = 25;
      placeTile(state, tx, ty, tile);
      centerPlayerOn(state, tx * TILE_SIZE + 8, ty * TILE_SIZE + 8);

      const prompt = resolveWorldHoverPrompt(
        state,
        tx * TILE_SIZE + 8,
        ty * TILE_SIZE + 8,
      );
      expect(prompt).toMatchObject({
        kind: 'door',
        title: '木门',
        action: '[右键] 开关木门',
        accent: '#d97706',
      });
    }
  });

  it('returns null when the interactable is far from the player', () => {
    const npc = makeNpc('nurse', 300, 300, '护士');
    const state = makeState({
      npcs: [npc],
      player: makePlayer({ x: 1000, y: 300 }),
    });
    expect(resolveWorldHoverPrompt(state, npc.x + 6, npc.y + 14)).toBeNull();
  });

  it('returns null when the player is dead', () => {
    const npc = makeNpc('nurse', 300, 300, '护士');
    const state = makeState({
      npcs: [npc],
      player: makePlayer({ dead: true }),
    });
    expect(resolveWorldHoverPrompt(state, npc.x + 6, npc.y + 14)).toBeNull();
  });

  it('respects priority order: NPC before shrine, pylon and tile', () => {
    const npc = makeNpc('guide', 480, 400, '向导');
    const state = makeState({ npcs: [npc] });
    state.world.skyIslands = [makeShrine({ shrineTx: 30, shrineTy: 25 })];
    state.pylons = [{ biome: 'forest', tx: 30, ty: 25, name: '森林晶塔' }];
    placeTile(state, 30, 25, TileType.ChestTile);
    centerPlayerOn(state, 488, 400);

    expect(resolveWorldHoverPrompt(state, 486, 414)?.kind).toBe('npc');
  });

  it('respects priority order: shrine before pylon', () => {
    const state = makeState();
    state.world.skyIslands = [makeShrine({ shrineTx: 30, shrineTy: 25 })];
    state.pylons = [{ biome: 'forest', tx: 30, ty: 25, name: '森林晶塔' }];
    const anchorX = 30 * TILE_SIZE + 8;
    const anchorY = 25 * TILE_SIZE + 8;
    centerPlayerOn(state, anchorX, anchorY);

    expect(resolveWorldHoverPrompt(state, anchorX, anchorY)?.kind).toBe('shrine');
    state.world.skyIslands = [];
    expect(resolveWorldHoverPrompt(state, anchorX, anchorY)?.kind).toBe('pylon');
  });
});
