export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { auth } from "./app/auth";

export async function middleware(req) {
  const session = await auth();
  if (session) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: [
    "/dashboard",
    "/owner/:path*",
    "/organizer/:path*",
    "/team-manager/:path*",
    "/match-official/:path*",
    "/sports-media/:path*",
    "/visitor/:path*",
  ],
};
