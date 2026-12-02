import * as THREE from 'three';

/**
 * Procedural PBR material factories for automotive metallic clearcoat paint,
 * smoked laminated glass, brushed aluminum, carbon fiber trim, and vulcanized rubber.
 */

export function createRealisticAutoPaintMaterial(colorHex, flakeNormalMap = null) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.44,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    normalMap: flakeNormalMap || null,
    normalScale: new THREE.Vector2(0.08, 0.08),
    envMapIntensity: 1.45,
  });
}

export function createChromeMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xe6edf5,
    metalness: 0.94,
    roughness: 0.12,
    envMapIntensity: 1.6,
  });
}

export function createCarbonTrimMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.22,
    roughness: 0.46,
    envMapIntensity: 0.9,
  });
}

export function createSmokedGlassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x0b121c,
    metalness: 0.2,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 1.75,
  });
}

/**
 * Compatibility no-ops cleanly preserved if referenced externally.
 */
export function attachCarOutlines() {}
export function attachExpressiveEyeRig() {
  return null;
}
export function updateExpressiveEyeRig() {}
