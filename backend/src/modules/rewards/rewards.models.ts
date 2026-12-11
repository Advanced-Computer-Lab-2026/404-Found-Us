import mongoose, { Schema, Types, type HydratedDocument } from "mongoose";

// Sponsor Rewards (extra feature): students earn points by completing
// surveys or uploading AI logs, then redeem points for sponsor vouchers. Tasks
// come from the university; only vouchers belong to a sponsor.
// A student's balance is always the sum of their PointsLedger deltas; no
// balance is stored anywhere else.

export const EARN_TASK_TYPES = ["survey", "ai_log"] as const;
export type EarnTaskType = (typeof EARN_TASK_TYPES)[number];

export const SURVEY_QUESTION_KINDS = ["rating", "text", "choice"] as const;
export type SurveyQuestionKind = (typeof SURVEY_QUESTION_KINDS)[number];

export const TASK_SUBMISSION_STATUSES = ["pending", "approved", "rejected"] as const;
export type TaskSubmissionStatus = (typeof TASK_SUBMISSION_STATUSES)[number];

export const POINTS_REF_TYPES = ["task", "redemption", "adjustment"] as const;
export type PointsRefType = (typeof POINTS_REF_TYPES)[number];

const positiveInteger = {
    validator: (value: number) => Number.isSafeInteger(value) && value > 0,
    message: "Value must be a positive integer",
};

const nonNegativeInteger = {
    validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
    message: "Value must be a non-negative integer",
};

// ---------------------------------------------------------------- Sponsor

