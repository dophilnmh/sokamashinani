import { NextResponse } from "next/server";
import connect from "@/app/utils/db";
import { apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { getPublicMatchState } from "@/app/lib/public-match";

export async function GET(_request, { params }) {
  try {
    const { matchId } = await params;
    if (!isValidObjectId(matchId)) {
      return NextResponse.json({ error: "Match not found." }, { status: 404 });
    }
    await connect();
    return NextResponse.json(await getPublicMatchState(matchId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
