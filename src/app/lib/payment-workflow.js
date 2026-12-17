import Payment from "@/app/models/Payment";
import Tournament from "@/app/models/Tournament";
import { writeAuditLog } from "@/app/lib/audit";
import {
  mapDarajaResultCode,
  callbackDetailsMatch,
  normalizeMpesaPhone,
  queryStkPush,
} from "@/app/lib/mpesa";

export function paymentResponse(payment) {
  return {
    id: payment._id,
    paymentReference: payment.paymentReference,
    purchaseType: payment.purchaseType,
    relatedItemId: payment.relatedItemId,
    amountKES: payment.amountKES,
    phoneNumber: payment.phoneNumber,
    status: payment.status,
    initiationStatus: payment.initiationStatus,
    providerResponseDescription: payment.providerResponseDescription,
    mpesaReceiptNumber: payment.mpesaReceiptNumber,
    createdAt: payment.createdAt,
    expiresAt: payment.expiresAt,
    paidAt: payment.paidAt,
  };
}

async function synchronizeFinalPayment(payment) {
  const latest = await Payment.findById(payment._id);
  if (
    latest?.purchaseType === "TOURNAMENT_HOSTING" &&
    latest &&
    ["successful", "failed", "cancelled", "expired"].includes(latest.status)
  ) {
    await updateTournamentPayment(latest, latest.status);
  }
  return latest;
}

async function updateTournamentPayment(payment, status) {
  const tournament = await Tournament.findById(payment.relatedItemId)
    .select("approvalStatus currentPaymentId");
  if (!tournament) {
    throw new Error("Tournament payment state could not be synchronized.");
  }
  if (
    tournament.currentPaymentId &&
    tournament.currentPaymentId.toString() !== payment._id.toString()
  ) {
    return false;
  }
  const filter = {
    _id: payment.relatedItemId,
    approvalStatus: tournament.approvalStatus,
    ...(tournament.currentPaymentId
      ? { currentPaymentId: payment._id }
      : {
          $or: [
            { currentPaymentId: { $exists: false } },
            { currentPaymentId: null },
          ],
        }),
  };
  const updates = {
    currentPaymentId: payment._id,
    paymentStatus: status,
    status:
      status === "successful"
        ? "pending_approval"
        : status === "pending"
          ? "pending_payment"
          : "draft",
    ...(status === "successful" ? { successfulPaymentId: payment._id } : {}),
  };
  if (
    status === "successful" &&
    tournament.approvalStatus === "awaiting_payment"
  ) {
    updates.approvalStatus = "pending_approval";
  }
  const result = await Tournament.updateOne(filter, { $set: updates });
  return Boolean(result.matchedCount);
}

function getCallbackMetadata(callback) {
  const items = callback?.Body?.stkCallback?.CallbackMetadata?.Item;
  if (!Array.isArray(items)) return {};
  return Object.fromEntries(
    items
      .filter((item) => item && typeof item.Name === "string")
      .map((item) => [item.Name, item.Value])
  );
}

