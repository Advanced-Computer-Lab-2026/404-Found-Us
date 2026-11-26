import mongoose from "mongoose";

/**
 * Req 60: the bachelor project is a marker on the schedule, not a course or offering.
 * Used when no "project" course exists; it has no offering, slots or prerequisites.
 */
export const DUMMY_BACHELOR_PROJECT = {
    course: new mongoose.Types.ObjectId("0000000000000000000000ba"),
    courseCode: "BACH",
    courseName: "Bachelor Project",
    creditHours: 0,
};
export const isDummyBachelorProject = (courseId: unknown) =>
    String(courseId) === String(DUMMY_BACHELOR_PROJECT.course);

export interface BachelorCourse {
    courseCode: string;
    courseName: string;
    courseType: string;
    creditHours: number;
}
export function bachelorCategory(course: BachelorCourse): "core" | "humanities" | null {
    const name = course.courseName.trim().toLowerCase();
    if (
        /^german\b/.test(name) ||
        /^(seminar|introduction to management|project management)$/.test(name)
    )
        return "humanities";
    return course.courseType === "core" ? "core" : null;
}
export function validateBachelorCourses(courses: BachelorCourse[], projectHours: number) {
    const core = courses.filter((c) => bachelorCategory(c) === "core").length;
    const humanities = courses.filter((c) => bachelorCategory(c) === "humanities").length;
    if (courses.length > 4 || core > 2 || humanities > 2 || core + humanities !== courses.length)
        throw new Error(
            "With the bachelor project, select at most two core courses and two humanities (German, Seminar, Introduction to Management or Project Management).",
        );
    if (projectHours + courses.reduce((sum, c) => sum + c.creditHours, 0) > 34)
        throw new Error("The project and accompanying courses cannot exceed 34 credit hours.");
}
