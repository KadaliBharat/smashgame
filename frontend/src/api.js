const API_TIMEOUT_MS = 1800;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether the optional FastAPI backend is reachable.
 * Never throws; returns { available: false } when offline.
 */
export async function checkBackendHealth() {
  try {
    const res = await fetchWithTimeout('/api/health');
    if (!res.ok) return { available: false };
    const data = await res.json();
    return { available: data?.status === 'ok', data };
  } catch {
    return { available: false };
  }
}

/**
 * Submits a finished match score to the optional FastAPI backend.
 * Silently returns null if backend is unavailable.
 */
export async function submitMatchScore(payload) {
  try {
    const res = await fetchWithTimeout('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Fetches leaderboard high scores from the FastAPI backend.
 * Returns null if backend is unavailable so caller uses localStorage fallback.
 */
export async function fetchHighScores(limit = 10) {
  try {
    const res = await fetchWithTimeout(`/api/scores?limit=${encodeURIComponent(limit)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.scores) ? data.scores : null;
  } catch {
    return null;
  }
}
