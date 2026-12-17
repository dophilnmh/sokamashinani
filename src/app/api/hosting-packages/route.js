import { NextResponse } from "next/server";
import HostingPackage from "@/app/models/HostingPackage";
import connect from "@/app/utils/db";
import { apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";

export async function GET() {
  try {
    await requirePermission("tournaments:read");
    await connect();
    const packages = await HostingPackage.find({ status: "active" })
      .select("name description priceKES maximumTeams maximumPlayers durationDays features version")
      .sort({ priceKES: 1 })
      .lean();
    return NextResponse.json({ packages });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
