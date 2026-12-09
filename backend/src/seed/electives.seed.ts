import mongoose from "mongoose";
import { Course, type IElectiveProfile } from "../modules/courses/Course.js";
import {
    CourseOffering,
    getAllOfferingSessions,
    type Day,
    type IOfferingGroup,
} from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { User } from "../modules/users/User.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../modules/schedules/StudentSchedule.js";
import { StandardSchedule } from "../modules/scheduleTemplates/ScheduleTemplate.js";
import { ElectiveWindow } from "../modules/electives/ElectiveWindow.js";
import { ElectivePriority } from "../modules/electives/ElectivePriority.js";
import {
    ElectiveSurveyQuestion,
    type IElectiveSurveyQuestion,
} from "../modules/electives/ElectiveSurveyQuestion.js";
import { hashSecret } from "../utils/hash.js";

/**
 * Req 129-143: the elective data that is hardcoded in the database instead of
 * managed in the app (see the "Seeded Elective Data" sheet): a profile and a
 * priority for each of the ten curriculum electives, the selection window and
 * the survey questions. Plus a 9th-semester Normal Student to try the feature with.
 *
 * Running it again changes nothing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const ELECTIVE_STUDENT_EMAIL = "normal9@student.guc.edu.eg";

/**
 * The team's ten curriculum electives (eval/curriculum.eval.ts seeds the same
 * codes and names). This seed only adds what recommendations need: a profile
 * per course and the faculty's priority. It creates a course or an offering only
 * when it is missing, so it also works on a database without the curriculum seed.
 */
interface ElectiveSeed {
    code: string;
    name: string;
    semester: 9 | 10;
    profile: IElectiveProfile;
    flaggedPriority?: boolean;
    targetEnrollment: number;
    /** Only for an offering this seed creates: students already in it, of 50. */
    enrolled: number;
    /** Shows a full elective: every seat of its offering in the active term is taken. */
    full?: boolean;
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
        code: "CSEN 911",
        name: "Machine Learning",
        semester: 9,
        profile: profile(
            "Supervised and unsupervised learning, neural networks and model evaluation, built hands-on in Python notebooks.",
            ["AI", "Data"],
            "project-based",
            "mixed",
            "heavy",
            ["MATH 401", "MATH 301", "CSEN 301"],
        ),
        targetEnrollment: 50,
        enrolled: 46,
        lecture: ["Sunday", "08:15", "09:45"],
    },
    {
        code: "CSEN 912",
        name: "Cloud Computing",
        semester: 9,
        profile: profile(
            "Virtualisation, containers and deploying scalable services on a public cloud, practised in weekly labs.",
            ["Networks"],
            "lab-based",
            "projects",
            "medium",
            ["CSEN 503", "CSEN 602"],
        ),
        flaggedPriority: true,
        targetEnrollment: 45,
        enrolled: 22,
        lecture: ["Monday", "10:00", "11:30"],
    },
    {
        code: "CSEN 913",
        name: "Natural Language Processing",
        semester: 9,
        profile: profile(
            "How computers read and produce human language: language models, parsing, translation and chatbots, with a research paper as the term project.",
            ["AI"],
            "research-based",
            "projects",
            "heavy",
            ["MATH 401", "CSEN 502"],
        ),
        targetEnrollment: 45,
        enrolled: 38,
        lecture: ["Tuesday", "11:45", "13:15"],
    },
    {
        code: "DMET 911",
        name: "Game Development",
        semester: 9,
        profile: profile(
            "Game engines, gameplay programming and level design, from a prototype to a playable game.",
            ["Graphics & Games"],
            "project-based",
            "projects",
            "heavy",
            ["DMET 502", "CSEN 401"],
        ),
        targetEnrollment: 50,
        enrolled: 50,
        lecture: ["Wednesday", "08:15", "09:45"],
    },
    {
        code: "DMET 912",
        name: "Augmented and Virtual Reality",
        semester: 9,
        profile: profile(
            "3D interaction, tracking and rendering for AR and VR headsets, practised in a lab with the devices.",
            ["Graphics & Games", "Media"],
            "lab-based",
            "projects",
            "medium",
            ["DMET 502", "DMET 702"],
        ),
        targetEnrollment: 50,
        enrolled: 50,
        full: true,
        lecture: ["Thursday", "10:00", "11:30"],
    },
    {
        code: "CSEN 1011",
        name: "Distributed Systems",
        semester: 10,
        profile: profile(
            "Consistency, replication and fault tolerance in systems that run on many machines, with a written final exam.",
            ["Networks"],
            "theory-based",
            "exams",
            "medium",
            ["CSEN 503", "CSEN 602"],
        ),
        targetEnrollment: 45,
        enrolled: 30,
        lecture: ["Sunday", "10:00", "11:30"],
    },
    {
        code: "CSEN 1012",
        name: "Blockchain Technologies",
        semester: 10,
        profile: profile(
            "Cryptographic foundations of blockchains, consensus protocols and smart contracts, with a written final exam.",
            ["Security", "Networks"],
            "theory-based",
            "exams",
            "medium",
            ["MATH 501", "CSEN 503"],
        ),
        flaggedPriority: true,
        targetEnrollment: 30,
        enrolled: 8,
        lecture: ["Monday", "13:45", "15:15"],
    },
    {
        code: "DMET 1011",
        name: "Human-Computer Interaction",
        semester: 10,
        profile: profile(
            "Designing and evaluating interfaces with real users: interviews, prototyping and usability studies.",
            ["Software Engineering", "Media"],
            "research-based",
            "mixed",
            "light",
            ["DMET 601", "CSEN 603"],
        ),
        flaggedPriority: true,
        targetEnrollment: 35,
        enrolled: 12,
        lecture: ["Tuesday", "08:15", "09:45"],
    },
    {
        code: "DMET 1012",
        name: "Speech Processing",
        semester: 10,
        profile: profile(
            "Recognising and synthesising speech: signal features, acoustic models and voice assistants.",
            ["Media", "AI"],
            "theory-based",
            "mixed",
            "medium",
            ["DMET 603", "COMM 401"],
        ),
        targetEnrollment: 40,
        enrolled: 26,
        lecture: ["Wednesday", "11:45", "13:15"],
    },
    {
        code: "DMET 1013",
        name: "Data Visualization",
        semester: 10,
        profile: profile(
            "Turning data into clear, honest charts and interactive dashboards, built as a portfolio of projects.",
            ["Data", "Media"],
            "project-based",
            "projects",
            "light",
            ["DMET 702", "MATH 401"],
        ),
        targetEnrollment: 40,
        enrolled: 33,
        lecture: ["Thursday", "13:45", "15:15"],
    },
];

