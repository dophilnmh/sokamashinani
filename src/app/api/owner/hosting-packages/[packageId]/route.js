import { NextResponse } from "next/server";
import HostingPackage from "@/app/models/HostingPackage";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { parseHostingPackageInput } from "@/app/lib/hosting-packages";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const actor = await requirePermission("packages:manage");
    const { packageId } = await params;
    if (!isValidObjectId(packageId)) throw new ApiError(404, "Package not found.");
    const updates = parseHostingPackageInput(await readJson(request), true);
    if (!Object.keys(updates).length) throw new ApiError(400, "No package changes provided.");

    await connect();
    const hostingPackage = await HostingPackage.findById(packageId);
    if (!hostingPackage) throw new ApiError(404, "Package not found.");
    if (hostingPackage.status === "archived") {
      throw new ApiError(409, "Archived packages cannot be edited or reactivated.");
    }
    Object.assign(hostingPackage, updates);
    hostingPackage.version += 1;
    hostingPackage.updatedBy = actor._id;
    await hostingPackage.save();

    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: updates.status === "archived" ? "hosting_package.archived" : "hosting_package.updated",
      resourceType: "hosting_package",
      resourceId: hostingPackage._id,
      metadata: updates,
    });
    return NextResponse.json({ package: hostingPackage });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
