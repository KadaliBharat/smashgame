import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createCarFlakeNormalMap,
  createCorrugatedMetalNormalMap,
  createPuddleMaskTexture,
  createRealisticAsphaltMaps,
  createRealisticTurfMaps,
  createSoftContactShadowTexture,
  createWeatheredConcreteMaps,
} from './environmentTextures.js';
import {
  buildEnhancedArenaFloor,
  buildSnowCappedMountainRanges,
  buildStadiumCrowdAndAmbient,
  createEnhancedSkyDome,
  createGroundShadowDecal,
  makeRepeatedTexture,
} from './environmentProps.js';
import { getQualityPreset, getTimeOfDayPreset } from './graphicsQuality.js';

export const ARENA_HALF_SIZE = 55;
export const WALL_HEIGHT = 3.4;
export const ASSET_VERSION = 'v7';

export const PLAYER_SPAWN = Object.freeze({ x: 0, z: 42, yaw: Math.PI });

export const ENEMY_SPAWNS = Object.freeze([
  { id: 'enemy-1', name: 'Blaze', carType: 'truck', color: 0x22c55e, x: -38, z: -38, yaw: Math.PI * 0.25 },
  { id: 'enemy-2', name: 'Viper', carType: 'patrol', color: 0x38bdf8, x: 38, z: -38, yaw: -Math.PI * 0.25 },
  { id: 'enemy-3', name: 'Cobalt', carType: 'buggy', color: 0xff7b24, x: -40, z: 12, yaw: Math.PI * 0.6 },
  { id: 'enemy-4', name: 'Volt', carType: 'bubble', color: 0xfacc15, x: 40, z: 12, yaw: -Math.PI * 0.6 },
]);

export const PICKUP_PADS = Object.freeze([
  { id: 'wp-north', kind: 'weapon', x: 0, z: -18 },
  { id: 'wp-south', kind: 'weapon', x: 0, z: 18 },
  { id: 'wp-west', kind: 'weapon', x: -22, z: 0 },
  { id: 'wp-east', kind: 'weapon', x: 22, z: 0 },
  { id: 'pu-nw', kind: 'powerup', x: -34, z: -22 },
  { id: 'pu-ne', kind: 'powerup', x: 34, z: -22 },
  { id: 'pu-sw', kind: 'powerup', x: -34, z: 32 },
  { id: 'pu-se', kind: 'powerup', x: 34, z: 32 },
]);

export const TURBO_PADS = Object.freeze([
  { id: 'turbo-nw', x: -22, z: -42, dirX: 1, dirZ: 0 },
  { id: 'turbo-ne', x: 22, z: -42, dirX: 1, dirZ: 0 },
  { id: 'turbo-sw', x: -22, z: 42, dirX: -1, dirZ: 0 },
  { id: 'turbo-se', x: 22, z: 42, dirX: -1, dirZ: 0 },
]);

export function detectWebGL2Context(canvas) {
  try {
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    return context || null;
  } catch {
    return null;
  }
}

/**
 * Loads base GLB weapon/prop assets and generates full procedural PBR maps
 * (normal maps, roughness maps, concrete, corrugated steel, and automotive paint flakes).
 */
