import type { Types } from "mongoose";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import {
    StudentSchedule,
    type IRegisteredCourse,
    type IRequiredSession,
    type IScheduleMeeting,
    type SessionType,
    TEACHING_DAYS,
} from "../../modules/schedules/StudentSchedule.js";

import { catalogueCourse } from "./courses.eval.js";

const csen301 = catalogueCourse("CSEN 301").courseName;
const math301 = catalogueCourse("MATH 301").courseName;
const elct301 = catalogueCourse("ELCT 301").courseName;
const csen501 = catalogueCourse("CSEN 501").courseName;
const math501 = catalogueCourse("MATH 501").courseName;
const csen503 = catalogueCourse("CSEN 503").courseName;

interface CatalogueEntry {
    courseName: string;
    creditHours: number;
    lecturer: string;
    assistant: string;
}

// Names and credit hours follow the course catalogue (courses.seed.ts).
function staffed(courseCode: string, lecturer: string, assistant: string): CatalogueEntry {
    const { courseName, creditHours } = catalogueCourse(courseCode);
    return { courseName, creditHours, lecturer, assistant };
}

export const catalogue: Record<string, CatalogueEntry> = {
    "CSEN 301": staffed("CSEN 301", "Dr. Nada Sharaf", "Eng. Omar Fathy"),
    "MATH 301": staffed("MATH 301", "Dr. Hassan Zidan", "Eng. Mariam Saleh"),
    "ELCT 301": staffed("ELCT 301", "Dr. Ayman Bahaa", "Eng. Youssef Kamal"),
    "CSEN 501": staffed("CSEN 501", "Dr. Wael Fouad", "Eng. Salma Hany"),
    "MATH 501": staffed("MATH 501", "Dr. Amr Elhelw", "Eng. Nourhan Adel"),
    "CSEN 503": staffed("CSEN 503", "Dr. Tallal Rashad", "Eng. Karim Mostafa"),
    // Only used by the swap seed, to build a group with one subject too many.
    "CSEN 401": staffed("CSEN 401", "Dr. Sherif Aly", "Eng. Hana Gamal"),
};

/** Lectures are taught by the course lecturer, tutorials and labs by the TA. */
export function instructorFor(courseCode: string, sessionType: SessionType): string | undefined {
    const entry = catalogue[courseCode];
    if (!entry) return undefined;
    return sessionType === "lecture" ? entry.lecturer : entry.assistant;
}

function registeredCoursesFor(required: IRequiredSession[]): IRegisteredCourse[] {
    const codes = [...new Set(required.map((session) => session.courseCode))];
    return codes.flatMap((courseCode) => {
        const entry = catalogue[courseCode];
        if (!entry) return [];
        return [{ courseCode, courseName: entry.courseName, creditHours: entry.creditHours }];
    });
}

function meeting(
    overrides: Partial<IScheduleMeeting> &
        Pick<IScheduleMeeting, "courseCode" | "courseName" | "sessionType" | "day" | "location">,
): IScheduleMeeting {
    return {
        groupNumber: 1,
        startTime: "08:15",
        endTime: "09:45",
        instructor: instructorFor(overrides.courseCode, overrides.sessionType),
        ...overrides,
    };
}

const normalRequired: IRequiredSession[] = [
    { courseCode: "CSEN 301", courseName: csen301, sessionType: "lecture", slotCount: 1 },
    { courseCode: "CSEN 301", courseName: csen301, sessionType: "tutorial", slotCount: 1 },
    { courseCode: "CSEN 301", courseName: csen301, sessionType: "lab", slotCount: 1 },
    { courseCode: "MATH 301", courseName: math301, sessionType: "lecture", slotCount: 2 },
    { courseCode: "MATH 301", courseName: math301, sessionType: "tutorial", slotCount: 2 },
    { courseCode: "ELCT 301", courseName: elct301, sessionType: "lecture", slotCount: 1 },
    { courseCode: "ELCT 301", courseName: elct301, sessionType: "tutorial", slotCount: 1 },
    { courseCode: "ELCT 301", courseName: elct301, sessionType: "lab", slotCount: 1 },
];

