import { ApiError } from "@/app/lib/api";
import { requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import { USER_ROLES } from "@/app/lib/roles";

export async function assertMatchControlAccess(user, match, { team } = {}) {
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("matches:manage");
    await requireOrganizationAccess(user, match.organizationId, true);
    return "owner";
  }
  if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, match.organizationId, true);
    return "organizer";
  }
  if (user.role === USER_ROLES.MATCH_OFFICIAL) {
    await requirePermission("matches:manage");
    const membership = await OrganizationMembership.exists({
      organizationId: match.organizationId,
      userId: user._id,
      role: USER_ROLES.MATCH_OFFICIAL,
    });
    const assigned =
      match.refereeUserId?.toString() === user._id.toString() ||
      match.assignedOfficials?.some(
        ({ userId }) => userId.toString() === user._id.toString()
      );
    if (!membership || !assigned) {
      throw new ApiError(403, "Only an assigned match official can control this match.");
    }
    await requireOrganizationAccess(user, match.organizationId);
    return "match_official";
  }
  if (team && user.role === USER_ROLES.TEAM_MANAGER) {
    await requirePermission("teams:manage");
    const membership = await OrganizationMembership.exists({
      organizationId: match.organizationId,
      userId: user._id,
      role: USER_ROLES.TEAM_MANAGER,
    });
    if (!membership || team.managerUserId.toString() !== user._id.toString()) {
      throw new ApiError(404, "Match not found.");
    }
    await requireOrganizationAccess(user, match.organizationId);
    return "team_manager";
  }
  throw new ApiError(403, "You do not have permission to access this match.");
}