export async function loadGameAssets(onProgress = () => {}) {
  const gltfLoader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();

  const modelPaths = {
    redToyCar: './models/red-toy-race-car.glb',
    kartChassis: './models/kart_chassis.glb',
    carBubble: './models/car_bubble.glb',
    carBuggy: './models/car_buggy.glb',
    carTruck: './models/car_truck.glb',
    carPatrol: './models/car_patrol.glb',
    carInterceptor: './models/car_interceptor.glb',
    kartWheel: './models/kart_wheel.glb',
    rocketLauncher: './models/rocket_launcher.glb',
    bomb: './models/bomb.glb',
    crate: './models/crate.glb',
    barrier: './models/barrier.glb',
  };

  const texturePaths = {
    arenaFloor: './textures/arena_floor.png',
    asphaltRoad: './textures/asphalt_road.png',
    wallStripes: './textures/wall_stripes.png',
    containerPanel: './textures/container_panel.png',
    crateWood: './textures/crate_wood.png',
    hazardPad: './textures/hazard_pad.png',
    contactShadow: './textures/contact_shadow.png',
  };

  const totalItems = Object.keys(modelPaths).length + Object.keys(texturePaths).length;
  let loadedCount = 0;

  const advance = (label) => {
    loadedCount += 1;
    onProgress(loadedCount / totalItems, label);
  };

  const models = {};
  const textures = {};

  const modelTasks = Object.entries(modelPaths).map(async ([key, url]) => {
    try {
      const gltf = await gltfLoader.loadAsync(`${url}?v=${ASSET_VERSION}`);
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      models[key] = gltf.scene;
    } catch (err) {
      console.warn(`Fallback procedural geometry enabled for ${key}:`, err?.message || err);
      models[key] = null;
    }
    advance(`Loaded ${key}`);
  });

  const textureTasks = Object.entries(texturePaths).map(async ([key, url]) => {
    try {
      const tex = await textureLoader.loadAsync(`${url}?v=${ASSET_VERSION}`);
      tex.colorSpace = THREE.SRGBColorSpace;
      textures[key] = tex;
    } catch (err) {
      console.warn(`Fallback solid material enabled for ${key}:`, err?.message || err);
      textures[key] = null;
    }
    advance(`Loaded ${key}`);
  });

  await Promise.all([...modelTasks, ...textureTasks]);

  const turfMaps = createRealisticTurfMaps(512);
  if (turfMaps.map) textures.arenaFloor = turfMaps.map;
  if (turfMaps.normalMap) textures.arenaFloorNormal = turfMaps.normalMap;

  const asphaltMaps = createRealisticAsphaltMaps(512);
  if (asphaltMaps.map) textures.asphaltRoad = asphaltMaps.map;
  if (asphaltMaps.normalMap) textures.asphaltRoadNormal = asphaltMaps.normalMap;
  if (asphaltMaps.roughnessMap) textures.asphaltRoughness = asphaltMaps.roughnessMap;

  const concreteMaps = createWeatheredConcreteMaps(256);
  if (concreteMaps.map) textures.concreteMap = concreteMaps.map;
  if (concreteMaps.normalMap) textures.concreteNormal = concreteMaps.normalMap;

  textures.metalNormal = createCorrugatedMetalNormalMap(256);
  textures.carFlakeNormal = createCarFlakeNormalMap(128);
  const softShadowTex = createSoftContactShadowTexture(128);
  if (softShadowTex) textures.contactShadow = softShadowTex;
  textures.puddleMask = createPuddleMaskTexture(256);

  return { models, textures };
}

/**
 * Generates an accurate atmospheric PMREM cubemap from the current Time-of-Day sky parameters
 * so metallic paint, smoked glass, alloy rims, and wet tarmac puddles reflect real sky colors.
 */
function bakeSkyEnvironmentMap(pmremGenerator, todPreset) {
  const envScene = new THREE.Scene();
  const sky = createEnhancedSkyDome();
  sky.uniforms.uTopColor.value.setHex(todPreset.skyTop);
  sky.uniforms.uHorizonColor.value.setHex(todPreset.skyHorizon);
  sky.uniforms.uBottomColor.value.setHex(todPreset.skyBottom);
  sky.uniforms.uSunColor.value.setHex(todPreset.sunColor);
  sky.uniforms.uSunDiscColor.value.setHex(todPreset.sunDiscColor);
  sky.uniforms.uSunDir.value.set(...todPreset.sunDir).normalize();
  sky.uniforms.uStarOpacity.value = todPreset.starOpacity;
  envScene.add(sky.mesh);

  // Subtle bright stadium overhead reflection cards for crisp specular highlights on car bodywork
  const cardMat = new THREE.MeshBasicMaterial({
    color: todPreset.id === 'night' ? 0xdbeafe : 0xfff8eb,
  });
  for (const [cx, cz] of [
    [-55, -55],
    [55, -55],
    [-55, 55],
    [55, 55],
  ]) {
    const lampCard = new THREE.Mesh(new THREE.BoxGeometry(12, 4, 2), cardMat);
    lampCard.position.set(cx, 22, cz);
    lampCard.lookAt(0, 0, 0);
    envScene.add(lampCard);
  }

  const rt = pmremGenerator.fromScene(envScene, 0.035);
  sky.mesh.geometry.dispose();
  sky.material.dispose();
  cardMat.dispose();
  return rt.texture;
}

