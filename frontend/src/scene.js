import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const ARENA_HALF_SIZE = 55;
export const WALL_HEIGHT = 3.4;

export const PLAYER_SPAWN = Object.freeze({ x: 0, z: 42, yaw: Math.PI });

export const ENEMY_SPAWNS = Object.freeze([
  { id: 'enemy-1', name: 'Blaze', color: 0xff7b24, x: -38, z: -38, yaw: Math.PI * 0.25 },
  { id: 'enemy-2', name: 'Viper', color: 0xa855f7, x: 38, z: -38, yaw: -Math.PI * 0.25 },
  { id: 'enemy-3', name: 'Cobalt', color: 0x06b6d4, x: -40, z: 12, yaw: Math.PI * 0.6 },
  { id: 'enemy-4', name: 'Volt', color: 0xfacc15, x: 40, z: 12, yaw: -Math.PI * 0.6 },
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
    kartChassis: './models/kart_chassis.glb',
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
      const gltf = await gltfLoader.loadAsync(url);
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
      const tex = await textureLoader.loadAsync(url);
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
 * Creates the WebGLRenderer, Three.js Scene, lighting, and cartoon battle arena.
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
  scene.fog = new THREE.Fog(0x7cd8ff, 95, 220);

  // Cartoon sky-ground lighting
  const hemiLight = new THREE.HemisphereLight(0xeef8ff, 0x2c6e49, 0.85);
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

  buildArenaFloor(arenaGroup, assets.textures.arenaFloor);
  buildPerimeterWalls(arenaGroup, assets.textures.wallStripes);
  const obstacles = buildObstacles(arenaGroup, assets.models.barrier);
  const animatedProps = buildDecorations(arenaGroup);
  buildSpawnAndPickupPads(arenaGroup, assets.textures.hazardPad);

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
      roughness: 0.78,
      metalness: 0.05,
    });
  } else {
    floorMat = new THREE.MeshStandardMaterial({ color: 0x3eb45f, roughness: 0.8 });
  }

  const floorGeo = new THREE.PlaneGeometry(size, size);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  parent.add(floorMesh);

  // Outer grassy surround beyond arena walls
  const outerGeo = new THREE.PlaneGeometry(260, 260);
  const outerMat = new THREE.MeshStandardMaterial({ color: 0x2a7d46, roughness: 0.92 });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.rotation.x = -Math.PI / 2;
  outerMesh.position.y = -0.06;
  parent.add(outerMesh);

  // Center combat ring emblem
  const ringGeo = new THREE.RingGeometry(8.5, 10.2, 36);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffd43b,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  ring.receiveShadow = true;
  parent.add(ring);

  const starGeo = new THREE.CircleGeometry(4.2, 6);
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xff4d3d,
    roughness: 0.5,
  });
  const centerCircle = new THREE.Mesh(starGeo, starMat);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.02;
  centerCircle.receiveShadow = true;
  parent.add(centerCircle);
}

function buildPerimeterWalls(parent, wallTexture) {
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

  for (const cfg of wallConfigs) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.sx, WALL_HEIGHT, cfg.sz),
      wallMat
    );
    mesh.position.set(cfg.x, WALL_HEIGHT * 0.5, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  // 4 Corner Towers
  const towerGeo = new THREE.CylinderGeometry(2.6, 3.0, 6.2, 10);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });
  const beaconGeo = new THREE.OctahedronGeometry(1.1, 0);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffd43b,
    emissive: 0xffa000,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });

  const corners = [
    [-half - 1.2, -half - 1.2],
    [half + 1.2, -half - 1.2],
    [-half - 1.2, half + 1.2],
    [half + 1.2, half + 1.2],
  ];
  for (const [cx, cz] of corners) {
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(cx, 3.1, cz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    parent.add(tower);

    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(cx, 7.2, cz);
    parent.add(beacon);
  }
}

