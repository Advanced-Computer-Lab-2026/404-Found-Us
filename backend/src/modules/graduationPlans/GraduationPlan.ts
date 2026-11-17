import mongoose, { type HydratedDocument } from "mongoose";

// draft: private to its advisor, editable and deletable (Req 104-106). A
//   rejected plan comes back as a draft (Req 113).
// submitted: read-only while it awaits the Coordinator's decision (Req 107).
// accepted: the Coordinator confirmed the student can finish within a year (Req 113).
export const GRADUATION_PLAN_STATUSES = ["draft", "submitted", "accepted"] as const;
export type GraduationPlanStatus = (typeof GRADUATION_PLAN_STATUSES)[number];

/** Statuses a Coordinator can filter submitted plans by (Req 111); drafts are private. */
export const SUBMITTED_PLAN_STATUSES = ["submitted", "accepted"] as const;

export const PLAN_REVIEW_OUTCOMES = ["accepted", "rejected"] as const;
export type PlanReviewOutcome = (typeof PLAN_REVIEW_OUTCOMES)[number];

export interface IGraduationPlacement {
    courseCode: string;
    /** e.g. "Spring 2026/2027", or null while the course is unassigned. */
    termKey: string | null;
}

/** Req 113: a Coordinator's decision on a submitted plan, with their response note. */
export interface IGraduationPlanReview {
    outcome: PlanReviewOutcome;
    note: string;
    reviewerId: mongoose.Types.ObjectId;
    /** Kept so the note still says who wrote it if the account changes. */
    reviewerName: string;
    reviewedAt: Date;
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
    /** The full plan as submitted, frozen while it awaits a decision. */
    submittedPlan?: unknown;
    /** Every decision so far, oldest first; a rejected plan may be resubmitted. */
    reviews: IGraduationPlanReview[];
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
        outcome: { type: String, enum: PLAN_REVIEW_OUTCOMES, required: true },
        note: { type: String, required: true, trim: true },
        reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        reviewerName: { type: String, required: true },
        reviewedAt: { type: Date, required: true },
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
        submittedPlan: { type: mongoose.Schema.Types.Mixed },
        reviews: { type: [reviewSchema], default: [] },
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
