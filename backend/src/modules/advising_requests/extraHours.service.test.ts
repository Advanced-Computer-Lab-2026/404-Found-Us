import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { quoteExtraHours } from "./extraHours.service.js";

function context(selectedHours = 28) {
    return {
        student: { student: { currentSemester: 5 } },
        draft: { bachelorProject: null },
        selectedHours,
        allowance: 30,
        graduatingWithinYear: false,
        repeated: new Set<string>(),
        courses: [
            { _id: "new", creditHours: 4 },
            { _id: "failed", creditHours: 3 },
        ],
    } as unknown as Parameters<typeof quoteExtraHours>[0];
}

describe("extra-hours quotes from a draft", () => {
    it("uses remaining allowance before charging for the excess", () => {
        expect(quoteExtraHours(context(), ["new"])).toMatchObject({
            totalHours: 2,
            totalCost: 1600,
            totalAfterRequest: 32,
            lines: [{ course: "new", hours: 2, pricePerHour: 800 }],
        });
    });
    it("prices repeated-course excess at EGP 1000 per hour", () => {
        const input = context(30);
        input.repeated.add("failed");
        expect(quoteExtraHours(input, ["failed"])).toMatchObject({
            totalHours: 3,
            totalCost: 3000,
        });
    });
    it("rejects already selected or ineligible courses", () => {
        expect(() => quoteExtraHours(context(), ["already-selected"])).toThrow(
            "already in the draft",
        );
    });
    it("rejects duplicate courses", () => {
        expect(() => quoteExtraHours(context(), ["new", "new"])).toThrow("distinct courses");
    });
    it("enforces the combined limit rather than checking each course alone", () => {
        expect(() => quoteExtraHours(context(), ["new", "failed"])).toThrow("34");
    });
    it("enforces allowance plus three for non-graduating students", () => {
        expect(() => quoteExtraHours(context(30), ["new"])).toThrow("at most 3");
    });
    it("requires failed and unattended bachelor core courses before approval", () => {
        const input = context(24);
        input.draft.bachelorProject = {
            course: new mongoose.Types.ObjectId(),
            courseCode: "BACH",
            courseName: "Bachelor Project",
            creditHours: 24,
            season: "Winter",
            addedBy: new mongoose.Types.ObjectId(),
            addedAt: new Date(),
        };
        input.draft.mandatoryCourses = [];
        input.draft.additionalCourses = [];
        input.courses = [
            {
                _id: "failed",
                courseCode: "FAILED201",
                courseName: "Failed Core Course",
                creditHours: 3,
                category: "core",
                status: "Failed",
            },
            {
                _id: "unattended",
                courseCode: "UNATTENDED201",
                courseName: "Unattended Core Course",
                creditHours: 3,
                category: "core",
                status: "Unattended",
            },
            {
                _id: "new",
                courseCode: "NEW201",
                courseName: "New Core Course",
                creditHours: 3,
                category: "core",
                status: "New",
            },
        ];
        input.categories = new Map([
            ["FAILED201", "core"],
            ["UNATTENDED201", "core"],
            ["NEW201", "core"],
        ]);
        input.repeated.add("failed");
        expect(() => quoteExtraHours(input, ["failed", "new"])).toThrow(
            "Select all failed or unattended core courses",
        );
        expect(quoteExtraHours(input, ["failed", "unattended"])).toMatchObject({
            totalHours: 6,
        });
    });
});