function buildObstacles(parent, barrierModel) {
  const specs = [
    // 4 central tactical courtyard pillars
    { id: 'pillar-nw', x: -15, z: -15, sx: 5.2, sy: 2.9, sz: 5.2, color: 0xf97316, kind: 'pillar' },
    { id: 'pillar-ne', x: 15, z: -15, sx: 5.2, sy: 2.9, sz: 5.2, color: 0x3b82f6, kind: 'pillar' },
    { id: 'pillar-sw', x: -15, z: 15, sx: 5.2, sy: 2.9, sz: 5.2, color: 0x3b82f6, kind: 'pillar' },
    { id: 'pillar-se', x: 15, z: 15, sx: 5.2, sy: 2.9, sz: 5.2, color: 0xf97316, kind: 'pillar' },

    // 4 mid-lane barriers
    { id: 'barrier-n', x: 0, z: -31, sx: 9.2, sy: 2.1, sz: 2.4, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-s', x: 0, z: 31, sx: 9.2, sy: 2.1, sz: 2.4, color: 0xef4444, kind: 'barrier', rotY: 0 },
    { id: 'barrier-w', x: -31, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, color: 0xef4444, kind: 'barrier', rotY: Math.PI * 0.5 },
    { id: 'barrier-e', x: 31, z: 0, sx: 2.4, sy: 2.1, sz: 9.2, color: 0xef4444, kind: 'barrier', rotY: Math.PI * 0.5 },

    // 2 outer flank cover blocks
    { id: 'flank-nw', x: -34, z: -33, sx: 6.5, sy: 2.5, sz: 3.4, color: 0x8b5cf6, kind: 'bunker' },
    { id: 'flank-se', x: 34, z: 33, sx: 6.5, sy: 2.5, sz: 3.4, color: 0x10b981, kind: 'bunker' },
  ];

  const capMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });
  const obstacles = [];

  for (const obs of specs) {
    if (obs.kind === 'barrier' && barrierModel) {
      const clone = barrierModel.clone();
      clone.position.set(obs.x, 0, obs.z);
      clone.rotation.y = obs.rotY || 0;
      clone.scale.set(2.0, 1.2, 1.5);
      parent.add(clone);
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: obs.color, roughness: 0.45 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(obs.sx, obs.sy, obs.sz), mat);
      mesh.position.set(obs.x, obs.sy * 0.5, obs.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(obs.sx + 0.3, 0.35, obs.sz + 0.3),
        capMat
      );
      cap.position.set(obs.x, obs.sy + 0.15, obs.z);
      cap.castShadow = true;
      parent.add(cap);
    }

    obstacles.push({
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
    });
  }

  return obstacles;
}

function buildDecorations(parent) {
  const animatedProps = [];

  // Spectator grandstands outside North & East/West walls
  const standPositions = [
    { x: 0, z: -68, rotY: 0 },
    { x: -68, z: 0, rotY: Math.PI * 0.5 },
    { x: 68, z: 0, rotY: -Math.PI * 0.5 },
  ];
  const tierColors = [0x334155, 0x3b82f6, 0xef4444];

  for (const st of standPositions) {
    const group = new THREE.Group();
    group.position.set(st.x, 0, st.z);
    group.rotation.y = st.rotY;

    for (let i = 0; i < 3; i++) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(44, 2.2, 4.2),
        new THREE.MeshStandardMaterial({ color: tierColors[i], roughness: 0.7 })
      );
      tier.position.set(0, 1.1 + i * 2.1, -i * 3.8);
      tier.castShadow = true;
      tier.receiveShadow = true;
      group.add(tier);
    }
    parent.add(group);
  }

  // Stylized low-poly trees around outer corners
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
  const treeCoords = [
    [-65, -62],
    [-72, -50],
    [65, -62],
    [72, -50],
    [-65, 62],
    [-72, 50],
    [65, 62],
    [72, 50],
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

  return animatedProps;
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
