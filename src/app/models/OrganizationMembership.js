import mongoose from "mongoose";
import { ORGANIZATION_ROLES } from "@/app/lib/roles";

const organizationMembershipSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ORGANIZATION_ROLES,
      required: true,
    },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

organizationMembershipSchema.index(
  { organizationId: 1, userId: 1 },
  { unique: true }
);
organizationMembershipSchema.index({ userId: 1, organizationId: 1 });

export default mongoose.models.OrganizationMembership ||
  mongoose.model("OrganizationMembership", organizationMembershipSchema);
