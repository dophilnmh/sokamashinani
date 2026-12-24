import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { assertYouTubeSubmitAccess, PUBLIC_TOURNAMENT, verifyYouTubeVideo } from "@/app/lib/youtube-broadcast";
import { parseYouTubeVideoId } from "@/app/lib/youtube";
import { writeAuditLog } from "@/app/lib/audit";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";
import "@/app/models/Team";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    let filter = { removedAt: null };
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
    } else if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
      await requirePermission("tournaments:manage");
      const [owned, memberships] = await Promise.all([
        Organization.find({ ownerId: user._id, status: "active" }).select("_id").lean(),
        OrganizationMembership.find({ userId: user._id, role: "organization_manager" }).select("organizationId").lean(),
      ]);
      const orgs = await Organization.find({ _id: { $in: [...owned.map(({ _id }) => _id), ...memberships.map(({ organizationId }) => organizationId)] }, status: "active" }).select("_id").lean();
      filter.organizationId = { $in: orgs.map(({ _id }) => _id) };
    } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
      await requirePermission("media:read");
      filter.submittedBy = user._id;
    } else {
      throw new ApiError(403, "You cannot access broadcast requests.");
    }
    const broadcasts = await YouTubeBroadcast.find(filter).sort({ createdAt: -1 }).limit(100)
      .populate("tournamentId", "name").populate({ path: "matchId", select: "homeTeamId awayTeamId", populate: [{ path: "homeTeamId", select: "teamName" }, { path: "awayTeamId", select: "teamName" }] }).lean();
    return NextResponse.json({ broadcasts, canReview: user.role === USER_ROLES.SYSTEM_OWNER }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide broadcast details.");
    if (!isValidObjectId(body.tournamentId) || !isValidObjectId(body.matchId)) throw new ApiError(400, "Select a valid tournament and match.");
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const broadcasterName = typeof body.broadcasterName === "string" ? body.broadcasterName.trim() : "";
    const videoId = parseYouTubeVideoId(body.youtubeUrl);
    if (!title || title.length > 160 || !broadcasterName || broadcasterName.length > 160) throw new ApiError(400, "Enter a title and broadcaster name (up to 160 characters).");
    if (!videoId) throw new ApiError(400, "Enter a valid HTTPS YouTube video URL.");
    if (body.accessType !== "free") throw new ApiError(400, "YouTube broadcasts must be free; use the existing streaming service for premium access.");
    const [tournament, match] = await Promise.all([
      Tournament.findOne({ _id: body.tournamentId, ...PUBLIC_TOURNAMENT, status: { $in: ["approved", "active", "published"] } }),
      Match.findOne({ _id: body.matchId, tournamentId: body.tournamentId, published: true, status: { $in: ["scheduled", "live", "paused", "half_time", "extra_time", "penalty_shootout"] } }),
    ]);
    if (!tournament || !match || String(match.organizationId) !== String(tournament.organizationId)) throw new ApiError(404, "Eligible tournament or match not found.");
    await assertYouTubeSubmitAccess(user, tournament);
    const availability = await verifyYouTubeVideo(videoId);
    if (availability === "unavailable") throw new ApiError(422, "YouTube cannot verify an accessible, embeddable live broadcast or replay for this link.");
    const broadcast = await YouTubeBroadcast.create({
      tournamentId: tournament._id, matchId: match._id, organizationId: tournament.organizationId,
      organizerId: tournament.createdBy, submittedBy: user._id, submittedRole: user.role,
      title, broadcasterName, originalUrl: body.youtubeUrl.trim(), youtubeVideoId: videoId,
      accessType: "free", availability, checkedAt: new Date(),
    });
    await writeAuditLog({ actorId: user._id, actorRole: user.role, action: "youtube_broadcast.submitted", resourceType: "youtube_broadcast", resourceId: broadcast._id });
    return NextResponse.json({ broadcast }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
