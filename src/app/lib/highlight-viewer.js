import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const GUEST_COOKIE = "soka_guest_access";
const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export async function getGuestAccessToken() {
  const cookieStore = await cookies();
  let token = cookieStore.get(GUEST_COOKIE)?.value;
  if (!/^[a-f\d]{64}$/i.test(token || "")) {
    token = randomBytes(32).toString("hex");
    cookieStore.set(GUEST_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: GUEST_COOKIE_MAX_AGE,
    });
  }
  return token;
}

export function hashGuestAccessToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function hashViewerIdentity(identity) {
  return createHash("sha256").update(identity).digest("hex");
}
