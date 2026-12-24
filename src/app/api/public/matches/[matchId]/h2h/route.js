import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import Tournament from "@/app/models/Tournament";
import "@/app/models/Team";
import "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { standaloneViewFilter } from "@/app/lib/standalone-matches.mjs";

export async function GET(request, { params }) {
  try {
    const { matchId } = await params;
    const kind = new URL(request.url).searchParams.get("kind") || "tournament";
    if (!isValidObjectId(matchId) || !["tournament", "standalone"].includes(kind)) {
      throw new ApiError(400, "Choose a valid match.");
    }
    await connect();
    const standalone = kind === "standalone";
    const Model = standalone ? StandaloneMatch : Match;
    const match = await Model.findById(matchId).select("homeTeamId awayTeamId tournamentId published kickoffAt").lean();
    if (!match || (!standalone && !match.published)) throw new ApiError(404, "Match not found.");
    if (!standalone) {
      const tournament = await Tournament.exists({
        _id: match.tournamentId,
        paymentStatus: "successful",
        approvalStatus: "approved",
        status: { $in: ["approved", "active", "published", "completed"] },
      });
      if (!tournament) throw new ApiError(404, "Match not found.");
    }
    if (!match.awayTeamId) {
      return NextResponse.json({ matches: [] }, { headers: { "Cache-Control": "no-store" } });
    }
    const now = new Date();
    const cutoff = match.kickoffAt && match.kickoffAt < now ? match.kickoffAt : now;
    const filter = {
      _id: { $ne: match._id },
      kickoffAt: { $lt: cutoff },
      $or: [
        { homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId },
        { homeTeamId: match.awayTeamId, awayTeamId: match.homeTeamId },
      ],
    };
    if (standalone) {
      filter.$and = [standaloneViewFilter("previous", now)];
    } else {
      Object.assign(filter, {
        tournamentId: match.tournamentId,
        published: true,
        status: { $in: ["completed", "full_time"] },
      });
    }
    const matches = await Model.find(filter)
      .select("homeTeamId awayTeamId homeScore awayScore kickoffAt")
      .populate("homeTeamId", "teamName")
      .populate("awayTeamId", "teamName")
      .sort({ kickoffAt: -1, _id: -1 })
      .limit(30)
      .lean();
    return NextResponse.json({ matches }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
