import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { requireCurrentUser } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import {
  createPaymentReference,
  DarajaError,
  initiateStkPush,
  normalizeMpesaPhone,
} from "@/app/lib/mpesa";
import { parsePurchaseTypeEntries } from "@/app/lib/purchase-types.mjs";
import { paymentResponse } from "@/app/lib/payment-workflow";
import Payment from "@/app/models/Payment";
import PlatformSetting from "@/app/models/PlatformSetting";
import connect from "@/app/utils/db";

const hash = (value) => createHash("sha256").update(value).digest("hex");

export async function GET() {
  try {
    await connect();
    const setting = await PlatformSetting.findOne({ key: "platform" })
      .select("values.customPurchaseTypeLabels")
      .lean();
    const services = parsePurchaseTypeEntries(
      setting?.values?.customPurchaseTypeLabels
    )
      .filter(({ priceKES }) => priceKES !== null)
      .map(({ code, name, priceKES }) => ({ code, name, priceKES }));
    return NextResponse.json({ services });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    const body = await readJson(request);
    if (
      typeof body.serviceCode !== "string" ||
      !/^[A-Z][A-Z0-9_]{2,79}$/.test(body.serviceCode) ||
      typeof body.idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9-]{16,128}$/.test(body.idempotencyKey)
    ) {
      throw new ApiError(400, "Choose a configured service and provide a unique idempotency key.");
    }
    const phoneNumber = normalizeMpesaPhone(body.phoneNumber);
    if (!phoneNumber) throw new ApiError(400, "Enter a valid Kenyan M-Pesa phone number.");

    await connect();
    const setting = await PlatformSetting.findOne({ key: "platform" });
    if (!setting) throw new ApiError(404, "Paid service not found.");
    const service = parsePurchaseTypeEntries(
      setting.values?.customPurchaseTypeLabels
    ).find(
      ({ code, priceKES }) =>
        code === body.serviceCode && priceKES !== null
    );
    if (!service) throw new ApiError(404, "Paid service not found.");

    const scope = `${user._id}:${service.code}`;
    const idempotencyScopeHash = hash(scope);
    const idempotencyKey = hash(`${scope}:${body.idempotencyKey}`);
    const pendingPurchaseKey = hash(`pending:${scope}`);
    const previousAttempt = await Payment.findOne({
      idempotencyKey,
      idempotencyScopeHash,
    });
    if (previousAttempt) {
      if (
        previousAttempt.customerId.toString() !== user._id.toString() ||
        previousAttempt.purchaseType !== service.code ||
        previousAttempt.phoneNumber !== phoneNumber
      ) {
        throw new ApiError(409, "This idempotency key was already used for a different payment request.");
      }
      return NextResponse.json(
        { payment: paymentResponse(previousAttempt), reused: true },
        { status: 200 }
      );
    }

    const pendingAttempt = await Payment.findOne({
      pendingPurchaseKey,
      status: "pending",
    });
    if (pendingAttempt) {
      return NextResponse.json(
        {
          error: "A payment for this service is already pending. Its status is shown below.",
          payment: paymentResponse(pendingAttempt),
        },
        { status: 409 }
      );
    }

    let payment;
    try {
      payment = await Payment.create({
        paymentReference: createPaymentReference(),
        idempotencyKey,
        idempotencyScopeHash,
        pendingPurchaseKey,
        customerId: user._id,
        purchaseType: service.code,
        relatedItemId: setting._id,
        amountKES: service.priceKES,
        phoneNumber,
        purchaseSnapshot: {
          title: service.name,
          serviceName: service.name,
          serviceCode: service.code,
          priceKES: service.priceKES,
          currency: "KES",
        },
        status: "pending",
        initiationStatus: "initiating",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        statusHistory: [{ status: "pending", source: "additional_paid_service" }],
      });
    } catch (error) {
      if (error?.code === 11000) {
        const duplicate = await Payment.findOne({
          $or: [
            { idempotencyKey, idempotencyScopeHash },
            { pendingPurchaseKey, status: "pending" },
          ],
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
                  statusHistory: {
                    status: "failed",
                    source: "daraja_stk_initiation",
                    note: description,
                  },
                },
              }
            : {}),
        },
        { new: true }
      );
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "payment.stk_initiation_failed",
        resourceType: "payment",
        resourceId: payment._id,
        metadata: { uncertain, purchaseType: service.code },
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
      actorId: user._id,
      actorRole: user.role,
      action: "payment.stk_push_initiated",
      resourceType: "payment",
      resourceId: payment._id,
      metadata: {
        amountKES: payment.amountKES,
        purchaseType: service.code,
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
