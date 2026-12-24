import { getNairobiDayRange } from "./tournament-schedule.mjs";

export const SCOREBOARD_REFRESH_INTERVAL = 2_000;

export function startScoreboardRefresh(load, {
  onError,
  visibilityTarget = document,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let stopped = false;
  let running = false;
  let refreshWhenDone = false;
  let timer;

  async function refresh() {
    if (stopped) return;
    if (running) {
      refreshWhenDone = true;
      return;
    }
    refreshWhenDone = false;
    running = true;
    try {
      await load();
    } catch (error) {
      if (!stopped) onError(error);
    } finally {
      running = false;
      if (!stopped && !visibilityTarget.hidden) {
        if (refreshWhenDone) {
          refreshWhenDone = false;
          refresh();
        } else {
          timer = setTimer(refresh, SCOREBOARD_REFRESH_INTERVAL);
        }
      }
    }
  }

  function onVisibilityChange() {
    if (visibilityTarget.hidden) {
      clearTimer(timer);
    } else {
      clearTimer(timer);
      refresh();
    }
  }

  visibilityTarget.addEventListener("visibilitychange", onVisibilityChange);
  refresh();
  return () => {
    stopped = true;
    clearTimer(timer);
    visibilityTarget.removeEventListener("visibilitychange", onVisibilityChange);
  };
}

export async function loadScoreboardMatches(view, { signal, fetchMatches = fetch, now = new Date() } = {}) {
  async function load(matchView) {
    const response = await fetchMatches(`/api/public/matches?view=${matchView}`, {
      cache: "no-store",
      signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Matches could not be loaded.");
    return result.matches || [];
  }

  const matches = await load(view);
  if (view !== "today" || matches.length) return { matches, showingUpcoming: false };

  const fixtures = await load("fixtures");
  const { end } = getNairobiDayRange(now);
  return {
    matches: fixtures.filter((match) => new Date(match.kickoffAt) >= end),
    showingUpcoming: true,
  };
}
