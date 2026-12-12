import mongoose, { type HydratedDocument } from "mongoose";

export const SURVEY_QUESTION_TYPES = ["single", "multiple", "rating", "ranking"] as const;
export type SurveyQuestionType = (typeof SURVEY_QUESTION_TYPES)[number];

export interface ISurveyOption {
    value: string;
    label: string;
    /**
     * The elective attributes this answer points to, as "kind:value", e.g.
     * "teaching:project-based", "topic:AI", "assessment:projects", "workload:light".
     */
    attributes: string[];
}

/**
 * Req 130: one question of the elective-preference survey. The questions are
 * seeded in the database; there is no screen for editing them.
 */
export interface IElectiveSurveyQuestion {
    key: string;
    order: number;
    text: string;
    type: SurveyQuestionType;
    required: boolean;
    /** For "multiple": the most options a student may pick. */
    maxChoices?: number;
    /** Opens a recommendation reason, e.g. "Fits how you like to learn". */
    reasonLabel: string;
    options: ISurveyOption[];
    isActive: boolean;
}

export type ElectiveSurveyQuestionDocument = HydratedDocument<IElectiveSurveyQuestion>;

const optionSchema = new mongoose.Schema<ISurveyOption>(
    {
        value: { type: String, required: true, trim: true },
        label: { type: String, required: true, trim: true },
        attributes: { type: [String], default: [] },
    },
    { _id: false },
);

const electiveSurveyQuestionSchema = new mongoose.Schema<IElectiveSurveyQuestion>(
    {
        key: { type: String, required: true, unique: true, trim: true },
        order: { type: Number, required: true },
        text: { type: String, required: true, trim: true },
        type: { type: String, enum: SURVEY_QUESTION_TYPES, required: true },
        required: { type: Boolean, default: false },
        maxChoices: { type: Number, min: 1 },
        reasonLabel: { type: String, default: "Matches your answer", trim: true },
        options: {
            type: [optionSchema],
            validate: {
                validator: (options: ISurveyOption[]) =>
                    options.length > 0 &&
                    new Set(options.map((option) => option.value)).size === options.length,
                message: "A question needs at least one option, and option values must be unique.",
            },
        },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true },
);

export const ElectiveSurveyQuestion = mongoose.model<IElectiveSurveyQuestion>(
    "ElectiveSurveyQuestion",
    electiveSurveyQuestionSchema,
);
