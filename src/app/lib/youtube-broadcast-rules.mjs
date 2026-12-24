import { ApiError } from "./api-error.js";
import { USER_ROLES } from "./roles.js";

export function youtubeSubmissionWorkflow(role, userId, kind) {
  if (kind === "standalone" && role !== USER_ROLES.SYSTEM_OWNER) {
    throw new ApiError(403, "Only the system owner can publish standalone broadcasts.");
  }

  return role === USER_ROLES.SYSTEM_OWNER
    ? { approvalStatus: "approved", published: true, reviewedBy: userId }
    : { approvalStatus: "submitted", published: false };
}

export function canReportFacebookStatus(role, userId, broadcast) {
  return role === USER_ROLES.SYSTEM_OWNER
    || Boolean(broadcast.tournamentId && String(broadcast.submittedBy) === String(userId)
      && [USER_ROLES.TOURNAMENT_ORGANIZER, USER_ROLES.SPORTS_MEDIA].includes(role));
}
