import test from "node:test";
import assert from "node:assert/strict";
import {
  parseYouTubeDuration,
  parseYouTubeVideoId,
} from "../src/app/lib/youtube.js";
import {
  highlightPaymentAccessActive,
  previewAccessDecision,
} from "../src/app/lib/highlight-access.mjs";
import Payment from "../src/app/models/Payment.js";

test("parses supported YouTube video URLs and rejects untrusted or invalid links", () => {
  const id = "AbCdEfGhI_1";
  assert.equal(parseYouTubeVideoId(`https://www.youtube.com/watch?v=${id}&t=20`), id);
  assert.equal(parseYouTubeVideoId(`https://youtu.be/${id}`), id);
  assert.equal(parseYouTubeVideoId(`https://youtube.com/embed/${id}`), id);
  assert.equal(parseYouTubeVideoId(`https://youtube-nocookie.com/shorts/${id}`), id);
  assert.equal(parseYouTubeVideoId(`http://youtube.com/watch?v=${id}`), null);
  assert.equal(parseYouTubeVideoId(`https://youtube.com.evil.example/watch?v=${id}`), null);
  assert.equal(parseYouTubeVideoId("https://www.youtube.com/watch?v=not-a-video1"), null);
});

test("converts YouTube ISO 8601 durations to positive seconds", () => {
  assert.equal(parseYouTubeDuration("PT1H2M3S"), 3723);
  assert.equal(parseYouTubeDuration("PT45S"), 45);
  assert.equal(parseYouTubeDuration("PT0S"), null);
  assert.equal(parseYouTubeDuration("not-a-duration"), null);
});

test("preview access is one-time, expires at the server timestamp, and supports free videos", () => {
  const expiresAt = new Date("2026-04-04T12:00:30.000Z");
  assert.equal(
    previewAccessDecision({
      priceKES: 250,
      previewSeconds: 30,
      previewExpiresAt: expiresAt,
      now: new Date("2026-04-04T12:00:29.000Z"),
    }).access,
    "preview"
  );
  assert.equal(
    previewAccessDecision({
      priceKES: 250,
      previewSeconds: 30,
      previewExpiresAt: expiresAt,
      now: expiresAt,
    }).access,
    "locked"
  );
  assert.equal(
    previewAccessDecision({
      priceKES: 250,
      previewSeconds: 0,
      previewExpiresAt: expiresAt,
    }).access,
    "locked"
  );
  assert.equal(previewAccessDecision({ priceKES: 0, previewSeconds: 0 }).access, "full");
});

test("guest highlight payments do not require an account, while tournament payments still do", () => {
  const paymentData = {
    paymentReference: "LS1234567890",
    idempotencyKey: "a".repeat(64),
    idempotencyScopeHash: "b".repeat(64),
    purchaseType: "HIGHLIGHT_UNLOCK",
    relatedItemId: "507f1f77bcf86cd799439011",
    amountKES: 120,
    phoneNumber: "254712345678",
    purchaseSnapshot: { priceKES: 120 },
  };
  const guestPayment = new Payment(paymentData);
  assert.equal(guestPayment.validateSync()?.errors?.customerId, undefined);
  const tournamentPayment = new Payment({
    ...paymentData,
    purchaseType: "TOURNAMENT_HOSTING",
  });
  assert.ok(tournamentPayment.validateSync()?.errors?.customerId);
});

test("paid highlight entitlement follows the access-expiry snapshot, not updated settings", () => {
  const now = new Date("2026-04-04T12:00:00.000Z");
  assert.equal(
    highlightPaymentAccessActive(
      { accessExpiresAt: new Date("2026-04-05T12:00:00.000Z") },
      now
    ),
    true
  );
  assert.equal(
    highlightPaymentAccessActive(
      { accessExpiresAt: new Date("2026-04-03T12:00:00.000Z") },
      now
    ),
    false
  );
  assert.equal(highlightPaymentAccessActive({ accessDays: 0 }, now), true);
});
