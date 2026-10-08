import type { Types } from "mongoose";

import { connectDB, disconnectDB } from "../config/db.js";


import {
    AcademicTerm,
    type AcademicTermDocument,
    type TermSeason,
} from "../modules/terms/AcademicTerm.js";


import {
    AcademicRecord,
    type RecordStatus,
} from "../modules/records/AcademicRecord.js";

import { hashSecret } from "../utils/hash.js";

import { User, type IUser, type UserRole, type UserDocument } from "../modules/users/User.js";
import { Notification, type NotificationType } from "../modules/notifications/Notification.js";
import { Course, type CourseData, type CourseDocument,type OfferingSeason } from "../modules/courses/Course.js";
import { hashSecret } from "../utils/hash.js";
import { SchedulingPreference } from "../modules/preferences/SchedulingPreference.js";
import { seedCurrentTerm, seedStudentSchedules } from "./schedule.seed.js";
import { seedStandardSchedules } from "./standardSchedule.seed.js";
import { seedWallets } from "./wallet.seed.js";
const SEED_PASSWORD = "Password123!";

type SeedUserInput = Partial<Omit<IUser, "password">> & {
    email: string;
    fullName: string;
    role: UserRole;
};

interface SeedNotificationInput {
    type: NotificationType;
    title: string;
    body: string;
    isRead: boolean;
    readAt?: Date;
}

interface SeedCourseInput {
    courseCode: string;
    courseName: string;
    recommendedSemester: number;
    offeringSeason: OfferingSeason;
    prerequisites: string[];
}

async function upsertUser(
    data: SeedUserInput,
): Promise<UserDocument> {
    const password = await hashSecret(SEED_PASSWORD);

    let user = await User.findOne({
        email: data.email,
    });

    if (user) {
        Object.assign(user, data, { password });
    } else {
        user = new User({
            ...data,
            password,
        });
    }

    await user.save();

    return user;
}
async function upsertCourse(data: CourseData): Promise<CourseDocument> {
    const course = await Course.findOneAndUpdate({ courseCode: data.courseCode }, data, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
    });
    if (!course) throw new Error(`Could not seed course ${data.courseCode}`);
    return course;
}

