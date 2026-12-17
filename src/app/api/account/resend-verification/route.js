import { NextResponse } from "next/server";
import AccountToken from "@/app/models/AccountToken";
import User from "@/app/models/User";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { accountUrl, assertEmailConfigured, escapeHtml, sendEmail } from "@/app/lib/email";
import { createOpaqueToken } from "@/app/lib/tokens";
import connect from "@/app/utils/db";

export async function POST(request) {
  try {
    const { email } = await readJson(request);
    if (typeof email !== "string" || email.length > 254) {
      throw new ApiError(400, "Provide a valid email address.");
    }
    try {
      assertEmailConfigured();
    } catch (error) {
      throw new ApiError(503, error.message);
    }

    await connect();
    const user = await User.findOne({
      email: email.trim().toLowerCase(),
      accountStatus: "pending_verification",
      emailVerifiedAt: null,
    }).select("email");

    if (user) {
      await AccountToken.deleteMany({
        userId: user._id,
        purpose: "email_verification",
      });
      const { token, tokenHash } = createOpaqueToken();
      await AccountToken.create({
        tokenHash,
        userId: user._id,
        purpose: "email_verification",
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      const url = accountUrl("/verify-email", token);
      try {
        await sendEmail({
          to: user.email,
          subject: "Verify your Sokamashinani account",
          text: `Verify your account using this link: ${url}`,
          html: `<p><a href="${escapeHtml(url)}">Verify your email address</a></p><p>This link expires in 24 hours.</p>`,
        });
      } catch (error) {
        console.error("Verification email delivery failed:", error);
      }
    }

    return NextResponse.json({
      message: "If the account needs verification, a new link has been sent.",
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
