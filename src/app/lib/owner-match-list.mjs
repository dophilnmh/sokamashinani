import { getNairobiDayRange } from "./tournament-schedule.mjs";
import { standaloneViewFilter } from "./standalone-matches.mjs";

export const OWNER_MATCH_PAGE_SIZE = 20;

export async function loadOwnerMatchView(view, { cursor, signal, fetchMatches = fetch } = {}) {
  const params = new URLSearchParams({ view });
  if (cursor) params.set("cursor", JSON.stringify(cursor));
  const response = await fetchMatches(`/api/owner/matches?${params}`, { cache: "no-store", signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Matches could not be loaded.");
  if (!Array.isArray(result.matches)) throw new Error("The matches response is invalid.");
  return result;
}

export async function loadInitialOwnerMatches(options = {}) {
  for (const view of ["today", "upcoming", "previous"]) {
    const data = await loadOwnerMatchView(view, options);
    if (data.matches.length || view === "previous") return { view, data };
  }
}

export async function refreshOwnerMatchPages(view, loadedCount, options = {}) {
  let result = await loadOwnerMatchView(view, options);
  const matches = [...result.matches];
  while (result.nextCursor && matches.length < loadedCount) {
    result = await loadOwnerMatchView(view, { ...options, cursor: result.nextCursor });
    matches.push(...result.matches);
  }
  return { ...result, matches };
}

export function mergeUpdatedOwnerMatch(match, updated) {
  return {
    ...match,
    homeTeamId: updated.homeTeamId || match.homeTeamId,
    awayTeamId: updated.awayTeamId || match.awayTeamId,
    homeScore: updated.homeScore,
    awayScore: updated.awayScore,
    status: updated.status,
    kickoffAt: updated.kickoffAt,
    venue: updated.venue,
    timeLabel: updated.timeLabel,
    clock: updated.clock,
  };
}

export function ownerMatchFilters(view, now = new Date()) {
  const { start, end } = getNairobiDayRange(now);
  if (view === "today") {
    return {
      tournament: { kickoffAt: { $gte: start, $lt: end } },
      standalone: { kickoffAt: { $gte: start, $lt: end } },
    };
  }
  if (view === "upcoming") {
    return {
      tournament: { status: { $in: ["draft", "scheduled", "postponed"] }, kickoffAt: { $gt: now } },
      standalone: { completedAt: null, kickoffAt: { $gt: now } },
    };
  }
  if (view === "previous") {
    return {
      tournament: { status: { $in: ["full_time", "completed"] } },
      standalone: standaloneViewFilter("previous", now),
    };
  }
  throw new Error("Choose upcoming, today, or previous matches.");
}

export function sortOwnerMatches(a, b) {
  const dateOrder = new Date(b.updatedAt) - new Date(a.updatedAt);
  if (dateOrder) return dateOrder;
  const aId = String(a._id);
  const bId = String(b._id);
  if (aId !== bId) return aId < bId ? 1 : -1;
  return a.kind.localeCompare(b.kind);
}

export function ownerMatchCursorFilter(cursor, kind) {
  if (!cursor) return {};
  const branches = [
    { updatedAt: { $lt: new Date(cursor.updatedAt) } },
    { updatedAt: new Date(cursor.updatedAt), _id: { $lt: cursor.id } },
  ];
  if (kind > cursor.kind) branches.push({ updatedAt: new Date(cursor.updatedAt), _id: cursor.id });
  return { $or: branches };
}
