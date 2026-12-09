import mongoose from "mongoose";

const shareableAnswerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    summary: { type: String, required: true },
    term: String,
    columns: { type: [String], required: true },
    rows: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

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

    shareableAnswer: {
      type: shareableAnswerSchema,
      default: undefined,
    },

    reportedIncorrectAt: {
      type: Date,
      default: null,
    },

    // Why the asker reported the answer as not helpful
    feedbackReason: {
      type: String,
      enum: ["irrelevant", "no-metric", "other"],
      default: null,
    },

    // The asker's own reason, only for "other"
    feedbackComment: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("AnalyticsQuery", analyticsQuerySchema);
