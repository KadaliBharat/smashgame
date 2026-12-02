import './style.css';
import { detectWebGL2Context } from './scene.js';
import { SmashCarsGame } from './game.js';
import { UIManager } from './ui.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const loadingScreen = document.getElementById('loading-screen');
  const loadingBar = document.getElementById('loading-bar');
  const loadingPercent = document.getElementById('loading-percent');
  const loadingStatus = document.getElementById('loading-status');
  const fallbackScreen = document.getElementById('webgl-fallback');
  const uiLayer = document.getElementById('ui-layer');

  const gl2 = detectWebGL2Context(canvas);
  if (!gl2) {
    loadingScreen.classList.add('hidden');
    fallbackScreen.classList.remove('hidden');
    return;
  }

  const game = new SmashCarsGame(canvas, gl2);

  await game.init((progress, label) => {
    const pct = Math.round(progress * 100);
    loadingBar.style.width = `${pct}%`;
    loadingPercent.textContent = `${pct}%`;
    loadingStatus.textContent = label;
  });

  const ui = new UIManager(uiLayer, {
    onPlay: (playerName, carType, bodyColor) => game.startMatch(playerName, carType, bodyColor),
    onLoadoutChange: (carType, bodyColor) => game.setPlayerLoadout(carType, bodyColor),
    onResume: () => game.togglePause(),
    onRestart: () => game.restartMatch(),
    onMainMenu: () => game.returnToMainMenu(),
    onPauseButton: () => game.togglePause(),
    onSettingsChange: (settings) => game.applySettings(settings),
  });

  game.attachUI(ui);

  loadingStatus.textContent = 'Arena Ready!';
  setTimeout(() => {
    loadingScreen.classList.add('hidden');
  }, 220);

  game.start();
  window.__SMASH_CARS_GAME__ = game;
}

bootstrap().catch((err) => {
  console.error('Failed to bootstrap Smash Cars Arena:', err);
  const loadingStatus = document.getElementById('loading-status');
  if (loadingStatus) {
    loadingStatus.textContent = `Initialization error: ${err?.message || err}`;
  }
});
