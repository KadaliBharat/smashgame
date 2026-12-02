import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const ARENA_HALF_SIZE = 55;
export const WALL_HEIGHT = 3.4;
export const ASSET_VERSION = 'v4';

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

/**
 * Checks whether WebGL 2 is supported by the browser canvas.
 * @param {HTMLCanvasElement} canvas
 * @returns {WebGL2RenderingContext | null}
 */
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
 * Loads GLB models and textures with graceful procedural fallbacks.
 * @param {(progress: number, label: string) => void} [onProgress]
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
    wallStripes: './textures/wall_stripes.png',
    crateWood: './textures/crate_wood.png',
    hazardPad: './textures/hazard_pad.png',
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

  return { models, textures };
}

/**
 * Creates the WebGLRenderer, Three.js Scene, lighting, and cartoon battle stadium.
 * @param {HTMLCanvasElement} canvas
 * @param {WebGL2RenderingContext} context
 * @param {{ models: Record<string, THREE.Object3D|null>, textures: Record<string, THREE.Texture|null> }} assets
 */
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
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5ec8ff);
  scene.fog = new THREE.Fog(0x7cd8ff, 95, 225);

  const hemiLight = new THREE.HemisphereLight(0xeef8ff, 0x2c6e49, 0.9);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff6dc, 1.85);
  sunLight.position.set(48, 72, 36);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 180;
  const d = 66;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);

  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'ArenaRoot';
  scene.add(arenaGroup);

  const animatedProps = [];
  const themeRefs = { floodLights: [], neonTrim: [] };

  buildArenaFloor(arenaGroup, assets.textures.arenaFloor);
  buildPerimeterWalls(arenaGroup, assets.textures.wallStripes, animatedProps, themeRefs);
  const obstacles = buildObstacles(arenaGroup, assets.models.barrier, themeRefs);
  buildDecorations(arenaGroup, animatedProps);
  buildSpawnAndPickupPads(arenaGroup, assets.textures.hazardPad);
  buildTurboPads(arenaGroup, animatedProps);

  return {
    renderer,
    scene,
    sunLight,
    obstacles,
    animatedProps,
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
    setTheme(theme) {
      const isNight = theme === 'night';
      scene.background.setHex(isNight ? 0x0b1530 : 0x5ec8ff);
      scene.fog.color.setHex(isNight ? 0x101c3e : 0x7cd8ff);
      hemiLight.intensity = isNight ? 0.55 : 0.9;
      hemiLight.color.setHex(isNight ? 0x60a5fa : 0xeef8ff);
      sunLight.intensity = isNight ? 0.95 : 1.85;
      sunLight.color.setHex(isNight ? 0xc7d2fe : 0xfff6dc);

      for (const lamp of themeRefs.floodLights) {
        lamp.material.emissiveIntensity = isNight ? 1.4 : 0.6;
      }
      for (const neon of themeRefs.neonTrim) {
        neon.material.emissiveIntensity = isNight ? 0.95 : 0.35;
      }
    },
  };
}

