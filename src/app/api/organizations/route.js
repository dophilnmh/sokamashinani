import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET() {
  try {
    const user = await requirePermission("organizations:read");
    await connect();
    if (user.role === USER_ROLES.SYSTEM_OWNER) {
      const organizations = await Organization.find().sort({ createdAt: -1 }).lean();
      return NextResponse.json({ organizations });
    }

    const memberships = await OrganizationMembership.find({ userId: user._id }).select(
      "organizationId"
    );
    const organizationIds = memberships.map((membership) => membership.organizationId);
    const organizations = await Organization.find({
      $or: [{ ownerId: user._id }, { _id: { $in: organizationIds } }],
    })
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ organizations });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission("organizations:create");
    const body = await readJson(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    if (!name || name.length > 120 || description.length > 2000) {
      throw new ApiError(400, "Provide a valid organization name and description.");
    }

    await connect();
    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60)}-${randomBytes(3).toString("hex")}`;
    const organization = await Organization.create({
      name,
      description,
      slug,
      ownerId: user._id,
    });
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "organization.created",
      resourceType: "organization",
      resourceId: organization._id,
    });
    return NextResponse.json({ organization }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
