import mongoose from "mongoose";

const accountTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      required: true,
      enum: ["email_verification", "password_reset", "account_invitation"],
      index: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

accountTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
accountTokenSchema.index({ userId: 1, purpose: 1 });

export default mongoose.models.AccountToken ||
  mongoose.model("AccountToken", accountTokenSchema);
