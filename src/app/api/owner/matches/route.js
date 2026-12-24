import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import Tournament from "@/app/models/Tournament";
import "@/app/models/Team";
import "@/app/models/StandaloneTeam";
import "@/app/models/Organization";
import "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireRole } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { standaloneClock } from "@/app/lib/standalone-matches.mjs";
import { ownerMatchCursorFilter, ownerMatchFilters, OWNER_MATCH_PAGE_SIZE, sortOwnerMatches } from "@/app/lib/owner-match-list.mjs";

export async function GET(request) {
  try {
    await requireRole(USER_ROLES.SYSTEM_OWNER);
    const params = new URL(request.url).searchParams;
    const view = params.get("view") || "today";
    if (!["today", "upcoming", "previous"].includes(view)) {
      throw new ApiError(400, "Choose upcoming, today, or previous matches.");
    }
    let cursor = null;
    if (params.has("cursor")) {
      try {
        cursor = JSON.parse(params.get("cursor"));
      } catch {
        throw new ApiError(400, "Invalid match cursor.");
      }
      if (!cursor || !isValidObjectId(cursor.id) ||
        !["standalone", "tournament"].includes(cursor.kind) ||
        typeof cursor.updatedAt !== "string" || !Number.isFinite(Date.parse(cursor.updatedAt))) {
        throw new ApiError(400, "Invalid match cursor.");
      }
    }
    await connect();
    const now = new Date();
    const filters = ownerMatchFilters(view, now);
    const [tournamentMatches, standaloneMatches, tournamentCount, standaloneCount, tournamentTotal] = await Promise.all([
      Match.find({ $and: [filters.tournament, ownerMatchCursorFilter(cursor, "tournament")] })
        .populate({ path: "tournamentId", select: "name createdBy", populate: { path: "createdBy", select: "name" } })
        .populate("organizationId", "name")
        .populate("homeTeamId", "teamName logoUrl")
        .populate("awayTeamId", "teamName logoUrl")
        .sort({ updatedAt: -1, _id: -1 }).limit(OWNER_MATCH_PAGE_SIZE + 1).lean(),
      StandaloneMatch.find({ $and: [filters.standalone, ownerMatchCursorFilter(cursor, "standalone")] })
        .populate("homeTeamId", "teamName logoUrl")
        .populate("awayTeamId", "teamName logoUrl")
        .populate("createdBy", "name")
        .sort({ updatedAt: -1, _id: -1 }).limit(OWNER_MATCH_PAGE_SIZE + 1).lean(),
      Match.countDocuments(filters.tournament),
      StandaloneMatch.countDocuments(filters.standalone),
      Tournament.countDocuments(),
    ]);
    const rows = [
      ...tournamentMatches.map((match) => ({ ...match, kind: "tournament" })),
      ...standaloneMatches.map((match) => ({ ...match, kind: "standalone", ...standaloneClock(match, now.getTime()) })),
    ].sort(sortOwnerMatches);
    const matches = rows.slice(0, OWNER_MATCH_PAGE_SIZE);
    const last = matches.at(-1);
    return NextResponse.json({
      matches,
      total: tournamentCount + standaloneCount,
      tournamentTotal,
      nextCursor: rows.length > OWNER_MATCH_PAGE_SIZE && last
        ? { updatedAt: last.updatedAt, id: last._id, kind: last.kind }
        : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
