import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateWard } from "../src/app/lib/standalone-wards.mjs";
import {
  adjustStandaloneScore,
  formationRows,
  parseScore,
  parseCardType,
  parseGoalMinute,
  parseMatchMinutes,
  standaloneClock,
  standaloneClockWithSeconds,
  standaloneStatus,
  standaloneViewFilter,
  standaloneGoalTeam,
  validateStandaloneSubstitutions,
} from "../src/app/lib/standalone-matches.mjs";
import { getNairobiDayRange } from "../src/app/lib/tournament-schedule.mjs";

test("wards are validated against the selected county and constituency", () => {
  const wards = JSON.parse(readFileSync(new URL("../src/lib/kenyan_wards.json", import.meta.url), "utf8"));
  const constituencies = Object.values(wards).flat();
  assert.equal(constituencies.length, 290);
  assert.equal(constituencies.reduce((total, item) => total + item.wards.length, 0), 1450);
  assert.deepEqual(validateWard(wards, 47, "Westlands", "Kangemi"), { constituency: "Westlands", ward: "Kangemi" });
  assert.throws(() => validateWard(wards, 1, "Westlands", "Kangemi"), /valid constituency and ward/);
  assert.throws(() => validateWard(wards, 47, "Westlands", "Airport"), /valid constituency and ward/);
});

test("formations require ten outfield players and support multiple rows", () => {
  assert.deepEqual(formationRows("4-3-3"), [4, 3, 3]);
  assert.deepEqual(formationRows("4-3-2-1"), [4, 3, 2, 1]);
  assert.deepEqual(formationRows("5-3-2"), [5, 3, 2]);
  assert.throws(() => formationRows("4-4-3"), /add up to 10/);
  assert.throws(() => formationRows("4-3-x"), /formation/);
});

test("live standalone clock shows seconds without counting through breaks", () => {
  const kickoffAt = "2026-12-17T13:00:00Z";
  const start = new Date(kickoffAt).getTime();
  const match = { kickoffAt, halfMinutes: 45, breakMinutes: 15, firstHalfAdded: 2 };
  assert.deepEqual(standaloneClockWithSeconds(match, start - 1000), { status: "scheduled", timeLabel: "" });
  assert.deepEqual(standaloneClockWithSeconds(match, start + 9 * 60000 + 7000), { status: "live", timeLabel: "9:07" });
  assert.deepEqual(standaloneClockWithSeconds(match, start + 45 * 60000 + 42000), { status: "live", timeLabel: "45+1:42" });
  assert.deepEqual(standaloneClockWithSeconds(match, start + 48 * 60000 + 1000), { status: "half_time", timeLabel: "HT" });
  assert.deepEqual(standaloneClockWithSeconds(match, start + 62 * 60000 + 13000), { status: "live", timeLabel: "45:13" });
});

test("only yellow and red cards are accepted", () => {
  assert.equal(parseCardType("yellow_card"), "yellow_card");
  assert.equal(parseCardType("red_card"), "red_card");
  assert.throws(() => parseCardType("goal"), /yellow or red/);
});

test("kickoff switches scheduled matches to live until an admin completes them", () => {
  const match = { kickoffAt: "2026-12-17T13:00:00Z", completedAt: null };
  assert.equal(standaloneStatus(match, new Date("2026-12-17T12:59:59Z")), "scheduled");
  assert.equal(standaloneStatus(match, new Date("2026-12-17T13:00:00Z")), "live");
  assert.equal(standaloneStatus({ ...match, completedAt: new Date() }), "completed");
  const now = new Date("2026-12-17T13:00:00Z");
  assert.deepEqual(standaloneViewFilter("live", now), { completedAt: null, kickoffAt: { $lte: now } });
  assert.deepEqual(standaloneViewFilter("fixtures", now), { completedAt: null, kickoffAt: { $gt: now } });
  assert.throws(() => standaloneViewFilter("other", now), /Choose live/);
});

test("previous-match query agrees with the clock at full time and for manually completed matches", () => {
  const now = new Date("2026-12-24T09:00:00Z");
  const filter = standaloneViewFilter("previous", now);
  const evaluate = (value, match) => {
    if (typeof value === "string" && value.startsWith("$")) return match[value.slice(1)];
    if (!value || typeof value !== "object" || value instanceof Date) return value;
    if (value.$ifNull) return evaluate(value.$ifNull[0], match) ?? evaluate(value.$ifNull[1], match);
    if (value.$multiply) return value.$multiply.reduce((product, item) => product * evaluate(item, match), 1);
    if (value.$add) return value.$add.reduce((sum, item) => Number(sum) + Number(evaluate(item, match)), 0);
    if (value.$lte) return evaluate(value.$lte[0], match) <= evaluate(value.$lte[1], match);
    throw new Error("Unexpected query expression");
  };
  const matchesFilter = (match) => (match.completedAt != null && match.completedAt !== filter.$or[0].completedAt.$ne) ||
    (match.completedAt == null && evaluate(filter.$or[1].$expr, match));
  const base = { kickoffAt: new Date("2026-12-24T07:15:00Z") };
  for (const [match, expected] of [
    [base, true],
    [{ ...base, kickoffAt: new Date("2026-12-24T07:15:00.001Z") }, false],
    [{ ...base, firstHalfAdded: 2, secondHalfAdded: 3 }, false],
    [{ ...base, firstHalfAdded: 2, secondHalfAdded: 3, completedAt: now }, true],
    [{ ...base, halfMinutes: 60, breakMinutes: 15 }, false],
    [{ ...base, kickoffAt: new Date("2026-12-23T09:00:00Z") }, true],
    [{ ...base, kickoffAt: new Date("2026-12-24T10:00:00Z") }, false],
  ]) {
    assert.equal(matchesFilter(match), expected);
    assert.equal(["full_time", "completed"].includes(standaloneClock(match, now.getTime()).status), expected);
  }
});

