import * as THREE from 'three';
import { getCarSpec } from './cars.js';
import {
  createCarbonTrimMaterial,
  createChromeMaterial,
  createRealisticAutoPaintMaterial,
  createSmokedGlassMaterial,
} from './carMaterials.js';
import { buildRealisticChassis, buildRealisticWheelAssembly } from './carModelsRealistic.js';
import { createAnimatedShieldDome } from './vfx.js';

/**
 * Builds sleek realistic PBR motorsport vehicles with automotive clearcoat + micro-flake paint,
 * smoked laminated glass, brushed alloy 5-spoke wheels, LED lights, suspension roll/pitch,
 * turret mount, contact shadows, and animated tactical shield dome.
 */
export function buildKartVisual(assets, options) {
  const { bodyColor, carType = 'racer', showHealthBar = false } = options;
  const spec = getCarSpec(carType);
  const root = new THREE.Group();
  root.scale.setScalar(1.12);

  const animPivot = new THREE.Group();
  root.add(animPivot);

  const paintMat = createRealisticAutoPaintMaterial(bodyColor, assets.textures?.carFlakeNormal || null);
  const chromeMat = createChromeMaterial();
  const carbonMat = createCarbonTrimMaterial();
  const glassMat = createSmokedGlassMaterial();

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfff8e6,
    emissiveIntensity: 0.95,
    roughness: 0.15,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const chassisData = buildRealisticChassis(carType, {
    paintMat,
    chromeMat,
    carbonMat,
    glassMat,
    headlightMat,
    taillightMat,
  });
  const chassisGroup = chassisData.group;
  animPivot.add(chassisGroup);

  // Realistic 4-Wheel Alloy Suspension & Steering Hubs (also carries fixed red brake calipers)
  const steerPivots = [];
  const wheelMeshes = [];
  const wheelScale = carType === 'truck' ? 1.15 : carType === 'buggy' ? 1.08 : 0.96;
  const wheelY = 0.37 * wheelScale;
  const trackX = carType === 'truck' ? 0.94 : carType === 'buggy' ? 0.9 : 0.84;
  const baseZ = carType === 'truck' ? 1.02 : carType === 'bubble' ? 0.88 : 0.98;

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.35,
    metalness: 0.3,
  });
  const caliperGeo = new THREE.BoxGeometry(0.14 * wheelScale, 0.18 * wheelScale, 0.22 * wheelScale);

  const wheelCoords = [
    { x: -trackX, y: wheelY, z: baseZ, front: true, left: true },
    { x: trackX, y: wheelY, z: baseZ, front: true, left: false },
    { x: -trackX - 0.02, y: wheelY, z: -baseZ, front: false, left: true },
    { x: trackX + 0.02, y: wheelY, z: -baseZ, front: false, left: false },
  ];

  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);

    const wheelObj = buildRealisticWheelAssembly(wheelScale, chromeMat, carbonMat);
    pivot.add(wheelObj);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wc.left ? 0.08 : -0.08, 0.04, -0.14 * wheelScale);
    pivot.add(caliper);

    root.add(pivot);
    if (wc.front) steerPivots.push(pivot);
    wheelMeshes.push(wheelObj);
  }

  // Roof Tactical Metallic Weapon Turret
  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, carType === 'truck' ? 1.24 : carType === 'buggy' ? 1.24 : 1.04, -0.2);

  if (assets.models?.rocketLauncher) {
    const launcher = assets.models.rocketLauncher.clone();
    launcher.scale.set(0.84, 0.84, 0.84);
    launcher.traverse((c) => {
      if (c.isMesh) {
        c.material = c.material.clone();
        c.material.metalness = 0.72;
        c.material.roughness = 0.34;
        c.castShadow = true;
      }
    });
    turretPivot.add(launcher);
  } else {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 0.88, 12),
      chromeMat
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.18, 0.25);
    turretPivot.add(barrel);
  }
  animPivot.add(turretPivot);

  // Soft Ground Contact Shadow under vehicle
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.95, 4.05),
    new THREE.MeshBasicMaterial({
      map: assets.textures?.contactShadow || null,
      color: assets.textures?.contactShadow ? 0xffffff : 0x05080f,
      transparent: true,
      opacity: assets.textures?.contactShadow ? 0.94 : 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.028;
  root.add(contactShadow);

  // Subtle realistic ground underglow accent at night
  const underglowMat = new THREE.MeshBasicMaterial({
    map: assets.textures?.contactShadow || null,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.1), underglowMat);
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.034;
  root.add(underglowMesh);

  // Realistic Afterburner Exhaust Jets (warm orange/amber core on nitro)
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
  });
  const flameGeo = new THREE.ConeGeometry(0.11, 0.72, 10);
  flameGeo.rotateX(-Math.PI * 0.5);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-0.38, chassisData.exhaustY, chassisData.exhaustZ - 0.35);
  flameLeft.visible = false;

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(0.38, chassisData.exhaustY, chassisData.exhaustZ - 0.35);
  flameRight.visible = false;
  animPivot.add(flameLeft, flameRight);

  // Tactical Energy Shield Dome
  const shieldMesh = createAnimatedShieldDome(2.35);
  root.add(shieldMesh);

  // Sleek Minimal 3D Health Bar above Enemy Vehicles
  let healthBarFill = null;
  let healthBarGroup = null;
  if (showHealthBar) {
    healthBarGroup = new THREE.Group();
    healthBarGroup.position.set(0, carType === 'truck' ? 2.65 : 2.35, 0);

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 0.22),
      new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide })
    );
    healthBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.94, 0.13),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
    );
    healthBarFill.position.z = 0.015;
    healthBarGroup.add(bg, healthBarFill);
    root.add(healthBarGroup);
  }

  const animState = {
    prevSpeed: 0,
    bouncePhase: Math.random() * Math.PI * 2,
    roll: 0,
    pitch: 0,
    impactJolt: 0,
    impactVel: 0,
    headlightBaseIntensity: 0.95,
  };

  return {
    root,
    animPivot,
    chassisGroup,
    turretPivot,
    steerPivots,
    wheelMeshes,
    flameLeft,
    flameRight,
    shieldMesh,
    healthBarGroup,
    healthBarFill,
    headlightMat,
    taillightMat,
    underglowMat,
    paintMaterials: [paintMat],
    outlines: [],
    animState,
    spec,
    triggerSquash(amount = 0.14) {
      // Stiff realistic chassis suspension shock jolt instead of rubbery stretch
      animState.impactJolt = Math.min(0.18, Math.max(animState.impactJolt, amount * 0.55));
      animState.impactVel = 0;
    },
    triggerMood() {},
    triggerShieldRipple(dirX, dirZ, yaw) {
      shieldMesh.userData.triggerHitRipple?.(dirX, dirZ, yaw);
    },
    setOutlinesEnabled() {},
    setRimEnabled() {},
    setLightIntensity(headlightIntensity, neonMult = 1.0) {
      animState.headlightBaseIntensity = headlightIntensity;
      headlightMat.emissiveIntensity = headlightIntensity;
      underglowMat.opacity = Math.min(0.28, 0.08 * neonMult);
    },
  };
}

