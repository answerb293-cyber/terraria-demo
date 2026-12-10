import { GRAVITY, MAX_FALL_SPEED, TILE_DEFS, TILE_SIZE } from '../constants';
import { moveWithCollision } from '../physics/Collision';
import {
  TileSlope,
  TileType,
  type GameState,
  type RollingBoulderEntity,
  type TrapLinkData,
  type WorldData,
} from '../types';
import { damagePlayer, type CombatCallbacks } from './CombatSystem';

export interface TrapCallbacks {
  onMarkTileDirty?: (tx: number, ty: number) => void;
  onTileMutated?: (tx: number, ty: number) => void;
  onCameraShake?: (duration: number, intensity: number) => void;
  onPlayHit?: () => void;
  onPlayBreak?: () => void;
  onPlayBow?: () => void;
  onStatusMessage?: (msg: string) => void;
  onFloatingText?: (x: number, y: number, text: string, color: string) => void;
  onPlayerHurt?: () => void;
}

const EXPLOSION_RADIUS_TILES = 3.4;
const EXPLOSION_PLAYER_RADIUS_PX = 68;
const EXPLOSION_ENEMY_RADIUS_PX = 84;
const EXPLOSION_PLAYER_DAMAGE = 75;
const EXPLOSION_ENEMY_DAMAGE = 120;
const BOULDER_PLAYER_DAMAGE = 65;
const BOULDER_ENEMY_DAMAGE = 90;
const BOULDER_LIFETIME = 8.5;
const BOULDER_INITIAL_SPEED = 135;
const BOULDER_INITIAL_VY = 30;
const BOULDER_RADIUS = 11;
const BOULDER_MAX_HORIZONTAL_SPEED = 280;
const BOULDER_ACCELERATION = 55;
const DART_DAMAGE = 32;
const DART_SPEED = 390;
const DART_LIFETIME = 2.2;
const CUSTOM_TRAP_SCAN_RADIUS = 8;

const EXPLOSION_PROTECTED_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.ChestTile,
  TileType.StorageChest,
  TileType.DungeonBrick,
  TileType.ObsidianBrick,
  TileType.LavaTile,
  TileType.WaterTile,
]);

/** Per-world cooldowns for player-built plates that are not TrapLinkData. */
const customPlateCooldowns = new WeakMap<WorldData, Map<string, number>>();

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return ty < 0 ? TileType.Air : TileType.Stone;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function setTileAt(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function clearSlope(world: WorldData, tx: number, ty: number): void {
  if (!world.tileSlopes) {
    return;
  }
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) {
    return;
  }
  world.tileSlopes[ty * world.width + tx] = TileSlope.Full;
}

function markTileMutated(
  callbacks: TrapCallbacks | undefined,
  tx: number,
  ty: number,
): void {
  callbacks?.onMarkTileDirty?.(tx, ty);
  callbacks?.onTileMutated?.(tx, ty);
}

function clearTile(
  world: WorldData,
  tx: number,
  ty: number,
  callbacks?: TrapCallbacks,
): void {
  setTileAt(world, tx, ty, TileType.Air);
  clearSlope(world, tx, ty);
  markTileMutated(callbacks, tx, ty);
}

function spawnBurstParticles(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
): void {
  const particles = state.particles;
  if (!particles) {
    return;
  }
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 30 + Math.random() * 150;
    const life = 0.35 + Math.random() * 0.55;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      color,
      size: 1.5 + Math.random() * 2,
      life,
      maxLife: life,
      gravity: 320,
      drag: 0.6,
    });
  }
}

function toCombatCallbacks(
  state: GameState,
  callbacks: TrapCallbacks | undefined,
): CombatCallbacks {
  return {
    onHurt: callbacks?.onPlayerHurt,
    onSpawnParticle: (x, y, color, count) => {
      spawnBurstParticles(state, x, y, color, count);
    },
    onFloatingText: callbacks?.onFloatingText,
    onStatusMessage: callbacks?.onStatusMessage,
  };
}

