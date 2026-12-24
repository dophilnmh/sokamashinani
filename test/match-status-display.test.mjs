import test from "node:test";
import assert from "node:assert/strict";
import { getMatchStatusDisplay } from "../src/app/lib/match-status-display.mjs";

const now = Date.parse("2026-12-24T10:00:00Z");
const scheduled = (offset) => ({ status: "scheduled", kickoffAt: new Date(now + offset).toISOString() });

test("countdown colours change at the exact 30- and 5-minute boundaries", () => {
  assert.equal(getMatchStatusDisplay(scheduled(30 * 60_000 + 1), now).tone, "upcoming");
  assert.equal(getMatchStatusDisplay(scheduled(30 * 60_000), now).tone, "approaching");
  assert.equal(getMatchStatusDisplay(scheduled(5 * 60_000 + 1), now).tone, "approaching");
  assert.deepEqual(getMatchStatusDisplay(scheduled(5 * 60_000), now), { tone: "urgent", label: "Starts in 00:05:00" });
  assert.deepEqual(getMatchStatusDisplay(scheduled(1), now), { tone: "urgent", label: "Starts in 00:00:01" });
  assert.deepEqual(getMatchStatusDisplay(scheduled(0), now), { tone: "urgent", label: "Kick-off due" });
  assert.deepEqual(getMatchStatusDisplay(scheduled(-60_000), now), { tone: "urgent", label: "Kick-off due" });
  assert.deepEqual(getMatchStatusDisplay({ status: "scheduled" }, now), { tone: "upcoming", label: "Scheduled" });
  assert.deepEqual(getMatchStatusDisplay({ kind: "standalone", status: "scheduled", kickoffAt: "invalid" }, now), { tone: "upcoming", label: "Scheduled" });
});

test("real match status overrides kick-off time and stopped clocks stay stopped", () => {
  for (const status of ["postponed", "cancelled", "canceled", "abandoned"]) {
    assert.equal(getMatchStatusDisplay({ ...scheduled(-60_000), status }, now).tone, "inactive");
  }
  for (const status of ["full_time", "completed"]) {
    assert.deepEqual(getMatchStatusDisplay({ ...scheduled(60_000), status }, now), { tone: "finished", label: "FT" });
  }
  assert.deepEqual(getMatchStatusDisplay({
    status: "live", clock: { accumulatedSeconds: 100, running: true, startedAt: new Date(now - 10_000) },
  }, now), { tone: "live", label: "LIVE · 1:50" });
  assert.deepEqual(getMatchStatusDisplay({
    status: "paused", clock: { elapsedSeconds: 120, running: false },
  }, now, { receivedAt: now - 60_000 }), { tone: "live", label: "PAUSED · 2:00" });
  assert.deepEqual(getMatchStatusDisplay({
    status: "live", clock: { elapsedSeconds: 120, running: true },
  }, now, { receivedAt: now - 10_000 }), { tone: "live", label: "LIVE · 2:10" });
  assert.deepEqual(getMatchStatusDisplay({ status: "half_time" }, now), { tone: "live", label: "HT" });
});

test("standalone clocks transition through live and full time without overriding explicit outcomes", () => {
  const match = { kind: "standalone", ...scheduled(1000), halfMinutes: 45, breakMinutes: 15 };
  assert.equal(getMatchStatusDisplay(match, now).tone, "urgent");
  assert.deepEqual(getMatchStatusDisplay(match, now + 31_000), { tone: "live", label: "LIVE · 0:30" });
  assert.deepEqual(getMatchStatusDisplay(match, now + 106 * 60_000), { tone: "finished", label: "FT" });
  assert.deepEqual(getMatchStatusDisplay({ ...match, status: "postponed" }, now + 31_000), { tone: "inactive", label: "Postponed" });
  assert.deepEqual(getMatchStatusDisplay({ ...match, status: "completed" }, now), { tone: "finished", label: "FT" });
});
