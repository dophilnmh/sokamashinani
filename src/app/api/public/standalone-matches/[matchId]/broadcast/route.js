import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { publicYouTubeBroadcast } from "@/app/lib/youtube-broadcast";
import connect from "@/app/utils/db";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import { USER_ROLES } from "@/app/lib/roles";

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await StandaloneMatch.exists({ _id: matchId });
    if (!match) throw new ApiError(404, "Match not found.");
    const broadcast = await publicYouTubeBroadcast({ standaloneMatchId: match._id, submittedRole: USER_ROLES.SYSTEM_OWNER });
    return NextResponse.json({ broadcast }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
