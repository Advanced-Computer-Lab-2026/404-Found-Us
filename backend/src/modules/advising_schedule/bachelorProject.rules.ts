
// Req 60: A bachelor student may take up to four courses with the project:
// at most two core courses and two humanities.
//
// Allowed humanities:
// - German courses
// - Seminar
// - Introduction to Management
// - Project Management

export const MAX_BACHELOR_COMPANIONS = 4;
export const MAX_BACHELOR_CORE = 2;
export const MAX_BACHELOR_HUMANITIES = 2;

// Identify humanities by their actual course names.
// This is important because Seminar and Introduction to Management
// are stored as "core" in the current course catalogue.
const BACHELOR_HUMANITY_NAMES = [
    /german/i,
    /seminar/i,
    /introduction\s+to\s+management/i,
    /project\s+management/i,
];

export interface CompanionCourse {
    courseType: string;
    courseName: string;
}

export function isBachelorHumanity(course: CompanionCourse): boolean {
    return BACHELOR_HUMANITY_NAMES.some((pattern) =>
        pattern.test(course.courseName),
    );
}

// Determines the category of a course taken with the Bachelor Project.
// Only core courses and the specified humanities are allowed.
export function companionKind(
    course: CompanionCourse,
): "core" | "humanity" | null {
    if (isBachelorHumanity(course)) {
        return "humanity";
    }

    if (course.courseType === "core") {
        return "core";
    }

    return null;
}

// Returns an error message if the selected companion courses violate
// the Bachelor Project rules. Returns null if they are allowed.
export function checkBachelorCompanions(
    courses: CompanionCourse[],
): string | null {
    if (courses.length > MAX_BACHELOR_COMPANIONS) {
        return `A bachelor student may take at most ${MAX_BACHELOR_COMPANIONS} courses with the Bachelor Project`;
    }

    let core = 0;
    let humanities = 0;

    for (const course of courses) {
        const kind = companionKind(course);

        if (kind === null) {
            return `${course.courseName} cannot be taken with the Bachelor Project (only core courses and German, Seminar, Introduction to Management or Project Management)`;
        }

        if (kind === "core") {
            core += 1;
        } else {
            humanities += 1;
        }
    }

    if (core > MAX_BACHELOR_CORE) {
        return `At most ${MAX_BACHELOR_CORE} core courses may be taken with the Bachelor Project`;
    }

    if (humanities > MAX_BACHELOR_HUMANITIES) {
        return `At most ${MAX_BACHELOR_HUMANITIES} humanities courses may be taken with the Bachelor Project`;
    }

    return null;
}