export function createArenaScene(canvas, context, assets) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xa9c3d8, 0.0036);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  let activeTod = getTimeOfDayPreset('day');
  let envTex = bakeSkyEnvironmentMap(pmremGenerator, activeTod);
  scene.environment = envTex;
  scene.environmentIntensity = activeTod.envIntensity;

  const skyDome = createEnhancedSkyDome();
  scene.add(skyDome.mesh);

  const hemiLight = new THREE.HemisphereLight(0x8db8e2, 0x2e3b23, 0.74);
  hemiLight.position.set(0, 70, 0);
  scene.add(hemiLight);

  const sunDir = new THREE.Vector3(0.48, 0.58, 0.36).normalize();
  const sunLight = new THREE.DirectionalLight(0xfff3de, 2.45);
  sunLight.position.copy(sunDir).multiplyScalar(88);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 12;
  sunLight.shadow.camera.far = 190;
  const shadowSpan = 36;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.4;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'ArenaRoot';
  scene.add(arenaGroup);

  const animatedProps = [];
  const themeRefs = { floodLights: [], floodHalos: [], neonTrim: [] };
  const occluders = [];

  const floorRefs = buildEnhancedArenaFloor(
    arenaGroup,
    assets.textures,
    assets.textures.puddleMask,
    ARENA_HALF_SIZE
  );
  buildPerimeterWalls(arenaGroup, assets.textures, animatedProps, themeRefs);
  const obstacles = buildObstacles(arenaGroup, assets.textures, themeRefs, occluders);
  buildSnowCappedMountainRanges(arenaGroup);
  const crowdAmbient = buildStadiumCrowdAndAmbient(arenaGroup, animatedProps);
  buildSpawnAndPickupPads(arenaGroup, assets.textures.hazardPad, animatedProps);
  buildTurboPads(arenaGroup, animatedProps);

  let focusTargetX = PLAYER_SPAWN.x;
  let focusTargetZ = PLAYER_SPAWN.z;

  const updateSunFocus = (tx = 0, tz = 0) => {
    focusTargetX = tx;
    focusTargetZ = tz;
    const snap = 0.5;
    const sx = Math.round(tx / snap) * snap;
    const sz = Math.round(tz / snap) * snap;
    sunLight.target.position.set(sx, 0, sz);
    sunLight.position.set(
      sx + sunDir.x * 88,
      sunDir.y * 88,
      sz + sunDir.z * 88
    );
    sunLight.target.updateMatrixWorld();
  };

  updateSunFocus(PLAYER_SPAWN.x, PLAYER_SPAWN.z);

  return {
    renderer,
    scene,
    sunLight,
    obstacles,
    occluders,
    animatedProps,
    skyDome,

    updateShadowFocus(x, z) {
      updateSunFocus(x, z);
    },

    updateEnvironment(elapsedTime, dt) {
      skyDome.uniforms.uTime.value = elapsedTime;
      crowdAmbient.update(elapsedTime, dt);
    },

    triggerCrowdCheer(duration = 2.4) {
      crowdAmbient.triggerCheer(duration);
    },

    setQualityPreset(preset) {
      const p = typeof preset === 'string' ? getQualityPreset(preset) : preset;
      if (p.shadowMode === 'off') {
        renderer.shadowMap.enabled = false;
      } else {
        renderer.shadowMap.enabled = true;
        const desiredType =
          p.shadowMode === 'vsm' ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
        if (renderer.shadowMap.type !== desiredType) {
          renderer.shadowMap.type = desiredType;
          scene.traverse((obj) => {
            if (obj.material) {
              if (Array.isArray(obj.material)) obj.material.forEach((m) => (m.needsUpdate = true));
              else obj.material.needsUpdate = true;
            }
          });
        }
        sunLight.shadow.blurSamples = p.shadowMode === 'vsm' ? 10 : 6;
        if (sunLight.shadow.mapSize.width !== p.shadowMapSize) {
          sunLight.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
          sunLight.shadow.map?.dispose();
          sunLight.shadow.map = null;
        }
      }

      if (floorRefs.puddleGroup) {
        floorRefs.puddleGroup.visible = Boolean(p.puddles);
      }
      floorRefs.foliage.setDensity(p.turfTufts);
      crowdAmbient.setCrowdStep(p.crowdStep);
      crowdAmbient.setMotesVisible(p.id !== 'low');
    },

    setShadowQuality(level) {
      if (level === 'off') {
        renderer.shadowMap.enabled = false;
      } else {
        renderer.shadowMap.enabled = true;
        const size = level === 'high' ? 2048 : 1024;
        if (sunLight.shadow.mapSize.width !== size) {
          sunLight.shadow.mapSize.set(size, size);
          sunLight.shadow.map?.dispose();
          sunLight.shadow.map = null;
        }
      }
    },

    setTimeOfDay(tod) {
      const nextPreset = getTimeOfDayPreset(tod);
      const changed = nextPreset.id !== activeTod.id;
      activeTod = nextPreset;

      skyDome.uniforms.uTopColor.value.setHex(activeTod.skyTop);
      skyDome.uniforms.uHorizonColor.value.setHex(activeTod.skyHorizon);
      skyDome.uniforms.uBottomColor.value.setHex(activeTod.skyBottom);
      skyDome.uniforms.uSunColor.value.setHex(activeTod.sunColor);
      skyDome.uniforms.uSunDiscColor.value.setHex(activeTod.sunDiscColor);
      sunDir.set(...activeTod.sunDir).normalize();
      skyDome.uniforms.uSunDir.value.copy(sunDir);
      skyDome.uniforms.uStarOpacity.value = activeTod.starOpacity;

      if (changed) {
        const prevEnv = envTex;
        envTex = bakeSkyEnvironmentMap(pmremGenerator, activeTod);
        scene.environment = envTex;
        prevEnv?.dispose();
      }

      scene.fog.color.setHex(activeTod.fogColor);
      scene.fog.density = activeTod.fogDensity;
      scene.environmentIntensity = activeTod.envIntensity;
      renderer.toneMappingExposure = activeTod.exposure;

      hemiLight.color.setHex(activeTod.hemiSkyColor);
      hemiLight.groundColor.setHex(activeTod.hemiGroundColor);
      hemiLight.intensity = activeTod.hemiIntensity;

      sunLight.color.setHex(activeTod.sunLightColor);
      sunLight.intensity = activeTod.sunIntensity;
      updateSunFocus(focusTargetX, focusTargetZ);

      for (const lamp of themeRefs.floodLights) {
        lamp.material.emissiveIntensity = activeTod.floodLightIntensity;
      }
      for (const halo of themeRefs.floodHalos) {
        halo.visible = activeTod.id !== 'day';
        halo.material.opacity = activeTod.id === 'night' ? 0.22 : 0.1;
      }
      for (const neon of themeRefs.neonTrim) {
        neon.material.emissiveIntensity = activeTod.neonIntensity;
      }
      return activeTod;
    },

    setTheme(theme) {
      this.setTimeOfDay(theme === 'night' ? 'night' : 'day');
    },
  };
}

