import mongoose, { type HydratedDocument } from "mongoose";

export const SURVEY_STATUSES = ["draft", "submitted", "skipped"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export interface ISurveyAnswer {
    questionKey: string;
    /** The chosen option values; for "ranking", in the student's order. */
    values: string[];
}

/**
 * Req 129-131: a student's answers to the elective-preference survey for one
 * term. Only a submitted survey is used for recommendations (Req 133).
 */
export interface IElectiveSurveyResponse {
    student: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    status: SurveyStatus;
    answers: ISurveyAnswer[];
    submittedAt?: Date;
    skippedAt?: Date;
    updatedAt?: Date;
}

export type ElectiveSurveyResponseDocument = HydratedDocument<IElectiveSurveyResponse>;

const answerSchema = new mongoose.Schema<ISurveyAnswer>(
    {
        questionKey: { type: String, required: true },
        values: { type: [String], default: [] },
    },
    { _id: false },
);

const electiveSurveyResponseSchema = new mongoose.Schema<IElectiveSurveyResponse>(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        term: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
        status: { type: String, enum: SURVEY_STATUSES, required: true, default: "draft" },
        answers: { type: [answerSchema], default: [] },
        submittedAt: { type: Date },
        skippedAt: { type: Date },
    },
    { timestamps: true },
);

electiveSurveyResponseSchema.index({ student: 1, term: 1 }, { unique: true });

export const ElectiveSurveyResponse = mongoose.model<IElectiveSurveyResponse>(
    "ElectiveSurveyResponse",
    electiveSurveyResponseSchema,
);
