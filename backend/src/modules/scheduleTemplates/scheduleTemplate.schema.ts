import { z } from "zod";
import mongoose from "mongoose";

export const StandardScheduleSchema = z.object({
    term: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
        message: "Invalid term ID",
    }),
    major: z.enum(["CS", "DMET"]),
    semester: z.number().int().min(1).max(10),
    studyGroup: z.string().min(1).trim(),
    allocatedSlots: z.array(
        z.object({
            offeringId: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
                message: "Invalid offering ID",
            }),
            slotId: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
                message: "Invalid slot ID",
            }),
        })
    ),
});

export const UpdateStandardScheduleSchema = StandardScheduleSchema.partial();

export const AssignStudentToGroupSchema = z.object({
    studentId: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
        message: "Invalid student ID",
    }),
    scheduleId: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
        message: "Invalid schedule ID",
    }),
});
