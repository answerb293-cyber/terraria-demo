import {
  GRAVITY,
  MAX_FALL_SPEED,
  TILE_DEFS,
  TILE_SIZE,
} from '../constants';
import { moveWithCollision, type PhysicsBody } from '../physics/Collision';
import { TileType, WallType } from '../types';
import type {
  BombEntity,
  EnemyEntity,
  GameState,
  ItemId,
  NpcEntity,
  NpcKind,
  PlayerState,
  ProjectileEntity,
  WorldData,
} from '../types';
import { getTile, setTile } from '../world/WorldGen';
import { damageBoss } from './BossSystem';
import {
  checkNpcPersonalCondition,
  diagnoseHousingAt,
  findVacantHouse,
  isValidHouseAt,
} from './HousingSystem';
import type { CombatCallbacks } from './CombatSystem';
import { removeItem } from './InventorySystem';
import { damageWormSegment } from './WormBossSystem';
import { summonSkeletron } from './SkeletronSystem';
import {
  buyAnyNpcShopOffer,
  interactWithExtraNpc,
  updateExtraNpcArrivals,
} from './TownNpcExtras';
import {
  interactWithRosterNpc,
  updateRosterNpcArrivals,
  updateRosterNpcCombat,
} from './TownNpcRoster';
import { updateAllNpcDefenseAndRoutine } from './NpcHappinessAndAiSystem';
import { markPlayerWall } from './BuildingDepthSystem';

const NPC_WIDTH = 12;
const NPC_HEIGHT = 28;
const NPC_SPEED = 36;
const NPC_HOME_RANGE = 72;
const OLD_MAN_HOME_RANGE = 64;
const NPC_INTERACT_PADDING = 14;

const GUIDE_RANGE = 240;
const GUIDE_ARROW_SPEED = 380;
const GUIDE_ARROW_DAMAGE = 10;
const GUIDE_ATTACK_COOLDOWN = 1.4;

const BOMB_FUSE = 1.8;
const BOMB_RADIUS = 3;
const BOMB_THROW_SPEED = 260;
const BOMB_USE_COOLDOWN = 0.45;
const BOMB_SIZE = 8;
const BOMB_BLAST_RANGE = 68;
const BOMB_DAMAGE = 65;
const BOMB_GROUND_FRICTION = 9;
const BOMB_DROP_CHANCE = 0.65;

// Housing diagnosis for the merchant is helpful exactly once per game state.
const merchantHousingDiagnosed = new WeakSet<GameState>();

export const GUIDE_DIALOGUES: string[] = [
  '先用木材搭一间有木墙、木门和火把的安全屋，攒够 50 金币后商人就会入住你的安全屋。',
  '带上镐子向下挖矿，收集铜、铁与石头，再回到工作台旁打造更好的武器、护甲和镐子。',
  '向东一直走就是腐化之地，用铜镐以上的镐子挖黑檀石与魔矿，但要小心噬魂怪的围攻。',
  '挖穿灰烬层进入地狱前，记得先向商人购买黑曜石护符，否则岩浆会把你烧成灰。',
  '击败骷髅王后在地狱使用向导巫毒娃娃召唤血肉之墙，先备齐熔岩装备再迎接终局之战！',
  '随时按 E 打开背包与合成、L 查看图鉴、P 使用晶塔传送、K 检测合格房屋；H 一键喝红、J 一键喝蓝、B 一键全 Buff，按住 Shift 自动切火把/镐子，铁轨上按 R 乘矿车，双击 A/D 发动克苏鲁护盾冲刺！点击下方【操作与快捷键】查看完整手册。',
  '水下越深光线越暗，带上火把或发光武器潜入水潭，就能照亮水底秘密！',
];

/** Read-only view of the Guide's rotating advice for UI and tests. */
export function getGuideDialogues(): readonly string[] {
  return GUIDE_DIALOGUES;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function ensureWalls(world: WorldData): Uint8Array {
  if (!world.walls) {
    world.walls = new Uint8Array(world.width * world.height);
  }
  return world.walls;
}

export function getWall(world: WorldData, tx: number, ty: number): WallType {
  const walls = ensureWalls(world);
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return WallType.None;
  }
  return walls[ty * world.width + tx] as WallType;
}

