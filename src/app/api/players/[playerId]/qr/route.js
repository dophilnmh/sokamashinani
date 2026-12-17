import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { createPlayerPass } from "@/app/lib/player-pass";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { playerId } = await params;
    if (!isValidObjectId(playerId)) throw new ApiError(404, "Player not found.");
    await connect();
    const player = await Player.findById(playerId);
    if (!player) throw new ApiError(404, "Player not found.");
    const team = await Team.findById(player.teamId);
    if (!team) throw new ApiError(404, "Player not found.");
    await assertTeamOwnership(user, team, "read");
    return NextResponse.json({ pass: await createPlayerPass(player) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
