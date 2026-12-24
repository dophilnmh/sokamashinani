import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import MatchEvent from "@/app/models/MatchEvent";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { calculateStandings } from "@/app/lib/standings.mjs";

export async function GET(_request, { params }) {
  try {
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findOne({
      _id: tournamentId,
      paymentStatus: "successful",
      approvalStatus: "approved",
      status: { $in: ["approved", "active", "published", "completed"] },
    }).lean();
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const [teams, matches, allEvents] = await Promise.all([
      Team.find({ tournamentId: tournament._id, status: "approved" })
        .select("_id teamName logoUrl groupCode")
        .sort({ teamName: 1 })
        .lean(),
      Match.find({ tournamentId: tournament._id, published: true })
        .populate("homeLineup.starters", "playingPosition")
        .populate("awayLineup.starters", "playingPosition")
        .lean(),
      MatchEvent.find({ tournamentId: tournament._id, voidedAt: { $exists: false } })
        .select("matchId type teamId playerId assistPlayerId voidedAt")
        .lean(),
    ]);
    const publicMatchIds = new Set(matches.map(({ _id }) => String(_id)));
    const events = allEvents.filter(({ matchId }) => publicMatchIds.has(String(matchId)));
    const result = calculateStandings(
      teams,
      matches,
      events,
      tournament.matchRules
    );
    const groups = ["group_stage", "group_knockout"].includes(tournament.competitionFormat)
      ? [...new Set(
          [
            ...teams.map(({ groupCode }) => groupCode),
            ...matches
              .filter(({ stage, groupCode }) => stage === "group_stage")
              .map(({ groupCode }) => groupCode),
          ].filter(Boolean)
        )]
          .sort()
          .map((groupCode) => {
            const groupTeams = teams.filter(({ groupCode: teamGroup }) => teamGroup === groupCode);
            const groupMatches = matches.filter(
              (match) => match.stage === "group_stage" && match.groupCode === groupCode
            );
            const group = calculateStandings(
              groupTeams.length
                ? groupTeams
                : teams.filter(({ _id }) =>
                    groupMatches.some(({ homeTeamId, awayTeamId }) =>
                      String(homeTeamId) === String(_id) ||
                      String(awayTeamId) === String(_id)
                    )
                  ),
              groupMatches,
              events.filter((event) =>
                groupMatches.some(({ _id }) => String(_id) === String(event.matchId))
              ),
              tournament.matchRules
            );
            return { groupCode, standings: group.standings };
          })
      : [];
    const playerIds = result.playerStats.map(({ playerId }) => playerId);
    const playerRecords = playerIds.length
      ? await Player.find({ _id: { $in: playerIds } }).select("fullName").lean()
      : [];
    const playerNames = new Map(
      playerRecords.map(({ _id, fullName }) => [String(_id), fullName])
    );
    return NextResponse.json({
      tournament: { _id: tournament._id, name: tournament.name },
      standings: result.standings,
      groups,
      playerStats: result.playerStats.map((stats) => ({
        ...stats,
        playerName: playerNames.get(String(stats.playerId)) || "Player",
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
