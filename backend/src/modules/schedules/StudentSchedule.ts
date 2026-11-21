import mongoose, { type HydratedDocument } from "mongoose";

export const SCHEDULE_KINDS = ["standard", "advising"] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

// draft: incomplete work, hidden from the advising student.
// ready_for_review: advisor/coordinator marked it Ready for Student Review.
// processed: the final schedule the student keeps after review.
export const SCHEDULE_STATUSES = ["draft", "ready_for_review", "processed"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export const SESSION_TYPES = ["lecture", "tutorial", "lab"] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export const WEEK_DAYS = [
    "Saturday",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

// GUC teaching week. Empty days in this list are shown as days off.
export const TEACHING_DAYS = [
    "Saturday",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
] as const;

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface IRequiredSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    slotCount: number;
}

// Req 22: the courses the student is registered for this term, with the credit
// hours that feed "Total Registered Credit Hours". The course catalogue itself
// (prerequisites, offering season) is a separate requirement and lives elsewhere.
export interface IRegisteredCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
}

export interface IScheduleMeeting {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: number;
    /** Parent shared-lecture group. */
    lectureGroupNumber?: number;
    /** Present for tutorial and lab meetings. */
    tutorialNumber?: number;
    day: WeekDay;
    startTime: string;
    endTime: string;
    location: string;
    instructor?: string;
}

// A note the advising student sends when they send the draft back for changes.
// Kept as a list so a later round of review still shows what was asked before.
export interface IScheduleRevisionComment {
    body: string;
    createdAt: Date;
}

export interface IStudentSchedule {
    studentId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    kind: ScheduleKind;
    status: ScheduleStatus;
    // The StandardSchedule.studyGroup this student sits with. Advising schedules
    // are built per student, so they have no study group.
    studyGroup?: string;
    blockingIssues: string[];
    revisionComments: IScheduleRevisionComment[];
    registeredCourses: IRegisteredCourse[];
    requiredSessions: IRequiredSession[];
    meetings: IScheduleMeeting[];
    meetingsSourcedFromOfferings?: boolean;
    offeringDataWarnings?: string[];
}

export type StudentScheduleDocument = HydratedDocument<IStudentSchedule>;

const requiredSessionSchema = new mongoose.Schema<IRequiredSession>(
    {
        courseCode: { type: String, required: true, trim: true },
        courseName: { type: String, required: true, trim: true },
        sessionType: { type: String, required: true, enum: SESSION_TYPES },
        slotCount: { type: Number, required: true, min: 1 },
    },
    { _id: false },
);

const revisionCommentSchema = new mongoose.Schema<IScheduleRevisionComment>(
    {
        body: { type: String, required: true, trim: true, maxlength: 1000 },
        createdAt: { type: Date, required: true, default: Date.now },
    },
    { _id: false },
);

const registeredCourseSchema = new mongoose.Schema<IRegisteredCourse>(
    {
        courseCode: { type: String, required: true, trim: true },
        courseName: { type: String, required: true, trim: true },
        creditHours: { type: Number, required: true, min: 0, max: 34 },
    },
    { _id: false },
);

const meetingSchema = new mongoose.Schema<IScheduleMeeting>(
    {
        courseCode: { type: String, required: true, trim: true },
        courseName: { type: String, required: true, trim: true },
        sessionType: { type: String, required: true, enum: SESSION_TYPES },
        groupNumber: { type: Number, required: true, min: 1 },
        lectureGroupNumber: { type: Number, min: 1 },
        tutorialNumber: { type: Number, min: 1 },
        day: { type: String, required: true, enum: WEEK_DAYS },
        startTime: {
            type: String,
            required: true,
            match: TIME_PATTERN,
        },
        endTime: {
            type: String,
            required: true,
            validate: {
                validator(value: string) {
                    const startTime = (this as { startTime?: string }).startTime ?? "";
                    return TIME_PATTERN.test(value) && value > startTime;
                },
                message: "endTime must be after startTime",
            },
        },
        location: { type: String, required: true, trim: true },
        instructor: { type: String, trim: true },
    },
    { _id: false },
);

const studentScheduleSchema = new mongoose.Schema<IStudentSchedule>(
    {
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        termId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        kind: { type: String, required: true, enum: SCHEDULE_KINDS },
        status: { type: String, required: true, enum: SCHEDULE_STATUSES },
        studyGroup: { type: String, trim: true },
        blockingIssues: { type: [String], default: [] },
        revisionComments: { type: [revisionCommentSchema], default: [] },
        registeredCourses: { type: [registeredCourseSchema], default: [] },
        requiredSessions: { type: [requiredSessionSchema], default: [] },
        meetings: { type: [meetingSchema], default: [] },
        meetingsSourcedFromOfferings: { type: Boolean, default: false },
        offeringDataWarnings: { type: [String], default: [] },
    },
    { timestamps: true },
);

studentScheduleSchema.pre("validate", function () {
    for (const meeting of this.meetings) {
        if (meeting.sessionType === "lecture") {
            meeting.lectureGroupNumber ??= meeting.groupNumber;
        } else {
            meeting.tutorialNumber ??= meeting.groupNumber;
            meeting.lectureGroupNumber ??= Math.floor((meeting.groupNumber - 1) / 8) + 1;
        }
    }
});

studentScheduleSchema.index({ studentId: 1, termId: 1 }, { unique: true });

export const StudentSchedule = mongoose.model<IStudentSchedule>(
    "StudentSchedule",
    studentScheduleSchema,
);
