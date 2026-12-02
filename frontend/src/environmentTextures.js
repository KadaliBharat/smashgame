import * as THREE from 'three';

/**
 * Procedural PBR texture suite (Albedo + Height-Derived Normal Maps + Roughness Maps)
 * for modern motorsport tarmac, natural grass turf, poured concrete, brushed corrugated steel,
 * metallic car paint micro-flakes, soft particle smoke, and contact shadows.
 */

function hash2d(ix, iy, seed = 1337) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2d(x, y, seed = 1337) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2d(x, y, seed = 1337, octaves = 3) {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o += 1) {
    total += valueNoise2d(x * freq, y * freq, seed + o * 53) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return total / norm;
}

function heightBufferToNormalTexture(heightBuf, size, strength = 2.4, repeated = true) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const out = img.data;

  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heightBuf[y * size + xm];
      const hR = heightBuf[y * size + xp];
      const hD = heightBuf[ym * size + x];
      const hU = heightBuf[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      out[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  if (repeated) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

/**
 * Natural stadium ryegrass turf albedo + blade height normal map (non-toy olive/emerald greens).
 */
export function createMowedGrassTexture(size = 512) {
  if (typeof document === 'undefined') return null;
  const maps = createRealisticTurfMaps(size);
  return maps.map;
}

export function createRealisticTurfMaps(size = 512) {
  if (typeof document === 'undefined') return { map: null, normalMap: null };
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { map: null, normalMap: null };

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);
  const stripes = 4;
  const stripePx = size / stripes;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const pIdx = idx * 4;

      const band = Math.floor(x / stripePx) % 2 === 0;
      const blade = fbm2d(x * 0.24, y * 0.14, 17, 3);
      const soil = fbm2d(x * 0.035, y * 0.035, 99, 2);
      const fine = hash2d(x, y, 409);

      heightBuf[idx] = blade * 0.72 + fine * 0.28;

      const stripeTint = band ? 1.07 : 0.93;
      const dryMask = Math.max(0, (soil - 0.62) * 1.8);

      const r = (48 + blade * 24 + dryMask * 26 + fine * 6) * stripeTint;
      const g = (84 + blade * 34 + fine * 8) * stripeTint;
      const b = (36 + blade * 16 + dryMask * 8) * stripeTint;

      data[pIdx] = Math.max(0, Math.min(255, Math.round(r)));
      data[pIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[pIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[pIdx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const normalMap = heightBufferToNormalTexture(heightBuf, size, 1.9, true);
  return { map, normalMap };
}

/**
 * Realistic racing tarmac albedo + crushed-aggregate normal map + worn rubber roughness map.
 */
export function createWornAsphaltTexture(size = 512) {
  if (typeof document === 'undefined') return null;
  return createRealisticAsphaltMaps(size).map;
}

export function createRealisticAsphaltMaps(size = 512) {
  if (typeof document === 'undefined') return { map: null, normalMap: null, roughnessMap: null };
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { map: null, normalMap: null, roughnessMap: null };

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  const img = ctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const data = img.data;
  const rdata = rimg.data;
  const heightBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const laneNorm = Math.abs(y / size - 0.5) * 2;
    const tireGroove = Math.exp(-Math.pow((laneNorm - 0.35) * 5.0, 2));

    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const pIdx = idx * 4;

      const grit = hash2d(x, y, 601);
      const stone = fbm2d(x * 0.28, y * 0.28, 701, 2);
      const wear = fbm2d(x * 0.03, y * 0.04, 811, 2);

      heightBuf[idx] = stone * 0.55 + grit * 0.45 - tireGroove * 0.12;

      const base = 42 + grit * 14 + (stone - 0.5) * 16 + (wear - 0.5) * 10 - tireGroove * 11;
      data[pIdx] = Math.max(18, Math.min(255, Math.round(base * 0.99)));
      data[pIdx + 1] = Math.max(18, Math.min(255, Math.round(base * 1.01)));
      data[pIdx + 2] = Math.max(20, Math.min(255, Math.round(base * 1.06)));
      data[pIdx + 3] = 255;

      // Rubberized tracks slightly smoother/glossier (~0.56) than coarse edges (~0.88)
      const roughVal = Math.max(
        95,
        Math.min(240, Math.round((0.84 - tireGroove * 0.24 - (wear - 0.5) * 0.12) * 255))
      );
      rdata[pIdx] = roughVal;
      rdata[pIdx + 1] = roughVal;
      rdata[pIdx + 2] = roughVal;
      rdata[pIdx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  // Subtle worn racing edge lines & hairline bitumen tar seams
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.26)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(size, 14);
  ctx.moveTo(0, size - 14);
  ctx.lineTo(size, size - 14);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(12, 16, 24, 0.55)';
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 14; c += 1) {
    let cx = hash2d(c, 5, 907) * size;
    let cy = hash2d(c, 8, 907) * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let seg = 0; seg < 4; seg += 1) {
      cx += (hash2d(c * 7 + seg, 1, 907) - 0.5) * 38;
      cy += (hash2d(c * 7 + seg, 2, 907) - 0.5) * 24;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightBufferToNormalTexture(heightBuf, size, 2.3, true);
  return { map, normalMap, roughnessMap };
}

/**
 * Weathered poured concrete albedo + surface pore normal map for barriers and walls.
 */
export function createWeatheredConcreteMaps(size = 256) {
  if (typeof document === 'undefined') return { map: null, normalMap: null };
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { map: null, normalMap: null };

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const grimeBottom = Math.pow(y / size, 2.2) * 32;
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const pIdx = idx * 4;
      const n = fbm2d(x * 0.09, y * 0.09, 313, 3);
      const pore = hash2d(x, y, 777);
      heightBuf[idx] = n * 0.7 + pore * 0.3;

      const v = 132 + (n - 0.5) * 34 + (pore - 0.5) * 14 - grimeBottom;
      data[pIdx] = Math.max(40, Math.min(220, Math.round(v * 1.01)));
      data[pIdx + 1] = Math.max(40, Math.min(220, Math.round(v)));
      data[pIdx + 2] = Math.max(40, Math.min(220, Math.round(v * 0.98)));
      data[pIdx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const normalMap = heightBufferToNormalTexture(heightBuf, size, 2.2, true);
  return { map, normalMap };
}

/**
 * Metallic corrugated steel normal & grime map for cargo containers & pillars.
 */
export function createCorrugatedMetalNormalMap(size = 256) {
  if (typeof document === 'undefined') return null;
  const heightBuf = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const rib = Math.sin((x / size) * Math.PI * 16) * 0.5 + 0.5;
      const scratch = fbm2d(x * 0.14, y * 0.05, 521, 2) * 0.25;
      heightBuf[y * size + x] = rib * 0.75 + scratch;
    }
  }
  return heightBufferToNormalTexture(heightBuf, size, 3.2, true);
}

/**
 * Fine metallic micro-flake normal map for realistic automotive clearcoat glint.
 */
export function createCarFlakeNormalMap(size = 128) {
  if (typeof document === 'undefined') return null;
  const heightBuf = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      heightBuf[y * size + x] = hash2d(x, y, 1021);
    }
  }
  return heightBufferToNormalTexture(heightBuf, size, 0.35, true);
}

/**
 * Soft smooth radial contact shadow texture.
 */
export function createSoftContactShadowTexture(size = 128) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.05, half, half, half);
  grad.addColorStop(0.0, 'rgba(5, 8, 15, 0.78)');
  grad.addColorStop(0.5, 'rgba(5, 8, 15, 0.45)');
  grad.addColorStop(0.8, 'rgba(5, 8, 15, 0.16)');
  grad.addColorStop(1.0, 'rgba(5, 8, 15, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Smooth wet asphalt puddle mask texture for realistic mirror reflections.
 */
export function createPuddleMaskTexture(size = 256) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.1, half, half, half * 0.92);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.7)');
  grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
