const STORAGE_KEY = 'smash_cars_arena_scores_v1';

export const SCORE_RULES = Object.freeze({
  hit: 25,
  elimination: 150,
  streakBonus: 50,
  objectivePickup: 20,
});

/**
 * Tracks scores, hits, eliminations, objectives, streaks, and local high-score persistence.
 */
export class ScoreTracker {
  constructor() {
    this.participants = new Map();
  }

  /**
   * Initializes scoreboard entries for the player and all AI opponents.
   * @param {Array<{ id: string, name: string, isPlayer?: boolean }>} karts
   */
  reset(karts) {
    this.participants.clear();
    for (const kart of karts) {
      this.participants.set(kart.id, {
        id: kart.id,
        name: kart.name,
        isPlayer: Boolean(kart.isPlayer),
        score: 0,
        eliminations: 0,
        deaths: 0,
        hits: 0,
        objectives: 0,
        streak: 0,
        bestStreak: 0,
      });
    }
  }

  recordHit(attackerId) {
    const entry = this.participants.get(attackerId);
    if (!entry) return;
    entry.hits += 1;
    entry.score += SCORE_RULES.hit;
  }

  recordElimination(attackerId, victimId) {
    const victim = this.participants.get(victimId);
    if (victim) {
      victim.deaths += 1;
      victim.streak = 0;
    }

    if (attackerId && attackerId !== victimId) {
      const attacker = this.participants.get(attackerId);
      if (attacker) {
        attacker.eliminations += 1;
        attacker.streak += 1;
        attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
        const bonus = attacker.streak >= 2 ? SCORE_RULES.streakBonus : 0;
        attacker.score += SCORE_RULES.elimination + bonus;
      }
    }
  }

  recordObjective(kartId) {
    const entry = this.participants.get(kartId);
    if (!entry) return;
    entry.objectives += 1;
    entry.score += SCORE_RULES.objectivePickup;
  }

  getPlayerStats() {
    return (
      this.participants.get('player') || {
        id: 'player',
        name: 'You',
        isPlayer: true,
        score: 0,
        eliminations: 0,
        deaths: 0,
        hits: 0,
        objectives: 0,
        streak: 0,
        bestStreak: 0,
      }
    );
  }

  /**
   * Returns all combatants sorted by score descending, then eliminations, then fewer deaths.
   */
  getStandings() {
    return Array.from(this.participants.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.eliminations !== a.eliminations) return b.eliminations - a.eliminations;
      return a.deaths - b.deaths;
    });
  }

  isPlayerWinner() {
    const standings = this.getStandings();
    return standings.length > 0 && standings[0].id === 'player';
  }

  saveLocalScore(playerName = 'Player') {
    const stats = this.getPlayerStats();
    const record = {
      player_name: playerName,
      score: stats.score,
      eliminations: stats.eliminations,
      victory: this.isPlayerWinner(),
      created_at: new Date().toISOString(),
    };

    try {
      if (typeof localStorage !== 'undefined') {
        const list = this.getLocalHighScores();
        list.push(record);
        list.sort((a, b) => b.score - a.score);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 10)));
      }
    } catch {
      // Ignore storage quota or restricted-mode errors
    }

    return record;
  }

  getLocalHighScores() {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