function buildPerimeterWalls(parent, textures, animatedProps, themeRefs) {
  const half = ARENA_HALF_SIZE;
  const thickness = 2.4;
  const fullSpan = half * 2 + thickness * 2;

  const wallMat = new THREE.MeshStandardMaterial({
    map: makeRepeatedTexture(textures.concreteMap || textures.wallStripes, 18, 1, true),
    normalMap: makeRepeatedTexture(textures.concreteNormal, 18, 1, false),
    color: 0xd0d6de,
    roughness: 0.78,
    metalness: 0.08,
  });

  const guardRailMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.34,
    metalness: 0.78,
  });

  const stripLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.3,
    roughness: 0.25,
  });

  const wallConfigs = [
    { x: 0, z: -(half + thickness * 0.5), sx: fullSpan, sz: thickness },
    { x: 0, z: half + thickness * 0.5, sx: fullSpan, sz: thickness },
    { x: -(half + thickness * 0.5), z: 0, sx: thickness, sz: fullSpan },
    { x: half + thickness * 0.5, z: 0, sx: thickness, sz: fullSpan },
  ];

  for (const cfg of wallConfigs) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(cfg.sx, WALL_HEIGHT, cfg.sz), wallMat);
    mesh.position.set(cfg.x, WALL_HEIGHT * 0.5, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);

    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.sx, 0.32, cfg.sz + 0.14),
      guardRailMat
    );
    guard.position.set(cfg.x, WALL_HEIGHT + 0.16, cfg.z);
    parent.add(guard);

    const accent = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.sx * 0.98, 0.1, cfg.sz + 0.2),
      stripLightMat
    );
    accent.position.set(cfg.x, WALL_HEIGHT - 0.15, cfg.z);
    parent.add(accent);
    themeRefs.neonTrim.push(accent);
  }

  // Realistic Lattice/Tubular Stadium Floodlight Towers
  const towerGeo = new THREE.CylinderGeometry(2.2, 2.8, 7.2, 14);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1c2330, roughness: 0.45, metalness: 0.65 });
  const mastGeo = new THREE.CylinderGeometry(0.38, 0.56, 9.2, 12);
  const lampBarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3d1,
    emissiveIntensity: 0.35,
    roughness: 0.15,
  });
  const beaconGeo = new THREE.SphereGeometry(0.55, 10, 8);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff6b35,
    emissive: 0xff5500,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfff0d4,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const corners = [
    [-half - 1.4, -half - 1.4, Math.PI * 0.25],
    [half + 1.4, -half - 1.4, -Math.PI * 0.25],
    [-half - 1.4, half + 1.4, Math.PI * 0.75],
    [half + 1.4, half + 1.4, -Math.PI * 0.75],
  ];
  for (const [cx, cz, faceAngle] of corners) {
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(cx, 3.6, cz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    parent.add(tower);

    const mast = new THREE.Mesh(mastGeo, towerMat);
    mast.position.set(cx, 11.6, cz);
    parent.add(mast);

    const lightPanel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.85, 0.55), lampBarMat);
    lightPanel.position.set(cx, 15.6, cz);
    lightPanel.rotation.y = faceAngle;
    parent.add(lightPanel);
    themeRefs.floodLights.push(lightPanel);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(9.0, 20, 14, 1, true), haloMat.clone());
    cone.position.set(cx * 0.85, 7.6, cz * 0.85);
    cone.rotation.z = cx > 0 ? 0.55 : -0.55;
    cone.rotation.x = cz > 0 ? -0.55 : 0.55;
    cone.visible = false;
    parent.add(cone);
    themeRefs.floodHalos.push(cone);

    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(cx, 16.9, cz);
    parent.add(beacon);
    animatedProps.push({ type: 'beacon', object: beacon });
  }
}

