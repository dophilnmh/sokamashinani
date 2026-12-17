import { NextResponse } from "next/server";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { verifyPlayerPass } from "@/app/lib/player-pass";

export async function GET(request) {
  try {
    const search = new URL(request.url).searchParams;
    const pass = search.get("pass");
    const playerNumber = search.get("number")?.trim().toUpperCase();
    let player;
    if (pass) {
      const verifiedPass = verifyPlayerPass(pass);
      if (!verifiedPass) throw new ApiError(404, "Player pass is invalid.");
      await connect();
      player = await Player.findOne({
        _id: verifiedPass.playerId,
        registrationNumber: verifiedPass.registrationNumber,
        qrPassVersion: verifiedPass.version,
      });
    } else if (playerNumber && /^LS-\d{4}-[A-F0-9]{16}$/.test(playerNumber)) {
      await connect();
      player = await Player.findOne({ registrationNumber: playerNumber });
    } else {
      throw new ApiError(400, "Enter a valid player registration number or QR pass.");
    }
    if (!player) throw new ApiError(404, "No player matches this pass or registration number.");
    const [team, tournament] = await Promise.all([
      Team.findById(player.teamId).select("teamName status"),
      Tournament.findById(player.tournamentId).select("name status paymentStatus approvalStatus"),
    ]);
    if (!team || !tournament) throw new ApiError(404, "Player record is unavailable.");
    const eligible =
      player.status === "verified" &&
      player.duplicateReviewStatus !== "flagged" &&
      team.status === "approved" &&
      tournament.paymentStatus === "successful" &&
      tournament.approvalStatus === "approved" &&
      ["approved", "active", "published"].includes(tournament.status);
    return NextResponse.json({
      player: {
        fullName: player.fullName,
        registrationNumber: player.registrationNumber,
        status: player.status,
        team: team.teamName,
        tournament: tournament.name,
        eligible,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
