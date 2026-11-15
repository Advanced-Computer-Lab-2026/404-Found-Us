import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { BachelorTopic, BachelorTopicAssignment } from "./BachelorTopic.js";

describe("Bachelor topics and supervisor capacity", () => {
    let app: Express,
        db: MongoMemoryReplSet,
        password: string,
        staff: ReturnType<typeof request.agent>;
    let coordinator: InstanceType<typeof User>,
        academicAdvisor: InstanceType<typeof User>,
        supervisor: InstanceType<typeof User>,
        term: InstanceType<typeof AcademicTerm>,
        project: InstanceType<typeof Course>;
    const english: InstanceType<typeof Course>[] = [];
    let seq = 0;
    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        coordinator = await User.create({
            fullName: "Coordinator",
            email: "topics.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        academicAdvisor = await User.create({
            fullName: "Academic advisor",
            email: "topics.academic@guc.edu.eg",
            password,
            role: "Advisor",
        });
        supervisor = await User.create({
            fullName: "Project supervisor",
            email: "topics.supervisor@guc.edu.eg",
            password,
            role: "Advisor",
        });
        term = await AcademicTerm.create({
            name: "Topics Spring",
            season: "Spring",
            academicYear: "2026/2027",
            isActive: true,
        });
        project = await Course.create({
            courseCode: "TOPIC-BP",
            courseName: "Bachelor Project",
            courseType: "project",
            creditHours: 16,
            lectureHours: 0,
            tutorialHours: 0,
            labHours: 0,
            faculty: "CS",
            recommendedSemester: 8,
            offeringSeason: "Spring",
            prerequisites: [],
        });
        await CourseOffering.create({
            course: project._id,
            term: term._id,
            isPublished: true,
            eligibleGroups: [["CS", 8]],
            slots: [],
        });
        for (const code of ["AS 102", "SM 101", "CPS 402", "RPW 401"])
            english.push(
                await Course.create({
                    courseCode: code,
                    courseName: code,
                    courseType: "huma",
                    creditHours: 2,
                    faculty: "Common",
                    recommendedSemester: 4,
                    offeringSeason: "Spring",
                    prerequisites: [],
                }),
            );
        await Promise.all([BachelorTopic.init(), BachelorTopicAssignment.init()]);
        staff = request.agent(app);
        await staff
            .post("/api/auth/login")
            .send({ email: coordinator.email, password: "Password123!" })
            .expect(200);
    });
    afterAll(async () => {
        await stopTestServer(db);
    });
    async function fixture(normal = false) {
        const n = ++seq;
        const student = await User.create({
            fullName: `Topic Student ${n}`,
            email: `topic${n}@student.guc.edu.eg`,
            password,
            role: normal ? "Normal Student" : "Advising Student",
            student: {
                studentId: `60-${90000 + n}`,
                studentType: normal ? "Normal" : "Advising",
                major: "CS",
                currentSemester: 8,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: academicAdvisor._id,
                workflow: { status: normal ? "Schedule Assigned" : "Draft" },
            },
        });
        await AcademicRecord.create(
            english.map((c) => ({
                student: student._id,
                course: c._id,
                term: term._id,
                status: "completed" as const,
            })),
        );
        if (!normal)
            await AdvisingSchedule.create({
                studentId: student._id,
                termId: term._id,
                createdBy: academicAdvisor._id,
                status: "draft",
                bachelorProject: {
                    course: project._id,
                    courseCode: project.courseCode,
                    courseName: project.courseName,
                    creditHours: 16,
                    season: "Spring",
                    addedBy: academicAdvisor._id,
                    addedAt: new Date(),
                },
            });
        return student;
    }
    async function topic(capacity = 1) {
        return (
            await staff
                .post("/api/bachelor-topics")
                .send({
                    courseId: String(project._id),
                    termId: String(term._id),
                    title: `Topic ${++seq}`,
                    description: "Research topic",
                    supervisorId: String(supervisor._id),
                    capacity,
                })
                .expect(201)
        ).body;
    }
    function assign(student: InstanceType<typeof User>, topicId: string, agent = staff) {
        return agent
            .put(`/api/bachelor-topics/students/${student.student!.studentId}/assignment`)
            .send({ topicId });
    }
    it("allows management to create topics and rejects ordinary courses and student writes", async () => {
        const t = await topic();
        expect(t.supervisor._id).toBe(String(supervisor._id));
        await staff
            .post("/api/bachelor-topics")
            .send({
                courseId: String(english[0]!._id),
                termId: String(term._id),
                title: "Not a project",
                supervisorId: String(supervisor._id),
                capacity: 1,
            })
            .expect(400);
        const s = await fixture();
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: s.email, password: "Password123!" })
            .expect(200);
        await agent.post("/api/bachelor-topics").send({}).expect(403);
        await assign(s, t._id, agent).expect(403);
    });
    it("does not overfill the final place under concurrent requests or change the academic advisor", async () => {
        const t = await topic();
        const a = await fixture(),
            b = await fixture();
        const results = await Promise.all([assign(a, t._id), assign(b, t._id)]);
        expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
        expect((await BachelorTopic.findById(t._id))!.assignedCount).toBe(1);
        const winner = results[0]!.status === 200 ? a : b;
        expect(String((await User.findById(winner._id))!.student!.assignedAdvisorId)).toBe(
            String(academicAdvisor._id),
        );
        await assign(winner, t._id).expect(200);
        expect((await BachelorTopic.findById(t._id))!.assignedCount).toBe(1);
        await staff
            .delete(
                `/api/bachelor-topics/students/${winner.student!.studentId}/assignment?termId=${term._id}`,
            )
            .expect(200);
        expect((await BachelorTopic.findById(t._id))!.assignedCount).toBe(0);
        await assign(results[0]!.status === 200 ? b : a, t._id).expect(200);
    });
    it("keeps the previous topic when reassignment is full, then releases its place on a successful move", async () => {
        const a = await fixture(),
            b = await fixture(),
            first = await topic(),
            second = await topic();
        await assign(a, first._id).expect(200);
        await assign(b, second._id).expect(200);
        await assign(a, second._id).expect(409);
        expect(String((await BachelorTopicAssignment.findOne({ student: a._id }))!.topic)).toBe(
            first._id,
        );
        await staff
            .put(`/api/bachelor-topics/${second._id}`)
            .send({ title: second.title, supervisorId: String(supervisor._id), capacity: 2 })
            .expect(200);
        await assign(a, second._id).expect(200);
        expect((await BachelorTopic.findById(first._id))!.assignedCount).toBe(0);
        await staff
            .put(`/api/bachelor-topics/${second._id}`)
            .send({ title: second.title, supervisorId: String(supervisor._id), capacity: 1 })
            .expect(409);
    });
    it("serializes competing assignments for the same student without leaking a reservation", async () => {
        const s = await fixture(),
            a = await topic(),
            b = await topic();
        const results = await Promise.all([assign(s, a._id), assign(s, b._id)]);
        expect(results.map((r) => r.status)).toEqual([200, 200]);
        expect(
            await BachelorTopicAssignment.countDocuments({ student: s._id, term: term._id }),
        ).toBe(1);
        const topics = await BachelorTopic.find({ _id: { $in: [a._id, b._id] } });
        expect(topics.reduce((sum, t) => sum + t.assignedCount, 0)).toBe(1);
    });
    it("requires normal-student project activation before topic assignment", async () => {
        const s = await fixture(true),
            t = await topic();
        await assign(s, t._id).expect(409);
        await StudentSchedule.create({
            studentId: s._id,
            termId: term._id,
            kind: "standard",
            status: "processed",
            registeredCourses: [
                { courseCode: project.courseCode, courseName: project.courseName, creditHours: 16 },
            ],
            requiredSessions: [],
            meetings: [],
        });
        await assign(s, t._id).expect(200);
        const own = request.agent(app);
        await own
            .post("/api/auth/login")
            .send({ email: s.email, password: "Password123!" })
            .expect(200);
        const view = await own
            .get(`/api/bachelor-topics/students/${s.student!.studentId}`)
            .expect(200);
        expect(view.body.assignment.topic.title).toBe(t.title);
        expect(view.body.canAssign).toBe(false);
        await own.get(`/api/bachelor-topics/${t._id}/students`).expect(403);
    });
    it("keeps advisors read-only on assigned topics and restricts the roster to coordinators", async () => {
        const s = await fixture(),
            t = await topic();
        const advisor = request.agent(app);
        await advisor
            .post("/api/auth/login")
            .send({ email: academicAdvisor.email, password: "Password123!" })
            .expect(200);
        await assign(s, t._id, advisor).expect(403);
        await assign(s, t._id).expect(200);
        const summary = await advisor
            .get(`/api/bachelor-topics/students/${s.student!.studentId}`)
            .expect(200);
        expect(summary.body.canAssign).toBe(false);
        expect(summary.body.topics).toEqual([]);
        expect(summary.body.assignment.topic._id).toBe(t._id);
        await advisor.get(`/api/bachelor-topics/${t._id}/students`).expect(403);
        const sup = request.agent(app);
        await sup
            .post("/api/auth/login")
            .send({ email: supervisor.email, password: "Password123!" })
            .expect(200);
        await sup.get(`/api/bachelor-topics/${t._id}/students`).expect(403);
        await sup.get(`/api/bachelor-topics/students/${s.student!.studentId}`).expect(200);
        const roster = await staff.get(`/api/bachelor-topics/${t._id}/students`).expect(200);
        expect(roster.body[0].student.student.studentId).toBe(s.student!.studentId);
        await assign(s, t._id, sup).expect(403);
    });
    it.each([
        "Administrator",
        "Advisor",
        "Instructor",
        "Normal Student",
        "Advising Student",
    ] as const)(
        "denies %s access to the topic catalogue and all management operations",
        async (role) => {
            const target = await fixture(),
                t = await topic();
            const account =
                role === "Normal Student" || role === "Advising Student"
                    ? await fixture(role === "Normal Student")
                    : await User.create({
                          fullName: `Restricted ${role}`,
                          email: `topics.restricted${++seq}@guc.edu.eg`,
                          password,
                          role,
                      });
            const agent = request.agent(app);
            await agent
                .post("/api/auth/login")
                .send({ email: account.email, password: "Password123!" })
                .expect(200);
            // Instructors are rejected by requireAuth before topic permissions run.
            const deniedStatus = role === "Instructor" ? 401 : 403;
            await agent.get("/api/bachelor-topics").expect(deniedStatus);
            await agent.get("/api/bachelor-topics/options").expect(deniedStatus);
            await agent.get(`/api/bachelor-topics/${t._id}/students`).expect(deniedStatus);
            await agent.post("/api/bachelor-topics").send({}).expect(deniedStatus);
            await agent.put(`/api/bachelor-topics/${t._id}`).send({}).expect(deniedStatus);
            await assign(target, t._id, agent).expect(deniedStatus);
            await agent
                .delete(
                    `/api/bachelor-topics/students/${target.student!.studentId}/assignment?termId=${term._id}`,
                )
                .expect(deniedStatus);
            expect((await BachelorTopic.findById(t._id))!.assignedCount).toBe(0);
        },
    );
    it("releases topic capacity when the bachelor project is removed", async () => {
        const s = await fixture(),
            t = await topic();
        await assign(s, t._id).expect(200);
        await staff
            .delete(
                `/api/advising-schedules/${s.student!.studentId}/bachelor-project?termId=${term._id}`,
            )
            .expect(200);
        expect(await BachelorTopicAssignment.findOne({ student: s._id })).toBeNull();
        expect((await BachelorTopic.findById(t._id))!.assignedCount).toBe(0);
    });
    it("rejects inactive topics and terms, unavailable supervisors and invalid IDs", async () => {
        const s = await fixture(),
            t = await topic();
        await BachelorTopic.updateOne({ _id: t._id }, { $set: { isActive: false } });
        await assign(s, t._id).expect(409);
        await BachelorTopic.updateOne({ _id: t._id }, { $set: { isActive: true } });
        await User.updateOne({ _id: supervisor._id }, { $set: { isActive: false } });
        await assign(s, t._id).expect(409);
        await User.updateOne({ _id: supervisor._id }, { $set: { isActive: true } });
        await AcademicTerm.updateOne({ _id: term._id }, { $set: { isActive: false } });
        await assign(s, t._id).expect(409);
        await AcademicTerm.updateOne({ _id: term._id }, { $set: { isActive: true } });
        await assign(s, "invalid").expect(400);
    });
});
