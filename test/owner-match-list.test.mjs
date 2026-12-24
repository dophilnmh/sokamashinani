import test from "node:test";
import assert from "node:assert/strict";
import { loadInitialOwnerMatches, loadOwnerMatchView, mergeUpdatedOwnerMatch, ownerMatchCursorFilter, ownerMatchFilters, refreshOwnerMatchPages, sortOwnerMatches } from "../src/app/lib/owner-match-list.mjs";
import { standaloneViewFilter } from "../src/app/lib/standalone-matches.mjs";

test("initial view selects today, then upcoming, then previous", async () => {
  for (const [responses, expectedView, expectedCalls] of [
    [[[{ _id: "today" }]], "today", ["today"]],
    [[[], [{ _id: "upcoming" }]], "upcoming", ["today", "upcoming"]],
    [[[], [], [{ _id: "previous" }]], "previous", ["today", "upcoming", "previous"]],
    [[[], [], []], "previous", ["today", "upcoming", "previous"]],
  ]) {
    const calls = [];
    const result = await loadInitialOwnerMatches({
      fetchMatches: async (url) => {
        calls.push(new URL(url, "http://localhost").searchParams.get("view"));
        return { ok: true, json: async () => ({ matches: responses[calls.length - 1] }) };
      },
    });
    assert.equal(result.view, expectedView);
    assert.deepEqual(result.data.matches, responses.at(-1));
    assert.deepEqual(calls, expectedCalls);
  }
});

test("initial fallback surfaces request errors instead of hiding them", async () => {
  const calls = [];
  await assert.rejects(loadInitialOwnerMatches({
    fetchMatches: async (url) => {
      calls.push(new URL(url, "http://localhost").searchParams.get("view"));
      return calls.length === 1
        ? { ok: true, json: async () => ({ matches: [] }) }
        : { ok: false, json: async () => ({ error: "Matches unavailable." }) };
    },
  }), /Matches unavailable/);
  assert.deepEqual(calls, ["today", "upcoming"]);
});

test("loading a manually selected view does not apply the initial fallback", async () => {
  const calls = [];
  const result = await loadOwnerMatchView("today", {
    fetchMatches: async (url) => {
      calls.push(new URL(url, "http://localhost").searchParams.get("view"));
      return { ok: true, json: async () => ({ matches: [] }) };
    },
  });
  assert.deepEqual(result.matches, []);
  assert.deepEqual(calls, ["today"]);
});

test("refreshing owner matches keeps loaded pages and surfaces later-page failures", async () => {
  const calls = [];
  const cursor = { id: "page-1" };
  const result = await refreshOwnerMatchPages("today", 3, {
    fetchMatches: async (url) => {
      calls.push(new URL(url, "http://localhost").searchParams.get("cursor"));
      return { ok: true, json: async () => calls.length === 1
        ? { matches: [{ _id: "a" }, { _id: "b" }], nextCursor: cursor, total: 4 }
        : { matches: [{ _id: "c" }, { _id: "d" }], nextCursor: null, total: 4 } };
    },
  });
  assert.deepEqual(result.matches.map(({ _id }) => _id), ["a", "b", "c", "d"]);
  assert.deepEqual(calls, [null, JSON.stringify(cursor)]);
  assert.equal(result.nextCursor, null);
  await assert.rejects(refreshOwnerMatchPages("today", 3, {
    fetchMatches: async (url) => new URL(url, "http://localhost").searchParams.has("cursor")
      ? { ok: false, json: async () => ({ error: "Refresh failed." }) }
      : { ok: true, json: async () => ({ matches: [{ _id: "a" }], nextCursor: cursor }) },
  }), /Refresh failed/);
});

test("owner views cover today's Nairobi day and past results without tournament ownership filters", () => {
  const now = new Date("2026-12-23T22:30:00Z");
  const today = ownerMatchFilters("today", now);
  assert.equal(today.tournament.kickoffAt.$gte.toISOString(), "2026-12-23T21:00:00.000Z");
  assert.equal(today.tournament.kickoffAt.$lt.toISOString(), "2026-12-24T21:00:00.000Z");
  assert.deepEqual(today.tournament, today.standalone);
  assert.deepEqual(ownerMatchFilters("previous", now).tournament, {
    status: { $in: ["full_time", "completed"] },
  });
  assert.deepEqual(ownerMatchFilters("previous", now).standalone, standaloneViewFilter("previous", now));
  assert.deepEqual(ownerMatchFilters("upcoming", now).standalone, {
    completedAt: null, kickoffAt: { $gt: now },
  });
  assert.throws(() => ownerMatchFilters("invalid", now), /Choose upcoming/);
});

test("match cursor and merge ordering retain ties across both match collections", () => {
  const date = "2026-12-23T10:00:00.000Z";
  const id = "000000000000000000000002";
  const rows = [
    { _id: "000000000000000000000001", updatedAt: date, kind: "tournament" },
    { _id: id, updatedAt: date, kind: "tournament" },
    { _id: id, updatedAt: date, kind: "standalone" },
    { _id: "000000000000000000000000", updatedAt: "2026-12-24T10:00:00Z", kind: "tournament" },
  ].sort(sortOwnerMatches);
  assert.deepEqual(rows.map((item) => `${item._id}:${item.kind}`), [
    "000000000000000000000000:tournament",
    `${id}:standalone`,
    `${id}:tournament`,
    "000000000000000000000001:tournament",
  ]);
  const cursor = { id, updatedAt: date, kind: "standalone" };
  assert.equal(ownerMatchCursorFilter(cursor, "standalone").$or.length, 2);
  assert.deepEqual(ownerMatchCursorFilter(cursor, "tournament").$or[2], {
    updatedAt: new Date(date), _id: id,
  });
  assert.deepEqual(ownerMatchCursorFilter(null, "standalone"), {});
});

test("refreshing selected match scores preserves populated tournament and organiser details", () => {
  const original = {
    _id: "match-1",
    kind: "tournament",
    tournamentId: { _id: "cup", name: "County Cup" },
    organizationId: { _id: "organiser", name: "Local organisers" },
    homeTeamId: { _id: "home", teamName: "Home" },
    awayTeamId: { _id: "away", teamName: "Away" },
    homeScore: 0,
    awayScore: 0,
  };
  const updated = mergeUpdatedOwnerMatch(original, {
    tournamentId: "cup",
    organizationId: "organiser",
    homeScore: 2,
    awayScore: 1,
    status: "live",
  });
  assert.equal(updated.homeScore, 2);
  assert.equal(updated.awayScore, 1);
  assert.equal(updated.tournamentId.name, "County Cup");
  assert.equal(updated.organizationId.name, "Local organisers");
  assert.equal(updated.homeTeamId.teamName, "Home");
});
