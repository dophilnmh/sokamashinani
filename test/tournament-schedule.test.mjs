import test from "node:test";
import assert from "node:assert/strict";
import { getTournamentDateStatus } from "../src/app/lib/tournament-schedule.mjs";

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
