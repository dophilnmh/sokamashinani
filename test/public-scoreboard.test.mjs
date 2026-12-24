import test from "node:test";
import assert from "node:assert/strict";
import { loadScoreboardMatches, startScoreboardRefresh } from "../src/app/lib/public-scoreboard.mjs";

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

test("live refresh serializes requests, resumes on visibility and stops cleanly", async () => {
  const visibility = new EventTarget();
  visibility.hidden = false;
  const timers = new Map();
  let nextTimer = 0;
  let resolveLoad;
  let calls = 0;
  const errors = [];
  const stop = startScoreboardRefresh(() => {
    calls += 1;
    return new Promise((resolve) => { resolveLoad = resolve; });
  }, {
    visibilityTarget: visibility,
    setTimer: (callback, delay) => {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    onError: (error) => errors.push(error),
  });

  assert.equal(calls, 1);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event("visibilitychange"));
  visibility.hidden = false;
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls, 1);
  resolveLoad();
  await new Promise(setImmediate);
  assert.equal(calls, 2);
  resolveLoad();
  await new Promise(setImmediate);
  assert.equal(timers.size, 1);
  const [id, timer] = [...timers][0];
  assert.equal(timer.delay, 2_000);
  timers.delete(id);
  timer.callback();
  assert.equal(calls, 3);
  resolveLoad();
  await new Promise(setImmediate);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.equal(timers.size, 0);
  visibility.hidden = false;
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls, 4);
  stop();
  resolveLoad();
  await new Promise(setImmediate);
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls, 4);
  assert.equal(timers.size, 0);
  assert.deepEqual(errors, []);
});

test("live refresh reports failures and retries", async () => {
  const visibility = new EventTarget();
  visibility.hidden = false;
  let retry;
  const errors = [];
  let calls = 0;
  const stop = startScoreboardRefresh(async () => {
    calls += 1;
    if (calls === 1) throw new Error("Network unavailable");
  }, {
    visibilityTarget: visibility,
    setTimer: (callback) => { retry = callback; return 1; },
    clearTimer: () => {},
    onError: (error) => errors.push(error.message),
  });
  await new Promise(setImmediate);
  assert.deepEqual(errors, ["Network unavailable"]);
  retry();
  await new Promise(setImmediate);
  assert.equal(calls, 2);
  stop();
});

test("live refresh loads updated scores without a page reload", async () => {
  const visibility = new EventTarget();
  visibility.hidden = false;
  const calls = [];
  const snapshots = [];
  const fetchMatches = mockFetch([
    { body: { matches: [{ _id: "match-1", homeScore: 0, awayScore: 0 }] } },
    { body: { matches: [{ _id: "match-1", homeScore: 1, awayScore: 0 }] } },
  ], calls);
  let retry;
  const stop = startScoreboardRefresh(async () => {
    snapshots.push(await loadScoreboardMatches("today", { fetchMatches }));
  }, {
    visibilityTarget: visibility,
    setTimer: (callback) => { retry = callback; return 1; },
    clearTimer: () => {},
    onError: (error) => { throw error; },
  });
  await new Promise(setImmediate);
  retry();
  await new Promise(setImmediate);
  stop();

  assert.deepEqual(snapshots.map(({ matches }) => matches[0].homeScore), [0, 1]);
  assert.equal(calls.length, 2);
});
