import { ApiError } from "./api-error.js";
import { standaloneStatus } from "./standalone-matches.mjs";

export function assertSquadEditable(match, now = new Date()) {
  if (standaloneStatus(match, now) !== "scheduled") {
    throw new ApiError(409, "Match squads cannot be changed after kickoff.");
  }
}

export function publicStandaloneSquad(squad) {
  if (!squad) return null;
  return {
    starters: squad.starters.map((player) => player.name),
    bench: squad.bench.map((player) => player.name),
  };
}

export function parseStandaloneSquad(selection, team, previousSquad) {
  if (!selection || typeof selection !== "object" || Array.isArray(selection) ||
      !Array.isArray(selection.starters) || !Array.isArray(selection.bench)) {
    throw new ApiError(400, "Select a starting lineup and bench for each team.");
  }
  if (selection.starters.length !== 11) {
    throw new ApiError(400, `${team.teamName} must have exactly 11 starting players.`);
  }
  if (selection.starters.length + selection.bench.length > 40) {
    throw new ApiError(400, "A match squad cannot have more than 40 players.");
  }

  const players = new Map([
    ...(previousSquad?.starters || []).map((player) => [String(player.playerId), player.name]),
    ...(previousSquad?.bench || []).map((player) => [String(player.playerId), player.name]),
    ...team.players.map((player) => [String(player._id), `${player.firstName} ${player.lastName}`]),
  ]);
  const seen = new Set();
  function resolve(ids) {
    return ids.map((value) => {
      if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
        throw new ApiError(400, `Select registered players for ${team.teamName}.`);
      }
      const id = value.toLowerCase();
      if (!players.has(id) || seen.has(id)) {
        throw new ApiError(400, `Select different players from ${team.teamName} for the lineup and bench.`);
      }
      seen.add(id);
      return { playerId: id, name: players.get(id) };
    });
  }
  return { starters: resolve(selection.starters), bench: resolve(selection.bench) };
}
