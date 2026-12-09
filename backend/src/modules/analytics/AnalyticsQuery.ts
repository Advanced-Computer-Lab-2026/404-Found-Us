import mongoose from "mongoose";

const analyticsQuerySchema = new mongoose.Schema(
  {
    askedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    askedByRole: {
      type: String,
      enum: ["Administrator", "Coordinator", "Advisor"],
      required: true,
    },

    question: {
      type: String,
      trim: true,
      required: true,
    },

    metric: {
      type: String,
      trim: true,
      default: null,
    },

    answered: {
      type: Boolean,
      required: true,
    },

    answerText: {
      type: String,
      trim: true,
      default: null,
    },

    noMetricMatched: {
      type: Boolean,
      default: false,
    },

    reportedIncorrectAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("AnalyticsQuery", analyticsQuerySchema);
