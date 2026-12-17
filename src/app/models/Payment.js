import mongoose from "mongoose";

const statusEventSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: [
        "pending",
        "successful",
        "failed",
        "cancelled",
        "expired",
        "partially_refunded",
        "refunded",
        "reversed",
      ],
      required: true,
    },
    source: { type: String, required: true, maxlength: 40 },
    note: { type: String, maxlength: 300 },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const financialEventSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["refund", "reversal", "provider_fee"],
      required: true,
    },
    reference: { type: String, required: true, trim: true, maxlength: 120 },
    amountKES: { type: Number, required: true, min: 1, validate: Number.isInteger },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    reconciliationMethod: {
      type: String,
      enum: ["provider_confirmed", "owner_reconciled"],
      required: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    recordedAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    paymentReference: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, required: true, unique: true },
    idempotencyScopeHash: { type: String, required: true },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: function requireCustomerForPurchase() {
        return !["HIGHLIGHT_UNLOCK", "LIVE_STREAM_UNLOCK"].includes(this.purchaseType);
      },
      index: true,
    },
    guestAccessHash: { type: String, maxlength: 64, select: false },
    pendingPurchaseKey: { type: String, select: false },
    purchaseType: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80,
      match: /^[A-Z][A-Z0-9_]{2,79}$/,
    },
    relatedItemId: { type: mongoose.Schema.Types.ObjectId, required: true },
    amountKES: { type: Number, required: true, min: 1, validate: Number.isInteger },
    phoneNumber: { type: String, required: true },
    purchaseSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: [
        "pending",
        "successful",
        "failed",
        "cancelled",
        "expired",
        "partially_refunded",
        "refunded",
        "reversed",
      ],
      default: "pending",
      index: true,
    },
    initiationStatus: {
      type: String,
      enum: ["initiating", "accepted", "failed", "uncertain"],
      default: "initiating",
    },
    merchantRequestId: { type: String },
    checkoutRequestId: { type: String },
    mpesaReceiptNumber: { type: String },
    providerResponseDescription: { type: String, maxlength: 300 },
    callbackResultCode: { type: String, maxlength: 40 },
    callbackResultDescription: { type: String, maxlength: 300 },
    callbackAmountKES: { type: Number },
    callbackPhoneNumber: { type: String },
    callbackReceiptNumber: { type: String },
    callbackReceivedAt: { type: Date },
    lastVerifiedAt: { type: Date },
    paidAt: { type: Date },
    expiresAt: { type: Date },
    reversedAt: { type: Date },
    reversalReference: { type: String, maxlength: 120 },
    reversalReason: { type: String, maxlength: 1000 },
    refundAmountKES: { type: Number, min: 0, validate: Number.isInteger, default: 0 },
    providerFeeKES: { type: Number, min: 0, validate: Number.isInteger, default: null },
    financialEvents: { type: [financialEventSchema], default: [] },
    revenueShareSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    statusHistory: { type: [statusEventSchema], default: [] },
  },
  { timestamps: true }
);

paymentSchema.index({ checkoutRequestId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ mpesaReceiptNumber: 1 }, { unique: true, sparse: true });
paymentSchema.index({ customerId: 1, createdAt: -1 });
paymentSchema.index({ purchaseType: 1, relatedItemId: 1, status: 1 });
paymentSchema.index({ guestAccessHash: 1, purchaseType: 1, relatedItemId: 1, status: 1 });
paymentSchema.index(
  { purchaseType: 1, relatedItemId: 1, customerId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      purchaseType: "HIGHLIGHT_UNLOCK",
      status: "pending",
      customerId: { $exists: true },
    },
  }
);
paymentSchema.index(
  { purchaseType: 1, relatedItemId: 1, guestAccessHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      purchaseType: "HIGHLIGHT_UNLOCK",
      status: "pending",
      guestAccessHash: { $exists: true },
    },
  }
);
paymentSchema.index(
  { purchaseType: 1, relatedItemId: 1, customerId: 1 },
  {
    name: "pending_live_stream_customer_unique",
    unique: true,
    partialFilterExpression: {
      purchaseType: "LIVE_STREAM_UNLOCK",
      status: "pending",
      customerId: { $exists: true },
    },
  }
);
paymentSchema.index(
  { purchaseType: 1, relatedItemId: 1, guestAccessHash: 1 },
  {
    name: "pending_live_stream_guest_unique",
    unique: true,
    partialFilterExpression: {
      purchaseType: "LIVE_STREAM_UNLOCK",
      status: "pending",
      guestAccessHash: { $exists: true },
    },
  }
);
paymentSchema.index({ status: 1, createdAt: 1 });
paymentSchema.index({ "financialEvents.reference": 1 }, { unique: true, sparse: true });
paymentSchema.index(
  { pendingPurchaseKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
      pendingPurchaseKey: { $exists: true },
    },
  }
);

export default mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