function spawnDartProjectile(
  state: GameState,
  tx: number,
  ty: number,
  facing: 1 | -1,
): void {
  state.projectiles.push({
    id: state.nextEntityId,
    x: facing > 0 ? (tx + 1) * TILE_SIZE + 2 : tx * TILE_SIZE - 2,
    y: (ty + 0.5) * TILE_SIZE,
    vx: facing * DART_SPEED,
    vy: 0,
    damage: DART_DAMAGE,
    fromPlayer: false,
    life: DART_LIFETIME,
    kind: 'poison_dart',
    color: '#22c55e',
  });
  state.nextEntityId += 1;
}

function directionTowardPlayer(state: GameState, targetTx: number): 1 | -1 {
  const targetCenterX = (targetTx + 0.5) * TILE_SIZE;
  const playerCenterX = state.player.x + state.player.width / 2;
  return playerCenterX < targetCenterX ? -1 : 1;
}

function plateUnderBody(
  plateTx: number,
  plateTy: number,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  const plateLeft = plateTx * TILE_SIZE;
  const plateRight = plateLeft + TILE_SIZE;
  if (x + width <= plateLeft || x >= plateRight) {
    return false;
  }
  const plateTop = plateTy * TILE_SIZE;
  const footY = y + height;
  return footY >= plateTop - 4 && footY <= plateTop + TILE_SIZE + 2;
}

function collectPlatesUnderBody(
  world: WorldData,
  x: number,
  y: number,
  width: number,
  height: number,
  plates: Map<string, { tx: number; ty: number }>,
): void {
  const minTx = Math.floor(x / TILE_SIZE) - 1;
  const maxTx = Math.floor((x + width - 1) / TILE_SIZE) + 1;
  const minTy = Math.floor((y + height - 1) / TILE_SIZE) - 2;
  const maxTy = Math.floor((y + height + 2) / TILE_SIZE);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tileAt(world, tx, ty) !== TileType.PressurePlate) {
        continue;
      }
      if (!plateUnderBody(tx, ty, x, y, width, height)) {
        continue;
      }
      plates.set(`${tx},${ty}`, { tx, ty });
    }
  }
}

function getCustomCooldowns(world: WorldData): Map<string, number> {
  let cooldowns = customPlateCooldowns.get(world);
  if (!cooldowns) {
    cooldowns = new Map<string, number>();
    customPlateCooldowns.set(world, cooldowns);
  }
  return cooldowns;
}

interface NearbyTrapTarget {
  tx: number;
  ty: number;
  kind: 'explosives' | 'boulder' | 'dart';
}

function findNearbyTrapTarget(
  world: WorldData,
  plateTx: number,
  plateTy: number,
): NearbyTrapTarget | null {
  let best: NearbyTrapTarget | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let dy = -CUSTOM_TRAP_SCAN_RADIUS; dy <= CUSTOM_TRAP_SCAN_RADIUS; dy += 1) {
    for (let dx = -CUSTOM_TRAP_SCAN_RADIUS; dx <= CUSTOM_TRAP_SCAN_RADIUS; dx += 1) {
      if (dx === 0 && dy === 0) {
        continue;
      }
      const distance = dx * dx + dy * dy;
      if (distance > CUSTOM_TRAP_SCAN_RADIUS * CUSTOM_TRAP_SCAN_RADIUS) {
        continue;
      }
      const tx = plateTx + dx;
      const ty = plateTy + dy;
      const tile = tileAt(world, tx, ty);
      let kind: NearbyTrapTarget['kind'] | null = null;
      if (tile === TileType.Explosives) {
        kind = 'explosives';
      } else if (tile === TileType.BoulderBlock) {
        kind = 'boulder';
      } else if (tile === TileType.DartTrap) {
        kind = 'dart';
      }
      if (!kind) {
        continue;
      }
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { tx, ty, kind };
      }
    }
  }
  return best;
}

/**
 * Releases a suspended BoulderBlock as a rolling boulder entity.
 */