function buildConcreteJerseyBarrier(parent, obs, textures) {
  const group = new THREE.Group();
  group.position.set(obs.x, 0, obs.z);
  group.rotation.y = obs.rotY || 0;

  const isRotated = Math.abs(obs.rotY || 0) > 0.2;
  const length = isRotated ? obs.sz : obs.sx;
  const depth = isRotated ? obs.sx : obs.sz;

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap || null,
    normalMap: textures.concreteNormal || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xc2c8d1,
    roughness: 0.85,
    metalness: 0.05,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.58,
  });

  // Stepped realistic Jersey profile (wide base skirt + tapered upper wall + steel cap strip)
  const base = new THREE.Mesh(new THREE.BoxGeometry(length, 0.55, depth), concreteMat);
  base.position.y = 0.275;
  base.castShadow = true;
  base.receiveShadow = true;

  const wall = new THREE.Mesh(new THREE.BoxGeometry(length * 0.98, obs.sy - 0.55, depth * 0.62), concreteMat);
  wall.position.y = 0.55 + (obs.sy - 0.55) * 0.5;
  wall.castShadow = true;
  wall.receiveShadow = true;

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(length * 0.985, 0.22, depth * 0.65), hazardMat);
  stripe.position.y = obs.sy - 0.24;

  const shadow = createGroundShadowDecal(textures.contactShadow, length * 1.24, depth * 1.45, 0.78);
  group.add(shadow, base, wall, stripe);
  parent.add(group);
}

