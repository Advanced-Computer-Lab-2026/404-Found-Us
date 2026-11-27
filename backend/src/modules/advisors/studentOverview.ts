import type { UserDocument } from "../users/User.js";
import { calculate } from "./Calculations.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { settledExtraHours } from "../payments/settledAllowance.js";
import { SlotChangeRequest } from "../slotChanges/SlotChangeRequest.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";

export async function studentOverview(user: UserDocument) {
    const profile = user.student!;
    const [calculations, term, hasPendingRemoval] = await Promise.all([
        calculate(user._id, profile),
        AcademicTerm.findOne({ isActive: true }),
        MandatoryCourseRemovalRequest.exists({ student: user._id, status: "Pending" }),
    ]);
    let creditAllowance = null;
    let creditAllowanceError: string | null = null;
    try {
        creditAllowance = calculateCreditAllowance(profile.currentSemester, profile.gpa ?? NaN);
    } catch (error) {
        creditAllowanceError = error instanceof Error ? error.message : "Allowance unavailable";
    }
    const [draft, weekly, requests, grant, hasPendingSlotChange] = term
        ? await Promise.all([
              AdvisingSchedule.findOne({ studentId: user._id, termId: term._id }),
              StudentSchedule.findOne({ studentId: user._id, termId: term._id, kind: "advising" }),
              ExtraHoursRequest.find({
                  student: user._id,
                  term: term._id,
                  status: { $in: ["Pending", "Approved"] },
              }).sort({ createdAt: -1 }),
              settledExtraHours(user._id, term._id),
              SlotChangeRequest.exists({
                  studentId: user._id,
                  termId: term._id,
                  status: "pending",
              }),
          ])
        : ([null, null, [], 0, null] as const);
    const pendingTypes: string[] = [];
    if (requests.some((r) => r.status === "Pending")) pendingTypes.push("Extra Hours");
    if (hasPendingSlotChange) pendingTypes.push("Slot Change");
    if (hasPendingRemoval) pendingTypes.push("Mandatory Course Removal");
    const pending = pendingTypes.length > 0;
    const unsettled = requests.find((r) => r.status === "Approved" && !r.activatedAt);
    const deferred = requests.some(
        (r) => r.activatedAt && r.settlementStatus === "Deferred to Next Installment",
    );
    const processed = weekly?.status === "processed" || draft?.status === "processed";
    const review = weekly?.status === "ready_for_review" || draft?.status === "ready_for_review";
    const workflowStatus = processed
        ? "Processed"
        : pending
          ? "Pending Approval"
          : unsettled
            ? "Awaiting Payment Choice"
            : review
              ? "Ready for Student Review"
              : deferred
                ? "Deferred to Next Installment"
                : draft || weekly
                  ? "Draft"
                  : "Not Started";
    return {
        ...calculations,
        creditAllowance: creditAllowance
            ? {
                  ...creditAllowance,
                  approvedExtraHours: creditAllowance.isOnProbation ? 0 : grant,
                  effectiveAllowedHours: Math.min(
                      34,
                      creditAllowance.allowedHours + (creditAllowance.isOnProbation ? 0 : grant),
                  ),
              }
            : null,
        creditAllowanceError,
        workflowStatus,
        scheduleStatus: processed
            ? "Processed"
            : review
              ? "Ready for Student Review"
              : draft || weekly
                ? "Draft"
                : "Not Started",
        blockingStep: pending
            ? `Resolve pending approvals: ${pendingTypes.join(", ")}`
            : unsettled
              ? unsettled.activationIssue || "Complete extra-hours settlement"
              : !draft && !weekly
                ? "Awaiting Advising"
                : null,
        pendingRequestTypes: pendingTypes,
        extraHours: {
            approval: requests[0]?.status ?? "No request",
            settlement: requests[0]?.settlementStatus ?? "Not applicable",
        },
    };
}
