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
    const { playerId } = await params;
    if (!isValidObjectId(playerId)) throw new ApiError(404, "Player not found.");
    await connect();
    const player = await Player.findOne({
      _id: playerId,
      status: "verified",
      duplicateReviewStatus: { $ne: "flagged" },
    })
      .select("_id tournamentId teamId fullName photoUrl jerseyNumber playingPosition nationality biography dateOfBirth")
      .lean();
    if (!player) throw new ApiError(404, "Player not found.");
    const [team, tournament] = await Promise.all([
      Team.findOne({ _id: player.teamId, status: "approved" })
        .select("_id teamName logoUrl county")
        .lean(),
      findPublicTournament(player.tournamentId),
    ]);
    if (!team || !tournament) throw new ApiError(404, "Player not found.");
    const goals = await getPublicGoalCounts(tournament._id, [player._id]);

    return NextResponse.json(
      {
        player: {
          id: String(player._id),
          fullName: player.fullName,
          photoUrl: player.photoUrl || "",
          jerseyNumber: player.jerseyNumber,
          playingPosition: player.playingPosition || "",
          goals: goals.get(String(player._id)) || 0,
          nationality: player.nationality || "",
          biography: player.biography || "",
          age: ageAtDate(player.dateOfBirth, tournament.startDate || new Date()),
        },
        team: {
          id: String(team._id),
          name: team.teamName,
          logoUrl: team.logoUrl || "",
          county: team.county,
        },
        tournament: serializePublicTournament(tournament),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
