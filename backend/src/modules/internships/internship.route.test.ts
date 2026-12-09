import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { Notification } from "../notifications/Notification.js";
import { InternshipPosting, InternshipStudent } from "./InternshipPosting.js";
import { durationWeeksBetween } from "./internship.service.js";

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

describe("Req 129: internal internship postings", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    let coordinator: ReturnType<typeof request.agent>;
    let csSix: InstanceType<typeof User>,
        csEight: InstanceType<typeof User>,
        dmetSix: InstanceType<typeof User>,
        inactiveCsSix: InstanceType<typeof User>;
    // Supervisors are chosen from the instructors and advisors.
    let instructorId: string, advisorId: string, inactiveInstructorId: string;
    let seq = 0;

    async function student(major: "CS" | "DMET", semester: number, isActive = true) {
        const n = ++seq;
        return User.create({
            fullName: `Intern Student ${n}`,
            email: `intern${n}@student.guc.edu.eg`,
            password,
            role: "Normal Student",
            isActive,
            student: {
                studentId: `61-${80000 + n}`,
                studentType: "Normal",
                major,
                currentSemester: semester,
                workflow: { status: "Schedule Assigned" },
            },
        });
    }
    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    const valid = () => ({
        title: "Backend intern",
        description: "Work on the advising system API.",
        supervisorId: instructorId,
        startDate: inDays(30),
        endDate: inDays(30 + 8 * 7),
        capacity: 3,
        signUpDeadline: inDays(20),
        eligibleMajors: ["CS"],
        eligibleSemesters: [6],
    });

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "intern.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        await User.create({
            fullName: "Administrator",
            email: "intern.admin@guc.edu.eg",
            password,
            role: "Administrator",
        });
        advisorId = String(
            (
                await User.create({
                    fullName: "Advisor",
                    email: "intern.advisor@guc.edu.eg",
                    password,
                    role: "Advisor",
                })
            )._id,
        );
        instructorId = String(
            (
                await User.create({
                    fullName: "Dr. Supervisor",
                    email: "intern.instructor@guc.edu.eg",
                    password,
                    role: "Instructor",
                })
            )._id,
        );
        inactiveInstructorId = String(
            (
                await User.create({
                    fullName: "Dr. Gone",
                    email: "intern.gone@guc.edu.eg",
                    password,
                    role: "Instructor",
                    isActive: false,
                })
            )._id,
        );
        csSix = await student("CS", 6);
        csEight = await student("CS", 8);
        dmetSix = await student("DMET", 6);
        inactiveCsSix = await student("CS", 6, false);
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("intern.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("creates a posting linked to each eligible student and notifies them", async () => {
        const res = await coordinator.post("/api/internships").send(valid()).expect(201);
        expect(res.body.eligibleCount).toBe(1);
        expect(res.body.supervisorName).toBe("Dr. Supervisor");
        expect(res.body.supervisor).toBe(instructorId);
        // 8 weeks between the start and end dates.
        expect(res.body.durationWeeks).toBe(8);

        const links = await InternshipStudent.find({ posting: res.body._id });
        expect(links.map((l) => String(l.student))).toEqual([String(csSix._id)]);
        expect(links[0]!.status).toBe("Eligible");

        const notes = await Notification.find({ "link.id": res.body._id });
        expect(notes.map((n) => String(n.userId))).toEqual([String(csSix._id)]);
        expect(notes[0]!.link?.kind).toBe("internship");
    });

    it("works the duration out from the start and end dates", async () => {
        const d = (iso: string) => new Date(iso);
        expect(durationWeeksBetween(d("2027-01-01"), d("2027-01-08"))).toBe(1);
        // A part week counts as a week: 37 days is 6 weeks.
        expect(durationWeeksBetween(d("2027-01-01"), d("2027-02-07"))).toBe(6);
        expect(durationWeeksBetween(d("2027-01-01"), d("2027-01-03"))).toBe(1);

        // A typed duration is ignored; changing the dates changes it.
        const res = await coordinator
            .post("/api/internships")
            .send({ ...valid(), durationWeeks: 40 })
            .expect(201);
        expect(res.body.durationWeeks).toBe(8);
        const updated = await coordinator
            .put(`/api/internships/${res.body._id}`)
            .send({ ...valid(), endDate: inDays(30 + 3 * 7) })
            .expect(200);
        expect(updated.body.durationWeeks).toBe(3);
    });

    it("shows the posting to an eligible student immediately, and not to others", async () => {
        const posting = (await coordinator.post("/api/internships").send(valid()).expect(201)).body;
        const eligible = await login(csSix.email);
        const mine = (await eligible.get("/api/internships/mine").expect(200)).body;
        expect(mine.map((m: { posting: { _id: string } }) => m.posting._id)).toContain(posting._id);
        await eligible.get(`/api/internships/${posting._id}`).expect(200);

        const other = await login(dmetSix.email);
        const otherMine = (await other.get("/api/internships/mine").expect(200)).body;
        expect(otherMine.map((m: { posting: { _id: string } }) => m.posting._id)).not.toContain(
            posting._id,
        );
        await other.get(`/api/internships/${posting._id}`).expect(404);
    });

    it("matches several majors and semesters and skips inactive students", async () => {
        const res = await coordinator
            .post("/api/internships")
            .send({ ...valid(), eligibleMajors: ["CS", "DMET"], eligibleSemesters: [6, 8] })
            .expect(201);
        expect(res.body.eligibleCount).toBe(3);
        const students = (
            await coordinator.get(`/api/internships/${res.body._id}/students`).expect(200)
        ).body as { student: { _id: string } }[];
        const ids = students.map((s) => s.student._id).sort();
        expect(ids).toEqual([csSix, csEight, dmetSix].map((s) => String(s._id)).sort());
        expect(ids).not.toContain(String(inactiveCsSix._id));
    });

    it("lists postings for the coordinator with their eligible counts", async () => {
        const list = (await coordinator.get("/api/internships").expect(200)).body;
        expect(list.length).toBeGreaterThan(0);
        expect(list[0]).toHaveProperty("eligibleCount");
    });

    it("shows a student's postings on the student details endpoint", async () => {
        const res = await coordinator
            .get(`/api/internships/students/${csSix.student!.studentId}`)
            .expect(200);
        expect(res.body.length).toBeGreaterThan(0);
        const advisor = await login("intern.advisor@guc.edu.eg");
        await advisor.get(`/api/internships/students/${csSix.student!.studentId}`).expect(403);
    });

    it("rejects missing fields and inconsistent dates", async () => {
        const { title: _t, ...noTitle } = valid();
        await coordinator.post("/api/internships").send(noTitle).expect(400);
        await coordinator
            .post("/api/internships")
            .send({ ...valid(), endDate: inDays(10) })
            .expect(400);
        await coordinator
            .post("/api/internships")
            .send({ ...valid(), signUpDeadline: inDays(40) })
            .expect(400);
        // The supervisor must be an active instructor or advisor.
        for (const supervisorId of [inactiveInstructorId, String(csSix._id), "not-an-id", ""])
            await coordinator
                .post("/api/internships")
                .send({ ...valid(), supervisorId })
                .expect(400);
        await coordinator
            .post("/api/internships")
            .send({ ...valid(), eligibleMajors: [] })
            .expect(400);
        await coordinator
            .post("/api/internships")
            .send({ ...valid(), eligibleSemesters: [11] })
            .expect(400);
    });

    it("Req 130: opens a posting with its limits, slots left and applicants", async () => {
        const posting = (
            await coordinator
                .post("/api/internships")
                .send({
                    ...valid(),
                    capacity: 2,
                    eligibleMajors: ["CS", "DMET"],
                    eligibleSemesters: [6, 8],
                })
                .expect(201)
        ).body;
        expect(posting.appliedCount).toBe(0);
        expect(posting.remainingSeats).toBe(2);

        // Mark two students as applied (Req 138).
        await InternshipStudent.updateOne(
            { posting: posting._id, student: dmetSix._id },
            { $set: { status: "Applied", appliedAt: new Date(Date.now() - 1000) } },
        );
        await InternshipStudent.updateOne(
            { posting: posting._id, student: csSix._id },
            { $set: { status: "Applied", appliedAt: new Date() } },
        );

        const details = (await coordinator.get(`/api/internships/${posting._id}`).expect(200)).body;
        expect(details).toMatchObject({
            title: "Backend intern",
            capacity: 2,
            eligibleCount: 3,
            appliedCount: 2,
            // Applications fill the application limit (= capacity, 2); seats
            // are for accepted students, so they stay free until Req 141.
            remainingApplications: 0,
            remainingSeats: 2,
        });

        const applicants = (
            await coordinator
                .get(`/api/internships/${posting._id}/students`)
                .query({ status: "Applied" })
                .expect(200)
        ).body as { status: string; student: { _id: string } }[];
        // Earliest application first.
        expect(applicants.map((s) => s.student._id)).toEqual([
            String(dmetSix._id),
            String(csSix._id),
        ]);
        expect(applicants.every((s) => s.status === "Applied")).toBe(true);

        const list = (await coordinator.get("/api/internships").expect(200)).body as {
            _id: string;
            remainingApplications: number;
        }[];
        expect(list.find((p) => p._id === posting._id)?.remainingApplications).toBe(0);

        await coordinator
            .get(`/api/internships/${posting._id}/students`)
            .query({ status: "Nope" })
            .expect(400);
        const studentAgent = await login(csSix.email);
        await studentAgent.get(`/api/internships/${posting._id}/students`).expect(403);
    });

    describe("Req 131: updating and deleting postings", () => {
        async function apply(postingId: string, student: InstanceType<typeof User>) {
            await InternshipStudent.updateOne(
                { posting: postingId, student: student._id },
                { $set: { status: "Applied", appliedAt: new Date() } },
            );
        }

        it("updates the posting's details", async () => {
            const posting = (await coordinator.post("/api/internships").send(valid()).expect(201))
                .body;
            const res = await coordinator
                .put(`/api/internships/${posting._id}`)
                .send({ ...valid(), title: "Renamed", supervisorId: advisorId, capacity: 5 })
                .expect(200);
            expect(res.body).toMatchObject({
                title: "Renamed",
                supervisor: advisorId,
                supervisorName: "Advisor",
                capacity: 5,
            });
            expect((await InternshipPosting.findById(posting._id))!.title).toBe("Renamed");
        });

        // Req 137-138: the application limit cannot go below the applicants;
        // capacity (the acceptance limit) can, since nobody is accepted yet.
        it("keeps the application limit at or above the number who applied", async () => {
            const posting = (
                await coordinator
                    .post("/api/internships")
                    .send({
                        ...valid(),
                        capacity: 3,
                        eligibleMajors: ["CS", "DMET"],
                        eligibleSemesters: [6, 8],
                    })
                    .expect(201)
            ).body;
            await apply(posting._id, csSix);
            await apply(posting._id, dmetSix);
            const send = (capacity: number, applicationLimit: number) =>
                coordinator.put(`/api/internships/${posting._id}`).send({
                    ...valid(),
                    capacity,
                    applicationLimit,
                    eligibleMajors: ["CS", "DMET"],
                    eligibleSemesters: [6, 8],
                });
            const tooLow = await send(1, 1).expect(409);
            expect(tooLow.body.error).toMatch(/2 student\(s\) who already applied/);
            expect((await InternshipPosting.findById(posting._id))!.capacity).toBe(3);
            const exact = await send(1, 2).expect(200);
            expect(exact.body).toMatchObject({ capacity: 1, remainingApplications: 0 });
        });

        it("re-links students when eligibility changes, keeping applicants", async () => {
            const posting = (
                await coordinator
                    .post("/api/internships")
                    .send({ ...valid(), eligibleMajors: ["CS"], eligibleSemesters: [6, 8] })
                    .expect(201)
            ).body;
            await apply(posting._id, csEight);
            // Now DMET semester 6 only: csSix is dropped, dmetSix is added,
            // csEight stays because they applied.
            const res = await coordinator
                .put(`/api/internships/${posting._id}`)
                .send({ ...valid(), eligibleMajors: ["DMET"], eligibleSemesters: [6] })
                .expect(200);
            const links = await InternshipStudent.find({ posting: posting._id });
            const byStudent = new Map(links.map((l) => [String(l.student), l.status]));
            expect(byStudent.get(String(dmetSix._id))).toBe("Eligible");
            expect(byStudent.get(String(csEight._id))).toBe("Applied");
            expect(byStudent.has(String(csSix._id))).toBe(false);
            expect(res.body.eligibleCount).toBe(2);
            const note = await Notification.findOne({
                userId: dmetSix._id,
                "link.id": posting._id,
            });
            expect(note).not.toBeNull();
        });

        it("allows keeping a sign-up deadline that has already passed", async () => {
            const posting = (await coordinator.post("/api/internships").send(valid()).expect(201))
                .body;
            const past = new Date(Date.now() - 5 * DAY);
            await InternshipPosting.updateOne(
                { _id: posting._id },
                { $set: { signUpDeadline: past } },
            );
            await coordinator
                .put(`/api/internships/${posting._id}`)
                .send({ ...valid(), signUpDeadline: past.toISOString(), title: "Still editable" })
                .expect(200);
            await coordinator
                .put(`/api/internships/${posting._id}`)
                .send({ ...valid(), signUpDeadline: inDays(-3) })
                .expect(400);
        });

        it("deletes a posting nobody applied for, with its student links", async () => {
            const posting = (await coordinator.post("/api/internships").send(valid()).expect(201))
                .body;
            await coordinator.delete(`/api/internships/${posting._id}`).expect(200);
            expect(await InternshipPosting.exists({ _id: posting._id })).toBeNull();
            expect(await InternshipStudent.countDocuments({ posting: posting._id })).toBe(0);
            await coordinator.get(`/api/internships/${posting._id}`).expect(404);
        });

        it("refuses to delete a posting with applicants", async () => {
            const posting = (await coordinator.post("/api/internships").send(valid()).expect(201))
                .body;
            await apply(posting._id, csSix);
            const res = await coordinator.delete(`/api/internships/${posting._id}`).expect(409);
            expect(res.body.error).toMatch(/cannot be deleted/);
            expect(await InternshipPosting.exists({ _id: posting._id })).not.toBeNull();
        });

        it("lets only coordinators update or delete", async () => {
            const posting = (await coordinator.post("/api/internships").send(valid()).expect(201))
                .body;
            const admin = await login("intern.admin@guc.edu.eg");
            await admin.put(`/api/internships/${posting._id}`).send(valid()).expect(403);
            await admin.delete(`/api/internships/${posting._id}`).expect(403);
            await coordinator
                .put("/api/internships/aaaaaaaaaaaaaaaaaaaaaaaa")
                .send(valid())
                .expect(404);
        });
    });

    describe("Req 132: a student's list of available internships", () => {
        type Item = {
            status: string;
            posting: {
                _id: string;
                title: string;
                supervisorName: string;
                durationWeeks: number;
                signUpDeadline: string;
                remainingApplications: number;
            };
        };
        async function mine(student: InstanceType<typeof User>) {
            const agent = await login(student.email);
            return (await agent.get("/api/internships/mine").expect(200)).body as Item[];
        }

        it("shows title, supervisor, duration, deadline and application slots left", async () => {
            const posting = (
                await coordinator
                    .post("/api/internships")
                    .send({ ...valid(), title: "Seats check", capacity: 4, eligibleSemesters: [6] })
                    .expect(201)
            ).body;
            await InternshipStudent.updateOne(
                { posting: posting._id, student: csSix._id },
                { $set: { status: "Applied", appliedAt: new Date() } },
            );
            const item = (await mine(csSix)).find((i) => i.posting._id === posting._id);
            expect(item?.posting).toMatchObject({
                title: "Seats check",
                supervisorName: "Dr. Supervisor",
                durationWeeks: 8,
                remainingApplications: 3,
            });
            expect(item?.posting.signUpDeadline).toBeTruthy();
            expect(item?.status).toBe("Applied");
        });

        it("hides postings whose sign-up deadline has passed, but not on the deadline day", async () => {
            const make = async (title: string) =>
                (
                    await coordinator
                        .post("/api/internships")
                        .send({ ...valid(), title })
                        .expect(201)
                ).body._id as string;
            const closedId = await make("Closed posting");
            const todayId = await make("Closes today");
            const closed = new Date(Date.now() - 3 * DAY);
            const today = new Date();
            today.setUTCHours(0, 0, 0, 0);
            await InternshipPosting.updateOne(
                { _id: closedId },
                { $set: { signUpDeadline: closed } },
            );
            await InternshipPosting.updateOne(
                { _id: todayId },
                { $set: { signUpDeadline: today } },
            );

            const ids = (await mine(csSix)).map((i) => i.posting._id);
            expect(ids).not.toContain(closedId);
            expect(ids).toContain(todayId);
            // Staff still see the closed posting on the student's record.
            const staffView = (
                await coordinator
                    .get(`/api/internships/students/${csSix.student!.studentId}`)
                    .expect(200)
            ).body as Item[];
            expect(staffView.map((i) => i.posting._id)).toContain(closedId);
        });
    });

    it("lets administrators view postings but not create them", async () => {
        const posting = (await coordinator.post("/api/internships").send(valid()).expect(201)).body;
        const admin = await login("intern.admin@guc.edu.eg");
        const list = (await admin.get("/api/internships").expect(200)).body as { _id: string }[];
        expect(list.map((p) => p._id)).toContain(posting._id);
        const details = (await admin.get(`/api/internships/${posting._id}`).expect(200)).body;
        expect(details).toHaveProperty("remainingSeats", posting.capacity);
        await admin.get(`/api/internships/${posting._id}/students`).expect(200);
        await admin.post("/api/internships").send(valid()).expect(403);
    });

    it("lets only coordinators create or list postings", async () => {
        const studentAgent = await login(csSix.email);
        await studentAgent.post("/api/internships").send(valid()).expect(403);
        await studentAgent.get("/api/internships").expect(403);
    });

    // Advisors sign in; Instructor accounts cannot (requireAuth), but the
    // supervisor rules are the same for both roles.
    it("shows supervisors only the postings they supervise, read-only", async () => {
        const other = await User.create({
            fullName: "Dr. Other",
            email: "intern.other@guc.edu.eg",
            password,
            role: "Instructor",
        });
        const mine = (
            await coordinator
                .post("/api/internships")
                .send({ ...valid(), title: "Supervised by me", supervisorId: advisorId })
                .expect(201)
        ).body._id as string;
        const theirs = (
            await coordinator
                .post("/api/internships")
                .send({ ...valid(), title: "Someone else's", supervisorId: String(other._id) })
                .expect(201)
        ).body._id as string;
        await InternshipStudent.updateOne(
            { posting: mine, student: csSix._id },
            { $set: { status: "Applied", appliedAt: new Date() } },
        );

        const advisor = await login("intern.advisor@guc.edu.eg");
        const list = (await advisor.get("/api/internships").expect(200)).body as {
            _id: string;
            supervisor: string;
            appliedCount: number;
        }[];
        expect(list.map((p) => p._id)).toContain(mine);
        expect(list.map((p) => p._id)).not.toContain(theirs);
        expect(list.every((p) => p.supervisor === advisorId)).toBe(true);

        // Their own posting and its students; nothing of anyone else's.
        await advisor.get(`/api/internships/${mine}`).expect(200);
        const students = (
            await advisor.get(`/api/internships/${mine}/students?status=Applied`).expect(200)
        ).body as { student: { _id: string } }[];
        expect(students.map((s) => s.student._id)).toEqual([String(csSix._id)]);
        await advisor.get(`/api/internships/${theirs}`).expect(404);
        await advisor.get(`/api/internships/${theirs}/students`).expect(404);

        // Read-only.
        await advisor.put(`/api/internships/${mine}`).send(valid()).expect(403);
        await advisor.delete(`/api/internships/${mine}`).expect(403);
        await advisor.post("/api/internships").send(valid()).expect(403);
    });
});
