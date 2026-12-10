import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE } from '../src/constants';
import type { GameState, PlayerState } from '../src/types';
import {
  createInitialDukeFishron,
  createInitialEmpressOfLight,
  createInitialGolem,
  createInitialQueenSlime,
} from '../src/systems/ExtraBossesSystem';
import { computeBossProgress, renderBossChecklistHtml } from '../src/ui/BossChecklist';

function makeMinimalGameState(): GameState {
  const player: PlayerState = {
    x: 320,
    y: 400,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 200,
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 320,
    spawnY: 400,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.18,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };

  return {
    world: {
      width: 32,
      height: 32,
      seed: 70,
      tiles: new Uint8Array(32 * 32),
      light: new Float32Array(32 * 32),
      surfaceHeights: new Int16Array(32),
    },
    player,
    drops: [],
    enemies: [],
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
    kingSlime: {
      active: false,
      name: '史莱姆王',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      baseRadius: 34,
      radius: 34,
      hp: 0,
      maxHp: 380,
      damage: 16,
      onGround: true,
      aiState: 'idle',
      aiTimer: 0,
      hopCount: 0,
      teleportTargetX: 0,
      teleportTargetY: 0,
      teleportAlpha: 1,
      squashX: 1,
      squashY: 1,
      invulnTimer: 0,
      lastSpawnThreshold: 1,
      defeated: false,
      defeatedCount: 0,
    },
    wormBoss: {
      active: false,
      name: '噬地巨虫',
      segments: [],
      damage: 20,
      aiTimer: 0,
      targetX: 0,
      targetY: 0,
      defeated: false,
      defeatedCount: 0,
    },
    skeletron: {
      active: false,
      name: '骷髅王',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 640,
      damage: 24,
      defense: 10,
      aiState: 'hover',
      aiTimer: 0,
      rotation: 0,
      invulnTimer: 0,
      hands: [
        {
          alive: false,
          side: -1,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 14,
          hp: 0,
          maxHp: 200,
          damage: 18,
          attackTimer: 0,
          slapping: false,
          invulnTimer: 0,
        },
        {
          alive: false,
          side: 1,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 14,
          hp: 0,
          maxHp: 200,
          damage: 18,
          attackTimer: 0,
          slapping: false,
          invulnTimer: 0,
        },
      ],
      defeated: false,
      defeatedCount: 0,
    },
    wallBoss: {
      active: false,
      name: '血肉之墙',
      x: 0,
      direction: 1,
      speed: 48,
      topY: 0,
      bottomY: 400,
      hp: 0,
      maxHp: 1200,
      damage: 28,
      laserTimer: 0,
      invulnTimer: 0,
      defeated: false,
      defeatedCount: 0,
    },
    twinsBoss: {
      active: false,
      name: '双子魔眼',
      retinazer: {
        id: 'retinazer',
        name: '激光眼',
        alive: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 28,
        hp: 0,
        maxHp: 900,
        damage: 30,
        phase: 1,
        aiState: 'hover',
        aiTimer: 0,
        shootTimer: 0,
        dashCount: 0,
        dashTargetX: 0,
        dashTargetY: 0,
        rotation: 0,
        invulnTimer: 0,
      },
      spazmatism: {
        id: 'spazmatism',
        name: '魔焰眼',
        alive: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 28,
        hp: 0,
        maxHp: 900,
        damage: 32,
        phase: 1,
        aiState: 'hover',
        aiTimer: 0,
        shootTimer: 0,
        dashCount: 0,
        dashTargetX: 0,
        dashTargetY: 0,
        rotation: 0,
        invulnTimer: 0,
      },
      defeated: false,
      defeatedCount: 0,
    },
    destroyerBoss: {
      active: false,
      name: '毁灭者',
      hp: 0,
      maxHp: 1600,
      damage: 36,
      invulnTimer: 0,
      aiTimer: 0,
      segments: [],
      probes: [],
      defeated: false,
      defeatedCount: 0,
    },
    skeletronPrime: {
      active: false,
      name: '机械骷髅王',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 32,
      hp: 0,
      maxHp: 1500,
      damage: 38,
      defense: 16,
      aiState: 'hover',
      aiTimer: 0,
      rotation: 0,
      invulnTimer: 0,
      limbs: [],
      defeated: false,
      defeatedCount: 0,
    },
    moonLord: {
      active: false,
      name: '月亮领主',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      coreExposed: false,
      rayState: 'idle',
      rayTimer: 0,
      rayAngle: 0,
      raySweepDir: 1,
      leftHand: {
        id: 'left_hand',
        name: '左手真眼',
        alive: false,
        open: false,
        openTimer: 0,
        x: 0,
        y: 0,
        radius: 24,
        hp: 0,
        maxHp: 900,
        shootTimer: 0,
        invulnTimer: 0,
      },
      rightHand: {
        id: 'right_hand',
        name: '右手真眼',
        alive: false,
        open: false,
        openTimer: 0,
        x: 0,
        y: 0,
        radius: 24,
        hp: 0,
        maxHp: 900,
        shootTimer: 0,
        invulnTimer: 0,
      },
      forehead: {
        id: 'forehead',
        name: '额头真眼',
        alive: false,
        open: false,
        openTimer: 0,
        x: 0,
        y: 0,
        radius: 26,
        hp: 0,
        maxHp: 1100,
        shootTimer: 0,
        invulnTimer: 0,
      },
      core: {
        id: 'core',
        name: '月神核心',
        alive: false,
        open: false,
        openTimer: 0,
        x: 0,
        y: 0,
        radius: 34,
        hp: 0,
        maxHp: 2000,
        shootTimer: 0,
        invulnTimer: 0,
      },
      defeated: false,
      defeatedCount: 0,
    },
    queenBee: {
      active: false,
      name: '蜂后',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 760,
      damage: 24,
      facing: 1,
      enraged: false,
      aiState: 'hover_bees',
      aiTimer: 0,
      chargeCount: 0,
      chargeDir: 1,
      shootTimer: 0,
      wingPhase: 0,
      invulnTimer: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    plantera: {
      active: false,
      name: '世纪之花',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 38,
      hp: 0,
      maxHp: 2600,
      damage: 36,
      phase: 1,
      aiTimer: 0,
      shootTimer: 0,
      thornTimer: 0,
      rotation: 0,
      jawOpen: 0,
      invulnTimer: 0,
      hooks: [],
      tentacles: [],
      defeated: false,
      defeatedCount: 0,
    },
    queenSlime: createInitialQueenSlime(),
    golem: createInitialGolem(),
    dukeFishron: createInitialDukeFishron(),
    empressOfLight: createInitialEmpressOfLight(),
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('Boss Checklist (15 Bosses progression panel)', () => {
  it('returns all 15 bosses in classic progression order at 0/15 (0%) with King Slime recommended first', () => {
    const state = makeMinimalGameState();
    const summary = computeBossProgress(state);

    expect(summary.total).toBe(15);
    expect(summary.defeated).toBe(0);
    expect(summary.percent).toBe(0);
    expect(summary.entries).toHaveLength(15);
    expect(summary.entries.map((e) => e.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ]);
    expect(summary.entries.map((e) => e.name)).toEqual([
      '史莱姆王',
      '暗夜之眼',
      '噬地巨虫',
      '蜂后',
      '骷髅王',
      '血肉之墙',
      '史莱姆皇后',
      '双子魔眼',
      '毁灭者',
      '机械骷髅王',
      '世纪之花',
      '石巨人',
      '猪龙鱼公爵',
      '光之女皇',
      '月亮领主',
    ]);
    expect(summary.entries.map((e) => e.stage)).toEqual([
      '肉前',
      '肉前',
      '肉前',
      '肉前',
      '肉前',
      '肉前',
      '机械三王',
      '机械三王',
      '机械三王',
      '机械三王',
      '终局',
      '终局',
      '终局',
      '终局',
      '终局',
    ]);
    expect(summary.nextRecommended?.name).toBe('史莱姆王');
    expect(summary.nextRecommended?.order).toBe(1);
    expect(summary.entries.every((e) => !e.defeated && e.defeatedCount === 0 && !e.active)).toBe(true);
  });

  it('advances defeated count, rounded percent, and nextRecommended as bosses are defeated', () => {
    const state = makeMinimalGameState();
    state.kingSlime!.defeated = true;
    state.kingSlime!.defeatedCount = 3;
    state.boss.defeated = true;
    state.boss.defeatedCount = 2;

    const firstPass = computeBossProgress(state);
    expect(firstPass.defeated).toBe(2);
    expect(firstPass.percent).toBe(Math.round((2 / 15) * 100)); // 13
    expect(firstPass.entries[0].defeated).toBe(true);
    expect(firstPass.entries[0].defeatedCount).toBe(3);
    expect(firstPass.entries[1].defeated).toBe(true);
    expect(firstPass.entries[1].defeatedCount).toBe(2);
    expect(firstPass.nextRecommended?.name).toBe('噬地巨虫');

    // Defeating a later boss out of order increases total defeated but still recommends first undefeated boss
    state.wallBoss!.defeated = true;
    state.wallBoss!.defeatedCount = 1;
    const secondPass = computeBossProgress(state);
    expect(secondPass.defeated).toBe(3);
    expect(secondPass.percent).toBe(20);
    expect(secondPass.nextRecommended?.name).toBe('噬地巨虫');

    // Defeating Eater of Worlds, Queen Bee, and Skeletron advances nextRecommended past Wall of Flesh to Queen Slime
    state.wormBoss!.defeated = true;
    state.wormBoss!.defeatedCount = 1;
    state.queenBee!.defeated = true;
    state.queenBee!.defeatedCount = 1;
    state.skeletron!.defeated = true;
    state.skeletron!.defeatedCount = 1;
    const thirdPass = computeBossProgress(state);
    expect(thirdPass.defeated).toBe(6);
    expect(thirdPass.percent).toBe(40);
    expect(thirdPass.nextRecommended?.name).toBe('史莱姆皇后');
  });

  it('returns 15/15 (100%) and nextRecommended === null once all 15 bosses are defeated', () => {
    const state = makeMinimalGameState();
    state.kingSlime!.defeated = true;
    state.kingSlime!.defeatedCount = 1;
    state.boss.defeated = true;
    state.boss.defeatedCount = 2;
    state.wormBoss!.defeated = true;
    state.wormBoss!.defeatedCount = 1;
    state.queenBee!.defeated = true;
    state.queenBee!.defeatedCount = 2;
    state.skeletron!.defeated = true;
    state.skeletron!.defeatedCount = 1;
    state.wallBoss!.defeated = true;
    state.wallBoss!.defeatedCount = 1;
    state.queenSlime!.defeated = true;
    state.queenSlime!.defeatedCount = 1;
    state.twinsBoss!.defeated = true;
    state.twinsBoss!.defeatedCount = 2;
    state.destroyerBoss!.defeated = true;
    state.destroyerBoss!.defeatedCount = 1;
    state.skeletronPrime!.defeated = true;
    state.skeletronPrime!.defeatedCount = 1;
    state.plantera!.defeated = true;
    state.plantera!.defeatedCount = 2;
    state.golem!.defeated = true;
    state.golem!.defeatedCount = 1;
    state.dukeFishron!.defeated = true;
    state.dukeFishron!.defeatedCount = 1;
    state.empressOfLight!.defeated = true;
    state.empressOfLight!.defeatedCount = 1;
    state.moonLord!.defeated = true;
    state.moonLord!.defeatedCount = 4;

    const summary = computeBossProgress(state);
    expect(summary.total).toBe(15);
    expect(summary.defeated).toBe(15);
    expect(summary.percent).toBe(100);
    expect(summary.nextRecommended).toBeNull();
    expect(summary.entries.every((e) => e.defeated)).toBe(true);
    expect(summary.entries[14].defeatedCount).toBe(4);
  });

  it('marks entry.active === true when the corresponding boss is currently active', () => {
    const state = makeMinimalGameState();
    state.twinsBoss!.active = true;
    state.moonLord!.active = true;
    state.queenSlime!.active = true;
    state.golem!.active = true;
    state.dukeFishron!.active = true;
    state.empressOfLight!.active = true;

    const summary = computeBossProgress(state);
    const twins = summary.entries.find((e) => e.name === '双子魔眼');
    const moonLord = summary.entries.find((e) => e.name === '月亮领主');
    const eye = summary.entries.find((e) => e.name === '暗夜之眼');
    const extraBossNames = ['史莱姆皇后', '石巨人', '猪龙鱼公爵', '光之女皇'];

    expect(twins?.active).toBe(true);
    expect(moonLord?.active).toBe(true);
    expect(eye?.active).toBe(false);
    for (const name of extraBossNames) {
      expect(summary.entries.find((e) => e.name === name)?.active).toBe(true);
    }
  });

  it('gracefully handles missing optional boss states on minimal or legacy GameState objects', () => {
    const state = makeMinimalGameState();
    delete state.kingSlime;
    delete state.wormBoss;
    delete state.queenBee;
    delete state.skeletron;
    delete state.wallBoss;
    delete state.twinsBoss;
    delete state.destroyerBoss;
    delete state.skeletronPrime;
    delete state.plantera;
    delete state.moonLord;
    delete state.queenSlime;
    delete state.golem;
    delete state.dukeFishron;
    delete state.empressOfLight;

    state.boss.defeated = true;
    state.boss.defeatedCount = 1;

    const summary = computeBossProgress(state);
    expect(summary.total).toBe(15);
    expect(summary.defeated).toBe(1);
    expect(summary.percent).toBe(7);
    expect(summary.nextRecommended?.name).toBe('史莱姆王');
  });

  it('renders checklist HTML containing all 15 boss names, progress percentage, summon hints, and loot summaries', () => {
    const state = makeMinimalGameState();
    state.kingSlime!.defeated = true;
    state.kingSlime!.defeatedCount = 2;
    state.boss.active = true;

    const html = renderBossChecklistHtml(state);

    for (const bossName of [
      '史莱姆王',
      '暗夜之眼',
      '噬地巨虫',
      '蜂后',
      '骷髅王',
      '血肉之墙',
      '史莱姆皇后',
      '双子魔眼',
      '毁灭者',
      '机械骷髅王',
      '世纪之花',
      '石巨人',
      '猪龙鱼公爵',
      '光之女皇',
      '月亮领主',
    ]) {
      expect(html).toContain(bossName);
    }

    expect(html).toContain('已征服 1 / 15 · 7%');
    expect(html).toContain('width:7%');
    expect(html).toContain('凝胶皇冠');
    expect(html).toContain('憎恶之蜂');
    expect(html).toContain('明胶水晶');
    expect(html).toContain('丛林蜥蜴电池');
    expect(html).toContain('松露虫');
    expect(html).toContain('七彩草蛉');
    expect(html).toContain('世纪之花球茎');
    expect(html).toContain('天界符');
    expect(html).toContain('已征服 ×2');
    expect(html).toContain('战斗中');
    expect(html).toContain('待挑战');
    expect(html).toContain('下一目标');
  });

  it('renders the 100% completion banner in HTML when all 15 bosses are defeated', () => {
    const state = makeMinimalGameState();
    state.kingSlime!.defeated = true;
    state.boss.defeated = true;
    state.wormBoss!.defeated = true;
    state.queenBee!.defeated = true;
    state.skeletron!.defeated = true;
    state.wallBoss!.defeated = true;
    state.queenSlime!.defeated = true;
    state.twinsBoss!.defeated = true;
    state.destroyerBoss!.defeated = true;
    state.skeletronPrime!.defeated = true;
    state.plantera!.defeated = true;
    state.golem!.defeated = true;
    state.dukeFishron!.defeated = true;
    state.empressOfLight!.defeated = true;
    state.moonLord!.defeated = true;

    const html = renderBossChecklistHtml(state);
    expect(html).toContain('已征服 15 / 15 · 100%');
    expect(html).toContain('全图鉴制霸');
    expect(html).not.toContain('待挑战');
  });
});
