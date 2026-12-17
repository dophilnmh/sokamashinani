import { ApiError } from "@/app/lib/api";
import { requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import { USER_ROLES } from "@/app/lib/roles";

export async function requireTournamentAccess(user, tournament, capability) {
  const { SYSTEM_OWNER, TOURNAMENT_ORGANIZER, TEAM_MANAGER, MATCH_OFFICIAL } =
    USER_ROLES;

  if (user.role === SYSTEM_OWNER) {
    await requireOrganizationAccess(user, tournament.organizationId, true);
    return "owner";
  }
  if (user.role === TOURNAMENT_ORGANIZER) {
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    return "organizer";
  }
  if (user.role === TEAM_MANAGER && capability !== "review") {
    await requirePermission("teams:manage");
    const membership = await OrganizationMembership.exists({
      organizationId: tournament.organizationId,
      userId: user._id,
      role: TEAM_MANAGER,
    });
    if (!membership) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId);
    return "team_manager";
  }
  if (user.role === MATCH_OFFICIAL && ["read", "review", "lineup"].includes(capability)) {
    if (capability !== "read") await requirePermission("matches:manage");
    else await requirePermission("tournaments:read");
    const membership = await OrganizationMembership.exists({
      organizationId: tournament.organizationId,
      userId: user._id,
      role: MATCH_OFFICIAL,
    });
    if (!membership) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId);
    return "match_official";
  }
  throw new ApiError(403, "You do not have permission to access this tournament operation.");
}

export async function assertTeamOwnership(user, team, capability) {
  const mode = await requireTournamentAccess(
    user,
    { organizationId: team.organizationId },
    capability
  );
  if (mode === "team_manager" && team.managerUserId.toString() !== user._id.toString()) {
    throw new ApiError(404, "Team not found.");
  }
  return mode;
}

export async function assertTeamCanRegisterPlayers(team, tournament, now = new Date()) {
  if (team.status !== "approved") {
    throw new ApiError(409, "Players can be registered after the team is approved.");
  }
  if (
    !["approved", "active", "published"].includes(tournament.status) ||
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved"
  ) {
    throw new ApiError(409, "Tournament registration is unavailable until owner approval and hosting-fee clearance are complete.");
  }
  if (
    tournament.registrationOpensAt &&
    (now < tournament.registrationOpensAt || now > tournament.registrationClosesAt)
  ) {
    throw new ApiError(409, "Player registration is outside the tournament registration window.");
  }
}
