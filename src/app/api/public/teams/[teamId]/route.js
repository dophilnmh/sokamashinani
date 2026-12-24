import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { ageAtDate } from "@/app/lib/competition-validation.mjs";
import {
  findPublicTournament,
  serializePublicTournament,
} from "@/app/lib/public-tournament";
import { isValidObjectId } from "@/app/lib/authz";
import { getPublicGoalCounts } from "@/app/lib/public-match";

export async function GET(_request, { params }) {
  try {
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    await connect();
    const team = await Team.findOne({ _id: teamId, status: "approved" })
      .select("_id tournamentId teamName logoUrl description location county")
      .lean();
    if (!team) throw new ApiError(404, "Team not found.");
    const tournament = await findPublicTournament(team.tournamentId);
    if (!tournament) throw new ApiError(404, "Team not found.");
    const players = await Player.find({
      teamId: team._id,
      tournamentId: tournament._id,
      status: "verified",
      duplicateReviewStatus: { $ne: "flagged" },
    })
      .select("_id fullName photoUrl jerseyNumber playingPosition nationality biography dateOfBirth")
      .sort({ jerseyNumber: 1, fullName: 1 })
      .lean();
    const referenceDate = tournament.startDate || new Date();
    const goals = await getPublicGoalCounts(tournament._id, players.map(({ _id }) => _id));

    return NextResponse.json(
      {
        team: {
          id: String(team._id),
          name: team.teamName,
          logoUrl: team.logoUrl || "",
          description: team.description || "",
          location: team.location,
          county: team.county,
        },
        tournament: serializePublicTournament(tournament),
        players: players.map((player) => ({
          id: String(player._id),
          fullName: player.fullName,
          photoUrl: player.photoUrl || "",
          jerseyNumber: player.jerseyNumber,
          playingPosition: player.playingPosition || "",
          goals: goals.get(String(player._id)) || 0,
          nationality: player.nationality || "",
          biography: player.biography || "",
          age: ageAtDate(player.dateOfBirth, referenceDate),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
