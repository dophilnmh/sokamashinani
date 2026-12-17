import mongoose from "mongoose";

const highlightPreviewSessionSchema = new mongoose.Schema(
  {
    highlightId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Highlight",
      required: true,
    },
    viewerHash: { type: String, required: true, maxlength: 64 },
    previewStartedAt: { type: Date, required: true },
    previewExpiresAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

highlightPreviewSessionSchema.index(
  { highlightId: 1, viewerHash: 1 },
  { unique: true }
);
highlightPreviewSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.HighlightPreviewSession ||
  mongoose.model("HighlightPreviewSession", highlightPreviewSessionSchema);
