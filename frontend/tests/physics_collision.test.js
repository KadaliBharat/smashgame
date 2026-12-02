import { describe, expect, it } from 'vitest';
import { createKartPhysicsState, PHYSICS_CONFIG, stepKartPhysics } from '../src/carPhysics.js';
import {
  raycastSegmentObstacles,
  resolveArenaBounds,
  resolveKartCollisions,
  resolveObstacleCollisions,
} from '../src/collision.js';

describe('Phase 2 Car Physics & Collisions', () => {
  it('accelerates forward, brakes, and consumes/regenerates boost', () => {
    const kart = createKartPhysicsState(0, 0, 0);

    for (let i = 0; i < 60; i += 1) {
      stepKartPhysics(kart, { throttle: 1, steer: 0, boost: true }, 1 / 60);
    }

    expect(kart.speed).toBeGreaterThan(20);
    expect(kart.z).toBeGreaterThan(10);
    expect(kart.boostEnergy).toBeLessThan(PHYSICS_CONFIG.maxBoostEnergy);

    const energyBeforeRegen = kart.boostEnergy;
    for (let i = 0; i < 60; i += 1) {
      stepKartPhysics(kart, { throttle: -1, steer: 0, brake: false, boost: false }, 1 / 60);
    }
    expect(kart.speed).toBeLessThan(2);
    expect(kart.boostEnergy).toBeGreaterThan(energyBeforeRegen);
  });

  it('clamps karts inside square arena boundaries', () => {
    const kart = createKartPhysicsState(60, -60, 0);
    kart.vx = 15;
    kart.vz = -15;

    const hit = resolveArenaBounds(kart, 55);
    expect(hit).toBe(true);
    expect(kart.x).toBeLessThanOrEqual(55 - kart.radius);
    expect(kart.z).toBeGreaterThanOrEqual(-(55 - kart.radius));
    expect(kart.vx).toBeLessThan(0);
    expect(kart.vz).toBeGreaterThan(0);
  });

  it('pushes karts out of AABB obstacles and detects ray hits', () => {
    const obstacles = [{ minX: -3, maxX: 3, minZ: -3, maxZ: 3 }];
    const kart = createKartPhysicsState(3.5, 0, 0);
    kart.vx = -10;

    const hit = resolveObstacleCollisions(kart, obstacles);
    expect(hit).toBe(true);
    expect(kart.x).toBeGreaterThanOrEqual(3 + kart.radius - 1e-4);

    const rayHit = raycastSegmentObstacles(-10, 0, 10, 0, obstacles, 55);
    expect(rayHit.hit).toBe(true);
    expect(rayHit.point.x).toBeCloseTo(-3, 2);

    const clearRay = raycastSegmentObstacles(-10, 10, 10, 10, obstacles, 55);
    expect(clearRay.hit).toBe(false);
  });

  it('separates colliding karts with impulse exchange', () => {
    const a = { id: 'a', alive: true, physics: createKartPhysicsState(0, 0, 0) };
    const b = { id: 'b', alive: true, physics: createKartPhysicsState(1.2, 0, Math.PI) };
    a.physics.vx = 12;
    b.physics.vx = -12;

    const impacts = resolveKartCollisions([a, b]);
    expect(impacts).toHaveLength(1);
    expect(impacts[0].impactSpeed).toBeGreaterThan(20);
    expect(b.physics.x - a.physics.x).toBeGreaterThanOrEqual(a.physics.radius + b.physics.radius - 1e-4);
  });
});
