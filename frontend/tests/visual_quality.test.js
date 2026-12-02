import { describe, expect, it } from 'vitest';
import {
  DynamicResolutionController,
  GRAPHICS_QUALITY_TIERS,
  getQualityPreset,
  getTimeOfDayPreset,
} from '../src/graphicsQuality.js';
import { GameCamera } from '../src/camera.js';
import { createKartPhysicsState } from '../src/carPhysics.js';
import { CombatFeedbackOverlay } from '../src/combatFeedback.js';

describe('Visual Quality Presets, Lighting Palettes & Spring-Arm Camera', () => {
  it('defines Low / Medium / High / Ultra quality tiers with appropriate post-process gates', () => {
    expect(GRAPHICS_QUALITY_TIERS).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(getQualityPreset('low').postProcessing).toBe(false);
    expect(getQualityPreset('low').aoEnabled).toBe(false);
    expect(getQualityPreset('medium').bloom).toBe(true);
    expect(getQualityPreset('high').puddles).toBe(true);
    expect(getQualityPreset('ultra').aaMode).toBe('smaa');
  });

  it('provides Day, Golden Sunset, and Night Neon lighting presets', () => {
    expect(getTimeOfDayPreset('day').starOpacity).toBe(0);
    expect(getTimeOfDayPreset('sunset').warmGrade).toBeGreaterThan(0.1);
    expect(getTimeOfDayPreset('night').starOpacity).toBeGreaterThan(0.8);
  });

  it('tracks dynamic resolution scaling and FPS adjustments cleanly', () => {
    const dyn = new DynamicResolutionController();
    const med = getQualityPreset('medium');
    expect(dyn.scale).toBe(1.0);
    for (let i = 0; i < 30; i += 1) {
      dyn.recordFrame(0.032, med); // ~31 FPS triggers scale down after accum
    }
    expect(dyn.scale).toBeLessThan(1.0);
    expect(dyn.scale).toBeGreaterThanOrEqual(med.minDynamicScale);
  });

  it('pulls chase camera inward near tall obstacles, fades occluders, and supports victory orbit', () => {
    const cam = new GameCamera(16 / 9);
    const phys = createKartPhysicsState(0, 0, Math.PI);
    phys.isBoosting = true;
    phys.speed = 22;

    const fakeMat = { opacity: 1.0, transparent: false };
    const fakeOutline = { visible: true, userData: { presetVisible: true } };
    const occluders = [
      { x: 0, z: 5, radius: 4, height: 8.5, materials: [fakeMat], outlines: [fakeOutline] },
    ];
    const obstacles = [
      { x: 0, z: 5, halfX: 2, halfZ: 2, height: 8.6 },
    ];

    cam.snapFollow(phys);
    for (let i = 0; i < 15; i += 1) {
      cam.updateFollow(phys, 1 / 30, 0, { obstacles, occluders, arenaHalfSize: 55 });
    }
    expect(cam.armScale).toBeLessThan(0.95);
    expect(fakeMat.opacity).toBeLessThan(0.9);
    expect(fakeMat.transparent).toBe(true);

    cam.updateVictoryOrbit(phys, 1 / 60, occluders);
    expect(fakeMat.opacity).toBe(1);
    expect(fakeOutline.visible).toBe(true);
    expect(CombatFeedbackOverlay).toBeDefined();
  });
});