export function setWall(
  world: WorldData,
  tx: number,
  ty: number,
  wall: WallType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  ensureWalls(world)[ty * world.width + tx] = wall;
  markPlayerWall(world, tx, ty, wall === WallType.WoodWall);
}

export function createInitialNpcs(
  world: WorldData,
  spawnX: number,
  spawnY: number,
): NpcEntity[] {
  const x = clamp(
    spawnX + 32,
    0,
    Math.max(0, world.width * TILE_SIZE - NPC_WIDTH),
  );
  const npcs: NpcEntity[] = [
    {
      id: 1,
      kind: 'guide',
      name: '向导',
      x,
      y: spawnY,
      vx: 0,
      vy: 0,
      width: NPC_WIDTH,
      height: NPC_HEIGHT,
      facing: 1,
      onGround: false,
      homeX: x,
      homeY: spawnY,
      aiTimer: 1.5,
      attackCooldown: 0,
      dialogueIndex: 0,
    },
  ];

  const entranceX = world.dungeonEntranceX;
  if (entranceX !== undefined) {
    const entranceY =
      world.dungeonEntranceY ??
      world.surfaceHeights[entranceX] ??
      Math.floor(spawnY / TILE_SIZE);
    // The old man stands two tiles left of the dungeon entrance: that is the
    // continuous solid floor of the surface hall, away from the descent shaft.
    const oldManX = clamp(
      (entranceX - 2) * TILE_SIZE + (TILE_SIZE - NPC_WIDTH) / 2,
      0,
      Math.max(0, world.width * TILE_SIZE - NPC_WIDTH),
    );
    const oldManY = entranceY * TILE_SIZE - NPC_HEIGHT;
    npcs.push({
      id: 2,
      kind: 'old_man',
      name: '老人',
      x: oldManX,
      y: oldManY,
      vx: 0,
      vy: 0,
      width: NPC_WIDTH,
      height: NPC_HEIGHT,
      facing: -1,
      onGround: false,
      homeX: oldManX,
      homeY: oldManY,
      aiTimer: 2.4,
      attackCooldown: 0,
      dialogueIndex: 0,
    });
  }

  return npcs;
}

function hasSolidRoof(world: WorldData, tx: number, ty: number): boolean {
  for (let offset = 1; offset <= 12; offset += 1) {
    const def = TILE_DEFS[getTile(world, tx, ty - offset)];
    if (def.solid || def.platform) {
      return true;
    }
  }
  return false;
}

function isSafeHouseAt(world: WorldData, tx: number, ty: number): boolean {
  // Housing rules live in one place so Campfire and DungeonWall housing
  // qualify here exactly as they do for the H-key housing summary.
  return isValidHouseAt(world, tx, ty);
}

function diagnoseHouseNear(
  world: WorldData,
  player: PlayerState,
): string | null {
  const centerTx = Math.floor((player.x + player.width / 2) / TILE_SIZE);
  const centerTy = Math.floor((player.y + player.height / 2) / TILE_SIZE);
  let bestBench: { tx: number; ty: number; distSq: number } | null = null;
  for (let ty = Math.max(0, centerTy - 25); ty <= Math.min(world.height - 1, centerTy + 25); ty += 1) {
    for (let tx = Math.max(0, centerTx - 50); tx <= Math.min(world.width - 1, centerTx + 50); tx += 1) {
      if (getTile(world, tx, ty) === TileType.Workbench) {
        const d = (tx - centerTx) ** 2 + (ty - centerTy) ** 2;
        if (!bestBench || d < bestBench.distSq) {
          bestBench = { tx, ty, distSq: d };
        }
      }
    }
  }
  if (!bestBench) {
    return '商人入住诊断：附近没有找到【工作台】，请先在屋内放一个工作台！';
  }
  const missing: string[] = [];
  if (!hasSolidRoof(world, bestBench.tx, bestBench.ty)) {
    missing.push('工作台正上方缺少屋顶');
  }
  let hasTorch = false;
  let hasDoor = false;
  let woodWalls = 0;
  for (let wy = bestBench.ty - 10; wy <= bestBench.ty + 10; wy += 1) {
    for (let wx = bestBench.tx - 10; wx <= bestBench.tx + 10; wx += 1) {
      if (getWall(world, wx, wy) === WallType.WoodWall) woodWalls += 1;
      const t = getTile(world, wx, wy);
      if (t === TileType.Torch) hasTorch = true;
      if (t === TileType.DoorClosed || t === TileType.DoorOpen) hasDoor = true;
    }
  }
  if (!hasTorch) missing.push('缺少火把');
  if (!hasDoor) missing.push('缺少木门');
  if (woodWalls < 12) missing.push(`背景木墙不足（当前 ${woodWalls}/12 格）`);
  const coins = player.coins ?? 0;
  if (coins < 50) missing.push(`金币不足（当前 ${coins}/50）`);
  if (missing.length === 0) {
    return '安全屋已达标，商人马上就会入住！';
  }
  return `商人入住诊断：${missing.join('、')}。`;
}

