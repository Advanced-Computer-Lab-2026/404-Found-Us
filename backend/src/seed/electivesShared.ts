import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { User } from "../modules/users/User.js";
import { ElectiveSelection } from "../modules/electives/ElectiveSelection.js";
import { hashSecret } from "../utils/hash.js";
import { ELECTIVE_DETAILS } from "./eval/electives.eval.js";

/**
 * Sprint 3 elective-selection data for a database that is not rebuilt by
 * `seed:eval` (the team's shared database). Unlike the eval seed it never wipes
 * anything: it only ADDS, and tags everything it adds so it can be removed
 * again exactly.
 *
 *   npx tsx --env-file-if-exists=.env src/seed/electivesShared.ts add
 *   npx tsx --env-file-if-exists=.env src/seed/electivesShared.ts remove
 *
 * Adds: the 10 electives, one published offering each in the active Winter term
 * or its Spring term (with elective seats, one lecture and one tutorial), the
 * elective-selection window on both terms, and two 9th-semester Normal Students
 * with their prerequisite courses completed. Running "add" twice adds nothing new.
 */

const TAG = "sprint3-electives";
const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;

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
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday"] as const;

const STUDENTS = [
    { email: "normal9@student.guc.edu.eg", fullName: "Karim Hesham Mansour", studentId: "58-20901", major: "CS" },
    { email: "normal10@student.guc.edu.eg", fullName: "Salma Ayman Fathy", studentId: "58-20902", major: "DMET" },
] as const;
const PREREQUISITES: Record<string, string[]> = {
    CS: ["MATH 501", "CSEN 501", "CSEN 503", "CSEN 602", "DMET 502", "DMET 601"],
    DMET: ["MATH 501", "CSEN 501", "CSEN 503", "CSEN 602", "DMET 502", "DMET 601", "DMET 603"],
};

/** Marks a document as added by this script (outside the model's fields). */
async function tag(collection: mongoose.Collection, id: mongoose.Types.ObjectId) {
    await collection.updateOne({ _id: id }, { $set: { seededBy: TAG } });
}

