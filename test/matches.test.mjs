import test from "node:test";
import assert from "node:assert/strict";
import {
  generateGroupFixtures,
  generateKnockoutRound,
  generateRoundRobinFixtures,
} from "../src/app/lib/fixture-generator.mjs";
import {
  calculateElapsedSeconds,
  formatElapsedClock,
  transitionClock,
} from "../src/app/lib/match-clock.mjs";

import {
  calculateMatchScore,
  calculatePenaltyScore,
  detectSchedulingConflicts,
  getMatchPlayersOnPitch,
} from "../src/app/lib/match-logic.mjs";
import { validateMatchRules } from "../src/app/lib/match-rules.mjs";
import { calculateStandings } from "../src/app/lib/standings.mjs";

test("repeated goals and match penalties count separately from own goals and shootouts", () => {
  const events = [
    { matchId: "m", type: "goal", playerId: "p", creditedTeamId: "home", minute: 10 },
    { matchId: "m", type: "goal", playerId: "p", creditedTeamId: "home", minute: 25 },
    { matchId: "m", type: "penalty_goal", playerId: "p", creditedTeamId: "home", minute: 50 },
    { matchId: "m", type: "own_goal", playerId: "p", creditedTeamId: "away", minute: 70 },
    { matchId: "m", type: "penalty_scored", playerId: "p", teamId: "home", minute: 90 },
    { matchId: "m", type: "goal", playerId: "p", creditedTeamId: "home", voidedAt: new Date() },
  ];
  assert.deepEqual(calculateMatchScore(events, "home", "away"), { homeScore: 3, awayScore: 1 });
  assert.deepEqual(calculatePenaltyScore(events, "home", "away"), { homeScore: 1, awayScore: 0 });
  assert.equal(calculateStandings([], [], events).playerStats[0].goals, 3);
});

test("substitution choices follow the confirmed lineup and active event history", () => {
  const lineup = { starters: [{ _id: "a" }, { _id: "b" }], substitutes: [{ _id: "c" }, { _id: "d" }] };
  const events = [
    { type: "substitution", teamId: "home", playerId: { _id: "c" }, relatedPlayerId: { _id: "a" } },
    { type: "red_card", teamId: "home", playerId: { _id: "b" } },
    { type: "substitution", teamId: "home", playerId: "d", relatedPlayerId: "c", voidedAt: new Date() },
    { type: "red_card", teamId: "away", playerId: "c" },
  ];
  const { active, used } = getMatchPlayersOnPitch(lineup, events, "home");
  assert.deepEqual([...active], ["c"]);
  assert.deepEqual([...used], ["c"]);
});

test("formats live and paused match seconds as a clock", () => {
  assert.equal(formatElapsedClock(0), "0:00");
  assert.equal(formatElapsedClock(125), "2:05");
  assert.equal(formatElapsedClock(2761), "46:01");
});

test("generates round-robin fixtures, balanced groups, and knockout byes", () => {
  const teams = ["a", "b", "c", "d", "e"];
  const league = generateRoundRobinFixtures(teams);
  assert.equal(league.length, 10);
  assert.equal(
    new Set(league.map(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId].sort().join(":"))).size,
    10
  );

  const groups = generateGroupFixtures(teams, 2);
  assert.deepEqual(groups.groups.map(({ teamIds }) => teamIds.length), [3, 2]);
  assert.ok(groups.fixtures.every(({ stage }) => stage === "group_stage"));
  const unevenGroups = generateGroupFixtures(
    Array.from({ length: 10 }, (_, index) => `team-${index + 1}`),
    3
  );
  assert.deepEqual(
    unevenGroups.groups.map(({ teamIds }) => teamIds.length).sort(),
    [3, 3, 4]
  );
  assert.throws(() => generateGroupFixtures(["a", "b", "c"], 2), /two registered teams/);
  const knockout = generateKnockoutRound(teams);
  assert.equal(knockout.filter(({ status }) => status === "bye").length, 3);
  assert.equal(knockout.filter(({ status }) => status === "draft").length, 1);
});

