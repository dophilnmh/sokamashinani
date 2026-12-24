import mongoose from "mongoose";

const matchEventSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Match",
      required: true,
      index: true,
    },
    tournamentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "match_started",
        "paused",
        "resumed",
        "goal",
        "own_goal",
        "penalty_goal",
        "penalty_scored",
        "penalty_missed",
        "yellow_card",
        "red_card",
        "substitution",
        "injury",
        "injury_time",
        "half_time",
        "second_half",
        "extra_time",
        "penalty_shootout",
        "full_time",
        "postponed",
        "walkover",
        "event_corrected",
      ],
      required: true,
      index: true,
    },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team" },
    creditedTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team" },
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player" },
    assistPlayerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player" },
    relatedPlayerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player" },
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
    },
    minute: { type: Number, min: 0, max: 250, required: true },
    seconds: { type: Number, min: 0, max: 59, required: true },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    officialId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    occurredAt: { type: Date, required: true, default: Date.now },
    idempotencyKey: { type: String, required: true, maxlength: 100 },
    correctsEventId: { type: mongoose.Schema.Types.ObjectId, ref: "MatchEvent" },
    voidedAt: { type: Date },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    correctionReason: { type: String, trim: true, maxlength: 1000 },
    controlAction: { type: String, maxlength: 40 },
    stateAfter: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

matchEventSchema.index({ matchId: 1, _id: 1 });
matchEventSchema.index({ matchId: 1, type: 1, voidedAt: 1 });
matchEventSchema.index(
  { matchId: 1, idempotencyKey: 1 },
  { unique: true }
);

export default mongoose.models.MatchEvent ||
  mongoose.model("MatchEvent", matchEventSchema);
