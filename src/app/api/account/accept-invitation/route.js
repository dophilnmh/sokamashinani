import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidPassword } from "@/app/lib/password";
import { hashToken } from "@/app/lib/tokens";
import { writeAuditLog } from "@/app/lib/audit";

export async function POST(request) {
  try {
    const body = await readJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "Provide valid invitation details.");
    }
    if (
      typeof body.token !== "string" ||
      body.token.length < 20 ||
      body.token.length > 200 ||
      !isValidPassword(body.password)
    ) {
      throw new ApiError(
        400,
        "Use a valid invitation link and a password that meets the password requirements."
      );
    }

    await connect();
    const invitation = await AccountToken.findOneAndDelete({
      tokenHash: hashToken(body.token),
      purpose: "account_invitation",
      expiresAt: { $gt: new Date() },
    });
    if (!invitation) {
      throw new ApiError(400, "This invitation link is invalid or expired.");
    }

    const user = await User.findOne({
      _id: invitation.userId,
      accountStatus: "pending_verification",
      emailVerifiedAt: null,
      registeredByAdmin: true,
    }).select("name role requestedRole accountStatus emailVerifiedAt");
    if (!user) throw new ApiError(400, "This invitation link is invalid or expired.");

    user.password = await bcrypt.hash(body.password, 12);
    user.passwordChangedAt = new Date();
    user.emailVerifiedAt = new Date();
    user.accountStatus = "active";
    await user.save();

    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "account.invitation_accepted",
      resourceType: "user",
      resourceId: user._id,
      metadata: { requestedRole: user.requestedRole },
    });
    return NextResponse.json({
      message: "Invitation accepted. You can now sign in with your new password.",
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
