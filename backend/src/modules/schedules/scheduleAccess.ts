import type { UserRole } from "../users/User.js";
import {
    TEACHING_DAYS,
    type IRequiredSession,
    type IScheduleMeeting,
    type IStudentSchedule,
    type ScheduleStatus,
    type WeekDay,
} from "./StudentSchedule.js";

export interface MissingSession {
    courseCode: string;
    courseName: string;
    sessionType: IRequiredSession["sessionType"];
    assigned: number;
    required: number;
}

export interface ScheduleWeekDay {
    day: WeekDay;
    isDayOff: boolean;
}

const STATUS_LABELS: Record<ScheduleStatus, string> = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};

export function scheduleStatusLabel(status: ScheduleStatus): string {
    return STATUS_LABELS[status];
}

export function missingRequiredSessions(
    schedule: Pick<IStudentSchedule, "requiredSessions" | "meetings">,
): MissingSession[] {
    return schedule.requiredSessions.flatMap((required) => {
        const assigned = schedule.meetings.filter(
            (meeting) =>
                meeting.courseCode === required.courseCode &&
                meeting.sessionType === required.sessionType,
        ).length;

        if (assigned >= required.slotCount) return [];

        return [
            {
                courseCode: required.courseCode,
                courseName: required.courseName,
                sessionType: required.sessionType,
                assigned,
                required: required.slotCount,
            },
        ];
    });
}

// A completed draft has every required slot, no blocking issue, and is not final.
export function isCompletedDraft(
    schedule: Pick<IStudentSchedule, "status" | "blockingIssues" | "requiredSessions" | "meetings">,
): boolean {
    return (
        schedule.status === "ready_for_review" &&
        schedule.blockingIssues.length === 0 &&
        missingRequiredSessions(schedule).length === 0
    );
}

export function studentCanViewSchedule(
    role: UserRole,
    schedule: Pick<
        IStudentSchedule,
        "kind" | "status" | "blockingIssues" | "requiredSessions" | "meetings"
    >,
): boolean {
    if (role === "Normal Student") {
        return schedule.kind === "standard" && schedule.status === "processed";
    }

    if (role === "Advising Student") {
        if (schedule.kind !== "advising") return false;
        if (schedule.status === "processed") return true;
        return isCompletedDraft(schedule);
    }

    return false;
}

export function staffCanViewSchedule(
    role: UserRole,
    targetRole: UserRole,
    schedule: Pick<IStudentSchedule, "kind" | "status">,
): boolean {
    const visibleStatus =
        schedule.status === "draft" ||
        schedule.status === "ready_for_review" ||
        schedule.status === "processed";

    if (role === "Advisor" || role === "Coordinator") {
        return targetRole === "Advising Student" && schedule.kind === "advising" && visibleStatus;
    }

    if (role === "Administrator") {
        if (targetRole === "Advising Student") {
            return schedule.kind === "advising" && visibleStatus;
        }
        if (targetRole === "Normal Student") {
            return schedule.kind === "standard" && schedule.status === "processed";
        }
    }

    return false;
}

export function buildScheduleWeek(meetings: IScheduleMeeting[]): ScheduleWeekDay[] {
    const busy = new Set(meetings.map((meeting) => meeting.day));
    const days: WeekDay[] = [...TEACHING_DAYS];

    for (const meeting of meetings) {
        if (!days.includes(meeting.day)) days.push(meeting.day);
    }

    return days.map((day) => ({ day, isDayOff: !busy.has(day) }));
}

export function hiddenScheduleMessage(role: UserRole): string {
    if (role === "Normal Student") {
        return "Your processed schedule is not available yet";
    }
    return "Your schedule is not available yet";
}
