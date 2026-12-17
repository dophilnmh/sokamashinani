import test from "node:test";
import assert from "node:assert/strict";
import {
  getNetCollectionsKES,
  getRefundAmountKES,
  isCollectedPayment,
} from "../src/app/lib/financial-accounting.mjs";

test("only provider-confirmed collected statuses are counted as collections", () => {
  const paidAt = new Date();
  for (const status of [
    "successful",
    "partially_refunded",
    "refunded",
    "reversed",
  ]) {
    assert.equal(isCollectedPayment({ status, paidAt }), true);
  }
  for (const status of ["pending", "failed", "cancelled", "expired"]) {
    assert.equal(isCollectedPayment({ status, paidAt }), false);
  }
  assert.equal(isCollectedPayment({ status: "successful" }), false);
});

test("reversals default to the full collected amount and partial refunds retain their exact amount", () => {
  assert.equal(
    getRefundAmountKES({ status: "reversed", amountKES: 2500 }),
    2500
  );
  assert.equal(
    getRefundAmountKES({
      status: "partially_refunded",
      amountKES: 2500,
      refundAmountKES: 700,
    }),
    700
  );
  assert.equal(
    getRefundAmountKES({
      status: "reversed",
      amountKES: 2500,
      refundAmountKES: 1200,
    }),
    1200
  );
});

test("net collections remain unavailable until every collected payment has a recorded fee", () => {
  assert.equal(
    getNetCollectionsKES({
      grossKES: 5000,
      refundsAndReversalsKES: 1000,
      providerFeesKES: 100,
      paidCount: 2,
      providerFeeCount: 1,
    }),
    null
  );
  assert.equal(
    getNetCollectionsKES({
      grossKES: 5000,
      refundsAndReversalsKES: 1000,
      providerFeesKES: 100,
      paidCount: 2,
      providerFeeCount: 2,
    }),
    3900
  );
  assert.equal(
    getNetCollectionsKES({
      grossKES: 5000,
      refundsAndReversalsKES: 0,
      providerFeesKES: 0,
      paidCount: 1,
      providerFeeCount: 1,
    }),
    5000
  );
  assert.equal(
    getNetCollectionsKES({
      grossKES: 1000,
      refundsAndReversalsKES: 1000,
      providerFeesKES: 25,
      paidCount: 1,
      providerFeeCount: 1,
    }),
    -25
  );
});
