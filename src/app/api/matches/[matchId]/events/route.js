import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import MatchEvent from "@/app/models/MatchEvent";
import Player from "@/app/models/Player";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertMatchControlAccess } from "@/app/lib/match-access";
import { calculateMatchScore, getMatchClockSnapshot, getMatchPlayersOnPitch, GOAL_EVENTS } from "@/app/lib/match-logic.mjs";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

const EVENT_TYPES = new Set([
  "goal",
  "own_goal",
  "penalty_goal",
  "penalty_scored",
  "penalty_missed",
  "yellow_card",
  "red_card",
  "substitution",
  "injury",
]);
const CORRECTABLE_EVENT_TYPES = new Set([
  "goal",
  "own_goal",
  "penalty_goal",
  "penalty_scored",
  "penalty_missed",
  "yellow_card",
  "red_card",
  "injury",
]);
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;

async function recalculateScore(match) {
  const allEvents = await MatchEvent.find({ matchId: match._id }).lean();
  const score = calculateMatchScore(allEvents, match.homeTeamId, match.awayTeamId);
  match.homeScore = score.homeScore;
  match.awayScore = score.awayScore;
  await match.save();
}

async function applyCorrectionState(match, event, original, user, reason) {
  if (!original.voidedAt) {
    original.voidedAt = new Date();
    original.voidedBy = user._id;
    original.correctionReason = reason;
    await original.save();
  }
  if (match.status === "completed") {
    match.status = "full_time";
    match.clock.period = "full_time";
    match.clock.running = false;
    match.clock.startedAt = null;
    match.resultApproved = false;
    match.resultApprovedBy = undefined;
    match.resultApprovedAt = undefined;
    match.winnerTeamId = undefined;
  }
  await recalculateScore(match);
  event.controlAction = "correct_event";
  event.stateAfter = {
    status: match.status,
    clock: match.clock.toObject(),
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    winnerTeamId: match.winnerTeamId,
    resultApproved: match.resultApproved,
    resultApprovedBy: match.resultApprovedBy,
    resultApprovedAt: match.resultApprovedAt,
  };
  await event.save();
}

function getLineupForTeam(match, teamId) {
  if (match.homeTeamId.toString() === teamId.toString()) return match.homeLineup;
  if (match.awayTeamId?.toString() === teamId.toString()) return match.awayLineup;
  return null;
}

