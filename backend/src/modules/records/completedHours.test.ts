import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord, type RecordStatus } from "./AcademicRecord.js";
import {
    completedHoursFor,
    completedHoursOf,
    refreshedCompletedHours,
    saveCompletedHours,
} from "./completedHours.js";
import { User } from "../users/User.js";

describe("Completed credit hours (Req 54)", () => {
    let replSet: MongoMemoryReplSet;
    const student = new mongoose.Types.ObjectId();
    const other = new mongoose.Types.ObjectId();

    beforeAll(async () => {
        ({ replSet } = await startTestServer());
        const term = (name: string, season: "Winter" | "Spring") =>
            AcademicTerm.create({ name, academicYear: "2024/2025", season, isActive: false });
        const terms = [await term("Winter 2024", "Winter"), await term("Spring 2025", "Spring")];
        const course = (courseCode: string, creditHours: number) =>
            Course.create({
                courseCode,
                courseName: courseCode,
                creditHours,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 1,
                offeringSeason: "Winter",
                prerequisites: [],
            });
        const [a, b, c, d, e] = await Promise.all([
            course("HRS 1", 6),
            course("HRS 2", 4),
            course("HRS 3", 2),
            course("HRS 4", 8),
            course("HRS 5", 3),
        ]);
        const record = (
            who: mongoose.Types.ObjectId,
            courseId: mongoose.Types.ObjectId,
            status: RecordStatus,
            term = terms[0]!,
        ) => ({
            student: who,
            course: courseId,
            term: term._id,
            status,
        });
        await AcademicRecord.create([
            record(student, a._id, "completed"),
            // Failed first, completed later: counted once.
            record(student, b._id, "failed"),
            record(student, b._id, "completed", terms[1]),
            // A course completed in two terms is still one course.
            record(student, e._id, "completed"),
            record(student, e._id, "completed", terms[1]),
            record(student, c._id, "current"),
            record(student, d._id, "unattended"),
            record(other, d._id, "completed"),
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("adds the credit hours of each completed course once", async () => {
        expect(await completedHoursFor(student)).toBe(6 + 4 + 3);
    });

    it("works out several students at once, and 0 without records", async () => {
        const nobody = new mongoose.Types.ObjectId();
        const hours = await completedHoursOf([student, other, nobody]);
        expect(Object.fromEntries(hours)).toEqual({
            [student.toString()]: 13,
            [other.toString()]: 8,
            [nobody.toString()]: 0,
        });
    });

    it("saves the calculated hours on each student, where the pages read them", async () => {
        const saved = await User.create({
            fullName: "Hours Student",
            email: "hours.student@student.guc.edu.eg",
            password: "x".repeat(60),
            role: "Normal Student",
            student: {
                studentId: "64-77777",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                completedHours: 0,
                workflow: { status: "Schedule Assigned" },
            },
        });
        await AcademicRecord.updateMany({ student }, { $set: { student: saved._id } });

        expect(await saveCompletedHours()).toBe(1);
        expect((await User.findById(saved._id))!.student!.completedHours).toBe(13);
        // Already right: nothing to write.
        expect(await saveCompletedHours()).toBe(0);
    });

    it("refreshes one student's saved hours when they are read", async () => {
        const saved = await User.findOne({ email: "hours.student@student.guc.edu.eg" });
        await User.updateOne({ _id: saved!._id }, { $set: { "student.completedHours": 99 } });
        expect(await refreshedCompletedHours(saved!._id)).toBe(13);
        expect((await User.findById(saved!._id))!.student!.completedHours).toBe(13);
    });
});
