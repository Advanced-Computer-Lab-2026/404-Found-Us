
import mongoose, { Schema, type HydratedDocument } from "mongoose";
import type { Course as CourseData } from "@404-found-us/shared/src/schemas/course.js";

export type { CourseData };
export type { OfferingSeason } from "@404-found-us/shared/src/schemas/course.js";
export interface ICourse extends CourseData {
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
    createdAt: Date;
    updatedAt: Date;
}

export type CourseDocument = HydratedDocument<ICourse>;

const courseSchema = new Schema<ICourse>(
    {
        courseCode: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        courseName: {
            type: String,
            required: true,
            trim: true,
        },
        creditHours: {
            type: Number,
            required: true,
            min: 0,
        },
        lectureHours: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },
        tutorialHours: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },
        labHours: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },
        courseType: {
            type: String,
            required: true,
            enum: ["core", "elective", "huma", "project"],
        },
        faculty: {
            type: String,
            required: true,
            trim: true,
        },
        recommendedSemester: {
            type: Number,
            required: true,
            min: 1,
            max: 10,
        },
        offeringSeason: {
            type: String,
            required: true,
            enum: ["Winter", "Spring", "Summer"],
        },
        prerequisites: {
            type: [String],
            default: [],
        },
    },
    { timestamps: true }
);

export const Course = mongoose.model<ICourse>("Course", courseSchema);