function addTireStackAndDrums(parent, x, z, height, shadowTex) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x171a21, roughness: 0.9, metalness: 0.04 });
  const tireMatAccent = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.72 });
  const drumMat = new THREE.MeshStandardMaterial({ color: 0x3f4a5a, roughness: 0.42, metalness: 0.65 });
  const drumBandMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.2 });

  const offsets = [
    [-0.85, 0.35, -0.75],
    [0.85, 0.35, -0.75],
    [-0.45, 1.0, -0.35],
    [0.0, 0.35, 0.85],
  ];
  offsets.forEach(([ox, oy, oz], idx) => {
    const mat = idx === 2 ? tireMatAccent : rubberMat;
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.28, 12, 18), mat);
    tire.rotation.x = Math.PI * 0.5;
    tire.position.set(ox, Math.min(oy, height), oz);
    tire.castShadow = true;
    tire.receiveShadow = true;
    group.add(tire);
  });

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 1.42, 16), drumMat);
  drum.position.set(0.62, 0.71, 0.52);
  drum.castShadow = true;
  drum.receiveShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.2, 16), drumBandMat);
  band.position.set(0.62, 0.71, 0.52);
  group.add(drum, band);

  const shadow = createGroundShadowDecal(shadowTex, 4.4, 4.4, 0.78);
  group.add(shadow);
  parent.add(group);
  return group;
}

function buildArmoredPillar(parent, obs, textures, themeRefs) {
  const group = new THREE.Group();
  group.position.set(obs.x, 0, obs.z);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap || null,
    normalMap: textures.concreteNormal || null,
    color: 0x475569,
    roughness: 0.78,
    metalness: 0.15,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.8, 0.8),
    color: obs.color,
    roughness: 0.44,
    metalness: 0.52,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.3,
    roughness: 0.3,
    metalness: 0.4,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.45, 0.65, 12), concreteMat);
  base.position.y = 0.32;
  base.castShadow = true;
  base.receiveShadow = true;

  const core = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, obs.sy - 0.55, 12), bodyMat);
  core.position.y = 0.65 + (obs.sy - 0.55) * 0.5;
  core.castShadow = true;
  core.receiveShadow = true;

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.22, 12), collarMat);
  collar.position.y = obs.sy - 0.25;
  themeRefs.neonTrim.push(collar);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.85, 0.48, 12), concreteMat);
  cap.position.y = obs.sy + 0.14;
  cap.castShadow = true;

  const shadow = createGroundShadowDecal(textures.contactShadow, obs.sx * 1.45, obs.sz * 1.45, 0.82);
  group.add(shadow, base, core, collar, cap);
  parent.add(group);
  return { group, materials: [concreteMat, bodyMat, collarMat] };
}

function buildCargoContainer(parent, obs, textures) {
  const group = new THREE.Group();
  group.position.set(obs.x, 0, obs.z);

  const steelMat = new THREE.MeshStandardMaterial({
    map: textures.containerPanel || null,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: obs.color,
    roughness: 0.46,
    metalness: 0.55,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.52, metalness: 0.68 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(obs.sx, obs.sy, obs.sz), steelMat);
  box.position.y = obs.sy * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);

  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(obs.sx + 0.25, 0.24, obs.sz + 0.25), frameMat);
  topFrame.position.y = obs.sy + 0.08;
  const botFrame = new THREE.Mesh(new THREE.BoxGeometry(obs.sx + 0.25, 0.28, obs.sz + 0.25), frameMat);
  botFrame.position.y = 0.14;

  const shadow = createGroundShadowDecal(textures.contactShadow, obs.sx * 1.35, obs.sz * 1.35, 0.82);
  group.add(shadow, topFrame, botFrame);

  parent.add(group);
  return { group, materials: [steelMat, frameMat] };
}

