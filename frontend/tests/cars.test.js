import { describe, expect, it } from 'vitest';
import { CAR_CATALOG, PAINT_COLORS, getCarSpec } from '../src/cars.js';
import { createKartPhysicsState, stepKartPhysics } from '../src/carPhysics.js';
import { ENEMY_SPAWNS } from '../src/scene.js';

describe('New Cars Catalog, Loadout & Vehicle Physics Differentiation', () => {
  it('provides 4 distinct vehicles and 6 paint colors with fallback lookup', () => {
    expect(CAR_CATALOG).toHaveLength(4);
    expect(PAINT_COLORS).toHaveLength(6);

    const ids = CAR_CATALOG.map((c) => c.id);
    expect(ids).toEqual(['racer', 'buggy', 'truck', 'interceptor']);

    expect(getCarSpec('truck').maxHealth).toBe(130);
    expect(getCarSpec('unknown-id').id).toBe('racer');
  });

  it('assigns distinct vehicle types across the 4 AI opponents', () => {
    const enemyTypes = ENEMY_SPAWNS.map((e) => e.carType);
    expect(new Set(enemyTypes).size).toBe(4);
  });

  it('applies speed, turn, and acceleration modifiers per vehicle spec', () => {
    const truckSpec = getCarSpec('truck');
    const interceptorSpec = getCarSpec('interceptor');
    const buggySpec = getCarSpec('buggy');

    const truckState = createKartPhysicsState(0, 0, 0);
    const interceptorState = createKartPhysicsState(0, 0, 0);
    const buggyState = createKartPhysicsState(0, 0, 0);

    for (let i = 0; i < 90; i += 1) {
      stepKartPhysics(truckState, { throttle: 1, steer: 0.5 }, 1 / 60, truckSpec);
      stepKartPhysics(interceptorState, { throttle: 1, steer: 0.5 }, 1 / 60, interceptorSpec);
      stepKartPhysics(buggyState, { throttle: 1, steer: 0.5 }, 1 / 60, buggySpec);
    }

    expect(interceptorState.speed).toBeGreaterThan(truckState.speed);
    expect(buggyState.yaw).toBeGreaterThan(truckState.yaw);
  });
});