async function seedNotificationsIfNone(
    user: UserDocument,
    items: Array<{
        type: NotificationType;
        title: string;
        body: string;
        isRead: boolean;
        readAt?: Date;
    }>,
) {
    const existing = await Notification.countDocuments({ userId: user._id });
    if (existing > 0) return;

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
    definition: SeedCourseInput,
): Promise<CourseDocument> {
    let course = await Course.findOne({
        courseCode: definition.courseCode,
    });

    if (!course) {
        course = new Course({
            courseCode: definition.courseCode,
            courseName: definition.courseName,
            creditHours: 6,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: definition.recommendedSemester,
            offeringSeason: definition.offeringSeason,
            prerequisites: definition.prerequisites,
        });
    } else {
        course.courseName = definition.courseName;
        course.creditHours = 6;
        course.courseType = "core";
        course.faculty = "DMET";
        course.recommendedSemester = definition.recommendedSemester;
        course.offeringSeason = definition.offeringSeason;
        course.prerequisites = definition.prerequisites;
    }

    await course.save();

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
            offeringSeason: "Winter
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
    ]);
    // Only one term may be isCurrent, so Req 31 establishes it first and
    // everything below reads that same term.
    const termId = await seedCurrentTerm();

    // Use the current term, creating one for local dev if none exists
    const term =
        (await AcademicTerm.findOne({ isActive: true })) ??
        (await AcademicTerm.findOneAndUpdate(
            { academicYear: "2025/2026", season: "Winter" },
            { name: "Winter 2025", isActive: true },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        ));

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
                (record) => record.course.toString(),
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
    await User.updateMany(
        {
            _id: {
                $in: [advising1._id, advising2._id, advising3._id, normal1._id, inactive1._id],
            },
        },
        { $set: { "student.workflow.termId": termId } },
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
       
      { student: advising1._id, term: term._id },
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
            fullName: "System Administrator",
            role: "Administrator",
        });

        const coordinator = await upsertUser({
            email: "coordinator@guc.edu.eg",
            fullName: "Coordinator One",
            role: "Coordinator",
        });

        const advisor1 = await upsertUser({
            email: "advisor1@guc.edu.eg",
            fullName: "Advisor One",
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
        });

        const advisor2 = await upsertUser({
            email: "advisor2@guc.edu.eg",
            fullName: "Advisor Two",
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
        });

        const advising1 = await upsertUser({
            email: "advising1@student.guc.edu.eg",
            fullName: "Advising Student One",
            role: "Advising Student",
            student: {
                studentId: "64-00001",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor1._id,
                workflow: {
                    status: "Ready for Student Review",
                },
                advisingReasons: ["Unattended courses"],
            },
        });

        const advising2 = await upsertUser({
            email: "advising2@student.guc.edu.eg",
            fullName: "Advising Student Two",
            role: "Advising Student",
            student: {
                studentId: "64-00004",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 6,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor2._id,
                workflow: {
                    status: "Draft",
                },
                advisingReasons: ["Failed courses"],
                // Demo GPA; this seed does not calculate GPA.
                gpa: 3.0,
                completedHours: 18,
            },
        });

        const advising3 = await upsertUser({
            email: "advising3@student.guc.edu.eg",
            fullName: "Advising Student Three",
            role: "Advising Student",
            student: {
                studentId: "64-00005",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor1._id,
                workflow: {
                    status: "Draft",
                },
                advisingReasons: ["Unattended courses"],
            },
        });

        const normal1 = await upsertUser({
            email: "normal1@student.guc.edu.eg",
            fullName: "Normal Student One",
            role: "Normal Student",
            student: {
                studentId: "64-00002",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: {
                    status: "Schedule Assigned",
                },
            },
        });

        const inactive1 = await upsertUser({
            email: "inactive1@student.guc.edu.eg",
            fullName: "Inactive Student One",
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
                        advising1._id,
                        advising2._id,
                        advising3._id,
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

        console.log(
            `Seeded users (password for all: ${SEED_PASSWORD}):`,
        );

        const users: UserDocument[] = [
            admin,
            coordinator,
            advisor1,
            advisor2,
            advising1,
            advising2,
            advising3,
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
    } finally {
        await disconnectDB();
    }
    const base = {
        creditHours: 6,
        courseType: "core" as const,
        faculty: "MET",
        recommendedSemester: 5,
        offeringSeason: "Winter" as const,
        prerequisites: [],
    };
    const database = await upsertCourse({
        ...base,
        courseCode: "CSEN 501",
        courseName: "Database I",
    });
    const math = await upsertCourse({
        ...base,
        courseCode: "MATH 501",
        courseName: "Mathematics V",
    });
    const networks = await upsertCourse({
        ...base,
        courseCode: "CSEN 503",
        courseName: "Introduction to Communication Networks",
    });
    const math401 = await upsertCourse({
        ...base,
        courseCode: "MATH 401",
        courseName: "Mathematics IV",
    });
    // Advising Student One: one failed, one unattended, one passed
    for (const [course, status, grade] of [
        [database, "failed", "F"],
        [math, "unattended", undefined],
        [networks, "completed", "A"],
        [math401, "failed", "F"],
    ] as const) {
        await AcademicRecord.findOneAndUpdate(
            { student: advising1._id, course: course._id, term: term._id },
            { status, grade },
            { upsert: true },
        );
    }
    console.log(`Seeded users (password for all: ${SEED_PASSWORD}):`);
    for (const u of [
        admin,
        coordinator,
        advisor1,
        advisor2,
        advisor3,
        advising1,
        advising2,
        advising3,
        normal1,
        inactive1,
    ]) {
        console.log(`  ${u.role.padEnd(17)} ${u.email}${u.isActive ? "" : "  (inactive)"}`);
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
        console.log("Seeded baseline courses (CSEN 704, DMET 706, CSEN 901, HUMA 101, CSEN 1001).");
    }

    await disconnectDB();
    process.exit(0);
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});