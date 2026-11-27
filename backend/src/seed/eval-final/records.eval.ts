import { AcademicRecord, type RecordStatus } from "../../modules/records/AcademicRecord.js";
import { AcademicTerm, type AcademicTermDocument, type TermSeason } from "../../modules/terms/AcademicTerm.js";
import type { CourseDocument } from "../../modules/courses/Course.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { catalogueCourse, coursesForSemester } from "./courses.eval.js";

/**
 * How a student's past semesters went. Every course of semesters 1..N-1 for
 * the student's major is completed unless listed here. A course whose
 * prerequisites were never passed is left without a record, so Academic
 * History shows it as remaining.
 */
export interface RecordPlan {
    student: UserDocument;
    /** Failed and not passed since (a mandatory-course candidate unless current). */
    failed?: string[];
    /** Failed in the regular term, passed in that year's First Makeup. */
    failedThenPassed?: string[];
    /** Failed in the regular term, passed in that year's Summer term. */
    passedInSummer?: string[];
    /** Failed in the regular term and that year's First Makeup, passed in its Second Makeup. */
    passedInSecondMakeup?: string[];
    /** Not attended (a mandatory-course candidate unless current). */
    unattended?: string[];
    /** Courses taken this term. Their prerequisites must be passed. */
    current?: string[];
}

// GUC grades from best to worst, grouped by the student's GPA band
// (German scale: 0.7 best, 5.0 worst).
const GRADE_BANDS: { maxGpa: number; grades: string[] }[] = [
    { maxGpa: 1.7, grades: ["A+", "A", "A-", "A", "B+"] },
    { maxGpa: 2.7, grades: ["A-", "B+", "B", "B-", "B+", "C+"] },
    { maxGpa: 3.7, grades: ["B-", "C+", "C", "C-", "B", "D"] },
    { maxGpa: 5.0, grades: ["C", "C-", "D+", "D", "C-", "D"] },
];

function gradesFor(gpa: number | undefined): string[] {
    const value = gpa ?? 2.5;
    return (GRADE_BANDS.find((band) => value < band.maxGpa) ?? GRADE_BANDS[GRADE_BANDS.length - 1]!).grades;
}

async function upsertHistoricalTerm(academicYear: string, season: TermSeason): Promise<AcademicTermDocument> {
    let term = await AcademicTerm.findOne({ academicYear, season });

    if (!term) {
        term = new AcademicTerm({ name: `${season} ${academicYear}`, academicYear, season, isActive: false });
    } else if (term.isActive) {
        throw new Error(`Cannot use the current term as a historical term: ${term.name}`);
    } else {
        term.name = `${season} ${academicYear}`;
    }

    await term.save();
    return term;
}

