import mongoose, { type HydratedDocument } from "mongoose";

export const GRADUATION_PLAN_STATUSES = ["draft"] as const;
export type GraduationPlanStatus = (typeof GRADUATION_PLAN_STATUSES)[number];

export interface IGraduationPlacement {
    courseCode: string;
    /** e.g. "Spring 2026/2027", or null while the course is unassigned. */
    termKey: string | null;
}

/**
 * Req 103: an Advisor's graduation plan for one advising student. Only the
 * placements are stored; the plan's details are recomputed from live data
 * whenever it is opened, so a changed offering or record shows up as a
 * violation instead of being silently out of date.
 */
export interface IGraduationPlan {
    studentId: mongoose.Types.ObjectId;
    advisorId: mongoose.Types.ObjectId;
    status: GraduationPlanStatus;
    /** The term keys the plan was made for, to spot a plan made in an earlier term. */
    termKeys: string[];
    placements: IGraduationPlacement[];
    createdAt: Date;
    updatedAt: Date;
}

export type GraduationPlanDocument = HydratedDocument<IGraduationPlan>;

const placementSchema = new mongoose.Schema<IGraduationPlacement>(
    {
        courseCode: { type: String, required: true, trim: true },
        termKey: { type: String, default: null },
    },
    { _id: false },
);

const graduationPlanSchema = new mongoose.Schema<IGraduationPlan>(
    {
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        advisorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        status: {
            type: String,
            enum: GRADUATION_PLAN_STATUSES,
            default: "draft",
            required: true,
        },
        termKeys: { type: [String], default: [] },
        placements: { type: [placementSchema], default: [] },
    },
    { timestamps: true },
);

// One draft per advisor per student; it is private to that advisor (Req 106).
graduationPlanSchema.index({ studentId: 1, advisorId: 1 }, { unique: true });

export const GraduationPlan = mongoose.model<IGraduationPlan>(
    "GraduationPlan",
    graduationPlanSchema,
);
