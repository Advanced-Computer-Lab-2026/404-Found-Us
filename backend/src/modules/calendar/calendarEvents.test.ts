import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import type { IScheduleMeeting } from "../schedules/StudentSchedule.js";
import {
    buildDesiredEvents,
    externalEventId,
    firstDateOnWeekday,
    recurrenceUntil,
    scheduleHash,
    universityDate,
} from "./calendarEvents.js";

const termId = new mongoose.Types.ObjectId();

const lecture: IScheduleMeeting = {
    courseCode: "CSEN 301",
    courseName: "Data Structures",
    sessionType: "lecture",
    groupNumber: 1,
    day: "Sunday",
    startTime: "08:15",
    endTime: "09:45",
    location: "H1",
    instructor: "Dr. Nada Sharaf",
};

function build(meetings: IScheduleMeeting[], teachingEnd = "2026-12-31T00:00:00Z") {
    return buildDesiredEvents({
        termId,
        teachingStart: new Date("2026-10-01T00:00:00Z"),
        teachingEnd: new Date(teachingEnd),
        meetings,
    });
}

describe("calendar event mapping", () => {
    it("reads calendar days in university time, not UTC", () => {
        // 22:30 UTC on 30 Sep is already 1 Oct in Cairo.
        expect(universityDate(new Date("2026-09-30T22:30:00Z"))).toBe("2026-10-01");
    });

    it("finds the first date on a weekday, including the start date itself", () => {
        expect(firstDateOnWeekday("2026-10-01", "Thursday")).toBe("2026-10-01");
        expect(firstDateOnWeekday("2026-10-01", "Sunday")).toBe("2026-10-04");
        expect(firstDateOnWeekday("2026-10-01", "Wednesday")).toBe("2026-10-07");
    });

    it("ends the recurrence at the end of the last teaching day in Cairo, in UTC", () => {
        // Winter: UTC+2.
        expect(recurrenceUntil(new Date("2026-12-31T00:00:00Z"))).toBe("20261231T215959Z");
        // Summer: UTC+3, so daylight saving is respected.
        expect(recurrenceUntil(new Date("2026-07-15T00:00:00Z"))).toBe("20260715T205959Z");
    });

    it("keeps wall-clock times with a timezone, so they survive daylight saving", () => {
        const [event] = build([lecture]);
        expect(event!.payload).toMatchObject({
            startLocal: "2026-10-04T08:15:00",
            endLocal: "2026-10-04T09:45:00",
            timeZone: "Africa/Cairo",
        });
        expect(event!.payload.startLocal).not.toMatch(/Z|[+-]\d\d:\d\d$/);
    });

    it("skips a session whose weekday never falls in the teaching period", () => {
        expect(build([lecture], "2026-10-02T00:00:00Z")).toEqual([]);
    });

    it("merges identical meetings into one event", () => {
        expect(build([lecture, { ...lecture }])).toHaveLength(1);
    });

    it("treats a new time as a different session but a new room as the same one", () => {
        const [original] = build([lecture]);
        const [moved] = build([{ ...lecture, startTime: "10:00", endTime: "11:30" }]);
        const [newRoom] = build([{ ...lecture, location: "H9" }]);

        expect(moved!.meetingKey).not.toBe(original!.meetingKey);
        expect(newRoom!.meetingKey).toBe(original!.meetingKey);
        expect(newRoom!.contentHash).not.toBe(original!.contentHash);
    });

    it("fingerprints a schedule regardless of session order", () => {
        const tutorial: IScheduleMeeting = { ...lecture, sessionType: "tutorial", day: "Monday" };
        expect(scheduleHash(build([lecture, tutorial]))).toBe(
            scheduleHash(build([tutorial, lecture])),
        );
        expect(scheduleHash(build([lecture]))).not.toBe(scheduleHash(build([tutorial])));
    });

    it("gives a session a stable event id that Google accepts", () => {
        const connectionId = new mongoose.Types.ObjectId();
        const id = externalEventId(connectionId, "key");

        expect(externalEventId(connectionId, "key")).toBe(id);
        expect(externalEventId(new mongoose.Types.ObjectId(), "key")).not.toBe(id);
        // Base32hex: lowercase a-v and digits, 5 to 1024 characters.
        expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
    });
});
