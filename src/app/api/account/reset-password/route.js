import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import AuthSession from "@/app/models/AuthSession";
import User from "@/app/models/User";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { writeAuditLog } from "@/app/lib/audit";
import { hashToken } from "@/app/lib/tokens";
import { isValidPassword } from "@/app/lib/password";
import connect from "@/app/utils/db";

export async function POST(request) {
  try {
    const { token, password } = await readJson(request);
    if (
      typeof token !== "string" ||
      token.length < 20 ||
      token.length > 200 ||
      !isValidPassword(password)
    ) {
      throw new ApiError(400, "Provide a valid reset link and a password that meets the password requirements.");
    }

    await connect();
    const accountToken = await AccountToken.findOneAndDelete({
      tokenHash: hashToken(token),
      purpose: "password_reset",
      expiresAt: { $gt: new Date() },
    });
    if (!accountToken) throw new ApiError(400, "This password reset link is invalid or expired.");

    const user = await User.findById(accountToken.userId).select("role accountStatus");
    if (!user) throw new ApiError(400, "This password reset link is invalid or expired.");
    user.password = await bcrypt.hash(password, 12);
    user.passwordChangedAt = new Date();
    await user.save();

    await AuthSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "account.password_reset",
      resourceType: "user",
      resourceId: user._id,
    });

    return NextResponse.json({ message: "Password updated. Sign in with your new password." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
