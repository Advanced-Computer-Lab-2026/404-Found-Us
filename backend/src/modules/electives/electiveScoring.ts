import type { IElectiveProfile } from "../courses/Course.js";

/**
 * Req 133: how well an elective suits a student, from three aspects:
 *   1. survey match: the student's survey answers against the elective's attributes;
 *   2. academic fit: grades in the elective's prerequisites and related courses;
 *   3. enrollment priority: electives the faculty wants filled.
 * Pure functions only, so the rules can be tested without a database.
 */

export const WEIGHTS = { survey: 0.4, academic: 0.4, priority: 0.2 } as const;
/** An offering below this share of its capacity counts as a priority elective. */
export const PRIORITY_FILL_RATE = 0.4;

/** GUC grade scale: lower is better, 0.7 (A+) to 5.0 (F). */
const GRADE_POINTS: Record<string, number> = {
    "A+": 0.7,
    A: 1.0,
    "A-": 1.3,
    "B+": 1.7,
    B: 2.0,
    "B-": 2.3,
    "C+": 2.7,
    C: 3.0,
    "C-": 3.3,
    "D+": 3.7,
    D: 4.0,
    F: 5.0,
};
/** B+ or better reads as a strong grade; C or worse as a weak one. */
const STRONG_GRADE = 1.7;
const WEAK_GRADE = 3.0;

export function gradePoints(grade: string | undefined): number | null {
    if (!grade) return null;
    const trimmed = grade.trim().toUpperCase();
    if (trimmed in GRADE_POINTS) return GRADE_POINTS[trimmed]!;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric >= 0.7 && numeric <= 5 ? numeric : null;
}

/** 1 for the best mark on the GUC scale, 0 for a fail. */
function pointsToFit(points: number): number {
    return Math.min(1, Math.max(0, (5 - points) / 4.3));
}

export interface HistoryEntry {
    status: "completed" | "current" | "failed" | "unattended";
    grade?: string;
}

export interface SurveyQuestionInput {
    key: string;
    reasonLabel: string;
    options: { value: string; label: string; attributes: string[] }[];
}

export interface ScoringInput {
    courseCode: string;
    prerequisites: string[];
    profile?: IElectiveProfile;
    capacity: number;
    enrolled: number;
    flaggedPriority: boolean;
}

export interface StudentContext {
    /** Latest record per course code. */
    history: Map<string, HistoryEntry>;
    courseNames: Map<string, string>;
    gpa?: number;
    /** Only a submitted survey counts; null when there is none. */
    survey: { questions: SurveyQuestionInput[]; answers: Map<string, string[]> } | null;
}

export interface ElectiveScore {
    score: number;
    parts: { survey: number | null; academic: number; priority: number };
    isPriority: boolean;
    isFull: boolean;
    /** Why it suits the student, in plain words. */
    reasons: string[];
    /** What speaks against it. */
    cautions: string[];
}

export function electiveAttributes(profile: IElectiveProfile | undefined): Set<string> {
    if (!profile) return new Set();
    return new Set([
        ...profile.topicAreas.map((topic) => `topic:${topic}`),
        `teaching:${profile.teachingStyle}`,
        `assessment:${profile.assessmentStyle}`,
        `workload:${profile.workload}`,
    ]);
}

function surveyMatch(
    attributes: Set<string>,
    profile: IElectiveProfile | undefined,
    survey: StudentContext["survey"],
    reasons: string[],
    cautions: string[],
): number | null {
    if (!survey) return null;
    let considered = 0;
    let matched = 0;
    for (const question of survey.questions) {
        const chosen = new Set(survey.answers.get(question.key) ?? []);
        const options = question.options.filter(
            (option) => chosen.has(option.value) && option.attributes.length > 0,
        );
        if (options.length === 0) continue;
        considered += 1;
        const hit = options.find((option) => option.attributes.some((a) => attributes.has(a)));
        if (hit) {
            matched += 1;
            reasons.push(`${question.reasonLabel}: ${hit.label.toLowerCase()}`);
        } else if (
            profile &&
            options.some((o) => o.attributes.some((a) => a.startsWith("workload:")))
        ) {
            cautions.push(
                `Its workload is ${profile.workload}; you asked for ${options[0]!.label.toLowerCase()}`,
            );
        }
    }
    return considered === 0 ? null : matched / considered;
}

