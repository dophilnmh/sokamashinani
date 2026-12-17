import { NextResponse } from "next/server";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { createPlayerWorkbook } from "@/app/lib/player-import.mjs";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { teamId } = await params;
    if (!isValidObjectId(teamId)) throw new ApiError(404, "Team not found.");
    await connect();
    const team = await Team.findById(teamId);
    if (!team) throw new ApiError(404, "Team not found.");
    await assertTeamOwnership(user, team, "manage");
    const workbook = createPlayerWorkbook();
    return new NextResponse(workbook, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="sokamashinani-player-template.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
