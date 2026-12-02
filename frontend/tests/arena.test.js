import { describe, expect, it } from 'vitest';
import {
  ARENA_HALF_SIZE,
  ENEMY_SPAWNS,
  PICKUP_PADS,
  PLAYER_SPAWN,
  TURBO_PADS,
} from '../src/scene.js';
import { GameCamera } from '../src/camera.js';
import { createKartPhysicsState } from '../src/carPhysics.js';

describe('Phase 1 Arena Layout & Camera', () => {
  it('defines a square arena with valid player and 4 enemy spawn points', () => {
    expect(ARENA_HALF_SIZE).toBeGreaterThanOrEqual(40);
    expect(Math.abs(PLAYER_SPAWN.x)).toBeLessThan(ARENA_HALF_SIZE);
    expect(Math.abs(PLAYER_SPAWN.z)).toBeLessThan(ARENA_HALF_SIZE);

    expect(ENEMY_SPAWNS).toHaveLength(4);
    for (const enemy of ENEMY_SPAWNS) {
      expect(Math.abs(enemy.x)).toBeLessThan(ARENA_HALF_SIZE);
      expect(Math.abs(enemy.z)).toBeLessThan(ARENA_HALF_SIZE);
    }
  });

  it('defines weapon, powerup, and turbo boost pads inside arena bounds without spawn overlap', () => {
    const weaponPads = PICKUP_PADS.filter((p) => p.kind === 'weapon');
    const powerupPads = PICKUP_PADS.filter((p) => p.kind === 'powerup');
    expect(weaponPads.length).toBeGreaterThanOrEqual(4);
    expect(powerupPads.length).toBeGreaterThanOrEqual(4);
    expect(TURBO_PADS.length).toBe(4);

    for (const pad of [...PICKUP_PADS, ...TURBO_PADS]) {
      expect(Math.abs(pad.x)).toBeLessThan(ARENA_HALF_SIZE);
      expect(Math.abs(pad.z)).toBeLessThan(ARENA_HALF_SIZE);
      expect(Math.hypot(pad.x - PLAYER_SPAWN.x, pad.z - PLAYER_SPAWN.z)).toBeGreaterThan(5);
    }
  });

  it('updates camera aspect ratio cleanly on resize and tracks kart physics state', () => {
    const cam = new GameCamera(16 / 9);
    cam.handleResize(1280, 720);
    expect(cam.camera.aspect).toBeCloseTo(1280 / 720, 5);
    cam.handleResize(800, 600);
    expect(cam.camera.aspect).toBeCloseTo(800 / 600, 5);

    const phys = createKartPhysicsState(0, 42, Math.PI);
    cam.snapFollow(phys);
    expect(cam.camera.position.z).toBeGreaterThan(45);
    cam.updateFollow(phys, 1 / 60);
    expect(Number.isFinite(cam.camera.position.x)).toBe(true);
  });
});
