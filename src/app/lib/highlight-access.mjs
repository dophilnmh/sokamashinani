export function previewAccessDecision({
  priceKES,
  previewSeconds,
  previewExpiresAt,
  now = new Date(),
}) {
  if (priceKES === 0) return { access: "full" };
  if (!previewExpiresAt || previewSeconds <= 0) {
    return { access: "locked" };
  }
  const expiresAt = new Date(previewExpiresAt);
  if (now < expiresAt) return { access: "preview", expiresAt };
  return { access: "locked", expiresAt };
}

export function highlightPaymentAccessActive(
  purchaseSnapshot,
  now = new Date()
) {
  const expiresAt = purchaseSnapshot?.accessExpiresAt;
  return !expiresAt || now < new Date(expiresAt);
}
