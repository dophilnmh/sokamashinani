import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { assertYouTubeSubmitAccess, broadcasterStillAuthorized, PUBLIC_TOURNAMENT, verifyYouTubeVideo } from "@/app/lib/youtube-broadcast";
import { writeAuditLog } from "@/app/lib/audit";
import { parseYouTubeVideoId } from "@/app/lib/youtube";
import { parseFacebookVideoUrl } from "@/app/lib/facebook-live.mjs";
import { canReportFacebookStatus } from "@/app/lib/youtube-broadcast-rules.mjs";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";
import StandaloneMatch from "@/app/models/StandaloneMatch";

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide a broadcast action.");
    if (!["approve", "reject", "publish", "unpublish", "remove", "refresh", "edit", "end", "status"].includes(body.action)) throw new ApiError(400, "Choose a valid broadcast action.");
    const broadcast = await YouTubeBroadcast.findOne({ _id: broadcastId, removedAt: null });
    if (!broadcast) throw new ApiError(404, "Broadcast not found.");
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
    } else {
      if (body.action !== "status" || !canReportFacebookStatus(user.role, user._id, broadcast)) {
        throw new ApiError(403, "Only the system owner can manage broadcasts.");
      }
      const tournament = await Tournament.findById(broadcast.tournamentId);
      if (!tournament) throw new ApiError(404, "Tournament not found.");
      await assertYouTubeSubmitAccess(user, tournament);
    }
    if (body.action === "status") {
      if (broadcast.provider !== "facebook" || !["upcoming", "live", "ended", "unavailable"].includes(body.availability)) {
        throw new ApiError(400, "Choose a Facebook broadcast status.");
      }
      if (broadcast.contentKind === "replay" && !["ended", "unavailable"].includes(body.availability)) throw new ApiError(400, "A replay must be ended or unavailable.");
      broadcast.availability = body.availability;
    }
    if (["approve", "publish"].includes(body.action)) {
      if (broadcast.standaloneMatchId) {
        if (broadcast.submittedRole !== USER_ROLES.SYSTEM_OWNER ||
            !await StandaloneMatch.exists({ _id: broadcast.standaloneMatchId })) {
          throw new ApiError(409, "The standalone match or broadcaster is no longer authorized.");
        }
      } else {
        const [tournament, match, authorized] = await Promise.all([
          Tournament.exists({ _id: broadcast.tournamentId, ...(broadcast.submittedRole === USER_ROLES.SPORTS_MEDIA ? PUBLIC_TOURNAMENT : {}) }),
          Match.exists({ _id: broadcast.matchId, tournamentId: broadcast.tournamentId, ...(broadcast.submittedRole === USER_ROLES.SPORTS_MEDIA ? { published: true } : {}) }),
          broadcasterStillAuthorized(broadcast),
        ]);
        if (!tournament || !match || !authorized) throw new ApiError(409, "The match, tournament or broadcaster is no longer authorized.");
      }
      if (broadcast.provider !== "facebook") {
        const availability = await verifyYouTubeVideo(broadcast.youtubeVideoId, { allowReplay: broadcast.contentKind === "replay" });
        if (availability === "unavailable") throw new ApiError(409, "This video is private, unavailable, not embeddable or not a verified live broadcast.");
        broadcast.availability = availability;
        broadcast.checkedAt = new Date();
      }
    }
    if (body.action === "edit") {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const broadcasterName = typeof body.broadcasterName === "string" ? body.broadcasterName.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const provider = body.provider;
      if (!title || title.length > 160 || !broadcasterName || broadcasterName.length > 160 || description.length > 3000) throw new ApiError(400, "Enter valid broadcast details.");
      if (!["youtube", "facebook"].includes(provider)) throw new ApiError(400, "Choose YouTube or Facebook.");
      const videoId = provider === "youtube" ? parseYouTubeVideoId(body.url) : null;
      const facebookUrl = provider === "facebook" ? parseFacebookVideoUrl(body.url) : null;
      if (!videoId && !facebookUrl) throw new ApiError(400, "Enter a supported HTTPS video URL for the selected provider.");
      let availability;
      if (provider === "youtube") {
        availability = await verifyYouTubeVideo(videoId, { allowReplay: broadcast.contentKind === "replay" });
        if (availability === "unavailable") throw new ApiError(422, "YouTube cannot verify this broadcast.");
      } else {
        if (!["upcoming", "live", "ended", "unavailable"].includes(body.availability)) throw new ApiError(400, "Choose a Facebook broadcast status.");
        if (broadcast.contentKind === "replay" && !["ended", "unavailable"].includes(body.availability)) throw new ApiError(400, "A replay must be ended or unavailable.");
        availability = body.availability;
      }
      broadcast.title = title;
      broadcast.broadcasterName = broadcasterName;
      broadcast.description = description;
      broadcast.provider = provider;
      broadcast.originalUrl = facebookUrl || body.url.trim();
      broadcast.youtubeVideoId = videoId || undefined;
      broadcast.availability = availability;
      broadcast.checkedAt = provider === "youtube" ? new Date() : undefined;
    }
    if (body.action === "approve") { broadcast.approvalStatus = "approved"; broadcast.reviewedBy = user._id; }
    if (body.action === "reject") { broadcast.approvalStatus = "rejected"; broadcast.published = false; broadcast.reviewedBy = user._id; }
    if (body.action === "publish") {
      if (broadcast.approvalStatus !== "approved") throw new ApiError(409, "Approve the broadcast before publishing.");
      broadcast.published = true;
      broadcast.endedAt = undefined;
    }
    if (body.action === "unpublish") broadcast.published = false;
    if (body.action === "end") { broadcast.published = false; broadcast.endedAt = new Date(); }
    if (body.action === "remove") { broadcast.published = false; broadcast.removedAt = new Date(); }
    if (body.action === "refresh") {
      if (broadcast.provider === "facebook") throw new ApiError(400, "Facebook status must be updated manually.");
      broadcast.availability = await verifyYouTubeVideo(broadcast.youtubeVideoId, { allowReplay: broadcast.contentKind === "replay" });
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
