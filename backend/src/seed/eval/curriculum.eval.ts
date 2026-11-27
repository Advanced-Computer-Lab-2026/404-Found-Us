import { Course, type CourseDocument } from "../../modules/courses/Course.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { AcademicRecord } from "../../modules/records/AcademicRecord.js";
import { hashSecret } from "../../utils/hash.js";
import { seedAcademicRecords, type RecordPlan } from "./records.eval.js";
import { COURSE_CATALOGUE } from "./courses.eval.js";
import { EVAL_PASSWORD } from "./users.eval.js";

/**
 * What the Requirements.xlsx "Evaluation DB" and "MET and DMET Curriculum" sheets add on
 * top of the base data:
 *   - 10 electives (curriculum sheet: "CSEN/DMET xxxx", 2/2/0 hours, no prerequisites)
 *   - session hours for every catalogue course
 *   - advising14-16: semester-8 bachelor-eligibility cases (Req 59), records only
 *   - advising17 (exit exam) and advising18 (extra hours), used by scenarios.eval.ts
 *   - normal2-8: CS semester 3 like normal1, for templates and swaps
 */

const ELECTIVES: [code: string, name: string, semester: 9 | 10][] = [
    ["CSEN 911", "Machine Learning", 9],
    ["CSEN 912", "Cloud Computing", 9],
    ["CSEN 913", "Natural Language Processing", 9],
    ["DMET 911", "Game Development", 9],
    ["DMET 912", "Augmented and Virtual Reality", 9],
    ["CSEN 1011", "Distributed Systems", 10],
    ["CSEN 1012", "Blockchain Technologies", 10],
    ["DMET 1011", "Human-Computer Interaction", 10],
    ["DMET 1012", "Speech Processing", 10],
    ["DMET 1013", "Data Visualization", 10],
];

// Each failed course has no dependants in semesters 1-7, so no other course
// goes missing and calculate() gives the intended reason.
const BACHELOR_CASES = [
    // Eligible under the exception: 2 unresolved failures from semesters 1-6.
    {
        n: 14,
        fullName: "Yassin Hatem Soliman",
        studentId: "61-09314",
        major: "CS",
        gpa: 3.2,
        standing: "Good Academic Standing",
        advisor: "advisor2@guc.edu.eg",
        reasons: ["Failed courses"],
        failed: ["CSEN 603", "MNGT 601"],
    },
    // Not eligible: 3 unresolved failures.
    {
        n: 15,
        fullName: "Farida Osama Galal",
        studentId: "61-09315",
        major: "CS",
        gpa: 3.95,
        standing: "Probation",
        advisor: "advisor3@guc.edu.eg",
        reasons: ["Probation", "Failed courses"],
        failed: ["ENGD 301", "EDPT 201", "MNGT 601"],
    },
    // Not eligible: Research Paper Writing (RPW 401) not passed.
    {
        n: 16,
        fullName: "Adham Walid Sabry",
        studentId: "61-09316",
        major: "DMET",
        gpa: 2.7,
        standing: "Good Academic Standing",
        advisor: "advisor5@guc.edu.eg",
        reasons: ["Failed courses"],
        failed: ["RPW 401"],
    },
] as const;

//   advising17 - exit-exam candidate: DMET 703 failed and its prerequisite DMET 603
//                left without a record, so no plan term can hold DMET 703 (Req 108).
//   advising18 - extra-hours examples (Req 83-102); no failures, so nothing is mandatory.
//   advising19 - bachelor happy case (Req 59/60): CS 7, every semester 1-6 course and all
//                four English courses passed, so "Eligible for bachelor project.".
const EXTRA_ADVISING = [
    {
        n: 17,
        fullName: "Tamer Nabil Hegazy",
        studentId: "61-09317",
        major: "DMET",
        semester: 8,
        gpa: 2.4,
        advisor: "advisor1@guc.edu.eg",
        reasons: ["Failed courses"],
        failed: ["DMET 703"],
        wallet: 0,
    },
    {
        n: 18,
        fullName: "Rana Ehab Mostafa",
        studentId: "58-11040",
        major: "CS",
        semester: 9,
        gpa: 2.0,
        advisor: "advisor4@guc.edu.eg",
        reasons: ["Unattended courses"],
        failed: [],
        wallet: 10000,
    },
    {
        n: 19,
        fullName: "Hazem Mohamed Fathy",
        studentId: "58-11041",
        major: "CS",
        semester: 7,
        gpa: 2.3,
        advisor: "advisor3@guc.edu.eg",
        reasons: ["Bachelor project"],
        failed: [],
        wallet: 10000, // to pay for the accompanying courses live
    },
] as const;

// Seven normal students, CS semester 3 like normal1 (the standard templates are CS
// semester 3, groups 1-6). scenarios.eval.ts assigns their groups through Req 30.
const NORMAL_STUDENTS = [
    { n: 2, fullName: "Mohamed Adel Saber", studentId: "64-00006" },
    { n: 3, fullName: "Jana Sameh Wahba", studentId: "64-00007" },
    { n: 4, fullName: "Ali Hany Zaki", studentId: "64-00008" },
    { n: 5, fullName: "Habiba Yasser Fouad", studentId: "64-00009" },
    { n: 6, fullName: "Marwan Ihab Gaber", studentId: "64-00010" },
    { n: 7, fullName: "Lina Karim Sobhy", studentId: "64-00011" },
    { n: 8, fullName: "Omar Tarek Nasr", studentId: "64-00012" },
] as const;

