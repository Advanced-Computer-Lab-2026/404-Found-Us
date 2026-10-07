import mongoose, { type HydratedDocument } from "mongoose";

export const COURSE_TYPES = ["core", "elective", "huma", "project"] as const;
export type CourseType = (typeof COURSE_TYPES)[number];

export const OFFERING_SEASONS = ["Winter", "Spring", "Summer"] as const;
export type OfferingSeason = (typeof OFFERING_SEASONS)[number];

export interface ICourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    courseType: CourseType;
    faculty: string;
    recommendedSemester: number;
    offeringSeason: OfferingSeason;
    prerequisites: string[]; // courseCode values of the prerequisite courses
}

export type CourseDocument = HydratedDocument<ICourse>;

const courseSchema = new mongoose.Schema<ICourse>(
    {
        courseCode: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        courseName: { type: String, required: true, trim: true },
        creditHours: { type: Number, required: true, min: 0 },
        courseType: { type: String, required: true, enum: COURSE_TYPES },
        faculty: { type: String, required: true, trim: true },
        recommendedSemester: {
            type: Number,
            required: true,
            min: 1,
            max: 10,
        },
        offeringSeason: {
            type: String,
            required: true,
            enum: OFFERING_SEASONS,
        },
        prerequisites: { type: [String], default: [] },
    },
    { timestamps: true },
);

export const Course = mongoose.model<ICourse>("Course", courseSchema);