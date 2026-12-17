import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { requireCurrentUser, isValidObjectId } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import {
  createPaymentReference,
  DarajaError,
  initiateStkPush,
  normalizeMpesaPhone,
} from "@/app/lib/mpesa";
import { paymentResponse } from "@/app/lib/payment-workflow";
import { getGuestAccessToken, hashGuestAccessToken } from "@/app/lib/highlight-viewer";
import { getHighlightSettings } from "@/app/lib/highlight-settings";
import { highlightPaymentAccessActive } from "@/app/lib/highlight-access.mjs";
import Highlight from "@/app/models/Highlight";
import Payment from "@/app/models/Payment";
import connect from "@/app/utils/db";

const hash = (value) => createHash("sha256").update(value).digest("hex");

export async function POST(request, { params }) {
  try {
    const session = await auth();
    const user = session?.user?.id ? await requireCurrentUser() : null;
    const { highlightId } = await params;
    if (!isValidObjectId(highlightId)) throw new ApiError(404, "Highlight not found.");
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
    const highlight = await Highlight.findOne({
      _id: highlightId,
      status: "published",
      availabilityStatus: "available",
    });
    if (!highlight) throw new ApiError(404, "Published highlight not found.");
    if (highlight.isFree || highlight.priceKES === 0) {
      throw new ApiError(409, "This highlight is free and does not require payment.");
    }
    if (!Number.isInteger(highlight.priceKES) || highlight.priceKES < 1) {
      throw new ApiError(409, "This highlight does not have a valid unlock price.");
    }

    const guestAccessHash = hashGuestAccessToken(await getGuestAccessToken());
    const customerKey = user?._id.toString() || guestAccessHash;
    const scope = `${customerKey}:${highlight._id}`;
    const idempotencyScopeHash = hash(scope);
    const idempotencyKey = hash(`${scope}:${body.idempotencyKey}`);
    const previousAttempt = await Payment.findOne({
      idempotencyKey,
      idempotencyScopeHash,
    }).select("+guestAccessHash");
    if (previousAttempt) {
      if (
        previousAttempt.customerId?.toString() !== user?._id?.toString() ||
        (!user && previousAttempt.guestAccessHash !== guestAccessHash) ||
        previousAttempt.relatedItemId.toString() !== highlight._id.toString() ||
        previousAttempt.phoneNumber !== phoneNumber
      ) {
        throw new ApiError(409, "This idempotency key was already used for a different payment request.");
      }
      return NextResponse.json(
        { payment: paymentResponse(previousAttempt), reused: true },
        { status: 200 }
      );
    }

    const purchaseIdentity = user
      ? { $or: [{ customerId: user._id }, { guestAccessHash }] }
      : { guestAccessHash };
    const successfulPurchase = await Payment.findOne({
      purchaseType: "HIGHLIGHT_UNLOCK",
      relatedItemId: highlight._id,
      status: "successful",
      ...purchaseIdentity,
    }).select("purchaseSnapshot").lean();
    if (successfulPurchase && highlightPaymentAccessActive(successfulPurchase.purchaseSnapshot)) {
      throw new ApiError(409, "This highlight has already been unlocked for this viewer.");
    }
    const pendingPurchase = await Payment.exists({
      purchaseType: "HIGHLIGHT_UNLOCK",
      relatedItemId: highlight._id,
      status: "pending",
      ...purchaseIdentity,
    });
    if (pendingPurchase) {
      throw new ApiError(409, "A payment for this highlight is already pending. Wait for its status before retrying.");
    }

    const settings = await getHighlightSettings();
    const accessDays = settings.highlightAccessDays;
    let payment;
    try {
      payment = await Payment.create({
        paymentReference: createPaymentReference(),
        idempotencyKey,
        idempotencyScopeHash,
        customerId: user?._id,
        ...(!user ? { guestAccessHash } : {}),
        purchaseType: "HIGHLIGHT_UNLOCK",
        relatedItemId: highlight._id,
        amountKES: highlight.priceKES,
        phoneNumber,
        purchaseSnapshot: {
          highlightId: highlight._id,
          title: highlight.youtubeTitle,
          youtubeVideoId: highlight.youtubeVideoId,
          priceKES: highlight.priceKES,
          previewSeconds: highlight.previewSeconds,
          currency: "KES",
          accessDays,
          accessPolicy: accessDays > 0 ? "fixed_duration" : "lifetime_while_published",
        },
        status: "pending",
        initiationStatus: "initiating",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        statusHistory: [{ status: "pending", source: "highlight_purchase" }],
      });
    } catch (error) {
      if (error?.code === 11000) {
        const duplicate = await Payment.findOne({
          idempotencyKey,
          idempotencyScopeHash,
        });
        if (duplicate) {
          return NextResponse.json(
            { payment: paymentResponse(duplicate), reused: true },
            { status: 200 }
          );
        }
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
        ? "M-Pesa did not confirm whether it accepted the request. Do not retry until its status is checked."
        : "M-Pesa did not accept the payment request.";
      const updatedPayment = await Payment.findByIdAndUpdate(
        payment._id,
        {
          $set: {
            status,
            initiationStatus: uncertain ? "uncertain" : "failed",
            providerResponseDescription: description,
          },
          ...(uncertain
            ? {}
            : {
                $push: {
                  statusHistory: {
                    status: "failed",
                    source: "daraja_stk_initiation",
                    note: description,
                  },
                },
              }),
        },
        { new: true }
      );
      await writeAuditLog({
        actorId: user?._id,
        actorRole: user?.role || "public_visitor",
        action: "payment.stk_initiation_failed",
        resourceType: "payment",
        resourceId: payment._id,
        metadata: { uncertain, purchaseType: "HIGHLIGHT_UNLOCK" },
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
        relatedItemId: highlight._id,
      },
    });
    return NextResponse.json(
      { payment: paymentResponse(acceptedPayment) },
      { status: 202 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
