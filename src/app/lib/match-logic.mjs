import { calculateElapsedSeconds, formatMatchTime } from "./match-clock.mjs";

const NON_PLAYING_STATUSES = new Set(["bye", "postponed", "abandoned"]);
const GOAL_EVENTS = new Set(["goal", "own_goal", "penalty_goal"]);

function playerId(value) {
  return String(value?._id || value || "");
}

export function getMatchPlayersOnPitch(lineup, events, teamId) {
  const active = new Set((lineup?.starters || []).filter(Boolean).map(playerId));
  const used = new Set();
  for (const event of events) {
    if (event.voidedAt || playerId(event.teamId) !== playerId(teamId)) continue;
    if (event.type === "substitution") {
      active.delete(playerId(event.relatedPlayerId));
      const incoming = playerId(event.playerId);
      if (incoming) {
        active.add(incoming);
        used.add(incoming);
      }
    } else if (event.type === "red_card" && event.playerId) {
      active.delete(playerId(event.playerId));
    }
  }
  return { active, used };
}

function normalizedVenue(value) {
  return String(value || "").trim().normalize("NFKC").toLowerCase();
}

function intervalFor(match, durationMinutes, bufferMinutes) {
  const start = new Date(match.kickoffAt).getTime();
  const end = start + (durationMinutes + bufferMinutes) * 60_000;
  return { start, end };
}

export function detectSchedulingConflicts(
  candidates,
  existing,
  { durationMinutes = 105, bufferMinutes = 15 } = {}
) {
  const conflicts = [];
  const allMatches = [...existing, ...candidates];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!candidate.kickoffAt || NON_PLAYING_STATUSES.has(candidate.status)) continue;
    for (const other of allMatches) {
      if (
        String(candidate._id || "") === String(other._id || "") ||
        (!candidates.includes(other) && other.status === "bye") ||
        NON_PLAYING_STATUSES.has(other.status) ||
        !other.kickoffAt
      ) {
        continue;
      }
      if (candidates.includes(other) && index >= candidates.indexOf(other)) continue;
      const firstInterval = intervalFor(candidate, durationMinutes, bufferMinutes);
      const secondInterval = intervalFor(other, durationMinutes, bufferMinutes);
      if (
        !Number.isFinite(firstInterval.start) ||
        !Number.isFinite(secondInterval.start) ||
        firstInterval.start >= secondInterval.end ||
        secondInterval.start >= firstInterval.end
      ) {
        continue;
      }
      const commonTeams = [candidate.homeTeamId, candidate.awayTeamId]
        .filter(Boolean)
        .some((teamId) =>
          [other.homeTeamId, other.awayTeamId]
            .filter(Boolean)
            .some((otherTeamId) => String(teamId) === String(otherTeamId))
        );
      const sameVenue =
        normalizedVenue(candidate.venue) &&
        normalizedVenue(candidate.venue) === normalizedVenue(other.venue);
      if (commonTeams || sameVenue) {
        conflicts.push({
          matchId: candidate._id,
          otherMatchId: other._id,
          teamConflict: commonTeams,
          venueConflict: Boolean(sameVenue),
        });
      }
    }
  }
  return conflicts;
}

export function calculateMatchScore(events, homeTeamId, awayTeamId) {
  let homeScore = 0;
  let awayScore = 0;
  for (const event of events) {
    if (event.voidedAt || !GOAL_EVENTS.has(event.type)) continue;
    if (String(event.creditedTeamId) === String(homeTeamId)) homeScore += 1;
    if (String(event.creditedTeamId) === String(awayTeamId)) awayScore += 1;
  }
  return { homeScore, awayScore };
}

export function calculatePenaltyScore(events, homeTeamId, awayTeamId) {
  let homeScore = 0;
  let awayScore = 0;
  for (const event of events) {
    if (event.voidedAt || event.type !== "penalty_scored") continue;
    if (String(event.teamId) === String(homeTeamId)) homeScore += 1;
    if (String(event.teamId) === String(awayTeamId)) awayScore += 1;
  }
  return { homeScore, awayScore };
}

export function getMatchClockSnapshot(match, now = Date.now()) {
  const elapsedSeconds = calculateElapsedSeconds(match.clock, now);
  const time = formatMatchTime(
    elapsedSeconds,
    match.clock?.period,
    match.clock?.injuryTimeMinutes
  );
  return {
    elapsedSeconds,
    minute: time.minute,
    seconds: time.seconds,
    timeLabel: time.label,
    period: match.clock?.period || "pre_match",
    running: Boolean(match.clock?.running),
    injuryTimeMinutes: match.clock?.injuryTimeMinutes || 0,
  };
}

export { GOAL_EVENTS };
