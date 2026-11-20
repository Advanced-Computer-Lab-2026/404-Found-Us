
import { z } from "zod";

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
        id: z
            .string()
            .regex(/^[0-9a-fA-F]{24}$/)
            .optional(),
        type: z.enum(["Lecture", "Tutorial", "Lab"]),
        groupNumber: z.string().min(1).trim(),
        lectureGroupNumber: z.number().int().positive().optional(),
        tutorialNumber: z.number().int().positive().optional(),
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
                (range) => range.startTime === startTime && range.endTime === endTime,
            ),
        {
            message:
                "Slot time must be one of: 08:15-09:45, 10:00-11:30, 11:45-13:15, 13:45-15:15, or 15:45-17:15.",
            path: ["startTime"],
        },
    );

export const OfferingTutorialSchema = z.object({
    id: z
        .string()
        .regex(/^[0-9a-fA-F]{24}$/)
        .optional(),
    tutorialNumber: z.number().int().positive(),
    tutorialSlots: z.array(CourseOfferingSlotSchema),
    labSlots: z.array(CourseOfferingSlotSchema),
});

export const OfferingGroupSchema = z.object({
    id: z
        .string()
        .regex(/^[0-9a-fA-F]{24}$/)
        .optional(),
    groupNumber: z.number().int().positive(),
    lectureSlots: z.array(CourseOfferingSlotSchema),
    tutorials: z.array(OfferingTutorialSchema).max(8),
});

const groupsSchema = z
    .array(OfferingGroupSchema)
    .min(1)
    .superRefine((groups, ctx) => {
        const groupNumbers = groups.map((group) => group.groupNumber);
        const tutorialNumbers = groups.flatMap((group) =>
            group.tutorials.map((tutorial) => tutorial.tutorialNumber),
        );
        if (new Set(groupNumbers).size !== groupNumbers.length) {
            ctx.addIssue({ code: "custom", message: "Group numbers must be unique." });
        }
        if (new Set(tutorialNumbers).size !== tutorialNumbers.length) {
            ctx.addIssue({ code: "custom", message: "Tutorial numbers must be unique." });
        }
        const sorted = [...tutorialNumbers].sort((a, b) => a - b);
        if (sorted.some((number, index) => number !== index + 1)) {
            ctx.addIssue({
                code: "custom",
                message: "Tutorial numbers must be sequential starting at 1.",
            });
        }
        for (const group of groups) {
            if (
                group.lectureSlots.some(
                    (slot) =>
                        slot.type !== "Lecture" || slot.lectureGroupNumber !== group.groupNumber,
                )
            ) {
                ctx.addIssue({
                    code: "custom",
                    message: `Group ${group.groupNumber} contains an invalid lecture session.`,
                });
            }
            for (const tutorial of group.tutorials) {
                const expectedGroup = Math.floor((tutorial.tutorialNumber - 1) / 8) + 1;
                if (group.groupNumber !== expectedGroup) {
                    ctx.addIssue({
                        code: "custom",
                        message: `Tutorial ${tutorial.tutorialNumber} must belong to group ${expectedGroup}.`,
                    });
                }
                if (
                    tutorial.tutorialSlots.some(
                        (slot) =>
                            slot.type !== "Tutorial" ||
                            slot.tutorialNumber !== tutorial.tutorialNumber ||
                            slot.lectureGroupNumber !== group.groupNumber,
                    ) ||
                    tutorial.labSlots.some(
                        (slot) =>
                            slot.type !== "Lab" ||
                            slot.tutorialNumber !== tutorial.tutorialNumber ||
                            slot.lectureGroupNumber !== group.groupNumber,
                    )
                ) {
                    ctx.addIssue({
                        code: "custom",
                        message: `Tutorial ${tutorial.tutorialNumber} contains an invalid session.`,
                    });
                }
            }
        }
    });

const CourseOfferingObjectSchema = z.object({
    course: z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid course ID" }),
    term: z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid term ID" }),
    assignedInstructors: z
        .array(z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid user ID" }))
        .default([]),
    eligibleGroups: z
        .array(
            z.tuple([
                z.string().min(1, "Major must not be empty"),
                z.number().int().positive("Semester must be a positive integer"),
            ]),
        )
        .default([]),
    isPublished: z.boolean().default(false),
    groups: groupsSchema.optional(),
    // Accepted temporarily so existing clients and stored test fixtures can be migrated safely.
    slots: z.array(CourseOfferingSlotSchema).min(1).optional(),
});

export const CourseOfferingSchema = CourseOfferingObjectSchema.refine(
    (offering) => Boolean(offering.groups?.length || offering.slots?.length),
    {
        message: "At least one offering group is required.",
        path: ["groups"],
    },
);

export const UpdateCourseOfferingSchema = CourseOfferingObjectSchema.partial().extend({
    slots: z.array(CourseOfferingSlotSchema).optional(),
    groups: groupsSchema.optional(),
});
