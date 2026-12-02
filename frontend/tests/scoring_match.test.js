import { describe, expect, it } from 'vitest';
import { GameManager, MATCH_STATES } from '../src/gameManager.js';
import { SCORE_RULES, ScoreTracker } from '../src/scoring.js';

describe('Phase 9 Scoring & Match Manager', () => {
  it('tracks hits, eliminations, streak bonuses, and standings winner', () => {
    const tracker = new ScoreTracker();
    tracker.reset([
      { id: 'player', name: 'You', isPlayer: true },
      { id: 'enemy-1', name: 'Blaze', isPlayer: false },
    ]);

    tracker.recordHit('player');
    tracker.recordElimination('player', 'enemy-1');
    tracker.recordElimination('player', 'enemy-1');
    tracker.recordObjective('player');

    const stats = tracker.getPlayerStats();
    const expected =
      SCORE_RULES.hit +
      SCORE_RULES.elimination +
      (SCORE_RULES.elimination + SCORE_RULES.streakBonus) +
      SCORE_RULES.objectivePickup;

    expect(stats.score).toBe(expected);
    expect(stats.eliminations).toBe(2);
    expect(tracker.isPlayerWinner()).toBe(true);
  });

  it('progresses countdown -> playing -> pause -> victory/defeat -> restart', () => {
    const gm = new GameManager({ countdownSeconds: 3, matchDurationSeconds: 180 });
    expect(gm.state).toBe(MATCH_STATES.MENU);

    gm.startMatch();
    expect(gm.state).toBe(MATCH_STATES.COUNTDOWN);

    let tick = gm.update(1.5, () => true);
    expect(tick.matchStarted).toBe(false);
    tick = gm.update(1.6, () => true);
    expect(tick.matchStarted).toBe(true);
    expect(gm.state).toBe(MATCH_STATES.PLAYING);

    gm.togglePause();
    expect(gm.state).toBe(MATCH_STATES.PAUSED);
    gm.togglePause();
    expect(gm.state).toBe(MATCH_STATES.PLAYING);

    const endTick = gm.update(180, () => true);
    expect(endTick.matchEnded).toBe(true);
    expect(gm.state).toBe(MATCH_STATES.VICTORY);

    // Restart resets cleanly
    gm.startMatch();
    expect(gm.state).toBe(MATCH_STATES.COUNTDOWN);
    expect(gm.matchTimer).toBe(180);
  });
});