function academicFit(
    input: ScoringInput,
    student: StudentContext,
    reasons: string[],
    cautions: string[],
): number {
    const related = [
        ...new Set([...input.prerequisites, ...(input.profile?.relatedCourses ?? [])]),
    ];
    const fits: number[] = [];
    let best: { code: string; grade: string; points: number } | null = null;
    for (const code of related) {
        const entry = student.history.get(code);
        if (!entry) continue;
        const name = student.courseNames.get(code);
        const label = name ? `${code} ${name}` : code;
        if (entry.status === "failed") {
            fits.push(0);
            cautions.push(`You failed ${label}, a related course`);
            continue;
        }
        if (entry.status !== "completed") continue;
        const points = gradePoints(entry.grade);
        if (points === null) continue;
        fits.push(pointsToFit(points));
        if (points <= STRONG_GRADE && (!best || points < best.points)) {
            best = { code: label, grade: entry.grade!.trim(), points };
        }
        if (points >= WEAK_GRADE)
            cautions.push(`Your grade in ${label} was ${entry.grade!.trim()}`);
    }
    if (best) reasons.push(`You scored ${best.grade} in ${best.code}`);
    if (fits.length > 0) return fits.reduce((sum, fit) => sum + fit, 0) / fits.length;
    // Nothing related on record: the student's GPA says the most, else stay neutral.
    return student.gpa !== undefined && Number.isFinite(student.gpa)
        ? pointsToFit(student.gpa)
        : 0.5;
}

export function scoreElective(input: ScoringInput, student: StudentContext): ElectiveScore {
    const reasons: string[] = [];
    const cautions: string[] = [];
    const attributes = electiveAttributes(input.profile);

    const survey = surveyMatch(attributes, input.profile, student.survey, reasons, cautions);
    const academic = academicFit(input, student, reasons, cautions);

    const remaining = input.capacity - input.enrolled;
    const isFull = remaining <= 0;
    const fillRate = input.capacity > 0 ? input.enrolled / input.capacity : 1;
    const isPriority = input.flaggedPriority || fillRate < PRIORITY_FILL_RATE;
    const priority = isPriority && !isFull ? 1 : 0;
    // Enrollment priority is internal: it raises the score but never appears as a
    // reason, so no one is told which electives the faculty wants filled.
    if (isFull) cautions.unshift("No seats left");

    // Without a survey, academic fit and priority keep their relative weight.
    const weighted =
        survey === null
            ? (WEIGHTS.academic * academic + WEIGHTS.priority * priority) /
              (WEIGHTS.academic + WEIGHTS.priority)
            : WEIGHTS.survey * survey + WEIGHTS.academic * academic + WEIGHTS.priority * priority;

    return {
        score: Math.round(weighted * 100),
        parts: {
            survey: survey === null ? null : Math.round(survey * 100),
            academic: Math.round(academic * 100),
            priority,
        },
        isPriority,
        isFull,
        reasons,
        cautions,
    };
}

/**
 * The score's parts as shown to people. Enrollment priority is never shown, so
 * its share is folded into the visible parts: the shown parts always average
 * exactly to the score (academic record first, then the survey), and nothing
 * on screen gives the hidden boost away.
 */
export function visibleParts(scoring: Pick<ElectiveScore, "score" | "parts">): {
    survey: number | null;
    academic: number;
} {
    const { score } = scoring;
    const survey = scoring.parts.survey;
    if (survey === null) return { survey: null, academic: score };
    // Survey and academic carry equal weight, so together they must make 2 × score.
    const needed = 2 * score;
    const academic = Math.min(100, Math.max(0, needed - survey));
    return { survey: Math.min(100, Math.max(0, needed - academic)), academic };
}

/**
 * Orders scored electives best first. Electives with seats get a rank; the top
 * `electivesRequired * 2` of them are marked recommended. Full ones come last.
 */
export function rankElectives<T extends { courseCode: string; scoring: ElectiveScore }>(
    electives: T[],
    electivesRequired: number,
): (T & { rank: number | null; recommended: boolean })[] {
    const sorted = [...electives].sort(
        (a, b) =>
            Number(a.scoring.isFull) - Number(b.scoring.isFull) ||
            b.scoring.score - a.scoring.score ||
            a.courseCode.localeCompare(b.courseCode),
    );
    const shortlist = Math.max(1, electivesRequired * 2);
    let rank = 0;
    return sorted.map((elective) => {
        if (elective.scoring.isFull) return { ...elective, rank: null, recommended: false };
        rank += 1;
        return { ...elective, rank, recommended: rank <= shortlist };
    });
}
