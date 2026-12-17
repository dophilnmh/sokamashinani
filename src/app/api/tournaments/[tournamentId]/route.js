import { NextResponse } from "next/server";
import Tournament from "@/app/models/Tournament";
import Payment from "@/app/models/Payment";
import Team from "@/app/models/Team";
import Player from "@/app/models/Player";
import Match from "@/app/models/Match";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import {
  isValidObjectId,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import { validateTournamentDetails } from "@/app/lib/competition-validation.mjs";
import { canEditOwnerFeeExemptSubmission } from "@/app/lib/tournament-hosting.mjs";

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission("tournaments:read");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findById(tournamentId).lean();
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId);
    return NextResponse.json({ tournament });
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
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    const updates = {};
    const detailFields = [
      "name",
      "logoUrl",
      "bannerUrl",
      "description",
      "sport",
      "genderCategories",
      "ageCategories",
      "minimumAge",
      "maximumAge",
      "location",
      "county",
      "venues",
      "registrationOpensAt",
      "registrationClosesAt",
      "startDate",
      "endDate",
      "teamLimit",
      "maxPlayersPerTeam",
      "competitionFormat",
      "matchRules",
      "rules",
      "allowDuplicateTeams",
      "requirePlayerIdentification",
    ];
    const detailChanges = detailFields.some((field) => body[field] !== undefined);
    const nonRuleDetailChanges = detailFields.some(
      (field) => field !== "matchRules" && body[field] !== undefined
    );
    if (
      body.resubmitChanges !== undefined &&
      typeof body.resubmitChanges !== "boolean"
    ) {
      throw new ApiError(400, "resubmitChanges must be true or false.");
    }
    if (detailChanges) {
      const canResubmitRequestedChanges =
        tournament.paymentStatus === "successful" &&
        tournament.approvalStatus === "changes_requested";
      const canEditFeeExemptSubmission = canEditOwnerFeeExemptSubmission(
        user.role,
        tournament
      );
      const detailsLocked =
        tournament.paymentStatus === "pending" ||
        tournament.paymentStatus === "successful" ||
        tournament.approvalStatus !== "awaiting_payment";
      if (
        detailsLocked &&
        !canResubmitRequestedChanges &&
        !canEditFeeExemptSubmission &&
        nonRuleDetailChanges
      ) {
        throw new ApiError(409, "Tournament details can only be changed before payment or after the owner requests changes.");
      }
      if (
        detailsLocked &&
        !canResubmitRequestedChanges &&
        !canEditFeeExemptSubmission &&
        body.matchRules !== undefined &&
        (await Match.exists({ tournamentId: tournament._id }))
      ) {
        throw new ApiError(409, "Match rules are locked after fixtures have been created.");
      }
      const { values, errors } = validateTournamentDetails(
        { ...tournament.toObject(), ...body },
        {
          partial: true,
          packageTeamLimit: tournament.hostingPackageSnapshot.maximumTeams,
          packagePlayerLimit: tournament.hostingPackageSnapshot.maximumPlayers,
        }
      );
      if (Object.keys(errors).length) {
        throw new ApiError(400, "Tournament details are invalid.", { fields: errors });
      }
      Object.assign(updates, values);
      if (canResubmitRequestedChanges) {
        updates.approvalStatus = "pending_approval";
        updates.status = "pending_approval";
      }
    }
    if (body.resubmitChanges) {
      if (
        tournament.paymentStatus !== "successful" ||
        tournament.approvalStatus !== "changes_requested"
      ) {
        throw new ApiError(409, "This tournament is not awaiting requested changes.");
      }
      updates.approvalStatus = "pending_approval";
      updates.status = "pending_approval";
    }
    if (body.status !== undefined) {
      if (!["active", "completed", "published"].includes(body.status)) {
        throw new ApiError(400, "Organizers may only activate or complete an approved tournament.");
      }
      if (
        tournament.paymentStatus !== "successful" ||
        tournament.approvalStatus !== "approved"
      ) {
        throw new ApiError(403, "A tournament must have paid or fee-exempt hosting and owner approval before activation.");
      }
      if (
        body.status === "completed" &&
        !["active", "published"].includes(tournament.status)
      ) {
        throw new ApiError(403, "Only an active tournament can be completed.");
      }
      updates.status = body.status;
    }
    if (!Object.keys(updates).length) throw new ApiError(400, "No supported changes provided.");
    Object.assign(tournament, updates);
    await tournament.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "tournament.updated",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: updates,
    });
    return NextResponse.json({ tournament });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const user = await requirePermission("tournaments:manage");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    if (
      tournament.paymentStatus === "pending" ||
      tournament.paymentStatus === "successful" ||
      tournament.approvalStatus !== "awaiting_payment"
    ) {
      throw new ApiError(409, "A tournament with an active payment or approval record cannot be deleted.");
    }
    if (await Payment.exists({ relatedItemId: tournament._id })) {
      throw new ApiError(409, "A tournament with payment history cannot be deleted.");
    }
    if (
      (await Team.exists({ tournamentId: tournament._id })) ||
      (await Player.exists({ tournamentId: tournament._id }))
    ) {
      throw new ApiError(409, "A tournament with team or player registrations cannot be deleted.");
    }
    await tournament.deleteOne();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "tournament.deleted",
      resourceType: "tournament",
      resourceId: tournament._id,
    });
    return NextResponse.json({ message: "Tournament deleted." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
