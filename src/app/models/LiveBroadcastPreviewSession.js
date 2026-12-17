import mongoose from "mongoose";

const previewSessionSchema = new mongoose.Schema(
  {
    broadcastId: { type: mongoose.Schema.Types.ObjectId, ref: "LiveBroadcast", required: true },
    viewerHash: { type: String, required: true, maxlength: 64 },
    previewStartedAt: { type: Date, required: true },
    previewExpiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

previewSessionSchema.index({ broadcastId: 1, viewerHash: 1 }, { unique: true });

export default mongoose.models.LiveBroadcastPreviewSession ||
  mongoose.model("LiveBroadcastPreviewSession", previewSessionSchema);