function buildArchway(parent, x, z, bannerColor, textures, themeRefs, occluders) {
  const pillarSpan = 17.5;
  const pillarWidth = 2.1;
  const pillarHeight = 8.6;
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.4,
    metalness: 0.72,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: bannerColor,
    emissive: bannerColor,
    emissiveIntensity: 0.35,
    roughness: 0.34,
    metalness: 0.35,
  });

  const leftX = x - pillarSpan * 0.5;
  const rightX = x + pillarSpan * 0.5;
  const archGroup = new THREE.Group();

  for (const px of [leftX, rightX]) {
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(pillarWidth * 0.5, pillarWidth * 0.58, pillarHeight, 12),
      pillarMat
    );
    col.position.set(px, pillarHeight * 0.5, z);
    col.castShadow = true;
    col.receiveShadow = true;
    archGroup.add(col);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(pillarWidth * 0.62, pillarWidth * 0.62, 0.65, 12),
      stripeMat
    );
    band.position.set(px, 2.2, z);
    archGroup.add(band);
    themeRefs.neonTrim.push(band);

    const shadow = createGroundShadowDecal(textures.contactShadow, pillarWidth * 2.1, pillarWidth * 2.1, 0.8);
    shadow.position.set(px, 0.017, z);
    archGroup.add(shadow);
  }

  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(pillarSpan + pillarWidth, 1.15, 2.0),
    pillarMat
  );
  bridge.position.set(x, pillarHeight - 0.3, z);
  bridge.castShadow = true;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(pillarSpan - 1.2, 0.42, 2.08), stripeMat);
  banner.position.set(x, pillarHeight - 0.3, z);
  archGroup.add(bridge, banner);
  themeRefs.neonTrim.push(banner);

  parent.add(archGroup);

  const lSpec = { id: `arch-l-${z}`, x: leftX, z, sx: pillarWidth, sy: pillarHeight, sz: pillarWidth, kind: 'arch-pillar' };
  const rSpec = { id: `arch-r-${z}`, x: rightX, z, sx: pillarWidth, sy: pillarHeight, sz: pillarWidth, kind: 'arch-pillar' };
  occluders.push({
    x,
    z,
    radius: pillarSpan * 0.55,
    height: pillarHeight,
    materials: [pillarMat, stripeMat],
    outlines: [],
  });

  return [lSpec, rSpec];
}

