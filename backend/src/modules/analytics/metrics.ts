import { z } from "zod";
import { ALL_ROLES, type UserDocument, type UserRole } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import {
    getCourseEnrolment,
    getFailRate,
    getGradeDistribution,
    getTopFailedCourses,
} from "./metrics.course.js";
import { getStudentsPerAdvisor, getUsersByRole } from "./metrics.staff.js";
import { majorLabel } from "../offerings/offeringEligibility.js";
import { getActiveTerm, UNIVERSITY_TIME_ZONE } from "../terms/term.utils.js";
import {
    getAdvisingReasons,
    getAdvisingStatusCounts,
    getAverageGpa,
    getStudentsByStanding,
    getStudentsNotStarted,
    getStudentsWithFailedCourses,
    type StudentFilter,
} from "./metrics.student.js";

// The metric catalogue: every question the AI can answer. The AI only picks a
// metric and fills in its values; each metric's run() computes the numbers by
// calling the query functions in metrics.course.ts and metrics.staff.ts.

// One answer, in the shape the Ask Your Analytics page already shows.
export interface AnalyticsAnswer {
    title: string;
    term?: string;
    summary: string;
    columns?: string[];
    rows?: (string | number)[][];
}

// The logged-in user; student metrics use it for "my students".
export type AskingUser = Pick<UserDocument, "_id" | "role">;

interface MetricDefinition<S extends z.ZodType> {
    name: string;
    description: string; // the AI reads this to choose the metric
    parameters: Record<string, unknown>; // the values as JSON Schema, sent to the AI
    params: S; // checks the values the AI sent before anything runs
    roles: readonly UserRole[];
    run(params: z.infer<S>, user: AskingUser): Promise<AnalyticsAnswer>;
}

export interface Metric {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    roles: readonly UserRole[];
    // null when the AI's values do not match the metric's params
    parseAndRun(input: unknown, user: AskingUser): Promise<AnalyticsAnswer> | null;
    // what is wrong with the AI's values, in words for the user; empty when they are fine
    problems(input: unknown): string[];
}

function defineMetric<S extends z.ZodType>(metric: MetricDefinition<S>): Metric {
    return {
        name: metric.name,
        description: metric.description,
        parameters: metric.parameters,
        roles: metric.roles,
        parseAndRun(input, user) {
            const parsed = metric.params.safeParse(input);
            return parsed.success ? metric.run(parsed.data, user) : null;
        },
        problems(input) {
            const parsed = metric.params.safeParse(input);
            return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
        },
    };
}

// Course codes are stored as "CSEN 601"; accept "csen601" and "CSEN 601" alike.
async function findCourse(code: string) {
    const match = /^([a-z]+)\s*(\d+)$/i.exec(code.trim());
    if (!match) return null;
    return Course.findOne({ courseCode: new RegExp(`^${match[1]}\\s*${match[2]}$`, "i") });
}

function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Terms are named "Winter 2026"; an empty name means the active term.
function findTerm(name: string) {
    if (!name.trim()) return AcademicTerm.findOne({ isActive: true });
    return AcademicTerm.findOne({ name: new RegExp(`^${escapeRegex(name.trim())}$`, "i") });
}

// "1 student", "4 students"
function count(amount: number, word: string): string {
    return `${amount} ${word}${amount === 1 ? "" : "s"}`;
}

function notFound(summary: string): AnalyticsAnswer {
    return { title: "Nothing found", summary };
}

const TERM_NAME = {
    type: "string",
    description: 'Term name exactly as listed, e.g. "Winter 2026". Empty string for the active term.',
};

const COURSE_AND_TERM = {
    type: "object",
    properties: {
        courseCode: { type: "string", description: 'Course code, e.g. "CSEN 601"' },
        termName: TERM_NAME,
    },
    required: ["courseCode", "termName"],
};
const courseAndTermParams = z.object({ courseCode: z.string(), termName: z.string() });

// The same three values for every student metric.
const STUDENT_GROUP = {
    type: "object",
    properties: {
        whose: {
            type: "string",
            enum: ["mine", "all"],
            description:
                'Advisors only. "mine" only when the question says my or mine. Otherwise "all".',
        },
        major: {
            type: "string",
            enum: ["CS", "MET", "DMET", "ALL"],
            description: '"MET" and "CS" are the same major. ALL for every major.',
        },
        semester: {
            type: "integer",
            description: "Current semester 1 to 10, or 0 for every semester",
        },
    },
    required: ["whose", "major", "semester"],
};
const studentGroupParams = z.object({
    whose: z.enum(["mine", "all"]),
    major: z.enum(["CS", "MET", "DMET", "ALL"]),
    // semester: z.number().int().min(0).max(10),
    semester: z
        .number()
        .int()
        .min(0, "The semester must be between 1 and 10.")
        .max(10, "The semester must be between 1 and 10."),
});
const STUDENT_METRIC_ROLES = ["Administrator", "Coordinator", "Advisor"] as const;

