import mongoose from "mongoose";

const hostingPackageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    priceKES: { type: Number, required: true, min: 1, validate: Number.isInteger },
    maximumTeams: { type: Number, required: true, min: 2, validate: Number.isInteger },
    maximumPlayers: { type: Number, required: true, min: 2, validate: Number.isInteger },
    durationDays: { type: Number, required: true, min: 1, validate: Number.isInteger },
    features: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: [],
      validate: [(items) => items.length <= 30, "A package can include up to 30 features."],
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active",
      index: true,
    },
    version: { type: Number, default: 1, min: 1 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

hostingPackageSchema.index({ status: 1, priceKES: 1 });
hostingPackageSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.HostingPackage ||
  mongoose.model("HostingPackage", hostingPackageSchema);
