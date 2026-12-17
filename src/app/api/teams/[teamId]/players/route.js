import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import {
  assertTeamCanRegisterPlayers,
  assertTeamOwnership,
} from "@/app/lib/competition-auth";
import { validatePlayerDetails } from "@/app/lib/competition-validation.mjs";
import {
  playerIdentityKey,
  serializePlayer,
  validatePlayerForTournament,
} from "@/app/lib/player-registration";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "read");
    const players = await Player.find({ teamId: team._id })
      .select("-identityFingerprint")
      .sort({ jerseyNumber: 1, fullName: 1 })
      .lean();
    return NextResponse.json({ players: players.map(serializePlayer) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    const body = await readJson(request);
    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "manage");
    const tournament = await Tournament.findById(team.tournamentId);
    if (!tournament) throw new ApiError(404, "Team not found.");
    await assertTeamCanRegisterPlayers(team, tournament);

    const { values, errors } = validatePlayerDetails(body, {
      requireIdentification: tournament.requirePlayerIdentification,
    });
    if (Object.keys(errors).length) {
      throw new ApiError(400, "Player details are invalid.", { fields: errors });
    }
    validatePlayerForTournament(values, tournament);

    const activePlayers = { status: { $nin: ["rejected", "suspended"] } };
    const [teamPlayerCount, tournamentPlayerCount] = await Promise.all([
      Player.countDocuments({ teamId: team._id, ...activePlayers }),
      Player.countDocuments({ tournamentId: tournament._id, ...activePlayers }),
    ]);
    if (teamPlayerCount >= tournament.maxPlayersPerTeam) {
      throw new ApiError(409, "The team has reached its player limit.");
    }
    if (tournamentPlayerCount >= tournament.hostingPackageSnapshot.maximumPlayers) {
      throw new ApiError(409, "The tournament package has reached its total player limit.");
    }

    const identityFingerprint = playerIdentityKey(values);
    if (
      await Player.exists({
        teamId: team._id,
        identityFingerprint,
      })
    ) {
      throw new ApiError(409, "This player is already registered for the team.");
    }
    const player = await Player.create({
      ...values,
      tournamentId: tournament._id,
      teamId: team._id,
      organizationId: tournament.organizationId,
      identityFingerprint,
      status: "submitted",
      duplicateReviewStatus: "clear",
      createdBy: user._id,
    });
    const possibleDuplicates = await Player.find({
      tournamentId: tournament._id,
      teamId: { $ne: team._id },
      identityFingerprint,
    })
      .select("_id")
      .limit(10)
      .lean();
    if (possibleDuplicates.length) {
      await Player.updateMany(
        {
          tournamentId: tournament._id,
          identityFingerprint,
        },
        {
          $set: {
            duplicateReviewStatus: "flagged",
            duplicateReviewNotes: "Possible cross-team duplicate requires human review.",
          },
        }
      );
      player.duplicateReviewStatus = "flagged";
      player.duplicateReviewNotes = "Possible cross-team duplicate requires human review.";
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: possibleDuplicates.length ? "player.submitted_duplicate_flagged" : "player.submitted",
      resourceType: "player",
      resourceId: player._id,
      metadata: {
        tournamentId: tournament._id,
        teamId: team._id,
        duplicateCount: possibleDuplicates.length,
      },
    });
    return NextResponse.json({ player: serializePlayer(player) }, { status: 201 });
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
