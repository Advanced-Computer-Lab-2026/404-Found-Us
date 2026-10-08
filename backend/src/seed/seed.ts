import { Types } from "mongoose";

import { connectDB, disconnectDB } from "../config/db.js";

import {
    AcademicTerm,
    type AcademicTermDocument,
    type TermSeason,
} from "../modules/terms/AcademicTerm.js";

import {
    Course,
    type CourseDocument,
    type OfferingSeason,
} from "../modules/courses/Course.js";

import {
    AcademicRecord,
    type RecordStatus,
} from "../modules/records/AcademicRecord.js";

import {
    User,
    type IUser,
    type UserRole,
    type UserDocument,
} from "../modules/users/User.js";

import {
    Notification,
    type NotificationType,
} from "../modules/notifications/Notification.js";

import { SchedulingPreference } from "../modules/preferences/SchedulingPreference.js";
import { hashSecret } from "../utils/hash.js";

import {
    seedCurrentTerm,
    seedStudentSchedules,
} from "./schedule.seed.js";
import { seedStandardSchedules } from "./standardSchedule.seed.js";
import { seedWallets } from "./wallet.seed.js";

const SEED_PASSWORD = "Password123!";

type SeedUserInput = Partial<Omit<IUser, "password">> & {
    email: string;
    fullName: string;
    role: UserRole;
};

type SeedNotificationInput = {
    type: NotificationType;
    title: string;
    body: string;
    isRead: boolean;
    readAt?: Date;
};

type SeedCourseInput = {
    courseCode: string;
    courseName: string;
    creditHours?: number;
    courseType?: "core" | "elective" | "huma" | "project";
    faculty?: string;
    recommendedSemester: number;
    offeringSeason: OfferingSeason;
    prerequisites?: string[];
};

async function upsertUser(
    data: SeedUserInput,
): Promise<UserDocument> {
    const password = await hashSecret(SEED_PASSWORD);
    let user = await User.findOne({ email: data.email });

    if (user) {
        // Reset isActive so accounts deactivated while testing come back active.
        Object.assign(user, { isActive: true, ...data }, { password });
    } else {
        user = new User({ ...data, password });
    }

    await user.save();

    return user;
}

async function seedNotificationsIfNone(
    user: UserDocument,
    items: SeedNotificationInput[],
): Promise<void> {
    const existingCount = await Notification.countDocuments({
        userId: user._id,
    });

    if (existingCount > 0) {
        return;
    }

    await Notification.create(
        items.map((item) => ({
            userId: user._id,
            type: item.type,
            title: item.title,
            body: item.body,
            isRead: item.isRead,
            readAt: item.readAt,
        })),
    );
}

async function upsertDemoCourse(
    data: SeedCourseInput,
): Promise<CourseDocument> {
    const course = await Course.findOneAndUpdate(
        { courseCode: data.courseCode },
        {
            $set: {
                courseName: data.courseName,
                creditHours: data.creditHours ?? 3,
                courseType: data.courseType ?? "core",
                faculty: data.faculty ?? "MET",
                recommendedSemester: data.recommendedSemester,
                offeringSeason: data.offeringSeason,
                prerequisites: data.prerequisites ?? [],
            },
        },
        {
            upsert: true,
            new: true,
            setDefaultsOnInsert: true,
        },
    );

    if (!course) {
        throw new Error(
            `Could not seed demo course: ${data.courseCode}`,
        );
    }

    return course;
}

async function upsertHistoricalTerm(
    academicYear: string,
    season: TermSeason,
): Promise<AcademicTermDocument> {
    let term = await AcademicTerm.findOne({
        academicYear,
        season,
    });

    if (!term) {
        term = new AcademicTerm({
            name: `${season} ${academicYear}`,
            academicYear,
            season,
            isCurrent: false,
        });
    } else {
        if (term.isCurrent) {
            throw new Error(
                `Cannot use the current term as a historical term: ${term.name}`,
            );
        }

        term.name = `${season} ${academicYear}`;
    }

    await term.save();

    return term;
}

