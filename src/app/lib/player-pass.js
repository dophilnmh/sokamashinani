import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { ApiError } from "./api-error.js";

function getPassSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError(503, "Player QR passes are temporarily unavailable.");
  }
  return secret;
}

function signatureFor(playerId, registrationNumber, version) {
  return createHmac("sha256", getPassSecret())
    .update(`${playerId}:${registrationNumber}:${version}`)
    .digest("base64url");
}

export async function createPlayerPass(player) {
  if (
    !player.registrationNumber ||
    player.status !== "verified" ||
    player.duplicateReviewStatus === "flagged"
  ) {
    throw new ApiError(409, "Only verified players can receive a QR pass.");
  }
  const playerId = player._id.toString();
  const version = Number(player.qrPassVersion) || 1;
  const signature = signatureFor(playerId, player.registrationNumber, version);
  const pass = `LOCALSCORE-PLAYER:${playerId}:${player.registrationNumber}:${version}:${signature}`;
  const qrDataUrl = await QRCode.toDataURL(pass, {
    errorCorrectionLevel: "M",
    margin: 2,
    scale: 6,
  });
  return { pass, qrDataUrl, version };
}

export function verifyPlayerPass(pass) {
  if (typeof pass !== "string" || pass.length > 300) return null;
  const parts = pass.split(":");
  if (
    parts.length !== 5 ||
    parts[0] !== "LOCALSCORE-PLAYER" ||
    !/^[a-f\d]{24}$/i.test(parts[1]) ||
    !/^LS-\d{4}-[A-F0-9]{16}$/.test(parts[2]) ||
    !/^[1-9]\d{0,5}$/.test(parts[3]) ||
    !/^[A-Za-z0-9_-]{43}$/.test(parts[4])
  ) {
    return null;
  }
  const expected = Buffer.from(signatureFor(parts[1], parts[2], parts[3]));
  const actual = Buffer.from(parts[4]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  return {
    playerId: parts[1],
    registrationNumber: parts[2],
    version: Number(parts[3]),
  };
}

export function createRegistrationNumber(date = new Date()) {
  return `LS-${date.getUTCFullYear()}-${randomBytes(8).toString("hex").toUpperCase()}`;
}
