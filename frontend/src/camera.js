import * as THREE from 'three';

function readTargetCoords(target) {
  const src = target.position ? target.position : target;
  return {
    x: src.x || 0,
    y: src.y || 0,
    z: src.z || 0,
    yaw: target.yaw || 0,
    speed: target.speed || 0,
  };
}

/**
 * Manages the Third-Person Chase Camera and Menu Arena Orbit Camera.
 */
export class GameCamera {
  /**
   * @param {number} aspect
   */
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.5, 320);
    this.camera.position.set(0, 22, 58);
    this.camera.lookAt(0, 1.5, 0);

    this.currentPos = new THREE.Vector3().copy(this.camera.position);
    this.currentLook = new THREE.Vector3(0, 1.5, 0);
    this.orbitAngle = 0;

    this.desiredPos = new THREE.Vector3();
    this.desiredLook = new THREE.Vector3();
  }

  /**
   * Smoothly orbits the arena when in Main Menu / preview state.
   * @param {number} dt
   */
  updateOrbit(dt) {
    this.orbitAngle += dt * 0.22;
    const radius = 58;
    this.desiredPos.set(
      Math.cos(this.orbitAngle) * radius,
      26 + Math.sin(this.orbitAngle * 1.5) * 3,
      Math.sin(this.orbitAngle) * radius
    );
    this.desiredLook.set(0, 1.5, 0);

    this.currentPos.lerp(this.desiredPos, 1 - Math.exp(-4 * dt));
    this.currentLook.lerp(this.desiredLook, 1 - Math.exp(-5 * dt));

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  _computeFollowVectors(target, lookYawOffset = 0) {
    const t = readTargetCoords(target);
    const camYaw = t.yaw + lookYawOffset;
    const forwardX = Math.sin(camYaw);
    const forwardZ = Math.cos(camYaw);

    const speedRatio = Math.min(Math.abs(t.speed) / 36, 1);
    const distance = 11.5 + speedRatio * 2.2;
    const height = 6.2 + speedRatio * 0.8;

    this.desiredPos.set(
      t.x - forwardX * distance,
      t.y + height,
      t.z - forwardZ * distance
    );
    this.desiredLook.set(
      t.x + forwardX * 7.5,
      t.y + 1.6,
      t.z + forwardZ * 7.5
    );
  }

  /**
   * Immediately snaps the chase camera behind the kart (e.g., on match start/restart).
   * @param {{ x?: number, y?: number, z?: number, position?: THREE.Vector3, yaw: number, speed?: number }} target
   * @param {number} [lookYawOffset=0]
   */
  snapFollow(target, lookYawOffset = 0) {
    this._computeFollowVectors(target, lookYawOffset);
    this.currentPos.copy(this.desiredPos);
    this.currentLook.copy(this.desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  /**
   * Spring-damped chase camera tracking a target kart.
   * @param {{ x?: number, y?: number, z?: number, position?: THREE.Vector3, yaw: number, speed?: number }} target
   * @param {number} dt
   * @param {number} [lookYawOffset=0]
   */
  updateFollow(target, dt, lookYawOffset = 0) {
    this._computeFollowVectors(target, lookYawOffset);

    const posAlpha = 1 - Math.exp(-9 * dt);
    const lookAlpha = 1 - Math.exp(-12 * dt);

    this.currentPos.lerp(this.desiredPos, posAlpha);
    this.currentLook.lerp(this.desiredLook, lookAlpha);

    if (this.currentPos.y < 2.2) {
      this.currentPos.y = 2.2;
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  /**
   * Resizes camera aspect ratio cleanly on window resize.
   * @param {number} width
   * @param {number} height
   */
  handleResize(width, height) {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
