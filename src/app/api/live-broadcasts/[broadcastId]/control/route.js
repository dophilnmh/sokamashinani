import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { muxRequest } from "@/app/lib/live-broadcast";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";

async function mayManage(user, broadcast, action) {
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("media:manage");
    return;
  }
  if (user.role === USER_ROLES.SPORTS_MEDIA && broadcast.broadcasterId.toString() === user._id.toString()) {
    await requirePermission("media:read");
    return;
  }
  if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER && action === "end") {
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, broadcast.organizationId, true);
    return;
  }
  throw new ApiError(403, "You do not have permission to control this broadcast.");
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    const body = await readJson(request);
    if (!["start", "end", "cancel"].includes(body.action)) {
      throw new ApiError(400, "Choose start, end or cancel.");
    }
    await connect();
    const broadcast = await LiveBroadcast.findById(broadcastId);
    if (!broadcast) throw new ApiError(404, "Broadcast not found.");
    await mayManage(user, broadcast, body.action);

    if (body.action === "start") {
      if (broadcast.platformOwnerStream) {
        if (user.role !== USER_ROLES.SYSTEM_OWNER) {
          throw new ApiError(403, "Only the system owner can start this platform broadcast.");
        }
      } else {
        const application = await MediaApplication.exists({
          userId: user._id,
          status: "approved",
        });
        const authorization = await MediaTournamentAuthorization.exists({
          tournamentId: broadcast.tournamentId,
          broadcasterId: broadcast.broadcasterId,
          revokedAt: null,
        });
        if (
          user._id.toString() !== broadcast.broadcasterId.toString() ||
          !application ||
          !authorization
        ) {
          throw new ApiError(403, "Only the currently approved and authorized broadcaster can start this stream.");
        }
      }
      if (broadcast.status !== "scheduled") {
        throw new ApiError(409, "Only a scheduled broadcast can be prepared.");
      }
      broadcast.status = "preparing";
      broadcast.startedBy = user._id;
    } else if (body.action === "cancel") {
      if (!["scheduled", "preparing"].includes(broadcast.status)) {
        throw new ApiError(409, "Only a scheduled or preparing broadcast can be cancelled.");
      }
      try {
        await muxRequest(`/live-streams/${broadcast.muxLiveStreamId}/disable`, { method: "POST" });
      } catch (error) {
        throw new ApiError(503, `Mux could not disable this stream: ${error.message}`);
      }
      broadcast.status = "cancelled";
      broadcast.endedBy = user._id;
      broadcast.endedAt = new Date();
      broadcast.currentViewers = 0;
    } else {
      if (!["preparing", "live"].includes(broadcast.status)) {
        throw new ApiError(409, "Only a preparing or live broadcast can be ended.");
      }
      try {
        await muxRequest(`/live-streams/${broadcast.muxLiveStreamId}/complete`, { method: "POST" });
      } catch (error) {
        throw new ApiError(503, `Mux could not complete this stream: ${error.message}`);
      }
      broadcast.status = "ended";
      broadcast.endedBy = user._id;
      broadcast.endedAt = new Date();
      broadcast.currentViewers = 0;
    }
    await broadcast.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: `live_broadcast.${body.action}`,
      resourceType: "live_broadcast",
      resourceId: broadcast._id,
      metadata: { status: broadcast.status },
    });
    return NextResponse.json({ broadcast: { id: broadcast._id, status: broadcast.status } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
