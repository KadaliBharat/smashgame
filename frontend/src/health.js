import { PooledVFXManager } from './vfx.js';

/**
 * Applies damage to a kart, respecting invulnerability and active shield protection.
 */
export function applyDamage(target, amount) {
  if (!target.alive || amount <= 0) {
    return { appliedDamage: 0, eliminated: false, blockedByShield: false };
  }

  if (target.invulnerableTimer > 0) {
    return { appliedDamage: 0, eliminated: false, blockedByShield: false };
  }

  if (target.activePowerups && target.activePowerups.shield > 0) {
    target.hitFlashTimer = 0.08;
    return { appliedDamage: 0, eliminated: false, blockedByShield: true };
  }

  const applied = Math.min(target.health, Math.round(amount));
  target.health = Math.max(0, target.health - applied);
  target.hitFlashTimer = 0.16;

  if (target.health <= 0) {
    target.alive = false;
    target.respawnTimer = 4.0;
    return { appliedDamage: applied, eliminated: true, blockedByShield: false };
  }

  return { appliedDamage: applied, eliminated: false, blockedByShield: false };
}

/**
 * Restores health up to maxHealth.
 */
export function healKart(target, amount) {
  if (!target.alive || amount <= 0) return 0;
  const prev = target.health;
  target.health = Math.min(target.maxHealth, target.health + amount);
  return target.health - prev;
}

/**
 * Pooled GPU particle & decal effects manager (re-exported for backwards compatibility).
 */
export class EffectsManager extends PooledVFXManager {}
