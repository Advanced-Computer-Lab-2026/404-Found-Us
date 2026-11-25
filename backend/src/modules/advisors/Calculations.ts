
import mongoose from "mongoose";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";

const ENGLISH_COURSE_CODES = [
    "AS 102",
    "SM 101",
    "CPS 402",
    "RPW 401",
];

interface RecordEntry {
    course: mongoose.Types.ObjectId;
    status: "completed" | "current" | "failed" | "unattended";
    term?: {
        academicYear?: string;
        season?: string;
    } | null;
}

export interface Req59StudentProfile {
    major: "CS" | "DMET";
    majorDeclared?: boolean;
    isTransferStudent?: boolean;
    currentSemester: number;
    gpa?: number;
}

export interface BachelorEligibility {
    eligible: boolean;
    completedRequiredCourses: boolean;
    englishCoursesCompleted: boolean;
    unresolvedFailedCourses: number;
    missingCourses: string[];
    missingEnglishCourses: string[];
    reason: string;
}

export interface Req59Calculations {
    advisingReasons: string[];
    bachelorProjectEligibility: BachelorEligibility;
}

type AdvisingReasonProfile = Pick<
    Req59StudentProfile,
    "gpa" | "majorDeclared" | "isTransferStudent"
>;

function advisingReasonsFrom(
    records: RecordEntry[],
    profile: AdvisingReasonProfile,
): string[] {
    // Courses completed or currently being taken resolve an
    // earlier unattended record for advising-reason purposes.
    const resolvedCourseIds = new Set(
        records
            .filter(
                (record) =>
                    record.status === "completed" ||
                    record.status === "current",
            )
            .map((record) => record.course.toString()),
    );

    // Check for unresolved unattended courses.
    const unresolvedUnattended = records.some(
        (record) =>
            record.status === "unattended" &&
            !resolvedCourseIds.has(record.course.toString()),
    );

    // Group failed courses by academic year and season.
    const failedCoursesBySeason = new Map<string, Set<string>>();

    for (const record of records) {
        if (record.status !== "failed") {
            continue;
        }

        const term = record.term;

        if (!term?.academicYear || !term.season) {
            continue;
        }

        const courseId = record.course.toString();

        // A completed or currently retaken course is not
        // considered an unresolved failure.
        if (resolvedCourseIds.has(courseId)) {
            continue;
        }

        const seasonKey = `${term.academicYear}-${term.season}`;

        if (!failedCoursesBySeason.has(seasonKey)) {
            failedCoursesBySeason.set(seasonKey, new Set());
        }

        failedCoursesBySeason.get(seasonKey)!.add(courseId);
    }

    const hasMoreThanTwoFailuresInSeason = [
        ...failedCoursesBySeason.values(),
    ].some((courses) => courses.size > 2);

    // Calculate advising reasons.
    const advisingReasons: string[] = [];

    if (profile.gpa !== undefined && profile.gpa >= 3.7) {
        advisingReasons.push("Probation");
    }

    if (hasMoreThanTwoFailuresInSeason) {
        advisingReasons.push(
            "More than two failed courses in a season",
        );
    }

    if (unresolvedUnattended) {
        advisingReasons.push("Unattended courses");
    }

    if (profile.majorDeclared === false) {
        advisingReasons.push("Undeclared major");
    }

    if (profile.isTransferStudent === true) {
        advisingReasons.push("Transfer student");
    }

    return advisingReasons;
}

/** Advising reasons of many students, reading all their academic records at once. */
export async function advisingReasonsFor(
    students: { id: mongoose.Types.ObjectId; profile: AdvisingReasonProfile }[],
): Promise<Map<string, string[]>> {
    const records = (await AcademicRecord.find({
        student: { $in: students.map((student) => student.id) },
    })
        .populate("term")
        .lean()) as unknown as (RecordEntry & { student: mongoose.Types.ObjectId })[];

    const recordsByStudent = new Map<string, RecordEntry[]>();
    for (const record of records) {
        const key = record.student.toString();
        const own = recordsByStudent.get(key);
        if (own) own.push(record);
        else recordsByStudent.set(key, [record]);
    }

    return new Map(
        students.map(({ id, profile }) => [
            id.toString(),
            advisingReasonsFrom(recordsByStudent.get(id.toString()) ?? [], profile),
        ]),
    );
}

