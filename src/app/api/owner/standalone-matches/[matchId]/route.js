import { NextResponse } from "next/server";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requireRole } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { adjustStandaloneScore, parseCardType, parseGoalMinute, standaloneGoalTeam, standaloneStatus, validateStandaloneSubstitutions } from "@/app/lib/standalone-matches.mjs";
import { parseMatchInput } from "@/app/lib/standalone-match-input";
import { assertSquadEditable, parseStandaloneSquad } from "@/app/lib/standalone-squad.mjs";
import { writeAuditLog } from "@/app/lib/audit";

async function loadTeam(match, teamId) {
  if (!isValidObjectId(teamId) ||
      ![String(match.homeTeamId), String(match.awayTeamId)].includes(String(teamId).toLowerCase())) {
    throw new ApiError(400, "Select a team playing this match.");
  }
  const team = await StandaloneTeam.findById(teamId).select("players").lean();
  if (!team) throw new ApiError(400, "Team not found.");
  return team;
}

async function goalData(match, body) {
  const team = await loadTeam(match, body.teamId);
  const type = body.type || "goal";
  if (!["goal", "penalty_goal", "own_goal"].includes(type)) throw new ApiError(400, "Choose a valid goal type.");
  const scorer = team.players.find((player) => String(player._id) === String(body.scorerId).toLowerCase());
  const assist = body.assistId ? team.players.find((player) => String(player._id) === String(body.assistId).toLowerCase()) : null;
  if (!scorer || (body.assistId && !assist) || (assist && (type !== "goal" || String(assist._id) === String(scorer._id)))) {
    throw new ApiError(400, "Choose a scorer and an optional different assistant from that team.");
  }
  return {
    teamId: team._id,
    type,
    scorerId: scorer._id,
    scorerName: `${scorer.firstName} ${scorer.lastName}`,
    assistId: assist?._id || null,
    assistName: assist ? `${assist.firstName} ${assist.lastName}` : "",
    minute: parseGoalMinute(body.minute),
  };
}

function substitutionData(match, body) {
  const teamId = String(body.teamId || "").toLowerCase();
  const squad = teamId === String(match.homeTeamId) ? match.homeSquad
    : teamId === String(match.awayTeamId) ? match.awaySquad : null;
  if (!squad) throw new ApiError(400, "Choose a match team with a selected squad.");
  const incoming = squad.bench.find((player) => String(player.playerId) === String(body.playerId).toLowerCase());
  const outgoing = [...squad.starters, ...squad.bench].find((player) => String(player.playerId) === String(body.relatedPlayerId).toLowerCase());
  if (!incoming || !outgoing) throw new ApiError(400, "Choose players from the selected match squad.");
  return {
    teamId,
    playerId: incoming.playerId,
    playerName: incoming.name,
    relatedPlayerId: outgoing.playerId,
    relatedPlayerName: outgoing.name,
    minute: parseGoalMinute(body.minute),
  };
}

function assertSubstitutionsValid(match, substitutions) {
  for (const [teamId, squad] of [[match.homeTeamId, match.homeSquad], [match.awayTeamId, match.awaySquad]]) {
    const teamEvents = substitutions.filter((event) => String(event.teamId) === String(teamId));
    if (teamEvents.length) validateStandaloneSubstitutions(squad, teamEvents);
  }
}

async function cardData(match, body) {
  const type = parseCardType(body.type);
  const minute = parseGoalMinute(body.minute);
  const team = await loadTeam(match, body.teamId);
  const player = team.players.find((item) => String(item._id) === String(body.playerId).toLowerCase());
  if (!player) throw new ApiError(400, "Choose a player from that team.");
  return { teamId: team._id, playerId: player._id, playerName: `${player.firstName} ${player.lastName}`, type, minute };
}

