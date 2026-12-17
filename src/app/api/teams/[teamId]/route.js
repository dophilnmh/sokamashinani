import { NextResponse } from "next/server";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import {
  isCloudinaryImageUrl,
  normalizeTeamName,
  validateTeamDetails,
} from "@/app/lib/competition-validation.mjs";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    await connect();
    const team = await Team.findById(teamId).select("-registrationKey -normalizedTeamName");
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "read");
    const tournament = await Tournament.findById(team.tournamentId)
      .select("name status paymentStatus hostingFeeExempt approvalStatus startDate registrationOpensAt registrationClosesAt maxPlayersPerTeam hostingPackageSnapshot genderCategories minimumAge maximumAge requirePlayerIdentification");
    return NextResponse.json({ team, tournament });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    const body = await readJson(request);
    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    const tournament = await Tournament.findById(team.tournamentId);
    if (!tournament) throw new ApiError(404, "Team not found.");
    const access = await assertTeamOwnership(user, team, "manage");
    const updates = {};

    const teamFields = [
      "teamName",
      "location",
      "county",
      "description",
      "managerName",
      "managerEmail",
      "managerPhone",
      "registrationInfo",
    ];
    if (teamFields.some((field) => body[field] !== undefined)) {
      if (
        access === "team_manager" &&
        !["submitted", "changes_requested"].includes(team.status)
      ) {
        throw new ApiError(409, "Team details can only be edited while submitted or awaiting corrections.");
      }
      const { values, errors } = validateTeamDetails({ ...team.toObject(), ...body });
      if (Object.keys(errors).length) {
        throw new ApiError(400, "Team details are invalid.", { fields: errors });
      }
      Object.assign(updates, values);
      if (body.teamName !== undefined) {
        const normalizedTeamName = normalizeTeamName(values.teamName);
        if (
          !tournament.allowDuplicateTeams &&
          (await Team.exists({
            _id: { $ne: team._id },
            tournamentId: tournament._id,
            normalizedTeamName,
          }))
        ) {
          throw new ApiError(409, "A team with this name is already registered in the tournament.");
        }
        updates.normalizedTeamName = normalizedTeamName;
        updates.registrationKey = tournament.allowDuplicateTeams
          ? `${normalizedTeamName}:${team._id}`
          : normalizedTeamName;
      }
      if (access === "team_manager") {
        updates.status = "submitted";
        updates.reviewNotes = "";
      }
    }

    if (body.logoUrl !== undefined) {
      if (body.logoUrl && !isCloudinaryImageUrl(body.logoUrl)) {
        throw new ApiError(400, "Upload the team logo before saving it.");
      }
      updates.logoUrl = body.logoUrl || "";
    }

    if (body.status !== undefined) {
      if (![USER_ROLES.SYSTEM_OWNER, USER_ROLES.TOURNAMENT_ORGANIZER].includes(user.role)) {
        throw new ApiError(403, "Only tournament organizers can review team registrations.");
      }
      if (!["under_review", "approved", "rejected", "changes_requested", "suspended"].includes(body.status)) {
        throw new ApiError(400, "Team review status is invalid.");
      }
      if (
        ["rejected", "changes_requested"].includes(body.status) &&
        (typeof body.reviewNotes !== "string" || !body.reviewNotes.trim())
      ) {
        throw new ApiError(400, "Provide review notes when rejecting or requesting corrections.");
      }
      updates.status = body.status;
      updates.reviewNotes = body.reviewNotes?.trim() || "";
      updates.reviewedBy = user._id;
      updates.reviewedAt = new Date();
    }

    if (!Object.keys(updates).length) throw new ApiError(400, "No supported team changes provided.");
    Object.assign(team, updates);
    await team.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: body.status ? `team.${body.status}` : "team.updated",
      resourceType: "team",
      resourceId: team._id,
      metadata: {
        tournamentId: tournament._id,
        status: team.status,
        reviewNotes: team.reviewNotes,
      },
    });
    return NextResponse.json({ team });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
