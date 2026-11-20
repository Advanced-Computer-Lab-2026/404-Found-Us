import mongoose from "mongoose";
import { EXTRA_HOURS_EVENTS } from "./extraHoursHistory.js";

const courseLineSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    hours: { type: Number, required: true, min: 1 },
    isRepeated: { type: Boolean, required: true },
    pricePerHour: { type: Number, required: true },
    subtotal: { type: Number, required: true },
  },
  { _id: false }
);

// Req 95: one step in the request's status and decision history.
const historyEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, required: true },
    byUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    event: { type: String, required: true, enum: EXTRA_HOURS_EVENTS },
    note: { type: String, trim: true },
  },
  { _id: false }
);

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AcademicTerm",
      required: true,
    },

    courses: { type: [courseLineSchema], required: true },

    totalHours: { type: Number, required: true },
    purpose: { type: String, enum: ["Standard", "Bachelor Accompanying Courses"], default: "Standard" },
    normalScheduleTemplate: { type: mongoose.Schema.Types.ObjectId, ref: "StandardSchedule" },
    normalScheduleTemplateVersion: Date,
    totalCost: { type: Number, required: true },

    eligibilityChecks: {
      allowance: Number,
      totalAfterRequest: Number,
      graduatingWithinYear: Boolean,
      passed: Boolean,
    },

    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "Withdrawn", "Cancelled"],
      default: "Pending",
    },

    responseNote: { type: String, trim: true },
    decidedAt: Date,
    withdrawnAt: Date,
    withdrawnBy: {type:mongoose.Schema.Types.ObjectId,ref:"User"},

    settlementOption: String,
    settlementStatus: String,
    paymentId: mongoose.Schema.Types.ObjectId,
    activatedAt: Date,
    activationIssue: String,

    history: { type: [historyEntrySchema], default: [] },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("ExtraHoursRequest", extraHoursRequestSchema);
