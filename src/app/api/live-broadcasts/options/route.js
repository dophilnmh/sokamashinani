import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Match from "@/app/models/Match";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    await connect();
    let tournamentIds = [];
    if (user.role === USER_ROLES.SPORTS_MEDIA) {
      await requirePermission("media:read");
      const approved = await MediaApplication.exists({ userId: user._id, status: "approved" });
      if (!approved) throw new ApiError(403, "Your broadcaster account is not approved.");
      const authorizations = await MediaTournamentAuthorization.find({
        broadcasterId: user._id,
        revokedAt: null,
      }).select("tournamentId").lean();
      tournamentIds = authorizations.map(({ tournamentId }) => tournamentId);
    } else if (user.role === USER_ROLES.SYSTEM_OWNER) {
      tournamentIds = (await Tournament.find({
        paymentStatus: "successful",
        approvalStatus: "approved",
        status: { $in: ["approved", "active", "published"] },
      }).select("_id").lean()).map(({ _id }) => _id);
    } else {
      throw new ApiError(403, "Only approved broadcasters can schedule live streams.");
    }

    const tournaments = await Tournament.find({
      _id: { $in: tournamentIds },
      paymentStatus: "successful",
      approvalStatus: "approved",
      status: { $in: ["approved", "active", "published"] },
    }).select("name liveStreamPriceKES").sort({ name: 1 }).lean();
    const matches = await Match.find({
      tournamentId: { $in: tournaments.map(({ _id }) => _id) },
      published: true,
      status: { $in: ["scheduled", "live"] },
    })
      .select("tournamentId kickoffAt homeTeamId awayTeamId status")
      .populate("homeTeamId", "teamName")
      .populate("awayTeamId", "teamName")
      .sort({ kickoffAt: 1 })
      .limit(500)
      .lean();
    const existing = await LiveBroadcast.find({
      broadcasterId: user._id,
      status: { $in: ["scheduled", "preparing", "live"] },
    }).select("matchId").lean();
    const existingMatches = new Set(existing.map(({ matchId }) => matchId.toString()));
    return NextResponse.json({
      tournaments: tournaments.map(({ _id, name, liveStreamPriceKES }) => ({
        id: _id,
        name,
        liveStreamPriceKES: liveStreamPriceKES ?? null,
      })),
      matches: matches.map((match) => ({
        id: match._id,
        tournamentId: match.tournamentId,
        kickoffAt: match.kickoffAt,
        status: match.status,
        homeTeam: match.homeTeamId,
        awayTeam: match.awayTeamId,
        alreadyScheduled: existingMatches.has(match._id.toString()),
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
