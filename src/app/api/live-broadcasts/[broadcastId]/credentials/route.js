import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { decryptStreamKey } from "@/app/lib/live-broadcast";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import connect from "@/app/utils/db";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    await requirePermission("media:read");
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    await connect();
    const broadcast = await LiveBroadcast.findOne({
      _id: broadcastId,
      status: { $in: ["scheduled", "preparing", "live"] },
    }).select("+encryptedStreamKey");
    if (!broadcast) throw new ApiError(404, "Broadcast not found.");
    if (broadcast.platformOwnerStream) {
      if (
        user.role !== USER_ROLES.SYSTEM_OWNER ||
        broadcast.createdBy.toString() !== user._id.toString()
      ) {
        throw new ApiError(403, "Only the owner who created this platform broadcast can retrieve its RTMP credentials.");
      }
    } else {
      if (
        user.role !== USER_ROLES.SPORTS_MEDIA ||
        broadcast.broadcasterId.toString() !== user._id.toString()
      ) {
        throw new ApiError(403, "Only the authorized broadcaster can retrieve RTMP credentials.");
      }
      const [approved, authorized] = await Promise.all([
        MediaApplication.exists({ userId: user._id, status: "approved" }),
        MediaTournamentAuthorization.exists({
          tournamentId: broadcast.tournamentId,
          broadcasterId: user._id,
          revokedAt: null,
        }),
      ]);
      if (!approved || !authorized) {
        throw new ApiError(403, "Your broadcaster or tournament authorization is no longer active.");
      }
    }
    let streamKey;
    try {
      streamKey = decryptStreamKey(broadcast.encryptedStreamKey);
    } catch (error) {
      throw new ApiError(503, `RTMP credentials could not be decrypted: ${error.message}`);
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "live_broadcast.stream_key_accessed",
      resourceType: "live_broadcast",
      resourceId: broadcast._id,
    });
    return NextResponse.json(
      { ingest: { url: "rtmp://global-live.mux.com:5222/app", streamKey } },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
