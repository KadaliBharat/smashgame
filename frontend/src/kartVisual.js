import * as THREE from 'three';
import { getCarSpec } from './cars.js';

/**
 * Builds a complete 3D cartoon vehicle mesh hierarchy using loaded GLB models
 * for the selected carType ('racer', 'buggy', 'truck', 'interceptor')
 * with automatic procedural Three.js geometry fallbacks.
 *
 * @param {{ models: Record<string, THREE.Object3D | null> }} assets
 * @param {{ bodyColor: number, carType?: string, showHealthBar?: boolean }} options
 */
export function buildKartVisual(assets, options) {
  const { bodyColor, carType = 'racer', showHealthBar = false } = options;
  const spec = getCarSpec(carType);
  const root = new THREE.Group();
  root.scale.setScalar(1.18);

  // Chassis + Body
  const chassisGroup = new THREE.Group();
  chassisGroup.position.y = spec.modelOffsetY ?? 0.06;
  const loadedChassis = assets.models?.[spec.modelKey] || assets.models?.kartChassis;

  if (loadedChassis) {
    const clone = loadedChassis.clone();
    if (spec.modelScale) {
      clone.scale.setScalar(spec.modelScale);
    }
    clone.traverse((child) => {
      if (child.isMesh) {
        child.material = child.material.clone();
        const isBodyPaint =
          child.name.includes('BodyPaint') ||
          (child.material.name && child.material.name.includes('BodyPaint'));
        if (isBodyPaint) {
          child.material = new THREE.MeshPhysicalMaterial({
            color: bodyColor,
            roughness: 0.24,
            metalness: 0.12,
            clearcoat: 0.78,
            clearcoatRoughness: 0.14,
          });
        } else {
          child.material.envMapIntensity = 1.1;
        }
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    chassisGroup.add(clone);
  } else {
    chassisGroup.position.y = 0.06;
    buildProceduralFallbackChassis(chassisGroup, carType, bodyColor);
  }

  // Twin Cartoon Headlights on front nose (+Z) for models without baked headlights
  if (!spec.skipHeadlights) {
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef08a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const headlightGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.1, 10);
    headlightGeo.rotateX(Math.PI * 0.5);

    const headlightL = new THREE.Mesh(headlightGeo, headlightMat);
    headlightL.position.set(-spec.headlightX, spec.headlightY, spec.headlightZ);
    const headlightR = new THREE.Mesh(headlightGeo, headlightMat);
    headlightR.position.set(spec.headlightX, spec.headlightY, spec.headlightZ);
    chassisGroup.add(headlightL, headlightR);
  }

  root.add(chassisGroup);

  // Four wheels (skipped for self-contained models like red-toy-race-car.glb)
  const steerPivots = [];
  const wheelMeshes = [];
  if (!spec.hasBuiltinWheels) {
    const wheelY = 0.38 * spec.wheelScale;
    const wheelCoords = [
      { x: -spec.wheelTrackX, y: wheelY, z: spec.wheelBaseZ, front: true },
      { x: spec.wheelTrackX, y: wheelY, z: spec.wheelBaseZ, front: true },
      { x: -spec.wheelTrackX - 0.02, y: wheelY, z: -spec.wheelBaseZ, front: false },
      { x: spec.wheelTrackX + 0.02, y: wheelY, z: -spec.wheelBaseZ, front: false },
    ];

    for (const wc of wheelCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wc.y, wc.z);

      let wheelObj;
      if (assets.models?.kartWheel) {
        wheelObj = assets.models.kartWheel.clone();
        wheelObj.scale.setScalar(spec.wheelScale);
      } else {
        wheelObj = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38 * spec.wheelScale, 0.38 * spec.wheelScale, 0.34, 12),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
        );
        wheelObj.rotation.z = Math.PI * 0.5;
      }
      pivot.add(wheelObj);
      root.add(pivot);

      if (wc.front) steerPivots.push(pivot);
      wheelMeshes.push(wheelObj);
    }
  }

  // Rotatable top weapon turret
  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, spec.turretY, spec.turretZ);

  if (assets.models?.rocketLauncher) {
    const launcher = assets.models.rocketLauncher.clone();
    launcher.scale.set(0.95, 0.95, 0.95);
    turretPivot.add(launcher);
  } else {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.9, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.24, 0.25);
    turretPivot.add(barrel);
  }
  root.add(turretPivot);

  // Soft ground contact shadow under every vehicle
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 3.6),
    new THREE.MeshBasicMaterial({
      map: assets.textures?.contactShadow || null,
      color: assets.textures?.contactShadow ? 0xffffff : 0x05080f,
      transparent: true,
      opacity: assets.textures?.contactShadow ? 0.9 : 0.35,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.032;
  root.add(contactShadow);

  // Boost exhaust flames
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const flameGeo = new THREE.ConeGeometry(0.15, 0.75, 8);
  flameGeo.rotateX(-Math.PI * 0.5);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-0.36, 0.55, -1.78);
  flameLeft.visible = false;

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(0.36, 0.55, -1.78);
  flameRight.visible = false;
  root.add(flameLeft, flameRight);

  // Protective Shield Bubble
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.25, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      wireframe: true,
    })
  );
  shieldMesh.position.y = 0.85;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Floating 3D Health Bar (used above enemy karts)
  let healthBarFill = null;
  let healthBarGroup = null;
  if (showHealthBar) {
    healthBarGroup = new THREE.Group();
    healthBarGroup.position.set(0, carType === 'truck' ? 2.95 : 2.65, 0);

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    healthBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(2.04, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide })
    );
    healthBarFill.position.z = 0.015;
    healthBarGroup.add(bg, healthBarFill);
    root.add(healthBarGroup);
  }

  return {
    root,
    chassisGroup,
    turretPivot,
    steerPivots,
    wheelMeshes,
    flameLeft,
    flameRight,
    shieldMesh,
    healthBarGroup,
    healthBarFill,
  };
}