function buildObstacles(parent, textures, themeRefs, occluders) {
  const specs = [
    { id: 'pillar-nw', x: -15, z: -15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0xb45309, kind: 'pillar' },
    { id: 'pillar-ne', x: 15, z: -15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0x334155, kind: 'pillar' },
    { id: 'pillar-sw', x: -15, z: 15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0x334155, kind: 'pillar' },
    { id: 'pillar-se', x: 15, z: 15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0xb45309, kind: 'pillar' },

    { id: 'barrier-nw', x: -18, z: -32, sx: 7.4, sy: 2.1, sz: 2.2, kind: 'barrier', rotY: 0 },
    { id: 'barrier-ne', x: 18, z: -32, sx: 7.4, sy: 2.1, sz: 2.2, kind: 'barrier', rotY: 0 },
    { id: 'barrier-sw', x: -18, z: 32, sx: 7.4, sy: 2.1, sz: 2.2, kind: 'barrier', rotY: 0 },
    { id: 'barrier-se', x: 18, z: 32, sx: 7.4, sy: 2.1, sz: 2.2, kind: 'barrier', rotY: 0 },
    { id: 'barrier-w', x: -29, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, kind: 'barrier', rotY: Math.PI * 0.5 },
    { id: 'barrier-e', x: 29, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, kind: 'barrier', rotY: Math.PI * 0.5 },

    { id: 'tires-nw', x: -25, z: -25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-ne', x: 25, z: -25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-sw', x: -25, z: 25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-se', x: 25, z: 25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },

    { id: 'flank-w', x: -45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x374151, kind: 'bunker' },
    { id: 'flank-e', x: 45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x3f4e3c, kind: 'bunker' },
  ];

  const obstacles = [];

  for (const obs of specs) {
    if (obs.kind === 'barrier') {
      buildConcreteJerseyBarrier(parent, obs, textures);
    } else if (obs.kind === 'tires') {
      addTireStackAndDrums(parent, obs.x, obs.z, obs.sy, textures.contactShadow);
    } else if (obs.kind === 'pillar') {
      const pInfo = buildArmoredPillar(parent, obs, textures, themeRefs);
      occluders.push({ x: obs.x, z: obs.z, radius: 3.2, height: obs.sy, materials: pInfo.materials, outlines: [] });
    } else {
      const cInfo = buildCargoContainer(parent, obs, textures);
      occluders.push({ x: obs.x, z: obs.z, radius: 3.8, height: obs.sy, materials: cInfo.materials, outlines: [] });
    }

    obstacles.push(toObstacleBox(obs));
  }

  const archPillars = [
    ...buildArchway(parent, 0, -45, 0xd97706, textures, themeRefs, occluders),
    ...buildArchway(parent, 0, 38, 0x0284c7, textures, themeRefs, occluders),
  ];
  for (const ap of archPillars) {
    obstacles.push(toObstacleBox(ap));
  }

  return obstacles;
}

function toObstacleBox(obs) {
  return {
    id: obs.id,
    x: obs.x,
    z: obs.z,
    halfX: obs.sx * 0.5,
    halfZ: obs.sz * 0.5,
    minX: obs.x - obs.sx * 0.5,
    maxX: obs.x + obs.sx * 0.5,
    minZ: obs.z - obs.sz * 0.5,
    maxZ: obs.z + obs.sz * 0.5,
    height: obs.sy,
    kind: obs.kind,
  };
}

function buildSpawnAndPickupPads(parent, hazardTex, animatedProps) {
  const padGeo = new THREE.CylinderGeometry(1.75, 1.9, 0.1, 24);
  const ringGeo = new THREE.RingGeometry(1.9, 2.28, 30);

  const addPadWithHalo = (x, z, color, emissiveColor) => {
    const pad = new THREE.Mesh(
      padGeo,
      new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        emissive: emissiveColor,
        emissiveIntensity: 0.25,
        map: hazardTex || null,
        roughness: 0.45,
        metalness: 0.5,
      })
    );
    pad.position.set(x, 0.05, z);
    parent.add(pad);

    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Mesh(ringGeo, haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(x, 0.036, z);
    parent.add(halo);
    animatedProps.push({
      type: 'respawnRing',
      object: halo,
      material: haloMat,
      phase: x * 0.15 + z * 0.1,
    });
  };

  addPadWithHalo(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0x22c55e, 0x15803d);

  for (const sp of ENEMY_SPAWNS) {
    addPadWithHalo(sp.x, sp.z, sp.color, sp.color);
  }

  for (const pad of PICKUP_PADS) {
    const color = pad.kind === 'weapon' ? 0xf59e0b : 0x38bdf8;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.45, 0.09, 20),
      new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        emissive: color,
        emissiveIntensity: 0.24,
        map: hazardTex || null,
        roughness: 0.45,
        metalness: 0.5,
      })
    );
    mesh.position.set(pad.x, 0.045, pad.z);
    parent.add(mesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.48, 1.78, 26), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, 0.034, pad.z);
    parent.add(ring);
    animatedProps.push({
      type: 'respawnRing',
      object: ring,
      material: ringMat,
      phase: pad.x * 0.2,
    });
  }
}

function buildTurboPads(parent, animatedProps) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.36,
    metalness: 0.65,
  });

  TURBO_PADS.forEach((pad, idx) => {
    const group = new THREE.Group();
    group.position.set(pad.x, 0.04, pad.z);
    group.rotation.y = Math.atan2(pad.dirX, pad.dirZ);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 5.2), baseMat);
    group.add(frame);

    const chevronMats = [];
    for (let cIdx = 0; cIdx < 3; cIdx += 1) {
      const cz = -1.4 + cIdx * 1.4;
      const chevronMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      const bar = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.85, 3), chevronMat);
      bar.rotation.x = Math.PI * 0.5;
      bar.scale.set(1, 1, 0.12);
      bar.position.set(0, 0.055, cz);
      group.add(bar);
      chevronMats.push({ mat: chevronMat, offset: cIdx * 0.85 });
    }

    parent.add(group);
    animatedProps.push({
      type: 'boostPadWave',
      chevrons: chevronMats,
      phase: idx * 0.7,
    });
  });
}
