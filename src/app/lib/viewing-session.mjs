export const VIEWING_SESSION_SECONDS = 30 * 60;
export const VIEWING_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function isViewingSessionToken(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
