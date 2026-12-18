import { NextResponse } from "next/server";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { formationLineup, standaloneClock } from "@/app/lib/standalone-matches.mjs";

function publicTeam(team) {
  if (!team) return null;
  return {
    name: team.teamName,
    logoUrl: team.logoUrl,
    coach: team.coach,
    assistant: team.assistant,
    formation: team.formation,
    lineup: formationLineup(team.formation, team.players),
    players: team.players.map((player) => `${player.firstName} ${player.lastName}`),
  };
}

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await StandaloneMatch.findById(matchId)
      .populate("homeTeamId", "teamName logoUrl coach assistant formation players")
      .populate("awayTeamId", "teamName logoUrl coach assistant formation players")
      .lean();
    if (!match) throw new ApiError(404, "Match not found.");
    return NextResponse.json({
      match: {
        _id: match._id,
        home: publicTeam(match.homeTeamId),
        away: publicTeam(match.awayTeamId),
        county: match.county,
        subCounty: match.subCounty,
        venue: match.venue,
        kickoffAt: match.kickoffAt,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        halfMinutes: match.halfMinutes ?? 45,
        breakMinutes: match.breakMinutes ?? 15,
        firstHalfAdded: match.firstHalfAdded ?? 0,
        secondHalfAdded: match.secondHalfAdded ?? 0,
        completedAt: match.completedAt,
        goals: (match.goals || []).map((goal) => ({
          _id: goal._id,
          team: String(goal.teamId) === String(match.homeTeamId?._id) ? "home" : "away",
          scorerName: goal.scorerName,
          assistName: goal.assistName,
          minute: goal.minute,
        })),
        cards: (match.cards || []).map((card) => ({
          _id: card._id,
          team: String(card.teamId) === String(match.homeTeamId?._id) ? "home" : "away",
          playerName: card.playerName,
          type: card.type,
          minute: card.minute,
        })),
        ...standaloneClock(match),
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
