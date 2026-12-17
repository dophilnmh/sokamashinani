import mongoose from "mongoose";

const authorizationSchema = new mongoose.Schema(
  {
    tournamentId: { type: mongoose.Schema.Types.ObjectId, ref: "Tournament", required: true },
    broadcasterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    revokedAt: { type: Date },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

authorizationSchema.index({ tournamentId: 1, broadcasterId: 1 }, { unique: true });
authorizationSchema.index({ broadcasterId: 1, revokedAt: 1 });

export default mongoose.models.MediaTournamentAuthorization ||
  mongoose.model("MediaTournamentAuthorization", authorizationSchema);
