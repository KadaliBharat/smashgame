import { MATCH_STATES } from './gameManager.js';
import { POWERUP_CONFIGS } from './powerups.js';
import { WEAPON_CONFIGS } from './weapons.js';
import { CAR_CATALOG, PAINT_COLORS } from './cars.js';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Renders and manages all cartoon UI screens and live HUD updates:
 * Main Menu, Instructions, Settings, Credits, HUD, Pause Menu, and Victory/Defeat End Screen.
 */
export class UIManager {
  /**
   * @param {HTMLElement} container
   * @param {{
   *   onPlay: (playerName: string, carType: string, bodyColor: number) => void,
   *   onLoadoutChange?: (carType: string, bodyColor: number) => void,
   *   onResume: () => void,
   *   onRestart: () => void,
   *   onMainMenu: () => void,
   *   onPauseButton: () => void,
   *   onSettingsChange: (settings: any) => void,
   * }} handlers
   */
  constructor(container, handlers) {
    this.container = container;
    this.handlers = handlers;

    this.settings = {
      soundEnabled: true,
      volume: 0.65,
      shadowQuality: 'medium',
      arenaTheme: 'day',
      pointerLock: false,
      playerName: 'Racer',
    };

    this.selectedCarId = CAR_CATALOG[0].id;
    this.selectedColorHex = PAINT_COLORS[0].hex;

    this.killFeed = [];
    this.highScores = [];
    this.backendOnline = false;

    this._renderSkeleton();
    this._bindEvents();
  }

  setBackendStatus(online, highScores) {
    this.backendOnline = Boolean(online);
    if (Array.isArray(highScores)) {
      this.highScores = highScores;
      this._renderHighScoreRows();
    }
    const badge = this.container.querySelector('#backend-status-badge');
    if (badge) {
      badge.textContent = this.backendOnline ? 'Online Leaderboard' : 'Offline Mode (Local Saves)';
      badge.className = `status-pill ${this.backendOnline ? 'online' : 'offline'}`;
    }
  }

  pushKillFeed(message) {
    this.killFeed.unshift({ text: message, id: Date.now() + Math.random() });
    if (this.killFeed.length > 4) this.killFeed.length = 4;
    const feedEl = this.container.querySelector('#kill-feed');
    if (feedEl) {
      feedEl.innerHTML = this.killFeed
        .map((item) => `<div class="feed-item">${escapeHtml(item.text)}</div>`)
        .join('');
    }
  }

  clearKillFeed() {
    this.killFeed = [];
    const feedEl = this.container.querySelector('#kill-feed');
    if (feedEl) feedEl.innerHTML = '';
  }

  setScreenState(matchState, endSummary = null) {
    this.menuScreen.classList.toggle('hidden', matchState !== MATCH_STATES.MENU);
    this.pauseScreen.classList.toggle('hidden', matchState !== MATCH_STATES.PAUSED);

    const isEnded =
      matchState === MATCH_STATES.VICTORY || matchState === MATCH_STATES.DEFEAT;
    this.endScreen.classList.toggle('hidden', !isEnded);

    const showHud =
      matchState === MATCH_STATES.COUNTDOWN ||
      matchState === MATCH_STATES.PLAYING ||
      matchState === MATCH_STATES.PAUSED;
    this.hudLayer.classList.toggle('hidden', !showHud);

    if (isEnded && endSummary) {
      this._populateEndScreen(matchState === MATCH_STATES.VICTORY, endSummary);
    }
  }

  updateCountdown(state, countdownTimer) {
    if (state === MATCH_STATES.COUNTDOWN) {
      this.countdownOverlay.classList.remove('hidden');
      const val = Math.max(1, Math.ceil(countdownTimer));
      this.countdownText.textContent = String(val);
    } else {
      this.countdownOverlay.classList.add('hidden');
    }
  }

