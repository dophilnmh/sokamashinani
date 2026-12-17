import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import {
  assertTeamCanRegisterPlayers,
  assertTeamOwnership,
} from "@/app/lib/competition-auth";
import { fingerprintPlayerIdentity } from "@/app/lib/competition-validation.mjs";
import { readPlayerWorkbook } from "@/app/lib/player-import.mjs";
import { validatePlayerForTournament } from "@/app/lib/player-registration";
import { writeAuditLog } from "@/app/lib/audit";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ACTIVE_PLAYER_FILTER = { status: { $nin: ["rejected", "suspended"] } };

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    const formData = await request.formData();
    const file = formData.get("file");
    const mode = formData.get("mode");
    if (
      !file ||
      typeof file.arrayBuffer !== "function" ||
      typeof file.name !== "string" ||
      !file.name.toLowerCase().endsWith(".xlsx") ||
      file.size < 1 ||
      file.size > MAX_FILE_BYTES
    ) {
      throw new ApiError(400, "Upload an .xlsx workbook no larger than 2 MB.");
    }
    if (!["validate", "commit"].includes(mode)) {
      throw new ApiError(400, "Choose validate or commit mode.");
    }

    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "manage");
    const tournament = await Tournament.findById(team.tournamentId);
    if (!tournament) throw new ApiError(404, "Team not found.");
    await assertTeamCanRegisterPlayers(team, tournament);

    const workbook = readPlayerWorkbook(
      Buffer.from(await file.arrayBuffer()),
      { requireIdentification: tournament.requirePlayerIdentification }
    );
    const errors = [...workbook.errors];
    const candidates = workbook.rows.map(({ row, values }) => ({
      row,
      values,
      identityFingerprint: fingerprintPlayerIdentity(values),
    }));

    for (const candidate of candidates) {
      try {
        validatePlayerForTournament(candidate.values, tournament);
      } catch (error) {
        const fields = error?.details?.fields || { row: error.message };
        for (const [field, message] of Object.entries(fields)) {
          errors.push({ row: candidate.row, field, message });
        }
      }
    }

    const jerseyRows = new Map();
    const identityRows = new Map();
    for (const candidate of candidates) {
      const jerseyKey = String(candidate.values.jerseyNumber);
      if (jerseyRows.has(jerseyKey)) {
        errors.push({
          row: candidate.row,
          field: "jerseyNumber",
          message: `Jersey number duplicates workbook row ${jerseyRows.get(jerseyKey)}.`,
        });
      } else {
        jerseyRows.set(jerseyKey, candidate.row);
      }
      if (identityRows.has(candidate.identityFingerprint)) {
        errors.push({
          row: candidate.row,
          field: "fullName",
          message: `Possible duplicate in workbook row ${identityRows.get(candidate.identityFingerprint)}; review the rows before importing.`,
        });
      } else {
        identityRows.set(candidate.identityFingerprint, candidate.row);
      }
    }

    const [existingJerseys, existingIdentityRecords, teamCount, tournamentCount] =
      await Promise.all([
        Player.find({
          teamId: team._id,
          jerseyNumber: { $in: candidates.map(({ values }) => values.jerseyNumber) },
          ...ACTIVE_PLAYER_FILTER,
        })
          .select("jerseyNumber")
          .lean(),
        Player.find({
          tournamentId: tournament._id,
          identityFingerprint: {
            $in: candidates.map(({ identityFingerprint }) => identityFingerprint),
          },
        })
          .select("identityFingerprint teamId")
          .populate("teamId", "teamName")
          .lean(),
        Player.countDocuments({ teamId: team._id, ...ACTIVE_PLAYER_FILTER }),
        Player.countDocuments({ tournamentId: tournament._id, ...ACTIVE_PLAYER_FILTER }),
      ]);

    const duplicateWarnings = [];
    for (const candidate of candidates) {
      if (existingJerseys.some((record) => record.jerseyNumber === candidate.values.jerseyNumber)) {
        errors.push({
          row: candidate.row,
          field: "jerseyNumber",
          message: "This jersey number is already registered for the team.",
        });
      }
      const identityMatches = existingIdentityRecords.filter(
        (record) =>
          record.identityFingerprint === candidate.identityFingerprint &&
          record.teamId?._id?.toString() !== team._id.toString()
      );
      if (existingIdentityRecords.some(
        (record) =>
          record.identityFingerprint === candidate.identityFingerprint &&
          record.teamId?._id?.toString() === team._id.toString()
      )) {
        errors.push({
          row: candidate.row,
          field: "fullName",
          message: "This player is already registered for the team.",
        });
      }
      if (identityMatches.length) {
        duplicateWarnings.push({
          row: candidate.row,
          possibleTeams: identityMatches.map((record) => record.teamId?.teamName || "Other team"),
        });
      }
    }

    if (
      teamCount + candidates.length > tournament.maxPlayersPerTeam ||
      tournamentCount + candidates.length > tournament.hostingPackageSnapshot.maximumPlayers
    ) {
      errors.push({
        row: 0,
        field: "capacity",
        message: "The import exceeds the remaining team or tournament player limit.",
      });
    }

    const report = {
      validRowCount: candidates.length - new Set(errors.filter((error) => error.row > 0).map((error) => error.row)).size,
      totalRows: candidates.length,
      errors,
      duplicateWarnings,
      readyForImport: errors.length === 0,
    };
    if (mode === "validate" || errors.length) {
      return NextResponse.json({ report }, { status: errors.length ? 422 : 200 });
    }

    const duplicateFingerprints = new Set(duplicateWarnings.map((warning) => {
      const row = candidates.find((candidate) => candidate.row === warning.row);
      return row?.identityFingerprint;
    }));
    const documents = candidates.map(({ values, identityFingerprint }) => ({
      ...values,
      tournamentId: tournament._id,
      teamId: team._id,
      organizationId: tournament.organizationId,
      identityFingerprint,
      status: "submitted",
      duplicateReviewStatus: duplicateFingerprints.has(identityFingerprint) ? "flagged" : "clear",
      duplicateReviewNotes: duplicateFingerprints.has(identityFingerprint)
        ? "Possible cross-team duplicate requires human review."
        : "",
      createdBy: user._id,
    }));
    const players = await Player.insertMany(documents, { ordered: true });

    const importedFingerprints = [...new Set(
      candidates.map(({ identityFingerprint }) => identityFingerprint)
    )];
    const importedRecords = await Player.find({
      tournamentId: tournament._id,
      identityFingerprint: { $in: importedFingerprints },
    }).select("identityFingerprint teamId").lean();
    const teamsByIdentity = new Map();
    for (const record of importedRecords) {
      const identity = record.identityFingerprint;
      if (!teamsByIdentity.has(identity)) teamsByIdentity.set(identity, new Set());
      teamsByIdentity.get(identity).add(record.teamId.toString());
    }
    const confirmedPossibleDuplicates = new Set(
      [...teamsByIdentity.entries()]
        .filter(([, teamIds]) => teamIds.size > 1)
        .map(([identity]) => identity)
    );
    if (confirmedPossibleDuplicates.size) {
      await Player.updateMany(
        {
          tournamentId: tournament._id,
          identityFingerprint: { $in: [...confirmedPossibleDuplicates] },
        },
        {
          $set: {
            duplicateReviewStatus: "flagged",
            duplicateReviewNotes: "Possible cross-team duplicate requires human review.",
          },
        }
      );
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "players.bulk_submitted",
      resourceType: "team",
      resourceId: team._id,
      metadata: {
        tournamentId: tournament._id,
        playerCount: players.length,
        duplicateWarningCount: confirmedPossibleDuplicates.size,
      },
    });
    return NextResponse.json({
      importedCount: players.length,
      duplicateWarnings,
      players: players.map((player) => ({
        _id: player._id,
        fullName: player.fullName,
        jerseyNumber: player.jerseyNumber,
        status: player.status,
        duplicateReviewStatus: player.duplicateReviewStatus,
      })),
    }, { status: 201 });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "A jersey number became unavailable. Validate the workbook again." },
        { status: 409 }
      );
    }
    return apiErrorResponse(error);
  }
}
