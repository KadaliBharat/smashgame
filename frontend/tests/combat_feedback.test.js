import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeAimLineEnd } from '../src/aimReticle.js';
import { formatDamagePopup, projectWorldToScreen } from '../src/combatFeedback.js';
import { createKartPhysicsState } from '../src/carPhysics.js';

describe('Feature Branch: 3D Aim Reticle, Hit Markers & Damage Numbers', () => {
  it('truncates aim line at blocking obstacle and locks onto visible enemy', () => {
    const obstacles = [{ minX: -3, maxX: 3, minZ: 8, maxZ: 12 }];

    const blockedRes = computeAimLineEnd(0, 0, 0, 25, obstacles, 55, []);
    expect(blockedRes.blocked).toBe(true);
    expect(blockedRes.endZ).toBeCloseTo(8, 1);
    expect(blockedRes.lockedEnemy).toBeNull();

    const enemy = {
      id: 'enemy-1',
      alive: true,
      physics: createKartPhysicsState(0, 18, 0),
    };
    const lockedRes = computeAimLineEnd(0, 0, 0, 25, [], 55, [enemy]);
    expect(lockedRes.lockedEnemy?.id).toBe('enemy-1');
    expect(lockedRes.endX).toBeCloseTo(0, 3);
    expect(lockedRes.endZ).toBeCloseTo(18, 3);
  });

  it('projects 3D world coordinates to 2D screen pixels when in front of camera', () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 200);
    cam.position.set(0, 5, 20);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const front = projectWorldToScreen(0, 0, 0, cam, 1280, 720);
    expect(front.visible).toBe(true);
    expect(front.x).toBeCloseTo(640, 0);
    expect(front.y).toBeCloseTo(360, 0);

    const behind = projectWorldToScreen(0, 0, 35, cam, 1280, 720);
    expect(behind.visible).toBe(false);
  });

  it('formats normal, critical, shield, and elimination popups', () => {
    expect(formatDamagePopup({ kind: 'damage', damage: 22, weaponType: 'blaster' })).toEqual({
      text: '-22',
      variant: 'normal',
    });
    expect(formatDamagePopup({ kind: 'damage', damage: 48, weaponType: 'rocket' })).toEqual({
      text: '-48!',
      variant: 'crit',
    });
    expect(formatDamagePopup({ kind: 'shield' })).toEqual({
      text: 'SHIELDED!',
      variant: 'shield',
    });
    expect(formatDamagePopup({ kind: 'elimination' })).toEqual({
      text: 'SMASH! +150',
      variant: 'ko',
    });
  });
});
