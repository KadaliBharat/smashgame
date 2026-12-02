import { describe, expect, it } from 'vitest';
import { createKartPhysicsState } from '../src/carPhysics.js';
import { applyDamage, healKart } from '../src/health.js';
import { applyRadialExplosion } from '../src/projectiles.js';
import { activatePowerup } from '../src/powerups.js';

function makeDummyKart(id, x = 0, z = 0) {
  return {
    id,
    name: id,
    alive: true,
    health: 100,
    maxHealth: 100,
    invulnerableTimer: 0,
    hitFlashTimer: 0,
    respawnTimer: 0,
    activePowerups: { speedBoost: 0, shield: 0, weaponUpgrade: 0 },
    physics: createKartPhysicsState(x, z, 0),
  };
}

describe('Phases 6-8 Weapons, Health, Explosions & Power-ups', () => {
  it('blocks damage with active shield and eliminates kart at zero health', () => {
    const kart = makeDummyKart('enemy-1');
    activatePowerup(kart, 'shield');
    expect(kart.activePowerups.shield).toBeGreaterThan(0);

    const shielded = applyDamage(kart, 50);
    expect(shielded.blockedByShield).toBe(true);
    expect(shielded.appliedDamage).toBe(0);
    expect(kart.health).toBe(100);

    kart.activePowerups.shield = 0;
    const hit = applyDamage(kart, 40);
    expect(hit.appliedDamage).toBe(40);
    expect(kart.health).toBe(60);

    healKart(kart, 25);
    expect(kart.health).toBe(85);

    const ko = applyDamage(kart, 100);
    expect(ko.eliminated).toBe(true);
    expect(kart.alive).toBe(false);
    expect(kart.respawnTimer).toBeGreaterThan(0);
  });

  it('applies radial AoE damage and knockback from explosions', () => {
    const victim = makeDummyKart('enemy-2', 2, 0);
    const results = applyRadialExplosion(
      { x: 0, z: 0, radius: 6, maxDamage: 60, knockback: 24, ownerId: 'player' },
      [victim]
    );

    expect(results).toHaveLength(1);
    expect(results[0].damage).toBeGreaterThan(20);
    expect(victim.physics.vx).toBeGreaterThan(5);
  });

  it('applies speed boost, health recovery, and weapon upgrade powerups', () => {
    const kart = makeDummyKart('player');
    kart.health = 40;
    kart.physics.boostEnergy = 20;

    activatePowerup(kart, 'health');
    expect(kart.health).toBe(85);

    activatePowerup(kart, 'speedBoost');
    expect(kart.activePowerups.speedBoost).toBeGreaterThan(0);
    expect(kart.physics.boostEnergy).toBe(kart.physics.maxBoostEnergy);

    activatePowerup(kart, 'weaponUpgrade');
    expect(kart.activePowerups.weaponUpgrade).toBeGreaterThan(0);
  });
});
