import mongoose, { type HydratedDocument } from "mongoose";

export const RECORD_STATUSES = [
    "completed",
    "current",
    "failed",
    "unattended",
] as const;
export type RecordStatus = (typeof RECORD_STATUSES)[number];

// Req 118: the student's standing for the semester a record belongs to. Every
// record of a finished semester carries the same value; records of the current
// semester have none yet.
export const RECORD_STANDINGS = ["good", "probation"] as const;
export type RecordStanding = (typeof RECORD_STANDINGS)[number];

export interface IAcademicRecord {
    student: mongoose.Types.ObjectId;
    course: mongoose.Types.ObjectId;
    term: mongoose.Types.ObjectId;
    grade?: string; // letter mark or flag, e.g. "A+", "B", "F", "IP"
    status: RecordStatus;
    standing?: RecordStanding;
}

export type AcademicRecordDocument = HydratedDocument<IAcademicRecord>;

const academicRecordSchema = new mongoose.Schema<IAcademicRecord>(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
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
        grade: { type: String, trim: true },
        status: { type: String, required: true, enum: RECORD_STATUSES },
        standing: { type: String, enum: RECORD_STANDINGS },
    },
    { timestamps: true },
);

// One record per student, course and term
academicRecordSchema.index(
    { student: 1, course: 1, term: 1 },
    { unique: true },
);
academicRecordSchema.index({ student: 1, status: 1 });

export const AcademicRecord = mongoose.model<IAcademicRecord>(
    "AcademicRecord",
    academicRecordSchema,
);