export function spawnRollingBoulder(
  state: GameState,
  tx: number,
  ty: number,
  initialDir: 1 | -1 = 1,
  callbacks?: TrapCallbacks,
): RollingBoulderEntity {
  if (tileAt(state.world, tx, ty) === TileType.BoulderBlock) {
    clearTile(state.world, tx, ty, callbacks);
  }

  const boulder: RollingBoulderEntity = {
    id: state.nextEntityId,
    x: (tx + 0.5) * TILE_SIZE,
    y: (ty + 0.5) * TILE_SIZE,
    vx: initialDir * BOULDER_INITIAL_SPEED,
    vy: BOULDER_INITIAL_VY,
    radius: BOULDER_RADIUS,
    rotation: 0,
    life: BOULDER_LIFETIME,
    bounces: 0,
  };
  state.nextEntityId += 1;

  if (!state.rollingBoulders) {
    state.rollingBoulders = [];
  }
  state.rollingBoulders.push(boulder);
  return boulder;
}

/**
 * Detonates the Explosives tile at (tx, ty) with a 3.4-tile crater and a
 * high-damage blast, always preserving chests, dungeon/obsidian masonry, lava
 * and natural water.
 */
export function detonateExplosivesAt(
  state: GameState,
  tx: number,
  ty: number,
  callbacks?: TrapCallbacks,
): void {
  const world = state.world;
  if (tileAt(world, tx, ty) === TileType.Explosives) {
    clearTile(world, tx, ty, callbacks);
  }

  const centerX = (tx + 0.5) * TILE_SIZE;
  const centerY = (ty + 0.5) * TILE_SIZE;
  const radius = Math.ceil(EXPLOSION_RADIUS_TILES);
  const radiusSq = EXPLOSION_RADIUS_TILES * EXPLOSION_RADIUS_TILES;

  for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
    for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
      if (offsetX * offsetX + offsetY * offsetY > radiusSq) {
        continue;
      }
      const targetTx = tx + offsetX;
      const targetTy = ty + offsetY;
      const tile = tileAt(world, targetTx, targetTy);
      if (
        tile === TileType.Air ||
        EXPLOSION_PROTECTED_TILES.has(tile)
      ) {
        continue;
      }
      clearTile(world, targetTx, targetTy, callbacks);
    }
  }

  // Blinding fire core plus slow, dark powder smoke.
  for (let index = 0; index < 24; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 230;
    const life = 0.35 + Math.random() * 0.5;
    state.particles.push({
      x: centerX,
      y: centerY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 55,
      color: Math.random() < 0.45 ? '#facc15' : Math.random() < 0.5 ? '#f97316' : '#ef4444',
      size: 2 + Math.random() * 3,
      life,
      maxLife: life,
      gravity: 180,
      drag: 0.55,
      emitsLight: true,
    });
  }
  for (let index = 0; index < 18; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 20 + Math.random() * 95;
    const life = 0.8 + Math.random() * 0.8;
    state.particles.push({
      x: centerX + (Math.random() - 0.5) * 18,
      y: centerY + (Math.random() - 0.5) * 18,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      color: Math.random() < 0.5 ? '#1f2937' : '#374151',
      size: 3 + Math.random() * 4,
      life,
      maxLife: life,
      gravity: -25,
      drag: 0.9,
    });
  }

  const enemyRadiusSq = EXPLOSION_ENEMY_RADIUS_PX * EXPLOSION_ENEMY_RADIUS_PX;
  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    const enemyX = enemy.x + enemy.width / 2;
    const enemyY = enemy.y + enemy.height / 2;
    const dx = enemyX - centerX;
    const dy = enemyY - centerY;
    if (dx * dx + dy * dy > enemyRadiusSq) {
      continue;
    }
    enemy.hp = Math.max(0, enemy.hp - EXPLOSION_ENEMY_DAMAGE);
    enemy.invulnTimer = Math.max(enemy.invulnTimer, 0.3);
    enemy.vx = dx < 0 ? -280 : 280;
    enemy.vy = -140;
    enemy.onGround = false;
    if (enemy.hp <= 0) {
      state.enemies.splice(index, 1);
    }
  }

  const player = state.player;
  if (!player.dead) {
    const playerCenterX = player.x + player.width / 2;
    const playerCenterY = player.y + player.height / 2;
    const dx = playerCenterX - centerX;
    const dy = playerCenterY - centerY;
    if (dx * dx + dy * dy <= EXPLOSION_PLAYER_RADIUS_PX * EXPLOSION_PLAYER_RADIUS_PX) {
      damagePlayer(
        state,
        EXPLOSION_PLAYER_DAMAGE,
        dx < 0 ? -330 : 330,
        toCombatCallbacks(state, callbacks),
      );
    }
  }

  callbacks?.onCameraShake?.(0.38, 9);
  callbacks?.onPlayBreak?.();
  callbacks?.onStatusMessage?.('轰隆！触发了地下炸药桶陷阱！');
}