async function createAcademicResult(
    student: UserDocument,
    course: CourseDocument,
    term: AcademicTermDocument,
    status: RecordStatus,
    grade?: string,
): Promise<void> {
    const record = new AcademicRecord({
        student: student._id,
        course: course._id,
        term: term._id,
        status,
    });

    if (grade !== undefined) {
        record.grade = grade;
    }

    await record.save();
}

async function seedStudentTwoAcademicData(
    student: UserDocument,
    currentTermId: Types.ObjectId,
): Promise<void> {
    const currentTerm = await AcademicTerm.findById(currentTermId);

    if (!currentTerm) {
        throw new Error("Current academic term not found.");
    }

    const courseDefinitions: SeedCourseInput[] = [
        {
            courseCode: "DMET 501",
            courseName: "Media Engineering Fundamentals",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: [],
        },
        {
            courseCode: "DMET 502",
            courseName: "Object-Oriented Programming",
            recommendedSemester: 5,
            offeringSeason: "Spring",
            prerequisites: ["DMET 501"],
        },
        {
            courseCode: "DMET 503",
            courseName: "Computer Graphics",
            recommendedSemester: 5,
            offeringSeason: "Summer",
            prerequisites: ["DMET 501"],
        },
        {
            courseCode: "DMET 601",
            courseName: "Web Development",
            recommendedSemester: 6,
            offeringSeason: "Winter",
            prerequisites: ["DMET 502"],
        },
        {
            courseCode: "DMET 602",
            courseName: "Multimedia Systems",
            recommendedSemester: 6,
            offeringSeason: "Winter",
            prerequisites: ["DMET 503"],
        },
        {
            courseCode: "DMET 701",
            courseName: "Advanced Web Development",
            recommendedSemester: 7,
            offeringSeason: "Spring",
            prerequisites: ["DMET 601"],
        },
        {
            courseCode: "DMET 702",
            courseName: "Advanced Computer Graphics",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: ["DMET 602"],
        },
        {
            courseCode: "DMET 801",
            courseName: "Senior Project",
            recommendedSemester: 8,
            offeringSeason: "Summer",
            prerequisites: ["DMET 701", "DMET 702"],
        },
    ];

    const courses = new Map<string, CourseDocument>();

    for (const definition of courseDefinitions) {
        const course = await upsertDemoCourse(definition);
        courses.set(definition.courseCode, course);
    }

    function getCourse(courseCode: string): CourseDocument {
        const course = courses.get(courseCode);

        if (!course) {
            throw new Error(`Seeded course not found: ${courseCode}`);
        }

        return course;
    }

    const currentStartYear = Number(
        currentTerm.academicYear.slice(0, 4),
    );

    if (!Number.isInteger(currentStartYear)) {
        throw new Error("Current academic year is invalid.");
    }

    const previousAcademicYear =
        `${currentStartYear - 1}/${currentStartYear}`;

    const winter = await upsertHistoricalTerm(
        previousAcademicYear,
        "Winter",
    );

    const spring = await upsertHistoricalTerm(
        previousAcademicYear,
        "Spring",
    );

    const summer = await upsertHistoricalTerm(
        previousAcademicYear,
        "Summer",
    );

    const firstMakeup = await upsertHistoricalTerm(
        previousAcademicYear,
        "First Makeup",
    );

    const secondMakeup = await upsertHistoricalTerm(
        previousAcademicYear,
        "Second Makeup",
    );

    // Replace only Student Two's records for these demo courses.
    // This removes conflicting records from the previous seed.
    await AcademicRecord.deleteMany({
        student: student._id,
        course: {
            $in: Array.from(courses.values()).map(
                (course) => course._id,
            ),
        },
    });

    // Completed course: failed in Winter, passed in First Makeup.
    await createAcademicResult(
        student,
        getCourse("DMET 501"),
        winter,
        "failed",
        "F",
    );

    await createAcademicResult(
        student,
        getCourse("DMET 501"),
        firstMakeup,
        "completed",
        "C",
    );

    // Completed course: passed in Spring.
    await createAcademicResult(
        student,
        getCourse("DMET 502"),
        spring,
        "completed",
        "B+",
    );

    // Completed course: failed in Summer, passed in Second Makeup.
    await createAcademicResult(
        student,
        getCourse("DMET 503"),
        summer,
        "failed",
        "F",
    );

    await createAcademicResult(
        student,
        getCourse("DMET 503"),
        secondMakeup,
        "completed",
        "B",
    );

    // Current courses: no final grades.
    await createAcademicResult(
        student,
        getCourse("DMET 601"),
        currentTerm,
        "current",
    );

    await createAcademicResult(
        student,
        getCourse("DMET 602"),
        currentTerm,
        "current",
    );

    // DMET 701, DMET 702 and DMET 801 have no records.
    // Academic History therefore shows them as remaining courses.

    const completedRecords = await AcademicRecord.find({
        student: student._id,
        status: "completed",
    });

    const completedCourseIds = Array.from(
        new Set(
            completedRecords.map(
                (record: { course: Types.ObjectId }) => record.course.toString(),
            ),
        ),
    );

    const completedCourses = await Course.find({
        _id: {
            $in: completedCourseIds,
        },
    });

    const completedHours = completedCourses.reduce(
        (total, course) => total + course.creditHours,
        0,
    );

    await User.updateOne(
        {
            _id: student._id,
        },
        {
            $set: {
                "student.completedHours": completedHours,
            },
        },
    );

    console.log(
        `Student Two academic data seeded. Completed hours: ${completedHours}`,
    );
}

