import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { Course } from "./Course.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Course Catalogue Routes", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // Administrator user
        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "Admin User",
            role: "Administrator",
        });

        // Student user (non-admin)
        await User.create({
            email: "student@student.guc.edu.eg",
            password,
            fullName: "Regular Student",
            role: "Normal Student",
            student: {
                studentId: "64-12345",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function loginAsAdmin() {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({
            email: "admin@guc.edu.eg",
            password: PASSWORD,
        });
        return agent;
    }

    async function loginAsStudent() {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({
            email: "student@student.guc.edu.eg",
            password: PASSWORD,
        });
        return agent;
    }

    describe("1. Administrator create a course in the course catalogue", () => {
        it("allows an administrator to create a new course", async () => {
            const adminAgent = await loginAsAdmin();

            const coursePayload = {
                courseCode: "CSEN 704",
                courseName: "Advanced Computer Lab",
                creditHours: 4,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 7,
                offeringSeason: "Winter",
                prerequisites: ["CSEN 601", "CSEN 602"],
            };

            const res = await adminAgent.post("/api/courses").send(coursePayload);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty("_id");
            expect(res.body.courseCode).toBe("CSEN 704");
            expect(res.body.courseName).toBe("Advanced Computer Lab");
            expect(res.body.creditHours).toBe(4);
            expect(res.body.courseType).toBe("core");
            expect(res.body.faculty).toBe("MET");
            expect(res.body.recommendedSemester).toBe(7);
            expect(res.body.offeringSeason).toBe("Winter");
            expect(res.body.prerequisites).toEqual(["CSEN 601", "CSEN 602"]);
        });

        it("prevents creating a course with a duplicate courseCode", async () => {
            const adminAgent = await loginAsAdmin();

            const duplicatePayload = {
                courseCode: "CSEN 704",
                courseName: "Duplicate Code Course",
                creditHours: 3,
                courseType: "elective",
                faculty: "MET",
                recommendedSemester: 8,
                offeringSeason: "Spring",
                prerequisites: [],
            };

            const res = await adminAgent.post("/api/courses").send(duplicatePayload);

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("already exists");
        });

        it("rejects invalid course creation payloads", async () => {
            const adminAgent = await loginAsAdmin();

            const invalidPayload = {
                courseCode: "CSEN 999",
                courseName: "",
                creditHours: -1,
                courseType: "invalid-type",
                faculty: "",
                recommendedSemester: 15,
                offeringSeason: "Autumn",
            };

            const res = await adminAgent.post("/api/courses").send(invalidPayload);

            expect(res.status).toBe(400);
            expect(res.body).toHaveProperty("error");
        });

        it("forbids non-administrators from creating courses", async () => {
            const studentAgent = await loginAsStudent();

            const coursePayload = {
                courseCode: "DMET 706",
                courseName: "Digital Media Engineering",
                creditHours: 4,
                courseType: "elective",
                faculty: "MET",
                recommendedSemester: 7,
                offeringSeason: "Spring",
                prerequisites: [],
            };

            const res = await studentAgent.post("/api/courses").send(coursePayload);

            expect(res.status).toBe(403);
        });

        it("rejects unauthenticated requests", async () => {
            const res = await request(app).post("/api/courses").send({
                courseCode: "DMET 706",
                courseName: "Digital Media Engineering",
                creditHours: 4,
                courseType: "elective",
                faculty: "MET",
                recommendedSemester: 7,
                offeringSeason: "Spring",
            });

            expect(res.status).toBe(401);
        });
    });

    describe("2. Administrator view the course catalogue and details", () => {
        beforeAll(async () => {
            // Seed a few courses for querying and filtering
            await Course.create([
                {
                    courseCode: "DMET 706",
                    courseName: "Digital Media Project",
                    creditHours: 3,
                    courseType: "project",
                    faculty: "MET",
                    recommendedSemester: 7,
                    offeringSeason: "Spring",
                    prerequisites: ["DMET 502"],
                },
                {
                    courseCode: "HUMA 101",
                    courseName: "Introduction to Humanities",
                    creditHours: 2,
                    courseType: "huma",
                    faculty: "General",
                    recommendedSemester: 1,
                    offeringSeason: "Winter",
                    prerequisites: [],
                },
                {
                    courseCode: "CSEN 901",
                    courseName: "Machine Learning Elective",
                    creditHours: 4,
                    courseType: "elective",
                    faculty: "MET",
                    recommendedSemester: 9,
                    offeringSeason: "Winter",
                    prerequisites: ["CSEN 704"],
                },
            ]);
        });

        it("lists all courses in the catalogue", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses");

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body.length).toBeGreaterThanOrEqual(4);
        });

        it("filters courses by faculty", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses?faculty=General");

            expect(res.status).toBe(200);
            expect(res.body.every((c: { faculty: string }) => c.faculty === "General")).toBe(true);
            expect(res.body.length).toBe(1);
            expect(res.body[0].courseCode).toBe("HUMA 101");
        });

        it("filters courses by courseType and offeringSeason", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses?courseType=elective&offeringSeason=Winter");

            expect(res.status).toBe(200);
            expect(res.body.length).toBe(1);
            expect(res.body[0].courseCode).toBe("CSEN 901");
        });

        it("searches courses by keyword in code or name", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses?search=Machine Learning");

            expect(res.status).toBe(200);
            expect(res.body.length).toBe(1);
            expect(res.body[0].courseCode).toBe("CSEN 901");
        });

        it("retrieves a single course by its ObjectId", async () => {
            const adminAgent = await loginAsAdmin();
            const existingCourse = await Course.findOne({ courseCode: "CSEN 704" });
            expect(existingCourse).not.toBeNull();

            const res = await adminAgent.get(`/api/courses/${existingCourse!._id}`);

            expect(res.status).toBe(200);
            expect(res.body.courseCode).toBe("CSEN 704");
            expect(res.body.courseName).toBe("Advanced Computer Lab");
        });

        it("retrieves a single course by its courseCode", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses/CSEN 704");

            expect(res.status).toBe(200);
            expect(res.body.courseCode).toBe("CSEN 704");
        });

        it("returns 404 for a non-existent course", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.get("/api/courses/NONEXISTENT");

            expect(res.status).toBe(404);
            expect(res.body.error).toBe("Course not found");
        });
    });

    describe("3. Administrator update a course in the course catalogue", () => {
        it("allows an administrator to update course details", async () => {
            const adminAgent = await loginAsAdmin();
            const course = await Course.findOne({ courseCode: "DMET 706" });
            expect(course).not.toBeNull();

            const updatePayload = {
                courseName: "Updated Digital Media Project",
                creditHours: 4,
                courseType: "project",
                faculty: "MET",
                recommendedSemester: 8,
                offeringSeason: "Spring",
                prerequisites: ["DMET 502", "DMET 601"],
            };

            const res = await adminAgent.put(`/api/courses/${course!._id}`).send(updatePayload);

            expect(res.status).toBe(200);
            expect(res.body.courseName).toBe("Updated Digital Media Project");
            expect(res.body.creditHours).toBe(4);
            expect(res.body.recommendedSemester).toBe(8);
            expect(res.body.prerequisites).toEqual(["DMET 502", "DMET 601"]);
        });

        it("rejects update if changing to an already existing courseCode", async () => {
            const adminAgent = await loginAsAdmin();
            const course = await Course.findOne({ courseCode: "DMET 706" });
            expect(course).not.toBeNull();

            // Try to set courseCode to CSEN 704 which already exists
            const res = await adminAgent.put(`/api/courses/${course!._id}`).send({
                courseCode: "CSEN 704",
            });

            expect(res.status).toBe(409);
            expect(res.body.error).toContain("already exists");
        });

        it("forbids non-administrators from updating a course", async () => {
            const studentAgent = await loginAsStudent();
            const course = await Course.findOne({ courseCode: "DMET 706" });
            expect(course).not.toBeNull();

            const res = await studentAgent.put(`/api/courses/${course!._id}`).send({
                creditHours: 5,
            });

            expect(res.status).toBe(403);
        });

        it("returns 404 when updating non-existent course", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.put("/api/courses/NONEXISTENT").send({
                creditHours: 4,
            });

            expect(res.status).toBe(404);
        });
    });

    describe("4. Administrator delete a course from the course catalogue", () => {
        it("allows an administrator to delete a course", async () => {
            const adminAgent = await loginAsAdmin();
            const course = await Course.findOne({ courseCode: "HUMA 101" });
            expect(course).not.toBeNull();

            const res = await adminAgent.delete(`/api/courses/${course!._id}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toContain("deleted");

            // Verify course is gone
            const getRes = await adminAgent.get(`/api/courses/${course!._id}`);
            expect(getRes.status).toBe(404);
        });

        it("forbids non-administrators from deleting a course", async () => {
            const studentAgent = await loginAsStudent();
            const course = await Course.findOne({ courseCode: "CSEN 901" });
            expect(course).not.toBeNull();

            const res = await studentAgent.delete(`/api/courses/${course!._id}`);

            expect(res.status).toBe(403);

            // Verify it was not deleted
            const stillExists = await Course.findById(course!._id);
            expect(stillExists).not.toBeNull();
        });

        it("returns 404 when deleting a non-existent course", async () => {
            const adminAgent = await loginAsAdmin();
            const res = await adminAgent.delete("/api/courses/NONEXISTENT");

            expect(res.status).toBe(404);
        });
    });
});

