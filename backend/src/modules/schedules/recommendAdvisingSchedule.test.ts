import { describe, expect, it } from "vitest";
import {
    courseMatchesStudentFaculty,
    listAdvisingCourseOptions,
    placementWithoutOffering,
    recommendAdvisingSchedule,
    slotsForOneSection,
    type RecommendationCourse,
    type RecommendationOffering,
    type RecommendationSlot,
} from "./recommendAdvisingSchedule.js";

function course(
    overrides: Partial<RecommendationCourse> & Pick<RecommendationCourse, "id" | "courseCode">,
): RecommendationCourse {
    return {
        courseName: overrides.courseCode,
        creditHours: 4,
        lectureHours: 2,
        tutorialHours: 2,
        labHours: 0,
        courseType: "core",
        faculty: "Common",
        recommendedSemester: 5,
        prerequisites: [],
        ...overrides,
    };
}

function slot(
    type: RecommendationSlot["type"],
    groupNumber: string,
    startTime: string,
    endTime = "09:45",
): RecommendationSlot {
    return {
        type,
        groupNumber,
        day: "Sunday",
        startTime,
        endTime,
        room: `${groupNumber}-room`,
    };
}

function offering(
    courseId: string,
    slots: RecommendationSlot[],
    isPublished = true,
): RecommendationOffering {
    return { courseId, isPublished, slots };
}

