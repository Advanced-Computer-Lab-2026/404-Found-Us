/**
 * Req 103: the graduation plan of an 8th-semester student. Each term already
 * holds the student's regular courses for that semester; the plan places the
 * failed courses around them. Pure functions only; graduationPlanData.ts loads
 * the inputs.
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
    /**
     * Set on a course the student never completed that a failed course needs
     * first (directly or further down the chain): the failed courses it unlocks.
     */
    prerequisiteFor?: string[];
    /**
     * Set on a regular course moved out of its semester because it needs a
     * course still to be placed: its usual semester, and what it waits for.
     */
    regularSemester?: number;
    waitsFor?: string[];
    /**
     * Set on a regular course of a plan semester: the term it sits in until the
     * advisor moves it (Req 103). It can move to any valid term, but it is
     * never left unassigned.
     */
    defaultTermKey?: string;
}

export interface PlanTermSlot {
    key: string;
    season: PlanSeason;
    academicYear: string;
    semester: number;
    termId: string | null;
    /**
     * Codes with a published offering in this term, or null when the term has
     * none yet, in which case the catalogue's offering season decides.
     */
    offeredCodes: Set<string> | null;
    creditLimit: number;
    /** The student's regular courses for this semester. They are not moved. */
    fixedCourses: PlanCourse[];
}

export interface PlanningInput {
    remaining: PlanCourse[];
    /** Completed or currently taken, so they count as done for prerequisites. */
    satisfied: Set<string>;
    /**
     * Courses covered by an approved exit exam (Req 107-109). They stay in the
     * plan as the unschedulable course, but count as done for prerequisites.
     */
    exitExamCodes?: Set<string>;
    catalogueCodes: Set<string>;
    terms: PlanTermSlot[];
}

/** Course code -> term key, or null when it is not assigned. */
export type Placements = Map<string, string | null>;

export interface PlannedCourse extends PlanCourse {
    /** Term keys this course could go in, for the advisor's "move to" menu. */
    offeredIn: string[];
    /**
     * Term keys where the course is offered and its prerequisites are done
     * or placed earlier, given the rest of the plan: where it can be dropped.
     */
    placeableIn: string[];
    /** A regular course of that semester rather than a failed course to place. */
    fixed: boolean;
}

export interface PlanTermResult {
    key: string;
    season: PlanSeason;
    academicYear: string;
    semester: number;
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
    /** Req 107-109: an approved exception for the one course that cannot be scheduled. */
    exitExam?: {
        requestId: string;
        course: UnassignedCourse;
        responseNote: string;
        approvedAt: Date;
    };
}

function nextAcademicYear(academicYear: string): string {
    const [start] = academicYear.split("/").map(Number);
    return `${start! + 1}/${start! + 2}`;
}

export interface PlanningSlot {
    season: PlanSeason;
    academicYear: string;
    /** The student's semester in that term; the Summer counts as after semester 10. */
    semester: number;
}

/**
 * The TA's academic sequence for an 8th-semester student: semester 9
 * (Winter), semester 10 (Spring), then the Summer right before graduation in
 * October. All three are in the academic year after the active one, in the
 * order they happen, so prerequisites go in Winter or Spring and the course
 * that needs them can follow in Summer.
 */
export function graduationPlanningSlots(activeAcademicYear: string): PlanningSlot[] {
    const following = nextAcademicYear(activeAcademicYear);
    return [
        { season: "Winter", academicYear: following, semester: 9 },
        { season: "Spring", academicYear: following, semester: 10 },
        { season: "Summer", academicYear: following, semester: 10 },
    ];
}

export function termKey(season: string, academicYear: string): string {
    return `${season} ${academicYear}`;
}

/**
 * A term's published offerings decide when it has any. Otherwise the
 * catalogue season does, and a Summer term repeats every course, so a student
 * who failed one can retake it before graduating. This also holds for a Summer
 * the university has not created yet.
 */
export function isOffered(course: PlanCourse, term: PlanTermSlot): boolean {
    if (term.offeredCodes) return term.offeredCodes.has(course.courseCode);
    if (term.season === "Summer") {
        return ["Winter", "Spring", "Summer"].includes(course.offeringSeason);
    }
    return course.offeringSeason === term.season;
}

