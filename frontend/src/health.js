import * as THREE from 'three';

/**
 * Applies damage to a kart, respecting invulnerability and active shield protection.
 * @param {{
 *   id: string,
 *   alive: boolean,
 *   health: number,
 *   maxHealth: number,
 *   invulnerableTimer: number,
 *   hitFlashTimer: number,
 *   respawnTimer: number,
 *   activePowerups: { shield: number }
 * }} target
 * @param {number} amount
 * @returns {{ appliedDamage: number, eliminated: boolean, blockedByShield: boolean }}
 */
export function applyDamage(target, amount) {
  if (!target.alive || amount <= 0) {
    return { appliedDamage: 0, eliminated: false, blockedByShield: false };
  }

  if (target.invulnerableTimer > 0) {
    return { appliedDamage: 0, eliminated: false, blockedByShield: false };
  }

  if (target.activePowerups && target.activePowerups.shield > 0) {
    target.hitFlashTimer = 0.08;
    return { appliedDamage: 0, eliminated: false, blockedByShield: true };
  }

  const applied = Math.min(target.health, Math.round(amount));
  target.health = Math.max(0, target.health - applied);
  target.hitFlashTimer = 0.16;

  if (target.health <= 0) {
    target.alive = false;
    target.respawnTimer = 4.0;
    return { appliedDamage: applied, eliminated: true, blockedByShield: false };
  }

  return { appliedDamage: applied, eliminated: false, blockedByShield: false };
}

/**
 * Restores health up to maxHealth.
 * @param {{ health: number, maxHealth: number, alive: boolean }} target
 * @param {number} amount
 * @returns {number} Actual health restored
 */
export function healKart(target, amount) {
  if (!target.alive || amount <= 0) return 0;
  const prev = target.health;
  target.health = Math.min(target.maxHealth, target.health + amount);
  return target.health - prev;
}

/**
 * Manages lightweight cartoon explosions, hit sparks, and smoke puffs in Three.js.
 */
export class EffectsManager {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.sphereGeo = new THREE.IcosahedronGeometry(1, 1);
    this.sparkGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  }

  spawnExplosion(x, y, z, color = 0xff7b24, maxRadius = 5.0) {
    const coreMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
    });
    const core = new THREE.Mesh(this.sphereGeo, coreMat);
    core.position.set(x, y + 0.5, z);
    core.scale.setScalar(0.5);
    this.scene.add(core);

    this.particles.push({
      mesh: core,
      vx: 0,
      vy: 1.2,
      vz: 0,
      age: 0,
      lifetime: 0.42,
      startScale: 0.6,
      endScale: maxRadius * 0.65,
      gravity: 0,
    });

    // Cartoon debris sparks
    const sparkColors = [0xffd43b, 0xff5722, 0xffffff];
    for (let i = 0; i < 12; i += 1) {
      const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
      const speed = 7 + Math.random() * 11;
      const mat = new THREE.MeshBasicMaterial({
        color: sparkColors[i % sparkColors.length],
        transparent: true,
        opacity: 1,
      });
      const spark = new THREE.Mesh(this.sparkGeo, mat);
      spark.position.set(x, y + 0.6, z);
      this.scene.add(spark);

      this.particles.push({
        mesh: spark,
        vx: Math.cos(angle) * speed,
        vy: 5 + Math.random() * 8,
        vz: Math.sin(angle) * speed,
        age: 0,
        lifetime: 0.45 + Math.random() * 0.25,
        startScale: 1.2,
        endScale: 0.1,
        gravity: 24,
      });
    }
  }

  spawnHitSparks(x, y, z, color = 0x38bdf8) {
    for (let i = 0; i < 6; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 7;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const spark = new THREE.Mesh(this.sparkGeo, mat);
      spark.position.set(x, y + 0.8, z);
      this.scene.add(spark);

      this.particles.push({
        mesh: spark,
        vx: Math.cos(angle) * speed,
        vy: 3 + Math.random() * 5,
        vz: Math.sin(angle) * speed,
        age: 0,
        lifetime: 0.28,
        startScale: 0.9,
        endScale: 0.1,
        gravity: 18,
      });
    }
  }

  spawnSmokePuff(x, y, z) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.55,
    });
    const puff = new THREE.Mesh(this.sphereGeo, mat);
    puff.position.set(x, y + 0.7, z);
    puff.scale.setScalar(0.35);
    this.scene.add(puff);

    this.particles.push({
      mesh: puff,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 2.2 + Math.random(),
      vz: (Math.random() - 0.5) * 1.4,
      age: 0,
      lifetime: 0.5,
      startScale: 0.35,
      endScale: 0.95,
      gravity: -1.5,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.lifetime) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.age / p.lifetime;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.15, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;

      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(scale);
      p.mesh.material.opacity = Math.max(0, 1 - t);
    }
  }

  clear() {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles.length = 0;
  }
}
