import { createKartPhysicsState, stepKartPhysics } from './carPhysics.js';
import { buildKartVisual, syncKartVisual } from './kartVisual.js';
import { getCarSpec } from './cars.js';
import { PLAYER_SPAWN } from './scene.js';

/**
 * Computes horizontal eye tracking offset toward the closest living rival.
 */
function computeNearestRivalLookX(selfKart, rivals) {
  if (!rivals || rivals.length === 0) return (selfKart.physics.steerAngle || 0) * 0.14;
  let closest = null;
  let bestDistSq = 32 * 32;
  for (const r of rivals) {
    if (!r || !r.alive || r.id === selfKart.id) continue;
    const dx = r.physics.x - selfKart.physics.x;
    const dz = r.physics.z - selfKart.physics.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      closest = { dx, dz };
    }
  }
  if (!closest) return (selfKart.physics.steerAngle || 0) * 0.14;
  const yaw = selfKart.physics.yaw || 0;
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const dotRight = (closest.dx * rightX + closest.dz * rightZ) / Math.max(1, Math.sqrt(bestDistSq));
  return dotRight * 0.06;
}

/**
 * Player-controlled kart entity managing vehicle loadout, driving physics,
 * forward-facing turret aim, weapon inventory, power-up timers, and health state.
 */
export class PlayerKart {
  constructor(scene, assets) {
    this.id = 'player';
    this.name = 'You';
    this.isPlayer = true;
    this.scene = scene;
    this.assets = assets;

    this.carType = 'racer';
    this.bodyColor = 0xff3b30;
    this.carSpec = getCarSpec(this.carType);

    this.physics = createKartPhysicsState(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
    this.visual = buildKartVisual(assets, {
      carType: this.carType,
      bodyColor: this.bodyColor,
      showHealthBar: false,
    });
    scene.add(this.visual.root);

    this.isBraking = false;
    this.isFiringVisual = false;
    this.smokeAccum = 0;
    this.fireAccum = 0;
    this.driftAccum = 0;
    this.skidAccum = 0;
    this.boostTrailAccum = 0;

    this.reset();
  }

  setLoadout(carType, bodyColor) {
    this.carType = carType || 'racer';
    this.bodyColor = typeof bodyColor === 'number' ? bodyColor : 0xff3b30;
    this.carSpec = getCarSpec(this.carType);

    if (this.visual?.root) {
      this.scene.remove(this.visual.root);
      this.visual.root.traverse((child) => {
        if (
          child.isMesh &&
          !child.userData?.isOutline &&
          child.material &&
          !Array.isArray(child.material)
        ) {
          child.material.dispose();
        }
      });
    }

    this.visual = buildKartVisual(this.assets, {
      carType: this.carType,
      bodyColor: this.bodyColor,
      showHealthBar: false,
    });
    this.scene.add(this.visual.root);
    this.reset();
  }

  reset() {
    this.carSpec = getCarSpec(this.carType);
    this.physics = createKartPhysicsState(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
    this.aimYaw = PLAYER_SPAWN.yaw;
    this.aimTarget = {
      x: PLAYER_SPAWN.x + Math.sin(PLAYER_SPAWN.yaw) * 26,
      z: PLAYER_SPAWN.z + Math.cos(PLAYER_SPAWN.yaw) * 26,
    };
    this.alive = true;
    this.respawnTimer = 0;
    this.invulnerableTimer = 1.5;
    this.hitFlashTimer = 0;
    this.isBraking = false;
    this.isFiringVisual = false;

    this.maxHealth = this.carSpec.maxHealth;
    this.health = this.maxHealth;

    this.weaponType = 'blaster';
    this.weaponAmmo = Infinity;
    this.fireCooldown = 0;

    this.activePowerups = {
      speedBoost: 0,
      shield: 0,
      weaponUpgrade: 0,
    };

    syncKartVisual(this.visual, this.physics, this.aimYaw, false, true, false);
  }

  respawn() {
    this.physics = createKartPhysicsState(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.yaw);
    this.aimYaw = PLAYER_SPAWN.yaw;
    this.aimTarget = {
      x: PLAYER_SPAWN.x + Math.sin(PLAYER_SPAWN.yaw) * 26,
      z: PLAYER_SPAWN.z + Math.cos(PLAYER_SPAWN.yaw) * 26,
    };
    this.alive = true;
    this.maxHealth = this.carSpec.maxHealth;
    this.health = this.maxHealth;
    this.weaponType = 'blaster';
    this.weaponAmmo = Infinity;
    this.invulnerableTimer = 2.2;
    this.hitFlashTimer = 0;
    this.isBraking = false;
    this.activePowerups.speedBoost = 0;
    this.activePowerups.shield = 0;
    this.activePowerups.weaponUpgrade = 0;
  }

  update(control, _camera, dt) {
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    }
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    for (const key of Object.keys(this.activePowerups)) {
      if (this.activePowerups[key] > 0) {
        this.activePowerups[key] = Math.max(0, this.activePowerups[key] - dt);
      }
    }

    if (!this.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawn();
      }
      syncKartVisual(this.visual, this.physics, this.aimYaw, false, false, false);
      return;
    }

    this.isBraking =
      Boolean(control.brake) || (control.throttle < 0 && (this.physics.speed || 0) > 0.4);
    this.isFiringVisual = Boolean(control.fire);

    const boostBonus = this.activePowerups.speedBoost > 0 ? 1.24 : 1.0;
    stepKartPhysics(this.physics, control, dt, {
      speedMultiplier: this.carSpec.speedMultiplier * boostBonus,
      turnMultiplier: this.carSpec.turnMultiplier,
      accelMultiplier: this.carSpec.accelMultiplier,
      boostRegenMultiplier: this.carSpec.boostRegenMultiplier,
    });

    this.aimYaw = this.physics.yaw;
    this.aimTarget.x = this.physics.x + Math.sin(this.aimYaw) * 28;
    this.aimTarget.z = this.physics.z + Math.cos(this.aimYaw) * 28;
  }

  syncVisual(allowInvulnFlash = true, dt = 1 / 60, rivals = []) {
    const flash =
      this.hitFlashTimer > 0 ||
      (allowInvulnFlash &&
        this.invulnerableTimer > 0 &&
        Math.floor(this.invulnerableTimer * 12) % 2 === 0);
    const healthRatio = this.maxHealth > 0 ? this.health / this.maxHealth : 1;
    const mood = this.isFiringVisual ? 'angry' : null;
    const lookX = computeNearestRivalLookX(this, rivals);

    syncKartVisual(
      this.visual,
      this.physics,
      this.aimYaw,
      this.activePowerups.shield > 0,
      this.alive,
      flash,
      healthRatio,
      null,
      { dt, isBraking: this.isBraking, mood, lookX }
    );
  }
}
