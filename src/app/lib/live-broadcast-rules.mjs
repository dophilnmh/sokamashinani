import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";

export function signMuxPlaybackToken({ playbackId, expiresAt, keyId, privateKey, now = Date.now() }) {
  const expiresIn = Math.floor((expiresAt.getTime() - now) / 1000);
  if (expiresIn < 1) throw new Error("Playback authorization has expired.");
  return jwt.sign(
    {
      sub: playbackId,
      aud: "v",
      exp: Math.floor(expiresAt.getTime() / 1000),
      kid: keyId,
    },
    privateKey,
    { algorithm: "RS256", keyid: keyId }
  );
}

export function canProvisionOfficialBroadcast({
  role,
  broadcasterApproved,
  tournamentAuthorized,
}) {
  if (role === "system_owner") return true;
  return (
    role === "sports_media" &&
    broadcasterApproved &&
    tournamentAuthorized
  );
}

export function computeBroadcastAccess({
  status,
  accessType,
  priceKES,
  previewMinutes,
  previewExpiresAt,
  isPaid,
  now = new Date(),
}) {
  if (status !== "live") return { access: "unavailable", status };
  if (accessType === "free" || priceKES === 0) return { access: "full" };
  if (isPaid) return { access: "full" };
  if (accessType === "preview" && previewMinutes > 0) {
    if (!previewExpiresAt) return { access: "preview_available" };
    if (new Date(previewExpiresAt).getTime() > now.getTime()) {
      return { access: "preview", expiresAt: new Date(previewExpiresAt) };
    }
  }
  return { access: "locked", expiresAt: previewExpiresAt || null };
}

export function verifyMuxWebhookSignature(rawBody, signatureHeader, secret, now = Date.now()) {
  const values = Object.fromEntries(
    String(signatureHeader || "")
      .split(",")
      .map((part) => part.trim().split("=", 2))
      .filter(([key, value]) => key && value)
  );
  const timestamp = Number(values.t);
  if (!Number.isInteger(timestamp) || !values.v1 || !secret?.startsWith("whsec_")) return false;
  if (Math.abs(Math.floor(now / 1000) - timestamp) > 300) return false;
  const secretBytes = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = createHmac("sha256", secretBytes)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  const supplied = Buffer.from(values.v1, "base64");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function signMuxWebhookTestValue(rawBody, secret, timestamp) {
  const secretBytes = Buffer.from(secret.slice("whsec_".length), "base64");
  return `t=${timestamp},v1=${createHmac("sha256", secretBytes)
    .update(`${timestamp}.${rawBody}`)
    .digest("base64")}`;
}