// The student group plus the student type, for metrics that count both normal and
// advising students (the advising metrics count advising students only).
const STUDENT_GROUP_WITH_TYPE = {
    ...STUDENT_GROUP,
    properties: {
        ...STUDENT_GROUP.properties,
        studentType: {
            type: "string",
            // enum: ["NORMAL", "ADVISING", "ALL"],
            // description: "NORMAL for normal students, ADVISING for advising students, ALL for both.",
            enum: ["ALL", "NORMAL", "ADVISING"],
            description:
                'ALL unless the question says "normal" or "advising". NORMAL only when it says normal; ADVISING only when it says advising.',
        },
    },
    required: [...STUDENT_GROUP.required, "studentType"],
};
const studentGroupWithTypeParams = studentGroupParams.extend({
    studentType: z.enum(["ALL", "NORMAL", "ADVISING"]),
});
const STUDENT_TYPES = {
    NORMAL: { role: "Normal Student", word: "normal" },
    ADVISING: { role: "Advising Student", word: "advising" },
} as const;

// Turns the AI's values into a StudentFilter. "mine" narrows only for advisors.
// Students are stored with major "CS", which users also call "MET".
// function studentGroup(params: z.infer<typeof studentGroupParams>, user: AskingUser) {
function studentGroup(
    params: z.infer<typeof studentGroupParams> & { studentType?: "NORMAL" | "ADVISING" | "ALL" },
    user: AskingUser,
) {
    // const mine = user.role === "Advisor" && params.whose === "mine";
    const advisor = user.role === "Advisor";
    const mine = advisor && params.whose === "mine";
    const major =
        params.major === "ALL" ? undefined : params.major === "MET" ? "CS" : params.major;
    // const type =
    //     params.studentType && params.studentType !== "ALL"
    //         ? STUDENT_TYPES[params.studentType]
    //         : undefined;
    // Advisors only ever see advising students in the app, so they only count those.
    const type = advisor
        ? STUDENT_TYPES.ADVISING
        : params.studentType && params.studentType !== "ALL"
          ? STUDENT_TYPES[params.studentType]
          : undefined;
    const filter: StudentFilter = {
        ...(major ? { major } : {}),
        ...(params.semester > 0 ? { semester: params.semester } : {}),
        ...(mine ? { advisorId: user._id } : {}),
        ...(type ? { type: type.role } : {}),
    };
    // e.g. "advising MET students in semester 5" or "students"
    const label = [
        // type ? type.word : "",
        // an advisor's own students are all advising, so "your 4 students" is enough
        type && !mine ? type.word : "",
        major ? majorLabel(major) : "",
        "students",
        params.semester > 0 ? `in semester ${params.semester}` : "",
    ]
        .filter(Boolean)
        .join(" ");
    return {
        filter,
        mine,
        label,
        // "your MET students" / "MET students"
        group: mine ? `your ${label}` : label,
        // "your 4 students" / "the 19 students"
        ofTotal: (total: number, noun = label) => `${mine ? "your" : "the"} ${total} ${noun}`,
        // "2 of your students" / "2 students" / "1 MET student"
        some: (amount: number) =>
            mine
                ? `${amount} of your ${label}`
                : `${amount} ${amount === 1 ? label.replace("students", "student") : label}`,
        // Added to the summary when someone without assigned students asks about "mine".
        // note:
        //     params.whose === "mine" && user.role !== "Advisor"
        //         ? ` ${user.role}s don't have assigned students, so this counts all students.`
        //         : "",
        // Added to the summary when the question asked for students this user can't count.
        note: [
            params.whose === "mine" && !advisor
                ? ` ${user.role}s don't have assigned students, so this counts all students.`
                : "",
            advisor && params.studentType === "NORMAL"
                ? " Advisors can only see advising students, so this counts advising students."
                : "",
        ].join(""),
    };
}