function triggerLinkedTrap(
  state: GameState,
  trap: TrapLinkData,
  callbacks?: TrapCallbacks,
): void {
  const world = state.world;
  const targetTile = tileAt(world, trap.targetTx, trap.targetTy);

  if (trap.kind === 'boulder') {
    if (targetTile !== TileType.BoulderBlock) {
      return;
    }
    spawnRollingBoulder(
      state,
      trap.targetTx,
      trap.targetTy,
      directionTowardPlayer(state, trap.targetTx),
      callbacks,
    );
    clearTile(world, trap.plateTx, trap.plateTy, callbacks);
    trap.triggered = true;
    trap.cooldown = 99;
    callbacks?.onStatusMessage?.('咔哒！小心头顶滚落的巨石！');
    return;
  }

  if (trap.kind === 'dart') {
    if (targetTile !== TileType.DartTrap) {
      return;
    }
    spawnDartProjectile(state, trap.targetTx, trap.targetTy, trap.facing);
    trap.cooldown = 3.2;
    callbacks?.onPlayBow?.();
    callbacks?.onStatusMessage?.('咔哒！墙壁射出了毒镖！');
    return;
  }

  if (targetTile !== TileType.Explosives) {
    return;
  }
  clearTile(world, trap.plateTx, trap.plateTy, callbacks);
  detonateExplosivesAt(state, trap.targetTx, trap.targetTy, callbacks);
  trap.triggered = true;
  trap.cooldown = 99;
}

function triggerCustomTrap(
  state: GameState,
  plateTx: number,
  plateTy: number,
  target: NearbyTrapTarget,
  callbacks?: TrapCallbacks,
): void {
  if (target.kind === 'boulder') {
    spawnRollingBoulder(
      state,
      target.tx,
      target.ty,
      directionTowardPlayer(state, target.tx),
      callbacks,
    );
    callbacks?.onStatusMessage?.('咔哒！小心头顶滚落的巨石！');
    return;
  }

  if (target.kind === 'dart') {
    spawnDartProjectile(
      state,
      target.tx,
      target.ty,
      plateTx < target.tx ? -1 : 1,
    );
    callbacks?.onPlayBow?.();
    callbacks?.onStatusMessage?.('咔哒！墙壁射出了毒镖！');
    return;
  }

  clearTile(state.world, plateTx, plateTy, callbacks);
  detonateExplosivesAt(state, target.tx, target.ty, callbacks);
}

/**
 * Advances every trap cooldown and fires linked pairs (or nearby player-built
 * mechanisms) whenever the player or a ground enemy steps on a pressure plate.
 */
export function checkPressurePlates(
  state: GameState,
  dt: number,
  callbacks?: TrapCallbacks,
): void {
  const world = state.world;
  const traps = world.traps ?? [];

  for (const trap of traps) {
    trap.cooldown = Math.max(0, trap.cooldown - dt);
  }

  const customCooldowns = getCustomCooldowns(world);
  for (const [key, cooldown] of customCooldowns) {
    customCooldowns.set(key, Math.max(0, cooldown - dt));
  }

  const steppedPlates = new Map<string, { tx: number; ty: number }>();
  collectPlatesUnderBody(
    world,
    state.player.x,
    state.player.y,
    state.player.width,
    state.player.height,
    steppedPlates,
  );
  for (const enemy of state.enemies) {
    collectPlatesUnderBody(
      world,
      enemy.x,
      enemy.y,
      enemy.width,
      enemy.height,
      steppedPlates,
    );
  }

  for (const plate of steppedPlates.values()) {
    let hasLinkedTrap = false;
    for (const trap of traps) {
      if (trap.plateTx !== plate.tx || trap.plateTy !== plate.ty) {
        continue;
      }
      hasLinkedTrap = true;
      if (trap.cooldown > 0) {
        continue;
      }
      triggerLinkedTrap(state, trap, callbacks);
    }

    if (hasLinkedTrap) {
      continue;
    }

    const key = `${plate.tx},${plate.ty}`;
    if ((customCooldowns.get(key) ?? 0) > 0) {
      continue;
    }
    const target = findNearbyTrapTarget(world, plate.tx, plate.ty);
    if (!target) {
      continue;
    }
    triggerCustomTrap(state, plate.tx, plate.ty, target, callbacks);
    customCooldowns.set(
      key,
      target.kind === 'dart' ? 1.2 : target.kind === 'boulder' ? 1.4 : 1.6,
    );
  }
}

