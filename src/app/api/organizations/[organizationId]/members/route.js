import { NextResponse } from "next/server";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import {
  isValidObjectId,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import { ORGANIZATION_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission("organizations:manage");
    const { organizationId } = await params;
    if (!isValidObjectId(organizationId)) throw new ApiError(404, "Organization not found.");
    const organization = await requireOrganizationAccess(user, organizationId, true);
    await connect();
    const members = await OrganizationMembership.find({
      organizationId: organization._id,
    })
      .populate("userId", "name email role accountStatus")
      .lean();
    return NextResponse.json({ members });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requirePermission("organizations:manage");
    const { organizationId } = await params;
    if (!isValidObjectId(organizationId)) throw new ApiError(404, "Organization not found.");
    const body = await readJson(request);
    if (
      typeof body.userId !== "string" ||
      !isValidObjectId(body.userId) ||
      !ORGANIZATION_ROLES.includes(body.role)
    ) {
      throw new ApiError(400, "Provide a valid user ID and organization role.");
    }

    await connect();
    const organization = await requireOrganizationAccess(user, organizationId, true);
    const memberUser = await User.findById(body.userId).select(
      "role accountStatus emailVerifiedAt"
    );
    if (
      !memberUser ||
      memberUser.accountStatus !== "active" ||
      !memberUser.emailVerifiedAt
    ) {
      throw new ApiError(400, "The selected user must have a verified, active account.");
    }
    if (
      body.role !== "organization_manager" &&
      memberUser.role !== body.role
    ) {
      throw new ApiError(400, "The organization role must match the user's platform role.");
    }

    const membership = await OrganizationMembership.findOneAndUpdate(
      { organizationId: organization._id, userId: memberUser._id },
      {
        $set: { role: body.role, invitedBy: user._id },
      },
      { new: true, upsert: true, runValidators: true }
    );
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "organization.member_assigned",
      resourceType: "organization_membership",
      resourceId: membership._id,
      metadata: { organizationId: organization._id, userId: memberUser._id, role: body.role },
    });
    return NextResponse.json({ membership }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
