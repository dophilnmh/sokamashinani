import mongoose from "mongoose";
import { ALL_PERMISSIONS, USER_ROLES } from "@/app/lib/roles";

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    password: { type: String, required: true, select: false },
    phone: { type: String, trim: true },
    emailVerifiedAt: { type: Date, default: null },
    accountStatus: {
      type: String,
      enum: ["pending_verification", "active", "suspended"],
      default: "pending_verification",
      index: true,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.PUBLIC_VISITOR,
      index: true,
    },
    permissionOverrides: {
      type: [{ type: String, enum: ALL_PERMISSIONS }],
      default: null,
    },
    requestedRole: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: null,
    },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    // Kept optional while legacy records and APIs are retired.
    idNumber: { type: String },
    dateOfBirth: { type: Date },
    gender: { type: String },
    address: { type: String },
    city: { type: String },
    county: { type: String },
    graduationYear: { type: Number },
    specialization: { type: String },
    currentEmployer: { type: String },
    occupation: { type: String },
    membershipCategory: { type: String },
    passportPhoto: { type: String },
    registeredByAdmin: { type: Boolean, default: false },
    registrationDate: { type: Date, default: Date.now },
    membershipNumber: { type: String },
    status: { type: String },
    contributions: { type: Map, of: [Schema.Types.Mixed], default: {} },
    loans: [{ type: Schema.Types.ObjectId, ref: "Loan" }],
  },
  { timestamps: true }
);

userSchema.index({ role: 1, accountStatus: 1, createdAt: -1 });
userSchema.index({ requestedRole: 1, createdAt: -1 });

export default mongoose.models.User || mongoose.model("User", userSchema);
