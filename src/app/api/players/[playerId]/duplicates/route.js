import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { playerId } = await params;
    if (!isValidObjectId(playerId)) throw new ApiError(404, "Player not found.");
    const body = await readJson(request);
    if (
      !["confirmed_duplicate", "not_duplicate"].includes(body.resolution) ||
      typeof body.notes !== "string" ||
      !body.notes.trim() ||
      body.notes.trim().length > 1000
    ) {
      throw new ApiError(400, "Choose a duplicate resolution and record review notes.");
    }

    await connect();
    const player = await Player.findById(playerId);
    if (!player) throw new ApiError(404, "Player not found.");
    if (player.duplicateReviewStatus !== "flagged") {
      throw new ApiError(409, "This player has no possible duplicate requiring review.");
    }
    const team = await Team.findById(player.teamId);
    if (!team) throw new ApiError(404, "Player not found.");
    await assertTeamOwnership(user, team, "review");
    if (![USER_ROLES.SYSTEM_OWNER, USER_ROLES.TOURNAMENT_ORGANIZER, USER_ROLES.MATCH_OFFICIAL].includes(user.role)) {
      throw new ApiError(403, "Only tournament organizers and match officials can review possible duplicates.");
    }

    player.duplicateReviewStatus = "reviewed";
    player.duplicateResolution = body.resolution;
    player.duplicateReviewNotes = body.notes.trim();
    player.duplicateReviewedBy = user._id;
    player.duplicateReviewedAt = new Date();
    if (body.resolution === "confirmed_duplicate") {
      player.status = "rejected";
      player.reviewNotes = body.notes.trim();
      player.reviewedBy = user._id;
      player.reviewedAt = new Date();
      await Team.updateOne(
        { _id: team._id },
        { $pull: { lineupPlayerIds: player._id } }
      );
    }
    await player.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: `player.duplicate_${body.resolution}`,
      resourceType: "player",
      resourceId: player._id,
      metadata: { teamId: team._id, notes: player.duplicateReviewNotes },
    });
    return NextResponse.json({
      player: {
        _id: player._id,
        fullName: player.fullName,
        status: player.status,
        duplicateReviewStatus: player.duplicateReviewStatus,
        duplicateResolution: player.duplicateResolution,
        duplicateReviewNotes: player.duplicateReviewNotes,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
