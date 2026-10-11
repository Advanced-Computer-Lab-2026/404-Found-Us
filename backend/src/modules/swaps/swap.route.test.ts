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
                assignedInstructors: ["Dr. Test Lecturer"],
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

    it("lets a normal student request an exact-match group and notifies staff", async () => {
        const student = await login("swap.normal@student.guc.edu.eg");
        const created = await student
            .post("/api/swaps/whole-schedule/requests")
            .send({ studyGroup: "G2" });

        expect(created.status).toBe(201);
        expect(created.body.request).toMatchObject({
            status: "pending",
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
        expect(extra.status).toBe(201);
        expect(extra.body.request.toGroup).toBe("G4");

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
            title: "Whole-schedule swap request",
        });
        const recipients = advisorNotes.map((note) => note.userId.toString());
        const advisorUser = await User.findOne({ email: "swap.advisor@guc.edu.eg" });
        const coordinatorUser = await User.findOne({ email: "swap.coordinator@guc.edu.eg" });
        expect(recipients).toEqual(
            expect.arrayContaining([
                advisorUser!._id.toString(),
                coordinatorUser!._id.toString(),
            ]),
        );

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
