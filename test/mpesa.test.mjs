import test from "node:test";
import assert from "node:assert/strict";
import {
  callbackDetailsMatch,
  createPaymentReference,
  darajaTimestamp,
  mapDarajaResultCode,
  normalizeMpesaPhone,
} from "../src/app/lib/mpesa.js";

test("normalizes valid Kenyan M-Pesa phone formats and rejects invalid numbers", () => {
  assert.equal(normalizeMpesaPhone("0712 345 678"), "254712345678");
  assert.equal(normalizeMpesaPhone("+254 712 345 678"), "254712345678");
  assert.equal(normalizeMpesaPhone("112345678"), "254112345678");
  assert.equal(normalizeMpesaPhone("254812345678"), null);
  assert.equal(normalizeMpesaPhone("071234567"), null);
});

test("validates callback amount, payer phone, and receipt as one payment", () => {
  const expected = {
    amount: 2500,
    phoneNumber: "0712345678",
    receipt: "QAB123XYZ9",
    expectedAmount: 2500,
    expectedPhoneNumber: "254712345678",
  };
  assert.equal(callbackDetailsMatch(expected), true);
  assert.equal(callbackDetailsMatch({ ...expected, amount: 2499 }), false);
  assert.equal(callbackDetailsMatch({ ...expected, phoneNumber: "0712345679" }), false);
  assert.equal(callbackDetailsMatch({ ...expected, receipt: "" }), false);
});

test("creates compact references and maps final M-Pesa result states", () => {
  assert.match(createPaymentReference(), /^LS[A-F0-9]{10}$/);
  assert.equal(mapDarajaResultCode(1032), "cancelled");
  assert.equal(mapDarajaResultCode(1037), "expired");
  assert.equal(mapDarajaResultCode(1), "failed");
  assert.match(darajaTimestamp(new Date("2026-01-02T03:04:05.000Z")), /^\d{14}$/);
});
