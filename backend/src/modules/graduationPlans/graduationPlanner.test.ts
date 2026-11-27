import { describe, expect, it } from "vitest";
import {
    evaluatePlan,
    fitsAfterMovingRegular,
    graduationPlanningSlots,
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
    semester: 9,
    termId: null,
    offeredCodes: null,
    creditLimit: 12,
    fixedCourses: [],
};
// A Summer term that exists but has no published offerings yet.
const SUMMER: PlanTermSlot = {
    ...SPRING,
    key: "Summer 2026/2027",
    season: "Summer",
    termId: "summer-term",
};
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

describe("planning terms", () => {
    it("follows the TA's sequence: Winter (9), Spring (10), then the Summer before graduation", () => {
        expect(graduationPlanningSlots("2026/2027")).toEqual([
            { season: "Winter", academicYear: "2027/2028", semester: 9 },
            { season: "Spring", academicYear: "2027/2028", semester: 10 },
            { season: "Summer", academicYear: "2027/2028", semester: 10 },
        ]);
    });
});

describe("prerequisites before the failed course (TA's rule)", () => {
    it("puts missing prerequisites in Winter and Spring and the failed course in Summer", () => {
        // C was failed and needs B, which needs A; the student completed neither.
        const a = course("A", { prerequisiteFor: ["C"] });
        const b = course("B", { offeringSeason: "Spring", prerequisites: ["A"], prerequisiteFor: ["C"] });
        const c = course("C", { prerequisites: ["B"], failed: true });
        const terms = [WINTER, SPRING, SUMMER];
        const planning = input([a, b, c], { terms });

        const placed = proposePlacements(planning);
        expect([placed.get("A"), placed.get("B"), placed.get("C")]).toEqual([
            WINTER.key,
            SPRING.key,
            SUMMER.key,
        ]);
        expect(evaluatePlan(planning, placed).violations).toEqual([]);
    });

    it("never places a course in the same term as, or before, its prerequisite", () => {
        const a = course("A", { prerequisiteFor: ["C"] });
        const c = course("C", { prerequisites: ["A"], failed: true });
        const planning = input([a, c], { terms: [WINTER, SPRING, SUMMER] });

        const sameTerm = evaluatePlan(
            planning,
            new Map([
                ["A", WINTER.key],
                ["C", WINTER.key],
            ]),
        );
        expect(sameTerm.violations.map((v) => v.message)).toEqual([
            `C needs A in an earlier term.`,
        ]);
    });
});

