import { NextResponse } from "next/server";
import AuthSession from "@/app/models/AuthSession";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function PATCH(request, { params }) {
  try {
    const actor = await requirePermission("users:manage");
    const { userId } = await params;
    if (!isValidObjectId(userId)) throw new ApiError(400, "Invalid user ID.");
    const body = await readJson(request);
    const updates = {};

    if (body.role !== undefined) {
      if (!Object.values(USER_ROLES).includes(body.role)) {
        throw new ApiError(400, "The selected role is not supported.");
      }
      updates.role = body.role;
      updates.requestedRole = null;
      updates.permissionOverrides = null;
    }

    if (body.accountStatus !== undefined) {
      if (!["active", "suspended"].includes(body.accountStatus)) {
        throw new ApiError(400, "Account status must be active or suspended.");
      }
      updates.accountStatus = body.accountStatus;
    }

    if (!Object.keys(updates).length) {
      throw new ApiError(400, "Provide a role or account status to update.");
    }

    await connect();
    const target = await User.findById(userId).select(
      "role permissionOverrides accountStatus emailVerifiedAt name email"
    );
    if (!target) throw new ApiError(404, "User not found.");
    if (target.role === USER_ROLES.SYSTEM_OWNER) {
      throw new ApiError(403, "System owner accounts cannot be changed here.");
    }
    if (target._id.toString() === actor._id.toString() && updates.accountStatus === "suspended") {
      throw new ApiError(400, "You cannot suspend your own account.");
    }
    if (updates.accountStatus === "active" && !target.emailVerifiedAt) {
      throw new ApiError(400, "The user must verify their email before activation.");
    }

    Object.assign(target, updates);
    await target.save();

    if (updates.accountStatus === "suspended") {
      await AuthSession.updateMany(
        { userId: target._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "user.updated",
      resourceType: "user",
      resourceId: target._id,
      metadata: updates,
    });

    return NextResponse.json({
      user: {
        id: target._id,
        name: target.name,
        email: target.email,
        role: target.role,
        permissionOverrides: target.permissionOverrides,
        requestedRole: target.requestedRole,
        accountStatus: target.accountStatus,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
