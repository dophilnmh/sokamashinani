import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { createPlayerPass, createRegistrationNumber } from "@/app/lib/player-pass";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { playerId } = await params;
    if (!isValidObjectId(playerId)) throw new ApiError(404, "Player not found.");
    const body = await readJson(request);
    if (!["under_review", "verified", "rejected", "suspended"].includes(body.status)) {
      throw new ApiError(400, "Player verification status is invalid.");
    }
    if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 1000) {
      throw new ApiError(400, "Record a reason for the verification decision.");
    }
    await connect();
    const player = await Player.findById(playerId);
    if (!player) throw new ApiError(404, "Player not found.");
    const team = await Team.findById(player.teamId);
    if (!team) throw new ApiError(404, "Player not found.");
    await assertTeamOwnership(user, team, "review");
    if (![USER_ROLES.SYSTEM_OWNER, USER_ROLES.TOURNAMENT_ORGANIZER, USER_ROLES.MATCH_OFFICIAL].includes(user.role)) {
      throw new ApiError(403, "Only tournament organizers and match officials can verify players.");
    }
    if (
      body.status === "verified" &&
      player.duplicateReviewStatus === "flagged"
    ) {
      throw new ApiError(409, "Resolve the possible duplicate before verifying this player.");
    }
    const tournament = await Tournament.findById(player.tournamentId);
    if (!tournament) throw new ApiError(404, "Player not found.");
    if (
      body.status === "verified" &&
      (team.status !== "approved" ||
        tournament.paymentStatus !== "successful" ||
        tournament.approvalStatus !== "approved" ||
        !["approved", "active", "published"].includes(tournament.status))
    ) {
      throw new ApiError(409, "Players can only be verified for an approved team in a fee-cleared, approved tournament.");
    }

    player.status = body.status;
    player.reviewNotes = body.reason.trim();
    player.reviewedBy = user._id;
    player.reviewedAt = new Date();
    if (body.status === "verified") {
      if (!player.registrationNumber) {
        player.registrationNumber = createRegistrationNumber();
      }
      player.verifiedBy = user._id;
      player.verifiedAt = new Date();
      player.qrPassVersion = (player.qrPassVersion || 0) + 1;
    }
    await player.save();

    if (body.status !== "verified") {
      await Team.updateOne(
        { _id: team._id },
        { $pull: { lineupPlayerIds: player._id } }
      );
    }

    const result = { player: {
      _id: player._id,
      fullName: player.fullName,
      status: player.status,
      reviewNotes: player.reviewNotes,
      registrationNumber: player.registrationNumber,
      verifiedAt: player.verifiedAt,
    } };
    if (body.status === "verified") {
      result.pass = await createPlayerPass(player);
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: `player.${body.status}`,
      resourceType: "player",
      resourceId: player._id,
      metadata: {
        tournamentId: player.tournamentId,
        teamId: team._id,
        reason: player.reviewNotes,
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