// Calendar days from today to the deadline, both in university time.
function daysUntil(deadline: Date): number {
    const day = (date: Date) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: UNIVERSITY_TIME_ZONE }).format(date);
    return Math.round((Date.parse(day(deadline)) - Date.parse(day(new Date()))) / 86_400_000);
}

// "is in 5 days", "is today", "passed 9 days ago"
function deadlineText(deadline: Date): string {
    const days = daysUntil(deadline);
    if (days > 0) return `is in ${count(days, "day")}`;
    if (days === 0) return "is today";
    return `passed ${count(-days, "day")} ago`;
}

const failRate = defineMetric({
    name: "fail_rate",
    description:
        "Share of students who failed one course in one term, out of those who finished it. Use for fail rate, pass rate or how many failed one course. Not for comparing courses: use failed_courses_top.",
    parameters: COURSE_AND_TERM,
    params: courseAndTermParams,
    roles: ["Administrator", "Coordinator"],
    async run({ courseCode, termName }) {
        const course = await findCourse(courseCode);
        if (!course) return notFound(`There is no course with the code ${courseCode}.`);
        const term = await findTerm(termName);
        if (!term) return notFound(`There is no term called ${termName}.`);

        const result = await getFailRate(course._id, term._id);
        if (result.total === 0) {
            return notFound(`No students finished ${course.courseCode} in ${term.name}.`);
        }
        const percent = Math.round(result.failRatePercent ?? 0);
        return {
            title: `Fail rate for ${course.courseCode}`,
            term: term.name,
            summary: `${percent}% fail rate · ${result.failed} failed · ${result.completed} completed`,
            columns: ["Failed", "Completed", "Fail rate"],
            rows: [[result.failed, result.completed, `${percent}%`]],
        };
    },
});

const failedCoursesTop = defineMetric({
    name: "failed_courses_top",
    description:
        "The 5 courses with the most failed students in one term. Use for which courses had the most failures.",
    parameters: {
        type: "object",
        properties: { termName: TERM_NAME },
        required: ["termName"],
    },
    params: z.object({ termName: z.string() }),
    roles: ["Administrator", "Coordinator"],
    async run({ termName }) {
        const term = await findTerm(termName);
        if (!term) return notFound(`There is no term called ${termName}.`);

        const rows = await getTopFailedCourses(term._id);
        const first = rows[0];
        if (!first) return notFound(`No failures are recorded for ${term.name}.`);
        return {
            title: "Courses with the most failures",
            term: term.name,
            summary: `${first.courseCode ?? "Unknown course"} had the most failures, with ${count(first.failedStudents, "student")}.`,
            columns: ["Course", "Students who failed"],
            rows: rows.map((row) => [row.courseCode ?? "Unknown course", row.failedStudents]),
        };
    },
});

const courseEnrolment = defineMetric({
    name: "course_enrolment",
    description:
        "How many students are currently taking one course in one term. Use for enrolment or how many students take a course.",
    parameters: COURSE_AND_TERM,
    params: courseAndTermParams,
    roles: ["Administrator", "Coordinator"],
    async run({ courseCode, termName }) {
        const course = await findCourse(courseCode);
        if (!course) return notFound(`There is no course with the code ${courseCode}.`);
        const term = await findTerm(termName);
        if (!term) return notFound(`There is no term called ${termName}.`);

        const { enrolledStudents } = await getCourseEnrolment(course._id, term._id);
        return {
            title: `Enrolment in ${course.courseCode}`,
            term: term.name,
            summary: `${count(enrolledStudents, "student")} ${enrolledStudents === 1 ? "is" : "are"} taking ${course.courseCode} in ${term.name}.`,
            columns: ["Course", "Students enrolled"],
            rows: [[course.courseCode, enrolledStudents]],
        };
    },
});

const gradeDistribution = defineMetric({
    name: "grade_distribution",
    description:
        "How many students got each letter grade in one course in one term. Use for grade spread or grade distribution.",
    parameters: COURSE_AND_TERM,
    params: courseAndTermParams,
    roles: ["Administrator", "Coordinator"],
    async run({ courseCode, termName }) {
        const course = await findCourse(courseCode);
        if (!course) return notFound(`There is no course with the code ${courseCode}.`);
        const term = await findTerm(termName);
        if (!term) return notFound(`There is no term called ${termName}.`);

        const rows = await getGradeDistribution(course._id, term._id);
        const top = rows.reduce<(typeof rows)[number] | undefined>(
            (best, row) => (!best || row.students > best.students ? row : best),
            undefined,
        );
        if (!top) return notFound(`No grades are recorded for ${course.courseCode} in ${term.name}.`);
        return {
            title: `Grade spread for ${course.courseCode}`,
            term: term.name,
            summary: `${top.grade} was the most common grade, with ${count(top.students, "student")}.`,
            columns: ["Grade", "Students"],
            rows: rows.map((row) => [row.grade, row.students]),
        };
    },
});

