import { majorFaculties } from "../offerings/offeringEligibility.js";
import {
    TIME_PATTERN,
    WEEK_DAYS,
    type IRegisteredCourse,
    type IRequiredSession,
    type IScheduleMeeting,
    type SessionType,
    type WeekDay,
} from "./StudentSchedule.js";

export type RecommendationStatus = "completed" | "current" | "failed" | "unattended";

export interface RecommendationCourse {
    id: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
    courseType: string;
    faculty: string;
    recommendedSemester: number;
    prerequisites: string[];
}

export interface RecommendationRecord {
    courseCode: string;
    status: RecommendationStatus;
}

export interface RecommendationSlot {
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: string;
    startTime: string;
    endTime: string;
    room: string;
    instructor?: string;
}

export interface RecommendationOffering {
    courseId: string;
    isPublished: boolean;
    slots: RecommendationSlot[];
}

export interface AdvisingScheduleRecommendation {
    registeredCourses: IRegisteredCourse[];
    requiredSessions: IRequiredSession[];
    meetings: IScheduleMeeting[];
}

export interface AdvisingCourseOption {
    courseCode: string;
    courseName: string;
    creditHours: number;
    recommendedSemester: number;
    priority: "failed" | "not_taken";
    missingPrerequisites: string[];
    hasOffering: boolean;
    sessions: IScheduleMeeting[];
}

const SESSION_TYPE: Record<RecommendationSlot["type"], SessionType> = {
    Lecture: "lecture",
    Tutorial: "tutorial",
    Lab: "lab",
};

/**
 * A CS student takes Common, shared, and CSEN courses. A DMET student takes
 * Common, shared, and DMET courses. Faculty stored as the major itself
 * ("CS", also named "MET", or "DMET") matches that student too.
 */
export function courseMatchesStudentFaculty(courseFaculty: string, major: "CS" | "DMET"): boolean {
    return (
        majorFaculties(major).includes(courseFaculty) ||
        courseFaculty === "Common" ||
        courseFaculty === "CSEN/DMET"
    );
}

function passedCourseCodes(records: readonly RecommendationRecord[]): Set<string> {
    return new Set(
        records
            .filter((record) => record.status === "completed")
            .map((record) => record.courseCode),
    );
}

function currentCourseCodes(records: readonly RecommendationRecord[]): Set<string> {
    return new Set(
        records.filter((record) => record.status === "current").map((record) => record.courseCode),
    );
}

function failedCourseCodes(records: readonly RecommendationRecord[]): Set<string> {
    return new Set(
        records.filter((record) => record.status === "failed").map((record) => record.courseCode),
    );
}

function prerequisitesPassed(course: RecommendationCourse, passed: ReadonlySet<string>): boolean {
    return course.prerequisites.every((code) => passed.has(code));
}

/**
 * One section of the offering: every lecture of the first lecture group,
 * every tutorial of the first tutorial group, and every lab of the first lab
 * group. A later tutorial group such as T2 is left out. Two meetings that
 * share a group, such as MATH 301's two tutorials, are both kept.
 */
export function slotsForOneSection(slots: readonly RecommendationSlot[]): RecommendationSlot[] {
    const chosenGroup = new Map<RecommendationSlot["type"], string>();
    const selected: RecommendationSlot[] = [];

    for (const slot of slots) {
        const group = chosenGroup.get(slot.type);
        if (group === undefined) {
            chosenGroup.set(slot.type, slot.groupNumber);
            selected.push(slot);
            continue;
        }
        if (group === slot.groupNumber) selected.push(slot);
    }

    return selected;
}

function isWeekDay(day: string): day is WeekDay {
    return (WEEK_DAYS as readonly string[]).includes(day);
}

function sectionNumber(groupNumber: string): number {
    const match = /(\d+)\s*$/.exec(groupNumber);
    const value = match ? Number(match[1]) : 1;
    return Number.isInteger(value) && value >= 1 ? value : 1;
}

