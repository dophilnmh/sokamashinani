import mongoose from "mongoose";

const highlightSchema = new mongoose.Schema(
  {
    submitterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    tournamentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
      index: true,
    },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match" },
    teamIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Team" }],
      default: [],
      validate: [(ids) => ids.length <= 2, "A highlight can reference up to two teams."],
    },
    youtubeVideoId: { type: String, required: true, maxlength: 20 },
    youtubeTitle: { type: String, required: true, trim: true, maxlength: 200 },
    thumbnailUrl: { type: String, required: true, maxlength: 1000 },
    durationSeconds: { type: Number, required: true, min: 1 },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    proposedPriceKES: { type: Number, min: 0, validate: Number.isInteger },
    priceKES: { type: Number, min: 0, validate: Number.isInteger },
    previewSeconds: { type: Number, min: 0, max: 3600, validate: Number.isInteger },
    isFree: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["draft", "pending_review", "published", "rejected", "unpublished", "archived"],
      default: "draft",
      index: true,
    },
    availabilityStatus: {
      type: String,
      enum: ["unknown", "available", "unavailable"],
      default: "unknown",
      index: true,
    },
    availabilityMessage: { type: String, trim: true, maxlength: 300, default: "" },
    checkedAt: { type: Date },
    reviewNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

highlightSchema.index({ status: 1, availabilityStatus: 1, publishedAt: -1 });
highlightSchema.index({ tournamentId: 1, status: 1, publishedAt: -1 });
highlightSchema.index({ matchId: 1, status: 1, publishedAt: -1 });
highlightSchema.index({ submitterId: 1, status: 1, updatedAt: -1 });
highlightSchema.index({ youtubeVideoId: 1, status: 1 });

export default mongoose.models.Highlight ||
  mongoose.model("Highlight", highlightSchema);
