import { describe, expect, it } from "vitest";
import {
    visibleParts,
    gradePoints,
    rankElectives,
    scoreElective,
    type ScoringInput,
    type StudentContext,
} from "./electiveScoring.js";
import type { IElectiveProfile } from "../courses/Course.js";

const projectAi: IElectiveProfile = {
    description: "",
    topicAreas: ["AI"],
    teachingStyle: "project-based",
    assessmentStyle: "projects",
    workload: "heavy",
    relatedCourses: ["MATH 401"],
};

function input(overrides: Partial<ScoringInput> = {}): ScoringInput {
    return {
        courseCode: "CSEN 1085",
        prerequisites: ["CSEN 301"],
        profile: projectAi,
        capacity: 50,
        enrolled: 30,
        flaggedPriority: false,
        ...overrides,
    };
}

const questions: NonNullable<StudentContext["survey"]>["questions"] = [
    {
        key: "learning",
        reasonLabel: "Fits how you like to learn",
        options: [
            {
                value: "hands-on",
                label: "Building things hands-on",
                attributes: ["teaching:project-based"],
            },
            { value: "theory", label: "Theory", attributes: ["teaching:theory-based"] },
        ],
    },
    {
        key: "workload",
        reasonLabel: "Fits the workload you want",
        options: [
            { value: "light", label: "Light", attributes: ["workload:light"] },
            { value: "heavy", label: "Heavy", attributes: ["workload:light", "workload:heavy"] },
        ],
    },
];

function student(overrides: Partial<StudentContext> = {}): StudentContext {
    return {
        history: new Map(),
        courseNames: new Map([["CSEN 301", "Data Structures"]]),
        gpa: 2.0,
        survey: null,
        ...overrides,
    };
}

describe("elective scoring (Req 133)", () => {
    it("reads GUC letter grades and numeric marks", () => {
        expect(gradePoints("A+")).toBe(0.7);
        expect(gradePoints(" b+ ")).toBe(1.7);
        expect(gradePoints("2.3")).toBe(2.3);
        expect(gradePoints("IP")).toBeNull();
    });

    it("scores a full survey match, strong grades and priority at the top", () => {
        const result = scoreElective(
            input({ flaggedPriority: true }),
            student({
                history: new Map([
                    ["CSEN 301", { status: "completed", grade: "A+" }],
                    ["MATH 401", { status: "completed", grade: "A+" }],
                ]),
                survey: {
                    questions,
                    answers: new Map([
                        ["learning", ["hands-on"]],
                        ["workload", ["heavy"]],
                    ]),
                },
            }),
        );
        expect(result.score).toBe(100);
        expect(result.parts).toEqual({ survey: 100, academic: 100, priority: 1 });
        expect(result.reasons).toContain("Fits how you like to learn: building things hands-on");
        expect(result.reasons).toContain("You scored A+ in CSEN 301 Data Structures");
        // Priority adds to the score but is never given as a reason.
        expect(result.reasons.join(" ")).not.toMatch(/seat/i);
    });

    it("warns when the workload is heavier than asked and a related course was failed", () => {
        const result = scoreElective(
            input(),
            student({
                history: new Map([["MATH 401", { status: "failed", grade: "F" }]]),
                survey: { questions, answers: new Map([["workload", ["light"]]]) },
            }),
        );
        expect(result.parts.survey).toBe(0);
        expect(result.parts.academic).toBe(0);
        expect(result.cautions).toEqual([
            "Its workload is heavy; you asked for light",
            "You failed MATH 401, a related course",
        ]);
    });

    it("uses academic fit and priority alone when there is no survey", () => {
        // GPA 0.7 is the best mark: academic fit 1, no priority (60% full).
        const result = scoreElective(input(), student({ gpa: 0.7 }));
        expect(result.parts.survey).toBeNull();
        expect(result.score).toBe(67);
    });

    it("treats offerings under 40% full as priority without ever saying so", () => {
        const result = scoreElective(input({ enrolled: 10 }), student());
        expect(result.isPriority).toBe(true);
        expect(result.parts.priority).toBe(1);
        expect([...result.reasons, ...result.cautions].join(" ")).not.toMatch(
            /enrol|seat|priority/i,
        );
    });

    it("marks a full offering and leaves it out of the ranking", () => {
        const full = scoreElective(input({ enrolled: 50, flaggedPriority: true }), student());
        expect(full.isFull).toBe(true);
        expect(full.parts.priority).toBe(0);
        expect(full.cautions[0]).toBe("No seats left");

        const open = scoreElective(input(), student());
        const ranked = rankElectives(
            [
                { courseCode: "A", scoring: full },
                { courseCode: "B", scoring: { ...open, score: 40 } },
                { courseCode: "C", scoring: { ...open, score: 70 } },
                { courseCode: "D", scoring: { ...open, score: 10 } },
            ],
            1,
        );
        expect(ranked.map((entry) => [entry.courseCode, entry.rank, entry.recommended])).toEqual([
            ["C", 1, true],
            ["B", 2, true],
            ["D", 3, false],
            ["A", null, false],
        ]);
    });

    it("folds the hidden priority boost into the parts shown, so they add up", () => {
        // Survey 50, academic 70, priority 1: score = 20 + 28 + 20 = 68.
        const scoring = { score: 68, parts: { survey: 50, academic: 70, priority: 1 } };
        expect(visibleParts(scoring)).toEqual({ survey: 50, academic: 86 });

        // Academic would pass 100: the rest goes to the survey.
        expect(
            visibleParts({ score: 90, parts: { survey: 60, academic: 95, priority: 1 } }),
        ).toEqual({
            survey: 80,
            academic: 100,
        });

        // Without a survey, the academic part is the score.
        expect(
            visibleParts({ score: 90, parts: { survey: null, academic: 85, priority: 1 } }),
        ).toEqual({
            survey: null,
            academic: 90,
        });
    });
});
