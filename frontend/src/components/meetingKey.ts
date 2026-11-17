import type { ScheduleMeeting } from "../api/schedules.ts";

/** Identifies one class on a schedule the same way slot-change requests do. */
export function meetingKey(
    meeting: Pick<ScheduleMeeting, "courseCode" | "sessionType" | "day" | "startTime">,
): string {
    return `${meeting.courseCode}|${meeting.sessionType}|${meeting.day}|${meeting.startTime}`;
}
