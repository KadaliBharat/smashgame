export const MATCH_STATES = Object.freeze({
  MENU: 'MENU',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  VICTORY: 'VICTORY',
  DEFEAT: 'DEFEAT',
});

export const COUNTDOWN_SECONDS = 3;
export const MATCH_DURATION_SECONDS = 180; // 3-minute match

/**
 * Pure finite-state match manager controlling countdown, 3-minute timer,
 * pause/resume transitions, winner calculation, and match restart.
 */
export class GameManager {
  /**
   * @param {{ countdownSeconds?: number, matchDurationSeconds?: number }} [options]
   */
  constructor(options = {}) {
    this.countdownDuration = options.countdownSeconds ?? COUNTDOWN_SECONDS;
    this.matchDuration = options.matchDurationSeconds ?? MATCH_DURATION_SECONDS;

    this.state = MATCH_STATES.MENU;
    this.countdownTimer = this.countdownDuration;
    this.matchTimer = this.matchDuration;
    this.lastCountdownCeil = this.countdownDuration;
  }

  startMatch() {
    this.state = MATCH_STATES.COUNTDOWN;
    this.countdownTimer = this.countdownDuration;
    this.matchTimer = this.matchDuration;
    this.lastCountdownCeil = Math.ceil(this.countdownDuration);
  }

  returnToMenu() {
    this.state = MATCH_STATES.MENU;
    this.countdownTimer = this.countdownDuration;
    this.matchTimer = this.matchDuration;
  }

  togglePause() {
    if (this.state === MATCH_STATES.PLAYING) {
      this.state = MATCH_STATES.PAUSED;
      return true;
    }
    if (this.state === MATCH_STATES.PAUSED) {
      this.state = MATCH_STATES.PLAYING;
      return true;
    }
    return false;
  }

  /**
   * Advances countdown and match timer.
   * @param {number} dt
   * @param {() => boolean} isPlayerWinnerFn
   * @returns {{ countdownTick: number | null, matchStarted: boolean, matchEnded: boolean }}
   */
  update(dt, isPlayerWinnerFn) {
    let countdownTick = null;
    let matchStarted = false;
    let matchEnded = false;

    if (this.state === MATCH_STATES.COUNTDOWN) {
      this.countdownTimer -= dt;
      const currentCeil = Math.ceil(this.countdownTimer);
      if (currentCeil < this.lastCountdownCeil && currentCeil >= 1) {
        countdownTick = currentCeil;
        this.lastCountdownCeil = currentCeil;
      }
      if (this.countdownTimer <= 0) {
        this.countdownTimer = 0;
        this.state = MATCH_STATES.PLAYING;
        matchStarted = true;
      }
    } else if (this.state === MATCH_STATES.PLAYING) {
      this.matchTimer = Math.max(0, this.matchTimer - dt);
      if (this.matchTimer <= 0) {
        const won = typeof isPlayerWinnerFn === 'function' ? Boolean(isPlayerWinnerFn()) : false;
        this.state = won ? MATCH_STATES.VICTORY : MATCH_STATES.DEFEAT;
        matchEnded = true;
      }
    }

    return { countdownTick, matchStarted, matchEnded };
  }

  getFormattedTimer() {
    const totalSeconds = Math.ceil(this.matchTimer);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
}
