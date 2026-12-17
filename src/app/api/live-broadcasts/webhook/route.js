import { NextResponse } from "next/server";
import { verifyMuxWebhookSignature } from "@/app/lib/live-broadcast";
import { apiErrorResponse, ApiError } from "@/app/lib/api";
import { writeAuditLog } from "@/app/lib/audit";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import connect from "@/app/utils/db";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const secret = process.env.MUX_WEBHOOK_SECRET;
    if (!secret) throw new ApiError(503, "Mux webhook verification is not configured.");
    const rawBody = await request.text();
    if (!verifyMuxWebhookSignature(rawBody, request.headers.get("mux-signature"), secret)) {
      throw new ApiError(401, "Mux webhook signature is invalid or expired.");
    }
    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      throw new ApiError(400, "Mux webhook body must be valid JSON.");
    }
    const liveStreamId = event?.data?.id;
    if (typeof event?.type !== "string" || typeof liveStreamId !== "string") {
      throw new ApiError(400, "Mux webhook event is incomplete.");
    }
    await connect();
    const broadcast = await LiveBroadcast.findOne({ muxLiveStreamId: liveStreamId });
    if (!broadcast) {
      return NextResponse.json({ accepted: true, ignored: true });
    }
    const eventAt = event.created_at ? new Date(event.created_at) : null;
    if (
      eventAt &&
      !Number.isNaN(eventAt.getTime()) &&
      broadcast.lastProviderEventAt &&
      eventAt <= broadcast.lastProviderEventAt
    ) {
      return NextResponse.json({ accepted: true, ignored: true });
    }
    if (["ended", "cancelled", "failed"].includes(broadcast.status)) {
      return NextResponse.json({ accepted: true, ignored: true });
    }

    let status;
    let message = "";
    if (event.type === "video.live_stream.active") {
      status = "live";
    } else if (event.type === "video.live_stream.idle") {
      status = broadcast.status === "live" ? "preparing" : broadcast.status;
      message = "Waiting for stream input or input interrupted; the broadcaster may reconnect.";
    } else if (event.type === "video.live_stream.completed") {
      status = "ended";
    } else if (event.type === "video.live_stream.disabled") {
      status = "failed";
      message = "The streaming provider disabled this live input.";
    } else {
      return NextResponse.json({ accepted: true, ignored: true });
    }

    const now = new Date();
    const previousStatus = broadcast.status;
    broadcast.status = status;
    broadcast.lastProviderSyncAt = now;
    if (eventAt && !Number.isNaN(eventAt.getTime())) {
      broadcast.lastProviderEventAt = eventAt;
    }
    broadcast.providerError = message;
    if (status === "live" && !broadcast.startedAt) broadcast.startedAt = now;
    if (status === "ended" && !broadcast.endedAt) broadcast.endedAt = now;
    if (["ended", "cancelled", "failed"].includes(status)) broadcast.currentViewers = 0;
    await broadcast.save();
    if (previousStatus !== status) {
      await writeAuditLog({
        action: "live_broadcast.status_changed",
        resourceType: "live_broadcast",
        resourceId: broadcast._id,
        metadata: { previousStatus, status, source: "mux_webhook", eventType: event.type },
      });
    }
    return NextResponse.json({ accepted: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
