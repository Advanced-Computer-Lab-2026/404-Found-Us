import mongoose from "mongoose";

const mandatoryCourseRemovalRequestSchema = new mongoose.Schema(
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

    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },

    reason: {
  type: String,
  enum: [
    "FIRST_MAKEUP_ELIGIBILITY",
    "SECOND_MAKEUP_ELIGIBILITY",
    "CREDIT_HOUR_DEFERRAL",
    "RESTRICTED_COURSE_PAIR",
    "OTHER",
  ],
  required: true,
},
explanation: {
  type: String,
  trim: true,
  maxlength: 1000,
  required: function (this: { reason?: string }) {
    return this.reason !== "OTHER";
  },
},

otherReason: {
  type: String,
  trim: true,
  maxlength: 1000,
  required: function (this: { reason?: string }) {
    return this.reason === "OTHER";
  },
},

    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },

    // Req 69: the Coordinator's decision. The note is optional.
    responseNote: { type: String, trim: true, maxlength: 1000 },
    respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    respondedAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model(
  "MandatoryCourseRemovalRequest",
  mandatoryCourseRemovalRequestSchema
);