export interface ISponsor {
    name: string;
    logoUrl?: string;
    description?: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export type SponsorDocument = HydratedDocument<ISponsor>;

const sponsorSchema = new Schema<ISponsor>(
    {
        name: { type: String, required: true, trim: true, unique: true, maxlength: 120 },
        logoUrl: { type: String, trim: true, maxlength: 2048 },
        description: { type: String, trim: true, maxlength: 2000 },
        isActive: { type: Boolean, required: true, default: true },
    },
    { timestamps: true },
);

export const Sponsor = mongoose.model<ISponsor>("Sponsor", sponsorSchema);

// ---------------------------------------------------------------- EarnTask

export interface ISurveyQuestion {
    _id: Types.ObjectId;
    prompt: string;
    kind: SurveyQuestionKind;
    options: string[];
}

export interface IEarnTask {
    formId?: Types.ObjectId;
    formPublicId?: string;
    type: EarnTaskType;
    title: string;
    description?: string;
    points: number;
    questions: ISurveyQuestion[];
    startsAt?: Date;
    endsAt?: Date;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export type EarnTaskDocument = HydratedDocument<IEarnTask>;

// Questions keep their _id so submission answers can point at a question.
const surveyQuestionSchema = new Schema<ISurveyQuestion>({
    prompt: { type: String, required: true, trim: true, maxlength: 500 },
    kind: { type: String, required: true, enum: SURVEY_QUESTION_KINDS },
    options: {
        type: [{ type: String, trim: true, maxlength: 200 }],
        default: [],
    },
});

const earnTaskSchema = new Schema<IEarnTask>(
    {
        formId: { type: Schema.Types.ObjectId, ref: "Form" },
        formPublicId: { type: String },
        type: { type: String, required: true, enum: EARN_TASK_TYPES },
        title: { type: String, required: true, trim: true, maxlength: 200 },
        description: { type: String, trim: true, maxlength: 2000 },
        points: { type: Number, required: true, validate: positiveInteger },
        questions: { type: [surveyQuestionSchema], default: [] },
        startsAt: { type: Date },
        endsAt: { type: Date },
        isActive: { type: Boolean, required: true, default: true },
    },
    { timestamps: true },
);

earnTaskSchema.index({ isActive: 1, endsAt: 1 });
earnTaskSchema.index(
    { formId: 1 },
    { unique: true, partialFilterExpression: { formId: { $exists: true } } },
);

earnTaskSchema.pre("validate", function () {
    if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
        this.invalidate("endsAt", "A task must end after it starts");
    }

    if (this.type === "survey" && !this.formId && this.questions.length === 0) {
        this.invalidate("questions", "A survey task needs at least one question");
    }

    if (this.type === "ai_log" && this.questions.length > 0) {
        this.invalidate("questions", "An AI log task cannot have survey questions");
    }

    for (const question of this.questions) {
        if (question.kind === "choice" && question.options.length < 2) {
            this.invalidate("questions", "A choice question needs at least two options");
            break;
        }

        if (question.kind !== "choice" && question.options.length > 0) {
            this.invalidate("questions", "Only choice questions can have options");
            break;
        }
    }
});

export const EarnTask = mongoose.model<IEarnTask>("EarnTask", earnTaskSchema);

// ---------------------------------------------------------------- TaskSubmission

// value is a number for rating questions and a string for text/choice ones.
export interface ISurveyAnswer {
    questionId: Types.ObjectId;
    value: string | number;
}

export interface ITaskSubmission {
    task: Types.ObjectId;
    student: Types.ObjectId;
    answers: ISurveyAnswer[];
    // AI log tasks: a .txt file (read in the browser and stored as text), a
    // share link to the conversation, or both; at least one of them.
    logText?: string;
    logUrl?: string;
    status: TaskSubmissionStatus;
    pointsAwarded: number;
    reviewedBy?: Types.ObjectId;
    reviewNote?: string;
    // A rejected AI log can be sent again: the same submission goes back to
    // "pending" with the new log, attempt goes up and submittedAt moves to now.
    attempt: number;
    submittedAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

export type TaskSubmissionDocument = HydratedDocument<ITaskSubmission>;

const surveyAnswerSchema = new Schema<ISurveyAnswer>(
    {
        questionId: { type: Schema.Types.ObjectId, required: true },
        value: {
            type: Schema.Types.Mixed,
            required: true,
            validate: {
                validator: (value: unknown) =>
                    (typeof value === "string" && value.length <= 2000) ||
                    (typeof value === "number" && Number.isFinite(value)),
                message: "An answer must be a finite number or a string of at most 2000 characters",
            },
        },
    },
    { _id: false },
);

const taskSubmissionSchema = new Schema<ITaskSubmission>(
    {
        task: { type: Schema.Types.ObjectId, ref: "EarnTask", required: true },
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        answers: { type: [surveyAnswerSchema], default: [] },
        logText: { type: String, trim: true, maxlength: 100_000 },
        logUrl: { type: String, trim: true, maxlength: 2048 },
        status: {
            type: String,
            required: true,
            enum: TASK_SUBMISSION_STATUSES,
            default: "pending",
        },
        pointsAwarded: {
            type: Number,
            required: true,
            default: 0,
            validate: nonNegativeInteger,
        },
        reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
        reviewNote: { type: String, trim: true, maxlength: 1000 },
        attempt: { type: Number, required: true, default: 1, validate: positiveInteger },
        submittedAt: { type: Date, required: true, default: Date.now },
    },
    { timestamps: true },
);

// One submission per student per task. Sending a rejected AI log again reuses it.
taskSubmissionSchema.index({ task: 1, student: 1 }, { unique: true });
// The review queue: by status, oldest (re)submission first.
taskSubmissionSchema.index({ status: 1, submittedAt: 1 });
taskSubmissionSchema.index({ student: 1, createdAt: -1 });

taskSubmissionSchema.pre("validate", function () {
    if (this.status !== "approved" && this.pointsAwarded !== 0) {
        this.invalidate("pointsAwarded", "Only approved submissions can award points");
    }

    if (this.logUrl && !/^https?:\/\//i.test(this.logUrl)) {
        this.invalidate("logUrl", "The log link must start with http:// or https://");
    }
});

// Service responsibilities:
// - Check the task is active and inside its startsAt/endsAt window.
// - Survey tasks: require one valid answer per question (rating range, choice
//   in options). AI log tasks: require logText.
// - Write the matching PointsLedger row in the same transaction as approval.

export const TaskSubmission = mongoose.model<ITaskSubmission>(
    "TaskSubmission",
    taskSubmissionSchema,
);

// ---------------------------------------------------------------- Voucher

export interface IVoucher {
    sponsor: Types.ObjectId;
    title: string;
    description?: string;
    costPoints: number;
    stock: number;
    codes: string[];
    expiresAt?: Date;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export type VoucherDocument = HydratedDocument<IVoucher>;

const voucherSchema = new Schema<IVoucher>(
    {
        sponsor: { type: Schema.Types.ObjectId, ref: "Sponsor", required: true, index: true },
        title: { type: String, required: true, trim: true, maxlength: 200 },
        description: { type: String, trim: true, maxlength: 2000 },
        costPoints: { type: Number, required: true, validate: positiveInteger },
        stock: { type: Number, required: true, default: 0, validate: nonNegativeInteger },
        // Unredeemed codes. Hidden by default so student queries never leak them;
        // the redeem service must ask for them with .select("+codes").
        codes: {
            type: [{ type: String, trim: true, maxlength: 200 }],
            default: [],
            select: false,
        },
        expiresAt: { type: Date },
        isActive: { type: Boolean, required: true, default: true },
    },
    { timestamps: true },
);

voucherSchema.index({ isActive: 1, expiresAt: 1 });

export const Voucher = mongoose.model<IVoucher>("Voucher", voucherSchema);

// ---------------------------------------------------------------- PointsLedger

export interface IPointsLedger {
    student: Types.ObjectId;
    delta: number;
    reason: string;
    refType: PointsRefType;
    refId?: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

export type PointsLedgerDocument = HydratedDocument<IPointsLedger>;

const pointsLedgerSchema = new Schema<IPointsLedger>(
    {
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        delta: {
            type: Number,
            required: true,
            validate: {
                validator: (value: number) => Number.isSafeInteger(value) && value !== 0,
                message: "A ledger delta must be a non-zero integer",
            },
        },
        reason: { type: String, required: true, trim: true, maxlength: 500 },
        refType: { type: String, required: true, enum: POINTS_REF_TYPES },
        // TaskSubmission id for "task", Redemption id for "redemption".
        refId: { type: Schema.Types.ObjectId },
    },
    { timestamps: true },
);

// Balance lookups and history: sum/list a student's rows.
pointsLedgerSchema.index({ student: 1, createdAt: -1 });
// One ledger row per submission or redemption, so a retried request cannot
// award or charge points twice. Adjustments without refId are not limited.
pointsLedgerSchema.index(
    { refType: 1, refId: 1 },
    { unique: true, partialFilterExpression: { refId: { $exists: true } } },
);

pointsLedgerSchema.pre("validate", function () {
    if ((this.refType === "task" || this.refType === "redemption") && !this.refId) {
        this.invalidate("refId", "Task and redemption ledger rows need a refId");
    }

    if (this.refType === "task" && this.delta < 0) {
        this.invalidate("delta", "Task rows can only add points");
    }

    if (this.refType === "redemption" && this.delta > 0) {
        this.invalidate("delta", "Redemption rows can only remove points");
    }
});

export const PointsLedger = mongoose.model<IPointsLedger>("PointsLedger", pointsLedgerSchema);

// ---------------------------------------------------------------- PointsLock

// One row per student (_id = the student's User id). It holds no balance.
// Spending points first bumps this row inside the transaction, so two spends
// by the same student write the same document: MongoDB rejects one with a
// write conflict and retries it, and the retry sees the other's ledger row.
// Without it, both could read the same balance and overspend (write skew).
export interface IPointsLock {
    _id: Types.ObjectId;
    version: number;
}

const pointsLockSchema = new Schema<IPointsLock>(
    {
        _id: { type: Schema.Types.ObjectId, ref: "User" },
        version: { type: Number, required: true, default: 0 },
    },
    { versionKey: false },
);

export const PointsLock = mongoose.model<IPointsLock>("PointsLock", pointsLockSchema);

// ---------------------------------------------------------------- Redemption

// voucherTitle and costPoints are snapshots taken at redemption time, so the
// history stays correct if the voucher is edited or deleted later.
export interface IRedemption {
    student: Types.ObjectId;
    voucher: Types.ObjectId;
    sponsor: Types.ObjectId;
    voucherTitle: string;
    code: string;
    costPoints: number;
    createdAt: Date;
    updatedAt: Date;
}

export type RedemptionDocument = HydratedDocument<IRedemption>;

const redemptionSchema = new Schema<IRedemption>(
    {
        student: { type: Schema.Types.ObjectId, ref: "User", required: true },
        voucher: { type: Schema.Types.ObjectId, ref: "Voucher", required: true },
        sponsor: { type: Schema.Types.ObjectId, ref: "Sponsor", required: true },
        voucherTitle: { type: String, required: true, trim: true, maxlength: 200 },
        code: { type: String, required: true, trim: true, maxlength: 200 },
        costPoints: { type: Number, required: true, validate: positiveInteger },
    },
    { timestamps: true },
);

redemptionSchema.index({ student: 1, createdAt: -1 });
// A voucher code can only be handed out once.
redemptionSchema.index({ voucher: 1, code: 1 }, { unique: true });

// Service responsibilities (redeem, in one transaction):
// - Check voucher is active, not expired, stock > 0 and a code is available.
// - Check sum(PointsLedger.delta) >= costPoints for the student.
// - Pop one code and decrement stock atomically, create the Redemption, then
//   write a negative PointsLedger row with refType "redemption".

export const Redemption = mongoose.model<IRedemption>("Redemption", redemptionSchema);
