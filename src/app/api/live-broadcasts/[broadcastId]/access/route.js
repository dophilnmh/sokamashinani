import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import {
  computeBroadcastAccess,
  createMuxPlaybackToken,
} from "@/app/lib/live-broadcast";
import { hashViewerIdentity } from "@/app/lib/highlight-viewer";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import LiveBroadcastPreviewSession from "@/app/models/LiveBroadcastPreviewSession";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Payment from "@/app/models/Payment";
import Tournament from "@/app/models/Tournament";
import { recordContentView } from "@/app/lib/content-view";
import { getGuestAccessToken, hashGuestAccessToken } from "@/app/lib/highlight-viewer";
import connect from "@/app/utils/db";

const PLAYBACK_TOKEN_TTL_MS = 60 * 1000;

function accessResponse(body) {
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

async function getAccess(broadcastId) {
  const session = await auth();
  const user = session?.user?.id ? await requireCurrentUser() : null;
  const broadcast = await LiveBroadcast.findById(broadcastId);
  if (!broadcast) throw new ApiError(404, "Broadcast not found.");
  if (!broadcast.platformOwnerStream) {
    const [approvedBroadcaster, authorization] = await Promise.all([
      MediaApplication.exists({ userId: broadcast.broadcasterId, status: "approved" }),
      MediaTournamentAuthorization.exists({
        tournamentId: broadcast.tournamentId,
        broadcasterId: broadcast.broadcasterId,
        revokedAt: null,
      }),
    ]);
    if (!approvedBroadcaster || !authorization) {
      return accessResponse({
        access: "unavailable",
        status: "cancelled",
        title: broadcast.title,
        description: "This broadcast is unavailable because its broadcaster authorization is no longer active.",
      });
    }
  }
  const tournament = await Tournament.findById(broadcast.tournamentId)
    .select("status approvalStatus paymentStatus");
  if (
    !tournament ||
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved" ||
    !["approved", "active", "published"].includes(tournament.status)
  ) {
    throw new ApiError(404, "This tournament stream is unavailable.");
  }
  if (broadcast.accessType !== "free" && !user) {
    return accessResponse({
      access: "sign_in_required",
      title: broadcast.title,
      description: "Sign in to start a preview or unlock this stream. Your account keeps access consistent across devices.",
      broadcastId: broadcast._id,
    });
  }

  const viewerIdentity = user
    ? `user:${user._id}`
    : `guest:${hashGuestAccessToken(await getGuestAccessToken())}`;
  const viewerHash = hashViewerIdentity(`${broadcast._id}:${viewerIdentity}`);
  const paidPayment = user
    ? await Payment.findOne({
        purchaseType: "LIVE_STREAM_UNLOCK",
        relatedItemId: broadcast._id,
        status: "successful",
        customerId: user._id,
      }).select("_id purchaseSnapshot").lean()
    : null;
  let previewSession = await LiveBroadcastPreviewSession.findOne({
    broadcastId: broadcast._id,
    viewerHash,
  }).lean();
  const decision = computeBroadcastAccess({
    status: broadcast.status,
    accessType: broadcast.accessType,
    priceKES: broadcast.priceKES,
    previewMinutes: broadcast.previewMinutes,
    previewExpiresAt: previewSession?.previewExpiresAt,
    isPaid: Boolean(paidPayment),
  });

  if (decision.access === "preview_available") {
    const now = new Date();
    try {
      previewSession = await LiveBroadcastPreviewSession.findOneAndUpdate(
        { broadcastId: broadcast._id, viewerHash },
        {
          $setOnInsert: {
            broadcastId: broadcast._id,
            viewerHash,
            previewStartedAt: now,
            previewExpiresAt: new Date(now.getTime() + broadcast.previewMinutes * 60 * 1000),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
    } catch (error) {
      if (error?.code !== 11000) throw error;
      previewSession = await LiveBroadcastPreviewSession.findOne({
        broadcastId: broadcast._id,
        viewerHash,
      }).lean();
    }
  }

  const updatedDecision = computeBroadcastAccess({
    status: broadcast.status,
    accessType: broadcast.accessType,
    priceKES: broadcast.priceKES,
    previewMinutes: broadcast.previewMinutes,
    previewExpiresAt: previewSession?.previewExpiresAt,
    isPaid: Boolean(paidPayment),
  });
  const result = {
    ...updatedDecision,
    title: broadcast.title,
    description: broadcast.description,
    priceKES: broadcast.priceKES,
    previewMinutes: broadcast.previewMinutes,
    broadcastId: broadcast._id,
  };
  if (["full", "preview"].includes(updatedDecision.access)) {
    const now = Date.now();
    const tokenExpiresAt = new Date(
      Math.min(
        now + PLAYBACK_TOKEN_TTL_MS,
        updatedDecision.access === "preview"
          ? new Date(updatedDecision.expiresAt).getTime()
          : now + PLAYBACK_TOKEN_TTL_MS
      )
    );
    if (tokenExpiresAt.getTime() <= now) {
      return accessResponse({
        ...result,
        access: "locked",
        expiresAt: updatedDecision.expiresAt || null,
      });
    }
    let playbackToken;
    try {
      playbackToken = createMuxPlaybackToken(
        broadcast.muxPlaybackId,
        tokenExpiresAt,
        now
      );
    } catch (error) {
      throw new ApiError(503, `Secure playback is temporarily unavailable: ${error.message}`);
    }
    result.playbackId = broadcast.muxPlaybackId;
    result.playbackToken = playbackToken;
    result.tokenExpiresAt = tokenExpiresAt;
    await recordContentView("live_broadcast", broadcast._id, viewerHash);
  }
  return accessResponse(result);
}

export async function GET(_request, { params }) {
  try {
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    await connect();
    return await getAccess(broadcastId);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
