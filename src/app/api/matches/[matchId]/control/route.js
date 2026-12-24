import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import MatchEvent from "@/app/models/MatchEvent";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { assertMatchControlAccess } from "@/app/lib/match-access";
import { transitionClock } from "@/app/lib/match-clock.mjs";
import {
  calculateMatchScore,
  calculatePenaltyScore,
  getMatchClockSnapshot,
} from "@/app/lib/match-logic.mjs";
import { advanceTournamentBracket } from "@/app/lib/match-progression";
import { writeAuditLog } from "@/app/lib/audit";

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const PERIODS = new Set([
  "first_half",
  "half_time",
  "second_half",
  "extra_time_first_half",
  "extra_time_half",
  "extra_time_second_half",
  "penalty_shootout",
  "full_time",
]);

async function restoreLatestControlState(match) {
  const latest = await MatchEvent.findOne({
    matchId: match._id,
    controlAction: { $exists: true },
    stateAfter: { $exists: true },
  })
    .sort({ _id: -1 })
    .lean();
  if (!latest?.stateAfter) return;
  const state = latest.stateAfter;
  const clockIsSame =
    JSON.stringify(match.clock.toObject()) === JSON.stringify(state.clock);
  const stateIsSame =
    match.status === state.status &&
    clockIsSame &&
    match.homeScore === state.homeScore &&
    match.awayScore === state.awayScore &&
    String(match.winnerTeamId || "") === String(state.winnerTeamId || "") &&
    match.resultApproved === state.resultApproved;
  if (
    stateIsSame &&
    new Date(latest.createdAt).getTime() <= new Date(match.updatedAt).getTime()
  ) {
    return;
  }
  match.status = state.status;
  match.clock = state.clock;
  match.homeScore = state.homeScore;
  match.awayScore = state.awayScore;
  match.winnerTeamId = state.winnerTeamId;
  match.resultApproved = state.resultApproved;
  match.resultApprovedBy = state.resultApprovedBy;
  match.resultApprovedAt = state.resultApprovedAt;
  if (latest.controlAction !== "award_walkover") {
    const events = await MatchEvent.find({ matchId: match._id }).lean();
    const score = calculateMatchScore(events, match.homeTeamId, match.awayTeamId);
    match.homeScore = score.homeScore;
    match.awayScore = score.awayScore;
  }
  await match.save();
}

function assertCanControlTournament(match, tournament, requireSheet = true) {
  if (
    !match.published ||
    (requireSheet && !match.matchSheetConfirmedAt) ||
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved" ||
    !["approved", "active", "published"].includes(tournament.status)
  ) {
    throw new ApiError(409, "Publish the fixture and confirm the match sheet before match control.");
  }
}

