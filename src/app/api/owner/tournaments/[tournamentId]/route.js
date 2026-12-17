import { NextResponse } from "next/server";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const owner = await requirePermission("tournaments:approve");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    if (!["approved", "rejected", "changes_requested", "suspended", "archived"].includes(body.status)) {
      throw new ApiError(400, "Choose an approval decision or a suspension/archive action.");
    }
    if (
      body.notes !== undefined &&
      (typeof body.notes !== "string" || body.notes.trim().length > 1000)
    ) {
      throw new ApiError(400, "Review notes must be 1,000 characters or fewer.");
    }

    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    if (["approved", "rejected", "changes_requested"].includes(body.status)) {
      if (
        tournament.paymentStatus !== "successful" ||
        tournament.approvalStatus !== "pending_approval"
      ) {
        throw new ApiError(409, "Only paid or fee-exempt tournaments awaiting approval can be reviewed.");
      }
    }

    if (body.status === "approved") {
      tournament.approvalStatus = "approved";
      tournament.status = "approved";
      tournament.approvedBy = owner._id;
      tournament.approvedAt = new Date();
    } else if (body.status === "rejected") {
      tournament.approvalStatus = "rejected";
      tournament.status = "rejected";
    } else if (body.status === "changes_requested") {
      if (!body.notes?.trim()) {
        throw new ApiError(400, "Explain what the organizer must change.");
      }
      tournament.approvalStatus = "changes_requested";
      tournament.status = "draft";
    } else {
      if (!["approved", "suspended", "archived"].includes(tournament.approvalStatus)) {
        throw new ApiError(409, "Only an approved tournament can be suspended or archived.");
      }
      tournament.approvalStatus = body.status === "suspended" ? "suspended" : tournament.approvalStatus;
      tournament.status = body.status;
    }
    tournament.approvalNotes = body.notes?.trim() || "";
    if (["approved", "rejected", "changes_requested"].includes(body.status)) {
      tournament.reviewedBy = owner._id;
      tournament.reviewedAt = new Date();
    }
    await tournament.save();
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: `tournament.${body.status}`,
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: { notes: tournament.approvalNotes },
    });
    return NextResponse.json({ tournament });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
