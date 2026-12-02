import * as THREE from 'three';

function readTargetCoords(target) {
  const src = target.position ? target.position : target;
  return {
    x: src.x || 0,
    y: src.y || 0,
    z: src.z || 0,
    yaw: target.yaw || 0,
    speed: target.speed || 0,
    steerAngle: target.steerAngle || 0,
    isBoosting: Boolean(target.isBoosting),
  };
}

function segmentDistanceSqPoint2D(ax, az, bx, bz, px, pz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return { distSq: (px - ax) ** 2 + (pz - az) ** 2, t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return { distSq: (px - cx) ** 2 + (pz - cz) ** 2, t };
}

/**
 * Spring-arm third-person chase camera with dynamic speed FOV, turn look-ahead,
 * wall/pillar collision pullback, obstructing prop fading, trauma shake, and Victory Orbit.
 */
export class GameCamera {
  /**
   * @param {number} aspect
   */
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.5, 340);
    this.camera.position.set(0, 22, 58);
    this.camera.lookAt(0, 1.5, 0);

    this.currentPos = new THREE.Vector3().copy(this.camera.position);
    this.currentLook = new THREE.Vector3(0, 1.5, 0);
    this.orbitAngle = 0;

    this.desiredPos = new THREE.Vector3();
    this.desiredLook = new THREE.Vector3();

    this.armScale = 1.0;
    this.shakeTrauma = 0;
    this.shakeTime = 0;
    this.currentFov = 60;
    this._fadedOccluders = new Set();
  }

  addShake(intensity = 0.45) {
    this.shakeTrauma = Math.min(1.5, Math.max(this.shakeTrauma, intensity));
  }

  clearOccluderFades(occluders = []) {
    for (const occ of occluders) {
      for (const mat of occ.materials || []) {
        if (mat.opacity !== 1) {
          mat.opacity = 1;
          mat.transparent = false;
        }
      }
      for (const ol of occ.outlines || []) {
        ol.visible = ol.userData?.presetVisible !== false;
      }
    }
    this._fadedOccluders.clear();
  }

  updateOrbit(dt, occluders = []) {
    if (this._fadedOccluders.size > 0) this.clearOccluderFades(occluders);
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

    this._setFov(60, dt);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  /**
   * Short celebratory close orbit around the kart on match end.
   */
  updateVictoryOrbit(target, dt, occluders = []) {
    if (this._fadedOccluders.size > 0) this.clearOccluderFades(occluders);
    const t = readTargetCoords(target);
    this.orbitAngle += dt * 0.85;
    const radius = 10.2;
    this.desiredPos.set(
      t.x + Math.cos(this.orbitAngle) * radius,
      t.y + 4.4 + Math.sin(this.orbitAngle * 1.4) * 0.6,
      t.z + Math.sin(this.orbitAngle) * radius
    );
    this.desiredLook.set(t.x, t.y + 1.2, t.z);

    this.currentPos.lerp(this.desiredPos, 1 - Math.exp(-6 * dt));
    this.currentLook.lerp(this.desiredLook, 1 - Math.exp(-8 * dt));
    this._setFov(56, dt);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  _setFov(targetFov, dt) {
    const nextFov = this.currentFov + (targetFov - this.currentFov) * (1 - Math.exp(-7 * dt));
    if (Math.abs(nextFov - this.camera.fov) > 0.03) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    } else {
      this.currentFov = nextFov;
    }
  }

  _computeFollowVectors(target, lookYawOffset = 0, armFraction = 1.0) {
    const t = readTargetCoords(target);
    const camYaw = t.yaw + lookYawOffset;
    const forwardX = Math.sin(camYaw);
    const forwardZ = Math.cos(camYaw);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);

    const speedRatio = Math.min(Math.abs(t.speed) / 24, 1);
    const baseDist = 10.6 + speedRatio * 2.5 + (t.isBoosting ? 0.9 : 0);
    const distance = Math.max(4.4, baseDist * armFraction);
    const height = 4.95 + speedRatio * 0.72 + (1 - armFraction) * 1.4;
    const lookAheadLat = Math.sin(t.steerAngle) * 2.4 * speedRatio;

    this.desiredPos.set(
      t.x - forwardX * distance,
      t.y + height,
      t.z - forwardZ * distance
    );
    this.desiredLook.set(
      t.x + forwardX * (9.0 + speedRatio * 2.6) + rightX * lookAheadLat,
      t.y + 1.45,
      t.z + forwardZ * (9.0 + speedRatio * 2.6) + rightZ * lookAheadLat
    );
    return { t, speedRatio, baseDist };
  }

  snapFollow(target, lookYawOffset = 0) {
    this.armScale = 1.0;
    this.shakeTrauma = 0;
    this._computeFollowVectors(target, lookYawOffset, 1.0);
    this.currentPos.copy(this.desiredPos);
    this.currentLook.copy(this.desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  /**
   * Spring-damped chase camera with wall pull-in, occluder fade, speed FOV, and hit shake.
   */
  updateFollow(target, dt, lookYawOffset = 0, envCtx = {}) {
    const { obstacles = [], occluders = [], arenaHalfSize = 55 } = envCtx;
    const t = readTargetCoords(target);
    const camYaw = t.yaw + lookYawOffset;
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);

    // Compute spring-arm collision pullback against arena perimeter walls & tall structures
    const speedRatio = Math.min(Math.abs(t.speed) / 24, 1);
    const nominalDist = 11.4 + speedRatio * 2.6 + (t.isBoosting ? 1.0 : 0);
    const wallMargin = arenaHalfSize - 1.6;

    let minFraction = 1.0;
    const idealX = t.x - fwdX * nominalDist;
    const idealZ = t.z - fwdZ * nominalDist;

    if (Math.abs(idealX) > wallMargin && Math.abs(fwdX) > 1e-4) {
      const f = (Math.sign(idealX) * wallMargin - t.x) / (-fwdX * nominalDist);
      if (f > 0.35 && f < minFraction) minFraction = f;
    }
    if (Math.abs(idealZ) > wallMargin && Math.abs(fwdZ) > 1e-4) {
      const f = (Math.sign(idealZ) * wallMargin - t.z) / (-fwdZ * nominalDist);
      if (f > 0.35 && f < minFraction) minFraction = f;
    }

    for (const obs of obstacles) {
      if ((obs.height || 0) < 4.5) continue; // Only pull arm cleanly for tall archways
      const hitTest = segmentDistanceSqPoint2D(t.x, t.z, idealX, idealZ, obs.x, obs.z);
      const rad = Math.max(obs.halfX, obs.halfZ) + 0.9;
      if (hitTest.distSq < rad * rad && hitTest.t > 0.2 && hitTest.t < minFraction) {
        minFraction = Math.max(0.45, hitTest.t - 0.08);
      }
    }

    const pullRate = minFraction < this.armScale ? 14 : 4.5;
    this.armScale += (minFraction - this.armScale) * (1 - Math.exp(-pullRate * dt));

    this._computeFollowVectors(target, lookYawOffset, this.armScale);

    const posAlpha = 1 - Math.exp(-10 * dt);
    const lookAlpha = 1 - Math.exp(-13 * dt);
    this.currentPos.lerp(this.desiredPos, posAlpha);
    this.currentLook.lerp(this.desiredLook, lookAlpha);

    if (this.currentPos.y < 2.2) {
      this.currentPos.y = 2.2;
    }

    // Smoothly fade nearby pillars/containers/bridges that obstruct sightline to player
    if (occluders.length > 0) {
      for (const occ of occluders) {
        const res = segmentDistanceSqPoint2D(
          t.x,
          t.z,
          this.currentPos.x,
          this.currentPos.z,
          occ.x,
          occ.z
        );
        const blocking = res.t > 0.08 && res.t < 0.92 && res.distSq < (occ.radius + 1.5) ** 2;
        const targetOpacity = blocking ? 0.26 : 1.0;
        for (const mat of occ.materials || []) {
          const next = mat.opacity + (targetOpacity - mat.opacity) * Math.min(1, dt * 10);
          mat.opacity = next;
          mat.transparent = next < 0.985;
        }
        for (const ol of occ.outlines || []) {
          ol.visible = !blocking && ol.userData?.presetVisible !== false;
        }
        if (blocking) this._fadedOccluders.add(occ);
        else this._fadedOccluders.delete(occ);
      }
    }

    // Dynamic FOV kick with speed + Nitro
    const targetFov = 59 + speedRatio * 7.5 + (t.isBoosting ? 6.5 : 0);
    this._setFov(targetFov, dt);

    // Damage-scaled camera shake overlay (non-cumulative)
    this.camera.position.copy(this.currentPos);
    if (this.shakeTrauma > 0.005) {
      this.shakeTime += dt * 42;
      const mag = this.shakeTrauma * this.shakeTrauma * 0.72;
      this.camera.position.x += Math.sin(this.shakeTime * 1.7) * mag;
      this.camera.position.y += Math.cos(this.shakeTime * 2.3) * mag * 0.8;
      this.camera.position.z += Math.sin(this.shakeTime * 1.3) * mag * 0.6;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6);
    }

    this.camera.lookAt(this.currentLook);
  }

  handleResize(width, height) {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