const studentsPerAdvisor = defineMetric({
    name: "students_per_advisor",
    description:
        "How many students each advisor is assigned. Use for advisor workload or which advisors have the most students.",
    parameters: {
        type: "object",
        properties: {
            major: {
                type: "string",
                enum: ["CS", "MET", "DMET", "ALL"],
                description: '"MET" and "CS" are the same major. ALL for every major.',
            },
        },
        required: ["major"],
    },
    params: z.object({ major: z.enum(["CS", "MET", "DMET", "ALL"]) }),
    roles: ["Administrator", "Coordinator"],
    async run(params) {
        const major =
            params.major === "ALL" ? undefined : params.major === "MET" ? "CS" : params.major;
        const students = major ? `${majorLabel(major)} students` : "students";
        const rows = await getStudentsPerAdvisor(major);
        const first = rows[0];
        if (!first) return notFound(`No ${students} are assigned to an advisor.`);
        return {
            title: "Students per advisor",
            summary: `${first.advisorName} has the most ${students}, with ${first.students}.`,
            columns: ["Advisor", "Students"],
            rows: rows.map((row) => [row.advisorName, row.students]),
        };
    },
});

const usersByRole = defineMetric({
    name: "users_by_role",
    description:
        "How many user accounts exist for each role. Use for counts of users, coordinators, advisors or students.",
    parameters: {
        type: "object",
        properties: {
            role: {
                type: "string",
                enum: [...ALL_ROLES, "ALL"],
                description: "One role, or ALL for every role",
            },
            status: { type: "string", enum: ["active", "inactive", "all"] },
        },
        required: ["role", "status"],
    },
    params: z.object({
        // ALL_ROLES is a plain array, so it is checked with refine instead of z.enum
        role: z
            .string()
            .refine((value) => value === "ALL" || (ALL_ROLES as readonly string[]).includes(value)),
        status: z.enum(["active", "inactive", "all"]),
    }),
    roles: ["Administrator"],
    async run({ role, status }) {
        const isActive = status === "all" ? undefined : status === "active";
        const rows = await getUsersByRole(role === "ALL" ? undefined : role, isActive);
        const total = rows.reduce((sum, row) => sum + row.users, 0);
        const which = status === "all" ? "" : `${status} `;
        return {
            title: "Users by role",
            summary:
                `${total === 1 ? "There is" : "There are"} ` +
                count(total, role === "ALL" ? `${which}user account` : `${which}${role} account`) +
                ".",
            columns: ["Role", "Users"],
            rows: rows.map((row) => [row.role, row.users]),
        };
    },
});

const studentsByStanding = defineMetric({
    name: "students_by_standing",
    description:
        "How many students are in good academic standing and on probation. Use for probation or academic standing questions.",
    // No student type here: probation applies to advising students only.
    parameters: STUDENT_GROUP,
    params: studentGroupParams,
    // parameters: STUDENT_GROUP_WITH_TYPE,
    // params: studentGroupWithTypeParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, group, ofTotal, note } = studentGroup(params, user);
        const result = await getStudentsByStanding(filter);
        if (result.total === 0) return notFound(`No ${group} match this question.`);
        return {
            title: "Academic standing",
            summary: `${result.probation} of ${ofTotal(result.total)} ${result.probation === 1 ? "is" : "are"} on probation.${note}`,
            columns: ["Standing", "Students"],
            rows: [
                ["Good academic standing", result.good],
                ["Probation", result.probation],
            ],
        };
    },
});

const averageGpa = defineMetric({
    name: "avg_gpa",
    description:
        "The average GPA of a group of students. Use for average GPA questions. GPA uses the German scale: lower is better.",
    // parameters: STUDENT_GROUP,
    // params: studentGroupParams,
    parameters: STUDENT_GROUP_WITH_TYPE,
    params: studentGroupWithTypeParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, group, ofTotal, note } = studentGroup(params, user);
        const result = await getAverageGpa(filter);
        // if (result.average === null) return notFound(`No GPA is recorded for ${group}.`);
        if (result.average === null) {
            return notFound(`${group.startsWith("your") ? "None of" : "No"} ${group} have a GPA.${note}`);
        }
        return {
            title: "Average GPA",
            summary: `The average GPA of ${ofTotal(result.students)} is ${result.average} (lower is better).${note}`,
            columns: ["Average GPA", "Students counted"],
            rows: [[result.average, result.students]],
        };
    },
});

