import { ApiError } from "./api-error.js";

export function formationRows(formation) {
  if (typeof formation !== "string" || !/^[1-9](?:-[1-9]){1,4}$/.test(formation)) {
    throw new ApiError(400, "Enter a formation such as 4-3-3.");
  }
  const rows = formation.split("-").map(Number);
  if (rows.reduce((total, count) => total + count, 0) !== 10) {
    throw new ApiError(400, "Formation positions must add up to 10 outfield players.");
  }
  return rows;
}

export function standaloneStatus(match, now = new Date()) {
  if (match.completedAt) return "completed";
  return new Date(match.kickoffAt) <= now ? "live" : "scheduled";
}

export function standaloneClock(match, now = Date.now()) {
  const status = standaloneStatus(match, new Date(now));
  const half = match.halfMinutes ?? 45;
  const interval = match.breakMinutes ?? 15;
  const firstAdded = match.firstHalfAdded ?? 0;
  const secondAdded = match.secondHalfAdded ?? 0;
  if (status === "completed") return { status, timeLabel: "FT" };
  const elapsed = Math.floor((now - new Date(match.kickoffAt).getTime()) / 60000);
  if (elapsed < 0) return { status: "scheduled", timeLabel: "" };
  if (elapsed < half + firstAdded) {
    return { status: "live", timeLabel: elapsed < half ? `${elapsed}'` : `${half}+${elapsed - half + 1}'` };
  }
  if (elapsed < half + firstAdded + interval) return { status: "half_time", timeLabel: "HT" };
  const secondElapsed = elapsed - half - firstAdded - interval;
  if (secondElapsed < half + secondAdded) {
    return {
      status: "live",
      timeLabel: secondElapsed < half ? `${half + secondElapsed}'` : `${half * 2}+${secondElapsed - half + 1}'`,
    };
  }
  return { status: "full_time", timeLabel: "FT" };
}

export function standaloneClockWithSeconds(match, now = Date.now()) {
  const clock = standaloneClock(match, now);
  if (clock.status !== "live") return clock;
  const seconds = Math.floor((now - new Date(match.kickoffAt).getTime()) / 1000) % 60;
  return { ...clock, timeLabel: `${clock.timeLabel.replace(/'$/, "")}:${String(seconds).padStart(2, "0")}` };
}

export function parseCardType(value) {
  if (!["yellow_card", "red_card"].includes(value)) {
    throw new ApiError(400, "Choose a yellow or red card.");
  }
  return value;
}

export function parseMatchMinutes(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(400, `${label} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

export function parseGoalMinute(value) {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,2})(?:\+[1-9]\d?)?$/.test(value)) {
    throw new ApiError(400, "Enter a match minute such as 34 or 45+2.");
  }
  return value;
}

export function adjustStandaloneScore(match, teamId, difference) {
  const team = String(teamId);
  const field = String(match.homeTeamId) === team ? "homeScore"
    : String(match.awayTeamId) === team ? "awayScore" : null;
  if (!field) throw new ApiError(400, "Goal team is not playing this match.");
  match[field] = parseScore(match[field] + difference);
}

export function standaloneGoalTeam(match, goal) {
  const teamId = String(goal.teamId);
  if (![String(match.homeTeamId), String(match.awayTeamId)].includes(teamId)) {
    throw new ApiError(400, "Goal team is not playing this match.");
  }
  if (goal.type !== "own_goal") return goal.teamId;
  return teamId === String(match.homeTeamId) ? match.awayTeamId : match.homeTeamId;
}

export function validateStandaloneSubstitutions(squad, substitutions) {
  if (!squad) throw new ApiError(409, "Select a match squad before recording substitutions.");
  const active = new Set(squad.starters.map((player) => String(player.playerId)));
  const bench = new Set(squad.bench.map((player) => String(player.playerId)));
  const used = new Set();
  const ordered = substitutions.map((substitution, index) => {
    const [minute, added = "0"] = parseGoalMinute(substitution.minute).split("+");
    return { substitution, order: Number(minute) * 100 + Number(added), index };
  }).sort((a, b) => a.order - b.order || a.index - b.index);
  for (const { substitution } of ordered) {
    const incoming = String(substitution.playerId);
    const outgoing = String(substitution.relatedPlayerId);
    if (!active.has(outgoing) || !bench.has(incoming) || active.has(incoming) || used.has(incoming)) {
      throw new ApiError(409, "Substitutions must leave an active player and bring on an unused match-squad substitute. Check later substitutions before editing or deleting.");
    }
    active.delete(outgoing);
    active.add(incoming);
    used.add(incoming);
  }
}

export function standaloneViewFilter(view, now = new Date()) {
  if (view === "previous") return {
    $or: [
      { completedAt: { $ne: null } },
      {
        completedAt: null,
        $expr: {
          $lte: [
            { $add: [
              "$kickoffAt",
              { $multiply: [
                60000,
                { $add: [
                  { $multiply: [{ $ifNull: ["$halfMinutes", 45] }, 2] },
                  { $ifNull: ["$breakMinutes", 15] },
                  { $ifNull: ["$firstHalfAdded", 0] },
                  { $ifNull: ["$secondHalfAdded", 0] },
                ] },
              ] },
            ] },
            now,
          ],
        },
      },
    ],
  };
  if (view === "live") return { completedAt: null, kickoffAt: { $lte: now } };
  if (view === "fixtures") return { completedAt: null, kickoffAt: { $gt: now } };
  throw new ApiError(400, "Choose live, fixtures, or previous matches.");
}

export function requiredText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new ApiError(400, `${label} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

export function parseScore(value) {
  if (!Number.isInteger(value) || value < 0 || value > 999) {
    throw new ApiError(400, "Scores must be whole numbers between 0 and 999.");
  }
  return value;
}
