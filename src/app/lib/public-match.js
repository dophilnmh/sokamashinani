import MatchEvent from "@/app/models/MatchEvent";
import Match from "@/app/models/Match";
import Tournament from "@/app/models/Tournament";
import {
  calculatePenaltyScore,
  calculateMatchScore,
  getMatchClockSnapshot,
} from "@/app/lib/match-logic.mjs";
import { ApiError } from "@/app/lib/api";

export async function getPublicGoalCounts(tournamentId, playerIds) {
  if (!playerIds.length) return new Map();
  const matches = await Match.find({ tournamentId, published: true }).select("_id").lean();
  const events = await MatchEvent.find({
    matchId: { $in: matches.map(({ _id }) => _id) },
    playerId: { $in: playerIds },
    type: { $in: ["goal", "penalty_goal"] },
    voidedAt: { $exists: false },
  }).select("playerId").lean();
  const counts = new Map();
  for (const event of events) {
    const id = String(event.playerId);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

export function serializePublicEvent(event) {
  const {
    _id,
    type,
    teamId,
    creditedTeamId,
    playerId,
    assistPlayerId,
    relatedPlayerId,
    period,
    minute,
    seconds,
    description,
    occurredAt,
    voidedAt,
    correctionReason,
    correctsEventId,
  } = event;
  return {
    _id,
    type,
    team: teamId,
    creditedTeam: creditedTeamId,
    player: playerId,
    assist: assistPlayerId,
    relatedPlayer: relatedPlayerId,
    period,
    minute,
    seconds,
    description,
    occurredAt,
    voidedAt,
    correctionReason,
    correctsEventId,
  };
}

export async function getPublicMatchState(matchId, { includeEvents = true } = {}) {
  const match = await Match.findById(matchId)
    .populate("homeTeamId", "teamName logoUrl")
    .populate("awayTeamId", "teamName logoUrl")
    .lean();
  if (!match || !match.published) throw new ApiError(404, "Match not found.");
  const tournament = await Tournament.findOne({
    _id: match.tournamentId,
    paymentStatus: "successful",
    approvalStatus: "approved",
    status: { $in: ["approved", "active", "published", "completed"] },
  })
    .select("name status matchRules")
    .lean();
  if (!tournament) throw new ApiError(404, "Match not found.");
  const [events, scoreEvents, penaltyEvents, latestControl] = await Promise.all([
    includeEvents
      ? MatchEvent.find({ matchId: match._id })
        .populate("teamId", "teamName")
        .populate("creditedTeamId", "teamName")
        .populate("playerId", "fullName jerseyNumber")
        .populate("assistPlayerId", "fullName jerseyNumber")
        .populate("relatedPlayerId", "fullName jerseyNumber")
        .sort({ _id: 1 })
        .limit(1000)
        .lean()
      : [],
    MatchEvent.find({
      matchId: match._id,
      type: { $in: ["goal", "own_goal", "penalty_goal"] },
      voidedAt: { $exists: false },
    })
      .select("type creditedTeamId voidedAt")
      .lean(),
    MatchEvent.find({
      matchId: match._id,
      type: "penalty_scored",
      voidedAt: { $exists: false },
    })
      .select("type teamId voidedAt")
      .lean(),
    MatchEvent.findOne({
      matchId: match._id,
      controlAction: { $exists: true },
      stateAfter: { $exists: true },
    })
      .sort({ _id: -1 })
      .select("stateAfter controlAction")
      .lean(),
  ]);
  const score = calculateMatchScore(
    scoreEvents,
    match.homeTeamId,
    match.awayTeamId
  );
  const penaltyScore = calculatePenaltyScore(
    penaltyEvents,
    match.homeTeamId,
    match.awayTeamId
  );
  const stateAfter = latestControl?.stateAfter;
  const scoreAfter = latestControl?.controlAction === "award_walkover"
    ? {
        homeScore: stateAfter.homeScore,
        awayScore: stateAfter.awayScore,
      }
    : score;
  const authoritativeMatch = stateAfter
    ? {
        ...match,
        status: stateAfter.status,
        clock: stateAfter.clock,
        winnerTeamId: stateAfter.winnerTeamId,
      }
    : match;
  return {
    tournament: { _id: tournament._id, name: tournament.name },
    match: {
      _id: match._id,
      stage: match.stage,
      groupCode: match.groupCode,
      roundNumber: match.roundNumber,
      homeTeam: match.homeTeamId,
      awayTeam: match.awayTeamId,
      venue: match.venue,
      kickoffAt: match.kickoffAt,
      status: authoritativeMatch.status,
      homeScore: scoreAfter.homeScore,
      awayScore: scoreAfter.awayScore,
      penaltyScore,
      winnerTeamId: authoritativeMatch.winnerTeamId,
      clock: getMatchClockSnapshot(authoritativeMatch),
      matchSheetConfirmed: Boolean(match.matchSheetConfirmedAt),
    },
    events: events.map(serializePublicEvent),
  };
}
