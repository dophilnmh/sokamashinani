import mongoose from "mongoose";

const mediaApplicationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    broadcasterName: { type: String, trim: true, maxlength: 120, default: "" },
    organizationName: { type: String, trim: true, maxlength: 120, default: "" },
    contactPerson: { type: String, trim: true, maxlength: 120, default: "" },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
    profileImageUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    location: { type: String, trim: true, maxlength: 200, default: "" },
    portfolioLinks: { type: [{ type: String, trim: true, maxlength: 500 }], default: [] },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "suspended"],
      default: "pending",
      index: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, maxlength: 1000, default: "" },
  },
  { timestamps: true }
);

mediaApplicationSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
mediaApplicationSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.MediaApplication ||
  mongoose.model("MediaApplication", mediaApplicationSchema);
