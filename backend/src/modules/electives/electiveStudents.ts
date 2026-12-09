import { User } from "../users/User.js";
import { ElectiveSelection, type ElectiveSelectionDocument } from "./ElectiveSelection.js";
import { ElectiveSurveyResponse } from "./ElectiveSurveyResponse.js";
import { ElectiveRefusal, SEASON_OF_SEMESTER, type ElectiveWindowState } from "./electiveEligibility.js";
import { currentWindow, ELECTIVE_SEMESTERS } from "./electives.service.js";

/** Req 140: the survey as the Coordinator sees it. */
export type SurveyStatus = "not_started" | "draft" | "submitted" | "skipped";

/** Req 141: what the list can be searched and filtered by. All optional, combined with AND. */
export interface ElectiveStudentFilters {
    /** Student ID, full name or GUC email. */
    search?: string;
    studentType?: string;
    major?: string;
    semester?: string;
    /** An Advisor's id, or "none" for students without one. */
    advisor?: string;
    survey?: string;
    status?: string;
    /** A course code among the student's choices. */
    elective?: string;
}

export interface ElectiveStudentRow {
    id: string;
    studentId: string;
    fullName: string;
    email: string;
    studentType: "Normal" | "Advising";
    major: string;
    semester: number;
    advisor: { id: string; fullName: string } | null;
    surveyStatus: SurveyStatus;
    /** Req 137: Not Started, Survey Completed, then the selection's own status. */
    status: string;
    /** The ranked choices that still count (not withdrawn). */
    electives: { courseCode: string; courseName: string; status: string }[];
    updatedAt: Date | null;
}

const STATE_OF: Record<string, ElectiveWindowState> = {
    not_configured: "not-configured",
    upcoming: "not-open",
    open: "open",
    closed: "closed",
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Req 137: the furthest step a student has reached. */
export function selectionStatus(selection: ElectiveSelectionDocument | undefined, survey: SurveyStatus): string {
    if (selection) return selection.status;
    return survey === "submitted" ? "Survey Completed" : "Not Started";
}

/**
 * Req 140-141: every Normal and Advising Student in the 9th or 10th semester,
 * with their survey status, ranked choices and selection status in the active
 * term, searched and filtered as asked. Also the values the filters offer.
 */
export async function listElectiveStudents(filters: ElectiveStudentFilters = {}) {
    const current = await currentWindow();
    if (!current) throw new ElectiveRefusal(409, "There is no active academic term.");
    const termId = current.term._id;

    const query: Record<string, unknown> = {
        role: { $in: ["Normal Student", "Advising Student"] },
        "student.currentSemester": { $in: [...ELECTIVE_SEMESTERS] },
    };
    const students = await User.find(query).select("fullName email role student").sort({ "student.studentId": 1 });

    const ids = students.map((student) => student._id);
    const advisorIds = students.map((s) => s.student?.assignedAdvisorId).filter((id) => !!id);
    const [selections, surveys, advisorUsers] = await Promise.all([
        ElectiveSelection.find({ term: termId, student: { $in: ids } }),
        ElectiveSurveyResponse.find({ term: termId, student: { $in: ids } }).select("student status"),
        User.find({ _id: { $in: advisorIds } }).select("fullName"),
    ]);
    const advisorName = new Map(advisorUsers.map((a) => [a._id.toString(), a.fullName]));
    const selectionOf = new Map(selections.map((s) => [s.student.toString(), s]));
    const surveyOf = new Map(surveys.map((s) => [s.student.toString(), s.status as SurveyStatus]));

    const all: ElectiveStudentRow[] = students.map((user) => {
        const profile = user.student!;
        const advisorId = profile.assignedAdvisorId?.toString();
        const advisor = advisorId ? { id: advisorId, fullName: advisorName.get(advisorId) ?? "Unknown advisor" } : null;
        const selection = selectionOf.get(user._id.toString());
        const surveyStatus = surveyOf.get(user._id.toString()) ?? "not_started";
        return {
            id: user._id.toString(),
            studentId: profile.studentId,
            fullName: user.fullName,
            email: user.email,
            studentType: user.role === "Advising Student" ? "Advising" : "Normal",
            major: profile.major,
            semester: profile.currentSemester,
            advisor,
            surveyStatus,
            status: selectionStatus(selection, surveyStatus),
            electives:
                selection && selection.status !== "Withdrawn"
                    ? selection.choices
                          .filter((c) => c.status !== "withdrawn")
                          .map((c) => ({ courseCode: c.courseCode, courseName: c.courseName, status: c.status }))
                    : [],
            updatedAt: selection?.updatedAt ?? null,
        };
    });

    const search = filters.search?.trim().toLowerCase();
    const searchRegex = search ? new RegExp(escapeRegex(search), "i") : null;
    const rows = all.filter(
        (row) =>
            (!searchRegex ||
                searchRegex.test(row.studentId) ||
                searchRegex.test(row.fullName) ||
                searchRegex.test(row.email)) &&
            (!filters.studentType || row.studentType === filters.studentType) &&
            (!filters.major || row.major === filters.major) &&
            (!filters.semester || String(row.semester) === filters.semester) &&
            (!filters.advisor ||
                (filters.advisor === "none" ? row.advisor === null : row.advisor?.id === filters.advisor)) &&
            (!filters.survey || row.surveyStatus === filters.survey) &&
            (!filters.status || row.status === filters.status) &&
            (!filters.elective || row.electives.some((e) => e.courseCode === filters.elective)),
    );

    // The filter choices come from everyone in the list, not just the matches.
    const advisors = new Map<string, string>();
    const electives = new Map<string, string>();
    for (const row of all) {
        if (row.advisor) advisors.set(row.advisor.id, row.advisor.fullName);
        for (const e of row.electives) electives.set(e.courseCode, e.courseName);
    }
    // Req 143: Normal Students in this season with no choices, for auto-assign.
    const notSubmitted = new Set(["Not Started", "Survey Completed", "Withdrawn"]);
    const waiting = all.filter(
        (row) =>
            row.studentType === "Normal" &&
            SEASON_OF_SEMESTER[row.semester] === current.term.season &&
            notSubmitted.has(row.status),
    ).length;

    return {
        term: { id: termId.toString(), name: current.term.name },
        autoAssign: { ready: current.status === "closed", students: waiting },
        window: {
            state: STATE_OF[current.status] ?? "not-configured",
            opensAt: current.window?.opensAt ?? null,
            closesAt: current.window?.closesAt ?? null,
        },
        total: all.length,
        rows,
        options: {
            majors: [...new Set(all.map((row) => row.major))].sort(),
            advisors: [...advisors].map(([id, fullName]) => ({ id, fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName)),
            electives: [...electives].map(([courseCode, courseName]) => ({ courseCode, courseName })).sort((a, b) =>
                a.courseCode.localeCompare(b.courseCode),
            ),
        },
    };
}