describe("proposed placements", () => {
    it("assigns every course it can, in a term that offers it", () => {
        const plan = evaluatePlan(
            input([course("W 1"), course("S 1", { offeringSeason: "Spring" })]),
            proposePlacements(input([course("W 1"), course("S 1", { offeringSeason: "Spring" })])),
        );

        // A Summer term without offerings repeats Winter and Spring courses,
        // so the Winter course does not have to wait for the next Winter.
        expect(plan.complete).toBe(true);
        expect(plan.terms.map((t) => t.courses.map((c) => c.courseCode))).toEqual([
            ["S 1"],
            ["W 1"],
            [],
        ]);
    });

    it("lets Summer repeat Winter and Spring courses unless it has published offerings", () => {
        const winter = course("W 1");
        const spring = course("S 1", { offeringSeason: "Spring" });
        const summerTerm = evaluatePlan(input([winter, spring]), new Map());
        expect(summerTerm.unassigned.map((c) => c.offeredIn)).toEqual([
            ["Spring 2026/2027", "Summer 2026/2027"],
            ["Summer 2026/2027", "Winter 2027/2028"],
        ]);

        const withOfferings = input([winter, spring], {
            terms: [SPRING, { ...SUMMER, offeredCodes: new Set(["S 1"]) }, WINTER],
        });
        expect(
            evaluatePlan(withOfferings, new Map()).unassigned.map((c) => c.offeredIn),
        ).toEqual([
            ["Spring 2026/2027", "Summer 2026/2027"],
            ["Winter 2027/2028"],
        ]);
    });

    it("lets a failed course be retaken in a Summer the university has not created yet", () => {
        const winter = course("W 1", { failed: true });
        const noSummerYet = input([winter], {
            terms: [SPRING, { ...SUMMER, termId: null }, WINTER],
        });
        expect(evaluatePlan(noSummerYet, new Map()).unassigned[0]!.offeredIn).toEqual([
            "Summer 2026/2027",
            "Winter 2027/2028",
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

        // B goes in the very next term that offers it, never next to A.
        expect(plan.terms[0]!.courses.map((c) => c.courseCode)).toEqual(["A"]);
        expect(plan.terms[1]!.courses.map((c) => c.courseCode)).toEqual(["B"]);
        expect(plan.violations).toEqual([]);
    });

    it("never goes over a term's credit-hour limit", () => {
        // Seven 4-hour Winter courses: three fit in Summer, three in Winter.
        const courses = ["W 1", "W 2", "W 3", "W 4", "W 5", "W 6", "W 7"].map((code) =>
            course(code),
        );
        const plan = evaluatePlan(input(courses), proposePlacements(input(courses)));

        expect(plan.terms[1]!.totalCredits).toBe(12);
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

    it("warns about heavy terms, chains and an exit-exam case", () => {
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
            "Spring term is at maximum credit capacity (12/12 credit hours).",
            "Winter term is at maximum credit capacity (12/12 credit hours).",
            "1 remaining course could not be assigned to the next Winter, Spring or Summer term.",
            "FAILED is the only failed course and cannot be placed. An exit-exam request could cover it.",
        ]);
    });

    it("does not warn about a failed course that is simply not assigned yet", () => {
        const plan = evaluatePlan(
            input([course("FAILED", { offeringSeason: "Spring", failed: true })]),
            new Map([["FAILED", null]]),
        );
        expect(plan.unassigned[0]!.reason).toBe("Not assigned yet.");
        expect(plan.ux_warnings.filter((w) => /could not be assigned|exit-exam/.test(w))).toEqual([]);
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

describe("regular semester courses", () => {
    const regular = course("REG 901", { creditHours: 8 });

    it("sit in their semester, use its allowance and are listed first", () => {
        const withShell = input([course("F 1", { failed: true }), course("F 2", { failed: true })], {
            terms: [SPRING, SUMMER, { ...WINTER, fixedCourses: [regular] }],
        });
        // Summer is full so both failed Winter courses compete for Winter's
        // 4 free hours.
        const fullSummer = {
            ...withShell,
            terms: [SPRING, { ...SUMMER, offeredCodes: new Set<string>() }, withShell.terms[2]!],
        };
        const plan = evaluatePlan(fullSummer, proposePlacements(fullSummer));
        const winter = plan.terms[2]!;

        expect(winter.courses.map((c) => [c.courseCode, c.fixed])).toEqual([
            ["REG 901", true],
            ["F 1", false],
        ]);
        expect(winter.totalCredits).toBe(12);
        expect(plan.unassigned.map((c) => [c.courseCode, c.reason])).toEqual([
            ["F 2", "No room left within the credit-hour limits."],
        ]);
        // The summary is about the failed courses only.
        expect(plan.summary).toEqual({
            remainingCourses: 2,
            remainingCredits: 8,
            assignedCourses: 1,
            assignedCredits: 4,
        });
    });

    it("puts a failed prerequisite of a regular course in an earlier term", () => {
        const needsFailed = { ...regular, prerequisites: ["F 1"] };
        const shell = input([course("F 1", { failed: true }), course("F 2", { failed: true })], {
            terms: [SPRING, SUMMER, { ...WINTER, fixedCourses: [needsFailed] }],
        });
        const proposed = evaluatePlan(shell, proposePlacements(shell));
        expect(proposed.terms[1]!.courses.map((c) => c.courseCode)).toContain("F 1");
        expect(proposed.violations).toEqual([]);

        // Not assigned yet: unfinished, so it can still be saved as a draft.
        const leftOut = evaluatePlan(shell, new Map([["F 1", null], ["F 2", null]]));
        expect(leftOut.violations).toEqual([]);
        expect(leftOut.complete).toBe(false);

        // Placed alongside the course that needs it: a real problem.
        const sameTerm = evaluatePlan(shell, new Map([["F 1", "Winter 2027/2028"], ["F 2", null]]));
        expect(sameTerm.violations.map((v) => v.message)).toEqual([
            "REG 901 needs F 1 in an earlier term.",
        ]);
    });

    it("count as done for prerequisites in later terms only", () => {
        const after = course("F 1", { failed: true, prerequisites: ["REG 901"] });
        const shell = input([after], {
            terms: [{ ...SPRING, fixedCourses: [regular] }, SUMMER, WINTER],
        });
        const plan = evaluatePlan(shell, proposePlacements(shell));
        expect(plan.terms[1]!.courses.map((c) => c.courseCode)).toEqual(["F 1"]);

        const sameTerm = evaluatePlan(
            input([{ ...after, offeringSeason: "Spring" }], {
                terms: [{ ...SPRING, fixedCourses: [regular] }, SUMMER, WINTER],
                catalogueCodes: new Set(["F 1", "REG 901"]),
            }),
            new Map([["F 1", "Spring 2026/2027"]]),
        );
        expect(sameTerm.violations.map((v) => v.message)).toEqual([
            "F 1 needs REG 901 in an earlier term.",
        ]);
    });

    it("report a prerequisite the student never passed", () => {
        const shell = input([], {
            terms: [SPRING, SUMMER, { ...WINTER, fixedCourses: [{ ...regular, prerequisites: ["GAP 1"] }] }],
            catalogueCodes: new Set(["GAP 1"]),
        });
        expect(evaluatePlan(shell, new Map()).violations.map((v) => v.message)).toEqual([
            "REG 901 needs GAP 1, which the student has not passed.",
        ]);
    });
});

describe("regular courses move between terms (Req 103)", () => {
    const terms = [WINTER, SPRING, SUMMER];
    // A regular semester-9 course: it starts in Winter, its own semester.
    const regular = (courseCode: string, overrides: Partial<PlanCourse> = {}) =>
        course(courseCode, { defaultTermKey: WINTER.key, regularSemester: 9, ...overrides });
    const messages = (result: ReturnType<typeof evaluatePlan>) =>
        result.violations.map((violation) => violation.message);

    it("starts a regular course in its own term and lets the advisor move it", () => {
        const r1 = regular("R1", { offeringSeason: "Spring" });
        const planning = input([r1], { terms });

        expect(proposePlacements(planning).get("R1")).toBe(WINTER.key);

        const moved = evaluatePlan(planning, new Map([["R1", SPRING.key]]));
        expect(moved.violations).toEqual([]);
        const spring = moved.terms.find((term) => term.key === SPRING.key)!;
        // Still marked as a regular course after the move.
        expect(spring.courses.map((c) => [c.courseCode, c.fixed])).toEqual([["R1", true]]);
        expect(spring.courses[0]!.placeableIn).toContain(SPRING.key);
        // The summary keeps counting only the courses to place.
        expect(moved.summary.remainingCourses).toBe(0);
    });

    it("moves a regular course to make room when two retakes need the same term", () => {
        // Winter (12 h) holds R1 and R2. F1 and F2 are Winter-only retakes that
        // G and H (Summer) need. The greedy pass fits one retake; moving R2 to
        // Summer, which offers it, fits both and places everything.
        const r1 = regular("R1");
        const r2 = regular("R2");
        const f1 = course("F1", { failed: true });
        const f2 = course("F2", { failed: true });
        const g = course("G", { offeringSeason: "Summer", prerequisites: ["F1"] });
        const h = course("H", { offeringSeason: "Summer", prerequisites: ["F2"] });
        const summer = { ...SUMMER, offeredCodes: new Set(["R2", "G", "H"]) };
        const planning = input([r1, r2, f1, f2, g, h], { terms: [WINTER, SPRING, summer] });

        const result = evaluatePlan(planning, proposePlacements(planning));
        expect(result.unassigned).toEqual([]);
        expect(result.violations).toEqual([]);
        expect(result.complete).toBe(true);
        const placed = proposePlacements(planning);
        expect([placed.get("F1"), placed.get("F2")]).toEqual([WINTER.key, WINTER.key]);
        expect(placed.get("R1")).toBe(WINTER.key); // only one regular course moves
    });

    it("keeps a regular course valid in its own term even where it is not offered", () => {
        const r1 = regular("R1", { offeringSeason: "Spring" });
        const result = evaluatePlan(input([r1], { terms }), new Map([["R1", WINTER.key]]));
        expect(result.violations).toEqual([]);
    });

    it("rejects moving a regular course into a term that does not offer it", () => {
        const noOfferings = { ...SUMMER, offeredCodes: new Set(["OTHER"]) };
        const r1 = regular("R1", { offeringSeason: "Spring" });
        const result = evaluatePlan(
            input([r1], { terms: [WINTER, SPRING, noOfferings] }),
            new Map([["R1", noOfferings.key]]),
        );
        expect(messages(result)).toEqual([`R1 is not offered in ${noOfferings.key}.`]);
    });

    it("rejects a move that breaks prerequisite order", () => {
        // B (Spring) needs A; moving A to Summer puts it after B.
        const a = regular("A", { offeringSeason: "Winter" });
        const b = regular("B", {
            offeringSeason: "Spring",
            defaultTermKey: SPRING.key,
            regularSemester: 10,
            prerequisites: ["A"],
        });
        const result = evaluatePlan(
            input([a, b], { terms }),
            new Map([
                ["A", SUMMER.key],
                ["B", SPRING.key],
            ]),
        );
        expect(messages(result)).toEqual(["B needs A in an earlier term."]);
        // Spring is no longer a valid drop target for B while A is in Summer.
        const placedB = result.terms.flatMap((term) => term.courses).find((c) => c.courseCode === "B")!;
        expect(placedB.placeableIn).not.toContain(SPRING.key);
    });

    it("rejects a move that goes over the credit-hour limit", () => {
        const winterLoad = ["R1", "R2", "R3"].map((code) => regular(code));
        const r4 = regular("R4", { defaultTermKey: SPRING.key, regularSemester: 10 });
        const result = evaluatePlan(
            input([...winterLoad, r4], { terms }),
            new Map([
                ["R1", WINTER.key],
                ["R2", WINTER.key],
                ["R3", WINTER.key],
                ["R4", WINTER.key],
            ]),
        );
        expect(messages(result)).toEqual([
            `${WINTER.key} has 16 credit hours, over its 12-hour limit.`,
        ]);
    });

    it("never leaves a regular course out of the plan", () => {
        const r1 = regular("R1");
        const result = evaluatePlan(input([r1], { terms }), new Map([["R1", null]]));
        expect(messages(result)).toEqual([
            "R1 is a regular course and must stay in one of the terms.",
        ]);
        expect(result.complete).toBe(false);
    });
});

describe("exit-exam room check with movable regular courses (Req 108)", () => {
    // Summer offers nothing, so the failed Winter course can only go in Winter.
    const closedSummer = { ...SUMMER, offeredCodes: new Set(["OTHER"]) };
    const terms = [WINTER, SPRING, closedSummer];
    const failed = course("F", { failed: true, offeringSeason: "Winter" });

    it("finds room when the full term's regular courses can move to another term", () => {
        const winterLoad = ["R1", "R2", "R3"].map((code) =>
            course(code, { defaultTermKey: WINTER.key, regularSemester: 9, offeringSeason: "Spring" }),
        );
        expect(fitsAfterMovingRegular(input([failed, ...winterLoad], { terms }), failed)).toBe(true);
    });

    it("finds no room when those regular courses have nowhere else to go", () => {
        const winterLoad = ["R1", "R2", "R3"].map((code) =>
            course(code, { defaultTermKey: WINTER.key, regularSemester: 9, offeringSeason: "Winter" }),
        );
        expect(fitsAfterMovingRegular(input([failed, ...winterLoad], { terms }), failed)).toBe(false);
    });
});
