import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import Payment from "@/app/models/Payment";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { paymentResponse } from "@/app/lib/payment-workflow";
import { USER_ROLES } from "@/app/lib/roles";
import { getGuestAccessToken, hashGuestAccessToken } from "@/app/lib/highlight-viewer";

export async function GET(_request, { params }) {
  try {
    const session = await auth();
    const user = session?.user?.id ? await requireCurrentUser() : null;
    const { paymentId } = await params;
    if (!isValidObjectId(paymentId)) throw new ApiError(404, "Payment not found.");
    await connect();
    const payment = await Payment.findById(paymentId).select("+guestAccessHash");
    if (!payment) throw new ApiError(404, "Payment not found.");
    const guestAccessHash = hashGuestAccessToken(await getGuestAccessToken());
    if (
      (!user || payment.customerId?.toString() !== user._id.toString()) &&
      user?.role !== USER_ROLES.SYSTEM_OWNER &&
      (!guestAccessHash || payment.guestAccessHash !== guestAccessHash)
    ) {
      throw new ApiError(404, "Payment not found.");
    }
    return NextResponse.json({ payment: paymentResponse(payment) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
