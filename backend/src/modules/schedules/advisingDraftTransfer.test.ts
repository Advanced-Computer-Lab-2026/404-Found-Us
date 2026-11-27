import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { DUMMY_BACHELOR_PROJECT } from "../advising_schedule/bachelorRules.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { StudentSchedule } from "./StudentSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";

describe("course selection through student review", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorAgent: ReturnType<typeof request.agent>;
    let studentAgent: ReturnType<typeof request.agent>;
    let termId: string;
    let studentId: string;
    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret("Password123!");
        const advisor = await User.create({
            email: "transfer.advisor@guc.edu.eg",
            password,
            fullName: "Transfer Advisor",
            role: "Advisor",
        });
        const student = await User.create({
            email: "transfer.student@student.guc.edu.eg",
            password,
            fullName: "Transfer Student",
            role: "Advising Student",
            student: {
                studentId: "61-80001",
                studentType: "Advising",
                major: "CS",
                currentSemester: 7,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                workflow: { status: "Draft" },
            },
        });
        studentId = String(student._id);
        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });
        termId = String(term._id);
        const courses = await Course.create(
            ["A", "B"].map((suffix) => ({
                courseCode: `TRANSFER-${suffix}`,
                courseName: `Transfer ${suffix}`,
                creditHours: 6,
                lectureHours: 2,
                tutorialHours: 0,
                labHours: 0,
                courseType: "core" as const,
                faculty: "CSEN",
                recommendedSemester: 7,
                offeringSeason: "Winter" as const,
                prerequisites: [],
            })),
        );
        for (const [index, course] of courses.entries()) {
            await CourseOffering.create({
                course: course._id,
                term: term._id,
                isPublished: true,
                eligibleGroups: [["CS", 7]],
                slots: [
                    {
                        type: "Lecture",
                        groupNumber: "1",
                        day: "Sunday",
                        startTime: index === 0 ? "08:15" : "10:00",
                        endTime: index === 0 ? "09:45" : "11:30",
                        room: "C1",
                        maxCapacity: 20,
                        assignedCount: 0,
                    },
                ],
            });
        }
        await AdvisingSchedule.create({
            studentId: student._id,
            termId: term._id,
            createdBy: advisor._id,
            status: "draft",
            additionalCourses: courses.map((c) => ({
                course: c._id,
                courseCode: c.courseCode,
                courseName: c.courseName,
                creditHours: c.creditHours,
                addedBy: advisor._id,
                addedAt: new Date(),
            })),
        });
        advisorAgent = request.agent(app);
        studentAgent = request.agent(app);
        await advisorAgent
            .post("/api/auth/login")
            .send({ email: advisor.email, password: "Password123!" })
            .expect(200);
        await studentAgent
            .post("/api/auth/login")
            .send({ email: student.email, password: "Password123!" })
            .expect(200);
    });
    afterAll(async () => {
        if (replSet) await stopTestServer(replSet);
    });

    it("saves an explicit course selection and rejects stale or unauthorized saves", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        const ids = draft!.additionalCourses.map((course) => course.course.toString());
        const payload = {
            termId,
            expectedUpdatedAt: draft!.updatedAt.toISOString(),
            mandatoryCourseIds: [],
            additionalCourseIds: [ids[0]],
        };
        await studentAgent.post("/api/advising-schedules/61-80001/draft-courses").send(payload).expect(403);
        const saved = await advisorAgent.post("/api/advising-schedules/61-80001/draft-courses").send(payload).expect(200);
        expect(saved.body.schedule.additionalCourses).toHaveLength(1);
        expect(saved.body.creditSummary.selectedHours).toBe(6);
        expect((await AdvisingSchedule.findOne({ studentId, termId }))!.additionalCourses).toHaveLength(1);
        await advisorAgent.post("/api/advising-schedules/61-80001/draft-courses").send(payload).expect(409);
        await advisorAgent.post("/api/advising-schedules/61-80001/draft-courses").send({ ...payload, expectedUpdatedAt: saved.body.schedule.updatedAt, additionalCourseIds: ids }).expect(200);
    });

    it("loads the selected courses into the slot editor and preserves existing choices", async () => {
        const response = await advisorAgent
            .post("/api/schedules/students/61-80001/from-course-draft")
            .send({ termId });
        expect(response.status).toBe(200);
        expect(response.body.meetings).toHaveLength(2);
        const stored = await StudentSchedule.findOne({ studentId, termId });
        expect(stored?.registeredCourses.map((c) => c.courseCode)).toEqual([
            "TRANSFER-A",
            "TRANSFER-B",
        ]);
        expect(stored?.requiredSessions).toHaveLength(2);
        await advisorAgent
            .post("/api/schedules/students/61-80001/from-course-draft")
            .send({ termId })
            .expect(200);
        expect(await StudentSchedule.countDocuments({ studentId, termId })).toBe(1);
    });
    it("transfers a dummy bachelor project without a catalogue course", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        const weekly = await StudentSchedule.findOne({ studentId, termId });
        expect(draft).not.toBeNull();
        const originalDraft = draft!.toObject();
        const originalWeekly = weekly?.toObject();
        const requiredCourses = await Course.create(
            ["AS 102", "SM 101", "CPS 402", "RPW 401"].map((courseCode) => ({
                courseCode,
                courseName: courseCode,
                creditHours: 3,
                lectureHours: 2,
                tutorialHours: 0,
                labHours: 0,
                courseType: "core" as const,
                faculty: "Common",
                recommendedSemester: 1,
                offeringSeason: "Winter" as const,
                prerequisites: [],
            })),
        );

        try {
            await AcademicRecord.create(
                requiredCourses.map((course) => ({
                    student: studentId,
                    course: course._id,
                    term: termId,
                    status: "completed" as const,
                })),
            );
            draft!.mandatoryCourses = [];
            draft!.additionalCourses = [];
            draft!.bachelorProject = {
                ...DUMMY_BACHELOR_PROJECT,
                season: "Winter",
                addedBy: draft!.createdBy,
                addedAt: new Date(),
            };
            await draft!.save();

            const response = await advisorAgent
                .post("/api/schedules/students/61-80001/from-course-draft")
                .send({ termId })
                .expect(200);
            expect(response.body.bachelorProjects).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        courseCode: "BACH",
                        courseName: "Bachelor Project",
                    }),
                ]),
            );
            expect(
                (await StudentSchedule.findOne({ studentId, termId }))?.registeredCourses,
            ).toEqual([
                { courseCode: "BACH", courseName: "Bachelor Project", creditHours: 0 },
            ]);
            expect(response.body.requiredSessions).toEqual([]);
            expect(response.body.meetings).toEqual([]);
        } finally {
            await AcademicRecord.deleteMany({
                student: studentId,
                course: { $in: requiredCourses.map((course) => course._id) },
            });
            await Course.deleteMany({ _id: { $in: requiredCourses.map((course) => course._id) } });
            draft!.mandatoryCourses = originalDraft.mandatoryCourses;
            draft!.additionalCourses = originalDraft.additionalCourses;
            draft!.bachelorProject = originalDraft.bachelorProject;
            await draft!.save();
            if (originalWeekly) {
                const updatedWeekly = await StudentSchedule.findOne({ studentId, termId });
                updatedWeekly!.set(originalWeekly);
                await updatedWeekly!.save();
            } else {
                await StudentSchedule.deleteOne({ studentId, termId });
            }
        }
    });
    it("rejects a different term and student attempts to use the staff action", async () => {
        await advisorAgent
            .post("/api/schedules/students/61-80001/from-course-draft")
            .send({ termId: "000000000000000000000000" })
            .expect(409);
        await studentAgent
            .post("/api/schedules/students/61-80001/from-course-draft")
            .send({ termId })
            .expect(403);
    });
    it("blocks release when a meeting is not a published slot", async () => {
        await StudentSchedule.updateOne(
            { studentId, termId },
            { $set: { "meetings.0.location": "Invalid room" } },
        );
        try {
            const response = await advisorAgent.patch(
                "/api/schedules/students/61-80001/ready-for-review",
            );
            expect(response.status).toBe(409);
            expect(response.body.error).toContain("published offering");
        } finally {
            await StudentSchedule.updateOne(
                { studentId, termId },
                { $set: { "meetings.0.location": "C1" } },
            );
        }
    });
    it("blocks release while an extra-hours request is unresolved", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        const extra = await ExtraHoursRequest.create({
            student: studentId,
            term: termId,
            advisor: draft!.createdBy,
            courses: [
                {
                    course: draft!.additionalCourses[0]!.course,
                    hours: 1,
                    isRepeated: false,
                    pricePerHour: 800,
                    subtotal: 800,
                },
            ],
            totalHours: 1,
            totalCost: 800,
            eligibilityChecks: {
                allowance: 28,
                totalAfterRequest: 29,
                passed: true,
                graduatingWithinYear: false,
            },
        });
        try {
            for (const settlementStatus of [
                undefined,
                "Awaiting Payment Choice",
                "Pending",
                "Failed",
                "Cancelled",
            ]) {
                extra.status = settlementStatus ? "Approved" : "Pending";
                extra.settlementStatus = settlementStatus;
                await extra.save();
                const blocked = await advisorAgent
                    .post("/api/schedules/students/61-80001/from-course-draft")
                    .send({ termId });
                expect(blocked.status).toBe(409);
                expect(blocked.body.error).toContain("extra-hours request");
            }
            const response = await advisorAgent.patch(
                "/api/schedules/students/61-80001/ready-for-review",
            );
            expect(response.status).toBe(409);
            expect(response.body.error).toContain("extra-hours request");
            for (const status of ["Rejected", "Cancelled"] as const) {
                extra.status = status;
                await extra.save();
                await advisorAgent
                    .post("/api/schedules/students/61-80001/from-course-draft")
                    .send({ termId })
                    .expect(200);
            }
        } finally {
            await ExtraHoursRequest.deleteOne({ _id: extra._id });
        }
    });
    it("keeps both records aligned through review, revision, and student acceptance", async () => {
        const ready = await advisorAgent.patch("/api/schedules/students/61-80001/ready-for-review");
        expect(ready.status).toBe(200);
        expect((await AdvisingSchedule.findOne({ studentId, termId }))?.status).toBe(
            "ready_for_review",
        );
        await studentAgent
            .post("/api/schedules/me/change-request")
            .send({ comment: "Please review my slots" })
            .expect(200);
        expect((await AdvisingSchedule.findOne({ studentId, termId }))?.status).toBe("draft");
        await advisorAgent.patch("/api/schedules/students/61-80001/ready-for-review").expect(200);
        await studentAgent.post("/api/schedules/me/accept").expect(200);
        expect((await AdvisingSchedule.findOne({ studentId, termId }))?.status).toBe("processed");
        await advisorAgent
            .post("/api/schedules/students/61-80001/from-course-draft")
            .send({ termId })
            .expect(409);
    });
});