export function findValidHouseNear(
  world: WorldData,
  centerTx: number,
  centerTy: number,
): { x: number; y: number } | null {
  const minTx = Math.max(0, centerTx - 40);
  const maxTx = Math.min(world.width - 1, centerTx + 40);
  const minTy = Math.max(0, centerTy - 20);
  const maxTy = Math.min(world.height - 1, centerTy + 20);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (getTile(world, tx, ty) !== TileType.Workbench) {
        continue;
      }
      if (!isSafeHouseAt(world, tx, ty)) {
        continue;
      }
      return { x: tx * TILE_SIZE, y: (ty - 1) * TILE_SIZE };
    }
  }

  return null;
}

export function updateDoors(
  state: GameState,
  callbacks?: { onDoorOpen?: () => void; onDoorClose?: () => void },
): void {
  const player = state.player;
  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  const centerTx = Math.floor(centerX / TILE_SIZE);
  const centerTy = Math.floor(centerY / TILE_SIZE);

  for (let ty = centerTy - 5; ty <= centerTy + 5; ty += 1) {
    for (let tx = centerTx - 5; tx <= centerTx + 5; tx += 1) {
      const tile = getTile(state.world, tx, ty);
      if (tile !== TileType.DoorClosed && tile !== TileType.DoorOpen) {
        continue;
      }

      const doorCenterX = tx * TILE_SIZE + TILE_SIZE / 2;
      const doorCenterY = ty * TILE_SIZE + TILE_SIZE / 2;
      const distSq = distanceSquared(
        centerX,
        centerY,
        doorCenterX,
        doorCenterY,
      );

      if (tile === TileType.DoorClosed && distSq < 32 * 32) {
        setTile(state.world, tx, ty, TileType.DoorOpen);
        callbacks?.onDoorOpen?.();
      } else if (tile === TileType.DoorOpen && distSq > 48 * 48) {
        setTile(state.world, tx, ty, TileType.DoorClosed);
        callbacks?.onDoorClose?.();
      }
    }
  }
}

function findNearestEnemy(
  state: GameState,
  x: number,
  y: number,
  range: number,
): EnemyEntity | null {
  let nearest: EnemyEntity | null = null;
  let nearestDistSq = range * range;

  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      continue;
    }
    const enemyX = enemy.x + enemy.width / 2;
    const enemyY = enemy.y + enemy.height / 2;
    const distSq = distanceSquared(x, y, enemyX, enemyY);
    if (distSq <= nearestDistSq) {
      nearest = enemy;
      nearestDistSq = distSq;
    }
  }

  return nearest;
}

function guideShootAt(state: GameState, npc: NpcEntity, enemy: EnemyEntity): void {
  const originX = npc.x + npc.width / 2;
  const originY = npc.y + npc.height / 2;
  const targetX = enemy.x + enemy.width / 2;
  const targetY = enemy.y + enemy.height / 2;
  let dx = targetX - originX;
  let dy = targetY - originY;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = npc.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy) || 1;

  const arrow: ProjectileEntity = {
    id: state.nextEntityId,
    x: originX,
    y: originY,
    vx: (dx / distance) * GUIDE_ARROW_SPEED,
    vy: (dy / distance) * GUIDE_ARROW_SPEED,
    damage: GUIDE_ARROW_DAMAGE,
    fromPlayer: true,
    life: 3,
    kind: 'arrow',
    color: '#fde047',
  };
  state.nextEntityId += 1;
  state.projectiles.push(arrow);
  npc.attackCooldown = GUIDE_ATTACK_COOLDOWN;
}

