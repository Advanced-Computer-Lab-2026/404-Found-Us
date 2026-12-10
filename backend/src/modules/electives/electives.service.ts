import type mongoose from "mongoose";
import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { CourseOffering, type ICourseOffering } from "../offerings/CourseOffering.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";
import type { ICourse } from "../courses/Course.js";
import { isStudentRole, type UserDocument } from "../users/User.js";
import { ElectiveWindow, type ElectiveWindowDocument } from "./ElectiveWindow.js";
import { ElectivePriority } from "./ElectivePriority.js";
import {
    ElectiveSurveyQuestion,
    type ElectiveSurveyQuestionDocument,
} from "./ElectiveSurveyQuestion.js";
import {
    ElectiveSurveyResponse,
    type ElectiveSurveyResponseDocument,
    type ISurveyAnswer,
} from "./ElectiveSurveyResponse.js";
import {
    rankElectives,
    scoreElective,
    visibleParts,
    type HistoryEntry,
    type StudentContext,
} from "./electiveScoring.js";

/** Curriculum placeholders for an elective slot, such as "ELEC 9-I". */
const ELECTIVE_PLACEHOLDER = /^ELEC\b/i;

/** Req 129-143: only students in these semesters choose electives. */
export const ELECTIVE_SEMESTERS = [9, 10] as const;

export class ElectiveError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

export function isElectiveStudent(user: UserDocument): boolean {
    return (
        isStudentRole(user.role) &&
        Boolean(user.student) &&
        (ELECTIVE_SEMESTERS as readonly number[]).includes(user.student!.currentSemester)
    );
}

export type WindowStatus = "not_configured" | "upcoming" | "open" | "closed";

export interface CurrentWindow {
    term: AcademicTermDocument;
    window: ElectiveWindowDocument | null;
    status: WindowStatus;
}

/** The active term's elective window, or null when no term is active. */
export async function currentWindow(now = new Date()): Promise<CurrentWindow | null> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) return null;
    const window = await ElectiveWindow.findOne({ term: term._id });
    if (!window) return { term, window: null, status: "not_configured" };
    const status = now < window.opensAt ? "upcoming" : now > window.closesAt ? "closed" : "open";
    return { term, window, status };
}

/** The window of the active term, failing with the reason when there is none. */
export async function requireWindow(): Promise<CurrentWindow & { window: ElectiveWindowDocument }> {
    const current = await currentWindow();
    if (!current) throw new ElectiveError(404, "There is no active academic term.");
    if (!current.window) {
        throw new ElectiveError(404, "Elective selection is not set up for this term.");
    }
    return current as CurrentWindow & { window: ElectiveWindowDocument };
}

/**
 * Seats in an offering. Every student sits in one tutorial, so the tutorials'
 * capacities add up to the offering's; a lecture group without tutorials counts
 * its first lecture instead. Once a student has taken a seat (Req 136-137) the
 * offering keeps its own count in electiveSeats, which wins from then on.
 */
export function offeringSeats(offering: Pick<ICourseOffering, "groups" | "electiveSeats">): {
    capacity: number;
    enrolled: number;
} {
    if (offering.electiveSeats) {
        return { capacity: offering.electiveSeats.capacity, enrolled: offering.electiveSeats.taken };
    }
    let capacity = 0;
    let enrolled = 0;
    for (const group of offering.groups ?? []) {
        const sessions =
            group.tutorials.length > 0
                ? group.tutorials.map(
                      (tutorial) => tutorial.tutorialSlots[0] ?? tutorial.labSlots[0],
                  )
                : [group.lectureSlots[0]];
        for (const session of sessions) {
            if (!session) continue;
            capacity += session.maxCapacity;
            enrolled += session.assignedCount;
        }
    }
    return { capacity, enrolled };
}

/** A student's academic history: the best record per course code (a pass outranks a fail). */
export async function studentHistory(
    studentId: mongoose.Types.ObjectId,
    session?: mongoose.ClientSession,
) {
    const records = await AcademicRecord.find({ student: studentId })
        .populate<{
            course: Pick<ICourse, "courseCode" | "courseName"> | null;
        }>("course", "courseCode courseName")
        .session(session ?? null);
    const precedence: Record<HistoryEntry["status"], number> = {
        completed: 3,
        current: 2,
        failed: 1,
        unattended: 0,
    };
    const history = new Map<string, HistoryEntry>();
    const courseNames = new Map<string, string>();
    for (const record of records) {
        if (!record.course) continue;
        const code = record.course.courseCode;
        courseNames.set(code, record.course.courseName);
        const known = history.get(code);
        if (!known || precedence[record.status] > precedence[known.status]) {
            history.set(code, { status: record.status, grade: record.grade });
        }
    }
    return { history, courseNames };
}

