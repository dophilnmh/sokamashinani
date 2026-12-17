import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { requireTournamentAccess } from "@/app/lib/competition-auth";
import {
  normalizeTeamName,
  registrationIsOpen,
  validateTeamDetails,
} from "@/app/lib/competition-validation.mjs";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const access = await requireTournamentAccess(user, tournament, "read");
    const filter = { tournamentId: tournament._id };
    if (access === "team_manager") filter.managerUserId = user._id;
    const teams = await Team.find(filter)
      .select("-registrationKey -normalizedTeamName")
      .populate("managerUserId", "name email")
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ teams });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    const { values, errors } = validateTeamDetails(body);
    if (Object.keys(errors).length) {
      throw new ApiError(400, "Team details are invalid.", { fields: errors });
    }

    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const access = await requireTournamentAccess(user, tournament, "register");
    if (!registrationIsOpen(tournament)) {
      throw new ApiError(409, "Team registration is not currently open for this tournament.");
    }
    if (
      Number.isInteger(tournament.teamLimit) &&
      (await Team.countDocuments({
        tournamentId: tournament._id,
        status: { $nin: ["rejected", "suspended"] },
      })) >= tournament.teamLimit
    ) {
      throw new ApiError(409, "The tournament has reached its team limit.");
    }

    let managerUserId = user._id;
    if (body.managerUserId !== undefined) {
      if (!isValidObjectId(body.managerUserId)) {
        throw new ApiError(400, "The selected team manager is invalid.");
      }
      if (access === "team_manager" && body.managerUserId !== user._id.toString()) {
        throw new ApiError(403, "Team managers may only register teams for their own account.");
      }
      const manager = await User.findById(body.managerUserId).select("role accountStatus emailVerifiedAt");
      const membership = await OrganizationMembership.exists({
        organizationId: tournament.organizationId,
        userId: body.managerUserId,
        role: USER_ROLES.TEAM_MANAGER,
      });
      if (
        !manager ||
        manager.role !== USER_ROLES.TEAM_MANAGER ||
        manager.accountStatus !== "active" ||
        !manager.emailVerifiedAt ||
        !membership
      ) {
        throw new ApiError(400, "The selected manager must be an active, verified team manager assigned to this organization.");
      }
      managerUserId = manager._id;
    }

    const normalizedTeamName = normalizeTeamName(values.teamName);
    if (!normalizedTeamName) throw new ApiError(400, "Team name must contain letters or numbers.");
    if (
      !tournament.allowDuplicateTeams &&
      (await Team.exists({ tournamentId: tournament._id, normalizedTeamName }))
    ) {
      throw new ApiError(409, "A team with this name is already registered in the tournament.");
    }

    const team = await Team.create({
      ...values,
      tournamentId: tournament._id,
      organizationId: tournament.organizationId,
      managerUserId,
      normalizedTeamName,
      registrationKey: tournament.allowDuplicateTeams
        ? `${normalizedTeamName}:${randomBytes(8).toString("hex")}`
        : normalizedTeamName,
      createdBy: user._id,
    });
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "team.submitted",
      resourceType: "team",
      resourceId: team._id,
      metadata: { tournamentId: tournament._id, teamName: team.teamName },
    });
    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "A team with this name is already registered in the tournament." },
        { status: 409 }
      );
    }
    return apiErrorResponse(error);
  }
}
