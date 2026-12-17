import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission("tournaments:manage");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    const memberships = await OrganizationMembership.find({
      organizationId: tournament.organizationId,
      role: USER_ROLES.MATCH_OFFICIAL,
    }).select("userId");
    const officials = await User.find({
      _id: { $in: memberships.map(({ userId }) => userId) },
      role: USER_ROLES.MATCH_OFFICIAL,
      accountStatus: "active",
      emailVerifiedAt: { $ne: null },
    })
      .select("name email")
      .sort({ name: 1 })
      .lean();
    return NextResponse.json({ officials });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission("tournaments:manage");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    if (
      !isValidObjectId(body.matchId) ||
      (body.refereeUserId !== undefined &&
        body.refereeUserId !== "" &&
        !isValidObjectId(body.refereeUserId))
    ) {
      throw new ApiError(400, "Choose a valid fixture and referee.");
    }
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    const match = await Match.findOne({
      _id: body.matchId,
      tournamentId: tournament._id,
    });
    if (!match) throw new ApiError(404, "Fixture not found.");
    if (!["draft", "scheduled", "postponed"].includes(match.status)) {
      throw new ApiError(409, "Officials can only be assigned before a match starts.");
    }

    const refereeUserId = body.refereeUserId || "";
    if (refereeUserId) {
      const [official, membership] = await Promise.all([
        User.findOne({
          _id: refereeUserId,
          role: USER_ROLES.MATCH_OFFICIAL,
          accountStatus: "active",
          emailVerifiedAt: { $ne: null },
        }).select("_id"),
        OrganizationMembership.findOne({
          organizationId: tournament.organizationId,
          userId: refereeUserId,
          role: USER_ROLES.MATCH_OFFICIAL,
        }).select("_id"),
      ]);
      if (!official || !membership) {
        throw new ApiError(400, "The referee must be active, verified, and assigned to this organization.");
      }
    }

    const assignedOfficials = match.assignedOfficials.filter(
      ({ userId, assignmentType }) =>
        assignmentType !== "referee" &&
        String(userId) !== String(match.refereeUserId || "")
    );
    if (refereeUserId) {
      assignedOfficials.push({
        userId: refereeUserId,
        assignmentType: "referee",
      });
    }
    match.refereeUserId = refereeUserId || undefined;
    match.assignedOfficials = assignedOfficials;
    await match.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "match.official_assigned",
      resourceType: "match",
      resourceId: match._id,
      metadata: { refereeUserId: refereeUserId || null },
    });
    return NextResponse.json({ match });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