const normalMeetings: IScheduleMeeting[] = [
    meeting({
        courseCode: "CSEN 301",
        courseName: csen301,
        sessionType: "lecture",
        day: "Sunday",
        location: "H1",
    }),
    meeting({
        courseCode: "MATH 301",
        courseName: math301,
        sessionType: "lecture",
        groupNumber: 1,
        day: "Sunday",
        startTime: "10:00",
        endTime: "11:30",
        location: "H2",
    }),
    meeting({
        courseCode: "ELCT 301",
        courseName: elct301,
        sessionType: "lecture",
        groupNumber: 2,
        day: "Sunday",
        startTime: "12:00",
        endTime: "13:30",
        location: "H3",
    }),
    meeting({
        courseCode: "CSEN 301",
        courseName: csen301,
        sessionType: "tutorial",
        day: "Monday",
        location: "C7.201",
    }),
    meeting({
        courseCode: "MATH 301",
        courseName: math301,
        sessionType: "tutorial",
        day: "Monday",
        startTime: "10:00",
        endTime: "11:30",
        location: "C2.104",
    }),
    meeting({
        courseCode: "ELCT 301",
        courseName: elct301,
        sessionType: "tutorial",
        groupNumber: 2,
        day: "Monday",
        startTime: "12:00",
        endTime: "13:30",
        location: "C4.102",
    }),
    meeting({
        courseCode: "CSEN 301",
        courseName: csen301,
        sessionType: "lab",
        day: "Wednesday",
        startTime: "08:15",
        endTime: "10:15",
        location: "B3.101",
    }),
    meeting({
        courseCode: "MATH 301",
        courseName: math301,
        sessionType: "lecture",
        groupNumber: 2,
        day: "Wednesday",
        startTime: "10:30",
        endTime: "12:00",
        location: "H2",
    }),
    meeting({
        courseCode: "ELCT 301",
        courseName: elct301,
        sessionType: "lab",
        groupNumber: 2,
        day: "Wednesday",
        startTime: "12:15",
        endTime: "14:15",
        location: "B1.201",
    }),
    meeting({
        courseCode: "MATH 301",
        courseName: math301,
        sessionType: "tutorial",
        groupNumber: 2,
        day: "Thursday",
        location: "C2.105",
    }),
];

const advisingRequired: IRequiredSession[] = [
    { courseCode: "CSEN 501", courseName: csen501, sessionType: "lecture", slotCount: 1 },
    { courseCode: "CSEN 501", courseName: csen501, sessionType: "tutorial", slotCount: 1 },
    { courseCode: "CSEN 501", courseName: csen501, sessionType: "lab", slotCount: 1 },
    { courseCode: "MATH 501", courseName: math501, sessionType: "lecture", slotCount: 1 },
    { courseCode: "MATH 501", courseName: math501, sessionType: "tutorial", slotCount: 1 },
    { courseCode: "CSEN 503", courseName: csen503, sessionType: "lecture", slotCount: 1 },
    { courseCode: "CSEN 503", courseName: csen503, sessionType: "tutorial", slotCount: 1 },
];

const advisingCompleteMeetings: IScheduleMeeting[] = [
    meeting({
        courseCode: "CSEN 501",
        courseName: csen501,
        sessionType: "lecture",
        day: "Sunday",
        location: "H4",
    }),
    meeting({
        courseCode: "MATH 501",
        courseName: math501,
        sessionType: "lecture",
        day: "Sunday",
        startTime: "10:00",
        endTime: "11:30",
        location: "H5",
    }),
    meeting({
        courseCode: "CSEN 501",
        courseName: csen501,
        sessionType: "tutorial",
        day: "Monday",
        location: "C3.110",
    }),
    meeting({
        courseCode: "CSEN 503",
        courseName: csen503,
        sessionType: "lecture",
        day: "Monday",
        startTime: "10:00",
        endTime: "11:30",
        location: "H6",
    }),
    meeting({
        courseCode: "CSEN 501",
        courseName: csen501,
        sessionType: "lab",
        day: "Wednesday",
        startTime: "08:15",
        endTime: "10:15",
        location: "B3.104",
    }),
    meeting({
        courseCode: "MATH 501",
        courseName: math501,
        sessionType: "tutorial",
        day: "Wednesday",
        startTime: "10:30",
        endTime: "12:00",
        location: "C2.201",
    }),
    meeting({
        courseCode: "CSEN 503",
        courseName: csen503,
        sessionType: "tutorial",
        day: "Thursday",
        location: "C6.102",
    }),
];

