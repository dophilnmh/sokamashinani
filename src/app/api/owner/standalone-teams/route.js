import { NextResponse } from "next/server";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import StandaloneFormation from "@/app/models/StandaloneFormation";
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
    const [teams, savedFormations] = await Promise.all([
      StandaloneTeam.find({ deletedAt: null }).sort({ teamName: 1 }).lean(),
      StandaloneFormation.find().sort({ formation: 1 }).lean(),
    ]);
    const formations = [...new Set(["4-3-3", ...savedFormations.map((item) => item.formation), ...teams.map((team) => team.formation)])].sort();
    return NextResponse.json({ teams, formations });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const teamData = parseTeamInput(await readJson(request));
    await connect();
    await StandaloneFormation.updateOne({ formation: teamData.formation }, { $setOnInsert: { formation: teamData.formation } }, { upsert: true });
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
