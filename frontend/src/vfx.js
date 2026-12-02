import * as THREE from 'three';

/**
 * GPU-friendly object-pooled VFX system (`InstancedMesh` batches for smoke/fire/sparks/
 * confetti/shockwaves/skid-marks/scorch-decals/KO parts) + animated hex Fresnel shield shader.
 */

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function createInstancedFadeMaterial(baseColor = 0xffffff, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({
    color: baseColor,
    transparent: true,
    opacity: opts.opacity ?? 1.0,
    depthWrite: opts.depthWrite ?? false,
    blending: opts.blending ?? THREE.NormalBlending,
    side: opts.side ?? THREE.FrontSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aAlpha;\nvarying float vAlpha;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAlpha = aAlpha;\n'
      );
    shader.fragmentShader =
      'varying float vAlpha;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.a *= vAlpha;\n'
      );
  };
  return mat;
}

/**
 * Animated hex-grid + Fresnel bubble shield with expanding hit ripples.
 * @param {number} [radius=2.25]
 */
export function createAnimatedShieldDome(radius = 2.25) {
  const uniforms = {
    uTime: { value: 0 },
    uHitDir: { value: new THREE.Vector3(0, 0, 1) },
    uHitAge: { value: 10.0 },
    uColor: { value: new THREE.Color(0x38bdf8) },
    uPulseColor: { value: new THREE.Color(0xe0f2fe) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uHitDir;
      uniform float uHitAge;
      uniform vec3 uColor;
      uniform vec3 uPulseColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalDir;

      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.3);

        // Stylized spherical hex lattice pattern
        float lon = atan(vLocalDir.z, vLocalDir.x);
        float lat = asin(clamp(vLocalDir.y, -1.0, 1.0));
        vec2 uv = vec2(lon * 4.5 + uTime * 0.45, lat * 5.0);
        vec2 g1 = abs(fract(uv) - 0.5);
        vec2 g2 = abs(fract(uv + vec2(0.5, 0.5)) - 0.5);
        float hexDist = min(max(g1.x * 1.15, g1.y), max(g2.x * 1.15, g2.y));
        float hexEdge = smoothstep(0.36, 0.48, hexDist);

        float scanWave = 0.72 + 0.28 * sin(vLocalDir.y * 12.0 - uTime * 5.0);
        float ripple = 0.0;
        if (uHitAge < 0.85) {
          float ang = acos(clamp(dot(normalize(vLocalDir), normalize(uHitDir)), -1.0, 1.0));
          float ringPos = uHitAge * 4.2;
          float wave = exp(-abs(ang - ringPos) * 9.0) * (1.0 - uHitAge / 0.85);
          ripple = wave * 1.4;
        }

        float alpha = (fresnel * 0.65 + hexEdge * 0.24 * scanWave + ripple * 0.65);
        vec3 col = mix(uColor, uPulseColor, clamp(hexEdge * 0.4 + ripple, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.05, 0.88));
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 3), mat);
  mesh.position.y = 0.85;
  mesh.visible = false;
  mesh.userData.skipOutline = true;
  mesh.userData.shieldUniforms = uniforms;
  mesh.userData.triggerHitRipple = (worldDirX = 0, worldDirZ = 1, kartYaw = 0) => {
    const cosY = Math.cos(-kartYaw);
    const sinY = Math.sin(-kartYaw);
    const lx = worldDirX * cosY + worldDirZ * sinY;
    const lz = -worldDirX * sinY + worldDirZ * cosY;
    uniforms.uHitDir.value.set(lx, 0.15, lz).normalize();
    uniforms.uHitAge.value = 0.0;
  };
  return mesh;
}

