import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/app/lib/api";
import { publicLiveStreams } from "@/app/lib/public-live-streams";
import connect from "@/app/utils/db";

export async function GET() {
  try {
    await connect();
    return NextResponse.json(await publicLiveStreams(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
