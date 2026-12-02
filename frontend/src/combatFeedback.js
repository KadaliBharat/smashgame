import * as THREE from 'three';

const _projVec = new THREE.Vector3();

/**
 * Projects a 3D world point into 2D viewport pixel coordinates.
 * @param {number} worldX
 * @param {number} worldY
 * @param {number} worldZ
 * @param {THREE.Camera} camera
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @returns {{ x: number, y: number, visible: boolean }}
 */
export function projectWorldToScreen(
  worldX,
  worldY,
  worldZ,
  camera,
  viewportWidth,
  viewportHeight
) {
  _projVec.set(worldX, worldY, worldZ);
  _projVec.project(camera);

  const inFront = _projVec.z >= -1 && _projVec.z <= 1;
  const x = (_projVec.x * 0.5 + 0.5) * viewportWidth;
  const y = (-_projVec.y * 0.5 + 0.5) * viewportHeight;
  const onScreen =
    inFront && x >= -60 && x <= viewportWidth + 60 && y >= -60 && y <= viewportHeight + 60;

  return { x, y, visible: onScreen };
}

/**
 * Formats damage, shield-block, and elimination popup strings and CSS variants.
 * @param {{ kind: 'damage' | 'shield' | 'elimination', damage?: number, weaponType?: string }} info
 * @returns {{ text: string, variant: 'normal' | 'crit' | 'shield' | 'ko' }}
 */
export function formatDamagePopup(info) {
  if (info.kind === 'elimination') {
    return { text: 'SMASH! +150', variant: 'ko' };
  }
  if (info.kind === 'shield') {
    return { text: 'SHIELDED!', variant: 'shield' };
  }
  const dmg = Math.max(1, Math.round(info.damage || 0));
  const isCrit = dmg >= 35 || info.weaponType === 'rocket' || info.weaponType === 'bomb';
  return {
    text: isCrit ? `-${dmg}!` : `-${dmg}`,
    variant: isCrit ? 'crit' : 'normal',
  };
}

/**
 * Renders 2D projected floating damage numbers and snappy X hit markers over the 3D arena.
 */
export class CombatFeedbackOverlay {
  /**
   * @param {HTMLElement} parentContainer
   */
  constructor(parentContainer) {
    this.root = document.createElement('div');
    this.root.id = 'combat-feedback-layer';
    this.root.className = 'combat-feedback-layer';

    this.hitMarkerEl = document.createElement('div');
    this.hitMarkerEl.className = 'hit-marker hidden';
    this.hitMarkerEl.innerHTML =
      '<span class="hm-arm hm-tl"></span>' +
      '<span class="hm-arm hm-tr"></span>' +
      '<span class="hm-arm hm-bl"></span>' +
      '<span class="hm-arm hm-br"></span>';
    this.root.appendChild(this.hitMarkerEl);

    parentContainer.appendChild(this.root);

    this.popups = [];
    this.hitMarkerTimer = 0;
  }

  /**
   * Flashes a crisp hit marker cross at screen coordinates.
   * @param {number} screenX
   * @param {number} screenY
   * @param {'normal' | 'crit' | 'shield' | 'ko'} [variant='normal']
   */
  triggerHitMarker(screenX, screenY, variant = 'normal') {
    this.hitMarkerTimer = variant === 'ko' ? 0.28 : 0.18;
    this.hitMarkerEl.style.left = `${screenX}px`;
    this.hitMarkerEl.style.top = `${screenY}px`;
    this.hitMarkerEl.className = `hit-marker hit-marker-${variant}`;
  }

  /**
   * Spawns a floating world-anchored damage/shield/KO popup.
   * @param {{
   *   worldX: number,
   *   worldY?: number,
   *   worldZ: number,
   *   kind: 'damage' | 'shield' | 'elimination',
   *   damage?: number,
   *   weaponType?: string
   * }} opts
   */
  spawnFloatingPopup(opts) {
    const { text, variant } = formatDamagePopup(opts);
    const el = document.createElement('div');
    el.className = `dmg-popup dmg-${variant}`;
    el.textContent = text;
    this.root.appendChild(el);

    this.popups.push({
      el,
      worldX: opts.worldX + (Math.random() - 0.5) * 0.9,
      worldY: opts.worldY ?? 2.2,
      worldZ: opts.worldZ + (Math.random() - 0.5) * 0.9,
      age: 0,
      lifetime: variant === 'ko' ? 1.05 : 0.8,
    });
  }

  /**
   * Updates projected screen coordinates, float motion, and expiration cleanup.
   */
  update(dt, camera, viewportWidth, viewportHeight) {
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      if (this.hitMarkerTimer <= 0) {
        this.hitMarkerEl.classList.add('hidden');
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const p = this.popups[i];
      p.age += dt;
      if (p.age >= p.lifetime) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }

      const progress = p.age / p.lifetime;
      const riseOffset = progress * 2.4;
      const projected = projectWorldToScreen(
        p.worldX,
        p.worldY + riseOffset,
        p.worldZ,
        camera,
        viewportWidth,
        viewportHeight
      );

      if (!projected.visible) {
        p.el.style.opacity = '0';
        continue;
      }

      const popScale = progress < 0.15 ? 0.8 + (progress / 0.15) * 0.35 : 1.15 - progress * 0.25;
      const opacity = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;

      p.el.style.transform = `translate3d(${projected.x}px, ${projected.y}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(2)})`;
      p.el.style.opacity = opacity.toFixed(2);
    }
  }

  clear() {
    this.hitMarkerTimer = 0;
    this.hitMarkerEl.classList.add('hidden');
    for (const p of this.popups) {
      p.el.remove();
    }
    this.popups.length = 0;
  }
}