  /**
   * Updates all live HUD elements smoothly.
   */
  updateHud({ player, enemies, scoreStats, standings, timerText, matchTimerSeconds }) {
    // Health & Boost
    const hpPct = Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.style.background =
      hpPct > 55 ? '#4ade80' : hpPct > 28 ? '#facc15' : '#ef4444';
    this.hpText.textContent = player.alive
      ? `${Math.round(player.health)} / ${player.maxHealth}`
      : `RESPAWNING (${Math.ceil(player.respawnTimer)}s)`;

    const boostPct = Math.max(
      0,
      Math.min(100, (player.physics.boostEnergy / player.physics.maxBoostEnergy) * 100)
    );
    this.boostFill.style.width = `${boostPct}%`;

    // Score & Timer
    this.scoreValue.textContent = String(scoreStats.score);
    this.elimsValue.textContent = String(scoreStats.eliminations);
    this.timerValue.textContent = timerText;
    this.timerValue.classList.toggle('timer-urgent', matchTimerSeconds <= 15);

    // Current Weapon
    const wCfg = WEAPON_CONFIGS[player.weaponType] || WEAPON_CONFIGS.blaster;
    this.weaponIcon.src = wCfg.icon;
    this.weaponName.textContent = wCfg.label;
    this.weaponAmmo.textContent = Number.isFinite(player.weaponAmmo)
      ? `AMMO: ${player.weaponAmmo}`
      : 'AMMO: ∞';

    // Active Power-ups
    const activeBadges = [];
    if (player.activePowerups.speedBoost > 0) {
      activeBadges.push(
        `<span class="pu-badge pu-boost"><img src="${POWERUP_CONFIGS.speedBoost.icon}" alt="" />${player.activePowerups.speedBoost.toFixed(1)}s</span>`
      );
    }
    if (player.activePowerups.shield > 0) {
      activeBadges.push(
        `<span class="pu-badge pu-shield"><img src="${POWERUP_CONFIGS.shield.icon}" alt="" />${player.activePowerups.shield.toFixed(1)}s</span>`
      );
    }
    if (player.activePowerups.weaponUpgrade > 0) {
      activeBadges.push(
        `<span class="pu-badge pu-upgrade"><img src="${POWERUP_CONFIGS.weaponUpgrade.icon}" alt="" />${player.activePowerups.weaponUpgrade.toFixed(1)}s</span>`
      );
    }
    this.powerupBar.innerHTML = activeBadges.join('');

    // Enemy Health + Leaderboard mini-indicators
    const scoreById = new Map(standings.map((s) => [s.id, s]));
    this.enemyIndicators.innerHTML = enemies
      .map((e) => {
        const eHp = Math.max(0, Math.round((e.health / e.maxHealth) * 100));
        const st = scoreById.get(e.id);
        const hex = `#${e.color.toString(16).padStart(6, '0')}`;
        return `
          <div class="enemy-chip ${e.alive ? '' : 'ko'}">
            <span class="enemy-dot" style="background:${hex}"></span>
            <span class="enemy-name">${escapeHtml(e.name)}</span>
            <div class="enemy-mini-bar"><div style="width:${e.alive ? eHp : 0}%"></div></div>
            <span class="enemy-pts">${st ? st.score : 0}</span>
          </div>
        `;
      })
      .join('');
  }

  _populateEndScreen(isVictory, summary) {
    this.endTitle.textContent = isVictory ? 'VICTORY!' : 'DEFEAT';
    this.endTitle.className = `end-title ${isVictory ? 'win' : 'lose'}`;
    this.endSubtitle.textContent = isVictory
      ? 'You ruled the Smash Cars Arena!'
      : 'Rival karts outscored you this round. Rematch?';

    this.endScore.textContent = String(summary.scoreStats.score);
    this.endElims.textContent = String(summary.scoreStats.eliminations);
    this.endHits.textContent = String(summary.scoreStats.hits);

    this.endStandings.innerHTML = summary.standings
      .map(
        (row, idx) => `
        <tr class="${row.isPlayer ? 'highlight-row' : ''}">
          <td>#${idx + 1}</td>
          <td>${escapeHtml(row.name)}</td>
          <td>${row.eliminations}</td>
          <td>${row.score}</td>
        </tr>`
      )
      .join('');

    if (Array.isArray(summary.highScores)) {
      this.highScores = summary.highScores;
    }
    this._renderHighScoreRows();
  }

