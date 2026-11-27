import type { Types } from "mongoose";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User, type UserDocument } from "../users/User.js";
import { settledExtraHours } from "../payments/settledAllowance.js";
import {
    PLAN_SEASONS,
    graduationPlanningSlots,
    termKey,
    type PlanCourse,
    type PlanSeason,
    type PlanTermSlot,
    type PlanningInput,
} from "./graduationPlanner.js";
import { majorFaculties } from "../offerings/offeringEligibility.js";
import { ExitExamRequest } from "./ExitExamRequest.js";

// Graduation plans are made in the student's 8th semester.
export const GRADUATION_PLAN_SEMESTER = 8;

/**
 * Course.faculty says which curriculum a course belongs to. "Common" courses
 * are shared by both majors; "CSEN" and "MET" courses are Computer Science only.
 */
const FACULTIES_BY_MAJOR: Record<"CS" | "DMET", string[]> = {
    CS: ["Common", "CSEN/DMET", ...majorFaculties("CS")],
    DMET: ["Common", "CSEN/DMET", ...majorFaculties("DMET")],
};

type CatalogueCourse = Awaited<ReturnType<typeof Course.find>>[number];

function toPlanCourse(course: CatalogueCourse, failed: boolean): PlanCourse {
    return {
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
        courseType: course.courseType,
        prerequisites: course.prerequisites ?? [],
        recommendedSemester: course.recommendedSemester,
        offeringSeason: course.offeringSeason,
        failed,
    };
}

export class PlanningRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "PlanningRefusal";
    }
}

export interface PlanningContext {
    student: UserDocument;
    input: PlanningInput;
    /** Notices about the data the plan was built from, shown with the plan's warnings. */
    notes: string[];
}

interface PopulatedCourse {
    _id: { toString(): string };
    courseCode: string;
}

/** The per-term limit from the student's standard allowance for that semester (Req 83). */
function creditLimit(
    student: UserDocument,
    semester: number,
): { limit: number; gpaMissing: boolean } {
    const forAllowance = Math.min(10, Math.max(3, semester));
    const gpa = student.student?.gpa;
    if (gpa === undefined || gpa === null) {
        return {
            limit: calculateCreditAllowance(forAllowance, 2).standardHours,
            gpaMissing: true,
        };
    }
    return { limit: calculateCreditAllowance(forAllowance, gpa).allowedHours, gpaMissing: false };
}

