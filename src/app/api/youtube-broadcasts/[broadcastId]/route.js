import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { broadcasterStillAuthorized, PUBLIC_TOURNAMENT, verifyYouTubeVideo } from "@/app/lib/youtube-broadcast";
import { writeAuditLog } from "@/app/lib/audit";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission("media:manage");
    if (user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can review broadcasts.");
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide a broadcast action.");
    if (!["approve", "reject", "publish", "unpublish", "remove", "refresh"].includes(body.action)) throw new ApiError(400, "Choose a valid broadcast action.");
    const broadcast = await YouTubeBroadcast.findOne({ _id: broadcastId, removedAt: null });
    if (!broadcast) throw new ApiError(404, "Broadcast not found.");
    if (["approve", "publish"].includes(body.action)) {
      const [tournament, match, authorized] = await Promise.all([
        Tournament.exists({ _id: broadcast.tournamentId, ...PUBLIC_TOURNAMENT }),
        Match.exists({ _id: broadcast.matchId, tournamentId: broadcast.tournamentId, published: true }),
        broadcasterStillAuthorized(broadcast),
      ]);
      if (!tournament || !match || !authorized) throw new ApiError(409, "The match, tournament or broadcaster is no longer authorized.");
      const availability = await verifyYouTubeVideo(broadcast.youtubeVideoId);
      if (availability === "unavailable") throw new ApiError(409, "This video is private, unavailable, not embeddable or not a verified live broadcast.");
      broadcast.availability = availability;
      broadcast.checkedAt = new Date();
    }
    if (body.action === "approve") { broadcast.approvalStatus = "approved"; broadcast.reviewedBy = user._id; }
    if (body.action === "reject") { broadcast.approvalStatus = "rejected"; broadcast.published = false; broadcast.reviewedBy = user._id; }
    if (body.action === "publish") {
      if (broadcast.approvalStatus !== "approved") throw new ApiError(409, "Approve the broadcast before publishing.");
      broadcast.published = true;
    }
    if (body.action === "unpublish") broadcast.published = false;
    if (body.action === "remove") { broadcast.published = false; broadcast.removedAt = new Date(); }
    if (body.action === "refresh") {
      broadcast.availability = await verifyYouTubeVideo(broadcast.youtubeVideoId);
      broadcast.checkedAt = new Date();
    }
    if (typeof body.reason === "string") broadcast.reviewNote = body.reason.trim().slice(0, 1000);
    await broadcast.save();
    await writeAuditLog({ actorId: user._id, actorRole: user.role, action: `youtube_broadcast.${body.action}`, resourceType: "youtube_broadcast", resourceId: broadcast._id });
    return NextResponse.json({ broadcast }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
