import mongoose, { Schema, type HydratedDocument } from "mongoose";
import { Term as TermData, TERM_SEASONS, type TermSeason } from "@404-found-us/shared/src/schemas/term.js";

export { TERM_SEASONS, type TermSeason };

/**
 * Sprint 3 (Req 129, 132, 136): when 9th- and 10th-semester students may choose
 * electives this term, and how many. Seeded per term, never edited in the app.
 * It closes before the advising deadline.
 */
export interface IElectiveSelectionWindow {
    opensAt: Date;
    closesAt: Date;
    /** Two by default: Elective I and Elective II. */
    electiveCount: number;
}

export interface ITerm extends TermData {
    electiveSelection?: IElectiveSelectionWindow;
    createdAt: Date;
    updatedAt: Date;
}

const TermSchema = new Schema<ITerm>({
    name: { type: String, required: true, trim: true },
    academicYear: {
        type: String,
        trim: true,
        match: /^\d{4}\/\d{4}$/,
    },
    season: { type: String, enum: TERM_SEASONS },
    termStart: { type: Date },
    termEnd: { type: Date },
    teachingStart: { type: Date },
    teachingEnd: { type: Date },
    advisingDeadline: { type: Date },
    swapDeadline: { type: Date },
    isActive: { type: Boolean, default: false },
    electiveSelection: {
        type: new Schema<IElectiveSelectionWindow>(
            {
                opensAt: { type: Date, required: true },
                closesAt: { type: Date, required: true },
                electiveCount: { type: Number, required: true, min: 1, default: 2 },
            },
            { _id: false },
        ),
        required: false,
    },
}, { timestamps: true });

TermSchema.index(
    { isActive: 1 },
    { unique: true, partialFilterExpression: { isActive: true } }
);
TermSchema.index({ academicYear: 1, season: 1 }, { unique: true, sparse: true });

TermSchema.pre("validate", function (this: HydratedDocument<ITerm>) {
    const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, swapDeadline } = this;
    if (!termStart || !termEnd || !teachingStart || !teachingEnd || !advisingDeadline || !swapDeadline) return;

    if (termStart >= termEnd)
        this.invalidate("termEnd", "The term end date must be after the start date.");
    if (teachingStart >= teachingEnd)
        this.invalidate("teachingEnd", "The teaching end date must be after the teaching start date.");
    if (teachingStart < termStart || teachingEnd > termEnd)
        this.invalidate("teachingStart", "The teaching period must fall within the term dates.");
    if (advisingDeadline > termEnd)
        this.invalidate("advisingDeadline", "The advising deadline cannot be after the term ends.");
    if (swapDeadline > termEnd)
        this.invalidate("swapDeadline", "The swap deadline cannot be after the term ends.");
});

TermSchema.pre("save", async function (this: HydratedDocument<ITerm>) {
    // Only one term can be active at a time.
    if (this.isActive) {
        await mongoose.model<ITerm>("AcademicTerm").updateMany(
            { _id: { $ne: this._id }, isActive: true },
            { $set: { isActive: false } }
        );
    }
});

export type AcademicTermDocument = HydratedDocument<ITerm>;
export const AcademicTerm = mongoose.model<ITerm>("AcademicTerm", TermSchema);
