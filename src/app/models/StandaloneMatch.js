import mongoose from "mongoose";

const goalSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: "StandaloneTeam", required: true },
  type: { type: String, enum: ["goal", "penalty_goal", "own_goal"], default: "goal" },
  scorerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  scorerName: { type: String, required: true, maxlength: 161 },
  assistId: { type: mongoose.Schema.Types.ObjectId },
  assistName: { type: String, default: "", maxlength: 161 },
  minute: { type: String, required: true, maxlength: 6 },
});

const cardSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: "StandaloneTeam", required: true },
  playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  playerName: { type: String, required: true, maxlength: 161 },
  type: { type: String, enum: ["yellow_card", "red_card"], required: true },
  minute: { type: String, required: true, maxlength: 6 },
});

const substitutionSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: "StandaloneTeam", required: true },
  playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  playerName: { type: String, required: true, maxlength: 161 },
  relatedPlayerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  relatedPlayerName: { type: String, required: true, maxlength: 161 },
  minute: { type: String, required: true, maxlength: 6 },
});

const squadPlayerSchema = new mongoose.Schema({
  playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: { type: String, required: true, maxlength: 161 },
}, { _id: false });

const squadSchema = new mongoose.Schema({
  starters: { type: [squadPlayerSchema], default: [] },
  bench: { type: [squadPlayerSchema], default: [] },
}, { _id: false });

const matchSchema = new mongoose.Schema({
  homeTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "StandaloneTeam", required: true },
  awayTeamId: { type: mongoose.Schema.Types.ObjectId, ref: "StandaloneTeam", required: true },
  county: { type: String, required: true, trim: true, maxlength: 80 },
  subCounty: { type: String, required: true, trim: true, maxlength: 80 },
  venue: { type: String, required: true, trim: true, maxlength: 160 },
  kickoffAt: { type: Date, required: true },
  halfMinutes: { type: Number, min: 1, max: 120, default: 45 },
  breakMinutes: { type: Number, min: 0, max: 120, default: 15 },
  firstHalfAdded: { type: Number, min: 0, max: 30, default: 0 },
  secondHalfAdded: { type: Number, min: 0, max: 30, default: 0 },
  homeSquad: { type: squadSchema, default: null },
  awaySquad: { type: squadSchema, default: null },
  goals: { type: [goalSchema], default: [], validate: [(goals) => goals.length <= 200, "Too many goals."] },
  cards: { type: [cardSchema], default: [], validate: [(cards) => cards.length <= 100, "Too many cards."] },
  substitutions: { type: [substitutionSchema], default: [], validate: [(items) => items.length <= 80, "Too many substitutions."] },
  homeScore: { type: Number, default: 0, min: 0, max: 999 },
  awayScore: { type: Number, default: 0, min: 0, max: 999 },
  completedAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, optimisticConcurrency: true });

matchSchema.index({ completedAt: 1, kickoffAt: 1 });

export default mongoose.models.StandaloneMatch || mongoose.model("StandaloneMatch", matchSchema);
