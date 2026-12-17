import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import AuthSession from "@/app/models/AuthSession";
import User from "@/app/models/User";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { writeAuditLog } from "@/app/lib/audit";
import { hashToken } from "@/app/lib/tokens";
import connect from "@/app/utils/db";

export async function POST(request) {
  try {
    const { token } = await readJson(request);
    if (typeof token !== "string" || token.length < 20 || token.length > 200) {
      throw new ApiError(400, "A valid verification token is required.");
    }

    await connect();
    const accountToken = await AccountToken.findOneAndDelete({
      tokenHash: hashToken(token),
      purpose: "email_verification",
      expiresAt: { $gt: new Date() },
    });
    if (!accountToken) throw new ApiError(400, "This verification link is invalid or expired.");

    const user = await User.findOneAndUpdate(
      {
        _id: accountToken.userId,
        accountStatus: "pending_verification",
        emailVerifiedAt: null,
      },
      {
        $set: { emailVerifiedAt: new Date(), accountStatus: "active" },
      },
      { new: true, runValidators: true }
    ).select("name email role");
    if (!user) throw new ApiError(400, "This verification link is invalid or expired.");

    await AuthSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "account.email_verified",
      resourceType: "user",
      resourceId: user._id,
    });

    return NextResponse.json({ message: "Email verified. You can now sign in." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
