import { NextResponse } from "next/server";
import Payment from "@/app/models/Payment";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import { apiErrorResponse, ApiError, readJson } from "@/app/lib/api";
import { isValidObjectId, requirePermission } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import { mapDarajaResultCode, queryStkPush } from "@/app/lib/mpesa";
import { updateTournamentPayment } from "@/app/lib/payment-workflow";

export async function POST(_request, { params }) {
  try {
    const owner = await requirePermission("payments:manage");
    const { paymentId } = await params;
    if (!isValidObjectId(paymentId)) throw new ApiError(404, "Payment not found.");
    await connect();
    const payment = await Payment.findById(paymentId);
    if (!payment) throw new ApiError(404, "Payment not found.");
    if (payment.status !== "pending") {
      if (
        payment.purchaseType === "TOURNAMENT_HOSTING" &&
        ["successful", "failed", "cancelled", "expired"].includes(payment.status)
      ) {
        await updateTournamentPayment(payment, payment.status);
      }
      return NextResponse.json({ payment });
    }
    if (!payment.checkoutRequestId) {
      throw new ApiError(409, "This request has no provider checkout ID and cannot be queried automatically.");
    }

    const verification = await queryStkPush({
      checkoutRequestId: payment.checkoutRequestId,
    });
    const resultCode = String(verification.ResultCode);
    const providerResponseDescription =
      typeof verification.ResultDesc === "string"
        ? verification.ResultDesc.slice(0, 300)
        : "M-Pesa returned no transaction description.";

    if (
      String(verification.ResponseCode) === "0" &&
      resultCode !== "0" &&
      resultCode !== "undefined"
    ) {
      const status = mapDarajaResultCode(resultCode);
      const updated = await Payment.findOneAndUpdate(
        { _id: payment._id, status: "pending" },
        {
          $set: {
            status,
            lastVerifiedAt: new Date(),
            providerResponseDescription,
          },
          $push: {
            statusHistory: {
              status,
              source: "owner_stk_query",
              note: `M-Pesa result ${resultCode}`,
            },
          },
        },
        { new: true }
      );
      const settledPayment = updated || (await Payment.findById(payment._id));
      if (
        settledPayment?.purchaseType === "TOURNAMENT_HOSTING" &&
        ["failed", "cancelled", "expired"].includes(settledPayment.status)
      ) {
        await updateTournamentPayment(settledPayment, settledPayment.status);
      }
      if (updated) {
        await writeAuditLog({
          actorId: owner._id,
          actorRole: owner.role,
          action: "payment.reconciled",
          resourceType: "payment",
          resourceId: updated._id,
          metadata: { status, source: "stk_query" },
        });
      }
      return NextResponse.json({ payment: settledPayment || payment });
    }

    payment.lastVerifiedAt = new Date();
    payment.providerResponseDescription =
      String(verification.ResponseCode) === "0" && resultCode === "0"
        ? "Daraja query succeeded; awaiting callback details to validate amount, phone, and receipt."
        : providerResponseDescription;
    await payment.save();
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: "payment.reconciled",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        status: payment.status,
        providerResponseCode: String(verification.ResponseCode || ""),
        providerResultCode: resultCode,
      },
    });
    return NextResponse.json({ payment });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const owner = await requirePermission("payments:manage");
    const { paymentId } = await params;
    if (!isValidObjectId(paymentId)) throw new ApiError(404, "Payment not found.");
    const body = await readJson(request);
    const action = body.action || "reversal";
    const reference =
      typeof body.reference === "string"
        ? body.reference.trim()
        : typeof body.reversalReference === "string"
          ? body.reversalReference.trim()
          : "";
    const reason =
      typeof body.reason === "string"
        ? body.reason.trim()
        : typeof body.reversalReason === "string"
          ? body.reversalReason.trim()
          : "";
    const reconciliationMethod = body.reconciliationMethod;
    if (
      !["refund", "reversal", "provider_fee"].includes(action) ||
      !reference ||
      reference.length > 120 ||
      !reason ||
      reason.length > 1000 ||
      !["provider_confirmed", "owner_reconciled"].includes(reconciliationMethod) ||
      !Number.isInteger(body.amountKES) ||
      body.amountKES < (action === "provider_fee" ? 0 : 1) ||
      body.amountKES > 100000
    ) {
      throw new ApiError(
        400,
        "Provide a supported financial action, valid whole-KES amount, reconciliation reference, reason, and reconciliation method. Provider fees may be zero."
      );
    }

    await connect();
    let payment = await Payment.findById(paymentId);
    if (!payment) throw new ApiError(404, "Payment not found.");

    const priorEvent = payment.financialEvents.find(
      (event) => event.reference === reference
    );
    if (priorEvent) {
      if (
        priorEvent.type === action &&
        priorEvent.amountKES === body.amountKES &&
        priorEvent.reason === reason &&
        priorEvent.reconciliationMethod === reconciliationMethod
      ) {
        if (
          payment.purchaseType === "TOURNAMENT_HOSTING" &&
          ["refunded", "reversed"].includes(payment.status)
        ) {
          const tournamentUpdate = await Tournament.updateOne(
            { _id: payment.relatedItemId, successfulPaymentId: payment._id },
            {
              $set: {
                paymentStatus: payment.status,
                approvalStatus: "suspended",
                status: "suspended",
              },
            }
          );
          if (!tournamentUpdate.matchedCount) {
            throw new Error("The recorded refund could not be synchronized with its tournament.");
          }
        }
        return NextResponse.json({ payment });
      }
      throw new ApiError(409, "This reconciliation reference was already used.");
    }

    if (await Payment.exists({ "financialEvents.reference": reference })) {
      throw new ApiError(409, "This reconciliation reference was already used for another transaction.");
    }

    const previouslyRefunded = payment.refundAmountKES || 0;
    const paymentHasBeenCollected = [
      "successful",
      "partially_refunded",
      "refunded",
      "reversed",
    ].includes(payment.status);
    if (!paymentHasBeenCollected) {
      throw new ApiError(409, "Only a provider-confirmed payment can be financially adjusted.");
    }
    if (action === "provider_fee" && payment.providerFeeKES !== null && payment.providerFeeKES !== undefined) {
      throw new ApiError(409, "A provider fee has already been recorded for this payment.");
    }
    if (action === "refund" && !["successful", "partially_refunded"].includes(payment.status)) {
      throw new ApiError(409, "Only collected, not-fully-refunded payments can be refunded.");
    }
    if (
      action === "reversal" &&
      (
        payment.status !== "successful" ||
        previouslyRefunded !== 0 ||
        body.amountKES !== payment.amountKES
      )
    ) {
      throw new ApiError(409, "A reversal must cover the full amount of a successful, not-yet-refunded payment.");
    }
    if (
      action === "refund" &&
      previouslyRefunded + body.amountKES > payment.amountKES
    ) {
      throw new ApiError(409, "Refunds cannot exceed the amount originally collected.");
    }
    const now = new Date();
    const financialEvent = {
      type: action,
      reference,
      amountKES: body.amountKES,
      reason,
      reconciliationMethod,
      approvedBy: owner._id,
      recordedAt: now,
    };
    const updates = {
      $push: { financialEvents: financialEvent },
    };
    let nextStatus = payment.status;
    if (action === "provider_fee") {
      updates.$set = { providerFeeKES: body.amountKES };
    } else {
      const refundAmountKES = previouslyRefunded + body.amountKES;
      nextStatus =
        action === "reversal"
          ? "reversed"
          : refundAmountKES === payment.amountKES
            ? "refunded"
            : "partially_refunded";
      updates.$set = { status: nextStatus, refundAmountKES };
      updates.$push.statusHistory = {
        status: nextStatus,
        source: "owner_financial_reconciliation",
        note: `${action} ${reference}: ${reason.slice(0, 300)}`,
      };
      if (action === "reversal") {
        updates.$set.reversedAt = now;
        updates.$set.reversalReference = reference;
        updates.$set.reversalReason = reason;
      }
    }

    const filter = {
      _id: payment._id,
      status: payment.status,
      "financialEvents.reference": { $ne: reference },
    };
    if (action === "provider_fee") {
      filter.$or = [
        { providerFeeKES: null },
        { providerFeeKES: { $exists: false } },
      ];
    } else if (payment.refundAmountKES === undefined || payment.refundAmountKES === null) {
      filter.$or = [
        { refundAmountKES: null },
        { refundAmountKES: { $exists: false } },
      ];
    } else {
      filter.refundAmountKES = previouslyRefunded;
    }

    try {
      payment = await Payment.findOneAndUpdate(filter, updates, { new: true });
    } catch (error) {
      if (error?.code === 11000) {
        throw new ApiError(409, "This reconciliation reference was already used.");
      }
      throw error;
    }
    if (!payment) {
      throw new ApiError(409, "Payment changed during reconciliation. Reload and verify its current status.");
    }

    if (
      payment.purchaseType === "TOURNAMENT_HOSTING" &&
      ["refunded", "reversed"].includes(nextStatus)
    ) {
      const tournamentUpdate = await Tournament.updateOne(
        { _id: payment.relatedItemId, successfulPaymentId: payment._id },
        {
          $set: {
            paymentStatus: nextStatus,
            approvalStatus: "suspended",
            status: "suspended",
          },
        }
      );
      if (!tournamentUpdate.matchedCount) {
        throw new Error("Payment was reversed but the tournament could not be suspended.");
      }
    }
    await writeAuditLog({
      actorId: owner._id,
      actorRole: owner.role,
      action: `payment.${action}_recorded`,
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        amountKES: body.amountKES,
        reference,
        reason,
        reconciliationMethod,
        status: payment.status,
      },
    });
    return NextResponse.json({ payment });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