async function main(): Promise<void> {
    await connectDB();

    try {
        const admin = await upsertUser({
            email: "admin@guc.edu.eg",
            fullName: "Mostafa Kamal",
            role: "Administrator",
        });

        const coordinator = await upsertUser({
            email: "coordinator@guc.edu.eg",
            fullName: "Rania Abdelrahman",
            role: "Coordinator",
        });

        // Five advisors, all in the advising system.
        const advisorNames = [
            "Dr. Ahmed Hassan",
            "Dr. Mervat Abuelkheir",
            "Dr. Haythem Ismail",
            "Dr. Rimon Elias",
            "Dr. Nourhan Ehab",
        ];

        const advisors: UserDocument[] = [];

        for (const [index, fullName] of advisorNames.entries()) {
            advisors.push(
                await upsertUser({
                    email: `advisor${index + 1}@guc.edu.eg`,
                    fullName,
                    role: "Advisor",
                    advisor: {
                        inAdvisingSystem: true,
                        membership: [
                            {
                                addedAt: new Date(),
                                addedBy: coordinator._id,
                            },
                        ],
                    },
                }),
            );
        }

        const [advisor1, advisor2, advisor3, advisor4, advisor5] =
            advisors as [
                UserDocument,
                UserDocument,
                UserDocument,
                UserDocument,
                UserDocument,
            ];

        function assignedTo(advisor: UserDocument) {
            return {
                assignedAdvisorId: advisor._id,
                advisorHistory: [
                    {
                        advisorId: advisor._id,
                        assignedBy: coordinator._id,
                        assignedAt: new Date(),
                    },
                ],
            };
        }

        // Ten advising students. GPA uses the German scale
        // (0.7 best, 5.0 worst); Probation students sit above 3.7.
        // currentSemester is the study group (1st, 2nd, ... semester).
        // Faculty is MET for everyone; the user model has no field for it.
        // advising1-3 keep their IDs and workflow states because the
        // schedule, wallet and preference seeds depend on them.
        const advisingSeeds: SeedUserInput[] = [
            {
                email: "advising1@student.guc.edu.eg",
                fullName: "Youssef Ahmed Mansour",
                role: "Advising Student",
                student: {
                    studentId: "64-00001",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 5,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.45,
                    ...assignedTo(advisor1),
                    workflow: { status: "Ready for Student Review" },
                    advisingReasons: ["Unattended courses"],
                },
            },
            {
                email: "advising2@student.guc.edu.eg",
                fullName: "Malak Tarek Abdelaziz",
                role: "Advising Student",
                student: {
                    studentId: "64-00004",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 6,
                    academicStanding: "Good Academic Standing",
                    gpa: 3.0,
                    // Recalculated by seedStudentTwoAcademicData.
                    completedHours: 18,
                    ...assignedTo(advisor2),
                    workflow: { status: "Draft" },
                    advisingReasons: ["Failed courses"],
                },
            },
            {
                email: "advising3@student.guc.edu.eg",
                fullName: "Omar Khaled Farouk",
                role: "Advising Student",
                student: {
                    studentId: "64-00005",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 5,
                    academicStanding: "Probation",
                    gpa: 3.85,
                    ...assignedTo(advisor1),
                    workflow: { status: "Draft" },
                    advisingReasons: ["Probation", "Unattended courses"],
                },
            },
            {
                email: "advising4@student.guc.edu.eg",
                fullName: "Nour Hesham Elsayed",
                role: "Advising Student",
                student: {
                    studentId: "61-04217",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 7,
                    academicStanding: "Probation",
                    gpa: 4.05,
                    ...assignedTo(advisor3),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Probation", "Failed courses"],
                },
            },
            {
                email: "advising5@student.guc.edu.eg",
                fullName: "Ahmed Mahmoud Shawky",
                role: "Advising Student",
                student: {
                    studentId: "58-11032",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 9,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.1,
                    ...assignedTo(advisor4),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Unattended courses"],
                },
            },
            {
                email: "advising6@student.guc.edu.eg",
                fullName: "Salma Wael Ibrahim",
                role: "Advising Student",
                student: {
                    studentId: "67-02561",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 2,
                    academicStanding: "Good Academic Standing",
                    gpa: 1.4,
                    ...assignedTo(advisor5),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Transfer"],
                },
            },
            {
                email: "advising7@student.guc.edu.eg",
                fullName: "Karim Sherif Naguib",
                role: "Advising Student",
                student: {
                    studentId: "64-07784",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 4,
                    academicStanding: "Probation",
                    gpa: 3.92,
                    ...assignedTo(advisor2),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Probation"],
                },
            },
            {
                // Left without an advisor so the coordinator can assign one.
                email: "advising8@student.guc.edu.eg",
                fullName: "Hana Mostafa Rizk",
                role: "Advising Student",
                student: {
                    studentId: "61-09310",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 8,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.8,
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Failed courses", "Unattended courses"],
                },
            },
            {
                email: "advising9@student.guc.edu.eg",
                fullName: "Mariam Adel Fawzy",
                role: "Advising Student",
                isActive: false,
                student: {
                    studentId: "61-05523",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 6,
                    academicStanding: "Probation",
                    gpa: 4.3,
                    ...assignedTo(advisor3),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Probation", "Failed courses"],
                },
            },
            {
                email: "advising10@student.guc.edu.eg",
                fullName: "Ziad Amr Elkholy",
                role: "Advising Student",
                isActive: false,
                student: {
                    studentId: "58-13409",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 10,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.25,
                    ...assignedTo(advisor4),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Unattended courses"],
                },
            },
        ];

        const advisingStudents: UserDocument[] = [];

        for (const seedInput of advisingSeeds) {
            advisingStudents.push(await upsertUser(seedInput));
        }

        const [advising1, advising2, advising3] = advisingStudents as [
            UserDocument,
            UserDocument,
            UserDocument,
        ];

        const normal1 = await upsertUser({
            email: "normal1@student.guc.edu.eg",
            fullName: "Laila Hossam Eldin",
            role: "Normal Student",
            student: {
                studentId: "64-00002",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                gpa: 1.75,
                workflow: {
                    status: "Schedule Assigned",
                },
            },
        });

        const inactive1 = await upsertUser({
            email: "inactive1@student.guc.edu.eg",
            fullName: "Seif Ayman Lotfy",
            role: "Normal Student",
            isActive: false,
            student: {
                studentId: "64-00003",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: {
                    status: "Schedule Assigned",
                },
            },
        });

        await seedNotificationsIfNone(advising1, [
            {
                type: "SCHEDULE",
                title: "Draft Schedule Available",
                body: "Your advisor has created a draft schedule for you.",
                isRead: false,
            },
            {
                type: "REQUEST",
                title: "Slot-Change Request Pending",
                body: "Your request to change a tutorial slot is awaiting your advisor's decision.",
                isRead: false,
            },
            {
                type: "PAYMENT",
                title: "Extra-Hours Request Approved",
                body: "The coordinator approved your extra-hours request. Choose how to settle it.",
                isRead: true,
                readAt: new Date(),
            },
            {
                type: "SYSTEM",
                title: "Welcome",
                body: "Welcome to the University Schedule Management System.",
                isRead: true,
                readAt: new Date(),
            },
        ]);

        await seedNotificationsIfNone(normal1, [
            {
                type: "SCHEDULE",
                title: "Group Swap Opened",
                body: "A whole-schedule swap request is open for your group.",
                isRead: false,
            },
            {
                type: "SYSTEM",
                title: "Welcome",
                body: "Welcome to the University Schedule Management System.",
                isRead: true,
                readAt: new Date(),
            },
        ]);

        const termId = await seedCurrentTerm();

        await User.updateMany(
            {
                _id: {
                    $in: [
                        ...advisingStudents.map((student) => student._id),
                        normal1._id,
                        inactive1._id,
                    ],
                },
            },
            {
                $set: {
                    "student.workflow.termId": termId,
                },
            },
        );

        await seedStudentTwoAcademicData(
            advising2,
            termId,
        );

        await seedStudentSchedules({
            termId,
            normalStudentId: normal1._id,
            advisingReadyId: advising1._id,
            advisingDraftId: advising2._id,
            advisingCompleteDraftId: advising3._id,
        });

        await seedWallets({
            advisingStudentId: advising1._id,
            extraUserIds: [normal1._id, advising2._id, advising3._id],
        });

        await seedStandardSchedules(termId);

        await SchedulingPreference.findOneAndUpdate(
            { student: advising1._id, term: termId },
            {
                preferredDays: ["Sunday", "Monday", "Tuesday"],
                avoidedDays: ["Wednesday"],
                avoidedTimeRanges: ["Early Morning"],
                preferredTimeRanges: ["Afternoon"],
                preferredGroups: ["G2"],
                desiredDaysOff: ["Thursday", "Saturday"],
                priorityOrder: ["desiredDaysOff", "preferredTimeRanges", "avoidedDays"],
                notes: "I commute from New Cairo and would like to avoid 8:30 labs.",
            },
            { upsert: true },
        );

        console.log(
            `Seeded users (password for all: ${SEED_PASSWORD}):`,
        );

        const users: UserDocument[] = [
            admin,
            coordinator,
            ...advisors,
            ...advisingStudents,
            normal1,
            inactive1,
        ];

        for (const user of users) {
            const inactiveLabel = user.isActive
                ? ""
                : "  (inactive)";

            console.log(
                `  ${user.role.padEnd(17)} ${user.email}${inactiveLabel}`,
            );
        }

        const courseCount = await Course.countDocuments();
        if (courseCount === 0) {
            await Course.create([
                {
                    courseCode: "CSEN 704",
                    courseName: "Advanced Computer Lab",
                    creditHours: 4,
                    courseType: "core",
                    faculty: "MET",
                    recommendedSemester: 7,
                    offeringSeason: "Winter",
                    prerequisites: ["CSEN 601", "CSEN 602"],
                },
                {
                    courseCode: "DMET 706",
                    courseName: "Digital Media Engineering",
                    creditHours: 4,
                    courseType: "core",
                    faculty: "MET",
                    recommendedSemester: 7,
                    offeringSeason: "Winter",
                    prerequisites: ["DMET 502"],
                },
                {
                    courseCode: "CSEN 901",
                    courseName: "Machine Learning",
                    creditHours: 3,
                    courseType: "elective",
                    faculty: "MET",
                    recommendedSemester: 9,
                    offeringSeason: "Winter",
                    prerequisites: ["CSEN 704"],
                },
                {
                    courseCode: "HUMA 101",
                    courseName: "Introduction to Humanities",
                    creditHours: 2,
                    courseType: "huma",
                    faculty: "General",
                    recommendedSemester: 1,
                    offeringSeason: "Winter",
                    prerequisites: [],
                },
                {
                    courseCode: "CSEN 1001",
                    courseName: "Bachelor Project",
                    creditHours: 6,
                    courseType: "project",
                    faculty: "MET",
                    recommendedSemester: 10,
                    offeringSeason: "Spring",
                    prerequisites: [],
                },
            ]);
            console.log("Seeded baseline courses.");
        }
    } finally {
        await disconnectDB();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});