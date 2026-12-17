import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { validatePlayerDetails } from "@/app/lib/competition-validation.mjs";
import {
  playerIdentityKey,
  serializePlayer,
  validatePlayerForTournament,
} from "@/app/lib/player-registration";
import { writeAuditLog } from "@/app/lib/audit";

const EDITABLE_FIELDS = [
  "fullName",
  "dateOfBirth",
  "gender",
  "identificationType",
  "identificationNumber",
  "jerseyNumber",
  "playingPosition",
  "nationality",
  "biography",
  "phone",
  "email",
  "photoUrl",
];

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { playerId } = await params;
    if (!isValidObjectId(playerId)) throw new ApiError(404, "Player not found.");
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "Player details must be provided as an object.");
    }
    const changedFields = Object.keys(body).filter((field) => EDITABLE_FIELDS.includes(field));
    if (!changedFields.length) throw new ApiError(400, "Provide at least one supported player change.");
    await connect();
    const player = await Player.findById(playerId).select("+identificationNumber");
    if (!player) throw new ApiError(404, "Player not found.");
    const team = await Team.findById(player.teamId);
    if (!team) throw new ApiError(404, "Player not found.");
    const access = await assertTeamOwnership(user, team, "manage");
    if (
      access === "team_manager" &&
      !["submitted", "under_review"].includes(player.status)
    ) {
      throw new ApiError(409, "Team managers may edit player profiles only before verification.");
    }
    const tournament = await Tournament.findById(player.tournamentId);
    if (!tournament) throw new ApiError(404, "Player not found.");

    const input = Object.fromEntries(
      EDITABLE_FIELDS.map((field) => [
        field,
        Object.hasOwn(body, field) ? body[field] : player[field] ?? "",
      ])
    );
    const { values, errors } = validatePlayerDetails(input, {
      requireIdentification: tournament.requirePlayerIdentification,
    });
    if (Object.keys(errors).length) {
      throw new ApiError(400, "Player details are invalid.", { fields: errors });
    }
    validatePlayerForTournament(values, tournament);

    const identityFingerprint = playerIdentityKey(values);
    const identityChanged = identityFingerprint !== player.identityFingerprint;
    if (
      await Player.exists({
        _id: { $ne: player._id },
        teamId: team._id,
        identityFingerprint,
      })
    ) {
      throw new ApiError(409, "This player is already registered for the team.");
    }
    if (
      await Player.exists({
        _id: { $ne: player._id },
        teamId: team._id,
        jerseyNumber: values.jerseyNumber,
      })
    ) {
      throw new ApiError(409, "This jersey number is already assigned to a player on the team.");
    }

    const possibleDuplicates = identityChanged
      ? await Player.find({
          tournamentId: tournament._id,
          teamId: { $ne: team._id },
          identityFingerprint,
        })
          .select("_id")
          .limit(10)
          .lean()
      : [];
    if (possibleDuplicates.length) {
      await Player.updateMany(
        { tournamentId: tournament._id, identityFingerprint },
        {
          $set: {
            duplicateReviewStatus: "flagged",
            duplicateReviewNotes: "Possible cross-team duplicate requires human review.",
          },
        }
      );
    }

    for (const field of EDITABLE_FIELDS) player[field] = values[field];
    player.identityFingerprint = identityFingerprint;
    if (identityChanged) {
      const wasSuspended = player.status === "suspended";
      if (!wasSuspended) {
        player.status = "submitted";
        player.reviewNotes = "";
      }
      player.reviewedBy = undefined;
      player.reviewedAt = undefined;
      player.verifiedBy = undefined;
      player.verifiedAt = undefined;
      player.registrationNumber = undefined;
      player.qrPassVersion = (player.qrPassVersion || 0) + 1;
      player.duplicateReviewStatus = possibleDuplicates.length ? "flagged" : "clear";
      player.duplicateReviewNotes = possibleDuplicates.length
        ? "Possible cross-team duplicate requires human review."
        : "";
      player.duplicateResolution = undefined;
      player.duplicateReviewedBy = undefined;
      player.duplicateReviewedAt = undefined;
    } else if (access === "team_manager") {
      player.status = "submitted";
      player.reviewNotes = "";
    }
    await player.save();

    if (identityChanged || access === "team_manager") {
      await Team.updateOne(
        { _id: team._id },
        { $pull: { lineupPlayerIds: player._id } }
      );
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: identityChanged ? "player.identity_updated" : "player.profile_updated",
      resourceType: "player",
      resourceId: player._id,
      metadata: {
        tournamentId: tournament._id,
        teamId: team._id,
        fields: changedFields.sort(),
        duplicateCount: possibleDuplicates.length,
      },
    });
    return NextResponse.json({ player: serializePlayer(player) });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "Jersey number or player registration already exists for this team." },
        { status: 409 }
      );
    }
    return apiErrorResponse(error);
  }
}
