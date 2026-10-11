import mongoose, { type HydratedDocument } from "mongoose";

// Req 38: Open, Completed, Withdrawn and Expired.
export const SWAP_REQUEST_STATUSES = ["open", "completed", "withdrawn", "expired"] as const;
export type SwapRequestStatus = (typeof SWAP_REQUEST_STATUSES)[number];

/**
 * A normal student's offer to trade their whole schedule (Req 35-37).
 *
 * The requester names one or more desired groups. Another normal student who
 * currently sits in one of those groups, with the exact same registered
 * subjects, completes it and the two students exchange groups. Advisors and
 * coordinators never approve or reject these requests.
 */
export interface IScheduleSwapRequest {
    studentId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    // Copied from the requester's processed schedule when the request is made.
    fromGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    status: SwapRequestStatus;
    // Set on completion: who took the request and which group the requester got.
    completedBy?: mongoose.Types.ObjectId;
    toGroup?: string;
    closedAt?: Date;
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
        desiredGroups: {
            type: [{ type: String, trim: true }],
            required: true,
            validate: {
                validator: (groups: string[]) => Array.isArray(groups) && groups.length > 0,
                message: "Choose at least one desired group",
            },
        },
        courseCodes: { type: [String], required: true },
        status: {
            type: String,
            enum: SWAP_REQUEST_STATUSES,
            default: "open",
            required: true,
        },
        completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        toGroup: { type: String, trim: true },
        closedAt: { type: Date },
    },
    { timestamps: true },
);

scheduleSwapRequestSchema.index({ studentId: 1, termId: 1, status: 1 });
scheduleSwapRequestSchema.index({ termId: 1, status: 1, desiredGroups: 1 });

// Req 35: a student may have only one active (open) request per term.
scheduleSwapRequestSchema.index(
    { studentId: 1, termId: 1 },
    { unique: true, partialFilterExpression: { status: "open" } },
);

export const ScheduleSwapRequest = mongoose.model<IScheduleSwapRequest>(
    "ScheduleSwapRequest",
    scheduleSwapRequestSchema,
);
