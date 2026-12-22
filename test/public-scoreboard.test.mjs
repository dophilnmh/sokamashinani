import test from "node:test";
import assert from "node:assert/strict";
import { loadScoreboardMatches } from "../src/app/lib/public-scoreboard.mjs";

function mockFetch(responses, calls) {
  return async (url) => {
    calls.push(url);
    const response = responses[calls.length - 1];
    return { ok: response.ok !== false, json: async () => response.body };
  };
}

test("today's matches are shown without requesting upcoming fixtures", async () => {
  const calls = [];
  const matches = [{ kickoffAt: "2026-12-22T13:00:00Z" }];
  const result = await loadScoreboardMatches("today", {
    fetchMatches: mockFetch([{ body: { matches } }], calls),
  });
  assert.deepEqual(result, { matches, showingUpcoming: false });
  assert.deepEqual(calls, ["/api/public/matches?view=today"]);
});

test("when today is empty, future fixtures start at the next Nairobi day", async () => {
  const calls = [];
  const fixtures = [
    { kickoffAt: "2026-12-22T20:59:59Z" },
    { kickoffAt: "2026-12-22T21:00:00Z" },
    { kickoffAt: "2026-12-24T12:00:00Z" },
  ];
  const result = await loadScoreboardMatches("today", {
    now: new Date("2026-12-22T12:00:00Z"),
    fetchMatches: mockFetch([{ body: { matches: [] } }, { body: { matches: fixtures } }], calls),
  });
  assert.deepEqual(result, { matches: fixtures.slice(1), showingUpcoming: true });
  assert.deepEqual(calls, ["/api/public/matches?view=today", "/api/public/matches?view=fixtures"]);
});

test("fallback fixture errors are surfaced and other views do not request fallback fixtures", async () => {
  const calls = [];
  await assert.rejects(loadScoreboardMatches("today", {
    fetchMatches: mockFetch([
      { body: { matches: [] } },
      { ok: false, body: { error: "Fixtures unavailable." } },
    ], calls),
  }), /Fixtures unavailable/);
  const liveCalls = [];
  assert.deepEqual(await loadScoreboardMatches("live", {
    fetchMatches: mockFetch([{ body: { matches: [] } }], liveCalls),
  }), { matches: [], showingUpcoming: false });
  assert.deepEqual(liveCalls, ["/api/public/matches?view=live"]);
});