  _renderHighScoreRows() {
    if (!this.highScoresList) return;
    if (!this.highScores || this.highScores.length === 0) {
      this.highScoresList.innerHTML = '<li class="empty-score">No recorded matches yet.</li>';
      return;
    }
    this.highScoresList.innerHTML = this.highScores
      .slice(0, 5)
      .map(
        (s, idx) =>
          `<li><span>#${idx + 1} ${escapeHtml(s.player_name)}</span><strong>${s.score} pts (${s.eliminations} KO)</strong></li>`
      )
      .join('');
  }

  _renderSkeleton() {
    const carCardsHtml = CAR_CATALOG.map(
      (car, idx) => `
        <button type="button" class="car-card ${idx === 0 ? 'selected' : ''}" data-car-id="${car.id}">
          <div class="car-card-title">${escapeHtml(car.name)}</div>
          <div class="car-card-sub">${escapeHtml(car.tagline)}</div>
          <div class="car-stats">
            <div><span>SPD</span><div class="stat-track"><div style="width:${car.uiBars.speed}%"></div></div></div>
            <div><span>ARM</span><div class="stat-track"><div style="width:${car.uiBars.armor}%"></div></div></div>
            <div><span>HDL</span><div class="stat-track"><div style="width:${car.uiBars.handling}%"></div></div></div>
          </div>
        </button>
      `
    ).join('');

    const swatchesHtml = PAINT_COLORS.map(
      (paint, idx) => `
        <button
          type="button"
          class="paint-swatch ${idx === 0 ? 'selected' : ''}"
          data-color-hex="${paint.hex}"
          title="${escapeHtml(paint.label)}"
          style="background:${paint.css}"
        ></button>
      `
    ).join('');

    this.container.innerHTML = `
      <!-- MAIN MENU -->
      <div id="menu-screen" class="overlay-screen interactive">
        <div class="cartoon-card menu-card">
          <div class="logo-badge">SMASH CARS</div>
          <h1 class="game-title">ARENA <span class="version-pill">v2.0</span></h1>
          <p class="menu-tagline">New Cars &amp; Stadium Edition — 1 vs 4 AI Brawl</p>

          <div class="name-row">
            <label for="player-name-input">Driver Name</label>
            <input id="player-name-input" type="text" maxlength="16" value="Racer" />
          </div>

          <div class="garage-section">
            <div class="garage-header">
              <span>Select Vehicle</span>
              <div class="paint-row" id="paint-swatches">${swatchesHtml}</div>
            </div>
            <div class="car-grid" id="car-grid">${carCardsHtml}</div>
          </div>

          <div class="menu-actions">
            <button id="btn-play" class="btn-cartoon btn-play">PLAY NOW</button>
            <div class="menu-sub-buttons">
              <button id="btn-open-instructions" class="btn-cartoon btn-secondary">Controls</button>
              <button id="btn-open-settings" class="btn-cartoon btn-secondary">Settings</button>
              <button id="btn-open-credits" class="btn-cartoon btn-secondary">Credits</button>
            </div>
          </div>

          <div class="status-row">
            <span id="backend-status-badge" class="status-pill offline">Offline Mode (Local Saves)</span>
          </div>
        </div>
      </div>

      <!-- INSTRUCTIONS MODAL -->
      <div id="instructions-modal" class="overlay-screen interactive hidden">
        <div class="cartoon-card modal-card">
          <h2>How to Play</h2>
          <div class="controls-grid">
            <div><kbd>W</kbd> / <kbd>↑</kbd></div><div>Accelerate</div>
            <div><kbd>S</kbd> / <kbd>↓</kbd></div><div>Reverse</div>
            <div><kbd>A</kbd> / <kbd>←</kbd></div><div>Turn Left</div>
            <div><kbd>D</kbd> / <kbd>→</kbd></div><div>Turn Right</div>
            <div><kbd>Space</kbd></div><div>Brake</div>
            <div><kbd>Shift</kbd></div><div>Nitro Speed Boost</div>
            <div><kbd>Mouse</kbd></div><div>Aim Weapon Turret</div>
            <div><kbd>Left Click</kbd></div><div>Fire Weapon</div>
            <div><kbd>Esc</kbd></div><div>Pause Game</div>
          </div>
          <p class="modal-tip">
            Collect glowing mystery crates for <strong>Rockets</strong> and <strong>Bombs</strong>, and grab
            arena power-ups for <strong>Shields</strong>, <strong>Repair Kits</strong>, <strong>Turbo</strong>,
            and <strong>Weapon Overdrive</strong>! Outscore all 4 AI karts in 3 minutes to win.
          </p>
          <button id="btn-close-instructions" class="btn-cartoon">Got It!</button>
        </div>
      </div>

      <!-- SETTINGS MODAL -->
      <div id="settings-modal" class="overlay-screen interactive hidden">
        <div class="cartoon-card modal-card">
          <h2>Settings</h2>
          <div class="settings-list">
            <label class="setting-item">
              <span>Sound Effects</span>
              <input id="set-sound" type="checkbox" checked />
            </label>
            <label class="setting-item">
              <span>Master Volume</span>
              <input id="set-volume" type="range" min="0" max="1" step="0.05" value="0.65" />
            </label>
            <label class="setting-item">
              <span>Shadow Quality</span>
              <select id="set-shadows">
                <option value="medium" selected>Medium (Recommended)</option>
                <option value="high">High</option>
                <option value="off">Off (Max FPS)</option>
              </select>
            </label>
            <label class="setting-item">
              <span>Arena Theme</span>
              <select id="set-theme">
                <option value="day" selected>Sunny Stadium</option>
                <option value="night">Neon Night</option>
              </select>
            </label>
            <label class="setting-item">
              <span>Pointer Lock Aim</span>
              <input id="set-pointer-lock" type="checkbox" />
            </label>
          </div>
          <button id="btn-close-settings" class="btn-cartoon">Save & Close</button>
        </div>
      </div>

      <!-- CREDITS MODAL -->
      <div id="credits-modal" class="overlay-screen interactive hidden">
        <div class="cartoon-card modal-card">
          <h2>Credits & Tech Stack</h2>
          <p class="modal-tip">
            <strong>Smash Cars Arena</strong><br/>
            3D WebGL 2 Engine: Three.js + Vite + ES Modules<br/>
            3D Assets: Low-Poly GLB + Blender Pipeline<br/>
            Optional Score API: Python 3.13 + FastAPI + SQLite<br/>
            Cloud Stack: AWS EC2 Ubuntu 24.04 · Nginx · Terraform · GitHub Actions
          </p>
          <button id="btn-close-credits" class="btn-cartoon">Close</button>
        </div>
      </div>

      <!-- IN-GAME HUD -->
      <div id="hud-layer" class="hidden">
        <div class="hud-top-left">
          <div class="hud-panel">
            <div class="bar-label"><span>HEALTH</span><span id="hud-hp-text">100 / 100</span></div>
            <div class="hud-bar"><div id="hud-hp-fill" class="hud-bar-fill hp"></div></div>
            <div class="bar-label boost-label"><span>NITRO (SHIFT)</span></div>
            <div class="hud-bar slim"><div id="hud-boost-fill" class="hud-bar-fill boost"></div></div>
            <div id="hud-powerups" class="powerup-row"></div>
          </div>
        </div>

        <div class="hud-top-center">
          <div class="timer-pill">
            <span id="hud-timer">03:00</span>
          </div>
        </div>

        <div class="hud-top-right">
          <div class="hud-panel score-panel">
            <div class="score-row">
              <div><small>SCORE</small><strong id="hud-score">0</strong></div>
              <div><small>KOs</small><strong id="hud-elims">0</strong></div>
              <button id="btn-hud-pause" class="btn-mini interactive" title="Pause (Esc)">❚❚</button>
            </div>
            <div id="enemy-indicators" class="enemy-list"></div>
          </div>
        </div>

        <div class="hud-bottom-left">
          <div class="weapon-card">
            <img id="hud-weapon-icon" src="./icons/blaster.svg" alt="Weapon" />
            <div>
              <div id="hud-weapon-name" class="weapon-name">Turbo Blaster</div>
              <div id="hud-weapon-ammo" class="weapon-ammo">AMMO: ∞</div>
            </div>
          </div>
        </div>

        <div id="kill-feed" class="hud-bottom-right"></div>

        <div id="countdown-overlay" class="countdown-overlay hidden">
          <span id="countdown-text">3</span>
        </div>
      </div>

      <!-- PAUSE MENU -->
      <div id="pause-screen" class="overlay-screen interactive hidden">
        <div class="cartoon-card pause-card">
          <h2>PAUSED</h2>
          <div class="pause-actions">
            <button id="btn-resume" class="btn-cartoon btn-play">Resume</button>
            <button id="btn-restart" class="btn-cartoon">Restart Match</button>
            <button id="btn-pause-menu" class="btn-cartoon btn-danger">Main Menu</button>
          </div>
        </div>
      </div>

      <!-- END SCREEN -->
      <div id="end-screen" class="overlay-screen interactive hidden">
        <div class="cartoon-card end-card">
          <h2 id="end-title" class="end-title win">VICTORY!</h2>
          <p id="end-subtitle" class="end-subtitle"></p>
          <div class="end-stats-grid">
            <div><small>Final Score</small><strong id="end-score">0</strong></div>
            <div><small>Eliminations</small><strong id="end-elims">0</strong></div>
            <div><small>Hits Landed</small><strong id="end-hits">0</strong></div>
          </div>
          <table class="standings-table">
            <thead><tr><th>Rank</th><th>Driver</th><th>KOs</th><th>Score</th></tr></thead>
            <tbody id="end-standings"></tbody>
          </table>
          <div class="high-scores-box">
            <h4>Top Arena Records</h4>
            <ul id="high-scores-list"></ul>
          </div>
          <div class="end-actions">
            <button id="btn-play-again" class="btn-cartoon btn-play">Play Again</button>
            <button id="btn-end-menu" class="btn-cartoon btn-secondary">Main Menu</button>
          </div>
        </div>
      </div>
    `;

    this.menuScreen = this.container.querySelector('#menu-screen');
    this.pauseScreen = this.container.querySelector('#pause-screen');
    this.endScreen = this.container.querySelector('#end-screen');
    this.hudLayer = this.container.querySelector('#hud-layer');

    this.instructionsModal = this.container.querySelector('#instructions-modal');
    this.settingsModal = this.container.querySelector('#settings-modal');
    this.creditsModal = this.container.querySelector('#credits-modal');

    this.hpFill = this.container.querySelector('#hud-hp-fill');
    this.hpText = this.container.querySelector('#hud-hp-text');
    this.boostFill = this.container.querySelector('#hud-boost-fill');
    this.powerupBar = this.container.querySelector('#hud-powerups');
    this.timerValue = this.container.querySelector('#hud-timer');
    this.scoreValue = this.container.querySelector('#hud-score');
    this.elimsValue = this.container.querySelector('#hud-elims');
    this.enemyIndicators = this.container.querySelector('#enemy-indicators');
    this.weaponIcon = this.container.querySelector('#hud-weapon-icon');
    this.weaponName = this.container.querySelector('#hud-weapon-name');
    this.weaponAmmo = this.container.querySelector('#hud-weapon-ammo');
    this.countdownOverlay = this.container.querySelector('#countdown-overlay');
    this.countdownText = this.container.querySelector('#countdown-text');

    this.endTitle = this.container.querySelector('#end-title');
    this.endSubtitle = this.container.querySelector('#end-subtitle');
    this.endScore = this.container.querySelector('#end-score');
    this.endElims = this.container.querySelector('#end-elims');
    this.endHits = this.container.querySelector('#end-hits');
    this.endStandings = this.container.querySelector('#end-standings');
    this.highScoresList = this.container.querySelector('#high-scores-list');
  }

