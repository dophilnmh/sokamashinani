import { NextResponse } from "next/server";
import connect from "@/app/utils/db";
import { processDarajaCallback } from "@/app/lib/payment-workflow";
import { apiErrorResponse, readJson } from "@/app/lib/api";
import { writeAuditLog } from "@/app/lib/audit";

export async function POST(request) {
  try {
    await connect();
    const payload = await readJson(request);
    const result = await processDarajaCallback(payload);
    if (!result.accepted) {
      console.warn("M-Pesa callback was not matched to a payment.", result.reason);
      const callback = payload?.Body?.stkCallback;
      await writeAuditLog({
        action: "payment.callback_unmatched",
        resourceType: "payment_callback",
        resourceId:
          typeof callback?.CheckoutRequestID === "string"
            ? callback.CheckoutRequestID.slice(0, 120)
            : undefined,
        metadata: {
          reason: result.reason,
          merchantRequestId:
            typeof callback?.MerchantRequestID === "string"
              ? callback.MerchantRequestID.slice(0, 120)
              : "",
          checkoutRequestId:
            typeof callback?.CheckoutRequestID === "string"
              ? callback.CheckoutRequestID.slice(0, 120)
              : "",
        },
      });
    }
    return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
