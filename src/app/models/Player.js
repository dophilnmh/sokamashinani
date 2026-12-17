import mongoose from "mongoose";

const playerSchema = new mongoose.Schema(
  {
    tournamentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
      index: true,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    fullName: { type: String, required: true, trim: true, maxlength: 160 },
    photoUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    dateOfBirth: { type: Date, required: true },
    gender: { type: String, enum: ["male", "female", "other", "prefer_not_to_say"], default: "prefer_not_to_say" },
    identificationType: { type: String, trim: true, maxlength: 40, default: "" },
    identificationNumber: { type: String, trim: true, maxlength: 100, select: false },
    identityFingerprint: { type: String, required: true, index: true },
    jerseyNumber: { type: Number, required: true, min: 0, max: 999, validate: Number.isInteger },
    playingPosition: { type: String, trim: true, maxlength: 60, default: "" },
    nationality: { type: String, trim: true, maxlength: 80, default: "" },
    biography: { type: String, trim: true, maxlength: 1200, default: "" },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    email: { type: String, lowercase: true, trim: true, maxlength: 254, default: "" },
    status: {
      type: String,
      enum: ["submitted", "under_review", "verified", "rejected", "suspended"],
      default: "submitted",
      index: true,
    },
    reviewNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    duplicateReviewStatus: {
      type: String,
      enum: ["clear", "flagged", "reviewed"],
      default: "clear",
      index: true,
    },
    duplicateResolution: {
      type: String,
      enum: ["confirmed_duplicate", "not_duplicate"],
    },
    duplicateReviewNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    duplicateReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    duplicateReviewedAt: { type: Date },
    registrationNumber: { type: String, uppercase: true, trim: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: { type: Date },
    qrPassVersion: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

playerSchema.index({ tournamentId: 1, identityFingerprint: 1 });
playerSchema.index({ teamId: 1, jerseyNumber: 1 }, { unique: true });
playerSchema.index({ teamId: 1, status: 1, fullName: 1 });
playerSchema.index({ registrationNumber: 1 }, { unique: true, sparse: true });

export default mongoose.models.Player || mongoose.model("Player", playerSchema);
