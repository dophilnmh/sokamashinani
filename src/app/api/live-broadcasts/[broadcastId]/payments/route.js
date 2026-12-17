import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import {
  createPaymentReference,
  DarajaError,
  initiateStkPush,
  normalizeMpesaPhone,
} from "@/app/lib/mpesa";
import { paymentResponse } from "@/app/lib/payment-workflow";
import { writeAuditLog } from "@/app/lib/audit";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import Payment from "@/app/models/Payment";
import connect from "@/app/utils/db";

const hash = (value) => createHash("sha256").update(value).digest("hex");

export async function POST(request, { params }) {
  try {
    const session = await auth();
    const user = session?.user?.id ? await requireCurrentUser() : null;
    if (!user) throw new ApiError(401, "Sign in to purchase access to a live stream.");
    const { broadcastId } = await params;
    if (!isValidObjectId(broadcastId)) throw new ApiError(404, "Broadcast not found.");
    const body = await readJson(request);
    if (
      typeof body.idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9-]{16,128}$/.test(body.idempotencyKey)
    ) {
      throw new ApiError(400, "A unique idempotency key is required.");
    }
    const phoneNumber = normalizeMpesaPhone(body.phoneNumber);
    if (!phoneNumber) throw new ApiError(400, "Enter a valid Kenyan M-Pesa phone number.");
    await connect();
    const broadcast = await LiveBroadcast.findOne({
      _id: broadcastId,
      status: "live",
      accessType: { $in: ["paid", "preview"] },
      priceKES: { $gt: 0 },
    });
    if (!broadcast) throw new ApiError(409, "This live stream is not currently accepting paid unlocks.");

    const identity = `user:${user._id}`;
    const scope = `${identity}:${broadcast._id}`;
    const idempotencyScopeHash = hash(scope);
    const idempotencyKey = hash(`${scope}:${body.idempotencyKey}`);
    const previousAttempt = await Payment.findOne({
      idempotencyKey,
      idempotencyScopeHash,
    }).select("+guestAccessHash");
    if (previousAttempt) {
      if (
        previousAttempt.customerId?.toString() !== user?._id?.toString() ||
        previousAttempt.relatedItemId.toString() !== broadcast._id.toString() ||
        previousAttempt.phoneNumber !== phoneNumber
      ) {
        throw new ApiError(409, "This idempotency key was already used for a different payment request.");
      }
      return NextResponse.json({ payment: paymentResponse(previousAttempt), reused: true });
    }

    const purchaseIdentity = { customerId: user._id };
    const successfulPurchase = await Payment.exists({
      purchaseType: "LIVE_STREAM_UNLOCK",
      relatedItemId: broadcast._id,
      status: "successful",
      ...purchaseIdentity,
    });
    if (successfulPurchase) throw new ApiError(409, "This stream is already unlocked for this viewer.");
    const pendingPurchase = await Payment.exists({
      purchaseType: "LIVE_STREAM_UNLOCK",
      relatedItemId: broadcast._id,
      status: "pending",
      ...purchaseIdentity,
    });
    if (pendingPurchase) {
      throw new ApiError(409, "A payment is already pending. Wait for its result before retrying.");
    }

    let payment;
    try {
      payment = await Payment.create({
        paymentReference: createPaymentReference(),
        idempotencyKey,
        idempotencyScopeHash,
        customerId: user._id,
        purchaseType: "LIVE_STREAM_UNLOCK",
        relatedItemId: broadcast._id,
        amountKES: broadcast.priceKES,
        phoneNumber,
        purchaseSnapshot: {
          broadcastId: broadcast._id,
          title: broadcast.title,
          priceKES: broadcast.priceKES,
          accessPolicy: "rest_of_broadcast",
          currency: "KES",
        },
        status: "pending",
        initiationStatus: "initiating",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        statusHistory: [{ status: "pending", source: "live_stream_purchase" }],
      });
    } catch (error) {
      if (error?.code === 11000) {
        const duplicate = await Payment.findOne({ idempotencyKey, idempotencyScopeHash });
        if (duplicate) return NextResponse.json({ payment: paymentResponse(duplicate), reused: true });
      }
      throw error;
    }

    let provider;
    try {
      provider = await initiateStkPush({
        phoneNumber,
        amountKES: payment.amountKES,
        paymentReference: payment.paymentReference,
      });
    } catch (error) {
      if (!(error instanceof DarajaError)) throw error;
      const uncertain = error.uncertain;
      const status = uncertain ? "pending" : "failed";
      const description = uncertain
        ? "M-Pesa did not confirm whether it accepted the request. Check the payment status before retrying."
        : "M-Pesa did not accept the payment request.";
      const updatedPayment = await Payment.findByIdAndUpdate(
        payment._id,
        {
          $set: {
            status,
            initiationStatus: uncertain ? "uncertain" : "failed",
            providerResponseDescription: description,
          },
          ...(!uncertain
            ? {
                $push: {
                  statusHistory: { status: "failed", source: "daraja_stk_initiation", note: description },
                },
              }
            : {}),
        },
        { new: true }
      );
      await writeAuditLog({
        actorId: user?._id,
        actorRole: user?.role || "public_visitor",
        action: "payment.stk_initiation_failed",
        resourceType: "payment",
        resourceId: payment._id,
        metadata: { uncertain, purchaseType: "LIVE_STREAM_UNLOCK" },
      });
      return NextResponse.json(
        { error: description, payment: paymentResponse(updatedPayment) },
        { status: uncertain ? 202 : 502 }
      );
    }

    const acceptedPayment = await Payment.findByIdAndUpdate(
      payment._id,
      {
        $set: {
          initiationStatus: "accepted",
          merchantRequestId: provider.merchantRequestId,
          checkoutRequestId: provider.checkoutRequestId,
          providerResponseDescription: provider.customerMessage,
        },
      },
      { new: true }
    );
    await writeAuditLog({
      actorId: user?._id,
      actorRole: user?.role || "public_visitor",
      action: "payment.stk_push_initiated",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        amountKES: payment.amountKES,
        purchaseType: payment.purchaseType,
        relatedItemId: broadcast._id,
      },
    });
    return NextResponse.json({ payment: paymentResponse(acceptedPayment) }, { status: 202 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
