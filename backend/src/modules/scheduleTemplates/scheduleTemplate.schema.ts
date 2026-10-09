import { z } from "zod";
import mongoose from "mongoose";

const objectId = (label: string) =>
    z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
        message: `Invalid ${label} ID`,
    });

export const StandardScheduleSchema = z.object({
    term: objectId("term"),
    major: z.enum(["CS", "DMET"]),
    semester: z.number().int().min(1).max(10),
    studyGroup: z.string().min(1).trim(),
    allocatedSlots: z.array(
        z.object({
            offeringId: objectId("offering"),
            slotId: objectId("slot"),
        }),
    ),
});

export const UpdateStandardScheduleSchema = StandardScheduleSchema.partial();

export const ScheduleIdParamSchema = z.object({ id: objectId("schedule") });

// studentId is now the UNIVERSITY student id (e.g. "58-1234"), not the Mongo _id
export const AssignStudentToGroupSchema = z.object({
    studentId: z.string().trim().min(1, "Student ID is required"),
    scheduleId: objectId("schedule"),
});