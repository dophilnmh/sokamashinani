import { NextResponse } from "next/server";
import AuditLog from "@/app/models/AuditLog";
import connect from "@/app/utils/db";
import { apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";

export async function GET(request) {
  try {
    await requirePermission("audit:read");
    await connect();
    const requestedLimit = Number(request.nextUrl.searchParams.get("limit")) || 50;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const logs = await AuditLog.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate("actorId", "name email")
      .lean();
    return NextResponse.json({ logs });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
