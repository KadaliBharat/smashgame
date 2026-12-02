import { createKartPhysicsState, stepKartPhysics } from './carPhysics.js';
import { buildKartVisual, syncKartVisual } from './kartVisual.js';
import { getCarSpec } from './cars.js';
import { PLAYER_SPAWN } from './scene.js';

/**
 * Player-controlled kart entity managing vehicle loadout, driving physics,
 * forward-facing turret aim, weapon inventory, power-up timers, and health state.
 */
export class PlayerKart {
  /**
   * @param {import('three').Scene} scene
   * @param {any} assets
   */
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

    this.reset();
  }

  /**
   * Switches the player's selected car model and paint color dynamically.
   * @param {string} carType
   * @param {number} bodyColor
   */
  setLoadout(carType, bodyColor) {
    this.carType = carType || 'racer';
    this.bodyColor = typeof bodyColor === 'number' ? bodyColor : 0xff3b30;
    this.carSpec = getCarSpec(this.carType);

    if (this.visual?.root) {
      this.scene.remove(this.visual.root);
      this.visual.root.traverse((child) => {
        if (child.isMesh && child.material && !Array.isArray(child.material)) {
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
    this.activePowerups.speedBoost = 0;
    this.activePowerups.shield = 0;
    this.activePowerups.weaponUpgrade = 0;
  }

  /**
   * Updates player driving physics, power-up timers, and forward-facing turret aim.
   * @param {ReturnType<import('./input.js').InputController['getControlState']>} control
   * @param {any} _camera
   * @param {number} dt
   */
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

    const boostBonus = this.activePowerups.speedBoost > 0 ? 1.24 : 1.0;
    stepKartPhysics(this.physics, control, dt, {
      speedMultiplier: this.carSpec.speedMultiplier * boostBonus,
      turnMultiplier: this.carSpec.turnMultiplier,
      accelMultiplier: this.carSpec.accelMultiplier,
      boostRegenMultiplier: this.carSpec.boostRegenMultiplier,
    });

    // Lock turret aim straight forward in front of the player's car
    this.aimYaw = this.physics.yaw;
    this.aimTarget.x = this.physics.x + Math.sin(this.aimYaw) * 28;
    this.aimTarget.z = this.physics.z + Math.cos(this.aimYaw) * 28;
  }

  syncVisual(allowInvulnFlash = true) {
    const flash =
      this.hitFlashTimer > 0 ||
      (allowInvulnFlash &&
        this.invulnerableTimer > 0 &&
        Math.floor(this.invulnerableTimer * 12) % 2 === 0);
    syncKartVisual(
      this.visual,
      this.physics,
      this.aimYaw,
      this.activePowerups.shield > 0,
      this.alive,
      flash
    );
  }
}
