import mongoose from "mongoose";

const broadcastSchema = new mongoose.Schema(
  {
    broadcasterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tournamentId: { type: mongoose.Schema.Types.ObjectId, ref: "Tournament", required: true, index: true },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match", required: true, index: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    thumbnailUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    scheduledStartAt: { type: Date, required: true, index: true },
    accessType: { type: String, enum: ["free", "paid", "preview"], required: true },
    priceKES: { type: Number, min: 0, validate: Number.isInteger, required: true },
    previewMinutes: { type: Number, min: 0, max: 10, validate: Number.isInteger, required: true },
    status: {
      type: String,
      enum: ["scheduled", "preparing", "live", "ended", "cancelled", "failed"],
      default: "scheduled",
      index: true,
    },
    muxLiveStreamId: { type: String, required: true, unique: true },
    muxPlaybackId: { type: String, required: true },
    encryptedStreamKey: { type: String, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    platformOwnerStream: { type: Boolean, default: false },
    startedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    endedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    startedAt: { type: Date },
    endedAt: { type: Date },
    peakConcurrentViewers: { type: Number, min: 0, default: 0 },
    totalViews: { type: Number, min: 0, default: 0 },
    currentViewers: { type: Number, min: 0, default: 0 },
    lastViewerSampleAt: { type: Date },
    lastProviderSyncAt: { type: Date },
    lastProviderEventAt: { type: Date },
    providerError: { type: String, maxlength: 500 },
  },
  { timestamps: true }
);

broadcastSchema.index({ status: 1, scheduledStartAt: 1 });
broadcastSchema.index({ broadcasterId: 1, createdAt: -1 });
broadcastSchema.index({ tournamentId: 1, matchId: 1 });

export default mongoose.models.LiveBroadcast ||
  mongoose.model("LiveBroadcast", broadcastSchema);
