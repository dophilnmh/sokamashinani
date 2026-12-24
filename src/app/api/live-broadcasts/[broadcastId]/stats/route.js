import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { muxRequest } from "@/app/lib/live-broadcast";
import { USER_ROLES } from "@/app/lib/roles";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import LiveBroadcastPreviewSession from "@/app/models/LiveBroadcastPreviewSession";
import Payment from "@/app/models/Payment";
import connect from "@/app/utils/db";

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    await connect();
    const broadcast = await LiveBroadcast.findById(broadcastId);
    if (!broadcast) throw new ApiError(404, "Broadcast not found.");
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
    } else if (user.role === USER_ROLES.SPORTS_MEDIA && broadcast.broadcasterId.toString() === user._id.toString()) {
      await requirePermission("media:read");
    } else if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
      await requirePermission("tournaments:read");
      await requireOrganizationAccess(user, broadcast.organizationId);
    } else {
      throw new ApiError(403, "You do not have permission to view these statistics.");
    }

    let activeViewers = broadcast.currentViewers;
    let providerStatsAvailable = false;
    if (broadcast.status === "live") {
      try {
        const providerStream = await muxRequest(`/live-streams/${broadcast.muxLiveStreamId}`);
        if (Number.isInteger(providerStream.active_viewer_count)) {
          activeViewers = providerStream.active_viewer_count;
          providerStatsAvailable = true;
          broadcast.currentViewers = activeViewers;
          broadcast.peakConcurrentViewers = Math.max(broadcast.peakConcurrentViewers, activeViewers);
          broadcast.lastViewerSampleAt = new Date();
          broadcast.lastProviderSyncAt = new Date();
          await broadcast.save();
        }
      } catch (error) {
        throw new ApiError(503, `Live audience statistics are temporarily unavailable: ${error.message}`);
      }
    }
    const [paymentTotals, previewViews] = await Promise.all([
      Payment.aggregate([
        {
          $match: {
            purchaseType: "LIVE_STREAM_UNLOCK",
            relatedItemId: broadcast._id,
            status: "successful",
          },
        },
        {
          $group: {
            _id: null,
            unlockCount: { $sum: 1 },
            grossKES: { $sum: "$amountKES" },
          },
        },
      ]),
      LiveBroadcastPreviewSession.countDocuments({ broadcastId: broadcast._id }),
    ]);
    return NextResponse.json({
      stats: {
        currentViewers: activeViewers,
        peakConcurrentViewers: broadcast.peakConcurrentViewers,
        totalViews: null,
        previewViewerSessions: previewViews,
        paidUnlocks: paymentTotals[0]?.unlockCount || 0,
        grossCollectionsKES: paymentTotals[0]?.grossKES || 0,
        providerStatsAvailable,
        lastProviderSyncAt: broadcast.lastProviderSyncAt,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
