import {
    User,
    type IUser,
    type UserRole,
    type UserDocument,
} from "../../modules/users/User.js";
import type { Types } from "mongoose";
import { catalogue } from "./schedule.eval.js";
import { hashSecret } from "../../utils/hash.js";

/** Every seeded account logs in with this password. */
export const EVAL_PASSWORD = "Password123!";

type SeedUserInput = Partial<Omit<IUser, "password">> & {
    email: string;
    fullName: string;
    role: UserRole;
};

async function upsertUser(data: SeedUserInput): Promise<UserDocument> {
    const password = await hashSecret(EVAL_PASSWORD);
    let user = await User.findOne({ email: data.email });
    if (user) {
        Object.assign(user, { isActive: true, ...data }, { password });
    } else {
        user = new User({ ...data, password });
    }
    await user.save();
    return user;
}

/**
 * Each advising student's advisor. scenarios.eval.ts assigns them through the real
 * route (Req 14), which notifies the advisor (Req 119). advising6 has none (F02).
 */
export const ADVISOR_OF: Record<string, string> = {
    advising1: "advisor1", advising2: "advisor1", advising3: "advisor3", "salma.mahran": "advisor1",
    advising5: "advisor1", advising7: "advisor5", advising8: "advisor2", advising9: "advisor4",
    advising10: "advisor3",
};

/**
 * The user base of the main seed (seed.ts), copied so the evaluation data can
 * change without touching it. Same emails, student IDs and password.
 */
