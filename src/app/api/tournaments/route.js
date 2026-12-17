import { NextResponse } from "next/server";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import HostingPackage from "@/app/models/HostingPackage";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import {
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";
import { createPackageSnapshot } from "@/app/lib/hosting-packages";
import { getTournamentHostingBillingState } from "@/app/lib/tournament-hosting.mjs";
import { isValidObjectId } from "@/app/lib/authz";
import { validateTournamentDetails } from "@/app/lib/competition-validation.mjs";

export async function GET() {
  try {
    const user = await requirePermission("tournaments:read");
    await connect();
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      const tournaments = await Tournament.find().sort({ createdAt: -1 }).lean();
      return NextResponse.json({ tournaments });
    }

    const [ownedOrganizations, memberships] = await Promise.all([
      Organization.find({ ownerId: user._id, status: "active" }).select("_id"),
      OrganizationMembership.find({ userId: user._id }).select("organizationId"),
    ]);
    const organizationIds = new Set([
      ...ownedOrganizations.map(({ _id }) => _id.toString()),
      ...memberships.map(({ organizationId }) => organizationId.toString()),
    ]);
    const accessibleOrganizations = await Organization.find({
      _id: { $in: [...organizationIds] },
      status: "active",
    }).select("_id");
    const tournaments = await Tournament.find({
      organizationId: { $in: accessibleOrganizations.map(({ _id }) => _id) },
    })
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ tournaments });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission("tournaments:manage");
    const body = await readJson(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (
      !name ||
      name.length > 120 ||
      typeof body.organizationId !== "string" ||
      !isValidObjectId(body.hostingPackageId)
    ) {
      throw new ApiError(400, "Provide a valid tournament name, organization, and hosting package.");
    }

    await connect();
    const organization = await requireOrganizationAccess(
      user,
      body.organizationId,
      true
    );
    if (organization.status !== "active") {
      throw new ApiError(403, "This organization is not active.");
    }
    const hostingPackage = await HostingPackage.findOne({
      _id: body.hostingPackageId,
      status: "active",
    });
    if (!hostingPackage) {
      throw new ApiError(404, "The selected hosting package is not available.");
    }
    const tournamentInput = {
      ...body,
      maxPlayersPerTeam:
        body.maxPlayersPerTeam ??
        Math.min(25, hostingPackage.maximumPlayers),
    };
    const { values, errors } = validateTournamentDetails(tournamentInput, {
      packageTeamLimit: hostingPackage.maximumTeams,
      packagePlayerLimit: hostingPackage.maximumPlayers,
    });
    if (Object.keys(errors).length) {
      throw new ApiError(400, "Tournament details are invalid.", { fields: errors });
    }
    const billingState = getTournamentHostingBillingState(user.role);
    const hostingFeeExemptAt = billingState.hostingFeeExempt ? new Date() : undefined;
    const tournament = await Tournament.create({
      organizationId: organization._id,
      createdBy: user._id,
      ...values,
      hostingPackageSnapshot: createPackageSnapshot(hostingPackage),
      ...billingState,
      ...(billingState.hostingFeeExempt
        ? { hostingFeeExemptBy: user._id, hostingFeeExemptAt }
        : {}),
      status: "draft",
    });
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "tournament.created",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: {
        organizationId: organization._id,
        packageId: hostingPackage._id,
        packageVersion: hostingPackage.version,
        priceKES: hostingPackage.priceKES,
        teamLimit: tournament.teamLimit,
        hostingFeeExempt: tournament.hostingFeeExempt,
      },
    });
    return NextResponse.json({ tournament }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
