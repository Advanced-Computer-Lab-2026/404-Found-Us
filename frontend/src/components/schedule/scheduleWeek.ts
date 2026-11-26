import type { ScheduleWeekDay } from "../../api/schedules.ts";
import { ADVISING_SCHEDULE_SLOTS } from "../advisingScheduleSlots.ts";

/** The GUC teaching week, in the order every timetable shows it. */
export const TEACHING_DAYS = [
    "Saturday",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
] as const;

/** What people call the teaching slots. */
export const SLOT_ORDINALS = ["1st", "2nd", "3rd", "4th", "5th"] as const;

/**
 * The week a timetable shows for these meetings: Saturday to Thursday, plus
 * Friday only when something is scheduled on it. A day without meetings is off.
 */
export function weekOf(meetings: readonly { day: string }[]): ScheduleWeekDay[] {
    const busy = new Set(meetings.map((meeting) => meeting.day));
    const days: string[] = [...TEACHING_DAYS];
    if (busy.has("Friday")) days.push("Friday");
    return days.map((day) => ({ day, isDayOff: !busy.has(day) }));
}

function minutes(value: string): number {
    const [hours, mins] = value.split(":").map(Number);
    return hours * 60 + mins;
}

/**
 * The teaching slot row a start time belongs to. A time between two slots goes
 * to the next one, and a time after the last slot to the last one.
 */
export function slotIndexOf(startTime: string): number {
    const start = minutes(startTime);
    const index = ADVISING_SCHEDULE_SLOTS.findIndex((slot) => start < minutes(slot.endTime));
    return index === -1 ? ADVISING_SCHEDULE_SLOTS.length - 1 : index;
}

/** "G12" for a number, "T12" as it is, "Shared" for a session every group attends. */
export function formatGroup(groupNumber: string | number): string {
    const group = String(groupNumber);
    if (group.toLowerCase() === "shared") return "Shared";
    return /^\d/.test(group) ? `G${group}` : group;
}

/** A group as a sentence names it: "Group 12", "Group T3". */
export function groupText(groupNumber: string | number): string {
    const group = formatGroup(groupNumber);
    return group === "Shared" ? "All groups" : `Group ${group.replace(/^G(?=\d)/, "")}`;
}
