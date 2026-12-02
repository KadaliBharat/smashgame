import * as THREE from 'three';

/**
 * Realistic modern motorsport stadium environment builders:
 * atmospheric Rayleigh/Mie sky shader, layered alpine mountain ranges,
 * normal-mapped turf & asphalt with reflective damp puddles, weathered racing curbs,
 * grandstands with realistic InstancedMesh spectators, fluttering fabric banners,
 * birds, and atmospheric sunlit dust motes.
 */

export function makeRepeatedTexture(baseTex, repeatX, repeatY, isColor = true) {
  if (!baseTex) return null;
  const tex = baseTex.clone();
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (!isColor) tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Physically inspired atmospheric gradient sky shader with Mie solar glare,
 * horizon scatter, subtle high-altitude cirrus wisps, and night stars.
 */
export function createEnhancedSkyDome() {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x205493) },
    uHorizonColor: { value: new THREE.Color(0xb7d4ea) },
    uBottomColor: { value: new THREE.Color(0x3a472d) },
    uSunColor: { value: new THREE.Color(0xfff0d4) },
    uSunDiscColor: { value: new THREE.Color(0xfffaf0) },
    uSunDir: { value: new THREE.Vector3(0.48, 0.58, 0.36).normalize() },
    uStarOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDiscColor;
      uniform vec3 uSunDir;
      uniform float uStarOpacity;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 sky = mix(uHorizonColor, uTopColor, pow(max(h, 0.0), 0.56));
        float horizonGlow = exp(-abs(h) * 6.5);
        sky = mix(sky, uSunColor, horizonGlow * 0.22);
        sky = mix(sky, uBottomColor, smoothstep(0.0, -0.18, h));

        // High-altitude wispy clouds
        if (h > 0.03) {
          vec2 cuv = dir.xz / (h + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
          float c1 = noise2(cuv * 2.2) * 0.65 + noise2(cuv * 4.8) * 0.35;
          float cloudMask = smoothstep(0.56, 0.86, c1) * smoothstep(0.03, 0.25, h) * (1.0 - uStarOpacity * 0.6);
          vec3 cloudCol = mix(uHorizonColor, uSunColor, 0.45);
          sky = mix(sky, cloudCol, cloudMask * 0.36);
        }

        // Mie forward scattering + solar disc
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        sky += uSunColor * (pow(sunAmt, 10.0) * 0.28 + pow(sunAmt, 72.0) * 0.55);
        sky += uSunDiscColor * smoothstep(0.9972, 0.9994, sunAmt) * 1.3;

        if (uStarOpacity > 0.01 && h > 0.06) {
          vec3 grid = floor(dir * 210.0);
          float r = hash31(grid);
          if (r > 0.9925) {
            float twinkle = 0.55 + 0.45 * sin(uTime * 2.8 + r * 95.0);
            sky += vec3(0.86, 0.91, 1.0) * uStarOpacity * twinkle * smoothstep(0.06, 0.28, h);
          }
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(280, 36, 22), skyMat);
  mesh.name = 'SkyDome';
  return { mesh, uniforms, material: skyMat };
}

/**
 * Soft smooth radial contact-shadow decal placed slightly above floor surface.
 */
export function createGroundShadowDecal(shadowTex, width, depth, opacity = 0.72) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      map: shadowTex || null,
      color: shadowTex ? 0xffffff : 0x050810,
      transparent: true,
      opacity: shadowTex ? opacity : opacity * 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.016;
  return mesh;
}

/**
 * Builds normal-mapped natural turf, motorsport asphalt with roughness maps,
 * realistic damp puddles, weathered racing apex curbs, and central race logo pad.
 */
