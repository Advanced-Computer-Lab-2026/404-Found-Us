import mongoose, { type HydratedDocument } from "mongoose";

/**
 * Req 129-136: when 9th- and 10th-semester students may choose their electives
 * in a term, and how many they choose. Seeded in the database; there is no
 * screen for editing it.
 */
export interface IElectiveWindow {
    term: mongoose.Types.ObjectId;
    opensAt: Date;
    closesAt: Date;
    electivesRequired: number;
}

export type ElectiveWindowDocument = HydratedDocument<IElectiveWindow>;

const electiveWindowSchema = new mongoose.Schema<IElectiveWindow>(
    {
        term: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
            unique: true,
        },
        opensAt: { type: Date, required: true },
        closesAt: { type: Date, required: true },
        electivesRequired: { type: Number, required: true, min: 1, default: 2 },
    },
    { timestamps: true },
);

electiveWindowSchema.pre("validate", function (this: ElectiveWindowDocument) {
    if (this.opensAt && this.closesAt && this.opensAt >= this.closesAt) {
        this.invalidate("closesAt", "The elective window must close after it opens.");
    }
});

export const ElectiveWindow = mongoose.model<IElectiveWindow>(
    "ElectiveWindow",
    electiveWindowSchema,
);
