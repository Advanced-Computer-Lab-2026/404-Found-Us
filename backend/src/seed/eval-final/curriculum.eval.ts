import { Course, type CourseDocument } from "../../modules/courses/Course.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { seedAcademicRecords, type RecordPlan } from "./records.eval.js";
import { COURSE_CATALOGUE } from "./courses.eval.js";
import { EVAL_PASSWORD } from "./users.eval.js";

/**
 * What the Requirements.xlsx "Evaluation DB" and "MET and DMET Curriculum" sheets add on
 * top of the base data:
 *   - 10 electives (curriculum sheet: "CSEN/DMET xxxx", 2/2/0 hours, no prerequisites)
 *   - session hours for every catalogue course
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
    const added: UserDocument[] = [];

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

    // A semester-7 normal student in good standing: every course of semesters 1-6 passed.
    const salma = await upsertStudent(
        "salma.mahran@student.guc.edu.eg",
        "Salma Mahran",
        "Normal Student",
        {
            studentId: "61-11050",
            studentType: "Normal",
            major: "CS",
            currentSemester: 7,
            academicStanding: "Good Academic Standing",
            gpa: 1.9,
            workflow: { status: "Not Started", termId: term._id },
        },
        password,
    );
    normalPlans.push({ student: salma });
    added.push(salma);

    await seedAcademicRecords(term, courses, normalPlans);

    console.log(`Curriculum: ${ELECTIVES.length} electives, ${added.length} students added`);
    return added;
}