export function buildEnhancedArenaFloor(parent, textures, puddleMaskTex, halfSize) {
  const size = halfSize * 2;
  const turfMap = makeRepeatedTexture(textures.arenaFloor, 5, 5, true);
  const turfNorm = makeRepeatedTexture(textures.arenaFloorNormal, 10, 10, false);
  const floorMat = new THREE.MeshStandardMaterial({
    map: turfMap,
    normalMap: turfNorm || null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: turfMap ? 0xffffff : 0x35582e,
    roughness: 0.92,
    metalness: 0.0,
  });

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  parent.add(floorMesh);

  const outerMat = new THREE.MeshStandardMaterial({
    map: makeRepeatedTexture(textures.arenaFloor, 15, 15, true),
    color: 0x6f8463,
    roughness: 0.96,
  });
  const outerMesh = new THREE.Mesh(new THREE.PlaneGeometry(380, 380), outerMat);
  outerMesh.rotation.x = -Math.PI / 2;
  outerMesh.position.y = -0.06;
  outerMesh.receiveShadow = true;
  parent.add(outerMesh);

  const makeRoadMat = (rx, ry) =>
    new THREE.MeshStandardMaterial({
      map: makeRepeatedTexture(textures.asphaltRoad, rx, ry, true),
      normalMap: makeRepeatedTexture(textures.asphaltRoadNormal, rx * 2, ry * 2, false),
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: makeRepeatedTexture(textures.asphaltRoughness, rx, ry, false),
      color: textures.asphaltRoad ? 0xffffff : 0x262b33,
      roughness: 0.85,
      metalness: 0.06,
      envMapIntensity: 0.95,
    });

  const asphaltMatH = makeRoadMat(8, 1);
  const asphaltMatV = makeRoadMat(1, 8);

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

  const cornerDiscGeo = new THREE.CircleGeometry(5.75, 24);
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

  // Realistic weathered racing center-line dashes
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.78,
    transparent: true,
    opacity: 0.68,
  });
  const dashGeoH = new THREE.PlaneGeometry(3.2, 0.36);
  const dashGeoV = new THREE.PlaneGeometry(0.36, 3.2);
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

  // FIA-style weathered Concrete Apex Curbs
  const curbRed = new THREE.MeshStandardMaterial({ color: 0x992b2b, roughness: 0.78 });
  const curbWhite = new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.78 });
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
      pieceA.castShadow = true;
      pieceA.receiveShadow = true;
      parent.add(pieceA);

      const pieceB = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 2.5), mat);
      pieceB.position.set(cx, 0.045, cz + sz * i * 2.6);
      pieceB.castShadow = true;
      pieceB.receiveShadow = true;
      parent.add(pieceB);
    }
  }

  // Central Tarmac Medallion with muted gold painted track ring
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(12.2, 32), asphaltMatH);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.018;
  plaza.receiveShadow = true;
  parent.add(plaza);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xd4a428,
    roughness: 0.56,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(9.2, 10.8, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.024;
  ring.receiveShadow = true;
  parent.add(ring);

  const centerHex = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x992b2b, roughness: 0.62 })
  );
  centerHex.rotation.x = -Math.PI / 2;
  centerHex.position.y = 0.025;
  centerHex.receiveShadow = true;
  parent.add(centerHex);

  // Glossy Clearcoat Water Puddles reflecting real sky & headlights (High/Ultra only)
  const puddleGroup = new THREE.Group();
  puddleGroup.name = 'ReflectivePuddles';
  if (puddleMaskTex) {
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x161d28,
      roughness: 0.03,
      metalness: 0.86,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      alphaMap: puddleMaskTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      envMapIntensity: 1.9,
    });
    const puddleSpots = [
      [-10, -42, 4.8, 3.2, 0.3],
      [14, 41.5, 5.4, 3.6, -0.4],
      [-42, -16, 3.9, 5.1, 0.2],
      [41.8, 19, 3.5, 4.5, -0.25],
      [6.4, -6.4, 4.4, 3.6, 0.65],
    ];
    for (const [px, pz, sx, sz, rot] of puddleSpots) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), puddleMat);
      patch.rotation.x = -Math.PI / 2;
      patch.rotation.z = rot;
      patch.position.set(px, 0.022, pz);
      patch.receiveShadow = true;
      puddleGroup.add(patch);
    }
  }
  parent.add(puddleGroup);

  const foliage = buildInstancedNaturalTurfTufts(parent, halfSize);

  return { puddleGroup, foliage };
}

