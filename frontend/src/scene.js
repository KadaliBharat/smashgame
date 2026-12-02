import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const ARENA_HALF_SIZE = 55;
export const WALL_HEIGHT = 3.4;
export const ASSET_VERSION = 'v5';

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

  return { models, textures };
}

/**
 * Builds an atmospheric gradient sky dome with solar glow.
 */
function createSkyDome() {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x1d6fd6) },
    uHorizonColor: { value: new THREE.Color(0xbbe6ff) },
    uBottomColor: { value: new THREE.Color(0x2a603b) },
    uSunColor: { value: new THREE.Color(0xfff1c4) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.55, 0.35).normalize() },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 sky = mix(uHorizonColor, uTopColor, pow(max(h, 0.0), 0.55));
        sky = mix(sky, uBottomColor, smoothstep(0.0, -0.18, h));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        sky += uSunColor * (pow(sunAmt, 24.0) * 0.45 + pow(sunAmt, 160.0) * 0.75);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 18), skyMat);
  mesh.name = 'SkyDome';
  return { mesh, uniforms };
}

/**
 * Creates the WebGLRenderer, Three.js Scene, environment reflections, sky dome,
 * and stylized 3D battle stadium.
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
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xaad9f7, 0.0042);

  // Environment IBL reflections for metallic car paint, chrome, and glass
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.72;
  roomEnv.dispose();
  pmremGenerator.dispose();

  const skyDome = createSkyDome();
  scene.add(skyDome.mesh);

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x264c2e, 0.78);
  hemiLight.position.set(0, 65, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4d8, 2.05);
  sunLight.position.set(52, 74, 40);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 185;
  const d = 66;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0007;
  scene.add(sunLight);

  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'ArenaRoot';
  scene.add(arenaGroup);

  const animatedProps = [];
  const themeRefs = { floodLights: [], neonTrim: [] };

  buildArenaFloor(arenaGroup, assets.textures);
  buildPerimeterWalls(arenaGroup, assets.textures.wallStripes, animatedProps, themeRefs);
  const obstacles = buildObstacles(arenaGroup, assets.models.barrier, assets.textures.containerPanel, themeRefs);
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
      skyDome.uniforms.uTopColor.value.setHex(isNight ? 0x060b1e : 0x1d6fd6);
      skyDome.uniforms.uHorizonColor.value.setHex(isNight ? 0x1e295b : 0xbbe6ff);
      skyDome.uniforms.uSunColor.value.setHex(isNight ? 0x93c5fd : 0xfff1c4);
      scene.fog.color.setHex(isNight ? 0x111a3a : 0xaad9f7);
      scene.environmentIntensity = isNight ? 0.42 : 0.72;
      hemiLight.intensity = isNight ? 0.5 : 0.78;
      hemiLight.color.setHex(isNight ? 0x60a5fa : 0xdbeafe);
      sunLight.intensity = isNight ? 0.95 : 2.05;
      sunLight.color.setHex(isNight ? 0xc7d2fe : 0xfff4d8);

      for (const lamp of themeRefs.floodLights) {
        lamp.material.emissiveIntensity = isNight ? 1.5 : 0.6;
      }
      for (const neon of themeRefs.neonTrim) {
        neon.material.emissiveIntensity = isNight ? 1.05 : 0.35;
      }
    },
  };
}

function makeRepeatedTexture(baseTex, repeatX, repeatY) {
  if (!baseTex) return null;
  const tex = baseTex.clone();
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function buildArenaFloor(parent, textures) {
  const size = ARENA_HALF_SIZE * 2;
  const turfMap = makeRepeatedTexture(textures.arenaFloor, 12, 12);
  const floorMat = new THREE.MeshStandardMaterial({
    map: turfMap,
    color: turfMap ? 0xffffff : 0x3b9a4d,
    roughness: 0.92,
    metalness: 0.02,
  });

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  parent.add(floorMesh);

  // Outer lush landscape terrain surrounding the stadium
  const outerMat = new THREE.MeshStandardMaterial({
    map: makeRepeatedTexture(textures.arenaFloor, 26, 26),
    color: 0x7cb586,
    roughness: 0.95,
  });
  const outerMesh = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), outerMat);
  outerMesh.rotation.x = -Math.PI / 2;
  outerMesh.position.y = -0.06;
  parent.add(outerMesh);

  // Textured Asphalt Track Loop with Rounded Corner Discs & Cross Avenues
  const asphaltH = makeRepeatedTexture(textures.asphaltRoad, 8, 1);
  const asphaltV = makeRepeatedTexture(textures.asphaltRoad, 1, 8);
  const asphaltMatH = new THREE.MeshStandardMaterial({
    map: asphaltH,
    color: asphaltH ? 0xffffff : 0x2f3846,
    roughness: 0.85,
    metalness: 0.06,
  });
  const asphaltMatV = new THREE.MeshStandardMaterial({
    map: asphaltV,
    color: asphaltV ? 0xffffff : 0x2f3846,
    roughness: 0.85,
    metalness: 0.06,
  });

  const roadParts = [
    { x: 0, z: -42, w: 84, d: 11.5, mat: asphaltMatH },
    { x: 0, z: 42, w: 84, d: 11.5, mat: asphaltMatH },
    { x: -42, z: 0, w: 11.5, d: 84, mat: asphaltMatV },
    { x: 42, z: 0, w: 11.5, d: 84, mat: asphaltMatV },
    { x: 0, z: 0, w: 10.5, d: 74, mat: asphaltMatV },
    { x: 0, z: 0, w: 74, d: 10.5, mat: asphaltMatH },
  ];
  for (const part of roadParts) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(part.w, part.d), part.mat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(part.x, 0.012, part.z);
    road.receiveShadow = true;
    parent.add(road);
  }

  // Smooth rounded corner intersections on the outer loop
  const cornerDiscGeo = new THREE.CircleGeometry(5.75, 20);
  for (const [cx, cz] of [
    [-42, -42],
    [42, -42],
    [-42, 42],
    [42, 42],
  ]) {
    const disc = new THREE.Mesh(cornerDiscGeo, asphaltMatH);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(cx, 0.012, cz);
    disc.receiveShadow = true;
    parent.add(disc);
  }

  // Crisp dashed center lane markings
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const dashGeoH = new THREE.PlaneGeometry(3.2, 0.42);
  const dashGeoV = new THREE.PlaneGeometry(0.42, 3.2);
  for (let offset = -34; offset <= 34; offset += 8.5) {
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

  // Red/White racing apex rumble curbs on outer corners
  const curbRed = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.65 });
  const curbWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
  for (const [cx, cz] of [
    [-49, -49],
    [49, -49],
    [-49, 49],
    [49, 49],
  ]) {
    const sx = cx < 0 ? 1 : -1;
    const sz = cz < 0 ? 1 : -1;
    for (let i = 0; i < 4; i += 1) {
      const mat = i % 2 === 0 ? curbRed : curbWhite;
      const pieceA = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.09, 1.3), mat);
      pieceA.position.set(cx + sx * i * 2.6, 0.045, cz);
      parent.add(pieceA);

      const pieceB = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 2.5), mat);
      pieceB.position.set(cx, 0.045, cz + sz * i * 2.6);
      parent.add(pieceB);
    }
  }

  // Central Arena Medallion (Metallic Outer Bezel + Asphalt Core + Emblem)
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(12.2, 24),
    asphaltMatH
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.018;
  plaza.receiveShadow = true;
  parent.add(plaza);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(9.2, 10.8, 36),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.35,
      roughness: 0.35,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  ring.receiveShadow = true;
  parent.add(ring);

  const centerHex = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.45 })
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

  const wallMat = new THREE.MeshStandardMaterial({
    map: makeRepeatedTexture(wallTexture, 18, 1),
    color: wallTexture ? 0xffffff : 0xcbd5e1,
    roughness: 0.65,
    metalness: 0.08,
  });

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
    roughness: 0.25,
    metalness: 0.4,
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

    const rail = new THREE.Mesh(new THREE.BoxGeometry(cfg.sx, 0.26, cfg.sz + 0.16), neonRailMat);
    rail.position.set(cfg.x, WALL_HEIGHT + 0.13, cfg.z);
    parent.add(rail);
    themeRefs.neonTrim.push(rail);
  }

  // Corner Stadium Floodlight Towers
  const towerGeo = new THREE.CylinderGeometry(2.4, 3.0, 7.2, 12);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
  const mastGeo = new THREE.CylinderGeometry(0.4, 0.6, 8.8, 10);
  const lampBarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 0.6,
    roughness: 0.15,
  });
  const beaconGeo = new THREE.OctahedronGeometry(1.05, 0);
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
    mast.position.set(cx, 11.4, cz);
    parent.add(mast);

    const lightPanel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 0.65), lampBarMat);
    lightPanel.position.set(cx, 15.2, cz);
    lightPanel.rotation.y = faceAngle;
    parent.add(lightPanel);
    themeRefs.floodLights.push(lightPanel);

    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(cx, 8.2, cz);
    parent.add(beacon);
    animatedProps.push({ type: 'beacon', object: beacon });
  }
}

function addTireStack(parent, x, z, height = 2.2) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const tireMatDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const tireMatRed = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.55 });
  const tireMatWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });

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
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.3, 10, 16), mat);
    tire.rotation.x = Math.PI * 0.5;
    tire.position.set(ox, Math.min(oy, height), oz);
    tire.castShadow = true;
    tire.receiveShadow = true;
    group.add(tire);
  });
  parent.add(group);
}

function buildArmoredPillar(parent, obs, containerTex, themeRefs) {
  const group = new THREE.Group();
  group.position.set(obs.x, 0, obs.z);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75, metalness: 0.2 });
  const bodyMat = new THREE.MeshStandardMaterial({
    map: containerTex || null,
    color: obs.color,
    roughness: 0.45,
    metalness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.45, 0.65, 8), concreteMat);
  base.position.y = 0.32;
  base.rotation.y = Math.PI / 8;
  base.castShadow = true;
  base.receiveShadow = true;

  const core = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, obs.sy - 0.55, 8), bodyMat);
  core.position.y = 0.65 + (obs.sy - 0.55) * 0.5;
  core.rotation.y = Math.PI / 8;
  core.castShadow = true;
  core.receiveShadow = true;

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.24, 8), accentMat);
  collar.position.y = obs.sy - 0.25;
  collar.rotation.y = Math.PI / 8;
  themeRefs.neonTrim.push(collar);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.85, 0.48, 8), concreteMat);
  cap.position.y = obs.sy + 0.14;
  cap.rotation.y = Math.PI / 8;
  cap.castShadow = true;

  group.add(base, core, collar, cap);
  parent.add(group);
}

function buildCargoContainer(parent, obs, containerTex) {
  const group = new THREE.Group();
  group.position.set(obs.x, 0, obs.z);

  const steelMat = new THREE.MeshStandardMaterial({
    map: containerTex || null,
    color: obs.color,
    roughness: 0.48,
    metalness: 0.3,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.45 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(obs.sx, obs.sy, obs.sz), steelMat);
  box.position.y = obs.sy * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);

  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(obs.sx + 0.25, 0.24, obs.sz + 0.25), frameMat);
  topFrame.position.y = obs.sy + 0.08;
  const botFrame = new THREE.Mesh(new THREE.BoxGeometry(obs.sx + 0.25, 0.28, obs.sz + 0.25), frameMat);
  botFrame.position.y = 0.14;
  group.add(topFrame, botFrame);

  parent.add(group);
}

function buildArchway(parent, x, z, bannerColor, themeRefs) {
  const pillarSpan = 17.5;
  const pillarWidth = 2.1;
  const pillarHeight = 8.6;
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: bannerColor,
    emissive: bannerColor,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.25,
  });

  const leftX = x - pillarSpan * 0.5;
  const rightX = x + pillarSpan * 0.5;

  for (const px of [leftX, rightX]) {
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(pillarWidth * 0.52, pillarWidth * 0.6, pillarHeight, 8),
      pillarMat
    );
    col.position.set(px, pillarHeight * 0.5, z);
    col.castShadow = true;
    col.receiveShadow = true;
    parent.add(col);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(pillarWidth * 0.64, pillarWidth * 0.64, 0.7, 8),
      stripeMat
    );
    band.position.set(px, 2.2, z);
    parent.add(band);
    themeRefs.neonTrim.push(band);
  }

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

function buildObstacles(parent, barrierModel, containerTex, themeRefs) {
  const specs = [
    // 4 central armored octagonal pillars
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

    // 2 outer flank steel shipping containers
    { id: 'flank-w', x: -45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x8b5cf6, kind: 'bunker' },
    { id: 'flank-e', x: 45, z: -12, sx: 4.4, sy: 2.7, sz: 6.4, color: 0x10b981, kind: 'bunker' },
  ];

  const obstacles = [];

  for (const obs of specs) {
    if (obs.kind === 'barrier' && barrierModel) {
      const clone = barrierModel.clone();
      clone.position.set(obs.x, 0, obs.z);
      clone.rotation.y = obs.rotY || 0;
      clone.scale.set(1.75, 1.2, 1.4);
      parent.add(clone);
    } else if (obs.kind === 'tires') {
      addTireStack(parent, obs.x, obs.z, obs.sy);
    } else if (obs.kind === 'pillar') {
      buildArmoredPillar(parent, obs, containerTex, themeRefs);
    } else {
      buildCargoContainer(parent, obs, containerTex);
    }

    obstacles.push(toObstacleBox(obs));
  }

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
  // Roofed Spectator Stadium Grandstands
  const standPositions = [
    { x: 0, z: -69, rotY: 0 },
    { x: 0, z: 69, rotY: Math.PI },
    { x: -69, z: 0, rotY: Math.PI * 0.5 },
    { x: 69, z: 0, rotY: -Math.PI * 0.5 },
  ];
  const tierColors = [0x1e293b, 0x2563eb, 0xdc2626];
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.35 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
  const fanColors = [0xfacc15, 0x38bdf8, 0xf97316, 0x4ade80, 0xf472b6];

  for (const st of standPositions) {
    const group = new THREE.Group();
    group.position.set(st.x, 0, st.z);
    group.rotation.y = st.rotY;

    for (let i = 0; i < 3; i += 1) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(52, 2.0, 4.0),
        new THREE.MeshStandardMaterial({ color: tierColors[i], roughness: 0.65 })
      );
      tier.position.set(0, 1.0 + i * 1.9, -i * 3.6);
      tier.castShadow = true;
      tier.receiveShadow = true;
      group.add(tier);

      if (i > 0) {
        for (let sx = -21; sx <= 21; sx += 4.2) {
          const fan = new THREE.Mesh(
            new THREE.SphereGeometry(0.65, 8, 6),
            new THREE.MeshStandardMaterial({
              color: fanColors[Math.abs(Math.round(sx) + i) % fanColors.length],
              roughness: 0.55,
            })
          );
          fan.position.set(sx, 2.4 + i * 1.9, -i * 3.6);
          group.add(fan);
        }
      }
    }

    // Stadium awning roof canopy
    const roof = new THREE.Mesh(new THREE.BoxGeometry(54, 0.7, 13.5), canopyMat);
    roof.position.set(0, 11.4, -5.2);
    roof.rotation.x = 0.14;
    roof.castShadow = true;
    group.add(roof);

    for (const px of [-24, 0, 24]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 11.5, 8), pillarMat);
      post.position.set(px, 5.75, -10.4);
      group.add(post);
    }

    parent.add(group);
  }

  // Organic Multi-Sphere Stylized Trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e26, roughness: 0.88 });
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.65 });
  const treeCoords = [
    [-66, -63],
    [-75, -52],
    [-55, -70],
    [66, -63],
    [75, -52],
    [55, -70],
    [-66, 63],
    [-75, 52],
    [-55, 70],
    [66, 63],
    [75, 52],
    [55, 70],
  ];

  for (const [tx, tz] of treeCoords) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 4.0, 8), trunkMat);
    trunk.position.y = 2.0;
    trunk.castShadow = true;
    tree.add(trunk);

    const puffs = [
      [0, 5.2, 0, 2.8, leafDark],
      [-1.5, 4.4, 0.9, 2.0, leafLight],
      [1.5, 4.5, -0.7, 2.1, leafDark],
      [0.2, 7.2, 0.1, 2.0, leafLight],
    ];
    for (const [px, py, pz, r, mat] of puffs) {
      const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
      canopy.position.set(px, py, pz);
      canopy.castShadow = true;
      tree.add(canopy);
    }
    parent.add(tree);
  }

  // Layered Distant Mountain Horizon Ring
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.92, flatShading: true });
  const mountainFarMat = new THREE.MeshStandardMaterial({ color: 0x40798c, roughness: 0.92, flatShading: true });
  for (let i = 0; i < 16; i += 1) {
    const angle = (Math.PI * 2 * i) / 16;
    const dist = i % 2 === 0 ? 132 : 148;
    const h = 24 + (i % 3) * 11;
    const rad = 26 + (i % 2) * 8;
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(rad, h, 6),
      i % 2 === 0 ? mountainMat : mountainFarMat
    );
    peak.position.set(Math.cos(angle) * dist, h * 0.42, Math.sin(angle) * dist);
    peak.rotation.y = angle;
    parent.add(peak);
  }

  // Soft Volumetric Clouds
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  });
  const cloudPositions = [
    [-46, 36, -64],
    [38, 40, -70],
    [-62, 37, 28],
    [54, 38, 42],
  ];

  for (const [cx, cy, cz] of cloudPositions) {
    const cloud = new THREE.Group();
    cloud.position.set(cx, cy, cz);
    const puffs = [
      [0, 0, 0, 3.8],
      [-3.3, -0.5, 0.4, 2.8],
      [3.4, -0.4, -0.3, 2.9],
      [1.2, 1.4, 0.2, 2.6],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), cloudMat);
      puff.position.set(px, py, pz);
      cloud.add(puff);
    }
    parent.add(cloud);
    animatedProps.push({ type: 'cloud', object: cloud, baseX: cx, phase: cx * 0.1 });
  }

  // Circling Stadium Blimp overhead
  const blimp = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.2 })
  );
  hull.scale.set(0.95, 0.9, 2.4);
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(4.05, 4.05, 2.6, 18),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 })
  );
  stripe.rotation.x = Math.PI * 0.5;
  const gondola = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.2, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
  );
  gondola.position.y = -4.0;
  blimp.add(hull, stripe, gondola);
  blimp.position.set(0, 34, -40);
  parent.add(blimp);
  animatedProps.push({ type: 'blimp', object: blimp, radius: 52, height: 34 });
}

function buildSpawnAndPickupPads(parent, hazardTex) {
  const padGeo = new THREE.CylinderGeometry(1.75, 1.9, 0.12, 20);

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
      new THREE.CylinderGeometry(1.35, 1.45, 0.1, 18),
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
    metalness: 0.3,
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
