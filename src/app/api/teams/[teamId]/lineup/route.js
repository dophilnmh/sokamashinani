import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { writeAuditLog } from "@/app/lib/audit";

export async function PUT(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    const body = await readJson(request);
    if (
      !Array.isArray(body.playerIds) ||
      body.playerIds.length > 40 ||
      body.playerIds.some((id) => !isValidObjectId(id)) ||
      new Set(body.playerIds).size !== body.playerIds.length
    ) {
      throw new ApiError(400, "Provide a unique list of valid player IDs.");
    }

    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "lineup");
    const tournament = await Tournament.findById(team.tournamentId);
    if (!tournament) throw new ApiError(404, "Team not found.");
    if (
      team.status !== "approved" ||
      tournament.paymentStatus !== "successful" ||
      tournament.approvalStatus !== "approved" ||
      !["approved", "active", "published"].includes(tournament.status)
    ) {
      throw new ApiError(409, "Lineups are available only for teams in an approved tournament.");
    }
    if (body.playerIds.length > tournament.maxPlayersPerTeam) {
      throw new ApiError(400, `The lineup cannot exceed ${tournament.maxPlayersPerTeam} players.`);
    }

    const selectedPlayers = await Player.find({
      _id: { $in: body.playerIds },
      teamId: team._id,
    }).select("_id fullName status duplicateReviewStatus");
    if (selectedPlayers.length !== body.playerIds.length) {
      throw new ApiError(400, "Every selected player must belong to this team.");
    }
    const ineligiblePlayers = selectedPlayers
      .filter(
        (player) =>
          player.status !== "verified" ||
          player.duplicateReviewStatus === "flagged"
      )
      .map((player) => ({
        id: player._id,
        fullName: player.fullName,
        status: player.status,
        duplicateReviewStatus: player.duplicateReviewStatus,
      }));
    if (ineligiblePlayers.length) {
      throw new ApiError(409, "Unverified or duplicate-flagged players cannot be selected in an official lineup.", {
        players: ineligiblePlayers,
      });
    }

    const update = await Team.updateOne(
      { _id: team._id, status: "approved" },
      {
        $set: {
          lineupPlayerIds: body.playerIds,
          lineupUpdatedBy: user._id,
          lineupUpdatedAt: new Date(),
        },
      }
    );
    if (!update.matchedCount) throw new ApiError(409, "Team status changed; reload and try again.");

    const stillEligible = await Player.find({
      _id: { $in: body.playerIds },
      teamId: team._id,
      status: "verified",
      duplicateReviewStatus: { $ne: "flagged" },
    }).select("_id");
    if (stillEligible.length !== body.playerIds.length) {
      const eligibleIds = new Set(stillEligible.map(({ _id }) => _id.toString()));
      await Team.updateOne(
        { _id: team._id },
        { $pull: { lineupPlayerIds: { $nin: [...eligibleIds] } } }
      );
      throw new ApiError(409, "A selected player became ineligible. Review the lineup and try again.");
    }

    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "team.lineup_updated",
      resourceType: "team",
      resourceId: team._id,
      metadata: { tournamentId: tournament._id, playerCount: body.playerIds.length },
    });
    return NextResponse.json({ playerIds: body.playerIds });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
