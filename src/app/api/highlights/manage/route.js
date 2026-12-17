import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import Highlight from "@/app/models/Highlight";
import Match from "@/app/models/Match";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { USER_ROLES } from "@/app/lib/roles";
import {
  getAvailableTournaments,
  requireHighlightCreator,
  serializeHighlight,
} from "@/app/lib/highlight-workflow";

export async function GET(request) {
  try {
    const user = await requireCurrentUser();
    await requireHighlightCreator(user);
    await connect();
    const { searchParams } = new URL(request.url);
    const tournaments = await getAvailableTournaments(user);
    const tournamentId = searchParams.get("optionsFor");
    if (tournamentId) {
      if (!isValidObjectId(tournamentId)) throw new ApiError(400, "Invalid tournament.");
      const tournament = tournaments.find(({ _id }) => _id.toString() === tournamentId);
      if (!tournament) throw new ApiError(404, "Tournament not found.");
      const [matches, teams] = await Promise.all([
        Match.find({ tournamentId, published: true })
          .select("kickoffAt homeTeamId awayTeamId status")
          .populate("homeTeamId", "teamName")
          .populate("awayTeamId", "teamName")
          .sort({ kickoffAt: -1 })
          .limit(250)
          .lean(),
        Team.find({ tournamentId, status: "approved" })
          .select("teamName")
          .sort({ teamName: 1 })
          .limit(250)
          .lean(),
      ]);
      return NextResponse.json({
        matches: matches.map((match) => ({
          id: match._id,
          kickoffAt: match.kickoffAt,
          homeTeam: match.homeTeamId,
          awayTeam: match.awayTeamId,
        })),
        teams: teams.map((team) => ({ id: team._id, name: team.teamName })),
      });
    }

    const filter =
      user.role === USER_ROLES.SYSTEM_OWNER
        ? {}
        : user.role === USER_ROLES.SPORTS_MEDIA
          ? { submitterId: user._id }
          : { tournamentId: { $in: tournaments.map(({ _id }) => _id) } };
    const highlights = await Highlight.find(filter)
      .sort({ updatedAt: -1 })
      .limit(200)
      .populate("tournamentId", "name")
      .populate("teamIds", "teamName logoUrl")
      .populate({
        path: "matchId",
        select: "kickoffAt homeTeamId awayTeamId",
        populate: [
          { path: "homeTeamId", select: "teamName logoUrl" },
          { path: "awayTeamId", select: "teamName logoUrl" },
        ],
      })
      .lean();
    return NextResponse.json({
      highlights: highlights.map((highlight) =>
        serializeHighlight(highlight, { includeVideoId: true })
      ),
      tournaments: tournaments.map((tournament) => ({
        id: tournament._id,
        name: tournament.name,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
