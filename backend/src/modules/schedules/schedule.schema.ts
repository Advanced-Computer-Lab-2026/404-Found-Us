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
