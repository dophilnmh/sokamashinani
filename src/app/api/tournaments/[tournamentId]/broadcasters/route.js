import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser, requireOrganizationAccess, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { muxRequest } from "@/app/lib/live-broadcast";
import LiveBroadcast from "@/app/models/LiveBroadcast";

async function getManageableTournament(user, tournamentId) {
  if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
  const tournament = await Tournament.findById(tournamentId).select("organizationId name");
  if (!tournament) throw new ApiError(404, "Tournament not found.");
  if (user.role === USER_ROLES.SYSTEM_OWNER) {
    await requirePermission("media:manage");
  } else {
    if (user.role !== USER_ROLES.TOURNAMENT_ORGANIZER) {
      throw new ApiError(403, "Only tournament organizers can authorize broadcasters.");
    }
    await requirePermission("tournaments:manage");
    await requireOrganizationAccess(user, tournament.organizationId, true);
  }
  return tournament;
}

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    await connect();
    await getManageableTournament(user, tournamentId);
    const [applications, authorizations] = await Promise.all([
      MediaApplication.find({ status: "approved" })
        .select("userId broadcasterName organizationName contactPerson phone email")
        .populate("userId", "name email")
        .sort({ broadcasterName: 1 })
        .limit(500)
        .lean(),
      MediaTournamentAuthorization.find({ tournamentId, revokedAt: null })
        .select("broadcasterId authorizedBy createdAt")
        .populate("authorizedBy", "name")
        .lean(),
    ]);
    return NextResponse.json({
      broadcasters: applications.map((application) => ({
        userId: application.userId?._id,
        name: application.broadcasterName,
        organizationName: application.organizationName,
        contactPerson: application.contactPerson,
        phone: application.phone,
        email: application.email,
        accountName: application.userId?.name,
        authorized: authorizations.some(
          ({ broadcasterId }) => broadcasterId.toString() === application.userId?._id.toString()
        ),
        authorization: authorizations.find(
          ({ broadcasterId }) => broadcasterId.toString() === application.userId?._id.toString()
        ) || null,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    if (!isValidObjectId(body.broadcasterId)) throw new ApiError(400, "Select an approved broadcaster.");
    await connect();
    const tournament = await getManageableTournament(user, tournamentId);
    const application = await MediaApplication.findOne({
      userId: body.broadcasterId,
      status: "approved",
    }).select("_id");
    if (!application) throw new ApiError(404, "Approved broadcaster not found.");
    const authorization = await MediaTournamentAuthorization.findOneAndUpdate(
      { tournamentId, broadcasterId: body.broadcasterId },
      {
        $set: { authorizedBy: user._id, revokedAt: null, revokedBy: null },
        $setOnInsert: { tournamentId, broadcasterId: body.broadcasterId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "live_broadcast.broadcaster_authorized",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: { broadcasterId: body.broadcasterId },
    });
    return NextResponse.json({ authorization }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const { searchParams } = new URL(request.url);
    const broadcasterId = searchParams.get("broadcasterId");
    if (!isValidObjectId(broadcasterId)) throw new ApiError(400, "Select a broadcaster.");
    await connect();
    const tournament = await getManageableTournament(user, tournamentId);
    const authorization = await MediaTournamentAuthorization.findOneAndUpdate(
      { tournamentId, broadcasterId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedBy: user._id } },
      { new: true }
    );
    if (!authorization) throw new ApiError(404, "Active broadcaster authorization not found.");
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "live_broadcast.broadcaster_authorization_revoked",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: { broadcasterId },
    });
    const warnings = [];
    const streams = await LiveBroadcast.find({
      tournamentId,
      broadcasterId,
      status: { $in: ["scheduled", "preparing", "live"] },
    });
    for (const broadcast of streams) {
      try {
        const action = broadcast.status === "scheduled" ? "disable" : "complete";
        await muxRequest(`/live-streams/${broadcast.muxLiveStreamId}/${action}`, { method: "POST" });
        broadcast.status = "cancelled";
        broadcast.endedBy = user._id;
        broadcast.endedAt = new Date();
        broadcast.currentViewers = 0;
        broadcast.providerError = "";
        await broadcast.save();
      } catch (error) {
        warnings.push(`Could not stop broadcast ${broadcast._id}: ${error.message}`);
        broadcast.providerError = "Broadcaster authorization revoked; provider shutdown could not be confirmed.";
        await broadcast.save();
        await writeAuditLog({
          actorId: user._id,
          actorRole: user.role,
          action: "live_broadcast.revocation_shutdown_failed",
          resourceType: "live_broadcast",
          resourceId: broadcast._id,
          metadata: { error: error.message },
        });
      }
    }
    return NextResponse.json({ authorization, shutdownWarnings: warnings });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
