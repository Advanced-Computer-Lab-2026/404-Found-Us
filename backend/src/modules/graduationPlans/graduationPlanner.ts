/**
 * Req 103: place every remaining course in the next Winter, Spring or Summer
 * term. Pure functions only; graduationPlanData.ts loads the inputs.
 */

export const PLAN_SEASONS = ["Winter", "Spring", "Summer"] as const;
export type PlanSeason = (typeof PLAN_SEASONS)[number];

export interface PlanCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    courseType: string;
    prerequisites: string[];
    recommendedSemester: number;
    offeringSeason: string;
    /** Failed before and not passed since, so it has to be repeated. */
    failed: boolean;
}

export interface PlanTermSlot {
    key: string;
    season: PlanSeason;
    academicYear: string;
    termId: string | null;
    /**
     * Codes with a published offering in this term, or null when the term has
     * none yet, in which case the catalogue's offering season decides.
     */
    offeredCodes: Set<string> | null;
    creditLimit: number;
}

export interface PlanningInput {
    remaining: PlanCourse[];
    /** Completed or currently taken, so they count as done for prerequisites. */
    satisfied: Set<string>;
    catalogueCodes: Set<string>;
    terms: PlanTermSlot[];
}

/** Course code -> term key, or null when it is not assigned. */
export type Placements = Map<string, string | null>;

export interface PlannedCourse extends PlanCourse {
    /** Term keys this course could go in, for the advisor's "move to" menu. */
    offeredIn: string[];
}

export interface PlanTermResult {
    key: string;
    season: PlanSeason;
    academicYear: string;
    termId: string | null;
    offeringsSource: "offerings" | "catalogue";
    creditLimit: number;
    totalCredits: number;
    courses: PlannedCourse[];
}

export interface UnassignedCourse extends PlannedCourse {
    reason: string;
}

export interface PlanViolation {
    courseCode: string | null;
    termKey: string | null;
    message: string;
}

export interface GraduationPlanResult {
    terms: PlanTermResult[];
    /** Every academic year in the window always has all three season keys. */
    academicYears: Record<string, Record<PlanSeason, PlannedCourse[]>>;
    unassigned: UnassignedCourse[];
    violations: PlanViolation[];
    complete: boolean;
    summary: {
        remainingCourses: number;
        remainingCredits: number;
        assignedCourses: number;
        assignedCredits: number;
    };
    ux_warnings: string[];
}

function nextAcademicYear(academicYear: string): string {
    const [start] = academicYear.split("/").map(Number);
    return `${start! + 1}/${start! + 2}`;
}

/**
 * The next Winter, Spring and Summer terms after the active one, in order.
 * An academic year runs Winter, then Spring, then Summer.
 */
export function nextPlanningSlots(
    activeSeason: PlanSeason,
    activeAcademicYear: string,
): { season: PlanSeason; academicYear: string }[] {
    const slots: { season: PlanSeason; academicYear: string }[] = [];
    let index = PLAN_SEASONS.indexOf(activeSeason);
    let academicYear = activeAcademicYear;

    while (slots.length < PLAN_SEASONS.length) {
        index += 1;
        if (index === PLAN_SEASONS.length) {
            index = 0;
            academicYear = nextAcademicYear(academicYear);
        }
        slots.push({ season: PLAN_SEASONS[index]!, academicYear });
    }
    return slots;
}

export function termKey(season: string, academicYear: string): string {
    return `${season} ${academicYear}`;
}

export function isOffered(course: PlanCourse, term: PlanTermSlot): boolean {
    return term.offeredCodes
        ? term.offeredCodes.has(course.courseCode)
        : course.offeringSeason === term.season;
}

/** How many remaining courses wait on this one, directly or further down the chain. */
function chainDepths(remaining: PlanCourse[]): Map<string, number> {
    const dependents = new Map<string, string[]>();
    for (const course of remaining) {
        for (const prerequisite of course.prerequisites) {
            const list = dependents.get(prerequisite) ?? [];
            list.push(course.courseCode);
            dependents.set(prerequisite, list);
        }
    }

    const depths = new Map<string, number>();
    const visiting = new Set<string>();
    function depth(code: string): number {
        const known = depths.get(code);
        if (known !== undefined) return known;
        if (visiting.has(code)) return 0; // A prerequisite cycle in the data.
        visiting.add(code);
        const below = (dependents.get(code) ?? []).map(depth);
        visiting.delete(code);
        const value = below.length === 0 ? 0 : 1 + Math.max(...below);
        depths.set(code, value);
        return value;
    }

    for (const course of remaining) depth(course.courseCode);
    return depths;
}

/**
 * A first proposal: term by term, place every course whose prerequisites are
 * already done and that is offered there, as long as it fits the credit limit.
 * Courses that unlock the longest chains go first, then failed courses, then
 * the curriculum order.
 */
