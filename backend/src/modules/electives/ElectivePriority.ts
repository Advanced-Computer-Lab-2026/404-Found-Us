import mongoose, { type HydratedDocument } from "mongoose";

/**
 * Req 133: an elective offering the faculty wants filled (low enrollment or a
 * large capacity), and how many students it aims for. Seeded in the database.
 * Offerings below PRIORITY_FILL_RATE count as priority too, flagged or not.
 */
export interface IElectivePriority {
    offering: mongoose.Types.ObjectId;
    isPriority: boolean;
    targetEnrollment: number;
}

export type ElectivePriorityDocument = HydratedDocument<IElectivePriority>;

const electivePrioritySchema = new mongoose.Schema<IElectivePriority>(
    {
        offering: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "CourseOffering",
            required: true,
            unique: true,
        },
        isPriority: { type: Boolean, required: true, default: false },
        targetEnrollment: { type: Number, required: true, min: 0, default: 0 },
    },
    { timestamps: true },
);

export const ElectivePriority = mongoose.model<IElectivePriority>(
    "ElectivePriority",
    electivePrioritySchema,
);