function updateNpcMovement(
  state: GameState,
  npc: NpcEntity,
  dt: number,
): void {
  npc.aiTimer -= dt;
  if (npc.aiTimer <= 0) {
    npc.facing = npc.facing === 1 ? -1 : 1;
    npc.aiTimer = 1.2 + Math.random() * 1.8;
  }

  // The old man is anchored to the solid surface hall and never strolls far
  // enough right to reach the dungeon descent shaft.
  const homeRange =
    npc.kind === 'old_man' ? OLD_MAN_HOME_RANGE : NPC_HOME_RANGE;

  if (npc.x <= npc.homeX - homeRange && npc.facing === -1) {
    npc.facing = 1;
  } else if (npc.x >= npc.homeX + homeRange && npc.facing === 1) {
    npc.facing = -1;
  }

  npc.vx = npc.facing * NPC_SPEED;
  npc.vy = Math.min(MAX_FALL_SPEED, npc.vy + GRAVITY * dt);

  const beforeX = npc.x;
  moveWithCollision(state.world, npc, dt);

  // Hard clamp as a safety net: the old man may never leave the solid hall.
  if (npc.kind === 'old_man') {
    npc.x = Math.max(
      npc.homeX - OLD_MAN_HOME_RANGE,
      Math.min(npc.homeX + OLD_MAN_HOME_RANGE, npc.x),
    );
  }

  // Bumping into a wall or ledge flips the stroll direction next frame.
  if (dt > 0 && npc.onGround && Math.abs(npc.x - beforeX) < 0.01) {
    npc.facing = npc.facing === 1 ? -1 : 1;
  }
}

