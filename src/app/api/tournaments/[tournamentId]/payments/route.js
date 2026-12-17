import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import Tournament from "@/app/models/Tournament";
import Payment from "@/app/models/Payment";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import {
  isValidObjectId,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import {
  createPaymentReference,
  DarajaError,
  initiateStkPush,
  normalizeMpesaPhone,
} from "@/app/lib/mpesa";
import {
  createPaymentRecord,
  paymentResponse,
} from "@/app/lib/payment-workflow";
import { writeAuditLog } from "@/app/lib/audit";

const hash = (value) => createHash("sha256").update(value).digest("hex");

export async function POST(request, { params }) {
  try {
    const user = await requirePermission("tournaments:manage");
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) {
      throw new ApiError(404, "Tournament not found.");
    }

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
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    await requireOrganizationAccess(user, tournament.organizationId, true);
    if (tournament.hostingFeeExempt) {
      throw new ApiError(409, "System-owner-created tournaments are exempt from hosting fees.");
    }

    const scope = `${user._id}:${tournament._id}`;
    const idempotencyScopeHash = hash(scope);
    const hashedKey = hash(`${scope}:${body.idempotencyKey}`);
    const previousAttempt = await Payment.findOne({
      idempotencyKey: hashedKey,
      idempotencyScopeHash,
    });
    if (previousAttempt) {
      if (
        previousAttempt.customerId.toString() !== user._id.toString() ||
        previousAttempt.relatedItemId.toString() !== tournament._id.toString() ||
        previousAttempt.phoneNumber !== phoneNumber
      ) {
        throw new ApiError(409, "This idempotency key was already used for a different payment request.");
      }
      return NextResponse.json(
        { payment: paymentResponse(previousAttempt), reused: true },
        { status: 200 }
      );
    }

    if (
      tournament.paymentStatus === "pending" ||
      tournament.paymentStatus === "successful"
    ) {
      throw new ApiError(409, "This tournament already has a pending or successful payment.");
    }
    if (
      tournament.paymentStatus === "reversed" ||
      tournament.approvalStatus !== "awaiting_payment"
    ) {
      throw new ApiError(409, "This tournament is not eligible for a new hosting payment.");
    }

    let payment;
    try {
      payment = await createPaymentRecord({
        customerId: user._id,
        tournament,
        phoneNumber,
        idempotencyKey: hashedKey,
        idempotencyScopeHash,
        createPaymentReference,
      });
    } catch (error) {
      if (error?.code === 11000) {
        const duplicate = await Payment.findOne({
          idempotencyKey: hashedKey,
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

    const tournamentUpdate = await Tournament.updateOne(
      {
        _id: tournament._id,
        paymentStatus: { $nin: ["pending", "successful", "reversed"] },
        approvalStatus: "awaiting_payment",
      },
      {
        $set: {
          paymentStatus: "pending",
          currentPaymentId: payment._id,
        },
      }
    );
    if (!tournamentUpdate.matchedCount) {
      await Payment.deleteOne({ _id: payment._id, status: "pending" });
      throw new ApiError(409, "Tournament payment state changed. Reload and try again.");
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
      const initiationStatus = uncertain ? "uncertain" : "failed";
      const description = uncertain
        ? "M-Pesa did not confirm whether it accepted the request. Do not retry until its status is checked."
        : "M-Pesa did not accept the payment request.";
      const updatedPayment = await Payment.findByIdAndUpdate(
        payment._id,
        {
          $set: {
            status,
            initiationStatus,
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
      if (!uncertain) {
        await Tournament.updateOne(
          { _id: tournament._id, currentPaymentId: payment._id },
          { $set: { paymentStatus: "failed" } }
        );
      }
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "payment.stk_initiation_failed",
        resourceType: "payment",
        resourceId: payment._id,
        metadata: { uncertain },
      });
      return NextResponse.json(
        {
          error: description,
          payment: paymentResponse(updatedPayment),
        },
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
      actorId: user._id,
      actorRole: user.role,
      action: "payment.stk_push_initiated",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: { amountKES: payment.amountKES, purchaseType: payment.purchaseType },
    });

    return NextResponse.json(
      { payment: paymentResponse(acceptedPayment) },
      { status: 202 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
