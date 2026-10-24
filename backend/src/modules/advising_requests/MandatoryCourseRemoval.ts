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
  ],
  required: true,
},
explanation: {
  type: String,
  required: true,
  trim: true,
  maxlength: 1000,
},

    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model(
  "MandatoryCourseRemovalRequest",
  mandatoryCourseRemovalRequestSchema
);