test("validates match-rule bounds and detects team and venue overlaps", () => {
  const defaultRules = validateMatchRules({});
  assert.deepEqual(defaultRules.errors, {});
  assert.equal(defaultRules.values.pointsForWin, 3);
  assert.equal(defaultRules.values.pointsForDraw, 1);
  assert.equal(defaultRules.values.pointsForLoss, 0);
  assert.ok(validateMatchRules({ squadSize: 10 }).errors.squadSize);
  const conflicts = detectSchedulingConflicts(
    [{
      _id: "a",
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      venue: "Main Ground",
      kickoffAt: "2026-12-15T10:00:00Z",
      status: "draft",
    }],
    [
      {
        _id: "b",
        homeTeamId: "team-3",
        awayTeamId: "team-4",
        venue: " main ground ",
        kickoffAt: "2026-12-15T10:30:00Z",
        status: "scheduled",
      },
      {
        _id: "c",
        homeTeamId: "team-1",
        awayTeamId: "team-4",
        venue: "Other venue",
        kickoffAt: "2026-12-15T11:00:00Z",
        status: "scheduled",
      },
    ],
    { durationMinutes: 90, bufferMinutes: 15 }
  );
  assert.equal(conflicts.length, 2);
  assert.ok(conflicts.some(({ venueConflict }) => venueConflict));
  assert.ok(conflicts.some(({ teamConflict }) => teamConflict));
});

test("calculates a persisted authoritative clock and preserves pause time", () => {
  const startedAt = new Date("2026-12-15T10:00:00Z");
  const clock = {
    accumulatedSeconds: 240,
    startedAt,
    running: true,
  };
  assert.equal(
    calculateElapsedSeconds(clock, new Date("2026-12-15T10:01:30Z").getTime()),
    330
  );
  const paused = transitionClock(
    clock,
    "pause",
    new Date("2026-12-15T10:01:30Z")
  );
  assert.equal(paused.accumulatedSeconds, 330);
  assert.equal(paused.running, false);
  assert.equal(calculateElapsedSeconds(paused), 330);
});

test("derives scores and official standings only from active finalized results", () => {
  const teams = [
    { _id: "a", teamName: "A" },
    { _id: "b", teamName: "B" },
    { _id: "c", teamName: "C" },
  ];
  const matches = [
    { _id: "m1", stage: "league", status: "completed", resultApproved: true, homeTeamId: "a", awayTeamId: "b", homeScore: 1, awayScore: 0 },
    { _id: "m2", stage: "league", status: "completed", resultApproved: true, homeTeamId: "a", awayTeamId: "c", homeScore: 1, awayScore: 1 },
    { _id: "m3", stage: "league", status: "completed", resultApproved: true, homeTeamId: "b", awayTeamId: "c", homeScore: 2, awayScore: 1 },
    { _id: "m4", stage: "league", status: "live", resultApproved: false, homeTeamId: "c", awayTeamId: "a", homeScore: 9, awayScore: 0 },
  ];
  const events = [
    { matchId: "m1", type: "goal", creditedTeamId: "a", playerId: "p1", assistPlayerId: "p2" },
    { matchId: "m1", type: "own_goal", creditedTeamId: "b", playerId: "p3", voidedAt: new Date() },
    { matchId: "m3", type: "yellow_card", teamId: "b", playerId: "p3" },
    { matchId: "m4", type: "penalty_scored", teamId: "c" },
    { matchId: "m4", type: "penalty_missed", teamId: "a" },
  ];
  assert.deepEqual(calculateMatchScore(events, "a", "b"), { homeScore: 1, awayScore: 0 });
  assert.deepEqual(calculatePenaltyScore(events, "c", "a"), { homeScore: 1, awayScore: 0 });
  const result = calculateStandings(teams, matches, events);
  assert.deepEqual(
    result.standings.map(({ teamName, points }) => [teamName, points]),
    [["A", 4], ["B", 3], ["C", 1]]
  );
  assert.equal(result.standings.find(({ teamName }) => teamName === "A").played, 2);
  assert.equal(result.standings.find(({ teamName }) => teamName === "B").yellowCards, 1);
  assert.equal(result.standings.find(({ teamName }) => teamName === "B").fairPlay, -1);
  assert.equal(result.playerStats.find(({ playerId }) => playerId === "p1").goals, 1);
  assert.equal(result.playerStats.find(({ playerId }) => playerId === "p2").assists, 1);
});

test("uses fair play as an ascending penalty when points and goal criteria tie", () => {
  const teams = [
    { _id: "a", teamName: "A" },
    { _id: "b", teamName: "B" },
  ];
  const matches = [
    { _id: "m1", stage: "league", status: "completed", resultApproved: true, homeTeamId: "a", awayTeamId: "b", homeScore: 0, awayScore: 0 },
  ];
  const events = [
    { matchId: "m1", type: "yellow_card", teamId: "a" },
    { matchId: "m1", type: "red_card", teamId: "b" },
  ];
  const result = calculateStandings(teams, matches, events, {
    tieBreakers: ["fair_play"],
  });
  assert.deepEqual(result.standings.map(({ teamName }) => teamName), ["A", "B"]);
});
