import { ApiError } from "@/app/lib/api";
import { requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import User from "@/app/models/User";
import { fetchYouTubeLiveStatus } from "@/app/lib/youtube-live.mjs";
import { YouTubeMetadataError } from "@/app/lib/youtube";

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
  if (broadcast.submittedRole !== USER_ROLES.SPORTS_MEDIA) return true;
  const [approved, authorization, user] = await Promise.all([
    MediaApplication.exists({ userId: broadcast.submittedBy, status: "approved" }),
    MediaTournamentAuthorization.exists({ tournamentId: broadcast.tournamentId, broadcasterId: broadcast.submittedBy, revokedAt: null }),
    User.exists({ _id: broadcast.submittedBy, role: USER_ROLES.SPORTS_MEDIA, accountStatus: "active" }),
  ]);
  return Boolean(approved && authorization && user);
}

export async function verifyYouTubeVideo(videoId) {
  try {
    return await fetchYouTubeLiveStatus(videoId);
  } catch (error) {
    if (error instanceof YouTubeMetadataError) throw new ApiError(error.status, error.message);
    throw error;
  }
}
