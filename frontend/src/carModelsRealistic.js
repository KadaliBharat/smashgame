import * as THREE from 'three';

/**
 * Sculpted realistic PBR automotive silhouettes for each vehicle class in CAR_CATALOG:
 * flared fenders, carbon splitters, smoked windshields, alloy 5-spoke wheels with
 * ventilated discs & brake calipers, LED headlights, wrap-around tail-lights, and exhaust tips.
 */

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds an extruded wedge chassis profile along +Z so hoods & windshields look sculpted.
 */
function createSlopedProfileGeometry(pointsXZ, width) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i += 1) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  // Rotate -90 deg around Y so profile's +X nose maps to +Z forward and width spans X
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic multi-part PBR tire + brushed alloy 5-spoke rim + brake caliper.
 */
export function buildRealisticWheelAssembly(scale = 1.0, chromeMat, carbonMat) {
  const wheelSpinGroup = new THREE.Group();
  const radius = 0.37 * scale;
  const width = 0.31 * scale;

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x13161b,
    roughness: 0.88,
    metalness: 0.04,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0x1c2128,
    roughness: 0.72,
    metalness: 0.06,
  });
  const alloyMat = chromeMat;
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x8b95a5,
    metalness: 0.88,
    roughness: 0.28,
  });

  // Tire carcass + chamfered shoulder ring
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI * 0.5);
  addMesh(wheelSpinGroup, tireGeo, rubberMat);

  const shoulderGeo = new THREE.CylinderGeometry(radius * 0.84, radius * 0.84, width + 0.015, 18);
  shoulderGeo.rotateZ(Math.PI * 0.5);
  addMesh(wheelSpinGroup, shoulderGeo, sidewallMat, 0, 0, 0, 0, 0, 0, false);

  // Outer alloy barrel & center hub
  const rimBarrelGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.025, 16);
  rimBarrelGeo.rotateZ(Math.PI * 0.5);
  addMesh(wheelSpinGroup, rimBarrelGeo, carbonMat, 0, 0, 0, 0, 0, 0, false);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.18, width + 0.05, 12);
  hubGeo.rotateZ(Math.PI * 0.5);
  addMesh(wheelSpinGroup, hubGeo, alloyMat, 0, 0, 0, 0, 0, 0, false);

  // 5-Spoke alloy star geometry
  const spokeGeo = new THREE.BoxGeometry(width + 0.036, radius * 1.12, 0.062 * scale);
  for (let s = 0; s < 5; s += 1) {
    const spoke = new THREE.Mesh(spokeGeo, alloyMat);
    spoke.rotation.x = (s * Math.PI) / 2.5;
    wheelSpinGroup.add(spoke);
  }

  // Brake disc visible behind spokes
  const discGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width * 0.4, 14);
  discGeo.rotateZ(Math.PI * 0.5);
  addMesh(wheelSpinGroup, discGeo, rotorMat, 0, 0, 0, 0, 0, 0, false);

  return wheelSpinGroup;
}

/**
 * Builds the sleek PBR vehicle chassis and returns material handles for dynamic lighting.
 */
