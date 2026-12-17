import mongoose from "mongoose";

const roleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true },
    label: { type: String, required: true },
    permissions: { type: [String], default: [] },
    systemManaged: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.models.Role || mongoose.model("Role", roleSchema);
