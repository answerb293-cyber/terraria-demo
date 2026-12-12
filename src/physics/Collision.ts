import { TILE_DEFS, TILE_SIZE } from '../constants';
import { TileSlope, type WorldData } from '../types';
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
  if (
    world.actuatedTiles &&
    tx >= 0 &&
    ty >= 0 &&
    tx < world.width &&
    ty < world.height &&
    world.actuatedTiles[ty * world.width + tx] === 1
  ) {
    return false;
  }
  return TILE_DEFS[getTile(world, tx, ty)].solid;
}

function isPlatform(world: WorldData, tx: number, ty: number): boolean {
  return TILE_DEFS[getTile(world, tx, ty)].platform;
}

function getSlopeAt(world: WorldData, tx: number, ty: number): TileSlope {
  if (!world.tileSlopes) {
    return TileSlope.Full;
  }
  return world.tileSlopes[ty * world.width + tx] as TileSlope;
}

/**
 * Exact top surface of a solid tile at a given world x.
 *
 * Full blocks stay at the tile top, half blocks sit 8px lower and the two
 * 45-degree slopes interpolate linearly across the tile width. Returns null
 * for non-solid tiles so callers can keep their regular collision handling.
 */
export function getTileSurfaceY(
  world: WorldData,
  tx: number,
  ty: number,
  worldX: number,
): number | null {
  if (
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height ||
    !isSolid(world, tx, ty)
  ) {
    return null;
  }

  const tileTop = ty * TILE_SIZE;
  const slope = getSlopeAt(world, tx, ty);
  const localX = Math.max(
    0,
    Math.min(TILE_SIZE, worldX - tx * TILE_SIZE),
  );

  switch (slope) {
    case TileSlope.Half:
      return tileTop + TILE_SIZE * 0.5;
    case TileSlope.SlopeUpRight:
      // Left edge low, right edge high.
      return tileTop + (TILE_SIZE - localX);
    case TileSlope.SlopeUpLeft:
      // Left edge high, right edge low.
      return tileTop + localX;
    case TileSlope.Full:
    default:
      return tileTop;
  }
}

/**
 * Highest (smallest y) surface under the overlapped span of a slope tile.
 * Sampling the overlap rather than the raw body edges keeps contact accurate
 * when the body only clips a corner of the tile.
 */
function getSlopeSupportY(
  world: WorldData,
  body: PhysicsBody,
  tx: number,
  ty: number,
): number | null {
  const tileLeft = tx * TILE_SIZE;
  const tileRight = tileLeft + TILE_SIZE;
  const spanLeft = Math.max(body.x, tileLeft);
  const spanRight = Math.min(body.x + body.width, tileRight);
  if (spanRight <= spanLeft) {
    return null;
  }

  const spanCenter = (spanLeft + spanRight) * 0.5;
  const left = getTileSurfaceY(world, tx, ty, spanLeft);
  const center = getTileSurfaceY(world, tx, ty, spanCenter);
  const right = getTileSurfaceY(world, tx, ty, spanRight);

  let support = Number.POSITIVE_INFINITY;
  if (left !== null) {
    support = Math.min(support, left);
  }
  if (center !== null) {
    support = Math.min(support, center);
  }
  if (right !== null) {
    support = Math.min(support, right);
  }
  return Number.isFinite(support) ? support : null;
}

/**
 * When auto-stepping onto a slope, everything in the raised AABB must be open
 * except the slope tile we are climbing.
 */
function hasStepClearance(
  world: WorldData,
  body: PhysicsBody,
  newY: number,
  ignoreTx: number,
  ignoreTy: number,
): boolean {
  const [minTx, maxTx] = horizontalTileRange(body);
  const minTy = Math.floor(newY / TILE_SIZE);
  const maxTy = Math.floor((newY + body.height - EDGE_EPSILON) / TILE_SIZE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (tx === ignoreTx && ty === ignoreTy) {
        continue;
      }
      if (!isSolid(world, tx, ty)) {
        continue;
      }
      // Other slope tiles on a continuous ramp are walkable, not walls.
      if (getSlopeAt(world, tx, ty) !== TileSlope.Full) {
        continue;
      }
      if (
        tileIntersectsRect(tx, ty, body.x, newY, body.width, body.height)
      ) {
        return false;
      }
    }
  }
  return true;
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

interface MoveXOptions {
  autoStep?: boolean;
  wasOnGround?: boolean;
}

