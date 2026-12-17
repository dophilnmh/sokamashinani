import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import PlatformSetting from "@/app/models/PlatformSetting";
import { signMuxPlaybackToken } from "./live-broadcast-rules.mjs";

export const DEFAULT_LIVE_STREAM_SETTINGS = {
  defaultLiveStreamPreviewMinutes: 2,
  defaultLiveStreamPriceKES: 100,
  defaultLiveStreamAccessPolicy: "rest_of_broadcast",
};

export {
  computeBroadcastAccess,
  signMuxWebhookTestValue,
  verifyMuxWebhookSignature,
} from "./live-broadcast-rules.mjs";

export function assertStreamEncryptionConfigured() {
  getEncryptionKey();
}

const CREDENTIAL_CIPHER = "aes-256-gcm";

export async function getLiveStreamSettings() {
  const setting = await PlatformSetting.findOne({ key: "platform" })
    .select("values")
    .lean();
  return { ...DEFAULT_LIVE_STREAM_SETTINGS, ...(setting?.values || {}) };
}

function getEncryptionKey() {
  const value = process.env.MUX_CREDENTIAL_ENCRYPTION_KEY || "";
  const key = /^[a-f\d]{64}$/i.test(value)
    ? Buffer.from(value, "hex")
    : Buffer.from(value, "base64");
  if (key.length !== 32) {
    throw new Error("MUX_CREDENTIAL_ENCRYPTION_KEY must encode exactly 32 bytes.");
  }
  return key;
}

export function encryptStreamKey(streamKey) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(CREDENTIAL_CIPHER, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(streamKey, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptStreamKey(value) {
  const [iv, authTag, ciphertext] = value.split(".").map((part) => Buffer.from(part, "base64url"));
  if (!iv || !authTag || !ciphertext) throw new Error("Stored Mux stream credentials are invalid.");
  const decipher = createDecipheriv(CREDENTIAL_CIPHER, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

function muxConfig() {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;
  if (!tokenId || !tokenSecret) throw new Error("Mux API credentials are not configured.");
  return { tokenId, tokenSecret };
}

export async function muxRequest(path, { method = "GET", body } = {}) {
  const { tokenId, tokenSecret } = muxConfig();
  let response;
  try {
    response = await fetch(`https://api.mux.com/video/v1${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${tokenId}:${tokenSecret}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error("Could not reach the Mux streaming service.");
  }
  if (response.status === 204) return null;
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Mux returned an unreadable response.");
  }
  if (!response.ok) {
    throw new Error(payload?.error?.messages?.[0] || `Mux returned HTTP ${response.status}.`);
  }
  return payload.data;
}

export async function createMuxLiveStream({ title }) {
  const liveStream = await muxRequest("/live-streams", {
    method: "POST",
    body: {
      playback_policies: ["signed"],
      new_asset_settings: { playback_policies: ["signed"] },
      latency_mode: "low",
      reconnect_window: 60,
      passthrough: title.slice(0, 100),
    },
  });
  const playbackId = liveStream.playback_ids?.find(({ policy }) => policy === "signed")?.id;
  if (!liveStream.id || !liveStream.stream_key || !playbackId) {
    throw new Error("Mux did not return the required stream credentials.");
  }
  return {
    liveStreamId: liveStream.id,
    streamKey: liveStream.stream_key,
    playbackId,
    status: liveStream.status,
  };
}

function getSigningKey() {
  const keyId = process.env.MUX_SIGNING_KEY_ID;
  const rawKey = process.env.MUX_SIGNING_PRIVATE_KEY;
  if (!keyId || !rawKey) throw new Error("Mux playback signing credentials are not configured.");
  const privateKey = rawKey.includes("-----BEGIN")
    ? rawKey.replace(/\\n/g, "\n")
    : Buffer.from(rawKey, "base64").toString("utf8");
  if (!privateKey.includes("-----BEGIN")) {
    throw new Error("MUX_SIGNING_PRIVATE_KEY must be a PEM key or base64-encoded PEM.");
  }
  return { keyId, privateKey };
}

export function createMuxPlaybackToken(playbackId, expiresAt, now = Date.now()) {
  const { keyId, privateKey } = getSigningKey();
  return signMuxPlaybackToken({ playbackId, expiresAt, keyId, privateKey, now });
}

