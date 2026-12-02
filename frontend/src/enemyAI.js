import { raycastSegmentObstacles } from './collision.js';

export const AI_STATES = Object.freeze({
  PATROL: 'PATROL',
  CHASE: 'CHASE',
  ATTACK: 'ATTACK',
  ESCAPE: 'ESCAPE',
  RECOVER: 'RECOVER',
});

export const PATROL_WAYPOINTS = Object.freeze([
  { x: 0, z: -38 },
  { x: 38, z: -24 },
  { x: 38, z: 24 },
  { x: 0, z: 38 },
  { x: -38, z: 24 },
  { x: -38, z: -24 },
  { x: 0, z: 0 },
]);

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Pure finite-state-machine AI controller for enemy karts.
 * Supports Patrol, Chase, Attack, Escape, and Recover states plus whisker obstacle avoidance.
 */
export class EnemyAIController {
  /**
   * @param {number} [seedOffset=0]
   */
  constructor(seedOffset = 0) {
    this.state = AI_STATES.PATROL;
    this.waypointIndex = seedOffset % PATROL_WAYPOINTS.length;
    this.stuckTimer = 0;
    this.recoverTimer = 0;
    this.recoverSteer = 1;
    this.strafeSign = seedOffset % 2 === 0 ? 1 : -1;
    this.strafeTimer = 0;
  }

  /**
   * Evaluates FSM state and outputs driving controls + turret aim + fire flag.
   *
   * @param {{
   *   self: { id: string, health: number, maxHealth: number, weaponType: string, activePowerups: any, physics: any },
   *   targets: Array<{ id: string, alive: boolean, isPlayer?: boolean, physics: any }>,
   *   pickups: Array<{ x: number, z: number, active: boolean, kind: string, type?: string }>,
   *   obstacles: Array<any>,
   *   arenaHalfSize: number,
   *   dt: number
   * }} ctx
   */
  evaluate(ctx) {
    const { self, targets, pickups, obstacles, arenaHalfSize, dt } = ctx;
    const p = self.physics;

    // 1. Stuck detection -> RECOVER state
    if (this.state === AI_STATES.RECOVER) {
      this.recoverTimer -= dt;
      if (this.recoverTimer <= 0) {
        this.state = AI_STATES.PATROL;
        this.stuckTimer = 0;
      } else {
        return {
          state: this.state,
          control: {
            throttle: -1,
            steer: this.recoverSteer,
            brake: false,
            boost: false,
          },
          aimYaw: p.yaw,
          wantsFire: false,
        };
      }
    }

    if (Math.abs(p.speed) < 2.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.05) {
        this.state = AI_STATES.RECOVER;
        this.recoverTimer = 0.85;
        this.recoverSteer = Math.random() > 0.5 ? 1 : -1;
        this.stuckTimer = 0;
        return {
          state: this.state,
          control: {
            throttle: -1,
            steer: this.recoverSteer,
            brake: false,
            boost: false,
          },
          aimYaw: p.yaw,
          wantsFire: false,
        };
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    }

    // 2. Locate nearest alive target (slight priority weight toward player for engaging fights)
    let bestTarget = null;
    let bestScoreDist = Infinity;
    let realTargetDist = Infinity;

    for (const candidate of targets) {
      if (!candidate.alive || candidate.id === self.id) continue;
      const dx = candidate.physics.x - p.x;
      const dz = candidate.physics.z - p.z;
      const dist = Math.hypot(dx, dz);
      const weighted = candidate.isPlayer ? dist * 0.8 : dist;
      if (weighted < bestScoreDist) {
        bestScoreDist = weighted;
        bestTarget = candidate;
        realTargetDist = dist;
      }
    }

    // 3. Determine FSM state
    const lowHealth = self.health <= self.maxHealth * 0.34 && self.activePowerups.shield <= 0;
    let hasLineOfSight = false;
    if (bestTarget && realTargetDist < 48) {
      const los = raycastSegmentObstacles(
        p.x,
        p.z,
        bestTarget.physics.x,
        bestTarget.physics.z,
        obstacles,
        arenaHalfSize,
        0.4
      );
      hasLineOfSight = !los.hit;
    }

    if (lowHealth && bestTarget && realTargetDist < 42) {
      this.state = AI_STATES.ESCAPE;
    } else if (bestTarget && realTargetDist < 30 && hasLineOfSight) {
      this.state = AI_STATES.ATTACK;
    } else if (bestTarget && realTargetDist < 58) {
      this.state = AI_STATES.CHASE;
    } else {
      this.state = AI_STATES.PATROL;
    }

    // 4. Choose navigation destination based on state
    let destX = 0;
    let destZ = 0;
    let wantsBoost = false;
    let throttle = 1;

    if (this.state === AI_STATES.ESCAPE) {
      // Head to nearest health or shield pickup if available, else away from threat
      const safePickup = this._findBestPickup(p, pickups, ['health', 'shield', 'speedBoost']);
      if (safePickup) {
        destX = safePickup.x;
        destZ = safePickup.z;
      } else if (bestTarget) {
        destX = p.x + (p.x - bestTarget.physics.x);
        destZ = p.z + (p.z - bestTarget.physics.z);
      }
      wantsBoost = p.boostEnergy > 35;
    } else if (this.state === AI_STATES.ATTACK && bestTarget) {
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeSign *= -1;
        this.strafeTimer = 1.8 + Math.random() * 1.4;
      }
      // Circle-strafe at ~15m around target
      const dx = bestTarget.physics.x - p.x;
      const dz = bestTarget.physics.z - p.z;
      const perpX = -dz * this.strafeSign;
      const perpZ = dx * this.strafeSign;
      const idealFactor = realTargetDist < 11 ? -0.4 : realTargetDist > 22 ? 0.5 : 0.1;
      destX = p.x + dx * idealFactor + perpX * 0.65;
      destZ = p.z + dz * idealFactor + perpZ * 0.65;
    } else if (this.state === AI_STATES.CHASE && bestTarget) {
      destX = bestTarget.physics.x;
      destZ = bestTarget.physics.z;
      wantsBoost = realTargetDist > 26 && p.boostEnergy > 55;
    } else {
      // PATROL: grab nearby weapon/powerup if convenient, otherwise cycle arena waypoints
      const opportunistic =
        self.weaponType === 'blaster'
          ? this._findBestPickup(p, pickups, ['weapon', 'weaponUpgrade', 'speedBoost'])
          : null;
      if (opportunistic && Math.hypot(opportunistic.x - p.x, opportunistic.z - p.z) < 28) {
        destX = opportunistic.x;
        destZ = opportunistic.z;
      } else {
        const wp = PATROL_WAYPOINTS[this.waypointIndex];
        if (Math.hypot(wp.x - p.x, wp.z - p.z) < 8) {
          this.waypointIndex = (this.waypointIndex + 1) % PATROL_WAYPOINTS.length;
        }
        const nextWp = PATROL_WAYPOINTS[this.waypointIndex];
        destX = nextWp.x;
        destZ = nextWp.z;
      }
    }

