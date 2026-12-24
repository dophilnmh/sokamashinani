import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { publicExternalStream } from "@/app/lib/public-live-streams";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import connect from "@/app/utils/db";

export async function GET(_request, { params }) {
  try {
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    await connect();
    const broadcast = await YouTubeBroadcast.findById(broadcastId).lean();
    const stream = await publicExternalStream(broadcast);
    if (!stream) throw new ApiError(404, "Broadcast not found.");
    return NextResponse.json({ broadcast: stream }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
