import type { Types } from "mongoose";
import { Course } from "../courses/Course.js";
import { ExitExamRequest, type ExitExamRequestDocument } from "./ExitExamRequest.js";
import type { PlanningContext } from "./graduationPlanData.js";
import {
    evaluatePlan,
    fitsAfterMovingRegular,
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
    // Only failed courses count: the plan can also hold prerequisites of
    // theirs the student never completed, which are not failed courses.
    const failed = context.input.remaining.filter((item) => item.failed);
    if (failed.length !== 1) {
        return {
            eligible: false,
            course: null,
            reason:
                failed.length === 0
                    ? "The student has no remaining failed course."
                    : `The student has ${failed.length} remaining failed courses; exactly one is required.`,
        };
    }

    const course = failed[0]!;
    const proposal = evaluatePlan(context.input, proposePlacements(context.input));
    const unassigned = proposal.unassigned.find((item) => item.courseCode === course.courseCode);
    if (!unassigned) {
        return {
            eligible: false,
            course,
            reason: `${course.courseCode} can be repeated in a valid graduation-plan term.`,
        };
    }

    // Regular courses can be moved out of the way now (Req 103), so a course
    // that only lacks room is not "unplaceable" if moving them makes room.
    if (fitsAfterMovingRegular(context.input, course)) {
        return {
            eligible: false,
            course,
            reason: `${course.courseCode} fits in a term once regular courses are moved to another valid term.`,
        };
    }

    return { eligible: true, course, reason: unassigned.reason };
}

/**
 * A plan is one per student per advisor, so requests are matched on that
 * pair rather than on one plan document: deleting a draft and starting again
 * (Req 105) keeps an exit exam that was already approved. A withdrawn request
 * no longer counts, as if it had never been made.
 */
export async function latestExitExamRequest(studentId: Types.ObjectId, advisorId: Types.ObjectId) {
    return ExitExamRequest.findOne({ studentId, advisorId, status: { $ne: "withdrawn" } }).sort({
        createdAt: -1,
    });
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

/**
 * Req 107 and 109: an approved exit exam represents its course in the plan,
 * so that course no longer counts as unassigned. Only this advisor's approved
 * request for this student counts.
 */
export async function applyApprovedExitExam(
    result: GraduationPlanResult,
    studentId: Types.ObjectId,
    advisorId: Types.ObjectId,
): Promise<GraduationPlanResult> {
    const approved = await ExitExamRequest.findOne({
        studentId,
        advisorId,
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