function assertEventAllowed(match, tournament) {
  if (!match.published || !match.matchSheetConfirmedAt) {
    throw new ApiError(409, "Publish the fixture and confirm both lineups before recording match events.");
  }
  if (
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved" ||
    !["approved", "active", "published"].includes(tournament.status)
  ) {
    throw new ApiError(409, "Match control is unavailable for this tournament.");
  }
  if (!["live", "paused", "half_time", "extra_time", "penalty_shootout"].includes(match.status)) {
    throw new ApiError(409, "Match events can only be recorded during an active match.");
  }
}

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    await assertMatchControlAccess(user, match);
    const events = await MatchEvent.find({ matchId: match._id })
      .populate("teamId", "teamName")
      .populate("creditedTeamId", "teamName")
      .populate("playerId", "fullName jerseyNumber")
      .populate("assistPlayerId", "fullName jerseyNumber")
      .populate("relatedPlayerId", "fullName jerseyNumber")
      .sort({ _id: 1 })
      .limit(1000)
      .lean();
    return NextResponse.json({
      events,
      clock: getMatchClockSnapshot(match),
      match: {
        _id: match._id,
        status: match.status,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    const body = await readJson(request);
    if (
      typeof body.idempotencyKey !== "string" ||
      !KEY_PATTERN.test(body.idempotencyKey) ||
      !EVENT_TYPES.has(body.type)
    ) {
      throw new ApiError(400, "Provide a supported event and unique idempotency key.");
    }
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    await assertMatchControlAccess(user, match);
    const previous = await MatchEvent.findOne({
      matchId: match._id,
      idempotencyKey: body.idempotencyKey,
    });
    if (previous) {
      if (GOAL_EVENTS.has(previous.type)) await recalculateScore(match);
      return NextResponse.json({
        event: previous,
        match: { _id: match._id, homeScore: match.homeScore, awayScore: match.awayScore },
        duplicate: true,
      });
    }

    const tournament = await Tournament.findById(match.tournamentId);
    if (!tournament) throw new ApiError(404, "Match not found.");
    assertEventAllowed(match, tournament);
    if (
      (["penalty_scored", "penalty_missed"].includes(body.type) && match.status !== "penalty_shootout") ||
      (match.status === "penalty_shootout" &&
        ["goal", "own_goal", "penalty_goal", "substitution"].includes(body.type))
    ) {
      throw new ApiError(409, "Use penalty-scored or penalty-missed events during a shootout.");
    }
    if (!isValidObjectId(body.teamId)) throw new ApiError(400, "Choose a valid match team.");
    const teamId = body.teamId;
    const lineup = getLineupForTeam(match, teamId);
    if (!lineup) throw new ApiError(400, "The selected team is not playing this match.");

    const eventHistory = await MatchEvent.find({ matchId: match._id }).sort({ _id: 1 }).lean();
    const { active, used } = getMatchPlayersOnPitch(lineup, eventHistory, teamId);
    const squadIds = new Set([
      ...(lineup.starters || []).map((id) => id.toString()),
      ...(lineup.substitutes || []).map((id) => id.toString()),
    ]);
    let player;
    let assistPlayer;
    let relatedPlayer;
    if ([
      "goal",
      "own_goal",
      "penalty_goal",
      "penalty_scored",
      "penalty_missed",
      "yellow_card",
      "red_card",
      "injury",
    ].includes(body.type)) {
      if (!isValidObjectId(body.playerId)) throw new ApiError(400, "Choose a valid player for this event.");
      const isActive = active.has(body.playerId);
      if (!isActive && body.type !== "injury") {
        throw new ApiError(409, "The selected player is not currently on the pitch.");
      }
      if (body.type === "injury" && !squadIds.has(body.playerId)) {
        throw new ApiError(409, "The injured player must be part of the confirmed match squad.");
      }
      player = await Player.findOne({
        _id: body.playerId,
        teamId,
        tournamentId: match.tournamentId,
        status: "verified",
        duplicateReviewStatus: { $ne: "flagged" },
      }).select("_id");
      if (!player) throw new ApiError(409, "The selected player is not eligible for this match.");
    }
    if (body.type === "substitution") {
      if (!isValidObjectId(body.playerId) || !isValidObjectId(body.relatedPlayerId)) {
        throw new ApiError(400, "Choose both the incoming and outgoing players.");
      }
      const substituteIds = new Set(
        (lineup.substitutes || []).map((id) => id.toString())
      );
      const wasUsed = used.has(body.playerId);
      if (
        !active.has(body.relatedPlayerId) ||
        !substituteIds.has(body.playerId) ||
        active.has(body.playerId) ||
        wasUsed
      ) {
        throw new ApiError(409, "The outgoing player must be on the pitch and the incoming player must be an unused substitute.");
      }
      const substitutionCount = eventHistory.filter(
        (event) => !event.voidedAt && event.type === "substitution" &&
          event.teamId?.toString() === teamId
      ).length;
      if (substitutionCount >= tournament.matchRules.substitutions) {
        throw new ApiError(409, "The team has reached its permitted number of substitutions.");
      }
      [player, relatedPlayer] = await Promise.all([
        Player.findOne({
          _id: body.playerId,
          teamId,
          tournamentId: match.tournamentId,
          status: "verified",
          duplicateReviewStatus: { $ne: "flagged" },
        }).select("_id"),
        Player.findOne({
          _id: body.relatedPlayerId,
          teamId,
          tournamentId: match.tournamentId,
          status: "verified",
          duplicateReviewStatus: { $ne: "flagged" },
        }).select("_id"),
      ]);
      if (!player || !relatedPlayer) throw new ApiError(409, "Both substitution players must be eligible.");
    }

    let creditedTeamId = teamId;
    if (body.type === "own_goal") {
      creditedTeamId =
        match.homeTeamId.toString() === teamId
          ? match.awayTeamId?.toString()
          : match.homeTeamId.toString();
    }
    if (body.type === "goal" && body.assistPlayerId) {
      if (!isValidObjectId(body.assistPlayerId) || !active.has(body.assistPlayerId)) {
        throw new ApiError(400, "Choose an eligible assisting player.");
      }
      if (body.assistPlayerId === body.playerId) {
        throw new ApiError(400, "A goal scorer cannot assist their own goal.");
      }
      assistPlayer = await Player.findOne({
        _id: body.assistPlayerId,
        teamId,
        tournamentId: match.tournamentId,
        status: "verified",
        duplicateReviewStatus: { $ne: "flagged" },
      }).select("_id");
      if (!assistPlayer) throw new ApiError(409, "The assist player is not eligible for this match.");
    }

    if (body.minute !== undefined &&
      (!Number.isInteger(body.minute) || body.minute < 0 || body.minute > 250)) {
      throw new ApiError(400, "The match minute must be a whole number between 0 and 250.");
    }
    const clock = getMatchClockSnapshot(match);
    const event = await MatchEvent.create({
      matchId: match._id,
      tournamentId: tournament._id,
      type: body.type,
      teamId,
      creditedTeamId,
      playerId: player?._id,
      assistPlayerId: assistPlayer?._id,
      relatedPlayerId: relatedPlayer?._id,
      period: match.clock.period,
      minute: body.minute ?? clock.minute,
      seconds: body.minute === undefined ? clock.seconds : 0,
      description: typeof body.description === "string" ? body.description.trim().slice(0, 500) : "",
      officialId: user._id,
      idempotencyKey: body.idempotencyKey,
    });
    if (GOAL_EVENTS.has(body.type)) {
      await recalculateScore(match);
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: `match.event_${body.type}`,
      resourceType: "match",
      resourceId: match._id,
      metadata: { eventId: event._id, teamId, playerId: player?._id },
    });
    return NextResponse.json({
      event,
      match: { _id: match._id, homeScore: match.homeScore, awayScore: match.awayScore },
    }, { status: 201 });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json({ error: "This event was already recorded." }, { status: 409 });
    }
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    const body = await readJson(request);
    const substitutionCorrection = ["correct_substitution", "delete_substitution"].includes(body.action);
    if (
      (!substitutionCorrection && body.action !== "correct_event") ||
      !isValidObjectId(body.eventId) ||
      typeof body.reason !== "string" ||
      !body.reason.trim() ||
      body.reason.trim().length > 1000 ||
      typeof body.idempotencyKey !== "string" ||
      !KEY_PATTERN.test(body.idempotencyKey) ||
      (!substitutionCorrection && !CORRECTABLE_EVENT_TYPES.has(body.replacement?.type))
    ) {
      throw new ApiError(400, "Provide a correction, replacement event, reason, and idempotency key.");
    }
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    await assertMatchControlAccess(user, match);
    const previousCorrection = await MatchEvent.findOne({
      matchId: match._id,
      idempotencyKey: body.idempotencyKey,
    });
    if (previousCorrection) {
      if (!previousCorrection.stateAfter && previousCorrection.correctsEventId) {
        const original = await MatchEvent.findOne({
          _id: previousCorrection.correctsEventId,
          matchId: match._id,
        });
        if (original) {
          await applyCorrectionState(
            match,
            previousCorrection,
            original,
            user,
            body.reason.trim()
          );
        }
      }
      return NextResponse.json({
        event: previousCorrection,
        match: { _id: match._id, homeScore: match.homeScore, awayScore: match.awayScore },
        duplicate: true,
      });
    }
    if (user.role === USER_ROLES.TEAM_MANAGER) {
      throw new ApiError(403, "Only organizers and assigned match officials can correct events.");
    }
    if (match.resultApproved) {
      const tournament = await Tournament.findById(match.tournamentId).select("competitionFormat");
      const downstreamExists = match.stage === "knockout"
        ? await Match.exists({
            tournamentId: match.tournamentId,
            stage: "knockout",
            roundNumber: match.roundNumber + 1,
          })
        : match.stage === "group_stage" &&
            tournament?.competitionFormat === "group_knockout"
          ? await Match.exists({
              tournamentId: match.tournamentId,
              stage: "knockout",
            })
          : false;
      if (downstreamExists) {
        throw new ApiError(
          409,
          "This result has already advanced the competition. Contact the system owner to resolve the downstream fixtures before correcting it."
        );
      }
    }
    const event = await MatchEvent.findOne({ _id: body.eventId, matchId: match._id });
    if (substitutionCorrection) {
      if (!event || event.voidedAt || event.type !== "substitution") {
        throw new ApiError(404, "Active substitution not found.");
      }
      const history = await MatchEvent.find({ matchId: match._id }).sort({ _id: 1 }).lean();
      const index = history.findIndex((item) => String(item._id) === String(event._id));
      const teamId = String(event.teamId);
      if (history.slice(index + 1).some((item) =>
        !item.voidedAt && String(item.teamId) === teamId && (item.playerId || item.relatedPlayerId)
      )) {
        throw new ApiError(409, "Correct later player events for this team before changing this substitution.");
      }
      let replacement = {};
      if (body.action === "correct_substitution") {
        const values = body.replacement || {};
        if (!isValidObjectId(values.playerId) || !isValidObjectId(values.relatedPlayerId) ||
            !Number.isInteger(values.minute) || values.minute < 0 || values.minute > 250) {
          throw new ApiError(400, "Choose both players and a valid match minute.");
        }
        const lineup = getLineupForTeam(match, teamId);
        const { active, used } = getMatchPlayersOnPitch(lineup, history.slice(0, index), teamId);
        const bench = new Set((lineup?.substitutes || []).map(String));
        if (!active.has(values.relatedPlayerId) || !bench.has(values.playerId) ||
            active.has(values.playerId) || used.has(values.playerId)) {
          throw new ApiError(409, "Choose an active player and an unused substitute from the confirmed match squad.");
        }
        const eligible = await Player.countDocuments({
          _id: { $in: [values.playerId, values.relatedPlayerId] },
          teamId,
          tournamentId: match.tournamentId,
          status: "verified",
          duplicateReviewStatus: { $ne: "flagged" },
        });
        if (eligible !== 2) throw new ApiError(409, "Both substitution players must be eligible.");
        replacement = {
          teamId,
          creditedTeamId: teamId,
          playerId: values.playerId,
          relatedPlayerId: values.relatedPlayerId,
          minute: values.minute,
          seconds: 0,
        };
      }
      const corrected = await MatchEvent.create({
        matchId: match._id,
        tournamentId: match.tournamentId,
        type: body.action === "correct_substitution" ? "substitution" : "event_corrected",
        period: event.period,
        minute: event.minute,
        seconds: event.seconds,
        ...replacement,
        description: body.reason.trim(),
        officialId: user._id,
        idempotencyKey: body.idempotencyKey,
        correctsEventId: event._id,
      });
      await applyCorrectionState(match, corrected, event, user, body.reason.trim());
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "match.event_corrected",
        resourceType: "match",
        resourceId: match._id,
        metadata: { originalEventId: event._id, correctedEventId: corrected._id, reason: body.reason.trim() },
      });
      return NextResponse.json({ event: corrected, correctedEventId: corrected._id });
    }
    if (!event || event.voidedAt || !CORRECTABLE_EVENT_TYPES.has(event.type)) {
      throw new ApiError(404, "Active player match event not found.");
    }
    const replacement = body.replacement;
    if (
      !isValidObjectId(replacement.teamId) ||
      !isValidObjectId(replacement.playerId) ||
      (replacement.minute !== undefined &&
        (!Number.isInteger(replacement.minute) || replacement.minute < 0 || replacement.minute > 250)) ||
      (replacement.seconds !== undefined &&
        (!Number.isInteger(replacement.seconds) || replacement.seconds < 0 || replacement.seconds > 59))
    ) {
      throw new ApiError(400, "Choose valid replacement event details.");
    }
    const eventPeriod = event.period || match.clock.period;
    if (
      (["penalty_scored", "penalty_missed"].includes(replacement.type) &&
        eventPeriod !== "penalty_shootout") ||
      (eventPeriod === "penalty_shootout" &&
        ["goal", "own_goal", "penalty_goal"].includes(replacement.type))
    ) {
      throw new ApiError(400, "Penalty events must remain within the penalty-shootout period.");
    }
    const lineup = getLineupForTeam(match, replacement.teamId);
    if (!lineup) throw new ApiError(400, "The replacement team is not playing this match.");
    const lineupPlayerIds = [
      ...(lineup.starters || []),
      ...(lineup.substitutes || []),
    ].map((id) => id.toString());
    if (!lineupPlayerIds.includes(replacement.playerId)) {
      throw new ApiError(409, "The replacement player must belong to the confirmed match squad.");
    }
    const player = await Player.findOne({
      _id: replacement.playerId,
      teamId: replacement.teamId,
      tournamentId: match.tournamentId,
      status: "verified",
      duplicateReviewStatus: { $ne: "flagged" },
    }).select("_id");
    if (!player) throw new ApiError(409, "The replacement player is not eligible for this match.");
    const creditedTeamId =
      replacement.type === "own_goal"
        ? match.homeTeamId.toString() === replacement.teamId
          ? match.awayTeamId
          : match.homeTeamId
        : replacement.teamId;
    const clock = getMatchClockSnapshot(match);
    const correctedEvent = await MatchEvent.create({
      matchId: match._id,
      tournamentId: match.tournamentId,
      type: replacement.type,
      teamId: replacement.teamId,
      creditedTeamId,
      playerId: player._id,
      period: eventPeriod,
      minute: Number.isInteger(replacement.minute) ? replacement.minute : clock.minute,
      seconds: Number.isInteger(replacement.seconds) ? replacement.seconds : clock.seconds,
      description: body.reason.trim(),
      officialId: user._id,
      idempotencyKey: body.idempotencyKey,
      correctsEventId: event._id,
    });
    await applyCorrectionState(
      match,
      correctedEvent,
      event,
      user,
      body.reason.trim()
    );
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "match.event_corrected",
      resourceType: "match",
      resourceId: match._id,
      metadata: { originalEventId: event._id, correctedEventId: correctedEvent._id, reason: body.reason.trim() },
    });
    return NextResponse.json({ event: correctedEvent, correctedEventId: correctedEvent._id });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json({ error: "This correction was already recorded." }, { status: 409 });
    }
    return apiErrorResponse(error);
  }
}
