import { describe, expect, it } from "vitest";
import {
    evaluatePlan,
    nextPlanningSlots,
    proposePlacements,
    type PlanCourse,
    type PlanTermSlot,
    type PlanningInput,
} from "./graduationPlanner.js";

function course(
    courseCode: string,
    overrides: Partial<PlanCourse> = {},
): PlanCourse {
    return {
        courseCode,
        courseName: `${courseCode} name`,
        creditHours: 4,
        courseType: "core",
        prerequisites: [],
        recommendedSemester: 9,
        offeringSeason: "Winter",
        failed: false,
        ...overrides,
    };
}

const SPRING: PlanTermSlot = {
    key: "Spring 2026/2027",
    season: "Spring",
    academicYear: "2026/2027",
    termId: null,
    offeredCodes: null,
    creditLimit: 12,
};
const SUMMER: PlanTermSlot = { ...SPRING, key: "Summer 2026/2027", season: "Summer" };
const WINTER: PlanTermSlot = {
    ...SPRING,
    key: "Winter 2027/2028",
    season: "Winter",
    academicYear: "2027/2028",
};

function input(remaining: PlanCourse[], overrides: Partial<PlanningInput> = {}): PlanningInput {
    return {
        remaining,
        satisfied: new Set(["DONE 100"]),
        catalogueCodes: new Set([...remaining.map((c) => c.courseCode), "DONE 100"]),
        terms: [SPRING, SUMMER, WINTER],
        ...overrides,
    };
}

describe("next planning terms", () => {
    it("follows Winter, Spring, Summer and rolls into the next academic year", () => {
        expect(nextPlanningSlots("Winter", "2026/2027")).toEqual([
            { season: "Spring", academicYear: "2026/2027" },
            { season: "Summer", academicYear: "2026/2027" },
            { season: "Winter", academicYear: "2027/2028" },
        ]);
        expect(nextPlanningSlots("Summer", "2026/2027")).toEqual([
            { season: "Winter", academicYear: "2027/2028" },
            { season: "Spring", academicYear: "2027/2028" },
            { season: "Summer", academicYear: "2027/2028" },
        ]);
    });
});

describe("proposed placements", () => {
    it("assigns every course it can, in a term that offers it", () => {
        const plan = evaluatePlan(
            input([course("W 1"), course("S 1", { offeringSeason: "Spring" })]),
            proposePlacements(input([course("W 1"), course("S 1", { offeringSeason: "Spring" })])),
        );

        expect(plan.complete).toBe(true);
        expect(plan.terms.map((t) => t.courses.map((c) => c.courseCode))).toEqual([
            ["S 1"],
            [],
            ["W 1"],
        ]);
    });

    it("puts a course strictly after its prerequisite", () => {
        const courses = [
            course("A", { offeringSeason: "Spring" }),
            course("B", { offeringSeason: "Spring", prerequisites: ["A"] }),
        ];
        const springAndSpring = input(courses, {
            terms: [SPRING, SUMMER, { ...SPRING, key: "Spring 2027/2028", academicYear: "2027/2028" }],
        });
        const plan = evaluatePlan(springAndSpring, proposePlacements(springAndSpring));

        expect(plan.terms[0]!.courses.map((c) => c.courseCode)).toEqual(["A"]);
        expect(plan.terms[2]!.courses.map((c) => c.courseCode)).toEqual(["B"]);
        expect(plan.violations).toEqual([]);
    });

    it("never goes over a term's credit-hour limit", () => {
        const courses = [course("W 1"), course("W 2"), course("W 3"), course("W 4")];
        const plan = evaluatePlan(input(courses), proposePlacements(input(courses)));

        expect(plan.terms[2]!.totalCredits).toBe(12);
        expect(plan.unassigned).toEqual([
            expect.objectContaining({
                reason: "No room left within the credit-hour limits.",
            }),
        ]);
        expect(plan.complete).toBe(false);
    });

    it("places courses that unlock longer chains first when space is short", () => {
        const courses = [
            course("ROOT", { offeringSeason: "Spring", creditHours: 12 }),
            course("OTHER", { offeringSeason: "Spring", creditHours: 12, recommendedSemester: 1 }),
            course("NEXT", { prerequisites: ["ROOT"] }),
        ];
        const plan = evaluatePlan(input(courses), proposePlacements(input(courses)));

        expect(plan.terms[0]!.courses.map((c) => c.courseCode)).toEqual(["ROOT"]);
        expect(plan.terms[2]!.courses.map((c) => c.courseCode)).toEqual(["NEXT"]);
    });

    it("uses a term's published offerings instead of the catalogue season", () => {
        const withOfferings = input([course("W 1"), course("SUM 1")], {
            terms: [SPRING, { ...SUMMER, offeredCodes: new Set(["SUM 1"]) }, WINTER],
        });
        const plan = evaluatePlan(withOfferings, proposePlacements(withOfferings));

        expect(plan.terms[1]!.offeringsSource).toBe("offerings");
        expect(plan.terms[1]!.courses.map((c) => c.courseCode)).toEqual(["SUM 1"]);
        expect(plan.unassigned).toEqual([]);
    });

    it("explains every course it cannot place", () => {
        const courses = [
            course("NEVER", { offeringSeason: "Summer" }),
            course("BAD PRE", { prerequisites: ["GHOST 999"] }),
            course("LATE", { offeringSeason: "Spring", prerequisites: ["W 1"] }),
            course("W 1"),
        ];
        // Summer has published offerings, and NEVER is not one of them.
        const summerWithout = input(courses, {
            terms: [SPRING, { ...SUMMER, offeredCodes: new Set(["OTHER"]) }, WINTER],
        });
        const plan = evaluatePlan(summerWithout, proposePlacements(summerWithout));
        const reasons = Object.fromEntries(plan.unassigned.map((c) => [c.courseCode, c.reason]));

        expect(reasons).toEqual({
            NEVER: "Not offered in Spring 2026/2027, Summer 2026/2027 or Winter 2027/2028.",
            "BAD PRE": "Its prerequisite GHOST 999 is not in the course catalogue.",
            LATE: "Needs W 1 first, which cannot be finished before Spring 2026/2027.",
        });
    });
});