function buildArenaFloor(parent, floorTexture) {
  const size = ARENA_HALF_SIZE * 2;
  let floorMat;
  if (floorTexture) {
    const tex = floorTexture.clone();
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    floorMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.8,
      metalness: 0.04,
    });
  } else {
    floorMat = new THREE.MeshStandardMaterial({ color: 0x3eb45f, roughness: 0.8 });
  }

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  parent.add(floorMesh);

  // Outer grassy surround beyond arena walls
  const outerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({ color: 0x256d3d, roughness: 0.92 })
  );
  outerMesh.rotation.x = -Math.PI / 2;
  outerMesh.position.y = -0.06;
  parent.add(outerMesh);

  // Asphalt outer racing track loop & cross-battle avenues
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
  const trackSegments = [
    { x: 0, z: -42, w: 94, d: 11 }, // North straight
    { x: 0, z: 42, w: 94, d: 11 }, // South straight
    { x: -42, z: 0, w: 11, d: 74 }, // West straight
    { x: 42, z: 0, w: 11, d: 74 }, // East straight
    { x: 0, z: 0, w: 9.5, d: 74 }, // Center N-S avenue
    { x: 0, z: 0, w: 74, d: 9.5 }, // Center E-W avenue
  ];

  for (const seg of trackSegments) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, seg.d), asphaltMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(seg.x, 0.012, seg.z);
    road.receiveShadow = true;
    parent.add(road);
  }

  // Colorful quadrant turf markers to visually distinguish arena corners
  const zoneSpecs = [
    { x: -27, z: -27, color: 0xf97316 },
    { x: 27, z: -27, color: 0x3b82f6 },
    { x: -27, z: 27, color: 0xa855f7 },
    { x: 27, z: 27, color: 0x22c55e },
  ];
  for (const zc of zoneSpecs) {
    const ringZone = new THREE.Mesh(
      new THREE.RingGeometry(5.6, 6.6, 24),
      new THREE.MeshStandardMaterial({ color: zc.color, roughness: 0.5, side: THREE.DoubleSide })
    );
    ringZone.rotation.x = -Math.PI / 2;
    ringZone.position.set(zc.x, 0.016, zc.z);
    parent.add(ringZone);
  }

  // Dashed lane lines along the track loop & cross avenues
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const dashGeoH = new THREE.PlaneGeometry(3.2, 0.45);
  const dashGeoV = new THREE.PlaneGeometry(0.45, 3.2);

  for (let offset = -36; offset <= 36; offset += 8) {
    for (const zRoad of [-42, 42]) {
      const dash = new THREE.Mesh(dashGeoH, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(offset, 0.02, zRoad);
      parent.add(dash);
    }
    for (const xRoad of [-42, 42]) {
      const dash = new THREE.Mesh(dashGeoV, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(xRoad, 0.02, offset);
      parent.add(dash);
    }
  }

  // Red/White racing rumble curbs on outer corners
  const curbRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.65 });
  const curbWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const cornerCurbs = [
    [-49, -49],
    [49, -49],
    [-49, 49],
    [49, 49],
  ];
  for (const [cx, cz] of cornerCurbs) {
    const sx = cx < 0 ? 1 : -1;
    const sz = cz < 0 ? 1 : -1;
    for (let i = 0; i < 4; i += 1) {
      const mat = i % 2 === 0 ? curbRed : curbWhite;
      const pieceA = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.4), mat);
      pieceA.position.set(cx + sx * i * 2.7, 0.04, cz);
      parent.add(pieceA);

      const pieceB = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 2.6), mat);
      pieceB.position.set(cx, 0.04, cz + sz * i * 2.7);
      parent.add(pieceB);
    }
  }

  // Center Arena Battle Octagon Emblem
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(11.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 })
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.rotation.z = Math.PI / 8;
  plaza.position.y = 0.018;
  plaza.receiveShadow = true;
  parent.add(plaza);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(8.8, 10.6, 36),
    new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.45, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  ring.receiveShadow = true;
  parent.add(ring);

  const centerHex = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 6),
    new THREE.MeshStandardMaterial({ color: 0xff4d3d, roughness: 0.5 })
  );
  centerHex.rotation.x = -Math.PI / 2;
  centerHex.position.y = 0.026;
  centerHex.receiveShadow = true;
  parent.add(centerHex);
}

function buildPerimeterWalls(parent, wallTexture, animatedProps, themeRefs) {
  const half = ARENA_HALF_SIZE;
  const thickness = 2.4;
  const fullSpan = half * 2 + thickness * 2;

  let wallMat;
  if (wallTexture) {
    const tex = wallTexture.clone();
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(22, 1);
    wallMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.55,
      metalness: 0.08,
    });
  } else {
    wallMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 });
  }

  const wallConfigs = [
    { x: 0, z: -(half + thickness * 0.5), sx: fullSpan, sz: thickness },
    { x: 0, z: half + thickness * 0.5, sx: fullSpan, sz: thickness },
    { x: -(half + thickness * 0.5), z: 0, sx: thickness, sz: fullSpan },
    { x: half + thickness * 0.5, z: 0, sx: thickness, sz: fullSpan },
  ];

  const neonRailMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  for (const cfg of wallConfigs) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.sx, WALL_HEIGHT, cfg.sz),
      wallMat
    );
    mesh.position.set(cfg.x, WALL_HEIGHT * 0.5, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);

    // Top glowing stadium rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(cfg.sx, 0.32, cfg.sz + 0.2), neonRailMat);
    rail.position.set(cfg.x, WALL_HEIGHT + 0.16, cfg.z);
    parent.add(rail);
    themeRefs.neonTrim.push(rail);
  }

  // Colorful stadium banner boards along perimeter walls
  const bannerColors = [0xfacc15, 0x38bdf8, 0xf97316, 0x22c55e, 0xa855f7];
  for (let i = -36; i <= 36; i += 18) {
    const color = bannerColors[Math.abs(i / 18) % bannerColors.length];
    const bannerMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
    const northBoard = new THREE.Mesh(new THREE.BoxGeometry(10, 1.3, 0.3), bannerMat);
    northBoard.position.set(i, 4.3, -(half + 1.2));
    parent.add(northBoard);

    const southBoard = new THREE.Mesh(new THREE.BoxGeometry(10, 1.3, 0.3), bannerMat);
    southBoard.position.set(-i, 4.3, half + 1.2);
    parent.add(southBoard);
  }

  // 4 Corner Floodlight Towers & Rotating Beacons
  const towerGeo = new THREE.CylinderGeometry(2.6, 3.1, 7.2, 10);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });
  const mastGeo = new THREE.CylinderGeometry(0.45, 0.65, 8.5, 8);
  const lampBarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const beaconGeo = new THREE.OctahedronGeometry(1.15, 0);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffd43b,
    emissive: 0xffa000,
    emissiveIntensity: 0.55,
    roughness: 0.25,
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
    mast.position.set(cx, 11.2, cz);
    parent.add(mast);

    const lightPanel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 0.7), lampBarMat);
    lightPanel.position.set(cx, 14.8, cz);
    lightPanel.rotation.y = faceAngle;
    parent.add(lightPanel);
    themeRefs.floodLights.push(lightPanel);

    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(cx, 8.3, cz);
    parent.add(beacon);
    animatedProps.push({ type: 'beacon', object: beacon });
  }
}

