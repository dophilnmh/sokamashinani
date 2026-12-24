import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { PUBLIC_TOURNAMENT } from "@/app/lib/youtube-broadcast";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Tournament from "@/app/models/Tournament";
import Match from "@/app/models/Match";
import "@/app/models/Team";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    let filter = { ...PUBLIC_TOURNAMENT, status: { $in: ["approved", "active", "published"] } };
    if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
      await requirePermission("tournaments:manage");
      const [owned, memberships] = await Promise.all([
        Organization.find({ ownerId: user._id, status: "active" }).select("_id").lean(),
        OrganizationMembership.find({ userId: user._id, role: "organization_manager" }).select("organizationId").lean(),
      ]);
      const activeOrganizations = await Organization.find({
        _id: { $in: [...owned.map(({ _id }) => _id), ...memberships.map(({ organizationId }) => organizationId)] },
        status: "active",
      }).select("_id").lean();
      filter.organizationId = { $in: activeOrganizations.map(({ _id }) => _id) };
    } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
      await requirePermission("media:read");
      if (!await MediaApplication.exists({ userId: user._id, status: "approved" })) {
        throw new ApiError(403, "Your broadcaster account is not approved.");
      }
      const authorizations = await MediaTournamentAuthorization.find({ broadcasterId: user._id, revokedAt: null }).select("tournamentId").lean();
      filter._id = { $in: authorizations.map(({ tournamentId }) => tournamentId) };
    } else if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
    } else {
      throw new ApiError(403, "You cannot submit live broadcasts.");
    }
    const tournaments = await Tournament.find(filter).select("name").sort({ name: 1 }).lean();
    const matches = await Match.find({
      tournamentId: { $in: tournaments.map(({ _id }) => _id) },
      published: true,
      status: { $in: ["scheduled", "live", "paused", "half_time", "extra_time", "penalty_shootout"] },
    }).select("tournamentId kickoffAt homeTeamId awayTeamId status")
      .populate("homeTeamId", "teamName").populate("awayTeamId", "teamName")
      .sort({ kickoffAt: 1 }).limit(500).lean();
    return NextResponse.json({ tournaments, matches }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
