/**
 * Spatial collision helpers for arena bounds, AABB obstacles, kart-kart impulses,
 * and 2D ray-obstacle intersection checks.
 */

/**
 * Keeps an entity inside the square arena [-halfSize, +halfSize] with smooth wall slide.
 * @param {{ x: number, z: number, vx: number, vz: number, radius: number }} entity
 * @param {number} halfSize
 * @param {number} [restitution=0.35]
 * @returns {boolean} True if a wall collision occurred
 */
export function resolveArenaBounds(entity, halfSize, restitution = 0.35) {
  const limit = halfSize - entity.radius;
  let hit = false;

  if (entity.x < -limit) {
    entity.x = -limit;
    if (entity.vx < 0) entity.vx = -entity.vx * restitution;
    hit = true;
  } else if (entity.x > limit) {
    entity.x = limit;
    if (entity.vx > 0) entity.vx = -entity.vx * restitution;
    hit = true;
  }

  if (entity.z < -limit) {
    entity.z = -limit;
    if (entity.vz < 0) entity.vz = -entity.vz * restitution;
    hit = true;
  } else if (entity.z > limit) {
    entity.z = limit;
    if (entity.vz > 0) entity.vz = -entity.vz * restitution;
    hit = true;
  }

  return hit;
}

/**
 * Resolves circle-vs-AABB collisions against all solid arena obstacles.
 * @param {{ x: number, z: number, vx: number, vz: number, radius: number }} entity
 * @param {Array<{ minX: number, maxX: number, minZ: number, maxZ: number }>} obstacles
 * @param {number} [restitution=0.3]
 * @returns {boolean} True if any obstacle contact occurred
 */
export function resolveObstacleCollisions(entity, obstacles, restitution = 0.3) {
  let hitAny = false;
  const r = entity.radius;
  const rSq = r * r;

  for (const obs of obstacles) {
    const closestX = Math.max(obs.minX, Math.min(entity.x, obs.maxX));
    const closestZ = Math.max(obs.minZ, Math.min(entity.z, obs.maxZ));

    const dx = entity.x - closestX;
    const dz = entity.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= rSq) continue;

    hitAny = true;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = r - dist;
      entity.x += nx * overlap;
      entity.z += nz * overlap;

      const vn = entity.vx * nx + entity.vz * nz;
      if (vn < 0) {
        entity.vx -= (1 + restitution) * vn * nx;
        entity.vz -= (1 + restitution) * vn * nz;
      }
    } else {
      // Center lies inside AABB; push out via nearest face
      const dLeft = Math.abs(entity.x - obs.minX);
      const dRight = Math.abs(obs.maxX - entity.x);
      const dTop = Math.abs(entity.z - obs.minZ);
      const dBottom = Math.abs(obs.maxZ - entity.z);
      const minEdge = Math.min(dLeft, dRight, dTop, dBottom);

      if (minEdge === dLeft) {
        entity.x = obs.minX - r;
        if (entity.vx > 0) entity.vx *= -restitution;
      } else if (minEdge === dRight) {
        entity.x = obs.maxX + r;
        if (entity.vx < 0) entity.vx *= -restitution;
      } else if (minEdge === dTop) {
        entity.z = obs.minZ - r;
        if (entity.vz > 0) entity.vz *= -restitution;
      } else {
        entity.z = obs.maxZ + r;
        if (entity.vz < 0) entity.vz *= -restitution;
      }
    }
  }

  return hitAny;
}

/**
 * Resolves pairwise elastic kart-to-kart collisions.
 * @param {Array<{ id: string, alive: boolean, physics: { x: number, z: number, vx: number, vz: number, radius: number } }>} karts
 * @param {number} [restitution=0.65]
 * @returns {Array<{ a: any, b: any, impactSpeed: number }>}
 */
