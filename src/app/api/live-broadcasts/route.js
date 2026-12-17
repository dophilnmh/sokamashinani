import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import {
  assertStreamEncryptionConfigured,
  createMuxLiveStream,
  encryptStreamKey,
  getLiveStreamSettings,
  muxRequest,
} from "@/app/lib/live-broadcast";
import { canProvisionOfficialBroadcast } from "@/app/lib/live-broadcast-rules.mjs";
import { requireCurrentUser, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Match from "@/app/models/Match";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { writeAuditLog } from "@/app/lib/audit";

const approvedTournamentFilter = {
  paymentStatus: "successful",
  approvalStatus: "approved",
  status: { $in: ["approved", "active", "published"] },
};

function serializeBroadcast(broadcast) {
  return {
    id: broadcast._id,
    title: broadcast.title,
    description: broadcast.description,
    thumbnailUrl: broadcast.thumbnailUrl,
    scheduledStartAt: broadcast.scheduledStartAt,
    accessType: broadcast.accessType,
    priceKES: broadcast.priceKES,
    previewMinutes: broadcast.previewMinutes,
    status: broadcast.status,
    tournament: broadcast.tournamentId,
    match: broadcast.matchId,
    broadcaster: broadcast.broadcasterId,
    platformOwnerStream: broadcast.platformOwnerStream,
    peakConcurrentViewers: broadcast.peakConcurrentViewers,
    totalViews: broadcast.totalViews,
    currentViewers: broadcast.currentViewers,
    providerError: broadcast.providerError,
    createdAt: broadcast.createdAt,
  };
}

export async function GET(request) {
  try {
    await connect();
    const { searchParams } = new URL(request.url);
    const publicListing = searchParams.get("public") === "1";
    const session = publicListing ? null : await auth();
    const user = session?.user?.id ? await requireCurrentUser() : null;
    let filter;
    if (publicListing || !user) {
      filter = { status: "live" };
    } else if (user.role === USER_ROLES.SYSTEM_OWNER) {
      await requirePermission("media:manage");
      filter = {};
    } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
      await requirePermission("media:read");
      filter = { broadcasterId: user._id };
    } else if (user.role === USER_ROLES.TOURNAMENT_ORGANIZER) {
      await requirePermission("tournaments:manage");
      const [owned, memberships] = await Promise.all([
        Organization.find({ ownerId: user._id }).select("_id").lean(),
        OrganizationMembership.find({
          userId: user._id,
          role: "organization_manager",
        }).select("organizationId").lean(),
      ]);
      const organizationIds = [
        ...owned.map(({ _id }) => _id),
        ...memberships.map(({ organizationId }) => organizationId),
      ];
      filter = { organizationId: { $in: organizationIds } };
    } else {
      filter = { status: "live" };
    }

    const broadcasts = await LiveBroadcast.find(filter)
      .sort({ scheduledStartAt: -1 })
      .limit(100)
      .populate("tournamentId", "name")
      .populate({
        path: "matchId",
        select: "kickoffAt homeTeamId awayTeamId",
        populate: [
          { path: "homeTeamId", select: "teamName logoUrl" },
          { path: "awayTeamId", select: "teamName logoUrl" },
        ],
      })
      .populate("broadcasterId", "name")
      .lean();
    const result = broadcasts.map(serializeBroadcast);
    return NextResponse.json({ broadcasts: result });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    const isPlatformOwner = user.role === USER_ROLES.SYSTEM_OWNER;
    if (isPlatformOwner) {
      await requirePermission("media:manage");
    } else if (user.role === USER_ROLES.SPORTS_MEDIA) {
      await requirePermission("media:read");
    } else {
      throw new ApiError(403, "Only approved broadcasters or the system owner can create official streams.");
    }
    const body = await readJson(request);
    for (const field of ["tournamentId", "matchId"]) {
      if (!/^[a-f\d]{24}$/i.test(String(body[field] || ""))) {
        throw new ApiError(400, "Select a valid tournament and match.");
      }
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const thumbnailUrl = typeof body.thumbnailUrl === "string" ? body.thumbnailUrl.trim() : "";
    const scheduledStartAt = new Date(body.scheduledStartAt);
    const accessType = body.accessType;
    if (!title || title.length > 160 || description.length > 3000 || thumbnailUrl.length > 1000) {
      throw new ApiError(400, "Provide valid broadcast details.");
    }
    if (thumbnailUrl && !/^https:\/\/\S+$/i.test(thumbnailUrl)) {
      throw new ApiError(400, "Broadcast thumbnails must use HTTPS.");
    }
    if (Number.isNaN(scheduledStartAt.getTime())) {
      throw new ApiError(400, "Select a valid broadcast start time.");
    }
    if (!["free", "paid", "preview"].includes(accessType)) {
      throw new ApiError(400, "Choose free, paid or preview access.");
    }

    await connect();
    const application = isPlatformOwner
      ? null
      : await MediaApplication.findOne({
        userId: user._id,
        status: "approved",
      }).select("_id");
    const [tournament, match, authorization] = await Promise.all([
      Tournament.findOne({ _id: body.tournamentId, ...approvedTournamentFilter }),
      Match.findOne({
        _id: body.matchId,
        tournamentId: body.tournamentId,
        published: true,
        status: { $in: ["scheduled", "live"] },
      }).select("_id organizationId"),
      isPlatformOwner
        ? Promise.resolve(null)
        : MediaTournamentAuthorization.findOne({
            tournamentId: body.tournamentId,
            broadcasterId: user._id,
            revokedAt: null,
          }),
    ]);
    if (
      !tournament ||
      !match ||
      !canProvisionOfficialBroadcast({
        role: user.role,
        broadcasterApproved: Boolean(application),
        tournamentAuthorized: Boolean(authorization),
      })
    ) {
      throw new ApiError(403, "You are not authorized to stream a published match in this tournament.");
    }
    if (match.organizationId.toString() !== tournament.organizationId.toString()) {
      throw new ApiError(409, "The selected match does not belong to this tournament organization.");
    }
    const activeMatchBroadcast = await LiveBroadcast.exists({
      matchId: match._id,
      status: { $in: ["scheduled", "preparing", "live"] },
    });
    if (activeMatchBroadcast) {
      throw new ApiError(409, "This match already has an active official broadcast.");
    }

    const settings = await getLiveStreamSettings();
    const configuredPriceKES =
      accessType === "free"
        ? 0
        : tournament.liveStreamPriceKES ?? settings.defaultLiveStreamPriceKES;
    if (!Number.isInteger(configuredPriceKES) || configuredPriceKES < 0) {
      throw new ApiError(409, "The live stream price is not configured correctly.");
    }
    const resolvedAccessType = configuredPriceKES === 0 ? "free" : accessType;
    const priceKES = resolvedAccessType === "free" ? 0 : configuredPriceKES;
    const previewMinutes =
      resolvedAccessType === "preview" ? settings.defaultLiveStreamPreviewMinutes : 0;

    try {
      assertStreamEncryptionConfigured();
    } catch (error) {
      throw new ApiError(503, error.message);
    }
    let mux;
    try {
      mux = await createMuxLiveStream({ title });
    } catch (error) {
      throw new ApiError(503, `Live streaming could not be provisioned: ${error.message}`);
    }

    let broadcast;
    try {
      broadcast = await LiveBroadcast.create({
        broadcasterId: user._id,
        tournamentId: tournament._id,
        matchId: match._id,
        organizationId: tournament.organizationId,
        title,
        description,
        thumbnailUrl,
        scheduledStartAt,
        accessType: resolvedAccessType,
        priceKES,
        previewMinutes,
        muxLiveStreamId: mux.liveStreamId,
        muxPlaybackId: mux.playbackId,
        encryptedStreamKey: encryptStreamKey(mux.streamKey),
        createdBy: user._id,
        authorizedBy: authorization?.authorizedBy || user._id,
        platformOwnerStream: isPlatformOwner,
      });
    } catch (error) {
      try {
        await muxRequest(`/live-streams/${mux.liveStreamId}`, { method: "DELETE" });
      } catch (cleanupError) {
        console.error("Could not clean up an unpersisted Mux stream:", cleanupError);
      }
      throw error;
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "live_broadcast.created",
      resourceType: "live_broadcast",
      resourceId: broadcast._id,
      metadata: {
        tournamentId: tournament._id,
        matchId: match._id,
        accessType: resolvedAccessType,
      },
    });
    return NextResponse.json(
      {
        broadcast: serializeBroadcast(broadcast),
        ingest: {
          url: "rtmp://global-live.mux.com:5222/app",
          streamKey: mux.streamKey,
          note: "The stream key is shown once here. Store it securely and never share it publicly.",
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
