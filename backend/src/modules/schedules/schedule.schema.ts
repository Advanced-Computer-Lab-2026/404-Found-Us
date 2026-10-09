import { z } from "zod";
import { SESSION_TYPES, TIME_PATTERN, WEEK_DAYS } from "./StudentSchedule.js";

const timeSchema = z.string().regex(TIME_PATTERN, "Use a 24-hour time such as 10:00");

export const studentIdParamsSchema = z.object({
    studentId: z.string().min(1),
});

export const meetingParamsSchema = z.object({
    studentId: z.string().min(1),
    meetingIndex: z.coerce.number().int().min(0),
});

const slotFields = {
    day: z.enum(WEEK_DAYS),
    startTime: timeSchema,
    endTime: timeSchema,
    location: z.string().trim().min(1).max(80),
};

function afterStart<T extends { startTime: string; endTime: string }>(
    value: T,
    ctx: z.RefinementCtx,
) {
    if (value.endTime <= value.startTime) {
        ctx.addIssue({
            code: "custom",
            path: ["endTime"],
            message: "endTime must be after startTime",
        });
    }
}

export const updateMeetingBodySchema = z.object(slotFields).superRefine(afterStart);

export const changeRequestBodySchema = z.object({
    comment: z.string().trim().min(1, "Describe the change you need").max(1000),
});

export const addMeetingBodySchema = z
    .object({
        courseCode: z.string().trim().min(1),
        sessionType: z.enum(SESSION_TYPES),
        groupNumber: z.number().int().min(1).optional(),
        ...slotFields,
    })
    .superRefine(afterStart);

// Req 57: scheduling preferences an advising student submits before the deadline
export const PREFERENCE_CATEGORIES = [
    "preferredDays",
    "avoidedDays",
    "preferredTimeRanges",
    "avoidedTimeRanges",
    "preferredGroups",
    "desiredDaysOff",
] as const;
export type PreferenceCategory = (typeof PREFERENCE_CATEGORIES)[number];

const TIME_RANGE_PATTERN = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/;

function noRepeats<T>(values: T[]): boolean {
    return new Set(values).size === values.length;
}

const daysSchema = z
    .array(z.enum(WEEK_DAYS))
    .max(WEEK_DAYS.length)
    .refine(noRepeats, "Each day can be listed once")
    .default([]);

const timeRangesSchema = z
    .array(
        z
            .string()
            .trim()
            .refine((value) => {
                const match = TIME_RANGE_PATTERN.exec(value);
                return (
                    match !== null &&
                    TIME_PATTERN.test(match[1]!) &&
                    TIME_PATTERN.test(match[2]!) &&
                    match[1]! < match[2]!
                );
            }, "Use a range such as 10:00-11:30 where the end is after the start"),
    )
    .max(10)
    .refine(noRepeats, "Each time range can be listed once")
    .default([]);

export const preferencesBodySchema = z
    .object({
        preferredDays: daysSchema,
        avoidedDays: daysSchema,
        preferredTimeRanges: timeRangesSchema,
        avoidedTimeRanges: timeRangesSchema,
        preferredGroups: z
            .array(z.string().trim().min(1).max(30))
            .max(10)
            .refine(noRepeats, "Each group can be listed once")
            .default([]),
        desiredDaysOff: daysSchema,
        priorityOrder: z
            .array(z.enum(PREFERENCE_CATEGORIES))
            .refine(noRepeats, "Each preference can be ranked once")
            .default([]),
        notes: z.string().trim().max(500).default(""),
    })
    .superRefine((value, ctx) => {
        // Only filled-in preferences can be ranked
        value.priorityOrder.forEach((category, index) => {
            if (value[category].length === 0) {
                ctx.addIssue({
                    code: "custom",
                    path: ["priorityOrder", index],
                    message: `${category} is ranked but has no values`,
                });
            }
        });

        const conflicts: [PreferenceCategory, PreferenceCategory][] = [
            ["preferredDays", "avoidedDays"],
            ["preferredDays", "desiredDaysOff"],
            ["preferredTimeRanges", "avoidedTimeRanges"],
        ];

        for (const [wanted, unwanted] of conflicts) {
            const overlap = value[wanted].filter((item) =>
                (value[unwanted] as string[]).includes(item),
            );

            if (overlap.length > 0) {
                ctx.addIssue({
                    code: "custom",
                    path: [unwanted],
                    message: `${overlap.join(", ")} cannot be in both ${wanted} and ${unwanted}`,
                });
            }
        }
    });

export type PreferencesBody = z.infer<typeof preferencesBodySchema>;
