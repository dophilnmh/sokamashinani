import { NextResponse } from "next/server";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";

export async function PUT(request, { params }) {
  try {
    const owner = await requirePermission("tournaments:approve");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    if (
      body.priceKES !== null &&
      (!Number.isInteger(body.priceKES) || body.priceKES < 0 || body.priceKES > 100000)
    ) {
      throw new ApiError(400, "Price must be a whole number from 0 to 100,000 KES, or null to use the platform default.");
    }
    await connect();
    const update = body.priceKES === null
      ? { $unset: { liveStreamPriceKES: 1 } }
      : { $set: { liveStreamPriceKES: body.priceKES } };
    const tournament = await Tournament.findByIdAndUpdate(
      tournamentId,
      update,
      { new: true, runValidators: true }
    ).select("name liveStreamPriceKES");
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: "live_broadcast.tournament_price_updated",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: { priceKES: tournament.liveStreamPriceKES ?? null },
    });
    return NextResponse.json({ tournament });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