function addTireStack(parent, x, z, height = 2.2) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const tireMatDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const tireMatRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 });
  const tireMatWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });

  const offsets = [
    [-0.9, 0.35, -0.8],
    [0.9, 0.35, -0.8],
    [0.0, 0.35, 0.9],
    [-0.5, 1.0, 0.0],
    [0.5, 1.0, 0.0],
    [0.0, 1.65, 0.0],
  ];
  offsets.forEach(([ox, oy, oz], idx) => {
    const mat = idx % 3 === 0 ? tireMatRed : idx % 3 === 1 ? tireMatWhite : tireMatDark;
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.3, 8, 14), mat);
    tire.rotation.x = Math.PI * 0.5;
    tire.position.set(ox, Math.min(oy, height), oz);
    tire.castShadow = true;
    tire.receiveShadow = true;
    group.add(tire);
  });
  parent.add(group);
}

function buildArchway(parent, x, z, bannerColor, themeRefs) {
  const pillarSpan = 17.5;
  const pillarWidth = 2.1;
  const pillarHeight = 8.6;
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: bannerColor,
    emissive: bannerColor,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });

  const leftX = x - pillarSpan * 0.5;
  const rightX = x + pillarSpan * 0.5;

  for (const px of [leftX, rightX]) {
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(pillarWidth, pillarHeight, pillarWidth),
      pillarMat
    );
    col.position.set(px, pillarHeight * 0.5, z);
    col.castShadow = true;
    col.receiveShadow = true;
    parent.add(col);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(pillarWidth + 0.25, 0.75, pillarWidth + 0.25),
      stripeMat
    );
    band.position.set(px, 2.2, z);
    parent.add(band);
    themeRefs.neonTrim.push(band);
  }

  // Sleek high overhead stadium arch (never obscures the camera view)
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(pillarSpan + pillarWidth, 1.15, 2.0),
    stripeMat
  );
  bridge.position.set(x, pillarHeight - 0.3, z);
  bridge.castShadow = true;
  parent.add(bridge);
  themeRefs.neonTrim.push(bridge);

  return [
    { id: `arch-l-${z}`, x: leftX, z, sx: pillarWidth, sy: pillarHeight, sz: pillarWidth, kind: 'arch-pillar' },
    { id: `arch-r-${z}`, x: rightX, z, sx: pillarWidth, sy: pillarHeight, sz: pillarWidth, kind: 'arch-pillar' },
  ];
}

