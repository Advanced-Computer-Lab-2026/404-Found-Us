import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User } from "../users/User.js";
import { GraduationPlan } from "./GraduationPlan.js";
import { ExitExamRequest } from "./ExitExamRequest.js";

const PASSWORD = "Password123!";
const STUDENT_ID = "61-88001";

describe("graduation plan and exit-exam review workflow (Req 107-113)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function login(email: string) {
        const agent = request.agent(app);
        expect(
            (await agent.post("/api/auth/login").send({ email, password: PASSWORD })).status,
        ).toBe(200);
        return agent;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const advisor = await User.create({
            email: "workflow.advisor@guc.edu.eg",
            password,
            fullName: "Workflow Advisor",
            role: "Advisor",
        });
        await User.create({
            email: "workflow.other@guc.edu.eg",
            password,
            fullName: "Other Advisor",
            role: "Advisor",
        });
        await User.create({
            email: "workflow.coordinator@guc.edu.eg",
            password,
            fullName: "Workflow Coordinator",
            role: "Coordinator",
        });
        const student = await User.create({
            email: "workflow.student@student.guc.edu.eg",
            password,
            fullName: "Exit Exam Student",
            role: "Advising Student",
            student: {
                studentId: STUDENT_ID,
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.1,
                assignedAdvisorId: advisor._id,
                workflow: { status: "Processed", pendingRequestTypes: [] },
            },
        });
        const ineligibleStudent = await User.create({
            email: "workflow.ineligible@student.guc.edu.eg",
            password,
            fullName: "Repeatable Course Student",
            role: "Advising Student",
            student: {
                studentId: "61-88002",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.1,
                assignedAdvisorId: advisor._id,
                workflow: { status: "Processed", pendingRequestTypes: [] },
            },
        });
        const rejectedStudent = await User.create({
            email: "workflow.rejected@student.guc.edu.eg",
            password,
            fullName: "Rejected Exit Exam Student",
            role: "Advising Student",
            student: {
                studentId: "61-88003",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.1,
                assignedAdvisorId: advisor._id,
                workflow: { status: "Processed", pendingRequestTypes: [] },
            },
        });

        const active = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });
        const futureTerms = await AcademicTerm.create([
            { name: "Winter 2027", academicYear: "2027/2028", season: "Winter" },
            { name: "Spring 2028", academicYear: "2027/2028", season: "Spring" },
            { name: "Summer 2028", academicYear: "2027/2028", season: "Summer" },
        ]);
        const failed = await Course.create({
            courseCode: "DMET X01",
            courseName: "Unavailable failed course",
            creditHours: 4,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        const offered = await Course.create({
            courseCode: "DMET X02",
            courseName: "Published alternative",
            creditHours: 4,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        const repeatable = await Course.create({
            courseCode: "DMET X03",
            courseName: "Repeatable failed course",
            creditHours: 4,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        await AcademicRecord.create({
            student: student._id,
            course: failed._id,
            term: active._id,
            status: "failed",
            grade: "F",
        });
        await AcademicRecord.create({
            student: ineligibleStudent._id,
            course: repeatable._id,
            term: active._id,
            status: "failed",
            grade: "F",
        });
        await AcademicRecord.create({
            student: rejectedStudent._id,
            course: failed._id,
            term: active._id,
            status: "failed",
            grade: "F",
        });
        await CourseOffering.create(
            futureTerms.map((term) => ({
                course: offered._id,
                term: term._id,
                assignedInstructors: [],
                eligibleGroups: [],
                isPublished: true,
                slots: [],
            })),
        );
        await CourseOffering.create(
            futureTerms.map((term) => ({
                course: repeatable._id,
                term: term._id,
                assignedInstructors: [],
                eligibleGroups: [],
                isPublished: true,
                slots: [],
            })),
        );
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("validates, approves, rejects, resubmits and accepts the connected workflow", async () => {
        const advisor = await login("workflow.advisor@guc.edu.eg");
        const coordinator = await login("workflow.coordinator@guc.edu.eg");
        const otherAdvisor = await login("workflow.other@guc.edu.eg");
        const studentPath = `/api/graduation-plans/students/${STUDENT_ID}`;
        const placements = [{ courseCode: "DMET X01", termKey: null }];

        const initial = await advisor.get(studentPath);
        expect(initial.status).toBe(200);
        expect(initial.body.exitExam.eligibility).toMatchObject({
            eligible: true,
            course: { courseCode: "DMET X01" },
        });
        const ineligible = await advisor.post("/api/exit-exam-requests/students/61-88002").send({
            justification: "This request must fail because the course has a valid placement.",
        });
        expect(ineligible.status).toBe(422);
        expect(ineligible.body.error).toContain("can be repeated");

        const rejectedRequest = await advisor
            .post("/api/exit-exam-requests/students/61-88003")
            .send({
                justification: "The failed course is absent from every published future term.",
            });
        expect(rejectedRequest.status).toBe(201);
        expect(
            (
                await coordinator
                    .post(`/api/exit-exam-requests/${rejectedRequest.body.id}/decision`)
                    .send({ decision: "rejected", responseNote: "The exception is not approved." })
            ).status,
        ).toBe(200);
        expect(
            (
                await advisor
                    .post("/api/graduation-plans/students/61-88003/submit")
                    .send({ placements })
            ).status,
        ).toBe(422);

        // An unapproved exception cannot make the plan complete.
        expect((await advisor.post(`${studentPath}/submit`).send({ placements })).status).toBe(422);

        const created = await advisor
            .post(`/api/exit-exam-requests/students/${STUDENT_ID}`)
            .send({ justification: "The course is absent from every published graduation term." });
        expect(created.status).toBe(201);
        expect(created.body.status).toBe("pending");
        const requestId = created.body.id as string;
        const planId = created.body.graduationPlanId as string;

        expect(
            (
                await advisor.post(`/api/exit-exam-requests/students/${STUDENT_ID}`).send({
                    justification: "A second pending request must be rejected by the server.",
                })
            ).status,
        ).toBe(409);
        expect(
            (await coordinator.get("/api/exit-exam-requests?status=pending")).body.items,
        ).toHaveLength(1);
        expect((await coordinator.get("/api/graduation-plans")).body.items).toHaveLength(0);

        const approved = await coordinator
            .post(`/api/exit-exam-requests/${requestId}/decision`)
            .send({ decision: "approved", responseNote: "Eligible exception confirmed." });
        expect(approved.status).toBe(200);
        expect(
            (
                await coordinator.post(`/api/exit-exam-requests/${requestId}/decision`).send({
                    decision: "rejected",
                    responseNote: "Conflicting decision",
                })
            ).status,
        ).toBe(409);

        const recognized = await advisor.get(studentPath);
        expect(recognized.body.plan.complete).toBe(true);
        expect(recognized.body.plan.exitExam.course.courseCode).toBe("DMET X01");

        const submitted = await advisor.post(`${studentPath}/submit`).send({ placements });
        expect(submitted.status).toBe(200);
        expect(submitted.body.saved.status).toBe("submitted");
        expect((await advisor.put(studentPath).send({ placements })).status).toBe(409);

        const byStudent = await coordinator.get(
            `/api/graduation-plans?search=${STUDENT_ID}&status=submitted`,
        );
        expect(byStudent.body.total).toBe(1);
        const byAdvisorName = await coordinator.get(
            "/api/graduation-plans?search=workflow%20advisor",
        );
        expect(byAdvisorName.body.total).toBe(1);
        const byAdvisorEmail = await coordinator.get(
            "/api/graduation-plans?search=workflow.advisor@guc.edu.eg",
        );
        expect(byAdvisorEmail.body.total).toBe(1);
        const listItem = byStudent.body.items[0];
        const submittedDay = String(listItem.submittedAt).slice(0, 10);
        const combined = await coordinator.get(
            `/api/graduation-plans?status=submitted&advisor=${listItem.advisor.id}&submittedFrom=${submittedDay}&submittedTo=${submittedDay}&search=${STUDENT_ID}`,
        );
        expect(combined.body.total).toBe(1);

        expect((await otherAdvisor.get(`/api/graduation-plans/${planId}`)).status).toBe(403);
        expect(
            (await otherAdvisor.get("/api/graduation-plans?scope=drafts")).body.items,
        ).toHaveLength(0);

        const rejected = await coordinator
            .post(`/api/graduation-plans/${planId}/decision`)
            .send({ decision: "rejected", responseNote: "Clarify the completion timeline." });
        expect(rejected.status).toBe(200);
        expect(rejected.body.status).toBe("draft");
        expect((await coordinator.get(`/api/graduation-plans/${planId}`)).status).toBe(404);
        expect((await coordinator.get("/api/graduation-plans")).body.items).toHaveLength(0);

        const returned = await advisor.get(studentPath);
        expect(returned.body.saved).toMatchObject({
            status: "draft",
            lastReview: { decision: "rejected", responseNote: "Clarify the completion timeline." },
        });
        expect(
            (await advisor.post(`${studentPath}/submit`).send({ placements })).body.saved
                .submissionCount,
        ).toBe(2);

        const accepted = await coordinator
            .post(`/api/graduation-plans/${planId}/decision`)
            .send({ decision: "accepted", responseNote: "The one-year completion plan is valid." });
        expect(accepted.status).toBe(200);
        expect(accepted.body.status).toBe("accepted");
        expect(
            (
                await coordinator.post(`/api/graduation-plans/${planId}/decision`).send({
                    decision: "rejected",
                    responseNote: "Too late",
                })
            ).status,
        ).toBe(409);

        const stored = await GraduationPlan.findById(planId);
        expect(stored).toMatchObject({ status: "accepted", submissionCount: 2 });
        expect(stored!.reviewHistory.map((review) => review.decision)).toEqual([
            "rejected",
            "accepted",
        ]);
        expect(
            await ExitExamRequest.countDocuments({ graduationPlanId: planId, status: "approved" }),
        ).toBe(1);
    });
});
