
import { describe, expect, it } from "vitest";
import {
    getStandardAllowance,
    isProbationStudent,
    checkExtraHours,
    priceLine,
} from "./extraHours.helpers.js";

describe("Req83 - Extra Hours Helpers", () => {
    describe("getStandardAllowance", () => {
        it("returns 34 hours for semesters 3 and 4", () => {
            expect(getStandardAllowance(3)).toBe(34);
            expect(getStandardAllowance(4)).toBe(34);
        });

        it("returns 30 hours for semesters 5 and 6", () => {
            expect(getStandardAllowance(5)).toBe(30);
            expect(getStandardAllowance(6)).toBe(30);
        });

        it("returns 28 hours for semester 7", () => {
            expect(getStandardAllowance(7)).toBe(28);
        });

        it("returns 24 hours for semesters 8 to 10", () => {
            expect(getStandardAllowance(8)).toBe(24);
            expect(getStandardAllowance(10)).toBe(24);
        });
    });

    describe("isProbationStudent", () => {
        it("identifies a student with GPA 3.7 or higher as probation", () => {
            expect(isProbationStudent(3.7)).toBe(true);
            expect(isProbationStudent(4.0)).toBe(true);
        });

        it("does not identify a student below GPA 3.7 as probation", () => {
            expect(isProbationStudent(3.6)).toBe(false);
        });
    });

    describe("checkExtraHours", () => {
        it("rejects probation students", () => {
            const result = checkExtraHours({
                semester: 5,
                isProbation: true,
                graduatingWithinYear: true,
                currentHours: 20,
                extraHours: 2,
            });

            expect(result.ok).toBe(false);
            expect(result.reason).toContain("Probation");
        });

        it("allows a non-graduating student to add up to 3 hours above the allowance", () => {
            const result = checkExtraHours({
                semester: 5,
                isProbation: false,
                graduatingWithinYear: false,
                currentHours: 30,
                extraHours: 3,
            });

            expect(result.ok).toBe(true);
            expect(result.total).toBe(33);
        });

        it("rejects a non-graduating student who exceeds the 3-hour limit", () => {
            const result = checkExtraHours({
                semester: 5,
                isProbation: false,
                graduatingWithinYear: false,
                currentHours: 30,
                extraHours: 4,
            });

            expect(result.ok).toBe(false);
        });

        it("allows a graduating student to reach 34 total hours", () => {
            const result = checkExtraHours({
                semester: 5,
                isProbation: false,
                graduatingWithinYear: true,
                currentHours: 30,
                extraHours: 4,
            });

            expect(result.ok).toBe(true);
            expect(result.total).toBe(34);
        });

        it("rejects a student exceeding 34 total hours", () => {
            const result = checkExtraHours({
                semester: 5,
                isProbation: false,
                graduatingWithinYear: true,
                currentHours: 30,
                extraHours: 5,
            });

            expect(result.ok).toBe(false);
        });
    });

    describe("priceLine", () => {
        it("charges EGP 800 per hour for a new course", () => {
            expect(priceLine(3, false)).toEqual({
                pricePerHour: 800,
                subtotal: 2400,
            });
        });

        it("charges EGP 1000 per hour for a repeated course", () => {
            expect(priceLine(3, true)).toEqual({
                pricePerHour: 1000,
                subtotal: 3000,
            });
        });
    });
});
