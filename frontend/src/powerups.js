import * as THREE from 'three';
import { healKart } from './health.js';
import { PICKUP_PADS } from './scene.js';

export const POWERUP_CONFIGS = Object.freeze({
  speedBoost: {
    id: 'speedBoost',
    label: 'Turbo Boost',
    color: 0xfacc15,
    duration: 7.0,
    icon: './icons/boost.svg',
  },
  health: {
    id: 'health',
    label: 'Repair Kit',
    color: 0x4ade80,
    healAmount: 45,
    icon: './icons/health.svg',
  },
  shield: {
    id: 'shield',
    label: 'Energy Shield',
    color: 0x38bdf8,
    duration: 8.0,
    icon: './icons/shield.svg',
  },
  weaponUpgrade: {
    id: 'weaponUpgrade',
    label: 'Overdrive',
    color: 0xc084fc,
    duration: 12.0,
    icon: './icons/upgrade.svg',
  },
});

const POWERUP_KEYS = ['speedBoost', 'health', 'shield', 'weaponUpgrade'];

/**
 * Pure helper activating a power-up effect on a kart.
 * @param {any} kart
 * @param {'speedBoost' | 'health' | 'shield' | 'weaponUpgrade'} type
 */
export function activatePowerup(kart, type) {
  if (!kart.alive) return;
  const cfg = POWERUP_CONFIGS[type];
  if (!cfg) return;

  if (type === 'health') {
    healKart(kart, cfg.healAmount);
  } else if (type === 'speedBoost') {
    kart.activePowerups.speedBoost = cfg.duration;
    kart.physics.boostEnergy = kart.physics.maxBoostEnergy;
  } else if (type === 'shield') {
    kart.activePowerups.shield = cfg.duration;
  } else if (type === 'weaponUpgrade') {
    kart.activePowerups.weaponUpgrade = cfg.duration;
  }
}

/**
 * Builds distinct low-poly 3D meshes for each cartoon power-up type.
 * @param {string} type
 */
function createPowerupMesh(type) {
  const cfg = POWERUP_CONFIGS[type];
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: cfg.color,
    emissive: cfg.color,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(1.02, 14, 10),
    new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(aura);

  if (type === 'health') {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.38), mat);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 0.38), mat);
    group.add(vBar, hBar);
  } else if (type === 'shield') {
    const shieldCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), mat);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.1, 8, 18),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    group.add(shieldCore, ring);
  } else if (type === 'weaponUpgrade') {
    const starA = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), mat);
    const starB = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), mat);
    starB.rotation.y = Math.PI * 0.25;
    group.add(starA, starB);
  } else {
    // speedBoost bolt / diamond cone pair
    const topCone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.8, 6), mat);
    topCone.position.y = 0.25;
    const botCone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.8, 6), mat);
    botCone.rotation.z = Math.PI;
    botCone.position.y = -0.25;
    group.add(topCone, botCone);
  }

  return group;
}

/**
 * Manages power-up spawning, floating animation, pickup detection, and respawn timers.
 */
export class PowerupManager {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.items = [];

    const pads = PICKUP_PADS.filter((p) => p.kind === 'powerup');
    pads.forEach((pad, idx) => {
      const type = POWERUP_KEYS[idx % POWERUP_KEYS.length];
      const mesh = createPowerupMesh(type);
      mesh.position.set(pad.x, 1.1, pad.z);
      scene.add(mesh);

      this.items.push({
        id: pad.id,
        kind: 'powerup',
        type,
        x: pad.x,
        z: pad.z,
        active: true,
        respawnTimer: 0,
        mesh,
        phase: idx * 1.1,
      });
    });
  }

  reset() {
    this.items.forEach((item, idx) => {
      const type = POWERUP_KEYS[idx % POWERUP_KEYS.length];
      this._setItemType(item, type);
      item.active = true;
      item.respawnTimer = 0;
      item.mesh.visible = true;
    });
  }

  _setItemType(item, newType) {
    if (item.type === newType) return;
    this.scene.remove(item.mesh);
    item.mesh.traverse((c) => {
      if (c.isMesh) {
        c.geometry?.dispose();
        c.material?.dispose();
      }
    });
    item.type = newType;
    item.mesh = createPowerupMesh(newType);
    item.mesh.position.set(item.x, 1.1, item.z);
    this.scene.add(item.mesh);
  }

  /**
   * Animates floating/spinning power-ups and checks kart pickup.
   * @param {Array<any>} karts
   * @param {number} dt
   * @param {number} elapsed
   * @returns {Array<{ kart: any, type: string }>}
   */
  update(karts, dt, elapsed) {
    const collected = [];

    for (const item of this.items) {
      if (!item.active) {
        item.respawnTimer -= dt;
        if (item.respawnTimer <= 0) {
          const nextType =
            POWERUP_KEYS[(POWERUP_KEYS.indexOf(item.type) + 1) % POWERUP_KEYS.length];
          this._setItemType(item, nextType);
          item.active = true;
          item.mesh.visible = true;
        }
        continue;
      }

      item.mesh.rotation.y += dt * 2.3;
      item.mesh.position.y = 1.15 + Math.sin(elapsed * 3.4 + item.phase) * 0.25;

      for (const kart of karts) {
        if (!kart.alive) continue;
        const dist = Math.hypot(kart.physics.x - item.x, kart.physics.z - item.z);
        if (dist <= 2.6) {
          activatePowerup(kart, item.type);
          item.active = false;
          item.respawnTimer = 11.5;
          item.mesh.visible = false;
          collected.push({ kart, type: item.type });
          break;
        }
      }
    }

    return collected;
  }
}
