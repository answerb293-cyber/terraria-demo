import { TILE_DEFS, TILE_SIZE } from '../constants';
import { type WorldData } from '../types';
import { getTile } from '../world/WorldGen';

export interface PhysicsBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  onGround: boolean;
}

const EDGE_EPSILON = 1e-6;

export function tileIntersectsRect(
  tx: number,
  ty: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const tileX = tx * TILE_SIZE;
  const tileY = ty * TILE_SIZE;
  return (
    rx < tileX + TILE_SIZE &&
    rx + rw > tileX &&
    ry < tileY + TILE_SIZE &&
    ry + rh > tileY
  );
}

function isSolid(world: WorldData, tx: number, ty: number): boolean {
  return TILE_DEFS[getTile(world, tx, ty)].solid;
}

function isPlatform(world: WorldData, tx: number, ty: number): boolean {
  return TILE_DEFS[getTile(world, tx, ty)].platform;
}

function horizontalTileRange(body: PhysicsBody): [number, number] {
  return [
    Math.floor(body.x / TILE_SIZE),
    Math.floor((body.x + body.width - EDGE_EPSILON) / TILE_SIZE),
  ];
}

function verticalTileRange(body: PhysicsBody): [number, number] {
  return [
    Math.floor(body.y / TILE_SIZE),
    Math.floor((body.y + body.height - EDGE_EPSILON) / TILE_SIZE),
  ];
}

function moveX(world: WorldData, body: PhysicsBody, dt: number): void {
  if (body.vx === 0) {
    return;
  }

  body.x += body.vx * dt;

  const worldWidth = world.width * TILE_SIZE;
  if (body.x < 0) {
    body.x = 0;
    body.vx = 0;
  } else if (body.x + body.width > worldWidth) {
    body.x = worldWidth - body.width;
    body.vx = 0;
  }

  if (body.vx === 0) {
    return;
  }

  const [minTx, maxTx] = horizontalTileRange(body);
  const [minTy, maxTy] = verticalTileRange(body);

  let hit = false;
  for (let ty = minTy; ty <= maxTy && !hit; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!isSolid(world, tx, ty)) {
        continue;
      }
      if (!tileIntersectsRect(tx, ty, body.x, body.y, body.width, body.height)) {
        continue;
      }

      if (body.vx > 0) {
        body.x = tx * TILE_SIZE - body.width;
      } else {
        body.x = (tx + 1) * TILE_SIZE;
      }
      body.vx = 0;
      hit = true;
      break;
    }
  }

  // Re-clamp after resolution so a wall at the world edge cannot push us out.
  if (body.x < 0) {
    body.x = 0;
  } else if (body.x + body.width > worldWidth) {
    body.x = worldWidth - body.width;
  }
}

function moveY(world: WorldData, body: PhysicsBody, dt: number, dropThroughPlatforms: boolean): void {
  if (body.vy === 0) {
    return;
  }

  const prevBottom = body.y + body.height;
  body.y += body.vy * dt;
  const newBottom = body.y + body.height;
  const [minTx, maxTx] = horizontalTileRange(body);
  const [minTy, maxTy] = verticalTileRange(body);

  if (body.vy > 0) {
    // Falling: find the topmost solid/platform tile we overlap.
    let landingTy = Number.POSITIVE_INFINITY;
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const solid = isSolid(world, tx, ty);
        let blocks = solid;
        if (!blocks && !dropThroughPlatforms && isPlatform(world, tx, ty)) {
          const platformTop = ty * TILE_SIZE;
          blocks = prevBottom <= platformTop + 2 && newBottom >= platformTop;
        }
        if (!blocks) {
          continue;
        }
        if (!tileIntersectsRect(tx, ty, body.x, body.y, body.width, body.height)) {
          continue;
        }
        if (ty < landingTy) {
          landingTy = ty;
        }
      }
    }

    if (landingTy !== Number.POSITIVE_INFINITY) {
      body.y = landingTy * TILE_SIZE - body.height;
      body.vy = 0;
      body.onGround = true;
    }
  } else {
    // Rising: platforms are one-way and are ignored, solids stop the jump.
    let ceilingTy = Number.NEGATIVE_INFINITY;
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!isSolid(world, tx, ty)) {
          continue;
        }
        if (!tileIntersectsRect(tx, ty, body.x, body.y, body.width, body.height)) {
          continue;
        }
        if (ty > ceilingTy) {
          ceilingTy = ty;
        }
      }
    }

    if (ceilingTy !== Number.NEGATIVE_INFINITY) {
      body.y = (ceilingTy + 1) * TILE_SIZE;
      body.vy = 0;
    }
  }
}

function isStandingOnGround(
  world: WorldData,
  body: PhysicsBody,
  dropThroughPlatforms: boolean,
): boolean {
  const bottom = body.y + body.height;
  const probeTy = Math.floor((bottom + 0.5) / TILE_SIZE);
  if (probeTy < 0 || probeTy >= world.height) {
    return probeTy >= world.height;
  }

  const [minTx, maxTx] = horizontalTileRange(body);
  for (let tx = minTx; tx <= maxTx; tx++) {
    if (isSolid(world, tx, probeTy)) {
      return bottom <= probeTy * TILE_SIZE + 2;
    }
    if (
      !dropThroughPlatforms &&
      isPlatform(world, tx, probeTy) &&
      bottom <= probeTy * TILE_SIZE + 2 &&
      bottom + 0.5 >= probeTy * TILE_SIZE
    ) {
      return true;
    }
  }
  return false;
}

export function moveWithCollision(
  world: WorldData,
  body: PhysicsBody,
  dt: number,
  dropThroughPlatforms: boolean = false,
): void {
  body.onGround = false;

  if (!Number.isFinite(dt) || dt <= 0) {
    if (body.vy >= 0) {
      body.onGround = isStandingOnGround(world, body, dropThroughPlatforms);
    }
    return;
  }

  const maxDistance = Math.max(Math.abs(body.vx * dt), Math.abs(body.vy * dt));
  const steps = Math.max(1, Math.min(16, Math.ceil(maxDistance / (TILE_SIZE * 0.5))));
  const stepDt = dt / steps;

  for (let i = 0; i < steps; i++) {
    moveX(world, body, stepDt);
    moveY(world, body, stepDt, dropThroughPlatforms);
  }

  // A body that was already resting exactly on a tile surface has no overlap
  // to resolve, so probe just below the feet to keep onGround accurate.
  if (body.vy >= 0 && !body.onGround) {
    body.onGround = isStandingOnGround(world, body, dropThroughPlatforms);
  }
}