class InstancedPool {
  constructor(scene, geometry, capacity, opts = {}) {
    this.capacity = capacity;
    this.cursor = 0;
    this.items = new Array(capacity);
    this.alphaArray = new Float32Array(capacity);

    geometry.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alphaArray, 1));
    this.material = createInstancedFadeMaterial(0xffffff, opts);
    this.mesh = new THREE.InstancedMesh(geometry, this.material, capacity);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < capacity; i += 1) {
      this.items[i] = {
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        age: 0,
        lifetime: 1,
        startScaleX: 1,
        startScaleY: 1,
        startScaleZ: 1,
        endScaleX: 1,
        endScaleY: 1,
        endScaleZ: 1,
        gravity: 0,
        bounce: 0,
        alphaStart: 1,
        alphaEnd: 0,
      };
      this.alphaArray[i] = 0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      _tmpColor.setHex(0xffffff);
      this.mesh.setColorAt(i, _tmpColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
    scene.add(this.mesh);
  }

  spawn(cfg) {
    const slot = this.items[this.cursor];
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;

    slot.active = true;
    slot.x = cfg.x ?? 0;
    slot.y = cfg.y ?? 0;
    slot.z = cfg.z ?? 0;
    slot.vx = cfg.vx ?? 0;
    slot.vy = cfg.vy ?? 0;
    slot.vz = cfg.vz ?? 0;
    slot.rx = cfg.rx ?? 0;
    slot.ry = cfg.ry ?? 0;
    slot.rz = cfg.rz ?? 0;
    slot.vrx = cfg.vrx ?? 0;
    slot.vry = cfg.vry ?? 0;
    slot.age = 0;
    slot.lifetime = Math.max(0.05, cfg.lifetime ?? 0.5);
    slot.startScaleX = cfg.startScaleX ?? cfg.startScale ?? 1;
    slot.startScaleY = cfg.startScaleY ?? cfg.startScale ?? 1;
    slot.startScaleZ = cfg.startScaleZ ?? cfg.startScale ?? 1;
    slot.endScaleX = cfg.endScaleX ?? cfg.endScale ?? 0.1;
    slot.endScaleY = cfg.endScaleY ?? cfg.endScale ?? 0.1;
    slot.endScaleZ = cfg.endScaleZ ?? cfg.endScale ?? 0.1;
    slot.gravity = cfg.gravity ?? 0;
    slot.bounce = cfg.bounce ?? 0;
    slot.alphaStart = cfg.alphaStart ?? 1;
    slot.alphaEnd = cfg.alphaEnd ?? 0;

    _tmpColor.setHex(cfg.color ?? 0xffffff);
    this.mesh.setColorAt(idx, _tmpColor);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let anyDirty = false;
    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.items[i];
      if (!p.active) continue;
      anyDirty = true;

      p.age += dt;
      if (p.age >= p.lifetime) {
        p.active = false;
        this.alphaArray[i] = 0;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const t = p.age / p.lifetime;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.bounce > 0 && p.y < 0.2) {
        p.y = 0.2;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.set(
        p.startScaleX + (p.endScaleX - p.startScaleX) * t,
        p.startScaleY + (p.endScaleY - p.startScaleY) * t,
        p.startScaleZ + (p.endScaleZ - p.startScaleZ) * t
      );
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.alphaArray[i] = p.alphaStart + (p.alphaEnd - p.alphaStart) * t;
    }

    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
    }
  }

  clear() {
    for (let i = 0; i < this.capacity; i += 1) {
      this.items[i].active = false;
      this.alphaArray[i] = 0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
}

/**
 * Pooled GPU Particle & Decal Manager handling explosions, shockwaves,
 * tire drift smoke, grass dust, nitro flames, skid marks, scorch decals,
 * confetti bursts, damage smoke/fire, and flying KO parts.
 */
export class PooledVFXManager {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.budgetScale = 1.0;

    // 1. Volumetric Puff Pool (smoke, dust, fireballs, boost flame puffs)
    this.puffs = new InstancedPool(scene, new THREE.IcosahedronGeometry(1, 1), 240, {
      opacity: 0.9,
    });

    // 2. Spark / Debris / Confetti Cube Pool
    this.sparks = new InstancedPool(scene, new THREE.BoxGeometry(0.24, 0.24, 0.24), 220, {
      opacity: 0.95,
    });

    // 3. Additive Flash & Shockwave Ring Pool
    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.rings = new InstancedPool(scene, ringGeo, 32, {
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // 4. Persistent Fading Tire Skid Marks
    const skidGeo = new THREE.PlaneGeometry(0.32, 0.85);
    skidGeo.rotateX(-Math.PI / 2);
    this.skids = new InstancedPool(scene, skidGeo, 200, { opacity: 0.55 });

    // 5. Explosion Scorch Decals on Arena Floor
    const scorchGeo = new THREE.CircleGeometry(1.0, 14);
    scorchGeo.rotateX(-Math.PI / 2);
    this.scorches = new InstancedPool(scene, scorchGeo, 36, { opacity: 0.62 });

    // 6. KO Flying Car Wheel / Bumper Debris
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.34, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    this.koWheels = new InstancedPool(scene, wheelGeo, 32, { opacity: 1.0 });
  }

  setBudgetScale(scale) {
    this.budgetScale = Math.max(0.35, Math.min(1.4, Number(scale) || 1.0));
  }

  _count(base) {
    return Math.max(1, Math.round(base * this.budgetScale));
  }

  spawnExplosion(x, y, z, color = 0xff7b24, maxRadius = 5.0) {
    // Core flash + dark outer smoke ball
    this.puffs.spawn({
      x,
      y: y + 0.6,
      z,
      vy: 1.4,
      lifetime: 0.28,
      startScale: 0.8,
      endScale: maxRadius * 0.72,
      color: 0xfff3b0,
      alphaStart: 0.98,
      alphaEnd: 0,
    });
    this.puffs.spawn({
      x,
      y: y + 0.8,
      z,
      vy: 2.2,
      lifetime: 0.55,
      startScale: 0.65,
      endScale: maxRadius * 0.85,
      color,
      alphaStart: 0.85,
      alphaEnd: 0,
    });

    // Expanding ground shockwave ring + scorch decal
    this.rings.spawn({
      x,
      y: 0.08,
      z,
      lifetime: 0.42,
      startScale: 0.6,
      endScale: maxRadius * 1.25,
      color: 0xfef08a,
      alphaStart: 0.9,
      alphaEnd: 0,
    });
    this.scorches.spawn({
      x,
      y: 0.032,
      z,
      lifetime: 12.0,
      startScale: maxRadius * 0.58,
      endScale: maxRadius * 0.58,
      color: 0x0f172a,
      alphaStart: 0.58,
      alphaEnd: 0,
    });

    const smokeN = this._count(6);
    for (let i = 0; i < smokeN; i += 1) {
      const a = (Math.PI * 2 * i) / smokeN + Math.random() * 0.5;
      const spd = 2.5 + Math.random() * 4.5;
      this.puffs.spawn({
        x: x + Math.cos(a) * 0.6,
        y: y + 0.5,
        z: z + Math.sin(a) * 0.6,
        vx: Math.cos(a) * spd,
        vy: 3.5 + Math.random() * 3.5,
        vz: Math.sin(a) * spd,
        lifetime: 0.65 + Math.random() * 0.25,
        startScale: 0.45,
        endScale: 1.5,
        color: 0x475569,
        alphaStart: 0.65,
        alphaEnd: 0,
      });
    }

    const debrisN = this._count(14);
    const debrisColors = [0xffd43b, 0xff5722, 0xffffff, 0x1e293b];
    for (let i = 0; i < debrisN; i += 1) {
      const angle = (Math.PI * 2 * i) / debrisN + Math.random() * 0.35;
      const speed = 7 + Math.random() * 12;
      this.sparks.spawn({
        x,
        y: y + 0.6,
        z,
        vx: Math.cos(angle) * speed,
        vy: 5.5 + Math.random() * 8.5,
        vz: Math.sin(angle) * speed,
        vrx: 8,
        vry: 10,
        lifetime: 0.45 + Math.random() * 0.3,
        startScale: 1.25,
        endScale: 0.15,
        gravity: 24,
        bounce: 0.35,
        color: debrisColors[i % debrisColors.length],
        alphaStart: 1,
        alphaEnd: 0,
      });
    }
  }

  spawnHitSparks(x, y, z, color = 0x38bdf8) {
    const n = this._count(7);
    for (let i = 0; i < n; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 8;
      this.sparks.spawn({
        x,
        y: y + 0.75,
        z,
        vx: Math.cos(angle) * speed,
        vy: 3 + Math.random() * 5,
        vz: Math.sin(angle) * speed,
        vrx: 10,
        vry: 8,
        lifetime: 0.28 + Math.random() * 0.12,
        startScale: 1.0,
        endScale: 0.12,
        gravity: 19,
        color,
        alphaStart: 1,
        alphaEnd: 0,
      });
    }
  }

  spawnSmokePuff(x, y, z, color = 0x64748b, startScale = 0.34, endScale = 1.0) {
    this.puffs.spawn({
      x: x + (Math.random() - 0.5) * 0.35,
      y: y + 0.65,
      z: z + (Math.random() - 0.5) * 0.35,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 2.0 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 1.4,
      lifetime: 0.52,
      startScale,
      endScale,
      color,
      alphaStart: 0.62,
      alphaEnd: 0,
    });
  }

  spawnFirePuff(x, y, z) {
    this.puffs.spawn({
      x: x + (Math.random() - 0.5) * 0.45,
      y: y + 0.85,
      z: z + (Math.random() - 0.5) * 0.45,
      vx: (Math.random() - 0.5) * 1.2,
      vy: 3.2 + Math.random() * 2.0,
      vz: (Math.random() - 0.5) * 1.2,
      lifetime: 0.32,
      startScale: 0.38,
      endScale: 0.12,
      color: Math.random() > 0.45 ? 0xff7b24 : 0xfacc15,
      alphaStart: 0.92,
      alphaEnd: 0,
    });
  }

  spawnNitroTrail(x, y, z, backX, backZ, color = 0x22d3ee) {
    this.puffs.spawn({
      x,
      y: y + 0.48,
      z,
      vx: backX * (4 + Math.random() * 2),
      vy: 0.5 + Math.random() * 0.8,
      vz: backZ * (4 + Math.random() * 2),
      lifetime: 0.24,
      startScale: 0.3,
      endScale: 0.62,
      color,
      alphaStart: 0.85,
      alphaEnd: 0,
    });
  }

  spawnTireDustOrSmoke(x, y, z, isGrass, intensity = 0.6) {
    this.puffs.spawn({
      x: x + (Math.random() - 0.5) * 0.32,
      y: y + 0.16,
      z: z + (Math.random() - 0.5) * 0.32,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 0.9 + Math.random() * 0.9,
      vz: (Math.random() - 0.5) * 1.4,
      lifetime: 0.44 + Math.random() * 0.18,
      startScale: 0.24 * intensity + 0.14,
      endScale: 0.88,
      color: isGrass ? 0x5c5346 : 0xcbd5e1,
      alphaStart: isGrass ? 0.42 : 0.36,
      alphaEnd: 0,
    });
  }

  stampSkidMark(x, z, yaw, offsetX = 0.88, lifetime = 9.0) {
    const rx = Math.cos(yaw) * offsetX;
    const rz = -Math.sin(yaw) * offsetX;
    for (const sign of [-1, 1]) {
      this.skids.spawn({
        x: x + rx * sign,
        y: 0.028,
        z: z + rz * sign,
        ry: yaw,
        lifetime,
        startScale: 1,
        endScale: 1,
        color: 0x0b0f17,
        alphaStart: 0.48,
        alphaEnd: 0,
      });
    }
  }

  spawnKOPartsAndConfetti(x, y, z, bodyColor = 0xff3b30) {
    // 4 spinning detached alloy wheels + charred metallic shrapnel + hot ember spray
    for (let i = 0; i < 4; i += 1) {
      const ang = (Math.PI * 0.5) * i + 0.4 + Math.random() * 0.4;
      const spd = 6.5 + Math.random() * 6.5;
      this.koWheels.spawn({
        x,
        y: y + 0.5,
        z,
        vx: Math.cos(ang) * spd,
        vy: 7 + Math.random() * 5,
        vz: Math.sin(ang) * spd,
        vrx: 11,
        vry: 6,
        lifetime: 2.1,
        startScale: 0.98,
        endScale: 0.85,
        gravity: 23,
        bounce: 0.44,
        color: 0x171a21,
        alphaStart: 1,
        alphaEnd: 0,
      });
    }

    for (let i = 0; i < 5; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 5.5 + Math.random() * 8;
      this.sparks.spawn({
        x,
        y: y + 0.7,
        z,
        vx: Math.cos(ang) * spd,
        vy: 7.5 + Math.random() * 5.5,
        vz: Math.sin(ang) * spd,
        vrx: 12,
        vry: 9,
        lifetime: 1.5,
        startScaleX: 1.9,
        startScaleY: 0.45,
        startScaleZ: 0.95,
        endScaleX: 1.5,
        endScaleY: 0.35,
        endScaleZ: 0.8,
        gravity: 23,
        bounce: 0.36,
        color: i % 2 === 0 ? 0x1e2530 : bodyColor,
        alphaStart: 1,
        alphaEnd: 0,
      });
    }

    this.spawnConfettiBurst(x, y + 1.4, z, 18);
  }

  spawnConfettiBurst(x, y, z, baseCount = 22) {
    // Hot glowing ember sparks & fiery debris on collisions/victories
    const n = this._count(baseCount);
    const emberPalette = [0xffedd5, 0xfdba74, 0xfb923c, 0xf97316, 0xfacc15];
    for (let i = 0; i < n; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 10.5;
      this.sparks.spawn({
        x: x + (Math.random() - 0.5) * 1.2,
        y: y + Math.random() * 0.8,
        z: z + (Math.random() - 0.5) * 1.2,
        vx: Math.cos(ang) * spd,
        vy: 5.0 + Math.random() * 7.5,
        vz: Math.sin(ang) * spd,
        vrx: 10 + Math.random() * 8,
        vry: 12 + Math.random() * 8,
        lifetime: 0.95 + Math.random() * 0.65,
        startScaleX: 0.55,
        startScaleY: 0.55,
        startScaleZ: 0.55,
        endScaleX: 0.1,
        endScaleY: 0.1,
        endScaleZ: 0.1,
        gravity: 16,
        bounce: 0.35,
        color: emberPalette[i % emberPalette.length],
        alphaStart: 1,
        alphaEnd: 0,
      });
    }
  }

  update(dt) {
    this.puffs.update(dt);
    this.sparks.update(dt);
    this.rings.update(dt);
    this.skids.update(dt);
    this.scorches.update(dt);
    this.koWheels.update(dt);
  }

  clear() {
    this.puffs.clear();
    this.sparks.clear();
    this.rings.clear();
    this.skids.clear();
    this.scorches.clear();
    this.koWheels.clear();
  }
}