function buildInstancedNaturalTurfTufts(parent, halfSize) {
  const tuftPositions = [];

  const isOnRoadOrPlaza = (x, z) => {
    if (Math.hypot(x, z) < 13.5) return true;
    if (Math.abs(x) < 6.4 || Math.abs(z) < 6.4) return true;
    if (Math.abs(Math.abs(x) - 42) < 6.8 || Math.abs(Math.abs(z) - 42) < 6.8) return true;
    return false;
  };

  for (let i = 0; i < 240; i += 1) {
    const a = i * 2.39996;
    const band = i % 3 === 0 ? 49.5 + (i % 5) * 0.85 : 16.5 + ((i * 7) % 19);
    const x = Math.max(-(halfSize - 2), Math.min(halfSize - 2, Math.cos(a) * band));
    const z = Math.max(-(halfSize - 2), Math.min(halfSize - 2, Math.sin(a) * band));
    if (isOnRoadOrPlaza(x, z)) continue;
    tuftPositions.push([x, z, a]);
  }

  const tuftGeo = new THREE.ConeGeometry(0.14, 0.34, 3);
  tuftGeo.translate(0, 0.17, 0);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x3f6234, roughness: 0.9 });
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftPositions.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  tuftPositions.forEach(([x, z, ang], i) => {
    dummy.position.set(x, 0.0, z);
    dummy.rotation.set(0.06, ang, 0.05);
    const s = 0.72 + (i % 5) * 0.12;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    c.setHex(i % 2 === 0 ? 0x456b38 : 0x36542c);
    tuftMesh.setColorAt(i, c);
  });
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  parent.add(tuftMesh);

  return {
    tuftMesh,
    setDensity(scale) {
      tuftMesh.count = Math.max(8, Math.round(tuftPositions.length * scale));
    },
  };
}

/**
 * Builds distant rocky alpine ridges with irregular stone-to-snow transitions and haze depth.
 */
export function buildSnowCappedMountainRanges(parent) {
  const makeMountainGeo = (rad, h, segs) => {
    const geo = new THREE.ConeGeometry(rad, h, segs, 4);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const baseForest = new THREE.Color(0x283c2b);
    const stone = new THREE.Color(0x4b535e);
    const snow = new THREE.Color(0xdde6ef);
    const tmp = new THREE.Color();

    let maxY = -Infinity;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      // Displace mid-ridge vertices slightly for craggy natural rock silhouette
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ridgeJolt = Math.sin(vx * 0.19 + vz * 0.17) * 1.8;
      if (vy > -h * 0.45 && vy < h * 0.48) {
        pos.setX(i, vx + ridgeJolt);
        pos.setZ(i, vz - ridgeJolt * 0.7);
      }
      if (vy > maxY) maxY = vy;
      if (vy < minY) minY = vy;
    }
    geo.computeVertexNormals();

    const span = Math.max(1, maxY - minY);
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      const t = (y - minY) / span + Math.sin(pos.getX(i) * 0.14) * 0.05;
      if (t > 0.72) {
        tmp.copy(stone).lerp(snow, Math.min(1, (t - 0.72) * 5.0));
      } else if (t > 0.32) {
        tmp.copy(baseForest).lerp(stone, (t - 0.32) / 0.4);
      } else {
        tmp.copy(baseForest);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };

  const nearGeo = makeMountainGeo(30, 38, 10);
  const farGeo = makeMountainGeo(46, 56, 12);

  const nearMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.04,
  });
  const farMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
  });

  for (let i = 0; i < 18; i += 1) {
    const angle = (Math.PI * 2 * i) / 18;
    const dist = 128 + (i % 3) * 9;
    const scaleY = 0.72 + (i % 3) * 0.24;
    const peak = new THREE.Mesh(nearGeo, nearMat);
    peak.scale.set(1.0 + (i % 2) * 0.22, scaleY, 1.0);
    peak.position.set(Math.cos(angle) * dist, 15 * scaleY, Math.sin(angle) * dist);
    peak.rotation.y = angle + i * 0.4;
    parent.add(peak);
  }

  for (let i = 0; i < 20; i += 1) {
    const angle = (Math.PI * 2 * (i + 0.5)) / 20;
    const dist = 180 + (i % 2) * 18;
    const scaleY = 0.85 + (i % 4) * 0.22;
    const peak = new THREE.Mesh(farGeo, farMat);
    peak.scale.set(1.2, scaleY, 1.2);
    peak.position.set(Math.cos(angle) * dist, 21 * scaleY, Math.sin(angle) * dist);
    peak.rotation.y = angle;
    parent.add(peak);
  }
}

/**
 * Builds Modern Motorsport Grandstands, vertex-shader track flags, InstancedMesh crowd,
 * circling stadium birds, subtle drifting clouds, and sun dust motes.
 */
