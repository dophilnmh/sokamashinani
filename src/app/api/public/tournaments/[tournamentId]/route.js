import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import {
  findPublicTournament,
  serializePublicTournament,
} from "@/app/lib/public-tournament";
import { isValidObjectId } from "@/app/lib/authz";

export async function GET(_request, { params }) {
  try {
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await findPublicTournament(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const teams = await Team.find({ tournamentId, status: "approved" })
      .select("_id teamName logoUrl description location county")
      .sort({ teamName: 1 })
      .lean();
    const playerCounts = teams.length
      ? await Player.aggregate([
          {
            $match: {
              tournamentId: tournament._id,
              teamId: { $in: teams.map((team) => team._id) },
              status: "verified",
              duplicateReviewStatus: { $ne: "flagged" },
            },
          },
          { $group: { _id: "$teamId", count: { $sum: 1 } } },
        ])
      : [];
    const countByTeam = new Map(
      playerCounts.map(({ _id, count }) => [String(_id), count])
    );

    return NextResponse.json(
      {
        tournament: serializePublicTournament(tournament),
        teams: teams.map((team) => ({
          id: String(team._id),
          name: team.teamName,
          logoUrl: team.logoUrl || "",
          description: team.description || "",
          location: team.location,
          county: team.county,
          playerCount: countByTeam.get(String(team._id)) || 0,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
