import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import ExtraHoursRequest from "./ExtraHoursRequest.js";
import { PaymentRecord } from "../payments/PaymentRecord.js";
import { Notification } from "../notifications/Notification.js";

const PASSWORD = "Password123!";

describe("Extra hours request API", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorAgent: ReturnType<typeof request.agent>;
    let studentId: mongoose.Types.ObjectId;
    let termId: mongoose.Types.ObjectId;
    let courseId: mongoose.Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        const advisor = await User.create({
            email: "extra.hours.advisor@guc.edu.eg",
            password,
            fullName: "Extra Hours Advisor",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        advisorAgent = request.agent(app);

        await advisorAgent
            .post("/api/auth/login")
            .send({
                email: "extra.hours.advisor@guc.edu.eg",
                password: PASSWORD,
            })
            .expect(200);

        const student = await User.create({
            email: "extra.hours.student@student.guc.edu.eg",
            password,
            fullName: "Extra Hours Student",
            role: "Advising Student",
            student: {
                studentId: "65-12345",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                workflow: {
                    status: "Draft",
                },
                gpa: 3.0,
            },
        });

        studentId = student._id;

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
        });

        termId = term._id;

        const course = await Course.create({
            courseCode: "TEST101",
            courseName: "Test Course",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 1,
            labHours: 0,
            courseType: "core",
            faculty: "MET",
            recommendedSemester: 5,
            offeringSeason: "Winter",
        });

        courseId = course._id;

        await CourseOffering.create({
            course: courseId,
            term: termId,
            eligibleGroups: [["CS", 5]],
            isPublished: true,
            groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
        });
        await AdvisingSchedule.create({
            studentId,
            termId,
            createdBy: advisor._id,
            status: "draft",
            additionalCourses: [
                {
                    course: new mongoose.Types.ObjectId(),
                    addedBy: advisor._id,
                    addedAt: new Date(),
                    courseCode: "CURRENT101",
                    courseName: "Current Course 1",
                    creditHours: 15,
                },
                {
                    course: new mongoose.Types.ObjectId(),
                    addedBy: advisor._id,
                    addedAt: new Date(),
                    courseCode: "CURRENT102",
                    courseName: "Current Course 2",
                    creditHours: 15,
                },
            ],
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("offers only unselected courses beyond the draft allowance", async () => {
        const response = await advisorAgent.get(
            `/api/extra-hours/options/${studentId}?termId=${termId}`,
        );
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            selectedHours: 30,
            allowance: 30,
            maximum: 33,
            graduatingWithinYear: false,
        });
        expect(response.body.courses.map((c: { _id: string }) => c._id)).toEqual([
            String(courseId),
        ]);
    });

    it("combines mandatory and additional core courses for bachelor drafts", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        expect(draft).not.toBeNull();
        const original = draft!.toObject();
        const failedCourse = await Course.create({
            courseCode: "FAILED201",
            courseName: "Failed Core Course",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 1,
            labHours: 0,
            courseType: "core",
            faculty: "MET",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: ["MISSING101"],
        });

        try {
            await CourseOffering.create({
                course: failedCourse._id,
                term: termId,
                eligibleGroups: [["CS", 5]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
            });
            await AcademicRecord.create({
                student: studentId,
                course: failedCourse._id,
                term: termId,
                status: "failed",
            });

            draft!.mandatoryCourses = [];
            draft!.additionalCourses = [];
            draft!.bachelorProject = {
                course: new mongoose.Types.ObjectId(),
                courseCode: "BACH",
                courseName: "Bachelor Project",
                creditHours: 24,
                season: "Winter",
                addedBy: original.createdBy,
                addedAt: new Date(),
            };
            await draft!.save();

            const response = await advisorAgent.get(
                `/api/extra-hours/options/${studentId}?termId=${termId}`,
            );
            expect(response.status).toBe(200);
            expect(
                response.body.courses.map((course: { courseCode: string; category: string }) => [
                    course.courseCode,
                    course.category,
                ]),
            ).toEqual(
                expect.arrayContaining([
                    ["FAILED201", "core"],
                    ["TEST101", "core"],
                ]),
            );
        } finally {
            await AcademicRecord.deleteMany({ student: studentId, course: failedCourse._id });
            await CourseOffering.deleteMany({ course: failedCourse._id });
            await Course.deleteOne({ _id: failedCourse._id });
            draft!.mandatoryCourses = original.mandatoryCourses;
            draft!.additionalCourses = original.additionalCourses;
            draft!.bachelorProject = original.bachelorProject;
            await draft!.save();
        }
    });

    it("rejects a course already selected in the draft", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        const response = await advisorAgent.post("/api/extra-hours").send({
            studentId,
            termId,
            courses: [{ courseId: String(draft!.additionalCourses[0]!.course) }],
        });
        expect(response.status).toBe(409);
    });

    it("does not accept a graduation checkbox to bypass the non-graduating limit", async () => {
        await Course.updateOne({ _id: courseId }, { $set: { creditHours: 4 } });
        try {
            const response = await advisorAgent.post("/api/extra-hours").send({
                studentId,
                termId,
                graduatingWithinYear: true,
                courses: [{ courseId: String(courseId), hours: 1 }],
            });
            expect(response.status).toBe(409);
        } finally {
            await Course.updateOne({ _id: courseId }, { $set: { creditHours: 3 } });
        }
    });

    it("blocks probation students even through a direct request", async () => {
        await User.updateOne(
            { _id: studentId },
            { $set: { "student.gpa": 4, "student.academicStanding": "Probation" } },
        );
        try {
            const response = await advisorAgent
                .post("/api/extra-hours")
                .send({ studentId, termId, courses: [{ courseId: String(courseId) }] });
            expect(response.status).toBe(409);
            expect(response.body.error).toContain("Probation");
        } finally {
            await User.updateOne(
                { _id: studentId },
                {
                    $set: {
                        "student.gpa": 3,
                        "student.academicStanding": "Good Academic Standing",
                    },
                },
            );
        }
    });

    it("allows an assigned advisor to request extra hours from a draft without a processed schedule", async () => {
        const response = await advisorAgent.post("/api/extra-hours").send({
            studentId: String(studentId),
            termId: String(termId),
            graduatingWithinYear: false,
            courses: [
                {
                    courseId: String(courseId),
                    hours: 2,
                },
            ],
        });

        expect(response.status).toBe(201);

        expect(response.body.request).toBeDefined();
        // Client-supplied hours are ignored; the course's 3 hours are authoritative.
        expect(response.body.request.totalHours).toBe(3);
        expect(response.body.request.totalCost).toBe(2400);
        expect(response.body.request.status).toBe("Pending");

        const savedRequest = await ExtraHoursRequest.findOne({
            student: studentId,
            term: termId,
        });

        expect(savedRequest).not.toBeNull();
        expect(savedRequest?.totalCost).toBe(2400);
    });

    it("returns the pending hours and course details for the draft summary", async () => {
        const response = await advisorAgent.get(
            `/api/extra-hours/draft-status/65-12345?termId=${termId}`,
        );
        expect(response.status).toBe(200);
        expect(response.body.request).toMatchObject({
            status: "Pending",
            extraHours: 3,
            proposedTotal: 33,
            totalCost: 2400,
            canWithdraw: true,
            courses: [{ courseCode: "TEST101", creditHours: 3, extraHours: 3 }],
        });
    });

    async function pendingRequest() {
        const student = await User.findById(studentId);
        return ExtraHoursRequest.create({
            student: studentId,
            advisor: student!.student!.assignedAdvisorId,
            term: termId,
            status: "Pending",
            courses: [
                {
                    course: courseId,
                    hours: 3,
                    isRepeated: false,
                    pricePerHour: 800,
                    subtotal: 2400,
                },
            ],
            totalHours: 3,
            totalCost: 2400,
            eligibilityChecks: {
                allowance: 30,
                totalAfterRequest: 33,
                graduatingWithinYear: false,
                passed: true,
            },
        });
    }
    it("withdraws the advisor's pending request, retains history and allows a replacement", async () => {
        const existing = await ExtraHoursRequest.findOne({
            student: studentId,
            term: termId,
            status: "Pending",
        });
        const before = await AdvisingSchedule.findOne({ studentId, termId }).lean();
        const balance = (await User.findById(studentId))?.student?.walletBalance;
        await advisorAgent.post(`/api/extra-hours/${existing!._id}/withdraw`).expect(200);
        const saved = await ExtraHoursRequest.findById(existing!._id);
        expect(saved?.status).toBe("Withdrawn");
        expect(saved?.withdrawnAt).toBeInstanceOf(Date);
        expect(String(saved?.withdrawnBy)).toBe(String(saved?.advisor));
        // Req 95: only the decision and payment states are recorded, so a
        // withdrawal adds nothing to the history.
        expect(saved?.history).toHaveLength(0);
        expect(
            (await AdvisingSchedule.findOne({ studentId, termId }).lean())?.additionalCourses,
        ).toEqual(before?.additionalCourses);
        expect((await User.findById(studentId))?.student?.walletBalance).toBe(balance);
        const summary = await advisorAgent
            .get(`/api/extra-hours/draft-status/65-12345?termId=${termId}`)
            .expect(200);
        expect(summary.body.request).toBeNull();
        await advisorAgent.post(`/api/extra-hours/${existing!._id}/withdraw`).expect(409);
        const replacement = await advisorAgent
            .post("/api/extra-hours")
            .send({
                studentId: String(studentId),
                termId: String(termId),
                courses: [{ courseId: String(courseId) }],
            })
            .expect(201);
        expect(replacement.body.request.history).toEqual([]);
        await ExtraHoursRequest.deleteOne({ _id: replacement.body.request._id });
    });
    it.each(["Approved", "Rejected"] as const)(
        "blocks withdrawal of %s requests",
        async (status) => {
            const r = await pendingRequest();
            r.status = status;
            await r.save();
            await advisorAgent.post(`/api/extra-hours/${r._id}/withdraw`).expect(409);
            expect((await ExtraHoursRequest.findById(r._id))?.status).toBe(status);
        },
    );
    it.each(["Paid", "Deferred to Next Installment"])(
        "blocks even inconsistent pending requests with %s settlement",
        async (settlementStatus) => {
            const r = await pendingRequest();
            r.settlementStatus = settlementStatus;
            await r.save();
            await advisorAgent.post(`/api/extra-hours/${r._id}/withdraw`).expect(409);
        },
    );
    it("blocks financial records and unauthorized actors", async () => {
        const r = await pendingRequest();
        await PaymentRecord.create({
            student: studentId,
            request: r._id,
            method: "Paymob",
            status: "Pending",
            amountCents: 240000,
            reference: `WITHDRAW-${r._id}`,
        });
        await advisorAgent.post(`/api/extra-hours/${r._id}/withdraw`).expect(409);
        await request(app).post(`/api/extra-hours/${r._id}/withdraw`).expect(401);
        const password = await hashSecret(PASSWORD);
        for (const role of ["Coordinator", "Administrator", "Advisor"] as const) {
            const user = await User.create({
                fullName: role,
                role,
                email: `withdraw-${role}@guc.edu.eg`,
                password,
            });
            const agent = request.agent(app);
            await agent
                .post("/api/auth/login")
                .send({ email: user.email, password: PASSWORD })
                .expect(200);
            await agent
                .post(`/api/extra-hours/${r._id}/withdraw`)
                .expect(403);
        }
        await advisorAgent.post("/api/extra-hours/invalid/withdraw").expect(400);
    });
    it("does not overwrite a concurrent Coordinator approval", async () => {
        const r = await pendingRequest();
        const staff = request.agent(app);
        await staff
            .post("/api/auth/login")
            .send({ email: "withdraw-Coordinator@guc.edu.eg", password: PASSWORD })
            .expect(200);
        const results = await Promise.all([
            advisorAgent.post(`/api/extra-hours/${r._id}/withdraw`),
            staff
                .patch(`/api/extra-hours/${r._id}/decision`)
                .send({ decision: "Approved", responseNote: "Reviewed" }),
        ]);
        expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
        const saved = await ExtraHoursRequest.findById(r._id);
        expect(["Approved", "Withdrawn"]).toContain(saved?.status);

        // Req 117: the student is told about a decision, and only when one was made.
        const decisions = await Notification.find({
            userId: r.student,
            dedupeKey: `extra-hours-decision:${r._id}:${r.student}`,
        });
        expect(decisions).toHaveLength(saved?.status === "Approved" ? 1 : 0);
    });

    it("searches requests by student ID (Req 85) and by student name", async () => {
        const staff = request.agent(app);
        await staff
            .post("/api/auth/login")
            .send({ email: "withdraw-Coordinator@guc.edu.eg", password: PASSWORD })
            .expect(200);
        const studentsOf = async (search: string) => {
            const res = await staff
                .get(`/api/extra-hours?studentId=${encodeURIComponent(search)}`)
                .expect(200);
            const rows = (res.body.requests ?? res.body) as { student: { _id: string } }[];
            return rows.map((row) => String(row.student._id));
        };

        const byId = await studentsOf("65-12345");
        expect(byId.length).toBeGreaterThan(0);
        expect(new Set(byId)).toEqual(new Set([String(studentId)]));

        // Part of the name, in any case
        expect(new Set(await studentsOf("hours stud"))).toEqual(new Set([String(studentId)]));
        expect(await studentsOf("Nobody By This Name")).toEqual([]);
    });
});
