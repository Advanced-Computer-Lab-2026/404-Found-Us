import mongoose, { type HydratedDocument } from "mongoose";

export const ADVISING_SCHEDULE_HISTORY_ACTIONS = ["Processed", "Reopened"] as const;
export type AdvisingScheduleHistoryAction =
    (typeof ADVISING_SCHEDULE_HISTORY_ACTIONS)[number];

// Req 123: a copy of the schedule as it was when the entry was recorded, so the
// history can show past versions after the live schedule has been edited.
export interface IScheduleHistoryCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
}

export interface IScheduleHistoryMeeting {
    courseCode: string;
    courseName: string;
    sessionType: string;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
}

export interface IScheduleHistorySnapshot {
    registeredCourses: IScheduleHistoryCourse[];
    meetings: IScheduleHistoryMeeting[];
}

export interface IAdvisingScheduleHistory {
    scheduleId: mongoose.Types.ObjectId;
    studentRef: mongoose.Types.ObjectId;
    studentId: string;
    action: AdvisingScheduleHistoryAction;
    scheduleVersion: number;
    // Missing on entries recorded before Req 123.
    scheduleSnapshot?: IScheduleHistorySnapshot;
    reason?: string;
    staffFullName: string;
    staffEmail: string;
    staffRole: "Advisor" | "Coordinator";
    dateTime: Date;
}

export type AdvisingScheduleHistoryDocument =
    HydratedDocument<IAdvisingScheduleHistory>;

// The copy is deliberately not validated (no required/enum rules): a problem in
// it must never make processing or reopening a schedule fail.
const snapshotCourseSchema = new mongoose.Schema<IScheduleHistoryCourse>(
    {
        courseCode: { type: String, trim: true },
        courseName: { type: String, trim: true },
        creditHours: { type: Number },
    },
    { _id: false },
);

const snapshotMeetingSchema = new mongoose.Schema<IScheduleHistoryMeeting>(
    {
        courseCode: { type: String, trim: true },
        courseName: { type: String, trim: true },
        sessionType: { type: String },
        groupNumber: { type: Number },
        day: { type: String },
        startTime: { type: String },
        endTime: { type: String },
        location: { type: String, trim: true },
    },
    { _id: false },
);

const scheduleSnapshotSchema = new mongoose.Schema<IScheduleHistorySnapshot>(
    {
        registeredCourses: { type: [snapshotCourseSchema], default: [] },
        meetings: { type: [snapshotMeetingSchema], default: [] },
    },
    { _id: false },
);

const advisingScheduleHistorySchema =
    new mongoose.Schema<IAdvisingScheduleHistory>(
        {
            scheduleId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "AdvisingSchedule",
                required: true,
                index: true,
            },
            studentRef: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
                required: true,
            },
            studentId: { type: String, required: true, trim: true },
            action: {
                type: String,
                enum: ADVISING_SCHEDULE_HISTORY_ACTIONS,
                required: true,
            },
            scheduleVersion: { type: Number, required: true, min: 1 },
            scheduleSnapshot: { type: scheduleSnapshotSchema },
            reason: { type: String, trim: true, maxlength: 1000 },
            staffFullName: { type: String, required: true, trim: true },
            staffEmail: { type: String, required: true, trim: true, lowercase: true },
            staffRole: {
                type: String,
                enum: ["Advisor", "Coordinator"],
                required: true,
            },
            dateTime: { type: Date, required: true },
        },
        { timestamps: true },
    );

advisingScheduleHistorySchema.index({
    studentId: 1,
    dateTime: -1,
    _id: -1,
});

export const AdvisingScheduleHistory =
    mongoose.model<IAdvisingScheduleHistory>(
        "AdvisingScheduleHistory",
        advisingScheduleHistorySchema,
    );
