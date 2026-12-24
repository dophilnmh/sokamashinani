import mongoose from "mongoose";

const schema = new mongoose.Schema({
  provider: { type: String, enum: ["youtube", "facebook"], default: "youtube", required: true },
  tournamentId: { type: mongoose.Schema.Types.ObjectId, ref: "Tournament", required() { return !this.standaloneMatchId; } },
  matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match", required() { return !this.standaloneMatchId; } },
  standaloneMatchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "StandaloneMatch",
    validate: {
      validator(value) { return !value || (!this.matchId && !this.tournamentId && !this.organizationId); },
      message: "A standalone broadcast cannot reference a tournament match or organization.",
    },
  },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required() { return !this.standaloneMatchId; } },
  organizerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  submittedRole: { type: String, required: true },
  broadcasterName: { type: String, required: true, trim: true, maxlength: 160 },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 3000, default: "" },
  thumbnailUrl: { type: String, trim: true, maxlength: 1000, default: "" },
  contentKind: { type: String, enum: ["live", "replay"], default: "live" },
  originalUrl: { type: String, required: true, maxlength: 2000 },
  youtubeVideoId: { type: String, required() { return this.provider !== "facebook"; }, match: /^[A-Za-z0-9_-]{11}$/ },
  accessType: { type: String, enum: ["free"], default: "free", required: true },
  approvalStatus: { type: String, enum: ["submitted", "approved", "rejected"], default: "submitted", required: true },
  published: { type: Boolean, default: false },
  availability: { type: String, enum: ["upcoming", "live", "ended", "processing", "unavailable"], default: "unavailable" },
  checkedAt: { type: Date },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewNote: { type: String, maxlength: 1000, default: "" },
  removedAt: { type: Date },
  endedAt: { type: Date },
}, { timestamps: true });

schema.index({ matchId: 1, approvalStatus: 1, published: 1, removedAt: 1 });
schema.index({ standaloneMatchId: 1, approvalStatus: 1, published: 1, removedAt: 1 });
schema.index({ submittedBy: 1, createdAt: -1 });
schema.index({ organizationId: 1, createdAt: -1 });
schema.index({ approvalStatus: 1, createdAt: -1 });

export default mongoose.models.YouTubeBroadcast || mongoose.model("YouTubeBroadcast", schema);
