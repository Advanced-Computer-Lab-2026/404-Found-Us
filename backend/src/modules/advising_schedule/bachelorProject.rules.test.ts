
import { describe, it, expect } from "vitest";
import {
    MAX_BACHELOR_COMPANIONS,
    MAX_BACHELOR_CORE,
    MAX_BACHELOR_HUMANITIES,
    isBachelorHumanity,
    companionKind,
    checkBachelorCompanions,
    type CompanionCourse,
} from "./bachelorProject.rules.js";

describe("Bachelor Project companion rules - Req 60", () => {
    const coreCourse = (name: string): CompanionCourse => ({
        courseType: "core",
        courseName: name,
    });

    const humanitiesCourse = (name: string): CompanionCourse => ({
        courseType: "core",
        courseName: name,
    });

    it("has the correct maximum limits", () => {
        expect(MAX_BACHELOR_COMPANIONS).toBe(4);
        expect(MAX_BACHELOR_CORE).toBe(2);
        expect(MAX_BACHELOR_HUMANITIES).toBe(2);
    });

    it("allows 2 core courses and 2 humanities courses", () => {
        const courses = [
            coreCourse("Database Systems"),
            coreCourse("Software Engineering"),
            humanitiesCourse("German"),
            humanitiesCourse("Seminar"),
        ];

        expect(checkBachelorCompanions(courses)).toBeNull();
    });

    it("rejects more than 2 core courses", () => {
        const courses = [
            coreCourse("Database Systems"),
            coreCourse("Software Engineering"),
            coreCourse("Data Engineering"),
            humanitiesCourse("German"),
        ];

        expect(checkBachelorCompanions(courses)).toContain(
            "At most 2 core courses",
        );
    });

    it("rejects more than 2 humanities courses", () => {
        const courses = [
            coreCourse("Database Systems"),
            humanitiesCourse("German"),
            humanitiesCourse("Seminar"),
            humanitiesCourse("Introduction to Management"),
        ];

        expect(checkBachelorCompanions(courses)).toContain(
            "At most 2 humanities courses",
        );
    });

    it("rejects more than 4 companion courses", () => {
        const courses = [
            coreCourse("Database Systems"),
            coreCourse("Software Engineering"),
            humanitiesCourse("German"),
            humanitiesCourse("Seminar"),
            coreCourse("Data Engineering"),
        ];

        expect(checkBachelorCompanions(courses)).toContain(
            "at most 4 courses",
        );
    });

    it("rejects courses that are neither core nor approved humanities", () => {
        const courses = [
            coreCourse("Database Systems"),
            {
                courseType: "elective",
                courseName: "Optional Course",
            },
        ];

        expect(checkBachelorCompanions(courses)).toContain(
            "cannot be taken with the Bachelor Project",
        );
    });

    it("recognizes all four approved humanities categories", () => {
        const humanities = [
            "German Language",
            "Seminar",
            "Introduction to Management",
            "Project Management",
        ];

        for (const name of humanities) {
            expect(
                isBachelorHumanity(humanitiesCourse(name)),
            ).toBe(true);
        }
    });

    it("classifies humanities as humanity even when the catalogue says core", () => {
        expect(
            companionKind({
                courseType: "core",
                courseName: "Seminar",
            }),
        ).toBe("humanity");
    });

    it("classifies ordinary core courses as core", () => {
        expect(
            companionKind(coreCourse("Database Systems")),
        ).toBe("core");
    });

    it("rejects an empty or non-core, non-humanity course category", () => {
        expect(
            companionKind({
                courseType: "elective",
                courseName: "Optional Course",
            }),
        ).toBeNull();
    });

    it("allows fewer than four valid companion courses", () => {
        const courses = [
            coreCourse("Database Systems"),
            humanitiesCourse("German"),
        ];

        expect(checkBachelorCompanions(courses)).toBeNull();
    });
});