async function add() {
    const winter = await AcademicTerm.findOne({ isActive: true });
    if (!winter?.academicYear || winter.season !== "Winter")
        throw new Error("Expected the active term to be a Winter term.");
    const spring = await AcademicTerm.findOne({ season: "Spring", academicYear: winter.academicYear });

    let courses = 0;
    let offerings = 0;
    for (const [index, [courseCode, courseName, semester]] of ELECTIVES.entries()) {
        const details = ELECTIVE_DETAILS[courseCode]!;
        let course = await Course.findOne({ courseCode });
        if (!course) {
            course = await Course.create({
                courseCode,
                courseName,
                creditHours: 4,
                lectureHours: 2,
                tutorialHours: 2,
                labHours: 0,
                courseType: "elective",
                // Not a major faculty, so graduation plans and extra-hours checks
                // do not count it as a required course (as in curriculum.eval.ts).
                faculty: "General",
                recommendedSemester: semester,
                offeringSeason: semester === 9 ? "Winter" : "Spring",
                prerequisites: details.prerequisites,
                description: details.description,
                electiveAttributes: details.attributes,
            });
            await tag(Course.collection, course._id);
            courses += 1;
        }

        const term = semester === 9 ? winter : spring;
        if (!term) continue;
        if (await CourseOffering.exists({ course: course._id, term: term._id })) continue;
        // One day per elective, so any two chosen electives never clash.
        const day = DAYS[index % DAYS.length]!;
        const [lecture, tutorial] =
            semester === 9
                ? [{ startTime: "13:45", endTime: "15:15" }, { startTime: "15:45", endTime: "17:15" }]
                : [{ startTime: "11:45", endTime: "13:15" }, { startTime: "13:45", endTime: "15:15" }];
        const capacity = details.seats.capacity;
        const offering = await CourseOffering.create({
            course: course._id,
            term: term._id,
            assignedInstructors: [],
            eligibleGroups: [
                ["MET", semester],
                ["DMET", semester],
            ],
            isPublished: true,
            groups: [
                {
                    groupNumber: 1,
                    lectureSlots: [
                        {
                            type: "Lecture",
                            groupNumber: "1",
                            lectureGroupNumber: 1,
                            day,
                            ...lecture,
                            room: `H${20 + index}`,
                            maxCapacity: capacity,
                            assignedCount: 0,
                        },
                    ],
                    tutorials: [
                        {
                            tutorialNumber: 1,
                            tutorialSlots: [
                                {
                                    type: "Tutorial",
                                    groupNumber: "1",
                                    lectureGroupNumber: 1,
                                    tutorialNumber: 1,
                                    day,
                                    ...tutorial,
                                    room: `C3.${220 + index}`,
                                    maxCapacity: capacity,
                                    assignedCount: 0,
                                },
                            ],
                            labSlots: [],
                        },
                    ],
                },
            ],
            electiveSeats: details.seats,
        });
        await tag(CourseOffering.collection, offering._id);
        offerings += 1;
    }

    // The window. The spec closes it before the advising deadline; when that has
    // already passed it is opened from today for three weeks so it can be tried.
    const now = Date.now();
    const deadline = winter.advisingDeadline?.getTime();
    const closesAt = new Date(deadline && deadline - DAY > now + DAY ? deadline - DAY : now + 21 * DAY);
    for (const [term, window] of [
        [winter, { opensAt: new Date(now - DAY), closesAt, electiveCount: 2 }],
        ...(spring
            ? [[spring, { opensAt: new Date(Date.UTC(Number(winter.academicYear.slice(5, 9)), 1, 1)), closesAt: new Date(Date.UTC(Number(winter.academicYear.slice(5, 9)), 1, 20)), electiveCount: 2 }] as const]
            : []),
    ] as const) {
        if (term.electiveSelection) continue;
        await AcademicTerm.collection.updateOne(
            { _id: term._id },
            { $set: { electiveSelection: window, electiveSelectionSeededBy: TAG } },
        );
    }

    // Two 9th-semester Normal Students with their prerequisites completed.
    const past = await AcademicTerm.findOne({ season: "Spring", isActive: false, _id: { $ne: spring?._id } }).sort({ academicYear: -1 });
    if (!past) throw new Error("No earlier Spring term to record the completed courses in.");
    const password = await hashSecret(PASSWORD);
    let students = 0;
    for (const item of STUDENTS) {
        if (await User.exists({ email: item.email })) continue;
        const user = await User.create({
            email: item.email,
            fullName: item.fullName,
            role: "Normal Student",
            password,
            student: {
                studentId: item.studentId,
                studentType: "Normal",
                major: item.major,
                currentSemester: 9,
                academicStanding: "Good Academic Standing",
                gpa: 2.1,
                workflow: { status: "Not Started", termId: winter._id },
            },
        });
        await tag(User.collection, user._id);
        for (const code of PREREQUISITES[item.major]!) {
            const course = await Course.findOne({ courseCode: code });
            if (!course) continue;
            const record = await AcademicRecord.create({
                student: user._id,
                course: course._id,
                term: past._id,
                status: "completed",
                grade: "B",
            });
            await tag(AcademicRecord.collection, record._id);
        }
        students += 1;
    }

    console.log(
        `Added ${courses} electives, ${offerings} offerings, ${students} students. Window open until ${closesAt.toDateString()} (${winter.name}).`,
    );
}

async function remove() {
    const offerings = await CourseOffering.collection.find({ seededBy: TAG }).project({ _id: 1 }).toArray();
    const users = await User.collection.find({ seededBy: TAG }).project({ _id: 1 }).toArray();
    const selections = await ElectiveSelection.deleteMany({
        $or: [
            { "choices.offering": { $in: offerings.map((o) => o._id) } },
            { student: { $in: users.map((u) => u._id) } },
        ],
    });
    const results = {
        selections: selections.deletedCount,
        records: (await AcademicRecord.collection.deleteMany({ seededBy: TAG })).deletedCount,
        users: (await User.collection.deleteMany({ seededBy: TAG })).deletedCount,
        offerings: (await CourseOffering.collection.deleteMany({ seededBy: TAG })).deletedCount,
        courses: (await Course.collection.deleteMany({ seededBy: TAG })).deletedCount,
        windows: (
            await AcademicTerm.collection.updateMany(
                { electiveSelectionSeededBy: TAG },
                { $unset: { electiveSelection: "", electiveSelectionSeededBy: "" } },
            )
        ).modifiedCount,
    };
    console.log("Removed:", JSON.stringify(results));
}

const mode = process.argv[2];
if (mode !== "add" && mode !== "remove") {
    console.error("Usage: electivesShared.ts add | remove");
    process.exit(1);
}
await connectDB();
try {
    await (mode === "add" ? add() : remove());
} finally {
    await disconnectDB();
}
