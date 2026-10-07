import mongoose, { Schema, type HydratedDocument } from "mongoose";
import type { Term as TermData } from "@404-found-us/shared/src/schemas/term.js";

export interface ITerm extends TermData {
    createdAt: Date;
    updatedAt: Date;
}

const TermSchema = new Schema<ITerm>({
    name: { type: String, required: true, trim: true },
    termStart: { type: Date, required: true },
    termEnd: { type: Date, required: true },
    teachingStart: { type: Date, required: true },
    teachingEnd: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true },
    swapDeadline: { type: Date, required: true },
    isActive: { type: Boolean, default: false },
}, { timestamps: true });

TermSchema.index(
    { isActive: 1 },
    { unique: true, partialFilterExpression: { isActive: true } }
);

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
    if (this.isActive) {
        await mongoose.model<ITerm>("AcademicTerm").updateMany(
            { _id: { $ne: this._id }, isActive: true },
            { $set: { isActive: false } }
        );
    }
});

export const Term = mongoose.model<ITerm>("AcademicTerm", TermSchema);