const SEMESTER_3 = ["MATH 301", "PHYSp 301", "PHYSt 301", "ELCT 301", "CSEN 301", "CPS 402", "DE 303"];

async function upsertStudent(
    email: string,
    fullName: string,
    role: "Advising Student" | "Normal Student",
    student: Record<string, unknown>,
    password: string,
): Promise<UserDocument> {
    let user: UserDocument | null = await User.findOne({ email });
    if (user) user.set({ fullName, role, isActive: true, password, student });
    else user = new User({ email, fullName, role, password, student });
    await user.save();
    return user;
}

/** Returns the students it added, for the account list. */
export async function seedEvalCurriculum(): Promise<UserDocument[]> {
    for (const [courseCode, courseName, semester] of ELECTIVES) {
        await Course.findOneAndUpdate(
            { courseCode },
            {
                $set: {
                    courseName,
                    creditHours: 4,
                    lectureHours: 2,
                    tutorialHours: 2,
                    labHours: 0,
                    courseType: "elective",
                    // "General", not a major faculty: every check that builds a student's
                    // required curriculum (graduation planner, extra-hours "graduating within a
                    // year") takes all courses of CSEN/DMET and of majorFaculties() (CSEN, CS,
                    // MET) as required. The ELEC placeholders stand for the two elective slots;
                    // these are the optional pool that fills them.
                    faculty: "General",
                    recommendedSemester: semester,
                    offeringSeason: semester === 9 ? "Winter" : "Spring",
                    prerequisites: [],
                },
            },
            { upsert: true, runValidators: true },
        );
    }

    // Lecture/tutorial/lab hours from the catalogue table, so slot rules can be checked.
    for (const entry of COURSE_CATALOGUE) {
        const [lectureHours, tutorialHours, labHours] = entry.hours;
        await Course.updateOne(
            { courseCode: entry.courseCode },
            { $set: { lectureHours, tutorialHours, labHours } },
        );
    }

    const term = await AcademicTerm.findOne({ isActive: true });
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg" });
    if (!term || !coordinator) throw new Error("seedEvalCurriculum runs after the base data");

    const courses = new Map<string, CourseDocument>(
        (await Course.find()).map((course) => [course.courseCode, course]),
    );
    const password = await hashSecret(EVAL_PASSWORD);
    const plans: RecordPlan[] = [];
    const added: UserDocument[] = [];
    const advisorOf = async (email: string) => {
        const advisor = await User.findOne({ email, role: "Advisor" });
        if (!advisor) throw new Error(`Missing ${email}`);
        return advisor;
    };

    for (const item of BACHELOR_CASES) {
        const advisor = await advisorOf(item.advisor);
        const user = await upsertStudent(
            `advising${item.n}@student.guc.edu.eg`,
            item.fullName,
            "Advising Student",
            {
                studentId: item.studentId,
                studentType: "Advising",
                major: item.major,
                currentSemester: 8,
                academicStanding: item.standing,
                gpa: item.gpa,
                assignedAdvisorId: advisor._id,
                advisorHistory: [
                    { advisorId: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() },
                ],
                workflow: { status: "Not Started", termId: term._id },
                advisingReasons: [...item.reasons],
            },
            password,
        );
        plans.push({ student: user, failed: [...item.failed] });
        added.push(user);
    }

    for (const item of EXTRA_ADVISING) {
        const advisor = await advisorOf(item.advisor);
        const user = await upsertStudent(
            `advising${item.n}@student.guc.edu.eg`,
            item.fullName,
            "Advising Student",
            {
                studentId: item.studentId,
                studentType: "Advising",
                major: item.major,
                currentSemester: item.semester,
                academicStanding: "Good Academic Standing",
                gpa: item.gpa,
                walletBalance: item.wallet,
                assignedAdvisorId: advisor._id,
                advisorHistory: [
                    { advisorId: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() },
                ],
                workflow: { status: "Not Started", termId: term._id },
                advisingReasons: [...item.reasons],
            },
            password,
        );
        plans.push({ student: user, failed: [...item.failed] });
        added.push(user);
    }

    const normalPlans: RecordPlan[] = [];
    for (const item of NORMAL_STUDENTS) {
        const user = await upsertStudent(
            `normal${item.n}@student.guc.edu.eg`,
            item.fullName,
            "Normal Student",
            {
                studentId: item.studentId,
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                gpa: 1.9,
                workflow: { status: "Schedule Assigned", termId: term._id },
            },
            password,
        );
        // Taking the full semester-3 load, as the templates give them.
        normalPlans.push({ student: user, current: SEMESTER_3 });
        added.push(user);
    }

    await seedAcademicRecords(term, courses, [...plans, ...normalPlans]);

    // advising17: drop the DMET 603 pass so DMET 703 cannot be placed in any plan term.
    const advising17 = await User.findOne({ email: "advising17@student.guc.edu.eg" });
    const dmet603 = courses.get("DMET 603");
    if (advising17 && dmet603)
        await AcademicRecord.deleteMany({ student: advising17._id, course: dmet603._id });

    console.log(`Curriculum: ${ELECTIVES.length} electives, ${added.length} students added`);
    return added;
}
