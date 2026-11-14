import mongoose, { type HydratedDocument } from "mongoose";

export const ADVISING_SCHEDULE_HISTORY_ACTIONS = ["Processed", "Reopened"] as const;
export type AdvisingScheduleHistoryAction =
    (typeof ADVISING_SCHEDULE_HISTORY_ACTIONS)[number];

export interface IAdvisingScheduleHistory {
    scheduleId: mongoose.Types.ObjectId;
    studentRef: mongoose.Types.ObjectId;
    studentId: string;
    action: AdvisingScheduleHistoryAction;
    scheduleVersion: number;
    reason?: string;
    staffFullName: string;
    staffEmail: string;
    staffRole: "Advisor" | "Coordinator";
    dateTime: Date;
}

export type AdvisingScheduleHistoryDocument =
    HydratedDocument<IAdvisingScheduleHistory>;

const advisingScheduleHistorySchema =
    new mongoose.Schema<IAdvisingScheduleHistory>(
        {
            scheduleId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "AdvisingSchedule",
                required: true,
                index: true,
            },
            studentRef: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
                required: true,
            },
            studentId: { type: String, required: true, trim: true },
            action: {
                type: String,
                enum: ADVISING_SCHEDULE_HISTORY_ACTIONS,
                required: true,
            },
            scheduleVersion: { type: Number, required: true, min: 1 },
            reason: { type: String, trim: true, maxlength: 1000 },
            staffFullName: { type: String, required: true, trim: true },
            staffEmail: { type: String, required: true, trim: true, lowercase: true },
            staffRole: {
                type: String,
                enum: ["Advisor", "Coordinator"],
                required: true,
            },
            dateTime: { type: Date, required: true },
        },
        { timestamps: true },
    );

advisingScheduleHistorySchema.index({
    studentId: 1,
    dateTime: -1,
    _id: -1,
});

export const AdvisingScheduleHistory =
    mongoose.model<IAdvisingScheduleHistory>(
        "AdvisingScheduleHistory",
        advisingScheduleHistorySchema,
    );
