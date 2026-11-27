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

    return { admin, coordinator, advisors, advisingStudents, normal1, inactive1, instructors, instructorIds };
}
