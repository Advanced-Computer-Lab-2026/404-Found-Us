import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "./User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Student Directory Route (Req 6)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // Create an Advisor
        const advisor = await User.create({
            email: "prof.advisor@guc.edu.eg",
            password,
            fullName: "Advisor Prof",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });

        // Create a Normal Student (Active)
        await User.create({
            email: "normal.stud@student.guc.edu.eg",
            password,
            fullName: "Normal Student Spec",
            role: "Normal Student",
            isActive: true,
            student: {
                studentId: "11-11111",
                studentType: "Normal",
                major: "CS",
                currentSemester: 2,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });

        // Create an Advising Student (Active, with Advisor)
        await User.create({
            email: "advising.stud@student.guc.edu.eg",
            password,
            fullName: "Advising Student Spec",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: "22-22222",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 5,
                academicStanding: "Probation",
                assignedAdvisorId: advisor._id,
                workflow: {
                    status: "Draft",
                    blockingStep: "Advisor Review",
                    updatedAt: new Date()
                },
            },
        });

        // Create an Inactive Student (Should still be in directory)
        await User.create({
            email: "inactive.stud@student.guc.edu.eg",
            password,
            fullName: "Inactive Student Spec",
            role: "Normal Student",
            isActive: false,
            student: {
                studentId: "33-33333",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Swap Completed" },
            },
        });

        // Create a Coordinator
        await User.create({
            email: "coord.user@guc.edu.eg",
            password,
            fullName: "Coordinator Spec",
            role: "Coordinator",
        });

        // Create an Administrator
        await User.create({
            email: "admin.user@guc.edu.eg",
            password,
            fullName: "Admin Spec",
            role: "Administrator",
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("returns 401 when not logged in", async () => {
        const res = await request(app).get("/api/users/students");
        expect(res.status).toBe(401);
        expect(res.body.error).toBe("Not authenticated");
    });

    it("returns 403 when user is an Advisor", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "prof.advisor@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students");
        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("returns 403 when user is a Student", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "normal.stud@student.guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students");
        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("returns 200 and all students for Coordinator", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "coord.user@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students");
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(3); // Normal, Advising, and Inactive students
    });

    it("returns 200 and all students for Administrator", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students");
        expect(res.status).toBe(200);
        expect(res.body.length).toBe(3);
    });

    it("returns correct fields and populated advisor", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "coord.user@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students");
        const advisingStudent = res.body.find((s: any) => s.studentId === "22-22222");
        const normalStudent = res.body.find((s: any) => s.studentId === "11-11111");

        // Verify Advising Student
        expect(advisingStudent).toBeDefined();
        expect(advisingStudent.studentType).toBe("Advising");
        expect(advisingStudent.major).toBe("DMET");
        expect(advisingStudent.workflowStatus).toBe("Draft");
        expect(advisingStudent.blockingStep).toBe("Advisor Review");
        expect(advisingStudent.assignedAdvisor).toBeDefined();
        expect(advisingStudent.assignedAdvisor.fullName).toBe("Advisor Prof");

        // Verify Normal Student
        expect(normalStudent).toBeDefined();
        expect(normalStudent.studentType).toBe("Normal");
        expect(normalStudent.assignedAdvisor).toBeNull();
    });
 it("returns correct fields and populated advisor", async () => {
          const agent = request.agent(app);
          await agent
              .post("/api/auth/login")
              .send({ email: "coord.user@guc.edu.eg", password: PASSWORD });

          const res = await agent.get("/api/users/students");
          const advisingStudent = res.body.find((s: any) => s.studentId === "22-22222");
          const normalStudent = res.body.find((s: any) => s.studentId === "11-11111");

          // Verify Advising Student
          expect(advisingStudent).toBeDefined();
          expect(advisingStudent.studentType).toBe("Advising");
          expect(advisingStudent.major).toBe("DMET");
          expect(advisingStudent.workflowStatus).toBe("Draft");
          expect(advisingStudent.blockingStep).toBe("Advisor Review");
          expect(advisingStudent.assignedAdvisor).toBeDefined();
          expect(advisingStudent.assignedAdvisor.fullName).toBe("Advisor Prof");

          // Verify Normal Student
          expect(normalStudent).toBeDefined();
          expect(normalStudent.studentType).toBe("Normal");
          expect(normalStudent.assignedAdvisor).toBeNull();
      });

      it("filters by student type", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?studentType=Advising");
          expect(res.status).toBe(200);
          expect(res.body.every((s: any) => s.studentType === "Advising")).toBe(true);
      });

      it("filters by major", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?major=DMET");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
          expect(res.body[0].major).toBe("DMET");
      });

      it("filters by current semester", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?currentSemester=5");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
          expect(res.body[0].currentSemester).toBe(5);
      });

      it("filters by academic standing", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?academicStanding=Probation");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
          expect(res.body[0].studentType).toBe("Advising");
      });

      it("filters by workflow status", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?workflowStatus=Draft");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
      });

      it("filters by blocking step", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?blockingStep=Advisor Review");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
      });

      it("filters by account status (inactive)", async () => {
          const agent = request.agent(app);
          await agent.post("/api/auth/login").send({ email: "coord.user@guc.edu.eg",
  password: PASSWORD });
          const res = await agent.get("/api/users/students?accountStatus=inactive");
          expect(res.status).toBe(200);
          expect(res.body.length).toBe(1);
          expect(res.body[0].email).toBe("inactive.stud@student.guc.edu.eg");
      });
  
    it("searches what was typed as text, so special characters do not fail (Req 7)", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });
        const res = await agent.get(`/api/users/students?search=${encodeURIComponent("(+")}`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("lists the blocking steps students have, for the filter (Req 8)", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });
        const res = await agent.get("/api/users/students/blocking-steps");
        expect(res.status).toBe(200);
        expect(res.body).toContain("Advisor Review");
        expect(res.body).not.toContain("");
    });

    it("returns no students, not an error, for an unknown advisor ID", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });
        const res = await agent.get("/api/users/students?assignedAdvisor=not-an-id");
        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("lists every user with the student ID of each student (Req 10)", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });
        const res = await agent.get("/api/users");
        expect(res.status).toBe(200);
        const students = res.body.filter((u: { role: string }) => u.role.endsWith("Student"));
        expect(students.length).toBeGreaterThan(0);
        for (const student of students) expect(student.studentId).toMatch(/\S/);
        const admin = res.body.find((u: { role: string }) => u.role === "Administrator");
        expect(admin.studentId).toBeNull();
    });
});
