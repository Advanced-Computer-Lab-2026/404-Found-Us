import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import mongoose, { type Types } from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import {
    CourseOffering,
    type ICourseOfferingSlot,
    type SlotType,
} from "../offerings/CourseOffering.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { User } from "../users/User.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { Notification } from "../notifications/Notification.js";
import {
    migrateLegacyPendingSwapRequests,
    ScheduleSwapRequest,
} from "./ScheduleSwapRequest.js";
import { isExactCourseSetMatch } from "./swapEligibility.js";

const PASSWORD = "Password123!";

const COURSES = [
    { courseCode: "CSEN 301", courseName: "Data Structures and Algorithms" },
    { courseCode: "MATH 301", courseName: "Mathematics III" },
    { courseCode: "ELCT 301", courseName: "Electric Circuits I" },
    { courseCode: "CSEN 401", courseName: "Computer Programming Lab" },
];

/** One slot per course, so a group's course set is just its allocated courses. */
interface SlotPlan {
    courseCode: string;
    type: SlotType;
    day: ICourseOfferingSlot["day"];
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity?: number;
    assignedCount?: number;
}

describe("Whole-schedule swap eligibility", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;
    let otherTermId: Types.ObjectId;
    let instructorId: Types.ObjectId;
    const courseIds = new Map<string, Types.ObjectId>();

    /** Creates an offering holding these slots and returns their allocations. */
    async function offerSlots(
        term: Types.ObjectId,
        plans: SlotPlan[],
        options: { isPublished?: boolean } = {},
    ) {
        const allocations: { offeringId: Types.ObjectId; slotId: Types.ObjectId }[] = [];

        for (const plan of plans) {
            const slotId = new mongoose.Types.ObjectId();
            const offering = await CourseOffering.create({
                course: courseIds.get(plan.courseCode),
                term,
                assignedInstructors: [instructorId],
                eligibleGroups: [],
                isPublished: options.isPublished ?? true,
                slots: [
                    {
                        id: slotId,
                        type: plan.type,
                        groupNumber: "shared",
                        day: plan.day,
                        startTime: plan.startTime,
                        endTime: plan.endTime,
                        room: plan.room,
                        maxCapacity: plan.maxCapacity ?? 30,
                        assignedCount: plan.assignedCount ?? 10,
                    },
                ],
            });

            allocations.push({ offeringId: offering._id, slotId });
        }

        return allocations;
    }

    async function createGroup(input: {
        term?: Types.ObjectId;
        studyGroup: string;
        allocatedSlots: { offeringId: Types.ObjectId; slotId: Types.ObjectId }[];
        isPublished?: boolean;
    }) {
        return StandardSchedule.create({
            term: input.term ?? termId,
            major: "CS",
            semester: 3,
            studyGroup: input.studyGroup,
            allocatedSlots: input.allocatedSlots,
            isPublished: input.isPublished ?? true,
        });
    }

    function plansFor(courseCodes: string[], startTime: string): SlotPlan[] {
        const [hours = 0, mins = 0] = startTime.split(":").map(Number);
        const end = hours * 60 + mins + 90;
        const endTime = `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;

        return courseCodes.map((courseCode, index) => ({
            courseCode,
            type: "Lecture" as SlotType,
            day: (["Sunday", "Monday", "Tuesday", "Wednesday"] as const)[index % 4]!,
            startTime,
            endTime,
            room: `H${index + 1}`,
        }));
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2025/2026",
            academicYear: "2025/2026",
            season: "Winter",
            isCurrent: true,
        });
        termId = term._id;

        const otherTerm = await AcademicTerm.create({
            name: "Spring 2025/2026",
            academicYear: "2025/2026",
            season: "Spring",
            isCurrent: false,
        });
        otherTermId = otherTerm._id;

        for (const course of COURSES) {
            const created = await Course.create({
                ...course,
                creditHours: 3,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 3,
                offeringSeason: "Winter",
                prerequisites: [],
            });
            courseIds.set(course.courseCode, created._id);
        }

        const normal = await User.create({
            email: "swap.normal@student.guc.edu.eg",
            password,
            fullName: "Swap Normal",
            role: "Normal Student",
            student: {
                studentId: "64-30001",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });

        await User.create({
            email: "swap.advising@student.guc.edu.eg",
            password,
            fullName: "Swap Advising",
            role: "Advising Student",
            student: {
                studentId: "64-30002",
                studentType: "Advising",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });

        const instructor = await User.create({
            email: "swap.instructor@guc.edu.eg",
            password,
            fullName: "Dr. Test Lecturer",
            role: "Instructor",
        });
        instructorId = instructor._id;

        await User.create({
            email: "swap.advisor@guc.edu.eg",
            password,
            fullName: "Swap Advisor",
            role: "Advisor",
        });
        await User.create({
            email: "swap.coordinator@guc.edu.eg",
            password,
            fullName: "Swap Coordinator",
            role: "Coordinator",
        });

        const noSchedule = await User.create({
            email: "swap.nonew@student.guc.edu.eg",
            password,
            fullName: "Swap Without Schedule",
            role: "Normal Student",
            student: {
                studentId: "64-30003",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Not Started" },
            },
        });
        void noSchedule;

        // The student is registered for exactly these three and sits in G1.
        const studentCourses = ["CSEN 301", "MATH 301", "ELCT 301"];
        await StudentSchedule.create({
            studentId: normal._id,
            termId,
            kind: "standard",
            status: "processed",
            studyGroup: "G1",
            registeredCourses: studentCourses.map((courseCode) => ({
                courseCode,
                courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                creditHours: 3,
            })),
            requiredSessions: [],
            meetings: [],
        });

        // G1: the student's own group (exact match, excluded by rule 4).
        await createGroup({
            studyGroup: "G1",
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "08:15")),
        });

        // G2: exact match, eligible.
        await createGroup({
            studyGroup: "G2",
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "11:45")),
        });

        // G3: exact match with a single seat left, eligible but tight.
        await createGroup({
            studyGroup: "G3",
            allocatedSlots: await offerSlots(
                termId,
                plansFor(studentCourses, "13:30").map((plan, index) => ({
                    ...plan,
                    maxCapacity: 30,
                    assignedCount: index === 0 ? 29 : 10,
                })),
            ),
        });

        // G4: one subject too many.
        await createGroup({
            studyGroup: "G4",
            allocatedSlots: await offerSlots(
                termId,
                plansFor([...studentCourses, "CSEN 401"], "08:15"),
            ),
        });

        // G5: one subject missing.
        await createGroup({
            studyGroup: "G5",
            allocatedSlots: await offerSlots(termId, plansFor(["CSEN 301", "MATH 301"], "08:15")),
        });

        // G6: exact match but the offerings are unpublished, so it is partial.
        await createGroup({
            studyGroup: "G6",
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "08:15"), {
                isPublished: false,
            }),
        });

        // G7: exact match but one allocated slot no longer exists.
        const g7 = await offerSlots(termId, plansFor(studentCourses, "10:00"));
        await createGroup({
            studyGroup: "G7",
            allocatedSlots: [
                ...g7,
                { offeringId: g7[0]!.offeringId, slotId: new mongoose.Types.ObjectId() },
            ],
        });

        // G8: exact match but in a different term.
        await createGroup({
            term: otherTermId,
            studyGroup: "G8",
            allocatedSlots: await offerSlots(otherTermId, plansFor(studentCourses, "08:15")),
        });

        // G9: complete and exact, but the schedule template itself is unpublished.
        await createGroup({
            studyGroup: "G9",
            isPublished: false,
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "15:30")),
        });

    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("migrates legacy pending swap statuses to open", async () => {
        const collection = mongoose.connection.collection(
            ScheduleSwapRequest.collection.collectionName,
        );
        const requestId = new mongoose.Types.ObjectId();
        await collection.insertOne({
            _id: requestId,
            studentId: new mongoose.Types.ObjectId(),
            termId,
            fromGroup: "G1",
            desiredGroups: ["G2"],
            courseCodes: ["CSEN 301"],
            status: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        try {
            await migrateLegacyPendingSwapRequests();
            const migrated = await collection.findOne({ _id: requestId });
            expect(migrated?.status).toBe("open");
        } finally {
            await collection.deleteOne({ _id: requestId });
        }
    });

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    it("returns only the groups whose course set exactly matches", async () => {
        const agent = await login("swap.normal@student.guc.edu.eg");
        const res = await agent.get("/api/swaps/whole-schedule/groups");

        expect(res.status).toBe(200);
        expect(res.body.currentStudyGroup).toBe("G1");
        expect(res.body.registeredCourseCodes).toEqual(["CSEN 301", "ELCT 301", "MATH 301"]);
        expect(res.body.emptyReason).toBeNull();

        // G1 own group, G4 extra, G5 missing, G6 unpublished, G7 dangling slot,
        // G8 other term -- all excluded.
        expect(res.body.groups.map((group: { studyGroup: string }) => group.studyGroup)).toEqual([
            "G2",
            "G3",
        ]);
    });

    it("hides unpublished schedule templates and lists them after publication", async () => {
        const template = await StandardSchedule.findOne({ term: termId, studyGroup: "G9" });
        expect(template).not.toBeNull();
        if (!template) throw new Error("Unpublished schedule test fixture is missing");

        const agent = await login("swap.normal@student.guc.edu.eg");
        const beforePublish = await agent.get("/api/swaps/whole-schedule/groups");
        expect(beforePublish.body.groups).not.toEqual(
            expect.arrayContaining([expect.objectContaining({ studyGroup: "G9" })]),
        );

        try {
            template.isPublished = true;
            await template.save();

            const afterPublish = await agent.get("/api/swaps/whole-schedule/groups");
            expect(afterPublish.body.groups).toEqual(
                expect.arrayContaining([expect.objectContaining({ studyGroup: "G9" })]),
            );
        } finally {
            template.isPublished = false;
            await template.save();
        }
    });

    it("matches template courses without requiring identical allocated slot IDs", async () => {
        const student = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
        const schedule = await StudentSchedule.findOne({ studentId: student?._id, termId });
        const template = await StandardSchedule.findOne({ term: termId, studyGroup: "G1" });
        expect(student).not.toBeNull();
        expect(schedule).not.toBeNull();
        expect(template).not.toBeNull();
        if (!student || !schedule || !template) throw new Error("Swap test fixtures are missing");

        const originalAssignedScheduleId = student.student?.assignedScheduleId;
        const originalRegisteredCourses = schedule.registeredCourses;
        const originalAllocations = template.allocatedSlots.map((allocation) => ({
            offeringId: allocation.offeringId,
            slotId: allocation.slotId,
        }));

        try {
            student.student!.assignedScheduleId = template._id;
            await student.save();
            schedule.registeredCourses = [];
            await schedule.save();
            template.allocatedSlots = originalAllocations.map((allocation) => ({
                offeringId: allocation.offeringId,
                slotId: new mongoose.Types.ObjectId(),
            }));
            await template.save();

            const agent = await login("swap.normal@student.guc.edu.eg");
            const res = await agent.get("/api/swaps/whole-schedule/groups");

            expect(res.status).toBe(200);
            expect(res.body.currentStudyGroup).toBe("G1");
            expect(res.body.registeredCourseCodes).toEqual([
                "CSEN 301",
                "ELCT 301",
                "MATH 301",
            ]);
            expect(res.body.groups.map((group: { studyGroup: string }) => group.studyGroup)).toEqual([
                "G2",
                "G3",
            ]);
        } finally {
            student.student!.assignedScheduleId = originalAssignedScheduleId;
            await student.save();
            schedule.registeredCourses = originalRegisteredCourses;
            await schedule.save();
            template.allocatedSlots = originalAllocations;
            await template.save();
        }
    });

    it("reports seats from the tightest slot in the group", async () => {
        const agent = await login("swap.normal@student.guc.edu.eg");
        const res = await agent.get("/api/swaps/whole-schedule/groups");

        const [g2, g3] = res.body.groups;
        expect(g2.seatsAvailable).toBe(20);
        expect(g2.hasSpace).toBe(true);
        expect(g3.seatsAvailable).toBe(1);
        expect(g3.hasSpace).toBe(true);
    });

    it("returns a full week with session details and days off", async () => {
        const agent = await login("swap.normal@student.guc.edu.eg");
        const res = await agent.get("/api/swaps/whole-schedule/groups");

        const g2 = res.body.groups[0];
        expect(g2.courseCodes).toEqual(["CSEN 301", "ELCT 301", "MATH 301"]);
        expect(g2.sessionCounts).toEqual({ lecture: 3, tutorial: 0, lab: 0 });
        expect(g2.week.map((day: { day: string }) => day.day)).toEqual([
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
        ]);
        expect(g2.daysOff).toEqual(["Wednesday", "Thursday"]);

        const sunday = g2.week.find((day: { day: string }) => day.day === "Sunday");
        expect(sunday.sessions).toEqual([
            {
                courseCode: "CSEN 301",
                courseName: "Data Structures and Algorithms",
                sessionType: "lecture",
                groupNumber: "shared",
                day: "Sunday",
                startTime: "11:45",
                endTime: "13:15",
                location: "H1",
                instructor: "Dr. Test Lecturer",
                seatsRemaining: 20,
            },
        ]);
    });

    it("refuses advising students and anonymous callers", async () => {
        const anonymous = await request(app).get("/api/swaps/whole-schedule/groups");
        expect(anonymous.status).toBe(401);

        const advising = await login("swap.advising@student.guc.edu.eg");
        const res = await advising.get("/api/swaps/whole-schedule/groups");
        expect(res.status).toBe(403);
    });

    it("requires a processed schedule first", async () => {
        const agent = await login("swap.nonew@student.guc.edu.eg");
        const res = await agent.get("/api/swaps/whole-schedule/groups");

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("You need a processed schedule before you can swap groups");
    });

    it("lets a normal student request an exact-match group without notifying staff", async () => {
        const student = await login("swap.normal@student.guc.edu.eg");
        const created = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G2" });

        expect(created.status).toBe(201);
        expect(created.body.request).toMatchObject({
            status: "Open",
            fromGroup: "G1",
            toGroup: "G2",
            courseCodes: ["CSEN 301", "ELCT 301", "MATH 301"],
        });

        const ownGroup = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G1" });
        expect(ownGroup.status).toBe(400);

        const extra = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G4" });
        expect(extra.status).toBe(400);

        const advisor = await login("swap.advisor@guc.edu.eg");
        const listed = await advisor.get("/api/swaps/whole-schedule/requests");
        expect(listed.status).toBe(200);
        expect(listed.body.requests).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    toGroup: "G2",
                    student: expect.objectContaining({ studentId: "64-30001" }),
                }),
            ]),
        );

        const advisorNotes = await Notification.find({
            type: "REQUEST",
            title: "Open whole-schedule swap request",
        });
        const noteRecipients = await User.find({
            _id: { $in: advisorNotes.map((note) => note.userId) },
        });
        expect(noteRecipients.every((recipient) => recipient.role === "Normal Student")).toBe(true);

        const moved = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G3" });
        expect(moved.status).toBe(200);
        expect(moved.body.request.toGroup).toBe("G3");
        expect(moved.body.request.id).toBe(created.body.request.id);

        const groups = await student.get("/api/swaps/whole-schedule/groups");
        expect(groups.body.openRequest.toGroup).toBe("G3");
    });

    it("refuses a swap request from an advising student", async () => {
        const advising = await login("swap.advising@student.guc.edu.eg");
        const res = await advising
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G2" });
        expect(res.status).toBe(403);
    });

    describe("Requirement 35: multi-group swap request submission and validations", () => {
        it("accepts an array of desired groups and populates current group and schedule", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G2", "G3"] });

            expect(res.status).toBe(200); // updating the existing open request
            expect(res.body.request).toMatchObject({
                status: "Open",
                fromGroup: "G1",
                toGroup: "G2",
                desiredGroups: ["G2", "G3"],
                courseCodes: ["CSEN 301", "ELCT 301", "MATH 301"],
            });
        });

        it("rejects an empty desiredGroups array", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: [] });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe("At least one desired group number is required");
        });

        it("rejects if any of the desired groups is not eligible", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G2", "G4"] }); // G4 has extra courses

            expect(res.status).toBe(400);
            expect(res.body.error).toContain("Group \"G4\" is not an exact match");
        });

        it("rejects if any desired group is the student's own group", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G1", "G2"] }); // G1 is own group

            expect(res.status).toBe(400);
            expect(res.body.error).toContain("Group \"G1\" is not an exact match");
        });

        it("ignores client attempts to forge studentId, fromGroup or courseCodes", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const fakeId = new mongoose.Types.ObjectId();
            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({
                    studentId: fakeId,
                    fromGroup: "HACKED_GROUP",
                    courseCodes: ["FAKE 999"],
                    desiredGroups: ["G3"],
                });

            expect(res.status).toBe(200);
            // Must have populated from authenticated student's processed record, not client body
            expect(res.body.request.fromGroup).toBe("G1");
            expect(res.body.request.courseCodes).toEqual(["CSEN 301", "ELCT 301", "MATH 301"]);
            expect(res.body.request.toGroup).toBe("G3");
        });

        it("updates the single active swap request instead of creating duplicates", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const normalUser = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });

            const countBefore = await ScheduleSwapRequest.countDocuments({
                studentId: normalUser!._id,
                status: "open",
            });
            expect(countBefore).toBe(1);

            const res = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G2"] });

            expect(res.status).toBe(200);

            const countAfter = await ScheduleSwapRequest.countDocuments({
                studentId: normalUser!._id,
                status: "open",
            });
            expect(countAfter).toBe(1);
        });
    });

    describe("Requirement 36: view open whole-schedule swap requests", () => {
        let peerStudentUser: InstanceType<typeof User>;
        let peerStudentCourses: string[];

        beforeAll(async () => {
            const password = await hashSecret(PASSWORD);
            peerStudentCourses = ["CSEN 301", "MATH 301", "ELCT 301"];
            const peerTemplate = await StandardSchedule.findOne({ term: termId, studyGroup: "G2" });
            expect(peerTemplate).not.toBeNull();

            // Peer student is in Group G2 with the exact same courses
            peerStudentUser = await User.create({
                email: "swap.peer@student.guc.edu.eg",
                password,
                fullName: "Peer Normal Student",
                role: "Normal Student",
                student: {
                    studentId: "64-30099",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    assignedScheduleId: peerTemplate!._id,
                    workflow: { status: "Schedule Assigned" },
                },
            });

            await StudentSchedule.create({
                studentId: peerStudentUser._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: "G2",
                registeredCourses: peerStudentCourses.map((courseCode) => ({
                    courseCode,
                    courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                    creditHours: 3,
                })),
                requiredSessions: [],
                meetings: [
                    {
                        courseCode: "CSEN 301",
                        courseName: "Data Structures and Algorithms",
                        sessionType: "lecture",
                        groupNumber: 2,
                        day: "Sunday",
                        startTime: "11:45",
                        endTime: "13:15",
                        location: "C3.201",
                        instructor: "Dr. Nada Sharaf",
                    },
                ],
            });
        });

        it("refuses unauthenticated callers and non-normal students", async () => {
            const anon = request(app);
            const resAnon = await anon.get("/api/swaps/whole-schedule/open-requests");
            expect(resAnon.status).toBe(401);

            const advising = await login("swap.advising@student.guc.edu.eg");
            const resAdv = await advising.get("/api/swaps/whole-schedule/open-requests");
            expect(resAdv.status).toBe(403);
            expect(resAdv.body.error).toBe("Only normal students can view eligible swap requests");
        });

        it("refuses student without a processed schedule", async () => {
            const noSchedule = await login("swap.nonew@student.guc.edu.eg");
            const res = await noSchedule.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(404);
            expect(res.body.error).toBe("You need a processed schedule before you can view swap requests");
        });

        it("notifies eligible normal students about a new open request", async () => {
            await ScheduleSwapRequest.deleteMany({ studentId: peerStudentUser._id });
            const peer = await login("swap.peer@student.guc.edu.eg");
            const created = await peer
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G1", "G3"] });

            expect(created.status).toBe(201);
            const notifications = await Notification.find({
                type: "REQUEST",
                title: "Open whole-schedule swap request",
                "link.id": created.body.request.id,
            });
            const viewer = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
            const recipientIds = notifications.map((notification) => notification.userId.toString());

            expect(recipientIds).toContain(viewer!._id.toString());
            expect(
                notifications.every(
                    (notification) =>
                        !notification.body.includes("Peer Normal Student") &&
                        !notification.body.includes("64-30099") &&
                        !notification.body.includes("swap.peer@student.guc.edu.eg"),
                ),
            ).toBe(true);
        });

        it("shows eligible open requests matching viewer's current group, term, and courses", async () => {
            // Peer student (in G2) creates a swap request desiring G1 (viewer's group)
            await ScheduleSwapRequest.deleteMany({ studentId: peerStudentUser._id });
            const peerRequest = await ScheduleSwapRequest.create({
                studentId: peerStudentUser._id,
                termId,
                fromGroup: "G2",
                desiredGroups: ["G1", "G3"],
                courseCodes: peerStudentCourses,
                status: "open",
            });

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.requests)).toBe(true);
            const found = res.body.requests.find((r: { id: string }) => r.id === peerRequest._id.toString());
            expect(found).toBeDefined();
            expect(found.currentGroup).toBe("G2");
            expect(found.desiredGroups).toEqual(["G1", "G3"]);
            expect(found.schedule.meetings).toHaveLength(1);
            expect(found.schedule.meetings[0]).toMatchObject({
                courseCode: "CSEN 301",
                sessionType: "lecture",
                startTime: "11:45",
                endTime: "13:15",
            });

            // PRIVACY: verify NO identifying details are leaked
            expect(found.student).toBeUndefined();
            expect(found.studentId).toBeUndefined();
            expect(found.email).toBeUndefined();
            expect(found.fullName).toBeUndefined();
            expect(JSON.stringify(res.body)).not.toContain("Peer Normal Student");
            expect(JSON.stringify(res.body)).not.toContain("64-30099");
            expect(JSON.stringify(res.body)).not.toContain("swap.peer@student.guc.edu.eg");
        });

        it("does NOT return viewer's own swap request", async () => {
            const viewer = await login("swap.normal@student.guc.edu.eg");
            const normalUser = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });

            // Viewer has their own open request
            const ownRequest = await ScheduleSwapRequest.findOne({
                studentId: normalUser!._id,
                status: "open",
            });
            expect(ownRequest).toBeDefined();

            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            expect(ids).not.toContain(ownRequest!._id.toString());
        });

        it("does NOT return requests where viewer's current group is NOT in desiredGroups", async () => {
            // Peer updates request to desire only G4 (not G1)
            await ScheduleSwapRequest.updateOne(
                { studentId: peerStudentUser._id },
                { $set: { desiredGroups: ["G4"] } },
            );

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            const peerReq = await ScheduleSwapRequest.findOne({ studentId: peerStudentUser._id });
            expect(ids).not.toContain(peerReq!._id.toString());
        });

        it("does NOT return requests when course sets do NOT match", async () => {
            // Create another student with DIFFERENT courses in G2
            const password = await hashSecret(PASSWORD);
            const diffCoursesStudent = await User.create({
                email: "swap.diff@student.guc.edu.eg",
                password,
                fullName: "Different Courses Student",
                role: "Normal Student",
                student: {
                    studentId: "64-30088",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });

            await StudentSchedule.create({
                studentId: diffCoursesStudent._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: "G2",
                registeredCourses: [
                    { courseCode: "CSEN 301", courseName: "Data Structures", creditHours: 3 },
                    { courseCode: "CSEN 401", courseName: "Programming Lab", creditHours: 3 }, // extra course
                ],
                requiredSessions: [],
                meetings: [],
            });

            const diffReq = await ScheduleSwapRequest.create({
                studentId: diffCoursesStudent._id,
                termId,
                fromGroup: "G2",
                desiredGroups: ["G1"],
                courseCodes: ["CSEN 301", "CSEN 401"],
                status: "open",
            });

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            expect(ids).not.toContain(diffReq._id.toString());
        });

        it("does NOT return requests belonging to a different term", async () => {
            const diffTermReq = await ScheduleSwapRequest.create({
                studentId: peerStudentUser._id,
                termId: otherTermId,
                fromGroup: "G2",
                desiredGroups: ["G1"],
                courseCodes: peerStudentCourses,
                status: "open",
            });

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            expect(ids).not.toContain(diffTermReq._id.toString());
        });

        it("does NOT return requests where requester schedule is not processed", async () => {
            await StudentSchedule.updateOne(
                { studentId: peerStudentUser._id, termId },
                { $set: { status: "draft" } },
            );

            await ScheduleSwapRequest.updateOne(
                { studentId: peerStudentUser._id, termId },
                { $set: { desiredGroups: ["G1"], status: "open" } },
            );

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            const peerReq = await ScheduleSwapRequest.findOne({ studentId: peerStudentUser._id, termId });
            expect(ids).not.toContain(peerReq!._id.toString());

            // Restore status to processed
            await StudentSchedule.updateOne(
                { studentId: peerStudentUser._id, termId },
                { $set: { status: "processed" } },
            );
        });

        it("does NOT return requests that are not Open (approved or rejected)", async () => {
            // Set peer request status to approved
            await ScheduleSwapRequest.updateOne(
                { studentId: peerStudentUser._id, termId },
                { $set: { desiredGroups: ["G1"], status: "approved" } },
            );

            const viewer = await login("swap.normal@student.guc.edu.eg");
            const res = await viewer.get("/api/swaps/whole-schedule/open-requests");
            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { id: string }) => r.id);
            const peerReq = await ScheduleSwapRequest.findOne({ studentId: peerStudentUser._id, termId });
            expect(ids).not.toContain(peerReq!._id.toString());
        });
    });

   /*  describe("Requirement 37: complete whole-schedule swap request", () => {
        let requesterUser: InstanceType<typeof User>;
        let completerUser: InstanceType<typeof User>;
        const sharedCourses = ["CSEN 301", "MATH 301", "ELCT 301"];
        const requesterMeetings: IScheduleMeeting[] = [
            {
                courseCode: "CSEN 301",
                courseName: "Data Structures and Algorithms",
                sessionType: "lecture",
                groupNumber: 2,
                day: "Sunday",
                startTime: "08:15",
                endTime: "09:45",
                location: "C3.201",
                instructor: "Dr. Nada Sharaf",
            },
            {
                courseCode: "MATH 301",
                courseName: "Mathematics III",
                sessionType: "tutorial",
                groupNumber: 2,
                day: "Monday",
                startTime: "10:00",
                endTime: "11:30",
                location: "C6.202",
                instructor: "Eng. Mariam Saleh",
            },
            {
                courseCode: "ELCT 301",
                courseName: "Electric Circuits I",
                sessionType: "lab",
                groupNumber: 2,
                day: "Tuesday",
                startTime: "11:45",
                endTime: "13:15",
                location: "C1.101",
                instructor: "Eng. Youssef Kamal",
            },
        ];
        const completerMeetings: IScheduleMeeting[] = [
            {
                courseCode: "CSEN 301",
                courseName: "Data Structures and Algorithms",
                sessionType: "lecture",
                groupNumber: 1,
                day: "Sunday",
                startTime: "11:45",
                endTime: "13:15",
                location: "C3.301",
                instructor: "Dr. Nada Sharaf",
            },
            {
                courseCode: "MATH 301",
                courseName: "Mathematics III",
                sessionType: "tutorial",
                groupNumber: 1,
                day: "Monday",
                startTime: "13:45",
                endTime: "15:15",
                location: "C6.302",
                instructor: "Eng. Mariam Saleh",
            },
            {
                courseCode: "ELCT 301",
                courseName: "Electric Circuits I",
                sessionType: "lab",
                groupNumber: 1,
                day: "Wednesday",
                startTime: "08:15",
                endTime: "09:45",
                location: "C1.201",
                instructor: "Eng. Youssef Kamal",
            },
        ];

        let req37TemplateG1: InstanceType<typeof StandardSchedule>;
        let req37TemplateG2: InstanceType<typeof StandardSchedule>;

        beforeAll(async () => {
            const password = await hashSecret(PASSWORD);

            req37TemplateG1 = await StandardSchedule.create({
                term: termId,
                major: "CS",
                semester: 3,
                studyGroup: "G1-R37",
                allocatedSlots: await offerSlots(termId, plansFor(sharedCourses, "08:15")),
                isPublished: true,
            });
            req37TemplateG2 = await StandardSchedule.create({
                term: termId,
                major: "CS",
                semester: 3,
                studyGroup: "G2-R37",
                allocatedSlots: await offerSlots(termId, plansFor(sharedCourses, "11:45")),
                isPublished: true,
            });

            requesterUser = await User.create({
                email: "swap.r37.req@student.guc.edu.eg",
                password,
                fullName: "R37 Requester",
                role: "Normal Student",
                student: {
                    studentId: "64-37001",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    assignedScheduleId: req37TemplateG2._id,
                    workflow: { status: "Swap Request Open" },
                },
            });

            completerUser = await User.create({
                email: "swap.r37.comp@student.guc.edu.eg",
                password,
                fullName: "R37 Completer",
                role: "Normal Student",
                student: {
                    studentId: "64-37002",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    assignedScheduleId: req37TemplateG1._id,
                    workflow: { status: "Schedule Assigned" },
                },
            });

            await StudentSchedule.create({
                studentId: requesterUser._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: "G2-R37",
                registeredCourses: sharedCourses.map((courseCode) => ({
                    courseCode,
                    courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                    creditHours: 3,
                })),
                requiredSessions: [],
                meetings: requesterMeetings,
            });

            await StudentSchedule.create({
                studentId: completerUser._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: "G1-R37",
                registeredCourses: sharedCourses.map((courseCode) => ({
                    courseCode,
                    courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                    creditHours: 3,
                })),
                requiredSessions: [],
                meetings: completerMeetings,
            });
        });

        it("successfully completes a swap and exchanges groups and every meeting slot (lecture, tutorial, lab)", async () => {
            const swapReq = await ScheduleSwapRequest.create({
                studentId: requesterUser._id,
                termId,
                fromGroup: "G2-R37",
                desiredGroups: ["G1-R37"],
                courseCodes: sharedCourses,
                status: "open",
            });

            const completerAgent = await login("swap.r37.comp@student.guc.edu.eg");
            const res = await completerAgent.post(
                `/api/swaps/whole-schedule/requests/${swapReq._id.toString()}/complete`,
            );

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                message: "Schedule swap completed successfully",
                fromGroup: "G1-R37",
                toGroup: "G2-R37",
            });

            // Verify Request status is updated to completed
            const updatedReq = await ScheduleSwapRequest.findById(swapReq._id);
            expect(updatedReq?.status).toBe("completed");
            expect(updatedReq?.completedBy?.toString()).toBe(completerUser._id.toString());
            expect(updatedReq?.completedAt).toBeInstanceOf(Date);

            // Verify Completer student schedule & group exchanged
            const compSchedule = await StudentSchedule.findOne({
                studentId: completerUser._id,
                termId,
            });
            expect(compSchedule?.studyGroup).toBe("G2-R37");
            expect(compSchedule?.meetings).toMatchObject(requesterMeetings);
            // Verify registered courses intact
            expect(compSchedule?.registeredCourses.map((c) => c.courseCode)).toEqual(sharedCourses);

            // Verify Requester student schedule & group exchanged
            const reqSchedule = await StudentSchedule.findOne({
                studentId: requesterUser._id,
                termId,
            });
            expect(reqSchedule?.studyGroup).toBe("G1-R37");
            expect(reqSchedule?.meetings).toMatchObject(completerMeetings);
            expect(reqSchedule?.registeredCourses.map((c) => c.courseCode)).toEqual(sharedCourses);

            // Verify User documents updated (assignedScheduleId and workflow)
            const freshCompUser = await User.findById(completerUser._id);
            expect(freshCompUser?.student?.assignedScheduleId?.toString()).toBe(
                req37TemplateG2._id.toString(),
            );
            expect(freshCompUser?.student?.workflow.status).toBe("Swap Completed");

            const freshReqUser = await User.findById(requesterUser._id);
            expect(freshReqUser?.student?.assignedScheduleId?.toString()).toBe(
                req37TemplateG1._id.toString(),
            );
            expect(freshReqUser?.student?.workflow.status).toBe("Swap Completed");

            // Verify completion notifications created for both
            const notes = await Notification.find({
                userId: { $in: [requesterUser._id, completerUser._id] },
                title: "Schedule swap completed",
            });
            expect(notes).toHaveLength(2);
        });

        it("prevents duplicate completion of an already completed request", async () => {
            const swapReq = await ScheduleSwapRequest.findOne({
                studentId: requesterUser._id,
                status: "completed",
            });
            expect(swapReq).toBeDefined();

            const completerAgent = await login("swap.r37.comp@student.guc.edu.eg");
            const res = await completerAgent.post(
                `/api/swaps/whole-schedule/requests/${swapReq!._id.toString()}/complete`,
            );

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("no longer open");
        });

        it("prevents completing own swap request", async () => {
            const ownReq = await ScheduleSwapRequest.create({
                studentId: requesterUser._id,
                termId,
                fromGroup: "G1-R37",
                desiredGroups: ["G2-R37"],
                courseCodes: sharedCourses,
                status: "open",
            });

            const requesterAgent = await login("swap.r37.req@student.guc.edu.eg");
            const res = await requesterAgent.post(
                `/api/swaps/whole-schedule/requests/${ownReq._id.toString()}/complete`,
            );

            expect(res.status).toBe(400);
            expect(res.body.error).toBe("You cannot complete your own swap request");
        });

        it("handles concurrent completion attempts gracefully (only first wins)", async () => {
            // Setup a new swap request
            const openReq = await ScheduleSwapRequest.create({
                studentId: requesterUser._id,
                termId,
                fromGroup: "G1-R37",
                desiredGroups: ["G2-R37"],
                courseCodes: sharedCourses,
                status: "open",
            });

            const agent = await login("swap.r37.comp@student.guc.edu.eg");

            // Run 2 simultaneous completion requests
            const [call1, call2] = await Promise.all([
                agent.post(`/api/swaps/whole-schedule/requests/${openReq._id.toString()}/complete`),
                agent.post(`/api/swaps/whole-schedule/requests/${openReq._id.toString()}/complete`),
            ]);

            const statuses = [call1.status, call2.status].sort();
            expect(statuses).toEqual([200, 409]);
        });

        it("rolls back all changes if an error occurs within the transaction", async () => {
            const failingReq = await ScheduleSwapRequest.create({
                studentId: requesterUser._id,
                termId,
                fromGroup: "G2-R37",
                desiredGroups: ["NON_EXISTENT_GROUP"],
                courseCodes: sharedCourses,
                status: "open",
            });

            const completerAgent = await login("swap.r37.comp@student.guc.edu.eg");
            const res = await completerAgent.post(
                `/api/swaps/whole-schedule/requests/${failingReq._id.toString()}/complete`,
            );

            expect(res.status).toBe(400);

            // Verify database request stayed open (no partial update)
            const checkReq = await ScheduleSwapRequest.findById(failingReq._id);
            expect(checkReq?.status).toBe("open");
        });
    });  */

    describe("Requirement 38: view submitted or completed swap requests (my-requests)", () => {
        let studentUser: InstanceType<typeof User>;
        let otherStudentUser: InstanceType<typeof User>;

        beforeAll(async () => {
            const password = await hashSecret(PASSWORD);
            studentUser = await User.create({
                email: "swap.r38.me@student.guc.edu.eg",
                password,
                fullName: "R38 Test Student",
                role: "Normal Student",
                student: {
                    studentId: "64-38001",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });

            otherStudentUser = await User.create({
                email: "swap.r38.other@student.guc.edu.eg",
                password,
                fullName: "R38 Other Student",
                role: "Normal Student",
                student: {
                    studentId: "64-38002",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });

            await StudentSchedule.create({
                studentId: studentUser._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: "G1",
                registeredCourses: [
                    { courseCode: "CSEN 301", courseName: "Data Structures", creditHours: 3 },
                ],
                requiredSessions: [],
                meetings: [
                    {
                        courseCode: "CSEN 301",
                        courseName: "Data Structures",
                        sessionType: "lecture",
                        groupNumber: 1,
                        day: "Sunday",
                        startTime: "08:15",
                        endTime: "09:45",
                        location: "C3.101",
                    },
                ],
            });
        });

        it("refuses unauthenticated callers and non-normal students", async () => {
            const anon = request(app);
            const resAnon = await anon.get("/api/swaps/whole-schedule/my-requests");
            expect(resAnon.status).toBe(401);

            const advising = await login("swap.advising@student.guc.edu.eg");
            const resAdv = await advising.get("/api/swaps/whole-schedule/my-requests");
            expect(resAdv.status).toBe(403);
            expect(resAdv.body.error).toBe("Only normal students can view their swap requests");
        });

        it("returns empty list when student has no swap requests", async () => {
            const agent = await login("swap.r38.other@student.guc.edu.eg");
            const res = await agent.get("/api/swaps/whole-schedule/my-requests");
            expect(res.status).toBe(200);
            expect(res.body.requests).toEqual([]);
        });

        it("strictly enforces ownership: never returns requests of other students", async () => {
            // Create request for studentUser
            await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            // otherStudent logs in and queries their own requests
            const otherAgent = await login("swap.r38.other@student.guc.edu.eg");
            // Client passing query params or body attempting to forge studentId
            const res = await otherAgent
                .get("/api/swaps/whole-schedule/my-requests")
                .query({ studentId: studentUser._id.toString() });

            expect(res.status).toBe(200);
            expect(res.body.requests).toEqual([]);
        });

        it("correctly surfaces all required statuses: Open, Completed, Withdrawn, Expired", async () => {
            await ScheduleSwapRequest.deleteMany({ studentId: studentUser._id });

            // 1. Open request in active term
            const openReq = await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId,
                fromGroup: "G1",
                desiredGroups: ["G2", "G3"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            // 2. Completed request
            const compReq = await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "completed",
                completedAt: new Date(),
            });

            // 3. Withdrawn request
            const withdrawnReq = await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId,
                fromGroup: "G1",
                desiredGroups: ["G3"],
                courseCodes: ["CSEN 301"],
                status: "withdrawn",
            });

            // 4. Expired request (e.g. term deadline passed)
            const expiredTerm = await AcademicTerm.create({
                name: "Past Term",
                academicYear: "2024/2025",
                season: "Winter",
                termStart: new Date("2024-09-01"),
                termEnd: new Date("2025-01-31"),
                teachingStart: new Date("2024-09-15"),
                teachingEnd: new Date("2024-12-20"),
                swapDeadline: new Date("2024-10-01"), // in the past
                isActive: false,
            });

            const expiredReq = await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId: expiredTerm._id,
                fromGroup: "G1",
                desiredGroups: ["G4"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const agent = await login("swap.r38.me@student.guc.edu.eg");
            const res = await agent.get("/api/swaps/whole-schedule/my-requests");

            expect(res.status).toBe(200);
            expect(res.body.requests).toHaveLength(4);

            const byId = new Map(res.body.requests.map((r: { id: string }) => [r.id, r]));

            const openPresented = byId.get(openReq._id.toString()) as any;
            expect(openPresented.status).toBe("Open");
            expect(openPresented.originalGroup).toBe("G1");
            expect(openPresented.desiredGroups).toEqual(["G2", "G3"]);
            expect(openPresented.schedule).toBeDefined();
            expect(openPresented.schedule.meetings).toHaveLength(1);

            const compPresented = byId.get(compReq._id.toString()) as any;
            expect(compPresented.status).toBe("Completed");
            expect(compPresented.completedAt).toBeDefined();

            const withPresented = byId.get(withdrawnReq._id.toString()) as any;
            expect(withPresented.status).toBe("Withdrawn");

            const expPresented = byId.get(expiredReq._id.toString()) as any;
            expect(expPresented.status).toBe("Expired");
        });
    });

    describe("Requirement 39: withdraw open whole-schedule swap request", () => {
        let ownerStudent: InstanceType<typeof User>;
        let otherStudent: InstanceType<typeof User>;
        let partnerStudent: InstanceType<typeof User>;
        let activeTermDoc: InstanceType<typeof AcademicTerm>;
        let expiredTermDoc: InstanceType<typeof AcademicTerm>;

        beforeAll(async () => {
            const password = await hashSecret(PASSWORD);

            activeTermDoc = await AcademicTerm.create({
                name: "Active Swap Term R39",
                academicYear: "2029/2030",
                season: "Winter",
                termStart: new Date("2029-09-01"),
                termEnd: new Date("2030-01-31"),
                teachingStart: new Date("2029-09-15"),
                teachingEnd: new Date("2029-12-20"),
                swapDeadline: new Date(Date.now() + 86400000), // tomorrow
                isActive: true,
            });

            expiredTermDoc = await AcademicTerm.create({
                name: "Expired Swap Term R39",
                academicYear: "2021/2022",
                season: "Spring",
                termStart: new Date("2022-02-01"),
                termEnd: new Date("2022-06-30"),
                teachingStart: new Date("2022-02-15"),
                teachingEnd: new Date("2022-05-20"),
                swapDeadline: new Date(Date.now() - 86400000), // yesterday
                isActive: false,
            });

            ownerStudent = await User.create({
                email: "swap.r39.owner@student.guc.edu.eg",
                password,
                fullName: "R39 Owner Student",
                role: "Normal Student",
                student: {
                    studentId: "64-39001",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Swap Request Open" },
                },
            });

            otherStudent = await User.create({
                email: "swap.r39.other@student.guc.edu.eg",
                password,
                fullName: "R39 Other Student",
                role: "Normal Student",
                student: {
                    studentId: "64-39002",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });

            partnerStudent = await User.create({
                email: "swap.r39.partner@student.guc.edu.eg",
                password,
                fullName: "R39 Partner Student",
                role: "Normal Student",
                student: {
                    studentId: "64-39003",
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Schedule Assigned" },
                },
            });
        });

        it("refuses unauthenticated callers and non-normal students", async () => {
            const anon = request(app);
            const resAnon = await anon.post(
                `/api/swaps/whole-schedule/requests/${new mongoose.Types.ObjectId()}/withdraw`,
            );
            expect(resAnon.status).toBe(401);

            const advising = await login("swap.advising@student.guc.edu.eg");
            const resAdv = await advising.post(
                `/api/swaps/whole-schedule/requests/${new mongoose.Types.ObjectId()}/withdraw`,
            );
            expect(resAdv.status).toBe(403);
            expect(resAdv.body.error).toBe("Only normal students can withdraw a schedule swap request");
        });

        it("returns 404 for nonexistent swap request", async () => {
            const agent = await login("swap.r39.owner@student.guc.edu.eg");
            const res = await agent.post(
                `/api/swaps/whole-schedule/requests/${new mongoose.Types.ObjectId()}/withdraw`,
            );
            expect(res.status).toBe(404);
            expect(res.body.error).toBe("Swap request not found");
        });

        it("returns 403 when trying to withdraw another student's request", async () => {
            const openReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: activeTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const otherAgent = await login("swap.r39.other@student.guc.edu.eg");
            const res = await otherAgent.post(
                `/api/swaps/whole-schedule/requests/${openReq._id.toString()}/withdraw`,
            );
            expect(res.status).toBe(403);
            expect(res.body.error).toBe("You can only withdraw your own swap request");

            // Verify status is untouched
            const checkReq = await ScheduleSwapRequest.findById(openReq._id);
            expect(checkReq?.status).toBe("open");
            await ScheduleSwapRequest.deleteOne({ _id: openReq._id });
        });

        it("successfully withdraws own open request and updates status to Withdrawn", async () => {
            const openReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: activeTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const ownerAgent = await login("swap.r39.owner@student.guc.edu.eg");
            const res = await ownerAgent.post(
                `/api/swaps/whole-schedule/requests/${openReq._id.toString()}/withdraw`,
            );

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                message: "Swap request successfully withdrawn",
                request: {
                    id: openReq._id.toString(),
                    status: "Withdrawn",
                    internalStatus: "withdrawn",
                },
            });

            // Verify in DB
            const checkReq = await ScheduleSwapRequest.findById(openReq._id);
            expect(checkReq?.status).toBe("withdrawn");
            expect(checkReq?.withdrawnAt).toBeInstanceOf(Date);

            // Verify student workflow status updated to Swap Withdrawn
            const checkUser = await User.findById(ownerStudent._id);
            expect(checkUser?.student?.workflow.status).toBe("Swap Withdrawn");
        });

        it("refuses to withdraw a request that is already Withdrawn", async () => {
            const withdrawnReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: activeTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "withdrawn",
                withdrawnAt: new Date(),
            });

            const ownerAgent = await login("swap.r39.owner@student.guc.edu.eg");
            const res = await ownerAgent.post(
                `/api/swaps/whole-schedule/requests/${withdrawnReq._id.toString()}/withdraw`,
            );

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("already been withdrawn");
        });

        it("refuses to withdraw a request that is Completed", async () => {
            const completedReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: activeTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "completed",
                completedAt: new Date(),
            });

            const ownerAgent = await login("swap.r39.owner@student.guc.edu.eg");
            const res = await ownerAgent.post(
                `/api/swaps/whole-schedule/requests/${completedReq._id.toString()}/withdraw`,
            );

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("completed swap request cannot be withdrawn");
        });

        it("refuses to withdraw an Expired request (either status=expired or term deadline passed)", async () => {
            const expiredReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: expiredTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G2"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const ownerAgent = await login("swap.r39.owner@student.guc.edu.eg");
            const res = await ownerAgent.post(
                `/api/swaps/whole-schedule/requests/${expiredReq._id.toString()}/withdraw`,
            );

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("expired swap request cannot be withdrawn");
        });

        it("safely handles concurrent withdrawal attempts (only one succeeds)", async () => {
            const openReq = await ScheduleSwapRequest.create({
                studentId: ownerStudent._id,
                termId: activeTermDoc._id,
                fromGroup: "G1",
                desiredGroups: ["G3"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const ownerAgent = await login("swap.r39.owner@student.guc.edu.eg");

            const [call1, call2] = await Promise.all([
                ownerAgent.post(`/api/swaps/whole-schedule/requests/${openReq._id.toString()}/withdraw`),
                ownerAgent.post(`/api/swaps/whole-schedule/requests/${openReq._id.toString()}/withdraw`),
            ]);

            const statuses = [call1.status, call2.status].sort();
            expect(statuses).toEqual([200, 409]);
        });
    });

    describe("isExactCourseSetMatch", () => {
        it("accepts the same set in any order or casing", () => {
            expect(isExactCourseSetMatch(["CSEN 301", "MATH 301"], ["math 301", "csen 301"])).toBe(
                true,
            );
        });

        it("rejects an extra subject in the group", () => {
            expect(isExactCourseSetMatch(["CSEN 301"], ["CSEN 301", "MATH 301"])).toBe(false);
        });

        it("rejects a missing subject in the group", () => {
            expect(isExactCourseSetMatch(["CSEN 301", "MATH 301"], ["CSEN 301"])).toBe(false);
        });

        it("ignores duplicates on either side", () => {
            expect(isExactCourseSetMatch(["CSEN 301", "CSEN 301"], ["CSEN 301"])).toBe(true);
        });

        it("treats two empty sets as equal", () => {
            expect(isExactCourseSetMatch([], [])).toBe(true);
        });
    });
});