export async function loadPlanningContext(
    studentId: string,
    advisorId: Types.ObjectId,
): Promise<PlanningContext> {
    const student = await User.findOne({
        role: "Advising Student",
        "student.studentId": studentId,
    });
    if (!student?.student) throw new PlanningRefusal(404, "Advising student not found");

    // Only the student's own advisor plans their graduation.
    if (!student.student.assignedAdvisorId?.equals(advisorId)) {
        throw new PlanningRefusal(
            403,
            "You can only create graduation plans for students assigned to you",
        );
    }

    if (student.student.currentSemester !== GRADUATION_PLAN_SEMESTER) {
        throw new PlanningRefusal(
            409,
            "Graduation plans are only for students in their 8th semester",
        );
    }

    const active = await AcademicTerm.findOne({ isActive: true });
    if (!active?.season || !active.academicYear) {
        throw new PlanningRefusal(409, "No active academic term is configured.");
    }
    if (!PLAN_SEASONS.includes(active.season as PlanSeason)) {
        throw new PlanningRefusal(
            409,
            "Graduation plans start from a Winter, Spring or Summer term, and the active term is not one.",
        );
    }

    const slots = graduationPlanningSlots(active.academicYear);
    const configuredTerms = await AcademicTerm.find({
        $or: slots.map((slot) => ({ season: slot.season, academicYear: slot.academicYear })),
    });
    const offerings = await CourseOffering.find({
        term: { $in: configuredTerms.map((term) => term._id) },
        isPublished: true,
    }).populate<{ course: PopulatedCourse | null }>("course", "courseCode");

    const offeredCodesByTerm = new Map<string, Set<string>>();
    for (const offering of offerings) {
        if (!offering.course) continue;
        const key = offering.term.toString();
        const codes = offeredCodesByTerm.get(key) ?? new Set<string>();
        codes.add(offering.course.courseCode);
        offeredCodesByTerm.set(key, codes);
    }

    const records = await AcademicRecord.find({ student: student._id }).populate<{
        course: PopulatedCourse | null;
    }>("course", "courseCode");

    const satisfied = new Set<string>();
    const everFailed = new Set<string>();
    for (const record of records) {
        if (!record.course) continue;
        if (record.status === "completed" || record.status === "current") {
            satisfied.add(record.course.courseCode);
        } else if (record.status === "failed") {
            everFailed.add(record.course.courseCode);
        }
    }
    const outstandingFailed = (code: string) => everFailed.has(code) && !satisfied.has(code);

    const catalogue = await Course.find();
    const faculties = FACULTIES_BY_MAJOR[student.student.major] ?? [];

    const notes: string[] = [];
    let gpaMissing = false;

    // Separately approved (and settled) extra hours raise a term's limit, as in advising.
    const extraHoursByTerm = new Map(
        await Promise.all(
            configuredTerms.map(
                async (term) =>
                    [term._id.toString(), await settledExtraHours(student._id, term._id)] as const,
            ),
        ),
    );

    const terms: PlanTermSlot[] = slots.map((slot) => {
        // The shell: the student's regular courses for this semester. The
        // Summer before graduation has none.
        const fixedCourses =
            slot.season === "Summer"
                ? []
                : catalogue
                      .filter(
                          (course) =>
                              course.recommendedSemester === slot.semester &&
                              faculties.includes(course.faculty) &&
                              !satisfied.has(course.courseCode) &&
                              !outstandingFailed(course.courseCode),
                      )
                      .map((course) => toPlanCourse(course, false))
                      .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
        const fixedCredits = fixedCourses.reduce((sum, course) => sum + course.creditHours, 0);

        // Duplicates are possible in the term list; prefer the one with offerings.
        const matches = configuredTerms
            .filter((term) => term.season === slot.season && term.academicYear === slot.academicYear)
            .sort(
                (a, b) =>
                    (offeredCodesByTerm.get(b._id.toString())?.size ?? 0) -
                    (offeredCodesByTerm.get(a._id.toString())?.size ?? 0),
            );
        const term = matches[0];
        const offered = term ? offeredCodesByTerm.get(term._id.toString()) : undefined;

        // Each term gets the allowance of the semester the student is in then,
        // and never less than that semester's own regular load (the column's
        // "28 / 28 h" already shows it, so there is no separate notice).
        const { limit: allowance, gpaMissing: missing } = creditLimit(student, slot.semester);
        gpaMissing ||= missing;
        const extraHours = term ? (extraHoursByTerm.get(term._id.toString()) ?? 0) : 0;
        const limit = Math.max(Math.min(34, allowance + extraHours), fixedCredits);

        return {
            key: termKey(slot.season, slot.academicYear),
            season: slot.season,
            academicYear: slot.academicYear,
            semester: slot.semester,
            termId: term ? term._id.toString() : null,
            offeredCodes: offered && offered.size > 0 ? offered : null,
            creditLimit: limit,
            fixedCourses,
        };
    });

    if (gpaMissing) {
        notes.push("The student's GPA is missing, so the standard credit-hour limit was used.");
    }

    // The courses to place: every failed course not passed since, plus (the
    // TA's rule) each prerequisite of theirs the student never completed, all
    // the way down the chain, so it can be scheduled before the course needing
    // it. Prerequisites already passed, already failed (placed anyway) or
    // already a regular course in the plan are not added again.
    const byCode = new Map(catalogue.map((course) => [course.courseCode, course]));
    const failedCourses = catalogue.filter((course) => outstandingFailed(course.courseCode));
    const regularInPlan = new Set(terms.flatMap((term) => term.fixedCourses.map((c) => c.courseCode)));
    const neededFor = new Map<string, Set<string>>();
    const collect = (code: string, failedCode: string) => {
        for (const prerequisite of byCode.get(code)?.prerequisites ?? []) {
            if (
                satisfied.has(prerequisite) ||
                outstandingFailed(prerequisite) ||
                regularInPlan.has(prerequisite) ||
                !byCode.has(prerequisite)
            ) {
                continue;
            }
            const unlocks = neededFor.get(prerequisite) ?? new Set<string>();
            if (unlocks.has(failedCode)) continue;
            unlocks.add(failedCode);
            neededFor.set(prerequisite, unlocks);
            collect(prerequisite, failedCode);
        }
    };
    for (const course of failedCourses) collect(course.courseCode, course.courseCode);

    const toPlace: PlanCourse[] = [
        ...failedCourses.map((course) => toPlanCourse(course, true)),
        ...[...neededFor].map(([code, unlocks]) => ({
            ...toPlanCourse(byCode.get(code)!, false),
            prerequisiteFor: [...unlocks].sort(),
        })),
    ];

    // No dead ends: a regular course that needs a course still to be placed
    // (say DMET 902 in semester 9 needing the failed DMET 703, with Winter the
    // first term) cannot stay pinned to its semester, because nothing can come
    // before it. It moves into the courses to place, so it can follow its
    // prerequisite (DMET 703 in Winter or Spring, then DMET 902 later). Regular
    // courses that need a moved one move too.
    const blocked = new Set(toPlace.map((course) => course.courseCode));
    let moved = true;
    while (moved) {
        moved = false;
        for (const term of terms) {
            const keep: PlanCourse[] = [];
            for (const course of term.fixedCourses) {
                const waitsFor = course.prerequisites.filter((code) => blocked.has(code));
                if (waitsFor.length === 0) {
                    keep.push(course);
                    continue;
                }
                toPlace.push({ ...course, regularSemester: term.semester, waitsFor });
                blocked.add(course.courseCode);
                moved = true;
            }
            term.fixedCourses = keep;
        }
    }

    // Req 103: the advisor assigns every remaining course, so the regular
    // courses still in their semester become movable too. Each starts in its
    // own semester's term and can move to any valid term, but never out of the plan.
    for (const term of terms) {
        for (const course of term.fixedCourses) {
            toPlace.push({ ...course, regularSemester: term.semester, defaultTermKey: term.key });
        }
        term.fixedCourses = [];
    }

    const remaining = toPlace.sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    // A course with an approved exit exam unlocks the courses that need it
    // (DMET 703 approved, so DMET 902 can be placed).
    const approvedExitExams = await ExitExamRequest.find({
        studentId: student._id,
        status: "approved",
    });
    const exitExamCodes = new Set(approvedExitExams.map((request) => request.courseCode));

    return {
        student,
        input: {
            remaining,
            satisfied,
            exitExamCodes,
            catalogueCodes: new Set(catalogue.map((course) => course.courseCode)),
            terms,
        },
        notes,
    };
}