export function proposePlacements(input: PlanningInput): Placements {
    const depths = chainDepths(input.remaining);
    const ordered = [...input.remaining].sort(
        (a, b) =>
            (depths.get(b.courseCode) ?? 0) - (depths.get(a.courseCode) ?? 0) ||
            Number(b.failed) - Number(a.failed) ||
            a.recommendedSemester - b.recommendedSemester ||
            b.creditHours - a.creditHours ||
            a.courseCode.localeCompare(b.courseCode),
    );

    const placements: Placements = new Map(input.remaining.map((c) => [c.courseCode, null]));
    const done = new Set(input.satisfied);

    for (const term of input.terms) {
        let credits = 0;
        const placedHere: string[] = [];

        for (const course of ordered) {
            if (placements.get(course.courseCode) !== null) continue;
            if (!isOffered(course, term)) continue;
            if (!course.prerequisites.every((code) => done.has(code))) continue;
            if (credits + course.creditHours > term.creditLimit) continue;

            placements.set(course.courseCode, term.key);
            credits += course.creditHours;
            placedHere.push(course.courseCode);
        }

        // Only usable as a prerequisite from the following term onwards.
        for (const code of placedHere) done.add(code);
    }

    return placements;
}

function listTerms(keys: string[]): string {
    if (keys.length <= 1) return keys.join("");
    return `${keys.slice(0, -1).join(", ")} or ${keys[keys.length - 1]}`;
}

/** Why a course ended up without a term, most fundamental reason first. */
function unassignedReason(
    course: PlanCourse,
    input: PlanningInput,
    placementIndex: Map<string, number>,
    termCredits: Map<string, number>,
): string {
    const missing = course.prerequisites.find(
        (code) => !input.satisfied.has(code) && !input.catalogueCodes.has(code),
    );
    if (missing) return `Its prerequisite ${missing} is not in the course catalogue.`;

    const offeredIndexes = input.terms
        .map((term, index) => (isOffered(course, term) ? index : -1))
        .filter((index) => index >= 0);
    if (offeredIndexes.length === 0) {
        return `Not offered in ${listTerms(input.terms.map((term) => term.key))}.`;
    }

    const readyIndexes = offeredIndexes.filter((index) =>
        course.prerequisites.every((code) => {
            if (input.satisfied.has(code)) return true;
            const placed = placementIndex.get(code);
            return placed !== undefined && placed < index;
        }),
    );
    if (readyIndexes.length === 0) {
        const blocking = course.prerequisites.find((code) => !input.satisfied.has(code))!;
        return `Needs ${blocking} first, which cannot be finished before ${listTerms(
            offeredIndexes.map((index) => input.terms[index]!.key),
        )}.`;
    }

    const hasRoom = readyIndexes.some((index) => {
        const term = input.terms[index]!;
        return (termCredits.get(term.key) ?? 0) + course.creditHours <= term.creditLimit;
    });
    return hasRoom ? "Not assigned yet." : "No room left within the credit-hour limits.";
}

/**
 * Checks a set of placements against every rule and shapes the result the UI
 * renders. Placements that break a rule are kept and reported as violations,
 * so the advisor can see and fix them.
 */
