import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { assertYouTubeSubmitAccess, PUBLIC_TOURNAMENT, verifyYouTubeVideo } from "@/app/lib/youtube-broadcast";
import { parseYouTubeVideoId } from "@/app/lib/youtube";
import { parseFacebookVideoUrl } from "@/app/lib/facebook-live.mjs";
import { youtubeSubmissionWorkflow } from "@/app/lib/youtube-broadcast-rules.mjs";
import { writeAuditLog } from "@/app/lib/audit";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import "@/app/models/Team";
import "@/app/models/StandaloneTeam";
import { standaloneClock } from "@/app/lib/standalone-matches.mjs";

export async function GET(request) {
  try {
    const user = await requireCurrentUser();
    const filter = {};
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
    } else if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
      filter.removedAt = null;
      await requirePermission("tournaments:manage");
      const [owned, memberships] = await Promise.all([
        Organization.find({ ownerId: user._id, status: "active" }).select("_id").lean(),
        OrganizationMembership.find({ userId: user._id, role: "organization_manager" }).select("organizationId").lean(),
      ]);
      const orgs = await Organization.find({ _id: { $in: [...owned.map(({ _id }) => _id), ...memberships.map(({ organizationId }) => organizationId)] }, status: "active" }).select("_id").lean();
      filter.organizationId = { $in: orgs.map(({ _id }) => _id) };
    } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
      filter.removedAt = null;
      await requirePermission("media:read");
      filter.submittedBy = user._id;
    } else {
      throw new ApiError(403, "You cannot access broadcast requests.");
    }
    const filterMatchId = request.nextUrl.searchParams.get("matchId");
    const filterMatchKind = request.nextUrl.searchParams.get("matchKind");
    if (filterMatchId || filterMatchKind) {
      if (user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can filter broadcasts by match.");
      if (!isValidObjectId(filterMatchId) || !["tournament", "standalone"].includes(filterMatchKind)) throw new ApiError(400, "Select a valid match.");
      filter[filterMatchKind === "standalone" ? "standaloneMatchId" : "matchId"] = filterMatchId;
    }
    const page = Math.max(1, Math.min(10000, Number.parseInt(request.nextUrl.searchParams.get("page"), 10) || 1));
    const pageSize = 50;
    const total = await YouTubeBroadcast.countDocuments(filter);
    const broadcasts = await YouTubeBroadcast.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("tournamentId", "name")
      .populate({ path: "matchId", select: "homeTeamId awayTeamId", populate: [{ path: "homeTeamId", select: "teamName" }, { path: "awayTeamId", select: "teamName" }] })
      .populate({ path: "standaloneMatchId", select: "homeTeamId awayTeamId", populate: [{ path: "homeTeamId", select: "teamName" }, { path: "awayTeamId", select: "teamName" }] }).lean();
    const items = broadcasts.map((broadcast) => ({
      ...broadcast,
      canUpdateStatus: user.role === USER_ROLES.SYSTEM_OWNER || String(broadcast.submittedBy) === String(user._id),
    }));
    return NextResponse.json({ broadcasts: items, page, total, pageSize, canReview: user.role === USER_ROLES.SYSTEM_OWNER }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide broadcast details.");
    const kind = body.matchKind || "tournament";
    if (!["tournament", "standalone"].includes(kind) || !isValidObjectId(body.matchId) ||
      (kind === "tournament" && !isValidObjectId(body.tournamentId))) {
      throw new ApiError(400, "Select a valid match and tournament where applicable.");
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const broadcasterName = typeof body.broadcasterName === "string" ? body.broadcasterName.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const provider = body.provider || "youtube";
    const contentKind = body.contentKind || "live";
    if (!["live", "replay"].includes(contentKind)) throw new ApiError(400, "Choose live broadcast or replay.");
    if (contentKind === "replay" && user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can add a replay.");
    if (!["youtube", "facebook"].includes(provider)) throw new ApiError(400, "Choose YouTube or Facebook.");
    const inputUrl = body.url || body.youtubeUrl;
    const videoId = provider === "youtube" ? parseYouTubeVideoId(inputUrl) : null;
    const facebookUrl = provider === "facebook" ? parseFacebookVideoUrl(inputUrl) : null;
    if (!title || title.length > 160 || !broadcasterName || broadcasterName.length > 160) throw new ApiError(400, "Enter a title and broadcaster name (up to 160 characters).");
    if (description.length > 3000) throw new ApiError(400, "Description must be at most 3000 characters.");
    if (!videoId && !facebookUrl) throw new ApiError(400, "Enter a supported HTTPS video URL for the selected provider.");
    if (provider === "facebook" && !["upcoming", "live", "ended", "unavailable"].includes(body.availability)) throw new ApiError(400, "Choose a Facebook broadcast status.");
    if (provider === "facebook" && contentKind === "replay" && body.availability !== "ended") throw new ApiError(400, "A new Facebook replay must be marked ended.");
    if (body.accessType !== "free") throw new ApiError(400, "External broadcasts must be free; use the existing streaming service for premium access.");
    const workflow = youtubeSubmissionWorkflow(user.role, user._id, kind);
    let relations;
    if (kind === "standalone") {
      await requirePermission("media:manage");
      const match = await StandaloneMatch.findById(body.matchId);
      if (!match) {
        throw new ApiError(404, "Eligible standalone match not found.");
      }
      if (contentKind === "replay" && !["completed", "full_time"].includes(standaloneClock(match).status)) throw new ApiError(409, "Replay links can only be added after the match ends.");
      relations = { standaloneMatchId: match._id, organizerId: user._id };
    } else {
      const [tournament, match] = await Promise.all([
        Tournament.findOne({ _id: body.tournamentId, ...(user.role !== USER_ROLES.SPORTS_MEDIA ? {} : { ...PUBLIC_TOURNAMENT, status: { $in: ["approved", "active", "published"] } }) }),
        Match.findOne({ _id: body.matchId, tournamentId: body.tournamentId, ...(user.role !== USER_ROLES.SPORTS_MEDIA ? {} : { published: true, status: { $in: ["scheduled", "live", "paused", "half_time", "extra_time", "penalty_shootout"] } }) }),
      ]);
      if (!tournament || !match || String(match.organizationId) !== String(tournament.organizationId)) throw new ApiError(404, "Eligible tournament or match not found.");
      if (contentKind === "replay" && !["completed", "full_time"].includes(match.status)) throw new ApiError(409, "Replay links can only be added after the match ends.");
      await assertYouTubeSubmitAccess(user, tournament);
      relations = { tournamentId: tournament._id, matchId: match._id, organizationId: tournament.organizationId, organizerId: tournament.createdBy };
    }
    const availability = provider === "youtube" ? await verifyYouTubeVideo(videoId, { allowReplay: contentKind === "replay" }) : body.availability;
    if (provider === "youtube" && availability === "unavailable") throw new ApiError(422, "YouTube cannot verify an accessible, embeddable live broadcast or replay for this link.");
    if (contentKind === "replay" && !["ended", "processing"].includes(availability)) throw new ApiError(422, "This video has not ended. Add it as a live broadcast instead.");
    const broadcast = await YouTubeBroadcast.create({
      ...relations, submittedBy: user._id, submittedRole: user.role,
      provider, contentKind, title, description, broadcasterName, originalUrl: facebookUrl || inputUrl.trim(), youtubeVideoId: videoId || undefined,
      accessType: "free", availability, ...(provider === "youtube" ? { checkedAt: new Date() } : {}),
      ...workflow,
    });
    await writeAuditLog({ actorId: user._id, actorRole: user.role, action: user.role === USER_ROLES.SYSTEM_OWNER ? "youtube_broadcast.published" : "youtube_broadcast.submitted", resourceType: "youtube_broadcast", resourceId: broadcast._id });
    return NextResponse.json({ broadcast }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
