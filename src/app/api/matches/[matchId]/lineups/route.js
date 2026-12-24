import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertMatchControlAccess } from "@/app/lib/match-access";
import { getMatchClockSnapshot } from "@/app/lib/match-logic.mjs";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

function publicLineup(lineup) {
  return {
    starters: lineup?.starters || [],
    substitutes: lineup?.substitutes || [],
    captain: lineup?.captain || null,
    formation: lineup?.formation || "",
  };
}

function matchSummary(match) {
  return {
    _id: match._id,
    status: match.status,
    kickoffAt: match.kickoffAt,
    clock: getMatchClockSnapshot(match),
    published: match.published,
    homeTeam: match.homeTeamId,
    awayTeam: match.awayTeamId,
    matchSheetConfirmed: Boolean(match.matchSheetConfirmedAt),
  };
}

async function loadMatch(matchId) {
  const match = await Match.findById(matchId)
    .populate("homeTeamId", "teamName")
    .populate("awayTeamId", "teamName")
    .populate("homeLineup.starters", "fullName jerseyNumber playingPosition")
    .populate("homeLineup.substitutes", "fullName jerseyNumber playingPosition")
    .populate("homeLineup.captain", "fullName jerseyNumber")
    .populate("awayLineup.starters", "fullName jerseyNumber playingPosition")
    .populate("awayLineup.substitutes", "fullName jerseyNumber playingPosition")
    .populate("awayLineup.captain", "fullName jerseyNumber");
  return match;
}

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await loadMatch(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    if (match.published && match.matchSheetConfirmedAt) {
      const tournament = await Tournament.findOne({
        _id: match.tournamentId,
        paymentStatus: "successful",
        approvalStatus: "approved",
        status: { $in: ["approved", "active", "published", "completed"] },
      }).select("_id");
      if (!tournament) throw new ApiError(404, "Confirmed match lineups are not available.");
      return NextResponse.json({
        match: matchSummary(match),
        home: { team: match.homeTeamId, lineup: publicLineup(match.homeLineup) },
        away: { team: match.awayTeamId, lineup: publicLineup(match.awayLineup) },
      });
    }

    const user = await requireCurrentUser();
    if (user.role === USER_ROLES.TEAM_MANAGER) {
      const team = await Team.findOne({
        _id: { $in: [match.homeTeamId, match.awayTeamId] },
        managerUserId: user._id,
      }).select("_id");
      if (!team) throw new ApiError(404, "Match not found.");
      await assertMatchControlAccess(user, match, { team });
      const isHome = team._id.equals(match.homeTeamId);
      return NextResponse.json({
        match: matchSummary(match),
        teamId: team._id,
        home: isHome ? { team: match.homeTeamId, lineup: publicLineup(match.homeLineup) } : null,
        away: isHome ? null : { team: match.awayTeamId, lineup: publicLineup(match.awayLineup) },
        confirmed: false,
      });
    }
    await assertMatchControlAccess(user, match);
    return NextResponse.json({
      match: matchSummary(match),
      home: { team: match.homeTeamId, lineup: publicLineup(match.homeLineup) },
      away: { team: match.awayTeamId, lineup: publicLineup(match.awayLineup) },
      confirmed: false,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    const body = await readJson(request);
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    if (!isValidObjectId(body.teamId)) throw new ApiError(400, "Choose a valid team.");
    const home = match.homeTeamId.toString() === body.teamId;
    const away = match.awayTeamId?.toString() === body.teamId;
    if (!home && !away) throw new ApiError(400, "The team is not registered for this match.");
    const team = await Team.findOne({
      _id: body.teamId,
      tournamentId: match.tournamentId,
      status: "approved",
    });
    if (!team) throw new ApiError(409, "The team must be approved to submit a match lineup.");
    await assertMatchControlAccess(user, match, { team });
    const tournament = await Tournament.findById(match.tournamentId);
    if (
      !tournament ||
      tournament.paymentStatus !== "successful" ||
      tournament.approvalStatus !== "approved"
    ) {
      throw new ApiError(409, "The tournament must remain approved to submit match lineups.");
    }
    if (!["draft", "scheduled"].includes(match.status) || match.matchSheetConfirmedAt) {
      throw new ApiError(409, "Lineups can no longer be changed after match-sheet confirmation or kick-off.");
    }

    const starters = body.starterIds;
    const substitutes = body.substituteIds;
    const rosterLimit = tournament.matchRules?.squadSize || 18;
    if (
      !Array.isArray(starters) ||
      starters.length !== 11 ||
      !Array.isArray(substitutes) ||
      starters.length + substitutes.length > rosterLimit ||
      [...starters, ...substitutes].some((id) => !isValidObjectId(id)) ||
      new Set([...starters, ...substitutes]).size !== starters.length + substitutes.length ||
      !isValidObjectId(body.captainId) ||
      !starters.includes(body.captainId)
    ) {
      throw new ApiError(400, `Submit 11 unique starters, a captain, and up to ${rosterLimit - 11} substitutes.`);
    }
    if (
      body.formation !== undefined &&
      (typeof body.formation !== "string" ||
        body.formation.length > 30 ||
        (body.formation && !/^\d+(?:-\d+){1,4}$/.test(body.formation)))
    ) {
      throw new ApiError(400, "Formation must use a supported numeric format such as 4-3-3.");
    }
    const playerIds = [...starters, ...substitutes];
    const eligiblePlayers = await Player.find({
      _id: { $in: playerIds },
      tournamentId: match.tournamentId,
      teamId: team._id,
      status: "verified",
      duplicateReviewStatus: { $ne: "flagged" },
    }).select("_id");
    if (eligiblePlayers.length !== playerIds.length) {
      throw new ApiError(409, "Every selected player must be registered to this team, verified, and not suspended or under duplicate review.");
    }
    const lineupField = home ? "homeLineup" : "awayLineup";
    match[lineupField] = {
      starters,
      substitutes,
      captain: body.captainId,
      formation: body.formation?.trim() || "",
      submittedBy: user._id,
      submittedAt: new Date(),
    };
    match.matchSheetConfirmedBy = undefined;
    match.matchSheetConfirmedAt = undefined;
    await match.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "match.lineup_submitted",
      resourceType: "match",
      resourceId: match._id,
      metadata: { teamId: team._id, starterCount: starters.length, substituteCount: substitutes.length },
    });
    return NextResponse.json({ message: "Match lineup submitted." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    const body = await readJson(request);
    if (body.action !== "confirm") throw new ApiError(400, "Choose confirm to approve the final match sheet.");
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    const access = await assertMatchControlAccess(user, match);
    if (!["owner", "organizer", "match_official"].includes(access)) {
      throw new ApiError(403, "Only an assigned official or tournament organizer can confirm the match sheet.");
    }
    if (
      !["draft", "scheduled"].includes(match.status) ||
      match.homeLineup.starters.length !== 11 ||
      match.awayLineup.starters.length !== 11
    ) {
      throw new ApiError(409, "Both teams must submit a complete starting lineup before confirmation.");
    }
    const [tournament, teams, eligiblePlayers] = await Promise.all([
      Tournament.findById(match.tournamentId),
      Team.find({ _id: { $in: [match.homeTeamId, match.awayTeamId] }, status: "approved" })
        .select("_id"),
      Player.find({
        _id: {
          $in: [
            ...match.homeLineup.starters,
            ...match.homeLineup.substitutes,
            ...match.awayLineup.starters,
            ...match.awayLineup.substitutes,
          ],
        },
        tournamentId: match.tournamentId,
        status: "verified",
        duplicateReviewStatus: { $ne: "flagged" },
      }).select("_id teamId"),
    ]);
    if (
      !tournament ||
      tournament.paymentStatus !== "successful" ||
      tournament.approvalStatus !== "approved" ||
      teams.length !== 2
    ) {
      throw new ApiError(409, "Both teams and the tournament must remain approved to confirm the match sheet.");
    }
    const expectedPlayerCount =
      match.homeLineup.starters.length +
      match.homeLineup.substitutes.length +
      match.awayLineup.starters.length +
      match.awayLineup.substitutes.length;
    if (eligiblePlayers.length !== expectedPlayerCount) {
      throw new ApiError(409, "A selected player became ineligible; update both lineups before confirmation.");
    }
    match.homeLineup.confirmedBy = user._id;
    match.homeLineup.confirmedAt = new Date();
    match.awayLineup.confirmedBy = user._id;
    match.awayLineup.confirmedAt = new Date();
    match.matchSheetConfirmedBy = user._id;
    match.matchSheetConfirmedAt = new Date();
    await match.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "match.sheet_confirmed",
      resourceType: "match",
      resourceId: match._id,
    });
    return NextResponse.json({ message: "Final match sheet confirmed." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
