import mongoose from "mongoose";

const schema = new mongoose.Schema({
  sessionHash: { type: String, required: true, unique: true },
  lastSeenAt: { type: Date, required: true, index: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.WebsiteViewingSession || mongoose.model("WebsiteViewingSession", schema);
