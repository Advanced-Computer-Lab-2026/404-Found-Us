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
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("AnalyticsQuery", analyticsQuerySchema);

