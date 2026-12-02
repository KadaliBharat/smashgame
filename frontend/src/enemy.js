import { createKartPhysicsState, stepKartPhysics } from './carPhysics.js';
import { buildKartVisual, syncKartVisual } from './kartVisual.js';
import { EnemyAIController } from './enemyAI.js';
import { getCarSpec } from './cars.js';
import { ARENA_HALF_SIZE } from './scene.js';

function computeClosestLookX(selfKart, targets) {
  if (!targets || targets.length === 0) return (selfKart.physics.steerAngle || 0) * 0.14;
  let best = null;
  let bestDistSq = 34 * 34;
  for (const t of targets) {
    if (!t || !t.alive || t.id === selfKart.id) continue;
    const dx = t.physics.x - selfKart.physics.x;
    const dz = t.physics.z - selfKart.physics.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { dx, dz };
    }
  }
  if (!best) return (selfKart.physics.steerAngle || 0) * 0.14;
  const yaw = selfKart.physics.yaw || 0;
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  return ((best.dx * rightX + best.dz * rightZ) / Math.max(1, Math.sqrt(bestDistSq))) * 0.06;
}

/**
 * AI-controlled enemy kart entity driven by EnemyAIController finite-state machine.
 */
export class EnemyKart {
  constructor(scene, assets, spawnSpec, index) {
    this.id = spawnSpec.id;
    this.name = spawnSpec.name;
    this.carType = spawnSpec.carType || 'racer';
    this.carSpec = getCarSpec(this.carType);
    this.color = spawnSpec.color;
    this.isPlayer = false;
    this.spawnSpec = spawnSpec;

    this.visual = buildKartVisual(assets, {
      carType: this.carType,
      bodyColor: spawnSpec.color,
      showHealthBar: true,
    });
    scene.add(this.visual.root);

    this.ai = new EnemyAIController(index);
    this.isBraking = false;
    this.smokeAccum = 0;
    this.fireAccum = 0;
    this.driftAccum = 0;
    this.skidAccum = 0;
    this.boostTrailAccum = 0;

    this.reset();
  }

  reset() {
    this.physics = createKartPhysicsState(
      this.spawnSpec.x,
      this.spawnSpec.z,
      this.spawnSpec.yaw
    );
    this.aimYaw = this.spawnSpec.yaw;
    this.alive = true;
    this.respawnTimer = 0;
    this.invulnerableTimer = 1.5;
    this.hitFlashTimer = 0;
    this.isBraking = false;

    this.maxHealth = this.carSpec.maxHealth;
    this.health = this.maxHealth;

    this.weaponType = 'blaster';
    this.weaponAmmo = Infinity;
    this.fireCooldown = 0;
    this.wantsFire = false;

    this.activePowerups = {
      speedBoost: 0,
      shield: 0,
      weaponUpgrade: 0,
    };

    syncKartVisual(this.visual, this.physics, this.aimYaw, false, true, false, 1, null);
  }

  respawn() {
    this.physics = createKartPhysicsState(
      this.spawnSpec.x,
      this.spawnSpec.z,
      this.spawnSpec.yaw
    );
    this.aimYaw = this.spawnSpec.yaw;
    this.alive = true;
    this.maxHealth = this.carSpec.maxHealth;
    this.health = this.maxHealth;
    this.weaponType = 'blaster';
    this.weaponAmmo = Infinity;
    this.invulnerableTimer = 2.0;
    this.hitFlashTimer = 0;
    this.isBraking = false;
    this.activePowerups.speedBoost = 0;
    this.activePowerups.shield = 0;
    this.activePowerups.weaponUpgrade = 0;
  }

  update(ctx) {
    const { targets, pickups, obstacles, dt } = ctx;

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
      this.wantsFire = false;
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawn();
      }
      return;
    }

    const decision = this.ai.evaluate({
      self: this,
      targets,
      pickups,
      obstacles,
      arenaHalfSize: ARENA_HALF_SIZE,
      dt,
    });

    this.aimYaw = decision.aimYaw;
    this.wantsFire = decision.wantsFire;
    this.isBraking =
      Boolean(decision.control.brake) ||
      (decision.control.throttle < 0 && (this.physics.speed || 0) > 0.4);

    const boostBonus = this.activePowerups.speedBoost > 0 ? 1.28 : 0.94;
    stepKartPhysics(this.physics, decision.control, dt, {
      speedMultiplier: this.carSpec.speedMultiplier * boostBonus,
      turnMultiplier: this.carSpec.turnMultiplier,
      accelMultiplier: this.carSpec.accelMultiplier,
    });
  }

  syncVisual(camera, allowInvulnFlash = true, dt = 1 / 60, allKarts = []) {
    const flash =
      this.hitFlashTimer > 0 ||
      (allowInvulnFlash &&
        this.invulnerableTimer > 0 &&
        Math.floor(this.invulnerableTimer * 12) % 2 === 0);
    const mood = this.wantsFire ? 'angry' : null;
    const lookX = computeClosestLookX(this, allKarts);

    syncKartVisual(
      this.visual,
      this.physics,
      this.aimYaw,
      this.activePowerups.shield > 0,
      this.alive,
      flash,
      this.health / this.maxHealth,
      camera,
      { dt, isBraking: this.isBraking, mood, lookX }
    );
  }
}
