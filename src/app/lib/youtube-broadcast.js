import { ApiError } from "@/app/lib/api";
import { requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import User from "@/app/models/User";
import Role from "@/app/models/Role";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import { accountCanSignIn, canAccessOrganization, roleHasPermission } from "@/app/lib/access-policy.mjs";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import { fetchYouTubeLiveStatus } from "@/app/lib/youtube-live.mjs";
import { YouTubeMetadataError } from "@/app/lib/youtube";
import { parseFacebookVideoUrl } from "@/app/lib/facebook-live.mjs";

export const PUBLIC_TOURNAMENT = {
  paymentStatus: "successful",
  approvalStatus: "approved",
  status: { $in: ["approved", "active", "published", "completed"] },
};

export async function assertYouTubeSubmitAccess(user, tournament) {
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("media:manage");
  } else if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, tournament.organizationId, true);
  } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
    await requirePermission("media:read");
    const [application, authorization] = await Promise.all([
      MediaApplication.exists({ userId: user._id, status: "approved" }),
      MediaTournamentAuthorization.exists({ tournamentId: tournament._id, broadcasterId: user._id, revokedAt: null }),
    ]);
    if (!application || !authorization) throw new ApiError(403, "Broadcaster approval and tournament authorization are required.");
  } else {
    throw new ApiError(403, "You cannot submit live broadcasts.");
  }
}

export async function broadcasterStillAuthorized(broadcast) {
  if (broadcast.submittedRole === USER_ROLES.TOURNAMENT_ORGANIZER) {
    const [user, role, organization, membership] = await Promise.all([
      User.findById(broadcast.submittedBy).select("role accountStatus emailVerifiedAt permissionOverrides").lean(),
      Role.findOne({ key: USER_ROLES.TOURNAMENT_ORGANIZER }).select("permissions").lean(),
      Organization.findById(broadcast.organizationId).select("ownerId status").lean(),
      OrganizationMembership.findOne({ userId: broadcast.submittedBy, organizationId: broadcast.organizationId }).select("role").lean(),
    ]);
    return Boolean(user && user.role === USER_ROLES.TOURNAMENT_ORGANIZER && accountCanSignIn(user)
      && organization?.status === "active"
      && roleHasPermission(user.role, "tournaments:manage", role?.permissions, user.permissionOverrides)
      && canAccessOrganization({ userId: user._id, userRole: user.role, ownerId: organization.ownerId, membershipRole: membership?.role, manage: true }));
  }
  if (broadcast.submittedRole !== USER_ROLES.SPORTS_MEDIA) return true;
  const [approved, authorization, user] = await Promise.all([
    MediaApplication.exists({ userId: broadcast.submittedBy, status: "approved" }),
    MediaTournamentAuthorization.exists({ tournamentId: broadcast.tournamentId, broadcasterId: broadcast.submittedBy, revokedAt: null }),
    User.exists({ _id: broadcast.submittedBy, role: USER_ROLES.SPORTS_MEDIA, accountStatus: "active" }),
  ]);
  return Boolean(approved && authorization && user);
}

export async function verifyYouTubeVideo(videoId, { allowReplay = false } = {}) {
  try {
    return await fetchYouTubeLiveStatus(videoId, { allowReplay });
  } catch (error) {
    if (error instanceof YouTubeMetadataError) throw new ApiError(error.status, error.message);
    throw error;
  }
}

export async function publicYouTubeBroadcast(matchFilter) {
  const broadcasts = await YouTubeBroadcast.find({
    ...matchFilter, approvalStatus: "approved", published: true, removedAt: null,
  }).sort({ createdAt: -1 }).limit(10).lean();
  const available = [];
  let verificationError;
  for (const broadcast of broadcasts) {
    if (!await broadcasterStillAuthorized(broadcast)) continue;
    if (broadcast.provider === "facebook" && !parseFacebookVideoUrl(broadcast.originalUrl)) continue;
    let availability = broadcast.availability;
    if (broadcast.provider !== "facebook" && (!broadcast.checkedAt || Date.now() - new Date(broadcast.checkedAt).getTime() >= 60_000)) {
      try {
        availability = await verifyYouTubeVideo(broadcast.youtubeVideoId, { allowReplay: broadcast.contentKind === "replay" });
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        verificationError = error;
        console.error("YouTube broadcast verification failed:", error.message);
        continue;
      }
      const update = await YouTubeBroadcast.updateOne(
        { _id: broadcast._id, approvalStatus: "approved", published: true, removedAt: null },
        { $set: { availability, checkedAt: new Date() } }
      );
      if (!update.matchedCount) continue;
    }
    if (availability !== "unavailable") available.push({ broadcast, availability });
  }
  const selected = available.find(({ availability }) => availability === "live")
    || available.find(({ availability }) => availability === "ended")
    || available.find(({ availability }) => availability === "processing")
    || available.find(({ availability }) => availability === "upcoming");
  if (!selected && verificationError) throw verificationError;
  return selected ? {
    title: selected.broadcast.title,
    description: selected.broadcast.description || "",
    broadcasterName: selected.broadcast.broadcasterName,
    provider: selected.broadcast.provider || "youtube",
    status: selected.availability,
    statusUnverified: selected.broadcast.provider === "facebook",
    facebookUrl: selected.broadcast.provider === "facebook" && !["upcoming", "processing"].includes(selected.availability) ? selected.broadcast.originalUrl : null,
    youtubeVideoId: ["upcoming", "processing"].includes(selected.availability) ? null : selected.broadcast.youtubeVideoId,
  } : null;
}
