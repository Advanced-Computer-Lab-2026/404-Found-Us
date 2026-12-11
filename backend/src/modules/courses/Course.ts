import mongoose, { Schema, type HydratedDocument } from "mongoose";
import type { Course as CourseData } from "@404-found-us/shared/src/schemas/course.js";

export type { CourseData };
export type { OfferingSeason } from "@404-found-us/shared/src/schemas/course.js";
export const TEACHING_STYLES = [
    "project-based",
    "lab-based",
    "theory-based",
    "research-based",
] as const;
export const ASSESSMENT_STYLES = ["exams", "projects", "assignments", "mixed"] as const;
export const WORKLOADS = ["light", "medium", "heavy"] as const;

/**
 * Req 132-135: what an elective is like, used to recommend it. Seeded in the
 * database with the course; there is no screen for editing it.
 */
export interface IElectiveProfile {
    description: string;
    topicAreas: string[];
    teachingStyle: (typeof TEACHING_STYLES)[number];
    assessmentStyle: (typeof ASSESSMENT_STYLES)[number];
    workload: (typeof WORKLOADS)[number];
    /** Courses whose grades say how ready a student is, besides the prerequisites. */
    relatedCourses: string[];
}

export interface ICourse extends CourseData {
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
    electiveProfile?: IElectiveProfile;
    createdAt: Date;
    updatedAt: Date;
}

const electiveProfileSchema = new Schema<IElectiveProfile>(
    {
        description: { type: String, default: "", trim: true },
        topicAreas: { type: [String], default: [] },
        teachingStyle: { type: String, enum: TEACHING_STYLES, required: true },
        assessmentStyle: { type: String, enum: ASSESSMENT_STYLES, required: true },
        workload: { type: String, enum: WORKLOADS, required: true },
        relatedCourses: { type: [String], default: [] },
    },
    { _id: false },
);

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
        electiveProfile: { type: electiveProfileSchema, required: false },
    },
    { timestamps: true },
);

export const Course = mongoose.model<ICourse>("Course", courseSchema);