function buildObstacles(parent, barrierModel, themeRefs) {
  const specs = [
    // 4 central tactical courtyard pillars
    { id: 'pillar-nw', x: -15, z: -15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0xf97316, kind: 'pillar' },
    { id: 'pillar-ne', x: 15, z: -15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0x3b82f6, kind: 'pillar' },
    { id: 'pillar-sw', x: -15, z: 15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0x3b82f6, kind: 'pillar' },
    { id: 'pillar-se', x: 15, z: 15, sx: 5.2, sy: 3.1, sz: 5.2, color: 0xf97316, kind: 'pillar' },

    // Flank barriers keeping the central North-South battle highway open
    { id: 'barrier-nw', x: -18, z: -32, sx: 7.4, sy: 2.1, sz: 2.2, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-ne', x: 18, z: -32, sx: 7.4, sy: 2.1, sz: 2.2, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-sw', x: -18, z: 32, sx: 7.4, sy: 2.1, sz: 2.2, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-se', x: 18, z: 32, sx: 7.4, sy: 2.1, sz: 2.2, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-w', x: -29, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, color: 0xef4444, kind: 'barrier', rotY: Math.PI * 0.5 },
    { id: 'barrier-e', x: 29, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, color: 0xef4444, kind: 'barrier', rotY: Math.PI * 0.5 },

    // 4 diagonal cartoon tire-stack chicane clusters
    { id: 'tires-nw', x: -25, z: -25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-ne', x: 25, z: -25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-sw', x: -25, z: 25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },
    { id: 'tires-se', x: 25, z: 25, sx: 3.6, sy: 2.0, sz: 3.6, kind: 'tires' },

    // 2 outer flank armored cargo bunkers
    { id: 'flank-w', x: -45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x8b5cf6, kind: 'bunker' },
    { id: 'flank-e', x: 45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x10b981, kind: 'bunker' },
  ];

  const capMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });
  const baseTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
  const obstacles = [];

  for (const obs of specs) {
    if (obs.kind === 'barrier' && barrierModel) {
      const clone = barrierModel.clone();
      clone.position.set(obs.x, 0, obs.z);
      clone.rotation.y = obs.rotY || 0;
      clone.scale.set(2.0, 1.2, 1.5);
      parent.add(clone);
    } else if (obs.kind === 'tires') {
      addTireStack(parent, obs.x, obs.z, obs.sy);
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: obs.color, roughness: 0.45 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(obs.sx, obs.sy, obs.sz), mat);
      mesh.position.set(obs.x, obs.sy * 0.5, obs.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);

      const base = new THREE.Mesh(
        new THREE.BoxGeometry(obs.sx + 0.35, 0.45, obs.sz + 0.35),
        baseTrimMat
      );
      base.position.set(obs.x, 0.22, obs.z);
      parent.add(base);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(obs.sx + 0.3, 0.38, obs.sz + 0.3),
        capMat
      );
      cap.position.set(obs.x, obs.sy + 0.16, obs.z);
      cap.castShadow = true;
      parent.add(cap);
    }

    obstacles.push(toObstacleBox(obs));
  }

  // Add 2 drive-through stadium archways at North & South lanes
  const archPillars = [
    ...buildArchway(parent, 0, -45, 0xf97316, themeRefs),
    ...buildArchway(parent, 0, 38, 0x38bdf8, themeRefs),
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

function buildDecorations(parent, animatedProps) {
  // 4-sided Spectator Grandstands with stylized cartoon crowd blocks
  const standPositions = [
    { x: 0, z: -68, rotY: 0 },
    { x: 0, z: 68, rotY: Math.PI },
    { x: -68, z: 0, rotY: Math.PI * 0.5 },
    { x: 68, z: 0, rotY: -Math.PI * 0.5 },
  ];
  const tierColors = [0x334155, 0x3b82f6, 0xef4444];
  const fanColors = [0xfacc15, 0x38bdf8, 0xf97316, 0x4ade80, 0xf472b6];

  for (const st of standPositions) {
    const group = new THREE.Group();
    group.position.set(st.x, 0, st.z);
    group.rotation.y = st.rotY;

    for (let i = 0; i < 3; i += 1) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(50, 2.2, 4.2),
        new THREE.MeshStandardMaterial({ color: tierColors[i], roughness: 0.7 })
      );
      tier.position.set(0, 1.1 + i * 2.1, -i * 3.8);
      tier.castShadow = true;
      tier.receiveShadow = true;
      group.add(tier);

      // Stylized cartoon crowd dots on top two tiers
      if (i > 0) {
        for (let sx = -20; sx <= 20; sx += 5) {
          const fan = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 1.2, 1.1),
            new THREE.MeshStandardMaterial({
              color: fanColors[Math.abs(sx + i) % fanColors.length],
              roughness: 0.6,
            })
          );
          fan.position.set(sx, 2.8 + i * 2.1, -i * 3.8);
          group.add(fan);
        }
      }
    }
    parent.add(group);
  }

  // Stylized low-poly trees & outer hills around stadium corners
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
  const treeCoords = [
    [-66, -63],
    [-74, -52],
    [-55, -69],
    [66, -63],
    [74, -52],
    [55, -69],
    [-66, 63],
    [-74, 52],
    [-55, 69],
    [66, 63],
    [74, 52],
    [55, 69],
  ];

  for (const [tx, tz] of treeCoords) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 3.6, 7), trunkMat);
    trunk.position.y = 1.8;
    trunk.castShadow = true;
    tree.add(trunk);

    const crown1 = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4.6, 7), leafMat);
    crown1.position.y = 5.0;
    crown1.castShadow = true;
    tree.add(crown1);

    const crown2 = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.4, 7), leafMat);
    crown2.position.y = 7.3;
    crown2.castShadow = true;
    tree.add(crown2);

    parent.add(tree);
  }

  // Distant low-poly green horizon hills
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x1f5f37, roughness: 0.9 });
  const hillSpecs = [
    [-95, -95, 28, 18],
    [95, -95, 32, 22],
    [-98, 92, 26, 16],
    [96, 94, 30, 19],
  ];
  for (const [hx, hz, radius, height] of hillSpecs) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 7), hillMat);
    hill.position.set(hx, height * 0.45, hz);
    parent.add(hill);
  }

  // Floating cartoon clouds
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  });
  const cloudPositions = [
    [-42, 34, -55],
    [35, 38, -60],
    [-55, 36, 25],
    [48, 35, 38],
  ];

  for (const [cx, cy, cz] of cloudPositions) {
    const cloud = new THREE.Group();
    cloud.position.set(cx, cy, cz);
    const puffs = [
      [0, 0, 0, 3.6],
      [-3.1, -0.5, 0.4, 2.7],
      [3.2, -0.4, -0.3, 2.8],
      [1.2, 1.3, 0.2, 2.5],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
      puff.position.set(px, py, pz);
      cloud.add(puff);
    }
    parent.add(cloud);
    animatedProps.push({ type: 'cloud', object: cloud, baseX: cx, phase: cx * 0.1 });
  }

  // Cheerful cartoon hot-air balloons hovering around the stadium
  const balloonSpecs = [
    [-78, 22, -32, 0xff4d3d],
    [80, 24, -40, 0xfacc15],
    [76, 21, 46, 0x38bdf8],
  ];
  const basketMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.8 });
  for (const [bx, by, bz, bColor] of balloonSpecs) {
    const balloon = new THREE.Group();
    balloon.position.set(bx, by, bz);

    const envelope = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 12, 10),
      new THREE.MeshStandardMaterial({ color: bColor, roughness: 0.45 })
    );
    envelope.scale.y = 1.18;
    const basket = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), basketMat);
    basket.position.y = -6.6;
    balloon.add(envelope, basket);
    parent.add(balloon);

    animatedProps.push({ type: 'balloon', object: balloon, baseY: by, phase: bx * 0.05 });
  }
}

