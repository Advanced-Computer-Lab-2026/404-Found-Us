import mongoose, { type HydratedDocument } from "mongoose";

// draft: private to its advisor, editable and deletable (Req 104-106).
// submitted: read-only while it awaits the Coordinator's decision (Req 107).
// accepted: the Coordinator's final, read-only plan (Req 113).
export const GRADUATION_PLAN_STATUSES = ["draft", "submitted", "accepted"] as const;
export type GraduationPlanStatus = (typeof GRADUATION_PLAN_STATUSES)[number];

export type GraduationPlanDecision = "accepted" | "rejected";

export interface IGraduationPlanReview {
    decision: GraduationPlanDecision;
    responseNote: string;
    coordinatorId: mongoose.Types.ObjectId;
    decidedAt: Date;
    /** Which submission this decision reviewed. */
    submissionNumber: number;
}

export interface IGraduationPlacement {
    courseCode: string;
    /** e.g. "Spring 2026/2027", or null while the course is unassigned. */
    termKey: string | null;
}

/**
 * Req 103: an Advisor's graduation plan for one advising student. A draft
 * stores only the placements and is recomputed from live data whenever it is
 * opened, so a changed offering or record shows up as a violation instead of
 * being silently out of date. A submitted plan also keeps the exact plan that
 * was submitted, which is what the Coordinator reviews.
 */
export interface IGraduationPlan {
    studentId: mongoose.Types.ObjectId;
    advisorId: mongoose.Types.ObjectId;
    status: GraduationPlanStatus;
    /** The term keys the plan was made for, to spot a plan made in an earlier term. */
    termKeys: string[];
    placements: IGraduationPlacement[];
    submittedAt?: Date;
    submissionCount: number;
    /** The full plan as submitted, frozen while it awaits a decision. */
    submittedPlan?: unknown;
    /** Append-only history; a rejection changes the current state back to draft. */
    reviewHistory: IGraduationPlanReview[];
    lastReviewDecision?: GraduationPlanDecision;
    lastReviewNote?: string;
    lastReviewedBy?: mongoose.Types.ObjectId;
    lastReviewedAt?: Date;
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

const reviewSchema = new mongoose.Schema<IGraduationPlanReview>(
    {
        decision: { type: String, enum: ["accepted", "rejected"], required: true },
        responseNote: { type: String, required: true, trim: true },
        coordinatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        decidedAt: { type: Date, required: true },
        submissionNumber: { type: Number, required: true, min: 1 },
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
        submittedAt: { type: Date },
        submissionCount: { type: Number, default: 0 },
        submittedPlan: { type: mongoose.Schema.Types.Mixed },
        reviewHistory: { type: [reviewSchema], default: [] },
        lastReviewDecision: { type: String, enum: ["accepted", "rejected"] },
        lastReviewNote: { type: String, trim: true },
        lastReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        lastReviewedAt: { type: Date },
    },
    { timestamps: true },
);

// One plan per advisor per student. While it is a draft it is private to that
// advisor (Req 106).
graduationPlanSchema.index({ studentId: 1, advisorId: 1 }, { unique: true });

export const GraduationPlan = mongoose.model<IGraduationPlan>(
    "GraduationPlan",
    graduationPlanSchema,
);
