import mongoose, { type HydratedDocument } from "mongoose";

export type SlotType = "Lecture" | "Tutorial" | "Lab";

export type Day =
    | "Saturday"
    | "Sunday"
    | "Monday"
    | "Tuesday"
    | "Wednesday"
    | "Thursday";

export interface ICourseOfferingSlot {
    id: mongoose.Types.ObjectId;
    type: SlotType;
    groupNumber: string;
    day: Day;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    remainingCapacity?: number;
}

export interface ICourseOffering {
    course: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    assignedInstructors: mongoose.Types.ObjectId[];
    eligibleGroups: [string, number][];
    isPublished: boolean;
    slots: ICourseOfferingSlot[];
}

export type CourseOfferingDocument = HydratedDocument<ICourseOffering>;

const courseOfferingSlotSchema =
    new mongoose.Schema<ICourseOfferingSlot>(
        {
            id: {
                type: mongoose.Schema.Types.ObjectId,
                required: true,
                default: () => new mongoose.Types.ObjectId(),
            },

            type: {
                type: String,
                enum: ["Lecture", "Tutorial", "Lab"],
                required: true,
            },

            groupNumber: {
                type: String,
                required: true,
                trim: true,
            },

            day: {
                type: String,
                enum: [
                    "Saturday",
                    "Sunday",
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                ],
                required: true,
            },

            startTime: {
                type: String,
                required: true,
            },

            endTime: {
                type: String,
                required: true,
            },

            room: {
                type: String,
                required: true,
                trim: true,
            },

            maxCapacity: {
                type: Number,
                required: true,
                min: 0,
            },

            assignedCount: {
                type: Number,
                required: true,
                default: 0,
                min: 0,
            },
        },
        {
            _id: false,
            toJSON: { virtuals: true },
            toObject: { virtuals: true },
        },
    );

courseOfferingSlotSchema
    .virtual("remainingCapacity")
    .get(function () {
        return this.maxCapacity - this.assignedCount;
    });

const courseOfferingSchema = new mongoose.Schema<ICourseOffering>(
    {
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
        },

        term: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },

        assignedInstructors: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            default: [],
        },

        eligibleGroups: {
            type: [[mongoose.Schema.Types.Mixed]],
            default: [],
        },

        isPublished: {
            type: Boolean,
            default: false,
        },

        slots: {
            type: [courseOfferingSlotSchema],
            default: [],
        },
    },
    {
        timestamps: true,
        toJSON: {
            virtuals: true,
        },
        toObject: {
            virtuals: true,
        },
    },
);

// An offering is unique for a course within an academic term. Besides enforcing
// the domain rule, this lets the duplicate operation safely handle concurrent
// requests without creating duplicates.
courseOfferingSchema.index({ term: 1, course: 1 }, { unique: true });

export const CourseOffering = mongoose.model<ICourseOffering>(
    "CourseOffering",
    courseOfferingSchema,
);