/** How many planned courses wait on this one, directly or further down the chain. */
function chainDepths(remaining: PlanCourse[], fixed: PlanCourse[]): Map<string, number> {
    const dependents = new Map<string, string[]>();
    for (const course of [...remaining, ...fixed]) {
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
    const startTerms = new Map(
        input.remaining
            .filter((course) => course.defaultTermKey !== undefined)
            .map((course) => [course.courseCode, course.defaultTermKey!]),
    );
    let best = greedyPlacements(input, startTerms);
    let bestScore = placementScore(input, best);

    // Req 103 repair: when the greedy pass leaves courses out, move regular
    // courses one at a time to another term that allows them and keep a move
    // only if fewer courses stay unassigned without adding a violation. Two
    // 6-hour Winter-only retakes, say, fit once ELEC 9-I moves to Summer.
    const regulars = input.remaining.filter((course) => course.defaultTermKey !== undefined);
    for (let round = 0; round < regulars.length && bestScore.unassigned > 0; round++) {
        let improved = false;
        for (const regular of regulars) {
            for (const term of input.terms) {
                if (term.key === startTerms.get(regular.courseCode)) continue;
                if (!isOffered(regular, term) && term.key !== regular.defaultTermKey) continue;
                const tryStarts = new Map(startTerms).set(regular.courseCode, term.key);
                const candidate = greedyPlacements(input, tryStarts);
                const score = placementScore(input, candidate);
                if (
                    score.unassigned < bestScore.unassigned &&
                    score.violations <= bestScore.violations
                ) {
                    best = candidate;
                    bestScore = score;
                    startTerms.set(regular.courseCode, term.key);
                    improved = true;
                }
            }
        }
        if (!improved) break;
    }
    return best;
}

function placementScore(input: PlanningInput, placements: Placements) {
    const result = evaluatePlan(input, placements);
    return { unassigned: result.unassigned.length, violations: result.violations.length };
}

/** One greedy pass, with each regular course starting in the term `startTerms` gives it. */
function greedyPlacements(input: PlanningInput, startTerms: Map<string, string>): Placements {
    const depths = chainDepths(
        input.remaining,
        input.terms.flatMap((term) => term.fixedCourses),
    );
    const ordered = [...input.remaining].sort(
        (a, b) =>
            (depths.get(b.courseCode) ?? 0) - (depths.get(a.courseCode) ?? 0) ||
            Number(b.failed) - Number(a.failed) ||
            a.recommendedSemester - b.recommendedSemester ||
            b.creditHours - a.creditHours ||
            a.courseCode.localeCompare(b.courseCode),
    );

    // Regular courses start in their own semester's term (Req 103).
    const placements: Placements = new Map(
        input.remaining.map((c) => [c.courseCode, startTerms.get(c.courseCode) ?? null]),
    );
    const done = new Set([...input.satisfied, ...(input.exitExamCodes ?? [])]);

    for (const term of input.terms) {
        // The term's regular courses take their share of the allowance first.
        const regularHere = input.remaining.filter((c) => startTerms.get(c.courseCode) === term.key);
        let credits =
            term.fixedCourses.reduce((sum, c) => sum + c.creditHours, 0) +
            regularHere.reduce((sum, c) => sum + c.creditHours, 0);
        const placedHere = [
            ...term.fixedCourses.map((c) => c.courseCode),
            ...regularHere.map((c) => c.courseCode),
        ];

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

/** Where each regular course sits, by term index. */
function fixedIndexes(input: PlanningInput): Map<string, number> {
    const indexes = new Map<string, number>();
    input.terms.forEach((term, index) => {
        for (const course of term.fixedCourses) indexes.set(course.courseCode, index);
    });
    return indexes;
}

function availableBefore(
    code: string,
    index: number,
    input: PlanningInput,
    placementIndex: Map<string, number>,
    fixedIndex: Map<string, number>,
): boolean {
    if (input.satisfied.has(code) || input.exitExamCodes?.has(code)) return true;
    const at = placementIndex.get(code) ?? fixedIndex.get(code);
    return at !== undefined && at < index;
}

function listTerms(keys: string[]): string {
    if (keys.length <= 1) return keys.join("");
    return `${keys.slice(0, -1).join(", ")} or ${keys[keys.length - 1]}`;
}

/** The reason for a course that can still be placed; the advisor just has not yet. */
const NOT_ASSIGNED_YET = "Not assigned yet.";

/** Why a course ended up without a term, most fundamental reason first. */
function unassignedReason(
    course: PlanCourse,
    input: PlanningInput,
    placementIndex: Map<string, number>,
    fixedIndex: Map<string, number>,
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
        course.prerequisites.every((code) =>
            availableBefore(code, index, input, placementIndex, fixedIndex),
        ),
    );
    if (readyIndexes.length === 0) {
        const blocking = course.prerequisites.find((code) => !input.satisfied.has(code))!;
        // A prerequisite that is itself in the plan but not placed yet: say what
        // to do rather than that it cannot be done.
        const inPlan = input.remaining.some((item) => item.courseCode === blocking);
        if (inPlan && !placementIndex.has(blocking)) {
            return `Place ${blocking} in an earlier term first.`;
        }
        return `Needs ${blocking} first, which cannot be finished before ${listTerms(
            offeredIndexes.map((index) => input.terms[index]!.key),
        )}.`;
    }

    const hasRoom = readyIndexes.some((index) => {
        const term = input.terms[index]!;
        return (termCredits.get(term.key) ?? 0) + course.creditHours <= term.creditLimit;
    });
    return hasRoom ? NOT_ASSIGNED_YET : "No room left within the credit-hour limits.";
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

    const fixedIndex = fixedIndexes(input);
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
    // Offered there and every prerequisite done or placed in an earlier term.
    // A regular course's own semester always counts as offered, as before Req 103.
    const placeableIn = (course: PlanCourse) =>
        input.terms
            .filter(
                (term, index) =>
                    (isOffered(course, term) || term.key === course.defaultTermKey) &&
                    course.prerequisites.every((code) =>
                        availableBefore(code, index, input, placementIndex, fixedIndex),
                    ),
            )
            .map((term) => term.key);

    const terms: PlanTermResult[] = input.terms.map((term) => ({
        key: term.key,
        season: term.season,
        academicYear: term.academicYear,
        semester: term.semester,
        termId: term.termId,
        offeringsSource: term.offeredCodes ? "offerings" : "catalogue",
        creditLimit: term.creditLimit,
        totalCredits: term.fixedCourses.reduce((sum, c) => sum + c.creditHours, 0),
        courses: term.fixedCourses.map((course) => ({
            ...course,
            offeredIn: [term.key],
            placeableIn: [term.key],
            fixed: true,
        })),
    }));

    // A failed prerequisite that is not assigned yet only makes the plan
    // unfinished (it is listed as unassigned, and blocks submission). It is a
    // problem once it is placed in the same or a later term.
    const notPlacedYet = (code: string) => byCode.has(code) && !placementIndex.has(code);

    // A regular course still needs its prerequisites before its semester; a
    // failed one has to be placed in an earlier term.
    input.terms.forEach((term, index) => {
        for (const course of term.fixedCourses) {
            for (const prerequisite of course.prerequisites) {
                if (availableBefore(prerequisite, index, input, placementIndex, fixedIndex)) {
                    continue;
                }
                if (notPlacedYet(prerequisite)) continue;
                violations.push({
                    courseCode: course.courseCode,
                    termKey: term.key,
                    message: byCode.has(prerequisite)
                        ? `${course.courseCode} needs ${prerequisite} in an earlier term.`
                        : `${course.courseCode} needs ${prerequisite}, which the student has not passed.`,
                });
            }
        }
    });

    for (const course of input.remaining) {
        const index = placementIndex.get(course.courseCode);
        if (index === undefined) continue;
        const term = input.terms[index]!;
        const result = terms[index]!;
        result.courses.push({
            ...course,
            offeredIn: offeredIn(course),
            placeableIn: placeableIn(course),
            // A regular course stays marked as one wherever the advisor moves it.
            fixed: course.defaultTermKey !== undefined,
        });
        result.totalCredits += course.creditHours;

        // A regular course in its own semester's term is part of the standard
        // plan, so it is only checked against offerings once moved elsewhere.
        if (!isOffered(course, term) && term.key !== course.defaultTermKey) {
            violations.push({
                courseCode: course.courseCode,
                termKey: term.key,
                message: `${course.courseCode} is not offered in ${term.key}.`,
            });
        }

        for (const prerequisite of course.prerequisites) {
            if (
                !availableBefore(prerequisite, index, input, placementIndex, fixedIndex) &&
                !notPlacedYet(prerequisite)
            ) {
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

    // Req 103: a regular course moves between terms but is never taken out of the plan.
    for (const course of input.remaining) {
        if (course.defaultTermKey !== undefined && !placementIndex.has(course.courseCode)) {
            violations.push({
                courseCode: course.courseCode,
                termKey: null,
                message: `${course.courseCode} is a regular course and must stay in one of the terms.`,
            });
        }
    }

    for (const term of terms) {
        term.courses.sort(
            (a, b) => Number(b.fixed) - Number(a.fixed) || a.courseCode.localeCompare(b.courseCode),
        );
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
            placeableIn: placeableIn(course),
            fixed: course.defaultTermKey !== undefined,
            reason: unassignedReason(course, input, placementIndex, fixedIndex, termCredits),
        }))
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const academicYears: GraduationPlanResult["academicYears"] = {};
    for (const term of terms) {
        academicYears[term.academicYear] ??= { Winter: [], Spring: [], Summer: [] };
        academicYears[term.academicYear]![term.season] = term.courses;
    }

    // The summary is about the courses to place; regular courses are always in
    // the plan (even when moved), so they are left out as before.
    const assigned = terms.flatMap((term) => term.courses).filter((course) => !course.fixed);
    const toPlace = input.remaining.filter((course) => course.defaultTermKey === undefined);
    return {
        terms,
        academicYears,
        unassigned,
        violations,
        complete: unassigned.length === 0 && violations.length === 0,
        summary: {
            remainingCourses: toPlace.length,
            remainingCredits: toPlace.reduce((sum, c) => sum + c.creditHours, 0),
            assignedCourses: assigned.length,
            assignedCredits: assigned.reduce((sum, c) => sum + c.creditHours, 0),
        },
        ux_warnings: [...extraWarnings, ...uxWarnings(input, terms, unassigned, placementIndex)],
    };
}

/**
 * Req 108 with movable regular courses: whether a course could still go in some
 * term if regular courses moved out of the way. A term counts when it offers the
 * course, its prerequisites can come first, and its load fits once regular
 * courses that have another valid term (offered there, prerequisites first,
 * room left) are moved there. One pass per term, not every arrangement.
 */
export function fitsAfterMovingRegular(input: PlanningInput, course: PlanCourse): boolean {
    const placements = proposePlacements(input);
    const termIndex = new Map(input.terms.map((term, index) => [term.key, index]));
    const placementIndex = new Map<string, number>();
    for (const [code, key] of placements) {
        const index = key === null ? undefined : termIndex.get(key);
        if (index !== undefined && code !== course.courseCode) placementIndex.set(code, index);
    }
    const fixedIndex = fixedIndexes(input);
    const prerequisitesBefore = (item: PlanCourse, index: number) =>
        item.prerequisites.every((code) =>
            availableBefore(code, index, input, placementIndex, fixedIndex),
        );
    const load = input.terms.map(
        (term, index) =>
            term.fixedCourses.reduce((sum, c) => sum + c.creditHours, 0) +
            input.remaining
                .filter((c) => placementIndex.get(c.courseCode) === index)
                .reduce((sum, c) => sum + c.creditHours, 0),
    );

    return input.terms.some((term, index) => {
        if (!isOffered(course, term) || !prerequisitesBefore(course, index)) return false;
        let room = term.creditLimit - load[index]!;
        if (room >= course.creditHours) return true;

        const otherLoad = [...load];
        for (const regular of input.remaining) {
            if (regular.defaultTermKey === undefined) continue;
            if (placementIndex.get(regular.courseCode) !== index) continue;
            const destination = input.terms.findIndex(
                (other, otherIndex) =>
                    otherIndex !== index &&
                    (isOffered(regular, other) || other.key === regular.defaultTermKey) &&
                    prerequisitesBefore(regular, otherIndex) &&
                    otherLoad[otherIndex]! + regular.creditHours <= other.creditLimit,
            );
            if (destination < 0) continue;
            otherLoad[destination]! += regular.creditHours;
            room += regular.creditHours;
            if (room >= course.creditHours) return true;
        }
        return false;
    });
}

/** Short notices the UI shows as toasts. Rule breaks are reported as violations instead. */
function uxWarnings(
    input: PlanningInput,
    terms: PlanTermResult[],
    unassigned: UnassignedCourse[],
    placementIndex: Map<string, number>,
): string[] {
    // A term without published offerings is labelled "catalogue season" on its
    // column, so that needs no toast either.
    const warnings: string[] = [];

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

    // Failed courses start unassigned for the advisor to place, so only the
    // ones that cannot go anywhere (not offered, prerequisites, no room) are
    // worth a warning.
    const stuck = unassigned.filter((course) => course.reason !== NOT_ASSIGNED_YET);
    if (stuck.length > 0) {
        warnings.push(
            `${stuck.length} remaining ${stuck.length === 1 ? "course" : "courses"} could not be assigned to the next Winter, Spring or Summer term.`,
        );
    }

    // Req 108: an exit exam is only possible for exactly one remaining failed course.
    const failed = input.remaining.filter((course) => course.failed);
    const onlyFailed = failed[0];
    if (failed.length === 1 && onlyFailed && stuck.some((c) => c.courseCode === onlyFailed.courseCode)) {
        warnings.push(
            `${onlyFailed.courseCode} is the only failed course and cannot be placed. An exit-exam request could cover it.`,
        );
    }

    return warnings;
}
