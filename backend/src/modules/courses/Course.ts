
import mongoose, { Schema, type HydratedDocument } from "mongoose";
import type { Course as CourseData } from "@404-found-us/shared/src/schemas/course.js";

export type { CourseData };
export type { OfferingSeason } from "@404-found-us/shared/src/schemas/course.js";

/**
 * Sprint 3, elective selection (Req 132-135): what an elective is like, seeded
 * with the course and never edited in the app. The values match the answer
 * options of the elective survey.
 */
export const ELECTIVE_TOPIC_AREAS = [
    "Artificial Intelligence",
    "Security",
    "Computer Graphics & Games",
    "Networks & Distributed Systems",
    "Media & Audio-Video Processing",
    "Data & Databases",
    "Software Engineering",
    "Embedded Systems",
] as const;
export const ELECTIVE_TEACHING_STYLES = [
    "project-based",
    "theory-based",
    "lab-based",
    "research-based",
] as const;
export const ELECTIVE_ASSESSMENT_STYLES = ["exams", "projects", "assignments", "mixed"] as const;
export const ELECTIVE_WORKLOADS = ["Light", "Medium", "Heavy"] as const;

export interface IElectiveAttributes {
    topicArea: (typeof ELECTIVE_TOPIC_AREAS)[number];
    teachingStyle: (typeof ELECTIVE_TEACHING_STYLES)[number];
    assessmentStyle: (typeof ELECTIVE_ASSESSMENT_STYLES)[number];
    workload: (typeof ELECTIVE_WORKLOADS)[number];
    /** Foundation courses whose grades show how ready a student is (Req 133). */
    relatedCourses: string[];
}

export interface ICourse extends CourseData {
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
    /** A short description, shown for electives (Req 132, 135). */
    description?: string;
    /** Only on electives a student can choose; the curriculum placeholders have none. */
    electiveAttributes?: IElectiveAttributes;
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
        description: { type: String, trim: true },
        electiveAttributes: {
            type: new Schema<IElectiveAttributes>(
                {
                    topicArea: { type: String, enum: ELECTIVE_TOPIC_AREAS, required: true },
                    teachingStyle: { type: String, enum: ELECTIVE_TEACHING_STYLES, required: true },
                    assessmentStyle: {
                        type: String,
                        enum: ELECTIVE_ASSESSMENT_STYLES,
                        required: true,
                    },
                    workload: { type: String, enum: ELECTIVE_WORKLOADS, required: true },
                    relatedCourses: { type: [String], default: [] },
                },
                { _id: false },
            ),
            required: false,
        },
    },
    { timestamps: true }
);

export const Course = mongoose.model<ICourse>("Course", courseSchema);