export async function seedEvalUsers() {
    // Created first: course offerings reference instructors by user id.
    const instructors = [
        { email: "instructor1@guc.edu.eg", fullName: "Dr. Nada Sharaf" },
        { email: "instructor2@guc.edu.eg", fullName: "Eng. Omar Fathy" },
        { email: "instructor3@guc.edu.eg", fullName: "Dr. Mariam Hassan" },
        { email: "instructor4@guc.edu.eg", fullName: "Dr. Karim Adel" },
    ];
    // Every lecturer and assistant the schedule catalogue names needs a user too.
    for (const entry of Object.values(catalogue)) {
        for (const fullName of [entry.lecturer, entry.assistant]) {
            if (!instructors.some((instructor) => instructor.fullName === fullName)) {
                instructors.push({
                    email: `instructor${instructors.length + 1}@guc.edu.eg`,
                    fullName,
                });
            }
        }
    }
    // Added last so the instructorN emails above keep their numbers.
    instructors.push({ email: "hadwa.hassan@guc.edu.eg", fullName: "Dr. Hadwa Hassan" });
    const instructorIds = new Map<string, Types.ObjectId>();
    for (const instructor of instructors) {
        const user = await upsertUser({ ...instructor, role: "Instructor" });
        instructorIds.set(user.fullName, user._id);
    }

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

    // Ten advising students, one per persona of "Advising System – Flow Test
    // Scenarios.xlsx". Names and IDs are the ones the earlier eval seed used.
    // GPA uses the German scale (0.7 best, 5.0 worst); 3.7 and above is probation.
    // currentSemester is the study group. Every workflow starts at "Not Started";
    // scenarios.eval.ts moves the ones that need a starting state.
    const student = (
        email: string,
        fullName: string,
        profile: Omit<NonNullable<SeedUserInput["student"]>, "studentType" | "workflow">,
    ): SeedUserInput => ({
        email: `${email}@student.guc.edu.eg`,
        fullName,
        role: "Advising Student",
        student: { studentType: "Advising", workflow: { status: "Not Started" }, ...profile },
    });
    const advisingSeeds: SeedUserInput[] = [
        // S1 (F08, F09, F10, F13): failed PHYSp 301, did not attend EDPT 201, no draft yet.
        student("advising1", "Youssef Ahmed Mansour", {
            studentId: "64-00001", major: "CS", currentSemester: 5,
            academicStanding: "Good Academic Standing", gpa: 2.45,
            advisingReasons: ["Failed courses", "Unattended courses"],
        }),
        // S2 (F08.22, F09.15): same semester as S1, draft left open.
        student("advising2", "Karim Sherif Naguib", {
            studentId: "64-07784", major: "CS", currentSemester: 5,
            academicStanding: "Good Academic Standing", gpa: 2.7,
            advisingReasons: ["Transfer"],
        }),
        // S3 (F11, F12): allowance 28, not graduating within a year. Wallet 3,000 (F11.09):
        // the app has no top-up, so the balance is seeded; paying 2,400 leaves 600 (F11.10).
        student("advising3", "Hazem Mohamed Fathy", {
            studentId: "58-11041", major: "CS", currentSemester: 7,
            academicStanding: "Good Academic Standing", gpa: 2.3, walletBalance: 3000,
            advisingReasons: ["Failed courses"],
        }),
        // S4 + S6 (F08.25, F11.01, F15.07): allowance 23, probation two semesters in a row.
        // Email salma.mahran@ (the fourth advising student, kept in this position).
        student("salma.mahran", "Salma Mahran", {
            studentId: "64-00005", major: "CS", currentSemester: 5,
            academicStanding: "Probation", gpa: 3.85,
            advisingReasons: ["Probation"],
        }),
        // S5 (F14): semesters 1-6 passed, only CSEN 701 failed (Winter only).
        student("advising5", "Shady Khaled Nabil", {
            studentId: "61-09312", major: "CS", currentSemester: 8,
            academicStanding: "Good Academic Standing", gpa: 3.1,
            advisingReasons: ["Failed courses"],
        }),
        // F02: no advisor yet.
        student("advising6", "Hana Mostafa Rizk", {
            studentId: "61-09310", major: "DMET", currentSemester: 8,
            academicStanding: "Good Academic Standing", gpa: 2.8,
            advisingReasons: ["Failed courses", "Unattended courses"],
        }),
        // Ready-made slot changes: semester 3 courses have six tutorials each.
        student("advising7", "Salma Wael Ibrahim", {
            studentId: "67-02561", major: "CS", currentSemester: 3,
            academicStanding: "Good Academic Standing", gpa: 1.4,
            advisingReasons: ["Transfer"],
        }),
        // Processed, reopened and processed again (schedule history).
        student("advising8", "Malak Tarek Abdelaziz", {
            studentId: "64-00004", major: "DMET", currentSemester: 6,
            academicStanding: "Good Academic Standing", gpa: 3.0,
            advisingReasons: ["Failed courses"],
        }),
        // Extra-hours payments in every state (wallet, refund, failed and cancelled card), then
        // free for the live bachelor test (F14.03).
        student("advising9", "Rana Ehab Mostafa", {
            studentId: "58-11040", major: "CS", currentSemester: 9,
            academicStanding: "Good Academic Standing", gpa: 2.0, walletBalance: 10000,
            advisingReasons: ["Unattended courses"],
        }),
        // Not eligible for the bachelor project: three unresolved failures.
        student("advising10", "Farida Osama Galal", {
            studentId: "61-09315", major: "CS", currentSemester: 8,
            academicStanding: "Probation", gpa: 3.95,
            advisingReasons: ["Probation", "Failed courses"],
        }),
    ];

    const advisingStudents: UserDocument[] = [];

    for (const seedInput of advisingSeeds) {
        advisingStudents.push(await upsertUser(seedInput));
    }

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

    // Elective guide (Req 129-142): the 9th-semester Normal Student that electives.seed.ts
    // uses (normal9@). Created here first so she has a real name; seedElectives then adds
    // her grades. Her electives list shows DMET 912 (Augmented and Virtual Reality) as Full.
    await upsertUser({
        email: "normal9@student.guc.edu.eg",
        fullName: "Nour Hesham Abdelaziz",
        role: "Normal Student",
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

    return { admin, coordinator, advisors, advisingStudents, normal1, inactive1, instructors, instructorIds };
}
