import { NextResponse } from "next/server";
import Organization from "@/app/models/Organization";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import {
  isValidObjectId,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission("organizations:read");
    const { organizationId } = await params;
    if (!isValidObjectId(organizationId)) throw new ApiError(404, "Organization not found.");
    await connect();
    const organization = await requireOrganizationAccess(user, organizationId);
    return NextResponse.json({ organization });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission("organizations:manage");
    const { organizationId } = await params;
    if (!isValidObjectId(organizationId)) throw new ApiError(404, "Organization not found.");
    const body = await readJson(request);
    const updates = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 120) {
        throw new ApiError(400, "Provide a valid organization name.");
      }
      updates.name = body.name.trim();
    }
    if (body.description !== undefined) {
      if (typeof body.description !== "string" || body.description.length > 2000) {
        throw new ApiError(400, "Organization description is too long.");
      }
      updates.description = body.description.trim();
    }
    if (body.status !== undefined) {
      if (user.role !== USER_ROLES.SYSTEM_OWNER) {
        throw new ApiError(403, "Only the system owner can change organization status.");
      }
      if (!["active", "suspended"].includes(body.status)) {
        throw new ApiError(400, "Organization status must be active or suspended.");
      }
      updates.status = body.status;
    }
    if (!Object.keys(updates).length) throw new ApiError(400, "No supported changes provided.");

    await connect();
    const organization = await requireOrganizationAccess(user, organizationId, true);
    Object.assign(organization, updates);
    await organization.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: updates.status ? `organization.${updates.status}` : "organization.updated",
      resourceType: "organization",
      resourceId: organization._id,
      metadata: updates,
    });
    return NextResponse.json({ organization });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const user = await requirePermission("organizations:manage");
    const { organizationId } = await params;
    if (!isValidObjectId(organizationId)) throw new ApiError(404, "Organization not found.");
    await connect();
    const organization = await requireOrganizationAccess(user, organizationId, true);
    organization.status = "suspended";
    await organization.save();
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "organization.suspended",
      resourceType: "organization",
      resourceId: organization._id,
    });
    return NextResponse.json({ message: "Organization suspended." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
