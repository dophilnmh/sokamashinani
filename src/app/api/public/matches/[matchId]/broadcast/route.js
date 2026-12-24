import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { broadcasterStillAuthorized, PUBLIC_TOURNAMENT, verifyYouTubeVideo } from "@/app/lib/youtube-broadcast";
import connect from "@/app/utils/db";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await Match.findOne({ _id: matchId, published: true }).select("tournamentId").lean();
    if (!match || !await Tournament.exists({ _id: match.tournamentId, ...PUBLIC_TOURNAMENT })) throw new ApiError(404, "Match not found.");
    const broadcasts = await YouTubeBroadcast.find({
      matchId: match._id, tournamentId: match.tournamentId, approvalStatus: "approved", published: true, removedAt: null,
    }).sort({ createdAt: -1 }).limit(10).lean();
    const available = [];
    for (const broadcast of broadcasts) {
      if (!await broadcasterStillAuthorized(broadcast)) continue;
      let availability = broadcast.availability;
      if (!broadcast.checkedAt || Date.now() - new Date(broadcast.checkedAt).getTime() >= 60_000) {
        availability = await verifyYouTubeVideo(broadcast.youtubeVideoId);
        await YouTubeBroadcast.updateOne(
          { _id: broadcast._id, approvalStatus: "approved", published: true, removedAt: null },
          { $set: { availability, checkedAt: new Date() } }
        );
      }
      if (availability === "unavailable") continue;
      available.push({ broadcast, availability });
    }
    const selected = available.find(({ availability }) => availability === "live")
      || available.find(({ availability }) => availability === "ended")
      || available.find(({ availability }) => availability === "upcoming");
    return NextResponse.json({ broadcast: selected ? {
      title: selected.broadcast.title,
      broadcasterName: selected.broadcast.broadcasterName,
      status: selected.availability,
      youtubeVideoId: selected.availability === "upcoming" ? null : selected.broadcast.youtubeVideoId,
    } : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
