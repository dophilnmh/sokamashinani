import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import Organization from "@/app/models/Organization";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireRole } from "@/app/lib/authz";
import { ALL_PERMISSIONS, USER_ROLES } from "@/app/lib/roles";
import { accountUrl, assertEmailConfigured, escapeHtml, sendEmail } from "@/app/lib/email";
import { createOpaqueToken } from "@/app/lib/tokens";
import { resolveOwnerUserInvitation } from "@/app/lib/owner-user-invitation.mjs";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET() {
  try {
    await requireRole(USER_ROLES.SYSTEM_OWNER);
    await connect();
    const users = await User.find()
      .select("name email role permissionOverrides requestedRole accountStatus emailVerifiedAt registeredByAdmin createdAt lastLoginAt")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    return NextResponse.json({ users });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  let userId;
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "Provide valid account details.");
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = body.role;
    const assignment = resolveOwnerUserInvitation(role);
    if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, "Provide a valid name and email address.");
    }
    if (!assignment) throw new ApiError(400, "Choose a supported account role.");
    if (
      body.permissionOverrides !== undefined &&
      (!Array.isArray(body.permissionOverrides) ||
        body.permissionOverrides.some((permission) => !ALL_PERMISSIONS.includes(permission)))
    ) {
      throw new ApiError(400, "Choose only supported account permissions.");
    }
    if (
      assignment.requiresOrganization &&
      !isValidObjectId(body.organizationId)
    ) {
      throw new ApiError(400, "Select an organization for this account role.");
    }
    if (
      body.organizationId &&
      (!assignment.organizationRole || !isValidObjectId(body.organizationId))
    ) {
      throw new ApiError(400, "This account role cannot be assigned to an organization.");
    }

    try {
      assertEmailConfigured();
    } catch (error) {
      throw new ApiError(503, error.message);
    }

    await connect();
    const existing = await User.exists({ email });
    if (existing) throw new ApiError(409, "An account with that email already exists.");
    const organization = body.organizationId
      ? await Organization.findOne({ _id: body.organizationId, status: "active" }).select("_id")
      : null;
    if (body.organizationId && !organization) {
      throw new ApiError(404, "The selected active organization was not found.");
    }

    const account = await User.create({
      name,
      email,
      password: await bcrypt.hash(randomBytes(48).toString("base64url"), 12),
      role: assignment.accountRole,
      permissionOverrides:
        assignment.accountRole === USER_ROLES.SYSTEM_OWNER
          ? null
          : body.permissionOverrides ?? null,
      requestedRole: assignment.requestedRole,
      accountStatus: "pending_verification",
      registeredByAdmin: true,
    });
    userId = account._id;

    if (organization && assignment.organizationRole) {
      await OrganizationMembership.create({
        organizationId: organization._id,
        userId: account._id,
        role: assignment.organizationRole,
        invitedBy: actor._id,
      });
    }

    const { token, tokenHash } = createOpaqueToken();
    await AccountToken.create({
      tokenHash,
      userId: account._id,
      purpose: "account_invitation",
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
    const invitationUrl = accountUrl("/accept-invitation", token);
    try {
      await sendEmail({
        to: account.email,
        subject: "You have been invited to Sokamashinani",
        text: `An account has been created for you. Set your password and activate it within 48 hours: ${invitationUrl}`,
        html: `<p>An account has been created for you on Sokamashinani.</p><p><a href="${escapeHtml(invitationUrl)}">Accept invitation and set your password</a></p><p>This link expires in 48 hours.</p>`,
      });
    } catch (error) {
      console.error("Owner account invitation delivery failed:", error);
      await AccountToken.deleteMany({ userId: account._id, purpose: "account_invitation" });
      await OrganizationMembership.deleteMany({ userId: account._id });
      await User.deleteOne({ _id: account._id });
      userId = null;
      throw new ApiError(503, "The invitation email could not be sent; no account was kept. Try again when email service is available.");
    }

    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "user.invited",
      resourceType: "user",
      resourceId: account._id,
      metadata: {
        role: assignment.accountRole,
        permissionOverrides: account.permissionOverrides,
        requestedRole: assignment.requestedRole,
        organizationId: organization?._id || null,
      },
    });

    return NextResponse.json(
      {
        message: "Invitation sent. The user must set a password and accept it before signing in.",
        user: {
          _id: account._id,
          name: account.name,
          email: account.email,
          role: account.role,
          permissionOverrides: account.permissionOverrides,
          requestedRole: account.requestedRole,
          accountStatus: account.accountStatus,
          emailVerifiedAt: account.emailVerifiedAt,
          registeredByAdmin: account.registeredByAdmin,
          createdAt: account.createdAt,
          lastLoginAt: account.lastLoginAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error?.code === 11000) {
      if (userId) {
        await AccountToken.deleteMany({ userId, purpose: "account_invitation" });
        await OrganizationMembership.deleteMany({ userId });
        await User.deleteOne({ _id: userId });
      }
      if (error.keyPattern?.email || error.keyValue?.email) {
        return NextResponse.json(
          { error: "An account with that email already exists." },
          { status: 409 }
        );
      }
    }
    return apiErrorResponse(error);
  }
}