    // Keep destination comfortably inside arena walls
    const safeLimit = arenaHalfSize - 6;
    destX = Math.max(-safeLimit, Math.min(safeLimit, destX));
    destZ = Math.max(-safeLimit, Math.min(safeLimit, destZ));

    // 5. Desired heading + 3-whisker obstacle avoidance
    const desiredYaw = Math.atan2(destX - p.x, destZ - p.z);
    let steerAngleError = normalizeAngle(desiredYaw - p.yaw);

    const whiskerLength = 10.5;
    const centerRay = raycastSegmentObstacles(
      p.x,
      p.z,
      p.x + Math.sin(p.yaw) * whiskerLength,
      p.z + Math.cos(p.yaw) * whiskerLength,
      obstacles,
      arenaHalfSize,
      1.75
    );
    const leftRay = raycastSegmentObstacles(
      p.x,
      p.z,
      p.x + Math.sin(p.yaw + 0.55) * whiskerLength,
      p.z + Math.cos(p.yaw + 0.55) * whiskerLength,
      obstacles,
      arenaHalfSize,
      1.65
    );
    const rightRay = raycastSegmentObstacles(
      p.x,
      p.z,
      p.x + Math.sin(p.yaw - 0.55) * whiskerLength,
      p.z + Math.cos(p.yaw - 0.55) * whiskerLength,
      obstacles,
      arenaHalfSize,
      1.65
    );

    if (centerRay.hit) {
      const turnDir = leftRay.t > rightRay.t ? 1 : -1;
      steerAngleError = turnDir * 1.25;
      if (centerRay.t < 0.35) throttle = 0.45;
    } else if (leftRay.hit && !rightRay.hit) {
      steerAngleError -= 0.75;
    } else if (rightRay.hit && !leftRay.hit) {
      steerAngleError += 0.75;
    }

    const steer = Math.max(-1, Math.min(1, steerAngleError * 1.8));

    // 6. Turret aim + firing decision
    let aimYaw = p.yaw;
    let wantsFire = false;
    if (bestTarget && hasLineOfSight && realTargetDist < 36) {
      // Lead target velocity slightly
      const leadTime = Math.min(0.45, realTargetDist / 48);
      const aimX = bestTarget.physics.x + bestTarget.physics.vx * leadTime;
      const aimZ = bestTarget.physics.z + bestTarget.physics.vz * leadTime;
      aimYaw = Math.atan2(aimX - p.x, aimZ - p.z);
      wantsFire = self.weaponType === 'bomb' ? realTargetDist < 12 : realTargetDist < 34;
    }

    return {
      state: this.state,
      control: {
        throttle,
        steer,
        brake: false,
        boost: wantsBoost,
      },
      aimYaw,
      wantsFire,
    };
  }

  _findBestPickup(physics, pickups, preferredTypes) {
    let best = null;
    let bestDist = Infinity;
    for (const item of pickups) {
      if (!item.active) continue;
      const typeKey = item.type || item.kind;
      if (!preferredTypes.includes(typeKey)) continue;
      const d = Math.hypot(item.x - physics.x, item.z - physics.z);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }
}
