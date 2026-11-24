import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { hashSecret } from "../../utils/hash.js";
import { AdvisingSchedule } from "./AdvisingSchedule.js";

const PASSWORD = "Password123!";

describe("Saving a draft without a course that had a slot (Req 74)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let agent: ReturnType<typeof request.agent>;
    let studentRef: mongoose.Types.ObjectId;
    let advisorRef: mongoose.Types.ObjectId;
    let termId: mongoose.Types.ObjectId;
    let courseId: mongoose.Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const advisor = await User.create({
            email: "seat.advisor@guc.edu.eg",
            password,
            fullName: "Seat Advisor",
            role: "Advisor",
        });
        advisorRef = advisor._id;
        const student = await User.create({
            email: "seat.student@student.guc.edu.eg",
            password,
            fullName: "Seat Student",
            role: "Advising Student",
            student: {
                studentId: "64-55555",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                workflow: { status: "Draft" },
                gpa: 2.4,
            },
        });
        studentRef = student._id;
        termId = (
            await AcademicTerm.create({
                name: "Winter 2026",
                academicYear: "2026/2027",
                season: "Winter",
                isActive: true,
            })
        )._id;
        courseId = (
            await Course.create({
                courseCode: "SEAT501",
                courseName: "Seat Course",
                creditHours: 4,
                lectureHours: 2,
                tutorialHours: 2,
                labHours: 0,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 5,
                offeringSeason: "Winter",
            })
        )._id;
        agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "seat.advisor@guc.edu.eg", password: PASSWORD })
            .expect(200);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    beforeEach(async () => {
        await Promise.all([AdvisingSchedule.deleteMany({}), CourseOffering.deleteMany({})]);
    });

    const session = (type: "Lecture" | "Tutorial", assignedCount: number) => ({
        type,
        groupNumber: "1",
        day: "Sunday",
        startTime: type === "Lecture" ? "08:15" : "10:00",
        endTime: type === "Lecture" ? "09:45" : "11:30",
        room: "H1",
        maxCapacity: 30,
        assignedCount,
    });

    /** A draft holding both sessions of the course, with `taken` seats used in each. */
    async function draftWithSlots(taken: number) {
        const offering = await CourseOffering.create({
            course: courseId,
            term: termId,
            isPublished: true,
            eligibleGroups: [["CS", 5]],
            groups: [
                {
                    groupNumber: 1,
                    lectureSlots: [session("Lecture", taken)],
                    tutorials: [
                        { tutorialNumber: 1, tutorialSlots: [session("Tutorial", taken)], labSlots: [] },
                    ],
                },
            ],
        } as never);
        const draft = await AdvisingSchedule.create({
            studentId: studentRef,
            termId,
            createdBy: advisorRef,
            status: "draft",
            additionalCourses: [
                {
                    course: courseId,
                    courseCode: "SEAT501",
                    courseName: "Seat Course",
                    creditHours: 4,
                    addedBy: advisorRef,
                    addedAt: new Date(),
                },
            ],
            selectedSlots: offering.slots.map((slot) => ({
                course: courseId,
                offering: offering._id,
                slotId: slot.id,
            })),
        });
        return { offering, draft };
    }

    const save = (updatedAt: Date) =>
        agent.post("/api/advising-schedules/64-55555/draft-courses").send({
            termId: String(termId),
            expectedUpdatedAt: updatedAt.toISOString(),
            mandatoryCourseIds: [],
            additionalCourseIds: [],
        });

    it("gives every seat back and removes the course and its slots", async () => {
        const { offering, draft } = await draftWithSlots(5);

        await save(draft.updatedAt).expect(200);

        const seats = (await CourseOffering.findById(offering._id))!.slots;
        expect(seats.map((slot) => slot.assignedCount)).toEqual([4, 4]);
        const saved = await AdvisingSchedule.findById(draft._id);
        expect(saved?.additionalCourses).toHaveLength(0);
        expect(saved?.selectedSlots).toHaveLength(0);
    });

    it("changes nothing when a seat count is already wrong", async () => {
        const { offering, draft } = await draftWithSlots(5);
        // The tutorial's count lost the reservation; the lecture's is still right.
        const broken = (await CourseOffering.findById(offering._id))!;
        broken.slots[1]!.assignedCount = 0;
        await broken.save();

        const res = await save(draft.updatedAt).expect(409);
        expect(res.body.error).toMatch(/could not be released/);

        const seats = (await CourseOffering.findById(offering._id))!.slots;
        expect(seats.map((slot) => slot.assignedCount)).toEqual([5, 0]);
        const saved = await AdvisingSchedule.findById(draft._id);
        expect(saved?.additionalCourses).toHaveLength(1);
        expect(saved?.selectedSlots).toHaveLength(2);
    });
});
