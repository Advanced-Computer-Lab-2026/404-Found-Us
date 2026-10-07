import type { Types } from "mongoose";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import {
    StudentSchedule,
    type IRequiredSession,
    type IScheduleMeeting,
} from "../modules/schedules/StudentSchedule.js";

function meeting(
    overrides: Partial<IScheduleMeeting> &
        Pick<IScheduleMeeting, "courseCode" | "courseName" | "sessionType" | "day" | "location">,
): IScheduleMeeting {
    return {
        groupNumber: 1,
        startTime: "08:15",
        endTime: "09:45",
        ...overrides,
    };
}

const csen301 = "Data Structures and Algorithms";
const math301 = "Mathematics III";
const elct301 = "Electric Circuits I";
const csen501 = "Database I";
const math501 = "Mathematics V (Discrete Math)";
const csen503 = "Introduction to Communication Networks";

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

export async function seedCurrentTerm(): Promise<Types.ObjectId> {
    // Clear the existing current term first.
    await AcademicTerm.updateMany(
        { isCurrent: true },
        { $set: { isCurrent: false } },
    );

    // Req 57: preferences open when the seed runs and close one week later.
    const advisingDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const term = await AcademicTerm.findOneAndUpdate(
        { academicYear: "2025/2026", season: "Winter" },
        {
            $set: {
                name: "Winter 2025/2026",
                academicYear: "2025/2026",
                season: "Winter",
                isCurrent: true,
                advisingDeadline,
            },
        },
        {
            upsert: true,
            returnDocument: "after",
            setDefaultsOnInsert: true,
        },
    );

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
            blockingIssues: [],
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
            requiredSessions: advisingRequired,
            meetings: advisingCompleteMeetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
}
