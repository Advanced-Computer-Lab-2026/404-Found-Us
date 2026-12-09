import mongoose from "mongoose";
import { Course, type IElectiveProfile } from "../modules/courses/Course.js";
import {
    CourseOffering,
    type Day,
    type IOfferingGroup,
} from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { User } from "../modules/users/User.js";
import { ElectiveWindow } from "../modules/electives/ElectiveWindow.js";
import { ElectivePriority } from "../modules/electives/ElectivePriority.js";
import {
    ElectiveSurveyQuestion,
    type IElectiveSurveyQuestion,
} from "../modules/electives/ElectiveSurveyQuestion.js";
import { hashSecret } from "../utils/hash.js";

/**
 * Req 129-143: the elective data that is hardcoded in the database instead of
 * managed in the app (see the "Seeded Elective Data" sheet): ten tagged
 * electives with published offerings in the active term, which of them the
 * faculty wants filled, the selection window and the survey questions. Plus a
 * 9th-semester Normal Student to try the feature with.
 *
 * Every write is an upsert, so running it again changes nothing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const ELECTIVE_STUDENT_EMAIL = "normal9@student.guc.edu.eg";

interface ElectiveSeed {
    code: string;
    name: string;
    prerequisites: string[];
    profile: IElectiveProfile;
    /** Students already in it, of the 50 seats: sets how full it looks. */
    enrolled: number;
    flaggedPriority?: boolean;
    targetEnrollment: number;
    lecture: [Day, string, string];
}

function profile(
    description: string,
    topicAreas: string[],
    teachingStyle: IElectiveProfile["teachingStyle"],
    assessmentStyle: IElectiveProfile["assessmentStyle"],
    workload: IElectiveProfile["workload"],
    relatedCourses: string[],
): IElectiveProfile {
    return { description, topicAreas, teachingStyle, assessmentStyle, workload, relatedCourses };
}

