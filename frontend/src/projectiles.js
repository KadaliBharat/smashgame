import * as THREE from 'three';
import { raycastSegmentObstacles } from './collision.js';
import { applyDamage } from './health.js';
import { ARENA_HALF_SIZE } from './scene.js';

/**
 * Pure helper applying radial AoE damage and knockback from an explosion center.
 * @param {{ x: number, z: number, radius: number, maxDamage: number, knockback: number, ownerId: string }} blast
 * @param {Array<any>} karts
 * @returns {Array<{ victim: any, damage: number, eliminated: boolean, blockedByShield: boolean }>}
 */
export function applyRadialExplosion(blast, karts) {
  const results = [];

  for (const kart of karts) {
    if (!kart.alive) continue;
    const dx = kart.physics.x - blast.x;
    const dz = kart.physics.z - blast.z;
    const dist = Math.hypot(dx, dz);
    const effectiveRadius = blast.radius + kart.physics.radius;

    if (dist > effectiveRadius) continue;

    // Owner gets reduced self-blast on rockets/bombs to prevent unfair instant self-KO
    const falloff = Math.max(0.25, 1 - dist / effectiveRadius);
    const selfScale = kart.id === blast.ownerId ? 0.35 : 1.0;
    const dmg = blast.maxDamage * falloff * selfScale;

    const outcome = applyDamage(kart, dmg);

    // Apply radial knockback impulse
    const nx = dist > 1e-4 ? dx / dist : Math.sin(kart.physics.yaw);
    const nz = dist > 1e-4 ? dz / dist : Math.cos(kart.physics.yaw);
    const impulse = blast.knockback * falloff;
    kart.physics.vx += nx * impulse;
    kart.physics.vz += nz * impulse;

    results.push({
      victim: kart,
      damage: outcome.appliedDamage,
      eliminated: outcome.eliminated,
      blockedByShield: outcome.blockedByShield,
    });
  }

  return results;
}

/**
 * Manages active blaster bolts, rockets, and timed bombs in the 3D arena.
 */