export async function PATCH(request, { params }) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide match details.");
    await connect();
    const match = await StandaloneMatch.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    const status = standaloneStatus(match);

    if (body.action === "edit") {
      if (match.completedAt) throw new ApiError(409, "Completed matches cannot be rescheduled.");
      const data = parseMatchInput(body);
      const changingTeams = String(match.homeTeamId) !== String(data.homeTeamId).toLowerCase() ||
        String(match.awayTeamId) !== String(data.awayTeamId).toLowerCase();
      if (changingTeams && status !== "scheduled") throw new ApiError(409, "Teams cannot be changed after kickoff.");
      if ((match.homeScore || match.awayScore || match.cards.length || match.substitutions.length) && data.kickoffAt > new Date()) {
        throw new ApiError(409, "A match with recorded scores or cards cannot be moved to a future kickoff.");
      }
      const teams = await StandaloneTeam.find({ _id: { $in: [data.homeTeamId, data.awayTeamId] }, deletedAt: null }).select("county subCounty").lean();
      if (teams.length !== 2) throw new ApiError(400, "Both teams must be registered.");
      const home = teams.find((team) => String(team._id) === String(data.homeTeamId).toLowerCase());
      if (String(match.homeTeamId) !== String(data.homeTeamId).toLowerCase()) match.homeSquad = null;
      if (String(match.awayTeamId) !== String(data.awayTeamId).toLowerCase()) match.awaySquad = null;
      match.set({ ...data, county: home.county, subCounty: home.subCounty });
    } else if (body.action === "set_squads") {
      assertSquadEditable(match);
      const teams = await StandaloneTeam.find({
        _id: { $in: [match.homeTeamId, match.awayTeamId] },
        deletedAt: null,
      }).select("teamName players").lean();
      const home = teams.find((team) => String(team._id) === String(match.homeTeamId));
      const away = teams.find((team) => String(team._id) === String(match.awayTeamId));
      if (!home || !away) throw new ApiError(400, "Both match teams must be registered.");
      match.homeSquad = parseStandaloneSquad(body.homeSquad, home, match.homeSquad);
      match.awaySquad = parseStandaloneSquad(body.awaySquad, away, match.awaySquad);
    } else if (body.action === "complete") {
      if (status === "scheduled") throw new ApiError(409, "The match has not started.");
      if (match.completedAt) throw new ApiError(409, "The match is already completed.");
      match.completedAt = new Date();
    } else if (["add_goal", "edit_goal", "delete_goal"].includes(body.action)) {
      if (status === "scheduled") throw new ApiError(409, "Goals cannot be recorded before kickoff.");
      const existing = body.action === "add_goal" ? null : match.goals.id(body.goalId);
      if (body.action !== "add_goal" && !existing) throw new ApiError(404, "Goal not found.");
      if (body.action === "add_goal" && match.goals.length >= 200) throw new ApiError(400, "A match cannot have more than 200 recorded goals.");
      const data = body.action === "delete_goal" ? null : await goalData(match, body);
      if (existing) adjustStandaloneScore(match, standaloneGoalTeam(match, existing), -1);
      if (body.action === "delete_goal") {
        existing.deleteOne();
      } else {
        if (existing) existing.set(data);
        else match.goals.push(data);
        adjustStandaloneScore(match, standaloneGoalTeam(match, data), 1);
      }
    } else if (["add_card", "edit_card", "delete_card"].includes(body.action)) {
      if (status === "scheduled") throw new ApiError(409, "Cards cannot be recorded before kickoff.");
      const existing = body.action === "add_card" ? null : match.cards.id(body.cardId);
      if (body.action !== "add_card" && !existing) throw new ApiError(404, "Card not found.");
      if (body.action === "add_card" && match.cards.length >= 100) throw new ApiError(400, "A match cannot have more than 100 cards.");
      if (body.action === "delete_card") {
        existing.deleteOne();
      } else if (["add_substitution", "edit_substitution", "delete_substitution"].includes(body.action)) {
        if (status === "scheduled") throw new ApiError(409, "Substitutions cannot be recorded before kickoff.");
        if (body.action !== "add_substitution" && !isValidObjectId(body.substitutionId)) throw new ApiError(400, "Choose a valid substitution.");
        const existing = body.action === "add_substitution" ? null : match.substitutions.id(body.substitutionId);
        if (body.action !== "add_substitution" && !existing) throw new ApiError(404, "Substitution not found.");
        if (body.action === "add_substitution" && match.substitutions.length >= 80) throw new ApiError(400, "A match cannot have more than 80 substitutions.");
        const data = body.action === "delete_substitution" ? null : substitutionData(match, body);
        const next = match.substitutions.flatMap((item) =>
          existing && item._id.equals(existing._id) ? (data ? [data] : []) : [item.toObject()]
        );
        if (!existing && data) next.push(data);
        assertSubstitutionsValid(match, next);
        if (body.action === "delete_substitution") existing.deleteOne();
        else if (existing) existing.set(data);
        else match.substitutions.push(data);
      } else {
        const data = await cardData(match, body);
        if (existing) existing.set(data);
        else match.cards.push(data);
      }
    } else {
      throw new ApiError(400, "Choose a valid match action.");
    }
    if (body.action === "set_squads") assertSquadEditable(match);
    await match.save();
    await writeAuditLog({ actorId: actor._id, actorRole: actor.role, action: `standalone_match.${body.action}`, resourceType: "standalone_match", resourceId: matchId });
    return NextResponse.json({ match });
  } catch (error) {
    if (error?.name === "VersionError") return apiErrorResponse(new ApiError(409, "The match changed. Refresh and try again."));
    return apiErrorResponse(error);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await StandaloneMatch.findOneAndDelete({
      _id: matchId, completedAt: null, kickoffAt: { $gt: new Date() },
      homeScore: 0, awayScore: 0, "goals.0": { $exists: false }, "cards.0": { $exists: false }, "substitutions.0": { $exists: false },
    });
    if (!match) throw new ApiError(409, "Only scheduled matches without scores or goals can be deleted.");
    await writeAuditLog({ actorId: actor._id, actorRole: actor.role, action: "standalone_match.deleted", resourceType: "standalone_match", resourceId: matchId });
    return NextResponse.json({ message: "Match deleted." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