export async function seedAcademicRecords(
    currentTerm: AcademicTermDocument,
    courses: Map<string, CourseDocument>,
    plans: RecordPlan[],
): Promise<void> {
    const currentStartYear = Number(currentTerm.academicYear?.slice(0, 4));
    if (!Number.isInteger(currentStartYear)) {
        throw new Error("Current academic year is invalid.");
    }

    const termCache = new Map<string, AcademicTermDocument>();

    async function term(academicYear: string, season: TermSeason) {
        const key = `${season} ${academicYear}`;
        let cached = termCache.get(key);
        if (!cached) {
            cached = await upsertHistoricalTerm(academicYear, season);
            termCache.set(key, cached);
        }
        return cached;
    }

    // Semesters alternate Winter/Spring going back from the current Winter term.
    function yearFor(semestersAgo: number): string {
        const start = currentStartYear - Math.ceil(semestersAgo / 2);
        return `${start}/${start + 1}`;
    }

    function getCourse(courseCode: string): CourseDocument {
        const course = courses.get(courseCode);
        if (!course) throw new Error(`Seeded course not found: ${courseCode}`);
        return course;
    }

    for (const plan of plans) {
        const profile = plan.student.student;
        if (!profile) throw new Error(`${plan.student.email} has no student profile`);

        const failed = new Set(plan.failed ?? []);
        const failedThenPassed = new Set(plan.failedThenPassed ?? []);
        const passedInSummer = new Set(plan.passedInSummer ?? []);
        const passedInSecondMakeup = new Set(plan.passedInSecondMakeup ?? []);
        const unattended = new Set(plan.unattended ?? []);
        const current = plan.current ?? [];

        const grades = gradesFor(profile.gpa);
        const passed = new Set<string>();
        const records: {
            courseCode: string;
            term: AcademicTermDocument;
            status: RecordStatus;
            grade?: string;
        }[] = [];
        let gradeIndex = 0;

        for (let semester = 1; semester < profile.currentSemester; semester += 1) {
            const semestersAgo = profile.currentSemester - semester;
            const academicYear = yearFor(semestersAgo);
            const regularTerm = await term(academicYear, semestersAgo % 2 === 1 ? "Spring" : "Winter");

            for (const course of coursesForSemester(profile.major, semester)) {
                const code = course.courseCode;

                // Not eligible yet: no record, so the course stays remaining.
                if (!course.prerequisites.every((prerequisite) => passed.has(prerequisite))) continue;

                if (failed.has(code)) {
                    records.push({ courseCode: code, term: regularTerm, status: "failed", grade: "F" });
                } else if (unattended.has(code)) {
                    records.push({ courseCode: code, term: regularTerm, status: "unattended", grade: "FA" });
                } else if (failedThenPassed.has(code)) {
                    records.push({ courseCode: code, term: regularTerm, status: "failed", grade: "F" });
                    records.push({
                        courseCode: code,
                        term: await term(academicYear, "First Makeup"),
                        status: "completed",
                        grade: "C",
                    });
                    passed.add(code);
                } else if (passedInSummer.has(code)) {
                    // Req 55: gives the transcript a Summer term for this year.
                    records.push({ courseCode: code, term: regularTerm, status: "failed", grade: "F" });
                    records.push({
                        courseCode: code,
                        term: await term(academicYear, "Summer"),
                        status: "completed",
                        grade: "C+",
                    });
                    passed.add(code);
                } else if (passedInSecondMakeup.has(code)) {
                    // Req 55: gives the transcript First and Second Makeup terms for this year.
                    records.push({ courseCode: code, term: regularTerm, status: "failed", grade: "F" });
                    records.push({
                        courseCode: code,
                        term: await term(academicYear, "First Makeup"),
                        status: "failed",
                        grade: "F",
                    });
                    records.push({
                        courseCode: code,
                        term: await term(academicYear, "Second Makeup"),
                        status: "completed",
                        grade: "D",
                    });
                    passed.add(code);
                } else if (!current.includes(code)) {
                    records.push({
                        courseCode: code,
                        term: regularTerm,
                        status: "completed",
                        grade: grades[gradeIndex++ % grades.length],
                    });
                    passed.add(code);
                }
            }
        }

        for (const code of [
            ...failed,
            ...unattended,
            ...failedThenPassed,
            ...passedInSummer,
            ...passedInSecondMakeup,
        ]) {
            if (!records.some((record) => record.courseCode === code)) {
                throw new Error(`${plan.student.email}: ${code} is not a past course the student could take`);
            }
        }

        for (const code of current) {
            const missing = catalogueCourse(code).prerequisites.filter((prerequisite) => !passed.has(prerequisite));
            if (missing.length > 0) {
                throw new Error(`${plan.student.email}: ${code} needs ${missing.join(", ")} first`);
            }
            records.push({ courseCode: code, term: currentTerm, status: "current" });
        }

        await AcademicRecord.deleteMany({ student: plan.student._id });
        await AcademicRecord.insertMany(
            records.map((record) => ({
                student: plan.student._id,
                course: getCourse(record.courseCode)._id,
                term: record.term._id,
                status: record.status,
                grade: record.grade,
            })),
        );

        const completedHours = [...passed].reduce((total, code) => total + getCourse(code).creditHours, 0);
        await User.updateOne({ _id: plan.student._id }, { $set: { "student.completedHours": completedHours } });
    }

    console.log(`Seeded academic records for ${plans.length} students.`);
}