function toMeeting(
    course: RecommendationCourse,
    slot: RecommendationSlot,
): IScheduleMeeting | null {
    if (!isWeekDay(slot.day)) return null;
    if (!TIME_PATTERN.test(slot.startTime) || !TIME_PATTERN.test(slot.endTime)) return null;
    if (slot.endTime <= slot.startTime) return null;

    return {
        courseCode: course.courseCode,
        courseName: course.courseName,
        sessionType: SESSION_TYPE[slot.type],
        groupNumber: sectionNumber(slot.groupNumber),
        lectureGroupNumber: slot.lectureGroupNumber ?? sectionNumber(slot.groupNumber),
        ...(slot.tutorialNumber ? { tutorialNumber: slot.tutorialNumber } : {}),
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        ...(slot.instructor ? { instructor: slot.instructor } : {}),
    };
}

/**
 * Courses an advisor should place on a new advising draft.
 * Failed core courses come first, then core courses the student has not taken.
 * A course is included only when its prerequisites are passed and a published
 * offering for this student's faculty was supplied. Passed and in-progress
 * courses are left out. Meetings are copied from that offering and are not
 * removed when they overlap.
 */
export function recommendAdvisingSchedule(input: {
    major: "CS" | "DMET";
    courses: readonly RecommendationCourse[];
    records: readonly RecommendationRecord[];
    offerings: readonly RecommendationOffering[];
}): AdvisingScheduleRecommendation {
    const passed = passedCourseCodes(input.records);
    const current = currentCourseCodes(input.records);
    const failed = failedCourseCodes(input.records);

    const offeringByCourse = new Map<string, RecommendationOffering>();
    for (const offering of input.offerings) {
        if (!offering.isPublished || offeringByCourse.has(offering.courseId)) continue;
        offeringByCourse.set(offering.courseId, offering);
    }

    const recommended = input.courses
        .filter((course) => course.courseType === "core")
        .filter((course) => courseMatchesStudentFaculty(course.faculty, input.major))
        .filter((course) => !passed.has(course.courseCode) && !current.has(course.courseCode))
        .filter((course) => prerequisitesPassed(course, passed))
        .filter((course) => offeringByCourse.has(course.id))
        .sort((left, right) => {
            const leftFailed = failed.has(left.courseCode) ? 0 : 1;
            const rightFailed = failed.has(right.courseCode) ? 0 : 1;
            if (leftFailed !== rightFailed) return leftFailed - rightFailed;
            if (left.recommendedSemester !== right.recommendedSemester) {
                return left.recommendedSemester - right.recommendedSemester;
            }
            return left.courseCode.localeCompare(right.courseCode);
        });

    const registeredCourses: IRegisteredCourse[] = [];
    const requiredSessions: IRequiredSession[] = [];
    const meetings: IScheduleMeeting[] = [];

    for (const course of recommended) {
        const offering = offeringByCourse.get(course.id);
        if (!offering) continue;

        registeredCourses.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        });

        const courseMeetings = slotsForOneSection(offering.slots).flatMap((slot) => {
            const meeting = toMeeting(course, slot);
            return meeting ? [meeting] : [];
        });
        meetings.push(...courseMeetings);

        for (const sessionType of ["lecture", "tutorial", "lab"] as const) {
            const slotCount = courseMeetings.filter(
                (meeting) => meeting.sessionType === sessionType,
            ).length;
            if (slotCount === 0) continue;
            requiredSessions.push({
                courseCode: course.courseCode,
                courseName: course.courseName,
                sessionType,
                slotCount,
            });
        }
    }

    return { registeredCourses, requiredSessions, meetings };
}

function sessionsFromHours(hours: number): number {
    return hours > 0 ? Math.ceil(hours / 2) : 0;
}

/**
 * The course with no published times. Session counts follow the curriculum
 * (2 hours = 1 session). The advisor assigns each session afterwards.
 */
export function placementWithoutOffering(
    course: RecommendationCourse,
): AdvisingScheduleRecommendation {
    const counts: [SessionType, number][] = [
        ["lecture", sessionsFromHours(course.lectureHours)],
        ["tutorial", sessionsFromHours(course.tutorialHours)],
        ["lab", sessionsFromHours(course.labHours)],
    ];
    const requiredSessions: IRequiredSession[] = counts
        .filter((entry) => entry[1] > 0)
        .map(([sessionType, slotCount]) => ({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType,
            slotCount,
        }));

    if (requiredSessions.length === 0) {
        requiredSessions.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: "lecture",
            slotCount: 1,
        });
    }

    return {
        registeredCourses: [
            {
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
            },
        ],
        requiredSessions,
        meetings: [],
    };
}

