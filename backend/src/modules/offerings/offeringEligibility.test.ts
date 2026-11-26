import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { CourseOffering } from "./CourseOffering.js";
import {
    eligibleGroupsCondition,
    isOfferingEligible,
    majorFaculties,
    majorLabel,
} from "./offeringEligibility.js";
import { courseMatchesStudentFaculty } from "../schedules/recommendAdvisingSchedule.js";
import { isEligibleAdditionalCourse } from "../advising_schedule/advisingSchedule.route.js";

describe("CS and MET are the same major", () => {
    let db: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ replSet: db } = await startTestServer());
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("labels the major MET", () => {
        expect(majorLabel("CS")).toBe("MET");
        expect(majorLabel("MET")).toBe("MET");
        expect(majorLabel("DMET")).toBe("DMET");
    });

    /** [stored eligible groups, student major, student semester, eligible] */
    const cases: [[string, number][], string, number, boolean][] = [
        [[["MET", 5]], "CS", 5, true],
        [[["CS", 5]], "CS", 5, true],
        [[["CS", 5]], "MET", 5, true],
        [[["DMET", 5]], "DMET", 5, true],
        [[["DMET", 5]], "CS", 5, false],
        [[["MET", 5]], "DMET", 5, false],
        [[["MET", 6]], "CS", 5, false],
        // The major and the semester must come from the same entry.
        [
            [
                ["MET", 6],
                ["DMET", 5],
            ],
            "CS",
            5,
            false,
        ],
        [[], "CS", 5, false],
    ];

    it.each(cases)("%j for %s semester %i is %s, in code and in MongoDB", async (...args) => {
        const [groups, major, semester, expected] = args;
        expect(isOfferingEligible(groups, major, semester)).toBe(expected);

        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            eligibleGroups: groups,
            groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
        });
        const found = await CourseOffering.exists({
            _id: offering._id,
            eligibleGroups: eligibleGroupsCondition(major, semester),
        });
        expect(Boolean(found)).toBe(expected);
    });

    it("matches a CS student with MET catalogue courses, and not a DMET student", () => {
        expect(majorFaculties("CS")).toEqual(expect.arrayContaining(["CS", "MET", "CSEN"]));
        expect(majorFaculties("DMET")).toEqual(["DMET"]);
        expect(courseMatchesStudentFaculty("MET", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("CSEN", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("MET", "DMET")).toBe(false);
    });

    it("lets a CS student add an additional course offered to MET", () => {
        const course = {
            _id: new mongoose.Types.ObjectId(),
            offeringSeason: "Winter",
            recommendedSemester: 5,
            prerequisites: [],
        };
        const eligible = (group: [string, number]) =>
            isEligibleAdditionalCourse(
                course as never,
                { isPublished: true, eligibleGroups: [group] } as never,
                {
                    student: { major: "CS", currentSemester: 5 },
                    termSeason: "Winter",
                    completedCourseCodes: new Set(),
                    excludedCourseIds: new Set(),
                } as never,
            );
        expect(eligible(["MET", 5])).toBe(true);
        expect(eligible(["CS", 5])).toBe(true);
        expect(eligible(["DMET", 5])).toBe(false);
    });
});
