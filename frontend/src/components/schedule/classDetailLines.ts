import { groupText } from "./scheduleWeek.ts";

export interface ClassDetailsMeeting {
    /** Empty while the group is still to be chosen. */
    groupNumber: string | number;
    /** null when nobody is assigned; missing when the screen does not know. */
    instructor?: string | null;
}

/** What a class on a timetable leaves out, one item per line. */
export function classDetailLines(meeting: ClassDetailsMeeting): string[] {
    const instructor = meeting.instructor === null ? "Instructor not assigned" : meeting.instructor;
    return [
        instructor ?? "",
        meeting.groupNumber === "" ? "" : groupText(meeting.groupNumber),
    ].filter(Boolean);
}