export async function activeQuestions(): Promise<ElectiveSurveyQuestionDocument[]> {
    return ElectiveSurveyQuestion.find({ isActive: true }).sort({ order: 1 });
}

export async function findResponse(
    studentId: mongoose.Types.ObjectId,
    termId: mongoose.Types.ObjectId,
): Promise<ElectiveSurveyResponseDocument | null> {
    return ElectiveSurveyResponse.findOne({ student: studentId, term: termId });
}

export interface ElectiveView {
    courseCode: string;
    courseName: string;
    creditHours: number;
    description: string;
    topicAreas: string[];
    teachingStyle: string | null;
    assessmentStyle: string | null;
    workload: string | null;
    prerequisites: {
        courseCode: string;
        courseName: string | null;
        grade: string | null;
        status: string | null;
    }[];
    seats: { capacity: number; remaining: number };
    isFull: boolean;
    score: number;
    parts: { survey: number | null; academic: number };
    reasons: string[];
    cautions: string[];
    rank: number | null;
    recommended: boolean;
}

/**
 * Req 132: whether a student may take this published offering as an elective.
 * Shared by the recommendations (Req 132-135) and the selection (Req 136-137),
 * so both always offer the same electives.
 */
export function isEligibleElective(
    offering: Pick<ICourseOffering, "eligibleGroups"> & {
        course: Pick<ICourse, "courseType" | "courseCode" | "prerequisites"> | null;
    },
    profile: { major: string; currentSemester: number },
    history: Map<string, HistoryEntry>,
): boolean {
    const course = offering.course;
    if (!course || course.courseType !== "elective") return false;
    // "ELEC 9-I" and the like stand for an elective slot in the curriculum, not a course.
    if (ELECTIVE_PLACEHOLDER.test(course.courseCode)) return false;
    if (!isOfferingEligible(offering.eligibleGroups, profile.major, profile.currentSemester)) {
        return false;
    }
    const taken = history.get(course.courseCode)?.status;
    if (taken === "completed" || taken === "current") return false;
    return course.prerequisites.every((code) => history.get(code)?.status === "completed");
}

/**
 * Req 132-133: the electives a student may take in the window's term, scored
 * and ranked. Excludes electives already completed or in progress, electives
 * with an unmet prerequisite and offerings not published for the student's
 * major and semester.
 */
