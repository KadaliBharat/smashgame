import {
  ARENA_HALF_SIZE,
  ENEMY_SPAWNS,
  TURBO_PADS,
  createArenaScene,
  loadGameAssets,
} from './scene.js';
import { GameCamera } from './camera.js';
import { InputController } from './input.js';
import { PlayerKart } from './player.js';
import { EnemyKart } from './enemy.js';
import {
  resolveArenaBounds,
  resolveKartCollisions,
  resolveObstacleCollisions,
} from './collision.js';
import { EffectsManager } from './health.js';
import { ProjectileManager } from './projectiles.js';
import { WeaponPickupManager, tryFireWeapon } from './weapons.js';
import { PowerupManager } from './powerups.js';
import { ScoreTracker } from './scoring.js';
import { GameManager, MATCH_STATES } from './gameManager.js';
import { AudioController } from './audio.js';
import { checkBackendHealth, fetchHighScores, submitMatchScore } from './api.js';
import { AimReticle3D } from './aimReticle.js';
import { CombatFeedbackOverlay, projectWorldToScreen } from './combatFeedback.js';
import { PostProcessPipeline } from './postProcessing.js';
import {
  DynamicResolutionController,
  getQualityPreset,
  getTimeOfDayPreset,
} from './graphicsQuality.js';

function isPointOnGrass(x, z) {
  if (Math.hypot(x, z) < 12.2) return false;
  if (Math.abs(x) < 5.3 || Math.abs(z) < 5.3) return false;
  if (Math.abs(Math.abs(x) - 42) < 5.8 || Math.abs(Math.abs(z) - 42) < 5.8) return false;
  return true;
}

/**
 * Full Smash Cars Arena game loop integrating WebGL 2 cartoon rendering,
 * post-processing pipeline, spring-arm camera, pooled VFX, HUD polish, and quality scaling.
 */