test("scores reject invalid, negative and fractional values", () => {
  assert.equal(parseScore(0), 0);
  assert.equal(parseScore(12), 12);
  for (const score of [-1, 1.5, 1000, "2", null]) {
    assert.throws(() => parseScore(score), /Scores must be whole numbers/);
  }
});

test("clock advances across stoppage, break and second half with configurable durations", () => {
  const kickoffAt = "2026-12-17T13:00:00Z";
  const match = { kickoffAt, halfMinutes: 30, breakMinutes: 10, firstHalfAdded: 2, secondHalfAdded: 3 };
  const at = (minute) => standaloneClock(match, new Date(kickoffAt).getTime() + minute * 60000);
  assert.deepEqual(at(-1), { status: "scheduled", timeLabel: "" });
  assert.deepEqual(at(29), { status: "live", timeLabel: "29'" });
  assert.deepEqual(at(30), { status: "live", timeLabel: "30+1'" });
  assert.deepEqual(at(31), { status: "live", timeLabel: "30+2'" });
  assert.deepEqual(at(32), { status: "half_time", timeLabel: "HT" });
  assert.deepEqual(at(42), { status: "live", timeLabel: "30'" });
  assert.deepEqual(at(72), { status: "live", timeLabel: "60+1'" });
  assert.deepEqual(at(75), { status: "full_time", timeLabel: "FT" });
  assert.deepEqual(standaloneClock({ ...match, completedAt: new Date() }), { status: "completed", timeLabel: "FT" });
  assert.deepEqual(standaloneClock({ kickoffAt }, new Date(kickoffAt).getTime() + 46 * 60000), { status: "half_time", timeLabel: "HT" });
});

test("goal changes preserve pre-existing scores and validate exact minutes", () => {
  const match = { homeTeamId: "home", awayTeamId: "away", homeScore: 2, awayScore: 1 };
  adjustStandaloneScore(match, "home", 1);
  assert.deepEqual([match.homeScore, match.awayScore], [3, 1]);
  adjustStandaloneScore(match, "home", -1);
  adjustStandaloneScore(match, "away", 1);
  assert.deepEqual([match.homeScore, match.awayScore], [2, 2]);
  assert.throws(() => adjustStandaloneScore(match, "other", 1), /not playing/);
  for (const minute of ["0", "34", "45+2", "90+12"]) assert.equal(parseGoalMinute(minute), minute);
  for (const minute of ["-1", "45+0", "3.5", "1+100", "abc"]) assert.throws(() => parseGoalMinute(minute));
  assert.equal(parseMatchMinutes(0, "Break", 0, 120), 0);
  assert.throws(() => parseMatchMinutes(121, "Half", 1, 120));
});

test("own goals are credited to the opponent without changing player ownership", () => {
  const match = { homeTeamId: "home", awayTeamId: "away", homeScore: 0, awayScore: 0 };
  adjustStandaloneScore(match, standaloneGoalTeam(match, { teamId: "home", type: "own_goal" }), 1);
  adjustStandaloneScore(match, standaloneGoalTeam(match, { teamId: "home", type: "penalty_goal" }), 1);
  assert.deepEqual([match.homeScore, match.awayScore], [1, 1]);
  assert.throws(() => standaloneGoalTeam(match, { teamId: "other", type: "own_goal" }), /not playing/);
});

test("substitution edits and deletions must preserve a valid squad history", () => {
  const squad = {
    starters: [{ playerId: "a" }, { playerId: "b" }],
    bench: [{ playerId: "c" }, { playerId: "d" }],
  };
  const first = { playerId: "c", relatedPlayerId: "a", minute: "45+1" };
  const second = { playerId: "d", relatedPlayerId: "c", minute: "60" };
  assert.doesNotThrow(() => validateStandaloneSubstitutions(squad, [second, first]));
  assert.throws(() => validateStandaloneSubstitutions(squad, [second]), /active player/);
  assert.throws(() => validateStandaloneSubstitutions(squad, [first, { ...second, playerId: "c" }]), /unused/);
  assert.throws(() => validateStandaloneSubstitutions(squad, [{ ...first, playerId: "other" }]), /unused/);
  assert.throws(() => validateStandaloneSubstitutions(null, [first]), /match squad/);
});

test("today spans the Nairobi calendar day across UTC midnight", () => {
  const { start, end } = getNairobiDayRange(new Date("2026-12-17T22:30:00Z"));
  assert.equal(start.toISOString(), "2026-12-17T21:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-18T21:00:00.000Z");
});
