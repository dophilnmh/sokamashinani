import mongoose from "mongoose";

const lineupSchema = new mongoose.Schema(
  {
    starters: [{ type: mongoose.Schema.Types.ObjectId, ref: "Player" }],
    substitutes: [{ type: mongoose.Schema.Types.ObjectId, ref: "Player" }],
    captain: { type: mongoose.Schema.Types.ObjectId, ref: "Player" },
    formation: { type: String, trim: true, maxlength: 30, default: "" },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    submittedAt: { type: Date },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    confirmedAt: { type: Date },
  },
  { _id: false }
);

const officialSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignmentType: {
      type: String,
      enum: ["referee", "assistant_referee", "fourth_official", "match_official"],
      default: "match_official",
    },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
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
    stage: {
      type: String,
      enum: ["league", "group_stage", "knockout"],
      default: "league",
      index: true,
    },
    groupCode: { type: String, maxlength: 4, default: "" },
    roundNumber: { type: Number, min: 1, required: true },
    homeTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    awayTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team" },
    winnerTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team" },
    venue: { type: String, trim: true, maxlength: 160, default: "" },
    kickoffAt: { type: Date },
    refereeUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    assignedOfficials: { type: [officialSchema], default: [] },
    status: {
      type: String,
      enum: [
        "draft",
        "scheduled",
        "live",
        "paused",
        "half_time",
        "extra_time",
        "penalty_shootout",
        "full_time",
        "completed",
        "postponed",
        "abandoned",
        "bye",
      ],
      default: "draft",
      index: true,
    },
    published: { type: Boolean, default: false, index: true },
    homeScore: { type: Number, min: 0, default: 0 },
    awayScore: { type: Number, min: 0, default: 0 },
    resultApproved: { type: Boolean, default: false, index: true },
    resultApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resultApprovedAt: { type: Date },
    clock: {
      accumulatedSeconds: { type: Number, min: 0, default: 0 },
      startedAt: { type: Date },
      running: { type: Boolean, default: false },
      period: {
        type: String,
        enum: [
          "pre_match",
          "first_half",
          "half_time",
          "second_half",
          "extra_time_first_half",
          "extra_time_half",
          "extra_time_second_half",
          "penalty_shootout",
          "full_time",
        ],
        default: "pre_match",
      },
      injuryTimeMinutes: { type: Number, min: 0, max: 30, default: 0 },
    },
    homeLineup: { type: lineupSchema, default: () => ({}) },
    awayLineup: { type: lineupSchema, default: () => ({}) },
    matchSheetConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    matchSheetConfirmedAt: { type: Date },
    conflictResolutionNote: { type: String, trim: true, maxlength: 1000 },
    conflictResolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    conflictResolvedAt: { type: Date },
    previousMatchIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Match" }],
  },
  { timestamps: true }
);

matchSchema.index({ tournamentId: 1, stage: 1, groupCode: 1, roundNumber: 1 });
matchSchema.index({ tournamentId: 1, kickoffAt: 1, status: 1 });
matchSchema.index({ "assignedOfficials.userId": 1, kickoffAt: 1, status: 1 });

export default mongoose.models.Match || mongoose.model("Match", matchSchema);
