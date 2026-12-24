import { NextResponse } from "next/server";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requireRole } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { standaloneClock } from "@/app/lib/standalone-matches.mjs";
import { parseMatchInput } from "@/app/lib/standalone-match-input";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(request) {
  try {
    await requireRole(USER_ROLES.SYSTEM_OWNER);
    const matchId = new URL(request.url).searchParams.get("match");
    if (matchId && !isValidObjectId(matchId)) throw new ApiError(400, "Invalid match ID.");
    await connect();
    const matches = await StandaloneMatch.find(matchId ? { _id: matchId } : {})
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl")
      .sort({ kickoffAt: -1 })
      .limit(200)
      .lean();
    return NextResponse.json({
      matches: matches.map((match) => ({ ...match, ...standaloneClock(match) })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const data = parseMatchInput(await readJson(request));
    await connect();
    const teams = await StandaloneTeam.find({ _id: { $in: [data.homeTeamId, data.awayTeamId] }, deletedAt: null }).select("county subCounty").lean();
    if (teams.length !== 2) throw new ApiError(400, "Both teams must be registered.");
    const home = teams.find((team) => String(team._id) === String(data.homeTeamId).toLowerCase());
    const match = await StandaloneMatch.create({
      ...data,
      county: home.county,
      subCounty: home.subCounty,
      createdBy: actor._id,
    });
    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "standalone_match.created",
      resourceType: "standalone_match",
      resourceId: match._id,
      metadata: { kickoffAt: data.kickoffAt.toISOString() },
    });
    return NextResponse.json({ match }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
