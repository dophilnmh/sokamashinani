const PURCHASE_TYPE_CODE = /^[A-Z][A-Z0-9_]{2,79}$/;
const RESERVED_PURCHASE_TYPES = new Set([
  "TOURNAMENT_HOSTING",
  "HIGHLIGHT_UNLOCK",
  "LIVE_STREAM_UNLOCK",
]);

export function parsePurchaseTypeEntries(value = "", { requirePrice = false } = {}) {
  const entries = [];
  const seenCodes = new Set();
  for (const rawLine of String(value).split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    const separator = line.indexOf("=");
    const code = line.slice(0, separator).trim();
    const definition = line.slice(separator + 1).trim();
    const priceSeparator = definition.lastIndexOf("|");
    const name =
      priceSeparator < 0
        ? definition
        : definition.slice(0, priceSeparator).trim();
    const rawPrice =
      priceSeparator < 0 ? "" : definition.slice(priceSeparator + 1).trim();
    const priceKES = rawPrice ? Number(rawPrice) : null;

    if (
      separator < 0 ||
      !PURCHASE_TYPE_CODE.test(code) ||
      RESERVED_PURCHASE_TYPES.has(code) ||
      seenCodes.has(code) ||
      !name ||
      name.length > 80 ||
      (requirePrice && priceKES === null) ||
      (priceKES !== null &&
        (!Number.isInteger(priceKES) || priceKES < 1 || priceKES > 100000))
    ) {
      throw new Error(
        "Use unique CODE=Name|PriceKES entries. Codes must be uppercase, names are limited to 80 characters, and prices must be whole KES from 1 to 100,000."
      );
    }

    seenCodes.add(code);
    entries.push({ code, name, priceKES });
  }
  return entries;
}

export function purchaseTypeLabels(value = "") {
  return Object.fromEntries(
    parsePurchaseTypeEntries(value).map(({ code, name }) => [code, name])
  );
}
