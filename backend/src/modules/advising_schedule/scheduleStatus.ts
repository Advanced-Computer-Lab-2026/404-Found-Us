import { ADVISING_STUDENT_WORKFLOW_STATUSES } from "../users/User.js";

export type AdvisingWorkflowStatus = (typeof ADVISING_STUDENT_WORKFLOW_STATUSES)[number];

export interface ScheduleStatusInput {
    // Status of the student's advising schedule for the active term,
    // or null when none has been created yet.
    scheduleStatus: "draft" | "ready_for_review" | "processed" | null;
    hasPendingSlotChange: boolean;
    hasPendingApproval: boolean; // mandatory-course removal or extra hours
    awaitingPaymentChoice?: boolean;
    deferredToNextInstallment?: boolean;
    readyToProcess?: boolean;
    reopened?: boolean;
}

// Req 59: the status is calculated, never chosen by an advisor.
export function deriveScheduleStatus(input: ScheduleStatusInput): AdvisingWorkflowStatus {
    if (input.scheduleStatus === null) return "Not Started";
    if (input.reopened) return "Reopened";
    if (input.hasPendingSlotChange) return "Change Request Pending";
    if (input.hasPendingApproval) return "Pending Approval";
    if (input.awaitingPaymentChoice) return "Awaiting Payment Choice";
    if (input.deferredToNextInstallment) return "Deferred to Next Installment";
    if (input.readyToProcess) return "Ready to Process";
    if (input.scheduleStatus === "processed") return "Processed";
    if (input.scheduleStatus === "ready_for_review") return "Ready for Student Review";
    return "Draft";
}