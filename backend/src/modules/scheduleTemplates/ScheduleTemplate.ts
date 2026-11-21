import mongoose, { type HydratedDocument } from "mongoose";

export interface IAllocatedSlot {
    offeringId: mongoose.Types.ObjectId;
    slotId: mongoose.Types.ObjectId;
}

export interface IStandardSchedule {
    createdAt: Date;
    updatedAt: Date;
    term: mongoose.Types.ObjectId;
    major: "CS" | "DMET";
    semester: number;
    studyGroup: string;
    tutorialNumber?: number;
    allocatedSlots: IAllocatedSlot[];
    isPublished: boolean;
    createdBy?: mongoose.Types.ObjectId;
    updatedBy?: mongoose.Types.ObjectId;
}

export type StandardScheduleDocument = HydratedDocument<IStandardSchedule>;

const allocatedSlotSchema = new mongoose.Schema<IAllocatedSlot>(
    {
        offeringId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "CourseOffering",
            required: true,
        },
        slotId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
        },
    },
    { _id: false },
);

const standardScheduleSchema = new mongoose.Schema<IStandardSchedule>(
    {
        term: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        major: {
            type: String,
            enum: ["CS", "DMET"],
            required: true,
        },
        semester: {
            type: Number,
            required: true,
            min: 1,
            max: 10,
        },
        studyGroup: {
            type: String,
            required: true,
            trim: true,
        },
        tutorialNumber: { type: Number, min: 1 },
        allocatedSlots: {
            type: [allocatedSlotSchema],
            default: [],
            validate: {
                validator: (v: IAllocatedSlot[]) => Array.isArray(v) && v.length > 0,
                message: "A standard schedule template must contain at least one allocated slot",
            },
        },
        isPublished: {
            type: Boolean,
            default: false,
        },
        // Audit (Req 123) — who created / last edited the template.
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    },
);

standardScheduleSchema.pre("validate", function () {
    if (!this.tutorialNumber && /^\d+$/.test(this.studyGroup)) {
        this.tutorialNumber = Number(this.studyGroup);
    }
});

// Ensure studyGroup is unique per term + major + semester combination
standardScheduleSchema.index({ term: 1, major: 1, semester: 1, studyGroup: 1 }, { unique: true });

export const StandardSchedule = mongoose.model<IStandardSchedule>(
    "StandardSchedule",
    standardScheduleSchema,
);