/**
 * Synchronizes chassis transforms, spinning/steering alloy wheels, suspension roll/dive,
 * dynamic LED brake lights, shield dome shader, and hit flash.
 */
export function syncKartVisual(
  visual,
  physics,
  worldAimYaw,
  hasShield,
  alive,
  flashHit,
  healthRatio = 1,
  camera = null,
  extra = {}
) {
  visual.root.visible = alive;
  if (!alive) return;

  const dt = Math.max(0.001, Math.min(0.05, extra.dt ?? 1 / 60));
  const st = visual.animState;

  visual.root.position.set(physics.x, physics.y, physics.z);
  visual.root.rotation.y = physics.yaw;
  visual.turretPivot.rotation.y = worldAimYaw - physics.yaw;

  for (const pivot of visual.steerPivots) {
    pivot.rotation.y = physics.steerAngle;
  }
  for (const wheel of visual.wheelMeshes) {
    wheel.rotation.x = physics.wheelSpin;
  }

  // Realistic suspension micro-road texture vibration, corner roll, and brake pitch dive
  const speedNorm = Math.min(1.2, Math.abs(physics.speed || 0) / 18);
  st.bouncePhase += dt * (6.0 + speedNorm * 22.0);
  const suspensionY = Math.sin(st.bouncePhase) * (0.005 + speedNorm * 0.012);

  const targetRoll = -(physics.steerAngle || 0) * speedNorm * 0.11;
  const accel = ((physics.speed || 0) - st.prevSpeed) / dt;
  st.prevSpeed = physics.speed || 0;
  const targetPitch = Math.max(-0.055, Math.min(0.055, -accel * 0.0016));

  const smoothAlpha = Math.min(1, dt * 11);
  st.roll += (targetRoll - st.roll) * smoothAlpha;
  st.pitch += (targetPitch - st.pitch) * smoothAlpha;

  const springForce = -140 * st.impactJolt - 14 * st.impactVel;
  st.impactVel += springForce * dt;
  st.impactJolt += st.impactVel * dt;
  if (Math.abs(st.impactJolt) < 0.001 && Math.abs(st.impactVel) < 0.005) {
    st.impactJolt = 0;
    st.impactVel = 0;
  }

  visual.animPivot.position.y = suspensionY - Math.max(0, st.impactJolt) * 0.25;
  visual.animPivot.rotation.z = st.roll;
  visual.animPivot.rotation.x = st.pitch + st.impactJolt * 0.22;

  const isBrakingOrRev = extra.isBraking || (physics.speed || 0) < -0.6;
  if (visual.taillightMat) {
    visual.taillightMat.emissiveIntensity = isBrakingOrRev
      ? 2.8
      : Math.max(0.65, st.headlightBaseIntensity * 0.8);
  }

  const boosting = Boolean(physics.isBoosting);
  visual.flameLeft.visible = boosting;
  visual.flameRight.visible = boosting;
  if (boosting) {
    const pulse = 0.82 + Math.random() * 0.45;
    visual.flameLeft.scale.set(1, 1, pulse);
    visual.flameRight.scale.set(1, 1, pulse);
  }

  visual.shieldMesh.visible = hasShield;
  if (hasShield && visual.shieldMesh.userData?.shieldUniforms) {
    const u = visual.shieldMesh.userData.shieldUniforms;
    u.uTime.value += dt;
    u.uHitAge.value = Math.min(10.0, u.uHitAge.value + dt);
  }

  if (visual.healthBarGroup && visual.healthBarFill) {
    const clamped = Math.max(0.01, Math.min(1, healthRatio));
    visual.healthBarFill.scale.x = clamped;
    visual.healthBarFill.position.x = -(1 - clamped) * 0.97;
    const barColor = clamped > 0.55 ? 0x22c55e : clamped > 0.28 ? 0xf59e0b : 0xef4444;
    visual.healthBarFill.material.color.setHex(barColor);
    if (camera) {
      visual.healthBarGroup.lookAt(camera.position);
    }
  }

  for (const paintMat of visual.paintMaterials) {
    paintMat.emissive.setHex(flashHit ? 0xffffff : 0x000000);
    paintMat.emissiveIntensity = flashHit ? 0.22 : 0;
  }
}
