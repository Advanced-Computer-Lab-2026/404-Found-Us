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
import { ScheduleSwapRequest } from "./ScheduleSwapRequest.js";
import { groupCoversRegisteredCourses, isExactCourseSetMatch } from "./swapEligibility.js";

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
    const courseIds = new Map<string, Types.ObjectId>();
    let lecturerId: Types.ObjectId;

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
                assignedInstructors: [lecturerId],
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

    async function createNormalStudent(email: string, studentId: string) {
        return User.create({
            email,
            password: await hashSecret(PASSWORD),
            fullName: `Student ${studentId}`,
            role: "Normal Student",
            student: {
                studentId,
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
    }

    /** A processed standard schedule: one lecture per course at `startTime`. */
    async function createProcessedSchedule(
        studentId: Types.ObjectId,
        studyGroup: string,
        courseCodes: string[],
        startTime: string,
    ) {
        const plans = plansFor(courseCodes, startTime);
        return StudentSchedule.create({
            studentId,
            termId,
            kind: "standard",
            status: "processed",
            studyGroup,
            registeredCourses: courseCodes.map((courseCode) => ({
                courseCode,
                courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                creditHours: 3,
            })),
            requiredSessions: courseCodes.map((courseCode) => ({
                courseCode,
                courseName: COURSES.find((c) => c.courseCode === courseCode)!.courseName,
                sessionType: "lecture" as const,
                slotCount: 1,
            })),
            meetings: plans.map((plan) => ({
                courseCode: plan.courseCode,
                courseName: COURSES.find((c) => c.courseCode === plan.courseCode)!.courseName,
                sessionType: "lecture" as const,
                groupNumber: Number(studyGroup.replace(/\D/g, "")) || 1,
                day: plan.day,
                startTime: plan.startTime,
                endTime: plan.endTime,
                location: `${plan.room}-${studyGroup}`,
            })),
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

        // assignedInstructors stores user ids; the swap view resolves them to names.
        const lecturer = await User.create({
            email: "swap.lecturer@guc.edu.eg",
            password,
            fullName: "Dr. Test Lecturer",
            role: "Instructor",
        });
        lecturerId = lecturer._id;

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
        await createProcessedSchedule(normal._id, "G1", studentCourses, "08:15");

        // Two swap partners in G2 with the very same subjects, and one student
        // in G2 with an extra subject who must never see or complete the swap.
        const partner = await createNormalStudent("swap.partner@student.guc.edu.eg", "64-30004");
        await createProcessedSchedule(partner._id, "G2", studentCourses, "11:45");
        const partner2 = await createNormalStudent("swap.partner2@student.guc.edu.eg", "64-30005");
        await createProcessedSchedule(partner2._id, "G2", studentCourses, "11:45");
        const mismatch = await createNormalStudent("swap.mismatch@student.guc.edu.eg", "64-30006");
        await createProcessedSchedule(
            mismatch._id,
            "G2",
            [...studentCourses, "CSEN 401"],
            "11:45",
        );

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

        // G6: offerings unpublished, so the timetable is incomplete.
        await createGroup({
            studyGroup: "G6",
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "08:15"), {
                isPublished: false,
            }),
        });

        // Unpublished template: not listed even if the courses cover the student.
        await createGroup({
            studyGroup: "G10",
            allocatedSlots: await offerSlots(termId, plansFor(studentCourses, "08:15")),
            isPublished: false,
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
            "G4",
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

    describe("student-to-student swap requests", () => {
        let requestId: string;

        it("validates the desired groups before opening a request", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");

            const none = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: [] });
            expect(none.status).toBe(400);

            const ownGroup = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G1"] });
            expect(ownGroup.status).toBe(400);

            const missingSubject = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G2", "G5"] });
            expect(missingSubject.status).toBe(400);
            expect(missingSubject.body.error).toContain("G5");
        });

        it("opens one request for several groups and notifies only students who can take it", async () => {
            const student = await login("swap.normal@student.guc.edu.eg");
            const created = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G2", "G3", "G2"] });

            expect(created.status).toBe(201);
            expect(created.body.request).toMatchObject({
                status: "open",
                fromGroup: "G1",
                desiredGroups: ["G2", "G3"],
                toGroup: null,
                courseCodes: ["CSEN 301", "ELCT 301", "MATH 301"],
            });
            requestId = created.body.request.id;

            // Only one active request at a time.
            const second = await student
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G4"] });
            expect(second.status).toBe(409);

            const groups = await student.get("/api/swaps/whole-schedule/groups");
            expect(groups.body.activeRequest.id).toBe(requestId);
            expect(groups.body.currentSchedule.studyGroup).toBe("G1");
            expect(groups.body.currentSchedule.sessionCounts).toEqual({
                lecture: 3,
                tutorial: 0,
                lab: 0,
            });

            const requester = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
            expect(requester!.student!.workflow.status).toBe("Swap Request Open");
            expect(requester!.student!.workflow.pendingRequestTypes).toContain(
                "Whole-schedule Swap",
            );

            const notified = await Notification.find({ title: "Group swap available" });
            const emails = await User.find({
                _id: { $in: notified.map((note) => note.userId) },
            }).distinct("email");
            expect(emails.sort()).toEqual([
                "swap.partner2@student.guc.edu.eg",
                "swap.partner@student.guc.edu.eg",
            ]);
            expect(
                await Notification.countDocuments({ title: "Whole-schedule swap request" }),
            ).toBe(0);
        });

        it("lets the coordinator monitor requests but gives staff nothing to approve", async () => {
            const advisor = await login("swap.advisor@guc.edu.eg");
            expect((await advisor.get("/api/swaps/whole-schedule/requests")).status).toBe(403);
            expect(
                (await advisor.post(`/api/swaps/whole-schedule/requests/${requestId}/complete`))
                    .status,
            ).toBe(403);

            const coordinator = await login("swap.coordinator@guc.edu.eg");
            const listed = await coordinator.get("/api/swaps/whole-schedule/requests");
            expect(listed.status).toBe(200);
            expect(listed.body.requests).toEqual([
                expect.objectContaining({
                    id: requestId,
                    status: "open",
                    desiredGroups: ["G2", "G3"],
                    student: expect.objectContaining({ studentId: "64-30001" }),
                }),
            ]);

            for (const action of ["approve", "reject"]) {
                const res = await coordinator.post(
                    `/api/swaps/whole-schedule/requests/${requestId}/${action}`,
                );
                expect(res.status).toBe(404);
            }
            expect(
                (await coordinator.post(`/api/swaps/whole-schedule/requests/${requestId}/complete`))
                    .status,
            ).toBe(403);
        });

        it("shows the request only to eligible students and hides the requester", async () => {
            const partner = await login("swap.partner@student.guc.edu.eg");
            const available = await partner.get("/api/swaps/whole-schedule/requests/available");

            expect(available.status).toBe(200);
            expect(available.body.currentStudyGroup).toBe("G2");
            expect(available.body.requests).toHaveLength(1);

            const [offer] = available.body.requests;
            expect(offer).toMatchObject({
                id: requestId,
                fromGroup: "G1",
                desiredGroups: ["G2", "G3"],
                courseCodes: ["CSEN 301", "ELCT 301", "MATH 301"],
            });
            expect(offer.schedule.studyGroup).toBe("G1");
            expect(
                offer.schedule.week.flatMap((day: { sessions: unknown[] }) => day.sessions),
            ).toHaveLength(3);

            const raw = JSON.stringify(offer);
            expect(raw).not.toContain("swap.normal");
            expect(raw).not.toContain("64-30001");
            expect(raw).not.toContain("Swap Normal");
            expect(offer).not.toHaveProperty("studentId");

            const mismatch = await login("swap.mismatch@student.guc.edu.eg");
            const hidden = await mismatch.get("/api/swaps/whole-schedule/requests/available");
            expect(hidden.body.requests).toEqual([]);

            const requester = await login("swap.normal@student.guc.edu.eg");
            const own = await requester.get("/api/swaps/whole-schedule/requests/available");
            expect(own.body.requests).toEqual([]);
        });

        it("refuses completion by the requester or a student with different subjects", async () => {
            const requester = await login("swap.normal@student.guc.edu.eg");
            const ownCompletion = await requester.post(
                `/api/swaps/whole-schedule/requests/${requestId}/complete`,
            );
            expect(ownCompletion.status).toBe(400);

            const mismatch = await login("swap.mismatch@student.guc.edu.eg");
            const res = await mismatch.post(
                `/api/swaps/whole-schedule/requests/${requestId}/complete`,
            );
            expect(res.status).toBe(403);

            const request = await ScheduleSwapRequest.findById(requestId);
            expect(request!.status).toBe("open");
        });

        it("exchanges both whole schedules and lets only the first completion win", async () => {
            const requesterUser = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
            const requesterBefore = (await StudentSchedule.findOne({
                studentId: requesterUser!._id,
            }))!.toObject();
            // Both partners hold the same G2 timetable, so either may win.
            const partnerUser = await User.findOne({ email: "swap.partner@student.guc.edu.eg" });
            const partnerBefore = (await StudentSchedule.findOne({
                studentId: partnerUser!._id,
            }))!.toObject();

            const partner = await login("swap.partner@student.guc.edu.eg");
            const partner2 = await login("swap.partner2@student.guc.edu.eg");
            const results = await Promise.all([
                partner.post(`/api/swaps/whole-schedule/requests/${requestId}/complete`),
                partner2.post(`/api/swaps/whole-schedule/requests/${requestId}/complete`),
            ]);
            expect(results.map((res) => res.status).sort()).toEqual([200, 409]);

            const winner = results.find((res) => res.status === 200)!;
            expect(winner.body.request).toMatchObject({
                status: "completed",
                fromGroup: "G1",
                toGroup: "G2",
            });
            expect(winner.body.newStudyGroup).toBe("G1");

            const request = await ScheduleSwapRequest.findById(requestId);
            const winnerId = request!.completedBy!;
            const requesterAfter = await StudentSchedule.findOne({ studentId: requesterUser!._id });
            const winnerAfter = await StudentSchedule.findOne({ studentId: winnerId });

            // Groups and every slot are exchanged...
            expect(requesterAfter!.studyGroup).toBe("G2");
            expect(winnerAfter!.studyGroup).toBe("G1");
            expect(requesterAfter!.toObject().meetings).toEqual(partnerBefore.meetings);
            expect(winnerAfter!.toObject().meetings).toEqual(requesterBefore.meetings);

            // ...while registered subjects are never touched.
            expect(requesterAfter!.toObject().registeredCourses).toEqual(
                requesterBefore.registeredCourses,
            );
            expect(winnerAfter!.toObject().registeredCourses).toEqual(
                partnerBefore.registeredCourses,
            );

            const users = await User.find({ _id: { $in: [requesterUser!._id, winnerId] } });
            for (const user of users) {
                expect(user.student!.workflow.status).toBe("Swap Completed");
                expect(user.student!.workflow.pendingRequestTypes).not.toContain(
                    "Whole-schedule Swap",
                );
            }

            const done = await Notification.findOne({
                userId: requesterUser!._id,
                title: "Group swap completed",
            });
            expect(done!.body).toContain("from group G1 to group G2");

            const again = await partner2.post(
                `/api/swaps/whole-schedule/requests/${requestId}/complete`,
            );
            expect(again.status).toBe(409);
        });

        it("lists my requests and only lets me withdraw an open one", async () => {
            const requester = await login("swap.normal@student.guc.edu.eg");
            const mine = await requester.get("/api/swaps/whole-schedule/requests/mine");
            expect(mine.status).toBe(200);
            expect(mine.body.requests).toEqual([
                expect.objectContaining({ id: requestId, status: "completed", toGroup: "G2" }),
            ]);

            const closed = await requester.post(
                `/api/swaps/whole-schedule/requests/${requestId}/withdraw`,
            );
            expect(closed.status).toBe(409);

            const created = await requester
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G3"] });
            expect(created.status).toBe(201);

            const someoneElse = await login("swap.mismatch@student.guc.edu.eg");
            const notMine = await someoneElse.post(
                `/api/swaps/whole-schedule/requests/${created.body.request.id}/withdraw`,
            );
            expect(notMine.status).toBe(404);

            const withdrawn = await requester.post(
                `/api/swaps/whole-schedule/requests/${created.body.request.id}/withdraw`,
            );
            expect(withdrawn.status).toBe(200);
            expect(withdrawn.body.request.status).toBe("withdrawn");

            const user = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
            expect(user!.student!.workflow.status).toBe("Swap Withdrawn");
        });

        it("expires open requests once the swap deadline has passed", async () => {
            const requester = await login("swap.normal@student.guc.edu.eg");
            const created = await requester
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G3"] });
            expect(created.status).toBe(201);

            await AcademicTerm.updateOne(
                { _id: termId },
                { $set: { swapDeadline: new Date("2020-01-01T12:00:00Z") } },
            );

            const mine = await requester.get("/api/swaps/whole-schedule/requests/mine");
            expect(mine.body.requests[0]).toMatchObject({
                id: created.body.request.id,
                status: "expired",
            });

            const late = await requester
                .post("/api/swaps/whole-schedule/requests")
                .send({ desiredGroups: ["G3"] });
            expect(late.status).toBe(403);

            const user = await User.findOne({ email: "swap.normal@student.guc.edu.eg" });
            expect(user!.student!.workflow.status).toBe("Swap Expired");

            await AcademicTerm.updateOne({ _id: termId }, { $unset: { swapDeadline: 1 } });
        });
    });

    it("refuses a swap request from an advising student", async () => {
        const advising = await login("swap.advising@student.guc.edu.eg");
        const res = await advising
            .post("/api/swaps/whole-schedule/requests")
            .send({ desiredGroups: ["G2"] });
        expect(res.status).toBe(403);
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

    describe("groupCoversRegisteredCourses", () => {
        it("keeps a group that also teaches language and physics around the student's courses", () => {
            expect(
                groupCoversRegisteredCourses(
                    ["CSEN 301", "ELCT 301", "MATH 301"],
                    ["CSEN 301", "MATH 301", "ELCT 301", "CPS 402", "DE 303", "PHYSt 301"],
                ),
            ).toBe(true);
        });

        it("drops a group that is missing one of the student's courses", () => {
            expect(
                groupCoversRegisteredCourses(
                    ["CSEN 301", "ELCT 301", "MATH 301"],
                    ["CSEN 301", "MATH 301"],
                ),
            ).toBe(false);
        });
    });
});
