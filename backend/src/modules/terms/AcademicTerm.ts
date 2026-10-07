import mongoose, { type HydratedDocument } from "mongoose";

// Req 31 needs a current term so a student has one current weekly schedule.
// Term registration dates belong to Req 17 and are not stored here.
export const TERM_SEASONS = ["Winter", "Spring", "Summer", "First Makeup", "Second Makeup"] as const;
export type TermSeason = (typeof TERM_SEASONS)[number];

export interface IAcademicTerm {
    name: string;
    academicYear: string;
    season: TermSeason;
    isCurrent: boolean;
    // Req 57: last moment advising students can submit scheduling preferences
    advisingDeadline?: Date;
}

export type AcademicTermDocument = HydratedDocument<IAcademicTerm>;

const academicTermSchema = new mongoose.Schema<IAcademicTerm>(
    {
        name: { type: String, required: true, trim: true },
        academicYear: {
            type: String,
            required: true,
            trim: true,
            match: /^\d{4}\/\d{4}$/,
        },
        season: { type: String, required: true, enum: TERM_SEASONS },
        isCurrent: { type: Boolean, required: true, default: false },
        advisingDeadline: { type: Date },
    },
    { timestamps: true },
);

academicTermSchema.index(
    { isCurrent: 1 },
    { unique: true, partialFilterExpression: { isCurrent: true } },
);
academicTermSchema.index({ academicYear: 1, season: 1 }, { unique: true });

export const AcademicTerm = mongoose.model<IAcademicTerm>("AcademicTerm", academicTermSchema);
