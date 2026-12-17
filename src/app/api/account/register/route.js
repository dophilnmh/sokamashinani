import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import Role from "@/app/models/Role";
import User from "@/app/models/User";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { accountUrl, assertEmailConfigured, escapeHtml, sendEmail } from "@/app/lib/email";
import { writeAuditLog } from "@/app/lib/audit";
import { createOpaqueToken } from "@/app/lib/tokens";
import { ensureRoleDefinitions, USER_ROLES } from "@/app/lib/roles";
import { isValidPassword } from "@/app/lib/password";
import connect from "@/app/utils/db";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const requestedRoles = Object.values(USER_ROLES).filter(
  (role) => role !== USER_ROLES.SYSTEM_OWNER
);

export async function POST(request) {
  try {
    const body = await readJson(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const requestedRole = body.requestedRole || USER_ROLES.PUBLIC_VISITOR;

    if (!name || name.length > 120 || !emailPattern.test(email)) {
      throw new ApiError(400, "Provide a valid name and email address.");
    }
    if (!isValidPassword(password)) {
      throw new ApiError(400, "Password must be 8–128 characters and no more than 72 UTF-8 bytes.");
    }
    if (!requestedRoles.includes(requestedRole)) {
      throw new ApiError(400, "The requested account role is not supported.");
    }

    try {
      assertEmailConfigured();
    } catch (error) {
      throw new ApiError(503, error.message);
    }
    await connect();
    await ensureRoleDefinitions(Role);

    const existing = await User.exists({ email });
    if (existing) throw new ApiError(409, "An account with that email already exists.");

    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
      role: USER_ROLES.PUBLIC_VISITOR,
      requestedRole:
        requestedRole === USER_ROLES.PUBLIC_VISITOR ? null : requestedRole,
      accountStatus: "pending_verification",
    });

    const { token, tokenHash } = createOpaqueToken();
    await AccountToken.create({
      tokenHash,
      userId: user._id,
      purpose: "email_verification",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    try {
      const url = accountUrl("/verify-email", token);
      await sendEmail({
        to: user.email,
        subject: "Verify your Sokamashinani account",
        text: `Verify your account using this link: ${url}`,
        html: `<p>Verify your Sokamashinani account:</p><p><a href="${escapeHtml(url)}">Verify email</a></p><p>This link expires in 24 hours.</p>`,
      });
    } catch (error) {
      console.error("Verification email delivery failed:", error);
      return NextResponse.json(
        {
          error:
            "Your account was created, but the verification email could not be sent. Request a new verification email after mail service is available.",
        },
        { status: 503 }
      );
    }

    await writeAuditLog({
      actorId: user._id,
      actorRole: USER_ROLES.PUBLIC_VISITOR,
      action: "account.registered",
      resourceType: "user",
      resourceId: user._id,
      metadata: { requestedRole },
    });

    return NextResponse.json(
      { message: "Account created. Check your email to verify it." },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
