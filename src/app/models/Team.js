import mongoose from "mongoose";

const teamSchema = new mongoose.Schema(
  {
    tournamentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    teamName: { type: String, required: true, trim: true, maxlength: 120 },
    normalizedTeamName: { type: String, required: true, maxlength: 120 },
    registrationKey: { type: String, required: true, maxlength: 160 },
    groupCode: { type: String, trim: true, maxlength: 4, default: "" },
    logoUrl: { type: String, trim: true, maxlength: 1000 },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    county: { type: String, required: true, trim: true, maxlength: 80 },
    managerUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    managerName: { type: String, required: true, trim: true, maxlength: 120 },
    managerEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    managerPhone: { type: String, required: true, trim: true, maxlength: 30 },
    registrationInfo: { type: String, trim: true, maxlength: 2000, default: "" },
    status: {
      type: String,
      enum: ["submitted", "under_review", "approved", "rejected", "changes_requested", "suspended"],
      default: "submitted",
      index: true,
    },
    reviewNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    lineupPlayerIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Player" }],
      default: [],
      validate: [(items) => items.length <= 40, "An official lineup cannot exceed 40 players."],
    },
    lineupUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lineupUpdatedAt: { type: Date },
  },
  { timestamps: true }
);

teamSchema.index({ tournamentId: 1, registrationKey: 1 }, { unique: true });
teamSchema.index({ tournamentId: 1, normalizedTeamName: 1 });
teamSchema.index({ organizationId: 1, managerUserId: 1, status: 1 });

export default mongoose.models.Team || mongoose.model("Team", teamSchema);