export async function studentElectives(
    student: UserDocument,
    current: CurrentWindow & { window: ElectiveWindowDocument },
): Promise<{ electives: ElectiveView[]; surveyUsed: boolean }> {
    const profile = student.student!;
    const [offerings, { history, courseNames }, questions, response] = await Promise.all([
        CourseOffering.find({ term: current.term._id, isPublished: true }).populate<{
            course: ICourse & { _id: mongoose.Types.ObjectId };
        }>("course"),
        studentHistory(student._id),
        activeQuestions(),
        findResponse(student._id, current.term._id),
    ]);

    const candidates = offerings.filter((offering) =>
        isEligibleElective(offering, profile, history),
    );

    const priorities = new Map(
        (await ElectivePriority.find({ offering: { $in: candidates.map((o) => o._id) } })).map(
            (entry) => [String(entry.offering), entry.isPriority],
        ),
    );

    const surveyUsed = response?.status === "submitted";
    const context: StudentContext = {
        history,
        courseNames,
        gpa: profile.gpa,
        survey: surveyUsed
            ? {
                  questions: questions.map((question) => ({
                      key: question.key,
                      reasonLabel: question.reasonLabel,
                      options: question.options,
                  })),
                  answers: new Map(
                      response!.answers.map((answer) => [answer.questionKey, answer.values]),
                  ),
              }
            : null,
    };

    const scored = candidates.map((offering) => {
        const course = offering.course;
        const seats = offeringSeats(offering);
        return {
            courseCode: course.courseCode,
            course,
            seats,
            scoring: scoreElective(
                {
                    courseCode: course.courseCode,
                    prerequisites: course.prerequisites,
                    profile: course.electiveProfile,
                    capacity: seats.capacity,
                    enrolled: seats.enrolled,
                    flaggedPriority: priorities.get(String(offering._id)) ?? false,
                },
                context,
            ),
        };
    });

    const electives = rankElectives(scored, current.window.electivesRequired).map(
        ({ course, seats, scoring, rank, recommended }): ElectiveView => ({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
            description: course.electiveProfile?.description ?? "",
            topicAreas: course.electiveProfile?.topicAreas ?? [],
            teachingStyle: course.electiveProfile?.teachingStyle ?? null,
            assessmentStyle: course.electiveProfile?.assessmentStyle ?? null,
            workload: course.electiveProfile?.workload ?? null,
            prerequisites: course.prerequisites.map((code) => ({
                courseCode: code,
                courseName: courseNames.get(code) ?? null,
                grade: history.get(code)?.grade ?? null,
                status: history.get(code)?.status ?? null,
            })),
            seats: {
                capacity: seats.capacity,
                remaining: Math.max(0, seats.capacity - seats.enrolled),
            },
            isFull: scoring.isFull,
            score: scoring.score,
            // Priority stays internal: it is folded into the parts shown.
            parts: visibleParts(scoring),
            reasons: scoring.reasons,
            cautions: scoring.cautions,
            rank,
            recommended,
        }),
    );
    return { electives, surveyUsed };
}

/** The survey as the student sees it: the questions with their answers. */
export function presentSurvey(
    questions: ElectiveSurveyQuestionDocument[],
    response: ElectiveSurveyResponseDocument | null,
) {
    const answers = new Map((response?.answers ?? []).map((a) => [a.questionKey, a.values]));
    return {
        status: response?.status ?? "not_started",
        submittedAt: response?.submittedAt ?? null,
        updatedAt: response?.updatedAt ?? null,
        questions: questions.map((question) => ({
            key: question.key,
            text: question.text,
            type: question.type,
            required: question.required,
            maxChoices: question.maxChoices ?? null,
            options: question.options.map(({ value, label }) => ({ value, label })),
            answer: answers.get(question.key) ?? [],
        })),
    };
}

/**
 * Req 130: checks answers against the questions. A draft may leave questions
 * out; a submission must answer every required one (and rank every option of a
 * ranking question it answers).
 */
export function validateAnswers(
    questions: ElectiveSurveyQuestionDocument[],
    answers: ISurveyAnswer[],
    submit: boolean,
): ISurveyAnswer[] {
    const byKey = new Map(questions.map((question) => [question.key, question]));
    const cleaned = new Map<string, string[]>();
    for (const answer of answers) {
        const question = byKey.get(answer.questionKey);
        if (!question)
            throw new ElectiveError(400, `Unknown survey question: ${answer.questionKey}`);
        const values = [...new Set(answer.values)];
        const allowed = new Set(question.options.map((option) => option.value));
        if (values.some((value) => !allowed.has(value))) {
            throw new ElectiveError(
                400,
                `"${question.text}" has an answer that is not one of its options.`,
            );
        }
        if ((question.type === "single" || question.type === "rating") && values.length > 1) {
            throw new ElectiveError(400, `"${question.text}" takes one answer.`);
        }
        if (
            question.type === "multiple" &&
            question.maxChoices &&
            values.length > question.maxChoices
        ) {
            throw new ElectiveError(
                400,
                `"${question.text}" takes at most ${question.maxChoices} answers.`,
            );
        }
        if (question.type === "ranking" && values.length > 0 && values.length !== allowed.size) {
            throw new ElectiveError(400, `Rank every option of "${question.text}".`);
        }
        if (values.length > 0) cleaned.set(question.key, values);
    }
    if (submit) {
        const missing = questions.filter(
            (question) => question.required && !cleaned.has(question.key),
        );
        if (missing.length > 0) {
            throw new ElectiveError(
                400,
                `Answer every required question before submitting: ${missing.map((q) => q.text).join("; ")}`,
            );
        }
    }
    return [...cleaned].map(([questionKey, values]) => ({ questionKey, values }));
}
