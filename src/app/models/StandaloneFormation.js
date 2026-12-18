import mongoose from "mongoose";

const formationSchema = new mongoose.Schema({
  formation: { type: String, required: true, unique: true, maxlength: 20 },
});

export default mongoose.models.StandaloneFormation ||
  mongoose.model("StandaloneFormation", formationSchema);