const ELECTIVES: ElectiveSeed[] = [
    {
        code: "CSEN 1076",
        name: "Natural Language Processing",
        prerequisites: ["CSEN 301"],
        profile: profile(
            "How computers read and produce human language: language models, parsing, translation and chatbots, with a research paper as the term project.",
            ["AI"],
            "research-based",
            "projects",
            "heavy",
            ["MATH 401", "CSEN 502"],
        ),
        enrolled: 41,
        targetEnrollment: 45,
        lecture: ["Sunday", "08:30", "10:00"],
    },
    {
        code: "CSEN 1085",
        name: "Machine Learning",
        prerequisites: ["MATH 401"],
        profile: profile(
            "Supervised and unsupervised learning, neural networks and model evaluation, built hands-on in Python notebooks.",
            ["AI", "Data"],
            "project-based",
            "mixed",
            "heavy",
            ["MATH 301", "CSEN 301"],
        ),
        enrolled: 50,
        targetEnrollment: 50,
        lecture: ["Monday", "10:15", "11:45"],
    },
    {
        code: "CSEN 1042",
        name: "Cloud Computing",
        prerequisites: ["CSEN 503"],
        profile: profile(
            "Virtualisation, containers and deploying scalable services on a public cloud, practised in weekly labs.",
            ["Networks"],
            "lab-based",
            "projects",
            "medium",
            ["CSEN 602"],
        ),
        enrolled: 30,
        targetEnrollment: 45,
        lecture: ["Tuesday", "12:00", "13:30"],
    },
    {
        code: "CSEN 1095",
        name: "Ethical Hacking",
        prerequisites: ["CSEN 503"],
        profile: profile(
            "Finding and fixing vulnerabilities in web apps, networks and systems, in a legal lab environment.",
            ["Security"],
            "lab-based",
            "assignments",
            "medium",
            ["CSEN 602"],
        ),
        enrolled: 38,
        targetEnrollment: 45,
        lecture: ["Wednesday", "08:30", "10:00"],
    },
    {
        code: "CSEN 1068",
        name: "Blockchain Technologies",
        prerequisites: [],
        profile: profile(
            "Cryptographic foundations of blockchains, consensus protocols and smart contracts, with a written final exam.",
            ["Security", "Networks"],
            "theory-based",
            "exams",
            "medium",
            ["MATH 501", "CSEN 503"],
        ),
        enrolled: 8,
        flaggedPriority: true,
        targetEnrollment: 30,
        lecture: ["Thursday", "10:15", "11:45"],
    },
    {
        code: "CSEN 1031",
        name: "Big Data Analytics",
        prerequisites: ["CSEN 501"],
        profile: profile(
            "Storing and analysing data at scale with distributed processing frameworks, ending in a team analytics project.",
            ["Data"],
            "project-based",
            "projects",
            "medium",
            ["CSEN 604", "MATH 401"],
        ),
        enrolled: 33,
        targetEnrollment: 45,
        lecture: ["Sunday", "12:00", "13:30"],
    },
    {
        code: "CSEN 1063",
        name: "Advanced Software Engineering",
        prerequisites: [],
        profile: profile(
            "Software architecture, testing and DevOps practice, applied by a team building one product through the term.",
            ["Software Engineering"],
            "project-based",
            "projects",
            "heavy",
            ["CSEN 603", "CSEN 401"],
        ),
        enrolled: 20,
        flaggedPriority: true,
        targetEnrollment: 40,
        lecture: ["Monday", "13:45", "15:15"],
    },
    {
        code: "DMET 1061",
        name: "Game Development",
        prerequisites: ["DMET 502"],
        profile: profile(
            "Game engines, gameplay programming and level design, from a prototype to a playable game.",
            ["Graphics & Games"],
            "project-based",
            "projects",
            "heavy",
            ["CSEN 401"],
        ),
        enrolled: 44,
        targetEnrollment: 50,
        lecture: ["Tuesday", "08:30", "10:00"],
    },
    {
        code: "DMET 1071",
        name: "Human-Computer Interaction",
        prerequisites: [],
        profile: profile(
            "Designing and evaluating interfaces with real users: interviews, prototyping and usability studies.",
            ["Software Engineering", "Media"],
            "research-based",
            "mixed",
            "light",
            ["DMET 601"],
        ),
        enrolled: 12,
        targetEnrollment: 35,
        lecture: ["Wednesday", "12:00", "13:30"],
    },
    {
        code: "DMET 1052",
        name: "Augmented and Virtual Reality",
        prerequisites: ["DMET 502"],
        profile: profile(
            "3D interaction, tracking and rendering for AR and VR headsets, practised in a lab with the devices.",
            ["Graphics & Games", "Media"],
            "lab-based",
            "projects",
            "medium",
            ["DMET 702"],
        ),
        enrolled: 26,
        targetEnrollment: 40,
        lecture: ["Thursday", "13:45", "15:15"],
    },
];

const TUTORIAL_TIMES: [Day, string, string][] = [
    ["Saturday", "10:15", "11:45"],
    ["Saturday", "12:00", "13:30"],
];
const TUTORIAL_CAPACITY = 25;

/** One lecture group with two tutorials of 25 seats, the `enrolled` students spread over them. */
function offeringGroups(seed: ElectiveSeed): IOfferingGroup[] {
    const [day, startTime, endTime] = seed.lecture;
    const room = `C7.${200 + ELECTIVES.indexOf(seed)}`;
    const firstTutorial = Math.min(TUTORIAL_CAPACITY, seed.enrolled);
    const assigned = [firstTutorial, seed.enrolled - firstTutorial];
    return [
        {
            id: new mongoose.Types.ObjectId(),
            groupNumber: 1,
            lectureSlots: [
                {
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    lectureGroupNumber: 1,
                    day,
                    startTime,
                    endTime,
                    room: "H13",
                    maxCapacity: TUTORIAL_CAPACITY * 2,
                    assignedCount: seed.enrolled,
                },
            ],
            tutorials: TUTORIAL_TIMES.map(([tutDay, start, end], index) => ({
                id: new mongoose.Types.ObjectId(),
                tutorialNumber: index + 1,
                tutorialSlots: [
                    {
                        id: new mongoose.Types.ObjectId(),
                        type: "Tutorial" as const,
                        groupNumber: String(index + 1),
                        lectureGroupNumber: 1,
                        tutorialNumber: index + 1,
                        day: tutDay,
                        startTime: start,
                        endTime: end,
                        room,
                        maxCapacity: TUTORIAL_CAPACITY,
                        assignedCount: assigned[index]!,
                    },
                ],
                labSlots: [],
            })),
        },
    ];
}

