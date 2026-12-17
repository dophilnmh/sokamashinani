import { NextResponse } from "next/server";
import MediaApplication from "@/app/models/MediaApplication";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";
import { muxRequest } from "@/app/lib/live-broadcast";
import LiveBroadcast from "@/app/models/LiveBroadcast";

export async function PATCH(request, { params }) {
  try {
    const actor = await requirePermission("media:manage");
    const { applicationId } = await params;
    if (!isValidObjectId(applicationId)) throw new ApiError(404, "Application not found.");
    const body = await readJson(request);
    if (!["approved", "rejected", "suspended"].includes(body.status)) {
      throw new ApiError(400, "Application status must be approved, rejected or suspended.");
    }
    const reviewNotes =
      typeof body.reviewNotes === "string" ? body.reviewNotes.trim() : "";
    if (reviewNotes.length > 1000) throw new ApiError(400, "Review notes are too long.");

    await connect();
    const application = await MediaApplication.findById(applicationId);
    if (!application) throw new ApiError(404, "Application not found.");
    const allowedTransitions = {
      pending: ["approved", "rejected"],
      approved: ["suspended"],
      suspended: ["approved", "rejected"],
      rejected: [],
    };
    if (!allowedTransitions[application.status]?.includes(body.status)) {
      throw new ApiError(409, "This broadcaster application cannot be changed to that status.");
    }

    if (["approved", "suspended"].includes(body.status)) {
      const update = await User.updateOne(
        {
          _id: application.userId,
          ...(body.status === "approved"
            ? { accountStatus: "active", emailVerifiedAt: { $ne: null } }
            : { role: USER_ROLES.SPORTS_MEDIA }),
        },
        {
          $set: {
            role: body.status === "approved" ? USER_ROLES.SPORTS_MEDIA : USER_ROLES.PUBLIC_VISITOR,
            requestedRole: null,
          },
        }
      );
      if (!update.matchedCount) {
        throw new ApiError(409, "The broadcaster account is no longer eligible for this status change.");
      }
    } else if (body.status === "rejected") {
      await User.updateOne(
        { _id: application.userId, role: USER_ROLES.SPORTS_MEDIA },
        { $set: { role: USER_ROLES.PUBLIC_VISITOR, requestedRole: null } }
      );
    }

    application.status = body.status;
    application.reviewedBy = actor._id;
    application.reviewedAt = new Date();
    application.reviewNotes = reviewNotes;
    await application.save();

    const shutdownWarnings = [];
    if (body.status === "suspended") {
      const activeBroadcasts = await LiveBroadcast.find({
        broadcasterId: application.userId,
        status: { $in: ["scheduled", "preparing", "live"] },
      });
      for (const broadcast of activeBroadcasts) {
        try {
          const action = broadcast.status === "scheduled" ? "disable" : "complete";
          await muxRequest(`/live-streams/${broadcast.muxLiveStreamId}/${action}`, {
            method: "POST",
          });
          broadcast.status = "cancelled";
          broadcast.endedBy = actor._id;
          broadcast.endedAt = new Date();
          broadcast.currentViewers = 0;
          broadcast.providerError = "";
          await broadcast.save();
        } catch (error) {
          const warning = `Could not stop broadcast ${broadcast._id}: ${error.message}`;
          shutdownWarnings.push(warning);
          broadcast.providerError = "Broadcaster suspended; provider shutdown could not be confirmed.";
          await broadcast.save();
          await writeAuditLog({
            actorId: actor._id,
            actorRole: actor.role,
            action: "live_broadcast.suspension_shutdown_failed",
            resourceType: "live_broadcast",
            resourceId: broadcast._id,
            metadata: { error: error.message },
          });
        }
      }
    }

    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: `media_application.${body.status}`,
      resourceType: "media_application",
      resourceId: application._id,
      metadata: { userId: application.userId, reviewNotes },
    });
    return NextResponse.json({ application, shutdownWarnings });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
