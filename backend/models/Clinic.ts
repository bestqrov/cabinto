import mongoose, { Schema } from "mongoose";

export type ClinicStatus = "trial" | "active" | "suspended" | "cancelled";

const ClinicSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    owner: { type: Schema.Types.ObjectId, ref: "User" },
    plan: { type: String, enum: ["free", "pro", "premium"], default: "free" },
    status: {
      type: String,
      enum: ["trial", "active", "suspended", "cancelled"],
      default: "trial",
    },
    trialEndsAt: { type: Date },
    subscriptionEndsAt: { type: Date },
  },
  { timestamps: true }
);

export function isClinicActive(clinic: any): boolean {
  if (!clinic) return false;
  const now = new Date();
  if (clinic.status === "active") {
    return !clinic.subscriptionEndsAt || clinic.subscriptionEndsAt > now;
  }
  if (clinic.status === "trial") {
    return !clinic.trialEndsAt || clinic.trialEndsAt > now;
  }
  return false;
}

export default mongoose.model("Clinic", ClinicSchema);
