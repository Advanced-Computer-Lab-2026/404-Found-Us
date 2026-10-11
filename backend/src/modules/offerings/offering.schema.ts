import { z } from "zod";
import { SlotType, Day } from "./CourseOffering.js";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const CourseOfferingSlotSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
    type: z.enum(["Lecture", "Tutorial", "Lab"]),
    groupNumber: z.string().min(1).trim(),
    day: z.enum(["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]),
    startTime: z.string().regex(timeRegex, { message: "startTime must be in HH:mm format" }),
    endTime: z.string().regex(timeRegex, { message: "endTime must be in HH:mm format" }),
    room: z.string().min(1).trim(),
    maxCapacity: z.number().int().nonnegative(),
    assignedCount: z.number().int().nonnegative().default(0),
});

export const CourseOfferingSchema = z.object({
    course: z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid course ID" }),
    term: z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid term ID" }),
    assignedInstructors: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid user ID" })).default([]),
    eligibleGroups: z.array(
        z.tuple([
            z.string().min(1, "Major must not be empty"),
            z.number().int().positive("Semester must be a positive integer"),
        ])
    ).default([]),
    isPublished: z.boolean().default(false),
    slots: z.array(CourseOfferingSlotSchema).min(1),
});

export const UpdateCourseOfferingSchema = CourseOfferingSchema.partial().extend({
    slots: z.array(CourseOfferingSlotSchema).optional(),
});