/** Meetings from a published offering, or required sessions the advisor assigns. */
export function placementForCourse(
    course: RecommendationCourse,
    offering: RecommendationOffering | undefined,
): AdvisingScheduleRecommendation {
    if (offering) {
        const placed = meetingsForOffering(course, offering.slots);
        if (placed.meetings.length > 0) return placed;
    }
    return placementWithoutOffering(course);
}

/** Meetings, required sessions, and the registered-course row for one offering section. */
export function meetingsForOffering(
    course: RecommendationCourse,
    slots: readonly RecommendationSlot[],
): AdvisingScheduleRecommendation {
    const meetings = slotsForOneSection(slots).flatMap((slot) => {
        const meeting = toMeeting(course, slot);
        return meeting ? [meeting] : [];
    });
    const requiredSessions: IRequiredSession[] = [];

    for (const sessionType of ["lecture", "tutorial", "lab"] as const) {
        const slotCount = meetings.filter((meeting) => meeting.sessionType === sessionType).length;
        if (slotCount === 0) continue;
        requiredSessions.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType,
            slotCount,
        });
    }

    return {
        registeredCourses: [
            {
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
            },
        ],
        requiredSessions,
        meetings,
    };
}

/**
 * Core courses the student failed or has not taken, for the advisor to choose from.
 * A missing prerequisite or a missing offering is reported. Neither removes the
 * course from the list. Passed and in-progress courses are left out.
 */
export function listAdvisingCourseOptions(input: {
    major: "CS" | "DMET";
    courses: readonly RecommendationCourse[];
    records: readonly RecommendationRecord[];
    offerings: readonly RecommendationOffering[];
}): AdvisingCourseOption[] {
    const passed = passedCourseCodes(input.records);
    const current = currentCourseCodes(input.records);
    const failed = failedCourseCodes(input.records);
    const offeringByCourse = new Map<string, RecommendationOffering>();

    for (const offering of input.offerings) {
        if (!offering.isPublished || offeringByCourse.has(offering.courseId)) continue;
        offeringByCourse.set(offering.courseId, offering);
    }

    return input.courses
        .filter((course) => course.courseType === "core")
        .filter((course) => courseMatchesStudentFaculty(course.faculty, input.major))
        .filter((course) => !passed.has(course.courseCode) && !current.has(course.courseCode))
        .map((course) => {
            const offering = offeringByCourse.get(course.id);
            const sessions = offering ? meetingsForOffering(course, offering.slots).meetings : [];
            return {
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                recommendedSemester: course.recommendedSemester,
                priority: failed.has(course.courseCode)
                    ? ("failed" as const)
                    : ("not_taken" as const),
                missingPrerequisites: course.prerequisites.filter((code) => !passed.has(code)),
                hasOffering: Boolean(offering) && sessions.length > 0,
                sessions,
            };
        })
        .sort((left, right) => {
            const leftFailed = left.priority === "failed" ? 0 : 1;
            const rightFailed = right.priority === "failed" ? 0 : 1;
            if (leftFailed !== rightFailed) return leftFailed - rightFailed;
            if (left.recommendedSemester !== right.recommendedSemester) {
                return left.recommendedSemester - right.recommendedSemester;
            }
            return left.courseCode.localeCompare(right.courseCode);
        });
}

/** Warnings for courses the advisor placed. These do not remove the course. */
export function prerequisiteWarnings(
    registeredCodes: readonly string[],
    courses: readonly Pick<RecommendationCourse, "courseCode" | "prerequisites">[],
    records: readonly RecommendationRecord[],
): string[] {
    const passed = passedCourseCodes(records);
    const byCode = new Map(courses.map((course) => [course.courseCode, course]));
    const warnings: string[] = [];

    for (const courseCode of registeredCodes) {
        if (passed.has(courseCode)) {
            warnings.push(`${courseCode} is already passed`);
            continue;
        }
        const course = byCode.get(courseCode);
        if (!course) continue;
        for (const prerequisite of course.prerequisites) {
            if (!passed.has(prerequisite)) {
                warnings.push(`${courseCode} needs ${prerequisite}, which is not passed`);
            }
        }
    }

    return warnings;
}
