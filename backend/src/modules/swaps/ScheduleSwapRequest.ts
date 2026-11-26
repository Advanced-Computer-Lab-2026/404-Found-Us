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
    fromTutorialNumber?: number;
    desiredTutorialNumbers?: number[];
    courseCodes: string[];
    status: SwapRequestStatus;
    completedBy?: mongoose.Types.ObjectId;
    /** The group the student who completed it gave up. Missing on older swaps. */
    completedFromGroup?: string;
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
        fromTutorialNumber: { type: Number, min: 1 },
        desiredTutorialNumbers: { type: [Number], default: undefined },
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
        completedFromGroup: { type: String, trim: true },
        completedAt: { type: Date },
        withdrawnAt: { type: Date },
    },
    { timestamps: true },
);

scheduleSwapRequestSchema.pre("validate", function () {
    if (!this.fromTutorialNumber && /^\d+$/.test(this.fromGroup)) {
        this.fromTutorialNumber = Number(this.fromGroup);
    }
    if (!this.desiredTutorialNumbers && this.desiredGroups.every((group) => /^\d+$/.test(group))) {
        this.desiredTutorialNumbers = this.desiredGroups.map(Number);
    }
});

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

    await ScheduleSwapRequest.collection.updateMany(
        { fromTutorialNumber: { $exists: false }, fromGroup: { $regex: /^\d+$/ } },
        [
            {
                $set: {
                    fromTutorialNumber: {
                        $convert: { input: "$fromGroup", to: "int", onError: null },
                    },
                    desiredTutorialNumbers: {
                        $map: {
                            input: "$desiredGroups",
                            as: "group",
                            in: { $convert: { input: "$$group", to: "int", onError: null } },
                        },
                    },
                },
            },
        ],
    );
}
