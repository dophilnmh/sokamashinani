import test from "node:test";
import assert from "node:assert/strict";
import { matchBroadcast, ownerLiveMatches } from "../src/app/lib/owner-live-matches.mjs";

test("owner dashboard combines tournament and standalone matches by match status", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const options = {
    tournaments: [{ _id: "t1", name: "League", paymentStatus: "successful", approvalStatus: "approved", status: "active" }],
    matches: [
      { _id: "tmatch", tournamentId: "t1", status: "live", published: true, kickoffAt: new Date(now - 20 * 60_000) },
      { _id: "draft", tournamentId: "t1", status: "draft" },
      { _id: "private", tournamentId: "t1", status: "scheduled", published: false, kickoffAt: new Date(now + 120_000) },
    ],
    standaloneMatches: [
      { _id: "future", kickoffAt: new Date(now + 60_000) },
      { _id: "finished", kickoffAt: new Date(now - 200 * 60_000) },
    ],
  };
  const result = ownerLiveMatches(options, now);
  assert.deepEqual(result.map((match) => [match._id, match.category, match.publicMatch]), [
    ["finished", "completed", true], ["tmatch", "live", true], ["future", "upcoming", true], ["private", "upcoming", false],
  ]);
  assert.equal(result.find((match) => match._id === "future").tournamentName, "Standalone match");
});

test("broadcast selection is scoped to the match type and prioritizes published over pending", () => {
  const broadcasts = [
    { matchId: "same", approvalStatus: "submitted", source: "facebook" },
    { standaloneMatchId: "same", approvalStatus: "approved", published: true, availability: "live", source: "youtube" },
    { matchId: "same", approvalStatus: "approved", published: true, availability: "upcoming", source: "facebook" },
    { matchId: "same", approvalStatus: "approved", published: true, source: "youtube", removedAt: "2026-01-01" },
  ];
  assert.equal(matchBroadcast({ _id: "same", kind: "tournament" }, broadcasts), broadcasts[2]);
  assert.equal(matchBroadcast({ _id: "same", kind: "standalone" }, broadcasts), broadcasts[1]);
  assert.equal(matchBroadcast({ _id: "other", kind: "standalone" }, broadcasts), null);
});