export function buildRealisticChassis(carType, mats) {
  const group = new THREE.Group();
  const { paintMat, chromeMat, carbonMat, glassMat, headlightMat, taillightMat } = mats;

  let hlX = 0.62;
  let hlY = 0.44;
  let hlZ = 1.48;
  let tlZ = -1.46;
  let exhaustZ = -1.52;
  let exhaustY = 0.28;
  let spoilerTailY = 0.56;

  if (carType === 'truck') {
    // Armored Tactical Hauler / Heavy Pickup
    addMesh(group, new THREE.BoxGeometry(1.88, 0.48, 2.95), paintMat, 0, 0.56, 0.02);
    addMesh(group, new THREE.BoxGeometry(1.74, 0.46, 1.12), paintMat, 0, 1.0, 0.24);
    // Raked glass cabin windshield & side windows
    addMesh(group, new THREE.BoxGeometry(1.66, 0.34, 1.02), glassMat, 0, 1.0, 0.26);
    // Rear armored flatbed rails & matte cargo deck
    addMesh(group, new THREE.BoxGeometry(1.68, 0.14, 1.18), carbonMat, 0, 0.78, -0.82);
    addMesh(group, new THREE.BoxGeometry(1.76, 0.12, 0.12), chromeMat, 0, 1.24, -0.34);
    // Steel ram bull-bar & lower skid plate
    addMesh(group, new THREE.BoxGeometry(1.94, 0.28, 0.24), carbonMat, 0, 0.34, 1.54);
    addMesh(group, new THREE.BoxGeometry(1.42, 0.28, 0.08), chromeMat, 0, 0.58, 1.62);
    addMesh(group, new THREE.BoxGeometry(1.92, 0.22, 0.24), carbonMat, 0, 0.34, -1.5);
    // Dual exhausts & side running boards
    addMesh(group, new THREE.BoxGeometry(1.98, 0.08, 1.4), carbonMat, 0, 0.28, 0);
    hlX = 0.68;
    hlY = 0.62;
    hlZ = 1.5;
    tlZ = -1.5;
    exhaustZ = -1.56;
    exhaustY = 0.36;
    spoilerTailY = 0.64;
  } else if (carType === 'buggy') {
    // Dakar Desert Off-Road Buggy with tubular roll cage
    const chassisGeo = createSlopedProfileGeometry(
      [
        [-1.36, 0.28],
        [1.36, 0.28],
        [1.42, 0.48],
        [0.45, 0.68],
        [-0.45, 0.74],
        [-1.34, 0.58],
      ],
      1.36
    );
    addMesh(group, chassisGeo, paintMat, 0, 0, 0);
    addMesh(group, new THREE.BoxGeometry(1.56, 0.16, 0.22), carbonMat, 0, 0.32, 1.44);
    addMesh(group, new THREE.BoxGeometry(1.48, 0.16, 0.22), carbonMat, 0, 0.34, -1.4);
    // Matte carbon fender flares
    for (const sx of [-0.74, 0.74]) {
      addMesh(group, new THREE.BoxGeometry(0.24, 0.1, 0.66), carbonMat, sx, 0.56, 0.92);
      addMesh(group, new THREE.BoxGeometry(0.24, 0.1, 0.66), carbonMat, sx, 0.58, -0.92);
    }
    // Steel tubular roll cage posts & roof crossbar
    const strutGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8);
    for (const [rx, rz, tilt] of [
      [-0.5, 0.28, -0.42],
      [0.5, 0.28, -0.42],
      [-0.52, -0.78, 0.38],
      [0.52, -0.78, 0.38],
    ]) {
      addMesh(group, strutGeo, chromeMat, rx, 0.9, rz, tilt, 0, 0);
    }
    addMesh(group, new THREE.BoxGeometry(1.08, 0.07, 0.74), carbonMat, 0, 1.18, -0.24);
    addMesh(group, new THREE.BoxGeometry(0.92, 0.24, 0.62), glassMat, 0, 0.9, -0.18);
    // Rear engine mesh bay + spoiler
    addMesh(group, new THREE.BoxGeometry(1.38, 0.08, 0.32), carbonMat, 0, 1.24, -0.82);
    hlX = 0.54;
    hlY = 0.46;
    hlZ = 1.44;
    tlZ = -1.4;
    exhaustZ = -1.48;
  } else if (carType === 'bubble') {
    // Rally Compact RS Hatchback
    const hatchGeo = createSlopedProfileGeometry(
      [
        [-1.3, 0.24],
        [1.26, 0.24],
        [1.3, 0.52],
        [0.64, 0.72],
        [0.14, 1.12],
        [-0.92, 1.1],
        [-1.3, 0.64],
      ],
      1.56
    );
    addMesh(group, hatchGeo, paintMat, 0, 0, 0);
    addMesh(group, new THREE.BoxGeometry(1.4, 0.36, 1.02), glassMat, 0, 0.88, -0.22);
    // Front black splitter + rally air dam
    addMesh(group, new THREE.BoxGeometry(1.64, 0.12, 0.28), carbonMat, 0, 0.24, 1.24);
    addMesh(group, new THREE.BoxGeometry(1.56, 0.12, 0.22), carbonMat, 0, 0.24, -1.26);
    // Roof spoiler & hood scoop
    addMesh(group, new THREE.BoxGeometry(1.42, 0.09, 0.34), carbonMat, 0, 1.16, -0.98, 0.12, 0, 0);
    addMesh(group, new THREE.BoxGeometry(0.46, 0.08, 0.34), carbonMat, 0, 0.68, 0.86);
    hlX = 0.56;
    hlY = 0.46;
    hlZ = 1.32;
    tlZ = -1.32;
    exhaustZ = -1.36;
  } else if (carType === 'patrol') {
    // Police Interceptor V8 Sedan
    const sedanGeo = createSlopedProfileGeometry(
      [
        [-1.44, 0.24],
        [1.44, 0.24],
        [1.48, 0.48],
        [0.62, 0.66],
        [0.16, 1.04],
        [-0.76, 1.04],
        [-1.24, 0.68],
        [-1.44, 0.56],
      ],
      1.68
    );
    addMesh(group, sedanGeo, paintMat, 0, 0, 0);
    // Contrasting white/charcoal tactical door panels & push bumper
    addMesh(group, new THREE.BoxGeometry(1.72, 0.3, 0.98), createWhiteDoorTrimMat(), 0, 0.42, -0.15);
    addMesh(group, new THREE.BoxGeometry(1.46, 0.32, 1.02), glassMat, 0, 0.86, -0.25);
    addMesh(group, new THREE.BoxGeometry(1.66, 0.14, 0.22), carbonMat, 0, 0.24, 1.44);
    addMesh(group, new THREE.BoxGeometry(0.92, 0.32, 0.16), carbonMat, 0, 0.42, 1.54);
    // Sleek Low-Profile Red/Blue Emissive Roof Siren Lightbar
    const sirenRedMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    });
    const sirenBlueMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    });
    addMesh(group, new THREE.BoxGeometry(0.45, 0.1, 0.22), sirenRedMat, -0.28, 1.12, -0.22);
    addMesh(group, new THREE.BoxGeometry(0.45, 0.1, 0.22), sirenBlueMat, 0.28, 1.12, -0.22);
    addMesh(group, new THREE.BoxGeometry(0.18, 0.1, 0.22), chromeMat, 0, 1.12, -0.22);
    hlX = 0.62;
    hlY = 0.44;
    hlZ = 1.48;
    tlZ = -1.46;
    exhaustZ = -1.52;
  } else if (carType === 'interceptor') {
    // Twin-Turbine Hyper Wedge Coupe
    const hyperGeo = createSlopedProfileGeometry(
      [
        [-1.48, 0.22],
        [1.48, 0.22],
        [1.52, 0.4],
        [0.48, 0.62],
        [-0.08, 0.96],
        [-0.84, 0.94],
        [-1.48, 0.56],
      ],
      1.74
    );
    addMesh(group, hyperGeo, paintMat, 0, 0, 0);
    addMesh(group, new THREE.BoxGeometry(1.36, 0.28, 0.98), glassMat, 0, 0.78, -0.3);
    addMesh(group, new THREE.BoxGeometry(1.82, 0.09, 0.32), carbonMat, 0, 0.21, 1.44);
    addMesh(group, new THREE.BoxGeometry(1.78, 0.16, 0.28), carbonMat, 0, 0.25, -1.44);
    // Twin brushed titanium rear turbine pods & aero stabilizer fins
    const podGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.85, 12);
    podGeo.rotateX(Math.PI * 0.5);
    addMesh(group, podGeo, chromeMat, -0.44, 0.72, -1.04);
    addMesh(group, podGeo, chromeMat, 0.44, 0.72, -1.04);
    addMesh(group, new THREE.BoxGeometry(1.7, 0.07, 0.34), carbonMat, 0, 1.04, -1.26);
    hlX = 0.66;
    hlY = 0.38;
    hlZ = 1.52;
    tlZ = -1.5;
    exhaustZ = -1.56;
    spoilerTailY = 0.5;
  } else {
    // 'racer' — GT Apex Widebody Supercar
    const gtGeo = createSlopedProfileGeometry(
      [
        [-1.46, 0.22],
        [1.46, 0.22],
        [1.5, 0.44],
        [0.54, 0.64],
        [0.02, 0.98],
        [-0.78, 0.98],
        [-1.42, 0.58],
      ],
      1.72
    );
    addMesh(group, gtGeo, paintMat, 0, 0, 0);
    // Smoked wraparound cockpit glass
    addMesh(group, new THREE.BoxGeometry(1.42, 0.28, 1.04), glassMat, 0, 0.81, -0.26);
    // Carbon front aero splitter, side skirts & rear diffuser
    addMesh(group, new THREE.BoxGeometry(1.8, 0.09, 0.3), carbonMat, 0, 0.21, 1.44);
    addMesh(group, new THREE.BoxGeometry(1.82, 0.09, 1.78), carbonMat, 0, 0.21, 0);
    addMesh(group, new THREE.BoxGeometry(1.76, 0.16, 0.28), carbonMat, 0, 0.25, -1.42);
    // Rear carbon GT Wing on twin pylons
    addMesh(group, new THREE.BoxGeometry(0.08, 0.34, 0.24), carbonMat, -0.46, 0.76, -1.28);
    addMesh(group, new THREE.BoxGeometry(0.08, 0.34, 0.24), carbonMat, 0.46, 0.76, -1.28);
    addMesh(group, new THREE.BoxGeometry(1.72, 0.06, 0.34), carbonMat, 0, 0.94, -1.32, -0.1, 0, 0);
    // Front intake grille
    addMesh(group, new THREE.BoxGeometry(1.06, 0.18, 0.1), carbonMat, 0, 0.32, 1.5);
    hlX = 0.64;
    hlY = 0.41;
    hlZ = 1.5;
    tlZ = -1.46;
    exhaustZ = -1.52;
    spoilerTailY = 0.5;
  }

  // Twin Brushed Chrome Exhaust Tailpipes
  const exhaustGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.26, 10);
  exhaustGeo.rotateX(Math.PI * 0.5);
  addMesh(group, exhaustGeo, chromeMat, -0.38, exhaustY, exhaustZ, 0, 0, 0, false);
  addMesh(group, exhaustGeo, chromeMat, 0.38, exhaustY, exhaustZ, 0, 0, 0, false);

  // Recessed LED Projector Headlights (+Z)
  const headGeo = new THREE.BoxGeometry(0.28, 0.11, 0.08);
  addMesh(group, headGeo, headlightMat, -hlX, hlY, hlZ, 0, 0.12, 0, false);
  addMesh(group, headGeo, headlightMat, hlX, hlY, hlZ, 0, -0.12, 0, false);

  // Sleek Red LED Taillight Bars (-Z)
  const tailGeo = new THREE.BoxGeometry(0.36, 0.1, 0.08);
  addMesh(group, tailGeo, taillightMat, -hlX * 0.9, spoilerTailY, tlZ, 0, 0, 0, false);
  addMesh(group, tailGeo, taillightMat, hlX * 0.9, spoilerTailY, tlZ, 0, 0, 0, false);

  return { group, exhaustY, exhaustZ };
}

function createWhiteDoorTrimMat() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xeaf0f6,
    roughness: 0.24,
    metalness: 0.1,
    clearcoat: 0.85,
  });
}
