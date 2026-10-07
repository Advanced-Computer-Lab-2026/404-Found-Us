import mongoose, { type HydratedDocument } from "mongoose";

export interface ISchedulingPreference {
    student: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    preferredDays: string[];
    avoidedDays: string[];
    preferredTimeRanges: string[];
    avoidedTimeRanges: string[];
    preferredGroups: string[];
    desiredDaysOff: string[];
    priorityOrder: string[];
    notes?: string;
    updatedAt?: Date;
}

export type SchedulingPreferenceDocument = HydratedDocument<ISchedulingPreference>;

const schedulingPreferenceSchema = new mongoose.Schema<ISchedulingPreference>(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        term: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        preferredDays: { type: [String], default: [] },
        avoidedDays: { type: [String], default: [] },
        preferredTimeRanges: { type: [String], default: [] },
        avoidedTimeRanges: { type: [String], default: [] },
        preferredGroups: { type: [String], default: [] },
        desiredDaysOff: { type: [String], default: [] },
        priorityOrder: { type: [String], default: [] },
        notes: { type: String, default: "" },
    },
    // updatedAt is maintained automatically; createdAt isn't in the spec
    { timestamps: { createdAt: false, updatedAt: true } },
);

// One preferences document per student per term (submission upserts into it)
schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

export const SchedulingPreference = mongoose.model<ISchedulingPreference>(
    "SchedulingPreference",
    schedulingPreferenceSchema,
);