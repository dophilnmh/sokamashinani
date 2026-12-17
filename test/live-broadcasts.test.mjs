import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import {
  canProvisionOfficialBroadcast,
  computeBroadcastAccess,
  signMuxPlaybackToken,
  signMuxWebhookTestValue,
  verifyMuxWebhookSignature,
} from "../src/app/lib/live-broadcast-rules.mjs";

test("official broadcast provisioning requires broadcaster approval and tournament authorization", () => {
  assert.equal(
    canProvisionOfficialBroadcast({
      role: "sports_media",
      broadcasterApproved: true,
      tournamentAuthorized: true,
    }),
    true
  );
  assert.equal(
    canProvisionOfficialBroadcast({
      role: "sports_media",
      broadcasterApproved: false,
      tournamentAuthorized: true,
    }),
    false
  );
  assert.equal(
    canProvisionOfficialBroadcast({
      role: "sports_media",
      broadcasterApproved: true,
      tournamentAuthorized: false,
    }),
    false
  );
  assert.equal(
    canProvisionOfficialBroadcast({
      role: "system_owner",
      broadcasterApproved: false,
      tournamentAuthorized: false,
    }),
    true
  );
  assert.equal(
    canProvisionOfficialBroadcast({
      role: "tournament_organizer",
      broadcasterApproved: true,
      tournamentAuthorized: true,
    }),
    false
  );
});

test("live broadcast access respects preview expiry and verified purchase", () => {
  const now = new Date("2026-12-16T08:00:00Z");
  const previewExpiresAt = new Date(now.getTime() + 60_000);
  const base = {
    status: "live",
    accessType: "preview",
    priceKES: 100,
    previewMinutes: 2,
    now,
  };

  assert.equal(computeBroadcastAccess({ ...base }).access, "preview_available");
  assert.equal(
    computeBroadcastAccess({ ...base, previewExpiresAt }).access,
    "preview"
  );
  assert.equal(
    computeBroadcastAccess({
      ...base,
      previewExpiresAt: new Date(now.getTime() - 1),
    }).access,
    "locked"
  );
  assert.equal(
    computeBroadcastAccess({ ...base, isPaid: true, previewExpiresAt }).access,
    "full"
  );
  assert.deepEqual(computeBroadcastAccess({ ...base, status: "ended" }), {
    access: "unavailable",
    status: "ended",
  });
});

test("Mux playback tokens are signed, playback-scoped and expire at the server decision", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const now = 1_800_000_000_000;
  const expiresAt = new Date(now + 60_000);
  const token = signMuxPlaybackToken({
    playbackId: "mux-playback-id",
    expiresAt,
    keyId: "mux-signing-key",
    privateKey,
    now,
  });
  const payload = jwt.verify(token, publicKey, { algorithms: ["RS256"] });

  assert.equal(payload.sub, "mux-playback-id");
  assert.equal(payload.aud, "v");
  assert.equal(payload.kid, "mux-signing-key");
  assert.equal(payload.exp, Math.floor(expiresAt.getTime() / 1000));
  assert.equal(jwt.decode(token, { complete: true }).header.kid, "mux-signing-key");
  assert.throws(
    () => signMuxPlaybackToken({
      playbackId: "mux-playback-id",
      expiresAt: new Date(now),
      keyId: "mux-signing-key",
      privateKey,
      now,
    }),
    /expired/
  );
});

test("Mux webhook signatures reject tampering and stale timestamps", () => {
  const rawBody = JSON.stringify({ type: "video.live_stream.active" });
  const secret = `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`;
  const now = 1_800_000_000_000;
  const timestamp = Math.floor(now / 1000);
  const signature = signMuxWebhookTestValue(rawBody, secret, timestamp);

  assert.equal(verifyMuxWebhookSignature(rawBody, signature, secret, now), true);
  assert.equal(verifyMuxWebhookSignature(`${rawBody} `, signature, secret, now), false);
  assert.equal(
    verifyMuxWebhookSignature(rawBody, signature, secret, now + 301_000),
    false
  );
});
