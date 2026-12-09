import mongoose from "mongoose";

const analyticsShareSchema = new mongoose.Schema(
    {
        submissionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AnalyticsQuery",
            required: true,
        },
        recipientId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true },
);

analyticsShareSchema.index({ submissionId: 1, recipientId: 1 }, { unique: true });

export const AnalyticsShare = mongoose.model("AnalyticsShare", analyticsShareSchema);
