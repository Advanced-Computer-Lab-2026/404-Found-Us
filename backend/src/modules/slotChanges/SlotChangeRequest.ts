import mongoose, { type HydratedDocument } from "mongoose";
import {
    SESSION_TYPES,
    TIME_PATTERN,
    WEEK_DAYS,
    type SessionType,
    type WeekDay,
} from "../schedules/StudentSchedule.js";

// Req 41: the statuses a slot-change request can be in.
export const SLOT_CHANGE_STATUSES = ["pending", "approved", "rejected", "withdrawn"] as const;
export type SlotChangeStatus = (typeof SLOT_CHANGE_STATUSES)[number];

export interface ISlotChangeSlot {
    groupNumber: number;
    offeringId?: mongoose.Types.ObjectId;
    offeringSlotId?: mongoose.Types.ObjectId;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: WeekDay;
    startTime: string;
    endTime: string;
    location: string;
}

// Filled in when an Advisor or Coordinator answers the request. Answering is a
// later requirement; the fields live here so Req 41 can already show them.
export interface ISlotChangeResponse {
    message?: string;
    replacementSlot?: ISlotChangeSlot;
    respondedBy?: mongoose.Types.ObjectId;
    respondedAt?: Date;
}

export interface ISlotChangeRequest {
    studentId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    scheduleId: mongoose.Types.ObjectId;
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    currentSlot: ISlotChangeSlot;
    note?: string;
    status: SlotChangeStatus;
    response?: ISlotChangeResponse;
    withdrawnAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export type SlotChangeRequestDocument = HydratedDocument<ISlotChangeRequest>;

const slotSchema = new mongoose.Schema<ISlotChangeSlot>(
    {
        groupNumber: { type: Number, required: true, min: 1 },
        offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "CourseOffering" },
        offeringSlotId: { type: mongoose.Schema.Types.ObjectId },
        lectureGroupNumber: { type: Number, min: 1 },
        tutorialNumber: { type: Number, min: 1 },
        day: { type: String, required: true, enum: WEEK_DAYS },
        startTime: { type: String, required: true, match: TIME_PATTERN },
        endTime: { type: String, required: true, match: TIME_PATTERN },
        location: { type: String, required: true, trim: true },
    },
    { _id: false },
);

const responseSchema = new mongoose.Schema<ISlotChangeResponse>(
    {
        message: { type: String, trim: true, maxlength: 1000 },
        replacementSlot: { type: slotSchema },
        respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        respondedAt: { type: Date },
    },
    { _id: false },
);

const slotChangeRequestSchema = new mongoose.Schema<ISlotChangeRequest>(
    {
        studentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        termId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        scheduleId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StudentSchedule",
            required: true,
        },
        courseCode: { type: String, required: true, trim: true },
        courseName: { type: String, required: true, trim: true },
        sessionType: { type: String, required: true, enum: SESSION_TYPES },
        currentSlot: { type: slotSchema, required: true },
        // New requests are capped at 150 in the route; 500 keeps older, longer notes valid.
        note: { type: String, trim: true, maxlength: 500 },
        status: {
            type: String,
            enum: SLOT_CHANGE_STATUSES,
            default: "pending",
            required: true,
        },
        response: { type: responseSchema },
        withdrawnAt: { type: Date },
    },
    { timestamps: true },
);

slotChangeRequestSchema.pre("validate", function () {
    const slots = [this.currentSlot, this.response?.replacementSlot].filter(
        Boolean,
    ) as ISlotChangeSlot[];
    for (const slot of slots) {
        if (this.sessionType === "lecture") {
            slot.lectureGroupNumber ??= slot.groupNumber;
        } else {
            slot.tutorialNumber ??= slot.groupNumber;
            slot.lectureGroupNumber ??= Math.floor((slot.groupNumber - 1) / 8) + 1;
        }
    }
});

slotChangeRequestSchema.index({ studentId: 1, termId: 1, status: 1 });

export const SlotChangeRequest = mongoose.model<ISlotChangeRequest>(
    "SlotChangeRequest",
    slotChangeRequestSchema,
);