function controlEventType(action) {
  return {
    start: "match_started",
    pause: "paused",
    resume: "resumed",
    half_time: "half_time",
    second_half: "second_half",
    extra_time: "extra_time",
    extra_time_half: "extra_time",
    extra_time_second_half: "extra_time",
    penalty_shootout: "penalty_shootout",
    full_time: "full_time",
    finalize: "full_time",
    award_walkover: "walkover",
    postpone: "postponed",
    correct_time: "event_corrected",
    injury_time: "injury_time",
  }[action];
}

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) throw new ApiError(404, "Match not found.");
    await connect();
    const match = await Match.findById(matchId)
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl");
    if (!match) throw new ApiError(404, "Match not found.");
    await assertMatchControlAccess(user, match);
    await restoreLatestControlState(match);
    const events = await MatchEvent.find({ matchId: match._id })
      .populate("playerId", "fullName jerseyNumber")
      .populate("assistPlayerId", "fullName jerseyNumber")
      .populate("relatedPlayerId", "fullName jerseyNumber")
      .populate("officialId", "name")
      .populate("voidedBy", "name")
      .sort({ _id: 1 })
      .limit(1000)
      .lean();
    const penaltyScore = calculatePenaltyScore(
      events,
      match.homeTeamId,
      match.awayTeamId
    );
    return NextResponse.json({
      match,
      events,
      penaltyScore,
      clock: getMatchClockSnapshot(match),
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
      typeof body.action !== "string"
    ) {
      throw new ApiError(400, "Provide a supported match-control action and unique idempotency key.");
    }
    await connect();
    const match = await Match.findById(matchId);
    if (!match) throw new ApiError(404, "Match not found.");
    await assertMatchControlAccess(user, match);
    await restoreLatestControlState(match);
    const priorEvent = await MatchEvent.findOne({
      matchId: match._id,
      idempotencyKey: body.idempotencyKey,
    });
    if (priorEvent) {
      if (match.status === "completed") {
        const tournament = await Tournament.findById(match.tournamentId);
        if (tournament) await advanceTournamentBracket(match, tournament);
      }
      return NextResponse.json({
        match,
        event: priorEvent,
        clock: getMatchClockSnapshot(match),
        duplicate: true,
      });
    }
    const tournament = await Tournament.findById(match.tournamentId);
    if (!tournament) throw new ApiError(404, "Match not found.");
    assertCanControlTournament(
      match,
      tournament,
      !["postpone", "award_walkover"].includes(body.action)
    );
    const now = new Date();
    const clockBefore = getMatchClockSnapshot(match, now.getTime());
    const clock = { ...match.clock.toObject() };
    const action = body.action;
    let eventMinute = clockBefore.minute;
    let eventSeconds = clockBefore.seconds;
    let description = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

    if (action === "start") {
      if (match.status !== "scheduled" || clock.period !== "pre_match") {
        throw new ApiError(409, "Only a scheduled match can be started.");
      }
      Object.assign(clock, transitionClock(clock, "start", now), { period: "first_half" });
      match.status = "live";
    } else if (action === "pause") {
      if (!["live", "extra_time"].includes(match.status) || !clock.running) {
        throw new ApiError(409, "Only a running match can be paused.");
      }
      Object.assign(clock, transitionClock(clock, "pause", now));
      match.status = "paused";
    } else if (action === "resume") {
      if (match.status !== "paused" || !["first_half", "second_half", "extra_time_first_half", "extra_time_second_half"].includes(clock.period)) {
        throw new ApiError(409, "Only a paused playing period can be resumed.");
      }
      Object.assign(clock, transitionClock(clock, "resume", now));
      match.status = clock.period.startsWith("extra_time") ? "extra_time" : "live";
    } else if (action === "half_time") {
      if (match.status !== "live" || clock.period !== "first_half") {
        throw new ApiError(409, "Half-time can only follow the first half.");
      }
      Object.assign(clock, transitionClock(clock, "pause", now), { period: "half_time" });
      match.status = "half_time";
    } else if (action === "second_half") {
      if (match.status !== "half_time" || clock.period !== "half_time") {
        throw new ApiError(409, "The second half can only start after half-time.");
      }
      Object.assign(clock, transitionClock(clock, "second_half", now), { period: "second_half" });
      clock.injuryTimeMinutes = 0;
      match.status = "live";
    } else if (action === "extra_time") {
      if (
        match.stage !== "knockout" ||
        match.status !== "full_time" ||
        match.homeScore !== match.awayScore ||
        tournament.matchRules.extraTimeMinutes < 1
      ) {
        throw new ApiError(409, "Extra time requires a tied full-time score and tournament extra-time rules.");
      }
      Object.assign(clock, transitionClock(clock, "extra_time", now), {
        period: "extra_time_first_half",
      });
      clock.injuryTimeMinutes = 0;
      match.status = "extra_time";
    } else if (action === "extra_time_half") {
      if (match.status !== "extra_time" || clock.period !== "extra_time_first_half") {
        throw new ApiError(409, "The extra-time interval follows the first extra-time half.");
      }
      Object.assign(clock, transitionClock(clock, "pause", now), { period: "extra_time_half" });
    } else if (action === "extra_time_second_half") {
      if (match.status !== "extra_time" || clock.period !== "extra_time_half") {
        throw new ApiError(409, "The second extra-time half follows the interval.");
      }
      Object.assign(clock, transitionClock(clock, "resume", now), {
        period: "extra_time_second_half",
      });
      clock.injuryTimeMinutes = 0;
    } else if (action === "penalty_shootout") {
      if (
        match.stage !== "knockout" ||
        match.status !== "full_time" ||
        match.homeScore !== match.awayScore ||
        !tournament.matchRules.penaltiesEnabled
      ) {
        throw new ApiError(409, "A penalty shootout requires a tied score and enabled tournament rules.");
      }
      Object.assign(clock, transitionClock(clock, "pause", now), { period: "penalty_shootout" });
      match.status = "penalty_shootout";
    } else if (action === "full_time") {
      if (
        !["live", "extra_time"].includes(match.status) ||
        !["second_half", "extra_time_second_half"].includes(clock.period)
      ) {
        throw new ApiError(409, "Full-time can only follow the second half or second extra-time half.");
      }
      Object.assign(clock, transitionClock(clock, "pause", now), { period: "full_time" });
      match.status = "full_time";
    } else if (action === "injury_time") {
      if (
        !Number.isInteger(body.minutes) ||
        body.minutes < 0 ||
        body.minutes > 30 ||
        !["live", "extra_time"].includes(match.status)
      ) {
        throw new ApiError(400, "Set injury time from 0 to 30 minutes during a playing period.");
      }
      clock.injuryTimeMinutes = body.minutes;
      description = `${body.minutes} minute(s) of injury time`;
    } else if (action === "correct_time") {
      if (
        !Number.isInteger(body.elapsedSeconds) ||
        body.elapsedSeconds < 0 ||
        body.elapsedSeconds > 15_000 ||
        !PERIODS.has(body.period) ||
        !["live", "paused", "half_time", "extra_time", "full_time", "penalty_shootout"].includes(match.status) ||
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        body.reason.trim().length > 1000
      ) {
        throw new ApiError(400, "Provide a valid corrected period, elapsed time, and reason.");
      }
      clock.accumulatedSeconds = body.elapsedSeconds;
      clock.period = body.period;
      if (body.period === "half_time") {
        clock.running = false;
        match.status = "half_time";
      } else if (body.period === "full_time") {
        clock.running = false;
        match.status = "full_time";
      } else if (body.period === "penalty_shootout") {
        clock.running = false;
        match.status = "penalty_shootout";
      } else if (body.period === "extra_time_half") {
        clock.running = false;
        match.status = "extra_time";
      } else if (match.status === "paused") {
        clock.running = false;
      } else {
        clock.running = true;
        match.status = body.period.startsWith("extra_time")
          ? "extra_time"
          : "live";
      }
      clock.startedAt = clock.running ? now : null;
      description = `Clock corrected to ${body.elapsedSeconds} seconds in ${body.period}: ${body.reason.trim()}`;
      eventMinute = Math.floor(body.elapsedSeconds / 60);
      eventSeconds = body.elapsedSeconds % 60;
    } else if (action === "postpone") {
      if (match.status !== "scheduled" || typeof body.reason !== "string" || !body.reason.trim()) {
        throw new ApiError(409, "Only an upcoming match can be postponed; provide a reason.");
      }
      match.status = "postponed";
      match.published = false;
      description = body.reason.trim().slice(0, 500);
    } else if (action === "award_walkover") {
      if (
        match.status !== "scheduled" ||
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        !isValidObjectId(body.winnerTeamId) ||
        ![match.homeTeamId.toString(), match.awayTeamId?.toString()].includes(body.winnerTeamId)
      ) {
        throw new ApiError(400, "Choose a scheduled match winner and provide the walkover reason.");
      }
      match.winnerTeamId = body.winnerTeamId;
      match.homeScore =
        body.winnerTeamId === match.homeTeamId.toString()
          ? tournament.matchRules.walkoverGoals
          : 0;
      match.awayScore =
        body.winnerTeamId === match.awayTeamId?.toString()
          ? tournament.matchRules.walkoverGoals
          : 0;
      match.status = "completed";
      match.resultApproved = true;
      match.resultApprovedBy = user._id;
      match.resultApprovedAt = now;
      clock.period = "full_time";
      Object.assign(clock, transitionClock(clock, "pause", now));
      description = `Walkover: ${body.reason.trim()}`.slice(0, 500);
    } else if (action === "finalize") {
      if (!["full_time", "penalty_shootout"].includes(match.status)) {
        throw new ApiError(409, "Finalize a match only after full-time.");
      }
      const tied = match.homeScore === match.awayScore;
      if (match.stage === "knockout") {
        const winnerId = body.winnerTeamId;
        if (
          !isValidObjectId(winnerId) ||
          ![match.homeTeamId.toString(), match.awayTeamId?.toString()].includes(winnerId) ||
          (tied && match.status !== "penalty_shootout")
        ) {
          throw new ApiError(400, "Choose the match winner; a tied knockout match requires a completed penalty shootout.");
        }
        if (match.status === "penalty_shootout") {
          const penaltyEvents = await MatchEvent.find({
            matchId: match._id,
            type: "penalty_scored",
            voidedAt: { $exists: false },
          }).select("teamId").lean();
          const penaltyScore = calculatePenaltyScore(
            penaltyEvents,
            match.homeTeamId,
            match.awayTeamId
          );
          const shootoutWinner =
            penaltyScore.homeScore === penaltyScore.awayScore
              ? null
              : penaltyScore.homeScore > penaltyScore.awayScore
                ? match.homeTeamId.toString()
                : match.awayTeamId.toString();
          if (!shootoutWinner || winnerId !== shootoutWinner) {
            throw new ApiError(409, "Record a decisive penalty-shootout score and select its winner.");
          }
        }
        match.winnerTeamId = winnerId;
      }
      match.status = "completed";
      match.resultApproved = true;
      match.resultApprovedBy = user._id;
      match.resultApprovedAt = now;
      if (match.stage !== "knockout") match.winnerTeamId = undefined;
      clock.period = "full_time";
      Object.assign(clock, transitionClock(clock, "pause", now));
      description = "Final result approved";
      const currentEvents = await MatchEvent.find({ matchId: match._id }).lean();
      const currentScore = calculateMatchScore(
        currentEvents,
        match.homeTeamId,
        match.awayTeamId
      );
      match.homeScore = currentScore.homeScore;
      match.awayScore = currentScore.awayScore;
    } else {
      throw new ApiError(400, "Unsupported match-control action.");
    }

    match.clock = clock;
    const eventType = controlEventType(action);
    const event = await MatchEvent.create({
      matchId: match._id,
      tournamentId: tournament._id,
      type: eventType,
      minute: eventMinute,
      seconds: eventSeconds,
      description,
      officialId: user._id,
      idempotencyKey: body.idempotencyKey,
      controlAction: action,
      stateAfter: {
        status: match.status,
        clock: { ...clock },
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        winnerTeamId: match.winnerTeamId,
        resultApproved: match.resultApproved,
        resultApprovedBy: match.resultApprovedBy,
        resultApprovedAt: match.resultApprovedAt,
      },
    });
    await match.save();

    if (action === "finalize") {
      const allEvents = await MatchEvent.find({ matchId: match._id }).lean();
      const score = calculateMatchScore(allEvents, match.homeTeamId, match.awayTeamId);
      match.homeScore = score.homeScore;
      match.awayScore = score.awayScore;
      await match.save();
    }
    if (["finalize", "award_walkover"].includes(action)) {
      await advanceTournamentBracket(match, tournament);
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: action === "correct_time" ? "match.clock_corrected" : `match.${action}`,
      resourceType: "match",
      resourceId: match._id,
      metadata: {
        period: match.clock.period,
        elapsedSeconds: match.clock.accumulatedSeconds,
        reason: body.reason || "",
      },
    });
    return NextResponse.json({
      match,
      event,
      clock: getMatchClockSnapshot(match),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json({ error: "This control action was already recorded." }, { status: 409 });
    }
    return apiErrorResponse(error);
  }
}
