import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User } from "../users/User.js";
import { AcademicRecord, type RecordStanding } from "./AcademicRecord.js";
import { semesterIndex, sendProbationWarnings, stayedOnProbation } from "./probationWarning.js";

const sendWarning = vi.hoisted(() => vi.fn());
vi.mock("../../utils/mailer.js", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/mailer.js")>()),
    sendProbationWarningEmail: sendWarning,
}));

describe("Req 118: probation warning", () => {
    let replSet: MongoMemoryReplSet;
    const terms: Record<string, mongoose.Types.ObjectId> = {};
    let sequence = 0;

    beforeAll(async () => {
        ({ replSet } = await startTestServer());
        for (const [academicYear, season] of [
            ["2023/2024", "Winter"],
            ["2023/2024", "Spring"],
            ["2024/2025", "Winter"],
            ["2024/2025", "Spring"],
            ["2024/2025", "Summer"],
        ] as const) {
            const term = await AcademicTerm.create({
                name: `${season} ${academicYear}`,
                academicYear,
                season,
                isActive: false,
            });
            terms[`${season} ${academicYear}`] = term._id;
        }
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    beforeEach(() => {
        sendWarning.mockReset();
        sendWarning.mockResolvedValue(undefined);
    });

    /** An Advising Student whose finished semesters have the given standings, oldest first. */
    async function student(history: [keyof typeof terms, RecordStanding][]) {
        const number = ++sequence;
        const user = await User.create({
            email: `probation${number}@student.guc.edu.eg`,
            password: await hashSecret("Password123!"),
            fullName: `Probation Student ${number}`,
            role: "Advising Student",
            student: {
                studentId: `64-9${String(number).padStart(4, "0")}`,
                studentType: "Advising",
                major: "CS",
                currentSemester: 6,
                academicStanding: "Probation",
                workflow: { status: "Draft" },
            },
        });
        for (const [term, standing] of history) {
            // Two courses in the semester: both carry the semester's standing.
            for (let course = 0; course < 2; course++) {
                await AcademicRecord.create({
                    student: user._id,
                    course: new mongoose.Types.ObjectId(),
                    term: terms[term],
                    status: "completed",
                    grade: "C",
                    standing,
                });
            }
        }
        return user;
    }

    const warned = async (id: mongoose.Types.ObjectId) =>
        (await User.findById(id))?.student?.probationWarningSentAt;

    it("orders Winter and Spring terms into one run and ignores other terms", () => {
        expect(semesterIndex({ academicYear: "2024/2025", season: "Winter" })).toBe(4048);
        expect(semesterIndex({ academicYear: "2024/2025", season: "Spring" })).toBe(4049);
        expect(semesterIndex({ academicYear: "2025/2026", season: "Winter" })).toBe(4050);
        expect(semesterIndex({ academicYear: "2024/2025", season: "Summer" })).toBeNull();
        expect(semesterIndex({ season: "Winter" })).toBeNull();
    });

    it("needs the two latest semesters to be probation and back to back", () => {
        expect(stayedOnProbation([])).toBe(false);
        expect(stayedOnProbation([{ index: 1, standing: "probation" }])).toBe(false);
        expect(
            stayedOnProbation([
                { index: 1, standing: "probation" },
                { index: 2, standing: "probation" },
            ]),
        ).toBe(true);
        // A good semester in between, or a missing one, breaks the streak.
        expect(
            stayedOnProbation([
                { index: 1, standing: "probation" },
                { index: 2, standing: "good" },
                { index: 3, standing: "probation" },
            ]),
        ).toBe(false);
        expect(
            stayedOnProbation([
                { index: 1, standing: "probation" },
                { index: 3, standing: "probation" },
            ]),
        ).toBe(false);
        // Only the two latest count, however the older ones went.
        expect(
            stayedOnProbation([
                { index: 1, standing: "probation" },
                { index: 2, standing: "good" },
                { index: 3, standing: "good" },
            ]),
        ).toBe(false);
    });

    it("warns a student on probation for two consecutive semesters, once", async () => {
        const two = await student([
            ["Winter 2023/2024", "good"],
            ["Spring 2023/2024", "probation"],
            ["Winter 2024/2025", "probation"],
        ]);

        expect(await sendProbationWarnings()).toBe(1);
        expect(sendWarning).toHaveBeenCalledTimes(1);
        expect(sendWarning).toHaveBeenCalledWith({ to: two.email, fullName: two.fullName });
        expect(await warned(two._id)).toBeInstanceOf(Date);

        // Starting the server again does not send it a second time.
        expect(await sendProbationWarnings()).toBe(0);
        expect(sendWarning).toHaveBeenCalledTimes(1);
    });

    it("does not warn after one semester, a gap, or a good latest semester", async () => {
        const one = await student([
            ["Winter 2023/2024", "good"],
            ["Spring 2023/2024", "good"],
            ["Winter 2024/2025", "probation"],
        ]);
        const gap = await student([
            ["Winter 2023/2024", "probation"],
            ["Winter 2024/2025", "probation"],
        ]);
        const recovered = await student([
            ["Spring 2023/2024", "probation"],
            ["Winter 2024/2025", "probation"],
            ["Spring 2024/2025", "good"],
        ]);

        await sendProbationWarnings();

        for (const user of [one, gap, recovered]) {
            expect(sendWarning).not.toHaveBeenCalledWith(
                expect.objectContaining({ to: user.email }),
            );
            expect(await warned(user._id)).toBeUndefined();
        }
    });

    it("leaves records without a standing and summer terms out of it", async () => {
        const user = await student([
            ["Winter 2023/2024", "probation"],
            ["Spring 2023/2024", "probation"],
        ]);
        // A later Summer term and a record with no standing do not count as semesters.
        await AcademicRecord.create({
            student: user._id,
            course: new mongoose.Types.ObjectId(),
            term: terms["Summer 2024/2025"],
            status: "completed",
            grade: "B",
            standing: "good",
        });
        await AcademicRecord.create({
            student: user._id,
            course: new mongoose.Types.ObjectId(),
            term: terms["Winter 2024/2025"],
            status: "current",
        });

        await sendProbationWarnings();
        expect(sendWarning).toHaveBeenCalledWith(expect.objectContaining({ to: user.email }));
    });

    it("clears the mark when the student stops qualifying, so a later streak warns again", async () => {
        const user = await student([
            ["Winter 2023/2024", "probation"],
            ["Spring 2023/2024", "probation"],
        ]);
        await sendProbationWarnings();
        expect(await warned(user._id)).toBeInstanceOf(Date);

        // The student left probation.
        await AcademicRecord.create({
            student: user._id,
            course: new mongoose.Types.ObjectId(),
            term: terms["Winter 2024/2025"],
            status: "completed",
            grade: "A",
            standing: "good",
        });
        await sendProbationWarnings();
        expect(await warned(user._id)).toBeUndefined();
    });

    it("tries again next time when the email could not be sent", async () => {
        const user = await student([
            ["Winter 2023/2024", "probation"],
            ["Spring 2023/2024", "probation"],
        ]);
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        sendWarning.mockRejectedValueOnce(new Error("SMTP down"));

        expect(await sendProbationWarnings()).toBe(0);
        expect(await warned(user._id)).toBeUndefined();

        expect(await sendProbationWarnings()).toBe(1);
        expect(await warned(user._id)).toBeInstanceOf(Date);
        logged.mockRestore();
    });
});
