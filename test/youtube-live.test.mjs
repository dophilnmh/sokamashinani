import test from "node:test";
import assert from "node:assert/strict";
import { parseYouTubeVideoId } from "../src/app/lib/youtube.js";
import { fetchYouTubeLiveStatus, youtubeLiveStatus } from "../src/app/lib/youtube-live.mjs";

const videoId = "abcdefghijk";
const status = { privacyStatus: "public", embeddable: true };

test("live status requires an accessible embeddable YouTube broadcast", () => {
  assert.equal(youtubeLiveStatus({ status, snippet: { liveBroadcastContent: "upcoming" } }), "upcoming");
  assert.equal(youtubeLiveStatus({ status, snippet: { liveBroadcastContent: "live" } }), "live");
  assert.equal(youtubeLiveStatus({ status, snippet: { liveBroadcastContent: "none" }, liveStreamingDetails: { actualEndTime: "2026-01-01T00:00:00Z" } }), "ended");
  assert.equal(youtubeLiveStatus({ status: { ...status, uploadStatus: "uploaded" }, snippet: { liveBroadcastContent: "none" }, liveStreamingDetails: { actualEndTime: "2026-01-01T00:00:00Z" } }), "processing");
  assert.equal(youtubeLiveStatus({ status: { ...status, privacyStatus: "unlisted" }, snippet: { liveBroadcastContent: "live" } }), "live");
  assert.equal(youtubeLiveStatus({ status: { ...status, privacyStatus: "private" }, snippet: { liveBroadcastContent: "live" } }), "unavailable");
  assert.equal(youtubeLiveStatus({ status: { ...status, embeddable: false }, snippet: { liveBroadcastContent: "live" } }), "unavailable");
  assert.equal(youtubeLiveStatus({ status, snippet: { liveBroadcastContent: "none" } }), "unavailable");
  assert.equal(youtubeLiveStatus(null), "unavailable");
});

test("replays require an accessible processed video and reject live or upcoming links", () => {
  const video = { status: { ...status, uploadStatus: "processed" }, snippet: { liveBroadcastContent: "none" } };
  assert.equal(youtubeLiveStatus(video, { allowReplay: true }), "ended");
  assert.equal(youtubeLiveStatus(video), "unavailable");
  assert.equal(youtubeLiveStatus({ ...video, status: { ...status, uploadStatus: "uploaded" } }, { allowReplay: true }), "processing");
  assert.equal(youtubeLiveStatus({ ...video, status }, { allowReplay: true }), "unavailable");
  for (const liveBroadcastContent of ["live", "upcoming"]) assert.equal(youtubeLiveStatus({ ...video, snippet: { liveBroadcastContent } }, { allowReplay: true }), "unavailable");
  for (const rejected of [{ ...status, privacyStatus: "private" }, { ...status, embeddable: false }]) assert.equal(youtubeLiveStatus({ ...video, status: { ...rejected, uploadStatus: "processed" } }, { allowReplay: true }), "unavailable");
  assert.equal(youtubeLiveStatus(null, { allowReplay: true }), "unavailable");
});

test("status lookup asks YouTube and does not infer live from the URL", async () => {
  let requested;
  const fetchVideo = async (url) => {
    requested = url;
    return { ok: true, json: async () => ({ items: [{ status, snippet: { liveBroadcastContent: "upcoming" } }] }) };
  };
  assert.equal(await fetchYouTubeLiveStatus(videoId, { apiKey: "test-key", fetchVideo }), "upcoming");
  assert.equal(requested.hostname, "www.googleapis.com");
  assert.equal(requested.searchParams.get("id"), videoId);
  assert.match(requested.searchParams.get("part"), /liveStreamingDetails/);
  assert.equal(await fetchYouTubeLiveStatus(videoId, { apiKey: "test-key", fetchVideo: async () => ({ ok: true, json: async () => ({ items: [] }) }) }), "unavailable");
  await assert.rejects(fetchYouTubeLiveStatus(videoId, { apiKey: "", fetchVideo }), /set YOUTUBE_API_KEY on the server and restart/);
  await assert.rejects(fetchYouTubeLiveStatus(videoId, { apiKey: "test-key", fetchVideo: async () => ({ ok: false }) }), /could not verify/);
  await assert.rejects(fetchYouTubeLiveStatus("bad", { apiKey: "test-key", fetchVideo }), /valid YouTube/);
});

test("YouTube link validation accepts known video URLs but not arbitrary embeds", () => {
  for (const value of [
    `https://youtu.be/${videoId}`,
    `https://www.youtube.com/watch?v=${videoId}`,
    `https://www.youtube.com/live/${videoId}`,
    `https://www.youtube-nocookie.com/embed/${videoId}`,
  ]) assert.equal(parseYouTubeVideoId(value), videoId);
  for (const value of [`https://evil.example/watch?v=${videoId}`, `<iframe src="https://youtube.com/embed/${videoId}">`, `http://youtube.com/watch?v=${videoId}`, "https://youtube.com/live/invalid"]) {
    assert.equal(parseYouTubeVideoId(value), null);
  }
});