export function updateNpcs(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): void {
  if (!state.npcs) {
    state.npcs = [];
  }
  const npcs = state.npcs;
  const player = state.player;

  if (
    !npcs.some((npc) => npc.kind === 'merchant') &&
    checkNpcPersonalCondition(state, 'merchant')
  ) {
    const house = findVacantHouse(state);
    if (house !== null) {
      const merchant: NpcEntity = {
        id: state.nextEntityId,
        kind: 'merchant',
        name: '商人',
        x: house.x,
        y: house.y,
        vx: 0,
        vy: 0,
        width: NPC_WIDTH,
        height: NPC_HEIGHT,
        facing: -1,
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
      npcs.push(merchant);
      callbacks?.onStatusMessage?.(
        '商人已入住你的安全屋！点击他可购买炸弹、护符与巫毒娃娃',
      );
    } else if (
      (player.coins ?? 0) >= 50 &&
      !merchantHousingDiagnosed.has(state)
    ) {
      merchantHousingDiagnosed.add(state);
      const diagnosis = diagnoseHousingAt(state);
      callbacks?.onStatusMessage?.(diagnosis.message);
    }
  }

  updateExtraNpcArrivals(state, callbacks);
  updateRosterNpcArrivals(state, callbacks);
  updateAllNpcDefenseAndRoutine(state, dt, callbacks);

  for (const npc of npcs) {
    updateNpcMovement(state, npc, dt);
    updateRosterNpcCombat(state, npc, dt);

    if (npc.kind !== 'guide') {
      continue;
    }

    npc.attackCooldown -= dt;
    if (npc.attackCooldown > 0) {
      continue;
    }

    const centerX = npc.x + npc.width / 2;
    const centerY = npc.y + npc.height / 2;
    const target = findNearestEnemy(state, centerX, centerY, GUIDE_RANGE);
    if (target) {
      guideShootAt(state, npc, target);
    }
  }
}

export function interactWithNpc(
  state: GameState,
  worldX: number,
  worldY: number,
  callbacks?: CombatCallbacks,
): { kind: NpcKind; npc: NpcEntity } | null {
  if (!state.npcs) {
    return null;
  }

  for (const npc of state.npcs) {
    if (
      worldX < npc.x - NPC_INTERACT_PADDING ||
      worldX > npc.x + npc.width + NPC_INTERACT_PADDING ||
      worldY < npc.y - NPC_INTERACT_PADDING ||
      worldY > npc.y + npc.height + NPC_INTERACT_PADDING
    ) {
      continue;
    }

    if (npc.kind === 'old_man') {
      if (state.skeletron?.defeated) {
        state.activeDialogue = {
          npcName: '老人',
          text: '谢谢你，冒险者！诅咒已经解除，地牢中的宝藏都属于你了。',
        };
      } else if (state.time.dayTime < 0.6) {
        state.activeDialogue = {
          npcName: '老人',
          text: '我被古老的诅咒困在这座地牢前…夜晚再来找我，帮我击败骷髅王吧！',
        };
      } else {
        state.activeDialogue = null;
        summonSkeletron(state, callbacks, { consumeItem: false });
      }
      return { kind: 'old_man', npc };
    }

    if (npc.kind === 'guide') {
      const hasMerchant = state.npcs.some((entry) => entry.kind === 'merchant');
      const idx = npc.dialogueIndex % GUIDE_DIALOGUES.length;
      const diag = !hasMerchant && idx === 0 ? diagnoseHouseNear(state.world, state.player) : null;
      const text = diag ?? GUIDE_DIALOGUES[idx];
      npc.dialogueIndex =
        (npc.dialogueIndex + 1) % GUIDE_DIALOGUES.length;
      state.activeDialogue = { npcName: '向导', text };
      return { kind: 'guide', npc };
    }

    if (interactWithExtraNpc(state, npc, callbacks)) {
      return { kind: npc.kind, npc };
    }

    if (interactWithRosterNpc(state, npc, callbacks)) {
      return { kind: npc.kind, npc };
    }

    state.activeShopNpc = 'merchant';
    state.shopOpen = true;
    state.inventoryOpen = false;
    state.activeDialogue = null;
    return { kind: 'merchant', npc };
  }

  return null;
}

export function buyShopOffer(
  state: GameState,
  offerId: string,
): { ok: boolean; message: string } {
  return buyAnyNpcShopOffer(state, offerId);
}

export function throwBomb(
  state: GameState,
  targetWorldX: number,
  targetWorldY: number,
  callbacks?: CombatCallbacks,
): boolean {
  const player = state.player;
  if (player.dead || player.useCooldown > 0) {
    return false;
  }
  if (!removeItem(player, 'bomb', 1)) {
    callbacks?.onStatusMessage?.('炸弹不足，请向商人购买');
    return false;
  }

  const centerX = player.x + player.width / 2;
  const centerY = player.y + player.height / 2;
  let dx = targetWorldX - centerX;
  let dy = targetWorldY - centerY;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    dx = player.facing;
    dy = 0;
  }
  const distance = Math.hypot(dx, dy) || 1;

  if (!state.bombs) {
    state.bombs = [];
  }
  const bomb: BombEntity = {
    id: state.nextEntityId,
    x: centerX,
    y: centerY,
    vx: (dx / distance) * BOMB_THROW_SPEED,
    vy: (dy / distance) * BOMB_THROW_SPEED,
    fuse: BOMB_FUSE,
    radius: BOMB_RADIUS,
  };
  state.nextEntityId += 1;
  state.bombs.push(bomb);

  if (Math.abs(dx) > 0.01) {
    player.facing = dx < 0 ? -1 : 1;
  }
  player.useCooldown = BOMB_USE_COOLDOWN;
  callbacks?.onSwing?.();
  return true;
}

function spawnBombLoot(
  state: GameState,
  x: number,
  y: number,
  itemId: ItemId,
  count: number,
  callbacks?: CombatCallbacks,
): void {
  if (callbacks?.onDropItem) {
    callbacks.onDropItem(x, y, itemId, count);
    return;
  }

  state.drops.push({
    id: state.nextEntityId,
    x,
    y,
    vx: (Math.random() - 0.5) * 90,
    vy: -60 - Math.random() * 60,
    itemId,
    count,
    pickupDelay: 0.35,
    life: 120,
  });
  state.nextEntityId += 1;
  if (state.drops.length > 220) {
    state.drops.splice(0, state.drops.length - 220);
  }
}

