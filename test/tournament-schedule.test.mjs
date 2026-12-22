import test from "node:test";
import assert from "node:assert/strict";
import {
  getPreviousMatchesRange,
  getTournamentDateStatus,
  groupMatchesByNairobiDay,
} from "../src/app/lib/tournament-schedule.mjs";

test("groups fixtures by Nairobi day in kickoff order, even when none are today", () => {
  const matches = [
    { id: "third", kickoffAt: "2026-04-08T21:00:00.000Z" },
    { id: "second", kickoffAt: "2026-04-08T20:59:00.000Z" },
    { id: "first", kickoffAt: "2026-04-07T21:00:00.000Z" },
  ];
  const groups = groupMatchesByNairobiDay(matches);
  assert.deepEqual(groups.map((group) => group.key), ["2026-04-08", "2026-04-09"]);
  assert.deepEqual(groups.map((group) => group.matches.map((match) => match.id)), [
    ["first", "second"],
    ["third"],
  ]);
  assert.deepEqual(groupMatchesByNairobiDay(matches, true).map((group) => group.key), [
    "2026-04-09",
    "2026-04-08",
  ]);
  assert.deepEqual(groupMatchesByNairobiDay([]), []);
});

test("previous match range covers the five days ending at the current time", () => {
  const now = new Date("2026-04-07T12:30:00.000Z");
  const range = getPreviousMatchesRange(now);
  assert.equal(range.start.toISOString(), "2026-04-02T12:30:00.000Z");
  assert.equal(range.end, now);
});

test("classifies tournament dates by the Nairobi calendar day", () => {
  const tournament = {
    startDate: new Date("2026-04-05T00:00:00.000Z"),
    endDate: new Date("2026-04-07T00:00:00.000Z"),
  };

  assert.equal(
    getTournamentDateStatus(tournament, new Date("2026-04-04T20:59:59.000Z")),
    "upcoming"
  );
  assert.equal(
    getTournamentDateStatus(tournament, new Date("2026-04-04T21:00:00.000Z")),
    "ongoing"
  );
  assert.equal(
    getTournamentDateStatus(tournament, new Date("2026-04-07T20:59:59.000Z")),
    "ongoing"
  );
  assert.equal(
    getTournamentDateStatus(tournament, new Date("2026-04-07T21:00:00.000Z")),
    "finished"
  );
});

test("returns no category when a tournament schedule is incomplete", () => {
  assert.equal(getTournamentDateStatus({ startDate: "2026-04-05" }), null);
});
