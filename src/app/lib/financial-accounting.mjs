export const COLLECTED_PAYMENT_STATUSES = new Set([
  "successful",
  "partially_refunded",
  "refunded",
  "reversed",
]);

export function isCollectedPayment(payment) {
  return COLLECTED_PAYMENT_STATUSES.has(payment?.status) && Boolean(payment?.paidAt);
}

export function getRefundAmountKES(payment) {
  if (
    payment?.status === "reversed" &&
    (!Number.isInteger(payment.refundAmountKES) || payment.refundAmountKES === 0)
  ) {
    return payment.amountKES;
  }
  return payment?.refundAmountKES || 0;
}

export function getNetCollectionsKES({
  grossKES,
  refundsAndReversalsKES,
  providerFeesKES,
  paidCount,
  providerFeeCount,
}) {
  if (providerFeeCount !== paidCount) return null;
  return grossKES - refundsAndReversalsKES - providerFeesKES;
}
