import type { Types } from "mongoose";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User, type UserDocument } from "../users/User.js";
import {
    PLAN_SEASONS,
    nextPlanningSlots,
    termKey,
    type PlanCourse,
    type PlanSeason,
    type PlanTermSlot,
    type PlanningInput,
} from "./graduationPlanner.js";

/**
 * Course.faculty says which curriculum a course belongs to. "Common" courses
 * are shared by both majors; "CSEN" courses are Computer Science only.
 */
const FACULTIES_BY_MAJOR: Record<"CS" | "DMET", string[]> = {
    CS: ["Common", "CS", "CSEN", "CSEN/DMET"],
    DMET: ["Common", "DMET", "CSEN/DMET"],
};

// Students pick electives from a pool, so they are not "remaining" courses.
const EXCLUDED_COURSE_TYPES = new Set(["elective"]);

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

/**
 * The per-term limit from the student's standard allowance (Req 83). Summer
 * does not start a new semester, so it uses the semester before it.
 */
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

    const slots = nextPlanningSlots(active.season as PlanSeason, active.academicYear);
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

    const notes: string[] = [];
    let semester = student.student.currentSemester;
    let gpaMissing = false;

    const terms: PlanTermSlot[] = slots.map((slot) => {
        if (slot.season !== "Summer") semester += 1;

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

        const { limit, gpaMissing: missing } = creditLimit(student, semester);
        gpaMissing ||= missing;

        return {
            key: termKey(slot.season, slot.academicYear),
            season: slot.season,
            academicYear: slot.academicYear,
            termId: term ? term._id.toString() : null,
            offeredCodes: offered && offered.size > 0 ? offered : null,
            creditLimit: limit,
        };
    });

    if (gpaMissing) {
        notes.push("The student's GPA is missing, so the standard credit-hour limit was used.");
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

    const catalogue = await Course.find();
    const faculties = FACULTIES_BY_MAJOR[student.student.major] ?? [];
    const remaining: PlanCourse[] = catalogue
        .filter(
            (course) =>
                faculties.includes(course.faculty) &&
                !EXCLUDED_COURSE_TYPES.has(course.courseType) &&
                !satisfied.has(course.courseCode),
        )
        .map((course) => ({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
            courseType: course.courseType,
            prerequisites: course.prerequisites ?? [],
            recommendedSemester: course.recommendedSemester,
            offeringSeason: course.offeringSeason,
            failed: everFailed.has(course.courseCode),
        }))
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    return {
        student,
        input: {
            remaining,
            satisfied,
            catalogueCodes: new Set(catalogue.map((course) => course.courseCode)),
            terms,
        },
        notes,
    };
}
