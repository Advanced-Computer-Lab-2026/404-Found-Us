import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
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
import { StudentSchedule, type IScheduleMeeting } from "../schedules/StudentSchedule.js";
import { Notification } from "../notifications/Notification.js";
import { ScheduleSwapRequest } from "./ScheduleSwapRequest.js";
import { canCompleteSwap, isExactCourseSetMatch } from "./swapEligibility.js";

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
    async function offerSlots(term: Types.ObjectId, plans: SlotPlan[]) {
        const allocations: { offeringId: Types.ObjectId; slotId: Types.ObjectId }[] = [];

        for (const plan of plans) {
            const slotId = new mongoose.Types.ObjectId();
            const courseId = courseIds.get(plan.courseCode);
            let offering = await CourseOffering.findOne({ course: courseId, term });
            const slot = {
                id: slotId,
                type: plan.type,
                groupNumber: "shared",
                day: plan.day,
                startTime: plan.startTime,
                endTime: plan.endTime,
                room: plan.room,
                maxCapacity: plan.maxCapacity ?? 30,
                assignedCount: plan.assignedCount ?? 10,
            };

            // Slots live in an offering's groups.
            if (offering) {
                offering.groups.push({
                    id: new mongoose.Types.ObjectId(),
                    groupNumber: offering.groups.length + 1,
                    lectureSlots: [slot],
                    tutorials: [],
                });
                await offering.save();
            } else {
                offering = await CourseOffering.create({
                    course: courseId,
                    term,
                    assignedInstructors: [instructorId],
                    eligibleGroups: [],
                    isPublished: true,
                    groups: [{ groupNumber: 1, lectureSlots: [slot], tutorials: [] }],
                });
            }

            allocations.push({ offeringId: offering._id, slotId });
        }

        return allocations;
    }

    async function createGroup(input: {
        term?: Types.ObjectId;
        studyGroup: string;
        isPublished?: boolean;
        allocatedSlots: { offeringId: Types.ObjectId; slotId: Types.ObjectId }[];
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
            isActive: true,
        });
        termId = term._id;

        const otherTerm = await AcademicTerm.create({
            name: "Spring 2025/2026",
            academicYear: "2025/2026",
            season: "Spring",
            isActive: false,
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

        // G6: exact match but not published.
        await createGroup({
            studyGroup: "G6",
            isPublished: false,
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "08:15")),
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

    });

    afterAll(async () => {
        await stopTestServer(replSet);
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
            "Saturday",
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
        ]);
        expect(g2.daysOff).toEqual(["Saturday", "Wednesday", "Thursday"]);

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

    it("lets a normal student request an exact-match group and notifies the coordinator", async () => {
        const student = await login("swap.normal@student.guc.edu.eg");
        const created = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G2" });

        expect(created.status).toBe(201);
        expect(created.body.request).toMatchObject({
            status: "open",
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

        // Advisors have no part in normal-student swaps (Req 122 is the Coordinator's).
        const advisor = await login("swap.advisor@guc.edu.eg");
        const refused = await advisor.get("/api/swaps/whole-schedule/requests");
        expect(refused.status).toBe(403);

        const coordinator = await login("swap.coordinator@guc.edu.eg");
        const listed = await coordinator.get("/api/swaps/whole-schedule/requests");
        expect(listed.status).toBe(200);
        expect(listed.body.requests).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    toGroup: "G2",
                    // The label the pending-work dashboard counts (Req 122)
                    status: "Open",
                    student: expect.objectContaining({ studentId: "64-30001" }),
                }),
            ]),
        );
        // Every status for the swap requests page
        const everything = await coordinator.get("/api/swaps/whole-schedule/requests?scope=all");
        expect(everything.status).toBe(200);
        expect(everything.body.requests.length).toBeGreaterThanOrEqual(
            listed.body.requests.length,
        );
        for (const request of everything.body.requests) {
            expect(["Open", "Completed", "Withdrawn", "Expired"]).toContain(request.status);
        }

        const staffNotes = await Notification.find({
            type: "REQUEST",
            title: "Whole-schedule swap request",
        });
        const recipients = staffNotes.map((note) => note.userId.toString());
        const advisorUser = await User.findOne({ email: "swap.advisor@guc.edu.eg" });
        const coordinatorUser = await User.findOne({ email: "swap.coordinator@guc.edu.eg" });
        expect(recipients).toContain(coordinatorUser!._id.toString());
        expect(recipients).not.toContain(advisorUser!._id.toString());

        const moved = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G3" });
        expect(moved.status).toBe(200);
        expect(moved.body.request.toGroup).toBe("G3");
        expect(moved.body.request.id).toBe(created.body.request.id);

        const groups = await student.get("/api/swaps/whole-schedule/groups");
        expect(groups.body.pendingRequest.toGroup).toBe("G3");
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

            expect(res.status).toBe(200); // updating the existing pending request
            expect(res.body.request).toMatchObject({
                status: "open",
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

            // Viewer has their own pending request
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

        describe("Requirement 117: students are told that a swap has opened", () => {
            const TITLE = "Group swap opened";
            const OPEN = "/api/swaps/whole-schedule/open-requests";

            async function notesFor(email: string) {
                const user = await User.findOne({ email });
                return Notification.find({ userId: user!._id, title: TITLE });
            }

            beforeEach(async () => {
                await ScheduleSwapRequest.deleteMany({ studentId: peerStudentUser._id });
                await Notification.deleteMany({ title: TITLE });
            });

            it("tells an eligible student, without naming the requester, and links to the request", async () => {
                const peer = await login("swap.peer@student.guc.edu.eg");
                const created = await peer
                    .post("/api/swaps/whole-schedule/requests")
                    .send({ desiredGroups: ["G1"] });
                expect(created.status).toBe(201);

                const notes = await notesFor("swap.normal@student.guc.edu.eg");
                expect(notes).toHaveLength(1);
                expect(notes[0]!.type).toBe("SCHEDULE");
                expect(notes[0]!.link).toMatchObject({
                    kind: "swap-request",
                    id: created.body.request.id,
                });
                expect(notes[0]!.body).toContain("group G2");
                expect(notes[0]!.body).toContain("group G1");
                // The open-requests page hides who asked, and so does the notification.
                expect(notes[0]!.body).not.toContain("Peer Normal Student");
                expect(notes[0]!.body).not.toContain("64-30099");

                // The page lists the very request the notification is about.
                const viewer = await login("swap.normal@student.guc.edu.eg");
                const listed = await viewer.get(OPEN);
                expect(listed.body.requests.map((r: { id: string }) => r.id)).toContain(
                    created.body.request.id,
                );
            });

            it("tells only the eligible student: not the requester, staff or other groups", async () => {
                const peer = await login("swap.peer@student.guc.edu.eg");
                await peer.post("/api/swaps/whole-schedule/requests").send({ desiredGroups: ["G1"] });

                const normal = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
                const recipients = (await Notification.find({ title: TITLE })).map((note) =>
                    note.userId.toString(),
                );
                expect(recipients).toEqual([normal!._id.toString()]);
            });

            it("tells nobody when no one is in a group the requester asked for", async () => {
                const peer = await login("swap.peer@student.guc.edu.eg");
                const created = await peer
                    .post("/api/swaps/whole-schedule/requests")
                    .send({ desiredGroups: ["G3"] });
                expect(created.status).toBe(201);

                expect(await Notification.countDocuments({ title: TITLE })).toBe(0);
                // The page agrees: the student in G1 is not offered it either.
                const viewer = await login("swap.normal@student.guc.edu.eg");
                const listed = await viewer.get(OPEN);
                expect(listed.body.requests.map((r: { id: string }) => r.id)).not.toContain(
                    created.body.request.id,
                );
            });

            it("does not repeat the notification when the request is edited", async () => {
                const peer = await login("swap.peer@student.guc.edu.eg");
                await peer.post("/api/swaps/whole-schedule/requests").send({ desiredGroups: ["G1"] });
                const edited = await peer
                    .post("/api/swaps/whole-schedule/requests")
                    .send({ desiredGroups: ["G1", "G3"] });
                expect(edited.status).toBe(200);

                expect(await notesFor("swap.normal@student.guc.edu.eg")).toHaveLength(1);
            });
        });
    });

    describe("Requirement 37: complete whole-schedule swap request", () => {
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
                isPublished: true,
                allocatedSlots: await offerSlots(termId, plansFor(sharedCourses, "08:15")),
            });
            req37TemplateG2 = await StandardSchedule.create({
                term: termId,
                major: "CS",
                semester: 3,
                studyGroup: "G2-R37",
                isPublished: true,
                allocatedSlots: await offerSlots(termId, plansFor(sharedCourses, "11:45")),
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

            // Verify database request stayed pending (no partial update)
            const checkReq = await ScheduleSwapRequest.findById(failingReq._id);
            expect(checkReq?.status).toBe("open");
        });
    });

    // Req 30: an assigned student's schedule is their template; nothing is saved with them.
    describe("Requirements 36 and 37 for students assigned to a template", () => {
        const courses = ["CSEN 301", "MATH 301", "ELCT 301"];
        type Template = InstanceType<typeof StandardSchedule>;
        let sequence = 0;
        let viewer: InstanceType<typeof User>;
        let peer: InstanceType<typeof User>;
        let viewerTemplate: Template;
        let peerTemplate: Template;
        let swapRequest: InstanceType<typeof ScheduleSwapRequest>;
        let agent: Awaited<ReturnType<typeof login>>;

        async function assignedStudent(template: Template) {
            const n = ++sequence;
            const student = await User.create({
                email: `swap.template${n}@student.guc.edu.eg`,
                password: await hashSecret(PASSWORD),
                fullName: `Template Student ${n}`,
                role: "Normal Student",
                student: {
                    studentId: `64-9${String(n).padStart(4, "0")}`,
                    studentType: "Normal",
                    major: "CS",
                    currentSemester: 3,
                    academicStanding: "Good Academic Standing",
                    assignedScheduleId: template._id,
                    workflow: { status: "Schedule Assigned" },
                },
            });
            await StudentSchedule.create({
                studentId: student._id,
                termId,
                kind: "standard",
                status: "processed",
                studyGroup: template.studyGroup,
            });
            return student;
        }

        async function template(courseCodes: string[], startTime: string) {
            return createGroup({
                studyGroup: `T${++sequence}`,
                allocatedSlots: await offerSlots(termId, plansFor(courseCodes, startTime)),
            });
        }

        async function openRequest(student: InstanceType<typeof User>, desiredGroup: string) {
            return ScheduleSwapRequest.create({
                studentId: student._id,
                termId,
                fromGroup: "stale",
                desiredGroups: [desiredGroup],
                courseCodes: courses,
                status: "open",
            });
        }

        const visible = async () => {
            const res = await agent.get("/api/swaps/whole-schedule/open-requests").expect(200);
            return res.body.requests as {
                id: string;
                currentGroup: string;
                schedule: { meetings: { courseCode: string; startTime: string }[] };
            }[];
        };
        const complete = () =>
            agent.post(`/api/swaps/whole-schedule/requests/${String(swapRequest._id)}/complete`);
        const templateOf = async (student: InstanceType<typeof User>) =>
            String((await User.findById(student._id))!.student!.assignedScheduleId);

        beforeEach(async () => {
            viewerTemplate = await template(courses, "08:15");
            peerTemplate = await template(courses, "11:45");
            viewer = await assignedStudent(viewerTemplate);
            peer = await assignedStudent(peerTemplate);
            swapRequest = await openRequest(peer, viewerTemplate.studyGroup);
            agent = await login(viewer.email);
        });

        /** Nothing about either student may have changed. */
        async function expectUntouched() {
            expect((await ScheduleSwapRequest.findById(swapRequest._id))!.status).toBe("open");
            expect(await templateOf(viewer)).toBe(String(viewerTemplate._id));
            expect(await templateOf(peer)).toBe(String(peerTemplate._id));
        }

        it("shows the request with the requester's current group and complete schedule", async () => {
            const found = await visible();
            expect(found).toHaveLength(1);
            expect(found[0]!.id).toBe(String(swapRequest._id));
            expect(found[0]!.currentGroup).toBe(peerTemplate.studyGroup);
            expect(found[0]!.schedule.meetings.map((m) => m.courseCode).sort()).toEqual(
                [...courses].sort(),
            );
            expect(found[0]!.schedule.meetings.every((m) => m.startTime === "11:45")).toBe(true);
            expect(JSON.stringify(found)).not.toContain(peer.fullName);
            expect(JSON.stringify(found)).not.toContain(peer.student!.studentId);
        });

        it("exchanges the two templates, and each student then has the other's week", async () => {
            const res = await complete().expect(200);
            expect(res.body).toMatchObject({
                fromGroup: viewerTemplate.studyGroup,
                toGroup: peerTemplate.studyGroup,
            });
            expect(await templateOf(viewer)).toBe(String(peerTemplate._id));
            expect(await templateOf(peer)).toBe(String(viewerTemplate._id));
            const groups = await StudentSchedule.find({
                studentId: { $in: [viewer._id, peer._id] },
            });
            expect(
                Object.fromEntries(groups.map((g) => [String(g.studentId), g.studyGroup])),
            ).toEqual({
                [String(viewer._id)]: peerTemplate.studyGroup,
                [String(peer._id)]: viewerTemplate.studyGroup,
            });
            await complete().expect(409);

            // Req 38: both see the swap, with the groups that changed hands.
            const saved = await ScheduleSwapRequest.findById(swapRequest._id);
            expect(saved!.completedFromGroup).toBe(viewerTemplate.studyGroup);
            const mine = await agent.get("/api/swaps/whole-schedule/my-requests").expect(200);
            expect(mine.body.requests).toHaveLength(1);
            expect(mine.body.requests[0]).toMatchObject({
                status: "Completed",
                completedByMe: true,
                originalGroup: viewerTemplate.studyGroup,
                movedTo: peerTemplate.studyGroup,
            });
            const peerAgent = await login(peer.email);
            const theirs = await peerAgent.get("/api/swaps/whole-schedule/my-requests").expect(200);
            expect(theirs.body.requests[0]).toMatchObject({
                completedByMe: false,
                originalGroup: peerTemplate.studyGroup,
                movedTo: viewerTemplate.studyGroup,
            });
        });

        it("hides and refuses a requester whose template teaches other courses", async () => {
            peerTemplate = await template(["CSEN 301", "CSEN 401"], "11:45");
            await User.updateOne(
                { _id: peer._id },
                { $set: { "student.assignedScheduleId": peerTemplate._id } },
            );
            expect(await visible()).toEqual([]);
            const res = await complete().expect(400);
            expect(res.body.error).toContain("do not match exactly");
            await expectUntouched();
        });

        it("ignores saved courses that differ from the template", async () => {
            peerTemplate = await template(["CSEN 301", "CSEN 401"], "11:45");
            await User.updateOne(
                { _id: peer._id },
                { $set: { "student.assignedScheduleId": peerTemplate._id } },
            );
            const registeredCourses = courses.map((courseCode) => ({
                courseCode,
                courseName: courseCode,
                creditHours: 3,
            }));
            await StudentSchedule.updateMany(
                { studentId: { $in: [viewer._id, peer._id] } },
                { $set: { registeredCourses } },
            );
            expect(await visible()).toEqual([]);
            await complete().expect(400);
            await expectUntouched();
        });

        it("hides and refuses a requester whose template is no longer published", async () => {
            await StandardSchedule.updateOne({ _id: peerTemplate._id }, { isPublished: false });
            expect(await visible()).toEqual([]);
            await complete().expect(409);
            await expectUntouched();
        });

        it("refuses two students whose courses cannot be found", async () => {
            await User.updateMany(
                { _id: { $in: [viewer._id, peer._id] } },
                { $set: { "student.assignedScheduleId": null } },
            );
            await complete().expect(409);
            expect((await ScheduleSwapRequest.findById(swapRequest._id))!.status).toBe("open");
        });

        it("refuses to exchange a template for a saved schedule", async () => {
            await User.updateOne({ _id: peer._id }, { $set: { "student.assignedScheduleId": null } });
            await StudentSchedule.updateOne(
                { studentId: peer._id },
                {
                    $set: {
                        registeredCourses: courses.map((courseCode) => ({
                            courseCode,
                            courseName: courseCode,
                            creditHours: 3,
                        })),
                    },
                },
            );
            await complete().expect(409);
            expect(await templateOf(viewer)).toBe(String(viewerTemplate._id));
        });

        it("hides and refuses a requester who was moved into the viewer's group", async () => {
            await User.updateOne(
                { _id: peer._id },
                { $set: { "student.assignedScheduleId": viewerTemplate._id } },
            );
            expect(await visible()).toEqual([]);
            await complete().expect(409);
        });

        it("refuses after the swap deadline", async () => {
            await AcademicTerm.updateOne(
                { _id: termId },
                { $set: { swapDeadline: new Date(Date.now() - 2 * 864e5) } },
            );
            await complete().expect(403);
            await AcademicTerm.updateOne({ _id: termId }, { $unset: { swapDeadline: 1 } });
            await expectUntouched();
        });

        it("lets only the first of two students complete it", async () => {
            const rival = await assignedStudent(viewerTemplate);
            const rivalAgent = await login(rival.email);
            const results = await Promise.all([
                complete(),
                rivalAgent.post(
                    `/api/swaps/whole-schedule/requests/${String(swapRequest._id)}/complete`,
                ),
            ]);
            expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
            const moved = [await templateOf(viewer), await templateOf(rival)];
            expect(moved.filter((id) => id === String(peerTemplate._id))).toHaveLength(1);
        });
    });

    describe("Requirement 38: view submitted or completed swap requests (my-requests)", () => {
        let studentUser: InstanceType<typeof User>;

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

            await User.create({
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

        it("lists another student's request this student completed, but not open ones", async () => {
            const other = await User.findOne({ email: "swap.r38.other@student.guc.edu.eg" });
            await ScheduleSwapRequest.create({
                studentId: other!._id,
                termId,
                fromGroup: "G2",
                desiredGroups: ["G1", "G3"],
                courseCodes: ["CSEN 301"],
                status: "completed",
                completedBy: studentUser._id,
                completedFromGroup: "G1",
                completedAt: new Date(),
            });
            await ScheduleSwapRequest.create({
                studentId: other!._id,
                termId,
                fromGroup: "G2",
                desiredGroups: ["G1"],
                courseCodes: ["CSEN 301"],
                status: "open",
            });

            const agent = await login("swap.r38.me@student.guc.edu.eg");
            const res = await agent.get("/api/swaps/whole-schedule/my-requests").expect(200);
            const completed = res.body.requests.filter(
                (item: { completedByMe: boolean }) => item.completedByMe,
            );
            expect(completed).toHaveLength(1);
            expect(completed[0]).toMatchObject({
                status: "Completed",
                originalGroup: "G1",
                movedTo: "G2",
                desiredGroups: ["G2"],
            });
            expect(JSON.stringify(res.body)).not.toContain("R38 Other Student");
            await ScheduleSwapRequest.deleteMany({ studentId: other!._id });
        });

        it("says which group an older completed request moved the student to", async () => {
            await ScheduleSwapRequest.deleteMany({ studentId: studentUser._id });
            // This student swapped from G6 into G1, before the group was recorded.
            await ScheduleSwapRequest.create({
                studentId: studentUser._id,
                termId,
                fromGroup: "G6",
                desiredGroups: ["G4", "G1"],
                courseCodes: ["CSEN 301"],
                status: "completed",
                completedAt: new Date(),
            });
            const agent = await login("swap.r38.me@student.guc.edu.eg");
            const res = await agent.get("/api/swaps/whole-schedule/my-requests").expect(200);
            expect(res.body.requests[0]).toMatchObject({ originalGroup: "G6", movedTo: "G1" });
            await ScheduleSwapRequest.deleteMany({ studentId: studentUser._id });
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

    describe("canCompleteSwap", () => {
        const base = {
            viewerGroup: "G1" as string | null,
            viewerCourseCodes: ["CSEN 301", "MATH 301"],
            requesterGroup: "G2",
            requesterCourseCodes: ["math 301", "csen 301"],
            desiredGroups: ["G1", "G3"],
        };

        it("accepts a requester in another group who asked for the viewer's group", () => {
            expect(canCompleteSwap(base)).toBe(true);
        });

        it("refuses a viewer who has no group", () => {
            expect(canCompleteSwap({ ...base, viewerGroup: null })).toBe(false);
        });

        it("refuses a requester who was already moved into the viewer's group", () => {
            expect(canCompleteSwap({ ...base, requesterGroup: "G1" })).toBe(false);
        });

        it("refuses two students whose subjects differ", () => {
            expect(canCompleteSwap({ ...base, requesterCourseCodes: ["CSEN 301"] })).toBe(false);
            expect(
                canCompleteSwap({ ...base, requesterCourseCodes: ["CSEN 301", "MATH 301", "ELCT 301"] }),
            ).toBe(false);
        });

        it("refuses a viewer whose group the requester did not ask for", () => {
            expect(canCompleteSwap({ ...base, desiredGroups: ["G3", "G4"] })).toBe(false);
        });
    });
});