export class SmashCarsGame {
  constructor(canvas, context) {
    this.canvas = canvas;
    this.context = context;
    this.assets = null;
    this.arena = null;
    this.gameCamera = null;
    this.postProcess = null;
    this.dynamicRes = new DynamicResolutionController();
    this.qualityPreset = getQualityPreset('high');
    this.todPreset = getTimeOfDayPreset('day');
    this.aoEnabled = true;

    this.input = null;
    this.player = null;
    this.enemies = [];
    this.allKarts = [];
    this.effects = null;
    this.projectiles = null;
    this.weaponPickups = null;
    this.powerups = null;
    this.scoring = new ScoreTracker();
    this.manager = new GameManager();
    this.audio = new AudioController();
    this.ui = null;
    this.aimReticle = null;
    this.combatFeedback = null;
    this.turboCooldowns = new Map();

    this.playerName = 'Racer';
    this.backendAvailable = false;
    this.isRunning = false;
    this.lastTime = 0;
    this.elapsed = 0;
    this.accumulator = 0;
    this.fixedStep = 1 / 60;
    this._rafId = null;
    this._hudSyncTimer = 0;
    this._fpsDisplayTimer = 0;

    // Visual screen juice state
    this._boostShaderBlend = 0;
    this._damageFlash = 0;
    this._hitStopTimer = 0;
    this._koSlowMoTimer = 0;

    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);
  }

  async init(onProgress = () => {}) {
    this.assets = await loadGameAssets(onProgress);
    this.arena = createArenaScene(this.canvas, this.context, this.assets);
    this.gameCamera = new GameCamera(window.innerWidth / Math.max(window.innerHeight, 1));
    this.postProcess = new PostProcessPipeline(
      this.arena.renderer,
      this.arena.scene,
      this.gameCamera.camera
    );

    this.input = new InputController(this.canvas, {
      onPauseToggle: () => this.togglePause(),
      onFpsToggle: () => this.ui?.toggleFpsCounter(),
    });

    this.player = new PlayerKart(this.arena.scene, this.assets);
    this.enemies = ENEMY_SPAWNS.map(
      (spec, idx) => new EnemyKart(this.arena.scene, this.assets, spec, idx)
    );
    this.allKarts = [this.player, ...this.enemies];

    this.effects = new EffectsManager(this.arena.scene);
    this.projectiles = new ProjectileManager(this.arena.scene, this.assets, this.effects);
    this.weaponPickups = new WeaponPickupManager(this.arena.scene, this.assets);
    this.powerups = new PowerupManager(this.arena.scene);
    this.aimReticle = new AimReticle3D(this.arena.scene);

    this.scoring.reset(this.allKarts);

    window.addEventListener('resize', this._onResize);
    this._onResize();

    this._syncBackendStatus();
  }

  attachUI(ui) {
    this.ui = ui;
    this.combatFeedback = new CombatFeedbackOverlay(ui.container);
    this.ui.setScreenState(this.manager.state);
    this.ui.setBackendStatus(this.backendAvailable, this.scoring.getLocalHighScores());
    this.applySettings(ui.getSettings());
  }

  async _syncBackendStatus() {
    const health = await checkBackendHealth();
    this.backendAvailable = health.available;
    const scores = this.backendAvailable
      ? (await fetchHighScores(10)) || this.scoring.getLocalHighScores()
      : this.scoring.getLocalHighScores();
    this.ui?.setBackendStatus(this.backendAvailable, scores);
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.isRunning = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    window.removeEventListener('resize', this._onResize);
    this.input?.destroy();
    this.postProcess?.dispose();
  }

  setPlayerLoadout(carType, bodyColor) {
    this.audio.unlock();
    this.audio.playPickup();
    this.player?.setLoadout(carType, bodyColor);
    this._applyVisualOptionsToKarts();
  }

  startMatch(playerName = 'Racer', carType = null, bodyColor = null) {
    this.audio.unlock();
    this.playerName = playerName || 'Racer';
    if (carType || typeof bodyColor === 'number') {
      this.player.setLoadout(carType || this.player.carType, bodyColor ?? this.player.bodyColor);
    }
    this.player.name = this.playerName;
    this._applyVisualOptionsToKarts();

    this._resetArenaEntities();
    this.manager.startMatch();
    this.gameCamera?.snapFollow(this.player.physics);
    this.audio.playCountdownBeep(false);

    this.ui?.clearKillFeed();
    this.ui?.setScreenState(this.manager.state);
    this.ui?.updateCountdown(this.manager.state, this.manager.countdownTimer, 0);
    this._syncHud(0.05);
  }

  _syncHud(dt = 0.05) {
    this.ui?.updateHud({
      player: this.player,
      enemies: this.enemies,
      scoreStats: this.scoring.getPlayerStats(),
      standings: this.scoring.getStandings(),
      timerText: this.manager.getFormattedTimer(),
      matchTimerSeconds: this.manager.matchTimer,
      dt,
    });
  }

  restartMatch() {
    this.startMatch(this.playerName);
  }

  returnToMainMenu() {
    this.input?.exitPointerLock();
    this._resetArenaEntities();
    this.manager.returnToMenu();
    this.ui?.setScreenState(this.manager.state);
  }

  togglePause() {
    const changed = this.manager.togglePause();
    if (!changed) return;
    if (this.manager.state === MATCH_STATES.PAUSED) {
      this.input?.exitPointerLock();
      this.aimReticle?.hide();
    }
    this.ui?.setScreenState(this.manager.state);
  }

  _applyVisualOptionsToKarts() {
    const p = this.qualityPreset;
    const tod = this.todPreset;
    for (const kart of this.allKarts) {
      kart.visual?.setOutlinesEnabled?.(p.outlines);
      kart.visual?.setRimEnabled?.(p.rimLighting);
      kart.visual?.setLightIntensity?.(tod.headlightIntensity, tod.neonIntensity);
    }
  }

  applySettings(settings) {
    if (!settings) return;
    this.audio.setEnabled(settings.soundEnabled);
    this.audio.setVolume(settings.volume);

    this.qualityPreset = getQualityPreset(settings.quality);
    this.aoEnabled = settings.quality !== 'low' && Boolean(settings.aoEnabled);
    this.todPreset = getTimeOfDayPreset(settings.timeOfDay);

    this.dynamicRes.reset();
    this.arena?.setQualityPreset(this.qualityPreset);
    this.todPreset = this.arena?.setTimeOfDay(settings.timeOfDay) || this.todPreset;
    this.effects?.setBudgetScale(this.qualityPreset.particleBudgetScale);

    this.postProcess?.applyQuality(this.qualityPreset, this.aoEnabled);
    this.postProcess?.applyTimeOfDay(this.todPreset);

    this._applyVisualOptionsToKarts();
    this._onResize();
  }

  _resetArenaEntities() {
    this.player.reset();
    for (const enemy of this.enemies) enemy.reset();
    this.projectiles.clear();
    this.effects.clear();
    this.weaponPickups.reset();
    this.powerups.reset();
    this.scoring.reset(this.allKarts);
    this.turboCooldowns.clear();
    this.aimReticle?.hide();
    this.combatFeedback?.clear();
    this._damageFlash = 0;
    this._hitStopTimer = 0;
    this._koSlowMoTimer = 0;
    this._boostShaderBlend = 0;
    this.gameCamera?.clearOccluderFades(this.arena?.occluders);
  }

  _getEffectivePixelRatio() {
    const native = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return Math.min(native, this.qualityPreset.pixelRatioCap) * this.dynamicRes.scale;
  }

  _onResize() {
    if (!this.arena || !this.gameCamera) return;
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    const pr = this._getEffectivePixelRatio();
    this.arena.renderer.setPixelRatio(pr);
    this.arena.renderer.setSize(width, height, false);
    this.gameCamera.handleResize(width, height);
    this.postProcess?.resize(width, height, pr);
  }

  _tick(now) {
    if (!this.isRunning) return;
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const clampedDt = Math.min(rawDt, 0.1);

    // Hit-stop / brief KO slow-mo juice without altering underlying physics or scoring math
    let simScale = 1.0;
    if (this._hitStopTimer > 0) {
      this._hitStopTimer = Math.max(0, this._hitStopTimer - clampedDt);
      simScale = 0.0;
    } else if (this._koSlowMoTimer > 0) {
      this._koSlowMoTimer = Math.max(0, this._koSlowMoTimer - clampedDt);
      simScale = 0.5;
    }

    const simDt = clampedDt * simScale;
    this.accumulator += simDt;
    while (this.accumulator >= this.fixedStep) {
      this._fixedUpdate(this.fixedStep);
      this.accumulator -= this.fixedStep;
    }

    this._render(clampedDt, rawDt);
    this._rafId = requestAnimationFrame(this._tick);
  }

  _fixedUpdate(dt) {
    this.elapsed += dt;
    if (!this.arena) return;

    this.arena.updateEnvironment(this.elapsed, dt);

    for (const prop of this.arena.animatedProps) {
      if (prop.type === 'cloud') {
        prop.object.position.x = prop.baseX + Math.sin(this.elapsed * 0.25 + prop.phase) * 5.0;
      } else if (prop.type === 'blimp') {
        const angle = this.elapsed * 0.14;
        prop.object.position.x = Math.cos(angle) * prop.radius;
        prop.object.position.z = Math.sin(angle) * prop.radius;
        prop.object.position.y = prop.height + Math.sin(this.elapsed * 0.7) * 1.2;
        prop.object.rotation.y = -angle;
      } else if (prop.type === 'beacon') {
        prop.object.rotation.y += dt * 2.2;
      } else if (prop.type === 'respawnRing') {
        prop.object.rotation.z += dt * 0.85;
        const pulse = 1.0 + Math.sin(this.elapsed * 3.4 + prop.phase) * 0.08;
        prop.object.scale.setScalar(pulse);
        prop.material.opacity = 0.34 + Math.sin(this.elapsed * 3.4 + prop.phase) * 0.18;
      } else if (prop.type === 'boostPadWave') {
        for (const c of prop.chevrons) {
          c.mat.emissiveIntensity = 0.45 + (Math.sin(this.elapsed * 8.0 - c.offset + prop.phase) * 0.5 + 0.5) * 1.1;
        }
      } else if (prop.type === 'boostPad') {
        prop.material.emissiveIntensity = 0.65 + Math.sin(this.elapsed * 6 + prop.phase) * 0.35;
      }
    }

    const stateEvents = this.manager.update(dt, () => this.scoring.isPlayerWinner());
    if (stateEvents.countdownTick !== null) {
      this.audio.playCountdownBeep(false);
    }
    if (stateEvents.matchStarted) {
      this.audio.playCountdownBeep(true);
      this.ui?.triggerGoSplash();
    }
    if (stateEvents.matchEnded) {
      this._handleMatchEnd();
      return;
    }

    this.ui?.updateCountdown(this.manager.state, this.manager.countdownTimer, dt);

    if (
      this.manager.state === MATCH_STATES.VICTORY ||
      this.manager.state === MATCH_STATES.DEFEAT
    ) {
      this.effects.update(dt);
      return;
    }

    if (this.manager.state !== MATCH_STATES.PLAYING) {
      return;
    }

    // 1. Update player, 3D aim reticle, and AI opponents
    const control = this.input.getControlState();
    this.player.update(control, this.gameCamera.camera, dt);
    this.aimReticle?.update({
      player: this.player,
      enemies: this.enemies,
      obstacles: this.arena.obstacles,
      arenaHalfSize: ARENA_HALF_SIZE,
      dt,
      elapsed: this.elapsed,
    });

    const allPickups = [...this.weaponPickups.crates, ...this.powerups.items];
    for (const enemy of this.enemies) {
      enemy.update({
        targets: this.allKarts,
        pickups: allPickups,
        obstacles: this.arena.obstacles,
        dt,
      });
    }

    // 2. Resolve collisions & trigger squash-and-stretch + sparks
    for (const kart of this.allKarts) {
      if (!kart.alive) continue;
      resolveArenaBounds(kart.physics, ARENA_HALF_SIZE);
      const hitWall = resolveObstacleCollisions(kart.physics, this.arena.obstacles);
      if (hitWall && Math.abs(kart.physics.speed) > 9) {
        kart.visual?.triggerSquash?.(0.16);
      }
    }
    const ramImpacts = resolveKartCollisions(this.allKarts);
    for (const impact of ramImpacts) {
      if (impact.impactSpeed > 7) {
        const str = Math.min(0.32, impact.impactSpeed * 0.014);
        impact.a.visual?.triggerSquash?.(str);
        impact.b.visual?.triggerSquash?.(str);
      }
      if (impact.impactSpeed > 11) {
        const mx = (impact.a.physics.x + impact.b.physics.x) * 0.5;
        const mz = (impact.a.physics.z + impact.b.physics.z) * 0.5;
        this.effects.spawnHitSparks(mx, 0.55, mz, 0xffffff);
        if (impact.a.isPlayer || impact.b.isPlayer) {
          this.gameCamera.addShake(Math.min(0.65, impact.impactSpeed * 0.025));
        }
      }
    }

    // 3. Weapon firing
    if (control.fire) {
      const fired = tryFireWeapon(this.player, this.projectiles);
      if (fired) this._playWeaponFireSound(fired);
    }
    for (const enemy of this.enemies) {
      if (enemy.wantsFire) {
        const fired = tryFireWeapon(enemy, this.projectiles);
        if (fired) {
          enemy.fireCooldown = Math.max(enemy.fireCooldown, 0.85);
        }
      }
    }

    // 4. Advance projectiles & resolve combat visual events
    const combatEvents = this.projectiles.update(this.allKarts, this.arena.obstacles, dt);
    this._processCombatEvents(combatEvents);

    // 5. Pickups & Turbo boost strips
    const wpCollected = this.weaponPickups.update(this.allKarts, dt, this.elapsed);
    for (const item of wpCollected) {
      this.scoring.recordObjective(item.kart.id);
      if (item.kart.isPlayer) {
        this.audio.playPickup();
        this.ui?.pushKillFeed(`Picked up ${item.weaponType.toUpperCase()} (+20)`);
      }
    }

    const puCollected = this.powerups.update(this.allKarts, dt, this.elapsed);
    for (const item of puCollected) {
      this.scoring.recordObjective(item.kart.id);
      if (item.kart.isPlayer) {
        this.audio.playPickup();
        this.ui?.pushKillFeed(`Activated ${item.type}! (+20)`);
      }
    }

    for (const kart of this.allKarts) {
      if (!kart.alive) continue;
      const cd = Math.max(0, (this.turboCooldowns.get(kart.id) || 0) - dt);
      this.turboCooldowns.set(kart.id, cd);
      if (cd > 0) continue;

      for (const pad of TURBO_PADS) {
        if (Math.hypot(kart.physics.x - pad.x, kart.physics.z - pad.z) <= 2.9) {
          kart.physics.boostEnergy = Math.min(
            kart.physics.maxBoostEnergy,
            kart.physics.boostEnergy + 40
          );
          kart.physics.vx += pad.dirX * 7.5;
          kart.physics.vz += pad.dirZ * 7.5;
          kart.activePowerups.speedBoost = Math.max(kart.activePowerups.speedBoost, 1.8);
          this.turboCooldowns.set(kart.id, 1.6);
          this.effects.spawnHitSparks(pad.x, 0.35, pad.z, 0x22d3ee);
          if (kart.isPlayer) {
            this.audio.playPickup();
          }
          break;
        }
      }
    }

    // 6. Pooled Driving Particles (Tire smoke, skid marks, grass dust, nitro flames, 50% smoke, 20% fire)
    this._emitKartDrivingAndDamageVfx(dt);
    this.effects.update(dt);

    // 7. Throttled HUD sync
    this._hudSyncTimer += dt;
    if (this._hudSyncTimer >= 0.05) {
      const elapsedHudDt = this._hudSyncTimer;
      this._hudSyncTimer = 0;
      this._syncHud(elapsedHudDt);
    }
  }

  _emitKartDrivingAndDamageVfx(dt) {
    for (const kart of this.allKarts) {
      if (!kart.alive) continue;
      const p = kart.physics;
      const fwdX = Math.sin(p.yaw);
      const fwdZ = Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const lateralSpeed = Math.abs(p.vx * rightX + p.vz * rightZ);
      const absSpeed = Math.hypot(p.vx, p.vz);
      const onGrass = isPointOnGrass(p.x, p.z);

      // Drift smoke / grass dust & skid marks
      const isDrifting = (lateralSpeed > 2.2 || (Math.abs(p.steerAngle) > 0.24 && absSpeed > 11)) || kart.isBraking;
      if (isDrifting || (onGrass && absSpeed > 8.5)) {
        kart.driftAccum += dt;
        if (kart.driftAccum >= 0.055) {
          kart.driftAccum = 0;
          const backX = p.x - fwdX * 1.15;
          const backZ = p.z - fwdZ * 1.15;
          this.effects.spawnTireDustOrSmoke(backX + rightX * 0.75, 0, backZ + rightZ * 0.75, onGrass, 0.75);
          this.effects.spawnTireDustOrSmoke(backX - rightX * 0.75, 0, backZ - rightZ * 0.75, onGrass, 0.75);
        }
      }

      if ((isDrifting || p.isBoosting) && absSpeed > 7.5 && !onGrass) {
        kart.skidAccum += dt;
        if (kart.skidAccum >= 0.045) {
          kart.skidAccum = 0;
          this.effects.stampSkidMark(p.x - fwdX * 0.9, p.z - fwdZ * 0.9, p.yaw, 0.88, 7.0);
        }
      }

      // Realistic hot amber-orange afterburner exhaust trail
      if (p.isBoosting || kart.activePowerups.speedBoost > 0) {
        kart.boostTrailAccum += dt;
        if (kart.boostTrailAccum >= 0.032) {
          kart.boostTrailAccum = 0;
          const trailColor = kart.activePowerups.speedBoost > 0 ? 0xfdba74 : 0xfb923c;
          this.effects.spawnNitroTrail(
            p.x - fwdX * 1.82 - rightX * 0.36,
            0.0,
            p.z - fwdZ * 1.82 - rightZ * 0.36,
            -fwdX,
            -fwdZ,
            trailColor
          );
          this.effects.spawnNitroTrail(
            p.x - fwdX * 1.82 + rightX * 0.36,
            0.0,
            p.z - fwdZ * 1.82 + rightZ * 0.36,
            -fwdX,
            -fwdZ,
            trailColor
          );
        }
      }

      // Progressive Damage States: ~50% smoke, ~20% fire
      const hpRatio = kart.maxHealth > 0 ? kart.health / kart.maxHealth : 1;
      if (hpRatio <= 0.5) {
        kart.smokeAccum += dt;
        const rate = hpRatio <= 0.25 ? 0.065 : 0.13;
        if (kart.smokeAccum >= rate) {
          kart.smokeAccum = 0;
          this.effects.spawnSmokePuff(
            p.x - fwdX * 0.5,
            0.35,
            p.z - fwdZ * 0.5,
            hpRatio <= 0.25 ? 0x1e293b : 0x64748b,
            0.36,
            1.15
          );
        }
      }
      if (hpRatio <= 0.22) {
        kart.fireAccum += dt;
        if (kart.fireAccum >= 0.055) {
          kart.fireAccum = 0;
          this.effects.spawnFirePuff(p.x - fwdX * 0.4, 0.25, p.z - fwdZ * 0.4);
        }
      }
    }
  }

  _playWeaponFireSound(weaponType) {
    if (weaponType === 'rocket') this.audio.playRocket();
    else if (weaponType === 'bomb') this.audio.playBombDrop();
    else this.audio.playBlaster();
  }

  _processCombatEvents(events) {
    const kartById = new Map(this.allKarts.map((k) => [k.id, k]));
    for (const ev of events) {
      if (ev.type === 'explosion') {
        this.audio.playExplosion();
        if (this.player?.physics) {
          const dist = Math.hypot(ev.x - this.player.physics.x, ev.z - this.player.physics.z);
          if (dist < 28) {
            this.gameCamera.addShake((1 - dist / 28) * 0.9);
          }
        }
      } else if (ev.type === 'hit') {
        const victim = kartById.get(ev.victimId);
        const attacker = kartById.get(ev.attackerId);

        if (ev.blockedByShield && victim) {
          victim.visual?.triggerShieldRipple?.(
            ev.x - victim.physics.x,
            ev.z - victim.physics.z,
            victim.physics.yaw
          );
        } else if (ev.damage > 0 && victim) {
          victim.visual?.triggerSquash?.(Math.min(0.32, 0.14 + ev.damage * 0.004));
          victim.visual?.triggerMood?.('shocked', 0.65);
          if (victim.isPlayer) {
            this._damageFlash = Math.min(1.0, 0.55 + ev.damage * 0.012);
            this.gameCamera.addShake(Math.min(1.15, 0.3 + ev.damage * 0.016));
          }
          if (attacker?.isPlayer) {
            attacker.visual?.triggerMood?.('happy', 0.55);
          }
        }

        if (ev.attackerId === 'player') {
          this.aimReticle?.triggerHitPulse();
          const projected = projectWorldToScreen(
            ev.x,
            1.4,
            ev.z,
            this.gameCamera.camera,
            window.innerWidth,
            window.innerHeight
          );
          const markerX = projected.visible ? projected.x : window.innerWidth * 0.5;
          const markerY = projected.visible ? projected.y : window.innerHeight * 0.5;

          if (ev.blockedByShield) {
            this.audio.playShieldBlock();
            this.combatFeedback?.triggerHitMarker(markerX, markerY, 'shield');
            this.combatFeedback?.spawnFloatingPopup({
              worldX: ev.x,
              worldZ: ev.z,
              kind: 'shield',
            });
          } else if (ev.damage > 0) {
            this.scoring.recordHit('player');
            this.audio.playHit();
            const isHeavy = ev.damage >= 35 || ev.weaponType === 'rocket' || ev.weaponType === 'bomb';
            this.combatFeedback?.triggerHitMarker(markerX, markerY, isHeavy ? 'crit' : 'normal');
            this.combatFeedback?.spawnFloatingPopup({
              worldX: ev.x,
              worldZ: ev.z,
              kind: 'damage',
              damage: ev.damage,
              weaponType: ev.weaponType,
            });
          }
        } else if (ev.attackerId && ev.attackerId !== ev.victimId && !ev.blockedByShield && ev.damage > 0) {
          this.scoring.recordHit(ev.attackerId);
          if (ev.victimId === 'player') {
            this.combatFeedback?.spawnFloatingPopup({
              worldX: ev.x,
              worldZ: ev.z,
              kind: 'damage',
              damage: ev.damage,
              weaponType: ev.weaponType,
            });
          }
        }
      } else if (ev.type === 'elimination') {
        this.scoring.recordElimination(ev.attackerId, ev.victimId);
        const attacker = kartById.get(ev.attackerId);
        const victim = kartById.get(ev.victimId);

        // Flying wheels/bumper debris + confetti + crowd roar
        this.effects.spawnKOPartsAndConfetti(
          ev.x,
          0.2,
          ev.z,
          victim?.bodyColor ?? victim?.color ?? 0xff3b30
        );
        this.arena?.triggerCrowdCheer(2.8);

        if (ev.attackerId === 'player') {
          this.audio.playElimination();
          this.aimReticle?.triggerHitPulse();
          attacker?.visual?.triggerMood?.('happy', 1.4);
          this.gameCamera.addShake(1.0);
          this._hitStopTimer = 0.115; // Crisp 115ms KO hit-stop
          this._koSlowMoTimer = 0.42; // Short KO slow-mo follow-through

          const projected = projectWorldToScreen(
            ev.x,
            1.6,
            ev.z,
            this.gameCamera.camera,
            window.innerWidth,
            window.innerHeight
          );
          this.combatFeedback?.triggerHitMarker(
            projected.visible ? projected.x : window.innerWidth * 0.5,
            projected.visible ? projected.y : window.innerHeight * 0.5,
            'ko'
          );
          this.combatFeedback?.spawnFloatingPopup({
            worldX: ev.x,
            worldY: 2.5,
            worldZ: ev.z,
            kind: 'elimination',
          });
          this.combatFeedback?.spawnSmashBurst(ev.x, 3.0, ev.z, 'TAKEDOWN!');
        }
        if (attacker && victim) {
          this.ui?.pushKillFeed(`${attacker.name} smashed ${victim.name}!`);
        }
      }
    }
  }

  async _handleMatchEnd() {
    this.input?.exitPointerLock();
    this.aimReticle?.hide();
    this.combatFeedback?.clear();
    const won = this.manager.state === MATCH_STATES.VICTORY;
    if (won) {
      this.audio.playVictory();
      this.arena?.triggerCrowdCheer(5.0);
      this.player.visual?.triggerMood?.('happy', 5.0);
      this.effects.spawnConfettiBurst(
        this.player.physics.x,
        2.5,
        this.player.physics.z,
        48
      );
    } else {
      this.audio.playDefeat();
    }

    const localRecord = this.scoring.saveLocalScore(this.playerName);
    const scoreStats = this.scoring.getPlayerStats();
    const standings = this.scoring.getStandings();

    this.ui?.setScreenState(this.manager.state, {
      scoreStats,
      standings,
      highScores: this.scoring.getLocalHighScores(),
    });

    const submitted = await submitMatchScore({
      player_name: localRecord.player_name,
      score: localRecord.score,
      eliminations: localRecord.eliminations,
      victory: localRecord.victory,
    });
    if (submitted) {
      const remoteScores = await fetchHighScores(10);
      if (remoteScores) {
        this.ui?.setBackendStatus(true, remoteScores);
      }
    }
  }

  _render(dt, rawDt = dt) {
    if (!this.arena || !this.gameCamera) return;

    const allowInvulnFlash = this.manager.state === MATCH_STATES.PLAYING;
    this.player.syncVisual(allowInvulnFlash, dt, this.enemies);
    for (const enemy of this.enemies) {
      enemy.syncVisual(this.gameCamera.camera, allowInvulnFlash, dt, this.allKarts);
    }

    const envCtx = {
      obstacles: this.arena.obstacles,
      occluders: this.arena.occluders,
      arenaHalfSize: ARENA_HALF_SIZE,
    };

    if (this.manager.state === MATCH_STATES.MENU) {
      this.gameCamera.updateOrbit(dt, this.arena.occluders);
      this.arena.updateShadowFocus(0, 0);
    } else if (
      this.manager.state === MATCH_STATES.VICTORY ||
      this.manager.state === MATCH_STATES.DEFEAT
    ) {
      this.gameCamera.updateVictoryOrbit(this.player.physics, dt, this.arena.occluders);
      this.arena.updateShadowFocus(this.player.physics.x, this.player.physics.z);
    } else {
      this.gameCamera.updateFollow(this.player.physics, dt, 0, envCtx);
      this.arena.updateShadowFocus(this.player.physics.x, this.player.physics.z);
    }

    // Update post-processing boost speed lines, chromatic aberration & damage pulse
    const targetBoost =
      this.player.alive &&
      (this.player.physics.isBoosting || this.player.activePowerups.speedBoost > 0) &&
      this.manager.state === MATCH_STATES.PLAYING
        ? 1.0
        : 0.0;
    this._boostShaderBlend += (targetBoost - this._boostShaderBlend) * Math.min(1, dt * 8);
    if (this._damageFlash > 0) {
      this._damageFlash = Math.max(0, this._damageFlash - dt * 2.6);
    }
    const lowHpRatio = this.player.maxHealth > 0 ? this.player.health / this.player.maxHealth : 1;
    const lowHpPulse =
      this.player.alive &&
      lowHpRatio <= 0.3 &&
      this.manager.state === MATCH_STATES.PLAYING
        ? 0.32 + Math.sin(this.elapsed * 9.0) * 0.24
        : 0.0;

    this.postProcess?.setFrameEffects({
      time: this.elapsed,
      boostAmount: this._boostShaderBlend,
      damageFlash: this._damageFlash,
      lowHealthPulse: Math.max(0, lowHpPulse),
    });

    // Dynamic resolution scaling & F3 FPS counter update
    const perfInfo = this.dynamicRes.recordFrame(rawDt, this.qualityPreset);
    if (perfInfo.changed) {
      this._onResize();
    }
    this._fpsDisplayTimer += rawDt;
    if (this._fpsDisplayTimer >= 0.25) {
      this._fpsDisplayTimer = 0;
      this.ui?.updateFpsDisplay(perfInfo.fps, this.qualityPreset.id, perfInfo.scale);
    }

    if (this.postProcess) {
      this.postProcess.render();
    } else {
      this.arena.renderer.render(this.arena.scene, this.gameCamera.camera);
    }
    this.combatFeedback?.update(dt, this.gameCamera.camera, window.innerWidth, window.innerHeight);
  }
}
