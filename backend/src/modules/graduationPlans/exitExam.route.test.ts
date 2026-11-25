import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { User } from "../users/User.js";
import { Notification } from "../notifications/Notification.js";
import { ExitExamRequest } from "./ExitExamRequest.js";
import { GraduationPlan } from "./GraduationPlan.js";

const PASSWORD = "Password123!";

// All 8th semester, all assigned to exam.advisor@guc.edu.eg.
const ELIGIBLE_ID = "62-88001"; // only failed STUCK 701, which no plan term offers
const SECOND_ID = "62-88002"; // the same, for the rejection path
const PLACEABLE_ID = "62-88003"; // only failed EASY 701, offered in the Summer
const TWO_FAILED_ID = "62-88004"; // failed both

const base = "/api/exit-exam-requests";
const planOf = (studentId: string) => `/api/graduation-plans/students/${studentId}`;
const JUSTIFICATION = "STUCK 701 is not offered in any of the next three terms.";

describe("Exit exams and graduation plans (Req 107-109)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    async function studentUser(studentId: string) {
        return (await User.findOne({ "student.studentId": studentId }))!;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const current = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });

        const [advisor] = await Promise.all(
            ["exam.advisor@guc.edu.eg", "exam.advisor2@guc.edu.eg"].map((email) =>
                User.create({ email, password, fullName: email, role: "Advisor" }),
            ),
        );
        await User.create({
            email: "exam.coordinator@guc.edu.eg",
            password,
            fullName: "Exam Coordinator",
            role: "Coordinator",
        });

        const course = (courseCode: string, offeringSeason: "Winter" | "Spring") =>
            Course.create({
                courseCode,
                courseName: `${courseCode} course`,
                creditHours: 4,
                courseType: "core",
                faculty: "DMET",
                recommendedSemester: 7,
                offeringSeason,
                prerequisites: [],
            });
        const stuck = await course("STUCK 701", "Spring");
        const easy = await course("EASY 701", "Winter");
        const other = await course("OTHER 101", "Winter");

        // Every plan term publishes its offerings. STUCK 701 is in none of
        // them, so it cannot be repeated before graduation.
        const offer = async (name: string, academicYear: string, season: "Winter" | "Spring" | "Summer", codes: string[]) => {
            const term = await AcademicTerm.create({ name, academicYear, season });
            for (const code of codes) {
                const offered = await Course.findOne({ courseCode: code });
                await CourseOffering.create({
                    course: offered!._id,
                    term: term._id,
                    assignedInstructors: [],
                    eligibleGroups: [],
                    isPublished: true,
                    slots: [],
                    groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                });
            }
        };
        await offer("Summer 2028", "2027/2028", "Summer", ["EASY 701", "OTHER 101"]);
        await offer("Winter 2027", "2027/2028", "Winter", ["OTHER 101"]);
        await offer("Spring 2028", "2027/2028", "Spring", ["OTHER 101"]);

        const students: [string, typeof stuck[]][] = [
            [ELIGIBLE_ID, [stuck]],
            [SECOND_ID, [stuck]],
            [PLACEABLE_ID, [easy]],
            [TWO_FAILED_ID, [stuck, easy]],
        ];
        for (const [studentId, failed] of students) {
            const user = await User.create({
                email: `${studentId}@student.guc.edu.eg`,
                password,
                fullName: `Student ${studentId}`,
                role: "Advising Student",
                student: {
                    studentId,
                    studentType: "Advising",
                    major: "DMET",
                    currentSemester: 8,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.0,
                    assignedAdvisorId: advisor!._id,
                    workflow: { status: "Processed", pendingRequestTypes: [] },
                },
            });
            await AcademicRecord.create([
                { student: user._id, course: other._id, term: current._id, status: "completed", grade: "B" },
                ...failed.map((c) => ({
                    student: user._id,
                    course: c._id,
                    term: current._id,
                    status: "failed" as const,
                    grade: "F",
                })),
            ]);
        }
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    describe("requesting an exit exam (Req 108)", () => {
        it("lists the advisor's students with whether each can get an exit exam", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            const res = await advisor.get(`${base}/eligibility`);
            expect(res.status).toBe(200);
            const byId = Object.fromEntries(
                res.body.items.map((item: { studentId: string }) => [item.studentId, item]),
            );
            expect(byId[ELIGIBLE_ID]).toMatchObject({
                canRequest: true,
                failedCourses: 1,
                course: { courseCode: "STUCK 701" },
                request: null,
            });
            expect(byId[PLACEABLE_ID]).toMatchObject({ canRequest: false, failedCourses: 1 });
            expect(byId[PLACEABLE_ID].reason).toMatch(/can be repeated/);
            expect(byId[TWO_FAILED_ID]).toMatchObject({ canRequest: false, failedCourses: 2, course: null });

            const coordinator = await login("exam.coordinator@guc.edu.eg");
            expect((await coordinator.get(`${base}/eligibility`)).status).toBe(403);
        });

        it("tells the plan page whether a request is possible and why", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");

            const eligible = await advisor.get(planOf(ELIGIBLE_ID));
            expect(eligible.body.exitExam.eligibility).toMatchObject({
                eligible: true,
                course: { courseCode: "STUCK 701" },
            });
            expect(eligible.body.exitExam.eligibility.reason).toMatch(/Not offered/);
            expect(eligible.body.exitExam.request).toBeNull();

            const placeable = await advisor.get(planOf(PLACEABLE_ID));
            expect(placeable.body.exitExam.eligibility.eligible).toBe(false);
        });

        it("only for exactly one failed course that cannot be repeated", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            const placeable = await advisor.post(`${base}/students/${PLACEABLE_ID}`).send({ justification: JUSTIFICATION });
            expect(placeable.status).toBe(422);
            expect(placeable.body.error).toMatch(/can be repeated/);

            const two = await advisor.post(`${base}/students/${TWO_FAILED_ID}`).send({ justification: JUSTIFICATION });
            expect(two.status).toBe(422);
            expect(two.body.error).toMatch(/exactly one is required/);
        });

        it("needs a justification and the student's own advisor", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            expect((await advisor.post(`${base}/students/${ELIGIBLE_ID}`).send({ justification: "short" })).status).toBe(400);

            const other = await login("exam.advisor2@guc.edu.eg");
            expect((await other.post(`${base}/students/${ELIGIBLE_ID}`).send({ justification: JUSTIFICATION })).status).toBe(403);

            const coordinator = await login("exam.coordinator@guc.edu.eg");
            expect((await coordinator.post(`${base}/students/${ELIGIBLE_ID}`).send({ justification: JUSTIFICATION })).status).toBe(403);
        });

        it("creates a pending request that identifies the course, once", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            const created = await advisor.post(`${base}/students/${ELIGIBLE_ID}`).send({ justification: JUSTIFICATION });
            expect(created.status).toBe(201);
            expect(created.body).toMatchObject({
                status: "pending",
                course: { courseCode: "STUCK 701" },
                justification: JUSTIFICATION,
            });

            const student = await studentUser(ELIGIBLE_ID);
            expect(student.student!.workflow.pendingRequestTypes).toContain("Exit Exam");
            expect(await GraduationPlan.countDocuments({ studentId: student._id, status: "draft" })).toBe(1);

            const again = await advisor.post(`${base}/students/${ELIGIBLE_ID}`).send({ justification: JUSTIFICATION });
            expect(again.status).toBe(409);

            // The list no longer offers a second request while this one waits.
            const items = (await advisor.get(`${base}/eligibility`)).body.items as {
                studentId: string;
                canRequest: boolean;
                reason: string;
                request: { status: string } | null;
            }[];
            const eligible = items.find((item) => item.studentId === ELIGIBLE_ID)!;
            expect(eligible).toMatchObject({ canRequest: false, request: { status: "pending" } });
            expect(eligible.reason).toMatch(/already awaiting the coordinator/);
        });

        it("cannot be used to submit while still pending (Req 107)", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            const plan = await advisor.get(planOf(ELIGIBLE_ID));
            expect(plan.body.exitExam.request.status).toBe("pending");
            expect(plan.body.plan.complete).toBe(false);

            const submit = await advisor.post(`${planOf(ELIGIBLE_ID)}/submit`).send({
                placements: [{ courseCode: "STUCK 701", termKey: null }],
            });
            expect(submit.status).toBe(422);
        });

        it("lists requests by role", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            expect((await advisor.get(base)).body.items).toHaveLength(1);
            const other = await login("exam.advisor2@guc.edu.eg");
            expect((await other.get(base)).body.items).toHaveLength(0);

            const coordinator = await login("exam.coordinator@guc.edu.eg");
            expect((await coordinator.get(`${base}?status=pending`)).body.items).toHaveLength(1);
            expect((await coordinator.get(`${base}?status=approved`)).body.items).toHaveLength(0);
        });
    });

    describe("deciding (Req 109) and submitting with an exit exam (Req 107)", () => {
        async function requestIdFor(studentId: string) {
            const coordinator = await login("exam.coordinator@guc.edu.eg");
            const items = (await coordinator.get(base)).body.items as { id: string; student: { studentId: string } }[];
            return items.find((item) => item.student.studentId === studentId)!.id;
        }

        it("only a Coordinator decides, with a response note, once", async () => {
            const id = await requestIdFor(ELIGIBLE_ID);
            const advisor = await login("exam.advisor@guc.edu.eg");
            expect((await advisor.post(`${base}/${id}/decision`).send({ decision: "approved", responseNote: "Fine by me." })).status).toBe(403);

            const coordinator = await login("exam.coordinator@guc.edu.eg");
            expect((await coordinator.post(`${base}/${id}/decision`).send({ decision: "approved" })).status).toBe(400);

            const approved = await coordinator
                .post(`${base}/${id}/decision`)
                .send({ decision: "approved", responseNote: "Approved: take the exit exam." });
            expect(approved.status).toBe(200);
            expect(approved.body).toMatchObject({ status: "approved", responseNote: "Approved: take the exit exam." });

            expect((await coordinator.post(`${base}/${id}/decision`).send({ decision: "rejected", responseNote: "Too late." })).status).toBe(409);
            const student = await studentUser(ELIGIBLE_ID);
            expect(student.student!.workflow.pendingRequestTypes).not.toContain("Exit Exam");
        });

        it("approval represents the course in the plan, so it can be submitted", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            const plan = await advisor.get(planOf(ELIGIBLE_ID));
            expect(plan.body.plan.unassigned).toEqual([]);
            expect(plan.body.plan.complete).toBe(true);
            expect(plan.body.plan.exitExam.course.courseCode).toBe("STUCK 701");

            const submitted = await advisor.post(`${planOf(ELIGIBLE_ID)}/submit`).send({
                placements: [{ courseCode: "STUCK 701", termKey: null }],
            });
            expect(submitted.status).toBe(200);
            expect(submitted.body.saved.status).toBe("submitted");

            // The Coordinator reviews it with the exit exam in it (Req 110).
            const coordinator = await login("exam.coordinator@guc.edu.eg");
            const list = await coordinator.get("/api/graduation-plans/submitted");
            const listed = list.body.find((p: { student: { studentId: string } }) => p.student.studentId === ELIGIBLE_ID);
            const opened = await coordinator.get(`/api/graduation-plans/submitted/${listed.id}`);
            expect(opened.body.plan.exitExam.course.courseCode).toBe("STUCK 701");
        });

        it("rejection means the course must be placed before submitting", async () => {
            const advisor = await login("exam.advisor@guc.edu.eg");
            expect((await advisor.post(`${base}/students/${SECOND_ID}`).send({ justification: JUSTIFICATION })).status).toBe(201);

            const id = await requestIdFor(SECOND_ID);
            const coordinator = await login("exam.coordinator@guc.edu.eg");
            const rejected = await coordinator
                .post(`${base}/${id}/decision`)
                .send({ decision: "rejected", responseNote: "Find a term for it." });
            expect(rejected.status).toBe(200);

            const plan = await advisor.get(planOf(SECOND_ID));
            expect(plan.body.exitExam.request).toMatchObject({ status: "rejected", responseNote: "Find a term for it." });
            expect(plan.body.plan.complete).toBe(false);
            expect(
                (await advisor.post(`${planOf(SECOND_ID)}/submit`).send({ placements: [{ courseCode: "STUCK 701", termKey: null }] })).status,
            ).toBe(422);

            // A rejected request may be corrected and made again.
            expect((await advisor.post(`${base}/students/${SECOND_ID}`).send({ justification: `${JUSTIFICATION} Again.` })).status).toBe(201);
        });

        it("keeps an approval when the draft is deleted and started again (Req 105)", async () => {
            const items = (await (await login("exam.coordinator@guc.edu.eg")).get(`${base}?status=pending`)).body.items;
            const coordinator = await login("exam.coordinator@guc.edu.eg");
            expect(
                (await coordinator.post(`${base}/${items[0].id}/decision`).send({ decision: "approved", responseNote: "Approved now." }))
                    .status,
            ).toBe(200);

            const advisor = await login("exam.advisor@guc.edu.eg");
            expect((await advisor.delete(planOf(SECOND_ID))).status).toBe(200);

            const fresh = await advisor.get(planOf(SECOND_ID));
            expect(fresh.body.saved).toBeNull();
            expect(fresh.body.plan.complete).toBe(true);
            expect(fresh.body.plan.exitExam.course.courseCode).toBe("STUCK 701");
        });
    });

    it("tells the other side about every request, submission and decision", async () => {
        const titlesFor = async (email: string) => {
            const user = await User.findOne({ email });
            return (await Notification.find({ userId: user!._id })).map((n) => n.title).sort();
        };

        // Coordinator: three exit-exam requests and one submitted plan.
        expect(await titlesFor("exam.coordinator@guc.edu.eg")).toEqual([
            "Exit-exam request",
            "Exit-exam request",
            "Exit-exam request",
            "Graduation plan submitted",
        ]);
        // Advisor: every exit-exam decision.
        expect(await titlesFor("exam.advisor@guc.edu.eg")).toEqual([
            "Exit exam approved",
            "Exit exam approved",
            "Exit exam rejected",
        ]);
        const rejected = await Notification.findOne({ title: "Exit exam rejected" });
        expect(rejected!.body).toContain("Find a term for it.");
    });

    describe("notifications (Req 117, 120)", () => {
        it("tells every Coordinator about a new request and the student about the decision", async () => {
            const coordinator = await User.findOne({ email: "exam.coordinator@guc.edu.eg" });
            const forCoordinator = await Notification.find({ userId: coordinator!._id, title: "Exit-exam request" });
            expect(forCoordinator.length).toBeGreaterThanOrEqual(2);
            expect(forCoordinator[0]!.body).toContain("waiting for your decision");

            const student = await studentUser(ELIGIBLE_ID);
            const decided = await Notification.find({ userId: student._id, title: "Exit-exam request approved" });
            expect(decided).toHaveLength(1);
            expect(decided[0]!.body).toContain("Approved: take the exit exam.");

            const second = await studentUser(SECOND_ID);
            const rejected = await Notification.find({ userId: second._id, title: "Exit-exam request rejected" });
            expect(rejected.length).toBeGreaterThanOrEqual(1);
        });
    });

    describe("student views their exit-exam requests (Req 115)", () => {
        const mine = async (studentId: string) =>
            (await login(`${studentId}@student.guc.edu.eg`)).get(`${base}/mine`);

        it("shows the status and the Coordinator's response", async () => {
            const approved = await mine(ELIGIBLE_ID);
            expect(approved.status).toBe(200);
            expect(approved.body.items).toHaveLength(1);
            expect(approved.body.items[0]).toMatchObject({
                status: "approved",
                course: { courseCode: "STUCK 701" },
                advisor: { fullName: "exam.advisor@guc.edu.eg" },
                response: { note: "Approved: take the exit exam.", coordinatorName: "Exam Coordinator" },
            });
            // The Advisor's justification is not part of what the student sees.
            expect(approved.body.items[0]).not.toHaveProperty("justification");

            const rejected = await mine(SECOND_ID);
            // A rejected request can be corrected and submitted again, so a
            // student may have several; the rejection is still listed.
            const rejection = rejected.body.items.find((item: { status: string }) => item.status === "rejected");
            expect(rejection.response.note).toBeTruthy();
        });

        it("shows a pending request with no response yet", async () => {
            const student = await studentUser(SECOND_ID);
            const latest = (await ExitExamRequest.findOne({ studentId: student._id }).sort({ createdAt: -1 }))!;
            await ExitExamRequest.updateOne(
                { _id: latest._id },
                { status: "pending", $unset: { responseNote: "", decidedBy: "", decidedAt: "" } },
            );
            const pending = await mine(SECOND_ID);
            expect(pending.body.items[0]).toMatchObject({ id: latest._id.toString(), status: "pending", response: null });
        });

        it("is empty for a student with no request and limited to advising students", async () => {
            expect((await mine(PLACEABLE_ID)).body.items).toEqual([]);
            expect((await (await login("exam.advisor@guc.edu.eg")).get(`${base}/mine`)).status).toBe(403);
            expect((await (await login("exam.coordinator@guc.edu.eg")).get(`${base}/mine`)).status).toBe(403);
            expect((await request(app).get(`${base}/mine`)).status).toBe(401);
        });
    });

    // Runs last: it uses SECOND_ID's request, set back to pending above.
    describe("a pending request that may no longer be needed", () => {
        async function pendingId() {
            const student = await studentUser(SECOND_ID);
            return (await ExitExamRequest.findOne({ studentId: student._id, status: "pending" }))!._id.toString();
        }

        it("checks again whether the course can now be placed", async () => {
            const id = await pendingId();
            const coordinator = await login("exam.coordinator@guc.edu.eg");
            const before = await coordinator.get(`${base}/${id}`);
            expect(before.status).toBe(200);
            expect(before.body.currentCheck).toMatchObject({ stillNeeded: true });
            expect(before.body).toHaveProperty("plan");

            // STUCK 701 is published in a plan term after the request was made.
            const winter = await AcademicTerm.findOne({ name: "Winter 2027" });
            const stuck = await Course.findOne({ courseCode: "STUCK 701" });
            const offering = await CourseOffering.create({
                course: stuck!._id,
                term: winter!._id,
                assignedInstructors: [],
                eligibleGroups: [],
                isPublished: true,
                slots: [],
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
            });
            const after = await coordinator.get(`${base}/${id}`);
            expect(after.body.currentCheck).toMatchObject({ stillNeeded: false });
            expect(after.body.currentCheck.reason).toMatch(/can be repeated/);
            await CourseOffering.deleteOne({ _id: offering._id });
        });

        it("lets only its own advisor withdraw it, once, and tells the coordinators", async () => {
            const id = await pendingId();
            expect((await (await login("exam.advisor2@guc.edu.eg")).post(`${base}/${id}/withdraw`)).status).toBe(403);
            expect((await (await login("exam.coordinator@guc.edu.eg")).post(`${base}/${id}/withdraw`)).status).toBe(403);

            const advisor = await login("exam.advisor@guc.edu.eg");
            const withdrawn = await advisor.post(`${base}/${id}/withdraw`);
            expect(withdrawn.status).toBe(200);
            expect(withdrawn.body).toMatchObject({ status: "withdrawn" });
            expect(withdrawn.body.withdrawnAt).toBeTruthy();
            expect((await advisor.post(`${base}/${id}/withdraw`)).status).toBe(409);

            const student = await studentUser(SECOND_ID);
            expect(student.student!.workflow.pendingRequestTypes).not.toContain("Exit Exam");
            const coordinator = await User.findOne({ email: "exam.coordinator@guc.edu.eg" });
            expect(
                await Notification.countDocuments({ userId: coordinator!._id, title: "Exit-exam request withdrawn" }),
            ).toBe(1);

            // It no longer counts as the student's request.
            const plan = await advisor.get(planOf(SECOND_ID));
            expect(plan.body.exitExam.request?.id).not.toBe(id);
        });
    });
});
