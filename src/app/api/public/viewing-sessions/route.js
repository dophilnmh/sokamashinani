import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import WebsiteViewingSession from "@/app/models/WebsiteViewingSession";
import connect from "@/app/utils/db";
import { isViewingSessionToken, VIEWING_SESSION_RETENTION_MS, VIEWING_SESSION_SECONDS } from "@/app/lib/viewing-session.mjs";

const COOKIE = "sm_viewing_session";

export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) throw new ApiError(403, "Invalid request origin.");
    const existing = request.cookies.get(COOKIE)?.value;
    const token = isViewingSessionToken(existing) ? existing : randomUUID();
    const sessionHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    await connect();
    await WebsiteViewingSession.updateOne(
      { sessionHash },
      { $set: { lastSeenAt: now, expiresAt: new Date(now.getTime() + VIEWING_SESSION_RETENTION_MS) }, $setOnInsert: { sessionHash, createdAt: now } },
      { upsert: true }
    );
    const response = NextResponse.json({ recorded: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: VIEWING_SESSION_SECONDS });
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
}
