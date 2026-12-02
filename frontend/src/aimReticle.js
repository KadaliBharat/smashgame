import * as THREE from 'three';
import { raycastSegmentObstacles } from './collision.js';

/**
 * Computes the effective 3D aim reticle endpoint, checking arena obstacles/walls
 * and detecting whether an enemy kart is currently lined up in the sights.
 *
 * @param {number} muzzleX
 * @param {number} muzzleZ
 * @param {number} targetX
 * @param {number} targetZ
 * @param {Array<any>} obstacles
 * @param {number} arenaHalfSize
 * @param {Array<{ id: string, alive: boolean, physics: { x: number, z: number, radius: number } }>} enemies
 * @returns {{ endX: number, endZ: number, blocked: boolean, lockedEnemy: any | null }}
 */
export function computeAimLineEnd(
  muzzleX,
  muzzleZ,
  targetX,
  targetZ,
  obstacles,
  arenaHalfSize,
  enemies = []
) {
  const limit = arenaHalfSize - 0.5;
  let endX = Math.max(-limit, Math.min(limit, targetX));
  let endZ = Math.max(-limit, Math.min(limit, targetZ));
  let blocked = false;

  const envHit = raycastSegmentObstacles(
    muzzleX,
    muzzleZ,
    endX,
    endZ,
    obstacles,
    arenaHalfSize,
    0.2
  );
  if (envHit.hit && envHit.point) {
    endX = envHit.point.x;
    endZ = envHit.point.z;
    blocked = true;
  }

  // Check if any alive enemy sits along the unobstructed aim segment or under reticle
  const segX = endX - muzzleX;
  const segZ = endZ - muzzleZ;
  const segLenSq = segX * segX + segZ * segZ;

  let lockedEnemy = null;
  let bestProjT = Infinity;

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const ex = enemy.physics.x;
    const ez = enemy.physics.z;
    const lockRadius = enemy.physics.radius + 0.65;

    let t = 0;
    if (segLenSq > 1e-4) {
      t = Math.max(0, Math.min(1, ((ex - muzzleX) * segX + (ez - muzzleZ) * segZ) / segLenSq));
    }
    const closestX = muzzleX + segX * t;
    const closestZ = muzzleZ + segZ * t;
    const distToRay = Math.hypot(ex - closestX, ez - closestZ);

    if (distToRay <= lockRadius && t < bestProjT) {
      bestProjT = t;
      lockedEnemy = enemy;
      endX = ex;
      endZ = ez;
      blocked = false;
    }
  }

  return { endX, endZ, blocked, lockedEnemy };
}

/**
 * Renders a cartoon 3D ground crosshair reticle and dynamic turret laser sight line.
 */
export class AimReticle3D {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'AimReticle3D';

    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.48, 28), this.ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    this.group.add(outerRing);

    this.dotMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const innerDot = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), this.dotMat);
    innerDot.rotation.x = -Math.PI / 2;
    innerDot.position.y = 0.01;
    this.group.add(innerDot);

    // 4 cardinal tick marks
    const tickGeo = new THREE.PlaneGeometry(0.22, 0.62);
    tickGeo.rotateX(-Math.PI / 2);
    const tickOffsets = [
      [0, 1.55, 0],
      [0, -1.55, 0],
      [1.55, 0, Math.PI * 0.5],
      [-1.55, 0, Math.PI * 0.5],
    ];
    for (const [tx, tz, rotY] of tickOffsets) {
      const tick = new THREE.Mesh(tickGeo, this.ringMat);
      tick.position.set(tx, 0.01, tz);
      tick.rotation.y = rotY;
      this.group.add(tick);
    }

    this.group.position.set(0, 0.09, 0);
    this.group.visible = false;
    scene.add(this.group);

    // Laser sight line from turret muzzle to aim target
    this.linePositions = new Float32Array(6);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.5,
    });
    this.laserLine = new THREE.Line(lineGeo, this.lineMat);
    this.laserLine.frustumCulled = false;
    this.laserLine.visible = false;
    scene.add(this.laserLine);

    this.hitPulseTimer = 0;
    this.currentReticlePos = { x: 0, z: 0 };
  }

  triggerHitPulse() {
    this.hitPulseTimer = 0.2;
  }

  hide() {
    this.group.visible = false;
    this.laserLine.visible = false;
  }

  /**
   * Updates reticle position, laser beam geometry, and target-lock color state.
   */
  update({ player, enemies, obstacles, arenaHalfSize, dt, elapsed }) {
    if (!player.alive) {
      this.hide();
      return;
    }

    if (this.hitPulseTimer > 0) {
      this.hitPulseTimer = Math.max(0, this.hitPulseTimer - dt);
    }

    const muzzleX = player.physics.x + Math.sin(player.aimYaw) * 1.9;
    const muzzleZ = player.physics.z + Math.cos(player.aimYaw) * 1.9;
    const targetX = player.aimTarget?.x ?? muzzleX + Math.sin(player.aimYaw) * 24;
    const targetZ = player.aimTarget?.z ?? muzzleZ + Math.cos(player.aimYaw) * 24;

    const { endX, endZ, blocked, lockedEnemy } = computeAimLineEnd(
      muzzleX,
      muzzleZ,
      targetX,
      targetZ,
      obstacles,
      arenaHalfSize,
      enemies
    );

    this.currentReticlePos.x = endX;
    this.currentReticlePos.z = endZ;

    this.group.visible = true;
    this.group.position.set(endX, 0.09, endZ);
    this.group.rotation.y = elapsed * (lockedEnemy ? 3.4 : 1.4);

    const pulseScale =
      (lockedEnemy ? 1.15 : 1.0) +
      Math.sin(elapsed * 8) * 0.05 +
      (this.hitPulseTimer > 0 ? 0.28 : 0);
    this.group.scale.setScalar(pulseScale);

    const color = lockedEnemy ? 0xff3b30 : blocked ? 0xf59e0b : 0x38bdf8;
    this.ringMat.color.setHex(color);
    this.dotMat.color.setHex(lockedEnemy ? 0xffffff : 0xfacc15);
    this.lineMat.color.setHex(color);
    this.lineMat.opacity = lockedEnemy ? 0.78 : blocked ? 0.35 : 0.48;

    this.laserLine.visible = true;
    this.linePositions[0] = muzzleX;
    this.linePositions[1] = 0.96;
    this.linePositions[2] = muzzleZ;
    this.linePositions[3] = endX;
    this.linePositions[4] = blocked ? 0.96 : 0.25;
    this.linePositions[5] = endZ;
    this.laserLine.geometry.attributes.position.needsUpdate = true;
  }
}