function boulderOverlapsBody(
  boulder: RollingBoulderEntity,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  const nearestX = Math.max(x, Math.min(boulder.x, x + width));
  const nearestY = Math.max(y, Math.min(boulder.y, y + height));
  const dx = boulder.x - nearestX;
  const dy = boulder.y - nearestY;
  return dx * dx + dy * dy <= boulder.radius * boulder.radius;
}

function isHorizontallyEnclosed(
  world: WorldData,
  boulder: RollingBoulderEntity,
): boolean {
  const tx = Math.floor(boulder.x / TILE_SIZE);
  const ty = Math.floor(boulder.y / TILE_SIZE);
  return (
    TILE_DEFS[tileAt(world, tx - 1, ty)].solid &&
    TILE_DEFS[tileAt(world, tx + 1, ty)].solid
  );
}

function damageEnemiesWithBoulder(
  state: GameState,
  boulder: RollingBoulderEntity,
): void {
  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = state.enemies[index];
    if (enemy.invulnTimer > 0) {
      continue;
    }
    if (!boulderOverlapsBody(boulder, enemy.x, enemy.y, enemy.width, enemy.height)) {
      continue;
    }
    enemy.hp = Math.max(0, enemy.hp - BOULDER_ENEMY_DAMAGE);
    enemy.invulnTimer = Math.max(enemy.invulnTimer, 0.35);
    enemy.vx = boulder.vx < 0 ? -270 : 270;
    enemy.vy = -130;
    enemy.onGround = false;
    enemy.hitFlashTimer = 0.18;
    if (enemy.hp <= 0) {
      state.enemies.splice(index, 1);
    }
  }
}

function shatterBoulder(
  state: GameState,
  index: number,
  callbacks?: TrapCallbacks,
): void {
  const boulders = state.rollingBoulders;
  if (!boulders) {
    return;
  }
  const boulder = boulders[index];
  if (!boulder) {
    return;
  }
  for (let shard = 0; shard < 12; shard += 1) {
    const angle = (shard / 12) * Math.PI * 2 + Math.random() * 0.3;
    const speed = 60 + Math.random() * 145;
    const life = 0.35 + Math.random() * 0.45;
    state.particles.push({
      x: boulder.x,
      y: boulder.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 70,
      color: Math.random() < 0.5 ? '#78716c' : '#57534e',
      size: 1.5 + Math.random() * 2.5,
      life,
      maxLife: life,
      gravity: 430,
      drag: 0.4,
    });
  }
  callbacks?.onPlayBreak?.();
  boulders.splice(index, 1);
}

/**
 * Integrates rolling boulders with terrain and living targets.
 */
