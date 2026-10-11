import mongoose, { type HydratedDocument } from "mongoose";

export const SWAP_REQUEST_STATUSES = ["pending", "approved", "rejected"] as const;
export type SwapRequestStatus = (typeof SWAP_REQUEST_STATUSES)[number];

export interface IScheduleSwapRequest {
    studentId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    fromGroup: string;
    toGroup: string;
    courseCodes: string[];
    status: SwapRequestStatus;
    createdAt: Date;
    updatedAt: Date;
}

export type ScheduleSwapRequestDocument = HydratedDocument<IScheduleSwapRequest>;

const scheduleSwapRequestSchema = new mongoose.Schema<IScheduleSwapRequest>(
    {
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        termId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        fromGroup: { type: String, required: true, trim: true },
        toGroup: { type: String, required: true, trim: true },
        courseCodes: { type: [String], required: true },
        status: {
            type: String,
            enum: SWAP_REQUEST_STATUSES,
            default: "pending",
            required: true,
        },
    },
    { timestamps: true },
);

scheduleSwapRequestSchema.index({ studentId: 1, termId: 1, status: 1 });

export const ScheduleSwapRequest = mongoose.model<IScheduleSwapRequest>(
    "ScheduleSwapRequest",
    scheduleSwapRequestSchema,
);
