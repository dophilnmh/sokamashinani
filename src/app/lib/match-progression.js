import Match from "@/app/models/Match";
import MatchEvent from "@/app/models/MatchEvent";
import Team from "@/app/models/Team";
import { generateKnockoutRound } from "@/app/lib/fixture-generator.mjs";
import { calculateStandings } from "@/app/lib/standings.mjs";

async function createKnockoutRound(tournament, winners, roundNumber, previousMatchIds) {
  const fixtures = generateKnockoutRound(winners, roundNumber);
  return Match.insertMany(
    fixtures.map((fixture) => ({
      ...fixture,
      tournamentId: tournament._id,
      organizationId: tournament.organizationId,
      stage: "knockout",
      previousMatchIds,
    }))
  );
}

export async function advanceTournamentBracket(match, tournament) {
  if (match.stage === "knockout") {
    const roundMatches = await Match.find({
      tournamentId: tournament._id,
      stage: "knockout",
      roundNumber: match.roundNumber,
    }).sort({ createdAt: 1 });
    if (roundMatches.some(({ status }) => !["completed", "bye"].includes(status))) return;
    if (
      await Match.exists({
        tournamentId: tournament._id,
        stage: "knockout",
        roundNumber: match.roundNumber + 1,
      })
    ) {
      return;
    }
    const winners = roundMatches
      .map(({ winnerTeamId }) => winnerTeamId?.toString())
      .filter(Boolean);
    if (winners.length > 1) {
      await createKnockoutRound(
        tournament,
        winners,
        match.roundNumber + 1,
        roundMatches.map(({ _id }) => _id)
      );
    }
    return;
  }

  if (tournament.competitionFormat !== "group_knockout") return;
  const groupMatches = await Match.find({
    tournamentId: tournament._id,
    stage: "group_stage",
  }).lean();
  if (
    !groupMatches.length ||
    groupMatches.some(({ status, resultApproved }) => status !== "completed" || !resultApproved)
  ) {
    return;
  }
  if (await Match.exists({ tournamentId: tournament._id, stage: "knockout" })) return;

  const events = await MatchEvent.find({
    tournamentId: tournament._id,
    voidedAt: { $exists: false },
  }).lean();
  const qualifiers = [];
  for (const groupCode of [...new Set(groupMatches.map(({ groupCode }) => groupCode))]) {
    const matches = groupMatches.filter((item) => item.groupCode === groupCode);
    const teamIds = [...new Set(
      matches.flatMap(({ homeTeamId, awayTeamId }) => [
        homeTeamId.toString(),
        awayTeamId.toString(),
      ])
    )];
    const teams = await Team.find({ _id: { $in: teamIds }, status: "approved" })
      .select("_id teamName")
      .lean();
    const { standings } = calculateStandings(
      teams,
      matches,
      events.filter((event) => matches.some(({ _id }) => _id.equals(event.matchId))),
      tournament.matchRules
    );
    qualifiers.push(
      ...standings
        .slice(0, tournament.matchRules.qualifyingTeamsPerGroup)
        .map(({ teamId }) => teamId.toString())
    );
  }
  if (qualifiers.length > 1) {
    await createKnockoutRound(
      tournament,
      qualifiers,
      1,
      groupMatches.map(({ _id }) => _id)
    );
  }
}
