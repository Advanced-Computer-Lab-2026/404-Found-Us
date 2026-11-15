import type { Types } from "mongoose";
import { Course } from "../courses/Course.js";
import { ExitExamRequest, type ExitExamRequestDocument } from "./ExitExamRequest.js";
import type { GraduationPlanDocument } from "./GraduationPlan.js";
import type { PlanningContext } from "./graduationPlanData.js";
import {
    evaluatePlan,
    proposePlacements,
    type GraduationPlanResult,
    type PlanCourse,
} from "./graduationPlanner.js";

export interface ExitExamEligibility {
    eligible: boolean;
    course: PlanCourse | null;
    reason: string;
}

/**
 * Eligibility is derived only from academic records, offerings,
 * prerequisites and credit limits loaded by the server. The client never
 * chooses the course or asserts that it cannot be repeated.
 */
export function evaluateExitExamEligibility(context: PlanningContext): ExitExamEligibility {
    if (context.input.remaining.length !== 1) {
        return {
            eligible: false,
            course: null,
            reason:
                context.input.remaining.length === 0
                    ? "The student has no remaining failed course."
                    : `The student has ${context.input.remaining.length} remaining failed courses; exactly one is required.`,
        };
    }

    const course = context.input.remaining[0]!;
    const proposal = evaluatePlan(context.input, proposePlacements(context.input));
    const unassigned = proposal.unassigned.find((item) => item.courseCode === course.courseCode);
    if (!unassigned) {
        return {
            eligible: false,
            course,
            reason: `${course.courseCode} can be repeated in a valid graduation-plan term.`,
        };
    }

    return { eligible: true, course, reason: unassigned.reason };
}

export async function latestExitExamRequest(planId: Types.ObjectId) {
    return ExitExamRequest.findOne({ graduationPlanId: planId }).sort({ createdAt: -1 });
}

export function presentExitExamRequestState(request: ExitExamRequestDocument | null) {
    if (!request) return null;
    return {
        id: request._id.toString(),
        courseCode: request.courseCode,
        status: request.status,
        justification: request.justification,
        responseNote: request.responseNote ?? null,
        createdAt: request.createdAt,
        decidedAt: request.decidedAt ?? null,
    };
}

/** Recognizes only an approved request tied to this exact plan. */
export async function applyApprovedExitExam(
    result: GraduationPlanResult,
    plan: GraduationPlanDocument | null,
): Promise<GraduationPlanResult> {
    if (!plan) return result;
    const approved = await ExitExamRequest.findOne({
        graduationPlanId: plan._id,
        studentId: plan.studentId,
        advisorId: plan.advisorId,
        status: "approved",
    }).sort({ decidedAt: -1 });
    if (!approved) return result;

    const covered = result.unassigned.find((course) => course.courseCode === approved.courseCode);
    if (!covered) return result;
    const unassigned = result.unassigned.filter(
        (course) => course.courseCode !== approved.courseCode,
    );

    return {
        ...result,
        unassigned,
        complete: unassigned.length === 0 && result.violations.length === 0,
        exitExam: {
            requestId: approved._id.toString(),
            course: covered,
            responseNote: approved.responseNote ?? "",
            approvedAt: approved.decidedAt ?? approved.updatedAt,
        },
    };
}

export async function courseIdFor(code: string) {
    return (await Course.findOne({ courseCode: code }).select("_id"))?._id ?? null;
}
