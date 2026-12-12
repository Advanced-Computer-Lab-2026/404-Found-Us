import mongoose from "mongoose";
import type { AnswerValue } from "@404-found-us/shared";

export interface IFormResponse {
    formId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    /** True when the form allows one response per person; the index below relies on it. */
    single: boolean;
    answers: Record<string, AnswerValue>;
    /** The account details as they were when the form was answered. */
    respondent: {
        fullName: string;
        email: string;
        role: string;
        studentId?: string;
        major?: string;
        semester?: number;
    };
    createdAt: Date;
    updatedAt: Date;
}

const formResponseSchema = new mongoose.Schema<IFormResponse>(
    {
        formId: { type: mongoose.Schema.Types.ObjectId, ref: "Form", required: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        single: { type: Boolean, required: true },
        answers: { type: mongoose.Schema.Types.Mixed, default: {} },
        respondent: {
            fullName: { type: String, required: true },
            email: { type: String, required: true },
            role: { type: String, required: true },
            studentId: String,
            major: String,
            semester: Number,
        },
    },
    // minimize: false keeps an empty answers object when every question was skipped.
    { timestamps: true, minimize: false },
);

formResponseSchema.index({ formId: 1, userId: 1 });
// One response per person is enforced by the database, so two quick submits cannot both land.
formResponseSchema.index(
    { userId: 1, formId: 1 },
    { unique: true, partialFilterExpression: { single: true } },
);

export const FormResponse = mongoose.model<IFormResponse>("FormResponse", formResponseSchema);
