import { ApiError } from "@/app/lib/api";
import {
  isValidObjectId,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";
import Team from "@/app/models/Team";
import { USER_ROLES } from "@/app/lib/roles";

export async function requireHighlightCreator(user) {
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("media:manage");
    return;
  }
  if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
    await requirePermission("tournaments:manage");
    return;
  }
  if (user.role === USER_ROLES.SPORTS_MEDIA) {
    await requirePermission("media:read");
    return;
  }
  throw new ApiError(403, "Approved organizers or sports media users may submit highlights.");
}

export async function requireHighlightAccess(user, highlight, { edit = false } = {}) {
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("media:manage");
    return "owner";
  }
  if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, highlight.organizationId, true);
    return "organizer";
  }
  if (
    user.role === USER_ROLES.SPORTS_MEDIA &&
    highlight.submitterId.toString() === user._id.toString() &&
    (edit ? highlight.status !== "published" : true)
  ) {
    await requirePermission("media:read");
    return "submitter";
  }
  throw new ApiError(404, "Highlight not found.");
}

export async function getAvailableTournaments(user) {
  const publicFilter = {
    paymentStatus: "successful",
    approvalStatus: "approved",
    status: { $in: ["approved", "active", "published", "completed"] },
  };
  if (user.role === USER_ROLES.SYSTEM_OWNER || user.role === USER_ROLES.SPORTS_MEDIA) {
    return Tournament.find(publicFilter)
      .select("name organizationId")
      .sort({ name: 1 })
      .limit(250)
      .lean();
  }
  if (user.role !== USER_ROLES.TOURNAMENT_ORGANIZER) {
    throw new ApiError(403, "You do not have permission to manage highlights.");
  }

  await requirePermission("tournaments:manage");
  const [ownedOrganizations, memberships] = await Promise.all([
    Organization.find({ ownerId: user._id, status: "active" }).select("_id").lean(),
    OrganizationMembership.find({
      userId: user._id,
      role: "organization_manager",
    }).select("organizationId").lean(),
  ]);
  const organizationIds = [
    ...ownedOrganizations.map(({ _id }) => _id),
    ...memberships.map(({ organizationId }) => organizationId),
  ];
  return Tournament.find({
    ...publicFilter,
    organizationId: { $in: organizationIds },
  })
    .select("name organizationId")
    .sort({ name: 1 })
    .limit(250)
    .lean();
}

export async function resolveHighlightRelations(user, tournamentId, matchId, teamIds = []) {
  if (!isValidObjectId(tournamentId)) throw new ApiError(400, "Select a valid tournament.");
  const tournament = await Tournament.findById(tournamentId);
  if (
    !tournament ||
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved" ||
    !["approved", "active", "published", "completed"].includes(tournament.status)
  ) {
    throw new ApiError(404, "Approved tournament not found.");
  }
  if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
    await requireOrganizationAccess(user, tournament.organizationId, true);
  }
  if (
    user.role === USER_ROLES.SPORTS_MEDIA &&
    (tournament.paymentStatus !== "successful" || tournament.approvalStatus !== "approved")
  ) {
    throw new ApiError(404, "Approved tournament not found.");
  }

  let match = null;
  let relatedTeamIds = teamIds;
  if (matchId) {
    match = await Match.findOne({
      _id: matchId,
      tournamentId: tournament._id,
      published: true,
    }).select("homeTeamId awayTeamId");
    if (!match) throw new ApiError(404, "Published match not found in this tournament.");
    relatedTeamIds = [match.homeTeamId, match.awayTeamId].filter(Boolean);
  }
  const uniqueTeamIds = [...new Set(relatedTeamIds.map(String))];
  if (uniqueTeamIds.length > 2) {
    throw new ApiError(400, "A highlight can be associated with at most two teams.");
  }
  if (uniqueTeamIds.length) {
    const approvedTeams = await Team.find({
      _id: { $in: uniqueTeamIds },
      tournamentId: tournament._id,
      status: "approved",
    }).select("_id");
    if (approvedTeams.length !== uniqueTeamIds.length) {
      throw new ApiError(400, "Select approved teams from the chosen tournament.");
    }
    relatedTeamIds = approvedTeams.map(({ _id }) => _id);
  }

  return {
    tournament,
    organizationId: tournament.organizationId,
    match,
    teamIds: relatedTeamIds,
  };
}

export function serializeHighlight(highlight, { includeVideoId = false } = {}) {
  const tournament = highlight.tournamentId;
  const match = highlight.matchId;
  const result = {
    id: highlight._id,
    title: highlight.youtubeTitle,
    thumbnailUrl: highlight.thumbnailUrl,
    durationSeconds: highlight.durationSeconds,
    description: highlight.description,
    priceKES: highlight.priceKES,
    previewSeconds: highlight.previewSeconds,
    isFree: highlight.isFree,
    status: highlight.status,
    availabilityStatus: highlight.availabilityStatus,
    availabilityMessage: highlight.availabilityMessage,
    reviewNotes: highlight.reviewNotes,
    proposedPriceKES: highlight.proposedPriceKES,
    tournament: tournament
      ? {
          id: tournament._id || tournament,
          ...(tournament.name ? { name: tournament.name } : {}),
        }
      : null,
    match: match
      ? {
          id: match._id || match,
          ...(match.kickoffAt ? { kickoffAt: match.kickoffAt } : {}),
          ...(match.homeTeamId ? { homeTeam: match.homeTeamId } : {}),
          ...(match.awayTeamId ? { awayTeam: match.awayTeamId } : {}),
        }
      : null,
    teams: (highlight.teamIds || []).map((team) =>
      team
        ? {
            id: team._id || team,
            ...(team.teamName ? { name: team.teamName } : {}),
            ...(team.logoUrl ? { logoUrl: team.logoUrl } : {}),
          }
        : null
    ),
    publishedAt: highlight.publishedAt,
    updatedAt: highlight.updatedAt,
  };
  if (includeVideoId) {
    result.youtubeVideoId = highlight.youtubeVideoId;
    result.youtubeUrl = `https://www.youtube.com/watch?v=${highlight.youtubeVideoId}`;
    result.tournamentId = tournament?._id || tournament;
    result.matchId = match?._id || match || "";
    result.teamIds = (highlight.teamIds || []).map((team) => team?._id || team);
  }
  return result;
}
