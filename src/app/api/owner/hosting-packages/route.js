import { NextResponse } from "next/server";
import HostingPackage from "@/app/models/HostingPackage";
import connect from "@/app/utils/db";
import { apiErrorResponse, readJson } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { parseHostingPackageInput } from "@/app/lib/hosting-packages";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET() {
  try {
    await requirePermission("packages:manage");
    await connect();
    const packages = await HostingPackage.find()
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ packages });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const actor = await requirePermission("packages:manage");
    const body = await readJson(request);
    const packageData = parseHostingPackageInput(body);
    await connect();
    const hostingPackage = await HostingPackage.create({
      ...packageData,
      createdBy: actor._id,
    });
    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "hosting_package.created",
      resourceType: "hosting_package",
      resourceId: hostingPackage._id,
      metadata: {
        name: hostingPackage.name,
        priceKES: hostingPackage.priceKES,
        version: hostingPackage.version,
      },
    });
    return NextResponse.json({ package: hostingPackage }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
