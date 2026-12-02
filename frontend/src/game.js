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

/**
 * Full Smash Cars Arena game loop integrating 3D rendering, physics, collisions,
 * enemy AI FSM, weapons, projectiles, power-ups, health/damage, audio, scoring, and UI.
 */
export class SmashCarsGame {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {WebGL2RenderingContext} context
   */
  constructor(canvas, context) {
    this.canvas = canvas;
    this.context = context;
    this.assets = null;
    this.arena = null;
    this.gameCamera = null;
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

    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);
  }

  /**
   * Loads 3D assets and initializes all game subsystems.
   * @param {(progress: number, label: string) => void} [onProgress]
   */
  async init(onProgress = () => {}) {
    this.assets = await loadGameAssets(onProgress);
    this.arena = createArenaScene(this.canvas, this.context, this.assets);
    this.gameCamera = new GameCamera(window.innerWidth / Math.max(window.innerHeight, 1));

    this.input = new InputController(this.canvas, {
      onPauseToggle: () => this.togglePause(),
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

    // Non-blocking optional backend discovery
    this._syncBackendStatus();
  }

  attachUI(ui) {
    this.ui = ui;
    this.combatFeedback = new CombatFeedbackOverlay(ui.container);
    this.ui.setScreenState(this.manager.state);
    this.ui.setBackendStatus(this.backendAvailable, this.scoring.getLocalHighScores());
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
  }

  setPlayerLoadout(carType, bodyColor) {
    this.audio.unlock();
    this.audio.playPickup();
    this.player?.setLoadout(carType, bodyColor);
  }

  startMatch(playerName = 'Racer', carType = null, bodyColor = null) {
    this.audio.unlock();
    this.playerName = playerName || 'Racer';
    if (carType || typeof bodyColor === 'number') {
      this.player.setLoadout(carType || this.player.carType, bodyColor ?? this.player.bodyColor);
    }
    this.player.name = this.playerName;

    this._resetArenaEntities();
    this.manager.startMatch();
    this.gameCamera?.snapFollow(this.player.physics);
    this.audio.playCountdownBeep(false);

    this.ui?.clearKillFeed();
    this.ui?.setScreenState(this.manager.state);
    this.ui?.updateCountdown(this.manager.state, this.manager.countdownTimer);
    this._syncHud();
  }

  _syncHud() {
    this.ui?.updateHud({
      player: this.player,
      enemies: this.enemies,
      scoreStats: this.scoring.getPlayerStats(),
      standings: this.scoring.getStandings(),
      timerText: this.manager.getFormattedTimer(),
      matchTimerSeconds: this.manager.matchTimer,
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

  applySettings(settings) {
    this.audio.setEnabled(settings.soundEnabled);
    this.audio.setVolume(settings.volume);
    this.arena?.setShadowQuality(settings.shadowQuality);
    this.arena?.setTheme(settings.arenaTheme);
    this.input?.setPointerLockEnabled(settings.pointerLock);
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
  }

  _onResize() {
    if (!this.arena || !this.gameCamera) return;
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    this.arena.renderer.setSize(width, height, false);
    this.gameCamera.handleResize(width, height);
  }

  _tick(now) {
    if (!this.isRunning) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.1);

    this.accumulator += dt;
    while (this.accumulator >= this.fixedStep) {
      this._fixedUpdate(this.fixedStep);
      this.accumulator -= this.fixedStep;
    }

    this._render(dt);
    this._rafId = requestAnimationFrame(this._tick);
  }

  _fixedUpdate(dt) {
    this.elapsed += dt;
    if (!this.arena) return;

    // Animate stadium clouds, circling blimp, corner beacons, and turbo boost strips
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
    }
    if (stateEvents.matchEnded) {
      this._handleMatchEnd();
      return;
    }

    this.ui?.updateCountdown(this.manager.state, this.manager.countdownTimer);

    if (this.manager.state !== MATCH_STATES.PLAYING) {
      return;
    }

    // 1. Update player, 3D aim reticle, and 4 AI enemies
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

    // 2. Resolve wall, obstacle, and kart-kart collisions
    for (const kart of this.allKarts) {
      if (!kart.alive) continue;
      resolveArenaBounds(kart.physics, ARENA_HALF_SIZE);
      resolveObstacleCollisions(kart.physics, this.arena.obstacles);
    }
    const ramImpacts = resolveKartCollisions(this.allKarts);
    for (const impact of ramImpacts) {
      if (impact.impactSpeed > 12) {
        const mx = (impact.a.physics.x + impact.b.physics.x) * 0.5;
        const mz = (impact.a.physics.z + impact.b.physics.z) * 0.5;
        this.effects.spawnHitSparks(mx, 0.5, mz, 0xffffff);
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
          // Pace AI weapon cadence so 1v4 arena combat stays fun and balanced
          enemy.fireCooldown = Math.max(enemy.fireCooldown, 0.85);
        }
      }
    }

    // 4. Advance projectiles & resolve combat events
    const combatEvents = this.projectiles.update(this.allKarts, this.arena.obstacles, dt);
    this._processCombatEvents(combatEvents);

    // 5. Weapon & Power-up pickups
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

    // 5b. Arena floor turbo boost strips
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

    // 6. Low-HP smoke feedback & particle update
    for (const kart of this.allKarts) {
      if (kart.alive && kart.health < 35 && Math.random() < 0.18) {
        this.effects.spawnSmokePuff(kart.physics.x, 0.4, kart.physics.z);
      }
    }
    this.effects.update(dt);

    // 7. Throttled HUD sync (~20Hz for smooth DOM updates)
    this._hudSyncTimer += dt;
    if (this._hudSyncTimer >= 0.05) {
      this._hudSyncTimer = 0;
      this.ui?.updateHud({
        player: this.player,
        enemies: this.enemies,
        scoreStats: this.scoring.getPlayerStats(),
        standings: this.scoring.getStandings(),
        timerText: this.manager.getFormattedTimer(),
        matchTimerSeconds: this.manager.matchTimer,
      });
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
      } else if (ev.type === 'hit') {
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
        if (ev.attackerId === 'player') {
          this.audio.playElimination();
          this.aimReticle?.triggerHitPulse();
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
    if (won) this.audio.playVictory();
    else this.audio.playDefeat();

    const localRecord = this.scoring.saveLocalScore(this.playerName);
    const scoreStats = this.scoring.getPlayerStats();
    const standings = this.scoring.getStandings();

    // Show end screen immediately without blocking on network
    this.ui?.setScreenState(this.manager.state, {
      scoreStats,
      standings,
      highScores: this.scoring.getLocalHighScores(),
    });

    // Sync with optional FastAPI backend if reachable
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

  _render(dt) {
    if (!this.arena || !this.gameCamera) return;

    const allowInvulnFlash = this.manager.state === MATCH_STATES.PLAYING;
    this.player.syncVisual(allowInvulnFlash);
    for (const enemy of this.enemies) {
      enemy.syncVisual(this.gameCamera.camera, allowInvulnFlash);
    }

    if (this.manager.state === MATCH_STATES.MENU) {
      this.gameCamera.updateOrbit(dt);
    } else {
      this.gameCamera.updateFollow(this.player.physics, dt, 0);
    }

    this.arena.renderer.render(this.arena.scene, this.gameCamera.camera);
    this.combatFeedback?.update(dt, this.gameCamera.camera, window.innerWidth, window.innerHeight);
  }
}