type QuestionSeed = Omit<IElectiveSurveyQuestion, "isActive">;

const option = (value: string, label: string, attributes: string[] = []) => ({
    value,
    label,
    attributes,
});

/** The questions on the "Elective Survey Questions" sheet. */
const QUESTIONS: QuestionSeed[] = [
    {
        key: "learning-method",
        order: 1,
        text: "What is your favourite method of learning?",
        type: "single",
        required: true,
        reasonLabel: "Fits how you like to learn",
        options: [
            option("hands-on", "Building things hands-on", ["teaching:project-based"]),
            option("theory", "Working through theory and proofs", ["teaching:theory-based"]),
            option("lab", "Experimenting in a lab", ["teaching:lab-based"]),
            option("research", "Reading and researching a topic", ["teaching:research-based"]),
            option("case-studies", "Learning from real-world case studies", [
                "teaching:project-based",
            ]),
        ],
    },
    {
        key: "assessment",
        order: 2,
        text: "How do you prefer to be assessed?",
        type: "single",
        required: true,
        reasonLabel: "Fits how you like to be assessed",
        options: [
            option("exams", "Final and midterm exams", ["assessment:exams"]),
            option("projects", "Projects and deliverables", ["assessment:projects"]),
            option("assignments", "Weekly assignments and quizzes", ["assessment:assignments"]),
            option("mixed", "A mix of all of these", ["assessment:mixed"]),
        ],
    },
    {
        key: "topics",
        order: 3,
        text: "Which topics interest you the most? Choose up to three.",
        type: "multiple",
        required: true,
        maxChoices: 3,
        reasonLabel: "Covers a topic you're interested in",
        options: [
            option("ai", "Artificial intelligence", ["topic:AI"]),
            option("security", "Security", ["topic:Security"]),
            option("graphics", "Computer graphics and games", ["topic:Graphics & Games"]),
            option("networks", "Networks and distributed systems", ["topic:Networks"]),
            option("media", "Media, audio and video", ["topic:Media"]),
            option("data", "Data and databases", ["topic:Data"]),
            option("software", "Software engineering", ["topic:Software Engineering"]),
            option("embedded", "Embedded systems", ["topic:Embedded Systems"]),
        ],
    },
    {
        key: "career",
        order: 4,
        text: "What career path are you aiming for after graduation?",
        type: "single",
        required: true,
        reasonLabel: "Fits your career goal",
        options: [
            option("software", "Software engineering", ["topic:Software Engineering"]),
            option("data-ai", "Data science and AI", ["topic:AI", "topic:Data"]),
            option("security", "Cyber-security", ["topic:Security"]),
            option("games-media", "Game and media development", [
                "topic:Graphics & Games",
                "topic:Media",
            ]),
            option("research", "Research or postgraduate study", ["teaching:research-based"]),
            option("undecided", "Not decided yet"),
        ],
    },
    {
        key: "workload",
        order: 5,
        text: "How much weekly workload are you comfortable taking on for an elective?",
        type: "single",
        required: true,
        reasonLabel: "Fits the workload you want",
        options: [
            // Someone ready for more work is also fine with less.
            option("light", "Light", ["workload:light"]),
            option("medium", "Medium", ["workload:light", "workload:medium"]),
            option("heavy", "Heavy", ["workload:light", "workload:medium", "workload:heavy"]),
        ],
    },
    {
        key: "team-work",
        order: 6,
        text: "Do you prefer working in a team or on your own?",
        type: "single",
        required: false,
        reasonLabel: "Fits how you like to work",
        options: [
            option("team", "In a team", ["teaching:project-based"]),
            option("alone", "On my own", ["teaching:theory-based", "teaching:research-based"]),
            option("either", "No preference"),
        ],
    },
    {
        key: "math-confidence",
        order: 7,
        text: "How confident do you feel in mathematics-heavy courses?",
        type: "rating",
        required: false,
        reasonLabel: "Suits your confidence in maths",
        options: [
            option("1", "1 - Not confident"),
            option("2", "2"),
            option("3", "3"),
            option("4", "4", ["teaching:theory-based", "topic:AI"]),
            option("5", "5 - Very confident", ["teaching:theory-based", "topic:AI"]),
        ],
    },
    {
        key: "priorities",
        order: 8,
        text: "Rank these by how much they matter to you when choosing an elective.",
        type: "ranking",
        required: false,
        reasonLabel: "Matches your priorities",
        options: [
            option("interest", "Interest in the topic"),
            option("career", "Usefulness for my career"),
            option("grade", "Expected grade"),
            option("workload", "Workload"),
        ],
    },
];

