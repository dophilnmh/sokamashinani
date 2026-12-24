import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import YouTubeBroadcast from "../src/app/models/YouTubeBroadcast.js";
import { canReportFacebookStatus, youtubeSubmissionWorkflow } from "../src/app/lib/youtube-broadcast-rules.mjs";
import { parseFacebookVideoUrl, facebookEmbedUrl } from "../src/app/lib/facebook-live.mjs";
import { isViewingSessionToken, VIEWING_SESSION_RETENTION_MS, VIEWING_SESSION_SECONDS } from "../src/app/lib/viewing-session.mjs";

test("owner broadcasts publish directly while other tournament submissions await review", () => {
  assert.deepEqual(youtubeSubmissionWorkflow("system_owner", "owner", "standalone"), {
    approvalStatus: "approved", published: true, reviewedBy: "owner",
  });
  assert.deepEqual(youtubeSubmissionWorkflow("system_owner", "owner", "tournament"), {
    approvalStatus: "approved", published: true, reviewedBy: "owner",
  });
  for (const role of ["tournament_organizer", "sports_media"]) {
    assert.deepEqual(youtubeSubmissionWorkflow(role, "user", "tournament"), {
      approvalStatus: "submitted", published: false,
    });
    assert.throws(() => youtubeSubmissionWorkflow(role, "user", "standalone"), { status: 403 });
  }
});

test("Facebook status updates are limited to owners and the authorized submitter", () => {
  const broadcast = { submittedBy: "organizer", tournamentId: "tournament" };
  assert.equal(canReportFacebookStatus("system_owner", "owner", broadcast), true);
  assert.equal(canReportFacebookStatus("tournament_organizer", "organizer", broadcast), true);
  assert.equal(canReportFacebookStatus("tournament_organizer", "other", broadcast), false);
  assert.equal(canReportFacebookStatus("team_manager", "organizer", broadcast), false);
  assert.equal(canReportFacebookStatus("tournament_organizer", "organizer", { ...broadcast, tournamentId: null }), false);
});

test("viewing sessions use UUID tokens with a 30-minute cookie and 30-day retention", () => {
  assert.equal(isViewingSessionToken("7db9bc2b-1552-4c7f-8d28-064f187903ee"), true);
  assert.equal(isViewingSessionToken("not-a-session"), false);
  assert.equal(VIEWING_SESSION_SECONDS, 1800);
  assert.equal(VIEWING_SESSION_RETENTION_MS, 30 * 24 * 60 * 60 * 1000);
});

test("Facebook links are normalized to supported video paths and safe player URLs", () => {
  for (const [input, normalized] of [
    ["https://m.facebook.com/watch/live/?v=123456&extra=test", "https://www.facebook.com/watch/?v=123456"],
    ["https://www.facebook.com/team/videos/123456/", "https://www.facebook.com/team/videos/123456/"],
    ["https://facebook.com/reel/123456/", "https://www.facebook.com/reel/123456/"],
  ]) {
    assert.equal(parseFacebookVideoUrl(input), normalized);
    const embed = new URL(facebookEmbedUrl(input));
    assert.equal(embed.origin, "https://www.facebook.com");
    assert.equal(embed.pathname, "/plugins/video.php");
    assert.equal(embed.searchParams.get("href"), normalized);
  }
  for (const input of ["https://facebook.com.evil.example/watch?v=123", "http://facebook.com/watch?v=123", "https://facebook.com/plugins/video.php?href=bad", "<iframe></iframe>", "https://facebook.com/watch?v=abc", "https://facebook.com.evil@evil.example/watch?v=123"]) {
    assert.equal(parseFacebookVideoUrl(input), null);
    assert.equal(facebookEmbedUrl(input), null);
  }
});

test("broadcast model accepts legacy tournament and standalone references without mixing them", () => {
  const id = () => new mongoose.Types.ObjectId();
  const common = {
    organizerId: id(), submittedBy: id(), submittedRole: "system_owner",
    broadcasterName: "Broadcaster", title: "Match", originalUrl: "https://youtu.be/abcdefghijk",
    youtubeVideoId: "abcdefghijk",
  };
  const legacy = new YouTubeBroadcast({ ...common, tournamentId: id(), matchId: id(), organizationId: id() });
  assert.equal(legacy.validateSync(), undefined);
  const standalone = new YouTubeBroadcast({ ...common, standaloneMatchId: id() });
  assert.equal(standalone.validateSync(), undefined);
  const facebook = new YouTubeBroadcast({ ...common, provider: "facebook", youtubeVideoId: undefined, originalUrl: "https://www.facebook.com/watch/?v=123", standaloneMatchId: id() });
  assert.equal(facebook.validateSync(), undefined);
  assert.ok(new YouTubeBroadcast({ ...common, youtubeVideoId: undefined, standaloneMatchId: id() }).validateSync()?.errors.youtubeVideoId);
  const mixed = new YouTubeBroadcast({ ...common, standaloneMatchId: id(), matchId: id() });
  assert.ok(mixed.validateSync()?.errors.standaloneMatchId);
  const missing = new YouTubeBroadcast(common);
  assert.ok(missing.validateSync()?.errors.matchId);
});
