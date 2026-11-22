import { connectDB, disconnectDB } from "../config/db.js";

import { AcademicTerm } from "../modules/terms/AcademicTerm.js";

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

import { seedCourseCatalogue } from "./courses.seed.js";
import { seedAcademicRecords } from "./records.seed.js";
import { applyProbationStandings } from "./probationStandings.seed.js";
import {
    clearSchedules,
    seedAdvisingSchedule,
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
                    // Schedule released for review; asked to move a tutorial.
                    workflow: {
                        status: "Change Request Pending",
                        blockingStep: "Awaiting Swap Completion",
                        pendingRequestTypes: ["Slot Change"],
                    },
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
                    // Draft schedule; asked to drop the mandatory CSEN 605.
                    workflow: {
                        status: "Pending Approval",
                        blockingStep: "Awaiting Draft Creation",
                        pendingRequestTypes: ["Mandatory Course Removal"],
                    },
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
                    // Processed schedule; senior student with two open requests.
                    workflow: {
                        status: "Change Request Pending",
                        blockingStep: "Awaiting Draft Completion",
                        pendingRequestTypes: ["Slot Change", "Exit Exam"],
                    },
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
                    // Processed schedule; asked to add DE 202 as extra hours
                    // and to move a tutorial.
                    workflow: {
                        status: "Pending Approval",
                        blockingStep: "Major Declaration Required",
                        pendingRequestTypes: ["Extra Hours", "Slot Change"],
                    },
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
            // Two more 8th-semester students for advisor1, both CS, so there
            // are several graduation plans to submit and the Coordinator has
            // plans to filter and search (Req 110-113).
            {
                email: "advising11@student.guc.edu.eg",
                fullName: "Hamada Mahmoud Ali",
                role: "Advising Student",
                student: {
                    studentId: "61-09311",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 8,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.6,
                    ...assignedTo(advisor1),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Failed courses"],
                },
            },
            {
                email: "advising12@student.guc.edu.eg",
                fullName: "Shady Khaled Nabil",
                role: "Advising Student",
                student: {
                    studentId: "61-09312",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 8,
                    academicStanding: "Good Academic Standing",
                    gpa: 3.1,
                    ...assignedTo(advisor1),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Failed courses"],
                },
            },
            // Only failed DMET 703, which no plan term offers once the Summer
            // and Winter offerings are published without it: an exit-exam
            // candidate (Req 108).
            {
                email: "advising13@student.guc.edu.eg",
                fullName: "Nadine Ashraf Kamel",
                role: "Advising Student",
                student: {
                    studentId: "61-09313",
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 8,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.4,
                    ...assignedTo(advisor1),
                    workflow: { status: "Not Started" },
                    advisingReasons: ["Failed courses"],
                },
            },
        ];

        const advisingStudents: UserDocument[] = [];

        for (const seedInput of advisingSeeds) {
            advisingStudents.push(await upsertUser(seedInput));
        }

        const [
            advising1,
            advising2,
            advising3,
            advising4,
            advising5,
            advising6,
            advising7,
            advising8,
            advising9,
            advising10,
            advising11,
            advising12,
            advising13,
        ] = advisingStudents as [
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
            UserDocument,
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

        const currentTerm = await AcademicTerm.findById(termId);
        if (!currentTerm) {
            throw new Error("Current academic term not found.");
        }

        const courses = await seedCourseCatalogue();

        // Schedules: advising1 (ready for review), advising5 and advising6
        // (processed); drafts for advising2-4; none for advising7-10.
        await seedStudentSchedules({
            termId,
            normalStudentId: normal1._id,
            advisingReadyId: advising1._id,
            advisingDraftId: advising2._id,
            advisingCompleteDraftId: advising3._id,
        });

        await seedAdvisingSchedule({
            studentId: advising4._id,
            termId,
            status: "draft",
            courseCodes: ["CSEN 701", "DMET 702", "DMET 704", "CSEN 605"],
        });

        await seedAdvisingSchedule({
            studentId: advising5._id,
            termId,
            status: "processed",
            courseCodes: ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II"],
        });

        await seedAdvisingSchedule({
            studentId: advising6._id,
            termId,
            status: "processed",
            courseCodes: ["MATH 203", "PHYS 202", "CSEN 202", "ENGD 301", "ELCT 201", "SM 101"],
        });

        await clearSchedules(
            [
                advising7._id,
                advising8._id,
                advising9._id,
                advising10._id,
                advising11._id,
                advising12._id,
                advising13._id,
            ],
            termId,
        );

        // Current courses match each student's schedule; failed and
        // unattended courses feed the mandatory-course candidates.
        await seedAcademicRecords(currentTerm, courses, [
            {
                student: advising1,
                unattended: ["CSEN 403"],
                current: ["CSEN 501", "MATH 501", "CSEN 503"],
            },
            {
                student: advising2,
                failed: ["MATH 501", "CSEN 503"],
                unattended: ["CSEN 501"],
                failedThenPassed: ["DMET 501"],
                current: ["CSEN 501", "MATH 501", "CSEN 503"],
            },
            {
                student: advising3,
                failed: ["MATH 401"],
                failedThenPassed: ["CSEN 403"],
                unattended: ["ELCT 401"],
                current: ["CSEN 501", "MATH 501", "CSEN 503"],
            },
            {
                student: advising4,
                failed: ["DMET 603"],
                failedThenPassed: ["COMM 401"],
                unattended: ["CSEN 605"],
                current: ["CSEN 701", "DMET 702", "DMET 704", "CSEN 605"],
            },
            {
                student: advising5,
                failedThenPassed: ["CSEN 702"],
                unattended: ["CSEN 703"],
                current: ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II"],
            },
            {
                student: advising6,
                current: ["MATH 203", "PHYS 202", "CSEN 202", "ENGD 301", "ELCT 201", "SM 101"],
            },
            {
                student: advising7,
                failed: ["MATH 301", "PHYSt 301"],
            },
            {
                student: advising8,
                failed: ["DMET 703"],
                unattended: ["DMET 706"],
            },
            // Graduation-plan students: two failed courses and one.
            {
                student: advising11,
                failed: ["CSEN 703", "CSEN 704"],
            },
            {
                student: advising12,
                failed: ["CSEN 701"],
            },
            {
                student: advising13,
                failed: ["DMET 703"],
            },
            {
                student: advising9,
                failed: ["CSEN 501", "CSEN 503"],
            },
            {
                student: advising10,
                unattended: ["DMET 904"],
            },
            {
                student: normal1,
                current: ["CSEN 301", "MATH 301", "ELCT 301"],
            },
            { student: inactive1 },
        ]);

        // Req 118: each finished semester's standing, for the probation warning.
        await applyProbationStandings();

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

        const instructors = [
            { email: "instructor1@guc.edu.eg", fullName: "Dr. Nada Sharaf" },
            { email: "instructor2@guc.edu.eg", fullName: "Eng. Omar Fathy" },
            { email: "instructor3@guc.edu.eg", fullName: "Dr. Mariam Hassan" },
            { email: "instructor4@guc.edu.eg", fullName: "Dr. Karim Adel" },
        ];
        for (const instructor of instructors) {
            await upsertUser({ ...instructor, role: "Instructor" });
        }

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
    } finally {
        await disconnectDB();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});