import mongoose, { type HydratedDocument } from "mongoose";
import { WEEK_DAYS } from "../schedules/StudentSchedule.js";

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
        preferredDays: { type: [{ type: String, enum: WEEK_DAYS }], default: [] },
        avoidedDays: { type: [{ type: String, enum: WEEK_DAYS }], default: [] },
        preferredTimeRanges: { type: [String], default: [] },
        avoidedTimeRanges: { type: [String], default: [] },
        preferredGroups: { type: [String], default: [] },
        desiredDaysOff: { type: [{ type: String, enum: WEEK_DAYS }], default: [] },
        priorityOrder: { type: [String], default: [] },
        notes: { type: String, default: "", maxlength: 500 },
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