export function resolveKartCollisions(karts, restitution = 0.65) {
  const impacts = [];

  for (let i = 0; i < karts.length; i += 1) {
    const a = karts[i];
    if (!a.alive) continue;

    for (let j = i + 1; j < karts.length; j += 1) {
      const b = karts[j];
      if (!b.alive) continue;

      const pa = a.physics;
      const pb = b.physics;
      const dx = pb.x - pa.x;
      const dz = pb.z - pa.z;
      const minDist = pa.radius + pb.radius;
      const distSq = dx * dx + dz * dz;

      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(Math.max(distSq, 1e-6));
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = (minDist - dist) * 0.5;

      pa.x -= nx * overlap;
      pa.z -= nz * overlap;
      pb.x += nx * overlap;
      pb.z += nz * overlap;

      const rvx = pb.vx - pa.vx;
      const rvz = pb.vz - pa.vz;
      const relNormal = rvx * nx + rvz * nz;

      if (relNormal < 0) {
        const impulse = -(1 + restitution) * relNormal * 0.5;
        pa.vx -= impulse * nx;
        pa.vz -= impulse * nz;
        pb.vx += impulse * nx;
        pb.vz += impulse * nz;
        impacts.push({ a, b, impactSpeed: Math.abs(relNormal) });
      }
    }
  }

  return impacts;
}

/**
 * Checks whether a 2D line segment (x1, z1) -> (x2, z2) intersects any obstacle or arena wall.
 * Uses the Liang-Barsky slab clipping test for O(1) per-AABB cost.
 *
 * @param {number} x1
 * @param {number} z1
 * @param {number} x2
 * @param {number} z2
 * @param {Array<{ minX: number, maxX: number, minZ: number, maxZ: number }>} obstacles
 * @param {number} halfSize
 * @param {number} [margin=0]
 * @returns {{ hit: boolean, t: number, point: { x: number, z: number } | null }}
 */
export function raycastSegmentObstacles(x1, z1, x2, z2, obstacles, halfSize, margin = 0) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let closestT = 1.0;
  let hit = false;

  // Arena wall bounds check
  const limit = halfSize - margin;
  if (Math.abs(x2) > limit || Math.abs(z2) > limit) {
    const boundsT = computeExitT(x1, z1, dx, dz, limit);
    if (boundsT < closestT) {
      closestT = boundsT;
      hit = true;
    }
  }

  for (const obs of obstacles) {
    const tHit = segmentIntersectsAABB(
      x1,
      z1,
      dx,
      dz,
      obs.minX - margin,
      obs.maxX + margin,
      obs.minZ - margin,
      obs.maxZ + margin
    );
    if (tHit !== null && tHit < closestT) {
      closestT = tHit;
      hit = true;
    }
  }

  return {
    hit,
    t: closestT,
    point: hit ? { x: x1 + dx * closestT, z: z1 + dz * closestT } : null,
  };
}

function computeExitT(x1, z1, dx, dz, limit) {
  let tMax = 1.0;
  if (dx > 1e-8) tMax = Math.min(tMax, (limit - x1) / dx);
  else if (dx < -1e-8) tMax = Math.min(tMax, (-limit - x1) / dx);
  if (dz > 1e-8) tMax = Math.min(tMax, (limit - z1) / dz);
  else if (dz < -1e-8) tMax = Math.min(tMax, (-limit - z1) / dz);
  return Math.max(0, tMax);
}

function segmentIntersectsAABB(x1, z1, dx, dz, minX, maxX, minZ, maxZ) {
  let t0 = 0;
  let t1 = 1;

  const axes = [
    [dx, minX - x1, maxX - x1],
    [dz, minZ - z1, maxZ - z1],
  ];

  for (const [delta, pMin, pMax] of axes) {
    if (Math.abs(delta) < 1e-8) {
      if (pMin > 0 || pMax < 0) return null;
    } else {
      const inv = 1 / delta;
      let tNear = pMin * inv;
      let tFar = pMax * inv;
      if (tNear > tFar) {
        const tmp = tNear;
        tNear = tFar;
        tFar = tmp;
      }
      t0 = Math.max(t0, tNear);
      t1 = Math.min(t1, tFar);
      if (t0 > t1) return null;
    }
  }

  return t0;
}