export function updateRollingBoulders(
  state: GameState,
  dt: number,
  callbacks?: TrapCallbacks,
): void {
  const boulders = state.rollingBoulders;
  if (!boulders || boulders.length === 0 || dt <= 0) {
    return;
  }

  for (let index = boulders.length - 1; index >= 0; index -= 1) {
    const boulder = boulders[index];
    boulder.life -= dt;
    if (boulder.life <= 0) {
      shatterBoulder(state, index, callbacks);
      continue;
    }

    boulder.vy = Math.min(MAX_FALL_SPEED * 1.35, boulder.vy + GRAVITY * dt);
    const horizontalSign = boulder.vx < 0 ? -1 : 1;
    const intendedVx =
      horizontalSign *
      Math.min(
        BOULDER_MAX_HORIZONTAL_SPEED,
        Math.abs(boulder.vx) + BOULDER_ACCELERATION * dt,
      );
    // A boulder suspended in a one-tile ceiling pocket must fall free before it
    // starts rolling; otherwise its own side walls would shatter it instantly.
    const enclosed = isHorizontallyEnclosed(state.world, boulder);
    const previousVx = enclosed ? 0 : intendedVx;

    // A slightly smaller collider than the 11px visual radius lets the stone
    // roll through the one-tile suspension gap it was generated in.
    const halfSize = boulder.radius * 0.65;
    const body = {
      x: boulder.x - halfSize,
      y: boulder.y - halfSize,
      width: halfSize * 2,
      height: halfSize * 2,
      vx: enclosed ? 0 : intendedVx,
      vy: boulder.vy,
      onGround: false,
    };
    moveWithCollision(state.world, body, dt);
    boulder.x = body.x + halfSize;
    boulder.y = body.y + halfSize;
    boulder.vx = enclosed ? intendedVx : body.vx;
    boulder.vy = body.vy;
    boulder.rotation +=
      ((enclosed ? 0 : boulder.vx) * dt) / boulder.radius;

    if (previousVx !== 0 && boulder.vx === 0) {
      shatterBoulder(state, index, callbacks);
      continue;
    }

    const player = state.player;
    if (
      !player.dead &&
      boulderOverlapsBody(boulder, player.x, player.y, player.width, player.height)
    ) {
      damagePlayer(
        state,
        BOULDER_PLAYER_DAMAGE,
        boulder.vx < 0 ? -380 : 380,
        toCombatCallbacks(state, callbacks),
      );
      callbacks?.onPlayHit?.();
    }

    damageEnemiesWithBoulder(state, boulder);
  }
}

/**
 * Draws every rolling boulder as a chunky, rotating 16-bit stone with cracks,
 * rim shading and a small trail of rolling dust.
 */
export function drawRollingBoulders(
  ctx: CanvasRenderingContext2D,
  state: GameState,
): void {
  const boulders = state.rollingBoulders;
  if (!boulders || boulders.length === 0) {
    return;
  }

  for (const boulder of boulders) {
    // Rolling dust puffs, left behind opposite to the direction of travel.
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#a8a29e';
    for (let puff = 0; puff < 3; puff += 1) {
      const direction = boulder.vx < 0 ? 1 : -1;
      const puffX = boulder.x + direction * (boulder.radius + 3 + puff * 5);
      const puffY = boulder.y + boulder.radius * 0.62 + (puff % 2) * 3;
      const puffRadius = 3.2 - puff * 0.7;
      ctx.beginPath();
      ctx.arc(puffX, puffY, puffRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(boulder.x, boulder.y);
    ctx.rotate(boulder.rotation);

    // Deep silhouette outline.
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.arc(0, 0, boulder.radius, 0, Math.PI * 2);
    ctx.fill();

    // Main weathered stone body.
    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.arc(0, 0, boulder.radius - 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Upper-left highlight plane.
    ctx.fillStyle = '#78716c';
    ctx.beginPath();
    ctx.arc(-2, -2.2, boulder.radius - 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Dark embedded rock patches for a hand-pixeled look.
    ctx.fillStyle = '#44403c';
    ctx.beginPath();
    ctx.moveTo(-6, -1);
    ctx.lineTo(-2, -4);
    ctx.lineTo(1, -1);
    ctx.lineTo(-2, 3);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(6, 1);
    ctx.lineTo(7, 5);
    ctx.lineTo(4, 7);
    ctx.closePath();
    ctx.fill();

    // Hairline cracks.
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -6);
    ctx.lineTo(-2, -2);
    ctx.lineTo(-4, 2);
    ctx.moveTo(4, -4);
    ctx.lineTo(2, 0);
    ctx.lineTo(5, 3);
    ctx.stroke();

    // Cold rim light catching the top edge.
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, boulder.radius - 2.2, Math.PI * 1.08, Math.PI * 1.62);
    ctx.stroke();

    ctx.restore();
  }
}