describe("advisor edits", () => {
    const courses = [
        course("A", { offeringSeason: "Spring" }),
        course("B", { prerequisites: ["A"] }),
    ];

    it("reports a course in a term that does not offer it", () => {
        const plan = evaluatePlan(input(courses), new Map([
            ["A", "Winter 2027/2028"],
            ["B", null],
        ]));
        expect(plan.violations.map((v) => v.message)).toContain(
            "A is not offered in Winter 2027/2028.",
        );
    });

    it("reports a prerequisite in the same or a later term", () => {
        const sameTerm = input(courses, {
            terms: [{ ...SPRING, offeredCodes: new Set(["A", "B"]) }, SUMMER, WINTER],
        });
        const plan = evaluatePlan(sameTerm, new Map([
            ["A", "Spring 2026/2027"],
            ["B", "Spring 2026/2027"],
        ]));
        expect(plan.violations.map((v) => v.message)).toEqual([
            "B needs A in an earlier term.",
        ]);
    });

    it("reports a term over its limit, and unknown courses or terms", () => {
        const heavy = [course("X", { creditHours: 8 }), course("Y", { creditHours: 8 })];
        const plan = evaluatePlan(input(heavy), new Map([
            ["X", "Winter 2027/2028"],
            ["Y", "Winter 2027/2028"],
            ["NOPE", "Winter 2027/2028"],
            ["X2", "Fall 1999"],
        ] as [string, string][]));

        expect(plan.violations.map((v) => v.message)).toEqual(
            expect.arrayContaining([
                "Winter 2027/2028 has 16 credit hours, over its 12-hour limit.",
                "NOPE is not one of the student's remaining courses.",
                "Fall 1999 is not one of the next Winter, Spring or Summer terms.",
            ]),
        );
        expect(plan.complete).toBe(false);
    });
});

describe("plan shape for the UI", () => {
    it("always has Winter, Spring and Summer keys for every academic year", () => {
        const plan = evaluatePlan(input([]), new Map());
        expect(plan.academicYears).toEqual({
            "2026/2027": { Winter: [], Spring: [], Summer: [] },
            "2027/2028": { Winter: [], Spring: [], Summer: [] },
        });
        expect(plan.complete).toBe(true);
    });

    it("warns about heavy terms, chains, missing offerings and an exit-exam case", () => {
        const courses = [
            course("A", { offeringSeason: "Spring", creditHours: 12 }),
            course("B", { prerequisites: ["A"], creditHours: 12 }),
            course("FAILED", { offeringSeason: "Summer", failed: true }),
        ];
        const terms = [
            SPRING,
            { ...SUMMER, offeredCodes: new Set(["OTHER"]) },
            { ...WINTER, offeredCodes: new Set(["B"]) },
        ];
        const withChain = input(courses, { terms });
        const plan = evaluatePlan(withChain, proposePlacements(withChain), ["Extra note."]);

        expect(plan.ux_warnings).toEqual([
            "Extra note.",
            "Spring 2026/2027 has no published offerings yet, so courses follow their catalogue season.",
            "Spring term is at maximum credit capacity (12/12 credit hours).",
            "Winter term is at maximum credit capacity (12/12 credit hours).",
            "1 remaining course could not be assigned to the next Winter, Spring or Summer term.",
            "FAILED is the only failed course and cannot be placed. An exit-exam request could cover it.",
        ]);
    });

    it("calls out a prerequisite chain that forces a heavy term", () => {
        const courses = [
            course("A", { offeringSeason: "Spring", creditHours: 4 }),
            course("B", { prerequisites: ["A"], creditHours: 11 }),
        ];
        const terms = [SPRING, { ...SUMMER, offeredCodes: new Set(["B"]) }, WINTER];
        const chain = input(courses, { terms });
        const plan = evaluatePlan(chain, proposePlacements(chain));

        expect(plan.ux_warnings).toContain(
            "Prerequisite chain forces a heavily loaded Summer term (11/12 credit hours).",
        );
    });
});
