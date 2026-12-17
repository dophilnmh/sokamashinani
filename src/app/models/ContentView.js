import mongoose from "mongoose";

const contentViewSchema = new mongoose.Schema(
  {
    resourceType: {
      type: String,
      enum: ["highlight", "live_broadcast"],
      required: true,
    },
    resourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    viewerHash: { type: String, required: true, maxlength: 64 },
  },
  { timestamps: true }
);

contentViewSchema.index(
  { resourceType: 1, resourceId: 1, viewerHash: 1 },
  { unique: true }
);
contentViewSchema.index({ resourceType: 1, createdAt: -1 });

export default mongoose.models.ContentView ||
  mongoose.model("ContentView", contentViewSchema);
