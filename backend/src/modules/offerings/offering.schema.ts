import { z } from "zod";
import { SlotType, Day } from "./CourseOffering.js";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Course offerings use the university's fixed teaching periods.  Keep the
// start and end times together so a valid start time cannot be combined with
// an end time from a different period.
export const OFFERING_TIME_RANGES = [
    { startTime: "08:15", endTime: "09:45" },
    { startTime: "10:00", endTime: "11:30" },
    { startTime: "11:45", endTime: "13:15" },
    { startTime: "13:45", endTime: "15:15" },
    { startTime: "15:45", endTime: "17:15" },
] as const;

export const CourseOfferingSlotSchema = z
    .object({
        id: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
        type: z.enum(["Lecture", "Tutorial", "Lab"]),
        groupNumber: z.string().min(1).trim(),
        day: z.enum(["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]),
        startTime: z.string().regex(timeRegex, { message: "startTime must be in HH:mm format" }),
        endTime: z.string().regex(timeRegex, { message: "endTime must be in HH:mm format" }),
        room: z.string().min(1).trim(),
        maxCapacity: z.number().int().nonnegative(),
        assignedCount: z.number().int().nonnegative().default(0),
    })
    .refine(
        ({ startTime, endTime }) =>
            OFFERING_TIME_RANGES.some(
                (range) =>
                    range.startTime === startTime && range.endTime === endTime,
            ),
        {
            message:
                "Slot time must be one of: 08:15-09:45, 10:00-11:30, 11:45-13:15, 13:45-15:15, or 15:45-17:15.",
            path: ["startTime"],
        },
    );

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
