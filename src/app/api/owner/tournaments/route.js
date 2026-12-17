import { NextResponse } from "next/server";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";

export async function GET() {
  try {
    await requirePermission("tournaments:approve");
    await connect();
    const tournaments = await Tournament.find({
      approvalStatus: { $in: ["pending_approval", "approved", "rejected", "changes_requested", "suspended"] },
    })
      .populate("organizationId", "name")
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean();
    return NextResponse.json({ tournaments });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