function moveX(
  world: WorldData,
  body: PhysicsBody,
  dt: number,
  options?: MoveXOptions,
): void {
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

      // Smoothly ride up half blocks and 45-degree slopes without jumping.
      // The horizontal velocity is intentionally preserved; only the body's
      // vertical position snaps to the sampled slope surface.
      if (world.tileSlopes) {
        const slope = getSlopeAt(world, tx, ty);
        if (slope !== TileSlope.Full) {
          const tileLeft = tx * TILE_SIZE;
          const tileRight = tileLeft + TILE_SIZE;
          const sampleX =
            body.vx > 0
              ? Math.min(body.x + body.width, tileRight)
              : Math.max(body.x, tileLeft);
          const surfaceY = getTileSurfaceY(world, tx, ty, sampleX);
          if (surfaceY !== null) {
            const bottom = body.y + body.height;
            const lift = bottom - surfaceY;
            if (
              bottom >= surfaceY - 1 &&
              lift <= TILE_SIZE + 2
            ) {
              const newY = surfaceY - body.height;
              if (hasStepClearance(world, body, newY, tx, ty)) {
                body.y = newY;
                body.vy = 0;
                body.onGround = true;
                continue;
              }
            } else if (
              // Walking downhill: allow the body to follow the ramp down
              // within one tile instead of treating the slope as a wall.
              surfaceY > bottom &&
              surfaceY - bottom <= TILE_SIZE + 2
            ) {
              const newY = surfaceY - body.height;
              if (hasStepClearance(world, body, newY, tx, ty)) {
                body.y = newY;
                body.vy = 0;
                body.onGround = true;
                continue;
              }
            }
          }
        }
      }

      // v2.19.0 Terraria auto-step: while running along the ground, a solid
      // full block exactly one tile taller than the feet is climbed smoothly.
      // Horizontal velocity is intentionally preserved so the player never
      // loses momentum, and a 2-tile wall / low ceiling fails the clearance
      // probe and still blocks as a wall.
      if (
        options?.autoStep === true &&
        (body.onGround || options.wasOnGround === true) &&
        getSlopeAt(world, tx, ty) === TileSlope.Full
      ) {
        const stepHeight = body.y + body.height - ty * TILE_SIZE;
        if (stepHeight > 0 && stepHeight <= TILE_SIZE + 1) {
          const newY = ty * TILE_SIZE - body.height;
          if (hasStepClearance(world, body, newY, tx, ty)) {
            body.y = newY;
            body.vy = Math.min(0, body.vy);
            body.onGround = true;
            continue;
          }
        }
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
    if (world.tileSlopes) {
      // Slope-aware landing: sample each slope tile under the body and land on
      // the highest support surface (half blocks and 45-degree ramps included).
      let landingSurfaceY = Number.POSITIVE_INFINITY;
      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const solid = isSolid(world, tx, ty);
          let surfaceY: number | null = null;

          if (solid) {
            const slope = getSlopeAt(world, tx, ty);
            if (slope === TileSlope.Full) {
              if (
                tileIntersectsRect(
                  tx,
                  ty,
                  body.x,
                  body.y,
                  body.width,
                  body.height,
                )
              ) {
                surfaceY = ty * TILE_SIZE;
              }
            } else {
              surfaceY = getSlopeSupportY(world, body, tx, ty);
            }
          } else if (!dropThroughPlatforms && isPlatform(world, tx, ty)) {
            const platformTop = ty * TILE_SIZE;
            if (
              prevBottom <= platformTop + 2 &&
              newBottom >= platformTop &&
              tileIntersectsRect(
                tx,
                ty,
                body.x,
                body.y,
                body.width,
                body.height,
              )
            ) {
              surfaceY = platformTop;
            }
          }

          if (surfaceY !== null) {
            landingSurfaceY = Math.min(landingSurfaceY, surfaceY);
          }
        }
      }

      if (landingSurfaceY !== Number.POSITIVE_INFINITY) {
        body.y = landingSurfaceY - body.height;
        body.vy = 0;
        body.onGround = true;
      }
    } else {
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
  if (world.tileSlopes) {
    // Probe both feet and the center so slopes/half blocks support the body at
    // their exact surface height instead of the tile's rectangular top.
    const sampleXs = [
      body.x + EDGE_EPSILON,
      body.x + body.width * 0.5,
      body.x + body.width - EDGE_EPSILON,
    ];
    for (const sampleX of sampleXs) {
      const tx = Math.floor(sampleX / TILE_SIZE);
      if (isSolid(world, tx, probeTy)) {
        const surfaceY = getTileSurfaceY(world, tx, probeTy, sampleX);
        if (
          surfaceY !== null &&
          bottom >= surfaceY - 2 &&
          bottom <= surfaceY + 2
        ) {
          return true;
        }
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
  options?: { autoStep?: boolean },
): void {
  const wasOnGround = body.onGround;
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
    moveX(world, body, stepDt, {
      autoStep: options?.autoStep,
      wasOnGround,
    });
    moveY(world, body, stepDt, dropThroughPlatforms);
  }

  // A body that was already resting exactly on a tile surface has no overlap
  // to resolve, so probe just below the feet to keep onGround accurate.
  if (body.vy >= 0 && !body.onGround) {
    body.onGround = isStandingOnGround(world, body, dropThroughPlatforms);
  }
}
