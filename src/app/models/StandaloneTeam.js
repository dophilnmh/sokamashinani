import mongoose from "mongoose";

const playerSchema = new mongoose.Schema({
  firstName: { type: String, required: true, trim: true, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, maxlength: 80 },
});

const teamSchema = new mongoose.Schema({
  teamName: { type: String, required: true, trim: true, maxlength: 120 },
  county: { type: String, required: true, trim: true, maxlength: 80 },
  subCounty: { type: String, required: true, trim: true, maxlength: 80 },
  constituency: { type: String, trim: true, maxlength: 120 },
  ward: { type: String, trim: true, maxlength: 120 },
  logoUrl: { type: String, trim: true, maxlength: 1000 },
  coach: { type: String, required: true, trim: true, maxlength: 120 },
  assistant: { type: String, required: true, trim: true, maxlength: 120 },
  formation: { type: String, required: true, maxlength: 20 },
  deletedAt: { type: Date, default: null },
  players: {
    type: [playerSchema],
    default: [],
    validate: [(players) => players.length <= 40, "A team cannot have more than 40 players."],
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

export default mongoose.models.StandaloneTeam || mongoose.model("StandaloneTeam", teamSchema);