function buildProceduralFallbackChassis(chassisGroup, carType, bodyColor) {
  const paintMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(carType === 'truck' ? 1.76 : 1.54, 0.48, 2.4),
    paintMat
  );
  body.position.y = 0.48;
  body.castShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.48, 1.2), paintMat);
  cabin.position.set(0, 0.94, -0.15);
  cabin.castShadow = true;

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.18, 0.22), trimMat);
  bumper.position.set(0, 0.3, 1.26);

  for (const ex of [-0.28, 0.28]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), eyeWhiteMat);
    eye.position.set(ex, 0.95, 0.46);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), pupilMat);
    pupil.position.set(ex, 0.95, 0.62);
    chassisGroup.add(eye, pupil);
  }

  chassisGroup.add(body, cabin, bumper);
}

/**
 * Synchronizes kart 3D transforms, wheel spin/steering, boost flames, turret yaw, and health bar.
 * @param {ReturnType<typeof buildKartVisual>} visual
 * @param {{ x: number, y: number, z: number, yaw: number, steerAngle: number, wheelSpin: number, isBoosting: boolean }} physics
 * @param {number} worldAimYaw
 * @param {boolean} hasShield
 * @param {boolean} alive
 * @param {boolean} flashHit
 * @param {number} [healthRatio=1]
 * @param {THREE.Camera | null} [camera=null]
 */
export function syncKartVisual(
  visual,
  physics,
  worldAimYaw,
  hasShield,
  alive,
  flashHit,
  healthRatio = 1,
  camera = null
) {
  visual.root.visible = alive;
  if (!alive) return;

  visual.root.position.set(physics.x, physics.y, physics.z);
  visual.root.rotation.y = physics.yaw;

  visual.turretPivot.rotation.y = worldAimYaw - physics.yaw;

  for (const pivot of visual.steerPivots) {
    pivot.rotation.y = physics.steerAngle;
  }
  for (const wheel of visual.wheelMeshes) {
    wheel.rotation.x = physics.wheelSpin;
  }

  const boosting = physics.isBoosting;
  visual.flameLeft.visible = boosting;
  visual.flameRight.visible = boosting;
  if (boosting) {
    const pulse = 0.85 + Math.random() * 0.45;
    visual.flameLeft.scale.set(1, 1, pulse);
    visual.flameRight.scale.set(1, 1, pulse);
  }

  visual.shieldMesh.visible = hasShield;
  if (hasShield) {
    visual.shieldMesh.rotation.y += 0.04;
  }

  if (visual.healthBarGroup && visual.healthBarFill) {
    const clamped = Math.max(0.01, Math.min(1, healthRatio));
    visual.healthBarFill.scale.x = clamped;
    visual.healthBarFill.position.x = -(1 - clamped) * 1.02;
    const barColor = clamped > 0.55 ? 0x4ade80 : clamped > 0.28 ? 0xfacc15 : 0xef4444;
    visual.healthBarFill.material.color.setHex(barColor);
    if (camera) {
      visual.healthBarGroup.lookAt(camera.position);
    }
  }

  visual.chassisGroup.traverse((child) => {
    if (child.isMesh && child.material && 'emissive' in child.material) {
      if (child.material.color.getHex() === 0xfffbeb) return;
      if (child.name.includes('Eye') || child.name.includes('Smile')) return;
      child.material.emissive.setHex(flashHit ? 0xffffff : 0x000000);
      child.material.emissiveIntensity = flashHit ? 0.32 : 0;
    }
  });
}
