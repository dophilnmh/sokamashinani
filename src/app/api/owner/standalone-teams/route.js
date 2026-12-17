import { NextResponse } from "next/server";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { apiErrorResponse, readJson } from "@/app/lib/api";
import { requireRole } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { parseTeamInput } from "@/app/lib/standalone-team-input";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET() {
  try {
    await requireRole(USER_ROLES.SYSTEM_OWNER);
    await connect();
    const teams = await StandaloneTeam.find({ deletedAt: null }).sort({ teamName: 1 }).lean();
    return NextResponse.json({ teams });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const teamData = parseTeamInput(await readJson(request));
    await connect();
    const team = await StandaloneTeam.create({
      ...teamData,
      createdBy: actor._id,
    });
    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "standalone_team.created",
      resourceType: "standalone_team",
      resourceId: team._id,
      metadata: { teamName: team.teamName },
    });
    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