const advisingStatusCounts = defineMetric({
    name: "advising_status_counts",
    description:
        "How many advising students are at each advising step (Not Started, Draft, ... Processed). Use for advising progress questions.",
    parameters: STUDENT_GROUP,
    params: studentGroupParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, group, ofTotal, label, note } = studentGroup(params, user);
        const rows = await getAdvisingStatusCounts(filter);
        const total = rows.reduce((sum, row) => sum + row.students, 0);
        if (total === 0) return notFound(`No advising students among ${group}.`);
        const processed = rows.find((row) => row.status === "Processed")?.students ?? 0;
        return {
            title: "Advising progress",
            // summary: `${processed} of ${ofTotal(total, `advising ${label}`)} ${processed === 1 ? "has" : "have"} a processed schedule.${note}`,
            // (for an advisor the label already starts with "advising")
            summary: `${processed} of ${ofTotal(total, label.startsWith("advising") ? label : `advising ${label}`)} ${processed === 1 ? "has" : "have"} a processed schedule.${note}`,
            columns: ["Advising step", "Students"],
            rows: rows.map((row) => [row.status, row.students]),
        };
    },
});

const notStartedBeforeDeadline = defineMetric({
    name: "not_started_before_deadline",
    description:
        "Advising students who have not started advising, and the days left before the advising deadline. Use for who has not started or is late.",
    parameters: STUDENT_GROUP,
    params: studentGroupParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, mine, some, note } = studentGroup(params, user);
        const term = await getActiveTerm();
        const students = await getStudentsNotStarted(filter);
        const deadline = term?.advisingDeadline
            ? ` The advising deadline ${deadlineText(term.advisingDeadline)}.`
            : "";
        return {
            title: "Not started advising",
            ...(term ? { term: term.name } : {}),
            summary: `${some(students.length)} ${students.length === 1 ? "has" : "have"} not started advising.${deadline}${note}`,
            // Names only for the advisor's own students
            columns: mine ? ["Student", "Student ID"] : ["Not started"],
            rows: mine
                ? students.map((student) => [student.fullName, student.studentId])
                : [[students.length]],
        };
    },
});

const studentsWithFailedCourses = defineMetric({
    name: "students_with_failed_courses",
    description:
        "Students with a failed or unattended course they have not passed since. Use for who has courses to retake.",
    parameters: STUDENT_GROUP,
    params: studentGroupParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, mine, some, note } = studentGroup(params, user);
        const students = await getStudentsWithFailedCourses(filter);
        return {
            title: "Courses to retake",
            summary: `${some(students.length)} ${students.length === 1 ? "has" : "have"} a failed or unattended course to retake.${note}`,
            // Names only for the advisor's own students
            columns: mine ? ["Student", "Student ID", "Courses"] : ["Students with a course to retake"],
            rows: mine
                ? students.map((student) => [student.fullName, student.studentId, student.courses.join(", ")])
                : [[students.length]],
        };
    },
});

const advisingReasons = defineMetric({
    name: "advising_reasons",
    description:
        "Why students are advising students (failed courses, unattended courses, probation, transfer). Use for reasons for advising.",
    parameters: STUDENT_GROUP,
    params: studentGroupParams,
    roles: STUDENT_METRIC_ROLES,
    async run(params, user) {
        const { filter, group, note } = studentGroup(params, user);
        const rows = await getAdvisingReasons(filter);
        const first = rows[0];
        if (!first) return notFound(`No advising reasons are recorded for ${group}.`);
        return {
            title: "Reasons for advising",
            summary: `The most common reason among ${group} is "${first.reason}" (${count(first.students, "student")}).${note}`,
            columns: ["Reason", "Students"],
            rows: rows.map((row) => [row.reason, row.students]),
        };
    },
});

export const METRICS: Metric[] = [
    failRate,
    failedCoursesTop,
    courseEnrolment,
    gradeDistribution,
    studentsPerAdvisor,
    usersByRole,
    studentsByStanding,
    averageGpa,
    advisingStatusCounts,
    notStartedBeforeDeadline,
    studentsWithFailedCourses,
    advisingReasons,
];
