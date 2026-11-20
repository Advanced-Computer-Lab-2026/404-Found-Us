import { describe, expect, it } from "vitest";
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
});