/**
 * Codes an earlier version of this seed created as its own electives. They
 * duplicated the curriculum electives above, so they are removed when nothing
 * refers to them.
 */
const LEGACY_CODES = [
    "CSEN 1076",
    "CSEN 1085",
    "CSEN 1042",
    "CSEN 1095",
    "CSEN 1068",
    "CSEN 1031",
    "CSEN 1063",
    "DMET 1061",
    "DMET 1071",
    "DMET 1052",
];

const TUTORIAL_TIMES: [Day, string, string][] = [
    ["Saturday", "10:00", "11:30"],
    ["Saturday", "11:45", "13:15"],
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

/** Removes the old duplicate electives, keeping any that real records already use. */
async function removeLegacyElectives(): Promise<void> {
    for (const code of LEGACY_CODES) {
        const course = await Course.findOne({
            courseCode: code,
            electiveProfile: { $exists: true },
        });
        if (!course) continue;
        const offerings = await CourseOffering.find({ course: course._id }).select("_id");
        const offeringIds = offerings.map((offering) => offering._id);
        const inUse =
            (await AcademicRecord.exists({ course: course._id })) ||
            (await ExtraHoursRequest.exists({ "courses.course": course._id })) ||
            (await AdvisingSchedule.exists({
                $or: [
                    { "mandatoryCourses.course": course._id },
                    { "additionalCourses.course": course._id },
                    { "selectedSlots.course": course._id },
                ],
            })) ||
            (await StudentSchedule.exists({ "registeredCourses.courseCode": code })) ||
            (await StandardSchedule.exists({ "allocatedSlots.offeringId": { $in: offeringIds } }));
        if (inUse) {
            console.warn(
                `Seed electives: kept old elective ${code}, it is used by student records.`,
            );
            continue;
        }
        await ElectivePriority.deleteMany({ offering: { $in: offeringIds } });
        await CourseOffering.deleteMany({ course: course._id });
        await Course.deleteOne({ _id: course._id });
    }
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
        key: "skills",
        order: 8,
        text: "Which skills do you most want to build? Choose up to two.",
        type: "multiple",
        required: false,
        maxChoices: 2,
        reasonLabel: "Builds a skill you want",
        options: [
            option("analysis", "Mathematical and analytical thinking", [
                "teaching:theory-based",
                "topic:AI",
            ]),
            option("building", "Building complete software systems", [
                "teaching:project-based",
                "topic:Software Engineering",
            ]),
            option("design", "Design and user experience", [
                "topic:Media",
                "topic:Graphics & Games",
            ]),
            option("security", "Protecting systems and data", ["topic:Security"]),
            option("data", "Working with and analysing data", ["topic:Data"]),
        ],
    },
    {
        key: "class-format",
        order: 9,
        text: "Which class format suits you best?",
        type: "single",
        required: false,
        reasonLabel: "Suits the class format you prefer",
        options: [
            option("practice", "Short lectures with lots of hands-on practice", [
                "teaching:lab-based",
                "teaching:project-based",
            ]),
            option("lectures", "In-depth lectures that explain the theory", [
                "teaching:theory-based",
            ]),
            option("discussion", "Reading and discussing papers", ["teaching:research-based"]),
            option("project", "One big project that runs all term", [
                "teaching:project-based",
                "assessment:projects",
            ]),
        ],
    },
    {
        key: "priorities",
        order: 10,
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

    await removeLegacyElectives();

    for (const seed of ELECTIVES) {
        // A missing course is created as curriculum.eval.ts creates it. Its faculty
        // is "General" on purpose: major faculties count as required courses for the
        // graduation planner and the extra-hours checks.
        const course = await Course.findOneAndUpdate(
            { courseCode: seed.code },
            {
                $set: { electiveProfile: seed.profile },
                $setOnInsert: {
                    courseName: seed.name,
                    creditHours: 4,
                    lectureHours: 2,
                    tutorialHours: 2,
                    labHours: 0,
                    courseType: "elective",
                    faculty: "General",
                    recommendedSemester: seed.semester,
                    offeringSeason: seed.semester === 9 ? "Winter" : "Spring",
                    prerequisites: [],
                },
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );
        let offering = await CourseOffering.findOne({ course: course!._id, term: term._id });
        // Electives are offered in their own season only, like every curriculum course.
        if (!offering && course!.offeringSeason === term.season) {
            offering = await CourseOffering.create({
                course: course!._id,
                term: term._id,
                isPublished: true,
                eligibleGroups: [
                    ["MET", seed.semester],
                    ["DMET", seed.semester],
                ],
                groups: offeringGroups(seed),
            });
        }
        if (!offering) continue;
        if (seed.full) {
            // Fill every seat, also of an offering another seed created.
            for (const session of getAllOfferingSessions(offering)) {
                session.assignedCount = session.maxCapacity;
            }
            await offering.save();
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