export function evaluatePlan(
    input: PlanningInput,
    placements: Placements,
    extraWarnings: string[] = [],
): GraduationPlanResult {
    const termIndex = new Map(input.terms.map((term, index) => [term.key, index]));
    const violations: PlanViolation[] = [];

    const placementIndex = new Map<string, number>();
    for (const [code, key] of placements) {
        if (key === null) continue;
        const index = termIndex.get(key);
        if (index === undefined) {
            violations.push({
                courseCode: code,
                termKey: key,
                message: `${key} is not one of the next Winter, Spring or Summer terms.`,
            });
            continue;
        }
        placementIndex.set(code, index);
    }

    const byCode = new Map(input.remaining.map((course) => [course.courseCode, course]));
    for (const code of placements.keys()) {
        if (!byCode.has(code)) {
            violations.push({
                courseCode: code,
                termKey: null,
                message: `${code} is not one of the student's remaining courses.`,
            });
        }
    }

    const offeredIn = (course: PlanCourse) =>
        input.terms.filter((term) => isOffered(course, term)).map((term) => term.key);

    const terms: PlanTermResult[] = input.terms.map((term) => ({
        key: term.key,
        season: term.season,
        academicYear: term.academicYear,
        termId: term.termId,
        offeringsSource: term.offeredCodes ? "offerings" : "catalogue",
        creditLimit: term.creditLimit,
        totalCredits: 0,
        courses: [],
    }));

    for (const course of input.remaining) {
        const index = placementIndex.get(course.courseCode);
        if (index === undefined) continue;
        const term = input.terms[index]!;
        const result = terms[index]!;
        result.courses.push({ ...course, offeredIn: offeredIn(course) });
        result.totalCredits += course.creditHours;

        if (!isOffered(course, term)) {
            violations.push({
                courseCode: course.courseCode,
                termKey: term.key,
                message: `${course.courseCode} is not offered in ${term.key}.`,
            });
        }

        for (const prerequisite of course.prerequisites) {
            if (input.satisfied.has(prerequisite)) continue;
            const prerequisiteIndex = placementIndex.get(prerequisite);
            if (prerequisiteIndex === undefined || prerequisiteIndex >= index) {
                violations.push({
                    courseCode: course.courseCode,
                    termKey: term.key,
                    message: input.catalogueCodes.has(prerequisite)
                        ? `${course.courseCode} needs ${prerequisite} in an earlier term.`
                        : `${course.courseCode} needs ${prerequisite}, which is not in the course catalogue.`,
                });
            }
        }
    }

    for (const term of terms) {
        term.courses.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
        if (term.totalCredits > term.creditLimit) {
            violations.push({
                courseCode: null,
                termKey: term.key,
                message: `${term.key} has ${term.totalCredits} credit hours, over its ${term.creditLimit}-hour limit.`,
            });
        }
    }

    const termCredits = new Map(terms.map((term) => [term.key, term.totalCredits]));
    const unassigned: UnassignedCourse[] = input.remaining
        .filter((course) => !placementIndex.has(course.courseCode))
        .map((course) => ({
            ...course,
            offeredIn: offeredIn(course),
            reason: unassignedReason(course, input, placementIndex, termCredits),
        }))
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const academicYears: GraduationPlanResult["academicYears"] = {};
    for (const term of terms) {
        academicYears[term.academicYear] ??= { Winter: [], Spring: [], Summer: [] };
        academicYears[term.academicYear]![term.season] = term.courses;
    }

    const assigned = terms.flatMap((term) => term.courses);
    return {
        terms,
        academicYears,
        unassigned,
        violations,
        complete: unassigned.length === 0 && violations.length === 0,
        summary: {
            remainingCourses: input.remaining.length,
            remainingCredits: input.remaining.reduce((sum, c) => sum + c.creditHours, 0),
            assignedCourses: assigned.length,
            assignedCredits: assigned.reduce((sum, c) => sum + c.creditHours, 0),
        },
        ux_warnings: [...extraWarnings, ...uxWarnings(input, terms, unassigned, placementIndex)],
    };
}

/** Short notices the UI shows as toasts. Rule breaks are reported as violations instead. */
function uxWarnings(
    input: PlanningInput,
    terms: PlanTermResult[],
    unassigned: UnassignedCourse[],
    placementIndex: Map<string, number>,
): string[] {
    const warnings: string[] = [];

    const withoutOfferings = terms.filter((term) => term.offeringsSource === "catalogue");
    if (withoutOfferings.length > 0) {
        const keys = withoutOfferings.map((term) => term.key);
        const list =
            keys.length === 1 ? keys[0] : `${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}`;
        warnings.push(
            `${list} ${keys.length === 1 ? "has" : "have"} no published offerings yet, so courses follow their catalogue season.`,
        );
    }

    terms.forEach((term, index) => {
        if (term.courses.length === 0 || term.totalCredits > term.creditLimit) return;

        const load = `${term.totalCredits}/${term.creditLimit} credit hours`;
        const forcedByChain = term.courses.some((course) =>
            course.prerequisites.some((code) => placementIndex.get(code) === index - 1),
        );
        if (term.totalCredits === term.creditLimit) {
            warnings.push(`${term.season} term is at maximum credit capacity (${load}).`);
        } else if (term.totalCredits >= term.creditLimit * 0.9) {
            warnings.push(
                forcedByChain
                    ? `Prerequisite chain forces a heavily loaded ${term.season} term (${load}).`
                    : `${term.key} is heavily loaded (${load}).`,
            );
        }
    });

    if (unassigned.length > 0) {
        warnings.push(
            `${unassigned.length} remaining ${unassigned.length === 1 ? "course" : "courses"} could not be assigned to the next Winter, Spring or Summer term.`,
        );
    }

    // Req 108: an exit exam is only possible for exactly one remaining failed course.
    const failed = input.remaining.filter((course) => course.failed);
    const onlyFailed = failed[0];
    if (failed.length === 1 && onlyFailed && unassigned.some((c) => c.courseCode === onlyFailed.courseCode)) {
        warnings.push(
            `${onlyFailed.courseCode} is the only failed course and cannot be placed. An exit-exam request could cover it.`,
        );
    }

    return warnings;
}
