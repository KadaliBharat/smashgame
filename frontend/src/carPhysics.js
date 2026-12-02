export const KART_RADIUS = 1.55;

export const PHYSICS_CONFIG = Object.freeze({
  maxForwardSpeed: 17.5,
  maxBoostSpeed: 24.5,
  maxReverseSpeed: 9.5,
  acceleration: 20,
  reverseAcceleration: 15,
  brakeDeceleration: 38,
  coastDrag: 5.5,
  lateralGrip: 10.0,
  turnRate: 2.35,
  boostDrainRate: 30,
  boostRegenRate: 15,
  maxBoostEnergy: 100,
});

/**
 * Creates a fresh mutable physics state object for a kart.
 * @param {number} x
 * @param {number} z
 * @param {number} yaw
 */
export function createKartPhysicsState(x = 0, z = 0, yaw = 0) {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vz: 0,
    yaw,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    boostEnergy: PHYSICS_CONFIG.maxBoostEnergy,
    maxBoostEnergy: PHYSICS_CONFIG.maxBoostEnergy,
    isBoosting: false,
    radius: KART_RADIUS,
  };
}

/**
 * Advances arcade kart physics by dt seconds.
 * +Z in kart local frame corresponds to heading (sin(yaw), cos(yaw)).
 *
 * @param {ReturnType<typeof createKartPhysicsState>} state
 * @param {{ throttle?: number, steer?: number, brake?: boolean, boost?: boolean }} control
 * @param {number} dt
 * @param {{ speedMultiplier?: number }} [modifiers]
 */
export function stepKartPhysics(state, control, dt, modifiers = {}) {
  const throttle = Math.max(-1, Math.min(1, control.throttle || 0));
  const steer = Math.max(-1, Math.min(1, control.steer || 0));
  const brake = Boolean(control.brake);
  const wantsBoost = Boolean(control.boost);
  const speedMultiplier = modifiers.speedMultiplier ?? 1.0;
  const turnMultiplier = modifiers.turnMultiplier ?? 1.0;
  const accelMultiplier = modifiers.accelMultiplier ?? 1.0;
  const boostRegenMultiplier = modifiers.boostRegenMultiplier ?? 1.0;

  // Boost energy handling
  const canBoost = wantsBoost && state.boostEnergy > 2 && throttle >= 0 && !brake;
  state.isBoosting = canBoost;

  if (canBoost) {
    state.boostEnergy = Math.max(0, state.boostEnergy - PHYSICS_CONFIG.boostDrainRate * dt);
  } else {
    state.boostEnergy = Math.min(
      state.maxBoostEnergy,
      state.boostEnergy + PHYSICS_CONFIG.boostRegenRate * boostRegenMultiplier * dt
    );
  }

  const boostScale = canBoost ? 1.35 : 1.0;
  const effectiveMultiplier = speedMultiplier * accelMultiplier * boostScale;

  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  // Decompose velocity into forward and lateral components
  let forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
  let lateralSpeed = state.vx * rightX + state.vz * rightZ;

  // Steering: smooth visual wheel angle + velocity-scaled turn rate
  const targetSteerAngle = steer * 0.45;
  state.steerAngle += (targetSteerAngle - state.steerAngle) * Math.min(1, 14 * dt);

  const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 4.2);
  const turnSign = forwardSpeed >= -0.4 ? 1 : -1;
  const boostTurnScale = canBoost ? 0.88 : 1.0;
  state.yaw +=
    steer *
    PHYSICS_CONFIG.turnRate *
    turnMultiplier *
    speedFactor *
    turnSign *
    boostTurnScale *
    dt;

  // Recompute basis after yaw update for crisp arcade grip
  const newFwdX = Math.sin(state.yaw);
  const newFwdZ = Math.cos(state.yaw);
  const newRightX = Math.cos(state.yaw);
  const newRightZ = -Math.sin(state.yaw);

  if (brake) {
    const decel = PHYSICS_CONFIG.brakeDeceleration * dt;
    if (Math.abs(forwardSpeed) <= decel) {
      forwardSpeed = 0;
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * decel;
    }
  } else if (throttle > 0) {
    forwardSpeed += throttle * PHYSICS_CONFIG.acceleration * effectiveMultiplier * dt;
  } else if (throttle < 0) {
    // Brake smoothly before shifting into reverse when moving forward
    const rate =
      forwardSpeed > 0.5 ? PHYSICS_CONFIG.brakeDeceleration : PHYSICS_CONFIG.reverseAcceleration;
    forwardSpeed += throttle * rate * dt;
  } else {
    const drag = PHYSICS_CONFIG.coastDrag * dt;
    if (Math.abs(forwardSpeed) <= drag) {
      forwardSpeed = 0;
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * drag;
    }
  }

  const topForward =
    (canBoost ? PHYSICS_CONFIG.maxBoostSpeed : PHYSICS_CONFIG.maxForwardSpeed) *
    speedMultiplier;
  const topReverse = PHYSICS_CONFIG.maxReverseSpeed * speedMultiplier;
  forwardSpeed = Math.max(-topReverse, Math.min(topForward, forwardSpeed));

  // Damp lateral slide (arcade drift grip)
  lateralSpeed *= Math.exp(-PHYSICS_CONFIG.lateralGrip * dt);

  state.vx = newFwdX * forwardSpeed + newRightX * lateralSpeed;
  state.vz = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;

  state.x += state.vx * dt;
  state.z += state.vz * dt;
  state.speed = forwardSpeed;
  state.wheelSpin += (forwardSpeed / 0.38) * dt;
}
