import { describe, expect, it } from 'vitest';
import { createKartPhysicsState } from '../src/carPhysics.js';
import { AI_STATES, EnemyAIController } from '../src/enemyAI.js';

describe('Phase 5 Enemy AI Finite State Machine', () => {
  it('transitions across PATROL, CHASE, ATTACK, ESCAPE, and RECOVER', () => {
    const ai = new EnemyAIController(0);
    const self = {
      id: 'enemy-1',
      health: 100,
      maxHealth: 100,
      weaponType: 'blaster',
      activePowerups: { shield: 0 },
      physics: createKartPhysicsState(0, 0, 0),
    };
    self.physics.speed = 12;

    // Far target -> PATROL
    const farTarget = {
      id: 'player',
      alive: true,
      isPlayer: true,
      physics: createKartPhysicsState(0, 90, 0),
    };
    let decision = ai.evaluate({
      self,
      targets: [farTarget],
      pickups: [],
      obstacles: [],
      arenaHalfSize: 55,
      dt: 0.1,
    });
    expect(decision.state).toBe(AI_STATES.PATROL);
    expect(decision.wantsFire).toBe(false);

    // Mid-range target -> CHASE
    farTarget.physics.z = 42;
    decision = ai.evaluate({
      self,
      targets: [farTarget],
      pickups: [],
      obstacles: [],
      arenaHalfSize: 55,
      dt: 0.1,
    });
    expect(decision.state).toBe(AI_STATES.CHASE);

    // Close target with clear LOS -> ATTACK
    farTarget.physics.z = 20;
    decision = ai.evaluate({
      self,
      targets: [farTarget],
      pickups: [],
      obstacles: [],
      arenaHalfSize: 55,
      dt: 0.1,
    });
    expect(decision.state).toBe(AI_STATES.ATTACK);
    expect(decision.wantsFire).toBe(true);

    // Low health -> ESCAPE
    self.health = 25;
    decision = ai.evaluate({
      self,
      targets: [farTarget],
      pickups: [{ x: -30, z: -30, active: true, kind: 'powerup', type: 'health' }],
      obstacles: [],
      arenaHalfSize: 55,
      dt: 0.1,
    });
    expect(decision.state).toBe(AI_STATES.ESCAPE);

    // Stuck velocity -> RECOVER
    self.physics.speed = 0.2;
    for (let i = 0; i < 12; i += 1) {
      decision = ai.evaluate({
        self,
        targets: [farTarget],
        pickups: [],
        obstacles: [],
        arenaHalfSize: 55,
        dt: 0.1,
      });
    }
    expect(decision.state).toBe(AI_STATES.RECOVER);
    expect(decision.control.throttle).toBe(-1);
  });
});
