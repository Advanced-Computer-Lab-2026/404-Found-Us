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
import { GraduationPlan } from "./GraduationPlan.js";

const PASSWORD = "Password123!";
const STUDENT_ID = "61-77001";
const READY_ID = "61-77004";

describe("Graduation plans (Req 103)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    async function makeCourse(
        courseCode: string,
        offeringSeason: "Winter" | "Spring",
        creditHours: number,
        prerequisites: string[] = [],
        faculty = "DMET",
    ) {
        return Course.create({
            courseCode,
            courseName: `${courseCode} course`,
            creditHours,
            courseType: "core",
            faculty,
            recommendedSemester: 9,
            offeringSeason,
            prerequisites,
        });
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

        const [ownAdvisor] = await Promise.all(
            ["plan.advisor@guc.edu.eg", "plan.advisor2@guc.edu.eg"].map((email) =>
                User.create({ email, password, fullName: email, role: "Advisor" }),
            ),
        );

        // DMET student in semester 8 with GPA 2.0: a 24-hour standard limit.
        const student = await User.create({
            email: "plan.student@student.guc.edu.eg",
            password,
            fullName: "Plan Student",
            role: "Advising Student",
            student: {
                studentId: STUDENT_ID,
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.0,
                assignedAdvisorId: ownAdvisor!._id,
                workflow: { status: "Processed" },
            },
        });
        await User.create({
            email: "plan.coordinator@guc.edu.eg",
            password,
            fullName: "Coordinator",
            role: "Coordinator",
        });

        const done = await makeCourse("DMET 800", "Winter", 4);
        const failed = await Promise.all([
            makeCourse("DMET 801", "Spring", 4),
            makeCourse("DMET 901", "Winter", 4, ["DMET 800"]),
            makeCourse("DMET 1001", "Spring", 4, ["DMET 901"]),
            makeCourse("DMET 1002", "Spring", 4),
        ]);
        // Failed once but passed since, so it no longer needs a place.
        const passedOnRepeat = await makeCourse("DMET 802", "Spring", 4);
        // Never taken: the plan only covers failed courses.
        await makeCourse("DMET 1003", "Spring", 4);

        const previous = await AcademicTerm.create({
            name: "Winter 2025",
            academicYear: "2025/2026",
            season: "Winter",
        });
        await AcademicRecord.create([
            { student: student._id, course: done._id, term: current._id, status: "completed", grade: "B" },
            ...failed.map((course) => ({
                student: student._id,
                course: course._id,
                term: current._id,
                status: "failed" as const,
                grade: "F",
            })),
            { student: student._id, course: passedOnRepeat._id, term: previous._id, status: "failed", grade: "F" },
            { student: student._id, course: passedOnRepeat._id, term: current._id, status: "completed", grade: "C" },
        ]);

        // An 8th-semester student whose only failed course can be placed, so
        // their plan can be completed and submitted (Req 107).
        const ready = await User.create({
            email: "plan.ready@student.guc.edu.eg",
            password,
            fullName: "Ready Student",
            role: "Advising Student",
            student: {
                studentId: READY_ID,
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.0,
                assignedAdvisorId: ownAdvisor!._id,
                workflow: { status: "Processed", pendingRequestTypes: [] },
            },
        });
        // Passed everything else, so DMET 801 is the only course in the plan.
        const passedByReady = await Course.find({ courseCode: { $ne: "DMET 801" } });
        await AcademicRecord.create([
            { student: ready._id, course: failed[0]!._id, term: current._id, status: "failed", grade: "F" },
            ...passedByReady.map((course) => ({
                student: ready._id,
                course: course._id,
                term: current._id,
                status: "completed" as const,
                grade: "B",
            })),
        ]);

        // Only 8th-semester students get a graduation plan.
        await User.create({
            email: "plan.junior@student.guc.edu.eg",
            password,
            fullName: "Junior Student",
            role: "Advising Student",
            student: {
                studentId: "61-77002",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 7,
                academicStanding: "Good Academic Standing",
                gpa: 2.0,
                assignedAdvisorId: ownAdvisor!._id,
                workflow: { status: "Processed" },
            },
        });

        // Semester 10 (Spring) and the Summer before graduation have published
        // offerings, and neither offers DMET 1002. Semester 9 (Winter) has none yet.
        const offer = async (
            termName: string,
            academicYear: string,
            season: "Spring" | "Summer",
            codes: string[],
        ) => {
            const term = await AcademicTerm.create({ name: termName, academicYear, season });
            for (const code of codes) {
                const course = await Course.findOne({ courseCode: code });
                await CourseOffering.create({
                    course: course!._id,
                    term: term._id,
                    assignedInstructors: [],
                    eligibleGroups: [],
                    isPublished: true,
                    slots: [],
                    groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                });
            }
        };
        await offer("Summer 2028", "2027/2028", "Summer", ["DMET 801", "DMET 901"]);
        await offer("Spring 2028", "2027/2028", "Spring", ["DMET 801", "DMET 1001"]);
        // A Spring outside the plan window (the active year), so never used.
        await offer("Spring 2027", "2026/2027", "Spring", ["DMET 1002"]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("opens a new plan with the regular courses in place and every failed course unassigned", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const res = await advisor.get(`/api/graduation-plans/students/${STUDENT_ID}`);

        expect(res.status).toBe(200);
        expect(res.body.saved).toBeNull();
        const { plan } = res.body;
        expect(
            plan.terms.map((t: { courses: { courseCode: string }[] }) =>
                t.courses.map((c) => c.courseCode),
            ),
        ).toEqual([["DMET 1003"], [], []]);
        expect(plan.unassigned.map((c: { courseCode: string }) => c.courseCode)).toEqual([
            "DMET 1001",
            "DMET 1002",
            "DMET 801",
            "DMET 901",
        ]);
        expect(plan.summary.assignedCourses).toBe(0);
        expect(plan.complete).toBe(false);
    });

    it("plans Winter (semester 9), Spring (semester 10), then the Summer before graduation, from live data", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        // A suggested placement, which the page no longer applies by itself.
        const res = await advisor
            .post(`/api/graduation-plans/students/${STUDENT_ID}/preview`)
            .send({});

        expect(res.status).toBe(200);
        expect(res.body.student).toMatchObject({ studentId: STUDENT_ID, major: "DMET" });

        const { plan } = res.body;
        expect(
            plan.terms.map((t: { key: string; semester: number }) => [t.key, t.semester]),
        ).toEqual([
            ["Winter 2027/2028", 9],
            ["Spring 2027/2028", 10],
            ["Summer 2027/2028", 10],
        ]);
        // Each term has its own semester's allowance (24 h for semesters 9-10).
        expect(plan.terms.map((t: { creditLimit: number }) => t.creditLimit)).toEqual([24, 24, 24]);
        expect(plan.terms.map((t: { offeringsSource: string }) => t.offeringsSource)).toEqual([
            "catalogue",
            "offerings",
            "offerings",
        ]);

        const placedIn = (key: string) =>
            plan.terms
                .find((t: { key: string }) => t.key === key)
                .courses.map((c: { courseCode: string }) => c.courseCode);
        // Semester 9's regular course, never taken, is part of the plan's shell;
        // DMET 901 goes in its first term because DMET 1001 waits on it.
        expect(placedIn("Winter 2027/2028")).toEqual(["DMET 1003", "DMET 901"]);
        expect(plan.terms[0].courses[0]).toMatchObject({ fixed: true, failed: false });
        expect(plan.terms[0].totalCredits).toBe(8);
        // DMET 1001 comes after its prerequisite DMET 901.
        expect(placedIn("Spring 2027/2028")).toEqual(["DMET 1001", "DMET 801"]);
        expect(plan.terms[1].courses[0]).toMatchObject({ fixed: false, failed: true });
        expect(placedIn("Summer 2027/2028")).toEqual([]);

        // DMET 1002 is only offered in a Spring outside the window.
        expect(
            plan.unassigned.map((c: { courseCode: string; reason: string }) => [c.courseCode, c.reason]),
        ).toEqual([
            ["DMET 1002", "Not offered in Winter 2027/2028, Spring 2027/2028 or Summer 2027/2028."],
        ]);

        // One academic year, in the order it happens.
        expect(Object.keys(plan.academicYears)).toEqual(["2027/2028"]);
        expect(plan.academicYears["2027/2028"]).toMatchObject({ Summer: [] });
        expect(plan.ux_warnings).toEqual(
            expect.arrayContaining([
                "1 remaining course could not be assigned to the next Winter, Spring or Summer term.",
            ]),
        );
        expect(plan.complete).toBe(false);
    });

    it("checks the advisor's edits without saving them", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const res = await advisor
            .post(`/api/graduation-plans/students/${STUDENT_ID}/preview`)
            .send({ placements: [{ courseCode: "DMET 1001", termKey: "Spring 2027/2028" }] });

        // DMET 901 is not assigned yet: the plan is unfinished, not broken.
        expect(res.status).toBe(200);
        expect(res.body.plan.violations).toEqual([]);
        expect(res.body.plan.unassigned.map((c: { courseCode: string }) => c.courseCode)).toContain(
            "DMET 901",
        );
        expect(res.body.plan.complete).toBe(false);
        expect(await GraduationPlan.countDocuments()).toBe(0);

        const bad = await advisor
            .post(`/api/graduation-plans/students/${STUDENT_ID}/preview`)
            .send({ placements: "nope" });
        expect(bad.status).toBe(400);
    });

    it("lets regular courses move between terms with the same checks, never out of the plan (Req 103)", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const termsOf = (plan: { terms: { key: string; courses: { courseCode: string }[] }[] }) =>
            Object.fromEntries(plan.terms.map((t) => [t.key, t.courses.map((c) => c.courseCode)]));

        // DMET 1003 is a regular semester-9 course: Spring 2028's offerings do not include it.
        const moved = await advisor
            .post(`/api/graduation-plans/students/${STUDENT_ID}/preview`)
            .send({ placements: [{ courseCode: "DMET 1003", termKey: "Spring 2027/2028" }] });
        expect(moved.status).toBe(200);
        expect(moved.body.plan.violations.map((v: { message: string }) => v.message)).toContain(
            "DMET 1003 is not offered in Spring 2027/2028.",
        );
        expect(termsOf(moved.body.plan)["Spring 2027/2028"]).toContain("DMET 1003");

        // Saving that move is refused, and nothing is stored.
        const refused = await advisor
            .put(`/api/graduation-plans/students/${STUDENT_ID}`)
            .send({ placements: [{ courseCode: "DMET 1003", termKey: "Spring 2027/2028" }] });
        expect(refused.status).toBe(422);
        expect(await GraduationPlan.countDocuments()).toBe(0);

        // Unassigning a regular course keeps it in its own term instead.
        const unassigned = await advisor
            .post(`/api/graduation-plans/students/${STUDENT_ID}/preview`)
            .send({ placements: [{ courseCode: "DMET 1003", termKey: null }] });
        expect(unassigned.status).toBe(200);
        expect(termsOf(unassigned.body.plan)["Winter 2027/2028"]).toContain("DMET 1003");
        expect(unassigned.body.plan.violations).toEqual([]);
        expect(
            unassigned.body.plan.unassigned.map((c: { courseCode: string }) => c.courseCode),
        ).not.toContain("DMET 1003");
    });

    it("refuses to save a draft that breaks a rule, and saves a valid one", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const invalid = await advisor
            .put(`/api/graduation-plans/students/${STUDENT_ID}`)
            .send({ placements: [{ courseCode: "DMET 901", termKey: "Spring 2027/2028" }] });
        expect(invalid.status).toBe(422);
        expect(invalid.body.plan.violations[0].message).toBe(
            "DMET 901 is not offered in Spring 2027/2028.",
        );
        expect(await GraduationPlan.countDocuments()).toBe(0);

        const saved = await advisor.put(`/api/graduation-plans/students/${STUDENT_ID}`).send({
            placements: [
                { courseCode: "DMET 801", termKey: "Summer 2027/2028" },
                { courseCode: "DMET 901", termKey: "Winter 2027/2028" },
            ],
        });
        expect(saved.status).toBe(200);
        expect(saved.body.saved.savedAt).toBeTruthy();

        const reopened = await advisor.get(`/api/graduation-plans/students/${STUDENT_ID}`);
        expect(reopened.body.saved).toMatchObject({ status: "draft" });
        expect(reopened.body.plan.summary.assignedCourses).toBe(2);
        expect(await GraduationPlan.countDocuments()).toBe(1);
    });

    it("refuses advisors the student is not assigned to", async () => {
        const other = await login("plan.advisor2@guc.edu.eg");
        const base = `/api/graduation-plans/students/${STUDENT_ID}`;

        const viewed = await other.get(base);
        expect(viewed.status).toBe(403);
        expect(viewed.body.error).toBe(
            "You can only create graduation plans for students assigned to you",
        );
        expect((await other.post(`${base}/preview`).send({})).status).toBe(403);
        expect((await other.put(base).send({ placements: [] })).status).toBe(403);
        expect(await GraduationPlan.countDocuments()).toBe(1);
    });

    it("keeps a draft private to the advisor who made it after a reassignment", async () => {
        const other = await User.findOne({ email: "plan.advisor2@guc.edu.eg" });
        await User.updateOne(
            { "student.studentId": STUDENT_ID },
            { $set: { "student.assignedAdvisorId": other!._id } },
        );
        try {
            const agent = await login("plan.advisor2@guc.edu.eg");
            const res = await agent.get(`/api/graduation-plans/students/${STUDENT_ID}`);
            expect(res.status).toBe(200);
            expect(res.body.saved).toBeNull();
        } finally {
            const own = await User.findOne({ email: "plan.advisor@guc.edu.eg" });
            await User.updateOne(
                { "student.studentId": STUDENT_ID },
                { $set: { "student.assignedAdvisorId": own!._id } },
            );
        }
    });

    it("is for advisors only, about advising students only", async () => {
        const coordinator = await login("plan.coordinator@guc.edu.eg");
        expect((await coordinator.get(`/api/graduation-plans/students/${STUDENT_ID}`)).status).toBe(403);

        const student = await login("plan.student@student.guc.edu.eg");
        expect((await student.get(`/api/graduation-plans/students/${STUDENT_ID}`)).status).toBe(403);

        const advisor = await login("plan.advisor@guc.edu.eg");
        expect((await advisor.get("/api/graduation-plans/students/00-00000")).status).toBe(404);
        expect((await request(app).get(`/api/graduation-plans/students/${STUDENT_ID}`)).status).toBe(401);
    });

    it("lets the advisor place only the courses the student failed and has not passed since", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const res = await advisor.get(`/api/graduation-plans/students/${STUDENT_ID}`);

        const planned = [
            ...res.body.plan.terms
                .flatMap((t: { courses: { courseCode: string; fixed: boolean }[] }) => t.courses)
                .filter((c: { fixed: boolean }) => !c.fixed),
            ...res.body.plan.unassigned,
        ].map((c: { courseCode: string }) => c.courseCode);
        expect(planned.sort()).toEqual(["DMET 1001", "DMET 1002", "DMET 801", "DMET 901"]);
        expect(res.body.plan.summary.remainingCourses).toBe(4);
    });

    it("is only for students in their 8th semester", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const res = await advisor.get("/api/graduation-plans/students/61-77002");
        expect(res.status).toBe(409);
        expect(res.body.error).toBe("Graduation plans are only for students in their 8th semester");
    });

    it("refuses when there is no active Winter, Spring or Summer term", async () => {
        await AcademicTerm.updateMany({}, { $set: { isActive: false } });
        try {
            const advisor = await login("plan.advisor@guc.edu.eg");
            const res = await advisor.get(`/api/graduation-plans/students/${STUDENT_ID}`);
            expect(res.status).toBe(409);
        } finally {
            await AcademicTerm.updateOne({ name: "Winter 2026" }, { $set: { isActive: true } });
        }
    });

    describe("drafts and submission (Req 104-107)", () => {
        const base = `/api/graduation-plans/students/${READY_ID}`;
        const inSummer = [{ courseCode: "DMET 801", termKey: "Summer 2027/2028" }];
        const unassigned = [{ courseCode: "DMET 801", termKey: null }];

        it("saves an unfinished plan as a private draft and updates it (Req 104, 106)", async () => {
            const advisor = await login("plan.advisor@guc.edu.eg");

            const first = await advisor.put(base).send({ placements: unassigned });
            expect(first.status).toBe(200);
            expect(first.body.saved).toMatchObject({ status: "draft", submittedAt: null });
            expect(first.body.plan.complete).toBe(false);

            const updated = await advisor.put(base).send({ placements: inSummer });
            expect(updated.status).toBe(200);
            expect(updated.body.plan.summary.assignedCourses).toBe(1);

            const reopened = await advisor.get(base);
            expect(reopened.body.saved.status).toBe("draft");
            expect(reopened.body.plan.terms[2].courses.map((c: { courseCode: string }) => c.courseCode)).toEqual([
                "DMET 801",
            ]);
            const ready = await User.findOne({ "student.studentId": READY_ID });
            expect(await GraduationPlan.countDocuments({ studentId: ready!._id })).toBe(1);
        });

        it("deletes a draft (Req 105)", async () => {
            const advisor = await login("plan.advisor@guc.edu.eg");
            const deleted = await advisor.delete(base);
            expect(deleted.status).toBe(200);

            const reopened = await advisor.get(base);
            expect(reopened.body.saved).toBeNull();
            expect(reopened.body.plan.summary.assignedCourses).toBe(0);

            expect((await advisor.delete(base)).status).toBe(404);
        });

        it("refuses to submit while a failed course is unassigned (Req 107)", async () => {
            const advisor = await login("plan.advisor@guc.edu.eg");
            const res = await advisor.post(`${base}/submit`).send({ placements: unassigned });

            expect(res.status).toBe(422);
            expect(res.body.error).toBe("Assign every failed course to a valid term (or get an approved exit exam for it) before submitting.");
            const ready = await User.findOne({ "student.studentId": READY_ID });
            expect(await GraduationPlan.countDocuments({ studentId: ready!._id })).toBe(0);
        });

        it("submits a complete plan, which is then read-only (Req 104, 105, 107)", async () => {
            const advisor = await login("plan.advisor@guc.edu.eg");
            await advisor.put(base).send({ placements: unassigned });

            const submitted = await advisor.post(`${base}/submit`).send({ placements: inSummer });
            expect(submitted.status).toBe(200);
            expect(submitted.body.saved.status).toBe("submitted");
            expect(submitted.body.saved.submittedAt).toBeTruthy();
            expect(submitted.body.plan.complete).toBe(true);

            // Req 120: every Coordinator is told a plan is waiting, and nobody else.
            const notes = await Notification.find({ title: "Graduation plan submitted" });
            const coordinatorIds = await User.find({ role: "Coordinator", isActive: true }).distinct("_id");
            expect(coordinatorIds.length).toBeGreaterThan(0);
            expect(notes.map((note) => note.userId.toString()).sort()).toEqual(
                coordinatorIds.map(String).sort(),
            );

            const reopened = await advisor.get(base);
            expect(reopened.body.saved.status).toBe("submitted");
            expect(reopened.body.plan.terms[2].courses.map((c: { courseCode: string }) => c.courseCode)).toEqual([
                "DMET 801",
            ]);

            const update = await advisor.put(base).send({ placements: unassigned });
            expect(update.status).toBe(409);
            expect(update.body.error).toBe("A submitted plan cannot be updated.");

            const remove = await advisor.delete(base);
            expect(remove.status).toBe(409);
            expect(remove.body.error).toBe("A submitted plan cannot be deleted.");

            const again = await advisor.post(`${base}/submit`).send({ placements: inSummer });
            expect(again.status).toBe(409);

            const stored = await GraduationPlan.findOne({ status: "submitted" });
            expect(stored!.placements.map((p) => [p.courseCode, p.termKey])).toEqual([
                ["DMET 801", "Summer 2027/2028"],
            ]);

            // The student shows up under the "Graduation Plan Approval" filter.
            const ready = await User.findOne({ "student.studentId": READY_ID });
            expect(ready!.student!.workflow.pendingRequestTypes).toContain("Graduation Plan Approval");
        });

        it("keeps a submitted plan as it was submitted, even if the data changes", async () => {
            // The offering it relied on disappears after submission.
            const summer = await AcademicTerm.findOne({ name: "Summer 2028" });
            const course = await Course.findOne({ courseCode: "DMET 801" });
            await CourseOffering.deleteMany({ term: summer!._id, course: course!._id });

            const advisor = await login("plan.advisor@guc.edu.eg");
            const res = await advisor.get(base);
            expect(res.body.plan.complete).toBe(true);
            expect(res.body.plan.violations).toEqual([]);
        });
    });

    it("lists the advisor's own 8th-semester students with their plan status", async () => {
        const advisor = await login("plan.advisor@guc.edu.eg");
        const res = await advisor.get("/api/graduation-plans/students");

        // The 7th-semester student (61-77002) is left out.
        expect(res.status).toBe(200);
        expect(
            res.body.map((s: { studentId: string; saved: { status: string } | null }) => [
                s.studentId,
                s.saved?.status ?? null,
            ]),
        ).toEqual([
            [STUDENT_ID, "draft"],
            [READY_ID, "submitted"],
        ]);

        // What is left on the draft matches what its plan page shows; a
        // submitted plan has nothing left for the Advisor to do, so it is left out.
        const page = await advisor.get(`/api/graduation-plans/students/${STUDENT_ID}`);
        const progress = await advisor.get("/api/graduation-plans/progress");
        expect(progress.status).toBe(200);
        expect(progress.body).toEqual([
            {
                studentId: STUDENT_ID,
                toPlace: page.body.plan.unassigned.length,
                problems: page.body.plan.violations.length,
                complete: page.body.plan.complete,
            },
        ]);
        expect((await (await login("plan.coordinator@guc.edu.eg")).get("/api/graduation-plans/progress")).status).toBe(403);

        // Another advisor sees none of them.
        const other = await login("plan.advisor2@guc.edu.eg");
        expect((await other.get("/api/graduation-plans/students")).body).toEqual([]);

        const coordinator = await login("plan.coordinator@guc.edu.eg");
        expect((await coordinator.get("/api/graduation-plans/students")).status).toBe(403);
    });

    it("adds a failed course's never-completed prerequisites to the plan (TA's rule)", async () => {
        // FAIL 860 was failed; it needs PRE 850, which the student never took.
        const term = await AcademicTerm.findOne({ isActive: true });
        const advisor = await User.findOne({ email: "plan.advisor@guc.edu.eg" });
        const create = (courseCode: string, prerequisites: string[]) =>
            Course.create({
                courseCode,
                courseName: `${courseCode} course`,
                creditHours: 4,
                courseType: "core",
                faculty: "DMET",
                recommendedSemester: 5,
                offeringSeason: "Winter",
                prerequisites,
            });
        await create("PRE 850", []);
        const failed = await create("FAIL 860", ["PRE 850"]);
        const student = await User.create({
            email: "plan.prereq@student.guc.edu.eg",
            password: await hashSecret(PASSWORD),
            fullName: "Prereq Student",
            role: "Advising Student",
            student: {
                studentId: "61-77005",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.0,
                assignedAdvisorId: advisor!._id,
                workflow: { status: "Processed" },
            },
        });
        await AcademicRecord.create({
            student: student._id,
            course: failed._id,
            term: term!._id,
            status: "failed",
            grade: "F",
        });

        const agent = await login("plan.advisor@guc.edu.eg");
        const res = await agent.get("/api/graduation-plans/students/61-77005");
        expect(res.status).toBe(200);
        const toPlace = res.body.plan.unassigned.map(
            (c: { courseCode: string; failed: boolean; prerequisiteFor?: string[] }) => [
                c.courseCode,
                c.failed,
                c.prerequisiteFor ?? null,
            ],
        );
        expect(toPlace).toEqual(
            expect.arrayContaining([
                ["FAIL 860", true, null],
                ["PRE 850", false, ["FAIL 860"]],
            ]),
        );

        // Placing the failed course before (or with) its prerequisite is refused.
        const same = await agent.post("/api/graduation-plans/students/61-77005/preview").send({
            placements: [
                { courseCode: "PRE 850", termKey: "Winter 2027/2028" },
                { courseCode: "FAIL 860", termKey: "Winter 2027/2028" },
            ],
        });
        expect(same.body.plan.violations.map((v: { message: string }) => v.message)).toContain(
            "FAIL 860 needs PRE 850 in an earlier term.",
        );
        // Prerequisite in Winter, failed course in the Summer before graduation:
        // the order is fine. (This fixture's Summer just does not publish FAIL 860.)
        const ordered = await agent.post("/api/graduation-plans/students/61-77005/preview").send({
            placements: [
                { courseCode: "PRE 850", termKey: "Winter 2027/2028" },
                { courseCode: "FAIL 860", termKey: "Summer 2027/2028" },
            ],
        });
        expect(ordered.body.plan.violations.map((v: { message: string }) => v.message)).not.toContain(
            "FAIL 860 needs PRE 850 in an earlier term.",
        );
    });

    it("frees a regular course that needs a failed course, so it can follow it (no dead end)", async () => {
        // CSEN 893 (semester 9, Winter) needs CSEN 793, which the student failed.
        // With Winter first, nothing could come before it, so it must be movable.
        const term = await AcademicTerm.findOne({ isActive: true });
        const advisor = await User.findOne({ email: "plan.advisor@guc.edu.eg" });
        const create = (courseCode: string, recommendedSemester: number, prerequisites: string[]) =>
            Course.create({
                courseCode,
                courseName: `${courseCode} course`,
                creditHours: 4,
                courseType: "core",
                faculty: "CSEN",
                recommendedSemester,
                offeringSeason: "Winter",
                prerequisites,
            });
        const failed = await create("CSEN 793", 7, []);
        await create("CSEN 893", 9, ["CSEN 793"]);
        const student = await User.create({
            email: "plan.deadend@student.guc.edu.eg",
            password: await hashSecret(PASSWORD),
            fullName: "Dead End Student",
            role: "Advising Student",
            student: {
                studentId: "61-77006",
                studentType: "Advising",
                major: "CS",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.0,
                assignedAdvisorId: advisor!._id,
                workflow: { status: "Processed" },
            },
        });
        await AcademicRecord.create({
            student: student._id,
            course: failed._id,
            term: term!._id,
            status: "failed",
            grade: "F",
        });

        const agent = await login("plan.advisor@guc.edu.eg");
        const res = await agent.get("/api/graduation-plans/students/61-77006");
        expect(res.status).toBe(200);
        const { plan } = res.body;
        // Not pinned to Winter any more...
        expect(plan.terms[0].courses.map((c: { courseCode: string }) => c.courseCode)).not.toContain("CSEN 893");
        // ...but a course to place, labelled with its semester and what it waits for.
        expect(plan.unassigned.find((c: { courseCode: string }) => c.courseCode === "CSEN 893")).toMatchObject({
            fixed: false,
            failed: false,
            regularSemester: 9,
            waitsFor: ["CSEN 793"],
        });

        // Together in Winter is refused; the failed course must come first.
        const same = await agent.post("/api/graduation-plans/students/61-77006/preview").send({
            placements: [
                { courseCode: "CSEN 793", termKey: "Winter 2027/2028" },
                { courseCode: "CSEN 893", termKey: "Winter 2027/2028" },
            ],
        });
        expect(same.body.plan.violations.map((v: { message: string }) => v.message)).toContain(
            "CSEN 893 needs CSEN 793 in an earlier term.",
        );
    });

    describe("viewing submitted plans (Req 110)", () => {
        // By now: STUDENT_ID has a private draft and READY_ID a submitted plan,
        // both by plan.advisor. Another advisor's submitted plan is added here.
        let otherPlanId = "";

        beforeAll(async () => {
            const other = await User.findOne({ email: "plan.advisor2@guc.edu.eg" });
            const junior = await User.findOne({ "student.studentId": "61-77002" });
            const plan = await GraduationPlan.create({
                studentId: junior!._id,
                advisorId: other!._id,
                status: "submitted",
                submittedAt: new Date(Date.now() + 60_000),
                submittedPlan: { summary: { remainingCourses: 2, remainingCredits: 8 } },
            });
            otherPlanId = plan._id.toString();
        });

        const ids = (body: { student: { studentId: string } }[]) => body.map((p) => p.student.studentId);

        it("shows an Advisor only the plans they submitted, never a draft", async () => {
            const advisor = await login("plan.advisor@guc.edu.eg");
            const res = await advisor.get("/api/graduation-plans/submitted");
            expect(res.status).toBe(200);
            expect(ids(res.body)).toEqual([READY_ID]);
            expect(res.body[0]).toMatchObject({
                status: "submitted",
                advisor: { fullName: "plan.advisor@guc.edu.eg" },
                failedCourses: 1,
            });

            const other = await login("plan.advisor2@guc.edu.eg");
            expect(ids((await other.get("/api/graduation-plans/submitted")).body)).toEqual(["61-77002"]);
        });

        it("shows a Coordinator every submitted plan, newest first, and no drafts", async () => {
            const coordinator = await login("plan.coordinator@guc.edu.eg");
            const res = await coordinator.get("/api/graduation-plans/submitted");
            expect(res.status).toBe(200);
            expect(ids(res.body)).toEqual(["61-77002", READY_ID]);
            expect(ids(res.body)).not.toContain(STUDENT_ID);
        });

        it("opens a submitted plan read-only for whoever may see it", async () => {
            const coordinator = await login("plan.coordinator@guc.edu.eg");
            const list = await coordinator.get("/api/graduation-plans/submitted");
            const readyId = list.body.find((p: { student: { studentId: string } }) => p.student.studentId === READY_ID).id;

            const opened = await coordinator.get(`/api/graduation-plans/submitted/${readyId}`);
            expect(opened.status).toBe(200);
            expect(opened.body.saved.status).toBe("submitted");
            expect(opened.body.advisor.fullName).toBe("plan.advisor@guc.edu.eg");
            expect(opened.body.plan.terms[2].courses.map((c: { courseCode: string }) => c.courseCode)).toEqual([
                "DMET 801",
            ]);

            const advisor = await login("plan.advisor@guc.edu.eg");
            expect((await advisor.get(`/api/graduation-plans/submitted/${readyId}`)).status).toBe(200);
            // Another advisor's plan is not theirs to see.
            expect((await advisor.get(`/api/graduation-plans/submitted/${otherPlanId}`)).status).toBe(404);
        });

        it("keeps drafts private: no one opens one as a submitted plan", async () => {
            const owner = await User.findOne({ "student.studentId": STUDENT_ID });
            const draft = await GraduationPlan.findOne({ studentId: owner!._id, status: "draft" });
            const path = `/api/graduation-plans/submitted/${draft!._id.toString()}`;

            const coordinator = await login("plan.coordinator@guc.edu.eg");
            expect((await coordinator.get(path)).status).toBe(404);
            const advisor = await login("plan.advisor@guc.edu.eg");
            expect((await advisor.get(path)).status).toBe(404);
            expect((await coordinator.get("/api/graduation-plans/submitted/not-an-id")).status).toBe(404);
        });

        it("is for advisors and coordinators only", async () => {
            const student = await login("plan.student@student.guc.edu.eg");
            expect((await student.get("/api/graduation-plans/submitted")).status).toBe(403);
            expect((await request(app).get("/api/graduation-plans/submitted")).status).toBe(401);
        });
    });

    describe("filtering, searching and deciding (Req 111-113)", () => {
        // Still: READY_ID submitted by plan.advisor, 61-77002 submitted a
        // minute later by plan.advisor2, STUDENT_ID a private draft.
        const list = async (query: string) => {
            const coordinator = await login("plan.coordinator@guc.edu.eg");
            return coordinator.get(`/api/graduation-plans/submitted${query}`);
        };
        const listIds = async (query: string) => {
            const res = await list(query);
            expect(res.status).toBe(200);
            return res.body.map((p: { student: { studentId: string } }) => p.student.studentId);
        };
        const planIdOf = async (studentId: string) => {
            const student = await User.findOne({ "student.studentId": studentId });
            const plan = await GraduationPlan.findOne({ studentId: student!._id });
            return plan!._id.toString();
        };

        it("filters by status, advisor and submission date (Req 111)", async () => {
            expect(await listIds("?status=submitted")).toEqual(["61-77002", READY_ID]);
            expect(await listIds("?status=accepted")).toEqual([]);
            // Drafts are private, so they are not a status to filter by.
            expect((await list("?status=draft")).status).toBe(400);

            const other = await User.findOne({ email: "plan.advisor2@guc.edu.eg" });
            expect(await listIds(`?advisor=${other!._id.toString()}`)).toEqual(["61-77002"]);
            expect((await list("?advisor=nobody")).status).toBe(400);

            const between = new Date(Date.now() + 30_000).toISOString();
            expect(await listIds(`?from=${between}`)).toEqual(["61-77002"]);
            expect(await listIds(`?to=${between}`)).toEqual([READY_ID]);
            expect((await list("?from=yesterday-ish")).status).toBe(400);
        });

        it("searches by student ID, Advisor name or GUC email (Req 112)", async () => {
            expect(await listIds(`?search=${READY_ID}`)).toEqual([READY_ID]);
            expect(await listIds("?search=77002")).toEqual(["61-77002"]);
            // Advisors in this fixture are named after their email addresses.
            expect(await listIds("?search=PLAN.ADVISOR2")).toEqual(["61-77002"]);
            expect(await listIds("?search=plan.advisor%40guc")).toEqual([READY_ID]);
            expect(await listIds("?search=no-such-person")).toEqual([]);
            // A draft's student never shows up, even searched for directly.
            expect(await listIds(`?search=${STUDENT_ID}`)).toEqual([]);
        });

        it("only lets a Coordinator decide, with a response note (Req 113)", async () => {
            const id = await planIdOf("61-77002");

            const advisor = await login("plan.advisor2@guc.edu.eg");
            expect((await advisor.post(`/api/graduation-plans/submitted/${id}/accept`).send({ note: "ok" })).status).toBe(403);

            const coordinator = await login("plan.coordinator@guc.edu.eg");
            expect((await coordinator.post(`/api/graduation-plans/submitted/${id}/accept`).send({})).status).toBe(400);
            expect((await coordinator.post(`/api/graduation-plans/submitted/${id}/accept`).send({ note: "   " })).status).toBe(400);
            expect((await coordinator.post(`/api/graduation-plans/submitted/000000000000000000000000/accept`).send({ note: "x" })).status).toBe(404);
        });

        it("accepts a plan, which stays read-only and shows its note (Req 113)", async () => {
            const id = await planIdOf("61-77002");
            const coordinator = await login("plan.coordinator@guc.edu.eg");

            const accepted = await coordinator
                .post(`/api/graduation-plans/submitted/${id}/accept`)
                .send({ note: "Can finish within a year." });
            expect(accepted.status).toBe(200);
            expect(accepted.body.saved).toMatchObject({
                status: "accepted",
                lastReview: { outcome: "accepted", note: "Can finish within a year.", reviewerName: "Coordinator" },
            });

            // Decided once only.
            const again = await coordinator.post(`/api/graduation-plans/submitted/${id}/reject`).send({ note: "x" });
            expect(again.status).toBe(409);

            expect(await listIds("?status=accepted")).toEqual(["61-77002"]);
            const other = await login("plan.advisor2@guc.edu.eg");
            const opened = await other.get(`/api/graduation-plans/submitted/${id}`);
            expect(opened.body.saved.status).toBe("accepted");
            expect(opened.body.saved.lastReview.note).toBe("Can finish within a year.");
        });

        it("rejects a plan back to its Advisor as a private draft to fix and resubmit (Req 113)", async () => {
            const id = await planIdOf(READY_ID);
            const coordinator = await login("plan.coordinator@guc.edu.eg");

            const rejected = await coordinator
                .post(`/api/graduation-plans/submitted/${id}/reject`)
                .send({ note: "Move DMET 801 to Spring." });
            expect(rejected.status).toBe(200);
            expect(rejected.body.saved).toMatchObject({ status: "draft", submittedAt: null });

            // Private again: gone from the Coordinator's list and view.
            expect(await listIds("")).toEqual(["61-77002"]);
            expect((await coordinator.get(`/api/graduation-plans/submitted/${id}`)).status).toBe(404);
            const ready = await User.findOne({ "student.studentId": READY_ID });
            expect(ready!.student!.workflow.pendingRequestTypes).not.toContain("Graduation Plan Approval");

            // The Advisor gets it back as an editable draft, with the note and
            // the same placements.
            const advisor = await login("plan.advisor@guc.edu.eg");
            const base = `/api/graduation-plans/students/${READY_ID}`;
            const reopened = await advisor.get(base);
            expect(reopened.body.saved).toMatchObject({
                status: "draft",
                lastReview: { outcome: "rejected", note: "Move DMET 801 to Spring." },
            });
            expect(reopened.body.plan.terms[2].courses.map((c: { courseCode: string }) => c.courseCode)).toEqual([
                "DMET 801",
            ]);
            // Recomputed from live data: the Summer offering was withdrawn
            // earlier, so the old placement is now a problem to correct.
            expect(reopened.body.plan.violations.map((v: { message: string }) => v.message)).toEqual([
                "DMET 801 is not offered in Summer 2027/2028.",
            ]);
            const placements = [{ courseCode: "DMET 801", termKey: "Spring 2027/2028" }];
            expect((await advisor.put(base).send({ placements })).status).toBe(200);

            // Resubmitted, it awaits a decision again, and remembers the rejection.
            const resubmitted = await advisor.post(`${base}/submit`).send({ placements });
            expect(resubmitted.status).toBe(200);
            expect(await listIds("?status=submitted")).toEqual([READY_ID]);
            const opened = await coordinator.get(`/api/graduation-plans/submitted/${id}`);
            expect(opened.body.saved.lastReview).toMatchObject({ outcome: "rejected" });
        });

        it("locks an accepted plan for its Advisor too", async () => {
            const id = await planIdOf(READY_ID);
            const coordinator = await login("plan.coordinator@guc.edu.eg");
            expect(
                (await coordinator.post(`/api/graduation-plans/submitted/${id}/accept`).send({ note: "Fine now." })).status,
            ).toBe(200);

            const advisor = await login("plan.advisor@guc.edu.eg");
            const base = `/api/graduation-plans/students/${READY_ID}`;
            const placements = [{ courseCode: "DMET 801", termKey: null }];

            const opened = await advisor.get(base);
            expect(opened.body.saved.status).toBe("accepted");
            expect(opened.body.plan.complete).toBe(true);

            const update = await advisor.put(base).send({ placements });
            expect(update.status).toBe(409);
            expect(update.body.error).toBe("An accepted plan cannot be updated.");
            expect((await advisor.delete(base)).body.error).toBe("An accepted plan cannot be deleted.");
            expect((await advisor.post(`${base}/submit`).send({ placements })).body.error).toBe(
                "This plan has already been accepted.",
            );
        });

        it("notifies the Coordinator of submissions and the Advisor of decisions", async () => {
            const titlesFor = async (email: string) => {
                const user = await User.findOne({ email });
                return (await Notification.find({ userId: user!._id })).map((n) => n.title).sort();
            };
            // READY_ID was submitted twice (before and after its rejection).
            expect(await titlesFor("plan.coordinator@guc.edu.eg")).toEqual([
                "Graduation plan submitted",
                "Graduation plan submitted",
            ]);
            expect(await titlesFor("plan.advisor@guc.edu.eg")).toEqual([
                "Graduation plan accepted",
                "Graduation plan returned",
            ]);
            expect(await titlesFor("plan.advisor2@guc.edu.eg")).toEqual(["Graduation plan accepted"]);
            const returned = await Notification.findOne({ title: "Graduation plan returned" });
            expect(returned!.body).toContain("Move DMET 801 to Spring.");
        });
    });

    describe("notifications for decisions (Req 117)", () => {
        it("tells the student about both decisions without exposing the plan", async () => {
            // READY_ID was rejected once and then accepted (see above).
            const student = await User.findOne({ "student.studentId": READY_ID });
            const notices = await Notification.find({ userId: student!._id, link: { $exists: true }, title: /^Graduation plan/ }).sort({ createdAt: 1 });
            expect(notices.map((n) => n.title)).toEqual(["Graduation plan returned", "Graduation plan accepted"]);
            expect(notices[0]!.body).not.toContain("note");
            expect(notices[1]!.body).toContain("Fine now.");
            expect(notices.every((n) => n.type === "REQUEST")).toBe(true);
        });
    });

    describe("student views the accepted plan (Req 114)", () => {
        // Still: READY_ID accepted, STUDENT_ID a private draft (see above).
        const mine = async (email: string) => (await login(email)).get("/api/graduation-plans/mine");

        it("shows the student their accepted plan with the Coordinator's note", async () => {
            const res = await mine("plan.ready@student.guc.edu.eg");
            expect(res.status).toBe(200);
            expect(res.body.student).toMatchObject({ studentId: READY_ID });
            expect(res.body.advisor).toMatchObject({ fullName: "plan.advisor@guc.edu.eg" });
            expect(res.body.saved).toMatchObject({
                status: "accepted",
                lastReview: { outcome: "accepted", note: "Fine now." },
            });
            expect(res.body.plan.complete).toBe(true);
        });

        it("hides drafts and plans awaiting a decision, like no plan at all", async () => {
            expect((await mine("plan.student@student.guc.edu.eg")).status).toBe(404);

            const ready = await User.findOne({ "student.studentId": READY_ID });
            await GraduationPlan.updateOne({ studentId: ready!._id }, { status: "submitted" });
            expect((await mine("plan.ready@student.guc.edu.eg")).status).toBe(404);
            await GraduationPlan.updateOne({ studentId: ready!._id }, { status: "draft" });
            expect((await mine("plan.ready@student.guc.edu.eg")).status).toBe(404);
            await GraduationPlan.updateOne({ studentId: ready!._id }, { status: "accepted" });
            expect((await mine("plan.ready@student.guc.edu.eg")).status).toBe(200);
        });

        it("is for advising students only", async () => {
            expect((await mine("plan.advisor@guc.edu.eg")).status).toBe(403);
            expect((await mine("plan.coordinator@guc.edu.eg")).status).toBe(403);
            expect((await request(app).get("/api/graduation-plans/mine")).status).toBe(401);
        });
    });
});