export async function calculate(
    studentObjectId: mongoose.Types.ObjectId,
    profile: Req59StudentProfile,
): Promise<Req59Calculations> {

    // Determine the faculty corresponding to the student's major.
    const majorFaculty =
        profile.major === "CS" ? "CSEN" : "DMET";

    // These do not depend on each other, so they are read together.
    const [recordDocuments, requiredCourses, englishCourses] = await Promise.all([
        // Get the student's academic records.
        AcademicRecord.find({
            student: studentObjectId,
        })
            .populate("term")
            .lean(),
        // Get the required courses from semesters 1–6.
        Course.find({
            recommendedSemester: { $gte: 1, $lte: 6 },
            faculty: { $in: ["Common", majorFaculty] },
            courseType: { $ne: "elective" },
        }),
        // Find the four required English courses.
        Course.find({
            courseCode: { $in: ENGLISH_COURSE_CODES },
        }),
    ]);
    const records = recordDocuments as unknown as RecordEntry[];

    const advisingReasons = advisingReasonsFrom(records, profile);

    // If the major is undeclared, eligibility cannot be calculated
    // using the correct curriculum.
    if (profile.majorDeclared === false) {
        return {
            advisingReasons,
            bachelorProjectEligibility: {
                eligible: false,
                completedRequiredCourses: false,
                englishCoursesCompleted: false,
                unresolvedFailedCourses: 0,
                missingCourses: [],
                missingEnglishCourses: ENGLISH_COURSE_CODES,
                reason: "The student's major has not been declared.",
            },
        };
    }

    // Avoid incorrectly declaring eligibility if the catalogue
    // does not contain the required courses.
    if (requiredCourses.length === 0) {
        return {
            advisingReasons,
            bachelorProjectEligibility: {
                eligible: false,
                completedRequiredCourses: false,
                englishCoursesCompleted: false,
                unresolvedFailedCourses: 0,
                missingCourses: [],
                missingEnglishCourses: ENGLISH_COURSE_CODES,
                reason:
                    "The required semester 1–6 courses were not found in the course catalogue.",
            },
        };
    }

    const requiredCourseIds = new Set(
        requiredCourses.map((course) => course._id.toString()),
    );

    // Only completed courses count as completed for the
    // bachelor-project requirement.
    const completedCourseIds = new Set(
        records
            .filter((record) => record.status === "completed")
            .map((record) => record.course.toString()),
    );

    // Find required courses that are neither completed nor
    // unresolved failures eligible for the exception.
    const missingCourses = requiredCourses
        .filter((course) => {
            const courseId = course._id.toString();

            if (completedCourseIds.has(courseId)) {
                return false;
            }

            const hasFailedRecord = records.some(
                (record) =>
                    record.course.toString() === courseId &&
                    record.status === "failed",
            );

            const hasCurrentRecord = records.some(
                (record) =>
                    record.course.toString() === courseId &&
                    record.status === "current",
            );

            // Current, unattended, or never-taken courses
            // are not eligible for the failed-course exception.
            return !hasFailedRecord || hasCurrentRecord;
        })
        .map((course) => course.courseCode);

    // Count distinct unresolved failed courses from semesters 1–6.
    const unresolvedFailedCourses = new Set(
        records
            .filter(
                (record) =>
                    record.status === "failed" &&
                    requiredCourseIds.has(record.course.toString()) &&
                    !completedCourseIds.has(record.course.toString()) &&
                    !records.some(
                        (otherRecord) =>
                            otherRecord.course.toString() ===
                                record.course.toString() &&
                            otherRecord.status === "current",
                    ),
            )
            .map((record) => record.course.toString()),
    ).size;

    // A student must have completed every English course,
    // including Research Paper Writing (RPW 401).
    const missingEnglishCourses = ENGLISH_COURSE_CODES.filter(
        (code) =>
            !englishCourses.some(
                (course) =>
                    course.courseCode === code &&
                    completedCourseIds.has(course._id.toString()),
            ),
    );

    const englishCoursesCompleted =
        missingEnglishCourses.length === 0;

    const completedRequiredCourses =
        missingCourses.length === 0 &&
        unresolvedFailedCourses === 0;

    // Exception: one or two failed courses are allowed,
    // provided all other required courses and all English
    // courses have been completed.
    const failedCourseException =
        unresolvedFailedCourses >= 1 &&
        unresolvedFailedCourses <= 2;

    const eligible =
        missingCourses.length === 0 &&
        englishCoursesCompleted &&
        unresolvedFailedCourses <= 2;

    // Explain the eligibility result.
    let reason = "Eligible for bachelor project.";

    if (!englishCoursesCompleted) {
        reason =
            "Incomplete English courses, including RPW.";
    } else if (unresolvedFailedCourses > 2) {
        reason =
            "More than two unresolved failed courses from semesters 1–6.";
    } else if (missingCourses.length > 0) {
        reason =
            "Some required courses from semesters 1–6 are incomplete.";
    } else if (failedCourseException) {
        reason =
            "Eligible under the exception for one or two failed courses.";
    }

    return {
        advisingReasons,
        bachelorProjectEligibility: {
            eligible,
            completedRequiredCourses,
            englishCoursesCompleted,
            unresolvedFailedCourses,
            missingCourses,
            missingEnglishCourses,
            reason,
        },
    };
}
