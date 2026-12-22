import { getNairobiDayRange } from "./tournament-schedule.mjs";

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