const DAY_MS = 24 * 60 * 60_000;

/**
 * The current term's dates, relative to when the seed runs so they never go stale.
 * A missing advising or swap deadline counts as CLOSED (isBeforeDeadline), which
 * blocks every student action ("The advising deadline has passed"), so the seed
 * always gives the term open deadlines. They are 30 days out: further than the
 * 48-hour reminder window of Req 121, so no reminder fires until a test moves the
 * deadline (`npm run revert -- 121`).
 */
function currentTermDates(now = Date.now()) {
    return {
        termStart: new Date(now - 45 * DAY_MS),
        teachingStart: new Date(now - 30 * DAY_MS),
        teachingEnd: new Date(now + 90 * DAY_MS),
        termEnd: new Date(now + 105 * DAY_MS),
        advisingDeadline: new Date(now + 30 * DAY_MS),
        swapDeadline: new Date(now + 30 * DAY_MS),
    };
}

export async function seedCurrentTerm(): Promise<Types.ObjectId> {
    // Clear the existing current term first.
    await AcademicTerm.updateMany(
        { isActive: true },
        { $set: { isActive: false } },
    );

   
    const term = await AcademicTerm.findOneAndUpdate(
        { academicYear: "2025/2026", season: "Winter" },
        {
            name: "Winter 2025",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
            ...currentTermDates(),
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    await AcademicTerm.updateMany({ _id: { $ne: term._id } }, { isActive: false });
    return term._id;
}

export async function seedStudentSchedules(input: {
    termId: Types.ObjectId;
    normalStudentId: Types.ObjectId;
    advisingReadyId: Types.ObjectId;
    advisingDraftId: Types.ObjectId;
    advisingCompleteDraftId: Types.ObjectId;
}): Promise<void> {
    await StudentSchedule.findOneAndUpdate(
        { studentId: input.normalStudentId, termId: input.termId },
        {
            studentId: input.normalStudentId,
            termId: input.termId,
            kind: "standard",
            status: "processed",
            studyGroup: "G1",
            blockingIssues: [],
            registeredCourses: registeredCoursesFor(normalRequired),
            requiredSessions: normalRequired,
            meetings: normalMeetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    await StudentSchedule.findOneAndUpdate(
        { studentId: input.advisingReadyId, termId: input.termId },
        {
            studentId: input.advisingReadyId,
            termId: input.termId,
            kind: "advising",
            status: "ready_for_review",
            blockingIssues: [],
            registeredCourses: registeredCoursesFor(advisingRequired),
            requiredSessions: advisingRequired,
            meetings: advisingCompleteMeetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    await StudentSchedule.findOneAndUpdate(
        { studentId: input.advisingDraftId, termId: input.termId },
        {
            studentId: input.advisingDraftId,
            termId: input.termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [
                "CSEN 503 lecture clashes with MATH 501 lecture",
                "CSEN 501 lab is not assigned",
            ],
            registeredCourses: registeredCoursesFor(advisingRequired),
            requiredSessions: advisingRequired,
            meetings: advisingCompleteMeetings
                .filter((item) => !(item.courseCode === "CSEN 501" && item.sessionType === "lab"))
                .map((item) =>
                    item.courseCode === "CSEN 503" && item.sessionType === "lecture"
                        ? { ...item, day: "Sunday" as const, startTime: "10:00", endTime: "11:30" }
                        : item,
                ),
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    // A finished draft the advisor can still release to the student.
    await StudentSchedule.findOneAndUpdate(
        { studentId: input.advisingCompleteDraftId, termId: input.termId },
        {
            studentId: input.advisingCompleteDraftId,
            termId: input.termId,
            kind: "advising",
            status: "draft",
            blockingIssues: [],
            registeredCourses: registeredCoursesFor(advisingRequired),
            requiredSessions: advisingRequired,
            meetings: advisingCompleteMeetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
}

const SLOT_TIMES: [string, string][] = [
    ["08:15", "09:45"],
    ["10:00", "11:30"],
    ["11:45", "13:15"],
    ["13:45", "15:15"],
    ["15:45", "17:15"],
];

const LECTURERS = ["Dr. Rimon Elias", "Dr. Mervat Abuelkheir", "Dr. Haythem Ismail", "Dr. Aysha ElSafty", "Dr. Mohamed Karam"];
const ASSISTANTS = ["Eng. Farida Hamdy", "Eng. Ali Sameh", "Eng. Habiba Nabil", "Eng. Tarek Saad", "Eng. Dina Mounir"];

function roomFor(sessionType: SessionType, index: number): string {
    if (sessionType === "lecture") return `H${(index % 18) + 1}`;
    if (sessionType === "tutorial") return `C${(index % 7) + 1}.${201 + (index % 15)}`;
    return `B${(index % 4) + 1}.${101 + (index % 10)}`;
}

/**
 * An advising schedule for the given courses. Session counts follow the
 * curriculum hours (2 hours = 1 session); sessions are spread across the
 * teaching week without clashes. `unassigned` sessions are left off the
 * timetable so a draft can show missing slots.
 */
export async function seedAdvisingSchedule(input: {
    studentId: Types.ObjectId;
    termId: Types.ObjectId;
    status: "draft" | "ready_for_review" | "processed";
    courseCodes: string[];
    blockingIssues?: string[];
    unassigned?: { courseCode: string; sessionType: SessionType }[];
}): Promise<void> {
    const required: IRequiredSession[] = [];
    const meetings: IScheduleMeeting[] = [];
    let slot = 0;

    input.courseCodes.forEach((courseCode, courseIndex) => {
        const course = catalogueCourse(courseCode);
        const [lectureHours, tutorialHours, labHours] = course.hours;
        const counts: [SessionType, number][] = [
            ["lecture", Math.ceil(lectureHours / 2)],
            ["tutorial", Math.ceil(tutorialHours / 2)],
            ["lab", Math.ceil(labHours / 2)],
        ];

        for (const [sessionType, slotCount] of counts) {
            if (slotCount === 0) continue;
            required.push({ courseCode, courseName: course.courseName, sessionType, slotCount });

            const skipped = input.unassigned?.some(
                (item) => item.courseCode === courseCode && item.sessionType === sessionType,
            );
            if (skipped) continue;

            for (let group = 1; group <= slotCount; group += 1) {
                const times = SLOT_TIMES[Math.floor(slot / TEACHING_DAYS.length)];
                if (!times) throw new Error(`Too many sessions to fit a week: ${input.courseCodes.join(", ")}`);
                const [startTime, endTime] = times;

                meetings.push({
                    courseCode,
                    courseName: course.courseName,
                    sessionType,
                    groupNumber: group,
                    day: TEACHING_DAYS[slot % TEACHING_DAYS.length]!,
                    startTime,
                    endTime,
                    location: roomFor(sessionType, slot),
                    instructor:
                        instructorFor(courseCode, sessionType) ??
                        (sessionType === "lecture" ? LECTURERS : ASSISTANTS)[courseIndex % 5],
                });
                slot += 1;
            }
        }
    });

    await StudentSchedule.findOneAndUpdate(
        { studentId: input.studentId, termId: input.termId },
        {
            studentId: input.studentId,
            termId: input.termId,
            kind: "advising",
            status: input.status,
            blockingIssues: input.blockingIssues ?? [],
            registeredCourses: input.courseCodes.map((courseCode) => {
                const { courseName, creditHours } = catalogueCourse(courseCode);
                return { courseCode, courseName, creditHours };
            }),
            requiredSessions: required,
            meetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
    );
}

/** Removes this term's schedules for students who should have none yet. */
export async function clearSchedules(studentIds: Types.ObjectId[], termId: Types.ObjectId): Promise<void> {
    await StudentSchedule.deleteMany({ studentId: { $in: studentIds }, termId });
}