/** A 9th-semester CS Normal Student with grades in the electives' related courses. */
async function seedElectiveStudent(password: string): Promise<void> {
    const student = await User.findOneAndUpdate(
        { email: ELECTIVE_STUDENT_EMAIL },
        {
            $setOnInsert: {
                email: ELECTIVE_STUDENT_EMAIL,
                password,
                fullName: "Nour Elective Senior",
                searchName: "nour elective senior",
                role: "Normal Student",
                isActive: true,
                student: {
                    studentId: "58-20009",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 9,
                    academicStanding: "Good Academic Standing",
                    gpa: 1.9,
                    completedHours: 150,
                    workflow: { status: "Schedule Assigned" },
                },
            },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    const pastTerm = await AcademicTerm.findOneAndUpdate(
        { academicYear: "2024/2025", season: "Spring" },
        {
            $setOnInsert: {
                name: "Spring 2025",
                academicYear: "2024/2025",
                season: "Spring",
                isActive: false,
            },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    const grades: [string, string, "completed" | "failed"][] = [
        ["CSEN 301", "B+", "completed"],
        ["MATH 301", "B", "completed"],
        ["MATH 401", "A-", "completed"],
        ["CSEN 501", "A", "completed"],
        ["CSEN 503", "C", "completed"],
        ["CSEN 602", "B-", "completed"],
        ["CSEN 603", "A+", "completed"],
        ["CSEN 401", "B", "completed"],
        ["DMET 502", "F", "failed"],
    ];
    for (const [code, grade, status] of grades) {
        const course = await Course.findOne({ courseCode: code });
        if (!course) continue;
        await AcademicRecord.updateOne(
            { student: student!._id, course: course._id, term: pastTerm!._id },
            { $setOnInsert: { grade, status, standing: "good" } },
            { upsert: true },
        );
    }
}

export async function seedElectives(options: { studentPassword: string }): Promise<void> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("Seed electives: no active academic term. Seed a term first.");

    for (const seed of ELECTIVES) {
        const course = await Course.findOneAndUpdate(
            { courseCode: seed.code },
            {
                $set: {
                    courseName: seed.name,
                    creditHours: 4,
                    lectureHours: 2,
                    tutorialHours: 2,
                    labHours: 0,
                    courseType: "elective",
                    faculty: "CSEN/DMET",
                    recommendedSemester: 9,
                    offeringSeason: term.season ?? "Winter",
                    prerequisites: seed.prerequisites,
                    electiveProfile: seed.profile,
                },
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );
        let offering = await CourseOffering.findOne({ course: course!._id, term: term._id });
        if (!offering) {
            offering = await CourseOffering.create({
                course: course!._id,
                term: term._id,
                isPublished: true,
                eligibleGroups: [
                    ["CS", 9],
                    ["CS", 10],
                    ["DMET", 9],
                    ["DMET", 10],
                ],
                groups: offeringGroups(seed),
            });
        }
        await ElectivePriority.updateOne(
            { offering: offering._id },
            {
                $set: {
                    isPriority: seed.flaggedPriority ?? false,
                    targetEnrollment: seed.targetEnrollment,
                },
            },
            { upsert: true },
        );
    }

    const now = Date.now();
    const latestClose = term.advisingDeadline
        ? term.advisingDeadline.getTime() - DAY_MS
        : now + 14 * DAY_MS;
    await ElectiveWindow.updateOne(
        { term: term._id },
        {
            $set: {
                opensAt: new Date(now - 3 * DAY_MS),
                closesAt: new Date(
                    Math.max(now + DAY_MS, Math.min(now + 14 * DAY_MS, latestClose)),
                ),
                electivesRequired: 2,
            },
        },
        { upsert: true },
    );

    for (const question of QUESTIONS) {
        await ElectiveSurveyQuestion.updateOne(
            { key: question.key },
            { $set: { ...question, isActive: true } },
            { upsert: true },
        );
    }

    await seedElectiveStudent(await hashSecret(options.studentPassword));
}
