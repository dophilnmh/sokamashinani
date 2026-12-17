import { NextResponse } from "next/server";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const owner = await requirePermission("media:manage");
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    const body = await readJson(request);
    if (!Number.isInteger(body.priceKES) || body.priceKES < 0 || body.priceKES > 100000) {
      throw new ApiError(400, "Broadcast price must be a whole number from 0 to 100,000 KES.");
    }
    if (!["free", "paid", "preview"].includes(body.accessType)) {
      throw new ApiError(400, "Choose free, paid or preview access.");
    }
    if (
      body.accessType === "preview" &&
      ![2, 5, 10].includes(body.previewMinutes)
    ) {
      throw new ApiError(400, "Preview duration must be 2, 5 or 10 minutes.");
    }
    await connect();
    const broadcast = await LiveBroadcast.findOneAndUpdate(
      { _id: broadcastId, status: "scheduled" },
      {
        $set: {
          priceKES: body.accessType === "free" || body.priceKES === 0 ? 0 : body.priceKES,
          accessType:
            body.accessType === "free" || body.priceKES === 0
              ? "free"
              : body.accessType === "paid"
                ? "paid"
                : "preview",
          previewMinutes:
            body.priceKES === 0 || body.accessType === "free" || body.accessType === "paid"
              ? 0
              : body.previewMinutes,
        },
      },
      { new: true, runValidators: true }
    );
    if (!broadcast) {
      throw new ApiError(409, "Only scheduled broadcasts can have their pricing changed.");
    }
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: "live_broadcast.price_updated",
      resourceType: "live_broadcast",
      resourceId: broadcast._id,
      metadata: {
        priceKES: broadcast.priceKES,
        accessType: broadcast.accessType,
        previewMinutes: broadcast.previewMinutes,
      },
    });
    return NextResponse.json({
      broadcast: {
        id: broadcast._id,
        priceKES: broadcast.priceKES,
        accessType: broadcast.accessType,
        previewMinutes: broadcast.previewMinutes,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
