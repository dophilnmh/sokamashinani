import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { PUBLIC_TOURNAMENT, publicYouTubeBroadcast } from "@/app/lib/youtube-broadcast";
import connect from "@/app/utils/db";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await Match.findOne({ _id: matchId, published: true }).select("tournamentId").lean();
    if (!match || !await Tournament.exists({ _id: match.tournamentId, ...PUBLIC_TOURNAMENT })) throw new ApiError(404, "Match not found.");
    const broadcast = await publicYouTubeBroadcast({ matchId: match._id, tournamentId: match.tournamentId });
    return NextResponse.json({ broadcast }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
