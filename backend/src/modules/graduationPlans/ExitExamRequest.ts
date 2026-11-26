import mongoose, { type HydratedDocument } from "mongoose";

/** "withdrawn": the Advisor took a pending request back before a decision. */
export const EXIT_EXAM_REQUEST_STATUSES = ["pending", "approved", "rejected", "withdrawn"] as const;
export type ExitExamRequestStatus = (typeof EXIT_EXAM_REQUEST_STATUSES)[number];

export interface IExitExamRequest {
    studentId: mongoose.Types.ObjectId;
    advisorId: mongoose.Types.ObjectId;
    courseId: mongoose.Types.ObjectId;
    courseCode: string;
    graduationPlanId: mongoose.Types.ObjectId;
    justification: string;
    eligibilityReason: string;
    status: ExitExamRequestStatus;
    responseNote?: string;
    decidedBy?: mongoose.Types.ObjectId;
    decidedAt?: Date;
    withdrawnAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export type ExitExamRequestDocument = HydratedDocument<IExitExamRequest>;

const exitExamRequestSchema = new mongoose.Schema<IExitExamRequest>(
    {
        studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        advisorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
        courseCode: { type: String, required: true, trim: true },
        graduationPlanId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "GraduationPlan",
            required: true,
        },
        justification: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
        eligibilityReason: { type: String, required: true, trim: true },
        status: {
            type: String,
            enum: EXIT_EXAM_REQUEST_STATUSES,
            default: "pending",
            required: true,
        },
        responseNote: { type: String, trim: true },
        decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        decidedAt: { type: Date },
        withdrawnAt: { type: Date },
    },
    { timestamps: true },
);

// Database-level protection for concurrent duplicate submissions. Rejected
// requests may be corrected and submitted again in the same planning context.
exitExamRequestSchema.index(
    { graduationPlanId: 1, courseCode: 1, status: 1 },
    { unique: true, partialFilterExpression: { status: "pending" } },
);
exitExamRequestSchema.index({ status: 1, createdAt: -1 });
exitExamRequestSchema.index({ advisorId: 1, createdAt: -1 });

export const ExitExamRequest = mongoose.model<IExitExamRequest>(
    "ExitExamRequest",
    exitExamRequestSchema,
);
