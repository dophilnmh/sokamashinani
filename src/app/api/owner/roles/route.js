import { NextResponse } from "next/server";
import Role from "@/app/models/Role";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { ALL_PERMISSIONS, ensureRoleDefinitions, USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET() {
  try {
    await requirePermission("roles:manage");
    await connect();
    await ensureRoleDefinitions(Role);
    const roles = await Role.find().sort({ key: 1 }).lean();
    return NextResponse.json({ roles, permissions: ALL_PERMISSIONS });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request) {
  try {
    const actor = await requirePermission("roles:manage");
    const body = await readJson(request);
    if (body.key === USER_ROLES.SYSTEM_OWNER) {
      throw new ApiError(400, "System owner permissions cannot be changed.");
    }
    if (
      typeof body.key !== "string" ||
      !Array.isArray(body.permissions) ||
      body.permissions.some((permission) => !ALL_PERMISSIONS.includes(permission))
    ) {
      throw new ApiError(400, "Provide a supported role and permission list.");
    }

    await connect();
    await ensureRoleDefinitions(Role);
    const role = await Role.findOneAndUpdate(
      { key: body.key },
      { $set: { permissions: [...new Set(body.permissions)] } },
      { new: true, runValidators: true }
    );
    if (!role) throw new ApiError(404, "Role not found.");

    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "role.permissions_updated",
      resourceType: "role",
      resourceId: role.key,
      metadata: { permissions: role.permissions },
    });

    return NextResponse.json({ role });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
