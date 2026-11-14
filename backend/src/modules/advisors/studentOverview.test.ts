import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { studentOverview } from "./studentOverview.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";

describe("Requirement 59 student overview", () => {
    let db: MongoMemoryReplSet;
    beforeAll(async () => {
        ({ replSet: db } = await startTestServer());
    });
    afterAll(async () => {
        await stopTestServer(db);
    });
    it.each([
        [3, 34, 26],
        [4, 34, 26],
        [5, 30, 23],
        [6, 30, 23],
        [7, 28, 21],
        [8, 24, 18],
        [11, 24, 18],
    ])("calculates semester %i allowances", (semester, standard, probation) => {
        expect(calculateCreditAllowance(semester, 3.69).allowedHours).toBe(standard);
        expect(calculateCreditAllowance(semester, 3.7).allowedHours).toBe(probation);
    });
    it("uses academic records and actual workflow rather than stored display values", async () => {
        const student = await User.create({
            fullName: "Overview fixture",
            email: "overview@student.guc.edu.eg",
            password: "unused",
            role: "Advising Student",
            student: {
                studentId: "61-79001",
                studentType: "Advising",
                major: "CS",
                currentSemester: 7,
                gpa: 3.7,
                majorDeclared: true,
                isTransferStudent: true,
                advisingReasons: ["Stale reason"],
                workflow: { status: "Processed" },
            },
        });
        const term = await AcademicTerm.create({
            name: "Overview Winter",
            season: "Winter",
            academicYear: "2026/2027",
            isActive: true,
            isCurrent: true,
        });
        const courses = [];
        for (const code of [
            "AS 102",
            "SM 101",
            "CPS 402",
            "RPW 401",
            "CS-OV-1",
            "CS-OV-2",
            "CS-OV-3",
        ]) {
            const course = await Course.create({
                courseCode: code,
                courseName: code,
                creditHours: 3,
                courseType: "core",
                faculty: code.startsWith("CS-") ? "CSEN" : "Common",
                recommendedSemester: 4,
                offeringSeason: "Winter",
                prerequisites: [],
            });
            courses.push(course);
            await AcademicRecord.create({
                student: student._id,
                course: course._id,
                term: term._id,
                status: code.startsWith("CS-") ? "failed" : "completed",
            });
        }
        let view = await studentOverview(student);
        expect(view.workflowStatus).toBe("Not Started");
        expect(view.creditAllowance?.allowedHours).toBe(21);
        expect(view.advisingReasons).toEqual(
            expect.arrayContaining([
                "Probation",
                "Transfer student",
                "More than two failed courses in a season",
            ]),
        );
        expect(view.advisingReasons).not.toContain("Stale reason");
        expect(view.bachelorProjectEligibility.eligible).toBe(false);
        await AcademicRecord.updateOne(
            { student: student._id, course: courses[6]!._id },
            { $set: { status: "completed" } },
        );
        view = await studentOverview(student);
        expect(view.bachelorProjectEligibility.eligible).toBe(true);
        await AcademicRecord.updateOne(
            { student: student._id, course: courses[3]!._id },
            { $set: { status: "unattended" } },
        );
        view = await studentOverview(student);
        expect(view.bachelorProjectEligibility.eligible).toBe(false);
        expect(view.bachelorProjectEligibility.missingEnglishCourses).toContain("RPW 401");
        expect(view.advisingReasons).toContain("Unattended courses");
        await AdvisingSchedule.create({
            studentId: student._id,
            termId: term._id,
            createdBy: student._id,
            status: "draft",
        });
        expect((await studentOverview(student)).workflowStatus).toBe("Draft");
        const req = await ExtraHoursRequest.create({
            student: student._id,
            advisor: student._id,
            term: term._id,
            courses: [],
            totalHours: 3,
            totalCost: 2400,
            status: "Pending",
        });
        expect((await studentOverview(student)).workflowStatus).toBe("Pending Approval");
        req.status = "Approved";
        req.settlementStatus = "Pending";
        await req.save();
        expect((await studentOverview(student)).workflowStatus).toBe("Awaiting Payment Choice");
        req.status = "Cancelled";
        await req.save();
        expect((await studentOverview(student)).workflowStatus).toBe("Draft");
    });
});
