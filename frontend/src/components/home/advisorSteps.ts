import type { AdvisingStudent } from "../../api/advisors.ts";
import type { AdvisingScheduleListRow } from "../../api/advisingSchedules.ts";
import type { StaffSlotChangeRequest } from "../../api/slotChanges.ts";

/** What an advisor does next for a student, most pressing first. */
export const STEPS = ["slot-change", "draft", "start", "process"] as const;
export type Step = (typeof STEPS)[number];

/** Blocking steps that only repeat what the schedule's status already says. */
const IMPLIED = new Set([
    "Awaiting Draft Creation",
    "Awaiting Draft Completion",
    "Awaiting Student Review",
    "Awaiting Slot-Change Decision",
    "Awaiting Schedule Processing",
]);

export interface StudentStep {
    studentId: string;
    fullName: string;
    step: Step;
    /** The schedule's own status, as the status badges name it. */
    status: string;
    blockingStep: string | null;
    updatedAt: string | null;
    /** The label of the button that takes the step, and where it leads. */
    action: string;
    to: string;
}

/**
 * One row for each assigned student whose schedule is not processed yet. A
 * pending slot change comes first because processing is blocked until it is
 * decided (Req 81).
 */
export function studentSteps(
    assigned: AdvisingStudent[],
    schedules: AdvisingScheduleListRow[],
    slotChanges: StaffSlotChangeRequest[],
    termId: string,
): StudentStep[] {
    const scheduleOf = new Map(schedules.map((row) => [row.studentId, row.schedule]));
    const waiting = new Set(
        slotChanges
            .filter((request) => request.status === "pending")
            .map((request) => request.student?.studentId),
    );

    const rows = assigned.flatMap((student): StudentStep[] => {
        const schedule = scheduleOf.get(student.studentId) ?? null;
        const id = encodeURIComponent(student.studentId);
        const base = {
            studentId: student.studentId,
            fullName: student.fullName,
            blockingStep:
                student.blockingStep && !IMPLIED.has(student.blockingStep)
                    ? student.blockingStep
                    : null,
            updatedAt: schedule?.updatedAt ?? null,
        };

        if (schedule?.status === "processed") return [];
        if (waiting.has(student.studentId)) {
            return [
                {
                    ...base,
                    step: "slot-change",
                    status: "Change Request Pending",
                    action: "Review slot change",
                    to: `/slot-change-review?search=${id}&status=pending`,
                },
            ];
        }
        if (!schedule) {
            return [
                {
                    ...base,
                    step: "start",
                    status: "Not Started",
                    action: "Start schedule",
                    to: `/advising-students/${id}`,
                },
            ];
        }
        if (schedule.status === "draft") {
            return [
                {
                    ...base,
                    step: "draft",
                    status: "Draft",
                    action: "Continue draft",
                    to: `/advising-students/${id}/advising-schedule/courses?termId=${encodeURIComponent(termId)}`,
                },
            ];
        }
        return [
            {
                ...base,
                step: "process",
                status: "Ready for Student Review",
                action: "Review and process",
                to: `/advising-students/${id}/schedule`,
            },
        ];
    });

    return rows.sort(
        (a, b) =>
            STEPS.indexOf(a.step) - STEPS.indexOf(b.step) || a.fullName.localeCompare(b.fullName),
    );
}
