import { NextResponse } from "next/server";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import StandaloneFormation from "@/app/models/StandaloneFormation";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requireRole } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { parseTeamInput } from "@/app/lib/standalone-team-input";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    const body = await readJson(request);
    await connect();
    const team = await StandaloneTeam.findOne({ _id: teamId, deletedAt: null });
    if (!team) throw new ApiError(404, "Team not found.");
    team.set(parseTeamInput(body, team.players));
    await StandaloneFormation.updateOne({ formation: team.formation }, { $setOnInsert: { formation: team.formation } }, { upsert: true });
    await team.save();
    await writeAuditLog({ actorId: actor._id, actorRole: actor.role, action: "standalone_team.updated", resourceType: "standalone_team", resourceId: teamId });
    return NextResponse.json({ team });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    await connect();
    if (await StandaloneMatch.exists({ $or: [{ homeTeamId: teamId }, { awayTeamId: teamId }] })) {
      throw new ApiError(409, "Teams used by a match cannot be deleted.");
    }
    const team = await StandaloneTeam.findOneAndUpdate({ _id: teamId, deletedAt: null }, { deletedAt: new Date() }, { new: true });
    if (!team) throw new ApiError(404, "Team not found.");
    await writeAuditLog({ actorId: actor._id, actorRole: actor.role, action: "standalone_team.deleted", resourceType: "standalone_team", resourceId: teamId });
    return NextResponse.json({ message: "Team deleted." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