export class ProjectileManager {
  /**
   * @param {THREE.Scene} scene
   * @param {any} assets
   * @param {import('./health.js').EffectsManager} effects
   */
  constructor(scene, assets, effects) {
    this.scene = scene;
    this.assets = assets;
    this.effects = effects;
    this.projectiles = [];

    this.boltGeo = new THREE.SphereGeometry(0.28, 8, 8);
    this.rocketGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.15, 8);
    this.rocketGeo.rotateX(Math.PI * 0.5);
    this.bombRingGeo = new THREE.RingGeometry(0.9, 1.25, 20);
    this.bombRingGeo.rotateX(-Math.PI / 2);
  }

  spawnBlasterBolt({ ownerId, x, z, yaw, speed, damage, knockback }) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const mesh = new THREE.Mesh(this.boltGeo, mat);
    mesh.position.set(x, 0.95, z);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'blaster',
      ownerId,
      x,
      z,
      vx: Math.sin(yaw) * speed,
      vz: Math.cos(yaw) * speed,
      yaw,
      damage,
      knockback,
      blastRadius: 0,
      life: 1.5,
      smokeAcc: 0,
      mesh,
    });
  }

  spawnRocket({ ownerId, x, z, yaw, speed, damage, blastRadius, knockback }) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.45,
    });
    const mesh = new THREE.Mesh(this.rocketGeo, mat);
    mesh.position.set(x, 0.98, z);
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'rocket',
      ownerId,
      x,
      z,
      vx: Math.sin(yaw) * speed,
      vz: Math.cos(yaw) * speed,
      yaw,
      damage,
      knockback,
      blastRadius,
      life: 2.6,
      smokeAcc: 0,
      mesh,
    });
  }

  spawnBomb({ ownerId, x, z, damage, blastRadius, knockback }) {
    const group = new THREE.Group();
    if (this.assets.models.bomb) {
      const bombModel = this.assets.models.bomb.clone();
      bombModel.scale.setScalar(1.25);
      group.add(bombModel);
    } else {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      sphere.position.y = 0.5;
      group.add(sphere);
    }

    const ring = new THREE.Mesh(
      this.bombRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    ring.position.y = 0.08;
    group.add(ring);

    group.position.set(x, 0, z);
    this.scene.add(group);

    this.projectiles.push({
      kind: 'bomb',
      ownerId,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw: 0,
      damage,
      knockback,
      blastRadius,
      life: 1.75,
      armDelay: 0.45,
      age: 0,
      mesh: group,
      ring,
    });
  }

  /**
   * Advances projectiles, evaluates hits/explosions, and returns combat events.
   * @param {Array<any>} karts
   * @param {Array<any>} obstacles
   * @param {number} dt
   * @returns {Array<{ type: string, attackerId: string, victimId?: string, weaponType: string, damage?: number, blockedByShield?: boolean, x: number, z: number }>}
   */
  update(karts, obstacles, dt) {
    const events = [];

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const proj = this.projectiles[i];
      proj.life -= dt;

      if (proj.kind === 'bomb') {
        proj.age += dt;
        const pulse = 1 + Math.sin(proj.age * 18) * 0.16;
        proj.mesh.scale.setScalar(pulse);
        if (proj.ring) {
          proj.ring.material.color.setHex(
            Math.floor(proj.age * 10) % 2 === 0 ? 0xef4444 : 0xfacc15
          );
        }

        let triggered = proj.life <= 0;
        if (!triggered && proj.age >= proj.armDelay) {
          for (const kart of karts) {
            if (!kart.alive || kart.id === proj.ownerId) continue;
            if (Math.hypot(kart.physics.x - proj.x, kart.physics.z - proj.z) < 2.4) {
              triggered = true;
              break;
            }
          }
        }

        if (triggered) {
          this._detonate(proj, karts, events);
          this._removeProjectile(i);
        }
        continue;
      }

      // Linear projectile (blaster or rocket)
      const nextX = proj.x + proj.vx * dt;
      const nextZ = proj.z + proj.vz * dt;

      if (proj.kind === 'rocket') {
        proj.smokeAcc += dt;
        if (proj.smokeAcc >= 0.045) {
          proj.smokeAcc = 0;
          this.effects.spawnSmokePuff(proj.x, 0.45, proj.z);
        }
      }

      // 1. Check kart direct hit
      let hitKart = null;
      for (const kart of karts) {
        if (!kart.alive || kart.id === proj.ownerId) continue;
        const hitRadius = kart.physics.radius + (proj.kind === 'rocket' ? 0.55 : 0.4);
        const d = Math.hypot(kart.physics.x - nextX, kart.physics.z - nextZ);
        if (d <= hitRadius) {
          hitKart = kart;
          break;
        }
      }

      if (hitKart) {
        if (proj.kind === 'rocket') {
          this._detonate({ ...proj, x: nextX, z: nextZ }, karts, events);
        } else {
          const outcome = applyDamage(hitKart, proj.damage);
          const speed = Math.hypot(proj.vx, proj.vz) || 1;
          hitKart.physics.vx += (proj.vx / speed) * proj.knockback;
          hitKart.physics.vz += (proj.vz / speed) * proj.knockback;

          this.effects.spawnHitSparks(
            nextX,
            0.7,
            nextZ,
            outcome.blockedByShield ? 0x38bdf8 : 0xfacc15
          );

          if (outcome.eliminated) {
            this.effects.spawnExplosion(hitKart.physics.x, 0, hitKart.physics.z, 0xff4d3d, 5.5);
          }

          events.push({
            type: outcome.eliminated ? 'elimination' : 'hit',
            attackerId: proj.ownerId,
            victimId: hitKart.id,
            weaponType: proj.kind,
            damage: outcome.appliedDamage,
            blockedByShield: outcome.blockedByShield,
            x: nextX,
            z: nextZ,
          });
        }
        this._removeProjectile(i);
        continue;
      }

      // 2. Check obstacle or wall hit
      const envHit = raycastSegmentObstacles(
        proj.x,
        proj.z,
        nextX,
        nextZ,
        obstacles,
        ARENA_HALF_SIZE,
        0.25
      );
      if (envHit.hit || proj.life <= 0) {
        const impactX = envHit.point ? envHit.point.x : nextX;
        const impactZ = envHit.point ? envHit.point.z : nextZ;
        if (proj.kind === 'rocket') {
          this._detonate({ ...proj, x: impactX, z: impactZ }, karts, events);
        } else {
          this.effects.spawnHitSparks(impactX, 0.7, impactZ, 0x38bdf8);
        }
        this._removeProjectile(i);
        continue;
      }

      proj.x = nextX;
      proj.z = nextZ;
      proj.mesh.position.set(proj.x, proj.mesh.position.y, proj.z);
    }

    return events;
  }

  _detonate(proj, karts, events) {
    this.effects.spawnExplosion(
      proj.x,
      0,
      proj.z,
      proj.kind === 'bomb' ? 0xef4444 : 0xff7b24,
      proj.blastRadius
    );
    events.push({
      type: 'explosion',
      attackerId: proj.ownerId,
      weaponType: proj.kind,
      x: proj.x,
      z: proj.z,
    });

    const impacts = applyRadialExplosion(
      {
        x: proj.x,
        z: proj.z,
        radius: proj.blastRadius,
        maxDamage: proj.damage,
        knockback: proj.knockback,
        ownerId: proj.ownerId,
      },
      karts
    );

    for (const item of impacts) {
      if (item.eliminated) {
        this.effects.spawnExplosion(
          item.victim.physics.x,
          0,
          item.victim.physics.z,
          0xff4d3d,
          5.5
        );
      }
      events.push({
        type: item.eliminated ? 'elimination' : 'hit',
        attackerId: proj.ownerId,
        victimId: item.victim.id,
        weaponType: proj.kind,
        damage: item.damage,
        blockedByShield: item.blockedByShield,
        x: item.victim.physics.x,
        z: item.victim.physics.z,
      });
    }
  }

  _removeProjectile(index) {
    const proj = this.projectiles[index];
    this.scene.remove(proj.mesh);
    if (proj.kind === 'bomb') {
      proj.ring?.material?.dispose();
    } else if (proj.mesh.isMesh && proj.mesh.material) {
      proj.mesh.material.dispose();
    }
    this.projectiles.splice(index, 1);
  }

  clear() {
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      this._removeProjectile(i);
    }
  }
}