  _bindEvents() {
    const nameInput = this.container.querySelector('#player-name-input');
    const getPlayerName = () => {
      const cleaned = (nameInput?.value || 'Racer').trim();
      this.settings.playerName = cleaned || 'Racer';
      return this.settings.playerName;
    };

    this.container.querySelector('#btn-play').addEventListener('click', () => {
      this.handlers.onPlay(getPlayerName(), this.selectedCarId, this.selectedColorHex);
    });

    const carButtons = this.container.querySelectorAll('.car-card');
    carButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedCarId = btn.dataset.carId || CAR_CATALOG[0].id;
        carButtons.forEach((b) => b.classList.toggle('selected', b === btn));
        this.handlers.onLoadoutChange?.(this.selectedCarId, this.selectedColorHex);
      });
    });

    const swatchButtons = this.container.querySelectorAll('.paint-swatch');
    swatchButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedColorHex = Number(btn.dataset.colorHex) || PAINT_COLORS[0].hex;
        swatchButtons.forEach((b) => b.classList.toggle('selected', b === btn));
        this.handlers.onLoadoutChange?.(this.selectedCarId, this.selectedColorHex);
      });
    });
    this.container.querySelector('#btn-resume').addEventListener('click', () => {
      this.handlers.onResume();
    });
    this.container.querySelector('#btn-restart').addEventListener('click', () => {
      this.handlers.onRestart();
    });
    this.container.querySelector('#btn-pause-menu').addEventListener('click', () => {
      this.handlers.onMainMenu();
    });
    this.container.querySelector('#btn-hud-pause').addEventListener('click', () => {
      this.handlers.onPauseButton();
    });
    this.container.querySelector('#btn-play-again').addEventListener('click', () => {
      this.handlers.onRestart();
    });
    this.container.querySelector('#btn-end-menu').addEventListener('click', () => {
      this.handlers.onMainMenu();
    });

    // Modals
    this.container.querySelector('#btn-open-instructions').addEventListener('click', () => {
      this.instructionsModal.classList.remove('hidden');
    });
    this.container.querySelector('#btn-close-instructions').addEventListener('click', () => {
      this.instructionsModal.classList.add('hidden');
    });

    this.container.querySelector('#btn-open-settings').addEventListener('click', () => {
      this.settingsModal.classList.remove('hidden');
    });
    this.container.querySelector('#btn-close-settings').addEventListener('click', () => {
      this.settingsModal.classList.add('hidden');
    });

    this.container.querySelector('#btn-open-credits').addEventListener('click', () => {
      this.creditsModal.classList.remove('hidden');
    });
    this.container.querySelector('#btn-close-credits').addEventListener('click', () => {
      this.creditsModal.classList.add('hidden');
    });

    // Settings inputs
    const soundCheck = this.container.querySelector('#set-sound');
    const volumeRange = this.container.querySelector('#set-volume');
    const shadowSelect = this.container.querySelector('#set-shadows');
    const themeSelect = this.container.querySelector('#set-theme');
    const pointerLockCheck = this.container.querySelector('#set-pointer-lock');

    const emitSettings = () => {
      this.settings.soundEnabled = soundCheck.checked;
      this.settings.volume = parseFloat(volumeRange.value);
      this.settings.shadowQuality = shadowSelect.value;
      this.settings.arenaTheme = themeSelect.value;
      this.settings.pointerLock = pointerLockCheck.checked;
      this.handlers.onSettingsChange({ ...this.settings });
    };

    soundCheck.addEventListener('change', emitSettings);
    volumeRange.addEventListener('input', emitSettings);
    shadowSelect.addEventListener('change', emitSettings);
    themeSelect.addEventListener('change', emitSettings);
    pointerLockCheck.addEventListener('change', emitSettings);
  }
}