export function buildStadiumCrowdAndAmbient(parent, animatedProps) {
  const standPositions = [
    { x: 0, z: -69, rotY: 0 },
    { x: 0, z: 69, rotY: Math.PI },
    { x: -69, z: 0, rotY: Math.PI * 0.5 },
    { x: 69, z: 0, rotY: -Math.PI * 0.5 },
  ];
  const tierColors = [0x1c212b, 0x262e3d, 0x313b4e];
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.45 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x272d38, roughness: 0.5, metalness: 0.6 });
  const bannerTimeUniform = { value: 0 };

  const createFlagMaterial = (hexColor) => {
    const mat = new THREE.MeshStandardMaterial({
      color: hexColor,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = bannerTimeUniform;
      shader.vertexShader =
        'uniform float uTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float wave = sin(uTime * 4.5 + position.x * 2.1 + position.y * 1.4) * 0.18 * uv.x;
          transformed.z += wave;
          `
        );
    };
    return mat;
  };

  const fanSpecs = [];
  const standRight = new THREE.Vector3();
  const standFwd = new THREE.Vector3();
  const flagPalette = [0xb91c1c, 0x1d4ed8, 0xd97706, 0x0f766e, 0x334155];

  standPositions.forEach((st, standIdx) => {
    const group = new THREE.Group();
    group.position.set(st.x, 0, st.z);
    group.rotation.y = st.rotY;

    for (let i = 0; i < 3; i += 1) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(52, 2.0, 4.0),
        new THREE.MeshStandardMaterial({ color: tierColors[i], roughness: 0.72, metalness: 0.1 })
      );
      tier.position.set(0, 1.0 + i * 1.9, -i * 3.6);
      tier.castShadow = true;
      tier.receiveShadow = true;
      group.add(tier);

      for (let sx = -23; sx <= 23; sx += 2.6) {
        standRight.set(Math.cos(st.rotY), 0, -Math.sin(st.rotY));
        standFwd.set(Math.sin(st.rotY), 0, Math.cos(st.rotY));
        const localZ = -i * 3.6;
        const wx = st.x + standRight.x * sx + standFwd.x * localZ;
        const wz = st.z + standRight.z * sx + standFwd.z * localZ;
        fanSpecs.push({
          x: wx,
          y: 2.3 + i * 1.9,
          z: wz,
          rotY: st.rotY,
          phase: sx * 0.45 + standIdx * 1.7 + i * 0.9,
          colorIndex: Math.abs(Math.round(sx) + i + standIdx) % 7,
        });
      }
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(54, 0.65, 13.5), canopyMat);
    roof.position.set(0, 11.4, -5.2);
    roof.rotation.x = 0.12;
    roof.castShadow = true;
    group.add(roof);

    for (const px of [-24, 0, 24]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 11.5, 10), pillarMat);
      post.position.set(px, 5.75, -10.4);
      group.add(post);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.0, 6), pillarMat);
      pole.position.set(px, 13.2, 0.9);
      group.add(pole);

      const flagGeo = new THREE.PlaneGeometry(2.3, 1.2, 8, 2);
      flagGeo.translate(1.15, 0, 0);
      const flag = new THREE.Mesh(
        flagGeo,
        createFlagMaterial(flagPalette[(standIdx + Math.abs(px)) % flagPalette.length])
      );
      flag.position.set(px, 14.0, 0.9);
      group.add(flag);
    }

    parent.add(group);
  });

  // Realistic Motorsport Spectator Crowd (InstancedMesh in natural team jackets/tees)
  const fanGeo = new THREE.CapsuleGeometry(0.36, 0.58, 4, 8);
  const fanMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
  const crowdMesh = new THREE.InstancedMesh(fanGeo, fanMat, fanSpecs.length);
  const c = new THREE.Color();
  const fanPalette = [0x991b1b, 0x1e40af, 0xe2e8f0, 0x475569, 0xb45309, 0x0f766e, 0x1e293b];
  fanSpecs.forEach((f, idx) => {
    c.setHex(fanPalette[(f.colorIndex + idx) % fanPalette.length]);
    crowdMesh.setColorAt(idx, c);
  });
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  parent.add(crowdMesh);

  // Subtle birds high overhead
  const birdCount = 10;
  const birdShape = new THREE.ConeGeometry(0.32, 1.25, 3);
  birdShape.rotateZ(Math.PI * 0.5);
  birdShape.scale(1.5, 0.22, 0.85);
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
  const birdMesh = new THREE.InstancedMesh(birdShape, birdMat, birdCount);
  parent.add(birdMesh);

  // Atmospheric sun dust motes
  const moteCount = 120;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i += 1) {
    motePositions[i * 3] = ((i * 73) % 106) - 53;
    motePositions[i * 3 + 1] = 1.2 + ((i * 31) % 10) * 1.1;
    motePositions[i * 3 + 2] = ((i * 59) % 106) - 53;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xfff3d1,
    size: 0.16,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  parent.add(motePoints);

  const dummy = new THREE.Object3D();
  let cheerTimer = 0;
  let crowdStride = 1;

  // Soft distant clouds & sleek Goodyear-style stadium camera blimp
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0.9,
  });
  const cloudPositions = [
    [-48, 38, -68],
    [40, 42, -74],
    [-64, 39, 28],
    [56, 40, 44],
  ];
  for (const [cx, cy, cz] of cloudPositions) {
    const cloud = new THREE.Group();
    cloud.position.set(cx, cy, cz);
    const puffs = [
      [0, 0, 0, 4.4],
      [-3.8, -0.5, 0.4, 3.2],
      [3.9, -0.4, -0.3, 3.3],
      [1.2, 1.4, 0.2, 2.8],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), cloudMat);
      puff.position.set(px, py, pz);
      cloud.add(puff);
    }
    parent.add(cloud);
    animatedProps.push({ type: 'cloud', object: cloud, baseX: cx, phase: cx * 0.1 });
  }

  const blimp = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.SphereGeometry(4.0, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.35 })
  );
  hull.scale.set(0.95, 0.9, 2.4);
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(3.86, 3.86, 2.5, 20),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35, metalness: 0.25 })
  );
  stripe.rotation.x = Math.PI * 0.5;
  const gondola = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.1, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
  );
  gondola.position.y = -3.9;
  blimp.add(hull, stripe, gondola);
  blimp.position.set(0, 36, -42);
  parent.add(blimp);
  animatedProps.push({ type: 'blimp', object: blimp, radius: 55, height: 36 });

  return {
    triggerCheer(duration = 2.4) {
      cheerTimer = Math.max(cheerTimer, duration);
    },
    setCrowdStep(step) {
      crowdStride = Math.max(1, step | 0);
      crowdMesh.count = Math.max(12, Math.floor(fanSpecs.length / crowdStride));
    },
    setMotesVisible(visible) {
      motePoints.visible = visible;
    },
    update(time, dt) {
      bannerTimeUniform.value = time;
      if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);

      const cheering = cheerTimer > 0;
      const bounceAmp = cheering ? 0.42 : 0.1;
      const bounceFreq = cheering ? 10.5 : 3.2;
      const count = crowdMesh.count;

      for (let i = 0; i < count; i += 1) {
        const f = fanSpecs[Math.min(fanSpecs.length - 1, i * crowdStride)];
        const hop = Math.max(0, Math.sin(time * bounceFreq + f.phase)) * bounceAmp;
        const tilt = Math.sin(time * (cheering ? 8.5 : 2.0) + f.phase * 1.3) * (cheering ? 0.2 : 0.06);
        dummy.position.set(f.x, f.y + hop, f.z);
        dummy.rotation.set(0, f.rotY, tilt);
        dummy.scale.set(1, 1 + hop * 0.18, 1);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;

      for (let b = 0; b < birdCount; b += 1) {
        const ang = time * 0.26 + (b * Math.PI * 2) / birdCount;
        const r = 36 + (b % 3) * 14;
        const y = 25 + Math.sin(time * 2.1 + b) * 2.0;
        dummy.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
        dummy.rotation.set(0, -ang + Math.PI * 0.5, Math.sin(time * 7.5 + b * 2) * 0.25);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        birdMesh.setMatrixAt(b, dummy.matrix);
      }
      birdMesh.instanceMatrix.needsUpdate = true;

      if (motePoints.visible) {
        motePoints.rotation.y = time * 0.015;
        motePoints.position.y = Math.sin(time * 0.6) * 0.3;
      }
    },
  };
}