export async function processDarajaCallback(payload) {
  const callback = payload?.Body?.stkCallback;
  if (
    !callback ||
    typeof callback.MerchantRequestID !== "string" ||
    typeof callback.CheckoutRequestID !== "string" ||
    callback.ResultCode === undefined
  ) {
    return { accepted: false, reason: "invalid_callback" };
  }

  const payment = await Payment.findOne({
    merchantRequestId: callback.MerchantRequestID,
    checkoutRequestId: callback.CheckoutRequestID,
  });
  if (!payment) return { accepted: false, reason: "payment_not_found" };

  const resultCode = String(callback.ResultCode);
  const metadata = getCallbackMetadata(callback);
  const callbackPhoneNumber = normalizeMpesaPhone(metadata.PhoneNumber);
  const receipt =
    typeof metadata.MpesaReceiptNumber === "string"
      ? metadata.MpesaReceiptNumber.trim().slice(0, 40)
      : "";
  const callbackAmount = Number(metadata.Amount);

  if (payment.status !== "pending") {
    const latest = await synchronizeFinalPayment(payment);
    await writeAuditLog({
      action: "payment.duplicate_callback",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        status: payment.status,
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: String(callback.ResultCode).slice(0, 40),
      },
    });
    return { accepted: true, payment: latest || payment };
  }

  if (resultCode !== "0") {
    const status = mapDarajaResultCode(resultCode);
    const updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          status,
          callbackResultCode: resultCode.slice(0, 40),
          callbackResultDescription:
            typeof callback.ResultDesc === "string"
              ? callback.ResultDesc.slice(0, 300)
              : "",
          callbackReceivedAt: new Date(),
        },
        $push: {
          statusHistory: {
            status,
            source: "daraja_callback",
            note: `M-Pesa result ${resultCode}`,
          },
        },
      },
      { new: true }
    );
    const settledPayment = updated || (await synchronizeFinalPayment(payment));
    if (updated) {
      if (updated.purchaseType === "TOURNAMENT_HOSTING") {
        await updateTournamentPayment(updated, status);
      }
      await writeAuditLog({
        action: "payment.status_changed",
        resourceType: "payment",
        resourceId: updated._id,
        metadata: { status, source: "daraja_callback" },
      });
    }
    return { accepted: true, payment: settledPayment || payment };
  }

  const callbackMatches = callbackDetailsMatch({
    amount: callbackAmount,
    phoneNumber: callbackPhoneNumber,
    receipt,
    expectedAmount: payment.amountKES,
    expectedPhoneNumber: payment.phoneNumber,
  });

  if (!callbackMatches) {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          callbackResultCode: resultCode,
          callbackResultDescription:
            "Callback amount, phone number, or receipt did not match the payment.",
          callbackAmountKES: Number.isFinite(callbackAmount)
            ? callbackAmount
            : undefined,
          callbackPhoneNumber: callbackPhoneNumber || undefined,
          callbackReceiptNumber: receipt || undefined,
          callbackReceivedAt: new Date(),
        },
      }
    );
    await writeAuditLog({
      action: "payment.callback_mismatch",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        amountMatches: callbackAmount === payment.amountKES,
        phoneMatches: callbackPhoneNumber === payment.phoneNumber,
        receiptPresent: Boolean(receipt),
      },
    });
    return { accepted: true, payment };
  }

  const verification = await queryStkPush({
    checkoutRequestId: payment.checkoutRequestId,
  });
  const providerVerified =
    String(verification.ResponseCode) === "0" &&
    String(verification.ResultCode) === "0";
  if (!providerVerified) {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          callbackResultCode: resultCode,
          callbackResultDescription:
            "Successful callback is awaiting successful Daraja query verification.",
          callbackAmountKES: callbackAmount,
          callbackPhoneNumber,
          callbackReceiptNumber: receipt,
          callbackReceivedAt: new Date(),
          lastVerifiedAt: new Date(),
        },
      }
    );
    return { accepted: true, payment };
  }

  const paidAt = new Date();
  const successUpdates = {
    status: "successful",
    callbackResultCode: resultCode,
    callbackResultDescription:
      typeof callback.ResultDesc === "string"
        ? callback.ResultDesc.slice(0, 300)
        : "",
    callbackAmountKES: callbackAmount,
    callbackPhoneNumber,
    callbackReceiptNumber: receipt,
    callbackReceivedAt: paidAt,
    mpesaReceiptNumber: receipt,
    lastVerifiedAt: paidAt,
    paidAt,
  };
  if (
    payment.purchaseType === "HIGHLIGHT_UNLOCK" &&
    Number.isInteger(payment.purchaseSnapshot?.accessDays) &&
    payment.purchaseSnapshot.accessDays > 0
  ) {
    successUpdates["purchaseSnapshot.accessExpiresAt"] = new Date(
      paidAt.getTime() +
        payment.purchaseSnapshot.accessDays * 24 * 60 * 60 * 1000
    );
  }
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, status: "pending" },
    {
      $set: successUpdates,
      $push: {
        statusHistory: {
          status: "successful",
          source: "daraja_callback_verified",
          note: "Callback details and Daraja STK Query matched.",
        },
      },
    },
    { new: true }
  );
  let settledPayment = updated;
  if (updated) {
    if (updated.purchaseType === "TOURNAMENT_HOSTING") {
      await updateTournamentPayment(updated, "successful");
    }
    await writeAuditLog({
      action: "payment.status_changed",
      resourceType: "payment",
      resourceId: updated._id,
      metadata: { status: "successful", source: "daraja_callback_verified" },
    });
  } else {
    settledPayment = await synchronizeFinalPayment(payment);
  }
  return { accepted: true, payment: settledPayment || payment };
}

export async function createPaymentRecord({
  customerId,
  tournament,
  phoneNumber,
  idempotencyKey,
  idempotencyScopeHash,
  createPaymentReference,
}) {
  const payment = await Payment.create({
    paymentReference: createPaymentReference(),
    idempotencyKey,
    idempotencyScopeHash,
    customerId,
    purchaseType: "TOURNAMENT_HOSTING",
    relatedItemId: tournament._id,
    amountKES: tournament.hostingPackageSnapshot.priceKES,
    phoneNumber,
    purchaseSnapshot: tournament.hostingPackageSnapshot.toObject
      ? tournament.hostingPackageSnapshot.toObject()
      : tournament.hostingPackageSnapshot,
    status: "pending",
    initiationStatus: "initiating",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    statusHistory: [{ status: "pending", source: "organizer_request" }],
  });
  return payment;
}

export { updateTournamentPayment };