function buildSpawnAndPickupPads(parent, hazardTex) {
  const padGeo = new THREE.CylinderGeometry(1.75, 1.9, 0.12, 16);

  const playerPad = new THREE.Mesh(
    padGeo,
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x15803d,
      emissiveIntensity: 0.35,
      map: hazardTex || null,
    })
  );
  playerPad.position.set(PLAYER_SPAWN.x, 0.06, PLAYER_SPAWN.z);
  parent.add(playerPad);

  for (const sp of ENEMY_SPAWNS) {
    const ePad = new THREE.Mesh(
      padGeo,
      new THREE.MeshStandardMaterial({
        color: sp.color,
        emissive: sp.color,
        emissiveIntensity: 0.2,
        map: hazardTex || null,
      })
    );
    ePad.position.set(sp.x, 0.06, sp.z);
    parent.add(ePad);
  }

  for (const pad of PICKUP_PADS) {
    const color = pad.kind === 'weapon' ? 0xf59e0b : 0x38bdf8;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.45, 0.1, 14),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.28,
        map: hazardTex || null,
      })
    );
    mesh.position.set(pad.x, 0.05, pad.z);
    parent.add(mesh);
  }
}

function buildTurboPads(parent, animatedProps) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.4,
  });

  TURBO_PADS.forEach((pad, idx) => {
    const group = new THREE.Group();
    group.position.set(pad.x, 0.04, pad.z);
    group.rotation.y = Math.atan2(pad.dirX, pad.dirZ);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 5.2), baseMat);
    group.add(frame);

    const chevronMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    for (const cz of [-1.4, 0, 1.4]) {
      const bar = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.9, 3), chevronMat);
      bar.rotation.x = Math.PI * 0.5;
      bar.scale.set(1, 1, 0.12);
      bar.position.set(0, 0.06, cz);
      group.add(bar);
    }

    parent.add(group);
    animatedProps.push({
      type: 'boostPad',
      material: chevronMat,
      phase: idx * 0.8,
    });
  });
}