function damageBombTargets(
  state: GameState,
  bomb: BombEntity,
  callbacks?: CombatCallbacks,
): void {
  const maxDistSq = BOMB_BLAST_RANGE * BOMB_BLAST_RANGE;

  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    const enemyX = enemy.x + enemy.width / 2;
    const enemyY = enemy.y + enemy.height / 2;
    if (distanceSquared(bomb.x, bomb.y, enemyX, enemyY) > maxDistSq) {
      continue;
    }

    enemy.hp = Math.max(0, enemy.hp - BOMB_DAMAGE);
    enemy.invulnTimer = Math.max(enemy.invulnTimer, 0.22);
    if (enemy.hp <= 0) {
      state.enemies.splice(index, 1);
    }
  }

  const boss = state.boss;
  if (
    boss.active &&
    distanceSquared(bomb.x, bomb.y, boss.x, boss.y) <= maxDistSq
  ) {
    damageBoss(state, BOMB_DAMAGE, callbacks);
  }

  const worm = state.wormBoss;
  if (worm?.active) {
    for (let index = worm.segments.length - 1; index >= 0; index -= 1) {
      const segment = worm.segments[index];
      if (
        distanceSquared(bomb.x, bomb.y, segment.x, segment.y) > maxDistSq
      ) {
        continue;
      }
      damageWormSegment(state, index, BOMB_DAMAGE, callbacks);
    }
  }
}

function explodeBomb(
  state: GameState,
  bomb: BombEntity,
  callbacks?: CombatCallbacks,
): void {
  const centerTx = Math.floor(bomb.x / TILE_SIZE);
  const centerTy = Math.floor(bomb.y / TILE_SIZE);
  const radius = Math.max(0, Math.floor(bomb.radius));

  for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
    for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
      if (offsetX * offsetX + offsetY * offsetY > radius * radius) {
        continue;
      }

      const tx = centerTx + offsetX;
      const ty = centerTy + offsetY;
      if (
        tx < 0 ||
        ty < 0 ||
        tx >= state.world.width ||
        ty >= state.world.height
      ) {
        continue;
      }
      const tile = getTile(state.world, tx, ty);
      if (
        tile === TileType.Air ||
        tile === TileType.LavaTile ||
        tile === TileType.ChestTile
      ) {
        continue;
      }

      const def = TILE_DEFS[tile];
      if (def.minPickaxePower > 2.5) {
        continue;
      }

      setTile(state.world, tx, ty, TileType.Air);
      if (def.dropItem && Math.random() < BOMB_DROP_CHANCE) {
        spawnBombLoot(
          state,
          tx * TILE_SIZE + TILE_SIZE / 2,
          ty * TILE_SIZE + TILE_SIZE / 2,
          def.dropItem,
          Math.max(1, def.minDrop ?? 1),
          callbacks,
        );
      }
    }
  }

  damageBombTargets(state, bomb, callbacks);

  callbacks?.onScreenShake?.(0.35, 6);
  callbacks?.onSpawnParticle?.(bomb.x, bomb.y, '#f97316', 24);
  callbacks?.onBossRoar?.();
  callbacks?.onHit?.();
}

export function updateBombs(
  state: GameState,
  dt: number,
  callbacks?: CombatCallbacks,
): boolean {
  const bombs = state.bombs;
  if (!bombs || bombs.length === 0) {
    return false;
  }

  let exploded = false;

  for (let index = bombs.length - 1; index >= 0; index -= 1) {
    const bomb = bombs[index];
    bomb.vy = Math.min(MAX_FALL_SPEED, bomb.vy + GRAVITY * dt);

    const body: PhysicsBody = {
      x: bomb.x - BOMB_SIZE / 2,
      y: bomb.y - BOMB_SIZE / 2,
      vx: bomb.vx,
      vy: bomb.vy,
      width: BOMB_SIZE,
      height: BOMB_SIZE,
      onGround: false,
    };
    moveWithCollision(state.world, body, dt);
    bomb.x = body.x + BOMB_SIZE / 2;
    bomb.y = body.y + BOMB_SIZE / 2;
    bomb.vx = body.vx;
    bomb.vy = body.vy;

    if (body.onGround) {
      bomb.vx *= Math.max(0, 1 - BOMB_GROUND_FRICTION * dt);
      if (Math.abs(bomb.vx) < 2) {
        bomb.vx = 0;
      }
    }

    bomb.fuse -= dt;
    if (bomb.fuse <= 0) {
      explodeBomb(state, bomb, callbacks);
      bombs.splice(index, 1);
      exploded = true;
    }
  }

  return exploded;
}
