import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { requireRole, isValidObjectId } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import { accountUrl, assertEmailConfigured, escapeHtml, sendEmail } from "@/app/lib/email";
import { createOpaqueToken } from "@/app/lib/tokens";
import { writeAuditLog } from "@/app/lib/audit";

export async function POST(_request, { params }) {
  try {
    const actor = await requireRole(USER_ROLES.SYSTEM_OWNER);
    const { userId } = await params;
    if (!isValidObjectId(userId)) throw new ApiError(404, "User not found.");
    try {
      assertEmailConfigured();
    } catch (error) {
      throw new ApiError(503, error.message);
    }

    await connect();
    const user = await User.findOne({
      _id: userId,
      accountStatus: "pending_verification",
      emailVerifiedAt: null,
      registeredByAdmin: true,
    }).select("email");
    if (!user) throw new ApiError(409, "Only pending owner-created accounts can receive a new invitation.");

    const { token, tokenHash } = createOpaqueToken();
    const invitation = await AccountToken.create({
      tokenHash,
      userId: user._id,
      purpose: "account_invitation",
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
    const invitationUrl = accountUrl("/accept-invitation", token);
    try {
      await sendEmail({
        to: user.email,
        subject: "Your Sokamashinani invitation",
        text: `Set your password and activate your account within 48 hours: ${invitationUrl}`,
        html: `<p>Set your password to activate your Sokamashinani account.</p><p><a href="${escapeHtml(invitationUrl)}">Accept invitation</a></p><p>This link expires in 48 hours.</p>`,
      });
    } catch (error) {
      console.error("Owner account invitation resend failed:", error);
      await AccountToken.deleteOne({ _id: invitation._id });
      throw new ApiError(503, "The invitation email could not be sent. Try again when email service is available.");
    }

    await AccountToken.deleteMany({
      userId: user._id,
      purpose: "account_invitation",
      _id: { $ne: invitation._id },
    });
    await writeAuditLog({
      actorId: actor._id,
      actorRole: actor.role,
      action: "user.invitation_resent",
      resourceType: "user",
      resourceId: user._id,
    });
    return NextResponse.json({ message: "Invitation email sent again." });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
