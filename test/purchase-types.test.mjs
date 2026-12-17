import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePurchaseTypeEntries,
  purchaseTypeLabels,
} from "../src/app/lib/purchase-types.mjs";

test("parses configured service codes, labels, and immutable purchase prices", () => {
  assert.deepEqual(
    parsePurchaseTypeEntries(
      "TRAINING_CAMP=Youth training camp|2500\nEQUIPMENT=Team equipment|8000",
      { requirePrice: true }
    ),
    [
      { code: "TRAINING_CAMP", name: "Youth training camp", priceKES: 2500 },
      { code: "EQUIPMENT", name: "Team equipment", priceKES: 8000 },
    ]
  );
});

test("rejects malformed, duplicate, reserved, and out-of-range purchase types", () => {
  for (const invalid of [
    "TRAINING_CAMP=Youth camp",
    "TRAINING_CAMP=Youth camp|0",
    "TRAINING_CAMP=Youth camp|100001",
    "TOURNAMENT_HOSTING=Hosting|1000",
    "INVALID CODE=Service|1000",
    "EQUIPMENT=First|1000\nEQUIPMENT=Second|2000",
  ]) {
    assert.throws(
      () => parsePurchaseTypeEntries(invalid, { requirePrice: true }),
      /CODE=Name\|PriceKES/
    );
  }
});

test("revenue labels remain compatible with label-only historical configurations", () => {
  assert.deepEqual(
    purchaseTypeLabels("SERVICE_CODE=Youth training camp|2500"),
    { SERVICE_CODE: "Youth training camp" }
  );
  assert.deepEqual(
    purchaseTypeLabels("SERVICE_CODE=Legacy service"),
    { SERVICE_CODE: "Legacy service" }
  );
});
