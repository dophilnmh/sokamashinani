import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";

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
    })
      .select("name")
      .lean();
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const matches = await Match.find({
      tournamentId: tournament._id,
      published: true,
    })
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl")
      .sort({ kickoffAt: 1, roundNumber: 1 })
      .select("stage groupCode roundNumber homeTeamId awayTeamId winnerTeamId venue kickoffAt status homeScore awayScore clock")
      .lean();
    return NextResponse.json({
      tournament,
      matches,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
