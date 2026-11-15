import { createHash } from "node:crypto";
import type { Types } from "mongoose";
import type { IScheduleMeeting, SessionType, WeekDay } from "../schedules/StudentSchedule.js";
import { UNIVERSITY_TIME_ZONE, endOfDeadlineDay } from "../terms/term.utils.js";
import type { CalendarEventPayload } from "./providers/types.js";

const SESSION_LABELS: Record<SessionType, string> = {
    lecture: "Lecture",
    tutorial: "Tutorial",
    lab: "Lab",
};

/** An event a sync should make sure exists, with its stable identity. */
export interface DesiredEvent {
    meetingKey: string;
    contentHash: string;
    payload: CalendarEventPayload;
}

function sha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}

/** The calendar day in university time as YYYY-MM-DD, whatever the server's timezone. */
export function universityDate(instant: Date): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: UNIVERSITY_TIME_ZONE }).format(instant);
}

/** The first date on or after `fromDate` that falls on `day`. */
export function firstDateOnWeekday(fromDate: string, day: WeekDay): string {
    const date = new Date(`${fromDate}T00:00:00Z`);
    // Calendar weekdays use the JavaScript UTC numbering, independent of display order.
    const utcWeekdays: readonly WeekDay[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const offset = (utcWeekdays.indexOf(day) - date.getUTCDay() + 7) % 7;
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
}

/**
 * RRULE's UNTIL has to be in UTC when the event carries a timezone. It is the
 * end of the last teaching day in university time, so that day's sessions count.
 */
export function recurrenceUntil(teachingEnd: Date): string {
    return endOfDeadlineDay(teachingEnd)
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z");
}

export function meetingKey(termId: Types.ObjectId, meeting: IScheduleMeeting): string {
    return [
        termId.toString(),
        meeting.courseCode,
        meeting.sessionType,
        meeting.groupNumber,
        meeting.day,
        meeting.startTime,
    ].join("|");
}

function describe(meeting: IScheduleMeeting): string {
    const lines = [
        `Course: ${meeting.courseCode} - ${meeting.courseName}`,
        `Type: ${SESSION_LABELS[meeting.sessionType]}`,
        `Time: ${meeting.day}, ${meeting.startTime} - ${meeting.endTime} (${UNIVERSITY_TIME_ZONE})`,
        `Room: ${meeting.location}`,
    ];
    if (meeting.instructor) lines.push(`Instructor: ${meeting.instructor}`);
    return lines.join("\n");
}

/**
 * Maps a processed schedule to one weekly recurring event per session, covering
 * the teaching period. Times are local wall-clock values tagged with the
 * university timezone, so the provider keeps them right across daylight saving.
 * A session whose weekday never occurs in the teaching period produces no event.
 */
export function buildDesiredEvents(input: {
    termId: Types.ObjectId;
    teachingStart: Date;
    teachingEnd: Date;
    meetings: readonly IScheduleMeeting[];
}): DesiredEvent[] {
    const { termId, teachingStart, teachingEnd, meetings } = input;
    const periodStart = universityDate(teachingStart);
    const periodEnd = universityDate(teachingEnd);
    const until = recurrenceUntil(teachingEnd);

    const events = new Map<string, DesiredEvent>();
    for (const meeting of meetings) {
        const firstDate = firstDateOnWeekday(periodStart, meeting.day);
        if (firstDate > periodEnd) continue;

        const key = meetingKey(termId, meeting);
        const payload: CalendarEventPayload = {
            summary: `${meeting.courseCode} ${SESSION_LABELS[meeting.sessionType]} - ${meeting.courseName}`,
            description: describe(meeting),
            location: meeting.location,
            startLocal: `${firstDate}T${meeting.startTime}:00`,
            endLocal: `${firstDate}T${meeting.endTime}:00`,
            timeZone: UNIVERSITY_TIME_ZONE,
            recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
        };

        events.set(key, {
            meetingKey: key,
            contentHash: sha256(JSON.stringify(payload)),
            payload,
        });
    }

    return [...events.values()];
}

/** Fingerprint of the whole schedule, independent of the order of its sessions. */
export function scheduleHash(events: readonly DesiredEvent[]): string {
    return sha256(
        events
            .map((event) => `${event.meetingKey}=${event.contentHash}`)
            .sort()
            .join("\n"),
    );
}

/**
 * The same session always gets the same event id on a connection. If a sync dies
 * after the provider created an event but before we recorded it, the next sync
 * reuses the id instead of creating a duplicate. Hex is valid base32hex.
 */
export function externalEventId(connectionId: Types.ObjectId, key: string): string {
    return sha256(`${connectionId.toString()}:${key}`);
}