describe("course faculty for a student's major", () => {
    it("lets a CS student take common, shared, and CSEN courses", () => {
        expect(courseMatchesStudentFaculty("Common", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("CSEN", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("CSEN/DMET", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("CS", "CS")).toBe(true);
        expect(courseMatchesStudentFaculty("DMET", "CS")).toBe(false);
    });
});

describe("one section of an offering", () => {
    it("keeps both tutorials of the first tutorial group and drops the next group", () => {
        const selected = slotsForOneSection([
            slot("Lecture", "G1", "08:15"),
            slot("Tutorial", "T1", "10:00"),
            slot("Tutorial", "T1", "12:00", "13:30"),
            slot("Tutorial", "T2", "14:00", "15:30"),
            slot("Lab", "T2", "16:00", "18:00"),
        ]);

        expect(selected.map((item) => `${item.type} ${item.groupNumber}`)).toEqual([
            "Lecture G1",
            "Tutorial T1",
            "Tutorial T1",
            "Lab T2",
        ]);
    });
});

describe("recommendAdvisingSchedule", () => {
    const math = course({
        id: "math",
        courseCode: "MATH 301",
        faculty: "Common",
        recommendedSemester: 3,
        prerequisites: ["MATH 203"],
        creditHours: 8,
    });
    const failed = course({
        id: "failed",
        courseCode: "CSEN 301",
        faculty: "CSEN",
        recommendedSemester: 3,
        prerequisites: ["CSEN 202"],
    });
    const passed = course({
        id: "passed",
        courseCode: "CSEN 202",
        faculty: "Common",
        recommendedSemester: 2,
    });
    const blocked = course({
        id: "blocked",
        courseCode: "CSEN 503",
        faculty: "Common",
        recommendedSemester: 5,
        prerequisites: ["CSEN 301"],
    });
    const otherFaculty = course({
        id: "dmet",
        courseCode: "DMET 502",
        faculty: "DMET",
        recommendedSemester: 5,
        prerequisites: [],
    });
    const elective = course({
        id: "elective",
        courseCode: "ELEC 9-I",
        courseType: "elective",
        faculty: "CSEN/DMET",
        prerequisites: [],
    });

    const offerings = [
        offering("math", [
            slot("Lecture", "G1", "08:15"),
            slot("Lecture", "G1", "10:00", "11:30"),
            slot("Tutorial", "T1", "08:15"),
            slot("Tutorial", "T1", "12:00", "13:30"),
            slot("Tutorial", "T2", "14:00", "15:30"),
        ]),
        offering("failed", [slot("Lecture", "G1", "08:15")]),
        offering("passed", [slot("Lecture", "G1", "08:15")]),
        offering("blocked", [slot("Lecture", "G1", "08:15")]),
        offering("dmet", [slot("Lecture", "G1", "08:15")]),
        offering("elective", [slot("Lecture", "G1", "08:15")]),
        offering("unpublished", [slot("Lecture", "G1", "08:15")], false),
    ];

    it("recommends failed core courses first, then untaken core courses with a published offering", () => {
        const result = recommendAdvisingSchedule({
            major: "CS",
            courses: [math, failed, passed, blocked, otherFaculty, elective],
            records: [
                { courseCode: "MATH 203", status: "completed" },
                { courseCode: "CSEN 202", status: "completed" },
                { courseCode: "CSEN 301", status: "failed" },
            ],
            offerings,
        });

        expect(result.registeredCourses.map((item) => item.courseCode)).toEqual([
            "CSEN 301",
            "MATH 301",
        ]);
        expect(result.meetings.filter((meeting) => meeting.courseCode === "MATH 301")).toHaveLength(
            4,
        );
        expect(
            result.meetings.filter(
                (meeting) =>
                    meeting.courseCode === "MATH 301" && meeting.sessionType === "tutorial",
            ),
        ).toHaveLength(2);
        expect(result.meetings.some((meeting) => meeting.location === "T2-room")).toBe(false);
    });

    it("keeps both courses when their offering times overlap", () => {
        const result = recommendAdvisingSchedule({
            major: "CS",
            courses: [math, failed],
            records: [
                { courseCode: "MATH 203", status: "completed" },
                { courseCode: "CSEN 202", status: "completed" },
                { courseCode: "CSEN 301", status: "failed" },
            ],
            offerings,
        });

        const sundayMorning = result.meetings.filter(
            (meeting) => meeting.day === "Sunday" && meeting.startTime === "08:15",
        );
        expect(sundayMorning.map((meeting) => meeting.courseCode).sort()).toEqual([
            "CSEN 301",
            "MATH 301",
            "MATH 301",
        ]);
    });

    it("skips a course the student is already taking and a course with no offering", () => {
        const result = recommendAdvisingSchedule({
            major: "CS",
            courses: [math, course({ id: "missing", courseCode: "CSEN 501", prerequisites: [] })],
            records: [{ courseCode: "MATH 301", status: "current" }],
            offerings,
        });

        expect(result.registeredCourses).toEqual([]);
    });
});

describe("advisor course list", () => {
    it("keeps a failed course with no offering on the list and names the missing prerequisite", () => {
        const options = listAdvisingCourseOptions({
            major: "DMET",
            courses: [
                course({
                    id: "dmet703",
                    courseCode: "DMET 703",
                    faculty: "DMET",
                    prerequisites: ["DMET 603"],
                }),
                course({
                    id: "passed",
                    courseCode: "DMET 603",
                    faculty: "DMET",
                    prerequisites: [],
                }),
            ],
            records: [
                { courseCode: "DMET 603", status: "completed" },
                { courseCode: "DMET 703", status: "failed" },
            ],
            offerings: [],
        });

        expect(options).toEqual([
            expect.objectContaining({
                courseCode: "DMET 703",
                priority: "failed",
                hasOffering: false,
                missingPrerequisites: [],
            }),
        ]);
    });

    it("adds a course that has no offering as unassigned sessions", () => {
        const placed = placementWithoutOffering(
            course({
                id: "dmet706",
                courseCode: "DMET 706",
                courseName: "Advanced Media Lab",
                creditHours: 4,
                lectureHours: 0,
                tutorialHours: 0,
                labHours: 4,
            }),
        );

        expect(placed.meetings).toEqual([]);
        expect(placed.registeredCourses).toEqual([
            {
                courseCode: "DMET 706",
                courseName: "Advanced Media Lab",
                creditHours: 4,
            },
        ]);
        expect(placed.requiredSessions).toEqual([
            {
                courseCode: "DMET 706",
                courseName: "Advanced Media Lab",
                sessionType: "lab",
                slotCount: 2,
            },
        ]);
    });
});
