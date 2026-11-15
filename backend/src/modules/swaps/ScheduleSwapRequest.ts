import mongoose, { type HydratedDocument } from "mongoose";

export const SWAP_REQUEST_STATUSES = [
    "open",
    "approved",
    "rejected",
    "completed",
    "withdrawn",
    "expired",
] as const;
export type SwapRequestStatus = (typeof SWAP_REQUEST_STATUSES)[number];

export interface IScheduleSwapRequest {
    studentId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    fromGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    status: SwapRequestStatus;
    completedBy?: mongoose.Types.ObjectId;
    completedAt?: Date;
    withdrawnAt?: Date;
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
        desiredGroups: { type: [String], required: true },
        courseCodes: { type: [String], required: true },
        status: {
            type: String,
            enum: SWAP_REQUEST_STATUSES,
            default: "open",
            required: true,
        },
        completedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        completedAt: { type: Date },
        withdrawnAt: { type: Date },
    },
    { timestamps: true },
);

scheduleSwapRequestSchema.index({ studentId: 1, termId: 1, status: 1 });

export const ScheduleSwapRequest = mongoose.model<IScheduleSwapRequest>(
    "ScheduleSwapRequest",
    scheduleSwapRequestSchema,
);

export async function migrateLegacyPendingSwapRequests(): Promise<void> {
    const result = await ScheduleSwapRequest.collection.updateMany(
        { status: "pending" },
        { $set: { status: "open" } },
    );

    if (result.modifiedCount > 0) {
        console.log(`Migrated ${result.modifiedCount} swap request(s) from pending to open`);
    }
}
