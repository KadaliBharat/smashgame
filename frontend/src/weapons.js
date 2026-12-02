import * as THREE from 'three';
import { PICKUP_PADS } from './scene.js';

export const WEAPON_CONFIGS = Object.freeze({
  blaster: {
    id: 'blaster',
    label: 'Turbo Blaster',
    icon: './icons/blaster.svg',
    cooldown: 0.28,
    speed: 58,
    damage: 22,
    knockback: 8,
    blastRadius: 0,
    ammoGrant: Infinity,
  },
  rocket: {
    id: 'rocket',
    label: 'Rocket Launcher',
    icon: './icons/rocket.svg',
    cooldown: 0.62,
    speed: 45,
    damage: 48,
    knockback: 22,
    blastRadius: 6.4,
    ammoGrant: 5,
  },
  bomb: {
    id: 'bomb',
    label: 'Smash Bomb',
    icon: './icons/bomb.svg',
    cooldown: 0.72,
    speed: 0,
    damage: 62,
    knockback: 28,
    blastRadius: 7.8,
    ammoGrant: 4,
  },
});

/**
 * Attempts to fire the kart's currently equipped weapon.
 * @param {any} kart
 * @param {import('./projectiles.js').ProjectileManager} projectileManager
 * @returns {string | null} Weapon type fired or null if on cooldown / unavailable
 */
export function tryFireWeapon(kart, projectileManager) {
  if (!kart.alive || kart.fireCooldown > 0) return null;

  const weaponType = kart.weaponType || 'blaster';
  const cfg = WEAPON_CONFIGS[weaponType] || WEAPON_CONFIGS.blaster;
  const upgraded = kart.activePowerups?.weaponUpgrade > 0;

  const damageScale = upgraded ? 1.35 : 1.0;
  const cooldownScale = upgraded ? 0.78 : 1.0;
  kart.fireCooldown = cfg.cooldown * cooldownScale;

  const forwardX = Math.sin(kart.aimYaw);
  const forwardZ = Math.cos(kart.aimYaw);
  const muzzleX = kart.physics.x + forwardX * 2.1;
  const muzzleZ = kart.physics.z + forwardZ * 2.1;

  if (weaponType === 'bomb') {
    const dropX = kart.physics.x - Math.sin(kart.physics.yaw) * 2.2;
    const dropZ = kart.physics.z - Math.cos(kart.physics.yaw) * 2.2;
    projectileManager.spawnBomb({
      ownerId: kart.id,
      x: dropX,
      z: dropZ,
      damage: cfg.damage * damageScale,
      blastRadius: cfg.blastRadius * (upgraded ? 1.15 : 1.0),
      knockback: cfg.knockback,
    });
  } else if (weaponType === 'rocket') {
    projectileManager.spawnRocket({
      ownerId: kart.id,
      x: muzzleX,
      z: muzzleZ,
      yaw: kart.aimYaw,
      speed: cfg.speed,
      damage: cfg.damage * damageScale,
      blastRadius: cfg.blastRadius * (upgraded ? 1.15 : 1.0),
      knockback: cfg.knockback,
    });
  } else {
    const angles = upgraded ? [kart.aimYaw - 0.1, kart.aimYaw, kart.aimYaw + 0.1] : [kart.aimYaw];
    for (const angle of angles) {
      projectileManager.spawnBlasterBolt({
        ownerId: kart.id,
        x: kart.physics.x + Math.sin(angle) * 2.0,
        z: kart.physics.z + Math.cos(angle) * 2.0,
        yaw: angle,
        speed: cfg.speed,
        damage: cfg.damage * damageScale,
        knockback: cfg.knockback,
      });
    }
  }

  if (Number.isFinite(kart.weaponAmmo)) {
    kart.weaponAmmo -= 1;
    if (kart.weaponAmmo <= 0) {
      kart.weaponType = 'blaster';
      kart.weaponAmmo = Infinity;
    }
  }

  return weaponType;
}

/**
 * Manages spinning mystery weapon crates at arena weapon spawn pads.
 */
export class WeaponPickupManager {
  /**
   * @param {THREE.Scene} scene
   * @param {any} assets
   */
  constructor(scene, assets) {
    this.scene = scene;
    this.crates = [];

    const weaponPads = PICKUP_PADS.filter((p) => p.kind === 'weapon');
    const grantPool = ['rocket', 'bomb'];

    weaponPads.forEach((pad, idx) => {
      let mesh;
      if (assets.models.crate) {
        mesh = assets.models.crate.clone();
        mesh.scale.setScalar(1.2);
      } else {
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.3, 1.3, 1.3),
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            map: assets.textures.crateWood || null,
            roughness: 0.45,
          })
        );
      }
      mesh.position.set(pad.x, 0.7, pad.z);
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(1.05, 14, 10),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.add(aura);
      scene.add(mesh);

      this.crates.push({
        id: pad.id,
        kind: 'weapon',
        weaponType: grantPool[idx % grantPool.length],
        x: pad.x,
        z: pad.z,
        active: true,
        respawnTimer: 0,
        mesh,
        phase: idx * 1.4,
      });
    });
  }

  reset() {
    this.crates.forEach((crate, idx) => {
      crate.active = true;
      crate.respawnTimer = 0;
      crate.weaponType = idx % 2 === 0 ? 'rocket' : 'bomb';
      crate.mesh.visible = true;
    });
  }

  /**
   * Animates crates and detects kart pickups.
   * @param {Array<any>} karts
   * @param {number} dt
   * @param {number} elapsed
   * @returns {Array<{ kart: any, weaponType: string }>}
   */
  update(karts, dt, elapsed) {
    const collected = [];

    for (const crate of this.crates) {
      if (!crate.active) {
        crate.respawnTimer -= dt;
        if (crate.respawnTimer <= 0) {
          crate.active = true;
          crate.weaponType = Math.random() > 0.42 ? 'rocket' : 'bomb';
          crate.mesh.visible = true;
        }
        continue;
      }

      crate.mesh.rotation.y += dt * 1.8;
      crate.mesh.position.y = 0.75 + Math.sin(elapsed * 3.0 + crate.phase) * 0.22;

      for (const kart of karts) {
        if (!kart.alive) continue;
        const dist = Math.hypot(kart.physics.x - crate.x, kart.physics.z - crate.z);
        if (dist <= 2.6) {
          const cfg = WEAPON_CONFIGS[crate.weaponType];
          kart.weaponType = crate.weaponType;
          kart.weaponAmmo = cfg.ammoGrant;
          crate.active = false;
          crate.respawnTimer = 9.5;
          crate.mesh.visible = false;
          collected.push({ kart, weaponType: crate.weaponType });
          break;
        }
      }
    }

    return collected;
  }
}
