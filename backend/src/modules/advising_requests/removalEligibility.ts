import type { ClientSession, Types } from "mongoose";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { User } from "../users/User.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";
import MandatoryCourseRemovalRequest from "./MandatoryCourseRemoval.js";

interface RemovalRecord {
    course: { toString(): string };
    status: string;
}

// The failed-course count includes all unresolved failures, even if a course
// already has an approved removal from the mandatory list.
export function makeupRemovalError(
    reason: string,
    courseId: string,
    records: readonly RemovalRecord[],
): string | null {
    if (reason !== "FIRST_MAKEUP_ELIGIBILITY" && reason !== "SECOND_MAKEUP_ELIGIBILITY")
        return null;

    const resolved = new Set(
        records
            .filter((record) => record.status === "completed" || record.status === "current")
            .map((record) => record.course.toString()),
    );
    const failed = new Set(
        records
            .filter(
                (record) => record.status === "failed" && !resolved.has(record.course.toString()),
            )
            .map((record) => record.course.toString()),
    );

    if (!failed.has(courseId))
        return "Makeup eligibility requires an unresolved failed course. An unattended course alone does not qualify.";

    if (reason === "SECOND_MAKEUP_ELIGIBILITY" && failed.size > 2)
        return "Second makeup eligibility requires only one or two unresolved failed courses.";

    // Every student with an unresolved failed course may use the first makeup.
    return null;
}

function restrictedSubject(code: string): string | null {
    const normalized = code.trim().toUpperCase();
    if (/^MATH(?=[\s\d-])/.test(normalized)) return "MATH";
    if (/^PHY(?:S)?[PT]?(?=[\s\d-])/.test(normalized)) return "PHY";
    if (/^CSEN(?=[\s\d-])/.test(normalized)) return "CSEN";
    return null;
}

export async function restrictedPairRemovalError(
    studentId: Types.ObjectId,
    courseId: Types.ObjectId,
    session: ClientSession | null = null,
): Promise<string | null> {
    const term = await AcademicTerm.findOne({ isActive: true }).session(session);
    if (!term) return "Restricted course pair deferral requires an active academic term.";
    const student = await User.findById(studentId)
        .select("student.major student.currentSemester")
        .session(session);
    if (!student?.student) return "The student profile is unavailable.";
    const records = await AcademicRecord.find({ student: studentId }).session(session);
    const removals = await MandatoryCourseRemovalRequest.find({
        student: studentId,
        status: "Approved",
    })
        .select("course")
        .session(session);
    const draft = await AdvisingSchedule.findOne({ studentId, termId: term._id }).session(session);
    const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).session(
        session,
    );
    const offered = new Set(
        offerings
            .filter((offering) =>
                isOfferingEligible(
                    offering.eligibleGroups,
                    student.student!.major,
                    student.student!.currentSemester,
                ),
            )
            .map((offering) => String(offering.course)),
    );
    const resolved = new Set(
        records
            .filter((r) => r.status === "completed" || r.status === "current")
            .map((r) => String(r.course)),
    );
    const removed = new Set(removals.map((r) => String(r.course)));
    // Approval validates inside its transaction after marking this request
    // approved; keep the target available while checking its original pair.
    removed.delete(String(courseId));
    // Include mandatory courses not yet selected: the pair may be why the
    // Advisor needs a deferral before completing mandatory course selection.
    const mandatoryIds = records
        .filter(
            (r) =>
                ["failed", "unattended"].includes(r.status) &&
                !resolved.has(String(r.course)) &&
                !removed.has(String(r.course)) &&
                offered.has(String(r.course)),
        )
        .map((r) => String(r.course));
    const scheduledIds = new Set(
        [...(draft?.mandatoryCourses ?? []), ...(draft?.additionalCourses ?? [])].map((line) =>
            String(line.course),
        ),
    );
    for (const record of records)
        if (record.status === "current" && String(record.term) === String(term._id))
            scheduledIds.add(String(record.course));
    const courses = await Course.find({
        _id: { $in: [...mandatoryIds, ...scheduledIds, String(courseId)] },
    }).session(session);
    const target = courses.find((course) => String(course._id) === String(courseId));
    const subject = target ? restrictedSubject(target.courseCode) : null;
    if (!subject)
        return "Restricted course pair deferral applies only to MATH, PHY/PHYS or CSEN courses.";
    const sameTerm = (course: (typeof courses)[number]) =>
        scheduledIds.has(String(course._id)) ||
        (mandatoryIds.includes(String(course._id)) && course.offeringSeason === term.season);
    if (
        !target ||
        !sameTerm(target) ||
        !courses.some(
            (course) =>
                String(course._id) !== String(courseId) &&
                !removed.has(String(course._id)) &&
                restrictedSubject(course.courseCode) === subject &&
                sameTerm(course),
        )
    )
        return "Restricted course pair deferral requires two courses in the same subject in the active term.";
    return null;
}
